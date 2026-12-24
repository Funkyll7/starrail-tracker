/**
 * equipes.js — onglet « Équipes » : composer, simuler, comparer.
 */

import { imgPerso, imgElement, rarete } from "./images.js";
import { h, vider, remplir, toast, nb, pct, dialogue, uid } from "../core/dom.js";
import { calculer } from "../domain/calcul.js";
import { blocScenario, persosPourCalcul, bandeauScenario } from "./scenario.js";
import { BUFFS, BUFFS_AIDE, selectPerso, selectBuff, champ, histogramme, nomPerso, pastilleElement } from "./commun.js";
import { t as trad } from "../core/langue.js";

/** Résultats gardés entre deux rendus (clé : id d'équipe). */
const resultats = new Map();
const etat = { comparaison: null, enCours: false };

export function cibleNoeud2(compte) {
  const p = compte.data.palier || {};
  const n1 = Number.isFinite(p.scoreNoeud1) ? p.scoreNoeud1 : compte.meilleurScore(1);
  return Number.isFinite(n1) ? (p.objectifTotal || 6600) - n1 : null;
}

export function rendreEquipes(ctx, racine) {
  const { compte } = ctx;
  vider(racine);
  const cible = cibleNoeud2(compte);
  const equipes = compte.equipes.slice().sort((a, b) => (a.noeud || 0) - (b.noeud || 0) || trad(a.nom).localeCompare(trad(b.nom)));
  remplir(racine, 
    h("section", { class: "ligne entete-liste" },
      h("h2", {}, "Équipes"),
      h("span", { class: "aide" }, cible ? `Cible Nœud 2 : ${nb(cible)} (objectif ${nb(compte.data.palier.objectifTotal)} − Nœud 1)` : ""),
      h("button", { class: "btn", type: "button", onclick: () => editerEquipe(ctx, null) }, "+ Nouvelle équipe"),
      h("button", { class: "btn", type: "button", onclick: () => comparer(ctx), disabled: etat.enCours }, "Comparer les équipes du Nœud 2")),
    blocScenario(ctx, () => {
      oublierResultats();
      ctx.rafraichir();
    }),
    etat.comparaison ? bandeauScenario(compte) : null,
    etat.comparaison ? blocComparaison(ctx, cible) : null,
    h("div", { class: "liste-equipes" }, equipes.map((e) => carteEquipe(ctx, e, cible)))
  );
}

function carteEquipe(ctx, e, cible) {
  const { compte } = ctx;
  const res = resultats.get(e.id);
  const zone = h("div", { class: "eq-res" });
  if (res) remplir(zone, bandeauScenario(compte), blocResultat(res, cible));
  const simuler = async (btn) => {
    btn.disabled = true;
    zone.textContent = trad("Simulation…");
    try {
      const r = await calculer("simuler", { membres: e.membres, personnages: persosPourCalcul(compte), buff: e.buff, ensemble: ctx.boss.calage.ensemble, n: 80 });
      resultats.set(e.id, r);
      remplir(vider(zone), bandeauScenario(compte), blocResultat(r, cible));
    } catch (err) {
      zone.textContent = trad(err.message);
    }
    btn.disabled = false;
  };
  const membres = e.membres.map((id) => {
    const p = compte.personnages[id];
    return h("span", { class: `membre${p && p.kit ? "" : " non-simule"}`, title: p && p.kit ? "" : "pas modélisé dans le simulateur" },
      h("span", { class: `avatar ${rarete(p && p.rarete)}` }, p ? imgPerso(p, "icon", "avatar-img") : null, p ? (p.element ? h("span", { class: "avatar-el" }, imgElement(p.element) || pastilleElement(p.element)) : null) : null),
      h("span", { class: "membre-nom" }, p ? p.nom : `${id} (absent)`));
  });
  return h(
    "article",
    { class: "carte carte-equipe" },
    h("div", { class: "eq-tete" },
      h("span", { class: "badge" }, `Nœud ${e.noeud || "?"}`),
      h("strong", {}, e.nom),
      e.buff ? h("span", { class: "badge badge-buff", title: BUFFS_AIDE[e.buff] }, BUFFS[e.buff]) : null),
    h("div", { class: "eq-membres" }, membres),
    e.notes ? h("p", { class: "aide" }, e.notes) : null,
    h("div", { class: "ligne" },
      e.noeud === 2 ? h("button", { class: "btn btn-primaire", type: "button", onclick: (ev) => simuler(ev.currentTarget) }, "Simuler") : h("span", { class: "aide" }, "Simulation : Nœud 2 seulement."),
      e.noeud === 2 ? h("button", { class: "btn", type: "button", onclick: () => voirCombat(ctx, e) }, "Un combat tour par tour") : null,
      h("button", { class: "btn", type: "button", onclick: () => ctx.aller("palier", { equipe: e.id }) , disabled: e.noeud !== 2 }, "Palier"),
      h("button", { class: "btn", type: "button", onclick: () => editerEquipe(ctx, e.id) }, "Modifier"),
      h("button", { class: "btn", type: "button", onclick: () => editerEquipe(ctx, e.id, true) }, "Dupliquer")),
    zone
  );
}

