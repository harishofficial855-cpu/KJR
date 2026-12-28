const jwt = require('jsonwebtoken');

const roles = ['SUPER_ADMIN', 'ADMIN', 'SERVICE_PROVIDER', 'CUSTOMER'];

function createSessionToken(user, {
  secret = process.env.JWT_SECRET,
  expiresIn = process.env.JWT_EXPIRES_IN || '7d'
} = {}) {
  if (!secret) throw new Error('JWT_SECRET is not configured');
  if (!user?._id || !roles.includes(user.role)) throw new Error('Invalid session user');

  return jwt.sign(
    { sub: user._id.toString(), role: user.role, name: user.name },
    secret,
    { expiresIn }
  );
}

function verifySessionToken(token, secret = process.env.JWT_SECRET) {
  if (!secret) throw new Error('JWT_SECRET is not configured');
  const payload = jwt.verify(token, secret);
  if (!payload.sub || !roles.includes(payload.role)) {
    throw new jwt.JsonWebTokenError('Invalid session payload');
  }
  return payload;
}

module.exports = { createSessionToken, verifySessionToken };
