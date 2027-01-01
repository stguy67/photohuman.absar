import { chromium } from 'playwright';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitForPhotoHuman(page, token, siteUrl, bridgeUrl, onStatus) {
  page.on('console', msg => { if (msg.type() === 'error') console.warn('[headless-photo]', msg.text().slice(0, 1200)); });
  page.on('pageerror', err => console.warn('[headless-photo] page error:', err.message));
  page.on('requestfailed', req => console.warn('[headless-photo] request failed:', req.url(), req.failure()?.errorText));
  const url = new URL(siteUrl);
  url.hash = new URLSearchParams({ 'mcp-token': token, 'mcp-bridge': bridgeUrl }).toString();
  onStatus({ state: 'loading', page: url.origin + url.pathname, runtime: 'local-chromium' });
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => {
    const load = document.querySelector('#load');
    return !!load && (load.hidden || load.classList.contains('error'));
  }, null, { timeout: 300000 });
  const state = await page.locator('#load').evaluate(el => ({ hidden: el.hidden, text: el.innerText }));
  if (!state.hidden) throw new Error('PhotoHuman failed to initialize: ' + state.text.slice(0, 500));
  onStatus({ state: 'page-ready', runtime: 'local-chromium' });
}

export async function startHeadlessPhotoHuman({ token, siteUrl, bridgeUrl, cdpUrl, cdpToken, onStatus = () => {} }) {
  const mode = process.env.PHOT0HUMAN_BROWSER_MODE || 'local';
  let delay = 15000;

  if (mode === 'local') {
    while (true) {
      let browser;
      let page;
      try {
        onStatus({ state: 'launching-local-browser', runtime: 'local-chromium' });
        browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--no-zygote', '--disable-gpu'] });
        delay = 15000;
        const context = await browser.newContext({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 });
        page = await context.newPage();
        await waitForPhotoHuman(page, token, siteUrl, bridgeUrl, onStatus);
        await new Promise(resolve => browser.once('disconnected', resolve));
        onStatus({ state: 'local-browser-disconnected', retrying: true });
      } catch (error) {
        onStatus({ state: 'local-browser-retrying', error: error.message, retryInSeconds: Math.round(delay / 1000) });
        console.warn('[headless-photo] local Chromium failed; retrying:', error.message);
      } finally {
        try { if (page && !page.isClosed()) await page.close(); } catch {}
        try { if (browser && browser.isConnected()) await browser.close(); } catch {}
      }
      await sleep(delay);
      delay = Math.min(delay * 2, 120000);
    }
  }

  if (!cdpUrl || !cdpToken) throw new Error('Remote browser mode requires PHOT0HUMAN_CDP_URL and PHOT0HUMAN_CDP_TOKEN.');
  while (true) {
    let browser;
    let page;
    try {
      onStatus({ state: 'connecting-remote-browser' });
      browser = await chromium.connectOverCDP(cdpUrl, { timeout: 30000, headers: { Authorization: `Bearer ${cdpToken}` } });
      delay = 15000;
      const context = browser.contexts()[0] || await browser.newContext({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 });
      page = await context.newPage();
      await waitForPhotoHuman(page, token, siteUrl, bridgeUrl, onStatus);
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
