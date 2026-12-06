# Beskär fotona av kakformarnas stämplar till kvadratiska produktbilder.
import sys
from PIL import Image, ImageOps, ImageEnhance
import numpy as np
from scipy import ndimage

UP = "/mnt/user-data/uploads/"
UT = "/home/claude/klassforsaljning-6c/web/img/"
PAPPER = np.array([246, 246, 244], np.float32)

def gor(fil, nyckel, rot=0):
    im = ImageOps.exif_transpose(Image.open(UP + fil + "-image.jpg")).convert("RGB")
    if rot: im = im.rotate(rot, expand=True)
    a = np.asarray(im).astype(np.float32)
    kant = np.concatenate([a[:40].reshape(-1, 3), a[-40:].reshape(-1, 3), a[:, :40].reshape(-1, 3), a[:, -40:].reshape(-1, 3)])
    a = np.clip(a * (PAPPER / np.median(kant, axis=0)), 0, 255)
    # Stämpeln är svart: allt som är mycket mörkare än pappret.
    mask = a.sum(-1) < PAPPER.sum() * 0.45
    mask = ndimage.binary_fill_holes(ndimage.binary_closing(ndimage.binary_opening(mask, iterations=2), iterations=4))
    lab, n = ndimage.label(mask)
    storst = np.argmax(ndimage.sum(mask, lab, range(1, n + 1))) + 1
    ys, xs = ndimage.find_objects(lab)[storst - 1]
    x0, x1, y0, y1 = xs.start, xs.stop, ys.start, ys.stop
    h, w, _ = a.shape
    sida = int(max(x1 - x0, y1 - y0) * 1.16)
    sx0, sy0 = (x0 + x1) // 2 - sida // 2, (y0 + y1) // 2 - sida // 2
    pad = max(0, -sx0, -sy0, sx0 + sida - w, sy0 + sida - h)
    ap = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
    duk = ap[sy0 + pad:sy0 + pad + sida, sx0 + pad:sx0 + pad + sida]
    ut = Image.fromarray(duk.astype(np.uint8)).resize((600, 600), Image.LANCZOS)
    ut.save(UT + f"kakformar-{nyckel}.jpg", quality=86, optimize=True, progressive=True)

if __name__ == "__main__":
    gor(sys.argv[1], sys.argv[2])
