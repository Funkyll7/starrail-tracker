/** Temporaire : tâches de pulls-duree.mjs sur les 16 comptes tirés au sort, pour comparer deux règles d'avenir.js. node tools/mesure/pulls-regle.mjs <sortie> <i/n> [modes] */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { compteTire, saisonDu, mesurer } from "./pulls-duree.mjs";
const [O, pn, modes = "chaos,ombre,fiction"] = process.argv.slice(2), [i, n] = pn.split("/").map(Number); let k = 0;
mkdirSync(O, { recursive: true });
for (const v of [0, -2, 4, 8]) for (const graine of [1, 2, 3, 4]) for (const t0 of ["2024-09-15", "2025-03-01", "2025-07-15", "2025-12-20"]) for (const mode of modes.split(",")) {
  const f = `${O}/${mode}-${t0}-${graine}-${v}.json`;
  if (k++ % n !== i || existsSync(f)) continue;
  const { essais, suite } = compteTire(t0, graine * 1000 + Number(t0.replace(/-/g, "")), 8), { date, compte } = suite[v], s = saisonDu(mode, date);
  if (s) writeFileSync(f, JSON.stringify({ mode, t0, graine, v, date, saison: s.id, res: await mesurer(mode, s, compte, essais) }));
}
