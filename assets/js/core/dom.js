import { t, suivre, EN, LOCALE } from "./langue.js";

/** Attributs lus par l'utilisateur, donc traduits. */
const TRADUITS = new Set(["title", "alt", "placeholder", "aria-label"]);

/**
 * dom.js — fabriquer du DOM sans framework.
 *
 * `h("div", { class: "x", onclick }, enfant, "texte")` : les attributs `on…`
 * deviennent des écouteurs, `null`/`false` sont ignorés, les tableaux aplatis.
 * Tout texte passe par `textContent` : aucune donnée importée (noms venus de
 * l'API, notes) n'est jamais interprétée comme du HTML.
 */

export function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else if (TRADUITS.has(k) && typeof v === "string") { el.setAttribute(k, t(v)); suivre(el, k, v); }
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  ajouter(el, enfants);
  return el;
}

function ajouter(el, enfants) {
  for (const e of enfants) {
    if (e === null || e === undefined || e === false) continue;
    if (Array.isArray(e)) ajouter(el, e);
    else if (e instanceof Node) el.appendChild(e);
    else {
      // Une option sans « value » se lit par son texte : elle garde sa valeur française.
      if (EN && el.tagName === "OPTION" && !el.hasAttribute("value")) el.value = String(e);
      const n = document.createTextNode(t(String(e)));
      el.appendChild(n);
      suivre(n, null, String(e));
    }
  }
}

/** Élément SVG (pour les petits graphiques). */
export function svg(tag, attrs = {}, ...enfants) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  for (const e of enfants.flat()) if (e) el.appendChild(e instanceof Node ? e : document.createTextNode(t(String(e))));
  return el;
}

/**
 * Ajoute des enfants en ignorant null / false. `Element.append(null)` écrirait
 * le texte « null » à l'écran : toutes les vues passent par ici.
 */
export function remplir(el, ...enfants) {
  ajouter(el, enfants);
  return el;
}

/** « 1 personnage », « 3 personnages ». */
export function pluriel(n, un, plusieurs = `${un}s`) {
  return `${n} ${n > 1 ? plusieurs : un}`;
}

export function vider(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export const $ = (sel, racine = document) => racine.querySelector(sel);

let zoneToasts = null;
/** Message bref en bas de l'écran. */
export function toast(message, type = "info", duree = 3500) {
  if (!zoneToasts) {
    zoneToasts = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
    document.body.appendChild(zoneToasts);
  }
  const t = h("div", { class: `toast toast-${type}` }, message);
  zoneToasts.appendChild(t);
  setTimeout(() => t.classList.add("sortie"), duree);
  setTimeout(() => t.remove(), duree + 400);
}

/** Nombre écrit selon la langue du site : 1 234,5 ou 1,234.5. */
export function nb(v, dec = 0) {
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return "—";
  return Number(v).toLocaleString(LOCALE, { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export function pct(v, dec = 0) {
  return `${nb(v * 100, dec)} %`;
}

/** Boîte de dialogue modale native ; renvoie l'élément <dialog>. */
export function dialogue(titre, contenu, actions = []) {
  const d = h(
    "dialog",
    { class: "dlg" },
    h("form", { method: "dialog", class: "dlg-corps" },
      h("header", { class: "dlg-tete" }, h("h2", {}, titre), h("button", { class: "btn-icone", value: "annuler", "aria-label": "Fermer" }, "✕")),
      h("div", { class: "dlg-contenu" }, contenu),
      actions.length ? h("footer", { class: "dlg-pied" }, actions) : null
    )
  );
  d.addEventListener("close", () => d.remove());
  (document.getElementById("lay") || document.body).appendChild(d); // dans .lay : la boîte suit ses couleurs, téléphone ou ordinateur
  d.showModal();
  return d;
}

export function uid() {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

export function maintenant() {
  return new Date().toISOString();
}

export function aujourdhui() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
