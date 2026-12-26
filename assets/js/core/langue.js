/**
 * langue.js — anglais (par défaut) ou français.
 *
 * Le site est écrit en français : code, données et moteur de calcul gardent le français comme langue interne.
 * En anglais, chaque texte est traduit au moment de l'affichage (dom.js passe par `t`) :
 *   data/en/ui.json      phrases du site, « français » → « anglais », avec {0}, {1}… pour les parties variables
 *   data/en/noms.json    textes courts du jeu (noms, objectifs), empreinte du français → anglais officiel
 *   data/en/textes.json  textes longs du jeu, même forme, chargés après le premier affichage
 *   data/en/fiches.json  fiches du savoir et notes de version, chargées à l'ouverture de ces pages (tools/traduire_fiches.mjs)
 * Fichiers du jeu produits par tools/traduire_jeu.py à partir des textes officiels.
 */

const NAVIGATEUR = typeof document !== "undefined" && typeof localStorage !== "undefined";
const CLE = "srt.langue";

function lue() {
  if (!NAVIGATEUR) return "fr"; // tests et worker : textes internes, non traduits
  try { return localStorage.getItem(CLE) === "fr" ? "fr" : "en"; } catch { return "en"; }
}
export const LANGUE = lue();
export const EN = LANGUE === "en";
export const LOCALE = EN ? "en-US" : "fr-FR";
if (NAVIGATEUR) document.documentElement.lang = LANGUE;

/** Retient la langue dans ce navigateur et recharge la page (rien si le stockage est bloqué : la page tournerait en boucle). */
export function changerLangue(l) {
  try { localStorage.setItem(CLE, l); } catch { /* stockage bloqué */ }
  if (lue() !== LANGUE) location.reload();
}