export function blocResultat(r, cible) {
  const chance = Number.isFinite(cible) ? r.scores.filter((x) => x >= cible).length / r.n : null;
  return h(
    "div",
    { class: "resultat" },
    r.manquants && r.manquants.length ? h("p", { class: "alerte" }, `Non simulés (ignorés) : ${r.manquants.join(", ")}. Le résultat ne vaut que pour les autres.`) : null,
    h("div", { class: "chiffres" },
      h("div", {}, h("small", {}, "Score médian"), h("b", {}, nb(r.scoreMed))),
      h("div", {}, h("small", {}, "Bonne run (1 sur 10)"), h("b", {}, nb(r.scoreP90))),
      h("div", {}, h("small", {}, "Mauvaise run (1 sur 10)"), h("b", {}, nb(r.scoreP10))),
      h("div", {}, h("small", {}, "Points moyens"), h("b", {}, nb(r.scores.reduce((a, b) => a + b, 0) / r.n))),
      chance !== null ? h("div", { class: chance >= 0.5 ? "bon" : chance > 0.15 ? "moyen" : "mauvais" }, h("small", {}, `Chance ≥ ${nb(cible)}`), h("b", {}, pct(chance))) : null),
    histogramme([{ nom: "", histo: histo(r.scores) }], cible),
    h("p", { class: "aide" }, `${r.n} combats simulés (3 calages du boss × ${r.n / 3}). Boss pas vaincu dans ${pct(r.fail)} des combats (points de PV seulement, 2000 max).`)
  );
}

function histo(scores) {
  const bornes = [];
  for (let x = 2000; x <= 3400; x += 50) bornes.push(x);
  const comptes = bornes.map(() => 0);
  for (const s of scores) comptes[Math.floor((Math.min(3399, Math.max(2000, s)) - 2000) / 50)]++;
  return { bornes, comptes, n: scores.length };
}

async function comparer(ctx) {
  const { compte } = ctx;
  etat.enCours = true;
  etat.comparaison = { lignes: [], fini: false };
  ctx.rafraichir();
  const equipes = compte.equipes.filter((e) => e.noeud === 2);
  for (const e of equipes) {
    try {
      const r = await calculer("simuler", { membres: e.membres, personnages: persosPourCalcul(compte), buff: e.buff, ensemble: ctx.boss.calage.ensemble, n: 80 });
      resultats.set(e.id, r);
      etat.comparaison.lignes.push({ e, r });
    } catch (err) {
      toast(`${e.nom} : ${err.message}`, "erreur");
    }
    ctx.rafraichir();
  }
  etat.comparaison.fini = true;
  etat.enCours = false;
  ctx.rafraichir();
}

