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
 *     Builds    mes reliques, build du guide, builds enregistrés (modifiables) ; stats avec / sans sets
 *
 * Les changements de niveau, d'élévation ou de cône recalculent le panneau pour la simulation
 * (profils.panneauCourant) : base × (1 + % du panneau) + plats des reliques.
 */

import { h, vider, nb, toast } from "../core/dom.js";
import { imgPerso, imgCone, imgSet, imgElement, imgVoie, rarete, urlJeu } from "./images.js";
import { ELEMENTS, pastilleElement, etoiles, genre } from "./commun.js";
import { blocImport, blocReliques, blocTraces, editerPerso, chargerDonneesJeu } from "./persos.js";
import { couvertureDe } from "./scenario.js";
import { blocRevue, chargerFichePerso } from "./revue.js";
import { panneauReglages } from "./reglages-joueur.js";
import { arbreTraces, chargerArbres, chargerEx, chargerImgsEidolons, eclatsEidolons } from "./arbre-traces.js";
import { chargerPersosJeu, aCompleter, corrigerAnciensAjouts, possede as dejaPossede } from "../domain/groupes.js";
import { NOM_KIT, cle, kitPour, aDesStats, progression, panneauCourant, ajusterMineures, elevationsPossibles, elevationPour, NIVEAU_MAX_ELEVATION, croissanceCone } from "../domain/sim/profils.js";
import { trouverCone, CONES, coneParId } from "../domain/sim/catalogue-cones.js";
import { doublons } from "../domain/mihomo.js";
import { competencesNiveaux, NIVEAU_MAX_COMP } from "../domain/sim/eidolons.js";
import { listeBuilds, statsSansSets, copierBuild, CHAMPS_BUILD } from "../domain/sim/builds.js";
import { CAVERNES, PLANAIRES, TYPES_2P, lireConfig, configVersSets, libelleConfig } from "../domain/sim/sets.js";
import { t as trad } from "../core/langue.js";
const etat = { vue: "persos", filtre: "", element: "", importOuvert: false, voieCone: "", possedes: false, persosPossedes: null, choisi: null };
/** Écran assez large pour garder la fiche résumée à côté de la liste. */
const COTE = "(min-width: 1100px)";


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
  const inv = compte.inventaireCones(trouverCone);
  const seg = h("div", { class: "segment", role: "tablist" },
    [["persos", `Personnages (${persos.length})`], ["cones", `Cônes de lumière (${inv.length} possédés)`]].map(([k, t]) =>
      h("button", { type: "button", role: "tab", "aria-selected": String(etat.vue === k), onclick: () => { etat.vue = k; ctx.rafraichir(); } }, t)));
  const filtresEl = h("div", { class: "filtres-elements" },
    h("button", { type: "button", class: `filtre-el tous${etat.element ? "" : " actif"}`, title: "Tous", onclick: () => { etat.element = ""; remplir(); majFiltres(); } }, "Tous"),
    Object.entries(ELEMENTS).map(([k, e]) => h("button", { type: "button", class: `filtre-el${etat.element === k ? " actif" : ""}`, title: e.nom, "aria-label": e.nom, dataset: { el: k }, onclick: () => { etat.element = etat.element === k ? "" : k; remplir(); majFiltres(); } }, imgElement(k) || pastilleElement(k), h("span", {}, e.nom))));
  const majFiltres = () => { for (const b of filtresEl.querySelectorAll(".filtre-el")) b.classList.toggle("actif", (b.dataset.el || "") === etat.element); };
  const recherche = h("input", { type: "search", placeholder: etat.vue === "persos" ? "Chercher un perso…" : "Chercher un cône…", value: etat.filtre, "aria-label": "Chercher" });
  recherche.addEventListener("input", () => { etat.filtre = recherche.value; remplir(); });
  const zoneImport = h("div", { class: "zone-import", hidden: !etat.importOuvert }, blocImport(ctx));
  if (etat.vue === "cones") {
    // Écran à part : l'inventaire des cônes, sans lien avec les persos.
    ajout(vue, h("section", { class: "outils-persos" }, seg), inventaireCones(ctx));
    return;
  }
  // Compte vide : tous les persos du jeu d'office ; sinon les persos possédés (interrupteur).
  if (etat.persosPossedes === null) etat.persosPossedes = persos.length > 0;
  const seulement = h("label", { class: "interrupteur" }, h("input", { type: "checkbox", checked: etat.persosPossedes, onchange: (e) => { etat.persosPossedes = e.target.checked; remplir(); } }), " Possédés seulement");
  const outils = h("section", { class: "outils-persos outils-liste" }, seg, recherche, seulement, h("span", { class: "espace" }),
    h("button", { type: "button", class: "btn", onclick: () => { etat.importOuvert = !etat.importOuvert; zoneImport.hidden = !etat.importOuvert; } }, "Importer la vitrine"),
    h("button", { type: "button", class: "btn", onclick: () => editerPerso(ctx, null) }, "+ Ajouter"), filtresEl);
  const grille = h("div", { class: "grille-tuiles grille-persos" });
  const cote = h("aside", { class: "perso-cote", "aria-label": "Perso choisi" });
  const choisir = (id, liste) => {
    if (!window.matchMedia(COTE).matches) return ouvrirFiche(ctx, id, "details", liste.map((x) => x.id));
    etat.choisi = id;
    for (const t of grille.children) t.setAttribute("aria-pressed", String(t.dataset.id === id));
    vider(cote).append(resumePerso(ctx, compte.personnages[id], liste));
  };
  let jeu = [];
  const remplir = () => {
    vider(grille);
    const f = cle(etat.filtre);
    const garde = (p) => (!f || cle(`${p.nom} ${trad(p.nom)}`).includes(f)) && (!etat.element || p.element === etat.element);
    const liste = persos.filter(garde);
    for (const p of liste) grille.append(tuilePerso(ctx, p, liste, choisir));
    const montre = liste.find((p) => p.id === etat.choisi) || liste[0];
    cote.hidden = !montre;
    if (montre && window.matchMedia(COTE).matches) choisir(montre.id, liste);
    // Persos du jeu pas encore dans le compte : grisés, un clic les ajoute (puis ouvre leur fiche).
    const manquants = etat.persosPossedes ? [] : jeu.filter((x) => garde(x) && !dejaPossede(compte.personnages, x))
      .sort((a, b) => (b.rarete - a.rarete) || trad(a.nom).localeCompare(trad(b.nom)));
    for (const x of manquants) grille.append(tuileAjout(ctx, x));
    if (!liste.length && !manquants.length) grille.append(h("p", { class: "vide" }, etat.persosPossedes && !persos.length ? "Aucun perso pour l'instant : décoche « Possédés seulement » pour les ajouter, ou importe-les depuis l'onglet Lier HoYoLAB." : "Aucun perso ne correspond."));
  };
  chargerPersosJeu().then((l) => {
    jeu = l;
    // Doublons d'anciens imports (même perso sous deux noms) : fusionnés une fois.
    const d = doublons(compte.personnages);
    if (d.retirer.length) {
      for (const id of d.retirer) delete compte.data.personnages[id];
      compte.enregistrerPersos(d.garder, `doublons fusionnés (${d.garder.map((p) => p.nom).join(", ")})`);
      toast(`Fiches en double fusionnées : ${d.garder.map((p) => p.nom).join(", ")}.`, "ok");
      return;
    }
    const corriges = corrigerAnciensAjouts(compte.personnages, l);
    if (corriges.length) { compte.enregistrerPersos(corriges, "persos liés non lus"); return; } // le compte redessine la page
    remplir();
  });
  remplir();
  ajout(vue, h("div", { class: "persos-page" }, h("div", { class: "persos-liste" }, outils, zoneImport, grille), cote));
}

