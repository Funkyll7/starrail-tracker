/**
 * savoir.js — page « Savoir » : tout ce que le site sait du jeu, vérifiable ligne par ligne.
 * Sous-onglets : Mécaniques (règles générales), Bestiaire (boss et ennemis), Kits (persos),
 * Mes croix (tout ce qui a été marqué ✗ faux).
 */

import { h, vider } from "../core/dom.js";
import { blocRevue, chargerFicheEnnemi, chargerFicheMode, chargerFichePerso, chargerIndexRevue, chargerMecaniques, nbCroix } from "./revue.js";
import { imgPerso } from "./images.js";
import { t as trad } from "../core/langue.js";

const SOUS = [["mecaniques", "Mécaniques du jeu"], ["modes", "Modes de jeu"], ["bestiaire", "Bestiaire"], ["kits", "Kits des persos"], ["croix", "Mes croix ✗"]];

export function rendreSavoir(ctx, vue) {
  // « Mes croix ✗ » (revue du simulateur) : réservé au compte admin.
  const admin = ctx.estAdmin ? ctx.estAdmin() : false;
  const onglets = admin ? SOUS : SOUS.filter(([k]) => k !== "croix");
  const sous = onglets.some(([k]) => k === ctx.sous) ? ctx.sous : "mecaniques";
  const corps = h("div", { class: "savoir-corps" });
  vue.append(
    h("div", { class: "page-entete" }, h("h2", {}, "Savoir"),
      h("p", { class: "aide" }, admin ? "Ce que le jeu fait, ce que le simulateur fait. Une croix ✗ sur une ligne = c'est faux, à corriger." : "Ce que le jeu fait, et ce que le simulateur fait.")),
    h("div", { class: "segment savoir-sous", role: "tablist" }, onglets.map(([k, t]) => h("button", { type: "button", "aria-selected": String(k === sous), onclick: () => ctx.aller("savoir", { sous: k }) }, t))),
    corps);
  corps.append(h("p", { class: "aide" }, "Chargement…"));
  chargerIndexRevue().then((idx) => {
    vider(corps);
    if (sous === "mecaniques") return chargerMecaniques().then((f) => corps.append(blocRevue(ctx, f, "meca:")));
    if (sous === "modes") {
      corps.append(h("p", { class: "aide" }, "Règles de chaque mode (saison actuelle et précédente) : cycles, score, buffs de saison, bonus à choisir, ennemis."));
      return liste(ctx, corps, idx.modes || [], chargerFicheMode, "mode:");
    }
    if (sous === "bestiaire") return bestiaire(ctx, corps, idx);
    if (sous === "kits") return kits(ctx, corps, idx);
    return croix(ctx, corps, idx);
  });
}

/** Liste dépliable : chaque entrée ouvre sa fiche sur place. */
function liste(ctx, corps, entrees, chargerFiche, prefixe, vignette, editDe = null) {
  const recherche = h("input", { type: "search", placeholder: "Chercher…", class: "savoir-recherche" });
  const zone = h("div", { class: "savoir-liste" });
  const rendre = () => {
    const q = recherche.value.trim().toLowerCase();
    vider(zone);
    let groupe = null;
    for (const e of entrees.filter((x) => !q || (`${x.nom} ${trad(x.nom)} ${x.groupe || ""}`).toLowerCase().includes(q))) {
      if (e.groupe && e.groupe !== groupe) zone.append(h("h3", { class: "savoir-groupe" }, (groupe = e.groupe)));
      const n = nbCroix(ctx.compte, `${prefixe}${e.id}:`);
      const det = h("details", { class: "savoir-entree" },
        h("summary", {}, vignette ? vignette(e) : null, h("b", {}, e.nom), e.sous ? h("small", { class: "aide" }, " " + e.sous) : null,
          n ? h("span", { class: "revue-nb-croix" }, `✗ ${n}`) : null));
      det.addEventListener("toggle", () => {
        if (!det.open || det.dataset.charge) return;
        det.dataset.charge = "1";
        chargerFiche(e.id).then((f) => det.append(blocRevue(ctx, f, `${prefixe}${e.id}:`, editDe ? editDe(e) : null)));
      });
      zone.append(det);
    }
  };
  recherche.addEventListener("input", rendre);
  rendre();
  corps.append(recherche, zone);
}

function bestiaire(ctx, corps, idx) {
  corps.append(h("p", { class: "aide" }, "Boss et ennemis des modes (saisons en cours et récentes) : chaque capacité telle que le jeu la décrit, et ce que le simulateur en fait."));
  liste(ctx, corps, idx.ennemis || [], chargerFicheEnnemi, "ennemi:");
}

const norm = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Perso du compte qui correspond à une fiche (id du jeu, sinon nom). */
function persoDe(ctx, e) {
  const l = ctx.compte.listePersos();
  return l.find((x) => String(x.gameId) === String(e.id)) || l.find((x) => norm(x.nom) === norm(e.nom)) || null;
}

function kits(ctx, corps, idx) {
  const entrees = (idx.persos || []).map((p) => ({ ...p, groupe: persoDe(ctx, p) ? "Dans ton compte" : "Autres" }))
    .sort((a, b) => (a.groupe === b.groupe ? trad(a.nom).localeCompare(trad(b.nom)) : a.groupe === "Dans ton compte" ? -1 : 1));
  liste(ctx, corps, entrees, chargerFichePerso, "perso:", (e) => {
    const p = persoDe(ctx, e);
    return p ? imgPerso(p, "icon", "savoir-vignette") : null;
  }, (e) => {
    const p = persoDe(ctx, e);
    return p ? { perso: p, sauver: () => ctx.compte.enregistrerPerso(p) } : null;
  });
}

function croix(ctx, corps, idx) {
  const toutes = ctx.compte.listeSignalements();
  if (!toutes.length) {
    corps.append(h("p", { class: "aide" }, "Aucune croix pour l'instant."));
    return;
  }
  const nom = (cle) => {
    const [type, id] = cle.split(":");
    if (type === "perso") return (idx.persos.find((p) => String(p.id) === id) || {}).nom || id;
    if (type === "mode") return ((idx.modes || []).find((p) => p.id === id) || {}).nom || id;
    if (type === "ennemi") return (idx.ennemis.find((p) => String(p.id) === id) || {}).nom || id;
    return "Mécaniques";
  };
  corps.append(h("p", { class: "aide" }, `${toutes.length} ligne(s) marquée(s) fausse(s). Je les reprends une par une pour corriger le simulateur.`),
    h("ul", { class: "savoir-croix" }, toutes.sort((a, b) => a.cle.localeCompare(b.cle)).map((s) => h("li", {},
      h("span", { class: "revue-croix on" }, "✗"), " ", h("b", {}, nom(s.cle)), " — ", h("code", {}, s.cle.split(":").slice(-1)[0]),
      s.note ? h("span", {}, " : " + s.note) : null,
      h("button", { type: "button", class: "btn-mini", onclick: () => { ctx.compte.signaler(s.cle, false); ctx.aller("savoir", { sous: "croix" }); } }, "retirer")))));
}
