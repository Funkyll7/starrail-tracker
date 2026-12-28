/**
 * mihomo.js — importer la vitrine d'un compte par son UID.
 *
 * Source : l'API Mihomo (https://api.mihomo.me/sr_info_parsed/{uid}?lang=fr),
 * qui lit le profil public du jeu. Elle ne voit QUE les personnages exposés
 * dans la vitrine du profil (et les persos de soutien) : pour importer un
 * autre perso, on le place en vitrine en jeu, on attend quelques minutes, on
 * réimporte. Les imports se cumulent, rien n'est effacé.
 *
 * Trois chemins, du plus simple au plus robuste :
 *   1. appel direct depuis le navigateur ;
 *   2. si le navigateur bloque l'appel (CORS, extension, réseau) : ouvrir
 *      l'adresse dans un onglet, copier la page, la coller dans le site ;
 *   3. le workflow GitHub « Import UID » télécharge le JSON côté GitHub et le
 *      commite dans data/import/ ; le site le relit ensuite.
 *
 * Format (modèle pydantic de référence : github.com/KT-Yeh/mihomo) :
 *   characters[] : id, name, rarity, rank (eidolon), level, path{id,name},
 *     element{id,name}, light_cone{name, rank, level}, relics[{type (1..6),
 *     set_name, name, level, main_affix{field, value, percent}, sub_affix[{…,
 *     count, step}]}], relic_sets[{name, num}], attributes[], additions[].
 *   Les pourcentages sont des fractions (0,0324 pour 3,24 %).
 */

import { idGroupe } from "./groupes.js";
import { CONFIG } from "../config.js";
import { cle, kitPour, NOM_KIT } from "./sim/profils.js";
import { TRACES_JEU } from "./sim/traces-jeu.js";
import { competencesNiveaux, NIVEAU_MAX_COMP } from "./sim/eidolons.js";

const ELEMENTS = {
  quantum: "quantum",
  imaginary: "imag",
  ice: "ice",
  wind: "wind",
  fire: "fire",
  physical: "phys",
  thunder: "lightning",
  lightning: "lightning",
};

const CHAMP_DGT = {
  quantum: "quantum_dmg",
  imag: "imaginary_dmg",
  ice: "ice_dmg",
  wind: "wind_dmg",
  fire: "fire_dmg",
  phys: "physical_dmg",
  // Mihomo nomme la foudre « thunder_dmg » (vu sur la vitrine du 2026-12-02) : on lit les deux.
  lightning: ["lightning_dmg", "thunder_dmg"],
};

/** Champ Mihomo → clé de stat du site (sous-stats et stats principales). */
function cleAffixe(a) {
  const f = String(a.field || "").toLowerCase();
  const t = String(a.type || "");
  if (f === "hp" || /^HP/.test(t)) return a.percent || /Ratio/.test(t) ? "hp_pct" : "hp";
  if (f === "atk" || /^Attack/.test(t)) return a.percent || /Ratio/.test(t) ? "atk_pct" : "atk";
  if (f === "def" || /^Defence/.test(t)) return a.percent || /Ratio/.test(t) ? "def_pct" : "def";
  if (f === "spd" || /^Speed/.test(t)) return "spd";
  if (f === "crit_rate" || /CriticalChance/.test(t)) return "cr";
  if (f === "crit_dmg" || /CriticalDamage/.test(t)) return "cd";
  if (f === "break_dmg" || /BreakDamage/.test(t)) return "brk";
  if (f === "effect_hit" || /StatusProbability/.test(t)) return "ehr";
  if (f === "effect_res" || /StatusResistance/.test(t)) return "res";
  if (f === "sp_rate" || /SPRatio/.test(t)) return "err";
  if (f === "heal_rate" || /HealRatio/.test(t)) return "heal";
  if (/elation/.test(f) || /Elation/.test(t)) return "elation";
  if (f.endsWith("_dmg")) return `dmg_${f.replace("_dmg", "")}`;
  return f || t;
}

const enPct = (a) => (a.percent ? Number(a.value) * 100 : Number(a.value));

const SLOTS = { 1: "Tête", 2: "Mains", 3: "Torse", 4: "Pieds", 5: "Sphère", 6: "Corde" };
export const NOM_SLOT = SLOTS;

