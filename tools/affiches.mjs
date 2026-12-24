/**
 * affiches.mjs — boss mis en avant sur l'accueil, par mode et par saison → data/affiches.json (petit fichier lu au démarrage).
 * Pour chaque partie du dernier étage normal : l'ennemi du plus haut rang (puis le plus de PV) de la dernière vague.
 *   node tools/affiches.mjs     (à relancer après extraire_modes.py)
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const R = new URL("../", import.meta.url).pathname;
const lire = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`, "utf8"));
const E = lire("ennemis");
const RANG = { BigBoss: 5, LittleBoss: 4, Elite: 3, MinionLv2: 2, Minion: 1 };
const chef = (vagues) => (vagues || []).flat().map((k) => E[k]).filter(Boolean)
  .sort((a, b) => (RANG[b.rang] || 0) - (RANG[a.rang] || 0) || b.pv - a.pv)[0];
const out = {};
for (const mode of ["chaos", "fiction", "ombre", "arbitrage"]) {
  out[mode] = {};
  for (const s of lire(mode)) {
    const etages = (s.etages || []).filter((e) => !e.objectifSpecial);
    const parties = s.niveaux || (etages.length ? etages[etages.length - 1].moities : []);
    const l = parties.map((p) => chef(p.vagues)).filter(Boolean)
      .map((e) => ({ nom: e.nom, image: e.figure || e.icone })).filter((e) => existsSync(`${R}assets/img/ennemis/${e.image}.webp`));
    out[mode][s.id] = l.filter((e, i) => l.findIndex((x) => x.image === e.image) === i);
  }
}
writeFileSync(`${R}data/affiches.json`, JSON.stringify(out));