const VOIES_CONES = ["Destruction", "Chasse", "Érudition", "Harmonie", "Nihilité", "Préservation", "Abondance", "Souvenir", "Allégresse"];

/**
 * Inventaire des cônes de lumière, façon écran « Cônes » du jeu : tous les cônes, on coche ceux
 * qu'on possède (superposition, nombre d'exemplaires). Aucun n'est attaché à un perso : les
 * simulations font essayer à chaque perso tous les cônes cochés de sa Voie.
 */
function inventaireCones(ctx) {
  const { compte } = ctx;
  const inv = new Map(compte.inventaireCones(trouverCone).map((c) => [c.id, c]));
  const sauver = () => compte.enregistrerCones([...inv.values()].filter((c) => c.n > 0).map(({ id, s, n }) => ({ id, s, n })));
  const recherche = h("input", { type: "search", placeholder: "Chercher un cône…", value: etat.filtre, "aria-label": "Chercher un cône" });
  const voies = h("div", { class: "filtres-voies" },
    h("button", { type: "button", class: `filtre-el tous${etat.voieCone ? "" : " actif"}`, onclick: () => { etat.voieCone = ""; maj(); } }, "Toutes"),
    VOIES_CONES.map((v) => h("button", { type: "button", class: `filtre-el${etat.voieCone === v ? " actif" : ""}`, title: v, dataset: { voie: v }, onclick: () => { etat.voieCone = etat.voieCone === v ? "" : v; maj(); } }, imgVoie(v) || v)));
  const seulement = h("label", { class: "interrupteur" }, h("input", { type: "checkbox", checked: etat.possedes, onchange: (e) => { etat.possedes = e.target.checked; maj(); } }), " Possédés seulement");
  const compteur = h("span", { class: "aide" });
  const grille = h("div", { class: "grille-tuiles grille-inventaire" });
  const tuile = (c) => {
    const e = inv.get(c.id);
    const possede = !!(e && e.n > 0);
    const sup = h("select", { class: "inv-sup", "aria-label": "Superposition", onclick: (ev) => ev.stopPropagation() },
      [1, 2, 3, 4, 5].map((k) => h("option", { value: k, selected: possede && k === e.s }, `S${k}`)));
    const nbx = h("input", { class: "inv-nb", type: "number", min: 1, max: 9, value: possede ? e.n : 1, "aria-label": "Exemplaires", onclick: (ev) => ev.stopPropagation() });
    const t = h("div", { class: `tuile tuile-cone inv-cone r${c.r}${possede ? " possede" : ""}`, role: "checkbox", tabindex: 0, "aria-checked": String(possede), title: c.texte || c.nom },
      h("span", { class: "tuile-portrait" },
        imgCone(c.nom, "preview", "tuile-img"),
        h("span", { class: "inv-coche" }, possede ? "✓" : ""),
        possede ? h("span", { class: "tuile-badge" }, `S${e.s}`) : null),
      h("span", { class: "tuile-nom" }, c.fr && !c.fr.startsWith("cône") ? c.fr : c.nom),
      h("span", { class: "inv-ligne" }, h("span", { class: `etoiles r${c.r}` }, "★".repeat(c.r)), " ", c.voie),
      possede ? h("span", { class: "inv-reglages" }, sup, h("span", {}, "×"), nbx) : null);
    const basculer = () => {
      if (possede) inv.set(c.id, { ...e, n: 0 });
      else inv.set(c.id, { id: c.id, s: (e && e.s) || 1, n: 1 });
      sauver();
      maj();
    };
    t.addEventListener("click", basculer);
    t.addEventListener("keydown", (ev) => { if (ev.target === t && (ev.key === " " || ev.key === "Enter")) { ev.preventDefault(); basculer(); } });
    sup.addEventListener("change", () => { inv.set(c.id, { ...inv.get(c.id), s: Number(sup.value) }); sauver(); maj(); });
    nbx.addEventListener("change", () => { inv.set(c.id, { ...inv.get(c.id), n: Math.max(1, Number(nbx.value) || 1) }); sauver(); });
    return t;
  };
  const maj = () => {
    vider(grille);
    for (const b of voies.querySelectorAll(".filtre-el")) b.classList.toggle("actif", (b.dataset.voie || "") === etat.voieCone);
    const f = cle(etat.filtre);
    const liste = CONES.filter((c) => (!etat.voieCone || c.voie === etat.voieCone)
      && (!f || cle(`${c.nom} ${trad(c.nom)}`).includes(f) || cle(c.fr || "").includes(f))
      && (!etat.possedes || (inv.get(c.id) && inv.get(c.id).n > 0)))
      .sort((a, b) => (b.r - a.r) || (trad(a.fr || a.nom)).localeCompare(trad(b.fr || b.nom)));
    for (const c of liste) grille.append(tuile(c));
    if (!liste.length) grille.append(h("p", { class: "vide" }, "Aucun cône ne correspond."));
    compteur.textContent = trad(`${[...inv.values()].filter((c) => c.n > 0).length} cônes possédés`);
  };
  recherche.addEventListener("input", () => { etat.filtre = recherche.value; maj(); });
  maj();
  return h("section", { class: "inventaire-cones" },
    h("p", { class: "aide" }, "Touche une carte pour cocher un cône que tu possèdes, puis règle sa superposition et le nombre d'exemplaires. Les cônes ne sont attachés à aucun perso : dans les simulations, chaque perso essaie tous les cônes cochés de sa Voie, et un exemplaire ne sert qu'une fois par combat. Les cônes portés lors de l'import sont cochés d'office."),
    h("div", { class: "outils-persos" }, voies, h("span", { class: "espace" }), seulement, recherche, compteur),
    grille);
}


