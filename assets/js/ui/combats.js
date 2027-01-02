/**
 * combats.js — accueil et écran Combats : choix du mode, étages (cristaux, oiseaux, emblèmes, pièces d'échecs), fiche de l'étage,
 * recherche des équipes et résultat. Repris de la maquette « Menus de Layrical ».
 * Écrans : home (accueil), avant (étages), etage, rech (recherche en cours), res (équipes).
 */
import { t, EN, dictionnaire } from "../core/langue.js";
import { charger, nomPerso } from "./base.js";
import { styleVisage } from "./cadrages.js";
import { urlJeu, urlMonstre, urlPerso, urlCone, urlSet, idSet, idPerso, ordreJeu } from "./images.js";
import { A, el, esc, te, nb, pct, par, img, badgeBeta, limiteBeta, bouge, suite, MONTE, SAUTE, RM, pilules, pose, morph, anim, ouvre, ferme, dit, peindre, surClic, surRetour } from "./coque.js";
import { animer, eclat } from "./effets.js";
import { chercher, annuler, enCours, ranger, resultat, surProgres, oublierRecherches } from "./recherche.js";
import { AIDE_MAIN, pasLisible, niveauAideAha } from "./simmode.js";
import { blocScenario, lireScenario, poserStats, poserInclureBeta } from "./scenario.js";
import { cleNiveau } from "../domain/performances.js";
import { moitiesDe, objectifsDe, objectifsEtage } from "../domain/sim/modes.js";
import { guideDe, guideUtile, ecartsGuide } from "../domain/sim/builds.js";
import { coneParIdJeu, coneParId } from "../domain/sim/catalogue-cones.js";
import { niveauSim, repondA } from "../domain/sim/profils.js";
import { personneDe } from "../domain/groupes.js";
import { importer, lier } from "./liaison.js";
import { persosBeta } from "../domain/beta.js";

const NOMS = { chaos: "Salle oubliée", fiction: "Pure fiction", ombre: "Fantômes de l'apocalypse", arbitrage: "Arbitre de l'instable" };
const FICHIERS = { chaos: "chaos.json", fiction: "fiction.json", ombre: "ombre.json", arbitrage: "arbitrage.json" };
/** Dessin des étages : colonnes sur téléphone / grand écran, hauteur, filtre. */
const FORMES = {
  chaos: { fig: "cristal", c: 4, cp: 6, h: "72px", f: "saturate(1.2) drop-shadow(0 6px 9px #04081e99)" },
  fiction: { fig: "oiseau", c: 2, cp: 4, h: "138px", f: "drop-shadow(0 8px 10px #04081e99)" },
  ombre: { fig: "ombre", c: 2, cp: 4, h: "104px", f: "drop-shadow(0 8px 10px #04081e99)" },
  arbitrage: { fig: "cavalier", c: 2, cp: 4, h: "128px", f: "drop-shadow(0 8px 10px #04081e99)" },
};
const MEMOIRES = [["Chaos", null], ["Xianzhou", 900], ["Belobog", 100]];
const ELEM = { phys: ["Physical", "Physique"], fire: ["Fire", "Feu"], ice: ["Ice", "Glace"], light: ["Thunder", "Foudre"], wind: ["Wind", "Vent"], quantum: ["Quantum", "Quantique"], imag: ["Imaginary", "Imaginaire"] };
const RANG = { BigBoss: 3, LittleBoss: 2, Elite: 1 };

let ctx = null, D = null, S = null;
const V = { e: "home", m: "chaos", n: null, d: "normal", mem: 0, vr: 1, main: 0, prof: "rapide", saisons: {}, eq: [], place: null };
let zoom = 0, avant0 = 0, av0 = "";

const points = () => V.m === "fiction" || V.m === "ombre";
const mots = (n, mot) => `${nb(n)} ${mot}${Math.abs(n) >= 2 ? "s" : ""}`;
const cycles = (n) => t(mots(n, "cycle"));
const total = (n) => (points() ? t(`${nb(n)} points`) : cycles(n));
const vide = () => !ctx.compte.listePersos().length;
const jeu = () => (ctx.compte.data && ctx.compte.data.jeu) || {};

/* ---------------------------------- saisons et étages ---------------------------------- */

const serveur = (d) => new Date(`${d.replace(" ", "T")}+01:00`);
function saisonsDe(m) {
  const l = D[m];
  if (m === "arbitrage") return l.slice().sort((a, b) => b.id - a.id);
  const loin = new Date(Date.now() + 3e10).toISOString(), k = (s) => (s.dates.debut > loin ? "0" : s.dates.debut); // saisons sans vraie date : à la fin
  return l.filter((s) => s.dates).sort((a, b) => k(b).localeCompare(k(a)));
}
function saisonDe(m, mem = 0) {
  if (m === "chaos" && mem) return D.chaos.find((s) => s.id === MEMOIRES[mem][1]);
  const l = saisonsDe(m), now = new Date();
  return l.find((s) => s.id === V.saisons[m]) || l.find((s) => s.dates && serveur(s.dates.debut) <= now && now < serveur(s.dates.fin)) || l[0];
}
/** Étages affichés d'une saison ; les 3 Cavaliers s'ouvrent ensemble (trois équipes différentes). */
function etagesDe(m, s) {
  if (m !== "arbitrage") return s.etages.filter((e) => e.etage !== 99);
  return s.niveaux;
}
const cavaliersDe = (s) => {
  const cav = s.niveaux.filter((n) => !n.boss);
  return { id: `${s.id}-cavaliers`, nom: "Les 3 Cavaliers", cavaliers: cav, niveau: cav[0].niveau, objectifs: [],
    particularites: cav.flatMap((c) => (c.particularites || []).map((x) => ({ ...x, nom: `${c.nom} — ${x.nom}` }))) };
};
const numero = (e, i) => e.etage ?? (Number((/Niv\. ?(\d+)/.exec(e.nom || "") || [])[1]) || i + 1);
function nomEtage(m, s, n) {
  if (n.cavaliers) return t("Les 3 Cavaliers");
  if (m === "arbitrage") return n.boss ? t("Le Roi") : t(`Cavalier ${s.niveaux.indexOf(n) + 1}`);
  const l = etagesDe(m, s);
  return t(`Étage ${numero(n, l.findIndex((x) => x.id === n.id))}`);
}
/** Difficulté supérieure de cet étage : « Stellaire » (3 nœuds) ou « Désespérance » (Roi). */
function superieure(m, s, n) {
  if (m === "arbitrage") return n.boss && n.difficile ? "Désespérance" : null;
  const sup = s.etages.find((e) => e.etage === 99);
  if (!sup) return null;
  const l = etagesDe(m, s);
  return (sup.apres ? sup.apres === n.id : n === l[l.length - 1]) ? "Stellaire" : null;
}
function teteDe(moitie) {
  const l = (moitie.vagues || []).flat().map((k) => D.ennemis[k]).filter(Boolean);
  return l.sort((a, b) => (RANG[b.rang] || 0) - (RANG[a.rang] || 0) || b.pv - a.pv)[0] || null;
}
const imgEnnemi = (e) => (e ? urlMonstre(e.icone) : null) || "";
const parties = () => moitiesDe(V.m, S.saison, S.n, V.d);
const objectifs = (p = parties()) => (V.d === "stellaire" || S.n.cavaliers ? objectifsEtage(V.m, p) : objectifsDe(V.m, S.n));
/** Les objectifs dits simplement : « 20 cycles restants sur 30 » devient « Gagner en 10 cycles ou moins ». */
function phrase(o, max) {
  if (o.type === "restants") return `${o.special ? t("Étoile stellaire :") : t("Gagner en")} ${EN ? `${cycles(max - o.valeur)} ${t("ou moins")}` : `${max - o.valeur} cycles ou moins`}`;
  if (o.type === "ko") return t("Aucun personnage à terre");
  if (o.type === "auPlus") return t(`Gagner en ${o.valeur} cycles ou moins`);
  if (o.type === "points") return o.special ? `${t("Étoile stellaire :")} ${t(`${nb(o.valeur)} points`)}` : t(`Obtenir ${nb(o.valeur)} points`);
  return t(o.texte);
}

/* ---------------------------------- étoiles obtenues en jeu ---------------------------------- */

const etoilesJeu = (m, s, n, d) => jeu()[cleNiveau(m, s.id, n.id, d)] || null;
function etoiles(m, s, n) {
  const j = etoilesJeu(m, s, n);
  return j ? { n: j.etoiles || 0, extra: j.extra || 0 } : null;
}
function bilanSaison(m, s) {
  const l = etagesDe(m, s), x = l.map((n) => etoiles(m, s, n)).filter(Boolean);
  return x.length ? `${x.reduce((a, b) => a + b.n, 0)}/${l.length * 3}` : null;
}
/** Le record du joueur sur cet étage : ses équipes jouées en jeu (import HoYoLAB). */
function record() {
  const { saison: s, n } = S;
  if (n.cavaliers) {
    const l = n.cavaliers.map((c) => etoilesJeu(V.m, s, c));
    if (!l.every((j) => j && j.noeuds && j.noeuds[0])) return null;
    return { etoiles: l.reduce((a, j) => a + (j.etoiles || 0), 0), max: 9, valeur: l.reduce((a, j) => a + (j.cycles || 0), 0), eq: l.map((j) => ({ ids: j.noeuds[0].ids, valeur: j.cycles })) };
  }
  if (V.m === "arbitrage" && V.d === "stellaire") return null;
  const j = etoilesJeu(V.m, s, n), nb0 = parties().length;
  if (!j) return null;
  const v = V.d === "stellaire" ? (j.stellaire && j.stellaire.noeuds ? { ...j.stellaire, extra: j.extra } : j.tierce ? j : null) : j.tierce ? null : j;
  if (!v || !v.noeuds || v.noeuds.length !== nb0) return null;
  const st = V.d === "stellaire";
  return { etoiles: Math.min(3, v.etoiles || 0) + (st ? v.extra || 0 : 0), max: st ? 4 : 3, valeur: points() ? v.points ?? v.noeuds.reduce((a, x) => a + (x.score || 0), 0) : v.cycles, eq: v.noeuds.map((x) => ({ ids: x.ids, valeur: x.score, bonus: x.bonus })) };
}
/** Dernières équipes gardées d'une visite précédente (meilleure simulation). */
const gardee = () => (((ctx.compte.data || {}).meilleures || {})[cleNiveau(V.m, S.saison.id, S.n.id, V.d !== "normal")]) || null;

/* ---------------------------------- personnages ---------------------------------- */

const persoJeu = (gid) => ctx.compte.listePersos().find((p) => String(p.gameId) === String(gid) || idPerso(p) === String(gid)) || null;
const COURTS = { 1601: EN ? "Firefly 5.0" : "Luciole 5.0", 1414: "Dan Heng PT", 1213: "Dan Heng IL", 1506: EN ? "S. Wolf 999" : "Louve 999" };
function nomCourt(gid, p) {
  if (COURTS[gid]) return COURTS[gid];
  if (Number(gid) >= 8000 && Number(gid) < 9000) return t("Pionnier");
  const ref = D.persos[gid];
  return p ? t(p.nom) : ref ? (EN ? ref.nomEn || ref.nom : ref.nom) : "?";
}
const portrait = (gid) => urlJeu(`image/character_preview/${gid}.png`) || "";
/** Couleur de rareté, comme dans le jeu : 4★ violet, 5★ doré. */
const rar = (m) => `r${m.p && m.p.rarete === 4 ? 4 : 5}`;
/** Un membre : id du compte ou id du jeu → { gid, p, nom, src }. */
function membre(x, duJeu) {
  const p = duJeu ? persoJeu(x) : ctx.compte.personnages[x];
  const gid = duJeu ? String(x) : p && idPerso(p);
  return { id: p ? p.id : null, gid, p, nom: gid ? nomCourt(gid, p) : x, src: gid ? portrait(gid) : "" };
}

/* ---------------------------------- écrans ---------------------------------- */

const modes = () => `<div class="mds">${Object.keys(NOMS).map((k) => `<button data-m="${k}" aria-pressed="${k === V.m}">${img(`assets/img/icones/mode-${k}.webp`)}${te(NOMS[k])}</button>`).join("")}</div>`;
function reste(s) {
  if (!s.dates) return t(s.id === 100 || s.id === 900 ? "Toujours ouvert" : "Saison en cours");
  const debut = serveur(s.dates.debut) - new Date(), ms = serveur(s.dates.fin) - new Date();
  if (debut > 3e10) return t("Date inconnue");
  if (debut > 0) return t(`Commence dans ${mots(Math.max(1, Math.ceil(debut / 864e5)), "jour")}`);
  if (ms <= 0) return t("Saison terminée");
  const j = Math.floor(ms / 864e5);
  if (j < 2) return `<em>${j ? t("Plus qu'un jour") : t("Dernier jour")}</em>`;
  return t(`Encore ${j} jours`);
}
const etoile3 = (x) => (x ? `<i>${"★".repeat(x.n)}${"☆".repeat(Math.max(0, 3 - x.n))}${x.extra ? "<u>★</u>" : ""}</i>` : "");

