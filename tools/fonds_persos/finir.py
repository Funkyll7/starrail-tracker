# remet l'affiche officielle nette par-dessus le décor redessiné
import sys,numpy as np
from PIL import Image
for k in sys.argv[1:]:
    b=np.asarray(Image.open(f'peint/{k}-g.webp').convert('RGB')).astype('f4'); a=np.asarray(Image.open(f'dep/{k}-a.png')).astype('f4'); m=np.asarray(Image.open(f'dep/{k}-m.png')).astype('f4')[...,None]/255
    Image.fromarray(np.clip(a*m+b*(1-m),0,255).astype('u1')).save(f'peint/{k}-f.png',compress_level=1)