/** Perso du jeu pas encore dans le compte : un clic l'ajoute (niveau 80, E0, stats de base) et ouvre sa fiche. */
function tuileAjout(ctx, x) {
  return h("button", { type: "button", class: `tuile tuile-ajout ${rarete(x.rarete)}`, title: `Ajouter ${x.nom}`,
    onclick: async () => {
      const compte = ctx.compte;
      const ajoutes = aCompleter(compte.personnages, await chargerPersosJeu(), [x.gameId]);
      if (!ajoutes.length) return;
      compte.enregistrerPersos(ajoutes, `ajout ${ajoutes.map((p) => p.nom).join(", ")}`);
      toast(ajoutes.length > 1 ? `${ajoutes.map((p) => p.nom).join(", ")} ajoutés (même niveau en jeu).` : `${x.nom} ajouté : règle son eidolon, son niveau et ses stats dans sa fiche.`, "ok");
      ouvrirFiche(ctx, (ajoutes.find((p) => p.gameId === x.gameId) || ajoutes[0]).id, "details");
    } },
    h("span", { class: "tuile-portrait" },
      imgPerso({ gameId: x.gameId, nom: x.nom, voie: x.voie }, "icon", "tuile-img"),
      x.element ? h("span", { class: "tuile-el" }, imgElement(x.element) || pastilleElement(x.element)) : null,
      h("span", { class: "tuile-plus", "aria-hidden": "true" }, "+")),
    h("span", { class: "tuile-nom" }, x.nom));
}

