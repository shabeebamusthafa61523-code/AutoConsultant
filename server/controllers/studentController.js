const Student = require('../models/Student');
const User = require('../models/User');
const Application = require('../models/Application');
const Batch = require('../models/Batch');
const Instructor = require('../models/Instructor');
const Class = require('../models/Class');
const Schedule = require('../models/Schedule');
const Payment = require('../models/Payment');
const Attendance = require('../models/Attendance');
const StudentDocument = require('../models/StudentDocument');
const Counter = require('../models/Counter');
const AuditLog = require('../models/AuditLog');
const generateStudentId = require('../utils/generateStudentId');
const generateApplicationId = require('../utils/generateApplicationId');
const { findMobileConflict } = require('../utils/checkMobileUnique');
const notifyStudent = require('../utils/notifyStudent');
const notifyInstructor = require('../utils/notifyInstructor');

// Helper to sanitize Indian mobile numbers
const cleanPhone = (val) => {
  if (!val) return '';
  let digits = String(val).replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits;
};

// Check for possible duplicate students across Mobile, Alternate Mobile, and Name+Mobile
const checkDuplicateStudent = async ({ mobile, alternateMobile, fullName, excludeId }) => {
  const cleanedPrimary = cleanPhone(mobile);
  const cleanedAlt = cleanPhone(alternateMobile);

  const queryOr = [];
  if (cleanedPrimary) {
    queryOr.push({ primaryMobile: cleanedPrimary });
    queryOr.push({ alternateMobile: cleanedPrimary });
  }
  if (cleanedAlt) {
    queryOr.push({ primaryMobile: cleanedAlt });
    queryOr.push({ alternateMobile: cleanedAlt });
  }
  if (fullName && cleanedPrimary) {
    queryOr.push({
      fullName: new RegExp(`^${fullName.trim()}$`, 'i'),
      primaryMobile: cleanedPrimary
    });
  }

  if (queryOr.length === 0) return null;

  const matchQuery = {
    $or: queryOr,
    currentStatus: { $nin: ['Dropped', 'Completed'] },
    courseCompleted: { $ne: true }
  };
  if (excludeId) matchQuery._id = { $ne: excludeId };

  return await Student.findOne(matchQuery).select('studentId fullName primaryMobile alternateMobile currentStatus');
};

// Helper to ensure existing students have an Application record
const ensureStudentApplication = async (student) => {
  if (!student) return null;
  let app = await Application.findOne({ student: student._id }).sort({ createdAt: -1 });
  if (!app) {
    const appId = await generateApplicationId();
    const pkgFee = student.totalFee || 9000;
    const paid = (student.paidAmount || 0) + (student.advanceAmount || 0);
    const validAppStatuses = ['Lead', 'Registered', 'Documents Pending', 'LL Processing', 'LL Approved', 'Training', 'Test Scheduled', 'Retest', 'Test Passed', 'Licence Processing', 'Completed', 'On Hold', 'Cancelled'];
    const mappedLifecycle = validAppStatuses.includes(student.currentStatus) ? student.currentStatus : 'Registered';

    app = await Application.create({
      applicationId: appId,
      student: student._id,
      studentId: student.studentId,
      serviceType: student.licenceServiceType || 'Fresh Licence',
      licenceType: student.licenceCategory || 'LMV',
      vehicleClass: student.vehicleType || '4 Wheeler',
      coursePackage: student.coursePackage || 'LMV+MCWG (Fresh Licence)',
      applicationDate: student.registrationDate || student.createdAt || new Date(),
      lifecycleStatus: mappedLifecycle,
      batch: student.batch || null,
      feeStructure: {
        packageFee: pkgFee,
        rtoServiceFee: 0,
        retestFee: 0,
        otherCharges: 0,
        discount: 0,
        netPayable: pkgFee,
        totalReceived: paid,
        balanceDue: Math.max(0, pkgFee - paid)
      },
      nextAction: student.nextAction || 'Verify Documents',
      nextActionDueDate: student.followUpDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      nextActionPriority: 'Medium',
      nextActionStatus: 'Pending',
      learnerLicence: student.learnerLicence || {},
      drivingTest: {
        drivingTestDate: student.testDate,
        testResult: student.testStatus === 'Passed' ? 'Passed' : (student.testStatus === 'Failed' ? 'Failed' : 'Pending')
      },
      licence: student.drivingLicence || {},
      migrationStatus: 'Verified'
    });
  }
  return app;
};

