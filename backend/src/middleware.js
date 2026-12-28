const { z } = require('zod');
const { verifySessionToken } = require('./authTokens');

function getSessionToken(req) {
  const authorization = req.headers?.authorization;
  if (authorization !== undefined) {
    const match = authorization.match(/^Bearer\s+(\S+)$/i);
    return match ? match[1] : null;
  }
  return req.cookies?.token || null;
}

const authenticate = (req, res, next) => {
  const token = getSessionToken(req);
  if (!token) return res.status(401).json({ message: 'Authentication required' });
  if (!process.env.JWT_SECRET) return res.status(503).json({ message: 'Authentication is not configured' });
  try {
    req.user = verifySessionToken(token);
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired session' });
  }
};

const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ message: 'Forbidden' });
  }
  next();
};

const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      message: 'Validation failed',
      errors: result.error.flatten().fieldErrors
    });
  }
  req.body = result.data;
  next();
};

module.exports = { authenticate, authorize, validate, getSessionToken };
