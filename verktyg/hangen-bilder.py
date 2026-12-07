# Används för att göra produktbilderna i web/img av fotona på hängena (6 dec 2026).
# Sökvägarna pekar på fotona som de låg i Claude-sessionen; ändra UP om du kör om skriptet.
# Kräver numpy, pillow och scipy.
# Bearbetningen är lätt (variant C, vald 7 december): ljuset jämnas ut över bilden och blir lite
# ljusare, men färgerna är fotots egna. Ingen vitbalans, tonkurva eller vinjett.
# Beskär hängesfotona till enhetliga kvadratiska bilder, en per hänge, och
# gör mörka (MDF) versioner av de motiv där det bara finns ett ljust hänge.
import sys
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
import numpy as np
from scipy import ndimage

UP = "/mnt/user-data/uploads/"
UT = "/home/claude/klassforsaljning-6c/web/img/"
PAPPER = np.array([246, 246, 244], np.float32)

MAL = 205  # pappret efter bearbetningen, lite ljusare än i fotona


def lattbearbeta(a):
    """Jämna ut ljuset (färgen behålls) och gör bilden lite ljusare med samma faktor i alla kanaler."""
    lum = a.mean(-1)
    ref = np.median(a[lum > np.percentile(lum, 50)], axis=0)
    mork = ndimage.binary_dilation(lum < ref.mean() * 0.85, iterations=30)
    p = a.copy(); p[mork] = ref
    ljus = np.stack([ndimage.gaussian_filter(p[..., c], 120) for c in range(3)], -1)
    return a * (ref / ljus) * (MAL / ref.mean())


def ladda(fil, rotera=0):
    """Returnerar (bild för masker, bearbetad bild). Maskerna kräver pappret normaliserat till PAPPER."""
    im = ImageOps.exif_transpose(Image.open(UP + fil)).convert("RGB")
    if rotera: im = im.rotate(rotera, expand=True)
    a = np.asarray(im).astype(np.float32)
    ref = np.median(a.reshape(-1, 3), axis=0)
    return np.maximum(a * (PAPPER / ref), 0), lattbearbeta(a)


def spara(a, fil, storlek=600):
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    im = im.resize((storlek, storlek) if isinstance(storlek, int) else storlek, Image.LANCZOS)
    im.save(fil, quality=86, optimize=True, progressive=True)

