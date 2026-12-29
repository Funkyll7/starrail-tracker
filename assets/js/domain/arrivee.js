/** arrivee.js — petits calculs de l'écran d'arrivée des personnages (ui/arrivee.js). */
import { t } from "../core/langue.js";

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
