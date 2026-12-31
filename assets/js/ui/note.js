/**
 * note.js — note du build d'un personnage (onglet Personnages) : lance les combats du banc (domain/note.js) et montre le résultat.
 * La note reste dans ce navigateur, avec l'empreinte du build noté : un build changé depuis le dit.
 * Classement : seulement pour qui s'inscrit (nuage.js, supabase/classement.sql). Une note part alors dès qu'elle est calculée.
 */
import { t, empreinte } from "../core/langue.js";
import { charger } from "./base.js";
import { ouvre, esc, te, nb, pct, dit, el, img } from "./coque.js";
import { urlCone } from "./images.js";
import { connexion } from "./moncompte.js";
import { donneesCombat } from "./recherche.js";
import { jouerNote } from "../domain/calcul.js";
import { preparerNote, finirNote, partiesDuBanc, kitDe, ligneClassement, SEUILS_UTILES, RANGS } from "../domain/note.js";
import { aDesStats } from "../domain/sim/profils.js";
import { APP_VERSION } from "../config.js";

const CLE = "srt.notes", MODES = ["chaos", "fiction", "ombre", "arbitrage"];
let N = null, banc = null, tache = null, vu = null;
const notes = () => { if (!N) try { N = JSON.parse(localStorage.getItem(CLE) || "{}"); } catch { N = {}; } return N; };
/** Ce qui compte dans la note : tout le personnage, sauf ses notes, ses dates et ses autres builds. */
const signature = (p) => { const { builds, buildChoisi, notes: _, maj, exMaj, source, ...x } = p; return empreinte(JSON.stringify(x)); };
// Arrondi au point : rejouée sur d'autres graines, la mesure bouge d'environ 1 point (Castorice, Luciole).
const p100 = (v) => pct(Math.round(v * 100));

export const chargerBanc = async () => { banc = await charger("data/reference/banc-note.json"); };
export const notable = (p) => !p.beta && !!banc && !!banc.equipes[kitDe(p)];
/** Note gardée : { rang, force, reliques, utiles, ref, role, vieux } ou null. `vieux` : le build ou le calcul (banc.calcul) a changé depuis. */
export function noteDe(p) { const x = notes()[p.id]; return x ? { ...x, vieux: x.sig !== signature(p) || x.banc !== banc.calcul } : null; }

