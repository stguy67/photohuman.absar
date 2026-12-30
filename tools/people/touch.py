"""Last touches by hand on the skin pictures of Mei and Ingrid: python3 tools/people/touch.py <in people dir> <out people dir> [ids...]
Already done in assets/people; run it on what more.py writes, never twice. Needs numpy and Pillow only.
The photo code takes the shadows of the photo out of the skin, and with them the dark line between closed lips; lips() draws it back in, up into the corners of the small smile.
warm() gives brows the red they have in the photo. Places are in pixels of the 2048 picture; low x is the person's right half."""
import os, sys, numpy as np
from PIL import Image
LIN, SRGB = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4), lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055)
GREY = np.array([.2126, .7152, .0722])

def line(a, pts, wide, dark):
    """A soft line through pts = [(x, y)...] from corner to corner: `wide` px in the middle and half as much again near the corners, taking `dark` of the light away, a little less of the red."""
    x, y = np.array(pts, float).T; X = np.arange(int(x[0]) - 4, int(x[-1]) + 5); t = np.clip((X - x[0]) / (x[-1] - x[0]), 0, 1)
    c = np.interp(X, x, y); c = np.convolve(np.pad(c, 6, mode='edge'), np.hanning(15)[1:-1] / np.hanning(15).sum(), 'valid')   # no kinks
    w = wide * (1 + .5 * np.abs(2 * t - 1) ** 3); ends = np.clip(np.minimum(X - x[0] + 4, x[-1] + 4 - X) / 10, 0, 1); y0, y1 = int(y.min()) - 16, int(y.max()) + 17
    m = (dark * ends * np.exp(-.5 * ((np.arange(y0, y1)[:, None] - c) / w) ** 2))[..., None]; a[y0:y1, X[0]:X[-1] + 1] *= 1 - m * np.array([.9, 1, 1])

def warm(a, box, tint, lo=.72, hi=.87):
    """Tints what is darker than the skin around it in box = (x0, y0, x1, y1): fully below `lo` of its light, not at all above `hi`; the light stays."""
    x0, y0, x1, y1 = box; p = a[y0:y1, x0:x1]; l = p @ GREY; m = np.clip((hi - l / np.percentile(l, 80)) / (hi - lo), 0, 1)
    e = lambda n: np.clip(np.minimum(np.arange(n), n - 1 - np.arange(n)) / 12, 0, 1); m = (m * e(y1 - y0)[:, None] * e(x1 - x0))[..., None]; q = p * tint; q *= (l / (q @ GREY))[..., None]; p += (q - p) * m

# Where the lips meet: the last of the upper lip and the first of the lower one that show while the mouth is closed (what lies between is inside the mouth)
UPPER, LOWER = [(918, 1077), (926, 1078.5), (934, 1076), (944, 1073), (964, 1071.5), (1024, 1071)], [(918, 1077.5), (926, 1080), (934, 1084.5), (944, 1088), (964, 1089), (1024, 1089.5)]
def lips(a, wide, dark):
    for p in UPPER, LOWER: line(a, p + [(2048 - x, y) for x, y in p[-2::-1]], wide, dark)

def touch(who, a):
    if who == 'mei': lips(a, 1.7, .72)
    if who == 'ingrid':
        lips(a, 1.4, .62)
        for b in (756, 630, 960, 700), (1088, 630, 1296, 700): warm(a, b, np.array([1.16, .94, .8]))

if __name__ == '__main__':
    src, out, *ids = sys.argv[1:]
    for who in ids or ('mei', 'ingrid'):
        a = LIN(np.asarray(Image.open(f'{src}/{who}/albedo.jpg').convert('RGB')) / 255.); touch(who, a); os.makedirs(f'{out}/{who}', exist_ok=True)
        Image.fromarray(np.uint8(np.clip(SRGB(a), 0, 1) * 255 + .5)).save(f'{out}/{who}/albedo.jpg', quality=93, subsampling=0)
