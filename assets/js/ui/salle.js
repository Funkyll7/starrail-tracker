/**
 * salle.js — Salle de l'oubli (Forgotten Hall), présentée comme dans le jeu :
 *   - à gauche : Mémoire du chaos (saison en cours ou ancienne), Mémoire de Xianzhou, Mémoire de Belobog ;
 *   - en haut (Mémoire du chaos) : menu déroulant des saisons, façon menus du jeu ;
 *   - au centre : les cristaux des étages, numérotés, avec leurs étoiles (celles visées par ta
 *     dernière simulation de l'étage), cliquables ;
 *   - clic sur un cristal : fiche de l'étage comme en jeu (effet, objectifs, configuration des
 *     équipes avec la tête de l'élite / du boss de chaque moitié, Types recommandés, 4 places).
 *     Tu peux y placer tes persos et simuler ces équipes, ou lancer la recherche des meilleures.
 */
import { h, vider, toast } from "../core/dom.js";
import { charger } from "./base.js";
import { imgPerso, imgElement, urlMonstre } from "./images.js";
import { persosPourCalcul, selectStats } from "./scenario.js";
import { blocSimulation } from "./simmode.js";
import { moitiesDe, objectifsDe, simulerMoitie } from "../domain/sim/modes.js";
import { equipePourSim, niveauSim } from "../domain/sim/profils.js";

/** Les deux écrans façon jeu : Salle de l'oubli (cristaux) et Fiction pure (oiseaux de papier). */
const MODES_JEU = {
  chaos: {
    fichier: "chaos.json", lieu: "Salle de l'oubli", forme: "cristal",
    sections: [
      { id: "chaos", nom: "Mémoire du chaos", icone: "✦", saisons: true },
      { id: "xianzhou", nom: "Mémoire de Xianzhou", icone: "❖", saison: 900, lieu: "Xianzhou Luofu" },
      { id: "belobog", nom: "Mémoire de Belobog", icone: "❄", saison: 100, lieu: "Belobog" },
    ],
  },
  fiction: {
    fichier: "fiction.json", lieu: "Fiction pure", forme: "oiseau",
    sections: [
      { id: "fiction", nom: "Fiction pure", icone: "✔", saisons: true, aide: "Les 4 étages de la saison (6 semaines)." },
      { id: "stellaire", nom: "Nœud stellaire", icone: "⏱", saisons: true, noeud99: true, aide: "Nœud supplémentaire de la saison, à remettre en jeu chaque semaine." },
    ],
  },
};
MODES_JEU.ombre = {
  fichier: "ombre.json", lieu: "Fantômes de l'apocalypse", forme: "ombre",
  sections: [{ id: "ombre", nom: "Fantômes de l'apocalypse", saisons: true }],
};
MODES_JEU.arbitrage = {
  fichier: "arbitrage.json", lieu: "Arbitrage d'anomalie", forme: "arbitrage",
  sections: [{ id: "arbitrage", nom: "Arbitrage d'anomalie", saisons: true }],
};
let MODE = "chaos";
let MEMOIRES = MODES_JEU.chaos.sections;
const RANG = { BigBoss: 3, LittleBoss: 2, Elite: 1 };
const ELEM_SITE = (e) => (e === "light" ? "lightning" : e);

const ETATS = {};
let etat = null;

const maintenant = () => new Date().toISOString().replace("T", " ");
const date = (d) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const cleEtage = (saison, etage) => `${saison.id}|${etage.id}`;

async function donnees() {
  const [chaos, ennemis] = await Promise.all([charger(`data/modes/${MODES_JEU[MODE].fichier}`), charger("data/modes/ennemis.json")]);
  return { chaos, ennemis };
}

