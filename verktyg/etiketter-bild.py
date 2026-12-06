# Alla nio paketetiketter i en kvadratisk produktbild: varje etikett från de två fotona riktas upp,
# frilägges (kroppen efter sina hörn, snöret efter färg) och läggs på ett jämnt papper med mjuk skugga.
import os, sys
import numpy as np
from PIL import Image, ImageOps, ImageDraw
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bildstil import spara, PAPPER_IN as P

UP = "/mnt/user-data/uploads/"
FOTON = {
  "7d88457c": dict(papper=(100, 165, 1900, 1430), taggar=[  # hörn: TL, TR, BR, BL (originalpixlar), snöre
    ("karlbergs-slott",   [(152, 618), (476, 617), (476, 1188), (153, 1189)], "rod"),
    ("gustav-vasa-kyrka", [(530, 638), (845, 630), (852, 1186), (537, 1196)], "rod"),
    ("t-banan",           [(882, 591), (1201, 590), (1200, 1147), (889, 1157)], "rod"),
    ("matteuskyrkan",     [(1227, 594), (1535, 592), (1557, 1157), (1242, 1164)], "rod"),
    ("norra-tornen",      [(1597, 613), (1915, 613), (1917, 1188), (1600, 1183)], "rod")]),
  "e184c2d3": dict(papper=(0, 0, 2016, 1512), taggar=[
    ("koppartalten",      [(32, 593), (400, 564), (466, 1245), (100, 1280)], "gra"),
    ("stadsbiblioteket",  [(577, 560), (952, 557), (962, 1238), (582, 1250)], "rod"),
    ("sven-harrys",       [(1047, 585), (1408, 562), (1456, 1248), (1080, 1262)], "gra"),
    ("bonniers-konsthall",[(1564, 598), (1946, 595), (1972, 1285), (1600, 1298)], "rod")]),
}
W, H = 300, 534          # uppriktad etikett (bredd, höjd)
OVAN = 0.95              # så mycket över etiketten (i H) som tas med för snöret
FAS = 0.115              # avfasning i hörnen, andel av bredden

def ladda(f):
    return np.asarray(ImageOps.exif_transpose(Image.open(UP + f + "-image.jpg")).convert("RGB")).astype(np.float32)

def polymask(shape, pts):
    im = Image.new("L", (shape[1], shape[0]), 0); ImageDraw.Draw(im).polygon([tuple(map(float, p)) for p in pts], fill=1)
    return np.asarray(im).astype(bool)

def kroppsform(w, h, ox=0, oy=0):
    c = FAS * w
    return [(ox + c, oy), (ox + w - c, oy), (ox + w, oy + c), (ox + w, oy + h), (ox, oy + h), (ox, oy + c)]

def perspektiv(src, dst):
    # koefficienter för PIL: avbildar utpunkter (dst) på inpunkter (src)
    A = []; b = []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; b += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(b, float))

def snoren(n, sort):
    n = n * (246 / 200)
    lum = n.mean(-1)
    rod = (n[..., 0] - n[..., 1] > 28) & (n[..., 0] - n[..., 2] > 28)
    if sort == "rod":
        m = rod
    else:  # gråbrunt snöre: mörkt mot pappret
        m = rod | (lum < P.mean() * 0.68)
    return ndimage.binary_opening(m, iterations=1)

