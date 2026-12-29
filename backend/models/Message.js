const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  groupId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Group',
    required: true,
  },
  pinned: Boolean,
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  text: {
    type: String,
    default: '',
  },
  fileUrl: {
    type: String,
    default: null,
  },
  attachmentId: {
    type: mongoose.Schema.Types.ObjectId,
    select: false,
  },
  fileType: {
    type: String,
    enum: ['image', 'video', 'pdf', 'none'],
    default: 'none',
  },
  originalFileName: {
    type: String,
    default: '',
  }
}, {
  timestamps: true,
  toJSON: { transform: (doc, value) => { delete value.attachmentId; } },
});

messageSchema.index({ groupId: 1, createdAt: 1, _id: 1 });

module.exports = mongoose.model('Message', messageSchema);
