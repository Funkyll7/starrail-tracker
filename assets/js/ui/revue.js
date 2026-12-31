/**
 * revue.js — fiches de revue : ce que fait le jeu, ce que fait le simulateur, capacité par capacité.
 *
 * Trois familles de fiches (data/reference/revue/) :
 *   persos/{idJeu}.json   kit de chaque perso (compétences, traces, eidolons, particularités)
 *   ennemis/{id}.json     bestiaire (capacités des boss et ennemis des modes)
 *   mecaniques.json       règles générales du jeu (AV, énergie, robustesse, formules…)
 * index.json liste les fiches disponibles (tools/index_revue.mjs).
 *
 * Chaque capacité porte une case « ✗ » : la cocher pose une croix rouge = « faux, différent du
 * jeu, à corriger ». Les croix sont enregistrées dans le compte (signalements) et synchronisées.
 */

import { h, vider } from "../core/dom.js";
import { dictionnaire } from "../core/langue.js";
import { avecBeta } from "../domain/beta.js";

const cache = new Map();
function charger(chemin) {
  if (!cache.has(chemin)) cache.set(chemin, fetch(chemin, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then(avecBeta(chemin)));
  return Promise.all([cache.get(chemin), dictionnaire("fiches")]).then(([d]) => d);
}
export const chargerIndexRevue = () => charger("data/reference/revue/index.json").then((x) => x || { persos: [], ennemis: [], mecaniques: false });
export const chargerFichePerso = (id) => charger(`data/reference/revue/persos/${id}.json`);
export const chargerFicheEnnemi = (id) => charger(`data/reference/revue/ennemis/${id}.json`);
export const chargerFicheMode = (id) => charger(`data/reference/revue/modes/${id}.json`);
export const chargerMecaniques = () => charger("data/reference/revue/mecaniques.json");

const STATUTS = {
  exact: ["exact", "Reproduit comme dans le jeu"],
  approche: ["approché", "Reproduit avec une approximation (voir la note)"],
  absent: ["absent", "Pas reproduit par le simulateur"],
  faux: ["écart", "Écart repéré pendant la revue, pas encore corrigé"],
  info: ["info", "Règle ou donnée, pas une capacité à simuler"],
};

/** Nombre de croix posées sous un préfixe (« perso:1005: »). */
export function nbCroix(compte, prefixe) {
  return compte.listeSignalements().filter((s) => s.cle.startsWith(prefixe)).length;
}

/**
 * Chiffres modifiables d'une capacité (c.params : [{ cle, lib, defaut, unite }]) : la valeur du joueur
 * va dans perso.surcharge.params[cle] (lue par P() dans le kit). `edit` = { perso, sauver }.
 */
function blocParams(c, edit) {
  if (!edit || !edit.perso || !Array.isArray(c.params) || !c.params.length) return null;
  const p = edit.perso;
  return h("div", { class: "revue-params" }, h("small", {}, "Chiffres utilisés par le simulateur (modifiables)"),
    ...c.params.map((x) => {
      const val = p.surcharge && p.surcharge.params ? p.surcharge.params[x.cle] : undefined;
      const i = h("input", { type: "number", step: "any", class: "rj-nombre" + (Number.isFinite(val) ? " modifie" : ""), value: Number.isFinite(val) ? val : "", placeholder: String(x.defaut) });
      i.addEventListener("change", () => {
        p.surcharge = p.surcharge || {};
        p.surcharge.params = p.surcharge.params || {};
        if (i.value === "" || Number(i.value) === x.defaut) delete p.surcharge.params[x.cle];
        else p.surcharge.params[x.cle] = Number(i.value);
        i.classList.toggle("modifie", x.cle in p.surcharge.params);
        edit.sauver();
      });
      return h("label", { class: "rj-champ", title: `jeu / défaut : ${x.defaut}${x.unite ? " " + x.unite : ""}` }, h("span", {}, x.lib), i, h("small", {}, x.unite || ""));
    }));
}

/** Une carte de capacité avec sa case ✗. */
function carte(ctx, c, prefixe, edit) {
  const cle = prefixe + c.cle;
  const el = h("article", { class: "revue-carte", id: "rv-" + cle.replace(/[^\w-]/g, "_") });
  const rendre = () => {
    const sig = ctx.compte.signalement(cle);
    const st = STATUTS[c.statut] || STATUTS.info;
    el.classList.toggle("signale", !!sig);
    const note = h("textarea", { class: "revue-note", rows: 2, placeholder: "Ce qui est différent dans le jeu (facultatif)…" }, sig ? sig.note || "" : "");
    note.addEventListener("change", () => ctx.compte.signaler(cle, true, note.value));
    const admin = ctx.estAdmin ? ctx.estAdmin() : false;
    const source = () => h("p", { class: "revue-source" }, "Source : ", /^https?:/.test(c.source) ? h("a", { href: c.source, target: "_blank", rel: "noopener" }, c.source.replace(/^https?:\/\//, "").slice(0, 60)) : c.source);
    vider(el).append(...[
      h("header", { class: "revue-tete" },
        // Croix ✗ (signaler une erreur du simulateur) : réservée au compte admin.
        admin && h("button", {
          type: "button", class: `revue-croix${sig ? " on" : ""}`, "aria-pressed": String(!!sig),
          title: sig ? "Retirer la croix (c'est juste finalement)" : "Marquer comme FAUX : différent du jeu, à corriger",
          onclick: () => { ctx.compte.signaler(cle, !sig, sig ? "" : ""); rendre(); },
        }, sig ? "✗" : ""),
        h("div", { class: "revue-titre" }, c.groupe ? h("small", {}, c.groupe) : null, h("b", {}, c.titre)),
        h("span", { class: `revue-statut st-${c.statut || "info"}`, title: st[1] }, st[0])),
      h("div", { class: "revue-cols" },
        c.jeu ? h("div", {}, h("small", {}, "Dans le jeu"), h("p", {}, c.jeu)) : null,
        c.sim && (admin || c.statut !== "exact") ? h("div", {}, h("small", {}, "Dans le simulateur"), h("p", {}, c.sim)) : null),
      !admin ? h("details", {}, h("summary", {}, "Dans le simulateur"), c.sim && c.statut === "exact" ? h("p", {}, c.sim) : null, blocParams(c, edit), c.source ? source() : null) : null,
      c.note && (admin || c.statut !== "exact") ? h("p", { class: "revue-remarque" }, c.note) : null,
      admin ? blocParams(c, edit) : null,
      c.source && admin ? source() : null,
      sig ? note : null].filter(Boolean)); // append() écrirait « null »
  };
  rendre();
  return el;
}

/** Fiche complète : résumé, filtre, capacités groupées. */
export function blocRevue(ctx, fiche, prefixe, edit = null) {
  if (!fiche) return h("p", { class: "aide" }, "Fiche pas encore écrite.");
  const caps = fiche.capacites || [];
  const zone = h("div", { class: "revue-liste" });
  let filtre = "tout";
  const rendre = () => {
    vider(zone);
    const vues = caps.filter((c) => filtre === "tout" || (filtre === "croix" ? ctx.compte.signalement(prefixe + c.cle) : filtre === "ecarts" ? ["absent", "faux", "approche"].includes(c.statut) : true));
    let groupe = null;
    for (const c of vues) {
      if (c.groupe !== groupe) {
        groupe = c.groupe;
        zone.append(h("h4", { class: "revue-groupe" }, groupe || ""));
      }
      zone.append(carte(ctx, { ...c, groupe: null }, prefixe, edit));
    }
    if (!vues.length) zone.append(h("p", { class: "aide" }, "Rien à montrer avec ce filtre."));
  };
  const compte = (st) => caps.filter((c) => c.statut === st).length;
  const filtres = h("div", { class: "segment revue-filtres", role: "group" },
    [["tout", "Tout"], ["ecarts", "Approché / absent / écart"], ["croix", "Mes croix ✗"]].filter(([k]) => k !== "croix" || (ctx.estAdmin && ctx.estAdmin())).map(([k, t]) => h("button", { type: "button", "aria-selected": String(k === filtre), onclick: (e) => { filtre = k; for (const b of filtres.children) b.setAttribute("aria-selected", String(b === e.currentTarget)); rendre(); } }, t)));
  rendre();
  // Joueur : une phrase. Compteurs, résumé de la revue et filtres : seulement pour le compte admin (ou s'il reste des écarts).
  const admin = ctx.estAdmin && ctx.estAdmin(), ecarts = caps.filter((c) => ["absent", "faux", "approche"].includes(c.statut)).length;
  if (!admin) return h("div", { class: "revue" }, caps.length ? h("p", { class: "revue-bilan" }, ecarts ? `${ecarts} ${ecarts > 1 ? "règles" : "règle"} sur ${caps.length} ${ecarts > 1 ? "diffèrent" : "diffère"} un peu du jeu dans la simulation.` : "Toutes ces règles sont jouées comme dans le jeu.") : null, ecarts && caps.length > 6 ? filtres : null, zone);
  return h("div", { class: "revue" },
    fiche.resume ? h("p", { class: "revue-resume" }, fiche.resume) : null,
    h("p", { class: "revue-compteurs" },
      ...["exact", "approche", "absent", "faux"].map((st) => h("span", { class: `revue-statut st-${st}` }, `${STATUTS[st][0]} ${compte(st)}`)),
      h("span", { class: "aide" }, ` · revue du ${fiche.maj || "?"}`)),
    ctx.estAdmin && ctx.estAdmin() && h("p", { class: "aide" }, "Touche la case à gauche d'une capacité pour y mettre une croix rouge ✗ si le simulateur se trompe par rapport au jeu (tu peux préciser en dessous)."),
    filtres, zone);
}
