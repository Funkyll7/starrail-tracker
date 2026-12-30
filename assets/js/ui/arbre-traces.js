/**
 * arbre-traces.js — données des écrans « Traces » et « Eidolons ».
 *
 * Places et lignes de l'arbre : celles du calculateur d'amélioration de HoYoLAB (composant
 * « GtTraceGraph », carré de 690), une forme par Voie et une propre à Aha (1511), dans
 * data/reference/arbres-forme.json. Contenu des points : data/reference/arbres.json (tools/extraire_arbres.py).
 */

import { avecBeta } from "../domain/beta.js";

let arbres = null;
export function chargerArbres() {
  if (!arbres) arbres = fetch("data/reference/arbres.json").then((r) => (r.ok ? r.json() : {})).then(avecBeta("data/reference/arbres.json")).catch(() => ({}));
  return arbres;
}
let formes = null;
export function chargerFormes() {
  if (!formes) formes = fetch("data/reference/arbres-forme.json").then((r) => (r.ok ? r.json() : {})).then(avecBeta("data/reference/arbres-forme.json")).catch(() => ({}));
  return formes;
}

let imgsEido = null;
/** Persos dont on a les vraies illustrations d'éclats (tools/extraire_eidolons.py). */
export function chargerImgsEidolons() {
  if (!imgsEido) imgsEido = fetch("data/eidolons-img.json").then((r) => (r.ok ? r.json() : [])).then(avecBeta("data/eidolons-img.json")).then((l) => new Set(l.map(String))).catch(() => new Set());
  return imgsEido;
}
let exEido = null;
/** Eidolons d'affinité « Ex » (jeu 4.7) : data/reference/ex-eidolons.json (tools/extraire_ex.py). */
export function chargerEx() {
  if (!exEido) exEido = fetch("data/reference/ex-eidolons.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return exEido;
}
