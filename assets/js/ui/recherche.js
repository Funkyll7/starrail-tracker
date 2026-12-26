/**
 * recherche.js — recherche des meilleures équipes en arrière-plan : une seule à la fois, qu'on peut annuler, et qui continue
 * pendant qu'on navigue. L'écran affiché lit `enCours()` ; il est prévenu à chaque progrès par `surProgres`.
 */
import { simulerMode } from "../domain/calcul.js";
import { trouverCone } from "../domain/sim/catalogue-cones.js";
import { cleNiveau, perfDeResultat, meilleureQue } from "../domain/performances.js";
import { persosPourCalcul } from "./scenario.js";
import { equipesDuCompte, forcesMode, niveauAideAha } from "./simmode.js";

/** Part de la barre pour chaque étape du calcul. */
const ETAPES = { équipes: [0, 74], "répartition entre nœuds": [60, 70], équipement: [74, 86], "simulation finale": [86, 92], "100 combats": [92, 99] };

const resultats = new Map();
const cle = (mode, saison, niv, d) => `${mode}|${saison}|${niv}|${d}`;
/** Dernier résultat de la visite pour ce niveau, ou null. */
export const resultat = (mode, saison, niv, d) => resultats.get(cle(mode, saison.id, niv.id, d)) || null;
/** Compte ou réglages changés : les résultats ne valent plus. */
export const oublierRecherches = () => resultats.clear();

let tache = null, ecoute = () => {};
export const enCours = () => tache;
export const surProgres = (f) => { ecoute = f; };

const fichiers = new Map();
const lire = (chemin) => {
  if (!fichiers.has(chemin)) fichiers.set(chemin, fetch(chemin).then((r) => { if (!r.ok) throw new Error(`${chemin} : ${r.status}`); return r.json(); }).catch((e) => { fichiers.delete(chemin); throw e; }));
  return fichiers.get(chemin);
};
/** Données de combat (une seule lecture par visite). */
export async function donneesCombat(compte) {
  const [ennemis, capacites, calage, corruption, boss, ia] = await Promise.all(["ennemis", "capacites", "calage", "corruption", "boss", "ia"].map((f) => lire(`data/modes/${f}.json`)));
  return { ennemis, capacites, calage, corruption, boss, ia, aideAha: niveauAideAha(compte) };
}

export function annuler() {
  if (!tache) return;
  const t = tache;
  tache = null;
  t.stop.abort();
}
/** Oublie la recherche terminée (le résultat reste dans `resultat`). */
export const ranger = () => { if (tache && tache.fin) tache = null; };

/** Lance la recherche. `tache` : { mode, saison, niv, d, av (0-100), apercu, fin, erreur, resultat }. */
export async function chercher(ctx, { mode, saison, niv, d, profondeur, equipes = null }) {
  annuler();
  const { compte } = ctx;
  const t = (tache = { mode, saison, niv, d, av: 0, apercu: null, fin: false, erreur: null, resultat: null, stop: new AbortController(), choisies: !!equipes });
  const dire = (genre) => { if (tache === t) ecoute(t, genre); };
  // Dernière étape sans mesure : la barre avance doucement.
  const pouls = setInterval(() => { if (t.etape === "simulation finale") { t.av = Math.min(91.5, t.av + 0.25); dire("barre"); } }, 500);
  try {
    const [DATA, prydwen, synergies] = await Promise.all([donneesCombat(compte), lire("data/reference/prydwen.json").catch(() => null), lire("data/modes/synergies.json").catch(() => null)]);
    if (tache !== t) return null;
    const { calage } = DATA;
    const res = await simulerMode({
      ...(equipes ? { equipes } : {}), mode, saison, niv, difficulte: d, profondeur, signal: t.stop.signal,
      personnages: persosPourCalcul(compte), DATA: { ...DATA, synergies }, inventaire: compte.inventaireCones(trouverCone),
      // Départs : les équipes du joueur (meilleures simulations, équipes jouées en jeu), puis les plus jouées.
      equipesRef: { compte: equipesDuCompte(compte, mode, saison.id), ...((prydwen && prydwen.equipes) || {}) }, forces: forcesMode(mode, prydwen),
    }, (p) => {
      t.etape = p.etape;
      const [a, b] = ETAPES[p.etape] || [t.av, t.av];
      t.av = Math.max(t.av, a + (b - a) * (p.total ? Math.min(1, (p.fait || 0) / p.total) : 0));
      if (p.apercu) t.apercu = p.apercu;
      dire(p.apercu ? "apercu" : "barre");
    });
    if (tache !== t) return null;
    t.resultat = { ...res, calage, choisies: !!equipes };
    if (res.equipes && res.equipes.length) {
      resultats.set(cle(mode, saison.id, niv.id, d), t.resultat);
      t.record = compte.enregistrerMeilleure(cleNiveau(mode, saison.id, niv.id, d !== "normal"), perfDeResultat(mode, res, equipes ? "à la main" : profondeur), (x, y) => meilleureQue(mode, x, y));
    } else t.erreur = res.message || "Aucune équipe trouvée.";
  } catch (e) {
    if (e.name === "AbortError" || tache !== t) return null;
    t.erreur = `Recherche impossible : ${e.message}`;
  } finally {
    clearInterval(pouls);
  }
  t.av = 100;
  t.fin = true;
  dire("fin");
  return t;
}
