/**
 * personnages.js — écran Personnages, comme le menu du jeu : la liste (éléments, recherche, tri), les cônes possédés, et la fiche
 * de chaque personnage (Détails, Cône, Reliques, Traces, Eidolons). Repris de la maquette « Menus de Layrical ».
 * Chaque changement est enregistré tout de suite et peut être annulé. Changer le niveau, l'élévation ou les traces recalcule le
 * panneau pour la simulation (profils.panneauCourant) : base × (1 + % du panneau) + plats des reliques.
 */
import { t, dictionnaire } from "../core/langue.js";
import { h, toast } from "../core/dom.js";
import { charger } from "./base.js";
import { urlJeu, urlVoie, urlPerso, urlElement, urlCone, urlSet, idPerso, idSet, idCone, ordreJeu } from "./images.js";
import { ELEMENTS, genre, libelleMineure } from "./commun.js";
import { A, el, esc, te, nb, pct, par, parCone, img, badgeBeta, limiteBeta, bouge, suite, REB, RES, MONTE, SAUTE, pileF, fondu, ouvre, ferme, dit, tait, peindre, surClic, surRetour, surGlisse } from "./coque.js";
import { editerPerso, chargerDonneesJeu, kitDe, regleTraces } from "./persos.js";
import { couvertureDe, poserStats } from "./scenario.js";
import { blocRevue, chargerFichePerso } from "./revue.js";
import { panneauReglages } from "./reglages-joueur.js";
import { formulaireBuild } from "./form-build.js";
import { chargerArbres, chargerFormes, chargerEx, chargerImgsEidolons } from "./arbre-traces.js";
import { chargerPersosJeu, aCompleter, corrigerAnciensAjouts, possede } from "../domain/groupes.js";
import { NOM_KIT, repondA, aDesStats, progression, panneauCourant, ajusterMineures, elevationsPossibles, elevationPour } from "../domain/sim/profils.js";
import { trouverCone, CONES, coneParId } from "../domain/sim/catalogue-cones.js";
import { tracesDe } from "../domain/sim/traces-jeu.js";
import { doublons, NOM_STAT, STAT_EN_PCT } from "../domain/mihomo.js";
import { competencesNiveaux, NIVEAU_MAX_COMP } from "../domain/sim/eidolons.js";
import { listeBuilds, copierBuild } from "../domain/sim/builds.js";
import { importer } from "./liaison.js";
import { insigne } from "./insigne.js";
import { ordreCartes } from "../domain/note.js";
import { chargerBanc, notable, noteDe, noteVisible, carteEnAttente, feuilleNote, lancerNote, gesteClassement } from "./note.js";
import { cadrage } from "./cadrages.js";
import "./carte.js";
import { guideDe } from "../domain/sim/builds.js";
import { persosBeta } from "../domain/beta.js";

let ctx = null, J = null;
/** e : liste, fiche (téléphone) ; cur : perso affiché ; tab : onglet ; cones : liste des cônes. */
const V = { e: "liste", cur: null, tab: 0, cones: false, el: "", q: "", ch: false, voie: "", tri: "jeu", triC: "rar", rel: 0, nd: 1, eid: 1, sup: 0, supDe: null, build: 0, y: 0, sens: 0, vu: "", eAv: 0, tv: false, aj: "" };

const VOIES = ["Destruction", "Chasse", "Érudition", "Harmonie", "Nihilité", "Préservation", "Abondance", "Souvenir", "Allégresse", "Finalité"];
const COMP = { Normal: "ATQ normale", BPSkill: "Compétence", Ultra: "Ultime", Talent: "Talent", Maze: "Technique", ElationDamage: "Comicompétence", MemospriteSkill: "Compétence de mnémesprit", MemospriteTalent: "Talent de mnémesprit", Finality: "Compétence de la Finalité", Innate: "Trace innée" };
const EMPL = ["Tête", "Mains", "Corps", "Pieds", "Sphère", "Corde"];
export const STATS = { hp: "PV", atk: "ATQ", def: "DÉF", spd: "VIT", cr: "Taux CRIT", cd: "DGT CRIT", dmg: "Bonus DGT", brk: "Rupture", ehr: "Chances d'app.", res: "RÉS effets", err: "Régén. énergie", heal: "Soins", elation: "Allégresse" };
const TABS = [["Détails", "details"], ["Cône", "cone"], ["Reliques", "reliques"], ["Traces", "traces"], ["Eidolons", "eidolons"]];
const ico = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const LOUPE = ico("M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20"), FILTRE = ico("M4 6h16M7 12h10M10 18h4"), CRAYON = ico("M4 20h4L19 9l-4-4L4 16z"), DROITE = ico("M9 5l7 7-7 7"), GAUCHE = ico("M15 5l-7 7 7 7");

const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const etoiles = (n) => "★".repeat(n || 0);
const val = (k, v, ecart = false) => {
  if (k === "err" && !ecart) v += 100; // comme le jeu : 100 % de base
  return STAT_EN_PCT(k) ? pct(nb(Math.round(v * 10) / 10, Number.isInteger(Math.round(v * 10) / 10) ? 0 : 1)) : nb(Math.round(v));
};
const statNom = (k) => t(NOM_STAT[k] || k).replace(/\s?%$/, "");
const de = (nom) => t(`${/^[AEIOUYÉÈH]/i.test(nom) ? "d'" : "de "}${nom}`);

/* ---------------------------------- données ---------------------------------- */

async function charge() {
  const [jeu, arbres, formes, ex, imgs, sets, cones, tous] = await Promise.all([chargerDonneesJeu(), chargerArbres(), chargerFormes(), chargerEx(), chargerImgsEidolons(), charger("data/reference/sets.json"), charger("data/reference/cones.json"), chargerPersosJeu(), chargerBanc(), dictionnaire("textes")]);
  J = { persos: jeu.persos, arbres, formes, ex, imgs, sets: Object.values(sets.sets), cones: cones.cones, tous };
}
const persos = () => [...persosBeta(), ...ctx.compte.listePersos()]; // beta : prêtés, jamais dans le compte
const perso = () => ctx.compte.personnages[V.cur];
const g = (s, p = perso()) => { const id = Number(p.gameId) || 0; return genre(s, id >= 8000 ? id % 2 === 0 : undefined); };
const idDe = (p) => { const i = String(idPerso(p) || p.gameId || ""); return J.persos[i] ? i : Object.keys(J.persos).find((k) => norm(J.persos[k].nom) === norm(p.nom)) || i; };
const fiche = (p) => kitDe(J.persos[idDe(p)], p) || { competences: [], eidolons: [] };
/** Précision affichée quand le compte a remis un personnage Novaflare dans sa version d'origine. */
const versionDe = (p) => (p.renforce === false && fiche(p).origine ? `, ${t("version d'avant Novaflare")}` : "");
const setDe = (nom) => { const i = idSet(nom); return J.sets.find((x) => String(x.id) === String(i)) || J.sets.find((x) => norm(x.nom) === norm(nom)); };
const coneDe = (c) => { const i = c && (c.idJeu || idCone(c.nom)); return (i && J.cones[i]) || null; };
/** Cônes du compte, avec leur fiche du jeu. */
const mesCones = () => ctx.compte.inventaireCones(trouverCone).filter((c) => c.n !== 0).map((c) => { const k = coneParId(c.id); const i = k && (k.idJeu || idCone(k.nom) || idCone(k.fr)); return k && { ...c, id: c.id, gid: i, cat: k, jeu: J.cones[i] || {}, nom: (J.cones[i] || {}).nom || k.fr || k.nom, r: k.r, voie: k.voie, n: c.n || 1 }; }).filter(Boolean);
const statsDe = (p) => { const q = panneauCourant(p); return aDesStats(p) ? ajusterMineures(q, q.stats || {}, p.traces || null) : p.stats || {}; };
const reliques = (p) => (p.reliques && p.reliques.length ? p.reliques : p.piecesRelevees || []).slice().sort((a, b) => a.slot - b.slot);

