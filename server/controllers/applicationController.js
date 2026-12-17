const mongoose = require('mongoose');
const Application = require('../models/Application');
const Student = require('../models/Student');
const Payment = require('../models/Payment');
const Class = require('../models/Class');
const StudentDocument = require('../models/StudentDocument');
const AuditLog = require('../models/AuditLog');
const generateApplicationId = require('../utils/generateApplicationId');
const notifyStudent = require('../utils/notifyStudent');

// @desc    Create a new service/licence application for a student
// @route   POST /api/applications
const createApplication = async (req, res, next) => {
  try {
    const {
      student,
      studentId,
      serviceType,
      licenceType,
      vehicleClass,
      coursePackage,
      applicationDate,
      lifecycleStatus = 'Registered',
      batch,
      primaryInstructor,
      secondaryInstructor,
      assignedVehicle,
      assignedStaff,
      learnerLicence,
      drivingTest,
      licence,
      feeStructure,
      nextAction,
      nextActionDueDate,
      nextActionAssignedTo,
      nextActionPriority,
      nextActionStatus,
      notes
    } = req.body;

    // 1. Verify Student
    let stuDoc = null;
    if (student && mongoose.Types.ObjectId.isValid(student)) {
      stuDoc = await Student.findById(student);
    } else if (studentId) {
      stuDoc = await Student.findOne({ studentId });
    }

    if (!stuDoc) {
      res.status(404);
      throw new Error('Student not found. Application must belong to an existing Student Master.');
    }

    // 2. Mandatory Next Action Check for Active Applications
    const activeStatuses = ['Lead', 'Registered', 'Documents Pending', 'LL Processing', 'LL Approved', 'Training', 'Test Scheduled', 'Retest', 'Test Passed', 'Licence Processing'];
    const currentStatus = lifecycleStatus || 'Registered';

    if (activeStatuses.includes(currentStatus)) {
      if (!nextAction || !String(nextAction).trim()) {
        res.status(400);
        throw new Error('Next Action is mandatory for all active applications.');
      }
      if (!nextActionDueDate) {
        res.status(400);
        throw new Error('Next Action Due Date is mandatory for all active applications.');
      }
    }

    // 3. Generate Sequential Atomic Application ID
    const newAppId = await generateApplicationId();

    // 4. Initial Fee Calculation
    const pkgFee = Number(feeStructure?.packageFee ?? 9000);
    const rtoFee = Number(feeStructure?.rtoServiceFee ?? 0);
    const retFee = Number(feeStructure?.retestFee ?? 0);
    const othFee = Number(feeStructure?.otherCharges ?? 0);
    const disc = Number(feeStructure?.discount ?? 0);
    const net = Math.max(0, pkgFee + rtoFee + retFee + othFee - disc);

    const app = new Application({
      applicationId: newAppId,
      student: stuDoc._id,
      studentId: stuDoc.studentId,
      serviceType: serviceType || 'Fresh Licence',
      licenceType: licenceType || 'LMV+MCWG',
      vehicleClass: vehicleClass || '4 Wheeler',
      coursePackage: coursePackage || 'LMV+MCWG (Fresh Licence)',
      applicationDate: applicationDate ? new Date(applicationDate) : new Date(),
      lifecycleStatus: currentStatus,
      batch: batch || null,
      primaryInstructor: primaryInstructor || null,
      secondaryInstructor: secondaryInstructor || null,
      assignedVehicle: assignedVehicle || null,
      assignedStaff: assignedStaff || null,
      createdBy: req.user?._id || null,
      learnerLicence: learnerLicence || {},
      drivingTest: drivingTest || {},
      licence: licence || {},
      feeStructure: {
        packageFee: pkgFee,
        rtoServiceFee: rtoFee,
        retestFee: retFee,
        otherCharges: othFee,
        discount: disc,
        netPayable: net,
        totalReceived: 0,
        balanceDue: net
      },
      nextAction: nextAction || 'Submit Documents',
      nextActionDueDate: nextActionDueDate ? new Date(nextActionDueDate) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      nextActionAssignedTo: nextActionAssignedTo || 'Office Desk',
      nextActionPriority: nextActionPriority || 'Medium',
      nextActionStatus: nextActionStatus || 'Pending',
      notes: notes || ''
    });

    const savedApp = await app.save();

    // Audit Log
    await AuditLog.logAction({
      user: req.user,
      action: 'Application Created',
      entity: 'Application',
      entityId: savedApp.applicationId,
      details: {
        applicationId: savedApp.applicationId,
        studentId: stuDoc.studentId,
        serviceType: savedApp.serviceType,
        lifecycleStatus: savedApp.lifecycleStatus,
        netPayable: net
      },
      req
    });

    res.status(201).json({
      success: true,
      message: `Application ${savedApp.applicationId} registered successfully`,
      data: savedApp
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all applications with filters & pagination
// @route   GET /api/applications
const getApplications = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      search,
      lifecycleStatus,
      serviceType,
      student,
      studentId,
      batch,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const query = {};

    if (lifecycleStatus) {
      if (lifecycleStatus === 'Active') {
        query.lifecycleStatus = { $nin: ['Completed', 'Cancelled', 'On Hold'] };
      } else {
        query.lifecycleStatus = lifecycleStatus;
      }
    }

    if (serviceType) query.serviceType = serviceType;
    if (batch && mongoose.Types.ObjectId.isValid(batch)) query.batch = batch;
    if (student && mongoose.Types.ObjectId.isValid(student)) query.student = student;
    if (studentId) query.studentId = studentId;

    if (search && search.trim() !== '') {
      const term = search.trim();
      const regex = new RegExp(term, 'i');

      // Find matching students by name or phone first
      const matchedStudents = await Student.find({
        $or: [{ fullName: regex }, { primaryMobile: regex }, { studentId: regex }]
      }).select('_id');

      const studentIds = matchedStudents.map((s) => s._id);

      query.$or = [
        { applicationId: regex },
        { studentId: regex },
        { 'learnerLicence.llNumber': regex },
        { 'licence.dlNumber': regex },
        { student: { $in: studentIds } }
      ];
    }

    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const skip = (pageNum - 1) * limitNum;

    const sortOption = {};
    sortOption[sortBy] = sortOrder === 'asc' ? 1 : -1;

    const [applications, total] = await Promise.all([
      Application.find(query)
        .populate('student', 'fullName studentId primaryMobile vehicleType')
        .populate('batch', 'name batchNumber startTime endTime')
        .populate('primaryInstructor', 'name mobile')
        .populate('assignedVehicle', 'vehicleNumber model brand')
        .sort(sortOption)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Application.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: applications,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single application with complete profile, payments & classes
// @route   GET /api/applications/:id
const getApplicationById = async (req, res, next) => {
  try {
    const { id } = req.params;

    let app = null;
    if (mongoose.Types.ObjectId.isValid(id)) {
      app = await Application.findById(id)
        .populate('student')
        .populate('batch')
        .populate('primaryInstructor')
        .populate('secondaryInstructor')
        .populate('assignedVehicle')
        .populate('assignedStaff', 'name email');
    } else {
      app = await Application.findOne({ applicationId: id })
        .populate('student')
        .populate('batch')
        .populate('primaryInstructor')
        .populate('secondaryInstructor')
        .populate('assignedVehicle')
        .populate('assignedStaff', 'name email');
    }

    if (!app) {
      res.status(404);
      throw new Error(`Application '${id}' not found`);
    }

    // Fetch related payments and training sessions
    const [payments, classes] = await Promise.all([
      Payment.find({
        $or: [{ application: app._id }, { student: app.student?._id }]
      }).sort({ paymentDate: -1 }),
      Class.find({
        $or: [{ application: app._id }, { student: app.student?._id }]
      }).sort({ classDate: -1 })
    ]);

    res.json({
      success: true,
      data: {
        application: app,
        payments,
        classes
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update application
// @route   PUT /api/applications/:id
const updateApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    const app = await Application.findById(id);

    if (!app) {
      res.status(404);
      throw new Error('Application not found');
    }

    const {
      serviceType,
      licenceType,
      vehicleClass,
      coursePackage,
      lifecycleStatus,
      batch,
      primaryInstructor,
      secondaryInstructor,
      assignedVehicle,
      assignedStaff,
      feeStructure,
      learnerLicence,
      drivingTest,
      licence,
      nextAction,
      nextActionDueDate,
      nextActionAssignedTo,
      nextActionPriority,
      nextActionStatus,
      notes
    } = req.body;

    const oldStatus = app.lifecycleStatus;

    if (serviceType) app.serviceType = serviceType;
    if (licenceType) app.licenceType = licenceType;
    if (vehicleClass) app.vehicleClass = vehicleClass;
    if (coursePackage) app.coursePackage = coursePackage;
    if (lifecycleStatus) app.lifecycleStatus = lifecycleStatus;
    if (batch !== undefined) app.batch = batch || null;
    if (primaryInstructor !== undefined) app.primaryInstructor = primaryInstructor || null;
    if (secondaryInstructor !== undefined) app.secondaryInstructor = secondaryInstructor || null;
    if (assignedVehicle !== undefined) app.assignedVehicle = assignedVehicle || null;
    if (assignedStaff !== undefined) app.assignedStaff = assignedStaff || null;
    if (notes !== undefined) app.notes = notes;

    if (learnerLicence) app.learnerLicence = { ...app.learnerLicence.toObject(), ...learnerLicence };
    if (drivingTest) app.drivingTest = { ...app.drivingTest.toObject(), ...drivingTest };
    if (licence) app.licence = { ...app.licence.toObject(), ...licence };

    // Fee structure updates (preserving payments received)
    if (feeStructure) {
      app.feeStructure.packageFee = Number(feeStructure.packageFee ?? app.feeStructure.packageFee);
      app.feeStructure.rtoServiceFee = Number(feeStructure.rtoServiceFee ?? app.feeStructure.rtoServiceFee);
      app.feeStructure.retestFee = Number(feeStructure.retestFee ?? app.feeStructure.retestFee);
      app.feeStructure.otherCharges = Number(feeStructure.otherCharges ?? app.feeStructure.otherCharges);
      app.feeStructure.discount = Number(feeStructure.discount ?? app.feeStructure.discount);

      const net = Math.max(
        0,
        app.feeStructure.packageFee +
          app.feeStructure.rtoServiceFee +
          app.feeStructure.retestFee +
          app.feeStructure.otherCharges -
          app.feeStructure.discount
      );
      app.feeStructure.netPayable = net;
      app.feeStructure.balanceDue = Math.max(0, net - (app.feeStructure.totalReceived || 0));
    }

    // Next Action validation
    if (nextAction !== undefined) app.nextAction = nextAction;
    if (nextActionDueDate !== undefined) app.nextActionDueDate = new Date(nextActionDueDate);
    if (nextActionAssignedTo !== undefined) app.nextActionAssignedTo = nextActionAssignedTo;
    if (nextActionPriority !== undefined) app.nextActionPriority = nextActionPriority;
    if (nextActionStatus !== undefined) app.nextActionStatus = nextActionStatus;

    const activeStatuses = ['Lead', 'Registered', 'Documents Pending', 'LL Processing', 'LL Approved', 'Training', 'Test Scheduled', 'Retest', 'Test Passed', 'Licence Processing'];
    if (activeStatuses.includes(app.lifecycleStatus)) {
      if (!app.nextAction || !String(app.nextAction).trim()) {
        res.status(400);
        throw new Error('Next Action is mandatory for active applications.');
      }
      if (!app.nextActionDueDate) {
        res.status(400);
        throw new Error('Next Action Due Date is mandatory for active applications.');
      }
    }

    const updated = await app.save();

    // Audit log
    await AuditLog.logAction({
      user: req.user,
      action: 'Application Updated',
      entity: 'Application',
      entityId: updated.applicationId,
      details: {
        applicationId: updated.applicationId,
        oldStatus,
        newStatus: updated.lifecycleStatus,
        nextAction: updated.nextAction
      },
      req
    });

    res.json({
      success: true,
      message: `Application ${updated.applicationId} updated successfully`,
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update specific stage (LL, Driving Test, or Licence) independently
// @route   PATCH /api/applications/:id/stage
const updateApplicationStage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { stage, stageData } = req.body || {}; // stage: 'll' | 'test' | 'licence' | 'lifecycle'
    const payload = stageData || req.body || {};

    const app = await Application.findById(id);
    if (!app) {
      res.status(404);
      throw new Error('Application not found');
    }

    if (stage === 'll') {
      app.learnerLicence = { ...app.learnerLicence.toObject(), ...payload };
      if (payload.llStatus === 'Approved' || payload.llStatus === 'Issued') {
        app.lifecycleStatus = 'LL Approved';
      } else if (payload.llStatus === 'Processing' || payload.llStatus === 'Applied') {
        app.lifecycleStatus = 'LL Processing';
      }
    } else if (stage === 'test') {
      app.drivingTest = { ...app.drivingTest.toObject(), ...payload };
      if (payload.testResult === 'Passed') {
        app.lifecycleStatus = 'Test Passed';
      } else if (payload.testResult === 'Failed') {
        app.lifecycleStatus = 'Retest';
        app.drivingTest.retestCount = (app.drivingTest.retestCount || 0) + 1;
      } else if (payload.testResult === 'Scheduled' || payload.drivingTestDate) {
        app.lifecycleStatus = 'Test Scheduled';
      }
    } else if (stage === 'licence') {
      app.licence = { ...app.licence.toObject(), ...payload };
      if (payload.licenceStatus === 'Delivered') {
        app.lifecycleStatus = 'Completed';
        if (!app.licence.completionDate) app.licence.completionDate = new Date();
      } else if (payload.licenceStatus === 'Under Processing' || payload.licenceStatus === 'Printed') {
        app.lifecycleStatus = 'Licence Processing';
      }
    } else if (stage === 'lifecycle' || payload.lifecycleStatus) {
      if (payload.lifecycleStatus) {
        app.lifecycleStatus = payload.lifecycleStatus;
      }
    }

    // Auto-update next action if provided in payload
    if (payload.nextAction) app.nextAction = payload.nextAction;
    if (payload.nextActionDueDate) app.nextActionDueDate = new Date(payload.nextActionDueDate);
    if (payload.nextActionPriority) app.nextActionPriority = payload.nextActionPriority;
    if (payload.nextActionAssignedTo) app.nextActionAssignedTo = payload.nextActionAssignedTo;

    const updated = await app.save();

    // Sync stage updates back to the Student document so Student Portal & Student Detail stay aligned
    if (app.student) {
      const studentSet = {};
      if (app.lifecycleStatus) studentSet.currentStatus = app.lifecycleStatus;
      if (app.nextAction) studentSet.nextAction = app.nextAction;
      if (app.nextActionDueDate) studentSet.followUpDate = app.nextActionDueDate;
      if (stage === 'll' && app.learnerLicence) {
        studentSet['learnerLicence.llNumber'] = app.learnerLicence.llNumber || '';
        studentSet['learnerLicence.issueDate'] = app.learnerLicence.llIssueDate || app.learnerLicence.issueDate || null;
        studentSet['learnerLicence.expiryDate'] = app.learnerLicence.llExpiryDate || app.learnerLicence.expiryDate || null;
        if (app.learnerLicence.llTestDate) studentSet.llTestDate = app.learnerLicence.llTestDate;
        if (app.learnerLicence.llStatus) {
          studentSet['learnerLicence.status'] =
            app.learnerLicence.llStatus === 'Approved' ? 'Issued' : app.learnerLicence.llStatus;
        }
      }
      if (stage === 'test' && app.drivingTest) {
        if (app.drivingTest.drivingTestDate) {
          studentSet.testDate = app.drivingTest.drivingTestDate;
          studentSet.finalTestDate = app.drivingTest.drivingTestDate;
        }
        if (app.drivingTest.testResult) studentSet.testStatus = app.drivingTest.testResult;
      }
      if (stage === 'licence' && app.licence) {
        if (app.licence.dlNumber) studentSet['drivingLicence.dlNumber'] = app.licence.dlNumber;
        if (app.licence.issueDate) studentSet['drivingLicence.issueDate'] = app.licence.issueDate;
        if (app.licence.licenceStatus) studentSet['drivingLicence.status'] = app.licence.licenceStatus;
      }
      if (Object.keys(studentSet).length > 0) {
        await Student.findByIdAndUpdate(app.student, { $set: studentSet });
      }
    }

    await AuditLog.logAction({
      user: req.user,
      action: `Application Stage Updated (${stage.toUpperCase()})`,
      entity: 'Application',
      entityId: updated.applicationId,
      details: { stage, stageData },
      req
    });

    if (app.student) {
      const stageLabel = stage === 'll'
        ? 'Learner Licence (LL) Updated'
        : stage === 'test'
          ? 'Driving Test Details Updated'
          : stage === 'licence'
            ? 'Driving Licence (DL) Updated'
            : 'Application Status Updated';
      await notifyStudent({
        studentId: app.student,
        category: 'licence',
        title: stageLabel,
        message: `Current stage: ${updated.lifecycleStatus}. Check your Learn & LL tab for updated dates/details.`,
        link: '/?tab=learn',
        actorName: req.user?.name || 'Office Staff'
      });
    }

    res.json({
      success: true,
      message: `${stage.toUpperCase()} details updated successfully`,
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update Next Action on application
// @route   PATCH /api/applications/:id/next-action
const updateNextAction = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { nextAction, nextActionDueDate, nextActionAssignedTo, nextActionPriority, nextActionStatus } = req.body;

    const app = await Application.findById(id);
    if (!app) {
      res.status(404);
      throw new Error('Application not found');
    }

    if (!nextAction || !String(nextAction).trim()) {
      res.status(400);
      throw new Error('Next Action text is required.');
    }

    app.nextAction = nextAction.trim();
    if (nextActionDueDate) app.nextActionDueDate = new Date(nextActionDueDate);
    if (nextActionAssignedTo) app.nextActionAssignedTo = nextActionAssignedTo;
    if (nextActionPriority) app.nextActionPriority = nextActionPriority;
    if (nextActionStatus) app.nextActionStatus = nextActionStatus;

    const updated = await app.save();

    // Sync stage updates back to the Student document so Student Portal & Student Detail stay aligned
    if (app.student) {
      const studentSet = {};
      if (app.lifecycleStatus) studentSet.currentStatus = app.lifecycleStatus;
      if (app.nextAction) studentSet.nextAction = app.nextAction;
      if (app.nextActionDueDate) studentSet.followUpDate = app.nextActionDueDate;
      if (stage === 'll' && app.learnerLicence) {
        studentSet['learnerLicence.llNumber'] = app.learnerLicence.llNumber || '';
        studentSet['learnerLicence.issueDate'] = app.learnerLicence.issueDate || null;
        studentSet['learnerLicence.expiryDate'] = app.learnerLicence.expiryDate || null;
        if (app.learnerLicence.llStatus) {
          studentSet['learnerLicence.status'] =
            app.learnerLicence.llStatus === 'Approved' ? 'Issued' : app.learnerLicence.llStatus;
        }
      }
      if (stage === 'test' && app.drivingTest) {
        if (app.drivingTest.drivingTestDate) {
          studentSet.testDate = app.drivingTest.drivingTestDate;
          studentSet.finalTestDate = app.drivingTest.drivingTestDate;
        }
        if (app.drivingTest.testResult) studentSet.testStatus = app.drivingTest.testResult;
      }
      if (stage === 'licence' && app.licence) {
        if (app.licence.dlNumber) studentSet['drivingLicence.dlNumber'] = app.licence.dlNumber;
        if (app.licence.issueDate) studentSet['drivingLicence.issueDate'] = app.licence.issueDate;
        if (app.licence.licenceStatus) studentSet['drivingLicence.status'] = app.licence.licenceStatus;
      }
      if (Object.keys(studentSet).length > 0) {
        await Student.findByIdAndUpdate(app.student, { $set: studentSet });
      }
    }

    await AuditLog.logAction({
      user: req.user,
      action: 'Next Action Updated',
      entity: 'Application',
      entityId: updated.applicationId,
      details: {
        applicationId: updated.applicationId,
        nextAction: updated.nextAction,
        dueDate: updated.nextActionDueDate,
        priority: updated.nextActionPriority
      },
      req
    });

    res.json({
      success: true,
      message: 'Next Action updated successfully',
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all applications for a student
// @route   GET /api/applications/student/:studentId
const getStudentApplications = async (req, res, next) => {
  try {
    const { studentId } = req.params;

    let query = {};
    if (mongoose.Types.ObjectId.isValid(studentId)) {
      query = { $or: [{ student: studentId }, { studentId: studentId }] };
    } else {
      query = { studentId };
    }

    const applications = await Application.find(query)
      .populate('batch', 'name startTime endTime')
      .populate('primaryInstructor', 'name mobile')
      .populate('assignedVehicle', 'vehicleNumber')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: applications
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get Application Desk workspace data (all non-deleted students & applications)
// @route   GET /api/applications/desk
const getApplicationDeskData = async (req, res, next) => {
  try {
    const [students, applications] = await Promise.all([
      Student.find({ isDeleted: { $ne: true } })
        .select(
          'studentId fullName primaryMobile alternateMobile email coursePackage vehicleType licenceCategory licenceServiceType ' +
          'category currentStatus workflowStage workflowStageCode workflowVerification workflowReason ' +
          'workflowResult workflowNextAction workflowFeeReview workflowFeeStatus workflowReviewNote ' +
          'workflowReviewedAt llTestDate finalTestDate testDate testDetails learnerLicence drivingLicence ' +
          'nextAction followUpDate totalFee paidAmount directoryFee directoryPaid directoryBalance ' +
          'flags notes legacySource source batch'
        )
        .populate('batch', 'name')
        .sort({ fullName: 1 })
        .lean(),
      Application.find()
        .select(
          'applicationId student studentId serviceType licenceType vehicleClass coursePackage ' +
          'applicationDate lifecycleStatus workflowStage workflowStageCode workflowVerification ' +
          'workflowReason workflowResult workflowNextAction workflowFeeReview workflowFeeStatus ' +
          'workflowReviewNote workflowReviewedAt learnerLicence drivingTest licence feeStructure ' +
          'nextAction nextActionDueDate flags source financeSource openingPaid notes legacySource'
        )
        .sort({ applicationDate: -1 })
        .lean()
    ]);

    res.json({
      success: true,
      data: {
        students,
        applications
      }
    });
  } catch (error) {
    next(error);
  }
};

const DESK_STAGES = [
  'New Application',
  'Waiting for LL Slot Booking',
  'LL Slot Booked',
  'LL Passed / Failed',
  'Final Test Date Waiting',
  'Final Test Slot Booked',
  'Passed',
  'Failed and Retest',
  'Fee Management',
  'Completed',
  'Post Licence Training'
];

const DESK_PENDING = 'Verification Pending';
const DESK_ARCHIVED = 'Archived / Removed';
const DESK_CONTACT = 'Contact only / No application';
const DESK_ALL_STAGES = [...DESK_STAGES, DESK_PENDING, DESK_ARCHIVED, DESK_CONTACT];

const toVehicleClassEnum = (val = '') => {
  const s = String(val).trim().toLowerCase();
  if (s === '4 wheeler' || s === 'lmv') return '4 Wheeler';
  if (s === '2 wheeler' || s === 'mcwg' || s === 'mcwog') return '2 Wheeler';
  if (s === 'both' || s.includes('lmv') && s.includes('mcw')) return 'Both';
  if (s === '3 wheeler') return '3 Wheeler';
  if (s === 'heavy') return 'Heavy';
  return '4 Wheeler';
};

const toServiceTypeEnum = (val = '') => {
  const s = String(val).trim().toLowerCase();
  if (s.includes('fresh') || s.includes('new driving')) return 'Fresh Licence';
  if (s.includes('additional')) return 'Additional Class';
  if (s.includes('endorse')) return 'Endorsement';
  if (s.includes('renew')) return 'Renewal';
  if (s.includes('badge')) return 'Badge';
  if (s.includes('duplicate')) return 'Duplicate Licence';
  if (s.includes('retest')) return 'Retest';
  return 'Other';
};

const toLifecycleStatus = (stage, fallback = 'Registered') => {
  const map = {
    'New Application': 'Registered',
    'Waiting for LL Slot Booking': 'Documents Pending',
    'LL Slot Booked': 'LL Processing',
    'LL Passed / Failed': 'LL Processing',
    'Final Test Date Waiting': 'LL Approved',
    'Final Test Slot Booked': 'Test Scheduled',
    'Passed': 'Test Passed',
    'Failed and Retest': 'Retest',
    'Completed': 'Completed',
    'Post Licence Training': 'Training',
    'Archived / Removed': 'Cancelled',
    'Verification Pending': 'On Hold'
  };
  return map[stage] || fallback;
};

// @desc    Save Application Desk review (updates student, application, or creates linked application)
// @route   POST /api/applications/desk/review
const saveApplicationDeskReview = async (req, res, next) => {
  try {
    const {
      studentMongoId,
      applicationMongoId,
      name,
      mobile,
      course,
      service,
      stage,
      result,
      feeStatus,
      llDate,
      llIssue,
      llExpiry,
      finalDate,
      nextAction,
      nextDate,
      reviewNote,
      confirmed,
      createApp
    } = req.body;

    if (!studentMongoId || !mongoose.Types.ObjectId.isValid(studentMongoId)) {
      res.status(400);
      throw new Error('Valid student reference is required.');
    }

    const studentDoc = await Student.findById(studentMongoId);
    if (!studentDoc) {
      res.status(404);
      throw new Error('Student not found.');
    }

    const trimmedName = String(name || '').trim();
    if (!trimmedName) {
      res.status(400);
      throw new Error('Name is required.');
    }

    const cleanMobile = String(mobile || '').trim().replace(/[\s()-]/g, '');
    const selectedStage = DESK_ALL_STAGES.includes(stage) ? stage : DESK_PENDING;
    const isConfirmed = Boolean(confirmed);
    const trimmedNote = String(reviewNote || '').trim();
    const trimmedResult = String(result || '').trim() || 'Not recorded';

    let appDoc = null;
    if (applicationMongoId && mongoose.Types.ObjectId.isValid(applicationMongoId)) {
      appDoc = await Application.findById(applicationMongoId);
      if (!appDoc) {
        res.status(404);
        throw new Error('Linked application not found.');
      }
    }

    if (appDoc && selectedStage === DESK_CONTACT) {
      res.status(400);
      throw new Error('A linked application exists. Use an appropriate workflow stage or archive after verification.');
    }

    if (isConfirmed) {
      if (selectedStage === DESK_PENDING) {
        res.status(400);
        throw new Error('Select one of the 11 stages, Contact only, or Archived before confirming.');
      }
      if (!trimmedNote) {
        res.status(400);
        throw new Error('Verification evidence / remarks is required.');
      }
      if (selectedStage !== DESK_ARCHIVED && selectedStage !== DESK_CONTACT && /^candidate\b/i.test(trimmedName)) {
        res.status(400);
        throw new Error('Candidate identity must be resolved before confirming an active stage.');
      }
      if (selectedStage === 'LL Slot Booked' && !llDate) {
        res.status(400);
        throw new Error('Confirmed LL slot date is required for LL Slot Booked.');
      }
      if (selectedStage === 'Final Test Slot Booked' && !finalDate) {
        res.status(400);
        throw new Error('Confirmed final test slot date is required for Final Test Slot Booked.');
      }
      if (selectedStage === 'LL Passed / Failed' && !/^LL (Passed|Failed)\b/i.test(trimmedResult)) {
        res.status(400);
        throw new Error('Specify LL Passed or LL Failed in Test result.');
      }
      if (selectedStage === 'Completed' && !['Settled – verified', 'Not applicable'].includes(feeStatus)) {
        res.status(400);
        throw new Error('For Completed, verify fee settlement or mark Not applicable.');
      }
      if (selectedStage === 'Failed and Retest' && !String(nextAction || '').trim()) {
        res.status(400);
        throw new Error('Retest next action is required for Failed and Retest.');
      }
    }

    if (createApp) {
      if (appDoc) {
        res.status(400);
        throw new Error('Record already has a linked application.');
      }
      if (
        selectedStage === DESK_PENDING ||
        selectedStage === DESK_ARCHIVED ||
        selectedStage === DESK_CONTACT ||
        /^candidate\b/i.test(trimmedName)
      ) {
        res.status(400);
        throw new Error('Resolve identity and select a valid application stage before creating an application.');
      }
      if (!isConfirmed) {
        res.status(400);
        throw new Error('Confirm review and provide evidence before creating an application.');
      }
    }

    const beforeSnapshot = {
      studentStage: studentDoc.workflowStage || DESK_PENDING,
      studentVerification: studentDoc.workflowVerification || '',
      appStage: appDoc ? (appDoc.workflowStage || DESK_PENDING) : null
    };

    const existingAppsCount = await Application.countDocuments({ student: studentDoc._id });
    const singleOrNoLink = !appDoc || existingAppsCount <= 1;

    const prevLlDate = studentDoc.llTestDate ? studentDoc.llTestDate.toISOString().slice(0, 10) : '';
    const prevFinalDate = studentDoc.finalTestDate ? studentDoc.finalTestDate.toISOString().slice(0, 10) : '';

    // Update Student Master
    studentDoc.fullName = trimmedName;
    if (cleanMobile) {
      studentDoc.primaryMobile = cleanMobile;
    }
    if (!studentDoc.learnerLicence) studentDoc.learnerLicence = {};
    studentDoc.learnerLicence.issueDate = llIssue ? new Date(llIssue) : undefined;
    studentDoc.learnerLicence.expiryDate = llExpiry ? new Date(llExpiry) : undefined;

    if (singleOrNoLink) {
      if (course && String(course).trim()) {
        studentDoc.coursePackage = String(course).trim();
        studentDoc.vehicleType = String(course).trim();
      }
      if (service && String(service).trim()) {
        studentDoc.licenceServiceType = String(service).trim();
      }
      studentDoc.llTestDate = llDate ? new Date(llDate) : undefined;
      studentDoc.finalTestDate = finalDate ? new Date(finalDate) : undefined;
      studentDoc.testDate = finalDate ? new Date(finalDate) : undefined;
      if (!studentDoc.testDetails) studentDoc.testDetails = {};
      studentDoc.testDetails.testDate = finalDate ? new Date(finalDate) : undefined;
    }

    const stageCodeIdx = DESK_STAGES.indexOf(selectedStage);
    const stageCode = stageCodeIdx >= 0 ? stageCodeIdx + 1 : null;
    const verificationText = isConfirmed ? 'Verified' : 'Pending verification';
    const reasonText = isConfirmed
      ? 'Office review confirmed'
      : 'Office review saved; confirmation pending';
    const feeReviewFlag =
      ['Pending collection', 'Reconciliation required'].includes(feeStatus) ||
      (selectedStage === 'Fee Management' && feeStatus !== 'Settled – verified');
    const now = new Date();

    // Create linked application if requested
    let createdNewApp = false;
    if (createApp && !appDoc) {
      const newAppId = await generateApplicationId();
      appDoc = new Application({
        applicationId: newAppId,
        student: studentDoc._id,
        studentId: studentDoc.studentId,
        serviceType: toServiceTypeEnum(service),
        vehicleClass: toVehicleClassEnum(course),
        coursePackage: String(course || '').trim() || studentDoc.coursePackage || 'LMV+MCWG (Fresh Licence)',
        applicationDate: now,
        lifecycleStatus: toLifecycleStatus(selectedStage, 'Registered'),
        source: 'Application Desk – office confirmed',
        financeSource: 'Not supplied – verify before posting',
        flags: ['Created from existing profile; financial figures not supplied'],
        feeStructure: {
          packageFee: Number(studentDoc.totalFee ?? 9000),
          rtoServiceFee: 0,
          retestFee: 0,
          otherCharges: 0,
          discount: 0,
          netPayable: Number(studentDoc.totalFee ?? 9000),
          totalReceived: Number(studentDoc.paidAmount ?? 0),
          balanceDue: Math.max(0, Number(studentDoc.totalFee ?? 9000) - Number(studentDoc.paidAmount ?? 0))
        },
        createdBy: req.user?._id || null
      });
      createdNewApp = true;
    }

    if (appDoc) {
      appDoc.workflowStage = selectedStage;
      appDoc.workflowStageCode = stageCode;
      appDoc.workflowVerification = verificationText;
      appDoc.workflowReason = reasonText;
      appDoc.workflowResult = trimmedResult;
      appDoc.workflowNextAction = String(nextAction || '').trim();
      appDoc.workflowFeeStatus = feeStatus || '';
      appDoc.workflowFeeReview = feeReviewFlag;
      appDoc.workflowReviewNote = trimmedNote;
      appDoc.workflowReviewedAt = now;
      appDoc.workflowReviewedBy = req.user?._id || null;

      if (String(nextAction || '').trim()) {
        appDoc.nextAction = String(nextAction).trim();
      }
      if (nextDate) {
        appDoc.nextActionDueDate = new Date(nextDate);
      }
      if (course && String(course).trim()) {
        appDoc.coursePackage = String(course).trim();
        appDoc.vehicleClass = toVehicleClassEnum(course);
      }
      if (service && String(service).trim()) {
        appDoc.serviceType = toServiceTypeEnum(service);
      }
      if (!appDoc.learnerLicence) appDoc.learnerLicence = {};
      appDoc.learnerLicence.llTestDate = llDate ? new Date(llDate) : undefined;
      if (!appDoc.drivingTest) appDoc.drivingTest = {};
      appDoc.drivingTest.drivingTestDate = finalDate ? new Date(finalDate) : undefined;
      appDoc.lifecycleStatus = toLifecycleStatus(selectedStage, appDoc.lifecycleStatus);

      await appDoc.save();

      // Aggregate Student workflow fields across all linked applications
      const allStudentApps = await Application.find({ student: studentDoc._id }).lean();
      const distinctStages = [...new Set(allStudentApps.map((a) => (DESK_ALL_STAGES.includes(a.workflowStage) ? a.workflowStage : DESK_PENDING)))];

      if (distinctStages.length === 1) {
        const aggStage = distinctStages[0];
        const aggCodeIdx = DESK_STAGES.indexOf(aggStage);
        studentDoc.workflowStage = aggStage;
        studentDoc.workflowStageCode = aggCodeIdx >= 0 ? aggCodeIdx + 1 : null;
        const allVerified = allStudentApps.every(
          (a) => a.workflowVerification === 'Verified' && DESK_ALL_STAGES.includes(a.workflowStage) && a.workflowStage !== DESK_PENDING
        );
        studentDoc.workflowVerification = allVerified ? 'Verified' : 'Pending verification';
        studentDoc.workflowReason = 'Derived from linked application workflow(s)';
        if (allStudentApps.length === 1) {
          studentDoc.workflowResult = allStudentApps[0].workflowResult || 'Not recorded';
          studentDoc.workflowNextAction = allStudentApps[0].workflowNextAction || '';
          studentDoc.workflowFeeReview = Boolean(allStudentApps[0].workflowFeeReview);
          studentDoc.workflowFeeStatus = allStudentApps[0].workflowFeeStatus || '';
          studentDoc.workflowReviewNote = allStudentApps[0].workflowReviewNote || '';
          studentDoc.workflowReviewedAt = allStudentApps[0].workflowReviewedAt || now;
          studentDoc.workflowReviewedBy = req.user?._id || null;
        }
      } else {
        studentDoc.workflowStage = DESK_PENDING;
        studentDoc.workflowStageCode = null;
        studentDoc.workflowVerification = 'Pending verification';
        studentDoc.workflowReason = 'Multiple linked applications have different stages; review individually';
      }
    } else {
      // Profile-only student review
      studentDoc.workflowStage = selectedStage;
      studentDoc.workflowStageCode = stageCode;
      studentDoc.workflowVerification = verificationText;
      studentDoc.workflowReason = reasonText;
      studentDoc.workflowResult = trimmedResult;
      studentDoc.workflowNextAction = String(nextAction || '').trim();
      studentDoc.workflowFeeStatus = feeStatus || '';
      studentDoc.workflowFeeReview = feeReviewFlag;
      studentDoc.workflowReviewNote = trimmedNote;
      studentDoc.workflowReviewedAt = now;
      studentDoc.workflowReviewedBy = req.user?._id || null;
      if (String(nextAction || '').trim()) {
        studentDoc.nextAction = String(nextAction).trim();
      }
      if (nextDate) {
        studentDoc.followUpDate = new Date(nextDate);
      }
    }

    await studentDoc.save();

    // Notify student if LL date or Final test date was newly set or changed
    if (llDate && llDate !== prevLlDate) {
      await notifyStudent({
        studentId: studentDoc._id,
        category: 'test',
        title: 'LL Test Date Updated',
        message: `Your Learner's Licence (LL) test date has been updated to ${llDate}.`,
        link: '/?tab=learn',
        actorName: req.user?.name || 'Office Staff'
      });
    }
    if (finalDate && finalDate !== prevFinalDate) {
      await notifyStudent({
        studentId: studentDoc._id,
        category: 'test',
        title: 'Final Driving Test Date Updated',
        message: `Your RTO Final Driving Test date has been updated to ${finalDate}.`,
        link: '/?tab=home',
        actorName: req.user?.name || 'Office Staff'
      });
    }

    await AuditLog.logAction({
      user: req.user,
      action: createdNewApp ? 'Application Created (Desk)' : 'Application Desk Review',
      entity: appDoc ? 'Application' : 'Student',
      entityId: appDoc ? appDoc.applicationId : studentDoc.studentId,
      details: {
        studentId: studentDoc.studentId,
        applicationId: appDoc?.applicationId || null,
        before: beforeSnapshot,
        after: {
          stage: selectedStage,
          verification: verificationText,
          reviewNote: trimmedNote
        }
      },
      req
    });

    const updatedStudent = await Student.findById(studentDoc._id)
      .select(
        'studentId fullName primaryMobile alternateMobile email coursePackage vehicleType licenceCategory licenceServiceType ' +
        'category currentStatus workflowStage workflowStageCode workflowVerification workflowReason ' +
        'workflowResult workflowNextAction workflowFeeReview workflowFeeStatus workflowReviewNote ' +
        'workflowReviewedAt llTestDate finalTestDate testDate testDetails learnerLicence drivingLicence ' +
        'nextAction followUpDate totalFee paidAmount directoryFee directoryPaid directoryBalance ' +
        'flags notes legacySource source batch'
      )
      .populate('batch', 'batchName')
      .lean();

    const updatedApp = appDoc
      ? await Application.findById(appDoc._id)
          .select(
            'applicationId student studentId serviceType licenceType vehicleClass coursePackage ' +
            'applicationDate lifecycleStatus workflowStage workflowStageCode workflowVerification ' +
            'workflowReason workflowResult workflowNextAction workflowFeeReview workflowFeeStatus ' +
            'workflowReviewNote workflowReviewedAt learnerLicence drivingTest licence feeStructure ' +
            'nextAction nextActionDueDate flags source financeSource openingPaid notes legacySource'
          )
          .lean()
      : null;

    res.json({
      success: true,
      message: createdNewApp
        ? `Created application ${appDoc.applicationId} and saved review.`
        : 'Application Desk review saved.',
      data: {
        student: updatedStudent,
        application: updatedApp,
        createdNewApp
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete application
// @route   DELETE /api/applications/:id
const deleteApplication = async (req, res, next) => {
  try {
    const { id } = req.params;
    const app = await Application.findById(id);

    if (!app) {
      res.status(404);
      throw new Error('Application not found');
    }

    // Unlink child records so no dangling application references remain
    await Promise.all([
      Payment.updateMany({ application: app._id }, { $set: { application: null, applicationId: '' } }),
      Class.updateMany({ application: app._id }, { $set: { application: null, applicationId: '' } }),
      StudentDocument.updateMany({ application: app._id }, { $set: { application: null, applicationId: '' } })
    ]);

    await Application.findByIdAndDelete(id);

    await AuditLog.logAction({
      user: req.user,
      action: 'Application Deleted',
      entity: 'Application',
      entityId: app.applicationId,
      details: { applicationId: app.applicationId, studentId: app.studentId },
      req
    });

    res.json({
      success: true,
      message: `Application ${app.applicationId} deleted successfully`
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createApplication,
  getApplications,
  getApplicationById,
  updateApplication,
  updateApplicationStage,
  updateNextAction,
  getStudentApplications,
  getApplicationDeskData,
  saveApplicationDeskReview,
  deleteApplication
};
