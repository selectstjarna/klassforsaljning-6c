# Gör produktbilderna på kakformarna (stämplarna) i web/img. Ändra UP om du kör om skriptet.
# Bilderna bearbetas lätt (se lattbearbeta): träbordet och skuggan blir kvar som i fotot.
# Masken nedan används bara för att beskära likadant runt varje form. Kräver numpy, pillow och scipy.
import os, sys
from PIL import Image, ImageOps
import numpy as np
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bildstil import spara, PAPPER_IN as PAPPER

UP = "/mnt/user-data/uploads/"
UT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "img") + "/"

FOTON = [  # fil, motiv, vridning (nya foton 7 december)
    ("b4cb2add", "norra-tornen", 0), ("c57eaa42", "koppartalten", 0), ("48289323", "karlbergs-slott", 0),
    ("a936027f", "matteuskyrkan", 0), ("3e3b38d4", "gustav-vasa-kyrka", 0), ("7def4833", "bonniers-konsthall", 0),
    ("2a182c78", "sven-harrys", 0), ("c2234cd2", "stadsbiblioteket", 0),
]


def ladda(fil, rot=0):
    im = ImageOps.exif_transpose(Image.open(UP + fil + "-image.jpg")).convert("RGB")
    if rot:
        im = im.rotate(rot, expand=True)
    return np.asarray(im).astype(np.float32)


def jamna_ljuset(a):
    """Dela bort ojämnt ljus så att pappret blir PAPPER överallt. Stämpel och skugga räknas inte."""
    kant = np.concatenate([a[:40].reshape(-1, 3), a[-40:].reshape(-1, 3), a[:, :40].reshape(-1, 3), a[:, -40:].reshape(-1, 3)])
    a = a * (PAPPER / np.median(kant, axis=0))
    mork = ndimage.binary_dilation(a.sum(-1) < PAPPER.sum() * 0.80, iterations=40)
    papper = a.copy()
    papper[mork] = np.median(a[~mork], axis=0)
    ljus = np.stack([ndimage.gaussian_filter(papper[..., c], 90) for c in range(3)], -1)
    return np.maximum(a / ljus * PAPPER, 0)


def stampelmask(a, troskel=0.075, ring=2, hoger=10, krymp=0):
    """Stämpeln som mask. Den svarta plasten är tydligt mörkare än även den mörkaste skuggan
    på pappret (pappret får alltid lite ströljus), så en låg tröskel skiljer dem åt.
    Blanka partier i reliefen fylls i, och en smal ring runt kärnan tar med de ljusa kanterna."""
    lum = ndimage.gaussian_filter(a.mean(-1), 0.7)
    karna = lum < PAPPER.mean() * troskel
    karna = ndimage.binary_opening(karna, iterations=1)
    # Stängning fyller de ljusare, belysta partierna i reliefen men växer inte utåt.
    hard = ndimage.binary_closing(np.pad(karna, 20), iterations=12)[20:-20, 20:-20]
    hal, n = ndimage.label(ndimage.binary_fill_holes(hard) & ~hard)
    if n:  # fyll hål i reliefen, men inte det stora hålet i en utstickare
        st = ndimage.sum(np.ones_like(hal), hal, range(1, n + 1))
        hard |= np.isin(hal, 1 + np.flatnonzero(st < hard.sum() * 0.03))
    hard = ndimage.binary_opening(hard, iterations=3)
    lab, n = ndimage.label(hard)
    storlek = ndimage.sum(hard, lab, range(1, n + 1))
    hard = np.isin(lab, 1 + np.flatnonzero(storlek > storlek.max() * 0.02))
    # Ljuset kommer från höger: där är stämpelns kanter ljusa, medan skuggan ligger till vänster.
    # Ta därför med kanterna åt höger, uppåt och nedåt men bara en smal ring åt vänster.
    y, x = np.mgrid[-hoger:hoger + 1, -hoger:hoger + 1]
    halvdisk = (x >= 0) & (x * x + y * y <= hoger * hoger)
    mork = lum < PAPPER.mean() * 0.30
    hard |= (ndimage.binary_dilation(hard, structure=halvdisk) | ndimage.binary_dilation(hard, iterations=ring)) & mork
    # Med hög tröskel kommer en smal rand av skuggan med: krymp masken lite.
    if krymp:
        hard = ndimage.binary_erosion(hard, iterations=krymp)
    # Jämna ut konturen (bort med fransar) och kantutjämna.
    hard = ndimage.gaussian_filter(hard.astype(np.float32), 1.5) > 0.5
    alfa = ndimage.gaussian_filter(hard.astype(np.float32), 0.9)
    return hard, alfa[..., None]


def frilagg(a, ra=None, **kw):
    hard, alfa = stampelmask(a, **kw)
    return a * alfa + PAPPER * (1 - alfa), hard