/** Enregistre un changement, redessine, et propose de l'annuler. `f` modifie une copie du personnage. */
function change(f, texte, { feu = null, dire = true } = {}) {
  const avant = ctx.compte.personnages[V.cur], p = structuredClone(avant);
  // Le panneau actuel correspond à la progression actuelle : on la fige avant toute modification.
  if (!p.panneau && aDesStats(p)) p.panneau = progression(p);
  f(p);
  ctx.compte.enregistrerPerso(p);
  rendre(true);
  if (feu) feu();
  if (dire) dit(texte, () => { ctx.compte.enregistrerPerso(avant); if (A.page === "personnages") { V.eAv = p.eidolon || 0; rendre(true); feu && feu(); } });
}

/* ---------------------------------- liste ---------------------------------- */

const TRI = {
  nom: ["Nom", (a, b) => t(a.nom).localeCompare(t(b.nom))],
  rar: ["Rareté", (a, b) => (b.rarete || b.r || 0) - (a.rarete || a.r || 0)],
  jeu: ["Jeu", ordreJeu], // le tri « Niveau » du jeu
  note: ["Note", (a, b) => { const x = noteVisible(a), y = noteVisible(b); return x && y ? ordreCartes(y, x) : !!y - !!x; }], // lettre, puis pourcentage ; sans note à la fin
  eid: ["Eidolons", (a, b) => (b.eidolon || 0) - (a.eidolon || 0)],
  sup: ["Superposition", (a, b) => b.s - a.s],
};
const trie = (l, k) => l.sort((a, b) => TRI[k][1](a, b) || TRI.nom[1](a, b));
/** La bêta toujours en tête, quel que soit le tri. */
const triePersos = (l, k) => l.sort((a, b) => !!b.beta - !!a.beta || TRI[k][1](a, b) || ordreJeu(a, b));
const trouve = (x, q) => !q || norm(t(x.nom)).includes(norm(q)) || norm(x.nom).includes(norm(q));
const garde = (x) => (!V.voie || x.voie === V.voie) && (trouve(x, V.q) || (!V.cones && repondA(x, V.q)));
const vus = () => triePersos(persos().filter((p) => (!V.el || p.element === V.el) && garde(p)), V.tri);
const vignette = (p) => img(urlPerso(p, "icon") || "", "", `im r${p.rarete === 4 ? 4 : 5}`, true);

/** Lettre de la note du build, en bas à droite du portrait. Rien sans note, ni si le build a changé depuis, ni avant l'ouverture de sa carte. */
const lettre = (p) => { const x = noteVisible(p); return x ? `<span class="nt">${insigne(x.rang, `${t("Note du build")} ${x.rang}`)}</span>` : ""; };
const grille = () => {
  const l = vus();
  return `<div class="gri">${l.map((p) => `<button data-pp="${esc(p.id)}" ${p.beta ? 'class="be"' : ""} ${A.pc && p.id === V.cur ? 'aria-current="true"' : ""}>${vignette(p)}${badgeBeta(p)}${p.element ? `<img class="el" loading="lazy" data-a src="${urlElement(p.element)}" alt="${te(ELEMENTS[p.element]?.nom)}">` : ""}${p.nonLu ? "" : `<u>E${p.eidolon || 0}</u>`}${lettre(p)}<span class="no">${te(p.nom)}</span></button>`).join("")}${!l.length && persos().length ? `<p class="vid0">${t("Aucun personnage ne correspond.")}</p>` : ""}${V.el || V.q || V.voie ? "" : `<button class="aj" data-aj><span class="im">+</span><span class="no">${t("Ajouter")}</span></button>`}</div>`;
};
const grilleCones = () => {
  const l = trie(mesCones().filter(garde), V.triC);
  return `<div class="gri">${l.map((c) => `<button class="co" data-ci="${esc(c.id)}">${img(urlCone(c.gid), "", `im r${c.r}`)}<u>S${c.s}</u><span class="no">${te(c.nom)}</span></button>`).join("")}${l.length || !V.q && !V.voie ? "" : `<p class="vid0">${t("Aucun cône ne correspond.")}</p>`}${V.q || V.voie ? "" : `<button class="aj co" data-ac><span class="im">+</span><span class="no">${t("Ajouter")}</span></button>`}</div>`;
};
const champ = () => { const x = V.cones ? t("Nom du cône") : t("Nom du personnage"); return V.ch ? `<input class="plq" id="plq" type="search" value="${esc(V.q)}" placeholder="${x}" aria-label="${x}">` : ""; };
const voieB = (v, attr, on) => `<button data-${attr}="${esc(v)}" aria-pressed="${on}"><i style="--i:url(${new URL(urlVoie(v) || "", document.baseURI)})"></i>${te(v)}</button>`;
const filtreActif = () => (V.voie ? `<button class="past" data-ef aria-label="${t("Retirer le filtre")} ${te(V.voie)}"><i style="--i:url(${new URL(urlVoie(V.voie) || "", document.baseURI)})"></i>${te(V.voie)}<b>✕</b></button>` : "");
const vide = () => `<div class="vde"><h2>${t("Tes personnages")}</h2><p>${t("Importe ton compte de jeu, ou ajoute-les un par un.")}</p><button class="go" data-ip>${t("Importer mes personnages")}</button></div>`;
const liste = () => `<div class="plt"><div class="ong"><button data-vc="0" aria-pressed="${!V.cones}">${t("Personnages")}</button><button data-vc="1" aria-pressed="${V.cones}">${t("Cônes")}</button></div><button data-ch aria-pressed="${V.ch}" aria-label="${t("Chercher")}">${LOUPE}</button><button data-fi class="${V.voie ? "act" : ""}" aria-label="${t("Filtrer et trier")}">${FILTRE}</button></div>${V.cones || ctx.compte.listePersos().length ? "" : vide()}${champ()}${V.cones ? "" : `<div class="els" role="group" aria-label="${t("Élément")}">${Object.keys(ELEMENTS).map((k) => `<button data-fe="${k}" aria-pressed="${V.el === k}" aria-label="${te(ELEMENTS[k].nom)}"><img loading="lazy" data-a src="${urlElement(k)}" alt=""></button>`).join("")}</div>`}${filtreActif()}${!V.cones && ctx.compte.listePersos().length ? `<button class="sec nto" data-nto>${t("Noter tous mes builds")}</button>` : ""}<div id="plg">${V.cones ? grilleCones() : grille()}</div>${V.cones ? `<p class="legn">${t("La recherche essaie tous ces cônes.")}</p>` : ""}`;
const filtres = (doux) => ouvre(`<h3>${t("Filtrer et trier")}</h3><p>${t("Voie")}</p><div class="voi">${VOIES.map((v) => voieB(v, "fv", V.voie === v)).join("")}</div><p>${t("Trier par")}</p><div class="rap" style="margin-top:0;grid-template-columns:repeat(${V.cones ? 3 : 5},auto)">${(V.cones ? ["rar", "sup", "nom"] : ["jeu", "note", "nom", "rar", "eid"]).map((k) => `<button data-tr="${k}" aria-pressed="${(V.cones ? V.triC : V.tri) === k}">${t(TRI[k][0])}</button>`).join("")}</div>`, { garde: doux });

/** Ajouter : personnages du jeu absents du compte, ou cônes pas encore cochés. */
function ajouter(quoi, doux) {
  V.aj = quoi;
  const f = (x) => trouve(x, V.qa) || (quoi === "p" && repondA(x, V.qa));
  const liste = () => {
    if (quoi === "p") return triePersos(J.tous.filter((x) => !possede(ctx.compte.personnages, x) && f(x)), "jeu").map((x) => `<button data-ap="${x.gameId}">${vignette(x)}<span class="no">${te(x.nom)}</span></button>`).join("");
    const a = new Set(mesCones().map((c) => c.id));
    return trie(CONES.filter((c) => !a.has(c.id)).map((c) => { const i = c.idJeu || idCone(c.nom) || idCone(c.fr); return { ...c, gid: i, nom: (J.cones[i] || {}).nom || c.fr || c.nom }; }).filter(f), "rar").map((c) => `<button class="co" data-ax="${esc(c.id)}">${img(urlCone(c.gid), "", `im r${c.r}`)}<span class="no">${te(c.nom)}</span></button>`).join("");
  };
  const vues = () => liste() || `<p class="vid0">${t("Rien ne correspond.")}</p>`;
  if (doux && el("ajg")) { el("ajg").innerHTML = vues(); return; }
  V.qa = "";
  ouvre(`<h3>${quoi === "p" ? t("Ajouter un personnage") : t("Ajouter un cône")}</h3><p>${quoi === "p" ? t("Même si tu ne l'as pas : utile pour l'essayer en simulation.") : t("Touche un cône que tu possèdes.")}</p><input class="plq" id="ajq" type="search" placeholder="${t("Chercher")}" aria-label="${t("Chercher")}"><div class="gri" id="ajg">${vues()}</div>${quoi === "p" ? `<button class="lien" data-am>${t("Créer une fiche à la main")}</button>` : ""}`, { large: true });
}

