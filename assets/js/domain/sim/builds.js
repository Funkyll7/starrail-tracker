/**
 * builds.js — plusieurs équipements par perso, et la source des stats simulées.
 *
 * Un perso a toujours deux builds « virtuels » et autant de builds perso qu'on veut :
 *   reliques  son panneau réel (stats, sets, cône enregistrés sur la fiche) ;
 *   guide     les stats finales d'un guide (sets et cône recommandés, cf. guides.js),
 *             ramenées au cône que le perso porte vraiment ;
 *   b…        builds enregistrés par le joueur (perso.builds), modifiables.
 *
 * Un build donne des stats de PANNEAU avec SES sets. Les « stats sans bonus de sets »
 * en sont déduites (bonus de panneau des sets retirés) : c'est la base sur laquelle
 * l'optimiseur essaie les autres sets.
 *
 * Source des stats d'une simulation (choisie au lancement) :
 *   reliques  le panneau réel de chaque perso ;
 *   guides    le build du guide de chaque perso (panneau réel si pas de guide) ;
 *   choisis   le build sélectionné sur la fiche de chaque perso (perso.buildChoisi) ;
 *   mieux     le guide, seulement pour les persos moins bien équipés que lui (guideUtile).
 */

import { equipementHypothetique, kitPour, bonusPoetesse, baseDe } from "./profils.js";
import { GUIDES, GUIDES_ALIAS, PANNEAUX_JEU } from "./guides.js";
import { GUIDES_JEU } from "./guides-jeu.js";
import { CAVERNES, PLANAIRES, trouverCaverne, trouverPlanaire } from "./sets.js";

export const SOURCES_STATS = [
  ["reliques", "mes reliques"],
  ["guides", "guides (stats recommandées)"],
  ["choisis", "build choisi sur chaque fiche"],
  ["mieux", "guide pour les moins bien équipés"],
];

export const CHAMPS_BUILD = [
  ["hp", "PV", ""], ["atk", "ATQ", ""], ["def", "DÉF", ""], ["spd", "VIT", ""],
  ["cr", "Taux CRIT", " %"], ["cd", "DGT CRIT", " %"], ["dmg", "Bonus DGT", " %"],
  ["brk", "Effet de Rupture", " %"], ["err", "Régén. d'énergie (bonus)", " %"],
  ["ehr", "Chances d'app.", " %"], ["res", "RÉS aux effets", " %"], ["heal", "Soins", " %"], ["elation", "Allégresse", " %"],
];

const conePour = (c) => (c ? { id: c.id, nom: c.nom, s: c.s || 1 } : null);

/** Guide du perso (clé : son kit, sinon son id), ou null. */
export function guideDe(perso) {
  if (!perso) return null;
  const k = perso.kit || kitPour(perso);
  const de = (x) => GUIDES[x] || GUIDES[GUIDES_ALIAS[x]];
  return GUIDES[perso.gameId] || de(k) || de(perso.id) || de(AUTRE_CLE[k]) || guideDuJeu(perso);
}
/** Guides enregistrés sous un autre nom que le kit du perso. */
const AUTRE_CLE = { sw999: "silverwolflv999" };

/* Guide du jeu : il donne les pièces, pas de panneau. On garde les sous-stats du joueur et on ne change que ce qui sort du guide. */
const MAIN = { hp_pct: 43.2, atk_pct: 43.2, def_pct: 54, cr: 32.4, cd: 64.8, ehr: 43.2, heal: 34.56, spd: 25.032, dmg: 38.88, brk: 64.8, err: 19.44 }; // 5★ +15
const ELEM_MAIN = { ice: "dmg_ice", wind: "dmg_wind", fire: "dmg_fire", imag: "dmg_imaginary", lightning: "dmg_lightning", quantum: "dmg_quantum", phys: "dmg_physical" };
const SLOTS = { corps: 3, pieds: 4, sphere: 5, corde: 6 };
const enJeu = (k, perso) => (k === "dmg" ? ELEM_MAIN[perso.element] || "dmg" : k);

function guideDuJeu(perso) {
  const j = GUIDES_JEU[perso.gameId];
  if (!j) return null;
  const nom = (liste, id) => (liste.find((x) => String(x.idJeu) === String(id)) || {}).nom;
  const retenu = (n, l, ids, trouver) => {
    const m = (perso.sets || []).find((x) => x.n >= n && trouver(x.nom) && ids.includes(Number(trouver(x.nom).idJeu)));
    return { nom: m ? m.nom : nom(l, ids[0]), n };
  };
  return {
    source: { nom: "Guide du jeu", url: j.url || "", site: j.site || "" }, jeu: { s4: j.s4.map((x) => nom(CAVERNES, x)), s2: j.s2.map((x) => nom(PLANAIRES, x)), subs: j.subs, cones: j.cones },
    sets: [retenu(4, CAVERNES, j.s4, trouverCaverne), retenu(2, PLANAIRES, j.s2, trouverPlanaire)],
    mains: Object.fromEntries(Object.entries(j.mains).map(([k, l]) => [k, l.join("/")])), cibles: j.cibles || {},
  };
}

