/**
 * reglages.js — outils de la page Compte : étoiles HoYoLAB, version du site, extension, calage du boss (admin).
 */

import { h, vider, toast, nb } from "../core/dom.js";
import { APP_VERSION } from "../config.js";
import { miseAJour, comparerVersions, notesEntre } from "../core/maj.js";
import { listeNotes } from "./maj.js";
import { BUFFS } from "./commun.js";
import { etoilesDepuisHoyolab } from "../domain/performances.js";
import { voiesDesRecords, completerVoies } from "../domain/hoyolab.js";
import { t as trad } from "../core/langue.js";

/**
 * Étoiles obtenues en jeu dans les 4 modes (saison en cours et précédente) via HoYoLAB → compte.data.jeu.
 * Renvoie un résumé lisible ; un mode qui échoue n'empêche pas les autres.
 */
export async function importerEtoilesJeu(nuage, compte) {
  const lire = (f) => fetch(f).then((x) => x.json());
  const [chaos, fiction, ombre, arbitrage] = await Promise.all(["chaos", "fiction", "ombre", "arbitrage"].map((m) => lire(`data/modes/${m}.json`).catch(() => [])));
  const saisons = { chaos, fiction, ombre, arbitrage };
  const noms = { chaos: "Mémoire du Chaos", fiction: "Pure fiction", ombre: "Fantômes", arbitrage: "Arbitre de l'instable" };
  const bilan = [], erreurs = [];
  let total = 0;
  const voies = {};
  // Les quatre modes en même temps (dans un mode, une saison après l'autre) ; une demande refusée est refaite seule, à son tour.
  const demander = (quoi, ancien) => nuage.hoyolab({ action: "lire", quoi, ancien });
  const lus = Object.fromEntries(Object.keys(saisons).map((mode) => {
    const cours = demander(mode, false).catch(() => null);
    return [mode, [cours, cours.then(() => demander(mode, true)).catch(() => null)]];
  }));
  for (const mode of ["chaos", "fiction", "ombre", "arbitrage"]) {
    let n = 0, et = 0, st = 0;
    for (const ancien of [false, true]) {
      try {
        const r = (await lus[mode][+ancien]) || (await demander(mode, ancien));
        voiesDesRecords(r.data, voies); // eidolons des Voies jouées dans les records
        const entrees = etoilesDepuisHoyolab(mode, r.data, saisons[mode]);
        // Trace courte de la réponse (sans aucun identifiant) : permet de voir dans un export pourquoi une étoile manque.
        if (!ancien && r.data) (compte.data.jeuLu ||= {})[mode] = { extra: r.data.extra_star_num ?? null, etages: (r.data.all_floor_detail || []).slice(0, 3)
          .map((f) => ({ id: f.maze_id, etoiles: f.star_num, extra: f.extra_star_num ?? null, tierce: f.is_tierce ?? null, cycles: f.round_num ?? null, noeuds: Object.keys(f).filter((k) => /node|tierce/.test(k)) })) };
        n += compte.enregistrerEtoilesJeu(entrees);
        if (!ancien) { et = entrees.reduce((s, e) => s + (e.val.etoiles || 0), 0); st = entrees.reduce((s, e) => s + (e.val.extra || 0), 0); }
      } catch (e) { if (!ancien) erreurs.push(`${noms[mode]} : ${e.message}`); }
    }
    total += n;
    if (n) bilan.push(`${noms[mode]} ${et}★${st ? " + ✦" : ""}`);
  }
  const fiches = completerVoies(compte.personnages, voies);
  if (fiches.length) compte.enregistrerPersos(fiches, `persos liés (${fiches.map((p) => p.nom).join(", ")})`);
  return { total, texte: `${total} niveaux mis à jour${bilan.length ? ` (saison en cours : ${bilan.join(", ")})` : ""}.${erreurs.length ? ` Non lus : ${erreurs.join(" · ")}` : ""}` };
}

