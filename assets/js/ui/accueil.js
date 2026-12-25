/**
 * accueil.js — page d'accueil (les quatre modes de jeu) et page de chaque mode.
 *
 * Accueil : ce que fait le site, l'équipe du joueur en grande illustration et UN bouton (la saison qui finit le plus tôt),
 * puis les quatre modes sur une rangée, le plus urgent en premier. Saison en cours et dates : data/modes/index.json (données du jeu 4.7).
 *
 * Page d'un mode : en-tête du mode, puis ses sous-onglets. Pour les Fantômes de l'apocalypse
 * (le mode simulé) : Saison, Équipes, Palier, Top 3, Runs ; pour les autres : Saison.
 */

import { h, vider, nb } from "../core/dom.js";
import { charger, rendreSaison } from "./base.js";
import { rendreEquipes } from "./equipes.js";
import { rendrePalier } from "./palier.js";
import { rendreTop3 } from "./top3.js";
import { rendreRuns } from "./runs.js";
import { rendreSalle } from "./salle.js";
import { imgPerso } from "./images.js";

/** Emblèmes originaux (traits dorés), un par mode. */
const EMBLEMES = {
  chaos: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="27" stroke="currentColor" stroke-width="2"/><path d="M32 8 L36 28 L56 32 L36 36 L32 56 L28 36 L8 32 L28 28 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M15 15 L49 49 M49 15 L15 49" stroke="currentColor" stroke-width="1" opacity="0.5"/></svg>',
  fiction: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M32 18 C24 12 14 12 8 14 V50 C14 48 24 48 32 54 C40 48 50 48 56 50 V14 C50 12 40 12 32 18 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M32 18 V54" stroke="currentColor" stroke-width="2"/><path d="M14 22 C19 21 24 22 27 24 M14 30 C19 29 24 30 27 32 M37 24 C40 22 45 21 50 22 M37 32 C40 30 45 29 50 30" stroke="currentColor" stroke-width="1.5" opacity="0.6" stroke-linecap="round"/></svg>',
  ombre: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="18" stroke="currentColor" stroke-width="2"/><path d="M40 16 A18 18 0 1 0 40 48 A14 14 0 1 1 40 16 Z" fill="currentColor" opacity="0.85"/><path d="M32 4 V10 M32 54 V60 M4 32 H10 M54 32 H60 M12 12 L16 16 M48 48 L52 52 M52 12 L48 16 M16 48 L12 52" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.6"/></svg>',
  arbitrage: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M32 6 V16 M27 11 H37" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M22 22 C22 17 42 17 42 22 L39 42 H25 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M22 46 H42 L45 52 H19 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16 58 H48" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M50 40 C50 34 56 34 57 38 C58 41 55 42 55 45 H58 V50 H48 C47 46 49 44 50 40 Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" opacity="0.7"/><path d="M10 44 a3 3 0 1 1 6 0 a3 3 0 1 1 -6 0 M9 50 H17 L16 47 H10 Z" stroke="currentColor" stroke-width="1.5" opacity="0.7"/></svg>',
};

/** Les modes, dans l'ordre de l'accueil. `id` = clé de data/modes/index.json. */
export const MODES = [
  { id: "chaos", nom: "Salle de l'oubli", lieu: "Mémoire du chaos · Xianzhou · Belobog", resume: "Mémoire du chaos (12 étages, 2 équipes) et les mémoires de Xianzhou et de Belobog" },
  { id: "fiction", nom: "Fiction pure", lieu: "Trésors de lumière", resume: "4 niveaux · 2 équipes · score par vagues d'ennemis" },
  { id: "ombre", nom: "Fantômes de l'apocalypse", lieu: "Trésors de lumière", resume: "4 niveaux · 2 nœuds · score contre un boss", simule: true },
  { id: "arbitrage", nom: "Arbitrage d'anomalie", lieu: "Défi ultime", resume: "3 Cavaliers puis le Roi en échec · ennemis niv. 95 à 100", boss: true },
];

