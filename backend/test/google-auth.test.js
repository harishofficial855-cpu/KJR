const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const test = require('node:test');

process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

const app = require('../src/app');
const { googleClient } = require('../src/googleAuth');
const { User } = require('../src/models');
const server = http.createServer(app);
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('Google sign-in links a verified email to its existing account and issues a session', async () => {
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalVerify = googleClient.verifyIdToken;
  const originalFindOne = User.findOne;
  const originalFindById = User.findById;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';

  const account = {
    _id: '000000000000000000000001',
    name: 'Existing Admin',
    phone: '9123456789',
    email: 'admin@example.test',
    role: 'ADMIN',
    status: 'ACTIVE',
    async save() {}
  };
  googleClient.verifyIdToken = async ({ idToken, audience }) => {
    assert.equal(idToken, 'test-google-id-token');
    assert.equal(audience, process.env.GOOGLE_CLIENT_ID);
    return {
      getPayload: () => ({
        sub: 'google-subject-id',
        email: 'ADMIN@example.test',
        email_verified: true,
        name: 'Google Display Name'
      })
    };
  };
  User.findOne = async (filter) => filter.googleId ? null : account;
  User.findById = async () => account;

  try {
    const loginResponse = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'test-google-id-token' })
    });
    const login = await loginResponse.json();

    assert.equal(loginResponse.status, 200);
    assert.equal(account.googleId, 'google-subject-id');
    assert.equal(login.user.role, 'ADMIN');
    assert.equal(typeof login.token, 'string');

    const sessionResponse = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${login.token}` }
    });
    assert.equal(sessionResponse.status, 200);
    assert.equal((await sessionResponse.json()).role, 'ADMIN');
  } finally {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
    googleClient.verifyIdToken = originalVerify;
    User.findOne = originalFindOne;
    User.findById = originalFindById;
  }
});

test('Google sign-in does not create an account when no existing verified-email match exists', async () => {
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalVerify = googleClient.verifyIdToken;
  const originalFindOne = User.findOne;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
  googleClient.verifyIdToken = async () => ({
    getPayload: () => ({
      sub: 'unlinked-google-subject',
      email: 'new-user@example.test',
      email_verified: true
    })
  });
  User.findOne = async () => null;

  try {
    const response = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'test-google-id-token' })
    });

    assert.equal(response.status, 404);
    assert.match((await response.json()).message, /No existing account/);
  } finally {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
    googleClient.verifyIdToken = originalVerify;
    User.findOne = originalFindOne;
  }
});

test('Google sign-in rejects an invalid ID token', async () => {
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalVerify = googleClient.verifyIdToken;
  process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
  googleClient.verifyIdToken = async () => {
    throw new Error('invalid token signature');
  };

  try {
    const response = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'invalid-google-id-token' })
    });

    assert.equal(response.status, 401);
  } finally {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
    googleClient.verifyIdToken = originalVerify;
  }
});

test('Google sign-in reports missing server configuration without attempting verification', async () => {
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalVerify = googleClient.verifyIdToken;
  delete process.env.GOOGLE_CLIENT_ID;
  googleClient.verifyIdToken = async () => {
    throw new Error('verification must not run');
  };

  try {
    const response = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: 'test-google-id-token' })
    });

    assert.equal(response.status, 503);
    assert.equal((await response.json()).configured, false);
  } finally {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
    googleClient.verifyIdToken = originalVerify;
  }
});
