/**
 * palette.js — thèmes du site, au choix du visiteur (gardés dans ce navigateur). Les valeurs sont dans style.css,
 * sous :root[data-palette="…"] ; index.html applique le choix avant le premier affichage.
 * Les identifiants ne changent jamais : ils sont gardés chez les visiteurs.
 */
export const PALETTES = [
  { id: "ivoire", nom: "Layrical", couleurs: ["#0e1521", "#33435a", "#e0b983"] },
  { id: "minuit", nom: "Penacony, minuit (sombre)", couleurs: ["#190f19", "#493c4a", "#f1cf31"] },
  { id: "penacony", nom: "Penacony", couleurs: ["#041647", "#2e4984", "#fba95b"] },
  { id: "express", nom: "Express astral", couleurs: ["#2d070d", "#65353a", "#efdbbd"] },
  { id: "xianzhou", nom: "Xianzhou", couleurs: ["#001e18", "#2c5048", "#7edab3"] },
  { id: "amphoreus", nom: "Amphoréus", couleurs: ["#1b1510", "#4b433d", "#e98c67"] },
];
const CLE = "srt.palette";
export function paletteActuelle() {
  const p = document.documentElement.dataset.palette;
  return PALETTES.some((x) => x.id === p) ? p : PALETTES[0].id;
}
export function choisirPalette(id) {
  document.documentElement.dataset.palette = id;
  try { localStorage.setItem(CLE, id); } catch { /* navigation privée : le choix vaut pour cette visite */ }
}
