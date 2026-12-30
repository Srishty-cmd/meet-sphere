const assert = require('node:assert/strict');

async function smokeDeploy(frontendUrl, { apiUrl = frontendUrl, revision } = {}) {
  const frontend = new URL(frontendUrl).origin;
  const api = new URL(apiUrl).origin;
  const signal = AbortSignal.timeout(30000);
  const origin = { Origin: frontend };

  const healthResponse = await fetch(`${api}/api/health`, { signal });
  assert.equal(healthResponse.status, 200, 'API readiness must return 200');
  const health = await healthResponse.json();
  assert.equal(health.ok, true, 'MongoDB must be ready');
  if (revision) assert.equal(health.revision, revision, 'Deployed revision differs from the expected commit');

  const page = await fetch(`${frontend}/login`, { signal, headers: { Accept: 'text/html' } });
  assert.equal(page.status, 200, 'A direct visit to /login must serve the frontend');
  const markup = await page.text();
  assert.match(markup, /<title>MeetSphere<\/title>/i, 'The frontend must serve MeetSphere');
  const entry = markup.match(/<script[^>]+src="([^"]+\.js)"/i)?.[1];
  assert.ok(entry, 'The production frontend must reference a JavaScript bundle');
  const asset = await fetch(new URL(entry, frontend), { signal });
  assert.equal(asset.status, 200, 'The JavaScript bundle must be reachable');
  assert.match(asset.headers.get('content-type') || '', /javascript/i, 'The bundle must have the correct content type');
  await asset.body?.cancel();

  const preflight = await fetch(`${api}/api/auth/me`, {
    method: 'OPTIONS', signal, headers: { ...origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
  });
  assert.equal(preflight.status, 204, 'The approved frontend preflight must succeed');
  assert.equal(preflight.headers.get('access-control-allow-origin'), frontend, 'The API must allow the frontend origin');
  const unauthenticated = await fetch(`${api}/api/auth/me`, { signal, headers: origin });
  assert.equal(unauthenticated.status, 401, 'A private API route must require sign-in');

  const socketUrl = `${api}/socket.io/?EIO=4&transport=polling`;
  const untrusted = { Origin: 'https://untrusted-meetsphere.example' };
  const blockedApi = await fetch(`${api}/api/health`, { signal, headers: untrusted });
  assert.equal(blockedApi.status, 403, 'The API must reject an unlisted browser origin');
  const blocked = await fetch(`${socketUrl}&t=blocked`, { signal, headers: untrusted });
  assert.equal(blocked.status, 403, 'Socket.IO must reject an unlisted browser origin');
  const handshake = await fetch(`${socketUrl}&t=smoke`, { signal, headers: origin });
  assert.equal(handshake.status, 200, 'Socket.IO polling must be reachable');
  const packet = await handshake.text();
  assert.match(packet, /^0\{/, 'Socket.IO must return an open packet');

  const sid = JSON.parse(packet.slice(1)).sid;
  if (sid) await fetch(`${socketUrl}&sid=${encodeURIComponent(sid)}`, { method: 'POST', signal, headers: { ...origin, 'Content-Type': 'text/plain' }, body: '1' });
  return health;
}

if (require.main === module) {
  const frontendUrl = process.env.SMOKE_URL;
  if (!frontendUrl) {
    console.error('Set SMOKE_URL to the frontend URL before running the deployment smoke check.');
    process.exitCode = 1;
  } else {
    smokeDeploy(frontendUrl, { apiUrl: process.env.SMOKE_API_URL, revision: process.env.SMOKE_REVISION })
      .then(() => console.log('Deployment smoke passed: readiness, frontend assets, API authorization, and Socket.IO handshake.'))
      .catch(error => { console.error(`Deployment smoke failed: ${error.message}`); process.exitCode = 1; });
  }
}

module.exports = smokeDeploy;
