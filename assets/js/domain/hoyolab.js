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
    Object.assign(p, lireEx(a));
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
