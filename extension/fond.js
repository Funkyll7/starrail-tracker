// Layrical — script de fond de l'extension.
// Seul rôle : à la demande du site Layrical (via pont.js), lire les deux cookies HoYoLAB du joueur
// (ltuid_v2, ltoken_v2) et les envoyer, avec le jeton de session Layrical du joueur, à la fonction Supabase
// qui les chiffre. Les cookies ne sont jamais donnés à la page ni gardés par l'extension.
// Pendant un import, elle lit aussi le calculateur d'amélioration HoYoLAB du joueur (Voies du Pionnier et de March 7th) pour la page.

const api = globalThis.browser ?? globalThis.chrome;
const FONCTION = "https://puikvqesbkcsvawskeyo.supabase.co/functions/v1/clever-function";
const CLE_PUBLIQUE = "sb_publishable_DsT3KC5LydMq0oJnbjKyrw_qaJLS732";

/**
 * Session de l'onglet qui demande : fenêtre privée et conteneurs Firefox ont chacun leurs cookies. Sans cela, on lirait
 * la session de la fenêtre normale et on lierait le mauvais compte.
 */
async function magasin(onglet) {
  if (!onglet) return undefined;
  if (onglet.cookieStoreId) return onglet.cookieStoreId;
  const m = (await api.cookies.getAllCookieStores()).find((x) => (x.tabIds || []).includes(onglet.id));
  if (!m && onglet.incognito) throw new Error("Session de la fenêtre privée illisible : réessaie dans une fenêtre normale.");
  return m && m.id;
}

async function cookie(nom, storeId) {
  for (const url of ["https://www.hoyolab.com/", "https://hoyolab.com/", "https://act.hoyolab.com/"]) {
    const c = await api.cookies.get({ url, name: nom, ...(storeId ? { storeId } : {}) });
    if (c && c.value) return c.value;
  }
  return null;
}

async function lier({ jeton, uid }, onglet) {
  const storeId = await magasin(onglet);
  const ltuid = await cookie("ltuid_v2", storeId);
  const ltoken = await cookie("ltoken_v2", storeId);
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

/**
 * Calculateur d'amélioration HoYoLAB (1.3.0) : trois lectures fixes, avec la session du navigateur. La page ne choisit jamais l'adresse.
 * L'analyse des reliques est une tâche : on redemande avec le même `job` jusqu'à JobStatusFinished. Rien n'est enregistré chez HoYoLAB.
 */
const CALCULATEUR = "https://sg-act-public-api.hoyolab.com/event/rpgcultivate";
const PAGE_CALCULATEUR = "https://act.hoyolab.com/sr/event/cultivation-tool/index.html?game_biz=hkrpg_global&hyl_auth_required=true&hyl_hide_status_bar=true&hyl_landscape=true&hyl_presentation_style=fullscreen&mode=fullscreen&win_mode=fullscreen&lang=en-us&bbs_theme=dark&bbs_theme_device=1#/tools/suggestion";

/**
 * Liste des personnages (1.3.1). Le calculateur a sa propre session, créée quand sa page s'ouvre dans le navigateur : si elle manque, on ouvre
 * cette page dans un onglet en arrière-plan, on attend la session, puis on referme l'onglet. Sans résultat, la première réponse est rendue et le site donne le lien.
 */
async function liste(demande, onglet) {
  const fin = Date.now() + 15000; // le site n'attend que 20 s
  const rep = await calculateur(demande, onglet);
  if (rep.json.is_login || !(await cookie("ltuid_v2", await magasin(onglet)))) return rep;
  const page = await api.tabs.create({ url: PAGE_CALCULATEUR, active: false, ...(onglet ? { windowId: onglet.windowId } : {}) });
  try {
    while (Date.now() < fin) {
      await new Promise((r) => setTimeout(r, 1500));
      const r = await calculateur(demande, onglet).catch(() => null);
      if (r && r.json.is_login && (r.json.avatars || []).some((a) => a.is_own)) return r;
    }
    return rep;
  } finally { await api.tabs.remove(page.id).catch(() => {}); } // déjà fermé par le joueur
}

async function calculateur({ quoi, perso, equipe, job }, onglet) {
  if (onglet && (onglet.incognito || (onglet.cookieStoreId && onglet.cookieStoreId !== "firefox-default"))) throw new Error("Réessaie dans une fenêtre normale.");
  const id = (x) => /^\d{4}$/.test(String(x));
  let chemin = "/avatar/list", params = {}, corps = null;
  if (quoi === "detail" && id(perso)) { chemin = "/calc/avatar/detail"; params = { item_id: String(perso), change_target_level: "0" }; }
  else if (quoi === "reliques" && id(perso) && Array.isArray(equipe) && equipe.length <= 3 && equipe.every(id) && (!job || (typeof job === "string" && job.length < 200))) {
    chemin = "/eruditewuu/recommend/relic";
    corps = { main_avatar: String(perso), teammates: equipe.map(String), no_grab_avatar_list: [], recommend_team: false, only_team_prompt: false, ...(job ? { job_id: job } : {}) };
  } else if (quoi !== "liste") throw new Error("Demande non autorisée.");
  const r = await fetch(`${CALCULATEUR}${chemin}?${new URLSearchParams({ ...params, game: "hkrpg", lang: "fr-fr" })}`, {
    credentials: "include",
    headers: { "x-rpc-lang": "fr-fr", ...(corps ? { "Content-Type": "application/json" } : {}) },
    ...(corps ? { method: "POST", body: JSON.stringify(corps) } : {}),
  });
  const j = await r.json().catch(() => null);
  if (!j || j.retcode !== 0) throw new Error(j && j.message ? j.message : `HoYoLAB a répondu ${r.status}.`);
  return { ok: true, json: j.data };
}

api.runtime.onMessage.addListener((msg, envoyeur, repondre) => {
  // Uniquement depuis le pont injecté dans le site Layrical (pas d'autre page, pas d'autre extension).
  if (!envoyeur.url || !envoyeur.url.startsWith("https://funkyll7.github.io/starrail-tracker/")) return false;
  if (msg && msg.type === "lier" && typeof msg.jeton === "string") {
    lier(msg, envoyeur.tab).then(repondre, (e) => repondre({ ok: false, erreur: e.message }));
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
  if (msg && msg.type === "calculateur") {
    (msg.quoi === "liste" ? liste : calculateur)(msg, envoyeur.tab).then(repondre, (e) => repondre({ ok: false, erreur: e.message }));
    return true;
  }
  if (msg && msg.type === "etat") {
    magasin(envoyeur.tab).then((id) => Promise.all([cookie("ltuid_v2", id), cookie("ltoken_v2", id)]))
      .then(([a, b]) => repondre({ ok: true, sessionHoyolab: Boolean(a && b) }), (e) => repondre({ ok: false, erreur: e.message }));
    return true;
  }
  return false;
});
