/**
 * chargement.js — écran de départ (Pom-Pom et le train, dessiné dans index.html) et images prises d'avance.
 * L'écran part dès que les images de la page affichée sont prêtes : moins de 0,4 s en tout si elles le sont déjà, sinon il attend (secours à 20 s, animation CSS) ; un appui le ferme. Le reste se charge
 * ensuite en arrière-plan, et s'arrête à chaque changement de page pour laisser tout le réseau à la page demandée.
 */
const ENSEMBLE = 4, REPRISE = 1500;
const VU = 120, DEPART = 240; // ms : temps minimal à l'écran, puis durée du départ (chfin et chpart dans index.html)
const pret = (src) => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = ok; i.src = src; });

/** Fait partir le train (une seule fois). */
export function partir() {
  const c = document.getElementById("charge");
  if (!c || c.classList.contains("va")) return;
  if (getComputedStyle(c).visibility === "hidden") { c.remove(); return; } // déjà effacé
  const debut = performance.getEntriesByType("paint")[0]?.startTime ?? performance.now();
  setTimeout(() => { c.classList.add("va"); setTimeout(() => c.remove(), DEPART); }, Math.max(0, debut + VU - performance.now()));
}
/** Attend les images visibles de la page, fonds compris, puis fait partir le train. */
export async function pagePrete() {
  const c = document.getElementById("charge");
  if (!c) return;
  c.addEventListener("pointerdown", partir);
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };
  const l = new Set();
  for (const e of document.querySelectorAll("#lay, #lay *")) {
    if (!visible(e)) continue;
    if (e.tagName === "IMG") l.add(e.currentSrc || e.src);
    for (const m of getComputedStyle(e).backgroundImage.matchAll(/url\("([^"]+)"\)/g)) l.add(m[1]);
  }
  let n = 0;
  const bar = () => c.style.setProperty("--p", l.size ? (0.08 + (0.92 * n) / l.size).toFixed(3) : 1);
  await Promise.all([...l].filter(Boolean).map((u) => pret(u).then(() => { n += 1; bar(); })));
  partir();
}

let file = [], reprise = 0;
const cours = new Set();
function suite() {
  while (cours.size < ENSEMBLE && file.length) {
    const u = file.shift(), i = new Image();
    i.fetchPriority = "low";
    i.decoding = "async";
    i.onload = i.onerror = () => { cours.delete(i); suite(); };
    cours.add(i);
    i.u = i.src = u;
  }
}
/** Images à prendre d'avance, les plus utiles d'abord. */
export function enArrierePlan(urls) {
  file = [...new Set(urls)];
  clearTimeout(reprise);
  reprise = setTimeout(suite, 300);
}
/** Changement de page : ce qui se chargeait est abandonné, puis repris une fois la page affichée. */
export function suspendre() {
  if (!file.length && !cours.size) return;
  clearTimeout(reprise);
  for (const i of cours) { i.onload = i.onerror = null; file.unshift(i.u); i.src = ""; }
  cours.clear();
  reprise = setTimeout(suite, REPRISE);
}
