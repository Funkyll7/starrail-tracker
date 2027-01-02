/**
 * compte.js — le compte : personnages, équipes, runs, palier.
 *
 * Une seule source de vérité en mémoire, recopiée dans le localStorage à chaque
 * modification (le site marche sans dépôt), et poussée sur GitHub par
 * domain/sync.js quand un jeton est enregistré.
 *
 * FUSION. Le même compte peut être modifié sur le téléphone et sur le PC. Chaque
 * entité (un perso, une équipe, une run) porte sa date `maj` ; à la fusion, la
 * plus récente gagne, entité par entité. Une suppression laisse une « pierre
 * tombale » `{ id, supprime: true, maj }` : sans elle, l'autre appareil
 * réintroduirait l'entité supprimée à la fusion suivante.
 */

import { sessionProbable } from "./nuage.js";
import { CONFIG } from "../config.js";
import { maintenant } from "../core/dom.js";
import { empreinte } from "../core/langue.js";
import { VOIE_KIT } from "./sim/catalogue-cones.js";
import { kitPour, nomOfficiel } from "./sim/profils.js";
import { avecPretes, estBeta, poserBeta } from "./beta.js";

/** Voie manquante, retrouvée d'après le kit (rien n'est changé si le perso est inconnu). */
function avecVoie(p) {
  const v = VOIE_KIT[p.kit || kitPour(p)];
  if (v) p.voie = v;
  return p;
}

const CLE_BASE_VIDE = "srt.base-vide-1";

export const VIDE = () => ({
  version: 1,
  maj: maintenant(),
  joueur: { uid: CONFIG.uidParDefaut, pseudo: "", niveau: null, maj: "1970-01-01T00:00:00.000Z" },
  personnages: {},
  equipes: [],
  runs: [],
  palier: { objectifTotal: 6600, scoreNoeud1: null, confiance: 0.5, equipe: null, maj: "1970-01-01T00:00:00.000Z" },
  /** Cônes possédés : [{ id (catalogue), s, n }]. Une seule liste, datée en bloc. */
  cones: [],
  conesMaj: "1970-01-01T00:00:00.000Z",
  /** Signalements « ✗ faux, différent du jeu » posés sur les fiches (kits, mécaniques, bestiaire) : clé → { faux, note, maj }. */
  signalements: {},
});

const plusRecent = (a, b) => (String(a?.maj || "") >= String(b?.maj || "") ? a : b);

/** Vœux 4★/5★ gardés : union par identifiant de vœu, du plus récent au plus ancien. */
export function unionVoeux(...listes) {
  const m = new Map();
  for (const l of listes) for (const v of l || []) if (v && v.id && !m.has(String(v.id))) m.set(String(v.id), v);
  return [...m.values()].sort((x, y) => (String(y.id).length - String(x.id).length) || (String(y.id) > String(x.id) ? 1 : -1));
}

/**
 * Ce qui compte dans la note d'un build : tout le personnage, sauf ses notes, ses dates, ses autres builds, son nom et sa Voie (complétés à la lecture),
 * et ce que chaque import réécrit (importeLe, kitForce, nonLu) : sans cela, réimporter le même équipement effaçait toutes les lettres.
 * Clés triées : la base les range autrement, et la même fiche doit donner la même signature sur tous les appareils.
 */
export function signature(p) {
  const { importeLe, kitForce, nonLu, ...x } = p;
  return ancienneSignature(x);
}
/** Signature d'avant la 1.269.0. */
function ancienneSignature(p) {
  const { builds, buildChoisi, notes, maj, exMaj, source, nom, voie, ...x } = p;
  return empreinte(JSON.stringify(x, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort((a, b) => (a[0] < b[0] ? -1 : 1))) : v)));
}

/** Note d'avant la 1.269.0 dont le build n'a pas changé : elle prend la nouvelle signature au lieu d'être à refaire. La date d'import a pu changer depuis : celle du jour de la note est essayée aussi. */
function noteAJour(n, p, sig) {
  if (!n || n.sig === sig) return n;
  const { importeLe, kitForce, nonLu, ...x } = p, jour = String(n.maj || "").slice(0, 10);
  return [p, { ...x, importeLe }, { ...p, importeLe: jour }, { ...x, importeLe: jour }].some((y) => ancienneSignature(y) === n.sig) ? { ...n, sig } : n;
}

