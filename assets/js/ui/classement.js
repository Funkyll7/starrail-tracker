/**
 * classement.js — page Classement (demande du joueur, 31/12/2026) : on choisit un personnage, on voit qui est premier, dans quatre catégories (domain/note.js, CATS).
 * Les places viennent de la base (nuage.js, supabase/classement.sql) ; l'inscription et le calcul sont ceux de la note du build (note.js).
 */
import { t } from "../core/langue.js";
import { charger, ELEM_JEU, nomPerso, norm } from "./base.js";
import { insigne } from "./insigne.js";
import { urlJeu, urlElement, urlCone } from "./images.js";
import { A, el, esc, te, nb, pct, img, dit, peindre, surClic, surRetour, pilules } from "./coque.js";
import { STATS as NOMS } from "./personnages.js";
import { chargerBanc, notable, noteDe, noteVisible, droits, aCalculer, importe, enCalcul, lancerNote, envoyer, gesteClassement, classementLu, lireClassement, rangEn, visage, NOM_CAT } from "./note.js";
import { CATS, STATS, kitDe } from "../domain/note.js";
import { kitPour } from "../domain/sim/profils.js";
import { role } from "../domain/roles.js";

const REGLE = {
  e0s0: "Ouvert à tous. Le site enlève les eidolons et met le même cône facile à avoir à tout le monde : seul ton build compte.",
  e0s1: "Il faut avoir le cône signature. Le site enlève les eidolons et ramène ce cône à S1.",
  e2s1: "Il faut avoir au moins E2 et le cône signature. Le site ramène tout le monde à E2 et S1.",
  libre: "Le vrai build, avec tous ses eidolons et son cône.",
};
const ENTIER = new Set(["hp", "atk", "def", "spd"]);
const V = { cat: "e0s0", q: "", tri: "note" };
let ctx = null, D = null;
/** Lu dans la base : { user, premiers, listes: { "perso cat": lignes } }. Vidé quand mes notes changent. */
let L = null;

async function charge() {
  const [p, banc] = await Promise.all([charger("data/reference/persos.json"), chargerBanc()]);
  D = { banc, P: {} };
  for (const x of Object.values(p.persos)) { const k = kitPour({ nom: x.nom, gameId: String(x.id) }); if (banc.equipes[k]) D.P[k] = x; }
}
const portrait = (k) => urlJeu(`image/character_preview/${D.P[k].id}.png`);
const nom = (k) => te(nomPerso(D.P[k]));
const mien = (k) => ctx.compte.listePersos().find((p) => notable(p) && kitDe(p) === k);
const ici = () => A.page === "classement";
const note100 = (v) => pct(Math.round(v * 100));

/** Relit la base si le joueur a changé, puis redessine. `cle` : la liste à lire aussi. */
async function lire(cle) {
  const user = ctx.nuage.user.id, C = classementLu();
  if (!L || L.user !== user) L = { user, listes: {} };
  const l = L;
  if (l.encours || l.erreur) return;
  if (l.premiers && (!cle || l.listes[cle]) && C && C.user === user) return;
  l.encours = true;
  try {
    const [k, c] = (cle || "").split(" ");
    await Promise.all([
      C && C.user === user && !C.erreur ? null : lireClassement(ctx),
      l.premiers ? null : ctx.nuage.premiersClassement(D.banc.calcul).then((x) => { l.premiers = x; }),
      cle && !l.listes[cle] ? ctx.nuage.listeClassement(k, D.banc.calcul, c).then((x) => { l.listes[cle] = x; }) : null,
    ]);
  } catch { l.erreur = true; }
  l.encours = false;
  if (ici()) rendre(true);
}

/* ---------------------------------- écran ---------------------------------- */

