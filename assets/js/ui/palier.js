/**
 * palier.js (UI) — onglet « Palier » : je vise tel score, que dois-je changer ?
 *
 * Score visé sur le Nœud 2 = objectif total − score du Nœud 1. Le calculateur
 * (domain/sim/optimiseur.js) essaie, dans l'ordre du moins cher au plus cher :
 * les cônes que tu possèdes, les assortiments de reliques, puis les rolls de
 * sous-stats, et sort le plan le plus efficace.
 */

import { trouverCone } from "../domain/sim/catalogue-cones.js";
import { h, vider, remplir, toast, nb, pct } from "../core/dom.js";
import { calculer } from "../domain/calcul.js";
import { ROLLS, UTILES, rollsActuels } from "../domain/sim/palier.js";
import { coneDe } from "../domain/sim/profils.js";
import { VOIE_KIT } from "../domain/sim/catalogue-cones.js";
import { NOM_STAT } from "../domain/mihomo.js";
import { BUFFS, champ, histogramme, progression, nomPerso } from "./commun.js";
import { blocScenario, persosPourCalcul, bandeauScenario } from "./scenario.js";
import { t as trad } from "../core/langue.js";

const etat = { resultat: null, enCours: false, equipe: null, options: { cones: true, sets: true, stats: true } };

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
  const opt = (k, texte, aide) =>
    h("label", { class: "case", title: aide },
      h("input", { type: "checkbox", checked: etat.options[k], onchange: (e) => (etat.options[k] = e.target.checked) }), ` ${texte}`);
  const majCible = () => {
    const c = (parseInt(objectif.value, 10) || 0) - (parseInt(n1.value, 10) || 0);
    cible.textContent = trad(Number.isFinite(c) ? nb(c) : "—");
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
        "tout",
        {
          membres: e.membres,
          personnages: persosPourCalcul(compte),
          inventaire: compte.inventaireCones(trouverCone),
          buff: e.buff,
          ensemble: ctx.boss.calage.ensemble,
          cible: c,
          confiance: parseFloat(confiance.value),
          n: parseInt(precision.value, 10),
          options: { ...etat.options },
        },
        (p) => prog.maj(p.sous !== undefined ? 0.7 + 0.3 * p.sous : (0.7 * p.fait) / p.total, `${p.etape}…`)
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
    blocScenario(ctx, () => {
      etat.resultat = null;
      ctx.rafraichir();
    }),
    etat.resultat ? bandeauScenario(compte) : null,
    h("section", { class: "carte" },
      h("h2", {}, "Palier : quel score, que changer ?"),
      h("p", { class: "aide" },
        "Fixe l'objectif total et ton score du Nœud 1 : le site en déduit le score à faire au Nœud 2, puis essaie tout ce que tu peux changer — tes cônes, les assortiments de reliques, les sous-stats — et sort le plan le plus efficace, du plus simple au plus coûteux."),
      h("div", { class: "grille-form" },
        champ("Objectif total (3★ = 6600)", objectif),
        champ("Score Nœud 1", n1, n1Run ? `meilleure run notée : ${nb(n1Run)}` : "aucune run du Nœud 1 notée"),
        champ("À faire au Nœud 2", cible),
        champ("Équipe du Nœud 2", equipe, null, true),
        champ("Il faut l'atteindre…", confiance),
        champ("Précision", precision)),
      h("div", { class: "ligne" },
        h("span", { class: "champ-label" }, "Essayer :"),
        opt("cones", "mes cônes", "Seulement ceux cochés dans Compte → Mes cônes de lumière"),
        opt("sets", "les assortiments de reliques", "4p, 2+2 et planaires, à sous-stats égales"),
        opt("stats", "les sous-stats à farmer", "Les rolls qui manquent encore après les changements")),
      h("div", { class: "ligne" },
        h("button", { class: "btn btn-primaire", type: "button", disabled: etat.enCours, onclick: (ev) => lancer(ev.currentTarget) }, "Tout calculer")),
      prog.el),
    etat.resultat ? blocResultat(ctx, etat.resultat) : null,
    h("section", { class: "carte limites" },
      h("h3", {}, "Ce que le calcul sait et ne sait pas"),
      h("ul", {},
        h("li", {}, "Le boss est calé sur ton équipement ACTUEL ; chaque changement est simulé comme une différence (stats du panneau recalculées, effets de l'ancien équipement retirés, ceux du nouveau ajoutés). Si le cône ou le planaire actuel d'un perso n'est pas renseigné, ses effets ne peuvent pas être retirés : le gain affiché est alors trop optimiste."),
        h("li", {}, "Seul critère de choix : les points (score moyen). Tout est testé, y compris ce qui ralentit un perso. Deux badges informent sans exclure : ⚠ fragile (le gain n'apparaît pas sous les trois calages du boss) et ⏱ timing (le gain vient d'un ultime retardé ou d'un perso ralenti : effet d'ordre des tours)."),
        h("li", {}, "Changer de set suppose des pièces aux sous-stats équivalentes aux tiennes : c'est du farm."),
        h("li", {}, "Un roll = la valeur MOYENNE d'un roll de sous-stat 5★ (PV % 3,9 · ATQ % 3,9 · VIT 2,3 · CRIT 2,9 % · DGT CRIT 5,8 %). Une pièce +15 a 8 à 9 rolls au total, répartis sur ses 4 sous-stats."),
        h("li", {}, "Seules les sous-stats qui comptent dans le modèle de chaque perso sont essayées (ex. Castorice : PV %, CRIT, DGT CRIT, VIT ; Luocha : ATQ %, VIT)."),
        h("li", {}, "Les PV %/ATQ % se convertissent avec les stats de BASE du perso : exactes après un import UID, estimées sinon (signalé)."),
        h("li", {}, "Le boss est calé sur tes runs réelles ; la simulation donne une tendance fiable à ±50–100 points près, pas une promesse au tour près."))
    )
  );
}