/** Le plus utile de deux résultats de la page Pulls : la méthode la plus récente, puis le plus complet pour les mêmes personnages et les mêmes saisons, sinon le dernier calculé. */
export function meilleurPulls(a, b) {
  if (!a || !b) return a || b;
  if (a.methode !== b.methode) return a.methode > b.methode ? a : b;
  if (a.sig === b.sig && a.cle === b.cle && a.n !== b.n) return a.n > b.n ? a : b;
  return a.date >= b.date ? a : b;
}

/** Fusion entité par entité, la date `maj` la plus récente l'emporte. */
export function fusionner(a, b) {
  if (!a) return structuredClone(b);
  if (!b) return structuredClone(a);
  const out = VIDE();
  out.version = Math.max(a.version || 1, b.version || 1);
  out.maj = String(a.maj || "") >= String(b.maj || "") ? a.maj : b.maj;
  out.joueur = structuredClone(plusRecent(a.joueur || {}, b.joueur || {}));
  out.palier = structuredClone(plusRecent(a.palier || {}, b.palier || {}));
  const ca = String(a.conesMaj || "") >= String(b.conesMaj || "") ? a : b;
  out.cones = structuredClone(ca.cones || []);
  out.conesMaj = ca.conesMaj || out.conesMaj;
  // Langue du site choisie par le joueur : le dernier choix gagne.
  if (a.langue || b.langue) out.langue = structuredClone(a.langue && b.langue ? plusRecent(a.langue, b.langue) : a.langue || b.langue);
  // Trace courte du dernier import (diagnostic) : perdue à chaque rechargement avant la 1.183.0.
  if (a.jeuLu || b.jeuLu) out.jeuLu = structuredClone(out.maj === a.maj ? { ...b.jeuLu, ...a.jeuLu } : { ...a.jeuLu, ...b.jeuLu });
  // Historique des vœux gardé (le jeu n'en montre que 6 mois) : union des deux côtés, sans doublon.
  if ((a.voeux && a.voeux.length) || (b.voeux && b.voeux.length)) out.voeux = unionVoeux(a.voeux, b.voeux);
  // Étoiles en jeu (import HoYoLAB) : la plus récente ; meilleures simulations : la meilleure des deux.
  for (const coll of ["jeu", "meilleures"]) {
    if (!a[coll] && !b[coll]) continue;
    out[coll] = {};
    for (const k of new Set([...Object.keys(a[coll] || {}), ...Object.keys(b[coll] || {})])) {
      const x = (a[coll] || {})[k], y = (b[coll] || {})[k];
      if (!x || !y) { out[coll][k] = structuredClone(x || y); continue; }
      out[coll][k] = structuredClone(coll === "jeu"
        ? (String(x.date || "") >= String(y.date || "") ? x : y)
        : ((x.etoiles || 0) !== (y.etoiles || 0) ? ((x.etoiles || 0) > (y.etoiles || 0) ? x : y)
          : (x.points != null || y.points != null) ? ((x.points || 0) >= (y.points || 0) ? x : y)
          : ((x.cycles ?? Infinity) <= (y.cycles ?? Infinity) ? x : y)));
    }
  }
  const ids = new Set([...Object.keys(a.personnages || {}), ...Object.keys(b.personnages || {})]);
  for (const id of ids) {
    const x = (a.personnages || {})[id];
    const y = (b.personnages || {})[id];
    out.personnages[id] = structuredClone(x && y ? plusRecent(x, y) : x || y);
    // Eidolon Ex (coché à la main ou lu par HoYoLAB) : le dernier état daté gagne, même si un import sans cette donnée,
    // plus récent, fait sur un appareil qui ne l'avait pas encore reçu, remplace le reste de la fiche.
    if (x && y && (x.exEidolon !== undefined || y.exEidolon !== undefined)) {
      const e = x.exEidolon === undefined ? y : y.exEidolon === undefined ? x : String(x.exMaj || "") !== String(y.exMaj || "") ? (String(x.exMaj || "") > String(y.exMaj || "") ? x : y) : plusRecent(x, y);
      out.personnages[id].exEidolon = e.exEidolon;
      if (e.exMaj) out.personnages[id].exMaj = e.exMaj; else delete out.personnages[id].exMaj;
    }
  }
  // Notes des builds : celle du personnage tel qu'il est après la fusion ; à égalité, la plus récente.
  for (const id of new Set([...Object.keys(a.notesBuild || {}), ...Object.keys(b.notesBuild || {})])) {
    const p = out.personnages[id];
    if (!p || p.supprime) continue;
    const sig = signature(p), [x, y] = [a, b].map((c) => noteAJour((c.notesBuild || {})[id], p, sig)), juste = [x, y].filter((n) => n && n.sig === sig);
    (out.notesBuild ||= {})[id] = structuredClone(juste.length === 1 ? juste[0] : x && y ? plusRecent(x, y) : x || y);
  }
  if (a.pulls || b.pulls) out.pulls = structuredClone(meilleurPulls(a.pulls, b.pulls));
  for (const coll of ["equipes", "runs"]) {
    const m = new Map();
    for (const e of [...(a[coll] || []), ...(b[coll] || [])]) {
      const d = m.get(e.id);
      m.set(e.id, d ? plusRecent(d, e) : e);
    }
    out[coll] = [...m.values()].map((e) => structuredClone(e));
  }
  for (const [k, v] of [...Object.entries(a.signalements || {}), ...Object.entries(b.signalements || {})]) {
    out.signalements[k] = structuredClone(out.signalements[k] ? plusRecent(out.signalements[k], v) : v);
  }
  out.runs.sort((x, y) => String(y.date || "").localeCompare(String(x.date || "")));
  return out;
}

