/**
 * insigne.js — places 1, 2, 3 et lettres de la note en métal penché, avec une tranche et des bords clairs. Le 1 et le S ont les couleurs du rang S affiché sous
 * Louve d'argent Niv. 999 pendant son ultime (rose, violet, cyan, bleu roi) ; ensuite or, argent, bronze (C), cuivre vert-de-gris (D) et pierre (E), de moins en moins brillants. Demande du joueur, 31/12/2026.
 */
const FORMES = {
  S: "M11 0H39L50 11V24H37V16L34 13H16L13 16V30L16 33.5H39L50 44.5V69L39 80H11L0 69V56H13V64L16 67H34L37 64V50L34 46.5H11L0 35.5V11Z",
  A: "M11 0H39L50 11V80H37V53H13V80H0V11ZM16 13L13 16V40H37V16L34 13Z",
  B: "M0 0H39L50 11V32L43.5 39.5L50 47V69L39 80H0ZM13 13V33.5H34L37 30V16L34 13ZM13 46.5V67H34L37 64V50L34 46.5Z",
  C: "M11 0H39L50 11V25H37V16L34 13H16L13 16V64L16 67H34L37 64V55H50V69L39 80H11L0 69V11Z",
  D: "M0 0H38L50 12V68L38 80H0ZM13 13V67H33L37 63V17L33 13Z",
  E: "M0 0H46V13H13V33.5H40V46.5H13V67H46V80H0Z",
  1: "M4 16L23 0H39V80H23V19L4 34Z",
  2: "M0 11L11 0H39L50 11V34L17 67H50V80H0V62L37 28V16L34 13H16L13 16V24H0Z",
  3: "M0 11L11 0H39L50 11V33L43.5 40L50 47V69L39 80H11L0 69V56H13V64L16 67H34L37 64V50L34 46.5H17V33.5H34L37 30V16L34 13H16L13 16V24H0Z",
};
/** Ton de chaque lettre ou place : [face de haut en bas ×4, bord sombre, tranche claire, tranche sombre, contour]. */
const TONS = {
  prisme: ["#ffc4ff", "#ee5cff", "#7a5cff", "#3ff2ff", "#5a3bff", "#3b2be8", "#120a6b", "#07062e"],
  or: ["#fffbe0", "#ffc83a", "#d97a10", "#ffe07a", "#a85400", "#a5560c", "#4a1f02", "#1f0d02"],
  argent: ["#fff", "#c3cfe2", "#7486a6", "#e9f1fb", "#5c6d8c", "#5d6d8b", "#222d44", "#0c1220"],
  bronze: ["#ffe3cb", "#e2a077", "#a35d36", "#efbd98", "#7a3f20", "#7d4526", "#38190a", "#1a0b04"],
  patine: ["#cfeadf", "#74b3a0", "#3f7a6c", "#8cc4b2", "#28544a", "#2c5a50", "#12302a", "#081714"],
  pierre: ["#c9c3bd", "#98918b", "#6d6762", "#8f8882", "#4a4541", "#4b4642", "#26221f", "#100e0d"],
};
/** SS et SSS : le S répété, celui de devant en dernier. [largeur du cadre, [décalage x, décalage y, taille], …] */
const PLUSIEURS = { SS: [121, [0, 0, 1], [42, 0, 1]], SSS: [151, [0, 9, 0.86], [84, 9, 0.86], [36, 0, 1]] };
const TON = { S: "prisme", 1: "prisme", A: "or", 2: "or", B: "argent", 3: "argent", C: "bronze", D: "patine", E: "pierre" };
let n = 0;
/** SVG décoratif : la place ou la lettre se lit dans le texte voisin, ou dans `nom`. */
export function insigne(x, nom = "") {
  const [large, ...places] = PLUSIEURS[x] || [79, [0, 0, 1]];
  if (PLUSIEURS[x]) x = "S";
  const d = FORMES[x];
  if (!d) return "";
  const c = TONS[TON[x]], id = `ins${n++}`;
  const degrade = (nomD, arrets, x2, y2) => `<linearGradient id="${id}${nomD}" x1="0" y1="0" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">${arrets.map(([o, k]) => `<stop offset="${o}" stop-color="${k}"/>`).join("")}</linearGradient>`;
  const tranche = Array.from({ length: 8 }, (_, i) => { const k = ((8 - i) * 0.6).toFixed(2); return `<use href="#${id}" transform="translate(${k} ${k})"/>`; }).join("");
  return `<svg class="ins" viewBox="-5 -5 ${large} 95" ${nom ? `role="img" aria-label="${nom}"` : 'aria-hidden="true"'}><defs>${degrade("f", [[0, c[0]], [0.46, c[1]], [0.5, c[2]], [1, c[3]]], 0, 80)}${degrade("b", [[0, "#fff"], [0.5, c[1]], [1, c[4]]], 60, 80)}${degrade("t", [[0, c[5]], [1, c[6]]], 0, 80)}<path id="${id}" d="${d}"/><clipPath id="${id}c"><path d="${d}" clip-rule="evenodd"/></clipPath></defs>
${places.map(([dx, dy, k]) => `<g transform="translate(${dx} ${dy}) scale(${k}) translate(14 0) skewX(-10)" fill-rule="evenodd"><g fill="${c[7]}" stroke="${c[7]}" stroke-linejoin="round"><use href="#${id}" transform="translate(2.4 2.4)" stroke-width="9"/><use href="#${id}" stroke-width="4.5"/></g><g fill="url(#${id}t)" stroke="url(#${id}t)" stroke-width=".6">${tranche}</g>
<use href="#${id}" fill="url(#${id}f)"/><g clip-path="url(#${id}c)"><path d="M-10 -4H75V9L-10 40Z" fill="#fff" opacity="${{ C: 0.22, D: 0.14, E: 0.05 }[x] || 0.28}"/><use href="#${id}" fill="none" stroke="url(#${id}b)" stroke-width="2.6"/></g></g>`).join("")}</svg>`;
}
