/**
 * performances.js — étoiles obtenues EN JEU (import HoYoLAB) et MEILLEURE SIMULATION de chaque niveau.
 *
 * Clé d'un niveau : `mode|saison|niveau` (+ `|s` pour la difficulté Stellaire / difficile).
 *   compte.data.jeu[clé]        = { etoiles, extra, tierce, cycles?, points?, date, source: "hoyolab" }
 *   compte.data.meilleures[clé] = { etoiles, max, cycles?, points?, equipes: [[ids]], date, profondeur }
 *
 * Réponses HoYoLAB (d'après genshin.py, seriaati) :
 *   challenge / challenge_story / challenge_boss : { groups: [{ schedule_id, name_mi18n }],
 *     all_floor_detail: [{ maze_id, name, star_num, extra_star_num, is_tierce, round_num, node_1: { score }, node_2 }] }
 *   challenge_peak : { challenge_peak_records: [{ group: { group_id }, mob_records: [{ maze_id, star_num, round_num }],
 *     boss_record: { maze_id, star_num, round_num, hard_mode } }] }
 */

export const cleNiveau = (mode, saisonId, niveauId, stell = false) => `${mode}|${saisonId}|${niveauId}${stell ? "|s" : ""}`;
const enPoints = (mode) => mode === "fiction" || mode === "ombre";

const ROMAINS = { I: 1, V: 5, X: 10, L: 50 };
function romain(s) {
  let t = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAINS[s[i]], w = ROMAINS[s[i + 1]] || 0;
    t += v < w ? -v : v;
  }
  return t;
}
/** Numéro d'étage tiré du nom donné par HoYoLAB (« … (XII) », « … 12 », « Étage 3 »). */
function numeroDuNom(nom) {
  const s = String(nom || "").trim();
  let m = s.match(/\(?\b([IVXL]+)\)?\s*$/);
  if (m) return romain(m[1]);
  m = s.match(/(\d+)\s*\)?\s*$/);
  return m ? Number(m[1]) : null;
}

/** Étages des saisons du mode : id d'étage → { saison, etage }. */
function indexEtages(saisons) {
  const m = new Map();
  for (const s of saisons || []) for (const e of s.etages || s.niveaux || []) m.set(String(e.id), { saison: s, etage: e });
  return m;
}

/** Cycles du record. 0 est un vrai score (gagné dès le premier cycle) ; sans équipe rendue, l'étage a été passé sans être joué. */
const cyclesLus = (n, equipe) => (n != null && (equipe || []).length ? Number(n) : null);

/** L'objectif spécial (4e étoile) du nœud supplémentaire est-il rempli par cette partie Stellaire ? */
function specialRempli(saison, etage, val) {
  const n = (saison.etages || []).find((e) => e.apres === etage.id && e.objectifSpecial);
  if (!n || !val.tierce || val.etoiles < 3) return false;
  const pts = /(\d[\d\s]*)\s*points/.exec(n.objectifSpecial), cyc = /(\d+)\s*cycles?[^.]*restants/.exec(n.objectifSpecial);
  if (pts) return val.points >= Number(pts[1].replace(/\s/g, ""));
  return !!(cyc && n.cycles && val.cycles != null && n.cycles - val.cycles >= Number(cyc[1]));
}

/**
 * Deux relevés du même étage : partie normale et partie Stellaire (is_tierce), ou deux saisons lues à la suite. Rien ne se perd : la
 * normale garde la place principale, la Stellaire va dans `stellaire`, et la 4e étoile (`extra`) est gardée d'où qu'elle vienne.
 */
export function fusionnerEtoiles(a, b) {
  if (!a) return b;
  const extra = Math.max(a.extra || 0, b.extra || 0);
  const detail = (v) => ({ etoiles: v.etoiles, ...(v.cycles != null ? { cycles: v.cycles } : {}), ...(v.points != null ? { points: v.points } : {}), ...(v.noeuds ? { noeuds: v.noeuds } : {}) });
  if (!!a.tierce === !!b.tierce) return { ...a, ...b, extra, ...(a.stellaire || b.stellaire ? { stellaire: b.stellaire || a.stellaire } : {}) };
  const [n, s] = a.tierce ? [b, a] : [a, b];
  return { ...n, etoiles: Math.max(n.etoiles || 0, s.etoiles || 0), extra, stellaire: detail(s) };
}

