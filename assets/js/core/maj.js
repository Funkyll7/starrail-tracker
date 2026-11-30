/**
 * maj.js — savoir qu'une nouvelle version est en ligne, et la prendre.
 *
 * Deux signaux, l'un ou l'autre suffit :
 *   1. version.json (lu sans cache) annonce une version plus récente que
 *      APP_VERSION, celle du code qui tourne dans l'onglet ;
 *   2. le service worker a trouvé un sw.js différent et en attend un nouveau
 *      (état `waiting`).
 *
 * Mettre à jour = activer le service worker en attente (SKIP_WAITING), vider
 * les anciens caches, puis recharger la page. Sans service worker (http,
 * navigation privée), on vide ce qu'on peut et on recharge.
 *
 * Rien n'est jamais imposé : un bandeau propose, l'utilisateur choisit le moment
 * (une simulation peut être en cours). Le compte n'est pas touché : il vit dans
 * localStorage et sur le dépôt, pas dans le cache du site.
 */

import { APP_VERSION, CONFIG } from "../config.js";

/** -1, 0, 1 en comparant « 1.15.0 » et « 1.9.2 » chiffre par chiffre. */
export function comparerVersions(a, b) {
  const pa = String(a).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b).split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Contenu de version.json en ligne, ou null hors ligne. */
export async function lireVersionDistante() {
  try {
    const r = await fetch(`${CONFIG.version}?_=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    const v = await r.json();
    return v && typeof v.version === "string" ? v : null;
  } catch {
    return null;
  }
}

/** Notes des versions comprises entre `depuis` (exclue) et `jusqua` (incluse). */
export function notesEntre(info, depuis, jusqua = info?.version) {
  const hist = Array.isArray(info?.historique) ? info.historique : [{ version: info?.version, date: info?.date, notes: info?.notes || [] }];
  return hist.filter((e) => e?.version && (!depuis || comparerVersions(e.version, depuis) > 0) && comparerVersions(e.version, jusqua) <= 0);
}

export class MiseAJour {
  constructor() {
    this.distante = null; // dernier version.json lu
    this.enregistrement = null; // ServiceWorkerRegistration
    this.swEnAttente = false;
    this.ecouteurs = new Set();
    this.enCours = false;
  }

  /** Une mise à jour est-elle disponible (par l'un ou l'autre signal) ? */
  get disponible() {
    return this.swEnAttente || (this.distante && comparerVersions(this.distante.version, APP_VERSION) > 0);
  }

  get versionDistante() {
    return this.distante?.version || null;
  }

  surChangement(fn) {
    this.ecouteurs.add(fn);
    return () => this.ecouteurs.delete(fn);
  }

  prevenir() {
    for (const fn of this.ecouteurs) {
      try {
        fn(this);
      } catch {
        /* un écouteur cassé ne bloque pas les autres */
      }
    }
  }

  /** Enregistre le service worker et lance les vérifications automatiques. */
  async demarrer() {
    // `?v=` ne sert qu'à contourner le cache HTTP au rechargement : on l'efface de l'adresse.
    try {
      const u = new URL(location.href);
      if (u.searchParams.has("v")) {
        u.searchParams.delete("v");
        history.replaceState(history.state, "", u.toString());
      }
    } catch {
      /* rien */
    }
    // https (GitHub Pages) ou localhost : les seuls contextes où un service worker est permis.
    if ("serviceWorker" in navigator && globalThis.isSecureContext && /^https?:$/.test(location.protocol)) {
      try {
        const reg = await navigator.serviceWorker.register("sw.js");
        this.suivre(reg);
      } catch {
        /* pas de service worker : version.json suffit */
      }
    }
    await this.verifier();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.verifier();
    });
    window.addEventListener("online", () => this.verifier());
    setInterval(() => this.verifier(), CONFIG.majIntervalleMs);
  }

  suivre(reg) {
    this.enregistrement = reg;
    const regarder = (w) => {
      if (!w) return;
      const maj = () => {
        // `installed` avec un contrôleur déjà là = une NOUVELLE version attend.
        if (w.state === "installed" && navigator.serviceWorker.controller) {
          this.swEnAttente = true;
          this.prevenir();
        }
      };
      maj();
      w.addEventListener("statechange", maj);
    };
    regarder(reg.waiting);
    regarder(reg.installing);
    reg.addEventListener("updatefound", () => regarder(reg.installing));
  }

  /** Relit version.json et demande au navigateur de revérifier sw.js. */
  async verifier() {
    const avant = this.disponible;
    const v = await lireVersionDistante();
    if (v) this.distante = v;
    try {
      await this.enregistrement?.update();
    } catch {
      /* hors ligne */
    }
    if (this.disponible !== avant || v) this.prevenir();
    return this.disponible;
  }

  /** Active la nouvelle version et recharge. */
  async appliquer() {
    if (this.enCours) return;
    this.enCours = true;
    const recharger = () => {
      const u = new URL(location.href);
      u.searchParams.set("v", this.versionDistante || Date.now());
      location.replace(u.toString());
    };
    try {
      const reg = this.enregistrement || (await navigator.serviceWorker?.getRegistration?.());
      if (reg) {
        try {
          await reg.update();
        } catch {
          /* on fait avec ce qu'on a */
        }
        const attente = reg.waiting || (await attendreAttente(reg, 8000));
        if (attente) {
          const pris = new Promise((ok) => navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true }));
          attente.postMessage({ type: "SKIP_WAITING" });
          await Promise.race([pris, pause(5000)]);
        }
      }
      // Anciens caches : le nouveau service worker les supprime à l'activation,
      // mais sans lui (ou s'il n'a pas changé) on repart d'une page propre.
      if (globalThis.caches) {
        const garder = reg?.active ? await cacheActuel() : null;
        for (const k of await caches.keys()) if (k !== garder) await caches.delete(k);
      }
    } finally {
      recharger();
    }
  }
}

function pause(ms) {
  return new Promise((ok) => setTimeout(ok, ms));
}

/** Attend qu'un service worker en cours d'installation passe en attente. */
function attendreAttente(reg, ms) {
  return new Promise((ok) => {
    const w = reg.installing;
    if (!w) return ok(null);
    const fin = setTimeout(() => ok(reg.waiting || null), ms);
    w.addEventListener("statechange", () => {
      if (w.state === "installed" || w.state === "activated" || w.state === "redundant") {
        clearTimeout(fin);
        ok(reg.waiting || null);
      }
    });
  });
}

/** Nom du cache du service worker actif (demandé au worker lui-même). */
function cacheActuel() {
  return new Promise((ok) => {
    const sw = navigator.serviceWorker?.controller;
    if (!sw) return ok(null);
    const canal = new MessageChannel();
    const fin = setTimeout(() => ok(null), 1500);
    canal.port1.onmessage = (e) => {
      clearTimeout(fin);
      ok(e.data?.cache || null);
    };
    sw.postMessage({ type: "CACHE" }, [canal.port2]);
  });
}

export const miseAJour = new MiseAJour();
