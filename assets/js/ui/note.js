/**
 * note.js — note du build d'un personnage (onglet Personnages) : lance les combats du banc (domain/note.js) et montre le résultat.
 * La note reste dans ce navigateur, avec l'empreinte du build noté : un build changé depuis le dit.
 * Classement : seulement pour qui s'inscrit (nuage.js, supabase/classement.sql). Une note part alors dès qu'elle est calculée. La page est dans classement.js.
 */
import { t, empreinte } from "../core/langue.js";
import { charger } from "./base.js";
import { ouvre, ferme, esc, te, nb, pct, dit, el, img } from "./coque.js";
import { connexion } from "./moncompte.js";
import { insigne } from "./insigne.js";
import { urlJeu } from "./images.js";
import { donneesCombat } from "./recherche.js";
import { jouerNote } from "../domain/calcul.js";
import { preparerNote, finirNote, partiesDuBanc, kitDe, lignesClassement, categories, CATS, RANGS, rangDe } from "../domain/note.js";
import { role } from "../domain/roles.js";
import { aDesStats } from "../domain/sim/profils.js";
import { trouverCone, coneParId } from "../domain/sim/catalogue-cones.js";
import { APP_VERSION } from "../config.js";

const CLE = "srt.notes", MODES = ["chaos", "fiction", "ombre", "arbitrage"];
let N = null, banc = null, SIG = null, tache = null, vu = null;
const notes = () => { if (!N) try { N = JSON.parse(localStorage.getItem(CLE) || "{}"); } catch { N = {}; } return N; };
/** Ce qui compte dans la note : tout le personnage, sauf ses notes, ses dates et ses autres builds. */
const signature = (p) => { const { builds, buildChoisi, notes: _, maj, exMaj, source, ...x } = p; return empreinte(JSON.stringify(x)); };
// Arrondi au point : rejouée sur d'autres graines, la mesure bouge d'environ 1 point (Castorice, Luciole).
/** Ce qu'il faut à ce personnage pour chaque lettre ; la sienne ressort. */
const echelle = (p, att, rang) => `<ul class="ech">${banc.seuils[kitDe(p)].map((s, i) => `<li${RANGS[i] === rang ? ' aria-current="true"' : ""}>${insigne(RANGS[i], RANGS[i])}<b>${att ? p100(s) : nb(s)}</b></li>`).join("")}</ul>`;
const p100 = (v) => pct(Math.round(v * 100));

export const chargerBanc = async () => { [banc, SIG] = await Promise.all([charger("data/reference/banc-note.json"), charger("data/reference/signatures.json").then((x) => x.cones)]); return banc; };
export const notable = (p) => !p.beta && !!banc && !!banc.equipes[kitDe(p)];
/** Note gardée, lettre selon les seuils actuels : { rang, force, reliques, utiles, ref, role, vieux } ou null. `vieux` : le build ou le calcul (banc.calcul) a changé depuis. */
export function noteDe(p) { const x = notes()[p.id]; return x ? { ...x, rang: rangDe(x, banc.seuils[kitDe(p)]), vieux: x.sig !== signature(p) || x.banc !== banc.calcul } : null; }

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

/** `page` : lancé depuis la page Classement, sans ouvrir la feuille. */
async function noter(ctx, p, apres, page) {
  tache = { id: p.id, part: 0 };
  const sig = signature(p);
  if (page) apres(); else feuilleNote(ctx, p, apres);
  try {
    const [persos, cones, D, ...m] = await Promise.all([charger("data/reference/persos.json"), charger("data/reference/cones.json"), donneesCombat({ personnages: {}, data: {} }), ...MODES.map((k) => charger(`data/modes/${k}.json`))]);
    const { aideAha, ...DATA } = D; // réglage du compte : le banc est le même pour tous
    const x = preparerNote(p, { banc, persos: persos.persos, cones: Object.values(cones.cones), parties: partiesDuBanc(banc, Object.fromEntries(MODES.map((k, i) => [k, m[i]]))), cats: C && C.pseudo ? Object.fromEntries(["e0s1", "e2s1"].map((c) => [c, droits(ctx, p)[c] ? null : SIG[p.gameId]])) : null });
    const r = finirNote(x, await jouerNote(x.taches, DATA, (part) => { tache.part = part; for (const b of document.querySelectorAll("[data-barre]")) b.style.width = `${part * 100}%`; }));
    notes()[p.id] = { ...r, sig, banc: banc.calcul, v: APP_VERSION };
    try { localStorage.setItem(CLE, JSON.stringify(N)); } catch { /* place insuffisante : gardée pour cette visite */ }
    if (C && C.pseudo) await envoyer(ctx, [p]).catch(() => dit("Note calculée, mais pas envoyée au classement."));
  } catch (e) { dit(`Calcul impossible : ${e.message}`); }
  tache = null;
  if (vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres);
  apres();
}

