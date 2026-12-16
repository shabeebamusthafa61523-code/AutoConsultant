const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    actorRole: {
      type: String,
      enum: ['Student', 'Instructor'],
      required: true,
      index: true
    },
    actorName: {
      type: String,
      required: true,
      trim: true
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    category: {
      type: String,
      default: 'activity',
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    link: {
      type: String,
      default: '/dashboard'
    },
    refId: {
      type: String,
      default: ''
    },
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ]
  },
  { timestamps: true }
);

notificationSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