function scene() {
  const s = S.saison, f = FORMES[V.m], l = etagesDe(V.m, s), fond = D.decors[V.m] && D.decors[V.m][s.id];
  const fig = (n) => (V.m === "ombre" ? "assets/img/icones/mode-ombre.webp" : V.m === "arbitrage" && n.boss ? "assets/img/icones/roi.webp" : D.decors.figures[f.fig]);
  const b = bilanSaison(V.m, s), arb = V.m === "arbitrage";
  return `<div class="sc m-${V.m}" id="sc"><div class="decormode" aria-hidden="true"><div class="fnd" style="background-image:linear-gradient(#080c18b3,#080c189e 12%,#080c1866 25%,#080c1833 36%,#080c1826 45%,#0c122033 60%,#0d13205c 75%,#0e15218c 88%,#0e1521a6)${fond ? `,url('${esc(fond)}')` : ""}"></div><canvas></canvas></div>${modes()}
<div class="sai"><p><b>${te(s.nom || "Prochaine saison")}${badgeBeta(s)}</b>${reste(s)}${s.beta && V.m === "chaos" ? ` ${t("(dates supposées)")}` : ""}${b ? `, ${b} ${t("étoiles")}` : `<br>${vide() ? t("Importe pour voir tes étoiles") : t("Lie HoYoLAB pour voir tes étoiles")}`}</p>${V.m === "chaos" && V.mem ? "" : `<button class="sec" data-f="sai">${t("Autres saisons")}</button>`}</div>
${V.m === "chaos" ? `<div class="ong">${MEMOIRES.map((x, i) => `<button data-me="${i}" aria-pressed="${i === V.mem}">${te(x[0])}</button>`).join("")}</div>` : ""}
<div class="cr ${V.m === "chaos" || V.m === "fiction" ? "" : "fige"}" style="--c:${f.c};--cp:${l.length > 12 ? 8 : f.cp};--h:${f.h};--f:${V.mem && V.m === "chaos" ? "hue-rotate(-38deg) " : ""}${f.f}">${l.map((n, i) => {
    const nom = nomEtage(V.m, s, n), x = etoiles(V.m, s, n);
    return `<button data-z="${esc(n.id)}" style="--i:${i}" aria-current="${!vide() && n.id === V.n}" aria-label="${esc(nom)}${x ? `, ${esc(t(`${x.n + (x.extra ? 1 : 0)} étoiles`))}` : ""}">${img(fig(n))}<b class="${arb ? "pla" : ""}">${arb ? esc(nom) : numero(n, l.indexOf(n))}</b>${etoile3(x)}</button>`;
  }).join("")}</div></div>`;
}

const interrupteur = () => {
  const n = superieure(V.m, S.saison, S.n);
  return n ? `<label><span>${te(n)}<small>${n === "Stellaire" ? t("3 équipes, 1 étoile de plus") : t("Le Roi, plus difficile")}</small></span><input type="checkbox" role="switch" id="st" ${V.d === "stellaire" ? "checked" : ""}></label>` : "";
};
const tete = (b = "", suffixe = "") => `<div class="tit"><button class="ret" data-ar aria-label="${t("Retour")}">‹</button><h2>${esc(nomEtage(V.m, S.saison, S.n))}${suffixe}</h2>${b}</div>`;

/** Ennemi principal d'une moitié, et les faiblesses à afficher avec lui. */
const adversaire = (p) => { const e = teteDe(p.moitie); return { e, f: (p.moitie.faiblesses && p.moitie.faiblesses.length ? p.moitie.faiblesses : p.niv.faiblesses) || (e ? e.faiblesses : []) }; };
const faiblesses = (f) => `<div class="fai" aria-label="${t("Faiblesses")}">${f.map((c) => `<span>${img(urlJeu(`icon/element/${ELEM[c][0]}.png`))}${te(ELEM[c][1])}</span>`).join("")}</div>`;

const carteEnnemi = (p, sur) => { const { e, f } = adversaire(p); return `<article>${img(imgEnnemi(e))}<div><b>${te(e ? e.nom : "?")}</b>${sur}${t(`niveau ${p.moitie.niveau || p.niv.niveau || S.n.niveau || "?"}`)}${faiblesses(f)}</div></article>`; };
function etage() {
  const l = parties();
  return `<div class="en ${l.length > 2 ? "tr" : l.length < 2 ? "un" : ""}" style="--n:${l.length}">${l.map((p, i) => carteEnnemi(p, l.length > 1 ? `${t(`Équipe ${i + 1}`)}, ` : "")).join("")}</div>
${aGagner()}
<div class="opt">${OPTIONS.map((x) => `<button data-f="${x[0]}">${t(x[1])}</button>`).join("")}</div>`;
}
const OPTIONS = [["bon", "Bonus de l'étage"], ["reg", "Réglages"], ["com", "Choisir mes personnages"], ["don", "Détail des ennemis"]];
/** Une équipe : son titre et ses places. Sur ordinateur, l'ennemi est en face. */
const rangee = (k, titre, sous, droite, places) => {
  const p = parties()[k], e = p && teteDe(p.moitie), seul = parties().length < 2;
  const h3 = `<h3><div>${titre || (seul ? t("Ton équipe") : t(`Équipe ${k + 1}`))}${A.pc ? "" : ` ${t("contre")} ${te(e ? e.nom : "?")}`}${sous}</div>${droite}</h3><div class="per">${places}</div>`;
  return A.pc && p ? `<section class="eq lig">${carteEnnemi(p, "")}<div>${h3}</div></section>` : `<section class="eq">${h3}</section>`;
};
/** Étages sur ordinateur : une ligne par équipe, et une colonne avec le résultat, les conseils et les gestes. */
function etagePc() {
  const l = parties(), places = `<span class="pvi">+</span>`.repeat(4), sc = lireScenario().stats || "reliques";
  const lignes = V.e === "rech" ? recherche() : V.e === "res" ? equipes() : l.map((_, k) => rangee(k, "", "", "", places)).join("");
  const b = (S.n.particularites || [])[0] || (S.n.buff && S.n.buff.texte ? S.n.buff : S.saison.buff), val = {
    bon: b && b.nom ? te(b.nom) : "", reg: `${t(V.prof === "rapide" ? "Rapide" : "Approfondie")}, ${t({ mieux: "Guide si meilleur", choisis: "Mes builds", guides: "Guide" }[sc] || "Le mien")}${lireScenario().beta ? `, ${t("bêta incluse")}` : ""}`,
    don: nb(l.reduce((n, p) => n + p.moitie.vagues.flat().length, 0)) };
  const haut = V.e === "rech" ? avancement() + annulerB() : V.e === "res" ? verdict() + principal() + conseil() : `<p class="q">${vide() ? t("Importe tes personnages pour lancer une recherche.") : t("Layrical cherche tes meilleures équipes pour cet étage.")}</p>${principal()}`;
  return `<div class="etp" style="--n:${l.length}"><div>${lignes}</div><aside>${haut}${vide() ? "" : `<button class="sec" data-f="com">${t("Choisir mes personnages")}</button>`}${aGagner()}<div class="opl">${OPTIONS.filter((x) => x[0] !== "com").map((x) => `<button data-f="${x[0]}"><b>${t(x[1])}</b><span>${val[x[0]] || ""}</span></button>`).join("")}</div></aside></div>`;
}
/** Objectifs de l'étage, avec ceux déjà obtenus en jeu. */
function aGagner() {
  const l = parties(), max = l[0].niv.cycles || 0, j = S.n.cavaliers ? null : etoilesJeu(V.m, S.saison, S.n);
  const obj = objectifs(l), acquis = j ? Math.min(3, V.d === "stellaire" && V.m !== "arbitrage" ? (j.stellaire ? j.stellaire.etoiles : j.tierce ? j.etoiles : 0) || 0 : j.etoiles || 0) : 0;
  // HoYoLAB donne le nombre d'étoiles, pas lesquelles : coche seulement quand elles sont toutes là.
  const fait = (o) => (o.special ? !!(j && j.extra > 0) : acquis >= 3);
  const lignes = S.n.cavaliers ? [...new Set(obj.map((o) => phrase({ ...o, texte: o.texte.split(" : ").slice(1).join(" : ") }, max)))].map((x) => `<li>${esc(x)}</li>`).join("")
    : obj.map((o) => `<li class="${o.special ? "st" : ""} ${fait(o) ? "oks" : ""}">${esc(phrase(o, max))}</li>`).join("");
  const note = S.n.cavaliers ? t("pour chaque Cavalier") : obj.some(fait) ? t("✓ déjà obtenue") : j && acquis ? t(`${acquis} sur 3 en jeu`) : "";
  return `<div class="obj"><h3>${t("Étoiles à gagner")}${vide() ? "" : `<button data-f="cor" aria-label="${t("Noter mes étoiles")}">${note || t("Noter mes étoiles")}</button>`}</h3><ul>${lignes}</ul></div>`;
}

/** Résultat affiché : la recherche de cette visite, sinon rien. */
const trouve = () => resultat(ctx.compte, V.m, S.saison, S.n, V.d);
/** Façon de jouer affichée : « robin », « phainon,robin »… ou vide (tout en auto). `V.main` à 0 : la meilleure. */
const facon = () => { const x = trouve() && trouve().essais; return x && x.combis ? (V.main ? V.main.slice(1) : x.mieux) : ""; };
const combi = (x) => (x && x.combis && x.combis[facon()]) || x;
const essais = () => { const r = trouve(); return combi(r && r.essais); };
const enMain = (id) => facon().split(",").includes(id);
const deuxFacons = (id) => { const x = trouve() && trouve().essais; return !!(x && x.main && x.main.persos.includes(id)); };
/** Choix « En auto / À la main » d'un personnage. */
const choixMain = (id, fic = "") => `<div class="ong"><button data-mn="0" data-mi="${esc(id)}" data-mf="${fic}" aria-pressed="${!enMain(id)}">${t("En auto")}</button><button data-mn="1" data-mi="${esc(id)}" data-mf="${fic}" aria-pressed="${enMain(id)}">${t("À la main")}</button></div>`;

function equipes() {
  const R = record(), r = trouve(), g = gardee(), x = essais();
  const voirRecord = R && V.vr;
  const eq = voirRecord ? R.eq : r ? r.equipes : g ? g.equipes.map((membres) => ({ membres })) : [];
  return eq.map((q, k) => {
    const b = voirRecord ? q.bonus : q.bonus && q.bonus.nom;
    const v = voirRecord ? (Number.isFinite(q.valeur) ? total(q.valeur) : "") : x && x.noeuds[k] ? typique(x.noeuds[k].victoire, x.noeuds[k].med)
      : q.resultat ? typique(q.resultat.victoire, (points() ? q.resultat.points : q.resultat.cycles).med) : "";
    return rangee(k, "", b ? `<small>${t(voirRecord ? "Bénédiction :" : "Bénédiction à choisir :")} ${te(b)}</small>` : "", v ? `<span>${v}</span>` : "", (voirRecord ? q.ids : q.membres).map((id) => {
      const m = membre(id, voirRecord);
      const g = !voirRecord && r && (prevu(id) || (moinsBien(id) && { id: "guide" }));
      const deux = !voirRecord && deuxFacons(id), eti = (quoi, c, nom) => `<button data-eti="${quoi}" data-ei="${k},${esc(id)}" aria-label="${esc(m.nom)}, ${t(nom)}"><u class="${c}">${t(nom)}</u></button>`;
      const b = g || deux ? `<div class="etis">${g ? eti("build", "", g.id === "guide" ? "Guide" : "Build") : ""}${deux ? eti("main", enMain(id) ? "mai" : "aut", enMain(id) ? "À la main" : "Auto") : ""}</div>` : "";
      return `<div class="cas1${g ? " cg" : ""}${deux ? (enMain(id) ? " cm" : " ca") : ""}"><button data-p="${k},${esc(id)}">${img(m.src)}${esc(m.nom)}</button>${b}</div>`;
    }).join(""));
  }).join("");
}
/** Résultat habituel d'une équipe ; quand elle perd souvent, la part de défaites évite de croire que le meilleur résultat est faux. */
const typique = (v, med) => (points() || v >= 0.5 ? total(med) : v > 0 ? t(`perdu ${chance(1 - v)} du temps`) : t("perdu"));

