/**
 * note.js — note du build d'un personnage : ce qu'il vaut avec ses statistiques, ses reliques, son cône et ses eidolons.
 *
 * Banc fixe (data/reference/banc-note.json, tools/tierlist/banc.mjs) : pour chaque personnage, sa meilleure équipe de la tier list dans chacun des 4 modes,
 * avec les mêmes alliés équipés comme la référence, les mêmes ennemis et les mêmes graines pour tous les joueurs. Seul SON équipement change d'un compte à l'autre.
 *   force     temps de la référence (E0, cône du guide) / son temps : tout compte, eidolons et cône compris. 1 = la référence.
 *   reliques  la même mesure contre une référence qui a SES eidolons et SON cône : il ne reste que le niveau, les traces et les reliques.
 *   utiles    améliorations de sous-stats utiles que son panneau montre, au-dessus d'un personnage sans aucune sous-stat (`ref` : celles de la référence, 26 au plus).
 *   objectifs part atteinte des statistiques que le guide demande (objectifs), pour ceux dont l'équipement change à peine la durée d'un combat : soutiens,
 *             soigneurs (Ruan Mei : 96,6 % sans aucune sous-stat, 94,2 % avec dix) et `banc.appoint`, moins d'un quart des DGT de leur équipe (Sampo : 7 %).
 * Rang (demandes du joueur, 31/12/2026 : le % comparé au guide, égaler le guide donne S) : SEUILS, les mêmes pour tous, sur `objectifs` s'il existe, sinon `reliques`.
 * Catégories du classement (demande du joueur, 31/12/2026), toutes rapportées à la même référence :
 *   e0s0   sans eidolon, le même cône facile à avoir pour tous ;   e0s1   sans eidolon, cône signature S1 ;   e2s1   E2 et cône signature S1 ;
 *   libre  le vrai build. e0s1 et e2s1 demandent d'avoir vraiment le cône, et au moins E2 (categories ; la base le revérifie).
 */
import { equiperReference } from "./sim/reference.js";
import { ROLLS } from "./sim/palier.js";
import { kitPour, aDesStats, ajusterMineures, panneauCourant, progression } from "./sim/profils.js";
import { coneParId, trouverCone } from "./sim/catalogue-cones.js";
import { moitiesDe } from "./sim/modes.js";
import { guideDe } from "./sim/builds.js";
import { GUIDES_JEU } from "./sim/guides-jeu.js";
import { tempsCombat } from "./avenir.js";
import { role } from "./roles.js";

export const COMBATS = 10; // par combat du banc et par version du personnage
const GRAINE = 50, ETAGE = { chaos: 12, fiction: 4, ombre: 4 };
/** Alliés qui font rejouer l'attaquant : réglés un peu plus lents que lui, comme dans la tier list (tools/tierlist/echelle.mjs). */
const AVANCEURS = ["sunday", "bronya"];
export const RANGS = ["SSS", "SS", "S", "A", "B", "C", "D", "E"];
export const CATS = ["e0s0", "e0s1", "e2s1", "libre"];
/** Statistiques montrées au classement, dans l'ordre de l'écran : celles que le guide demande au personnage, cinq au plus. */
export const STATS = ["atk", "hp", "def", "spd", "cr", "cd", "brk", "elation", "ehr", "res", "err", "heal", "dmg"];
/** SSS, SS, S, A, B, C, D ; dessous, E. S : le guide, à un point près (la mesure bouge d'autant). SS et SSS : des reliques rares, mais que chacun peut avoir. */
export const SEUILS = [1.05, 1.02, 0.99, 0.9, 0.8, 0.7, 0.6];
export const valeurDe = ({ reliques, objectifs: o }) => (o ? o.v : reliques);
/** Lettre d'une note. Arrondi au point, comme à l'écran : la mesure ne dit pas mieux. */
export const rangDe = (x) => RANGS[SEUILS.findIndex((s) => Math.round(valeurDe(x) * 100) / 100 >= s)] || "E";

