/**
 * son.js — effets sonores (demande du joueur, 01/01/2027). Vrais enregistrements CC0, fabriqués par tools/sons/faire_sons.py (docs/sons.md).
 * Rien n'est téléchargé avant le premier geste, ni si le son est coupé ; chaque son n'est lu qu'une fois. Une erreur ici ne gêne jamais le site.
 */
const CLE = "srt.son", DEFAUT = 70;
let niveau = DEFAUT;
try { const v = localStorage.getItem(CLE); if (v !== null && v !== "") niveau = Math.min(100, Math.max(0, Number(v) || 0)); } catch { /* navigation privée */ }

let ac = null, sortie = null;
const tampons = new Map(), joues = new Set(), dernier = new Map();
const COURANTS = ["touche1", "touche2", "onglet", "choix", "ouvre", "ferme"];

const gain = () => (niveau / 100) ** 1.6;
export const volume = () => niveau;
/** 0 à 100 ; 0 coupe tout. */
export function reglerVolume(v) {
  niveau = Math.min(100, Math.max(0, Math.round(v)));
  try { localStorage.setItem(CLE, niveau); } catch { /* le choix vaut pour cette visite */ }
  if (sortie) sortie.gain.setTargetAtTime(gain(), ac.currentTime, 0.02);
  if (niveau) reveil(); else taire(0.05);
}
let avant = niveau || DEFAUT;
/** Coupe le son, ou remet le volume d'avant. */
export function basculerSon() {
  if (niveau) { avant = niveau; reglerVolume(0); } else reglerVolume(avant);
  return niveau > 0;
}

/** À l'intérieur d'un geste : les navigateurs n'autorisent le son qu'à ce moment. */
function reveil() {
  if (!niveau) return;
  try {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC({ latencyHint: "interactive" });
      // Plusieurs sons forts ensemble : la crête est retenue au lieu de saturer.
      const frein = ac.createDynamicsCompressor();
      frein.threshold.value = -5; frein.knee.value = 4; frein.ratio.value = 12; frein.attack.value = 0.002; frein.release.value = 0.15;
      sortie = ac.createGain();
      sortie.gain.value = gain();
      sortie.connect(frein).connect(ac.destination);
      preparer(...COURANTS);
    }
    if (ac.state !== "running") ac.resume().catch(() => {});
  } catch { ac = null; }
}

const lire = (nom) => {
  if (!tampons.has(nom)) tampons.set(nom, fetch(`assets/sons/${nom}.mp3`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => ac.decodeAudioData(b)).catch(() => { tampons.delete(nom); return null; }));
  return tampons.get(nom);
};
/** Télécharge des sons avant d'en avoir besoin. */
export function preparer(...noms) { if (ac && niveau) for (const n of noms) lire(n); }

/** Joue `nom` dans `dans` secondes. `vitesse` : hauteur (1 = telle quelle). `ecart` : secondes minimales entre deux fois le même. Renvoie de quoi l'arrêter en fondu. */
export function son(nom, { dans = 0, vitesse = 1, force = 1, ecart = 0.04 } = {}) {
  if (!ac || !niveau) return () => {};
  const ici = ac.currentTime, quand = ici + dans;
  if (quand - (dernier.get(nom) ?? -9) < ecart) return () => {};
  dernier.set(nom, quand);
  const v = ac.createGain();
  let s = null, fini = false;
  const stop = (fondu = 0.06) => {
    if (fini) return;
    fini = true;
    joues.delete(stop);
    if (!s) return;
    v.gain.setTargetAtTime(0, ac.currentTime, fondu / 3);
    try { s.stop(ac.currentTime + fondu * 2); } catch { /* déjà fini */ }
  };
  joues.add(stop);
  lire(nom).then((b) => {
    // Lu trop tard pour tomber sur l'image, ou son pas encore autorisé : mieux vaut rien.
    if (fini || !b || ac.state !== "running" || ac.currentTime > quand + 0.15) { joues.delete(stop); return; }
    s = ac.createBufferSource();
    s.buffer = b; s.playbackRate.value = vitesse; v.gain.value = force;
    s.connect(v).connect(sortie);
    s.onended = () => { joues.delete(stop); v.disconnect(); };
    s.start(Math.max(quand, ac.currentTime));
  });
  return stop;
}
/** Éteint tout ce qui joue. */
export function taire(fondu = 0.3) { for (const f of [...joues]) f(fondu); }
/** Une prise au hasard parmi `n` (nom1, nom2…), à peine plus haute ou plus basse : la répétition ne s'entend pas. */
export const sonVarie = (nom, n, o = {}) => son(`${nom}${1 + Math.floor(Math.random() * n)}`, { vitesse: 0.96 + Math.random() * 0.08, ...o });

/** Le son d'un appui : onglet du menu, choix dans une barre, ou simple touche. */
function toucher(ev) {
  const b = ev.target.closest?.("button,a[href],summary,input[type=checkbox],input[type=radio]");
  if (!b || b.disabled || "son" in b.dataset) return;
  if (b.closest("nav,#nav") || "lo" in b.dataset) son("onglet");
  else if (b.matches("[aria-pressed],[aria-current],[aria-selected],input")) son("choix");
  else sonVarie("touche", 2);
}

/** Bouton haut-parleur (écran des cartes). */
export const boutonSon = (libelle) => `<button class="snd" data-son aria-pressed="${niveau > 0}" aria-label="${libelle}" title="${libelle}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5z"/><path class="oui" d="M15.2 9a4.2 4.2 0 0 1 0 6M17.8 6.4a8 8 0 0 1 0 11.2"/><path class="non" d="m15.5 9.5 5 5m0-5-5 5"/></svg></button>`;

if (typeof document !== "undefined") {
  for (const e of ["pointerdown", "pointerup", "keydown"]) addEventListener(e, reveil, { capture: true, passive: true });
  addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-son]");
    if (b) { ev.stopPropagation(); b.setAttribute("aria-pressed", basculerSon()); if (niveau) son("choix"); return; }
    reveil();
    toucher(ev);
  }, true);
  addEventListener("pagehide", () => taire(0.05));
}
