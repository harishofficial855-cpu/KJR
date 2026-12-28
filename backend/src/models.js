const mongoose = require('mongoose');
const { Schema, model, models } = mongoose;

const timestamps = { timestamps: true };

const userSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, lowercase: true, sparse: true, unique: true, trim: true },
  phone: { type: String, required: true, unique: true, trim: true },
  passwordHash: { type: String, select: false },
  googleId: { type: String, sparse: true, unique: true },
  role: { type: String, enum: ['SUPER_ADMIN', 'ADMIN', 'SERVICE_PROVIDER', 'CUSTOMER'], default: 'CUSTOMER' },
  status: { type: String, enum: ['ACTIVE', 'SUSPENDED'], default: 'ACTIVE' },
  profilePhoto: String
}, timestamps);
userSchema.index({ role: 1, status: 1 });

const providerSchema = new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  fullName: { type: String, required: true },
  businessName: { type: String, required: true },
  phone: { type: String, required: true },
  whatsappNumber: { type: String, required: true },
  email: String,
  address: { type: String, required: true },
  city: { type: String, required: true },
  district: String,
  state: String,
  pinCode: String,
  serviceAreas: [{ type: Schema.Types.ObjectId, ref: 'ServiceArea' }],
  categories: [String],
  experience: Number,
  profilePhoto: String,
  shopPhotos: [String],
  serviceImages: [String],
  serviceVideos: [String],
  priceList: [{ name: String, price: Number }],
  description: String,
  documents: {
    aadhaarUrl: { type: String, select: false },
    panUrl: { type: String, select: false },
    aadhaarLast4: String,
    panLast4: String
  },
  verificationStatus: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'], default: 'PENDING' }
}, timestamps);
providerSchema.index({ city: 1, verificationStatus: 1 });
providerSchema.index({ businessName: 'text', description: 'text' });

const shopSchema = new Schema({
  name: { type: String, required: true, trim: true },
  owner: { type: Schema.Types.ObjectId, ref: 'ServiceProvider', required: true },
  contactNumber: { type: String, required: true },
  whatsappNumber: String,
  email: String,
  address: { type: String, required: true },
  city: { type: String, required: true },
  serviceArea: { type: Schema.Types.ObjectId, ref: 'ServiceArea' },
  openingTime: String,
  closingTime: String,
  weeklyHolidays: [String],
  images: [String],
  videos: [String],
  services: [{ type: Schema.Types.ObjectId, ref: 'Service' }],
  priceList: [{ name: String, price: Number }],
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'], default: 'PENDING' }
}, timestamps);
shopSchema.index({ city: 1, status: 1 });

const areaSchema = new Schema({
  name: { type: String, required: true, trim: true },
  city: { type: String, required: true },
  district: String,
  state: String,
  pinCode: String,
  available: { type: Boolean, default: true },
  providers: [{ type: Schema.Types.ObjectId, ref: 'ServiceProvider' }],
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' }
}, timestamps);
areaSchema.index({ city: 1, status: 1 });

const serviceSchema = new Schema({
  name: { type: String, required: true, trim: true },
  category: { type: String, required: true },
  description: String,
  originalPrice: { type: Number, required: true, min: 0 },
  discountPrice: { type: Number, min: 0 },
  duration: { type: Number, required: true, min: 1 },
  images: [String],
  videos: [String],
  provider: { type: Schema.Types.ObjectId, ref: 'ServiceProvider' },
  shop: { type: Schema.Types.ObjectId, ref: 'Shop' },
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' }
}, timestamps);
serviceSchema.index({ category: 1, status: 1, originalPrice: 1 });
serviceSchema.index({ name: 'text', description: 'text' });

const bookingSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  customerName: { type: String, required: true },
  phone: { type: String, required: true },
  service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
  provider: { type: Schema.Types.ObjectId, ref: 'ServiceProvider', required: true },
  shop: { type: Schema.Types.ObjectId, ref: 'Shop' },
  date: { type: Date, required: true },
  time: { type: String, required: true },
  address: String,
  instructions: String,
  price: { type: Number, required: true },
  membershipDiscount: { type: Number, default: 0 },
  finalAmount: { type: Number, required: true },
  status: { type: String, enum: ['PENDING','CONFIRMED','ACCEPTED','IN_PROGRESS','COMPLETED','CANCELLED','REJECTED'], default: 'PENDING' },
  history: [{ status: String, changedBy: Schema.Types.ObjectId, changedAt: { type: Date, default: Date.now }, note: String }]
}, timestamps);
bookingSchema.index({ provider: 1, date: 1, time: 1, status: 1 });

const membershipPlanSchema = new Schema({
  name: { type: String, required: true, unique: true },
  price: { type: Number, required: true, min: 0 },
  validityDays: { type: Number, required: true, min: 1 },
  eligibleDiscountPercent: { type: Number, required: true, min: 0, max: 100 },
  maxPreBookingDiscount: { type: Number, default: null },
  maxBookingDiscount: { type: Number, default: 0 },
  description: String,
  benefits: [String],
  status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' }
}, timestamps);

const customerMembershipSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  plan: { type: Schema.Types.ObjectId, ref: 'MembershipPlan', required: true },
  purchasePrice: Number,
  planName: String,
  validityDays: Number,
  eligibleDiscountPercent: Number,
  maxBookingDiscount: Number,
  startsAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  status: { type: String, enum: ['ACTIVE','EXPIRED','CANCELLED','PENDING'], default: 'PENDING' },
  transaction: { type: Schema.Types.ObjectId, ref: 'MembershipTransaction' }
}, timestamps);
customerMembershipSchema.index({ customer: 1, status: 1, expiresAt: 1 });

const membershipTransactionSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  customerName: { type: String, required: true },
  mobileNumber: { type: String, required: true },
  emailAddress: String,
  plan: { type: Schema.Types.ObjectId, ref: 'MembershipPlan', required: true },
  planName: { type: String, required: true },
  planPrice: { type: Number, required: true },
  validityDays: { type: Number, required: true },
  eligibleDiscountPercent: { type: Number, required: true },
  maxBookingDiscount: { type: Number, default: 0 },
  cashfreeOrderId: { type: String, required: true, unique: true, index: true },
  cashfreePaymentId: { type: String, sparse: true, unique: true },
  paymentStatus: { type: String, enum: ['PENDING','PROCESSING','SUCCESS','FAILED'], default: 'PENDING', index: true },
  transactionType: { type: String, enum: ['PURCHASE','RENEWAL'], required: true },
  previousMembership: { type: Schema.Types.ObjectId, ref: 'CustomerMembership' },
  membership: { type: Schema.Types.ObjectId, ref: 'CustomerMembership' },
  ownerSettlementAmount: { type: Number, default: 0 },
  providerSettlementAmount: { type: Number, default: 0 },
  webhookPayload: Schema.Types.Mixed,
  paidAt: Date
}, timestamps);
membershipTransactionSchema.index({ customer: 1, createdAt: -1 });
membershipTransactionSchema.index({ paymentStatus: 1, createdAt: -1 });

const membershipRenewalSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  previousMembership: { type: Schema.Types.ObjectId, ref: 'CustomerMembership' },
  newMembership: { type: Schema.Types.ObjectId, ref: 'CustomerMembership', required: true },
  plan: { type: Schema.Types.ObjectId, ref: 'MembershipPlan', required: true },
  transaction: { type: Schema.Types.ObjectId, ref: 'MembershipTransaction', required: true },
  previousExpiryDate: Date,
  newStartDate: { type: Date, required: true },
  newExpiryDate: { type: Date, required: true }
}, timestamps);
membershipRenewalSchema.index({ customer: 1, createdAt: -1 });

const adminNotificationSchema = new Schema({
  type: { type: String, required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  customer: { type: Schema.Types.ObjectId, ref: 'User' },
  transaction: { type: Schema.Types.ObjectId, ref: 'MembershipTransaction' },
  metadata: Schema.Types.Mixed,
  read: { type: Boolean, default: false },
  readAt: Date,
  readBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, timestamps);
adminNotificationSchema.index({ read: 1, createdAt: -1 });

const reviewSchema = new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  provider: { type: Schema.Types.ObjectId, ref: 'ServiceProvider' },
  shop: { type: Schema.Types.ObjectId, ref: 'Shop' },
  service: { type: Schema.Types.ObjectId, ref: 'Service' },
  booking: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  review: String,
  images: [String],
  video: String,
  status: { type: String, enum: ['PENDING','APPROVED','REJECTED'], default: 'PENDING' },
  reports: [{ customer: Schema.Types.ObjectId, reason: String, createdAt: { type: Date, default: Date.now } }]
}, timestamps);

const mediaSchema = new Schema({
  title: { type: String, required: true },
  description: String,
  category: String,
  type: { type: String, enum: ['IMAGE','VIDEO'], required: true },
  url: { type: String, required: true },
  publicId: String,
  status: { type: String, enum: ['PUBLISHED','UNPUBLISHED'], default: 'UNPUBLISHED' }
}, timestamps);

const notificationSchema = new Schema({
  recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  type: String,
  title: { type: String, required: true },
  message: { type: String, required: true },
  deliveryStatus: { type: String, enum: ['QUEUED','DELIVERED','FAILED','NOT_CONFIGURED'], default: 'QUEUED' },
  read: { type: Boolean, default: false }
}, timestamps);

const auditSchema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  entityType: String,
  entityId: Schema.Types.ObjectId,
  metadata: Schema.Types.Mixed,
  ip: String
}, timestamps);

const Payment = model('Payment', new Schema({
  customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['MEMBERSHIP','BOOKING'], required: true },
  referenceId: Schema.Types.ObjectId,
  amount: { type: Number, required: true },
  provider: String,
  providerPaymentId: String,
  status: { type: String, enum: ['CREATED','PAID','FAILED','REFUNDED'], default: 'CREATED' }
}, timestamps));

module.exports = {
  User: models.User || model('User', userSchema),
  ServiceProvider: models.ServiceProvider || model('ServiceProvider', providerSchema),
  Shop: models.Shop || model('Shop', shopSchema),
  ServiceArea: models.ServiceArea || model('ServiceArea', areaSchema),
  Service: models.Service || model('Service', serviceSchema),
  Booking: models.Booking || model('Booking', bookingSchema),
  MembershipPlan: models.MembershipPlan || model('MembershipPlan', membershipPlanSchema),
  CustomerMembership: models.CustomerMembership || model('CustomerMembership', customerMembershipSchema),
  MembershipTransaction: models.MembershipTransaction || model('MembershipTransaction', membershipTransactionSchema),
  MembershipRenewalHistory: models.MembershipRenewalHistory || model('MembershipRenewalHistory', membershipRenewalSchema),
  AdminNotification: models.AdminNotification || model('AdminNotification', adminNotificationSchema),
  Review: models.Review || model('Review', reviewSchema),
  Media: models.Media || model('Media', mediaSchema),
  Notification: models.Notification || model('Notification', notificationSchema),
  AuditLog: models.AuditLog || model('AuditLog', auditSchema),
  Payment
};
