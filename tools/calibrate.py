"""Calage du boss (H, K, Hh) sur les runs réelles — grille + écart quadratique.

Lancer depuis tools/ : python3 calibrate.py  (quelques minutes, 2 cœurs).
Les runs de référence sont écrites en dur ci-dessous (C2, C3) ; après une
nouvelle run marquante, l'ajouter ici ET dans data/boss/as-4.7-noeud2.json,
recaler, puis reporter le nouvel ensemble dans le JSON. Vérifier ensuite le
portage JS : node tools/test_sim.mjs (voir PROJET.md).
"""
import itertools, json, sys
from multiprocessing import Pool
from battle import simulate
C2=(['castorice','rmc','tribbie','luocha'],'innervation')
C3=(['castorice','sunday','rmc','luocha'],'force')
def ev(p):
    H,K,Hh=p; P=dict(H=H,K=K,Hh=Hh)
    r2=simulate(*C2,P,n=24); r3=simulate(*C3,P,n=24)
    e=((r2['p1']-761)**2+(r2['med']-1385)**2+(r3['p1']-908)**2+(r3['med']-1632)**2)**.5
    return (round(e),H,K,Hh,round(r2['p1']),round(r2['med']),round(r3['p1']),round(r3['med']))
if __name__=='__main__':
    grid=list(itertools.product([1.5e6,2e6,2.5e6,3e6,3.5e6,4e6,5e6,6e6],[0.75,1.0,1.5,2.0,3.0,4.0],[.02,.05,.08]))
    with Pool(2) as p: res=p.map(ev,grid)
    res.sort()
    for r in res[:10]: print(r)
    json.dump(res[:10],open('calib_best.json','w'))
