const { isObjectIdOrHexString } = require('mongoose');

function validateId(req, res, next, value) {
  if (!isObjectIdOrHexString(value)) {
    return res.status(400).json({ message: 'Invalid resource ID' });
  }
  return next();
}

module.exports = validateId;
