const assert = require('node:assert/strict');
const test = require('node:test');
const {
  isMsg91Configured,
  sendMsg91Otp,
  verifyMsg91WidgetAccessToken
} = require('../src/msg91Otp');

const env = {
  MSG91_AUTH_KEY: 'test-auth-key',
  MSG91_OTP_TEMPLATE_ID: 'test-template-id'
};

test('requires both MSG91 server-side configuration values', () => {
  assert.equal(isMsg91Configured(env), true);
  assert.equal(isMsg91Configured({ MSG91_AUTH_KEY: env.MSG91_AUTH_KEY }), false);
  assert.equal(isMsg91Configured({ MSG91_OTP_TEMPLATE_ID: env.MSG91_OTP_TEMPLATE_ID }), false);
});

test('sends the generated OTP through MSG91 using the approved template', async () => {
  let request;
  await sendMsg91Otp('9876543210', '123456', {
    env,
    fetchImpl: async (url, options) => {
      request = { url: new URL(url), options };
      return { ok: true, json: async () => ({ type: 'success', request_id: 'request-id' }) };
    }
  });

  assert.equal(request.url.origin, 'https://control.msg91.com');
  assert.equal(request.url.pathname, '/api/v5/otp');
  assert.equal(request.url.searchParams.get('template_id'), env.MSG91_OTP_TEMPLATE_ID);
  assert.equal(request.url.searchParams.get('mobile'), '919876543210');
  assert.equal(request.url.searchParams.get('otp'), '123456');
  assert.equal(request.url.searchParams.get('otp_length'), '6');
  assert.equal(request.url.searchParams.get('otp_expiry'), '5');
  assert.equal(request.url.searchParams.has('authkey'), false);
  assert.equal(request.options.headers.authkey, env.MSG91_AUTH_KEY);
  assert.equal(request.options.method, 'POST');
});

test('rejects MSG91 error responses even when the HTTP request succeeds', async () => {
  await assert.rejects(
    sendMsg91Otp('9876543210', '123456', {
      env,
      fetchImpl: async () => ({ ok: true, json: async () => ({ type: 'error' }) })
    }),
    { code: 'MSG91_REJECTED' }
  );
});

test('reports provider network failures explicitly', async () => {
  await assert.rejects(
    sendMsg91Otp('9876543210', '123456', {
      env,
      fetchImpl: async () => { throw new Error('network unavailable'); }
    }),
    { code: 'MSG91_UNAVAILABLE' }
  );
});

test('does not send invalid phone numbers or OTP shapes', async () => {
  await assert.rejects(
    sendMsg91Otp('not-a-phone', '123456', { env, fetchImpl: async () => assert.fail('must not call MSG91') }),
    TypeError
  );
  await assert.rejects(
    sendMsg91Otp('9876543210', '12345', { env, fetchImpl: async () => assert.fail('must not call MSG91') }),
    TypeError
  );
});

test('verifies a widget access token with the MSG91 authkey in the request body', async () => {
  let request;
  const identifier = await verifyMsg91WidgetAccessToken('verified-widget-token', {
    env: { MSG91_AUTH_KEY: env.MSG91_AUTH_KEY },
    fetchImpl: async (url, options) => {
      request = { url: new URL(url), options };
      return { ok: true, json: async () => ({ type: 'success', message: '919876543210' }) };
    }
  });

  assert.equal(identifier, '919876543210');
  assert.equal(request.url.href, 'https://control.msg91.com/api/v5/widget/verifyAccessToken');
  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), {
    authkey: env.MSG91_AUTH_KEY,
    'access-token': 'verified-widget-token'
  });
});

test('rejects invalid and replayed widget access tokens', async () => {
  await assert.rejects(
    verifyMsg91WidgetAccessToken('invalid-widget-token', {
      env: { MSG91_AUTH_KEY: env.MSG91_AUTH_KEY },
      fetchImpl: async () => ({ ok: true, json: async () => ({ type: 'error', code: 701 }) })
    }),
    { code: 'MSG91_TOKEN_REJECTED' }
  );
});

test('requires server-side MSG91 authkey to verify widget tokens', async () => {
  await assert.rejects(
    verifyMsg91WidgetAccessToken('verified-widget-token', {
      env: {},
      fetchImpl: async () => assert.fail('must not call MSG91 without server credentials')
    }),
    { code: 'MSG91_NOT_CONFIGURED' }
  );
});
