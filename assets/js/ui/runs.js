/**
 * runs.js — onglet « Runs » : noter les essais réels et les comparer au simulateur.
 *
 * Chaque run réelle du Nœud 2 est un point de contrôle : si les runs tombent
 * régulièrement hors de la plage simulée, le calage du boss est à revoir
 * (voir tools/calibrate.py et PROJET.md).
 */

import { h, vider, remplir, toast, nb, dialogue, uid, aujourdhui } from "../core/dom.js";
import { calculer } from "../domain/calcul.js";
import { BUFFS, selectPerso, selectBuff, champ, nomPerso } from "./commun.js";
import { t as trad } from "../core/langue.js";

const predictions = new Map();

export function rendreRuns(ctx, racine) {
  const { compte } = ctx;
  vider(racine);
  const objectif = compte.data.palier?.objectifTotal || 6600;
  const b1 = compte.meilleurScore(1);
  const b2 = compte.meilleurScore(2);
  const total = (b1 || 0) + (b2 || 0);
  remplir(racine, 
    h("section", { class: "carte bilan" },
      h("div", {}, h("small", {}, "Meilleur Nœud 1"), h("b", {}, nb(b1))),
      h("div", {}, h("small", {}, "Meilleur Nœud 2"), h("b", {}, nb(b2))),
      h("div", { class: total >= objectif ? "bon" : "moyen" }, h("small", {}, `Total (objectif ${nb(objectif)})`), h("b", {}, nb(total))),
      h("div", {}, h("small", {}, "Manque"), h("b", {}, total >= objectif ? "3 étoiles ✓" : nb(objectif - total)))),
    h("p", { class: "aide" }, "Attention : changer la formation d'un nœud en jeu peut effacer le score des deux nœuds. Le meilleur total compte s'il a été fait dans la même tentative."),
    h("div", { class: "ligne entete-liste" },
      h("h2", {}, `Runs (${compte.runs.length})`),
      h("button", { class: "btn btn-primaire", type: "button", onclick: () => editerRun(ctx, null) }, "+ Noter une run")),
    tableRuns(ctx)
  );
}

function tableRuns(ctx) {
  const { compte } = ctx;
  const corps = h("tbody");
  for (const r of compte.runs) {
    const prev = h("td", { class: "prev" });
    const cle = JSON.stringify([r.membres, r.buff]);
    if (r.noeud === 2 && predictions.has(cle)) remplirPrev(prev, predictions.get(cle), r);
    else if (r.noeud === 2 && r.membres && r.membres.length) {
      prev.append(h("button", { class: "btn btn-petit", type: "button", onclick: async (e) => {
        e.currentTarget.disabled = true;
        const p = await calculer("simuler", { membres: r.membres, personnages: compte.personnages, buff: r.buff, ensemble: ctx.boss.calage.ensemble, n: 60 });
        predictions.set(cle, p);
        vider(prev);
        remplirPrev(prev, p, r);
      } }, "Comparer"));
    }
    corps.append(
      h("tr", {},
        h("td", {}, r.date || "—"),
        h("td", {}, `N${r.noeud}`),
        h("td", {}, (r.membres || []).map((id) => nomPerso(compte, id)).join(" · ")),
        h("td", {}, BUFFS[r.buff] || "—"),
        h("td", {}, h("b", {}, nb(r.score))),
        h("td", {}, Number.isFinite(r.av) ? nb(r.av) : "—"),
        prev,
        h("td", {}, r.notes || ""),
        h("td", {}, h("button", { class: "btn-icone", type: "button", title: "Modifier", onclick: () => editerRun(ctx, r.id) }, "✎")))
    );
  }
  return h("div", { class: "table-defile" },
    h("table", { class: "table" },
      h("thead", {}, h("tr", {}, ["Date", "Nœud", "Équipe", "Bonus", "Score", "AV", "Simulateur", "Notes", ""].map((t) => h("th", {}, t)))),
      corps));
}

