// fiches_exactes.mjs — réécrit les lignes « approche » / « absent » du bestiaire dont tout est désormais lu dans les fichiers du jeu ET appliqué.
//   node tools/fiches_exactes.mjs [--essai]   puis   node tools/index_revue.mjs
// Une capacité devient « exact » seulement si : ses DGT comparés aux fichiers concordent (dgtLu), ses malus et effets sont lus (malus, effets),
// chaque effet est appliqué par battle.js (effetApplique), aucun modificateur n'agit autrement (autres), et l'IA la joue.
// Une IA devient « exact » seulement si chaque condition de son fichier est évaluée par le moteur et chaque variable suivie. Sinon : ligne laissée telle quelle.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { effetApplique, phrasesDe } from "../assets/js/domain/sim/effets-ennemi.js";
const R = new URL("../", import.meta.url);
const lire = (f) => JSON.parse(readFileSync(new URL(f, R), "utf-8"));
const ENN = lire("data/modes/ennemis.json"), CAP = lire("data/modes/capacites.json"), IA = lire("data/modes/ia.json"), BOSS = lire("data/modes/boss.json");
const essai = process.argv.includes("--essai");
const MAJ = "2026-12-24";
const code = readFileSync(new URL("assets/js/domain/sim/battle.js", R), "utf-8");
const cles = (nom) => { const i = code.indexOf(`const ${nom} = {`); return i < 0 ? "" : code.slice(i, code.indexOf("\n};", i)); };
const SUIVIS = (code.match(/^MODS_IA\.\w+/gm) || []).join(" ") + cles("ETATS_IA");
const pct = (x) => `${Math.round(x * 1000) / 10} %`.replace(".", ",");
const NB = /^(AllLightTeam|AllEnemy)|^(AllDarkTeam|AllTeamMember|AllTeammate|CasterSummonedMinions)$/;

