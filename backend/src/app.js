require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const crypto = require('crypto');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;

const {
  User, ServiceProvider, Shop, ServiceArea, Service, Booking,
  MembershipPlan, CustomerMembership, Review, Media, Notification,
  AuditLog, Payment
} = require('./models');
const { authenticate, authorize, validate } = require('./middleware');
const { createOtpRequest, storeOtp, verifyOtp } = require('./authStore');
const membershipRoutes = require('./membershipRoutes');
const { createSessionToken } = require('./authTokens');
const { createFrontendOriginPolicy } = require('./frontendOrigins');
const { verifyGoogleIdToken } = require('./googleAuth');
const {
  isMsg91Configured,
  sendMsg91Otp,
  verifyMsg91WidgetAccessToken
} = require('./msg91Otp');

const app = express();
app.use(helmet());
const frontendOriginPolicy = createFrontendOriginPolicy();
app.use(cors({
  origin: (origin, callback) => callback(null, frontendOriginPolicy.isAllowed(origin)),
  credentials: true
}));
app.use(express.json({
  limit: '1mb',
  verify: (req, _res, buffer) => {
    if (req.originalUrl === '/api/memberships/cashfree/webhook') req.rawBody = buffer;
  }
}));
app.use(cookieParser());
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false });
app.use('/api', apiLimiter);

if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
  });
}

const setSession = (res, user) => {
  const token = createSessionToken(user);
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
  return token;
};

const pagination = (req) => ({
  page: Math.max(parseInt(req.query.page || '1', 10), 1),
  limit: Math.min(Math.max(parseInt(req.query.limit || '20', 10), 1), 100)
const createPhoneSession = async (res, phone, name) => {
  let user = await User.findOne({ phone });
  if (!user) {
    user = await User.create({ name: name || `Customer ${phone.slice(-4)}`, phone });
  }
  if (user.status === 'SUSPENDED') {
    const error = new Error('This account is suspended');
    error.code = 'ACCOUNT_SUSPENDED';
    error.status = 403;
    throw error;
  }
  const token = setSession(res, user);
  return { token, user: { id: user._id, name: user.name, phone: user.phone, role: user.role } };
};

});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/memberships', membershipRoutes);

app.post('/api/auth/send-otp', rateLimit({ windowMs: 60 * 1000, limit: 5 }), validate(z.object({
  phone: z.string().regex(/^[6-9]\d{9}$/)
})), async (req, res, next) => {
  if (!isMsg91Configured()) {
    return res.status(503).json({ message: 'SMS provider is not configured', configured: false });
  }
  const request = createOtpRequest(req.body.phone);
  if (!request.ok) return res.status(429).json({ message: 'OTP resend cooldown', retryAfter: request.retryAfter });

  const code = crypto.randomInt(100000, 1000000).toString();
  storeOtp(req.body.phone, code);
  try {
    await sendMsg91Otp(req.body.phone, code);
    res.json({ message: 'OTP sent', configured: true, expiresInSeconds: 300 });
  } catch (error) {
    if (error.code === 'MSG91_NOT_CONFIGURED') {
      return res.status(503).json({ message: 'SMS provider is not configured', configured: false });
    }
    if (['MSG91_UNAVAILABLE', 'MSG91_INVALID_RESPONSE', 'MSG91_REJECTED'].includes(error.code)) {
      return res.status(502).json({ message: 'MSG91 could not send the OTP', configured: true });
    }
    next(error);
  }
});

app.post('/api/auth/verify-otp', validate(z.object({
  phone: z.string().regex(/^[6-9]\d{9}$/),
  otp: z.string().regex(/^\d{6}$/),
  name: z.string().trim().min(2).optional()
})), async (req, res, next) => {
  try {
    if (!verifyOtp(req.body.phone, req.body.otp)) return res.status(401).json({ message: 'Invalid or expired OTP' });
    res.json(await createPhoneSession(res, req.body.phone, req.body.name));
  } catch (error) { next(error); }
});