/** Résumé à côté de la liste : illustration, cône, sets, stats du panneau, et l'accès à la fiche complète. */
function resumePerso(ctx, p, liste) {
  const q = panneauCourant(p);
  const s = aDesStats(p) ? ajusterMineures(q, q.stats || {}, p.traces || null) : p.stats || {};
  const cone = p.cone && trouverCone(p.cone.nom);
  const nomCone = cone && cone.fr && !cone.fr.startsWith("cône") ? cone.fr : p.cone && p.cone.nom;
  const stats = [["PV", s.hp, 0, ""], ["ATQ", s.atk, 0, ""], ["DÉF", s.def, 0, ""], ["VIT", s.spd, 0, ""], ["Taux CRIT", s.cr, 1, " %"], ["DGT CRIT", s.cd, 1, " %"], ["Effet de Rupture", s.brk, 1, " %"], ["Chances d'app.", s.ehr, 1, " %"]];
  return h("div", { class: "resume" },
    h("div", { class: "resume-scene" }, imgPerso(p, "preview", "resume-art"),
      h("div", {}, h("h2", {}, p.nom), h("p", {}, [ELEMENTS[p.element]?.nom, p.voie].filter(Boolean).join(" · ")), etoiles(p.rarete), h("p", { class: "resume-niv" }, `Niv. ${p.niveau || 80} · E${p.eidolon ?? 0}`))),
    h("button", { type: "button", class: "btn btn-primaire resume-ouvrir", onclick: () => ouvrirFiche(ctx, p.id, "details", liste.map((x) => x.id)) }, "Ouvrir la fiche"),
    p.cone ? h("div", { class: "resume-ligne" }, imgCone(p.cone.nom, "icon", "resume-ico"), h("span", {}, h("b", {}, nomCone), h("small", {}, `Niv. ${p.cone.niveau || 80} · S${p.cone.s || 1}`))) : null,
    ...(p.sets || []).map((x) => h("div", { class: "resume-ligne" }, imgSet(x.nom, "resume-ico"), h("span", {}, h("b", {}, x.nom), h("small", {}, `${x.n} pièces`)))),
    Number.isFinite(s.atk) ? h("dl", { class: "resume-stats" }, stats.filter(([, v]) => Number.isFinite(v)).map(([nom, v, dec, suf]) => h("div", {}, h("dt", {}, nom), h("dd", {}, `${nb(v, dec)}${suf}`)))) : h("p", { class: "aide" }, "Pas encore de stats : importe la vitrine ou remplis sa fiche."));
}

function tuilePerso(ctx, p, liste, choisir) {
  return h("button", { type: "button", class: `tuile ${rarete(p.rarete)}`, dataset: { id: p.id }, "aria-pressed": "false", onclick: () => choisir(p.id, liste), title: p.nom },
    h("span", { class: "tuile-portrait" },
      imgPerso(p, "icon", "tuile-img"),
      p.element ? h("span", { class: "tuile-el" }, imgElement(p.element) || pastilleElement(p.element)) : null,
      p.nonLu ? h("span", { class: "tuile-badge badge-non-lu", title: "Pas encore lu : importe-le (autre Voie du Pionnier : change de Voie en jeu puis réimporte) ou remplis sa fiche." }, "non lu")
        : Number.isFinite(p.eidolon) ? h("span", { class: "tuile-badge" }, `E${p.eidolon}`) : null,
      h("span", { class: "tuile-niv" }, `Niv. ${p.niveau || 80}`)),
    h("span", { class: "tuile-nom" }, p.nom));
}


/* ------------------------------- fiche ------------------------------- */

