/**
 * etats-cones.js — effets de cônes à déclencheur, relus dans Config/ConfigAbility/Equip (version 4.8).
 * Un état = un déclencheur, une durée (en tours du porteur), un nombre de cumuls et des bonus. Valeurs : [S1, S5] d'EquipmentSkillConfig.
 *
 *   q      déclencheur(s) : ult, skill, basic, fua, attaque (toute attaque finie), crit, malus, rupture, ruptureSubie, touche, allieTouche,
 *          perte, pv, soin, bouclier, comi, pcGagne, pcDepense, ultAllie, memTour, memAttaque, memAllie, tour, vague, debut
 *   av     posé avant les coups de la capacité (OnBeforeSkillUse / OnBeforeAttack) ; sinon après
 *   d, n   durée en tours (absente : permanent) et cumuls au plus ; dDebut : durée quand il est posé au début du combat
 *   sur    soi (défaut), equipe, coequipiers, cible (allié du déclencheur), soutien (allié soutenu), touches / ennemis (malus)
 *   aura   la durée est celle du porteur, le bonus va à `sur`
 *   fin    fua, attaque, aha, capacite (retiré après), tour (fin du tour de n'importe quel allié), moins1 (−1 cumul à la fin du tour du porteur)
 *   c      condition lue au moment du coup : rend le nombre de fois que `eff` s'applique
 *   f      effet direct (énergie, PC, soin)
 */
const pvPart = (x) => x.hp / Math.max(1, x.max);
const bas = (s) => s.allies.filter((x) => x.alive && !x.parti).sort((a, b) => pvPart(a) - pvPart(b))[0];
const V = (p, sup) => (Array.isArray(p) ? p[0] + ((p[1] - p[0]) * ((sup || 1) - 1)) / 4 : p);

