const CONFIGURABLE_ROLES = ['Admin', 'Manager', 'Staff', 'Instructor', 'Student'];

const STAFF_ROLES = ['Admin', 'Manager', 'Staff'];
const TRAINING_ROLES = ['Admin', 'Manager', 'Staff', 'Instructor'];

const PAGE_DEFINITIONS = [
  { key: 'dashboard', label: 'Dashboard', path: '/', defaultRoles: ['Admin', 'Manager', 'Staff', 'Instructor'] },
  { key: 'students', label: 'Students', path: '/students', defaultRoles: STAFF_ROLES },
  { key: 'student_detail', label: 'Student 360 Profile', path: '/students/:id', defaultRoles: STAFF_ROLES },
  { key: 'student_new', label: 'New Admission', path: '/students/new', defaultRoles: STAFF_ROLES },
  { key: 'applications', label: 'Applications', path: '/applications', defaultRoles: STAFF_ROLES },
  { key: 'application_desk', label: 'Application Desk', path: '/application-desk', defaultRoles: STAFF_ROLES },
  { key: 'classes', label: 'Class Planning', path: '/classes', defaultRoles: TRAINING_ROLES },
  { key: 'instructor_os', label: 'Instructor OS', path: '/instructor-os', defaultRoles: TRAINING_ROLES },
  { key: 'payments', label: 'Payments & Receipts', path: '/payments', defaultRoles: STAFF_ROLES },
  { key: 'reports', label: 'Reports & Export', path: '/reports', defaultRoles: STAFF_ROLES },
  { key: 'calendar', label: 'Calendar / Follow-up', path: '/calendar', defaultRoles: STAFF_ROLES },
  { key: 'notifications', label: 'Notifications', path: '/notifications', defaultRoles: ['Admin', 'Manager', 'Staff', 'Instructor', 'Student'] },
  { key: 'users', label: 'Users', path: '/users', defaultRoles: ['Admin'] },
  { key: 'audit_logs', label: 'Audit Logs', path: '/audit-logs', defaultRoles: ['Admin'] },
  { key: 'student_portal', label: 'Student Portal', path: '/portal', defaultRoles: ['Student'] },
];

const ACTION_DEFINITIONS = [
  // Students
  { key: 'students.create', label: 'New Admission / Add Student', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.view', label: 'View Student Profile', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.edit', label: 'Edit Student Profile', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.complete', label: 'Mark Course Completed', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.add_service', label: 'Add Extra Service', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.transfer_batch', label: 'Transfer Batch', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.bulk_intake', label: 'Bulk Intake', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.delete', label: 'Delete Student', group: 'Students', defaultRoles: ['Admin', 'Manager'] },
  { key: 'students.assign_instructor', label: 'Assign Instructor', group: 'Students', defaultRoles: STAFF_ROLES },
  { key: 'students.reset_password', label: 'Reset Student Password', group: 'Students', defaultRoles: STAFF_ROLES },

  // System Users
  { key: 'users.create', label: 'Add User Account', group: 'System Users', defaultRoles: ['Admin'] },
  { key: 'users.edit', label: 'Edit User Account', group: 'System Users', defaultRoles: ['Admin'] },
  { key: 'users.delete', label: 'Delete User Account', group: 'System Users', defaultRoles: ['Admin'] },

  // Applications & Desk
  { key: 'applications.update_stage', label: 'Advance / Update Stage', group: 'Applications', defaultRoles: STAFF_ROLES },
  { key: 'applications.mark_ll', label: 'Mark LL Approved / Details', group: 'Applications', defaultRoles: STAFF_ROLES },
  { key: 'applications.schedule_test', label: 'Schedule Final Test', group: 'Applications', defaultRoles: STAFF_ROLES },
  { key: 'applications.update_dl', label: 'Update DL Issued', group: 'Applications', defaultRoles: STAFF_ROLES },

  // Class Planning & Instructor OS
  { key: 'classes.schedule', label: 'Schedule Driving Class', group: 'Classes & Instructor', defaultRoles: TRAINING_ROLES },
  { key: 'classes.approve_request', label: 'Approve / Reject Student Requests', group: 'Classes & Instructor', defaultRoles: STAFF_ROLES },
  { key: 'classes.complete', label: 'Complete Class / Log KM', group: 'Classes & Instructor', defaultRoles: TRAINING_ROLES },
  { key: 'classes.cancel', label: 'Cancel Driving Class', group: 'Classes & Instructor', defaultRoles: TRAINING_ROLES },
  { key: 'classes.manage_batches', label: 'Create / Manage Batches', group: 'Classes & Instructor', defaultRoles: STAFF_ROLES },

  // Payments
  { key: 'payments.record', label: 'Record Payment', group: 'Payments', defaultRoles: STAFF_ROLES },
  { key: 'payments.download_receipt', label: 'Download / Print Receipt', group: 'Payments', defaultRoles: ['Admin', 'Manager', 'Staff', 'Student'] },

  // Student Portal
  { key: 'portal.request_class', label: 'Request Driving Class', group: 'Student Portal', defaultRoles: ['Student'] },
  { key: 'portal.cancel_request', label: 'Cancel Own Class Request', group: 'Student Portal', defaultRoles: ['Student'] },
];

const getDefaultPermissionsForRole = (role) => {
  if (role === 'Superadmin') {
    const pages = {};
    const actions = {};
    PAGE_DEFINITIONS.forEach((p) => { pages[p.key] = true; });
    ACTION_DEFINITIONS.forEach((a) => { actions[a.key] = true; });
    return { role: 'Superadmin', pages, actions };
  }

  const pages = {};
  const actions = {};

  PAGE_DEFINITIONS.forEach((p) => {
    pages[p.key] = p.defaultRoles.includes(role);
  });

  ACTION_DEFINITIONS.forEach((a) => {
    actions[a.key] = a.defaultRoles.includes(role);
  });

  return { role, pages, actions };
};

module.exports = {
  CONFIGURABLE_ROLES,
  PAGE_DEFINITIONS,
  ACTION_DEFINITIONS,
  getDefaultPermissionsForRole,
};
