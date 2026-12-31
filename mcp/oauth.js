import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const SCOPE = 'photohuman';
const CODE_TTL_MS = 5 * 60 * 1000;
const TOKEN_TTL_MS = 60 * 60 * 1000;

const random = (bytes = 32) => randomBytes(bytes).toString('base64url');
const sha256 = value => createHash('sha256').update(value).digest('base64url');
const same = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const sendJson = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};
const readForm = async req => {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 64 * 1024) throw new Error('Request too large');
  }
  return new URLSearchParams(raw);
};
const html = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function createOAuthAuth({ issuer, resource, secret }) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('OAuth signing secret must be at least 32 characters.');
  const usedCodes = new Set();

  const sign = payload => {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return body + '.' + createHmac('sha256', secret).update(body).digest('base64url');
  };
  const verify = value => {
    if (typeof value !== 'string' || value.length > 8192) return null;
    const [body, signature, extra] = value.split('.');
    if (!body || !signature || extra) return null;
    const expected = createHmac('sha256', secret).update(body).digest('base64url');
    if (!same(signature, expected)) return null;
    try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  };
  const clientFromId = id => {
    const value = verify(id);
    if (!value || value.type !== 'client' || !Array.isArray(value.redirect_uris) || typeof value.client_name !== 'string') return null;
    return { client_id: id, client_name: value.client_name, redirect_uris: value.redirect_uris };
  };

  const metadata = {
    issuer,
    authorization_endpoint: issuer + '/authorize',
    token_endpoint: issuer + '/token',
    registration_endpoint: issuer + '/register',
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [SCOPE],
    client_id_metadata_document_supported: false
  };

  const protectedResource = {
    resource,
    authorization_servers: [issuer],
    bearer_methods_supported: ['header'],
    scopes_supported: [SCOPE]
  };

  async function handle(req, res, url) {
    if (url.pathname === '/.well-known/oauth-authorization-server' && req.method === 'GET') {
      return sendJson(res, 200, metadata);
    }
    if ((url.pathname === '/.well-known/oauth-protected-resource' ||
         url.pathname === '/.well-known/oauth-protected-resource/mcp') && req.method === 'GET') {
      return sendJson(res, 200, protectedResource);
    }

    if (url.pathname === '/register' && req.method === 'POST') {
      let body;
      try {
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 64 * 1024) throw new Error('Request too large');
        }
        body = JSON.parse(raw || '{}');
      } catch {
        return sendJson(res, 400, { error: 'invalid_client_metadata' });
      }
      const redirects = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
      if (!redirects.length || redirects.length > 20 || redirects.some(uri => {
        try {
          const parsed = new URL(uri);
          return !(parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
        } catch { return true; }
      })) return sendJson(res, 400, { error: 'invalid_redirect_uri' });
      const grantTypes = body.grant_types || ['authorization_code'];
      const responseTypes = body.response_types || ['code'];
      if (!grantTypes.includes('authorization_code') || !responseTypes.includes('code') ||
          (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== 'none')) {
        return sendJson(res, 400, { error: 'invalid_client_metadata' });
      }
      const clientName = typeof body.client_name === 'string' ? body.client_name.slice(0, 120) : 'MCP client';
      const clientId = sign({ type: 'client', client_name: clientName, redirect_uris: redirects, created: Date.now() });
      const client = { client_id: clientId, client_name: clientName, redirect_uris: redirects, grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'none' };
      return sendJson(res, 201, client);
    }

    if (url.pathname === '/authorize' && req.method === 'GET') {
      const p = url.searchParams;
      const client = clientFromId(p.get('client_id'));
      const redirectUri = p.get('redirect_uri');
      const challenge = p.get('code_challenge');
      const valid = client && client.redirect_uris.includes(redirectUri) &&
        p.get('response_type') === 'code' && p.get('code_challenge_method') === 'S256' &&
        /^[A-Za-z0-9_-]{43}$/.test(challenge || '') && p.get('resource') === resource &&
        (!p.get('scope') || p.get('scope').split(' ').includes(SCOPE));
      if (!valid) return sendJson(res, 400, { error: 'invalid_request', error_description: 'Invalid client, redirect URI, resource, or PKCE parameters.' });
      const id = sign({
        type: 'authorization_request', clientId: client.client_id, redirectUri, challenge,
        state: p.get('state') || '', resource, expires: Date.now() + CODE_TTL_MS
      });
      const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorize PhotoHuman</title><style>body{font:16px system-ui;background:#f5f5f5;color:#171717;display:grid;place-items:center;min-height:100vh;margin:0}.card{background:white;padding:28px;border-radius:16px;max-width:420px;margin:20px;box-shadow:0 8px 30px #0001}button{display:inline-block;padding:14px 20px;border:0;border-radius:9px;background:#171717;color:white;font:600 16px system-ui;cursor:pointer;touch-action:manipulation;pointer-events:auto;-webkit-appearance:none;appearance:none;position:relative;z-index:2}button.deny{background:#eee;color:#171717;margin-left:8px}a.approve,a.deny{display:inline-block;padding:14px 20px;border-radius:9px;background:#171717;color:white;text-decoration:none;font:600 16px system-ui;position:relative;z-index:3;touch-action:manipulation}a.deny{background:#eee;color:#171717;margin-left:8px}</style></head><body><main class="card"><h1>Connect PhotoHuman?</h1><p><strong>${html(client.client_name)}</strong> is requesting permission to use your PhotoHuman character creator.</p><p>It can inspect the current character, change character settings, create a character from an image you provide, and export GLB files.</p><p>Only approve if you initiated this connection.</p><p><a class="approve" href="/authorize/decision?request_id=${encodeURIComponent(id)}&decision=approve">Approve access</a> <a class="deny" href="/authorize/decision?request_id=${encodeURIComponent(id)}&decision=deny">Cancel</a></p><form method="post" action="/authorize"><input type="hidden" name="request_id" value="${html(id)}"><button type="submit" name="decision" value="approve">Approve using form</button></form></main></body></html>`;
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff' });
      return res.end(page);
    }

    if (url.pathname === '/authorize/decision' && req.method === 'GET') {
      const transaction = verify(url.searchParams.get('request_id'));
      if (!transaction || transaction.type !== 'authorization_request' || transaction.expires < Date.now()) {
        return sendJson(res, 400, { error: 'invalid_request', error_description: 'Authorization request expired. Start again.' });
      }
      const target = new URL(transaction.redirectUri);
      if (url.searchParams.get('decision') !== 'approve') {
        target.searchParams.set('error', 'access_denied');
      } else {
        const code = sign({
          type: 'authorization_code', clientId: transaction.clientId, redirectUri: transaction.redirectUri,
          challenge: transaction.challenge, state: transaction.state, resource: transaction.resource,
          expires: Date.now() + CODE_TTL_MS, nonce: random(16)
        });
        target.searchParams.set('code', code);
      }
      if (transaction.state) target.searchParams.set('state', transaction.state);
      res.writeHead(302, { location: target.toString(), 'cache-control': 'no-store' });
      return res.end();
    }

    if (url.pathname === '/authorize' && req.method === 'POST') {
      let form;
      try { form = await readForm(req); } catch { return sendJson(res, 400, { error: 'invalid_request' }); }
      const id = form.get('request_id');
      const transaction = verify(id);
      if (!transaction || transaction.type !== 'authorization_request' || transaction.expires < Date.now()) {
        return sendJson(res, 400, { error: 'invalid_request', error_description: 'Authorization request expired. Start again.' });
      }
      const target = new URL(transaction.redirectUri);
      if (form.get('decision') !== 'approve') {
        target.searchParams.set('error', 'access_denied');
        if (transaction.state) target.searchParams.set('state', transaction.state);
        res.writeHead(302, { location: target.toString(), 'cache-control': 'no-store' });
        return res.end();
      }
      const code = sign({
        type: 'authorization_code', clientId: transaction.clientId, redirectUri: transaction.redirectUri,
        challenge: transaction.challenge, state: transaction.state, resource: transaction.resource,
        expires: Date.now() + CODE_TTL_MS, nonce: random(16)
      });
      target.searchParams.set('code', code);
      if (transaction.state) target.searchParams.set('state', transaction.state);
      res.writeHead(302, { location: target.toString(), 'cache-control': 'no-store' });
      return res.end();
    }

    if (url.pathname === '/token' && req.method === 'POST') {
      let form;
      try { form = await readForm(req); } catch { return sendJson(res, 400, { error: 'invalid_request' }); }
      if (form.get('grant_type') !== 'authorization_code') return sendJson(res, 400, { error: 'unsupported_grant_type' });
      const code = form.get('code') || '';
      const grant = verify(code);
      const codeHash = sha256(code);
      const client = clientFromId(form.get('client_id'));
      const verifier = form.get('code_verifier') || '';
      const validVerifier = /^[A-Za-z0-9._~-]{43,128}$/.test(verifier);
      if (!grant || grant.type !== 'authorization_code' || grant.expires < Date.now() || usedCodes.has(codeHash) ||
          !client || grant.clientId !== client.client_id || grant.redirectUri !== form.get('redirect_uri') ||
          grant.resource !== form.get('resource') || !validVerifier || !same(sha256(verifier), grant.challenge)) {
        return sendJson(res, 400, { error: 'invalid_grant' });
      }
      usedCodes.add(codeHash);
      const accessToken = sign({ type: 'access', jti: random(16), clientId: client.client_id, resource: grant.resource, scope: SCOPE, expires: Date.now() + TOKEN_TTL_MS });
      return sendJson(res, 200, {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: TOKEN_TTL_MS / 1000,
        scope: SCOPE
      });
    }
    return false;
  }

  function authenticate(req) {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) return null;
    const record = verify(match[1]);
    if (!record || record.type !== 'access' || record.expires <= Date.now() || record.resource !== resource || record.scope !== SCOPE) return null;
    return record;
  }

  function challenge(res) {
    res.writeHead(401, {
      'content-type': 'application/json',
      'www-authenticate': `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"`,
      'cache-control': 'no-store'
    });
    res.end(JSON.stringify({ error: 'unauthorized', message: 'Connect PhotoHuman using OAuth.' }));
  }

  return { handle, authenticate, challenge };
}
