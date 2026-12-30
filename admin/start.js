const serve = require('../frontend/servePortal');

serve({ role: 'admin', port: 3001, entry: require.resolve('./index.js') });