/** Résultat d'un mode compté en cycles : un « i » explique ce qu'est un cycle. */
const verdict = () => bilan().replace(/<(?:button|div) class="ver(?: tr)?"[\s\S]*$/, (h) => (points() ? h : `<div class="vei">${h}<button class="ici" data-f="cyc" aria-label="${t("Qu'est-ce qu'un cycle ?")}"><i>i</i></button></div>`));
const expliqueCycle = () => ouvre(`<h3>${t("Qu'est-ce qu'un cycle ?")}</h3><p>${t("C'est l'unité de temps du combat.")} ${V.m === "arbitrage" ? t("Ici, le premier cycle dure 300 AV (valeur d'action), et chacun des suivants 100.") : t("Ici, le premier cycle dure 150 AV (valeur d'action), et chacun des suivants 100.")} ${t("Plus un personnage a de VIT, plus il joue souvent pendant un cycle.")}</p><h3>${t("Que veut dire « 0 cycle » ?")}</h3><p>${t("Le combat est gagné avant la fin du premier cycle, donc le jeu n'en compte aucun. C'est le meilleur résultat possible.")}</p>${parties().length > 1 && V.m === "chaos" ? `<p>${t("Les cycles de toutes tes équipes s'additionnent.")}</p>` : ""}`);
function bilan() {
  const R = record(), r = trouve(), x = essais(), g = gardee(), c = !points();
  const ong = R && (r || g) ? `<div class="ong"><button data-vr="1" aria-pressed="${!!V.vr}">${t("Ton record")}</button><button data-vr="0" aria-pressed="${!V.vr}">${t("Équipes trouvées")}</button></div>` : "";
  if (R && V.vr) return `${ong}<div class="ver"><strong>${R.etoiles} / ${R.max} ★</strong><p><b>${t("Record en jeu :")} ${total(R.valeur || 0)}</b>${R.etoiles >= R.max ? t("Garde ces équipes.") : t("Lance une recherche pour faire mieux.")}</p></div>`;
  if (!r) return g ? `${ong}<div class="ver"><strong>${g.etoiles} / ${g.max} ★</strong><p><b>${t("Ta dernière recherche")}</b>${Number.isFinite(points() ? g.points : g.cycles) ? `${total(points() ? g.points : g.cycles)}. ` : ""}${t("Relance-la après un changement d'équipement.")}</p></div>` : ong;
  if (!x) return `${ong}<div class="ver"><strong>${(r.etoiles || []).filter(Boolean).length} / ${(r.etoiles || []).length || 3} ★</strong><p><b>${t("Meilleures équipes possibles")}</b>${t("Avec plus de personnages, la recherche ira plus loin.")}</p></div>`;
  const but = seuil(), z = resume(x);
  const besoin = but == null ? "" : c ? t(`Il en faut ${nb(but)} ou moins.`) : t(`Il en faut ${nb(but)}.`);
  // Étoiles que l'équipe obtient le plus souvent.
  const n = x.repartition.reduce((m, v, i) => (v >= x.repartition[m] ? i : m), 0);
  const moins = R && x.etoilesMax < 0.3 && (n < R.etoiles || (n === R.etoiles && (c ? x.med > R.valeur : x.med < R.valeur)));
  return `${ong}<button class="ver tr" data-f="sta">${tuiles([
    [t(c ? "Meilleur résultat" : "Meilleur score"), z.haut == null ? t("perdu") : c ? cycles(z.haut) : nb(z.haut), z.haut == null ? "" : t(`${chance(z.foisHaut / z.n)} des combats`)],
    [t("Étoiles"), `${z.etoiles} / ${x.max_etoiles} ★`, z.etoiles ? `<b>${chance(z.foisEtoiles / z.n)}</b> ${t("de chances")}` : t("aucune étoile gagnée")],
    [t(c ? "En moyenne" : "Score moyen"), z.moy == null ? t("perdu") : dureeMoy(z.moy), moyenneDe(z)],
  ])}<p>${moins ? `<b>${t("Moins bien que ton record")}.</b> ` : ""}${besoin} <u>${t("Statistiques")}</u></p></button>`;
}
/** Part des combats, jamais arrondie à 0 % ni à 100 % quand ce n'est pas exact. */
const chance = (v) => (v > 0 && v < 0.01 ? t(`moins de ${pct(1)}`) : pct(v < 1 ? Math.min(99, Math.round(v * 100)) : 100));
const tuiles = (l) => `<span class="kpi3">${l.map(([nom, v, bas]) => `<span><small>${nom}</small><strong>${v}</strong><em>${bas}</em></span>`).join("")}</span>`;
const dureeMoy = (v) => (points() ? nb(v) : `${nb(v, Number.isInteger(v) ? 0 : 1)} ${t(v >= 2 || (EN && v !== 1) ? "cycles" : "cycle")}`);
/** En cycles, un combat perdu n'a pas de durée : la moyenne porte sur les combats gagnés, et on le dit. */
const moyenneDe = (z) => (z.joues < z.n ? t(z.joues ? "si le combat est gagné" : "aucun combat gagné") : t(`sur ${z.n} combats`));
/** Meilleur résultat, meilleures étoiles et moyenne des combats simulés, avec le nombre de combats qui y arrivent. */
function resume(x) {
  const pts = points(), v = x.combats.filter((c) => pts || c.gagne).map((c) => c.total), haut = v.length ? Math[pts ? "max" : "min"](...v) : null, etoiles = Math.max(...x.combats.map((c) => c.etoiles));
  return { n: x.combats.length, joues: v.length, haut, bas: v.length ? Math[pts ? "min" : "max"](...v) : null, foisHaut: v.filter((y) => y === haut).length, etoiles, foisEtoiles: x.combats.filter((c) => c.etoiles === etoiles).length,
    moy: v.length ? Number((v.reduce((m, y) => m + y, 0) / v.length).toFixed(pts ? 0 : 1)) : null };
}
/** Essai du guide en combat, dans l'équipe trouvée : { mieux, avant, apres }, ou null s'il n'a pas été fait. */
const essaiGuide = (id) => { const r = trouve(); return (r && r.guides && r.guides[id]) || null; };
/** Build du guide s'il fait mieux que l'équipement du joueur dans l'équipe trouvée, sinon null. */
const moinsBien = (id) => { const p = membre(id).p, e = essaiGuide(id); return p && e && e.mieux ? guideUtile(p) : null; };
/** Personnages des équipes trouvées avec un changement conseillé : cône déjà possédé, ou guide. */
function aChanger() {
  const r = trouve();
  return r ? r.equipes.flatMap((q, k) => q.membres.map((id) => ({ k, id, cone: coneNeuf(q, id), guide: moinsBien(id) }))).filter((x) => x.cone || x.guide) : [];
}
const coneNeuf = (q, id) => { const p = membre(id).p, h = q.equipements && q.equipements[id] && q.equipements[id].hypo; return h && h.cone && p && nomCone(h.cone) !== nomCone(p.cone && { nom: p.cone.nom }) ? h.cone : null; };
const prevu = (id) => { const r = trouve(), b = r && r.prevus && r.prevus[id], e = b && b.id === "guide" && essaiGuide(id); return b && !(e && !e.mieux) ? b : null; };
/** Passage d'un résultat à un autre ; en part de combats gagnés quand la durée habituelle ne change pas. `a`, `b` : { v: part de victoires, m: médiane }. */
function passage(a, b) {
  const dit1 = (x) => (!points() && x.v < 0.5 ? t("perdu") : total(x.m)), pc = (x) => pct(Math.round(x.v * 100));
  return dit1(a) === dit1(b) ? [pc(a), t(`${pc(b)} de victoires`)] : [dit1(a), dit1(b)];
}
/** Après une simulation : ce que le joueur peut changer, le gain de chaque changement, du plus grand au plus petit. */
function conseil() {
  const r = trouve();
  if (record() && V.vr) return `<p class="legn">${t("Choisis un portrait pour voir son équipement.")}</p>`;
  if (!r) return "";
  const visés = Object.keys(r.prevus || {}).filter((id) => prevu(id)), seul = r.equipes.length < 2;
  const l = r.equipes.flatMap((q, k) => q.membres.map((id) => ({ k, id, cone: coneNeuf(q, id), guide: moinsBien(id), vise: visés.includes(id), e: essaiGuide(id) }))).filter((x) => x.cone || x.guide || x.vise);
  if (!l.length) return `<p class="legn">${t("Rien à changer : aucun guide ne fait mieux que ton équipement dans ces équipes.")}</p>`;
  const gain = ({ e, guide }) => (e && guide ? (e.apres.v - e.avant.v) * 100 + (points() ? e.apres.m / e.avant.m - 1 : e.avant.m - e.apres.m) : -1);
  l.sort((a, b) => gain(b) - gain(a));
  return `<section class="cns"><h3>${t(l.length > 1 ? `${l.length} personnages à améliorer` : "1 personnage à améliorer")}</h3>${visés.length ? `<p>${t("Le résultat affiché compte déjà ces builds, que tu n'as pas encore.")}</p>` : ""}${l.map((x) => {
    const g = x.e && x.guide && passage(x.e.avant, x.e.apres);
    return `<button data-p="${x.k},${esc(x.id)}">${img(membre(x.id).src)}<span><b>${esc(membre(x.id).nom)}</b>${seul ? "" : `<small>${t(`Équipe ${x.k + 1}`)}</small>`}</span><em>${g ? `<s>${g[0]}</s> <strong>${g[1]}</strong>` : x.cone ? `<small>${t("Cône à équiper :")} ${esc(nomCone(x.cone))}</small>` : `<small>${t("Voir quoi viser")}</small>`}</em></button>`;
  }).join("")}${actuel()}${l.length > 1 ? `<button class="sec chgs" data-f="chg">${t("Voir tous les changements")}</button>` : ""}</section>`;
}
/** Équipe par équipe : ce que les builds visés apportent par rapport à l'équipement actuel. */
function actuel() {
  const r = trouve(), a = r.actuel, seul = r.equipes.length < 2, dit1 = (z) => typique(z.victoire, z.med);
  const lig = a && r.prevus ? r.equipes.map((q, k) => {
    if (!q.membres.some((id) => r.prevus[id])) return "";
    const u = combi(r.essais).noeuds[k], v = combi(a).noeuds[k], x = dit1(u), y = dit1(v), nom = seul ? t("Ton équipe") : t(`Équipe ${k + 1}`);
    if (x === y && x === t("perdu")) return `<p><b>${nom}</b> ${t("Même avec ce build, le combat est perdu.")}</p>`;
    if (x === y && u.victoire - v.victoire >= 0.1) return `<p><b>${nom}</b> ${pct(Math.round(u.victoire * 100))} ${t("de victoires avec ce build,")} ${pct(Math.round(v.victoire * 100))} ${t("avec ton équipement actuel.")}</p>`;
    if (x === y) return `<p><b>${nom}</b> ${t("Rien à changer ici : même résultat avec ton équipement actuel.")}</p>`;
    return `<p><b>${nom}</b> ${x} ${t("avec ce build,")} ${y} ${t("avec ton équipement actuel.")}</p>`;
  }).join("") : "";
  return lig && `<details class="plus"><summary>${t("Équipe par équipe")}</summary>${lig}</details>`;
}
/** Total à atteindre pour toutes les étoiles (null si l'objectif se compte par équipe). */
function seuil() {
  const l = parties(), o = objectifs(l), max = l[0].niv.cycles || 0;
  if (S.n.cavaliers) return null;
  const v = o.map((x) => (x.type === "restants" ? max - x.valeur : x.type === "auPlus" ? x.valeur : x.type === "points" ? x.valeur : null)).filter((x) => x != null);
  return v.length ? (points() ? Math.max(...v) : Math.min(...v)) : null;
}
const res = () => verdict() + conseil() + equipes();

function recherche() {
  const T = enCours(), a = T && T.apercu;
  return parties().map((_, k) => {
    const q = a && a.equipes.find((x) => x.k === k && x.membres);
    return rangee(k, "", "", q ? `<span class="pro">${t("provisoire")}</span>` : "", q ? q.membres.map((id) => { const m = membre(id); return `<button>${img(m.src)}${esc(m.nom)}</button>`; }).join("") : "<span></span>".repeat(4));
  }).join("");
}
/** « Recherche autour de Castorice, Robin » */
const autour = (fixes) => `${t("Recherche autour de")} ${esc(fixes.flat().map((id) => membre(id).nom).join(", "))}`;
function avancement() {
  const T = enCours();
  return `<div class="rch"><b>${T && T.choisies ? t("100 combats avec tes équipes") : T && T.fixes ? autour(T.fixes) : t("Recherche de tes meilleures équipes")}</b><div class="bar"><i style="width:${T ? T.av : 0}%"></i></div><p>${T && T.choisies ? t("Quelques secondes. Tu peux continuer à naviguer.") : V.prof === "approfondie" ? t("Environ 15 minutes. Tu peux continuer à naviguer.") : t("1 à 2 minutes. Tu peux continuer à naviguer.")}</p></div>`;
}
const annulerB = () => `<button class="sec" style="width:100%;min-height:52px" data-an>${t("Annuler")}</button>`;

function principal() {
  if (vide()) return `<button class="go" data-im>${t("Importer mes personnages")}</button>`;
  const besoin = 4 * parties().length, a = ctx.compte.listePersos().filter((p) => niveauSim(p)).length;
  if (a < besoin) return `<button class="go mq" data-hy><span>${t("Lier HoYoLAB")}<small>${t(`Il faut ${besoin} personnages, tu en as ${a}`)}</small></span></button>`;
  if (V.e === "etage" && trouve()) return `<button class="go" data-rv>${t("Voir mes équipes")}</button>`;
  const r = V.e === "res" && !V.vr && trouve();
  return `${limiteBeta(S.saison, "saison")}${r && r.fixes ? `<p class="q">${autour(r.fixes)}</p>` : ""}<button class="go" data-go>${V.e === "res" && trouve() ? t("Relancer la recherche") : t("Trouver mon équipe")}</button>`;
}

