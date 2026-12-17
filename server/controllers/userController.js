const User = require('../models/User');
const Student = require('../models/Student');
const generateToken = require('../utils/generateToken');
const bcrypt = require('bcryptjs');
const { findMobileConflict, normalizeMobile } = require('../utils/checkMobileUnique');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// @desc    Auth user & get token
// @route   POST /api/users/login
const loginUser = async (req, res, next) => {
  try {
    const rawIdentifier = req.body.username || req.body.email || req.body.identifier;
    const { password } = req.body;

    if (!rawIdentifier || !password) {
      res.status(400);
      throw new Error('Please enter username/email and password.');
    }

    // Find user by username, email, or 10-digit mobile number
    const normalizedInput = String(rawIdentifier).trim();
    const digitsOnly = normalizedInput.replace(/\D/g, '').slice(-10);
    const orClauses = [
      { username: normalizedInput.toLowerCase() },
      { email: normalizedInput.toLowerCase() }
    ];
    if (digitsOnly.length === 10) {
      orClauses.push({ username: digitsOnly }, { mobile: digitsOnly });
    }

    const matchedUsers = await User.find({ $or: orClauses });
    let user = null;

    // Prefer active accounts; ignore deactivated Student accounts if a new active account reused the phone
    const activeUsers = matchedUsers.filter((u) => !(u.role === 'Student' && u.status === 'Inactive'));

    if (activeUsers.length === 1) {
      user = activeUsers[0];
    } else if (activeUsers.length > 1) {
      user =
        activeUsers.find(
          (u) =>
            u.username === normalizedInput.toLowerCase() ||
            u.email === normalizedInput.toLowerCase()
        ) || null;
      if (!user) {
        res.status(401);
        throw new Error('Multiple accounts share this mobile number. Please log in with your Student ID (e.g. AC-001).');
      }
    } else if (matchedUsers.length > 0 && activeUsers.length === 0) {
      // Only inactive student account(s) exist; check if a new active student was registered with this phone
      const newActiveStudent =
        digitsOnly.length === 10
          ? await Student.findOne({
              primaryMobile: digitsOnly,
              currentStatus: { $nin: ['Dropped', 'Completed'] },
              courseCompleted: { $ne: true }
            })
          : null;

      if (!newActiveStudent) {
        res.status(401);
        throw new Error('Your course is marked as Completed or inactive. Portal login is closed.');
      }
    }

    // Auto-provision Student login on-demand when logging in with phone/Student ID + default password 12345
    if (!user && password === '12345') {
      const compactPhone = normalizedInput.replace(/[\s\-()]/g, '');
      const studentOrClauses = [
        { studentId: new RegExp(`^${escapeRegex(normalizedInput)}$`, 'i') }
      ];
      if (compactPhone.length >= 8) {
        studentOrClauses.push({ primaryMobile: compactPhone });
        studentOrClauses.push({ primaryMobile: normalizedInput });
        studentOrClauses.push({ primaryMobile: new RegExp(`${escapeRegex(digitsOnly)}$`) });
        studentOrClauses.push({ alternateMobile: compactPhone });
      }
      if (digitsOnly.length === 10) {
        studentOrClauses.push({ primaryMobile: digitsOnly });
        studentOrClauses.push({ alternateMobile: digitsOnly });
      }

      const matchedStudents = await Student.find({
        $or: studentOrClauses,
        currentStatus: { $nin: ['Dropped', 'Completed'] },
        courseCompleted: { $ne: true }
      });
      if (matchedStudents.length > 1) {
        res.status(401);
        throw new Error('Multiple students share this mobile number. Please log in using your Student ID (e.g. AC-001).');
      }
      if (matchedStudents.length === 0) {
        const completedStu = await Student.findOne({
          $or: studentOrClauses
        }).catch(() => null);
        if (completedStu && (completedStu.courseCompleted || completedStu.currentStatus === 'Completed')) {
          res.status(401);
          throw new Error('Your course is marked as Completed. Portal login is closed.');
        }
      }
      if (matchedStudents.length === 1) {
        const stu = matchedStudents[0];

        const existingByRef = await User.findOne({ studentRef: stu._id });
        if (existingByRef) {
          user = existingByRef;
        } else {
          const cleanMobile = String(stu.primaryMobile || '').replace(/\D/g, '').slice(-10);
          let desiredUsername = cleanMobile.length === 10 ? cleanMobile : stu.studentId.toLowerCase();
          const usernameTaken = await User.findOne({ username: desiredUsername });
          if (usernameTaken) {
            desiredUsername = stu.studentId.toLowerCase();
          }
          const safeEmail =
            stu.email && stu.email.includes('@') && !(await User.findOne({ email: stu.email.toLowerCase() }))
              ? stu.email.toLowerCase()
              : `${stu.studentId.toLowerCase()}@student.benz.local`;

          user = await User.create({
            username: desiredUsername,
            email: safeEmail,
            password: '12345',
            name: stu.fullName,
            role: 'Student',
            mobile: cleanMobile,
            studentRef: stu._id,
            hasCustomPassword: false,
            status: 'Active'
          });
        }
      }
    }

    if (!user) {
      res.status(401);
      throw new Error('Invalid credentials');
    }

    if (user.status === 'Inactive') {
      res.status(401);
      throw new Error('This user account has been deactivated.');
    }

    if (user.role === 'Student' && user.studentRef) {
      const stuDoc = await Student.findById(user.studentRef).select('courseCompleted currentStatus');
      if (stuDoc && (stuDoc.courseCompleted || stuDoc.currentStatus === 'Completed')) {
        res.status(401);
        throw new Error('Your course is marked as Completed. Portal login is closed.');
      }
    }

    const isMatch = await user.matchPassword(password);

    if (isMatch) {
      res.json({
        _id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        mobile: user.mobile || '',
        role: user.role,
        instructorRef: user.instructorRef || null,
        studentRef: user.studentRef || null,
        status: user.status,
        token: generateToken(user._id)
      });
    } else {
      res.status(401);
      throw new Error('Invalid credentials');
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Get all users
// @route   GET /api/users
const getUsers = async (req, res, next) => {
  try {
    const users = await User.find({ role: { $ne: 'Student' } }).select('-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (error) {
    next(error);
  }
};

// @desc    Get current user profile
// @route   GET /api/users/profile
const getUserProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (user) {
      res.json(user);
    } else {
      res.status(404);
      throw new Error('User not found');
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Create new user
// @route   POST /api/users
const createUser = async (req, res, next) => {
  try {
    const { username, email, password, name, role, mobile } = req.body;

    if (!username || !email || !password || !name) {
      res.status(400);
      throw new Error('Name, username, email, and password are required.');
    }

    if (role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can create a Superadmin account.');
    }

    const rawPhone = mobile || (/^\d{10}$/.test(String(username).trim()) ? username : '');
    const conflict = await findMobileConflict(rawPhone);
    if (conflict) {
      res.status(400);
      throw new Error(conflict);
    }

    const userExists = await User.findOne({
      $or: [
        { username: String(username).trim().toLowerCase() },
        { email: String(email).trim().toLowerCase() }
      ]
    });

    if (userExists) {
      res.status(400);
      throw new Error('User with this username or email already exists.');
    }

    const user = await User.create({
      username,
      email,
      password,
      name,
      mobile: normalizeMobile(rawPhone),
      role: role || 'Staff'
    });

    res.status(201).json({
      _id: user._id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user
// @route   PUT /api/users/:id
const updateUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      res.status(404);
      throw new Error('User not found');
    }

    if (user.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can modify a Superadmin account.');
    }

    if (req.body.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can assign the Superadmin role.');
    }

    if (req.body.mobile !== undefined || /^\d{10}$/.test(String(req.body.username || '').trim())) {
      const rawPhone = req.body.mobile || req.body.username;
      const conflict = await findMobileConflict(rawPhone, { excludeUserId: user._id });
      if (conflict) {
        res.status(400);
        throw new Error(conflict);
      }
      if (req.body.mobile !== undefined) {
        user.mobile = normalizeMobile(req.body.mobile);
      }
    }

    user.name = req.body.name || user.name;
    user.email = req.body.email || user.email;
    user.username = req.body.username || user.username;
    user.role = req.body.role || user.role;
    user.status = req.body.status || user.status;

    if (req.body.password && req.body.password.trim() !== '') {
      user.password = req.body.password;
    }

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      username: updatedUser.username,
      email: updatedUser.email,
      role: updatedUser.role,
      status: updatedUser.status
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
const deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      res.status(404);
      throw new Error('User not found');
    }

    if (user.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can modify a Superadmin account.');
    }

    if (req.body.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can assign the Superadmin role.');
    }

    if (user.role === 'Superadmin') {
      if (req.user?.role !== 'Superadmin') {
        res.status(403);
        throw new Error('Only a Superadmin can delete a Superadmin account.');
      }
      const superadminCount = await User.countDocuments({ role: 'Superadmin' });
      if (superadminCount <= 1) {
        res.status(400);
        throw new Error('Cannot delete the sole Superadmin account.');
      }
    }

    await User.findByIdAndDelete(req.params.id);
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  loginUser,
  getUsers,
  getUserProfile,
  createUser,
  updateUser,
  deleteUser
};
