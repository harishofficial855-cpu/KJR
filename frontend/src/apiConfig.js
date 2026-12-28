export function normalizeApiBaseUrl(configuredUrl, isProduction) {
  const baseUrl = (configuredUrl || (isProduction
    ? 'https://kjr.onrender.com'
    : 'http://localhost:5000')).replace(/\/+$/, '')

  return baseUrl.endsWith('/api') ? baseUrl : `${baseUrl}/api`
}
