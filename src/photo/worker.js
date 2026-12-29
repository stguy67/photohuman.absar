// Workers, started the same way everywhere: fetched by address, or, in a frame without an origin of its own (the browser only allows one made from a blob there), by a blob that loads the real file.
const direct = (src, classic) => new Worker(src, classic ? {} : { type: 'module' });
function byBlob(src, classic) {
  const code = classic ? `self.src = ${JSON.stringify(src)}; importScripts(self.src)` : `const q = []; onmessage = e => q.push(e); import(${JSON.stringify(src)}).then(() => q.forEach(e => self.onmessage(e)), e => setTimeout(() => { throw e; }));`, url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try { return new Worker(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 20000); }
}
/** Starts a worker and does not wait for it. */
export function startWorker(src, classic = false) { try { return direct(src, classic); } catch { return byBlob(src, classic); } }
/** Sends a new worker its first message and gives the worker back once it has answered; one that fails or stays silent is ended. ready(data): is this the answer? It throws if the answer is bad news. counted: whole seconds are counted instead of timed, as the answer may wait behind a slow picture. */
export const answered = (w, hello, { wait = 8000, counted = false, ready = () => true } = {}) => new Promise((ok, no) => {
  let n = wait / 1000; const fail = e => { clearTimeout(t); w.terminate(); no(e); }, late = () => fail(new Error('no answer')), t = counted ? setInterval(() => --n || late(), 1000) : setTimeout(late, wait);
  w.onerror = e => fail(new Error(e.message || 'blocked')); w.onmessage = ({ data }) => { try { if (ready(data)) { clearTimeout(t); ok(w); } } catch (e) { fail(e); } }; try { w.postMessage(hello); } catch (e) { fail(e); }
});
/** A worker that has answered, or null if there can be none: some browsers only say later that an address is not allowed, so the blob gets its try then too. name: for the console. The rest as in answered(). */
export async function openWorker(src, hello, { name, classic = false, ...o }) {
  if (typeof Worker !== 'undefined') for (const make of [direct, byBlob]) try { return await answered(make(src, classic), hello, o); } catch (e) { console.info(name + ' worker:', e.message); } return null;
}
/** One job for a worker of its own, which is ended afterwards. The worker says {hello} when it is there and gets the job, then sends {fraction} as it goes and in the end {error, code} or its result: that message is what comes back. `began` on an error: the worker was there, and broke down on the way. */
export function runJob(src, job, { classic = false, signal, onProgress } = {}) {
  return new Promise((ok, no) => {
    let w, t, began = false; const end = (f, v) => { clearTimeout(t); signal?.removeEventListener('abort', stop); w?.terminate(); f(v); }, fail = (text, more) => end(no, Object.assign(new Error(text), { began }, more)), stop = () => end(no, Object.assign(new Error('cancelled'), { name: 'AbortError', code: 'cancelled' })); signal?.addEventListener('abort', stop);
    try { w = startWorker(src, classic); } catch (e) { return end(no, e); } t = setTimeout(() => fail('no answer'), 8000);
    w.onerror = e => { e.preventDefault?.(); fail(e.message || 'blocked'); }; w.onmessageerror = () => fail('out of memory'); w.onmessage = ({ data: d }) => { if (d.hello) { clearTimeout(t); began = true; try { w.postMessage(job); } catch (e) { fail(e.message); } /* no room for a copy of the job */ } else if (d.error) fail(d.error, d.code && { code: d.code }); else if (d.fraction != null) onProgress?.(d.fraction); else end(ok, d); };
  });
}
