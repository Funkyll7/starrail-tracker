// Layrical — fonction Edge « hoyolab » (Supabase).
//
// Le navigateur ne peut pas appeler HoYoLAB directement (CORS, cookies) : cette fonction le fait pour le joueur
// connecté. Ses cookies HoYoLAB (ltuid_v2, ltoken_v2) sont gardés CHIFFRÉS (AES-GCM, clé HOYO_CLE dans les
// secrets de la fonction) dans public.hoyolab_liens, table sans aucun accès depuis le site (RLS sans règle) :
// seule cette fonction, avec la clé service_role, la lit et l'écrit.
//
// Actions (POST JSON, en-tête Authorization: Bearer <jeton de session du joueur>) :
//   { action: "etat" }                                  → { lie, uid, serveur, maj }
//   { action: "lier", uid, ltuid_v2, ltoken_v2 }        → vérifie auprès de HoYoLAB puis enregistre
//   { action: "delier" }                                → efface le lien
//   { action: "lire", quoi: "persos" | "index" | "chaos" | "fiction" | "ombre" | "arbitrage", ancien?: bool, uid?: "9 chiffres" }
//                                                       → réponse brute de HoYoLAB (data). `uid` : profil public d'un autre joueur,
//                                                         HoYoLAB refuse s'il est privé
//   { action: "calculateur", quoi: "liste" | "detail" | "reliques", perso?, equipe?, job? }
//                                                       → calculateur d'amélioration (toutes les Voies), réponse brute (data)
//
// API HoYoLAB non officielle (d'après genshin.py, seriaati) : https://bbs-api-os.hoyolab.com/game_record/hkrpg/api/
// En-tête DS : "t,r,md5(salt=…&t=…&r=…)" avec le sel international. Un captcha (retcode 1034) peut bloquer
// les appels depuis un serveur.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { crypto as stdCrypto } from "jsr:@std/crypto@1";
import { encodeHex } from "jsr:@std/encoding@1/hex";

const API = "https://bbs-api-os.hoyolab.com/game_record/hkrpg/api";
const SEL_DS = "6s25p5ox5y14umn1p61aqyyvbvvl3lrt";
const CHEMINS: Record<string, string> = {
  persos: "avatar/info",
  index: "index",
  chaos: "challenge",
  fiction: "challenge_story",
  ombre: "challenge_boss",
  arbitrage: "challenge_peak",
};
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, "Content-Type": "application/json" } });

/** Serveur du jeu d'après le premier chiffre de l'UID. */
function serveurDe(uid: string): string {
  return { "6": "prod_official_usa", "7": "prod_official_eur", "8": "prod_official_asia", "9": "prod_official_cht" }[uid[0]] ??
    "prod_official_eur";
}

