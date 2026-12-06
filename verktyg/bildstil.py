# Gemensam bildstil för produktbilderna: naturligare ljus än en ren "vit bakgrund",
# mjuk högdagerkurva så att ljust trä inte bränns ut, och en svag vinjett i hörnen
# (som när man skuggade hörnen i mörkrummet).
import numpy as np
from PIL import Image

# Pappret i de färdiga bilderna: ljust, lite varmt grått i stället för helvitt.
PAPPER_UT = np.array([232, 231, 227], np.float32)
# Skripten normaliserar först pappret till den här färgen (används för maskerna).
PAPPER_IN = np.array([246, 246, 244], np.float32)


def skuldra(x, knä=200.0, tak=252.0):
    """Linjär upp till knät, sedan en mjuk kurva som närmar sig taket utan att klippa."""
    x = np.asarray(x, np.float32)
    over = np.maximum(x - knä, 0)
    rum = tak - knä
    return np.where(x <= knä, x, knä + rum * (1 - np.exp(-over / rum)))


def tona(a):
    """a: float-array där pappret ligger på PAPPER_IN (får gå över 255). Returnerar 0–255."""
    a = np.asarray(a, np.float32) * (PAPPER_UT / PAPPER_IN)
    return np.clip(skuldra(np.maximum(a, 0)), 0, 255)


def vinjett(a, styrka=0.16, start=0.55):
    """Mörka hörnen mjukt. styrka = hur mycket mörkare hörnen blir (0.16 = 16 %)."""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.sqrt(((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2) / np.sqrt(2)  # 0 i mitten, 1 i hörnen
    t = np.clip((r - start) / (1 - start), 0, 1)
    f = 1 - styrka * (t * t * (3 - 2 * t))  # smoothstep
    return a * f[..., None]


def spara(a, fil, storlek=600, kvalitet=86, vinjettstyrka=0.13):
    """Tona, skala, lägg vinjett och spara som JPEG."""
    a = tona(a)
    im = Image.fromarray(a.astype(np.uint8))
    if storlek:
        im = im.resize((storlek, storlek) if isinstance(storlek, int) else storlek, Image.LANCZOS)
    a = np.asarray(im).astype(np.float32)
    if vinjettstyrka:
        a = vinjett(a, vinjettstyrka)
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(fil, quality=kvalitet, optimize=True, progressive=True)
    return fil
