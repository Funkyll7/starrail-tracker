/**
 * main.js — démarrage, onglets, et le lien entre le compte et le dépôt.
 */

import { rendreHoyolab } from "./ui/hoyolab.js";
import { chargerImages, prechargerImages } from "./ui/images.js";
import { CONFIG } from "./config.js";
import { $, h, vider, toast } from "./core/dom.js";
import { Compte } from "./domain/compte.js";
import { GitHubSync } from "./domain/sync.js";
import { NuageSync } from "./domain/nuage.js";
import { rendrePersonnages } from "./ui/personnages.js";
import { oublierResultats } from "./ui/equipes.js";
import { oublierPredictions } from "./ui/runs.js";
import { choisirEquipe } from "./ui/palier.js";
import { rendreReglages } from "./ui/reglages.js";
import { rendreBase } from "./ui/base.js";
import { rendreSavoir } from "./ui/savoir.js";
import { rendreAccueil, rendreMode, MODES } from "./ui/accueil.js";
import { miseAJour } from "./core/maj.js";
import { installerBandeau, accueillirNouvelleVersion } from "./ui/maj.js";
import { t as trad, EN, changerLangue, langueChargee } from "./core/langue.js";

/** Menu du haut (comme le menu du jeu). Les pages des modes s'ouvrent depuis l'accueil. */
const ONGLETS = {
  accueil: { titre: "Modes", rendre: rendreAccueil },
  personnages: { titre: "Personnages", rendre: rendrePersonnages },
  base: { titre: "Base", rendre: rendreBase },
  savoir: { titre: "Savoir", rendre: rendreSavoir },
  reglages: { titre: "Réglages", rendre: rendreReglages },
  hoyolab: { titre: "Lier HoYoLAB", rendre: rendreHoyolab },
};
const MENU = ["accueil", "personnages", "base"];
const PAGES_MODES = Object.fromEntries(MODES.map((m) => [`mode-${m.id}`, m.id]));
/** Anciennes adresses (?onglet=equipes…) → nouvelles pages. */
const ANCIENS = { compte: ["personnages"], equipes: ["mode-ombre", "equipes"], runs: ["mode-ombre", "runs"], palier: ["mode-ombre", "palier"], top3: ["mode-ombre", "top3"] };

const compte = new Compte();
const sync = new GitHubSync(compte);
// Compte Layrical (Supabase, connexion Discord) : prioritaire dès qu'on est connecté ; sinon synchro GitHub
// (jeton) comme avant, ou rien (tout reste dans le navigateur).
const nuage = new NuageSync(compte);
// Synchro GitHub (jeton) retirée en 1.93.0 : le compte en ligne la remplace ; le code de GitHubSync est gardé.
const SANS_SYNC = { configure: false, planifier() {}, envoyer: () => Promise.resolve(), relire: () => Promise.resolve(false) };
const actif = () => (nuage.configure ? nuage : SANS_SYNC);
const ctx = {
  compte,
  sync,
  nuage,
  /** Onglet « Lier HoYoLAB » : pseudo et UID du compte de jeu une fois lié. */
  majOngletHoyolab() {
    const b = document.querySelector('.onglets button[data-onglet="hoyolab"] .onglet-nom');
    if (!b) return;
    const j = compte.data && compte.data.joueur || {};
    if (j.hoyolab && j.uid) {
      vider(b).append(j.pseudo || "Mon compte", h("small", { class: "onglet-uid" }, `UID ${j.uid}`));
      b.parentElement.title = trad(`${j.pseudo || ""} · UID ${j.uid} — compte HoYoLAB lié`);
    } else {
      b.textContent = trad("Lier HoYoLAB");
      b.parentElement.title = "";
    }
  },
  /** Calage du boss et revue du simulateur (croix ✗) : réservés au compte admin (Funkyll). */
  estAdmin: () => nuage.configure && nuage.admin,
  boss: null,
  ...lireOnglet(),
  aller(onglet, opts = {}) {
    if (ANCIENS[onglet]) {
      opts = { ...opts, sous: opts.sous || ANCIENS[onglet][1] };
      onglet = ANCIENS[onglet][0];
    }
    if (opts.sous === "palier" && opts.equipe) choisirEquipe(opts.equipe);
    ctx.onglet = onglet;
    ctx.sous = opts.sous || null;
    try {
      localStorage.setItem(CONFIG.storage.onglet, JSON.stringify({ onglet, sous: ctx.sous }));
    } catch {
      /* rien */
    }
    history.replaceState(null, "", `?onglet=${onglet}${ctx.sous ? `&sous=${ctx.sous}` : ""}`);
    ctx.rafraichir();
    window.scrollTo(0, 0);
  },
  rafraichir() {
    const o = ONGLETS[ctx.onglet] || PAGES_MODES[ctx.onglet] ? ctx.onglet : "accueil";
    const menu = PAGES_MODES[o] ? "accueil" : o;
    for (const b of document.querySelectorAll(".onglets button")) b.setAttribute("aria-current", b.dataset.onglet === menu ? "page" : "false");
    const mc = $(".menu-compte");
    if (mc) mc.classList.toggle("actif", !MENU.includes(menu));
    // Garder la position de lecture : un nouveau rendu (synchro, fermeture d'une fiche…) ne doit pas
    // ramener en haut de la page. Seul un changement d'onglet (aller) y remonte.
    const y = window.scrollY;
    const vue = $("#vue");
    vue.style.minHeight = `${vue.offsetHeight}px`; // évite que la page rétrécisse pendant le rendu
    vider(vue);
    vue.dataset.page = o;
    if (PAGES_MODES[o]) rendreMode(ctx, vue, PAGES_MODES[o]);
    else ONGLETS[o].rendre(ctx, vue);
    window.scrollTo(0, y);
    requestAnimationFrame(() => { vue.style.minHeight = ""; window.scrollTo(0, y); });
  },
};

