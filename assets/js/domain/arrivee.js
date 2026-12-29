/** arrivee.js — petits calculs de l'écran d'arrivée des personnages (ui/arrivee.js). */
import { t } from "../core/langue.js";
import { retrouver } from "./mihomo.js";
import { GROUPES, personneDe } from "./groupes.js";

/** Chiffres du compte, montrés tour à tour pendant l'attente. */
export function faits(l) {
  const rel = l.flatMap((p) => p.reliques || []), max = rel.filter((r) => r && Number(r.niveau) >= 15).length;
  const vif = l.filter((p) => p.stats && p.stats.spd > 0).sort((a, b) => b.stats.spd - a.stats.spd)[0];
  return [
    `${l.filter((p) => p.rarete !== 4).length} personnages 5 étoiles sur ${l.length}`,
    `${l.filter((p) => p.cone).length} cônes de lumière équipés`,
    max && `${max} reliques au niveau 15`,
    vif && `${t("Le plus rapide :")} ${t(vif.nom)}, ${Math.round(vif.stats.spd)} ${t("VIT")}`,
  ].filter(Boolean).map((x) => t(x));
}

/** Plus grande case qui laisse tout tenir à l'écran, la place des Voies comprise. */
export function taille(n, larg, haut) {
  let s = 76;
  while (s > 26 && Math.ceil(n / Math.floor((Math.min(1000, larg - 32) + 6) / (s + 6))) * (s + 6) + s > haut - (larg < 600 ? 405 : 330)) s -= 1;
  return s;
}

const proche = (a, b) => a.k === b.k && Math.abs(a.v - b.v) <= 0.3; // deux sources HoYoLAB n'arrondissent pas pareil
const memeRelique = (a, b) => a.set === b.set && a.niveau === b.niveau && proche(a.main, b.main) && a.subs.length === b.subs.length && a.subs.every((x) => b.subs.some((y) => proche(x, y)));
/**
 * Ce que l'import change pour un personnage, d'après les fiches d'avant : { nouveau: true }, { quoi: ["cône", …] }, ou null si rien n'a bougé.
 * Rien non plus au premier import (tout serait nouveau), ni pour une fiche jamais lue en jeu.
 */
export function changement(avant, p) {
  if (!Object.values(avant).some((x) => x.source === "hoyolab" && !x.nonLu)) return null;
  const a = retrouver(avant, p);
  if (!a) return { nouveau: true };
  if (a.nonLu || p.nonLu || a.source !== "hoyolab") return null;
  const plus = (x, y) => x != null && y != null && y > x, quoi = [];
  if (plus(a.niveau, p.niveau)) quoi.push("niveau");
  if (plus(a.eidolon, p.eidolon)) quoi.push("eidolon");
  const c = a.cone, d = p.cone;
  if (d && (!c || String(c.idJeu || c.nom) !== String(d.idJeu || d.nom) || plus(c.s, d.s) || plus(c.niveau, d.niveau))) quoi.push("cône");
  const r = p.reliques || [], q = a.reliques || [];
  if (r.length && (r.length !== q.length || r.some((x) => { const y = q.find((z) => z.slot === x.slot); return !y || !memeRelique(y, x); }))) quoi.push("reliques");
  const mieux = (x = {}, y = {}) => Object.keys(y).some((k) => k in x && Number(y[k]) > Number(x[k]));
  if (mieux(a.niveauxComp, p.niveauxComp) || mieux(a.traces, p.traces)) quoi.push("traces");
  return quoi.length ? { quoi } : null;
}

const LIES = GROUPES.map((g) => String(g[0]));
/**
 * Fiches ajoutées à la main que HoYoLAB ne connaît pas (il rend tous les personnages possédés) : à garder ou à supprimer au choix du joueur.
 * Jamais le Pionnier ni March 7th (une seule Voie rendue), ni celles qu'il a déjà choisi de garder.
 */
export function enTrop(personnages, recus) {
  if (!recus.length) return [];
  const connues = new Set(recus.map((r) => retrouver(personnages, r)?.id));
  return Object.values(personnages).filter((p) => !connues.has(p.id) && (p.source || "manuel") === "manuel" && !p.garde && !LIES.includes(personneDe(p)));
}
