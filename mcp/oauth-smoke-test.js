import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createOAuthAuth } from './oauth.js';

const issuer = 'http://127.0.0.1:0';
const secret = 'test-secret-that-is-at-least-32-characters-long';
const resource = 'http://127.0.0.1:3000/mcp';
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const auth = oauth.handle(req, res, url);
  if (await auth === false) { res.writeHead(404); res.end(); }
});
const oauth = createOAuthAuth({ issuer: 'http://127.0.0.1:3000', resource, secret });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

try {
  const metadata = await fetch(base + '/.well-known/oauth-authorization-server').then(r => r.json());
  assert.equal(metadata.authorization_endpoint, 'http://127.0.0.1:3000/authorize');
  assert.equal(metadata.token_endpoint, 'http://127.0.0.1:3000/token');

  const redirectUri = 'http://127.0.0.1:4567/callback';
  const clientResponse = await fetch(base + '/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'PhotoHuman OAuth smoke test',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none'
    })
  });
  assert.equal(clientResponse.status, 201);
  const client = await clientResponse.json();

  const verifier = 'a'.repeat(64);
  const challenge = await (async () => {
    const { createHash } = await import('node:crypto');
    return createHash('sha256').update(verifier).digest('base64url');
  })();
  const authorizeUrl = new URL(base + '/authorize');
  authorizeUrl.search = new URLSearchParams({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource,
    scope: 'photohuman',
    state: 'smoke-state'
  }).toString();
  const authorizeResponse = await fetch(authorizeUrl, { redirect: 'manual' });
  assert.equal(authorizeResponse.status, 200);
  const page = await authorizeResponse.text();
  const requestId = page.match(/name="request_id" value="([^"]+)"/)?.[1];
  assert.ok(requestId, 'authorization page should contain a request id');

  const approval = await fetch(base + '/authorize', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ request_id: requestId, decision: 'approve' })
  });
  assert.equal(approval.status, 302);
  const callback = new URL(approval.headers.get('location'));
  assert.equal(callback.searchParams.get('state'), 'smoke-state');
  const code = callback.searchParams.get('code');
  assert.ok(code);

  const tokenResponse = await fetch(base + '/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: client.client_id,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      resource
    })
  });
  assert.equal(tokenResponse.status, 200);
  const token = await tokenResponse.json();
  assert.equal(token.token_type, 'Bearer');
  assert.ok(token.access_token);

  const authenticated = oauth.authenticate({ headers: { authorization: 'Bearer ' + token.access_token } });
  assert.ok(authenticated, 'issued OAuth access token should authenticate');
  assert.equal(authenticated.resource, resource);
  assert.equal(oauth.authenticate({ headers: { authorization: 'Bearer invalid' } }), null);
  console.log('OAuth registration, consent, PKCE exchange, and token validation passed.');
} finally {
  await new Promise(resolve => server.close(resolve));
}
