/**
 * reglages.js — outils de la page Compte : étoiles HoYoLAB, version du site, extension, calage du boss (admin).
 */

import { h, vider, toast, nb, dialogue } from "../core/dom.js";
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
  const noms = { chaos: "Mémoire du chaos", fiction: "Fiction pure", ombre: "Fantômes", arbitrage: "Arbitrage" };
  const bilan = [], erreurs = [];
  let total = 0;
  const voies = {};
  for (const mode of ["chaos", "fiction", "ombre", "arbitrage"]) {
    let n = 0, et = 0, st = 0;
    for (const ancien of [false, true]) {
      try {
        const r = await nuage.hoyolab({ action: "lire", quoi: mode, ancien });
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

/** Navigateur du joueur, pour l'adresse de sa page d'extensions. */
function navigateur() {
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return { nom: "Firefox", page: "about:debugging#/runtime/this-firefox", firefox: true };
  if (/OPR\//.test(ua)) return { nom: /OPRGX|Opera GX/i.test(ua + JSON.stringify((navigator.userAgentData || {}).brands || [])) ? "Opera GX" : "Opera", page: "opera://extensions" };
  if (/Edg\//.test(ua)) return { nom: "Edge", page: "edge://extensions" };
  if (navigator.brave) return { nom: "Brave", page: "brave://extensions" };
  return { nom: "Chrome", page: "chrome://extensions" };
}

/** Fenêtre ouverte au téléchargement : les étapes d'installation pour CE navigateur. */
function popupInstallation(firefox) {
  const nav = firefox ? { nom: "Firefox", page: "about:debugging#/runtime/this-firefox", firefox: true } : navigateur();
  const copier = h("button", { type: "button", class: "btn btn-mini", onclick: async () => {
    try { await navigator.clipboard.writeText(nav.page); copier.textContent = trad("Copié ✓"); } catch { copier.textContent = trad("Copie impossible"); }
  } }, "Copier");
  const etape = (n, titre, ...texte) => h("li", { class: "etape" }, h("span", { class: "etape-num" }, String(n)), h("div", {}, h("b", {}, titre), ...texte));
  const etapes = nav.firefox
    ? [
        etape(1, "Décompresse le fichier", h("p", {}, "Dans un dossier que tu gardes.")),
        etape(2, "Ouvre la page des modules", h("p", {}, "Colle cette adresse dans la barre d'adresse :"), h("div", { class: "adresse" }, h("code", {}, nav.page), copier)),
        etape(3, "Charge le module", h("p", {}, "« Charger un module complémentaire temporaire… », puis choisis le fichier manifest.json du dossier. À refaire à chaque redémarrage de Firefox, en attendant sa publication.")),
        etape(4, "Lie ton compte", h("p", {}, "Connecte-toi sur www.hoyolab.com, puis recharge Layrical : le bouton « Lier avec l'extension » apparaît dans Compte.")),
      ]
    : [
        etape(1, "Décompresse le fichier", h("p", {}, "Dans un dossier que tu gardes (par exemple Documents\\Layrical-extension) : l'extension en a besoin.")),
        etape(2, `Ouvre la page des extensions de ${nav.nom}`, h("p", {}, "Colle cette adresse dans la barre d'adresse :"), h("div", { class: "adresse" }, h("code", {}, nav.page), copier)),
        etape(3, "Active le mode développeur", h("p", {}, "L'interrupteur « Mode développeur », en haut de la page.")),
        etape(4, "Charge l'extension", h("p", {}, "« Charger l'extension non empaquetée », puis choisis le dossier décompressé. " + nav.nom + " indique qu'elle peut lire tes données sur hoyolab.com : c'est son seul rôle.")),
        etape(5, "Lie ton compte", h("p", {}, "Connecte-toi sur www.hoyolab.com, puis recharge Layrical : le bouton « Lier avec l'extension » apparaît dans Compte.")),
      ];
  dialogue("Installer l'extension Layrical", h("div", { class: "popup-installation" },
    h("p", { class: "aide" }, "Le téléchargement a commencé. Ensuite :"),
    h("ol", { class: "etapes" }, etapes)),
    [h("button", { class: "btn btn-primaire", value: "ok" }, "Compris")]);
}

/** Télécharge l'extension du navigateur utilisé et montre comment l'installer. */
export function telechargerExtension(firefox = !!navigateur().firefox) {
  const n = firefox ? "layrical-extension-firefox.zip" : "layrical-extension.zip";
  const a = h("a", { href: `assets/extension/layrical-extension-${firefox ? "firefox" : "chrome"}.zip`, download: n });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => popupInstallation(firefox), 150);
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