/**
 * Réponse HoYoLAB d'un mode → entrées { cle, val }. `saisons` : données du site pour ce mode
 * (data/modes/chaos.json filtré, fiction.json, ombre.json, arbitrage.json).
 */
export function etoilesDepuisHoyolab(mode, data, saisons) {
  const sortie = [];
  if (!data) return sortie;
  const idx = indexEtages(saisons);
  const date = new Date().toISOString().slice(0, 10);
  if (mode === "arbitrage") {
    for (const rec of data.challenge_peak_records || []) {
      const gid = rec.group && rec.group.group_id;
      const saison = (saisons || []).find((s) => String(s.id) === String(gid));
      const niveaux = saison ? saison.niveaux || [] : [];
      const cav = niveaux.filter((n) => !n.boss);
      const roi = niveaux.find((n) => n.boss);
      (rec.mob_records || []).forEach((m, i) => {
        if (!m || !(m.has_challenge_record ?? true)) return;
        const t = idx.get(String(m.maze_id)) || (saison && cav[i] ? { saison, etage: cav[i] } : null);
        if (!t) return;
        sortie.push({ cle: cleNiveau(mode, t.saison.id, t.etage.id), val: { etoiles: Number(m.star_num) || 0, extra: 0, cycles: cyclesLus(m.round_num, m.avatars),
          ...((m.avatars || []).length ? { noeuds: [{ ids: m.avatars.map((a) => String(a.id)), cycles: cyclesLus(m.round_num, m.avatars) }] } : {}), date, source: "hoyolab" } });
      });
      const b = rec.boss_record;
      if (b && (b.has_challenge_record ?? true)) {
        const t = idx.get(String(b.maze_id)) || (saison && roi ? { saison, etage: roi } : null);
        if (t) sortie.push({ cle: cleNiveau(mode, t.saison.id, t.etage.id, !!b.hard_mode), val: { etoiles: Number(b.star_num) || 0, extra: 0, cycles: Number(b.round_num) || null, date, source: "hoyolab" } });
      }
    }
    return sortie;
  }
  const schedule = data.groups && data.groups[0] ? data.groups[0].schedule_id : data.schedule_id;
  const saisonAnnoncee = (saisons || []).find((s) => String(s.id) === String(schedule));
  const etagesSaison = saisonAnnoncee ? (saisonAnnoncee.etages || []).filter((e) => e.etage !== 99) : [];
  for (const f of data.all_floor_detail || []) {
    let t = idx.get(String(f.maze_id));
    // maze_id inconnu, ou rattaché à une autre saison que celle annoncée : on retrouve l'étage par son numéro.
    if ((!t || (saisonAnnoncee && t.saison.id !== saisonAnnoncee.id)) && saisonAnnoncee) {
      t = null;
      const n = numeroDuNom(f.name);
      const e = etagesSaison.find((x) => x.etage === n);
      if (e) t = { saison: saisonAnnoncee, etage: e };
    }
    if (!t) continue;
    // Partie Stellaire rendue sous l'id du nœud supplémentaire : elle compte pour le dernier étage, celui que le site affiche.
    let tierce = !!f.is_tierce;
    if (t.etage.etage === 99) {
      const base = (t.saison.etages || []).find((e) => e.id === t.etage.apres);
      if (!base) continue;
      t = { saison: t.saison, etage: base };
      tierce = true;
    }
    // Équipes jouées en jeu (ids du jeu) et score de chaque nœud : pour rejouer exactement la run dans le simulateur.
    const noeuds = ["node_1", "node_2", "node_3"].filter((k) => f[k] && (f[k].avatars || []).length)
      .map((k) => ({ ids: f[k].avatars.map((a) => String(a.id)), score: f[k].score != null ? Number(f[k].score) : null, bonus: (f[k].buff && (f[k].buff.name_mi18n || f[k].buff.name)) || null }));
    const points = enPoints(mode) ? ["node_1", "node_2", "node_3"].reduce((s, k) => s + (f[k] && Number(f[k].score) ? Number(f[k].score) : 0), 0) : null;
    const nb = Number(f.star_num) || 0;
    const val = {
      etoiles: Math.min(3, nb), extra: Math.max(Number(f.extra_star_num) || 0, nb > 3 ? 1 : 0), tierce,
      ...(enPoints(mode) ? { points } : { cycles: cyclesLus(f.round_num, noeuds) }), ...(noeuds.length ? { noeuds } : {}), date, source: "hoyolab" };
    if (!val.extra && specialRempli(t.saison, t.etage, val)) val.extra = 1;
    const cle = cleNiveau(mode, t.saison.id, t.etage.id);
    const deja = sortie.find((x) => x.cle === cle);
    if (deja) deja.val = fusionnerEtoiles(deja.val, val);
    else sortie.push({ cle, val, stellaire: (t.saison.etages || []).some((e) => e.apres === t.etage.id) });
  }
  // 4e étoile annoncée pour la saison (extra_star_num en tête de réponse) mais sur aucun étage : elle appartient au dernier.
  if (Number(data.extra_star_num) > 0 && !sortie.some((x) => x.val.extra > 0)) {
    const d = sortie.find((x) => x.stellaire);
    if (d) d.val.extra = 1;
  }
  for (const x of sortie) delete x.stellaire;
  return sortie;
}