app.post('/api/auth/verify-widget-token', rateLimit({ windowMs: 60 * 1000, limit: 10 }), validate(z.object({
  accessToken: z.string().trim().min(1).max(8192)
})), async (req, res, next) => {
  try {
    let verifiedIdentifier;
    try {
      verifiedIdentifier = await verifyMsg91WidgetAccessToken(req.body.accessToken);
    } catch (error) {
      if (error.code === 'MSG91_NOT_CONFIGURED') {
        return res.status(503).json({ message: 'MSG91 widget verification is not configured' });
      }
      if (error.code === 'MSG91_TOKEN_REJECTED') {
        return res.status(401).json({ message: 'Invalid or already used OTP verification token' });
      }
      if (['MSG91_UNAVAILABLE', 'MSG91_INVALID_RESPONSE'].includes(error.code)) {
        return res.status(502).json({ message: 'MSG91 could not verify the OTP session' });
      }
      throw error;
    }

    const digits = verifiedIdentifier.replace(/\D/g, '');
    const phone = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(401).json({ message: 'MSG91 verified an unsupported phone number' });
    }

    res.json(await createPhoneSession(res, phone));
  } catch (error) { next(error); }
});

app.post('/api/auth/google', rateLimit({ windowMs: 60 * 1000, limit: 10 }), validate(z.object({
  credential: z.string().trim().min(1).max(8192)
})), async (req, res, next) => {
  if (!process.env.GOOGLE_CLIENT_ID?.trim()) {
    return res.status(503).json({ message: 'Google sign-in is not configured', configured: false });
  }

  try {
    let identity;
    try {
      identity = await verifyGoogleIdToken(req.body.credential);
    } catch (error) {
      if (error.code === 'INVALID_GOOGLE_CREDENTIAL') {
        return res.status(401).json({ message: 'Google sign-in could not verify this account' });
      }
      return next(error);
    }

    let user = await User.findOne({ googleId: identity.googleId });
    if (!user) {
      user = await User.findOne({ email: identity.email });
      if (!user) {
        return res.status(404).json({
          message: 'No existing account matches this Google email. Sign in with mobile OTP or contact the administrator to link your email.'
        });
      }
      if (user.googleId && user.googleId !== identity.googleId) {
        return res.status(409).json({ message: 'This account is linked to a different Google account' });
      }
      if (user.status === 'SUSPENDED') {
        return res.status(403).json({ message: 'This account is suspended' });
      }
      if (!user.googleId) {
        user.googleId = identity.googleId;
        try {
          await user.save();
        } catch (error) {
          if (error.code === 11000) {
            return res.status(409).json({ message: 'This Google account is already linked to another account' });
          }
          throw error;
        }
      }
    }

    if (user.status === 'SUSPENDED') return res.status(403).json({ message: 'This account is suspended' });

    const token = setSession(res, user);
    res.json({ token, user: { id: user._id, name: user.name, phone: user.phone, email: user.email, role: user.role } });
  } catch (error) { next(error); }
});
app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out' });
});
app.get('/api/auth/me', authenticate, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.sub);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ id: user._id, name: user.name, phone: user.phone, email: user.email, role: user.role });
  } catch (error) { next(error); }
});

app.get('/api/services', async (req, res, next) => {
  try {
    const { page, limit } = pagination(req);
    const filter = { status: 'ACTIVE' };
    if (req.query.category) filter.category = req.query.category;
    if (req.query.search) filter.$text = { $search: req.query.search };
    if (req.query.minPrice || req.query.maxPrice) filter.originalPrice = {
      ...(req.query.minPrice && { $gte: Number(req.query.minPrice) }),
      ...(req.query.maxPrice && { $lte: Number(req.query.maxPrice) })
    };
    const [items, total] = await Promise.all([
      Service.find(filter).populate('provider shop').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Service.countDocuments(filter)
    ]);
    res.json({ items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});

const adminOrProvider = ['SUPER_ADMIN', 'ADMIN', 'SERVICE_PROVIDER'];
app.post('/api/services', authenticate, authorize(...adminOrProvider), validate(z.object({
  name: z.string().trim().min(2),
  category: z.string().trim().min(2),
  description: z.string().optional(),
  originalPrice: z.number().nonnegative(),
  discountPrice: z.number().nonnegative().optional(),
  duration: z.number().int().positive(),
  images: z.array(z.string()).optional(),
  videos: z.array(z.string()).optional(),
  provider: z.string().optional(),
  shop: z.string().optional()
})), async (req, res, next) => {
  try { res.status(201).json(await Service.create(req.body)); } catch (error) { next(error); }
});
app.put('/api/services/:id', authenticate, authorize(...adminOrProvider), async (req, res, next) => {
  try {
    const item = await Service.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Service not found' });
    res.json(item);
  } catch (error) { next(error); }
});
app.delete('/api/services/:id', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const item = await Service.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: 'Service not found' });
    res.status(204).send();
  } catch (error) { next(error); }
});

