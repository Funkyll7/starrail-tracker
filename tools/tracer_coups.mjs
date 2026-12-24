// tracer_coups.mjs <cache> : multiplicateurs réellement appliqués par le moteur, par capacité ennemie (trace.json, lu par fiches_exactes.mjs).
// Clé « p » = cible principale, « v » = voisin. <cache>/main.json vient de extraire_effets.py --comparer.
import { readFileSync, writeFileSync } from "node:fs"; import { simulerMoitie, moitiesDe } from "../assets/js/domain/sim/modes.js"; import { equipePourSim } from "../assets/js/domain/sim/profils.js";
const D = (f) => JSON.parse(readFileSync(new URL(`../data/modes/${f}.json`, import.meta.url), "utf-8")); const DATA={ennemis:D("ennemis"),capacites:D("capacites"),calage:D("calage"),ia:D("ia"),boss:D("boss"),corruption:D("corruption")};
const compte=JSON.parse(readFileSync(new URL("../data/compte.json", import.meta.url), "utf-8")); const L=JSON.parse(readFileSync(process.argv[2]+"/main.json"));
const T={}; let id0; globalThis.TRACE_COUPS=(e,c,a,m,cib,nb)=>{ const t=(T[c.id]??={}); const k=`${cib.indexOf(a)>0&&c.cible==="diffusion"?"v":"p"}${m==null||!isFinite(m)?"NaN":+m.toFixed(4)}`; t[k]=(t[k]||0)+1; };
const s=D("chaos").find(x=>x.id===1037), p=moitiesDe("chaos",s,s.etages[7],"normal")[0]; const vu=new Set(); let err=0;
for(const [cle,d] of Object.entries(DATA.ennemis).sort((a,b)=>b[1].niveau-a[1].niveau)){ if(vu.has(d.id)||!(d.competences||[]).some(i=>L[i])) continue; vu.add(d.id);
 for (const [eq,g] of [["natasha,bailu,lynx,luocha",1],["natasha,bailu,lynx,luocha",2],["kafka,blackswan,ruanmei,luocha",3]]) { const {team}=equipePourSim(eq.split(","),compte.personnages); const m=JSON.parse(JSON.stringify(p.moitie)); m.vagues=[[cle]]; try{ simulerMoitie(team,"chaos",p.niv,m,DATA,1,g);}catch(x){err++; if(err<4)console.log(cle,x.message);} } }
writeFileSync(process.argv[2]+"/trace.json",JSON.stringify(T)); console.log(vu.size,"ennemis,",Object.keys(T).length,"capacités jouées,",err,"erreurs");
