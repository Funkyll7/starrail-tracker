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
import { preparerNote, finirNote, partiesDuBanc, kitDe, lignesClassement, categories, objectifsDe, valeurDe, CATS, RANGS, seuilsDe, rangDe } from "../domain/note.js";
import { aDesStats, kitPour, NOM_KIT } from "../domain/sim/profils.js";
import { trouverCone, coneParId } from "../domain/sim/catalogue-cones.js";
import { signature } from "../domain/compte.js";
import { APP_VERSION } from "../config.js";

const CLE = "srt.notes", MODES = ["chaos", "fiction", "ombre", "arbitrage"];
let compte = null, banc = null, REF = null, SIG = null, STY = null, NOMS = null, tache = null, vu = null;
/** Les notes sont dans le compte : un autre appareil les retrouve. Celles d'avant la 1.254.0, gardées à part dans ce navigateur, y entrent. */
export function brancherNotes(c) {
  compte = c;
  const avant = lis(CLE);
  if (!avant) return;
  c.data.notesBuild = { ...avant, ...c.data.notesBuild };
  c.enregistrerLocal();
  range(CLE, null);
}
const notes = () => (compte && compte.data.notesBuild) || {};
// Arrondi au point : rejouée sur d'autres graines, la mesure bouge d'environ 1 point (Castorice, Luciole).
const p100 = (v) => pct(Math.round(v * 100));
/** Les lettres de E à SSS, ce qu'il faut pour chacune, et un curseur là où se trouve cette note. */
function echelle(x) {
  const v = valeurDe(x), bas = [0.5, ...[...seuilsDe(x.role)].reverse()], i = RANGS.length - 1 - RANGS.indexOf(x.rang), haut = bas[i + 1] || bas[i] + 0.05;
  const part = (i + Math.min(0.9, Math.max(0.1, (v - bas[i]) / (haut - bas[i])))) / bas.length;
  return `<div class="ech"><b class="cur" style="left:${(part * 100).toFixed(1)}%">${p100(v)}</b><ol>${bas.map((s, k) => { const r = RANGS[RANGS.length - 1 - k]; return `<li${r === x.rang ? ' aria-current="true"' : ""}>${insigne(r, r)}<span>${k ? p100(s) : ""}</span></li>`; }).join("")}</ol></div>`;
}
/** Barres comparées au guide : [nom, ce qui s'affiche, part du guide (1 : autant que lui), précision]. Le trait marque le guide, au même endroit sur toutes. */
function barres(l) {
  const max = Math.max(1.25, ...l.map(([, , v]) => v || 0));
  return `<div class="brs">${l.map(([n, a, v, plus = ""]) => `<div><span>${n}</span><b>${a}</b><i style="--v:${((Math.max(0, v || 0) / max) * 100).toFixed(1)}%;--u:${(100 / max).toFixed(1)}%"></i>${plus ? `<small>${plus}</small>` : ""}</div>`).join("")}</div>`;
}
const valeur = (k, v) => (["hp", "atk", "def", "spd"].includes(k) ? nb(v) : pct(nb(v, 1)));

export const chargerBanc = async () => {
  let persos, cones, styles;
  [banc, SIG, styles, persos, cones] = await Promise.all(["banc-note", "signatures", "styles", "persos", "cones"].map((f) => charger(`data/reference/${f}.json`)));
  SIG = SIG.cones; STY = styles.styles; REF = { banc, persos: persos.persos, cones: Object.values(cones.cones), styles: STY };
  NOMS = Object.fromEntries(Object.entries(REF.persos).filter(([id]) => !(id > 8000 && id % 2)).map(([id, p]) => { const k = kitPour({ nom: p.nom, gameId: id }); return [k, /NICKNAME/.test(p.nom) ? NOM_KIT[k] : p.nom]; }));
  return banc;
};
export const notable = (p) => !p.beta && !!banc && !!banc.equipes[kitDe(p)];
/** Calcul toujours valable : le même, ou un ancien qui ne change rien aux personnages jugés par l'épreuve (banc.pareil). */
const valable = (x) => x.banc === banc.calcul || (!!x.epreuve && (banc.pareil || []).includes(x.banc));
/** Note gardée, lettre selon les règles actuelles : { rang, force, reliques, objectifs, utiles, ref, role, vieux } ou null. `vieux` : le build ou le calcul (banc.calcul) a changé depuis. */
export function noteDe(p) {
  const gardee = notes()[p.id];
  if (!gardee) return null;
  const x = { ...gardee, objectifs: objectifsDe(p, REF, gardee.style) }; // sans combat : toujours selon les règles actuelles
  return { ...x, rang: rangDe(x), vieux: x.sig !== signature(p) || !valable(x) };
}

