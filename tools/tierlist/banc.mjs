/**
 * banc.mjs — écrit data/reference/banc-note.json : l'équipe et les saisons sur lesquelles la note des builds est jouée (assets/js/domain/note.js).
 *   node tools/tierlist/banc.mjs   (environ une demi-heure, un processus par cœur) à relancer après chaque nouvelle tier list ; les notes d'un autre banc ne se comparent plus.
 * `choix` : la bénédiction qui convient le mieux à cette équipe sur chaque combat (null : aucune à choisir), imposée ensuite à tous les joueurs.
 * `seuils` : pour chaque personnage, ce qu'il faut pour SSS, SS, S, A, B, C et D (rangDe, domain/note.js). S : aussi bien que le guide, à un point près. A, B, C, D :
 *   la même chose avec 20, 13, 6 et 0 améliorations utiles au lieu de 26. SS et SSS : ce que donnent des reliques rares mais possibles pour lui (ferme.mjs).
 *   Attaquant : la note « reliques » mesurée en combat. Soutien et survie : le nombre d'améliorations utiles. Une même lettre veut ainsi dire la même qualité
 *   de reliques pour tous, que ses dégâts montent beaucoup (Castorice) ou peu (Luciole) avec elles.
 * --seuils : garde les équipes et les bénédictions, refait seulement les seuils.
 * Équipe : la meilleure « équipe de rêve » du personnage dans chaque mode, son attaquant en premier.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { D, compteReference, ROLLS_REF } from "./reference.mjs";
import { Banc, DATA, MODES, VERSIONS } from "./combats.mjs";

import { partiesDuBanc, preparerNote, finirNote, ameliorationsUtiles } from "../../assets/js/domain/note.js";
import { evaluerEquipe } from "../../assets/js/domain/sim/modes.js";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
import { role } from "./roles.mjs";
import { temoin } from "./temoin.mjs";
import { reliquesRares } from "./ferme.mjs";

const COMBATS = 10, POINT = 0.01;
const JSONU = new URL("../../data/reference/banc-note.json", import.meta.url), arr = (v) => Math.round(v * 100) / 100;
/** Bénédiction de chaque combat pour ces équipes : [[mode, équipe], …] → [[choix, …], …]. */
function choisir(l) {
  const B = {};
  return l.map(([mode, m]) => { const b = (B[mode] ||= new Banc(mode, {})), c = b.note(m, undefined, { deb: 50, n: 1 }).choix; return b.noeuds.map((_, k) => c[k] || null); });
}
/** Seuils de chaque personnage de `l`. Mesure rendue décroissante, un point d'écart au moins entre deux lettres : elle bouge d'environ 1 point. */
function mesurer(l, banc) {
  const persos = D("reference/persos").persos, cones = Object.values(D("reference/cones").cones), parties = partiesDuBanc(banc, Object.fromEntries(MODES.map((m) => [m, D(`modes/${m}`)])));
  const jouer = (x) => { definirGlobaux(globauxDuCompte(x.personnages)); return evaluerEquipe({ ...x, DATA }, { ...x, n: COMBATS }); };
  const G = compteReference(), nus = compteReference({ rolls: 0 });
  return l.map((kit) => {
    const { ss, sss } = reliquesRares(G[kit]);
    if (role(G[kit]) !== "attaquant") {
      const g = ameliorationsUtiles(G[kit], nus[kit]), S = Math.round(g) - 1, SS = Math.max(ss, S + 3);
      let p = S; // peu d'améliorations utiles (Yukong, 6) : chaque lettre garde au moins une d'écart
      return [Math.max(sss, SS + 2), SS, S, ...[20, 13, 6].map((r, i) => (p = Math.max(4 - i, Math.min(p - 1, Math.round((g * r) / ROLLS_REF))))), 1];
    }
    // Jamais moins que le guide et deux améliorations de plus.
    const SS = Math.max(ss, ROLLS_REF + 3), R = [Math.max(sss, SS + 3), SS, 20, 13, 6, 0];
    let ref = null;
    const n = R.map((rolls) => {
      const x = preparerNote(compteReference({ rolls, nbmax: rolls > ROLLS_REF ? 20 : 14 })[kit], { banc, persos, cones, parties });
      ref ||= x.taches.filter((y) => y.v === 0).map(jouer);
      return finirNote(x, [...ref, ...x.taches.filter((y) => y.v === 1).map(jouer)]).reliques;
    });
    if (process.env.DETAIL) console.error(kit, R.join("/"), n.map((v) => v.toFixed(3)).join(" "));
    n.splice(2, 0, 1 - POINT); // S : le guide, à un point près
    n[1] = Math.max(n[1], 1 + 2 * POINT); n[0] = Math.max(n[0], n[1] + POINT);
    for (let i = 3; i < 7; i++) n[i] = Math.min(n[i], n[i - 1] - POINT);
    return n.map(arr);
  });
}
if (!isMainThread) parentPort.postMessage(workerData.banc ? mesurer(workerData.l, workerData.banc) : choisir(workerData.l));
else {
  /** Partage `l` entre les cœurs ; résultats dans l'ordre. */
  const partager = async (l, banc) => {
    const n = availableParallelism(), res = [];
    await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, ko) => {
      new Worker(new URL(import.meta.url), { workerData: { l: l.filter((_, k) => k % n === i), banc } }).on("error", ko).on("message", (r) => { r.forEach((x, k) => { res[i + k * n] = x; }); ok(); });
    })));
    return res;
  };
  let banc;
  if (process.argv.includes("--seuils")) { const { version, saisons, equipes, choix } = JSON.parse(readFileSync(JSONU)); banc = { version, saisons, equipes, choix }; }
  else {
    const version = D("tierlist/index").versions[0].id, T = D(`tierlist/${version}`), kit = Object.fromEntries(Object.values(compteReference()).map((p) => [p.gameId, p.id]));
    const equipes = {};
    for (const mode of MODES) for (const [role, { liste }] of Object.entries(T.modes[mode]).filter(([k]) => k !== "combats")) for (const x of liste) {
      if (x.ex) continue;
      const l = x.equipes.filter((e) => e[0] === "reve").map((e) => (role === "attaquant" ? e.slice(1) : e[2])).sort((a, b) => a[1] - b[1])[0];
      if (l) (equipes[kit[x.id]] ||= {})[mode] = l[0].map((id) => kit[id]);
    }
    const taches = Object.entries(equipes).flatMap(([x, e]) => Object.entries(e).filter(([mode]) => mode !== "chaos").map(([mode, m]) => [x, mode, m])), choix = {};
    (await partager(taches.map((x) => x.slice(1)))).forEach((r, k) => { const [x, mode] = taches[k]; (choix[x] ||= {})[mode] = r; });
    banc = { version, saisons: Object.fromEntries(MODES.map((m) => [m, VERSIONS[version][m]])), equipes, choix };
  }
  const l = Object.keys(banc.equipes);
  const seuils = await partager(l, banc);
  writeFileSync(JSONU, JSON.stringify({ ...banc, seuils: Object.fromEntries(l.map((x, i) => [x, seuils[i]])), calcul: temoin(banc) }) + "\n");
  console.log(banc.version, l.length, "personnages");
}
