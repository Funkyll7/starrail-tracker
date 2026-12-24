// fiches_exactes.mjs — réécrit les lignes « approche » / « absent » du bestiaire dont tout est désormais lu dans les fichiers du jeu ET appliqué.
//   node tools/fiches_exactes.mjs [--essai]   puis   node tools/index_revue.mjs
// Une capacité devient « exact » seulement si : ses DGT comparés aux fichiers concordent (dgtLu), ses malus et effets sont lus (malus, effets),
// chaque effet est appliqué par battle.js (effetApplique), aucun modificateur n'agit autrement (autres), et l'IA la joue.
// Une IA devient « exact » seulement si chaque condition de son fichier est évaluée par le moteur et chaque variable suivie. Sinon : ligne laissée telle quelle.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { VARS_IA_MOTEUR } from "../assets/js/domain/sim/battle.js";
import { effetApplique, phrasesDe } from "../assets/js/domain/sim/effets-ennemi.js";
const R = new URL("../", import.meta.url);
const lire = (f) => JSON.parse(readFileSync(new URL(f, R), "utf-8"));
const ENN = lire("data/modes/ennemis.json"), CAP = lire("data/modes/capacites.json"), IA = lire("data/modes/ia.json"), BOSS = lire("data/modes/boss.json");
const essai = process.argv.includes("--essai");
const MAJ = "2026-12-24";
const code = readFileSync(new URL("assets/js/domain/sim/battle.js", R), "utf-8");
const cles = (nom) => { const i = code.indexOf(`const ${nom} = {`); return i < 0 ? "" : code.slice(i, code.indexOf("\n};", i)); };
const EFFETS_NOMMES = [...new Set(Object.values(CAP).flatMap((c) => (c.effets || []).filter((x) => x.op === "stat").map((x) => x.mod)))].join(" ");
const PROPRE = readFileSync(new URL("assets/js/domain/sim/ennemis-propres.js", R), "utf-8");
const SUIVIS = (code.match(/^MODS_IA\.\w+/gm) || []).join(" ") + cles("ETATS_IA") + cles("PORTE") + PROPRE;
const DRAPEAUX = /^(Break|STAT_CTRL|DisableAction|Stealth)$/;
const pct = (x) => `${Math.round(x * 1000) / 10} %`.replace(".", ",");
const NB = /^(AllLightTeam|AllEnemy)|^(AllDarkTeam|AllTeamMember|AllTeammate|CasterSummonedMinions)$/;

