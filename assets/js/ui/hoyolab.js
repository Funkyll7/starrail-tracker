/**
 * hoyolab.js (onglet « Lier HoYoLAB ») : télécharger l'extension, lier son compte HoYoLAB, importer ses persos.
 * Une fois le compte lié, l'onglet affiche le pseudo et l'UID du joueur (main.js majOngletHoyolab).
 */

import { h } from "../core/dom.js";
import { carteHoyolab } from "./reglages.js";

export function rendreHoyolab(ctx, vue) {
  const { nuage } = ctx;
  vue.append(h("div", { class: "page-entete" }, h("h2", {}, "Lier HoYoLAB"),
    h("p", { class: "aide" }, "Importe automatiquement tous tes persos (niveaux, eidolons, traces, cônes, reliques) depuis ton compte HoYoLAB.")));
  if (!nuage || !nuage.configure) {
    vue.append(h("section", { class: "carte carte-hoyolab" },
      h("h2", {}, "Connecte-toi d'abord"),
      h("div", {},
        h("p", {}, "Le lien HoYoLAB est gardé dans ton compte Layrical : connecte-toi avec Discord, puis reviens ici."),
        h("div", { class: "ligne" }, h("button", { class: "btn btn-primaire", type: "button", onclick: () => nuage.connecter("discord").catch(() => {}) }, "Se connecter avec Discord")))));
    return;
  }
  vue.append(carteHoyolab(ctx));
}
