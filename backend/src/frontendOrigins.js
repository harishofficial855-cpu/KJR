const previewOriginPattern = /^https:\/\/wow-beauty-parlours-[a-z0-9-]+-one-call-service\.vercel\.app$/i;

function createFrontendOriginPolicy(env = process.env) {
  const origins = new Set([
    env.FRONTEND_URL,
    ...(env.FRONTEND_URLS || '').split(',').map((origin) => origin.trim()),
    'https://wow-beauty-parlours.vercel.app',
    ...(env.NODE_ENV === 'production' ? [] : ['http://localhost:5173'])
  ].filter(Boolean));

  return {
    origins,
    isAllowed(origin) {
      return !origin || origins.has(origin) || previewOriginPattern.test(origin);
    }
  };
}

module.exports = { createFrontendOriginPolicy };
