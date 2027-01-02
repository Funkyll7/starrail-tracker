/**
 * infos.js — Infos du jeu : ennemis, personnages, cônes, reliques, règles, donjons. Une grille d'images et une recherche ;
 * toucher une image ouvre sa fiche dans la feuille. Données lues dans les fichiers du jeu ; « Simulation » dit ce que le site en fait.
 */
import { t, dictionnaire, EN } from "../core/langue.js";
import { h } from "../core/dom.js";
import { charger, compter, elemSite, ELEM_JEU, VOIES, RANGS, effetsCone, effetsSet, nomPerso } from "./base.js";
import { genre, ELEMENTS, libelleMineure } from "./commun.js";
import { betaEnTete } from "../domain/beta.js";
import { urlJeu, urlVoie, urlElement, urlCone, urlSet, urlMonstre, ordreJeu } from "./images.js";
import { A, el, esc, te, nb, pct, par, parCone, img, badgeBeta, limiteBeta, ouvre, ferme, peindre, surClic, surRetour, suite, SAUTE, MONTE, pilules } from "./coque.js";
import { blocRevue, chargerFicheEnnemi, chargerFicheMode, chargerFichePerso, chargerIndexRevue, chargerMecaniques } from "./revue.js";
import { chargerEx } from "./arbre-traces.js";
import { TRACES_JEU } from "../domain/sim/traces-jeu.js";
import { CONES } from "../domain/sim/catalogue-cones.js";
import { repondA } from "../domain/sim/profils.js";

let ctx = null, J = null;
const V = { s: null, f: null, q: "", voie: "", type: "", don: "", vu: "", fiche: null, o: "kit", sup: 1, n: 60 };
const SECT = [["ennemis", "Ennemis", "PV, faiblesses, capacités"], ["persos", "Personnages", "Compétences, traces, eidolons"], ["cones", "Cônes", "Effets de S1 à S5"], ["reliques", "Reliques", "Effets des ensembles"], ["regles", "Règles", "Comment le jeu calcule"], ["donjons", "Donjons", "Effets et ennemis"]];
/** « Bêta » réunit ce que la bêta ajoute, par type ; la rubrique n'existe que s'il y en a. */
const BETAS = ["persos", "cones", "reliques", "ennemis"];
const betas = (k) => J[k].filter((x) => (x.jeu || x.variantes[0]).beta);
const sections = () => (BETAS.some((k) => betas(k).length) ? [["beta", "Bêta", "Les nouveautés pas encore sorties"], ...SECT] : SECT);
/** Anciennes adresses de « Savoir ». */
const ANCIENS = { mecaniques: "regles", modes: "regles", bestiaire: "ennemis", kits: "persos", sets: "reliques" };
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const va = (x) => !V.q || norm(x.nom).includes(norm(V.q)) || norm(t(x.nom)).includes(norm(V.q)) || (V.s === "persos" && repondA(x, V.q));
const tri = (l) => l.sort((a, b) => (b.r || 0) - (a.r || 0) || t(a.nom).localeCompare(t(b.nom)));
async function charge() {
  const [p, c, s, idx, enn, don, mec, dec] = await Promise.all([charger("data/reference/persos.json"), charger("data/reference/cones.json"), charger("data/reference/sets.json"), chargerIndexRevue(), charger("data/modes/ennemis.json"), charger("data/modes/donjons.json"), chargerMecaniques(), charger("data/decors.json"), chargerEx(), dictionnaire("textes"), dictionnaire("fiches")]);
  J = { idx, enn, don, mec, dec, ex: await chargerEx() };
  J.persos = Object.values(p.persos).map((x) => ({ id: x.id, gameId: x.id, rarete: x.rarete, element: ELEM_JEU[x.element], nom: nomPerso(x), r: x.rarete, voie: VOIES[x.voie] || x.voie, el: ELEM_JEU[x.element], src: urlJeu(`image/character_preview/${x.id}.png`), jeu: x })).sort(ordreJeu);
  J.cones = tri(Object.values(c.cones).map((x) => ({ id: x.id, nom: x.nom, r: Number(x.rarete), voie: VOIES[x.voie] || x.voie, src: urlCone(x.id), jeu: x })));
  J.reliques = Object.values(s.sets).map((x) => ({ id: x.id, nom: genre(x.nom), type: x.planaire ? "Ornements" : "Caverne", src: urlSet(x.id), jeu: x })).sort((a, b) => t(a.nom).localeCompare(t(b.nom)));
  for (const l of [J.persos, J.cones, J.reliques]) betaEnTete(l);
  // Ennemis : un seul portrait par nom, celui des modes en cours d'abord ; ses variantes sont dans la fiche.
  const par0 = {};
  for (const e of Object.values(enn)) (par0[e.id] ||= []).push(e);
  const noms = new Map();
  const rang = (g) => (/saison actuelle/.test(g) ? 1 : /mondes/.test(g) ? 3 : 2);
  for (const x of idx.ennemis) { const e = (par0[x.id] || [])[0]; if (!e) continue; const o = noms.get(x.nom) || { id: x.id, nom: x.nom, variantes: [], g: 4 }; o.variantes.push({ ...x, stats: par0[x.id] }); if (rang(x.groupe) < o.g) { o.g = rang(x.groupe); o.id = x.id; o.src = urlMonstre(e.icone); o.rang = /Boss/.test(e.rang) ? "Boss" : e.rang === "Elite" ? "Élite" : "Sbires"; } noms.set(x.nom, o); }
  for (const o of noms.values()) if (o.variantes[0].beta) o.g = 0;
  J.ennemis = [...noms.values()].sort((a, b) => a.g - b.g || t(a.nom).localeCompare(t(b.nom)));
}