/** Ce que la note dit, en une phrase. */
function sens(x) {
  if (x.role !== "attaquant") return t(`Ses statistiques montrent ${nb(x.utiles)} améliorations utiles de sous-statistiques. L'équipement de référence en a ${nb(x.ref)}.`);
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
  const deja = C && C.pseudo, titre = `<h3>${t(deja ? "Ma photo au classement" : "Participer au classement")}</h3>`;
  ouvre(`${titre}<p>${t("Chargement…")}</p>`);
  let nom, photo;
  try { [nom, photo] = await Promise.all([ctx.nuage.nomClassement(), ctx.nuage.photoClassement()]); } catch { return ouvre(`${titre}<p>${t("Le classement n'a pas pu être chargé.")}</p>`); }
  if (!nom) return ouvre(`${titre}<p>${t("Ton compte Discord ou Google n'a pas de nom qu'on puisse montrer.")}</p>`);
  ouvre(`${titre}<div class="cli">${visage(photo, nom)}<p>${t("Voici ce que les autres verront :")} <b>${esc(nom)}</b></p></div><p>${t("Pour montrer une autre photo, choisis d'abord un de tes personnages dans Compte, Mon profil.")}</p><p>${t("Les autres joueurs connectés verront ce nom, cette photo, tes personnages notés, leurs notes et leurs places, leurs statistiques principales, leurs eidolons, leur cône et la date. Jamais ton UID ni ton adresse e-mail.")}</p><p>${t("Tu peux arrêter quand tu veux : tout est alors effacé du classement.")}</p>
${er ? `<p class="er" role="alert">${te(er)}</p>` : ""}<button class="go" data-cok>${t(deja ? "Montrer cette photo" : "Participer avec ce nom et cette photo")}</button>`);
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
  const x = noteDe(p), att = role({ id: kitDe(p), voie: p.voie }) === "attaquant", ici = tache && tache.id === p.id, refaire = aCalculer(ctx, p);
  const res = x ? `<div class="nob" data-rang="${x.rang}">${insigne(x.rang, `${t("Rang")} ${x.rang}`)}<p>${sens(x)}</p></div>
<table class="tlt"><tr><th scope="row">${t("Reliques, niveau et traces")}</th><td><b>${p100(x.reliques)}</b></td></tr><tr><th scope="row">${t("Avec ton cône et tes eidolons")}</th><td><b>${p100(x.force)}</b></td></tr><tr><th scope="row">${t("Améliorations utiles")}</th><td><b>${nb(x.utiles)}</b></td></tr></table>
<h4>${t(att ? "La lettre selon la note des reliques" : "La lettre selon les améliorations utiles")}</h4>${echelle(p, att, x.rang)}
<p class="q">${t("100 % : l'équipement de référence. Un écart d'un point n'est pas sûr. Près d'une limite, la lettre peut donc changer d'un cran.")}${x.vieux ? ` <b>${t("Ce build ou le simulateur a changé depuis : relance le calcul.")}</b>` : ""}</p>` : `<p>${t("Le site joue des combats avec ton personnage, puis les mêmes avec l'équipement conseillé par le guide. La note dit ce que valent tes reliques.")}</p>`;
  const action = ici ? `<p>${t("Calcul en cours. Garde le site ouvert.")}</p><div class="bar"><i data-barre style="width:${tache.part * 100}%"></i></div>`
    : tache ? `<p>${t("Un autre personnage est en cours de calcul.")}</p>`
      : !aDesStats(p) ? `<p>${t("Ses statistiques n'ont pas encore été lues : importe ton compte, ou remplis-les à la main.")}</p>`
        : !refaire ? "" : `<button class="go" data-nog>${t(x ? "Recalculer la note" : "Calculer la note")}</button>`;
  ouvre(`<h3>${t("Note du build")} ${te(p.nom)}</h3>${res}${action}${blocClassement(ctx, p)}<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm">
<li>${t("Équipement de référence : niveau 80, sans eidolon pour un 5★, avec le cône et les reliques du guide et 26 améliorations de sous-statistiques au plus.")}</li>
<li>${t("Son équipe est la meilleure de la tier list dans chacun des 4 modes. Ses alliés et les ennemis sont les mêmes pour tous les joueurs.")}</li>
<li>${t("La lettre compare à cône et eidolons égaux. Un joueur qui n'a pas le cône signature n'est donc pas pénalisé.")}</li>
<li>${t("S : aussi bien que le guide. SS et SSS le dépassent : environ 6 mois, puis plus d'un an de reliques cherchées pour lui seul.")}</li>
<li>${t(att ? "Pour un attaquant, la lettre vient de la vitesse de ses combats." : "Pour un soutien ou un soigneur, la lettre vient de ses améliorations utiles : ses statistiques changent à peine la durée d'un combat.")}</li></ul></details>`, { garde: !!ici || !!x, apres: () => { vu = null; } });
  if (ctx.nuage.configure && !C) lireClassement(ctx).catch(() => { C = { user: ctx.nuage.user.id, erreur: true }; }).then(() => revoir(ctx, p, apres));
}
export const lancerNote = (ctx, p, apres, page = false) => { if (!tache) noter(ctx, p, apres, page); };
