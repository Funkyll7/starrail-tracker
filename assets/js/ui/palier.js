/**
 * palier.js (UI) — onglet « Palier » : je vise tel score, qu'est-ce que je farme ?
 *
 * Score visé sur le Nœud 2 = objectif total − score du Nœud 1. L'optimiseur
 * (domain/sim/palier.js) ajoute des rolls de sous-stats aux persos de l'équipe
 * jusqu'à atteindre ce score avec la confiance choisie, et liste ce qu'il a
 * fallu ajouter : c'est la liste de farm.
 */

import { h, vider, remplir, toast, nb, pct } from "../core/dom.js";
import { calculer } from "../domain/calcul.js";
import { ROLLS, UTILES, rollsActuels } from "../domain/sim/palier.js";
import { NOM_STAT } from "../domain/mihomo.js";
import { BUFFS, champ, histogramme, progression, nomPerso } from "./commun.js";

const etat = { resultat: null, enCours: false, equipe: null };

const CONFIANCES = [
  [0.5, "1 run sur 2 (médiane)"],
  [0.67, "2 runs sur 3"],
  [0.75, "3 runs sur 4"],
  [0.9, "9 runs sur 10"],
];

const PRECISIONS = [
  [30, "rapide"],
  [50, "normale"],
  [80, "précise (plus long)"],
];

export function choisirEquipe(id) {
  etat.equipe = id;
  etat.resultat = null;
}

export function rendrePalier(ctx, racine) {
  const { compte } = ctx;
  vider(racine);
  const pal = compte.data.palier || {};
  const n1Run = compte.meilleurScore(1);
  const eqs = compte.equipes.filter((e) => e.noeud === 2);
  const eqId = etat.equipe || pal.equipe || (eqs[0] && eqs[0].id);

  const objectif = h("input", { type: "number", value: pal.objectifTotal || 6600, step: 1 });
  const n1 = h("input", { type: "number", value: Number.isFinite(pal.scoreNoeud1) ? pal.scoreNoeud1 : n1Run ?? "", step: 1 });
  const cible = h("output", { class: "gros" });
  const equipe = h("select", {}, eqs.map((e) => h("option", { value: e.id, selected: e.id === eqId }, `${e.nom} — ${BUFFS[e.buff] || "sans bonus"}`)));
  const confiance = h("select", {}, CONFIANCES.map(([v, t]) => h("option", { value: v, selected: Math.abs((pal.confiance || 0.5) - v) < 0.01 }, t)));
  const precision = h("select", {}, PRECISIONS.map(([v, t]) => h("option", { value: v, selected: v === 50 }, t)));
  const majCible = () => {
    const c = (parseInt(objectif.value, 10) || 0) - (parseInt(n1.value, 10) || 0);
    cible.textContent = Number.isFinite(c) ? nb(c) : "—";
    return c;
  };
  objectif.addEventListener("input", majCible);
  n1.addEventListener("input", majCible);
  majCible();

  const prog = progression();
  prog.el.hidden = !etat.enCours;
  const lancer = async (btn) => {
    const e = compte.equipe(equipe.value);
    if (!e) {
      toast("Crée d'abord une équipe du Nœud 2.", "erreur");
      return;
    }
    const c = majCible();
    compte.enregistrerPalier({
      objectifTotal: parseInt(objectif.value, 10) || 6600,
      scoreNoeud1: parseInt(n1.value, 10) || null,
      confiance: parseFloat(confiance.value),
      equipe: e.id,
    });
    etat.equipe = e.id;
    etat.enCours = true;
    btn.disabled = true;
    prog.el.hidden = false;
    prog.maj(0, "Simulation de départ…");
    try {
      const r = await calculer(
        "optimiser",
        {
          membres: e.membres,
          personnages: compte.personnages,
          buff: e.buff,
          ensemble: ctx.boss.calage.ensemble,
          cible: c,
          confiance: parseFloat(confiance.value),
          n: parseInt(precision.value, 10),
        },
        (p) => prog.maj(p.fait / p.total, `Étape ${p.etape} · score au seuil ${nb(p.obj)} / ${nb(c)}`)
      );
      etat.resultat = { ...r, equipe: e };
    } catch (err) {
      toast(err.message, "erreur");
    }
    etat.enCours = false;
    btn.disabled = false;
    ctx.rafraichir();
  };

  remplir(racine, 
    h("section", { class: "carte" },
      h("h2", {}, "Palier : quel score, quelles stats ?"),
      h("p", { class: "aide" },
        "Fixe l'objectif total des deux nœuds et ton score du Nœud 1 : le site en déduit le score à faire au Nœud 2, simule ton équipe, puis cherche les rolls de sous-stats qui manquent. Ces rolls, c'est ta liste de farm."),
      h("div", { class: "grille-form" },
        champ("Objectif total (3★ = 6600)", objectif),
        champ("Score Nœud 1", n1, n1Run ? `meilleure run notée : ${nb(n1Run)}` : "aucune run du Nœud 1 notée"),
        champ("À faire au Nœud 2", cible),
        champ("Équipe du Nœud 2", equipe, null, true),
        champ("Il faut l'atteindre…", confiance),
        champ("Précision", precision)),
      h("div", { class: "ligne" },
        h("button", { class: "btn btn-primaire", type: "button", disabled: etat.enCours, onclick: (ev) => lancer(ev.currentTarget) }, "Calculer les stats à farmer")),
      prog.el),
    etat.resultat ? blocResultat(ctx, etat.resultat) : null,
    h("section", { class: "carte limites" },
      h("h3", {}, "Ce que le calcul sait et ne sait pas"),
      h("ul", {},
        h("li", {}, "Un roll = la valeur MOYENNE d'un roll de sous-stat 5★ (PV % 3,9 · ATQ % 3,9 · VIT 2,3 · CRIT 2,9 % · DGT CRIT 5,8 %). Une pièce +15 a 8 à 9 rolls au total, répartis sur ses 4 sous-stats."),
        h("li", {}, "Seules les sous-stats qui comptent dans le modèle de chaque perso sont essayées (ex. Castorice : PV %, CRIT, DGT CRIT, VIT ; Luocha : ATQ %, VIT)."),
        h("li", {}, "Les PV %/ATQ % se convertissent avec les stats de BASE du perso : exactes après un import UID, estimées sinon (signalé)."),
        h("li", {}, "Le boss est calé sur tes runs réelles ; la simulation donne une tendance fiable à ±50–100 AV près, pas une promesse au tour près."))
    )
  );
}