async function ds(): Promise<string> {
  const t = Math.floor(Date.now() / 1000);
  const r = Array.from({ length: 6 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
  const h = await stdCrypto.subtle.digest("MD5", new TextEncoder().encode(`salt=${SEL_DS}&t=${t}&r=${r}`));
  return `${t},${r},${encodeHex(new Uint8Array(h))}`;
}

async function hoyolab(chemin: string, uid: string, ltuid: string, ltoken: string, extra: Record<string, string> = {}) {
  const params = new URLSearchParams({ server: serveurDe(uid), role_id: uid, ...extra });
  const r = await fetch(`${API}/${chemin}?${params}`, {
    headers: {
      DS: await ds(),
      "x-rpc-app_version": "1.5.0",
      "x-rpc-client_type": "5",
      "x-rpc-language": "fr-fr",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      Origin: "https://act.hoyolab.com",
      Referer: "https://act.hoyolab.com/",
      Cookie: `ltuid_v2=${ltuid}; ltoken_v2=${ltoken}`,
    },
  });
  const corps = await r.json().catch(() => null);
  if (!corps) throw new Error(`HoYoLAB a répondu ${r.status} sans JSON.`);
  if (corps.retcode !== 0) {
    const e = new Error(`HoYoLAB : ${corps.message} (code ${corps.retcode})`);
    (e as Error & { retcode?: number }).retcode = corps.retcode;
    throw e;
  }
  return corps.data;
}

/**
 * Calculateur d'amélioration HoYoLAB : trois lectures fixes, les mêmes que l'extension (extension/fond.js). Le site ne choisit jamais l'adresse.
 * L'analyse des reliques est une tâche : le site redemande avec le même `job` jusqu'à JobStatusFinished.
 */
type Demande = { quoi?: string; perso?: unknown; equipe?: unknown; job?: unknown };
async function calculateur({ quoi, perso, equipe, job }: Demande, ltuid: string, ltoken: string) {
  const id = (x: unknown) => /^\d{4}$/.test(String(x));
  let chemin = "avatar/list", params: Record<string, string> = {}, corps: unknown = null;
  if (quoi === "detail" && id(perso)) { chemin = "calc/avatar/detail"; params = { item_id: String(perso), change_target_level: "0" }; }
  else if (quoi === "reliques" && id(perso) && Array.isArray(equipe) && equipe.length <= 3 && equipe.every(id) && (!job || (typeof job === "string" && job.length < 200))) {
    chemin = "eruditewuu/recommend/relic";
    corps = { main_avatar: String(perso), teammates: equipe.map(String), no_grab_avatar_list: [], recommend_team: false, only_team_prompt: false, ...(job ? { job_id: job } : {}) };
  } else if (quoi !== "liste") throw new Error("Demande non autorisée.");
  const r = await fetch(`https://sg-act-public-api.hoyolab.com/event/rpgcultivate/${chemin}?${new URLSearchParams({ ...params, game: "hkrpg", lang: "fr-fr" })}`, {
    headers: {
      "x-rpc-lang": "fr-fr", Origin: "https://act.hoyolab.com", Referer: "https://act.hoyolab.com/", Cookie: `ltuid_v2=${ltuid}; ltoken_v2=${ltoken}`,
      ...(corps ? { "Content-Type": "application/json" } : {}),
    },
    ...(corps ? { method: "POST", body: JSON.stringify(corps) } : {}),
  });
  const j = await r.json().catch(() => null);
  if (!j || j.retcode !== 0) throw new Error(j ? `HoYoLAB : ${j.message} (code ${j.retcode})` : `HoYoLAB a répondu ${r.status} sans JSON.`);
  return j.data;
}

/** Compte Star Rail du compte HoYoLAB (fiche de jeu : game_id 6 = Honkai: Star Rail) : UID, pseudo, niveau. */
async function carteStarRail(ltuid: string, ltoken: string, uid = ""): Promise<{ uid: string; pseudo: string; niveau: number | null }> {
  const r = await fetch(`https://bbs-api-os.hoyolab.com/game_record/card/wapi/getGameRecordCard?uid=${ltuid}`, {
    headers: {
      DS: await ds(), "x-rpc-app_version": "1.5.0", "x-rpc-client_type": "5", "x-rpc-language": "fr-fr",
      Origin: "https://act.hoyolab.com", Referer: "https://act.hoyolab.com/", Cookie: `ltuid_v2=${ltuid}; ltoken_v2=${ltoken}`,
    },
  });
  const corps = await r.json().catch(() => null);
  if (!corps || corps.retcode !== 0) throw new Error(`HoYoLAB : ${corps ? `${corps.message} (code ${corps.retcode})` : r.status}`);
  const comptes = (corps.data?.list ?? []).filter((x: { game_id: number }) => x.game_id === 6);
  const jeu = comptes.find((x: { game_role_id: string }) => String(x.game_role_id) === uid) ?? comptes[0];
  if (!jeu) throw new Error("Aucun compte Honkai: Star Rail sur ce compte HoYoLAB (ou fiche de jeu masquée).");
  return { uid: String(jeu.game_role_id), pseudo: String(jeu.nickname ?? ""), niveau: Number(jeu.level) || null };
}

/* ----------------------------- chiffrement des cookies ----------------------------- */

async function cle(): Promise<CryptoKey> {
  const brut = Deno.env.get("HOYO_CLE");
  if (!brut || brut.length < 32) throw new Error("Secret HOYO_CLE manquant (32 caractères au moins).");
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(brut));
  return crypto.subtle.importKey("raw", h, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const deb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function chiffrer(texte: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cle(), new TextEncoder().encode(texte)));
  return `${b64(iv)}.${b64(c)}`;
}
async function dechiffrer(s: string): Promise<string> {
  const [iv, c] = s.split(".");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: deb64(iv) }, await cle(), deb64(c)));
}

