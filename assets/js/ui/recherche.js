/**
 * recherche.js — recherche des meilleures équipes en arrière-plan : une seule à la fois, qu'on peut annuler, et qui continue
 * pendant qu'on navigue. L'écran affiché lit `enCours()` ; il est prévenu à chaque progrès par `surProgres`.
 */
import { simulerMode, TEXTES } from "../domain/calcul.js";
import { trouverCone } from "../domain/sim/catalogue-cones.js";
import { cleNiveau, perfDeResultat, meilleureQue, repartitionsDuCompte } from "../domain/performances.js";
import { persosPourCalcul, lireScenario } from "./scenario.js";
import { donneesBeta, estBeta, persosBeta } from "../domain/beta.js";
import { guideSiNonLu } from "../domain/sim/builds.js";
import { empreinte } from "../core/langue.js";
import { APP_VERSION } from "../config.js";
import { preparer, son } from "../core/son.js";
import { equipesDuCompte, forcesMode, niveauAideAha } from "./simmode.js";

/** Part de la barre pour chaque étape du calcul. */
const ETAPES = { équipes: [0, 74], "répartition entre nœuds": [60, 70], équipement: [74, 86], "simulation finale": [86, 92], "100 combats": [92, 97], "équipes plus risquées": [97, 99] };

const resultats = new Map();
const cle = (mode, saison, niv, d) => `${mode}|${saison}|${niv}|${d}`;

/* Résultats gardés dans ce navigateur (un téléphone recharge souvent la page) : les derniers seulement, et valables
   uniquement avec le compte, les réglages et la version du site qui les ont donnés. */