/** Catégories du classement ouvertes à ce personnage (null) ou fermées (la raison). */
export function droits(ctx, p) {
  const sig = SIG[p.gameId];
  return categories(p, { signature: sig, aCone: !!sig && ctx.compte.inventaireCones(trouverCone).some((c) => c.n !== 0 && (c.id === `j${sig}` || String((coneParId(c.id) || {}).idJeu) === sig)) });
}
/** Une note d'avant l'inscription, ou d'avant l'arrivée du cône signature, n'a pas toutes ses catégories. */
const sansPlaces = (ctx, p) => { const x = noteDe(p), d = droits(ctx, p); return !!(C && C.pseudo) && importe(p) && CATS.some((c) => !d[c] && !((x || {}).cats || {})[c]); };
const sansNote = (p) => { const x = noteDe(p); return !x || x.vieux; };
export const aCalculer = (ctx, p) => sansNote(p) || sansPlaces(ctx, p);
export const importe = (p) => ["hoyolab", "uid"].includes(p.source);
export const enCalcul = () => tache;

/* ------------------------- calcul en arrière-plan ------------------------- */
// `tache` : { ids, i, id, part, lot, arret }. Dans la file, « 12 » calcule la note du personnage 12 ; « +12 », joué après toutes les notes, ses autres catégories du
// classement. La file et les cartes à ouvrir restent dans ce navigateur : si le téléphone ferme la page, le calcul repart
// au personnage où il en était (reprendreNotes) ; chaque note finie est déjà gardée.
const FILE = "srt.file", CARTES = "srt.cartes", CACHEES = "srt.cachees", VITESSE = "srt.vitesse2", TEMPS = "srt.temps";
const lis = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const range = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sans stockage : pour cette visite */ } };
let cartes = null, donnees = null, cachees = lis(CACHEES) || [];
/** Nouvelle lettre à ne pas montrer : sa carte n'est pas encore ouverte. Par appareil, comme les cartes. */
export const carteEnAttente = (p) => cachees.includes(p.id);
const cacher = (l) => { cachees = l; range(CACHEES, l.length ? l : null); };
/** Ne cache plus que les lettres dont la carte attend vraiment. */
const devoiler = () => cacher(cachees.filter((id) => (cartes || []).includes(id)));
const lireDonnees = () => (donnees ||= (async () => {
  const [livres, D, ...m] = await Promise.all([charger("data/reference/temps-note.json"), donneesCombat({ personnages: {}, data: {} }), ...MODES.map((k) => charger(`data/modes/${k}.json`))]);
  const { aideAha, ...DATA } = D, gardes = lis(TEMPS) || {}; // aideAha : réglage du compte, le banc est le même pour tous
  // Combats de référence livrés avec le site, et ceux que cet appareil a déjà joués.
  return { DATA, livres: livres.calcul === banc.calcul ? livres.temps : {}, gardes: gardes.calcul === banc.calcul ? gardes.temps : {}, parties: partiesDuBanc(banc, Object.fromEntries(MODES.map((k, i) => [k, m[i]]))) };
})().catch((e) => { donnees = null; throw e; }));
const preparer = (ctx, p, { parties, livres, gardes }, places = false) => preparerNote(p, { ...REF, styles: STY, parties, temps: { ...livres, ...gardes }, ...(places ? { style: noteDe(p).style, cats: Object.fromEntries(["e0s1", "e2s1"].map((c) => [c, droits(ctx, p)[c] ? null : SIG[p.gameId]])) } : {}) });
/** Garde les combats joués, 400 mesures au plus : les plus anciennes partent d'abord. */
const retenir = (D, neufs) => { D.gardes = Object.fromEntries([...Object.entries(D.gardes).filter(([k]) => !(k in neufs)), ...Object.entries(neufs)].slice(-400)); range(TEMPS, { calcul: banc.calcul, temps: D.gardes }); };
/** Temps relatif de tâches : 10 combats du banc durent autant que 20 de l'épreuve (mesuré : 572 et 589 ms). */
const poids = (l) => l.reduce((a, x) => a + (x.parties[x.k].moitie.epreuve ? x.n / 20 : 1), 0);
/** Joue `taches` et retient la vitesse de cet appareil (ms par tâche du banc), sauf si la page a été mise en pause entre-temps. */
async function jouer(taches, DATA, surUne, arret) {
  if (!taches.length) return []; // tout est déjà connu
  const t0 = performance.now();
  let pause = document.hidden;
  const vu = () => { pause ||= document.hidden; };
  document.addEventListener("visibilitychange", vu);
  try {
    const r = await jouerNote(taches, DATA, surUne, arret), ms = (performance.now() - t0) / poids(taches), avant = lis(VITESSE);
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
    if (x && x.taches.length) { n += poids(x.taches); essai.push(x.taches[(i * 5) % x.taches.length]); }
    if (i % 4 === 3) await new Promise((ok) => setTimeout(ok)); // la page reste fluide
  }
  if (!lis(VITESSE) && !tache && essai.length) { const pas = Math.max(1, Math.floor(essai.length / 16)); await jouer(essai.filter((_, i) => i % pas === 0).slice(0, 16), D.DATA); }
  return n * (lis(VITESSE) || 0);
}

