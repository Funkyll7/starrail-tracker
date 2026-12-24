/**
 * ui/maj.js — le bandeau « nouvelle version », la fenêtre des nouveautés et le
 * mot d'accueil après une mise à jour.
 */

import { APP_VERSION, CONFIG } from "../config.js";
import { h, dialogue, toast } from "../core/dom.js";
import { miseAJour, notesEntre, comparerVersions, lireVersionDistante } from "../core/maj.js";
import { t as trad, LOCALE, dictionnaire } from "../core/langue.js";

const IGNOREE = "srt.maj-ignoree"; // sessionStorage : « plus tard » vaut pour cet onglet

function lire(stock, cle) {
  try {
    return stock.getItem(cle);
  } catch {
    return null;
  }
}
function ecrire(stock, cle, v) {
  try {
    stock.setItem(cle, v);
  } catch {
    /* navigation privée */
  }
}

const dateFr = (d) => {
  const t = Date.parse(d);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString(LOCALE, { day: "numeric", month: "long", year: "numeric" }) : d || "";
};

/** Liste des versions et de leurs notes. */
export function listeNotes(entrees) {
  if (!entrees.length) return h("p", { class: "aide" }, "Pas de notes pour cette version.");
  dictionnaire("fiches"); // les notes se traduisent quand il arrive
  return h("div", { class: "maj-notes" },
    entrees.map((e) =>
      h("section", {},
        h("h3", {}, `Version ${e.version}`, e.date ? h("span", { class: "aide" }, ` · ${dateFr(e.date)}`) : null),
        h("ul", {}, (e.notes || []).map((n) => h("li", {}, n))))));
}

/** Fenêtre « Nouveautés » ; avec un bouton de mise à jour si une version attend. */
export function montrerNouveautes(info = miseAJour.distante, depuis = null) {
  const entrees = info ? notesEntre(info, depuis) : [];
  const actions = [];
  if (miseAJour.disponible) {
    actions.push(h("button", { class: "btn btn-primaire", value: "maj", type: "button", onclick: () => miseAJour.appliquer() }, "Mettre à jour maintenant"));
  }
  actions.push(h("button", { class: "btn", value: "ok" }, "Fermer"));
  dialogue(miseAJour.disponible ? `Nouvelle version ${miseAJour.versionDistante || ""}`.trim() : "Nouveautés", listeNotes(entrees), actions);
}

/** Bandeau fixe en haut de page, posé une seule fois et tenu à jour. */
export function installerBandeau() {
  const texte = h("span", { class: "maj-texte" });
  const bouton = h("button", { class: "btn btn-primaire", type: "button" }, "Mettre à jour");
  const bandeau = h("div", { class: "maj-bandeau", role: "status", "aria-live": "polite", hidden: true },
    h("span", { class: "maj-icone", "aria-hidden": "true" }, "⟳"),
    texte,
    h("button", { class: "btn-icone", type: "button", "aria-label": "Plus tard", title: "Plus tard", onclick: () => {
      ecrire(sessionStorage, IGNOREE, miseAJour.versionDistante || "sw");
      bandeau.hidden = true;
    } }, "✕"),
    h("div", { class: "maj-actions" },
      h("button", { class: "btn btn-lien", type: "button", onclick: () => montrerNouveautes(miseAJour.distante, APP_VERSION) }, "Voir les nouveautés"),
      bouton));
  bouton.addEventListener("click", async () => {
    bouton.disabled = true;
    bouton.textContent = trad("Mise à jour…");
    await miseAJour.appliquer();
  });
  document.body.prepend(bandeau);

  const rendre = (m) => {
    const v = m.versionDistante;
    const nouvelle = v && comparerVersions(v, APP_VERSION) > 0;
    texte.textContent = trad(nouvelle
      ? `Nouvelle version ${v} disponible (tu as la ${APP_VERSION}).`
      : "Une nouvelle version du site est prête.");
    const ignoree = lire(sessionStorage, IGNOREE) === (v || "sw");
    bandeau.hidden = !m.disponible || ignoree;
  };
  miseAJour.surChangement(rendre);
  rendre(miseAJour);
}

/**
 * Après une mise à jour (ou à la première visite) : un mot discret avec les
 * nouveautés depuis la dernière version vue dans ce navigateur.
 */
export async function accueillirNouvelleVersion() {
  const vue = lire(localStorage, CONFIG.storage.versionVue);
  ecrire(localStorage, CONFIG.storage.versionVue, APP_VERSION);
  if (!vue || comparerVersions(APP_VERSION, vue) <= 0) return; // première visite ou rien de neuf
  const info = miseAJour.distante || (await lireVersionDistante());
  const entrees = info ? notesEntre(info, vue, APP_VERSION) : [];
  toast(h("span", {},
    `Site mis à jour : version ${APP_VERSION}. `,
    entrees.length ? h("button", { class: "btn btn-lien", type: "button", onclick: () => montrerNouveautes(info, vue) }, "Voir les nouveautés") : null), "ok", 9000);
}
