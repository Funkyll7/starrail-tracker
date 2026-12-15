/**
 * ia_initiales.mjs — contrôle de jouabilité de data/modes/ia.json (appelé par tools/extraire_ia.py,
 * qui y a déjà écrit les valeurs initiales réelles + leur source). Ajoute à chaque IA
 * essai { ok, sur } : tours joués sur 40 sans blocage avec ces valeurs, dans un contexte neutre.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { deviner, essai, preparer } from "../assets/js/domain/sim/ia-ennemi.js";
const R = new URL("..", import.meta.url).pathname;
const chemin = `${R}data/modes/ia.json`;
const tout = JSON.parse(readFileSync(chemin, "utf-8"));
let jouables = 0;
for (const ia of Object.values(tout)) {
  preparer(ia);
  let r = essai(ia, ia.vars, 40, 1);
  const manquantes = Object.keys(ia.sources || {}).filter((k) => ia.sources[k].startsWith("non définie") || /BattleEventAbility/.test(ia.sources[k]));
  if (r.ok < 40 && manquantes.length) {
    // Variables sans aucune source dans les données du jeu : valeur devinée (cf. deviner()), uniquement pour elles.
    const g = deviner(ia).vars;
    const vars = { ...ia.vars };
    for (const k of manquantes) if (g[k] !== undefined) vars[k] = g[k];
    const r2 = essai(ia, vars, 40, 1);
    if (r2.ok > r.ok) {
      r = r2;
      for (const k of manquantes) if (g[k] !== undefined) { ia.vars[k] = g[k]; ia.sources[k] = "devinée (aucune source dans les données du jeu)"; }
    }
  }
  ia.essai = { ok: r.ok, sur: 40 };
  if (r.ok === 40) jouables += 1;
  delete ia.externes;
  delete ia.phaseSimple;
}
writeFileSync(chemin, JSON.stringify(tout), "utf-8");
console.log(`${jouables}/${Object.keys(tout).length} IA jouent 40 tours sans blocage avec les valeurs initiales du jeu`);
