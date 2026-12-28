const otpStore = new Map();

const createOtpRequest = (phone) => {
  const now = Date.now();
  const existing = otpStore.get(phone);
  if (existing && existing.resendAt > now) {
    const retryAfter = Math.ceil((existing.resendAt - now) / 1000);
    return { ok: false, retryAfter };
  }
  return { ok: true };
};

const storeOtp = (phone, code) => {
  const hash = require('crypto').createHash('sha256').update(code).digest('hex');
  otpStore.set(phone, { hash, expiresAt: Date.now() + 5 * 60 * 1000, resendAt: Date.now() + 60 * 1000, attempts: 0 });
};

const verifyOtp = (phone, code) => {
  const record = otpStore.get(phone);
  if (!record) return false;
  if (record.expiresAt < Date.now()) {
    otpStore.delete(phone);
    return false;
  }
  if (record.attempts >= 5) return false;
  record.attempts += 1;
  const hash = require('crypto').createHash('sha256').update(code).digest('hex');
  const valid = hash === record.hash;
  if (valid) otpStore.delete(phone);
  return valid;
};

module.exports = { createOtpRequest, storeOtp, verifyOtp };
