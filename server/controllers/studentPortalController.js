const Student = require('../models/Student');
const Application = require('../models/Application');
const Class = require('../models/Class');
const Payment = require('../models/Payment');
const Schedule = require('../models/Schedule');
const StudentDocument = require('../models/StudentDocument');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const notifyStaff = require('../utils/notifyStaff');

// Helper to resolve logged-in student's document
const resolveStudentForUser = async (user) => {
  if (!user?.studentRef) {
    const err = new Error('Student profile is not linked to this login');
    err.statusCode = 403;
    throw err;
  }
  const student = await Student.findById(user.studentRef).populate(
    'batch',
    'name batchNumber session startTime endTime instructor secondaryInstructor vehicleNo meetingPoint'
  );
  if (!student) {
    const err = new Error('Student profile not found');
    err.statusCode = 404;
    throw err;
  }
  if (student.courseCompleted || student.currentStatus === 'Completed') {
    const err = new Error('Your course is marked as Completed. Portal access is closed.');
    err.statusCode = 403;
    throw err;
  }
  return student;
};

// @desc    Get complete Student Corner 360 snapshot for logged-in student
// @route   GET /api/student-portal/me
const getMyPortalData = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);

    const [applications, classes, payments, schedules, documents, complaints] = await Promise.all([
      Application.find({ student: student._id }).sort({ createdAt: -1 }),
      Class.find({
        student: student._id,
        status: { $ne: 'Cancelled' },
        state: { $ne: 'Voided' }
      })
        .select('classDate timeSlot trainingType km hPracticeCount hours instructor vehicleNo notes state status')
        .sort({ classDate: -1 }),
      Payment.find({ student: student._id })
        .select('receiptNo amount paymentMethod paymentDate status paymentType reference balanceAfter notes')
        .sort({ paymentDate: -1 }),
      Schedule.find(
        student.batch
          ? { $or: [{ students: student._id }, { batch: student.batch._id || student.batch }] }
          : { students: student._id }
      )
        .select('date timeSlot classType instructor vehicleNo status remarks')
        .sort({ date: -1 }),
      StudentDocument.find({ student: student._id }).sort({ createdAt: -1 }),
      Complaint.find({ $or: [{ student: student._id }, { relatedStudent: student._id }] })
        .select('complaintId complaintDate category description status resolution')
        .sort({ complaintDate: -1 })
    ]);

    const latestApp = applications[0] || null;
    const verifiedPayments = payments.filter((p) => p.status === 'Completed');
    const pendingClaims = payments.filter((p) => p.status === 'Pending');

    // If student has recorded paid/advance amounts (e.g. from import or Edit Student) without individual Payment docs,
    // include a ledger summary receipt so the student always sees their paid receipts.
    const recordedPaid = Math.max(
      Number(student.paidAmount || 0) + Number(student.advanceAmount || 0),
      Number(latestApp?.feeStructure?.totalReceived || 0)
    );
    const receiptsTotal = verifiedPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const allReceipts = [...verifiedPayments];
    if (recordedPaid > receiptsTotal) {
      allReceipts.push({
        _id: `ledger-${student._id}`,
        receiptNo: 'LEDGER-REC',
        amount: recordedPaid - receiptsTotal,
        paymentMethod: 'Office Ledger',
        paymentDate: latestApp?.applicationDate || student.registrationDate || student.createdAt,
        status: 'Completed',
        paymentType: 'Recorded Fee Payment',
        reference: student.studentId,
        notes: 'Recorded paid amount in office ledger'
      });
    }

    const totalRoadKm = classes.reduce((s, c) => s + (Number(c.km) || 0), 0);
    const totalHCount = classes.reduce((s, c) => s + (Number(c.hPracticeCount) || 0), 0);
    const eqClasses = Math.round(((totalRoadKm / 5) + (totalHCount / 3)) * 100) / 100;

    const embeddedDocs = (student.documents || []).map((d) => ({
      _id: d._id,
      documentType: d.docType || 'Document',
      fileName: d.fileName || '',
      verificationStatus: d.verificationStatus || 'Pending',
      remarks: d.remarks || '',
      createdAt: d.uploadedDate || student.createdAt
    }));
    const mergedDocuments = [...documents, ...embeddedDocs];

    res.json({
      student: {
        _id: student._id,
        studentId: student.studentId,
        fullName: student.fullName,
        primaryMobile: student.primaryMobile,
        alternateMobile: student.alternateMobile || '',
        email: student.email || '',
        gender: student.gender || '',
        bloodGroup: student.bloodGroup || '',
        address: student.address || {},
        vehicleType: student.vehicleType,
        coursePackage: student.coursePackage,
        licenceServiceType: student.licenceServiceType || '',
        services: student.services || [],
        category: student.category,
        currentStatus: student.currentStatus,
        workflowStage: student.workflowStage || '',
        notes: student.notes || '',
        batch: student.batch || null,
        llTestDate: latestApp?.learnerLicence?.llTestDate || student.llTestDate || null,
        finalTestDate: latestApp?.drivingTest?.drivingTestDate || student.finalTestDate || student.testDate || null,
        learnerLicence: {
          status: student.learnerLicence?.status || latestApp?.learnerLicence?.llStatus || 'Pending',
          llNumber: student.learnerLicence?.llNumber || latestApp?.learnerLicence?.llNumber || '',
          issueDate: student.learnerLicence?.issueDate || latestApp?.learnerLicence?.llIssueDate || null,
          expiryDate: student.learnerLicence?.expiryDate || latestApp?.learnerLicence?.llExpiryDate || null
        },
        drivingLicence: student.drivingLicence || {},
        testStatus: student.testStatus,
        testDate: student.testDate,
        nextAction: student.nextAction,
        followUpDate: student.followUpDate,
        totalFee: student.totalFee,
        paidAmount: student.paidAmount,
        advanceAmount: student.advanceAmount,
        balance: student.balance,
        trainingProgress: {
          ...(student.trainingProgress || {}),
          totalKm: totalRoadKm,
          hTrackClassesCount: totalHCount,
          equivalentClasses: eqClasses,
          requiredClasses: student.trainingProgress?.requiredClasses || 25
        }
      },
      application: latestApp,
      applications,
      classes,
      verifiedPayments: allReceipts,
      pendingClaims,
      schedules,
      documents: mergedDocuments,
      complaints
    });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Request a driving class slot (saved as Requested for office approval)
