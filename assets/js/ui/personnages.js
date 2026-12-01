/**
 * personnages.js — onglet « Personnages », comme le menu Personnage du jeu.
 *
 *   Personnages | Cônes de lumière   (sélecteur en haut, filtres par élément, recherche)
 *   Tuile → fiche plein écran : grand portrait à gauche, onglets à droite :
 *     Détails   niveau 1-80 (curseur, − / +), élévation, stats recalculées, modèle de simulation
 *     Cône      cône équipé (changer), niveau, élévation, superposition S1-S5, effet au rang choisi
 *     Reliques  reliques importées et rolls
 *     Traces    A2 / A4 / A6 / spéciale et les 10 traces mineures (cocher = débloqué)
 *     Eidolons  constellation : toucher un rang pour le choisir, textes du jeu et couverture simulée
 *
 * Les changements de niveau, d'élévation ou de cône recalculent le panneau pour la simulation
 * (profils.panneauCourant) : base × (1 + % du panneau) + plats des reliques.
 */

import { h, vider, nb, toast } from "../core/dom.js";
import { imgPerso, imgCone, imgElement, imgVoie, rarete } from "./images.js";
import { ELEMENTS, pastilleElement, etoiles, genre } from "./commun.js";
import { blocImport, blocCones, blocReliques, blocTraces, editerPerso, chargerDonneesJeu } from "./persos.js";
import { couvertureDe } from "./scenario.js";
import { NOM_KIT, cle, aDesStats, progression, panneauCourant, ajusterMineures, elevationsPossibles, elevationPour, NIVEAU_MAX_ELEVATION, croissanceCone } from "../domain/sim/profils.js";
import { trouverCone } from "../domain/sim/catalogue-cones.js";

const etat = { vue: "persos", filtre: "", element: "", importOuvert: false };

let conesJeu = null;
function chargerCones() {
  if (!conesJeu) conesJeu = fetch("data/reference/cones.json").then((r) => r.json()).then((d) => d.cones);
  return conesJeu;
}
/** append() sans les null / undefined (le DOM natif écrirait « null »). */
const ajout = (el, ...xs) => (el.append(...xs.flat().filter((x) => x !== null && x !== undefined && x !== false)), el);

/** Voies : clé du jeu (cones.json) → nom français du site. */
const VOIE_FR = { Warrior: "Destruction", Rogue: "Chasse", Mage: "Érudition", Shaman: "Harmonie", Warlock: "Nihilité", Knight: "Préservation", Priest: "Abondance", Memory: "Souvenir", Elation: "Allégresse" };
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
function coneDuJeu(cones, c) {
  if (!c) return null;
  if (c.idJeu && cones[c.idJeu]) return cones[c.idJeu];
  const n = norm(c.nom);
  return Object.values(cones).find((x) => norm(x.nom) === n || norm(x.nomEn) === n) || null;
}

/* ------------------------------- liste ------------------------------- */

