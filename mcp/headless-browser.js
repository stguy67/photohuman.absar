import { chromium } from 'playwright';

export async function startHeadlessPhotoHuman({ token, siteUrl, bridgeUrl, cdpUrl, cdpToken, onStatus = () => {} }) {
  let browser;
  try {
    if (!cdpUrl) throw new Error('Remote browser is not configured. Set PHOT0HUMAN_CDP_URL to a trusted remote Chromium CDP WebSocket endpoint.');
    if (!cdpToken) throw new Error('Cloudflare Browser Run authentication is missing. Set PHOT0HUMAN_CDP_TOKEN as a private environment secret.');
    onStatus({ state: 'connecting-remote-browser' });
    // Chromium runs on the external browser host. Render only maintains the
    // MCP API and the control bridge, avoiding the 512 MiB local-browser OOM.
    browser = await chromium.connectOverCDP(cdpUrl, {
      timeout: 30000,
      headers: { Authorization: `Bearer ${cdpToken}` },
    });
    const contexts = browser.contexts();
    const context = contexts[0] || await browser.newContext({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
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
    onStatus({ state: 'page-ready', runtime: 'remote-cdp' });
    browser.on('disconnected', () => onStatus({ state: 'remote-browser-disconnected' }));
    return { browser, page, close: async () => { try { await page.close(); } catch {} } };
  } catch (error) {
    onStatus({ state: 'error', error: error.message });
    try { await pageClose(browser); } catch {}
    throw error;
  }
}

async function pageClose(browser) {
  // Do not close a shared remote browser process when initialization fails.
  const context = browser?.contexts?.()[0];
  const pages = context?.pages?.() || [];
  for (const page of pages) {
    if (page.url().includes('stguy67.github.io/photohuman.absar')) {
      try { await page.close(); } catch {}
    }
  }
}
