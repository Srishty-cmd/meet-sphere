const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Group = require('../models/Group');
const Message = require('../models/Message');
const { JWT_SECRET } = require('../config/env');

const MAX_MESSAGE_LENGTH = 4000;

async function isGroupMember(groupId, user) {
  if (!mongoose.Types.ObjectId.isValid(groupId)) return false;
  const group = await Group.findById(groupId).select('members');
  if (!group) return false;
  if (user.role === 'admin') return true;
  return group.members.some((m) => String(m) === String(user._id));
}

function attachChatSocket(io) {
  // Every connection must present a valid login token.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token;
      if (!token) return next(new Error('Authentication required'));
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = await User.findById(decoded.id).select('-password');
      if (!user) return next(new Error('Authentication required'));
      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('joinRoom', async (groupId) => {
      try {
        if (!(await isGroupMember(groupId, socket.user))) {
          return socket.emit('chatError', { message: 'You are not a member of this group' });
        }
        return socket.join(String(groupId));
      } catch (err) {
        return socket.emit('chatError', { message: 'Could not join the group chat' });
      }
    });

    socket.on('sendMessage', async (data) => {
      try {
        const groupId = data && String(data.groupId);
        const text = data && typeof data.text === 'string' ? data.text.trim() : '';
        if (!text) return undefined;
        if (text.length > MAX_MESSAGE_LENGTH) {
          return socket.emit('chatError', { message: 'Message is too long' });
        }
        if (!(await isGroupMember(groupId, socket.user))) {
          return socket.emit('chatError', { message: 'You are not a member of this group' });
        }

        // The sender always comes from the verified token, never from the client.
        const newMsg = await Message.create({ groupId, sender: socket.user._id, text });
        const populated = await Message.findById(newMsg._id).populate('sender', 'name email role');
        return io.to(groupId).emit('message', populated);
      } catch (err) {
        console.error('sendMessage error:', err.message);
        return socket.emit('chatError', { message: 'Failed to send message' });
      }
    });
  });
}

module.exports = attachChatSocket;
