"""Fond PC d'un personnage sans affiche officielle, tiré de son illustration du jeu. À lancer à la racine : python3 tools/fonds_persos/illustration.py ID… → sortie/<id>.webp"""
import json,sys,numpy as np,re
from PIL import Image,ImageFilter as F
R='assets/img/jeu/image/character_portrait_hd/'; js=open('assets/js/ui/cadrages.js').read()
CW,CH=2400,1080
for k in sys.argv[1:]:
    im=Image.open(R+k+'.webp').convert('RGBA'); w=int(1.14*CH); im=im.resize((w,w*im.height//im.width),Image.LANCZOS)
    m=re.search(r'"?%s"?:\s*\[([^\]]*)\]'%k,js); c=[float(x) for x in m[1].split(',')] if m else [.5,.42]; cx=c[2] if len(c)>2 else c[0]
    # décor : couleurs de l'illustration étirées à tout l'écran, transparents bouchés par la couleur voisine
    a=np.asarray(im).astype('f4'); al=a[...,3:]/255; s=Image.fromarray((a[...,:3]*al).astype('u1')).resize((120,120)); q=Image.fromarray((al[...,0]*255).astype('u1')).resize((120,120))
    b=np.asarray(s.filter(F.GaussianBlur(14))).astype('f4'); p=np.asarray(q.filter(F.GaussianBlur(14))).astype('f4')[...,None]/255
    f=Image.fromarray(np.clip(b/np.maximum(p,.02)*.62,0,255).astype('u1')).crop((14,30,106,86)).resize((CW,CH),Image.BICUBIC).filter(F.GaussianBlur(40))
    W=int(CW*1.12); g=im.resize((W,W)).filter(F.GaussianBlur(30)); f.paste(g,((CW-W)//2+int((.5-cx)*W),(CH-W)//2),g.getchannel('A').point(lambda x:int(x*.85))); f=f.filter(F.GaussianBlur(10))
    f=Image.blend(f,Image.new('RGB',f.size,(11,18,32)),.12)
    f.paste(im,(int(CW/2-cx*w),(CH-im.height)//2),im); f.save(f'sortie/{k}.webp',quality=84,method=5)