const ONGLETS = [
  ["details", "Détails", "M4 6h16M4 12h16M4 18h10"],
  ["cone", "Cône", "M7 3h10l-2 18H9z"],
  ["reliques", "Reliques", "M12 3l8 5v8l-8 5-8-5V8z"],
  ["traces", "Traces", "M12 3l3 6 6 1-4.5 4 1 6L12 17l-5.5 3 1-6L3 10l6-1z"],
  ["eidolons", "Eidolons", "M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"],
  ["builds", "Builds", "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 15h4M17 13v4"],
  ["kit", "Kit", "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"],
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
    if (modifie && !forcer && !confirm(trad("Fermer sans enregistrer les changements ?"))) return false;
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
  const retirer = () => {
    if (!confirm(trad(`Retirer ${p.nom} du compte ? Il disparaît de la liste, des équipes proposées et des simulations. (Récupérable dans l'historique du dépôt, ou en le réimportant.)`))) return;
    compte.supprimerPerso(id);
    toast(`${p.nom} retiré du compte.`, "ok");
    sauve = true;
    fermer(true);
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
      (() => { const s = h("span", { class: "fiche-rail-ico" }); s.append(h("span", { class: "rail-jeu", style: `--ico: url("../img/icones/tab-${k}.webp")` })); return s; })(), (() => { const s = h("span", { class: "fiche-rail-ico-svg", hidden: true }); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`; return s; })(),
      h("span", {}, t))));
  };
  const majContenu = () => {
    vider(contenu);
    const rendu = { details: ongletDetails, cone: ongletCone, reliques: ongletReliques, traces: ongletTraces, eidolons: ongletEidolons, builds: ongletBuilds, kit: ongletKit }[actif];
    rendu(ctx, p, contenu, changer, g);
  };
  const pied = h("footer", { class: "fiche-pied" });
  const majPied = () => {
    vider(pied).append(
      h("button", { type: "button", class: "btn btn-danger", title: "Retirer ce perso du compte (tu ne l'as pas)", onclick: retirer }, "Retirer"),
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
    sortie.textContent = trad(v);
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

/** Personnages réglables « à la main » (p.modeMain, lu par profils.js) : ce que le réglage change. */
const AIDE_MAIN = {
  phainon: "À la main : quand le boss est en Rupture, Khaslana garde l'attaque normale au lieu de Calamité, qui ferait agir les ennemis tout de suite et relèverait le boss plus tôt.",
  robin: "À la main : Robin garde son ultime jusqu'à ce que chaque autre allié ait joué une fois, puis les fait tous rejouer.",
};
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
    AIDE_MAIN[p.kit || p.id] ? [
      h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Façon de jouer"),
        h("select", { onchange: (e) => { p.modeMain = e.target.value === "main"; changer(); } },
          h("option", { value: "auto", selected: p.modeMain !== true }, "Auto-combat"),
          h("option", { value: "main", selected: p.modeMain === true }, "À la main"))),
      h("p", { class: "aide" }, AIDE_MAIN[p.kit || p.id]),
    ] : null,
    h("div", { class: "ligne" }, h("button", { type: "button", class: "btn", onclick: () => editerPerso(ctx, p.id) }, "Saisir le panneau à la main…")));
}

function ongletCone(ctx, p, el) {
  // Les cônes ne sont pas attachés au perso : on montre ceux qu'il essaiera en simulation.
  const inv = ctx.compte.inventaireCones(trouverCone);
  const voie = p.voie;
  const siens = inv.map((c) => ({ ...c, cat: coneParId(c.id) })).filter((c) => c.cat && c.n > 0 && (!voie || c.cat.voie === voie))
    .sort((a, b) => b.cat.r - a.cat.r || b.s - a.s);
  ajout(el,
    h("h3", {}, "Cônes essayés en simulation"),
    h("p", { class: "aide" }, `Le cône n'est pas lié au perso. Dans chaque simulation, ${p.nom} essaie tous tes cônes cochés de la Voie ${voie || "?"} (et aucun) et garde le meilleur ; un exemplaire ne sert qu'une fois par combat. Les cônes se cochent dans Personnages → Cônes de lumière.`),
    siens.length ? h("div", { class: "grille-tuiles" }, siens.map((c) => h("div", { class: `tuile tuile-cone r${c.cat.r}`, title: c.cat.texte || c.cat.nom },
      h("span", { class: "tuile-portrait" }, imgCone(c.cat.nom, "preview", "tuile-img"), h("span", { class: "tuile-badge" }, `S${c.s}`)),
      h("span", { class: "tuile-nom" }, c.cat.fr && !c.cat.fr.startsWith("cône") ? c.cat.fr : c.cat.nom),
      c.n > 1 ? h("span", { class: "inv-ligne" }, `×${c.n}`) : null)))
      : h("p", { class: "vide" }, `Aucun cône coché de la Voie ${voie || "?"}.`),
    p.cone ? h("p", { class: "aide" }, `Cône porté lors de l'import : ${p.cone.nom} (S${p.cone.s || 1}). Il sert seulement de point de départ au calcul des stats du panneau.`) : null);
}

/* ------------------------------- builds ------------------------------- */

const valeurStat = (v, suffixe) => (Number.isFinite(v) ? `${nb(v, suffixe ? 1 : 0)}${suffixe}` : "—");

/** Tableau « avec sets / sans bonus de sets » d'un build. */
function tableauBuild(p, b) {
  let sans = null;
  try {
    sans = statsSansSets(p, b.id === "reliques" ? null : b);
  } catch {
    sans = null;
  }
  const lignes = CHAMPS_BUILD.filter(([k]) => Number.isFinite((b.stats || {})[k]) && ((b.stats || {})[k] !== 0 || ["hp", "atk", "def", "spd", "cr", "cd"].includes(k)));
  return h("table", { class: "table-build" },
    h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "avec ses sets"), h("th", {}, "sans bonus de sets"))),
    h("tbody", {}, lignes.map(([k, nom, suf]) => h("tr", {}, h("td", {}, nom), h("td", {}, valeurStat(b.stats[k], suf)),
      h("td", { class: sans && Math.abs((sans[k] || 0) - b.stats[k]) > 0.05 ? "diff" : "" }, valeurStat(sans ? sans[k] : null, suf))))));
}