export function rendrePersonnages(ctx, vue) {
  const { compte } = ctx;
  const persos = compte.listePersos();
  const equipes = persos.filter((p) => p.cone && p.cone.nom);
  const seg = h("div", { class: "segment", role: "tablist" },
    [["persos", `Personnages (${persos.length})`], ["cones", `Cônes de lumière (${equipes.length + (compte.data.cones || []).length})`]].map(([k, t]) =>
      h("button", { type: "button", role: "tab", "aria-selected": String(etat.vue === k), onclick: () => { etat.vue = k; ctx.rafraichir(); } }, t)));
  const filtresEl = h("div", { class: "filtres-elements" },
    h("button", { type: "button", class: `filtre-el tous${etat.element ? "" : " actif"}`, title: "Tous", onclick: () => { etat.element = ""; remplir(); majFiltres(); } }, "Tous"),
    Object.entries(ELEMENTS).map(([k, e]) => h("button", { type: "button", class: `filtre-el${etat.element === k ? " actif" : ""}`, title: e.nom, dataset: { el: k }, onclick: () => { etat.element = etat.element === k ? "" : k; remplir(); majFiltres(); } }, imgElement(k) || pastilleElement(k))));
  const majFiltres = () => { for (const b of filtresEl.querySelectorAll(".filtre-el")) b.classList.toggle("actif", (b.dataset.el || "") === etat.element); };
  const recherche = h("input", { type: "search", placeholder: etat.vue === "persos" ? "Chercher un perso…" : "Chercher un cône…", value: etat.filtre, "aria-label": "Chercher" });
  recherche.addEventListener("input", () => { etat.filtre = recherche.value; remplir(); });
  const zoneImport = h("div", { class: "zone-import", hidden: !etat.importOuvert }, blocImport(ctx));
  const outils = h("section", { class: "outils-persos" }, seg, filtresEl, h("span", { class: "espace" }), recherche,
    h("button", { type: "button", class: "btn btn-primaire", onclick: () => { etat.importOuvert = !etat.importOuvert; zoneImport.hidden = !etat.importOuvert; } }, "Importer la vitrine"),
    etat.vue === "persos" ? h("button", { type: "button", class: "btn", onclick: () => editerPerso(ctx, null) }, "+ Ajouter") : null);
  const grille = h("div", { class: "grille-tuiles" });
  const remplir = () => {
    vider(grille);
    const f = cle(etat.filtre);
    if (etat.vue === "persos") {
      const liste = persos.filter((p) => (!f || cle(p.nom).includes(f)) && (!etat.element || p.element === etat.element));
      if (!liste.length) grille.append(h("p", { class: "vide" }, "Aucun perso ne correspond."));
      for (const p of liste) grille.append(tuilePerso(ctx, p, liste));
    } else {
      const liste = equipes.filter((p) => (!f || cle(p.cone.nom).includes(f)) && (!etat.element || p.element === etat.element));
      for (const p of liste) grille.append(tuileCone(ctx, p, liste));
      if (!liste.length) grille.append(h("p", { class: "vide" }, "Aucun cône équipé ne correspond."));
    }
  };
  remplir();
  ajout(vue, outils, zoneImport, grille);
  if (etat.vue === "cones") {
    vue.append(h("p", { class: "aide" }, "Les cônes ci-dessus sont ceux que portent tes persos (touche-en un pour ouvrir la fiche de son porteur sur l'onglet Cône). Ceux que tu possèdes sans les équiper se cochent ici :"));
    const inv = blocCones(ctx);
    inv.open = true;
    vue.append(inv);
  }
}

function tuilePerso(ctx, p, liste) {
  return h("button", { type: "button", class: `tuile ${rarete(p.rarete)}`, onclick: () => ouvrirFiche(ctx, p.id, "details", liste.map((x) => x.id)), title: p.nom },
    h("span", { class: "tuile-portrait" },
      imgPerso(p, "icon", "tuile-img"),
      p.element ? h("span", { class: "tuile-el" }, imgElement(p.element) || pastilleElement(p.element)) : null,
      Number.isFinite(p.eidolon) ? h("span", { class: "tuile-badge" }, `E${p.eidolon}`) : null,
      h("span", { class: "tuile-niv" }, `Niv. ${p.niveau || 80}`)),
    h("span", { class: "tuile-nom" }, p.nom));
}

function tuileCone(ctx, p, liste) {
  const c = p.cone;
  return h("button", { type: "button", class: "tuile tuile-cone r5", onclick: () => ouvrirFiche(ctx, p.id, "cone", liste.map((x) => x.id)), title: `${c.nom} — porté par ${p.nom}` },
    h("span", { class: "tuile-portrait" },
      imgCone(c.idJeu || c.nom, "preview", "tuile-img"),
      h("span", { class: "tuile-badge" }, `S${c.s || 1}`),
      h("span", { class: "tuile-niv" }, `Niv. ${c.niveau || 80}`)),
    h("span", { class: "tuile-nom" }, c.nom),
    h("span", { class: "tuile-porteur" }, imgPerso(p, "icon", "tuile-porteur-img"), p.nom));
}

/* ------------------------------- fiche ------------------------------- */

