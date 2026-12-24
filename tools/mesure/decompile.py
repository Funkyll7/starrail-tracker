#!/usr/bin/env python3
"""Pseudo-code d'un fichier ConfigAbility du jeu : python3 decompile.py fichier.json 'motif de nom' [ConfigCharacter.json] [chaines.txt]"""
import base64, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hash import h
fich, motif = sys.argv[1], sys.argv[2]
d = json.load(open(fich))
noms = {}
def ch(o):
    if isinstance(o, dict):
        for k, v in o.items(): ch(v)
    elif isinstance(o, list): [ch(x) for x in o]
    elif isinstance(o, str) and len(o) < 90: noms[h(o)] = o
ch(d)
if len(sys.argv) > 4:
    for l in open(sys.argv[4], errors='ignore'):
        l = l.strip().strip('"'); noms.setdefault(h(l), l)
src = {}
if len(sys.argv) > 3 and sys.argv[3]:
    c = json.load(open(sys.argv[3]))
    for k, v in ((c.get('DynamicValues') or {}).get('Floats') or {}).items():
        r = v.get('ReadInfo') or {}; i = r.get('Index') or 0
        src[int(k)] = f"{r.get('TriggerKey', r.get('Type'))}[{i.get('Value', 0) if isinstance(i, dict) else i}]" + (f"={v['Value']}" if 'Value' in v else '')
nom = lambda x: noms.get(int(x), str(x)) + (f"<{src[int(x)]}>" if int(x) in src else '')
OP = {2: '+', 3: '-', 4: '*', 5: '/', 6: 'neg'}
def val(o):
    if not isinstance(o, dict): return str(o)
    if 'PostfixExpr' in o:
        p = o['PostfixExpr']; b = base64.b64decode(p.get('OpCodes', '')); D = p.get('DynamicHashes') or []; F = [x.get('Value', x) if isinstance(x, dict) else x for x in p.get('FixedValues') or []]
        st, i = [], 0
        try:
            while i < len(b):
                op = b[i]
                if op == 17 or op == 9: break
                if op == 0: st.append(str(round(F[b[i + 1]], 4))); i += 2; continue
                if op == 1: st.append(nom(D[b[i + 1]])); i += 2; continue
                if op == 6: st.append('-' + st.pop()); i += 1; continue
                y, x = st.pop(), st.pop(); st.append(f"({x} {OP.get(op, 'op%d' % op)} {y})"); i += 1
            return ' '.join(st)
        except Exception: return f"?{list(b)}{[nom(x) for x in D]}{F}"
    if 'FixedValue' in o: return str(o['FixedValue'].get('Value', 0) if isinstance(o['FixedValue'], dict) else o['FixedValue'])
    if 'Value' in o and len(o) <= 2: return val(o['Value'])
    if str(o.get('$type', '')).endswith('TargetAlias'): return '@' + str(o.get('Alias'))
    if 'Hash' in o and len(o) == 1: return nom(o['Hash'])
    if 'Predicate' in o or str(o.get('$type', '')).split('.')[-1].startswith('By'): return pred(o)
    return '{' + ', '.join(f"{k}:{val(v) if isinstance(v, dict) else [val(x) for x in v] if isinstance(v, list) else v}" for k, v in o.items() if k != '$type') + '}'
def pred(p):
    if not p: return 'vrai'
    t = str(p.get('$type', '')).split('.')[-1]; n = 'NON ' if p.get('Inverse') else ''
    if t in ('ByAnd', 'ByAny', 'ByOr'): return n + '(' + (' ET ' if t == 'ByAnd' else ' OU ').join(pred(x) for x in p.get('PredicateList') or []) + ')'
    return n + t[2:] + '(' + ', '.join(f"{k}={val(v) if isinstance(v, dict) else [val(x) for x in v] if isinstance(v, list) else v}" for k, v in p.items() if k not in ('$type', 'Inverse')) + ')'
BRUIT = re.compile(r'Camera|Effect|Anim|Sound|Wait|TimeSlow|Material|LookAt|Position|Visib|Emitter|Perform|Status(Desc)|Toast|Sync|Voice|Dither|Timeline|Mask|Audio|Show|UI|Transform|Bone|Light(?!Team)|Shake|Bubble|Track')
def tl(l, n):
    for o in l or []:
        t = str(o.get('$type', '')).split('.')[-1]; s = '  ' * n
        corps = {k: v for k, v in o.items() if isinstance(v, list) and v and isinstance(v[0], dict) and '$type' in v[0] and (k.endswith('List') or k.endswith('Tasks') or k == 'TaskList') and k != 'PredicateList'}
        if BRUIT.search(t) and not corps: continue
        if t == 'PredicateTaskList':
            print(s + 'SI ' + pred(o.get('Predicate'))); tl(o.get('SuccessTaskList'), n + 1)
            if o.get('FailedTaskList'): print(s + 'SINON'); tl(o['FailedTaskList'], n + 1)
            continue
        print(s + t + ' ' + ', '.join(f"{k}={val(v) if isinstance(v, dict) else [val(x) for x in v] if isinstance(v, list) else v}" for k, v in o.items() if k != '$type' and k not in corps)[:700])
        for k, v in corps.items(): tl(v, n + 1)
def modif(k, v):
    print(f"\n#### MODIF {k} " + ', '.join(f"{a}={val(b) if isinstance(b, dict) else b}" for a, b in v.items() if a in ('LifeTime', 'MaxLayer', 'LayerAddWhenStack', 'BehaviorFlagList', 'Stacking', 'LifeStepMoment', 'Count')))
    for c in v.get('_CallbackList') or []:
        if c.get('CallbackConfig'): print(' QUAND', c.get('Event'), c.get('Priority', '')); tl(c['CallbackConfig'], 2)
    for t in v.get('TaskListTemplate') or []: print(' MODELE', t.get('Name')); tl(t.get('TaskList'), 2)
for a in d.get('AbilityList') or []:
    if re.search(motif, a['Name']):
        print('\n== CAPACITE', a['Name'])
        for k in ('OnAdd', 'OnStart', 'OnAbort'): 
            if a.get(k): print(' ' + k); tl(a[k], 1)
    for k, v in (a.get('Modifiers') or {}).items():
        if re.search(motif, k): modif(k, v)
for k, v in (d.get('GlobalModifiers') or {}).items():
    if re.search(motif, k): modif(k, v)