function blocComparaison(ctx, cible) {
  const lignes = etat.comparaison.lignes.slice().sort((a, b) => b.r.scoreMed - a.r.scoreMed);
  return h(
    "section",
    { class: "carte" },
    h("h3", {}, etat.comparaison.fini ? "Comparaison (Nœud 2)" : "Comparaison en cours…"),
    h("div", { class: "table-defile" },
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ["Équipe", "Bonus", "Points (médiane)", "Bonne run (1 sur 10)", "Boss pas vaincu", cible ? `≥ ${nb(cible)}` : ""].map((t) => h("th", {}, t)))),
        h("tbody", {}, lignes.map(({ e, r }) =>
          h("tr", {},
            h("td", {}, e.nom, h("br"), h("small", {}, e.membres.map((id) => nomPerso(ctx.compte, id)).join(" · "))),
            h("td", {}, BUFFS[e.buff] || "—"),
            h("td", {}, h("b", {}, nb(r.scoreMed))),
            h("td", {}, nb(r.scoreP90)),
            h("td", {}, pct(r.fail)),
            h("td", {}, cible ? pct(r.scores.filter((x) => x >= cible).length / r.n) : "")))))),
    h("button", { class: "btn", type: "button", onclick: () => { etat.comparaison = null; ctx.rafraichir(); } }, "Fermer")
  );
}

async function voirCombat(ctx, e) {
  const graine = 1 + Math.floor(Math.random() * 1e6);
  const pre = h("pre", { class: "journal" }, "Simulation…");
  dialogue(`${e.nom} — un combat simulé`, h("div", {}, h("p", { class: "aide" }, "Un tirage au hasard parmi les combats possibles (calage central du boss). Relance pour en voir un autre."), pre));
  try {
    const r = await calculer("combat", { membres: e.membres, personnages: persosPourCalcul(ctx.compte), buff: e.buff, ensemble: ctx.boss.calage.ensemble, seed: graine });
    pre.textContent = trad(`${r.log.join("\n")}\n\nRésultat : ${nb(r.score)} points${r.av ? ` (boss vaincu à ${nb(r.av)} AV)` : " (boss pas vaincu)"}`);
  } catch (err) {
    pre.textContent = trad(err.message);
  }
}

function editerEquipe(ctx, id, dupliquer = false) {
  const { compte } = ctx;
  const src = id ? compte.equipe(id) : null;
  const e = src ? structuredClone(src) : { id: "", nom: "", mode: "as-4.7", noeud: 2, membres: ["", "", "", ""], buff: "momentum", notes: "" };
  if (dupliquer) {
    e.id = "";
    e.nom = `${e.nom} (copie)`;
  }
  const nom = h("input", { type: "text", value: e.nom, required: true });
  const noeud = h("select", {}, [1, 2].map((n) => h("option", { value: n, selected: e.noeud === n }, `Nœud ${n}`)));
  const membres = [0, 1, 2, 3].map((i) => selectPerso(compte, e.membres[i] || ""));
  const buff = selectBuff(e.buff);
  const notes = h("textarea", { rows: 2 }, e.notes || "");
  const contenu = h(
    "div",
    {},
    champ("Nom", nom),
    h("div", { class: "grille-form" }, champ("Nœud", noeud), champ("Bonus", buff)),
    h("div", { class: "grille-form" }, membres.map((m, i) => champ(`Membre ${i + 1}`, m))),
    champ("Notes", notes)
  );
  const enregistrer = () => {
    const liste = membres.map((m) => m.value).filter(Boolean);
    if (!nom.value.trim() || !liste.length) {
      toast("Il faut un nom et au moins un membre.", "erreur");
      return;
    }
    if (new Set(liste).size !== liste.length) {
      toast("Un même perso apparaît deux fois.", "erreur");
      return;
    }
    compte.enregistrerEquipe({ ...e, id: e.id || `eq-${uid()}`, nom: nom.value.trim(), noeud: Number(noeud.value), membres: liste, buff: buff.value, notes: notes.value });
    resultats.delete(e.id);
    d.close();
    ctx.rafraichir();
  };
  const supprimer = () => {
    if (!confirm(trad(`Supprimer l'équipe « ${e.nom} » ?`))) return;
    compte.supprimerEquipe(e.id);
    d.close();
    ctx.rafraichir();
  };
  const d = dialogue(e.id ? e.nom : "Nouvelle équipe", contenu, [
    e.id ? h("button", { class: "btn btn-danger", type: "button", onclick: supprimer }, "Supprimer") : null,
    h("span", { class: "espace" }),
    h("button", { class: "btn", value: "annuler" }, "Annuler"),
    h("button", { class: "btn btn-primaire", type: "button", onclick: enregistrer }, "Enregistrer"),
  ]);
}

/** Les stats ont changé : les résultats affichés ne valent plus. */
export function oublierResultats() {
  resultats.clear();
}