// Comprehensive server-side validation helper
const validateStudentInput = async (data, isUpdate = false, currentStudentId = null) => {
  const errors = [];

  // Required: Full Name
  if (!isUpdate || data.fullName !== undefined) {
    if (!data.fullName || typeof data.fullName !== 'string' || data.fullName.trim().length < 2) {
      errors.push('Full name is required and must be at least 2 characters.');
    }
  }

  // Required: Primary Mobile
  if (!isUpdate || data.primaryMobile !== undefined) {
    if (!data.primaryMobile) {
      errors.push('Primary mobile number is required.');
    } else {
      const cleaned = cleanPhone(data.primaryMobile);
      if (!/^[6-9]\d{9}$/.test(cleaned)) {
        errors.push('Primary mobile must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      } else if (!data.confirmDuplicate) {
        const conflict = await findMobileConflict(cleaned, { excludeStudentId: currentStudentId });
        if (conflict) {
          errors.push(conflict);
        }
      }
    }
  }

  // Optional: Alternate Mobile
  if (data.alternateMobile && data.alternateMobile.trim() !== '') {
    const cleanedAlt = cleanPhone(data.alternateMobile);
    if (!/^[6-9]\d{9}$/.test(cleanedAlt)) {
      errors.push('Alternate mobile must be a valid 10-digit Indian mobile number.');
    }
  }

  // Fees validation
  const totalFee = data.totalFee !== undefined ? Number(data.totalFee) : (isUpdate ? undefined : 9000);
  const paidAmount = data.paidAmount !== undefined ? Number(data.paidAmount) : (isUpdate ? undefined : 0);
  const advanceAmount = data.advanceAmount !== undefined ? Number(data.advanceAmount) : (isUpdate ? undefined : 0);

  if (totalFee !== undefined && (isNaN(totalFee) || totalFee < 0)) {
    errors.push('Total Fee must be a non-negative number.');
  }
  if (paidAmount !== undefined && (isNaN(paidAmount) || paidAmount < 0)) {
    errors.push('Paid Amount must be a non-negative number.');
  }
  if (advanceAmount !== undefined && (isNaN(advanceAmount) || advanceAmount < 0)) {
    errors.push('Advance Amount must be a non-negative number.');
  }

  // Negative balance prevention for new creations
  if (!isUpdate && totalFee !== undefined && paidAmount !== undefined && advanceAmount !== undefined) {
    if ((paidAmount + advanceAmount) > totalFee) {
      errors.push(`Paid and Advance total (₹${paidAmount + advanceAmount}) cannot exceed Total Fee (₹${totalFee}). Balance cannot be negative.`);
    }
  }

  // Dates validation
  const dateFields = [
    { field: 'dob', label: 'Date of Birth' },
    { field: 'registrationDate', label: 'Registration Date' },
    { field: 'followUpDate', label: 'Follow-up Date' },
    { field: 'testDate', label: 'Test Date' }
  ];

  for (const { field, label } of dateFields) {
    if (data[field] && data[field] !== '') {
      const d = new Date(data[field]);
      if (isNaN(d.getTime())) {
        errors.push(`${label} is not a valid date.`);
      }
    }
  }

  // Batch validation
  if (data.batch && data.batch !== '') {
    const batchExists = await Batch.findById(data.batch);
    if (!batchExists) {
      errors.push('Selected batch does not exist.');
    }
  }

  return errors;
};

// Helper to find Batch IDs assigned to a logged-in Instructor (lead or secondary)
const getInstructorAssignedBatchIds = async (user) => {
  if (!user) return [];
  const orConditions = [];
  const names = new Set();

  if (user.name && user.name.trim()) {
    names.add(user.name.trim());
  }

  if (user.instructorRef) {
    orConditions.push({ instructorRef: user.instructorRef });
    const insDoc = await Instructor.findById(user.instructorRef).select('name');
    if (insDoc?.name?.trim()) {
      names.add(insDoc.name.trim());
    }
  }

  for (const n of names) {
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    orConditions.push({ instructor: new RegExp(`^${escaped}$`, 'i') });
    orConditions.push({ secondaryInstructor: new RegExp(escaped, 'i') });
  }

  if (orConditions.length === 0) return [];
  const batches = await Batch.find({ $or: orConditions }).select('_id');
  return batches.map((b) => b._id);
};

// Collect student IDs assigned to an instructor via individual/quick Schedules or logged Classes
const getInstructorAccessibleStudentIds = async (user) => {
  if (!user) return [];
  const names = new Set();
  if (user.name?.trim()) names.add(user.name.trim());
  if (user.instructorRef) {
    const insDoc = await Instructor.findById(user.instructorRef).select('name').lean();
    if (insDoc?.name?.trim()) names.add(insDoc.name.trim());
  }

  const orConditions = [];
  if (user.instructorRef) {
    orConditions.push({ instructorRef: user.instructorRef });
  }
  for (const n of names) {
    const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    orConditions.push({ instructor: new RegExp(`^${escaped}$`, 'i') });
  }
  if (orConditions.length === 0) return [];

  const [schedules, classes] = await Promise.all([
    Schedule.find({
      $or: orConditions,
      status: { $ne: 'Cancelled' },
      state: { $ne: 'Voided' },
    })
      .select('student students')
      .lean(),
    Class.find({
      $or: orConditions,
      isVoid: { $ne: true },
    })
      .select('student')
      .lean(),
  ]);

  const ids = new Set();
  schedules.forEach((sch) => {
    if (sch.student) ids.add(String(sch.student));
    if (Array.isArray(sch.students)) {
      sch.students.forEach((stId) => {
        if (stId) ids.add(String(stId));
      });
    }
  });
  classes.forEach((c) => {
    if (c.student) ids.add(String(c.student));
  });

  return Array.from(ids);
};

const canInstructorAccessStudent = async (user, student) => {
  const assignedBatchIds = await getInstructorAssignedBatchIds(user);
  const stuBatchId = String(student.batch?._id || student.batch || '');
  const stuInsId = String(student.assignedInstructor?._id || student.assignedInstructor || '');
  if (stuBatchId && assignedBatchIds.some((id) => String(id) === stuBatchId)) return true;
  if (user.instructorRef && stuInsId === String(user.instructorRef)) return true;
  const accessibleIds = await getInstructorAccessibleStudentIds(user);
  return accessibleIds.includes(String(student._id));
};

// @desc    Get all students with advanced search, filtering & pagination
// @route   GET /api/students
const getStudents = async (req, res, next) => {
  try {
    const {
      search,
      studentId,
      mobile,
      category,
      batch,
      status,
      licenceStatus,
      feeStatus,
      trainingStatus,
      course,
      gender,
      startDate,
      endDate,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      page = 1,
      limit,
      all
    } = req.query;

    const query = {};

    // Instructors only see students assigned to their batches, directly assigned, or scheduled/taught in quick classes
    if (req.user?.role === 'Instructor') {
      const [assignedBatchIds, accessibleStudentIds] = await Promise.all([
        getInstructorAssignedBatchIds(req.user),
        getInstructorAccessibleStudentIds(req.user),
      ]);
      const insScope = [];
      if (assignedBatchIds.length > 0) {
        insScope.push({ batch: { $in: assignedBatchIds } });
      }
      if (req.user.instructorRef) {
        insScope.push({ assignedInstructor: req.user.instructorRef });
      }
      if (accessibleStudentIds.length > 0) {
        insScope.push({ _id: { $in: accessibleStudentIds } });
      }
      if (insScope.length === 0) {
        if (limit === 'all' || all === 'true') {
          return res.json([]);
        }
        return res.json({
          students: [],
          pagination: { total: 0, page: 1, totalPages: 1, limit: parseInt(limit, 10) || 20 }
        });
      }
      query.$and = query.$and || [];
      query.$and.push({ $or: insScope });
    }

    // Global multi-field search across all 26 fields
    if (search && search.trim()) {
      const s = search.trim();
      query.$or = [
        { studentId: { $regex: s, $options: 'i' } },
        { fullName: { $regex: s, $options: 'i' } },
        { primaryMobile: { $regex: s, $options: 'i' } },
        { alternateMobile: { $regex: s, $options: 'i' } },
        { sarathiAppNo: { $regex: s, $options: 'i' } },
        { applicationNo: { $regex: s, $options: 'i' } },
        { category: { $regex: s, $options: 'i' } },
        { guardian: { $regex: s, $options: 'i' } },
        { vehicleType: { $regex: s, $options: 'i' } },
        { licenceServiceType: { $regex: s, $options: 'i' } },
        { notes: { $regex: s, $options: 'i' } },
        { verificationNotes: { $regex: s, $options: 'i' } },
        { 'address.place': { $regex: s, $options: 'i' } },
        { 'address.pincode': { $regex: s, $options: 'i' } },
        { aliasSourceName: { $regex: s, $options: 'i' } }
      ];
    }

    if (studentId) {
      query.studentId = { $regex: studentId.trim(), $options: 'i' };
    }

    if (mobile) {
      query.primaryMobile = { $regex: mobile.trim(), $options: 'i' };
    }

    if (category) {
      query.category = { $regex: category.trim(), $options: 'i' };
    }

    if (batch) {
      if (req.user?.role === 'Instructor') {
        const allowedSet = new Set((query.batch?.$in || []).map((id) => String(id)));
        if (!allowedSet.has(String(batch))) {
          if (limit === 'all' || all === 'true') {
            return res.json([]);
          }
          return res.json({
            students: [],
            pagination: { total: 0, page: 1, totalPages: 1, limit: parseInt(limit, 10) || 20 }
          });
        }
        query.batch = batch;
      } else if (batch === 'unassigned') {
        query.batch = { $in: [null, undefined] };
      } else {
        query.batch = batch;
      }
    }

    if (status) {
      query.currentStatus = status;
    }

    if (licenceStatus) {
      query['learnerLicence.status'] = licenceStatus;
    }

    if (trainingStatus) {
      query['trainingProgress.status'] = trainingStatus;
    }

    if (course) {
      query.coursePackage = { $regex: course, $options: 'i' };
    }

    if (gender) {
      query.gender = gender;
    }

    if (startDate || endDate) {
      query.registrationDate = {};
      if (startDate) query.registrationDate.$gte = new Date(startDate);
      if (endDate) query.registrationDate.$lte = new Date(endDate);
    }

    // Sorting
    const sort = {};
    const order = sortOrder === 'asc' ? 1 : -1;
    if (sortBy === 'name' || sortBy === 'fullName') {
      sort.fullName = order;
    } else if (sortBy === 'studentId') {
      sort.studentId = order;
    } else if (sortBy === 'registrationDate') {
      sort.registrationDate = order;
    } else {
      sort[sortBy] = order;
    }

    // Support 'limit=all' or 'all=true' for dropdowns or unpaginated callers
    if (limit === 'all' || all === 'true') {
      const allStudents = await Student.find(query)
        .populate('batch', 'name courseLicenceType session startTime endTime instructor')
        .populate('assignedInstructor', 'name mobile')
        .sort(sort);

      // If client also filtered by virtual feeStatus
      let filtered = allStudents;
      if (feeStatus) {
        filtered = filtered.filter(s => s.feeStatus === feeStatus);
      }
      return res.json(filtered);
    }

    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 20;
    const skip = (pageNum - 1) * limitNum;

    const total = await Student.countDocuments(query);
    const students = await Student.find(query)
      .populate('batch', 'name courseLicenceType session startTime endTime instructor')
      .populate('assignedInstructor', 'name mobile')
      .sort(sort)
      .skip(skip)
      .limit(limitNum);

    // If client requested paginated object:
    res.json({
      students,
      pagination: {
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum) || 1,
        limit: limitNum
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single student by ID
// @route   GET /api/students/:id
const getStudentById = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id)
      .populate('batch')
      .populate('assignedInstructor', 'name mobile')
      .populate('batchHistory.batch', 'name session instructor startTime endTime')
      .populate('enquiry');

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    res.json(student);
  } catch (error) {
    next(error);
  }
};

// @desc    Get full student operational profile with all tabbed history
// @route   GET /api/students/:id/details
const getStudentDetails = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id)
      .populate('batch')
      .populate('assignedInstructor', 'name mobile')
      .populate('batchHistory.batch', 'name session instructor startTime endTime')
      .populate('enquiry');

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    await ensureStudentApplication(student);

    const userApplications = await Application.find({ student: student._id })
      .populate('batch', 'name startTime endTime')
      .populate('primaryInstructor', 'name mobile')
      .populate('assignedVehicle', 'vehicleNumber')
      .sort({ createdAt: -1 });

    const appIds = userApplications.map(a => a.applicationId).filter(Boolean);

    const [classes, payments, attendances, documents, auditTimeline] = await Promise.all([
      Class.find({ student: student._id }).sort({ classDate: -1 }),
      Payment.find({ student: student._id }).sort({ paymentDate: -1 }),
      Attendance.find({ student: student._id }).sort({ date: -1 }),
      StudentDocument.find({ student: student._id }).populate('verifiedBy', 'name role').sort({ createdAt: -1 }),
      AuditLog.find({
        $or: [
          { entityId: student.studentId },
          { entityId: String(student._id) },
          { entityId: { $in: appIds } },
          { 'details.studentId': student.studentId }
        ]
      }).sort({ timestamp: -1 }).limit(50)
    ]);
    const applications = userApplications;

    // Financial calculations
    const totalPaymentsReceived = payments.reduce((acc, curr) => acc + (curr.amount || 0), 0);
    const balance = (student.totalFee || 0) - (student.paidAmount || 0) - (student.advanceAmount || 0);

    // Attendance stats
    const totalAttendanceSessions = attendances.length;
    const presentSessions = attendances.filter(a => a.status === 'Present').length;
    const attendancePercentage = totalAttendanceSessions > 0
      ? Math.round((presentSessions / totalAttendanceSessions) * 100)
      : 0;

    // Training aggregations from Class log
    let roadCount = 0;
    let hTrackCount = 0;
    let bikeCount = 0;
    let totalKm = 0;
    let totalHours = 0;

    classes.forEach(c => {
      totalKm += (c.km || 0);
      totalHours += (c.hours || 0);
      const t = (c.trainingType || '').toLowerCase();
      if (t.includes('road')) roadCount++;
      if (t.includes('h') || t.includes('track') || t.includes('reverse')) hTrackCount++;
      if (t.includes('bike') || t.includes('2 wheeler')) bikeCount++;
    });

    res.json({
      student,
      classes,
      payments,
      attendance: attendances,
      applications: applications || [],
      timeline: auditTimeline && auditTimeline.length > 0 ? auditTimeline : student.timeline,
      stats: {
        attendance: {
          total: totalAttendanceSessions,
          present: presentSessions,
          percentage: attendancePercentage
        },
        training: {
          totalClasses: classes.length,
          roadCount: roadCount || student.trainingProgress?.roadClassesCount || 0,
          hTrackCount: hTrackCount || student.trainingProgress?.hTrackClassesCount || 0,
          bikeCount: bikeCount || student.trainingProgress?.bikeClassesCount || 0,
          totalKm: totalKm || student.trainingProgress?.totalKm || 0,
          totalHours: totalHours || student.trainingProgress?.totalHours || 0,
          roadEquivalent: Math.round(((totalKm || student.trainingProgress?.totalKm || 0) / 5) * 10) / 10,
          hEquivalent: Math.round(((totalHours || student.trainingProgress?.totalHours || 0) / 3) * 10) / 10,
          equivalentClasses: student.trainingProgress?.equivalentClasses !== undefined
            ? student.trainingProgress.equivalentClasses
            : Math.round(((totalKm / 5) + (totalHours / 3) + bikeCount) * 10) / 10,
          requiredClasses: student.trainingProgress?.requiredClasses || 20,
          pendingClasses: student.trainingProgress?.pendingClasses !== undefined
            ? student.trainingProgress.pendingClasses
            : Math.max(0, Math.round(((student.trainingProgress?.requiredClasses || 20) - ((totalKm / 5) + (totalHours / 3) + bikeCount)) * 10) / 10),
          completionPercentage: student.trainingProgress?.completionPercentage !== undefined
            ? student.trainingProgress.completionPercentage
            : Math.min(100, Math.round((((totalKm / 5) + (totalHours / 3) + bikeCount) / (student.trainingProgress?.requiredClasses || 20)) * 100)),
          status: student.trainingProgress?.status || (classes.length > 0 ? 'In Progress' : 'Not Started')
        }
      },
      feeSummary: {
        totalFee: student.totalFee || 0,
        paidAmount: student.paidAmount || 0,
        advanceAmount: student.advanceAmount || 0,
        paymentsLoggedSum: totalPaymentsReceived,
        balance,
        feeStatus: student.feeStatus
      },
      documents: documents || []
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create new student with atomic ID & timeline log
// @route   POST /api/students
const createStudent = async (req, res, next) => {
  try {
    // 1. Check for duplicate student unless user confirmed duplicate
    if (!req.body.confirmDuplicate) {
      const duplicate = await checkDuplicateStudent({
        mobile: req.body.primaryMobile,
        alternateMobile: req.body.alternateMobile,
        fullName: req.body.fullName
      });
      if (duplicate) {
        return res.status(409).json({
          isDuplicate: true,
          message: 'Possible Existing Student found in system',
          duplicateStudent: {
            _id: duplicate._id,
            studentId: duplicate.studentId,
            fullName: duplicate.fullName,
            primaryMobile: duplicate.primaryMobile,
            currentStatus: duplicate.currentStatus
          }
        });
      }
    }

    const errors = await validateStudentInput(req.body, false);
    if (errors.length > 0) {
      res.status(400);
      throw new Error(errors.join(' '));
    }

    let studentId;
    if (req.body.studentId && typeof req.body.studentId === 'string' && req.body.studentId.trim()) {
      const existingId = await Student.findOne({ studentId: req.body.studentId.trim() });
      if (!existingId) {
        studentId = req.body.studentId.trim();
      } else {
        studentId = await generateStudentId();
      }
    } else {
      studentId = await generateStudentId();
    }

    const cleanPrimaryMobile = cleanPhone(req.body.primaryMobile);
    const cleanAlternateMobile = req.body.alternateMobile ? cleanPhone(req.body.alternateMobile) : undefined;

    const totalFeeNum = req.body.totalFee !== undefined ? Number(req.body.totalFee) : 9000;
    const paidAmountNum = req.body.paidAmount !== undefined ? Number(req.body.paidAmount) : 0;
    const advanceAmountNum = req.body.advanceAmount !== undefined ? Number(req.body.advanceAmount) : 0;

    // Initial batch assignment record if batch provided
    const initialBatchHistory = [];
    if (req.body.batch) {
      const assignedBatch = await Batch.findById(req.body.batch);
      if (assignedBatch) {
        initialBatchHistory.push({
          batch: assignedBatch._id,
          batchName: assignedBatch.name,
          assignedDate: new Date(),
          reason: 'Initial Batch Enrolment'
        });
      }
    }

    // Initial timeline event
    const initialTimeline = [
      {
        action: 'Student Registration',
        category: 'Registration',
        description: `Student registered in CRM with ID ${studentId} for ${req.body.coursePackage || 'LMV'}`,
        timestamp: new Date(),
        performedBy: req.user ? req.user.name : 'System'
      }
    ];

    if (req.body.batch) {
      initialTimeline.push({
        action: 'Batch Enrolment',
        category: 'Batch',
        description: `Initial assignment to batch upon registration`,
        timestamp: new Date(),
        performedBy: req.user ? req.user.name : 'System'
      });
    }

    if (advanceAmountNum > 0 || paidAmountNum > 0) {
      initialTimeline.push({
        action: 'Fee Payment Recorded',
        category: 'Payment',
        description: `Initial deposit: Paid ₹${paidAmountNum}, Advance ₹${advanceAmountNum}`,
        timestamp: new Date(),
        performedBy: req.user ? req.user.name : 'System'
      });
    }

    const sarathiAppNo = req.body.sarathiAppNo || req.body.applicationNo || '';

    let servicesList = Array.isArray(req.body.services) ? req.body.services.filter(Boolean) : [];
    let licenceServiceType = req.body.licenceServiceType || '';
    if (servicesList.length > 0) {
      licenceServiceType = servicesList.join(', ');
    } else if (licenceServiceType) {
      servicesList = licenceServiceType.split(',').map(s => s.trim()).filter(Boolean);
    }

    const studentData = {
      ...req.body,
      studentId,
      fullName: req.body.fullName.trim(),
      category: req.body.category || 'A – New Application',
      services: servicesList,
      licenceServiceType,
      guardian: req.body.guardian ? req.body.guardian.trim() : '',
      aliasSourceName: req.body.aliasSourceName ? req.body.aliasSourceName.trim() : '',
      leadSource: req.body.leadSource || 'Walk-in',
      referral: req.body.referral ? req.body.referral.trim() : '',
      primaryMobile: cleanPrimaryMobile,
      alternateMobile: cleanAlternateMobile,
      sarathiAppNo,
      applicationNo: sarathiAppNo,
      totalFee: totalFeeNum,
      paidAmount: paidAmountNum,
      advanceAmount: advanceAmountNum,
      batch: req.body.batch || undefined,
      batchHistory: initialBatchHistory,
      dob: req.body.dob || undefined,
      llTestDate: req.body.llTestDate || undefined,
      finalTestDate: req.body.finalTestDate || undefined,
      testDate: req.body.finalTestDate || req.body.testDate || undefined,
      registrationDate: req.body.registrationDate || new Date(),
      followUpDate: req.body.followUpDate || undefined,
      verificationNotes: req.body.verificationNotes ? req.body.verificationNotes.trim() : '',
      application: req.body.application ? req.body.application.trim() : '',
      timeline: initialTimeline
    };

    const student = await Student.create(studentData);

    // 2. Automatically create initial Application record
    const appId = await generateApplicationId();
    const netPayable = totalFeeNum;
    const initialReceived = paidAmountNum + advanceAmountNum;

    const application = await Application.create({
      applicationId: appId,
      student: student._id,
      studentId: student.studentId,
      serviceType: req.body.licenceServiceType || req.body.serviceType || 'Fresh Licence',
      licenceType: req.body.licenceCategory || 'LMV+MCWG',
      vehicleClass: req.body.vehicleType || '4 Wheeler',
      coursePackage: req.body.coursePackage || 'LMV+MCWG (Fresh Licence)',
      applicationDate: studentData.registrationDate,
      lifecycleStatus: req.body.workflowStage || req.body.currentStatus || 'Registered',
      batch: studentData.batch || null,
      feeStructure: {
        packageFee: totalFeeNum,
        rtoServiceFee: 0,
        retestFee: 0,
        otherCharges: 0,
        discount: 0,
        netPayable,
        totalReceived: initialReceived,
        balanceDue: Math.max(0, netPayable - initialReceived)
      },
      nextAction: req.body.nextAction || 'Submit Documents',
      nextActionDueDate: req.body.followUpDate ? new Date(req.body.followUpDate) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      nextActionAssignedTo: 'Office Desk',
      nextActionPriority: req.body.nextActionPriority || 'Medium',
      nextActionStatus: 'Pending',
      notes: req.body.notes || ''
    });

    // 3. Create initial Payment transaction if initial deposit was made
    if (initialReceived > 0) {
      const counter = await Counter.findByIdAndUpdate(
        { _id: 'receiptNo' },
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
      );
      const receiptNo = `BENZ-REC-${String(counter.seq).padStart(4, '0')}`;
      const initAmount = initialReceived;
      const initType = paidAmountNum > 0 ? 'Fee Payment' : 'Advance Payment';

      await Payment.create({
        receiptNo,
        student: student._id,
        application: application._id,
        applicationId: application.applicationId,
        receivedBy: req.user ? req.user.name : 'Office Staff',
        amount: initAmount,
        paymentType: initType,
        paymentMethod: 'Cash',
        previousBalance: netPayable,
        balanceAfter: Math.max(0, netPayable - initAmount),
        feeBreakdown: {
          packageFee: totalFeeNum,
          netPayable,
          totalReceived: initAmount,
          balanceDue: Math.max(0, netPayable - initAmount)
        },
        status: 'Completed',
        recordedBy: req.user ? req.user._id : null
      });
    }

    // 4. Record creation in central AuditLog
    await AuditLog.logAction({
      user: req.user,
      action: 'Student Created',
      entity: 'Student',
      entityId: student.studentId,
      details: {
        studentId: student.studentId,
        fullName: student.fullName,
        applicationId: application.applicationId
      },
      req
    });

    const populatedStudent = await Student.findById(student._id).populate('batch');
    res.status(201).json(populatedStudent);
  } catch (error) {
    next(error);
  }
};

// @desc    Update student
// @route   PUT /api/students/:id
const updateStudent = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    // Never allow client to mutate studentId
    delete req.body.studentId;
    if (req.body.assignedInstructor === '') {
      req.body.assignedInstructor = null;
    }

    const errors = await validateStudentInput(req.body, true, student._id);
    if (errors.length > 0) {
      res.status(400);
      throw new Error(errors.join(' '));
    }

    // Clean phone numbers
    if (req.body.primaryMobile) {
      req.body.primaryMobile = cleanPhone(req.body.primaryMobile);
    }
    if (req.body.alternateMobile) {
      req.body.alternateMobile = cleanPhone(req.body.alternateMobile);
    }

    // Handle batch changes made through edit form
    if (req.body.batch !== undefined && String(req.body.batch) !== String(student.batch || '')) {
      const oldBatchId = student.batch;
      const newBatchId = req.body.batch || null;

      if (oldBatchId) {
        const oldBatch = await Batch.findById(oldBatchId);
        student.batchHistory.push({
          batch: oldBatchId,
          batchName: oldBatch ? oldBatch.name : 'Previous Batch',
          assignedDate: student.updatedAt || student.createdAt,
          transferredDate: new Date(),
          reason: 'Updated via Student Edit Form',
          transferredBy: req.user ? req.user._id : undefined
        });
      }

      student.timeline.push({
        action: 'Batch Changed',
        category: 'Batch',
        description: `Batch updated in student profile`,
        timestamp: new Date(),
        performedBy: req.user ? req.user.name : 'System'
      });
    }

    // Clean empty values
    if (req.body.batch === '') req.body.batch = null;
    if (req.body.dob === '') req.body.dob = null;
    if (req.body.followUpDate === '') req.body.followUpDate = null;
    if (req.body.testDate === '') req.body.testDate = null;
    if (req.body.llTestDate === '') req.body.llTestDate = null;
    if (req.body.finalTestDate === '') req.body.finalTestDate = null;
    if (req.body.finalTestDate !== undefined) {
      req.body.testDate = req.body.finalTestDate;
    }
    if (req.body.application !== undefined) req.body.application = req.body.application.trim();

    // Multi-service processing
    if (req.body.services !== undefined || req.body.licenceServiceType !== undefined) {
      let servicesList = Array.isArray(req.body.services) ? req.body.services.filter(Boolean) : [];
      let licenceServiceType = req.body.licenceServiceType || '';
      if (servicesList.length > 0) {
        req.body.licenceServiceType = servicesList.join(', ');
        req.body.services = servicesList;
      } else if (licenceServiceType) {
        req.body.services = licenceServiceType.split(',').map(s => s.trim()).filter(Boolean);
        req.body.licenceServiceType = licenceServiceType;
      } else {
        req.body.services = [];
        req.body.licenceServiceType = '';
      }
    }

    // Validate balance with updated fees
    const targetTotalFee = req.body.totalFee !== undefined ? Number(req.body.totalFee) : student.totalFee;
    const targetPaid = req.body.paidAmount !== undefined ? Number(req.body.paidAmount) : student.paidAmount;
    const targetAdvance = req.body.advanceAmount !== undefined ? Number(req.body.advanceAmount) : student.advanceAmount;

    if ((targetPaid + targetAdvance) > targetTotalFee) {
      res.status(400);
      throw new Error(`Paid and Advance total (₹${targetPaid + targetAdvance}) cannot exceed Total Fee (₹${targetTotalFee}). Balance cannot be negative.`);
    }

    // Timeline event for status change if altered
    if (req.body.currentStatus && req.body.currentStatus !== student.currentStatus) {
      student.timeline.push({
        action: 'Status Updated',
        category: 'Status',
        description: `Status changed from ${student.currentStatus} to ${req.body.currentStatus}`,
        timestamp: new Date(),
        performedBy: req.user ? req.user.name : 'System'
      });
    }

    const updatedStudent = await Student.findByIdAndUpdate(
      req.params.id,
      {
        ...req.body,
        batchHistory: student.batchHistory,
        timeline: student.timeline
      },
      { new: true, runValidators: true }
    ).populate('batch');

    // Sync linked Student User login if name, mobile, or status changed
    const linkedUser = await User.findOne({ studentRef: updatedStudent._id });
    if (linkedUser) {
      linkedUser.name = updatedStudent.fullName || linkedUser.name;
      const newCleanMob = cleanPhone(updatedStudent.primaryMobile);
      if (newCleanMob && newCleanMob.length === 10) {
        linkedUser.mobile = newCleanMob;
        const usernameTaken = await User.findOne({ username: newCleanMob, _id: { $ne: linkedUser._id } });
        if (!usernameTaken) {
          linkedUser.username = newCleanMob;
        }
      }
      if (updatedStudent.courseCompleted || updatedStudent.currentStatus === 'Completed' || updatedStudent.currentStatus === 'Dropped') {
        linkedUser.status = 'Inactive';
      }
      await linkedUser.save();
    }

    // Sync totalFee, batch, and test dates to single Application if edited directly on Student
    if (req.body.totalFee !== undefined || req.body.batch !== undefined || req.body.finalTestDate !== undefined || req.body.llTestDate !== undefined) {
      const appCount = await Application.countDocuments({ student: updatedStudent._id });
      if (appCount <= 1) {
        const latestApp = await Application.findOne({ student: updatedStudent._id }).sort({ createdAt: -1 });
        if (latestApp) {
          if (req.body.batch !== undefined) {
            latestApp.batch = updatedStudent.batch?._id || updatedStudent.batch || null;
          }
          if (req.body.finalTestDate !== undefined) {
            latestApp.drivingTest = {
              ...(latestApp.drivingTest?.toObject ? latestApp.drivingTest.toObject() : latestApp.drivingTest || {}),
              drivingTestDate: updatedStudent.finalTestDate || null
            };
          }
          if (req.body.llTestDate !== undefined) {
            latestApp.learnerLicence = {
              ...(latestApp.learnerLicence?.toObject ? latestApp.learnerLicence.toObject() : latestApp.learnerLicence || {}),
              llTestDate: updatedStudent.llTestDate || null
            };
          }
          if (req.body.totalFee !== undefined && latestApp.feeStructure) {
            const newNet = Number(updatedStudent.totalFee) || 0;
            const rec = Number(latestApp.feeStructure.totalReceived) || 0;
            const extras =
              (Number(latestApp.feeStructure.rtoServiceFee) || 0) +
              (Number(latestApp.feeStructure.retestFee) || 0) +
              (Number(latestApp.feeStructure.otherCharges) || 0) -
              (Number(latestApp.feeStructure.discount) || 0);
            latestApp.feeStructure.packageFee = Math.max(0, newNet - extras);
            latestApp.feeStructure.netPayable = newNet;
            latestApp.feeStructure.balanceDue = Math.max(0, newNet - rec);
          }
          await latestApp.save();
        }
      }
    }

    if (
      req.body.currentStatus !== undefined ||
      req.body.batch !== undefined ||
      req.body.llTestDate !== undefined ||
      req.body.finalTestDate !== undefined ||
      req.body.totalFee !== undefined ||
      req.body.nextAction !== undefined
    ) {
      const changes = [];
      if (req.body.currentStatus !== undefined) changes.push(`Status: ${updatedStudent.currentStatus}`);
      if (req.body.batch !== undefined) changes.push(`Batch: ${updatedStudent.batch?.name || 'Updated'}`);
      if (req.body.llTestDate !== undefined && updatedStudent.llTestDate) {
        changes.push(`LL Date: ${new Date(updatedStudent.llTestDate).toLocaleDateString('en-IN')}`);
      }
      if (req.body.finalTestDate !== undefined && updatedStudent.finalTestDate) {
        changes.push(`Final Test Date: ${new Date(updatedStudent.finalTestDate).toLocaleDateString('en-IN')}`);
      }
      if (req.body.totalFee !== undefined) changes.push(`Course Fee: ₹${updatedStudent.totalFee}`);
      if (req.body.nextAction !== undefined && updatedStudent.nextAction) {
        changes.push(`Next Action: ${updatedStudent.nextAction}`);
      }
      if (changes.length > 0) {
        await notifyStudent({
          studentId: updatedStudent._id,
          category: 'profile',
          title: 'Profile & Training Details Updated',
          message: changes.join(' • '),
          link: '/?tab=home',
          actorName: req.user?.name || 'Office Staff'
        });
      }
    }

    res.json(updatedStudent);
  } catch (error) {
    next(error);
  }
};

// @desc    Update student status
// @route   PATCH /api/students/:id/status
const updateStudentStatus = async (req, res, next) => {
  try {
    const { status, remarks } = req.body;
    const student = await Student.findById(req.params.id);

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    const oldStatus = student.currentStatus;
    student.currentStatus = status;

    student.timeline.push({
      action: 'Status Changed',
      category: 'Status',
      description: `Status changed from ${oldStatus} to ${status}${remarks ? ` (${remarks})` : ''}`,
      timestamp: new Date(),
      performedBy: req.user ? req.user.name : 'Staff'
    });

    await student.save();
    res.json(student);
  } catch (error) {
    next(error);
  }
};

// @desc    Transfer student between batches with full audit history
// @route   POST /api/students/:id/batch-transfer
const transferStudentBatch = async (req, res, next) => {
  try {
    const { newBatchId, reason } = req.body;
    const student = await Student.findById(req.params.id);

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    let targetBatch = null;
    if (newBatchId) {
      targetBatch = await Batch.findById(newBatchId);
      if (!targetBatch) {
        res.status(400);
        throw new Error('Target batch does not exist.');
      }
    }

    const oldBatchId = student.batch;
    let oldBatchName = 'Unassigned';
    if (oldBatchId) {
      const oldBatch = await Batch.findById(oldBatchId);
      if (oldBatch) oldBatchName = oldBatch.name;
    }

    // Preserve previous batch in history
    if (oldBatchId) {
      student.batchHistory.push({
        batch: oldBatchId,
        batchName: oldBatchName,
        assignedDate: student.updatedAt || student.createdAt,
        transferredDate: new Date(),
        reason: reason || 'Batch transfer requested',
        transferredBy: req.user ? req.user._id : undefined
      });
    }

    student.batch = newBatchId || null;

    student.timeline.push({
      action: 'Batch Transfer',
      category: 'Batch',
      description: `Transferred from [${oldBatchName}] to [${targetBatch ? targetBatch.name : 'Unassigned'}]. Reason: ${reason || 'Operational adjustment'}`,
      timestamp: new Date(),
      performedBy: req.user ? req.user.name : 'Staff'
    });

    await student.save();

    const populatedStudent = await Student.findById(student._id)
      .populate('batch')
      .populate('batchHistory.batch');

    res.json({
      message: 'Student transferred successfully with history preserved.',
      student: populatedStudent
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Add document record to student
// @route   POST /api/students/:id/documents
const addStudentDocument = async (req, res, next) => {
  try {
    const { docType, fileName, fileUrl, verificationStatus = 'Pending', remarks = '' } = req.body;
    const student = await Student.findById(req.params.id);

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    if (!docType) {
      res.status(400);
      throw new Error('Document Type is required.');
    }

    student.documents.push({
      docType,
      fileName: fileName || `${docType}.pdf`,
      fileUrl: fileUrl || '',
      uploadedDate: new Date(),
      verificationStatus,
      remarks
    });

    student.timeline.push({
      action: 'Document Uploaded',
      category: 'Licence',
      description: `Uploaded document: ${docType} (${verificationStatus})`,
      timestamp: new Date(),
      performedBy: req.user ? req.user.name : 'Staff'
    });

    await student.save();
    res.status(201).json(student.documents);
  } catch (error) {
    next(error);
  }
};

// @desc    Update document verification status
// @route   PATCH /api/students/:id/documents/:docId
const updateDocumentStatus = async (req, res, next) => {
  try {
    const { verificationStatus, remarks } = req.body;
    const student = await Student.findById(req.params.id);

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    const doc = student.documents.id(req.params.docId);
    if (!doc) {
      res.status(404);
      throw new Error('Document record not found');
    }

    if (verificationStatus) doc.verificationStatus = verificationStatus;
    if (remarks !== undefined) doc.remarks = remarks;

    student.timeline.push({
      action: 'Document Verified',
      category: 'Licence',
      description: `Document "${doc.docType}" marked as ${verificationStatus}`,
      timestamp: new Date(),
      performedBy: req.user ? req.user.name : 'Staff'
    });

    await student.save();
    res.json(doc);
  } catch (error) {
    next(error);
  }
};

// @desc    Delete student (Superadmin only)
// @route   DELETE /api/students/:id
const deleteStudent = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);

    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    // Clean up linked applications, classes, payments, attendance, documents, and student login
    await Promise.all([
      Application.deleteMany({ student: student._id }),
      Class.deleteMany({ student: student._id }),
      Payment.deleteMany({ student: student._id }),
      Attendance.deleteMany({ student: student._id }),
      StudentDocument.deleteMany({ student: student._id }),
      User.deleteMany({ studentRef: student._id })
    ]);

    await Student.findByIdAndDelete(req.params.id);

    res.json({ message: 'Student and related records deleted successfully' });
  } catch (error) {
    next(error);
  }
};

// @desc    Bulk Import Students from JSON array (Excel/CSV parsed)
// @route   POST /api/students/bulk-import
const bulkImportStudents = async (req, res, next) => {
  try {
    const { students } = req.body;
    if (!Array.isArray(students) || students.length === 0) {
      res.status(400);
      throw new Error('Please provide an array of student records to import.');
    }

    // Pre-fetch all batches for fast name matching
    const allBatches = await Batch.find().select('_id name');
    const batchMap = new Map();
    allBatches.forEach((b) => {
      if (b.name) {
        batchMap.set(b.name.toLowerCase().trim(), b._id);
      }
    });

    const createdStudents = [];
    const skippedRecords = [];
    const warningRecords = [];

    for (let i = 0; i < students.length; i++) {
      const item = students[i];
      const fullName = item.fullName || item.name || item['Full Name'] || item['Student Name'] || item['Name'];

      if (!fullName) {
        skippedRecords.push({ row: i + 1, reason: 'Missing Candidate Name' });
        continue;
      }

      let rawMobile = item.primaryMobile || item.mobile || item['Mobile'] || item['Primary Mobile'] || item['Phone'] || item.alternateMobile || item['Alt Mobile'];
      let cleanedMobile = cleanPhone(rawMobile);

      if (!cleanedMobile || !/^[6-9]\d{9}$/.test(cleanedMobile)) {
        skippedRecords.push({ row: i + 1, name: fullName, reason: 'Missing or invalid 10-digit Indian mobile number' });
        continue;
      }

      let duplicateMobileWarning = null;

      // Check if student with this mobile already exists
      const existing = await Student.findOne({
        primaryMobile: cleanedMobile,
        currentStatus: { $ne: 'Dropped' }
      });
      if (existing) {
        if (cleanedMobile.startsWith('90000')) {
          const randSuffix = String(Math.floor(10000 + Math.random() * 90000));
          cleanedMobile = `90000${randSuffix}`;
        } else {
          duplicateMobileWarning = `Mobile already registered under ${existing.studentId}`;
          warningRecords.push({
            row: i + 1,
            name: fullName,
            mobile: cleanedMobile,
            reason: `Mobile already registered under ${existing.studentId}`
          });
        }
      }

      // Match batch if provided
      let batchId = null;
      const rawBatch = item.batchName || item.batch || item['Batch'] || item['Batch Name'];
      if (rawBatch && typeof rawBatch === 'string') {
        const matchedId = batchMap.get(rawBatch.toLowerCase().trim());
        if (matchedId) batchId = matchedId;
      }

      // Fees parsing
      const totalFee = Number(item.totalFee || item['Total Fee'] || item['Course Fee'] || 9000);
      const paidAmount = Number(item.paidAmount || item['Paid Amount'] || item['Paid'] || 0);
      const advanceAmount = Number(item.advanceAmount || item['Advance Amount'] || item['Advance'] || 0);

      // Student ID: use provided Student ID if valid & non-duplicate, else generate atomic STU ID
      const customId = item.studentId || item['Student ID'] || item['ID'];
      let studentId;
      if (customId && typeof customId === 'string' && customId.trim()) {
        const existingId = await Student.findOne({ studentId: customId.trim() });
        if (!existingId) {
          studentId = customId.trim();
        } else {
          studentId = await generateStudentId();
        }
      } else {
        studentId = await generateStudentId();
      }

      // All 26 Excel fields mapping
      const category = item.category || item['Category'] || '';
      const gender = ['Male', 'Female', 'Other'].includes(item.gender || item['Gender']) ? (item.gender || item['Gender']) : 'Male';
      const vehicleType = item.vehicleType || item['Vehicle / COV'] || item['Vehicle/COV'] || item['Vehicle Type'] || '4 Wheeler';
      
      const rawServices = item.services || item.licenceServiceType || item.service || item['Service'] || item['Service Type'] || '';
      let servicesList = [];
      let licenceServiceType = '';
      if (Array.isArray(rawServices)) {
        servicesList = rawServices.filter(Boolean);
        licenceServiceType = servicesList.join(', ');
      } else if (rawServices) {
        licenceServiceType = String(rawServices).trim();
        servicesList = licenceServiceType.split(',').map(s => s.trim()).filter(Boolean);
      }

      const coursePackage = item.coursePackage || item['Course Package'] || item['Course'] || (licenceServiceType ? `${licenceServiceType} (${vehicleType})` : vehicleType);
      const sarathiAppNo = item.sarathiAppNo || item['Sarathi App No'] || item['Sarathi App No.'] || item['Application No'] || item['applicationNo'] || '';
      const currentStatus = item.currentStatus || item['Status'] || 'Active';
      const nextAction = item.nextAction || item['Next Action'] || '';

      // Robust Excel Date Parser Helper
      const parseServerExcelDate = (val) => {
        if (val === undefined || val === null || val === '') return null;
        if (val instanceof Date) {
          if (isNaN(val.getTime())) return null;
          const y = val.getFullYear();
          return (y >= 1900 && y <= 2100) ? val : null;
        }

        const str = String(val).trim();
        if (!str) return null;

        // Handle Excel Serial Numbers (e.g. 39308, 38000, 42000, 46000)
        const num = Number(str);
        if (!isNaN(num) && num > 1000 && num < 100000) {
          const utc_days = Math.floor(num - 25569);
          const utc_value = utc_days * 86400;
          const d = new Date(utc_value * 1000);
          if (!isNaN(d.getTime())) {
            const y = d.getFullYear();
            if (y >= 1900 && y <= 2100) return d;
          }
          return null;
        }

        // Handle DD/MM/YYYY or DD-MM-YYYY (Indian format)
        const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
        if (dmyMatch) {
          let day = parseInt(dmyMatch[1], 10);
          let month = parseInt(dmyMatch[2], 10) - 1;
          let year = parseInt(dmyMatch[3], 10);
          if (year < 100) year += year < 50 ? 2000 : 1900;
          if (year >= 1900 && year <= 2100 && month >= 0 && month <= 11 && day >= 1 && day <= 31) {
            const d = new Date(year, month, day);
            return isNaN(d.getTime()) ? null : d;
          }
        }

        // Handle YYYY-MM-DD or YYYY/MM/DD
        const ymdMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
        if (ymdMatch) {
          let year = parseInt(ymdMatch[1], 10);
          let month = parseInt(ymdMatch[2], 10) - 1;
          let day = parseInt(ymdMatch[3], 10);
          if (year >= 1900 && year <= 2100 && month >= 0 && month <= 11 && day >= 1 && day <= 31) {
            const d = new Date(year, month, day);
            return isNaN(d.getTime()) ? null : d;
          }
        }

        const d = new Date(str);
        if (!isNaN(d.getTime())) {
          const y = d.getFullYear();
          if (y >= 1900 && y <= 2100) return d;
        }

        return null;
      };

      // All Dates parsing (Next Action Date, LL Test Date, Final Test Date, DOB)
      const rawNextDate = item.nextActionDate || item['Next Action Date'] || item['followUpDate'];
      const followUpDate = parseServerExcelDate(rawNextDate);

      const rawLlDate = item.llTestDate || item['LL Test Date'];
      const llTestDate = parseServerExcelDate(rawLlDate);

      const rawFinalDate = item.finalTestDate || item['Final Test Date'] || item['Test Date'];
      const finalTestDate = parseServerExcelDate(rawFinalDate);

      const rawDob = item.dob || item['DOB'] || item['Date of Birth'];
      const dob = parseServerExcelDate(rawDob);

      const bloodGroup = item.bloodGroup || item['Blood'] || item['Blood Group'] || '';
      const guardian = item.guardian || item['Guardian'] || '';
      const altMobile = item.alternateMobile || item['Alt Mobile'] || item['Alternate Mobile'] ? cleanPhone(item.alternateMobile || item['Alt Mobile'] || item['Alternate Mobile']) : '';
      const rawAddress = item.address || item['Address'] || '';
      const pincode = item.pincode || item['Pincode'] || '';
      const verificationNotes = item.verificationNotes || item['Verification'] || item['Verification Notes'] || '';
      const aliasSourceName = item.aliasSourceName || item['Source'] || item['Alias Source Name'] || 'Bulk Intake Import';
      const notes = item.notes || item['Notes'] || item['Remarks'] || 'Imported via Bulk Intake';

      const newStudent = await Student.create({
        studentId,
        fullName: String(fullName).trim(),
        category,
        gender,
        primaryMobile: cleanedMobile,
        alternateMobile: altMobile,
        dob,
        bloodGroup,
        guardian,
        emergencyContact: guardian ? { name: guardian, relation: 'Guardian', phone: '' } : undefined,
        address: {
          houseName: '',
          place: rawAddress,
          postOffice: '',
          district: 'Malappuram',
          pincode
        },
        aliasSourceName,
        coursePackage,
        vehicleType,
        services: servicesList,
        licenceServiceType,
        licenceCategory: item.licenceCategory || 'LMV',
        sarathiAppNo,
        applicationNo: sarathiAppNo,
        batch: batchId,
        llTestDate,
        finalTestDate,
        testDate: finalTestDate,
        currentStatus,
        nextAction,
        followUpDate,
        totalFee: isNaN(totalFee) ? 9000 : totalFee,
        paidAmount: isNaN(paidAmount) ? 0 : paidAmount,
        advanceAmount: isNaN(advanceAmount) ? 0 : advanceAmount,
        verificationNotes,
        notes,
        trainingProgress: {
          status: 'Not Started',
          requiredClasses: 20,
          pendingClasses: 20,
          equivalentClasses: 0,
          completionPercentage: 0
        },
        timeline: [
          {
            action: 'Bulk Intake Registration',
            category: 'Registration',
            description: `Candidate registered via Bulk Intake import (${studentId}). Category: ${category || 'N/A'}. Total Fee: ₹${totalFee}`,
            timestamp: new Date(),
            performedBy: req.user ? req.user.name : 'System'
          }
        ]
      });

      // Auto-create initial Application for imported student
      const appId = await generateApplicationId();
      const app = await Application.create({
        applicationId: appId,
        student: newStudent._id,
        studentId: newStudent.studentId,
        serviceType: 'Fresh Licence',
        licenceType: newStudent.licenceCategory || 'LMV',
        vehicleClass: newStudent.vehicleType || '4 Wheeler',
        coursePackage: newStudent.coursePackage || 'LMV+MCWG (Fresh Licence)',
        applicationDate: newStudent.registrationDate || new Date(),
        lifecycleStatus: ['Lead', 'Registered', 'Documents Pending', 'LL Processing', 'LL Approved', 'Training', 'Test Scheduled', 'Retest', 'Test Passed', 'Licence Processing', 'Completed', 'On Hold', 'Cancelled'].includes(newStudent.currentStatus) ? newStudent.currentStatus : 'Registered',
        batch: batchId || null,
        feeStructure: {
          packageFee: totalFee,
          rtoServiceFee: 0,
          retestFee: 0,
          otherCharges: 0,
          discount: 0,
          netPayable: totalFee,
          totalReceived: paidAmount + advanceAmount,
          balanceDue: Math.max(0, totalFee - paidAmount - advanceAmount)
        },
        nextAction: 'Verify Bulk Admission',
        nextActionDueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        nextActionPriority: 'Medium',
        nextActionStatus: 'Pending',
        notes: 'Imported via Bulk Intake Hub'
      });

      // If initial payment was included in import, create Payment record
      if (paidAmount > 0) {
        const counter = await Counter.findByIdAndUpdate(
          { _id: 'receiptNo' },
          { $inc: { seq: 1 } },
          { new: true, upsert: true }
        );
        const receiptNo = `BENZ-REC-${String(counter.seq).padStart(4, '0')}`;

        await Payment.create({
          receiptNo,
          student: newStudent._id,
          application: app._id,
          applicationId: app.applicationId,
          amount: paidAmount,
          paymentType: 'Fee Payment',
          paymentMethod: 'Cash',
          previousBalance: totalFee,
          balanceAfter: Math.max(0, totalFee - paidAmount - advanceAmount),
          feeBreakdown: {
            packageFee: totalFee,
            netPayable: totalFee,
            totalReceived: paidAmount,
            balanceDue: Math.max(0, totalFee - paidAmount)
          },
          status: 'Completed',
          notes: 'Initial Payment from Bulk Import',
          recordedBy: req.user ? req.user._id : null
        });
      }

      createdStudents.push(newStudent);
    }

    res.status(201).json({
      success: true,
      message: `Successfully imported ${createdStudents.length} candidate(s)${warningRecords.length > 0 ? ` (${warningRecords.length} duplicate mobile warning(s))` : ''}.`,
      importedCount: createdStudents.length,
      skippedCount: skippedRecords.length,
      warningCount: warningRecords.length,
      skippedRecords,
      warningRecords,
      students: createdStudents
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Add extra service to student and update totalFee (current + added fee)
// @route   POST /api/students/:id/add-service
const addStudentService = async (req, res, next) => {
  try {
    const { service, fee = 0, notes } = req.body;
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    if (!service || !service.trim()) {
      res.status(400);
      throw new Error('Service name is required.');
    }

    const cleanService = service.trim();
    const addedFee = Number(fee) || 0;

    // Existing services list
    let existingServices = Array.isArray(student.services) && student.services.length > 0
      ? student.services
      : (student.licenceServiceType ? student.licenceServiceType.split(',').map(s => s.trim()).filter(Boolean) : []);

    if (!existingServices.includes(cleanService)) {
      existingServices.push(cleanService);
    }

    const oldTotalFee = student.totalFee || 0;
    const newTotalFee = oldTotalFee + addedFee;

    student.services = existingServices;
    student.licenceServiceType = existingServices.join(', ');
    student.totalFee = newTotalFee;

    student.timeline.push({
      action: 'Service Added',
      category: 'General',
      description: `Added extra service: [${cleanService}] (+₹${addedFee.toLocaleString('en-IN')}). Total Fee updated from ₹${oldTotalFee.toLocaleString('en-IN')} to ₹${newTotalFee.toLocaleString('en-IN')}${notes ? ` (${notes})` : ''}`,
      timestamp: new Date(),
      performedBy: req.user ? req.user.name : 'System'
    });

    await student.save();

    // Sync added service fee to latest Application if present
    if (addedFee !== 0) {
      const latestApp = await Application.findOne({ student: student._id }).sort({ createdAt: -1 });
      if (latestApp && latestApp.feeStructure) {
        latestApp.feeStructure.otherCharges = (Number(latestApp.feeStructure.otherCharges) || 0) + addedFee;
        latestApp.feeStructure.netPayable = (Number(latestApp.feeStructure.netPayable) || oldTotalFee) + addedFee;
        const rec = Number(latestApp.feeStructure.totalReceived) || 0;
        latestApp.feeStructure.balanceDue = Math.max(0, latestApp.feeStructure.netPayable - rec);
        await latestApp.save();
      }
    }

    const populated = await Student.findById(student._id).populate('batch');

    await notifyStudent({
      studentId: student._id,
      category: 'fee',
      title: 'New Course / Service Added',
      message: `Added "${cleanService}" (+₹${addedFee.toLocaleString('en-IN')}). Total fee is now ₹${newTotalFee.toLocaleString('en-IN')}.`,
      link: '/?tab=fee',
      actorName: req.user?.name || 'Office Staff'
    });

    res.json({
      message: `Added service "${cleanService}" successfully!`,
      student: populated,
      addedFee,
      oldTotalFee,
      newTotalFee
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Check duplicate student before creation
// @route   GET /api/students/check-duplicate
const checkDuplicate = async (req, res, next) => {
  try {
    const { mobile, alternateMobile, fullName } = req.query;
    const existing = await checkDuplicateStudent({ mobile, alternateMobile, fullName });
    if (existing) {
      return res.json({
        isDuplicate: true,
        message: 'Possible Existing Student found in system',
        duplicateStudent: existing
      });
    }
    res.json({ isDuplicate: false });
  } catch (err) {
    next(err);
  }
};

// @desc    Get student class slip data for printing / download
// @route   GET /api/students/:id/class-slip
const getStudentClassSlip = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id).populate('batch');
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (req.user?.role === 'Instructor') {
      const allowed = await canInstructorAccessStudent(req.user, student);
      if (!allowed) {
        res.status(403);
        throw new Error('Not authorized to view a student outside your assigned batches or students');
      }
    }

    const app = await Application.findOne({ student: student._id }).sort({ createdAt: -1 })
      .populate('primaryInstructor', 'name mobile')
      .populate('assignedVehicle', 'vehicleNumber');

    const classes = await Class.find({
      student: student._id,
      status: { $ne: 'Cancelled' }
    }).sort({ classDate: 1 });

    const roadClasses = [];
    const hPracticeClasses = [];
    let totalKm = 0;
    let totalHPractices = 0;

    classes.forEach((c) => {
      const type = (c.trainingType || '').toLowerCase();
      const km = Number(c.kmDriven || c.km || 0);
      const hCount = Number(c.hPracticeCount || (type.includes('h') ? 1 : 0));

      if (km > 0 || type.includes('road')) {
        totalKm += km;
        roadClasses.push({
          date: c.classDate,
          instructor: c.instructor || app?.primaryInstructor?.name || 'Instructor',
          kmStart: c.kmStart || 0,
          kmEnd: c.kmEnd || (c.kmStart ? c.kmStart + km : km),
          kmDriven: km,
          duration: c.duration || (c.hours ? c.hours * 60 : 60),
          vehicle: c.vehicleNo || 'KL-10-AB-5265',
          remarks: c.notes || ''
        });
      }

      if (hCount > 0 || type.includes('h') || type.includes('track')) {
        totalHPractices += hCount;
        hPracticeClasses.push({
          date: c.classDate,
          instructor: c.instructor || app?.primaryInstructor?.name || 'Instructor',
          hPracticeCount: hCount,
          duration: c.duration || (c.hours ? c.hours * 60 : 60),
          remarks: c.notes || ''
        });
      }
    });

    // Exact R&D Calculation: 5 KM road driving = 1 Road Class, 3 H practices = 1 H Class
    const calcRoadClasses = Math.floor(totalKm / 5);
    const calcHClasses = Math.floor(totalHPractices / 3);
    const totalClasses = calcRoadClasses + calcHClasses;

    res.json({
      success: true,
      data: {
        student: {
          name: student.fullName,
          studentId: student.studentId,
          mobile: student.primaryMobile,
          vehicleType: student.vehicleType,
          coursePackage: student.coursePackage
        },
        application: {
          applicationId: app?.applicationId || '',
          serviceType: app?.serviceType || 'Fresh Licence',
          instructor: app?.primaryInstructor?.name || 'Assigned Instructor'
        },
        roadTraining: roadClasses,
        hPractice: hPracticeClasses,
        summary: {
          totalKm,
          roadClasses: calcRoadClasses,
          totalHPractices,
          hClasses: calcHClasses,
          totalClasses
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Global search across Name, Mobile, Student ID, Application No, LL No, DL No
// @route   GET /api/students/global-search
const globalSearch = async (req, res, next) => {
  try {
    const { q } = req.query;
    if (!q || !q.trim()) {
      return res.json({ success: true, results: [] });
    }

    const term = q.trim();
    const regex = new RegExp(term, 'i');

    const matchingStudents = await Student.find({
      $or: [
        { fullName: regex },
        { primaryMobile: regex },
        { alternateMobile: regex },
        { studentId: regex }
      ]
    }).limit(10);

    const studentIds = matchingStudents.map((s) => s._id);

    const matchingApps = await Application.find({
      $or: [
        { applicationId: regex },
        { 'learnerLicence.llNumber': regex },
        { 'licence.dlNumber': regex },
        { student: { $in: studentIds } }
      ]
    })
      .populate('student')
      .limit(10);

    const results = [];
    const seenStudentIds = new Set();

    matchingApps.forEach((app) => {
      if (app.student) {
        seenStudentIds.add(String(app.student._id));
        results.push({
          studentName: app.student.fullName,
          mobile: app.student.primaryMobile,
          studentId: app.student.studentId,
          applicationId: app.applicationId,
          currentStatus: app.lifecycleStatus,
          balance: app.feeStructure?.balanceDue ?? app.student.balance,
          nextAction: app.nextAction || 'N/A',
          studentMongoId: app.student._id,
          applicationMongoId: app._id
        });
      }
    });

    matchingStudents.forEach((stu) => {
      if (!seenStudentIds.has(String(stu._id))) {
        seenStudentIds.add(String(stu._id));
        results.push({
          studentName: stu.fullName,
          mobile: stu.primaryMobile,
          studentId: stu.studentId,
          applicationId: 'N/A',
          currentStatus: stu.currentStatus,
          balance: stu.balance,
          nextAction: stu.nextAction || 'N/A',
          studentMongoId: stu._id,
          applicationMongoId: null
        });
      }
    });

    res.json({
      success: true,
      results
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get Student portal login status & default credentials
// @route   GET /api/students/:id/login
const getStudentLogin = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    const cleanMob = cleanPhone(student.primaryMobile);
    const defaultUsername = cleanMob.length === 10 ? cleanMob : student.studentId.toLowerCase();
    const user = await User.findOne({ studentRef: student._id }).select('-password');

    res.json({
      hasLogin: Boolean(user),
      userId: user?._id || null,
      username: user?.username || defaultUsername,
      studentId: student.studentId,
      mobile: cleanMob || student.primaryMobile || '',
      defaultPassword: '12345',
      hasCustomPassword: user ? Boolean(user.hasCustomPassword) : false,
      status: user ? user.status : 'Auto (12345 on first login)'
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Provision or enable Student login account
// @route   POST /api/students/:id/login
const provisionStudentLogin = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    const cleanMob = cleanPhone(student.primaryMobile);
    let desiredUsername = cleanMob.length === 10 ? cleanMob : student.studentId.toLowerCase();

    let user = await User.findOne({ studentRef: student._id });
    if (user) {
      return res.json({
        message: 'Student login already provisioned',
        username: user.username,
        defaultPassword: '12345',
        hasCustomPassword: Boolean(user.hasCustomPassword),
        status: user.status
      });
    }

    const taken = await User.findOne({ username: desiredUsername });
    if (taken) {
      desiredUsername = student.studentId.toLowerCase();
    }

    const customPassword = req.body?.password && String(req.body.password).trim();
    const passwordToSet = customPassword || '12345';
    const safeEmail =
      student.email && student.email.includes('@') && !(await User.findOne({ email: student.email.toLowerCase() }))
        ? student.email.toLowerCase()
        : `${student.studentId.toLowerCase()}@student.benz.local`;

    user = await User.create({
      username: desiredUsername,
      email: safeEmail,
      password: passwordToSet,
      name: student.fullName,
      role: 'Student',
      mobile: cleanMob,
      studentRef: student._id,
      hasCustomPassword: Boolean(customPassword),
      status: 'Active'
    });

    res.status(201).json({
      message: 'Student login created',
      userId: user._id,
      username: user.username,
      defaultPassword: '12345',
      hasCustomPassword: user.hasCustomPassword,
      status: user.status
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update or reset Student login password / status
// @route   PATCH /api/students/:id/login/password
const updateStudentLoginPassword = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    let user = await User.findOne({ studentRef: student._id });
    const { password, resetToAuto, status } = req.body || {};

    if (!user) {
      const cleanMob = cleanPhone(student.primaryMobile);
      let desiredUsername = cleanMob.length === 10 ? cleanMob : student.studentId.toLowerCase();
      if (await User.findOne({ username: desiredUsername })) {
        desiredUsername = student.studentId.toLowerCase();
      }
      const safeEmail =
        student.email && student.email.includes('@') && !(await User.findOne({ email: student.email.toLowerCase() }))
          ? student.email.toLowerCase()
          : `${student.studentId.toLowerCase()}@student.benz.local`;

      user = await User.create({
        username: desiredUsername,
        email: safeEmail,
        password: resetToAuto ? '12345' : (password && String(password).trim()) || '12345',
        name: student.fullName,
        role: 'Student',
        mobile: cleanMob,
        studentRef: student._id,
        hasCustomPassword: Boolean(!resetToAuto && password && String(password).trim()),
        status: status === 'Inactive' ? 'Inactive' : 'Active'
      });
    } else {
      if (resetToAuto) {
        user.password = '12345';
        user.hasCustomPassword = false;
      } else if (password && String(password).trim()) {
        if (String(password).trim().length < 4) {
          res.status(400);
          throw new Error('Password must be at least 4 characters');
        }
        user.password = String(password).trim();
        user.hasCustomPassword = true;
      }

      if (status && ['Active', 'Inactive'].includes(status)) {
        user.status = status;
      }

      await user.save();
    }

    res.json({
      message: resetToAuto ? 'Password reset to default (12345)' : 'Student login updated',
      username: user.username,
      defaultPassword: '12345',
      hasCustomPassword: user.hasCustomPassword,
      status: user.status
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle courseCompleted status for a student (blocks login & frees phone for reuse)
// @route   PATCH /api/students/:id/toggle-completed
const toggleStudentCompleted = async (req, res, next) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    const nextCompleted =
      req.body?.completed !== undefined
        ? Boolean(req.body.completed)
        : !(student.courseCompleted || student.currentStatus === 'Completed');

    student.courseCompleted = nextCompleted;
    student.currentStatus = nextCompleted ? 'Completed' : 'Active';
    await student.save();

    if (nextCompleted) {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      await mongoose.model('Schedule').updateMany(
        {
          date: { $gte: startOfToday },
          status: { $in: ['Requested', 'Approved', 'Planned', 'Scheduled'] },
          students: student._id
        },
        { $pull: { students: student._id } }
      ).catch(() => {});
    }

    const linkedUser = await User.findOne({ studentRef: student._id });
    if (linkedUser) {
      if (nextCompleted) {
        linkedUser.status = 'Inactive';
        linkedUser.mobile = '';
        // Free the 10-digit phone username so another person can register with it
        if (/^\d{10}$/.test(linkedUser.username)) {
          let fallback = student.studentId.toLowerCase();
          if (await User.findOne({ username: fallback, _id: { $ne: linkedUser._id } })) {
            fallback = `${fallback}_${Date.now().toString(36)}`;
          }
          linkedUser.username = fallback;
        }
        await linkedUser.save();
      } else {
        const cleanMob = cleanPhone(student.primaryMobile);
        const conflict = cleanMob ? await findMobileConflict(cleanMob, { excludeStudentId: student._id, excludeUserId: linkedUser._id }) : null;
        if (!conflict) {
          linkedUser.status = 'Active';
          if (cleanMob.length === 10) {
            linkedUser.mobile = cleanMob;
            if (!(await User.findOne({ username: cleanMob, _id: { $ne: linkedUser._id } }))) {
              linkedUser.username = cleanMob;
            }
          }
          await linkedUser.save();
        }
      }
    }

    await AuditLog.logAction({
      user: req.user,
      action: 'STUDENT_COMPLETED_TOGGLED',
      entity: 'Student',
      entityId: student._id,
      details: {
        studentId: student.studentId,
        courseCompleted: student.courseCompleted,
        currentStatus: student.currentStatus
      },
      req
    });

    res.json({
      success: true,
      message: nextCompleted
        ? 'Student marked as Completed. Login is blocked and mobile number can be reused.'
        : 'Student marked as Active.',
      student
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Assign or unassign an individual instructor to a student
// @route   PATCH /api/students/:id/assign-instructor
const assignStudentInstructor = async (req, res, next) => {
  try {
    const { instructorId } = req.body;
    const student = await Student.findById(req.params.id);
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    let insDoc = null;
    if (instructorId) {
      insDoc = await Instructor.findById(instructorId).select('name mobile');
      if (!insDoc) {
        res.status(404);
        throw new Error('Instructor not found');
      }
      student.assignedInstructor = insDoc._id;
    } else {
      student.assignedInstructor = null;
    }

    student.timeline.push({
      action: insDoc ? 'Instructor Assigned' : 'Instructor Unassigned',
      category: 'General',
      description: insDoc
        ? `Assigned individual instructor: ${insDoc.name}`
        : 'Removed individual instructor assignment',
      timestamp: new Date(),
      performedBy: req.user?.name || 'Office Staff'
    });

    await student.save();
    await student.populate('assignedInstructor', 'name mobile');

    await AuditLog.logAction({
      user: req.user,
      action: 'STUDENT_INSTRUCTOR_ASSIGNED',
      entity: 'Student',
      entityId: student._id,
      details: {
        studentId: student.studentId,
        assignedInstructor: insDoc ? insDoc.name : null
      },
      req
    });

    if (insDoc) {
      await notifyInstructor({
        instructorRef: insDoc._id,
        instructorName: insDoc.name,
        category: 'student',
        title: 'Student Assigned',
        message: `${student.fullName} (${student.studentId || ''}) has been assigned to you.`,
        link: '/?tab=students',
        actorName: req.user?.name || 'Office Staff',
        refId: student._id
      });
    }

    res.json({
      success: true,
      message: insDoc ? `Assigned to ${insDoc.name}` : 'Instructor unassigned',
      student
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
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
};
