/** Contenu de la bêta : prêté sans entrer dans les listes ni changer le jeu actuel, et jouable jusqu'au bout. */
import { readFileSync } from "node:fs";
import { avecPretes, betaEnTete, estBeta, persosBeta } from "../assets/js/domain/beta.js";
import { simulerMoitie, moitiesDe, finirMode, journaliser } from "../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../assets/js/domain/sim/profils.js";
import { BASE_CONTRE, brancherBeta } from "../assets/js/domain/sim/kits-beta.js";
import { compteReference } from "./tierlist/reference.mjs";

const lire = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
let ko = 0;
const verif = (c, m) => { console.log(`${c ? "ok" : "ÉCHEC"} - ${m}`); if (!c) ko++; };
const beta = lire("data/beta/donnees.json"), site = (f) => lire(`data/modes/${f}.json`), plus = (f) => beta[`data/modes/${f}.json`];
const enn = site("ennemis"), ennemis = { ...enn, ...plus("ennemis") };

const coups = Object.values(plus("ennemis")).filter((e) => e.beta).flatMap((e) => e.sequence).map((i) => plus("capacites")[i]);
verif(coups.length && coups.every((c) => c.mult >= 0.5 && c.mult <= 12 && c.estime), "chaque attaque de la bêta a des DGT et dit d'où vient l'estimation");
const pretes = avecPretes();
verif(!Object.keys(pretes).length && JSON.stringify(pretes) === "{}" && persosBeta().every((p) => estBeta(p.id) && pretes[p.id] === p), "personnages trouvables par identifiant, absents des listes et des sauvegardes");
verif(!Object.keys(plus("ennemis")).some((k) => k in enn), "aucun ennemi du jeu actuel remplacé");

const P = { ...compteReference() };
for (const p of persosBeta()) P[p.id] = p;
const DATA = { ennemis, capacites: { ...site("capacites"), ...plus("capacites") }, calage: { facteurDegats: 1, parMode: {} }, corruption: site("corruption"), boss: site("boss"), ia: site("ia") };
const EQ = ["beta1601", "beta8011", "dahlia", "ruanmei"], EQ2 = ["beta1602", "beta8011", "gallagher", "ruanmei"];
const manque = [], rates = [];
let nian = null;
for (const mode of ["ombre", "chaos"]) for (const saison of plus(mode)) {
  verif(!site(mode).some((s) => s.id === saison.id && s.nom), `saison ${saison.nom} : aucune saison nommée du jeu actuel remplacée`);
  for (const m of JSON.stringify(saison).matchAll(/"(\d+@[\d.]+)"/g)) if (!ennemis[m[1]]) manque.push(m[1]);
  const niv = (saison.etages || saison.niveaux).filter((n) => !n.apres).at(-1);
  for (const eq of [EQ, EQ2]) for (const E of [0, 6]) for (const p of moitiesDe(mode, saison, niv, "normal")) {
    const j = [];
    journaliser(j);
    const { team, manquants } = equipePourSim(eq, Object.fromEntries(eq.map((id) => [id, { ...P[id], eidolon: E }])));
    const r = simulerMoitie(team, mode, p.niv, p.moitie, DATA, 2, 1);
    journaliser(null);
    const l = j.flat().map(String);
    if (manquants.length || !r || !l.some((x) => /Finalité|contre-rupture|contretemps/i.test(x))) rates.push(`${mode} ${eq[0]} E${E}`);
    if (JSON.stringify(p.moitie).includes("6024010@")) nian = (nian ?? true) && r.victoire >= 0;
  }
}
verif(!manque.length, `tous les ennemis des saisons existent ${manque.join(", ")}`);
verif(!rates.length, `les trois kits jouent leurs mécaniques, E0 et E6 ${rates.join(", ")}`);
verif(nian === true, "le combat de la Bête Nian se termine");

// Un cône absent du catalogue du simulateur ne doit pas arrêter la fin du calcul.
const saison = plus("ombre")[0], niv = (saison.etages || saison.niveaux).find((n) => n.etage === 4);
const fin = finirMode({ mode: "ombre", saison, niv, difficulte: "normal", personnages: P, reels: P, inventaire: [], DATA, nFinal: 2 }, { equipes: [{ membres: EQ }, { membres: EQ2.map((x) => (x === "beta8011" ? "fugue" : x === "ruanmei" ? "lingsha" : x)) }] }, []);
verif(fin.equipes.length === 2, "équipes choisies à la main : résultat complet avec un cône de la bêta");
const o = (id, r, beta) => ({ id, r, jeu: { beta } });
verif(betaEnTete([o("a", 5), o("b", 5, true), o("c", 4), o("d", 4, true), o("e", 4)]).map((x) => x.id).join("") === "badce", "Infos du jeu : bêta en tête de sa rareté, le reste dans le même ordre");

