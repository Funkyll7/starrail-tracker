/**
 * note.js — note du build d'un personnage (onglet Personnages) : lance les combats du banc (domain/note.js) et montre le résultat.
 * La note reste dans ce navigateur, avec l'empreinte du build noté : un build changé depuis le dit.
 * Classement : seulement pour qui s'inscrit (nuage.js, supabase/classement.sql). Une note part alors dès qu'elle est calculée. La page est dans classement.js.
 */
import { t, empreinte } from "../core/langue.js";
import { charger } from "./base.js";
import { A, ouvre, ferme, esc, te, nb, pct, dit, el, img, bouge } from "./coque.js";
import { connexion } from "./moncompte.js";
import { insigne } from "./insigne.js";
import { STATS } from "./personnages.js";
import { reveler } from "./revelation.js";
import { urlJeu } from "./images.js";
import { donneesCombat } from "./recherche.js";
import { jouerNote } from "../domain/calcul.js";
import { preparerNote, finirNote, partiesDuBanc, kitDe, lignesClassement, categories, objectifsDe, valeurDe, CATS, RANGS, SEUILS, rangDe } from "../domain/note.js";
import { aDesStats } from "../domain/sim/profils.js";
import { trouverCone, coneParId } from "../domain/sim/catalogue-cones.js";
import { APP_VERSION } from "../config.js";

const CLE = "srt.notes", MODES = ["chaos", "fiction", "ombre", "arbitrage"];
let N = null, banc = null, REF = null, SIG = null, tache = null, vu = null;
const notes = () => { if (!N) try { N = JSON.parse(localStorage.getItem(CLE) || "{}"); } catch { N = {}; } return N; };
/** Ce qui compte dans la note : tout le personnage, sauf ses notes, ses dates et ses autres builds. */
const signature = (p) => { const { builds, buildChoisi, notes: _, maj, exMaj, source, ...x } = p; return empreinte(JSON.stringify(x)); };
// Arrondi au point : rejouée sur d'autres graines, la mesure bouge d'environ 1 point (Castorice, Luciole).
/** Ce qu'il faut pour chaque lettre ; la sienne ressort. */
const echelle = (rang) => `<ul class="ech">${SEUILS.map((s, i) => `<li${RANGS[i] === rang ? ' aria-current="true"' : ""}>${insigne(RANGS[i], RANGS[i])}<b>${p100(s)}</b></li>`).join("")}</ul>`;
const valeur = (k, v) => (["hp", "atk", "def", "spd"].includes(k) ? nb(v) : pct(nb(v, 1)));
const p100 = (v) => pct(Math.round(v * 100));

export const chargerBanc = async () => { let persos, cones; [banc, SIG, persos, cones] = await Promise.all(["banc-note", "signatures", "persos", "cones"].map((f) => charger(`data/reference/${f}.json`))); SIG = SIG.cones; REF = { banc, persos: persos.persos, cones: Object.values(cones.cones) }; return banc; };
export const notable = (p) => !p.beta && !!banc && !!banc.equipes[kitDe(p)];
/** Note gardée, lettre selon les règles actuelles : { rang, force, reliques, objectifs, utiles, ref, role, vieux } ou null. `vieux` : le build ou le calcul (banc.calcul) a changé depuis. */
export function noteDe(p) {
  const x = notes()[p.id];
  if (!x) return null;
  x.objectifs = objectifsDe(p, REF); // sans combat : toujours selon les règles actuelles
  return { ...x, rang: rangDe(x), vieux: x.sig !== signature(p) || x.banc !== banc.calcul };
}

/** Catégories du classement ouvertes à ce personnage (null) ou fermées (la raison). */
export function droits(ctx, p) {
  const sig = SIG[p.gameId];
  return categories(p, { signature: sig, aCone: !!sig && ctx.compte.inventaireCones(trouverCone).some((c) => c.n !== 0 && (c.id === `j${sig}` || String((coneParId(c.id) || {}).idJeu) === sig)) });
}
/** Une note d'avant l'inscription, ou d'avant l'arrivée du cône signature, n'a pas toutes ses catégories. */
export function aCalculer(ctx, p) {
  const x = noteDe(p), d = droits(ctx, p);
  return !x || x.vieux || !!(C && C.pseudo) && importe(p) && CATS.some((c) => !d[c] && !(x.cats || {})[c]);
}
export const importe = (p) => ["hoyolab", "uid"].includes(p.source);
export const enCalcul = () => tache;

