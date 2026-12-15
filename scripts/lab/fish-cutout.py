#!/usr/bin/env python3
"""Deepr lab – vyříznutí ryby z bílého pozadí (pro /lab/fish-jump).

  python3 scripts/lab/fish-cutout.py public/fish/shad-source.jpg public/fish/shad.png

Potřebuje Pillow, numpy a scipy (pip install pillow numpy scipy).
1. flood fill od okrajů: pozadí = s okrajem spojené pixely blízko bílé (tolerance TOL), takže světlé
   stříbrné šupiny uvnitř obrysu zůstanou (od okraje je dělí tmavší linka);
2. měkký okraj: v pásu kolem hranice se alfa spočítá z odstupu od bílé a vyhladí o ~1,5 px;
   barva okrajových pixelů se „odbělí“ (odečte se příměs bílého pozadí);
3. ořez na obrys (+ malý okraj), zmenšení na max. MAX_W px šířky;
4. RGB průhledných pixelů = barva nejbližšího pixelu ryby (bez bílého lemu v mipmapách textury).
"""
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

TOL = 34          # odstup od bílé (max. kanál), do kterého je pixel ještě pozadí
SOFT = 60         # odstup od bílé, od kterého je okrajový pixel plně neprůhledný
FEATHER = 1.4     # vyhlazení okraje (px, sigma gaussu)
PAD = 6           # okraj kolem obrysu po ořezu (px)
MAX_W = 2048

src, dst = sys.argv[1], sys.argv[2]
rgb = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
h, w, _ = rgb.shape
dist = 255.0 - rgb.min(axis=2)                     # 0 = čistě bílá

# 1) pozadí = komponenty „skoro bílých“ pixelů, které se dotýkají okraje obrázku
near_white = dist <= TOL
lab, _ = ndimage.label(near_white, structure=np.ones((3, 3)))
edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
bg = np.isin(lab, edge[edge > 0])
# díry uvnitř pozadí (šum JPEG) zavřít, ale rybu nechat celou: největší komponenta popředí = ryba
fg = ~bg
lab2, n2 = ndimage.label(fg)
if n2 > 1:
    sizes = ndimage.sum(fg, lab2, range(1, n2 + 1))
    keep = 1 + int(np.argmax(sizes))
    # ponech i malé kousky blízko ryby (špičky paprsků ploutví), zahoď jen osamělé tečky daleko
    near = ndimage.binary_dilation(lab2 == keep, iterations=6)
    for i, s in enumerate(sizes, 1):
        if i != keep and not (near & (lab2 == i)).any():
            fg[lab2 == i] = False
fg = ndimage.binary_fill_holes(fg)

# 2) měkká alfa: uvnitř 1, v pozadí 0, v pásu kolem hranice podle odstupu od bílé
band = ndimage.binary_dilation(fg, iterations=2) & ~ndimage.binary_erosion(fg, iterations=2)
a = fg.astype(np.float32)
soft = np.clip((dist - TOL * 0.5) / (SOFT - TOL * 0.5), 0, 1)
a[band] = soft[band] * ndimage.binary_dilation(fg, iterations=1)[band]
a = ndimage.gaussian_filter(a, FEATHER * 0.6)
a = np.clip((a - 0.06) / 0.88, 0, 1)                 # lehce stáhnout lem, ať nezůstane bílá svatozář
a[ndimage.binary_erosion(fg, iterations=3)] = 1.0     # vnitřek zůstane plně neprůhledný

# odbělení okraje: pozorovaná barva = a*c + (1-a)*255 → c
am = np.maximum(a, 1e-3)[..., None]
col = np.clip((rgb - (1 - am) * 255.0) / am, 0, 255)
col = np.where(a[..., None] > 0.98, rgb, col)

# 3) ořez
ys, xs = np.nonzero(a > 0.02)
y0, y1 = max(ys.min() - PAD, 0), min(ys.max() + PAD + 1, h)
x0, x1 = max(xs.min() - PAD, 0), min(xs.max() + PAD + 1, w)
col, a = col[y0:y1, x0:x1], a[y0:y1, x0:x1]

# 4) barva pod průhlednými pixely = nejbližší pixel ryby
solid = a > 0.5
_, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
col = np.where(solid[..., None], col, col[iy, ix])

img = Image.fromarray(np.dstack([col, a * 255]).round().astype(np.uint8), "RGBA")
if img.width > MAX_W:
    img = img.resize((MAX_W, round(img.height * MAX_W / img.width)), Image.LANCZOS)
img.save(dst, optimize=True)
print(f"{dst}: {img.width}×{img.height} (ořez x {x0}–{x1}, y {y0}–{y1} ze {w}×{h})")
