const serve = require('../frontend/servePortal');

serve({ role: 'core', port: 3002, entry: require.resolve('./index.js') });
