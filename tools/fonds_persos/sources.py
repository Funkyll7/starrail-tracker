# télécharge les affiches (sources.json) dans tout/ et prépare les listes d'agrandissement
import json,os,shutil,sys,time,urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
S=json.load(open('sources.json')); K=set(sys.argv[1].split()); P='../w205/assets/img/jeu/image/character_portrait/'
def prend(k):
    f=f'tout/{k}.img' if k!='1101' else 'web/bronya.jpg'
    if k not in S or os.path.exists(f): return
    u=S[k]
    for _ in range(4):
        try: b=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0','Referer':'https://www.miyoushe.com/' if 'miyoushe' in u else 'https://www.hoyolab.com/'}),timeout=30).read(); break
        except Exception as e: err=e; time.sleep(2)
    else: return f'{k} : {err}'
    open(f,'wb').write(b); Image.open(f).convert('RGB').load()
    if k=='8004': i=Image.open(f).convert('RGB'); i.crop((139,0,1561,800)).save(f,'PNG') # 1600 × 800 vers 16:9
E=[e for e in ThreadPoolExecutor(6).map(prend,sorted(K|({'8006'} if '8005' in K else set()))) if e]
if E: sys.exit('MANQUE\n'+'\n'.join(E))
o=open('up-pio.tsv','w')
for k in sorted(K&{'8001','8003','8005'}):
    i=Image.open(P+k+'.webp').convert('RGBA'); b=Image.new('RGB',i.size,(40,40,80)); b.paste(i,(0,0),i); b.save(f'pio/{k}.png')
    if not os.path.exists(f'pio/{k}-hd.png'): o.write(f'pio/{k}.png\tpio/{k}-hd.png\tfidele\t2064\t2064\t95\n')
if K&{'8005','8006'} and not os.path.exists('pio/large.webp'): shutil.copy('tout/8006.img','pio/h1.img'); o.write('pio/h1.img\tpio/large.webp\tfidele\t1920\t1080\t95\n')
o.close(); u=open('up.tsv','w')
for k in sorted(K&set(S)-{'1101','8005','8006'}):
    if Image.open(f'tout/{k}.img').width<1900 and not os.path.exists(f'tout/{k}-hd.webp'): u.write(f'tout/{k}.img\ttout/{k}-hd.webp\tfidele\t1920\t1080\t92\n')
