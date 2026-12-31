# fonds PC : affiche officielle nette (sans nom, logo, étoiles), personnage centré, posée sur un dégradé lisse de ses propres couleurs
import re
src=open('lot.py').read().split("if __name__=='__main__':")[0]
i=src.index("    gros=pers.resize"); src=src[:i]+"    return net,pers,tr,cx,am\n"
exec(src)
arr=lambda x:np.asarray(x).astype('f4')
def doux(d,n): m=np.clip(d/n,0,1); return m*m*(3-2*m)
CAD={}
RAMPE={} # fondu du bord droit propre à une affiche (sinon 150 px du côté du dessin, 280 px du côté du titre)
# au-delà (en 320 × 180, à gauche ou à droite), même ce qui est détouré est redessiné : titre, silhouette pâle, bloc carré
COTE={'1312':(None,350),'1506':(None,350),'1108':(100,None),'1109':(77,None),'1201':(80,None),'1202':(45,None),'1307':(90,None),'1314':(100,None),'1401':(None,225),'1502':(110,None),'1504':(108,None),'1505':(None,225),'1507':(118,None),'1509':(None,195)}
# affiche montrée sur toute sa hauteur : sinon la tête, une main ou les pieds seraient coupés
PLEIN=set('1512 1513 1003 1004 1013 1015 1103 1104 1111 1112 1202 1203 1204 1205 1209 1210 1212 1214 1220 1224 1225 1302 1303 1304 1306 1307 1310 1313 1314 1315 1317 1401 1507 1508 1510 1006 1207 1208 1213 1312 1506 1107 1109 1222 1223 1301 1502 1503 1504 8009 8010 1102'.split())
DEBUT={'1512':820,'1513':800,'1203':470,'1205':490} # distance au personnage où l'affiche commence, côté titre (600 sinon) : l'arc du cadre reste dehors
TRAME={'1303','1210','1213','1110','1001','1101','1314','1003','1004','1005','1006','1102','1104','1107','1111','1203','1204','1207'} # affiche tramée (petit quadrillage gris) : trame ôtée du fond, jamais du personnage
def lisse(a,p,detail=False):
    # filtre bilatéral : les traits (écart > 25) restent, la trame légère s'efface
    b=a
    for _ in range(2):
        o=np.zeros_like(a); w=np.zeros(a.shape[:2],'f4')
        for dy in range(-6,7,2):
            for dx in range(-6,7,2): c=np.roll(b,(dy,dx),(0,1)); g=np.exp(-(dx*dx+dy*dy)/40-((c-b)**2).sum(2)/1200); o+=c*g[...,None]; w+=g
        b=o/w[...,None]
    if detail: e=nd.gaussian_filter(np.abs(a-nd.gaussian_filter(a,(4,4,0))).mean(2),14); p=np.maximum(p,np.clip((e-7)/5,0,1)) # décor détaillé : gardé tel quel
    return a*p[...,None]+b*(1-p[...,None])
def cadrer(pers,s,y):
    # personnage entier, 25 px de marge en haut et en bas ; s'il est coupé par l'affiche elle-même, on ne change rien
    lb,n=nd.label(np.asarray(pers)>0); t=np.bincount(lb.ravel()); t[0]=0
    if n==0: return s,y
    v=np.where((lb==t.argmax()).any(1))[0]; u,v=v[0],v[-1]
    if v-u<250 or u<=10 or v>=1068: return s,y
    s2=min(s,1030/(v-u)); y=round(540-(540-y)*s2/s)
    if v*s2+y>1055: y=round(1055-v*s2)
    if u*s2+y<25: y=round(25-u*s2)
    return s2,y