/* ------------------------- calcul en arrière-plan ------------------------- */
// `tache` : { ids, i, id, part, lot, arret }. La file et les cartes à ouvrir restent dans ce navigateur : si le téléphone ferme la page, le calcul repart
// au personnage où il en était (reprendreNotes) ; chaque note finie est déjà gardée.
const FILE = "srt.file", CARTES = "srt.cartes", VITESSE = "srt.vitesse";
const lis = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const range = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sans stockage : pour cette visite */ } };
let cartes = null, donnees = null;
const lireDonnees = () => (donnees ||= (async () => {
  const [persos, cones, D, ...m] = await Promise.all([charger("data/reference/persos.json"), charger("data/reference/cones.json"), donneesCombat({ personnages: {}, data: {} }), ...MODES.map((k) => charger(`data/modes/${k}.json`))]);
  const { aideAha, ...DATA } = D; // réglage du compte : le banc est le même pour tous
  return { DATA, persos: persos.persos, cones: Object.values(cones.cones), parties: partiesDuBanc(banc, Object.fromEntries(MODES.map((k, i) => [k, m[i]]))) };
})().catch((e) => { donnees = null; throw e; }));
const preparer = (ctx, p, { persos, cones, parties }) => preparerNote(p, { banc, persos, cones, parties, cats: C && C.pseudo ? Object.fromEntries(["e0s1", "e2s1"].map((c) => [c, droits(ctx, p)[c] ? null : SIG[p.gameId]])) : null });
/** Joue `taches` et retient la vitesse de cet appareil (ms par combat du banc), sauf si la page a été mise en pause entre-temps. */
async function jouer(taches, DATA, surUne, arret) {
  const t0 = performance.now();
  let pause = document.hidden;
  const vu = () => { pause ||= document.hidden; };
  document.addEventListener("visibilitychange", vu);
  try {
    const r = await jouerNote(taches, DATA, surUne, arret), ms = (performance.now() - t0) / taches.length, avant = lis(VITESSE);
    if (!pause) range(VITESSE, avant ? Math.round(avant * 0.7 + ms * 0.3) : Math.round(ms));
    return r;
  } finally { document.removeEventListener("visibilitychange", vu); }
}
const aNoter = (ctx) => ctx.compte.listePersos().filter((p) => notable(p) && aDesStats(p));
const minutes = (ms) => (ms < 90e3 ? t("environ une minute") : ms < 90 * 60e3 ? t(`environ ${nb(Math.round(ms / 60e3))} minutes`) : t(`environ ${nb(Math.round(ms / 36e5 * 2) / 2, ms % 36e5 ? 1 : 0)} heures`));
/** Temps qu'il faut pour noter `l`, mesuré sur cet appareil (la première fois, quelques combats d'essai). */
async function estimer(ctx, l) {
  const D = await lireDonnees();
  let n = 0;
  const essai = [];
  for (const [i, p] of l.entries()) {
    const x = preparer(ctx, p, D);
    if (x) { n += x.taches.length; essai.push(x.taches[(i * 5) % x.taches.length]); }
    if (i % 4 === 3) await new Promise((ok) => setTimeout(ok)); // la page reste fluide
  }
  if (!lis(VITESSE) && !tache && essai.length) { const pas = Math.max(1, Math.floor(essai.length / 16)); await jouer(essai.filter((_, i) => i % pas === 0).slice(0, 16), D.DATA); }
  return n * (lis(VITESSE) || 0);
}

