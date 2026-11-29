/**
 * sync.js — écrire data/compte.json directement dans le dépôt GitHub.
 *
 * Même principe que Funkylldex : le site reste 100 % statique, c'est le
 * navigateur qui parle à l'API GitHub avec un jeton à portée réduite (droit
 * « Contents: read & write » sur CE dépôt seulement), collé une fois et gardé
 * dans le localStorage de ce navigateur. « Oublier » l'efface.
 *
 * Prudence :
 *   - on relit TOUJOURS le fichier (et son sha) avant la première écriture, et
 *     on FUSIONNE ce qu'on y trouve : un autre appareil a pu écrire entre-temps ;
 *   - en cas de conflit (409/422), on relit, on fusionne et on retente une fois ;
 *   - hors ligne, rien n'est perdu : tout reste dans le navigateur et part au
 *     retour du réseau.
 */

import { CONFIG } from "../config.js";

const API = "https://api.github.com";
const KEEPALIVE_MAX = 60 * 1024;

export class GitHubSync {
  constructor(compte) {
    this.compte = compte;
    this.repo = { ...CONFIG.github };
    this.token = lireJeton();
    this.sha = null;
    this.etat = { statut: this.token ? "idle" : "off", message: "" };
    this.ecouteurs = new Set();
    this.minuteur = null;
    this.depuis = null;
    this.enVol = null;
  }

  abonner(fn) {
    this.ecouteurs.add(fn);
    fn(this.etat);
    return () => this.ecouteurs.delete(fn);
  }

  emettre(statut, message = "") {
    this.etat = { statut, message, a: new Date() };
    for (const fn of this.ecouteurs) fn(this.etat);
  }

  get configure() {
    return Boolean(this.token && this.repo.owner && this.repo.repo);
  }

  /* ------------------------------- jeton ------------------------------- */

  async connecter(token) {
    this.token = String(token || "").trim();
    if (!this.token) throw new Error("Jeton vide.");
    this.emettre("busy", "Vérification du jeton…");
    try {
      const distant = await this.lireDistant();
      this.compte.adopter(distant);
    } catch (e) {
      this.token = "";
      this.emettre("error", e.message);
      throw e;
    }
    ecrireJeton(this.token);
    this.emettre("ok", "Connecté au dépôt.");
    if (this.compte.sale) await this.envoyer("modifications faites avant la connexion");
  }

  oublier() {
    this.token = "";
    this.sha = null;
    effacerJeton();
    this.emettre("off", "");
  }

  /* ------------------------------ lecture ------------------------------ */

  url(chemin = this.repo.path) {
    const { owner, repo } = this.repo;
    return `${API}/repos/${owner}/${repo}/contents/${chemin}`;
  }

