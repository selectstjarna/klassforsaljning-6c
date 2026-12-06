# Gör produktbilden på etiketterna: de tre mittersta etiketterna i en kvadrat, med jämnt ljus på pappret.
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
import numpy as np
UP = "/mnt/user-data/uploads/"; UT = "/home/claude/klassforsaljning-6c/web/img/"
im = ImageOps.exif_transpose(Image.open(UP + "df3978ae-image.jpg")).convert("RGB").crop((470, 165, 1610, 1305))
a = np.asarray(im).astype(np.float32); h, w, _ = a.shape
def jamn(v, r=60):  # glidande medel längs en kant
    k = np.ones(2 * r + 1) / (2 * r + 1)
    return np.stack([np.convolve(np.pad(v[:, c], r, mode="edge"), k, "valid") for c in range(3)], -1)
T, B = jamn(a[:12].mean(0)), jamn(a[-12:].mean(0))
L, R = jamn(a[:, :8].mean(1)), jamn(a[:, -4:].mean(1))
u = np.linspace(0, 1, w)[None, :, None]; v = np.linspace(0, 1, h)[:, None, None]
S = ((1 - v) * T[None] + v * B[None] + (1 - u) * L[:, None] + u * R[:, None]
     - ((1 - u) * (1 - v) * T[0] + u * (1 - v) * T[-1] + (1 - u) * v * B[0] + u * v * B[-1]))
a = np.clip(a / S * 246, 0, 255)
a = np.asarray(ImageEnhance.Contrast(Image.fromarray(a.astype(np.uint8))).enhance(1.08)).astype(np.float32)
fyll = np.median(np.concatenate([a[:10].reshape(-1, 3), a[-10:].reshape(-1, 3)]), axis=0)
s = w; py = (s - h) // 2
duk = np.tile(fyll, (s, w, 1)); duk[py:py + h] = a
Image.fromarray(duk.astype(np.uint8)).resize((900, 900), Image.LANCZOS).save(UT + "etiketter.jpg", quality=84, optimize=True, progressive=True)
