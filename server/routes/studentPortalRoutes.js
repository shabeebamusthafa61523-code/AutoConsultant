const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const {
  getMyPortalData,
  requestClassSlot,
  updateMyClassRequest,
  submitPaymentClaim,
  submitStudentDocument,
  submitSupportTicket,
  getStudentNotifications,
  markStudentNotificationRead,
  markAllStudentNotificationsRead
} = require('../controllers/studentPortalController');

router.use(protect, authorize('Student'));

router.get('/me', getMyPortalData);
router.get('/notifications', getStudentNotifications);
router.patch('/notifications/read-all', markAllStudentNotificationsRead);
router.patch('/notifications/:id/read', markStudentNotificationRead);
router.post('/class-request', requestClassSlot);
router.patch('/class-request/:id', updateMyClassRequest);
router.post('/payment-claim', submitPaymentClaim);
router.post('/documents', submitStudentDocument);
router.post('/support', submitSupportTicket);

module.exports = router;
