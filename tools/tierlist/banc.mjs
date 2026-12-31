/**
 * banc.mjs — écrit data/reference/banc-note.json : l'équipe et les saisons sur lesquelles la note des builds est jouée (assets/js/domain/note.js).
 *   node tools/tierlist/banc.mjs   (environ une demi-heure, un processus par cœur) à relancer après chaque nouvelle tier list ; les notes d'un autre banc ne se comparent plus.
 * `choix` : la bénédiction qui convient le mieux à cette équipe sur chaque combat (null : aucune à choisir), imposée ensuite à tous les joueurs.
 * `seuils` : pour chaque attaquant, la note « reliques » obtenue avec 32, 26, 20, 13 et 6 améliorations utiles. Une même lettre veut ainsi dire la même
 *   qualité de reliques pour tous, que ses dégâts montent beaucoup (Castorice) ou peu (Luciole) avec elles.
 * Équipe : la meilleure « équipe de rêve » du personnage dans chaque mode, son attaquant en premier.
 */
import { writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { D, compteReference } from "./reference.mjs";
import { Banc, DATA, MODES, VERSIONS } from "./combats.mjs";

import { partiesDuBanc, preparerNote, finirNote } from "../../assets/js/domain/note.js";
import { evaluerEquipe } from "../../assets/js/domain/sim/modes.js";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
import { role } from "./roles.mjs";
import { temoin } from "./temoin.mjs";

const ROLLS = [32, 26, 20, 13, 6], COMBATS = 5;
/** Bénédiction de chaque combat pour ces équipes : [[mode, équipe], …] → [[choix, …], …]. */
function choisir(l) {
  const B = {};
  return l.map(([mode, m]) => { const b = (B[mode] ||= new Banc(mode, {})), c = b.note(m, undefined, { deb: 50, n: 1 }).choix; return b.noeuds.map((_, k) => c[k] || null); });
}
/** Notes « reliques » de chaque attaquant selon ses améliorations, rendues décroissantes : la mesure bouge d'environ 1 point. */
function mesurer(l, banc) {
  const persos = D("reference/persos").persos, cones = Object.values(D("reference/cones").cones), parties = partiesDuBanc(banc, Object.fromEntries(MODES.map((m) => [m, D(`modes/${m}`)])));
  const jouer = (x) => { definirGlobaux(globauxDuCompte(x.personnages)); return evaluerEquipe({ ...x, DATA }, { ...x, n: COMBATS }); };
  return l.map((kit) => {
    let ref = null;
    const n = ROLLS.map((rolls) => {
      if (rolls === 26) return 1;
      const x = preparerNote(compteReference({ rolls })[kit], { banc, persos, cones, parties });
      ref ||= x.taches.filter((y) => y.v === 0).map(jouer);
      return finirNote(x, [...ref, ...x.taches.filter((y) => y.v === 1).map(jouer)]).reliques;
    });
    for (let i = 1; i >= 0; i--) n[i] = Math.max(1, n[i]);
    for (let i = 2; i < 5; i++) n[i] = Math.min(n[i], n[i - 1]);
    n[0] = Math.max(1.01, n[0]); n[1] = 0.99; // la référence (1) vaut toujours A
    for (let i = 2; i < 5; i++) n[i] = Math.min(n[i], n[i - 1] - 0.01);
    return n.map((v) => Math.round(v * 1000) / 1000);
  });
}
if (!isMainThread) parentPort.postMessage(workerData.banc ? mesurer(workerData.l, workerData.banc) : choisir(workerData.l));
else {
  const version = D("tierlist/index").versions[0].id, T = D(`tierlist/${version}`), kit = Object.fromEntries(Object.values(compteReference()).map((p) => [p.gameId, p.id]));
  const equipes = {};
  for (const mode of MODES) for (const [role, { liste }] of Object.entries(T.modes[mode]).filter(([k]) => k !== "combats")) for (const x of liste) {
    if (x.ex) continue;
    const l = x.equipes.filter((e) => e[0] === "reve").map((e) => (role === "attaquant" ? e.slice(1) : e[2])).sort((a, b) => a[1] - b[1])[0];
    if (l) (equipes[kit[x.id]] ||= {})[mode] = l[0].map((id) => kit[id]);
  }
  /** Partage `l` entre les cœurs ; résultats dans l'ordre. */
  const partager = async (l, banc) => {
    const n = availableParallelism(), res = [];
    await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, ko) => {
      new Worker(new URL(import.meta.url), { workerData: { l: l.filter((_, k) => k % n === i), banc } }).on("error", ko).on("message", (r) => { r.forEach((x, k) => { res[i + k * n] = x; }); ok(); });
    })));
    return res;
  };
  const taches = Object.entries(equipes).flatMap(([x, e]) => Object.entries(e).filter(([mode]) => mode !== "chaos").map(([mode, m]) => [x, mode, m])), choix = {};
  (await partager(taches.map((x) => x.slice(1)))).forEach((r, k) => { const [x, mode] = taches[k]; (choix[x] ||= {})[mode] = r; });
  const banc = { version, saisons: Object.fromEntries(MODES.map((m) => [m, VERSIONS[version][m]])), equipes, choix }, P = compteReference(), att = Object.keys(equipes).filter((x) => role(P[x]) === "attaquant");
  const seuils = await partager(att, banc);
  writeFileSync(new URL("../../data/reference/banc-note.json", import.meta.url), JSON.stringify({ ...banc, seuils: Object.fromEntries(att.map((x, i) => [x, seuils[i]])), calcul: temoin(banc) }) + "\n");
  console.log(version, Object.keys(equipes).length, "personnages");
}
