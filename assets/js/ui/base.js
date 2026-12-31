/**
 * base.js — onglet « Base » : les données du jeu 4.7, consultables.
 *
 *   Modes PvE   Mémoire du Chaos, Pure fiction, Fantômes de l'apocalypse, Arbitre de l'instable,
 *               donjons : saisons, étages, buffs, objectifs, ennemis avec leurs stats
 *               (data/modes/*.json, générés par tools/extraire_modes.py).
 *   Persos      les 101 persos : compétences, traces, eidolons, et ce que la simulation en fait.
 *   Cônes       les 174 cônes : stats de base, effet à chaque superposition, effet simulé.
 *   Sets        les 64 sets de reliques et ornements : effets 2p / 4p, effet simulé.
 *
 * Tout est chargé à la demande (fetch), puis gardé en mémoire.
 */

import { imgPerso, imgCone, imgSet, imgElement, imgVoie, rarete, urlMonstre } from "./images.js";
import { h, vider, nb } from "../core/dom.js";
import { pastilleElement, etoiles, genre, libelleMineure } from "./commun.js";
import { KIT_PAR_ID_PUBLIC, kitSimule, NOM_KIT, repondA } from "../domain/sim/profils.js";
import { CONES, aS } from "../domain/sim/catalogue-cones.js";
import { CAVERNES, PLANAIRES, TYPES_2P } from "../domain/sim/sets.js";
import { CONES_JEU, SETS_JEU } from "../domain/sim/equipement-jeu.js";
import { TRACES_JEU } from "../domain/sim/traces-jeu.js";
import { blocSimulation } from "./simmode.js";
import { t as trad } from "../core/langue.js";
import { avecBeta } from "../domain/beta.js";

const NOM_STAT_BASE = { atk_pct: "ATQ", hp_pct: "PV", def_pct: "DÉF", cr: "CRIT", cd: "DGT CRIT", spd_pct: "VIT", spd: "VIT", ehr: "chances d'app.", res: "RÉS effets", brk: "Rupture", heal: "soins", err: "RÉG", dmg: "DGT", elation: "Allégresse" };
const cache = new Map();
export function charger(url) {
  if (!cache.has(url)) {
    // Erreur passagère de l'hébergeur (5xx, ex. 503 pendant une mise en ligne) : 2 nouveaux essais (1 s, puis 3 s).
    const essai = (n) => fetch(url).then((r) => {
      if (r.status >= 500 && n < 2) return new Promise((ok) => setTimeout(ok, n ? 3000 : 1000)).then(() => essai(n + 1));
      if (!r.ok) throw new Error(`${url} : ${r.status}`);
      return r.json();
    });
    const p = essai(0).then(avecBeta(url));
    p.catch(() => cache.delete(url)); // un échec n'est pas gardé : le prochain affichage réessaie
    cache.set(url, p);
  }
  return cache.get(url);
}

export const ELEM_JEU = { Physical: "phys", Fire: "fire", Ice: "ice", Thunder: "lightning", Wind: "wind", Quantum: "quantum", Imaginary: "imag" };
export const elemSite = (e) => (e === "light" ? "lightning" : ELEM_JEU[e] || e);
export const VOIES = { Warrior: "Destruction", Rogue: "Chasse", Mage: "Érudition", Shaman: "Harmonie", Warlock: "Nihilité", Knight: "Préservation", Priest: "Abondance", Memory: "Souvenir", Elation: "Allégresse", Finality: "Finalité" };
export const RANGS = { BigBoss: "boss", Elite: "élite", LittleBoss: "boss", MinionLv1: "sbire", MinionLv2: "sbire", Minion: "sbire" };

const etat = { section: "modes", mode: null, saison: null, etage: null, filtre: "", voie: "", sel: null };

export function rendreBase(ctx, vue) {
  const sections = { modes: "Modes PvE", persos: "Persos", cones: "Cônes", sets: "Sets" };
  const corps = h("div", { class: "base-corps" });
  vue.append(
    h("section", { class: "bloc" },
      h("h2", {}, "Base de données du jeu (4.8)"),
      h("p", { class: "aide" }, "Données lues dans les fichiers du jeu, version 4.8. Les stats des ennemis sont celles de la rencontre (niveau et élite de l'étage)."),
      h("div", { class: "options base-sections" }, Object.entries(sections).map(([k, t]) =>
        h("button", { type: "button", class: `btn btn-petit${etat.section === k ? " actif" : ""}`, onclick: () => { etat.section = k; etat.sel = null; ctx.rafraichir(); } }, t)))),
    corps
  );
  const rendre = { modes: rendreModes, persos: rendrePersosJeu, cones: rendreCones, sets: rendreSets }[etat.section];
  corps.append(h("p", { class: "aide" }, "Chargement…"));
  rendre(ctx, corps).catch((e) => vider(corps).append(h("p", { class: "alerte" }, `Impossible de charger les données : ${e.message}`)));
}

/* -------------------------------- modes -------------------------------- */

function enCours(saisons) {
  const now = new Date().toISOString().replace("T", " ");
  return saisons.find((s) => s.dates && s.dates.debut <= now && now < s.dates.fin) || null;
}