/** Où en est le classement, rempli après les lettres. */
function avancePlaces() {
  const combien = (l) => l.filter((x) => x[0] === "+").length, n = combien(tache.ids), i = n - combien(tache.ids.slice(tache.i)) + 1;
  return { i, n, av: ((i - 1 + tache.part) / n) * 100 };
}
/** Bande au-dessus du menu : avancement, puis cartes à ouvrir. */
function bande() {
  const b = el("bnn"), avant = b.hidden;
  if (!tache && !cartes) { b.hidden = true; return; }
  const fond = tache && tache.places ? avancePlaces() : null; // les lettres sont prêtes : il ne reste que le classement
  if (fond && !cartes) b.innerHTML = `<span>${t("Tes notes sont prêtes")}<small>${t(`Le classement continue en arrière-plan : ${nb(fond.i)} sur ${nb(fond.n)}`)}</small></span><b>${t("Voir")}</b><i style="width:${fond.av}%"></i>`;
  else if (tache && !fond) {
    const n = tache.ids.length, av = ((tache.i + tache.part) / n) * 100, reste = tache.duree ? Math.max(0, tache.duree * (1 - av / 100)) : 0;
    b.innerHTML = `<span>${t("Notes :")} ${pct(Math.min(99, Math.round(av)))}<small>${te(tache.nom)}${n > 1 ? `, ${nb(tache.i + 1)} / ${nb(n)}` : ""}${reste ? `, ${minutes(reste)}` : ""}</small></span><b>${t("Voir")}</b><i style="width:${av}%"></i>`;
  } else b.innerHTML = `<span>${t(cartes.length > 1 ? "Tes notes sont prêtes" : "Ta note est prête")}<small>${t(cartes.length > 1 ? `${nb(cartes.length)} cartes à ouvrir` : "Une carte à ouvrir")}${fond ? `. ${t("Le classement continue en arrière-plan.")}` : ""}</small></span><b>${t("Ouvrir")}</b>`;
  b.hidden = false;
  if (avant) bouge(b, [{ translate: "0 100%", opacity: 0 }, { translate: "0 0", opacity: 1 }]);
}
/** Cartes de ces personnages, de la pire note à la meilleure. Jamais une note à refaire : build changé, ou calcul d'une ancienne version. */
function ouvrirCartes(ctx, ids) {
  cartes = null; range(CARTES, null); bande(); devoiler();
  const l = ids.map((id) => ctx.compte.personnages[id]).filter(Boolean).map((p) => ({ p, x: noteDe(p) })).filter((y) => y.x && !y.x.vieux && RANGS.includes(y.x.rang));
  l.sort((a, b) => valeurDe(a.x) - valeurDe(b.x));
  return l.length ? reveler(l.map(({ p, x }) => ({ p, rang: x.rang, valeur: p100(valeurDe(x)) }))).then(() => { redessine(ctx)(); return proposer(ctx); }) : feuilleNotes(ctx);
}

