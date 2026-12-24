/**
 * accueil.js — page d'accueil (les quatre modes de jeu) et page de chaque mode.
 *
 * Accueil : ce que fait le site, une grande illustration et UN bouton (la saison qui finit le plus tôt), puis les
 * quatre modes, le plus urgent en grand. Saison en cours et dates : data/modes/index.json (données du jeu 4.7).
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

/** Ce que le compte sait du mode : meilleur total des Fantômes de l'apocalypse. */
function statutMode(ctx, mode) {
  if (mode.id !== "ombre") return mode.resume;
  const { compte } = ctx;
  const n1 = compte.meilleurScore(1);
  const n2 = compte.meilleurScore(2);
  if (!Number.isFinite(n1) || !Number.isFinite(n2)) return "Nœud 2 simulé · " + mode.resume;
  const objectif = (compte.data.palier && compte.data.palier.objectifTotal) || 6600;
  return `Meilleur total ${nb(n1 + n2)}${n1 + n2 >= objectif ? " ✓" : ` / ${nb(objectif)}`} · Nœud 2 simulé`;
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

/** Réseau d'étoiles de l'Express : trait fin derrière la vitrine (dessin original). */
const RESEAU = '<svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" aria-hidden="true"><g stroke-width="1.5"><circle cx="905" cy="330" r="150"/><circle cx="905" cy="330" r="262"/><circle cx="905" cy="330" r="392"/><circle cx="905" cy="330" r="540" stroke-dasharray="3 12"/><path d="M-20 610 L250 610 L430 430 L700 430 L905 225 L1220 225"/><path d="M-20 90 L330 90 L520 280 L760 280 L1010 530 L1220 530"/><path d="M610 -20 L610 170 L810 370 L810 720"/></g><g fill="currentColor" stroke="none"><circle cx="250" cy="610" r="7"/><circle cx="700" cy="430" r="7"/><circle cx="330" cy="90" r="7"/><circle cx="1010" cy="530" r="7"/><circle cx="610" cy="170" r="7"/></g></svg>';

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
    const reseau = h("div", { class: "vitrine-reseau" });
    reseau.innerHTML = RESEAU;

    const arret = (x, i) => {
      const { m, s } = x;
      const b = bilanMode(ctx, m, s), url = decor(x), boss = ((affiches[m.id] || {})[s && s.id] || []).slice(0, i === 0 ? 3 : 2);
      const reste = Number.isFinite(fin(x)) ? resteJusqua(s.dates.fin).split(" ").slice(0, 2) : null;
      return h("button", { type: "button", class: `arret arret-${i + 1}`, onclick: aller(m) },
        h("span", { class: "arret-scene", style: url ? `background-image:url("${url}")` : null },
          ...boss.map((e) => h("img", { src: `assets/img/ennemis/${e.image}.webp`, alt: e.nom, title: e.nom, loading: "lazy", decoding: "async" }))),
        h("span", { class: "arret-infos" },
          h("span", { class: "arret-noms" }, h("b", {}, m.nom), h("span", {}, s ? s.nom : m.resume)),
          reste ? h("span", { class: "arret-reste" }, h("b", {}, reste[0]), h("span", {}, reste[1] === "j" ? "jours restants" : "heures restantes")) : null,
          x.equipes.length ? h("span", { class: "arret-equipes" }, ...x.equipes.slice(0, 3).map((e) => h("span", { title: `${e.titre}, équipe ${e.source}` }, ...e.membres.map((p) => imgPerso(p, "icon", ""))))) : h("span", { class: "arret-equipes arret-vide" }, m.resume),
          b ? h("span", { class: "arret-bilan" }, h("b", {}, b.valeur), ` ${b.texte}`) : null));
    };

    vider(zone).append(
      h("header", { class: "vitrine" },
        reseau,
        h("div", { class: "vitrine-texte" },
          h("h1", {}, "Ta meilleure équipe"),
          h("p", {}, "Choisis un étage de Star Rail. Le site essaie tes personnages, garde la meilleure équipe et rejoue le combat 100 fois."),
          h("button", { type: "button", class: "btn-hero", onclick: aller(tete.m) }, "Trouver mon équipe")),
        h("div", { class: "vitrine-equipe" },
          h("div", { class: "panneaux" }, ...eq.membres.map((p, i) => h("figure", { class: "panneau", style: `--i:${i}` },
            h("span", { class: "panneau-fond" }), imgPerso(p, "preview", ""), h("figcaption", {}, String(p.nom).split(" • ")[0])))),
          montree ? h("p", { class: "vitrine-legende" }, eq.score ? h("b", {}, eq.score) : null, ` ${montree.m.nom}, ${eq.titre.toLowerCase()} · équipe ${eq.source}`) : null)),
      h("h2", { class: "trajet-titre" }, "Prochains arrêts"),
      h("div", { class: "trajet" }, ...l.map(arret)));
  };
  remplir();
  for (const [url, f] of [["data/modes/index.json", (d) => { index = d; }], ["data/decors.json", (d) => { decors = d; }], ["data/affiches.json", (d) => { affiches = d; }]]) {
    charger(url).then((d) => { f(d); remplir(); }).catch(() => {});
  }
}

/* ------------------------------- page d'un mode ------------------------------- */

const SOUS_ONGLETS_OMBRE = {
  salle: { titre: "Fantômes", rendre: (ctx, corps) => rendreSalle(ctx, corps, "ombre") },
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
  const entete = h("section", { class: "entete-mode" },
    h("button", { type: "button", class: "lien-retour", onclick: () => ctx.aller("accueil") }, "‹ Modes"),
    emblemeMode(m.id, "embleme embleme-petit"),
    h("div", {},
      h("h2", {}, m.nom),
      h("p", { class: "aide" }, statutMode(ctx, m))),
    h("nav", { class: "sous-onglets", "aria-label": `Sections — ${m.nom}` },
      Object.entries(sous).map(([k, o]) => h("button", { type: "button", "aria-current": k === actif ? "page" : "false", onclick: () => ctx.aller(`mode-${m.id}`, { sous: k }) }, o.titre))));
  const corps = h("div", { class: "corps-mode" });
  vue.append(entete, corps);
  sous[actif].rendre(ctx, corps);
}