export const kitDe = (p) => p.kit || kitPour(p);
/** Saisons du banc → parties à jouer, par mode. `modes` : { chaos, fiction, ombre, arbitrage } (data/modes/*.json). */
export const partiesDuBanc = (banc, modes) => Object.fromEntries(Object.entries(banc.saisons).map(([mode, ids]) => [mode, ids.flatMap((id) => {
  const s = modes[mode].find((x) => x.id === id);
  return mode === "arbitrage" ? s.niveaux.flatMap((n) => moitiesDe(mode, s, n)) : moitiesDe(mode, s, s.etages.find((x) => x.etage === ETAGE[mode]));
})]));

/** Le cône porté, sous la forme attendue par reference.js ; null : aucun, ou inconnu du catalogue. */
function porte(p) {
  const c = p.cone, k = c && (coneParId(c.id) || trouverCone(c.nom)), idJeu = c && (c.idJeu || (k && k.idJeu));
  return idJeu ? { idJeu, s: c.s || 1 } : null;
}

/** Ce personnage peut-il entrer dans chaque catégorie ? null : oui, sinon pourquoi. `signature` : son cône signature, `aCone` : le joueur l'a sur son compte. */
export function categories(p, { signature, aCone }) {
  const cone = !signature ? "Ce personnage n'a pas de cône signature." : aCone ? null : "Il faut avoir son cône signature.";
  return { e0s0: null, e0s1: cone, e2s1: cone && signature && (p.eidolon || 0) < 2 ? "Il faut avoir E2 et son cône signature." : cone || ((p.eidolon || 0) < 2 ? "Il faut avoir au moins E2." : null), libre: null };
}
/** Le même personnage ramené à des eidolons et un cône fixes, cône niveau 80 : ses reliques, son niveau et ses traces ne bougent pas. */
function ramener(p, eidolon, { idJeu, nom, s }) {
  const k = trouverCone(nom);
  return { ...p, panneau: p.panneau || progression(p), eidolon, exEidolon: false, cone: { ...(k ? { id: k.id } : {}), idJeu: String(idJeu), nom, s, niveau: 80, elevation: 6 } };
}
const champ = (k) => k.replace("_pct", "").replace(/^dmg_.*/, "dmg");
/** Statistiques que le guide demande : sous-stats, objectifs, stats principales. */
const demandees = (nu) => { const g = guideDe(nu) || {}; return [...new Set([...(g.subs || (g.jeu || {}).subs || []).map(champ), ...Object.keys(g.cibles || {}), ...Object.values(g.mains || {}).map((x) => champ(x.split("/")[0]))])]; };
const panneau = (p) => { const x = panneauCourant(p); return ajusterMineures(x, x.stats || {}, p.traces || null); };

/** Améliorations de sous-stats utiles visibles sur le panneau : écart avec `nu`, le même personnage sans aucune sous-stat. */
export function ameliorationsUtiles(p, nu) {
  const moi = panneau(p);
  // Valeur d'une amélioration ; stat qui n'existe qu'en principale : la sienne / 11,1, comme pour les autres (43,2 / 3,888 = 64,8 / 5,832).
  const pct = (k) => ((nu.base[k] || 0) * ROLLS[`${k}_pct`].v) / 100;
  const UN = { hp: pct("hp"), atk: pct("atk"), def: pct("def"), spd: ROLLS.spd.v, cr: ROLLS.cr.v, cd: ROLLS.cd.v, brk: ROLLS.brk.v, ehr: 3.888, res: 3.888, err: 1.75, heal: 3.11, dmg: 3.5 };
  // Au-delà, la statistique n'apporte plus rien : 100 % de Taux CRIT, chances d'application demandées par le guide.
  const PLAFOND = { cr: 100, ehr: Math.max(nu.stats.ehr || 0, ((guideDe(nu) || {}).cibles || {}).ehr || Infinity) };
  let n = 0;
  for (const k of demandees(nu)) if (UN[k]) n += (Math.min(PLAFOND[k] || Infinity, moi[k] || 0) - (nu.stats[k] || 0)) / UN[k];
  return Math.max(0, Math.round(n * 10) / 10);
}