/** Les quatre catégories et la règle de celle qui est choisie : en ligne sur téléphone, dans la colonne de gauche sur ordinateur. */
const onglets = () => `<nav class="cat" aria-label="${t("Classement")}">${CATS.map((c) => `<button data-kc="${c}" aria-pressed="${V.cat === c}"><span>${t(NOM_CAT[c])}</span></button>`).join("")}</nav><p class="q">${t(REGLE[V.cat])}</p>`;
const connecte = () => ctx.nuage.configure;
/** Bandeau du haut : se connecter, participer, ou rien quand c'est déjà fait. */
function participer() {
  const C = classementLu();
  if (!connecte()) return `<p class="pun">${t("Connecte-toi pour voir le classement et y participer.")}</p><button class="go" data-clo>${t("Se connecter")}</button>`;
  if (L && L.erreur) return `<p class="pun">${t("Le classement n'a pas pu être chargé.")}</p><button class="sec" data-kr>${t("Réessayer")}</button>`;
  return C && !C.pseudo ? `<p class="pun">${t("Tu ne participes pas : rien n'est envoyé. Tu verras le nom et la photo montrés aux autres avant de dire oui.")}</p><button class="go" data-cin>${t("Participer")}</button>`
    : C && !C.erreur ? `<div class="cli">${visage(C.photo, C.pseudo)}<p>${t("Tu participes sous le nom")} <b>${esc(C.pseudo)}</b><br>${t("Ta photo suit celle de ton compte, mise à jour chaque jour à 5 h (heure de Paris).")}<br><button class="lien" data-cin>${t("Mon inscription")}</button></p></div>` : "";
}
/** Ma note dans la catégorie choisie, ou -1 : pas de note, build changé, ou carte pas encore ouverte. */
const maNote = (k) => { const p = mien(k), x = p && noteVisible(p), c = x && x.cats && x.cats[V.cat]; return c ? c.note : -1; };
const premier = (x) => `<small>${x ? `<span>${rangEn(1)}</span>${visage(x.photo, x.pseudo)}<span>${esc(x.pseudo)}</span>` : L && L.premiers ? t("Première place à prendre") : ""}</small>`;
function case_(k) {
  const p = D.P[k], x = L && L.premiers && L.premiers[`${k} ${V.cat}`], moi = place(k), n = maNote(k), el5 = `<img class="el" loading="lazy" data-a src="${urlElement(ELEM_JEU[p.element])}" alt="">`, im = `<span class="im r${p.rarete}">${img(portrait(k), "", "", true)}</span>`;
  if (!moi) return `<button data-kp="${k}">${im}${el5}${n < 0 ? "" : `<u>${note100(n)}</u>`}<span class="no"><b>${nom(k)}</b>${premier(x)}</span></button>`;
  return `<button data-kp="${k}"${moi.place < 4 ? ` data-m="${moi.place}"` : ""}>${im}<span class="no"><b>${nom(k)}</b><span class="mpc" aria-label="${t("Ta place")} ${nb(moi.place)}">${insigne(moi.place) || rangEn(moi.place)}<small>${t(`sur ${nb(moi.total)}`)}</small>${n < 0 ? "" : `<strong>${note100(n)}</strong>`}</span>${moi.place === 1 ? `<small>${t("Tu es premier")}</small>` : x ? premier(x) : ""}</span></button>`;
}
const place = (k) => { const C = classementLu(); return C && C.places && C.places[`${k} ${V.cat}`]; };
/** Mes places d'abord, puis mes autres personnages, puis ceux que je n'ai pas. */
function grilles() {
  const q = norm(V.q), l = Object.keys(D.P).filter((k) => !q || norm(`${t(nomPerso(D.P[k]))} ${D.P[k].nomEn}`).includes(q)), miens = new Set(ctx.compte.listePersos().map(kitDe));
  const recents = (a, b) => D.P[b].rarete - D.P[a].rarete || (Number(D.P[b].id) % 8000) - (Number(D.P[a].id) % 8000), ordre = V.tri === "note" ? (a, b) => maNote(b) - maNote(a) || (place(a) || { place: 0 }).place - (place(b) || { place: 0 }).place || recents(a, b) : recents;
  const classes = l.filter(place), reste = l.filter((k) => !place(k));
  return [["Tes places", classes, "places"], [classes.length ? "Tes autres personnages" : "Tes personnages", reste.filter((k) => miens.has(k)), ""], [miens.size ? "Les autres personnages" : "Tous les personnages", reste.filter((k) => !miens.has(k)), miens.size ? "petit" : ""]].filter(([, x]) => x.length)
    .map(([n, x, c]) => `<h3>${t(n)} <small>${x.length}</small></h3><div class="${c === "places" ? "gmp" : `gal g-places ${c}`}">${x.sort(ordre).map(case_).join("")}</div>`).join("") || `<p class="vid0">${t("Rien ne correspond.")}</p>`;
}
/** Bandeau du haut : l'illustration du jeu derrière le titre. */
const entete = (id, titre, sous, retour) => `<header class="bdo"><span class="fo" aria-hidden="true">${img(urlJeu(`image/character_portrait_hd/${id}.png`))}</span><button class="ret" ${retour} aria-label="${t("Retour")}">‹</button><div><h2>${titre}</h2>${sous ? `<p>${sous}</p>` : ""}</div></header>`;
const accueil = () => `<div class="arc acp acl">${entete("1506", t("Classement"), t("Choisis un personnage et vois qui a le meilleur build parmi les joueurs de Layrical."), 'data-na="base"')}
<aside>${participer()}${onglets()}<input class="plq" id="kfq" type="search" value="${esc(V.q)}" placeholder="${t("Chercher")}" aria-label="${t("Chercher")}"><div class="ong" role="group" aria-label="${t("Trier par")}">${[["note", "Par note"], ["recent", "Récents"]].map(([k, n]) => `<button data-kt="${k}" aria-pressed="${V.tri === k}">${t(n)}</button>`).join("")}</div></aside><div id="kfl">${grilles()}</div></div>`;