function dateCourte(d) {
  return d ? d.slice(0, 10).split("-").reverse().join("/") : "?";
}

/** Saisons, étages et ennemis d'un seul mode (page du mode, depuis l'accueil). */
export function rendreSaison(ctx, corps, modeId) {
  if (etat.mode !== modeId) {
    etat.mode = modeId;
    etat.saison = null;
    etat.etage = null;
  }
  corps.append(h("p", { class: "aide" }, "Chargement…"));
  return rendreModes(ctx, corps, modeId).catch((e) => vider(corps).append(h("p", { class: "alerte" }, `Impossible de charger les données : ${e.message}`)));
}

async function rendreModes(ctx, corps, fixe = null) {
  const index = await charger("data/modes/index.json");
  const [ennemis] = await Promise.all([charger("data/modes/ennemis.json")]);
  vider(corps);
  const mode = index.modes.find((m) => m.id === (fixe || etat.mode)) || index.modes[0];
  etat.mode = mode.id;
  const data = await charger(`data/modes/${mode.fichier}`);
  const sel = h("div", { class: "options base-selecteurs" },
    fixe ? null : h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Mode"),
      h("select", { onchange: (e) => { etat.mode = e.target.value; etat.saison = null; etat.etage = null; ctx.rafraichir(); } },
        index.modes.map((m) => h("option", { value: m.id, selected: m.id === mode.id }, m.nom)))));
  corps.append(h("section", { class: "bloc" }, sel));

  if (mode.id === "donjons") {
    corps.append(blocDonjons(data, ennemis));
    return;
  }
  const saisons = data.slice().reverse();
  const actuelle = enCours(saisons);
  let saison = saisons.find((s) => s.id === etat.saison) || actuelle || saisons[0];
  etat.saison = saison.id;
  sel.append(h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Saison"),
    h("select", { onchange: (e) => { etat.saison = Number(e.target.value); etat.etage = null; ctx.rafraichir(); } },
      saisons.map((s) => h("option", { value: s.id, selected: s.id === saison.id },
        `${s.nom}${s.dates ? ` (${dateCourte(s.dates.debut)} → ${dateCourte(s.dates.fin)})` : ""}${s === actuelle ? " — en cours" : ""}`)))));

  // Le nœud supplémentaire (étage 99) n'est pas un étage à part : c'est le 3e nœud de la difficulté Stellaire, qui
  // garde les deux nœuds de l'étage. Il n'apparaît donc pas dans la liste, seulement via « Stellaire ».
  const tous = saison.etages || saison.niveaux || [];
  const sup = mode.id !== "arbitrage" ? tous.find((e) => e.etage === 99) : null;
  const etages = sup ? tous.filter((e) => e.etage !== 99) : tous;
  const etage = etages.find((e) => e.id === etat.etage) || etages[etages.length - 1];
  const stellairePossible = !!(sup && etage && (sup.apres ? sup.apres === etage.id : etage === etages[etages.length - 1]));
  const stell = stellairePossible && etat.difficulteVue === "stellaire";
  if (etage) etat.etage = etage.id;
  sel.append(h("label", { class: "champ" }, h("span", { class: "champ-label" }, mode.id === "arbitrage" ? "Niveau" : "Étage"),
    h("select", { onchange: (e) => { etat.etage = Number(e.target.value); ctx.rafraichir(); } },
      etages.map((e) => h("option", { value: e.id, selected: e === etage }, e.nom)))));
  if (stellairePossible) sel.append(h("div", { class: "champ" }, h("span", { class: "champ-label" }, "Difficulté"),
    h("div", { class: "segment", role: "group", "aria-label": "Difficulté" }, ...["normal", "stellaire"].map((d) => h("button", {
      type: "button", "aria-selected": String((stell ? "stellaire" : "normal") === d),
      title: d === "stellaire" ? "Les 2 nœuds de l'étage + le nœud supplémentaire (3 équipes)" : "",
      onclick: () => { etat.difficulteVue = d; ctx.rafraichir(); },
    }, d === "normal" ? "Normale" : "Stellaire (3 nœuds)")))));

  const s = h("section", { class: "bloc" });
  if (saison.buff) s.append(blocBuff("Buff de la saison", saison.buff));
  if (saison.buffsAuChoix && saison.buffsAuChoix.length) {
    const listes = Array.isArray(saison.buffsAuChoix[0]) ? saison.buffsAuChoix : [saison.buffsAuChoix];
    listes.forEach((l, i) => s.append(h("h4", {}, listes.length > 1 ? `Buffs au choix (${i + 1})` : "Buffs au choix"), h("ul", { class: "liste-kit" }, l.map((b) => h("li", {}, h("b", {}, b.nom), " : ", b.texte)))));
  }
  if (saison.buffsSecondaires && saison.buffsSecondaires.length) s.append(h("h4", {}, "Effets secondaires"), h("ul", { class: "liste-kit" }, saison.buffsSecondaires.map((b) => h("li", {}, h("b", {}, b.nom), " : ", b.texte))));
  if (etage) {
    const niv = etage.niveau || ((etage.moities || [])[0] || {}).niveau;
    s.append(h("div", { class: "donnees-entete" },
      h("h3", {}, etage.nom),
      h("div", { class: "donnees-puces" },
        etage.cycles ? h("span", { class: "puce", title: "Limite de cycles pour l'étage" }, `⏱ ${etage.cycles} cycles max`) : null,
        etage.tours ? h("span", { class: "puce" }, `⏱ ${etage.tours} tours`) : null,
        etage.score ? h("span", { class: "puce", title: "Points à atteindre" }, `◎ ${nb(etage.score)} pts`) : null,
        niv ? h("span", { class: "puce" }, `Ennemis niv. ${niv}`) : null,
        etage.apres ? h("span", { class: "puce puce-or", title: "Se débloque après le dernier étage de la saison" }, "✦ Nœud supplémentaire") : null)));
    if ((etage.objectifs && etage.objectifs.length) || etage.objectifSpecial) {
      const lisible = (o) => String(o).replace(/Pas plus de 0 personnage à terre/, "Aucun personnage à terre");
      s.append(h("ul", { class: "donnees-objectifs", "aria-label": "Objectifs" },
        (etage.objectifs || []).map((o) => h("li", {}, h("span", { class: "obj-etoile", "aria-hidden": "true" }, "★"), lisible(o))),
        etage.objectifSpecial ? h("li", { class: "obj-special" }, h("span", { class: "obj-etoile", "aria-hidden": "true" }, "✦"), lisible(etage.objectifSpecial)) : null));
    }
    if (etage.buff && etage.buff.texte && etage.buff.texte !== (saison.buff && saison.buff.texte)) s.append(blocBuff("Effet de l'étage", etage.buff));
    for (const p of etage.particularites || []) s.append(blocBuff("Particularité", p));
    const moities = etage.moities || [{ faiblesses: etage.faiblesses, vagues: etage.vagues, niveau: etage.niveau }];
    s.append(h("div", { class: `donnees-moities${moities.length > 1 ? " deux" : ""}` },
      moities.map((m, i, l) => blocMoitie(l.length > 1 ? `Nœud ${i + 1}` : "Ennemis", m, ennemis))));
    if (stell) {
      // Difficulté Stellaire : les 2 nœuds ci-dessus restent, le nœud supplémentaire s'ajoute (3 équipes, réserve commune).
      s.append(h("h3", {}, `Nœud ${moities.length + 1} — nœud supplémentaire (Stellaire)`),
        h("div", { class: "donnees-puces" },
          sup.cycles ? h("span", { class: "puce", title: "Réserve de cycles de la difficulté Stellaire" }, `⏱ ${sup.cycles} cycles max (3 nœuds)`) : null,
          sup.score ? h("span", { class: "puce" }, `◎ ${nb(sup.score)} pts`) : null));
      if (sup.objectifs && sup.objectifs.length) s.append(h("ul", { class: "donnees-objectifs", "aria-label": "Objectifs Stellaire" },
        sup.objectifs.map((o) => h("li", {}, h("span", { class: "obj-etoile", "aria-hidden": "true" }, "★"), String(o)))));
      if (sup.buff && sup.buff.texte) s.append(blocBuff("Effet du nœud supplémentaire", sup.buff));
      for (const p of sup.particularites || []) s.append(blocBuff("Particularité", p));
      const ms = sup.moities || [{ faiblesses: sup.faiblesses, vagues: sup.vagues, niveau: sup.niveau }];
      s.append(h("div", { class: `donnees-moities${ms.length > 1 ? " deux" : ""}` },
        ms.map((m, i) => blocMoitie(`Nœud ${moities.length + 1 + i}`, m, ennemis))));
    }
    if (etage.difficile) {
      const d = etage.difficile;
      s.append(h("h3", {}, d.nom || "Difficulté supérieure"));
      if (d.cycles) s.append(h("p", { class: "aide" }, `${d.cycles} cycles${d.niveau ? ` · ennemis niv. ${d.niveau}` : ""}`));
      if (d.objectifs && d.objectifs.length) s.append(h("p", {}, h("b", {}, "Objectif : "), d.objectifs.join(" · ")));
      if (d.buffsAuChoix.length) s.append(h("h4", {}, "Buffs au choix"), h("ul", { class: "liste-kit" }, d.buffsAuChoix.map((b) => h("li", {}, h("b", {}, b.nom), " : ", b.texte))));
      for (const p of d.particularites) s.append(blocBuff("Particularité", p));
      s.append(blocMoitie("Ennemis", { vagues: d.vagues, niveau: d.niveau }, ennemis));
    }
  }
  corps.append(s);
  // La simulation suit la difficulté choisie en haut (3 équipes en Stellaire).
  if (etage && ctx.compte) corps.append(blocSimulation(ctx, mode.id, saison, etage, stellairePossible ? (stell ? "stellaire" : "normal") : null));
}