def gor_foto(f, spec):
    a = ladda(f)
    hh, ww, _ = a.shape
    kroppar = [polymask(a.shape, h) for _, h, _ in spec["taggar"]]
    objekt = np.zeros(a.shape[:2], bool)
    for k in kroppar: objekt |= k
    # snören syns som mörkt/rött ovanför: grov uppskattning för att hålla dem utanför ljusmätningen
    lum = a.mean(-1)
    objekt |= lum < ndimage.gaussian_filter(lum, 40) * 0.8
    papper = ~ndimage.binary_dilation(objekt, iterations=20)
    x0, y0, x1, y1 = spec["papper"]; ram = np.zeros_like(papper); ram[y0:y1, x0:x1] = True; papper &= ram
    # ljuset på pappret, utfyllt under etiketterna (normaliserad faltning i låg upplösning)
    f8 = 8
    pp = papper[::f8, ::f8].astype(np.float64); aa = a[::f8, ::f8].astype(np.float64)
    wt = ndimage.gaussian_filter(pp, 14)
    ill8 = np.stack([ndimage.gaussian_filter(aa[..., c] * pp, 14) for c in range(3)], -1) / np.maximum(wt, 1e-12)[..., None]
    ill = np.stack([ndimage.zoom(ill8[..., c], (a.shape[0] / ill8.shape[0], a.shape[1] / ill8.shape[1]), order=1) for c in range(3)], -1)
    # Mellanlagra med pappret på 200 så att etiketter som är ljusare än pappret inte klipps;
    # skalas upp igen efter upprätningen och tonas sedan mjukt i bildstil.
    n = np.clip(a / np.maximum(ill, 1.0) * P * (200 / 246), 0, 255)
    ut = []
    for (namn, h, sort), kropp in zip(spec["taggar"], kroppar):
        s = snoren(n, sort)
        # bara snöret som hänger ihop med etikettens hål (nära kroppens överkant)
        lab, k = ndimage.label(s | kropp)
        s = (lab == np.bincount(lab[kropp].ravel()).argmax()) & ~kropp if k else s & False
        s = ndimage.binary_closing(s, iterations=2) & ~kropp
        # upprätning: kroppens hörn → rektangel, med plats ovanför för snöret
        ow, oh = int(W * 1.6), int(H * (1 + OVAN))
        ox, oy = (ow - W) / 2, oh - H
        dst = [(ox, oy), (ox + W, oy), (ox + W, oy + H), (ox, oy + H)]
        k = tuple(perspektiv(h, dst))
        bild = Image.fromarray(np.clip(n, 0, 255).astype(np.uint8)).transform((ow, oh), Image.PERSPECTIVE, k, Image.BICUBIC)
        sm = Image.fromarray((s * 255).astype(np.uint8)).transform((ow, oh), Image.PERSPECTIVE, k, Image.BILINEAR)
        km = Image.new("L", (ow * 4, oh * 4), 0)
        ImageDraw.Draw(km).polygon([(x * 4, y * 4) for x, y in kroppsform(W, H, ox, oy)], fill=255)
        km = km.resize((ow, oh), Image.LANCZOS)
        alfa = np.maximum(np.asarray(km), np.asarray(sm)).astype(np.float32) / 255
        ut.append((namn, np.asarray(bild).astype(np.float32) * (246 / 200), alfa, np.asarray(km).astype(np.float32) / 255, (ox, oy)))
    return ut

def collage(taggar, S=2000):
    duk = np.tile(P, (S, S, 1)).astype(np.float32)
    rng = np.random.default_rng(3)
    duk += ndimage.gaussian_filter(rng.normal(0, 5, (S, S)), 0.8)[..., None]
    rader = [taggar[:5], taggar[5:]]
    # mät snörenas höjd ovanför kroppen
    def ovan(t):
        alfa = t[2]; oy = int(t[4][1]); rows = np.nonzero(alfa[:oy].max(1) > 0.3)[0]
        return oy - (rows.min() if len(rows) else oy)
    gap_x = 46
    hojd = [max(ovan(t) for t in r) + H for r in rader]
    gap_y = (S - sum(hojd)) / 3
    y = gap_y
    for r, rh in zip(rader, hojd):
        bredd = len(r) * W + (len(r) - 1) * gap_x
        x = (S - bredd) / 2
        topp = y + rh - H  # kroppens överkant i raden
        for namn, bild, alfa, kropp, (ox, oy) in r:
            px, py = int(round(x - ox)), int(round(topp - oy))
            hh, ww = alfa.shape
            sk = ndimage.gaussian_filter(np.pad(kropp, 40), 9)[40 - 9:40 - 9 + hh, 40 - 5:40 - 5 + ww]
            # klipp mot duken (tomrummet ovanför snöret kan sticka utanför)
            ty0 = max(0, -py); tx0 = max(0, -px)
            ty1 = min(hh, S - py); tx1 = min(ww, S - px)
            sl = duk[py + ty0:py + ty1, px + tx0:px + tx1]
            a_ = alfa[ty0:ty1, tx0:tx1, None]; sk_ = sk[ty0:ty1, tx0:tx1, None]; b_ = bild[ty0:ty1, tx0:tx1]
            sl *= (1 - 0.20 * sk_)
            sl[:] = sl * (1 - a_) + b_ * a_
            x += W + gap_x
        y += rh + gap_y
    return duk

if __name__ == "__main__":
    alla = []
    for f, spec in FOTON.items():
        alla += gor_foto(f, spec)
    duk = collage(alla)
    ut = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "img", "etiketter.jpg")
    spara(duk, ut, storlek=900)