export const ETATS = {
  20022: [{ q: ["memTour"], n: 4, eff: { dmg: [0.08, 0.12] }, fin: "memParti" }],
  20001: [{ q: ["skill", "ult"], av: true, eff: { heal: [0.12, 0.24] }, fin: "capacite" }],
  20023: [{ q: ["aha"], eff: { elation: [0.16, 0.32] }, fin: "aha" }],
  20024: [{ c: (s) => ((s.panache || 0) >= 10 ? 1 : 0), eff: { cd: [0.2, 0.4] } }],
  20020: [{ q: ["ult"], av: true, d: 2, eff: { atkPct: [0.24, 0.48] } }],
  20021: [{ q: ["memTour"], une: true, f: (s, u, x, sup) => { s.gagnePC(); s.gain(u, V([12, 20], sup)); } }],
  21005: [{ q: ["basic", "skill", "ult"], attaque: true, n: 3, eff: { atkPct: [0.12, 0.24] } }],
  21006: [{ c: (s, u, x) => (x.kind === "fua" && x.e && x.e.hp / x.e.max <= 0.5 ? 1 : 0), eff: { dmg: [0.24, 0.48] } }],
  21015: [{ q: ["attaque"], sur: "touches", chance: [0.6, 1], sansDoublon: true, d: 1, eff: { defBas: [0.12, 0.16] } }],
  21017: [{ c: (s, u, x) => ((x.kind === "basic" || x.kind === "skill") && u.ecost > 0 && u.energy >= u.ecost ? 1 : 0), eff: { dmg: [0.24, 0.48] } }],
  21032: [{ q: ["debut", "tour"], f: tirage21032 }],
  21036: ["basic", "skill", "ult"].map((k) => ({ q: [k], sur: "equipe", famille: "21036", eff: { [{ basic: "dmgBasic", skill: "dmgSkill", ult: "dmgUlt" }[k]]: [0.12, 0.2] } })),
  21037: [{ q: ["crit"], n: 4, eff: { cd: [0.08, 0.12] }, fin: "tour" }],
  21041: [{ c: (s, u) => (u.ehr >= 0.8 ? 1 : 0), eff: { atkPct: [0.2, 0.36] } }, { q: ["malus"], n: 3, d: 1, eff: { dmg: [0.06, 0.1] } }],
  21042: [{ q: ["ult"], av: true, d: 2, eff: { cr: [0.15, 0.3] } }],
  21045: [{ q: ["ult"], d: 2, eff: { spdPct: [0.08, 0.16] } }],
  21047: [{ q: ["debut", "rupture"], d: 2, eff: { spdPct: [0.08, 0.12] } }],
  21050: [{ q: ["memAllie"], sur: "equipe", d: 3, eff: { dmg: [0.08, 0.16] } }],
  21051: [{ q: ["ult"], d: 3, eff: { dmgBasic: [0.2, 0.4] } }],
  21054: [{ q: ["memAttaque"], d: 1, eff: { heal: [0.12, 0.24] } }],
  21055: [{ c: (s, u) => (pvPart(u) >= 0.5 ? 1 : 0), equipe: true, eff: { dmg: [0.12, 0.2] } }],
  21061: [{ q: ["attaque"], sur: "touches", chance: 1, d: 2, eff: { vuln: [0.1, 0.16] } }],
  21065: [{ q: ["comi"], av: true, n: 2, eff: { elation: [0.12, 0.2] } }],
  22001: [{ q: ["skill"], av: true, d: 2, eff: { heal: [0.16, 0.28] } }],
  22003: [{ q: ["pv", "soin"], d: 2, eff: { cd: [0.18, 0.36] } }],
  22005: [{ q: ["skill"], n: 3, eff: { atkPct: [0.08, 0.16] } }],
  22007: [{ q: ["ult"], sur: "equipe", d: 1, eff: { elation: [0.08, 0.12] } }],
  22008: [{ q: ["fua"], d: 2, n: 10, eff: { cd: [0.03, 0.05] } }],
  23001: [
    { c: (s, u, x) => (x.kind === "basic" || x.kind === "skill" ? paliersVit(u) : 0), eff: { dmg: [0.06, 0.1] } },
    { c: (s, u, x) => (x.kind === "ult" ? paliersVit(u) : 0), eff: { cd: [0.12, 0.2] } },
  ],
  23005: [{ q: ["debut", "touche"], d: 1, dFixe: true, eff: { defPct: [0.24, 0.4] } }],
  23007: [
    { c: (s, u, x) => (x.malus() >= 3 ? 1 : 0), eff: { cr: [0.12, 0.2] } },
    { q: ["basic", "skill", "ult"], attaque: true, sur: "toucheHasard", chance: 1, d: 1, eff: { vuln: [0.12, 0.2] } },
  ],
  23010: [{ q: ["skill", "ult"], eff: { dmgFua: [0.48, 0.8] }, fin: "fua" }],
  23011: [
    { q: ["perte"], sur: "equipe", d: 2, eff: { dmg: [0.09, 0.15] } },
    { q: ["vague"], f: (s, u, x, sup) => { for (const a of s.allies) if (a.alive && !a.parti && a.hp < a.max) s.heal(a, V([0.8, 1], sup) * (a.max - a.hp), u); } },
  ],
  23014: [{ q: ["allieTouche"], n: 3, eff: { dmg: [0.14, 0.24] }, plein: { defIgn: [0.12, 0.2] }, fin: "attaque" }],
  23015: [{ q: ["basic"], av: true, d: 2, n: 2, eff: { atkPct: [0.18, 0.3], errPct: [0.06, 0.1] } }],
  23016: [{ q: ["fua"], attaque: true, sur: "touches", n: 2, eff: { cdSubi: [0.12, 0.2] } }],
  23017: [
    { q: ["soin"], sur: "cible", d: 2, n: 5, eff: { atkPct: [0.024, 0.04] } },
    { q: ["ultAllie"], f: (s, u, x, sup) => { const b = bas(s); if (b) s.heal(b, V([0.1, 0.14], sup) * b.max, u); } },
  ],
  23020: [
    { c: (s, u, x) => Math.min(3, x.malus()), eff: { cd: [0.08, 0.12] } },
    { q: ["ult"], av: true, attaque: true, d: 2, eff: { dmg: [0.36, 0.6], defIgnFua: [0.24, 0.4] } },
  ],
  23021: [
    { q: ["debut", "pcGagne"], aura: true, sur: "coequipiers", d: 4, dDebut: 3, si: (s, u, x) => x.q === "debut" || flamme(u, x.v), eff: { cr: [0.1, 0.14], cd: [0.28, 0.56] } },
  ],
  23022: [{ q: ["attaque"], av: true, n: 4, si: prophetie, p: (u) => u.prophetie.neufs, eff: { atkPct: [0.05, 0.09], defIgnDot: [0.072, 0.1] } }],
  23023: [
    { q: ["bouclier"], d: 2, eff: { cd: [0.4, 0.64] } },
    { q: ["fua"], attaque: true, av: true, sur: "touches", chance: [1, 1.6], d: 2, eff: { vuln: [0.1, 0.16] } },
  ],
  23025: [
    { q: ["debut"], eff: { dgtRupture: [0.24, 0.4] } },
    { q: ["rupture"], sur: "ennemi", d: 2, eff: { lent: 0.2 } },
  ],
  23028: [{ c: (s, u, x) => (x.kind === "fua" ? Math.min(4, Math.max(0, Math.floor((u.cd - 1.2) / 0.2 + 1e-9))) : 0), eff: { dmg: [0.12, 0.2] } }, { q: ["debut", "basic"], d: 2, eff: { defIgnUlt: [0.2, 0.36], defIgnFua: [0.2, 0.36] } }],
  23030: [{ q: ["ult"], d: 2, n: 2, eff: { dmgFua: [0.36, 0.6] } }],
  23031: [{ q: ["fua"], av: true, n: 2, eff: { defIgnUlt: [0.27, 0.39] }, fin: "moins1" }],
  23032: [
    { q: ["ult"], attaque: true, sur: "touches", d: 2, eff: { vuln: [0.1, 0.18] } },
    { q: ["ult"], attaque: true, sur: "touches", d: 2, si: (s, u, x) => x.rupture(u) >= 1.5, eff: { vuln: [0.08, 0.16] } },
  ],
  23033: [
    { q: ["ult"], f: (s, u) => { u.raijin = 2; } },
    { q: ["basic"], si: (s, u) => u.raijin > 0, f: (s, u, x, sup) => { u.raijin -= 1; if (!u.raijin) x.avancer(u, V([0.5, 0.7], sup)); } },
  ],
  23035: [{ q: ["ruptureSubie"], sur: "ennemi", chance: 1, d: 2, n: 2, eff: { vulnRupt: [0.18, 0.3] } }],
  23037: [
    { q: ["ult"], av: true, d: 3, eff: { dmgSkill: [0.6, 1], dmgUlt: [0.6, 1] } },
    { q: ["ult"], si: (s, u) => (u.ecost || 0) >= 140, f: (s) => s.gagnePC() },
  ],
  23038: [
    { q: ["fua", "debut"], aura: true, sur: "equipe", d: 2, eff: { cd: [0.48, 0.96] } },
    { q: ["fua"], attaque: true, f: (s, u) => s.gain(u, 12) },
    { q: ["debut"], f: (s, u) => s.gain(u, 21) },
  ],
  23039: [
    { q: ["skill", "ult"], av: true, f: (s, u, x, sup) => { const c = Math.min(V([0.06, 0.08], sup) * u.max, Math.max(0, u.hp - 1)); u.lcFerveur = c; if (c > 0) s.lose(u, c, true); } },
    { c: (s, u, x) => (x.kind === "skill" || x.kind === "ult" ? 1 + (u.lcFerveur > 500 ? 1 : 0) : 0), eff: { dmg: [0.3, 0.5] } },
  ],
  23041: [
    { q: ["tour"], f: (s, u) => s.gain(u, 10) },
    { c: (s, u, x) => (x.implante(u, x.e) ? 1 : 0), eff: { dmg: [0.6, 1] } },
    { q: ["attaque"], av: true, sur: "touches", d: 2, eff: { defBas: [0.12, 0.24] } },
  ],
  23042: [
    { q: ["basic", "skill", "ult"], f: (s, u, x, sup) => { for (const a of s.allies) if (a.alive && !a.parti) { const c = V([0.01, 0.02], sup) * a.hp; u.lcReserve = (u.lcReserve || 0) + c; s.lose(a, c, true); } } },
    { q: ["memAttaque"], sur: "ennemis", av: true, d: 2, eff: { vuln: [0.18, 0.36] } },
    { q: ["memAttaque"], si: (s, u) => u.lcReserve > 0, f: (s, u, x, sup) => { const v = V([2.5, 5], sup) * u.lcReserve; u.lcReserve = 0; for (const e of x.vises) if (e.alive) s.hit(u, v, u.elem, [[e, 1, 0]], { kind: "other", attack: false }); } },
  ],
  23043: [
    { q: ["attaque"], sur: "ennemis", chance: 1.2, d: 2, eff: { defBas: [0.16, 0.24] } },
    { q: ["attaque"], sur: "ennemis", chance: 1.2, d: 2, si: (s, u) => u.spd >= 170, eff: { defBas: [0.08, 0.12] } },
  ],
  23045: [
    { q: ["ult"], av: true, d: 2, eff: { atkPct: [0.4, 0.8] } },
    { q: ["ult"], av: true, d: 2, si: (s, u) => (u.ecost || 0) >= 300, eff: { atkPct: [0.4, 0.8] } },
    { q: ["ult"], si: (s, u) => (u.ecost || 0) >= 300, f: (s, u, x) => x.fixe(u, 0.1 * u.ecost) },
  ],
  23048: [
    { q: ["ult"], attaque: true, f: (s) => s.gagnePC() },
    { q: ["skill"], sur: "soutien", d: 3, eff: { dmgSkill: [0.54, 1.08] } },
  ],
  23050: [{ q: ["debut"], f: (s, u, x, sup) => { // lanceur du combat inconnu : porteur et coéquipier au plus fort effet de Rupture
    const y = s.allies.filter((a) => a !== u).sort((a, b) => (b.brk || 0) - (a.brk || 0))[0];
    for (const a of [u, y]) if (a) a.ruptX = Math.max(a.ruptX || 0, V([0.32, 0.72], sup));
  } },
  { q: ["ult"], av: true, f: (s, u) => { u.lcFlammeV = false; } },
  { q: ["implante"], si: (s, u) => !u.lcFlammeV, f: (s, u) => { u.lcFlammeV = true; s.gagnePC(); } }],
  23051: [
    { q: ["ult"], av: true, sur: "equipe", d: 3, eff: { dmg: [0.24, 0.48] } },
    { q: ["ult"], av: true, sur: "invocateurs", d: 3, eff: { dmg: [0.12, 0.24] } },
    { q: ["ult"], f: (s, u, x, sup) => { const v = V([0.1, 0.2], sup) * u.atk; for (const a of s.allies) if (a.alive && !a.parti) s.heal(a, v, u); const b = bas(s); if (b) s.heal(b, v, u); } },
  ],
  23052: [{ q: ["memAttaque", "memAllie"], f: videEtVers }],
  23053: [
    { q: ["debut"], f: (s, u, x) => { s.spMaxBonus = (s.spMaxBonus || 0) + Math.min(3, x.nElation); } },
    { q: ["pcDepense"], n: 4, p: (u, x) => x.v, eff: { defIgnElation: [0.05, 0.09] } },
    { q: ["pcDepense"], sur: "equipe", si: (s, u, x) => { if (u.lcFleurT !== s.acteur || u.lcFleurJ !== u.toursJoues) { u.lcFleurT = s.acteur; u.lcFleurJ = u.toursJoues; u.lcFleurN = 0; } u.lcFleurN += x.v; return u.lcFleurN >= 4; }, eff: { elation: [0.2, 0.36] } },
  ],
  23054: [
    { q: ["ult", "debut"], av: true, aura: true, sur: "equipe", d: 3, eff: { cr: [0.1, 0.14], cd: [0.3, 0.6] } },
    { q: ["ult", "debut"], av: true, d: 3, eff: { errPct: [0.12, 0.2] } },
    { q: ["vague"], f: (s, u, x) => x.fixe(u, 15) },
  ],
  23055: [
    { q: ["comi"], av: true, sur: "ennemis", d: 3, eff: { vuln: [0.22, 0.44] } },
    { q: ["comi"], av: true, f: (s, u, x, sup) => { x.fixe(u, 10); for (const a of s.allies) if (a.alive && !a.parti) s.heal(a, V([0.1, 0.2], sup) * u.df, u); } },
  ],
  23056: [
    { q: ["debut", "fua"], av: true, d: 3, si: (s, u, x) => tenebres(u, x), eff: { atkPct: [0.4, 0.8], vulnTous: [0.2, 0.3] } },
  ],
  23058: [
    { q: ["comi"], av: true, sur: "ennemis", d: 2, eff: { vuln: [0.15, 0.3] } },
    { q: ["debut"], f: (s, u) => { u.err += 0.003 * Math.floor(Math.max(0, Math.min(360, (u.ecost || 0) - 120)) / 10); } },
  ],
  23059: [
    { q: ["tour"], si: (s, u) => { const v = s.enc ? s.enc.iVague : 0; if (u.lcPurgV === v) return false; u.lcPurgV = v; return true; }, f: (s, u, x) => x.fixe(u, 20) },
    { q: ["skill"], attaque: true, sur: "touches", d: 2, eff: { cdSubi: [0.3, 0.6], cdPorteur: [0.3, 0.6] } },
  ],
  23060: [
    { q: ["aide"], f: (s, u) => s.gain(u, 6) },
    { q: ["aide"], d: 2, n: 3, eff: {} },
    { c: (s, u, x) => { const n = ((u.etats || {})["23060.1"] || { n: 0 }).n; return x.kind === "aide" || (x.kind === "ult" && n >= 3) ? n : 0; }, eff: { dmg: [0.2, 0.4] } },
  ],
  23062: [{ c: (s, u, x) => (x.kind === "ult" ? Math.min(360, u.ecost || 0) : 0), eff: { dmg: [0.002, 0.004] } }, { q: ["ult", "debut"], av: true, aura: true, sur: "equipe", d: 3, eff: { cd: [0.24, 0.48] } }],
  23063: [
    { q: ["ult"], f: (s) => s.gagnePC() },
    { q: ["debut"], aura: true, sur: "equipe", d: 2, eff: { spdPct: [0.2, 0.4] } },
  ],
  23064: [
    { q: ["comi"], av: true, eff: { spdPct: [0.24, 0.4] } },
    { q: ["comi"], av: true, si: (s, u, x) => { const l = u.lcIdx; u.lcIdx = x.idx; return l !== undefined && l !== x.idx; }, eff: { elation: [0.4, 1] } },
    { q: ["vague"], f: (s) => s.gagnePC() },
    { q: ["comi"], f: (s, u) => { u.lcOndes = (u.lcOndes || 0) + 1; if (u.lcOndes % 3 === 0) s.gagnePC(); } },
  ],
  24005: [{ q: ["skill"], sur: "equipe", d: 3, eff: { dmg: [0.08, 0.16] } }],
  24006: [{ q: ["skill", "ult"], sur: "soutien", d: 2, eff: { elation: [0.12, 0.24] } }],
};

