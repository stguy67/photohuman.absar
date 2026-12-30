// Where a beard grows, as read from a photo: how much of the skin the hair hides at 61 x 47 places on the front of the template head (finest at the mouth).
// Kept in params.beard.map as text: the style it was read for, a colon, then one letter per place from the neck up, from the person's right to the left. It counts only while that style is chosen, so a ready-made beard is one, and going back brings the own beard back.
export const W = 61, H = 47; const Y0 = 1.485, DY = .002, ZB = .045, DEG = Math.PI / 180, A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', NONE = '-', { min, max, abs, floor, round, sign, atan2 } = Math;
/** Template point (metres) -> place on the map, as fractions of a step. */
export const placeOf = (x, y, z, o) => { const a = atan2(x, z - ZB) / DEG / 95; o[0] = 30 + 30 * sign(a) * abs(a) ** .75; o[1] = (y - Y0) / DY; return o; };
/** Turn from the front (degrees) in the middle of a column, and height (mm above 1.4 m) of a row. */
export const turnOf = c => sign(c - 30) * (abs(c - 30) / 30) ** (4 / 3) * 95, heightOf = r => (Y0 - 1.4 + r * DY) * 1000;
/** v: 0..1 per place, NaN where the photo does not show it. */
export const encode = (style, v) => style + ':' + Array.from(v, x => x === x ? A[round(min(1, max(0, x)) * 61)] : NONE).join('');
export function decode(s, style) {
  if (typeof s !== 'string') return null; const k = s.indexOf(':'), t = s.slice(k + 1); if (k < 1 || s.slice(0, k) !== style || t.length !== W * H) return null; return Float32Array.from(t, c => { const i = A.indexOf(c); return i < 0 ? NaN : i / 61; });
}
const at = [0, 0];
/** Cover at a template point, between the four places around it; null where the photo shows nothing. */
export function coverAt(M, x, y, z) {
  placeOf(x, y, z, at); const i = floor(at[0]), j = floor(at[1]); if (i < 0 || j < 0 || i > W - 2 || j > H - 2) return null; const f = at[0] - i, g = at[1] - j; let s = 0, w = 0; for (let q = 0; q < 2; q++) for (let p = 0; p < 2; p++) { const m = M[(j + q) * W + i + p], k = (p ? f : 1 - f) * (q ? g : 1 - g); if (m === m) { s += m * k; w += k; } } return w > .3 ? s / w : null;
}