/* ---------------------------------- fiche ---------------------------------- */

const sous = (p) => `<small>${p.element ? img(urlElement(p.element)) : ""}${p.voie ? img(urlVoie(p.voie) || "") : ""}${[ELEMENTS[p.element]?.nom, p.voie].filter(Boolean).map(te).join(", ")}</small>`;
const art = (p) => { const i = idDe(p), c = cadrage(i), u = urlJeu(`image/character_portrait/${i}.png`) || ""; return `<img class="art" src="${u}" srcset="${u} 860w, ${urlJeu(`image/character_portrait_hd/${i}.png`)} 1440w" sizes="${A.pc ? "max(720px, 92vh)" : "530px"}" alt="" style="--fx:${c[0]};--fy:${c[1]};--fp:${c[2] ?? c[0]}">`; };
/** Fond PC (assets/img/affiches) : affiche officielle entière, devant sa copie floutée. Sans affiche : l'illustration du jeu. */
const sansFond = new Set();
const fond = (p) => { const i = idDe(p), u = `assets/img/affiches/${i}.webp`; return sansFond.has(i) ? art(p) : `<img class="flou" src="${u}" alt=""><img class="art fond" data-i="${i}" src="${u}" alt="">`; };
const rail = () => `<div class="fpg n" role="group">${TABS.map((x, i) => `<button data-tb="${i}" aria-current="${V.tab === i}"><span class="mi" style="--i:url(${new URL(`assets/img/icones/tab-${x[1]}.webp`, document.baseURI)})"></span>${t(x[0])}</button>`).join("")}</div>`;
const nomBuild = (p, b) => (!b || b.id === "reliques" ? "" : b.id === "guide" ? "Guide" : b.nom);
const exDe = (p) => J.ex[idDe(p)] || (p.exJeu && p.exJeu.nom ? p.exJeu : null); // Ex plus récent que le site : nom et texte de l'import

const oDetails = (p) => {
  const s = statsDe(p), c = coneDe(p.cone), e = p.eidolon || 0, note = notable(p) && !carteEnAttente(p) ? noteDe(p) : null, sets = p.sets || [], choisi = p.buildChoisi && p.buildChoisi !== "reliques" ? listeBuilds(p).find((b) => b.id === p.buildChoisi) : null;
  const K = ["hp", "atk", "def", "spd", "cr", "cd", "dmg", "brk", "ehr", "res", "err", s.elation > 0 || p.voie === "Allégresse" ? "elation" : "heal"];
  return `<div class="vue0" data-gl><button class="niv" data-nv aria-label="${t("Changer le niveau")}">${t("Niv.")} <b>${p.niveau || 80}</b>${CRAYON}</button><span class="eto">${etoiles(p.rarete)}</span></div>
<div class="bui"><button data-tb="1">${p.cone ? `${img(urlCone(p.cone.idJeu || p.cone.nom))}<span><small>${t("Cône")}, S${p.cone.s || 1}</small><em>${te(c ? c.nom : p.cone.nom)}</em></span>` : `<span><small>${t("Cône")}</small>${t("Aucun")}</span>`}</button><button data-tb="4" class="ei"><small>${t("Eidolons")}</small><span class="pip">${[1, 2, 3, 4, 5, 6].map((k) => `<i class="${k <= e ? "on" : ""}"></i>`).join("")}</span><b>${p.nonLu && p.eidolon == null ? "?" : e}/6${p.exEidolon === true ? " + Ex" : ""}</b></button><button data-tb="2" class="re">${sets.length ? sets.slice(0, 3).map((x) => `<span class="un">${img(urlSet(x.nom))}<span><em>${te((setDe(x.nom) || x).nom)}</em><small>${t(`${x.n} pièces`)}</small></span></span>`).join("") : t("Aucune relique")}</button></div>
${aDesStats(p) || Number.isFinite(s.atk) ? `<div class="sts">${K.map((k) => `<div><span>${t(STATS[k])}</span><b>${val(k, s[k] || 0)}</b></div>`).join("")}</div>` : `<div class="sts sans"><p>${p.nonLu ? t((ctx.compte.data.joueur || {}).hoyolab ? "Pas encore lu en jeu : HoYoLAB ne donne que la Voie active. Passe sur cette Voie en jeu, puis rouvre le site en étant connecté : elle sera relevée toute seule. En attendant, « Guide si meilleur » dans les réglages de la recherche l'équipe selon le guide du jeu." : "Pas encore lu en jeu : seule la Voie active est donnée. Lie ton compte HoYoLAB dans Compte : la Voie active sera alors relevée à chaque visite. En attendant, « Guide si meilleur » dans les réglages de la recherche l'équipe selon le guide du jeu.") : t("Pas encore de statistiques. Importe-le, ou remplis-les dans Réglages.")}</p></div>`}
<div class="opt ${notable(p) ? "tr3" : ""}">${notable(p) ? `<button data-no>${t("Note du build")}${note ? `<small class="lno">${insigne(note.rang, note.rang)}${note.vieux ? ` ${t("à refaire")}` : ""}</small>` : ""}</button>` : ""}<button data-gu>${t("Builds")}${choisi ? `<small>${t("Simulé :")} ${te(nomBuild(p, choisi))}</small>` : ""}</button><button data-rs>${t("Réglages")}</button></div>${limiteBeta(p, "perso")}`;
};
/** Effet du cône porté, à sa superposition ou à celle regardée (V.sup, simple aperçu : rien n'est enregistré). */
const effetCone = (q, c) => { const a = q.s || 1, k = V.sup || a; return `<small class="k">${t(`Effet, superposition ${k}`)}${k === a ? "" : `<b>${t(`Aperçu : ton cône est S${a}`)}</b>`}</small><h3>${te(c.passif)}</h3>${parCone(c.textes || [], k, k !== a)}`; };
const oCone = (p) => {
  const q = p.cone, c = coneDe(q), autres = mesCones().filter((x) => x.voie === p.voie && !(q && x.gid === (q.idJeu || idCone(q.nom)))).sort((a, b) => b.r - a.r || b.s - a.s), b = c && c.base80;
  return `${q ? `<div class="con">${img(urlCone(q.idJeu || q.nom, "portrait"))}<div><h3>${te(c ? c.nom : q.nom)}</h3><p>${etoiles(c ? Number(c.rarete) : 0)}<br>${t(`Niveau ${q.niveau || 80}`)}</p>${b ? `<p>${t("PV")} ${nb(Math.round(b.hp))}, ${t("ATQ")} ${nb(Math.round(b.atk))}, ${t("DÉF")} ${nb(Math.round(b.def))}</p>` : ""}</div><div class="sup5" role="group" aria-label="${t(`Superposition ${q.s || 1} sur 5`)}">${[1, 2, 3, 4, 5].map((k) => `<button data-sp="${k}" class="${k <= (q.s || 1) ? "on" : ""}" aria-pressed="${k === (V.sup || q.s || 1)}" ${c && (c.textes || [])[k - 1] ? "" : "disabled"}>S${k}</button>`).join("")}</div></div>${c ? `<div class="det" aria-live="polite">${effetCone(q, c)}</div>` : ""}` : `<div class="det"><p>${t("Aucun cône porté lors de l'import.")}</p></div>`}${autres.length ? `<div class="aut"><p>${t("Tes autres cônes, essayés par la recherche")}</p><div>${autres.map((x) => `<button class="r${x.r}" data-ci="${esc(x.id)}" aria-label="${te(x.nom)}, S${x.s}"><span>${img(urlCone(x.gid))}</span><u>S${x.s}</u><em>${te(x.nom)}</em></button>`).join("")}</div></div>` : ""}`;
};
const ICO_STAT = { hp: "MaxHP", atk: "Attack", def: "Defence", spd: "Speed", cr: "CriticalChance", cd: "CriticalDamage", ehr: "StatusProbability", res: "StatusResistance", brk: "BreakUp", elation: "Joy", dmg_phys: "PhysicalAddedRatio", dmg_physical: "PhysicalAddedRatio", dmg_fire: "FireAddedRatio", dmg_ice: "IceAddedRatio", dmg_light: "ThunderAddedRatio", dmg_lightning: "ThunderAddedRatio", dmg_wind: "WindAddedRatio", dmg_quantum: "QuantumAddedRatio", dmg_imag: "ImaginaryAddedRatio", dmg_imaginary: "ImaginaryAddedRatio" };
const icoStat = (k) => { const n = ICO_STAT[String(k).replace("_pct", "")]; return `<i class="ics" aria-hidden="true">${n ? img(urlJeu(`icon/property/Icon${n}.png`)) : ""}</i>`; };
const imgRelique = (x) => img(x.idSet || idSet(x.set) ? urlJeu(`icon/relic/${idSet(x.set)}_${x.slot > 4 ? x.slot - 5 : x.slot - 1}.png`) || urlSet(x.set) : "");
/** Détail d'une pièce, comme dans le jeu : stat principale en haut, puis les autres. `n` compte la valeur de départ : n − 1 améliorations (ATQ 4,3 % = un seul tirage, au plus 4,32 %). */
function uneRelique(p, r) {
  const gd = guideDe(p) || {}, bonnes = new Set(gd.subs || (gd.jeu || {}).subs || []), subs = r.subs || [], utile = (x) => bonnes.has(x.k);
  return `<div class="rtt">${imgRelique(r)}<div><small class="k">${t(EMPL[r.slot - 1])} +${r.niveau ?? 0}</small><h3>${te((setDe(r.set) || { nom: r.set }).nom)}</h3></div></div>
<p class="rpr">${icoStat(r.main.k)}<span>${statNom(r.main.k)}</span><b>${val(r.main.k, r.main.v, true)}</b></p>
${subs.length ? `<ul class="rsb">${subs.map((x) => `<li${utile(x) ? ' class="ut"' : ""}>${icoStat(x.k)}<span>${statNom(x.k)}${utile(x) ? ` <small>${t("utile")}</small>` : ""}</span>${x.n > 1 ? `<em role="img" aria-label="${t(`${x.n - 1} améliorations`)}">+${x.n - 1}</em>` : ""}<b>${val(x.k, x.v, true)}</b></li>`).join("")}</ul><p class="q">${t("Le nombre encadré : combien de fois la stat a été améliorée.")}${subs.some(utile) ? ` ${t("En clair : les stats utiles à ce personnage, d'après son guide.")}` : ""}</p>` : `<p class="q">${t("Statistiques secondaires pas encore lues : réimporte avec HoYoLAB.")}</p>`}`;
}
const oReliques = (p) => {
  const R = reliques(p), sets = (p.sets || []).map((x) => ({ ...x, jeu: setDe(x.nom) || { nom: x.nom, textes: [] } }));
  if (!R.length && !sets.length) return `<div class="det"><p>${t("Aucune relique importée. Lie HoYoLAB, ou mets ce personnage dans ta vitrine en jeu.")}</p></div>`;
  const i = Math.min(V.rel, R.length + sets.length - 1), r = R[i], s = sets[i - R.length], textes = s && (s.jeu.textes || []);
  return `${R.length ? `<div class="res">${R.map((x, k) => `<button data-rl="${k}" aria-pressed="${k === i}"><span class="im">${imgRelique(x)}</span><span>${t(EMPL[x.slot - 1])} +${x.niveau ?? 0}</span><b>${val(x.main.k, x.main.v, true)}</b>${statNom(x.main.k)}</button>`).join("")}</div>` : ""}
<div class="ens">${sets.map((x, k) => `<button data-rl="${R.length + k}" aria-pressed="${R.length + k === i}">${img(urlSet(x.nom))}${te(x.jeu.nom)}<b>${x.n}</b></button>`).join("")}</div>
<div class="det">${r ? `${uneRelique(p, r)}` : `<small class="k">${t("Effet de l'ensemble")}</small><h3>${te(s.jeu.nom)}</h3>${textes.map((x, k) => `<p${s.n < 2 + 2 * k ? ' class="ina"' : ""}><b>${t(`${2 + 2 * k} pièces`)}${s.n < 2 + 2 * k ? ` ${t("(pas actif)")}` : ""}</b><br>${te(x)}</p>`).join("")}`}</div>`;
};

