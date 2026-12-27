/**
 * generer_guides_jeu.mjs — recommandations officielles du jeu → assets/js/domain/sim/guides-jeu.js
 *
 *   JEU=/chemin/turnbasedgamedata REF=v48 node tools/generer_guides_jeu.mjs
 *
 * Sources : ExcelOutput/AvatarRelicRecommend(LD).json (ensembles, statistiques principales, sous-statistiques) et
 * AvatarEquipRecommend(LD).json (cônes) ; objectifs chiffrés : data/reference/guides-objectifs.json.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const R = new URL("../", import.meta.url), JEU = process.env.JEU || "/home/user/dimbreathbot/turnbasedgamedata", REF = process.env.REF || "v48";
const lire = (f) => { try { return JSON.parse(execFileSync("git", ["-C", JEU, "show", `${REF}:ExcelOutput/${f}.json`], { maxBuffer: 1e9, stdio: ["ignore", "pipe", "ignore"] })); } catch { return []; } };
const CLE = { HPAddedRatio: "hp_pct", AttackAddedRatio: "atk_pct", DefenceAddedRatio: "def_pct", CriticalChanceBase: "cr", CriticalDamageBase: "cd", StatusProbabilityBase: "ehr", HealRatioBase: "heal", SpeedDelta: "spd", SPRatioBase: "err", BreakDamageAddedRatioBase: "brk", StatusResistanceBase: "res", HPDelta: "hp", AttackDelta: "atk", DefenceDelta: "def" };
const cle = (p) => { if (CLE[p]) return CLE[p]; if (/AddedRatio$/.test(p)) return "dmg"; throw new Error(`propriété inconnue : ${p}`); };
const cles = (l) => [...new Set((l || []).map(cle))];
const cones = new Map([...lire("AvatarEquipRecommend"), ...lire("AvatarEquipRecommendLD")].map((x) => [x.AvatarID, x.EquipmentList]));
const objectifs = JSON.parse(readFileSync(new URL("data/reference/guides-objectifs.json", R), "utf8"));
const sortie = {};
for (const x of [...lire("AvatarRelicRecommend"), ...lire("AvatarRelicRecommendLD")]) {
  // Le premier choix de chaque emplacement (PropertyList), puis les autres statistiques acceptées.
  const un = Object.fromEntries(x.PropertyList.map((y) => [y.RelicType, y.PropertyType]));
  const o = objectifs.persos[x.AvatarID] || (x.AvatarID > 8000 && objectifs.persos[x.AvatarID - 1]); // Pionnière : même kit que le Pionnier
  sortie[x.AvatarID] = {
    s4: x.Set4IDList, s2: x.Set2IDList,
    mains: { corps: cles([un.BODY, ...x.PropertyList3]), pieds: cles([un.FOOT, ...x.PropertyList4]), sphere: cles([un.NECK, ...x.PropertyList5]), corde: cles([un.OBJECT, ...x.PropertyList6]) },
    subs: cles(x.SubAffixPropertyList), cones: cones.get(x.AvatarID) || [],
    ...(o ? { cibles: o.cibles, url: o.url || `https://www.icy-veins.com/honkai-star-rail/${o.slug}-guide-best-builds`, site: o.nom || "Icy Veins" } : {}),
  };
}
writeFileSync(new URL("assets/js/domain/sim/guides-jeu.js", R), `/**
 * guides-jeu.js — pièces recommandées par le jeu pour chaque personnage (clé : id du jeu). FICHIER GÉNÉRÉ par
 * tools/generer_guides_jeu.mjs : ne pas modifier à la main. \`cibles\` : objectifs chiffrés d'un guide web, s'il y en a un.
 */
export const GUIDES_JEU = {\n${Object.entries(sortie).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n};\n`);
console.log(Object.keys(sortie).length, "personnages");
