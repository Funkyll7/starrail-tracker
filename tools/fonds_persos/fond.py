import numpy as np,onnxruntime as ort
from PIL import Image,ImageDraw,ImageFilter
o=ort.SessionOptions(); o.intra_op_num_threads=3; l=ort.InferenceSession('m/lama.onnx',o)
T={'phainon':[(4,6,68,40),(322,10,472,44),(368,40,490,124),(32,228,152,264)],'acheron':[(4,8,96,58),(0,130,166,242)],
'castorice':[(3,4,66,40),(366,18,472,48),(342,58,492,124),(32,228,172,264)],'kafka':[(408,8,498,48),(326,154,456,176),(16,188,134,242)],'hysilens':[(3,8,70,42),(386,16,482,46),(352,52,490,138),(32,230,152,264)]}
def lama(im,m,W=1024,H=576):
    # deux passes : l'ensemble en 512, puis en tuiles 512 à W×H pour le détail
    def go(a,b):
        r=l.run(None,{'image':np.asarray(a).astype('f4').transpose(2,0,1)[None]/255,'mask':(np.asarray(b)>20).astype('f4')[None,None]})[0][0].transpose(1,2,0)
        return Image.fromarray(np.clip(r if r.max()>2 else r*255,0,255).astype('u1'))
    g=go(im.resize((512,512),Image.LANCZOS),m.resize((512,512)))
    return Image.composite(g.resize(im.size,Image.LANCZOS),im,m.filter(ImageFilter.GaussianBlur(5)))
c=Image.new('RGB',(1500,570))
for k,(n,B) in enumerate(T.items()):
    im=Image.open(n+'.img').convert('RGB'); W,H=im.size; f=W/500
    m=Image.open(n+'-m.png').convert('L').point(lambda x:255 if x>30 else 0).resize((W//2,H//2)).filter(ImageFilter.MaxFilter(17)).resize((W,H))
    d=ImageDraw.Draw(m)
    for b in B: d.rectangle([v*f for v in b],fill=255)
    r=lama(im,m); r.save(n+'-f.png'); r.thumbnail((500,285)); c.paste(r,(k%3*500,k//3*285))
c.save('fond.png')
