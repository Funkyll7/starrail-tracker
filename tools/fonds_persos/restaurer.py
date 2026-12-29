# remet les images de départ sauvegardées (fonds-depart/*.webp et *-m.png) dans <travail>/drip/dep : python restaurer.py <fonds-depart> <travail>
import glob,os,shutil,sys
from PIL import Image
o=sys.argv[2]+'/drip/dep/'; os.makedirs(o,exist_ok=True)
for p in glob.glob(sys.argv[1]+'/*'):
    n=os.path.basename(p)
    if n.endswith('.webp'): Image.open(p).convert('RGB').save(o+n[:-5]+'.png',compress_level=1)
    elif n.endswith('-m.png'): shutil.copy(p,o+n)
print(len(glob.glob(o+'*-a.png')),'départs')
