/**
 * main.js — démarrage, onglets, et le lien entre le compte et le dépôt.
 */

import { chargerImages, imagesDAvance } from "./ui/images.js";
import { pagePrete, partir, enArrierePlan, suspendre } from "./ui/chargement.js";
import { CONFIG } from "./config.js";
import { h, vider, toast } from "./core/dom.js";
import { Compte } from "./domain/compte.js";
import { GitHubSync } from "./domain/sync.js";
import { NuageSync } from "./domain/nuage.js";
import { A, el, esc, ferme, montrerVue, pilules, surClic, tait } from "./ui/coque.js";
import { rendreCombats, bande } from "./ui/combats.js";
import { rendrePersonnages, ouvrirPerso } from "./ui/personnages.js";
import { rendreInfos } from "./ui/infos.js";
import { rendreTierlist } from "./ui/tierlist.js";
import { rendrePulls, bandePulls } from "./ui/pulls.js";
import { rendreClassement } from "./ui/classement.js";
import { rendreCompte, quitterCompte, connexion, photo } from "./ui/moncompte.js";
import { brancherNotes, enCalcul, gesteNotes, reprendreNotes } from "./ui/note.js";
import { reprendreLien, releverVoie, voiesEnCours, motVoies } from "./ui/liaison.js";
import { rendreOmbre } from "./ui/ombre.js";
import { oublierRecherches, enCours as rechercheEnCours, rechercheFaite } from "./ui/recherche.js";
import { oublierResultats } from "./ui/equipes.js";
import { oublierPredictions } from "./ui/runs.js";
import { choisirEquipe } from "./ui/palier.js";
import { miseAJour } from "./core/maj.js";
import { calculEnCours } from "./domain/calcul.js";
import { installerBandeau, accueillirNouvelleVersion } from "./ui/maj.js";
import { t as trad, EN, changerLangue, langueChargee, dictionnaire } from "./core/langue.js";

/** Les entrées du menu, et la première adresse de chacune. */
const MENU = [["accueil", "Combats", "accueil"], ["personnages", "Personnages", "personnages"], ["pulls", "Pulls", "pulls"], ["tierlist", "Tier list", "tierlist"], ["classement", "Classement", "classement"], ["base", "Infos du jeu", "base"], ["reglages", "Compte", "reglages"]];
const MODES = { "mode-chaos": "chaos", "mode-fiction": "fiction", "mode-ombre": "ombre", "mode-arbitrage": "arbitrage" };
/** Pages sans onglet sur téléphone. */
const BAS = new Set(["pulls", "tierlist", "classement"]);
/** Adresse → page de la coque. */
const PAGE = { accueil: "combats", personnages: "personnages", pulls: "pulls", tierlist: "tierlist", classement: "classement", base: "infos", savoir: "infos", reglages: "compte", hoyolab: "compte" };
const SUIVI = ["equipes", "palier", "top3", "runs"];
/** Anciennes adresses (?onglet=equipes…) → nouvelles pages. */
const ANCIENS = { compte: ["personnages"], equipes: ["mode-ombre", "equipes"], runs: ["mode-ombre", "runs"], palier: ["mode-ombre", "palier"], top3: ["mode-ombre", "top3"] };