/** modeId : « chaos » (Salle de l'oubli) ou « fiction » (Fiction pure). */
export async function rendreSalle(ctx, corps, modeId = "chaos") {
  MODE = modeId;
  MEMOIRES = MODES_JEU[MODE].sections;
  etat = ETATS[MODE] ||= { memoire: MEMOIRES[0].id, saison: null, etage: null, menu: false, equipes: {}, res: {}, place: null };
  vider(corps).append(h("p", { class: "aide" }, "Chargement…"));
  let D;
  try {
    D = await donnees();
  } catch (e) {
    vider(corps).append(h("p", { class: "alerte" }, `Impossible de charger les données : ${e.message}`));
    return;
  }
  dessiner(ctx, corps, D);
}

function saisonsChaos(chaos) {
  return chaos.filter((s) => s.dates).sort((a, b) => b.dates.debut.localeCompare(a.dates.debut));
}

function saisonCourante(D) {
  const m = MEMOIRES.find((x) => x.id === etat.memoire);
  if (m.saison) return D.chaos.find((s) => s.id === m.saison);
  if (!m.saisons) return null;
  const liste = saisonsChaos(D.chaos);
  const t = maintenant();
  return liste.find((s) => s.id === etat.saison) || liste.find((s) => s.dates.debut <= t && t < s.dates.fin) || liste[0];
}

function dessiner(ctx, corps, D) {
  if (MODE === "ombre") return dessinerOmbre(ctx, corps, D);
  if (MODE === "arbitrage") return dessinerArbitrage(ctx, corps, D);
  const redessiner = () => dessiner(ctx, corps, D);
  const saison = saisonCourante(D);
  const m = MEMOIRES.find((x) => x.id === etat.memoire);
  if (m.saisons) etat.saison = saison.id;
  const etages = (saison.etages || []).filter((e) => (m.noeud99 ? e.etage === 99 : e.etage !== 99)).sort((a, b) => a.etage - b.etage);

  const nav = h("nav", { class: "salle-nav", "aria-label": "Mémoires" }, MEMOIRES.map((x) =>
    h("button", { type: "button", class: "salle-nav-btn", "aria-current": x.id === etat.memoire ? "page" : "false", title: x.nom,
      onclick: () => { etat.memoire = x.id; etat.etage = null; etat.menu = false; redessiner(); } },
      h("span", { class: "salle-nav-icone", "aria-hidden": "true" }, x.icone),
      h("span", { class: "salle-nav-nom" }, x.nom))));

  const total = etages.reduce((t, e) => t + etoilesEtage(saison, e).filter(Boolean).length, 0);
  const entete = h("div", { class: "salle-entete" },
    h("p", { class: "salle-surtitre" }, MODES_JEU[MODE].lieu === m.nom ? m.nom : `${MODES_JEU[MODE].lieu} · ${m.nom}`),
    h("h2", { class: "salle-titre" }, saison.nom),
    m.lieu ? h("span", { class: "salle-lieu" }, m.lieu) : saison.dates ? h("span", { class: "salle-lieu" }, `${date(saison.dates.debut)} → ${date(saison.dates.fin)}`) : null,
    m.saisons ? menuSaisons(D, saison, redessiner) : null,
    m.aide ? h("p", { class: "aide salle-aide" }, m.aide) : null);

  const chemin = h("div", { class: `salle-chemin chemin-${MODES_JEU[MODE].forme}` }, etages.map((e, i) => cristal(saison, e, i, () => { etat.etage = e.id; redessiner(); })));
  const bas = h("div", { class: "salle-bas" }, h("span", { class: "salle-total" }, "✦ ", String(total), h("small", {}, `/${etages.length * 3}`)),
    h("span", { class: "aide" }, "Étoiles : celles visées par ta dernière simulation de chaque étage."));

  const scene = h("section", { class: `salle salle-${MODE}` }, nav, h("div", { class: "salle-centre" }, entete, chemin, bas));
  vider(corps).append(scene);
  const etage = etages.find((e) => e.id === etat.etage);
  if (etage) corps.append(fiche(ctx, D, saison, etage, redessiner));
}