/** Deux comptes ont-ils le même contenu (hors date globale) ? */
export function memeContenu(a, b) {
  const sans = (c) => JSON.stringify({ ...c, maj: null, source: null });
  return sans(a) === sans(b);
}

export class Compte {
  constructor() {
    this.data = VIDE();
    this.ecouteurs = new Set();
    /** Modifié depuis le dernier envoi réussi vers le dépôt. */
    this.sale = lireSale();
    /** Compte Layrical à qui appartiennent ces données (null : données d'un visiteur jamais connecté). */
    this.proprio = lireCle(CONFIG.storage.proprio);
  }

  abonner(fn) {
    this.ecouteurs.add(fn);
    return () => this.ecouteurs.delete(fn);
  }

  emettre(raison) {
    for (const fn of this.ecouteurs) fn(raison);
  }

  /** Charge le cache local, puis le fichier du site, et fusionne. */
  async charger() {
    let local = lireLocal();
    // 1.93.0 : plus de compte par défaut. le compte du dépôt n'est plus chargé ; chacun part
    // d'un compte vide et retrouve le sien en se connectant (Supabase). Une fois : la copie de ce compte
    // gardée chez un visiteur non connecté est effacée ; on la reconnaît à ses fiches relevées sur captures (aucun import n'en crée).
    try {
      if (!localStorage.getItem(CLE_BASE_VIDE)) {
        localStorage.setItem(CLE_BASE_VIDE, "1");
        if (local && Object.values(local.personnages || {}).some((p) => p.source === "captures") && !sessionProbable()) {
          local = null;
          ecrireSale(false);
        }
      }
    } catch { /* stockage indisponible */ }
    this.data = fusionner(local, local) || VIDE(); // avec elle-même : les notes d'avant la 1.269.0 prennent leur nouvelle signature
    if (!local) this.sale = false;
    this.enregistrerLocal();
    this.emettre("charge");
  }

  /** Remplace par la fusion avec un état venu d'ailleurs (dépôt, autre appareil). */
  adopter(distant) {
    // Comparaison sur la forme fusionnée (même ordre de clés) : sinon un simple réordonnancement
    // passait pour un changement et redessinait toute la page après chaque envoi.
    const avant = JSON.stringify(fusionner(this.data, this.data));
    this.data = fusionner(this.data, distant);
    this.enregistrerLocal();
    const change = avant !== JSON.stringify(fusionner(this.data, this.data));
    if (change) this.emettre("distant");
    return change;
  }