const compte = new Compte();
const sync = new GitHubSync(compte);
// Compte Layrical (Supabase, connexion Discord ou Google) : prioritaire dès qu'on est connecté ; sinon synchro GitHub
// (jeton) comme avant, ou rien (tout reste dans le navigateur).
const nuage = new NuageSync(compte);
// Synchro GitHub (jeton) retirée en 1.93.0 : le compte en ligne la remplace ; le code de GitHubSync est gardé.
const SANS_SYNC = { configure: false, planifier() {}, envoyer: () => Promise.resolve(), relire: () => Promise.resolve(false) };
const actif = () => (nuage.configure ? nuage : SANS_SYNC);
const ctx = {
  compte,
  sync,
  nuage,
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
    ctx.situer(onglet, opts.sous || null);
    ferme();
    tait();
    ctx.rafraichir(true);
  },
  /** Retient l'adresse affichée, sans redessiner. */
  situer(onglet, sous = null) {
    ctx.onglet = onglet;
    ctx.sous = sous;
    A.racine = onglet === "accueil";
    try { localStorage.setItem(CONFIG.storage.onglet, JSON.stringify({ onglet, sous })); } catch { /* rien */ }
    history.replaceState(history.state, "", `?onglet=${onglet}${sous ? `&sous=${sous}` : ""}`);
    menu();
  },
  entete: () => entete(),
  /** Recherche, calcul ou saisie en cours : pas le moment de changer les personnages sous les yeux du joueur. Les notes, elles, se calculent sur une copie. */
  occupe() {
    const r = rechercheEnCours(), x = document.activeElement;
    return (calculEnCours() && !enCalcul()) || !!(r && !r.fin && !r.erreur) || !!document.querySelector("dialog[open] :is(input, textarea, select)") || !!(x && x.matches("input, textarea, select, [contenteditable]"));
  },
  chercheFaite: rechercheFaite,
  ouvrirPerso(id) { ctx.situer("personnages"); ouvrirPerso(ctx, id); },
  changerLangue: () => choisirLangue(EN ? "fr" : "en"),
  /** `neuf` : on arrive sur la page (sinon on la redessine sur place, défilement gardé). */
  rafraichir(neuf = false) {
    if (neuf) suspendre();
    const mode = MODES[ctx.onglet], suivi = ctx.onglet === "mode-ombre" && SUIVI.includes(ctx.sous), avant = A.page;
    A.racine = ctx.onglet === "accueil"; // aussi quand le site s'ouvre directement sur une page
    A.page = suivi ? "ombre" : mode ? "combats" : PAGE[ctx.onglet] || "combats";
    if (A.page !== "compte") quitterCompte();
    entete();
    menu();
    bandePulls(ctx);
    if (A.page === "combats") return rendreCombats(ctx, mode, !neuf);
    else if (A.page === "personnages") rendrePersonnages(ctx, !neuf);
    else if (A.page === "compte") rendreCompte(ctx, !neuf);
    else if (A.page === "infos") rendreInfos(ctx, !neuf);
    else if (A.page === "tierlist") rendreTierlist(!neuf);
    else if (A.page === "pulls") rendrePulls(ctx, !neuf);
    else if (A.page === "classement") rendreClassement(ctx, !neuf);
    else {
      const vue = el("vue"), y = vue.scrollTop;
      montrerVue();
      vider(vue);
      vue.dataset.page = A.page;
      rendreOmbre(ctx, vue);
      const remettre = () => { vue.scrollTop = neuf || avant !== A.page ? 0 : y; };
      remettre();
      requestAnimationFrame(remettre);
    }
    bande();
  },
};
A.adresse = () => ctx.situer(ctx.onglet, ctx.sous);
A.accueil = () => ctx.aller(A.page === "ombre" ? "mode-ombre" : "accueil");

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
  if (!PAGE[onglet] && !MODES[onglet]) onglet = "accueil";
  return { onglet, sous: sous || null };
}

function entete() {
  const e = nuage.etat.statut, on = nuage.configure;
  const mot = on ? { error: "Pas enregistré", attente: "Hors ligne", busy: "Envoi…" }[e] || "Connecté" : e === "busy" ? "Connexion…" : "Se connecter";
  const nom = compte.joueur?.pseudo || nuage.nom.split("@")[0], ok = mot === "Connecté", lit = ok && motVoies();
  const x = `<button data-lo><img src="assets/img/favicon.svg" alt="">Layrical</button><button data-l aria-label="${EN ? "Passer le site en français" : "Switch the site to English"}">${EN ? "<b>EN</b><s>FR</s>" : "<s>EN</s><b>FR</b>"}</button><button data-co ${on ? `aria-label="${trad("Compte")}, ${lit || trad(mot)}"` : `class="cxb"`} data-statut="${esc(e)}" title="${esc(trad(nuage.etat.message || ""))}">${on ? `<span${ok && !lit ? ` class="nom"` : ""}>${lit ? lit : ok ? esc(nom) : trad(mot)}</span>${photo(ctx)}` : trad(mot)}</button>`;
  if (el("haut").innerHTML !== x) el("haut").innerHTML = x;
}
function menu() {
  // Téléphone : quatre onglets, cinq se touchent à 360 px. La tier list, les pulls et le classement s'y ouvrent depuis Infos du jeu.
  const p = PAGE[ctx.onglet] || "combats", k = !A.pc && BAS.has(p) ? "infos" : p, cle = `${k}${A.pc}`, x = MENU.filter(([o]) => A.pc || !BAS.has(o)).map(([o, nom, ico]) => `<button data-na="${o}" aria-current="${PAGE[o] === k}"><i class="mi" style="--i:url(${new URL(`assets/img/icones/nav-${ico}.webp`, document.baseURI)})"></i>${trad(nom)}</button>`).join("");
  if (el("nav").dataset.k === cle) return;
  el("nav").dataset.k = cle;
  el("nav").innerHTML = x;
  pilules(el("lay"));
}
surClic((b, d) => {
  if (gesteNotes(ctx, d)) return true;
  if (d.na) ctx.aller(d.na === "accueil" && A.page !== "combats" ? `mode-${ctx.dernierMode || "chaos"}` : d.na);
  else if ("lo" in d && b.closest("#haut")) ctx.aller("accueil");
  else if ("l" in d && b.closest("#haut")) ctx.changerLangue();
  else if ("co" in d) { if (nuage.configure) ctx.aller("reglages"); else connexion(ctx); }
  else return false;
  return true;
});
for (const s of [sync, nuage]) s.abonner((e) => {
  entete();
  if (e.statut === "error" && e.message) toast(e.message, "erreur", 6000);
});

