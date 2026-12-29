# Pionnier homme : son illustration du jeu posée sur l'image du joueur (Harmonie) ou sur un ciel dessiné ici (Destruction, Préservation)
import sys; sys.path.append('sp')
import numpy as np
from PIL import Image,ImageFilter as F
from scipy import ndimage as nd
P='../w205/assets/img/jeu/image/character_portrait/'
def illu(k,t):
    a=Image.open(P+k+'.webp').convert('RGBA').getchannel('A').resize((t,t),Image.LANCZOS); return Image.open(f'pio/{k}-hd.png').convert('RGB').resize((t,t),Image.LANCZOS),a
import os
G=os.path.exists('pio/large.webp'); g=Image.open('pio/large.webp') if G else Image.new('RGB',(2,2)); g=g.convert('RGB').resize((1920,1080),Image.LANCZOS)
if G: g.save('tout/8006.img','PNG')
if G and os.path.exists('pio/8005-hd.png'):
    t=round(860*1.391*1.6); im,a=illu('8005',t); a=a.point(lambda v:255 if v>250 else 0).filter(F.MinFilter(9)).filter(F.GaussianBlur(5)); o=g.copy(); o.paste(im,(round(2.5*1.6),round(-342.7*1.6)),a); o.save('tout/8005.img','PNG')
def ciel(k,haut,bas,lueur):
    r=np.random.default_rng(7); Y,X=np.mgrid[0:1080,0:1920]; n=sum(nd.zoom(r.random((5*2**q+1,8*2**q+1)),(1080/(5*2**q+1),1920/(8*2**q+1)),order=3)[:1080,:1920]/2**q for q in range(5)); n=(n-n.min())/(n.max()-n.min())
    c=np.array(haut)*(1-Y[...,None]/1080)+np.array(bas)*(Y[...,None]/1080); c=c*(.55+.7*n[...,None])+np.array(lueur)*(n[...,None]**4)*.9
    s=nd.gaussian_filter((r.random((1080,1920))>.9994).astype('f4'),1.3)*2200; return Image.fromarray(np.clip(c+s[...,None],0,255).astype('u1'))
for k,c,t,x in (('8001',((26,28,74),(18,40,120),(190,170,230)),1120,.51),('8003',((38,34,74),(92,46,48),(255,150,70)),1300,.51)):
    if not os.path.exists(f'pio/{k}-hd.png'): continue
    im,a=illu(k,t); bb=a.getbbox(); y=round(540-(bb[1]+bb[3])/2); o=ciel(k,*c); o.paste(im,(round(960-t*x),y),a); o.save(f'tout/{k}.img','PNG'); m=Image.new('L',(1920,1080)); m.paste(a,(round(960-t*x),y)); m.resize((960,540)).save(f'tout/{k}-m.png')