/** Forme officielle de l'arbre : celle d'Aha lui est propre, les autres suivent leur Voie. */
const formeDe = (p) => J.formes[idDe(p)] || J.formes[p.voie] || { points: {}, lignes: "" };
/** Points de l'arbre avec leur état. */
function points(p) {
  const id = idDe(p), pts = J.arbres[id] || [], xy = formeDe(p).points, tj = tracesDe(id, p), comps = fiche(p).competences || [], niv = competencesNiveaux(id), regle = regleTraces(p, id);
  return pts.map((q) => {
    const [x, y] = (xy[q.a] || [345, 345]).map((v) => v / 6.9), o = { ...q, x, y };
    if (q.g === "s") {
      const l = comps.filter((c) => (q.sk || []).some((s) => s === String(c.id) || s === `1${c.id}`)); // arbre Novaflare : compétence d'origine 100402 = 1100402
      o.type = l[0] && l[0].type; o.mx = q.max || 1; o.lv = Math.min(o.mx, (p.niveauxComp || {})[o.type] ?? o.mx);
      const b = niv.find((z) => z.type === o.type);
      o.bonus = b && b.e && (p.eidolon || 0) >= b.e ? b.n || 0 : 0; o.rang = b && b.e;
      o.nom = l[0] ? g(l[0].nom, p) : ""; o.textes = l.slice(0, 4).map((c) => [g(c.nom, p), g(c.texte, p)]);
      o.on = o.type !== "Maze" || p.technique !== false;
    } else if (q.g === "M") { const m = (tj.majeures || {})[q.k] || {}; o.cle = q.k; o.nom = g(m.nom || "", p); o.textes = [["", g(m.texte || "", p)]]; o.on = regle.actif(q.k); }
    else { const n = (tj.noeuds || []).find((z) => z.cle === q.k); o.cle = `m${q.k}`; o.nom = n ? Object.entries(n.stats).map(([a, b]) => t(libelleMineure(a, b))).join(", ") : ""; o.on = regle.actif(o.cle); if (q.io && p.renforce === false) o.i = q.io; }
    return o;
  });
}
const oTraces = (p) => {
  const P = points(p), par0 = Object.fromEntries(P.map((x) => [x.a, x])), q = par0[V.nd] || P[0];
  if (!q) return `<div class="det"><p>${t("Traces de ce personnage pas encore disponibles.")}</p></div>`;
  const tech = q.type === "Maze";
  return `<div class="arb"><svg viewBox="0 0 690 690" aria-hidden="true"><path d="${formeDe(p).lignes}"/></svg>${img(urlVoie(p.voie) || "", "", "emb")}${P.map((x) => `<button class="${x.g} ${x.on ? "on" : ""}" data-nd="${x.a}" aria-pressed="${x.a === q.a}" aria-label="${x.g === "s" ? `${t(COMP[x.type] || "Compétence")}, ${t(`niveau ${x.lv}`)}` : te(x.nom)}" style="left:${x.x}%;top:${x.y}%"><span class="nd">${img(urlJeu(x.i) || "")}</span>${x.g === "s" && x.mx > 1 ? `<b>${x.lv + x.bonus}</b>` : ""}</button>`).join("")}</div>
<div class="det"><div class="hd"><div><small class="k">${q.g === "s" ? t(COMP[q.type] || "Compétence") : q.g === "M" ? t("Capacité bonus") : t("Bonus de stat")}${versionDe(p)}</small><h3>${te(q.nom)}</h3></div>${q.g !== "s" || tech ? `<button class="sw" role="switch" aria-checked="${!!q.on}" data-ts>${tech ? t("Lancée avant le combat") : t("Débloquée")}<i></i></button>` : q.mx > 1 ? `<div class="pas2"><button data-lv="-1" ${q.lv < 2 ? "disabled" : ""} aria-label="${t("Baisser le niveau")}">−</button><b>${q.lv}/${q.mx}</b><button data-lv="1" ${q.lv >= q.mx ? "disabled" : ""} aria-label="${t("Monter le niveau")}">+</button></div>` : ""}</div>${q.bonus ? `<p class="q" style="margin:0 0 6px">${t(`+${q.bonus} niveau${q.bonus > 1 ? "x" : ""} grâce à l'eidolon ${q.rang}.`)}</p>` : ""}${q.textes ? q.textes.map((x, k) => (k && x[0] ? `<p><b>${te(x[0])}</b></p>` : "") + par(x[1])).join("") : `<p class="q">${t("Augmente cette statistique en permanence.")}</p>`}</div>`;
};
const oEidolons = (p) => {
  const id = idDe(p), E = (fiche(p).eidolons || []), ex = exDe(p), r = p.eidolon || 0, x = V.eid === 7 && !ex ? 1 : V.eid, o = x === 7 ? ex : E[x - 1] || { nom: "", texte: "" }, act = x === 7 ? p.exEidolon === true : x <= r, couv = x === 7 ? { 1308: "exact", 1204: "approché", 1213: "approché" }[id] || "non modélisé" : couvertureDe(p)[x];
  const im = (k) => img(J.imgs.has(id) ? `assets/img/eidolons/${id}_${k}.webp` : urlJeu(`icon/skill/${id}_rank${k}.png`) || "");
  return `<div class="eis ${ex ? "q" : ""}">${[1, 2, 3, 6, 5, 4].map((k) => `<button data-ei="${k}" class="${k <= r ? "on" : ""}" aria-pressed="${x === k}" aria-label="Eidolon ${k}, ${te(g((E[k - 1] || {}).nom, p))}"><span class="im">${im(k)}</span><b>${k}</b></button>`).join("")}${ex ? `<button data-ei="7" class="ex ${p.exEidolon === true ? "on" : ""}" aria-pressed="${x === 7}" aria-label="Eidolon Ex"><span class="ax">${J.imgs.has(`${id}_ex`) ? img(`assets/img/eidolons/${id}_7.webp`) : "✦"}</span><b>Ex</b></button>` : ""}</div>
<div class="rg"><p><span>${t("Combien en as-tu ?")}</span></p><div class="ong">${[0, 1, 2, 3, 4, 5, 6].map((k) => `<button data-rk="${k}" aria-pressed="${r === k && (!p.nonLu || p.eidolon != null)}" aria-label="${t(`${k} eidolons`)}">${k}</button>`).join("")}</div></div>
<div class="det"><div class="hd"><div><small class="k">${x === 7 ? "Eidolon Ex" : `Eidolon ${x}`}, ${act ? t("actif") : t("pas débloqué")}${x === 7 ? "" : versionDe(p)}</small><h3>${te(g(o.nom, p))}</h3></div>${x === 7 ? `<button class="sw" role="switch" aria-checked="${act}" data-ex2>${t("Je l'ai")}<i></i></button>` : ""}</div>${x === 7 && J.imgs.has(`${id}_ex`) ? img(`assets/img/eidolons/${id}_ex.webp`, "", "exg") : ""}${par(g(o.texte, p))}<p class="q">${couv === "exact" ? t("Effet exact dans les simulations.") : couv === "approché" ? t("Effet approché dans les simulations.") : t("Effet pas encore simulé.")}</p></div>`;
};
const corps = () => [oDetails, oCone, oReliques, oTraces, oEidolons][V.tab](perso());

