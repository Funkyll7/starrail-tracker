/**
 * hoyolab.js (onglet « Lier HoYoLAB ») : télécharger l'extension, lier son compte HoYoLAB, importer ses persos.
 * Une fois le compte lié, l'onglet affiche le pseudo et l'UID du joueur (main.js majOngletHoyolab).
 */

import { h, toast } from "../core/dom.js";
import { carteHoyolab, demanderExtension } from "./reglages.js";
import { lireLienVoeux, lireHistorique, conesDesVoeux, fusionnerCones } from "../domain/voeux.js";
import { comparerVersions } from "../core/maj.js";
import { t as trad } from "../core/langue.js";

const COMMANDE_PS = `iex (irm 'https://funkyll7.github.io/starrail-tracker/assets/outils/voeux-ps1.txt')`;

/**
 * Carte « Cônes de l'historique des vœux » : HoYoLAB ne donne que les cônes portés ; les autres (beaucoup de 4★)
 * viennent de l'historique des vœux. Le plus automatique possible : une commande copiée qui retrouve le lien
 * dans le cache du jeu (PC), puis un clic qui lit le presse-papiers et importe tout.
 */
function carteVoeux(ctx) {
  const etat = h("p", { class: "aide", "aria-live": "polite" });
  const champ = h("input", { type: "url", placeholder: "…ou colle ici le lien de l'historique des vœux", "aria-label": "Lien de l'historique des vœux" });
  const versionExt = () => document.documentElement.dataset.layricalExt || null;
  const obtenir = async (url) => {
    const v = versionExt();
    if (v && comparerVersions(v, "1.1.0") >= 0) {
      const r = await demanderExtension({ type: "voeux", url });
      if (!r.ok) throw new Error(r.erreur || "L'extension n'a pas pu lire l'historique.");
      return r.json;
    }
    try {
      const r = await fetch(url, { credentials: "omit" });
      return await r.json();
    } catch {
      throw new Error(v ? "Mets à jour l'extension Layrical (version 1.1.0 : bouton Télécharger ci-dessus, puis remplace l'ancienne) : HoYoverse ne laisse pas le site lire l'historique sans elle."
        : "Installe l'extension Layrical (ci-dessus) : HoYoverse ne laisse pas le site lire l'historique sans elle.");
    }
  };
  const importer = async (texte) => {
    const base = lireLienVoeux(texte);
    if (!base) { toast("Aucun lien d'historique des vœux trouvé (il contient « authkey= »).", "erreur"); return; }
    boutons.forEach((b) => { b.disabled = true; });
    etat.textContent = trad("Lecture de l'historique…");
    try {
      const voeux = await lireHistorique(base, obtenir, (p) => { etat.textContent = trad(`Bannière ${p.banniere} : page ${p.pages} · ${p.voeux} vœux lus`); });
      const compte = ctx.compte;
      // Le jeu ne montre que 6 mois : chaque import s'ajoute à l'historique gardé dans le compte, et les cônes
      // sont comptés sur tout cet historique (les anciens vœux ne se perdent plus).
      const garde = compte.enregistrerVoeux(voeux);
      const { cones, inconnus } = conesDesVoeux(compte.data.voeux);
      const { liste, ajoutes, augmentes } = fusionnerCones(compte.data.cones, cones);
      compte.enregistrerCones(liste);
      const c4 = cones.length;
      etat.textContent = trad(`${voeux.length} vœux lus (${garde.nouveaux} nouveaux 4★/5★ gardés, ${garde.total} au total dans ton compte) · ${c4} cônes 4★/5★ différents trouvés · ${ajoutes} ajoutés, ${augmentes} superpositions relevées${inconnus.length ? ` · inconnus du site : ${inconnus.slice(0, 5).join(", ")}` : ""}. Superposition estimée : 1 doublon = +1 S (le jeu ne dit pas lesquels ont servi d'expérience) ; corrige si besoin dans Personnages → Cônes.`);
      toast(`${ajoutes} cônes ajoutés depuis l'historique des vœux.`, "ok");
    } catch (e) {
      etat.textContent = trad(e.message);
      toast(e.message, "erreur");
    } finally {
      boutons.forEach((b) => { b.disabled = false; });
    }
  };
  const copier = h("button", { type: "button", class: "btn", onclick: async () => {
    try { await navigator.clipboard.writeText(COMMANDE_PS); toast("Commande copiée : colle-la dans PowerShell (touche Windows, tape « PowerShell », Entrée).", "ok"); }
    catch { champ.value = COMMANDE_PS; champ.select(); }
  } }, "1. Copier la commande PC");
  const coller = h("button", { type: "button", class: "btn btn-primaire", onclick: async () => {
    if (champ.value.trim()) return importer(champ.value);
    try { importer(await navigator.clipboard.readText()); }
    catch { toast("Le navigateur bloque la lecture du presse-papiers : colle le lien dans le champ puis reclique.", "info"); champ.focus(); }
  } }, "2. Coller et importer");
  const boutons = [copier, coller];
  return h("section", { class: "carte carte-voeux" },
    h("h2", {}, "Tous tes cônes (historique des vœux)"),
    h("p", {}, "HoYoLAB ne donne que le cône porté par chaque perso. Pour les autres (les 4★ rangés), Layrical lit ton historique des vœux : chaque cône obtenu en vœu est ajouté."),
    h("ol", { class: "etapes-voeux" },
      h("li", {}, "Dans le jeu (PC), ouvre ", h("b", {}, "Vœux → Historique"), "."),
      h("li", {}, "Clique sur ", h("b", {}, "Copier la commande PC"), ", colle-la dans PowerShell et valide : elle retrouve le lien dans le cache du jeu et le copie (elle lit seulement deux fichiers du jeu, rien n'est envoyé)."),
      h("li", {}, "Reviens ici et clique sur ", h("b", {}, "Coller et importer"), ". Le lien reste valable environ 24 h.")),
    h("div", { class: "ligne" }, copier, coller),
    champ,
    h("p", { class: "aide" }, (() => {
      const v = ctx.compte && ctx.compte.data.voeux;
      if (!v || !v.length) return "Le jeu ne montre que les 6 derniers mois : Layrical garde chaque import dans ton compte. Réimporte au moins tous les 5 mois pour ne rien perdre.";
      const dates = v.map((x) => x.time).filter(Boolean).sort();
      return `Historique gardé : ${v.length} vœux 4★/5★${dates.length ? ` du ${dates[0].slice(0, 10)} au ${dates[dates.length - 1].slice(0, 10)}` : ""}. Le jeu n'en montre que 6 mois : réimporte au moins tous les 5 mois pour ne rien perdre.`;
    })()),
    h("p", { class: "aide" }, "Sur téléphone : ouvre l'historique des vœux en jeu, copie son lien depuis un PC ou un outil de vœux, puis colle-le ci-dessus. Les cônes de boutique, du passe de combat et des événements ne sont pas dans l'historique : coche-les dans Personnages → Cônes."),
    etat);
}

export function rendreHoyolab(ctx, vue) {
  const { nuage } = ctx;
  vue.append(h("div", { class: "page-entete" }, h("h2", {}, "Lier HoYoLAB"),
    h("p", { class: "aide" }, "Importe automatiquement tous tes persos (niveaux, eidolons, traces, cônes, reliques) depuis ton compte HoYoLAB.")));
  // L'historique des vœux ne demande pas de compte Layrical : disponible tout de suite.
  const voeux = carteVoeux(ctx);
  if (!nuage || !nuage.configure) {
    vue.append(h("section", { class: "carte carte-hoyolab" },
      h("h2", {}, "Connecte-toi d'abord"),
      h("div", {},
        h("p", {}, "Le lien HoYoLAB est gardé dans ton compte Layrical : connecte-toi avec Discord, puis reviens ici."),
        h("div", { class: "ligne" }, h("button", { class: "btn btn-primaire", type: "button", onclick: () => nuage.connecter("discord").catch(() => {}) }, "Se connecter avec Discord")))), voeux);
    return;
  }
  vue.append(carteHoyolab(ctx), voeux);
}
