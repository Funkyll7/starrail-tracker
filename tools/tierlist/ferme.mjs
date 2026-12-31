/**
 * ferme.mjs — améliorations utiles qu'un joueur obtient en cherchant des reliques pour UN personnage : sert à placer les rangs SS et SSS (banc.mjs).
 *   ss    le résultat du milieu après 6 mois à y mettre toute son énergie ;   sss   ce qu'un joueur sur dix dépasse après un an.
 * Tirages mesurés par les joueurs, le jeu ne les publie pas : 12,6 reliques 5★ par jour, 20 % à quatre lignes, poids des sous-stats et chances des statistiques
 * principales (brandonfowler.me/relic-odds/assumptions, gachacalculator.com, relevé de 25 000 reliques : bbs.nga.cn tid 37676651). Deux tiers des jours en caverne, un en planaire.
 */
import { GUIDES_JEU } from "../../assets/js/domain/sim/guides-jeu.js";
import { GUIDES } from "../../assets/js/domain/sim/guides.js";
import { alea } from "../../assets/js/domain/sim/exploration.js";

const POIDS = { hp: 10, atk: 10, def: 10, hp_pct: 10, atk_pct: 10, def_pct: 10, ehr: 8, res: 8, brk: 8, cr: 6, cd: 6, spd: 4 }, TOUTES = Object.keys(POIDS);
const PRINCIPALES = {
  corps: { hp_pct: 0.2, atk_pct: 0.2, def_pct: 0.2, ehr: 0.1, heal: 0.1, cr: 0.1, cd: 0.1 }, pieds: { hp_pct: 0.28, atk_pct: 0.3, def_pct: 0.3, spd: 0.12 },
  sphere: { hp_pct: 0.12, atk_pct: 0.13, def_pct: 0.12, dmg: 0.09 }, corde: { hp_pct: 0.26, atk_pct: 0.27, def_pct: 0.24, brk: 0.16, err: 0.05 },
};
const PIECES = 40000, ESSAIS = 6000, PAR_JOUR = 12.6;
const cdf = {};
/** Améliorations utiles (en améliorations moyennes) de 40 000 pièces +15, dans l'ordre. */
function pieces(main, utiles) {
  const cle = `${main} ${utiles}`;
  if (cdf[cle]) return cdf[cle];
  const r = alea(7), ouvertes = TOUTES.filter((k) => k !== main), valeur = () => (8 + Math.floor(r() * 3)) / 9;
  return (cdf[cle] = Float64Array.from({ length: PIECES }, () => {
    const l = [...ouvertes], lignes = [];
    while (lignes.length < 4) {
      let x = r() * l.reduce((s, k) => s + POIDS[k], 0);
      lignes.push(utiles.includes(l.splice(l.findIndex((k) => (x -= POIDS[k]) < 0), 1)[0]));
    }
    let t = 0;
    for (const u of lignes) if (u) t += valeur();
    for (let i = r() < 0.2 ? 5 : 4; i > 0; i--) if (lignes[Math.floor(r() * 4)]) t += valeur();
    return t;
  }).sort());
}
/** Personnage de référence (compteReference) → { ss, sss }, en améliorations utiles. */
export function reliquesRares({ gameId, sets }) {
  const g = GUIDES[gameId] || GUIDES_JEU[gameId], cib = Object.keys(g.cibles || {}).map((k) => (["atk", "hp", "def"].includes(k) ? `${k}_pct` : k));
  const poete = sets.some((x) => /Poétesse/.test(x.nom)); // sa vitesse doit rester basse
  // ATQ, PV et DÉF fixes ne valent presque rien.
  const utiles = [...new Set([...(g.subs || []), ...cib])].filter((k) => POIDS[k] && !["hp", "atk", "def"].includes(k) && !(poete && k === "spd")).sort();
  const cote = (slot) => { const m = [].concat((g.mains || {})[slot] || []).join("/").split("/")[0].replace(/^dmg.*/, "dmg"); return [m, PRINCIPALES[slot][m] || 0.2]; };
  const slots = [["hp", 1, 8], ["atk", 1, 8], ...["corps", "pieds"].map((s) => [...cote(s), 8]), ...["sphere", "corde"].map((s) => [...cote(s), 4])];
  const apres = (jours, part) => {
    const r = alea(11), T = Array.from({ length: ESSAIS }, () => slots.reduce((t, [m, p, parmi]) => {
      const C = pieces(m, utiles), nb = Math.max(1, Math.round(jours * PAR_JOUR * (parmi === 8 ? 2 / 3 : 1 / 3) / parmi * p));
      return t + C[Math.floor(PIECES * r() ** (1 / nb))]; // la meilleure de nb pièces
    }, 0)).sort((a, b) => a - b);
    return Math.round(T[Math.floor(part * ESSAIS)]);
  };
  return { ss: apres(182, 0.5), sss: apres(365, 0.9) };
}
