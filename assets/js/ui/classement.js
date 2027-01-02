/**
 * classement.js — page Classement (demande du joueur, 31/12/2026) : on choisit un personnage, on voit qui est premier, dans quatre catégories (domain/note.js, CATS).
 * Les places viennent de la base (nuage.js, supabase/classement.sql) ; l'inscription et le calcul sont ceux de la note du build (note.js).
 */
import { t } from "../core/langue.js";
import { charger, ELEM_JEU, nomPerso, norm } from "./base.js";
import { visageAffiche, styleVisage } from "./cadrages.js";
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
/* ---- maquettes : trois pages au choix, ?d=1|2|3 ---- */
const [MODELE, VAR] = new URLSearchParams(location.search).get("d") || "";
const CATX = { e0s0: ["Build seul", "E0S0"], e0s1: ["Avec cône signature", "E0S1"], e2s1: ["E2 et signature", "E2S1"], libre: ["Compte réel", "sans limite"] };
const REGX = { e0s0: "Tout le monde a E0 et le même cône : seules les reliques et les stats comptent.", e0s1: "Tout le monde a E0 et le cône signature S1.", e2s1: "Tout le monde a E2 et le cône signature S1.", libre: "Chacun garde ses vrais eidolons et son vrai cône." };
const cats = () => `<div class="ctx" role="group" aria-label="${t("Catégorie")}">${CATS.map((c) => `<button data-kc="${c}" aria-pressed="${V.cat === c}"><b>${CATX[c][0]}</b><small>${CATX[c][1]}</small></button>`).join("")}</div>`;
const tete = (k) => L && L.premiers && L.premiers[`${k} ${V.cat}`];
const moiX = () => { const C = classementLu(); return C && C.pseudo ? C : null; };
const filtre = (k) => { const q = norm(V.q); return !q || norm(`${t(nomPerso(D.P[k]))} ${D.P[k].nomEn}`).includes(q); };
const tri = (a, b) => maNote(b) - maNote(a) || D.P[b].rarete - D.P[a].rarete || (Number(D.P[b].id) % 8000) - (Number(D.P[a].id) % 8000);
/** Tous les personnages, selon ma situation : à rattraper, en tête, sans place, pas à moi. */
function lots() {
  const miens = new Set(ctx.compte.listePersos().map(kitDe)), r = { suit: [], tete: [], sans: [], pas: [] };
  for (const k of Object.keys(D.P)) { const m = place(k); r[m ? (m.place === 1 ? "tete" : "suit") : miens.has(k) ? "sans" : "pas"].push(k); }
  for (const l of Object.values(r)) l.sort(tri);
  return r;
}
const ecart = (k) => { const x = tete(k), n = maNote(k); return x && n >= 0 ? Math.round(x.note * 100) - Math.round(n * 100) : null; };
const cherche = () => `<input class="plq" id="kfq" type="search" value="${esc(V.q)}" placeholder="${t("Chercher un personnage")}" aria-label="${t("Chercher")}">`;
const sur = (n) => (n > 1 ? `sur ${nb(n)} joueurs` : "seul joueur classé");

/* 1. Le tableau */
const FIL = [["miens", "Mes personnages"], ["suit", "À rattraper"], ["tete", "Je suis 1er"], ["sans", "Pas encore classés"], ["pas", "Je ne l'ai pas"]];
function rang1(k) {
  const m = place(k), n = maNote(k), x = tete(k), e = ecart(k), moi = moiX();
  return `<tr data-kp="${k}"${m && m.place < 4 ? ` data-m="${m.place}"` : ""}><td class="pe"><button data-kp="${k}"><span class="im r${D.P[k].rarete}">${img(portrait(k), "", "", true)}</span><b>${nom(k)}</b></button></td>
<td class="plx"><span>${m ? `${insigne(m.place) || `<b>${rangEn(m.place)}</b>`}<small>${m.total > 1 ? `sur ${nb(m.total)}` : "seul classé"}</small>` : `<small>–</small>`}</span></td>
<td class="no">${n < 0 ? "<small>–</small>" : `<b>${note100(n)}</b><i style="--v:${Math.min(100, n / 1.4 * 100)}%"></i>`}</td>
<td class="un">${x ? `<span>${visage(x.photo, x.pseudo)}<b>${m && m.place === 1 ? "Toi" : esc(x.pseudo)}</b><small>${note100(x.note)}</small></span>` : "<small>Place libre</small>"}</td>
<td class="ec1">${m && m.place === 1 ? '<span class="ok">En tête</span>' : m && e !== null ? `<b>−${nb(e)}</b> <small>points</small>` : x ? "" : '<span class="li">À prendre</span>'}</td></tr>`;
}
function table1() {
  const l = lots(), T = { ...l, miens: [...l.suit, ...l.tete, ...l.sans].sort(tri) }, f = V.f || "miens", x = T[f].filter(filtre);
  return `<div class="fil" role="group">${FIL.map(([k, n]) => `<button data-kf="${k}" aria-pressed="${f === k}">${n} <b>${T[k].length}</b></button>`).join("")}</div>
<table class="tb1"><thead><tr><th>Personnage</th><th>Ta place</th><th class="no"><span>Ta note</span><em>100 % = guide</em></th><th>Le premier</th><th>Écart</th></tr></thead><tbody>${x.map(rang1).join("")}</tbody></table>${x.length ? "" : `<p class="vid0">${t("Rien ne correspond.")}</p>`}`;
}
const page1 = () => `<div class="arc acp acl p1">${entete("1506", "Classement", "Le meilleur build de chaque personnage, entre joueurs de Layrical.", 'data-na="base"')}
<div class="ba1">${cats()}<p>${REGX[V.cat]}</p>${cherche()}</div><div id="kfl">${table1()}</div></div>`;