function paliersVit(u) { return Math.min(6, Math.max(0, Math.floor((u.spd - 100) / 10 + 1e-9))); }
/** 23021 : 4 PC rendus → Masque, cumuls remis à zéro. */
function flamme(u, n) { u.lcFlamme = (u.lcFlamme || 0) + n; if (u.lcFlamme < 4) return false; u.lcFlamme = 0; return true; }
/** 23056 : au début, puis à chaque 4e ATQ de suivi. */
function tenebres(u, x) { if (x.q === "debut") return true; u.lcTeneb = (u.lcTeneb || 0) + 1; if (u.lcTeneb < 4) return false; u.lcTeneb = 0; return true; }
/** 23022 : un cumul par type de DoT rencontré sur une cible, une fois par combat et par type. */
function prophetie(s, u, x) {
  const p = (u.prophetie ||= { vus: new Set(), neufs: 0 });
  p.neufs = 0;
  for (const k of ["wind", "phys", "fire", "light"]) if (!p.vus.has(k) && x.dot(k)) { p.vus.add(k); p.neufs += 1; }
  return p.neufs > 0;
}
/** 21032 : un des trois effets au hasard, jamais deux fois le même de suite. */
function tirage21032(s, u, x, sup) {
  const l = [["atkPct", [0.1, 0.2]], ["cd", [0.12, 0.24]], ["errPct", [0.06, 0.12]]].filter(([k]) => k !== u.lcTir);
  const [k, v] = l[Math.floor(s.rand() * l.length)];
  u.lcTir = k;
  poser(s, u, { sur: "equipe", famille: "21032", eff: { [k]: v } }, `21032.${k}`, sup, x);
}
/** 23052 : compétence du mnémesprit sur un allié → Vide, sur un ennemi → Vers ; les deux ensemble : +60 %. */
function videEtVers(s, u, x, sup) {
  const p = (u.lcHist ||= { vide: false, vers: false, a: 0, b: 0 });
  if (x.q === "memAllie") p.vide = true; else p.vers = true;
  const k = p.vide && p.vers ? 1 + V([0.6, 0.8], sup) : 1, a = p.vide ? V([0.1, 0.18], sup) * k : 0, b = p.vers ? V([0.16, 0.28], sup) * k : 0;
  s.effetGenerique(u, "vuln", a - p.a);
  for (const y of s.allies) s.effetGenerique(y, "cd", b - p.b);
  p.a = a; p.b = b;
}

