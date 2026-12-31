/**
 * eidolons.js — prise en compte des eidolons (E0 à E6) dans la simulation.
 *
 * 1. Niveaux de compétence (E3 / E5) : le jeu relève certaines compétences de +1 ou +2
 *    niveaux (level_up_skills). `nv(unité, valeur, type)` rend la valeur du paramètre
 *    au niveau atteint par l'unité : la valeur de base (niveau max sans eidolon) est
 *    retrouvée dans la table du jeu, puis remplacée par sa valeur relevée si l'eidolon
 *    est atteinte. Exact pour chaque paramètre (DGT, buffs, soins, boucliers…).
 * 2. Eidolons 1, 2, 4, 6 : écrites à la main dans chaque kit de battle.js ; pour les
 *    kits génériques, `effetsGeneriques` applique les effets chiffrés lus dans les textes.
 */
import { NIVEAUX, EFFETS_GENERIQUES } from "./eidolons-jeu.js";
import { NIVEAUX_COMP } from "./niveaux-comp.js";

/** Niveau max réglable sans eidolon, par type de compétence (traces du jeu). */
export const NIVEAU_MAX_COMP = { Normal: 6, BPSkill: 10, Ultra: 10, Talent: 10, ElationDamage: 10, MemospriteSkill: 6, MemospriteTalent: 6 };

/** Compétences d'un perso du jeu, avec leurs paramètres à chaque niveau. */
export function competencesNiveaux(id) {
  return NIVEAUX_COMP[String(id)] || [];
}

/**
 * Valeur d'un paramètre au niveau de compétence choisi pour l'unité (fiche « Traces ») et aux
 * eidolons 3 / 5. `v` = valeur au niveau max sans eidolon. null si le paramètre n'est pas trouvé.
 */
function auNiveau(u, v, type) {
  const liste = NIVEAUX_COMP[String(u.idJeu)] || [];
  if (!liste.length) return null;
  let best = null;
  // Version renforcée (ids 11pppss) et version d'origine ont chacune leurs compétences : celles de la version jouée d'abord.
  const deLa = (sk) => (String(sk.id).length === 7) === (u.renforce !== false);
  for (const sk of liste.some((x) => String(x.id).length === 7 && !/^Memo/.test(x.type)) ? [...liste.filter(deLa), ...liste.filter((x) => !deLa(x))] : liste) {
    if (type && sk.type !== type) continue;
    const iMax = Math.min(NIVEAU_MAX_COMP[sk.type] || 10, sk.p.length) - 1;
    const base = sk.p[iMax] || [];
    for (let j = 0; j < base.length; j++) {
      const b = base[j];
      if (!b) continue;
      const d = Math.abs(b - v) / Math.abs(b);
      if (d < (best ? best.d : 0.03)) best = { sk, j, d, iMax, b };
    }
    if (best && best.d < PROCHE) break;
  }
  if (!best) return null;
  const { sk, j, iMax, b } = best;
  const choisi = u.lvComp && Number.isFinite(u.lvComp[sk.type]) ? Math.max(1, Math.min(iMax + 1, u.lvComp[sk.type])) : iMax + 1;
  const bonus = sk.e && (u.eid || 0) >= sk.e ? sk.n || 0 : 0;
  const i = Math.min(sk.p.length, choisi + bonus) - 1;
  const val = sk.p[i][j];
  return best.d < PROCHE ? val : (v * val) / b;
}

/** Rapport « valeur au niveau choisi / valeur au niveau max » du 1er paramètre d'une compétence. */
export function rapportNiveau(a, type) {
  const u = a && a.mem ? a.owner : a;
  if (!u || !u.idJeu) return 1;
  const sk = (NIVEAUX_COMP[String(u.idJeu)] || []).find((x) => x.type === type);
  if (!sk) return 1;
  const iMax = Math.min(NIVEAU_MAX_COMP[type] || 10, sk.p.length) - 1;
  const choisi = u.lvComp && Number.isFinite(u.lvComp[type]) ? Math.max(1, Math.min(iMax + 1, u.lvComp[type])) : iMax + 1;
  const bonus = sk.e && (u.eid || 0) >= sk.e ? sk.n || 0 : 0;
  const i = Math.min(sk.p.length, choisi + bonus) - 1;
  return sk.p[iMax][0] ? sk.p[i][0] / sk.p[iMax][0] : 1;
}

