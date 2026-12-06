# Gör produktbilden på etiketterna: alla fem etiketterna i en kvadrat, med jämnt ljus på pappret.
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
import numpy as np
import os, sys
from scipy.ndimage import gaussian_filter
ndimage_gauss = lambda x: gaussian_filter(x, 0.8)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bildstil import spara
UP = "/mnt/user-data/uploads/"; UT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "img") + "/"
im = ImageOps.exif_transpose(Image.open(UP + "df3978ae-image.jpg")).convert("RGB").crop((100, 205, 1928, 1255))
a = np.asarray(im).astype(np.float32); h, w, _ = a.shape
def jamn(v, r=60):  # glidande medel längs en kant
    k = np.ones(2 * r + 1) / (2 * r + 1)
    return np.stack([np.convolve(np.pad(v[:, c], r, mode="edge"), k, "valid") for c in range(3)], -1)
T, B = jamn(a[:12].mean(0)), jamn(a[-12:].mean(0))
L, R = jamn(a[:, :8].mean(1)), jamn(a[:, -4:].mean(1))
u = np.linspace(0, 1, w)[None, :, None]; v = np.linspace(0, 1, h)[:, None, None]
S = ((1 - v) * T[None] + v * B[None] + (1 - u) * L[:, None] + u * R[:, None]
     - ((1 - u) * (1 - v) * T[0] + u * (1 - v) * T[-1] + (1 - u) * v * B[0] + u * v * B[-1]))
a = np.maximum(a / S * 246, 0)
# Fyll ut till kvadrat med pappret ovanför och nedanför: den utjämnade kantraden, så att ingen skarv syns.
s = w; py = (s - h) // 2
topp = jamn(a[:12].mean(0), 120); botten = jamn(a[-12:].mean(0), 120)
duk = np.empty((s, w, 3), np.float32)
duk[:py] = topp[None]; duk[py:py + h] = a; duk[py + h:] = botten[None]
rng = np.random.default_rng(1)  # lite brus så att den utfyllda ytan har samma pappersstruktur
for omr in (slice(0, py), slice(py + h, s)):
    duk[omr] += ndimage_gauss(rng.normal(0, 11.0, duk[omr].shape[:2]))[..., None]
spara(duk, UT + "etiketter.jpg", storlek=900)
