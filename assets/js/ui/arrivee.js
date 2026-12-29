/**
 * arrivee.js — pendant l'import : les personnages reçus descendent du ciel et se rangent, puis les plus avancés se retournent un par un avec
 * leur cône de lumière. Un appui accélère, « Passer » ferme ; rien n'est joué si l'appareil demande moins d'animations.
 */
import { t } from "../core/langue.js";
import { esc, nb, img, bouge, RM, REB } from "./coque.js";
import { chargerImages, urlPerso, urlCone } from "./images.js";

const VEDETTES = 8, PAS = 55;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Les plus avancés : 5 étoiles, niveau, eidolon, puis niveau du cône. */
const poids = (p) => (p.rarete === 4 ? 0 : 1e6) + (p.niveau || 0) * 1e3 + (p.eidolon || 0) * 100 + ((p.cone && p.cone.niveau) || 0);
const prete = (src) => { const i = new Image(); i.src = src; return Promise.race([i.decode().catch(() => {}), pause(1500)]); };
const cone = (p) => (p.cone && urlCone(p.cone.idJeu || p.cone.nom, "icon")) || "";

export async function arrivee(persos) {
  if (RM.matches || !persos.length || typeof HTMLDialogElement === "undefined") return;
  await chargerImages();
  const l = persos.filter((p) => urlPerso(p, "icon")).sort((a, b) => poids(b) - poids(a)), tetes = l.slice(0, VEDETTES).reverse(), rangs = l.slice().reverse();
  if (!l.length) return;
  const d = document.createElement("dialog");
  d.className = "arr";
  d.setAttribute("aria-label", t("Import en cours"));
  d.innerHTML = `<div class="arr-ciel"><i></i><i></i><i></i></div><div class="arr-tete" role="status"><b>${t("Tes personnages arrivent")}</b><span>0 / ${l.length}</span></div><div class="arr-scene"></div>
<div class="arr-sol">${rangs.map((p) => `<span class="arr-c r${p.rarete === 4 ? 4 : 5}">${img(urlPerso(p, "icon"))}${cone(p) ? `<em>${img(cone(p))}</em>` : ""}</span>`).join("")}</div><button class="arr-passe">${t("Passer")}</button>`;
  document.body.append(d);
  let fini = false, vite = 1;
  const fermer = new Promise((ok) => d.addEventListener("close", () => { fini = true; d.remove(); ok(); }, { once: true }));
  const joue = (x, k, o) => { const a = bouge(x, k, o); if (a) a.playbackRate = vite; return a; };
  const attendre = async (ms) => { for (let s = 0; s < ms && !fini; s += 40 * vite) await pause(40); };
  d.querySelector(".arr-passe").onclick = () => d.close();
  d.onclick = (e) => { if (!e.target.closest(".arr-passe")) { vite = 3; for (const a of d.getAnimations({ subtree: true })) if (!(a instanceof CSSAnimation)) a.playbackRate = 3; } };
  await Promise.all([...rangs.map((p) => urlPerso(p, "icon")), ...tetes.map((p) => urlPerso(p, "preview"))].filter(Boolean).map(prete));
  d.showModal();
  const film = (async () => {
    const compte = d.querySelector(".arr-tete span"), scene = d.querySelector(".arr-scene"), cartes = [...d.querySelectorAll(".arr-c")];
    // Pluie : chacun tombe à sa place, son cône se pose sur lui.
    for (const [i, c] of cartes.entries()) {
      if (fini) return;
      c.classList.add("la");
      joue(c, [{ translate: "0 -110dvh", scale: "1 1.5", opacity: 0 }, { translate: "0 -30dvh", scale: "1 1.2", opacity: 1, offset: 0.6 }, { translate: "0 0", scale: 1, opacity: 1 }], { duration: 620, easing: "cubic-bezier(.3,.1,.3,1)" });
      joue(c.querySelector("em"), [{ opacity: 0, scale: 2.4 }, { opacity: 1, scale: 1 }], { duration: 260, delay: 600 });
      compte.textContent = `${nb(i + 1)} / ${nb(l.length)}`;
      await attendre(PAS);
    }
    await attendre(700);
    // Vedettes : la carte descend de dos dans un rayon de lumière, se retourne, puis son cône glisse à côté d'elle.
    d.classList.add("gros");
    for (const p of tetes) {
      if (fini) return;
      const u = cone(p) && urlCone(p.cone.idJeu || p.cone.nom);
      scene.innerHTML = `<i class="arr-rai"></i><div class="arr-v r${p.rarete === 4 ? 4 : 5}"><div class="arr-dos"></div><div class="arr-face">${img(urlPerso(p, "preview") || urlPerso(p, "icon"))}<p><b>${esc(t(p.nom))}</b><span>${t("Niv.")} ${p.niveau || 1}${p.eidolon ? ` · E${p.eidolon}` : ""}</span>${u ? `<span>${esc(t(p.cone.nom))}</span>` : ""}</p></div></div>${u ? `<div class="arr-k">${img(u)}</div>` : ""}`;
      const v = scene.querySelector(".arr-v"), k = scene.querySelector(".arr-k");
      joue(scene.querySelector(".arr-rai"), [{ opacity: 0, scale: "0 1" }, { opacity: 1, scale: "1 1", offset: 0.35 }, { opacity: 0.55, scale: "1.5 1" }], { duration: 900, fill: "both" });
      joue(v, [{ transform: "translateY(-100dvh) rotateY(180deg)" }, { transform: "translateY(0) rotateY(180deg)", offset: 0.5 }, { transform: "translateY(0) rotateY(0deg)" }], { duration: 900, easing: "cubic-bezier(.3,.7,.3,1)" });
      joue(k, [{ opacity: 0, translate: "-60% 0", rotate: "-12deg" }, { opacity: 1, translate: "0 0", rotate: "5deg" }], { duration: 420, delay: 820, easing: REB });
      await attendre(1550);
      joue(scene, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.7 }], { duration: 180, fill: "none" });
      await attendre(170);
    }
    if (!fini) d.close();
  })();
  film.catch(() => { if (d.open) d.close(); });
  await fermer;
}
