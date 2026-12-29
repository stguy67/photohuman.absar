// Runs video.core.js away from the page's thread. A classic worker, because the library loads its program with importScripts.
for (const k of ['log', 'info', 'warn', 'error']) { const f = console[k].bind(console); console[k] = (...a) => { if (!/^(INFO:|[IW]\d{4} |Graph success)/.test(String(a[0]))) f(...a); }; } // the library reports its normal start-up as errors
let F; onmessage = async ({ data: d }) => {
  try { if (!d.init) return postMessage(F.find(d)); const { faceFinder } = await import(new URL('./video.core.js', self.src || location.href).href); F = await faceFinder(d.init); postMessage({ ready: true }); } catch (e) { postMessage({ error: String(e?.message || e) }); }
};