/** Menu déroulant des saisons, façon jeu (bouton doré, liste qui se déplie). */
function menuSaisons(D, saison, redessiner) {
  const liste = MODE === "arbitrage" ? D.chaos.slice().sort((a, b) => b.id - a.id) : saisonsChaos(D.chaos);
  const t = maintenant();
  return h("div", { class: "menu-jeu" },
    h("button", { type: "button", class: "menu-jeu-btn", "aria-expanded": String(etat.menu), onclick: () => { etat.menu = !etat.menu; redessiner(); } },
      h("span", {}, saison.nom), h("small", {}, saison.dates ? ` ${date(saison.dates.debut)}` : ""), h("span", { class: "menu-jeu-fleche", "aria-hidden": "true" }, etat.menu ? "▴" : "▾")),
    etat.menu ? h("ul", { class: "menu-jeu-liste", role: "listbox" }, liste.map((s) =>
      h("li", {}, h("button", { type: "button", role: "option", "aria-selected": String(s.id === saison.id),
        onclick: () => { etat.saison = s.id; etat.etage = null; etat.menu = false; redessiner(); } },
        h("span", {}, s.nom), h("small", {}, s.dates ? `${date(s.dates.debut)} → ${date(s.dates.fin)}${s.dates.debut <= t && t < s.dates.fin ? " · en cours" : ""}` : `saison ${s.id}`))))) : null);
}

function etoilesEtage(saison, etage) {
  const r = etat.res[cleEtage(saison, etage)];
  return [0, 1, 2].map((i) => !!(r && r.etoiles && r.etoiles[i]));
}

function cristal(saison, etage, i, ouvrir) {
  const et = etoilesEtage(saison, etage);
  const num = etage.etage === 99 ? "★" : String(etage.etage).padStart(2, "0");
  const r = etat.res[cleEtage(saison, etage)];
  const oiseau = MODES_JEU[MODE].forme === "oiseau";
  return h("button", { type: "button", class: `cristal ${oiseau ? "oiseau" : ""} cristal-${i % 3}`, style: `--i:${i}`, onclick: ouvrir, "aria-label": `Étage ${num}, ${et.filter(Boolean).length} étoile(s)` },
    h("span", { class: "cristal-forme", "aria-hidden": "true" }),
    h("span", { class: "cristal-num" }, oiseau ? h("span", { class: "fanion", "aria-hidden": "true" }) : null, num),
    h("span", { class: "cristal-etoiles" }, et.map((x) => h("span", { class: x ? "on" : "off" }, "✦"))),
    oiseau && r ? h("span", { class: "oiseau-score" }, `Score : ${Math.round(r.total).toLocaleString("fr-FR")}`) : null);
}

/** Ennemi mis en avant pour une moitié : le boss, sinon l'élite, sinon le premier. */
function teteMoitie(moitie, ennemis) {
  const liste = (moitie.vagues || []).flat().map((k) => ennemis[k]).filter(Boolean);
  return liste.sort((a, b) => (RANG[b.rang] || 0) - (RANG[a.rang] || 0) || b.pv - a.pv)[0] || null;
}

function portrait(e) {
  const p = h("div", { class: "tete-ennemi" });
  const src = e && urlMonstre(e.icone);
  if (src) p.append(h("img", { src, alt: e.nom, loading: "lazy", referrerpolicy: "no-referrer", onerror: (ev) => ev.currentTarget.remove() }));
  else p.append(h("span", {}, e ? e.nom.slice(0, 1) : "?"));
  return p;
}

