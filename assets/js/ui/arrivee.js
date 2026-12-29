/**
 * arrivee.js — pendant l'import : les personnages reçus descendent du ciel et se rangent. L'écran reste ouvert le temps que HoYoLAB rende les Voies du
 * Pionnier et de March 7th : leurs places clignotent, chacune tombe à son tour. Un appui accélère, « Passer » ferme (l'import continue).
 */
import { t } from "../core/langue.js";
import { nb, img, bouge, esc, te, RM } from "./coque.js";
import { chargerImages, urlPerso, urlCone } from "./images.js";
import { faits, taille } from "../domain/arrivee.js";

const PAS = 55, FAIT = 4500;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Les plus avancés tombent en dernier : 5 étoiles, niveau, eidolon. */
const poids = (p) => (p.rarete === 4 ? 0 : 1e6) + (p.niveau || 0) * 1e3 + (p.eidolon || 0);
const prete = (src) => { const i = new Image(); i.src = src; return Promise.race([i.decode().catch(() => {}), pause(1500)]); };
const cone = (p) => (p.cone && urlCone(p.cone.idJeu || p.cone.nom, "icon")) || "";
/** Ouvre l'écran. `change(p)` : ce que l'import change (domain/arrivee.js), pour les pastilles.
 * `manuels` : personnages ajoutés à la main et inconnus de HoYoLAB ; une carte par personnage, `choisir(p, garder)` reçoit la réponse. Rend { voies(ids), voie(id, lue), fini() } ; fini() attend la fin de la chute puis ferme. */