/** Formulaire d'un build perso : nom, stats du panneau, reliques (4p ou 2p+2p), planaire, cône. */
function formulaireBuild(ctx, p, b, changer, fermer) {
  const nom = h("input", { type: "text", value: b.nom, oninput: (e) => { b.nom = e.target.value; changer(); } });
  const stats = h("div", { class: "grille-build" }, CHAMPS_BUILD.map(([k, lib, suf]) => h("label", { class: "champ" },
    h("span", { class: "champ-label" }, `${lib}${suf ? " (%)" : ""}`),
    h("input", { type: "number", step: suf ? "0.1" : "1", value: Number.isFinite(b.stats[k]) ? b.stats[k] : "",
      oninput: (e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) b.stats[k] = v; else delete b.stats[k]; changer(); } }))));
  const cfg = lireConfig(b.sets || []);
  const modeCav = h("select", {}, h("option", { value: "4", selected: !cfg.caverne || Boolean(cfg.caverne.quatre) }, "4 pièces d'un set"), h("option", { value: "2", selected: Boolean(cfg.caverne && cfg.caverne.deux) }, "2 + 2 pièces"));
  const quatre = h("select", {}, h("option", { value: "" }, "— aucun —"), CAVERNES.map((c) => h("option", { value: c.id, selected: cfg.caverne && cfg.caverne.quatre === c.id }, c.nom)));
  const deux = [0, 1].map((i) => h("select", {}, Object.entries(TYPES_2P).map(([t, x]) => h("option", { value: t, selected: cfg.caverne && cfg.caverne.deux && cfg.caverne.deux[i] === t }, `2p ${x.nom}`))));
  const plan = h("select", {}, h("option", { value: "" }, "— aucun —"), PLANAIRES.map((x) => h("option", { value: x.id, selected: cfg.planaire === x.id }, x.nom)));
  const zoneCav = h("div", { class: "ligne" });
  const majSets = () => {
    const c = { caverne: null, planaire: plan.value || null, inconnus: [] };
    if (modeCav.value === "4" && quatre.value) c.caverne = { quatre: quatre.value };
    if (modeCav.value === "2") c.caverne = { deux: deux.map((d) => d.value) };
    b.sets = configVersSets(c);
    vider(zoneCav).append(...(modeCav.value === "4" ? [quatre] : deux));
    changer();
  };
  for (const x of [modeCav, quatre, plan, ...deux]) x.addEventListener("change", majSets);
  vider(zoneCav).append(...(modeCav.value === "4" ? [quatre] : deux));
  const inv = ctx.compte.inventaireCones(trouverCone).map((c) => ({ ...c, cat: coneParId(c.id) })).filter((c) => c.cat && (!p.voie || c.cat.voie === p.voie));
  const cone = h("select", { onchange: (e) => {
    const c = inv.find((x) => x.id === e.target.value);
    b.cone = c ? { id: c.id, nom: c.cat.nomFr || c.cat.fr || c.cat.nom, s: c.s } : null;
    changer();
  } }, h("option", { value: "" }, "— aucun —"), inv.map((c) => h("option", { value: c.id, selected: b.cone && (b.cone.id === c.id || b.cone.nom === (c.cat.nomFr || c.cat.nom)) }, `${c.cat.nomFr || c.cat.nom} S${c.s}`)));
  return h("div", { class: "form-build" },
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Nom du build"), nom),
    h("p", { class: "aide" }, "Stats du panneau AVEC les sets et le cône de ce build (comme l'écran du jeu)."),
    stats,
    h("div", { class: "ligne" }, h("span", { class: "champ-label" }, "Reliques"), modeCav), zoneCav,
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Ornement planaire"), plan),
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Cône (parmi les tiens)"), cone),
    h("div", { class: "ligne" }, h("button", { type: "button", class: "btn", onclick: fermer }, "Terminer")));
}

function ongletBuilds(ctx, p, el, changer) {
  let edition = null;
  const rendre = () => {
    vider(el);
    const choisi = p.buildChoisi || "reliques";
    const builds = listeBuilds(p);
    ajout(el,
      h("h3", {}, "Builds"),
      h("p", { class: "aide" },
        "« Mes reliques » = ton panneau réel. « Guide » = stats finales recommandées par un guide, avec ses sets, ramenées au cône que tu portes. ",
        "Copie l'un ou l'autre pour créer un build à toi et le modifier. Le build « choisi » sert quand la simulation est lancée avec « build choisi sur chaque fiche ». ",
        "La colonne « sans bonus de sets » est la base sur laquelle les autres sets sont essayés."),
      builds.map((b) => {
        const perso = b.id !== "reliques" && b.id !== "guide";
        const resume = () => [(b.sets || []).length ? libelleConfig(lireConfig(b.sets || [])) : "sets non renseignés", " · ",
          b.cone ? `${b.cone.nom} S${b.cone.s || 1}` : "sans cône"];
        const ligneResume = h("p", { class: "aide" }, ...resume());
        let tab = tableauBuild(p, b);
        // Pendant la saisie, seuls le résumé et le tableau sont redessinés (le champ garde le focus).
        const changerBuild = () => {
          changer();
          vider(ligneResume).append(...resume());
          const t = tableauBuild(p, b);
          tab.replaceWith(t);
          tab = t;
        };
        return h("div", { class: `carte build${choisi === b.id ? " build-choisi" : ""}` },
          h("div", { class: "ligne" }, h("b", {}, b.nom), choisi === b.id ? h("span", { class: "badge" }, "choisi") : null,
            b.guide ? h("a", { href: b.guide.source.url, target: "_blank", rel: "noopener" }, "source") : null),
          ligneResume,
          b.guide && b.guide.aVerifier ? h("p", { class: "alerte" }, `Lecture du guide à vérifier : ${b.guide.aVerifier}.`) : null,
          b.guide && Object.keys(b.guide.cibles || {}).length ? h("p", { class: "aide" }, "Stats visées par le guide : ",
            Object.entries(b.guide.cibles).map(([k, v]) => `${(CHAMPS_BUILD.find(([c]) => c === k) || [k, k])[1]} ${nb(v, 0)}`).join(" · "),
            ". Les autres stats sont calculées (base, traces, stats principales, sets, cône).") : null,
          tab,
          h("div", { class: "ligne" },
            choisi !== b.id ? h("button", { type: "button", class: "btn", onclick: () => { p.buildChoisi = b.id; changer(); rendre(); } }, "Choisir") : null,
            h("button", { type: "button", class: "btn", onclick: () => {
              const n = copierBuild(b, b.id === "reliques" ? "Mon build" : null);
              p.builds = [...(p.builds || []), n];
              edition = n.id;
              changer();
              rendre();
            } }, "Copier"),
            perso ? h("button", { type: "button", class: "btn", onclick: () => { edition = edition === b.id ? null : b.id; rendre(); } }, edition === b.id ? "Fermer" : "Modifier") : null,
            perso ? h("button", { type: "button", class: "btn", onclick: () => {
              if (!confirm(trad(`Supprimer le build « ${b.nom} » ?`))) return;
              p.builds = (p.builds || []).filter((x) => x.id !== b.id);
              if (p.buildChoisi === b.id) p.buildChoisi = "reliques";
              changer();
              rendre();
            } }, "Supprimer") : null),
          perso && edition === b.id ? formulaireBuild(ctx, p, b, changerBuild, () => { edition = null; rendre(); }) : null);
      }),
      builds.some((b) => b.id === "guide") ? null : h("p", { class: "aide" }, "Pas encore de guide enregistré pour ce perso."));
  };
  rendre();
}

