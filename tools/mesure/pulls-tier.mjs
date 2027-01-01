/**
 * Page Pulls : que vaut la tier list à la place des saisons passées ? Sur les comptes de pulls-duree.mjs, accord (rangs) du classement du jour avec l'utilité mesurée 24, 36 et 48 semaines plus tard.
 *   node tools/mesure/pulls-duree.mjs avec GRAINES=1,2,3,4 V=0,1,-1,-2,-3,4,6,8 OUT=<dossier>, puis node tools/mesure/pulls-tier.mjs <dossier>
 * Limite : la tier list d'aujourd'hui juge des comptes de 2024 et 2025.
 */
import { existsSync, readFileSync } from "node:fs";
import { D } from "../tierlist/reference.mjs";
import { classer, cleSaison, equiperAvenir, valeurPassee } from "../../assets/js/domain/avenir.js";

const REF = equiperAvenir(D("reference/persos").persos, Object.values(D("reference/cones").cones), { rolls: 20 }), TIER = D("tierlist/index"), MODES = ["chaos", "ombre", "fiction"];
const moy = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const rangs = (l) => l.map((x) => l.filter((y) => y < x).length + (l.filter((y) => y === x).length - 1) / 2);
const accord = (a, b) => { const [x, y] = [rangs(a), rangs(b)], [p, q] = [moy(x), moy(y)], s = (f) => x.reduce((t, _, i) => t + f(x[i] - p, y[i] - q), 0); return s((u, v) => u * v) / (Math.sqrt(s((u) => u * u) * s((_, v) => v * v)) || 1); };
const REGLES = { "saison en cours": [[0], false], "en cours + tier list": [[0], true], "en cours + suivante": [[0, 1], false], "en cours + suivante + tier list": [[0, 1], true], "en cours + trois d'avant": [[0, -1, -2, -3], false] };
const S = Object.fromEntries(Object.keys(REGLES).map((k) => [k, []]));
for (const t of ["2024-09-15", "2025-03-01", "2025-07-15", "2025-12-20"]) for (const g of [1, 2, 3, 4]) {
  const lire = (vs) => Object.fromEntries(vs.flatMap((v, i) => MODES.map((m) => [cleSaison(m, i), `${process.argv[2]}/${m}-${t}-${g}-${v}.json`])).filter(([, f]) => existsSync(f)).map(([k, f]) => [k, JSON.parse(readFileSync(f)).res])); // Ombre : pas de saison avant l'été 2024
  const ids = Object.keys(lire([0]).chaos), valeurs = Object.fromEntries(ids.map((x) => [x, valeurPassee(TIER, REF[x].gameId)]));
  const note = (p, v) => { const l = classer(p, ids, ids, v); return ids.map((x) => l.find((y) => y.id === x).note); }, vrai = note(lire([4, 6, 8]));
  for (const [k, [vs, tier]] of Object.entries(REGLES)) S[k].push(accord(note(lire(vs), tier ? valeurs : {}), vrai));
}
const ref = S["en cours + trois d'avant"];
for (const [n, l] of Object.entries(S)) { const d = l.map((x, i) => x - ref[i]), m = moy(d); console.log(n.padEnd(32), moy(l).toFixed(3), `écart ${m.toFixed(3)} ± ${Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (d.length - 1) / d.length).toFixed(3)}`); }