/* 2. Personnage à gauche, podium à droite */
const choisi = () => { if (D.P[V.k]) return V.k; const l = lots(); return l.suit[0] || l.tete[0] || l.sans[0] || l.pas[0]; };
function rail() {
  const l = lots(), c = choisi();
  return [["À rattraper", l.suit], ["Tu es premier", l.tete], ["Pas encore classés", l.sans], ["Tu ne les as pas", l.pas]].map(([n, x]) => [n, x.filter(filtre)]).filter(([, x]) => x.length).map(([n, x]) => `<h3>${n} <small>${x.length}</small></h3><div>${x.map((k) => {
    const m = place(k), v = maNote(k);
    return `<button data-kv="${k}" aria-pressed="${k === c}"${m && m.place < 4 ? ` data-m="${m.place}"` : ""}><span class="im r${D.P[k].rarete}">${img(portrait(k), "", "", true)}</span><span class="nm"><b>${nom(k)}</b><small>${m ? `${m.total > 1 ? `${rangEn(m.place)} sur ${nb(m.total)}` : "Seul classé"}` : tete(k) ? `1er : ${esc(tete(k).pseudo)}` : "Place libre"}</small></span>${v < 0 ? "" : `<strong>${note100(v)}</strong>`}</button>`;
  }).join("")}</div>`).join("");
}
const compare2 = (l) => { const K = [...STATS, "utiles"].filter((k) => l.some((x) => Number.isFinite((x.stats || {})[k]))); return K.length && l.length > 1 ? `<table class="cp2"><tr><th></th>${l.map((x) => `<th scope="col">${x.moi ? "Toi" : esc(x.pseudo)}</th>`).join("")}</tr>${K.map((k) => { const M = Math.max(...l.map((x) => x.stats[k] || 0)); return `<tr><th scope="row">${t(k === "utiles" ? "Améliorations utiles" : NOMS[k])}</th>${l.map((x) => `<td${x.stats[k] === M ? ' class="top"' : ""}>${k === "utiles" ? nb(x.stats[k]) : chiffre(k, x.stats[k])}</td>`).join("")}</tr>`; }).join("")}</table>` : ""; };
const TEINTE = { Physical: "#d9d4cf", Fire: "#ff7350", Ice: "#62cdf7", Thunder: "#cf7bff", Wind: "#56dca6", Quantum: "#8f87ff", Imaginary: "#ffd95a" };
const pts = (a, b) => Math.round(a * 100) - Math.round(b * 100);
function phrase2(k, l) {
  const m = place(k), x = tete(k);
  if (m && m.place > 1) return `Tu es <b>${rangEn(m.place)}</b>. Il te manque <b>${nb(ecart(k))} points</b> pour passer devant ${esc(x.pseudo)}.`;
  if (m) return l && l[1] ? `Tu es <b>1er</b>, avec <b>${nb(pts(l[0].note, l[1].note))} points d'avance</b> sur ${esc(l[1].pseudo)}.` : "Tu es <b>1er</b>, et le seul joueur classé pour l'instant.";
  return x ? `<b>${esc(x.pseudo)}</b> tient la première place avec ${note100(x.note)}.` : "La première place est <b>libre</b>.";
}
/** Moi et celui à qui je me compare : le premier, ou le deuxième si je suis premier. */
const paire = (l) => { const moi = l.find((x) => x.moi); return moi ? [moi, l[0] === moi ? l[1] : l[0]] : [l[0], l[1]]; };
const lesCles = (l) => [...STATS, "utiles"].filter((k) => l.some((x) => x && Number.isFinite((x.stats || {})[k])));
const nomCle = (k) => t(k === "utiles" ? "Améliorations utiles" : NOMS[k]);
const val = (k, v) => (!Number.isFinite(v) ? "–" : k === "utiles" ? nb(v) : chiffre(k, v));
const signe = (k, d) => (Math.abs(d) < 0.05 ? "=" : (d > 0 ? "+" : "−") + val(k, Math.abs(d)));
const qui = (x) => (x.moi ? "Toi" : esc(x.pseudo));
/** A et C : tableau avec l'écart. */
function tableau(l) {
  const [a, b] = paire(l), K = lesCles([a, b]);
  return `<table class="cp2 cp3"><tr><th></th><th scope="col">${qui(a)}</th>${b ? `<th scope="col">${qui(b)}</th><th scope="col">Écart</th>` : ""}</tr>${K.map((k) => { const d = b ? (a.stats[k] || 0) - (b.stats[k] || 0) : 0; return `<tr><th scope="row">${nomCle(k)}</th><td>${val(k, a.stats[k])}</td>${b ? `<td class="lui">${val(k, b.stats[k])}</td><td class="${d < 0 ? "moins" : "plus"}">${signe(k, d)}</td>` : ""}</tr>`; }).join("")}</table>`;
}
/** B : chaque statistique en deux barres. */
function barres(l) {
  const [a, b] = paire(l);
  return `<div class="brr">${lesCles([a, b]).map((k) => { const M = Math.max(a.stats[k] || 0, b ? b.stats[k] || 0 : 0) * 1.04, d = b ? (a.stats[k] || 0) - (b.stats[k] || 0) : 0, r = (x, c) => `<span>${qui(x)}</span><i class="${c}" style="--v:${x.stats[k] / M * 100}%"></i><b>${val(k, x.stats[k])}</b>`; return `<div><h5>${nomCle(k)}${b ? `<em class="${d < 0 ? "moins" : "plus"}">${signe(k, d)}</em>` : ""}</h5>${r(a, "a")}${b ? r(b, "b") : ""}</div>`; }).join("")}</div>`;
}
/** La course : chaque joueur posé à sa note, le repère du guide, et moi qui avance du début de la piste jusqu'à ma note (style : .crs). */
let couru = "";
function course(l, cle) {
  const H = Math.max(1.1, l[0].note * 1.03), B = Math.min(0.7, Math.floor((l[Math.min(l.length, 8) - 1].note - 0.1) * 10) / 10), X = (n) => Math.max(0, (n - B) / (H - B) * 100), moi = l.find((x) => x.moi), n = (v) => Math.round(v * 100);
  const va = moi && cle !== couru;
  couru = cle;
  return `<div class="crs${va ? " va1" : ""}" style="--fin:${X((moi || l[0]).note)}%;--d:${n(B)};--n1:${n((moi || l[0]).note)}"><i class="pis"><i></i></i><span class="db">${note100(B)}</span><span class="gd" style="--x:${X(1)}%">Build du guide<b>${note100(1)}</b></span>${l.slice(0, 8).filter((x) => !x.moi).map((x) => `<span class="jr" style="--x:${X(x.note)}%">${visage(x.photo, x.pseudo)}<b>${note100(x.note)}</b></span>`).join("")}${moi ? `<span class="jr moi">${visage(moi.photo, moi.pseudo)}<b data-u="${pct("")}"><span class="vh">${note100(moi.note)}</span></b></span>` : ""}</div>`;
}
/** C : ce qui manque, en clair. */
function manque(l) {
  const [a, b] = paire(l), K = lesCles([a, b]).map((k) => [k, a.stats[k] || 0, b ? b.stats[k] || 0 : 0]), devant = b && l[0] === a;
  const R = b ? K.filter(([, x, y]) => (devant ? x - y : y - x) > 0.05) : K;
  return `<div class="mq"><h4>${!b ? "Ses statistiques" : devant ? `${a.moi ? "Ce que tu as" : `Ce que ${esc(a.pseudo)} a`} de plus que ${esc(b.pseudo)}` : `Ce que ${esc(b.pseudo)} a de plus que ${a.moi ? "toi" : esc(a.pseudo)}`}</h4><ul>${R.map(([k, x, y]) => `<li><span>${nomCle(k)}</span><b>${b ? "+" : ""}${val(k, b ? Math.abs(x - y) : x)}</b>${b ? `<small>${qui(a)} ${val(k, x)}<br>${qui(b)} ${val(k, y)}</small>` : ""}</li>`).join("")}</ul></div>`;
}
function scene() {
  const k = choisi(), p = D.P[k], v = visageAffiche(p.id), l = L && L.listes[`${k} ${V.cat}`], m = place(k), x = tete(k);
  const fo = v ? `<span class="fo aff" style="--vx:${v[0]};--vy:${v[1]}" aria-hidden="true">${img(`assets/img/affiches/${p.id}.webp`)}</span>` : `<span class="fo" aria-hidden="true">${img(urlJeu(`image/character_portrait_hd/${p.id}.png`))}</span>`;
  const pod = l ? podium(l).replace(/<table.*<\/table>|<span class="cls">.*/s, "") : "", n = l && l.length;
  const corps = !l ? `<p class="att">${t("Chargement…")}</p>` : !n ? pod : VAR === "d" ? `${course(l, `${k} ${V.cat}`)}${pod}${tableau(l)}` : VAR === "b" ? `${course(l, "")}${pod}${barres(l)}` : VAR === "c" ? `<div class="sce" style="--im:url('${new URL(urlJeu(`image/character_portrait_hd/${p.id}.png`), document.baseURI)}');${styleVisage(p.id)}">${pod}</div>${manque(l)}` : `${pod}${tableau(l)}`;
  return `<header>${VAR === "c" ? "" : fo}<div><h2>${img(urlElement(ELEM_JEU[p.element]), "", "elt")}${nom(k)}</h2><p>${phrase2(k, l)}</p></div>${m ? `<div class="mano"><small>Ta note</small><b>${note100(maNote(k))}</b><small>100 % = build du guide</small></div>` : ""}</header>${cats()}<p class="q">${REGX[V.cat]}</p>
<div class="podi">${corps}</div>${n > 3 ? `<ol class="cll" start="4">${l.slice(3).map(ligne).join("")}</ol>` : ""}${m || !mien(k) ? "" : `<div class="mien">${maPlace(k)}</div>`}`;
}
const page2 = () => `<div class="arc p2 v${VAR === "d" ? "a vb vd" : VAR}" style="--el:${TEINTE[D.P[choisi()].element] || "#fff"}"><aside><h1>Classement</h1>${cherche()}<div id="kfl">${rail()}</div></aside><section>${scene()}</section></div>`;

