/**
 * nuage.js — compte Layrical dans Supabase (connexion Discord ou Google).
 *
 * Projet Supabase « layrical » : table public.comptes (user_id → auth.users, data jsonb, maj),
 * règles RLS « user_id = auth.uid() » : chaque joueur ne lit et n'écrit que son propre compte.
 * La clé ci-dessous est la clé PUBLIQUE (publishable) : elle est faite pour être dans le site.
 *
 * supabase-js n'est chargé (jsDelivr) que si on se connecte ou si une session existe déjà :
 * sans connexion, le site reste 100 % local comme avant.
 *
 * Même interface que GitHubSync (abonner, configure, planifier, envoyer, relire) :
 *   - à la connexion, le compte distant est FUSIONNÉ avec le local (rien n'est perdu), puis renvoyé ;
 *     si le local appartient à un AUTRE compte Layrical, il laisse la place (Compte.prendrePour) ;
 *   - chaque modification part après un court délai ; hors ligne, tout reste dans le navigateur.
 */

export const SUPABASE = {
  url: "https://puikvqesbkcsvawskeyo.supabase.co",
  cle: "sb_publishable_DsT3KC5LydMq0oJnbjKyrw_qaJLS732",
  table: "comptes",
  /** Nom de la fonction Edge HoYoLAB dans le projet (déployée sous le nom proposé par Supabase). */
  fonctionHoyolab: "clever-function",
};
const CLE_SESSION = "sb-puikvqesbkcsvawskeyo-auth-token";
const DELAI_MS = 2500;

let client = null;
async function sb() {
  if (client) return client;
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  client = createClient(SUPABASE.url, SUPABASE.cle, { auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true } });
  return client;
}

/** Moyens de connexion. */
export const FOURNISSEURS = { discord: "Discord", google: "Google" };

