"""Fonds PC des personnages (assets/img/fonds) d'après les affiches officielles (compte officiel HoYoLAB, séries « Extraterrestrial Satellite
Communication », « Amphoreus' Saga of Heroes », « Aha Instant »). Personnage au centre, textes effacés, côtés complétés par le décor flou.
Dossier de travail : tout/<id>.img (affiche), tout/<id>-hd.webp (agrandie par tools/agrandir_images.py si < 1920 px), tout/<id>-m.png (détourage),
m/lama.onnx. python3 affiches.py ID… → sortie/<id>.webp. Personnage sans affiche : illustration.py. Un nouveau personnage = une ligne dans D."""
import sys,json,os
sys.path.append('sp')
from scipy import ndimage as nd
import numpy as np
from PIL import Image,ImageDraw,ImageFilter as F,ImageChops as K
import onnxruntime as ort
from PIL import ImageFilter
o=ort.SessionOptions(); o.intra_op_num_threads=2; l=ort.InferenceSession('m/lama.onnx',o)
def lama(im,m,W=1024,H=576):
    # deux passes : l'ensemble en 512, puis en tuiles 512 à W×H pour le détail
    def go(a,b):
        r=l.run(None,{'image':np.asarray(a).astype('f4').transpose(2,0,1)[None]/255,'mask':(np.asarray(b)>20).astype('f4')[None,None]})[0][0].transpose(1,2,0)
        return Image.fromarray(np.clip(r if r.max()>2 else r*255,0,255).astype('u1'))
    g=go(im.resize((512,512),Image.LANCZOS),m.resize((512,512)))
    return Image.composite(g.resize(im.size,Image.LANCZOS),im,m.filter(ImageFilter.GaussianBlur(5)))
