/**
 * classement.js — page Classement (demande du joueur, 31/12/2026) : on choisit un personnage, on voit qui est premier, dans quatre catégories (domain/note.js, CATS).
 * Une seule page (choix du joueur, 02/01/2027) : la liste des personnages à gauche, celui qu'on regarde à droite (?sous=).
 * Les places viennent de la base (nuage.js, supabase/classement.sql) ; l'inscription et le calcul sont ceux de la note du build (note.js).
 */
import { t } from "../core/langue.js";
import { charger, ELEM_JEU, nomPerso, norm } from "./base.js";
import { visageAffiche, styleVisage } from "./cadrages.js";
import { insigne } from "./insigne.js";
import { urlJeu, urlElement, urlCone } from "./images.js";
import { A, el, esc, te, nb, pct, img, dit, peindre, surClic, surRetour } from "./coque.js";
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
const TITRE = { e0s0: "Build seul", e0s1: "Avec cône signature", e2s1: "E2 et signature", libre: "Compte réel" };
/** Couleur de chaque élément, pour la liste et la course. */
const TEINTE = { Physical: "#d9d4cf", Fire: "#ff7350", Ice: "#62cdf7", Thunder: "#cf7bff", Wind: "#56dca6", Quantum: "#8f87ff", Imaginary: "#ffd95a" };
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

/** Les quatre catégories et la règle de celle qui est choisie. */
const onglets = () => `<div class="ctx" role="group" aria-label="${t("Classement")}">${CATS.map((c) => `<button data-kc="${c}" aria-pressed="${V.cat === c}"><b>${t(TITRE[c])}</b><small>${t(NOM_CAT[c])}</small></button>`).join("")}</div><p class="q">${t(REGLE[V.cat])}</p>`;
const connecte = () => ctx.nuage.configure;
/** Bandeau du haut : se connecter, participer, ou rien quand c'est déjà fait. */
function participer() {
  const C = classementLu();
  if (!connecte()) return `<p class="pun">${t("Connecte-toi pour voir le classement et y participer.")}</p><button class="go" data-clo>${t("Se connecter")}</button>`;
  if (L && L.erreur) return `<p class="pun">${t("Le classement n'a pas pu être chargé.")}</p><button class="sec" data-kr>${t("Réessayer")}</button>`;
  return C && !C.pseudo ? `<p class="pun">${t("Tu ne participes pas : rien n'est envoyé. Tu verras le nom et la photo montrés aux autres avant de dire oui.")}</p><button class="go" data-cin>${t("Participer")}</button>`
    : "";
}
/** Ma note dans la catégorie choisie, ou -1 : pas de note, build changé, ou carte pas encore ouverte. */
const maNote = (k) => { const p = mien(k), x = p && noteVisible(p), c = x && x.cats && x.cats[V.cat]; return c ? c.note : -1; };
const place = (k) => { const C = classementLu(); return C && C.places && C.places[`${k} ${V.cat}`]; };
const tete = (k) => L && L.premiers && L.premiers[`${k} ${V.cat}`];
const tri = (a, b) => maNote(b) - maNote(a) || D.P[b].rarete - D.P[a].rarete || (Number(D.P[b].id) % 8000) - (Number(D.P[a].id) % 8000);
/** Tous les personnages, selon ma situation : un autre est devant, je suis premier, pas classé, pas à moi. */
function lots() {
  const miens = new Set(ctx.compte.listePersos().map(kitDe)), r = { suit: [], tete: [], sans: [], pas: [] };
  for (const k of Object.keys(D.P)) { const m = place(k); r[m ? (m.place === 1 ? "tete" : "suit") : miens.has(k) ? "sans" : "pas"].push(k); }
  for (const l of Object.values(r)) l.sort(tri);
  return r;
}
const choisi = () => { if (D.P[ctx.sous]) return ctx.sous; const l = lots(); return l.suit[0] || l.tete[0] || l.sans[0] || l.pas[0]; };
function liste() {
  const l = lots(), c = choisi(), q = norm(V.q);
  return [["À rattraper", l.suit], ["Tu es premier", l.tete], [connecte() ? "Pas encore classés" : "Tes personnages", l.sans], ["Les autres personnages", l.pas]]
    .map(([n, x]) => [n, x.filter((k) => !q || norm(`${t(nomPerso(D.P[k]))} ${D.P[k].nomEn}`).includes(q))]).filter(([, x]) => x.length)
    .map(([n, x]) => `<h3>${t(n)} <small>${x.length}</small></h3><div>${x.map((k) => {
      const m = place(k), v = maNote(k), un = tete(k);
      return `<button data-kp="${k}" aria-pressed="${k === c}"${m && m.place < 3 ? ` data-m="${m.place}"` : ""}><span class="im">${img(portrait(k), "", "", true)}</span><span class="nm"><b>${nom(k)}</b><small>${m ? (m.total > 1 ? `${rangEn(m.place)} ${t(`sur ${nb(m.total)}`)}` : t("Seul classé")) : un ? `${rangEn(1)} · ${esc(un.pseudo)}` : L && L.premiers ? t("À prendre") : ""}</small></span>${v < 0 ? "" : `<strong>${note100(v)}</strong>`}</button>`;
    }).join("")}</div>`).join("") || `<p class="vid0">${t("Rien ne correspond.")}</p>`;
}