const redessine = (ctx) => () => { if (A.page === "personnages" || A.page === "classement") ctx.rafraichir(); };
const garderFile = () => range(FILE, { ids: tache.ids.slice(tache.i), lot: tache.lot, duree: tache.duree * (1 - tache.i / tache.ids.length) });
const placesDe = (ctx, ids) => (C && C.pseudo ? ids.filter((x) => x[0] !== "+" && !ids.includes(`+${x}`) && importe(ctx.compte.personnages[x] || {})).map((x) => `+${x}`) : []);
/** Met `ids` à calculer. Une file déjà en route les prend juste après le personnage en cours. */
async function noter(ctx, ids, { lot = false, duree = 0, apres = redessine(ctx), discret = () => false } = {}) {
  if (tache) {
    const suite = tache.ids.slice(tache.i + 1).filter((x) => !ids.includes(x)), plus = ids.filter((x) => tache.places || x !== tache.id);
    tache.ids = [...tache.ids.slice(0, tache.i + 1), ...plus, ...suite.filter((x) => x[0] !== "+"), ...placesDe(ctx, plus), ...suite.filter((x) => x[0] === "+" && !plus.includes(x.slice(1)))];
    garderFile(); tache.apres.push(apres); bande(); apres();
    return;
  }
  ids = [...ids, ...placesDe(ctx, ids)];
  const T = (tache = { ids, i: 0, id: ids[0], nom: "", part: 0, lot, duree, apres: [apres], arret: new AbortController() }), faits = [];
  let libere;
  navigator.locks?.request(FILE, () => new Promise((ok) => { libere = ok; if (tache !== T) ok(); })); // un second onglet ne reprend pas la même file
  let rate = "";
  // Une note déjà sous les yeux du joueur n'a pas besoin de carte.
  const montrerCartes = () => {
    if (!faits.length || T.arret.signal.aborted || (faits.length === 1 && ((vu === faits[0] && el("dlg").open) || discret()))) { devoiler(); return; }
    cartes = T.lot && !T.vues ? aNoter(ctx).filter((p) => !sansNote(p)).map((p) => p.id) : [...new Set([...(cartes || []), ...faits])];
    T.vues = true; faits.length = 0;
    range(CARTES, cartes); bande(); devoiler();
  };
  const dessine = () => { if (!document.activeElement?.matches("input, textarea, select")) for (const f of T.apres) f(); }; // jamais pendant une saisie
  for (; T.i < T.ids.length && !T.arret.signal.aborted; T.i++) {
    const places = T.ids[T.i][0] === "+", p = ctx.compte.personnages[T.ids[T.i].slice(places ? 1 : 0)];
    if (!p || p.supprime || !notable(p) || !aDesStats(p) || (places ? sansNote(p) || !sansPlaces(ctx, p) : T.lot && !sansNote(p))) continue;
    if (!places) T.places = false; // un personnage ajouté pendant le classement : ses cartes attendent sa lettre
    else if (!T.places) { T.places = true; montrerCartes(); } // les lettres sont prêtes : le classement se remplit derrière
    Object.assign(T, { id: p.id, nom: p.nom, part: 0 });
    garderFile();
    bande(); dessine();
    if (vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres);
    else if (vuLot && el("dlg").open) feuilleNotes(ctx);
    try {
      const sig = signature(p), D = await lireDonnees(), x = preparer(ctx, p, D, places);
      const { neufs, ...r } = finirNote(x, await jouer(x.taches, D.DATA, (part) => { T.part = part; bande(); for (const b of document.querySelectorAll("[data-barre]")) b.style.width = `${(b.dataset.barre === "rang" ? avancePlaces().av / 100 : b.dataset.barre === "lot" ? (T.i + part) / T.ids.length : part) * 100}%`; }, T.arret.signal));
      retenir(D, neufs);
      delete r.objectifs; // refaits à chaque lecture
      if (!places) cacher([...new Set([...cachees, p.id])]);
      ctx.compte.enregistrerNote(p.id, places ? { ...notes()[p.id], ...r } : { ...r, sig, banc: banc.calcul, v: APP_VERSION });
      if (!places) faits.push(p.id);
      else if (C && C.pseudo) await envoyer(ctx, [p]).catch(() => dit("Note calculée, mais pas envoyée au classement."));
    } catch (e) { if (!T.arret.signal.aborted) rate = e.message; }
    T.id = null;
    if (T.i < T.ids.length - 1 && vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres);
  }
  tache = null;
  if (ctx.compte.sale) ctx.nuage.planifier();
  libere?.();
  range(FILE, null);
  if (vu && el("dlg").open && ctx.compte.personnages[vu]) feuilleNote(ctx, ctx.compte.personnages[vu], apres);
  if (rate) dit(`Calcul impossible : ${rate}`);
  if (!T.places) montrerCartes();
  bande(); dessine();
  if (vuLot && el("dlg").open) feuilleNotes(ctx);
}
/** Au chargement : reprend la file et les cartes laissées par la visite précédente. */
export async function reprendreNotes(ctx) {
  el("bnn").onclick = () => { if (tache && !(cartes && tache.places)) feuilleNotes(ctx); else if (cartes) ouvrirCartes(ctx, cartes); };
  const f = lis(FILE);
  cartes = lis(CARTES);
  if (!f && !cartes) return devoiler();
  await chargerBanc();
  cartes = (cartes || []).filter((id) => { const p = ctx.compte.personnages[id]; return p && notable(p) && !sansNote(p); }); // le site a pu changer de calcul depuis
  if (!cartes.length) { cartes = null; range(CARTES, null); }
  if (!f) devoiler(); // file en route : les lettres déjà finies attendent leurs cartes
  bande();
  if (f && Array.isArray(f.ids) && f.ids.length && !(navigator.locks && (await navigator.locks.query()).held.some((x) => x.name === FILE))) { if (ctx.nuage.configure && ctx.nuage.user) await lireClassement(ctx).catch(() => {}); noter(ctx, f.ids, { lot: f.lot, duree: f.duree || 0 }); }
}
let vuLot = false;
/** Feuille « Noter tous mes builds » : temps estimé, avancement, arrêt, cartes. */
export async function feuilleNotes(ctx) {
  const titre = `<h3>${t("Noter tous mes builds")}</h3>`, montre = (h, garde = false) => { ouvre(titre + h, { garde, apres: () => { vuLot = false; } }); vuLot = true; };
  if (tache && tache.places) {
    const f = avancePlaces();
    montre(`<p><b>${t("Tes notes sont prêtes.")}</b></p><p>${t(`Le classement continue en arrière-plan : ${nb(f.i)} sur ${nb(f.n)}`)}</p><div class="bar"><i data-barre="rang" style="width:${f.av}%"></i></div>
<p class="q">${t("Le site joue encore des combats pour tes places au classement. Si le téléphone met la page en pause, il reprendra là où il en était.")}</p><button class="sec" data-nst>${t("Arrêter")}</button>`, el("dlg").open);
    return;
  }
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
  else if ("cin" in d) { choix = null; participation(ctx); }
  else if ("cok" in d) repondre(ctx, true);
  else if ("cno" in d) repondre(ctx, false);
  else if ("nlo" in d) { vuLot = false; ferme(); noter(ctx, lotPret.ids, { lot: true, duree: lotPret.duree }); }
  else if ("nst" in d) { vuLot = false; if (tache) tache.arret.abort(); ferme(); dit("Calcul arrêté. Les notes déjà finies sont gardées."); }
  else if ("nca" in d) { ferme(); ouvrirCartes(ctx, aNoter(ctx).filter((p) => { const x = noteDe(p); return x && !x.vieux; }).map((p) => p.id)); }
  else return false;
  return true;
}