function blocResultat(ctx, r) {
  const { compte } = ctx;
  const deja = r.etapes.length === 0 && r.atteint;
  const titre = deja
    ? `Déjà atteignable : ${pct(r.chanceAvant)} des runs simulées font ≥ ${nb(r.cible)}.`
    : r.atteint
      ? `Atteignable avec ${r.besoins.reduce((t, b) => t + b.total, 0)} rolls de plus : ${pct(r.chanceAvant)} → ${pct(r.chanceApres)} de chances par run.`
      : `Pas atteint même avec ${r.besoins.reduce((t, b) => t + b.total, 0)} rolls de plus (${pct(r.chanceApres)} de chances par run). Les stats seules ne suffiront pas : essaie une autre équipe ou un autre bonus.`;
  return h(
    "section",
    { class: `carte resultat-palier ${r.atteint ? "ok" : "ko"}` },
    h("h2", {}, titre),
    h("p", { class: "aide" }, `${r.equipe.nom} · ${BUFFS[r.equipe.buff] || "sans bonus"} · score médian ${nb(r.avant.scoreMed)} → ${nb(r.apres.scoreMed)}`),
    r.manquants && r.manquants.length ? h("p", { class: "alerte" }, `Non simulés : ${r.manquants.join(", ")}.`) : null,
    histogramme(
      deja ? [{ nom: "actuel", histo: r.avant.histo }] : [{ nom: "actuel", histo: r.avant.histo }, { nom: "avec les rolls", histo: r.apres.histo }],
      r.cible
    ),
    r.besoins.length ? h("h3", {}, "À farmer") : null,
    h("div", { class: "besoins" }, r.besoins.map((b) => carteBesoin(compte, b))),
    r.etapes.length ? h("details", {},
      h("summary", {}, "Ordre trouvé (le plus rentable d'abord)"),
      h("ol", {}, r.etapes.map((e) => h("li", {}, `${nomPerso(compte, e.id)} : +${e.rolls} ${ROLLS[e.stat].nom} → score au seuil ${nb(e.score)}`)))) : null
  );
}

function carteBesoin(compte, b) {
  const p = compte.personnages[b.id];
  const actuels = p ? rollsActuels(p) : {};
  const aDesReliques = p && p.reliques && p.reliques.length;
  const utiles = p && UTILES[p.kit] ? UTILES[p.kit] : [];
  const totalUtiles = utiles.reduce((t, k) => t + (actuels[k] || 0), 0);
  const sets = p && p.sets && p.sets.length ? p.sets.map((s) => `${s.nom} ${s.n}p`).join(" + ") : null;
  return h(
    "article",
    { class: "carte besoin" },
    h("h4", {}, b.nom, h("span", { class: "badge" }, `+${b.total} rolls`)),
    h("ul", {},
      b.lignes.map((l) =>
        h("li", {},
          h("b", {}, `${l.nom} : `),
          `${fmt(l.actuel, l.champ)} → ${fmt(l.vise, l.champ)}`,
          h("small", {}, ` (+${l.rolls} rolls ≈ +${nb(l.gainAffiche, 1)}${l.unite ? " %" : ""})`),
          l.baseEstimee ? h("small", { class: "alerte-txt" }, " base estimée — importe ce perso par UID pour un chiffre exact") : null,
          l.alerte ? h("div", { class: "alerte" }, l.alerte) : null))),
    sets ? h("p", { class: "aide" }, `Garde/farme : ${sets}. Vise des pièces avec ces sous-stats déjà présentes.`) : null,
    aDesReliques
      ? h("p", { class: "aide" }, `Aujourd'hui : ${totalUtiles} rolls utiles (${utiles.map((k) => `${NOM_STAT[k] || ROLLS[k].nom} ${actuels[k] || 0}`).join(", ")}) sur ~50 possibles en sous-stats. Visé : ${totalUtiles + b.total}.`)
      : h("p", { class: "aide" }, "Reliques pas encore importées : mets ce perso en vitrine et importe-le pour voir ses rolls actuels.")
  );
}

function fmt(v, cle) {
  if (["hp", "atk", "def"].includes(cle)) return nb(v);
  if (cle === "spd") return nb(v, 1);
  return `${nb(v, 1)} %`;
}