export function emblemeMode(id, classe = "embleme") {
  const s = h("span", { class: `${classe} embleme-jeu` });
  // Insigne officiel du mode (spriteoutput/challengetierce, challengepeak) ; dessin doré de repli si l'image manque.
  s.append(h("img", { src: `assets/img/icones/mode-${id}.webp`, alt: "", decoding: "async",
    onerror: (e) => { s.classList.remove("embleme-jeu"); s.innerHTML = EMBLEMES[id] || ""; } }));
  return s;
}

/** Saison en cours d'un mode (dates du jeu, heure du serveur Europe = UTC+1). */
function dateServeur(d) {
  return new Date(`${d.replace(" ", "T")}+01:00`);
}
function saisonEnCours(m) {
  const maintenant = new Date();
  const avecDates = (m.saisons || []).filter((s) => s.dates);
  return avecDates.find((s) => dateServeur(s.dates.debut) <= maintenant && maintenant < dateServeur(s.dates.fin))
    || (m.saisons || []).slice(-1)[0] || null;
}
function resteJusqua(fin) {
  const ms = dateServeur(fin) - new Date();
  if (ms <= 0) return "terminée";
  const j = Math.floor(ms / 864e5);
  const hres = Math.floor((ms % 864e5) / 36e5);
  return j > 0 ? `${j} j ${hres} h` : `${hres} h`;
}

/* --------------------------------- accueil --------------------------------- */

/** Résultat du compte pour la saison : étoiles en jeu (import HoYoLAB), sinon meilleure simulation ; null si rien. */
function bilanMode(ctx, mode, s) {
  const { jeu = {}, meilleures = {} } = ctx.compte.data || {};
  const pre = `${mode.id}|${s && s.id}|`;
  const de = (o) => Object.entries(o).filter(([k, v]) => k.startsWith(pre) && v);
  const enJeu = de(jeu);
  if (enJeu.length) {
    const n = enJeu.reduce((t, [, v]) => t + (v.etoiles || 0) + (v.extra || 0), 0);
    return { valeur: `${n} ★`, texte: "gagnées en jeu" };
  }
  const sims = de(meilleures).map(([, v]) => v).sort((a, b) => (b.etoiles || 0) - (a.etoiles || 0));
  return sims.length ? { valeur: `${sims[0].etoiles} / ${sims[0].max} ★`, texte: "meilleure simulation" } : null;
}

/** Équipes du joueur pour la saison : [{ membres, titre }] ; meilleure simulation, sinon équipes jouées en jeu (import HoYoLAB). */
function equipesMode(ctx, mode, s) {
  const { jeu = {}, meilleures = {} } = ctx.compte.data || {};
  const pre = `${mode.id}|${s && s.id}|`;
  const dernier = (o, bon) => Object.entries(o).filter(([k, v]) => k.startsWith(pre) && v && bon(v)).map(([, v]) => v).pop();
  const P = ctx.compte.personnages || {};
  const parId = (id) => Object.values(P).find((p) => String(p.gameId) === String(id));
  const mot = (v) => (Number.isFinite(v.points) && v.points > 0 ? `${nb(v.points)} points` : Number.isFinite(v.cycles) ? `${nb(v.cycles)} cycle${v.cycles > 1 ? "s" : ""}` : "");
  const run = dernier(jeu, (v) => v.noeuds && v.noeuds.length);
  if (run) return run.noeuds.map((n, k) => ({ membres: n.ids.map(parId).filter(Boolean), titre: `Nœud ${k + 1}`, score: n.score ? `${nb(n.score)} points` : k === 0 ? mot(run) : "", source: "jouée en jeu" }));
  const sim = dernier(meilleures, (v) => v.equipes);
  return sim ? sim.equipes.map((e, k) => ({ membres: e.map((id) => P[id]).filter(Boolean), titre: `Nœud ${k + 1}`, score: k === 0 ? mot(sim) : "", source: "simulée" })) : [];
}

/** Équipe de la vitrine quand le compte est vide : simple exemple, sans aucun résultat affiché. */
const EXEMPLE = [[1408, "Phaénon"], [1313, "Dimanche"], [1309, "Robin"], [1414, "Dan Heng • Permansor Terrae"]].map(([gameId, nom]) => ({ gameId, nom }));

