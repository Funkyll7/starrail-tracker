/**
 * voeux.js — import des cônes de lumière depuis l'historique des vœux de Honkai: Star Rail.
 *
 * HoYoLAB ne donne que le cône porté par chaque perso : les cônes rangés (beaucoup de 4★) n'y sont pas.
 * L'historique des vœux, lui, liste chaque cône obtenu en vœu. Le jeu l'ouvre avec un lien qui contient
 * une clé temporaire (authkey, valable ~24 h) ; ce lien se trouve dans le cache web du jeu sur le PC
 * (assets/outils/voeux.ps1 le retrouve et le copie). On lit ensuite toutes les pages de chaque bannière :
 *   GET …/common/gacha_record/api/getGachaLog?authkey=…&gacha_type=11&page=1&size=20&end_id=0
 *   → { retcode, message, data: { list: [{ id, item_id, name, item_type, rank_type, gacha_type, time }] } }
 * Bannières : 1 permanente, 2 débutant, 11 perso événement, 12 cône événement ; 21 / 22 collaboration
 * (getLdGachaLog). Ne contient pas les cônes de boutique, du passe de combat ni des événements.
 */

import { coneParIdJeu } from "./sim/catalogue-cones.js";

const BANNIERES = [
  { type: 11, nom: "persos événement" }, { type: 12, nom: "cônes événement" }, { type: 1, nom: "permanente" },
  { type: 2, nom: "débutant" }, { type: 21, nom: "persos collaboration", ld: true }, { type: 22, nom: "cônes collaboration", ld: true },
];
const HOTES = /^(public-operation-hkrpg(-sg)?\.(hoyoverse|mihoyo)\.com|api-takumi\.mihoyo\.com)$/;

/** Lien collé (ou texte contenant le lien) → URL de base de l'historique, ou null. */
export function lireLienVoeux(texte) {
  const m = String(texte || "").match(/https:\/\/[^\s"'<>]+?authkey=[^\s"'<>]+/);
  if (!m) return null;
  let u;
  try { u = new URL(m[0].replace(/&amp;/g, "&")); } catch { return null; }
  if (!u.searchParams.get("authkey")) return null;
  // Le lien du jeu pointe parfois vers la page web (…/index.html#/log) : on garde ses paramètres, pas son chemin.
  const hote = HOTES.test(u.hostname) ? u.hostname : (/mihoyo\.com$/.test(u.hostname) && !/hoyoverse/.test(u.hostname) ? "public-operation-hkrpg.mihoyo.com" : "public-operation-hkrpg-sg.hoyoverse.com");
  const base = new URL(`https://${hote}/common/gacha_record/api/getGachaLog`);
  for (const k of ["authkey_ver", "sign_type", "auth_appid", "authkey", "game_biz", "region", "lang", "plat_type"]) {
    const v = u.searchParams.get(k);
    if (v) base.searchParams.set(k, v);
  }
  if (!base.searchParams.get("authkey_ver")) base.searchParams.set("authkey_ver", "1");
  if (!base.searchParams.get("sign_type")) base.searchParams.set("sign_type", "2");
  base.searchParams.set("lang", "fr");
  return base.toString();
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Lit tout l'historique. `obtenir(url)` renvoie le JSON de l'API (fetch direct ou via l'extension).
 * `progres({ banniere, pages, voeux })` est appelé après chaque page.
 */
export async function lireHistorique(base, obtenir, progres = () => {}) {
  const tous = [];
  for (const b of BANNIERES) {
    let fin = "0";
    for (let page = 1; page < 500; page++) {
      const u = new URL(base);
      if (b.ld) u.pathname = u.pathname.replace("getGachaLog", "getLdGachaLog");
      u.searchParams.set("gacha_type", String(b.type));
      u.searchParams.set("page", String(page));
      u.searchParams.set("size", "20");
      u.searchParams.set("end_id", fin);
      let j = null;
      for (let essai = 0; essai < 4; essai++) {
        j = await obtenir(u.toString());
        if (j && j.retcode === -110) { await pause(1500 * (essai + 1)); continue; } // « visite trop fréquente »
        break;
      }
      if (!j || j.retcode !== 0) {
        // Bannière de collaboration absente de ce serveur / de ce compte : on passe à la suite.
        if (b.ld && page === 1) break;
        if (j && j.retcode === -101) throw new Error("Lien expiré (la clé du jeu dure environ 24 h) : rouvre l'historique des vœux en jeu, puis recopie le lien.");
        throw new Error(j && j.message ? `HoYoverse : ${j.message}` : "Réponse illisible de HoYoverse.");
      }
      const liste = (j.data && j.data.list) || [];
      tous.push(...liste);
      progres({ banniere: b.nom, pages: page, voeux: tous.length });
      if (liste.length < 20) break;
      fin = liste[liste.length - 1].id;
      await pause(300);
    }
  }
  return tous;
}

/**
 * Vœux → cônes 4★ et 5★ (les 3★ servent d'expérience). Un exemplaire en vœu = une superposition :
 * jusqu'à 5 doublons → S1..S5 sur un seul cône, au-delà un 2e exemplaire (estimation : le jeu ne dit pas
 * si des doublons ont servi d'expérience ; modifiable dans l'onglet Cônes).
 */
export function conesDesVoeux(voeux) {
  const nb = new Map();
  const inconnus = new Set();
  for (const v of voeux) {
    if (Number(v.rank_type) < 4 || !/^\d{5}$/.test(String(v.item_id))) continue; // 5 chiffres = cône, 4 = perso
    const c = coneParIdJeu(v.item_id);
    if (!c) { inconnus.add(v.name || v.item_id); continue; }
    nb.set(c.id, (nb.get(c.id) || 0) + 1);
  }
  const cones = [...nb.entries()].map(([id, n]) => ({ id, s: Math.min(5, n), n: Math.max(1, Math.ceil(n / 5)), vus: n }));
  return { cones, inconnus: [...inconnus] };
}

/** Ajoute les cônes trouvés à la liste cochée du compte, sans jamais baisser ce qui y est déjà. */
export function fusionnerCones(existants, trouves) {
  const liste = (existants || []).map((c) => ({ ...c }));
  let ajoutes = 0, augmentes = 0;
  for (const t of trouves) {
    const e = liste.find((c) => c.id === t.id);
    if (!e) { liste.push({ id: t.id, s: t.s, n: t.n }); ajoutes++; continue; }
    if ((e.s || 1) < t.s || (e.n || 1) < t.n) { e.s = Math.max(e.s || 1, t.s); e.n = Math.max(e.n || 1, t.n); augmentes++; }
  }
  return { liste, ajoutes, augmentes };
}

/** Fichier de HSR-Scanner (light_cones : id du jeu, superimposition) → cônes 4★ et 5★ du sac ; les exemplaires en trop comptent dans n. */
export function conesDuScanner(json) {
  if (!json || !Array.isArray(json.light_cones)) throw new Error("ce n'est pas un fichier de HSR-Scanner");
  const cones = new Map(), inconnus = new Set();
  for (const l of json.light_cones) {
    if (/^20\d{3}$/.test(String(l.id))) continue; // 3★
    const c = coneParIdJeu(l.id);
    if (!c) { inconnus.add(l.name || String(l.id)); continue; }
    const e = cones.get(c.id) || { id: c.id, s: 1, n: 0 };
    e.s = Math.min(5, Math.max(e.s, Number(l.superimposition) || 1));
    e.n += 1;
    cones.set(c.id, e);
  }
  return { cones: [...cones.values()], inconnus: [...inconnus] };
}
