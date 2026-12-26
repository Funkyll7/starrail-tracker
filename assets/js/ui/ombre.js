/** ombre.js — outils des Fantômes de l'apocalypse : classement des équipes, palier de l'équipement, trois meilleures équipes, runs notées. */
import { h } from "../core/dom.js";
import { rendreEquipes } from "./equipes.js";
import { rendrePalier } from "./palier.js";
import { rendreTop3 } from "./top3.js";
import { rendreRuns } from "./runs.js";

const PAGES = { runs: ["Mes combats", rendreRuns], equipes: ["Mes équipes", rendreEquipes], palier: ["Équipement", rendrePalier], top3: ["Trois équipes", rendreTop3] };
export function rendreOmbre(ctx, vue) {
  const k = PAGES[ctx.sous] ? ctx.sous : "runs", corps = h("div", { class: "corps-mode" });
  vue.append(h("div", { class: "tete-outils" }, h("button", { type: "button", class: "retour-outils", "aria-label": "Retour", onclick: () => ctx.aller("mode-ombre") }, "‹"), h("h2", {}, "Outils de l'Ombre")),
    h("div", { class: "segment", role: "tablist" }, Object.entries(PAGES).map(([id, [nom]]) => h("button", { type: "button", role: "tab", "aria-selected": String(id === k), onclick: () => ctx.aller("mode-ombre", { sous: id }) }, nom))), corps);
  PAGES[k][1](ctx, corps);
}