// @route   POST /api/student-portal/class-request
const requestClassSlot = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    if (!student.batch) {
      res.status(400);
      throw new Error('Batch not assigned yet. Please contact the office to assign a batch first.');
    }

    const { date, timeSlot, classType, notes } = req.body || {};
    if (!date || !timeSlot) {
      res.status(400);
      throw new Error('Date and time slot are required');
    }

    const reqDate = new Date(date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (isNaN(reqDate.getTime()) || reqDate < today) {
      res.status(400);
      throw new Error('Please choose today or a future date');
    }

    const schedule = await Schedule.create({
      batch: student.batch._id || student.batch,
      date: reqDate,
      timeSlot: String(timeSlot).trim(),
      classType: classType || 'Road & H',
      instructor: student.batch.instructor || 'Unassigned',
      vehicleNo: student.batch.vehicleNo || '',
      students: [student._id],
      status: 'Requested',
      remarks: notes ? `[Student Request] ${String(notes).trim()}` : '[Student Request] Pending office approval'
    });

    await notifyStaff({
      actorRole: 'Student',
      actorName: student.fullName,
      actorId: req.user._id,
      category: 'class-request',
      title: 'Class Slot Requested',
      message: `${student.fullName} (${student.studentId}) requested ${schedule.classType} on ${reqDate.toLocaleDateString('en-IN')} (${schedule.timeSlot}).`,
      link: '/classes?tab=schedules',
      refId: schedule._id
    });

    res.status(201).json({
      success: true,
      message: 'Class request submitted for office approval',
      schedule
    });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Cancel or reschedule own class request
// @route   PATCH /api/student-portal/class-request/:id
const updateMyClassRequest = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    const schedule = await Schedule.findOne({ _id: req.params.id, students: student._id });
    if (!schedule) {
      res.status(404);
      throw new Error('Class request not found');
    }
    if (!['Requested', 'Approved', 'Planned', 'Scheduled', 'Rescheduled'].includes(schedule.status)) {
      res.status(400);
      throw new Error('Completed or cancelled sessions cannot be modified');
    }

    const { action, date, timeSlot } = req.body || {};
    if (action === 'cancel') {
      schedule.status = 'Cancelled';
      schedule.remarks = `${schedule.remarks || ''} [Cancelled by student]`.trim();
    } else {
      if (date) schedule.date = new Date(date);
      if (timeSlot) schedule.timeSlot = String(timeSlot).trim();
      schedule.status = 'Requested';
      schedule.remarks = `${schedule.remarks || ''} [Reschedule requested]`.trim();
    }

    await schedule.save();

    await notifyStaff({
      actorRole: 'Student',
      actorName: student.fullName,
      actorId: req.user._id,
      category: 'class-request',
      title: action === 'cancel' ? 'Class Request Cancelled' : 'Class Reschedule Requested',
      message:
        action === 'cancel'
          ? `${student.fullName} cancelled their class slot (${schedule.timeSlot}).`
          : `${student.fullName} requested reschedule to ${new Date(schedule.date).toLocaleDateString('en-IN')} (${schedule.timeSlot}).`,
      link: '/classes?tab=schedules',
      refId: schedule._id
    });

    res.json({ success: true, schedule });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Submit a payment proof claim (status='Pending', does not reduce balance)
// @route   POST /api/student-portal/payment-claim
const submitPaymentClaim = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    const { amount, paymentMethod, reference, notes } = req.body || {};
    const numAmount = Number(amount);

    if (!numAmount || numAmount <= 0 || numAmount > 200000) {
      res.status(400);
      throw new Error('Please enter a valid payment amount');
    }

    const latestApp = await Application.findOne({ student: student._id }).sort({ createdAt: -1 });
    const receiptNo = `CLM-${Date.now().toString(36).toUpperCase()}`;

    const payment = await Payment.create({
      receiptNo,
      student: student._id,
      application: latestApp?._id || null,
      amount: numAmount,
      paymentType: 'Student Payment Claim',
      paymentMethod: paymentMethod || 'UPI',
      reference: reference ? String(reference).trim() : '',
      status: 'Pending',
      notes: notes
        ? `[Student Claim] ${String(notes).trim()}`
        : '[Student Claim] Pending office verification',
      createdBy: req.user._id
    });

    await AuditLog.logAction({
      user: req.user,
      action: 'STUDENT_PAYMENT_CLAIM',
      entity: 'Payment',
      entityId: payment._id,
      details: { studentId: student.studentId, amount: numAmount, paymentMethod: payment.paymentMethod },
      req
    });

    await notifyStaff({
      actorRole: 'Student',
      actorName: student.fullName,
      actorId: req.user._id,
      category: 'payment',
      title: 'Payment Claim Submitted',
      message: `${student.fullName} submitted a ₹${numAmount} payment claim (${payment.paymentMethod}).`,
      link: '/payments',
      refId: payment._id
    });

    res.status(201).json({
      success: true,
      message: 'Payment claim submitted. Balance updates only after office verification.',
      payment
    });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Submit a document entry for office verification
// @route   POST /api/student-portal/documents
const submitStudentDocument = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    const { documentType, documentNumber, fileName, remarks } = req.body || {};

    if (!documentType) {
      res.status(400);
      throw new Error('Document type is required');
    }

    const doc = await StudentDocument.create({
      documentId: `DOC-${Date.now().toString(36).toUpperCase()}`,
      student: student._id,
      documentType,
      documentNumber: documentNumber ? String(documentNumber).trim() : '',
      fileName: fileName ? String(fileName).trim() : 'student-submitted-ref',
      verificationStatus: 'Pending',
      remarks: remarks ? String(remarks).trim() : 'Submitted via Student Corner 360',
      uploadedBy: req.user._id
    });

    await notifyStaff({
      actorRole: 'Student',
      actorName: student.fullName,
      actorId: req.user._id,
      category: 'document',
      title: 'Document Submitted by Student',
      message: `${student.fullName} submitted ${documentType}${documentNumber ? ` (${documentNumber})` : ''}.`,
      link: `/students/${student._id}`,
      refId: doc._id
    });

    res.status(201).json({ success: true, message: 'Document submitted for office verification', document: doc });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Submit a support ticket / complaint
// @route   POST /api/student-portal/support
const submitSupportTicket = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    const { category, description } = req.body || {};
    if (!description || !String(description).trim()) {
      res.status(400);
      throw new Error('Please enter a message');
    }

    const complaint = await Complaint.create({
      complaintId: `CMP-${Date.now().toString(36).toUpperCase()}`,
      source: 'Student',
      complainantType: 'Student',
      student: student._id,
      relatedStudent: student._id,
      userRef: req.user._id,
      complainantName: student.fullName,
      complainantMobile: student.primaryMobile || '',
      category: category || 'Other',
      description: String(description).trim(),
      status: 'Open'
    });

    await notifyStaff({
      actorRole: 'Student',
      actorName: student.fullName,
      actorId: req.user._id,
      category: 'support',
      title: 'Student Support Ticket',
      message: `${student.fullName} (${category || 'Other'}): ${String(description).trim().slice(0, 90)}`,
      link: '/complaints',
      refId: complaint._id
    });

    res.status(201).json({ success: true, message: 'Support ticket submitted', complaint });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Get notifications for the logged-in student
// @route   GET /api/student-portal/notifications
const getStudentNotifications = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    const sid = String(student._id);
    const limit = Math.min(Number(req.query.limit) || 30, 100);

    const docs = await AuditLog.find({
      action: 'STUDENT_NOTIFICATION',
      entityId: sid
    })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const notifications = docs.map((doc) => {
      const d = doc.details || {};
      return {
        _id: doc._id,
        category: d.category || 'general',
        title: d.title || 'Update',
        message: d.message || '',
        link: d.link || '/?tab=home',
        actorName: doc.username || 'Office Staff',
        createdAt: doc.createdAt,
        isRead: Boolean(d.isRead)
      };
    });

    const unreadCount = await AuditLog.countDocuments({
      action: 'STUDENT_NOTIFICATION',
      entityId: sid,
      'details.isRead': { $ne: true }
    });

    res.json({ notifications, unreadCount });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Mark a student notification as read
// @route   PATCH /api/student-portal/notifications/:id/read
const markStudentNotificationRead = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    await AuditLog.findOneAndUpdate(
      { _id: req.params.id, action: 'STUDENT_NOTIFICATION', entityId: String(student._id) },
      { $set: { 'details.isRead': true } }
    );
    res.json({ success: true });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Mark all student notifications as read
// @route   PATCH /api/student-portal/notifications/read-all
const markAllStudentNotificationsRead = async (req, res, next) => {
  try {
    const student = await resolveStudentForUser(req.user);
    await AuditLog.updateMany(
      { action: 'STUDENT_NOTIFICATION', entityId: String(student._id), 'details.isRead': { $ne: true } },
      { $set: { 'details.isRead': true } }
    );
    res.json({ success: true });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

module.exports = {
  getMyPortalData,
  requestClassSlot,
  updateMyClassRequest,
  submitPaymentClaim,
  submitStudentDocument,
  submitSupportTicket,
  getStudentNotifications,
  markStudentNotificationRead,
  markAllStudentNotificationsRead
};