  /**
   * Le joueur `id` est connecté et `distant` est son compte en ligne. Les données locales d'un AUTRE compte Layrical
   * ne sont jamais fusionnées avec le sien : elles laissent la place (ce qui n'était pas envoyé est mis de côté et
   * rendu quand ce compte revient). Celles d'un visiteur jamais connecté sont fusionnées, comme avant.
   */
  prendrePour(id, distant) {
    const plein = Boolean(distant && Object.keys(distant).length);
    if (this.proprio === id) return plein ? this.adopter(distant) : false;
    const remplace = this.proprio ? true : dUnAutreCompte(this.data, plein ? distant : null);
    if (remplace) {
      if (this.sale) ecrireCle(CONFIG.storage.attente + (this.proprio || "inconnu"), JSON.stringify(this.data));
      this.data = VIDE();
      this.marquerPropre();
    }
    this.proprio = id;
    ecrireCle(CONFIG.storage.proprio, id);
    const avant = JSON.stringify(fusionner(this.data, this.data));
    if (plein) this.data = fusionner(this.data, distant);
    const cle = CONFIG.storage.attente + id;
    try {
      const garde = JSON.parse(lireCle(cle) || "null");
      if (garde) { this.data = fusionner(this.data, garde); this.sale = true; ecrireSale(true); }
    } catch { /* copie illisible */ }
    this.enregistrerLocal();
    ecrireCle(cle, null);
    const change = remplace || avant !== JSON.stringify(fusionner(this.data, this.data));
    if (change) this.emettre("distant");
    return change;
  }

  /** Après un envoi réussi : plus rien en attente. */
  marquerPropre() {
    this.sale = false;
    ecrireSale(false);
  }

  modifier(raison) {
    this.data.maj = maintenant();
    this.sale = true;
    ecrireSale(true);
    this.enregistrerLocal();
    this.emettre(raison);
  }

  enregistrerLocal() {
    try {
      localStorage.setItem(CONFIG.storage.compte, JSON.stringify(this.data));
    } catch {
      /* stockage plein ou bloqué : la session continue en mémoire */
    }
  }

  /* ------------------------------ lecture ------------------------------ */

  get personnages() {
    const out = avecPretes(); // beta : trouvés par identifiant, absents de toute liste
    // HoYoLAB ne donne pas la Voie : sans elle, la recherche essayait des cônes d'autres Voies et la fiche restait incomplète.
    for (const [id, p] of Object.entries(this.data.personnages)) {
      if (p.supprime) continue;
      const nom = nomOfficiel(p), q = p.voie ? p : avecVoie(p);
      out[id] = nom === q.nom ? q : { ...q, nom }; // l'enregistrement garde le nom d'origine
    }
    return out;
  }

  listePersos() {
    return Object.values(this.personnages).sort((a, b) => (b.rarete || 0) - (a.rarete || 0) || a.nom.localeCompare(b.nom, "fr"));
  }

  get equipes() {
    return this.data.equipes.filter((e) => !e.supprime);
  }

  get runs() {
    return this.data.runs.filter((r) => !r.supprime);
  }

  equipe(id) {
    return this.equipes.find((e) => e.id === id) || null;
  }

  meilleurScore(noeud) {
    const s = this.runs.filter((r) => r.noeud === noeud && Number.isFinite(r.score)).map((r) => r.score);
    return s.length ? Math.max(...s) : null;
  }

  /* ---------------------------- écriture ----------------------------- */

  enregistrerPerso(p) {
    if (estBeta(p.id)) return void poserBeta(p); // beta : jamais écrit dans le compte
    this.data.personnages[p.id] = { ...p, maj: maintenant() };
    this.modifier(`perso ${p.nom}`);
  }

  /** Signalement posé sur une capacité (clé « perso:1005:ult », « meca:av », « ennemi:3024011:coup1 »…). */
  signalement(cle) {
    const s = (this.data.signalements || {})[cle];
    return s && s.faux ? s : null;
  }

  listeSignalements() {
    return Object.entries(this.data.signalements || {}).filter(([, s]) => s.faux).map(([cle, s]) => ({ cle, ...s }));
  }