  async appel(url, options = {}) {
    const r = await fetch(url, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
    if (r.ok) return r.status === 204 ? null : r.json();
    const detail = await r.json().catch(() => ({}));
    const e = new Error(decrire(r.status, detail.message));
    e.statut = r.status;
    throw e;
  }

  async lireDistant() {
    const data = await this.appel(`${this.url()}?ref=${encodeURIComponent(this.repo.branch)}`, { cache: "no-store" });
    this.sha = data.sha;
    return JSON.parse(decoder(data.content));
  }

  /** Relit le dépôt et absorbe ce qui a été modifié ailleurs. */
  async relire() {
    if (!this.configure || this.enVol) return false;
    const sha = this.sha;
    const distant = await this.lireDistant();
    if (sha && sha === this.sha) return false;
    const change = this.compte.adopter(distant);
    if (change) this.emettre("ok", "Mis à jour depuis le dépôt.");
    return change;
  }

  /* ------------------------------ écriture ----------------------------- */

  planifier(raison) {
    if (!this.configure) return;
    clearTimeout(this.minuteur);
    this.emettre("pending", "Modification en attente…");
    if (this.depuis === null) this.depuis = Date.now();
    const attendu = Date.now() - this.depuis;
    const delai = Math.max(0, Math.min(this.repo.delayMs, this.repo.maxDelayMs - attendu));
    this.minuteur = setTimeout(() => this.envoyer(raison).catch(() => {}), delai);
  }

  envoyer(raison = "mise à jour depuis le site", keepalive = false) {
    if (!this.configure) return Promise.reject(new Error("Aucun jeton enregistré."));
    clearTimeout(this.minuteur);
    if (this.enVol) return this.enVol;
    this.depuis = null;
    this.enVol = this.ecrire(raison, true, keepalive).finally(() => {
      this.enVol = null;
    });
    return this.enVol;
  }

  async ecrire(raison, retenter, keepalive) {
    this.emettre("busy", "Enregistrement sur GitHub…");
    try {
      if (!this.sha) this.compte.adopter(await this.lireDistant());
      const payload = this.compte.versExport("site starrail-tracker");
      const corps = JSON.stringify({
        message: `Compte : ${raison}`,
        content: encoder(`${JSON.stringify(payload, null, 1)}\n`),
        branch: this.repo.branch,
        sha: this.sha,
      });
      const data = await this.appel(this.url(), {
        method: "PUT",
        body: corps,
        keepalive: keepalive && new TextEncoder().encode(corps).length <= KEEPALIVE_MAX,
      });
      this.sha = data.content && data.content.sha;
      // Une modification faite PENDANT l'envoi n'est pas dans `payload` : on
      // ne marque propre que si rien n'a bougé depuis.
      if (JSON.stringify(this.compte.versExport("site starrail-tracker")) === JSON.stringify(payload)) {
        this.compte.marquerPropre();
        this.emettre("ok", "Enregistré dans le dépôt.");
      } else {
        this.planifier("suite de l'enregistrement");
      }
      return data;
    } catch (e) {
      if (retenter && (e.statut === 409 || e.statut === 422)) {
        this.emettre("busy", "Fusion avec le dépôt…");
        this.compte.adopter(await this.lireDistant());
        return this.ecrire(raison, false, false);
      }
      if (horsLigne(e)) {
        this.emettre("attente", "Hors ligne — envoi dès le retour du réseau.");
        return null;
      }
      this.emettre("error", e.message);
      throw e;
    }
  }

  /* ------------------------- import UID via Actions ------------------------- */

  /** Lance le workflow « Import UID » (le jeton doit avoir le droit Actions: write). */
  async lancerImport(uid) {
    const { owner, repo, branch, workflowImport } = this.repo;
    await this.appel(`${API}/repos/${owner}/${repo}/actions/workflows/${workflowImport}/dispatches`, {
      method: "POST",
      body: JSON.stringify({ ref: branch, inputs: { uid: String(uid) } }),
    });
  }

  /** Relit data/import/mihomo-{uid}.json (par l'API si jeton, sinon par le site). */
  async lireImport(uid) {
    const chemin = `data/import/mihomo-${uid}.json`;
    if (this.configure) {
      const data = await this.appel(`${this.url(chemin)}?ref=${encodeURIComponent(this.repo.branch)}`, { cache: "no-store" });
      return { json: JSON.parse(decoder(data.content)), date: null };
    }
    const r = await fetch(chemin, { cache: "no-cache" });
    if (!r.ok) throw new Error("Aucun import GitHub pour cet UID (lance d'abord le workflow).");
    return { json: await r.json(), date: r.headers.get("last-modified") };
  }
}

/* --------------------------------- outils -------------------------------- */

function lireJeton() {
  try {
    return localStorage.getItem(CONFIG.storage.token) || "";
  } catch {
    return "";
  }
}
function ecrireJeton(t) {
  try {
    localStorage.setItem(CONFIG.storage.token, t);
  } catch {
    /* stockage bloqué : il faudra recoller le jeton */
  }
}
function effacerJeton() {
  try {
    localStorage.removeItem(CONFIG.storage.token);
  } catch {
    /* rien */
  }
}

function horsLigne(e) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return e instanceof TypeError;
}

function decrire(statut, message) {
  if (statut === 401) return "Jeton refusé : invalide ou expiré.";
  if (statut === 403) return "Accès refusé : le jeton n'a pas ce droit sur ce dépôt.";
  if (statut === 404) return "Introuvable : vérifie le dépôt, la branche et le chemin (ou le droit du jeton).";
  if (statut === 409 || statut === 422) return "Conflit : le fichier a changé dans le dépôt.";
  return message ? `GitHub a répondu : ${message}` : `GitHub a répondu ${statut}.`;
}

function encoder(texte) {
  const octets = new TextEncoder().encode(texte);
  let bin = "";
  for (const o of octets) bin += String.fromCharCode(o);
  return btoa(bin);
}

function decoder(b64) {
  const bin = atob(String(b64 || "").replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
