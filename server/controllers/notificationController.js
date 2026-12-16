const AuditLog = require('../models/AuditLog');

// @desc    Get latest notifications for office staff
// @route   GET /api/notifications
const getNotifications = async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 40, 100);
    const docs = await AuditLog.find({ action: 'STAFF_NOTIFICATION' })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const userId = String(req.user._id);
    const notifications = docs.map((doc) => {
      const d = doc.details || {};
      const readBy = Array.isArray(d.readBy) ? d.readBy : [];
      return {
        _id: doc._id,
        actorRole: d.actorRole || doc.role || 'Student',
        actorName: d.actorName || doc.username || '',
        category: d.category || 'activity',
        title: d.title || 'Activity Notification',
        message: d.message || '',
        link: d.link || '/dashboard',
        refId: d.refId || doc.entityId || '',
        createdAt: doc.createdAt,
        isRead: readBy.some((id) => String(id) === userId)
      };
    });

    const unreadCount = await AuditLog.countDocuments({
      action: 'STAFF_NOTIFICATION',
      'details.readBy': { $ne: userId }
    });

    res.json({ notifications, unreadCount });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark a single notification as read
// @route   PATCH /api/notifications/:id/read
const markNotificationRead = async (req, res, next) => {
  try {
    const userId = String(req.user._id);
    await AuditLog.findByIdAndUpdate(req.params.id, {
      $addToSet: { 'details.readBy': userId }
    });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark all notifications as read
// @route   PATCH /api/notifications/read-all
const markAllNotificationsRead = async (req, res, next) => {
  try {
    const userId = String(req.user._id);
    await AuditLog.updateMany(
      { action: 'STAFF_NOTIFICATION', 'details.readBy': { $ne: userId } },
      { $addToSet: { 'details.readBy': userId } }
    );
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead
};
