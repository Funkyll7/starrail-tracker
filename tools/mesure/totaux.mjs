// « DÉGÂTS TOTAUX » par action, à comparer à l'affichage du jeu. node totaux.mjs '<équipe>' <moitié> <bénédiction> <graine> <AV max>
import { lireCompte, R } from "./compte.mjs"; import { readFileSync } from "node:fs";
import { simulerMoitie, moitiesDe } from "../../assets/js/domain/sim/modes.js"; import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const D=(f)=>JSON.parse(readFileSync(R+"data/modes/"+f+".json")); const c=lireCompte();
const DATA={ennemis:D("ennemis"),capacites:D("capacites"),calage:{facteurDegats:1,parMode:{}},corruption:D("corruption"),boss:D("boss"),ia:D("ia")};
const [eq,moitie,buff,g=1,max=160]=process.argv.slice(2);
const s=D("fiction").find(x=>x.id===2028); const p=moitiesDe("fiction",s,s.etages.find(e=>e.etage===4),"stellaire")[Number(moitie)];
const {team}=equipePourSim(JSON.parse(eq),c.personnages);
globalThis.SUIVI=[];globalThis.SOURCES={}; simulerMoitie(team,"fiction",{...p.niv,fever:{buff}},p.moitie,DATA,1,Number(g));
let cur=null; const l=[];
for(const [t,n,k,e,nom,d,b] of globalThis.SUIVI){ if(t>max)break; const q=`${Math.round(t)} ${n} ${k}`; if(!cur||cur.q!==q){cur={q,n:0,d:0,v:[]};l.push(cur);} cur.n++;cur.d+=d;cur.v.push(`${nom.slice(0,5)}${b?"*":""}:${Math.round(d)}`); }
for(const x of l) console.log(x.q.padEnd(26),`×${x.n}`,Math.round(x.d),x.v.slice(0,6).join(" "));