app.get('/api/providers', async (req, res, next) => {
  try {
    const { page, limit } = pagination(req);
    const filter = { verificationStatus: 'APPROVED' };
    if (req.query.city) filter.city = new RegExp(req.query.city, 'i');
    const [items, total] = await Promise.all([
      ServiceProvider.find(filter).select('-documents').populate('serviceAreas').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      ServiceProvider.countDocuments(filter)
    ]);
    res.json({ items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});
app.post('/api/providers/register', validate(z.object({
  fullName: z.string().min(2), businessName: z.string().min(2),
  phone: z.string().regex(/^[6-9]\d{9}$/), whatsappNumber: z.string().regex(/^[6-9]\d{9}$/),
  email: z.string().email().optional(), address: z.string().min(5), city: z.string().min(2),
  district: z.string().optional(), state: z.string().optional(), pinCode: z.string().optional(),
  categories: z.array(z.string()).optional(), experience: z.number().nonnegative().optional(),
  description: z.string().optional()
})), async (req, res, next) => {
  try {
    let user = await User.findOne({ phone: req.body.phone });
    if (!user) user = await User.create({ name: req.body.fullName, phone: req.body.phone, role: 'SERVICE_PROVIDER' });
    if (await ServiceProvider.findOne({ user: user._id })) return res.status(409).json({ message: 'Provider registration already exists' });
    const provider = await ServiceProvider.create({ ...req.body, user: user._id });
    res.status(201).json({ id: provider._id, verificationStatus: provider.verificationStatus });
  } catch (error) { next(error); }
});
app.get('/api/providers/:id', async (req, res, next) => {
  try {
    const provider = await ServiceProvider.findById(req.params.id).select('-documents').populate('serviceAreas');
    if (!provider) return res.status(404).json({ message: 'Provider not found' });
    res.json(provider);
  } catch (error) { next(error); }
});
app.patch('/api/providers/:id/status', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), async (req, res, next) => {
  try {
    const status = z.enum(['PENDING','APPROVED','REJECTED','SUSPENDED']).parse(req.body.verificationStatus);
    const provider = await ServiceProvider.findByIdAndUpdate(req.params.id, { verificationStatus: status }, { new: true, runValidators: true });
    if (!provider) return res.status(404).json({ message: 'Provider not found' });
    await AuditLog.create({ actor: req.user.sub, action: 'PROVIDER_STATUS_CHANGED', entityType: 'ServiceProvider', entityId: provider._id, metadata: { status } });
    res.json(provider);
  } catch (error) { next(error); }
});

app.get('/api/shops', async (req, res, next) => {
  try {
    const { page, limit } = pagination(req);
    const filter = { status: 'APPROVED' };
    if (req.query.city) filter.city = new RegExp(req.query.city, 'i');
    const [items, total] = await Promise.all([Shop.find(filter).populate('owner services').skip((page - 1) * limit).limit(limit), Shop.countDocuments(filter)]);
    res.json({ items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});
app.post('/api/shops', authenticate, authorize('SUPER_ADMIN','ADMIN','SERVICE_PROVIDER'), async (req, res, next) => {
  try { res.status(201).json(await Shop.create(req.body)); } catch (error) { next(error); }
});
app.put('/api/shops/:id', authenticate, authorize('SUPER_ADMIN','ADMIN','SERVICE_PROVIDER'), async (req, res, next) => {
  try {
    const item = await Shop.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Shop not found' });
    res.json(item);
  } catch (error) { next(error); }
});

app.post('/api/bookings', authenticate, validate(z.object({
  customerName: z.string().min(2), phone: z.string().regex(/^[6-9]\d{9}$/),
  service: z.string(), provider: z.string(), shop: z.string().optional(),
  date: z.string(), time: z.string(), address: z.string().optional(), instructions: z.string().optional()
})), async (req, res, next) => {
  try {
    const service = await Service.findById(req.body.service);
    if (!service || service.status !== 'ACTIVE') return res.status(400).json({ message: 'Service unavailable' });
    const date = new Date(req.body.date);
    if (Number.isNaN(date.getTime()) || date < new Date(new Date().setHours(0,0,0,0))) return res.status(400).json({ message: 'Invalid booking date' });
    const conflict = await Booking.findOne({ provider: req.body.provider, date, time: req.body.time, status: { $nin: ['CANCELLED','REJECTED'] } });
    if (conflict) return res.status(409).json({ message: 'Selected provider schedule is already booked' });
    const price = service.discountPrice ?? service.originalPrice;
    const booking = await Booking.create({ ...req.body, customer: req.user.sub, date, price, finalAmount: price, history: [{ status: 'PENDING', changedBy: req.user.sub }] });
    res.status(201).json(booking);
  } catch (error) { next(error); }
});
app.get('/api/bookings', authenticate, async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role === 'CUSTOMER') filter.customer = req.user.sub;
    if (req.user.role === 'SERVICE_PROVIDER') {
      const provider = await ServiceProvider.findOne({ user: req.user.sub });
      if (provider) filter.provider = provider._id;
    }
    const { page, limit } = pagination(req);
    const [items, total] = await Promise.all([
      Booking.find(filter).populate('service provider shop').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Booking.countDocuments(filter)
    ]);
    res.json({ items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error) { next(error); }
});
app.get('/api/bookings/:id', authenticate, async (req, res, next) => {
  try {
    const item = await Booking.findById(req.params.id).populate('service provider shop customer');
    if (!item) return res.status(404).json({ message: 'Booking not found' });
    res.json(item);
  } catch (error) { next(error); }
});
app.patch('/api/bookings/:id/status', authenticate, async (req, res, next) => {
  try {
    const status = z.enum(['PENDING','CONFIRMED','ACCEPTED','IN_PROGRESS','COMPLETED','CANCELLED','REJECTED']).parse(req.body.status);
    const item = await Booking.findByIdAndUpdate(req.params.id, { $set: { status }, $push: { history: { status, changedBy: req.user.sub, note: req.body.note } } }, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Booking not found' });
    res.json(item);
  } catch (error) { next(error); }
});

app.get('/api/memberships', async (_req, res, next) => {
  try { res.json(await MembershipPlan.find({ status: 'ACTIVE' }).sort({ price: 1 })); } catch (error) { next(error); }
});
app.post('/api/memberships', authenticate, authorize('SUPER_ADMIN','ADMIN'), validate(z.object({
  name: z.string().min(2), price: z.number().nonnegative(), validityDays: z.number().int().positive(),
  eligibleDiscountPercent: z.number().min(0).max(100), maxPreBookingDiscount: z.number().nonnegative().nullable().optional(),
  maxBookingDiscount: z.number().nonnegative().optional(), description: z.string().optional(), benefits: z.array(z.string()).optional()
})), async (req, res, next) => {
  try { res.status(201).json(await MembershipPlan.create(req.body)); } catch (error) { next(error); }
});
app.put('/api/memberships/:id', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (req, res, next) => {
  try {
    const item = await MembershipPlan.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Membership plan not found' });
    res.json(item);
  } catch (error) { next(error); }
});
app.delete('/api/memberships/:id', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (req, res, next) => {
  try {
    const item = await MembershipPlan.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: 'Membership plan not found' });
    res.status(204).send();
  } catch (error) { next(error); }
});

app.get('/api/reviews', async (req, res, next) => {
  try {
    const filter = { status: 'APPROVED' };
    if (req.query.provider) filter.provider = req.query.provider;
    res.json(await Review.find(filter).populate('customer service provider').sort({ createdAt: -1 }).limit(100));
  } catch (error) { next(error); }
});
app.post('/api/reviews', authenticate, validate(z.object({
  booking: z.string(), rating: z.number().int().min(1).max(5), review: z.string().optional(),
  images: z.array(z.string()).optional(), video: z.string().optional()
})), async (req, res, next) => {
  try {
    const booking = await Booking.findOne({ _id: req.body.booking, customer: req.user.sub, status: 'COMPLETED' });
    if (!booking) return res.status(403).json({ message: 'Only completed eligible bookings can be reviewed' });
    const item = await Review.create({
      ...req.body, customer: req.user.sub, provider: booking.provider, shop: booking.shop, service: booking.service
    });
    res.status(201).json(item);
  } catch (error) { next(error); }
});
app.patch('/api/reviews/:id/status', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (req, res, next) => {
  try {
    const status = z.enum(['PENDING','APPROVED','REJECTED']).parse(req.body.status);
    const item = await Review.findByIdAndUpdate(req.params.id, { status }, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ message: 'Review not found' });
    res.json(item);
  } catch (error) { next(error); }
});

const upload = multer({ limits: { fileSize: 50 * 1024 * 1024 }, storage: multer.memoryStorage() });
app.post('/api/media/upload', authenticate, authorize('SUPER_ADMIN','ADMIN','SERVICE_PROVIDER'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'File is required' });
    if (!process.env.CLOUDINARY_CLOUD_NAME) return res.status(503).json({ message: 'Cloudinary is not configured' });
    const isImage = req.file.mimetype.startsWith('image/');
    if (!isImage && !req.file.mimetype.startsWith('video/')) return res.status(400).json({ message: 'Only image or video files are allowed' });
    const resourceType = isImage ? 'image' : 'video';
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ resource_type: resourceType, folder: 'kjr-salon' }, (error, uploaded) => error ? reject(error) : resolve(uploaded));
      stream.end(req.file.buffer);
    });
    const media = await Media.create({ title: req.body.title || req.file.originalname, description: req.body.description, category: req.body.category, type: isImage ? 'IMAGE' : 'VIDEO', url: result.secure_url, publicId: result.public_id });
    res.status(201).json(media);
  } catch (error) { next(error); }
});
app.get('/api/media', async (req, res, next) => {
  try {
    const filter = req.query.all === 'true' && req.user?.role === 'ADMIN' ? {} : { status: 'PUBLISHED' };
    res.json(await Media.find(filter).sort({ createdAt: -1 }).limit(100));
  } catch (error) { next(error); }
});