async function noter(ctx, p, apres) {
  tache = { id: p.id, part: 0 };
  const sig = signature(p);
  feuilleNote(ctx, p, apres);
  try {
    const [persos, cones, D, ...m] = await Promise.all([charger("data/reference/persos.json"), charger("data/reference/cones.json"), donneesCombat({ personnages: {}, data: {} }), ...MODES.map((k) => charger(`data/modes/${k}.json`))]);
    const { aideAha, ...DATA } = D; // réglage du compte : le banc est le même pour tous
    const x = preparerNote(p, { banc, persos: persos.persos, cones: Object.values(cones.cones), parties: partiesDuBanc(banc, Object.fromEntries(MODES.map((k, i) => [k, m[i]]))) });
    const r = finirNote(x, await jouerNote(x.taches, DATA, (part) => { tache.part = part; const b = vu === p.id && el("dlg").querySelector("[data-barre]"); if (b) b.style.width = `${part * 100}%`; }));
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
  if (x.role !== "attaquant") return t(`Ses statistiques montrent ${nb(x.utiles)} améliorations utiles de sous-statistiques. L'équipement de référence en a ${x.ref}.`);
  const d = Math.round(x.reliques * 100) - 100;
  return Math.abs(d) < 2 ? t("À cône et eidolons égaux, son équipe finit ses combats aussi vite qu'avec l'équipement de référence.")
    : t(`À cône et eidolons égaux, son équipe finit ses combats ${pct(Math.abs(d))} plus ${d > 0 ? "vite" : "lentement"} qu'avec l'équipement de référence.`);
}
/* ---------------------------------- classement ---------------------------------- */

/** { user, pseudo, places } du joueur connecté ; null : pas encore lu. */
let C = null;
const lireClassement = async (ctx) => {
  const user = ctx.nuage.user.id, [pseudo, places] = await Promise.all([ctx.nuage.inscritClassement(), ctx.nuage.placesClassement(banc.calcul)]);
  C = { user, pseudo, places };
};
/** Envoie les notes à jour de ces personnages, puis relit les places. */
async function envoyer(ctx, persos) {
  await ctx.nuage.envoyerNotes(persos.map((p) => { const n = notable(p) && noteDe(p); return n && !n.vieux ? ligneClassement(p, n, banc.calcul) : null; }).filter(Boolean));
  await lireClassement(ctx);
}
const rangEn = (n) => t(n === 1 ? "1er" : `${nb(n)}e`);
function blocClassement(ctx, p) {
  const titre = `<h4>${t("Classement")}</h4>`;
  if (!ctx.nuage.configure) return `${titre}<p>${t("Connecte-toi pour te comparer aux autres joueurs de Layrical.")}</p><button class="lien" data-clo>${t("Se connecter")}</button>`;
  if (C && C.user !== ctx.nuage.user.id) C = null;
  if (!C) return `${titre}<p data-cla>${t("Chargement…")}</p>`;
  if (C.erreur) return `${titre}<p>${t("Le classement n'a pas pu être chargé.")}</p><button class="lien" data-cre>${t("Réessayer")}</button>`;
  if (!C.pseudo) return `${titre}<p>${t("Compare tes personnages à ceux des joueurs de Layrical qui participent.")}</p><button class="lien" data-cin>${t("Participer")}</button>`;
  const x = C.places[kitDe(p)];
  return `${titre}<p>${x ? `<b>${rangEn(x.place)}</b> ${t(`sur ${nb(x.total)} joueurs de Layrical`)}` : !["hoyolab", "uid"].includes(p.source) ? t("Ses statistiques sont remplies à la main : il n'entre pas au classement.") : t("Calcule sa note pour connaître sa place.")}</p><button class="lien" data-cli>${t("Voir le classement")}</button> <button class="lien" data-cqu>${t("Ne plus participer")}</button>`;
}
/** Recharge la feuille si elle montre encore ce personnage. */
const revoir = (ctx, p, apres) => { if (vu === p.id && el("dlg").open) feuilleNote(ctx, p, apres); };
async function inscription(ctx, er = "") {
  vu = null;
  const titre = `<h3>${t("Participer au classement")}</h3>`;
  ouvre(`${titre}<p>${t("Chargement…")}</p>`);
  let nom;
  try { nom = await ctx.nuage.nomClassement(); } catch { return ouvre(`${titre}<p>${t("Le classement n'a pas pu être chargé.")}</p>`); }
  if (!nom) return ouvre(`${titre}<p>${t("Ton compte Discord ou Google n'a pas de nom qu'on puisse montrer.")}</p>`);
  ouvre(`${titre}<p>${t("Tu y seras sous le nom de ton compte connecté :")} <b>${esc(nom)}</b></p><p>${t("Les autres joueurs connectés verront ce nom, tes personnages notés, leur note, leurs eidolons, leur cône et la date. Jamais ton UID ni ton adresse e-mail.")}</p><p>${t("Tu peux arrêter quand tu veux : tout est alors effacé du classement.")}</p>
${er ? `<p class="er" role="alert">${te(er)}</p>` : ""}<button class="go" data-cok>${t("Participer sous ce nom")}</button>`);
}
async function listeClassement(ctx, p) {
  const titre = `<h3>${t("Classement")} ${te(p.nom)}</h3>`;
  vu = null;
  ouvre(`${titre}<p>${t("Chargement…")}</p>`);
  let l;
  try { l = await ctx.nuage.listeClassement(kitDe(p), banc.calcul); } catch { return ouvre(`${titre}<p>${t("Le classement n'a pas pu être chargé.")}</p>`); }
  const x = C && C.places[kitDe(p)];
  ouvre(`${titre}<p class="q">${t("Note à eidolons et cône égaux, sur les mêmes combats. Même note, même place.")}</p>${l.length ? `<table class="tlt cla2"><tbody>${l.map((y) => `<tr${y.moi ? ' class="moi"' : ""}><th scope="row"><b>${nb(y.place)}</b> ${esc(y.pseudo)}</th><td><small>E${Number(y.eidolon)}</small>${y.cone ? `${img(urlCone(y.cone))}<small>S${Number(y.s)}</small>` : ""} <b>${p100(y.note)}</b></td></tr>`).join("")}</tbody></table>` : `<p>${t("Personne n'a encore noté ce personnage.")}</p>`}${x && !l.some((y) => y.moi) ? `<p>${t("Toi :")} <b>${rangEn(x.place)}</b> ${t(`sur ${nb(x.total)} joueurs de Layrical`)}</p>` : ""}`);
}
/** Gestes du classement ; true si le bouton était pour lui. */
export function gesteClassement(ctx, d, p, apres) {
  const rate = (e) => dit(`Classement : ${e.message}`);
  if ("clo" in d) connexion(ctx);
  else if ("cre" in d) { C = null; feuilleNote(ctx, p, apres); }
  else if ("cin" in d) inscription(ctx);
  else if ("cli" in d) listeClassement(ctx, p);
  else if ("cok" in d) ctx.nuage.inscrireClassement().then(() => envoyer(ctx, ctx.compte.listePersos())).then(() => { dit("Tu participes au classement."); feuilleNote(ctx, p, apres); }, (e) => inscription(ctx, `Classement : ${e.message}`));
  else if ("cqu" in d) ctx.nuage.quitterClassement().then(() => { C = { ...C, pseudo: null, places: {} }; dit("Tes notes sont effacées du classement."); revoir(ctx, p, apres); }, rate);
  else return false;
  return true;
}

export function feuilleNote(ctx, p, apres) {
  vu = p.id;
  const x = noteDe(p), ici = tache && tache.id === p.id;
  const res = x ? `<div class="nob" data-rang="${x.rang}"><b>${x.rang}</b><p>${sens(x)}</p></div>
<table class="tlt"><tr><th scope="row">${t("Reliques, niveau et traces")}</th><td><b>${p100(x.reliques)}</b></td></tr><tr><th scope="row">${t("Avec ton cône et tes eidolons")}</th><td><b>${p100(x.force)}</b></td></tr><tr><th scope="row">${t("Améliorations utiles")}</th><td><b>${nb(x.utiles)}</b></td></tr></table>
<p class="q">${t("100 % : l'équipement de référence. Un écart d'un point n'est pas sûr. Près d'une limite, la lettre peut donc changer d'un cran.")}${x.vieux ? ` <b>${t("Ce build ou le simulateur a changé depuis : relance le calcul.")}</b>` : ""}</p>` : `<p>${t("Le site joue des combats avec ton personnage, puis les mêmes avec l'équipement conseillé par le guide. La note dit ce que valent tes reliques.")}</p>`;
  const action = ici ? `<p>${t("Calcul en cours. Garde le site ouvert.")}</p><div class="bar"><i data-barre style="width:${tache.part * 100}%"></i></div>`
    : tache ? `<p>${t("Un autre personnage est en cours de calcul.")}</p>`
      : !aDesStats(p) ? `<p>${t("Ses statistiques n'ont pas encore été lues : importe ton compte, ou remplis-les à la main.")}</p>`
        : x && !x.vieux ? "" : `<button class="go" data-nog>${t(x ? "Recalculer la note" : "Calculer la note")}</button>`;
  ouvre(`<h3>${t("Note du build")} ${te(p.nom)}</h3>${res}${action}${blocClassement(ctx, p)}<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm">
<li>${t("Équipement de référence : niveau 80, sans eidolon pour un 5★, avec le cône et les reliques du guide et 26 améliorations de sous-statistiques.")}</li>
<li>${t("Son équipe est la meilleure de la tier list dans chacun des 4 modes. Ses alliés et les ennemis sont les mêmes pour tous les joueurs.")}</li>
<li>${t("La lettre compare à cône et eidolons égaux. Un joueur qui n'a pas le cône signature n'est donc pas pénalisé.")}</li>
<li>${t(`Repères : ${SEUILS_UTILES.map((n, i) => `${RANGS[i]} dès ${n}`).join(", ")} améliorations utiles. Pour un attaquant, c'est la vitesse obtenue en combat avec autant d'améliorations.`)}</li>
<li>${t("Pour un soutien ou un soigneur, la lettre vient de ses statistiques : au-delà de quelques seuils, elles changent à peine la durée d'un combat.")}</li></ul></details>`, { garde: !!ici || !!x, apres: () => { vu = null; } });
  if (ctx.nuage.configure && !C) lireClassement(ctx).catch(() => { C = { user: ctx.nuage.user.id, erreur: true }; }).then(() => revoir(ctx, p, apres));
}
export const lancerNote = (ctx, p, apres) => { if (!tache) noter(ctx, p, apres); };
