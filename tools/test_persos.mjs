/**
 * test_persos.mjs — règles des personnages relues dans les fichiers du jeu, jouées sur une vraie rencontre
 * (dernière saison de la Mémoire du chaos, stats par défaut des kits).
 */
import { readFileSync } from "node:fs";
import { Battle, ajoutArcanes, echoFrappe, explosionFrappe, effetSurAllie, gainPanache, puissanceIA, remplirJauges, runRencontre, KITS_SIMULES as KITS, swTirage, tirePorteur, tourEnnemi } from "../assets/js/domain/sim/battle.js";
import { moitiesDe, simulerMoitie, vaguesDe } from "../assets/js/domain/sim/modes.js";
import { nv } from "../assets/js/domain/sim/eidolons.js";
import { effetsConfig } from "../assets/js/domain/sim/sets.js";
const R = new URL("..", import.meta.url).pathname;
const D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const ENNEMIS = D("ennemis"), CAP = D("capacites"), IA = D("ia"), CALAGE = D("calage");
let ko = 0;
const verif = (ok, msg) => { console.log(`${ok ? "ok " : "KO "} ${msg}`); if (!ok) ko += 1; };
const pres = (a, b, e = 1e-6) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

const S = D("chaos").slice(-1)[0], N = S.etages.filter((e) => e.etage !== 99).slice(-1)[0];
const vagues = moitiesDe("chaos", S, N, "normal").map((p) => vaguesDe(p.moitie, ENNEMIS)[0]);
/** Un combat prêt à jouer, sans qu'aucun tour ne soit passé. `eq` : { kit: stats }. */
function combat(eq, vague = 0) {
  const team = Object.entries(eq).map(([kit, st]) => ({ kit, st }));
  return new Battle(team, null, { rencontre: { mode: "chaos", vagues: [vagues[vague]], cycles: 30, capacites: CAP, ennemis: ENNEMIS, ia: IA, facteur: (CALAGE.parMode || {}).chaos || 1, buffTexte: "", particularites: [], boss: null }, ptsTechnique: 0 }, 1);
}
/** Énergie pleine puis ultime. */
const ult = (s, k) => { const a = s.get(k); a.energy = a.ecost; KITS[k].ult(s, a); return a; };
const E6 = { eidolon: 6 };

/** Critiques impossibles : comparaisons de DGT exactes. */
const sansCrit = (s) => { for (const a of s.allies) a.cr = -10; return s; };
/** PV perdus par l'ennemi e pendant f. */
const perte = (e, f) => { const h = e.hp; f(); return h - e.hp; };

