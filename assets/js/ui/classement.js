/**
 * classement.js — page Classement (demande du joueur, 31/12/2026) : on choisit un personnage, on voit qui est premier, dans quatre catégories (domain/note.js, CATS).
 * Les places viennent de la base (nuage.js, supabase/classement.sql) ; l'inscription et le calcul sont ceux de la note du build (note.js).
 */
import { t } from "../core/langue.js";
import { charger, ELEM_JEU, nomPerso, norm } from "./base.js";
import { urlJeu, urlElement, urlCone } from "./images.js";
import { A, el, esc, te, nb, pct, img, dit, peindre, surClic, surRetour, pilules } from "./coque.js";
import { STATS as NOMS } from "./personnages.js";
import { chargerBanc, notable, noteDe, droits, aCalculer, importe, enCalcul, lancerNote, envoyer, gesteClassement, classementLu, lireClassement, rangEn, NOM_CAT } from "./note.js";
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
const V = { cat: "e0s0", q: "" };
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

const onglets = () => `<div class="ong">${CATS.map((c) => `<button data-kc="${c}" aria-pressed="${V.cat === c}">${t(NOM_CAT[c])}</button>`).join("")}</div>`;
const connecte = () => ctx.nuage.configure;
/** Bandeau du haut : se connecter, participer, ou rien quand c'est déjà fait. */
function participer() {
  const C = classementLu();
  if (!connecte()) return `<p class="pun">${t("Connecte-toi pour voir le classement et y participer.")}</p><button class="go" data-clo>${t("Se connecter")}</button>`;
  if (L && L.erreur) return `<p class="pun">${t("Le classement n'a pas pu être chargé.")}</p><button class="sec" data-kr>${t("Réessayer")}</button>`;
  return C && !C.pseudo ? `<p class="pun">${t("Tu ne participes pas encore. Le nom de ton compte te sera montré avant de t'inscrire.")}</p><button class="go" data-cin>${t("Participer")}</button>`
    : C && !C.erreur ? `<p class="q">${t("Tu participes sous le nom")} <b>${esc(C.pseudo)}</b>. <button class="lien" data-cqu>${t("Ne plus participer")}</button></p>` : "";
}
function case_(k) {
  const p = D.P[k], x = L && L.premiers && L.premiers[`${k} ${V.cat}`], C = classementLu(), moi = C && C.places && C.places[`${k} ${V.cat}`];
  return `<button data-kp="${k}"><span class="im r${p.rarete}">${img(portrait(k), "", "", true)}</span><img class="el" src="${urlElement(ELEM_JEU[p.element])}" alt="">${moi ? `<u aria-label="${t("Ta place")} ${nb(moi.place)}">${rangEn(moi.place)}</u>` : ""}<span class="no">${nom(k)}</span><small>${x ? `<em>${esc(x.pseudo)}</em>` : L && L.premiers ? t("Place libre") : ""}</small></button>`;
}
function grilles() {
  const q = norm(V.q), l = Object.keys(D.P).filter((k) => !q || norm(`${t(nomPerso(D.P[k]))} ${D.P[k].nomEn}`).includes(q)), miens = new Set(ctx.compte.listePersos().map(kitDe));
  const recents = (a, b) => D.P[b].rarete - D.P[a].rarete || (Number(D.P[b].id) % 8000) - (Number(D.P[a].id) % 8000);
  return [["Tes personnages", l.filter((k) => miens.has(k))], [miens.size ? "Les autres personnages" : "Tous les personnages", l.filter((k) => !miens.has(k))]].filter(([, x]) => x.length)
    .map(([n, x]) => `<section class="pub"><h3>${t(n)}</h3><div class="gri">${x.sort(recents).map(case_).join("")}</div></section>`).join("") || `<p class="vid0">${t("Rien ne correspond.")}</p>`;
}
const accueil = () => `<div class="inf tls pus"><div class="tet"><button class="ret" data-na="base" aria-label="${t("Retour")}">‹</button><h2>${t("Classement")}</h2></div>
<p class="tli">${t("Choisis un personnage pour voir qui a le meilleur build parmi les joueurs de Layrical qui participent. Sous chaque portrait : le premier de la catégorie.")}</p>
${participer()}${onglets()}<p class="q">${t(REGLE[V.cat])}</p>
<input class="plq" id="kfq" type="search" value="${esc(V.q)}" placeholder="${t("Chercher")}" aria-label="${t("Chercher")}"><div id="kfl">${grilles()}</div></div>`;

const chiffre = (k, v) => (ENTIER.has(k) ? nb(v) : pct(nb(v, 1)));
const stats = (x) => `<span class="cls">${STATS.filter((k) => Number.isFinite(x[k])).map((k) => `<span>${t(NOMS[k])} <b>${chiffre(k, x[k])}</b></span>`).join("")}${Number.isFinite(x.utiles) ? `<span>${t("Améliorations utiles")} <b>${nb(x.utiles)}</b></span>` : ""}</span>`;
/** Les eidolons et le cône réels, seulement là où ils comptent. */
const vrai = (x) => (V.cat === "libre" ? ` <small>E${Number(x.eidolon)}${x.cone ? ` ${img(urlCone(x.cone))} S${Number(x.s)}` : ""}</small>` : "");
const ligne = (x) => `<li${x.moi ? ' class="moi"' : ""}><b class="pla">${nb(x.place)}</b><span><b>${esc(x.pseudo)}${x.moi ? ` <em>${t("Toi")}</em>` : ""}${vrai(x)}</b>${stats(x.stats || {})}</span><strong>${note100(x.note)}</strong></li>`;

