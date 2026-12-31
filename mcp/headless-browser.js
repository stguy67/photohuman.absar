import { chromium } from 'playwright';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function startHeadlessPhotoHuman({ token, siteUrl, bridgeUrl, cdpUrl, cdpToken, onStatus = () => {} }) {
  if (!cdpUrl) throw new Error('Remote browser is not configured. Set PHOT0HUMAN_CDP_URL.');
  if (!cdpToken) throw new Error('Cloudflare Browser Run authentication is missing. Set PHOT0HUMAN_CDP_TOKEN.');
  let delay = 15000;

  // Keep the remote browser managed by the service. Retry transient Cloudflare
  // rate limits and reconnect after a browser session is disconnected.
  while (true) {
    let browser;
    let page;
    try {
      onStatus({ state: 'connecting-remote-browser' });
      browser = await chromium.connectOverCDP(cdpUrl, {
        timeout: 30000,
        headers: { Authorization: `Bearer ${cdpToken}` },
      });
      delay = 15000;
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
      onStatus({ state: 'page-ready', runtime: 'remote-cdp' });

      await new Promise(resolve => browser.once('disconnected', resolve));
      onStatus({ state: 'remote-browser-disconnected', retrying: true });
    } catch (error) {
      onStatus({ state: 'connection-retrying', error: error.message, retryInSeconds: Math.round(delay / 1000) });
      console.warn('[headless-photo] remote browser connection failed; retrying automatically:', error.message);
    } finally {
      try { if (page && !page.isClosed()) await page.close(); } catch {}
      try { if (browser && browser.isConnected()) browser.close(); } catch {}
    }
    await sleep(delay);
    delay = Math.min(delay * 2, 120000);
  }
}
