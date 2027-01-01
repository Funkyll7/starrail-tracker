/**
 * profils.js — du personnage tel qu'il est enregistré dans le compte aux
 * stats qu'attend le simulateur, et les ÉQUIPEMENTS HYPOTHÉTIQUES.
 *
 * Le compte stocke ce que le jeu AFFICHE (pourcentages en %, 51,5 pour 51,5 %),
 * le simulateur travaille en fractions (0,515).
 *
 * PRINCIPE DU CALAGE. Le boss est calé sur tes runs réelles, avec ton
 * équipement réel. Un changement d'équipement (cône, sets) est donc simulé
 * comme une DIFFÉRENCE par rapport à ce que tu portes :
 *   - les stats du panneau sont recalculées (base du cône, % des sets…) ;
 *   - les effets non affichés sont ajoutés pour le nouvel équipement ET
 *     retirés pour l'ancien (effets « delta »).
 * Avec l'équipement actuel, les deltas s'annulent : on retombe exactement sur
 * le modèle calé. Quelques effets faisaient déjà partie du modèle calé et sont
 * traités directement : Poétesse 4p, Sacerdos 4p de Sunday, cône signature de
 * Castorice, cône « Ça n'arrête pas de danser ! » de Tribbie.
 */

import { appliquerStats } from "./regles-joueur.js";
import { DEFAUTS, KITS_SIMULES } from "./battle.js";
import { lireConfig, effetsConfig, statsConfig, VIT_BASE } from "./sets.js";
import { trouverCone, coneParId, coneParIdJeu, aS } from "./catalogue-cones.js";
import { CROISSANCE_PERSOS, CROISSANCE_CONES } from "./croissance-jeu.js";
import { KITS_AUTO } from "./kits-auto.js";
import { TRACES_JEU, tracesDe } from "./traces-jeu.js";
import { ID_KIT } from "./eidolons.js";