def tramask(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = a.sum(-1)
    # Trä: varmt (r > g > b) men inte rött som bandet, och tydligt mörkare än pappret.
    return (lum < PAPPER.sum() - 70) & (r - g < 35) & (g - b > 8) & (r - b > 12)

def bbox(mask, x0, x1):
    # Hänget är den största sammanhängande träytan i bildhalvan. Bordskanter och
    # skuggor som når bildkanten räknas inte.
    m = ndimage.binary_closing(mask[:, x0:x1], iterations=3)
    lab_, n = ndimage.label(m)
    h, w = m.shape
    basta, storst = None, 0
    for i, sl in enumerate(ndimage.find_objects(lab_), 1):
        ys, xs = sl
        if ys.start == 0 or xs.start == 0 or ys.stop >= h or xs.stop >= w: continue
        storlek = (lab_[sl] == i).sum()
        if storlek > storst: basta, storst = sl, storlek
    ys, xs = basta
    return x0 + xs.start, ys.start, x0 + xs.stop, ys.stop

def kvadrat(a, box, namn, marginal=1.16, xgrans=None):
    x0, y0, x1, y1 = box
    h, w, _ = a.shape
    sida = min(int(max(x1 - x0, y1 - y0) * marginal), h, w)
    # Lägg kvadraten runt hänget men flytta den hellre än att gå utanför bilden.
    sx0 = min(max(0, (x0 + x1) // 2 - sida // 2), w - sida)
    sy0 = min(max(0, (y0 + y1) // 2 - sida // 2), h - sida)
    ut = a[sy0:sy0 + sida, sx0:sx0 + sida].copy()
    if xgrans:
        # Måla över grannhänget med pappersfärgen från samma del av bilden.
        lum = ut.sum(-1)
        papper = np.median(ut[lum >= np.percentile(lum, 60)], axis=0)
        g0, g1 = xgrans[0] - sx0, xgrans[1] - sx0
        if g0 > 0: ut[:, :g0] = papper
        if g1 < sida: ut[:, g1:] = papper
    spara(ut, UT + namn)

def lab(a):
    # Enkel färgöverföring i ett avkorrelerat rum (Reinhard-varianten med lαβ i logaritm).
    M = np.array([[0.3811, 0.5783, 0.0402], [0.1967, 0.7244, 0.0782], [0.0241, 0.1288, 0.8444]])
    lms = np.log10(np.clip(a / 255.0 @ M.T, 1e-4, None))
    B = np.array([[1/np.sqrt(3), 0, 0], [0, 1/np.sqrt(6), 0], [0, 0, 1/np.sqrt(2)]]) @ np.array([[1, 1, 1], [1, 1, -2], [1, -1, 0]])
    return lms @ B.T, M, B

def fran_lab(l, M, B):
    lms = 10 ** (l @ np.linalg.inv(B).T)
    return np.clip(lms @ np.linalg.inv(M).T * 255, 0, 255)

def gor_mork(a, mask, kalla_mork, kmask):
    # Flytta träfärgen i det ljusa hänget till färgen hos riktiga MDF-hängen.
    l, M, B = lab(a)
    lk, _, _ = lab(kalla_mork)
    src, dst = l[mask], lk[kmask]
    ny = (l - src.mean(0)) / (src.std(0) + 1e-6) * dst.std(0) + dst.mean(0)
    # MDF har nästan ingen ådring: dämpa ljusvariationen något.
    ny[..., 0] = dst.mean(0)[0] + (ny[..., 0] - dst.mean(0)[0]) * 0.7
    ut = fran_lab(ny, M, B)
    # Mjuk mask så att kanterna mot pappret blir rena.
    alfa = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    alfa = np.asarray(alfa).astype(np.float32)[..., None] / 255
    return a * (1 - alfa) + ut * alfa

PAR = {  # fil, motivnyckel
    "77397092-image.jpg": "karlbergs-slott",
    "5c911dfd-image.jpg": "sven-harrys",
    "a4588322-image.jpg": "matteuskyrkan",
    "a9aa77f7-image.jpg": "gustav-vasa-kyrka",
    "3290e006-image.jpg": "norra-tornen",
    "7fb6654d-image.jpg": "t-banan",
    "eddd0c70-image.jpg": "bonniers-konsthall",
}
gjorda = []
for fil, nyckel in PAR.items():
    n, a = ladda(fil); m = tramask(n); w = a.shape[1]
    vb, hb = bbox(m, 0, w // 2), bbox(m, w // 2, w)
    mitt = (vb[2] + hb[0]) // 2
    kvadrat(a, vb, f"ljusa-{nyckel}.jpg", xgrans=(0, mitt))
    kvadrat(a, hb, f"morka-{nyckel}.jpg", xgrans=(mitt, w))
    gjorda += [f"ljusa-{nyckel}", f"morka-{nyckel}"]
    if nyckel == "bonniers-konsthall":
        x0, y0, x1, y1 = min(vb[0], hb[0]), min(vb[1], hb[1]), max(vb[2], hb[2]), max(vb[3], hb[3])
        # Jämförelsebild 4:3 med båda hängena, ljusa till vänster.
        bw = int((x1 - x0) * 1.12); bh = int(bw * 3 / 4)
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2 - int((y1 - y0) * 0.08)
        ruta = (max(0, cx - bw // 2), max(0, cy - bh // 2), min(w, cx + bw // 2), min(a.shape[0], cy + bh // 2))
        spara(a[ruta[1]:ruta[3], ruta[0]:ruta[2]], UT + "hangen-jamforelse.jpg", storlek=(1200, 900))

# Riktigt MDF-hänge att hämta färgen från.
mdf_n, mdf = ladda("5c911dfd-image.jpg"); halv = mdf.shape[1] // 2
mdf, mdf_mask = mdf[:, halv:], tramask(mdf_n[:, halv:])
for fil, nyckel, rot in [("6f41d08a-image.jpg", "koppartalten", -90), ("543df8b5-image.jpg", "stadsbiblioteket", 0)]:
    n, a = ladda(fil, rot); m = tramask(n); w = a.shape[1]
    box = bbox(m, 0, w)
    kvadrat(a, box, f"ljusa-{nyckel}.jpg")
    mork = gor_mork(a, m, mdf, mdf_mask)
    kvadrat(mork, box, f"morka-{nyckel}.jpg")
    print(nyckel, "ljus", a[m].mean(0).round(), "mörk", mork[m].mean(0).round(), "riktig MDF", mdf[mdf_mask].mean(0).round())
    gjorda += [f"ljusa-{nyckel}", f"morka-{nyckel}"]

# Kontaktark för granskning
n = len(gjorda); ark = Image.new("RGB", (9 * 200, ((n + 8) // 9) * 200 + 450), "white")
for i, g in enumerate(sorted(gjorda, key=lambda s: (s.split("-", 1)[1], s))):
    ark.paste(Image.open(UT + g + ".jpg").resize((200, 200)), ((i % 9) * 200, (i // 9) * 200))
ark.paste(Image.open(UT + "hangen-jamforelse.jpg").resize((600, 450)), (0, ((n + 8) // 9) * 200))
import os; os.makedirs("/tmp/ark", exist_ok=True); ark.save("/tmp/ark/hangen-ark.jpg", quality=80)
print(sorted(gjorda))