let POSES = new Set(); // modificateurs suivis par les règles « pose / retire » de l'IA en cours
function condOk(o) {
  if (Array.isArray(o)) return o.every(condOk);
  if (!o || typeof o !== "object") return true;
  if (o.si && !(o.alors || []).length && !(o.sinon || []).length) return true; // choix de cible seulement : aucune capacité n'en dépend
  if (o.inconnu !== undefined) return false;
  if (o.cible === "ParamEntity") return o.mod !== undefined ? SUIVIS.includes(o.mod) || EFFETS_NOMMES.includes(o.mod) : o.drap !== undefined ? DRAPEAUX.test(o.drap) : o.etiq !== undefined ? cles("ETIQ_IA").includes(String(o.etiq).replace("-", "")) : true;
  if (o.filtre !== undefined) { const { filtre, ...reste } = o; return condOk(filtre) && (reste.mod !== undefined ? SUIVIS.includes(reste.mod) || EFFETS_NOMMES.includes(reste.mod) : /^(AllLightTeam|AllEnemy|AllDarkTeam|AllTeamMember|AllTeammate|CasterSummonedMinions)/.test(reste.nb)); }
  if (o.mod !== undefined) { const moi = o.cible === "Caster" || o.cible === "ModifierOwnerEntity"; if (!(o.mod === "MCommon_Shake" || (moi && (o.mod === "OneMore" || /_Phase\d+$/.test(o.mod))) || (moi && POSES.has(o.mod)) || SUIVIS.includes(o.mod))) return false; }
  if (o.nb !== undefined && !NB.test(o.nb)) return false;
  if (o.drap !== undefined && !(DRAPEAUX.test(o.drap) && /^Caster(Summoner)?$/.test(o.cible))) return false;
  return Object.values(o).every(condOk);
}
const feuilles = (l, out = []) => { for (const d of l || []) d.decisions ? feuilles(d.decisions, out) : out.push(d); return out; };
export function iaExacte(nom) {
  const x = nom && IA[nom];
  if (!x) return false;
  const suivi = (v) => SUIVIS.includes(v) || (VARS_IA_MOTEUR[nom.replace(".json", "")] || []).includes(v);
  POSES = new Set((x.etats || []).map((r) => r.pose).filter(Boolean));
  if ((x.etatsAilleurs || []).some((v) => !suivi(v.split(" ")[0]))) return false; // écriture faite par un événement non suivi
  return !!(x.essai && x.essai.ok === x.essai.sur && !(x.etatsNonLus || []).some((v) => !suivi(v)) && !(x.inconnus || []).length && condOk(x.decisions) && !Object.values(x.sources || {}).some((v) => /devinée/.test(v)));
}
function utilisees(ia, d) {
  const s = new Set(); let seq = false;
  const f = (ts) => { for (const t of ts || []) { if (t.use) s.add(t.use); if (t.seq) seq = true; if (t.si) { f(t.alors); f(t.sinon); } if (t.cas) { for (const [, l] of t.cas) f(l); f(t.defaut); } } };
  for (const x of feuilles(ia.decisions)) f(x.taches);
  if (seq) for (const i of d.sequence || []) if (CAP[i]) s.add(CAP[i].cle);
  return s;
}
const MAL = { faille: "Faille du vent", choc: "Choc", brulure: "Brûlure", saign: "Saignement", empris: "Emprisonnement", gel: "Gel", entrave: "Enchevêtrement", fusion: "Fusion", congelation: "Congélation", reve: "Rêve étrange", indignation: "Indignation" };
const PROP = { AttackAddedRatio: "ATQ", SpeedAddedRatio: "VIT", SpeedDelta: "VIT", DefenceAddedRatio: "DÉF", AllDamageTypeAddedRatio: "DGT infligés", AllDamageTypeTakenRatio: "DGT subis", AllDamageReduce: "réduction de DGT subis", AllDamageTypeResistance: "RÉS à tous les types", CriticalDamageBase: "DGT CRIT", FatigueRatio: "DGT infligés réduits", DirtyHPRatio: "PV max bloqués (ni soin ni PV au-delà)", PhysicalResistanceDelta: "RÉS physique", FireResistanceDelta: "RÉS au feu", IceResistanceDelta: "RÉS à la glace", ThunderResistanceDelta: "RÉS à la foudre", WindResistanceDelta: "RÉS au vent", QuantumResistanceDelta: "RÉS quantique", ImaginaryResistanceDelta: "RÉS imaginaire" };
const SUR = { Caster: "lui-même", AllTeamMember: "son équipe", AllDarkTeam: "son équipe", AllTeammate: "ses alliés", CasterSummonedMinions: "ses invocations", LastSummonMonsters: "l'unité invoquée", "Caster + CasterSummonedMinions": "lui et ses invocations", CasterSummoner: "son invocateur", AllieEntity: "un de ses alliés", AbilityTargetEntity: "la cible", AbilityTargetAdjoinEntity: "les cibles adjacentes", AbilityTargetAndAdjoinEntity: "la cible et ses voisines", SkillTargetEntityList: "les cibles" };
const signe = (v) => `${v > 0 ? "+" : "−"}${pct(Math.abs(v))}`;
function effetTexte(x) { return effetTexte0(x).replace(/ de un /g, " d'un "); }
function effetTexte0(x) {
  const q = SUR[x.sur] || "toute l'équipe du joueur";
  const d = x.tours ? `, ${x.tours} tour${x.tours > 1 ? "s" : ""}` : "";
  if (x.op === "stat") return `${PROP[x.prop]} ${x.prop === "SpeedDelta" ? (x.v > 0 ? "+" : "") + x.v : signe(x.v)} sur ${q}${d}${x.max ? `, ${x.max} cumuls au plus` : ""}`;
  if (x.op === "action") return x.fixe ? `délai d'action de ${q} fixé à ${pct(x.v)}` : `action de ${q} ${x.v > 0 ? "retardée" : "avancée"} de ${pct(Math.abs(x.v))}`;
  if (x.op === "soin") return `soin de ${pct(x.pct)} des PV max sur ${q}`;
  if (x.op === "meurt") return x.sur === "Caster" ? "l'ennemi quitte le combat" : "ses invocations quittent le combat";
  if (x.op === "perte") return `perte de ${pct(x.pct)} de ses PV ${x.base === "CurrentHP" ? "actuels" : "max"}`;
  if (x.op === "panache") return x.v ? `Panache +${x.v} pour l'équipe` : "aucun Panache";
  if (x.op === "pc") return `points de compétence ${x.v > 0 ? "+" : "−"}${Math.abs(x.v)}`;
  if (x.op === "energie") { const r = (x.addmaxspratio || 0) + (x.fixedaddmaxspratio || 0), f = (x.addvalue || 0) + (x.fixedaddvalue || 0); return r || f ? `énergie ${r ? signe(r) + " du maximum" : (f > 0 ? "+" : "−") + Math.abs(f)} sur ${q}` : `énergie modifiée sur ${q}`; }
  if (x.op === "robustesse") return `robustesse rétablie sur ${q}`;
  return `malus retirés sur ${q}`;
}
/**
 * Capacités des ennemis codés à la main : lues par « extraire_effets.py <cache> --comparer » (main.json) et jouées par
 * « tracer_coups.mjs <cache> » (trace.json, multiplicateurs réellement appliqués par le moteur). LUES=<cache> les active.
 */