export const NOM_STAT = {
  hp: "PV", hp_pct: "PV %", atk: "ATQ", atk_pct: "ATQ %", def: "DÉF", def_pct: "DÉF %",
  spd: "VIT", cr: "Taux CRIT", cd: "DGT CRIT", brk: "Effet de Rupture", ehr: "Chances d'app.",
  res: "RÉS effets", err: "Régén. énergie", heal: "Soins", elation: "Allégresse",
  dmg_quantum: "DGT Quantique", dmg_imaginary: "DGT Imaginaire", dmg_ice: "DGT Glace", dmg_wind: "DGT Vent",
  dmg_fire: "DGT Feu", dmg_physical: "DGT Physique", dmg_lightning: "DGT Foudre",
};

export const STAT_EN_PCT = (k) => !["hp", "atk", "def", "spd"].includes(k);

function somme(liste, champ) {
  let v = 0;
  for (const a of liste || []) if (a.field === champ) v += Number(a.value) || 0;
  return v;
}

function sansArticle(nom) {
  return String(nom || "").replace(/^(La |Le |L'|L’)/, "").trim();
}

const NOM_PAR_KIT = new Set(["rmc", "march7p", "march", "mcdestru", "mcpreserv", "mcharmo", "mcelation"]);

/** Un personnage Mihomo → entrée de compte.personnages (sans `maj`). */
export function convertirPerso(c) {
  const gameId = Number(c.id);
  const elemBrut = String(c.element?.id || c.element?.name || "").toLowerCase();
  const element = ELEMENTS[elemBrut] || null;
  const kit = kitPour({ nom: c.name, gameId });
  const attr = c.attributes || [];
  const add = c.additions || [];
  const tot = (f) => somme(attr, f) + somme(add, f);
  const champDgt = CHAMP_DGT[element];
  const stats = {
    hp: tot("hp"),
    atk: tot("atk"),
    def: tot("def"),
    spd: tot("spd"),
    cr: tot("crit_rate") * 100,
    cd: tot("crit_dmg") * 100,
    dmg: ([].concat(champDgt || []).reduce((t, f) => t + tot(f), 0) + tot("all_dmg")) * 100,
    brk: tot("break_dmg") * 100,
    err: tot("sp_rate") * 100,
    ehr: tot("effect_hit") * 100,
    res: tot("effect_res") * 100,
    // Allégresse (Voie de l'Allégresse) : le champ exact n'est pas documenté, on prend toute
    // ligne dont le champ ou le type parle d'« elation ».
    elation: [...attr, ...add].filter((a) => /elation/i.test(String(a.field || "")) || /Elation/.test(String(a.type || ""))).reduce((t, a) => t + (Number(a.value) || 0), 0) * 100,
  };
  for (const k of Object.keys(stats)) stats[k] = Math.round(stats[k] * 10) / 10;

  // Les bonus 2p et 4p d'un même set arrivent en deux lignes : on garde le max.
  const sets = new Map();
  for (const s of c.relic_sets || []) sets.set(s.name, Math.max(sets.get(s.name) || 0, Number(s.num) || 0));

  const reliques = (c.relics || []).map((r) => ({
    slot: Number(r.type),
    nom: r.name,
    set: r.set_name,
    niveau: r.level,
    rarete: r.rarity,
    main: { k: cleAffixe(r.main_affix || {}), v: arrondi(enPct(r.main_affix || {})) },
    subs: (r.sub_affix || []).map((s) => ({ k: cleAffixe(s), v: arrondi(enPct(s)), n: Number(s.count) || 1 })),
  }));

  const traces = tracesImportees(gameId, c.skill_trees);
  const niveauxComp = niveauxImportes(gameId, c.skills, Number(c.rank) || 0);
  // Même nom en jeu pour plusieurs persos (March 7th ×2, Pionnier = pseudo du joueur) : nom du kit, qui précise la Voie.
  const nomAffiche = NOM_PAR_KIT.has(kit) ? NOM_KIT[kit] : c.name;
  return {
    id: kit || cle(nomAffiche),
    gameId,
    nom: nomAffiche,
    kit,
    element,
    voie: sansArticle(c.path?.name),
    rarete: Number(c.rarity) || null,
    niveau: Number(c.level) || null,
    elevation: Number.isFinite(Number(c.promotion)) ? Number(c.promotion) : undefined,
    eidolon: Number.isFinite(Number(c.rank)) ? Number(c.rank) : null,
    cone: c.light_cone ? { nom: c.light_cone.name, idJeu: c.light_cone.id ? String(c.light_cone.id) : undefined, s: Number(c.light_cone.rank) || 1, niveau: Number(c.light_cone.level) || null, elevation: Number.isFinite(Number(c.light_cone.promotion)) ? Number(c.light_cone.promotion) : undefined } : null,
    sets: [...sets].map(([nom, n]) => ({ nom, n })),
    stats,
    base: {
      hp: arrondi(somme(attr, "hp")),
      atk: arrondi(somme(attr, "atk")),
      def: arrondi(somme(attr, "def")),
      spd: arrondi(somme(attr, "spd")),
    },
    reliques,
    // Traces réellement débloquées en jeu : le panneau importé les inclut déjà (tracesPanneau).
    ...(traces ? { traces, tracesPanneau: { ...traces } } : {}),
    ...(niveauxComp ? { niveauxComp } : {}),
    // Niveau, élévation et cône auxquels correspond le panneau importé (la fiche peut ensuite les changer).
    panneau: null,
    source: "uid",
  };
}

/**
 * État des traces d'après l'arbre importé (`skill_trees` : id du nœud + niveau) : majeures 1-4 et
 * mineures « m201 »…« m210 ». On compare les 3 derniers chiffres des ID, ce qui couvre aussi les
 * versions renforcées (arbre 11005xxx au lieu de 1005xxx). null si l'import ne donne pas l'arbre.
 */
export function tracesImportees(gameId, arbre) {
  const tj = TRACES_JEU[String(gameId)];
  if (!tj || !Array.isArray(arbre) || !arbre.length) return null;
  const pref = String(gameId);
  const debloques = new Set(arbre
    .filter((t) => Number(t.level) > 0 && (String(t.id).startsWith(pref) || String(t.id).startsWith("1" + pref)))
    .map((t) => String(t.id).slice(-3)));
  if (!debloques.size) return null;
  const cites = new Set(arbre.map((t) => String(t.id).slice(-3)));
  const traces = {};
  // …501 (PointSpecial1, trace d'histoire du Pionnier « Épilogue à écrire ») : HoYoLAB ne la cite pas ; absente ne veut donc pas dire verrouillée.
  for (const [n, t] of Object.entries(tj.majeures || {})) if (t.id) traces[n] = String(t.id).slice(-3) === "601" || (String(t.id).slice(-3) === "501" && !cites.has("501")) || debloques.has(String(t.id).slice(-3)); // …601 (PointAeonPower) : DefaultUnlock dans AvatarSkillTreeConfig, absente des API
  for (const nd of tj.noeuds || []) traces["m" + nd.cle] = debloques.has(nd.cle);
  return traces;
}

/**
 * Niveaux de compétence importés (`skills` : id, level). Le niveau affiché inclut le bonus des
 * eidolons 3 / 5 : on le retire pour garder le niveau « de trace » (1 à 6 ou 1 à 10).
 */
export function niveauxImportes(gameId, skills, eid) {
  if (!Array.isArray(skills) || !skills.length) return null;
  const liste = competencesNiveaux(gameId);
  const out = {};
  for (const sk of skills) {
    const c = liste.find((x) => (sk.type ? x.type === sk.type : String(x.id) === String(sk.id)));
    if (!c || !Number.isFinite(Number(sk.level))) continue;
    const max = NIVEAU_MAX_COMP[c.type] || 10;
    let n = Number(sk.level);
    if (c.e && (typeof sk.eidolon === "boolean" ? sk.eidolon : eid >= c.e)) n -= c.n || 0; // niveau reçu avec le bonus d'eidolon (HoYoLAB : is_rank_work)
    out[c.type] = Math.max(1, Math.min(max, n));
  }
  return Object.keys(out).length ? out : null;
}

function arrondi(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

/** Réponse complète de l'API → { joueur, persos }. */
export function lireReponse(json) {
  if (!json || typeof json !== "object") throw new Error("Ce n'est pas du JSON Mihomo.");
  if (json.detail && !json.characters) throw new Error(`Mihomo a répondu : ${json.detail}`);
  if (!Array.isArray(json.characters)) throw new Error("Aucun personnage dans la réponse : la vitrine du profil est vide ou masquée.");
  const p = json.player || {};
  return {
    joueur: { uid: String(p.uid || ""), pseudo: p.nickname || "", niveau: p.level || null },
    persos: json.characters.map(convertirPerso),
  };
}

/** Appel direct. Rejette avec `bloque = true` si le navigateur n'a rien reçu. */
export async function importerUid(uid) {
  if (!/^\d{9,10}$/.test(String(uid))) throw new Error("UID invalide : 9 ou 10 chiffres.");
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), 20000);
  let r;
  try {
    r = await fetch(CONFIG.mihomo(uid), { signal: ctrl.signal, cache: "no-store" });
  } catch {
    const err = new Error("Le navigateur n'a pas pu joindre l'API (blocage CORS, bloqueur ou réseau).");
    err.bloque = true;
    throw err;
  } finally {
    clearTimeout(minuteur);
  }
  if (!r.ok) {
    const err = new Error(r.status === 404 ? "UID introuvable." : `L'API a répondu ${r.status}.`);
    err.bloque = r.status >= 500;
    throw err;
  }
  return lireReponse(await r.json());
}

/**
 * Fusionne un perso importé avec l'existant : les données de jeu sont
 * remplacées, ce que l'utilisateur a écrit (notes, kit forcé) est gardé.
 */
/** Instantané de progression (niveau, élévation, cône) d'un perso importé. */
function figerPanneau(p) {
  const niv = Number(p.niveau) || 80;
  const elev = (n, e) => (Number.isFinite(e) ? e : [20, 30, 40, 50, 60, 70].filter((x) => n >= x).length);
  const c = p.cone;
  return {
    niveau: niv,
    elevation: elev(niv, p.elevation),
    cone: c ? { id: c.id || null, nom: c.nom || "", s: c.s || 1, niveau: Number(c.niveau) || 80, elevation: elev(Number(c.niveau) || 80, c.elevation) } : null,
  };
}

export function fusionImport(existant, importe, date) {
  importe = { ...importe, panneau: figerPanneau(importe) };
  if (!existant) return { ...importe, notes: "", importeLe: date };
  return {
    ...existant,
    ...importe,
    id: existant.id,
    kit: existant.kitForce ? existant.kit : importe.kit || existant.kit,
    kitForce: existant.kitForce || false,
    notes: existant.notes || "",
    importeLe: date,
    nonLu: false,
  };
}

/** Kit d'une fiche : enregistré, sinon retrouvé par l'identifiant de jeu, le nom ou l'id (anciennes fiches sans kit). */
const kitDe = (p) => p.kit || kitPour({ nom: p.nom, gameId: p.gameId }) || kitPour({ nom: p.id }) || null;

/**
 * Doublons laissés par les imports d'avant 1.98.5 : deux fiches du même kit sans identifiant de jeu contradictoire
 * (ex. « Silver Wolf LV.999 » et « Louve d'argent Niv. 999 »). Garde la plus récemment importée, y reporte les notes
 * et le kit forcé de l'autre. Rend { garder: [...fiches mises à jour], retirer: [ids] }.
 */
export function doublons(personnages) {
  const parKit = new Map();
  for (const p of Object.values(personnages)) { const k = kitDe(p); if (k) parKit.set(k, [...(parKit.get(k) || []), p]); }
  const garder = [];
  const retirer = [];
  for (const liste of parKit.values()) {
    if (liste.length < 2) continue;
    const ids = new Set(liste.filter((p) => p.gameId).map((p) => Number(p.gameId)));
    if (ids.size > 1) continue; // persos différents du même kit (Pionnier / Pionnière) : on ne touche à rien
    const tri = liste.slice().sort((a, b) => String(b.importeLe || "").localeCompare(String(a.importeLe || "")) || (b.gameId ? 1 : 0) - (a.gameId ? 1 : 0));
    const [bon, ...autres] = tri;
    const notes = [bon.notes, ...autres.map((p) => p.notes)].filter(Boolean).join("\n");
    garder.push({ ...bon, notes, kitForce: bon.kitForce || autres.some((p) => p.kitForce) });
    retirer.push(...autres.map((p) => p.id));
  }
  return { garder, retirer };
}

/** Retrouve un perso du compte pour un perso importé (id du jeu, puis id, puis nom). */
export function retrouver(personnages, importe) {
  const liste = Object.values(personnages);
  // Deux persos à l'identifiant de jeu différent ne sont jamais le même, même s'ils portent le même nom
  // (March 7th Préservation 1001 et Chasse 1224 s'appellent toutes deux « March 7th » : la 2e écrasait la 1re).
  const autreId = (p) => p.gameId && importe.gameId && idGroupe(p.gameId) !== idGroupe(importe.gameId); // Pionnière et Pionnier d'une même Voie : une seule fiche
  const parId = personnages[importe.id];
  return (
    liste.find((p) => p.gameId && importe.gameId && idGroupe(p.gameId) === idGroupe(importe.gameId)) ||
    (parId && !autreId(parId) ? parId : null) ||
    // Même modèle de simulation (kit) : « Silver Wolf LV.999 » (ancienne fiche) = « Louve d'argent Niv. 999 » (HoYoLAB).
    (importe.kit ? liste.find((p) => !autreId(p) && kitDe(p) === importe.kit) : null) ||
    liste.find((p) => !autreId(p) && cle(p.nom) === cle(importe.nom)) ||
    null
  );
}