const chiffre = (k, v) => (!Number.isFinite(v) ? "–" : k === "utiles" || ENTIER.has(k) ? nb(v) : pct(nb(v, 1)));
const cles = (l) => [...STATS, "utiles"].filter((k) => l.some((x) => x && Number.isFinite((x.stats || {})[k])));
const nomCle = (k) => t(k === "utiles" ? "Améliorations utiles" : NOMS[k]);
const stats = (x) => `<span class="cls">${cles([{ stats: x }]).map((k) => `<span${k === "utiles" ? ' class="ut"' : ""}>${nomCle(k)} <b>${chiffre(k, x[k])}</b></span>`).join("")}</span>`;
/** Les eidolons et le cône réels, seulement là où ils comptent. */
const vrai = (x) => (V.cat === "libre" ? ` <small>E${Number(x.eidolon)}${x.cone ? ` ${img(urlCone(x.cone))} S${Number(x.s)}` : ""}</small>` : "");
const toi = (x) => (x.moi ? ` <em>${t("Toi")}</em>` : "");
const ligne = (x) => `<li${x.moi ? ' class="moi"' : ""}><b class="pla">${insigne(x.place) || nb(x.place)}</b>${visage(x.photo, x.pseudo)}<span><b class="psd">${esc(x.pseudo)}${toi(x)}</b>${vrai(x)}${stats(x.stats || {})}</span><strong>${note100(x.note)}</strong></li>`;
const marche = (x, i) => `<li data-m="${x ? Math.min(x.place, 3) : i + 1}" class="m${i + 1}${x ? "" : " libre3"}${x && x.moi ? " moi" : ""}">${x ? visage(x.photo, x.pseudo) : '<span class="vis"></span>'}<b class="psd">${x ? esc(x.pseudo) + toi(x) : t("À prendre")}</b>${x ? `<strong>${note100(x.note)}</strong>${vrai(x)}` : ""}<div>${insigne(x ? Math.min(x.place, 3) : i + 1, x ? rangEn(x.place) : "")}</div></li>`;
const podium = (l) => `<ol class="pod">${[0, 1, 2].map((i) => marche(l[i] || null, i)).join("")}</ol>`;
/** Moi et celui à qui je me compare : le premier, ou le deuxième si je suis premier. Sans moi : les deux premiers. */
const paire = (l) => { const moi = l.find((x) => x.moi); return moi ? [moi, l[0] === moi ? l[1] : l[0]] : [l[0], l[1]]; };
function ecarts(l) {
  const [a, b] = paire(l), A1 = a.stats || {}, B1 = (b && b.stats) || {}, qui = (x) => (x.moi ? t("Toi") : esc(x.pseudo)), K = cles([a, b]);
  const d = (k) => { const x = (A1[k] || 0) - (B1[k] || 0); return Math.abs(x) < 0.05 ? "<td>=</td>" : `<td class="${x < 0 ? "moins" : "plus"}">${x < 0 ? "−" : "+"}${chiffre(k, Math.abs(x))}</td>`; };
  return K.length ? `<table class="eca"><caption class="vh">${t("Statistiques")}</caption><tr><td></td><th scope="col">${qui(a)}</th>${b ? `<th scope="col">${qui(b)}</th><th scope="col">${t("Écart")}</th>` : ""}</tr>${K.map((k) => `<tr><th scope="row">${nomCle(k)}</th><td>${chiffre(k, A1[k])}</td>${b ? `<td class="lui">${chiffre(k, B1[k])}</td>${d(k)}` : ""}</tr>`).join("")}</table>` : "";
}
/** La course : chaque joueur posé à sa note, le repère du guide, et moi qui avance du début de la piste jusqu'à ma note quand `joue`. */
function course(l, joue) {
  const moi = l.find((x) => x.moi), lui = paire(l).find((x) => x && !x.moi), vus = [...l.slice(0, 8).filter((x) => !x.moi), ...(moi ? [moi] : [])], n = (v) => Math.round(v * 100);
  const H = Math.max(1.1, l[0].note * 1.03), B = Math.max(0, Math.min(0.7, Math.floor((Math.min(...vus.map((x) => x.note)) - 0.1) * 10) / 10)), X = (v) => (v - B) / (H - B) * 100;
  // Deux notes proches : leurs étiquettes s'écartent l'une de l'autre (--e : écart en % de la piste, --s : le côté).
  const e = moi && lui ? Math.abs(X(moi.note) - X(lui.note)) : 100, cote = (x) => (moi && lui && (x.note === lui.note ? x === l[0] : x.note > (x === moi ? lui : moi).note) ? 1 : -1);
  return `<div class="crs${joue && moi ? " va" : ""}" style="--fin:${X((moi || l[0]).note)}%;--n0:${n(B)};--n1:${n((moi || l[0]).note)};--e:${e}"><i class="pis"><i></i></i><span class="db">${note100(B)}</span><span class="gd" style="--x:${X(1)}%">${t("Build du guide")} <b>${note100(1)}</b></span>${vus.map((x) => `<span class="jr${x.moi ? " moi" : ""}" style="--x:${X(x.note)}%">${visage(x.photo, x.pseudo)}${x.moi ? `<b style="--s:${cote(x)}" data-u="${pct("")}"><span class="vh">${note100(x.note)}</span></b>` : x === lui ? `<b style="--s:${cote(x)}">${note100(x.note)}</b>` : ""}</span>`).join("")}</div>`;
}
const points = (n) => t(`${nb(n)} point${n > 1 ? "s" : ""}`);
/** Ma place et mon écart, en une phrase. */
function phrase(k, l) {
  const m = place(k), x = tete(k), [a, b] = l && l.length ? paire(l) : [], d = a && a.moi && b ? Math.round(Math.abs(a.note - b.note) * 100) : 0;
  if (m) return `${t("Tu es")} <b>${rangEn(m.place)}</b>${m.total === 1 ? `. ${t("Personne d'autre n'est classé pour l'instant.")}` : !d ? ` ${t(`sur ${nb(m.total)}`)}.` : m.place > 1 ? `. ${t("Il te manque")} <b>${points(d)}</b> ${t("pour passer devant")} ${esc(b.pseudo)}.` : `. <b>${points(d)}</b> ${t("d'avance sur")} ${esc(b.pseudo)}.`}`;
  return x ? `${t("Première place :")} <b>${esc(x.pseudo)}</b>, ${note100(x.note)}.` : L && L.premiers ? t("Première place à prendre") : "";
}

