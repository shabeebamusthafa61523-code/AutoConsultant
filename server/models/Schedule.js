const mongoose = require('mongoose');

const scheduleSchema = new mongoose.Schema(
  {
    batch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: [true, 'Batch reference is required'],
      index: true
    },
    date: {
      type: Date,
      required: [true, 'Schedule date is required'],
      index: true
    },
    day: {
      type: String,
      trim: true
    },
    timeSlot: {
      type: String,
      trim: true,
      default: '07:00 AM - 08:30 AM'
    },
    startTime: {
      type: String,
      trim: true,
      default: ''
    },
    endTime: {
      type: String,
      trim: true,
      default: ''
    },
    classType: {
      type: String,
      trim: true,
      default: 'Road & H'
    },
    instructor: {
      type: String,
      trim: true,
      default: 'Jasim'
    },
    instructorRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Instructor',
      default: null
    },
    vehicleNo: {
      type: String,
      trim: true
    },
    vehicleRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      default: null
    },
    section: {
      type: String,
      enum: ['Morning', 'Afternoon', 'Evening', 'General'],
      default: 'General'
    },
    students: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student'
      }
    ],
    status: {
      type: String,
      enum: ['Requested', 'Approved', 'Planned', 'Scheduled', 'Live', 'Done', 'Completed', 'Cancelled', 'Rescheduled'],
      default: 'Scheduled',
      index: true
    },
    attendance: {
      type: Map,
      of: String,
      default: {}
    },
    studentNotes: {
      type: Map,
      of: String,
      default: {}
    },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    kmStart: { type: Number, default: null },
    kmEnd: { type: Number, default: null },
    summary: { type: String, trim: true, default: '' },
    cancelReason: { type: String, trim: true, default: '' },
    readinessConfirmed: { type: Boolean, default: false },
    planningStatus: { type: String, trim: true, default: '' },
    remarks: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

scheduleSchema.index({ batch: 1, date: -1 });

module.exports = mongoose.model('Schedule', scheduleSchema);
