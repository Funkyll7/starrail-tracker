// Layrical — pont entre le site et l'extension (injecté seulement sur funkyll7.github.io/starrail-tracker/).
// Le site envoie window.postMessage({ source: "layrical-site", id, type, ... }) ; le pont transmet au script de
// fond et renvoie { source: "layrical-ext", id, ...réponse }. Il signale sa présence par data-layrical-ext.

const api = globalThis.browser ?? globalThis.chrome;
document.documentElement.dataset.layricalExt = api.runtime.getManifest().version;

window.addEventListener("message", (ev) => {
  if (ev.source !== window || ev.origin !== location.origin) return;
  const m = ev.data;
  if (!m || m.source !== "layrical-site" || !m.id) return;
  const repondre = (r) => window.postMessage({ source: "layrical-ext", id: m.id, ...(r || { ok: false, erreur: "Pas de réponse de l'extension." }) }, location.origin);
  try {
    const p = api.runtime.sendMessage({ type: m.type, jeton: m.jeton, uid: m.uid, url: m.url, quoi: m.quoi, perso: m.perso, equipe: m.equipe, job: m.job });
    if (p && typeof p.then === "function") p.then(repondre, (e) => repondre({ ok: false, erreur: e.message }));
  } catch (e) {
    repondre({ ok: false, erreur: e.message });
  }
});
