const Student = require('../models/Student');
const Instructor = require('../models/Instructor');
const User = require('../models/User');

const normalizeMobile = (val) => {
  if (!val) return '';
  let digits = String(val).replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(-10);
};

/**
 * Checks whether a 10-digit mobile number is already saved in Student, Instructor, or User.
 * Returns a descriptive conflict message or null if unique.
 */
const findMobileConflict = async (
  rawMobile,
  { excludeStudentId = null, excludeInstructorId = null, excludeUserId = null } = {}
) => {
  const mobile = normalizeMobile(rawMobile);
  if (!mobile || mobile.length !== 10) return null;

  const studentQuery = {
    primaryMobile: mobile,
    currentStatus: { $nin: ['Dropped', 'Completed'] },
    courseCompleted: { $ne: true }
  };
  if (excludeStudentId) studentQuery._id = { $ne: excludeStudentId };

  const instructorQuery = { mobile };
  if (excludeInstructorId) instructorQuery._id = { $ne: excludeInstructorId };

  const userQuery = {
    $or: [{ mobile }, { username: mobile }],
    $nor: [{ role: 'Student', status: 'Inactive' }]
  };
  if (excludeUserId) userQuery._id = { $ne: excludeUserId };

  const [existingStudent, existingInstructor, existingUser] = await Promise.all([
    Student.findOne(studentQuery).select('studentId fullName'),
    Instructor.findOne(instructorQuery).select('instructorId name'),
    User.findOne(userQuery).select('username name role studentRef instructorRef')
  ]);

  if (existingStudent) {
    return `Number already exists (Student: ${existingStudent.fullName} - ${existingStudent.studentId}).`;
  }
  if (existingInstructor) {
    return `Number already exists (Instructor: ${existingInstructor.name} - ${existingInstructor.instructorId}).`;
  }
  if (existingUser) {
    const linkedSameStudent = excludeStudentId && String(existingUser.studentRef) === String(excludeStudentId);
    const linkedSameInstructor = excludeInstructorId && String(existingUser.instructorRef) === String(excludeInstructorId);
    if (!linkedSameStudent && !linkedSameInstructor) {
      return `Number already exists (User: ${existingUser.name} - ${existingUser.role}).`;
    }
  }

  return null;
};

module.exports = { normalizeMobile, findMobileConflict };