/** Empreinte 53 bits (cyrb53) : la même que dans tools/traduire_jeu.py. */
export function empreinte(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const normal = (s) => s.replace(/[\s\u00a0\u202f]+/g, " ").replace(/’/g, "'").trim();
const phrases = new Map(); // français → anglais
const jeu = new Map(); // empreinte → anglais
let modeles = []; // phrases à parties variables, les plus précises d'abord
const memo = new Map();

const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function ajouterPhrases(d) {
  for (const [fr, en] of Object.entries(d)) {
    const k = normal(fr);
    if (!/\{\d+\}/.test(k)) { phrases.set(k, en); continue; }
    const ordre = [];
    const re = k.split(/(\{\d+\})/).map((p) => { const m = /^\{(\d+)\}$/.exec(p); if (!m) return echapper(p); ordre.push(m[1]); return "(.*?)"; }).join("");
    modeles.push({ re: new RegExp(`^${re}$`, "s"), ordre, en, liste: /[:(] $/.test(k.split(/\{\d+\}/).at(-2) || ""), poids: k.replace(/\{\d+\}/g, "").length });
  }
  modeles.sort((x, y) => y.poids - x.poids);
  memo.clear();
}
export function ajouterJeu(d) {
  for (const [k, en] of Object.entries(d)) jeu.set(k, en);
  memo.clear();
}

/** Traduction directe : phrase du site, texte du jeu, ou texte du jeu avec d'autres valeurs. */
function exact(k) {
  const direct = phrases.get(k) ?? jeu.get(empreinte(k));
  if (direct !== undefined || !/\d/.test(k)) return direct;
  const v = [];
  const m = jeu.get(empreinte(k.replace(/\d+(?:[.,]\d+)?/g, (x) => { v.push(/,\d{3}$/.test(x) && x[0] !== "0" ? x : x.replace(",", ".")); return "#"; }).replace(/ %/g, "%")));
  return m === undefined ? undefined : m.replace(/\{(\d+)\}/g, (_, n) => v[n] ?? "");
}
/** Nombres à l'anglaise : « 12,5 % » → « 12.5% », « 3 802 » → « 3,802 ». */
const nombres = (s) => s.replace(/(\d)[\u00a0\u202f ](?=\d{3}(?!\d))/g, "$1,").replace(/(\d),(\d{1,2})(?!\d)/g, "$1.$2").replace(/(\d)[\u00a0\u202f ]%/g, "$1%").replace(/(\d) j\b/g, "$1 d");
// Du plus large au plus fin : un nom peut contenir une virgule, il n'est coupé qu'en dernier.
const COUPES = [/(\n)/, /(?<=[.!?])(?<!(?:Dr|Niv|niv|app|max|mult)\.)( )(?=[A-ZÀ-Þ«])/, /( \| )/, /( · |^· )/, /( — |^— )/, /( → )/, /( ; )/, /( : )/, /( \/ )/, /( \+ )/, /(« | »|\(|\))/, /(, )/];
const SIGNES = { " : ": ": ", " ; ": "; ", "« ": '"', " »": '"' };
const LETTRES = /[A-Za-zÀ-ÿ]{2}/;
const POIDS_SUR = 6; // au-dessous, une phrase à trous passe après le découpage

// Fiches du bestiaire : où un ennemi apparaît.
const LIEU = /(?:étage (\d+)|(nœud supplémentaire) \(stellaire\)) \((\d+)\) moitié (\d) vague (\d)(?: \((\d+) dans la liste de renforts\))?/g;

function parModele(k, fond, sur) {
  const liste = k.includes(" · ");
  for (const m of modeles) {
    if (sur !== m.poids >= POIDS_SUR || (liste && m.en.includes("≥"))) continue; // une condition « si … ≥ » ne vaut que pour son élément de liste
    const r = m.re.exec(k);
    if (!r) continue;
    // Une partie variable n'avale pas les éléments suivants d'une liste (« a ; b »), sauf « Libellé : {0} ».
    if (r.slice(1).some((x, i) => /[.!?] [A-ZÀ-Þ]/.test(x) || (x.includes(" ; ") && !(m.liste && i === r.length - 2)))) continue;
    const v = {};
    m.ordre.forEach((n, i) => { v[n] = piece(r[i + 1], fond + 1); });
    return m.en.replace(/\{(\d+)\}/g, (_, n) => v[n] ?? "");
  }
  return null;
}

/** Outil : `globalThis.MANQUES = new Set()` relève les morceaux restés en français. */
let rates = 0; // morceaux laissés en français depuis le chargement
const incomplets = new Set(); // textes traduits en partie, à reprendre quand un dictionnaire arrive
const noter = (s) => { if (LETTRES.test(s)) rates++; if (globalThis.MANQUES && LETTRES.test(s)) globalThis.MANQUES.add(s); };

/** Texte anglais de `k` (déjà normalisé), ou null si rien n'est connu. */
function chercher(k, fond) {
  if (!LETTRES.test(k)) return nombres(k);
  const rang = /^(E\d|A[246]|[24]p) (— )?(.+)$/.exec(k); // « E1 Nom », « A2 — Nom », « 4p Effet »
  if (rang) return `${rang[1]} ${rang[2] || ""}${chercher(rang[3], fond + 1) ?? nombres(rang[3])}`;
  const direct = exact(k);
  if (direct !== undefined) return direct;
  if (fond > 8) return null;
  if (/ moitié \d vague \d/.test(k)) k = k.replace(LIEU, (_, e, x, niv, m, v, n) => `${e ? `stage ${e}` : "extra node (Stellar)"} (${niv}) half ${m} wave ${v}${n ? ` (${n} in the reinforcement list)` : ""}`);
  const titre = /^([^—]{2,40}) — (.+)$/.exec(k); // « Ultime — Nom »
  if (titre) {
    const g = exact(titre[1]), d = exact(titre[2]);
    if (g !== undefined && d !== undefined) return `${g} — ${d}`;
  }
  const sur = parModele(k, fond, true);
  if (sur !== null) return sur;
  const suite = /^(.+) (S\d|[24]p)$/.exec(k); // « Nom du cône S1 », « Nom de l'ensemble 4p »
  if (suite) { const l = exact(suite[1]); if (l !== undefined) return `${l} ${suite[2]}`; }
  // « ATQ +28,0 % », « ATQ 2 400 » : libellé suivi d'un nombre
  const n = /^(.+?) ((?:[+−×≥≤-] ?)?\d[\d.,\s]*%?)$/.exec(k);
  if (n && !/ · | ; |[.!?] /.test(k)) { const l = chercher(n[1], fond + 1); if (l !== null) return `${l} ${nombres(n[2])}`; }
  for (const c of COUPES) {
    const l = k.split(c);
    if (l.length < 2) continue;
    let trouve = false;
    const r = l.map((p, i) => {
      if (i % 2) return SIGNES[p] ?? p;
      if (!p.trim()) return p;
      const x = chercher(p.trim(), fond + 1);
      if (x === null) { noter(p.trim()); return nombres(p); }
      if (LETTRES.test(p)) trouve = true;
      return p.replace(p.trim(), () => x);
    }).join("");
    return trouve ? r : parModele(k, fond, false);
  }
  return parModele(k, fond, false);
}
function piece(s, fond) {
  const b = s.trim();
  if (!b) return s;
  const r = chercher(normal(b), fond);
  if (r === null) noter(b);
  return s.replace(b, () => r ?? nombres(b));
}

/** Traduit un texte du site ou du jeu ; rendu tel quel en français ou si la traduction manque. */
export function t(s) {
  if (!EN || typeof s !== "string" || !s) return s;
  const vu = memo.get(s);
  if (vu !== undefined) return vu;
  const b = s.trim();
  let r = s;
  const avant = rates;
  if (b) {
    const x = chercher(normal(b), 0);
    // Une ponctuation accolée en français (« Score : ») ne laisse pas d'espace avant les deux-points.
    if (x === null) noter(b);
    r = x === null ? nombres(s) : s.replace(b, () => x.replace(/ ([;:])(?= )/g, "$1"));
  }
  if (memo.size > 20000) memo.clear();
  memo.set(s, r);
  if (rates !== avant) incomplets.add(s); else incomplets.delete(s);
  return r;
}
/** Outil : parties d'un texte restées sans traduction (utilisé par tools/langue_manques.mjs). */
export const exactConnu = (s) => { const k = normal(s); return exact(k) !== undefined || parModele(k, 0, true) !== null; };
/** Vrai si le texte a une traduction (ou n'en a pas besoin). */
export const connu = (s) => !EN || chercher(normal(s), 0) !== null;

// Textes affichés avant l'arrivée de leur dictionnaire : repris quand il arrive.
let attente = [];
const arrives = new Set();
export function suivre(noeud, attribut, fr) {
  if (!EN || arrives.size >= 4 || !incomplets.has(fr)) return; // les quatre dictionnaires sont là : rien d'autre à attendre
  if (attente.length > 6000) attente = attente.slice(3000);
  attente.push({ noeud, attribut, fr });
}
function reprendre() {
  const l = attente;
  attente = [];
  for (const x of l) {
    if (x.attribut) x.noeud.setAttribute(x.attribut, t(x.fr)); else x.noeud.data = t(x.fr);
    if (incomplets.has(x.fr)) attente.push(x);
  }
}

const enCours = new Map();
/** Charge un dictionnaire (une seule fois) puis retraduit ce qui est déjà affiché. */
export function dictionnaire(nom) {
  if (!EN) return Promise.resolve();
  if (!enCours.has(nom)) {
    enCours.set(nom, fetch(`data/en/${nom}.json`).then((r) => (r.ok ? r.json() : {})).then((d) => {
      (nom === "ui" ? ajouterPhrases : ajouterJeu)(d);
      arrives.add(nom);
      reprendre();
    }).catch(() => { enCours.delete(nom); }));
  }
  return enCours.get(nom);
}

/** À attendre avant le premier rendu : phrases du site et noms du jeu. */
export const langueChargee = EN ? Promise.all([dictionnaire("ui"), dictionnaire("noms")]).then(() => { dictionnaire("textes"); }) : Promise.resolve();
