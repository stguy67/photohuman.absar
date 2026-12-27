// The likeness of a person made from a photo, worked out away from the page. A second engine, on a canvas nobody sees, draws the person as they stand in the photo (stand.js); likeness.js compares the two. The page, its picture and its settings are not touched, and ending this worker gives back all it has used.
// In: { base, person: { params, base, joints, eyes, albedo, relief }, photo: { file, which, fit } }; without fit the person is first looked for in the photo. On the way: { at: 0..1, step, got }. Out: { out: { percent, parts, rough, photo } } or { code, text }.
// What the networks make of the two faces is biometric data. It never leaves this worker and ends with it; only the finished numbers go out.
import * as L from './likeness.js'; import { VIEW, look, stage, warp } from './stand.js'; import { get } from './glr.js';
const { max, min, sqrt, round } = Math, wrong = (code, text = code) => Object.assign(new Error(text), { code }), say = m => self.postMessage(m), MODULES = ['skin', 'eyes', 'hair', 'clothes', 'glasses', 'earrings'];
/** Resting heads of one photo, made twice, are the same but for what the skin moved afterwards; those of two photos are not. Metres, root mean square over the face. */
export const SAME = 1.5e-3;
/** How far two resting heads of the engine lie apart, without shift. on: which vertices count. */
export function between(a, b, on) { const m = [0, 0, 0]; let s = 0; for (const v of on) for (let c = 0; c < 3; c++) m[c] += (a[v * 3 + c] - b[v * 3 + c]) / on.length; for (const v of on) for (let c = 0; c < 3; c++) s += (a[v * 3 + c] - b[v * 3 + c] - m[c]) ** 2 / on.length; return sqrt(s); }

