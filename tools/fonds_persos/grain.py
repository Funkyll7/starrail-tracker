# ôte le grain des aplats sans toucher aux traits : médiane là où l'image est calme
import sys,numpy as np
from PIL import Image,ImageFilter as F
from scipy import ndimage as nd
k=sys.argv[1]; S=sys.argv[2]+'/' # dossier des dessins bruts, puis dossier de sortie en 3e
a=np.asarray(Image.open(f'{S}{k}.png').convert('RGB')).astype('f4'); b=np.stack([nd.gaussian_filter(nd.median_filter(a[...,c],7),1) for c in range(3)],2)
g=nd.gaussian_filter(b.mean(2),1.5); t=np.hypot(nd.sobel(g,0),nd.sobel(g,1)); w=np.clip(1-nd.gaussian_filter(t,2)/14,0,1)[...,None]
Image.fromarray((b*w+a*(1-w)).clip(0,255).astype('u1')).save(f'{sys.argv[3]}/{k}.png')
