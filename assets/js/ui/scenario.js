/**
 * scenario.js — « Et si… » sur les eidolons, commun aux onglets Équipes, Palier et Top 3.
 *
 * Par défaut chaque perso est simulé avec l'eidolon enregistrée sur le compte. Le
 * scénario permet de tout simuler à E0 (sans eidolon), à un même rang pour tous, ou
 * perso par perso (« et si j'avais Robin E2 ? »). Il ne modifie jamais le compte :
 * seule la copie envoyée aux calculs change. Rangé dans le navigateur (localStorage).
 */

import { h } from "../core/dom.js";
import { niveauSim, kitPour, kitAutoDe } from "../domain/sim/profils.js";
import { couvertureEidolons, ID_KIT } from "../domain/sim/eidolons.js";

const CLE = "srt.scenario-eidolons";
const VIDE = () => ({ mode: "compte", tous: 0, parPerso: {} });

export function lireScenario() {
  try {
    const s = JSON.parse(localStorage.getItem(CLE) || "null");
    return s && typeof s === "object" ? { ...VIDE(), ...s } : VIDE();
  } catch {
    return VIDE();
  }
}

function ecrire(s) {
  try {
    localStorage.setItem(CLE, JSON.stringify(s));
  } catch {
    /* stockage indisponible : le scénario reste pour cette page */
  }
}

/** Eidolon simulée pour un perso (null = celle du compte). */
export function eidolonSimulee(s, id) {
  if (s.mode === "tous") return s.tous;
  if (s.mode === "perso" && Number.isFinite(s.parPerso[id])) return s.parPerso[id];
  return null;
}

/** Copie des persos du compte avec les eidolons du scénario (le compte n'est pas touché). */
export function persosPourCalcul(compte) {
  const s = lireScenario();
  if (s.mode === "compte") return compte.personnages;
  const out = {};
  for (const [id, p] of Object.entries(compte.personnages)) {
    const e = eidolonSimulee(s, id);
    out[id] = e === null ? p : { ...p, eidolon: e };
  }
  return out;
}

/** Résumé court du scénario actif, ou null s'il s'agit des eidolons du compte. */
export function libelleScenario(compte) {
  const s = lireScenario();
  if (s.mode === "compte") return null;
  if (s.mode === "tous") return s.tous === 0 ? "tous les persos à E0 (sans eidolon)" : `tous les persos à E${s.tous}`;
  const liste = Object.entries(s.parPerso)
    .filter(([id, e]) => Number.isFinite(e) && compte.personnages[id])
    .map(([id, e]) => `${compte.personnages[id].nom} E${e}`);
  return liste.length ? liste.join(", ") : null;
}

/** Couverture de chaque eidolon d'un perso par la simulation (✓ exact, ≈ approché, – non modélisé). */
export function couvertureDe(p) {
  const kit = p.kit || kitPour(p);
  const id = ID_KIT[kit] || (kitAutoDe(p) || {}).id || "";
  return couvertureEidolons(id, Boolean(ID_KIT[kit]));
}

const COUV = { exact: "✓", approché: "≈", "non modélisé": "–" };

/**
 * Carte « Eidolons simulées ». `surChange` est appelé après chaque modification
 * (pour oublier les résultats calculés avec l'ancien scénario et redessiner).
 */
export function blocScenario(ctx, surChange) {
  const { compte } = ctx;
  const s = lireScenario();
  const persos = compte.listePersos().filter((p) => niveauSim(p)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const maj = (f) => {
    const n = lireScenario();
    f(n);
    ecrire(n);
    surChange();
  };
  const mode = h("select", { onchange: (e) => maj((n) => (n.mode = e.target.value)) },
    [["compte", "celles du compte"], ["tous", "même rang pour tous"], ["perso", "perso par perso"]].map(([v, t]) =>
      h("option", { value: v, selected: s.mode === v }, t)));
  const rangTous = h("select", { onchange: (e) => maj((n) => (n.tous = parseInt(e.target.value, 10))) },
    [0, 1, 2, 3, 4, 5, 6].map((r) => h("option", { value: r, selected: s.tous === r }, r === 0 ? "E0 (sans eidolon)" : `E${r}`)));
  const grille = s.mode === "perso"
    ? h("div", { class: "grille-eidolons" }, persos.map((p) => {
        const id = p.id;
        const actuel = Number.isFinite(s.parPerso[id]) ? s.parPerso[id] : "";
        const couv = couvertureDe(p);
        return h("label", { class: "case-eidolon", title: [1, 2, 3, 4, 5, 6].map((r) => `E${r} ${COUV[couv[r]]} ${couv[r]}`).join("\n") },
          h("span", {}, p.nom),
          h("select", { onchange: (e) => maj((n) => {
            const v = e.target.value;
            if (v === "") delete n.parPerso[id];
            else n.parPerso[id] = parseInt(v, 10);
          }) },
            h("option", { value: "", selected: actuel === "" }, `compte (E${p.eidolon ?? 0})`),
            [0, 1, 2, 3, 4, 5, 6].map((r) => h("option", { value: r, selected: actuel === r }, `E${r}`))));
      }))
    : null;
  const lib = libelleScenario(compte);
  return h("details", { class: "carte scenario", open: s.mode !== "compte" },
    h("summary", {}, h("b", {}, "Eidolons simulées : "), lib ? h("span", { class: "badge badge-fragile" }, `scénario « ${lib} »`) : "celles du compte"),
    h("p", { class: "aide" },
      "Chaque eidolon change la simulation : les E3 / E5 relèvent les niveaux de compétence (valeurs exactes du jeu), ",
      "les E1, E2, E4, E6 sont écrites à la main pour les kits détaillés (✓) et lues dans les textes pour les kits génériques (≈, conditions supposées remplies). ",
      "Le scénario ne modifie pas le compte ; les runs réelles sont toujours comparées aux eidolons du compte."),
    h("div", { class: "ligne" }, h("label", {}, "Eidolons : ", mode), s.mode === "tous" ? h("label", {}, " Rang : ", rangTous) : null),
    grille);
}

/** Bandeau rappelant le scénario actif au-dessus d'un résultat. */
export function bandeauScenario(compte) {
  const lib = libelleScenario(compte);
  return lib ? h("p", { class: "alerte" }, `Calculé avec le scénario d'eidolons « ${lib} » (pas celles du compte).`) : null;
}
