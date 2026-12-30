/**
 * mesure.mjs — chiffres affichés d'un attaquant : sa meilleure équipe rejouée sur des graines neuves, puis avec un cône facile à obtenir.
 *   node tools/tierlist/mesure.mjs <mode> <perso> <dossier> <sortie.json>
 */
import { writeFileSync } from "node:fs";
import { Banc, moy, POINTS_MAX } from "./combats.mjs";
import { bassin } from "./publier.mjs";
import { compteReference } from "./reference.mjs";

const N = 10, [mode, brut, dossier, sortie] = process.argv.slice(2), X = brut.replace("@ex", ""), ex = brut !== X && X;
const eq = bassin(dossier, mode, ex ? "x" : "a").get(X), c = { equipe: eq && eq[0].m };
if (!c.equipe) { writeFileSync(sortie, JSON.stringify({ mode, x: X, equipe: null })); process.exit(0); }
const B = new Banc(mode, { ex }), choix = B.note(c.equipe, undefined, { n: 2, deb: 300 }).choix, parts = B.parts(c.equipe, B.noeuds.map((_, k) => k), choix), o = { n: N, deb: 400, choix };
const r = B.note(c.equipe, undefined, o), l = r.d.flatMap((x) => x.l), t = r.d.flatMap((x) => x.t.map(Math.log));
// Incertitude du hasard des combats seulement : écart type à l'intérieur de chaque combat, sur la moyenne des logarithmes.
const dans = moy(r.d.map((x) => { const y = x.t.map(Math.log), m = moy(y); return y.reduce((a, v) => a + (v - m) ** 2, 0) / (N - 1); }));
const S = B.P[X], A = compteReference({ cone: "accessible", ex })[X];
const libre = A.cone.idJeu === S.cone.idJeu ? null : (B.P[X] = A, B.note(c.equipe, undefined, o).temps);
writeFileSync(sortie, JSON.stringify({
  mode, x: X, equipe: c.equipe, temps: r.temps, erreur: Math.sqrt(dans / t.length), parNoeud: r.parNoeud.map(Math.round), noeuds: B.noeuds.map((x) => x.nom),
  victoires: moy(l.map((x) => x.v)), pleins: moy(l.map((x) => (x.p >= POINTS_MAX ? 1 : 0))), cycles: moy(l.map((x) => x.c)), points: Math.round(moy(l.map((x) => x.p))), parts,
  cone: S.cone, coneLibre: libre && { ...A.cone, rapport: libre / r.temps },
}));