function remplirPrev(td, p, r) {
  const rang = p.scores.filter((x) => x <= r.score).length / p.n;
  const dans = r.score >= p.scoreP10 && r.score <= p.scoreP90;
  td.append(
    h("span", { class: dans ? "bon" : "moyen" }, `méd. ${nb(p.scoreMed)} [${nb(p.scoreP10)}–${nb(p.scoreP90)}]`),
    h("br"),
    h("small", {}, `ta run bat ${Math.round(rang * 100)} % des runs simulées`)
  );
}

function editerRun(ctx, id) {
  const { compte } = ctx;
  const src = id ? compte.runs.find((x) => x.id === id) : null;
  const r = src ? structuredClone(src) : { id: "", date: aujourdhui(), mode: "as-4.7", noeud: 2, equipe: "", membres: [], buff: "", score: null, av: null, p1: null, notes: "" };
  const date = h("input", { type: "date", value: r.date });
  const noeud = h("select", {}, [1, 2].map((n) => h("option", { value: n, selected: r.noeud === n }, `Nœud ${n}`)));
  const equipe = h("select", {},
    h("option", { value: "" }, "— composer à la main —"),
    compte.equipes.map((e) => h("option", { value: e.id, selected: r.equipe === e.id }, `N${e.noeud} · ${e.nom}`)));
  const membres = [0, 1, 2, 3].map((i) => selectPerso(compte, (r.membres || [])[i] || ""));
  const buff = selectBuff(r.buff);
  const score = h("input", { type: "number", value: r.score ?? "", min: 0, max: 4000 });
  const av = h("input", { type: "number", value: r.av ?? "", placeholder: "4000 − score si le boss est tombé" });
  const p1 = h("input", { type: "number", value: r.p1 ?? "" });
  const notes = h("textarea", { rows: 2 }, r.notes || "");
  equipe.addEventListener("change", () => {
    const e = compte.equipe(equipe.value);
    if (!e) return;
    noeud.value = e.noeud;
    buff.value = e.buff || "";
    membres.forEach((m, i) => (m.value = e.membres[i] || ""));
  });
  score.addEventListener("input", () => {
    const s = parseInt(score.value, 10);
    if (Number(noeud.value) === 2 && s > 2000 && !av.dataset.touche) av.value = 4000 - s;
  });
  av.addEventListener("input", () => (av.dataset.touche = "1"));

  const contenu = h("div", {},
    h("div", { class: "grille-form" }, champ("Date", date), champ("Nœud", noeud), champ("Équipe enregistrée", equipe), champ("Bonus", buff)),
    h("div", { class: "grille-form" }, membres.map((m, i) => champ(`Membre ${i + 1}`, m))),
    h("div", { class: "grille-form" }, champ("Score", score), champ("AV total", av), champ("AV fin phase 1", p1)),
    champ("Notes", notes));

  const enregistrer = () => {
    const s = parseInt(score.value, 10);
    if (!Number.isFinite(s)) {
      toast("Le score est obligatoire.", "erreur");
      return;
    }
    const n = (v) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : null);
    compte.enregistrerRun({
      ...r,
      id: r.id || `r-${uid()}`,
      date: date.value,
      noeud: Number(noeud.value),
      equipe: equipe.value || null,
      membres: membres.map((m) => m.value).filter(Boolean),
      buff: buff.value,
      score: s,
      av: n(av.value),
      p1: n(p1.value),
      notes: notes.value,
    });
    d.close();
    ctx.rafraichir();
  };
  const supprimer = () => {
    if (!confirm(trad("Supprimer cette run ?"))) return;
    compte.supprimerRun(r.id);
    d.close();
    ctx.rafraichir();
  };
  const d = dialogue(id ? "Modifier la run" : "Noter une run", contenu, [
    id ? h("button", { class: "btn btn-danger", type: "button", onclick: supprimer }, "Supprimer") : null,
    h("span", { class: "espace" }),
    h("button", { class: "btn", value: "annuler" }, "Annuler"),
    h("button", { class: "btn btn-primaire", type: "button", onclick: enregistrer }, "Enregistrer"),
  ]);
}

export function oublierPredictions() {
  predictions.clear();
}
