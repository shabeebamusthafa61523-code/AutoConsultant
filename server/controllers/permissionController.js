const RolePermission = require('../models/RolePermission');
const UserPermission = require('../models/UserPermission');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const {
  CONFIGURABLE_ROLES,
  PAGE_DEFINITIONS,
  ACTION_DEFINITIONS,
  getDefaultPermissionsForRole,
} = require('../config/defaultPermissions');

const mapToObject = (val) => {
  if (!val) return {};
  if (val instanceof Map) return Object.fromEntries(val.entries());
  if (typeof val === 'object') return { ...val };
  return {};
};

const mergeWithDefaults = (role, storedDoc, userOverrideDoc = null) => {
  const defaults = getDefaultPermissionsForRole(role);
  if (role === 'Superadmin') return defaults;

  const storedPages = mapToObject(storedDoc?.pages);
  const storedActions = mapToObject(storedDoc?.actions);
  const userPages = mapToObject(userOverrideDoc?.pages);
  const userActions = mapToObject(userOverrideDoc?.actions);

  const pages = { ...defaults.pages };
  Object.keys(pages).forEach((k) => {
    if (typeof storedPages[k] === 'boolean') pages[k] = storedPages[k];
    if (typeof userPages[k] === 'boolean') pages[k] = userPages[k];
  });

  const actions = { ...defaults.actions };
  Object.keys(actions).forEach((k) => {
    if (typeof storedActions[k] === 'boolean') actions[k] = storedActions[k];
    if (typeof userActions[k] === 'boolean') actions[k] = userActions[k];
  });

  return {
    role,
    pages,
    actions,
    hasCustomPermissions: Boolean(userOverrideDoc),
    updatedAt: userOverrideDoc?.updatedAt || storedDoc?.updatedAt,
    updatedBy: userOverrideDoc?.updatedBy || storedDoc?.updatedBy,
  };
};

