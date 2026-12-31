/**
 * epreuve.js — l'épreuve d'un soutien, d'un soigneur ou d'un attaquant d'appoint (demandes du joueur, 31/12/2026) : la même équipe, les mêmes ennemis et les
 * mêmes graines, une fois avec lui équipé comme le guide, une fois avec l'équipement du joueur. On compare les DGT de toute l'équipe : ce qu'il donne aux autres,
 * les siens, et les tours perdus quand un allié tombe. La durée d'un combat, elle, change à peine : un ennemi meurt au même tour avec un peu plus ou moins de DGT.
 *   Terrain : deux paires d'ennemis d'élite de la Mémoire du chaos (étage 12), avec leurs vraies attaques. Ils craignent les éléments de l'équipe et ne tombent pas
 *   (PV × 50) : le combat dure 6 cycles, et rien ne se perd en dégâts de trop.
 *   Danger : leur ATQ × 0,15, assez pour charger l'énergie sans que la survie décide. Survie : le même combat de plus en plus dangereux, de × 0,3 à × 2,2.
 *   Note : la part de ce que l'équipement du guide apporte à l'équipe. 0 % : sans aucune relique. 100 % : comme le guide.
 * Styles (data/reference/styles.json) : une équipe par façon de jouer connue, avec ses sources. Chacun a sa référence, et la meilleure note est gardée (domain/note.js).
 */
const PAIRES = [["5013010@95.3.166", "4033030@95.3.166"], ["5013040@95.3.167", "4013010@95.3.167"]], PV = 50, CYCLES = 6;
const DANGERS = { soutien: [0.15], survie: [0.3, 0.6, 1, 1.5, 2.2] };
export const LOT = 20; // combats par tâche, au plus

/** Les combats de l'épreuve : chaque paire à chaque danger. `faibles` : éléments de l'équipe. */
export const lieuxEpreuve = (danger, faibles) => DANGERS[danger].flatMap((d) => PAIRES.map((v) => ({ niv: { cycles: CYCLES }, moitie: { vagues: [v], epreuve: { pv: PV, danger: d, faibles } } })));
/** DGT moyens par combat (dans l'ordre de lieuxEpreuve) → part de l'apport du guide. Par paire : somme sur les dangers ; puis la moyenne des deux paires. */
export function partEpreuve(moi, guide, nue) {
  const par = (l, q) => l.reduce((t, x, k) => (k % PAIRES.length === q ? t + x : t), 0), part = (l) => PAIRES.reduce((t, _, q) => t + par(l, q) / par(guide, q), 0) / PAIRES.length;
  return Math.max(0, (part(moi) - part(nue)) / (1 - part(nue)));
}
