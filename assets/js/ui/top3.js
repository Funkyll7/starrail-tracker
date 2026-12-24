/**
 * top3.js — onglet « Top 3 » : les trois meilleures possibilités du compte.
 *
 * Toutes les équipes de 4 formables avec les persos simulés, sous les trois
 * bonus, puis le meilleur équipement (cônes possédés + sets). Seul critère :
 * les points. Calcul réparti sur plusieurs workers (domain/calcul.js › chercherTop3).
 */

import { trouverCone } from "../domain/sim/catalogue-cones.js";
import { imgPerso, imgElement, rarete } from "./images.js";
import { h, vider, remplir, toast, nb, pct, uid } from "../core/dom.js";
import { chercherTop3 } from "../domain/calcul.js";
import { vivier, BUFFS as LISTE_BUFFS, combinaisons, departs, SEUIL_COMPLET } from "../domain/sim/recherche.js";
import { niveauSim, aDesStats, raisonNonSimule } from "../domain/sim/profils.js";
import { BUFFS, BUFFS_AIDE, champ, histogramme, progression, pastilleElement, nomPerso } from "./commun.js";
import { blocOptions } from "./palier.js";
import { blocScenario, persosPourCalcul, bandeauScenario } from "./scenario.js";
import { cibleNoeud2 } from "./equipes.js";
import { t as trad, LOCALE } from "../core/langue.js";

const etat = { resultat: null, enCours: false, exclus: [] };

export function rendreTop3(ctx, racine) {
  const { compte } = ctx;
  vider(racine);
  const persos = compte.personnages;
  const simulables = vivier(persos);
  const sansModele = compte.listePersos().filter((p) => !niveauSim(p));
  const sansStats = compte.listePersos().filter((p) => niveauSim(p) && !aDesStats(p));
  const generiques = simulables.filter((id) => niveauSim(persos[id]) === "auto");
  const cibleDefaut = cibleNoeud2(compte) || 2929;
  const cible = h("input", { type: "number", value: etat.cible || cibleDefaut, step: 1 });
  const texteEssais = () => {
    const ids = simulables.filter((id) => !etat.exclus.includes(id));
    return ids.length > SEUIL_COMPLET
      ? `${ids.length} persos : recherche locale depuis ${departs(persos, ids, compte.equipes).length} équipes de départ (≈ 1 à 2 min)`
      : `${nb(combinaisons(ids).length * LISTE_BUFFS.length)} équipes × bonus à tester`;
  };
  const compteur = h("span", { class: "aide" }, texteEssais());
  const exclusions = h("div", { class: "exclusions" },
    simulables.map((id) =>
      h("label", { class: "case" },
        h("input", { type: "checkbox", checked: etat.exclus.includes(id), onchange: (e) => {
          etat.exclus = e.target.checked ? [...etat.exclus, id] : etat.exclus.filter((x) => x !== id);
          compteur.textContent = trad(texteEssais());
        } }),
        " ", pastilleElement(persos[id].element), ` ${persos[id].nom}${niveauSim(persos[id]) === "auto" ? " *" : ""}`)));

  const prog = progression();
  prog.el.hidden = !etat.enCours;
  const lancer = async (btn) => {
    etat.cible = parseInt(cible.value, 10) || cibleDefaut;
    etat.enCours = true;
    btn.disabled = true;
    prog.el.hidden = false;
    prog.maj(0, "Préparation…");
    const t0 = Date.now();
    try {
      const r = await chercherTop3(
        { personnages: persosPourCalcul(compte), inventaire: compte.inventaireCones(trouverCone), ensemble: ctx.boss.calage.ensemble, cible: etat.cible, exclus: etat.exclus, equipes: compte.equipes },
        (p) => {
          const f = p.etape === "crible" || p.etape === "recherche" ? 0.7 * (p.fait / (p.total || 1)) : p.etape === "bonus" ? 0.7 : p.etape === "affinage" ? 0.7 + 0.05 * (p.fait / p.total) : 0.75 + 0.25 * Math.min(1, (p.fait || 0) / (p.total || 1));
          prog.maj(f, `${p.etape} · ${nb(p.fait)}/${nb(p.total)} · ${Math.round((Date.now() - t0) / 1000)} s`);
        }
      );
      etat.resultat = { ...r, duree: (Date.now() - t0) / 1000, cible: etat.cible };
    } catch (err) {
      toast(err.message || String(err), "erreur", 8000);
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
      h("h2", {}, "Les 3 meilleures possibilités de mon compte"),
      h("p", { class: "aide" },
        "Teste TOUTES les équipes de 4 formables avec tes persos simulés, sous les trois bonus, puis donne aux meilleures le meilleur équipement possible (tes cônes cochés + assortiments de reliques). Un seul critère : le plus de points. Environ une minute."),
      h("div", { class: "grille-form" }, champ("Score visé au Nœud 2", cible, "objectif total − score du Nœud 1")),
      h("details", {}, h("summary", {}, "Exclure des persos (ex. s'ils servent au Nœud 1)"), exclusions),
      h("p", { class: "aide" }, `${simulables.length} persos testés. `,
        generiques.length ? `* = kit générique lu dans les textes officiels du jeu (DGT, soins, boucliers, coût en PV ; ni buffs, ni ATQ de suivi, ni transformations) : ${generiques.map((id) => persos[id].nom).join(", ")}. ` : "",
        sansStats.length ? `Pas testés faute de stats relevées (importe-les par UID) : ${sansStats.map((p) => p.nom).join(", ")}. ` : "",
        sansModele.length ? `Non simulés : ${sansModele.map((p) => (raisonNonSimule(p) ? `${p.nom} (${raisonNonSimule(p)})` : p.nom)).join(", ")}.` : ""),
      h("div", { class: "ligne" },
        h("button", { class: "btn btn-primaire", type: "button", disabled: etat.enCours, onclick: (ev) => lancer(ev.currentTarget) }, "Chercher les 3 meilleures"),
        compteur),
      prog.el),
    etat.resultat ? blocResultats(ctx, etat.resultat) : null
  );
}