// Contre-rupture : base 1 600 au niveau 80 au lieu de 3 767,55, sans multiplicateur d'élément (feu × 2), base + 15 % avec Luciole.
const faux = brancherBeta({ KITS: {}, nivA: () => 80, baseRupt: () => 3767.55, E: () => false, T: () => false });
const meneuse = { name: "luminescence", alive: true, buffs: {} };
const part = (on) => faux.rupture({ fin: { on }, g: {}, allies: [meneuse], rand: () => 1, get: (n) => (n === "luminescence" ? meneuse : null) }, meneuse, 2);
verif(BASE_CONTRE.length === 80 && Math.abs(part(true) * 3767.55 * 2 - 1600 * 1.15) < 1e-6 && part(false) === 1, "contre-rupture : base 1 600, sans élément, seulement pendant le Chœur");

// Ensemble 136 porté par Luciole, ensemble 135, cônes signature, E4 de Luciole et ultime d'Apatris : aussi sur une barre de robustesse vidée.
const kits = brancherBeta({ KITS: {}, nivA: () => 80, baseRupt: () => 3767.55, E: (u, n) => !!u && n <= (u.e || 0), T: () => false });
const scene = (lu, tb, ap) => ({ fin: { on: true, aube: true, n: 1, e: 0, vit: new Map() }, g: {}, allies: [lu, tb, ap].filter(Boolean), say() {}, cleCapa: () => "", rand: () => 1, get: (n) => ({ luminescence: lu, mcfinalite: tb, apatris: ap })[n] || null });
const perso = (name, plus) => ({ name, alive: true, buffs: {}, ...plus });
const egal = (a, b) => Math.abs(a - b) < 1e-9;
const lu136 = perso("luminescence", { set4: "136" }), lu = perso("luminescence", { set4: "135", cone5: [0.3, 0.5, 0.12], e: 4, buffs: { apaPen: 3 } });
verif(egal(kits.bonus(scene(lu136), lu136, lu136, "ult", {}).cd, 0.18), "ensemble 136 : DGT CRIT de l'équipe aussi quand Luciole le porte");
const pc = kits.perce(scene(lu, null, perso("apatris")), lu);
verif(egal(pc.pen, 0.35) && egal(pc.ign, 0.27), "barre vidée : PÉN de RÉS (E4, Apatris) et DÉF ignorée (135, cône 23068)");
const tb = (cone5) => perso("mcfinalite", { heraut: "luminescence", cone5 }), seule = perso("luminescence", {});
verif(egal(kits.rupture(scene(seule, tb([0.4, 0.2, 20, 0.3, 0])), seule, 2) / kits.rupture(scene(seule, tb(null)), seule, 2), 1.2), "barre vidée : + 20 % de DGT de Rupture du cône 23070");

// Fiche de Clockwork Princess : robustesse vidée = contre-rupture sur la robustesse max entière, surplus gardé ; le plus à gauche mène ; +100 % d'énergie pour Luciole seule.
const coupsC = [], regles = brancherBeta({ KITS: {}, nivA: () => 80, baseRupt: () => 3767.55, E: () => false, T: () => false, gainFixe() {}, changerVit() {}, encRupture: (s, u, el, rob) => coupsC.push(`${u.name} ${rob}`) });
const mechant = () => ({ alive: true, tough: 10, toughMax: 100, spd: 100, d: {}, nom: "x" });
const casse = (s, e) => { regles.robustesse(s, e, { owner: seule, o: {} }, 25); e.broken = true; e.tough = 0; regles.rompue(s, e); };
const frappe = (s, e, rob) => regles.robustesse(s, e, { owner: seule, o: {} }, rob);
const a = mechant(), sa = scene(seule, tb(null)), b = mechant(), sb = { ...scene(seule, tb(null)) };
casse(sa, a); verif(coupsC.join() === "luminescence 100" && a.contreRob === 15 && !!a.songe, "Luciole mène : 1 contre-rupture à la Rupture, 15 de surplus");
frappe(sa, a, 34); frappe(sa, a, 1); verif(coupsC.join() === "luminescence 100,luminescence 100", "Songe : seuil de 50, DGT toujours sur 100");
coupsC.length = 0; sb.allies = [sb.allies[1], sb.allies[0]];
casse(sb, b); frappe(sb, b, 300); verif(coupsC.join() === "luminescence 100" && !b.songe, "Pionnier à gauche : il mène, une seule contre-rupture par ennemi, pas de Songe");
const sc = scene(seule, tb(null)); sc.fin.on = false;
frappe(sc, mechant(), 10); const pourLuciole = sc.fin.e; regles.robustesse(sc, mechant(), { owner: sc.allies[1], o: {} }, 10);
verif(pourLuciole === 40 && sc.fin.e === 60, "énergie de la Finalité : 40 pour 10 de robustesse retirés par Luciole, 20 par un allié");
const sd = { ...scene({ ...seule, alive: false }, tb(null)) }; sd.fin.debut = true; regles.verif(sd);
verif(!sd.fin.on, "le Chœur finit si la meneuse tombe");
if (ko) process.exit(1);
