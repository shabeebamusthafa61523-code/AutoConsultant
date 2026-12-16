const AuditLog = require('../models/AuditLog');

const notifyStudent = async ({
  studentId,
  category = 'general',
  title,
  message,
  link = '/?tab=home',
  actorName = 'Office Staff'
}) => {
  try {
    if (!studentId || !title || !message) return null;
    const sid = String(studentId);
    return await AuditLog.create({
      username: actorName,
      role: 'Staff',
      action: 'STUDENT_NOTIFICATION',
      entity: 'StudentNotification',
      entityId: sid,
      details: {
        studentId: sid,
        category,
        title,
        message,
        link,
        isRead: false
      }
    });
  } catch (err) {
    console.error('notifyStudent error:', err.message);
    return null;
  }
};

module.exports = notifyStudent;
