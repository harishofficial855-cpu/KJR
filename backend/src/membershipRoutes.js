const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const {
  User, MembershipPlan, CustomerMembership, MembershipTransaction,
  MembershipRenewalHistory, AdminNotification, Notification, AuditLog
} = require('./models');
const { authenticate, authorize, validate } = require('./middleware');
const cashfree = require('./cashfreeService');
const { sendEmail } = require('./emailService');

const router = express.Router();

const emit = (req, event, payload) => {
  req.app.get('io')?.emit(event, payload);
};

function addDays(date, days) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

async function expireMemberships(req) {
  const expired = await CustomerMembership.find({
    status: 'ACTIVE',
    expiresAt: { $lte: new Date() }
  }).populate('customer plan');

  for (const membership of expired) {
    membership.status = 'EXPIRED';
    await membership.save();
    await Notification.create({
      recipient: membership.customer._id,
      type: 'MEMBERSHIP_EXPIRED',
      title: 'Membership expired',
      message: `Your ${membership.planName || membership.plan?.name || 'membership'} membership has expired. Renew it to continue enjoying member benefits.`,
      deliveryStatus: 'QUEUED'
    });

    await sendEmail({
      to: membership.customer?.email,
      subject: 'Membership expired',
      text: `Your ${membership.planName || membership.plan?.name || 'membership'} membership has expired. Renew it to continue enjoying member benefits.`
    }).catch(() => null);
    emit(req, 'membership:expired', { customerId: membership.customer._id, membershipId: membership._id });
  }
  return expired.length;
}

async function createSuccessMembership(req, transaction, webhookPayload) {
  if (transaction.paymentStatus === 'SUCCESS') return transaction;

  const plan = await MembershipPlan.findById(transaction.plan);
  if (!plan || plan.status !== 'ACTIVE') throw new Error('Membership plan is unavailable');

  const locked = await MembershipTransaction.findOneAndUpdate(
    { _id: transaction._id, paymentStatus: 'PENDING' },
    {
      $set: {
        paymentStatus: 'PROCESSING',
        cashfreePaymentId: webhookPayload?.payment_id || webhookPayload?.cf_payment_id || transaction.cashfreePaymentId,
        paidAt: new Date(),
        webhookPayload: webhookPayload || transaction.webhookPayload,
        ownerSettlementAmount: transaction.planPrice
      }
    },
    { new: true }
  );
  if (!locked) return MembershipTransaction.findById(transaction._id);
  transaction = locked;

  const previous = await CustomerMembership.findOne({
    customer: transaction.customer,
    status: { $in: ['ACTIVE', 'EXPIRED'] }
  }).sort({ expiresAt: -1 });

  const isRenewal = Boolean(previous);
  const now = new Date();
  const startDate = now;
  const baseExpiry = isRenewal && previous.expiresAt > now ? previous.expiresAt : now;
  const expiryDate = addDays(baseExpiry, plan.validityDays);

  if (previous) {
    previous.status = 'CANCELLED';
    await previous.save();
  }

  const membership = await CustomerMembership.create({
    customer: transaction.customer,
    plan: plan._id,
    purchasePrice: plan.price,
    planName: plan.name,
    validityDays: plan.validityDays,
    eligibleDiscountPercent: plan.eligibleDiscountPercent,
    maxBookingDiscount: plan.maxBookingDiscount,
    startsAt: startDate,
    expiresAt: expiryDate,
    status: 'ACTIVE',
    transaction: transaction._id
  });

  transaction.membership = membership._id;
  transaction.previousMembership = previous?._id;
  transaction.paymentStatus = 'SUCCESS';
  await transaction.save();

  if (isRenewal) {
    await MembershipRenewalHistory.create({
      customer: transaction.customer,
      previousMembership: previous._id,
      newMembership: membership._id,
      plan: plan._id,
      transaction: transaction._id,
      previousExpiryDate: previous.expiresAt,
      newStartDate: startDate,
      newExpiryDate: expiryDate
    });
  }

  const customer = await User.findById(transaction.customer);
  const customerTitle = isRenewal ? 'Membership renewed' : 'Membership purchased';
  await Notification.create({
    recipient: transaction.customer,
    type: isRenewal ? 'MEMBERSHIP_RENEWED' : 'MEMBERSHIP_PURCHASED',
    title: customerTitle,
    message: `Payment successful. Your ${plan.name} membership is active until ${expiryDate.toLocaleDateString('en-IN')}.`,
    deliveryStatus: 'QUEUED'
  });

  await sendEmail({
    to: customer?.email,
    subject: `${customerTitle} - ${plan.name}`,
    text: `Payment successful. Your ${plan.name} membership is active until ${expiryDate.toLocaleDateString('en-IN')}.`
  }).catch(() => null);

  const adminNotification = await AdminNotification.create({
    type: 'MEMBERSHIP_PAYMENT_SUCCESS',
    title: isRenewal ? 'MEMBERSHIP RENEWED!' : 'NEW MEMBERSHIP PURCHASED!',
    message: `Customer Name: ${transaction.customerName}\nMembership: ${plan.name}\nAmount: ₹${plan.price}\nValidity: ${plan.validityDays} Days\nPayment Status: SUCCESS\nTransaction ID: ${transaction.cashfreePaymentId || transaction.cashfreeOrderId}\nPurchase Date: ${paidAtText(new Date())}`,
    customer: transaction.customer,
    transaction: transaction._id,
    metadata: {
      customerName: transaction.customerName,
      mobileNumber: transaction.mobileNumber,
      planName: plan.name,
      amount: plan.price,
      validityDays: plan.validityDays,
      paymentStatus: 'SUCCESS',
      cashfreeOrderId: transaction.cashfreeOrderId,
      cashfreePaymentId: transaction.cashfreePaymentId
    }
  });

  await sendEmail({
    to: process.env.ADMIN_NOTIFICATION_EMAIL,
    subject: isRenewal ? 'Membership renewed' : 'New membership purchased',
    text: adminNotification.message
  }).catch(() => null);

  emit(req, 'admin:notification', adminNotification);
  emit(req, 'membership:updated', { customerId: transaction.customer, membershipId: membership._id });
  return transaction;
}