/** Emplacements dont la statistique principale n'est pas une de celles du guide : [{ slot, de, vers }]. */
function mainsAChanger(perso, g) {
  return Object.entries(SLOTS).flatMap(([nom, slot]) => {
    const p = (perso.reliques || []).find((x) => x.slot === slot), l = String((g.mains || {})[nom] || "").split("/").filter(Boolean);
    return p && p.main && l.length && !l.some((k) => enJeu(k, perso) === p.main.k) ? [{ slot, de: p.main, vers: l[0] }] : [];
  });
}

/** Aucune statistique connue (autre Voie du Pionnier, jamais lue) : le panneau complet du guide, sinon null (rien à modifier). */
function buildComplet(perso, g) {
  const p = PANNEAUX_JEU[perso.gameId];
  return p ? { id: "guide", nom: "Guide du jeu", stats: { ...p.stats }, sets: g.sets, cone: { ...p.cone }, base: { ...p.base }, guide: g, virtuel: true, change: true } : null;
}

function buildDuJeu(perso, g) {
  if (!(perso.stats || {}).hp) return buildComplet(perso, g);
  const ch = mainsAChanger(perso, g), stats = { ...(perso.stats || {}) };
  const ajoute = (k, v) => {
    if (k.startsWith("dmg")) { if (k === enJeu("dmg", perso)) stats.dmg = (stats.dmg || 0) + v; return; }
    if (k.endsWith("_pct")) { const s = k.slice(0, -4); stats[s] = (stats[s] || 0) + (baseDe(perso, s).v * v) / 100; } else stats[k] = (stats[k] || 0) + v;
  };
  for (const c of ch) { ajoute(c.de.k, -c.de.v); ajoute(enJeu(c.vers, perso), MAIN[c.vers]); }
  const reliques = (perso.reliques || []).map((r) => { const c = ch.find((x) => x.slot === r.slot); return c ? { ...r, main: { k: enJeu(c.vers, perso), v: MAIN[c.vers] } } : r; });
  const s2 = equipementHypothetique({ ...perso, stats, reliques }, { sets: g.sets }).stats;
  for (const [k, v] of Object.entries(g.cibles)) s2[k] = Math.max(s2[k] || 0, v);
  const memes = (a, b) => a.every((x) => (b || []).some((y) => y.nom === x.nom && y.n >= x.n));
  return { id: "guide", nom: "Guide du jeu", stats: s2, sets: g.sets, cone: perso.cone ? { ...perso.cone } : null, reliques, guide: g, virtuel: true, change: ch.length > 0 || !memes(g.sets, perso.sets) };
}

/**
 * Copie du perso équipée d'un build. Les reliques importées ne correspondent plus :
 * on les retire (les PV / ATQ plats reprennent la valeur standard tête + mains).
 * Le panneau figé est retiré aussi : les stats du build sont déjà celles du niveau actuel.
 */
export function appliquerBuild(perso, build) {
  if (!build || build.id === "reliques") return perso;
  const q = { ...perso, stats: { ...(build.stats || {}) }, buildUtilise: build.id, buildNom: build.nom };
  if (build.sets) q.sets = build.sets.map((s) => ({ ...s }));
  if (build.cone !== undefined) q.cone = build.cone ? { ...build.cone } : null;
  if (build.base) q.base = { ...(perso.base || {}), ...build.base };
  q.reliques = build.reliques || [];
  if (!build.reliques) delete q.panneau;
  return q;
}

/**
 * Build « guide » ramené au cône que le perso porte (les stats du guide supposent son cône
 * recommandé : base et bonus du cône sont échangés). null si pas de guide.
 */
export function buildGuide(perso) {
  const g = guideDe(perso);
  if (!g) return null;
  if (g.jeu) return buildDuJeu(perso, g);
  const avecConeGuide = appliquerBuild(perso, { id: "guide", nom: "Guide", stats: g.stats, sets: g.sets, cone: g.cone, base: g.base });
  let stats = avecConeGuide.stats;
  let cone = g.cone;
  const memeCone = (a, b) => Boolean(a && b) && ((a.idJeu && b.idJeu && String(a.idJeu) === String(b.idJeu)) || (a.id && b.id && a.id === b.id) || (a.nom && a.nom === b.nom));
  if (perso.cone && !memeCone(perso.cone, g.cone)) {
    stats = equipementHypothetique(avecConeGuide, { cone: conePour(perso.cone) }).stats;
    cone = { ...perso.cone };
  }
  return { id: "guide", nom: `Guide (${g.source.nom})`, stats, sets: g.sets, cone, base: g.base, guide: g, virtuel: true };
}

/** Taux CRIT (en %) que l'ensemble de la Poétesse ajoute en combat selon la VIT ; 0 si le perso n'en porte pas 4 pièces. */
const critPoetesse = (sets, spd) => ((sets || []).some((x) => /Poétesse du déclin/.test(x.nom || "") && x.n >= 4) ? bonusPoetesse(spd || 0) * 100 : 0);