{ // Équipe d'Allégresse, relue le 2026-12-27 sur la vidéo de l'Ombre 30224 (nœud stellaire 1)
  const eq = (sw = {}, ao = {}, yg = {}, fx = {}) => combat({ sw999: sw, aion: ao, fuxuan: fx, yaoguang: yg });
  const paquet = (s) => { for (const e of s.enc.champ) { e.hp = e.max = 1e12; e.tough = e.toughMax = 1e6; } return sansCrit(s); };
  // Un coup à la formule des comidégâts est du type « comidégâts », même dans une ATQ normale
  const coup = (br, o) => { const s = paquet(eq()), a = s.get("sw999"), e = s.enc.champ[0]; s.g.braises = br; return perte(e, () => s.hit(a, 1000, "imag", [[e, 1, 0]], { kind: "basic", ...o })); };
  const el = { elation: 30, allegresse: 1 };
  verif(typeof coup(null, el) === "number" && coup(null, el) > 0, "Comidégâts : coup posé pendant une ATQ normale");
  // Illustre magical girl : +1 % de DÉF ignorée par tranche de 5 Panaches gagnés, 10 au plus
  const mg = (n) => { const s = paquet(eq({ effets: [{ t: "magical", v: 0.01 }] })), a = s.get("sw999"), e = s.enc.champ[0]; s.panacheGagne = n; return perte(e, () => s.hit(a, 1000, "imag", [[e, 1, 0]], { kind: "elation", ...el })); };
  verif(mg(4) === mg(0) && mg(5) > mg(0) && mg(50) > mg(45) && mg(80) === mg(50), "Illustre magical girl : une tranche tous les 5 Panaches, dix au plus");
  // Au premier écho d'Aha : l'aura naît à la première compétence sur un autre allié ; la compétence vise le porteur de dégâts
  const s = paquet(eq({}, { effets: [{ t: "auraEcho", v: 0.16 }] })), aha = s.get("aion"), sw = s.get("sw999"), av = sw.defIgn || 0;
  s.sp = 5; s.acteur = aha; KITS.aion.turn(s, aha);
  verif(pres((sw.defIgn || 0) - av, 0.16) && s.g.emanateur === "sw999", `Aiôn ★ Aha : compétence sur Louve d'argent, aura d'équipe posée alors (${((sw.defIgn || 0) - av).toFixed(2)})`);
  const x = sw.defIgn; s.sp = 5; KITS.aion.turn(s, aha);
  { // Oracle, Actrice : Allégresse donnée au bon moment ; Matrice de Fu Xuan relancée quand il lui reste un tour
    const z = paquet(eq({}, {}, { effets: [{ t: "actriceEla", v: 0.16 }, { t: "actriceCd", v: 0.12 }] })), y = z.get("yaoguang"), l = z.get("sw999");
    z.cibler(y, z.allies); const tous = l.buffs.actriceEla > 0; z.cibler(y, [l]);
    verif(!tous && l.buffs.actriceEla === 3 && z.g.actriceEla === 0.16, "Actrice des songes étoilés : un seul allié visé, 3 tours");
    const f = z.get("fuxuan"); z.sp = 5; z.g.matrice = 0; const suite = [];
    for (let i = 0; i < 4; i++) { const pc = z.sp; KITS.fuxuan.turn(z, f); suite.push(z.sp < pc ? "C" : "N"); z.sp = 4; }
    verif(suite.join("") === "CNNC", `Fu Xuan en auto : compétence relancée pendant le dernier tour de la Matrice (${suite.join("")})`);
  }
  verif(pres(sw.defIgn, x), "Aiôn ★ Aha : l'aura du cône ne se cumule pas");
}
{ // Ruan Mei, Robin, Tribbie (relus le 2026-12-31) : durées comptées au DÉBUT de leur tour (texte du jeu, ModifierPhase1End) ; en auto, compétence relancée seulement sans son effet (Mul10_Common_CheckCasterBuff)
  for (const [k, cle, ulti] of [["ruanmei", "rm", "rmult"], ["robin", "robin", null], ["tribbie", "numi", "zone"]]) {
    const s = combat({ [k]: {}, acheron: {} }), a = s.get(k), suite = [];
    for (let i = 0; i < 7; i++) { s.sp = 4; a.energy = 0; const n = s.sp; KITS[k].turn(s, a); suite.push(s.sp < n ? "C" : "N"); }
    verif(suite.join("") === "CNNCNNC", `${k} en auto : compétence tous les 3 tours (${suite.join("")})`);
    if (!ulti) continue;
    const z = combat({ [k]: {}, acheron: {} }), b = z.get(k);
    b.energy = b.ecost; z.sp = 0; KITS[k].turn(z, b); const t0 = z.g[ulti]; b.energy = 0; KITS[k].turn(z, b);
    verif(t0 === 2 && z.g[ulti] === 1, `${k} : une zone lancée à son tour garde ses 2 tours (${t0}, puis ${z.g[ulti]})`);
  }
}
{ // Micha
  const s = combat({ micha: E6, ruanmei: {} }), a = s.get("micha");
  const e = a.energy;
  s.acteur = s.get("ruanmei"); s.depensePC();
  verif(pres(a.energy - e, 2.2 * (1 + (a.err || 0))) && a.frappes === 4, `Micha E5 : +2,2 d'énergie et +1 frappe par PC dépensé par l'équipe (${(a.energy - e).toFixed(2)}, ${a.frappes})`);
  const s2 = combat({ micha: {} }), m = s2.get("micha"), [x, y] = s2.enc.champ;
  m.cr = 10; x.gel = 1; y.gel = 0;
  for (const z of [x, y]) { z.hp = z.max = 1e9; z.tough = 1e6; }
  const d = [x, y].map((z) => perte(z, () => s2.hit(m, 1000, "phys", [[z, 1, 0]], { kind: "basic" })));
  const r = d[0] / d[1];
  verif(r > 1.02, `Micha A6 : DGT CRIT +30 % contre le seul ennemi gelé, ATQ normale comprise (× ${r.toFixed(3)})`);
}
{ // ReduceActionDelay (GlobalTaskListTemplate) : une avance reçue pendant son propre tour est gardée
  const joue = (kit, avant, st = {}) => { const s = combat({ [kit]: st, ruanmei: {} }), a = s.get(kit); a.av = 0; s.sp = 5; a.energy = 0; avant(s, a); s.tourAllie(a); return [a.av * a.spd / 10000, s, a]; };
  const [jl, , a] = joue("jingliu", (s, x) => { x.syz = 1; });
  verif(a.migration && jl === 0, `Jingliu : entrée en Migration pendant son tour, elle rejoue aussitôt (${jl.toFixed(2)} tour d'attente)`);
  const [su] = joue("sushang", (s) => { for (const e of s.enc.champ) { e.hp = e.max = 1e9; e.broken = true; } });
  verif(pres(su, 0.85, 1e-3), `Sushang A6 : prochaine action avancée de 15 % (${su.toFixed(3)})`);
}
{ // Tour supplémentaire (TurnInsertAction) : ultime de Rappa, l'attente en cours ne bouge pas
  const s = combat({ rappa: {}, ruanmei: {} }), a = s.get("rappa");
  for (const e of s.enc.champ) { e.hp = e.max = 1e9; e.tough = 1e6; }
  a.energy = a.ecost; a.av = 50; const n = s.nSup || 0;
  s.ultsPrets();
  verif((s.nSup || 0) === n + 1 && a.av === 50 && !(a.supDu > 0), `Rappa : l'ultime donne un tour en plus sans toucher au tour prévu (av ${a.av})`);
}
{ // Robin • Summeretto : entrain par soin rendu à chaque tour d'unité, en rencontre aussi
  const s = combat({ robinest: {}, luocha: {} }), a = s.get("robinest"), l = s.get("luocha");
  const gain = () => { const e = a.entrain; a.hp = 1; s.heal(a, 500, l); return a.entrain - e; };
  s.g.reSoinTour = null; const x = gain(), y = gain();
  verif(x === 1 && y === 0, `Robin • Summeretto : un seul gain d'entrain par allié et par tour (${x}, ${y})`);
  const s2 = combat({ robinest: {}, luocha: {}, ruanmei: {}, tribbie: {} }), v = [], g = {};
  Object.defineProperty(s2.g, "reSoinTour", { get: () => g.v, set: (z) => { g.v = z; if (z === false) v.push(1); } });
  s2.run(200);
  verif(v.length > 5, `Robin • Summeretto : compteurs rendus à chaque tour (${v.length} fois en 200 AV)`);
}
{ // Robin • Summeretto en auto : jamais un allié sans énergie ordinaire (Castorice, Achéron) tant qu'il en reste un autre ; sinon l'attaquant principal
  const elus = (eq) => { const s = combat(eq), a = s.get("robinest"), t = new Set(); for (let i = 0; i < 20; i++) { for (const x of s.allies) { x.av = 50; x.inviteT = 0; } a.energy = a.ecost; KITS.robinest.ult(s, a); t.add(s.allies.find((x) => x.av === 0)?.name); } return [...t].join(); };
  const x = elus({ robinest: {}, castorice: {}, acheron: {}, cerydra: {} }), y = elus({ robinest: {}, castorice: {}, hyacine: {}, nocterna: {} });
  verif(x === "cerydra" && y === "nocterna", `Robin • Summeretto : allié de l'ultime en auto (${x} ; ${y})`);
}
{ // Alliés choisis en auto, d'après la ComplexSkillAI de chaque soutien
  const s = combat({ tingyun: {}, acheron: {}, gallagher: {} }), t = s.get("tingyun"), vus = new Set();
  for (let i = 0; i < 20; i++) { for (const x of s.allies) x.buffs.tingUlt = 0; t.energy = t.ecost; KITS.tingyun.ult(s, t); vus.add(s.allies.find((x) => x.buffs.tingUlt > 0)?.name); }
  verif([...vus].join() === "gallagher", `Tingyun : ultime jamais à Achéron s'il y a un autre allié (${[...vus]})`);
  const f = combat({ fugue: {}, rappa: {}, dahlia: {}, ruanmei: {} }), a = f.get("fugue");
  f.get("rappa").brk = 1.5; f.get("dahlia").brk = 3.5; f.get("ruanmei").brk = 5;
  f.sp = 5; f.acteur = a; KITS.fugue.turn(f, a);
  verif(f.g.priere === "dahlia", `Pérégrine : Prière au plus grand effet de Rupture parmi les attaquants (${f.g.priere})`);
}
{ // « Supplice du prêtre » 4 pièces : tout porteur dont la compétence vise un seul allié (MRelic_121_Main)
  const joue = (st) => { const s = combat({ bronya: st, castorice: {} }), a = s.get("bronya"), t = s.get("castorice"); s.sp = 5; a.energy = 0; s.acteur = s.tourDe = a; KITS.bronya.turn(s, a); KITS.bronya.turn(s, a); KITS.bronya.turn(s, a); s.tourDe = null; return t.sacs ? t.sacs.get(a) : null; };
  const m = joue({ sacerdos: true });
  verif(m && m.n === 2 && m.fin === 2, `Bronya, Supplice du prêtre : 2 cumuls au plus sur sa cible, 2 tours (${m && m.n}, ${m && m.fin})`);
  verif(joue({}) === null, "Bronya sans l'ensemble : aucun cumul");
}
{ // Aglaé
  const s = combat({ aglaea: E6, ruanmei: {} }), a = s.get("aglaea");
  a.energy = 0; s.sp = 5; s.acteur = s.tourDe = a;
  KITS.aglaea.turn(s, a);
  verif(s.costu && s.costu.alive && s.costu.aggro === 125 && a.avanceBasique === 1, "Aglaé : la compétence invoque la Costumière (aggro 125) et la fait rejouer aussitôt");
  const e = s.enc.slot("boss"), v = s.costu.vitN;
  a.energy = 0;
  s.hit(a, a.atk, "light", [["boss", 1, 10]], { kind: "basic" });
  verif(s.g.couture === e && a.energy >= 20, "Aglaé : la marque posée par l'attaque compte dès cette attaque (E1 : +20 énergie)");
  verif(s.costu.vitN === v + 1, "Aglaé E4 : son attaque donne un cumul de VIT à la Costumière");
  const c = s.costu.vitN;
  KITS.costumiere.turn(s, s.costu);
  verif(s.costu.vitN === c + 1, "Costumière : +1 cumul de VIT après avoir frappé la cible marquée");
  a.e2Act = 3; ult(s, "ruanmei");
  verif(a.e2Act === 0, "Aglaé E2 : l'ultime d'un allié retire les cumuls");
}
{ // Moze
  const s = sansCrit(combat({ moze: E6, ruanmei: {} })), a = s.get("moze"), [x, y] = s.enc.champ;
  s.sp = 5; s.acteur = a; s.enc.cible = x; for (const z of [x, y]) z.hp = z.max = 1e9;
  KITS.moze.turn(s, a);
  verif(s.g.proieE === x && a.charge === 9, "Moze : la compétence désigne une Proie précise et laisse 9 charges");
  const rm = s.get("ruanmei"); s.acteur = rm;
  s.hit(rm, 100, "ice", [[y, 1, 0]], { kind: "basic" });
  verif(a.charge === 9, "Moze : une attaque alliée sur un autre ennemi ne consomme rien");
  s.hit(rm, 100, "ice", [[x, 1, 0]], { kind: "basic" });
  verif(a.charge === 8, "Moze : une attaque alliée sur la Proie retire 1 charge");
  a.dmg = 0;
  s.enc.degats(x, 2e9);
  verif(!(s.g.proie > 0) && a.charge === 0 && Number.isFinite(a.av), "Moze : la Proie vaincue met fin au Retrait");
}
{ // Pionnier·ère (Destruction)
  const s = combat({ mcdestru: E6, ruanmei: {} }), a = s.get("mcdestru"), x = s.enc.champ.find((e) => e.faibles.has("phys"));
  s.enc.cible = x; for (const e of s.enc.champ) { e.hp = 1; e.max = 1e6; } s.acteur = a; /* cibles à égalité : le jeu en prend une au hasard */ a.ruptN = 0; a.hp = 1;
  ult(s, "mcdestru");
  verif(a.energy >= 15 && a.ruptN >= 1 && a.hp > 1, `Pionnier (Destruction) E1, E2, E6 : élimination par l'ultime (énergie ${a.energy.toFixed(0)}, cumuls ${a.ruptN}, PV ${a.hp.toFixed(0)})`);
}
{ // Pionnier·ère (Préservation)
  const s = combat({ mcpreserv: {}, ruanmei: {} }), a = s.get("mcpreserv"), x = s.get("ruanmei");
  s.acteur = a; for (const u of s.allies) u.shield = 0;
  ult(s, "mcpreserv"); const v = x.shield;
  ult(s, "mcpreserv");
  verif(v > 0 && pres(x.shield, v) && x.buffs.mcpBouclier === 2, "Pionnier (Préservation) : bouclier remplacé, jamais cumulé, 2 tours du porteur");
}
{ // Mem
  const s = combat({ rmc: {}, ruanmei: {} }), p = s.get("rmc"), x = s.get("ruanmei");
  s.sp = 5; s.acteur = p; p.energy = 0; KITS.rmc.turn(s, p);
  x.energy = 0; s.g.memc = 0; s.g.memPret = false;
  x.energy += 30;
  const c = s.g.memc;
  x.energy = x.ecost; const d = s.g.memc; x.energy += 50;
  verif(pres(c, 0.03) && pres(s.g.memc, d), `Mem : 1 % de charge pour 10 d'énergie, gains fixes compris, sans le surplus (${c.toFixed(3)})`);
}
{ // Luciole
  const s = combat({ luciole: {}, ruanmei: {} }), a = s.get("luciole");
  const b = a.brk, a0 = a.a6Brk;
  a.atk = 2805; s.hit(a, 1000, "fire", [["boss", 1, 0]], { kind: "basic" });
  verif(a.a6Brk >= 0.8 && pres(a.brk - b, a.a6Brk - a0), `Luciole A6 : effet de Rupture relu avec l'ATQ du moment (${a.a6Brk.toFixed(3)})`);
}
{ // La Grande Herta
  const s = combat({ theherta: {}, ruanmei: {} });
  verif(s.enc.champ.every((e) => e.interp > 0), "La Grande Herta : Interprétation suivie ennemi par ennemi dès l'entrée");
}
{ // Feixiao
  const s = combat({ feixiao: {}, ruanmei: {} }), a = s.get("feixiao"), v = a.stacks;
  s.debutTour(a);
  verif(pres(a.stacks - v, 0.5), "Feixiao A2 : +0,5 point au début du tour sans ATQ de suivi, le premier compris");
}
{ // Dan Heng • Permansor Terrae
  const s = combat({ danhengpt: {}, ruanmei: {} });
  s.acteur = s.get("danhengpt"); ult(s, "danhengpt");
  verif(s.get("ruanmei").buffs.dhBouclier === 3, "Dan Heng • PT : boucliers de 3 tours du porteur");
}
{ // ShowStanceList [10, …] : 10 / 3 de robustesse par rebond (Visé juste d'Aventurine)
  const vus = [], hit = Battle.prototype.hit;
  Battle.prototype.hit = function (u, m, el, cibles, o) { if (o && o.kind === "fua" && u.name === "aventurine") vus.push(cibles[0][2]); return hit.apply(this, arguments); };
  const p = moitiesDe("chaos", S, N, "normal")[0];
  simulerMoitie([{ kit: "aventurine", st: {} }, { kit: "ruanmei", st: {} }], "chaos", p.niv, p.moitie, { ennemis: ENNEMIS, capacites: CAP, calage: CALAGE, corruption: D("corruption"), boss: D("boss"), ia: IA }, 1, 1);
  Battle.prototype.hit = hit;
  verif(vus.length > 0 && vus.every((x) => pres(x, 10 / 3)), `Aventurine : 3,33 de robustesse par rebond (${vus.length} rebonds)`);
}
{ // SPBase : la compétence de Qingque (120102) ne donne pas d'énergie, celle de Robin • Estivaria (151202) en donne 30
  const gains = {}, gain = Battle.prototype.gain;
  Battle.prototype.gain = function (a, x) { (gains[a.name] ||= new Set()).add(x); return gain.apply(this, arguments); };
  const p = moitiesDe("chaos", S, N, "normal")[0];
  for (const k of ["qingque", "robinest"]) simulerMoitie([{ kit: k, st: {} }, { kit: "aventurine", st: {} }], "chaos", p.niv, p.moitie, { ennemis: ENNEMIS, capacites: CAP, calage: CALAGE, corruption: D("corruption"), boss: D("boss"), ia: IA }, 1, 1);
  Battle.prototype.gain = gain;
  verif(gains.qingque && gains.qingque.has(20) && !gains.qingque.has(30), "Qingque : pas d'énergie en piochant");
  verif(gains.robinest && gains.robinest.has(30), "Robin • Estivaria : 30 d'énergie avec la compétence");
}
{ // Dimanche E1 : 40 % de DÉF ignorée pour les DGT d'invocation (étiquette du jeu), 16 % pour les autres
  const dgt = (e1, kind) => {
    const s = sansCrit(combat({ jingyuan: {}, sunday: { eidolon: 1 } })), a = s.get("jingyuan"), e = s.enc.champ[0];
    s.g.sun_t = "jingyuan"; s.g.sunIgn = e1 ? 2 : 0;
    e.hp = e.max = 1e12; e.tough = 1e6;
    return perte(e, () => s.hit(a, 1000, "light", [[e, 1, 0]], { kind }));
  };
  const fua = dgt(true, "fua") / dgt(false, "fua"), comp = dgt(true, "skill") / dgt(false, "skill");
  verif(comp > 1.05 && fua > comp * 1.1, `Dimanche E1 : Seigneur-foudre ×${fua.toFixed(3)}, compétence ×${comp.toFixed(3)}`);
}
{ // Cônes à condition (Config/ConfigAbility/Equip) : effets passés comme le fait profils.js, condition suivie en combat
  const cone = (kit, effets, autres = { ruanmei: {} }) => {
    const s = sansCrit(combat({ [kit]: { effets }, ...autres })), a = s.get(kit);
    for (const e of s.enc.champ) { e.hp = e.max = 1e12; e.tough = 1e6; }
    return { s, a, e: s.enc.champ[0], f: s.enc.champ[1] };
  };
  const coup = (c, kind, e = c.e) => { c.s.nActions = (c.s.nActions || 0) + 1; return perte(e, () => c.s.hit(c.a, 1000, c.a.elem, [[e, 1, 0]], { kind })); };
  const fin = (c) => { const l = c.s.enc.differe || []; c.s.enc.differe = []; for (const g of l) g(); };
  { // 23004
    const c = cone("welt", [{ t: "dmg", v: 0.24, si: "malus" }, { t: "atkComp", v: 0.24, ehr: 0.18 }]);
    const sans = coup(c, "basic"); c.e.malus = { lent: 2 }; const avec = coup(c, "basic"), comp = coup(c, "skill");
    verif(avec > sans * 1.05 && comp > avec * 1.05, `23004 : malus de la cible ×${(avec / sans).toFixed(3)}, ATQ de la compétence ×${(comp / avec).toFixed(3)}`);
  }
  { // 21001 : par malus, 3 au plus
    const c = cone("kafka", [{ t: "dmg", v: 0.12, si: "parMalus3" }]), r = [];
    for (const m of [{}, { lent: 2 }, { lent: 2, pela: 2 }]) { c.e.malus = { ...m }; if (m.pela) c.e.malus = { lent: 2, bugAtk: 2 }; r.push(coup(c, "basic")); }
    verif(r[1] > r[0] * 1.02 && r[2] > r[1] * 1.02, `21001 : ${r.map((x) => (x / r[0]).toFixed(3)).join(" / ")}`);
  }
  { // 21010 : même cible, remis à zéro au changement
    const c = cone("seele", [{ t: "memeCible", v: 0.08 }]);
    const r = [1, 2, 3, 4, 5, 6, 7].map(() => coup(c, "basic")), autre = coup(c, "basic", c.f), retour = coup(c, "basic");
    verif(r[1] > r[0] && r[5] > r[4] && pres(r[6], r[5]) && pres(retour, r[0]) && autre > 0, `21010 : 5 cumuls ×${(r[5] / r[0]).toFixed(3)}, perdus en changeant de cible`);
  }
  { // 23029 : Sans défense puis Cerné
    const c = cone("jiaoqiu", [{ t: "sansDefense", v: 0.1 }, { t: "cerne", v: 0.14 }]); c.a.ehr = 9;
    c.s.rand = () => 0;
    const r0 = coup(c, "basic"); fin(c);
    const m1 = { ...(c.e.malus || {}) }; const r1 = coup(c, "basic");
    c.e.malus.jq = 2; fin(c); const m2 = { ...c.e.malus };
    verif(m1.lcSansDef > 0 && !m1.lcCerne && r1 > r0 * 1.05 && m2.lcCerne > 0 && !m2.lcSansDef, `23029 : Sans défense ×${(r1 / r0).toFixed(3)}, puis Cerné avec un DoT du porteur`);
  }
  { // 21053 : seul un allié sous bouclier en profite
    const c = cone("danhengpt", [{ t: "dmg", v: 0.12, equipe: true, si: "attaquantBouclier" }], { seele: {} });
    c.a = c.s.get("seele"); c.a.shield = 0; const r0 = coup(c, "basic"); c.a.shield = 500; const r1 = coup(c, "basic");
    verif(r1 > r0 * 1.05, `21053 : allié sous bouclier ×${(r1 / r0).toFixed(3)}`);
  }
  { // 24000, 24004, 23046, 22002, 23000, 23036, 23002
    let c = cone("seele", [{ t: "atkParAttaque", v: 0.08, max: 4 }, { t: "dmgApresRupture", v: 0.12 }]);
    const r = [1, 2, 3, 4, 5].map(() => coup(c, "basic")); c.s.surRupture(c.a, c.e); const rr = coup(c, "basic");
    verif(r[3] > r[0] && pres(r[4], r[3]) && rr > r[4] * 1.05, `24000 : 4 cumuls ×${(r[3] / r[0]).toFixed(3)}, après Rupture ×${(rr / r[4]).toFixed(3)}`);
    c = cone("seele", [{ t: "atkParCible", v: 0.04 }]); const t0 = coup(c, "basic"); fin(c); const t1 = coup(c, "basic");
    verif(t1 > t0, `24004 : ATQ par cible de l'attaque précédente ×${(t1 / t0).toFixed(3)}`);
    c = cone("seele", [{ t: "dmgRuptureCamp", v: 0.3 }]); const n0 = coup(c, "basic"); c.s.surRupture(c.s.get("ruanmei"), c.e); const n1 = coup(c, "basic");
    verif(n1 > n0 * 1.1, `23000 : Rupture par un allié ×${(n1 / n0).toFixed(3)}`);
    c = cone("seele", [{ t: "tapisserie", v: 0.09, basique: 0.09 }]); c.a.cr = 10; for (let i = 0; i < 7; i++) { coup(c, "skill"); fin(c); }
    verif(c.a.lcTapis.n === 6 && coup(c, "basic") > coup(c, "skill"), "23036 : 6 cumuls, bonus d'ATQ normale à 6");
    c = cone("seele", [{ t: "irreprochable", v: 0.24, soinAtk: 0.08 }]); c.a.hp = 100; const i0 = coup(c, "basic");
    c.a.buffs.lcIrrep = 1; const i1 = coup(c, "basic");
    verif(i1 > i0 * 1.1, `23002 : ×${(i1 / i0).toFixed(3)} tant que l'effet dure`);
  }
  { // Cônes à déclencheur (etats-cones.js) : posés au bon moment, cumulés, puis retirés
    const E = (id) => [{ t: "etats", id, v: 1, sup: 1 }];
    const attaque = (c, kind, e = c.e) => { const d = coup(c, kind, e); fin(c); return d; };
    const tour = (c) => { c.a.lastSkill = c.a.lastBasic = false; c.s.finTour(c.a); };
    let c = cone("seele", E("21005")); const a0 = c.a.atk, r = [1, 2, 3, 4, 5].map(() => (attaque(c, "basic"), (c.a.atk - a0) / c.a.batk));
    verif(pres(r[0], 0.12) && pres(r[2], 0.36) && pres(r[4], 0.36), `21005 : ATQ +12 % après chaque attaque, 3 fois au plus (${r[4].toFixed(2)})`);
    c = cone("seele", E("23015")); const b0 = attaque(cone("seele", []), "basic"), b1 = attaque(c, "basic");
    verif(b1 > b0 * 1.02, `23015 : la première ATQ normale en profite déjà ×${(b1 / b0).toFixed(3)}`);
    c = cone("seele", E("23010")); const f0 = attaque(c, "fua"); attaque(c, "skill"); const f1 = attaque(c, "fua"), f2 = attaque(c, "fua");
    verif(f1 > f0 * 1.2 && pres(f2, f0), `23010 : ATQ de suivi ×${(f1 / f0).toFixed(3)} après une compétence, une seule fois`);
    c = cone("seele", E("23030")); const g0 = attaque(c, "fua"); attaque(c, "ult"); const g1 = attaque(c, "fua"); tour(c); tour(c); const g2 = attaque(c, "fua");
    verif(g1 > g0 * 1.15 && pres(g2, g0), `23030 : ×${(g1 / g0).toFixed(3)} après l'ultime, perdu au bout de 2 tours`);
    c = cone("welt", E("21061")); c.s.rand = () => 0; const m0 = attaque(c, "basic"), m1 = attaque(c, "basic"), m2 = attaque(c, "basic", c.f);
    verif(m1 > m0 * 1.05 && pres(m2, m0), `21061 : cible touchée ×${(m1 / m0).toFixed(3)}, les autres non`);
    c = cone("welt", E("23007")); c.s.rand = () => 0; attaque(c, "basic"); const p1 = attaque(c, "basic");
    verif(Object.keys(c.e.etatsC || {}).length === 1 && p1 > 0, "23007 : Code éther posé une fois");
    c = cone("seele", E("23014")); const h0 = attaque(c, "basic"); for (let i = 0; i < 4; i++) c.s.lose(c.s.get("ruanmei"), 10, true); const h1 = attaque(c, "basic"), h2 = attaque(c, "basic");
    verif(h1 > h0 * 1.3 && pres(h2, h0), `23014 : 3 Éclipses ×${(h1 / h0).toFixed(3)}, consommées par l'attaque`);
    c = cone("seele", [{ t: "seuil", v: 0.08, quoi: "atkPct", stat: "spd", min: 120, equipe: true }]); const al = c.s.get("ruanmei");
    c.a.spd = 110; c.s.debutTour(c.a); const s0 = al.atk; c.a.spd = 125; c.s.debutTour(c.a); const s1 = al.atk; c.a.spd = 110; c.s.debutTour(c.a);
    verif(pres(s1 - s0, 0.08 * al.batk) && pres(al.atk, s0), "seuil de VIT : bonus d'équipe posé puis retiré pendant le combat");
    c = cone("bronya", E("23021"), { seele: {} }); const x = c.s.get("seele"), cd0 = x.cd; for (let i = 0; i < 3; i++) tour(c);
    verif(pres(cd0 - x.cd, 0.28), "23021 : Masque de 3 tours, pour les coéquipiers");
    c.s.acteur = c.a; c.s.sp = 0; for (let i = 0; i < 4; i++) c.s.gagnePC(); verif(pres(x.cd, cd0), "23021 : Masque de retour après 4 PC rendus");
  }
  { // Envoûtement (cône de Hysilens) : compté sur l'ennemi touché, où qu'il soit, et pas sur l'emplacement
    const c = cone("hysilens", [{ t: "envoutement", v: 0.3 }]);
    for (const k of ["vent", "vent2", "choc", "choc2", "saign"]) c.s.poserDot(`hys:${k}#${c.f.id}`, { src: c.a, elem: "wind", mult: 0.25, tours: 2, cible: c.f, ennemi: c.f });
    c.s.g.hysZone = 0; c.s.g.hysVuln = 0;
    verif(pres(c.s.envoutement(c.f), 0.3) && c.s.envoutement(c.e) === 0, `23047 : 5 états + Envoûtement = +30 % sur la cible (${c.s.envoutement(c.f)}), rien sur l'autre`);
  }
  { // Soins : bonus du soigneur + soins reçus - réduction, additionnés (Combustion secondaire de Sam)
    const c = cone("seele", [], { gallagher: {} }), g = c.s.get("gallagher"), a = c.a; g.healB = 1;
    const soin = () => { a.hp = 1; a.over = 0; c.s.heal(a, 200, g); return a.hp - 1; };
    const n0 = soin(); c.s.enc.sam = { e: c.e, soin: 0.9 }; const n1 = soin(); g.healB = 0; const n2 = soin(); c.s.enc.sam = null;
    verif(pres(n0, 200) && pres(n1, 110) && pres(n2, 20), `soins reçus -90 % : ${n0} → ${n1.toFixed(0)} avec +100 % de bonus de soins, ${n2.toFixed(0)} sans`);
  }
  { // Ivresse : l'attaque qui achève la cible soigne aussi, toute l'équipe pour le Coup de fouet
    const c = cone("seele", [], { gallagher: {} }), g = c.s.get("gallagher"), a = c.a; c.s.enc.cible = c.e;
    g.traces = undefined; g.fouet = true; (c.e.malus ||= {}).besot = 2; c.e.hp = 1; a.hp = 1; a.over = 0;
    c.s.hit(g, g.atk, "fire", [[c.e, 1, 10]], { kind: "basic" });
    verif(!c.e.alive && a.hp > 300, `Gallagher : cible ivre achevée, l'équipe est soignée (${Math.round(a.hp)} PV)`);
  }
  { // Cible de l'ultime : ses propres poids, puis retour à la cible du tour
    const c = cone("aventurine", []); const n = c.s.enc; c.e.d = { ...c.e.d, rang: "MinionLv2" }; c.f.d = { ...c.f.d, rang: "LittleBoss" }; n.cible = c.e;
    n.cibleUlt(c.a); const u = n.cible; n.finCibleUlt(c.a);
    verif(u === c.f && n.cible === c.e, "ultime d'Aventurine : vise le rang le plus fort, puis l'équipe reprend sa cible");
  }
}
{ // Ica (AvatarServantConfig 11409 : VIT 0) : jamais de tour à lui, même après un changement de vague ou une action immédiate (1.191.1)
  const s = combat({ hyacine: {}, bronya: {}, robin: {}, acheron: {} }), h = s.get("hyacine");
  h.energy = h.ecost; KITS.hyacine.ult(s, h);
  s.enc.vagues.push(vagues[0]); s.enc.nouvelleVague(); const vague = s.ica && s.ica.av;
  if (s.ica) s.ica.av = 0;
  verif(vague === Infinity && s.ica.av === Infinity && s.allies.every((x) => Number.isFinite(x.av)), "Ica : aucun tour après une nouvelle vague ni sur une action immédiate");
  const DATA = { ennemis: ENNEMIS, capacites: CAP, ia: IA, calage: CALAGE, corruption: D("corruption"), boss: D("boss") };
  const st = { hp: 5000, atk: 2000, df: 1200, spd: 160, cr: 0.5, cd: 1, dmg: 0.2 }, moities = moitiesDe("chaos", D("chaos").find((x) => String(x.id) === "1037"), D("chaos").find((x) => String(x.id) === "1037").etages.find((e) => String(e.id) === "5612"), "normal");
  let err = ""; try { for (const p of moities) simulerMoitie(["acheron", "hyacine", "robin", "bronya"].map((kit) => ({ kit, st: { ...st, ...(kit === "bronya" ? { effets: [{ t: "avanceEquipeSurUlt", v: 0.24 }], err: 0.25 } : {}) } })), "chaos", p.niv, p.moitie, DATA, 6, 1); } catch (e) { err = e.message; }
  verif(!err, `Hyacine / Bronya, Chaos 1037 étage 12 : la recherche ne plante plus ${err}`);
}
{ // Moze : Retrait terminé et action avancée de 30 % à la nouvelle vague ; Robin • Summeretto : aucun tour pendant la Liesse (1.192.0)
  let s = combat({ moze: {}, robin: {}, acheron: {}, bronya: {} }), m = s.get("moze");
  s.g.proie = 1; s.g.proieE = null; m.charge = 9; m.av = Infinity;
  s.enc.vagues.push(vagues[0]); s.enc.nouvelleVague();
  verif(!(s.g.proie > 0) && m.charge === 0 && m.av > 0 && m.av <= 0.7 * 10000 / m.spd + 1e-6, `Moze, nouvelle vague : Retrait terminé, action avancée (${m.av.toFixed(1)})`);
  s = combat({ robinest: {}, robin: {}, acheron: {}, bronya: {} }); const r = s.get("robinest");
  r.liesse = true; s.enc.cfg.mode = s.enc.mode = "chaos"; s.enc.vagues.push(vagues[0]); s.enc.nouvelleVague(); r.av = 0; const bloque = r.av;
  r.liesse = false; r.av = 50;
  verif(bloque > 9999 && r.av === 50, "Robin • Summeretto : compteur verrouillé pendant la Liesse, libre ensuite");
  r.liesse = true; s.gaz = { alive: true, name: "gazouilleurs" }; s.extra.push(s.gaz); r.hp = 0; r.shield = 0; s.enc.cfg.mode = "ombre"; s.globaux = null; s.coupFatal(r);
  verif(!r.alive && !r.liesse && !s.gaz, "Robin • Summeretto à terre : la Liesse et les Gazouilleurs partent avec elle");
}
{ // Délire : 3 points de jauge par ennemi distinct touché par toute l'attaque, rebonds compris (Plus2AddOn_Sub, OnAfterAttack)
  const s = combat({ anaxa: {}, robin: {}, acheron: {}, bronya: {} }), a = s.get("anaxa"), n = s.enc.vivants().length;
  s.enc.cfg.fever = { regle: "aha", buff: "delire" }; s.enc.valeur = 0; s.acteur = a;
  s.enc.vivants().forEach((e, i) => { e.hp = e.max = 1e12; s.hit(a, 1, "wind", [[e, 1, 0]], { kind: "skill", attack: i === 0 }); });
  const un = s.enc.valeur; s.hit(a, 1, "wind", [["boss", 1, 0]], { kind: "skill", attack: false });
  verif(n > 1 && s.enc.valeur === un && un >= 3 * n && un <= 3 * n + 2, `Délire : ${n} ennemis touchés par rebonds = ${un} points de jauge`);
}
{ // 1.194.0 : règles tranchées par les vidéos du 2026-12-27
  // Cyrène : 1 Réminiscence par tour du mnémesprit, série de Souffles et explosion comprises (deuxième vidéo du 2026-12-27 : 23 avant l'explosion, 23 après ;
  // la 1.194.0 en comptait une par Souffle)
  let s = combat({ castorice: {}, cyrene: {}, nocterna: {}, hyacine: {} }), c = s.get("castorice"), cy = s.get("cyrene");
  for (const e of s.enc.vivants()) e.hp = e.max = 1e12;
  cy.remi = 0; s.g.newbud = 34000; KITS.castorice.ult(s, c);
  const w = s.nw; cy.remi = 0; let dits = []; const say = s.say.bind(s); s.say = (m) => { dits.push(m); say(m); };
  s.tourAllie(w);
  const k = Number((/Aile du néant : (\d+) Souffles/.exec(dits.join("|")) || [])[1]);
  verif(k > 1 && cy.remi === 1, `Cyrène : tour de Netherwing de ${k} Souffles et l'explosion = ${cy.remi} Réminiscence`);
  // Messager du hackerspace (MRelic_114_Main) : seulement un ultime dont la cible comprend des alliés ; deux porteurs ne s'ajoutent pas
  s = combat({ ruanmei: { effets: [{ t: "messager", v: 0.12 }] }, sunday: { effets: [{ t: "messager", v: 0.12 }] }, tribbie: { effets: [{ t: "messager", v: 0.12 }] }, castorice: {} });
  const cas = s.get("castorice"), vc = cas.spd, joueUlt = (k) => { const a = s.get(k); a.energy = a.ecost; s.ultsPrets(); };
  for (const x of s.allies) x.energy = 0;
  joueUlt("tribbie"); const apresTri = cas.spd - vc; joueUlt("sunday"); const apresDim = cas.spd - vc;
  verif(pres(apresTri, 0) && pres(apresDim, 0.12 * cas.vitBase), `Messager : ultime de Tribbie sans effet (${apresTri.toFixed(1)}), ultime de Dimanche +${apresDim.toFixed(1)} VIT`);
  { // un ultime retenu ne pose rien ; lancé, il pose +12 % : tous les personnages dont l'ultime vise des alliés
    const rates = [];
    for (const k of ["aglaea", "asta", "bailu", "bronya", "cyrene", "gepard", "hanya", "huohuo", "hyacine", "lynx", "natasha", "mcharmo", "robin", "ruanmei", "sunday", "tingyun", "sparkle", "phainon", "yaoguang", "luciole"]) {
      const z = combat({ [k]: { effets: [{ t: "messager", v: 0.12 }] }, kafka: {}, seele: {}, pela: {} }), m = z.get(k), t = z.get("kafka"), v = t.spd;
      for (const x of z.allies) if (typeof x.energy === "number") x.energy = 0;
      m.remi = 0; m.flammes = 0; z.ultsPrets();
      if (!pres(t.spd, v)) rates.push(`${k} sans ultime`);
      for (const x of z.allies) { x.hp = x.max * 0.3; } // soigneurs : ultime utile
      if (typeof m.energy === "number") m.energy = m.ecost; m.remi = 24; m.flammes = 12; const n = z.nUlts || 0; z.ultsPrets();
      if ((z.nUlts || 0) > n && !(t.spd >= v + 0.119 * t.vitBase)) rates.push(`${k} ultime sans VIT`);
      if (!((z.nUlts || 0) > n) && !pres(t.spd, v)) rates.push(`${k} VIT sans ultime`);
      if (!((z.nUlts || 0) > n) && k !== "robin") rates.push(`${k} : aucun ultime vu`);
    }
    verif(!rates.length, `Messager : posé si et seulement si l'ultime part (${rates.join(", ") || "20 personnages"})`);
  }
  // Héros de la chanson triomphale : VIT +6 % seulement quand le mnémesprit est sur le terrain
  s = combat({ rmc: { effets: [{ t: "heros", v: 6.18, cd: 0.3 }] }, castorice: {}, tribbie: {}, luocha: {} });
  const r = s.get("rmc"), vr = r.spd; s.sp = 5; r.energy = 0; s.tourAllie(r); s.tourAllie(s.get("luocha"));
  verif(s.extra.some((x) => x.name === "mem") && r.spd > vr, `Héros de la chanson triomphale : +${(r.spd - vr).toFixed(1)} VIT une fois Mem là`);
  // Échos du cercueil (MEquip_23008) : vraie VIT +12, un tour, mnémesprits compris
  s = combat({ luocha: { effets: [] }, castorice: {}, tribbie: {}, rmc: {} });
  const v0 = s.allies.map((x) => x.spd); s.get("luocha").lcVitUlt = 12; ult(s, "luocha");
  if (s.apresUlt) s.apresUlt(s.get("luocha"));
  verif(s.allies.every((x, i) => pres(x.spd, v0[i] + 12)), `Échos du cercueil : VIT +12 à tous (${s.allies.map((x, i) => (x.spd - v0[i]).toFixed(0))})`);
}
{ // malus de fin de tour : 2 tours pleins, puis VIT, DÉF et ATQ rendues (retirerMalus lisait deux fois une règle qui décompte)
  const z = combat({ kafka: {} }), k = z.get("kafka"), av = [k.spd, k.df, k.atk], fx = (prop) => ({ op: "stat", prop, v: -0.15, mod: "test" + prop, tours: 2 });
  for (const p of ["SpeedAddedRatio", "DefenceAddedRatio", "AttackAddedRatio"]) effetSurAllie(z, z.enc.vivants()[0], k, fx(p));
  const bas = [k.spd, k.df, k.atk];
  z.finTour(k); const un = [k.spd, k.df, k.atk]; z.finTour(k); const deux = [k.spd, k.df, k.atk];
  verif(bas.every((v, i) => v < av[i]) && un.every((v, i) => pres(v, bas[i])) && deux.every((v, i) => pres(v, av[i])) && !k.malus.length, `malus de 2 tours : gardé un tour, rendu au second (VIT ${av[0].toFixed(0)} → ${bas[0].toFixed(0)} → ${un[0].toFixed(0)} → ${deux[0].toFixed(0)})`);
}
{ // « Aha joue à chaque cycle » sans personnage de l'Allégresse : le rire reste là même quand du Panache a créé Aha (Chaos 1036, garde-fou 1.194.0)
  const s = combat({ kafka: {}, hysilens: {}, ruanmei: {}, gallagher: {} });
  for (const e of s.enc.vivants()) e.hp = e.max = 1e12;
  s.enc.ahaCycle = 10; gainPanache(s, 5); runRencontre(s, CAP, 900);
  const n = s.nRires || 0;
  verif(s.aha && s.enc.cycleVu > 1 && Math.abs(n - s.enc.cycleVu) <= 1, `Aha de cycle sans Allégresse : ${n} rires en ${s.enc.cycleVu} cycles`);
}
{ // 1.195.0 : règles tranchées par les vidéos du 2026-12-27 au soir et par la relecture des fichiers du jeu
  const gros = (s) => { for (const e of s.enc.vivants()) { e.hp = e.max = 1e12; e.tough = 1e6; } return s; };
  // Louve d'argent Niv. 999 : l'ultime coûte 60 de Score, l'excédent reste (Skill03_Phase02, _tmp_OverflowSP) ; +20 par sa trace
  let s = gros(combat({ sw999: {}, aion: {}, fuxuan: {}, yaoguang: {} })), w = s.get("sw999");
  w.score = 90; s.acteur = w; s.panache = 0; KITS.sw999.ult(s, w);
  verif(w.mvp && w.score >= 50 && w.score < 90, `Louve d'argent : 90 de Score avant l'ultime, ${w.score} après (coût 60, trace +20)`);
  // ATQ renforcée interrompue faute d'ennemi : tirs et Butins gardés, la charge n'est pas consommée ; reprise puis coup final
  s = gros(combat({ sw999: {}, aion: {}, fuxuan: {}, yaoguang: {} })); w = s.get("sw999");
  w.score = 60; s.acteur = w; KITS.sw999.ult(s, w); w.sommeE2 = 0; const charges = w.renf;
  const viv = s.enc.vivants; let vides = 0; const degats = s.hit.bind(s);
  s.hit = (...a) => { const r = degats(...a); if (a[0] === w && ++vides === 2) s.enc.vivants = () => []; return r; };
  KITS.sw999.turn(s, w);
  const reste = w.succession && { ...w.succession };
  s.hit = degats; s.enc.vivants = viv;
  verif(reste && reste.tirs > 0 && reste.tirs < 100 && reste.butins === 3 && w.renf === charges, `Louve d'argent : ATQ renforcée interrompue, ${reste && reste.tirs} tirs et ${reste && reste.butins} Butins gardés`);
  KITS.sw999.turn(s, w);
  verif(!w.succession && w.renf === charges - 1, "Louve d'argent : reprise jusqu'au coup final, une seule charge consommée");
  // Ennemi seul qui change de phase pendant la salve (PV verrouillés) : l'attaque s'interrompt, puis reprend dans un tour inséré, nouvelle attaque
  s = gros(combat({ sw999: {}, aion: {}, fuxuan: {}, yaoguang: {} })); w = s.get("sw999");
  w.score = 60; s.acteur = w; KITS.sw999.ult(s, w); w.sommeE2 = 0;
  const frappe = s.hit.bind(s), attaques = []; let nb = 0;
  s.hit = (...a) => { const r = frappe(...a); if (a[0] === w) { if (a[4].finAttaque) attaques.push(nb); if (++nb === 2) for (const e of s.enc.vivants()) e.transition = s.enc.cleAction(); } return r; };
  KITS.sw999.turn(s, w);
  const coupee = w.succession && w.succession.tirs;
  s.toursInseres();
  s.hit = frappe;
  verif(coupee > 0 && !w.succession && attaques.length === 2 && attaques[1] === 2, `Louve d'argent : changement de phase, ${coupee} tirs gardés puis tirés dans une nouvelle attaque`);
  // Butins (SilverWolf999_00_RollItemIndex) : premier tirage toujours le Biz'haricot ; peu de PC et assez de Score, les PC ; l'objet tiré ne revient presque pas
  const tire = (sp, score, poids) => { const n = [0, 0, 0]; for (let i = 0; i < 300; i++) n[swTirage({ sp, spMax: 5, allies: [], rand: () => (i + 0.5) / 300 }, { score, poidsButin: poids && [...poids] }) - 1]++; return n; };
  verif(tire(3, 80)[2] === 300 && tire(1, 90, [1, 1, 1])[1] === 250 && tire(3, 90, [1, 1, 0.01])[2] < 3, "Louve d'argent : tirage pondéré des Butins");
  // Aha hors du Moment d'Aha : son Banger absolu compte, pas le Panache ; le coup de sa trace A2 est infligé par l'Émanateur (OverrideAttacker)
  {
    const coups = (panache, banger, jouer) => {
      const s = gros(combat({ sw999: {}, aion: {}, fuxuan: {}, yaoguang: {} })), h = s.get("aion"), l = [], hit = s.hit.bind(s);
      s.panache = panache; h.cb = [{ amt: banger, t: 3 }]; h.souh = 10; s.sp = 5;
      s.hit = (att, base, elem, cibles, o = {}) => { if (o.elation !== undefined) l.push([att.name, o.elation, o.kind]); return hit(att, base, elem, cibles, o); };
      s.acteur = h; jouer(s, h); return l;
    };
    const u = coups(67, 40, (s, h) => KITS.aion.ult(s, h)).filter((x) => x[0] === "aion" && x[2] === "ult");
    verif(u.length === 6 && u.every((x) => x[1] === 40), `Aha : ultime compté sur son Banger absolu (${u[0] && u[0][1]}), pas sur le Panache`);
    const c = coups(67, 40, (s, h) => { h.souh = 0; KITS.aion.turn(s, h); }).map((x) => x[0]);
    verif(c.includes("aion") && c.some((x) => x !== "aion"), `Aha : le coup de la trace A2 est infligé par l'Émanateur (${[...new Set(c)].join(", ")})`);
  }
  // Moment d'Aha : le Panache consommé, puis 1 par personnage de l'Allégresse AJOUTÉ (donc compté par le Score)
  s = gros(combat({ sw999: {}, aion: {}, fuxuan: {}, yaoguang: {} })); w = s.get("sw999"); w.score = 0; s.panache = 0; gainPanache(s, 7);
  verif(w.score >= 7 && s.panache >= 7, `Louve d'argent : chaque Panache gagné donne autant de Score (${w.score})`);
  // Braises destructrices : jauge spéciale complétée même en MVP incontestée
  w.mvp = true; w.score = 10; remplirJauges(s, null, w);
  verif(w.score === 60, `Braises : Score complété à ${w.score} en MVP incontestée`);
  // Cyrène : son premier ultime s'ouvre à 24 Réminiscences et n'en coûte que 12
  s = gros(combat({ castorice: {}, cyrene: {}, nocterna: {}, hyacine: {} })); const cy = s.get("cyrene");
  cy.remi = 26; s.acteur = cy; const dits = [], say = s.say.bind(s); s.say = (m) => { dits.push(m); say(m); };
  const gagne = { n: 0 }; let garde = cy.remi;
  Object.defineProperty(cy, "remi", { get: () => garde, set: (v) => { if (v < garde) gagne.n += garde - v; garde = v; }, configurable: true });
  KITS.cyrene.ult(s, cy);
  verif(gagne.n === 12, `Cyrène : ultime à 26 Réminiscences, coût ${gagne.n}`);
  // DGT réels de la zone de Cyrène : sur l'ennemi qui a subi le coup, dans la même proportion
  s = sansCrit(gros(combat({ castorice: {}, cyrene: {}, nocterna: {}, hyacine: {} }))); const cs = s.get("castorice"), [x, y] = s.enc.champ;
  const coup = () => { const a0 = x.hp, b0 = y ? y.hp : 0; s.hit(cs, 1000, "quantum", [[x, 1, 0]], { kind: "skill" }); return [a0 - x.hp, y ? b0 - y.hp : 0]; };
  s.g.cyreneZone = 0; const sans = coup(); s.g.cyreneZone = 3; const avec = coup();
  verif(avec[0] > sans[0] * 1.2 && avec[1] === sans[1], `Cyrène : DGT réels sur la seule cible touchée (× ${(avec[0] / sans[0]).toFixed(2)})`);
  // Horloger 4 pièces (MRelic_118_Sub) : +30 % d'effet de Rupture pour l'équipe quand l'ultime vise des alliés
  s = gros(combat({ mcharmo: { effets: [{ t: "horloger", v: 0.3 }] }, luciole: {}, ruanmei: {}, gallagher: {} })); const h = s.get("mcharmo");
  for (const z of s.allies) if (typeof z.energy === "number") z.energy = 0;
  h.energy = h.ecost; s.ultsPrets();
  verif(s.allies.every((z) => z.buffs.horloger > 0), "Horloger 4 pièces : effet posé sur toute l'équipe par l'ultime du Pionnier Harmonie");
  // Dimanche : le Draco spiritus de l'Alter ego compte comme une invocation, il joue aussitôt après la cible
  s = gros(combat({ phainon: {}, danhengpt: {}, sunday: {}, robin: {} })); const dim = s.get("sunday"), ph = s.get("phainon");
  s.g.alterEgo = "phainon"; if (!s.draco) { s.acteur = s.get("danhengpt"); s.sp = 5; KITS.danhengpt.turn(s, s.get("danhengpt")); }
  if (s.draco) { s.g.alterEgo = "phainon"; s.draco.av = 60; ph.av = 60; s.sp = 5; dim.energy = 0; s.acteur = dim; KITS.sunday.turn(s, dim); }
  verif(s.draco && s.draco.av === 0 && s.g.sunAInvoc, `Dimanche : Draco avancé avec l'Alter ego (${s.draco && s.draco.av})`);
  // DGT répartis entre tous les ennemis : jusqu'à 5 cibles, même si la cible principale est au bord ; total inchangé
  s = gros(combat({ sw999: {}, aion: {}, fuxuan: {}, yaoguang: {} })); w = s.get("sw999");
  while (s.enc.vivants().length < 5) { const e0 = s.enc.vivants()[0]; s.enc.champ.push(Object.assign(Object.create(Object.getPrototypeOf(e0)), e0, { id: "x" + s.enc.champ.length, buffs: {} })); }
  {
    const v = s.enc.vivants(), pv = v.map((e) => e.hp); s.enc.cible = v[0]; s.acteur = w;
    s.hit(w, 1000, "imag", [["boss", 1, 0], ["L", 1, 0], ["R", 1, 0]], { kind: "basic", reparti: true });
    verif(v.length === 5 && v.every((e, i) => e.hp < pv[i]), `DGT répartis : les 5 ennemis touchés (${v.map((e, i) => (e.hp < pv[i] ? 1 : 0))})`);
  }
  // E2 de Louve d'argent (Rank02_SumScore, OnCreate) : le compteur naît avec le MVP à la valeur du Score, puis additionne les hausses
  s = gros(combat({ sw999: { eidolon: 2 }, aion: {}, fuxuan: {}, yaoguang: {} })); w = s.get("sw999"); w.score = 0; w.sommeE2 = 0; w.mvp = false;
  gainPanache(s, 70);
  const hors = w.sommeE2; w.mvp = true; w.sommeE2 = w.score; gainPanache(s, 10); // Score 70, puis + 10
  verif(hors === 0 && w.score === 80 && w.sommeE2 === 80, `Louve d'argent E2 : compteur né avec le MVP au Score du moment, puis hausses (${hors}, ${w.sommeE2})`);
  s.acteur = w; w.mvp = false; KITS.sw999.ult(s, w); verif(w.mvp && w.sommeE2 === w.score, `Louve d'argent E2 : au nouvel ultime, le compteur repart du Score du moment (${w.sommeE2}, Score ${w.score})`);
  // Attaque conjointe : chaque attaquant compte pour le Champ de force Aurora (vidéo d'Aglaé, Ombre 30223 : 5 → 7, 11 → 13, 14 → 16)
  {
    const O = D("ombre").find((z) => String(z.id) === "3022"), niv = O.etages.find((z) => String(z.id) === "30223"), pt = moitiesDe("ombre", O, niv, "normal")[0];
    const vus = []; const coupVrai = Battle.prototype.hit;
    Battle.prototype.hit = function (q, ...r) {
      const av = this.enc ? this.enc.champ.filter((z) => z.aurora && z.aurora.bouclier && z.alive && !z.aurora.pret).map((z) => [z, z.aurora.charge]) : [];
      const res = coupVrai.call(this, q, ...r);
      if (q.name === "costumiere" && r[3] && r[3].conjointe) for (const [z, n] of av) vus.push(z.aurora.charge - n);
      return res;
    };
    try { simulerMoitie(["aglaea", "sunday", "robin", "danhengpt"].map((kit) => ({ kit, st: {} })), "ombre", pt.niv, pt.moitie, { ennemis: ENNEMIS, capacites: CAP, calage: CALAGE, boss: D("boss"), ia: IA }, 1, 1); } finally { Battle.prototype.hit = coupVrai; }
    verif(vus.filter((n) => n === 1).length > 3 && vus.every((n) => n <= 1), `Champ de force Aurora : la Costumière ajoute 1 charge à l’attaque conjointe (${vus.slice(0, 6)})`);
  }
}
// Nombres relevés par les eidolons 3 / 5 ou par le niveau d'aptitude choisi (texte du jeu, paramètre qui monte) : jamais écrits en dur.
{
  const code = readFileSync(new URL("../assets/js/domain/sim/battle.js", import.meta.url), "utf8");
  const durs = [["ult.chance", "1.2"], ["comp.chance", "0.75"], ["comp.chance", "a.renforce ? 1.2 : 0.85"], ["talent.chance", "a.renforce ? 1 : 0.72"], ["talent.chance", "0.6"], ["ult.avance", "a.renforce ? 0.12 : 0.4"], ["ult.avance", "0.4"],
    ["comp.valeur", "0.4"], ["talent2.mult", "4"], ["ult.energie", "0.2"], ["talent.valeur2", "0.9"], ["talent.valeur2", "0.44"], ["comp.mult2", "0.6"], ["comp.mult2", "1.5"], ["poeme.valeur", "0.4"], ["ult.cd", "0.6"],
    ["talent.energie", "25"], ["talent.mult", "3"], ["atq.mult", "0.5"], ["atq-renforcee.mult", "1"], ["atq-renforcee.soin", "0.08"], ["ult.valeur", "1.2"], ["ult.valeur", "0.2"]]
    .filter(([c, v]) => code.replace(/s\.lose\([^;]*;/g, "").includes(`"${c}", ${v})`));
  verif(!durs.length, `niveaux d'aptitude : aucun de ces nombres n'est écrit en dur (${durs.map((d) => d.join(" ")).join(", ")})`);
  const u = (kit, eidolon, extra = {}) => combat({ [kit]: { eidolon, ...extra }, sunday: {}, robin: {}, huohuo: {} }).get(kit);
  const cas = [["silverwolf", 6, 1.2, "BPSkill", 1.28], ["silverwolf", 6, 0.12, "Talent", 0.132], ["huohuo", 6, 512, "BPSkill", 569.6], ["bladem", 6, 0.6, "Ultra", 0.66], ["kafka", 6, 1.2, "Ultra", 1.24], ["himekonova", 6, 0.32, "Talent", 0.348], ["dahlia", 6, 0.6, "Talent", 0.66], ["silverwolf", 2, 1.2, "BPSkill", 1.2]];
  const faux = cas.filter(([k, e, v, ty, x]) => Math.abs(nv(k === "huohuo" ? combat({ huohuo: { eidolon: e }, sunday: {}, robin: {}, kafka: {} }).get("huohuo") : u(k, e), v, ty) - x) > 1e-6);
  verif(!faux.length, `niveaux d'aptitude : valeurs du jeu avec eidolons 3 / 5 (${faux.map((c) => c[0] + " " + c[2])})`);
  // Zone de Cyrène et DGT additionnels de Robin : la cible peut avoir quitté le terrain (plantage du 2026-12-27)
  const F = D("fiction").filter((z) => (z.etages || []).length).slice(-1)[0], niv = F.etages.slice(-1)[0], mo = moitiesDe("fiction", F, niv, "normal");
  let casse = 0;
  for (let g = 1; g <= 60; g++) for (const pt of mo) try { simulerMoitie(["theherta", "yunli", "cyrene", "robin"].map((kit) => ({ kit, st: { eidolon: g % 7 } })), "fiction", structuredClone(pt.niv), pt.moitie, { ennemis: ENNEMIS, capacites: CAP, calage: CALAGE, boss: D("boss"), ia: D("ia") }, 1, g); } catch { casse++; }
  verif(!casse, `zone de Cyrène avec Robin : ${casse} combats plantés`);
}
{ // Novaflare : règles propres à chaque version, puis les dix jouent un combat entier dans les deux versions
  const enigme = (st) => { const s = combat({ sparkle: st, sunday: {} }); ult(s, "sparkle"); return s.g.enigme; };
  verif(enigme({}) === 3 && enigme(E6) === 3 && enigme({ renforce: false }) === 2 && enigme({ renforce: false, eidolon: 1 }) === 3, "Sparkle : l'E1 renforcé n'allonge plus Énigme");
  const duree = (st) => { // tours de la cible couverts par le bonus de DGT CRIT de la compétence
    const s = combat({ sparkle: st, welt: {} }); s.sp = 5; KITS.sparkle.turn(s, s.get("sparkle"));
    const t = s.allies.find((x) => x.buffs.spark > 0);
    let n = 0; for (; n < 5; n++) { if (!(t.buffs.spark > 0)) break; s.tourAllie(t); }
    const fin = !!t.sparkFin; s.debutTour(t);
    return `${n}${fin && !t.sparkFin ? "+" : ""}`;
  };
  verif(duree({}) === "2" && duree({ renforce: false }) === "1+", `Sparkle : DGT CRIT pendant 2 tours de l'allié ; d'origine, 1 tour et jusqu'au début du suivant (${duree({})}, ${duree({ renforce: false })})`);
  const reste = (st) => { const s = combat({ blackswan: st, kafka: {} }), e = s.enc.champ[0]; e.hp = e.max = 1e12; ajoutArcanes(s, 200, [s.enc.cleDe(e)]); s.detoner(1, s.enc.cleDe(e)); return s.dots[`arcanes#${e.id}`].n; };
  verif(reste({}) === 50 && reste(E6) === 80, `Cygne noir : après une explosion, 50 Arcanes gardés, 80 à l'E6 (${reste({})}, ${reste(E6)})`);
  const penE1 = () => { const s = sansCrit(combat({ blackswan: { eidolon: 1 }, kafka: {} }, 1)); const [x, y] = s.enc.champ; for (const e of [x, y]) { e.hp = e.max = 1e12; e.res = {}; } for (const k in s.dots) delete s.dots[k]; ajoutArcanes(s, 5, [s.enc.cleDe(x)]); const d = (e) => perte(e, () => s.hit(s.get("kafka"), 1e6, "light", [[e, 1, 0]], { kind: "other", attack: false })); return [d(x), d(y)]; };
  if (vagues[1] && combat({ kafka: {} }, 1).enc.champ.length > 1) { const [x, y] = penE1(); verif(pres(x / y, 1.25, 1e-3), `Cygne noir E1 : RÉS réduite pour l'ennemi qui porte l'état seulement (${(x / y).toFixed(3)})`); }
  for (const k of ["welt", "kafka", "silverwolf", "seele", "blade", "jingliu", "huohuo", "sparkle", "blackswan", "luciole"]) {
    let plante = null;
    for (const renforce of [true, false]) for (const eidolon of [0, 6]) for (let g = 1; g <= 4; g++) try {
      const r = simulerMoitie([{ kit: k, st: { renforce, eidolon } }, ...["ruanmei", "gallagher", "robin"].map((kit) => ({ kit, st: {} }))], "chaos", N, moitiesDe("chaos", S, N, "normal")[0].moitie, { ennemis: ENNEMIS, capacites: CAP, calage: CALAGE, boss: D("boss"), ia: IA }, 1, g);
      if (JSON.stringify(r).includes("null,null,null")) plante = "résultat vide";
    } catch (e) { plante = `${renforce ? "Novaflare" : "origine"} E${eidolon} : ${e.message}`; }
    verif(!plante, `${k} : combat entier dans les deux versions${plante ? ` (${plante})` : ""}`);
  }
}
{ // OnAfterAttack : la riposte d'Aventurine est une seule attaque, comptée au dernier rebond (vidéo du 2026-12-29)
  const s = combat({ aventurine: {}, ruanmei: {} }), av = s.get("aventurine"), n0 = s.attacks;
  av.stacks = 6; KITS.aventurine.ult(s, Object.assign(av, { energy: 0 })); // sans énergie : rien ne part
  const avant = s.attacks;
  av.energy = av.ecost; KITS.aventurine.ult(s, av); // l'ultime rend au moins 1 Pari : riposte
  verif(avant === n0 && s.attacks === n0 + 2 && av.stacks < 7, `Aventurine : ultime puis riposte = 2 attaques (${s.attacks - n0})`);
}
{ // chaque suivi en file est une capacité à part, jouée après celle en cours
  const s = combat({ kafka: {}, ruanmei: {} }), cles = [];
  s.capProf = 1; for (let i = 0; i < 2; i++) s.suivre(() => cles.push(s.cleCapa()));
  const attendu = !cles.length; s.capProf = 0; s.viderSuivis();
  verif(attendu && cles.length === 2 && cles[0] !== cles[1], "suivis insérés : après la capacité en cours, une attaque chacun");
}
{ // Eidolon Ex d'Achéron « Regard omniscient » (docs/regles/1308-acheron.md)
  const prepare = (exEidolon, autre = "ruanmei") => {
    const s = sansCrit(combat({ acheron: { exEidolon }, [autre]: {}, sunday: {} })), ac = s.get("acheron"), x = s.get(autre), e = s.enc.champ[0], coups = [], hit = s.hit.bind(s);
    for (const z of s.enc.champ) { z.hp = z.max = 1e12; z.tough = z.toughMax = 1e6; }
    ac.stacks = ac.etrVu = 2; ac.etrLibre = 0; ac.etr = new Map([[e, 2]]);
    s.hit = (o, v, el, c, opt) => { if (o === ac) coups.push([v / ac.atk, c.length, opt]); return hit(o, v, el, c, opt); };
    const frappe = (z = e, qui = x) => { coups.length = 0; s.acteur = qui; hit(qui, 1000, qui.elem, [[z, 1, 0]], { kind: "basic" }); return coups.slice(); };
    return { s, ac, e, frappe };
  };
  const { s, ac, e, frappe } = prepare(true), sans = s.enc.champ.find((z) => z !== e);
  verif(sans && !frappe(sans).length, "Achéron Ex : rien si la cible ne porte pas l'Étreinte écarlate");
  verif(!frappe(e, ac).length, "Achéron Ex : ses propres attaques ne la déclenchent pas");
  const c = frappe();
  verif(c.length === 7 && pres(c[0][0], 3) && c[0][1] > 1 && c.slice(1).every((y) => pres(y[0], 0.8) && y[1] === 1) && c.every((y) => y[2].kind === "ult"), `Achéron Ex : 300 % sur tous puis 6 × 80 %, en DGT d'ultime (${c.map((y) => y[0].toFixed(1))})`);
  verif(!frappe().length, "Achéron Ex : une fois par tour");
  const reves = ac.stacks;
  s.sp = 5; KITS.acheron.turn(s, ac); // sa compétence répartit l'Étreinte gagnée par l'ATQ de suivi
  verif(reves === 3 && ac.etr.get(e) === 4, `Achéron Ex : +1 Rêve flétri et +1 Étreinte sur l'ennemi qui en porte le plus (${reves}, ${ac.etr.get(e)})`);
  verif(frappe().length === 7, "Achéron Ex : compteur remis à zéro au début de son tour");
  verif(!prepare(false).frappe().length, "Achéron sans eidolon Ex : aucune ATQ de suivi");
  verif(pres(prepare(true, "kafka").frappe()[0][2].extra_mult, 1.15), "Achéron Ex : la trace Abîme compte");
}
{ // Ultimes au tour de l'ennemi : après son action, avant la fin de son tour (vidéo du 2026-12-29)
  const s = combat({ acheron: {}, kafka: {}, robin: {}, luocha: {} }), e = s.enc.champ[0], vus = {};
  for (const a of s.allies) { a.hp0 = a.max = a.hp = 1e9; a.energy = a.energy === null ? null : 0; }
  e.hp = e.max = 1e12;
  const ultK = KITS.kafka.ult, ultA = KITS.acheron.ult;
  const note = (k, f) => (z, a, ...r) => { if (k === "kafka" ? a.energy >= a.ecost : a.stacks >= 9) vus[k] = [z.dansTourEnnemi === true, z.tourDe === e, z.acteur === a, e.enAction]; return f(z, a, ...r); };
  KITS.kafka.ult = note("kafka", ultK); KITS.acheron.ult = note("acheron", ultA);
  s.get("kafka").energy = s.get("kafka").ecost; s.get("acheron").stacks = 9;
  try { tourEnnemi(s, e, CAP); } finally { KITS.kafka.ult = ultK; KITS.acheron.ult = ultA; }
  const bon = (v) => !!v && v.join() === "true,true,true,false";
  verif(bon(vus.kafka) && s.get("kafka").energy < s.get("kafka").ecost, `ultime à énergie lancé pendant le tour de l'ennemi, après son action (${vus.kafka})`);
  verif(bon(vus.acheron), `ultime sans énergie (Achéron) lancé pendant le tour de l'ennemi (${vus.acheron})`);
  verif(!s.dansTourEnnemi && !s.tourEnnemiEnCours && !s.tourDe, "tour de l'ennemi refermé après les ultimes");
}
{ // Louve d'argent : DÉF et RÉS à tous les types réduites, décomptées au début du tour de l'ennemi (ModifierPhase1End), les autres malus à la fin
  const s = combat({ silverwolf: {}, kafka: {} }), e = s.enc.champ[0], k = s.get("kafka"), f = KITS.kafka.ult; let vu = null;
  for (const a of s.allies) a.hp0 = a.max = a.hp = 1e9;
  e.hp = e.max = 1e12; e.malus = { swDef: 1, swTous: 1, hysVuln: 1 }; e.tech = [{ t: "vuln", v: 0.1, n: 1, elem: "fire" }, { t: "vuln", v: 0.1, n: 1 }]; k.energy = k.ecost;
  KITS.kafka.ult = (z, a, ...r) => { if (z.dansTourEnnemi) vu ||= ["swDef", "swTous", "hysVuln"].map((c) => e.malus[c] || 0).concat(e.tech.map((m) => m.n)); return f(z, a, ...r); };
  try { tourEnnemi(s, e, CAP); } finally { KITS.kafka.ult = f; }
  verif(String(vu) === "0,0,1,0,1" && !(e.malus.hysVuln > 0), `Louve d'argent, technique d'Himeko : malus finis dès le début du tour de l'ennemi (${vu})`);
}
{ // Qingque E4 « Autonome » : 24 % par compétence, ATQ de suivi égale à 100 % des DGT de l'ATQ normale (docs/regles/1201-qingque.md)
  const joue = (eidolon, tirage, kong) => {
    const s = sansCrit(combat({ qingque: { eidolon }, ruanmei: {} })), q = s.get("qingque"), e = s.enc.champ[0], l = [], hit = s.hit.bind(s);
    for (const z of s.enc.champ) { z.hp = z.max = 1e12; z.tough = z.toughMax = 1e6; }
    s.enc.prefereNormale = () => false; // compétence imposée : le choix de l'auto-combat n'est pas le sujet
    s.hit = (o, v, el, c, opt) => { if (o !== q) return hit(o, v, el, c, opt); const h = e.hp, r = hit(o, v, el, c, opt); l.push({ k: opt.kind, v, n: c.length, bonus: opt.dmg_bonus, pv: h - e.hp }); return r; };
    q.energy = 0; q.main = kong ? [3, 0, 0] : [1, 1, 1]; q.pcRendu = true; s.sp = 1; s.acteur = q; s.rand = () => tirage;
    KITS.qingque.turn(s, q);
    return l;
  };
  for (const [kong, nom] of [[false, "ATQ normale"], [true, "ATQ normale renforcée"]]) {
    const [n, f, ...reste] = joue(4, 0.23, kong);
    verif(!!f && !reste.length && n.k === "basic" && f.k === "fua" && n.n === (kong ? 3 : 1) && f.n === n.n && pres(f.v, n.v) && pres(f.bonus, n.bonus) && n.pv > 0 && pres(f.pv, n.pv), `Qingque E4 : ${nom} suivie d'une ATQ de suivi aux mêmes DGT`);
  }
  verif(joue(4, 0.25, false).length === 1 && joue(3, 0.23, false).length === 1, "Qingque E4 : rien au-dessus de 24 %, rien avant l'E4");
}
{ // Pommy (Ombre 3022, Le conducteur martyr) : 200 charges au plus, donc 2 frappes renforcées et 40 charges restantes
  const o = D("ombre").find((z) => String(z.id) === "3022"), part = moitiesDe("ombre", o, o.etages.find((z) => z.etage === 4), "normal")[0];
  const s = new Battle([{ kit: "sw999", st: {} }, { kit: "ruanmei", st: {} }], null, { rencontre: { mode: "ombre", vagues: vaguesDe(part.moitie, ENNEMIS), cycles: 30, capacites: CAP, ennemis: ENNEMIS, ia: IA, facteur: 1, buffTexte: "", particularites: [], boss: D("boss"), inebranlable: true }, ptsTechnique: 0 }, 1);
  for (const f of (s.enc.apresTech || []).splice(0)) f();
  const e = s.enc.champ.find((z) => z.pam);
  e.hp = e.max = 1e12; e.tough = e.toughMax = 1e6; e.lavage = 99;
  e.pam.charges = 0; gainPanache(s, 150); const avant = e.pam.charges;
  gainPanache(s, 100); const plein = e.pam.charges;
  e.pam.charges = 150;
  const m = s.enc.champ.find((z) => z.aurora); m.aurora.bouclier = false; m.hp = 1; s.enc.blesser(m, 1e9);
  verif(avant === 150 && plein === 200, `Pommy : charges plafonnées à 200 par le Panache (${avant}, ${plein})`);
  verif(!m.alive && e.pam.charges === 200, `Pommy : même plafond pour un membre de l'Escadron éliminé (${e.pam.charges})`);
  s.toursInseres();
  verif(e.pam.charges === 40 && e.lavage === 97, `Pommy : jauge pleine = 2 frappes, pas 3 (${99 - e.lavage}, reste ${e.pam.charges})`);
}
{ // Choix de l'auto-combat : tirage pondéré par la puissance de combat et l'étiquette DamageCarry (tirePorteur)
  const st = { spd: 100, atk: 1000, cr: 0.5, cd: 1 }, a = { name: "kafka", ...st }, b = { name: "seele", ...st, spd: 200 }, c = { name: "ruanmei", ...st, atk: 1e6 };
  verif(pres(puissanceIA(a), 1500) && pres(puissanceIA({ ...st, cr: 1.4 }), 2000), "puissance de combat : VIT/100 × ATQ × (1 + TC × DC), TC à 100 % au plus");
  const tire = (l, r) => tirePorteur({ rand: () => r }, l).name;
  verif(tire([c, a, b], 0) === "kafka" && tire([c, a, b], 0.33) === "kafka" && tire([c, a, b], 0.34) === "seele", "tirage de l'auto-combat : un tiers / deux tiers selon la puissance, jamais un soutien s'il y a un porteur");
  verif(tire([{ ...c, atk: 1000 }, { ...c, name: "tingyun", atk: 3000 }], 0.3) === "tingyun", "tirage de l'auto-combat : sans porteur, la puissance seule");
}
{ // Panoplies et cônes à condition suivie en combat (RelicAbility.json : 51031, 53131, 53261 ; EquipmemtAbility.json : 23026, 21031)
  const s = combat({ march: {}, seele: { cd: 0.5, effets: [{ t: "cdParMort", v: 0.04 }] }, yunli: { cd: 0.5, effets: [{ t: "cdEquipeMort", v: 0.12 }] }, ruanmei: { atk: 1000, effets: [{ t: "noctErr", v: 0.15 }, { t: "noctAtk", v: 0.48 }, { t: "noctDmg", v: 0.24 }] } });
  const a = s.get("seele"), y = s.get("yunli"), r = s.get("ruanmei"), m = s.get("march");
  const c0 = a.cd, y0 = y.cd; for (let i = 0; i < 12; i++) s.ennemiVaincu(m);
  verif(pres(a.cd - c0, 0.4 + 0.12) && pres(y.cd - y0, 0.12), `Sigonia : 10 cumuls au plus, sur la mort causée par n'importe quel allié ; Épicentre : une seule fois, toute l'équipe (${(a.cd - c0).toFixed(2)}, ${(y.cd - y0).toFixed(2)})`);
  const bouc = (effets) => { const z = combat({ gepard: { df: 1000, effets }, seele: {} }); ult(z, "gepard"); return z.get("seele").shield; };
  const b0 = bouc([]), b1 = bouc([{ t: "bouclierDonne", v: 0.2 }]); verif(b0 > 0 && pres(b1 / b0, 1.2), `Chevalier du palais de la pureté : bouclier +20 % (${b0}, ${b1})`);
  const e = s.enc.champ[0], err0 = r.err, atk0 = r.atk, dmg0 = a.dmg; e.hp = e.max = 1e12;
  for (let i = 0; i < 7; i++) { s.nActions = 900 + i; s.hit(a, 1, "quantum", [[e, 1, 0]], { kind: "basic" }); }
  const plein = r.err - err0; ult(s, "ruanmei");
  verif(pres(plein, 0.15) && pres(r.err, err0) && pres(r.atk - atk0, 0.48 * r.batk) && pres(a.dmg - dmg0, 0.24), `Lumières nocturnes hors de Robin : 5 Cantiques, puis Cadence à l'ultime (${plein.toFixed(2)})`);
  const z = combat({ seele: { effets: [{ t: "dissipeBonusCrit", v: 1 }] } }), g = z.enc.champ[0], w = z.get("seele"); g.hp = g.max = 1e12; g.barrierePleine = true;
  w.cr = -10; z.nActions = 900; z.hit(w, 100, "quantum", [[g, 1, 0]], { kind: "basic" }); const sans = !!g.barrierePleine;
  g.barrierePleine = true; w.cr = 10; z.nActions = 901; z.hit(w, 100, "quantum", [[g, 1, 0]], { kind: "basic" });
  verif(sans && !g.barrierePleine, "Retour aux ténèbres : dissipe après un coup critique seulement");
}
{ // Rupture causée par l'explosion d'un ennemi : au niveau du mort, l'équipe n'en est pas l'auteur (TriggerStanceCountDown_Monster)
  const s = combat({ ruanmei: {}, seele: {} }), [a, b] = s.enc.champ; let auteur = 0; const dr = s.degatsRupture.bind(s); s.degatsRupture = (...x) => { auteur += 1; return dr(...x); };
  b.hp = b.max = 1e9; b.tough = 1; b.faibles = new Set(["fire"]); b.res = {}; s.dernierAttaquant = s.get("seele");
  explosionFrappe(s.enc, a, b, { part: 0, elem: "fire", robV: 30, p: [] });
  verif(b.broken && !auteur && b.hp < 1e9 && b.saignCamp && b.saignCamp[0].tours === 2, `Explosion d'un ennemi : Rupture sans auteur dans l'équipe, DGT ${Math.round(1e9 - b.hp)} et Brûlure`);
}
{
  // Contrôles : états à « Endurance », RÉS aux contrôles, dissipations ; boucliers d'Ermite des étoiles.
  const ctrl = (u, s) => { s.rand = () => 0; return s.malusAllie(u, { nom: "gel", chance: 99, controle: true, dissipable: true }); };
  const s = combat({ robin: { ...E6 }, aventurine: {}, bronya: {}, huohuo: {} });
  const ro = s.get("robin"), av = s.get("aventurine"), br = s.get("bronya");
  const avant = ctrl(ro, s);
  KITS.robin.ult(s, ro, true); // gratuit : la règle d’attente de l’auto-combat ne joue pas
  verif(avant && !(ro.malus || []).length && !ctrl(ro, s) && s.get("huohuo").resCtrl === 0.35, "Robin : E4 dissipe les contrôles, Concerto immunisé ; Huohuo : RÉS aux contrôles +35 %");
  KITS.aventurine.turn(s, av);
  verif(!ctrl(av, s) && av.buffs.avCtrlCd === 2, "Aventurine sous Mise renforcée : un contrôle annulé, puis 2 tours de recharge");
  const e = effetsConfig({ caverne: { quatre: "recluse" } }).filter((x) => x.t === "bouclierDonne").reduce((n, x) => n + x.v, 0);
  verif(pres(e, 0.22), "Ermite des étoiles : boucliers +10 % et +12 %");
}
{ // Attaques de suivi d'un allié contrôlé : retenues puis reprises (OnModifierRemove), ou refusées sans dépenser la charge
  const s = combat({ himeko: {}, blade: {}, kafka: {}, march7p: {} }); for (const e of s.enc.champ) e.hp = e.max = 1e12;
  const [hm, bl, ka, m7] = ["himeko", "blade", "kafka", "march7p"].map((n) => s.get(n));
  for (const x of [hm, bl, ka, m7]) { x.energy = 0; x.malus = [{ type: "gel" }]; }
  hm.charge = 3; bl.charges = 4; ka.fua = 2; hm.shield = 100;
  KITS.himeko.turn(s, hm); s.lose(bl, 1, false); s.passeUlts();
  const retenus = hm.charge === 3 && bl.charges === 5 && ka.fua === 2;
  for (const x of [hm, bl, ka, m7]) { x.malus = []; x.energy = 0; }
  s.passeUlts();
  verif(retenus && hm.charge < 3 && bl.charges < 5, `Suivis retenus par un contrôle, repris à sa levée (Himeko ${hm.charge}, Blade ${bl.charges})`);
}
{ // Écho mystérieux, vidéo BV1TWUGBKEN6 (Fiction pure 2019, étage 4, Inscription au cinabre) : 3 769 pour 1 cumul hors Ferveur, RÉS au vent 20 %
  const o = JSON.parse(readFileSync(new URL("../data/modes/fiction.json", import.meta.url))).find((z) => String(z.id) === "2019"), part = moitiesDe("fiction", o, o.etages.at(-1), "normal")[0];
  const s = new Battle([{ kit: "seele", st: {} }], null, { rencontre: { mode: "fiction", vagues: vaguesDe(part.moitie, ENNEMIS), cycles: 4, capacites: CAP, ennemis: ENNEMIS, ia: IA, facteur: 1, buffTexte: "", particularites: [], fever: { ...part.niv.fever, buff: "cinabre" } } });
  const e = s.enc.champ[2]; e.hp = e.max = 1e9; e.echo = 1; e.broken = false; e.res = { wind: 0.2 }; const avant = e.hp;
  echoFrappe(s, { ennemi: e }, 1);
  verif(Math.abs(avant - e.hp - 3769) <= 1, `Écho mystérieux : ${Math.round(avant - e.hp)} pour 3 769 sur la vidéo`);
}
if (ko) { console.log(`${ko} KO`); process.exit(1); }
console.log("test_persos : tout est bon");
{
  // Page Personnages redessinée pendant que l'affiche se charge : le remplacement par l'illustration doit être posé à chaque dessin, pas seulement au premier.
  const { readFileSync } = await import("node:fs");
  const s = readFileSync(new URL("../assets/js/ui/personnages.js", import.meta.url), "utf8"), rendre = s.slice(s.indexOf("function rendre("), s.indexOf("function entree("));
  const bon = /peindre\([\s\S]*secoursFond\(/.test(rendre);
  console.log(`${bon ? "ok" : "ÉCHEC"}  page Personnages : secours du fond posé à chaque dessin`);
  if (!bon) process.exitCode = 1;
}