function blocBuff(titre, b) {
  return h("div", { class: "base-buff" }, h("h4", {}, `${titre} — ${b.nom}`), h("p", { class: "base-texte" }, b.texte));
}

function blocMoitie(titre, m, ennemis) {
  const f = (m.faiblesses || []).map((e) => imgElement(elemSite(e), "img-icone") || pastilleElement(elemSite(e)));
  return h("div", { class: "base-moitie" },
    h("h4", { class: "moitie-titre" }, h("span", {}, titre), f.length ? h("span", { class: "moitie-faibles", title: "Éléments conseillés par le jeu" }, h("small", {}, "Faiblesses conseillées"), f) : null),
    (m.vagues || []).map((v, i, l) => h("div", { class: "vague-jeu" },
      h("p", { class: "vague-titre" }, l.length > 1 ? `Vague ${i + 1}` : "Ennemis", h("span", {}, `${v.length} ennemi${v.length > 1 ? "s" : ""}`)),
      rangeeEnnemis(compter(v), ennemis),
      h("details", { class: "table-defile" }, h("summary", {}, "Statistiques détaillées"), tableEnnemis(compter(v), ennemis)))));
}

const COULEUR_ELEM = { phys: "#c9c9c9", fire: "#f06a3c", ice: "#7cd3f5", light: "#c77cf0", wind: "#5fd6a4", quantum: "#7a6cf0", imag: "#f2d15c" };
const RANG_BADGE = { Elite: "Élite", LittleBoss: "Boss", BigBoss: "Boss" };