const VM = new URLSearchParams(location.search).get("v");
const GR = (e) => e ? `graphify-out/gr/${e.icone.match(/\d{7}/)[0]}.webp` : "";
function infoMode(k) {
  const s = saisonDe(k), l = etagesDe(k, s), der = l[l.length - 1], ms = moitiesDe(k, s, der, "normal"), e = teteDe(ms[0].moitie);
  const fl = l.map((n) => ({ n, nom: nomEtage(k, s, n), x: (etoiles(k, s, n) || { n: 0 }).n })), a = fl.reduce((q, y) => q + y.x, 0), max = l.length * 3;
  return { k, s, l, der, ms, e, fl, a, max, manque: fl.filter((y) => y.x < 3), fin: s.dates ? serveur(s.dates.fin) : null };
}
const pl = (n, m) => `${n} ${m}${n > 1 ? "s" : ""}`;
const jr = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const et = (x) => `<i class="e3">${[1, 2, 3].map((i) => `<u class="${i <= x ? "on" : ""}">★</u>`).join("")}</i>`;
const jauge = (i) => `<span class="jg"><i style="width:${i.a / i.max * 100}%"></i></span>`;
const nomB = (id) => { const p = D.persos[id]; return te(nomPerso(p)); };
const ban = () => D.ban.liste.filter((b) => b.fin && Date.parse(b.fin) > Date.now()).sort((a, b) => Date.parse(a.debut) - Date.parse(b.debut) || Date.parse(a.fin) - Date.parse(b.fin));
const dans = (d) => { const j = Math.floor((d - Date.now()) / 864e5); return j < 2 ? "demain" : `dans ${j} jours`; };
const panB = (b) => { const av = Date.parse(b.debut) > Date.now(); return `<button data-na="pulls"><span class="vg" style="${styleVisage(b.id)}">${img(urlJeu(`image/character_portrait_hd/${b.id}.png`))}</span><span class="t"><b>${nomB(b.id)}</b><small>${av ? `Arrive le ${jr(b.debut)}` : `Jusqu'au ${jr(b.fin)}`}</small></span></button>`; };
function maquette() {
  const M = Object.keys(NOMS).map(infoMode), nomM = (i) => te(NOMS[i.k]);
  const etat = (i) => i.manque.length ? `<em>${pl(i.max - i.a, "étoile")} à prendre</em>` : `<span class="ok">Terminé</span>`;
  if (VM === "A") {
    const tri = M.slice().sort((a, b) => (b.max - b.a) - (a.max - a.a) || (a.fin || 9e15) - (b.fin || 9e15)), h = tri[0], au = M.filter((i) => i !== h);
    const dates = [...M.filter((i) => i.fin).map((i) => [i.fin, `Fin de ${nomM(i)}`, i.manque.length ? `${pl(i.max - i.a, "étoile")} à prendre` : "Terminé"]), ...ban().map((b) => Date.parse(b.debut) > Date.now() ? [new Date(b.debut), `${nomB(b.id)} arrive`, "Bannière"] : [new Date(b.fin), `${nomB(b.id)} s’en va`, "Bannière"])].sort((a, b) => a[0] - b[0]).slice(0, 5);
    return `<div class="mA"><button class="her" data-m="${h.k}"><img src="${GR(h.e)}" alt=""><span class="zt"><small class="tag">À finir en premier</small><b class="zti">${nomM(h)}</b><span class="so">Il te manque ${pl(h.max - h.a, "étoile")}. ${reste(h.s)}.</span><span class="et">${h.fl.map((y) => `<span class="${y.x < 3 ? "mq" : ""}">${esc(y.nom)}${et(y.x)}</span>`).join("")}</span><span class="go">Trouver mon équipe</span></span></button>
<div class="zau">${au.map((i) => `<button data-m="${i.k}"><img src="${GR(i.e)}" alt=""><span class="zt"><b>${nomM(i)}</b><small>${reste(i.s)}</small><span class="li"><strong>${i.a}/${i.max} ★</strong>${etat(i)}</span>${jauge(i)}</span></button>`).join("")}</div>
<section class="bns"><h3>Bannières</h3><div>${ban().map(panB).join("")}</div></section>
<section class="cal"><h3>Dates à retenir</h3><ol>${dates.map(([d, a, b]) => `<li><time>${new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</time><span><b>${a}</b><small>${b}</small></span><em>${dans(d)}</em></li>`).join("")}</ol></section></div>`;
  }
  if (VM === "B") return `<div class="mB"><header><h2>Trouve ta meilleure équipe</h2><p>Layrical essaie tes personnages contre chaque étage et te dit lesquels jouer.</p></header><div class="pn">${M.map((i, q) => `<button data-m="${i.k}" class="${q === 3 && new URLSearchParams(location.search).get("s") ? "sv" : ""}"><span class="fo" style="background-image:url(${esc((D.decors[i.k] || {})[i.s.id] && i.k !== "fiction" && i.k !== "ombre" ? D.decors[i.k][i.s.id] : i.k === "fiction" ? "assets/img/decors/AbyssSenceBgl_Red_08.webp" : i.k === "ombre" ? "assets/img/decors/AbyssAlternationBgNew.webp" : "assets/img/decors/AbyssSenceBgl_Red_13.webp")})"><img class="f-${i.k}" src="${GR(i.e)}" alt=""></span><span class="zt"><small>${reste(i.s)}</small><b>${nomM(i)}</b><span class="li"><strong>${i.a}/${i.max} ★</strong>${etat(i)}</span>${jauge(i)}<span class="zpl">${i.manque.length ? `À refaire : ${i.manque.map((y) => esc(y.nom)).join(", ")}` : "Toutes les étoiles sont prises"}</span></span></button>`).join("")}</div></div>`;
  const c = M.find((i) => i.k === (new URLSearchParams(location.search).get("m") || "arbitrage")), f = (c.manque[0] || c.fl[c.fl.length - 1]), fm = moitiesDe(c.k, c.s, f.n, "normal"), j = etoilesJeu(c.k, c.s, f.n);
  const bg = { chaos: D.decors.chaos[c.s.id], fiction: "assets/img/decors/AbyssSenceBgl_Red_08.webp", ombre: "assets/img/decors/AbyssAlternationBgNew.webp", arbitrage: "assets/img/decors/AbyssSenceBgl_Red_13.webp" }[c.k] || "assets/img/decors/AbyssSenceBgl_Red_14.webp";
  return `<div class="mC"><div class="bg" style="background-image:url(${bg})"></div><img class="bo" src="${GR(c.e)}" alt=""><div class="vo"></div>
<nav><h2>Choisis ton combat</h2>${M.map((i) => `<button data-m="${i.k}" aria-current="${i === c}"><img src="assets/img/icones/mode-${i.k}.webp" alt=""><span><b>${nomM(i)}</b><small>${reste(i.s)}</small></span><span class="dr"><strong>${i.a}/${i.max} ★</strong>${etat(i)}</span></button>`).join("")}</nav>
<section><small class="tag">${c.manque.length ? "Ton prochain objectif" : "Toutes les étoiles sont prises"}</small><h3>${esc(f.nom)} ${et(f.x)}</h3><div class="zen">${fm.map((p) => { const e = teteDe(p.moitie), fa = (p.moitie.faiblesses && p.moitie.faiblesses.length ? p.moitie.faiblesses : p.niv.faiblesses) || e.faiblesses; return `<div><img src="${esc(imgEnnemi(e))}" alt=""><span><b>${te(e.nom)}</b>${faiblesses(fa)}</span></div>`; }).join("")}</div>${j ? `<p class="lb">Ta dernière équipe</p>${j.noeuds.map((x) => `<div class="zeq">${x.ids.map((g) => { const m = membre(g, true); return `<span>${img(m.src)}</span>`; }).join("")}</div>`).join("")}` : ""}<button class="go" data-m="${c.k}">Trouver mieux</button></section>
<footer><h3>Bannières</h3>${ban().map(panB).join("")}</footer></div>`;
}
function accueil() {
  if (VM && VM !== "0") return { html: maquette(), pied: "" };
  const n = vide();
  const cartes = () => `<b>${t("Choisis un mode")}</b><div class="car">${Object.keys(NOMS).map((k) => {
    const s = saisonDe(k), l = etagesDe(k, s), der = l[l.length - 1], e = teteDe(moitiesDe(k, s, der, "normal")[0].moitie), b = bilanSaison(k, s);
    return `<button data-m="${k}" style="background-image:linear-gradient(#0a0f1800,#0a0f1809 20%,#0a0f182b 40%,#0a0f1866 60%,#0a0f18b0 80%,#0a0f18e6),url('${esc(imgEnnemi(e))}'),linear-gradient(#4a2d52,var(--cas))">${te(NOMS[k])}<small>${reste(s)}${b ? `<br>${b} ${t("étoiles")}` : ""}</small></button>`;
  }).join("")}</div>`;
  const pas = () => `<div class="pas">${[["Importe tes personnages", "Avec HoYoLAB, la communauté officielle du jeu, ou ton UID, le numéro affiché en jeu", "data-im"], ["Choisis un étage", "Dans un des quatre modes de fin de jeu", "data-ho"], ["Joue l'équipe trouvée", "Tu vois tes chances d'avoir les étoiles", "data-ex"]].map((x, i) => `<button ${x[2]}><i>${i + 1}</i><p><b>${t(x[0])}</b><span>${t(x[1])}</span></p></button>`).join("")}</div>`;
  const pied = n ? `<button class="go" data-im>${t("Importer mes personnages")}</button><button class="lien" style="width:100%" data-ho>${t("Visiter sans importer")}</button>` : "";
  const titre = `<h2>${t("Trouve ta meilleure équipe")}</h2><p>${t("Layrical essaie tes personnages contre chaque étage et te dit lesquels jouer.")}</p>`;
  return { html: `<div class="acc ${n ? "gr" : ""}"></div><div class="ho">${titre}</div>${n && A.pc ? `<div class="ho" style="display:flex;gap:20px">${pied.replaceAll("width:100%", "")}</div>` : ""}${n ? pas() : cartes()}`, pied: A.pc ? "" : pied };
}

/* ---------------------------------- peindre ---------------------------------- */

function vue(doux = false) {
  avant0 = V.e === "etage" ? pose() || 0 : 0;
  let html, pied = "";
  const T = enCours();
  if (V.e === "rech" && !(T && ici())) V.e = trouve() ? "res" : "etage";
  // Sur PC, le résultat déjà trouvé s'affiche à côté de l'étage ; sur téléphone, un bouton y mène.
  if (A.pc && V.e === "etage" && trouve()) { V.e = "res"; V.vr = 0; }
  if (V.e === "home") ({ html, pied } = accueil());
  else if (V.e === "avant") { html = scene(); if (vide()) pied = `<button class="go" data-im>${t("Importer mes personnages")}</button>`; }
  else if (A.pc) html = tete(interrupteur()) + etagePc();
  else if (V.e === "etage") { html = tete(interrupteur()) + etage(); pied = principal(); }
  else if (V.e === "rech") { html = tete("", t(" : tes équipes")) + avancement() + recherche(); pied = annulerB(); }
  else { html = tete("", t(" : tes équipes")) + res(); pied = principal(); }
  peindre({ html, pied, doux });
  memoriser();
  const serre = parties3() && V.e !== "etage" && V.e !== "home";
  el("ec").style.setProperty("--ph2", serre ? "5.8cqh" : "9cqh");
  el("ec").style.setProperty("--ph", serre && !A.pc ? "6.3cqh" : "10.2cqh");
  bande();
  entre(doux);
}
const parties3 = () => S && S.n && V.e !== "avant" && parties().length > 2;

const genre = () => (V.m === "chaos" && V.mem ? "memoire" : V.m);
/** Arrivée des étages, comme dans le jeu : cristaux qui éclosent, oiseaux qui sortent de la cage, sablier qui se retourne, pièces posées. */
const ENTREES = {
  chaos: SAUTE,
  fiction: [{ opacity: 0, translate: "-38vw 60px", scale: 0.35, rotate: "-35deg" }, { opacity: 1, translate: "8px -14px", scale: 1.05, rotate: "6deg", offset: 0.75 }, { opacity: 1, translate: "0 0", scale: 1, rotate: "0deg" }],
  ombre: [{ opacity: 0, transform: "perspective(500px) rotateY(-200deg) scale(.7)" }, { opacity: 1, offset: 0.5 }, { opacity: 1, transform: "perspective(500px) rotateY(0) scale(1)" }],
  arbitrage: [{ opacity: 0, translate: "0 -120px" }, { opacity: 1, translate: "0 0", offset: 0.55, easing: "ease-out" }, { translate: "0 -9px", offset: 0.75, easing: "ease-in" }, { opacity: 1, translate: "0 0" }],
};
/** Animations d'arrivée, seulement quand l'écran a changé. */
function entre(doux) {
  pilules(el("lay"));
  const c = [V.e, V.m, V.d, V.vr, V.main, vide(), V.mem, A.pc, V.n].join(), v = av0.split(",");
  av0 = c;
  const coupe = zoom || (v[1] && v[7] !== String(A.pc));
  // Le décor tourne à chaque dessin de l'écran, même sans arrivée animée (retour d'un étage) ; l'éclair, seulement quand on arrive dans un mode.
  if (V.e === "avant") animer(el("sc").querySelector("canvas"), genre(), { coup: !coupe && (v[0] !== "avant" || v[1] !== V.m || v[6] !== String(V.mem)) });
  if (coupe) return;
  if (V.e === "rech") { if (!doux) suite(".rch,.eq", MONTE, 60); return; }
  if (V.e === "home") { if (v[0] !== "home" || v[5] !== String(vide())) { bouge(el("ec").querySelector(".acc"), [{ opacity: 0 }, { opacity: 1 }], { duration: 400 }); suite(".pas button,.car button", MONTE, 60); } return; }
  if (V.e === "avant") {
    if (v[0] !== "avant" || v[1] !== V.m || v[6] !== String(V.mem)) {
      if (v[1] !== V.m || v[0] !== "avant") bouge(el("sc"), [{ opacity: 0.15 }, { opacity: 1 }], { duration: 420 });
      bouge(el("sc").querySelector(".fnd"), [{ transform: "scale(1.22)" }, { transform: "scale(1.06)" }], { duration: 1100 });
      suite(".cr button", ENTREES[V.m], V.m === "chaos" ? 26 : 90, { duration: V.m === "chaos" ? 380 : 620, d: 120 });
      if (v[1] !== V.m) bouge(el("sc").querySelector(".sai"), MONTE);
    }
    return;
  }
  if (V.e === "etage") { if (v[0] === "etage" && v[2] !== V.d && v[8] === String(V.n)) { morph(avant0); if (V.d === "stellaire") eclat(el("ec"), genre()); } else if (v[0] !== "etage") suite(A.pc ? ".lig,.etp>aside>*" : ".en,.obj,.opt", MONTE, 50); return; }
  if (v[0] !== "res" || v[3] !== String(V.vr) || v[4] !== String(V.main)) {
    bouge(el("ec").querySelector(".ver strong"), SAUTE, { duration: 460 });
    bouge(el("ec").querySelector(".ver"), [{ opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1 }]);
    suite(".eq,.legn,.cns", MONTE, 80, { d: 80 });
    suite(".chg img", [{ boxShadow: "0 0 0 0 #e0b98300" }, { boxShadow: "0 0 0 9px #e0b98366", offset: 0.5 }, { boxShadow: "0 0 0 3px #e0b983" }], 120, { d: 620, duration: 520 });
  }
}

/* ---------------------------------- recherche ---------------------------------- */

const ici = () => { const T = enCours(); return !!T && el("vue").hidden && A.page === "combats" && S && T.mode === V.m && T.saison.id === S.saison.id && T.niv.id === V.n && T.d === V.d && (V.e === "rech" || V.e === "res"); };
/** Bande au-dessus du menu : la recherche continue pendant qu'on navigue. */
export function bande() {
  const b = el("bnd"), T = enCours(), cache = b.hidden;
  b.hidden = !T || ici();
  if (b.hidden) return;
  b.innerHTML = `<span>${T.fin ? (T.erreur ? t("Recherche arrêtée") : t("Équipes trouvées")) : `${t("Recherche :")} ${pct(Math.min(99, Math.round(T.av)))}`}<small>${te(NOMS[T.mode])}, ${esc(nomEtage(T.mode, T.saison, T.niv))}${T.d === "stellaire" ? ` ${T.mode === "arbitrage" ? t("Désespérance") : t("stellaire")}` : ""}</small></span><b>${t("Voir")}</b><i style="width:${T.av}%"></i>`;
  if (cache) bouge(b, [{ translate: "0 100%", opacity: 0 }, { translate: "0 0", opacity: 1 }]);
}
surProgres((T, genre) => {
  if (!ici()) { bande(); return; }
  if (genre === "fin") {
    ranger();
    if (T.erreur) { V.e = "etage"; vue(); dit(T.erreur); return; }
    V.e = "res"; V.vr = 0; V.main = 0;
    vue();
  } else if (genre === "apercu") {
    const deja = [...el("ec").querySelectorAll(".eq")].map((x) => [...x.querySelectorAll("img")].map((i) => i.dataset.g || i.getAttribute("src")).join());
    vue(true);
    el("ec").querySelectorAll(".eq").forEach((q, k) => { if ([...q.querySelectorAll("img")].map((i) => i.dataset.g || i.getAttribute("src")).join() !== deja[k]) suite(".per button[data-p], .per>button", SAUTE, 50, { duration: 380 }, q); });
  } else { const i = el("ec").querySelector(".bar i"); if (i) i.style.width = `${T.av}%`; }
});
/** `choisies` : équipes complètes ; `fixes` : par équipe, les personnages à garder, la recherche trouve les autres. */
function lancer(choisies = null, fixes = null) {
  V.vr = 0; V.main = 0; V.e = "rech";
  chercher(ctx, { mode: V.m, saison: S.saison, niv: S.n, d: V.d, profondeur: V.prof, equipes: choisies, fixes });
  vue();
}

/* ---------------------------------- fenêtres ---------------------------------- */

const listeSets = (l, dej) => `<ul>${(l || []).map((x) => { const neuf = dej && !dej.some((y) => y.nom === x.nom && y.n === x.n); return `<li>${neuf ? "<strong>" : ""}${te(String(x.nom).replace(/^2p /, "Un ensemble "))}${neuf ? "</strong>" : ""}, ${x.n === 1 ? t("1 pièce") : t(`${x.n} pièces`)}${dej && !neuf ? ` ${t("(déjà portées)")}` : ""}</li>`; }).join("") || `<li>${t("Aucun ensemble")}</li>`}</ul>`;
const nomCone = (c) => { const k = c && coneParId(c.id); return k ? t(k.nomFr || k.nom) : c && c.nom ? t(c.nom) : null; };
function fiche(k, id) {
  const enJeu = record() && V.vr, r = trouve(), q = !enJeu && r ? r.equipes[k] : null, m = membre(id, enJeu), p = m.p, x = q && q.equipements && q.equipements[id], h = x && x.hypo;
  if (!p) return ouvre(`<h3>${esc(m.nom)}</h3><p>${t("Ce personnage n'est pas dans ton compte importé.")}</p>`);
  let corps;
  const df = !enJeu && deuxFacons(id) ? mainOuAuto(k, id) : "", b = prevu(id);
  const autre = !enJeu && b && b.id !== "guide";
  if (autre) return ouvre(cible(p, b, x, df), { cote: true });
  const porte = p.cone ? `${nomCone({ nom: p.cone.nom })} (S${p.cone.s || 1})` : t("Sans cône");
  const l = enJeu ? "" : changements(id, q);
  const u = !enJeu && moinsBien(id), G = guideDe(p);
  const e = u && essaiGuide(id), g = e && passage(e.avant, e.apres);
  const etat = enJeu || !r ? "" : u ? `<div class="gai"><div><small>${t("Avec ton équipement")}</small><b>${g[0]}</b></div><div><small>${t("Avec le guide")}</small><b>${g[1]}</b></div></div><p>${t(b ? "Le combat est simulé avec les statistiques du guide." : "Le combat est simulé avec ce que tu portes aujourd'hui.")}</p>`
    : essaiGuide(id) ? `<p>${t("Essayé avec le build du guide : il ne fait pas mieux dans cette équipe. Garde tes reliques.")}</p>` : G ? `<p>${t("Ton équipement vaut celui du guide, ou presque. Garde tes reliques.")}</p>` : `<p>${t("Pas de guide pour ce personnage.")}</p>`;
  ouvre(`<header class="fgh r${p.rarete === 4 ? 4 : 5}">${img(m.src)}<div><h3>${te(p.nom)}</h3><p>${parties().length > 1 ? t(`Équipe ${k + 1}`) : t("Ton équipe")}</p></div></header>${df}${etat}${l}<h4>${t("Ce qu'il porte")}</h4><div class="por4">${[[p.cone && urlCone(p.cone.idJeu || p.cone.nom), esc(porte), ""], ...(p.sets || []).map((x) => [urlSet(x.nom), te(String(x.nom).replace(/^2p /, "Un ensemble ")), x.n === 1 ? t("1 pièce") : t(`${x.n} pièces`)])].map((x) => `<div>${x[0] ? img(x[0]) : "<i></i>"}<span>${x[1]}${x[2] ? `<small>${x[2]}</small>` : ""}</span></div>`).join("")}</div>${u ? `<details class="plus"><summary>${t("Comparer au guide")}</summary>${cible(p, { id: "guide", ...u }, null, "", true)}</details>` : ""}<button class="lien" data-pf="${esc(p.id)}">${t("Ouvrir la fiche complète")}</button>`, { cote: true });
}
/** Ce que le guide fait gagner à l'équipe, en combat simulé. */
function gainGuide(id) {
  const { avant: a, apres: b } = essaiGuide(id), dit = (x) => (!points() && x.v < 0.5 ? t("perdu") : total(x.m));
  if (dit(a) === dit(b)) return t(`Avec le guide, ton équipe gagne ${Math.round(b.v * 100)} % des combats au lieu de ${Math.round(a.v * 100)} %.`);
  return `${t("Avec le guide, ton équipe passe de")} ${dit(a)} ${t("à")} ${dit(b)}.`;
}
const EMPLACEMENTS = { corps: 3, pieds: 4, sphere: 5, corde: 6 };
const nomStat = (k) => (k.endsWith("_pct") ? `${t(VISE[k.slice(0, -4)])} %` : k.startsWith("dmg") ? t("Bonus DGT") : t(VISE[k] || k));
/** Ce qu'il faut changer par rapport à ce que le personnage porte : cône possédé, ensembles, statistiques principales, puis statistiques qui manquent. */
function changements(id, q) {
  const p = membre(id).p, u = moinsBien(id), cone = q && coneNeuf(q, id), l = [], st = [];
  const de = (quoi, a, b, image) => l.push(`<li>${image ? img(image) : "<i></i>"}<div><small>${quoi}</small><strong>${b}</strong>${a ? `<s>${a}</s>` : ""}</div></li>`);
  if (cone) de(t("Cône"), esc(p.cone ? nomCone({ nom: p.cone.nom }) : t("Aucun")), esc(`${nomCone(cone)} (S${cone.s})`), urlCone(cone.idJeu || nomCone(cone)));
  else if (u && !p.cone && u.cone) de(t("Cône du guide"), t("Aucun"), esc(`${nomCone(u.cone)} (S${u.cone.s || 1})`), urlCone(u.cone.idJeu || u.cone.nom)); // le calcul du guide compte ce cône
  if (u) {
    const g = u.guide, mes = p.sets || [], nb4 = (x) => te(x.nom);
    const manque = (g.sets || []).filter((x) => !mes.some((y) => y.nom === x.nom && y.n >= x.n)), trop = mes.filter((x) => !(g.sets || []).some((y) => y.nom === x.nom));
    for (const x of manque) { const i = trop.findIndex((y) => y.n === x.n), a = i >= 0 ? trop.splice(i, 1)[0] : null; de(`${t(x.n === 4 ? "Reliques" : "Ornements")}, ${t(`${x.n} pièces`)}`, a ? nb4(a) : "", nb4(x), urlSet(x.nom)); }
    for (const [k, slot] of Object.entries(EMPLACEMENTS)) {
      const v = g.mains && g.mains[k], piece = (p.reliques || []).find((y) => y.slot === slot), m = piece && piece.main && piece.main.k;
      if (!v || !m) continue;
      const ok = String(v).split("/").some((y) => y === m || (y.startsWith("dmg") && m.startsWith("dmg")));
      if (!ok) de(`${t(PIECES[k])}, ${t("statistique principale")}`, nomStat(m), String(v).split("/").map(nomStat).join(" / "), imgPiece(u.guide, p, slot));
    }
    for (const e of ecartsGuide(p, u, Object.keys(VISE))) st.push(`<div><small>${t(VISE[e.k])}</small><s>${valStat(e.k, e.moi)}</s><strong>${e.max ? t(`${nb(e.vise)} ou moins`) : valStat(e.k, e.vise)}</strong></div>`);
  }
  return `${l.length ? `<h4>${t("À changer")}</h4><ul class="chl">${l.join("")}</ul>` : ""}${st.length ? `<h4>${t("Statistiques à atteindre")}</h4><div class="stv">${st.join("")}</div>` : ""}`;
}
/** Image de la pièce (corps, pieds, sphère, corde) dans l'ensemble visé. */
const imgPiece = (g, p, slot) => { const s = (g.sets || []).find((x) => (slot > 4 ? x.n === 2 && g.sets.some((y) => y.n === 4) : x.n === 4)), i = s && idSet(s.nom); return i ? urlJeu(`icon/relic/${i}_${slot > 4 ? slot - 5 : slot - 1}.png`) : ""; };
const valStat = (k, v) => (["hp", "atk", "def", "spd"].includes(k) ? nb(Math.round(v)) : pct(nb(Math.round((v + (k === "err" ? 100 : 0)) * 10) / 10, 1)));
/** Tous les changements conseillés pour les équipes trouvées. */
function tousChangements() {
  const r = trouve();
  ouvre(`<h3>${t("Changements conseillés")}</h3><p>${t("Par rapport à ce que portent tes personnages. Les cônes sont déjà dans ton compte ; les reliques sont à trouver ou à échanger.")}</p>${aChanger().map((x) => `<section class="tch"><header class="fgh r${membre(x.id).p.rarete === 4 ? 4 : 5}">${img(membre(x.id).src)}<div><h3>${esc(membre(x.id).nom)}</h3><p>${x.guide ? gainGuide(x.id) : t(`Équipe ${x.k + 1}`)}</p></div></header>${changements(x.id, r.equipes[x.k]) || `<p>${t("Mêmes pièces que le guide : améliore leurs statistiques secondaires.")}</p>`}</section>`).join("")}`, { large: true });
}

/** Ce que veut dire l'étiquette d'un portrait. */
function etiquette(quoi, k, id) {
  const nom = esc(membre(id).nom), g = prevu(id);
  if (quoi === "build") {
    if (!g || g.id === "guide") return fiche(k, id);
    ouvre(`<h3>${nom} : ${t("Build")}</h3><p>${t("Le combat est simulé avec le build que tu as choisi sur la fiche de ce personnage, pas avec ce qu'il porte.")}</p><p>${t("Son niveau, ses eidolons et ses traces restent les tiens.")}</p><button class="sec" style="width:100%;min-height:48px" data-p="${k},${esc(id)}">${t("Voir quoi viser")}</button>`);
    return;
  }
  const m = enMain(id);
  ouvre(`<h3>${nom} : ${t(m ? "À la main" : "Auto")}</h3><p>${t(m ? "Ce personnage donne ce résultat si tu le joues toi-même au bon moment. Le reste du combat est en auto." : "Le combat est joué par l'auto-combat du jeu : tu n'as rien à faire.")}</p>${mainOuAuto(k, id, "eti")}<p>${t("Les deux façons sont simulées 100 fois. À la main n'est proposé que si le résultat est vraiment meilleur.")}</p>`);
}
/** Le même combat, le personnage en auto puis à la main (les autres comme affiché). */
function mainOuAuto(k, id, ecran = "fic") {
  const x = trouve().essais, autres = facon().split(",").filter((y) => y && y !== id);
  const cle = (l) => l.slice().sort().join(), un = (l) => { const z = x.combis[cle(l)].noeuds[k]; return points() ? total(z.med) : `${z.victoire < 0.5 ? t("perdu") : total(z.med)}<br>${pct(Math.round(z.victoire * 100))} ${t("de victoires")}`; };
  const aide = AIDE_MAIN.find(([y]) => y === id);
  return `${choixMain(id, `${k},${id},${ecran}`)}<div class="cmp"><div><b>${t("En auto")}</b><p>${un(autres)}</p></div><div><b>${t("À la main")}</b><p>${un([...autres, id])}</p></div></div>${aide ? `<p><b>${t("À la main :")}</b> ${te(aide[1])}</p>` : ""}`;
}
const VISE = { hp: "PV", atk: "ATQ", def: "DÉF", spd: "VIT", cr: "Taux CRIT", cd: "DGT CRIT", dmg: "Bonus DGT", brk: "Rupture", ehr: "Chances d'app.", res: "RÉS effets", err: "Régén. énergie", heal: "Soins", elation: "Allégresse" };
const PIECES = { corps: "Corps", pieds: "Pieds", sphere: "Sphère", corde: "Corde" };
const sourceGuide = (g) => (!g ? "" : g.jeu ? `<p>${t("Pièces recommandées par le jeu.")}${g.source.url ? ` ${t("Objectifs chiffrés :")} <a href="${esc(g.source.url)}" target="_blank" rel="noopener">${te(g.source.site || "Icy Veins")}</a>.` : ""}</p>` : `<p><a href="${esc(g.source.url)}" target="_blank" rel="noopener">${te(g.source.nom)}</a>, ${t("statistiques hors combat.")}</p>`);
/** Ce qu'il faut viser : statistiques, pièces et ensembles du build joué, à côté de ceux du joueur. */
function cible(p, b, x, df = "", nue = false) {
  const g = b.id === "guide" ? guideDe(p) : null, moi = p.stats || {}, c = (g && g.cibles) || {};
  const f = valStat, E = g && b.guide ? ecartsGuide(p, b, Object.keys(VISE)) : null;
  const L = Object.keys(VISE).filter((k) => (Object.keys(c).length ? c[k] || k === "dmg" || k === "err" : true) && b.stats[k]);
  return `${nue ? "" : `<h3>${te(p.nom)}</h3>${df}<h4>${t("À viser")}</h4>`}${g && g.jeu && !Object.keys(c).length ? "" : `<table class="cmpt"><tr><th></th><th>${t("Toi")}</th><th>${t("Objectif")}</th></tr>${L.map((k) => { const e = E && (c[k] || k === "dmg") ? E.find((y) => y.k === k) : (moi[k] || 0) >= b.stats[k] * 0.98 ? null : { vise: b.stats[k] }, ok = !e; return `<tr><td>${t(VISE[k])}</td><td>${f(k, moi[k] || 0)}</td><td class="${ok ? "bon" : "man"}">${ok ? "✓" : e.max ? t(`${nb(e.vise)} ou moins`) : f(k, e.vise)}</td></tr>`; }).join("")}</table>`}
${g && g.mains ? `<h4>${t("Statistique principale")}</h4><ul>${Object.entries(g.mains).map(([k, v]) => `<li>${t(PIECES[k] || k)} : ${String(v).split("/").map((y) => (y.endsWith("_pct") ? `${t(VISE[y.slice(0, -4)])} %` : t(VISE[y] || y))).join(" / ")}</li>`).join("")}</ul>` : ""}${g && (g.jeu || g).subs ? `<h4>${t("Statistiques secondaires")}</h4><p>${(g.jeu || g).subs.map(nomStat).join(", ")}</p>` : ""}
<h4>${t("Reliques")}</h4>${g && g.jeu ? `<ul><li>${g.jeu.s4.map((y) => te(y)).join(` ${t("ou")} `)}, ${t("4 pièces")}</li><li>${g.jeu.s2.map((y) => te(y)).join(` ${t("ou")} `)}, ${t("2 pièces")}</li></ul>` : listeSets(x && x.sets ? x.sets : b.sets, p.sets || [])}<p><b>${t("Cône :")}</b> ${g && g.jeu ? g.jeu.cones.map((y) => { const c0 = coneParIdJeu(String(y)); return c0 && t(c0.nomFr || c0.nom); }).filter(Boolean).join(` ${t("ou")} `) : esc((x && x.hypo && x.hypo.cone ? nomCone(x.hypo.cone) : b.cone && nomCone({ nom: b.cone.nom })) || t("Aucun"))}</p>
${sourceGuide(g)}${nue ? "" : `<button class="lien" data-pf="${esc(p.id)}">${t("Ouvrir la fiche complète")}</button>`}`;
}

/** Une ligne par résultat : son nom, une barre, et le nombre de combats qui le donnent. */
const rangs = (l) => { const h = Math.max(...l.map((b) => b.n)); return `<div class="rgs">${l.map((b) => `<div><span>${b.nom}${b.note ? `<small>${b.note}</small>` : ""}</span><i>${b.n ? `<u${b.ok < b.n ? ` style="width:${((b.n / h) * 100).toFixed(1)}%;background:linear-gradient(to right,#38629c ${Math.round((b.ok / b.n) * 100)}%,#8593a8 0)"` : ` style="width:${((b.n / h) * 100).toFixed(1)}%"`}></u>` : ""}</i><b>${b.n}</b></div>`).join("")}</div>`; };
/** Combats rangés par étoiles obtenues, puis par score ou durée ; le meilleur en haut. */
function barres(x, z) {
  const pts = points(), joues = x.combats.filter((c) => pts || c.gagne), perdus = z.n - joues.length, R = record(), l = [];
  const plein = (c) => c.etoiles === x.max_etoiles;
  if (joues.length) {
    const v = joues.map((c) => c.total), min = Math.min(...v), max = Math.max(...v), pas = pasLisible(max - min, pts && max >= 1e4 ? 5 : 7, !pts);
    for (let a = Math.floor(min / pas) * pas; a <= max; a += pas) {
      const q = joues.filter((c) => c.total >= a && c.total < a + pas), dans = (y) => y >= a && y < a + pas;
      l.push({ nom: pas === 1 ? cycles(a) : `${nb(a)} – ${nb(a + pas - 1)}`, n: q.length, ok: q.filter(plein).length, note: [dans(pts ? z.moy : Math.round(z.moy)) && t("moyenne"), R && dans(R.valeur) && t("ton record")].filter(Boolean).join(", ") });
    }
    if (pts) l.reverse();
  }
  if (perdus) l.push({ nom: t("perdu"), n: perdus, ok: 0 });
  const e = x.repartition.map((_, i) => ({ nom: `${i} / ${x.max_etoiles} ★`, n: x.combats.filter((c) => c.etoiles === i).length })).filter((b) => b.n).reverse().map((b) => ({ ...b, ok: b.nom.startsWith(`${x.max_etoiles} /`) ? b.n : 0 }));
  return `<h4>${t(`Étoiles obtenues, sur ${z.n} combats`)}</h4>${rangs(e)}<h4>${t(pts ? `Scores obtenus, sur ${z.n} combats` : `Cycles utilisés, sur ${z.n} combats`)}</h4>${rangs(l)}
<p class="cle">${l.some((b) => b.ok) ? `<i></i>${t(`${x.max_etoiles} étoiles`)}` : ""}${l.some((b) => b.ok < b.n) ? `<i class="g"></i>${t("Il manque une étoile ou plus")}` : ""}</p>`;
}
function stats(garde) {
  const r = trouve(), x = essais();
  if (!x) return;
  const pts = points(), but = seuil(), z = resume(x), f = (v, ok) => (!pts && !ok ? t("perdu") : nb(v));
  const aides = AIDE_MAIN.filter(([id]) => deuxFacons(id)).map(([id, y]) => `<h4>${esc(membre(id).nom)}</h4>${choixMain(id)}${enMain(id) ? `<p>${te(y)}</p>` : ""}`).join("");
  // En cycles, le meilleur combat est le plus court ; en points, le plus haut.
  const lig = x.noeuds.map((z, k) => { const pire = pts ? z.min : z.max, haut = pts ? z.max : z.min; return `<tr><td>${t(`Équipe ${k + 1}`)}</td><td>${f(haut, z.victoire > 0)}</td><td>${f(z.med, z.victoire >= 0.5)}</td><td>${f(pire, z.victoire >= 1)}</td>${pts ? "" : `<td>${pct(Math.round(z.victoire * 100))}</td>`}</tr>`; }).join("");
  const faible = x.noeuds.length > 1 && x.etoilesMax < 0.3 ? x.noeuds.map((z, k) => [z, k]).sort((a, b) => a[0].victoire - b[0].victoire || (pts ? a[0].med - b[0].med : b[0].med - a[0].med))[0][1] : null;
  const am = r.ameliorations && r.ameliorations.etapes && r.ameliorations.etapes.length ? `<details class="plus"><summary>${t("Comment gagner plus d'étoiles")}</summary><ol>${r.ameliorations.etapes.map((s) => `<li><b>${t(`Équipe ${s.noeud}`)}</b> ${te(s.libelle)}</li>`).join("")}</ol></details>` : "";
  const v = (y) => (y == null ? t("perdu") : pts ? nb(y) : cycles(y));
  ouvre(`<h3>${t(`Statistiques des ${z.n} combats`)}</h3><p>${t(`Layrical a joué ${z.n} fois ce combat avec tes équipes. Le hasard (coups critiques, cibles) change le résultat à chaque fois.`)}</p>${aides}
${tuiles([[t("Meilleur"), v(z.haut), z.haut == null ? "" : t(`${chance(z.foisHaut / z.n)} des combats`)], [t("Moyenne"), z.moy == null ? t("perdu") : dureeMoy(z.moy), moyenneDe(z)], [t("Pire"), z.joues < z.n ? t("perdu") : v(z.bas), z.joues < z.n ? t(`${chance(1 - z.joues / z.n)} des combats`) : ""]])}
<p>${but ? `<b>${t("Objectif :")}</b> ${pts ? t(`${nb(but)} points ou plus pour toutes les étoiles.`) : t(`${cycles(but)} ou moins pour toutes les étoiles.`)} ` : ""}${pts ? "" : t("Moins il y a de cycles, mieux c'est.")}</p>
${barres(x, z)}
${x.noeuds.length > 1 || !pts ? `<h4>${t("Équipe par équipe")}</h4><table><tr><th></th><th>${t("Meilleur")}</th><th>${t("Typique")}</th><th>${t("Pire")}</th>${pts ? "" : `<th>${t("Gagné")}</th>`}</tr>${lig}</table><p class="q">${t("Typique : la moitié des combats fait mieux, l'autre moitié moins bien.")}</p>` : ""}
${faible == null ? "" : `<p>${t(`L'équipe ${faible + 1} est la plus lente.`)}${record() && !(pts ? z.haut > record().valeur : z.haut != null && z.haut < record().valeur) ? ` ${t("Ton record en jeu reste ta meilleure référence.")}` : ""}</p>`}${trouve().equipes.map((_, k) => risquee(k)).join("")}${am}<button class="lien" data-f="cal">${t("Détails du calcul")}</button>`, { garde });
}
/** Équipe au meilleur score plus haut, mais moins sûre, que celle retenue par la moyenne. */
function risquee(k) {
  const q = (trouve().risque || [])[k];
  if (!q) return "";
  const v = points() ? nb(q.record) : cycles(q.record);
  return `<h4>${t(trouve().equipes.length > 1 ? `Équipe ${k + 1} : plus risquée, record plus haut` : "Plus risquée, record plus haut")}</h4><p><b>${q.membres.map((id) => esc(membre(id).nom)).join(", ")}</b></p><p>${t(`Jusqu'à ${v}.`)} ${t(`${chance(q.chance)} des combats font mieux que le record de ton équipe conseillée, ${chance(q.perdu)} sont perdus.`)} ${t("Essais en auto.")}</p>`;
}
function calcul() {
  const r = trouve();
  if (!r) return;
  const l = [["Combats joués par équipe", nb(r.essais ? r.essais.n : 24)], ["Façon de jouer", t(r.essais && r.essais.main ? "Auto, puis à la main" : "Auto")], ["Recherche", r.choisies ? t("Tes équipes") : `${t(r.profondeur === "approfondie" ? "Approfondie" : "Rapide")}, ${nb(r.combats || 0)} ${t("essais")}`],
    ["Durée", `${nb((r.duree || 0) / 1000, 0)} s`], ["Règles de combat", t("Lues dans le jeu")], ["Correction ajoutée", (r.calage && r.calage.parMode && r.calage.parMode[V.m]) === 1 ? t("Aucune") : `×${(r.calage && r.calage.parMode && r.calage.parMode[V.m]) || 1}`]];
  ouvre(`<h3>${t("Détails du calcul")}</h3><table>${l.map((x) => `<tr><td>${t(x[0])}</td><td>${x[1]}</td></tr>`).join("")}</table><button class="lien" data-f="sta">${t("Revenir aux statistiques")}</button>`);
}
async function bonus() {
  await dictionnaire("textes");
  const s = S.saison, n = S.n, b = [];
  for (const x of n.particularites || []) b.push(x);
  const z = n.buff && n.buff.texte ? n.buff : s.buff && s.buff.texte ? s.buff : null;
  if (z) b.push(z);
  const choix = V.m === "arbitrage" ? (n.boss && n.difficile && n.difficile.buffsAuChoix) || [] : s.buffsAuChoix || [];
  const listes = Array.isArray(choix[0]) ? choix.slice(0, parties().length) : choix.length ? [choix] : [];
  const bloc = (x) => `<div class="bnf">${x.nom ? `<b>${te(x.nom)}</b>` : ""}${par(x.texte)}</div>`;
  ouvre(`<h3>${t("Bonus de l'étage")}</h3>${b.map(bloc).join("")}${listes.map((l, i) => `<h4>${t("Bénédictions au choix")}${listes.length > 1 ? `, ${t(`équipe ${i + 1}`)}` : ""}</h4><div class="bns">${l.map(bloc).join("")}</div>`).join("")}${(s.buffsSecondaires || []).length ? `<h4>${t("Effets secondaires")}</h4><div class="bns">${s.buffsSecondaires.map(bloc).join("")}</div>` : ""}${!b.length && !listes.length ? `<p>${t("Cet étage n'a pas de bonus.")}</p>` : ""}${listes.length ? `<p>${t("La recherche choisit la meilleure pour chaque équipe.")}</p>` : ""}`, { large: true });
}
function reglages(garde) {
  const aha = niveauAideAha(ctx.compte), src = lireScenario().stats || "reliques", beta = !!lireScenario().beta;
  const o = (k, v, l, a) => `<button data-${k}="${v}" aria-pressed="${a}">${t(l)}</button>`;
  ouvre(`<h3>${t("Réglages de la recherche")}</h3><div class="rgl"><h4>${t("Durée")}</h4><div class="ong">${o("rg", "rapide", "Rapide (1 à 2 min)", V.prof === "rapide")}${o("rg", "approfondie", "Approfondie (15 min)", V.prof === "approfondie")}</div><p>${V.prof === "rapide" ? t("Suffit presque toujours. Robin et Phaénon sont aussi essayés à la main.") : t("Quatre fois plus de combats, et tous tes équipements essayés un par un.")}</p></div>
<div class="rgl"><h4>${t("Équipement des personnages")}</h4><div class="ong">${o("eq", "reliques", "Le mien", src === "reliques")}${o("eq", "mieux", "Guide si meilleur", src === "mieux")}${src === "choisis" || ctx.compte.listePersos().some((p) => p.buildChoisi && p.buildChoisi !== "reliques") ? o("eq", "choisis", "Mes builds", src === "choisis") : ""}</div><p>${t(src === "mieux" ? "Les personnages mal équipés, et les Voies du Pionnier jamais importées, sont joués avec le build de leur guide. Le résultat te dit quoi viser." : src === "choisis" ? "Chaque personnage est joué avec le build choisi sur sa fiche." : src === "guides" ? "Tous les personnages sont joués avec le build de leur guide." : "Tes personnages sont joués avec leurs reliques, et le meilleur cône de ton compte. Une Voie du Pionnier jamais importée n'est pas essayée : choisis « Guide si meilleur ».")}</p></div>
<div class="rgl"><h4>${t("Personnages de la bêta 5.0")}</h4><div class="ong">${o("ib", 0, "Ne pas les essayer", !beta)}${o("ib", 1, "Inclure la bêta 5.0", beta)}</div><p>${t(beta ? "La recherche peut proposer Luciole • Luminescence, Apatris et le Pionnier de la Finalité, même si tu ne les as pas. Ils jouent sans eidolon, avec un équipement prêté. Leurs chiffres peuvent changer avant la sortie." : "La recherche n'utilise que tes personnages. Tu peux quand même placer toi-même un personnage de la bêta dans « Choisir mes personnages ».")}</p></div>
<div class="rgl"><h4>${t("Aide d'Aha")}</h4><div class="ong">${[0, 1, 2, 3].map((x) => o("ah", x, x ? `Niv. ${x}` : "Aucune", aha === x)).join("")}</div><p>${t("Bonus de l'événement « Puissance des vœux », dans les étages touchés par la Voracité. Niveau 3 une fois l'événement terminé.")}</p></div>
<button class="lien" data-f="sce">${t("Essayer d'autres eidolons ou statistiques")}</button>`, { garde, large: true });
}
const scenario = () => { const b = blocScenario(ctx, () => { oublierRecherches(); scenario(); }); if ("open" in b) b.open = true; ouvre(b, { garde: true, apres: () => vue(true) }); };

function saisons() {
  const l = saisonsDe(V.m);
  ouvre(`<h3>${t("Autres saisons")}</h3><div class="lst">${l.map((s) => { const b = bilanSaison(V.m, s); return `<button data-sa="${s.id}" aria-current="${s.id === S.saison.id}"><span><b>${te(s.nom || "Prochaine saison")}${badgeBeta(s)}</b>${s.dates ? reste(s) : t(`Saison ${s.id}`)}</span>${b ? `<i>${b} ★</i>` : ""}</button>`; }).join("")}</div>${V.m === "ombre" ? `<button class="lien" data-su>${t("Mes runs et mes équipes notées à la main")}</button>` : ""}`);
}
function ennemis() {
  const l = parties(), res0 = (e) => Object.entries(e.res || {}).filter(([, v]) => v).map(([c, v]) => `<span>${img(urlJeu(`icon/element/${ELEM[c][0]}.png`))}${pct(Math.round(v * 100))}</span>`).join("");
  const carte = (k, n) => {
    const e = D.ennemis[k];
    if (!e) return "";
    return `<details class="enr"${A.pc ? " open" : ""}><summary>${img(urlMonstre(e.icone) || "")}<span><b>${te(e.nom)}${n > 1 ? ` ×${n}` : ""}</b>${t(`${nb(e.pv)} PV`)}<span class="fai">${e.faiblesses.map((c) => img(urlJeu(`icon/element/${ELEM[c][0]}.png`), t(ELEM[c][1]))).join("")}</span></span></summary><div><div class="sts">${[["Niveau", e.niveau], ["ATQ", nb(Math.round(e.atq))], ["DÉF", nb(Math.round(e.def))], ["VIT", nb(e.vit)], ["Robustesse", nb(e.robustesse)], ["RÉS effets", pct(Math.round((e.resEffets || 0) * 100))]].filter((x) => x[1] !== "0").map((x) => `<div><span>${t(x[0])}</span><b>${x[1]}</b></div>`).join("")}</div>${res0(e) ? `<p class="rsi">${t("Résistances")} ${res0(e)}</p>` : ""}</div></details>`;
  };
  const compte = (v) => { const m = new Map(); for (const k of v) m.set(k, (m.get(k) || 0) + 1); return [...m]; };
  ouvre(`<h3>${t("Détail des ennemis")}</h3>${limiteBeta(S.saison, "saison", "etage")}<div class="vgs">${l.map((p, i) => `<div>${l.length > 1 ? `<h4>${t(`Équipe ${i + 1}`)}</h4>` : ""}${p.moitie.vagues.map((v, j) => `${p.moitie.vagues.length > 1 ? `<h5>${t(`Vague ${j + 1}`)}</h5>` : ""}${compte(v).map(([k, n]) => carte(k, n)).join("")}`).join("")}</div>`).join("")}</div>`, { large: true });
}

/* Choisir mes personnages : on touche une place, puis un personnage. Les places laissées libres sont remplies par la recherche. */
function composition() {
  const c = cleNiveau(V.m, S.saison.id, S.n.id, V.d !== "normal"), n = parties().length, x = ((V.compo ||= {})[c] ||= Array.from({ length: n }, () => [null, null, null, null]));
  // Équipes gardées d'une visite précédente : un personnage qui n'est plus dans le compte laisse sa place vide.
  for (const e of x) for (const j in e) if (e[j] && !ctx.compte.personnages[e[j]] && !persosBeta().some((p) => p.id === e[j])) e[j] = null;
  return x;
}
function composer(garde) {
  const c = composition(), l = parties(), pris = new Set(c.flat().filter(Boolean)), R = record();
  const gens = new Set([...pris].map((id) => personneDe(ctx.compte.personnages[id] || { id }))); // une seule Voie du Pionnier, une seule March 7th
  if (!V.place) { for (let k = 0; k < c.length && !V.place; k++) { const j = c[k].indexOf(null); if (j >= 0) V.place = [k, j]; } }
  const plein = c.every((e) => e.every(Boolean));
  memoriser();
  const y = el("dlg").querySelector(".ros") ? el("dlg").querySelector(".ros").scrollTop : 0;
  const persos = [...persosBeta(), ...ctx.compte.listePersos().filter((p) => niveauSim(p)).sort(ordreJeu)];
  ouvre(`<h3>${t("Choisir mes personnages")}</h3><p class="cph">${t("Choisis au moins un personnage dans l'équipe de ton choix : Layrical trouve les autres. Si tu remplis tout, il joue tes équipes.")}</p><div class="cpo${plein ? " fini" : ""}">${c.map((e, k) => { const x = adversaire(l[k]); return `<div><b>${l.length > 1 ? `<button data-tq="${k}" aria-pressed="${!!V.place && V.place[0] === k}">${t(`Équipe ${k + 1}`)}</button>` : t("Ton équipe")}</b><div class="adv">${img(imgEnnemi(x.e))}<span>${te(x.e ? x.e.nom : "?")}</span>${faiblesses(x.f)}</div>${e.map((id, j) => { const m = id && membre(id); return `<button data-pl="${k},${j}" aria-pressed="${!!V.place && V.place[0] === k && V.place[1] === j}" aria-label="${m ? `${t("Retirer")} ${esc(m.nom)}` : t("Place libre")}">${m ? `${img(m.src, "", rar(m))}<span>${esc(m.nom)}</span>` : "+"}</button>`; }).join("")}</div>`; }).join("")}</div>
<input class="plq" id="roq" type="search" value="${esc(V.rq || "")}" placeholder="${t("Nom du personnage")}" aria-label="${t("Nom du personnage")}"><div class="ros">${persos.map((p) => { const m = membre(p.id); return `<button data-ch="${esc(p.id)}" ${plein || pris.has(p.id) || gens.has(personneDe(p)) ? "disabled" : ""}>${img(m.src, "", rar(m))}${badgeBeta(p)}<span>${esc(m.nom)}${Number(m.gid) >= 8000 && Number(m.gid) < 9000 && p.voie ? `<small>${t(p.voie)}</small>` : ""}</span></button>`; }).join("")}</div>
<div class="cpb">${R && !plein ? `<button class="lien" data-rj>${t("Reprendre mes équipes en jeu")}</button>` : ""}${trouve() && !plein ? `<button class="lien" data-rt>${t("Reprendre les équipes trouvées")}</button>` : ""}${pris.size ? `<button class="lien" data-vi>${t("Tout enlever")}</button>` : ""}</div>
<button class="go" data-te ${pris.size ? "" : "disabled"}>${t(plein ? "Jouer 100 combats" : "Trouver les autres")}</button>`, { garde, annule: true, plein: true });
  const r = el("dlg").querySelector(".ros");
  if (r) { filtrerRoster(); r.scrollTop = y; }
}
/** Ne garde visibles que les personnages dont le nom contient la recherche. */
const plat = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function filtrerRoster() {
  const q = plat(V.rq || "");
  for (const b of el("dlg").querySelectorAll(".ros button")) b.hidden = !plat(b.textContent).includes(q) && !repondA(ctx.compte.personnages[b.dataset.ch], q);
}
document.addEventListener("input", (ev) => { if (ev.target.id === "roq") { V.rq = ev.target.value; filtrerRoster(); } });
/** Étoiles obtenues en jeu, corrigées à la main (mémoires permanentes, ou import absent). */
function corriger(garde) {
  const s = S.saison, l = S.n.cavaliers || [S.n], arb = V.m === "arbitrage", sup = !arb && superieure(V.m, s, S.n);
  ouvre(`<h3>${t("Mes étoiles en jeu")}</h3>${l.map((n) => { const x = etoiles(V.m, s, n) || { n: 0, extra: 0 }; return `<h4>${esc(nomEtage(V.m, s, n))}</h4><div class="ong">${[0, 1, 2, 3].map((k) => `<button data-et="${esc(n.id)},${k}" aria-pressed="${x.n === k}">${k} ★</button>`).join("")}</div>${sup ? `<button class="lien" data-ex4="${esc(n.id)}">${x.extra ? t("Retirer l'étoile stellaire") : t("J'ai aussi l'étoile stellaire")}</button>` : ""}`; }).join("")}<p>${t("L'import HoYoLAB les remplit tout seul, sauf pour Xianzhou et Belobog.")}</p>`, { garde, apres: () => vue(true) });
}
const F = { cyc: expliqueCycle, chg: tousChangements, sta: () => stats(), cal: calcul, bon: bonus, reg: () => reglages(), com: () => { V.place = null; V.rq = ""; composer(); }, don: ennemis, sai: saisons, sce: scenario, cor: () => corriger() };

/* ---------------------------------- clics ---------------------------------- */

const situer = () => { ctx.dernierMode = V.m; ctx.situer(V.e === "home" ? "accueil" : `mode-${V.m}`); };
function allerMode(m) {
  if (!D) { ctx.aller(`mode-${m}`); return; } // accueil affiché avant la fin des lectures
  V.m = m; V.d = "normal"; V.e = "avant"; V.n = (V.etages || {})[m] || null;
  if (m !== "chaos") V.mem = 0;
  placer();
  situer();
  vue();
}
/** Saison et étage affichés ; par défaut le dernier étage. */
function placer() {
  const s = saisonDe(V.m, V.mem), l = etagesDe(V.m, s);
  const n = V.n && String(V.n).endsWith("-cavaliers") && V.m === "arbitrage" ? cavaliersDe(s) : l.find((x) => x.id === V.n) || l[l.length - 1];
  S = { saison: s, n };
  V.n = n.id;
}
const ouvrirEtage = (id) => {
  const l = etagesDe(V.m, S.saison), n = l.find((x) => String(x.id) === String(id));
  S.n = V.m === "arbitrage" && !n.boss ? cavaliersDe(S.saison) : n;
  V.n = S.n.id; V.d = (V.sup || []).includes(`${V.m} ${V.n}`) && superieure(V.m, S.saison, S.n) ? "stellaire" : "normal"; V.vr = 1; V.main = 0;
  V.e = "etage";
};

surClic((b, d) => {
  if (A.page !== "combats" && !("bd" in d)) return false;
  if (d.f && F[d.f]) F[d.f]();
  else if (d.mn) {
    const l = facon().split(",").filter((y) => y && y !== d.mi);
    if (+d.mn) l.push(d.mi);
    V.main = `=${l.sort().join()}`; // « = » : choix du joueur, même s'il est vide (tout en auto)
    vue(true);
    const [k, , ecran] = (d.mf || "").split(",");
    if (ecran === "eti") etiquette("main", +k, d.mi); else if (ecran) fiche(+k, d.mi); else stats(true);
  }
  else if (d.eti) { const i = d.ei.indexOf(","); etiquette(d.eti, +d.ei.slice(0, i), d.ei.slice(i + 1)); }
  else if (d.p) { const i = d.p.indexOf(","); fiche(+d.p.slice(0, i), d.p.slice(i + 1)); }
  else if (d.pf) { ferme(); ctx.ouvrirPerso(d.pf); }
  else if (d.m) allerMode(d.m);
  else if (d.me) { V.mem = +d.me; V.n = null; placer(); vue(); }
  else if ("ho" in d) allerMode(V.m);
  else if ("ex" in d) donnees().then(exemple, () => dit(t("Impossible de charger les données. Vérifie ta connexion.")));
  else if ("im" in d) importer(ctx);
  else if ("hy" in d) lier(ctx);
  else if ("go" in d) lancer();
  else if ("rv" in d) { V.e = "res"; V.vr = 0; V.main = 0; vue(); }
  else if ("te" in d) { const c = composition().map((e) => e.slice()); ferme(); if (c.every((e) => e.every(Boolean))) lancer(c); else lancer(null, c.map((e) => e.filter(Boolean))); }
  else if ("an" in d) { annuler(); V.e = "etage"; vue(); }
  else if ("bd" in d) {
    const T = enCours();
    if (!T) return true;
    V.m = T.mode; V.saisons[T.mode] = [100, 900].includes(T.saison.id) ? V.saisons[T.mode] : T.saison.id; V.mem = Math.max(0, MEMOIRES.findIndex((x) => x[1] === T.saison.id));
    V.n = T.niv.id; V.d = T.d; V.vr = 0; V.main = 0; S = { saison: T.saison, n: T.niv };
    V.e = T.fin ? (T.erreur ? "etage" : "res") : "rech";
    const err = T.erreur;
    if (T.fin) ranger();
    ferme(); A.page = "combats"; situer(); vue();
    if (err) dit(err);
  } else if (d.vr) { V.vr = +d.vr; V.main = 0; vue(true); }
  else if ("ar" in d) retour();
  else if (d.z) zoomer(b, d.z);
  else if (d.rg) { V.prof = d.rg; if (A.pc) vue(true); else memoriser(); reglages(true); }
  else if (d.eq) { poserStats(d.eq); oublierRecherches(); if (A.pc) vue(true); reglages(true); }
  else if (d.ib) { poserInclureBeta(d.ib === "1"); oublierRecherches(); if (A.pc) vue(true); reglages(true); }
  else if (d.ah) { ctx.compte.enregistrerJoueur({ aideAha: +d.ah }); oublierRecherches(); reglages(true); }
  else if (d.sa) { V.saisons[V.m] = +d.sa; V.n = null; placer(); ferme(); vue(); }
  else if ("su" in d) { ferme(); ctx.aller("mode-ombre", { sous: "runs" }); }
  else if (d.tq) { const j = composition()[+d.tq].indexOf(null); if (j >= 0) V.place = [+d.tq, j]; composer(true); }
  else if (d.pl) { const [k, j] = d.pl.split(",").map(Number), c = composition(); c[k][j] = null; V.place = [k, j]; composer(true); }
  else if (d.ch !== undefined && A.page === "combats") { const c = composition(); if (V.place) { const [k, j] = V.place; c[k][j] = d.ch; V.place = c[k].includes(null) ? [k, c[k].indexOf(null)] : null; V.rq = ""; } composer(true); }
  else if ("rj" in d) { record().eq.forEach((e, k) => { composition()[k] = [0, 1, 2, 3].map((j) => { const p = e.ids[j] && persoJeu(e.ids[j]); return p ? p.id : null; }); }); V.place = null; composer(true); }
  else if ("rt" in d) { trouve().equipes.forEach((e, k) => { composition()[k] = [0, 1, 2, 3].map((j) => e.membres[j] || null); }); V.place = null; composer(true); }
  else if ("vi" in d) { composition().forEach((e) => e.fill(null)); V.place = null; composer(true); }
  else if (d.et || d.ex4) {
    const id = d.et ? d.et.slice(0, d.et.lastIndexOf(",")) : d.ex4, n = (S.n.cavaliers || [S.n]).find((x) => String(x.id) === id), j = etoilesJeu(V.m, S.saison, n) || {};
    ctx.compte.enregistrerEtoilesJeu([{ cle: cleNiveau(V.m, S.saison.id, n.id), val: { extra: 0, ...j, ...(d.et ? { etoiles: +d.et.slice(d.et.lastIndexOf(",") + 1) } : { etoiles: j.etoiles ?? 3, extra: j.extra ? 0 : 1 }), date: new Date().toISOString().slice(0, 10), source: "manuel" } }]);
    corriger(true);
  } else return false;
  return true;
});
document.addEventListener("change", (ev) => {
  if (ev.target.id !== "st") return;
  V.d = ev.target.checked ? "stellaire" : "normal"; V.e = "etage"; V.vr = 1;
  V.sup = [...(V.sup || []).filter((x) => x !== `${V.m} ${V.n}`), ...(V.d === "stellaire" ? [`${V.m} ${V.n}`] : [])].slice(-12);
  vue();
  const k = el("st");
  k.checked = V.d === "normal"; k.offsetWidth; k.checked = V.d !== "normal";
  k.focus({ focusVisible: false });
});
function retour() {
  if (V.e === "etage" || A.pc) { zoom = 1; V.e = "avant"; V.d = "normal"; vue(); zoom = 0; anim("rec"); }
  else { V.e = "etage"; vue(); }
}
surRetour(() => {
  if (A.page !== "combats" || V.e === "home") return false;
  if (V.e === "avant") { V.e = "home"; situer(); vue(); } else retour();
  return true;
});
/** On plonge dans le cristal touché, jusqu'aux ennemis de l'étage. */
function zoomer(b, id) {
  if (V.e !== "avant") return;
  const c = el("sc"), q = c.getBoundingClientRect(), k = b.querySelector("img").getBoundingClientRect(), x = k.x + k.width / 2, y = k.y + k.height / 2;
  c.style.transformOrigin = `${x - q.x}px ${y - q.y}px`;
  c.style.setProperty("--dx", `${q.x + q.width / 2 - x}px`);
  c.style.setProperty("--dy", `${q.y + q.height / 2 - y}px`);
  c.classList.add("fx"); c.offsetWidth; c.classList.add("zz");
  setTimeout(() => {
    if (V.e !== "avant" || A.page !== "combats") return;
    zoom = 1; ouvrirEtage(id); vue(); zoom = 0;
    anim("arr"); suite(".en article,.lig", MONTE, 80, { d: 60 }); suite(".obj,.opt button,.etp>aside>*", MONTE, 45, { d: 160 });
  }, RM.matches ? 0 : 440);
}
/** Nouveau joueur : à quoi ressemble un résultat. */
function exemple() {
  const eq = [1408, 1313, 1309, 1414];
  ouvre(`<h3>${t("Exemple de résultat")}</h3><p>${t("Layrical joue 100 combats avec tes personnages, puis te montre :")}</p><section class="eq cla"><div class="per">${eq.map((g) => `<span>${img(portrait(g))}${esc(nomCourt(String(g), null))}</span>`).join("")}</div></section><ul class="pts"><li>${t("l'équipe à jouer, contre chaque ennemi")}</li><li>${t("tes chances d'avoir toutes les étoiles")}</li><li>${t("l'équipement à échanger, s'il y a mieux dans ton compte")}</li></ul><button class="go" data-im>${t("Importer mes personnages")}</button>`);
}

/* ---------------------------------- entrée ---------------------------------- */

async function donnees() {
  const [chaos, fiction, ombre, arbitrage, ennemisD, decors, persos] = await Promise.all([...Object.values(FICHIERS).map((f) => charger(`data/modes/${f}`)), charger("data/modes/ennemis.json"), charger("data/decors.json"), charger("data/reference/persos.json")]);
  const ban = await charger("data/bannieres.json");
  D = { chaos, fiction, ombre, arbitrage, ennemis: ennemisD, decors, persos: persos.persos || {}, ban };
}
/** Affiche l'accueil (`mode` vide) ou l'écran d'un mode. */
export async function rendreCombats(c, mode, doux = false) {
  ctx = c;
  reprendreChoix();
  if (!D) {
    // L'accueil d'un nouveau joueur ne montre aucune donnée du jeu : affiché tout de suite, le reste se lit derrière.
    if (!mode && vide()) { V.e = "home"; vue(doux); donnees().then(placer, () => {}); return; }
    if (!el("ec").innerHTML || V.e === "home") peindre({ html: `<div class="att" role="status">${t("Chargement…")}</div>` });
    try { await donnees(); } catch (e) { peindre({ html: `<div class="inv"><p>${t("Impossible de charger les données. Vérifie ta connexion.")}</p></div>` }); return; }
    if (A.page !== "combats" || (mode && ctx.onglet !== `mode-${mode}`)) return; // parti ailleurs pendant la lecture
    if (mode) reprendrePlace(mode);
  }
  if (!mode) V.e = "home";
  else if (V.m !== mode || V.e === "home") { V.m = mode; V.e = "avant"; V.d = "normal"; V.n = (V.etages || {})[mode] || null; }
  placer();
  if (V.e === "res" && !trouve()) V.e = "etage";
  vue(doux);
}
/* Page rechargée : on retrouve l'étage et l'écran où l'on était (même onglet du navigateur). */
const PLACE = "srt.place";
/* Choix gardés d'une visite à l'autre : durée de recherche, dernier mode et dernier étage de chacun, difficulté supérieure, équipes choisies à la main. Un choix devenu impossible est ignoré à l'usage. */
const CHOIX = "srt.combats";
let choixLus = false;
function memoriser() {
  if (!choixLus) return;
  if (V.n && V.e !== "home") (V.etages ||= {})[V.m] = V.n;
  const compo = Object.fromEntries(Object.entries(V.compo || {}).filter(([, e]) => e.some((x) => x.some(Boolean))).slice(-12));
  try { localStorage.setItem(CHOIX, JSON.stringify({ m: V.m, prof: V.prof, etages: V.etages, sup: V.sup, compo })); } catch { /* rien */ }
}
function reprendreChoix() {
  if (choixLus) return;
  choixLus = true;
  try {
    const x = JSON.parse(localStorage.getItem(CHOIX) || "null") || {};
    if (NOMS[x.m]) V.m = x.m;
    if (x.prof === "approfondie") V.prof = x.prof;
    V.etages = x.etages || {}; V.sup = x.sup || []; V.compo = x.compo || {};
    V.n = V.etages[V.m] || null;
  } catch { /* rien */ }
}
window.addEventListener("pagehide", () => { try { const { m, n, d, e, mem, saisons } = V; sessionStorage.setItem(PLACE, JSON.stringify({ m, n, d, e, mem, saisons })); } catch { /* rien */ } });
function reprendrePlace(mode) {
  try {
    const x = JSON.parse(sessionStorage.getItem(PLACE) || "null");
    if (x && x.m === mode && x.e !== "home") Object.assign(V, x, { e: x.e === "rech" ? "etage" : x.e });
  } catch { /* rien */ }
}
/** Compte ou réglages changés pendant l'affichage. */
export const rafraichirCombats = () => { if (D && ctx && A.page === "combats") vue(true); };
