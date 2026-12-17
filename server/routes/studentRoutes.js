const express = require('express');
const router = express.Router();
const {
  getStudents,
  getStudentById,
  getStudentDetails,
  createStudent,
  updateStudent,
  updateStudentStatus,
  transferStudentBatch,
  addStudentService,
  addStudentDocument,
  updateDocumentStatus,
  deleteStudent,
  bulkImportStudents,
  checkDuplicate,
  getStudentClassSlip,
  globalSearch,
  getStudentLogin,
  provisionStudentLogin,
  updateStudentLoginPassword,
  toggleStudentCompleted,
  assignStudentInstructor
} = require('../controllers/studentController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Block Student role from staff/admin/instructor student management endpoints
router.use(protect, authorize('Superadmin', 'Admin', 'Manager', 'Staff', 'Instructor'));

router.get('/check-duplicate', checkDuplicate);
router.get('/global-search', globalSearch);

router.route('/')
  .get(getStudents)
  .post(createStudent);

router.post('/bulk-import', bulkImportStudents);

router.get('/:id/details', getStudentDetails);
router.get('/:id/class-slip', getStudentClassSlip);
router.get('/:id/login', authorize('Superadmin', 'Admin'), getStudentLogin);
router.post('/:id/login', authorize('Superadmin', 'Admin'), provisionStudentLogin);
router.patch('/:id/login/password', authorize('Superadmin', 'Admin'), updateStudentLoginPassword);

// Status, Batch Transfer & Add Service
router.patch('/:id/status', updateStudentStatus);
router.patch('/:id/toggle-completed', authorize('Superadmin', 'Admin', 'Manager', 'Staff'), toggleStudentCompleted);
router.patch('/:id/assign-instructor', authorize('Superadmin', 'Admin', 'Manager', 'Staff'), assignStudentInstructor);
router.post('/:id/batch-transfer', transferStudentBatch);
router.post('/:id/add-service', addStudentService);

// Document Management
router.post('/:id/documents', addStudentDocument);
router.patch('/:id/documents/:docId', updateDocumentStatus);

router.route('/:id')
  .get(getStudentById)
  .put(updateStudent)
  .delete(authorize('Superadmin', 'Admin'), deleteStudent);

module.exports = router;
