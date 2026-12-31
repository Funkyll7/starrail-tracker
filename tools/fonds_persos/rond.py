"""Affiches de la 5.0 : la scène tient dans un cercle. On garde l'intérieur du cercle et ce qui en déborde, le reste part d'un ciel et d'un sol aux couleurs de la scène. python3 rond.py ID…"""
src=open('degrade.py').read().split("def teinte")[0]
exec(src)
# rayon gardé, échelle, première ligne montrée, abscisse mise au centre, morceaux qui débordent (1920 × 1080)
R={'1601':(488,1.05,30,960,[]),'1602':(490,1.12,18,960,[[(292,410),(330,440),(400,540),(480,610),(530,660),(575,800),(690,835),(840,850),(960,1000),(930,1010),(640,930),(520,960),(480,1010),(455,1000),(462,925),(410,850),(415,820),(500,832),(440,760),(320,600),(290,500)],[(620,150),(690,0),(765,0),(740,110)]]),
 '8011':(496,1.1,55,945,[]),'8012':(496,1.1,55,945,[])}
ICONES=(90,485,400,605) # icônes, étoiles et trait, à gauche
NOM={'1601':[(1330,365,1560,625)],'1602':[(1345,475,1560,605),(1440,370,1560,520),[(1318,355),(1420,362),(1505,400),(1505,475),(1388,475),(1388,425),(1318,398)]],'8011':[(1318,425,1560,625)],'8012':[(1318,425,1560,625)]} # titre ; Apatris : aussi la mouette de droite, coupée par le cadre
# teintes de départ : hauteur dans l'image, couleur
FIN={'1601':[(0,14,16,52),(330,44,44,116),(560,150,130,205),(610,215,185,225),(640,44,62,140),(1080,16,30,96)],'1602':[(0,52,128,232),(600,140,200,250),(1080,205,232,252)],'8011':[(0,34,20,74),(450,92,58,160),(760,150,112,214),(1080,60,40,112)]}; FIN['8012']=FIN['8011']
# 8011 (garçon) : même scène que 8012 (fille), son dessin est repris tel quel (peint/8012.png copié en peint/8011.png)
os.makedirs('dep',exist_ok=True)
for k in sys.argv[1:]:
    r,s,y0,cx,plus=R[k]; net=Image.open(f'tout/{k}.img').convert('RGB').resize((1920,1080),Image.LANCZOS)
    pers=Image.open(f'tout/{k}-m.png').convert('L').resize((1920,1080),Image.LANCZOS).filter(F.MinFilter(3)).filter(F.GaussianBlur(1.2))
    Y,X=np.mgrid[:1080,:1920]; d=r-np.hypot(X-960,Y-540); m=np.maximum(doux(d,130),arr(pers)/255)
    if plus:
        g=Image.new('L',net.size); [ImageDraw.Draw(g).polygon(q,fill=255) for q in plus]; m=np.maximum(m,arr(g.filter(F.GaussianBlur(2)))/255)
    e=Image.new('L',net.size); [(ImageDraw.Draw(e).polygon if len(b)>4 else ImageDraw.Draw(e).rectangle)(b,fill=255) for b in [ICONES]+NOM[k]]; net=lama(net,e).resize(net.size); e2=Image.new('L',net.size); ImageDraw.Draw(e2).polygon([(1332,476),(1420,430),(1480,560),(1330,560),(1322,505)],fill=255 if k=='1602' else 0); net=lama(net,e2) if k=='1602' else net # effacés, le décor continue dessous
    if k[0]=='8': m=np.where(Y<560,m,np.maximum(doux(d,130),arr(pers)/255*doux(d-25,70)*(Y<985))) # le bas du cadre reste dehors
    m[(X>1330)&(d<0)]=0
    def toile(v): o=Image.new(v.mode,(CW,CH)); o.paste(v.resize((round(1920*s),round(1080*s)),Image.LANCZOS),(round(CW/2-cx*s),round(-y0*s))); return arr(o)
    m=toile(Image.fromarray((m*255).astype('u1')))/255; a=toile(net); L=np.stack([np.interp(np.arange(CH),[q[0] for q in FIN[k]],[q[c] for q in FIN[k]]) for c in (1,2,3)],1)[:,None]
    n=np.clip((m-.08)/.12,0,1)[...,None]; m=doux(m-.2,.35)
    Image.fromarray(np.clip(a*n+L*(1-n),0,255).astype('u1')).save(f'dep/{k}.png',compress_level=1); Image.fromarray((m*255).astype('u1')).save(f'dep/{k}-m.png'); Image.fromarray(a.astype('u1')).save(f'dep/{k}-a.png',compress_level=1); print(k,flush=True)
