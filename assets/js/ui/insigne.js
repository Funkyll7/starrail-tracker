/**
 * insigne.js — lettres et places dessinées en pixels, d'après le rang S / SS / SSS affiché sous Louve d'argent Niv. 999 pendant son ultime (demande du joueur, 31/12/2026) :
 * dégradé rose, violet, cyan, trame en damier, contour bleu roi puis blanc. Même dessin en or, en argent et en bronze pour les suivants.
 */
const GLYPHES = {
  S: ".######.|########|##....##|##......|#######.|########|.#######|......##|##....##|########|.######.",
  A: ".######.|########|##....##|##....##|##....##|########|########|##....##|##....##|##....##|##....##",
  B: "#######.|########|##....##|##....##|#######.|#######.|########|##....##|##....##|########|#######.",
  C: ".######.|########|##....##|##......|##......|##......|##......|##......|##....##|########|.######.",
  D: "#######.|########|##....##|##....##|##....##|##....##|##....##|##....##|##....##|########|#######.",
  E: "########|########|##......|##......|######..|######..|##......|##......|##......|########|########",
  1: "..####..|.#####..|######..|######..|..####..|..####..|..####..|..####..|########|########|########",
  2: ".######.|########|##....##|......##|.....###|....###.|...###..|..###...|.###....|########|########",
  3: ".######.|########|##....##|......##|..######|..#####.|..######|......##|##....##|########|.######.",
};
/** Ton de chaque lettre ou place : [dégradé du haut vers le bas, contour, liseré, trame]. */
const TONS = {
  prisme: [["#ee62ff", "#b083f2", "#7f9bf2", "#3df0ff"], "#0a14d2", "#fff", "#fff"],
  or: [["#fff3bd", "#f7cf62", "#e19a25", "#ffdf83"], "#6b3a05", "#fff4d2", "#fff"],
  argent: [["#fff", "#ccd8e8", "#92a4c0", "#e6eef8"], "#33415f", "#f4f8ff", "#fff"],
  bronze: [["#ffd9b8", "#d9976a", "#a9623c", "#e8b08a"], "#4a2412", "#ffeadb", "#fff"],
};
const TON = { S: "prisme", 1: "prisme", A: "or", 2: "or", B: "argent", 3: "argent" };
let n = 0;
/** SVG décoratif : la place ou la lettre se lit dans le texte voisin, ou dans `nom`. */
export function insigne(x, nom = "") {
  const g = GLYPHES[x];
  if (!g) return "";
  const [couleurs, contour, lisere, trame] = TONS[TON[x] || "bronze"], id = `ins${n++}`, l = g.split("|");
  const d = l.flatMap((r, y) => [...r.matchAll(/#+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`)).join("");
  return `<svg class="ins" viewBox="-2 -2 12 15" ${nom ? `role="img" aria-label="${nom}"` : 'aria-hidden="true"'}><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="11" gradientUnits="userSpaceOnUse">${couleurs.map((c, i) => `<stop offset="${[0, 0.4, 0.68, 1][i]}" stop-color="${c}"/>`).join("")}</linearGradient><pattern id="${id}t" width=".5" height=".5" patternUnits="userSpaceOnUse"><path d="M0 0h.25v.25h-.25zM.25 .25h.25v.25h-.25z" fill="${trame}" opacity=".2"/></pattern></defs>
<path d="${d}" fill="${lisere}" stroke="${lisere}" stroke-width="2.7" stroke-linejoin="round"/><path d="${d}" fill="${contour}" stroke="${contour}" stroke-width="1.6" stroke-linejoin="round"/><path d="${d}" fill="url(#${id})" shape-rendering="crispEdges"/><path d="${d}" fill="url(#${id}t)"/></svg>`;
}