export function arrivee(persos, { change = () => null, manuels = [], choisir } = {}) {
  const d = document.createElement("dialog"), attentes = new Map();
  let ferme = false, vite = 1, minuteur = 0;
  const attendre = async (ms) => { for (let s = 0; s < ms && !ferme; s += 40 * vite) await pause(40); };
  const tombe = (c) => {
    c.classList.add("la");
    for (const a of [bouge(c, [{ translate: "0 -110dvh", scale: "1 1.5", opacity: 0 }, { translate: "0 -30dvh", scale: "1 1.2", opacity: 1, offset: 0.6 }, { translate: "0 0", scale: 1, opacity: 1 }], { duration: 620, easing: "cubic-bezier(.3,.1,.3,1)" }),
      bouge(c.querySelector("em"), [{ opacity: 0, scale: 2.4 }, { opacity: 1, scale: 1 }], { duration: 260, delay: 600 }),
      bouge(c.querySelector("strong"), [{ opacity: 0, scale: 0, rotate: "-40deg" }, { opacity: 1, scale: 1.9, rotate: "14deg", offset: 0.45 }, { scale: 0.85, rotate: "2deg", offset: 0.75 }, { opacity: 1, scale: 1, rotate: "8deg" }], { duration: 520, delay: 640, easing: "ease-out", fill: "backwards" })]) if (a) a.playbackRate = vite;
  };
  const pastille = (x) => (x ? `<strong class="${x.nouveau ? "arr-neuf" : "arr-maj"}">${t(x.nouveau ? "NEW" : "MAJ")}</strong>` : "");
  const film = (async () => {
    if ((RM.matches && !manuels.length) || !persos.length || !d.showModal) { ferme = true; return; }
    await chargerImages();
    const l = persos.filter((p) => urlPerso(p, "icon")).sort((a, b) => poids(a) - poids(b));
    if (!l.length) { ferme = true; return; }
    d.className = "arr";
    d.setAttribute("aria-label", t("Import en cours"));
    d.style.setProperty("--case", `${taille(l.length, innerWidth, innerHeight)}px`);
    d.innerHTML = `<div class="arr-ciel"><i></i><i></i><i></i></div><div class="arr-tete"><b>${t("Tes personnages arrivent")}</b><span>0 / ${l.length}</span></div>
<div class="arr-corps"><div class="arr-sol">${l.map((p) => `<span class="arr-c r${p.rarete === 4 ? 4 : 5}">${img(urlPerso(p, "icon"))}${cone(p) ? `<em>${img(cone(p))}</em>` : ""}${pastille(change(p))}</span>`).join("")}</div><div class="arr-voies" role="status" hidden></div></div><div class="arr-scene" hidden></div><button class="arr-passe">${t("Passer")}</button>`;
    d.addEventListener("close", () => { ferme = true; clearInterval(minuteur); d.remove(); }, { once: true });
    d.querySelector(".arr-passe").onclick = () => d.close();
    d.onclick = (e) => { if (!e.target.closest("button")) vite = 3; };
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
    await demander();
    montrer();
  })().catch(() => { if (d.open) d.close(); ferme = true; });
  /** Une carte par personnage ajouté à la main : elle descend de dos, se retourne, puis attend la réponse. « Passer » laisse la question pour le prochain import. */
  async function demander() {
    const z = d.querySelector(".arr-scene");
    if (ferme || !manuels.length) return;
    d.classList.add("gros");
    z.hidden = false;
    for (const [i, p] of manuels.entries()) {
      const reste = manuels.length - i;
      z.innerHTML = `<i class="arr-rai"></i><div class="arr-v r${p.rarete === 4 ? 4 : 5}"><div class="arr-dos"></div><div class="arr-face">${img(urlPerso(p, "preview") || urlPerso(p, "icon") || "")}<p><b>${te(p.nom)}</b><span>${t("Niv.")} ${esc(p.niveau || 1)}${p.eidolon ? ` · E${esc(p.eidolon)}` : ""}</span></p></div></div>
<div class="arr-q" inert><p>${t("Ce personnage a été ajouté à la main, mais il n'est pas détecté sur ton compte HoYoLAB. Le garde-t-on ?")}</p><div><button class="arr-oui" data-r="1">${t("On le garde")}</button><button data-r="0">${t("Supprimer")}</button></div>${reste > 1 ? `<button class="arr-tous" data-r="2">${t(`Garder les ${reste} restants`)}</button>` : ""}</div>`;
      const carte = z.querySelector(".arr-v");
      bouge(z.querySelector(".arr-rai"), [{ opacity: 0, scale: "0 1" }, { opacity: 1, scale: "1 1", offset: 0.35 }, { opacity: 0.55, scale: "1.5 1" }], { duration: 900, fill: "both" });
      bouge(z.querySelector(".arr-v"), [{ transform: "translateY(-100dvh) rotateY(180deg)" }, { transform: "translateY(0) rotateY(180deg)", offset: 0.5 }, { transform: "translateY(0) rotateY(0deg)" }], { duration: 900, easing: "cubic-bezier(.3,.7,.3,1)" });
      bouge(z.querySelector(".arr-q"), [{ opacity: 0, translate: "0 14px" }, { opacity: 1, translate: "0 0" }], { duration: 300, delay: 850, fill: "backwards" });
      // Rien à toucher tant que la question n'est pas lisible : un appui de trop ne supprime personne.
      setTimeout(() => { const q = z.querySelector(".arr-q"); if (q && z.contains(carte)) { q.inert = false; q.querySelector(".arr-oui").focus({ preventScroll: true }); } }, 1250);
      const r = await new Promise((ok) => {
        for (const b of z.querySelectorAll("[data-r]")) b.onclick = () => ok(b.dataset.r);
        d.addEventListener("close", () => ok(null), { once: true });
      });
      if (r === null) return;
      if (r === "2") { for (const q of manuels.slice(i)) choisir(q, true); break; }
      choisir(p, r === "1");
      await bouge(z.querySelector(".arr-v"), r === "1" ? [{ scale: 1 }, { scale: 0.2, translate: "0 -30dvh", opacity: 0 }] : [{ scale: 1 }, { scale: 0.7, rotate: "9deg", translate: "0 60dvh", opacity: 0, filter: "grayscale(1)" }], { duration: 320, fill: "forwards" })?.finished.catch(() => {});
    }
    z.hidden = true;
    d.classList.remove("gros");
  }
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