async function run({ base, person: p, photo: { file, which, fit } }) {
  let step = ''; const at = (name, a, b) => { step = name; return f => say({ at: a + (b - a) * min(1, f), step }); }, V = new URL('../../vendor/onnxruntime/', import.meta.url).href;
  // ---- the networks come first: without them there is no point in the rest ----
  let got = 0; const load = at('load', 0, .15), add = n => { got += n; load(got / 30.96e6); say({ got }); }, [find, sface, dlib, others] = await Promise.all(['yunet.onnx', L.NETS.sface.file, L.NETS.dlib.file, 'strangers.json'].map(f => get(`${base}likeness/${f}`, add))), models = { sface, dlib };
  // ---- the photo, and how the head stands in it ----
  const P = await import('./person.js'), D = await import('./detect.js'), S = await import('./segment.js'), F = await import('./fit.js'), X = await import('../core/math.js'); let photo; try { await file.slice(0, 16).arrayBuffer(); photo = await P.readPhoto(file); } catch (e) { throw wrong('unreadable', String(e)); }
  if (!fit) { const tell = at('find', .15, .3), all = await P.standing(file, { base, onProgress: tell }), { a } = await F.body(base), on = Array.from(a.headToGeo).filter(v => a.headFade[v] > .999), far = all.map(x => between(x.fit.base, p.base, on)), k = far.indexOf(min(...far)); if (!all.length) throw wrong('no-face'); if (!(far[k] < SAME)) throw wrong('other', far.map(v => (v * 1e3).toFixed(2)).join()); fit = P.essence(all[k].fit); which = all[k].which; }
  if (photo.width !== fit.size[0] || photo.height !== fit.size[1]) throw wrong('other', 'another size');
  // ---- the person, drawn as they stand in the photo ----
  let tell = at('person', .3, .4); tell(0); const [{ Engine }, { assemble }, { blobTexture }] = await Promise.all([import('../core/renderer.js'), import('../assemble.js'), import('../people.js')]); let e; try { e = new Engine(new OffscreenCanvas(256, 256), { base }); } catch (x) { throw wrong('browser', String(x)); } let away = false; e.canvas.addEventListener('webglcontextlost', () => { away = true; });
  await assemble(e, { only: MODULES }); tell(.3); const lost = Object.keys(e.failed); if (lost.length) throw wrong('network', `${lost}: ${e.failed[lost[0]]}`);
  const H = e.human, { face = {}, body = {}, acting, ...rest } = p.params, q = stage(e, X, F, { ahead: 0 /* the picture on the page has to wait for one pass at most */ }), G = await q.head(), B = await q.body(), r = { ...F.rebuild(G, B, fit), fit }; r.base0 = r.base; r.fit = { ...fit, posed: r.posed }; for (const k in body) H.setBody(k, body[k] || 0);
  delete rest.clothes?.moving; e.set(rest); Object.assign(e.params.clothes, { bottom: 'none', shoes: 'none' }); const tex = { albedo: await blobTexture(e.gl, p.albedo, true), relief: await blobTexture(e.gl, p.relief, false) }, who = { id: 'my-', local: true, params: p.params, base: p.base, joints: p.joints, eyes: p.eyes, tex }; H.setPerson(who); for (const k of e.moduleOrder) await e[k].setPerson?.(who); tell(.7);
  q.strike(null); await e.settled(600000); await whole(e); let s = await q.stand(r); tell(1);
  const C = q.lookFrom(s.eye, s.centre, VIEW.span), l = q.lens(C, VIEW.size); await q.check(r, s, l, q.drawn());
  if (Object.values(face).some(v => v)) { q.strike(null); for (const k in face) H.setFace(k, face[k] || 0); await e.settled(600000); q.strike(s); await q.calm(); } // what the visitor changed comes on top of how the head stands: their nose is judged, not the pose
  tell = at('photo', .4, .5); tell(0); const pos = q.drawn(), ph = warp(photo, fit.K, s.W, l, VIEW.size), mp = await look(ph, D, S, { base }); photo = null; D.release(); if (!mp) throw wrong('no-face', 'photo'); tell(.5);
  const m = await q.draw(C, pos, await q.light({ pos, s, L: l, ph, seen: mp }), { density: ph.density, tell: at('draw', .5, .85) }); if (away || e.gl.isContextLost()) throw wrong('memory', 'context lost'); if (!(max(...m.gain) < 10)) throw wrong('black', m.gain.join()); // for sound skin of any tone it lies between 0.3 and 2.5
  const mm = l.f / (1000 * C.dist), strands = m.exact.data; e.gl.getExtension('WEBGL_lose_context')?.loseContext(); e = null;
  // ---- the comparison ----
  tell = at('compare', .85, 1); tell(0); const pr = await look(m.im, D, S, { base }); D.release(); if (!pr) throw wrong('no-face', 'person'); tell(.4);
  const ort = await import(V + 'ort.wasm.min.mjs'), W = ort.env.wasm; W.numThreads = 1; W.wasmPaths = { mjs: V + 'ort-wasm-simd-threaded.mjs' }; W.wasmBinary = await get(V + 'ort-wasm-simd-threaded.wasm'); ort.env.logLevel = 'error';
  const seek = await L.finder(ort, new Uint8Array(find)), a = {}, b = {}, sim = {}, fa = await seek(ph), fb = await seek(m.im); if (!fa || !fb) throw wrong('no-face', fa ? 'person' : 'photo'); tell(.6);
  for (const k of L.APP) { const net = await L.matcher(ort, new Uint8Array(models[k]), L.NETS[k]); a[k] = await net(ph, fa.points); b[k] = await net(m.im, fb.points); sim[k] = L.similarity(a[k], b[k], L.NETS[k]); tell(k === 'dlib' ? .9 : .8); }
  const sum = Array.from(new Uint8Array(await crypto.subtle?.digest('SHA-256', await file.arrayBuffer()) || []), x => x.toString(16).padStart(2, '0')).join(''), z = L.strangers(a, L.unpack(JSON.parse(new TextDecoder().decode(others))), c => c.photo === sum && c.which === which), R = L.regions(JSON.parse(new TextDecoder().decode(await get(base + 'photo/points.json'))));
  const raw = L.measure({ picture: ph, face: mp.face, hair: mp.hair, points: mp.points }, { picture: m.im, face: pr.face, hair: pr.hair.map((v, i) => max(v, strands[i * 4 + 1] / 255)), points: pr.points }, ph.inside, R, mm), h = L.headline(raw, L.faceMatch(sim, z.zeros).percent), one = v => v == null ? null : round(v * 10) / 10;
  return { percent: one(h.percent), parts: Object.fromEntries(Object.entries(h.parts).map(([k, v]) => [k, one(v)])), rough: m.off >= .1, photo: { which, fit } };
}
/** Something that did not arrive must not become a low number: hair that was not grown, a top that is missing. */
async function whole(e) {
  const { SCALP, BEARD, scalpStyle, beardStyle } = await import('../hair/styles.js'), P = e.params, Y = e.hair.layers; if (SCALP[scalpStyle(P.hair.style)] && !Y.scalp || BEARD[beardStyle(P.beard.style)] && P.beard.density > 0 && !Y.beard) throw wrong('failed', 'the hair did not grow'); if (P.clothes.top !== 'none' && !e.clothes.worn.length) throw wrong('network', 'clothes');
}
/** What went wrong, in one word for the page. */
const short = /out of memory|allocat|bad_alloc|\bOOM\b|context lost/i, codeOf = e => { const t = `${e?.message} ${e?.cause?.message || ''} ${e?.cause?.cause?.message || ''}`; return short.test(t) || e?.code === 'memory' ? 'memory' : e?.code === 'model' || /fetch|import|load|network|^\w*Error: [45]\d\d /i.test(t) && !e?.code ? 'network' : ['network', 'unreadable', 'no-face', 'other', 'browser', 'black', 'pose', 'light'].includes(e?.code) ? e.code : 'failed'; };
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { setInterval(() => say({ alive: 1 }), 5000); self.onmessage = async ({ data }) => { try { say({ out: await run(data) }); } catch (e) { say({ code: codeOf(e), text: `${e?.stack || e} ${e?.cause?.stack || ''}` }); } }; say({ hello: 1 }); }
