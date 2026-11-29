/**
 * profils.js — du personnage tel qu'il est enregistré dans le compte aux
 * stats qu'attend le simulateur.
 *
 * Le compte stocke ce que le jeu AFFICHE (pourcentages en %, 51,5 pour 51,5 %),
 * le simulateur travaille en fractions (0,515). Ce fichier fait la conversion
 * et ajoute ce que le panneau du jeu ne montre pas : les bonus CONDITIONNELS
 * des sets (Poétesse 4p) et l'effet du cône de Tribbie.
 */

import { DEFAUTS, KITS_SIMULES } from "./battle.js";

/** Normalise un nom : minuscules, sans accents ni ponctuation. */
export function cle(nom) {
  return String(nom || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Nom du perso (FR ou EN, normalisé) → kit du simulateur.
 * Correspondance EXACTE : « Robin » n'est pas « Robin • Summeretto ».
 */
const KIT_PAR_NOM = {
  castorice: "castorice",
  tribbie: "tribbie",
  luocha: "luocha",
  sunday: "sunday",
  ruanmei: "ruanmei",
  gallagher: "gallagher",
  aventurine: "aventurine",
  robin: "robin",
  feixiao: "feixiao",
  moze: "moze",
  acheron: "acheron",
  jiaoqiu: "jiaoqiu",
  pela: "pela",
  cygnenoir: "blackswan",
  blackswan: "blackswan",
  lagrandeherta: "theherta",
  theherta: "theherta",
  himeko: "himeko",
  pionniersouvenir: "rmc",
  pionnieresouvenir: "rmc",
};

/** Identifiants du jeu (Mihomo `id`) → kit, en secours du nom. */
const KIT_PAR_ID = {
  1407: "castorice",
  1403: "tribbie",
  1203: "luocha",
  1313: "sunday",
  1303: "ruanmei",
  1301: "gallagher",
  1304: "aventurine",
  1309: "robin",
  1220: "feixiao",
  1223: "moze",
  1308: "acheron",
  1218: "jiaoqiu",
  1106: "pela",
  1307: "blackswan",
  1401: "theherta",
  1003: "himeko",
  // Pionnier·ère de la Voie du Souvenir (les deux corps).
  8007: "rmc",
  8008: "rmc",
};

export function kitPour({ nom, gameId }) {
  return KIT_PAR_ID[gameId] || KIT_PAR_NOM[cle(nom)] || null;
}

export const NOM_KIT = {
  castorice: "Castorice",
  rmc: "Pionnier·ère Souvenir",
  tribbie: "Tribbie",
  luocha: "Luocha",
  sunday: "Sunday",
  ruanmei: "Ruan Mei",
  gallagher: "Gallagher",
  aventurine: "Aventurine",
  robin: "Robin",
  feixiao: "Feixiao",
  moze: "Moze",
  acheron: "Acheron",
  jiaoqiu: "Jiaoqiu",
  pela: "Pela",
  blackswan: "Cygne noir",
  theherta: "La Grande Herta",
  himeko: "Himeko",
};

export function kitSimule(kit) {
  return Boolean(kit && KITS_SIMULES[kit] && DEFAUTS[kit]);
}

function aLeSet(perso, motif, pieces) {
  return (perso.sets || []).some((s) => motif.test(s.nom || "") && (s.n || 0) >= pieces);
}

/**
 * Bonus de CRIT conditionnel de la Poétesse du deuil effondré (4p) :
 * +20 % si VIT < 110 avant le combat, +32 % si VIT < 95.
 * La VIT du panneau tient déjà compte du −8 % du set.
 */
export function bonusPoetesse(spd) {
  if (spd < 95) return 0.32;
  if (spd < 110) return 0.2;
  return 0;
}

const POETESSE = /po[eé]t|mourning/i;

/**
 * @param {object} perso   entrée de compte.personnages
 * @param {object} [delta] stats AJOUTÉES (unités du compte : % en %), cf. palier.js
 * @returns {object|null}  stats du simulateur, ou null si le perso n'est pas simulé
 */
export function statsPourSim(perso, delta = {}) {
  const kit = perso.kit;
  if (!kitSimule(kit)) return null;
  const s = { ...(perso.stats || {}) };
  for (const [k, v] of Object.entries(delta)) s[k] = (s[k] || 0) + v;
  const def = DEFAUTS[kit];
  const pct = (v, repli) => (Number.isFinite(v) ? v / 100 : repli);
  const num = (v, repli) => (Number.isFinite(v) && v > 0 ? v : repli);

  const st = {
    hp: num(s.hp, def.hp),
    atk: num(s.atk, def.atk),
    df: num(s.def, def.df),
    spd: num(s.spd, def.spd),
    cr: pct(s.cr, def.cr ?? 0.05),
    cd: pct(s.cd, def.cd ?? 0.5),
    dmg: pct(s.dmg, def.dmg ?? 0),
    brk: pct(s.brk, def.brk ?? 0),
    err: pct(s.err, 0),
  };

  // Bonus conditionnels, absents du panneau.
  const poete = (perso.sets || []).length ? aLeSet(perso, POETESSE, 4) : Boolean(def.crCond);
  st.crCond = poete ? bonusPoetesse(st.spd) : 0;
  if (kit === "acheron") st.crCond = 0.18; // Izumo + Exploratrice (repris du calage Python)
  if (kit === "tribbie") {
    const cone = perso.cone && perso.cone.nom ? perso.cone : null;
    st.danse = cone ? (/dans/i.test(cone.nom) ? cone.s || 1 : 0) : def.danse;
  }
  return st;
}

/** Équipe du compte → équipe du simulateur. Les persos non simulés sont signalés. */
export function equipePourSim(membres, personnages, deltas = {}) {
  const team = [];
  const manquants = [];
  for (const id of membres) {
    const p = personnages[id];
    if (!p) continue;
    const st = statsPourSim(p, deltas[id] || {});
    if (st) team.push({ kit: p.kit, st, id });
    else manquants.push(p.nom || id);
  }
  return { team, manquants };
}
