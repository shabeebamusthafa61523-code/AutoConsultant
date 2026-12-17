const mongoose = require('mongoose');
const { CONFIGURABLE_ROLES } = require('../config/defaultPermissions');

const rolePermissionSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      required: true,
      unique: true,
      enum: CONFIGURABLE_ROLES,
    },
    pages: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    actions: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('RolePermission', rolePermissionSchema);