def kvadrat(a, hard, marginal=1.18):
    ys, xs = np.nonzero(hard)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    sida = int(max(x1 - x0, y1 - y0) * marginal)
    sx0, sy0 = (x0 + x1) // 2 - sida // 2, (y0 + y1) // 2 - sida // 2
    duk = np.tile(PAPPER, (sida, sida, 1))
    h, w, _ = a.shape
    ix0, iy0, ix1, iy1 = max(0, sx0), max(0, sy0), min(w, sx0 + sida), min(h, sy0 + sida)
    duk[iy0 - sy0:iy1 - sy0, ix0 - sx0:ix1 - sx0] = a[iy0:iy1, ix0:ix1]
    return duk


# Fotona från 7 december har jämnare ljus och mer blänk på plasten: högre tröskel.
TROSKEL = 0.42


def bakgrund(a):
    """Ljuset över bordet: formen och skuggan ersätts med träets mediankulör innan en stor oskärpa."""
    lum = a.mean(-1)
    ref = np.median(a[lum > np.percentile(lum, 40)], axis=0)
    mork = ndimage.binary_dilation(lum < ref.mean() * 0.8, iterations=40)
    p = a.copy()
    p[mork] = ref
    return np.stack([ndimage.gaussian_filter(p[..., c], 120) for c in range(3)], -1), ref


def lattbearbeta(ra):
    """Lätt bearbetning (vald 7 december): träbordet och skuggan blir kvar som i fotot.
    1. Jämna ut ljuset mellan den mörka och den ljusa sidan, men behåll träets färg.
    2. Ta bort det blå sticket i den svarta plasten.
    3. Lyft de mörkaste partierna lite så att reliefen i plasten syns bättre."""
    ljus, ref = bakgrund(ra)
    a = ra * (ref / ljus)
    r = ref.mean()
    lum = a.mean(-1, keepdims=True)
    vikt = np.clip((0.7 * r - lum) / (0.35 * r), 0, 1)
    a = a + (lum - a) * vikt
    lum = a.mean(-1, keepdims=True)
    lyft = np.clip(lum / (0.6 * r), 0, 1) ** 0.75 * (0.6 * r)
    return np.where(lum < 0.6 * r, a * (lyft / np.maximum(lum, 1)), a)


def gor(fil, nyckel, rot=0):
    ra = ladda(fil, rot)
    # Masken används bara för att beskära likadant runt formen; ingen friläggning.
    hard, _ = stampelmask(jamna_ljuset(ra), troskel=TROSKEL, krymp=5)
    a = lattbearbeta(ra)
    ys, xs = np.nonzero(hard)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    h, w, _ = a.shape
    # Lika stor marginal runt formen, men rutan får inte bli större än fotot (breda former får mindre marginal).
    sida = min(int(max(x1 - x0, y1 - y0) * 1.18), h, w)
    sx0, sy0 = (x0 + x1) // 2 - sida // 2, (y0 + y1) // 2 - sida // 2
    sx0 = min(max(sx0, 0), w - sida); sy0 = min(max(sy0, 0), h - sida)  # håll rutan inom fotot
    ut = a[sy0:sy0 + sida, sx0:sx0 + sida]
    im = Image.fromarray(np.clip(ut, 0, 255).astype(np.uint8)).resize((600, 600), Image.LANCZOS)
    im.save(UT + f"kakformar-{nyckel}.jpg", quality=86, optimize=True, progressive=True)


TROSKEL_SET = 0.17


def gor_set(fil="a10338ca"):
    """Stämpel och utstickare bredvid varandra, med samma lätta bearbetning som de andra bilderna.
    Bilden visas som liten tumnagel med bildtext och i stort format (hela bilden), så formatet
    följer fotot: formerna med lite marginal runt om."""
    ra = ladda(fil)
    hard, _ = stampelmask(jamna_ljuset(ra), troskel=TROSKEL, krymp=5)
    a = lattbearbeta(ra)
    ys, xs = np.nonzero(hard)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    h, w, _ = a.shape
    m = int(0.06 * max(x1 - x0, y1 - y0))
    sx0, sx1 = max(0, x0 - m), min(w, x1 + m)
    sy0, sy1 = max(0, y0 - m), min(h, y1 + m)
    ut = a[sy0:sy1, sx0:sx1]
    im = Image.fromarray(np.clip(ut, 0, 255).astype(np.uint8))
    im = im.resize((1400, round(1400 * im.height / im.width)), Image.LANCZOS)
    im.save(UT + "kakformar-set.jpg", quality=86, optimize=True, progressive=True)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        gor(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 0)
    else:
        for fil, nyckel, rot in FOTON:
            gor(fil, nyckel, rot)
        gor_set()