/** Bande au-dessus du menu : avancement, puis cartes à ouvrir. */
function bande() {
  const b = el("bnn"), avant = b.hidden;
  if (!tache && !cartes) { b.hidden = true; return; }
  if (tache) {
    const n = tache.ids.length, av = ((tache.i + tache.part) / n) * 100, reste = tache.duree ? Math.max(0, tache.duree * (1 - av / 100)) : 0;
    b.innerHTML = `<span>${t("Notes :")} ${pct(Math.min(99, Math.round(av)))}<small>${te(tache.nom)}${n > 1 ? `, ${nb(tache.i + 1)} / ${nb(n)}` : ""}${reste ? `, ${minutes(reste)}` : ""}</small></span><b>${t("Voir")}</b><i style="width:${av}%"></i>`;
  } else b.innerHTML = `<span>${t(cartes.length > 1 ? "Tes notes sont prêtes" : "Ta note est prête")}<small>${t(cartes.length > 1 ? `${nb(cartes.length)} cartes à ouvrir` : "Une carte à ouvrir")}</small></span><b>${t("Ouvrir")}</b>`;
  b.hidden = false;
  if (avant) bouge(b, [{ translate: "0 100%", opacity: 0 }, { translate: "0 0", opacity: 1 }]);
}
/** Cartes de ces personnages, de la pire note à la meilleure. */
function ouvrirCartes(ctx, ids) {
  cartes = null; range(CARTES, null); bande();
  const l = ids.map((id) => ctx.compte.personnages[id]).filter(Boolean).map((p) => ({ p, x: noteDe(p) })).filter((y) => y.x && RANGS.includes(y.x.rang));
  l.sort((a, b) => valeurDe(a.x) - valeurDe(b.x));
  return l.length ? reveler(l.map(({ p, x }) => ({ p, rang: x.rang, valeur: p100(valeurDe(x)) }))) : null;
}

