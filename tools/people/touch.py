"""Last touches by hand on the skin picture of Ingrid (Mei needs none): python3 tools/people/touch.py <in people dir> <out people dir> [ids...]
Already done in assets/people; run it on what more.py writes, never twice. Needs numpy and Pillow only.
warm() gives brows the red they have in the photo. Places are in pixels of the 2048 picture; low x is the person's right half."""
import os, sys, numpy as np
from PIL import Image
LIN, SRGB = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4), lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055)
GREY = np.array([.2126, .7152, .0722])

def warm(a, box, tint, lo=.72, hi=.87):
    """Tints what is darker than the skin around it in box = (x0, y0, x1, y1): fully below `lo` of its light, not at all above `hi`; the light stays."""
    x0, y0, x1, y1 = box; p = a[y0:y1, x0:x1]; l = p @ GREY; m = np.clip((hi - l / np.percentile(l, 80)) / (hi - lo), 0, 1)
    e = lambda n: np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / 12, 0, 1); m = (m * e(y1 - y0)[:, None] * e(x1 - x0))[..., None]; q = p * tint; q *= (l / (q @ GREY))[..., None]; p += (q - p) * m

def touch(who, a):
    if who == 'ingrid':
        for b in (756, 630, 960, 700), (1088, 630, 1296, 700): warm(a, b, np.array([1.16, .94, .8]))

if __name__ == '__main__':
    src, out, *ids = sys.argv[1:]
    for who in ids or ('ingrid',):
        a = LIN(np.asarray(Image.open(f'{src}/{who}/albedo.jpg').convert('RGB')) / 255.); touch(who, a); os.makedirs(f'{out}/{who}', exist_ok=True)
        Image.fromarray(np.uint8(np.clip(SRGB(a), 0, 1) * 255 + .5)).save(f'{out}/{who}/albedo.jpg', quality=93, subsampling=0)