function lireOnglet() {
  const q = new URLSearchParams(location.search);
  let onglet = q.get("onglet");
  let sous = q.get("sous");
  if (!onglet) {
    try {
      const m = JSON.parse(localStorage.getItem(CONFIG.storage.onglet) || "null");
      if (m && typeof m === "object") ({ onglet, sous } = m);
    } catch {
      /* ancienne valeur (simple texte) : on repart de l'accueil */
    }
  }
  if (ANCIENS[onglet]) [onglet, sous] = [ANCIENS[onglet][0], sous || ANCIENS[onglet][1] || null];
  if (!ONGLETS[onglet] && !PAGES_MODES[onglet]) onglet = "accueil";
  return { onglet, sous: sous || null };
}

function construireEntete() {
  const nav = $(".onglets");
  vider(nav);
  // Trois liens au menu ; le reste (HoYoLAB, Savoir, Réglages) est rangé sous « Mon compte ».
  const boite = h("div", { class: "menu-compte-liste" });
  const plus = h("details", { class: "menu-compte" },
    h("summary", {}, h("span", { class: "onglet-ico", style: `--ico: url("../img/icones/nav-reglages.webp")`, "aria-hidden": "true" }), h("span", { class: "onglet-nom" }, "Mon compte")), boite);
  document.addEventListener("click", (e) => { if (!plus.contains(e.target)) plus.open = false; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && plus.open) { plus.open = false; plus.firstChild.focus(); } });
  for (const [k, o] of Object.entries(ONGLETS)) {
    (MENU.includes(k) ? nav : boite).append(h("button", { type: "button", dataset: { onglet: k }, onclick: () => { plus.open = false; ctx.aller(k); } },
      h("span", { class: "onglet-ico", style: `--ico: url("../img/icones/nav-${k}.webp")`, "aria-hidden": "true" }), h("span", { class: "onglet-nom" }, o.titre)));
  }
  nav.append(plus);
  const pastille = $("#sync");
  const textes = { off: "local", idle: "dépôt", ok: "à jour", busy: "envoi…", pending: "en attente", attente: "hors ligne", error: "erreur" };
  const afficher = () => {
    const e = nuage.etat;
    pastille.dataset.statut = e.statut;
    pastille.title = trad(e.message || (e.statut === "off" ? "Pas connecté : le compte reste dans ce navigateur." : ""));
    // Connecté : photo de profil Discord (anneau de couleur = état de l'enregistrement) ; sinon le texte d'état.
    const url = nuage.configure && nuage.avatar;
    pastille.classList.toggle("pastille-avatar", Boolean(url));
    if (url) {
      vider(pastille).append(h("img", { src: url, alt: nuage.nom || "Mon compte", referrerpolicy: "no-referrer", onerror: (ev) => { ev.currentTarget.replaceWith(document.createTextNode("compte ✓")); } }));
      pastille.setAttribute("aria-label", `${nuage.nom || "Mon compte"} — ${textes[e.statut] || e.statut}`);
    } else {
      pastille.textContent = trad(nuage.configure && e.statut === "ok" ? "compte ✓" : textes[e.statut] || e.statut);
      pastille.removeAttribute("aria-label");
    }
  };
  for (const s of [sync, nuage]) s.abonner((e) => {
    afficher();
    if (e.statut === "error" && e.message) toast(e.message, "erreur", 6000);
  });
  pastille.addEventListener("click", () => ctx.aller("reglages"));
  $("#marque").addEventListener("click", () => ctx.aller("accueil"));
}