/** Ce qui manque au joueur pour être dans cette catégorie, ou de quoi recalculer. */
function maPlace(k) {
  const C = classementLu(), p = mien(k);
  if (!connecte() || !C || !C.pseudo) return participer();
  if (!p) return `<p class="pun">${t("Tu n'as pas ce personnage dans ton compte.")}</p>`;
  if (!importe(p)) return `<p class="pun">${t("Ses statistiques sont remplies à la main : il n'entre pas au classement.")}</p>`;
  const T = enCalcul(), ferme = droits(ctx, p)[V.cat], x = place(k);
  if (T && T.ids.includes(p.id, T.i)) return T.id === p.id ? `<div class="puc"><p>${t("Calcul en cours. Tu peux continuer à utiliser le site.")}</p><div class="bar"><i data-barre style="width:${T.part * 100}%"></i></div></div>` : `<p class="pun">${t("Dans la file : son tour arrive.")}</p>`;
  return `${!x && ferme ? `<p class="pun"><b>${t("Catégorie fermée pour toi.")}</b> ${t(ferme)}</p>` : ""}${aCalculer(ctx, p) ? `<button class="go" data-kn>${t(x || noteDe(p) ? "Recalculer mes places" : "Calculer mes places")}</button><p class="q">${t("Une à deux minutes, plus sur téléphone. Tes places et ses statistiques principales seront visibles des autres joueurs connectés.")}</p>`
    : !x && !ferme ? `<button class="go" data-ke>${t("Envoyer ma note")}</button>` : ""}`;
}
let vuPerso = "", vuListe = "";
function page() {
  const k = choisi(), p = D.P[k], C = classementLu(), cle = `${k} ${V.cat}`, l = L && L.listes[cle], v = visageAffiche(p.id), moi = l && l.find((x) => x.moi), note = moi ? moi.note : maNote(k), suite = l ? l.slice(3) : [];
  // Les entrées ne rejouent pas quand la page se redessine pour autre chose.
  const neuf = vuPerso !== k, joue = !!l && vuListe !== cle;
  vuPerso = k;
  if (l) vuListe = cle;
  const fond = v ? `<span class="fo" style="--vx:${v[0]};--vy:${v[1]}" aria-hidden="true">${img(`assets/img/affiches/${p.id}.webp`)}</span>` : `<span class="fo det" style="${styleVisage(p.id)}" aria-hidden="true">${img(urlJeu(`image/character_portrait_hd/${p.id}.png`))}</span>`;
  return `<div class="arc clt${neuf ? " neuf" : ""}${joue ? " joue" : ""}" style="--el:${TEINTE[p.element] || "var(--or)"}">
<aside><h1><button class="ret" data-na="base" aria-label="${t("Retour")}">‹</button>${t("Classement")}</h1>${C && C.pseudo ? `<p class="q">${t("Tu participes sous le nom")} <b>${esc(C.pseudo)}</b> <button class="lien" data-cin>${t("Mon inscription")}</button></p>` : ""}
<input class="plq" id="kfq" type="search" value="${esc(V.q)}" placeholder="${t("Chercher un personnage")}" aria-label="${t("Chercher un personnage")}"><div id="kfl">${liste()}</div></aside>
<section><header>${fond}<div><h2>${img(urlElement(ELEM_JEU[p.element]), "", "elt")}${nom(k)}</h2><p>${phrase(k, l)}</p></div>${note > 0 ? `<div class="mano"><small>${t("Ta note")}</small><b>${note100(note)}</b><small>${t("100 % = build du guide")}</small></div>` : ""}</header>${onglets()}
${!connecte() || L && L.erreur ? "" : !l ? `<p class="att">${t("Chargement…")}</p>` : `<div class="podi">${l.length ? course(l, joue) : ""}${podium(l)}${l.length ? ecarts(l) : `<p class="vid0">${t("Personne n'est encore classé dans cette catégorie.")}</p>`}</div>`}
<div class="mien">${maPlace(k)}</div>${suite.length ? `<ol class="cll" start="4">${suite.map(ligne).join("")}</ol>` : ""}
<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm"><li>${t("Le personnage joue les mêmes combats pour tout le monde, avec les mêmes alliés, dans les 4 modes.")}</li>
<li>${t("100 % : aussi vite que l'équipement conseillé par le guide, en E0 avec son cône S1. 120 % : 20 % plus vite. Un écart d'un point n'est pas sûr.")}</li>
${role({ id: k, voie: p.voie }) === "attaquant" ? "" : `<li>${t("Un soutien ou un soigneur est classé sur les DGT qu'il apporte à son équipe. S'il se joue de plusieurs façons, sa meilleure équipe est gardée.")}</li>`}
<li>${t("Les statistiques montrées sont celles du build ramené à la catégorie.")}</li>
<li>${t("La base du site vérifie les eidolons et le cône dans le compte enregistré du joueur. Les statistiques doivent venir de HoYoLAB ou de l'UID.")}</li></ul></details></section></div>`;
}
function rendre(doux) {
  const f = el("kfl"), y = f ? [f.scrollTop, f.scrollLeft] : null;
  peindre({ html: page(), doux });
  if (y && el("kfl")) [el("kfl").scrollTop, el("kfl").scrollLeft] = y;
  // La course attend d'être à l'écran : sur téléphone, elle est plus bas que le premier écran.
  const c = el("ec").querySelector(".crs.va");
  if (c) new IntersectionObserver((e, o) => { if (e.some((x) => x.isIntersecting)) { c.classList.add("vu"); o.disconnect(); } }, { threshold: 0.9 }).observe(c);
  if (connecte()) lire(L && L.premiers ? `${choisi()} ${V.cat}` : null);
}

export async function rendreClassement(c, doux = false) {
  ctx = c;
  if (!D) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try { await charge(); } catch { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-kr>${t("Réessayer")}</button></div>` }); }
    if (!ici()) return;
  }
  if (!doux) { L = null; vuPerso = vuListe = ""; } // on arrive : places du moment
  rendre(doux);
}

/* ---------------------------------- gestes ---------------------------------- */

const apres = () => { L = null; if (ici()) rendre(true); };
surRetour(() => { if (!ici() || A.pc) return false; ctx.aller("base"); return true; });
document.addEventListener("input", (e) => { if (e.target.id === "kfq") { V.q = e.target.value; el("kfl").innerHTML = liste(); } });
surClic((b, d) => {
  if (!ici()) return false;
  if (d.kc) { V.cat = d.kc; rendre(true); }
  else if (d.kp) { ctx.situer("classement", d.kp); rendre(true); }
  else if ("kr" in d) { L = null; rendreClassement(ctx); }
  else if ("kn" in d) lancerNote(ctx, mien(choisi()), apres, true);
  else if ("ke" in d) envoyer(ctx, [mien(choisi())]).then(apres, () => dit("Le classement n'a pas pu être chargé."));
  else return gesteClassement(ctx, d, null, apres);
  return true;
});
