// Découpe en coups de chaque attaque des personnages (HitSplitRatio), lue dans les fichiers du jeu.
//   node tools/extraire_coups.mjs <dossier du dépôt de données du jeu>
// Écrit data/modes/ia.json « _coups » : { kit: { "type|robustesse": [parts] } }, type = basic | skill | ult, robustesse en unités du simulateur (jeu / 3).
// Sert quand une Rupture tombe au milieu d'une attaque : les coups suivants frappent un ennemi rompu (encCoup0, battle.js).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { kitPour } from "../assets/js/domain/sim/profils.js";
const depot = process.argv[2];
const git = (...a) => execFileSync("git", a, { cwd: depot, maxBuffer: 1 << 28 }).toString();
const lire = (f) => JSON.parse(git("show", `HEAD:${f}`));
const TYPES = { Normal: "basic", BPSkill: "skill", Ultra: "ult" };
const fichiers = git("ls-tree", "-r", "HEAD", "--name-only", "Config/ConfigAbility/Avatar").split("\n").filter((f) => f.endsWith("_Ability.json"));
const fixe = (v) => (v && !v.IsDynamic ? (v.FixedValue || {}).Value || 0 : NaN);
function parcourir(o, n, out) {
  if (Array.isArray(o)) { for (const v of o) parcourir(v, n, out); return; }
  if (!o || typeof o !== "object") return;
  const ap = o.AttackProperty;
  if (ap && ap.StanceValue) {
    const t = o.TargetType || {}, cle = t.Alias || (t.$type || "?").split(".").pop();
    for (let i = 0; i < Math.min(n, 60); i++) (out[cle] ||= []).push(ap.HitSplitRatio ? fixe(ap.HitSplitRatio) : 1);
  }
  const boucle = /LoopExecuteTaskList/.test(o.$type || "") && o.MaxLoopCount ? fixe(o.MaxLoopCount) : 1;
  for (const v of Object.values(o)) parcourir(v, n * (boucle || 1), out);
}
const somme = (l) => l.reduce((x, y) => x + y, 0);
const bon = (l) => l && l.every((x) => x > 0) && Math.abs(somme(l) - 1) < 0.011;
const comps = new Map();
for (const f of ["ExcelOutput/AvatarSkillConfig.json", "ExcelOutput/AvatarSkillConfigLD.json"]) { let l; try { l = lire(f); } catch { continue; } for (const r of l) if (r.Level === 1 && !comps.has(r.SkillID)) comps.set(r.SkillID, r); }
const sortie = {}, ecartes = [];
for (const a of [...lire("ExcelOutput/AvatarConfig.json"), ...lire("ExcelOutput/AvatarConfigLD.json")]) {
  const kit = kitPour({ nom: "", gameId: a.AvatarID });
  if (!kit || sortie[kit]) continue;
  const nom = (/([^/]+?)(_Config)?\.json$/.exec(a.JsonPath || "") || [])[1];
  const liste = fichiers.filter((f) => f.endsWith(`/${nom}_Ability.json`));
  if (!liste.length) { ecartes.push(`${kit}: fichier`); continue; }
  const capacites = liste.flatMap((f) => lire(f).AbilityList || []);
  const o = {}, conflit = new Set();
  for (const id of a.SkillList || []) {
    const c = comps.get(id), type = c && TYPES[c.AttackType];
    if (!type) continue;
    const out = {};
    for (const x of capacites) if (new RegExp(`_${c.SkillTriggerKey}(_|$)`).test(x.Name)) parcourir(x, 1, out);
    const st = (c.ShowStanceList || []).map((v) => v.Value / 3);
    const autres = Object.entries(out).filter(([k]) => k !== "AbilityTargetEntity").map(([, v]) => v).find(bon);
    const cible = bon(out.AbilityTargetEntity) ? out.AbilityTargetEntity : null;
    [[st[0], cible], [st[1], autres || cible], [st[2], autres || cible]].forEach(([rob, parts]) => {
      if (!(rob > 0)) return;
      if (!parts) { ecartes.push(`${kit}.${c.SkillTriggerKey}`); return; }
      const cle = `${type}|${+rob.toFixed(2)}`;
      if (o[cle] && String(o[cle]) !== String(parts)) conflit.add(cle);
      o[cle] = parts;
    });
  }
  for (const k of conflit) { delete o[k]; ecartes.push(`${kit} ${k}: deux découpes`); }
  for (const k of Object.keys(o)) if (o[k].length < 2) delete o[k];
  if (Object.keys(o).length) sortie[kit] = o;
}
const f = new URL("../data/modes/ia.json", import.meta.url);
const brut = readFileSync(f, "utf8"), d = JSON.parse(brut);
d._coups = sortie;
const ind = /^\{\n( +)/.exec(brut);
writeFileSync(f, JSON.stringify(d, null, ind ? ind[1].length : 0) + (brut.endsWith("\n") ? "\n" : ""));
console.log(Object.keys(sortie).length, "personnages ; écartés :", ecartes.length);
console.log(ecartes.join(", ").slice(0, 1500));