L=(0,0,112,34)
D={'1512':(.71,[(0,0,42,22),(18,48,134,110),(22,104,120,134)]),'1513':(.30,[(282,0,320,24),(190,54,320,134)]),'1005':(.58,[(261,5,319,31),(10,120,86,155)]),'1014':(.64,[L,(12,42,102,104),(0,116,78,148)]),'1015':(.70,[L,(8,68,110,112),(0,116,78,148)]),
'1111':(.61,[(0,0,85,42),(5,115,92,172)]),'1112':(.70,[L,(3,52,94,110),(0,118,92,162)]),'1203':(.65,[(0,0,80,40),(3,125,90,168)]),
'1204':(.58,[(0,0,80,40),(3,118,92,164)]),'1205':(.63,[(0,0,80,40),(15,105,80,165)]),'1207':(.56,[(0,0,80,36),(3,115,88,162)]),
'1210':(.68,[L,(3,92,104,124),(0,124,62,162)]),'1212':(.68,[(60,0,190,16),(5,16,142,94),(262,4,320,36)]),'1214':(.635,[(0,0,60,32),(3,95,82,128),(0,126,52,162)]),
'1215':(.52,[(0,0,60,32),(3,92,90,124),(0,126,52,162)]),'1217':(.41,[(262,2,320,32),(212,72,320,128),(250,126,320,164)]),'1218':(.63,[L,(12,42,102,104),(0,118,98,160)]),
'1220':(.64,[L,(5,52,128,112),(0,118,108,160)]),'1221':(.64,[L,(12,56,108,116),(0,118,108,160)]),'1222':(.58,[L,(5,56,108,118),(0,118,104,160)]),
'1223':(.65,[L,(22,52,128,114),(0,118,108,160)]),'1225':(.64,[L,(14,46,132,114),(0,118,108,160)]),'1301':(.71,[L,(5,76,118,126),(0,122,108,160)]),
'1302':(.58,[(0,0,60,30),(3,86,112,128),(0,124,54,162)]),'1303':(.67,[(0,0,60,30),(3,88,100,124),(0,124,54,162)]),'1304':(.59,[L,(5,56,98,112),(0,126,104,160)]),
'1305':(.38,[(260,2,320,30),(222,92,316,132),(258,128,320,164),(186,116,264,148)]),'1306':(.60,[L,(5,78,100,132),(0,122,108,158)]),'1307':(.62,[L,(3,96,134,128),(0,122,112,154)]),
'1308':(.64,[(0,0,64,38),(38,0,106,13),(0,83,106,155)]),'1309':(.655,[(262,2,320,34),(6,36,104,98),(0,94,114,126)]),'1310':(.64,[L,(3,56,118,108),(0,118,108,160)]),
'1312':(.74,[L,(4,66,104,106),(0,122,108,160)]),'1313':(.64,[L,(8,34,112,112),(0,118,102,162)]),'1314':(.58,[(262,2,320,32),(0,0,100,14),(4,42,114,104),(0,110,108,152)]),
'1315':(.63,[L,(5,66,112,116),(0,122,108,162)]),'1317':(.73,[L,(6,44,122,112),(0,114,104,156)]),'1321':(.65,[L,(3,56,134,108),(0,116,116,166)]),
'1401':(.34,[(266,2,320,28),(214,56,320,126),(2,122,114,148)]),
'1501':(.70,[(0,6,56,34),(12,62,128,114),(30,114,124,144)]),'1502':(.655,[(0,0,60,30),(14,78,124,130),(20,126,138,164)]),'1503':(.68,[(0,0,60,30),(16,42,114,110),(26,106,114,144)]),
'1504':(.67,[(0,0,60,30),(12,62,128,108),(36,104,124,142)]),'1505':(.33,[(270,2,320,26),(190,68,310,118),(200,112,296,148)]),'1506':(.70,[(0,0,60,30),(12,52,144,98),(30,94,140,132)]),
'1507':(.66,[(0,0,60,30),(8,52,138,114),(16,112,134,148),(4,154,58,176)]),'1508':(.34,[(230,4,320,32),(172,62,314,100),(190,96,314,122),(248,140,320,180)]),'1509':(.32,[(230,4,320,32),(172,52,316,94),(186,90,316,116),(248,150,320,180)]),
'1510':(.70,[(0,0,60,30),(10,52,170,104),(14,104,134,142)]),'1511':(.61,[(20,10,66,38),(36,46,116,128),(30,102,116,128)]),
'1514':(.69,[(8,0,76,22),(0,42,94,104),(34,138,92,176),(0,170,320,180)]),'1515':(.61,[(0,0,76,22),(8,52,122,104),(18,124,52,158),(0,172,320,180)])}
# série Amphoréus : cadre blanc, seul le décor central est gardé
A={'1402':(.55,(228,26,312,74)),'1403':(.47,(236,26,314,80)),'1404':(.42,(228,22,306,80)),'1405':(.52,(236,26,314,86)),'1406':(.50,(228,18,312,82)),'1407':(.47,(219,37,315,80)),'1408':(.47,(235,25,314,80)),
'1409':(.46,(236,22,320,78)),'1410':(.45,(225,33,314,88)),'1412':(.46,(222,22,320,78)),'1413':(.45,(232,24,320,86)),'1414':(.48,(205,32,320,76)),'1415':(.50,(234,26,320,90))}
# textes à effacer même s'ils touchent le personnage
FORCE={'1307':[(3,94,126,129)],'1314':[(4,40,104,106),(0,108,108,156)],'1401':[(0,123,107,143)],'1502':[(0,78,124,130),(0,126,142,166)],'1504':[(12,62,126,108),(36,104,124,142)],'1507':[(0,52,138,114),(0,112,134,148)],'1509':[(180,52,316,94),(186,90,316,116)],'1111':[(0,115,92,172)]}
# citations posées sur le dessin : seules les lettres sont effacées
CIT={'1005':(206,96,296,114),'1111':(190,112,318,152),'1203':(202,108,320,144),'1204':(186,106,320,140),'1207':(180,96,314,138)}
# décor flou tiré de l'affiche entière (personnage trop grand pour être retiré proprement)
ENTIER={'1504','1505','1507','1509'}
# décor net plus grand que l'ellipse commune (x autour du personnage, y)
EL={'1406':(-620,130,620,900),'1403':(-600,150,620,940),'1405':(-480,60,480,940)}
CW,CH,Z=2400,1080,1.12
def faire(k):
    src=f'tout/{k}-hd.webp' if os.path.exists(f'tout/{k}-hd.webp') else f'tout/{k}.img'
    im=Image.open(src).convert('RGB').resize((1920,1080),Image.LANCZOS)
    am=k in A
    cx,T=(A[k][0],[(0,0,46,30),(206,4,310,34),(18,144,114,172),A[k][1]]) if am else D[k]
    t=Image.new('L',im.size); d=ImageDraw.Draw(t)
    for b in T: d.rectangle([v*6 for v in b],fill=255)
    pm=Image.open(f'tout/{k}-m.png').convert('L').resize(im.size)
    pers=pm.point(lambda x:255 if x>100 else 0)
    # morceaux détourés surtout dans une zone de texte : c'est le titre, pas le personnage
    a=np.asarray(pers)>0; zt=np.asarray(t)>0; lb,n=nd.label(a); tot=np.bincount(lb.ravel()); ded=np.bincount(lb[zt],minlength=n+1)
    for i in range(1,n+1):
        if ded[i]>.45*tot[i] and tot[i]<150000: a[lb==i]=False
    if k=='1402': a[840:,:690]=False
    for b in FORCE.get(k,[]): a[b[1]*6:b[3]*6,b[0]*6:b[2]*6]=False
    pers=Image.fromarray((a*255).astype('u1'))
    tr=K.subtract(t,pers.filter(F.MaxFilter(5)))
    if k in CIT:
        b=[v*6 for v in CIT[k]]; z=np.asarray(im.crop(b).convert('L')).astype('f4'); med=nd.median_filter(z,size=31)
        l=nd.binary_dilation(np.abs(z-med)>(16 if k!='1005' else 22),iterations=4); tr.paste(Image.fromarray((l*255).astype('u1')),b[:2])
    net=lama(im,tr)
    gros=pers.resize((480,270)).filter(F.MaxFilter(13)).resize(im.size)
    deco=net if k in ENTIER else lama(net,gros)
    h=750 if am else 900; w=h*16//9; x0=int(min(max(cx*1920-w/2,40),1880-w)); y0=(1080-h)//2
    fd=deco.crop((x0,y0,x0+w,y0+h)).resize((CW,CW*9//16),Image.BICUBIC); y=(fd.height-CH)//2; fd=fd.crop((0,y,CW,y+CH)).filter(F.GaussianBlur(24))
    bx=Image.new('L',im.size,0); bx.paste(255,(75,75,1845,1005)); bx=bx.filter(F.GaussianBlur(14))
    if am:
        m=Image.new('L',im.size); X=cx*1920; ImageDraw.Draw(m).ellipse([X+EL[k][0],EL[k][1],X+EL[k][2],EL[k][3]] if k in EL else [X-600,420,X+600,860],fill=255); m=m.filter(F.GaussianBlur(75))
        m=K.lighter(m,pers.filter(F.MinFilter(3)).filter(F.GaussianBlur(1.6))); m=K.multiply(m,bx)
        if k=='1402': m=Image.fromarray((np.asarray(m)*np.clip((np.arange(1920)-330)/260,0,1)[None]).astype('u1'))
    else: m=Image.new('L',im.size,0); m.paste(255,(150,75,1770,1005)); m=K.multiply(m.filter(F.BoxBlur(60)).filter(F.GaussianBlur(20)),bx) if 0 else bx
    w,h=int(1920*Z),int(1080*Z); net=net.resize((w,h),Image.LANCZOS); m=m.resize((w,h))
    # bords gauche et droit de l'affiche fondus dans le décor flou, haut et bas hors de l'image
    g=np.clip(np.minimum(np.arange(w),np.arange(w)[::-1])/260-.3,0,1)[None]; m=Image.fromarray((np.asarray(m)*g).astype('u1'))
    out=fd; out.paste(net,(int(CW/2-cx*w),(CH-h)//2),m); return out
if __name__=='__main__':
    os.makedirs('sortie',exist_ok=True)
    for k in sys.argv[1:]: faire(k).save(f'sortie/{k}.webp',quality=84,method=5); print(k,flush=True)