function blocResultat(ctx, r) {
  const { compte } = ctx;
  const nbRolls = r.stats ? r.stats.besoins.reduce((t, b) => t + b.total, 0) : 0;
  const titre = r.atteint
    ? `Palier atteignable : ${pct(r.avant.chance)} → ${pct(r.chanceFinale)} de chances par run`
    : `Pas atteint : ${pct(r.avant.chance)} → ${pct(r.chanceFinale)} de chances par run. Il faudra une autre équipe, un autre bonus, ou plus de farm que le plafond testé.`;
  const histoFin = r.stats ? r.stats.apres.histo : r.apresEquipement.resume ? r.apresEquipement.resume.histo : null;
  const etapes = [];
  for (const c of r.changements.filter((x) => x.type === "cone")) {
    etapes.push(h("li", {}, h("span", { class: "badge badge-uid" }, "gratuit"), ` ${nomPerso(compte, c.perso)} : équipe ${c.quoi} (au lieu de ${c.avant}) `, h("b", {}, `+${nb(c.gain)} pts`)));
  }
  for (const c of r.changements.filter((x) => x.type === "sets")) {
    etapes.push(h("li", {}, h("span", { class: "badge badge-buff" }, "farm de sets"), ` ${nomPerso(compte, c.perso)} : ${c.quoi} (au lieu de ${c.avant}) `, h("b", {}, `+${nb(c.gain)} pts`)));
  }
  if (r.stats && r.stats.besoins.length) {
    etapes.push(h("li", {}, h("span", { class: "badge badge-sim" }, "farm de rolls"), ` ${nbRolls} rolls de sous-stats (détail ci-dessous)`));
  }
  return h(
    "section",
    { class: `carte resultat-palier ${r.atteint ? "ok" : "ko"}` },
    h("h2", {}, titre),
    h("div", { class: "chiffres" },
      h("div", {}, h("small", {}, "Aujourd'hui"), h("b", {}, pct(r.avant.chance)), h("small", {}, `moy. ${nb(r.avant.moy)}`)),
      h("div", {}, h("small", {}, "+ cônes"), h("b", {}, pct(r.apresCones.chance)), h("small", {}, `moy. ${nb(r.apresCones.moy)}`)),
      h("div", {}, h("small", {}, "+ sets"), h("b", {}, pct(r.apresSets.chance)), h("small", {}, `moy. ${nb(r.apresSets.moy)}`)),
      r.stats ? h("div", {}, h("small", {}, "+ rolls"), h("b", {}, pct(r.stats.chanceApres)), h("small", {}, `méd. ${nb(r.stats.apres.scoreMed)}`)) : null),
    histoFin ? histogramme([{ nom: "aujourd'hui", histo: r.avant.resume.histo }, { nom: "avec le plan", histo: histoFin }], r.cible) : null,
    h("h3", {}, "Le plan, du plus simple au plus coûteux"),
    etapes.length ? h("ol", { class: "plan" }, etapes) : h("p", {}, "Rien à changer : l'équipement actuel est déjà le meilleur testé."),
    r.stats && r.stats.besoins.length ? h("div", { class: "besoins" }, r.stats.besoins.map((b) => carteBesoin(compte, b))) : null,
    h("h3", {}, "Toutes les options testées"),
    h("div", { class: "options-persos" }, Object.entries(r.alternatives).map(([id, a]) => blocOptions(compte, id, a)))
  );
}

