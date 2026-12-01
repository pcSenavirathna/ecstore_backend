const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const Product = require('../models/Product');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { hashToken, createToken, emailConfigured, sendAuthEmail } = require('../services/authEmail');

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const JWT_SECRET = process.env.JWT_SECRET;
const getJwtSecret = () => {
  if (!JWT_SECRET || JWT_SECRET.length < 32) {
    throw Object.assign(new Error('Authentication is not configured securely'), { statusCode: 503 });
  }
  return JWT_SECRET;
};
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normalizeAddress = (address = {}) => ({
  name: typeof address.name === 'string' ? address.name.trim() : '',
  phone: typeof address.phone === 'string' ? address.phone.trim() : '',
  street: typeof address.street === 'string' ? address.street.trim() : '',
  city: typeof address.city === 'string' ? address.city.trim() : '',
  province: typeof address.province === 'string' ? address.province.trim() : '',
  country: typeof address.country === 'string' && address.country.trim() ? address.country.trim() : 'Sri Lanka',
  zipCode: typeof address.zipCode === 'string' ? address.zipCode.trim() : '',
  isDefault: address.isDefault === true,
});

const validateAddress = (address) => {
  const requiredFields = ['name', 'phone', 'street', 'city', 'province', 'country', 'zipCode'];
  const missingField = requiredFields.find((field) => !address[field]);
  if (missingField) {
    return `${missingField} is required`;
  }

  return null;
};

const ensureOneDefaultAddress = (user) => {
  if (!user.addresses.length) {
    return;
  }

  const defaultIndex = user.addresses.findIndex((address) => address.isDefault);
  user.addresses.forEach((address, index) => {
    address.isDefault = defaultIndex === -1 ? index === 0 : index === defaultIndex;
  });
};

exports.signup = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (name.length < 2 || name.length > 100 || !emailPattern.test(email) || password.length < 8) {
      return res.status(400).json({ message: 'Enter a valid name, email, and a password of at least 8 characters' });
    }
    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: 'Email already exists' });

    if (!emailConfigured()) return res.status(503).json({ message: 'Account registration is temporarily unavailable. Please try again later.' });

    const hashed = await bcrypt.hash(password, 10);
    const verificationToken = createToken();
    const user = await User.create({ name, email, password: hashed, emailVerified: false, verificationTokenHash: hashToken(verificationToken), verificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000) });
    try { await sendAuthEmail(user.email, 'Verify your ECSTORE email', '/verify-email', verificationToken); }
    catch (error) { console.error('Verification email failed:', error.message); }
    res.status(201).json({ message: 'Account created. Please check your email to verify your account. You can request a new link on the login page.' });
  } catch (err) {
    res.status(err.statusCode || 500).json({ message: err.statusCode ? err.message : 'Signup failed' });
  }
};

exports.login = async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid credentials' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ message: 'Invalid credentials' });
    if (user.emailVerified === false) return res.status(403).json({ message: 'Please verify your email before signing in.' });

    const token = jwt.sign({ id: user._id, tokenVersion: user.tokenVersion || 0 }, getJwtSecret(), { expiresIn: '14d' });
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(err.statusCode || 500).json({ message: err.statusCode ? err.message : 'Login failed' });
  }
};

exports.googleAuth = async (req, res) => {
  const { credential } = req.body;
  const client = new OAuth2Client(GOOGLE_CLIENT_ID);

  try {
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    const { email, name, email_verified } = payload;
    if (!email || !email_verified) return res.status(401).json({ message: 'Google email must be verified' });

    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({ name, email, password: Math.random().toString(36), role: 'user' });
    }
    if (!user.emailVerified) { user.emailVerified = true; await user.save(); }

    const token = jwt.sign({ id: user._id, tokenVersion: user.tokenVersion || 0 }, getJwtSecret(), { expiresIn: '14d' });
    res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (err) {
    console.error(err); // Add this for debugging
    res.status(401).json({ message: 'Google authentication failed', error: err.message });
  }
};

exports.forgotPassword = async (req, res) => {
  if (!emailConfigured()) return res.status(503).json({ message: 'Password recovery is temporarily unavailable.' });
  const message = 'If an account exists for this email, a reset link will be sent.';
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await User.findOne({ email });
    if (user) {
      const token = createToken();
      user.resetTokenHash = hashToken(token);
      user.resetExpires = new Date(Date.now() + 30 * 60 * 1000);
      await user.save();
      try { await sendAuthEmail(email, 'Reset your ECSTORE password', '/reset-password', token); }
      catch (error) { console.error('Password reset email failed:', error.message); }
    }
    return res.json({ message });
  } catch (error) { console.error('Password reset request failed:', error.message); return res.json({ message }); }
};

exports.resetPassword = async (req, res) => {
  try {
    const token = String(req.body.token || '');
    const password = String(req.body.password || '');
    if (!/^[a-f0-9]{64}$/.test(token) || password.length < 8 || password.length > 72) return res.status(400).json({ message: 'Enter a valid link and a password of 8–72 characters.' });
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.findOneAndUpdate({ resetTokenHash: hashToken(token), resetExpires: { $gt: new Date() } },
      { $set: { password: hashedPassword }, $unset: { resetTokenHash: 1, resetExpires: 1 }, $inc: { tokenVersion: 1 } }, { new: true });
    if (!user) return res.status(400).json({ message: 'The reset link is invalid or expired.' });
    return res.json({ message: 'Password updated. Please sign in.' });
  } catch (error) { return res.status(500).json({ message: 'Unable to reset password.' }); }
};

