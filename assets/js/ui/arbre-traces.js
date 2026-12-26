/**
 * arbre-traces.js — écrans « Traces » et « Eidolons » dessinés comme dans le jeu.
 *
 * Traces : l'emblème de la voie au centre, les compétences en couronne autour (niveau x/max),
 * les traces majeures plus loin et les traces mineures sur l'orbite extérieure, reliées à ce
 * dont elles dépendent (forme lue dans data/reference/arbres.json, tools/extraire_arbres.py).
 * Toucher une trace la coche ou la décoche (même règle que la liste) ; toucher une compétence
 * affiche son texte et son niveau.
 * Eidolons : six éclats en losange taillés dans l'illustration du perso, numérotés 1 à 6.
 */

import { h, vider } from "../core/dom.js";
import { urlJeu, urlVoie } from "./images.js";
import { libelleMineure } from "./commun.js";
import { regleTraces } from "./persos.js";
import { TRACES_JEU } from "../domain/sim/traces-jeu.js";
import { competencesNiveaux, NIVEAU_MAX_COMP } from "../domain/sim/eidolons.js";

let arbres = null;
export function chargerArbres() {
  if (!arbres) arbres = fetch("data/reference/arbres.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return arbres;
}

const NOMS = { Normal: "ATQ normale", BPSkill: "Compétence", Ultra: "Ultime", Talent: "Talent", Maze: "Technique", ElationDamage: "Comicompétence", MemospriteSkill: "Compétence de mnémesprit", MemospriteTalent: "Talent de mnémesprit" };
const R_COMP = 19, R_MAJ = 31, R_MIN = 43;
const pos = (r, deg) => [50 + r * Math.sin((deg * Math.PI) / 180), 50 - r * Math.cos((deg * Math.PI) / 180)];
const imgJeu = (chemin, cls = "") => h("img", { class: cls, src: urlJeu(chemin), alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer", onerror: (e) => (e.currentTarget.style.visibility = "hidden") });

/** Positions (en % du carré) de chaque point de l'arbre, à partir de sa forme. */
export function disposer(pts) {
  const par = new Map(pts.map((p) => [p.a, p]));
  const enfants = (a) => pts.filter((p) => p.g === "m" && p.pre === a);
  const ordre = (p) => {
    const e = enfants(p.a);
    return e.length >= 2 ? [...ordre(e[0]), p, ...e.slice(1).flatMap(ordre)] : [p, ...e.flatMap(ordre)];
  };
  const xy = {};
  // couronne des compétences : la technique en bas, ATQ / compétence à gauche, ultime / talent à droite
  const comp = pts.filter((p) => p.g === "s" || (p.g === "M" && p.k === "4"));
  const base = [1, 2, 5, 3, 4].filter((a) => par.has(a) && comp.includes(par.get(a)));
  const extras = comp.filter((p) => !base.includes(p.a)).map((p) => p.a);
  const seq = [...extras.filter((_, i) => i % 2 === 0).reverse(), ...base, ...extras.filter((_, i) => i % 2 === 1)];
  seq.forEach((a, i) => (xy[a] = pos(R_COMP, 180 - (i - (seq.length - 1) / 2) * (360 / seq.length))));
  // branches de l'orbite : traces majeures 1-3 puis mineures sans prérequis
  const majeures = pts.filter((p) => p.g === "M" && p.k !== "4").sort((a, b) => a.a - b.a);
  const racines = pts.filter((p) => p.g === "m" && !p.pre);
  const branches = [...racines.filter((_, i) => i % 2 === 1).map((r) => ({ r, liste: ordre(r) })),
    ...majeures.map((m) => ({ m, liste: enfants(m.a).flatMap(ordre) })),
    ...racines.filter((_, i) => i % 2 === 0).map((r) => ({ r, liste: ordre(r) }))];
  const total = branches.reduce((s, b) => s + Math.max(1, b.liste.length) + 1, 0) || 1;
  const pas = 360 / total;
  let i = 0;
  for (const b of branches) {
    b.angles = b.liste.map((_, j) => (i + j) * pas);
    // une seule chaîne : la trace majeure se place dans l'axe de sa première trace mineure
    b.centre = b.m && enfants(b.m.a).length === 1 ? i * pas : (i + (Math.max(1, b.liste.length) - 1) / 2) * pas;
    i += Math.max(1, b.liste.length) + 1;
  }
  const milieu = branches.find((b) => b.m && b.m.k === "2") || branches[0];
  const rot = milieu ? -milieu.centre : 0;
  for (const b of branches) {
    b.liste.forEach((p, j) => (xy[p.a] = pos(R_MIN, b.angles[j] + rot)));
    if (b.m) xy[b.m.a] = pos(R_MAJ, b.centre + rot);
  }
  return xy;
}

/** Écran Traces. `etat.choix` garde le point affiché ; `apres()` est appelé après chaque changement. */
export function arbreTraces({ p, id, perso, pts, g, etat, apres }) {
  const tj = TRACES_JEU[id] || {};
  const regle = regleTraces(p, id);
  const xy = disposer(pts);
  const comps = (perso && perso.competences) || [];
  const typeDe = (pt) => (comps.find((c) => (pt.sk || []).includes(String(c.id))) || {}).type;
  const niv = competencesNiveaux(id);
  const cleDe = (pt) => (pt.g === "M" ? pt.k : pt.g === "m" ? "m" + pt.k : null);
  const actif = (pt) => (pt.g === "s" ? (typeDe(pt) === "Maze" ? p.technique !== false : true) : regle.actif(cleDe(pt)));
  const niveau = (pt) => {
    const t = typeDe(pt);
    const max = pt.max || NIVEAU_MAX_COMP[t] || 1;
    const v = p.niveauxComp && Number.isFinite(p.niveauxComp[t]) ? p.niveauxComp[t] : max;
    const c = niv.find((x) => x.type === t);
    const bonus = c && c.e && (p.eidolon || 0) >= c.e ? c.n || 0 : 0;
    return { t, v: Math.min(v, max), max, bonus };
  };

  // liens : prérequis → trace, et chaque trace majeure vers l'emblème
  const traits = [];
  for (const pt of pts) {
    const de = pt.pre ? xy[pt.pre] : pt.g === "M" && pt.k !== "4" ? pos(9, Math.atan2(xy[pt.a][0] - 50, 50 - xy[pt.a][1]) * 180 / Math.PI) : null;
    if (!de || !xy[pt.a]) continue;
    const allume = actif(pt) && (!pt.pre || actif(pts.find((x) => x.a === pt.pre)));
    traits.push(`<line x1="${de[0]}" y1="${de[1]}" x2="${xy[pt.a][0]}" y2="${xy[pt.a][1]}" class="${allume ? "on" : ""}${pt.pre ? "" : " vers-centre"}"/>`);
  }
  const svg = h("div", { class: "arbre-svg", "aria-hidden": "true" });
  svg.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">
    <circle cx="50" cy="50" r="${R_MIN}" class="orbite"/><circle cx="50" cy="50" r="${R_MAJ}" class="orbite fine"/><circle cx="50" cy="50" r="${R_COMP}" class="orbite fine"/>
    ${traits.join("")}</svg>`;

  const scene = h("div", { class: "arbre-scene" },
    h("div", { class: "arbre-fond", style: { backgroundImage: `url("${urlJeu(`image/character_portrait/${id}.png`)}")` } }),
    svg,
    h("div", { class: "arbre-embleme" }, urlVoie(perso && perso.voie) ? h("img", { src: urlVoie(perso.voie), alt: "", referrerpolicy: "no-referrer", onerror: (e) => e.currentTarget.remove() }) : null));

  const detail = h("div", { class: "arbre-detail", "aria-live": "polite" });
  const montrer = (pt) => {
    etat.choix = pt.a;
    for (const b of scene.querySelectorAll(".arbre-noeud")) b.classList.toggle("choisi", Number(b.dataset.a) === pt.a);
    vider(detail).append(...ficheDetail(pt));
  };
  const ficheDetail = (pt) => {
    const ico = imgJeu(pt.i, "detail-icone");
    if (pt.g === "s") {
      const n = niveau(pt);
      const liees = comps.filter((c) => (pt.sk || []).includes(String(c.id)));
      const enTete = h("div", { class: "detail-tete" }, ico, h("div", {}, h("small", {}, NOMS[n.t] || n.t || "Compétence"), h("b", {}, liees[0] ? g(liees[0].nom) : "")));
      let ctrl = null;
      if (n.t === "Maze") {
        ctrl = h("label", { class: "interrupteur" }, h("input", { type: "checkbox", checked: p.technique !== false, onchange: (e) => { p.technique = e.target.checked; apres(); } }), " Lancée avant chaque combat simulé");
      } else if (n.max > 1) {
        const sel = h("select", { "aria-label": `Niveau ${NOMS[n.t] || ""}` }, Array.from({ length: n.max }, (_, i) => h("option", { value: i + 1, selected: i + 1 === n.v }, `Niv. ${i + 1}${n.bonus ? ` (+${n.bonus} → ${i + 1 + n.bonus})` : ""}`)));
        sel.addEventListener("change", () => { p.niveauxComp = { ...(p.niveauxComp || {}), [n.t]: Number(sel.value) }; apres(); });
        ctrl = h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Niveau (sans bonus d'eidolon)"), sel);
      }
      return [enTete, ctrl, ...liees.slice(0, 4).map((c) => h("p", {}, liees.length > 1 ? h("b", {}, g(c.nom) + " : ") : null, g(c.texte || "")))];
    }
    const k = cleDe(pt);
    const on = regle.actif(k);
    const bouton = h("button", { type: "button", class: `btn${on ? "" : " primaire"}`, onclick: () => basculer(pt) }, on ? "Retirer cette trace" : "Débloquer cette trace");
    if (pt.g === "M") {
      const t = (tj.majeures || {})[pt.k] || {};
      return [h("div", { class: "detail-tete" }, ico, h("div", {}, h("small", {}, `Trace majeure ${{ 1: "A2", 2: "A4", 3: "A6", 4: "spéciale" }[pt.k]}${on ? " · débloquée" : " · verrouillée"}`), h("b", {}, g(t.nom || "")))),
        h("p", {}, g(t.texte || "")), bouton];
    }
    const n = (tj.noeuds || []).find((x) => x.cle === pt.k);
    const lib = n ? Object.entries(n.stats).map(([s, v]) => libelleMineure(s, v)).join(", ") : "";
    return [h("div", { class: "detail-tete" }, ico, h("div", {}, h("small", {}, `Trace mineure${on ? " · débloquée" : " · verrouillée"}`), h("b", {}, lib))),
      n ? h("p", { class: "aide" }, n.niveau ? `Demande le niveau ${n.niveau}.` : n.ascension ? `Demande l'élévation ${n.ascension}.` : "") : null, bouton];
  };
  const basculer = (pt) => {
    const k = cleDe(pt);
    if (!k) return;
    if (regle.actif(k)) regle.decocher(k); else regle.cocher(k);
    etat.choix = pt.a;
    apres();
  };

  for (const pt of pts) {
    if (!xy[pt.a]) continue;
    const [x, y] = xy[pt.a];
    const on = actif(pt);
    const genre = pt.g === "s" ? (pt.k === "4" ? "majeure" : "comp") : pt.g === "M" ? "majeure" : "mineure";
    const n = pt.g === "s" ? niveau(pt) : null;
    const b = h("button", {
      type: "button", class: `arbre-noeud ${genre}${on ? " on" : ""}${etat.choix === pt.a ? " choisi" : ""}`, "data-a": pt.a,
      style: { left: `${x}%`, top: `${y}%` }, "aria-pressed": pt.g === "s" ? null : String(on),
      title: pt.g === "s" ? NOMS[n.t] || "" : pt.g === "M" ? ((tj.majeures || {})[pt.k] || {}).nom || "" : "",
      onclick: () => (pt.g === "s" ? montrer(pt) : basculer(pt)),
    }, h("span", { class: "noeud-cercle" }, imgJeu(pt.i)),
    n ? h("span", { class: "noeud-niveau" }, `${n.v + n.bonus}`, h("small", {}, `/${n.max}`)) : null);
    scene.append(b);
  }
  const choix = pts.find((x) => x.a === etat.choix) || pts.find((x) => x.a === 1) || pts[0];
  if (choix) montrer(choix);
  const nbMin = pts.filter((x) => x.g === "m").length;
  const nbMinOn = pts.filter((x) => x.g === "m" && actif(x)).length;
  const nbMaj = pts.filter((x) => x.g === "M").length;
  const nbMajOn = pts.filter((x) => x.g === "M" && actif(x)).length;
  return h("div", { class: "arbre-traces" },
    h("div", { class: "arbre-resume" }, h("span", { class: "puce" }, `Majeures ${nbMajOn}/${nbMaj}`), h("span", { class: "puce" }, `Mineures ${nbMinOn}/${nbMin}`),
      h("span", { class: "aide" }, "Touche une trace pour la débloquer ou la retirer, une compétence pour son niveau.")),
    h("div", { class: "arbre-cadre" }, scene, detail));
}

let imgsEido = null;
/** Persos dont on a les vraies illustrations d'éclats (tools/extraire_eidolons.py). */
export function chargerImgsEidolons() {
  if (!imgsEido) imgsEido = fetch("data/eidolons-img.json").then((r) => (r.ok ? r.json() : [])).then((l) => new Set(l.map(String))).catch(() => new Set());
  return imgsEido;
}
let exEido = null;
/** Eidolons d'affinité « Ex » (jeu 4.7) : data/reference/ex-eidolons.json (tools/extraire_ex.py). */
export function chargerEx() {
  if (!exEido) exEido = fetch("data/reference/ex-eidolons.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return exEido;
}

/**
 * Écran Eidolons : les six éclats du jeu (illustration propre à chaque eidolon, forme d'éclat
 * comprise), en zigzag comme en jeu ; à défaut, un losange taillé dans le portrait, centré sur le
 * visage. Toucher l'éclat k règle le rang (re-toucher le rang actuel le retire). Les persos qui ont
 * un eidolon d'affinité (Ex) ont un 7e éclat qui se coche à part.
 */
export function eclatsEidolons({ p, id, perso, g, apres, vrais, ex, surEx = null }) {
  const r = p.eidolon ?? 0;
  const portrait = urlJeu(`image/character_portrait/${id}.png`);
  const eids = (perso && perso.eidolons) || [];
  const eclat = ({ cle, on, titre, num, nom, img, pos, clic, cls = "" }) => h("button", {
    type: "button", class: `eclat ${cls}${on ? " on" : ""}${img ? " vrai" : ""}`, "aria-pressed": String(on), title: titre, onclick: clic, "data-k": cle,
  }, img
    ? h("span", { class: "eclat-vrai" }, h("img", { src: img, alt: "", loading: "lazy", decoding: "async" }), on ? null : h("span", { class: "eclat-verrou" }, "🔒"))
    : h("span", { class: "eclat-losange" }, h("span", { class: "eclat-art", style: { backgroundImage: `url("${portrait}")`, backgroundPosition: pos } }), on ? null : h("span", { class: "eclat-verrou" }, "🔒")),
  h("span", { class: "eclat-num" }, num),
  h("span", { class: "eclat-nom" }, nom));
  // sans illustration : six cadrages autour du visage (haut du portrait, centré)
  const POS = ["38% 14%", "62% 14%", "50% 24%", "34% 30%", "66% 30%", "50% 8%"];
  const liste = [1, 2, 3, 4, 5, 6].map((k) => {
    const e = eids.find((x) => x.rang === k) || {};
    return eclat({ cle: k, on: k <= r, titre: `E${k}${e.nom ? " — " + g(e.nom) : ""}`, num: String(k), nom: e.nom ? g(e.nom) : `E${k}`,
      img: vrais && vrais.has(String(id)) ? `assets/img/eidolons/${id}_${k}.webp` : null, pos: POS[k - 1],
      clic: () => { p.eidolon = k <= r ? k - 1 : k; apres(); } });
  });
  if (ex) liste.push(eclat({ cle: "ex", on: p.exEidolon === true, titre: `Eidolon d'affinité — ${ex.nom}`, num: "Ex", nom: ex.nom, pos: "50% 18%", cls: "ex",
    clic: () => { p.exEidolon = !(p.exEidolon === true); p.exMaj = new Date().toISOString(); if (surEx) surEx(); apres(); } }));
  return h("div", { class: `eclats${ex ? " avec-ex" : ""}`, role: "group", "aria-label": "Rang d'eidolon" }, liste);
}
