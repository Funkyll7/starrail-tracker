/**
 * reglages.js — onglet « Réglages » : dépôt GitHub, sauvegardes, calage du boss, version du site.
 */

import { h, vider, remplir, toast, nb } from "../core/dom.js";
import { CONFIG, APP_VERSION } from "../config.js";
import { miseAJour, comparerVersions, notesEntre } from "../core/maj.js";
import { listeNotes } from "./maj.js";
import { BUFFS } from "./commun.js";

/** Carte « Version du site » : version installée, vérification, historique. */
function carteVersion() {
  const etat = h("p", { class: "aide" });
  const hist = h("div", {}, h("p", { class: "aide" }, "Chargement de l'historique…"));
  const bouton = h("button", { class: "btn", type: "button" }, "Vérifier les mises à jour");
  const appliquer = h("button", { class: "btn btn-primaire", type: "button", hidden: true, onclick: () => miseAJour.appliquer() }, "Mettre à jour");

  const rendre = () => {
    const v = miseAJour.versionDistante;
    if (miseAJour.disponible) {
      etat.textContent = v && comparerVersions(v, APP_VERSION) > 0 ? `Version ${v} disponible.` : "Une nouvelle version du site est prête.";
      appliquer.hidden = false;
    } else {
      etat.textContent = v ? "Tu as la dernière version." : "Version en ligne inconnue (hors ligne ?).";
      appliquer.hidden = true;
    }
    if (miseAJour.distante) {
      vider(hist);
      hist.append(h("details", {}, h("summary", {}, "Historique des nouveautés"), listeNotes(notesEntre(miseAJour.distante, null))));
    }
  };
  bouton.addEventListener("click", async () => {
    bouton.disabled = true;
    bouton.textContent = "Vérification…";
    const dispo = await miseAJour.verifier();
    bouton.disabled = false;
    bouton.textContent = "Vérifier les mises à jour";
    rendre();
    toast(dispo ? "Une mise à jour est disponible." : miseAJour.versionDistante ? "Déjà à jour." : "Impossible de joindre le site (hors ligne ?).", dispo ? "ok" : "info");
  });
  const carte = h("section", { class: "carte" },
    h("h2", {}, "Version du site"),
    h("p", { class: "maj-version" }, h("strong", {}, APP_VERSION), h("span", { class: "aide" }, "installée dans ce navigateur")),
    etat,
    h("div", { class: "ligne" }, bouton, appliquer),
    hist);
  // Se tient à jour tant que la carte est affichée.
  const fin = miseAJour.surChangement(() => (carte.isConnected ? rendre() : fin()));
  rendre();
  if (!miseAJour.distante) miseAJour.verifier().then(rendre);
  return carte;
}

const AFFICHER_GITHUB = false;

/** Carte « Mon compte Layrical » : connexion Discord (Supabase), compte retrouvé sur tous les appareils. */
function carteCompte(ctx) {
  const { nuage, compte } = ctx;
  if (!nuage) return null;
  const connecte = nuage.configure;
  const btnDiscord = h("button", { class: "btn btn-primaire", type: "button", onclick: async () => {
    btnDiscord.disabled = true;
    try { await nuage.connecter("discord"); } catch (e) { toast(`Connexion impossible : ${e.message}`, "erreur", 6000); btnDiscord.disabled = false; }
  } }, "Se connecter avec Discord");
  const btnSortir = h("button", { class: "btn", type: "button", onclick: async () => {
    await nuage.deconnecter();
    toast("Déconnecté : le compte reste dans ce navigateur.", "info");
    ctx.rafraichir();
  } }, "Se déconnecter");
  return h("section", { class: "carte" },
    h("h2", {}, "Mon compte Layrical", h("span", { class: `etat-pastille ${connecte ? "ok" : ""}` }, connecte ? "Connecté" : "Non connecté")),
    connecte
      ? h("div", {},
          h("p", {}, `Connecté${nuage.nom ? ` en tant que ${nuage.nom}` : ""}. ${compte.sale ? "Des modifications attendent l'envoi." : "Tout est enregistré dans ton compte."}`),
          h("p", { class: "aide" }, "Tes persos, équipes et runs te suivent sur tous tes appareils : connecte-toi avec le même compte Discord."),
          h("div", { class: "ligne" }, btnSortir))
      : h("div", {},
          h("p", { class: "aide" }, "Connecte-toi pour retrouver ton compte (persos, équipes, runs) sur ton téléphone et ton PC. Ce qui est déjà dans ce navigateur est gardé et envoyé à la première connexion."),
          h("div", { class: "ligne" }, btnDiscord)));
}