const redessine = (ctx) => () => { if (A.page === "personnages" || A.page === "classement") ctx.rafraichir(); };
const garderFile = () => range(FILE, { ids: tache.ids.slice(tache.i), lot: tache.lot, duree: tache.duree * (1 - tache.i / tache.ids.length) });
/** Met `ids` à calculer. Une file déjà en route les prend juste après le personnage en cours. */
async function noter(ctx, ids, { lot = false, duree = 0, apres = redessine(ctx), discret = () => false } = {}) {
  if (tache) {
    const suite = tache.ids.slice(tache.i + 1).filter((x) => !ids.includes(x));
    tache.ids = [...tache.ids.slice(0, tache.i + 1), ...ids.filter((x) => x !== tache.id), ...suite];
    garderFile(); tache.apres.push(apres); bande(); apres();
    return;
  }
  const T = (tache = { ids, i: 0, id: ids[0], nom: "", part: 0, lot, duree, apres: [apres], arret: new AbortController() }), faits = [];
  let libere;
  navigator.locks?.request(FILE, () => new Promise((ok) => { libere = ok; if (tache !== T) ok(); })); // un second onglet ne reprend pas la même file
  let rate = "";
  const dessine = () => { if (!document.activeElement?.matches("input, textarea, select")) for (const f of T.apres) f(); }; // jamais pendant une saisie
  for (; T.i < T.ids.length && !T.arret.signal.aborted; T.i++) {
    const p = ctx.compte.personnages[T.ids[T.i]];
    if (!p || p.supprime || !notable(p) || !aDesStats(p) || (T.lot && !aCalculer(ctx, p))) continue;
    Object.assign(T, { id: p.id, nom: p.nom, part: 0 });
    garderFile();
    bande(); dessine();
    if (vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres);
    else if (vuLot && el("dlg").open) feuilleNotes(ctx);
    try {
      const sig = signature(p), D = await lireDonnees(), x = preparer(ctx, p, D);
      const r = finirNote(x, await jouer(x.taches, D.DATA, (part) => { T.part = part; bande(); for (const b of document.querySelectorAll("[data-barre]")) b.style.width = `${(b.dataset.barre === "lot" ? (T.i + part) / T.ids.length : part) * 100}%`; }, T.arret.signal));
      notes()[p.id] = { ...r, sig, banc: banc.calcul, v: APP_VERSION };
      range(CLE, N);
      faits.push(p.id);
      if (C && C.pseudo) await envoyer(ctx, [p]).catch(() => dit("Note calculée, mais pas envoyée au classement."));
    } catch (e) { if (!T.arret.signal.aborted) rate = e.message; }
    T.id = null;
    if (T.i < T.ids.length - 1 && vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres);
  }
  tache = null;
  libere?.();
  range(FILE, null);
  if (vu && el("dlg").open && ctx.compte.personnages[vu]) feuilleNote(ctx, ctx.compte.personnages[vu], apres);
  if (rate) dit(`Calcul impossible : ${rate}`);
  // Une note déjà sous les yeux du joueur n'a pas besoin de carte.
  if (faits.length && !T.arret.signal.aborted && !(faits.length === 1 && ((vu === faits[0] && el("dlg").open) || discret()))) { cartes = T.lot ? aNoter(ctx).filter((p) => { const x = noteDe(p); return x && !x.vieux; }).map((p) => p.id) : faits; range(CARTES, cartes); }
  bande(); dessine();
  if (vuLot && el("dlg").open) feuilleNotes(ctx);
}
/** Au chargement : reprend la file et les cartes laissées par la visite précédente. */
export async function reprendreNotes(ctx) {
  el("bnn").onclick = () => { if (tache) feuilleNotes(ctx); else if (cartes) ouvrirCartes(ctx, cartes); };
  const f = lis(FILE);
  cartes = lis(CARTES);
  if (!f && !cartes) return;
  await chargerBanc();
  bande();
  if (f && Array.isArray(f.ids) && f.ids.length && !(navigator.locks && (await navigator.locks.query()).held.some((x) => x.name === FILE))) { if (ctx.nuage.configure && ctx.nuage.user) await lireClassement(ctx).catch(() => {}); noter(ctx, f.ids, { lot: f.lot, duree: f.duree || 0 }); }
}
let vuLot = false;
/** Feuille « Noter tous mes builds » : temps estimé, avancement, arrêt, cartes. */
export async function feuilleNotes(ctx) {
  const titre = `<h3>${t("Noter tous mes builds")}</h3>`, montre = (h, garde = false) => { ouvre(titre + h, { garde, apres: () => { vuLot = false; } }); vuLot = true; };
  if (tache) {
    montre(`<p>${t(`${nb(tache.i + 1)} sur ${nb(tache.ids.length)}`)} : <b>${te(tache.nom)}</b></p><div class="bar"><i data-barre="lot" style="width:${((tache.i + tache.part) / tache.ids.length) * 100}%"></i></div>
<p class="q">${t("Le calcul continue pendant que tu utilises le site. Si le téléphone met la page en pause, il reprendra là où il en était.")}</p><button class="sec" data-nst>${t("Arrêter")}</button>`, el("dlg").open);
    return;
  }
  const tous = aNoter(ctx);
  montre(`<p>${t("Mesure de la vitesse de ton appareil…")}</p>`);
  if (ctx.nuage.configure && !C) await lireClassement(ctx).catch(() => {});
  const l = tous.filter((p) => aCalculer(ctx, p));
  let duree = 0;
  try { duree = l.length ? await estimer(ctx, l) : 0; } catch (e) { if (vuLot) montre(`<p class="er" role="alert">${te(`Calcul impossible : ${e.message}`)}</p>`, true); return; }
  lotPret = { ids: l.map((p) => p.id), duree };
  if (!vuLot || !el("dlg").open || tache) return;
  const faites = tous.length - l.length;
  montre(`${l.length ? `<p>${t(l.length > 1 ? `${nb(l.length)} personnages à noter` : "1 personnage à noter")}${faites ? `, ${t(faites > 1 ? `${nb(faites)} déjà à jour` : "1 déjà à jour")}` : ""}.<br>${t("Temps estimé sur cet appareil :")} <b>${minutes(duree)}</b></p>
<p class="q">${t("Le calcul continue pendant que tu utilises le site. Si le téléphone met la page en pause, il reprendra là où il en était.")}</p><button class="go" data-nlo>${t("Lancer")}</button>` : `<p>${t(tous.length ? "Toutes tes notes sont à jour." : "Aucun personnage à noter : importe d'abord ton compte.")}</p>`}${faites ? `<button class="${l.length ? "sec" : "go"}" data-nca>${t("Ouvrir mes notes en cartes")}</button>` : ""}`, true);
}
let lotPret = null;
/** Gestes de la feuille ; true si le bouton était pour elle. */
export function gesteNotes(ctx, d) {
  if ("nto" in d) feuilleNotes(ctx);
  else if ("nlo" in d) { vuLot = false; ferme(); noter(ctx, lotPret.ids, { lot: true, duree: lotPret.duree }); }
  else if ("nst" in d) { vuLot = false; if (tache) tache.arret.abort(); ferme(); dit("Calcul arrêté. Les notes déjà finies sont gardées."); }
  else if ("nca" in d) { ferme(); ouvrirCartes(ctx, aNoter(ctx).filter((p) => { const x = noteDe(p); return x && !x.vieux; }).map((p) => p.id)); }
  else return false;
  return true;
}