/** Langue choisie : écrite dans le compte (donc retrouvée ailleurs) et page rechargée ; l'envoi en ligne se fait au rechargement (compte.sale). */
function choisirLangue(l) {
  compte.enregistrerLangue(l);
  changerLangue(l);
}
/** La langue du compte l'emporte sur celle de ce navigateur. */
function suivreLangueDuCompte() {
  if (compte.langue && compte.langue !== (EN ? "en" : "fr")) changerLangue(compte.langue);
}

/** Grand écran : contenu en colonnes ; sinon, une seule colonne. */
const large = matchMedia("(min-width: 900px)");
function taille() {
  A.pc = large.matches;
  el("lay").classList.toggle("pc", A.pc);
  // Page Personnages. Chaque colonne a sa part de l'écran, plus la place que l'illustration (aussi large que haute) laisse libre : 60 % à gauche, 40 % à droite.
  const l = innerWidth, h = innerHeight, g = Math.max(0.175 * l, 296), d = Math.max(0.194 * l, 328), libre = Math.max(0, l - g - d - Math.max(h - 64, 0.45 * l)), G = Math.min(g + 0.6 * libre, 0.3 * l), R = Math.max(d, Math.min(d + 0.4 * libre, 0.24 * l));
  // Le contenu suit la largeur (1 sur 1 920 px), sans devenir trop petit pour être lu ni trop grand pour la hauteur.
  const z = Math.max(0.88, Math.min(l / 1920, Math.max(1, h / 800))), x = { "--pg": `${G}px`, "--pd": `${R}px`, "--z": z, "--zd": Math.max(z, Math.min(z * Math.sqrt(R / d), h / 800)) };
  for (const k in x) el("lay").style.setProperty(k, x[k]);
}

async function demarrer() {
  await compte.charger(); brancherNotes(compte); // avant toute attente : un clic sur la langue enregistrerait sinon un compte vide
  await langueChargee;
  if (!EN) document.title = "Layrical — simulateur d'équipes pour Honkai: Star Rail";
  taille();
  entete();
  menu();
  dictionnaire("textes");
  const images = chargerImages();
  try {
    const r = await fetch(CONFIG.boss, { cache: "no-cache" });
    ctx.boss = await r.json();
  } catch (e) {
    montrerVue(); vider(el("vue")).append(h("p", { class: "alerte" }, `Impossible de charger les données du boss : ${e.message}`));
    partir();
    return;
  }
  await images;
  suivreLangueDuCompte();

  // Toute modification locale part vers le dépôt (avec un délai, pour
  // regrouper une rafale de changements en un seul commit).
  compte.abonner((raison) => {
    // Une recherche ne vaut plus rien dès que les personnages ou les cônes changent (pas pour des étoiles ou une langue).
    if (/perso|cône|import|distant|doublon|ajout|suppression/.test(raison) && !/équipe|run/.test(raison)) oublierRecherches();
    oublierResultats();
    oublierPredictions();
    if (raison !== "charge" && raison !== "distant") actif().planifier(raison);
    if (raison === "distant") { suivreLangueDuCompte(); ctx.rafraichir(); }
  });
  const premiere = ctx.rafraichir(true);
  addEventListener("resize", taille);
  large.addEventListener("change", () => { taille(); ferme(); ctx.rafraichir(true); });
  Promise.resolve(premiere).catch(() => {}).then(pagePrete).then(() => imagesDAvance(compte)).then(enArrierePlan).catch(() => {});

  // Session Supabase existante, ou retour de la connexion : fusion avec le compte en ligne.
  if (await nuage.demarrer()) { ctx.rafraichir(); reprendreLien(ctx); }
  reprendreNotes(ctx).catch(() => {}); // hors ligne : à la prochaine ouverture
  const voie = () => releverVoie(ctx).then((n) => { if (n) ctx.rafraichir(); }).catch(() => {}); // HoYoLAB muet : le prochain passage réessaie
  voie();

  // Retour sur l'onglet : relire ce que l'autre appareil a pu écrire.
  document.addEventListener("visibilitychange", () => {
    const s = actif();
    if (document.visibilityState === "visible" && s.configure) s.relire().catch(() => {}).then(voie);
    if (document.visibilityState === "hidden" && s.configure && compte.sale) s.envoyer("fermeture de l'onglet", true).catch(() => {});
  });
  window.addEventListener("online", () => {
    const s = actif();
    if (s.configure && compte.sale) s.envoyer("retour du réseau").catch(() => {});
  });

  // Mises à jour du site : service worker + version.json (core/maj.js).
  installerBandeau();
  // Une recherche en cours ou un résultat obtenu depuis l'ouverture (perdu au changement de version) retiennent la mise à jour : elle se fera à la prochaine ouverture.
  miseAJour.automatique(() => ctx.occupe() || !!enCalcul() || voiesEnCours() || rechercheFaite() || !!document.querySelector("dialog[open]"));
  miseAJour.demarrer().then(() => accueillirNouvelleVersion()).catch(() => {});
}

demarrer().catch((e) => { partir(); throw e; });