/** Petite silhouette de train au bout du filet des modes. */
function train() {
  const s = h("span", { class: "train", "aria-hidden": "true" });
  s.innerHTML = '<svg viewBox="0 0 120 20" width="120" height="20"><path fill="currentColor" fill-rule="evenodd" d="M0 17 14 8Q19 4 27 4H60V16H4ZM62 4H116Q120 4 120 8V16H62ZM24 7 20 11H32V7ZM36 7H42V11H36ZM46 7H52V11H46ZM67 7H73V11H67ZM77 7H83V11H77ZM87 7H93V11H87ZM97 7H103V11H97ZM107 7H113V11H107Z"/><path stroke="currentColor" stroke-width="1.5" d="M0 19H120"/></svg>';
  return s;
}

export function rendreAccueil(ctx, vue) {
  const zone = h("section", { class: "accueil" });
  vue.append(zone);
  let index = { modes: [] }, decors = {}, affiches = {};
  const remplir = () => {
    // Ordre de la ligne : la saison qui finit le plus tôt est le premier arrêt, et c'est elle qu'ouvre le grand bouton.
    const l = MODES.map((m) => ({ m, s: saisonEnCours(index.modes.find((x) => x.id === m.id) || {}) }));
    const fin = ({ s }) => (s && s.dates && dateServeur(s.dates.fin) > new Date() ? dateServeur(s.dates.fin).getTime() : Infinity);
    l.sort((a, b) => fin(a) - fin(b));
    for (const x of l) x.equipes = equipesMode(ctx, x.m, x.s);
    const [tete] = l;
    const montree = l.find((x) => x.equipes.some((e) => e.membres.length === 4));
    const eq = montree ? montree.equipes.find((e) => e.membres.length === 4) : { membres: EXEMPLE };
    const aller = (m) => () => ctx.aller(`mode-${m.id}`);
    const decor = ({ m, s }) => {
      const d = decors[m.id];
      return d && ((s && d[s.id]) || Object.values(d).filter((x) => typeof x === "string").pop());
    };
    const carte = (x) => {
      const { m, s } = x;
      const b = bilanMode(ctx, m, s), boss = ((affiches[m.id] || {})[s && s.id] || [])[0];
      // Gepard, Cocolia, Bronya (Monster_1004…) : décor de Belobog fourni par le joueur, sans personnage au centre.
      const url = m.id === "fiction" && boss && /^Monster_1004/.test(boss.image) ? "assets/img/decors/belobog.webp" : decor(x);
      return h("button", { type: "button", class: "mode-carte", dataset: { mode: m.id }, onclick: aller(m) },
        // Un seul ennemi par carte : l'illustration du Roi se suffit, et celles de la Fiction pure (un personnage au centre) sont cadrées sur leur bord droit, vide.
        h("span", { class: `mode-scene${/ChallengeThemeBg/.test(url || "") ? " mode-scene-decor" : ""}`, style: url ? `background-image:url("${url}")` : null },
          boss && !/Arbitrage_\d/.test(url || "") ? h("img", { src: `assets/img/ennemis-hd/${boss.image}.webp`, alt: "", title: boss.nom, decoding: "async",
            onerror: (e) => { e.target.onerror = null; e.target.src = `assets/img/ennemis/${boss.image}.webp`; } }) : null),
        emblemeMode(m.id, "mode-logo"),
        h("span", { class: "mode-infos" },
          h("b", {}, m.nom),
          h("span", {}, Number.isFinite(fin(x)) ? `Encore ${resteJusqua(s.dates.fin).replace(/(\d+) j .*/, (_, j) => `${j} jour${j > 1 ? "s" : ""}`)}` : s ? s.nom : ""),
          b ? h("span", { class: "mode-bilan" }, b.valeur) : null));
    };
    vider(zone).append(
      h("header", { class: "heros" },
        h("img", { class: "heros-scene", src: "assets/img/accueil-nuit.webp", alt: "Bronya, le Pionnier, Himeko et Dan Heng devant l'Express astral", decoding: "async", fetchpriority: "high" }),
        h("div", { class: "heros-texte" },
          h("p", { class: "heros-jeu" }, "Honkai: Star Rail"),
          h("h1", {}, "Ta meilleure équipe"),
          h("p", {}, "Notre outil reprend les règles de chaque mode, trouve ta meilleure équipe pour chaque étage et rejoue le combat 100 fois."),
          h("button", { type: "button", class: "btn-hero", onclick: aller(tete.m) }, "Trouver mon équipe", h("span", { class: "fleche", "aria-hidden": "true" }, "→")))),
      h("section", { class: "modes" }, h("h2", {}, "Modes de jeu", train()), h("div", { class: "modes-rangee" }, ...l.map(carte)), h("div", { class: "voie", "aria-hidden": "true" }, h("i"), h("i"), h("i"))));
  };
  remplir();
  for (const [url, f] of [["data/modes/index.json", (d) => { index = d; }], ["data/decors.json", (d) => { decors = d; }], ["data/affiches.json", (d) => { affiches = d; }]]) {
    charger(url).then((d) => { f(d); remplir(); }).catch(() => {});
  }
}

