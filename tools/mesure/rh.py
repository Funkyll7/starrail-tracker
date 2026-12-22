import json,re,sys
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hash import h
def strings(o,acc):
    if isinstance(o,dict):
        for k,v in o.items():
            acc.add(k); strings(v,acc)
    elif isinstance(o,list):
        for x in o: strings(x,acc)
    elif isinstance(o,str): acc.add(o)
def table(path, extra=()):
    d=json.load(open(path))
    acc=set(extra)
    strings(d,acc)
    t={}
    for s in acc:
        if len(s)<200:
            for v in (s,'#'+s, s.replace('MDF_','')) :
                t[h(v)]=s
    return t
if __name__=='__main__':
    t=table(sys.argv[1])
    txt=open(sys.argv[1]).read()
    hs=sorted(set(int(x) for x in re.findall(r'-?\d{6,11}',txt)))
    print(len(hs),'hashes;',sum(1 for x in hs if x in t),'resolved')
    for x in hs:
        if x in t: print(x,t[x])