let actifs = null;
/** Moyens réellement activés dans le projet Supabase (réglages publics) : un bouton non configuré ne s'affiche pas. */
export function fournisseursActifs() {
  actifs ||= fetch(`${SUPABASE.url}/auth/v1/settings`, { headers: { apikey: SUPABASE.cle } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((j) => Object.keys(FOURNISSEURS).filter((f) => f === "discord" || (j.external && j.external[f])))
    .catch(() => { actifs = null; return ["discord"]; });
  return actifs;
}

/** Une session existe-t-elle (ou revient-on de Discord ou de Google) ? Sans ça, inutile de charger supabase-js. */
export function sessionProbable() {
  try {
    if (localStorage.getItem(CLE_SESSION)) return true;
  } catch { /* stockage indisponible */ }
  return new URLSearchParams(location.search).has("code");
}

export class NuageSync {
  constructor(compte) {
    this.compte = compte;
    this.user = null;
    this.admin = false; // table public.admins (RLS : chacun ne voit que sa propre ligne)
    this.etat = { statut: "off", message: "" };
    this.ecouteurs = new Set();
    this.minuteur = null;
    this.enVol = null;
  }

  abonner(fn) {
    this.ecouteurs.add(fn);
    fn(this.etat);
    return () => this.ecouteurs.delete(fn);
  }

  emettre(statut, message = "") {
    this.etat = { statut, message, a: new Date(), user: this.user };
    for (const fn of this.ecouteurs) fn(this.etat);
  }

  get configure() {
    return Boolean(this.user);
  }

  /** Nom affiché (Discord ou Google) du joueur connecté. */
  get nom() {
    const m = (this.user && this.user.user_metadata) || {};
    return m.full_name || m.name || m.user_name || (this.user && this.user.email) || "";
  }

  /** Photo de profil (Discord ou Google) du joueur connecté (null sinon). */
  get avatar() {
    const m = (this.user && this.user.user_metadata) || {};
    return m.avatar_url || m.picture || null;
  }

  /** Au démarrage : reprend la session (ou la finit au retour de Discord ou de Google), puis fusionne le compte distant. */
  async demarrer() {
    if (!sessionProbable()) return false;
    try {
      const c = await sb();
      const { data } = await c.auth.getSession();
      // Retour de la connexion : enlever ?code=… de l'adresse (la session est déjà enregistrée).
      if (new URLSearchParams(location.search).has("code")) history.replaceState(null, "", location.pathname + location.hash);
      this.user = data.session ? data.session.user : null;
      c.auth.onAuthStateChange((_e, s) => {
        const avant = this.user && this.user.id;
        this.user = s ? s.user : null;
        if (!this.user) this.emettre("off", "");
        else if (avant !== this.user.id) this.relire().catch(() => {});
      });
      if (!this.user) { this.emettre("off", ""); return false; }
      await this.lireAdmin();
      await this.relire(true);
      return true;
    } catch (e) {
      this.emettre("error", `Connexion au compte impossible : ${e.message}`);
      return false;
    }
  }

  /** Jeton de session (pour l'extension Layrical, qui appelle la fonction HoYoLAB au nom du joueur). */
  async jeton() {
    const c = await sb();
    const { data } = await c.auth.getSession();
    return data.session ? data.session.access_token : null;
  }

  /** Appel de la fonction Edge « hoyolab » (supabase/functions/hoyolab) au nom du joueur connecté. */
  async hoyolab(corps) {
    if (!this.user) throw new Error("Connecte-toi d'abord.");
    const c = await sb();
    const { data, error } = await c.functions.invoke(SUPABASE.fonctionHoyolab, { body: corps });
    if (error) {
      // Message de la fonction (erreur HoYoLAB, lien manquant…) plutôt que le statut HTTP seul.
      let msg = error.message;
      try { const j = await error.context.json(); if (j && j.erreur) msg = j.erreur; } catch { /* corps illisible */ }
      throw new Error(msg);
    }
    if (data && data.erreur) throw new Error(data.erreur);
    return data;
  }

  /** Droits d'admin (calage, revue du simulateur) : une ligne dans public.admins pour ce compte. */
  async lireAdmin() {
    try {
      const c = await sb();
      const { data } = await c.from("admins").select("user_id").eq("user_id", this.user.id).maybeSingle();
      this.admin = Boolean(data);
    } catch { this.admin = false; }
  }

  /** Boutons « Se connecter avec … » : part chez le fournisseur et revient sur cette page. */
  async connecter(fournisseur = "discord") {
    this.emettre("busy", "Connexion…");
    const c = await sb();
    const options = { redirectTo: location.origin + location.pathname };
    // Google reprend sinon le dernier compte sans rien demander : impossible de passer d'un compte à l'autre.
    if (fournisseur === "google") options.queryParams = { prompt: "select_account" };
    const { error } = await c.auth.signInWithOAuth({ provider: fournisseur, options });
    if (error) { this.emettre("error", error.message); throw error; }
  }

  async deconnecter() {
    clearTimeout(this.minuteur);
    if (this.compte.sale && this.user) await this.envoyer("avant la déconnexion").catch(() => {});
    const c = await sb();
    await c.auth.signOut();
    this.user = null;
    this.admin = false;
    this.emettre("off", "Déconnecté : le compte reste dans ce navigateur.");
  }

  /** Lit le compte distant et le fusionne au local ; au premier passage, renvoie la fusion. */
  async relire(premiere = false) {
    if (!this.user) return false;
    const id = this.user.id;
    const c = await sb();
    const { data, error } = await c.from(SUPABASE.table).select("data, maj").eq("user_id", id).maybeSingle();
    if (error) { this.emettre("error", error.message); throw error; }
    if (!this.user || this.user.id !== id) return false; // changé de compte pendant la lecture
    const change = this.compte.prendrePour(id, data && data.data);
    // Premier passage : un compte distant vide (nouveau joueur) ou plus ancien que le local reçoit la fusion.
    if (premiere && (!data || this.compte.sale || change)) await this.envoyer("première connexion");
    else this.emettre("ok", change ? "Mis à jour depuis ton compte." : "Compte à jour.");
    return change;
  }

  /**
   * Classement des builds (supabase/classement.sql), seulement pour qui s'inscrit. L'UID n'y va jamais.
   * Rend { pseudo, photo } de l'inscription, ou null.
   */
  async inscritClassement() {
    const { data, error } = await (await sb()).from("classement_joueurs").select("*").eq("user_id", this.user.id).maybeSingle();
    if (error) throw error;
    return data;
  }
  /** Le nom du compte Discord ou Google que les autres verront : la base le lit elle-même, la page ne l'envoie pas. null : aucun nom convenable. */
  async nomClassement() {
    const { data, error } = await (await sb()).rpc("classement_nom");
    if (error) throw error;
    return data;
  }
  /** La photo que les autres verront : identifiant du personnage choisi, ou adresse Discord ou Google. Lue par la base dans le compte enregistré, qui part donc d'abord. */
  async photoClassement() {
    await this.envoyer();
    return this.appelClassement("photo");
  }
  async inscrireClassement() {
    const { error } = await (await sb()).rpc("classement_inscrire");
    if (error) throw error;
  }
  /** Efface l'inscription ; la base efface ses notes avec elle. */
  async quitterClassement() {
    const { error } = await (await sb()).from("classement_joueurs").delete().eq("user_id", this.user.id);
    if (error) throw error;
  }
  async appelClassement(nom, args) {
    const { data, error } = await (await sb()).rpc(`classement_${nom}`, args);
    if (error) throw error;
    return data;
  }
  /** `notes` : lignesClassement(). La base vérifie les droits dans le compte enregistré : il part donc d'abord. Rend le nombre de lignes acceptées. */
  async envoyerNotes(notes, banc) {
    if (!notes.length) return 0;
    await this.envoyer();
    return this.appelClassement("envoyer", { p_banc: banc, p_notes: notes });
  }
  /** { "perso cat": { place, total } } pour le joueur connecté. */
  async placesClassement(banc) { return Object.fromEntries((await this.appelClassement("places", { p_banc: banc })).map((x) => [`${x.perso} ${x.cat}`, x])); }
  /** { "perso cat": { pseudo, note, total } } : le premier de chaque classement. */
  async premiersClassement(banc) { return Object.fromEntries((await this.appelClassement("premiers", { p_banc: banc })).map((x) => [`${x.perso} ${x.cat}`, x])); }
  listeClassement(perso, banc, cat) { return this.appelClassement("liste", { p_perso: perso, p_banc: banc, p_cat: cat }); }

  planifier() {
    if (!this.configure) return;
    clearTimeout(this.minuteur);
    this.emettre("pending", "Modification en attente…");
    this.minuteur = setTimeout(() => this.envoyer().catch(() => {}), DELAI_MS);
  }

  envoyer() {
    if (!this.configure) return Promise.reject(new Error("Pas connecté."));
    clearTimeout(this.minuteur);
    // Données d'un autre compte encore affichées : ne jamais les écrire dans celui-ci (relire() fait la bascule).
    if (this.compte.proprio !== this.user.id) return Promise.reject(new Error("Compte pas encore chargé."));
    if (this.enVol) return this.enVol;
    this.enVol = (async () => {
      this.emettre("busy", "Envoi…");
      const c = await sb();
      const payload = this.compte.versExport("site Layrical");
      const { error } = await c.from(SUPABASE.table).upsert({ user_id: this.user.id, data: payload, maj: new Date().toISOString() });
      if (error) { this.emettre("error", error.message); throw error; }
      if (JSON.stringify(this.compte.versExport("site Layrical")) === JSON.stringify(payload)) this.compte.marquerPropre();
      this.emettre("ok", "Enregistré dans ton compte.");
    })().finally(() => { this.enVol = null; });
    return this.enVol;
  }
}
