const express = require('express');
const multer = require('multer');
const attachments = require('../utils/groupAttachments');
const {
  getGroups,
  createGroup,
  joinGroup,
  leaveGroup,
  getMessages,
  uploadFileMessage,
  removeMember,
  deleteMessage,
  downloadAttachment,
  groupAiAssist,
} = require('../controllers/groupController');
const { protect } = require('../middleware/authMiddleware');
const { loadGroup, groupMemberOnly, groupManagerOnly } = require('../middleware/groupAccess');
const validateId = require('../middleware/validateId');
const { aiLimit } = require('../middleware/requestLimits');

const router = express.Router();
router.param('id', validateId);
router.param('memberId', validateId);
router.param('messageId', validateId);

// Setup Multer for local storage
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    attachments.createDirectory().then(() => cb(null, attachments.directory), cb);
  },
  filename: function (req, file, cb) {
    cb(null, attachments.createFileName(file.mimetype));
  }
});

const fileFilter = (req, file, cb) => {
  if (attachments.fileKinds.has(file.mimetype)) {
    cb(null, true);
  } else {
    cb(Object.assign(new Error('Invalid file type. Only JPG, PNG, GIF, MP4 and PDF files are allowed.'), { status: 415 }));
  }
};

const upload = multer({ storage, fileFilter, limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 } }).single('file');

function parseAttachment(req, res, next) {
  upload(req, res, (error) => {
    if (!error) return next();
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : error.status || (error instanceof multer.MulterError ? 400 : 500);
    return res.status(status).json({ message: status === 500 ? 'Could not process attachment' : error.message });
  });
}

const Message = require('../models/Message');
const { ChatRead } = require('../utils/eventChannels');
const { emitToGroup } = require('../utils/socketHub');

router.put('/:id/read', protect, loadGroup, groupMemberOnly, async (req, res) => {
  await ChatRead.updateOne({ user: req.user._id, group: req.group._id }, { $max: { at: new Date() } }, { upsert: true });
  res.sendStatus(204);
});
router.get('/:id/pins', protect, loadGroup, groupMemberOnly, async (req, res) => {
  res.json(await Message.find({ groupId: req.group._id, pinned: true }).sort({ updatedAt: -1 }).populate('sender', 'name'));
});
router.patch('/:id/messages/:messageId/pin', protect, loadGroup, groupManagerOnly, async (req, res) => {
  if (typeof req.body?.pinned !== 'boolean') return res.sendStatus(400);
  const result = await Message.updateOne({ _id: req.params.messageId, groupId: req.group._id }, { pinned: req.body.pinned });
  if (!result.matchedCount) return res.sendStatus(404);
  emitToGroup(req.group.id, 'pinsChanged', req.params.messageId);
  res.sendStatus(204);
});

router.get('/', protect, getGroups);
router.post('/:id/ai', protect, loadGroup, groupMemberOnly, aiLimit, groupAiAssist);
router.post('/create', protect, createGroup);
router.post('/:id/join', protect, joinGroup);
router.post('/:id/leave', protect, leaveGroup);
router.delete('/:id/members/:memberId', protect, loadGroup, groupManagerOnly, removeMember);
router.get('/:id/messages', protect, loadGroup, groupMemberOnly, getMessages);
router.post('/:id/messages/upload', protect, loadGroup, groupMemberOnly, parseAttachment, uploadFileMessage);
router.get('/:id/messages/:messageId/attachment', protect, loadGroup, groupMemberOnly, downloadAttachment);
router.delete('/:id/messages/:messageId', protect, loadGroup, groupManagerOnly, deleteMessage);

module.exports = router;
