# Gör produktbilderna på kakformarna (stämplarna) i web/img. Ändra UP om du kör om skriptet.
# Stämpeln frilägges med skarp kant mot pappret: skuggan som stämpeln kastar på pappret
# tas bort, men skuggorna i stämpelns relief blir kvar. Kräver numpy, pillow och scipy.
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


def neutral(a):
    """Plasten är svart: ta bort färgstick i de mörka partierna (pappret lämnas orört)."""
    lum = a.mean(-1, keepdims=True)
    vikt = np.clip((200 - lum) / 100, 0, 1)
    return a + (lum - a) * vikt


def gor(fil, nyckel, rot=0):
    ra = ladda(fil, rot)
    a, hard = frilagg(neutral(jamna_ljuset(ra)), ra, troskel=TROSKEL, krymp=5)
    spara(kvadrat(a, hard), UT + f"kakformar-{nyckel}.jpg", vinjettstyrka=0.08)


TROSKEL_SET = 0.17


def gor_set():
    # Stämpel och utstickare bredvid varandra, 4:3.
    ra = ladda("6375289b")
    # Utstickarens tunna vägg är blank i kanten: lite högre tröskel så att den kommer med hel.
    a, hard = frilagg(jamna_ljuset(ra), ra, troskel=TROSKEL_SET)
    ys, xs = np.nonzero(hard)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    bw = int((x1 - x0) * 1.14); bh = int(bw * 3 / 4)
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    duk = np.tile(PAPPER, (bh, bw, 1))
    h, w, _ = a.shape
    sx0, sy0 = cx - bw // 2, cy - bh // 2
    ix0, iy0, ix1, iy1 = max(0, sx0), max(0, sy0), min(w, sx0 + bw), min(h, sy0 + bh)
    duk[iy0 - sy0:iy1 - sy0, ix0 - sx0:ix1 - sx0] = a[iy0:iy1, ix0:ix1]
    spara(duk, UT + "kakformar-set.jpg", storlek=(1200, 900), vinjettstyrka=0.08)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        gor(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 0)
    else:
        for fil, nyckel, rot in FOTON:
            gor(fil, nyckel, rot)
        gor_set()
