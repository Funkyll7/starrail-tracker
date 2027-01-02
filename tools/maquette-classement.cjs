const {chromium,devices}=require("playwright"),fs=require("fs"),R="/home/user/starrail-tracker/";
(async()=>{
const S=__dirname+"/",mod=process.argv[2].split(","),vues=(process.argv[3]||"pc,tel").split(",");
if(!fs.existsSync(S+"compte.json")){const {compteExemple}=await import(R+"tools/compte-exemple.mjs");const c=compteExemple();const ids=Object.keys(c.personnages);for(const k of ["jingliu","mydei","gilgamesh","saber","archer","yunli","rappa","bladem","moze","lingsha","argenti","boothill"])delete c.personnages[k];c.joueur.pseudo="funkyll";fs.writeFileSync(S+"compte.json",JSON.stringify(c));}
const note={kafka:[1.29,1,1],phainon:[1.27,2,2,1.34],aion:[1.22,1,2,1.09],luocha:[1.17,1,2,.98],aglaea:[1.16,1,2,1.02],acheron:[1.12,1,2,1.07],castorice:[1.05,1,2,.96],bronya:[1.03,1,2,.99],feixiao:[1.03,1,2,.94],jiaoqiu:[1.03,1,2,.9],mcharmo:[1.03,1,2,1.01],luciole:[1.02,1,1],aventurine:[1.02,1,2,.97],sw999:[.97,2,2,1.12],robin:[.96,1,2,.95],ruanmei:[.94,1,2,.88],hysilens:[.94,1,1],danhengpt:[.93,2,2,.99],blackswan:[.93,1,1],jade:[.93,1,1],
sparkle:[.92,1,2,.8],tribbie:[.91,1,1],sunday:[.9,1,1],cyrene:[.9,2,2,1.04],fuxuan:[.89,1,1],huohuo:[.88,1,1],gallagher:[.87,1,1],topaz:[.86,1,1],welt:[.85,1,1],pela:[.84,1,1],himeko:[.83,1,1],gepard:[.82,1,1],bailu:[.8,1,1],natasha:[.78,1,1],clara:[.77,1,1],tingyun:[.74,1,1]};
const mock=`
const N=${JSON.stringify(note)},moi={pseudo:"funkyll",photo:"1408"},lui={pseudo:"JUBIDARA",photo:"1014"};
const P=NuageSync.prototype;
Object.defineProperty(P,"configure",{get(){this.user||={id:"u",user_metadata:{full_name:"funkyll"}};return true}});
P.demarrer=async function(){return true};P.relire=async()=>false;P.envoyer=async()=>{};P.planifier=()=>{};
P.inscritClassement=async()=>moi;P.apercuClassement=async()=>({oui:true});
P.placesClassement=async()=>Object.fromEntries(Object.entries(N).map(([k,[n,p,t]])=>[k+" e0s0",{place:p,total:t}]));
P.premiersClassement=async()=>({...Object.fromEntries(Object.entries(N).map(([k,[n,p,t,a]])=>[k+" e0s0",p===1?{...moi,note:n,total:t}:{...lui,note:a,total:t}])),"jingliu e0s0":{...lui,note:1.01,total:1},"mydei e0s0":{...lui,note:.97,total:1}});
const st=(x)=>({atk:Math.round(2900*x),spd:Math.round(128+x*9),cr:Math.round(71*x),cd:Math.round(152*x),utiles:Math.round(31*x)});
P.listeClassement=async(k)=>{const a=N[k];if(!a)return[];const l=[{...moi,note:a[0],moi:true}];if(a[3])l.push({...lui,note:a[3]});return l.sort((x,y)=>y.note-x.note).map((x,i)=>({...x,place:i+1,eidolon:0,stats:st(x.note)}))};`;
const b=await chromium.launch();
await Promise.all(vues.flatMap(v=>mod.map(async m=>{
 const pc=v!=="tel";const c=await b.newContext({...(pc?{viewport:{width:1920,height:1000},deviceScaleFactor:+(process.env.DPR||1)}:devices["iPhone 13"]),serviceWorkers:"block"});
 await c.route(/domain\/nuage\.js/,async r=>r.fulfill({contentType:"text/javascript",body:fs.readFileSync(R+"assets/js/domain/nuage.js","utf8")+mock}));
 await c.route(/ui\/note\.js/,async r=>r.fulfill({contentType:"text/javascript",body:fs.readFileSync(R+"assets/js/ui/note.js","utf8").replace("export const noteVisible = ","const NX="+JSON.stringify(Object.fromEntries(Object.entries(note).map(([k,a])=>[k,a[0]])))+";\nexport const noteVisible = (p)=>{const n=NX[kitDe(p)];return n?{cats:{e0s0:{note:n}}}:null;};\nconst vraieNote = ")}));
 const comp=fs.readFileSync(S+"compte.json","utf8"),ver=JSON.parse(fs.readFileSync(R+"version.json")).version;
 await c.addInitScript(([j,ver,pal])=>{for(const [k,x] of Object.entries({"srt.base-vide-1":"1","srt.compte":j,"srt.langue":"fr","srt.version-vue":ver,"srt.palette":pal}))localStorage.setItem(k,x)},[comp,ver,process.env.PAL||""]);
 const p=await c.newPage();p.on("pageerror",e=>console.log(m,v,"ERR",e.message));p.on("console",e=>e.type()==="error"&&!/Failed to load/.test(e.text())&&console.log(m,v,e.text()));
 await p.goto("http://localhost:8765/?onglet=classement&d="+m+(process.env.SOUS?"&sous="+process.env.SOUS:""));
 await p.waitForSelector(".arc",{timeout:25000});await p.waitForTimeout(4000);
 if(process.env.Y)await p.evaluate(y=>{const e=[...document.querySelectorAll("*")].filter(x=>x.scrollHeight>x.clientHeight+50&&/auto|scroll/.test(getComputedStyle(x).overflowY));e[0]&&(e[0].scrollTop=y)},+process.env.Y);
 if(process.env.K){await p.evaluate(k=>document.querySelector(`[data-kv="${k}"]`).click(),process.env.K);await p.waitForTimeout(2500)}await p.waitForTimeout(1500);
 const o=await p.evaluate(()=>{const e=document.getElementById("ec");return [e.scrollWidth,e.clientWidth,e.scrollHeight]});
 await p.screenshot({path:S+`d${m}-${v}${process.env.Y||""}${process.env.K||""}.png`});console.log(m,v,o.join(" "));
})));await b.close();})();
