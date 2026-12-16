const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const {
  getExpenses,
  getExpenseStats,
  getExpenseById,
  createExpense,
  updateExpense,
  deleteExpense
} = require('../controllers/expenseController');

router.use(protect, authorize('Superadmin', 'Admin', 'Manager', 'Staff', 'Instructor'));

// Instructors may log Fuel expenses only; all other expense routes are restricted
const allowInstructorFuelOnly = (req, res, next) => {
  if (req.user?.role === 'Instructor' && req.body?.category !== 'Fuel') {
    res.status(403);
    return next(new Error('Instructors can only log Fuel expenses'));
  }
  next();
};

router.get('/stats', authorize('Superadmin', 'Admin', 'Manager', 'Staff'), getExpenseStats);
router.route('/')
  .get(authorize('Superadmin', 'Admin', 'Manager', 'Staff'), getExpenses)
  .post(allowInstructorFuelOnly, createExpense);
router.route('/:id')
  .get(authorize('Superadmin', 'Admin', 'Manager', 'Staff'), getExpenseById)
  .put(authorize('Superadmin', 'Admin', 'Manager', 'Staff'), updateExpense)
  .delete(authorize('Superadmin', 'Admin', 'Manager'), deleteExpense);

module.exports = router;
