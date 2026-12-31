/**
 * hoyolab.js — convertir la réponse HoYoLAB « avatar/info?need_wiki=true » (tous les persos du compte)
 * en fiches du compte, avec le même format que l'import de vitrine (mihomo.js).
 *
 * Réponse (d'après genshin.py, modèles StarRailDetailCharacter, langue fr-fr) :
 *   avatar_list[] : id, name, element, rarity, rank (eidolons), level, base_type,
 *     ex_ranks[] (eidolons d'affinité « Ex », jeu 4.7, à part de `rank` ; champ d'après genshin.py 1.7.33) :
 *       id, pos, name, icon, desc, is_unlocked,
 *     equip {id, level, rank (superposition), name, rarity},
 *     relics[] et ornaments[] : {id, pos (1..6), name, level, rarity, main_property {property_type, value},
 *       properties[{property_type, value, times}]},
 *     properties[] (panneau) : {property_type, base, add, final},
 *     skills[] : {point_id, point_type, level, is_activated, …} ;
 *   property_info { <type>: { name, property_name_relic, … } } : noms des stats, en français.
 * Valeurs : textes (« 3 600 », « 70.5% »).
 *
 * Champ inattendu ou absent : on garde ce qu'on sait lire et on le signale dans `inconnus` (jamais inventé).
 */

import { convertirPerso, fusionImport, retrouver } from "./mihomo.js";
import { GROUPES, idGroupe } from "./groupes.js";
import { baseDe, basesProgression, elevationsPossibles, progression } from "./sim/profils.js";
import { coneParIdJeu } from "./sim/catalogue-cones.js";
import { TRACES_JEU, TRACES_ORIGINE } from "./sim/traces-jeu.js";

