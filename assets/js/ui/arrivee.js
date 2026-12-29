/**
 * arrivee.js — pendant l'import : les personnages reçus descendent du ciel et se rangent. L'écran reste ouvert le temps que HoYoLAB rende les Voies du
 * Pionnier et de March 7th : leurs places clignotent, chacune tombe à son tour. Un appui accélère, « Passer » ferme (l'import continue).
 */
import { t } from "../core/langue.js";
import { nb, img, bouge, RM } from "./coque.js";
import { chargerImages, urlPerso, urlCone } from "./images.js";
import { faits, taille } from "../domain/arrivee.js";

const PAS = 55, FAIT = 4500;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Les plus avancés tombent en dernier : 5 étoiles, niveau, eidolon. */
const poids = (p) => (p.rarete === 4 ? 0 : 1e6) + (p.niveau || 0) * 1e3 + (p.eidolon || 0);
const prete = (src) => { const i = new Image(); i.src = src; return Promise.race([i.decode().catch(() => {}), pause(1500)]); };
const cone = (p) => (p.cone && urlCone(p.cone.idJeu || p.cone.nom, "icon")) || "";
/** Ouvre l'écran. `change(p)` : ce que l'import change (domain/arrivee.js), pour les pastilles. Rend { voies(ids), voie(id, lue), fini() } ; fini() attend la fin de la chute puis ferme. */
export function arrivee(persos, change = () => null) {
  const d = document.createElement("dialog"), attentes = new Map();
  let ferme = false, vite = 1, minuteur = 0;
  const attendre = async (ms) => { for (let s = 0; s < ms && !ferme; s += 40 * vite) await pause(40); };
  const tombe = (c) => {
    c.classList.add("la");
    for (const a of [bouge(c, [{ translate: "0 -110dvh", scale: "1 1.5", opacity: 0 }, { translate: "0 -30dvh", scale: "1 1.2", opacity: 1, offset: 0.6 }, { translate: "0 0", scale: 1, opacity: 1 }], { duration: 620, easing: "cubic-bezier(.3,.1,.3,1)" }),
      bouge(c.querySelector("em"), [{ opacity: 0, scale: 2.4 }, { opacity: 1, scale: 1 }], { duration: 260, delay: 600 }),
      bouge(c.querySelector("strong"), [{ opacity: 0, scale: 0, rotate: "-40deg" }, { opacity: 1, scale: 1.9, rotate: "14deg", offset: 0.45 }, { scale: 0.85, rotate: "2deg", offset: 0.75 }, { opacity: 1, scale: 1, rotate: "8deg" }], { duration: 520, delay: 640, easing: "ease-out", fill: "backwards" })]) if (a) a.playbackRate = vite;
  };
  const pastille = (x) => (x ? `<strong class="${x.nouveau ? "arr-neuf" : "arr-maj"}">${t(x.nouveau ? "NOUVEAU" : "MAJ")}</strong>` : "");
  const film = (async () => {
    if (RM.matches || !persos.length || !d.showModal) { ferme = true; return; }
    await chargerImages();
    const l = persos.filter((p) => urlPerso(p, "icon")).sort((a, b) => poids(a) - poids(b));
    if (!l.length) { ferme = true; return; }
    d.className = "arr";
    d.setAttribute("aria-label", t("Import en cours"));
    d.style.setProperty("--case", `${taille(l.length, innerWidth, innerHeight)}px`);
    d.innerHTML = `<div class="arr-ciel"><i></i><i></i><i></i></div><div class="arr-tete"><b>${t("Tes personnages arrivent")}</b><span>0 / ${l.length}</span></div>
<div class="arr-corps"><div class="arr-sol">${l.map((p) => `<span class="arr-c r${p.rarete === 4 ? 4 : 5}">${img(urlPerso(p, "icon"))}${cone(p) ? `<em>${img(cone(p))}</em>` : ""}${pastille(change(p))}</span>`).join("")}</div><div class="arr-voies" role="status" hidden></div></div><button class="arr-passe">${t("Passer")}</button>`;
    d.addEventListener("close", () => { ferme = true; clearInterval(minuteur); d.remove(); }, { once: true });
    d.querySelector(".arr-passe").onclick = () => d.close();
    d.onclick = (e) => { if (!e.target.closest(".arr-passe")) vite = 3; };
    await Promise.all(l.map((p) => prete(urlPerso(p, "icon"))));
    document.body.append(d);
    d.showModal();
    const compte = d.querySelector(".arr-tete span");
    for (const [i, c] of [...d.querySelectorAll(".arr-sol .arr-c")].entries()) {
      if (ferme) return;
      tombe(c);
      compte.textContent = `${nb(i + 1)} / ${nb(l.length)}`;
      await attendre(PAS);
    }
    const n = l.map(change), neufs = n.filter((x) => x?.nouveau).length, maj = n.filter((x) => x?.quoi).length;
    if (neufs || maj) compte.textContent = [neufs && t(`Nouveaux : ${neufs}`), maj && t(`Mis à jour : ${maj}`)].filter(Boolean).join(" · ");
    await attendre(neufs || maj ? 1800 : 800);
    montrer();
  })().catch(() => { if (d.open) d.close(); ferme = true; });
  let pose = false;
  const compter = () => {
    const x = [...attentes.values()], n = x.filter((v) => v !== null).length, p = d.querySelector(".arr-voies b");
    if (p) p.textContent = t(`HoYoLAB prépare tes autres Voies : ${n} sur ${x.length}`);
  };
  // Les Voies en attente, une fois la chute finie ; celles déjà rendues tombent aussitôt.
  function montrer() {
    const z = d.querySelector(".arr-voies");
    if (ferme || pose || !z || !attentes.size) return;
    pose = true;
    const f = faits(persos);
    z.innerHTML = `<b></b><div>${[...attentes.keys()].map((id) => `<span class="arr-c r${/^80/.test(id) ? 5 : 4}" data-voie="${id}">${img(urlPerso({ gameId: Number(id) }, "icon"))}</span>`).join("")}</div><p>${t("C'est le site HoYoLAB qui les calcule, cela peut prendre quelques secondes.")}</p><p class="arr-fait" aria-hidden="true">${f[0]}</p>`;
    z.hidden = false;
    compter();
    for (const [id, lue] of attentes) if (lue !== null) marquer(id, lue);
    let i = 0;
    minuteur = setInterval(() => { const e = z.querySelector(".arr-fait"); e.textContent = f[++i % f.length]; bouge(e, [{ opacity: 0, translate: "0 6px" }, { opacity: 1, translate: "0 0" }], { duration: 350 }); }, FAIT);
  }
  const marquer = (id, lue) => { const c = d.querySelector(`[data-voie="${id}"]`); if (c) { if (lue) { c.insertAdjacentHTML("beforeend", pastille(lue.change)); tombe(c); } else c.classList.add("non"); } };
  return {
    voies(ids) { for (const i of ids) attentes.set(String(i), null); film.then(montrer); },
    /** `lue` : false si HoYoLAB ne l'a pas rendue, sinon { change }. */
    voie(id, lue) { attentes.set(String(id), lue); if (pose) { marquer(String(id), lue); compter(); } },
    async fini() { await film; if (!ferme) { await attendre(attentes.size ? 1200 : 400); if (d.open) d.close(); } },
  };
}
