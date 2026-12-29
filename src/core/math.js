// Column-major 4x4 matrices in Float32Array(16); vectors are plain arrays or typed arrays.
export const DEG = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const ident = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function mul(a, b, o = new Float32Array(16)) {
  const r = o === a || o === b ? new Float32Array(16) : o;
  for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++)
    r[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3];
  if (r !== o) o.set(r); return o;
}
export function invert(m) {
  const a = m, o = new Float32Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5],
    b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6], b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12],
    b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; d = 1 / d;
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
export function perspective(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); }
export function ortho(l, r, b, t, n, f) { return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]); }
export function lookAt(e, c, u = [0, 1, 0]) {
  const z = norm(sub(e, c)); let x = cross(u, z); if (len(x) < 1e-5) x = [1, 0, 0]; x = norm(x); const y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
}
export const xform = (m, p, w = 1) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * w, m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * w, m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * w];
/** Rotation from axis-angle vector (radians) about pivot p. */
export function rotAbout(r, p, o = new Float32Array(16)) {
  const a = Math.hypot(r[0], r[1], r[2]); let x = 1, y = 0, z = 0, s = 0, c = 1;
  if (a > 1e-7) { x = r[0] / a; y = r[1] / a; z = r[2] / a; s = Math.sin(a); c = Math.cos(a); }
  const t = 1 - c;
  o[0] = t * x * x + c; o[1] = t * x * y + s * z; o[2] = t * x * z - s * y; o[3] = 0;
  o[4] = t * x * y - s * z; o[5] = t * y * y + c; o[6] = t * y * z + s * x; o[7] = 0;
  o[8] = t * x * z + s * y; o[9] = t * y * z - s * x; o[10] = t * z * z + c; o[11] = 0;
  o[12] = p[0] - (o[0] * p[0] + o[4] * p[1] + o[8] * p[2]); o[13] = p[1] - (o[1] * p[0] + o[5] * p[1] + o[9] * p[2]); o[14] = p[2] - (o[2] * p[0] + o[6] * p[1] + o[10] * p[2]); o[15] = 1;
  return o;
}
export const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
/** Best turn, size and place that put points A onto B, both xyz lists, over the vertices in idx (Horn 1987): {s, R, t}, to(p) for one point, err the root mean square distance left. */
export function similarity(A, B, idx) {
  const n = idx.length, a = [0, 0, 0], b = [0, 0, 0], S = new Float64Array(9); for (const i of idx) for (let k = 0; k < 3; k++) { a[k] += A[i * 3 + k] / n; b[k] += B[i * 3 + k] / n; } let va = 0, vb = 0; for (const i of idx) for (let k = 0; k < 3; k++) { const p = A[i * 3 + k] - a[k]; va += p * p; vb += (B[i * 3 + k] - b[k]) ** 2; for (let l = 0; l < 3; l++) S[k * 3 + l] += p * (B[i * 3 + l] - b[l]); }
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = S, N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]], sh = Math.sqrt(va * vb) + 1e-12; let q = [.5, .5, .5, .5]; for (let t = 0; t < 600; t++) { const r = N.map((v, i) => v[0] * q[0] + v[1] * q[1] + v[2] * q[2] + v[3] * q[3] + sh * q[i]), l = Math.hypot(...r); q = r.map(v => v / l); }
  const [w, x, y, z] = q, R = [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], s = Math.sqrt(vb / va), t = [0, 1, 2].map(k => b[k] - s * (R[k * 3] * a[0] + R[k * 3 + 1] * a[1] + R[k * 3 + 2] * a[2]));
  let e = 0; const to = (p, o = [0, 0, 0]) => { for (let k = 0; k < 3; k++) o[k] = s * (R[k * 3] * p[0] + R[k * 3 + 1] * p[1] + R[k * 3 + 2] * p[2]) + t[k]; return o; }; for (const i of idx) { const c = to([A[i * 3], A[i * 3 + 1], A[i * 3 + 2]]); e += (c[0] - B[i * 3]) ** 2 + (c[1] - B[i * 3 + 1]) ** 2 + (c[2] - B[i * 3 + 2]) ** 2; } return { s, R, t, to, err: Math.sqrt(e / n) };
}
/** sRGB to linear light: one value 0..1, a table for the 256 steps of a picture, and a picker's hex colour as [r,g,b] (an array is taken as linear already). */
export const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
export const LINEAR = Float32Array.from({ length: 256 }, (_, i) => linear(i / 255));
export const hexLinear = c => { if (Array.isArray(c)) return c; const n = parseInt(String(c).replace('#', ''), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => linear(v / 255)); };
/** Small deterministic random generator. */
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
