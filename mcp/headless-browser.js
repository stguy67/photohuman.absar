import { chromium } from 'playwright';

export async function startHeadlessPhotoHuman({ token, port, siteUrl, bridgeUrl, onStatus = () => {} }) {
  let browser;
  try {
    onStatus({ state: 'launching', profile: 'low-memory' });
    browser = await chromium.launch({
      headless: true,
      // Render's free instance has a 512 MiB memory ceiling. Keep Chromium to
      // one process and reduce background services while retaining SwiftShader
      // because PhotoHuman requires WebGL2.
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--single-process',
        '--no-zygote',
        '--renderer-process-limit=1',
        '--disable-background-networking',
        '--disable-extensions',
        '--disable-sync',
        '--disable-default-apps',
        '--disable-features=Translate,BackForwardCache,AcceptCHFrame,MediaRouter',
        '--no-first-run',
        '--ignore-gpu-blocklist',
        '--enable-unsafe-swiftshader',
        '--use-gl=angle',
        '--use-angle=swiftshader'
      ]
    });
    const context = await browser.newContext({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('console', msg => { if (msg.type() === 'error') console.warn('[headless-photo]', msg.text().slice(0, 1200)); });
    page.on('pageerror', err => console.warn('[headless-photo] page error:', err.message));
    page.on('requestfailed', req => console.warn('[headless-photo] request failed:', req.url(), req.failure()?.errorText));
    const bridge = bridgeUrl || ('ws://127.0.0.1:' + port + '/bridge');
    const url = new URL(siteUrl);
    url.hash = new URLSearchParams({ 'mcp-token': token, 'mcp-bridge': bridge }).toString();
    onStatus({ state: 'loading', page: url.origin + url.pathname });
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => {
      const load = document.querySelector('#load');
      return !!load && (load.hidden || load.classList.contains('error'));
    }, null, { timeout: 300000 });
    const state = await page.locator('#load').evaluate(el => ({ hidden: el.hidden, text: el.innerText }));
    if (!state.hidden) throw new Error('PhotoHuman failed to initialize: ' + state.text.slice(0, 500));
    onStatus({ state: 'page-ready' });
    browser.on('disconnected', () => onStatus({ state: 'browser-disconnected' }));
    return { browser, page, close: async () => { try { await browser.close(); } catch {} } };
  } catch (error) {
    onStatus({ state: 'error', error: error.message });
    try { await browser?.close(); } catch {}
    throw error;
  }
}
