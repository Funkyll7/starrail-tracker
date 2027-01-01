# départ pour le modèle : affiche nette au centre + son propre décor agrandi autour ; masque = zones à redessiner
src=open('degrade.py').read().split("def teinte")[0]
exec(src)
BOITE={'1217':(0,760,640,1079),'1006':(1380,820,1770,1079),'1015':(880,30,1500,1060),'1510':(1110,0,1850,1060),'1508':(400,0,1000,1070)}
SEUL={'1512':(1120,0,1919,1079),'1312':(960,60,1919,1079),'1211':(1360,0,1919,1079),'1108':(900,30,1919,1079),'1201':(700,150,1600,1079),'1301':(800,0,1870,1079),'1505':(430,0,990,1079),'1502':(1130,170,1740,1020),'1509':(270,0,880,1079),'1504':(1100,0,1610,1079),'1507':(880,0,1460,1079)} # détourage trop large : la zone du personnage seul
GARDE={'1209':[(171, 217), (232, 232), (330, 271), (445, 321), (535, 378), (552, 424), (517, 438), (467, 410), (356, 365), (249, 299), (187, 249)],'1102':[(178,280),(240,212),(322,162),(328,135),(328,98),(400,98),(470,75),(560,38),(780,25),(700,70),(580,105),(478,125),(484,178),(600,232),(760,308),(835,352),(805,385),(620,302),(540,288),(470,248),(385,243),(358,218),(300,228),(240,264)],'1312':[(108,490),(480,640),(607,765),(595,790),(560,775),(553,828),(520,825),(530,765),(425,700),(420,738),(385,730),(345,690),(340,728),(308,725),(312,670),(175,585),(165,610),(118,600),(118,555),(145,540)],'1308':[(385,225),(402,225),(450,345),(530,345),(560,450),(640,560),(690,660),(690,800),(610,840),(400,840),(370,770),(305,710),(335,640),(315,625),(325,500),(345,380),(385,350)]} # morceau de l'affiche oublié par le détourage ou trop loin du personnage (dessous du chariot, vertèbres)
CIEL={'1407':[(1264, -11), (1777, -11), (1810, 108), (1783, 213), (1810, 358), (1843, 463), (1961, 620), (2106, 620), (2135, 713), (2135, 930), (1908, 936), (1724, 943), (1527, 884), (1396, 620), (1330, 226)],'1102':[(1700,80),(2010,80),(2010,1000),(1700,1000)],'1312':[(1230,30),(1660,40),(1660,1040),(1290,1050),(1300,880),(1250,650),(1240,480),(1330,300)]} # coin de vrai décor à garder, en pixels de l'image finale, bord fondu
RECUL={'1102':(.78,302,125),'1407':(.84,70,0)} # affiche réduite et déplacée (échelle, x, y) : la faux et Pollux restent visibles entre les panneaux du site
SANS={'1407':[(560,235),(660,150),(700,190),(730,215),(660,262),(560,268)],'1206':[(1700,600),(1760,545),(1900,600),(1910,960),(1690,960),(1720,760)],'1314':[(735,690),(790,690),(885,850),(885,880),(830,885),(735,740)],'1110':[(0,1080),(0,820),(150,640),(190,290),(300,280),(400,370),(545,430),(560,770),(760,780),(810,900),(800,1080)],'1414':[(440,740),(440,600),(700,540),(930,590),(1390,300),(1415,240),(1640,240),(1735,380),(1735,415),(1690,420),(1560,385),(1480,350),(1448,305),(1390,300),(930,590),(930,700),(700,770)],'1213':[(1530,0),(1950,0),(1900,120),(1790,240),(1790,420),(1740,470),(1660,400),(1900,730),(1900,1080),(1650,1080),(1645,1010),(1600,960),(1560,900),(1590,830),(1700,730),(1900,730),(1660,400)],'1102':[(480,0),(590,0),(588,115),(560,185),(535,200),(395,170),(395,140),(500,140)],'1515':[(335,205),(480,205),(605,240),(620,420),(560,480),(335,300)]} # objet de l'affiche coupé, sans rapport avec le personnage, en pixels de l'image finale
# 1513 : l'affiche est penchée ; sous l'horizon on ne garde que le transat, la serviette et le panneau (coordonnées ×1,6, x décalé de 420)
PLAGE=[[(343,0),(375,0),(395,45),(415,110),(420,165),(330,165),(327,80)],[(185,415),(240,420),(240,515),(211,512),(222,438),(187,428)],[(240,425),(392,470),(392,505),(240,455)],[(338,442),(400,445),(388,495),(364,575),(357,608),(343,592),(331,500)],[(400,465),(600,520),(640,560),(635,595),(560,570),(400,512)],[(600,530),(720,525),(820,535),(858,605),(862,622),(700,635),(655,580)],[(650,575),(700,632),(860,612),(862,632),(848,640),(858,675),(838,675),(828,640),(700,648),(692,675),(668,675),(632,595)],[(500,470),(523,473),(610,510),(600,590),(592,675),(438,675),(436,647),(487,619),(512,562)],[(640,165),(860,170),(882,190),(860,212),(850,225),(868,250),(840,285),(812,300),(804,350),(740,335),(730,370),(722,395),(700,415),(690,480),(676,492),(660,480),(680,410),(650,380),(665,345),(622,310),(622,275),(640,265),(625,245),(640,220)]]
UNI={'1213':((.1,.12,.24),(.08,.16,.24)),'1013':((.36,.24,.5),(.46,.32,.62)),'1312':((1,.92,.78),(.86,.8,.9)),'1205':((.12,.16,.26),(.07,.09,.16)),'1102':((.55,.5,.78),(.72,.66,.9)),'1112':((.1,.13,.25),(.16,.13,.2)),'1512':((.15,.75,.85),(1,.9,.72))} # teintes de départ, de gauche à droite, quand le bord de l'affiche ne donne rien de bon
def autour(k,a,m):
    if k=='1101': net=Image.open('web/bronya.jpg').convert('RGB'); am=False; cx=.515; dec=net.copy()
    else: net,pers,tr,cx,am=faire(k); gros=pers.resize((480,270)).filter(F.MaxFilter(13)).resize(net.size)
    if k in BOITE: ImageDraw.Draw(gros).rectangle(BOITE[k],fill=255)
    if k in SEUL: gros=Image.new('L',net.size); ImageDraw.Draw(gros).rectangle(SEUL[k],fill=255)
    if k!='1101': dec=net if np.asarray(gros).mean()>140 else lama(net,gros)
    if am: # scène centrale de l'affiche, sans le papier blanc ni le bandeau
        q=np.asarray(dec.filter(F.GaussianBlur(4))).astype(int); f=(q.min(2)>188)&(q.max(2)-q.min(2)<34); lb,n=nd.label(f); t=np.bincount(lb.ravel()); t[0]=0
        f=nd.binary_dilation((t>9000)[lb],iterations=14); f[:300]=True; f[940:]=True; dec=lama(dec,Image.fromarray((f*255).astype('u1'))) # papier blanc et bandeau : remplacés par la suite de la scène
        X=cx*1920; w=900; x0=int(min(max(X-w/2,90),1830-w)); c=dec.crop((x0,360,x0+w,860))
    else: c=dec.crop((84,84,1836,996))
    h=CH; w=round(c.width*h/c.height); c=c.resize((w,h),Image.LANCZOS); f=c.transpose(Image.FLIP_LEFT_RIGHT); o=Image.new('RGB',(CW,CH))
    if am: x=(CW-w)//2; o.paste(c,(x,0)); o.paste(f,(x-w,0)); o.paste(f,(x+w,0))
    else:
        s,x,y,b=CAD[k]; c=dec.crop(b).resize((round((b[2]-b[0])*s),round((b[3]-b[1])*s)),Image.LANCZOS); x+=round(b[0]*s); y+=round(b[1]*s); w,h=c.size; f=c.transpose(Image.FLIP_LEFT_RIGHT)
        for j in (-1,0,1):
            for i in (-1,0,1): t=f if i else c; o.paste(t.transpose(Image.FLIP_TOP_BOTTOM) if j else t,(x+i*w,y+j*h))
    return arr(o)
