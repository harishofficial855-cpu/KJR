require('dotenv').config();
const mongoose = require('mongoose');
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const { createFrontendOriginPolicy } = require('./frontendOrigins');
const { CustomerMembership, Notification } = require('./models');

const port = process.env.PORT || 5000;

async function start() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not configured');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('MongoDB connected');
  const server = http.createServer(app);
  const frontendOriginPolicy = createFrontendOriginPolicy();
  const io = new Server(server, {
    cors: {
      origin: (origin, callback) => callback(null, frontendOriginPolicy.isAllowed(origin)),
      credentials: true
    }
  });
  app.set('io', io);
  io.on('connection', (socket) => {
    socket.on('join:admin', () => socket.join('admins'));
  });
  async function runMembershipExpiryCheck() {
    const now = new Date();
    const expired = await CustomerMembership.find({ status: 'ACTIVE', expiresAt: { $lte: now } }).populate('customer');
    for (const membership of expired) {
      membership.status = 'EXPIRED';
      await membership.save();
      await Notification.create({
        recipient: membership.customer._id,
        type: 'MEMBERSHIP_EXPIRED',
        title: 'Membership expired',
        message: 'Your membership has expired. Renew it to continue enjoying member benefits.',
        deliveryStatus: 'QUEUED'
      });
    }

    const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const expiring = await CustomerMembership.find({
      status: 'ACTIVE',
      expiresAt: { $gt: now, $lte: soon }
    }).populate('customer');
    for (const membership of expiring) {
      const existing = await Notification.findOne({
        recipient: membership.customer._id,
        type: 'MEMBERSHIP_EXPIRING_SOON',
        createdAt: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) }
      });
      if (!existing) {
        await Notification.create({
          recipient: membership.customer._id,
          type: 'MEMBERSHIP_EXPIRING_SOON',
          title: 'Membership expires soon',
          message: `Your membership expires on ${membership.expiresAt.toLocaleDateString('en-IN')}.`,
          deliveryStatus: 'QUEUED'
        });
      }
    }
  }
  runMembershipExpiryCheck().catch(console.error);
  setInterval(() => runMembershipExpiryCheck().catch(console.error), 60 * 60 * 1000);
  server.listen(port, () => console.log(`API listening on port ${port}`));
}

start().catch((error) => {
  console.error('Startup failed:', error.message);
  process.exit(1);
});
