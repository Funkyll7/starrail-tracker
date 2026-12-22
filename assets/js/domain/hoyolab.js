/**
 * hoyolab.js — convertir la réponse HoYoLAB « avatar/info?need_wiki=true » (tous les persos du compte)
 * en fiches du compte, avec le même format que l'import de vitrine (mihomo.js).
 *
 * Réponse (d'après genshin.py, modèles StarRailDetailCharacter, langue fr-fr) :
 *   avatar_list[] : id, name, element, rarity, rank (eidolons), level, base_type,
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
      skills: (a.skills || []).map((s) => ({ id: s.point_id, level: s.level })),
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
    if (!p.voie) delete p.voie; // HoYoLAB ne donne que base_type : la voie déjà connue de la fiche est gardée
    return p;
  });
  return { persos, inconnus: [...inconnus] };
}

/** Fusionne les persos HoYoLAB dans le compte (mêmes règles que l'import de vitrine). */
export function importerDansCompte(compte, persos) {
  const date = new Date().toISOString().slice(0, 10);
  const liste = persos.map((p) => fusionImport(retrouver(compte.personnages, p), p, date));
  compte.enregistrerPersos(liste, `import HoYoLAB (${liste.length} persos)`);
  return liste.length;
}
