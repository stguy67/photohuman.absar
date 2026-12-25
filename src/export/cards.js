// Hair for programs that know nothing about hair: a share of the strands becomes narrow strips with a picture of many hairs on them. Brows and lashes stay single hairs, a little wider than real ones.
// Shape and colour come from the app's own strand shader, so length, curl, grey, dye and dark gaps between locks arrive as they are.
import { target, freeTarget, fullscreen } from '../core/gl.js';
import { uniformsOf, lookOf } from '../hair/hair.js';
import { evenLight } from './bake.js';
const { min, max, abs, hypot, round, floor, ceil, sqrt, sin, cos, PI } = Math, clamp = (x, a = 0, b = 1) => min(b, max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, hash = n => { let x = Math.imul(n ^ n >>> 16, 0x7feb352d); x = Math.imul(x ^ x >>> 15, 0x846ca68b); return ((x ^ x >>> 16) >>> 8) / 16777216; };
export const SHEET = 1024; const COLS = 16, CW = SHEET / COLS;
/** How each kind is made. cards: at most so many, rows: most points along one, wide: times the distance between neighbours, solid: hairs without a picture. */
const MAKE = { scalp: { verts: 64000, wide: 2.7, y: [0, 768], tones: 8 }, beard: { verts: 20000, rows: 3, wide: 1.25, y: [768, 992], tones: 8 }, brows: { verts: 6400, rows: 4, solid: true, y: [992, 1008], tones: 8 }, lashes: { verts: 3600, rows: 5, solid: true, y: [1008, 1024], tones: 2 } };

/** Points of m strands of a layer, from number `first` on, as they stand now, K per strand: {P: xyz + half width, C: colour in even light}. dark: an empty sky for mirror images; without it no colours. */
function strands(engine, L, first, m, dark) {
  if (dark) evenLight(engine, true); const h = engine.hair, gl = engine.gl, P = engine.params, r0 = floor(first / L.per), rows = ceil((first + m) / L.per), rt = target(gl, 2048, rows, ['RGBA32F', 'RGBA16F', 'RGBA16F']), lk = lookOf(P, L);
  fullscreen(gl, h.pStrand, rt, { ...engine.shared(), ...(dark ? { tEnvSpec: dark } : {}), tPts: L.pts, tA: L.A, tB: L.B, tVol: h.vol || engine.dummy3D, tSim: h.zero, tSimPrev: h.zero, uLay: [L.K, L.per, first + m, L.kind], uLod: [1, 1, 1, L.taper], uMore: L.more, ...uniformsOf(P, L.kind, engine.skin?.look?.melanin), uLook: lk.look, uLeak: lk.leak, uSimOn: [0, 1, 1, 1], tSdfH: engine.dummy3D, tSdfB: engine.dummy3D, uDens: h.dens });
  const get = k => { const a = new Float32Array(2048 * (rows - r0) * 4), o = new Float32Array(m * L.K * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fb); gl.readBuffer(gl.COLOR_ATTACHMENT0 + k); gl.readPixels(0, r0, 2048, rows - r0, gl.RGBA, gl.FLOAT, a); gl.readBuffer(gl.COLOR_ATTACHMENT0); for (let i = 0; i < m; i++) { const id = first + i, q = ((floor(id / L.per) - r0) * 2048 + id % L.per * L.K) * 4; o.set(a.subarray(q, q + L.K * 4), i * L.K * 4); } return o; };
  const out = { P: get(0), C: dark ? get(1) : null }; gl.bindFramebuffer(gl.FRAMEBUFFER, null); freeTarget(gl, rt); return out;
}

/** One kind of hair. centre: middle of the head, for the direction away from it. Returns null when there is none, or {name, idx, N, U, shape(): positions in the present expression, tones, ...}. */
export function grow(engine, name, centre, dark) {
  const L = engine.hair?.layers?.[name], M = MAKE[name]; if (!L || !L.n || L.grown === 0 || L.meanLen < .0022) return null; const K = L.K, first = L.n - L.fine > 40 ? L.fine : 0, free = L.n - first;
  const s0 = strands(engine, L, first, min(free, 400)).P, tight = curl(s0, K); // springs too tight for a strip are drawn on it instead, and the strip follows their middle line
  const rows = M.rows || clamp(round(max(L.meanLen / .022, tight.drawn ? 0 : tight.turn * (K - 1) / .5)) + 3, 4, 20) /* enough points for every turn of a curl */, n = min(free, floor(M.verts / (rows * 2))), A = strands(engine, L, first, n, dark), still = mids(A.P, n, K, tight.drawn ? tight.span : 0);
  // distance between neighbours: area the roots cover, from how far apart a few of them are
  let near = 0, cnt = 0; for (let i = 0; i < min(n, 220); i++) { let a = 9, b = 9, c = 9; for (let j = 0; j < n; j++) if (j !== i) { const d = hypot(A.P[i * K * 4] - A.P[j * K * 4], A.P[i * K * 4 + 1] - A.P[j * K * 4 + 1], A.P[i * K * 4 + 2] - A.P[j * K * 4 + 2]); if (d < a) { c = b; b = a; a = d; } else if (d < b) { c = b; b = d; } else if (d < c) c = d; } near += c; cnt++; } near = near / cnt * 1.05;
  const own = Float32Array.from({ length: n }, (_, i) => { let s = 0; for (let k = 0; k < K; k++) { const o = (i * K + k) * 4; s += .2126 * A.C[o] + .7152 * A.C[o + 1] + .0722 * A.C[o + 2]; } return sqrt(s / K); }), lum = own.slice(); // brightness; a strip stands for many hairs, so it takes the mean of its surroundings
  // strips at the edge of the hair are narrower, or the hairline would show their ends as steps: there all neighbours are on one side
  const slim = new Float32Array(n).fill(1); if (!M.solid) { const R = near * 2.6, at = (i, c) => A.P[i * K * 4 + c]; for (let i = 0; i < n; i++) { const m = [0, 0, 0]; let c = 0, l = 0; for (let j = 0; j < n; j++) { const x = at(j, 0) - at(i, 0); if (x > R || x < -R) continue; const y = at(j, 1) - at(i, 1), z = at(j, 2) - at(i, 2); if (x * x + y * y + z * z < R * R) { m[0] += x; m[1] += y; m[2] += z; l += own[j]; c++; } } lum[i] = l / c * .8 + own[i] * .2; slim[i] = 1 - .62 * smooth(.2, .42, hypot(...m) / c / R); } }
  const width = M.solid ? 0 : clamp(min(near * M.wide, max(.0024, L.meanLen * .2)), .0016, .011) * (tight.drawn ? 1.25 : 1), more = M.solid ? clamp(sqrt(free / n), 1, 2.2) * (name === 'lashes' ? 1.25 : 1.5) : 1;
  // colours: strands sorted by brightness into a few tones, each a ramp from root to tip
  const T = M.tones, RAMP = 8, ord = Array.from({ length: n }, (_, i) => i); ord.sort((a, b) => lum[a] - lum[b]);
  const tone = new Uint8Array(n), ramp = new Float32Array(T * RAMP * 3), w = new Float32Array(T * RAMP); ord.forEach((i, r) => { const t = tone[i] = min(T - 1, floor(r / n * T)); for (let k = 0; k < K; k++) { const o = (i * K + k) * 4, q = t * RAMP + min(RAMP - 1, floor(k / K * RAMP)); w[q]++; for (let c = 0; c < 3; c++) ramp[q * 3 + c] += A.C[o + c]; } }); for (let q = 0; q < w.length; q++) for (let c = 0; c < 3; c++) ramp[q * 3 + c] /= w[q] || 1;
  // strips: both faces of each are there with the same normals, so no program turns them dark from behind
  const V = n * rows * 2, idx = new Uint32Array(n * (rows - 1) * 12), N = new Float32Array(V * 3), U = new Float32Array(V * 2), part = r => (r / (rows - 1)) ** (M.solid ? 1 : 1.3) /* closer together at the root, where hair bends around the head */, at = (i, r) => min(K - 1, part(r) * (K - 1)); let q = 0;
  for (let i = 0; i < n; i++) for (let r = 0; r + 1 < rows; r++) { const a = (i * rows + r) * 2; idx.set([a, a + 1, a + 3, a, a + 3, a + 2, a, a + 3, a + 1, a, a + 2, a + 3], q); q += 12; }
  const place = (P, X, first_) => {
    for (let i = 0; i < n; i++) {
      const roll = M.solid ? 0 : (hash(i * 7 + 3) - .5) * (tight.up ? PI : 1.0), cr = cos(roll), sr = sin(roll), flip = hash(i * 7 + 5) < .5; let px = 0, py = 0, pz = 0;
      for (let r = 0; r < rows; r++) {
        const p = pick(P, i, K, at(i, r)), a = pick(P, i, K, max(0, at(i, r) - .7)), b = pick(P, i, K, min(K - 1, at(i, r) + .7)); let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...t) || 1; t = t.map(x => x / l);
        const dy = p[1] - centre[1]; let o = name === 'lashes' ? [0, 1, .3] : [p[0] - centre[0], dy > 0 ? dy : dy * .12, p[2] - centre[2]]; l = hypot(...o) || 1; o = o.map(x => x / l);
        let u = [t[1] * o[2] - t[2] * o[1], t[2] * o[0] - t[0] * o[2], t[0] * o[1] - t[1] * o[0]]; l = hypot(...u); if (l < .15) u = r ? [px, py, pz] : [t[2], 0, -t[0] + 1e-3]; l = hypot(...u) || 1; u = u.map(x => x / l); if (r && u[0] * px + u[1] * py + u[2] * pz < 0) u = u.map(x => -x); [px, py, pz] = u;
        const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], d = u.map((x, c) => x * cr + v[c] * sr), s = part(r), half = M.solid ? P[(i * K + round(at(i, r))) * 4 + 3] * more : width * .5 * slim[i] * (.8 + .4 * hash(i * 7 + 6)) * (.72 + .56 * sin(PI * min(1, .15 + .75 * s))) * (1 - .5 * smooth(.5, 1, s)), j = (i * rows + r) * 2;
        for (let c = 0; c < 3; c++) { X[j * 3 + c] = p[c] - d[c] * half; X[j * 3 + 3 + c] = p[c] + d[c] * half; } if (!first_) continue;
        // light meets a lock like a rounded surface that faces away from the head, a little across the strip as well
        const k = (o[0] * t[0] + o[1] * t[1] + o[2] * t[2]) * (tight.up ? .25 : L.meanLen < .06 ? .35 : .8); for (const e of [-1, 1]) { const nn = o.map((x, c) => x - t[c] * k + d[c] * e * (M.solid ? 0 : .28)), m = hypot(...nn) || 1; for (let c = 0; c < 3; c++) N[(j + (e > 0)) * 3 + c] = nn[c] / m; }
        const sheet = M.solid ? [0, 1] : [flip ? 1 : 0, flip ? 0 : 1], col = M.solid ? tone[i] * 2 + 1 : tone[i] * 2 + (slim[i] < .75 || hash(i * 7 + 4) < .22 ? 1 : 0), y0 = M.y[0] + 3, y1 = M.y[1] - 3; for (let e = 0; e < 2; e++) { U[(j + e) * 2] = M.solid ? (col * CW + (e ? 6 : -6)) / SHEET : (col * CW + 1.5 + sheet[e] * (CW - 3)) / SHEET; U[(j + e) * 2 + 1] = (y0 + s * (y1 - y0)) / SHEET; }
      }
    }
  };
  const X = new Float32Array(V * 3); place(still, X, true);
  let mean = 0, dev = 0; for (const v of own) mean += v * v / n; for (const v of own) dev += (v * v - mean) ** 2 / n;
  return { name, idx, X, N, U, ramp, tones: T, RAMP, tight, n, rows, width, solid: !!M.solid, short: L.meanLen < .07, late: min(.16, .012 / L.meanLen), spread: clamp(sqrt(dev) / (mean || 1), .22, .75), shape() { const Y = new Float32Array(V * 3); place(mids(strands(engine, L, first, n).P, n, K, tight.drawn ? tight.span : 0), Y, false); return Y; } };
}
const pick = (P, i, K, t) => { const k = min(K - 2, floor(t)), f = t - k, a = (i * K + k) * 4, b = a + 4; return [P[a] + (P[b] - P[a]) * f, P[a + 1] + (P[b + 1] - P[a + 1]) * f, P[a + 2] + (P[b + 2] - P[a + 2]) * f]; };
/** How curly: r radius (m), turn: radians per point, span: points per turn, drawn: too tight for a strip, up: stands off the head instead of lying on it. */
function curl(P, K) {
  const n = P.length / 4 / K; let turn = 0, len = 0, c = 0, up = 0; for (let i = 0; i < n; i++) { let q = null; for (let k = 0; k + 1 < K; k++) { const o = (i * K + k) * 4, d = [P[o + 4] - P[o], P[o + 5] - P[o + 1], P[o + 6] - P[o + 2]], l = hypot(...d); if (l < 1e-6) { q = null; continue; } if (q) { turn += Math.acos(clamp((d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / l / q[3], -1, 1)); len += l; c++; } q = [...d, l]; } }
  turn /= c || 1; len /= c || 1; const r = turn > .02 ? len / turn : 1, span = turn > .02 ? 2 * PI / turn : 99, drawn = r < .0042 && turn > .45; for (let i = 0; i < n; i++) { const a = i * K * 4, b = a + (K - 1) * 4, d = [0, 1, 2].map(e => P[b + e] - P[a + e]), l = hypot(...d) || 1, o = [P[a], P[a + 1] - 1.62, P[a + 2]], m = hypot(...o) || 1; up += (d[0] * o[0] + d[1] * o[1] + d[2] * o[2]) / l / m; } return { r, turn, span, drawn, up: drawn && up / n > .55 };
}
/** The middle line of each curl, or the strands themselves. */
function mids(P, n, K, span) {
  if (!span) return P; const w = max(1, round(span / 2)), O = P.slice(); for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) { const r = min(w, k, K - 1 - k), o = (i * K + k) * 4; let c = 0; const s = [0, 0, 0]; for (let j = k - r; j <= k + r; j++) { const q = (i * K + j) * 4; for (let e = 0; e < 3; e++) s[e] += P[q + e]; c++; } for (let e = 0; e < 3; e++) O[o + e] = s[e] / c; } return O;
}

