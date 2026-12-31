/**
 * insigne.js — places 1, 2, 3 et lettres de la note en métal penché, avec une tranche et des bords clairs. Le 1 et le S ont les couleurs du rang S affiché sous
 * Louve d'argent Niv. 999 pendant son ultime (rose, violet, cyan, bleu roi) ; or, argent et bronze ensuite. Demande du joueur, 31/12/2026.
 */
const FORMES = {
  S: "M13 0H47L60 13V26H39V17H21V31H47L60 44V67L47 80H13L0 67V54H21V63H39V49H13L0 36V13Z",
  A: "M13 0H47L60 13V80H38V58H22V80H0V13ZM21 17V40H39V17Z",
  B: "M0 0H47L60 13V32L53 40L60 48V67L47 80H0ZM21 17V31H39V17ZM21 48V63H39V48Z",
  C: "M13 0H47L60 13V27H39V17H21V63H39V53H60V67L47 80H13L0 67V13Z",
  D: "M0 0H46L60 14V66L46 80H0ZM21 17V63H39V17Z",
  E: "M0 0H58V17H21V31H50V48H21V63H58V80H0Z",
  1: "M6 18L30 0H48V80H24V28L6 36Z",
  2: "M0 13L13 0H47L60 13V34L30 60H60V80H0V58L37 29V20H22V28H0Z",
  3: "M0 13L13 0H47L60 13V31L52 39.5L60 48V67L47 80H13L0 67V54H21V63H39V48H19V31H39V17H21V26H0Z",
};
/** Ton de chaque lettre ou place : [face de haut en bas ×4, bord sombre, tranche claire, tranche sombre, contour]. */
const TONS = {
  prisme: ["#ffc4ff", "#ee5cff", "#7a5cff", "#3ff2ff", "#5a3bff", "#3b2be8", "#120a6b", "#07062e"],
  or: ["#fffbe0", "#ffc83a", "#d97a10", "#ffe07a", "#a85400", "#a5560c", "#4a1f02", "#1f0d02"],
  argent: ["#fff", "#c3cfe2", "#7486a6", "#e9f1fb", "#5c6d8c", "#5d6d8b", "#222d44", "#0c1220"],
  bronze: ["#ffe3cb", "#e2a077", "#a35d36", "#efbd98", "#7a3f20", "#7d4526", "#38190a", "#1a0b04"],
};
const TON = { S: "prisme", 1: "prisme", A: "or", 2: "or", B: "argent", 3: "argent" };
let n = 0;
/** SVG décoratif : la place ou la lettre se lit dans le texte voisin, ou dans `nom`. */
export function insigne(x, nom = "") {
  const d = FORMES[x];
  if (!d) return "";
  const c = TONS[TON[x] || "bronze"], id = `ins${n++}`;
  const degrade = (nomD, arrets, x2, y2) => `<linearGradient id="${id}${nomD}" x1="0" y1="0" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">${arrets.map(([o, k]) => `<stop offset="${o}" stop-color="${k}"/>`).join("")}</linearGradient>`;
  const tranche = Array.from({ length: 16 }, (_, i) => { const k = ((16 - i) * 0.62).toFixed(2); return `<use href="#${id}" transform="translate(${k} ${k})"/>`; }).join("");
  return `<svg class="ins" viewBox="-6 -8 94 106" ${nom ? `role="img" aria-label="${nom}"` : 'aria-hidden="true"'}><defs>${degrade("f", [[0, c[0]], [0.46, c[1]], [0.5, c[2]], [1, c[3]]], 0, 80)}${degrade("b", [[0, "#fff"], [0.5, c[1]], [1, c[4]]], 60, 80)}${degrade("t", [[0, c[5]], [1, c[6]]], 0, 80)}<path id="${id}" d="${d}"/><clipPath id="${id}c"><path d="${d}" clip-rule="evenodd"/></clipPath></defs>
<g transform="translate(14 0) skewX(-10)" fill-rule="evenodd"><g fill="${c[7]}" stroke="${c[7]}" stroke-linejoin="round"><use href="#${id}" transform="translate(5 5)" stroke-width="17"/><use href="#${id}" stroke-width="8"/></g><g fill="url(#${id}t)" stroke="url(#${id}t)" stroke-width=".6">${tranche}</g>
<use href="#${id}" fill="url(#${id}f)"/><g clip-path="url(#${id}c)"><path d="M-10 -4H75V9L-10 40Z" fill="#fff" opacity=".28"/><use href="#${id}" fill="none" stroke="url(#${id}b)" stroke-width="5"/></g></g></svg>`;
}