/* ------------------------------------- requête ------------------------------------- */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    // Qui appelle : le jeton de session du joueur (vérifié par Supabase).
    const auth = req.headers.get("Authorization") ?? "";
    const publique = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u, error: eu } = await publique.auth.getUser();
    if (eu || !u.user) return json({ erreur: "Connecte-toi d'abord." }, 401);
    const moi = u.user.id;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const corps = await req.json().catch(() => ({}));
    const action = corps.action;

    if (action === "etat") {
      const { data } = await admin.from("hoyolab_liens").select("uid, serveur, maj").eq("user_id", moi).maybeSingle();
      return json({ lie: Boolean(data), ...(data ?? {}) });
    }

    if (action === "delier") {
      await admin.from("hoyolab_liens").delete().eq("user_id", moi);
      return json({ lie: false });
    }

    if (action === "lier") {
      let uid = String(corps.uid ?? "").trim();
      const ltuid = String(corps.ltuid_v2 ?? "").trim();
      const ltoken = String(corps.ltoken_v2 ?? "").trim();
      if (!ltuid || !ltoken) return json({ erreur: "ltuid_v2 et ltoken_v2 sont nécessaires." }, 400);
      // Fiche de jeu : vérifie les cookies et donne UID (si absent), pseudo et niveau du compte Star Rail.
      const carte = await carteStarRail(ltuid, ltoken, uid);
      uid = carte.uid;
      const { error } = await admin.from("hoyolab_liens").upsert({
        user_id: moi, uid, serveur: serveurDe(uid), ltuid_v2: await chiffrer(ltuid), ltoken_v2: await chiffrer(ltoken), maj: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      return json({ lie: true, uid, serveur: serveurDe(uid), pseudo: carte.pseudo, niveau: carte.niveau });
    }

    if (action === "lire" || action === "calculateur") {
      const autre = /^\d{9}$/.test(String(corps.uid ?? "")) ? String(corps.uid) : "";
      if (autre) { // profil public d'un autre joueur : essai réservé à l'admin
        const { data: a } = await admin.from("admins").select("user_id").eq("user_id", moi).maybeSingle();
        if (!a) return json({ erreur: "Réservé à l'admin." }, 403);
      }
      const chemin = CHEMINS[corps.quoi];
      if (action === "lire" && !chemin) return json({ erreur: "Donnée inconnue." }, 400);
      const { data: lien } = await admin.from("hoyolab_liens").select("uid, ltuid_v2, ltoken_v2").eq("user_id", moi).maybeSingle();
      if (!lien) return json({ erreur: "Compte HoYoLAB pas encore lié." }, 400);
      const ltuid = await dechiffrer(lien.ltuid_v2), ltoken = await dechiffrer(lien.ltoken_v2);
      if (action === "calculateur") return json({ data: await calculateur(corps, ltuid, ltoken) });
      const extra: Record<string, string> = corps.quoi === "persos" ? { need_wiki: "true" }
        : ["chaos", "fiction", "ombre"].includes(corps.quoi) ? { schedule_type: corps.ancien ? "2" : "1", need_all: "true" }
        // Arbitrage (API changée en 2026-04, genshin.py) : 1 = saison en cours, 3 = les trois dernières.
        : corps.quoi === "arbitrage" ? { schedule_type: corps.ancien ? "3" : "1" }
        : {};
      const data = await hoyolab(chemin, autre || lien.uid, ltuid, ltoken, extra);
      return json({ data });
    }

    return json({ erreur: "Action inconnue." }, 400);
  } catch (e) {
    const err = e as Error & { retcode?: number };
    return json({ erreur: err.message, retcode: err.retcode ?? null }, 502);
  }
});
