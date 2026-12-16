const AuditLog = require('../models/AuditLog');

const notifyStaff = async ({
  actorRole,
  actorName,
  actorId = null,
  category = 'activity',
  title,
  message,
  link = '/dashboard',
  refId = ''
}) => {
  try {
    if (!actorRole || !title || !message) return null;
    return await AuditLog.create({
      user: actorId || undefined,
      username: actorName || actorRole,
      role: actorRole,
      action: 'STAFF_NOTIFICATION',
      entity: 'Notification',
      entityId: refId ? String(refId) : undefined,
      details: {
        actorRole,
        actorName: actorName || actorRole,
        actorId: actorId ? String(actorId) : null,
        category,
        title,
        message,
        link,
        refId: refId ? String(refId) : '',
        readBy: []
      }
    });
  } catch (err) {
    console.error('notifyStaff error:', err.message);
    return null;
  }
};

module.exports = notifyStaff;
