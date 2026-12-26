/**
 * ia-ennemi.js — interpréteur des fichiers d'IA du jeu (Config/ConfigAI), sous la forme compacte
 * produite par tools/extraire_ia.py (data/modes/ia.json ; format décrit en tête de ce script).
 *
 * Module pur (aucune dépendance au simulateur) : l'appelant fournit un contexte
 *   ctx = { phase, rand(), pc, nombre(alias) -> n|undefined, drapeau(cible, drapeau) -> bool|undefined,
 *           modificateur(cible, nom) -> bool|undefined }
 * et reçoit la clé de la compétence à lancer (« Skill01 »…) ; le choix de la cible reste au simulateur.
 *
 * Règles reprises du jeu :
 *  - chaque décision (ou groupe « stepper ») a des axes ; tous doivent réussir, le score est la
 *    somme des scores de réussite ; on joue la décision de meilleur score (égalité : la première) ;
 *  - un axe CheckSkillUsability réussit si la compétence est disponible : au tour t de l'ennemi
 *    (1, 2…), t ≥ InitialCD et, si déjà lancée au tour u, t − u ≥ CD ;
 *  - les tâches de la décision retenue s'exécutent dans l'ordre (affectations de variables,
 *    ajouts bornés, branches) ; la première UseSkill donne la compétence.
 * Valeurs par défaut des prédicats non évaluables : modificateur/drapeau absent, hasard faux,
 * limite d'usage non atteinte (vrai). Les modificateurs posés par l'IA elle-même sur le lanceur
 * (AddModifier/RemoveModifier) sont suivis.
 */

const OPS = {
  "==": (a, b) => a === b, "!=": (a, b) => a !== b, ">": (a, b) => a > b,
  ">=": (a, b) => a >= b, "<": (a, b) => a < b, "<=": (a, b) => a <= b,
};
const num = (x) => typeof x === "number" && Number.isFinite(x);

/** État d'IA d'un ennemi : variables dynamiques, modificateurs du lanceur, tour, dernières utilisations. */
export function creerEtat(ia) {
  return { vars: { ...(ia.vars || {}) }, mods: new Set(), tour: 0, dernier: {}, phaseVue: 1, nPhases: 0, visites: null };
}

function evaluerP(p, st, ctx) {
  if (p.et) return p.et.every((x) => evaluerP(x, st, ctx));
  if (p.ou) return p.ou.some((x) => evaluerP(x, st, ctx));
  if (p.non) return !evaluerP(p.non, st, ctx);
  if (p.var !== undefined) {
    const a = st.vars[p.var] || 0;
    return num(p.v) ? OPS[p.op](a, p.v) : false;
  }
  if (p.phase !== undefined) return num(p.v) ? OPS[p.phase](ctx.phase || 1, p.v) : false;
  if (p.nb !== undefined) {
    const n = ctx.nombre ? ctx.nombre(p.nb, p.filtre) : undefined;
    return num(n) && num(p.v) ? OPS[p.op](n, p.v) : false;
  }
  if (p.mod !== undefined) {
    if (p.cible === "Caster" && st.mods.has(p.mod)) return true;
    const r = ctx.modificateur ? ctx.modificateur(p.cible, p.mod, p.filtre) : undefined;
    return r === undefined ? false : !!r;
  }
  if (p.drap !== undefined) {
    const r = ctx.drapeau ? ctx.drapeau(p.cible, p.drap) : undefined;
    return r === undefined ? false : !!r;
  }
  if (p.alea !== undefined) return ctx.rand ? ctx.rand() < (num(p.alea) ? p.alea : 0) : false;
  if (p.pc !== undefined) return num(ctx.pc) && num(p.v) ? OPS[p.pc](ctx.pc, p.v) : false;
  if (p.vivant !== undefined) {
    // Allié à la place n de la formation (ordre inverse si HighestFirst) : en vie ? Inconnu → oui.
    const r = ctx.vivant ? ctx.vivant(p.vivant, p.place || 0, !!p.inverse) : undefined;
    return r === undefined ? true : !!r;
  }
  if (p.couches !== undefined) {
    // Cumuls d'un modificateur (ByCompareModifierValue, Layer) : suivis par le simulateur, sinon 0.
    const n = (ctx.couches ? ctx.couches(p.cible, p.couches) : undefined) ?? ((st.couches && st.couches[p.couches]) || 0);
    return num(p.v) ? OPS[p.op](n, p.v) : false;
  }
  if (p.liste !== undefined) {
    // Au moins une cible de la liste (sans) / avec le modificateur. Inconnu : personne ne l'a.
    const r = ctx.listeMod ? ctx.listeMod(p.liste, p.listeMod, !!p.sans) : undefined;
    return r === undefined ? !!p.sans : !!r;
  }
  if (p.inconnu !== undefined) return !!p.defaut;
  return false;
}