def plage():
    # 1513 : ciel, mer et sable à la même hauteur des deux côtés, d'après la gauche de l'affiche
    y=np.arange(CH); P=[(0,18,20,110),(330,110,80,205),(560,240,175,235),(578,250,205,240),(580,70,140,205),(690,120,205,225),(715,245,240,240),(735,228,200,190),(1080,205,172,170)]
    return np.stack([np.repeat(np.interp(y,[p[0] for p in P],[p[c] for p in P])[:,None],CW,1) for c in (1,2,3)],2)
if __name__=='__main__':
    os.makedirs('dep',exist_ok=True)
    for k in sys.argv[1:]:
        a,m=couche(k)
        if k in GARDE: g=Image.new('L',(CW,CH)); ImageDraw.Draw(g).polygon([(({'1102':182,'1209':86}[k])+x*1.2,y*1.2) if k in ('1102','1209') else (150+x*1.25,y*1.25) for x,y in GARDE[k]],fill=255); m=np.maximum(m,arr(g.filter(F.GaussianBlur(14 if k=='1308' else 2)))/255)
        if k in CIEL: g=Image.new('L',(CW,CH)); ImageDraw.Draw(g).polygon(CIEL[k],fill=255); m=np.maximum(m,arr(g.filter(F.GaussianBlur(22)))/255)
        if k in SANS: g=Image.new('L',(CW,CH)); ImageDraw.Draw(g).polygon(SANS[k],fill=255); m=m*(1-arr(g.filter(F.GaussianBlur(3)))/255)
        if k=='1513':
            net,pers,*_=faire(k); c,x,y,b=CAD[k]; g=Image.new('L',(CW,CH)); g.paste(pers.resize((round(1920*c),round(1080*c))),(x,y)); d=ImageDraw.Draw(g)
            for q in PLAGE: d.polygon([(420+u*1.6,v*1.6) for u,v in q],fill=255)
            m=np.maximum(m*np.clip((550-np.arange(CH))/120,0,1)[:,None],arr(g.filter(F.GaussianBlur(2)))/255)
        if k in RECUL:
            f,x,y=RECUL[k]; t=(round(CW*f),round(CH*f)); z=Image.new('RGB',(CW,CH)); z.paste(Image.fromarray(a.clip(0,255).astype('u1')).resize(t,Image.LANCZOS),(x,y)); g=Image.new('L',(CW,CH)); g.paste(Image.fromarray((m*255).clip(0,255).astype('u1')).resize(t,Image.LANCZOS),(x,y)); a=arr(z); m=arr(g)/255
        r=plage() if k=='1513' else np.linspace(*UNI[k],CW)[None].repeat(CH,0)*255 if k in UNI else autour(k,a,m); n=np.clip((m-.08)/.12,0,1); m=doux(m-.2,.35) # le modèle voit l'affiche entière partout où elle sera fondue : ni membre transparent, ni double
        o=Image.fromarray(np.clip(a*n[...,None]+r*(1-n[...,None]),0,255).astype('u1'))
        if k in SANS: g=Image.new('L',(CW,CH)); ImageDraw.Draw(g).polygon(SANS[k],fill=255); o=lama(o,g).resize(o.size) # suite du décor à la place
        o.save(f'dep/{k}.png',compress_level=1)
        Image.fromarray((m*255).astype('u1')).save(f'dep/{k}-m.png'); Image.fromarray(a.astype('u1')).save(f'dep/{k}-a.png',compress_level=1); print(k,flush=True)