function paidAtText(date) {
  return date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
}

router.get('/plans', async (req, res, next) => {
  try {
    res.json(await MembershipPlan.find({ status: 'ACTIVE' }).sort({ price: 1 }));
  } catch (error) { next(error); }
});

router.post('/purchase', authenticate, authorize('CUSTOMER','SERVICE_PROVIDER','ADMIN','SUPER_ADMIN'), validate(z.object({
  planId: z.string().min(1)
})), async (req, res, next) => {
  try {
    const plan = await MembershipPlan.findOne({ _id: req.body.planId, status: 'ACTIVE' });
    if (!plan) return res.status(404).json({ message: 'Membership plan not found or inactive' });

    const user = await User.findById(req.user.sub);
    if (!user) return res.status(404).json({ message: 'User not found' });

    await expireMemberships(req);
    const previous = await CustomerMembership.findOne({ customer: user._id, status: 'ACTIVE' }).sort({ expiresAt: -1 });
    const transactionType = previous ? 'RENEWAL' : 'PURCHASE';
    const orderId = `OCS-${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;

    const transaction = await MembershipTransaction.create({
      customer: user._id,
      customerName: user.name,
      mobileNumber: user.phone,
      emailAddress: user.email,
      plan: plan._id,
      planName: plan.name,
      planPrice: plan.price,
      validityDays: plan.validityDays,
      eligibleDiscountPercent: plan.eligibleDiscountPercent,
      maxBookingDiscount: plan.maxBookingDiscount,
      cashfreeOrderId: orderId,
      paymentStatus: 'PENDING',
      transactionType,
      previousMembership: previous?._id,
      ownerSettlementAmount: plan.price
    });

    const response = await cashfree.createOrder({
      order_amount: plan.price,
      order_currency: 'INR',
      order_id: orderId,
      customer_details: {
        customer_id: user._id.toString(),
        customer_name: user.name,
        customer_phone: user.phone,
        customer_email: user.email || ''
      },
      order_meta: {
        return_url: `${process.env.FRONTEND_PAYMENT_RETURN_URL || 'http://localhost:5173/memberships'}?order_id=${orderId}`
      }
    });

    res.status(201).json({
      orderId,
      paymentSessionId: response.data?.payment_session_id,
      amount: plan.price,
      transactionId: transaction._id
    });
  } catch (error) { next(error); }
});

router.get('/customer/status', authenticate, async (req, res, next) => {
  try {
    await expireMemberships(req);
    const membership = await CustomerMembership.findOne({ customer: req.user.sub })
      .sort({ expiresAt: -1 })
      .populate('plan');
    const transactions = await MembershipTransaction.find({ customer: req.user.sub }).sort({ createdAt: -1 }).limit(20);
    res.json({ membership, transactions });
  } catch (error) { next(error); }
});

router.get('/verify/:orderId', authenticate, async (req, res, next) => {
  try {
    const transaction = await MembershipTransaction.findOne({
      cashfreeOrderId: req.params.orderId,
      customer: req.user.sub
    });
    if (!transaction) return res.status(404).json({ message: 'Payment transaction not found' });

    const orderResponse = await cashfree.fetchOrder(transaction.cashfreeOrderId);
    const order = orderResponse.data;
    let status = 'PENDING';
    if (order?.order_status === 'PAID') status = 'SUCCESS';
    else if (['FAILED', 'EXPIRED', 'CANCELLED'].includes(order?.order_status)) status = 'FAILED';

    if (status === 'SUCCESS') await createSuccessMembership(req, transaction, order);
    if (status === 'FAILED') {
      transaction.paymentStatus = 'FAILED';
      transaction.webhookPayload = order;
      await transaction.save();
      await Notification.create({
        recipient: transaction.customer,
        type: 'MEMBERSHIP_PAYMENT_FAILED',
        title: 'Membership payment failed',
        message: `Payment for ${transaction.planName} was unsuccessful. No membership was activated.`,
        deliveryStatus: 'QUEUED'
      });
    }
    res.json({ status, transaction });
  } catch (error) { next(error); }
});

router.post('/cashfree/webhook', async (req, res, next) => {
  try {
    const signature = req.headers['x-webhook-signature'];
    const timestamp = req.headers['x-webhook-timestamp'];
    cashfree.verifyWebhookSignature(signature, timestamp, req.rawBody);

    const payload = req.body;
    const orderId = payload?.data?.order?.order_id;
    if (!orderId) return res.status(400).json({ message: 'Invalid webhook payload' });

    const transaction = await MembershipTransaction.findOne({ cashfreeOrderId: orderId });
    if (!transaction) return res.status(404).json({ message: 'Transaction not found' });

    const eventType = payload?.type || '';
    const paymentStatus = payload?.data?.payment?.payment_status;
    const webhookPayload = payload?.data?.payment || payload;

    if (paymentStatus === 'SUCCESS' || eventType.includes('SUCCESS')) {
      await createSuccessMembership(req, transaction, webhookPayload);
      return res.json({ received: true });
    }
    if (paymentStatus === 'FAILED' || eventType.includes('FAILED')) {
      if (transaction.paymentStatus !== 'SUCCESS') {
        transaction.paymentStatus = 'FAILED';
        transaction.webhookPayload = webhookPayload;
        await transaction.save();
        await Notification.create({
          recipient: transaction.customer,
          type: 'MEMBERSHIP_PAYMENT_FAILED',
          title: 'Membership payment failed',
          message: `Payment for ${transaction.planName} was unsuccessful. No membership was activated.`,
          deliveryStatus: 'QUEUED'
        });
      }
      return res.json({ received: true });
    }
    transaction.webhookPayload = webhookPayload;
    await transaction.save();
    res.json({ received: true });
  } catch (error) { next(error); }
});

router.patch('/plan/:id', authenticate, authorize('SUPER_ADMIN','ADMIN'), validate(z.object({
  name: z.string().optional(),
  price: z.number().nonnegative().optional(),
  validityDays: z.number().int().positive().optional(),
  eligibleDiscountPercent: z.number().min(0).max(100).optional(),
  maxBookingDiscount: z.number().nonnegative().optional(),
  description: z.string().optional(),
  benefits: z.array(z.string()).optional(),
  status: z.enum(['ACTIVE','INACTIVE']).optional()
})), async (req, res, next) => {
  try {
    const plan = await MembershipPlan.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!plan) return res.status(404).json({ message: 'Membership plan not found' });
    await AuditLog.create({ actor: req.user.sub, action: 'MEMBERSHIP_PLAN_UPDATED', entityType: 'MembershipPlan', entityId: plan._id, metadata: req.body });
    res.json(plan);
  } catch (error) { next(error); }
});

router.get('/admin/transactions', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (req, res, next) => {
  try {
    const { page = 1, limit = 20, status, search } = req.query;
    const filter = {};
    if (status) filter.paymentStatus = status;
    if (search) {
      filter.$or = [
        { customerName: new RegExp(search, 'i') },
        { mobileNumber: new RegExp(search, 'i') },
        { planName: new RegExp(search, 'i') },
        { cashfreeOrderId: new RegExp(search, 'i') }
      ];
    }
    const skip = (Number(page) - 1) * Number(limit);
    const [items, total] = await Promise.all([
      MembershipTransaction.find(filter).populate('customer plan').sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      MembershipTransaction.countDocuments(filter)
    ]);
    res.json({ items, pagination: { page: Number(page), limit: Number(limit), total } });
  } catch (error) { next(error); }
});

router.get('/admin/notifications', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (req, res, next) => {
  try {
    const [items, unreadCount] = await Promise.all([
      AdminNotification.find().populate('customer transaction').sort({ createdAt: -1 }).limit(100),
      AdminNotification.countDocuments({ read: false })
    ]);
    res.json({ items, unreadCount });
  } catch (error) { next(error); }
});

router.patch('/admin/notifications/:id/read', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (req, res, next) => {
  try {
    const item = await AdminNotification.findByIdAndUpdate(req.params.id, {
      read: true,
      readAt: new Date(),
      readBy: req.user.sub
    }, { new: true });
    if (!item) return res.status(404).json({ message: 'Notification not found' });
    res.json(item);
  } catch (error) { next(error); }
});

router.get('/admin/revenue', authenticate, authorize('SUPER_ADMIN','ADMIN'), async (_req, res, next) => {
  try {
    const [summary] = await MembershipTransaction.aggregate([
      { $match: { paymentStatus: 'SUCCESS' } },
      { $group: { _id: null, totalRevenue: { $sum: '$planPrice' }, ownerSettlement: { $sum: '$ownerSettlementAmount' }, transactions: { $sum: 1 } } }
    ]);
    const renewals = await MembershipRenewalHistory.countDocuments();
    res.json({ ...(summary || { totalRevenue: 0, ownerSettlement: 0, transactions: 0 }), renewals });
  } catch (error) { next(error); }
});

module.exports = router;
