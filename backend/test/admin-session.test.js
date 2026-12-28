const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const test = require('node:test');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'production';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.FRONTEND_URLS = '';
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');

const app = require('../src/app');
const { createSessionToken } = require('../src/authTokens');
const { storeOtp } = require('../src/authStore');
const { authenticate, authorize } = require('../src/middleware');
const { User, ServiceProvider, Shop, Service, Booking, CustomerMembership } = require('../src/models');
const server = http.createServer(app);
let baseUrl;

function invokeMiddleware(middleware, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ type: 'response', status: this.statusCode, body });
        return this;
      }
    };
    middleware(req, res, () => resolve({ type: 'next', user: req.user }));
  });
}

test.before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('allows credentialed Vercel CORS preflight when Render FRONTEND_URL is stale', async () => {
  const response = await fetch(`${baseUrl}/api/auth/me`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://wow-beauty-parlours.vercel.app',
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'authorization'
    }
  });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://wow-beauty-parlours.vercel.app');
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
  assert.match(response.headers.get('access-control-allow-headers'), /authorization/i);
});

test('allows the project-specific Vercel preview origin', async () => {
  const origin = 'https://wow-beauty-parlours-7e0eu31mk-one-call-service.vercel.app';
  const response = await fetch(`${baseUrl}/api/auth/me`, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'authorization'
    }
  });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
  assert.match(response.headers.get('access-control-allow-headers'), /authorization/i);
});

test('does not grant CORS access to an unlisted origin', async () => {
  const response = await fetch(`${baseUrl}/api/auth/me`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://untrusted.invalid',
      'Access-Control-Request-Method': 'GET'
    }
  });

  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('keeps the admin dashboard API protected', async () => {
  const response = await fetch(`${baseUrl}/api/admin/dashboard`);
  assert.equal(response.status, 401);
});

test('accepts the OTP-issued admin bearer token over a stale cookie', async () => {
  const token = createSessionToken({
    _id: '000000000000000000000001',
    role: 'ADMIN',
    name: 'Test Admin'
  });
  const result = await invokeMiddleware(authenticate, {
    headers: { authorization: `Bearer ${token}` },
    cookies: { token: 'expired-cookie-token' }
  });

  assert.equal(result.type, 'next');
  assert.equal(result.user.role, 'ADMIN');
  assert.equal(result.user.sub, '000000000000000000000001');
});

test('OTP-issued admin JWT verifies the session and opens the protected dashboard', async () => {
  const originalSmsKey = process.env.SMS_PROVIDER_API_KEY;
  process.env.SMS_PROVIDER_API_KEY = 'test-sms-provider-key';
  const admin = {
    _id: '000000000000000000000001',
    name: 'Test Admin',
    phone: '9123456789',
    email: 'admin@example.test',
    role: 'ADMIN'
  };
  const methodStubs = [
    [User, 'findOne', async () => admin],
    [User, 'findById', async () => admin],
    [User, 'countDocuments', async () => 1],
    [ServiceProvider, 'countDocuments', async () => 0],
    [Shop, 'countDocuments', async () => 0],
    [Service, 'countDocuments', async () => 0],
    [Booking, 'countDocuments', async () => 0],
    [Booking, 'aggregate', async () => []],
    [CustomerMembership, 'countDocuments', async () => 0]
  ];
  const originalMethods = methodStubs.map(([model, method]) => [model, method, model[method]]);
  for (const [model, method, stub] of methodStubs) model[method] = stub;

  try {
    storeOtp(admin.phone, '123456');
    const loginResponse = await fetch(`${baseUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: admin.phone, otp: '123456' })
    });
    const login = await loginResponse.json();
    assert.equal(loginResponse.status, 200);
    assert.equal(login.user.role, 'ADMIN');
    assert.equal(typeof login.token, 'string');

    const headers = {
      Authorization: `Bearer ${login.token}`,
      Cookie: 'token=stale-cookie-token'
    };
    const sessionResponse = await fetch(`${baseUrl}/api/auth/me`, { headers });
    const session = await sessionResponse.json();
    assert.equal(sessionResponse.status, 200);
    assert.equal(session.role, 'ADMIN');

    const dashboardResponse = await fetch(`${baseUrl}/api/admin/dashboard`, { headers });
    assert.equal(dashboardResponse.status, 200);
    assert.equal((await dashboardResponse.json()).totalCustomers, 1);
  } finally {
    for (const [model, method, original] of originalMethods) model[method] = original;
    if (originalSmsKey === undefined) delete process.env.SMS_PROVIDER_API_KEY;
    else process.env.SMS_PROVIDER_API_KEY = originalSmsKey;
  }
});

test('rejects invalid and expired session tokens', async (t) => {
  await t.test('invalid token', async () => {
    const result = await invokeMiddleware(authenticate, {
      headers: { authorization: 'Bearer invalid-token' },
      cookies: {}
    });
    assert.equal(result.status, 401);
  });

  await t.test('expired token', async () => {
    const token = jwt.sign(
      { sub: '000000000000000000000001', role: 'ADMIN' },
      process.env.JWT_SECRET,
      { expiresIn: -1 }
    );
    const result = await invokeMiddleware(authenticate, {
      headers: { authorization: `Bearer ${token}` },
      cookies: {}
    });
    assert.equal(result.status, 401);
  });
});

test('does not authorize a customer for admin access', async () => {
  const token = createSessionToken({
    _id: '000000000000000000000002',
    role: 'CUSTOMER',
    name: 'Test Customer'
  });
  const request = { headers: { authorization: `Bearer ${token}` }, cookies: {} };
  const authenticated = await invokeMiddleware(authenticate, request);
  assert.equal(authenticated.type, 'next');

  const result = await invokeMiddleware(authorize('ADMIN', 'SUPER_ADMIN'), request);
  assert.equal(result.status, 403);
});
