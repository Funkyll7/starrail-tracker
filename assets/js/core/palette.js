/**
 * palette.js — couleurs du site, au choix du visiteur (gardées dans ce navigateur). Les valeurs sont dans style.css,
 * sous :root[data-palette="…"] ; index.html applique le choix avant le premier affichage.
 */
export const PALETTES = [
  { id: "ivoire", nom: "Ivoire et marine", couleurs: ["#f6f4f1", "#1c2a3a", "#c52f37"] },
  { id: "minuit", nom: "Penacony, minuit (sombre)", couleurs: ["#121030", "#ffd23f", "#ff8fb8"] },
  { id: "penacony", nom: "Penacony", couleurs: ["#2036d8", "#ffd23f", "#fff7df"] },
  { id: "express", nom: "Express astral", couleurs: ["#b3202f", "#ffd9a0", "#fff3e4"] },
  { id: "xianzhou", nom: "Xianzhou", couleurs: ["#07615a", "#ffa873", "#effbea"] },
  { id: "amphoreus", nom: "Amphoréus", couleurs: ["#8a4a12", "#ffd66b", "#fff4e0"] },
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
