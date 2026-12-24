// Lets controllers broadcast to chat rooms without importing the server.
let ioInstance = null;

const setIo = (io) => {
  ioInstance = io;
};

const groupRoom = (id) => `group:${id}`;
const userRoom = (id) => `user:${id}`;

const emitToGroup = (groupId, event, payload) => {
  ioInstance?.to(groupRoom(groupId)).emit(event, payload);
};

const revokeGroupAccess = (groupId, userId) => {
  ioInstance?.in(userRoom(userId)).socketsLeave(groupRoom(groupId));
  ioInstance?.to(userRoom(userId)).emit('groupAccessRevoked', String(groupId));
  emitToGroup(groupId, 'memberRemoved', String(userId));
};

module.exports = { setIo, emitToGroup, revokeGroupAccess, groupRoom, userRoom };