function ongletReliques(ctx, p, el) {
  el.append(h("h3", {}, "Reliques"));
  if (p.reliques && p.reliques.length) el.append(blocReliques(p));
  else if (Array.isArray(p.piecesRelevees) && p.piecesRelevees.length) {
    const EMPL = ["Tête", "Mains", "Corps", "Pieds", "Sphère planaire", "Corde de liaison"];
    el.append(h("p", { class: "aide" }, "Relevées sur captures HoYoLAB (set reconnu par l'image de la pièce, stat principale ; sous-stats non relevées)."),
      h("div", { class: "fiche-stats" }, p.piecesRelevees.map((r) => h("div", { class: "fiche-stat" },
        h("span", {}, `${EMPL[r.slot - 1]} · ${r.set}`), h("b", {}, `${r.main.k} ${nb(r.main.v, 1)} · +${r.niveau}${r.rarete && r.rarete < 5 ? ` · ${r.rarete}★` : ""}`)))));
  } else if (p.sansReliques) el.append(h("p", { class: "aide" }, "Aucune relique équipée (captures HoYoLAB)."));
  else el.append(h("p", { class: "aide" }, "Aucune relique importée : place le perso dans la vitrine du jeu, puis importe-la."));
  if (p.sets && p.sets.length) el.append(h("p", {}, h("b", {}, "Sets : "), p.sets.map((s) => `${s.nom} ${s.n}p`).join(" · ")));
}

function ongletTraces(ctx, p, el, changer, g) {
  el.append(h("h3", {}, "Traces"), h("p", { class: "aide" }, "Chargement…"));
  Promise.all([chargerDonneesJeu(), chargerArbres()]).then(([data, arbres]) => {
    const id = String(p.gameId || "") || Object.keys(data.persos).find((k) => norm(data.persos[k].nom) === norm(p.nom));
    vider(el).append(h("h3", {}, "Traces"));
    if (!id) {
      el.append(h("p", { class: "aide" }, "Perso introuvable dans les données du jeu."));
      return;
    }
    const etat = { choix: null };
    const zoneArbre = h("div", {});
    const zoneListe = h("div", {});
    const liste = h("details", { class: "liste-traces-detail" }, h("summary", {}, "Liste détaillée (niveaux, traces, technique)"), zoneListe);
    const rendreArbre = () => {
      if (!arbres[id]) return;
      vider(zoneArbre).append(arbreTraces({ p, id, perso: data.persos[id], pts: arbres[id], g, etat, apres: () => { changer(); rendreArbre(); rendreListe(); } }));
    };
    const rendreListe = () => {
      vider(zoneListe).append(blocNiveauxComp(p, id, data.persos[id], () => { changer(); rendreArbre(); }, g));
      const bloc = blocTraces(p, id, g);
      bloc.addEventListener("change", () => { changer(); rendreArbre(); });
      bloc.addEventListener("click", (e) => { if (e.target.closest("button")) { changer(); rendreArbre(); } });
      zoneListe.append(bloc);
      const tech = (data.persos[id].competences || []).find((c) => c.type === "Maze");
      if (tech) zoneListe.append(blocTechnique(p, id, tech, () => { changer(); rendreArbre(); }, g));
    };
    rendreArbre();
    rendreListe();
    if (!arbres[id]) liste.open = true;
    el.append(zoneArbre, liste);
  });
}

const NOMS_TYPES = { Normal: "ATQ normale", BPSkill: "Compétence", Ultra: "Ultime", Talent: "Talent", ElationDamage: "Comicompétence", MemospriteSkill: "Compétence de mnémesprit", MemospriteTalent: "Talent de mnémesprit" };

/**
 * Niveaux de compétence (traces de compétence du jeu) : ATQ normale 1-6, compétence / ultime / talent /
 * comicompétence 1-10, mnémesprit 1-6. Les eidolons 3 / 5 ajoutent leur bonus par-dessus.
 */