const CACHE = process.env.LUES;
const LUES = CACHE ? JSON.parse(readFileSync(`${CACHE}/main.json`, "utf-8")) : {}, TRACE = CACHE ? JSON.parse(readFileSync(`${CACHE}/trace.json`, "utf-8")) : {};
export function bossExacte(c) {
  const x = c && LUES[c.id];
  const pan = x && x.effets.length && x.effets.every((y) => y.op === "panache" && !y.si) ? x.effets : null; // décompte de jouerSpecial (bd.lavage)
  if (pan && pan.some((y) => y.v !== ((lire("data/modes/boss.json")["Le conducteur martyr"].lavage.panache || {})[c.nom] || 0))) return null;
  if (!x || (x.effets.length && !pan) || x.autres.length || x.dgtLu !== "ok" || /^(Passive|SkillP)/.test(c.cle)) return null;
  if (x.etats.length && !(c.malus || []).length) return null;
  const t = Object.keys(TRACE[c.id] || {}).filter((k) => k[0] === "p"), m = c.mult ?? c.params[0];
  if (t.length !== 1 || Math.abs(Number(t[0].slice(1)) - m) > 0.001) return null;
  if (!(c.malus || []).length && filetTexte(c)) return null;
  return `${texteDgt(c)}${(c.malus || []).map((y) => ` ; ${texteMalus(y)}`).join("")}${pan ? pan.map((y) => ` ; ${effetTexte(y)}`).join("") : ""}. Le multiplicateur que joue le moteur est mesuré en combat.`;
}
const NOM_SI = { gel: "Gel", faille: "Faille du vent", choc: "Choc", brulure: "Brûlure", saign: "Saignement", empris: "Emprisonnement", bouclier: "bouclier" };
const OPP = { Equal: "=", NotEqual: "≠", Greater: ">", GreaterEqual: "≥", Less: "<", LessEqual: "≤" };
function texteSi(x, non = false) {
  if (x.non) return texteSi(x.non, !non);
  if (x.et || x.ou) return `${non ? "sauf si " : ""}${(x.et || x.ou).map((y) => texteSi(y)).join(x.et ? " et " : " ou ")}`;
  if (x.var) return `${non ? "sauf si " : ""}${x.var} ${OPP[x.op]} ${x.v}`;
  const [t, u] = x.split("@");
  return `${non ? "sauf si " : ""}${u === "principale" ? "cible principale" : "cible"} avec ${NOM_SI[t] || t}`;
}
const texteDgt = (c) => c.frappes ? `DGT selon l'état, comme dans le fichier de la capacité : ${c.frappes.map((f) => `${pct(f.v)} de l'ATQ (${[{ principale: "cible principale", voisins: "cibles adjacentes", touches: "cible et voisines", tous: "toutes les cibles" }[f.sur], ...(f.si || []).map((x) => texteSi(x))].join(", ")})`).join(" + ")}`
  : c.cumul ? `DGT : ${c.params[1]} frappes de ${pct(c.params[0])} de l'ATQ, plus une par cumul (5 au plus, perdus à la Rupture), jamais deux de suite sur la même cible, comme dans le fichier de la capacité` : `DGT : ${c.cible === "aleatoire" && c.coups ? `${c.coups} frappes de ` : ""}${pct(c.mult ?? c.params[0])} de l'ATQ${c.cible === "diffusion" ? ` (cibles adjacentes : ${pct(c.adj ?? (c.params[1] > 0 && c.params[1] < (c.mult ?? c.params[0]) ? c.params[1] : (c.mult ?? c.params[0]) / 2))})` : ""}, comme dans le fichier de la capacité`;