const chiffre = (k, v) => (ENTIER.has(k) ? nb(v) : pct(nb(v, 1)));
const stats = (x) => `<span class="cls">${STATS.filter((k) => Number.isFinite(x[k])).map((k) => `<span>${t(NOMS[k])} <b>${chiffre(k, x[k])}</b></span>`).join("")}${Number.isFinite(x.utiles) ? `<span class="ut">${t("Améliorations utiles")} <b>${nb(x.utiles)}</b></span>` : ""}</span>`;
/** Les eidolons et le cône réels, seulement là où ils comptent. */
const vrai = (x) => (V.cat === "libre" ? ` <small>E${Number(x.eidolon)}${x.cone ? ` ${img(urlCone(x.cone))} S${Number(x.s)}` : ""}</small>` : "");
const toi = (x) => (x.moi ? ` <em>${t("Toi")}</em>` : "");
const ligne = (x) => `<li${x.moi ? ' class="moi"' : ""}><b class="pla">${insigne(x.place) || nb(x.place)}</b>${visage(x.photo, x.pseudo)}<span><b class="psd">${esc(x.pseudo)}${toi(x)}</b>${vrai(x)}${stats(x.stats || {})}</span><strong>${note100(x.note)}</strong></li>`;
/** Les trois premiers, puis leurs statistiques l'une sous l'autre, dans les mêmes colonnes que les marches. */
function podium(l) {
  const M = [0, 1, 2].map((i) => l[i] || null), cles = [...STATS, "utiles"].filter((k) => M.some((x) => x && Number.isFinite((x.stats || {})[k])));
  const marche = (x, i) => `<li data-m="${x ? Math.min(x.place, 3) : i + 1}" class="m${i + 1}${x ? "" : " libre3"}${x && x.moi ? " moi" : ""}">${x ? visage(x.photo, x.pseudo) : '<span class="vis"></span>'}<b class="psd">${x ? esc(x.pseudo) + toi(x) : t("À prendre")}</b>${x ? `<strong>${note100(x.note)}</strong>${vrai(x)}` : ""}<div>${insigne(x ? Math.min(x.place, 3) : i + 1, x ? rangEn(x.place) : "")}</div></li>`;
  const mieux = (k) => { const v = M.map((x) => (x && (x.stats || {})[k]) || 0), m = Math.max(...v); return v.filter((y) => y === m).length === 1 ? m : null; };
  const case1 = (x, k, i) => { const v = x && (x.stats || {})[k]; return `<td class="m${i + 1}${v && v === mieux(k) ? " top" : ""}">${Number.isFinite(v) ? (k === "utiles" ? nb(v) : chiffre(k, v)) : "–"}</td>`; };
  return `<ol class="pod">${M.map(marche).join("")}</ol>${cles.length && l.length > 1 ? `<table class="cmp"><caption class="vh">${t("Statistiques des trois premiers")}</caption>${cles.map((k) => `<tr><th scope="row">${t(k === "utiles" ? "Améliorations utiles" : NOMS[k])}</th>${M.map((x, i) => case1(x, k, i)).join("")}</tr>`).join("")}</table>` : l.length === 1 ? stats(l[0].stats || {}) : ""}`;
}