/** Ce que la note dit, en une phrase. */
function sens(x) {
  if (x.objectifs && !x.epreuve) return x.rang[0] === "S" ? t("Ses statistiques atteignent tous les objectifs du guide.") : t(`Ses statistiques atteignent ${p100(x.objectifs.v)} des objectifs du guide.`);
  return t(`À cône et eidolons égaux, son équipement vaut ${p100(x.reliques)} de celui du guide.`);
}
/* ---------------------------------- classement ---------------------------------- */

/** { user, pseudo, photo, places } du joueur connecté ; null : pas encore lu. */
let C = null;
export const classementLu = () => C;
export const lireClassement = async (ctx) => {
  const user = ctx.nuage.user.id, lirePlaces = () => ctx.nuage.placesClassement(banc.calcul);
  let [moi, places] = await Promise.all([ctx.nuage.inscritClassement(), lirePlaces()]);
  // Notes d'un ancien calcul toujours valables : renvoyées sous le nouveau, sans rejouer un combat.
  const reprises = moi ? aNoter(ctx).filter((p) => { const x = noteDe(p); return x && !x.vieux && x.banc !== banc.calcul && lignesClassement(p, x).length; }) : [];
  if (reprises.length) {
    await ctx.nuage.envoyerNotes(reprises.flatMap((p) => lignesClassement(p, noteDe(p))), banc.calcul);
    for (const p of reprises) ctx.compte.enregistrerNote(p.id, { ...notes()[p.id], banc: banc.calcul });
    ctx.nuage.planifier();
    places = await lirePlaces();
  }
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
  return `${titre}${l.length ? `<ul class="plc">${l.map(([c, x]) => `<li><span>${t(NOM_CAT[c])}</span>${insigne(x.place, rangEn(x.place)) || `<b>${rangEn(x.place)}</b>`}<small>${t(`sur ${nb(x.total)}`)}</small></li>`).join("")}</ul>` : `<p>${!importe(p) ? t("Ses statistiques sont remplies à la main : il n'entre pas au classement.") : t("Calcule sa note pour connaître ses places.")}</p>`}<button class="lien" data-cli>${t("Voir le classement")}</button> <button class="lien" data-cin>${t("Mon inscription")}</button>`;
}
export const NOM_CAT = { e0s0: "E0S0", e0s1: "E0S1", e2s1: "E2S1", libre: "Sans limite" };
/** Recharge la feuille si elle montre encore ce personnage. */
const revoir = (ctx, p, apres) => { if (vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres); };
/** Réponse du joueur, relue dans la base : { oui: null si jamais répondu, … } (nuage.js, apercuClassement). Rien n'est envoyé sans son oui, que la base exige aussi. */
let choix = null, propose = false;
const cadre = () => { const q = (k) => { const x = document.querySelector(`#dlg [data-${k}]`); return !!(x && x.checked); }; return [q("cnv"), q("cpv")]; };
/** La question oui / non, ou le réglage quand il a déjà répondu. Fermer sans répondre n'est ni oui ni non. */
async function participation(ctx, er = "") {
  vu = null;
  const titre = (x) => `<h3>${t(x)}</h3>`;
  if (!choix) {
    ouvre(`${titre("Classement des joueurs")}<p>${t("Chargement…")}</p>`);
    try { choix = await ctx.nuage.apercuClassement(); } catch { return ouvre(`${titre("Classement des joueurs")}<p>${t("Le classement n'a pas pu être chargé.")}</p>`); }
  }
  const x = choix, dedans = x.oui === true, photo = x.photo_compte ? x.vraie_photo : x.photo, nom = x.nom_compte ? x.vrai_nom : x.nom;
  const coche = (cle, oui, texte) => `<label class="coc"><input type="checkbox" data-${cle}${oui ? " checked" : ""}><span>${texte}</span></label>`;
  ouvre(`${titre(dedans ? "Tu participes au classement" : "Te comparer aux autres joueurs ?")}
<div class="cli" data-apc>${visage(photo, nom)}<p>${t(dedans ? "Les autres voient :" : "Les autres verraient :")} <b>${esc(nom)}</b></p></div>
${x.google && x.vrai_nom !== x.nom ? coche("cnv", x.nom_compte, t("Montrer le nom de mon compte Google")) : ""}${x.vraie_photo && x.vraie_photo !== x.photo ? coche("cpv", x.photo_compte, t("Montrer la photo de mon compte")) : ""}
<p>${t("Ils voient aussi tes personnages notés, leurs notes, leurs statistiques, leurs eidolons et leur cône. Jamais ton UID ni ton adresse e-mail.")}</p>
${er ? `<p class="er" role="alert">${te(er)}</p>` : ""}${dedans ? `<button class="go" data-cok>${t("Enregistrer")}</button><button class="sec" data-cno>${t("Ne plus participer")}</button><p class="q">${t("Arrêter efface aussitôt toutes tes notes du classement.")}</p>`
    : `<button class="go" data-cok>${t("Oui, participer")}</button><button class="sec" data-cno>${t("Non merci")}</button><p class="q">${t("Tes notes actuelles et les suivantes seront envoyées toutes seules. Tu peux changer d'avis quand tu veux, dans Compte ou sur la page Classement.")}</p>`}`);
  // L'aperçu suit les deux cases.
  for (const c of document.querySelectorAll("#dlg .coc input")) c.onchange = () => { const [n, p] = cadre(), q = n ? x.vrai_nom : x.nom; document.querySelector("#dlg [data-apc]").innerHTML = `${visage(p ? x.vraie_photo : x.photo, q)}<p>${t(dedans ? "Les autres voient :" : "Les autres verraient :")} <b>${esc(q)}</b></p>`; };
}
/** Après une première note, une fois par visite et tant qu'il n'a pas répondu. */
async function proposer(ctx) {
  if (propose || !ctx.nuage.configure || !aNoter(ctx).some((p) => importe(p) && !sansNote(p))) return;
  propose = true;
  try { choix = await ctx.nuage.apercuClassement(); } catch { return; }
  if (choix.oui === null && !document.querySelector("dialog[open]")) participation(ctx);
}
async function repondre(ctx, oui) {
  const [n, p] = cadre(), avant = choix && choix.oui;
  try { if (!banc) await chargerBanc(); await ctx.nuage.choisirClassement(oui, n, p); choix = null; await lireClassement(ctx); }
  catch (e) { return choix ? participation(ctx, `Classement : ${e.message}`) : dit(`Classement : ${e.message}`); }
  ferme();
  dit(oui ? (avant ? "C'est enregistré." : "Tu participes au classement. Tes places arrivent.") : avant ? "Tes notes sont effacées du classement." : "C'est noté : rien n'est envoyé.");
  redessine(ctx)();
  if (oui && !avant) { const l = placesDe(ctx, aNoter(ctx).filter((x) => !sansNote(x)).map((x) => x.id)); if (l.length) noter(ctx, l, { lot: true }); }
}
/** Gestes du classement ; true si le bouton était pour lui. `p` : le personnage de la feuille, null depuis la page Classement. */
export function gesteClassement(ctx, d, p, apres) {
  if ("clo" in d) connexion(ctx);
  else if ("cre" in d) { C = null; if (p) feuilleNote(ctx, p, apres); else apres(); }
  else if ("cli" in d) { ferme(); ctx.aller("classement", { sous: kitDe(p) }); }
  else return false;
  return true;
}

