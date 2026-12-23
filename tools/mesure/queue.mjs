// Queue haute de la distribution d'un nœud de Fiction 2028 : un record se compare au meilleur de plusieurs essais.
// node tools/mesure/queue.mjs '[équipe]' <moitié 0|1> <bénédiction> <N> <record>
import { lireCompte, R } from "./compte.mjs"; import { readFileSync } from "node:fs";
import { simulerMoitie, moitiesDe } from "../../assets/js/domain/sim/modes.js"; import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const D=(f)=>JSON.parse(readFileSync(R+"data/modes/"+f+".json")); const c=lireCompte();
const DATA={ennemis:D("ennemis"),capacites:D("capacites"),calage:{facteurDegats:1,parMode:{}},corruption:D("corruption"),boss:D("boss"),ia:D("ia")};
const [eq,m,buff,N=1000,rec=0]=process.argv.slice(2);
const s=D("fiction").find(x=>x.id===2028); const p=moitiesDe("fiction",s,s.etages.find(e=>e.etage===4),"stellaire")[Number(m)];
const {team}=equipePourSim(JSON.parse(eq),c.personnages); const v=[];
for(let g=1;g<=N;g++){const r=simulerMoitie(team,"fiction",{...p.niv,fever:{buff}},p.moitie,DATA,1,g); v.push(r.points.med);}
v.sort((a,b)=>a-b); const q=(x)=>v[Math.min(v.length-1,Math.floor(x*v.length))];
console.log({med:q(.5),p90:q(.9),p95:q(.95),p99:q(.99),max:q(1),part:v.filter(x=>x>=rec).length/v.length});