// @desc    Get effective permissions for current logged-in user
// @route   GET /api/permissions/me
// @access  Private
exports.getMyPermissions = async (req, res, next) => {
  try {
    const role = req.user?.role;
    if (!role) {
      return res.status(401).json({ success: false, error: 'Not authorized' });
    }

    if (role === 'Superadmin') {
      return res.json({
        success: true,
        data: getDefaultPermissionsForRole('Superadmin'),
      });
    }

    const [storedRole, storedUser] = await Promise.all([
      RolePermission.findOne({ role }).lean(),
      UserPermission.findOne({ userId: req.user._id }).lean(),
    ]);

    return res.json({
      success: true,
      data: mergeWithDefaults(role, storedRole, storedUser),
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get all role & user permissions & schema definitions (Superadmin only)
// @route   GET /api/permissions
// @access  Private/Superadmin
exports.getAllPermissions = async (req, res, next) => {
  try {
    const [roleDocs, userPermDocs, systemUsers] = await Promise.all([
      RolePermission.find().populate('updatedBy', 'name username').lean(),
      UserPermission.find().populate('updatedBy', 'name username').lean(),
      User.find({ role: { $nin: ['Student', 'Superadmin'] } })
        .select('name username email role status')
        .sort({ name: 1 })
        .lean(),
    ]);

    const byRole = {};
    roleDocs.forEach((d) => {
      byRole[d.role] = d;
    });

    const roles = {};
    CONFIGURABLE_ROLES.forEach((role) => {
      roles[role] = mergeWithDefaults(role, byRole[role]);
    });

    const byUserId = {};
    userPermDocs.forEach((d) => {
      byUserId[String(d.userId)] = d;
    });

    const userOverrides = {};
    const users = systemUsers.map((u) => {
      const uid = String(u._id);
      const overrideDoc = byUserId[uid] || null;
      userOverrides[uid] = mergeWithDefaults(u.role, byRole[u.role], overrideDoc);
      return {
        ...u,
        hasCustomPermissions: Boolean(overrideDoc),
      };
    });

    res.json({
      success: true,
      data: {
        configurableRoles: CONFIGURABLE_ROLES,
        pageDefinitions: PAGE_DEFINITIONS,
        actionDefinitions: ACTION_DEFINITIONS,
        roles,
        users,
        userOverrides,
      },
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update permissions for a role (Superadmin only)
// @route   PUT /api/permissions/:role
// @access  Private/Superadmin
exports.updateRolePermissions = async (req, res, next) => {
  try {
    const { role } = req.params;
    if (!CONFIGURABLE_ROLES.includes(role)) {
      return res.status(400).json({ success: false, error: `Invalid or non-configurable role: ${role}` });
    }

    const { pages = {}, actions = {} } = req.body || {};
    const defaults = getDefaultPermissionsForRole(role);

    const sanitizedPages = {};
    Object.keys(defaults.pages).forEach((k) => {
      sanitizedPages[k] = typeof pages[k] === 'boolean' ? pages[k] : defaults.pages[k];
    });

    const sanitizedActions = {};
    Object.keys(defaults.actions).forEach((k) => {
      sanitizedActions[k] = typeof actions[k] === 'boolean' ? actions[k] : defaults.actions[k];
    });

    const doc = await RolePermission.findOneAndUpdate(
      { role },
      {
        $set: {
          pages: sanitizedPages,
          actions: sanitizedActions,
          updatedBy: req.user._id,
        },
      },
      { new: true, upsert: true }
    )
      .populate('updatedBy', 'name username')
      .lean();

    await AuditLog.logAction({
      user: req.user,
      action: 'UPDATE',
      entity: 'RolePermission',
      entityId: doc._id,
      details: `Updated permissions for role ${role}`,
      req,
    });

    res.json({
      success: true,
      data: mergeWithDefaults(role, doc),
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Reset a role's permissions back to defaults (Superadmin only)
// @route   POST /api/permissions/:role/reset
// @access  Private/Superadmin
exports.resetRolePermissions = async (req, res, next) => {
  try {
    const { role } = req.params;
    if (!CONFIGURABLE_ROLES.includes(role)) {
      return res.status(400).json({ success: false, error: `Invalid or non-configurable role: ${role}` });
    }

    await RolePermission.deleteOne({ role });

    await AuditLog.logAction({
      user: req.user,
      action: 'RESET',
      entity: 'RolePermission',
      entityId: null,
      details: `Reset permissions to default for role ${role}`,
      req,
    });

    res.json({
      success: true,
      data: getDefaultPermissionsForRole(role),
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Update custom permissions for a specific user (Superadmin only)
// @route   PUT /api/permissions/user/:userId
// @access  Private/Superadmin
exports.updateUserPermissions = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const targetUser = await User.findById(userId).select('name username role').lean();
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    if (targetUser.role === 'Superadmin' || targetUser.role === 'Student') {
      return res.status(400).json({ success: false, error: `Cannot override permissions for ${targetUser.role}` });
    }

    const { pages = {}, actions = {} } = req.body || {};
    const defaults = getDefaultPermissionsForRole(targetUser.role);

    const sanitizedPages = {};
    Object.keys(defaults.pages).forEach((k) => {
      sanitizedPages[k] = typeof pages[k] === 'boolean' ? pages[k] : defaults.pages[k];
    });

    const sanitizedActions = {};
    Object.keys(defaults.actions).forEach((k) => {
      sanitizedActions[k] = typeof actions[k] === 'boolean' ? actions[k] : defaults.actions[k];
    });

    const [storedRole, doc] = await Promise.all([
      RolePermission.findOne({ role: targetUser.role }).lean(),
      UserPermission.findOneAndUpdate(
        { userId },
        {
          $set: {
            pages: sanitizedPages,
            actions: sanitizedActions,
            updatedBy: req.user._id,
          },
        },
        { new: true, upsert: true }
      )
        .populate('updatedBy', 'name username')
        .lean(),
    ]);

    await AuditLog.logAction({
      user: req.user,
      action: 'UPDATE',
      entity: 'UserPermission',
      entityId: doc._id,
      details: `Updated custom permissions for user ${targetUser.username} (${targetUser.role})`,
      req,
    });

    res.json({
      success: true,
      data: mergeWithDefaults(targetUser.role, storedRole, doc),
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Reset a specific user's custom permissions back to role defaults (Superadmin only)
// @route   POST /api/permissions/user/:userId/reset
// @access  Private/Superadmin
exports.resetUserPermissions = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const targetUser = await User.findById(userId).select('name username role').lean();
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    await UserPermission.deleteOne({ userId });
    const storedRole = await RolePermission.findOne({ role: targetUser.role }).lean();

    await AuditLog.logAction({
      user: req.user,
      action: 'RESET',
      entity: 'UserPermission',
      entityId: null,
      details: `Reset custom permissions to role default for user ${targetUser.username}`,
      req,
    });

    res.json({
      success: true,
      data: mergeWithDefaults(targetUser.role, storedRole, null),
    });
  } catch (err) {
    next(err);
  }
};