/* 3. Les joueurs, puis mes duels */
function joueurs() {
  const J = new Map(), C = moiX();
  for (const [k, x] of Object.entries((L && L.premiers) || {})) if (k.endsWith(` ${V.cat}`)) { const j = J.get(x.pseudo) || { pseudo: x.pseudo, photo: x.photo, n: 0, persos: [] }; j.n++; j.persos.push([k.split(" ")[0], x.note]); J.set(x.pseudo, j); }
  return [...J.values()].sort((a, b) => b.n - a.n).map((j) => ({ ...j, moi: C && j.pseudo === C.pseudo, persos: j.persos.sort((a, b) => b[1] - a[1]).map((x) => x[0]) }));
}
const duel = (k) => {
  const x = tete(k), n = maNote(k), e = ecart(k), m = place(k), C = moiX(), v = visageAffiche(D.P[k].id), h = Math.max(x.note, n), C1 = (p, no, c) => `<div class="${c}">${visage(p.photo, p.pseudo)}<span><small>${c === "j" ? "Toi" : esc(p.pseudo)}</small><b>${note100(no)}</b></span><i style="--v:${no / h * 100}%"></i></div>`;
  return `<button data-kp="${k}"><span class="fo" style="--vx:${(v || [0.5])[0]};--vy:${(v || [0, 0.3])[1]}">${img(v ? `assets/img/affiches/${D.P[k].id}.webp` : portrait(k))}</span><h4>${nom(k)}</h4><p>${rangEn(m.place)} sur ${nb(m.total)} · <b>encore ${nb(e)} points</b></p>${C1(x, x.note, "l")}${C1(C, n, "j")}</button>`;
};
const tuile = (k, bas) => `<button data-kp="${k}"><span class="im r${D.P[k].rarete}">${img(portrait(k), "", "", true)}</span><b>${nom(k)}</b><small>${bas}</small></button>`;
function corps3() {
  const l = lots(), f = (x) => x.filter(filtre), J = joueurs(), max = J.length ? J[0].n : 1, libre = f([...l.sans, ...l.pas]).filter((k) => !tete(k)), autres = f([...l.sans, ...l.pas]).filter((k) => tete(k));
  const bloc = (n, s, x, h) => (x.length ? `<section><h3>${n} <small>${x.length}</small></h3><p class="q">${s}</p>${h}</section>` : "");
  return `<section class="jou"><h3>Joueurs</h3><p class="q">Classés par nombre de premières places.</p><ol>${J.map((j, i) => `<li${j.moi ? ' class="moi"' : ""}>${insigne(i + 1) || `<b class="ra">${nb(i + 1)}</b>`}${visage(j.photo, j.pseudo)}<div><b class="psd">${esc(j.pseudo)}${j.moi ? " <em>Toi</em>" : ""}</b><i style="--v:${j.n / max * 100}%"></i></div><span class="tetes">${j.persos.slice(0, 5).map((k) => img(urlJeu(`icon/character/${D.P[k].id}.png`), nom(k))).join("")}</span><strong>${nb(j.n)}<small>${j.n > 1 ? "premières places" : "première place"}</small></strong></li>`).join("")}</ol></section>
${bloc("À rattraper", "Un autre joueur est devant toi.", f(l.suit), `<div class="du">${f(l.suit).sort((a, b) => ecart(a) - ecart(b)).map(duel).join("")}</div>`)}
${bloc("Tu es premier", "Ta note, et le nombre de joueurs classés.", f(l.tete), `<div class="tu">${f(l.tete).map((k) => tuile(k, `<strong>${note100(maNote(k))}</strong> ${place(k).total > 1 ? `sur ${nb(place(k).total)}` : "seul"}`)).join("")}</div>`)}
${bloc("Tenues par un autre", "Tu n'es pas encore classé ici.", autres, `<div class="tu">${autres.map((k) => tuile(k, `${esc(tete(k).pseudo)} ${note100(tete(k).note)}`)).join("")}</div>`)}
${bloc("Places libres", "Personne n'est classé : la première place est à prendre.", libre, `<div class="tu pt">${libre.map((k) => tuile(k, "")).join("")}</div>`)}`;
}
const page3 = () => `<div class="arc acp acl p3">${entete("1506", "Classement", "Qui a les meilleurs builds parmi les joueurs de Layrical ?", 'data-na="base"')}<div class="ba1">${cats()}<p>${REGX[V.cat]}</p>${cherche()}</div><div id="kfl">${corps3()}</div></div>`;
const contenu = () => (MODELE === "1" ? table1() : MODELE === "2" ? rail() : MODELE === "3" ? corps3() : grilles());

