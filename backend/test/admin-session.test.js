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
const { authenticate, authorize } = require('../src/middleware');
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
