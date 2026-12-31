/**
 * groupes.js — persos du jeu et persos « liés ».
 *
 * Certains persos partagent leur niveau en jeu : en avoir un, c'est avoir les autres.
 *   - March 7th Préservation (1001) et Chasse (1224) ;
 *   - le Pionnier dans toutes ses Voies (8001, 8003, 8005, 8007, 8009 ; les ids pairs sont la Pionnière, même kit).
 * HoYoLAB et la vitrine n'en renvoient qu'un : les autres sont ajoutés au même niveau, avec les stats de base
 * du jeu (rien d'inventé au-delà), à compléter dans leur fiche.
 */

import { kitPour, NOM_KIT, cle } from "./sim/profils.js";

export const GROUPES = [[1001, 1224], [8001, 8003, 8005, 8007, 8009, 8011]];
export const groupeDe = (gameId) => GROUPES.find((g) => g.includes(Number(gameId))) || [Number(gameId)];
/** Pionnière (ids pairs) → même entrée que le Pionnier de la même Voie. */
export const idGroupe = (gameId) => (Number(gameId) >= 8000 && Number(gameId) % 2 === 0 ? Number(gameId) - 1 : Number(gameId));

const ELEM_JEU = { Fire: "fire", Ice: "ice", Imaginary: "imag", Physical: "phys", Quantum: "quantum", Thunder: "lightning", Wind: "wind" };
const VOIE_JEU = { Warrior: "Destruction", Rogue: "Chasse", Mage: "Érudition", Shaman: "Harmonie", Warlock: "Nihilité", Knight: "Préservation", Priest: "Abondance", Memory: "Souvenir", Elation: "Allégresse" };

const KIT_GROUPE = new Map(GROUPES.flatMap((g) => g.map((i) => [kitPour({ gameId: i }), g[0]])));
/**
 * Personnage du jeu derrière une fiche : toutes les Voies du Pionnier sont le même (8001), les deux March 7th aussi (1001).
 * ExcelOutput/MultiplePathAvatarConfig.json, BaseAvatarID : une seule Voie est active à la fois, donc une seule par étage, tous nœuds compris.
 */
export const personneDe = (p) => {
  const g = p && p.gameId ? GROUPES.find((x) => x.includes(idGroupe(p.gameId))) : null, k = p && !p.gameId ? KIT_GROUPE.get(p.kit || kitPour(p)) : null;
  return g ? String(g[0]) : k ? String(k) : String(p && p.id);
};
/** Ces membres sont-ils tous des personnages différents en jeu ? */
export const tousDifferents = (ids, personnages) => new Set(ids.map((id) => personneDe(personnages[id] || { id }))).size === ids.length;

let persosJeu = null;
/** Tous les persos du jeu (data/reference/persos.json), Pionnier une fois par Voie. */
export function chargerPersosJeu() {
  if (!persosJeu) persosJeu = fetch("data/reference/persos.json").then((r) => r.json()).then((d) => Object.values(d.persos || {})
    .filter((x) => !(Number(x.id) >= 8000 && Number(x.id) % 2 === 0))
    .map((x) => {
      const gameId = Number(x.id);
      const kit = kitPour({ nom: x.nom, gameId });
      // Pionnier et March 7th : même nom en jeu pour plusieurs persos → nom du kit, qui précise la Voie.
      const nom = /\{NICKNAME\}/.test(x.nom) || (GROUPES.some((g) => g.includes(gameId)) && NOM_KIT[kit]) ? (NOM_KIT[kit] || "Pionnier") : x.nom;
      return { gameId, kit, nom, rarete: x.rarete, element: ELEM_JEU[x.element] || null, voie: VOIE_JEU[x.voie] || x.voie, base80: x.base80 || {} };
    })).catch(() => []);
  return persosJeu;
}

