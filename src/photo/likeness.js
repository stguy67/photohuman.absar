// How close is the person made from a photo to the photo? Everything the score is made of, for the browser and for tools/evaluate alike: find five points, cut out the face the way the networks learned it, compare, and put the raw values on one scale. docs/LIKENESS.md says what the number means.
// It compares two pictures that are handed to it and nothing else. The numbers a network makes of a face are biometric data: compare them, then let go of them; never keep or send a visitor's.
//   const find = await finder(ort, 'yunet.onnx'), net = await matcher(ort, 'sface16.onnx', NETS.sface), a = await net(photo, (await find(photo)).points), b = await net(person, (await find(person)).points); faceMatch({ sface: similarity(a, b, NETS.sface) })
// Pictures are { width, height, data: RGBA bytes }.
const { min, max, abs, hypot, sqrt, exp, log, floor, ceil, round } = Math;

// ---- the scale ----
const ARC = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]].map(p => p.map(v => v / 112)); // where eyes, tip of the nose and corners of the mouth lie in the 112 x 112 pictures nearly all face networks are trained on
/** The face matching networks. at: where the five points have to lie; hundred: how alike two different photos of one person are to this network on average, measured with the five points of finder() on 100 (SFace, dlib) and 60 (AuraFace) pairs of real press photos; zero: the same for a photo and somebody else's 3D person, used when there is no cohort. */
export const NETS = {
  sface: { name: 'SFace', file: 'sface16.onnx', side: 112, at: ARC, hundred: .65, zero: .13 },
  aura: { name: 'AuraFace', file: 'auraface8.onnx', side: 112, at: ARC, mean: 127.5, scale: 1 / 127.5, hundred: .59, zero: .1 },
  dlib: { name: 'dlib', file: 'dlib.onnx', side: 150, at: [[.22733, .22140], [.75281, .22123], [.490127, .515625], [.254149, .780233], [.726104, .780233]].map(p => p.map(v => (v + .25) / 1.5)), plain: true, hundred: .55, zero: .2 },
};
/** The parts of the headline. weight: share in it; hundred and zero: the raw value that counts as 100 % (as close as measuring gets) and as 0 % (the average other person). Fixed before the first run and not fitted to anybody's results; where they come from is in docs/LIKENESS.md. */
export const PARTS = {
  match: { name: 'Face match', weight: 40, unit: '%' },
  shape: { name: 'Face shape', weight: 10, hundred: .6, zero: 2.07, unit: 'mm' },
  features: { name: 'Eyes, brows, nose, mouth', weight: 15, hundred: .5, zero: 1.76, unit: 'mm' },
  hair: { name: 'Hair outline', weight: 14, hundred: .05, zero: .31, unit: 'of the outline differs' },
  haircolour: { name: 'Hair colour', weight: 6, hundred: 4, zero: 28, unit: 'Lab' },
  detail: { name: 'Lines and pores', weight: 7, hundred: .12, zero: .55, unit: 'log' },
};
/** No part may pull the headline down by more than this: worse than that is just wrong. */
export const FLOOR = -60;
const percent = (v, zero, hundred) => max(FLOOR, min(100, 100 * (v - zero) / (hundred - zero)));
/** Similarities { net: value } -> { percent, nets: { net: percent } }. zeros: how alike this photo is to other people's 3D persons on average, by network. */
export function faceMatch(sim, zeros = {}) { const nets = {}; let s = 0, n = 0; for (const k in sim) { nets[k] = percent(sim[k], zeros[k] ?? NETS[k].zero, NETS[k].hundred); s += nets[k]; n++; } return { percent: s / n, nets }; }
/** Raw values { shape: mm, ... } and the face match in % -> { percent, parts }. A part that is null could not be measured and is left out. A value that is not a number is an error, never a score. */
export function headline(raw, match) {
  const parts = { match }; for (const k in PARTS) if (k !== 'match' && raw[k] != null) parts[k] = percent(raw[k], PARTS[k].zero, PARTS[k].hundred); let s = 0, w = 0; for (const k in parts) { if (!Number.isFinite(parts[k])) throw new Error(`the part ${k} has no value`); s += parts[k] * PARTS[k].weight; w += PARTS[k].weight; } return { percent: max(0, min(100, s / w)), parts };
}

