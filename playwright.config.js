const { defineConfig } = require('@playwright/test');

const port = process.env.E2E_PORT || '5077';

module.exports = defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.js',
  timeout: 60000,
  workers: 1,
  reporter: [['list']],
  globalTeardown: './e2e/global-teardown.js',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    // Uses the installed Microsoft Edge so no browser download is needed.
    channel: process.env.E2E_BROWSER || 'msedge',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node e2e/start-server.js',
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 60000,
    stdout: 'pipe',
  },
});
