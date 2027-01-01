/**
 * parts.mjs — part des dégâts de son équipe que chaque personnage fait lui-même, dans ses équipes de la tier list (Mémoire du chaos, équipes chère et moyenne).
 * Écrit data/reference/parts.json, lu par la page Pulls. À refaire avec la tier list : node tools/tierlist/parts.mjs
 */
import { writeFileSync } from "node:fs";
import { Banc, VERSION, moy } from "./combats.mjs";
import { D } from "./reference.mjs";

const B = new Banc("chaos"), DE = Object.fromEntries(Object.values(B.P).map((p) => [String(p.gameId), p.id])), parts = {};
for (const [r, { liste }] of Object.entries(D(`tierlist/${VERSION}`).modes.chaos).filter(([, x]) => x.liste)) for (const o of liste.filter((x) => !x.ex)) {
  const l = o.equipes.filter(([g]) => g === "reve" || g === "moyen");
  // Allié : avec ses deux attaquants les plus rapides de chaque palier.
  const eqs = r === "attaquant" ? l.map((e) => e[1]) : ["reve", "moyen"].flatMap((g) => l.filter((e) => e[0] === g).sort((a, b) => a[2][1] - b[2][1]).slice(0, 2).map((e) => e[2][0]));
  const X = DE[o.id];
  parts[X] = Math.round(100 * moy(eqs.flatMap((m) => [0, 1].map((k) => B.jouer(m.map((x) => DE[x]), k, { deb: 200, part: X }).part)))) / 100;
}
writeFileSync(new URL("../../data/reference/parts.json", import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(parts).sort((a, b) => b[1] - a[1]))) + "\n");
