/**
 * banc.mjs — écrit data/reference/banc-note.json : l'équipe et les saisons sur lesquelles la note des builds est jouée (assets/js/domain/note.js).
 *   node tools/tierlist/banc.mjs   (environ une demi-heure, un processus par cœur) à relancer après chaque nouvelle tier list ; les notes d'un autre banc ne se comparent plus.
 * `choix` : la bénédiction qui convient le mieux à cette équipe sur chaque combat (null : aucune à choisir), imposée ensuite à tous les joueurs.
 * `appoint` : les attaquants qui font moins d'un quart des DGT de leur équipe (Sampo avec Kafka) : la durée du combat ne dit rien de leur équipement (domain/note.js).
 * --appoint : garde les équipes et les bénédictions, refait seulement cette liste.
 * Équipe : la meilleure « équipe de rêve » du personnage dans chaque mode, son attaquant en premier.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { D, compteReference } from "./reference.mjs";
import { Banc, DATA, MODES, VERSIONS } from "./combats.mjs";

import { partiesDuBanc, preparerNote } from "../../assets/js/domain/note.js";
import { evaluerEquipe } from "../../assets/js/domain/sim/modes.js";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
import { role } from "./roles.mjs";
import { temoin } from "./temoin.mjs";

const JSONU = new URL("../../data/reference/banc-note.json", import.meta.url);
/** Bénédiction de chaque combat pour ces équipes : [[mode, équipe], …] → [[choix, …], …]. */
function choisir(l) {
  const B = {};
  return l.map(([mode, m]) => { const b = (B[mode] ||= new Banc(mode, {})), c = b.note(m, undefined, { deb: 50, n: 1 }).choix; return b.noeuds.map((_, k) => c[k] || null); });
}
/** Part des DGT de l'équipe que chaque attaquant de `l` fait lui-même, équipé comme la référence (1 : un soutien ou un soigneur, pas mesuré). */
function mesurer(l, banc) {
  const persos = D("reference/persos").persos, cones = Object.values(D("reference/cones").cones), parties = partiesDuBanc(banc, Object.fromEntries(MODES.map((m) => [m, D(`modes/${m}`)])));
  const G = compteReference();
  return l.map((kit) => {
    if (role(G[kit]) !== "attaquant") return 1;
    const parts = preparerNote(G[kit], { banc, persos, cones, parties }).taches.filter((y) => y.v === 0).map((x) => {
      definirGlobaux(globauxDuCompte(x.personnages));
      globalThis.SOURCES = {};
      evaluerEquipe({ ...x, DATA }, { ...x, n: 2 });
      const s = Object.entries(globalThis.SOURCES), tot = (y) => y.reduce((t, [, z]) => t + z.d, 0);
      globalThis.SOURCES = null;
      return tot(s.filter(([k]) => k.startsWith(`${kit} |`))) / tot(s);
    });
    return parts.reduce((t, x) => t + x, 0) / parts.length;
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
  if (process.argv.includes("--appoint")) { const { version, saisons, equipes, choix } = JSON.parse(readFileSync(JSONU)); banc = { version, saisons, equipes, choix }; }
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
  const parts = await partager(l, banc);
  writeFileSync(JSONU, JSON.stringify({ ...banc, appoint: l.filter((_, i) => parts[i] < 0.25), calcul: temoin(banc) }) + "\n");
  console.log(banc.version, l.length, "personnages");
}
