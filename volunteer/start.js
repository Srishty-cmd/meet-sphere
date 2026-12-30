const serve = require('../frontend/servePortal');

serve({ role: 'volunteer', port: 3003, entry: require.resolve('./index.js') });
