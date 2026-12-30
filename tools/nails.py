"""Prints NAILS for src/materials/skin.js: where the fingernails lie in the picture of the body. For the thumb, index, middle, ring and little finger of the left hand: a point u, v near the middle of
the nail, then six numbers each for x (from the root -1 to the tip 1) and y (across, -1..1) as c + d.(du, dv) + e.(du^2, du dv, dv^2), du and dv in hundredths from that point. The right hand mirrors them at u = .75.

  python tools/nails.py        needs numpy, assets/human.* and assets/fingers.bin"""
import json, os, struct, numpy as np
HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'); m = json.load(open(f'{HERE}/human.json')); d = open(f'{HERE}/human.bin', 'rb').read()
def get(k): a = m['arrays'][k]; x = np.frombuffer(d, a['dtype'], int(np.prod(a['shape'])), a['off']).reshape(a['shape']); return x * a['scale'] if a.get('scale') else x
P, geo, uv, I = get('base').astype(float), get('rGeo').astype(int), get('rUV').astype(float), get('idx_skinBody').reshape(-1, 3).astype(int); T, used = geo[I], np.unique(I)
b = open(f'{HERE}/fingers.bin', 'rb').read(); n, k = struct.unpack('<II', b[:8]); at = 8 # see finger_joints.py
def part(t, *s): global at; x = np.frombuffer(b, t, int(np.prod(s)), at).reshape(s); at += x.nbytes; return x
w16, i16, v, bone, weight = part('<f4', k, 16), part('<u2', k, 16).astype(int), part('<u2', n).astype(int), part('u1', n, 4), part('u1', n, 4) / 255; J = (P[i16] * w16[..., None]).sum(1); S = np.zeros((len(P), k)); [np.add.at(S, (v, bone[:, q]), weight[:, q]) for q in range(4)]
N = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(N, T[:, q], f) for q in range(3)]; N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12; unit = lambda x: x / np.linalg.norm(x)
h = P[(get('skinIdx')[:, 0] == m['joints'].index('left_hand')) & (P[:, 0] > 0)]; wrist = h[h[:, 1] > np.percentile(h[:, 1], 97)].mean(0); across = unit(J[3] - J[12]); back = unit(np.cross(across, J[6] - wrist))
for i in range(5): # sizes in metres: half the width, the length, and how far the free edge stays behind the fingertip; as in bake_skin.py
    end = P[S[:, 3 * i + 2] > .5]; tip = end[np.argmax((end - J[3 * i + 2]) @ unit(J[3 * i + 2] - J[3 * i + 1]))]; along = unit(tip - J[3 * i + 2]); up = back if i else .55 * back + .8 * across; up = unit(up - along * (up @ along)); half = (.0057 if i else .0073) * (.85 if i == 4 else 1); long = .0125 if i else .0145
    r = P[geo[used]] - tip + along * (long / 2 + .0024); on = (N[geo[used]] @ up > -.2) & (np.linalg.norm(r, axis=1) < .012); r, U = r[on], uv[used[on]]; x, y = r @ along / long * 2, r @ unit(np.cross(along, up)) / half; q = x * x + y * y; c = U[np.argmin(q)]
    on = np.linalg.norm(U - c, axis=1) < .014; x, y, q, e = x[on], y[on], q[on], (U[on] - c) * 100; A = np.c_[np.ones(len(e)), e, e[:, 0] ** 2, e[:, 0] * e[:, 1], e[:, 1] ** 2]; g = np.exp(-q / 2.5)[:, None]; C = np.linalg.lstsq(A * g, np.c_[x, y] * g, rcond=None)[0]
    print('  ' + ', '.join(f'{z:.5g}' for z in [*np.round(c, 5), *np.round(C.T.ravel(), 3)]) + ',')