/** Fiche d'un étage, comme l'écran du jeu. */
function fiche(ctx, D, saison, etage, redessiner) {
  const fermer = () => { etat.etage = null; etat.place = null; redessiner(); };
  const parties = moitiesDe(MODE, saison, etage, "normal");
  const cle = cleEtage(saison, etage);
  const eq = (etat.equipes[cle] ||= parties.map(() => [null, null, null, null]));
  const compte = ctx.compte;
  const persos = compte ? compte.listePersos().filter((p) => niveauSim(p)) : [];
  const pris = new Set(eq.flat().filter(Boolean));

  const choisir = (id) => {
    if (!etat.place) {
      // Pas de place sélectionnée : première place libre.
      for (let k = 0; k < eq.length && !etat.place; k++) for (let j = 0; j < 4; j++) if (!eq[k][j]) { etat.place = [k, j]; break; }
      if (!etat.place) return toast("Toutes les places sont prises : clique sur une place pour la libérer.");
    }
    for (const r of eq) for (let j = 0; j < 4; j++) if (r[j] === id) r[j] = null; // un perso par place
    const [k, j] = etat.place;
    eq[k][j] = id;
    etat.place = null;
    redessiner();
  };

  const roster = h("div", { class: "fiche-roster" }, h("p", { class: "roster-aide" }, etat.place ? `Équipe ${etat.place[0] + 1}, place ${etat.place[1] + 1} : choisis un perso` : "Touche une place puis un perso (ou un perso directement)"), persos.map((p) => h("button", {
    type: "button", class: `roster-perso rarete-${p.rarete || 4}${pris.has(p.id) ? " pris" : ""}`, title: p.nom, onclick: () => choisir(p.id),
  }, h("span", { class: "roster-nom" }, p.nom), imgPerso(p), h("span", { class: "roster-niv" }, `Niv. ${p.niveau || 80}`))));

  const res = etat.res[cle];
  const lignes = parties.map((p, k) => {
    const tete = teteMoitie(p.moitie, D.ennemis);
    return h("div", { class: "ligne-equipe" },
      h("span", { class: "ligne-num" }, String(k + 1)),
      portrait(tete),
      h("div", { class: "ligne-infos" },
        h("span", { class: "ligne-niv" }, `Niv. ${p.moitie.niveau || etage.niveau || "?"}`),
        h("small", { class: "aide" }, tete ? tete.nom : "")),
      h("div", { class: "ligne-types" }, h("small", {}, "Types recommandés"),
        h("div", {}, (p.moitie.faiblesses || []).map((x) => imgElement(ELEM_SITE(x), "img-icone")))),
      h("div", { class: "ligne-places" }, eq[k].map((id, j) => {
        const pp = id && compte.personnages[id];
        const sel = etat.place && etat.place[0] === k && etat.place[1] === j;
        return h("button", { type: "button", class: `place${sel ? " place-sel" : ""}${pp ? " place-pleine" : ""}`, title: pp ? `${pp.nom} (cliquer pour retirer)` : "Choisir cette place",
          onclick: () => {
            if (pp) eq[k][j] = null; else etat.place = sel ? null : [k, j];
            redessiner();
            // Téléphone : la liste des persos est sous la fiche → on l'amène à l'écran.
            if (etat.place && window.matchMedia("(max-width: 760px)").matches) document.querySelector(".fiche-roster")?.scrollIntoView({ behavior: "smooth", block: "start" });
          } },
          pp ? [h("span", { class: "place-nom" }, pp.nom.slice(0, 3)), imgPerso(pp)] : h("span", { "aria-hidden": "true" }, "+"));
      })),
      res && res.equipes && res.equipes[k] ? h("p", { class: "ligne-res" }, resumeMoitie(res.equipes[k])) : null);
  });

  const complet = eq.every((r) => r.every(Boolean));
  const btnSim = h("button", { type: "button", class: "btn btn-primaire", disabled: !complet || !compte }, "Simuler mes équipes");
  btnSim.onclick = async () => {
    btnSim.disabled = true;
    btnSim.textContent = "Simulation…";
    try {
      etat.res[cle] = await simulerEquipes(ctx, saison, etage, parties, eq);
    } catch (e) {
      toast(`Simulation impossible : ${e.message}`);
    }
    redessiner();
  };

  const objectifs = objectifsDe(MODE, etage);
  const et = etoilesEtage(saison, etage);
  const panneau = h("div", { class: "salle-panneau" },
    h("h3", {}, etage.etage === 99 ? `${saison.nom} — nœud stellaire` : MODE === "ombre" || MODE === "arbitrage" ? `${saison.nom} — ${etage.nom}` : `${saison.nom} — étage ${etage.etage}`),
    ...(etage.particularites || []).map((x) => h("p", { class: "fiche-buff" }, h("b", {}, `${x.nom} : `), x.texte)),
    etage.buff ? h("p", { class: "fiche-buff" }, etage.buff.texte) : saison.buff ? h("p", { class: "fiche-buff" }, saison.buff.texte) : null,
    h("h4", {}, "Objectifs"),
    h("ul", { class: "fiche-objectifs" }, objectifs.map((o, i) => h("li", { class: et[i] ? "atteint" : "" }, h("span", { class: "obj-etoile" }, "✦"), o.texte))),
    h("div", { class: "fiche-config" }, h("h4", {}, "Configuration de l'équipe"),
      h("label", { class: "fiche-stats" }, h("span", {}, "Stats : "), selectStats(() => { etat.res = {}; redessiner(); }))),
    lignes,
    h("div", { class: "fiche-actions" }, btnSim,
      res ? h("span", { class: "fiche-total" }, `Total : ${MODE === "fiction" || MODE === "ombre" ? `${Math.round(res.total).toLocaleString("fr-FR")} points` : `${res.total} cycle(s)`} · ${res.etoiles.filter(Boolean).length} ✦`) : null),
    compte && etage.etage !== 99 ? h("details", { class: "fiche-auto" }, h("summary", {}, "Chercher les meilleures équipes du compte"), blocSimulation(ctx, MODE, saison, etage)) : null);

  return h("div", { class: "fiche-voile", role: "dialog", "aria-modal": "true", "aria-label": `Étage ${etage.etage}`, onclick: (e) => { if (e.target === e.currentTarget) fermer(); } },
    h("div", { class: "fiche-jeu" },
      h("button", { type: "button", class: "fiche-fermer", "aria-label": "Fermer", onclick: fermer }, "✕"),
      roster, panneau));
}