/** Ce que la note dit, en une phrase. */
function sens(x) {
  if (x.objectifs) return x.rang[0] === "S" ? t("Ses statistiques atteignent tous les objectifs du guide.") : t(`Ses statistiques atteignent ${p100(x.objectifs.v)} des objectifs du guide.`);
  const d = Math.round(x.reliques * 100) - 100;
  return Math.abs(d) < 2 ? t("À cône et eidolons égaux, son équipe finit ses combats aussi vite qu'avec l'équipement de référence.")
    : t(`À cône et eidolons égaux, son équipe finit ses combats ${pct(Math.abs(d))} plus ${d > 0 ? "vite" : "lentement"} qu'avec l'équipement de référence.`);
}
/* ---------------------------------- classement ---------------------------------- */

/** { user, pseudo, photo, places } du joueur connecté ; null : pas encore lu. */
let C = null;
export const classementLu = () => C;
export const lireClassement = async (ctx) => {
  const user = ctx.nuage.user.id, [moi, places] = await Promise.all([ctx.nuage.inscritClassement(), ctx.nuage.placesClassement(banc.calcul)]);
  C = { user, pseudo: moi && moi.pseudo, photo: moi && moi.photo, places };
};
/** Envoie les notes à jour de ces personnages, puis relit les places. */
export async function envoyer(ctx, persos) {
  await ctx.nuage.envoyerNotes(persos.flatMap((p) => { const n = notable(p) && noteDe(p); return n && !n.vieux ? lignesClassement(p, n) : []; }), banc.calcul);
  await lireClassement(ctx);
}
/** Photo d'un joueur : personnage choisi, photo Discord ou Google, sinon son initiale (dessous, au cas où l'image ne se charge pas). */
export const visage = (photo, nom) => `<span class="vis"><s>${esc([...String(nom || "?")][0].toUpperCase())}</s>${photo ? img(/^\d+$/.test(photo) ? urlJeu(`icon/character/${photo}.png`) : photo).replace("<img", '<img referrerpolicy="no-referrer"') : ""}</span>`;
export const rangEn = (n) => t(n === 1 ? "1er" : `${nb(n)}e`);
function blocClassement(ctx, p) {
  const titre = `<h4>${t("Classement")}</h4>`;
  if (!ctx.nuage.configure) return `${titre}<p>${t("Connecte-toi pour te comparer aux autres joueurs de Layrical.")}</p><button class="lien" data-clo>${t("Se connecter")}</button>`;
  if (C && C.user !== ctx.nuage.user.id) C = null;
  if (!C) return `${titre}<p data-cla>${t("Chargement…")}</p>`;
  if (C.erreur) return `${titre}<p>${t("Le classement n'a pas pu être chargé.")}</p><button class="lien" data-cre>${t("Réessayer")}</button>`;
  if (!C.pseudo) return `${titre}<p>${t("Compare tes personnages à ceux des joueurs de Layrical qui participent.")}</p><button class="lien" data-cin>${t("Participer")}</button>`;
  const l = CATS.map((c) => [c, C.places[`${kitDe(p)} ${c}`]]).filter(([, x]) => x);
  return `${titre}${l.length ? `<table class="tlt">${l.map(([c, x]) => `<tr><th scope="row">${t(NOM_CAT[c])}</th><td><b>${rangEn(x.place)}</b> ${t(`sur ${nb(x.total)}`)}</td></tr>`).join("")}</table>` : `<p>${!importe(p) ? t("Ses statistiques sont remplies à la main : il n'entre pas au classement.") : t("Calcule sa note pour connaître ses places.")}</p>`}<button class="lien" data-cli>${t("Voir le classement")}</button> <button class="lien" data-cqu>${t("Ne plus participer")}</button>`;
}
export const NOM_CAT = { e0s0: "E0S0", e0s1: "E0S1", e2s1: "E2S1", libre: "Sans limite" };
/** Recharge la feuille si elle montre encore ce personnage. */
const revoir = (ctx, p, apres) => { if (vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres); };
async function inscription(ctx, er = "") {
  vu = null;
  const titre = `<h3>${t("Participer au classement")}</h3>`;
  ouvre(`${titre}<p>${t("Chargement…")}</p>`);
  let nom, photo;
  try { [nom, photo] = await Promise.all([ctx.nuage.nomClassement(), ctx.nuage.photoClassement()]); } catch { return ouvre(`${titre}<p>${t("Le classement n'a pas pu être chargé.")}</p>`); }
  if (!nom) return ouvre(`${titre}<p>${t("Ton compte Discord ou Google n'a pas de nom qu'on puisse montrer.")}</p>`);
  ouvre(`${titre}<div class="cli">${visage(photo, nom)}<p>${t("Voici ce que les autres verront :")} <b>${esc(nom)}</b></p></div><p>${t("La photo suivra ensuite celle de ton compte, chaque jour à 5 h (heure de Paris). Pour en montrer une autre, choisis un de tes personnages dans Compte, Mon profil.")}</p><p>${t("Les autres joueurs connectés verront ce nom, cette photo, tes personnages notés, leurs notes et leurs places, leurs statistiques principales, leurs eidolons, leur cône et la date. Jamais ton UID ni ton adresse e-mail.")}</p><p>${t("Tu peux arrêter quand tu veux : tout est alors effacé du classement.")}</p>
${er ? `<p class="er" role="alert">${te(er)}</p>` : ""}<button class="go" data-cok>${t("Participer avec ce nom et cette photo")}</button>`);
}
/** Gestes du classement ; true si le bouton était pour lui. `p` : le personnage de la feuille, null depuis la page Classement. */
export function gesteClassement(ctx, d, p, apres) {
  const suite = () => { if (p) feuilleNote(ctx, p, apres); else ferme(); apres(); }, rate = (e) => dit(`Classement : ${e.message}`);
  if ("clo" in d) connexion(ctx);
  else if ("cre" in d) { C = null; if (p) feuilleNote(ctx, p, apres); else apres(); }
  else if ("cin" in d) inscription(ctx);
  else if ("cli" in d) { ferme(); ctx.aller("classement", { sous: kitDe(p) }); }
  else if ("cok" in d) ctx.nuage.inscrireClassement().then(() => envoyer(ctx, ctx.compte.listePersos())).then(() => { dit("Tu participes au classement."); suite(); }, (e) => inscription(ctx, `Classement : ${e.message}`));
  else if ("cqu" in d) ctx.nuage.quitterClassement().then(() => { C = { ...C, pseudo: null, places: {} }; dit("Tes notes sont effacées du classement."); if (p) revoir(ctx, p, apres); else apres(); }, rate);
  else return false;
  return true;
}

