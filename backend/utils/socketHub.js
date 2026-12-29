// Lets controllers broadcast to chat rooms without importing the server.
let ioInstance = null;

const setIo = (io) => {
  ioInstance = io;
};

const groupRoom = (id) => `group:${id}`;
const userRoom = (id) => `user:${id}`;

const staffRoom = (eventId) => `event-staff:${eventId}`;

const emitToEventStaff = (eventId, event, payload) => {
  ioInstance?.to(staffRoom(eventId)).emit(event, payload);
};

const emitToGroup = (groupId, event, payload) => {
  ioInstance?.to(groupRoom(groupId)).emit(event, payload);
};

const revokeGroupAccess = (groupId, userId) => {
  ioInstance?.in(userRoom(userId)).socketsLeave(groupRoom(groupId));
  ioInstance?.to(userRoom(userId)).emit('groupAccessRevoked', String(groupId));
  emitToGroup(groupId, 'memberRemoved', String(userId));
};

// Only send the public projection, never the raw event or any request records.
function publishEvent(id, event = null) {
  ioInstance?.emit('eventPublished', { id: String(id), event });
}

function notifyTeam(userId, eventId, message) {
  ioInstance?.to(userRoom(userId)).emit('teamChanged', { eventId: String(eventId), message });
}

module.exports = { publishEvent, notifyTeam, setIo, staffRoom, emitToEventStaff, emitToGroup, revokeGroupAccess, groupRoom, userRoom };