/** Disponibilité d'une compétence sous recharge (axe CheckSkillUsability). */
function utilisable(a, st) {
  const t = st.tour;
  if (t < (a.ini || 0)) return false;
  const u = st.dernier[a.cd];
  return u === undefined || t - u >= (a.rech || 0);
}

/** Score d'une décision/groupe : somme des axes, ou null si un axe échoue. */
function score(d, st, ctx) {
  let sc = 0;
  for (const a of d.axes || []) {
    const ok = a.cd !== undefined ? utilisable(a, st) : evaluerP(a.p, st, ctx);
    if (!ok) return null;
    sc += num(a.s) ? a.s : 0;
  }
  return sc * (d.poids || 1);
}

/** Meilleure décision (feuille) : descend dans les groupes, première en cas d'égalité. */
function meilleure(liste, st, ctx) {
  let best = null;
  for (const d of liste) {
    const sc = score(d, st, ctx);
    if (sc === null) continue;
    let cand;
    if (d.decisions) {
      const sub = meilleure(d.decisions, st, ctx);
      if (!sub) continue;
      cand = { d: sub.d, sc: sc + sub.sc };
    } else cand = { d, sc };
    if (!best || cand.sc > best.sc + 1e-9) best = cand;
  }
  return best;
}

/** Exécute les tâches ; renvoie la première compétence demandée (ou null). */
function executer(taches, st, ctx, res) {
  for (const t of taches || []) {
    if (t.use !== undefined) { if (!res.use) res.use = t.use; res.utilisees.push(t.use); }
    else if (t.seq) res.seq = true;
    else if (t.def !== undefined || t.set !== undefined) { const k = t.def !== undefined ? t.def : t.set; if (num(t.v)) st.vars[k] = t.v; }
    else if (t.decl !== undefined) st.vars[t.decl] = 0; // DefineDynamicValue sans ResetValue : remis à 0
    else if (t.add !== undefined) {
      if (num(t.v)) {
        let v = (st.vars[t.add] || 0) + t.v;
        if (num(t.max)) v = Math.min(v, t.max);
        if (num(t.min)) v = Math.max(v, t.min);
        st.vars[t.add] = v;
      }
    } else if (t.compte !== undefined) { const n = ctx.nombre ? ctx.nombre(t.alias) : undefined; if (num(n)) st.vars[t.compte] = n; }
    else if (t.copie !== undefined) st.vars[t.vers] = st.vars[t.copie] || 0;
    else if (t.si) executer(evaluerP(t.si, st, ctx) ? t.alors : t.sinon, st, ctx, res);
    else if (t.modAj !== undefined) { if (t.cible === "Caster") st.mods.add(t.modAj); }
    else if (t.modRet !== undefined) { if (t.cible === "Caster") st.mods.delete(t.modRet); }
  }
}

/**
 * Changement de phase : une variable « Phase » externe (posée par le jeu) suit la phase ; sinon
 * (Hoolay : AIFlag repose sur la phase) on passe à la prochaine boucle d'états inédite
 * (voir entrees()).
 */
function suivrePhase(ia, st, ctx) {
  const ph = ctx.phase || 1;
  if (ph === st.phaseVue) return;
  const montee = ph > st.phaseVue;
  st.phaseVue = ph;
  if (!montee) return;
  for (const k of Object.keys(ia.externes || {})) if (/phase|stage|stance/i.test(k)) st.vars[k] = ph;
  // Valeurs posées par la capacité de changement de phase du jeu (OnStart de …_ChangePhase / …_Insert, tools/extraire_ia.py).
  const jeu = ia.auPhase && (ia.auPhase[ph] || ia.auPhase["2"]);
  if (jeu) { const garde = {}; for (const k of Object.keys(ia.externes || {})) if (/phase|stage|stance/i.test(k)) garde[k] = ph; Object.assign(st.vars, jeu, garde); return; }
  if (ia.phaseSimple === false) return;
  const ent = entrees(ia);
  if (ent.length > 1) {
    st.nPhases += 1;
    const e = ent[Math.min(st.nPhases, ent.length - 1)];
    Object.assign(st.vars, e);
  }
}

