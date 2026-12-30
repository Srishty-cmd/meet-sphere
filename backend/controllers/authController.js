const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { SELF_ASSIGNABLE_ROLES } = require('../utils/roles');
const { JWT_SECRET } = require('../config/env');
const { boundedText, validEmail } = require('../utils/input');

const generateToken = (user) =>
  jwt.sign({ id: user.id, version: user.sessionVersion ?? 0 }, JWT_SECRET, {
    expiresIn: '7d',
  });

const registerUser = async (req, res) => {
  try {
    const { name, email, password, role = 'participant' } = req.body ?? {};

    if (!boundedText(name, 100) || !validEmail(email) || !boundedText(password, 72)) {
      return res.status(400).json({ message: 'Provide a valid name, email and password of at most 72 characters' });
    }
    if (!SELF_ASSIGNABLE_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Sign up as a volunteer or participant' });
    }
    const normalizedEmail = email.toLowerCase().trim();

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(password)) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long, contain an uppercase letter, a lowercase letter, a number, and a special character.' });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ message: 'User already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      name,
      email: normalizedEmail,
      password: hashedPassword,
      // Core and admin roles can never be chosen at signup; an admin promotes users.
      role,
    });

    return res.status(201).json({
      message: 'User registered successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'User already exists' });
    console.error('Registration error:', error);
    return res.status(500).json({ message: 'Failed to register user' });
  }
};

const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body ?? {};

    if (!validEmail(email) || !boundedText(password, 1024)) {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+suspended +sessionVersion');
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

      let isPasswordValid = false;

      // If password appears to be a bcrypt hash (starts with $2), compare normally.
      try {
        if (user.password && typeof user.password === 'string' && user.password.startsWith('$2')) {
          isPasswordValid = await bcrypt.compare(password, user.password);
        } else {
          // Handle legacy plaintext-stored passwords: compare directly and migrate to bcrypt.
          isPasswordValid = password === user.password;
          if (isPasswordValid) {
            const hashed = await bcrypt.hash(password, 10);
            // Update user password to hashed value for future logins
            user.password = hashed;
            try {
              await user.save();
            } catch (saveErr) {
              console.error('Failed to migrate plaintext password to hashed:', saveErr);
            }
          }
        }
      } catch (compareErr) {
        console.error('Password comparison error:', compareErr);
        return res.status(500).json({ message: 'Failed to verify credentials' });
      }

      if (!isPasswordValid) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }

    if (user.suspended) return res.status(403).json({ message: 'Account suspended. Contact an administrator.' });
    const token = generateToken(user);

    return res.status(200).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ message: 'Failed to login user' });
  }
};

const getMe = async (req, res) => {
  try {
    return res.status(200).json({
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to get profile' });
  }
};

// Returns and clears the caller's pending notices in one atomic step.
const takeNotices = async (req, res) => {
  try {
    const before = await User.findOneAndUpdate({ _id: req.user._id }, { $set: { notices: [] } }, { new: false }).select('+notices');
    return res.status(200).json((before?.notices ?? []).map(({ message, createdAt }) => ({ message, createdAt })));
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load notices' });
  }
};

module.exports = {
  takeNotices,
  registerUser,
  loginUser,
  getMe,
};