/* ---------------------------------- écran ---------------------------------- */

const page = () => `<div class="pl">${liste()}</div>`;
const pageFiche = (p) => `<div class="fp t${V.tab}">${art(p)}<div class="fpt" data-gl><button class="ret" data-qp aria-label="${t("Retour")}">‹</button><h2>${te(p.nom)}${sous(p)}</h2><button class="sui" data-sv="-1" aria-label="${t("Personnage précédent")}">${GAUCHE}</button><button class="sui" data-sv="1" aria-label="${t("Personnage suivant")}">${DROITE}</button></div><div class="fpc c${V.tab}">${corps()}</div></div>`;
const pagePC = (p) => (V.cones || !p ? `<div class="pcp"><div class="pl cones">${liste()}</div></div>` : `<div class="pcp"><div class="dec">${fond(p)}</div><div class="pl">${liste()}</div><div class="cen"><h2>${te(p.nom)}${sous(p)}</h2><div class="bas"><button class="niv" data-nv aria-label="${t("Changer le niveau")}">${t("Niv.")} <b>${p.niveau || 80}</b>${CRAYON}</button><span class="eto">${etoiles(p.rarete)}</span></div></div><div class="dro">${rail()}<div class="fpc c${V.tab}">${corps()}</div></div></div>`);

