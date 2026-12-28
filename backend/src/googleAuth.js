const { OAuth2Client } = require('google-auth-library');

const googleClient = new OAuth2Client();
const networkErrorCodes = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'EAI_AGAIN',
  'ENETUNREACH',
  'ETIMEDOUT'
]);

function invalidCredentialError() {
  const error = new Error('Google ID token is invalid');
  error.code = 'INVALID_GOOGLE_CREDENTIAL';
  return error;
}

async function verifyGoogleIdToken(idToken) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    const error = new Error('Google sign-in is not configured');
    error.code = 'GOOGLE_OAUTH_NOT_CONFIGURED';
    throw error;
  }

  let ticket;
  try {
    ticket = await googleClient.verifyIdToken({ idToken, audience: clientId });
  } catch (error) {
    if (error.response || networkErrorCodes.has(error.code)) throw error;
    throw invalidCredentialError();
  }

  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw invalidCredentialError();
  }

  return {
    googleId: payload.sub,
    email: payload.email.trim().toLowerCase()
  };
}

module.exports = { googleClient, verifyGoogleIdToken };