export function rendreReglages(ctx, racine) {
  const { compte, sync, boss } = ctx;
  vider(racine);
  const { owner, repo, branch, path } = CONFIG.github;
  const jeton = h("input", { type: "password", placeholder: "github_pat_…", autocomplete: "off", spellcheck: false });

  const connecter = async () => {
    try {
      await sync.connecter(jeton.value);
      toast("Dépôt connecté.", "ok");
      ctx.rafraichir();
    } catch (e) {
      toast(e.message, "erreur", 6000);
    }
  };

  const exporter = () => {
    const blob = new Blob([`${JSON.stringify(compte.versExport("export navigateur"), null, 1)}\n`], { type: "application/json" });
    const a = h("a", { href: URL.createObjectURL(blob), download: "compte.json" });
    document.body.append(a);
    a.click();
    a.remove();
  };

  const importer = (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    f.text().then((t) => {
      try {
        compte.adopter(JSON.parse(t));
        compte.modifier("import d'un fichier");
        toast("Fichier fusionné avec le compte.", "ok");
        ctx.rafraichir();
      } catch (e) {
        toast(`Fichier illisible : ${e.message}`, "erreur");
      }
    });
  };

  const viderCache = () => {
    if (!confirm("Oublier la copie locale du compte dans CE navigateur ? Le dépôt n'est pas touché ; ce qui n'a pas été envoyé sera perdu.")) return;
    try {
      localStorage.removeItem(CONFIG.storage.compte);
      localStorage.removeItem(CONFIG.storage.sale);
    } catch {
      /* rien */
    }
    location.reload();
  };

  remplir(racine, h("div", { class: "reglages-grille" },
    carteCompte(ctx),
    // Synchro GitHub retirée de l'interface en 1.93.0 (le compte en ligne la remplace) ; carte gardée, masquée.
    AFFICHER_GITHUB && h("section", { class: "carte" },
      h("h2", {}, "Enregistrement sur GitHub", h("span", { class: `etat-pastille ${sync.configure ? "ok" : ""}` }, sync.configure ? "Connecté" : "Local seulement")),
      h("p", { class: "aide" },
        `Le compte est écrit dans ${owner}/${repo} (${branch}) → ${path}. Sans jeton, tout reste dans ce navigateur (et l'export ci-dessous).`),
      sync.configure
        ? h("div", {},
            h("p", {}, `Connecté. ${compte.sale ? "Des modifications attendent l'envoi." : "Tout est envoyé."}`),
            h("div", { class: "ligne" },
              h("button", { class: "btn btn-primaire", type: "button", onclick: () => sync.envoyer("enregistrement manuel").then(() => toast("Envoyé.", "ok")).catch((e) => toast(e.message, "erreur")) }, "Envoyer maintenant"),
              h("button", { class: "btn", type: "button", onclick: () => sync.relire().then((c) => { toast(c ? "Mis à jour depuis le dépôt." : "Déjà à jour."); ctx.rafraichir(); }).catch((e) => toast(e.message, "erreur")) }, "Relire le dépôt"),
              h("button", { class: "btn btn-danger", type: "button", onclick: () => { sync.oublier(); ctx.rafraichir(); } }, "Oublier le jeton")))
        : h("div", {},
            h("ol", { class: "aide" },
              h("li", {}, "GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token."),
              h("li", {}, `Repository access : Only select repositories → ${repo}.`),
              h("li", {}, "Permissions → Contents : Read and write. (Facultatif : Actions : Read and write, pour lancer l'import UID côté GitHub.)"),
              h("li", {}, "Colle le jeton ici. Il reste dans ce navigateur uniquement.")),
            h("div", { class: "ligne" }, jeton, h("button", { class: "btn btn-primaire", type: "button", onclick: connecter }, "Connecter")))),
    h("section", { class: "carte" },
      h("h2", {}, "Sauvegardes"),
      h("p", { class: "aide" }, "Télécharger : copie de ton compte. Fusionner : ajoute un compte.json exporté à celui-ci. Oublier : efface la copie gardée dans ce navigateur (rien n'est supprimé dans ton compte en ligne)."),
      h("div", { class: "ligne" },
        h("button", { class: "btn", type: "button", onclick: exporter }, "Télécharger compte.json"),
        h("label", { class: "btn" }, "Fusionner un fichier…", h("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: importer })),
        h("button", { class: "btn btn-danger", type: "button", onclick: viderCache }, "Oublier la copie locale"))),
    carteVersion(),
    // Calage du boss : réservé au compte admin.
    ctx.estAdmin && ctx.estAdmin() && h("section", { class: "carte carte-large" },
      h("h2", {}, `Boss simulé : ${boss.boss}`),
      h("p", { class: "aide" }, `${boss.mode} · ${boss.cycle} · Nœud ${boss.noeud}, difficulté ${boss.difficulte}. Score : ${boss.score.formule}.`),
      h("details", {}, h("summary", {}, "Mécaniques modélisées"), h("ul", {}, boss.mecaniques.map((m) => h("li", {}, m)))),
      h("h3", {}, "Calage sur tes runs réelles"),
      h("p", { class: "aide" }, boss.calage.note),
      h("div", { class: "table-defile" },
        h("table", { class: "table" },
          h("thead", {}, h("tr", {}, ["Date", "Équipe", "Bonus", "Score", "AV", "Note"].map((t) => h("th", {}, t)))),
          h("tbody", {}, boss.runsReelles.map((r) =>
            h("tr", {}, h("td", {}, r.date), h("td", {}, r.equipe.join(" · ")), h("td", {}, BUFFS[r.buff]), h("td", {}, nb(r.score)), h("td", {}, nb(r.av)), h("td", {}, r.note || ""))))))),
  ),
    h("p", { class: "aide pied" }, "Données de jeu : API Mihomo (vitrine publique du profil). Site non officiel, sans lien avec HoYoverse.")
  );
}