function rendre(doux = false) {
  if (A.page !== "personnages") return;
  const p = perso();
  if (!p) { V.cur = null; V.e = "liste"; }
  if (A.pc && !V.cones && !p) V.cur = (vus().find((x) => !x.beta) || vus()[0] || persos()[0] || {}).id || null;
  if (V.supDe !== V.cur) { V.sup = 0; V.supDe = V.cur; } // autre personnage : fin de l'aperçu du cône
  const q = perso(), fic = !A.pc && V.e === "fiche" && q, Q = el("ec"), y = Q.querySelector(".pl")?.scrollTop;
  peindre({ html: fic ? pageFiche(q) : A.pc ? pagePC(q) : page(), fic: !!fic || A.pc, rail: fic ? rail() : "", doux });
  secoursFond(Q.querySelector(".dec .fond"));
  if (doux && y != null && Q.querySelector(".pl")) Q.querySelector(".pl").scrollTop = y;
  Q.querySelectorAll(".ong").length && import("./coque.js").then((m) => m.pilules(Q));
  pileF();
  entree();
}
/** Pas d'affiche pour ce personnage : l'illustration du jeu la remplace. À poser à chaque dessin de la page, même si elle est redessinée avant la réponse du réseau (compte ou notes qui arrivent). */
export const secoursFond = (a) => { if (a) a.onerror = () => { sansFond.add(a.dataset.i); a.parentNode.innerHTML = art(perso()); }; };
/** Animations d'entrée, selon ce qui a changé depuis le dernier affichage. */
function entree() {
  fondu();
  const Q = el("ec"), o = V.vu ? V.vu.split("|") : [], ici = [V.e, V.cur, V.tab, V.cones, A.pc].join("|");
  if (ici === V.vu) return;
  V.vu = ici;
  if (!A.pc && V.e === "liste") { if (o[0] !== "fiche" || o[3] !== String(V.cones)) suite(".gri button", SAUTE, 14, { duration: 360 }); return; }
  if (A.pc && (!o[0] || o[3] !== String(V.cones))) suite(".gri button", SAUTE, 10, { duration: 340 });
  const a = Q.querySelector(".art"), d = V.sens || 1, per = o[1] !== String(V.cur) || o[0] !== V.e;
  V.sens = 0;
  if (!a) return;
  if (per) { bouge(a, [{ opacity: 0, translate: `${d * 70}px 0` }, { opacity: V.tab && !A.pc ? 0.13 : 1, translate: "0 0" }], { duration: 460 }); bouge(Q.querySelector("h2"), [{ opacity: 0, translate: `${d * 24}px 0` }, { opacity: 1, translate: "0 0" }]); }
  else if (!A.pc && (Number(o[2]) === 0) !== (V.tab === 0)) bouge(a, [{ opacity: V.tab ? 1 : 0.13, scale: V.tab ? 1 : 1.12 }, { opacity: V.tab ? 0.13 : 1, scale: V.tab ? 1.12 : 1 }], { duration: 420 });
  if (V.tab === 0) { suite(".bui>button", SAUTE, 60, { duration: 400, d: per ? 120 : 0 }); bouge(Q.querySelector(".sts"), MONTE, { delay: per ? 240 : 120 }); bouge(Q.querySelector(".fpc .opt"), MONTE, { delay: per ? 300 : 180 }); }
  if (V.tab === 1) { bouge(Q.querySelector(".con img"), [{ opacity: 0, rotate: "-9deg", scale: 0.8 }, { opacity: 1, rotate: "0deg", scale: 1 }], { duration: 560, easing: REB }); suite(".con>div,.det,.aut", MONTE, 60, { d: 80 }); }
  if (V.tab === 2) { suite(".res button", SAUTE, 45, { duration: 380 }); suite(".ens button,.det", MONTE, 50, { d: 200 }); }
  if (V.tab === 3) { const n = V.tv ? 300 : 420; V.tv = true; Q.querySelectorAll(".arb button").forEach((b) => bouge(b, [{ opacity: 0, left: "50%", top: "50%", scale: 0.4 }, { opacity: 1, scale: 1 }], { duration: n, easing: RES })); bouge(Q.querySelector(".arb svg"), [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: n + 60 }); bouge(Q.querySelector(".det"), MONTE, { delay: 160 }); }
  if (V.tab === 4) { suite(".eis button", SAUTE, 50, { duration: 420 }); suite(".rg,.det", MONTE, 60, { d: 180 }); }
}
const detail = () => bouge(el("ec").querySelector(".det"), [{ opacity: 0.25 }, { opacity: 1 }], { duration: 220 });
function feuEidolons() {
  const n = perso().eidolon || 0, a = V.eAv;
  el("ec").querySelectorAll(".eis button").forEach((b) => {
    const k = b.dataset.ei - 1;
    if (k > 5) return;
    if (k < n && k >= a) bouge(b.querySelector(".im"), [{ scale: 0.7, filter: "grayscale(1) brightness(.5)" }, { scale: 1.18, filter: "brightness(1.9)", offset: 0.45 }, { scale: 1, filter: "none" }], { duration: 620, delay: (k - a) * 90, easing: "ease-out" });
    else if (k >= n && k < a) bouge(b.querySelector(".im"), [{ scale: 1, filter: "none" }, { scale: 0.86, offset: 0.5 }, { scale: 1, filter: "grayscale(1) brightness(.5)" }], { duration: 380 });
  });
}

/** Nettoyage des anciens imports : doublons fusionnés, personnages liés jamais lus. */
let verifie = false;
function nettoyer() {
  if (verifie) return;
  verifie = true;
  const { compte } = ctx, d = doublons(compte.personnages);
  if (d.retirer.length) {
    for (const id of d.retirer) delete compte.data.personnages[id];
    compte.enregistrerPersos(d.garder, `doublons fusionnés (${d.garder.map((p) => p.nom).join(", ")})`);
    toast(`Fiches en double fusionnées : ${d.garder.map((p) => p.nom).join(", ")}.`, "ok");
  }
  const c = corrigerAnciensAjouts(compte.personnages, J.tous);
  if (c.length) compte.enregistrerPersos(c, "persos liés non lus");
}