/** Variables à jour pour la phase en cours, avant de choisir une capacité (nombre d'actions du tour). */
export function suivre(ia, st, phase) {
  if (!ia.externes) preparer(ia);
  suivrePhase(ia, st, { phase });
}

/** Un tour d'IA : { cle, decision } ou null si aucune décision ne passe. */
export function prochaine(ia, st, ctx) {
  if (!ia.externes) preparer(ia);
  suivrePhase(ia, st, ctx);
  st.tour += 1;
  const b = meilleure(ia.decisions, st, ctx);
  if (!b) { st.tour -= 1; return null; }
  const res = { use: null, utilisees: [] };
  executer(b.d.taches, st, ctx, res);
  for (const u of res.utilisees) st.dernier[u] = st.tour;
  if (!res.use) return res.seq ? { seq: true, decision: b.d.nom } : null; // UseSequencedSkill : la capacité suivante de la liste de l'ennemi (battle.js)
  return { cle: res.use, decision: b.d.nom };
}

// ───────────── Valeurs initiales (les fichiers d'IA ne les contiennent pas) ─────────────

const CACHE_ENT = new WeakMap();

function parcourirP(p, f) {
  f(p);
  for (const k of ["et", "ou"]) if (p[k]) for (const x of p[k]) parcourirP(x, f);
  if (p.non) parcourirP(p.non, f);
}
function parcourirT(l, f) {
  for (const t of l || []) { f(t); if (t.si) { parcourirT(t.alors, f); parcourirT(t.sinon, f); } }
}
function feuilles(liste, out = []) {
  for (const d of liste) { if (d.decisions) feuilles(d.decisions, out); else out.push(d); }
  return out;
}

/** Contraintes « var == v » d'un prédicat : liste d'alternatives { clé: v }. */
function alternatives(p, ecrites) {
  if (p.var !== undefined && p.op === "==" && num(p.v) && ecrites.has(p.var)) return [{ [p.var]: p.v }];
  if (p.et) {
    let r = [{}];
    for (const x of p.et) {
      const a = alternatives(x, ecrites);
      r = r.flatMap((u) => a.map((v) => ({ ...u, ...v })));
    }
    return r;
  }
  if (p.ou) return p.ou.flatMap((x) => alternatives(x, ecrites));
  return [{}];
}

/** Contexte neutre pour deviner et simuler : 4 persos, 3 ennemis, rien de spécial. */
function ctxNeutre(phase = 1) {
  return { phase, rand: () => 0.99, pc: 3, nombre: (a) => (/Light|Enemy/.test(a) ? 4 : /Summoned/.test(a) ? 0 : 3) };
}

/** Variables écrites par l'IA, variables seulement lues (posées par le jeu). */
function variables(ia) {
  const ecrites = new Set(), lues = new Map();
  for (const d of feuilles(ia.decisions)) {
    parcourirT(d.taches, (t) => { for (const k of ["def", "set", "add", "compte", "vers"]) if (t[k] !== undefined) ecrites.add(t[k]); });
  }
  const lire = (p) => parcourirP(p, (q) => { if (q.var !== undefined) { if (!lues.has(q.var)) lues.set(q.var, []); if (q.op === "==" && num(q.v)) lues.get(q.var).push(q.v); } });
  const parcours = (l) => { for (const d of l) { for (const a of d.axes || []) if (a.p) lire(a.p); if (d.decisions) parcours(d.decisions); else parcourirT(d.taches, (t) => { if (t.si) lire(t.si); }); } };
  parcours(ia.decisions);
  const externes = {};
  for (const [k, vs] of lues) if (!ecrites.has(k)) externes[k] = /phase|stage|stance/i.test(k) && vs.length ? Math.min(...vs) : 0;
  return { ecrites, externes };
}