// ---- face matching ----
/** Similarity (turn, scale, shift) that takes the points p closest to q: [a, b, tx, ty], x' = a x - b y + tx, y' = b x + a y + ty. */
export function place(p, q) { let mx = 0, my = 0, nx = 0, ny = 0, a = 0, b = 0, d = 0; const n = p.length; p.forEach(([x, y], i) => { mx += x / n; my += y / n; nx += q[i][0] / n; ny += q[i][1] / n; }); p.forEach(([x, y], i) => { x -= mx; y -= my; const u = q[i][0] - nx, v = q[i][1] - ny; a += x * u + y * v; b += x * v - y * u; d += x * x + y * y; }); a /= d; b /= d; return [a, b, nx - a * mx + b * my, ny - b * mx - a * my]; }
/** The aligned face as a 1 x 3 x side x side tensor, RGB. Large faces are halved first (means of 2^k x 2^k pixels), so that nothing aliases. */
export function chip({ width: W, height: H, data }, points, { side, at, mean = 0, scale = 1 }) {
  const [a, b, tx, ty] = place(points, at.map(p => p.map(v => v * side))), s2 = a * a + b * b; let k = 1; while (sqrt(s2) * k < .5) k *= 2; const w = max(1, W / k | 0), h = max(1, H / k | 0), out = new Float32Array(3 * side * side), mem = new Map();
  const px = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return [0, 0, 0]; const i = y * w + x; let c = mem.get(i); if (!c) { c = [0, 0, 0]; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const o = ((y * k + v) * W + x * k + u) * 4; c[0] += data[o]; c[1] += data[o + 1]; c[2] += data[o + 2]; } c = c.map(v => v / k / k); mem.set(i, c); } return c; };
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const u = x - tx, v = y - ty, X = ((a * u + b * v) / s2 + .5) / k - .5, Y = ((a * v - b * u) / s2 + .5) / k - .5, i = floor(X), j = floor(Y), f = X - i, g = Y - j, A = px(i, j), B = px(i + 1, j), C = px(i, j + 1), D = px(i + 1, j + 1); for (let c = 0; c < 3; c++) out[c * side * side + y * side + x] = ((A[c] * (1 - f) + B[c] * f) * (1 - g) + (C[c] * (1 - f) + D[c] * f) * g - mean) * scale; }
  return out;
}
const session = (ort, model) => ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
/** Network -> function (picture, five points) that answers what the network makes of the face. model: address or bytes. */
export async function matcher(ort, model, net) { const s = await session(ort, model); return async (picture, points) => { const n = net.side, r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', chip(picture, points, net), [1, 3, n, n]) }), e = Float32Array.from(r[s.outputNames[0]].data), l = net.plain ? 1 : hypot(...e); if (!(l > 0) || !e.every(Number.isFinite)) throw new Error(net.name + ' gave no answer'); return e.map(v => v / l); }; }
/** How alike two faces are to a network: the cosine; for dlib, which was made for distances, 1 - distance, so that more alike is always more. */
export const similarity = (e, f, net) => net.plain ? 1 - hypot(...e.map((v, i) => v - f[i])) : e.reduce((s, v, i) => s + v * f[i], 0);
/** YuNet, the finder OpenCV pairs with SFace -> function (picture) that answers the most certain large face { points: [[x, y] x 5], box, score }, or null. Points: eye, eye, tip of the nose, corner, corner of the mouth, the one on the left of the picture first. */
export async function finder(ort, model) {
  const s = await session(ort, model), N = 640; return async ({ width: w, height: h, data }) => {
    let best = null; for (const side of [640, 320]) { // it likes faces of 10 to 300 pixels, so a large one is looked for in a smaller picture too
      const k = min(1, side / max(w, h)), W = round(w * k), H = round(h * k), x = new Float32Array(3 * N * N); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x0 = floor(i / k), x1 = max(x0 + 1, min(w, floor((i + 1) / k))), y0 = floor(j / k), y1 = max(y0 + 1, min(h, floor((j + 1) / k))), c = [0, 0, 0]; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) for (let q = 0; q < 3; q++) c[q] += data[(v * w + u) * 4 + q]; const n = (x1 - x0) * (y1 - y0); for (let q = 0; q < 3; q++) x[q * N * N + j * N + i] = c[2 - q] / n; }
      const o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }); for (const t of [8, 16, 32]) { const [c, b, d, p] = ['cls', 'obj', 'bbox', 'kps'].map(q => o[`${q}_${t}`].data), n = N / t; for (let i = 0; i < n * n; i++) { const score = sqrt(max(0, min(1, c[i])) * max(0, min(1, b[i]))); if (score < .6) continue; const X = i % n, Y = floor(i / n), bw = exp(d[i * 4 + 2]) * t / k, bh = exp(d[i * 4 + 3]) * t / k, size = bw * bh * score; if (!best || size > best.size) best = { size, score, box: [(X + d[i * 4]) * t / k - bw / 2, (Y + d[i * 4 + 1]) * t / k - bh / 2, bw, bh], points: [0, 1, 2, 3, 4].map(q => [(X + p[i * 10 + q * 2]) * t / k, (Y + p[i * 10 + q * 2 + 1]) * t / k]) }; } }
      if (best) return best;
    } return null;
  };
}