/** Nouveau perso ajouté à la main : E0, sans cône, stats de base du jeu au niveau 80 (à compléter). */
export function nouveauPerso(x, niveau = 80) {
  const b = x.base80 || {};
  return {
    id: x.kit || cle(x.nom), gameId: x.gameId, nom: x.nom, kit: x.kit, element: x.element, voie: x.voie, rarete: x.rarete,
    niveau, eidolon: 0, cone: null, sets: [], source: "manuel", notes: "",
    stats: { hp: Math.round(b.hp || 0), atk: Math.round(b.atk || 0), def: Math.round(b.def || 0), spd: b.spd || 0, cr: 5, cd: 50, dmg: 0, brk: 0, err: 0, ehr: 0, res: 0, elation: 0 },
    base: { hp: b.hp || 0, atk: b.atk || 0, def: b.def || 0, spd: b.spd || 0 },
  };
}

/** Perso d'un groupe ajouté sans avoir été lu (autre Voie du Pionnier, autre March 7th) : ni stats, ni eidolons, ni traces. */
export function persoNonLu(x, niveau = 80) {
  const p = nouveauPerso(x, niveau);
  return { ...p, eidolon: null, stats: {}, base: {}, nonLu: true };
}

/**
 * Fiches de persos liés créées automatiquement par 1.98.0 (stats de base, E0, jamais importées) : elles passent
 * « non lues » au lieu d'afficher un faux E0. Rend la liste des fiches modifiées.
 */
export function corrigerAnciensAjouts(personnages, jeu) {
  const out = [];
  for (const p of Object.values(personnages)) {
    if (!p.gameId || p.nonLu || p.importeLe || p.source !== "manuel" || !GROUPES.some((g) => g.includes(idGroupe(p.gameId)))) continue;
    const s = p.stats || {};
    if (!(s.cr === 5 && s.cd === 50 && !p.cone && (p.eidolon === 0 || p.eidolon == null))) continue;
    const x = jeu.find((y) => y.gameId === idGroupe(p.gameId));
    out.push({ ...p, ...(x ? { nom: x.nom } : {}), eidolon: null, stats: {}, base: {}, nonLu: true });
  }
  return out;
}

/** Le compte a-t-il déjà ce perso du jeu ? (id du jeu, Pionnière comprise, id ou kit). */
export function possede(personnages, x) {
  return Object.values(personnages).some((p) => (p.gameId && idGroupe(p.gameId) === x.gameId) || p.id === x.kit || (x.kit && p.kit === x.kit) || p.id === cle(x.nom));
}

/**
 * Persos à ajouter pour que chaque groupe soit complet (March 7th, Pionnier), au niveau du plus haut du groupe
 * déjà dans le compte. `inclure` : ids du jeu à ajouter en plus (perso cliqué).
 */
export function aCompleter(personnages, jeu, inclure = []) {
  const presents = Object.values(personnages).filter((p) => p.gameId).map((p) => ({ id: idGroupe(p.gameId), niveau: Number(p.niveau) || 80 }));
  const out = [];
  for (const g of GROUPES) {
    const dedans = presents.filter((p) => g.includes(p.id));
    const clique = inclure.some((i) => g.includes(idGroupe(i)));
    if (!dedans.length && !clique) continue;
    const niveau = dedans.length ? Math.max(...dedans.map((p) => p.niveau)) : 80;
    for (const id of g) {
      const x = jeu.find((y) => y.gameId === id);
      // Le perso cliqué reçoit les stats de base ; les autres du groupe restent « non lus » jusqu'à leur import.
      const clic = inclure.some((i) => idGroupe(i) === id);
      if (x && !possede(personnages, x) && !out.some((p) => p.gameId === id)) out.push(clic ? nouveauPerso(x, niveau) : persoNonLu(x, niveau));
    }
  }
  for (const i of inclure) {
    const x = jeu.find((y) => y.gameId === idGroupe(i));
    if (x && !possede(personnages, x) && !out.some((p) => p.gameId === x.gameId)) out.push(nouveauPerso(x));
  }
  return out;
}
