const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const Message = require('../models/Message');
const { JWT_SECRET } = require('../config/env');
const { belongsToGroup } = require('../middleware/groupAccess');
const { groupRoom, userRoom, staffRoom } = require('../utils/socketHub');
const Event = require('../models/Event');
const { canManageResource } = require('../utils/roles');

const MAX_MESSAGE_LENGTH = 4000;

function normalizeGroupId(groupId) {
  return mongoose.isObjectIdOrHexString(groupId) ? String(groupId).toLowerCase() : null;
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
    socket.join(userRoom(socket.user._id));
    socket.on('joinRoom', async (requestedId, acknowledge) => {
      const fail = (message) => {
        if (typeof acknowledge === 'function') acknowledge({ ok: false });
        socket.emit('chatError', { message });
      };
      try {
        const groupId = normalizeGroupId(requestedId);
        if (!groupId || !(await belongsToGroup(groupId, socket.user._id))) {
          return fail('You are not a member of this group');
        }
        const room = groupRoom(groupId);
        await socket.join(room);
        // Recheck in case membership changed while the room join was in progress.
        if (!(await belongsToGroup(groupId, socket.user._id))) {
          await socket.leave(room);
          return fail('You are not a member of this group');
        }
        if (typeof acknowledge === 'function') acknowledge({ ok: true });
      } catch (err) {
        return fail('Could not join the group chat');
      }
    });

    // Organizers and admins subscribe to live check-in counts for one event.
    socket.on('watchEvent', async (eventId, acknowledge) => {
      const reply = (ok) => { if (typeof acknowledge === 'function') acknowledge({ ok }); };
      try {
        if (!mongoose.isObjectIdOrHexString(eventId)) return reply(false);
        const event = await Event.findById(eventId).select('createdBy');
        if (!event || !canManageResource(socket.user, event)) return reply(false);
        await socket.join(staffRoom(event.id));
        return reply(true);
      } catch (err) {
        return reply(false);
      }
    });

    socket.on('sendMessage', async (data, acknowledge) => {
      const fail = (message) => {
        if (typeof acknowledge === 'function') return acknowledge({ ok: false, message });
        return socket.emit('chatError', { message });
      };
      try {
        const groupId = normalizeGroupId(data?.groupId);
        const text = data && typeof data.text === 'string' ? data.text.trim() : '';
        if (!text) return fail('Enter a message');
        if (text.length > MAX_MESSAGE_LENGTH) {
          return fail('Message is too long');
        }
        if (!groupId || !(await belongsToGroup(groupId, socket.user._id, true))) {
          return fail('You cannot post to this channel');
        }

        // The sender always comes from the verified token, never from the client.
        const newMsg = await Message.create({ groupId, sender: socket.user._id, text });
        const populated = await newMsg.populate('sender', 'name role');
        io.to(groupRoom(groupId)).emit('message', populated);
        if (typeof acknowledge === 'function') acknowledge({ ok: true });
      } catch (err) {
        console.error('sendMessage error:', err.message);
        return fail('Could not confirm delivery. Check your chat history before retrying.');
      }
    });
  });
}

module.exports = attachChatSocket;
