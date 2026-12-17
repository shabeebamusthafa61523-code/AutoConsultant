const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema(
  {
    studentId: {
      type: String,
      unique: true,
      required: true,
      index: true
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      index: true
    },
    aliasSourceName: {
      type: String,
      trim: true
    },
    leadSource: {
      type: String,
      enum: ['Walk-in', 'Referral', 'WhatsApp', 'Instagram', 'Facebook', 'Google', 'Local Campaign', 'Other'],
      default: 'Walk-in'
    },
    referral: {
      type: String,
      trim: true,
      default: ''
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other'],
      default: 'Male'
    },
    dob: {
      type: Date
    },
    bloodGroup: {
      type: String,
      trim: true,
      default: ''
    },
    address: {
      houseName: { type: String, trim: true, default: '' },
      place: { type: String, trim: true, default: '' },
      postOffice: { type: String, trim: true, default: '' },
      district: { type: String, trim: true, default: 'Malappuram' },
      pincode: { type: String, trim: true, default: '' }
    },
    primaryMobile: {
      type: String,
      required: [true, 'Primary mobile is required'],
      trim: true,
      index: true
    },
    alternateMobile: {
      type: String,
      trim: true
    },
    emergencyContact: {
      name: { type: String, trim: true, default: '' },
      relation: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' }
    },

    // Course & Admission Details
    coursePackage: {
      type: String,
      trim: true,
      default: 'LMV+MCWG (Fresh Licence)'
    },
    vehicleType: {
      type: String,
      trim: true,
      default: '4 Wheeler'
    },
    licenceCategory: {
      type: String,
      trim: true,
      default: 'LMV'
    },
    admissionNumber: {
      type: String,
      trim: true
    },
    registrationDate: {
      type: Date,
      default: Date.now,
      index: true
    },

    // Batch Assignment & Historical Transfer Tracking
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      index: true
    },
    assignedInstructor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Instructor',
      default: null,
      index: true
    },
    batchHistory: [
      {
        batch: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch' },
        batchName: { type: String },
        assignedDate: { type: Date, default: Date.now },
        transferredDate: { type: Date },
        reason: { type: String, trim: true },
        transferredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
      }
    ],

    // Licence & RTO Pipeline
    category: {
      type: String,
      trim: true
    },
    sarathiAppNo: {
      type: String,
      trim: true
    },
    verificationNotes: {
      type: String,
      trim: true
    },
    guardian: {
      type: String,
      trim: true
    },
    llTestDate: {
      type: Date
    },
    finalTestDate: {
      type: Date
    },
    services: [
      {
        type: String,
        trim: true
      }
    ],
    licenceServiceType: {
      type: String,
      trim: true,
      default: ''
    },
    applicationNo: {
      type: String,
      trim: true
    },
    applicationDate: {
      type: Date
    },
    application: {
      type: String,
      trim: true,
      default: ''
    },
    applicationOpen: {
      type: Boolean,
      default: true
    },
    newApplication: {
      type: Boolean,
      default: true
    },
    workflowStage: {
      type: String,
      default: 'Registration'
    },

    // Learner Licence (LL)
    learnerLicence: {
      llNumber: { type: String, trim: true, default: '' },
      appliedDate: { type: Date },
      issueDate: { type: Date },
      expiryDate: { type: Date },
      status: {
        type: String,
        enum: ['Not Applied', 'Slot Booked', 'Pending', 'Passed', 'Failed', 'Issued'],
        default: 'Not Applied'
      },
      remarks: { type: String, trim: true, default: '' }
    },

    // Driving Licence (DL)
    drivingLicence: {
      dlNumber: { type: String, trim: true, default: '' },
      issueDate: { type: Date },
      deliveryDate: { type: Date },
      status: {
        type: String,
        enum: ['Pending', 'Under Processing', 'Printed', 'Delivered'],
        default: 'Pending'
      },
      remarks: { type: String, trim: true, default: '' }
    },

    // RTO Final Driving Test
    testDate: {
      type: Date
    },
    testStatus: {
      type: String,
      enum: ['Not Scheduled', 'Scheduled', 'Passed', 'Failed', 'Retest Required'],
      default: 'Not Scheduled'
    },
    testDetails: {
      testDate: { type: Date },
      testType: { type: String, default: 'Road & H' },
      testStatus: {
        type: String,
        enum: ['Not Scheduled', 'Scheduled', 'Passed', 'Failed', 'Retest Required'],
        default: 'Not Scheduled'
      },
      attempts: { type: Number, default: 1 },
      remarks: { type: String, trim: true, default: '' }
    },

    // Training Progress & Lesson Counters
    trainingProgress: {
      status: {
        type: String,
        enum: ['Not Started', 'In Progress', 'Test Ready', 'Completed'],
        default: 'Not Started'
      },
      roadClassesCount: { type: Number, default: 0 },
      hTrackClassesCount: { type: Number, default: 0 },
      bikeClassesCount: { type: Number, default: 0 },
      totalKm: { type: Number, default: 0 },
      totalHours: { type: Number, default: 0 },
      equivalentClasses: { type: Number, default: 0 },
      requiredClasses: { type: Number, default: 20 },
      pendingClasses: { type: Number, default: 20 },
      completionPercentage: { type: Number, default: 0 },
      latestClassDate: { type: Date },
      nextScheduledDate: { type: Date },
      theoryCompleted: { type: Boolean, default: false },
      simulatorCompleted: { type: Boolean, default: false },
      remarks: { type: String, trim: true, default: '' }
    },

    // Student Status & Lifecycle
    currentStatus: {
      type: String,
      enum: [
        'New',
        'Lead',
        'Registered',
        'Docs Pending',
        'LL Approved',
        'Active',
        'Training',
        'Test Pending',
        'Test Scheduled',
        'Test Passed',
        'Passed',
        'Licence Ready',
        'Completed',
        'Retest',
        'Pending',
        'Not verified',
        'Inactive',
        'Dropped',
        'Cancelled'
      ],
      default: 'Active',
      index: true
    },
    courseCompleted: {
      type: Boolean,
      default: false,
      index: true
    },
    workflowStageCode: { type: Number, default: null },
    workflowVerification: { type: String, trim: true, default: '' },
    workflowReason: { type: String, trim: true, default: '' },
    workflowResult: { type: String, trim: true, default: '' },
    workflowNextAction: { type: String, trim: true, default: '' },
    workflowFeeReview: { type: Boolean, default: false },
    workflowFeeStatus: { type: String, trim: true, default: '' },
    workflowReviewNote: { type: String, trim: true, default: '' },
    workflowReviewedAt: { type: Date, default: null },
    workflowReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    flags: [{ type: String, trim: true }],
    trainingEligible: { type: Boolean, default: false },
    trainingSource: { type: String, trim: true, default: '' },
    priorDemoStage: { type: String, trim: true, default: null },
    reviewNoted: { type: String, trim: true, default: '' },
    dlVerified: { type: Boolean, default: null },
    dlExpiry: { type: Date },
    directoryFee: { type: Number, default: null },
    directoryPaid: { type: Number, default: null },
    directoryAdvance: { type: Number, default: null },
    directoryBalance: { type: Number, default: null },
    reportedAdvance: { type: Number, default: null },
    nextAction: {
      type: String,
      trim: true
    },
    followUpDate: {
      type: Date
    },

    // Financial Records
    totalFee: {
      type: Number,
      default: 9000
    },
    paidAmount: {
      type: Number,
      default: 0
    },
    advanceAmount: {
      type: Number,
      default: 0
    },

    // Document Checklist & Repository
    documentReadiness: {
      aadhaarVerified: { type: Boolean, default: false },
      photoVerified: { type: Boolean, default: false },
      addressProofVerified: { type: Boolean, default: false },
      bloodGroupRecorded: { type: Boolean, default: false },
      form15Ready: { type: Boolean, default: false }
    },
    documents: [
      {
        docType: {
          type: String,
          required: true
        },
        fileName: { type: String, default: '' },
        fileUrl: { type: String, default: '' },
        uploadedDate: { type: Date, default: Date.now },
        verificationStatus: {
          type: String,
          enum: ['Pending', 'Verified', 'Rejected'],
          default: 'Pending'
        },
        remarks: { type: String, trim: true, default: '' }
      }
    ],

    // Activity Timeline Audit Log
    timeline: [
      {
        action: { type: String, required: true },
        category: {
          type: String,
          enum: ['Registration', 'Batch', 'Class', 'Attendance', 'Payment', 'Licence', 'Test', 'Status', 'Note', 'General'],
          default: 'General'
        },
        description: { type: String, default: '' },
        timestamp: { type: Date, default: Date.now },
        performedBy: { type: String, default: 'System' }
      }
    ],

    notes: {
      type: String,
      trim: true
    },
    enquiry: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Enquiry'
    },
    // Historical Migration Tracking
    legacySource: { type: String, default: '' },
    legacyId: { type: String, default: '' },
    migrationStatus: {
      type: String,
      enum: ['None', 'Sample', 'Full', 'Verified'],
      default: 'None'
    },
    migrationVerifiedAt: { type: Date }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Virtual populate for applications
studentSchema.virtual('applications', {
  ref: 'Application',
  localField: '_id',
  foreignField: 'student'
});

// Virtual property for Balance
studentSchema.virtual('balance').get(function () {
  const total = this.totalFee || 0;
  const paid = this.paidAmount || 0;
  const advance = this.advanceAmount || 0;
  return total - paid - advance;
});

// Virtual property for Fee Status
studentSchema.virtual('feeStatus').get(function () {
  const total = this.totalFee || 0;
  const paid = (this.paidAmount || 0) + (this.advanceAmount || 0);
  if (total <= 0) return 'Paid';
  if (paid >= total) return 'Paid';
  if (paid > 0) return 'Partially Paid';
  return 'Pending';
});

// Text index for search
studentSchema.index({
  fullName: 'text',
  primaryMobile: 'text',
  studentId: 'text'
});

module.exports = mongoose.model('Student', studentSchema);
