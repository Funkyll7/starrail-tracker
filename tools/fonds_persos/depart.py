# départ pour le modèle : affiche nette au centre + son propre décor agrandi autour ; masque = zones à redessiner
src=open('degrade.py').read().split("def teinte")[0]
exec(src)
BOITE={'1217':(0,760,640,1079),'1006':(1380,820,1770,1079),'1015':(880,30,1500,1060),'1510':(1110,0,1850,1060),'1508':(400,0,1000,1070)}
SEUL={'1512':(1120,0,1919,1079),'1312':(960,60,1919,1079),'1211':(1360,0,1919,1079),'1108':(900,30,1919,1079),'1201':(700,150,1600,1079),'1301':(800,0,1870,1079),'1505':(430,0,990,1079),'1502':(1130,170,1740,1020),'1509':(270,0,880,1079),'1504':(1100,0,1610,1079),'1507':(880,0,1460,1079)} # détourage trop large : la zone du personnage seul
GARDE={'1312':[(108,490),(480,640),(607,765),(595,790),(560,775),(553,828),(520,825),(530,765),(425,700),(420,738),(385,730),(345,690),(340,728),(308,725),(312,670),(175,585),(165,610),(118,600),(118,555),(145,540)],'1308':[(385,225),(402,225),(450,345),(530,345),(560,450),(640,560),(690,660),(690,800),(610,840),(400,840),(370,770),(305,710),(335,640),(315,625),(325,500),(345,380),(385,350)]} # morceau de l'affiche oublié par le détourage ou trop loin du personnage (dessous du chariot, vertèbres)
CIEL={'1312':[(1230,30),(1660,40),(1660,1040),(1290,1050),(1300,880),(1250,650),(1240,480),(1330,300)]} # coin de vrai décor à garder, en pixels de l'image finale, bord fondu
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
        if k in GARDE: g=Image.new('L',(CW,CH)); ImageDraw.Draw(g).polygon([(150+x*1.25,y*1.25) for x,y in GARDE[k]],fill=255); m=np.maximum(m,arr(g.filter(F.GaussianBlur(14 if k=='1308' else 2)))/255)
        if k in CIEL: g=Image.new('L',(CW,CH)); ImageDraw.Draw(g).polygon(CIEL[k],fill=255); m=np.maximum(m,arr(g.filter(F.GaussianBlur(22)))/255)
        r=autour(k,a,m) if k!='1513' else plage(); n=np.clip((m-.08)/.12,0,1); m=doux(m-.2,.35) # le modèle voit l'affiche entière partout où elle sera fondue : ni membre transparent, ni double
        Image.fromarray(np.clip(a*n[...,None]+r*(1-n[...,None]),0,255).astype('u1')).save(f'dep/{k}.png',compress_level=1)
        Image.fromarray((m*255).astype('u1')).save(f'dep/{k}-m.png'); Image.fromarray(a.astype('u1')).save(f'dep/{k}-a.png',compress_level=1); print(k,flush=True)