export function feuilleNote(ctx, p, apres) {
  vu = p.id;
  const x = noteDe(p), obj = !!(x ? x.objectifs : objectifsDe(p, REF)), ici = tache && tache.id === p.id, refaire = aCalculer(ctx, p);
  const res = x ? `<div class="nob" data-rang="${x.rang}">${insigne(x.rang, `${t("Rang")} ${x.rang}`)}<p>${sens(x)}</p></div>
${obj ? `<table class="tlt">${x.objectifs.l.map(([k, v, vise]) => `<tr><th scope="row">${t(STATS[k])}</th><td><b>${v == null ? t("non lue") : valeur(k, v)}</b> ${t(`visé ${valeur(k, vise)}`)}</td></tr>`).join("")}</table><h4>${t("Vitesse de ses combats")}</h4>` : ""}
<table class="tlt"><tr><th scope="row">${t("Reliques, niveau et traces")}</th><td><b>${p100(x.reliques)}</b></td></tr><tr><th scope="row">${t("Avec ton cône et tes eidolons")}</th><td><b>${p100(x.force)}</b></td></tr><tr><th scope="row">${t("Améliorations utiles")}</th><td><b>${nb(x.utiles)}</b></td></tr></table>
<h4>${t(obj ? "La lettre selon les objectifs du guide" : "La lettre selon la note des reliques")}</h4>${echelle(x.rang)}
<p class="q">${t("100 % : l'équipement de référence. Un écart d'un point n'est pas sûr. Près d'une limite, la lettre peut donc changer d'un cran.")}${x.vieux ? ` <b>${t("Ce build ou le simulateur a changé depuis : relance le calcul.")}</b>` : ""}</p>` : `<p>${t("Le site joue des combats avec ton personnage, puis les mêmes avec l'équipement conseillé par le guide. La note dit ce que valent tes reliques.")}</p>`;
  const action = ici ? `<p>${t("Calcul en cours. Tu peux continuer à utiliser le site.")}</p><div class="bar"><i data-barre style="width:${tache.part * 100}%"></i></div>`
    : tache && tache.ids.includes(p.id, tache.i + 1) ? `<p>${t("Dans la file : son tour arrive.")}</p>`
      : !aDesStats(p) ? `<p>${t("Ses statistiques n'ont pas encore été lues : importe ton compte, ou remplis-les à la main.")}</p>`
        : !refaire ? "" : `<button class="go" data-nog>${t(x ? "Recalculer la note" : "Calculer la note")}</button>`;
  ouvre(`<h3>${t("Note du build")} ${te(p.nom)}</h3>${res}${action}${blocClassement(ctx, p)}<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm">
<li>${t("Équipement de référence : niveau 80, sans eidolon pour un 5★, avec le cône et les reliques du guide et 26 améliorations de sous-statistiques au plus.")}</li>
<li>${t("Son équipe est la meilleure de la tier list dans chacun des 4 modes. Ses alliés et les ennemis sont les mêmes pour tous les joueurs.")}</li>
<li>${t("La lettre compare à cône et eidolons égaux. Un joueur qui n'a pas le cône signature n'est donc pas pénalisé.")}</li>
<li>${t("S : aussi bien que le guide, à un point près. SS et SSS le dépassent. Le barème est le même pour tous.")}</li>
<li>${t(obj ? "Ses statistiques changent à peine la durée d'un combat. Sa lettre vient donc des objectifs du guide : la moyenne de ce qu'il en atteint, sans qu'une statistique en trop en rachète une qui manque." : "Pour un attaquant, la lettre vient de la vitesse de ses combats.")}</li></ul></details>`, { garde: !!ici || !!x, apres: () => { vu = null; } });
  if (ctx.nuage.configure && !C) lireClassement(ctx).catch(() => { C = { user: ctx.nuage.user.id, erreur: true }; }).then(() => revoir(ctx, p, apres));
}
export const lancerNote = (ctx, p, apres, page = false) => { if (!(tache && tache.id === p.id)) noter(ctx, [p.id], { apres, discret: () => page && A.page === "classement" }); };