/** Équipement conseillé avec l'équipe retenue (styles.json) : ensembles et statistiques principales. */
const conseil = ({ guide: g } = {}) => (g ? `<p class="q"><b>${t("Équipement du guide avec cette équipe")}</b> ${g.sets.map((x) => `${x.n} × ${te(x.nom)}`).join(", ")}. ${[["corps", "Corps"], ["pieds", "Pieds"], ["sphere", "Sphère"], ["corde", "Corde"]].map(([k, n]) => `${t(n)} ${g.mains[k].split("/").map((m) => t(STATS[m.replace("_pct", "").replace(/^dmg_.*/, "dmg")])).join(" / ")}`).join(", ")}.</p>` : "");

export function feuilleNote(ctx, p, apres) {
  vu = p.id;
  const x = noteDe(p), obj = !!(x ? x.objectifs : objectifsDe(p, REF)), ici = tache && tache.id === p.id, refaire = aCalculer(ctx, p), epr = obj && !!STY[kitDe(p)];
  const suite = !!(x && x.styles && x.styles.length > 1), avec = (s) => s.equipe.filter((k) => k !== kitDe(p)).map((k) => esc(NOMS[k] || k)).join(", ");
  const res = x ? `<p class="sen">${sens(x)}</p>
<h4>${t(obj && !x.epreuve ? "La lettre selon les objectifs du guide" : "La lettre selon la note des reliques")}</h4>${echelle(x)}
<h4>${t("Sa note en combat")}</h4>
${barres([...(x.axes ? [[t("Appui : les DGT de l'équipe"), p100(x.axes[0]), x.axes[0]], [t("Survie : la force d'ennemi tenue"), p100(x.axes[1]), x.axes[1]]] : []), [t("Reliques, niveau et traces"), p100(x.reliques), x.reliques], [t("Avec ton cône et tes eidolons"), p100(x.force), x.force], ...(x.ref ? [[t("Améliorations utiles"), nb(x.utiles), x.utiles / x.ref, t(`Les sous-statistiques qui lui servent. L'équipement du guide en a ${nb(x.ref)}.`)]] : [])])}
<p class="q rpr">${t("Le trait : l'équipement du guide, 100 %.")}</p>
${x.epreuve || suite ? `<h4>${t(suite ? "Selon son équipe" : "Son équipe")}</h4><table class="tlt">${x.styles.map((s, i) => `<tr${suite && i === x.style ? ' class="top"' : ""}><th scope="row">${s.nom ? `${t(s.nom)} : ` : ""}${avec(s)}</th><td><b>${p100(s.v)}</b></td></tr>`).join("")}</table>${suite ? `<p class="q">${t("Il peut se jouer de plusieurs façons. La meilleure note est gardée.")}</p>` : ""}` : ""}
${obj ? `<h4>${t("Objectifs du guide, pour t'aider")}</h4>${barres(x.objectifs.l.map(([k, v, vise]) => [t(STATS[k]), `${v == null ? t("non lue") : valeur(k, v)} <small>${t(`visé ${valeur(k, vise)}`)}</small>`, v / vise]))}` : ""}${conseil((STY[kitDe(p)] || []).find((s) => `${s.equipe}` === `${((x.styles || [])[x.style] || {}).equipe}`))}
<p class="q">${t("50 % ou moins : le même personnage niveau 80, traces débloquées, mais sans aucune relique. Un écart de deux ou trois points n'est pas sûr. Près d'une limite, la lettre peut donc changer d'un cran.")}</p>${x.vieux ? `<p class="er">${t("Ce build ou le simulateur a changé depuis : relance le calcul.")}</p>` : ""}` : `<p class="sen">${t("Le site joue des combats avec ton personnage, puis les mêmes avec l'équipement conseillé par le guide. La note dit ce que valent tes reliques.")}</p>`;
  const action = ici ? `<p>${t("Calcul en cours. Tu peux continuer à utiliser le site.")}</p><div class="bar"><i data-barre style="width:${tache.part * 100}%"></i></div>`
    : tache && tache.ids.includes(p.id, tache.i + 1) ? `<p>${t("Dans la file : son tour arrive.")}</p>`
      : !aDesStats(p) ? `<p>${t("Ses statistiques n'ont pas encore été lues : importe ton compte, ou remplis-les à la main.")}</p>`
        : !refaire ? "" : `<button class="go" data-nog>${t(x ? "Recalculer la note" : "Calculer la note")}</button>`;
  ouvre(`<div class="tfi nbt r${p.rarete || 5}">${img(urlJeu(`image/character_portrait_hd/${p.gameId}.png`))}<div><p>${t("Note du build")}</p><h3>${te(p.nom)}</h3>${x ? insigne(x.rang, `${t("Rang")} ${x.rang}`) : ""}</div></div>${res}${action}${blocClassement(ctx, p)}<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm">
<li>${t("Équipement de référence : niveau 80, sans eidolon pour un 5★, avec le cône et les reliques du guide et 26 améliorations de sous-statistiques au plus.")}</li>
<li>${t(epr && x && x.axes ? "Son équipe joue les mêmes combats avec l'équipement du guide, puis avec le tien. Sa note est la moyenne de deux parts. Appui : les DGT de toute l'équipe. Survie : jusqu'à quelle force d'ennemi l'équipe reste debout. Sans aucune relique, il aurait 50 % ou moins." : epr ? "Son équipe joue deux fois le même combat : une fois avec l'équipement du guide, une fois avec le tien. Le site compare les DGT de toute l'équipe : ses bonus et ses propres DGT. Sans aucune relique, il aurait 50 % ou moins." : "Son équipe est la meilleure de la tier list dans chacun des 4 modes. Ses alliés et les ennemis sont les mêmes pour tous les joueurs.")}</li>
${epr || STY[kitDe(p)] ? `<li>${t("Ses équipes viennent des guides HoYoLAB et des équipes vraiment jouées (Prydwen). Chacune a sa propre référence.")}</li>` : ""}
<li>${t("La lettre compare à cône et eidolons égaux. Un joueur qui n'a pas le cône signature n'est donc pas pénalisé.")}</li>
<li>${t("S : aussi bien que le guide, à un point près. SS et SSS le dépassent.")} ${t("De A à D, il faut un peu plus à un soutien ou à un soigneur : même un équipement moyen lui donne déjà une bonne note.")}</li>
${epr ? "" : `<li>${t(obj ? "Aucune équipe essayée ne juge bien son équipement en combat. Sa lettre vient donc des objectifs du guide : la moyenne de ce qu'il en atteint, sans qu'une statistique en trop en rachète une qui manque." : "Pour un attaquant, la note vient de la vitesse de ses combats. Sans aucune relique, il aurait 50 % ou moins.")}</li>`}</ul></details>`, { garde: !!ici || !!x, apres: () => { vu = null; } });
  if (ctx.nuage.configure && !C) lireClassement(ctx).catch(() => { C = { user: ctx.nuage.user.id, erreur: true }; }).then(() => revoir(ctx, p, apres));
}
export const lancerNote = (ctx, p, apres, page = false) => { if (!(tache && tache.id === p.id)) noter(ctx, [p.id], { apres, discret: () => page && A.page === "classement" }); };
