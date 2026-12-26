/**
 * reglages.js — onglet « Réglages » : dépôt GitHub, sauvegardes, calage du boss, version du site.
 */

import { h, vider, remplir, toast, nb, dialogue } from "../core/dom.js";
import { CONFIG, APP_VERSION } from "../config.js";
import { miseAJour, comparerVersions, notesEntre } from "../core/maj.js";
import { listeNotes } from "./maj.js";
import { PALETTES, paletteActuelle, choisirPalette } from "../core/palette.js";
import { BUFFS } from "./commun.js";
import { convertirHoyolab, importerDansCompte } from "../domain/hoyolab.js";
import { fournisseursActifs } from "../domain/nuage.js";
import { etoilesDepuisHoyolab } from "../domain/performances.js";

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
  for (const mode of ["chaos", "fiction", "ombre", "arbitrage"]) {
    let n = 0, et = 0, st = 0;
    for (const ancien of [false, true]) {
      try {
        const r = await nuage.hoyolab({ action: "lire", quoi: mode, ancien });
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
  return { total, texte: `${total} niveaux mis à jour${bilan.length ? ` (saison en cours : ${bilan.join(", ")})` : ""}.${erreurs.length ? ` Non lus : ${erreurs.join(" · ")}` : ""}` };
}
import { chargerPersosJeu, aCompleter } from "../domain/groupes.js";
import { t as trad } from "../core/langue.js";

/** Carte « Version du site » : version installée, vérification, historique. */
function carteVersion() {
  const etat = h("p", { class: "aide" });
  const hist = h("div", {}, h("p", { class: "aide" }, "Chargement de l'historique…"));
  const bouton = h("button", { class: "btn", type: "button" }, "Vérifier les mises à jour");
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
        etape(4, "Lie ton compte", h("p", {}, "Connecte-toi sur www.hoyolab.com, puis recharge Layrical : le bouton « Lier avec l'extension » apparaît dans Réglages.")),
      ]
    : [
        etape(1, "Décompresse le fichier", h("p", {}, "Dans un dossier que tu gardes (par exemple Documents\\Layrical-extension) : l'extension en a besoin.")),
        etape(2, `Ouvre la page des extensions de ${nav.nom}`, h("p", {}, "Colle cette adresse dans la barre d'adresse :"), h("div", { class: "adresse" }, h("code", {}, nav.page), copier)),
        etape(3, "Active le mode développeur", h("p", {}, "L'interrupteur « Mode développeur », en haut de la page.")),
        etape(4, "Charge l'extension", h("p", {}, "« Charger l'extension non empaquetée », puis choisis le dossier décompressé. " + nav.nom + " indique qu'elle peut lire tes données sur hoyolab.com : c'est son seul rôle.")),
        etape(5, "Lie ton compte", h("p", {}, "Connecte-toi sur www.hoyolab.com, puis recharge Layrical : le bouton « Lier avec l'extension » apparaît dans Réglages.")),
      ];
  dialogue("Installer l'extension Layrical", h("div", { class: "popup-installation" },
    h("p", { class: "aide" }, "Le téléchargement a commencé. Ensuite :"),
    h("ol", { class: "etapes" }, etapes)),
    [h("button", { class: "btn btn-primaire", value: "ok" }, "Compris")]);
}

/** Téléchargement de l'extension Layrical (assets/extension/, construite par tools/extension.sh). */
function blocExtension() {
  const nav = navigateur();
  const lien = (firefox, texte, primaire) => h("a", {
    class: `btn${primaire ? " btn-primaire" : ""}`,
    href: `assets/extension/layrical-extension-${firefox ? "firefox" : "chrome"}.zip`,
    download: firefox ? "layrical-extension-firefox.zip" : "layrical-extension.zip",
    onclick: () => setTimeout(() => popupInstallation(firefox), 150),
  }, texte);
  return h("div", { class: "bloc-extension" },
    h("p", {}, "Le plus simple : l'extension Layrical lie ton compte HoYoLAB en un clic, sans copier de cookies. Un lien fait sur ordinateur sert aussi sur ton téléphone."),
    h("div", { class: "ligne" },
      nav.firefox
        ? [lien(true, "Télécharger pour Firefox", true), lien(false, "Version Chrome, Opera, Edge, Brave", false)]
        : [lien(false, `Télécharger pour ${nav.nom}`, true), lien(true, "Version Firefox", false)]));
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

/** Carte « Compte HoYoLAB » : lier son compte de jeu (cookies gardés chiffrés côté Supabase), puis lire ses données. */
export function carteHoyolab(ctx) {
  const { nuage, compte } = ctx;
  if (!nuage || !nuage.configure) return null;
  const corps = h("div", {}, h("p", { class: "aide" }, "Vérification du lien…"));
  const sec = h("section", { class: "carte carte-hoyolab" }, h("h2", {}, "Compte HoYoLAB"), corps);
  const afficher = (etat) => {
    vider(corps);
    if (etat.lie) {
      // Pseudo et niveau renvoyés par la fonction au moment du lien : gardés dans le compte (onglet, en-tête).
      if (etat.pseudo || etat.uid) {
        const j = compte.data.joueur || {};
        if (j.uid !== etat.uid || (etat.pseudo && j.pseudo !== etat.pseudo) || !j.hoyolab) compte.enregistrerJoueur({ uid: etat.uid, ...(etat.pseudo ? { pseudo: etat.pseudo } : {}), ...(etat.niveau ? { niveau: etat.niveau } : {}), hoyolab: true });
        if (ctx.majOngletHoyolab) ctx.majOngletHoyolab();
      }
      const res = h("p", { class: "aide" });
      const tester = h("button", { class: "btn btn-primaire", type: "button", onclick: async () => {
        tester.disabled = true; res.textContent = trad("Lecture de tes persos sur HoYoLAB…");
        try {
          const [r, sets] = await Promise.all([nuage.hoyolab({ action: "lire", quoi: "persos" }), fetch("data/reference/sets.json").then((x) => x.json()).then((x) => x.sets || {})]);
          const { persos, inconnus } = convertirHoyolab(r.data, sets);
          // Avant l'import, qui enregistre : trace courte (noms de champs seulement, aucun identifiant) : montre dans un export ce que HoYoLAB donne pour les eidolons d'Achéron, Ex compris.
          const ach = ((r.data && r.data.avatar_list) || []).find((a) => Number(a.id) === 1308);
          if (ach) (compte.data.jeuLu ||= {}).eidolons = { champs: Object.keys(ach), rank: ach.rank ?? null, ...Object.fromEntries(["ranks", "ex_ranks"].map((k) => [k, (ach[k] || []).map((e) => ({ champs: Object.keys(e), pos: e.pos ?? null, ouvert: e.is_unlocked ?? null }))])) };
          const n = importerDansCompte(compte, persos);
          // HoYoLAB ne renvoie qu'une March 7th et une Voie du Pionnier : les autres du groupe, au même niveau.
          const plus = aCompleter(compte.personnages, await chargerPersosJeu());
          if (plus.length) compte.enregistrerPersos(plus, `persos liés (${plus.map((p) => p.nom).join(", ")})`);
          res.textContent = trad(`${n} persos importés depuis HoYoLAB : niveau, eidolons, cône et superposition, reliques et sous-stats, traces, stats du panneau.${inconnus.length ? ` Stats non reconnues (ignorées) : ${inconnus.join(", ")}.` : ""}`);
          // Eidolons Ex lus en jeu.
          const exs = persos.filter((p) => p.exEidolon !== undefined);
          if (exs.length) res.after(h("p", { class: "aide" }, "Eidolons Ex : ", exs.flatMap((p, i) => [i ? " · " : "", trad(p.nom), p.exEidolon ? " ✓" : " –"])));
          // March 7th : chacune est-elle bien renvoyée par HoYoLAB, et avec quels eidolons ?
          const m7 = [[1001, "March 7th (Préservation)"], [1224, "March 7th (Chasse)"]].map(([id, nom]) => {
            const lu = persos.find((p) => Number(p.gameId) === id);
            return `${nom} : ${lu ? `lue, E${lu.eidolon ?? "?"}` : "pas renvoyée par HoYoLAB"}`;
          });
          if (persos.some((p) => [1001, 1224].includes(Number(p.gameId))) || compte.listePersos().some((p) => [1001, 1224].includes(Number(p.gameId)))) res.after(h("p", { class: "aide" }, m7.join(" · ")));
          // Pionnier : HoYoLAB ne lit que la Voie active ; état de chaque Voie (lue maintenant, import précédent, à faire).
          const actives = persos.filter((p) => Number(p.gameId) >= 8000).map((p) => p.voie);
          const voies = compte.listePersos().filter((p) => Number(p.gameId) >= 8000 || /^mc|^rmc$/.test(p.kit || "")).sort((a, b) => (trad(a.voie || "")).localeCompare(trad(b.voie || "")));
          if (voies.length) {
            const lignes = voies.map((p) => h("li", {}, h("b", {}, p.voie || p.nom), " : ",
              actives.includes(p.voie) ? `lue maintenant (E${p.eidolon ?? 0})`
                : !p.nonLu && (p.source === "hoyolab" || p.source === "uid") ? `dernier import le ${p.importeLe || "?"} (E${p.eidolon ?? 0})`
                : "jamais importée : change de Voie en jeu puis réimporte, ou règle ses eidolons dans sa fiche"));
            res.after(h("div", { class: "aide pionnier-voies" },
              h("p", {}, "Pionnier : HoYoLAB ne donne que la Voie active en jeu. Les autres gardent leur dernier import. Pour les mettre à jour : change de Voie en jeu, puis réimporte."),
              h("ul", {}, lignes)));
          }
          toast(`${n} persos importés.`, "ok");
          // Dans la foulée : les étoiles obtenues en jeu dans chaque mode.
          importerEtoilesJeu(nuage, compte).then((b) => res.after(h("p", { class: "aide" }, `Étoiles en jeu : ${b.texte}`))).catch(() => {});
        } catch (e) { res.textContent = trad(`Erreur : ${e.message}`); }
        tester.disabled = false;
      } }, "Importer mes persos");
      const etoilesBtn = h("button", { class: "btn", type: "button", onclick: async () => {
        etoilesBtn.disabled = true; res.textContent = trad("Lecture de tes étoiles en jeu (Mémoire du chaos, Fiction pure, Fantômes, Arbitrage)…");
        try { const b = await importerEtoilesJeu(nuage, compte); res.textContent = trad(`Étoiles en jeu : ${b.texte}`); toast("Étoiles en jeu importées.", "ok"); }
        catch (e) { res.textContent = trad(`Erreur : ${e.message}`); }
        etoilesBtn.disabled = false;
      } }, "Importer mes étoiles en jeu");
      const delier = h("button", { class: "btn", type: "button", onclick: async () => {
        await nuage.hoyolab({ action: "delier" }).catch((e) => toast(e.message, "erreur"));
        compte.enregistrerJoueur({ hoyolab: false });
        if (ctx.majOngletHoyolab) ctx.majOngletHoyolab();
        afficher({ lie: false });
      } }, "Délier");
      const j = compte.data.joueur || {};
      corps.append(h("p", {}, "Lié au compte ", h("b", {}, j.pseudo || "Star Rail"), ` · UID ${etat.uid}${j.niveau ? ` · niveau ${j.niveau}` : ""}.`), h("div", { class: "ligne" }, tester, etoilesBtn, delier), res);
      return;
    }
    // Extension Layrical installée (pont.js pose data-layrical-ext) : lien en un clic, sans copier les cookies.
    const ext = document.documentElement.dataset.layricalExt;
    const resExt = h("p", { class: "aide" });
    const lierExt = h("button", { class: "btn btn-primaire", type: "button", onclick: async () => {
      lierExt.disabled = true; resExt.textContent = trad("Lecture de ta session HoYoLAB par l'extension…");
      try {
        const r = await demanderExtension({ type: "lier", jeton: await nuage.jeton(), uid: (compte.data.joueur && compte.data.joueur.uid) || "" });
        if (!r.ok) throw new Error(r.erreur);
        toast("Compte HoYoLAB lié.", "ok");
        afficher(r);
      } catch (e) { resExt.textContent = trad(`Erreur : ${e.message}`); }
      lierExt.disabled = false;
    } }, "Lier avec l'extension");
    corps.append(ext
      ? h("div", {}, h("p", {}, "Extension Layrical détectée. Connecte-toi d'abord sur www.hoyolab.com dans ce navigateur, puis :"), h("div", { class: "ligne" }, lierExt), resExt)
      : blocExtension());
    const uid = h("input", { type: "text", inputmode: "numeric", placeholder: "UID (ex. 716650153)", value: (compte.data.joueur && compte.data.joueur.uid) || "" });
    const ltuid = h("input", { type: "text", placeholder: "ltuid_v2", autocomplete: "off", spellcheck: false });
    const ltoken = h("input", { type: "password", placeholder: "ltoken_v2", autocomplete: "off", spellcheck: false });
    const lier = h("button", { class: "btn btn-primaire", type: "button", onclick: async () => {
      lier.disabled = true;
      try {
        const r = await nuage.hoyolab({ action: "lier", uid: uid.value, ltuid_v2: ltuid.value, ltoken_v2: ltoken.value });
        ltoken.value = ""; ltuid.value = "";
        toast("Compte HoYoLAB lié.", "ok");
        afficher(r);
      } catch (e) { toast(`Lien impossible : ${e.message}`, "erreur", 8000); }
      lier.disabled = false;
    } }, "Lier mon compte");
    corps.append(h("details", {}, h("summary", {}, "Sans extension : coller ses cookies à la main"),
      h("p", { class: "aide" }, "Pour importer automatiquement tes persos (niveaux, eidolons, traces, cônes, reliques) et tes runs. Tes deux cookies HoYoLAB sont gardés chiffrés dans ton compte Layrical ; personne d'autre ne peut les lire."),
      h("details", {}, h("summary", {}, "Où trouver ltuid_v2 et ltoken_v2 ?"),
        h("ol", { class: "aide" },
          h("li", {}, "Sur ordinateur, connecte-toi à www.hoyolab.com."),
          h("li", {}, "Ouvre les outils de développement (Ctrl+Maj+I ; F12 sauf sur Opera GX), onglet « Application » (Chrome, Edge, Opera) ou « Stockage » (Firefox), puis Cookies → https://www.hoyolab.com."),
          h("li", {}, "Copie la valeur de ltuid_v2 et celle de ltoken_v2 dans les deux cases ci-dessous."))),
      h("div", { class: "pile" }, uid, ltuid, ltoken),
      h("div", { class: "ligne" }, lier)));
  };
  nuage.hoyolab({ action: "etat" }).then(afficher).catch((e) => { vider(corps).append(h("p", { class: "aide" }, `Service HoYoLAB indisponible : ${e.message}`)); });
  return sec;
}

/** Boutons de connexion : Discord toujours, Google dès qu'il est activé dans Supabase. */
export function boutonsConnexion(nuage) {
  const bouton = (f, texte) => {
    const b = h("button", { class: "btn btn-primaire", type: "button", onclick: async () => {
      b.disabled = true;
      try { await nuage.connecter(f); } catch (e) { toast(`Connexion impossible : ${e.message}`, "erreur", 6000); b.disabled = false; }
    } }, texte);
    return b;
  };
  const ligne = h("div", { class: "ligne" }, bouton("discord", "Se connecter avec Discord"));
  fournisseursActifs().then((l) => { if (l.includes("google")) ligne.append(bouton("google", "Se connecter avec Google")); });
  return ligne;
}

/** Carte « Mon compte Layrical » : connexion Discord ou Google (Supabase), compte retrouvé sur tous les appareils. */
function carteCompte(ctx) {
  const { nuage, compte } = ctx;
  if (!nuage) return null;
  const connecte = nuage.configure;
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
          h("p", { class: "aide" }, "Tes persos, équipes et runs te suivent sur tous tes appareils : connecte-toi avec le même compte Discord ou Google."),
          h("p", { class: "aide" }, "Plusieurs comptes de jeu ? Un compte Discord ou Google par compte de jeu : déconnecte-toi, puis connecte-toi avec un autre. Leurs données ne se mélangent pas."),
          h("div", { class: "ligne" }, btnSortir))
      : h("div", {},
          h("p", { class: "aide" }, "Connecte-toi pour retrouver ton compte (persos, équipes, runs) sur ton téléphone et ton PC. Ce qui est déjà dans ce navigateur est gardé et envoyé à la première connexion."),
          boutonsConnexion(nuage)));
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
    if (!confirm(trad("Oublier la copie locale du compte dans CE navigateur ? Le dépôt n'est pas touché ; ce qui n'a pas été envoyé sera perdu."))) return;
    try {
      localStorage.removeItem(CONFIG.storage.compte);
      localStorage.removeItem(CONFIG.storage.sale);
      localStorage.removeItem(CONFIG.storage.proprio);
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
      h("h2", {}, "Couleurs du site"),
      h("div", { class: "palettes", role: "group", "aria-label": "Couleurs du site" }, ...PALETTES.map((p) => h("button", {
        type: "button", class: "palette", "aria-pressed": String(p.id === paletteActuelle()),
        onclick: (e) => { choisirPalette(p.id); for (const b of e.currentTarget.parentElement.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); },
      }, h("span", { class: "palette-tons", "aria-hidden": "true" }, ...p.couleurs.map((c) => h("i", { style: `background:${c}` }))), p.nom)))),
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