/* ---------------------------------- écrans ---------------------------------- */

const TYPES = { ennemis: ["Boss", "Élite", "Sbires"], reliques: ["Caverne", "Ornements"] };
const DECOR = (x) => `assets/img/decors/${x}.webp`;
/** Images de chaque rubrique : le panneau de l'accueil, puis le bandeau de sa page. */
const ART = {
  beta: () => { const p = betas("persos")[0]; return [p ? urlJeu(`image/character_portrait_hd/${p.id}.png`) : DECOR("Infos_ennemis")]; },
  ennemis: () => [DECOR("Infos_ennemis")],
  persos: () => [urlJeu("image/character_portrait_hd/1408.png")],
  cones: () => [DECOR("Infos_cones")],
  reliques: () => [DECOR("AbyssSenceBgl_Red_13"), urlSet("301"), urlSet("124"), urlSet("306")],
  regles: () => [DECOR("AbyssAlternationBgNew"), DECOR("ChallengeBossQuestHourglass1")],
  donjons: () => [DECOR("Infos_donjons")],
};
const fond = (k) => `<span class="fo fo-${k === "beta" ? "persos" : k}" aria-hidden="true">${ART[k]().map((x) => img(x)).join("")}</span>`;
const OUTILS = [["pulls", "Pulls", "1513"], ["tierlist", "Tier list", "1506"], ["classement", "Classement", "1407"]];
const accueil = () => `<div class="arc aca"><header><h2>${t("Infos du jeu")}</h2><p>${t("Lu dans les fichiers du jeu, version 4.8.")}</p>${ctx.estAdmin() ? `<button class="lien" data-is="croix">Mes croix ✗ (${ctx.compte.listeSignalements().length})</button>` : ""}</header>
<div class="tro">${OUTILS.map(([k, a, id]) => `<button data-na="${k}">${img(urlJeu(`image/character_preview/${id}.png`))}<b>${t(a)}</b></button>`).join("")}</div>
<div class="pans">${sections().map(([k, a, b]) => `<button data-is="${k}">${fond(k)}<span class="ti"><b>${t(a)}</b><small>${t(b)}</small>${J[k] || k === "beta" ? `<i>${nb(k === "beta" ? BETAS.reduce((n, x) => n + betas(x).length, 0) : J[k].length)}</i>` : ""}</span></button>`).join("")}</div></div>`;
const filtre = (x) => va(x) && (!V.voie || x.voie === V.voie) && (!V.type || x.type === V.type || x.rang === V.type);
/** Ennemis : la bêta, puis ceux des modes en cours, des saisons passées, puis des mondes. */
const GROUPES_ENN = ["Bêta", "Dans les modes en ce moment", "Dans les saisons passées", "Dans les mondes"];
const faiblesses = (x) => `<span class="fai">${x.variantes.find((v) => v.id === x.id).stats[0].faiblesses.map((f) => img(urlElement(elemSite(f)), t(ELEMENTS[elemSite(f)]?.nom || f))).join("")}</span>`;
const carte = (x) => `<button data-if="${x.id}"><span class="im${x.r ? ` r${x.r}` : ""}">${x.src ? img(x.src, "", "", true) : ""}</span>${x.el ? `<img class="el" loading="lazy" data-a src="${urlElement(x.el)}" alt="${te(ELEMENTS[x.el].nom)}">` : ""}${badgeBeta(x.jeu || x.variantes[0])}<span class="no">${x.variantes ? faiblesses(x) : ""}<b>${te(x.nom)}</b></span></button>`;
const ensemble = (x) => `<button data-if="${x.id}">${img(x.src, "", "", true)}<span><b>${te(x.nom)} ${badgeBeta(x.jeu)}</b>${x.jeu.textes.map((y, i) => `<span><strong>${t(`${i ? 4 : 2} pièces`)}</strong> ${te(genre(y)).replace(/\\n/g, " ")}</span>`).join("")}</span></button>`;
const galerie = (k, l) => `<div class="gal g-${k}">${l.map(carte).join("")}</div>`;
const grille = () => {
  const l = J[V.s].filter(filtre), v = l.slice(0, V.n), gal = (y) => galerie(V.s, y);
  const corps = V.s === "reliques" ? `<div class="rlq">${v.map(ensemble).join("")}</div>` : V.s === "ennemis" ? GROUPES_ENN.map((n, i) => [n, v.filter((x) => x.g === i)]).filter(([, y]) => y.length).map(([n, y]) => `<h3>${t(n)}</h3>${gal(y)}`).join("") : gal(v);
  return `${corps}${l.length ? "" : `<p class="vid0">${t("Rien ne correspond.")}</p>`}${l.length > v.length ? `<button class="sec plu" data-ig>${t(`Afficher les ${l.length - v.length} autres`)}</button>` : ""}`;
};
const regles = () => {
  const g = [...new Set(J.mec.capacites.map((c) => c.groupe))].filter((x) => va({ nom: x }) || J.mec.capacites.some((c) => c.groupe === x && va({ nom: c.titre }))), m = J.idx.modes.filter(va);
  return `${g.length ? `<h3>${t("Le combat")}</h3><div class="suj">${g.map((x) => `<button data-ir="${esc(x)}"><b>${te(x)}</b><small>${J.mec.capacites.filter((c) => c.groupe === x).slice(0, 3).map((c) => te(c.titre)).join(", ")}</small></button>`).join("")}</div>` : ""}${m.length ? `<h3>${t("Les modes")}</h3><div class="mdt">${m.map((x) => `<button data-im="${x.id}">${img(`assets/img/icones/mode-${x.id}.webp`)}<b>${te(x.nom)}</b></button>`).join("")}</div>` : ""}${g.length || m.length ? "" : `<p class="vid0">${t("Rien ne correspond.")}</p>`}`;
};
const typesDonjon = () => [...new Set(J.don.map((d) => d.type))];
/** Les ennemis d'un donjon, sans doublon, le plus fort d'abord. */
const figures = (d) => [...new Map((d.vagues || []).flat().map((k) => J.enn[k]).filter(Boolean).sort((a, b) => /Boss/.test(b.rang) - /Boss/.test(a.rang) || /Elite/.test(b.rang) - /Elite/.test(a.rang)).map((e) => [e.icone, e])).values()].slice(0, 3);
const donjons = () => {
  const ty = V.don || typesDonjon()[0], l = J.don.map((d, i) => [d, i]).filter(([d]) => (V.q ? va({ nom: d.nom || "" }) || (d.ennemisResume || []).some((n) => va({ nom: n })) : d.type === ty));
  return l.length ? `<div class="djn">${l.map(([d, i]) => `<button data-id="${i}"><span class="fig">${figures(d).map((e) => img(urlMonstre(e.icone), "", "", true)).join("")}</span><span><b>${te(d.nom || String(d.id))}</b><small>${(d.ennemisResume || []).map(te).join(", ")}</small></span></button>`).join("")}</div>` : `<p class="vid0">${t("Rien ne correspond.")}</p>`;
};
/** La bêta par type ; les boss à part des autres ennemis, selon le même rang que le filtre de la page Ennemis. */
const beta = () => BETAS.flatMap((k) => { const l = betas(k).filter(va), b = (x) => x.rang === "Boss"; return k === "ennemis" ? [[k, "Boss", l.filter(b)], [k, "Ennemis", l.filter((x) => !b(x))]] : [[k, k === "reliques" ? "Reliques et ornements" : SECT.find(([y]) => y === k)[1], l]]; }).filter(([, , l]) => l.length).map(([k, n, l]) => `<section data-de="${k}"><h3>${t(n)}</h3>${k === "reliques" ? `<div class="rlq">${l.map(ensemble).join("")}</div>` : galerie(k, l)}</section>`).join("") || `<p class="vid0">${t("Rien ne correspond.")}</p>`;
const contenu = () => (V.s === "beta" ? beta() : V.s === "regles" ? regles() : V.s === "donjons" ? donjons() : grille());
const filtres = () => {
  const ty = TYPES[V.s], puce = (a, k, on) => `<button ${a}="${esc(k)}" aria-pressed="${on}">${te(k)}</button>`;
  return `${ty ? `<div class="chs">${ty.map((k) => puce("data-iy", k, V.type === k)).join("")}</div>` : ""}${V.s === "donjons" && !V.q ? `<div class="chs">${typesDonjon().map((k) => puce("data-it", k, k === (V.don || typesDonjon()[0]))).join("")}</div>` : ""}${["persos", "cones"].includes(V.s) ? `<div class="vois" role="group" aria-label="${t("Voie")}">${Object.values(VOIES).map((v) => `<button data-iv="${esc(v)}" aria-pressed="${V.voie === v}" aria-label="${te(v)}"><img loading="lazy" data-a src="${urlVoie(v) || ""}" alt=""><span>${te(v)}</span></button>`).join("")}</div>` : ""}`;
};
const page = () => `<div class="arc acp"><header class="bdo">${fond(V.s)}<button class="ret" data-ih aria-label="${t("Retour")}">‹</button><h2>${t(sections().find(([k]) => k === V.s)[1])}</h2></header>
<aside><nav aria-label="${t("Infos du jeu")}">${sections().map(([k, a]) => `<button data-is="${k}" aria-current="${k === V.s}"><span>${t(a)}</span></button>`).join("")}</nav><input class="plq" id="ifq" type="search" value="${esc(V.q)}" placeholder="${t("Chercher")}" aria-label="${t("Chercher")}"><div id="iff">${filtres()}</div></aside><div id="ifg">${contenu()}</div></div>`;
function rendre(doux) {
  peindre({ html: V.s ? page() : accueil(), doux });
  pilules(el("ec"));
  if (V.vu !== V.s) V.s ? suite(".gal:first-of-type button:nth-child(-n+24)", SAUTE, 14) : suite(".pans button,.tro button", MONTE, 50);
  V.vu = V.s;
}
const liste = () => { el("ifg").innerHTML = contenu(); el("iff").innerHTML = filtres(); };

