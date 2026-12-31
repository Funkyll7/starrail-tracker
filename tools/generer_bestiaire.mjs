// generer_bestiaire.mjs — fiches du bestiaire pour les ennemis DISTINCTS qui n'ont pas encore de fiche
// (data/reference/revue/ennemis/<idMonstre>.json). N'écrase jamais une fiche existante (sauf --refaire).
//   node tools/generer_bestiaire.mjs [--refaire] && node tools/index_revue.mjs
// Sources : data/modes/ennemis.json, capacites.json, ia.json, boss.json, saisons des modes.
// Les « jeu » viennent du texte et des paramètres du jeu ; les « sim » décrivent ce que fait battle.js
// (attaqueEnnemie, jouerCapacite, effets-ennemi.js, iaDuJeu) ; les statuts sont honnêtes : « absent » = non interprété.
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { analyserCapacite } from "../assets/js/domain/sim/effets-ennemi.js";

const R = new URL("../", import.meta.url);
const D = (f) => JSON.parse(readFileSync(new URL(`data/modes/${f}.json`, R), "utf-8"));
const ENN = D("ennemis"), CAP = D("capacites"), IA = D("ia"), BOSS = D("boss");
const DIR = new URL("data/reference/revue/ennemis/", R);
const refaire = process.argv.includes("--refaire");
const MAJ = "2026-12-15";

const ELEM = { phys: "physique", fire: "feu", ice: "glace", light: "foudre", wind: "vent", quantum: "quantique", imag: "imaginaire" };
const RANG = { Minion: "sbire", MinionLv2: "sbire", Elite: "élite", LittleBoss: "petit boss", BigBoss: "boss" };
const pct = (x) => `${Math.round(x * 1000) / 10} %`.replace(".", ",");
const nb = (x) => String(Math.round(x * 10) / 10).replace(".", ",");

// ── apparitions dans les modes ──────────────────────────────────────────────
const MODES = [["chaos", "Mémoire du Chaos"], ["fiction", "Pure fiction"], ["ombre", "Fantômes de l'apocalypse"], ["arbitrage", "Arbitre de l'instable"], ["donjons", "Donjons (échos, boss de monde)"]];
const apparitions = new Map(); // idMonstre -> [{mode, saison, rang(ordre), date}]
function collecte(o, ctx, out) {
  if (typeof o === "string") { const m = /^(\d+)@/.exec(o); if (m) out.add(m[1]); return; }
  if (Array.isArray(o)) { for (const x of o) collecte(x, ctx, out); return; }
  if (o && typeof o === "object") for (const v of Object.values(o)) collecte(v, ctx, out);
}
for (const [f, nomMode] of MODES) {
  const liste = D(f);
  liste.forEach((s, i) => {
    const ids = new Set();
    collecte(s, null, ids);
    const date = (s.dates && s.dates.fin) || "";
    for (const id of ids) {
      if (!apparitions.has(id)) apparitions.set(id, []);
      apparitions.get(id).push({ mode: nomMode, saison: s.nom || String(s.id), i, date, f, n: liste.length });
    }
  });
}
const titreApp = (a) => `${a.mode} « ${a.saison} »`;

// ── lecture de l'IA ─────────────────────────────────────────────────────────
function condTexte(p) {
  if (!p) return "";
  if (p.et) return p.et.map(condTexte).filter(Boolean).join(" ET ");
  if (p.ou) return "(" + p.ou.map(condTexte).filter(Boolean).join(" OU ") + ")";
  if (p.non) return "NON (" + condTexte(p.non) + ")";
  if (p.var !== undefined) return `${p.var} ${p.op} ${p.v}`;
  if (p.phase) return `phase ${p.phase} ${p.v}`;
  if (p.nb) return `nombre d'unités (${p.nb}) ${p.op} ${p.v}`;
  if (p.mod) return `modificateur « ${p.mod} » présent (${p.cible})`;
  if (p.drap) return `drapeau ${p.drap} (${p.cible})`;
  if (p.alea !== undefined) return `tirage ${p.alea}`;
  if (p.pc) return `points de compétence ${p.pc} ${p.v}`;
  if (p.inconnu) return `condition « ${p.inconnu} » (non évaluée)`;
  return "";
}
function tachesTexte(ts, nomCap) {
  const out = [];
  for (const t of ts || []) {
    if (t.use) out.push(`utilise « ${nomCap(t.use)} »`);
    else if (t.seq) out.push("utilise la capacité suivante de sa liste");
    else if (t.si) { const a = tachesTexte(t.alors, nomCap), b = tachesTexte(t.sinon, nomCap); if (a || b) out.push(`si ${condTexte(t.si)} : ${a || "—"}${b ? ` sinon ${b}` : ""}`); }
    else if (t.cas) out.push("choix selon une variable");
  }
  return out.join(" ; ");
}
function feuilles(l, out = []) { for (const d of l || []) { if (d.decisions) feuilles(d.decisions, out); else out.push(d); } return out; }
function clesUtilisees(ia) {
  const s = new Set();
  const f = (ts) => { for (const t of ts || []) { if (t.use) s.add(t.use); if (t.si) { f(t.alors); f(t.sinon); } if (t.cas) { for (const [, l] of t.cas) f(l); f(t.defaut); } } };
  for (const d of feuilles(ia.decisions)) f(d.taches);
  return s;
}