def couche(k):
    """image RGB pleine toile, opacité 0..1"""
    if k in D or k in A or k=='1101':
        if k=='1101':
            net=Image.open('web/bronya.jpg').convert('RGB'); W,H=net.size; cx,b=.515,(0,86,W-6,884); am=False; pers=Image.new('L',net.size); tr=Image.new('L',net.size); ImageDraw.Draw(tr).rectangle((752,150,818,185),fill=255); net=lama(net.resize((1920,960)),tr.resize((1920,960))).resize(net.size)
        else: net,pers,tr,cx,am=faire(k); W,H=net.size; b=(40,40,1880,1040) if k in PLEIN else (84,84,1836,996) # le cadre fin tient dans les 40 premiers pixels
        s=CH/(b[3]-b[1]) if not am else 1.16; y=round(-b[1]*s) if not am else round((CH-H*s)/2); s,y=(CH/H,0) if k in PLEIN else cadrer(pers,s,y); large=912/1080 if k in PLEIN else 1; x=round(CW/2-cx*W*s); w,h=round(W*s),round(H*s); CAD[k]=(s,x,y,b)
        def toile(v,f=0): o=Image.new(v.mode,(CW,CH),f); o.paste(v.resize((w,h),Image.LANCZOS),(x,y)); return o
        p=arr(toile(pers.filter(F.MinFilter(3)).filter(F.GaussianBlur(1.2))))/255
        def trou(B): # 0 dans les boîtes, fondu de 70 px autour
            q=np.ones((net.height,net.width),bool)
            for t in B: q[t[1]*6:t[3]*6,t[0]*6:t[2]*6]=False
            return arr(toile(Image.fromarray((doux(nd.distance_transform_edt(q),70)*255).astype('u1')),255))/255
        if k in FORCE: q=trou(FORCE[k]); p*=q # pas d'arête droite au bord d'une zone de texte effacée
        z=Image.new('L',net.size)
        if am:
            X=cx*1920; ImageDraw.Draw(z).ellipse([X+EL[k][0],EL[k][1],X+EL[k][2],EL[k][3]] if k in EL else [X-600,300,X+600,930],fill=255)
            q=np.asarray(net.filter(F.GaussianBlur(4))).astype(int); pp=np.asarray(pers.filter(F.MaxFilter(9)))==0
            f=(q.min(2)>188)&(q.max(2)-q.min(2)<30)&pp; lb,n=nd.label(f); t=np.bincount(lb.ravel()); t[0]=0
            z=Image.fromarray(np.where(nd.binary_dilation((t>9000)[lb],iterations=8),0,np.asarray(z)).astype('u1'))
        else: z.paste(255,b)
        g=np.asarray(toile(z))>127
        if am: m=np.maximum(doux(nd.distance_transform_edt(g),90),p)
        else:
            c=np.where(g.any(0))[0]; X=np.arange(CW); l,r=c[0],c[-1]
            if k!='1101':
                T=[t for t in D[k][1] if t[3]-t[1]>30 or t[2]-t[0]>60]; gauche=sum((t[0]+t[2])/2 for t in T)/max(len(T),1)<160 # côté du titre
                l,r=max(l,CW//2-(DEBUT.get(k,600) if gauche else 800)*large),min(r,CW//2+(800 if gauche else DEBUT.get(k,600))*large) # au-delà, l'affiche ne montre que le titre : redessiné
            rg,rd=(420,420) if k=='1101' else (280,150) if gauche else (150,280); a=np.where(l>0,doux(X-l,rg),1)*np.where(r<CW-1,doux(r-X,RAMPE.get(k,rd)),1)*((X>=l)&(X<=r)); 
            r=np.where(g.any(1))[0]; Y=np.arange(CH); a=a[None]*(np.where(r[0]>0,doux(Y-r[0],45),1)*np.where(r[-1]<CH-1,doux(r[-1]-Y,45),1)*((Y>=r[0])&(Y<=r[-1])))[:,None]; g0,d1=COTE.get(k,(None,None)); e0,e1=x+(b[0] if g0 is None else g0*6)*s,x+(b[2] if d1 is None else d1*6)*s # une silhouette qui touche le bord de l'affiche s'y fond aussi
            p=p*(np.where(e0>5,doux(X-e0,80),1)*np.where(e1<CW-5,doux(e1-X,80),1))[None]; m=np.maximum(a,p) if k not in ('1205','1312') else p # derrière eux, l'affiche n'a que son cadre et un aplat
        if k in ('1201','1202'): m=m*q # nom posé sur le dessin : tout l'endroit est redessiné
        if k in RED: m=np.maximum(m*trou(RED[k]),p)
        lim=arr(toile(Image.new('L',net.size,255).crop((0,0,W,H))))/255
        cadre=Image.new('L',net.size); cadre.paste(255,(75,80,1845,1000)); m=np.maximum(m*((arr(toile(cadre.filter(F.GaussianBlur(3))))/255) if am else 1),p)*lim
        return (lisse(arr(toile(net)),p,k in ('1101','1110','1210','1213','1303')) if k in TRAME else arr(toile(net))),m
    R='../w205/assets/img/jeu/image/character_portrait_hd/'; js=open('../w205/assets/js/ui/cadrages.js').read()
    im=Image.open(R+k+'.webp').convert('RGBA'); w=int(1.14*CH); im=im.resize((w,w*im.height//im.width),Image.LANCZOS)
    q=re.search(r'"?%s"?:\s*\[([^\]]*)\]'%k,js); c=[float(v) for v in q[1].split(',')] if q else [.5,.42]; cx=c[2] if len(c)>2 else c[0]
    o=Image.new('RGBA',(CW,CH)); o.paste(im,(int(CW/2-cx*w),(CH-im.height)//2)); return arr(o)[...,:3],arr(o)[...,3]/255
def teinte(aa,g):
    # couleur dominante de l'affiche ; un jaune assombri devient brun : on prend alors la deuxième couleur si elle compte
    import colorsys
    h=np.asarray(Image.fromarray(aa.astype('u1')).convert('HSV'))[...,0]; H=nd.gaussian_filter1d(np.bincount(h.ravel(),g.ravel(),256),7,mode='wrap')
    i=int(H.argmax())
    if 22<=i<=62:
        J=H.copy(); J[12:75]=0; j=int(J.argmax()); i=j if J[j]>.12*H[i] else i
    return [255*v for v in colorsys.hsv_to_rgb(i/256,.62,.6)]
def decor(k):
    # cercles d'astrolabe et étoiles, traits fins et nets (dessinés en double puis réduits)
    n=2; o=Image.new('L',(CW*n,CH*n)); d=ImageDraw.Draw(o); X,Y=CW*n/2,CH*n/2; g=np.random.default_rng(int(k))
    for R,v,e in ((560,70,2),(575,34,1),(760,60,2),(960,46,2),(976,26,1),(1180,34,2)):
        R*=n; d.ellipse([X-R,Y-R,X+R,Y+R],outline=v,width=e*n//1)
    for R0,R1,N,v in ((575,590,120,44),(976,996,180,34)):
        for t in np.arange(N)*2*np.pi/N: d.line([X+R0*n*np.cos(t),Y+R0*n*np.sin(t),X+R1*n*np.cos(t),Y+R1*n*np.sin(t)],fill=v,width=n)
    def etoile(x,y,q,v): d.polygon([(x+(q if i%2==0 else q*.16)*np.cos(i*np.pi/4),y+(q if i%2==0 else q*.16)*np.sin(i*np.pi/4)) for i in range(8)],fill=v)
    for R in (760,960): 
        for t in g.uniform(0,2*np.pi,5): etoile(X+R*n*np.cos(t),Y+R*n*np.sin(t),g.uniform(9,17)*n,150)
    for _ in range(70): etoile(g.uniform(0,CW*n),g.uniform(0,CH*n),g.uniform(2,6)*n,int(g.uniform(50,130)))
    return np.asarray(o.resize((CW,CH),Image.LANCZOS)).astype('f4')/255
def fond(k):
    a,m=couche(k); s=8; g=m[::s,::s]*np.exp(-((np.linspace(-1,1,CW//s)/.75)**2))[None]; aa=a[::s,::s]; g=g*(.004+((aa.max(2)-aa.min(2))/255)**2); r=np.zeros((CH//s,CW//s,3),'f4'); w0=nd.gaussian_filter(g,(45,60),mode='nearest')+1e-7
    for c in range(3): r[...,c]=nd.gaussian_filter(a[::s,::s,c]*g,(45,60),mode='nearest')/w0
    L=r.mean(2,keepdims=True); r=np.clip(L+(r-L)*1.25,0,255)*.3+np.array(teinte(aa,g))*.7; L=r.mean(2,keepdims=True); r*=np.clip(74/np.maximum(L,1),.3,1.2)
    x=np.linspace(-1,1,CW//s)[None,:]; y=np.linspace(-1,1,CH//s)[:,None]; r*=(.62+.62*np.exp(-(x**2/.32+y**2/1.1)))[...,None]
    r=np.stack([np.asarray(Image.fromarray(r[...,c]).resize((CW,CH),Image.BICUBIC)) for c in range(3)],2)+np.random.default_rng(1).normal(0,.9,(CH,CW,1))
    r+=decor(k)[...,None]*(np.clip(r.mean((0,1))*1.6+85,0,255)-r)
    return Image.fromarray(np.clip(a*m[...,None]+r*(1-m[...,None]),0,255).astype('u1'))
os.makedirs('degrade',exist_ok=True)
for k in sys.argv[1:]: fond(k).save(f'degrade/{k}.webp',quality=86,method=5); print(k,flush=True)