app.get('/api/admin/dashboard', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (_req, res, next) => {
  try {
    const [customers, providers, shops, services, bookings, pending, completed, cancelled, revenue, memberships] = await Promise.all([
      User.countDocuments({ role: 'CUSTOMER' }), ServiceProvider.countDocuments(),
      Shop.countDocuments(), Service.countDocuments(), Booking.countDocuments(),
      Booking.countDocuments({ status: 'PENDING' }), Booking.countDocuments({ status: 'COMPLETED' }),
      Booking.countDocuments({ status: 'CANCELLED' }),
      Booking.aggregate([{ $match: { status: 'COMPLETED' } }, { $group: { _id: null, total: { $sum: '$finalAmount' } } }]),
      CustomerMembership.countDocuments()
    ]);
    res.json({
      totalCustomers: customers, totalProviders: providers, totalShops: shops, totalServices: services,
      totalBookings: bookings, pendingBookings: pending, completedBookings: completed, cancelledBookings: cancelled,
      totalRevenue: revenue[0]?.total || 0, membershipRegistrations: memberships
    });
  } catch (error) { next(error); }
});
app.get('/api/admin/analytics', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (_req, res, next) => {
  try {
    const monthlyRegistrations = await User.aggregate([
      { $match: { createdAt: { $exists: true } } },
      { $group: { _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } }, customers: { $sum: 1 } } },
      { $sort: { '_id.year': 1, '_id.month': 1 } }, { $limit: 12 }
    ]);
    res.json({ monthlyRegistrations });
  } catch (error) { next(error); }
});

app.use('/api', (_req, res) => res.status(404).json({ message: 'API route not found' }));
app.use((error, _req, res, _next) => {
  if (error?.code === 11000) return res.status(409).json({ message: 'Duplicate value', field: Object.keys(error.keyPattern || {})[0] });
  if (error?.name === 'ValidationError') return res.status(400).json({ message: error.message });
  console.error(error);
  res.status(error.status || 500).json({ message: error.message || 'Internal server error' });
});

module.exports = app;
