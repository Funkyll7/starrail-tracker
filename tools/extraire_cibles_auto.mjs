// Choix de cible de l'auto-combat : poids de chaque personnage, lus dans les fichiers du jeu.
//   node tools/extraire_cibles_auto.mjs <dossier du dépôt de données du jeu>
// Écrit data/modes/ia.json « _cibles » : { kit: { normale | comp : { groupe: poids } } } (ComplexSkillAIGlobalGroup/Avatar/*, Skill01 / Skill02).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { kitPour } from "../assets/js/domain/sim/profils.js";
const depot = process.argv[2];
const lire = (f) => JSON.parse(execFileSync("git", ["show", `HEAD:${f}`], { cwd: depot, maxBuffer: 1 << 28 }));
const GROUPES = { BasePp_Common_SingleAttack: "pv", BasePp_Common_WeakBreak: "faible", AddpP_Common_SelfNeighbour: "voisins", BasePp_Common_StrongEnemiyPriority: "fort" };
const sortie = {}, inconnus = {};
for (const a of lire("ExcelOutput/AvatarConfig.json")) {
  const kit = kitPour({ nom: "", gameId: a.AvatarID });
  if (!kit || !a.AIPath || sortie[kit]) continue;
  let ia;
  try { ia = lire(a.AIPath); } catch { continue; }
  const o = {};
  for (const [cle, sk] of [["normale", "Skill01"], ["comp", "Skill02"]]) {
    const g = ia.SkillMap && ia.SkillMap[sk] && ia.SkillMap[sk].ComplexSkillAI;
    if (!g) continue;
    const p = {};
    for (const x of g.Groups || []) {
      const w = x.Weight ? x.Weight.Value : 1;
      if (GROUPES[x.GroupName]) p[GROUPES[x.GroupName]] = w; else (inconnus[x.GroupName] ||= []).push(`${kit}.${cle}`);
    }
    if (Object.keys(p).length) o[cle] = p;
  }
  if (Object.keys(o).length) sortie[kit] = o;
}
const f = new URL("../data/modes/ia.json", import.meta.url);
const brut = readFileSync(f, "utf8");
const d = JSON.parse(brut);
d._cibles = sortie;
const ind = /^\{\n( +)/.exec(brut);
writeFileSync(f, JSON.stringify(d, null, ind ? ind[1].length : 0) + (brut.endsWith("\n") ? "\n" : ""));
console.log(Object.keys(sortie).length, "personnages");
for (const [k, v] of Object.entries(inconnus)) console.log(k, v.length, v.slice(0, 4).join(" "));
