const AuditLog = require('../models/AuditLog');
const Instructor = require('../models/Instructor');

/**
 * Record an instructor-facing notification in AuditLog (action: 'INSTRUCTOR_NOTIFICATION').
 */
const notifyInstructor = async ({
  instructorRef = null,
  instructorName = '',
  category = 'class',
  title = 'Class Assigned',
  message = '',
  link = '/?tab=class-plan',
  actorName = 'Office Staff',
  refId = '',
}) => {
  try {
    let resolvedName = String(instructorName || '').trim();
    if (!resolvedName && instructorRef) {
      const ins = await Instructor.findById(instructorRef).select('name').lean();
      if (ins?.name) resolvedName = ins.name.trim();
    }
    if (!instructorRef && !resolvedName) return;

    await AuditLog.create({
      userName: actorName,
      userRole: 'Staff',
      action: 'INSTRUCTOR_NOTIFICATION',
      entity: 'Instructor',
      entityId: String(instructorRef || refId || ''),
      details: {
        instructorRef: instructorRef ? String(instructorRef) : '',
        instructorName: resolvedName,
        actorRole: 'Staff',
        actorName,
        category,
        title,
        message,
        link,
        refId: String(refId || ''),
        readBy: [],
      },
    });
  } catch (err) {
    console.error('[notifyInstructor] error:', err.message);
  }
};

module.exports = notifyInstructor;
