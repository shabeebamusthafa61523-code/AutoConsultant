const User = require('../models/User');
const generateToken = require('../utils/generateToken');
const bcrypt = require('bcryptjs');

// @desc    Auth user & get token
// @route   POST /api/users/login
const loginUser = async (req, res, next) => {
  try {
    const rawIdentifier = req.body.username || req.body.email || req.body.identifier;
    const { password } = req.body;

    if (!rawIdentifier || !password) {
      res.status(400);
      throw new Error('Please enter username/email and password.');
    }

    const identifier = String(rawIdentifier).trim().toLowerCase();

    // Find user by username or email
    const user = await User.findOne({
      $or: [
        { username: identifier },
        { email: identifier }
      ]
    });

    if (!user) {
      res.status(401);
      throw new Error('Invalid credentials');
    }

    if (user.status === 'Inactive') {
      res.status(401);
      throw new Error('This user account has been deactivated.');
    }

    const isMatch = await user.matchPassword(password);

    if (isMatch) {
      res.json({
        _id: user._id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
        token: generateToken(user._id)
      });
    } else {
      res.status(401);
      throw new Error('Invalid credentials');
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Get all users
// @route   GET /api/users
const getUsers = async (req, res, next) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (error) {
    next(error);
  }
};

// @desc    Get current user profile
// @route   GET /api/users/profile
const getUserProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    if (user) {
      res.json(user);
    } else {
      res.status(404);
      throw new Error('User not found');
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Create new user
// @route   POST /api/users
const createUser = async (req, res, next) => {
  try {
    const { username, email, password, name, role } = req.body;

    if (!username || !email || !password || !name) {
      res.status(400);
      throw new Error('Name, username, email, and password are required.');
    }

    if (role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can create a Superadmin account.');
    }

    const userExists = await User.findOne({
      $or: [
        { username: String(username).trim().toLowerCase() },
        { email: String(email).trim().toLowerCase() }
      ]
    });

    if (userExists) {
      res.status(400);
      throw new Error('User with this username or email already exists.');
    }

    const user = await User.create({
      username,
      email,
      password,
      name,
      role: role || 'Staff'
    });

    res.status(201).json({
      _id: user._id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user
// @route   PUT /api/users/:id
const updateUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      res.status(404);
      throw new Error('User not found');
    }

    if (user.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can modify a Superadmin account.');
    }

    if (req.body.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can assign the Superadmin role.');
    }

    user.name = req.body.name || user.name;
    user.email = req.body.email || user.email;
    user.username = req.body.username || user.username;
    user.role = req.body.role || user.role;
    user.status = req.body.status || user.status;

    if (req.body.password && req.body.password.trim() !== '') {
      user.password = req.body.password;
    }

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      username: updatedUser.username,
      email: updatedUser.email,
      role: updatedUser.role,
      status: updatedUser.status
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
const deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      res.status(404);
      throw new Error('User not found');
    }

    if (user.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can modify a Superadmin account.');
    }

    if (req.body.role === 'Superadmin' && req.user?.role !== 'Superadmin') {
      res.status(403);
      throw new Error('Only a Superadmin can assign the Superadmin role.');
    }

    if (user.role === 'Superadmin') {
      if (req.user?.role !== 'Superadmin') {
        res.status(403);
        throw new Error('Only a Superadmin can delete a Superadmin account.');
      }
      const superadminCount = await User.countDocuments({ role: 'Superadmin' });
      if (superadminCount <= 1) {
        res.status(400);
        throw new Error('Cannot delete the sole Superadmin account.');
      }
    }

    await User.findByIdAndDelete(req.params.id);
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  loginUser,
  getUsers,
  getUserProfile,
  createUser,
  updateUser,
  deleteUser
};