function blocNiveauxComp(p, id, perso, changer, g) {
  const sec = h("section", { class: "bloc-niveaux" }, h("h3", {}, "Niveaux de compétence"),
    h("p", { class: "aide" }, "Niveau de chaque compétence sans le bonus des eidolons (comme sur l'écran Traces du jeu). Par défaut : niveau max. L'import par UID les remplit tout seul."));
  const types = [];
  for (const c of competencesNiveaux(id)) if (!types.some((t) => t.type === c.type)) types.push(c);
  if (!types.length) { sec.append(h("p", { class: "aide" }, "Pas de table de niveaux pour ce perso.")); return sec; }
  const grille = h("div", { class: "grille-niveaux" });
  for (const c of types) {
    const max = NIVEAU_MAX_COMP[c.type] || 10;
    const nom = ((perso && perso.competences) || []).find((x) => String(x.id) === String(c.id));
    const val = p.niveauxComp && Number.isFinite(p.niveauxComp[c.type]) ? p.niveauxComp[c.type] : max;
    const bonus = c.e && (p.eidolon || 0) >= c.e ? c.n || 0 : 0;
    const sel = h("select", { "aria-label": NOMS_TYPES[c.type] || c.type },
      Array.from({ length: max }, (_, i) => h("option", { value: i + 1, selected: i + 1 === val }, `Niv. ${i + 1}${bonus ? ` (+${bonus} → ${i + 1 + bonus})` : ""}`)));
    sel.addEventListener("change", () => {
      p.niveauxComp = { ...(p.niveauxComp || {}), [c.type]: Number(sel.value) };
      changer();
    });
    grille.append(h("label", { class: "champ" }, h("span", { class: "champ-label" }, NOMS_TYPES[c.type] || c.type, nom ? h("small", { class: "aide" }, ` — ${g(nom.nom)}`) : null), sel));
  }
  const tout = (v) => {
    const n = {};
    for (const c of types) n[c.type] = v === "max" ? NIVEAU_MAX_COMP[c.type] || 10 : Math.min(v, NIVEAU_MAX_COMP[c.type] || 10);
    p.niveauxComp = n;
    for (const [i, c] of types.entries()) grille.children[i].querySelector("select").value = String(n[c.type]);
    changer();
  };
  sec.append(grille, h("div", { class: "ligne" }, h("button", { type: "button", class: "btn", onclick: () => tout("max") }, "Tout au max")));
  return sec;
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
    if (!t) { ligne.textContent = trad("Effet non modélisé dans la simulation."); return; }
    const [nomG, regle] = GROUPES_TECH[t.g] || ["", ""];
    const cout = Number.isFinite(t.cout) ? t.cout : 1;
    ligne.textContent = trad(`${nomG} · ${cout} point${cout > 1 ? "s" : ""} de technique · ${regle}.${t.note ? " " + t.note + "." : ""}`);
  }).catch(() => { ligne.textContent = ""; });
  return sec;
}

/** Kit : la revue capacité par capacité (jeu / simulateur) avec les croix ✗. */
function ongletKit(ctx, p, el, changer) {
  const reglages = panneauReglages(p, changer);
  el.append(h("h3", {}, "Kit — jeu et simulateur"), reglages, h("p", { class: "aide" }, "Chargement…"));
  chargerDonneesJeu().then((data) => {
    const id = String(p.gameId || "") || Object.keys(data.persos).find((k) => norm(data.persos[k].nom) === norm(p.nom));
    return chargerFichePerso(id).then((f) => {
      vider(el).append(h("h3", {}, "Kit — jeu et simulateur"), reglages, blocRevue(ctx, f, `perso:${id}:`, { perso: p, sauver: changer }));
    });
  });
}

function ongletEidolons(ctx, p, el, changer, g) {
  el.append(h("h3", {}, "Eidolons"), h("p", { class: "aide" }, "Chargement…"));
  Promise.all([chargerDonneesJeu(), chargerImgsEidolons(), chargerEx()]).then(([data, vrais, exs]) => {
    const id = String(p.gameId || "") || Object.keys(data.persos).find((k) => norm(data.persos[k].nom) === norm(p.nom));
    const c = id ? data.persos[id] : null;
    const ex = id ? exs[id] : null;
    const couv = couvertureDe(p);
    const ciel = h("div", { class: "eclats-boite" });
    const textes = h("ol", { class: "liste-eidolons" });
    const maj = () => {
      const r = p.eidolon ?? 0;
      vider(ciel).append(eclatsEidolons({ p, id, perso: c, g, vrais, ex, apres: () => { maj(); changer(); } }));
      const rangActuel = el.querySelector(".rang-actuel");
      if (rangActuel) rangActuel.textContent = trad(`E${r}`);
      vider(textes).append(...(c ? c.eidolons : []).map((e) => h("li", { class: e.rang <= r ? "actif" : "" },
        h("span", { class: `couv couv-${couv[e.rang] === "exact" ? "ok" : couv[e.rang] === "approché" ? "app" : "non"}`, title: couv[e.rang] }, { exact: "✓", approché: "≈", "non modélisé": "–" }[couv[e.rang]] || "–"),
        " ", id ? h("img", { class: "eido-icone", src: urlJeu(`icon/skill/${id}_rank${e.rang}.png`), alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: (ev) => ev.currentTarget.remove() }) : null,
        h("b", {}, `E${e.rang} ${g(e.nom)}`), " : ", g(e.texte))));
      if (ex) textes.append(h("li", { class: `ex${p.exEidolon === true ? " actif" : ""}` },
        h("span", { class: `couv couv-${id === "1308" ? "ok" : "non"}`, title: id === "1308" ? "exact" : "non modélisé" }, id === "1308" ? "✓" : "–"),
        " ", h("b", {}, `Ex ${ex.nom}`), " (eidolon d'affinité, à part du rang) : ", ex.texte));
    };
    maj();
    vider(el).append(h("h3", {}, "Eidolons"),
      h("p", { class: "aide" }, "Rang actuel : ", h("b", { class: "rang-actuel" }, `E${p.eidolon ?? 0}`), ". Touche un éclat pour choisir le rang (re-touche le dernier pour le retirer)."),
      ciel,
      h("p", { class: "aide" }, "Dans la simulation : ✓ effet exact · ≈ effet chiffré lu dans le texte · – non modélisé."),
      textes);
  });
}
