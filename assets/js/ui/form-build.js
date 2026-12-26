/**
 * form-build.js — saisie d'un build : nom, stats du panneau, reliques (4 pièces ou 2 + 2), ornement planaire, cône.
 */
import { h, vider } from "../core/dom.js";
import { trouverCone, coneParId } from "../domain/sim/catalogue-cones.js";
import { CHAMPS_BUILD } from "../domain/sim/builds.js";
import { CAVERNES, PLANAIRES, TYPES_2P, lireConfig, configVersSets } from "../domain/sim/sets.js";

/** Formulaire d'un build perso : nom, stats du panneau, reliques (4p ou 2p+2p), planaire, cône. */
export function formulaireBuild(ctx, p, b, changer, fermer) {
  const nom = h("input", { type: "text", value: b.nom, oninput: (e) => { b.nom = e.target.value; changer(); } });
  const stats = h("div", { class: "grille-build" }, CHAMPS_BUILD.map(([k, lib, suf]) => h("label", { class: "champ" },
    h("span", { class: "champ-label" }, `${lib}${suf ? " (%)" : ""}`),
    h("input", { type: "number", step: suf ? "0.1" : "1", value: Number.isFinite(b.stats[k]) ? b.stats[k] : "",
      oninput: (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) b.stats[k] = v; else delete b.stats[k]; changer(); } }))));
  const cfg = lireConfig(b.sets || []);
  const modeCav = h("select", {}, h("option", { value: "4", selected: !cfg.caverne || Boolean(cfg.caverne.quatre) }, "4 pièces d'un set"), h("option", { value: "2", selected: Boolean(cfg.caverne && cfg.caverne.deux) }, "2 + 2 pièces"));
  const quatre = h("select", {}, h("option", { value: "" }, "— aucun —"), CAVERNES.map((c) => h("option", { value: c.id, selected: cfg.caverne && cfg.caverne.quatre === c.id }, c.nom)));
  const deux = [0, 1].map((i) => h("select", {}, Object.entries(TYPES_2P).map(([t, x]) => h("option", { value: t, selected: cfg.caverne && cfg.caverne.deux && cfg.caverne.deux[i] === t }, `2p ${x.nom}`))));
  const plan = h("select", {}, h("option", { value: "" }, "— aucun —"), PLANAIRES.map((x) => h("option", { value: x.id, selected: cfg.planaire === x.id }, x.nom)));
  const zoneCav = h("div", { class: "ligne" });
  const majSets = () => {
    const c = { caverne: null, planaire: plan.value || null, inconnus: [] };
    if (modeCav.value === "4" && quatre.value) c.caverne = { quatre: quatre.value };
    if (modeCav.value === "2") c.caverne = { deux: deux.map((d) => d.value) };
    b.sets = configVersSets(c);
    vider(zoneCav).append(...(modeCav.value === "4" ? [quatre] : deux));
    changer();
  };
  for (const x of [modeCav, quatre, plan, ...deux]) x.addEventListener("change", majSets);
  vider(zoneCav).append(...(modeCav.value === "4" ? [quatre] : deux));
  const inv = ctx.compte.inventaireCones(trouverCone).map((c) => ({ ...c, cat: coneParId(c.id) })).filter((c) => c.cat && (!p.voie || c.cat.voie === p.voie));
  const cone = h("select", { onchange: (e) => {
    const c = inv.find((x) => x.id === e.target.value);
    b.cone = c ? { id: c.id, nom: c.cat.nomFr || c.cat.fr || c.cat.nom, s: c.s } : null;
    changer();
  } }, h("option", { value: "" }, "— aucun —"), inv.map((c) => h("option", { value: c.id, selected: b.cone && (b.cone.id === c.id || b.cone.nom === (c.cat.nomFr || c.cat.nom)) }, `${c.cat.nomFr || c.cat.nom} S${c.s}`)));
  return h("div", { class: "form-build" },
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Nom du build"), nom),
    h("p", { class: "aide" }, "Stats du panneau AVEC les sets et le cône de ce build (comme l'écran du jeu)."),
    stats,
    h("div", { class: "ligne" }, h("span", { class: "champ-label" }, "Reliques"), modeCav), zoneCav,
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Ornement planaire"), plan),
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Cône (parmi les tiens)"), cone),
    h("div", { class: "ligne" }, h("button", { type: "button", class: "btn", onclick: fermer }, "Terminer")));
}

