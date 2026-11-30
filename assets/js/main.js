/**
 * main.js — démarrage, onglets, et le lien entre le compte et le dépôt.
 */

import { chargerImages } from "./ui/images.js";
import { CONFIG } from "./config.js";
import { $, h, vider, toast } from "./core/dom.js";
import { Compte } from "./domain/compte.js";
import { GitHubSync } from "./domain/sync.js";
import { rendrePersos } from "./ui/persos.js";
import { rendreEquipes, oublierResultats } from "./ui/equipes.js";
import { rendreRuns, oublierPredictions } from "./ui/runs.js";
import { rendrePalier, choisirEquipe } from "./ui/palier.js";
import { rendreReglages } from "./ui/reglages.js";
import { rendreTop3 } from "./ui/top3.js";
import { rendreBase } from "./ui/base.js";
import { miseAJour } from "./core/maj.js";
import { installerBandeau, accueillirNouvelleVersion } from "./ui/maj.js";

const ONGLETS = {
  compte: { titre: "Compte", rendre: rendrePersos },
  equipes: { titre: "Équipes", rendre: rendreEquipes },
  runs: { titre: "Runs", rendre: rendreRuns },
  palier: { titre: "Palier", rendre: rendrePalier },
  top3: { titre: "Top 3", rendre: rendreTop3 },
  base: { titre: "Base", rendre: rendreBase },
  reglages: { titre: "Réglages", rendre: rendreReglages },
};

const compte = new Compte();
const sync = new GitHubSync(compte);
const ctx = {
  compte,
  sync,
  boss: null,
  onglet: lireOnglet(),
  aller(onglet, opts = {}) {
    if (onglet === "palier" && opts.equipe) choisirEquipe(opts.equipe);
    ctx.onglet = onglet;
    try {
      localStorage.setItem(CONFIG.storage.onglet, onglet);
    } catch {
      /* rien */
    }
    history.replaceState(null, "", `?onglet=${onglet}`);
    ctx.rafraichir();
    window.scrollTo({ top: 0 });
  },
  rafraichir() {
    const o = ONGLETS[ctx.onglet] ? ctx.onglet : "compte";
    for (const b of document.querySelectorAll(".onglets button")) b.setAttribute("aria-current", b.dataset.onglet === o ? "page" : "false");
    ONGLETS[o].rendre(ctx, vider($("#vue")));
  },
};

function lireOnglet() {
  const p = new URLSearchParams(location.search).get("onglet");
  if (p && ONGLETS[p]) return p;
  try {
    return localStorage.getItem(CONFIG.storage.onglet) || "compte";
  } catch {
    return "compte";
  }
}

function construireEntete() {
  const nav = $(".onglets");
  vider(nav);
  for (const [k, o] of Object.entries(ONGLETS)) {
    nav.append(h("button", { type: "button", dataset: { onglet: k }, onclick: () => ctx.aller(k) }, o.titre));
  }
  const pastille = $("#sync");
  sync.abonner((e) => {
    const textes = { off: "local", idle: "dépôt", ok: "à jour", busy: "envoi…", pending: "en attente", attente: "hors ligne", error: "erreur" };
    pastille.textContent = textes[e.statut] || e.statut;
    pastille.dataset.statut = e.statut;
    pastille.title = e.message || (e.statut === "off" ? "Pas de jeton : le compte reste dans ce navigateur." : "");
    if (e.statut === "error") toast(e.message, "erreur", 6000);
  });
  pastille.addEventListener("click", () => ctx.aller("reglages"));
}

async function demarrer() {
  construireEntete();
  try {
    const r = await fetch(CONFIG.boss, { cache: "no-cache" });
    ctx.boss = await r.json();
  } catch (e) {
    vider($("#vue")).append(h("p", { class: "alerte" }, `Impossible de charger les données du boss : ${e.message}`));
    return;
  }
  await Promise.all([compte.charger(), chargerImages()]);

  // Toute modification locale part vers le dépôt (avec un délai, pour
  // regrouper une rafale de changements en un seul commit).
  compte.abonner((raison) => {
    oublierResultats();
    oublierPredictions();
    if (raison !== "charge" && raison !== "distant") sync.planifier(raison);
    if (raison === "distant") ctx.rafraichir();
  });
  ctx.rafraichir();

  if (sync.configure) {
    try {
      await sync.relire();
      if (compte.sale) sync.planifier("modifications en attente");
    } catch {
      /* hors ligne : on réessaiera au retour */
    }
  }

  // Retour sur l'onglet : relire ce que l'autre appareil a pu écrire.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && sync.configure) sync.relire().catch(() => {});
    if (document.visibilityState === "hidden" && sync.configure && compte.sale) sync.envoyer("fermeture de l'onglet", true).catch(() => {});
  });
  window.addEventListener("online", () => {
    if (sync.configure && compte.sale) sync.envoyer("retour du réseau").catch(() => {});
  });

  // Mises à jour du site : service worker + version.json (core/maj.js).
  installerBandeau();
  miseAJour.demarrer().then(() => accueillirNouvelleVersion()).catch(() => {});
}

demarrer();