function resumeMoitie(r) {
  if (!r) return "";
  if (MODE === "fiction" || MODE === "ombre") return `${Math.round(r.points.med).toLocaleString("fr-FR")} points (de ${Math.round(r.points.p10).toLocaleString("fr-FR")} à ${Math.round(r.points.p90).toLocaleString("fr-FR")})${r.ko ? ` · ${r.ko} à terre` : ""}`;
  const v = Math.round(r.victoire * 100);
  return `${r.cycles.med} cycle(s) écoulé(s) (de ${r.cycles.p10} à ${r.cycles.p90}) · victoire ${v} %${r.ko ? ` · ${r.ko} à terre` : ""}`;
}

/** Simule les équipes placées par le joueur (12 combats par moitié) et calcule les étoiles. */
async function simulerEquipes(ctx, saison, etage, parties, eq) {
  const [ennemis, capacites, calage, corruption, boss] = await Promise.all(["ennemis", "capacites", "calage", "corruption", "boss"].map((f) => charger(`data/modes/${f}.json`)));
  const DATA = { ennemis, capacites, calage, corruption, boss };
  const persos = persosPourCalcul(ctx.compte);
  const equipes = parties.map((p, k) => {
    const { team } = equipePourSim(eq[k], persos);
    return simulerMoitie(team, MODE, p.niv, p.moitie, DATA, 12, 7 + k * 101);
  });
  const total = MODE === "fiction" || MODE === "ombre" ? equipes.reduce((t, r) => t + r.points.med, 0) : equipes.reduce((t, r) => t + r.cycles.med, 0);
  const gagne = equipes.every((r) => r.victoire >= 0.5);
  const cyclesMax = equipes[0].cyclesMax * equipes.length;
  const etoiles = objectifsDe(MODE, etage).map((o) => {
    if (o.type === "points") return total >= o.valeur;
    if (o.type === "auPlus") return gagne && equipes.every((r) => r.cycles.med <= o.valeur);
    if (o.type === "restants") return equipes.every((r) => r.victoire >= 0.5) && cyclesMax - total >= o.valeur;
    if (o.type === "ko") return equipes.every((r) => r.ko === 0 && r.victoire >= 0.5);
    return false;
  });
  return { equipes, total, etoiles };
}