/** Ce qui manque au joueur pour être dans cette catégorie, ou sa place. */
function maPlace(k) {
  const C = classementLu(), p = mien(k);
  if (!connecte() || !C || !C.pseudo) return participer();
  if (!p) return `<p class="pun">${t("Tu n'as pas ce personnage dans ton compte.")}</p>`;
  if (!importe(p)) return `<p class="pun">${t("Ses statistiques sont remplies à la main : il n'entre pas au classement.")}</p>`;
  const T = enCalcul(), ferme = droits(ctx, p)[V.cat], x = C.places[`${k} ${V.cat}`];
  if (T) return T.id === p.id ? `<div class="puc"><p>${t("Calcul en cours. Garde le site ouvert.")}</p><div class="bar"><i data-barre style="width:${T.part * 100}%"></i></div></div>` : `<p class="pun">${t("Un autre personnage est en cours de calcul.")}</p>`;
  const place = x ? `<p class="pun">${t("Ta place :")} <b>${rangEn(x.place)}</b> ${t(`sur ${nb(x.total)}`)}</p>` : ferme ? `<p class="pun"><b>${t("Catégorie fermée pour toi.")}</b> ${t(ferme)}</p>` : "";
  return `${place}${aCalculer(ctx, p) ? `<button class="go" data-kn>${t(x || noteDe(p) ? "Recalculer mes places" : "Calculer mes places")}</button><p class="q">${t("Une à deux minutes, plus sur téléphone. Tes places et ses statistiques principales seront visibles des autres joueurs connectés.")}</p>`
    : !x && !ferme ? `<button class="go" data-ke>${t("Envoyer ma note")}</button>` : ""}`;
}
function fiche(k) {
  const p = D.P[k], cle = `${k} ${V.cat}`, l = L && L.listes[cle], un = l && l[0];
  return `<div class="inf tls pus"><div class="tet"><button class="ret ret2" data-kh aria-label="${t("Retour")}">‹</button><h2>${t("Classement")} ${nom(k)}</h2></div>
${onglets()}<p class="q">${t(REGLE[V.cat])}</p>
${un ? `<div class="puh">${img(portrait(k))}<span><small>${t("En tête")}</small><b>${esc(un.pseudo)}</b>${t(`Note ${note100(un.note)}, sur ${nb(un.total)} joueurs classés.`)}</span></div>`
    : `<div class="puh">${img(portrait(k))}<span><small>${nom(k)}</small><b>${t(!connecte() ? "Classement réservé aux joueurs connectés" : l ? "Place libre" : L && L.erreur ? "Pas chargé" : "Chargement…")}</b>${l ? t("Personne n'est encore classé dans cette catégorie.") : ""}</span></div>`}
${maPlace(k)}
${l && l.length ? `<ol class="cll">${l.map(ligne).join("")}</ol>` : ""}
<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm"><li>${t("Le personnage joue les mêmes combats pour tout le monde, avec les mêmes alliés, dans les 4 modes.")}</li>
<li>${t("100 % : aussi vite que l'équipement conseillé par le guide, en E0 avec son cône S1. 120 % : 20 % plus vite. Un écart d'un point n'est pas sûr.")}</li>
${role({ id: k, voie: p.voie }) === "attaquant" ? "" : `<li>${t("Les statistiques d'un soutien ou d'un soigneur changent peu la durée d'un combat. E0S0, E0S1 et E2S1 le classent donc sur ses améliorations utiles : 26 valent 100 %. Sans limite le classe en combat.")}</li>`}
<li>${t("Les statistiques montrées sont celles du build ramené à la catégorie.")}</li>
<li>${t("La base du site vérifie les eidolons et le cône dans le compte enregistré du joueur. Les statistiques doivent venir de HoYoLAB ou de l'UID.")}</li></ul></details></div>`;
}
function rendre(doux) {
  const k = D.P[ctx.sous] ? ctx.sous : null;
  peindre({ html: k ? fiche(k) : accueil(), doux });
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
  else if (d.kp) ctx.aller("classement", { sous: d.kp });
  else if ("kh" in d) ctx.aller("classement");
  else if ("kr" in d) { L = null; rendreClassement(ctx); }
  else if ("kn" in d) lancerNote(ctx, mien(ctx.sous), apres, true);
  else if ("ke" in d) envoyer(ctx, [mien(ctx.sous)]).then(apres, () => dit("Le classement n'a pas pu être chargé."));
  else return gesteClassement(ctx, d, null, apres);
  return true;
});
