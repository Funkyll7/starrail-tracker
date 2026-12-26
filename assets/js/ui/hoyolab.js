/**
 * hoyolab.js — cônes de l'historique des vœux. HoYoLAB ne donne que les cônes portés ; les autres (beaucoup de 4★) viennent de
 * l'historique des vœux : une commande retrouve son lien dans le cache du jeu (PC), puis le site lit l'historique.
 */
import { demanderExtension } from "./reglages.js";
import { lireLienVoeux, lireHistorique, conesDesVoeux, fusionnerCones } from "../domain/voeux.js";
import { comparerVersions } from "../core/maj.js";

export const COMMANDE_PS = `iex (irm 'https://funkyll7.github.io/starrail-tracker/assets/outils/voeux-ps1.txt')`;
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
    throw new Error(v ? "Mets à jour l'extension Layrical (version 1.1.0 ou plus) : HoYoverse ne laisse pas le site lire l'historique sans elle."
      : "Installe l'extension Layrical (Compte, Lier HoYoLAB) : HoYoverse ne laisse pas le site lire l'historique sans elle.");
  }
};

/** Lit l'historique à partir du texte collé et ajoute les cônes au compte. `dire(texte)` : avancement, puis bilan. */
export async function importerVoeux(ctx, texte, dire) {
  const base = lireLienVoeux(texte);
  if (!base) throw new Error("Ce n'est pas le lien de l'historique (il contient « authkey= »).");
  dire("Lecture de l'historique…");
  const voeux = await lireHistorique(base, obtenir, (p) => dire(`Bannière ${p.banniere} : page ${p.pages} · ${p.voeux} vœux lus`));
  const { compte } = ctx;
  // Le jeu ne montre que 6 mois : chaque import s'ajoute à l'historique gardé dans le compte, et les cônes
  // sont comptés sur tout cet historique (les anciens vœux ne se perdent plus).
  const garde = compte.enregistrerVoeux(voeux);
  const { cones, inconnus } = conesDesVoeux(compte.data.voeux);
  const { liste, ajoutes, augmentes } = fusionnerCones(compte.data.cones, cones);
  compte.enregistrerCones(liste);
  // Superposition estimée : 1 doublon = +1 S (le jeu ne dit pas lesquels ont servi d'expérience).
  dire(`${ajoutes} cônes ajoutés, ${augmentes} superpositions relevées (${garde.total} vœux gardés). Vérifie les superpositions dans Personnages, Cônes.${inconnus.length ? ` Inconnus du site : ${inconnus.slice(0, 5).join(", ")}.` : ""}`);
}