/* ------------------------- Fantômes de l'apocalypse ------------------------- */

function resteAvant(fin) {
  const ms = new Date(`${fin.replace(" ", "T")}+01:00`) - new Date();
  if (ms <= 0) return "terminée";
  const j = Math.floor(ms / 864e5);
  return `${j} j ${Math.floor((ms % 864e5) / 36e5)} h`;
}

/** Écran façon jeu : les deux boss de part et d'autre, la saison au centre, les cartes des nœuds, les difficultés en bas. */
function dessinerOmbre(ctx, corps, D) {
  const redessiner = () => dessiner(ctx, corps, D);
  const saison = saisonCourante(D);
  etat.saison = saison.id;
  const etages = (saison.etages || []).filter((e) => e.etage !== 99).sort((a, b) => a.etage - b.etage);
  const etage = etages.find((e) => e.id === etat.diff) || etages[etages.length - 1];
  etat.diff = etage.id;
  const parties = moitiesDe("ombre", saison, etage, "normal");
  const boss = parties.map((p) => teteMoitie(p.moitie, D.ennemis));
  const res = etat.res[cleEtage(saison, etage)];
  const compte = ctx.compte;
  const eq = etat.equipes[cleEtage(saison, etage)] || [];
  const grand = (e, cote) => {
    const src = e && urlMonstre(e.icone);
    return h("div", { class: `ombre-boss ombre-boss-${cote}` }, src ? h("img", { src, alt: e.nom, referrerpolicy: "no-referrer", onerror: (ev) => ev.currentTarget.remove() }) : null);
  };
  const carte = (p, k) => {
    const e = boss[k];
    const r = res && res.equipes && res.equipes[k];
    return h("button", { type: "button", class: "ombre-noeud", onclick: () => { etat.etage = etage.id; redessiner(); } },
      portrait(e),
      h("div", { class: "ombre-noeud-centre" },
        h("span", { class: "ombre-noeud-titre" }, `Nœud ${k + 1}`),
        h("span", { class: "ombre-noeud-equipe" }, (eq[k] || []).filter(Boolean).map((id) => compte && compte.personnages[id] ? h("span", { class: "mini-perso", title: compte.personnages[id].nom }, compte.personnages[id].nom.slice(0, 2)) : null))),
      h("span", { class: "ombre-noeud-score" }, r ? String(Math.round(r.points.med)) : "—"),
      h("span", { class: "ombre-noeud-bas" }, r ? (r.victoire >= 0.5 ? "✔ Vaincu" : "Non vaincu") : "Pas encore simulé", h("span", {}, "Configurer ›")));
  };
  const scene = h("section", { class: "salle salle-ombre" },
    grand(boss[0], "g"), grand(boss[1], "d"),
    h("div", { class: "ombre-haut" }, h("span", { class: "salle-surtitre" }, "Fantômes de l'apocalypse"), menuSaisons(D, saison, redessiner)),
    h("div", { class: "ombre-centre" },
      h("span", { class: "ombre-embleme", "aria-hidden": "true" }, "⧗"),
      h("h2", { class: "salle-titre" }, saison.nom),
      saison.dates ? h("span", { class: "ombre-temps" }, `⏱ ${resteAvant(saison.dates.fin)}`) : null),
    h("div", { class: "ombre-noeuds" }, parties.map(carte)),
    h("div", { class: "ombre-diffs" }, etages.map((e) => {
      const r = etat.res[cleEtage(saison, e)];
      const et = etoilesEtage(saison, e);
      return h("button", { type: "button", class: "ombre-diff", "aria-current": e.id === etage.id ? "true" : "false", onclick: () => { etat.diff = e.id; redessiner(); } },
        h("b", {}, String(e.etage).padStart(2, "0")), h("span", { class: "ombre-diff-score" }, r ? String(Math.round(r.total)) : ""),
        h("span", { class: "cristal-etoiles" }, et.map((x) => h("span", { class: x ? "on" : "off" }, "✦"))));
    })));
  vider(corps).append(scene);
  if (etat.etage === etage.id) corps.append(fiche(ctx, D, saison, etage, redessiner));
}