const texteMalus = (m) => `${MAL[m.type] || m.type} : chance de base ${pct(m.chance ?? 1)}${m.jets ? `, ${m.jets} jets` : ""}${m.nb ? `, ${m.nb} cibles au hasard (1 s'il reste 2 alliés ou moins)` : ""}${(m.si || "") === "var:Phase_Flag=2" ? ", si Phase_Flag = 2" : ""}${m.tours ? `, ${m.tours} tour${m.tours > 1 ? "s" : ""}` : ""}${m.aj ? `, ${m.aj} cumuls par application` : ""}${m.max ? ` (${m.max} cumuls au plus)` : ""}`;
/** Vrai si le texte annonce un effet alors que rien n'a été lu (hors charge et annonce de la prochaine action, que l'IA conduit). */
function filetTexte(c) {
  if (/Protection de|cumul|absorb|Suggestion|Peut sélectionner|dans l'état|qui subissent/i.test(c.texte || "")) return true;
  const reste = phrasesDe(c.texte).filter((p) => !/prochaine action|action suivante|prochain tour|tour suivant|état de charge|Commence à charger/i.test(p)).join(" ");
  return /chance|appliqu|augment|réduit|réduire|retarde|dissipe|verrouill|bouclier|soign|restaure|charge|convert|immédiatement|supplémentaire|Provo|énergie|accumul|absorb|bénéficie|Entre dans/i.test(reste);
}
const SANS_APPELS = new RegExp(/const SANS_APPELS = \/(.*)\/;/.exec(code)[1]);
const COMPTES = { AllTeamMember: "unités dans son camp", AllDarkTeam: "unités dans son camp", AllTeammate: "autres unités dans son camp", CasterSummonedMinions: "de ses invocations sur le terrain", AllLightTeam: "alliés en vie", "AllLightTeam.RemoveServant": "alliés en vie" };
/** Invocations lues (champ « appels ») en une phrase ; null si une condition n'est pas suivie par le moteur. */
function texteAppels(c, d) {
  if (/"(inconnu|mod)"|"\?"/.test(JSON.stringify(c.appels).replace(/"Monster_W4_Griffin_00_NoSummon"/, "").replace(/\{"non":\{"mod":,"sur":"Caster"\}\}/, "{}"))) return null;
  const nomDe = (q) => { const k = (d.invocVar || {})[q] || (d.invocations || []).find((x) => x.startsWith(`${q}@`)) || (d.invocations || []).find((x) => ENN[x] && (c.texte || "").toLowerCase().includes(ENN[x].nom.toLowerCase())) || (d.invocations || [])[0]; return ENN[k] && ENN[k].nom; };
  const si = (x) => x.et ? x.et.map(si).join(" et ") : x.ou ? x.ou.map(si).join(" ou ") : x.non ? (Object.keys(x.non).length ? `sauf si ${si(x.non)}` : "toujours") : x.nb ? `${COMPTES[x.nb] || x.nb} ${OPS[x.op]} ${x.v}` : x.phase ? `phase ${OPS[x.phase]} ${x.v}` : x.alea !== undefined ? `une fois sur ${Math.round(1 / x.alea)}` : x.id ? "variante concernée" : x.var ? `compteur interne ${OPS[x.op]} ${x.v}` : "";
  let ok = true;
  const f = (l) => l.map((p) => {
    if (p.inv) { const n = p.inv.map(nomDe); if (n.some((x) => !x)) ok = false;
      return `${n.length} × ${n[0]}${p.d !== undefined ? ` (arrive à ${pct(p.d)} de sa jauge d'action)` : " (délai d'entrée de l'unité : InitialDelayRatio)"}`; }
    if (p.si) { const a = f(p.a), s = f(p.s || []); return `${a ? `si ${si(p.si)} : ${a}` : ""}${a && s ? " ; sinon " : s ? `sauf si ${si(p.si)} : ` : ""}${s}`; }
    if (p.n) return `${p.n} fois : ${f(p.f)}`;
    if (p.choix) return `au hasard, ${p.choix.map(([w, x]) => `poids ${w} : ${f(x)}`).join(" | ")}`;
    if (p.tue) return "les invocations déjà là disparaissent";
    if (p.perte !== undefined) return `il perd ${pct(p.perte)} de ses PV max`;
    return "";
  }).filter((x, i, l) => x && l[i - 1] !== x || (x && !/disparaissent/.test(x))).join(", ");
  const t = f(c.appels);
  return ok && t ? `Invocations lues dans le fichier de la capacité : ${t}${c.appelsLies ? " ; elles disparaissent avec lui" : ""}` : null;
}
const OPS = { "<": "<", "<=": "≤", ">": ">", ">=": "≥", "==": "=", "!=": "≠" };
export function capaciteExacte(c, d) {
  if (c && c.appels && c.effets && !SANS_APPELS.test(d.ia || "")) {
    const t = texteAppels(c, d), reste = (c.autres || []).filter((x) => x !== "SummonMonster" && !(x === "OwnerEntityAddAbility" && c.appelsLies));
    if (!t || reste.length) return null;
    const { appels, autres, ...x } = c;
    const s = capaciteExacte({ ...x, texte: "", effets: c.effets.filter((y) => !/^(meurt|perte)$/.test(y.op)) }, d);
    return s && `${s.replace(/\.$/, "")} ; ${t}.`;
  }
  if (!c || !c.effets || c.autres || c.dgtLu === "ecart" || BOSS[d.nom] || /^(Passive|SkillP)/.test(c.cle)) return null;
  if (!c.effets.every(effetApplique) || /nvoque/.test(c.texte || "")) return null;
  // Filet : le texte annonce un effet, mais rien n'a été lu (hors charge et annonce de la prochaine action, que l'IA conduit) → on ne conclut pas.
  if (!c.effets.length && !(c.malus || []).length && !c.frappes && !c.cumul && filetTexte(c)) return null;
  const ia = d.ia && IA[d.ia];
  if (!ia || !ia.essai || ia.essai.ok !== ia.essai.sur || !utilisees(ia, d).has(c.cle)) return null; // un doute sur l'ordre reste sur la ligne d'IA
  const t = [];
  if (c.dgtLu === "ok") t.push(texteDgt(c));
  else t.push("Aucun DGT, comme dans le fichier de la capacité");
  for (const m of new Set((c.malus || []).map(texteMalus))) t.push(m); // cible et voisines : même malus, une seule phrase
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
        const c = CAP[r.cle.replace(/^(coup|passif)-/, "")], t = capaciteExacte(c, d) || bossExacte(c);
        if (!t) continue;
        r.sim = t; if (r.manque) r.manque = ""; r.source = "Config/ConfigAbility (tools/extraire_malus.py, tools/extraire_effets.py)";
        n.coup += 1;
      }
      r.statut = "exact"; delete r.note; r.maj = MAJ; ch = true;
    }
    if (ch) { x.maj = MAJ; n.fiches += 1; if (!essai) writeFileSync(new URL(f, DIR), JSON.stringify(x, null, 1) + (brut.endsWith("\n") ? "\n" : "")); }
  }
  console.log(`${n.ia} IA et ${n.coup} capacités exactes dans ${n.fiches} fiches${essai ? " (essai)" : ""}`);
}