  signaler(cle, faux, note = "") {
    this.data.signalements = this.data.signalements || {};
    this.data.signalements[cle] = { faux: !!faux, note: note || "", maj: maintenant() };
    this.modifier(`${faux ? "signalement" : "retrait signalement"} ${cle}`);
  }

  supprimerPerso(id) {
    if (estBeta(id)) return;
    const p = this.data.personnages[id];
    this.data.personnages[id] = { id, nom: p ? p.nom : id, supprime: true, maj: maintenant() };
    this.modifier(`suppression ${p ? p.nom : id}`);
  }

  /** Note d'un build calculée ici. Rien n'est redessiné ni envoyé à chaque note : l'envoi part à la fin de la file, ou quand la page est quittée. */
  enregistrerNote(id, note) {
    this.data.notesBuild = { ...this.data.notesBuild, [id]: { ...note, maj: maintenant() } };
    this.enregistrerDiscret();
  }

  /** Résultat de la page Pulls (compressé, voir ui/pulls.js) : un autre appareil le lit sans refaire le calcul. */
  enregistrerPulls(x) {
    this.data.pulls = meilleurPulls(x, this.data.pulls);
    this.enregistrerDiscret();
  }

  /** Enregistre sans redessiner ni envoyer : l'appelant demande l'envoi quand il a fini. */
  enregistrerDiscret() {
    this.data.maj = maintenant();
    this.sale = true;
    ecrireSale(true);
    this.enregistrerLocal();
  }

  /** Import en lot (UID) : une seule écriture, un seul commit. */
  enregistrerPersos(liste, raison) {
    liste = liste.filter((p) => !estBeta(p.id));
    const m = maintenant();
    for (const p of liste) this.data.personnages[p.id] = { ...p, maj: m };
    this.modifier(raison);
  }

  enregistrerEquipe(e) {
    const i = this.data.equipes.findIndex((x) => x.id === e.id);
    const v = { ...e, maj: maintenant() };
    if (i >= 0) this.data.equipes[i] = v;
    else this.data.equipes.push(v);
    this.modifier(`équipe ${e.nom}`);
  }

  supprimerEquipe(id) {
    const i = this.data.equipes.findIndex((x) => x.id === id);
    if (i >= 0) this.data.equipes[i] = { id, supprime: true, maj: maintenant() };
    this.modifier("suppression d'équipe");
  }

  enregistrerRun(r) {
    const i = this.data.runs.findIndex((x) => x.id === r.id);
    const v = { ...r, maj: maintenant() };
    if (i >= 0) this.data.runs[i] = v;
    else this.data.runs.unshift(v);
    this.data.runs.sort((x, y) => String(y.date || "").localeCompare(String(x.date || "")));
    this.modifier(`run ${r.score}`);
  }

  supprimerRun(id) {
    const i = this.data.runs.findIndex((x) => x.id === id);
    if (i >= 0) this.data.runs[i] = { id, supprime: true, maj: maintenant() };
    this.modifier("suppression de run");
  }

  /** Langue du site (« en » ou « fr ») : gardée dans le compte, donc retrouvée sur tous les appareils. */
  get langue() {
    const l = this.data.langue;
    return l && (l.valeur === "fr" || l.valeur === "en") ? l.valeur : null;
  }

  enregistrerLangue(valeur) {
    this.data.langue = { valeur, maj: maintenant() };
    this.modifier("langue du site");
  }

  enregistrerPalier(p) {
    this.data.palier = { ...this.data.palier, ...p, maj: maintenant() };
    this.modifier("palier");
  }

  /**
   * Inventaire de cônes (indépendant des persos) : cônes cochés + ceux portés à l'import
   * (comptés comme possédés s'ils ne sont pas déjà cochés). [{ id, s, n }]
   */
  inventaireCones(trouver) {
    const inv = (this.data.cones || []).map((c) => ({ ...c }));
    // Cônes portés : un exemplaire par perso qui le porte (L'Odyssée de Champi sur Aha ET sur
    // Yao Guang = 2 exemplaires), au moins autant que la liste cochée.
    const portes = new Map();
    for (const p of Object.values(this.personnages)) {
      const c = p.cone;
      if (!c) continue;
      const id = c.id || (trouver && (trouver(c.nom) || {}).id) || (c.idJeu ? `j${c.idJeu}` : null);
      if (!id) continue;
      const x = portes.get(id) || { id, s: c.s || 1, n: 0 };
      x.n += 1;
      x.s = Math.max(x.s, c.s || 1);
      portes.set(id, x);
    }
    for (const x of portes.values()) {
      const e = inv.find((y) => y.id === x.id);
      if (!e) inv.push({ ...x, porte: true });
      else if ((e.n || 1) < x.n) e.n = x.n;
    }
    return inv;
  }

