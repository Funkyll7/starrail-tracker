/**
 * revelation.js — ouverture des notes en cartes (demande du joueur, 31/12/2026), avec les cartes de l'import (arrivee.js) : le personnage descend de dos, se retourne,
 * puis sa lettre surgit à côté. De la pire note à la meilleure ; l'effet monte avec la lettre, la dernière carte a le sien. Un appui passe à la suivante.
 */
import { t } from "../core/langue.js";
import { nb, img, bouge, te, RM } from "./coque.js";
import { chargerImages, urlPerso } from "./images.js";
import { insigne } from "./insigne.js";
import { boutonSon, preparer, son, sonVarie, taire } from "../core/son.js";

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Lumière de chaque lettre, temps laissé avant la carte suivante, éclats. */
const EFFETS = {
  E: ["#98918b", 900, 0], D: ["#74b3a0", 1000, 0], C: ["#e2a077", 1100, 0], B: ["#c3cfe2", 1300, 6], A: ["#ffc83a", 1600, 12],
  S: ["#ee5cff", 2100, 22], SS: ["#ee5cff", 2600, 34], SSS: ["#ee5cff", 3400, 52],
};
/** Lettres annoncées par un souffle de cymbale. */
const GRANDES = ["S", "SS", "SSS"];
const visuel = (p) => urlPerso(p, "preview") || urlPerso(p, "icon") || "";