/* ------------------------------- page d'un mode ------------------------------- */

const SOUS_ONGLETS_OMBRE = {
  salle: { titre: "Étages", rendre: (ctx, corps) => rendreSalle(ctx, corps, "ombre") },
  saison: { titre: "Saison", rendre: (ctx, corps) => rendreSaison(ctx, corps, "ombre") },
  equipes: { titre: "Équipes", rendre: rendreEquipes },
  palier: { titre: "Palier", rendre: rendrePalier },
  top3: { titre: "Top 3", rendre: rendreTop3 },
  runs: { titre: "Runs", rendre: rendreRuns },
};

export function rendreMode(ctx, vue, id) {
  const m = MODES.find((x) => x.id === id) || MODES[2];
  const sous = m.simule ? SOUS_ONGLETS_OMBRE
    : m.id === "chaos" ? { salle: { titre: "Étages", rendre: (c, corps) => rendreSalle(c, corps, "chaos") }, saison: { titre: "Données", rendre: (c, corps) => rendreSaison(c, corps, m.id) } }
    : m.id === "arbitrage" ? { salle: { titre: "Échiquier", rendre: (c, corps) => rendreSalle(c, corps, "arbitrage") }, saison: { titre: "Données", rendre: (c, corps) => rendreSaison(c, corps, m.id) } }
    : m.id === "fiction" ? { salle: { titre: "Étages", rendre: (c, corps) => rendreSalle(c, corps, "fiction") }, saison: { titre: "Données", rendre: (c, corps) => rendreSaison(c, corps, m.id) } }
    : { saison: { titre: "Saison", rendre: (c, corps) => rendreSaison(c, corps, m.id) } };
  const actif = sous[ctx.sous] ? ctx.sous : m.simule ? "salle" : ["chaos", "fiction", "arbitrage"].includes(m.id) ? "salle" : "saison";
  const lateral = h("nav", { class: "modes-lateral", "aria-label": "Modes de jeu" }, MODES.map((x) =>
    h("button", { type: "button", "aria-current": x.id === m.id ? "page" : "false", onclick: () => ctx.aller(`mode-${x.id}`) }, emblemeMode(x.id, "embleme embleme-petit"), h("span", {}, x.nom))));
  const entete = h("nav", { class: "sous-onglets", "aria-label": `Sections — ${m.nom}` },
    Object.entries(sous).map(([k, o]) => h("button", { type: "button", "aria-current": k === actif ? "page" : "false", onclick: () => ctx.aller(`mode-${m.id}`, { sous: k }) }, o.titre)));
  const corps = h("div", { class: "corps-mode" });
  vue.append(h("div", { class: "mode-page" }, lateral, h("div", { class: "mode-principal" }, entete, corps)));
  sous[actif].rendre(ctx, corps);
}