// ---- what these networks hardly see: shape, hair, fine lines ----
/** Which of the 729 points of the app's landmark network belong to what; I: assets/photo/points.json. */
export function regions(I) { const t = I.tpl, on = f => Array.from({ length: t.length / 3 }, (_, i) => i).filter(i => +I.face[i] && f(abs(t[i * 3]), t[i * 3 + 1])); return { face: on(() => true), eyes: on((x, y) => abs(y - .297) < .014 && x > .012 && x < .055), brows: on((x, y) => y > .311 && y < .334 && x > .008 && x < .06), nose: on((x, y) => y > .245 && y < .3 && x < .022), mouth: on((x, y) => y > .215 && y < .242 && x < .034), left: i => t[i * 3] >= 0 }; }
const at = (p, L) => L.map(i => [p[i * 2], p[i * 2 + 1]]), rms = L => sqrt(L.reduce((s, v) => s + v * v, 0) / L.length);
/** Points of photo and person (x, y, x, y, ...), laid over each other by shift, turn and scale -> how far apart they lie, in mm. */
export function apart(p, q, R, pxPerMm) { const [a, b, tx, ty] = place(at(q, R.face), at(p, R.face)), d = i => hypot(a * q[i * 2] - b * q[i * 2 + 1] + tx - p[i * 2], b * q[i * 2] + a * q[i * 2 + 1] + ty - p[i * 2 + 1]) / pxPerMm, f = ['eyes', 'brows', 'nose', 'mouth'].map(k => rms(R[k].map(d))); return { shape: rms(R.face.map(d)), features: f.reduce((s, v) => s + v) / 4 }; }
/** Smallest convex outline round some points, filled: 1 inside. */
function hull(P, w, h) { P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = L => { const o = []; for (const p of L) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (p[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (p[0] - o.at(-2)[0]) <= 0) o.pop(); o.push(p); } o.pop(); return o; }, H = [...half(P), ...half(P.reverse())], m = new Uint8Array(w * h), Y = H.map(p => p[1]); for (let y = max(0, ceil(min(...Y))); y <= min(h - 1, max(...Y)); y++) { let a = 1e9, b = -1e9; H.forEach((p, i) => { const q = H[(i + 1) % H.length]; if ((p[1] <= y) !== (q[1] <= y)) { const x = p[0] + (y - p[1]) / (q[1] - p[1]) * (q[0] - p[0]); a = min(a, x); b = max(b, x); } }); for (let x = max(0, round(a)); x <= min(w - 1, round(b)); x++) m[y * w + x] = 1; } return m; }
const lin = v => { v /= 255; return v < .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }, LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i)), cube = v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
/** CIE Lab of one pixel. */
const lab = (d, i) => { const r = LIN[d[i]], g = LIN[d[i + 1]], b = LIN[d[i + 2]], x = cube((.412453 * r + .35758 * g + .180423 * b) / .950456), y = cube(.212671 * r + .71516 * g + .072169 * b), z = cube((.019334 * r + .119193 * g + .950227 * b) / 1.088754); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
const median = L => { const s = Float32Array.from(L).sort(), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
/** Hair of photo and person, { picture, hair, face: masks 0..1, points } each; inside: which part of the picture the photo covers. Answers the share of the outline that differs and the distance of the two colours (null when neither has hair). Beard and brows are not counted, nor anything below the chin, where our own clothes begin. */
export function hairApart(A, B, inside, R) {
  const { width: w, height: h } = A.picture, P = at(A.points, R.face), Q = at(B.points, R.face), mean = (L, c) => L.reduce((s, p) => s + p[c], 0) / L.length, dx = round(mean(Q, 0) - mean(P, 0)), dy = round(mean(Q, 1) - mean(P, 1)), end = min(h - 1, floor(max(...P.map(p => p[1])) + .02 * h)), mid = [mean(P, 0), mean(at(A.points, R.nose), 1)], shut = hull(P, w, h), jaw = hull(P.filter(p => p[1] > mid[1]).map(p => [mid[0] + 1.3 * (p[0] - mid[0]), mid[1] + 1.3 * (p[1] - mid[1])]), w, h); let d = 0, all = 0, na = 0, nb = 0; const ca = [[], [], []], cb = [[], [], []], put = (c, v) => c.forEach((L, k) => L.push(v[k]));
  for (let y = 0; y < end; y++) for (let x = 0; x < w; x++) { const i = y * w + x, X = x + dx, Y = y + dy, j = X >= 0 && Y >= 0 && X < w && Y < h ? Y * w + X : -1; if (inside[i] < .5) continue; if (shut[i] || jaw[i]) { all += A.face[i]; continue; } /* the face itself, and round the jaw where a beard may stand out */ const a = A.hair[i], b = j < 0 ? 0 : B.hair[j]; d += abs(a - b); all += max(a, b) + A.face[i]; if (a > .8) { na++; put(ca, lab(A.picture.data, i * 4)); } if (b > .8) { nb++; put(cb, lab(B.picture.data, j * 4)); } }
  const least = .012 * w * h, one = na > least, two = nb > least; return { hair: d / all, haircolour: !one && !two ? null : one !== two ? 45 : hypot(...[0, 1, 2].map(k => median(ca[k]) - median(cb[k]))) };
}
/** Gaussian blur of a w x h plane, mirrored at the borders. */
function blur(a, w, h, s) { const r = ceil(4 * s), k = Array.from({ length: 2 * r + 1 }, (_, i) => exp(-((i - r) ** 2) / 2 / s / s)), n = k.reduce((x, y) => x + y), run = (a, step, len, other, jump) => { const o = new Float32Array(a.length); for (let y = 0; y < other; y++) for (let x = 0; x < len; x++) { let t = 0; for (let i = -r; i <= r; i++) { let q = abs(x + i); if (q >= len) q = 2 * len - 2 - q; t += k[i + r] * a[y * jump + q * step]; } o[y * jump + x * step] = t / n; } return o; }; return run(run(a, 1, w, h, w), w, h, w, 1); }
/** How much goes on in plain skin at three sizes, from pores (0.7 mm) to folds (7 mm): log of the contrast in each. */
export function skinDetail({ picture, face, points }, R, pxPerMm) {
  const { width: w, height: h, data } = picture, shut = new Uint8Array(w * h), side = (L, s) => at(points, L.filter(i => R.left(i) === s)), n = w * h; for (const m of [hull(side(R.eyes, true), w, h), hull(side(R.eyes, false), w, h), hull(side(R.brows, true), w, h), hull(side(R.brows, false), w, h), hull(at(points, R.mouth), w, h)]) for (let i = 0; i < n; i++) if (m[i]) for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) shut[min(n - 1, max(0, i + v * w + u))] = 1;
  const on = Float32Array.from({ length: n }, (_, i) => face[i] > .85 && !shut[i] ? 1 : 0), L = Float32Array.from(on, (v, i) => v * log(max(lab(data, i * 4)[0], 3))); let m = 0; for (const v of on) m += v; if (m < 400) return null; const G = {}; for (const s of [.7, 1.5, 3.2, 7]) { const a = blur(L, w, h, s * pxPerMm), b = blur(on, w, h, s * pxPerMm); G[s] = a.map((v, i) => v / (b[i] + 1e-3)); }
  return [[.7, 1.5], [1.5, 3.2], [3.2, 7]].map(([a, b]) => { let s = 0, q = 0; for (let i = 0; i < n; i++) if (on[i]) { const v = G[a][i] - G[b][i]; s += v; q += v * v; } return log(sqrt(max(0, q / m - (s / m) ** 2)) + 2e-3); });
}
/** Everything but the face match: photo and person as { picture, face, hair, points }. */
export function measure(A, B, inside, R, pxPerMm) { const a = skinDetail(A, R, pxPerMm), b = skinDetail(B, R, pxPerMm); return { ...apart(A.points, B.points, R, pxPerMm), ...hairApart(A, B, inside, R), detail: a && b ? a.reduce((s, v, i) => s + abs(v - b[i]), 0) / 3 : null }; }
