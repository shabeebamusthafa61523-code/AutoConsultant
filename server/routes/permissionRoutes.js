const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const {
  getMyPermissions,
  getAllPermissions,
  updateRolePermissions,
  resetRolePermissions,
  updateUserPermissions,
  resetUserPermissions,
} = require('../controllers/permissionController');

router.use(protect);

router.get('/me', getMyPermissions);
router.get('/', authorize('Superadmin'), getAllPermissions);
router.put('/user/:userId', authorize('Superadmin'), updateUserPermissions);
router.post('/user/:userId/reset', authorize('Superadmin'), resetUserPermissions);
router.put('/:role', authorize('Superadmin'), updateRolePermissions);
router.post('/:role/reset', authorize('Superadmin'), resetRolePermissions);

module.exports = router;