/** The picture all strips share: columns of hairs in every tone (two for each: full, and thin for the edges), a lighter and darker hair here and there, thinner towards the tips. Returns RGBA, top row first. */
export function sheet(layers) {
  const S = SHEET, px = new Uint8Array(S * S * 4), enc = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
  for (const L of layers) {
    const [y0, y1] = MAKE[L.name].y, H = y1 - y0, col = (t, s, c) => { const x = clamp(s) * (L.RAMP - 1), k = min(L.RAMP - 2, floor(x)), f = x - k, o = (t * L.RAMP + k) * 3 + c; return L.ramp[o] * (1 - f) + L.ramp[o + 3] * f; };
    for (let x = 0; x < COLS; x++) {
      const t = min(L.tones - 1, x >> 1), wisp = !L.solid && x & 1; /* every second column has few hairs that start one by one, for the edge of the hair */ for (let y = y0; y < y1; y++) for (let i = 0; i < CW; i++) { const o = (y * S + x * CW + i) * 4; for (let c = 0; c < 3; c++) px[o + c] = round(enc(col(t, (y - y0) / H, c) * (L.solid ? .8 : .6)) * 255); px[o + 3] = L.solid ? 255 : 0; } if (L.solid) continue;
      const few = L.short && !L.tight.drawn ? L.name === 'beard' ? 5 : 8 : 0 /* on short strips fine hairs would blur into one leaf */, hairs = (few || (L.tight.drawn ? 13 : 20)) * (wisp ? .55 : 1) | 0, turns = L.tight.drawn ? clamp(L.width ? H / CW * .55 : 6, 3, 9) : 0; for (let h = 0; h < hairs; h++) { // each hair a soft line, later ones over earlier ones
        const id = x * 131 + h * 17 + L.name.length * 997, r = q => hash(id * 11 + q), at = (h + .5) / hairs * (CW - 10) + 5 + (r(1) - .5) * 5, end = h % 4 === 0 ? 1 : (few ? .55 : .68) + (few ? .45 : .34) * r(2), light = max(.2, 1 + L.spread * 2 * (r(3) - .5)), wide = (L.tight.drawn ? 1.5 : few ? 1.1 + 6 / few : 1.35) + r(4) * .9, sway = (r(5) - .5) * 5, ph = r(6) * 6.28, from = wisp ? L.late * r(9) ** 1.7 : .2 * L.late * r(9) ** 1.5, amp = L.tight.drawn ? CW * (.13 + .1 * r(7)) : .8 + r(7) * 1.4, freq = L.tight.drawn ? turns * (.85 + .3 * r(8)) : 1 + 2.5 * r(8);
        for (let y = floor(from * H); y < H; y++) { const s = y / H; if (s > end) break; const m = clamp(at, 6, CW - 6), cx = L.tight.drawn ? m + (CW / 2 - m) * .35 + amp * sin(ph + 2 * PI * freq * s) : at + (CW / 2 - at) * .45 * s * s + sway * s * s + amp * sin(ph + 2 * PI * freq * s), thin = wide * (1 - .55 * smooth(end * .6, end, s)) * (.35 + .65 * smooth(from, from + .03, s)), steep = L.tight.drawn ? sqrt(1 + (amp * 2 * PI * freq / H * cos(ph + 2 * PI * freq * s)) ** 2) : 1;
          for (let i = max(1, floor(cx - thin * steep - 1)); i <= min(CW - 2, ceil(cx + thin * steep + 1)); i++) { const d = abs(i + .5 - cx) / steep, a = clamp(thin - d + .5); if (a <= 0) continue; const o = ((y0 + y) * S + x * CW + i) * 4, k = light * (1.06 - .32 * (d / (thin + .5)) ** 2), deep = .55 + .45 * smooth(0, .45, s) /* less light reaches the roots */; for (let c = 0; c < 3; c++) px[o + c] = round(px[o + c] + (enc(min(1, col(t, s, c) * k * deep)) * 255 - px[o + c]) * a); px[o + 3] = max(px[o + 3], round(a * 255)); } } }
    }
  }
  return px;
}
/** How much of a point of long hair follows the head: below the chin it lies on the shoulders and stays there. */
export const follows = (y, H) => { const j = H.joints, m = H.jointIndex, n = j[m.neck * 3 + 1], h = j[m.head * 3 + 1]; return smooth(n - .09, h - .045, y); };