function condOk(o) {
  if (Array.isArray(o)) return o.every(condOk);
  if (!o || typeof o !== "object") return true;
  if (o.inconnu !== undefined || o.filtre !== undefined) return false;
  if (o.mod !== undefined) { const moi = o.cible === "Caster" || o.cible === "ModifierOwnerEntity"; if (!(o.mod === "MCommon_Shake" || (moi && (o.mod === "OneMore" || /_Phase\d+$/.test(o.mod))) || SUIVIS.includes(o.mod))) return false; }
  if (o.nb !== undefined && !NB.test(o.nb)) return false;
  if (o.drap !== undefined && !(o.drap === "Break" && /^Caster(Summoner)?$/.test(o.cible))) return false;
  return Object.values(o).every(condOk);
}
const feuilles = (l, out = []) => { for (const d of l || []) d.decisions ? feuilles(d.decisions, out) : out.push(d); return out; };
export function iaExacte(nom) {
  const x = nom && IA[nom];
  return !!(x && x.essai && x.essai.ok === x.essai.sur && !x.etatsNonLus && !(x.inconnus || []).length && condOk(x.decisions) && !Object.values(x.sources || {}).some((v) => /devinée/.test(v)));
}
function utilisees(ia, d) {
  const s = new Set(); let seq = false;
  const f = (ts) => { for (const t of ts || []) { if (t.use) s.add(t.use); if (t.seq) seq = true; if (t.si) { f(t.alors); f(t.sinon); } if (t.cas) { for (const [, l] of t.cas) f(l); f(t.defaut); } } };
  for (const x of feuilles(ia.decisions)) f(x.taches);
  if (seq) for (const i of d.sequence || []) if (CAP[i]) s.add(CAP[i].cle);
  return s;
}
const MAL = { faille: "Faille du vent", choc: "Choc", brulure: "Brûlure", saign: "Saignement", empris: "Emprisonnement", gel: "Gel", entrave: "Enchevêtrement", fusion: "Fusion", congelation: "Congélation" };
const PROP = { AttackAddedRatio: "ATQ", SpeedAddedRatio: "VIT", SpeedDelta: "VIT", DefenceAddedRatio: "DÉF", AllDamageTypeAddedRatio: "DGT infligés", AllDamageTypeTakenRatio: "DGT subis", AllDamageReduce: "réduction de DGT subis", AllDamageTypeResistance: "RÉS à tous les types", CriticalDamageBase: "DGT CRIT", FatigueRatio: "DGT infligés réduits", PhysicalResistanceDelta: "RÉS physique", FireResistanceDelta: "RÉS au feu", IceResistanceDelta: "RÉS à la glace", ThunderResistanceDelta: "RÉS à la foudre", WindResistanceDelta: "RÉS au vent", QuantumResistanceDelta: "RÉS quantique", ImaginaryResistanceDelta: "RÉS imaginaire" };
const SUR = { Caster: "lui-même", AllTeamMember: "son équipe", AllDarkTeam: "son équipe", AllTeammate: "ses alliés", CasterSummonedMinions: "ses invocations", LastSummonMonsters: "l'unité invoquée", "Caster + CasterSummonedMinions": "lui et ses invocations", CasterSummoner: "son invocateur", AllieEntity: "un de ses alliés", AbilityTargetEntity: "la cible", AbilityTargetAdjoinEntity: "les cibles adjacentes", AbilityTargetAndAdjoinEntity: "la cible et ses voisines", SkillTargetEntityList: "les cibles" };
const signe = (v) => `${v > 0 ? "+" : "−"}${pct(Math.abs(v))}`;
function effetTexte(x) { return effetTexte0(x).replace(/ de un /g, " d'un "); }
function effetTexte0(x) {
  const q = SUR[x.sur] || "toute l'équipe du joueur";
  const d = x.tours ? `, ${x.tours} tour${x.tours > 1 ? "s" : ""}` : "";
  if (x.op === "stat") return `${PROP[x.prop]} ${x.prop === "SpeedDelta" ? (x.v > 0 ? "+" : "") + x.v : signe(x.v)} sur ${q}${d}${x.max ? `, ${x.max} cumuls au plus` : ""}`;
  if (x.op === "action") return x.fixe ? `délai d'action de ${q} fixé à ${pct(x.v)}` : `action de ${q} ${x.v > 0 ? "retardée" : "avancée"} de ${pct(Math.abs(x.v))}`;
  if (x.op === "soin") return `soin de ${pct(x.pct)} des PV max sur ${q}`;
  if (x.op === "pc") return `points de compétence ${x.v > 0 ? "+" : "−"}${Math.abs(x.v)}`;
  if (x.op === "energie") return `énergie modifiée sur ${q}`;
  if (x.op === "robustesse") return `robustesse rétablie sur ${q}`;
  return `malus retirés sur ${q}`;
}
export function capaciteExacte(c, d) {
  if (!c || !c.effets || c.autres || c.dgtLu === "ecart" || BOSS[d.nom] || /^(Passive|SkillP)/.test(c.cle)) return null;
  if (!c.effets.every(effetApplique) || /nvoque/.test(c.texte || "")) return null;
  // Filet : le texte annonce un effet, mais rien n'a été lu (hors charge et annonce de la prochaine action, que l'IA conduit) → on ne conclut pas.
  if (!c.effets.length && !(c.malus || []).length) {
    if (/Protection de|cumul|absorb|Suggestion|Peut sélectionner|dans l'état|qui subissent/i.test(c.texte || "")) return null;
    const reste = phrasesDe(c.texte).filter((p) => !/prochaine action|action suivante|prochain tour|tour suivant|état de charge|Commence à charger/i.test(p)).join(" ");
    if (/chance|appliqu|augment|réduit|réduire|retarde|dissipe|verrouill|bouclier|soign|restaure|charge|convert|immédiatement|supplémentaire|Provo|énergie|accumul|absorb|bénéficie|Entre dans/i.test(reste)) return null;
  }
  const ia = d.ia && IA[d.ia];
  if (!ia || !ia.essai || ia.essai.ok !== ia.essai.sur || !utilisees(ia, d).has(c.cle)) return null; // un doute sur l'ordre reste sur la ligne d'IA
  const t = [];
  if (c.dgtLu === "ok") t.push(`DGT : ${pct(c.mult ?? c.params[0])} de l'ATQ${c.cible === "diffusion" ? ` (cibles adjacentes : ${pct(c.adj ?? (c.params[1] > 0 && c.params[1] < (c.mult ?? c.params[0]) ? c.params[1] : (c.mult ?? c.params[0]) / 2))})` : ""}, comme dans le fichier de la capacité`);
  else t.push("Aucun DGT, comme dans le fichier de la capacité");
  for (const m of c.malus || []) t.push(`${MAL[m.type] || m.type} : chance de base ${pct(m.chance ?? 1)}${m.tours ? `, ${m.tours} tour${m.tours > 1 ? "s" : ""}` : ""}`);
  for (const x of c.effets) t.push(effetTexte(x));
  return t.join(" ; ") + ".";
}
if (process.argv[1] && process.argv[1].endsWith("fiches_exactes.mjs")) {
  const parId = new Map();
  for (const v of Object.values(ENN)) if (!parId.has(String(v.id)) || parId.get(String(v.id)).niveau < v.niveau) parId.set(String(v.id), v);
  const DIR = new URL("data/reference/revue/ennemis/", R);
  const n = { ia: 0, coup: 0, fiches: 0 };
  for (const f of readdirSync(DIR)) {
    const d = parId.get(f.slice(0, -5));
    if (!d) continue;
    const brut = readFileSync(new URL(f, DIR), "utf-8"), x = JSON.parse(brut);
    let ch = false;
    for (const r of x.capacites || []) {
      if (r.statut !== "approche" && r.statut !== "absent") continue;
      if (r.cle === "ia") {
        if (BOSS[d.nom] || !iaExacte(d.ia)) continue;
        r.sim = "Le moteur fait tourner ce fichier d'IA : chaque condition est évaluée (variables, phase, nombre d'unités, action supplémentaire, points de compétence) et chaque variable écrite par une capacité ou par la Rupture est suivie. La cible suit la menace.";
        n.ia += 1;
      } else {
        const t = capaciteExacte(CAP[r.cle.replace(/^(coup|passif)-/, "")], d);
        if (!t) continue;
        r.sim = t; r.source = "Config/ConfigAbility (tools/extraire_malus.py, tools/extraire_effets.py)";
        n.coup += 1;
      }
      r.statut = "exact"; delete r.note; r.maj = MAJ; ch = true;
    }
    if (ch) { x.maj = MAJ; n.fiches += 1; if (!essai) writeFileSync(new URL(f, DIR), JSON.stringify(x, null, 1) + (brut.endsWith("\n") ? "\n" : "")); }
  }
  console.log(`${n.ia} IA et ${n.coup} capacités exactes dans ${n.fiches} fiches${essai ? " (essai)" : ""}`);
}
