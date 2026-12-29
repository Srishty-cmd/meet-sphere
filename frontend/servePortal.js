const path = require('node:path');
const webpack = require('webpack');
const DevServer = require('webpack-dev-server');

module.exports = async function serve({ role, port, entry }) {
  // CRA resolves the shared assets, Babel and Tailwind config from cwd.
  process.chdir(__dirname);
  process.env.NODE_ENV = process.env.BABEL_ENV = 'development';
  process.env.REACT_APP_PORTAL_ROLE = role;
  process.env.DISABLE_ESLINT_PLUGIN = 'true';
  const config = require('react-scripts/config/webpack.config')('development');
  config.entry = entry;
  config.cache = { type: 'memory' };
  const origin = 'http://localhost:' + port;
  const server = new DevServer({
    host: 'localhost',
    port,
    historyApiFallback: true,
    static: { directory: path.join(__dirname, 'public') },
    devMiddleware: { stats: 'errors-warnings' },
    proxy: [{
      context(url, req) {
        if (!url.startsWith('/api/') && !url.startsWith('/socket.io/')) return false;
        return req.headers.host === 'localhost:' + port &&
          (!req.headers.origin || req.headers.origin === origin);
      },
      target: 'http://127.0.0.1:5000',
      ws: true,
      changeOrigin: true,
      // Use the existing development origin for both HTTP and Socket.IO.
      headers: { origin: 'http://localhost:3000' },
    }],
  }, webpack(config));
  await server.start();
  console.log('MeetSphere ' + role + ' login: ' + origin + '/login');
};