/** Identifiant du jeu de chaque kit écrit à la main. */
export const ID_KIT = {
  castorice: "1407", rmc: "8008", tribbie: "1403", luocha: "1203", sunday: "1313", ruanmei: "1303",
  robin: "1309", aventurine: "1304", gallagher: "1301", feixiao: "1220", moze: "1223", acheron: "1308",
  jiaoqiu: "1218", pela: "1106", blackswan: "1307", theherta: "1401", himeko: "1003", bronya: "1101",
  luciole: "1310", kafka: "1005", seele: "1102", clara: "1107", archer: "1015", hysilens: "1410", danhengpt: "1414", phainon: "1408", fuxuan: "1208", hanya: "1215", bailu: "1211", gepard: "1104", luka: "1111", rin: "1508", gilgamesh: "1509", ellen: "1514", astrayao: "1515", himekonova: "1510", robinest: "1512", march7p: "1001", mcdestru: "8002", mcpreserv: "8004", mcharmo: "8006", bladem: "1507", cipher: "1406", hyacine: "1409", cerydra: "1412", nocterna: "1413", cyrene: "1415", ashveil: "1504", silverwolf: "1006", boothill: "1315", rappa: "1317", dahlia: "1321", mydei: "1404", anaxa: "1405", fugue: "1225", argenti: "1302", ratio: "1305", sparkle: "1306", micha: "1312", jade: "1314", blade: "1205", yukong: "1207", jingliu: "1212", huohuo: "1217", yunli: "1221", lingsha: "1222", herta: "1013", saber: "1014", topaz: "1112", jingyuan: "1204", hook: "1109", natasha: "1105", guinaifen: "1210", sampo: "1108", serval: "1103", asta: "1009", tingyun: "1202", lynx: "1110", aglaea: "1402", dhil: "1213", yanqing: "1209", welt: "1004", march: "1224", qingque: "1201", sushang: "1206", arlan: "1008", danheng: "1002", xueyi: "1214",
  sparxie: "1501", yaoguang: "1502", perle: "1503", evanescia: "1505", sw999: "1506", aion: "1511", avw: "1513", mcelation: "8010",
};

/** Table des compétences relevées, regroupées par type, pour un perso du jeu. */
export function tableNiveaux(id) {
  const liste = NIVEAUX[String(id)];
  if (!liste) return null;
  const t = {};
  for (const sk of liste) (t[sk.type] ||= []).push(sk);
  return t;
}

const PROCHE = 1e-6;

/**
 * Valeur d'un paramètre au niveau de l'unité. `v` = valeur au niveau max SANS eidolon
 * (celle des textes du jeu) ; `type` = Normal | BPSkill | Ultra | Talent |
 * MemospriteSkill | MemospriteTalent. Valeur inconnue → rendue telle quelle
 * (compétence non relevée par les eidolons : traces, technique…).
 * Si la valeur exacte n'est pas trouvée (texte arrondi), on prend le paramètre le
 * plus proche à 3 % près et on applique son rapport de progression.
 */
export function nv(a, v, type = null) {
  const u = a && a.mem ? a.owner : a;
  if (!u) return v;
  // Cache à deux niveaux (type → valeur) : appelé des millions de fois par recherche.
  let parType = u.nivCache2;
  if (parType === false) return v;
  if (!parType) {
    const reglee0 = u.lvComp && Object.keys(u.lvComp).length;
    parType = u.nivCache2 = (!reglee0 && (!u.niv || !(u.eid > 0))) ? null : new Map();
    if (!parType) { u.nivCache2 = false; return v; }
  }
  let cache = parType.get(type);
  if (!cache) parType.set(type, (cache = new Map()));
  const deja = cache.get(v);
  if (deja !== undefined) return deja;
  const fin = auNiveau(u, v, type);
  if (fin != null) {
    cache.set(v, fin);
    return fin;
  }
  if (!u.niv || !(u.eid > 0)) {
    cache.set(v, v);
    return v;
  }
  let res = v;
  let ecart = 0.03;
  const types = type ? [type] : Object.keys(u.niv);
  trouve: for (const ty of types) {
    for (const sk of u.niv[ty] || []) {
      for (let i = 0; i < sk.base.length; i++) {
        const b = sk.base[i];
        if (!b) continue;
        const d = Math.abs(b - v) / Math.abs(b);
        if (d < PROCHE) {
          res = u.eid >= sk.e ? (sk.boost[i] ?? b) : b;
          break trouve;
        }
        if (d < ecart) {
          ecart = d;
          res = u.eid >= sk.e ? (v * (sk.boost[i] ?? b)) / b : v;
        }
      }
    }
  }
  cache.set(v, res);
  return res;
}

/** L'unité a-t-elle au moins l'eidolon `n` ? */
export const E = (a, n) => ((a && a.mem ? a.owner : a)?.eid || 0) >= n;

/** Effets chiffrés des eidolons 1, 2, 4, 6 (kits génériques) jusqu'à l'eidolon `eid`. */
export function effetsGeneriques(id, eid) {
  const t = EFFETS_GENERIQUES[String(id)];
  if (!t || !(eid > 0)) return [];
  const out = [];
  for (const r of [1, 2, 4, 6]) if (eid >= r) for (const ef of t[r] || []) out.push({ ...ef, rang: r });
  return out;
}

/**
 * Ce que la simulation fait de chaque eidolon d'un perso : « exact » (kit écrit à la
 * main ou niveau de compétence), « approché » (effet chiffré lu dans le texte : seulement
 * pour un perso ajouté avant son kit ; aucun aujourd'hui) ou « non modélisé ». Sert à l'affichage.
 */
export function couvertureEidolons(id, kitMain) {
  const out = {};
  const gen = EFFETS_GENERIQUES[String(id)] || {};
  for (const r of [1, 2, 3, 4, 5, 6]) {
    if (r === 3 || r === 5) out[r] = NIVEAUX[String(id)]?.some((s) => s.e === r) ? "exact" : "non modélisé";
    else if (kitMain) out[r] = "exact";
    else out[r] = (gen[r] || []).length ? "approché" : "non modélisé";
  }
  return out;
}