/** Langue choisie : écrite dans le compte (donc retrouvée ailleurs), envoyée si connecté, puis page rechargée. */
async function choisirLangue(l) {
  compte.enregistrerLangue(l);
  const s = actif();
  if (s.configure) await Promise.race([s.envoyer().catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))]); // non parti : renvoyé à la prochaine connexion
  changerLangue(l);
}
/** La langue du compte l'emporte sur celle de ce navigateur. */
function suivreLangueDuCompte() {
  if (compte.langue && compte.langue !== (EN ? "en" : "fr")) changerLangue(compte.langue);
}

/** Bouton EN / FR de l'en-tête : la page se recharge dans l'autre langue. */
function boutonLangue() {
  const autre = EN ? "fr" : "en";
  const titre = EN ? "Passer le site en français" : "Switch the site to English";
  $("#sync").before(h("button", { class: "bouton-langue", type: "button", id: "langue", lang: autre, "aria-label": titre, title: titre, onclick: () => choisirLangue(autre) },
    h("span", { class: EN ? "actif" : "" }, "EN"), h("span", { class: EN ? "" : "actif" }, "FR")));
  if (!EN) document.title = "Layrical — simulateur d'équipes pour Honkai: Star Rail";
}

async function demarrer() {
  await langueChargee;
  construireEntete();
  boutonLangue();
  try {
    const r = await fetch(CONFIG.boss, { cache: "no-cache" });
    ctx.boss = await r.json();
  } catch (e) {
    vider($("#vue")).append(h("p", { class: "alerte" }, `Impossible de charger les données du boss : ${e.message}`));
    return;
  }
  await Promise.all([compte.charger(), chargerImages()]);
  suivreLangueDuCompte();

  // Toute modification locale part vers le dépôt (avec un délai, pour
  // regrouper une rafale de changements en un seul commit).
  compte.abonner((raison) => {
    oublierResultats();
    oublierPredictions();
    if (raison !== "charge" && raison !== "distant") actif().planifier(raison);
    if (raison === "distant") { suivreLangueDuCompte(); ctx.rafraichir(); }
    ctx.majOngletHoyolab();
  });
  ctx.rafraichir();
  ctx.majOngletHoyolab();
  prechargerImages(compte); // icônes et portraits en cache dès que le navigateur est libre

  // Session Supabase existante, ou retour de la connexion Discord : fusion avec le compte en ligne.
  if (await nuage.demarrer()) ctx.rafraichir();

  // Retour sur l'onglet : relire ce que l'autre appareil a pu écrire.
  document.addEventListener("visibilitychange", () => {
    const s = actif();
    if (document.visibilityState === "visible" && s.configure) s.relire().catch(() => {});
    if (document.visibilityState === "hidden" && s.configure && compte.sale) s.envoyer("fermeture de l'onglet", true).catch(() => {});
  });
  window.addEventListener("online", () => {
    const s = actif();
    if (s.configure && compte.sale) s.envoyer("retour du réseau").catch(() => {});
  });

  // Mises à jour du site : service worker + version.json (core/maj.js).
  installerBandeau();
  miseAJour.demarrer().then(() => accueillirNouvelleVersion()).catch(() => {});
}

demarrer();