export async function rendrePersonnages(c, doux = false) {
  ctx = c;
  if (!doux) { V.vu = ""; V.e = "liste"; }
  if (!J) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try { await charge(); } catch (e) { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-rl2>${t("Réessayer")}</button></div>` }); }
  }
  nettoyer();
  if (V.arrivee) { V.cur = V.arrivee; V.arrivee = null; V.e = A.pc ? "liste" : "fiche"; V.tab = 0; V.cones = false; }
  rendre(doux);
}
/** Ouvre la fiche d'un personnage depuis un autre écran. */
export function ouvrirPerso(c, id) {
  if (!c.compte.personnages[id]) return;
  V.arrivee = id;
  c.rafraichir(true);
}
function voir(id) {
  V.cur = id; V.rel = 0; V.nd = 1; V.eid = Math.max(1, ctx.compte.personnages[id].eidolon || 1);
  if (!A.pc) { if (V.e === "liste") V.y = el("ec").scrollTop; V.e = "fiche"; }
  rendre(true);
}
function retour() {
  V.e = "liste";
  rendre();
  el("ec").scrollTop = V.y;
}
function voisin(d) {
  let l = vus().map((p) => p.id);
  if (!l.includes(V.cur)) l = triePersos(persos(), V.tri).map((p) => p.id);
  V.sens = d;
  voir(l[(l.indexOf(V.cur) + d + l.length) % l.length]);
}

/* ---------------------------------- feuilles ---------------------------------- */

function feuilleCone(id, garde0) {
  const c = mesCones().find((x) => x.id === id);
  if (!c) return ferme();
  const p = persos().filter((x) => x.cone && String(x.cone.idJeu || idCone(x.cone.nom)) === String(c.gid)), b = c.jeu.base80;
  ouvre(`<div class="dc">${img(urlCone(c.gid))}<div><h3>${te(c.nom)}</h3><p>${etoiles(c.r)} ${te(c.voie)}</p>${b ? `<p>${t("PV")} ${nb(Math.round(b.hp))}, ${t("ATQ")} ${nb(Math.round(b.atk))}, ${t("DÉF")} ${nb(Math.round(b.def))}</p>` : ""}</div></div>
<p>${t("Superposition")}</p><div class="ong">${[1, 2, 3, 4, 5].map((k) => `<button data-cs="${k}" data-c="${esc(id)}" aria-pressed="${k === c.s}">S${k}</button>`).join("")}</div>
<div class="hd exm"><p>${t("Exemplaires")}</p><div class="pas2"><button data-cn="-1" data-c="${esc(id)}" ${c.n <= Math.max(1, p.length) ? "disabled" : ""} aria-label="${t("Un de moins")}">−</button><b>${c.n}</b><button data-cn="1" data-c="${esc(id)}" ${c.n > 8 ? "disabled" : ""} aria-label="${t("Un de plus")}">+</button></div></div>
<p><b>${te(c.jeu.passif || "")}</b></p>${c.jeu.textes ? parCone(c.jeu.textes, c.s) : par(c.cat.texte)}${p.length ? `<p>${t("Porté par :")} ${p.map((x) => `<button class="por" data-pf="${esc(x.id)}">${te(x.nom)}</button>`).join(" ")}</p>` : `<button class="lien" data-cr="${esc(id)}">${t("Je n'ai pas ce cône")}</button>`}`, { garde: garde0 });
}
const sauverCones = (f) => { const l = ctx.compte.inventaireCones(trouverCone).map(({ id, s, n }) => ({ id, s, n: n || 1 })); ctx.compte.enregistrerCones(f(l)); };

function feuilleNiveau(garde0) {
  const p = perso(), v = p.niveau || 80, { min, max } = elevationsPossibles(v), e = Number.isFinite(p.elevation) ? p.elevation : elevationPour(v);
  ouvre(`<h3>${t("Niveau")} ${te(p.nom)}</h3><p class="nvl" id="nvl">${v}</p><input type="range" id="nvr" min="1" max="80" value="${v}" style="--p:${(v - 1) / 79}" aria-label="${t("Niveau")}"><div class="rap">${[20, 40, 50, 60, 70, 80].map((k) => `<button data-nq="${k}" aria-pressed="${k === v}">${k}</button>`).join("")}</div>${max > min ? `<button class="sw" role="switch" aria-checked="${e === max}" data-el>${t("Élévation faite")}<i></i></button>` : ""}<p>${t("Les statistiques sont recalculées pour les simulations. Un nouvel import remet ton vrai niveau.")}</p>`, { garde: garde0 });
}
function poserNiveau(n) {
  if (n === (perso().niveau || 80)) return;
  change((p) => { p.niveau = n; const { min, max } = elevationsPossibles(n); if (!Number.isFinite(p.elevation) || p.elevation < min || p.elevation > max) p.elevation = max; }, `Niveau ${n} enregistré`);
}

const mesBuilds = (p) => listeBuilds(p).filter((b) => b.id !== "reliques");
const signe = (s, sets, cone) => JSON.stringify([Object.entries(s || {}).filter(([, v]) => v).sort(), (sets || []).map((x) => [x.nom, x.n]), cone && [cone.nom, cone.s]]);
function feuilleBuilds(garde0) {
  const p = perso(), l = mesBuilds(p), miens = (p.builds || []).filter((b) => b && !b.supprime);
  V.build = Math.min(V.build, Math.max(0, l.length - 1));
  const b = l[V.build], s = statsDe(p), cib = b && b.guide ? Object.keys(b.guide.cibles || {}) : null, K = b ? Object.keys(STATS).filter((k) => (cib && cib.length ? cib.includes(k) : (b.stats[k] || 0) !== 0)) : [];
  const deja = miens.some((x) => signe(x.stats, x.sets, x.cone) === signe(p.stats, p.sets, p.cone));
  ouvre(`<h3>${t("Builds")} ${te(p.nom)}</h3>${l.length > 1 ? `<div class="rap" style="margin:0 0 6px;grid-template-columns:repeat(${Math.min(3, l.length)},1fr)">${l.map((x, i) => `<button data-bs="${i}" aria-pressed="${i === V.build}">${te(nomBuild(p, x))}</button>`).join("")}</div>` : ""}${!b ? `<p>${t("Aucun guide pour ce personnage. Enregistre ton build actuel pour le comparer plus tard.")}</p>` : `<table class="cmpt"><tr><th></th><th>${t("Toi")}</th><th>${te(nomBuild(p, b))}</th><th>${t("Écart")}</th></tr>${K.map((k) => { const x = s[k] || 0, y = b.stats[k] || 0, d = Math.round((x - y) * 10) / 10; return `<tr><td>${t(STATS[k])}</td><td>${val(k, x)}</td><td>${val(k, y)}</td><td class="${d >= 0 ? "bon" : "man"}">${d === 0 ? "=" : d > 0 ? (b.guide ? "✓" : `+${val(k, d, true)}`) : `−${val(k, -d, true)}`}</td></tr>`; }).join("")}</table>
<p><b>${t("Cône :")}</b> ${b.cone ? `${te((coneDe(b.cone) || b.cone).nom)} S${b.cone.s || 1}` : t("Aucun")}<br><b>${t("Reliques :")}</b> ${(b.sets || []).map((x) => `${te((setDe(x.nom) || x).nom)} (${x.n})`).join(", ") || t("Aucune")}${b.guide ? `<br>${b.guide.jeu ? `${t("Pièces recommandées par le jeu, avec tes sous-statistiques.")}${b.guide.source.url ? ` ${t("Objectifs chiffrés :")} <a href="${esc(b.guide.source.url)}" target="_blank" rel="noopener">Icy Veins</a>.` : ""}` : `<a href="${esc(b.guide.source.url)}" target="_blank" rel="noopener">${te(b.guide.source.nom)}</a>, ${t("statistiques hors combat.")}`}` : ""}</p>
<button class="sw" role="switch" aria-checked="${p.buildChoisi === b.id}" data-bu>${t("Utiliser ce build dans les simulations")}<i></i></button>`}<div class="bbt">${deja ? `<p>${t("Build actuel enregistré ✓")}</p>` : `<button class="lien" data-be>${t("Enregistrer mon build actuel")}</button>`}${b ? (b.guide ? `<button class="lien" data-bc>${t("Copier ce guide")}</button>` : `<button class="lien" data-bm>${t("Modifier")}</button><button class="lien" data-bx>${t("Supprimer")}</button>`) : ""}</div>`, { garde: garde0 });
}
/** `f` change les builds ; la source des stats suit : « build choisi » dès qu'un personnage en a un. */
function changeBuilds(f) {
  const p = structuredClone(perso());
  f(p);
  ctx.compte.enregistrerPerso(p);
  poserStats(persos().some((x) => x.buildChoisi && x.buildChoisi !== "reliques") ? "choisis" : "reliques");
  rendre(true);
}

function feuilleReglages() {
  const p = perso();
  const l = (cle, a, b) => `<button data-${cle}><i>›</i><p><b>${a}</b><span>${b}</span></p></button>`;
  ouvre(`<h3>${te(p.nom)}</h3><div class="pas cla">${l("rm", t("Tout mettre au maximum"), t("Niveau 80, compétences et traces"))}${l("rf", t("Remplir à la main"), t("Statistiques, cône et reliques"))}${l("rk", t("Son kit simulé"), t("Ce que fait le jeu, ce que fait le simulateur"))}${l("rg2", t("Corriger la simulation"), t("Pour les experts : dégâts, statistiques, règles"))}${l("rx", t("Retirer de mon compte"), t("Un nouvel import le remettra"))}</div>`);
}
function feuilleKit() {
  const p = perso(), z = h("div", {}, h("p", { class: "aide" }, "Chargement…"));
  ouvre(h("div", {}, h("h3", {}, p.nom), z), { large: true });
  chargerFichePerso(idDe(p)).then((f) => z.replaceChildren(f ? blocRevue(ctx, f, `perso:${idDe(p)}:`, { perso: p, sauver: () => ctx.compte.enregistrerPerso(p) }) : h("p", { class: "aide" }, "Pas encore de fiche pour ce personnage.")));
}
function feuilleExpert() {
  const p = structuredClone(perso()), sauver = () => ctx.compte.enregistrerPerso(structuredClone(p));
  const kit = h("select", { onchange: (e) => { p.kit = e.target.value || null; p.kitForce = true; sauver(); } }, h("option", { value: "" }, "Automatique"), Object.entries(NOM_KIT).map(([k, n]) => h("option", { value: k, selected: p.kit === k }, n)));
  const r = panneauReglages(p, sauver);
  r.open = true;
  ouvre(h("div", {}, h("h3", {}, "Corriger la simulation"), h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Modèle de simulation"), kit), r), { large: true, apres: () => rendre(true) });
}

/* ---------------------------------- gestes ---------------------------------- */

surGlisse((d) => { if (A.page === "personnages" && !V.cones && (A.pc || V.e === "fiche") && perso()) voisin(d); });
surRetour(() => { if (A.page !== "personnages" || V.e !== "fiche" || A.pc) return false; retour(); return true; });
surClic((b, d) => {
  if (A.page !== "personnages") return false;
  const p = perso();
  if (d.pp) voir(d.pp);
  else if ("qp" in d) retour();
  else if (d.sv) voisin(Number(d.sv));
  else if (d.tb) { V.tab = Number(d.tb); rendre(true); }
  else if (d.sp) {
    V.sup = Number(d.sp);
    el("ec").querySelectorAll(".sup5 button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.sp === d.sp));
    el("ec").querySelector(".det").innerHTML = effetCone(p.cone, coneDe(p.cone));
    detail();
  }
  else if (d.vc) { V.cones = d.vc === "1"; V.voie = V.q = ""; V.ch = false; rendre(); }
  else if ("ip" in d) importer(ctx);
  else if ("rl2" in d) rendrePersonnages(ctx);
  else if ("fi" in d) filtres();
  else if ("ef" in d) { V.voie = ""; rendre(true); suite(".gri button", SAUTE, 14, { duration: 320 }); }
  else if (d.fv || d.tr) { if (d.fv) V.voie = V.voie === d.fv ? "" : d.fv; else if (V.cones) V.triC = d.tr; else V.tri = d.tr; rendre(true); filtres(true); }
  else if ("ch" in d) { V.ch = !V.ch; if (!V.ch) V.q = ""; rendre(true); el("plq")?.focus(); }
  else if (d.fe) { V.el = V.el === d.fe ? "" : d.fe; rendre(true); suite(".gri button", SAUTE, 14, { duration: 320 }); }
  else if ("aj" in d) ajouter("p");
  else if ("ac" in d) ajouter("c");
  else if ("am" in d) { ferme(); editerPerso(ctx, null); }
  else if (d.ap) {
    const l = aCompleter(ctx.compte.personnages, J.tous, [Number(d.ap)]);
    if (l.length) { ctx.compte.enregistrerPersos(l, `ajout ${l.map((x) => x.nom).join(", ")}`); const x = l.find((y) => y.gameId === Number(d.ap)) || l[0]; ferme(); V.tab = 0; voir(x.id); dit(`${x.nom} ajouté au niveau ${x.niveau}`, () => { for (const y of l) ctx.compte.supprimerPerso(y.id); V.cur = null; V.e = "liste"; rendre(); }); }
  } else if (d.ax) { sauverCones((l) => [...l, { id: d.ax, s: 1, n: 1 }]); rendre(true); feuilleCone(d.ax); }
  else if (d.ci) feuilleCone(d.ci);
  else if (d.cs) { sauverCones((l) => l.map((x) => (x.id === d.c ? { ...x, s: Number(d.cs) } : x))); rendre(true); feuilleCone(d.c, true); }
  else if (d.cn) { sauverCones((l) => l.map((x) => (x.id === d.c ? { ...x, n: Math.max(1, x.n + Number(d.cn)) } : x))); rendre(true); feuilleCone(d.c, true); }
  else if (d.cr) { const l0 = structuredClone(ctx.compte.data.cones || []); sauverCones((l) => l.filter((x) => x.id !== d.cr)); ferme(); rendre(true); dit("Cône retiré", () => { ctx.compte.enregistrerCones(l0); rendre(true); }); }
  else if (d.pf) { ferme(); V.cones = false; V.el = V.q = V.voie = ""; V.tab = 0; voir(d.pf); }
  else if (!p) return false;
  else if ("nv" in d) feuilleNiveau();
  else if (d.nq) { ferme(); poserNiveau(Number(d.nq)); }
  else if ("el" in d) { const { min, max } = elevationsPossibles(p.niveau || 80), e = Number.isFinite(p.elevation) ? p.elevation : elevationPour(p.niveau || 80); change((q) => { q.elevation = e === max ? min : max; }, "", { dire: false }); feuilleNiveau(true); }
  else if ("gu" in d) { V.build = Math.max(0, mesBuilds(p).findIndex((x) => x.id === p.buildChoisi)); feuilleBuilds(); }
  else if (d.bs) { V.build = Number(d.bs); feuilleBuilds(true); }
  else if ("bu" in d) { const x = mesBuilds(p)[V.build].id; changeBuilds((q) => { q.buildChoisi = q.buildChoisi === x ? "reliques" : x; }); feuilleBuilds(true); }
  else if ("be" in d || "bc" in d) { const x = "bc" in d ? mesBuilds(p)[V.build] : listeBuilds(p)[0], n = (p.builds || []).filter((y) => y && !y.supprime).length + 1; changeBuilds((q) => { q.builds = [...(q.builds || []), copierBuild(x, `Build ${n}`)]; }); V.build = 99; feuilleBuilds(true); }
  else if ("bx" in d) { const x = mesBuilds(p)[V.build], b0 = p; changeBuilds((q) => { q.builds = q.builds.filter((y) => y.id !== x.id); if (q.buildChoisi === x.id) q.buildChoisi = "reliques"; }); V.build = 0; ferme(); dit(`${x.nom} supprimé`, () => { changeBuilds((q) => { q.builds = b0.builds; q.buildChoisi = b0.buildChoisi; }); }); }
  else if ("bm" in d) { const q = structuredClone(p), x = q.builds.find((y) => y.id === mesBuilds(p)[V.build].id); ouvre(formulaireBuild(ctx, q, x, () => ctx.compte.enregistrerPerso(structuredClone(q)), ferme), { large: true, apres: () => rendre(true) }); }
  else if ("no" in d) feuilleNote(ctx, p, () => rendre(true));
  else if ("nog" in d) lancerNote(ctx, p, () => rendre(true));
  else if (gesteClassement(ctx, d, p, () => rendre(true))) return true;
  else if ("rs" in d) feuilleReglages();
  else if ("rm" in d) { ferme(); change((q) => { q.niveau = 80; q.elevation = 6; q.traces = {}; q.niveauxComp = Object.fromEntries(competencesNiveaux(idDe(q)).map((c) => [c.type, NIVEAU_MAX_COMP[c.type] || 10])); }, "Tout est au maximum"); }
  else if ("rf" in d) { ferme(); editerPerso(ctx, p.id, () => rendre(true)); }
  else if (d.rk === "") feuilleKit(); // data-rk="3" règle les eidolons, plus bas
  else if ("rg2" in d) feuilleExpert();
  else if ("rx" in d) { ferme(); ctx.compte.supprimerPerso(p.id); V.cur = null; V.e = "liste"; rendre(); dit(`${p.nom} retiré de ton compte`, () => { ctx.compte.enregistrerPerso({ ...p, supprime: undefined }); V.cur = p.id; rendre(true); }); }
  else if (d.rl) { V.rel = Number(d.rl); rendre(true); detail(); }
  else if (d.ei) { V.eid = Number(d.ei); rendre(true); detail(); }
  else if (d.rk) { const n = Number(d.rk); if (n === p.eidolon) return true; V.eAv = p.eidolon || 0; if (n) V.eid = n; change((q) => { q.eidolon = n; }, n ? `Eidolon ${n} enregistré` : "Aucun eidolon, enregistré", { feu: feuEidolons }); }
  else if ("ex2" in d) { const on = p.exEidolon !== true; change((q) => { q.exEidolon = on; q.exMaj = new Date().toISOString(); }, on ? "Eidolon Ex activé" : "Eidolon Ex retiré", { feu: () => bouge(el("ec").querySelector(".ax"), SAUTE, { duration: 460 }) }); }
  else if (d.nd) { V.nd = Number(d.nd); rendre(true); detail(); bouge(el("ec").querySelector(".arb [aria-pressed=true] .nd"), [{ scale: 0.8 }, { scale: 1.16, offset: 0.5 }, { scale: 1 }], { duration: 340 }); }
  else if ("ts" in d || d.lv) {
    const P = points(p), x = P.find((y) => y.a === V.nd) || P[0], n = Math.min(x.mx, Math.max(1, x.lv + Number(d.lv || 0)));
    const feu = () => bouge(el("ec").querySelector(`.arb [aria-pressed=true] ${d.lv ? "b" : ".nd"}`), SAUTE, { duration: 380 });
    if (d.lv) change((q) => { q.niveauxComp = { ...(q.niveauxComp || {}), [x.type]: n }; }, `${COMP[x.type] || "Compétence"}, niveau ${n}`, { feu });
    else if (x.type === "Maze") change((q) => { q.technique = !x.on; }, x.on ? "Technique pas lancée avant les combats" : "Technique lancée avant chaque combat", { feu });
    else change((q) => { const r = regleTraces(q, idDe(q)); (x.on ? r.decocher : r.cocher)(x.cle); }, x.on ? "Trace retirée" : "Trace débloquée", { feu });
    el("ec").querySelector(d.lv ? `[data-lv="${d.lv}"]` : "[data-ts]")?.focus({ focusVisible: false });
  } else return false;
  return true;
});
document.addEventListener("input", (e) => {
  if (e.target.id === "plq") { V.q = e.target.value; el("plg").innerHTML = V.cones ? grilleCones() : grille(); }
  else if (e.target.id === "ajq") { V.qa = e.target.value; ajouter(V.aj, true); }
  else if (e.target.id === "nvr") { el("nvl").textContent = e.target.value; e.target.style.setProperty("--p", (e.target.value - 1) / 79); document.querySelectorAll("[data-nq]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.nq === e.target.value)); }
});
document.addEventListener("change", (e) => { if (e.target.id === "nvr") { poserNiveau(Number(e.target.value)); feuilleNiveau(true); } });