/* ------------------------------ Arbitrage d'anomalie ------------------------------ */

/** Échiquier façon jeu : le boss d'Échec et mat en fond, trois Cavaliers en pièces d'échecs, Échec et mat au centre. */
function dessinerArbitrage(ctx, corps, D) {
  const redessiner = () => dessiner(ctx, corps, D);
  // Saisons de l'Arbitrage sans dates dans les données du jeu : la plus récente (id le plus grand) par défaut.
  const liste = D.chaos.slice().sort((a, b) => b.id - a.id);
  const saison = liste.find((s) => s.id === etat.saison) || liste[0];
  etat.saison = saison.id;
  const niveaux = saison.niveaux || [];
  const roi = niveaux.find((n) => n.boss) || niveaux[niveaux.length - 1];
  const teteRoi = roi && teteMoitie({ vagues: roi.vagues }, D.ennemis);
  const src = teteRoi && urlMonstre(teteRoi.icone);
  const total = niveaux.filter((n) => !n.boss).reduce((s2, n) => s2 + etoilesEtage(saison, n).filter(Boolean).length, 0);
  const piece = (n, i) => {
    const et = etoilesEtage(saison, n);
    return h("button", { type: "button", class: `piece ${n.boss ? "piece-roi" : "piece-cavalier"}`, style: `--i:${i}`, onclick: () => { etat.etage = n.id; redessiner(); } },
      h("span", { class: "piece-forme", "aria-hidden": "true" }, n.boss ? "♚" : "♞"),
      h("span", { class: "piece-etoiles cristal-etoiles" }, et.map((x) => h("span", { class: x ? "on" : "off" }, "✦"))),
      h("span", { class: "piece-nom" }, n.boss ? "" : h("small", {}, String(i + 1)), " ", n.nom));
  };
  const cav = niveaux.filter((n) => !n.boss);
  const scene = h("section", { class: "salle salle-arbitrage" },
    src ? h("div", { class: "arb-fond" }, h("img", { src, alt: teteRoi.nom, referrerpolicy: "no-referrer", onerror: (ev) => ev.currentTarget.remove() })) : null,
    h("div", { class: "arb-entete" },
      h("p", { class: "salle-surtitre" }, "Arbitrage d'anomalie"),
      h("h2", { class: "salle-titre" }, saison.nom),
      saison.dates ? h("span", { class: "ombre-temps" }, `⏱ ${resteAvant(saison.dates.fin)}`) : null,
      menuSaisons(D, saison, redessiner)),
    h("div", { class: "arb-plateau" },
      cav[0] ? piece(cav[0], 0) : null, cav[1] ? piece(cav[1], 1) : null,
      roi ? piece(roi, 3) : null,
      cav[2] ? piece(cav[2], 2) : null),
    h("div", { class: "arb-bas" }, h("span", { class: "salle-total" }, "✦ ", String(total), h("small", {}, `/${cav.length * 3}`)),
      roi ? h("span", { class: "salle-total arb-roi" }, "✧ ", String(etoilesEtage(saison, roi).filter(Boolean).length), h("small", {}, "/3")) : null));
  vider(corps).append(scene);
  const n = niveaux.find((x) => x.id === etat.etage);
  if (n) corps.append(fiche(ctx, D, saison, n, redessiner));
}