/** Joue n tours depuis un état ; renvoie { ok, etats } (clé d'état à chaque tour). */
export function essai(ia, vars, n, phase) {
  const st = creerEtat(ia);
  st.vars = { ...vars };
  const ctx = ctxNeutre(phase);
  let ok = 0;
  const trace = [];
  for (let i = 0; i < n; i++) {
    trace.push(JSON.stringify(st.vars, Object.keys(st.vars).sort()));
    const r = prochaine(ia, st, ctx);
    if (!r) continue;
    ok += 1;
    for (const x of ia.etats || []) if (x.def && !x.si && x.quand === r.cle) Object.assign(st.vars, x.def); // variables écrites par la capacité elle-même
  }
  return { ok, trace, st };
}

/**
 * Candidats d'états de départ, dans l'ordre du fichier : conditions d'égalité des premières
 * décisions sur les variables que l'IA écrit elle-même (les autres, posées par le jeu, valent 0
 * ou, pour une « phase », sa plus petite valeur testée).
 */
export function candidats(ia) {
  const { ecrites, externes } = variables(ia);
  const out = [];
  const vus = new Set();
  const base = { ...externes };
  const pures = [], autres = [];
  for (const d of feuilles(ia.decisions)) {
    // « pure » : axes ne lisant que des variables que l'IA écrit (pas de modificateur, de variable du jeu…)
    let pure = true;
    for (const a of d.axes || []) if (a.p) parcourirP(a.p, (q) => { if (q.var !== undefined ? !ecrites.has(q.var) : (q.mod !== undefined || q.drap !== undefined || q.nb !== undefined || q.inconnu !== undefined || q.alea !== undefined || q.phase !== undefined || q.pc !== undefined || q.vivant !== undefined || q.couches !== undefined || q.liste !== undefined)) pure = false; });
    for (const a of d.axes || []) {
      if (!a.p) continue;
      for (const alt of alternatives(a.p, ecrites)) {
        if (!Object.keys(alt).length) continue;
        const v = { ...base };
        for (const k of ecrites) v[k] = 0;
        Object.assign(v, alt);
        const c = JSON.stringify(v, Object.keys(v).sort());
        if (!vus.has(c)) { vus.add(c); (pure ? pures : autres).push(v); }
      }
    }
  }
  out.push(...pures, ...autres);
  if (!out.length) out.push({ ...base });
  return out;
}

/** Choisit l'état de départ : le premier candidat qui joue sans blocage sur 40 tours (sinon le meilleur). */
export function deviner(ia) {
  const { externes } = variables(ia);
  const cands = candidats(ia);
  let best = null;
  for (const c of cands) {
    const r = essai(ia, c, 40, 1);
    if (!best || r.ok > best.ok) best = { vars: c, ok: r.ok };
    if (r.ok === 40) break;
  }
  return { vars: best.vars, externes, ok: best.ok, n: cands.length };
}

/**
 * Entrées de « boucles d'états » successives (phases suivantes d'une IA qui ne lit pas la phase) :
 * pour chaque candidat, la boucle atteinte ; on garde le premier candidat de chaque boucle
 * inédite, la boucle de départ en tête.
 */
function entrees(ia) {
  if (CACHE_ENT.has(ia)) return CACHE_ENT.get(ia);
  const out = [];
  const vues = new Set();
  const departs = [ia.vars, ...candidats(ia)];
  for (const c of departs) {
    const r = essai(ia, c, 60, 1);
    if (r.ok < 30) continue;
    const fin = r.trace.slice(30);
    const boucle = [...new Set(fin)].sort().join("#");
    if (vues.has(boucle)) continue;
    vues.add(boucle);
    out.push(c);
  }
  CACHE_ENT.set(ia, out);
  return out;
}

/** Une IA est-elle sensible à la phase du monstre (prédicat de phase quelque part) ? */
export function litLaPhase(ia) {
  let r = false;
  const f = (p) => parcourirP(p, (q) => { if (q.phase !== undefined) r = true; });
  const parcours = (l) => { for (const d of l) { for (const a of d.axes || []) if (a.p) f(a.p); if (d.decisions) parcours(d.decisions); else parcourirT(d.taches, (t) => { if (t.si) f(t.si); }); } };
  parcours(ia.decisions);
  return r;
}

/** Prépare une IA lue de ia.json : externes, drapeau « phaseSimple ». À appeler une fois. */
export function preparer(ia) {
  if (ia.externes) return ia;
  const { externes } = variables(ia);
  ia.externes = externes;
  ia.phaseSimple = !litLaPhase(ia);
  return ia;
}