const accueil = () => MODELE === "1" ? page1() : MODELE === "2" ? page2() : MODELE === "3" ? page3() : `<div class="arc acp acl">${entete("1506", t("Classement"), t("Choisis un personnage et vois qui a le meilleur build parmi les joueurs de Layrical."), 'data-na="base"')}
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
  // La course attend d'être à l'écran : sur téléphone, elle est plus bas que le premier écran.
  const C1 = el("ec").querySelector(".va1");
  if (C1) new IntersectionObserver((e, o) => { if (e.some((x) => x.isIntersecting)) { C1.classList.add("vu"); o.disconnect(); } }, { threshold: 1 }).observe(C1);
  const lu = k || (MODELE === "2" && L && L.premiers ? choisi() : "");
  if (connecte()) lire(lu ? `${lu} ${V.cat}` : null);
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
document.addEventListener("input", (e) => { if (e.target.id === "kfq") { V.q = e.target.value; el("kfl").innerHTML = contenu(); } });
surClic((b, d) => {
  if (!ici()) return false;
  if (d.kc) { V.cat = d.kc; rendre(true); }
  else if (d.kf) { V.f = d.kf; rendre(true); }
  else if (d.kv) { V.k = d.kv; rendre(true); }
  else if (d.kt) { V.tri = d.kt; rendre(true); }
  else if (d.kp) ctx.aller("classement", { sous: d.kp });
  else if ("kh" in d) ctx.aller("classement");
  else if ("kr" in d) { L = null; rendreClassement(ctx); }
  else if ("kn" in d) lancerNote(ctx, mien(ctx.sous), apres, true);
  else if ("ke" in d) envoyer(ctx, [mien(ctx.sous)]).then(apres, () => dit("Le classement n'a pas pu être chargé."));
  else return gesteClassement(ctx, d, null, apres);
  return true;
});