/** Répartitions complètes déjà enregistrées sur cet étage (meilleure simulation, record en jeu) : [[membres, …] par nœud]. Le duel final de la recherche les rejoue. */
export function repartitionsDuCompte(compte, modeId, saisonId, niveauId, stell = false, cavaliers = null) {
  const { jeu = {}, meilleures = {} } = (compte && compte.data) || {};
  const parId = new Map(Object.entries((compte && compte.personnages) || {}).map(([id, p]) => [String(p.gameId), id]));
  const m = meilleures[cleNiveau(modeId, saisonId, niveauId, stell)], r0 = jeu[cleNiveau(modeId, saisonId, niveauId)] || {};
  // Partie Stellaire seule : HoYoLAB la donne sans partie normale, elle est alors rangée à la racine avec `tierce`. Arbitrage : un record par Cavalier.
  const r = cavaliers ? { noeuds: cavaliers.flatMap((c) => ((jeu[cleNiveau(modeId, saisonId, c.id)] || {}).noeuds || [null])[0] || { ids: [] }) }
    : stell ? (r0.tierce ? r0 : r0.stellaire) : (r0.tierce ? null : r0);
  return [m && m.equipes, r && (r.noeuds || []).map((n) => (n.ids || []).map((x) => parId.get(String(x))).filter(Boolean))]
    .filter((l) => l && l.length && l.every((e) => e && e.length === 4));
}

/** a meilleure que b ? Plus d'étoiles, puis moins de cycles (ou plus de points). */
export function meilleureQue(mode, a, b) {
  if (!b) return true;
  // Nœuds gagnés d'abord (Arbitrage : un Cavalier perdu = Roi renforcé), puis étoiles.
  if (a.gagnes != null && b.gagnes != null && a.gagnes !== b.gagnes) return a.gagnes > b.gagnes;
  if ((a.etoiles || 0) !== (b.etoiles || 0)) return (a.etoiles || 0) > (b.etoiles || 0);
  if (enPoints(mode)) return (a.points || 0) > (b.points || 0);
  const ca = Number.isFinite(a.cycles) ? a.cycles : Infinity, cb = Number.isFinite(b.cycles) ? b.cycles : Infinity;
  return ca < cb;
}

/** Résultat de simulation (simmode / fiche) → performance à comparer et garder. */
export function perfDeResultat(mode, r, profondeur = null) {
  if (!r || !r.equipes || !r.equipes.length) return null;
  const et = Array.isArray(r.etoiles) ? r.etoiles : null;
  const tot = r.total && typeof r.total === "object" ? r.total.med : r.total;
  return {
    etoiles: et ? et.filter(Boolean).length : 0, max: et ? et.length : 3,
    ...(enPoints(mode) ? { points: Number.isFinite(tot) ? Math.round(tot) : null } : { cycles: Number.isFinite(tot) ? Math.round(tot * 10) / 10 : null }),
    equipes: r.equipes.map((e) => (e.membres || []).slice()),
    gagnes: r.equipes.filter((e) => e.resultat ? e.resultat.victoire >= 0.5 : e.gagne !== false).length,
    date: new Date().toISOString().slice(0, 16).replace("T", " "),
    profondeur: profondeur || r.profondeur || null,
  };
}
