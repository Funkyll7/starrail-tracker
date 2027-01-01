// Page Pulls : gain de chaque personnage absent du compte. node tools/mesure/pulls.mjs <mode> <saison> (COMPTE=…, ROLLS=20, OUT=fichier json, BASE=fichier gardant les équipes du compte, PART=1/4 : un quart des personnages, à lancer en parallèle, X=avw,perle : ceux-là seulement).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const R=new URL("../../",import.meta.url).href;
const { lireCompte } = await import(R+"tools/mesure/compte.mjs");
const { D } = await import(R+"tools/tierlist/reference.mjs");
const { definirGlobaux } = await import(R+"assets/js/domain/sim/battle.js");
const { moitiesDe, evaluerEquipe, objectifsEtage, scoreEtage } = await import(R+"assets/js/domain/sim/modes.js");
const { globauxDuCompte, aDesStats, niveauSim, kitPour } = await import(R+"assets/js/domain/sim/profils.js");
const { personneDe } = await import(R+"assets/js/domain/groupes.js");
const { explorer } = await import(R+"assets/js/domain/sim/exploration.js");
const { vivier } = await import(R+"assets/js/domain/sim/recherche.js");
const { BancAvenir, equiperAvenir } = await import(R+"assets/js/domain/avenir.js");
const { role } = await import(R+"tools/tierlist/roles.mjs");
const mode=process.argv[2], saison=+process.argv[3], rolls=+(process.env.ROLLS||20);
const c=lireCompte(), P={...c.personnages}; for(const x of (process.env.SANS||"").split(",")) delete P[x]; // SANS=robin : contrôle, un personnage du compte retiré puis reproposé
const beta=D("beta/donnees"), REF=equiperAvenir({...D("reference/persos").persos,...beta["data/reference/persos.json"].persos},Object.values({...D("reference/cones").cones,...beta["data/reference/cones.json"].cones}),{rolls});
const M=(f)=>D("modes/"+f), DATA=Object.fromEntries(["ennemis","capacites","calage","corruption","boss","ia"].map(f=>[f,M(f)]));
const s=M(mode).find(x=>x.id===saison);
const nivs= mode==="arbitrage"? [{...s.niveaux[0],cavaliers:s.niveaux.slice(0,3)}] : [s.etages.find(x=>x.etage===({chaos:12,fiction:4,ombre:4})[mode])];
const niv=nivs[0];
const parties=moitiesDe(mode,s,niv);
const mine=new Set(vivier(P,[],{voies:true}).map(x=>String(P[x].gameId||x)));
const kits=new Set(Object.values(P).map(p=>p.kit||kitPour(p)||p.id));
const PART=(process.env.PART||"1/1").split("/").map(Number);
const X=Object.values(REF).filter(p=>!kits.has(p.id)&&!mine.has(String(p.gameId))&&p.gameId<8000).map(p=>p.id).filter((x,i)=>process.env.X? process.env.X.split(",").includes(x) : i%PART[1]===PART[0]-1);
const ids=vivier(P,[],{voies:true});
const args={mode,saison:s,niv,personnages:{...P},DATA};
for(const x of X) args.personnages[x]=process.env.VRAI&&c.personnages[x]||REF[x]; // VRAI=1 : avec SANS, le personnage revient tel que le joueur l'a, pas en E0
let nbf=0,tms=0;
const jouer=async(t)=>t.map(q=>{ const t0=performance.now(); definirGlobaux(globauxDuCompte(Object.fromEntries([...ids,...q.membres].map(i=>[i,args.personnages[i]])))); const r=evaluerEquipe(args,q); tms+=performance.now()-t0; nbf+=q.n; return r; });
const pry=D("reference/prydwen"), F={}; 
const { amorcesReference, amorcesParCarry, departsDivers } = await import(R+"assets/js/domain/sim/modes.js");
const prior=ids.map(x=>({membres:[x],note:0.4}));
const deps=[...amorcesReference(pry.equipes,ids),...amorcesReference(pry.equipes,ids,prior),...amorcesParCarry([prior],0,ids),...departsDivers(ids)];
const personne=(id)=>personneDe(args.personnages[id]);
const essais=Math.max(900,({chaos:400,fiction:385,ombre:335,arbitrage:500})[mode]*parties.length);
let t0=Date.now();
const garde=process.env.BASE, base=garde&&existsSync(garde)? {vus:JSON.parse(readFileSync(garde))} : await explorer({acquis:M("synergies")[mode],ids,nb:parties.length,mode,essais,fin:Infinity,graine:1,lot:48,personne,departs:parties.map(()=>deps),score:scoreEtage(mode,objectifsEtage(mode,parties),niv.cycles||0),jouer});
console.log(mode,"base",nbf,"combats",Date.now()-t0,"ms",(tms/nbf).toFixed(1),"ms/combat", "persos",ids.length,"absents",X.length);
if(garde&&!existsSync(garde)) writeFileSync(garde,JSON.stringify(base.vus));
const b=new BancAvenir({mode,nb:parties.length,vus:base.vus,jouer,personne});
const att=ids.filter(x=>role({id:x,voie:({}) , ...REF[x]})==="attaquant");
const res={};t0=Date.now(); await b.preparer(att); console.log(mode,"attaquants",b.attaquants.join(" "),b.combats,"combats",Date.now()-t0,"ms");
for(const x of X){ const q=await b.trier(x,{refs:amorcesReference(pry.equipes,[...ids,x],prior).filter(m=>m.includes(x)).slice(0,16)}); res[x]={r:q}; }
console.log(mode,"tri",b.combats,"combats",Date.now()-t0,"ms");
t0=Date.now();const c0=b.combats;
for(const x of X){ await b.approfondir(x); res[x].r2=b.rapide(x); const g=await b.gain(x); res[x].g=g; res[x].aide=await b.aide(x); res[x].part=await b.part(x);}
console.log(mode,"fin",b.combats-c0,"combats",Date.now()-t0,"ms");
writeFileSync(process.env.OUT||`/tmp/pulls-${mode}.json`,JSON.stringify(res));
for(const [x,v] of Object.entries(res).sort((a,b)=>b[1].g.g-a[1].g.g)) console.log(mode,x.padEnd(16),(v.r*100).toFixed(1),(v.r2*100).toFixed(1),(v.g.g*100).toFixed(1),"±"+(v.g.et*100).toFixed(1),v.aide.length+" attaquants :",v.aide.slice(0,6).map(([a,z])=>a+" "+Math.round(z*100)).join(", "));