// ── fiche d'un ennemi ───────────────────────────────────────────────────────
function ficheDe(id, cles) {
  const entrees = cles.map((k) => [k, ENN[k]]).sort((a, b) => a[1].niveau - b[1].niveau);
  const [cleRep, d] = entrees[entrees.length - 1];
  const nivs = entrees.map(([, x]) => x.niveau);
  const app = (apparitions.get(String(id)) || []).slice().sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.i - b.i);
  const recente = app[app.length - 1];
  const modesHorsDonjon = app.filter((a) => a.f !== "donjons");
  const groupe = modesHorsDonjon.length ? `${modesHorsDonjon[modesHorsDonjon.length - 1].mode} — ${modesHorsDonjon[modesHorsDonjon.length - 1].saison}` : "Autres ennemis (mondes)";
  const sous = app.length ? `Apparaît dans : ${[...new Set(app.map(titreApp))].slice(-5).join(" ; ")}${new Set(app.map(titreApp)).size > 5 ? " …" : ""}.` : "Absent des modes de la version (ennemi de monde ou de donjon).";
  const caps = (d.competences || []).map((i) => CAP[i]).filter(Boolean);
  const bossData = BOSS[d.nom];
  const ia = d.ia && IA[d.ia];
  const iaOk = ia && ia.essai && ia.essai.ok === ia.essai.sur;
  const utilisees = ia ? clesUtilisees(ia) : null;
  const nomCle = (cle) => (caps.find((c) => c.cle === cle) || {}).nom || cle;
  const frappe = (c) => c.elem && c.params && c.params[0] > 0;
  const seqIds = (d.sequence && d.sequence.length ? d.sequence : d.competences || []);
  const rows = [];

  // Statistiques
  const resElem = Object.entries(d.res || {}).filter(([k]) => !(d.faiblesses || []).includes(k)).map(([k, v]) => `${ELEM[k] || k} ${pct(v)}`);
  const resCtl = Object.entries(d.resControle || {}).map(([k, v]) => `${k} ${pct(v)}`);
  rows.push({
    cle: "stats", groupe: "Statistiques", titre: "PV, ATQ, DÉF, VIT, robustesse, faiblesses, RÉS",
    jeu: `Rang : ${d.rang} (${RANG[d.rang] || d.rang}). Niveau${nivs.length > 1 ? "x" : ""} ${[...new Set(nivs)].join(", ")}${nivs.length > 1 ? ` (valeurs données pour le niveau ${d.niveau})` : ""} : PV ${Math.round(d.pv).toLocaleString("fr-FR")}, ATQ ${nb(d.atq)}, DÉF ${Math.round(d.def)}, VIT ${nb(d.vit)}${d.vitFixe ? " (fixe)" : ""}, robustesse ${nb(d.robustesse)}, RÉS aux effets ${pct(d.resEffets || 0)}${resCtl.length ? `, RÉS aux contrôles ${resCtl.join(", ")}` : ""}. Faiblesses : ${(d.faiblesses || []).map((x) => ELEM[x] || x).join(", ") || "aucune"}. RÉS élémentaires (hors faiblesses) : ${resElem.join(", ") || "aucune"}.`,
    sim: "Le code lit ces valeurs telles quelles (class Ennemi : PV, ATQ, VIT, robustesse, faiblesses, RÉS, RÉS aux effets, délai initial). La DÉF est recalculée avec le niveau (200 + 10 × niveau), ce qui redonne la valeur du jeu. Les DGT reçus passent par le calage du mode (calage.json).",
    statut: "exact", source: "data/modes/ennemis.json (extraction du jeu 4.7)",
  });

  // IA
  if (bossData) {
    rows.push({
      cle: "ia", groupe: "Comportement", titre: "Ordre des capacités et ciblage (IA)",
      jeu: ia ? `Fichier d'IA du jeu : ${d.ia}.` : "Aucun fichier d'IA : ordre des capacités du jeu.",
      sim: `Cet ennemi est modélisé à la main dans data/modes/boss.json (champs : ${Object.keys(bossData).filter((k) => !/source|note/i.test(k)).slice(0, 8).join(", ")}) ; l'IA lue dans le jeu ne le pilote pas.`,
      statut: "approche", note: "Modélisation manuelle : voir boss.json et les fiches des boss de modes pour le détail.", source: "data/modes/boss.json",
    });
  } else if (ia) {
    const dec = feuilles(ia.decisions);
    const resume = dec.slice(0, 12).map((x) => {
      const cond = (x.axes || []).map((a) => (a.p ? condTexte(a.p) : a.cd ? `${a.cd} utilisable (délai initial ${a.ini}, recharge ${a.rech})` : "")).filter(Boolean).join(" ET ");
      return `${x.nom} (score ${(x.axes && x.axes[0] && x.axes[0].s) ?? "?"}) — ${cond || "toujours"} : ${tachesTexte(x.taches, nomCle) || "aucune capacité"}`;
    }).join(" || ") + (dec.length > 12 ? ` || … (${dec.length - 12} autres décisions)` : "");
    const seqSeule = dec.length === 1 && dec[0].taches && dec[0].taches.some((t) => t.seq);
    rows.push({
      cle: "ia", groupe: "Comportement", titre: "Ordre des capacités et ciblage (IA)",
      jeu: `Fichier d'IA du jeu : ${d.ia} (lecture automatique ; le score le plus haut parmi les décisions dont la condition est vraie l'emporte ; variables internes : ${Object.keys(ia.vars || {}).join(", ") || "aucune"}). ${seqSeule ? `Il joue la liste de capacités de l'ennemi dans l'ordre, en boucle (${seqIds.map((i) => (CAP[i] || {}).nom).filter(Boolean).join(" → ") || "aucune"}).` : `Règles : ${resume}`}`,
      sim: iaOk
        ? `battle.js iaDuJeu() fait tourner ce fichier avec ia-ennemi.js (état « ${ia.etat} », 40 tours d'essai sans blocage${Object.values(ia.sources || {}).some((x) => /devinée/.test(x)) ? ", une valeur initiale devinée" : ""}) ; la cible est choisie par le simulateur (aggro) et les capacités sans DGT (charge, soin, bonus) consomment le tour.${seqSeule ? " UseSequencedSkill : capacités de la liste en boucle, en sautant celles d'une autre phase ; « Utilise X lors de l'action suivante » enchaîne X." : ""}`
        : `Le fichier d'IA est lu mais ne tourne pas seul (${ia.essai ? `${ia.essai.ok}/${ia.essai.sur} tours jouables` : "non essayé"} : variable posée par le jeu ou action supplémentaire « OneMore » non reproduite). Repli : ancienne boucle, les capacités à DGT de la liste, une par tour, dans l'ordre.`,
      statut: iaOk && ia.etat === "complet" ? "exact" : "approche",
      note: iaOk ? (ia.etat === "complet" ? undefined : `Interprétation « ${ia.etat} » : une partie des conditions n'est pas évaluée (valeur par défaut).`) : "IA non rejouée : l'ordre réel des capacités peut différer.",
      source: `Config/ConfigAI/${d.ia}`,
    });
  } else {
    rows.push({
      cle: "ia", groupe: "Comportement", titre: "Ordre des capacités et ciblage (IA)",
      jeu: `Pas de fichier d'IA lié. Liste de capacités du jeu : ${seqIds.map((i) => (CAP[i] || {}).nom).filter(Boolean).join(" → ") || "aucune"}.`,
      sim: "Ancienne boucle : les capacités à DGT de la liste, une par tour, dans l'ordre ; cible unique tirée selon l'aggro.",
      statut: "approche", note: "Ordre de la liste, sans conditions.", source: "data/modes/ennemis.json (sequence)",
    });
  }

  // Coups et passifs
  for (const c of caps) {
    const an = analyserCapacite(c);
    const passive = /^Passive/.test(c.cle || "") || (!frappe(c) && c.cible === "autre" && an.phrases.every((p) => p.classe !== "applique"));
    const seqSeuleIA = ia && feuilles(ia.decisions).length === 1 && (feuilles(ia.decisions)[0].taches || []).some((x) => x.seq);
    const jouee = bossData ? null : iaOk && seqSeuleIA ? seqIds.includes(c.id) && (!c.phases || !c.phases.length || c.phases.includes(1) || true) : iaOk && utilisees ? utilisees.has(c.cle) : (seqIds.includes(c.id) || (!d.sequence || !d.sequence.length)) && frappe(c);
    const phrasesNon = an.phrases.filter((p) => p.classe === "non");
    const phrasesOk = an.phrases.filter((p) => p.classe === "applique");
    const phrasesGere = an.phrases.filter((p) => p.classe === "gere");
    const cibleTxt = { unique: "une cible", diffusion: "une cible et ses voisines", tous: "toute l'équipe", aleatoire: `${Math.round((c.params || [])[1] || 3)} coups sur des cibles tirées au hasard`, balayage: "3 cibles consécutives", autre: "—" }[c.cible] || c.cible;
    const jeu = `« ${c.nom || c.cle} » (${c.cle}${c.phases && c.phases.length ? `, phase${c.phases.length > 1 ? "s" : ""} ${c.phases.join("/")}` : ""}${c.cd ? `, recharge ${c.cd}` : ""}${c.icd ? `, délai initial ${c.icd}` : ""}) — ${c.texte || "(pas de texte)"} ${frappe(c) ? `Élément : ${ELEM[c.elem] || c.elem}. Cible : ${cibleTxt}. ` : ""}Paramètres du jeu : [${(c.params || []).join(", ")}]${frappe(c) ? " (le 1er est le multiplicateur d'ATQ ; le sens des autres dépend de la capacité)" : ""}.${c.energie ? ` Énergie donnée à l'allié touché : ${c.energie}.` : ""}`;
    const simParties = [];
    if (frappe(c)) simParties.push(`DGT : ATQ de l'ennemi × ${nb(c.params[0])}${c.cible === "tous" && /répartis/i.test(c.texte || "") ? " (réparti entre les cibles)" : ""}, réduits par la DÉF de l'allié, sa RÉS (${ELEM[c.elem] || c.elem}) et ses réductions de DGT subis ; énergie donnée à chaque allié touché : ${c.energie || 5}`);
    for (const p of phrasesOk) simParties.push(`« ${p.texte} » → ${p.note}`);
    for (const p of phrasesGere) simParties.push(`« ${p.texte} » → ${p.note}`);
    if (phrasesNon.length) simParties.push(`NON appliqué : ${phrasesNon.map((p) => `« ${p.texte} » (${p.note})`).join(" ; ")}`);
    if (!simParties.length) simParties.push("Aucun effet simulable lu dans le texte.");
    let statut;
    if (bossData) statut = "approche";
    else if (passive && phrasesNon.length && !phrasesOk.length) statut = "absent";
    else if (phrasesNon.length) statut = frappe(c) ? "approche" : "absent";
    else if (phrasesOk.length || phrasesGere.length) statut = "approche";
    else statut = frappe(c) ? "exact" : "info";
    if (jouee === false && statut !== "info") statut = statut === "exact" ? "approche" : statut;
    const notes = [];
    if (bossData) notes.push("Ennemi modélisé à la main (boss.json) : ces effets sont ceux de la modélisation manuelle, pas de l'interpréteur.");
    if (jouee === false) notes.push("Cette capacité n'est jamais choisie par l'IA / la boucle du simulateur (hors liste ou sans DGT sous l'ancienne boucle).");
    if (phrasesNon.length) notes.push("Effets non interprétés : valeur ou portée ambiguë dans le texte ; règle de prudence = ne rien appliquer.");
    if (phrasesGere.length) notes.push("Chances et durées des malus déduites de l'ordre habituel des paramètres [mult., chance, durée, mult. DoT].");
    rows.push({
      cle: `${passive ? "passif" : "coup"}-${c.id}`, groupe: passive ? "Passifs et phases" : "Coups", titre: c.nom || c.cle,
      jeu, sim: simParties.join(" | ") + (jouee === true ? "" : ""),
      statut, ...(notes.length ? { note: notes.join(" ") } : {}), source: "data/modes/capacites.json (texte et paramètres du jeu)",
    });
  }

  const nbSt = (s) => rows.filter((r) => r.statut === s).length;
  const resume = `${RANG[d.rang] || d.rang} (niveau${nivs.length > 1 ? "x" : ""} ${[...new Set(nivs)].join(", ")}) ${app.length ? `présent dans ${[...new Set(app.map((a) => a.mode))].join(", ")}` : "hors modes (monde / donjon)"}. ${bossData ? "Modélisé à la main dans boss.json." : iaOk ? `Joue ses capacités selon son fichier d'IA (${d.ia}).` : ia ? "Fichier d'IA non rejouable : ancienne boucle (capacités à DGT dans l'ordre)." : "Capacités à DGT dans l'ordre de la liste."} ${caps.length} capacité${caps.length > 1 ? "s" : ""}. Bilan de la fiche : ${nbSt("exact")} exact, ${nbSt("approche")} approché, ${nbSt("absent")} absent, ${nbSt("faux")} faux.`;
  return { id: String(id), nom: d.nom, groupe, sous, maj: MAJ, resume, capacites: rows };
}