/** Normalise un nom : minuscules, sans accents ni ponctuation. */
export function cle(nom) {
  return String(nom || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Nom du perso (FR ou EN, normalisé) → kit du simulateur.
 * Correspondance EXACTE : « Robin » n'est pas « Robin • Summeretto ».
 */
const KIT_PAR_NOM = {
  castorice: "castorice", tribbie: "tribbie", luocha: "luocha", sunday: "sunday", dimanche: "sunday", ruanmei: "ruanmei",
  gallagher: "gallagher", aventurine: "aventurine", robin: "robin", feixiao: "feixiao", moze: "moze",
  acheron: "acheron", jiaoqiu: "jiaoqiu", pela: "pela", cygnenoir: "blackswan", blackswan: "blackswan",
  lagrandeherta: "theherta", theherta: "theherta", himeko: "himeko",
  pionniersouvenir: "rmc", pionnieresouvenir: "rmc",
  bronya: "bronya", luciole: "luciole", firefly: "luciole", sam: "luciole", kafka: "kafka", seele: "seele", clara: "clara", archer: "archer", hysilens: "hysilens", danhengpermansorterrae: "danhengpt", phainon: "phainon", phaenon: "phainon", khaslana: "phainon", fuxuan: "fuxuan", hanya: "hanya", bailu: "bailu", gepard: "gepard", luka: "luka", rintohsaka: "rin", rin: "rin", gilgamesh: "gilgamesh", ellen: "ellen", ellenjoe: "ellen", astrayao: "astrayao", himekonova: "himekonova", robinestivaria: "robinest", robinsummeretto: "robinest", march7th: "march7p", march7thpreservation: "march7p", pionnierdestruction: "mcdestru", pionnieredestruction: "mcdestru", pionnierpreservation: "mcpreserv", pionnierepreservation: "mcpreserv", pionnierharmonie: "mcharmo", pionnereharmonie: "mcharmo", pionnierealharmonie: "mcharmo", pionnierepharmonie: "mcharmo", pionniereharmonie: "mcharmo", blademortenax: "bladem", mortenaxblade: "bladem", cipher: "cipher", hyacine: "hyacine", cerydra: "cerydra", nocterna: "nocterna", evernight: "nocterna", cyrene: "cyrene", ashveil: "ashveil", louvedargent: "silverwolf", silverwolf: "silverwolf", lefossoyeur: "boothill", boothill: "boothill", rappa: "rappa", ledahlia: "dahlia", thedahlia: "dahlia", dahlia: "dahlia", mydei: "mydei", anaxa: "anaxa", peregrine: "fugue", fugue: "fugue", argenti: "argenti", drratio: "ratio", ratio: "ratio", sparkle: "sparkle", hanabi: "sparkle", micha: "micha", misha: "micha", jade: "jade", blade: "blade", yukong: "yukong", jingliu: "jingliu", huohuo: "huohuo", fuofuo: "huohuo", yunli: "yunli", lingsha: "lingsha", herta: "herta", saber: "saber", topazetcompti: "topaz", topaz: "topaz", topaznumby: "topaz", jingyuan: "jingyuan", hook: "hook", natasha: "natasha", guinaifen: "guinaifen", sampo: "sampo", serval: "serval", asta: "asta", tingyun: "tingyun", lynx: "lynx", aglaea: "aglaea", aglae: "aglaea", danhengimbibitorlunae: "dhil", dhil: "dhil", yanqing: "yanqing", welt: "welt", march7thimaginaire: "march", march7thchasse: "march", qingque: "qingque", sushang: "sushang", arlan: "arlan", danheng: "danheng", xueyi: "xueyi",
  sparxie: "sparxie", yaoguang: "yaoguang", perle: "perle", pearl: "perle", evanescia: "evanescia", louvedargentniv999: "sw999", silverwolflv999: "sw999", aionaha: "aion", aeonaha: "aion", aha: "aion", aventurinecroisette: "avw", aventurinewaveflair: "avw", pionnierallegresse: "mcelation", pionnierealegresse: "mcelation", pionniereallegresse: "mcelation",
};

/** Identifiants du jeu (Mihomo `id`) → kit, en secours du nom. */
const KIT_PAR_ID = {
  1407: "castorice", 1403: "tribbie", 1203: "luocha", 1313: "sunday", 1303: "ruanmei", 1301: "gallagher",
  1304: "aventurine", 1309: "robin", 1220: "feixiao", 1223: "moze", 1308: "acheron", 1218: "jiaoqiu",
  1106: "pela", 1307: "blackswan", 1401: "theherta", 1003: "himeko",
  // Pionnier·ère de la Voie du Souvenir (les deux corps).
  8007: "rmc", 8008: "rmc",
  1601: "luminescence", 1602: "apatris", 8011: "mcfinalite", 8012: "mcfinalite", // beta
  1101: "bronya", 1310: "luciole", 1005: "kafka", 1102: "seele", 1107: "clara", 1015: "archer", 1410: "hysilens", 1414: "danhengpt", 1408: "phainon", 1208: "fuxuan", 1215: "hanya", 1211: "bailu", 1104: "gepard", 1111: "luka", 1508: "rin", 1509: "gilgamesh", 1514: "ellen", 1515: "astrayao", 1510: "himekonova", 1512: "robinest", 1001: "march7p", 8001: "mcdestru", 8002: "mcdestru", 8003: "mcpreserv", 8004: "mcpreserv", 8005: "mcharmo", 8006: "mcharmo", 1507: "bladem", 1406: "cipher", 1409: "hyacine", 1412: "cerydra", 1413: "nocterna", 1415: "cyrene", 1504: "ashveil", 1006: "silverwolf", 1315: "boothill", 1317: "rappa", 1321: "dahlia", 1404: "mydei", 1405: "anaxa", 1225: "fugue", 1302: "argenti", 1305: "ratio", 1306: "sparkle", 1312: "micha", 1314: "jade", 1205: "blade", 1207: "yukong", 1212: "jingliu", 1217: "huohuo", 1221: "yunli", 1222: "lingsha", 8007: "rmc", 1013: "herta", 1014: "saber", 1112: "topaz", 1204: "jingyuan", 1109: "hook", 1105: "natasha", 1210: "guinaifen", 1108: "sampo", 1103: "serval", 1009: "asta", 1202: "tingyun", 1110: "lynx", 1402: "aglaea", 1213: "dhil", 1209: "yanqing", 1004: "welt", 1224: "march", 1201: "qingque", 1206: "sushang", 1008: "arlan", 1002: "danheng", 1214: "xueyi", 1501: "sparxie", 1502: "yaoguang", 1503: "perle", 1505: "evanescia", 1506: "sw999", 1511: "aion", 1513: "avw", 8009: "mcelation", 8010: "mcelation",
};

/** Noms du compte qui ne correspondent pas au nom du jeu. */
const ALIAS_JEU = {
  aha: "1511", phainon: "1408", aglaea: "1402", silverwolflv999: "1506", louvedargentniv999: "1506",
  march7thimaginaire: "1224", march7thimaginary: "1224", march7thchasse: "1224", pionnieresouvenir: "8008", pionniersouvenir: "8008",
};
const PAR_NOM_JEU = {};
for (const k of Object.values(KITS_AUTO)) PAR_NOM_JEU[cle(k.nom)] = PAR_NOM_JEU[cle(k.nom)] || k.id;

/** Kit générique (données du jeu) d'un perso du compte, s'il existe. */
export function kitAutoDe(perso) {
  const id = (perso.gameId && KITS_AUTO[perso.gameId] && String(perso.gameId)) || ALIAS_JEU[cle(perso.nom)] || PAR_NOM_JEU[cle(perso.nom)];
  return id ? KITS_AUTO[id] : null;
}

/** Les stats du panneau sont-elles relevées ? (sinon on ne simule pas : ce serait inventer) */
export function aDesStats(perso) {
  const s = perso.stats || {};
  return s.hp > 0 && s.atk > 0 && s.spd > 0;
}

/**
 * Qualité du modèle d'un perso : « fidele » (kit codé et relu sur les données
 * du jeu), « auto » (kit générique lu dans les textes officiels), ou null.
 */
export function niveauSim(perso) {
  if (kitSimule(perso.kit || kitPour(perso))) return "fidele";
  const auto = kitAutoDe(perso);
  if (auto) return "auto";
  return null;
}

/** Pourquoi un perso n'est pas simulé (texte court pour l'interface), ou null. */
export function raisonNonSimule(perso) {
  const auto = kitAutoDe(perso);
  if (!auto && !kitSimule(perso.kit || kitPour(perso))) return "perso inconnu des données du jeu";
  return null;
}

export function kitPour({ nom, gameId }) {
  return KIT_PAR_ID[gameId] || KIT_PAR_NOM[cle(nom)] || null;
}

export const NOM_KIT = {
  bronya: "Bronya", luciole: "Luciole", kafka: "Kafka", seele: "Seele", clara: "Clara", archer: "Archer", hysilens: "Hysilens", danhengpt: "Dan Heng • Permansor Terrae", phainon: "Phaénon", fuxuan: "Fu Xuan", hanya: "Hanya", bailu: "Bailu", gepard: "Gepard", luka: "Luka", rin: "Rin Tohsaka", gilgamesh: "Gilgamesh", ellen: "Ellen", astrayao: "Astra Yao", himekonova: "Himeko • Nova", robinest: "Robin • Estivaria", march7p: "March 7th (Préservation)", mcdestru: "Pionnier (Destruction)", mcpreserv: "Pionnier (Préservation)", mcharmo: "Pionnier (Harmonie)", bladem: "Blade Mortenax", cipher: "Cipher", hyacine: "Hyacine", cerydra: "Cérydra", nocterna: "Nocterna", cyrene: "Cyrène", ashveil: "Ashveil", silverwolf: "Louve d\'argent", boothill: "Le Fossoyeur", rappa: "Rappa", dahlia: "Le Dahlia", mydei: "Mydei", anaxa: "Anaxa", fugue: "Pérégrine", argenti: "Argenti", ratio: "Dr Ratio", sparkle: "Sparkle", micha: "Micha", jade: "Jade", blade: "Blade", yukong: "Yukong", jingliu: "Jingliu", huohuo: "Huohuo", yunli: "Yunli", lingsha: "Lingsha", herta: "Herta", saber: "Saber", topaz: "Topaz et Compti", jingyuan: "Jing Yuan", hook: "Hook", natasha: "Natasha", guinaifen: "Guinaifen", sampo: "Sampo", serval: "Serval", asta: "Asta", tingyun: "Tingyun", lynx: "Lynx", aglaea: "Aglaé", dhil: "Dan Heng • Imbibitor Lunae", yanqing: "Yanqing", welt: "Welt", march: "March 7th (Chasse)", qingque: "Qingque", sushang: "Sushang", arlan: "Arlan", danheng: "Dan Heng", xueyi: "Xueyi",
  sparxie: "Sparxie", yaoguang: "Yao Guang", perle: "Perle", evanescia: "Evanescia", sw999: "Louve d'argent Niv. 999", aion: "Aiôn ★ Aha", avw: "Aventurine • Croisette", mcelation: "Pionnier·ère (Allégresse)",
  castorice: "Castorice", rmc: "Pionnier·ère Souvenir", tribbie: "Tribbie", luocha: "Luocha", sunday: "Sunday",
  ruanmei: "Ruan Mei", gallagher: "Gallagher", aventurine: "Aventurine", robin: "Robin", feixiao: "Feixiao",
  moze: "Moze", acheron: "Achéron", jiaoqiu: "Jiaoqiu", pela: "Pela", blackswan: "Cygne noir",
  theherta: "La Grande Herta", himeko: "Himeko",
  luminescence: "Luciole • Luminescence", apatris: "Apatris", mcfinalite: "Pionnier·ère (La Finalité)", // beta
};

/** Nom français officiel d'une fiche : un ancien nom ou un nom anglais enregistré est corrigé à l'affichage, un nom choisi par le joueur est gardé. */
export function nomOfficiel(p) {
  const connu = KIT_PAR_NOM[cle(p.nom)];
  return (connu && NOM_KIT[KIT_PAR_ID[p.gameId] || connu]) || p.nom;
}

/** Le perso répond-il à cette recherche ? Nom affiché, nom anglais ou ancien nom du site (« Dimanche »). */
export function repondA(perso, texte) {
  const q = cle(texte), k = perso.kit || kitPour(perso);
  return q !== "" && (cle(perso.nom).includes(q) || Object.keys(KIT_PAR_NOM).some((n) => KIT_PAR_NOM[n] === k && n.includes(q)));
}

export function kitSimule(kit) {
  return Boolean(kit && KITS_SIMULES[kit] && DEFAUTS[kit]);
}

/**
 * Bonus de CRIT conditionnel de la Poétesse du déclin funèbre (4p) :
 * +20 % si VIT < 110 avant le combat, +32 % si VIT < 95.
 * La VIT du panneau tient déjà compte du −8 % du set.
 */
export function bonusPoetesse(spd) {
  if (spd < 95) return 0.32;
  if (spd < 110) return 0.2;
  return 0;
}

/** Cône porté : { cat (entrée du catalogue ou null), s } ou null si aucun renseigné. */
export function coneDe(perso) {
  const c = perso.cone;
  if (!c || !(c.nom || c.id || c.idJeu)) return null;
  return { cat: (c.id && coneParId(c.id)) || (c.idJeu && coneParIdJeu(c.idJeu)) || trouverCone(c.nom), s: c.s || 1, nom: c.nom || "" };
}

/* ---------------------- base, flat et conversions ---------------------- */

/**
 * Base (perso + cône) d'une stat. Exacte après un import UID ; sinon estimée
 * à 45 % du panneau, et signalée comme telle.
 */
export function baseDe(perso, stat) {
  const b = perso.base || {};
  if (Number.isFinite(b[stat]) && b[stat] > 0) return { v: b[stat], estimee: false };
  if (stat === "spd") {
    const k = perso.kit || kitPour(perso);
    const auto = VIT_BASE[k] ? null : kitAutoDe(perso);
    const v = VIT_BASE[k] || (auto && auto.vitBase) || 100;
    return { v, estimee: !VIT_BASE[k] && !(auto && auto.vitBase) };
  }
  const panneau = (perso.stats || {})[stat] || 0;
  return { v: panneau * 0.45, estimee: true };
}

/** Points « plats » d'une stat (pièce principale + sous-stats), pour isoler la part en %. `base` : une pièce jamais lue n'apporte pas plus que ce que le panneau montre au-dessus. */
function plat(perso, stat, base) {
  const rel = perso.reliques || [];
  if (rel.length) {
    let v = 0;
    for (const r of rel) {
      if (r.main && r.main.k === stat) v += r.main.v;
      for (const s of r.subs || []) if (s.k === stat) v += s.v;
    }
    return v;
  }
  // Pièces relevées sur captures (stats principales seulement) : PV / ATQ plats de la tête et des mains,
  // pièces manquantes ou peu montées comprises.
  if (Array.isArray(perso.piecesRelevees) && (perso.piecesRelevees.length || perso.sansReliques)) {
    let v = 0;
    for (const r of perso.piecesRelevees) if (r.main && r.main.k === stat) v += r.main.v;
    return v;
  }
  if (perso.source === "hoyolab") return 0; // HoYoLAB donne toutes les pièces portées : il n'en porte aucune
  return Math.max(0, Math.min({ hp: 705.6, atk: 352.8, def: 0 }[stat] || 0, ((perso.stats || {})[stat] || 0) - base));
}

/* ------------------- niveau, élévation, cône (progression) ------------------- */

/** Niveaux où l'on élève un perso ou un cône (le niveau max passe de 20 à 30, etc.). */
export const SEUILS_ELEVATION = [20, 30, 40, 50, 60, 70];
/** Élévation par défaut d'un niveau (au palier, on suppose l'élévation faite : 20/30 plutôt que 20/20). */
export function elevationPour(niveau) {
  return SEUILS_ELEVATION.filter((x) => niveau >= x).length;
}
/** Bornes de l'élévation possible pour un niveau donné. */
export function elevationsPossibles(niveau) {
  const min = SEUILS_ELEVATION.filter((x) => niveau > x).length;
  return { min, max: SEUILS_ELEVATION.includes(niveau) ? min + 1 : min };
}
export const NIVEAU_MAX_ELEVATION = [20, 30, 40, 50, 60, 70, 80];

const normNom = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
let INDEX_CONES = null;
/** Croissance d'un cône d'après son nom (français ou anglais) ou son identifiant du jeu. */
export function croissanceCone(c) {
  if (!c) return null;
  if (!INDEX_CONES) {
    INDEX_CONES = new Map();
    for (const [id, x] of Object.entries(CROISSANCE_CONES)) {
      INDEX_CONES.set(id, x);
      INDEX_CONES.set(normNom(x.nom), x);
      if (x.nomEn) INDEX_CONES.set(normNom(x.nomEn), x);
    }
  }
  const cat = c.id ? coneParId(c.id) : null;
  return INDEX_CONES.get(String(c.idJeu || "")) || INDEX_CONES.get(normNom(c.nom)) || (cat && (INDEX_CONES.get(normNom(cat.nom)) || INDEX_CONES.get(normNom(cat.fr)))) || null;
}
function basesA(cr, niveau, elevation) {
  const v = cr[Math.max(0, Math.min(6, elevation))];
  const n = Math.max(1, Math.min(80, niveau)) - 1;
  return { hp: v[0] + v[1] * n, atk: v[2] + v[3] * n, def: v[4] + v[5] * n };
}
/** État de progression utile aux stats : niveau et élévation du perso, cône (nom, S, niveau, élévation). */
export function progression(perso) {
  const niveau = Number(perso.niveau) || 80;
  const c = perso.cone;
  return {
    niveau,
    elevation: Number.isFinite(perso.elevation) ? perso.elevation : elevationPour(niveau),
    cone: c ? { id: c.id || null, nom: c.nom || "", s: c.s || 1, niveau: Number(c.niveau) || 80, elevation: Number.isFinite(c.elevation) ? c.elevation : elevationPour(Number(c.niveau) || 80) } : null,
  };
}
/** PV / ATQ / DÉF de base (perso + cône) pour un état de progression ; null si la croissance est inconnue. */
export function basesProgression(perso, pr) {
  const cp = CROISSANCE_PERSOS[String(perso.gameId || ID_KIT[perso.kit || kitPour(perso)] || "")];
  if (!cp) return null;
  const b = basesA(cp, pr.niveau, pr.elevation);
  if (pr.cone) {
    const cc = croissanceCone(pr.cone);
    if (!cc) return null;
    const bc = basesA(cc.c, pr.cone.niveau, pr.cone.elevation);
    for (const k of ["hp", "atk", "def"]) b[k] += bc[k];
  }
  return b;
}

/**
 * Le panneau du jeu correspond à `perso.panneau` (niveau, élévation et cône relevés à l'import, ou
 * avant la première modification dans la fiche). Si la fiche change le niveau, l'élévation, le cône
 * ou sa superposition, on recalcule le panneau : PV / ATQ / DÉF = base × (1 + % du panneau) + plats
 * des reliques, avec les % du cône remplacés ; les autres stats du cône (CRIT, DGT…) aussi.
 */
export function panneauCourant(perso) {
  const pan = perso.panneau;
  if (!pan || !aDesStats(perso)) return perso;
  const avant = progression({ niveau: pan.niveau, elevation: pan.elevation, cone: pan.cone });
  const apres = progression(perso);
  if (JSON.stringify(avant) === JSON.stringify(apres)) return perso;
  const bA = basesProgression(perso, avant);
  const bN = basesProgression(perso, apres);
  const cA = avant.cone ? { cat: (avant.cone.id && coneParId(avant.cone.id)) || trouverCone(avant.cone.nom), s: avant.cone.s } : null;
  const cN = apres.cone ? { cat: (apres.cone.id && coneParId(apres.cone.id)) || trouverCone(apres.cone.nom), s: apres.cone.s } : null;
  const d = {};
  ajouter(d, statsCone(cN));
  ajouter(d, statsCone(cA), -1);
  const s0 = perso.stats || {};
  const stats = { ...s0 };
  const base = { ...(perso.base || {}) };
  for (const [k, pk] of [["hp", "hp_pct"], ["atk", "atk_pct"], ["def", "def_pct"]]) {
    if (!bA || !bN) continue;
    const f = plat(perso, k, bA[k]);
    const pct = ((s0[k] || 0) - f) / bA[k] - 1 + (d[pk] || 0) / 100;
    stats[k] = bN[k] * (1 + pct) + f;
    base[k] = bN[k];
  }
  for (const k of ["cr", "cd", "dmg", "brk", "err", "res", "heal", "ehr"]) if (d[k] && Number.isFinite(s0[k])) stats[k] = s0[k] + d[k];
  if (d.spd_pct && Number.isFinite(s0.spd)) stats.spd = s0.spd + (baseDe(perso, "spd").v * d.spd_pct) / 100;
  return { ...perso, stats, base };
}

/* ------------------------ équipement hypothétique ------------------------ */

function ajouter(d, o, signe = 1) {
  for (const [k, v] of Object.entries(o || {})) d[k] = (d[k] || 0) + signe * v;
}

function statsCone(cone) {
  const out = {};
  if (!cone || !cone.cat) return out;
  for (const [k, v] of Object.entries(cone.cat.stats || {})) out[k] = aS(v, cone.s);
  return out;
}

/**
 * Effets non affichés d'un équipement, résolus pour ce perso avec ses stats
 * (fractions). Ne contient PAS les effets « directs » (cf. en-tête).
 */
function effetsEquipement(perso, sets, cone, st, res) {
  const kit = perso.kit;
  const out = [];
  const baseVit = baseDe(perso, "spd").v;
  for (const e of effetsConfig(lireConfig(sets))) {
    if (e.t === "poete" || e.t === "sacerdos") continue;
    const dyn = seuilSuivi(e, e.v);
    if (dyn) { out.push(dyn); continue; }
    if (e.t === "avance" && e.spdMin) { out.push({ t: "avance", v: e.v, min: e.spdMin, stat: "spd" }); continue; }
    if (e.t === "avance" && e.elationMin) { out.push({ t: "avance", v: e.v, min: e.elationMin / 100, stat: "elation" }); continue; } // Allégresse du combat (trace d'Aha comprise : vidéo du 2026-12-27, premier tour à 18 AV)
    // MRelic_308_Main : VIT lue à l'entrée en combat, aide d'Aha comprise
    if (e.spdMin && st.spd < e.spdMin) continue;
    if (e.resMin && res < e.resMin) continue;
    if (e.crMin && (st.cr + st.crCond) * 100 < e.crMin) {
      const k = { dmgUlt: "ult", dmgFua: "fua", dmgBasic: "basic", dmgSkill: "skill" }[e.t];
      if (k) out.push({ t: "dmgSiCr", v: e.v, seuil: e.crMin, kind: k }); // seuil peut-être franchi en combat
      continue;
    }
    if (!conditionsOk(e, st)) continue;
    if (e.t === "cdSiPv") {
      out.push(st.hp >= e.seuil ? { t: "cd", v: e.v } : { t: "cdSiPv", v: e.v, seuil: e.seuil });
    } else if (e.t === "heros") {
      out.push({ t: "heros", v: baseVit * 0.06, cd: 0.3 }); // herosVit et hit() : seulement quand le mnémesprit est là, puis quand il attaque
    } else if (e.t === "messager") {
      out.push({ t: "messager", v: 0.12 }); // messagerUlt : seuls les ultimes qui visent l'équipe
    } else if (e.t === "atkPct" && !e.equipe && !e.si && !e.debut) out.push({ t: "atkAbs", v: st.batk * e.v });
    else if (e.t === "revelry") out.push({ t: "revelry", v: 1 }); // seuils lus en combat (MRelic_322_Main : OnAbilityPropertyChange sur Attack)
    else if (e.t === "pancosmic") out.push({ t: "atkAbs", v: st.batk * Math.min(0.25, 0.25 * (st.ehr || 0)) });
    else if (e.t === "dmgVit") out.push({ t: "dmgVit", v: 1 }); // seuils lus en combat (VIT du moment)
    else out.push(passer(e, echelle(e, e.v, st)));
  }
  if (cone && cone.cat) {
    for (const e of cone.cat.effets || []) {
      const v = aS(e.v, cone.s), dyn = seuilSuivi(e, v);
      if (dyn) { out.push(dyn); continue; }
      if (!conditionsOk(e, st) || (e.spdMin && st.spd < e.spdMin) || (e.crMin && (st.cr + st.crCond) * 100 < e.crMin)) continue;
      if (e.t === "castoriceSig" || e.t === "danse") {
        // Effets directs pour leur porteur attitré ; ailleurs :
        if (e.t === "danse" && kit !== "tribbie") out.push({ t: "avanceEquipeSurUlt", v });
        continue;
      }
      if (e.t === "equipeDmgSiRmc") {
        if (kit === "rmc") out.push({ t: "equipeDmg", v });
        continue;
      }
      if (e.t === "soinsSelonRes") {
        out.push({ t: "heal", v: Math.min(aS(e.cap, cone.s), (v * res) / 100) });
        continue;
      }
      out.push(e.tours && !e.tue ? { t: e.t, v, tours: e.tours } : passer(e, echelle(e, v, st), cone.s));
    }
  }
  return out;
}

/** Copie un effet pour le simulateur, avec les options qu'il évalue lui-même. */
function passer(e, v, s = 1) {
  const o = { t: e.t, v };
  if (e.equipe) o.equipe = true;
  if (e.cible) o.cible = true;
  if (e.hymne) o.hymne = true; // cumuls gagnés en combat (sans cette ligne, les 45 % étaient donnés dès le départ)
  for (const k of ["parEnergie", "auDela", "energieMin", "si", "debut", "seuil", "tue", "tours", "max"]) if (e[k] !== undefined) o[k] = e[k];
  if (e.t === "etats") Object.assign(o, { id: e.id, sup: s, donne: e.donne });
  if (e.plafondV !== undefined) o.plafondV = aS(e.plafondV, s);
  for (const k of ["ehr", "soinAtk", "basique"]) if (e[k] !== undefined) o[k] = aS(e[k], s); // 2e valeur du cône, selon la superposition
  return o;
}

/** Bonus « par tranche » de VIT ou de DGT CRIT, d'après les stats du perso. */
function echelle(e, v, st) {
  if (e.parVit) {
    const [seuil, pas, max] = e.parVit;
    return v * Math.min(max, Math.max(0, Math.floor((st.spd - seuil) / pas + 1e-9)));
  }
  if (e.parCd) {
    const [seuil, pas, max] = e.parCd;
    return v * Math.min(max, Math.max(0, Math.floor((st.cd - seuil) / pas + 1e-9)));
  }
  return v;
}

/** Une trace mineure (clé « 201 »…« 210 ») est-elle cochée dans cet état de traces ? */
export function mineureActive(traces, cle) {
  return !(traces && (traces.mineures === false || traces["m" + cle] === false));
}

/**
 * Panneau ajusté nœud par nœud : le panneau du jeu correspond à l'état `perso.tracesPanneau`
 * (relevé à l'import ; tout coché sinon). Chaque nœud coché en plus ajoute son bonus, chaque nœud
 * décoché en moins le retire (ATQ / PV / DÉF % sur la base du perso, DGT élémentaires du type du perso).
 */
const ELEM_TRACE = { phys: "dmg_physical", fire: "dmg_fire", ice: "dmg_ice", lightning: "dmg_lightning", wind: "dmg_wind", quantum: "dmg_quantum", imag: "dmg_imaginary" };
export function ajusterMineures(perso, stats, traces) {
  const id = String(perso.gameId || ID_KIT[perso.kit || kitPour(perso)] || "");
  const noeuds = tracesDe(id, perso).noeuds || [];
  const b = perso.base || {};
  const s = { ...stats };
  const plus = (k, v) => { if (Number.isFinite(s[k]) && v) s[k] += v; };
  for (const n of noeuds) {
    const d = Number(mineureActive(traces, n.cle)) - Number(mineureActive(perso.tracesPanneau || null, n.cle));
    if (!d) continue;
    for (const [k, v0] of Object.entries(n.stats)) {
      const v = v0 * d;
      if (["cd", "cr", "spd", "brk", "ehr", "res", "err", "heal"].includes(k)) plus(k, v);
      else if (k === "ElationDamageAddedRatioBase") plus("elation", v * 100);
      else if (k === "atk_pct") plus("atk", (v / 100) * (b.atk || (s.atk || 0) * 0.45));
      else if (k === "hp_pct") plus("hp", (v / 100) * (b.hp || (s.hp || 0) * 0.45));
      else if (k === "def_pct") plus("def", (v / 100) * (b.def || (s.def || 0) * 0.45));
      else if (k === "dmg" || k === ELEM_TRACE[perso.element]) plus("dmg", v);
    }
  }
  return s;
}

/** Panneau sans aucun bonus de trace mineure (ancien réglage « traces mineures non débloquées »). */
export function sansMineures(perso, stats) {
  return ajusterMineures(perso, stats, { mineures: false });
}

/** Seuils lus dans les textes du jeu (ATQ ≥ X, effet de Rupture ≥ X %, RÉS ≥ X %). */
/**
 * Seuils de stat relus à chaque changement pendant le combat (OnAbilityPropertyChange de RelicAbility.json et d'Equip) :
 * VIT 120 du Vaisseau, effet de Rupture 150 %… Ceux lus une seule fois au départ (action avancée) restent figés.
 */
const SEUILS = { spdMin: ["spd", 1], resMin: ["res", 100], ehrMin: ["ehr", 100], brkMin: ["brk", 100], elationMin: ["elation", 100] };
const SUIVI = { equipeAtk: "atkPct", equipeCd: "cd", atkPct: "atkPct", defPct: "defPct", brkPct: "brkPct", cd: "cd", heal: "heal", spdPct: "spdPct" };
function seuilSuivi(e, v) {
  const k = Object.keys(SEUILS).find((x) => e[x]);
  if (!k || !SUIVI[e.t]) return null;
  return { t: "seuil", v, quoi: SUIVI[e.t], stat: SEUILS[k][0], min: e[k] / SEUILS[k][1], ...(k === "elationMin" ? { unique: true } : {}),  equipe: !!e.equipe || e.t.startsWith("equipe") };
}

function conditionsOk(e, st) {
  if (e.atkMin && st.atk < e.atkMin) return false;
  if (e.ehrMin && (st.ehr || 0) * 100 < e.ehrMin) return false;
  if (e.elationMin && (st.elation || 0) * 100 < e.elationMin) return false;
  if (e.brkMin && (st.brk || 0) * 100 < e.brkMin) return false;
  return true;
}

/** Somme par type : `nouveau − ancien`, sans les entrées nulles. */
function difference(nouveau, ancien) {
  const m = new Map();
  const cleE = (e) => `${e.t}|${e.tours || ""}|${e.equipe ? "eq" : ""}|${e.si || ""}|${e.debut || ""}|${e.id || ""}|${e.quoi || ""}${e.stat || ""}${e.min || ""}`;
  for (const e of nouveau) m.set(cleE(e), { ...e, v: (m.get(cleE(e))?.v || 0) + e.v });
  for (const e of ancien) m.set(cleE(e), { ...e, v: (m.get(cleE(e))?.v || 0) - e.v });
  return [...m.values()].filter((e) => Math.abs(e.v) > 1e-9);
}

/**
 * Applique une hypothèse `{ sets?, cone? }` (cone = { cat, s } ou { id, s }).
 * Renvoie les stats du panneau recalculées, l'équipement, et les remarques.
 */
export function equipementHypothetique(perso, hypo = {}) {
  const notes = [];
  const setsAvant = perso.sets || [];
  const setsApres = hypo.sets ?? setsAvant;
  const coneAvant = coneDe(perso);
  let coneApres = coneAvant;
  if (hypo.cone !== undefined) {
    coneApres = hypo.cone ? { cat: hypo.cone.cat || coneParId(hypo.cone.id) || trouverCone(hypo.cone.nom), s: hypo.cone.s || 1 } : null;
  }
  const elem = perso.element;

  // 1) Ce qui change dans le panneau.
  const dPct = {};
  ajouter(dPct, statsConfig(lireConfig(setsApres), elem));
  ajouter(dPct, statsConfig(lireConfig(setsAvant), elem), -1);
  if (coneApres !== coneAvant) {
    ajouter(dPct, statsCone(coneApres));
    ajouter(dPct, statsCone(coneAvant), -1);
  }
  const dBase = { hp: 0, atk: 0, def: 0 };
  if (coneApres !== coneAvant) {
    const bA = coneAvant && coneAvant.cat ? coneAvant.cat.base : null;
    const bN = coneApres && coneApres.cat ? coneApres.cat.base : null;
    if (bA && bN) for (const k of ["hp", "atk", "def"]) dBase[k] = bN[k] - bA[k];
    else if (coneApres && coneApres.cat) notes.push("base du cône inconnue : on garde celle du cône actuel");
    if (coneAvant && !coneAvant.cat) notes.push(`cône actuel « ${coneAvant.nom} » hors catalogue : ses effets ne sont pas retirés`);
  }

  const s0 = perso.stats || {};
  const stats = { ...s0 };
  for (const [k, pk] of [["hp", "hp_pct"], ["atk", "atk_pct"], ["def", "def_pct"]]) {
    if (!dPct[pk] && !dBase[k]) continue;
    const b = baseDe(perso, k);
    if (b.estimee) notes.push(`base ${k.toUpperCase()} estimée`);
    const f = plat(perso, k, b.v);
    const p = ((s0[k] || 0) - f) / (b.v || 1) - 1;
    stats[k] = (b.v + dBase[k]) * (1 + p + (dPct[pk] || 0) / 100) + f;
  }
  if (dPct.spd_pct || dPct.spd) stats.spd = (s0.spd || 0) + (baseDe(perso, "spd").v * (dPct.spd_pct || 0)) / 100 + (dPct.spd || 0);
  for (const k of ["cr", "cd", "dmg", "brk", "err", "res", "heal", "ehr"]) if (dPct[k]) stats[k] = (s0[k] || 0) + dPct[k];
  return { stats, sets: setsApres, cone: coneApres, coneAvant, setsAvant, notes };
}

/* ------------------------------ conversion ------------------------------ */

/**
 * @param {object} perso   entrée de compte.personnages
 * @param {object} [delta] stats AJOUTÉES (unités du compte), cf. palier.js
 * @param {object} [hypo]  équipement hypothétique { sets?, cone? }
 * @returns {object|null}  stats du simulateur, ou null si le perso n'est pas simulé
 */
export function statsPourSim(perso0, delta = {}, hypo = null, opts = {}) {
  const perso = panneauCourant(perso0); // niveau / élévation / cône changés dans la fiche
  let kit = perso.kit || kitPour(perso);
  let auto = null;
  if (!kitSimule(kit)) {
    auto = kitAutoDe(perso);
    if (!auto || !aDesStats(perso)) return null;
    kit = `auto_${auto.id}`;
  }
  const eq = hypo ? equipementHypothetique(perso, hypo) : null;
  const def = DEFAUTS[kit] || { cr: 0.05, cd: 0.5 };
  const pct = (v, repli) => (Number.isFinite(v) ? v / 100 : repli);
  const num = (v, repli) => (Number.isFinite(v) && v > 0 ? v : repli);

  const construire = (stats0) => {
    const s = { ...stats0 };
    for (const [k, v] of Object.entries(delta)) s[k] = (s[k] || 0) + v;
    const st = {
      hp: num(s.hp, def.hp),
      atk: num(s.atk, def.atk),
      df: num(s.def, def.df),
      spd: num(s.spd, def.spd),
      cr: pct(s.cr, def.cr ?? 0.05),
      cd: pct(s.cd, def.cd ?? 0.5),
      dmg: pct(s.dmg, def.dmg ?? 0),
      brk: pct(s.brk, def.brk ?? 0),
      err: pct(s.err >= 100 ? s.err - 100 : s.err, 0), // imports HoYoLAB antérieurs à 1.112.0 : total (124,4) au lieu du bonus (24,4)
      heal: pct(s.heal, 0),
      ehr: pct(s.ehr, def.ehr ?? 0),
      resEff: pct(s.res, 0), // RÉS aux effets du panneau : malus des ennemis (malusAllie)
      elation: pct(s.elation, def.elation ?? 0),
    };
    st.batk = perso.base && perso.base.atk > 0 ? perso.base.atk : st.atk * 0.45;
    return { st, res: Number.isFinite(s.res) ? s.res : 0 };
  };

  // Traces : majeures désactivables (st.traces, lu par les kits), mineures ajustées nœud par nœud.
  const traces = opts.traces || perso.traces || null;
  const panneau = eq ? eq.stats : perso.stats || {};
  const { st, res } = construire(aDesStats(perso) && (traces || perso.tracesPanneau) ? ajusterMineures(perso, panneau, traces) : panneau);
  // « Épilogue à écrire » (…501, trace d'histoire du Pionnier Souvenir) : les imports d'avant la 1.162.0 la notaient verrouillée parce que HoYoLAB ne la cite pas.
  const t4 = ((TRACES_JEU[String(perso.gameId)] || {}).majeures || {})[4];
  const histoireMalLue = !!t4 && String(t4.id).endsWith("501") && !!perso.tracesPanneau && perso.tracesPanneau[4] === false;
  if (traces) st.traces = { 1: traces[1] !== false, 2: traces[2] !== false, 3: traces[3] !== false, 4: traces[4] !== false || histoireMalLue };
  st.kitNom = kit;
  if (perso.beta) st.beta = { cone: perso.cone, sets: perso.sets }; // cônes et ensembles de la bêta, lus par kits-beta.js
  // Eidolon : celle du compte, sauf simulation « et si j'avais E… » (opts.eidolon).
  st.renforce = perso.renforce !== false; // version renforcée du kit quand elle existe
  st.technique = perso.technique !== false; // technique lancée hors combat avant l'entrée en combat
  if (perso0.surcharge) { st.surcharge = perso0.surcharge; appliquerStats(st, perso0.surcharge); } // réglages du joueur (regles-joueur.js)
  st.main = perso.modeMain === true; // joué à la main au lieu de l'auto-combat (Phaénon : phBossRompu)
  st.exEidolon = perso.exEidolon === true || opts.exEidolon === true; // eidolon d'affinité (Ex, jeu 4.7)
  // Niveaux de compétence (ATQ normale, compétence, ultime, talent, comicompétence, mnémesprit) ;
  // absents = niveau max (la simulation l'a toujours supposé).
  if (perso.niveauxComp && Object.keys(perso.niveauxComp).length) st.niveauxComp = { ...perso.niveauxComp };
  st.eidolon = Number.isFinite(opts.eidolon) ? opts.eidolon : Number.isFinite(perso.eidolon) ? perso.eidolon : 0;
  st.bdef = perso.base && perso.base.def > 0 ? perso.base.def : undefined;
  st.bhp = perso.base && perso.base.hp > 0 ? perso.base.hp : undefined;
  st.vitBase = auto ? auto.vitBase || 100 : baseDe(perso, "spd").v;
  if (auto) st.auto = auto;

  // Effets directs (déjà dans le modèle calé).
  const sets = eq ? eq.sets : perso.sets || [];
  const connus = sets.length > 0;
  const aEffet = (t) => effetsConfig(lireConfig(sets)).some((e) => e.t === t);
  st.crCond = (connus ? aEffet("poete") : Boolean(def.crCond)) ? bonusPoetesse(st.spd) : 0;
  st.sacerdos = connus ? aEffet("sacerdos") : kit === "sunday";
  const cone = eq ? eq.cone : coneDe(perso);
  // VIT de BASE augmentée par le cône (Thus Burns the Dawn : +12 au S1) : compte pour les effets
  // calculés sur la VIT de base (tours supplémentaires de Khaslana…).
  if (!auto && !(perso.base && perso.base.spd > 0) && cone && cone.cat && cone.cat.stats && cone.cat.stats.spd) st.vitBase += aS(cone.cat.stats.spd, cone.s);
  if (kit === "tribbie") st.danse = cone ? (cone.cat && cone.cat.id === "dance" ? cone.s : 0) : def.danse;
  if (kit === "castorice") st.fleur = cone ? Boolean(cone.cat && cone.cat.id === "mfmb") : true;

  // Effets de l'équipement (sets 4p, planaire, cône du catalogue), COMPLETS : ceux de
  // l'équipement actuel sont simulés aussi (le boss a été recalé ainsi, cf. PROJET.md §5 bis).
  st.effets = effetsEquipement(perso, sets, cone, st, res);
  if (eq) {
    const { st: stAvant, res: resAvant } = construire(perso.stats || {});
    const poeteAvant = eq.setsAvant.length
      ? effetsConfig(lireConfig(eq.setsAvant)).some((e) => e.t === "poete")
      : Boolean(def.crCond);
    stAvant.crCond = poeteAvant ? bonusPoetesse(stAvant.spd) : 0;
    st.notes = eq.notes;
  }
  return st;
}

/**
 * Équipe du compte → équipe du simulateur. Les persos non simulés sont signalés.
 * @param {object} [hypos] { id: { sets?, cone? } } équipements hypothétiques
 */
export function equipePourSim(membres, personnages, deltas = {}, hypos = {}, eidolons = {}) {
  const team = [];
  const manquants = [];
  for (const id of membres) {
    const p = personnages[id];
    if (!p) continue;
    const st = statsPourSim(p, deltas[id] || {}, hypos[id] || null, { eidolon: eidolons[id] });
    if (st) team.push({ kit: st.kitNom || p.kit, st, id });
    else manquants.push(p.nom || id);
  }
  return { team, manquants };
}

/** Pour l'onglet Base : kit de chaque ID de perso du jeu. */
export const KIT_PAR_ID_PUBLIC = KIT_PAR_ID;

/**
 * Effets exclusifs actifs pour tout le compte (même hors de l'équipe) : Castorice (Cocon lunaire),
 * Aiôn ★ Aha (il mène le Moment d'Aha) et Louve d'argent Niv. 999 (Pare-feu). `personnages` : la table du compte.
 */
export function globauxDuCompte(personnages) {
  const kits = new Set();
  let vitAion = 0; // VIT de base d'Aiôn, cône compris (seuls 23036, 23044 et 23065 en donnent)
  for (const [id, p] of Object.entries(personnages || {})) {
    const k = (p && p.kit) || kitPour({ nom: (p && p.nom) || id, gameId: (p && p.gameId) || ALIAS_JEU[cle(id)] }) || KIT_PAR_NOM[cle(id)];
    if (k) kits.add(k);
    if (ALIAS_JEU[cle(id)] === "1511") kits.add("aion");
    if (k === "aion" || ALIAS_JEU[cle(id)] === "1511") {
      const c = p && p.cone;
      vitAion = Number(p && p.base && p.base.spd) || 94 + (c && String(c.idJeu) === "23065" ? 10 + 2 * (Number(c.s) || 1) : 0);
    }
  }
  return { castorice: kits.has("castorice"), aion: kits.has("aion") && (vitAion || true), sw999: kits.has("sw999") };
}
