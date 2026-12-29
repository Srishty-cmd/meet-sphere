const mongoose = require('mongoose');
const User = require('../models/User');
const { ROLES } = require('../utils/roles');

// List all users (admin only)
const listUsers = async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    return res.status(200).json(users);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to fetch users' });
  }
};

// Change a user's role (admin only)
const updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body ?? {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    if (!ROLES.includes(role)) {
      return res.status(400).json({ message: `Role must be one of: ${ROLES.join(', ')}` });
    }
    if (req.user._id.equals(id.toLowerCase())) {
      return res.status(400).json({ message: 'You cannot change your own role' });
    }

    const user = await User.findByIdAndUpdate(id, { role }, { returnDocument: 'after' }).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    require('../utils/socketHub').disconnectUser(user.id);
    await require('../utils/activity').record({ title: 'Account roles' }, req.user, 'Changed ' + user.name + ' to ' + role, [user._id, req.user._id]);
    return res.status(200).json(user);
  } catch (error) {
    return res.status(500).json({ message: 'Failed to update user role' });
  }
};

module.exports = { listUsers, updateUserRole };