/** Libellés officiels (AvatarPropertyConfig + TextMapFR) : « Chances de coup critique », « Augm. des DGT de feu », « DGT physiques »… */
/** Nom de stat HoYoLAB (français) → clé du site ; `pct` : la valeur porte un « % ». */
function cleStat(nom, pct) {
  const n = String(nom || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const elem = n.match(/dgt (?:de )?(physiques?|feu|glace|foudre|vent|quantiques?|imaginaires?)/);
  if (elem) return `dmg_${{ physique: "physical", physiques: "physical", feu: "fire", glace: "ice", foudre: "lightning", vent: "wind", quantique: "quantum", quantiques: "quantum", imaginaire: "imaginary", imaginaires: "imaginary" }[elem[1]]}`;
  if (/(?:taux|chances?) (?:de coup )?crit/.test(n)) return "cr";
  if (/dgt crit|degats crit/.test(n)) return "cd";
  if (/rupture/.test(n)) return "brk";
  if (/energie/.test(n)) return "err";
  if (/application|chances d.app/.test(n)) return "ehr";
  if (/res.*effet/.test(n)) return "res";
  if (/soin/.test(n)) return "heal";
  if (/allegresse/.test(n)) return "elation";
  if (/vitesse|^vit\b/.test(n)) return "spd";
  if (/^pv|pv max|points de vie/.test(n)) return pct ? "hp_pct" : "hp";
  if (/^atq|attaque/.test(n)) return pct ? "atk_pct" : "atk";
  if (/^def/.test(n)) return pct ? "def_pct" : "def";
  return null;
}

const nombre = (v) => Number(String(v ?? "").replace(/[\s  %]/g, "").replace(",", ".")) || 0;
const enPct = (v) => /%/.test(String(v ?? ""));

/** Id de pièce de relique (ex. 61021, 63015) → id du set (102, 301). */
const setDe = (id) => String(Math.floor(Number(id) / 10) % 1000);

/**
 * Réponse HoYoLAB → { persos, inconnus }. `sets` : data/reference/sets.json (id du set → nom français).
 */
export function convertirHoyolab(data, sets = {}) {
  if (!data || !Array.isArray(data.avatar_list)) throw new Error("Réponse HoYoLAB sans liste de persos.");
  const infos = data.property_info || {};
  const nomProp = (t) => (infos[t] && (infos[t].property_name_relic || infos[t].name)) || "";
  const inconnus = new Set();
  const cleProp = (t, v) => {
    const k = cleStat(nomProp(t), enPct(v));
    if (!k) inconnus.add(nomProp(t) || `type ${t}`);
    return k;
  };
  const persos = data.avatar_list.map((a) => {
    const pieces = [...(a.relics || []), ...(a.ornaments || [])];
    const reliques = pieces.map((r) => ({
      type: Number(r.pos),
      name: r.name,
      set_name: (sets[setDe(r.id)] && sets[setDe(r.id)].nom) || null,
      level: r.level,
      rarity: r.rarity,
    }));
    const nbSet = new Map();
    for (const r of reliques) if (r.set_name) nbSet.set(r.set_name, (nbSet.get(r.set_name) || 0) + 1);
    // Format Mihomo minimal, puis on remplace stats et reliques par les valeurs HoYoLAB (déjà finales).
    const p = convertirPerso({
      id: a.id,
      name: a.name,
      rarity: a.rarity,
      // Eidolons : `rank` ; sinon le nombre d'eidolons débloqués dans `ranks` (is_unlocked).
      rank: Number.isFinite(Number(a.rank)) && a.rank !== null && a.rank !== "" ? Number(a.rank) : (a.ranks || []).filter((r) => r.is_unlocked).length,
      level: a.level,
      element: { id: String(a.element || "").toLowerCase() },
      light_cone: a.equip ? { id: a.equip.id, name: a.equip.name, rank: a.equip.rank, level: a.equip.level } : null,
      relic_sets: [...nbSet].map(([name, num]) => ({ name, num })),
      skill_trees: (a.skills || []).map((s) => ({ id: s.point_id, level: s.is_activated === false ? 0 : Number(s.level) || 0 })),
      skills: (a.skills || []).filter((s) => s.is_activated !== false).map((s) => ({ id: s.point_id, type: typeComp(s.point_id), level: s.level, eidolon: s.is_rank_work })),
    });
    // Panneau : valeurs finales HoYoLAB.
    const stats = { ...p.stats };
    const base = { ...p.base };
    for (const pr of a.properties || []) {
      const k = cleProp(pr.property_type, pr.final);
      if (!k) continue;
      const fin = nombre(pr.final);
      if (k.startsWith("dmg_")) { if (k === `dmg_${({ imag: "imaginary", phys: "physical" })[p.element] || p.element}`) stats.dmg = fin; continue; }
      if (["hp", "atk", "def", "spd"].includes(k)) { stats[k] = fin; base[k] = nombre(pr.base); continue; }
      // HoYoLAB affiche la régénération d'énergie totale (124,4 %) ; le site garde le bonus seul (24,4), comme Mihomo.
      stats[k] = k === "err" ? Math.round(Math.max(0, fin - 100) * 10) / 10 : fin;
    }
    p.stats = stats;
    p.base = base;
    p.reliques = pieces.map((r, i) => {
      const m = r.main_property || {};
      return {
        slot: Number(r.pos),
        nom: r.name,
        set: reliques[i].set_name,
        niveau: r.level,
        rarete: r.rarity,
        main: { k: cleProp(m.property_type, m.value), v: nombre(m.value) },
        subs: (r.properties || []).map((s) => ({ k: cleProp(s.property_type, s.value), v: nombre(s.value), n: Number(s.times) || 1 })),
      };
    });
    p.source = "hoyolab";
    Object.assign(p, lireEx(a), lireVersion(a));
    if (!p.voie) delete p.voie; // HoYoLAB ne donne que base_type : la voie déjà connue de la fiche est gardée
    return p;
  });
  return { persos, inconnus: [...inconnus] };
}

/**
 * HoYoLAB désigne une compétence par son nœud d'arbre (point_id 1309002), pas par son identifiant (130902) : type d'après les trois
 * derniers chiffres (AvatarSkillTreeConfig, PointID → LevelUpSkillID). null pour les autres nœuds (traces, bonus de stats, technique).
 */
const COMP_NOEUD = { "001": "Normal", "002": "BPSkill", "003": "Ultra", "004": "Talent", "301": "MemospriteSkill", "302": "MemospriteTalent", "420": "ElationDamage" };
const typeComp = (point) => COMP_NOEUD[String(point || "").slice(-3)] || null;

/**
 * Personnage Novaflare : version jouée par le compte. Le jeu met la version Novaflare par défaut et laisse remettre celle d'avant
 * (« Renforcement du personnage »). `cur_enhanced_id` vaut 1 ou 0 ; les identifiants de l'arbre (1004… ou 11004…) doivent dire pareil,
 * sinon on garde la version par défaut. Rien pour les autres personnages ni quand la réponse ne le dit pas.
 */
export function lireVersion(a) {
  if (!TRACES_ORIGINE[String(a.id)] || a.cur_enhanced_id === undefined || a.cur_enhanced_id === null) return {};
  const arbreNova = (a.skills || []).some((s) => String(s.point_id).startsWith(`1${a.id}`));
  return { renforce: Number(a.cur_enhanced_id) > 0 || arbreNova };
}

/**
 * Eidolon d'affinité « Ex » donné par HoYoLAB : { exEidolon, exJeu }. Rien si la réponse n'en cite pas : le choix fait
 * à la main sur la fiche est alors gardé. Valable pour tout perso, présent ou futur : nom et texte viennent du jeu.
 */
export function lireEx(a) {
  const l = Array.isArray(a.ex_ranks) ? a.ex_ranks.filter(Boolean) : [];
  if (!l.length) return {};
  const ouvert = (e) => e.is_unlocked === true || e.is_unlocked === "true" || e.is_unlocked === 1;
  const net = (t) => String(t || "").replace(/<[^>]+>/g, "").replace(/\\n/g, "\n");
  const e = l.find(ouvert) || l[0];
  return { exEidolon: l.some(ouvert), exJeu: { id: Number(e.id) || null, nom: net(e.name), texte: net(e.desc) } };
}

/** Fusionne les persos HoYoLAB dans le compte (mêmes règles que l'import de vitrine). */
export function importerDansCompte(compte, persos) {
  const maintenant = new Date().toISOString();
  const date = maintenant.slice(0, 10);
  // Ex lu en jeu : daté, il passe devant un choix fait plus tôt à la main, sur cet appareil ou un autre.
  const liste = persos.map((p) => (p.exEidolon === undefined ? p : { ...p, exMaj: maintenant })).map((p) => fusionImport(retrouver(compte.personnages, p), p, date));
  compte.enregistrerPersos(liste, `import HoYoLAB (${liste.length} persos)`);
  return liste.length;
}

/* ------------------------- Voies du Pionnier et deux March 7th ------------------------- */

const DES_GROUPES = new Set(GROUPES.flat());

/**
 * HoYoLAB ne rend que la Voie active dans « avatar/info », mais les équipes des records (challenge, challenge_story, challenge_boss,
 * challenge_peak) citent chaque personnage avec la Voie jouée ce jour-là : id, level, rank = eidolons (genshin.py, FloorCharacter).
 * Rend { idDuJeu: { eidolon, niveau } } pour les seuls personnages à plusieurs Voies ; `lus` cumule plusieurs réponses. Un eidolon ne se perd
 * jamais : le plus haut est gardé.
 */
export function voiesDesRecords(reponse, lus = {}) {
  if (Array.isArray(reponse)) for (const x of reponse) voiesDesRecords(x, lus);
  else if (reponse && typeof reponse === "object") {
    const id = idGroupe(reponse.id), rang = Number(reponse.rank);
    if (DES_GROUPES.has(id) && reponse.level != null && reponse.rank != null && Number.isInteger(rang) && rang >= 0 && rang <= 6) {
      const v = lus[id] || { eidolon: 0, niveau: 0 };
      lus[id] = { eidolon: Math.max(v.eidolon, rang), niveau: Math.max(v.niveau, Number(reponse.level) || 0) };
    }
    for (const v of Object.values(reponse)) if (v && typeof v === "object") voiesDesRecords(v, lus);
  }
  return lus;
}

/** Fiches encore « non lues » dont un record donne l'eidolon : complétées (le reste attend la lecture de la Voie). Rend celles qui changent. */
export function completerVoies(personnages, lus) {
  const out = [];
  for (const p of Object.values(personnages)) {
    const v = p.nonLu && p.gameId ? lus[idGroupe(p.gameId)] : null;
    if (!v || (p.eidolon != null && p.eidolon >= v.eidolon)) continue;
    out.push({ ...p, eidolon: v.eidolon, niveau: Math.max(Number(p.niveau) || 0, v.niveau) || 80 });
  }
  return out;
}

const net = (p) => JSON.stringify(["niveau", "eidolon", "cone", "sets", "stats", "reliques", "traces", "niveauxComp", "nonLu"].map((k) => p[k] ?? null));
/**
 * Fiches lues en arrière-plan qu'on peut enregistrer : ni supprimées, ni ajoutées, ni rééquipées depuis le début de la lecture (`avant`).
 * L'eidolon et le niveau d'une fiche jamais lue ne comptent pas : les records les remplissent pendant ce temps (completerVoies), et le plus haut eidolon est gardé.
 */
export const voiesIntactes = (avant, personnages, fiches) => fiches.filter((f) => {
  const a = retrouver(avant, f), b = retrouver(personnages, f);
  return a && b ? net(a.nonLu && b.nonLu ? { ...a, eidolon: b.eidolon, niveau: b.niveau } : a) === net(b) : !a && !b;
});

/** Fiches de la réponse « avatar/info » qui sont une Voie du Pionnier ou une March 7th, et qui diffèrent du compte (date d'import mise à part). */
export function voiesNouvelles(personnages, persos, date) {
  return persos.filter((p) => DES_GROUPES.has(idGroupe(p.gameId))).map((p) => [retrouver(personnages, p), p])
    .map(([avant, p]) => [avant, fusionImport(avant, p, date)]).filter(([avant, f]) => !avant || net(avant) !== net(f)).map((x) => x[1]);
}

/* ------------------------- Voies inactives : calculateur d'amélioration de HoYoLAB ------------------------- */

/** Les sept personnages à Voies : le calculateur les donne tous, actifs ou non. */
export const VOIES = [...DES_GROUPES].map(String);
const POSITION = { HEAD: 1, HAND: 2, BODY: 3, FOOT: 4, SIDEBALL: 5, ROPE: 6 };
const ELEMENT_CALC = { 1: "physical", 2: "fire", 4: "ice", 8: "lightning", 16: "wind", 32: "quantum", 64: "imaginary" };

/**
 * La session HoYoLAB du navigateur est-elle bien celle du compte lié ? Mêmes personnages possédés des deux côtés, Voies mises à part.
 * Sans ce contrôle, un second compte HoYoLAB ouvert dans le navigateur remplirait les Voies avec l'équipement d'un autre.
 * shortcut: 5 % d'écart toléré (perso tout juste obtenu) ; comparer les UID le jour où le calculateur donne le sien.
 */
export function memeCompte(avatars, persos) {
  const cles = (ids) => new Set(ids.map(idGroupe).filter((i) => !DES_GROUPES.has(i)));
  const a = cles(avatars.filter((x) => x.is_own).map((x) => x.item_id)), b = cles(persos.map((p) => p.gameId)), tous = new Set([...a, ...b]);
  return [...tous].filter((i) => !a.has(i) || !b.has(i)).length <= 0.05 * tous.size;
}

/**
 * Réponses du calculateur pour une Voie → même forme que « avatar/info ».
 *   detail  (calc/avatar/detail) : cône porté (sans superposition), niveaux d'aptitude sans bonus d'eidolon, traces (`progress` « Learned ») ;
 *   analyse (eruditewuu/recommend/relic) : `rank` = eidolons, `cur_relic` = pièce portée, panneau hors combat AVEC les pièces conseillées
 *   (`current`) et l'écart avec le panneau porté (`delta`) : porté = current - delta (vérifié le 2026-12-28 sur 1224 et 8001).
 *   `is_preview` = 4e sous-stat annoncée d'une pièce sous +3 : affichée, pas encore active, donc ignorée (le panneau ne la compte pas).
 */
function enAvatar({ detail, analyse }, infos) {
  const id = String(detail.avatar.item_id);
  const a = (analyse.avatar_list || []).find((x) => String(x.item_id) === id);
  if (!a || !a.relic_recommend || !a.avatar_property_summary) throw new Error("réponse HoYoLAB incomplète");
  const prop = (s) => { infos[s.type] = { name: s.name }; return { property_type: s.type, value: s.current, times: s.times }; };
  const pieces = a.relic_recommend.relic_list.map((x) => x.cur_relic).filter((r) => r && Number(r.item_id));
  const niveau = (s) => ({ point_id: s.point_id, level: s.cur_level, is_activated: Number(s.cur_level) > 0, is_rank_work: false });
  const e = detail.equipment;
  return {
    id: Number(id), name: a.item_name, rarity: Number(a.rarity), rank: a.rank, level: a.level, element: ELEMENT_CALC[a.damage_type],
    equip: e && Number(e.item_id) ? { id: e.item_id, name: e.item_name, level: e.cur_level } : null,
    relics: pieces.map((r) => ({ id: r.item_id, pos: POSITION[r.body_type], name: r.item_name, level: r.level, rarity: Number(r.rarity), main_property: prop(r.main_property), properties: r.sub_property_list.filter((s) => !s.is_preview).map(prop) })),
    properties: a.avatar_property_summary.street_property_list.map((s) => ({ ...prop(s), final: `${Math.round((nombre(s.current) - nombre(s.delta)) * 10) / 10}${enPct(s.current) ? "%" : ""}` })),
    skills: [...detail.skills, ...(detail.skills_servant || [])].map(niveau)
      .concat([...detail.skills_other, ...(detail.skills_special || [])].map((s) => ({ point_id: s.point_id, level: s.progress === "Learned" ? 1 : 0, is_activated: s.progress === "Learned" }))),
  };
}

/**
 * Part d'une stat du panneau que base, pièces, traces et ensembles n'expliquent pas (celle du cône), en points.
 * Vérifié le 2026-12-28 sur sept Voies réelles : reste à moins de 0,4 près. `k` en « _pct » : la stat de base doit être connue.
 */
function reste(p, sets, k, base = p.base) {
  const pc = k.endsWith("_pct") ? k.slice(0, -4) : null;
  const de = (cle) => p.reliques.reduce((t, r) => t + [r.main, ...r.subs].reduce((u, s) => u + (s.k === cle ? s.v : 0), 0), 0);
  let v = (pc ? ((p.stats[pc] - de(pc)) / base[pc] - 1) * 100 : p.stats[k] - ({ cr: 5, cd: 50 }[k] || 0)) - de(k);
  for (const nd of (TRACES_JEU[idGroupe(p.gameId)] || {}).noeuds || []) if ((p.traces || {})["m" + nd.cle]) v -= nd.stats[k] || 0;
  for (const { nom, n } of p.sets) {
    const st = (Object.values(sets).find((x) => x.nom === nom) || {}).stats || [];
    if (n >= 2 && st[0]) v -= st[0][k] || 0;
    if (n >= 4 && st[1]) v -= st[1][k] || 0;
  }
  return v;
}

/** Cône à un palier (20, 30…) : élevé ou non ? Le calculateur ne le dit pas, les PV et l'ATQ du panneau si. Pose p.cone.elevation. */
function poserElevation(p, sets) {
  const { min, max } = elevationsPossibles(p.cone.niveau);
  if (min === max) return;
  const stats = (coneParIdJeu(p.cone.idJeu) || {}).stats || {};
  const ecart = (elevation) => {
    const b = basesProgression(p, progression({ ...p, cone: { ...p.cone, elevation } }));
    return b ? ["hp_pct", "atk_pct"].filter((k) => !(k in stats)).reduce((t, k) => t + Math.abs(reste(p, sets, k, b)), 0) : 0;
  };
  p.cone.elevation = ecart(min) < ecart(max) ? min : max;
}

/** Superposition d'après le panneau ; null si le cône n'y affiche rien, ou si le reste ne tombe sur aucune superposition. */
function superposition(p, sets) {
  const [k, v] = Object.entries((coneParIdJeu(p.cone.idJeu) || {}).stats || {}).find(([, x]) => Array.isArray(x) && x.length === 5) || [];
  if (!k) return null;
  const r = reste(p, sets, k), i = v.findIndex((x) => Math.abs(x - r) < 0.25 * (v[1] - v[0]));
  return i < 0 ? null : i + 1;
}

/** Noms des fiches à Voies que l'import n'a pas lues. Par identifiant : HoYoLAB donne la Voie active sans la nommer. */
export function voiesNonLues(fiches, persos, lues) {
  const vues = new Set([...persos.map((p) => idGroupe(p.gameId)), ...lues.map(Number)]);
  return fiches.filter((p) => VOIES.includes(String(idGroupe(p.gameId))) && !vues.has(idGroupe(p.gameId))).map((p) => p.nom);
}

/** Réponses du calculateur → fiches prêtes à enregistrer, et cônes dont la superposition reste à vérifier (jamais lue ni déduite). */
export function fichesDesVoies(personnages, lues, sets, date) {
  const infos = {}, douteux = [];
  const { persos, inconnus } = convertirHoyolab({ avatar_list: lues.map((l) => enAvatar(l, infos)), property_info: infos }, sets);
  const fiches = persos.map((p) => {
    const avant = retrouver(personnages, p);
    if (p.cone) poserElevation(p, sets);
    const vit = baseDe({ ...p, base: {} }, "spd");
    p.base = { ...(basesProgression(p, progression(p)) || {}), ...(vit.estimee ? {} : { spd: vit.v }) };
    if (p.cone) {
      const vu = avant && avant.cone && String(avant.cone.idJeu) === String(p.cone.idJeu) && !avant.cone.sInconnue ? avant.cone.s : null;
      const s = superposition(p, sets) || vu;
      p.cone.s = s || 1;
      if (!s) { p.cone.sInconnue = true; douteux.push(p.cone.nom); }
    }
    if (avant && avant.eidolon > p.eidolon) p.eidolon = avant.eidolon; // un eidolon ne se perd jamais
    return fusionImport(avant, p, date);
  });
  return { fiches, douteux, inconnus };
}
