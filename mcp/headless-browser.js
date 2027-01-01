import { chromium } from 'playwright';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function accountIdFromUrl(value) {
  const match = String(value || '').match(/\/accounts\/([^/?#]+)/);
  if (!match) throw new Error('Cloudflare account ID is missing from PHOT0HUMAN_CDP_URL.');
  return match[1];
}

async function createCloudflareBrowserSession({ cdpUrl, cdpToken }) {
  const accountId = accountIdFromUrl(cdpUrl);
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/browser-rendering/devtools/browser?keep_alive=1200000`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cdpToken}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    const retryAfter = Number(response.headers.get('retry-after') || 0);
    const body = await response.text().catch(() => '');
    const error = new Error(`Cloudflare Browser Rendering session request failed (${response.status})${body ? ': ' + body.slice(0, 500) : ''}`);
    error.retryAfterMs = retryAfter > 0 ? retryAfter * 1000 : 0;
    throw error;
  }

  const data = await response.json();
  const sessionId = data.sessionId || data.result?.sessionId;
  const wsUrl = data.webSocketDebuggerUrl || data.result?.webSocketDebuggerUrl;
  if (!sessionId || !wsUrl) throw new Error('Cloudflare did not return a browser session ID and WebSocket URL.');
  return { accountId, sessionId, wsUrl };
}

async function closeCloudflareBrowserSession({ accountId, sessionId, cdpToken }) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/browser-rendering/devtools/browser/${encodeURIComponent(sessionId)}`;
  try {
    await fetch(endpoint, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${cdpToken}` },
      signal: AbortSignal.timeout(10000),
    });
  } catch {}
}

export async function startHeadlessPhotoHuman({ token, siteUrl, bridgeUrl, cdpUrl, cdpToken, onStatus = () => {} }) {
  if (!cdpUrl) throw new Error('Remote browser is not configured. Set PHOT0HUMAN_CDP_URL with the Cloudflare account browser endpoint.');
  if (!cdpToken) throw new Error('Cloudflare Browser Rendering authentication is missing. Set PHOT0HUMAN_CDP_TOKEN.');
  let delay = 30000;

  // Allocate a real Cloudflare Browser Rendering session first. The base URL
  // in the environment is only used to discover the account ID; it is not a
  // directly connectable DevTools WebSocket.
  while (true) {
    let browser;
    let page;
    let session;
    try {
      onStatus({ state: 'creating-cloudflare-browser-session' });
      session = await createCloudflareBrowserSession({ cdpUrl, cdpToken });
      onStatus({ state: 'connecting-remote-browser', provider: 'cloudflare-browser-rendering' });
      browser = await chromium.connectOverCDP(session.wsUrl, {
        timeout: 45000,
        headers: { Authorization: `Bearer ${cdpToken}` },
      });
      delay = 30000;
      const contexts = browser.contexts();
      const context = contexts[0] || await browser.newContext({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 });
      page = await context.newPage();
      page.on('console', msg => { if (msg.type() === 'error') console.warn('[headless-photo]', msg.text().slice(0, 1200)); });
      page.on('pageerror', err => console.warn('[headless-photo] page error:', err.message));
      page.on('requestfailed', req => console.warn('[headless-photo] request failed:', req.url(), req.failure()?.errorText));
      const url = new URL(siteUrl);
      url.hash = new URLSearchParams({ 'mcp-token': token, 'mcp-bridge': bridgeUrl }).toString();
      onStatus({ state: 'loading', page: url.origin + url.pathname, runtime: 'remote-cdp' });
      await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForFunction(() => {
        const load = document.querySelector('#load');
        return !!load && (load.hidden || load.classList.contains('error'));
      }, null, { timeout: 300000 });
      const state = await page.locator('#load').evaluate(el => ({ hidden: el.hidden, text: el.innerText }));
      if (!state.hidden) throw new Error('PhotoHuman failed to initialize: ' + state.text.slice(0, 500));
      onStatus({ state: 'page-ready', runtime: 'remote-cdp', provider: 'cloudflare-browser-rendering' });

      await new Promise(resolve => browser.once('disconnected', resolve));
      onStatus({ state: 'remote-browser-disconnected', retrying: true });
    } catch (error) {
      const retryMs = Math.max(delay, Number(error.retryAfterMs) || 0);
      onStatus({ state: 'connection-retrying', error: error.message, retryInSeconds: Math.round(retryMs / 1000) });
      console.warn('[headless-photo] remote browser connection failed; retrying automatically:', error.message);
      delay = Math.min(Math.max(retryMs * 2, 30000), 900000);
    } finally {
      try { if (page && !page.isClosed()) await page.close(); } catch {}
      try { if (browser && browser.isConnected()) browser.close(); } catch {}
      if (session) await closeCloudflareBrowserSession({ ...session, cdpToken });
    }
    await sleep(delay);
    delay = Math.min(Math.max(delay * 2, 30000), 900000);
  }
}