// ── génération ──────────────────────────────────────────────────────────────
const parId = new Map();
for (const [k, v] of Object.entries(ENN)) { if (!parId.has(v.id)) parId.set(v.id, []); parId.get(v.id).push(k); }
const existants = new Set(readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)));
let n = 0;
for (const [id, cles] of parId) {
  if (existants.has(String(id)) && !refaire) continue;
  const fichier = new URL(`${id}.json`, DIR);
  if (existsSync(fichier) && !refaire) continue;
  if (refaire && existants.has(String(id))) {
    // --refaire ne touche que les fiches générées par ce script (maj 2026-12-15 + « Bilan de la fiche »)
    const x = JSON.parse(readFileSync(fichier, "utf-8"));
    if (x.maj !== MAJ || !/Bilan de la fiche/.test(x.resume || "") || x.genere !== true) continue;
  }
  const f = ficheDe(id, cles);
  f.genere = true;
  writeFileSync(fichier, JSON.stringify(f, null, 1));
  n += 1;
}
// Fiches écrites à la main avant ce script : on ne remplace que ce que les nouveaux effets changent
// (ligne d'IA de « Monster_Common_SequenceThree_AI » ; coups dont un effet non-DGT est maintenant appliqué).
let maj = 0;
for (const [id, cles] of parId) {
  const fichier = new URL(`${id}.json`, DIR);
  if (!existsSync(fichier)) continue;
  const x = JSON.parse(readFileSync(fichier, "utf-8"));
  if (x.genere) continue;
  const g = ficheDe(id, cles);
  let change = false;
  for (const r of x.capacites) {
    const n = g.capacites.find((y) => y.cle === r.cle);
    if (!n) continue;
    const effet = r.cle.startsWith("coup-") && / → (retard|soin|ATQ|DÉF|à chaque attaque|chance de base)/.test(n.sim) && !/NON appliqué/.test(n.sim);
    const seq = r.cle === "ia" && ENN[cles[0]].ia === "Monster_Common_SequenceThree_AI.json" && !BOSS[ENN[cles[0]].nom];
    if (effet || seq) {
      if (r.sim === n.sim) continue;
      r.sim = n.sim; r.statut = n.statut; if (n.note) r.note = n.note; else delete r.note; r.maj = MAJ; change = true;
    }
  }
  if (change) { x.maj = MAJ; writeFileSync(fichier, JSON.stringify(x, null, 1)); maj += 1; }
}
console.log(`${maj} fiches existantes mises à jour`);
console.log(`${n} fiches écrites (${parId.size} ennemis distincts, ${existants.size} fiches déjà présentes)`);
