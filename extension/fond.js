// Layrical — script de fond de l'extension.
// Seul rôle : à la demande du site Layrical (via pont.js), lire les deux cookies HoYoLAB du joueur
// (ltuid_v2, ltoken_v2) et les envoyer, avec le jeton de session Layrical du joueur, à la fonction Supabase
// qui les chiffre. Les cookies ne sont jamais donnés à la page ni gardés par l'extension.

const api = globalThis.browser ?? globalThis.chrome;
const FONCTION = "https://puikvqesbkcsvawskeyo.supabase.co/functions/v1/clever-function";
const CLE_PUBLIQUE = "sb_publishable_DsT3KC5LydMq0oJnbjKyrw_qaJLS732";

async function cookie(nom) {
  for (const url of ["https://www.hoyolab.com/", "https://hoyolab.com/", "https://act.hoyolab.com/"]) {
    const c = await api.cookies.get({ url, name: nom });
    if (c && c.value) return c.value;
  }
  return null;
}

async function lier({ jeton, uid }) {
  const ltuid = await cookie("ltuid_v2");
  const ltoken = await cookie("ltoken_v2");
  if (!ltuid || !ltoken) {
    return { ok: false, erreur: "Pas de session HoYoLAB dans ce navigateur : connecte-toi sur www.hoyolab.com, puis réessaie." };
  }
  const r = await fetch(FONCTION, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${jeton}`, apikey: CLE_PUBLIQUE },
    body: JSON.stringify({ action: "lier", uid: uid || "", ltuid_v2: ltuid, ltoken_v2: ltoken }),
  });
  const corps = await r.json().catch(() => ({}));
  if (!r.ok || corps.erreur) return { ok: false, erreur: corps.erreur || `La fonction a répondu ${r.status}.` };
  return { ok: true, ...corps };
}

api.runtime.onMessage.addListener((msg, envoyeur, repondre) => {
  // Uniquement depuis le pont injecté dans le site Layrical (pas d'autre page, pas d'autre extension).
  if (!envoyeur.url || !envoyeur.url.startsWith("https://funkyll7.github.io/starrail-tracker/")) return false;
  if (msg && msg.type === "lier" && typeof msg.jeton === "string") {
    lier(msg).then(repondre, (e) => repondre({ ok: false, erreur: e.message }));
    return true; // réponse asynchrone
  }
  // Historique des vœux (1.1.0) : lire une page de l'API HoYoverse pour le site (pas de CORS côté page).
  if (msg && msg.type === "voeux" && typeof msg.url === "string") {
    let u;
    try { u = new URL(msg.url); } catch { repondre({ ok: false, erreur: "Lien invalide." }); return false; }
    if (!/^(public-operation-hkrpg(-sg)?\.(hoyoverse|mihoyo)\.com)$/.test(u.hostname) || !/\/gacha_record\/api\/get(Ld)?GachaLog$/.test(u.pathname)) {
      repondre({ ok: false, erreur: "Adresse non autorisée." }); return false;
    }
    fetch(u.toString(), { credentials: "omit" }).then((r) => r.json()).then((j) => repondre({ ok: true, json: j }), (e) => repondre({ ok: false, erreur: e.message }));
    return true;
  }
  if (msg && msg.type === "etat") {
    Promise.all([cookie("ltuid_v2"), cookie("ltoken_v2")]).then(([a, b]) => repondre({ ok: true, sessionHoyolab: Boolean(a && b) }));
    return true;
  }
  return false;
});
