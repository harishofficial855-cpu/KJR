const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const test = require('node:test');

process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.MSG91_AUTH_KEY = 'test-auth-key';
process.env.MSG91_OTP_TEMPLATE_ID = 'test-template-id';

const msg91 = require('../src/msg91Otp');
const originalSendMsg91Otp = msg91.sendMsg91Otp;
const originalVerifyMsg91WidgetAccessToken = msg91.verifyMsg91WidgetAccessToken;
let sentRequest;
let verifiedAccessToken;
let verifiedIdentifier;
msg91.sendMsg91Otp = async (phone, otp) => {
  sentRequest = { phone, otp };
};
msg91.verifyMsg91WidgetAccessToken = async (accessToken) => {
  verifiedAccessToken = accessToken;
  return verifiedIdentifier;
};

const app = require('../src/app');
const { User } = require('../src/models');
const server = http.createServer(app);
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  msg91.sendMsg91Otp = originalSendMsg91Otp;
  msg91.verifyMsg91WidgetAccessToken = originalVerifyMsg91WidgetAccessToken;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('successful MSG91 OTP delivery and verification issue a customer session', async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const user = {
    _id: '000000000000000000000003',
    name: 'Existing Customer',
    phone: '9876543210',
    role: 'CUSTOMER'
  };
  User.findOne = async () => null;
  User.create = async () => user;

  try {
    const sendResponse = await fetch(`${baseUrl}/api/auth/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: user.phone })
    });

    assert.equal(sendResponse.status, 200);
    assert.deepEqual(sentRequest.phone, user.phone);
    assert.match(sentRequest.otp, /^\d{6}$/);
    assert.equal((await sendResponse.json()).configured, true);

    const verifyResponse = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: user.phone, otp: sentRequest.otp })
    });
    const session = await verifyResponse.json();
    assert.equal(verifyResponse.status, 200);
    assert.equal(session.user.role, 'CUSTOMER');
    assert.equal(typeof session.token, 'string');
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
  }
});

test('verifies the MSG91 widget token before creating an admin session', async () => {
  const originalFindOne = User.findOne;
  const originalFindById = User.findById;
  const admin = {
    _id: '000000000000000000000004',
    name: 'Existing Admin',
    phone: '9876543210',
    role: 'ADMIN'
  };
  verifiedIdentifier = '919876543210';
  User.findOne = async (filter) => {
    assert.deepEqual(filter, { phone: admin.phone });
    return admin;
  };
  User.findById = async (id) => id === admin._id ? admin : null;

  try {
    const response = await fetch(`${baseUrl}/api/auth/verify-widget-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'provider-access-token' })
    });
    const login = await response.json();
    assert.equal(response.status, 200);
    assert.equal(verifiedAccessToken, 'provider-access-token');
    assert.equal(login.user.phone, admin.phone);
    assert.equal(login.user.role, 'ADMIN');
    assert.equal(typeof login.token, 'string');

    const sessionResponse = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${login.token}` }
    });
    const session = await sessionResponse.json();
    assert.equal(sessionResponse.status, 200);
    assert.equal(session.role, 'ADMIN');
  } finally {
    User.findOne = originalFindOne;
    User.findById = originalFindById;
  }
});

test('verifies the widget token before creating a customer session', async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const customer = {
    _id: '000000000000000000000005',
    name: 'Customer 3210',
    phone: '9876543210',
    role: 'CUSTOMER',
    status: 'ACTIVE'
  };
  verifiedIdentifier = '919876543210';
  User.findOne = async (filter) => {
    assert.deepEqual(filter, { phone: customer.phone });
    return null;
  };
  User.create = async (newUser) => {
    assert.deepEqual(newUser, { name: 'Customer 3210', phone: customer.phone });
    return customer;
  };

  try {
    const response = await fetch(`${baseUrl}/api/auth/verify-widget-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'verified-customer-access-token' })
    });
    const login = await response.json();
    assert.equal(response.status, 200);
    assert.equal(login.user.role, 'CUSTOMER');
    assert.equal(login.user.phone, customer.phone);
    assert.equal(typeof login.token, 'string');
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
  }
});

test('does not issue a widget session to a suspended account', async () => {
  const originalFindOne = User.findOne;
  const suspendedUser = {
    _id: '000000000000000000000006',
    name: 'Suspended Customer',
    phone: '9876543210',
    role: 'CUSTOMER',
    status: 'SUSPENDED'
  };
  verifiedIdentifier = '919876543210';
  User.findOne = async () => suspendedUser;

  try {
    const response = await fetch(`${baseUrl}/api/auth/verify-widget-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'verified-suspended-access-token' })
    });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { message: 'This account is suspended' });
  } finally {
    User.findOne = originalFindOne;
  }
});

test('does not create a session when MSG91 verifies a non-Indian identifier', async () => {
  const originalFindOne = User.findOne;
  verifiedIdentifier = 'customer@example.com';
  User.findOne = async () => assert.fail('must not look up an unverified phone');

  try {
    const response = await fetch(`${baseUrl}/api/auth/verify-widget-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: 'provider-access-token' })
    });
    assert.equal(response.status, 401);
  } finally {
    User.findOne = originalFindOne;
  }
});
