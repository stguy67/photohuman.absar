"""assets/fingers.bin: what the 3D model file needs to give a person finger joints, which the app itself does not have (src/export/stance.js reads it).
Weights and joints come from the hands of the GNM body model, made for the very mesh in assets/human.bin.

  python tools/finger_joints.py human.json human.bin     a human.* of the same mesh whose skeleton has finger joints (branch human-in-motion, tools/rig.py makes it)

File, little endian: uint32 vertices n, uint32 joints m (thumb, index, middle, ring, pinky with three each, left hand first); float32 [m,16] and uint16 [m,16]: each joint as a sum of 16 vertices, which
follows every body; uint16 [n]: the vertices that fingers move, uint8 [n,4] joints, uint8 [n,4] weights (of 255; what is missing stays with the hand)."""
import json, os, sys, numpy as np
HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
def load(j, b):
    m = json.load(open(j)); d = open(b, 'rb').read(); o = {}
    for k, a in m['arrays'].items(): x = np.frombuffer(d, a['dtype'], int(np.prod(a['shape'])), a['off']).reshape(a['shape']); o[k] = x * a['scale'] if a.get('scale') else x
    return m, o
(m, a), (m0, a0) = load(*sys.argv[1:3]), load(f'{HERE}/human.json', f'{HERE}/human.bin')
assert a['base'].shape == a0['base'].shape and np.abs(a['base'] - a0['base']).max() < 1e-5 and (a['rGeo'] == a0['rGeo']).all(), 'another mesh'
names = m['joints'] + m['rig']['joints']; F = [names.index(f'{s}_hand_{f}_{k}') for s in ('left', 'right') for f in ('thumb', 'index', 'middle', 'ring', 'pinky') for k in (1, 2, 3)]
I, W = a['skinIdx'].astype(int), a['skinWgt'].astype(float); W = W * 255 / W.sum(1, keepdims=True); S = np.stack([(W * (I == j)).sum(1) for j in F], 1)
hand = sum((a0['skinWgt'].astype(float) * (a0['skinIdx'] == m0['joints'].index(f'{s}_hand'))).sum(1) for s in ('left', 'right')); v = np.where(S.sum(1) >= 1)[0]; assert (S[v].sum(1) <= hand[v] + 3).all(), 'fingers hold more than the hand does'
o = np.argsort(-S[v], 1)[:, :4]; w = np.round(np.take_along_axis(S[v], o, 1)).astype(np.uint8); o[w == 0] = 0; f = [names.index(n) - len(m['joints']) for n in (names[j] for j in F)]
fi, fw = a['fitIdx'][f], a['fitWgt'][f]; J = (a['base'][fi.astype(int)] * fw[..., None]).sum(1); print('joints from vertices, largest error in mm:', np.abs(J - a['joints2'][f]).max() * 1e3)
b = np.array([len(v), len(F)], '<u4').tobytes() + fw.astype('<f4').tobytes() + fi.astype('<u2').tobytes() + v.astype('<u2').tobytes() + o.astype('u1').tobytes() + w.tobytes(); open(f'{HERE}/fingers.bin', 'wb').write(b); print(len(v), 'vertices,', len(b), 'bytes')
