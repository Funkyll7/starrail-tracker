/**
 * epreuve.js — l'épreuve d'un soutien, d'un soigneur ou d'un attaquant d'appoint (demandes du joueur, 31/12/2026) : la même équipe, les mêmes ennemis et les
 * mêmes graines, une fois avec lui équipé comme le guide, une fois avec l'équipement du joueur. On compare les DGT de toute l'équipe : ce qu'il donne aux autres,
 * les siens, et les tours perdus quand un allié tombe. La durée d'un combat, elle, change à peine : un ennemi meurt au même tour avec un peu plus ou moins de DGT.
 *   Terrain : six paires d'ennemis d'élite de la Mémoire du chaos (étage 12), avec leurs vraies attaques. Ils craignent les éléments de l'équipe et ne tombent pas
 *   (PV × 50) : le combat dure 6 cycles, et rien ne se perd en dégâts de trop.
 *   Soutien : leur ATQ × 0,15, assez pour charger l'énergie sans que la survie décide. Note : DGT de l'équipe avec lui / avec lui équipé comme le guide.
 *   Survie : deux notes, à parts égales. Appui : les DGT de l'équipe, comme un soutien. Survie : la force d'ennemi tenue. L'équipe joue contre des ennemis de plus en plus forts,
 *   de × 0,25 à × 4 autour de sa limite (`limite` de styles.json : là où elle tient avec le guide) ; la moyenne des alliés debout dit de combien cette limite bouge.
 *   Peu de paires donnaient des seuils trompeurs (un ultime qui tombe un tour trop tard) : six paires, une graine par force. Mesuré : ± 1 point sur le même build à quelques points de VIT près.
 * Chaque part passe sur l'échelle commune de note.js (100 % : le guide, 50 % : sans aucune relique).
 * Styles (data/reference/styles.json) : une équipe par façon de jouer connue, avec ses sources. Chacun a sa référence, et la meilleure note est gardée (domain/note.js).
 */
const PAIRES = [["5013010@95.3.166", "4033030@95.3.166"], ["5013040@95.3.167", "4013010@95.3.167"], ["4053010@95.3.168", "4033030@95.3.168"], ["5013060@95.3.164", "8003010@95.3.164"], ["5013040@95.3.167", "3003050@95.3.167"], ["4063010@95.3.168", "2013020@95.3.168"]];
const PV = 50, CYCLES = 6, FAIBLE = 0.15, BAS = 0.25, HAUT = 4, FORCES = 28, APPUI = 4;
export const LOT = 20; // combats par tâche, au plus

/**
 * Les combats de l'épreuve : { c, lieu, n }. `c` : la case qui en garde la moyenne. Soutien : une case par paire, `n` combats pour trois paires.
 * Survie : six cases de DGT face à des ennemis faibles, puis six cases d'alliés debout. `moitie` : une force sur deux.
 */
export function lieuxEpreuve({ danger, limite, n, moitie }, faibles) {
  const lieu = (p, d) => ({ niv: { cycles: CYCLES }, moitie: { vagues: [PAIRES[p]], epreuve: { pv: PV, danger: d, faibles } } });
  if (danger !== "survie") return PAIRES.map((_, c) => ({ c, lieu: lieu(c, FAIBLE), n: Math.ceil(n / 3) }));
  const pas = moitie ? 2 : 1, forces = Array.from({ length: FORCES / pas }, (_, i) => limite * BAS * (HAUT / BAS) ** ((i * pas + pas / 2) / FORCES));
  return PAIRES.flatMap((_, c) => [{ c, lieu: lieu(c, FAIBLE), n: APPUI }, ...forces.map((d) => ({ c: c + PAIRES.length, lieu: lieu(c, d), n: 1 }))]);
}
/** Ce qu'une case garde d'un combat : DGT de l'équipe, ou part des alliés encore debout. */
export const valeurEpreuve = (c, x) => (c < PAIRES.length ? x.dg : 1 - x.ko / 4);
const moyenne = (l) => l.reduce((a, b) => a + b, 0) / l.length;
/** Cases du joueur face à celles du guide → [part des DGT] ou [part des DGT, part de la force tenue]. */
export function partsEpreuve(moi, guide) {
  const n = Math.min(PAIRES.length, moi.length), appui = moyenne(moi.slice(0, n).map((x, i) => x / guide[i]));
  return moi.length > n ? [appui, (HAUT / BAS) ** (moyenne(moi.slice(n)) - moyenne(guide.slice(n)))] : [appui];
}
/** Force d'ennemi tenue, d'après les cases d'un soigneur. */
export const forceTenue = (v, limite) => limite * BAS * (HAUT / BAS) ** moyenne(v.slice(PAIRES.length));