const RANGES = "srt.recherches", GARDES = 8;
const lireRanges = () => { try { const l = JSON.parse(localStorage.getItem(RANGES) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };
const signature = (compte) => { const c = compte.data || {}; return empreinte(JSON.stringify([APP_VERSION, c.personnages, c.cones, c.joueur, lireScenario(), persosBeta()])); };
let faite = false; // une recherche a abouti depuis l'ouverture de la page
export const rechercheFaite = () => faite;
let relus = null; // signature des résultats déjà repris du navigateur
function reprendre(compte) {
  if (relus) return;
  relus = signature(compte);
  for (const x of lireRanges()) if (x.sig === relus && x.r && !resultats.has(x.cle)) resultats.set(x.cle, x.r);
}
function garder(compte, k, r) {
  // `calage` pèse l'essentiel : seul le facteur par mode est affiché.
  const x = { cle: k, sig: signature(compte), r: { ...r, calage: { parMode: r.calage && r.calage.parMode } } };
  let l = [x, ...lireRanges().filter((y) => y.cle !== k && y.sig === x.sig)].slice(0, GARDES);
  for (; l.length; l = l.slice(0, -1)) try { localStorage.setItem(RANGES, JSON.stringify(l)); return; } catch { /* place insuffisante : en garder moins */ }
}

/** Dernier résultat pour ce niveau, ou null. */
export const resultat = (compte, mode, saison, niv, d) => { reprendre(compte); return resultats.get(cle(mode, saison.id, niv.id, d)) || null; };
/** Compte ou réglages changés : les résultats ne valent plus (sauf ceux rangés avec exactement ce compte et ces réglages). */
export const oublierRecherches = () => { resultats.clear(); relus = null; };

let tache = null, ecoute = () => {};
export const enCours = () => tache;
export const surProgres = (f) => { ecoute = f; };

const fichiers = new Map();
const lire = (chemin) => {
  if (!fichiers.has(chemin)) fichiers.set(chemin, fetch(chemin).then((r) => { if (!r.ok) throw new Error(`${chemin} : ${r.status}`); return r.blob(); }).then(async (b) => { const o = JSON.parse(await b.text()); TEXTES.set(o, b); return o; }).catch((e) => { fichiers.delete(chemin); throw e; }));
  return fichiers.get(chemin);
};
/** Données de combat (une seule lecture par visite). */
export async function donneesCombat(compte, beta = false) {
  const [ennemis, capacites, calage, corruption, boss, ia] = await Promise.all(["ennemis", "capacites", "calage", "corruption", "boss", "ia"].map((f) => lire(`data/modes/${f}.json`)));
  if (beta) { // saison de la bêta : ses ennemis en plus (copies : les fichiers du site gardent leur texte prêt pour les workers)
    const b = await donneesBeta();
    return { ennemis: { ...ennemis, ...b["data/modes/ennemis.json"] }, capacites: { ...capacites, ...b["data/modes/capacites.json"] }, calage, corruption, boss, ia, aideAha: niveauAideAha(compte) };
  }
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
export async function chercher(ctx, { mode, saison, niv, d, profondeur, equipes = null, fixes = null }) {
  annuler();
  const { compte } = ctx;
  const t = (tache = { mode, saison, niv, d, av: 0, apercu: null, fin: false, erreur: null, resultat: null, stop: new AbortController(), choisies: !!equipes, fixes });
  preparer("trouve", "rate");
  const dire = (genre) => { if (tache === t) ecoute(t, genre); };
  // Dernière étape sans mesure : la barre avance doucement.
  const pouls = setInterval(() => { if (t.etape === "simulation finale") { t.av = Math.min(91.5, t.av + 0.25); dire("barre"); } }, 500);
  try {
    const [DATA, prydwen, synergies] = await Promise.all([donneesCombat(compte, saison.beta), lire("data/reference/prydwen.json").catch(() => null), lire("data/modes/synergies.json").catch(() => null)]);
    if (tache !== t) return null;
    const { calage } = DATA;
    const persos = persosPourCalcul(compte), reels = persosPourCalcul(compte, "reliques");
    // beta : ceux choisis à la main, et tous si le réglage les inclut.
    const choisis = (equipes || fixes || []).flat(), pretes = [...new Set([...choisis.filter(estBeta), ...(lireScenario().beta ? persosBeta().map((p) => p.id) : [])])];
    for (const id of pretes) persos[id] = reels[id] = compte.personnages[id];
    // Personnage choisi à la main : un personnage jamais lu en jeu (autre Voie du Pionnier) joue avec son guide, il n'a aucune statistique.
    for (const id of choisis) if (persos[id]) persos[id] = guideSiNonLu(persos[id]);
    const prevus = (ids) => ids.filter((id) => persos[id] && persos[id].buildUtilise);
    const commun = { mode, saison, niv, difficulte: d, signal: t.stop.signal };
    const res = await simulerMode({
      ...(equipes ? { equipes } : {}), ...(fixes ? { fixes } : {}), ...commun, profondeur, sansSets: true,
      personnages: persos, reels, DATA: { ...DATA, synergies }, inventaire: compte.inventaireCones(trouverCone),
      // Départs : les équipes du joueur (meilleures simulations, équipes jouées en jeu), puis les plus jouées.
      equipesRef: { compte: equipesDuCompte(compte, mode, saison.id), ...((prydwen && prydwen.equipes) || {}) }, forces: forcesMode(mode, prydwen),
      repartitions: repartitionsDuCompte(compte, mode, saison.id, niv.id, d !== "normal", niv.cavaliers),
    }, (p) => {
      t.etape = p.etape;
      const [a, b] = ETAPES[p.etape] || [t.av, t.av];
      t.av = Math.max(t.av, a + (b - a) * (p.total ? Math.min(1, (p.fait || 0) / p.total) : 0));
      if (p.apercu) t.apercu = p.apercu;
      dire(p.apercu ? "apercu" : "barre");
    });
    if (tache !== t) return null;
    t.resultat = { ...res, calage, choisies: !!equipes, fixes, prevus: {} };
    // Personnages joués avec un autre build que le leur (guide, build choisi) : ce qu'il faut viser, et le même combat avec l'équipement actuel.
    const membres = (res.equipes || []).flatMap((q) => q.membres || []), autres = prevus(membres);
    for (const id of autres) t.resultat.prevus[id] = { id: persos[id].buildUtilise, stats: persos[id].stats, sets: persos[id].sets, cone: persos[id].cone };
    if (autres.length && res.essais && autres.every((id) => (compte.personnages[id].stats || {}).hp)) {
      t.etape = "simulation finale";
      const reel = await simulerMode({ ...commun, sansGuides: true, profondeur: "rapide", equipes: res.equipes.map((q) => q.membres), personnages: reels, DATA: { ...DATA, synergies }, inventaire: compte.inventaireCones(trouverCone), equipesRef: {}, forces: forcesMode(mode, prydwen) }, () => {});
      if (tache !== t) return null;
      t.resultat.actuel = reel.essais || null;
    }
    if (res.equipes && res.equipes.length) {
      resultats.set(cle(mode, saison.id, niv.id, d), t.resultat);
      faite = true;
      garder(compte, cle(mode, saison.id, niv.id, d), t.resultat);
      // Un résultat obtenu avec un build que le joueur n'a pas encore ne devient pas son record.
      if (!autres.length && !membres.some(estBeta)) t.record = compte.enregistrerMeilleure(cleNiveau(mode, saison.id, niv.id, d !== "normal"), perfDeResultat(mode, res, equipes ? "à la main" : profondeur), (x, y) => meilleureQue(mode, x, y));
    } else t.erreur = res.message || "Aucune équipe trouvée.";
  } catch (e) {
    if (e.name === "AbortError" || tache !== t) return null;
    t.erreur = `Recherche impossible : ${e.message}`;
  } finally {
    clearInterval(pouls);
  }
  t.av = 100;
  t.fin = true;
  son(t.erreur ? "rate" : "trouve");
  dire("fin");
  return t;
}
