/**
 * reglages-joueur.js — panneau « Mes réglages » de la fiche perso (onglet Kit) : multiplicateurs de DGT
 * par type, stats ajoutées et règles « quand … alors … » que le simulateur applique (domain/sim/regles-joueur.js).
 * Tout est stocké dans p.surcharge et enregistré avec la fiche.
 */

import { h, vider } from "../core/dom.js";
import { ALORS, KINDS, QUAND, STATS, aDesReglages } from "../domain/sim/regles-joueur.js";
import { t as trad } from "../core/langue.js";

export function panneauReglages(p, changer) {
  const boite = h("details", { class: "reglages-joueur" });
  const corps = h("div", { class: "rj-corps" });
  const s = () => (p.surcharge = p.surcharge || { mult: {}, stats: {}, regles: [] });
  const titre = () => `Mes réglages du simulateur${aDesReglages(p) ? " — actifs" : ""}`;
  const resume = h("summary", {}, titre());
  const maj = () => { resume.textContent = trad(titre()); changer(); };

  const champ = (lib, val, unite, set, pas = "any") => {
    const i = h("input", { type: "number", step: pas, value: Number.isFinite(val) ? val : "", placeholder: "—", class: "rj-nombre" });
    i.addEventListener("change", () => { set(i.value === "" ? undefined : Number(i.value)); maj(); });
    return h("label", { class: "rj-champ" }, h("span", {}, lib), i, unite ? h("small", {}, unite) : null);
  };

  const rendre = () => {
    const x = s();
    x.mult = x.mult || {};
    x.stats = x.stats || {};
    x.regles = x.regles || [];
    vider(corps).append(...[
      h("p", { class: "aide" }, "Pour tester une hypothèse ou corriger un chiffre faux sans attendre une mise à jour. S'applique à toutes les simulations où ce perso joue. Vide = inchangé."),
      h("h4", {}, "Multiplicateur de DGT (×)"),
      h("div", { class: "rj-grille" }, Object.entries(KINDS).map(([k, lib]) => champ(lib, x.mult[k], "×", (v) => { if (v === undefined) delete x.mult[k]; else x.mult[k] = v; }, "0.05"))),
      h("h4", {}, "Stats ajoutées"),
      h("div", { class: "rj-grille" }, Object.entries(STATS).map(([k, [lib, u]]) => champ(lib, x.stats[k], u ? `+${u}` : "+", (v) => { if (v === undefined) delete x.stats[k]; else x.stats[k] = v; }))),
      h("h4", {}, "Règles « quand … alors … »"),
      ...x.regles.map((r, i) => ligneRegle(r, () => { x.regles.splice(i, 1); maj(); rendre(); }, maj)),
      h("button", { type: "button", class: "btn", onclick: () => { x.regles.push({ id: "r" + Date.now().toString(36), actif: true, quand: "debutTour", alors: "bonusDgt", valeur: 20, tours: 1 }); maj(); rendre(); } }, "+ Ajouter une règle"),
      aDesReglages(p) ? h("button", { type: "button", class: "btn btn-danger rj-tout", onclick: () => { if (confirm(trad("Effacer tous mes réglages de ce perso ?"))) { delete p.surcharge; maj(); rendre(); } } }, "Tout effacer") : null,
    ].filter(Boolean));
  };
  boite.append(resume, corps);
  rendre();
  return boite;
}

function ligneRegle(r, supprimer, maj) {
  const sel = (opts, val, set) => {
    const e = h("select", {}, Object.entries(opts).map(([k, v]) => h("option", { value: k, selected: k === val }, typeof v === "string" ? v : v.t)));
    e.addEventListener("change", () => { set(e.value); maj(); rendreDuree(); });
    return e;
  };
  const num = (val, set, cls = "rj-nombre") => {
    const i = h("input", { type: "number", step: "any", value: val ?? "", class: cls });
    i.addEventListener("change", () => { set(Number(i.value)); maj(); });
    return i;
  };
  const unite = h("small", {});
  const duree = h("span", { class: "rj-duree" });
  const rendreDuree = () => {
    const a = ALORS[r.alors] || {};
    unite.textContent = trad(a.u || "");
    vider(duree).append(...(a.duree ? ["pendant ", num(r.tours ?? 1, (v) => (r.tours = v), "rj-nombre rj-court"), " tour(s)"] : []));
  };
  rendreDuree();
  const actif = h("input", { type: "checkbox", checked: r.actif !== false, title: "Règle active" });
  actif.addEventListener("change", () => { r.actif = actif.checked; maj(); });
  const note = h("input", { type: "text", value: r.note || "", placeholder: "note (source, à vérifier…)", class: "rj-note" });
  note.addEventListener("change", () => { r.note = note.value; maj(); });
  return h("div", { class: "rj-regle" },
    actif, h("span", {}, "Quand"), sel(QUAND, r.quand, (v) => (r.quand = v)), h("span", {}, ", alors"),
    sel(ALORS, r.alors, (v) => (r.alors = v)), num(r.valeur, (v) => (r.valeur = v)), unite, duree,
    note, h("button", { type: "button", class: "btn-mini", title: "Supprimer", onclick: supprimer }, "✕"));
}
