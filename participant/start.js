const serve = require('../frontend/servePortal');

serve({ role: 'participant', port: 3004, entry: require.resolve('./index.js') });