/** `l` : [{ p, rang, valeur }], de la pire à la meilleure. Promesse tenue une fois l'écran fermé. */
export async function reveler(l) {
  await chargerImages();
  const d = document.createElement("dialog");
  const premier = l.findIndex((x) => !"EDC".includes(x.rang)); // de la pire à la meilleure : B, ou la première lettre au-dessus
  let ferme = false, passe = null, tout = RM.matches, ici = 0, saut = 0;
  /** Attend `ms`, ou un appui. Infinity : seulement l'appui. */
  const attendre = (ms) => (ferme || tout || ici < saut ? null : new Promise((ok) => { passe = ok; if (ms < 1e6) setTimeout(ok, ms); }));
  d.className = "arr rev gros";
  d.setAttribute("aria-label", t("Tes notes"));
  preparer("carte1", "carte2", "carte3", "elan", "montee", "bilan", ...new Set(l.map((x) => x.rang.toLowerCase())));
  d.innerHTML = `<div class="arr-ciel"><i></i><i></i><i></i></div>${boutonSon(t("Sons"))}<div class="rev-tete" aria-live="polite"></div><div class="arr-scene"></div><div class="rev-bas"><p>${t("Touche l'écran pour passer à la suite")}</p>${premier > 0 ? `<button class="arr-passe" data-saut>${t(`Passer au premier ${l[premier].rang}`)}</button>` : ""}<button class="arr-passe" data-tout>${t(l.length > 1 ? "Tout révéler" : "Fermer")}</button></div>`;
  const fini = new Promise((ok) => d.addEventListener("close", () => { ferme = true; passe && passe(); taire(); d.remove(); ok(); }, { once: true }));
  const scene = d.querySelector(".arr-scene"), tete = d.querySelector(".rev-tete");
  d.onclick = (e) => {
    if (e.target.closest("[data-fin]")) d.close();
    else if (e.target.closest("[data-saut]")) { saut = premier; passe && passe(); }
    else if (e.target.closest("[data-tout]")) { if (l.length < 2) d.close(); else { tout = true; passe && passe(); } }
    else if (passe) passe();
  };
  document.body.append(d);
  d.showModal();
  let annonce = () => {}, lettre = () => {};
  for (const [i, x] of l.entries()) {
    if (ferme || tout) break;
    if ((ici = i) < saut) continue;
    if (i === premier) d.querySelector("[data-saut]")?.remove();
    const [lumiere, duree, eclats] = EFFETS[x.rang], final = i === l.length - 1 && l.length > 1, suite = l[i + 1];
    if (suite) new Image().src = visuel(suite.p);
    d.style.setProperty("--lum", lumiere);
    tete.textContent = final ? t("Ta meilleure note") : l.length > 1 ? `${nb(i + 1)} / ${nb(l.length)}` : "";
    scene.innerHTML = `<i class="arr-rai"></i><div class="rev-duo"><div class="arr-v r${x.p.rarete === 4 ? 4 : 5}"><div class="arr-dos"></div><div class="arr-face">${img(visuel(x.p))}<p><b>${te(x.p.nom)}</b></p></div></div>
<div class="rev-note">${insigne(x.rang, `${t("Rang")} ${x.rang}`)}<b>${x.valeur}</b>${Array.from({ length: final ? eclats + 16 : eclats }, () => "<u></u>").join("")}</div></div>`;
    const carte = scene.querySelector(".arr-v"), note = scene.querySelector(".rev-note"), rai = scene.querySelector(".arr-rai");
    const chute = final ? 1500 : 700, vite = l.length > 12 && "EDC".includes(x.rang) ? 0.7 : 1; // la fin se fait attendre ; un gros compte passe vite sur les petites notes
    note.style.visibility = "hidden";
    bouge(rai, [{ opacity: 0, scale: "0 1" }, { opacity: 1, scale: "1 1", offset: 0.35 }, { opacity: final ? 0.9 : 0.5, scale: final ? "2 1" : "1.4 1" }], { duration: (chute + 250) * vite, fill: "both" });
    bouge(carte, [{ transform: "translateY(-100dvh) rotateY(180deg)" }, { transform: "translateY(0) rotateY(180deg)", offset: 0.4 }, ...(final ? [{ transform: "translateY(0) rotateY(180deg) scale(1.05)", offset: 0.75 }] : []), { transform: "translateY(0) rotateY(0deg)" }], { duration: chute * vite, easing: "cubic-bezier(.3,.7,.3,1)" });
    sonVarie("carte", 3, { dans: final ? 0.1 : 0 });
    annonce = final ? son("montee") : GRANDES.includes(x.rang) ? son("elan", { dans: 0.12 }) : () => {};
    await attendre((chute + 220) * vite);
    annonce(); // un appui a pu passer la descente : rien ne monte plus une fois la lettre là
    if (ferme || tout) break;
    if (i < saut) continue;
    note.style.visibility = "";
    const fort = eclats > 20 || final;
    lettre(0.25);
    lettre = son(x.rang.toLowerCase(), { dans: fort ? 0.31 : 0.21 }); // l'instant où l'insigne touche la carte
    bouge(note.querySelector(".ins"), [{ opacity: 0, scale: fort ? 4 : 2.4, rotate: "-16deg" }, { opacity: 1, scale: 0.86, rotate: "4deg", offset: 0.55 }, { scale: 1.08, rotate: "-2deg", offset: 0.8 }, { scale: 1, rotate: "0deg" }], { duration: fort ? 560 : 380, easing: "ease-in" });
    bouge(note.querySelector("b"), [{ opacity: 0, translate: "0 10px" }, { opacity: 1, translate: "0 0" }], { duration: 260, delay: 380 });
    if (fort) bouge(scene.querySelector(".rev-duo"), [{ translate: "0 0" }, { translate: "-7px 4px" }, { translate: "6px -4px" }, { translate: "-3px 2px" }, { translate: "0 0" }], { duration: 300, delay: 310 });
    note.querySelectorAll("u").forEach((u) => {
      const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * (final ? 260 : 170);
      bouge(u, [{ opacity: 1, translate: "0 0", scale: 1.4 }, { opacity: 0, translate: `${Math.cos(a) * r}px ${Math.sin(a) * r}px`, scale: 0.2 }], { duration: 700 + Math.random() * 500, delay: 300, easing: "ease-out", fill: "both" });
    });
    await attendre(final ? Infinity : l.length > 1 ? duree * vite : Infinity);
    if (suite && !ferme && !tout && i >= saut) await bouge(scene.querySelector(".rev-duo"), [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.8, translate: "0 6dvh" }], { duration: 160, fill: "forwards" })?.finished.catch(() => {});
  }
  if (ferme) return fini;
  if (l.length < 2 && !RM.matches) { d.close(); return fini; }
  // Récapitulatif : la meilleure en premier.
  son("bilan");
  const compte = [...new Set(l.map((x) => x.rang))].reverse().map((r) => `<li>${insigne(r, r)}<b>${nb(l.filter((x) => x.rang === r).length)}</b></li>`).join("");
  d.classList.add("rev-fin");
  tete.innerHTML = `<b>${t("Tes notes")}</b><ul>${compte}</ul>`;
  scene.innerHTML = `<div class="rev-gri" tabindex="0">${[...l].reverse().map((x) => `<div class="r${x.p.rarete === 4 ? 4 : 5}">${img(urlPerso(x.p, "icon") || "", "", "", true)}${insigne(x.rang, x.rang)}<span>${te(x.p.nom)}</span></div>`).join("")}</div>`;
  d.querySelector(".rev-bas").outerHTML = `<button class="arr-passe" data-fin>${t("Terminer")}</button>`;
  d.querySelector("[data-fin]").focus({ preventScroll: true });
  scene.querySelectorAll(".rev-gri>div").forEach((x, i) => bouge(x, [{ opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1 }], { duration: 260, delay: Math.min(i, 40) * 18 }));
  return fini;
}