/** Ces statistiques comptent toujours plus. Les autres sont des paliers : VIT, chances d'application, RÉS, recharge, Taux CRIT. */
const EFFET = new Set(["hp", "atk", "def", "cd", "brk", "elation", "heal"]);
/**
 * Objectifs du guide : pour chacun, le chemin fait entre la valeur nue du personnage et ce que l'équipement de référence `ref` (même cône) en atteint, 100 % au plus :
 * une statistique en trop n'en rachète pas une qui manque. v : la moyenne. CRIT d'un soigneur : moitié moins, il ne soigne ni ne protège mieux avec.
 * Tous atteints : ce qui dépasse sur les EFFET ajoute un cinquième (50 % au plus chacune). l : [stat, la sienne (null : jamais lue), visée].
 */
export function objectifs(p, ref, r) {
  const g = guideDe(ref) || {}, moi = panneau(p), lui = panneau(ref), nue = { ...ref.base, cr: 5, cd: 50 }, cib = { ...(g.cibles || {}) }, l = [];
  const cordes = ((GUIDES_JEU[ref.gameId] || {}).mains || {}).corde || [];
  if (!cib.err && cordes.length === 1 && cordes[0] === "err") cib.err = 19.44; // seulement si le guide du jeu ne conseille aucune autre corde (Ruan Mei : Rupture aussi)
  let poids = 0, base = 0, plus = 0, effets = 0;
  for (const [k, c] of Object.entries(cib)) {
    const n = nue[k] || 0, vise = EFFET.has(k) ? lui[k] : Math.min(c, lui[k]);
    if (!(c && vise > n * 1.02)) continue; // déjà là sans relique
    if (moi[k] == null) { l.push([k, null, Math.round(vise * 10) / 10]); continue; } // jamais lue : ce n'est pas un objectif raté
    const x = (moi[k] - n) / (vise - n), q = r === "survie" && ["cr", "cd"].includes(k) ? 0.5 : 1;
    poids += q; base += q * Math.max(0, Math.min(1, x));
    if (EFFET.has(k)) { effets += q; plus += q * Math.max(0, Math.min(0.5, x - 1)); }
    l.push([k, moi[k], vise].map((v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v)));
  }
  if (!poids) return null;
  const b = base / poids;
  return { v: Math.round((b >= 0.99 && effets ? b + (0.2 * plus) / effets : b) * 1000) / 1000, l };
}

const surObjectifs = (kit, r, banc) => r !== "attaquant" || (banc.appoint || []).includes(kit);
/** Objectifs d'un personnage noté dessus, sans combat ; null pour les autres. */
export function objectifsDe(p, { banc, persos, cones }) {
  const kit = kitDe(p), gameId = Object.keys(persos).find((id) => !(id > 8000 && id % 2) && kitPour({ nom: persos[id].nom, gameId: id }) === kit), cone = porte(p);
  const r = gameId && role({ id: kit, voie: persos[gameId].voie });
  return gameId && banc.equipes[kit] && surObjectifs(kit, r, banc) ? objectifs(p, equiperReference(persos, cones, { portes: cone ? { [gameId]: cone } : {}, seul: gameId })[kit], r) : null;
}