  /** Étoiles obtenues en jeu (import HoYoLAB) : [{ cle, val }] ; renvoie le nombre de niveaux mis à jour. */
  enregistrerEtoilesJeu(entrees) {
    if (!entrees.length) return 0;
    this.data.jeu = { ...(this.data.jeu || {}) };
    for (const { cle, val } of entrees) {
      const avant = this.data.jeu[cle];
      // Un import n'efface jamais la 4e étoile (Stellaire) déjà connue ni la partie qui l'a donnée.
      this.data.jeu[cle] = avant && val.source === "hoyolab"
        ? { ...val, extra: Math.max(val.extra || 0, avant.extra || 0), ...(val.stellaire || avant.stellaire ? { stellaire: val.stellaire || avant.stellaire } : {}) } : val;
    }
    this.modifier("étoiles en jeu");
    return entrees.length;
  }

  /** Garde la simulation si elle bat la meilleure de ce niveau ; renvoie true si c'est un nouveau record. */
  enregistrerMeilleure(cle, perf, estMeilleure) {
    if (!perf) return false;
    const avant = (this.data.meilleures || {})[cle];
    if (avant && !estMeilleure(perf, avant)) return false;
    this.data.meilleures = { ...(this.data.meilleures || {}), [cle]: perf };
    this.modifier("meilleure simulation");
    return true;
  }

  /** Ajoute des vœux (4★/5★ seulement, champs utiles) à l'historique gardé ; renvoie { total, nouveaux }. */
  enregistrerVoeux(voeux) {
    const avant = (this.data.voeux || []).length;
    const utiles = voeux.filter((v) => Number(v.rank_type) >= 4).map((v) => ({ id: String(v.id), item_id: String(v.item_id), rank_type: String(v.rank_type), gacha_type: String(v.gacha_type || ""), time: v.time || "", name: v.name || "" }));
    this.data.voeux = unionVoeux(this.data.voeux, utiles);
    this.modifier("historique des vœux");
    return { total: this.data.voeux.length, nouveaux: this.data.voeux.length - avant };
  }

  enregistrerCones(liste) {
    this.data.cones = liste;
    this.data.conesMaj = maintenant();
    this.modifier("cônes possédés");
  }

  enregistrerJoueur(j) {
    this.data.joueur = { ...this.data.joueur, ...j, maj: maintenant() };
    this.modifier("joueur");
  }

  versExport(source) {
    return { ...this.data, source };
  }
}

/**
 * Copie locale d'avant la 1.184.0 (propriétaire inconnu) : un lien HoYoLAB prouve qu'elle vient d'un compte Layrical.
 * C'est un autre compte si celui qui se connecte est vide, ou lié à un autre UID.
 */
function dUnAutreCompte(local, distant) {
  const l = local.joueur || {}, d = (distant && distant.joueur) || {};
  if (!l.hoyolab) return false;
  return !distant || Boolean(d.hoyolab && String(d.uid) !== String(l.uid));
}

function lireCle(cle) {
  try { return localStorage.getItem(cle) || null; } catch { return null; }
}

function ecrireCle(cle, v) {
  try { if (v === null) localStorage.removeItem(cle); else localStorage.setItem(cle, v); } catch { /* stockage bloqué */ }
}

function lireLocal() {
  try {
    const t = localStorage.getItem(CONFIG.storage.compte);
    return t ? JSON.parse(t) : null;
  } catch {
    return null;
  }
}

function lireSale() {
  try {
    return localStorage.getItem(CONFIG.storage.sale) === "1";
  } catch {
    return false;
  }
}

function ecrireSale(v) {
  try {
    localStorage.setItem(CONFIG.storage.sale, v ? "1" : "0");
  } catch {
    /* rien */
  }
}