/** Rangée d'ennemis façon écran d'informations du jeu : portrait, niveau, rang, Faiblesses, PV. */
export function rangeeEnnemis(liste, ennemis) {
  return h("div", { class: "rangee-ennemis" }, liste.map(([k, n]) => {
    const e = ennemis[k];
    if (!e) return null;
    const c1 = COULEUR_ELEM[e.faiblesses[0]] || "#8a8fb0";
    const c2 = COULEUR_ELEM[e.faiblesses[1]] || c1;
    const src = urlMonstre(e.icone);
    const silhouette = h("div", { class: "silhouette", style: `--c1:${c1};--c2:${c2}` }, (e.nom || "?").replace(/^[«\s"']+/, "").slice(0, 1));
    const portrait = h("div", { class: "portrait-ennemi" }, silhouette);
    if (src) {
      const im = h("img", { src, alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer", onload: () => silhouette.remove(), onerror: (ev) => ev.currentTarget.remove() });
      portrait.prepend(im);
    }
    const rang = RANG_BADGE[e.rang];
    return h("article", { class: `carte-ennemi${rang ? " carte-ennemi-" + (rang === "Boss" ? "boss" : "elite") : ""}` },
      portrait,
      h("span", { class: "niv-ennemi" }, `Niv. ${e.niveau}`),
      rang ? h("span", { class: "rang-ennemi" }, rang) : null,
      n > 1 ? h("span", { class: "nb-ennemi" }, `×${n}`) : null,
      h("p", { class: "nom-ennemi", title: e.nom }, e.nom),
      h("div", { class: "faibles-ennemi", title: "Faiblesses" }, e.faiblesses.map((x) => imgElement(elemSite(x), "img-icone") || pastilleElement(elemSite(x)))),
      h("div", { class: "pv-ennemi", title: `${nb(e.pv)} PV · robustesse ${nb(e.robustesse)}` },
        h("span", { class: "barre-pv" }), h("span", { class: "barre-rob", style: `width:${Math.min(100, e.robustesse / 3)}%` })),
      h("p", { class: "chiffres-ennemi" }, `${nb(e.pv)} PV`));
  }));
}

export function compter(v) {
  const m = new Map();
  for (const k of v) m.set(k, (m.get(k) || 0) + 1);
  return [...m.entries()];
}

export function tableEnnemis(liste, ennemis) {
  return h("table", { class: "table" },
    h("thead", {}, h("tr", {}, ["Ennemi", "PV", "ATQ", "DÉF", "VIT", "Robustesse", "Faiblesses", "RÉS", "RÉS effets"].map((t) => h("th", {}, t)))),
    h("tbody", {}, liste.map(([k, n]) => {
      const e = ennemis[k];
      if (!e) return h("tr", {}, h("td", { colspan: 9 }, k));
      const res = Object.entries(e.res).filter(([, v]) => v).map(([el, v]) => h("span", { class: "base-res" }, pastilleElement(elemSite(el)), ` ${Math.round(v * 100)} %`));
      return h("tr", {},
        h("td", {}, h("b", {}, e.nom), n > 1 ? ` ×${n}` : "", h("small", { class: "aide" }, ` ${RANGS[e.rang] || ""}`)),
        h("td", {}, nb(e.pv)), h("td", {}, nb(e.atq)), h("td", {}, nb(e.def)), h("td", { title: e.vitFixe ? "dont une VIT fixe du monstre ajoutée après les ratios de niveau (ordre d'application non documenté)" : "" }, nb(e.vit, 1), e.vitFixe ? h("small", { class: "aide" }, ` (dont ${e.vitFixe > 0 ? "+" : ""}${e.vitFixe})`) : null), h("td", {}, nb(e.robustesse)),
        h("td", {}, e.faiblesses.map((x) => pastilleElement(elemSite(x)))),
        h("td", {}, res), h("td", {}, `${Math.round(e.resEffets * 100)} %`));
    })));
}

function blocDonjons(liste, ennemis) {
  const types = [...new Set(liste.map((d) => d.type))];
  const t = types.includes(etat.donjon) ? etat.donjon : types[0];
  const sec = h("section", { class: "bloc" },
    h("div", { class: "options" }, types.map((x) => h("button", { type: "button", class: `btn btn-petit${x === t ? " btn-primaire" : ""}`, onclick: (e) => { etat.donjon = x; const v = e.target.closest(".base-corps"); v.replaceChildren(); v.append(blocDonjons(liste, ennemis)); } }, x))),
    h("p", { class: "aide" }, "Niveau d'équilibre maximum."));
  for (const d of liste.filter((x) => x.type === t)) {
    sec.append(h("details", {}, h("summary", {}, `${d.nom || d.id} · ${d.energie} énergie`, d.ennemisResume && d.ennemisResume.length ? h("small", { class: "aide" }, ` — ${d.ennemisResume.join(", ")}`) : null),
      d.effet ? h("p", { class: "base-texte" }, d.effet) : null,
      blocMoitie("Ennemis", d, ennemis)));
  }
  return sec;
}

/* ------------------------------ persos ------------------------------- */

function filtres(ctx, voies) {
  return h("div", { class: "options" },
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Recherche"),
      h("input", { type: "search", value: etat.filtre, placeholder: "nom…", oninput: (e) => { etat.filtre = e.target.value; clearTimeout(etat.t); etat.t = setTimeout(() => ctx.rafraichir(), 250); } })),
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Voie"),
      h("select", { onchange: (e) => { etat.voie = e.target.value; ctx.rafraichir(); } },
        h("option", { value: "" }, "toutes"), voies.map((v) => h("option", { value: v, selected: etat.voie === v }, VOIES[v] || v)))));
}

/** Le Pionnier : un perso par Voie et par genre (ID impair : Caelus, pair : Stelle). */
export function nomPerso(p) {
  if (!/\{NICKNAME\}/.test(p.nom)) return p.nom;
  return `${Number(p.id) % 2 ? "Pionnier" : "Pionnière"} (${VOIES[p.voie] || p.voie})`;
}
export const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const passe = (x) => (!etat.voie || x.voie === etat.voie || x.voie === VOIES[etat.voie]) && (!etat.filtre || norm(`${x.nom} ${x.nomEn} ${x.id && /\{NICKNAME\}/.test(x.nom) ? nomPerso(x) : ""}`).includes(norm(etat.filtre)) || repondA({ ...x, gameId: x.id }, etat.filtre));

async function rendrePersosJeu(ctx, corps) {
  const { persos } = await charger("data/reference/persos.json");
  vider(corps);
  const liste = Object.values(persos).filter((p) => !/\{NICKNAME\}/.test(p.nom) || true).sort((a, b) => b.rarete - a.rarete || trad(a.nom).localeCompare(trad(b.nom)));
  corps.append(h("section", { class: "bloc" }, filtres(ctx, Object.keys(VOIES)),
    h("p", { class: "aide" }, `${liste.length} persos dans le jeu. Tous ont un kit écrit à la main dans le simulateur ; l'onglet Compte permet de choisir leurs eidolons et leurs traces.`)));
  const grille = h("div", { class: "base-grille" });
  for (const p0 of liste.filter(passe)) {
    const fem = /\{NICKNAME\}/.test(p0.nom) ? Number(p0.id) % 2 === 0 : undefined;
    const g = (t) => genre(t, fem);
    const p = { ...p0, competences: p0.competences.map((x) => ({ ...x, nom: g(x.nom), texte: g(x.texte) })), eidolons: p0.eidolons.map((e) => ({ ...e, nom: g(e.nom), texte: g(e.texte) })) };
    const kit = KIT_PAR_ID_PUBLIC[p.id];
    grille.append(h("details", { class: "carte base-carte" },
      h("summary", {}, h("span", { class: `avatar avatar-petit ${rarete(p.rarete)}` }, imgPerso({ idJeu: p.id }, "icon", "avatar-img")), imgElement(ELEM_JEU[p.element]) || pastilleElement(ELEM_JEU[p.element]), " ", h("b", {}, nomPerso(p)), " ", etoiles(p.rarete),
        h("small", { class: "aide" }, ` ${VOIES[p.voie] || p.voie}`), kit && kitSimule(kit) ? h("span", { class: "badge badge-sim" }, "simulé") : null),
      h("p", { class: "aide" }, `Énergie ${p.energie ?? "spéciale"} · base niv. 80 : PV ${nb(p.base80.hp)}, ATQ ${nb(p.base80.atk)}, DÉF ${nb(p.base80.def)}, VIT ${p.base80.spd}, aggro ${p.base80.taunt}${kit ? ` · kit « ${NOM_KIT[kit] || kit} »` : ""}`),
      h("ul", { class: "liste-kit" }, p.competences.filter((x, i, l) => x.type !== "Maze" && l.findIndex((y) => y.texte === x.texte) === i)
        .map((x) => h("li", {}, h("b", {}, `${x.typeTexte || x.type} — ${x.nom}`), h("div", {}, x.texte)))),
      h("h4", {}, "Traces"), h("ul", { class: "liste-kit" }, Object.entries((TRACES_JEU[p.id] || {}).majeures || {}).map(([n, t]) =>
        h("li", {}, h("b", {}, `${{ 1: "A2", 2: "A4", 3: "A6", 4: "Spéciale" }[n]} — ${g(t.nom)}`), " : ", g(t.texte)))),
      h("p", { class: "aide" }, `Traces mineures : ${Object.entries(p.statsTraces || {}).map(([k, v]) => libelleMineure(k, v)).join(", ")}`),
      h("h4", {}, "Eidolons"), h("ul", { class: "liste-kit" }, p.eidolons.map((e) => h("li", {}, h("b", {}, `E${e.rang} ${e.nom}`), " : ", e.texte)))));
  }
  corps.append(grille);
}

/* ------------------------------- cônes ------------------------------- */

const NOMS_EFFETS = {
  cd: "DGT CRIT", cr: "CRIT", dmg: "DGT", atkAbs: "ATQ", spd: "VIT", heal: "soins", defIgn: "DÉF ignorée", resPen: "PÉN de RÉS",
  vuln: "DGT subis par les ennemis", elation: "Allégresse", brkPct: "effet de Rupture", energieDebut: "énergie au départ",
  equipeDmg: "DGT de l'équipe", equipeAtkPct: "ATQ de l'équipe", cdEquipe: "DGT CRIT de l'équipe", crEquipe: "CRIT de l'équipe",
  dmgUlt: "DGT d'ultime", dmgSkill: "DGT de compétence", dmgBasic: "DGT d'ATQ normale", dmgFua: "DGT d'ATQ de suivi", dmgDot: "DGT sur la durée",
  atkPct: "ATQ", hpPct: "PV", defPct: "DÉF", errPct: "RÉG", ehr: "chances d'app.", avance: "action avancée au départ",
  defIgnUlt: "DÉF ignorée (ultime)", defIgnSkill: "DÉF ignorée (compétence)", defIgnBasic: "DÉF ignorée (ATQ normale)", defIgnFua: "DÉF ignorée (suivi)",
  defIgnDot: "DÉF ignorée (DoT)", defIgnElation: "DÉF ignorée (comidégâts)", defIgnRupture: "DÉF ignorée (rupture)",
  cdParElation: "DGT CRIT par perso de l'Allégresse", cdSiAha: "DGT CRIT si Aha est là", equipeAtk: "ATQ de l'équipe", equipeCd: "DGT CRIT de l'équipe",
  cdMemo: "DGT CRIT du mnémesprit", dmgSiMemo: "DGT (mnémesprit présent)", memoIgnDef: "DÉF ignorée (mnémesprits)", energieEquipeDebut: "énergie de l'équipe au départ",
  dmgEquipeSurUlt: "DGT de l'équipe après l'ultime", avanceEquipeSurUlt: "action de l'équipe avancée à l'ultime", dmgAllieSuivant: "DGT du prochain allié",
  energieAttaque: "énergie par attaque", energieParCible: "énergie par cible touchée", vitEquipeSurUlt: "VIT de l'équipe à l'ultime",
  memeElementTous: "DGT des alliés du même type", dmgAllieMem: "DGT de l'allié soutenu", equipeDmgSiRmc: "DGT de l'équipe (Pionnier Souvenir)",
  addApresBasiqueCompetence: "DGT additionnels après une ATQ normale ou une compétence",
  addBasiqueApresCompetence: "DGT additionnels de l'ATQ normale après une compétence",
  aggroPct: "aggro",
  ancrage: "DGT CRIT avec un compagnon",
  ascension: "énergie de l'allié soutenu",
  atkApresFua: "ATQ après une ATQ de suivi",
  atkCumulAttaque: "ATQ par attaque lancée",
  atkCumulFua: "ATQ par coup d'ATQ de suivi",
  atkNormale: "ATQ avant une ATQ normale",
  avanceApresBasique: "action avancée après une ATQ normale",
  avanceApresUlt: "action avancée après l'ultime",
  boissonIgn: "DÉF ignorée (boisson)",
  encasAtk: "ATQ (boisson)",
  brkFeu: "effet de Rupture contre une cible faible au feu",
  brulureTouche: "DGT de la Brûlure posée quand le porteur est touché",
  cdApresUlt: "DGT CRIT après l'ultime",
  bouclierDonne: "boucliers accordés",
  soinRecu: "soins reçus",
  energieMortDot: "énergie par ennemi éliminé sous ses dégâts sur la durée",
  cdBouclierEquipe: "DGT CRIT de l'équipe sous bouclier",
  cdDeuxFaibles: "DGT CRIT après avoir touché deux cibles faibles",
  cdSiPv: "DGT CRIT si les PV max suffisent",
  crMemeVoie: "CRIT si un allié suit la même voie",
  crParPertePv: "CRIT par perte de PV",
  crPremiereAttaque: "CRIT jusqu'à la première attaque",
  defPvBas: "DÉF quand les PV sont bas",
  defUlt: "DÉF ajoutée à l'ultime",
  dgtSubis: "DGT subis",
  dmgApresUlt: "DGT après l'ultime",
  dmgElation: "comidégâts",
  dmgKhaslana: "DGT pendant Khaslana",
  dmgParDef: "DGT par tranche de 100 DÉF",
  dmgRupture: "DGT de rupture",
  dmgSkillApresUlt: "DGT de la compétence qui suit l'ultime",
  dmgUltApresFua: "DGT d'ultime après une ATQ de suivi",
  dotApresUlt: "DGT sur la durée après l'ultime",
  energieAllieTour: "énergie d'un allié au tour du porteur",
  energieAttaqueTouche: "énergie en attaquant ou en étant touché",
  energieCompetence: "énergie par compétence",
  energieDebutTourPvBas: "énergie au début du tour, PV bas",
  energieDefReduite: "énergie en touchant un ennemi à la DÉF réduite",
  energieEquipeCompetence: "énergie de l'équipe par compétence",
  energieRupture: "énergie quand un ennemi est en Rupture",
  energieRuptureFaite: "énergie par Rupture faite",
  energieVague: "énergie de l'équipe à chaque vague",
  envoutementVit: "VIT de l'équipe (Envoûtement)",
  envoutement: "DGT sur la durée subis par les ennemis (Envoûtement)",
  erosion: "DGT sur la durée d'Érosion",
  noctAtk: "ATQ (Nocturne)",
  noctErr: "RÉG (Nocturne)",
  noctDmg: "DGT (Nocturne)",
  panacheComp: "Panache par compétence",
  panacheUltSoi: "Panache à l'ultime",
  pcDebut: "point de compétence au départ",
  premierAtk: "ATQ du premier personnage",
  resEquipe: "RÉS de type de l'équipe",
  riviereDgt: "DGT avant d'être touché",
  riviereVit: "VIT avant d'être touché",
  soinBasique: "soin après une ATQ normale",
  soinDebutTourPvBas: "soin au début du tour, PV bas",
  soinEquipeBasComp: "soin de l'allié le plus bas après une compétence",
  soinRupture: "soin par Rupture",
  soinUlt: "soin à l'ultime",
  soinsUlt: "soins de l'ultime",
  spdPct: "VIT",
  tengoku: "DGT CRIT après trois points de compétence dépensés",
  vitParAttaque: "VIT par attaque",
  vulnDot: "DGT sur la durée subis par les ennemis",
  memeElement: "DGT des alliés du même type",
  duran: "DGT d'ATQ de suivi par cumul",
  duranCd: "DGT CRIT au maximum de cumuls",
};
const SANS_POURCENT = { has: (t) => /^(energie|panache|pcDebut|ascension$|spd$|vitEquipeSurUlt$)/.test(t) }; // valeurs en points

export function libelleEffet(e, s = 1) {
  const v = aS(e.v, s);
  if (!NOMS_EFFETS[e.t]) return "effet propre (voir le texte)";
  if (v === undefined || v === null) return NOMS_EFFETS[e.t];
  const pct = !SANS_POURCENT.has(e.t);
  const portee = e.equipe ? " (équipe)" : e.cible ? " (allié soutenu)" : "";
  const parE = e.parEnergie ? " par point d'énergie max" : "";
  return `${NOMS_EFFETS[e.t]}${portee} ${v >= 0 ? "+" : ""}${pct ? `${nb(v * 100, v < 0.01 ? 2 : 1)} %` : nb(v, 1)}${parE}`;
}

/** Ce que le simulateur ajoute pour un cône (S1 → S5), en phrases. */
export function effetsCone(cat) {
  return [...Object.entries(cat.stats || {}).map(([k, v]) => `${NOM_STAT_BASE[k] || k} +${(Array.isArray(v) ? v : [v]).map((x) => nb(x, 1)).join("/")}${k === "spd" ? "" : " %"} (panneau)`),
    ...(cat.effets || []).map((e) => `${libelleEffet(e, 1)}${Array.isArray(e.v) && e.v.length > 1 ? ` → S5 ${nb(aS(e.v, 5) * (SANS_POURCENT.has(e.t) ? 1 : 100), 1)}${SANS_POURCENT.has(e.t) ? "" : " %"}` : ""}`)];
}

async function rendreCones(ctx, corps) {
  const { cones } = await charger("data/reference/cones.json");
  vider(corps);
  const liste = Object.values(cones).sort((a, b) => b.rarete - a.rarete || trad(a.nom).localeCompare(trad(b.nom)));
  corps.append(h("section", { class: "bloc" }, filtres(ctx, Object.keys(VOIES)),
    h("p", { class: "aide" }, `${liste.length} cônes. « simulé ✓ » : effet vérifié à la main ; « simulé ≈ » : effet chiffré lu dans le texte du jeu, conditions supposées remplies.`)));
  const grille = h("div", { class: "base-grille" });
  for (const c of liste.filter(passe)) {
    const cat = CONES.find((x) => x.idJeu === c.id);
    const verifie = cat && !cat.auto;
    const jeu = CONES_JEU[c.id];
    const effets = cat ? cat.effets || [] : [];
    grille.append(h("details", { class: "carte base-carte" },
      h("summary", {}, imgCone(c.id, "icon", "base-cone-img"), h("b", {}, c.nom), " ", etoiles(c.rarete), imgVoie(VOIES[c.voie] || c.voie), h("small", { class: "aide" }, ` ${VOIES[c.voie] || c.voie}`),
        cat ? h("span", { class: "badge badge-sim", title: verifie ? "effet vérifié à la main (sources en bas du catalogue)" : "effet relu à la main contre le texte du jeu" }, verifie ? "simulé ✓" : "simulé ✓ relu") : null),
      h("p", { class: "aide" }, `${c.nomEn} · base niv. 80 : PV ${nb(c.base80.hp)}, ATQ ${nb(c.base80.atk)}, DÉF ${nb(c.base80.def)}`),
      h("p", {}, h("b", {}, c.passif)),
      h("ol", { class: "liste-kit" }, c.textes.map((t, i) => h("li", {}, h("small", { class: "aide" }, `S${i + 1} `), genre(t)))),
      cat ? h("p", { class: "aide" }, "Dans la simulation (S1 → S5) : ",
        [...Object.entries(cat.stats || {}).map(([k, v]) => `${NOM_STAT_BASE[k] || k} +${(Array.isArray(v) ? v : [v]).map((x) => nb(x, 1)).join("/")}${k === "spd" ? "" : " %"} (panneau)`),
          ...effets.map((e) => `${libelleEffet(e, 1)}${Array.isArray(e.v) && e.v.length > 1 ? ` → S5 ${nb(aS(e.v, 5) * (SANS_POURCENT.has(e.t) ? 1 : 100), 1)}${SANS_POURCENT.has(e.t) ? "" : " %"}` : ""}`)].join(" · ") || "rien de chiffrable (voir le texte)",
        cat.approx ? h("span", {}, ` — ${cat.approx}`) : null) : null));
  }
  corps.append(grille);
}

/* -------------------------------- sets -------------------------------- */

/** Effets simulés d'un ensemble de reliques, en une phrase (vide si rien de chiffrable). */
export function effetsSet(id) {
  const cat = [...CAVERNES, ...PLANAIRES].find((x) => x.idJeu === id);
  const effetsSim = cat ? [...((TYPES_2P[cat.deux] || {}).effets || []), ...((cat.quatre && cat.quatre.effets) || []), ...(cat.effets || [])] : [];
  return effetsSim.filter((e) => e.v !== undefined).map((e) => `${e.piece ? `${e.piece}p ` : ""}${libelleEffet(e)}${e.spdMin ? ` si VIT ≥ ${e.spdMin}` : ""}${e.crMin ? ` si CRIT ≥ ${e.crMin} %` : ""}${e.ehrMin ? ` si chances d'app. ≥ ${e.ehrMin} %` : ""}${e.elationMin ? ` si Allégresse ≥ ${e.elationMin} %` : ""}${e.resMin ? ` si RÉS ≥ ${e.resMin} %` : ""}`).join(" · ");
}

async function rendreSets(ctx, corps) {
  const { sets } = await charger("data/reference/sets.json");
  vider(corps);
  const liste = Object.values(sets).sort((a, b) => a.planaire - b.planaire || trad(a.nom).localeCompare(trad(b.nom)));
  corps.append(h("section", { class: "bloc" },
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Recherche"),
      h("input", { type: "search", value: etat.filtre, oninput: (e) => { etat.filtre = e.target.value; clearTimeout(etat.t); etat.t = setTimeout(() => ctx.rafraichir(), 250); } })),
    h("p", { class: "aide" }, `${liste.filter((s) => !s.planaire).length} sets de caverne, ${liste.filter((s) => s.planaire).length} ornements planaires.`)));
  const grille = h("div", { class: "base-grille" });
  for (const s of liste.filter((x) => !etat.filtre || norm(`${x.nom} ${x.nomEn}`).includes(norm(etat.filtre)))) {
    const cat = [...CAVERNES, ...PLANAIRES].find((x) => x.idJeu === s.id);
    const verifie = cat && !cat.auto;
    const jeu = SETS_JEU[s.id];
    grille.append(h("details", { class: "carte base-carte" },
      h("summary", {}, imgSet(s.id, "base-set-img"), h("b", {}, genre(s.nom)), h("small", { class: "aide" }, s.planaire ? " ornement planaire" : " caverne"),
        cat ? h("span", { class: "badge badge-sim" }, verifie ? "simulé ✓" : "simulé ✓ relu") : null),
      h("p", { class: "aide" }, s.nomEn),
      h("ul", { class: "liste-kit" }, s.textes.map((t, i) => h("li", {}, h("b", {}, s.planaire ? "2p " : i ? "4p " : "2p "), genre(t)))),
      h("p", { class: "aide" }, "Dans la simulation (en plus du panneau) : ", effetsSet(s.id) || (cat && cat.aide) || "rien de chiffrable (voir le texte)")));
  }
  corps.append(grille);
}