const ONGLETS = [
  ["details", "Détails", "M4 6h16M4 12h16M4 18h10"],
  ["cone", "Cône", "M7 3h10l-2 18H9z"],
  ["reliques", "Reliques", "M12 3l8 5v8l-8 5-8-5V8z"],
  ["traces", "Traces", "M12 3l3 6 6 1-4.5 4 1 6L12 17l-5.5 3 1-6L3 10l6-1z"],
  ["eidolons", "Eidolons", "M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"],
];

export function ouvrirFiche(ctx, id, onglet = "details", ordre = null) {
  const { compte } = ctx;
  const ids = ordre || compte.listePersos().map((x) => x.id);
  const original = compte.personnages[id];
  if (!original) return;
  const p = structuredClone(original);
  // Le panneau actuel correspond à la progression actuelle : on la fige avant toute modification.
  if (!p.panneau && aDesStats(p)) p.panneau = progression(p);
  let modifie = false;
  let sauve = false;
  let actif = onglet;
  const fem = Number(p.gameId) >= 8000 ? Number(p.gameId) % 2 === 0 : undefined;
  const g = (t) => genre(t, fem);

  const fermer = (forcer = false) => {
    if (modifie && !forcer && !confirm("Fermer sans enregistrer les changements ?")) return false;
    fond.remove();
    document.removeEventListener("keydown", clavier);
    document.body.classList.remove("fiche-ouverte");
    if (sauve) ctx.rafraichir(); // la liste montre le nouveau niveau, l'eidolon…
    return true;
  };
  const enregistrer = () => {
    compte.enregistrerPerso(p);
    modifie = false;
    sauve = true;
    toast(`${p.nom} enregistré.`, "ok");
    majPied();
  };
  const voisin = (d) => {
    const i = ids.indexOf(id);
    const j = ids[(i + d + ids.length) % ids.length];
    if (j && j !== id && fermer()) ouvrirFiche(ctx, j, actif, ids);
  };
  const clavier = (e) => {
    if (e.key === "Escape") fermer();
  };
  const changer = () => {
    modifie = true;
    majScene();
    majPied();
  };

  const scene = h("div", { class: "fiche-scene" });
  const majScene = () => {
    ajout(vider(scene),
      h("div", { class: "fiche-halo", style: { "--el": ELEMENTS[p.element]?.c || "#9d7bd8" } }),
      imgPerso(p, "portrait", "fiche-art") || imgPerso(p, "preview", "fiche-art"),
      h("div", { class: "fiche-identite" },
        h("p", { class: "fiche-el" }, p.element ? imgElement(p.element) || pastilleElement(p.element) : null, " ", [ELEMENTS[p.element]?.nom, p.voie].filter(Boolean).join(" · "), p.voie ? imgVoie(p.voie) : null),
        h("h2", {}, p.nom),
        etoiles(p.rarete),
        h("p", { class: "fiche-resume" }, `Niv. ${p.niveau || 80} · E${p.eidolon ?? 0}${p.cone ? ` · ${p.cone.nom} S${p.cone.s || 1}` : ""}`)),
      ids.length > 1 ? h("div", { class: "fiche-nav" },
        h("button", { type: "button", class: "btn", onclick: () => voisin(-1) }, "‹ Précédent"),
        h("button", { type: "button", class: "btn", onclick: () => voisin(1) }, "Suivant ›")) : null);
  };

  const contenu = h("div", { class: "fiche-contenu" });
  const rail = h("nav", { class: "fiche-rail", "aria-label": "Onglets de la fiche" });
  const majRail = () => {
    vider(rail).append(...ONGLETS.map(([k, t, d]) => h("button", { type: "button", "aria-current": k === actif ? "page" : "false", onclick: () => { actif = k; majRail(); majContenu(); } },
      (() => { const s = h("span", { class: "fiche-rail-ico" }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`; return s; })(),
      h("span", {}, t))));
  };
  const majContenu = () => {
    vider(contenu);
    const rendu = { details: ongletDetails, cone: ongletCone, reliques: ongletReliques, traces: ongletTraces, eidolons: ongletEidolons }[actif];
    rendu(ctx, p, contenu, changer, g);
  };
  const pied = h("footer", { class: "fiche-pied" });
  const majPied = () => {
    vider(pied).append(
      h("span", { class: "aide" }, modifie ? "Modifications non enregistrées" : "À jour"),
      h("span", { class: "espace" }),
      h("button", { type: "button", class: "btn", onclick: () => fermer() }, "Fermer"),
      h("button", { type: "button", class: "btn btn-primaire", disabled: !modifie, onclick: enregistrer }, "Enregistrer"));
  };
  const fond = h("div", { class: "fiche", role: "dialog", "aria-modal": "true", "aria-label": `Fiche de ${p.nom}` },
    h("button", { type: "button", class: "fiche-fermer", "aria-label": "Fermer", onclick: () => fermer() }, "✕"),
    scene,
    h("div", { class: "fiche-droite" }, h("div", { class: "fiche-panneau" }, contenu, pied), rail));
  majScene();
  majRail();
  majContenu();
  majPied();
  document.body.append(fond);
  document.body.classList.add("fiche-ouverte");
  document.addEventListener("keydown", clavier);
}

/* --------------------------- éléments communs --------------------------- */

/** Curseur de niveau 1-80 avec − / + et saisie directe. */
function curseurNiveau(titre, valeur, surChange) {
  const sortie = h("b", { class: "niv-valeur" }, String(valeur));
  const range = h("input", { type: "range", min: 1, max: 80, step: 1, value: valeur, "aria-label": titre });
  const poser = (v) => {
    v = Math.max(1, Math.min(80, Math.round(v)));
    range.value = v;
    sortie.textContent = v;
    range.style.setProperty("--p", `${((v - 1) / 79) * 100}%`);
    surChange(v);
  };
  range.style.setProperty("--p", `${((valeur - 1) / 79) * 100}%`);
  range.addEventListener("input", () => poser(Number(range.value)));
  return h("div", { class: "curseur-niveau" },
    h("div", { class: "curseur-tete" }, h("span", { class: "aide" }, titre), h("span", { class: "espace" }), sortie, h("span", { class: "aide" }, " / 80")),
    h("div", { class: "curseur-ligne" },
      h("button", { type: "button", class: "rond", "aria-label": "Niveau −1", onclick: () => poser(Number(range.value) - 1) }, "−"),
      range,
      h("button", { type: "button", class: "rond", "aria-label": "Niveau +1", onclick: () => poser(Number(range.value) + 1) }, "+")),
    h("div", { class: "curseur-paliers" }, [1, 20, 40, 60, 70, 80].map((v) => h("button", { type: "button", class: "btn-mini", onclick: () => poser(v) }, String(v)))));
}

/** Six losanges d'élévation. Le niveau fixe l'élévation, sauf à un palier (20, 30… 70) où l'on
 * choisit entre « pas encore élevé » (20/20) et « élevé » (20/30) : seul ce losange-là se touche. */
function losanges(niveau, elevation, surChange) {
  const { min, max } = elevationsPossibles(niveau);
  return h("div", { class: "losanges", role: "group", "aria-label": "Élévation" },
    h("span", { class: "aide" }, "Élévation"),
    [1, 2, 3, 4, 5, 6].map((k) => h("button", {
      type: "button", class: `losange${k <= elevation ? " on" : ""}`, disabled: !(max > min && k === max),
      title: max > min && k === max ? (elevation === max ? "Annuler cette élévation" : "Élever") : `Élévation ${k}`, "aria-pressed": String(k <= elevation),
      onclick: () => surChange(elevation === max ? min : max),
    })),
    h("small", { class: "aide" }, ` niv. max ${NIVEAU_MAX_ELEVATION[elevation]}`));
}

function ligneStat(label, v, dec = 0, suffixe = "") {
  return h("div", { class: "fiche-stat" }, h("span", {}, label), h("b", {}, Number.isFinite(v) ? `${nb(v, dec)}${suffixe}` : "—"));
}

/* ------------------------------- onglets ------------------------------- */

function ongletDetails(ctx, p, el, changer) {
  const stats = h("div", { class: "fiche-stats" });
  const majStats = () => {
    const q = panneauCourant(p);
    const s = aDesStats(p) ? ajusterMineures(q, q.stats || {}, p.traces || null) : p.stats || {};
    vider(stats).append(...[
      ligneStat("PV", s.hp), ligneStat("ATQ", s.atk), ligneStat("DÉF", s.def), ligneStat("VIT", s.spd, 1),
      ligneStat("Taux CRIT", s.cr, 1, " %"), ligneStat("DGT CRIT", s.cd, 1, " %"), ligneStat("Bonus DGT", s.dmg, 1, " %"),
      ligneStat("Effet de Rupture", s.brk, 1, " %"), ligneStat("Chances d'app.", s.ehr, 1, " %"), ligneStat("RÉS aux effets", s.res, 1, " %"),
      s.elation ? ligneStat("Allégresse", s.elation, 1, " %") : null].filter(Boolean));
  };
  const elev = h("div");
  const majElev = () => vider(elev).append(losanges(p.niveau || 80, Number.isFinite(p.elevation) ? p.elevation : elevationPour(p.niveau || 80), (k) => { p.elevation = k; majElev(); majStats(); changer(); }));
  const niveau = curseurNiveau("Niveau du perso", p.niveau || 80, (v) => {
    p.niveau = v;
    const { min, max } = elevationsPossibles(v);
    if (!Number.isFinite(p.elevation) || p.elevation < min || p.elevation > max) p.elevation = max;
    majElev();
    majStats();
    changer();
  });
  const kit = h("select", { onchange: (e) => { p.kit = e.target.value || null; p.kitForce = true; changer(); } },
    h("option", { value: "" }, "— automatique / pas simulé —"),
    Object.entries(NOM_KIT).map(([k, n]) => h("option", { value: k, selected: p.kit === k }, n)));
  majElev();
  majStats();
  ajout(el,
    h("h3", {}, "Détails"),
    niveau, elev,
    h("h4", {}, aDesStats(p) ? "Stats (panneau recalculé)" : "Stats"),
    stats,
    h("p", { class: "aide" }, aDesStats(p)
      ? "Changer le niveau, l'élévation, le cône ou les traces recalcule PV, ATQ, DÉF et les autres stats pour la simulation, à partir du panneau importé."
      : "Pas encore de stats : importe la vitrine, ou saisis le panneau à la main."),
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Modèle de simulation"), kit),
    h("div", { class: "ligne" }, h("button", { type: "button", class: "btn", onclick: () => editerPerso(ctx, p.id) }, "Saisir le panneau à la main…")));
}

function ongletCone(ctx, p, el, changer) {
  el.append(h("h3", {}, "Cône de lumière"), h("p", { class: "aide" }, "Chargement…"));
  chargerCones().then((cones) => {
    vider(el);
    const jeu = coneDuJeu(cones, p.cone);
    const liste = h("datalist", { id: "cones-jeu" }, Object.values(cones).sort((a, b) => b.rarete - a.rarete || a.nom.localeCompare(b.nom, "fr")).map((c) => h("option", { value: c.nom }, `${"★".repeat(c.rarete)} ${VOIE_FR[c.voie] || c.voie}`)));
    const choix = h("input", { type: "text", list: "cones-jeu", value: p.cone ? p.cone.nom : "", placeholder: "Nom du cône…", "aria-label": "Cône équipé" });
    choix.addEventListener("change", () => {
      const v = choix.value.trim();
      if (!v) {
        p.cone = null;
      } else {
        const c = Object.values(cones).find((x) => x.nom === v || x.nomEn === v);
        if (!c) {
          toast("Choisis un cône dans la liste.", "erreur");
          return;
        }
        const cat = trouverCone(c.nom) || trouverCone(c.nomEn);
        p.cone = { id: cat ? cat.id : null, nom: c.nom, idJeu: c.id, s: 1, niveau: 80, elevation: 6 };
      }
      changer();
      ongletCone(ctx, p, vider(el), changer);
    });
    ajout(el, h("h3", {}, "Cône de lumière"), liste,
      h("div", { class: "cone-tete" },
        p.cone ? imgCone(p.cone.idJeu || p.cone.nom, "preview", "cone-art") : h("span", { class: "cone-art vide" }),
        h("div", {},
          h("p", {}, h("b", {}, p.cone ? p.cone.nom : "Aucun cône")),
          jeu ? h("p", { class: "aide" }, `${"★".repeat(jeu.rarete)} · ${VOIE_FR[jeu.voie] || jeu.voie}${jeu.voie && p.voie && norm(VOIE_FR[jeu.voie] || jeu.voie) !== norm(p.voie) ? " (autre voie : passif inactif)" : ""}`) : null,
          h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Changer de cône"), choix))));
    if (!p.cone) return;
    const c = p.cone;
    const elev = h("div");
    const majElev = () => vider(elev).append(losanges(c.niveau || 80, Number.isFinite(c.elevation) ? c.elevation : elevationPour(c.niveau || 80), (k) => { c.elevation = k; majElev(); changer(); }));
    majElev();
    const sup = h("div", { class: "superpositions", role: "group", "aria-label": "Superposition" });
    const effet = h("p", { class: "cone-effet" });
    const majSup = () => {
      vider(sup).append(...[1, 2, 3, 4, 5].map((k) => h("button", { type: "button", class: `sup${k === (c.s || 1) ? " on" : ""}`, "aria-pressed": String(k === (c.s || 1)), onclick: () => { c.s = k; majSup(); changer(); } }, `S${k}`)));
      effet.textContent = jeu && jeu.textes && jeu.textes[(c.s || 1) - 1] ? jeu.textes[(c.s || 1) - 1] : "";
    };
    majSup();
    const simule = trouverCone(c.nom) || (c.id && trouverCone(c.id));
    ajout(el,
      curseurNiveau("Niveau du cône", c.niveau || 80, (v) => {
        c.niveau = v;
        const { min, max } = elevationsPossibles(v);
        if (!Number.isFinite(c.elevation) || c.elevation < min || c.elevation > max) c.elevation = max;
        majElev();
        changer();
      }),
      elev,
      h("h4", {}, "Superposition"), sup,
      jeu && jeu.passif ? h("h4", {}, jeu.passif) : null,
      effet,
      h("p", { class: "aide" }, [
        simule ? "Effet simulé (catalogue vérifié)." : "Ce cône n'est pas dans le catalogue des effets vérifiés : seules ses stats de base comptent dans la simulation.",
        croissanceCone(c) ? "" : " Stats de base du cône inconnues : le niveau du cône n'est pas recalculé.",
      ].join("")));
  });
}

function ongletReliques(ctx, p, el) {
  el.append(h("h3", {}, "Reliques"));
  if (p.reliques && p.reliques.length) el.append(blocReliques(p));
  else el.append(h("p", { class: "aide" }, "Aucune relique importée : place le perso dans la vitrine du jeu, puis importe-la."));
  if (p.sets && p.sets.length) el.append(h("p", {}, h("b", {}, "Sets : "), p.sets.map((s) => `${s.nom} ${s.n}p`).join(" · ")));
}

function ongletTraces(ctx, p, el, changer, g) {
  el.append(h("h3", {}, "Traces"), h("p", { class: "aide" }, "Chargement…"));
  chargerDonneesJeu().then((data) => {
    const id = String(p.gameId || "") || Object.keys(data.persos).find((k) => norm(data.persos[k].nom) === norm(p.nom));
    vider(el).append(h("h3", {}, "Traces"));
    if (!id) {
      el.append(h("p", { class: "aide" }, "Perso introuvable dans les données du jeu."));
      return;
    }
    const bloc = blocTraces(p, id, g);
    bloc.addEventListener("change", changer);
    bloc.addEventListener("click", (e) => { if (e.target.closest("button")) changer(); });
    el.append(bloc);
    const tech = (data.persos[id].competences || []).find((c) => c.type === "Maze");
    if (tech) el.append(blocTechnique(p, id, tech, changer, g));
  });
}

const GROUPES_TECH = {
  engage: ["Attaque d'entrée", "une seule par combat : celle du perso qui frappe l'ennemi pour engager"],
  dimension: ["Dimension", "une seule dimension créée par les alliés à la fois"],
  etat: ["État d'exploration", "un seul état (Hébété, Terrifié, Banni…) sur les ennemis"],
  soutien: ["Soutien", "cumulable avec toutes les autres"],
};

/** Technique hors combat : texte du jeu, groupe de cumul, coût, et case « utilisée avant le combat ». */
function blocTechnique(p, id, tech, changer, g) {
  const sec = h("section", { class: "bloc-technique" },
    h("h3", {}, "Technique ", h("span", { class: "aide" }, "(hors combat)")),
    h("p", {}, h("b", {}, g(tech.nom)), " : ", g(tech.texte || "")));
  const ligne = h("p", { class: "aide" }, "…");
  sec.append(ligne);
  const caseT = h("label", { class: "interrupteur" },
    h("input", { type: "checkbox", checked: p.technique !== false, onchange: (e) => { p.technique = e.target.checked; changer(); } }),
    " Lancée avant chaque combat simulé");
  sec.append(caseT);
  Promise.all([import("../domain/sim/battle.js"), import("../domain/sim/eidolons.js")]).then(([b, eid]) => {
    const kit = Object.keys(eid.ID_KIT).find((k) => eid.ID_KIT[k] === String(id)) || Object.keys(b.TECHNIQUES).find((k) => k === p.kit);
    const t = kit && b.TECHNIQUES[kit];
    if (!t) { ligne.textContent = "Effet non modélisé dans la simulation."; return; }
    const [nomG, regle] = GROUPES_TECH[t.g] || ["", ""];
    const cout = Number.isFinite(t.cout) ? t.cout : 1;
    ligne.textContent = `${nomG} · ${cout} point${cout > 1 ? "s" : ""} de technique · ${regle}.${t.note ? " " + t.note + "." : ""}`;
  }).catch(() => { ligne.textContent = ""; });
  return sec;
}

function ongletEidolons(ctx, p, el, changer, g) {
  el.append(h("h3", {}, "Eidolons"), h("p", { class: "aide" }, "Chargement…"));
  chargerDonneesJeu().then((data) => {
    const id = String(p.gameId || "") || Object.keys(data.persos).find((k) => norm(data.persos[k].nom) === norm(p.nom));
    const c = id ? data.persos[id] : null;
    const couv = couvertureDe(p);
    const ciel = h("div", { class: "constellation", role: "group", "aria-label": "Rang d'eidolon" });
    const textes = h("ol", { class: "liste-eidolons" });
    const maj = () => {
      const r = p.eidolon ?? 0;
      vider(ciel).append(...[1, 2, 3, 4, 5, 6].map((k) => h("button", {
        type: "button", class: `etoile-eido e${k}${k <= r ? " on" : ""}`, "aria-pressed": String(k <= r), title: `E${k}`,
        onclick: () => { p.eidolon = k <= r ? k - 1 : k; maj(); changer(); },
      }, `E${k}`)));
      vider(textes).append(...(c ? c.eidolons : []).map((e) => h("li", { class: e.rang <= r ? "actif" : "" },
        h("span", { class: `couv couv-${couv[e.rang] === "exact" ? "ok" : couv[e.rang] === "approché" ? "app" : "non"}`, title: couv[e.rang] }, { exact: "✓", approché: "≈", "non modélisé": "–" }[couv[e.rang]] || "–"),
        " ", h("b", {}, `E${e.rang} ${g(e.nom)}`), " : ", g(e.texte))));
    };
    maj();
    vider(el).append(h("h3", {}, "Eidolons"),
      h("p", { class: "aide" }, `Rang actuel : E${p.eidolon ?? 0}. Touche une étoile pour choisir le rang.`),
      ciel,
      h("p", { class: "aide" }, "Dans la simulation : ✓ effet exact · ≈ effet chiffré lu dans le texte · – non modélisé."),
      textes);
  });
}
