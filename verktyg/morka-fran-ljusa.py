# Gör en bild på ett mörkt hänge (MDF) av fotot på det ljusa, när det mörka saknar eget foto.
# Färgen tas från de andra mörka hängena. Kör från repots rot:
#   python3 verktyg/morka-fran-ljusa.py koppartalten [styrka]
# Används för Koppartälten och Stadsbiblioteket.
import numpy as np, sys
from PIL import Image, ImageFilter
from skimage import color
from scipy import ndimage as ndi
MOTIV=sys.argv[1] if len(sys.argv)>1 else "koppartalten"
IMG="web/img/"  # körs från repots rot
def las(f): return np.asarray(Image.open(IMG+f).convert("RGB")).astype(float)/255
def tramask(lab):
    rod=(lab[...,1]>22)
    tra=(lab[...,2]>12.5)&~ndi.binary_dilation(rod,iterations=2)
    tra=ndi.binary_closing(tra,iterations=1)
    # mörka graveringslinjer innanför träet
    inne=ndi.binary_fill_holes(ndi.binary_closing(tra,iterations=3))
    linjer=inne&(lab[...,0]<60)&(lab[...,2]>6)&~rod
    m=tra|linjer
    lbl,n=ndi.label(m); st=ndi.sum(m,lbl,range(1,n+1))
    return np.isin(lbl,1+np.where(st>300)[0])
ref=[]
for f in ["morka-karlbergs-slott.jpg","morka-bonniers-konsthall.jpg","morka-sven-harrys.jpg","morka-norra-tornen.jpg","morka-matteuskyrkan.jpg","morka-gustav-vasa-kyrka.jpg"]:
    lab=color.rgb2lab(las(f)); ref.append(lab[ndi.binary_erosion(tramask(lab),iterations=2)])
ref=np.concatenate(ref); rL,ra,rb=np.median(ref,0); rs=ref[:,0].std()
src=las(f"ljusa-{MOTIV}.jpg"); lab=color.rgb2lab(src); m0=tramask(lab)
L=lab[...,0]; sL=np.median(L[m0]); ss=L[m0].std()
k=float(sys.argv[2]) if len(sys.argv)>2 else 0.9
nyL=rL+(L-sL)*(rs/ss)*k
ny=np.stack([nyL,ra+(lab[...,1]-np.median(lab[...,1][m0]))*0.4,rb+(lab[...,2]-np.median(lab[...,2][m0]))*0.4],-1)
ut=color.lab2rgb(ny)
m1=ndi.binary_dilation(m0,iterations=1)
m=np.asarray(Image.fromarray((m1*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.0))).astype(float)/255
res=src*(1-m[...,None])+ut*m[...,None]
Image.fromarray((np.clip(res,0,1)*255).astype(np.uint8)).save(IMG+f"morka-{MOTIV}.jpg",quality=90)
print("ref",round(rL,1),round(ra,1),round(rb,1),"src",round(sL,1),"andel",m0.mean())
