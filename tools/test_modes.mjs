/**
 * test_modes.mjs — les modes de fin de jeu sur les vrais niveaux : chaque mode se simule,
 * la recherche rend des équipes sans perso en double, la difficulté Stellaire ajoute le nœud.
 */
import { readFileSync } from "node:fs";
import { meilleuresEquipes, moitiesDe, simulerMoitie, vaguesDe, journaliser, noteMoitie, seJoueALaMain, FEVER_CLES } from "../assets/js/domain/sim/modes.js";
import { tirePorteur, TIRAGE_DIMANCHE, TIRAGE_TINGYUN, TIRAGE_SPARKLE, maitreMarch, siDgt, dotPersoDe, passeEtat, explosionDe, armureGuerreDe, PRIO_ULT, ultSoinRetenu, Rencontre, reservePC, Battle, effetsBraises, remplirJauges, reverbApresAttaque, allieBloque, phCalcinContre, phRetientCalamite, phAttendRobin, phBossRompu, phFondation, ennemisCalamite, KITS_SIMULES, robinAttend } from "../assets/js/domain/sim/battle.js";
import { equipePourSim } from "../assets/js/domain/sim/profils.js";
import { creerEtat, preparer, suivre } from "../assets/js/domain/sim/ia-ennemi.js";
import { compteExemple } from "./compte-exemple.mjs";
const R = new URL("..", import.meta.url).pathname;
const D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: D("calage"), ia: D("ia") };
const compte = compteExemple();
// Vivier de la recherche : assez de persos pour les 5 équipes d'un mode, assez peu pour qu'elle reste courte.
const VIVIER = "castorice rmc tribbie luocha sunday ruanmei robin aventurine gallagher feixiao acheron jiaoqiu blackswan pela theherta himeko aha phainon kafka danhengpermansorterrae hysilens bronya silverwolflv999 yaoguang fuxuan lingsha hyacine dahlia".split(" ").filter((id) => compte.personnages[id]);
const vivier = Object.fromEntries(VIVIER.map((id) => [id, compte.personnages[id]]));
let ko = 0;
const verif = (ok, msg) => { console.log(`${ok ? "ok " : "KO "} ${msg}`); if (!ok) ko += 1; };
const team = [{ kit: "kafka", st: {} }, { kit: "blackswan", st: {} }, { kit: "ruanmei", st: {} }, { kit: "luocha", st: {} }];
for (const mode of ["chaos", "fiction", "ombre", "arbitrage"]) {
  const S = D(mode);
  const s = S[S.length - 1];
  const nivs = s.etages || s.niveaux;
  const niv = nivs.filter((x) => x.etage !== 99).slice(-1)[0];
  const parts = moitiesDe(mode, s, niv, "normal");
  const r = simulerMoitie(team, mode, parts[0].niv, parts[0].moitie, DATA, 2, 1);
  verif(Number.isFinite(r.cycles.med) && Number.isFinite(r.points.med), `${mode} : une moitié se simule (${r.cycles.med} cycles, ${r.points.med} points)`);
  const st = moitiesDe(mode, s, niv, "stellaire");
  verif(st.length >= parts.length, `${mode} : Stellaire ≥ Normale (${parts.length} → ${st.length})`);
  const m = meilleuresEquipes({ mode, saison: s, niv, personnages: vivier, DATA, budget: 12, nFinal: 2 });
  const tous = m.equipes.flatMap((e) => e.membres);
  verif(m.equipes.length === parts.length && new Set(tous).size === tous.length, `${mode} : ${m.equipes.length} équipe(s) distincte(s)`);
}
const salle = D("chaos").find((x) => x.id === 100);
verif(salle && salle.etages.length === 15, "Salle de l'oubli : 15 niveaux de Belobog");
verif(D("chaos").find((x) => x.id === 900).etages.length >= 6, "Salle de l'oubli : niveaux du Xianzhou");
{
  // Fiction pure, vague 1 : 20 morts × 5 % vident l'Agrégat fictif (un reste d'arrondi de 2e-11 PV exigeait un 21e mort avant la 1.127.0).
  const s = D("fiction").find((x) => x.id === 2028), n = s.etages.find((e) => e.etage === 4);
  const p = moitiesDe("fiction", s, n, "stellaire")[0];
  const { team } = equipePourSim(["castorice", "rmc", "tribbie", "luocha"], compte.personnages);
  const j = [];
  journaliser(j);
  simulerMoitie(team, "fiction", { ...p.niv, fever: { buff: "fan" } }, p.moitie, DATA, 1, 1);
  journaliser(null);
  const l = (j[0] || []).map((x) => (typeof x === "string" ? x : JSON.stringify(x)));
  const fin = l.findIndex((x) => x.includes("Agrégat fictif vaincu"));
  const morts = l.slice(0, fin).filter((x) => / vaincu/.test(x)).length;
  verif(fin > 0 && morts === 20, `Fiction, vague 1 : l'Agrégat tombe au 20e ennemi vaincu (${morts})`);
}
{
  // Rives enivrantes : seuils sur l'ATQ du moment (MRelic_322_Main, OnAbilityPropertyChange Attack), pas sur celle du panneau.
  const v = [2399, 2400, 3599, 3600].map((atk) => dotPersoDe({ revelry: true, atk }));
  verif(v.join() === "0,0.12,0.12,0.24", `Rives enivrantes : DoT selon l'ATQ en combat (${v.join(" / ")})`);
}
{
  // Chevalier d'argent : MonsterSkillConfig.DelayRatio (Balayage de la lance 1,6) → 2e invocation à 72,2 × (0,2 + 1,6) = 130 AV ; pas de partage des DGT.
  const s = D("ombre").find((x) => x.id === 3022), n = s.etages.filter((e) => e.etage !== 99).slice(-1)[0];
  const p = moitiesDe("ombre", s, n, "stellaire")[2];
  const { team } = equipePourSim(["hysilens", "kafka", "ruanmei", "danhengpermansorterrae"], compte.personnages);
  const j = [];
  journaliser(j);
  simulerMoitie(team, "ombre", p.niv, p.moitie, { ...DATA, corruption: D("corruption"), boss: D("boss") }, 1, 1, "genie");
  journaliser(null);
  const inv = (j[0] || []).filter((x) => /invoquée/.test(x)).map((x) => parseInt(x, 10));
  verif(inv[0] === 14 && inv[1] === 130, `Chevalier d'argent : invocations à ${inv.slice(0, 2).join(" et ")} AV (attendu 14 et 130)`);
}
{
  // Résistance propre aux états (MonsterConfig.DebuffResist) : le Chevalier (STAT_CTRL 1) ne peut être ni gelé, ni intriqué, ni emprisonné ; il peut brûler.
  const d = Object.values(DATA.ennemis).find((x) => x.id === 302401304);
  const v = ["ice", "quantum", "imag", "fire", "phys"].map((el) => passeEtat({ d }, el));
  verif(v.join() === "0,0,0,1,1", `Chevalier d'argent : insensible aux contrôles (${v.join(" / ")})`);
}
{
  // Malus ennemis lus dans ConfigAbility (tools/extraire_malus.py) : valeurs reliées à leur paramètre, jamais devinées par l'ordre.
  const c = DATA.capacites, m = (id) => (c[id].malus || [])[0] || {};
  verif(m("102301001").chance === 1 && m("102301001").tours === 3 && m("102301001").v === 0.5, "Malus : Brûlure du Rôdeur brûlant 100 %, 3 tours, 50 % d'ATQ");
  verif(m("202205001").type === "choc" && m("202205001").v === 1.5, "Malus : Choc à 150 % d'ATQ (et non une chance de 150 %)");
  verif(m("801301005").type === "entrave" && m("801301005").retard === 0.5, "Malus : Enchevêtrement du Piétineur, action retardée de 50 %");
  verif(m("203201001").type === "saign" && m("203201001").plaf === 5, "Malus : Saignement plafonné à 5 × ATQ");
  // Probabilité d'application des ennemis (HardLevelGroup.StatusProbability) : 32 % au niveau 90.
  const u = { name: "x", resEff: 0.4, buffs: {} }, faux = { get: () => null, has: () => false, g: {}, enc: { champ: [{ niv: 90 }] }, tir: 0, rand() { return this.tir; } };
  const pose = (tir) => { faux.tir = tir; return Battle.prototype.malusAllie.call(faux, u, { chance: 1 }); };
  verif(pose(0.79) && !pose(0.8), "Malus : chance 100 % × 1,32 × (1 − 40 % de RÉS) = 79,2 %");
  verif(DATA.ia["Monster_XP_Elite01_01_AI.json"].etats.some((r) => r.quand === "Skill02" && r.def.Phase_Flag === 2), "IA : Point de congélation posé par Absorption du givre");
}
{
  // Effets ennemis lus dans ConfigAbility (tools/extraire_effets.py), au lieu du texte français.
  const f = (id) => DATA.capacites[id].effets || [];
  verif(f("102201001").some((x) => x.op === "action" && x.v === 0.5 && x.sur === "AbilityTargetEntity"), "Effets : Écrasement givrant retarde la cible de 50 %");
  verif(f("501305205").filter((x) => /Resistance/.test(x.prop)).map((x) => `${x.prop} ${x.v}`).join() === "FireResistanceDelta -0.6", "Effets : Braziécarlate ne perd que sa RÉS au feu");
  verif(f("101401004").some((x) => x.prop === "DefenceAddedRatio" && x.v < 0 && x.sur === "AllEnemy"), "Effets : Bombardement efficace réduit la DÉF de l'équipe");
  verif(DATA.capacites["300305001"].malus.every((x) => x.choix), "Malus : Sang versé pose Faille du vent ou Choc, pas les deux");
}
{
  // Gel posé par un personnage : l'ennemi perd son tour (avant la 1.174.0, il était noté sans jamais agir en mode réel) ; DoT refusé par un ennemi insensible.
  const j = [];
  journaliser(j);
  const s = D("chaos").find((x) => x.id === 1037), p = moitiesDe("chaos", s, s.etages[7], "normal")[0];
  simulerMoitie(["gepard", "march7p", "yanqing", "luocha"].map((kit) => ({ kit, st: {} })), "chaos", p.niv, p.moitie, DATA, 3, 1);
  journaliser(null);
  const gels = j.flat().filter((x) => /gelé par (gepard|march7p|yanqing) : tour perdu/.test(x)).length;
  verif(gels > 0, `Gel posé par un personnage : ${gels} tours ennemis perdus`);
  const enc = { d: Object.values(DATA.ennemis).find((x) => x.nom === "Engeance de flammes") };
  verif(passeEtat(enc, "fire") === 0 && passeEtat(enc, "light") === 1, "Engeance de flammes : insensible à la Brûlure, pas au Choc");
}
{
  // Effets de mort et Armure de guerre : paramètres lus dans les capacités du jeu.
  const enc = { cfg: { capacites: DATA.capacites } };
  const ennemi = (nom) => ({ d: Object.values(DATA.ennemis).find((x) => x.nom === nom) });
  const ex = explosionDe(ennemi("Poisson-dragon illuminé"), DATA.capacites);
  verif(!!ex, "Poisson-dragon illuminé : explosion au coup fatal");
  verif(!explosionDe(ennemi("Lectueuse"), DATA.capacites), "Lectueuse : pas d'explosion au coup fatal");
  const g = armureGuerreDe(enc, ennemi("Hoplite de la fureur divine"));
  verif(g && [g.max, g.retard, g.reduc, g.apres, g.energie, g.dgt].join() === "3,0.3,0.1,0.1,0.06,0.3", "Hoplite : Armure de guerre à 3 cumuls, 30 % des PV max à la destruction");
}
{
  // Auto-combat : ordre des ultimes (AIUltraSkillPriority) et ultimes de soin gardés jusqu'à 50 % de PV (Ultra_*_TeamHPCheck).
  const o = ["acheron", "robin", "tribbie", "kafka", "hysilens"].sort((a, b) => PRIO_ULT[b] - PRIO_ULT[a]);
  verif(o.join() === "tribbie,robin,hysilens,kafka,acheron", `Ordre des ultimes : ${o.join(" > ")}`);
  const s = (hp) => ({ enc: {}, has: () => false, allies: [{ alive: true, hp, over: 0, max: 100 }] });
  verif(ultSoinRetenu(s(51), { name: "gallagher" }) && !ultSoinRetenu(s(50), { name: "gallagher" }), "Gallagher : ultime gardé au-dessus de 50 % de PV");
}
{
  // Phaénon à la main : la Calamité est retenue quand l'ennemi principal (et lui seul) est en Rupture ; jamais en auto-combat.
  const boss = { d: { rang: "LittleBoss" }, max: 10, broken: true }, sbire = { d: { rang: "MinionLv2" }, max: 99, broken: false };
  const s = { enc: { vivants: () => [sbire, boss] } };
  verif(phBossRompu(s, { main: true }) === boss, "Phaénon à la main : boss en Rupture reconnu");
  verif(phBossRompu(s, {}) === null, "Phaénon en auto-combat : Calamité permise sur un boss en Rupture");
  boss.broken = false; sbire.broken = true;
  verif(phBossRompu(s, { main: true }) === null, "Phaénon à la main : un sbire en Rupture ne retient pas la Calamité");
}
{
  // Robin à la main : l'ultime attend que chaque autre allié ait joué ; un allié en Retrait n'est pas attendu.
  const rob = { name: "robin", alive: true, main: true, av: 50 }, x = { alive: true, av: 10, aJoue: true }, y = { alive: true, av: 90 };
  const s = { enc: {}, allies: [rob, x, y], extra: [], enUlts: true, rand: () => 0.1 }; // 0,1 : tirage « sans attendre Dimanche »
  verif(robinAttend(s, rob) === true, "Robin à la main : attend le dernier allié");
  y.aJoue = true; verif(robinAttend(s, rob) === false, "Robin à la main : ultime une fois que tous ont joué");
  y.aJoue = false; y.parti = true; verif(robinAttend(s, rob) === false, "Robin à la main : allié en Retrait non attendu");
  // Vidéo du 2026-12-26 : Dimanche n'est pas attendu quand il peut lancer sa compétence (un seul PC suffit si le Béatifié est actif).
  y.parti = false; y.name = "sunday"; Object.assign(s, { sp: 1, g: { beat: 1 }, peutPC: () => s.sp >= 1 });
  verif(robinAttend(s, rob) === false, "Robin à la main : Dimanche prêt à lancer sa compétence, pas attendu");
  s.g.beat = 0; verif(robinAttend(s, rob) === false, "Dimanche, un seul PC sans Béatifié : compétence (vidéo du 2026-12-27)");
  s.sp = 0; verif(robinAttend(s, rob) === true, "Robin à la main : Dimanche sans PC pour sa compétence, attendu");
  // L'autre tirage (une chance sur deux) : Dimanche est attendu même prêt à lancer sa compétence, comme le joueur le décrit.
  Object.assign(s, { sp: 1, g: { beat: 1 }, rand: () => 0.9 }); rob.sansDimanche = undefined;
  verif(robinAttend(s, rob) === true, "Robin à la main : l'autre tirage attend Dimanche");
}
{
  // Fondation copiée par le Coup de main : même nombre de frappes, aucun Fléau consommé (vidéo du 2026-12-26 : 6 → 2, copie comprise).
  const s = { g: {}, enc: null, pool: 0, choice: (l) => l[0], coups: 0, hit() { this.coups += 1; return 1; } }, a = { name: "phainon", atk: 1000, eid: 0, fleaux: 6 };
  phFondation(s, a); const n1 = s.coups;
  s.cerCopie = true; phFondation(s, a);
  verif(a.fleaux === 2 && n1 === 17 && s.coups === 34, `Fondation copiée : pleine puissance, sans Fléau (${a.fleaux} Fléaux, ${s.coups} frappes)`);
}
{
  // Ultime de Robin : tous à 0, dans l'ordre où ils allaient jouer (barre d'action de la vidéo : 10, 56, 64).
  const s = { g: {}, enc: null, allies: [], extra: [], say() {}, has: () => false, get: () => null, apresUlt() {}, vidi() {} };
  const rob = { name: "robin", batk: 1, energy: 0, ecost: 160, eid: 0 };
  const al = [["phainon", 64], ["sunday", 10], ["cerydra", 56]].map(([name, av]) => ({ name, av, alive: true, buffs: {} }));
  s.allies = [al[0], rob, al[1], al[2]];
  try { KITS_SIMULES.robin.ult(s, rob, true); } catch { /* suite de l'ultime : hors du test */ }
  verif(al.every((x) => x.av === 0) && [...al].sort((x, y) => y.avRang - x.avRang).map((x) => x.name).join() === "sunday,cerydra,phainon", "Ultime de Robin : ordre d'action conservé");
}
{
  // Calamité : un ennemi non sélectionnable (Chevalier d'argent en charge) n'est pas avancé.
  const boss = { inselectable: true }, statue = {};
  verif(ennemisCalamite({ enc: { vivants: () => [boss, statue] } }).join() === [statue].join() && ennemisCalamite({ enc: { vivants: () => [boss, statue] } })[0] === statue, "Calamité : l'ennemi en charge n'agit pas");
  // Coup fatal annulé (Cocon lunaire) : pas de Râle d'agonie (DGT à 10 %) hors du Guide.
  const lose = (guide) => {
    const s = Object.assign(Object.create(Battle.prototype), { g: {}, P: {}, allies: [], extra: [], enc: { guide, vivants: () => [], champ: [] }, nw: null, coupFatal: (x) => { x.hp = 50; }, get: () => null, has: () => false });
    const a = { name: "x", hp: 100, max: 100, over: 0, buffs: {}, alive: true, st: {} };
    try { s.lose(a, 500); } catch { /* suite : hors du test */ }
    return a.over;
  };
  verif(lose(false) === 0 && lose(true) > 0, `Râle d'agonie seulement chez le Guide (${lose(false)}, ${lose(true)})`);
}
{
  // Arbitrage : 6 cycles écoulés permis → 300 + 6 × 100 = 900 AV.
  const s = D("arbitrage").find((x) => x.id === 11), n = s.niveaux.find((x) => x.id === 1103);
  const p = moitiesDe("arbitrage", s, n, "normal")[0];
  const { team } = equipePourSim(["phainon", "robin", "danhengpermansorterrae", "sunday"], compte.personnages);
  const r = simulerMoitie(team, "arbitrage", p.niv, p.moitie, { ...DATA, corruption: D("corruption"), boss: D("boss") }, 1, 1);
  verif(r.av.limite === 900, `Arbitrage : limite de 900 AV (${r.av.limite})`);
}
{
  // Renforts : capacité insérée (InfiniteWave_SummonMonster) → hors d'atteinte jusqu'à la fin de l'attaque en cours.
  const e = { alive: true, spd: 100, d: {}, max: 1, hp: 1 };
  const enc = Object.assign(Object.create(Rencontre.prototype), { champ: [], file: [e], mode: "fiction", iVague: 0, cible: null });
  enc.remplir();
  const pendant = enc.vivants().length;
  enc.verrou = true; enc.arrivees();
  verif(enc.vivants().length === 0, "Renforts : bloqués entre deux Souffles d'Aile du néant");
  enc.verrou = false; enc.arrivees();
  verif(pendant === 0 && enc.vivants().length === 1, "Renforts : ciblables seulement après l'attaque en cours");
}
{
  // Auto-combat : PC gardés pour Archer, Rin (jusqu'à 7 PC) et pour la Matrice de Fu Xuan (dernier PC ; `fxRelance` = Matrice à son dernier tour).
  const s = (noms, sp, matrice = 0) => ({ sp, g: { matrice }, get: (n) => (noms.includes(n) ? { name: n, alive: true, traces: {}, fxRelance: matrice === 1 } : null) });
  const u = (name, voie = "Mage") => ({ name, voie });
  verif(reservePC(s(["archer"], 6), u("kafka")) && !reservePC(s(["archer"], 7), u("kafka")), "Archer : les autres gardent les PC sous 7");
  verif(!reservePC(s(["archer"], 3), u("gallagher")) && !reservePC(s(["archer"], 3), u("aventurine", "Knight")) && !reservePC(s(["archer"], 3), u("archer")), "Archer : soigneurs et Préservation exemptés");
  verif(reservePC(s(["fuxuan"], 1, 1), u("kafka")) && !reservePC(s(["fuxuan"], 2, 1), u("kafka")) && !reservePC(s(["fuxuan"], 1, 2), u("kafka")), "Fu Xuan : dernier PC gardé au dernier tour de Matrice");
}
{
  // Ultimes : B part et recharge A, placé avant lui ; A doit partir sans attendre l'action suivante, puis la boucle s'arrête.
  const partis = [];
  const A = { energy: 90, alive: true }, B = { energy: 100, alive: true };
  const s = Object.create(Battle.prototype);
  Object.assign(s, { g: {}, allies: [A, B], enc: null, passeUlts() { for (const x of [A, B]) if (x.energy >= 100) { partis.push(x === A ? "A" : "B"); x.energy = 5; if (x === B) A.energy += 10; } } });
  s.ultsPrets();
  verif(partis.join("") === "BA", "Ultimes : un ultime rechargé par un autre part aussitôt");
}
{
  // Morts à effet : l'Ascendante se divise en 2 Préludes puis 2 Omegas (jamais plus de 5 unités) ; le Soldat frappé par le mara revient une fois à 50 %.
  const enc = () => Object.assign(Object.create(Rencontre.prototype), {
    champ: [], file: [], cfg: DATA, mode: "chaos", iVague: 0,
    s: { say() {}, dots: {}, elation: [] },
  });
  const cleA = Object.keys(DATA.ennemis).find((k) => k.startsWith("5023010@95."));
  const e1 = enc();
  const grande = e1.creer({ d: DATA.ennemis[cleA], cle: cleA });
  e1.champ.push(grande); grande.alive = false; e1.diviser(grande);
  const [a, b] = e1.champ.filter((x) => x.alive);
  verif(e1.champ.filter((x) => x.alive).length === 2 && a.nom.endsWith("Prélude") && Math.abs(a.hp / a.max - 0.85) < 1e-9 && Math.abs(a.tough / a.toughMax - 0.857) < 1e-9 && b.frais, "Ascendante de la joie : 2 Préludes à 85 % des PV");
  a.alive = false; e1.diviser(a); b.alive = false; e1.diviser(b);
  const om = e1.champ.filter((x) => x.alive);
  verif(om.length === 4 && om.every((x) => x.nom.endsWith("Omega") && Math.abs(x.hp / x.max - 0.66) < 1e-9), "Ascendante de la joie : 4 Omegas à 66 % des PV");
  om[0].alive = false; e1.diviser(om[0]);
  verif(e1.champ.filter((x) => x.alive).length === 3, "Ascendante de la joie : Omega ne se divise pas");
  const cleM = Object.keys(DATA.ennemis).find((k) => k.startsWith("2022010@95."));
  const e2 = enc();
  const mara = e2.creer({ d: DATA.ennemis[cleM], cle: cleM });
  mara.hp = 0;
  const cleC = Object.keys(DATA.ennemis).find((k) => k.startsWith("3012020@95."));
  const cc = e2.creer({ d: DATA.ennemis[cleC], cle: cleC });
  verif(cc.reducHorsRupture === 0.6 && cc.ruptureSpeciale.vuln === 0.5 && cc.ruptureSpeciale.retard === 0.75, "Crève-cœur : Sauvegarde (−60 % hors Rupture, +50 % en Rupture)");
  verif(e2.rejuvenation(mara) && mara.hp === mara.max * 0.5 && !e2.rejuvenation(mara), "Soldat frappé par le mara : revient une seule fois, à 50 % des PV");
}
{
  // Pollux (Chaos 1035) : bras à PV partagés, DGT −90 % au départ, Bulle de désespoir, Parfum de mort, phase 2.
  const cle = Object.keys(DATA.ennemis).find((k) => k.startsWith("4014030@95."));
  const a = { name: "kafka", alive: true, hp: 400, max: 1000 };
  const enc = Object.assign(Object.create(Rencontre.prototype), {
    champ: [], file: [], cfg: DATA, mode: "chaos", iVague: 0,
    s: { t: 0, say() {}, dots: {}, elation: [], allies: [a], cibles: () => [a], heal(x, v) { x.hp = Math.min(x.max, x.hp + v); }, has: () => false, get: () => null },
  });
  enc.s.enc = enc;
  enc.cleAction = () => "test";
  enc.file.push(enc.creer({ d: DATA.ennemis[cle], cle }));
  enc.remplir(true);
  const p = enc.champ.find((x) => x.px);
  verif(enc.champ.length === 3 && enc.champ[1] === p && enc.champ.every((x) => x === p || x.partageAvec === p) && p.px.reduc === 0.9, "Pollux : un bras de chaque côté, DGT subis −90 %");
  enc.blesser(enc.champ[0], 1000);
  verif(Math.abs(p.max - p.hp - 1000) < 1e-6, "Pollux : PV partagés avec ses bras");
  p.px.parfum = true; p.px.reduc = 0; p.px.barre = p.px.barreMax = 0.65 * p.max;
  const hp = p.hp;
  enc.blesser(p, 0.65 * p.max);
  for (const f of enc.differe.splice(0)) f(); // fin de l'action
  verif(!p.px.parfum && Math.abs((hp - p.hp) / p.max - 0.77) < 1e-6 && a.hp === a.max, "Pollux : jauge vidée = −12 % des PV max et équipe soignée");
  enc.blesser(p, p.hp + 1);
  verif(p.phase === 2 && p.px.reduc === 0.9 && p.av === 0, "Pollux : phase 2, réduction rétablie, agit aussitôt");
}
{
  // Multiplicateurs lus dans les capacités du jeu (tools/extraire_degats.py).
  const c = Object.values(DATA.capacites);
  const de = (nom, cle) => c.filter((x) => x.nom === nom && x.cle === cle && x.params.length);
  verif(de("Tempête de glace", "Skill06").every((x) => x.mult === x.params[2]) && de("Massacre", "Skill01").some((x) => x.adj === x.params[0]), "Attaques ennemies : multiplicateurs et cibles adjacentes du jeu");
  verif(de("Sourire joyeux", "Skill02").every((x) => x.coups === 4 && x.mult === x.params[0]), "Ascendante de la joie : quatre coups");
}
{
  // Guide de la putréfaction (Ombre) : mêmes bras que Pollux, Rupture forcée quand le bouclier du Parfum est vide.
  const cle = Object.keys(DATA.ennemis).find((k) => k.startsWith("401403604@"));
  const a = { name: "kafka", alive: true, hp: 1000, max: 1000, over: 0 };
  const enc = Object.assign(Object.create(Rencontre.prototype), {
    champ: [], file: [], cfg: { ...DATA, inebranlable: true }, mode: "ombre", iVague: 0,
    s: { t: 0, say() {}, dots: {}, elation: [], allies: [a], cibles: () => [a], heal() {}, has: () => false, get: () => null },
  });
  enc.s.enc = enc;
  let action = 1;
  enc.cleAction = () => action;
  enc.braises = { ults: false };
  enc.file.push(enc.creer({ d: DATA.ennemis[cle], cle }));
  enc.remplir(true);
  const g = enc.champ.find((x) => x.px);
  const bras = enc.champ.filter((x) => x.partageAvec === g);
  verif(bras.length === 2 && g.px.reduc === 0.9 && g.px.protege && g.faibles.size === 0, "Guide : deux bras, DGT subis −90 %, robustesse protégée, aucune faiblesse");
  enc.casser(bras[0], null, null);
  verif(g.toughMax - g.tough === 70 && Math.abs((g.max - g.hp) / g.max - 0.03) < 1e-6 && bras[0].propres.every((x) => g.faibles.has(x)), "Guide : bras brisé = −70 de robustesse, −3 % des PV max, faiblesses partagées");
  g.px.parfum = true; g.px.reduc = 0; g.px.protege = false; g.px.barre = g.px.barreMax = 0.3 * g.max;
  enc.blesser(g, 0.3 * g.max);
  verif(!g.broken && !!g.px.brise, "Guide : bouclier vidé, Rupture à la fin de l'attaque");
  action = 2;
  enc.blesser(g, 1);
  verif(g.broken && bras.every((m) => m.broken) && Math.abs((g.max - g.hp) / g.max - 0.48) < 1e-6, "Guide : Rupture forcée avec ses bras, −15 % des PV max");
}
{
  // Règles communes aux boss de l'Ombre : Rupture à 150 % de jauge, Frénésie douce (400 AV puis tous les 200, +10 %, 4 cumuls).
  const cle = Object.keys(DATA.ennemis).find((k) => k.startsWith("501402404@"));
  const enc = Object.assign(Object.create(Rencontre.prototype), {
    champ: [], file: [], cfg: { ...DATA, inebranlable: true }, mode: "ombre", iVague: 0, braises: { ults: false },
    s: { t: 0, say() {}, dots: {}, elation: [], allies: [], cibles: () => [], heal() {}, has: () => false, get: () => null },
  });
  enc.s.enc = enc;
  enc.file.push(enc.creer({ d: DATA.ennemis[cle], cle }));
  enc.remplir(true);
  const b = enc.exOmbre && enc.exOmbre.boss;
  verif(b && enc.exOmbre.frenesie.join() === "40,20,4,0.1", "Ombre : Frénésie douce lue pour le Conducteur martyr");
  b.av = 0;
  enc.casser(b, null, null);
  verif(Math.abs(b.av - 150) < 1e-6, "Ombre : boss en Rupture repoussé à 150 AV (SetActionDelay Value 1,5)");
}
{
  // Corrosion (RallyHP_V2) : moitié des PV perdus récupérable, 20 % de l'écart par cible touchée, puis Renouveau (+50 %).
  const caps = Object.values(DATA.capacites);
  verif(caps.some((c) => c.nom === "Tenailles de sang impur" && c.corr && c.corr.join() === "0.5,0.2,0,0.5"), "Corrosion : paramètres lus dans les capacités");
  const a = { name: "x", hp: 400, max: 1000 };
  Battle.prototype.corroder.call({}, a, 0.8, [0.5, 0.2, 0, 0.5]);
  verif(Math.abs(a.rally.r - 0.6) < 1e-9, "Corrosion : PV 80 % → 40 %, récupérables jusqu'à 60 %");
  a.hp = 200;
  Battle.prototype.corroder.call({}, a, 0.4, [0.5, 0.2, 0, 0.5]);
  verif(Math.abs(a.rally.r - 0.5) < 1e-9, "Corrosion : nouveau coup, plafond réduit de la moitié des PV perdus");
}
{
  // Braises destructrices : la Rupture remplit les jauges (MaxSP − CurrentSP), elle n'offre pas un ultime en plus de l'énergie acquise.
  const s = { allies: [{ name: "tribbie", alive: true, energy: 40, ecost: 120 }, { name: "acheron", alive: true, energy: null, stacks: 3 }, { name: "luocha", alive: false, energy: 10, ecost: 100 }], g: { newbud: 0 }, say() {} };
  remplirJauges(s);
  verif(s.allies.map((a) => a.energy ?? a.stacks).join() === "120,9,10", "Braises : jauges d'ultime remplies, pas d'ultime gratuit");
  for (const x of JSON.parse(readFileSync(new URL("../data/modes/ombre.json", import.meta.url)))) {
    const bt = x.etages.map((e) => (e.buff ? e.buff.texte : "")).find((y) => /Protection inébranlable/.test(y));
    const f = effetsBraises(bt);
    verif(f.ults || f.pc || f.avance || f.pv, `Braises ${x.id} : ${Object.keys(f).filter((k) => f[k]).join(", ")}`);
  }
}
{
  // Réverbération (MCommon_Unstable → MCommon_Shake) : posée par Conjuration, muée par l'attaque suivante, action retardée de 70 %, ultime bloqué, Envoyée verrouillée.
  const a = { name: "x", alive: true, spd: 100, av: 0, buffs: {}, malus: [] };
  const e = { nom: "Envoyée spectrale aurumaton", alive: true, d: { ia: "Monster_W2_Valkyrie02_00_AI.json" } };
  const s = Object.assign(Object.create(Battle.prototype), { rand: () => 0, say() {}, get: () => null, has: () => false, cibles: () => [a], g: {}, globaux: {}, enc: { champ: [e] } });
  reverbApresAttaque(s, { nom: "y", d: {} }, { nom: "Conjuration", cle: "Skill02", params: [3.6, 0.7, 2] }, [a]);
  verif(a.malus.length === 1 && a.malus[0].type === "reverb" && !allieBloque(a) && a.av === 0, "Réverbération posée, sans effet immédiat");
  reverbApresAttaque(s, { nom: "y", d: {} }, { nom: "autre", cle: "Skill01", params: [1] }, [a]);
  verif(a.malus.length === 1 && a.malus[0].type === "forteReverb" && allieBloque(a) && Math.abs(a.av - 70) < 1e-9, "Forte réverbération : action retardée de 70 %, ultime bloqué");
  verif(e.verrou === a && e.iaMods.size === 1, "Mandat spirituel : l'Envoyée verrouille la cible");
}
{
  // Ellen et Astra Yao (4.8) : Connexion n° 0, Morsures, bonus d'ATQ additionnés.
  const st = (o) => ({ hp: 20000, atk: 3000, df: 3000, spd: 110, cr: 1, cd: 1, dmg: 0, brk: 0, err: 0, heal: 0, ehr: 0, elation: 0, batk: 700, bdef: 500, bhp: 1200, effets: [], ...o });
  const eq = (noms, ee = 0) => noms.map((k) => ({ kit: k, id: k, st: st({ eidolon: k === "ellen" ? ee : 0 }) }));
  const ch = D("chaos").find((x) => String(x.id) === "1037"), part = moitiesDe("chaos", ch, ch.etages.find((x) => x.etage === 12), "stellaire")[0];
  const jeu = (noms, ee) => { const j = []; journaliser(j); simulerMoitie(eq(noms, ee), "chaos", part.niv, part.moitie, DATA48, 1, 1); journaliser(null); return j[0].join("\n"); };
  const DATA48 = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 1, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const duo = jeu(["ellen", "astrayao", "robin", "luocha"]);
  verif(/Ellen : ultime[^\n]*\n[^]*?Connexion n° 0\)[^]*?Doux menuet/.test(duo), "Ultime d'Ellen : Plongée puis Doux menuet (Connexion n° 0)");
  verif(/Astra Yao : ultime[^]*?Cadence en cascade \(Connexion[^]*?Mâchoire tranchante \(Connexion/.test(duo), "Ultime d'Astra Yao : Cadence puis Mâchoire tranchante (Connexion n° 0)");
  verif(!/Connexion/.test(jeu(["ellen", "tribbie", "robin", "luocha"])), "Sans Astra Yao : pas de Connexion n° 0");
  verif(!/\((?:[7-9]|1\d) Morsures\)/.test(jeu(["ellen", "astrayao", "robin", "luocha"], 6)), "Morsures : 6 au plus, même à E6");
}
{
  // 100 combats : minimum, médiane, maximum et part des combats qui donnent toutes les étoiles.
  const { bilanEssais } = await import("../assets/js/domain/sim/modes.js");
  const n = (cycles, victoire = true, ko = 0) => ({ cycles, points: 0, victoire, ko });
  const obj = [{ type: "restants", valeur: 20 }, { type: "restants", valeur: 10 }, { type: "ko", valeur: null }];
  const b = bilanEssais("chaos", obj, [[n(4), n(5), n(6), n(4)], [n(4), n(6), n(5), n(4, true, 1)]], 30);
  verif(b.n === 4 && b.min === 8 && b.max === 11, "100 combats : minimum et maximum de l'étage entier");
  verif(b.repartition.reduce((x, y) => x + y, 0) === 1 && b.etoilesMax === b.repartition[3], "100 combats : la répartition des étoiles fait 100 %");
  verif(b.etoilesMax < 1, "100 combats : un combat trop long ou avec un mort n'a pas toutes les étoiles");
}
{
  // Maîtresse de la domination (Ombre 3021) : deux invocations par phase, PV liés au boss.
  const st = { hp: 6000, atk: 1800, df: 1500, spd: 134, cr: 0.8, cd: 1.6, dmg: 0.4, brk: 0, err: 0, heal: 0, ehr: 0.4, elation: 0, batk: 700, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const o = D("ombre").find((x) => String(x.id) === "3021"), part = moitiesDe("ombre", o, o.etages.find((x) => String(x.id) === "30213"), "normal")[0];
  const DATAK = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 1, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const j = []; journaliser(j);
  simulerMoitie(["ellen", "astrayao", "robin", "luocha"].map((k) => ({ kit: k, id: k, st: { ...st } })), "ombre", part.niv, part.moitie, DATAK, 1, 1);
  journaliser(null);
  const texte = j[0].join("\n");
  verif(/domination invoque Brasier/.test(texte) && /domination invoque Glace/.test(texte), "Maîtresse de la domination : deux élites invoquées en phase 1");
}
{
  // Roi de l'Arbitrage 12 (Crâne divin de l'indulgence) : jeu de mains, roulette, Désir primitif dévorant, phase 3.
  const st = { hp: 9000, atk: 9000, df: 1800, spd: 160, cr: 1, cd: 2.5, dmg: 1, brk: 0, err: 0, heal: 0, ehr: 0.4, elation: 0, batk: 700, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const o = D("arbitrage").find((x) => x.id === 12), part = moitiesDe("arbitrage", o, o.niveaux.find((x) => x.boss), "normal")[0];
  const DATAR = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 3, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const j = []; journaliser(j);
  const r = simulerMoitie(["ellen", "astrayao", "robin", "luocha"].map((k) => ({ kit: k, id: k, st: { ...st } })), "arbitrage", part.niv, part.moitie, DATAR, 1, 1);
  journaliser(null);
  const texte = j[0].join("\n");
  for (const m of ["Jeu de mains !", "Roulette du destin", "la Voracité le relève|Corrosion de la Voracité niv. du boss", "indulgence : phase 3"]) verif(new RegExp(m).test(texte), `Roi 12 : ${m}`);
  verif(Number.isFinite(r.victoire), "Roi 12 : résultat fini");
  // « Esclaffade » (Allégresse +50 %, +10 Panaches au Moment d'Aha) est la bénédiction d'une équipe Allégresse.
  const ste = { ...st, atk: 3000, elation: 1.5 };
  const e = simulerMoitie(["sw999", "aion", "yaoguang", "danhengpt"].map((k) => ({ kit: k, id: k, st: { ...ste } })), "arbitrage", part.niv, part.moitie, { ...DATAR, calage: { facteurDegats: 1, parMode: {} } }, 2, 1);
  verif(e.buffRoi === "Esclaffade", "Roi 12 : Esclaffade choisie par l'équipe Allégresse");
  // Bénédictions données aux alliés dès le départ (saisons 2 et 3 : MazeBuff 3033020 et 3033033).
  const roi = (buffRoi) => new Battle([{ kit: "seele", st: {} }], null, { rencontre: { mode: "arbitrage", vagues: vaguesDe(part.moitie, D("ennemis")), cycles: 6, capacites: D("capacites"), ennemis: D("ennemis"), ia: D("ia"), facteur: 1, buffTexte: "", buffRoi, particularites: [] } }, 1).allies[0];
  const nu = roi(""), vit = roi("Vitalité sanguine"), esp = roi("Esprits passionnés");
  verif(Math.abs(vit.cd - nu.cd - 0.5) < 1e-9, "Roi, Vitalité sanguine : DGT CRIT +50 % aux alliés");
  verif(Math.abs(esp.atk - nu.atk - 0.4 * nu.batk) < 1e-6, "Roi, Esprits passionnés : ATQ +40 % aux alliés");
}
{
  // L'Invincible dévasté (Ombre 3023) : Armure de guerre, Gloire, Conquis, phase 2.
  const st = { hp: 9000, atk: 5000, df: 1800, spd: 150, cr: 1, cd: 2, dmg: 0.6, brk: 0, err: 0, heal: 0, ehr: 0.4, elation: 0, batk: 700, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const o = D("ombre").find((x) => String(x.id) === "3023"), part = moitiesDe("ombre", o, o.etages.find((x) => x.etage === 4), "normal")[0];
  const DATAN = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 3, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const j = []; journaliser(j);
  simulerMoitie(["acheron", "jiaoqiu", "robin", "luocha"].map((k) => ({ kit: k, id: k, st: { ...st } })), "ombre", part.niv, part.moitie, DATAN, 1, 1, "colere");
  journaliser(null);
  const texte = j[0].join("\n");
  for (const m of ["Soumets-toi ou meurs \\(4 Conquis\\)", "dévasté : Armure de guerre détruite", "dévasté : phase 2"]) verif(new RegExp(m).test(texte), `Invincible dévasté : ${m}`);
  verif(!/Le Conquis : Triomphe/.test(texte), "Le Conquis n'agit jamais");
  // Vidéo du 2026-12-28 : cri de bataille et 1 Gloire pour chacun avant la première action, l'équipe entière comprise.
  verif((texte.split("\n").filter((l) => / 0 AV /.test(l)).join("\n").split("entrée en scène")[1] || "").match(/CriticalDamageBase \+2 %/g)?.length === 4, "Invincible dévasté : 1 Gloire par allié au début du combat");
}
{
  // Karma (Ombre 3020) : première Malédiction au 2e tour du boss (compteur à 2), sur le dernier allié de l'équipe à égalité d'étiquette (7 combats filmés).
  const st = { hp: 9000, atk: 3000, df: 1800, spd: 120, cr: 0.5, cd: 1, dmg: 0, brk: 0, err: 0, heal: 0, ehr: 0, elation: 0, batk: 700, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const o = D("ombre").find((x) => String(x.id) === "3020"), part = moitiesDe("ombre", o, o.etages.find((x) => x.etage === 4), "normal")[1];
  const DATAX = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 1, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const j = []; journaliser(j);
  simulerMoitie(["kafka", "blackswan", "luocha", "gallagher"].map((k) => ({ kit: k, id: k, st: { ...st } })), "ombre", part.niv, part.moitie, DATAX, 1, 1, "colere");
  journaliser(null);
  const l = j[0].filter((x) => /karma : (?!Étreinte)|: Malédiction \(/.test(x)).slice(0, 4).map((x) => x.split(" | ")[4]);
  verif(/Dent de sabre/.test(l[0]) && /Malédiction fragmentâme/.test(l[1]) && /^gallagher : Malédiction/.test(l[2]) && /Griffe de fer/.test(l[3]), "Karma : Dent de sabre, puis Malédiction sur le dernier de l'équipe et Griffe de fer");
  const w = [0, 0], s = { rand: () => (w[0] + w[1] + 0.5) / 200, has: () => false }, eq = ["aion", "sw999"].map((name) => ({ name, spd: 100, atk: 1000, cr: 0, cd: 0 }));
  for (let n = 0; n < 200; n++) w[eq.indexOf(tirePorteur(s, eq))]++;
  verif(w[0] <= 2, "Tirage de l'attaquant principal : Aha presque jamais face à Louve LV.999");
  const elus = (noms) => { let i = 0; const q = noms.map((name) => ({ name, spd: 100, atk: 1000, cr: 0, cd: 0 })), g = { rand: () => (i++ + 0.5) / 200, has: () => false }, c = noms.map(() => 0); while (i < 200) c[q.indexOf(tirePorteur(g, q))]++; return c; };
  verif(elus(["bladem", "ashveil", "hyacine"])[0] >= 190 && elus(["luciole", "dahlia"])[0] >= 190 && elus(["sw999", "sparxie", "perle"])[0] >= 190, "Tirage de l'attaquant principal : Ashveil, Hyacine, Dahlia, Sparxie et Perle rares face à un porteur principal");
  verif(elus(["sw999", "evanescia"]).every((x) => x >= 90), "Tirage de l'attaquant principal : Louve LV.999 et Evanescia élues toutes les deux");
  verif(elus(["kafka", "hysilens", "blackswan"])[0] >= 190, "Tirage d'un soutien : Kafka passe avant Hysilens et Cygne noir");
  // Tirages des soutiens : étiquettes AITagList et valeurs posées par les capacités (Rin, Anaxa).
  const tirs = (noms, o, plus = {}) => {
    const q = noms.map((name) => ({ name, spd: 100, atk: 1000, cr: 0, cd: 0, alive: true, pm: plus.pm, voie: ["anaxa", "theherta"].includes(name) ? "Mage" : "" }));
    const g = { rand: () => (n++ + 0.5) / 200, has: (k) => noms.includes(k), get: (k) => q.find((x) => x.name === k), allies: q, extra: [], g: {} };
    let n = 0, v = 0;
    while (n < 200) if (tirePorteur(g, q, o) === q[0]) v++;
    return v;
  };
  verif(tirs(["hyacine", "phainon"], TIRAGE_DIMANCHE) <= 3 && tirs(["topaz", "phainon"], TIRAGE_DIMANCHE) > 170, "Dimanche : l'étiquette « avec invocation » compte pour Topaz, pas pour Hyacine");
  verif(tirs(["anaxa", "phainon"]) === 100 && tirs(["anaxa", "theherta"]) <= 1, "Anaxa : attaquant secondaire dès qu'un autre perso de l'Érudition est là");
  verif(tirs(["archer", "rin"], undefined, { pm: 20 }) >= 197 && tirs(["archer", "rin"], undefined, { pm: 60 }) <= 3, "Archer et Rin : Archer d'abord, Rin quand elle a assez de gemmes");
  verif(tirs(["blade", "jingliu"], TIRAGE_TINGYUN) < 25 && tirs(["kafka", "acheron"], TIRAGE_SPARKLE) === 0, "Tingyun évite les attaquants sans besoin d'ATQ, Sparkle ceux sans besoin de CRIT");
  verif(tirs(["acheron", "welt"], TIRAGE_SPARKLE) === 100, "Sparkle : Achéron et Welt tous les deux servis");
  const vite = (name, spd, voie) => ({ name, spd, voie, alive: true });
  verif(maitreMarch({ has: () => false, allies: [vite("feixiao", 130, "Rogue"), vite("robin", 170, "Shaman"), vite("topaz", 120, "Rogue")] }, null).name === "feixiao", "March 7th • la Chasse : l'attaquant le plus rapide comme maître");
}
{
  // L'Immortel crépusculaire (Ombre 3023) : invocations continues, Pouvoir de subsistance, phase 2.
  const st = { hp: 9000, atk: 5000, df: 1800, spd: 150, cr: 1, cd: 2, dmg: 0.6, brk: 0, err: 0, heal: 0, ehr: 0.4, elation: 0, batk: 700, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const o = D("ombre").find((x) => String(x.id) === "3023"), part = moitiesDe("ombre", o, o.etages.find((x) => x.etage === 4), "normal")[1];
  const DATAX = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 3, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const j = []; journaliser(j);
  simulerMoitie(["acheron", "jiaoqiu", "robin", "luocha"].map((k) => ({ kit: k, id: k, st: { ...st } })), "ombre", part.niv, part.moitie, DATAX, 1, 1, "colere");
  journaliser(null);
  const texte = j[0].join("\n");
  for (const m of ["crépusculaire invoque Soldat", "crépusculaire invoque Rameau", "Pouvoir de subsistance", "crépusculaire : phase 2", "Demoiselle immortelle"]) verif(new RegExp(m).test(texte), `Immortel crépusculaire : ${m}`);
  const p2 = texte.split("crépusculaire : phase 2")[1] || "";
  verif(!/crépusculaire invoque (Soldat|Balistaire)/.test(p2), "Immortel crépusculaire : que des Branches en phase 2");
  { // Projection dans le miroir : copie un ennemi avec ses PV à elle ; Magoret : s'enfuit à sa 3e action, la vague continue sans lui.
    const faible = { ...st, atk: 1, batk: 1, dmg: 0, cr: 0 }, joue = (vagues) => {
      const l = []; journaliser(l);
      simulerMoitie(["danheng", "tingyun", "asta", "luocha"].map((k) => ({ kit: k, id: k, st: { ...faible } })), "chaos", { niveau: 85, cycles: 6 }, { vagues }, DATAX, 1, 1);
      journaliser(null); return l[0].join("\n");
    };
    const miroir = joue([["3012010@85.3.0", "3013010@85.3.0", "3012010@85.3.0"]]), magoret = joue([["800205009@85.1.57", "3013010@85.3.0"], ["3013010@85.3.0"]]);
    verif((miroir.match(/Projection dans le miroir » devient/g) || []).length === 2, "Projection dans le miroir : chacune devient un autre ennemi");
    verif(/Magoret séquenceur : Pfiou/.test(magoret) && !/Magoret séquenceur vaincu/.test(magoret) && !/Pfiou[\s\S]*Magoret séquenceur :/.test(magoret), "Magoret : s'enfuit une fois, sans être vaincu");
  }
  { // Automate grizzly : Provocation ; Argenti de Fiction pure : l'Âme libérée va à une statue.
    const n = Object.keys(DATAX.ennemis), l = [], joue = (vagues, mode) => { l.length = 0; journaliser(l); simulerMoitie(["danheng", "tingyun", "asta", "luocha"].map((k) => ({ kit: k, id: k, st: { ...st, atk: 200, batk: 100 } })), mode, { niveau: 80, cycles: 12 }, { vagues }, DATAX, 3, 1); journaliser(null); return l.map((x) => x.join("\n")).join("\n"); };
    verif(/subit provocation \(Automate grizzly\)/.test(joue([[n.findLast((k) => k.startsWith("1013010@"))]], "chaos")), "Automate grizzly : Provocation");
    verif(/Argenti : Âme tenace sur/.test(joue([["3021020@85.1.215", n.findLast((k) => k.startsWith("3024012@"))]], "chaos")), "Argenti (Fiction pure) : Âme libérée sur une statue");
  }
  const cx = DATAX.capacites, prm = (i) => (cx[i] || {}).params || [];
  verif(prm("202401616")[0] === 0.25 && prm("202401610")[1] === 0.5 && prm("202401617")[1] === 0.1, "Immortel crépusculaire : paramètres de la 4.8");
}
{
  // Super idole (Ombre 3023, nœud supplémentaire) : Battle Boost gagné et perdu, phase 2, Ports, terrains séparés.
  const st = { hp: 9000, atk: 5000, df: 1800, spd: 150, cr: 1, cd: 2, dmg: 0.6, brk: 0, err: 0, heal: 0, ehr: 0.4, elation: 0, batk: 700, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const o = D("ombre").find((x) => String(x.id) === "3023"), part = moitiesDe("ombre", o, o.etages.find((x) => x.etage === 99), "normal")[0];
  const joue = (facteurDegats, atq) => {
    const DATAS = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
    const j = []; journaliser(j);
    simulerMoitie(["acheron", "jiaoqiu", "robin", "luocha"].map((k) => ({ kit: k, id: k, st: { ...st, atk: atq } })), "ombre", part.niv, part.moitie, DATAS, 1, 1, "colere");
    journaliser(null);
    return j[0].join("\n");
  };
  const fort = joue(3, 60000), faible = joue(1, 500);
  for (const m of ["Battle Boost, \\w+ sur le terrain secondaire", "Lectueuse vaincu", "terrain secondaire gagné", "projecteurs : phase 2"]) verif(new RegExp(m).test(fort), `Super idole : ${m}`);
  verif(/terrain secondaire perdu/.test(faible) && /Armée des commentaires/.test(faible), "Super idole : terrain perdu, l'équipe est frappée");
  verif(!/\| Port de sortie \d : /.test(fort), "Super idole : les Ports n'attaquent pas");
}
{
  // Un ennemi seul face à quatre soutiens : ce que ses fichiers posent (malus, Panache) et l'ordre de ses capacités.
  const st = { hp: 9000, atk: 1200, df: 1800, spd: 110, cr: 0.05, cd: 0.5, dmg: 0, brk: 0, err: 0, heal: 0, ehr: 0, elation: 0, batk: 600, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const DATAE = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 1, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const s = D("chaos").find((x) => x.id === 1037), part = moitiesDe("chaos", s, s.etages[7], "normal")[0];
  const seul = (cle, eq = ["natasha", "bailu", "lynx", "luocha"], atk = st.atk) => {
    const j = []; journaliser(j);
    const m = JSON.parse(JSON.stringify(part.moitie)); m.vagues = [[cle]];
    simulerMoitie(eq.map((k) => ({ kit: k, id: k, st: { ...st, atk } })), "chaos", part.niv, m, DATAE, 1, 1);
    journaliser(null);
    return j.flat().join("\n");
  };
  verif(/subit reve/.test(seul("3025016@100.3.354")), "Septimus : Rêve étrange posé");
  verif(/subit indignation/.test(seul("2022070@80.1.81")), "Rameau du Vent hivernal : Indignation posée");
  const paon = seul("5013030@90.3.282");
  globalThis.SANS_PAON = true; const sansPaon = seul("5013030@90.3.282"); globalThis.SANS_PAON = false;
  verif(paon !== sansPaon, "Pictopaon : la mécanique des Peintures change le combat");
  const cap = DATAE.capacites, faille = (id) => cap[id].malus.find((m) => m.type === "faille");
  verif(faille("802401101").aj === 2, "Aiguillon cinglant : 2 cumuls de Faille du vent par application (LayerAddWhenStack)");
  verif(cap["101302001"].malus[0].max === 10 && faille("300305001").max === 3, "Plafonds de cumuls lus dans MaxLayer");
  verif(cap["301301004"].cumul === true && cap["301301004"].cible === "aleatoire", "Douleur lancinante : 3 frappes + 1 par cumul de Brasier obscur");
  {
    const f = cap["800301001"].frappes, e = (ph) => ({ iaEtat: { vars: { Phase_Flag: ph } } }), gele = { malus: [{ type: "gel" }] }, libre = { malus: [] };
    const tot = (ph, a) => f.reduce((n, x) => n + ((x.si || []).every((y) => siDgt(e(ph), y, a, a)) ? x.v : 0), 0);
    verif(tot(1, gele) === 2.5 && tot(2, libre) === 2.5 && tot(2, gele) === 3.5, "Lamentation glaciale : +100 % si Point de congélation et cible gelée");
  }
  verif(cap["800301003"].malus.length === 1 && cap["800301003"].malus[0].nb === 2, "Pluie de l'Hiver éternel : 2 cibles gelées au plus");
  verif(cap["101302001"].mult === 4 && cap["101302001"].malus[0].jets === 10, "Ordre d'abattage : 10 frappes de 40 %, un jet de Saignement par frappe");
  verif(cap["800303006"].cible === "aleatoire" && cap["800303006"].coups === 8, "Sentence de l'orage : 8 frappes au hasard");
  verif(cap["803401203"].effets.some((x) => x.op === "energie" && x.fixedaddvalue === -10), "Réduction des profits : −10 énergie");
  verif(!(cap["102302009"].effets || []).some((x) => x.prop === "SpeedAddedRatio"), "Congélation : appliquée une seule fois");
  verif(cap["501402006"].effets.some((x) => x.op === "panache" && x.v === 8), "Roi Pom-Pom en alliage : Nettoyage saturé donne 8 Panache");
  // 1.178.0 : invocations, changements de phase et mécaniques lues dans les fichiers
  const cleDe = (id) => { const l = Object.keys(DATAE.ennemis).filter((k) => k.startsWith(`${id}@`)); return l.filter((k) => DATAE.ennemis[k].invocations).pop() || l.pop(); };
  const aig = seul(cleDe(8024011));
  verif(/invoque Aiguillon juvénile/.test(aig) && /Division méiotique/.test(aig), "Aiguillon cinglant : invocations lues et division des juvéniles");
  verif(/Assaut de l'Essaim \(tous\)/.test(seul(cleDe(8024013))), "Assaut de l'Essaim inflige des DGT même sans compagnon");
  verif(/Allumage du four[^]*Grillade/.test(seul(cleDe(3003010))), "Brasérosaure : Allumage du four, puis Grillade");
  verif(/invoque Enfant du vide[^]*Enfant du vide/.test(seul(cleDe(4053020))), "Matriarche : Enfants du vide invoqués");
  verif(/invoque Archer/.test(seul(cleDe(4033030))), "Griffon de l'étoile noire : Archers invoqués");
  const dp = (id) => (Object.values(DATAE.ennemis).find((x) => x.id === id) || {}).delaiPhase;
  verif(dp(2034010)["2"] === 0 && dp(100401401)["2"] === 0.05 && dp(803401201)["2"] === 1, "Délai d'action au changement de phase lu dans le jeu");
  verif(cap["300301005"].params[1] === 0.3 && !cap["300301005"].effets, "Accident de cuisine : codé à la main, 30 % des PV max");
  // 1.179.0 : comportements propres (ennemis-propres.js) et comptes filtrés des IA
  verif(/Bannissement/.test(seul(cleDe(8003030))), "Ombre gardienne : pose ses Bannissements");
  verif(/Arc courbe-vent[^]*Tempête de vent/.test(seul(cleDe(8003050))), "Portefoudre : vise, puis Tempête de vent");
  verif(/Lance et Bouclier[^]*Âme tenace sur/.test(seul(cleDe(3024010))), "Argenti : statues invoquées, puis Âme libérée");
  verif(/invoque Agent[^]*Entretien d'évaluation \(/.test(seul(cleDe(8033010))), "Chef d'équipe : agents invoqués, puis pièces volées");
  // 1.180.0 : boss de l'Ombre 3021-3022, élites du Chaos et de la Fiction
  verif(/verrouille \w+ et \w+[^]*Six pleines lunes[^]*deuxième Marque d'Oronyx/.test(seul(cleDe(4023020))), "Pégase sélène : 2 cibles verrouillées, Marques d'Oronyx");
  verif(/Gloire à Aquila[^]*deuxième Marque d'Aquila/.test(seul(cleDe(4023010))), "Griffon du zénith : Marques d'Aquila");
  verif(/Souillure 3[^]*Déferlement/.test(seul(cleDe(4033010))), "Démon corrodé : charge par Corrosion absorbée");
  verif(/Reliure de l'âge d'or \(9\)[^]*Libération de l'âge d'or \(aleatoire\)/.test(seul(cleDe(8003040))), "Ombre en décomposition : un coup par cran restant");
  verif(/Festin sacrificiel, Dévoration sur/.test(seul(cleDe(5023020))) && /Dévoration dissipée/.test(seul(cleDe(5023020))), "Rejeton du théophage : Dévoration, puis dissipée");
  verif(/Fontaine de célébration[^]*Boissons à volonté/.test(seul(cleDe(3003020))), "Limogorille : charge, puis 4 boules");
  verif(/Absorption flamboyante[^]*Pluie de flammes/.test(seul(cleDe(8003020))) && /Absorption du givre[^]*Pluie de l'Hiver/.test(seul(cleDe(8003010))), "Météores : état renforcé, puis attaques renforcées");
  verif(/Sommeil mortel[^]*Sépulcre sinistre/.test(seul(cleDe(3014020))), "Projection de la mort : Sommeil mortel et Sépulcre");
  { // 1.190.0 : le compteur d'IA est à jour avant de compter les actions du tour (phase 2 : Arrivée de la nuit seule, Retour à la poussière au tour suivant)
    const base = DATAE.ia["Monster_W3_Death_00_AI.json"], st = creerEtat(preparer(base));
    st.vars.AIFlag = 3; suivre(base, st, 1); const v1 = st.vars.AIFlag; suivre(base, st, 2);
    verif(v1 === 3 && st.vars.AIFlag === 1, "Projection de la mort : compteur d'IA remis à 1 dès l'entrée en phase 2");
  }
  // 1.182.0 : Anti-créateur (roi de l'Arbitrage) et Provocatrice rusée (Ombre)
  const fer = seul(cleDe(403501001), ["kafka", "hysilens", "lynx", "luocha"]);
  verif(/subit immobilite/.test(fer) && /Soutien de Cyrène/.test(fer) && /limite de points de compétence 4/.test(fer), "Anti-créateur : Immobilité, Soutien de Cyrène et Haine amphoréenne");
  verif(/Lien jumeau \(2 Lotus\)[^]*bonus/.test(seul(cleDe(801502204), ["kafka", "hysilens", "lynx", "luocha"], 4000)), "Provocatrice rusée : Lotus invoqués, bonus à leur mort");
  // 1.182.0 : Septimus et le Chef d'orchestre cacophonique
  verif(/invoque Écho des rêves passés[^]*Marche dans la lumière[^]*Au commencement était la parole \(6\)/.test(seul(cleDe(302501304), ["kafka", "hysilens", "lynx", "luocha"], 20000)), "Chef d'orchestre : Échos, bouclier d'équipe, puis charge de 7 tours");
  verif(/invoque Écho des rêves passés[^]*Marche dans la lumière/.test(seul(cleDe(3025016))), "Septimus : Échos et bouclier d'équipe");
  verif(cap["403202402"].corr && cap["403202402"].corr[0] === 0.6, "Rituel partagé : 60 % des PV perdus en Corrosion");
}
{
  // Corrosion de la Voracité : retour à la fin de l'attaque (OnAfterBeingAttackedEnd), les coups restants sont perdus.
  const cle = Object.keys(DATA.ennemis).find((k) => k.startsWith("4063010@95."));
  let action = "a1";
  const enc = Object.assign(Object.create(Rencontre.prototype), {
    champ: [], file: [], cfg: DATA, mode: "chaos", iVague: 0,
    s: { t: 0, say() {}, dots: {}, elation: [], allies: [], cibles: () => [], has: () => false, get: () => null },
  });
  enc.s.enc = enc;
  enc.cleAction = () => action;
  enc.file.push(enc.creer({ d: DATA.ennemis[cle], cle }));
  enc.remplir(true);
  const e = enc.champ[0];
  e.vorace = { niveau: 3, regle: D("corruption").regles.niveaux["3"] };
  enc.blesser(e, e.hp + 1);
  verif(e.etatVorace && Math.abs(e.max / e.maxOrig - 0.8) < 1e-9 && e.hp === e.max, "Corrosion niv. 3 : retour à 80 % des PV pour un élite");
  enc.blesser(e, 1000);
  verif(e.hp === e.max, "Corrosion : la fin de l'attaque qui l'a abattu est perdue");
  action = "a2";
  enc.blesser(e, 1000);
  verif(Math.abs(e.max - e.hp - 1000) < 1e-3, "Corrosion : l'attaque suivante compte");
}
// Contre de Calamité (Phaénon) : 5 de robustesse par ennemi, puis 10 par frappe unique (AvatarSkillConfig 140809).
{
  const coups = [];
  const s = { g: { calcin: 2 }, enc: null, choice: (l) => l[0], rng: () => 0, hit: (u, d, el, cibles, o) => coups.push([cibles, o]) };
  phCalcinContre(s, { name: "phainon", atk: 1000, st: {}, eid: 0 });
  verif(coups.length === 5 && coups.slice(1).every(([c]) => c.length === 1 && c[0][2] === 10) && coups[0][0].every((c) => c[2] === 5), "Phaénon : contre de Calamité, robustesse 5 puis 4 × 10");
}
// Auto-combat de Phaénon : pas de Calamité sur un boss de l'Ombre en Rupture, ni contre l'Anti-créateur (STAT_AITargetKeepActionDelay).
{
  const s = (mode, broken, ia = "", rang = "LittleBoss") => ({ enc: { mode, vivants: () => [{ broken, d: { rang, ia } }] } });
  verif(phRetientCalamite(s("ombre", true)) && !phRetientCalamite(s("ombre", false)) && !phRetientCalamite(s("chaos", true)) && !phRetientCalamite(s("ombre", true, "", "Minion"))
    && phRetientCalamite(s("chaos", false, "Monster_W4_IronTombCore_00_AI.json")), "Phaénon auto : Calamité retenue sur un boss de l'Ombre en Rupture");
}
// À la main : Phaénon attend le Concerto prêt de Robin ; pas en auto, ni quand Robin n'a pas son énergie ou que le Concerto est lancé.
{
  const s = (energy, conc = 0) => ({ enc: {}, g: { conc }, get: () => ({ main: true, alive: true, energy, ecost: 160 }) });
  verif(phAttendRobin(s(160), { main: true }) && !phAttendRobin(s(100), { main: true }) && !phAttendRobin(s(160, 1), { main: true }) && !phAttendRobin(s(160), {}), "Phaénon à la main : attend le Concerto prêt de Robin");
}
// Recherche d'équipes : une victoire sur deux ne vaut pas une victoire sûre (Chaos 1037 stellaire : équipe à 62 % retenue).
{
  const r = (victoire, moy) => ({ victoire, cycles: { med: 3 }, cyclesMax: 45, ko: 0, av: { moy, juste: victoire * moy + (1 - victoire) * 4550, limite: 4550 } });
  verif(noteMoitie("chaos", r(0.6, 400)) < noteMoitie("chaos", r(1, 1500)), "note : 60 % de victoires en 400 AV vaut moins que 100 % en 1 500 AV");
  verif(noteMoitie("chaos", r(1, 400)) > noteMoitie("chaos", r(1, 1500)), "note : à victoires égales, la plus rapide gagne");
  verif(seJoueALaMain({ kit: "phainon" }, "x") && !seJoueALaMain({ kit: "kafka" }, "x"), "à la main : Phaénon et Robin seulement");
}
{
  // Barres de robustesse multiples : une perte forcée passe à la barre suivante, l'excédent d'un coup d'allié est perdu.
  const faux = () => ({ s: { say() {}, degatsRupture() {} }, cleDe: () => "k", casser: Rencontre.prototype.casser });
  const e1 = { nom: "x", d: { barresRobustesse: 8 }, barresRob: 8, tough: 120 - 480 + 60, toughMax: 120, alive: true };
  faux().casser(e1, null, null);
  verif(e1.barresRob === 5 && e1.tough === 60, `barres : perte forcée de 420 sur 8 barres de 120 (reste ${e1.barresRob}, ${e1.tough})`);
  const e2 = { nom: "x", d: { barresRobustesse: 4 }, barresRob: 4, tough: -50, toughMax: 120, alive: true };
  faux().casser(e2, { name: "a" }, "phys");
  verif(e2.barresRob === 3 && e2.tough === 120, "barres : l'excédent d'un coup d'allié est perdu");
}
{
  // Recherche d'équipes (exploration.js) : jeu d'essai où deux nœuds se disputent le même perso. La bonne répartition n'est PAS celle qui garde
  // les trois persos les plus forts ensemble, et elle doit être retrouvée à chaque tirage.
  const { explorer } = await import("../assets/js/domain/sim/exploration.js");
  const ids = Array.from({ length: 16 }, (_, i) => `p${i}`);
  const valeur = (k, m) => {
    const a = (x) => m.includes(`p${x}`);
    let v = 8000;
    if (k === 0) v += (a(0) ? 9000 : 0) + (a(0) && a(1) && a(2) ? 6000 : 0) + (a(0) && a(3) ? 2500 : 0) + (a(0) && a(4) ? 2500 : 0);
    else v += (a(1) && a(2) ? 9000 : 0) + (a(1) && a(2) && a(5) ? 5000 : 0) + (a(6) ? 1000 : 0);
    return v + m.reduce((t, x) => t + Number(x.slice(1)) * 10, 0);
  };
  const jouer = async (l) => l.map((t) => ({ choix: null, limite: 450, l: Array.from({ length: t.n }, (_, i) => ({ v: 0, p: valeur(t.k, t.membres) + 100 * ((i + t.deb) % 3), c: 4, ko: 0, av: 450, pr: 0.5, coupe: false })) }));
  const score = (eqs) => eqs.reduce((t, e) => t + e.l.reduce((s, x) => s + x.p, 0) / e.l.length, 0) / 1e5;
  const departs = [0, 1].map(() => [["p0", "p1", "p2", "p5"], ["p6", "p7", "p8", "p9"], ["p10", "p11", "p12", "p13"], ["p3", "p4", "p14", "p15"]]);
  const cle = (r) => r.meilleures[0].equipes.map((e) => e.membres.slice().sort().join()).join(" / ");
  const l = [];
  for (const graine of [1, 2, 3]) l.push(cle(await explorer({ ids, nb: 2, departs, jouer, score, mode: "fiction", essais: 600, graine })));
  verif(l.every((x) => /p0,.*p3,p4|p0,p3,p4/.test(x.split(" / ")[0]) && ["p1", "p2", "p5", "p6"].every((y) => x.split(" / ")[1].split(",").includes(y))), `recherche : bonne répartition à chaque tirage (${l.join(" | ")})`);
  const r = await explorer({ ids, nb: 2, departs, jouer, score, mode: "fiction", essais: 600, graine: 1 });
  verif(cle(r) === l[0], "recherche : même graine, même résultat");
  verif(new Set(r.meilleures[0].equipes.flatMap((e) => e.membres)).size === 8, "recherche : aucun perso dans deux nœuds");
  // Départs identiques dans les deux nœuds : aucune répartition sans perso en double au premier tour, la recherche doit continuer.
  const memes = [0, 1].map(() => [["p0", "p1", "p2", "p5"]]);
  let r2 = null;
  try { r2 = await explorer({ ids, nb: 2, departs: memes, jouer, score, mode: "fiction", essais: 600, graine: 1 }); } catch (e) { r2 = { erreur: e.message }; }
  verif(!r2.erreur && r2.meilleures.length > 0, `recherche : pas de plantage sans répartition compatible (${r2.erreur || "ok"})`);
  // Seconde recherche (Phaénon et Robin à la main) : p5 vaut plus, les combats sans lui sont repris et non rejoués.
  const rejoues = [], mieux = async (l2) => { rejoues.push(...l2); return (await jouer(l2)).map((y, i) => ({ ...y, l: y.l.map((x) => ({ ...x, p: x.p + (l2[i].membres.includes("p5") ? 6000 : 0) })) })); };
  const connus = r.vus.filter((e) => !e.membres.includes("p5")), dejaVu = new Set(connus.filter((e) => !e.partiel).map((e) => `${e.k}|${e.membres.slice().sort().join()}`));
  const r3 = await explorer({ ids, nb: 2, departs: departs.map((d) => d.filter((m) => m.includes("p5"))), jouer: mieux, score, mode: "fiction", essais: 300, graine: 1, connus, partDeparts: 0.3 });
  verif(r3.meilleures[0].equipes.some((e) => e.membres.includes("p5")), "recherche à la main : le perso meilleur à la main est retenu");
  verif(!rejoues.some((x) => x.deb === 0 && !Number.isFinite(x.coupe) && dejaVu.has(`${x.k}|${x.membres.slice().sort().join()}`) && connus.find((e) => e.k === x.k && e.membres.slice().sort().join() === x.membres.slice().sort().join()).l.every((y) => !y.coupe)), "recherche à la main : les combats déjà joués sont repris");
}
{ // Duel final (calcul.js) : les répartitions enregistrées par le joueur rejouent les mêmes combats que celles de la recherche (1.192.0)
  const { departager } = await import("../assets/js/domain/calcul.js");
  const { repartitionsDuCompte } = await import("../assets/js/domain/performances.js");
  const { moitiesDe } = await import("../assets/js/domain/sim/modes.js");
  const saison = JSON.parse(readFileSync(new URL("../data/modes/chaos.json", import.meta.url))).find((x) => String(x.id) === "1037"), niv = saison.etages.find((x) => String(x.id) === "5612");
  const parties = moitiesDe("chaos", saison, niv, "normal"), eq = (l) => ["1", "2"].map((n, k) => ({ k, membres: ["a", "b", "c", "d"].map((x) => l + x + n), choix: null }));
  // Faux worker : la durée du combat dépend du premier perso (« v » vite, « m » pareil à 1 AV près, « l » lent) et du tirage.
  const AV = { v: 400, m: 399, l: 700, x: 300 }, jouees = [];
  const pool = [0, 1].map(() => ({ postMessage({ data: d }) { jouees.push(d); setTimeout(() => this.onmessage({ data: { type: "fin", res: { choix: "B", limite: 1550, l: Array.from({ length: d.n }, (_, i) => ({ v: 1, p: 0, c: 4, ko: 0, pr: 1, av: AV[d.membres[0][0]] + (((d.deb + i) * (d.membres[0][0] === "m" ? 41 : 37)) % 23) })) } } }), 0); } }));
  const propre = { mode: "chaos", personnages: {} }, duel = async (...l) => (await departager(pool, propre, parties, l)).equipes[0].membres[0][0];
  const C = (l, connue = false) => ({ equipes: eq(l), main: false, connue });
  verif(await duel(C("l"), C("v", true)) === "v", "duel final : l'équipe enregistrée, meilleure, passe devant celle de la recherche");
  verif(await duel(C("x"), C("v", true)) === "x", "duel final : une équipe nettement meilleure remplace l'équipe enregistrée");
  verif(await duel(C("m"), C("v", true)) === "v" && await duel(C("v"), C("m", true)) === "m", "duel final : à égalité, l'équipe enregistrée reste (même réponse d'une recherche à l'autre)");
  verif(jouees.every((d) => d.deb >= 500), "duel final : seulement des combats que la recherche n'a pas vus");
  const ids = [["1", "2", "3", "4"], ["5", "6", "7", "8"]], personnages = Object.fromEntries(ids.flat().map((x) => [`p${x}`, { gameId: Number(x) }]));
  const compte = { personnages, data: { jeu: { "chaos|1037|5612": { noeuds: ids.map((l) => ({ ids: l })) }, "chaos|1037|5611": { noeuds: [{ ids: ["1", "2", "3"] }] } }, meilleures: {} } };
  verif(repartitionsDuCompte(compte, "chaos", 1037, 5612).length === 1 && !repartitionsDuCompte(compte, "chaos", 1037, 5611).length && !repartitionsDuCompte(compte, "chaos", 1037, 5612, true).length, "répartitions du compte : étage exact, équipes complètes, Stellaire à part");
  const J = compte.data.jeu; J["chaos|1037|5612"].tierce = true;
  verif(repartitionsDuCompte(compte, "chaos", 1037, 5612, true).length === 1 && !repartitionsDuCompte(compte, "chaos", 1037, 5612).length, "répartitions du compte : partie Stellaire seule, rangée à la racine");
  ids.forEach((l, i) => { J[`arbitrage|12|120${i + 1}`] = { noeuds: [{ ids: l }] }; });
  verif(repartitionsDuCompte(compte, "arbitrage", 12, "12-cavaliers", false, [{ id: 1201 }, { id: 1202 }])[0].length === 2 && !repartitionsDuCompte(compte, "arbitrage", 12, "12-cavaliers", false, [{ id: 1201 }, { id: 1203 }]).length, "répartitions du compte : records des Cavaliers réunis, ou rien s'il en manque un");
}
{
  // Deux terrains (Super idole) : l'ATQ interrompue de Louve d'argent attend une cible sur le sien. Avant la 1.199.0, la reprise tournait sans fin.
  const x = { name: "sw999", alive: true, mvp: true, succession: { tirs: 10, butins: 1 }, sommeE2: 0 }, autre = { name: "yaoguang", alive: true };
  let vues = 0;
  const s = { allies: [x], acteur: autre, enc: { champ: [], vivants() { if (++vues > 5) throw new Error("boucle"); return s.acteur === x ? [] : [{}]; } } };
  let fini = true;
  try { Battle.prototype.toursInseres.call(s); } catch { fini = false; }
  verif(fini && s.acteur === autre && x.succession, "Louve d'argent sans cible sur son terrain : la reprise attend");
}
{ // Voracité : la barre rendue est touchée dès le suivi suivant (Herta et Jade s'enchaînaient sans fin en Fiction pure)
  const enc = Object.create(Rencontre.prototype);
  enc.s = { t: 5, acteur: { name: "herta" }, nActions: 3, nSuivi: 1 };
  const e = { transition: enc.cleAttaque() }, act = { transition: enc.cleAction() };
  verif(enc.enTransition(e) && enc.enTransition(act), "nouvelle barre : le reste de l'attaque est perdu");
  enc.s.nSuivi = 2;
  verif(!enc.enTransition(e) && enc.enTransition(act), "nouvelle barre : le suivi suivant la touche, sauf Réjuvénation (après toute l'action)");
}
{ // Équipes plus risquées (calcul.js) : seulement si leur meilleur combat dépasse celui de l'équipe retenue, et jouables ensemble
  const { equipesARisque } = await import("../assets/js/domain/calcul.js");
  const noms = ["a1", "a2", "a3", "b1", "b2", "b3", "x", "y"], stats = Object.values(compte.personnages).find((p) => p.stats && p.stats.hp);
  const personnages = Object.fromEntries([...noms, "luocha", "huohuo"].map((id, i) => [id, { ...stats, id, gameId: 90000 + i }]));
  const retenues = [{ membres: ["a1", "a2", "a3", "luocha"], choix: "A" }, { membres: ["b1", "b2", "b3", "huohuo"], choix: "B" }];
  // Faux worker : `note(membres, graine)` rend un combat.
  const lancer = async (note, essais, vus = []) => {
    const joues = [];
    const pool = [0, 1].map(() => ({ postMessage({ data: d }) { joues.push(d); setTimeout(() => this.onmessage({ data: { type: "fin", res: { choix: d.choix || "neuf", l: Array.from({ length: d.n }, (_, i) => note(d.membres, d.deb + i)) } } }), 0); } }));
    return { r: await equipesARisque(pool, { personnages }, { vus }, retenues, essais, () => {}), joues };
  };
  const points = { cle: "points", noeuds: [{ max: 3000 }, { max: 3000 }] };
  // « x » : un beau combat sur quatre, perdu trois fois sur quatre ; les autres restent sous le record.
  const fort = (m, g) => (m.includes("x") ? { p: g % 4 ? 0 : 3500, v: g % 4 ? 0 : 1, c: 5 } : { p: 2900, v: 1, c: 5 });
  const { r, joues } = await lancer(fort, points);
  verif(r[0] && r[0].membres.join() === "a1,a2,a3,x" && r[0].choix === "A" && r[0].record === 3500 && r[0].chance === 0.25 && r[0].perdu === 0.75, `équipes risquées : le soigneur cède sa place, record, chances et défaites justes (${JSON.stringify(r[0])})`);
  verif(r[1] === null, "équipes risquées : le même perso n'est pas proposé dans deux nœuds");
  const finale = joues.filter((d) => d.deb >= 5000), parEquipe = {};
  for (const d of finale) parEquipe[`${d.k}|${d.membres}`] = (parEquipe[`${d.k}|${d.membres}`] || 0) + d.n;
  verif(joues.every((d) => d.deb >= 900) && Object.values(parEquipe).length > 0 && Object.values(parEquipe).every((n) => n === 100), "équipes risquées : 100 combats neufs par équipe gardée");
  verif((await lancer(() => ({ p: 3000, v: 1, c: 5 }), points)).r.every((z) => z === null), "équipes risquées : rien à égalité avec le record de l'équipe retenue");
  // Sans points (Chaos, Arbitrage) : moins de cycles = mieux, un combat perdu ne compte jamais comme record
  const cycles = { cle: "cycles", noeuds: [{ victoire: 1, min: 4 }, { victoire: 1, min: 4 }] };
  const ch = (await lancer((m, g) => (m.includes("x") ? { v: g % 2, c: g % 2 ? 3 : 1, p: 0 } : { v: 1, c: 5, p: 0 }), cycles)).r[0];
  verif(ch && ch.record === 3 && ch.chance === 0.5, `équipes risquées : en cycles, seules les victoires comptent (${ch && ch.record})`);
  // Équipe déjà vue par l'exploration : reprise avec son équipement ; écartée si elle partage un perso avec l'autre nœud
  const vu = (membres) => ({ k: 0, membres, choix: "V", l: [{ p: 9000, v: 1, c: 1 }] });
  const e = await lancer((m) => ({ p: m.includes("y") && m.includes("x") ? 4000 : 100, v: 1, c: 5 }), points, [vu(["a1", "a2", "x", "y"]), vu(["a1", "x", "y", "b1"])]);
  verif(e.r[0] && e.r[0].membres.join() === "a1,a2,x,y" && e.r[0].choix === "V" && !e.joues.some((d) => d.k === 0 && d.membres.includes("b1")), "équipes risquées : équipes de l'exploration reprises, sans perso de l'autre nœud");
}
// Équipement final : un cône pris à une autre équipe pour un gain de bruit est rendu (Chaos 12 stellaire : un cône retiré à Robin pour un point de mieux chez Ruan Mei)
{
  const { finirMode } = await import("../assets/js/domain/sim/modes.js");
  const s = D("chaos").find((x) => String(x.id) === "1037"), niv = s.etages.find((e) => String(e.id) === "5612");
  const persos = compte.personnages, inventaire = [{ id: "j23026", s: 1, n: 1 }, { id: "j23044", s: 1, n: 1 }, { id: "j23019", s: 1, n: 1 }];
  const P = (kit, cone) => ({ ...(persos[kit] || {}), kit, st: (persos[kit] || {}).st || {}, cone });
  const equipes = [["robin", "phainon"], ["ruanmei", "kafka"]].map((membres) => ({ membres }));
  const personnages = { robin: P("robin", { id: "j23026", s: 1 }), phainon: P("phainon", { id: "j23044", s: 1 }), ruanmei: P("ruanmei", null), kafka: P("kafka", null) };
  const choix = [
    { k: 1, id: "ruanmei", base: 100, combos: [{ hypo: { cone: { id: "j23044", s: 1 } }, note: 101 }] },
    { k: 0, id: "phainon", base: 100, combos: [{ hypo: null, note: 100 }] },
  ];
  const r = finirMode({ mode: "chaos", saison: s, niv, personnages, inventaire, DATA, nFinal: 2 }, { equipes }, choix);
  const gain = r.equipes.reduce((t, e) => t + e.gain.note, 0), portes = r.equipes.flatMap((e) => Object.values(e.cones)).filter((c) => c && c.id === "j23044").length;
  verif(gain >= 0 && portes <= 1, `équipement final : jamais moins bon que celui porté sur l'étage entier (${Math.round(gain)}, ${portes} exemplaire)`);
}
// Bénédiction conseillée au Roi : la meilleure des trois jouées une par une, rendue avec le résultat (nom et texte du jeu).
{
  const { finirMode, noteMoitie } = await import("../assets/js/domain/sim/modes.js");
  const saison = D("arbitrage").at(-1), niv = saison.niveaux.find((n) => n.boss), { personnages } = compte;
  for (const [difficulte, membres] of [["normal", ["aion", "aventurine", "sw999", "yaoguang"]], ["stellaire", ["aion", "aventurine", "sw999", "yaoguang"]], ["normal", ["kafka", "hysilens", "ruanmei", "aventurine"]]]) {
    const r = finirMode({ mode: "arbitrage", saison, niv, difficulte, personnages, DATA, nFinal: 6 }, { equipes: [{ membres }] }), b = r.equipes[0].bonus;
    const p = moitiesDe("arbitrage", saison, niv, difficulte)[0], { team } = equipePourSim(membres, personnages);
    const notes = p.niv.buffsRoi.map((x) => [x.nom, noteMoitie("arbitrage", simulerMoitie(team, "arbitrage", { ...p.niv, roiChoisi: x.nom }, p.moitie, DATA, 6, 7))]).sort((x, y) => y[1] - x[1]);
    verif(notes.length === 3 && b && b.texte && b.nom === notes[0][0] && notes[0][1] > notes[2][1], `bénédiction du Roi (${difficulte}, ${membres[0]}) : ${b && b.nom} conseillée ; ${notes.map((x) => `${x[0]} ${Math.round(x[1])}`).join(", ")}`);
  }
}
// Places des invocations : Pom-Pom en phase 2, ordre vu sur deux combats filmés (BV1xssW66E6J).
{
  const u = (n) => ({ n, alive: true }), boss = u("boss"), r = { champ: [boss] };
  for (const n of ["feu", "phys", "bleu", "jaune"]) Rencontre.prototype.placer.call(r, u(n), boss, "KeepOnEdge");
  const vu = r.champ.map((x) => x.n).join(" ");
  Rencontre.prototype.placer.call(r, u("fin"), boss);
  Rencontre.prototype.placer.call(r, u("debut"), boss, "First");
  verif(vu === "phys jaune boss bleu feu" && r.champ[0].n === "debut" && r.champ.at(-1).n === "fin", `places des invocations : ${vu}`);
}
// Fiction pure : toutes les saisons « Ferveur » ont leur famille de règles, toutes les bénédictions sont jouées sans erreur.
{
  const fever = D("fiction").filter((x) => x.type === "Fever"), st = { hp: 60000, atk: 6000, df: 4000, spd: 120, cr: 0.5, cd: 1, dmg: 0.5, brk: 0.5, err: 0, heal: 0.3, ehr: 0.5, elation: 0, batk: 1000, bdef: 500, bhp: 1200, effets: [], eidolon: 0 };
  const team = () => ["himeko", "kafka", "castorice", "luocha"].map((k) => ({ kit: k, id: k, st: { ...st } })), sans = [], rates = [], vus = new Set();
  for (const s of fever) {
    const p = moitiesDe("fiction", s, s.etages.at(-1), "normal")[0], regle = p.niv.fever.regle;
    if (regle === "commun") sans.push(s.id);
    for (const b of s.buffsAuChoix) {
      const buff = FEVER_CLES[b.nom];
      if (!buff) { sans.push(b.nom); continue; }
      if (vus.has(regle + buff)) continue;
      vus.add(regle + buff);
      const l = [];
      journaliser(l);
      const r = simulerMoitie(team(), "fiction", { ...p.niv, fever: { ...p.niv.fever, buff } }, p.moitie, DATA, 1, 1);
      journaliser(null);
      if (!(r.points.med > 0) || !l[0].some((x) => /Ferveur combative/.test(x)) || (regle === "cassure" && !l[0].some((x) => /Cassure ×3/.test(x)))) rates.push(`${s.id} ${b.nom}`);
    }
  }
  verif(!sans.length && !rates.length, `Fiction pure : ${fever.length} saisons « Ferveur », ${vus.size} bénédictions jouées ${[...sans, ...rates].join(", ")}`);
}
if (ko) process.exit(1);