export async function rendreInfos(c, doux = false) {
  ctx = c;
  const s = ANCIENS[ctx.sous] || ctx.sous;
  if (!doux) { V.s = s === "beta" || SECT.some(([k]) => k === s) ? s : null; V.vu = ""; V.q = V.voie = V.type = ""; V.n = 60; }
  if (!J) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try { await charge(); } catch { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-ia>${t("Réessayer")}</button></div>` }); }
    if (A.page !== "infos") return;
  }
  if (V.s === "beta" && sections() === SECT) V.s = null;
  if (s === "croix" && ctx.estAdmin()) croix();
  rendre(doux);
}
function section(k) { V.s = k; V.q = V.voie = V.type = ""; V.n = 60; ctx.situer("base", k); rendre(); }

/* ---------------------------------- fiches ---------------------------------- */

const onglets = (l) => `<div class="ong">${l.map(([k, x]) => `<button data-io="${k}" aria-pressed="${V.o === k}">${t(x)}</button>`).join("")}</div>`;
const INACTIFS = ["21063", "21067", "332"]; // beta : cônes et ensemble sans effet dans la simulation
/** Haut d'une fiche, comme dans le jeu : bandeau sombre à la couleur de la rareté, l'image à droite. `art` : grande image, sinon le portrait. */
const tete = (x, sous, art = "") => `<div class="tfi${x.r ? ` r${x.r}` : ""} t-${V.f}">${img(art || x.src || "")}<div><h3>${te(x.nom)}</h3>${sous}</div></div>${limiteBeta(x.jeu || x.variantes[0], { persos: "perso", ennemis: "ennemi" }[V.f] || "objet", INACTIFS.includes(String(x.id)) && "inactif")}`;
const chiffres = (l) => `<div class="chf">${l.map(([n, v]) => `<span>${t(n)}<b>${v}</b></span>`).join("")}</div>`;
const bloc = (k, titre, texte, corps = par(texte)) => `<section class="cap"><small class="k">${k}</small><h4>${te(titre)}</h4>${corps}</section>`;
/** `fiche` de revue (jeu / simulateur), ajoutée sous la tête de la feuille une fois chargée. */
function revue(html, promesse, prefixe, garde, joueur = null) {
  const z = h("div", {}), haut = document.createElement("div");
  haut.className = "n";
  haut.innerHTML = html;
  z.append(haut, h("p", { class: "aide" }, "Chargement…"));
  ouvre(z, { large: true, garde });
  pilules(el("dlg"));
  promesse.then((f) => {
    if (!f) return z.lastChild.replaceWith(h("p", { class: "aide" }, "Fiche pas encore écrite."));
    if (!joueur || ctx.estAdmin()) return z.lastChild.replaceWith(blocRevue(ctx, f, prefixe));
    // Joueur : les capacités comme le jeu les décrit ; les règles et les données brutes restent accessibles, repliées.
    const plus = h("details", { class: "plus" }, h("summary", {}, "Détails techniques"));
    plus.addEventListener("toggle", () => { if (plus.children.length < 2) plus.append(blocRevue(ctx, f, prefixe)); });
    const n = h("div", { class: "n" });
    n.innerHTML = joueur(f);
    n.append(plus);
    z.lastChild.replaceWith(n);
  });
}
const ELEMS = { physique: "phys", phys: "phys", feu: "fire", fire: "fire", glace: "ice", ice: "ice", foudre: "light", light: "light", vent: "wind", wind: "wind", quantique: "quantum", quantum: "quantum", imaginaire: "imag", imag: "imag" };
/** Capacités d'un ennemi : nom et texte du jeu, élément et puissance du coup. Les capacités sans texte sont techniques. */
export function capacitesJoueur(f) {
  const vus = new Set(), l = [];
  for (const c of f.capacites || []) {
    if (!/^(coup|passif)-/.test(c.cle)) continue;
    const brut = c.jeu || "", e = /[ÉEée]lément\s*:?\s+([a-zé]+)/.exec(brut);
    const texte = brut.replace(/^« .*? »\s*(?:\([^)]*\)\s*)?—\s*/, "").replace(/\s*(?:Élément : |Cible : |Cible \(donnée|Paramètres? du jeu|[ÉEée]nergie donnée)[\s\S]*$/, "").replace(/\\n/g, "\n").trim();
    if (!texte || texte === "(pas de texte)" || /^(Skill|Passive)[\w#]*$/.test(c.titre) || vus.has(c.titre + texte)) continue;
    vus.add(c.titre + texte);
    const x = /^DGT : ATQ de l'ennemi × ([\d.]+)/.exec(c.sim || ""), p = /^DGT : ([\d.,]+) % de l'ATQ/.exec(c.sim || "");
    l.push({ nom: c.titre, texte, el: (e && ELEMS[e[1]]) || null, atq: x ? Math.round(x[1] * 100) : p ? Number(p[1].replace(",", ".")) : 0, passif: c.cle.startsWith("passif"), estime: c.estime });
  }
  return l;
}
const capacites = (f) => { const l = capacitesJoueur(f); return l.length ? `<h4>${t("Capacités")}</h4>${l.map((c) => `<section class="cpt"><h4>${te(c.nom)}</h4>${c.el || c.atq ? `<div class="inf1">${c.el ? `<span>${img(urlElement(elemSite(c.el)))}${te(ELEMENTS[elemSite(c.el)].nom)}</span>` : ""}${c.atq ? `<span>${pct(c.atq)} ${t("de son ATQ")}</span>` : ""}</div>` : ""}${par(c.texte)}${c.estime ? `<p class="q">${te(c.estime)}</p>` : ""}</section>`).join("")}` : ""; };
/** Où l'on rencontre une variante, avec ses PV : « Fantômes de l'apocalypse, saison actuelle : 1 374 858 PV ». */
function ou(y) {
  const [m, n = ""] = y.groupe.split(" — "), s = y.stats.slice().sort((a, b) => b.niveau - a.niveau)[0];
  const lieu = /mondes/.test(m) ? t("Hors des modes") : [t(m === "Apocalypse" ? "Fantômes de l'apocalypse" : m), /^saison actuelle/.test(n) ? t("saison actuelle") : n && t(n)].filter(Boolean).join(", ");
  return esc(`${lieu}${EN ? ":" : " :"} ${t(`${nb(s.pv)} PV`)}`);
}
function fiche(garde = false) {
  const x = J[V.f].find((y) => String(y.id) === String(V.fiche));
  if (!x) return;
  if (V.f === "reliques") {
    const e = effetsSet(x.id);
    return ouvre(`${tete(x, `<p>${x.jeu.planaire ? t("Ornement planaire") : t("Reliques de caverne")}</p>`)}${x.jeu.textes.map((y, i) => bloc(t(`${i ? 4 : 2} pièces`), "", genre(y))).join("")}${e ? `<p class="q">${t("Dans la simulation :")} ${te(e)}</p>` : ""}`, { garde });
  }
  if (V.f === "cones") {
    const c = x.jeu, cat = CONES.find((y) => String(y.idJeu) === String(x.id)), e = cat ? effetsCone(cat) : [];
    return ouvre(`${tete(x, `<p>${"★".repeat(x.r)} ${te(x.voie)}</p>`, urlCone(x.id, "portrait"))}${chiffres([["PV", nb(Math.round(c.base80.hp))], ["ATQ", nb(Math.round(c.base80.atk))], ["DÉF", nb(Math.round(c.base80.def))]])}<div class="ong">${[1, 2, 3, 4, 5].map((k) => `<button data-iu="${k}" aria-pressed="${V.sup === k}">S${k}</button>`).join("")}</div>${bloc(t("Effet"), c.passif, "", parCone(c.textes, V.sup))}${e.length ? `<details class="plus"><summary>${t("Dans la simulation")}</summary><p>${e.map(te).join(" · ")}${cat.approx ? ` (${te(cat.approx)})` : ""}</p></details>` : ""}`, { garde });
  }
  if (V.f === "persos") {
    const p = x.jeu, fem = Number(p.id) >= 8000 ? Number(p.id) % 2 === 0 : undefined, g = (s) => genre(s, fem), b = p.base80 || {}, tj = TRACES_JEU[p.id] || {}, ex = J.ex[p.id];
    const haut = `${tete(x, `<p>${img(urlElement(x.el))} ${te(ELEMENTS[x.el].nom)}, ${te(x.voie)}</p><p>${t("Énergie")} ${p.energie ?? t("spéciale")}, ${t("agressivité")} ${b.taunt ?? "?"}</p>`, urlJeu(`image/character_portrait_hd/${p.id}.png`))}${chiffres([["PV", nb(Math.round(b.hp))], ["ATQ", nb(Math.round(b.atk))], ["DÉF", nb(Math.round(b.def))], ["VIT", nb(b.spd)]])}${onglets([["kit", "Kit"], ["traces", "Traces"], ["eid", "Eidolons"], ["sim", "Simulation"]])}`;
    if (V.o === "sim") return revue(haut, chargerFichePerso(p.id), `perso:${p.id}:`, garde);
    const corps = V.o === "kit" ? p.competences.filter((y, i, l) => l.findIndex((z) => z.texte === y.texte) === i).map((y) => bloc(te(y.typeTexte || y.type), g(y.nom), g(y.texte))).join("")
      : V.o === "traces" ? Object.entries(tj.majeures || {}).map(([k, y]) => bloc(te({ 1: "Élévation 2", 2: "Élévation 4", 3: "Élévation 6", 4: "Spéciale" }[k]), g(y.nom), g(y.texte))).join("") + `<section class="cap"><small class="k">${t("Bonus de stat")}</small><p>${Object.entries(p.statsTraces || {}).map(([k, v]) => te(libelleMineure(k, v))).join(", ")}</p></section>`
      : p.eidolons.map((y) => bloc(`Eidolon ${y.rang}`, g(y.nom), g(y.texte))).join("") + (ex ? bloc("Eidolon Ex", ex.nom, ex.texte) : "");
    return ouvre(`${haut}${corps}`, { garde, large: true });
  }
  // Ennemi : statistiques au plus haut niveau rencontré, puis ses capacités.
  const v = x.variantes.find((y) => y.id === x.id) || x.variantes[0], s = v.stats.slice().sort((a, b) => b.niveau - a.niveau)[0], res = Object.entries(s.res || {}).filter(([, r]) => r);
  const noms = x.variantes.map(ou), faibles = (y) => y.stats[0].faiblesses.map((f) => t(ELEMENTS[elemSite(f)]?.nom || f)).join(", ");
  const haut = `${tete({ ...x, src: urlMonstre(s.icone) }, `<p class="ran">${te(RANGS[s.rang] || "")}, ${t(`niveau ${s.niveau}`)}</p><p class="fai">${s.faiblesses.map((f) => img(urlElement(elemSite(f)), t(ELEMENTS[elemSite(f)]?.nom || f))).join("")}</p>`)}<div class="sts">${[["PV", nb(s.pv)], ["ATQ", nb(s.atq)], ["DÉF", nb(s.def)], ["VIT", nb(s.vit)], ["Robustesse", nb(s.robustesse)], ["RÉS effets", pct(Math.round(s.resEffets * 100))]].map(([a, b]) => `<div><span>${t(a)}</span><b>${b}</b></div>`).join("")}</div>${res.length ? `<p class="rsi">${t("Résistances")} ${res.map(([f, r]) => `<span>${img(urlElement(elemSite(f)))}${pct(Math.round(r * 100))}</span>`).join("")}</p>` : ""}${x.variantes.length > 1 ? `<p>${t("Où tu le rencontres")}</p><select class="plq" id="ifv" aria-label="${t("Variantes")}">${x.variantes.map((y) => `<option value="${y.id}"${y.id === v.id ? " selected" : ""}>${noms.filter((z) => z === ou(y)).length > 1 ? `${ou(y)} (${faibles(y)})` : ou(y)}</option>`).join("")}</select>` : ""}`;
  revue(haut, chargerFicheEnnemi(v.id), `ennemi:${v.id}:`, garde, capacites);
}
function regle(gr) {
  ouvre(h("div", {}, h("h3", {}, gr), blocRevue(ctx, { ...J.mec, resume: null, capacites: J.mec.capacites.filter((c) => c.groupe === gr).map((c) => ({ ...c, groupe: null })) }, "meca:")), { large: true });
}
function donjon(i) {
  const d = J.don[i], vagues = (d.vagues || []).map((v) => compter(v).map(([k, n]) => [J.enn[k], n]).filter(([e]) => e));
  ouvre(`<h3>${te(d.nom || String(d.id))}</h3><p>${t(`${d.energie} énergie`)}, ${t(`niveau ${d.niveau}`)}</p>${d.effet ? par(d.effet) : ""}${vagues.map((v, k) => `<h4>${vagues.length > 1 ? t(`Vague ${k + 1}`) : t("Ennemis")}</h4>${v.map(([e, n]) => `<details class="enr"><summary>${img(urlMonstre(e.icone) || "")}<span><b>${te(e.nom)}${n > 1 ? ` ×${n}` : ""}</b>${t(`${nb(e.pv)} PV`)}<span class="fai">${e.faiblesses.map((f) => img(urlElement(elemSite(f)))).join("")}</span></span></summary><div class="sts">${[["ATQ", nb(e.atq)], ["DÉF", nb(e.def)], ["VIT", nb(e.vit)], ["Robustesse", nb(e.robustesse)]].filter(([, x]) => x !== "0").map(([a, b]) => `<div><span>${t(a)}</span><b>${b}</b></div>`).join("")}</div></details>`).join("")}`).join("")}`, { large: true });
}
/** Lignes marquées fausses : réservé au compte admin. */
function croix() {
  const l = ctx.compte.listeSignalements().sort((a, b) => a.cle.localeCompare(b.cle));
  const nom = (cle) => { const [ty, id] = cle.split(":"), x = { perso: J.idx.persos, mode: J.idx.modes, ennemi: J.idx.ennemis }[ty]; return x ? (x.find((p) => String(p.id) === id) || {}).nom || id : "Mécaniques"; };
  ouvre(`<h3>Mes croix ✗</h3>${l.length ? `<div class="lgn">${l.map((s) => `<button data-ix="${esc(s.cle)}"><span><b>${te(nom(s.cle))}</b><small>${esc(s.cle.split(":").pop())}${s.note ? ` : ${esc(s.note)}` : ""}</small></span><i>${t("Retirer")}</i></button>`).join("")}</div>` : `<p>${t("Aucune croix.")}</p>`}`);
}

surRetour(() => { if (A.page !== "infos" || !V.s) return false; section(null); return true; });
surClic((b, d) => {
  if (A.page !== "infos") return false;
  if (d.is === "croix") croix();
  else if (d.is) section(d.is);
  else if ("ih" in d) section(null);
  else if ("ia" in d) rendreInfos(ctx);
  else if ("ig" in d) { V.n = 9999; liste(); }
  else if (d.if) { V.fiche = d.if; V.f = b.closest("[data-de]")?.dataset.de || V.s; V.o = "kit"; V.sup = 1; fiche(); }
  else if (d.io) { V.o = d.io; fiche(true); }
  else if (d.iu) { V.sup = Number(d.iu); fiche(true); }
  else if (d.iy || d.iv) { if (d.iy) V.type = V.type === d.iy ? "" : d.iy; else V.voie = V.voie === d.iv ? "" : d.iv; rendre(true); }
  else if (d.it) { V.don = d.it; rendre(true); }
  else if (d.ir) regle(d.ir);
  else if (d.im) ouvre(h("div", {}, h("p", { class: "aide" }, "Chargement…")), { large: true }), chargerFicheMode(d.im).then((f) => ouvre(h("div", {}, h("h3", {}, J.idx.modes.find((m) => m.id === d.im).nom), blocRevue(ctx, f, `mode:${d.im}:`)), { large: true, garde: true }));
  else if (d.id) donjon(Number(d.id));
  else if (d.ix) { ctx.compte.signaler(d.ix, false); croix(); }
  else return false;
  return true;
});
document.addEventListener("change", (e) => {
  if (e.target.id !== "ifv") return;
  const id = e.target.value;
  J.ennemis.find((y) => y.variantes.some((z) => z.id === id)).id = V.fiche = id;
  fiche(true);
});
document.addEventListener("input", (e) => { if (e.target.id === "ifq") { V.q = e.target.value; liste(); } });
