# Används för att göra bilderna på glasunderläggen i web/img (6 dec 2026). Ändra UP om du kör om skriptet.
# Beskär fotona av glasunderläggen till enhetliga kvadratiska produktbilder.
from PIL import Image, ImageOps, ImageEnhance
import numpy as np
from scipy import ndimage

UP = "/mnt/user-data/uploads/"
UT = "/home/claude/klassforsaljning-6c/web/img/"
PAPPER = np.array([246, 246, 244], np.float32)

FOTON = [  # fil, form, motiv, vridning
    ("e41c2bd1", "tak", "t-banan", 0), ("4a435d87", "tak", "sven-harrys", 0), ("d20d95eb", "tak", "matteuskyrkan", 0),
    ("55df6422", "tak", "karlbergs-slott", 0), ("07128b79", "tak", "bonniers-konsthall", 0), ("bb1144c3", "tak", "gustav-vasa-kyrka", 0),
    ("6d69bbf7", "tak", "koppartalten", 0), ("233e0173", "tak", "stadsbiblioteket", 0), ("063a5321", "tak", "norra-tornen", 0),
    ("18e9edfe", "runda", "karlbergs-slott", 90), ("980eeb9b", "runda", "sven-harrys", 0), ("3b99248c", "runda", "t-banan", 0),
    ("23a338a5", "runda", "matteuskyrkan", 0), ("c0f7e01f", "runda", "stadsbiblioteket", 0), ("43ef94f3", "runda", "gustav-vasa-kyrka", 0),
    ("d7d1c5b5", "runda", "bonniers-konsthall", 0), ("a68ba613", "runda", "norra-tornen", 0), ("7e142217", "runda", "koppartalten", 0),
]

gjorda = []
for fil, form, nyckel, rot in FOTON:
    im = ImageOps.exif_transpose(Image.open(UP + fil + "-image.jpg")).convert("RGB")
    if rot: im = im.rotate(rot, expand=True)
    a = np.asarray(im).astype(np.float32)
    papper = np.median(np.concatenate([a[:40].reshape(-1, 3), a[-40:].reshape(-1, 3), a[:, :40].reshape(-1, 3), a[:, -40:].reshape(-1, 3)]), axis=0)
    a = np.clip(a * (PAPPER / papper), 0, 255)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # Underlägget är varmare än pappret: r - b klart större.
    mask = (r - b) > 12
    mask = ndimage.binary_opening(mask, iterations=2)
    mask = ndimage.binary_fill_holes(ndimage.binary_closing(mask, iterations=4))
    lab, n = ndimage.label(mask)
    storst = np.argmax(ndimage.sum(mask, lab, range(1, n + 1))) + 1
    ys, xs = ndimage.find_objects(lab)[storst - 1]
    x0, x1, y0, y1 = xs.start, xs.stop, ys.start, ys.stop
    h, w, _ = a.shape
    # Kvadrat runt underlägget. Där den går utanför fotot fylls den med pappersfärgen
    # från fotots kanter, så att underlägget alltid får lika mycket luft runt sig.
    sida = int(max(x1 - x0, y1 - y0) * 1.2)
    sx0, sy0 = (x0 + x1) // 2 - sida // 2, (y0 + y1) // 2 - sida // 2
    # Förläng fotots kanter (pappret) där kvadraten går utanför, så att det inte blir någon skarv.
    pad = max(0, -sx0, -sy0, sx0 + sida - w, sy0 + sida - h)
    ap = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
    duk = ap[sy0 + pad:sy0 + pad + sida, sx0 + pad:sx0 + pad + sida]
    ut = Image.fromarray(duk.astype(np.uint8)).resize((600, 600), Image.LANCZOS)
    ut = ImageEnhance.Contrast(ut).enhance(1.08)
    namn = f"coasters-{form}-{nyckel}"
    ut.save(UT + namn + ".jpg", quality=84, optimize=True, progressive=True)
    gjorda.append(namn)

ark = Image.new("RGB", (9 * 200, 2 * 200), "white")
for i, g in enumerate(sorted(gjorda)):
    rad = 0 if "runda" in g else 1
    kol = sorted([x for x in gjorda if (("runda" in x) == (rad == 0))]).index(g)
    ark.paste(Image.open(UT + g + ".jpg").resize((200, 200)), (kol * 200, rad * 200))
ark.save("/home/claude/tools/shots/glasunderlagg-ark.jpg", quality=80)
print(sorted(gjorda))
