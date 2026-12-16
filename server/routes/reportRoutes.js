const express = require('express');
const router = express.Router();
const { getDailyReports, getMonthlyReports } = require('../controllers/reportController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect);
router.use(authorize('Superadmin', 'Admin', 'Manager', 'Staff'));

router.get('/daily', getDailyReports);
router.get('/monthly', getMonthlyReports);

module.exports = router;