/** `cats` : { e0s1: cône signature | null, e2s1: idem }, seulement pour un joueur du classement ; absent : la note seule. `persos` : persos.json, `cones` : liste de cones.json, `parties` : partiesDuBanc. null : personnage sans banc (bêta, trop récent) ou jamais lu. */
export function preparerNote(p, { banc, persos, cones, parties, cats = null }) {
  const kit = kitDe(p), equipes = banc.equipes[kit];
  if (!equipes || !aDesStats(p)) return null;
  const R = equiperReference(persos, cones), ref = R[kit], cone = porte(p), portes = cone ? { [ref.gameId]: cone } : {};
  const memes = { eidolon: p.eidolon || 0, exEidolon: p.exEidolon === true };
  const egal = { ...equiperReference(persos, cones, { portes, seul: ref.gameId })[kit], ...memes }, nu = equiperReference(persos, cones, { portes, rolls: 0, seul: ref.gameId })[kit];
  const moi = { ...p, id: kit, kit, modeMain: false, surcharge: undefined }, taches = []; // jamais les réglages de simulation du joueur : le banc est le même pour tous
  // Mêmes eidolons et même cône que la référence : une seule comparaison suffit.
  const pareil = !memes.exEidolon && ref.eidolon === memes.eidolon && (!cone || (String(cone.idJeu) === ref.cone.idJeu && cone.s === ref.cone.s)), versions = pareil ? [ref, moi] : [ref, moi, egal];
  const r = role({ id: kit, voie: persos[ref.gameId].voie }), numero = {}, stats = {}, utiles = ameliorationsUtiles(p, nu), guide = ameliorationsUtiles(egal, nu);
  if (cats) {
    const sig = (id) => ({ idJeu: id, nom: cones.find((c) => String(c.id) === String(id)).nom, s: 1 }), K = STATS.filter((k) => demandees(nu).slice(0, 5).includes(k));
    const B = { e0s0: ramener(moi, 0, equiperReference(persos, cones, { cone: "accessible", seul: ref.gameId })[kit].cone), ...(cats.e0s1 ? { e0s1: ramener(moi, 0, sig(cats.e0s1)) } : {}), ...(cats.e2s1 ? { e2s1: ramener(moi, 2, sig(cats.e2s1)) } : {}), libre: moi };
    for (const [c, x] of Object.entries(B)) {
      const s = panneau(x);
      stats[c] = { ...Object.fromEntries(K.filter((k) => Number.isFinite(s[k])).map((k) => [k, Math.round(s[k] * 10) / 10])), utiles };
      // Un soutien ne joue pas ses builds ramenés : il y est classé sur ses améliorations utiles. Un build déjà joué ne l'est pas deux fois.
      if (c === "libre" || (x.eidolon === memes.eidolon && !memes.exEidolon && cone && x.cone.idJeu === String(cone.idJeu) && x.cone.s === cone.s && progression(p).cone.niveau === 80)) numero[c] = 1;
      else if (r === "attaquant") numero[c] = versions.push(x) - 1;
    }
  }
  for (const [v, x] of versions.entries()) for (const [mode, membres] of Object.entries(equipes)) {
    const personnages = Object.fromEntries(membres.map((m) => [m, m === kit ? x : R[m]]));
    // Le meneur de l'équipe est toujours en premier dans le banc.
    for (const a of AVANCEURS) if (a !== kit && personnages[a]) personnages[a] = { ...personnages[a], stats: { ...personnages[a].stats, spd: Math.min(personnages[a].stats.spd, personnages[membres[0]].stats.spd - 4) } };
    parties[mode].forEach((_, k) => taches.push({ v, mode, k, membres, personnages, parties: parties[mode], choix: ((banc.choix[kit] || {})[mode] || [])[k] || null, deb: GRAINE, n: COMBATS }));
  }
  return { kit, role: r, taches, versions: versions.length, pareil, numero, stats, objectifs: surObjectifs(kit, r, banc) ? objectifs(p, egal, r) : null, utiles, guide };
}

/** Résultats des tâches (evaluerEquipe, dans l'ordre) → note. */
export function finirNote({ role: r, taches, versions, pareil, numero, stats, objectifs: o, utiles, guide }, resultats) {
  const T = Array.from({ length: versions }, () => []);
  taches.forEach((x, i) => { for (const c of resultats[i].l) T[x.v].push(Math.log(tempsCombat(x.mode, c, resultats[i].limite))); });
  const contre = (a, b = 1) => Math.exp(T[a].reduce((s, y, i) => s + y - T[b][i], 0) / T[b].length);
  const force = contre(0), reliques = contre(pareil ? 0 : 2), c3 = (x) => Math.round(x * 1000) / 1000;
  const cats = Object.fromEntries(Object.keys(stats).map((c) => [c, { note: c3(r === "attaquant" || c === "libre" ? contre(0, numero[c]) : utiles / guide), stats: stats[c] }]));
  return { role: r, force, reliques, utiles, rang: rangDe({ reliques, objectifs: o }), ...(o ? { objectifs: o } : {}), ref: guide, ...(cats.libre ? { cats } : {}) };
}

/**
 * Lignes envoyées au classement, une par catégorie ouverte. La base lit elle-même les eidolons et le cône dans le compte enregistré, et refuse une catégorie sans droit.
 * [] : note calculée avant l'inscription, ou statistiques remplies à la main (elles ne prouvent rien).
 */
export function lignesClassement(p, note) {
  if (!["hoyolab", "uid"].includes(p.source)) return [];
  return Object.entries(note.cats || {}).map(([cat, x]) => ({ id: p.id, perso: kitDe(p), cat, note: Math.min(99, x.note), stats: x.stats }));
}