function drapeaux(x) {
  return [
    x.actuel ? h("span", { class: "badge" }, "actuel") : null,
    x.robuste === false ? h("span", { class: "badge badge-fragile", title: "Le gain n'apparaît pas sous les trois calages du boss" }, "⚠ fragile") : null,
    x.timing ? h("span", { class: "badge badge-fragile", title: "Gain dû à un ultime retardé ou à un perso ralenti : effet d'ordre des tours" }, "⏱ timing") : null,
    x.s1 ? h("span", { class: "badge", title: "Seules les valeurs S1 de ce cône sont connues" }, "S1*") : null,
  ];
}

function signe(v) {
  return `${v >= 0 ? "+" : "−"}${nb(Math.abs(v))}`;
}

export function blocOptions(compte, id, a) {
  const p = compte.personnages[id];
  const cone = p ? coneDe(p) : null;
  const avert = [];
  if (p && VOIE_KIT[p.kit] && !cone) avert.push("Cône actuel non renseigné : ses effets ne sont pas retirés, les gains des cônes sont trop optimistes.");
  if (cone && !cone.cat) avert.push(`Cône actuel « ${cone.nom} » hors catalogue : ses effets ne sont pas retirés.`);
  if (a.setsIncomplets) avert.push("Sets actuels incomplets (caverne ou planaire manquant) : renseigne-les dans la fiche du perso.");
  if (a.setsInconnus && a.setsInconnus.length) avert.push(`Sets non reconnus : ${a.setsInconnus.join(", ")}.`);
  return h("details", { class: "carte options" },
    h("summary", {}, h("b", {}, p ? p.nom : id), h("small", {}, ` — ${cone ? `${cone.nom} S${cone.s}` : "cône ?"} · ${a.setsActuels || ""}`)),
    avert.map((t) => h("p", { class: "alerte" }, t)),
    a.cones && a.cones.length
      ? h("div", {}, h("h4", {}, "Cônes possédés"),
          h("table", { class: "table" }, h("tbody", {}, a.cones.map((x) =>
            h("tr", {}, h("td", {}, `${x.nom} S${x.s}`), h("td", { class: x.gain >= 0 ? "bon" : "mauvais" }, `${signe(x.gain)} pts`), h("td", {}, `${nb(x.pts)} pts (méd.)`), h("td", {}, pct(x.chance)), h("td", {}, drapeaux(x)))))))
      : a.cones ? h("p", { class: "aide" }, "Aucun autre cône possédé pour cette voie (coche-les dans Compte → Mes cônes).") : null,
    a.sets ? h("div", {}, h("h4", {}, "Assortiments de reliques (les 8 meilleurs + l'actuel) — tous testés, y compris ceux qui ralentissent"),
      h("table", { class: "table" }, h("tbody", {}, [...a.sets.slice(0, 8), ...a.sets.slice(8).filter((x) => x.actuel)].map((x) =>
        h("tr", { class: x.actuel ? "actuel" : "" }, h("td", {}, x.libelle), h("td", { class: x.gain >= 0 ? "bon" : "mauvais" }, `${signe(x.gain)} pts`), h("td", {}, `${nb(x.pts)} pts (méd.)`), h("td", {}, pct(x.chance)), h("td", {}, drapeaux(x))))))) : null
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
