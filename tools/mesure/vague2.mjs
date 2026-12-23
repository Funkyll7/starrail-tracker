import { lireCompte, R } from "./compte.mjs"; import { readFileSync } from "node:fs";
import { simulerMoitie, moitiesDe, journaliser } from "../../assets/js/domain/sim/modes.js"; import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const D=(f)=>JSON.parse(readFileSync(R+"data/modes/"+f+".json")); const c=lireCompte();
const DATA={ennemis:D("ennemis"),capacites:D("capacites"),calage:{facteurDegats:1,parMode:{}},corruption:D("corruption"),boss:D("boss"),ia:D("ia")};
const s=D("fiction").find(x=>x.id===2028); const p=moitiesDe("fiction",s,s.etages.find(e=>e.etage===4),"stellaire")[0];
const {team}=equipePourSim(["castorice","rmc","tribbie","luocha"],c.personnages);
const niv={...p.niv,fever:{buff:"fan"}}; const N=Number(process.env.N||40); let T=[];
for(let g=1;g<=N;g++){ const j=[]; journaliser(j); globalThis.SUIVI=[]; globalThis.SOURCES={}; const r=simulerMoitie(team,"fiction",niv,p.moitie,DATA,1,g); 
 let t1=null,k=0,dr=0,sf=[],h=0; for(const l of j[0]){ const t=parseFloat(l); if(/Agrégat fictif vaincu/.test(l)) t1=t; else if(t1!==null){ if(/ vaincu/.test(l)) k++; if(/Castorice ultime/.test(l)) dr++; } }
 const dir=globalThis.SUIVI.filter(x=>/Envoy/.test(x[4])).reduce((a,x)=>a+x[5],0);
 T.push([t1,k,dr,dir/14444500*100,r.points.med]); }
journaliser(null); const m=(i)=>(T.reduce((a,x)=>a+x[i],0)/T.length).toFixed(1);
console.log("fin vague 1",m(0),"tués v2",m(1),"dragons v2",m(2),"direct % boss",m(3),"points",m(4)); console.log(T.slice(0,10).map(x=>x.map(y=>Math.round(y)).join("/")).join("  "));