/**
 * Statistiques visées par le guide que le perso n'a pas : [{ k, moi, vise, max }]. `max` : valeur à ne pas dépasser.
 * Ensemble de la Poétesse : le guide demande 95 de VIT au plus, et son taux CRIT de combat se retire de l'objectif.
 */
export function ecartsGuide(perso, b, champs) {
  const c = b.guide.cibles || {}, moi = perso.stats || {}, poete = critPoetesse(b.sets, 1) > 0, l = [];
  for (const k of champs) {
    if (!(c[k] || k === "dmg") || !b.stats[k]) continue;
    const v = moi[k] || 0;
    let vise = b.stats[k];
    if (k === "spd" && poete) { if (v > vise) l.push({ k, moi: v, vise, max: true }); continue; }
    if (k === "cr") vise = Math.min(vise, 100 - critPoetesse(b.sets, Math.min(moi.spd || Infinity, b.stats.spd)));
    if (v < vise * 0.98) l.push({ k, moi: v, vise });
  }
  return l;
}

/**
 * Le build du guide si le perso est nettement moins bien équipé que lui, sinon null. Que le guide fasse vraiment
 * mieux dans une équipe se vérifie ensuite en combat (calcul.js, essaisGuides).
 * Guide du jeu : une pièce hors du guide, ou un objectif chiffré manqué de plus de 10 %.
 * Attaquant (le guide vise des CRIT) : stat principale × CRIT × bonus de DGT, 20 % de mieux au moins.
 * Autre rôle : une stat visée par le guide manque de plus de 25 %.
 */
export function guideUtile(perso) {
  const b = buildGuide(perso);
  if (!b) return null;
  const c = b.guide.cibles || {}, moi = perso.stats || {}, lui = b.stats || {};
  if (b.guide.jeu) return (b.change || Object.keys(c).some((k) => (moi[k] || 0) < c[k] * 0.9)) ? b : null;
  if (!moi.hp) return b; // aucune stat lue : le guide est la seule base
  if (c.cr || c.cd) {
    const k = ["atk", "hp", "def"].find((x) => c[x]) || "atk";
    const force = (s, sets) => (s[k] || 0) * (1 + (Math.min(100, (s.cr || 0) + critPoetesse(sets, s.spd)) / 100) * ((s.cd || 0) / 100)) * (1 + (s.dmg || 0) / 100);
    return force(lui, b.sets) > force(moi, perso.sets) * 1.2 ? b : null;
  }
  return Object.keys(c).some((k) => (moi[k] || 0) < (lui[k] || 0) * 0.75) ? b : null;
}

/** Personnage sans aucune statistique (jamais lu en jeu) : équipé comme son guide ; les autres sont rendus tels quels. */
export function guideSiNonLu(perso) {
  const b = perso && !(perso.stats || {}).hp ? buildGuide(perso) : null;
  return b ? appliquerBuild(perso, b) : perso;
}

/** Tous les builds d'un perso, virtuels compris, dans l'ordre d'affichage. */
export function listeBuilds(perso) {
  const out = [{ id: "reliques", nom: "Mes reliques", stats: perso.stats || {}, sets: perso.sets || [], cone: perso.cone || null, virtuel: true }];
  const g = buildGuide(perso);
  if (g) out.push(g);
  for (const b of perso.builds || []) if (b && !b.supprime) out.push(b);
  return out;
}

export function buildParId(perso, id) {
  return listeBuilds(perso).find((b) => b.id === id) || null;
}

/** Stats d'un build SANS les bonus de panneau de ses sets (base pour essayer d'autres sets). */
export function statsSansSets(perso, build = null) {
  const q = build ? appliquerBuild(perso, build) : perso;
  return equipementHypothetique(q, { sets: [] }).stats;
}

/** Copie des persos équipés selon la source choisie (le compte n'est pas modifié). */
export function persosAvecBuilds(personnages, source = "reliques") {
  if (source !== "guides" && source !== "choisis" && source !== "mieux") return personnages;
  const out = {};
  for (const [id, p] of Object.entries(personnages || {})) {
    if (!p || p.supprime) {
      out[id] = p;
      continue;
    }
    if (source === "mieux") {
      const g = guideUtile(p);
      out[id] = g ? appliquerBuild(p, g) : p;
      continue;
    }
    const voulu = source === "guides" ? "guide" : p.buildChoisi || "reliques";
    const b = voulu === "reliques" ? null : buildParId(p, voulu);
    out[id] = b ? appliquerBuild(p, b) : p;
  }
  return out;
}

/** Nouveau build perso, copié d'un build existant. */
export function copierBuild(source, nom) {
  return {
    id: `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    nom: nom || `Copie de ${source.nom}`,
    stats: { ...(source.stats || {}) },
    sets: (source.sets || []).map((s) => ({ ...s })),
    cone: source.cone ? { ...source.cone } : null,
    ...(source.base ? { base: { ...source.base } } : {}),
  };
}
