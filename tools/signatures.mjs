/**
 * signatures.mjs — cône signature de chaque 5★ → data/reference/signatures.json, et les lignes `classement_persos` de supabase/classement.sql.
 *   node tools/signatures.mjs   après l'ajout d'un personnage. Rejouer ensuite dans la base l'insertion affichée : sans elle, le classement le refuse.
 * Règle : le premier cône du guide stratégique de HoYoverse. Il cite un autre cône pour trois anciens personnages, dont le cône est resté hors des guides :
 * Clara 23002 et Bailu 23013 (« Featured Characters »), Jingliu 23014 (elle y parle) — honkai-star-rail.fandom.com, Something_Irreplaceable,
 * Time_Waits_for_No_One, I_Shall_Be_My_Own_Sword. 4★ et Pionnier : aucun.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { compteReference } from "./tierlist/reference.mjs";
import { CONES } from "../assets/js/domain/sim/catalogue-cones.js";

const lire = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url)));
const EXCEPTIONS = { 1107: 23002, 1211: 23013, 1212: 23014 };
const persos = lire("data/reference/persos.json").persos, guides = lire("data/reference/guides-hoyolab.json").persos;
const cones = {};
for (const [id, p] of Object.entries(persos)) if (p.rarete === 5 && Number(id) < 8000) {
  const c = String(EXCEPTIONS[id] || ((guides[id] || {}).cones || [])[0] || "");
  if (/^23/.test(c)) cones[id] = c; else console.log("sans cône signature connu :", id, p.nom);
}
if (new Set(Object.values(cones)).size !== Object.keys(cones).length) throw new Error("un cône pour deux personnages");
writeFileSync(new URL("../data/reference/signatures.json", import.meta.url), `${JSON.stringify({ source: "HoYoLAB, guide stratégique de HoYoverse, premier cône ; Clara, Bailu et Jingliu : honkai-star-rail.fandom.com", consulte: "2026-12-31", cones })}\n`);

const q = (x) => (x ? `'${x}'` : "null");
const lignes = Object.keys(lire("data/reference/banc-note.json").equipes).sort().map((kit) => {
  const g = compteReference()[kit].gameId, c = cones[g], cat = c && CONES.find((x) => String(x.idJeu) === c);
  return `  ('${kit}', '{${Number(g) > 8000 ? `${g - 1},` : ""}${g}}', ${q(c)}, ${q(cat && cat.id)})`;
});
const sql = `insert into public.classement_persos (perso, jeu, cone, cat) values\n${lignes.join(",\n")}\non conflict (perso) do update set jeu = excluded.jeu, cone = excluded.cone, cat = excluded.cat;`;
const f = new URL("../supabase/classement.sql", import.meta.url), avant = readFileSync(f, "utf8"), motif = /insert into public\.classement_persos[\s\S]*?excluded\.cat;/;
if (motif.test(avant)) writeFileSync(f, avant.replace(motif, sql));
console.log(sql);
