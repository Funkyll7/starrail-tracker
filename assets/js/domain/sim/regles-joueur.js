/**
 * regles-joueur.js — réglages du joueur appliqués au simulateur, sans toucher au code des kits.
 *
 * Stockés sur le perso du compte (p.surcharge, synchronisé avec le reste) :
 *   { mult: { basic, skill, ult, fua, dot, elation, tous },        multiplicateurs de DGT (1 = inchangé)
 *     stats: { atk, spd, cr, cd, dmg, err, brk, ehr },             ajouts (atk / dmg / cr / cd / err / brk / ehr en %, spd en points)
 *     regles: [ { id, actif, quand, alors, valeur, tours, note } ] } « quand X, alors Y »
 *
 * quand : debutCombat, debutTour, apresUltime, apresCompetence, apresAttaqueAllie, touche, debutVague
 * alors : energie (+valeur), avance (valeur % d'avance d'action), bonusDgt (+valeur % DGT, tours),
 *         vit (+valeur % VIT, tours), dgtAdd (DGT additionnels : valeur % ATQ sur la cible principale),
 *         defEnnemi (DÉF ennemie −valeur %, tours, pour toute l'équipe), pc (+valeur PC)
 * Les durées en tours se comptent au début des tours du perso qui porte la règle.
 */

export const QUAND = {
  debutCombat: "au début du combat",
  debutTour: "au début de son tour",
  apresUltime: "après son ultime",
  apresCompetence: "après sa compétence",
  apresAttaqueAllie: "après l'attaque d'un allié",
  touche: "quand un ennemi le touche",
  debutVague: "au début de chaque vague",
};
export const ALORS = {
  energie: { t: "gagne de l'énergie", u: "", duree: false },
  avance: { t: "avance son action de", u: "%", duree: false },
  bonusDgt: { t: "DGT infligés +", u: "%", duree: true },
  vit: { t: "VIT +", u: "%", duree: true },
  dgtAdd: { t: "DGT additionnels (% ATQ) :", u: "%", duree: false },
  defEnnemi: { t: "DÉF des ennemis −", u: "%", duree: true },
  pc: { t: "gagne des PC :", u: "", duree: false },
};
export const KINDS = { basic: "ATQ normale", skill: "Compétence", ult: "Ultime", fua: "ATQ de suivi", dot: "DGT sur la durée", elation: "Comidégâts", tous: "Tous les DGT" };
export const STATS = { atk: ["ATQ", "%"], spd: ["VIT", ""], cr: ["Taux CRIT", "%"], cd: ["DGT CRIT", "%"], dmg: ["Bonus DGT", "%"], err: ["Régén. d'énergie", "%"], brk: ["Effet de Rupture", "%"], ehr: ["Chance d'application", "%"] };

/** Stats ajoutées par le joueur (appelé par profils.js sur st). */
export function appliquerStats(st, surcharge) {
  const s = (surcharge && surcharge.stats) || {};
  const n = (k) => (Number.isFinite(s[k]) ? s[k] : 0);
  if (n("atk")) st.atk *= 1 + n("atk") / 100;
  if (n("spd")) st.spd += n("spd");
  for (const k of ["cr", "cd", "dmg", "err", "brk", "ehr"]) if (n(k)) st[k] = (st[k] || 0) + n(k) / 100;
}

/** Multiplicateur de DGT du joueur pour un coup. */
export function multJoueur(u, kind, o) {
  const m = u && u.surcharge && u.surcharge.mult;
  if (!m) return 1;
  const cle = o.elation != null ? "elation" : o.dot ? "dot" : kind;
  const v = (k) => (Number.isFinite(m[k]) && m[k] > 0 ? m[k] : 1);
  return v(cle) * v("tous");
}

/** Bonus temporaires posés par les règles (bonusDgt, defEnnemi) en vigueur pour un coup de `u`. */
export function bonusRegles(s, u) {
  let dmg = 0;
  let ign = 0;
  for (const x of s.allies || []) {
    for (const b of x.reglesTemp || []) {
      if (b.type === "bonusDgt" && x === u) dmg += b.val / 100;
      if (b.type === "defEnnemi") ign += b.val / 100;
    }
  }
  return { dmg, ign };
}

/** Déclenche les règles « quand evt » de `u` (ou de tous les alliés si u est null). */
export function declencher(s, evt, u, api) {
  if (s.reglesEnCours > 4) return; // pas de boucle infinie (une règle qui en déclenche une autre)
  const liste = u ? [u] : (s.allies || []).filter((x) => !x.mem);
  s.reglesEnCours = (s.reglesEnCours || 0) + 1;
  try {
    for (const x of liste) {
      const regles = (x.surcharge && x.surcharge.regles) || [];
      for (const r of regles) {
        if (r.actif === false || r.quand !== evt || !x.alive) continue;
        appliquer(s, x, r, api);
      }
    }
  } finally {
    s.reglesEnCours -= 1;
  }
}

function appliquer(s, x, r, api) {
  const v = Number(r.valeur) || 0;
  const tours = Math.max(1, Number(r.tours) || 1);
  switch (r.alors) {
    case "energie": if (x.energy !== null && x.energy !== undefined) api.gain(x, v); break;
    case "avance": api.avance(x, v / 100); break;
    case "pc": for (let i = 0; i < v; i++) api.pc(); break;
    case "dgtAdd": api.dgtAdd(x, v / 100); break;
    case "vit": {
      x.reglesTemp = x.reglesTemp || [];
      x.reglesTemp.push({ type: "vit", val: v, tours, id: r.id });
      api.vit(x, v / 100);
      break;
    }
    case "bonusDgt":
    case "defEnnemi":
      x.reglesTemp = x.reglesTemp || [];
      x.reglesTemp.push({ type: r.alors, val: v, tours, id: r.id });
      break;
    default: break;
  }
  s.say && s.say(`Règle du joueur (${x.name}) : ${QUAND[r.quand] || r.quand} → ${(ALORS[r.alors] || {}).t || r.alors} ${v}`);
}

/** Début du tour de `u` : décompte des bonus temporaires (retire la VIT à l'expiration). */
export function decompter(s, u, api) {
  if (!u.reglesTemp || !u.reglesTemp.length) return;
  for (const b of u.reglesTemp) b.tours -= 1;
  for (const b of u.reglesTemp.filter((b) => b.tours < 0)) if (b.type === "vit") api.vit(u, -b.val / 100);
  u.reglesTemp = u.reglesTemp.filter((b) => b.tours >= 0);
}

export function aDesReglages(p) {
  const s = p && p.surcharge;
  if (!s) return false;
  return Object.values(s.mult || {}).some((v) => Number.isFinite(v) && v !== 1) || Object.values(s.stats || {}).some((v) => Number.isFinite(v) && v !== 0) || (s.regles || []).some((r) => r.actif !== false);
}

/**
 * Chiffre d'une capacité, modifiable par le joueur depuis la fiche Savoir / Kit (p.surcharge.params).
 * Dans un kit : `P(a, "ult.mult", 3.0)` au lieu de `3.0`. Le mnémesprit lit ceux de son invocateur.
 * Les clés sont listées dans la fiche de revue du perso (capacites[].params).
 */
export function P(u, cle, defaut) {
  const x = u && u.mem ? u.owner : u;
  const v = x && x.surcharge && x.surcharge.params ? x.surcharge.params[cle] : undefined;
  return Number.isFinite(v) ? v : defaut;
}
