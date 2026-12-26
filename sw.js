/**
 * sw.js — cache hors ligne.
 *
 * Deux régimes, et un seul critère : « servir une version périmée, est-ce grave ? »
 *
 *   Coquille (html, css, js) et data/   RÉSEAU D'ABORD.
 *       Le site se met à jour par un simple `git push`, sans build : servir du
 *       code périmé figerait le site. Le compte (data/compte.json) aussi : une
 *       version d'hier ferait réapparaître des modifs annulées. Le cache ne sert
 *       qu'en dernier recours, hors ligne.
 *
 *   Le reste du même site (icônes)       CACHE D'ABORD.
 *
 * Jamais interceptés : l'API GitHub (une écriture part ou échoue franchement),
 * l'API Mihomo (l'import doit lire la vitrine du moment) et version.json (c'est
 * lui qui dit si une mise à jour existe : une copie en cache mentirait).
 *
 * Mise à jour : un nouveau sw.js s'installe en arrière-plan puis ATTEND. Le site
 * affiche un bandeau ; « Mettre à jour » envoie SKIP_WAITING, ce worker prend la
 * main, supprime les anciens caches et la page se recharge (core/maj.js).
 * VERSION suit APP_VERSION (config.js) : npm test vérifie qu'ils concordent.
 */

const VERSION = "funkyllrail-1.188.0";
const CACHE = `${VERSION}-site`;
/** Images (assets/img/) : cache à part, gardé d'une version à l'autre (elles ne changent pas de contenu). */
const CACHE_IMAGES = "funkyllrail-images-3"; // +1 quand une image change de contenu sans changer de nom

const COQUILLE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./data/en/ui.json",
  "./data/en/noms.json",
  "./assets/css/style.css",
  "./assets/css/menus.css",
  "./assets/fonts/figtree-latin-wght-normal.woff2",
  "./assets/img/favicon.svg",
  "./assets/img/icon-192.png",
  "./data/compte.json",
  "./data/boss/as-4.7-noeud2.json",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Les modules listés en `modulepreload` dans index.html : une seule liste à tenir.
      let modules = [];
      try {
        const html = await (await fetch("./index.html", { cache: "no-cache" })).text();
        modules = [...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => `./${m[1]}`);
      } catch {
        /* hors ligne à l'installation : on prendra au vol */
      }
      modules.push("./assets/js/domain/sim/worker.js");
      await Promise.allSettled([...COQUILLE, ...modules].map((u) => cache.add(new Request(u, { cache: "no-cache" }))));
      // Pas de skipWaiting ici : c'est l'utilisateur qui choisit le moment.
      // (Première installation : aucun ancien worker, celui-ci s'active seul.)
    })()
  );
});

self.addEventListener("message", (e) => {
  const m = e.data || {};
  if (m.type === "SKIP_WAITING") self.skipWaiting();
  else if (m.type === "CACHE") e.ports?.[0]?.postMessage({ cache: CACHE, version: VERSION });
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (!k.startsWith(VERSION) && k !== CACHE_IMAGES) await caches.delete(k);
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // GitHub, Mihomo : jamais en cache
  if (url.pathname.endsWith("/version.json")) return; // toujours le réseau
  const reseauDabord = /\.(html|js|css|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/");
  e.respondWith(reseauDabord ? reseau(req) : cacheDabord(req, url.pathname.includes("/assets/img/") ? CACHE_IMAGES : CACHE));
});

async function reseau(req) {
  const cache = await caches.open(CACHE);
  try {
    const r = await fetch(req, { cache: "no-cache" });
    if (r.ok) cache.put(req, r.clone());
    // Erreur de l'hébergeur (5xx) : la dernière copie connue plutôt que l'erreur.
    if (r.status >= 500) { const c = await cache.match(req, { ignoreSearch: true }); if (c) return c; }
    return r;
  } catch {
    const c = await cache.match(req, { ignoreSearch: true });
    if (c) return c;
    throw new Error("hors ligne et absent du cache");
  }
}

async function cacheDabord(req, nom = CACHE) {
  const cache = await caches.open(nom);
  const c = await cache.match(req);
  if (c) return c;
  const r = await fetch(req);
  if (r.ok) cache.put(req, r.clone());
  return r;
}
