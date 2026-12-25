/**
 * test_persos.mjs — règles des personnages relues dans les fichiers du jeu, jouées sur une vraie rencontre
 * (dernière saison de la Mémoire du chaos, stats par défaut des kits).
 */
import { readFileSync } from "node:fs";
import { Battle, KITS_SIMULES as KITS } from "../assets/js/domain/sim/battle.js";
import { moitiesDe, simulerMoitie, vaguesDe } from "../assets/js/domain/sim/modes.js";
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
{ // Aglaé
  const s = combat({ aglaea: E6, ruanmei: {} }), a = s.get("aglaea");
  a.energy = 0; s.sp = 5; s.acteur = a;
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
  s.enc.cible = x; x.hp = 1; x.max = 1e6; s.acteur = a; a.ruptN = 0; a.hp = 1;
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
if (ko) { console.log(`${ko} KO`); process.exit(1); }
console.log("test_persos : tout est bon");