function blocResultats(ctx, r) {
  const { compte } = ctx;
  return h("div", { class: "top3" },
    h("p", { class: "aide" }, `${r.mode === "locale" ? "Recherche locale" : "Liste complète"} : ${nb(r.teste)} équipes × bonus retenues en ${nb(r.duree)} s. Classement sur les points, avec le meilleur équipement trouvé. « Médiane » = une run sur deux fait au moins ça ; « bonne run » = une sur dix.`),
    r.meilleures.map((m, i) => carte(ctx, m, i + 1, r.cible)),
    h("details", { class: "carte" },
      h("summary", {}, h("b", {}, "Les 15 meilleures équipes avant équipement")),
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ["Équipe", "Bonus", "Points (médiane)", "Bonne run (1 sur 10)", "Moyenne"].map((t) => h("th", {}, t)))),
        h("tbody", {}, r.affines.map((e) =>
          h("tr", {}, h("td", {}, e.membres.map((id) => nomPerso(compte, id)).join(" · ")), h("td", {}, BUFFS[e.buff]), h("td", {}, h("b", {}, nb(e.pts))), h("td", {}, nb(e.ptsHaut)), h("td", {}, nb(e.moy))))))));
}

function carte(ctx, m, rang, cible) {
  const { compte } = ctx;
  const enregistrer = () => {
    const notes = [
      `Top ${rang} du ${new Date().toLocaleDateString(LOCALE)} : ${nb(m.optimisee.med)} points simulés (médiane) avec l'équipement proposé, ${nb(m.telle.med)} telle quelle.`,
      ...m.changements.map((c) => `${nomPerso(compte, c.perso)} : ${c.quoi}`),
    ].join(" ");
    compte.enregistrerEquipe({ id: `eq-${uid()}`, nom: `Top ${rang} — ${m.membres.map((id) => nomPerso(compte, id)).join(" / ")}`, mode: "as-4.7", noeud: 2, membres: m.membres, buff: m.buff, notes });
    toast("Équipe enregistrée dans l'onglet Équipes.", "ok");
  };
  return h("article", { class: `carte top top-${rang}` },
    h("div", { class: "eq-tete" },
      h("span", { class: "rang" }, `#${rang}`),
      h("div", { class: "eq-membres" }, m.membres.map((id) => h("span", { class: "membre", title: niveauSim(compte.personnages[id]) === "auto" ? "kit générique" : "" },
        h("span", { class: `avatar ${rarete(compte.personnages[id].rarete)}` }, imgPerso(compte.personnages[id], "icon", "avatar-img"), (compte.personnages[id].element ? h("span", { class: "avatar-el" }, imgElement(compte.personnages[id].element) || pastilleElement(compte.personnages[id].element)) : null)),
        h("span", { class: "membre-nom" }, `${nomPerso(compte, id)}${niveauSim(compte.personnages[id]) === "auto" ? " *" : ""}`)))),
      h("span", { class: "badge badge-buff", title: BUFFS_AIDE[m.buff] }, BUFFS[m.buff])),
    h("div", { class: "chiffres" },
      h("div", {}, h("small", {}, "Points telle quelle"), h("b", {}, nb(m.telle.med)), h("small", {}, `bonne run : ${nb(m.telle.resume.scoreP90)}`)),
      h("div", {}, h("small", {}, "Points avec l'équipement proposé"), h("b", {}, nb(m.optimisee.med)),
        m.resumeFinal ? h("small", {}, `bonne run : ${nb(m.resumeFinal.scoreP90)}`) : null),
      h("div", { class: m.telle.chance >= 0.5 ? "bon" : "moyen" }, h("small", {}, `≥ ${nb(cible)} tel quel`), h("b", {}, pct(m.telle.chance))),
      h("div", { class: m.optimisee.chance >= 0.5 ? "bon" : "moyen" }, h("small", {}, `≥ ${nb(cible)} équipé`), h("b", {}, pct(m.optimisee.chance)))),
    m.resumeFinal ? histogramme([{ nom: "tel quel", histo: m.telle.resume.histo }, { nom: "équipement proposé", histo: m.resumeFinal.histo }], cible) : null,
    m.changements.length
      ? h("ol", { class: "plan" }, m.changements.map((c) =>
          h("li", {}, h("span", { class: `badge ${c.type === "cone" ? "badge-uid" : "badge-buff"}` }, c.type === "cone" ? "cône (gratuit)" : "sets (farm)"),
            ` ${nomPerso(compte, c.perso)} : ${c.quoi} `, h("small", {}, `(au lieu de ${c.avant})`), " ", h("b", {}, `+${nb(c.gain)} pts`))))
      : h("p", { class: "aide" }, "Aucun changement d'équipement ne fait mieux : joue-la telle quelle."),
    h("details", {}, h("summary", {}, "Toutes les options testées pour cette équipe"),
      h("div", { class: "options-persos" }, Object.entries(m.alternatives).map(([id, a]) => blocOptions(compte, id, a)))),
    h("div", { class: "ligne" }, h("button", { class: "btn", type: "button", onclick: enregistrer }, "Enregistrer cette équipe")));
}