/** Carte « Version du site » : version installée, vérification, historique. */
export function carteVersion() {
  const etat = h("p", { class: "aide" });
  const hist = h("div", {}, h("p", { class: "aide" }, "Chargement de l'historique…"));
  const bouton = h("button", { class: "btn btn-primaire", type: "button" }, "Vérifier les mises à jour");
  const appliquer = h("button", { class: "btn btn-primaire", type: "button", hidden: true, onclick: () => miseAJour.appliquer() }, "Mettre à jour");

  const rendre = () => {
    const v = miseAJour.versionDistante;
    if (miseAJour.disponible) {
      etat.textContent = trad(v && comparerVersions(v, APP_VERSION) > 0 ? `Version ${v} disponible.` : "Une nouvelle version du site est prête.");
      appliquer.hidden = false;
    } else {
      etat.textContent = trad(v ? "Tu as la dernière version." : "Version en ligne inconnue (hors ligne ?).");
      appliquer.hidden = true;
    }
    if (miseAJour.distante) {
      vider(hist);
      hist.append(h("details", {}, h("summary", {}, "Historique des nouveautés"), listeNotes(notesEntre(miseAJour.distante, null))));
    }
  };
  bouton.addEventListener("click", async () => {
    bouton.disabled = true;
    bouton.textContent = trad("Vérification…");
    const dispo = await miseAJour.verifier();
    bouton.disabled = false;
    bouton.textContent = trad("Vérifier les mises à jour");
    rendre();
    toast(dispo ? "Une mise à jour est disponible." : miseAJour.versionDistante ? "Déjà à jour." : "Impossible de joindre le site (hors ligne ?).", dispo ? "ok" : "info");
  });
  const carte = h("section", { class: "carte" },
    h("h3", {}, `Version ${APP_VERSION}`),
    etat,
    h("div", { class: "ligne" }, bouton, appliquer),
    hist);
  // Se tient à jour tant que la carte est affichée.
  const fin = miseAJour.surChangement(() => (carte.isConnected ? rendre() : fin()));
  rendre();
  if (!miseAJour.distante) miseAJour.verifier().then(rendre);
  return carte;
}

/** Message au pont de l'extension Layrical (extension/pont.js) ; réponse ou erreur après 20 s. */
export function demanderExtension(msg) {
  const id = Math.random().toString(36).slice(2);
  return new Promise((ok, ko) => {
    const fin = setTimeout(() => { window.removeEventListener("message", ecoute); ko(new Error("L'extension ne répond pas.")); }, 20000);
    function ecoute(ev) {
      if (ev.source !== window || !ev.data || ev.data.source !== "layrical-ext" || ev.data.id !== id) return;
      clearTimeout(fin); window.removeEventListener("message", ecoute); ok(ev.data);
    }
    window.addEventListener("message", ecoute);
    window.postMessage({ source: "layrical-site", id, ...msg }, location.origin);
  });
}

/** Boss simulé et runs réelles : réservé au compte admin. */
export function carteBoss({ boss }) {
  return h("section", { class: "carte carte-large" },
    h("h2", {}, `Boss simulé : ${boss.boss}`),
    h("p", { class: "aide" }, `${boss.mode} · ${boss.cycle} · Nœud ${boss.noeud}, difficulté ${boss.difficulte}. Score : ${boss.score.formule}.`),
    h("details", {}, h("summary", {}, "Mécaniques modélisées"), h("ul", {}, boss.mecaniques.map((m) => h("li", {}, m)))),
    h("h3", {}, "Calage sur tes runs réelles"),
    h("p", { class: "aide" }, boss.calage.note),
    h("div", { class: "table-defile" },
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ["Date", "Équipe", "Bonus", "Score", "AV", "Note"].map((t) => h("th", {}, t)))),
        h("tbody", {}, boss.runsReelles.map((r) =>
          h("tr", {}, h("td", {}, r.date), h("td", {}, r.equipe.join(" · ")), h("td", {}, BUFFS[r.buff]), h("td", {}, nb(r.score)), h("td", {}, nb(r.av)), h("td", {}, r.note || "")))))));
}
