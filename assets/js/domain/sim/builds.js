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

import { equipementHypothetique, kitPour, bonusPoetesse } from "./profils.js";
import { GUIDES } from "./guides.js";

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
  return GUIDES[k] || GUIDES[perso.id] || null;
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
  q.reliques = [];
  delete q.panneau;
  return q;
}

/**
 * Build « guide » ramené au cône que le perso porte (les stats du guide supposent son cône
 * recommandé : base et bonus du cône sont échangés). null si pas de guide.
 */
export function buildGuide(perso) {
  const g = guideDe(perso);
  if (!g) return null;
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
 * Le build du guide si le perso est nettement moins bien équipé que lui, sinon null.
 * Attaquant (le guide vise des CRIT) : stat principale × CRIT × bonus de DGT, 20 % de mieux au moins.
 * Autre rôle : une stat visée par le guide manque de plus de 25 %.
 */
export function guideUtile(perso) {
  const b = buildGuide(perso);
  if (!b) return null;
  const c = b.guide.cibles || {}, moi = perso.stats || {}, lui = b.stats || {};
  if (!moi.hp) return b; // aucune stat lue : le guide est la seule base
  if (c.cr || c.cd) {
    const k = ["atk", "hp", "def"].find((x) => c[x]) || "atk";
    const force = (s, sets) => (s[k] || 0) * (1 + (Math.min(100, (s.cr || 0) + critPoetesse(sets, s.spd)) / 100) * ((s.cd || 0) / 100)) * (1 + (s.dmg || 0) / 100);
    return force(lui, b.sets) > force(moi, perso.sets) * 1.2 ? b : null;
  }
  return Object.keys(c).some((k) => (moi[k] || 0) < (lui[k] || 0) * 0.75) ? b : null;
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
