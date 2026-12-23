// Lets controllers broadcast to chat rooms without importing the server.
let ioInstance = null;

const setIo = (io) => {
  ioInstance = io;
};

const emitToGroup = (groupId, event, payload) => {
  if (ioInstance) {
    ioInstance.to(String(groupId)).emit(event, payload);
  }
};

module.exports = { setIo, emitToGroup };
