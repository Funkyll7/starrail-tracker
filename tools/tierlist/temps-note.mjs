/**
 * temps-note.mjs — écrit data/reference/temps-note.json : les combats des références de la note (domain/note.js), déjà joués. Un téléphone n'a plus que ceux du joueur à faire.
 *   node tools/tierlist/temps-note.mjs [--tout]   après temoin.mjs, un changement de styles.json ou de référence. Garde ce qui n'a pas changé ; --tout refait tout.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { D, compteReference } from "./reference.mjs";
import { DATA, MODES } from "./combats.mjs";
import { partiesDuBanc, preparerNote, mesuresDe } from "../../assets/js/domain/note.js";
import { evaluerEquipe } from "../../assets/js/domain/sim/modes.js";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";

if (!isMainThread) parentPort.on("message", (y) => { definirGlobaux(globauxDuCompte(y.personnages)); parentPort.postMessage(evaluerEquipe({ ...y, DATA }, y)); });
/** Joue des tâches de note sur tous les cœurs ; résultats dans l'ordre. */
export async function jouer(taches) {
  const res = []; let i = 0;
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise((ok, ko) => {
    const w = new Worker(new URL(import.meta.url)); let k;
    const suite = () => { if (i >= taches.length) { w.terminate(); ok(); } else w.postMessage(taches[(k = i++)]); };
    w.on("message", (r) => { res[k] = { limite: r.limite, l: r.l }; suite(); }).on("error", ko); suite();
  })));
  return res;
}
export const donnees = () => {
  const banc = D("reference/banc-note"), [persos, cones] = [D("reference/persos").persos, Object.values(D("reference/cones").cones)];
  return { banc, persos, cones, styles: D("reference/styles").styles, parties: partiesDuBanc(banc, Object.fromEntries(MODES.map((m) => [m, D(`modes/${m}`)]))) };
};
if (isMainThread && process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const SIG = D("reference/signatures").cones, url = new URL("../../data/reference/temps-note.json", import.meta.url), O = donnees(), R = compteReference();
  let avant = {};
  try { const j = JSON.parse(readFileSync(url)); if (j.calcul === O.banc.calcul && !process.argv.includes("--tout")) avant = j.temps; } catch { /* premier passage */ }
  const temps = {};
  let n = 0;
  // Dix personnages à la fois : un arrêt ne perd que le lot en cours.
  const kits = Object.keys(O.banc.equipes).sort();
  for (let i = 0; i < kits.length; i += 10) {
    // Une préparation pour la lettre, puis une par style pour les catégories du classement. Sans l'équipement de base, quand le style en veut un autre.
    const x = kits.slice(i, i + 10).flatMap((kit) => { const y = preparerNote(R[kit], { ...O, temps: avant }), sig = SIG[R[kit].gameId]; return [y, ...y.scenes.map((_, style) => preparerNote(R[kit], { ...O, temps: avant, style, cats: { e0s1: sig, e2s1: sig } }))]; }).map((y) => {
      const utiles = new Set(y.l.filter(Boolean).flatMap((s) => [s.ref, s.refNue, s.egal, s.egalNue, ...Object.values(s.guides || {})])), deja = new Set(); return { ...y, utiles, deja, taches: y.taches.filter((z) => utiles.has(z.m)) };
    });
    const vues = new Set(); for (const y of x) y.taches = y.taches.filter((z) => { const c = y.mesures[z.m].cle; if (vues.has(c) && !y.deja.has(c)) return false; vues.add(c); y.deja.add(c); return true; });
    const res = await jouer(x.flatMap((y) => y.taches));
    for (const y of x) { const neufs = mesuresDe(y, res.splice(0, y.taches.length)); n += Object.keys(neufs).length; for (const [k, m] of y.mesures.entries()) if (y.utiles.has(k) && (m.vu || neufs[m.cle])) temps[m.cle] = m.vu || neufs[m.cle]; }
    const reste = i + 10 < kits.length ? { ...avant, ...temps } : temps;
    writeFileSync(url, `{"calcul":"${O.banc.calcul}","temps":{\n${Object.entries(reste).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}}\n`);
  }
  console.log(Object.keys(temps).length, "références,", n, "jouées");
}
