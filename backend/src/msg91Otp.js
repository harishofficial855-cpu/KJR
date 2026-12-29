const MSG91_OTP_ENDPOINT = 'https://control.msg91.com/api/v5/otp';
const MSG91_WIDGET_VERIFY_ENDPOINT = 'https://control.msg91.com/api/v5/widget/verifyAccessToken';

function createMsg91Error(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function isMsg91Configured(env = process.env) {
  return Boolean(env.MSG91_AUTH_KEY?.trim() && env.MSG91_OTP_TEMPLATE_ID?.trim());
}

async function sendMsg91Otp(phone, otp, { env = process.env, fetchImpl = fetch } = {}) {
  const authKey = env.MSG91_AUTH_KEY?.trim();
  const templateId = env.MSG91_OTP_TEMPLATE_ID?.trim();
  if (!authKey || !templateId) {
    throw createMsg91Error('MSG91_NOT_CONFIGURED', 'MSG91 OTP is not configured');
  }
  if (!/^[6-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(otp)) {
    throw new TypeError('Invalid phone number or OTP');
  }

  const url = new URL(MSG91_OTP_ENDPOINT);
  url.searchParams.set('template_id', templateId);
  url.searchParams.set('mobile', `91${phone}`);
  url.searchParams.set('otp', otp);
  url.searchParams.set('otp_length', '6');
  url.searchParams.set('otp_expiry', '5');

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        authkey: authKey
      },
      body: '{}'
    });
  } catch {
    throw createMsg91Error('MSG91_UNAVAILABLE', 'MSG91 could not be reached');
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw createMsg91Error('MSG91_INVALID_RESPONSE', 'MSG91 returned an invalid response');
  }

  if (!response.ok || result?.type !== 'success') {
    throw createMsg91Error('MSG91_REJECTED', 'MSG91 rejected the OTP request');
  }
}

async function verifyMsg91WidgetAccessToken(accessToken, { env = process.env, fetchImpl = fetch } = {}) {
  const authKey = env.MSG91_AUTH_KEY?.trim();
  if (!authKey) {
    throw createMsg91Error('MSG91_NOT_CONFIGURED', 'MSG91 widget verification is not configured');
  }
  if (typeof accessToken !== 'string' || !accessToken.trim() || accessToken.length > 8192) {
    throw new TypeError('Invalid MSG91 widget access token');
  }

  let response;
  try {
    response = await fetchImpl(MSG91_WIDGET_VERIFY_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        authkey: authKey,
        'access-token': accessToken.trim()
      })
    });
  } catch {
    throw createMsg91Error('MSG91_UNAVAILABLE', 'MSG91 could not verify the widget token');
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw createMsg91Error('MSG91_INVALID_RESPONSE', 'MSG91 returned an invalid verification response');
  }

  if (!response.ok) {
    throw createMsg91Error('MSG91_UNAVAILABLE', 'MSG91 could not verify the widget token');
  }
  if (result?.type !== 'success' || typeof result.message !== 'string') {
    if ([201, 401].includes(Number(result?.code))) {
      throw createMsg91Error('MSG91_NOT_CONFIGURED', 'MSG91 widget verification credentials were rejected');
    }
    throw createMsg91Error('MSG91_TOKEN_REJECTED', 'MSG91 rejected the widget access token');
  }

  return result.message;
}

module.exports = { isMsg91Configured, sendMsg91Otp, verifyMsg91WidgetAccessToken };