exports.verifyEmail = async (req, res) => {
  try {
    const token = String(req.body.token || '');
    if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ message: 'Invalid verification link.' });
    const user = await User.findOneAndUpdate({ verificationTokenHash: hashToken(token), verificationExpires: { $gt: new Date() }, emailVerified: false },
      { $set: { emailVerified: true }, $unset: { verificationTokenHash: 1, verificationExpires: 1 } }, { new: true });
    if (!user) return res.status(400).json({ message: 'The verification link is invalid or expired.' });
    return res.json({ message: 'Email verified. You can sign in now.' });
  } catch (error) { return res.status(500).json({ message: 'Unable to verify email.' }); }
};

exports.resendVerification = async (req, res) => {
  if (!emailConfigured()) return res.status(503).json({ message: 'Email verification is temporarily unavailable.' });
  const message = 'If the account needs verification, a new link will be sent.';
  try {
    const user = await User.findOne({ email: String(req.body.email || '').trim().toLowerCase(), emailVerified: false });
    if (user) {
      const token = createToken();
      user.verificationTokenHash = hashToken(token);
      user.verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await user.save();
      try { await sendAuthEmail(user.email, 'Verify your ECSTORE email', '/verify-email', token); }
      catch (error) { console.error('Verification email failed:', error.message); }
    }
    return res.json({ message });
  } catch (error) { console.error('Verification request failed:', error.message); return res.json({ message }); }
};

exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select('-password');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ user });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch profile', error: err.message });
  }
};

exports.updateMe = async (req, res) => {
  try {
    const { name, mobile } = req.body;

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (typeof name === 'string' && name.trim()) {
      user.name = name.trim();
    }

    if (typeof mobile === 'string') {
      user.mobile = mobile.trim();
    }

    await user.save();

    res.json({
      message: 'Profile updated successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        mobile: user.mobile,
        addresses: user.addresses,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update profile', error: err.message });
  }
};

exports.addAddress = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const address = normalizeAddress(req.body);
    const validationError = validateAddress(address);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    const shouldBeDefault = address.isDefault || user.addresses.length === 0;
    if (shouldBeDefault) {
      user.addresses.forEach((existingAddress) => {
        existingAddress.isDefault = false;
      });
    }

    user.addresses.push({
      ...address,
      isDefault: shouldBeDefault,
    });

    ensureOneDefaultAddress(user);
    await user.save();

    res.status(201).json({
      message: 'Address added successfully',
      addresses: user.addresses,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to add address', error: err.message });
  }
};

exports.updateAddress = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const address = user.addresses.id(req.params.addressId);
    if (!address) {
      return res.status(404).json({ message: 'Address not found' });
    }

    const nextAddress = normalizeAddress({ ...address.toObject(), ...req.body });
    const validationError = validateAddress(nextAddress);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    if (nextAddress.isDefault) {
      user.addresses.forEach((existingAddress) => {
        existingAddress.isDefault = false;
      });
    }

    address.set(nextAddress);
    ensureOneDefaultAddress(user);
    await user.save();

    res.json({
      message: 'Address updated successfully',
      addresses: user.addresses,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update address', error: err.message });
  }
};

exports.setDefaultAddress = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const address = user.addresses.id(req.params.addressId);
    if (!address) {
      return res.status(404).json({ message: 'Address not found' });
    }

    user.addresses.forEach((existingAddress) => {
      existingAddress.isDefault = String(existingAddress._id) === String(address._id);
    });

    await user.save();

    res.json({
      message: 'Default address updated successfully',
      addresses: user.addresses,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to set default address', error: err.message });
  }
};

exports.deleteAddress = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const address = user.addresses.id(req.params.addressId);
    if (!address) {
      return res.status(404).json({ message: 'Address not found' });
    }

    const wasDefault = address.isDefault;
    address.deleteOne();

    if (wasDefault) {
      ensureOneDefaultAddress(user);
    }

    await user.save();

    res.json({
      message: 'Address deleted successfully',
      addresses: user.addresses,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete address', error: err.message });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.password) {
      if (!currentPassword) {
        return res.status(400).json({ message: 'Current password is required' });
      }

      const isMatch = await bcrypt.compare(currentPassword, user.password);
      if (!isMatch) {
        return res.status(400).json({ message: 'Current password is incorrect' });
      }
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update password', error: err.message });
  }
};

exports.deleteMe = async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ message: 'Account deleted successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete account', error: err.message });
  }
};

exports.getWishlist = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select('wishlist');
    if (!user) return res.status(404).json({ message: 'User not found' });

    res.json({ wishlist: user.wishlist.map((productId) => String(productId)) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load wishlist', error: err.message });
  }
};

exports.addWishlistItem = async (req, res) => {
  try {
    const { productId } = req.params;
    const productExists = await Product.exists({ _id: productId });
    if (!productExists) return res.status(404).json({ message: 'Product not found' });

    const user = await User.findByIdAndUpdate(
      req.userId,
      { $addToSet: { wishlist: productId } },
      { new: true }
    ).select('wishlist');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const wishlistCount = await User.countDocuments({ wishlist: productId });
    res.json({
      message: 'Added to wishlist',
      isWishlisted: true,
      wishlist: user.wishlist.map((id) => String(id)),
      wishlistCount,
    });
  } catch (err) {
    res.status(400).json({ message: 'Failed to add to wishlist', error: err.message });
  }
};

exports.removeWishlistItem = async (req, res) => {
  try {
    const { productId } = req.params;
    const user = await User.findByIdAndUpdate(
      req.userId,
      { $pull: { wishlist: productId } },
      { new: true }
    ).select('wishlist');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const wishlistCount = await User.countDocuments({ wishlist: productId });
    res.json({
      message: 'Removed from wishlist',
      isWishlisted: false,
      wishlist: user.wishlist.map((id) => String(id)),
      wishlistCount,
    });
  } catch (err) {
    res.status(400).json({ message: 'Failed to remove from wishlist', error: err.message });
  }
};