/** Ce qui manque au joueur pour être dans cette catégorie, ou sa place. */
function maPlace(k) {
  const C = classementLu(), p = mien(k);
  if (!connecte() || !C || !C.pseudo) return participer();
  if (!p) return `<p class="pun">${t("Tu n'as pas ce personnage dans ton compte.")}</p>`;
  if (!importe(p)) return `<p class="pun">${t("Ses statistiques sont remplies à la main : il n'entre pas au classement.")}</p>`;
  const T = enCalcul(), ferme = droits(ctx, p)[V.cat], x = C.places[`${k} ${V.cat}`];
  if (T && T.ids.includes(p.id, T.i)) return T.id === p.id ? `<div class="puc"><p>${t("Calcul en cours. Tu peux continuer à utiliser le site.")}</p><div class="bar"><i data-barre style="width:${T.part * 100}%"></i></div></div>` : `<p class="pun">${t("Dans la file : son tour arrive.")}</p>`;
  const place = x ? `<p class="mpl">${insigne(x.place)}<span>${t("Ta place :")} <b>${rangEn(x.place)}</b> ${t(`sur ${nb(x.total)}`)}</span></p>` : ferme ? `<p class="pun"><b>${t("Catégorie fermée pour toi.")}</b> ${t(ferme)}</p>` : "";
  return `${place}${aCalculer(ctx, p) ? `<button class="go" data-kn>${t(x || noteDe(p) ? "Recalculer mes places" : "Calculer mes places")}</button><p class="q">${t("Une à deux minutes, plus sur téléphone. Tes places et ses statistiques principales seront visibles des autres joueurs connectés.")}</p>`
    : !x && !ferme ? `<button class="go" data-ke>${t("Envoyer ma note")}</button>` : ""}`;
}
function fiche(k) {
  const p = D.P[k], l = L && L.listes[`${k} ${V.cat}`], suite = l ? l.slice(3) : [];
  const vide = !connecte() ? "" : L && L.erreur ? "" : !l ? `<p class="att">${t("Chargement…")}</p>` : `${podium(l)}${l.length ? "" : `<p class="vid0">${t("Personne n'est encore classé dans cette catégorie.")}</p>`}`;
  return `<div class="arc acp acl aclp">${entete(p.id, nom(k), "", "data-kh")}
<aside>${onglets()}</aside><div class="podi">${vide}</div><div class="mien">${maPlace(k)}</div>
${suite.length ? `<ol class="cll" start="4">${suite.map(ligne).join("")}</ol>` : ""}
<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm"><li>${t("Le personnage joue les mêmes combats pour tout le monde, avec les mêmes alliés, dans les 4 modes.")}</li>
<li>${t("100 % : aussi vite que l'équipement conseillé par le guide, en E0 avec son cône S1. 120 % : 20 % plus vite. Un écart d'un point n'est pas sûr.")}</li>
${role({ id: k, voie: p.voie }) === "attaquant" ? "" : `<li>${t("Un soutien ou un soigneur est classé sur les DGT qu'il apporte à son équipe. S'il se joue de plusieurs façons, sa meilleure équipe est gardée.")}</li>`}
<li>${t("Les statistiques montrées sont celles du build ramené à la catégorie.")}</li>
<li>${t("La base du site vérifie les eidolons et le cône dans le compte enregistré du joueur. Les statistiques doivent venir de HoYoLAB ou de l'UID.")}</li></ul></details></div>`;
}
function rendre(doux) {
  const k = D.P[ctx.sous] ? ctx.sous : null;
  const E = el("ec"), de = E.querySelector(".aclp") ? "fiche" : E.querySelector(".acl") ? "liste" : "";
  if (k && de === "liste") V.y = E.scrollTop;
  peindre({ html: k ? fiche(k) : accueil(), doux });
  if (!k && de === "fiche") E.scrollTop = V.y || 0; // retour à la liste, au même endroit
  pilules(el("ec"));
  if (connecte()) lire(k ? `${k} ${V.cat}` : null);
}

export async function rendreClassement(c, doux = false) {
  ctx = c;
  if (!D) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try { await charge(); } catch { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-kr>${t("Réessayer")}</button></div>` }); }
    if (!ici()) return;
  }
  if (!doux) L = null; // on arrive : places du moment
  rendre(doux);
}

/* ---------------------------------- gestes ---------------------------------- */

const apres = () => { L = null; if (ici()) rendre(true); };
surRetour(() => { if (!ici() || A.pc && !ctx.sous) return false; ctx.aller(ctx.sous ? "classement" : "base"); return true; });
document.addEventListener("input", (e) => { if (e.target.id === "kfq") { V.q = e.target.value; el("kfl").innerHTML = grilles(); } });
surClic((b, d) => {
  if (!ici()) return false;
  if (d.kc) { V.cat = d.kc; rendre(true); }
  else if (d.kt) { V.tri = d.kt; rendre(true); }
  else if (d.kp) ctx.aller("classement", { sous: d.kp });
  else if ("kh" in d) ctx.aller("classement");
  else if ("kr" in d) { L = null; rendreClassement(ctx); }
  else if ("kn" in d) lancerNote(ctx, mien(ctx.sous), apres, true);
  else if ("ke" in d) envoyer(ctx, [mien(ctx.sous)]).then(apres, () => dit("Le classement n'a pas pu être chargé."));
  else return gesteClassement(ctx, d, null, apres);
  return true;
});