const MALUS_SUR = new Set(["touches", "ennemis", "ennemi", "toucheHasard"]);
/** Bonus appliqué ou retiré : `k` fois la valeur. */
function appliquer(s, y, eff, sup, k) {
  if (!k) return;
  for (const [t, p] of Object.entries(eff)) {
    const v = V(p, sup) * k;
    if (t === "dgtRupture") y.dgtSubisRupt = (y.dgtSubisRupt || 0) + v;
    else s.effetGenerique(y, t === "vulnTous" ? "vuln" : t, v);
  }
}
function receveurs(s, u, sur, x) {
  if (!sur || sur === "soi") return [u];
  if (sur === "equipe") return s.allies;
  if (sur === "coequipiers") return s.allies.filter((y) => y !== u);
  if (sur === "invocateurs") return s.allies.filter((y) => x.invocation(y));
  const c = sur === "soutien" ? x.soutien(u) : x.cible;
  return c && s.allies.includes(c) ? [c] : [];
}
function retirer(s, y, cle, n = Infinity) {
  const b = y.etats && y.etats[cle];
  if (!b) return;
  const k = Math.min(n, b.n);
  for (const z of b.qui) { appliquer(s, z, b.def.eff, b.sup, -k); if (b.plein) appliquer(s, z, b.def.plein, b.sup, -1); }
  b.plein = false;
  b.n -= k;
  if (b.n <= 0) delete y.etats[cle];
}
function poser(s, u, def, cle, sup, x) {
  const d = x.q === "debut" && def.dDebut ? def.dDebut : def.d;
  if (MALUS_SUR.has(def.sur)) {
    let l = def.sur === "ennemis" ? x.ennemis() : def.sur === "ennemi" ? [x.e] : [...x.vises];
    l = l.filter((e) => e && e.alive);
    if (def.sur === "toucheHasard") { l = l.filter((e) => !(e.etatsC && e.etatsC[cle])); l = l.length ? [l[Math.floor(s.rand() * l.length)]] : []; }
    for (const e of l) {
      if (def.sansDoublon && e.etatsC && e.etatsC[cle]) continue;
      if (def.chance && !x.tirer(u, V(def.chance, sup), e)) continue;
      const b = ((e.etatsC ||= {})[cle] ||= { n: 0, def, sup, src: u });
      if (!b.n && def.eff.lent) x.ralentir(e, def.eff.lent);
      b.n = Math.min(def.n || 1, b.n + 1);
      b.tours = d ? d + (s.tourDe === e ? 1 : 0) : Infinity;
    }
    return;
  }
  if (def.famille) for (const y of s.allies) for (const k of Object.keys(y.etats || {})) if (y.etats[k].def.famille === def.famille && k !== cle) retirer(s, y, k);
  const cibles = receveurs(s, u, def.sur, x);
  for (const y of def.aura ? [u] : cibles) {
    const b = ((y.etats ||= {})[cle] ||= { n: 0, def, sup, src: u, qui: def.aura ? cibles : [y], plein: false });
    const p = typeof def.p === "function" ? def.p(u, x) : 1, n = Math.min(def.n || 1, b.n + p);
    for (const z of b.qui) appliquer(s, z, def.eff, sup, n - b.n);
    b.n = n;
    if (def.plein && n >= def.n && !b.plein) { b.plein = true; for (const z of b.qui) appliquer(s, z, def.plein, sup, 1); }
    b.fin = d ? (y.toursJoues || 0) + (def.dFixe ? d : s.tours(y, d)) : Infinity;
  }
}
/** Joue les états du porteur `u` pour le déclencheur x.q (`avant` : phase d'avant les coups ; indifférent hors capacités). */
export function etatDeclenche(s, u, x, avant = null) {
  if (!u || !u.lcEtats || !u.alive || u.enEtat) return;
  u.enEtat = true; // un soin ou une perte de PV causé par un état ne relance pas la chaîne
  try {
    for (const { id, sup } of u.lcEtats) ETATS[id].forEach((def, i) => {
      if (!def.q || !def.q.includes(x.q) || (avant !== null && !!def.av !== avant)) return;
      if (def.attaque && !(x.vises && x.vises.size)) return;
      const cle = `${id}.${i}`;
      if (def.une) { if ((u.lcUne ||= new Set()).has(cle)) return; u.lcUne.add(cle); }
      if (def.si && !def.si(s, u, x)) return;
      if (def.f) def.f(s, u, x, sup); else poser(s, u, def, cle, sup, x);
    });
  } finally { u.enEtat = false; }
}
/** Conditions lues au moment du coup : complète r ({ dmg, cr, cd, atk, ign }). */
export function etatsCond(s, u, x, r) {
  const lire = (l, equipe) => {
    for (const { id, sup } of l) for (const def of ETATS[id]) {
      if (!def.c || !!def.equipe !== equipe) continue;
      const k = def.c(s, u, x);
      if (k) for (const [t, p] of Object.entries(def.eff)) { const c = { dmg: "dmg", cr: "cr", cd: "cd", atkPct: "atk", defIgn: "ign", elation: "elation" }[t]; r[c] = (r[c] || 0) + V(p, sup) * k; }
    }
  };
  if (u.lcEtats) lire(u.lcEtats, false);
  for (const y of s.allies) if (y.lcEtats && y.alive) lire(y.lcEtats, true);
}
/** Retraits liés à une attaque qui vient de finir. */
export function etatsFinAttaque(s, u, kind, coups = true) {
  for (const [k, b] of Object.entries(u.etats || {})) if ((b.def.fin === "attaque" && coups) || b.def.fin === kind || (b.def.fin === "capacite" && kind !== "aha")) retirer(s, u, k);
}
/** Fin du tour de `u`, toursJoues déjà avancé. */
export function etatsFinTour(s, u) {
  for (const y of s.allies) for (const [k, b] of Object.entries(y.etats || {})) if (b.def.fin === "tour") retirer(s, y, k);
  for (const [k, b] of Object.entries(u.etats || {})) {
    if (b.fin <= u.toursJoues) retirer(s, u, k);
    else if (b.def.fin === "moins1") retirer(s, u, k, 1);
  }
}
export function etatsMemParti(s, u) { for (const [k, b] of Object.entries(u.etats || {})) if (b.def.fin === "memParti") retirer(s, u, k); }
/** Malus posés par les cônes sur un ennemi : somme d'une grandeur, vue par l'attaquant `u`. */
export function etatEnnemi(e, t, u = null) {
  let v = 0;
  for (const b of Object.values(e.etatsC || {})) if (b.def.eff[t] !== undefined && (t !== "cdPorteur" || b.src === u)) v += V(b.def.eff[t], b.sup) * b.n;
  return v;
}
export const nbEtatsEnnemi = (e) => (e.etatsC ? Object.keys(e.etatsC).length : 0);
/** Fin du tour de l'ennemi. */
export function etatsTourEnnemi(e, rendreVit) {
  for (const [k, b] of Object.entries(e.etatsC || {})) if ((b.tours -= 1) <= 0) { if (b.def.eff.lent) rendreVit(e, b.def.eff.lent); delete e.etatsC[k]; }
}
