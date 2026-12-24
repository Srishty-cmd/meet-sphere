const { isProduction } = require('./env');

function frontendOrigins(env = process.env, production = isProduction) {
  const configured = (env.FRONTEND_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (env.RENDER_EXTERNAL_URL) configured.push(env.RENDER_EXTERNAL_URL);
  if (!production) configured.push('http://localhost:3000', 'http://127.0.0.1:3000');

  return new Set(configured.map(value => {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('FRONTEND_ORIGINS must contain only HTTP or HTTPS origins');
    }
    return url.origin;
  }));
}

function originAllowed(origins, origin) {
  return origin === undefined || origins.has(origin);
}

module.exports = { frontendOrigins, originAllowed };
