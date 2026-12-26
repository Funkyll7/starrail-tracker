/**
 * salle.js — Salle de l'oubli (Forgotten Hall), présentée comme dans le jeu :
 *   - à gauche : Mémoire du chaos (saison en cours ou ancienne), Mémoire de Xianzhou, Mémoire de Belobog ;
 *   - en haut (Mémoire du chaos) : menu déroulant des saisons, façon menus du jeu ;
 *   - au centre : les cristaux des étages, numérotés, avec leurs étoiles (celles visées par ta
 *     dernière simulation de l'étage), cliquables ;
 *   - clic sur un cristal : fiche de l'étage comme en jeu (effet, objectifs, configuration des
 *     équipes avec la tête de l'élite / du boss de chaque moitié, Types recommandés, 4 places).
 *     Tu peux y placer tes persos et simuler ces équipes, ou lancer la recherche des meilleures.
 */
import { h, vider, toast } from "../core/dom.js";
import { charger } from "./base.js";
import { ELEMENTS } from "./commun.js";
import { imgPerso, imgElement, urlMonstre } from "./images.js";
import { persosPourCalcul, selectStats } from "./scenario.js";
import { blocSimulation, resultatSim, equipementEquipe, niveauAideAha } from "./simmode.js";
import { cleNiveau, perfDeResultat, meilleureQue } from "../domain/performances.js";
import { moitiesDe, objectifsDe, objectifsEtage, simulerMoitie } from "../domain/sim/modes.js";
import { equipePourSim, niveauSim } from "../domain/sim/profils.js";
import { t as trad, LOCALE } from "../core/langue.js";

/** Les deux écrans façon jeu : Salle de l'oubli (cristaux) et Fiction pure (oiseaux de papier). */
const MODES_JEU = {
  chaos: {
    fichier: "chaos.json", lieu: "Salle de l'oubli", forme: "cristal",
    sections: [
      { id: "chaos", nom: "Mémoire du chaos", icone: "✦", saisons: true },
      { id: "xianzhou", nom: "Mémoire de Xianzhou", icone: "❖", saison: 900, lieu: "Xianzhou Luofu" },
      { id: "belobog", nom: "Mémoire de Belobog", icone: "❄", saison: 100, lieu: "Belobog" },
    ],
  },
  fiction: {
    fichier: "fiction.json", lieu: "Fiction pure", forme: "oiseau",
    sections: [
      { id: "fiction", nom: "Fiction pure", icone: "✔", saisons: true, aide: "Les 4 étages de la saison (6 semaines)." },
    ],
  },
};
MODES_JEU.ombre = {
  fichier: "ombre.json", lieu: "Fantômes de l'apocalypse", forme: "ombre",
  sections: [{ id: "ombre", nom: "Fantômes de l'apocalypse", saisons: true }],
};
MODES_JEU.arbitrage = {
  fichier: "arbitrage.json", lieu: "Arbitrage d'anomalie", forme: "arbitrage",
  sections: [{ id: "arbitrage", nom: "Arbitrage d'anomalie", saisons: true }],
};
let MODE = "chaos";
let MEMOIRES = MODES_JEU.chaos.sections;
/* Dessins originaux (SVG) inspirés de chaque écran du jeu. */
const SVG_CRISTAL = [
  '<svg viewBox="0 0 80 130" aria-hidden="true"><polygon points="30,0 70,18 80,58 56,130 18,112 0,50" fill="#2b5fd6"/><polygon points="30,0 46,52 0,50" fill="#cfe6ff"/><polygon points="30,0 70,18 46,52" fill="#86bdff"/><polygon points="70,18 80,58 46,52" fill="#3f7ef0"/><polygon points="0,50 46,52 18,112" fill="#5f9df7"/><polygon points="46,52 80,58 56,130" fill="#173c9e"/><polygon points="46,52 56,130 18,112" fill="#2a63d9"/><polyline points="30,0 46,52 56,130" stroke="#e9f4ff" stroke-width="1" fill="none" opacity=".6"/></svg>',
  '<svg viewBox="0 0 80 130" aria-hidden="true"><polygon points="22,0 80,10 70,80 40,130 6,96 0,30" fill="#2459c9"/><polygon points="22,0 80,10 44,48" fill="#b8dbff"/><polygon points="22,0 44,48 0,30" fill="#e6f2ff"/><polygon points="80,10 70,80 44,48" fill="#3b78ea"/><polygon points="0,30 44,48 6,96" fill="#6aa8f8"/><polygon points="44,48 70,80 40,130" fill="#12318a"/><polygon points="44,48 40,130 6,96" fill="#2d67dd"/></svg>',
  '<svg viewBox="0 0 80 130" aria-hidden="true"><polygon points="40,0 76,34 66,130 18,120 0,60 12,14" fill="#2a5fd2"/><polygon points="40,0 12,14 34,58" fill="#dcedff"/><polygon points="40,0 76,34 34,58" fill="#8fc3ff"/><polygon points="12,14 0,60 34,58" fill="#5c9bf6"/><polygon points="76,34 66,130 34,58" fill="#1a40a3"/><polygon points="0,60 34,58 18,120" fill="#3f80ee"/><polygon points="34,58 66,130 18,120" fill="#2558cc"/></svg>',
];
const SVG_OISEAU = '<svg viewBox="0 0 140 100" aria-hidden="true"><polygon points="0,58 48,46 70,62 30,74" fill="#efe9df"/><polygon points="48,46 64,0 76,44 70,62" fill="#ffffff"/><polygon points="64,0 76,44 86,40" fill="#d8cfc2"/><polygon points="76,44 140,20 96,60 70,62" fill="#f6f1ea"/><polygon points="96,60 140,20 118,70" fill="#c9bfb1"/><polygon points="70,62 96,60 104,100 82,84" fill="#e5ddd1"/><polygon points="30,74 70,62 82,84 52,86" fill="#d9cfc2"/><polygon points="0,58 8,52 20,56" fill="#c4553a"/><polyline points="48,46 70,62 96,60" stroke="#c4553a" stroke-width="3" fill="none"/><polyline points="20,64 50,58 74,70" stroke="#c4553a" stroke-width="2" fill="none" opacity=".8"/><circle cx="14" cy="56" r="1.6" fill="#2a2a2a"/></svg>';
const SVG_CAVALIER = '<svg viewBox="0 0 100 150" aria-hidden="true"><ellipse cx="50" cy="142" rx="40" ry="7" fill="#0d0d12"/><path d="M14 140 L86 140 L80 124 L20 124 Z" fill="#26262e"/><path d="M24 124 L76 124 L70 112 L30 112 Z" fill="#31313a"/><path d="M34 112 C30 92 26 78 34 62 C24 58 18 50 22 40 L30 26 L26 6 L40 20 L50 14 L60 20 L74 6 L70 26 L78 40 C82 52 76 60 66 62 C74 78 70 92 66 112 Z" fill="#2c2c35"/><path d="M50 14 L60 20 L74 6 L70 26 L78 40 C82 52 76 60 66 62 C74 78 70 92 66 112 L50 112 Z" fill="#3a3a45"/><path d="M34 42 L44 46 L40 50 Z" fill="#ff3030"/><path d="M66 42 L56 46 L60 50 Z" fill="#ff3030"/><path d="M34 42 L44 46 L40 50 Z M66 42 L56 46 L60 50 Z" fill="none" stroke="#ff7070" stroke-width=".6"/></svg>';
const SVG_ROI = '<svg viewBox="0 0 120 150" aria-hidden="true"><ellipse cx="60" cy="142" rx="50" ry="8" fill="#0d0d12"/><path d="M16 140 L104 140 L96 120 L24 120 Z" fill="#23243a"/><path d="M30 120 L90 120 L84 104 L36 104 Z" fill="#2e3050"/><path d="M40 104 C36 80 34 64 44 52 L76 52 C86 64 84 80 80 104 Z" fill="#2a2c48"/><circle cx="60" cy="40" r="16" fill="#cfe0ff"/><circle cx="60" cy="40" r="30" fill="url(#halo)"/><defs><radialGradient id="halo"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#7fa8ff" stop-opacity="0"/></radialGradient></defs></svg>';
const SVG_CAGE = '<svg viewBox="0 0 120 160" aria-hidden="true"><path d="M60 4 C56 4 54 10 58 12" stroke="#d8cbb8" stroke-width="2" fill="none"/><path d="M14 44 L60 16 L106 44 Z" fill="#c4553a"/><path d="M10 44 L110 44 L104 52 L16 52 Z" fill="#e9e1d4"/><rect x="18" y="52" width="84" height="88" fill="rgba(255,190,90,.35)"/><g stroke="#efe6d8" stroke-width="3">' + [24, 38, 52, 66, 80, 94].map((x) => `<line x1="${x}" y1="52" x2="${x}" y2="140"/>`).join("") + '</g><path d="M12 140 L108 140 L102 152 L18 152 Z" fill="#c4553a"/><circle cx="60" cy="98" r="18" fill="#ffd28a" opacity=".9"/></svg>';

/** Fond tiré du jeu (data/decors.json, tools/extraire_decors.py), assombri pour la lisibilité. */
function fondJeu(D, saisonId, voile = "rgba(4,8,24,.25), rgba(4,8,24,.55)") {
  const url = D.decors && D.decors[MODE] && D.decors[MODE][saisonId];
  return url ? `background-image: linear-gradient(180deg, ${voile}), url("${url}"); background-size: cover; background-position: center;` : "";
}
function iconeJeu(D, cle, cls = "icone-jeu") {
  const url = D.decors && D.decors.icones && D.decors.icones[cle];
  return url ? h("img", { class: cls, src: url, alt: "", loading: "lazy" }) : null;
}

/** Figure officielle détourée (cristal, oiseau, cavalier), sinon le dessin SVG de repli. */
let FIGURES = null;
function figure(cle, html, cls) {
  const url = FIGURES && FIGURES[cle];
  if (!url) return svg(html, cls);
  return h("span", { class: `${cls} figure-jeu figure-${cle}`, "aria-hidden": "true" }, h("img", { src: url, alt: "", loading: "lazy", decoding: "async" }));
}

function svg(html, cls) {
  const sp = h("span", { class: cls, "aria-hidden": "true" });
  sp.innerHTML = html; // chaînes constantes du site
  return sp;
}

const RANG = { BigBoss: 3, LittleBoss: 2, Elite: 1 };
const ELEM_SITE = (e) => (e === "light" ? "lightning" : e);

const ETATS = {};
let etat = null;

const maintenant = () => new Date().toISOString().replace("T", " ");
const date = (d) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const cleEtage = (saison, etage) => `${saison.id}|${etage.id}`;
const numEtage = (e) => e.etage ?? Number((/Niv\. ?(\d+)/.exec(e.nom || "") || [])[1] || e.id);

async function donnees() {
  const [chaos, ennemis, decors] = await Promise.all([charger(`data/modes/${MODES_JEU[MODE].fichier}`), charger("data/modes/ennemis.json"), charger("data/decors.json").catch(() => null)]);
  FIGURES = { ...(decors && decors.figures), roi: "assets/img/icones/roi.webp" };
  return { chaos, ennemis, decors };
}

/** modeId : « chaos » (Salle de l'oubli) ou « fiction » (Fiction pure). */
export async function rendreSalle(ctx, corps, modeId = "chaos") {
  MODE = modeId;
  MEMOIRES = MODES_JEU[MODE].sections;
  etat = ETATS[MODE] ||= { memoire: MEMOIRES[0].id, saison: null, etage: null, menu: false, equipes: {}, res: {}, place: null };
  vider(corps).append(h("p", { class: "aide" }, "Chargement…"));
  let D;
  try {
    D = await donnees();
  } catch (e) {
    vider(corps).append(h("p", { class: "alerte" }, `Impossible de charger les données : ${e.message}`));
    return;
  }
  dessiner(ctx, corps, D);
}

function saisonsChaos(chaos) {
  return chaos.filter((s) => s.dates).sort((a, b) => b.dates.debut.localeCompare(a.dates.debut));
}

function saisonCourante(D) {
  const m = MEMOIRES.find((x) => x.id === etat.memoire);
  if (m.saison) return D.chaos.find((s) => s.id === m.saison);
  if (!m.saisons) return null;
  const liste = saisonsChaos(D.chaos);
  const t = maintenant();
  return liste.find((s) => s.id === etat.saison) || liste.find((s) => s.dates.debut <= t && t < s.dates.fin) || liste[0];
}

function dessiner(ctx, corps, D) {
  COMPTE = ctx.compte || null;
  if (!vueJeu()) return dessinerListe(ctx, corps, D);
  if (MODE === "ombre") return dessinerOmbre(ctx, corps, D);
  if (MODE === "arbitrage") return dessinerArbitrage(ctx, corps, D);
  const redessiner = () => dessiner(ctx, corps, D);
  const saison = saisonCourante(D);
  const m = MEMOIRES.find((x) => x.id === etat.memoire);
  if (m.saisons) etat.saison = saison.id;
  const etages = (saison.etages || []).filter((e) => e.etage !== 99).sort((a, b) => numEtage(a) - numEtage(b));

  const nav = h("nav", { class: "salle-nav", "aria-label": "Mémoires" }, MEMOIRES.map((x) =>
    h("button", { type: "button", class: "salle-nav-btn", "aria-current": x.id === etat.memoire ? "page" : "false", title: x.nom,
      onclick: () => { etat.memoire = x.id; etat.etage = null; etat.menu = false; redessiner(); } },
      h("span", { class: "salle-nav-icone", "aria-hidden": "true" }, iconeJeu(D, x.id === "stellaire" ? "fiction" : x.id) || x.icone),
      h("span", { class: "salle-nav-nom" }, x.nom))));
  // Une seule mémoire (Fiction pure) : la bulle répéterait le nom du mode, on la masque.
  if (MEMOIRES.length < 2) nav.hidden = true;

  const total = etages.reduce((t, e) => t + etoilesEtage(saison, e).filter(Boolean).length, 0);
  const entete = h("div", { class: "salle-entete" },
    h("p", { class: "salle-surtitre" }, MODES_JEU[MODE].lieu === m.nom ? m.nom : `${MODES_JEU[MODE].lieu} · ${m.nom}`),
    h("h2", { class: "salle-titre" }, saison.nom),
    m.lieu ? h("span", { class: "salle-lieu" }, m.lieu) : saison.dates ? h("span", { class: "salle-lieu" }, `${date(saison.dates.debut)} → ${date(saison.dates.fin)}`) : null,
    m.saisons ? menuSaisons(D, saison, redessiner) : null,
    m.aide ? h("p", { class: "aide salle-aide" }, m.aide) : null);

  const chemin = h("div", { class: `salle-chemin chemin-${MODES_JEU[MODE].forme}` }, etages.map((e, i) => cristal(saison, e, i, () => { etat.etage = e.id; redessiner(); })));
  ajusterTailleCristaux(chemin, etages.length, MODES_JEU[MODE].forme === "oiseau" ? 168 : 124);
  // Mémoires permanentes (Xianzhou, Belobog) : HoYoLAB ne les donne pas → un clic pour tout marquer terminé.
  const toutes3 = m.saison && ctx.compte ? h("button", { type: "button", class: "btn btn-mini", onclick: () => {
    ctx.compte.enregistrerEtoilesJeu(etages.map((e) => ({ cle: cleNiveau(MODE, saison.id, e.id), val: { etoiles: 3, extra: 0, date: new Date().toISOString().slice(0, 10), source: "manuel" } })));
    redessiner();
  } }, "Tout marquer 3★ en jeu") : null;
  const bas = h("div", { class: "salle-bas" }, h("span", { class: "salle-total" }, "✦ ", String(total), h("small", {}, `/${etages.length * 3}`)), toutes3,
    h("span", { class: "aide" }, COMPTE && COMPTE.data.jeu && Object.keys(COMPTE.data.jeu).some((k) => k.startsWith(`${MODE}|${saison.id}|`))
      ? "Étoiles : celles obtenues en jeu (import HoYoLAB ou réglées dans la fiche)." : "Étoiles : celles visées par ta dernière simulation (importe tes étoiles en jeu dans Lier HoYoLAB, ou règle-les dans la fiche)."));

  const decor = MODE === "fiction"
    ? [h("span", { class: "pf-planete", "aria-hidden": "true" }), svg(SVG_CAGE, "pf-cage")]
    : [h("span", { class: "moc-tunnel", "aria-hidden": "true" })];
  const fond = m.saison ? fondJeu(D, m.saison) : fondJeu(D, saison.id, MODE === "fiction" ? "rgba(10,6,4,.15), rgba(10,6,4,.6)" : undefined);
  const scene = h("section", { class: `salle salle-${MODE}${fond ? " avec-fond" : ""}`, style: fond }, ...(fond ? [] : decor), nav, h("div", { class: "salle-centre" }, entete, chemin, bas));
  vider(corps).append(scene, boutonVue(redessiner));
  const etage = etages.find((e) => e.id === etat.etage);
  if (etage) corps.append(fiche(ctx, D, saison, etage, redessiner));
}

const NOM_MODE = { chaos: "Salle de l'oubli", fiction: "Fiction pure", ombre: "Fantômes de l'apocalypse", arbitrage: "Arbitrage d'anomalie" };
/** Deux présentations : liste des étages avec la fiche à côté (par défaut), ou l'écran façon jeu (cristaux, oiseaux, échiquier). */
const CLE_VUE = "srt.vue-modes";
/** Mémoire du chaos et Fiction pure : cristaux et oiseaux sont déjà dans l'écran principal, pas de seconde vue. */
const enScene = () => MODE === "chaos" || MODE === "fiction";
const vueJeu = () => { if (enScene()) return false; try { return localStorage.getItem(CLE_VUE) === "jeu"; } catch { return false; } };
function boutonVue(redessiner) {
  return h("button", { type: "button", class: "lien-vue", onclick: () => { const jeu = vueJeu(); try { localStorage.setItem(CLE_VUE, jeu ? "liste" : "jeu"); } catch { /* rien */ } etat.etage = null; redessiner(); } },
    vueJeu() ? "Revenir à la liste des étages" : "Voir l'écran façon jeu");
}

/** Les 3 Cavaliers d'une saison d'Arbitrage se jouent ensemble : 3 équipes différentes, une seule fiche. */
function groupeCavaliers(saison) {
  const cav = (saison.niveaux || []).filter((n) => !n.boss);
  return cav.length < 2 ? null : {
    id: `${saison.id}-cavaliers`, nom: "Les 3 Cavaliers", cavaliers: cav, niveau: cav[0].niveau, objectifs: [],
    particularites: cav.flatMap((c) => (c.particularites || []).map((x) => ({ ...x, nom: `${c.nom} — ${x.nom}` }))),
  };
}

/** Liste des étages à gauche, étage choisi à droite (ennemis, faiblesses, objectifs, un seul bouton), résultats en dessous. */
function dessinerListe(ctx, corps, D) {
  const redessiner = () => dessiner(ctx, corps, D);
  const arb = MODE === "arbitrage";
  const m = MEMOIRES.find((x) => x.id === etat.memoire) || MEMOIRES[0];
  const saison = arb ? (() => { const l = D.chaos.slice().sort((a, b) => b.id - a.id); return l.find((s) => s.id === etat.saison) || l[0]; })() : saisonCourante(D);
  if (arb || m.saisons) etat.saison = saison.id;
  const roi = arb && (saison.niveaux || []).find((n) => n.boss);
  const cavaliers = arb && groupeCavaliers(saison);
  const etages = arb ? [cavaliers, roi].filter(Boolean) : (saison.etages || []).filter((e) => e.etage !== 99).sort((a, b) => numEtage(a) - numEtage(b));
  const etage = etages.find((e) => e.id === etat.vu) || etages[etages.length - 1];
  if (!etage) { vider(corps).append(h("p", { class: "vide" }, "Aucun étage connu pour cette saison.")); return; }
  const stellaire = !arb && aStellaireEtage(saison, etage);
  const stell = stellaire && !!etat.stellaire;
  const diff = stell ? "stellaire" : "normal";
  const nomDe = (e) => (e.cavaliers ? "Les 3 Cavaliers" : e.boss ? "Le Roi" : `Étage ${numEtage(e)}`);

  const etoilesDuRail = (e) => {
    if (e.cavaliers) { const n = e.cavaliers.reduce((t, c) => t + etoilesEtage(saison, c).filter(Boolean).length, 0); return [h("span", { class: "rail-total" }, `${n} / ${e.cavaliers.length * 3}`)]; }
    const l = etoilesEtage(saison, e).map((x) => h("span", { class: x ? "on" : "off" }, "✦"));
    if (!arb && aStellaireEtage(saison, e)) l.push(h("span", { class: `etoile4 ${(etoilesJeu(saison, e) || {}).extra > 0 || (etat.res[cleEtage(saison, e) + "|s"] || {}).etoiles?.[3] ? "on" : "off"}`, title: "4e étoile (Stellaire)" }, etoileStellaire()));
    return l;
  };
  const n = etages.length, hauteur = (i) => Math.sin(i * 1.3 + 0.6); // même vague que le chemin tracé derrière
  const rail = enScene() ? h("nav", { class: `scene-chemin scene-${MODES_JEU[MODE].forme}`, "aria-label": "Étages", style: `--n:${n}` },
    svg(`<svg viewBox="0 0 ${n} 2" preserveAspectRatio="none"><polyline points="${etages.map((e, i) => `${i + 0.5},${(1 + hauteur(i)).toFixed(3)}`).join(" ")}"/></svg>`, "scene-trace"),
    etages.map((e, i) => {
      const forme = MODES_JEU[MODE].forme, et = etoilesEtage(saison, e).filter(Boolean).length;
      return h("button", { type: "button", class: `scene-etage forme-${i % 3}${et ? "" : " vide"}`, style: `--y:${hauteur(i).toFixed(3)};--i:${i}`,
        "aria-current": e === etage ? "true" : "false", "aria-label": `${nomDe(e)}, ${et} étoile${et > 1 ? "s" : ""}`, onclick: () => { etat.vu = e.id; redessiner(); } },
        figure(forme, forme === "oiseau" ? SVG_OISEAU : SVG_CRISTAL[i % 3], "scene-forme"),
        h("b", {}, String(numEtage(e)).padStart(2, "0")), h("span", { class: "cristal-etoiles" }, ...etoilesDuRail(e)));
    })) : h("nav", { class: `rail-etages${etages.length < 5 ? " rail-court" : ""}`, "aria-label": "Étages" }, etages.map((e) =>
    h("button", { type: "button", "aria-current": e === etage ? "true" : "false", "aria-label": nomDe(e), onclick: () => { etat.vu = e.id; redessiner(); } },
      h("b", {}, arb ? nomDe(e) : String(numEtage(e))), h("span", { class: "cristal-etoiles" }, ...etoilesDuRail(e)))));

  const parties = moitiesDe(MODE, saison, etage, diff);
  const objectifs = stell || etage.cavaliers ? objectifsEtage(MODE, parties) : objectifsDe(MODE, etage);
  const sim = resultatSim(MODE, saison, etage, diff);
  const jeu = etoilesJeu(saison, etage, false);
  const jeuStell = jeu && (jeu.stellaire || (jeu.tierce ? jeu : null)); // partie Stellaire jouée en jeu
  const faites = jeu && !stell ? [0, 1, 2].map((i) => i < (jeu.etoiles || 0))
    : jeu && !arb && (jeu.extra > 0 || jeuStell) ? [0, 1, 2, 3].map((i) => (i === 3 ? jeu.extra > 0 : jeu.extra > 0 || i < (jeuStell.etoiles || 0))) : sim && Array.isArray(sim.etoiles) ? sim.etoiles : [];
  const fond = m.saison ? fondJeu(D, m.saison) : fondJeu(D, saison.id);
  const ennemi = (p, k) => {
    const e = teteMoitie(p.moitie, D.ennemis), src = e && urlMonstre(e.icone);
    const types = (p.moitie.faiblesses && p.moitie.faiblesses.length ? p.moitie.faiblesses : p.niv.faiblesses) || [];
    return h("figure", { class: "ennemi" },
      src ? h("img", { class: "ennemi-img", src, alt: "", referrerpolicy: "no-referrer", decoding: "async", onerror: (ev) => ev.currentTarget.remove() }) : null,
      h("figcaption", {}, h("span", {}, `${parties.length > 1 ? `Nœud ${k + 1} · ` : ""}niv. ${p.moitie.niveau || etage.niveau || "?"}`), h("b", {}, e ? e.nom : "Ennemi inconnu"),
        types.length ? h("ul", { class: "faiblesses", "aria-label": "Faiblesses" }, types.map((x) => h("li", {}, imgElement(ELEM_SITE(x), "img-icone"), (ELEMENTS[ELEM_SITE(x)] || {}).nom || x))) : null));
  };
  const cta = h("button", { type: "button", class: "btn-hero" }, "Trouver mon équipe");
  const options = h("div", { class: "etage-options-corps" });
  const bonus = [...(etage.particularites || []).map((x) => h("p", {}, h("b", {}, `${x.nom} : `), x.texte)),
    etage.buff ? h("p", {}, etage.buff.texte) : saison.buff ? h("p", {}, saison.buff.texte) : null].filter(Boolean);
  const resultats = ctx.compte ? blocSimulation(ctx, MODE, saison, etage, diff, { page: true, bouton: cta, options,
    surFin: (r) => {
      // Les équipes trouvées servent aussi de départ à la composition à la main.
      if (r && r.equipes && r.equipes.length) {
        const cle = cleEtage(saison, etage) + (stell ? "|s" : "");
        etat.equipes[cle] = parties.map((_, k) => [0, 1, 2, 3].map((j) => (r.equipes[k] && r.equipes[k].membres[j]) || null));
        (etat.finFiche ||= {})[cle] = r;
        delete etat.res[cle];
      }
      redessiner();
      const zone = corps.querySelector(".sim-page");
      if (zone) zone.scrollIntoView({ behavior: "smooth", block: "start" });
    } }) : null;
  options.append(
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Stats des persos"), selectStats(() => { etat.res = {}; redessiner(); })),
    h("label", { class: "champ" }, h("span", { class: "champ-label" }, "Aide d'Aha"),
      h("select", { onchange: (e) => { ctx.compte && ctx.compte.enregistrerJoueur({ aideAha: Number(e.target.value) }); etat.res = {}; redessiner(); } },
        [3, 2, 1, 0].map((n) => h("option", { value: n, selected: niveauAideAha(ctx.compte) === n }, n ? `niv. ${n}` : "aucune")))));
  const panneau = h("section", { class: "etage", "aria-label": nomDe(etage) },
    h("header", { class: "etage-tete" },
      h("h3", {}, nomDe(etage)),
      stellaire ? h("label", { class: "interrupteur" }, h("input", { type: "checkbox", role: "switch", checked: stell, onchange: (e) => { etat.stellaire = e.target.checked; redessiner(); } }), h("span", {}, "Stellaire")) : null),
    h("div", { class: `ennemis ennemis-${parties.length}`, style: enScene() ? null : fond || null }, parties.map(ennemi)),
    h("div", { class: "etage-bas" },
      h("div", {}, h("h4", {}, "Objectifs"),
        h("ul", { class: "objectifs" }, objectifs.map((o, i) => h("li", { class: faites[i] ? "atteint" : "" }, o.special ? etoileStellaire() : h("span", { "aria-hidden": "true" }, "✦"), String(o.texte).replace(/Pas plus de 0 personnage à terre/, "Aucun personnage à terre"))))),
      h("div", { class: "etage-actions" }, cta, resultats && resultats.charge,
        h("button", { type: "button", class: "lien-vue", onclick: () => { etat.etage = etage.id; redessiner(); } }, "Composer mes équipes à la main"))),
    h("div", { class: "etage-plis" },
      bonus.length ? h("details", {}, h("summary", {}, "Bonus de l'étage"), h("div", {}, bonus)) : null,
      h("details", {}, h("summary", {}, "Réglages de la recherche"), options)));

  const decor = m.saison ? D.decors && D.decors[MODE] && D.decors[MODE][m.saison] : D.decors && D.decors[MODE] && D.decors[MODE][saison.id];
  const fondBandeau = decor ? `background-image: linear-gradient(90deg, var(--bg) 25%, color-mix(in srgb, var(--bg) 45%, transparent)), url("${decor}")` : null;
  const total = arb ? null : etages.reduce((t, e) => t + etoilesEtage(saison, e).filter(Boolean).length, 0);
  const tete = h("header", { class: "saison-tete", style: enScene() ? null : fondBandeau },
      h("img", { class: "saison-embleme", src: `assets/img/icones/mode-${MODE}.webp`, alt: "", decoding: "async" }),
      h("div", {}, h("h2", {}, NOM_MODE[MODE]),
        h("p", {}, [saison.dates ? (new Date(`${saison.dates.fin.replace(" ", "T")}+01:00`) > new Date() ? `Se termine dans ${resteAvant(saison.dates.fin)}` : `Terminée le ${date(saison.dates.fin)}`) : m.lieu, total !== null ? `${total}/${etages.length * 3} étoiles` : null].filter(Boolean).join(" · "))),
      MEMOIRES.length > 1 ? h("div", { class: "segment", role: "group", "aria-label": "Mémoires" }, MEMOIRES.map((x) => h("button", { type: "button", "aria-selected": String(x.id === etat.memoire), onclick: () => { etat.memoire = x.id; etat.vu = null; etat.menu = false; redessiner(); } }, x.nom))) : null,
      arb || m.saisons ? menuSaisons(D, saison, redessiner) : null);
  vider(corps).append(...(enScene()
    ? [h("section", { class: `scene-etages scene-${MODE}`, style: decor ? `background-image: linear-gradient(180deg, rgba(8, 12, 24, .72), rgba(8, 12, 24, .08) 42%, rgba(8, 12, 24, .1) 60%, var(--bg)), url("${decor}")` : null }, tete, rail), panneau]
    : [tete, h("div", { class: "etages-vue" }, rail, panneau)]),
    ...[resultats, enScene() ? null : boutonVue(redessiner)].filter(Boolean));
  const courant = rail.querySelector('[aria-current="true"]');
  if (courant && rail.scrollWidth > rail.clientWidth) rail.scrollLeft = courant.offsetLeft - rail.clientWidth / 2 + courant.offsetWidth / 2;
  if (etat.etage === etage.id) corps.append(fiche(ctx, D, saison, etage, redessiner));
}

/** Menu déroulant des saisons, façon jeu (bouton doré, liste qui se déplie). */
function menuSaisons(D, saison, redessiner) {
  const liste = MODE === "arbitrage" ? D.chaos.slice().sort((a, b) => b.id - a.id) : saisonsChaos(D.chaos);
  const t = maintenant();
  return h("div", { class: "menu-jeu" },
    h("button", { type: "button", class: "menu-jeu-btn", "aria-expanded": String(etat.menu), onclick: () => { etat.menu = !etat.menu; redessiner(); } },
      h("span", {}, saison.nom), h("small", {}, saison.dates ? ` ${date(saison.dates.debut)}` : ""), h("span", { class: "menu-jeu-fleche", "aria-hidden": "true" }, etat.menu ? "▴" : "▾")),
    etat.menu ? h("ul", { class: "menu-jeu-liste", role: "listbox" }, liste.map((s) =>
      h("li", {}, h("button", { type: "button", role: "option", "aria-selected": String(s.id === saison.id),
        onclick: () => { etat.saison = s.id; etat.etage = null; etat.menu = false; redessiner(); } },
        h("span", {}, s.nom), h("small", {}, s.dates && Number(s.dates.debut.slice(0, 4)) > new Date().getFullYear() + 2 ? "date pas encore annoncée" : s.dates ? `${date(s.dates.debut)} → ${date(s.dates.fin)}${s.dates.debut <= t && t < s.dates.fin ? " · en cours" : ""}` : `saison ${s.id}`))))) : null);
}

/** Étoile officielle du mode Stellaire (textures du jeu : ChallengeTierceModeStarColor), pour la 4e étoile. */
const etoileStellaire = (cls = "etoile-stellaire") => h("img", { class: cls, src: "assets/img/icones/etoile-stellaire.webp", alt: "", "aria-hidden": "true", decoding: "async" });

/** Dernier étage de la saison, celui qui a une difficulté Stellaire (nœud supplémentaire). */
function aStellaireEtage(saison, etage) {
  const sup = (saison.etages || []).find((e) => e.etage === 99);
  return !!(sup && (sup.apres === etage.id || (!sup.apres && etage.id === Math.max(...saison.etages.filter((e) => e.etage !== 99).map((e) => e.id)))));
}

/**
 * Grands écrans : les cristaux (ou oiseaux) grossissent pour remplir la scène (zoom 1 → 1,9),
 * limité par la largeur (tous visibles sans défilement) et par la hauteur disponible.
 */
function ajusterTailleCristaux(chemin, n, largeurUnite) {
  if (typeof ResizeObserver === "undefined" || !n) return;
  const ro = new ResizeObserver(() => {
    if (!chemin.isConnected) return;
    const l = chemin.clientWidth - 24, hdispo = chemin.clientHeight - 50;
    const zoom = (rangs) => Math.min(1.9, l / (Math.ceil(n / rangs) * largeurUnite), hdispo / (rangs * 235));
    // 12 étages : deux rangées de 6 quand la place le permet (cristaux bien plus grands qu'en une seule ligne).
    const deux = n > 8 && zoom(2) > zoom(1) * 1.15 && zoom(2) > 1.1;
    // Tous les étages visibles sans défilement jusqu'à 60 % de la taille ; en dessous (téléphone), on défile, en partant du dernier étage.
    const l1 = l / (n * largeurUnite);
    const tient = l1 >= 0.6;
    const z = tient ? Math.max(Math.min(1, l1), zoom(deux ? 2 : 1)) : 1;
    if (!tient && !chemin.dataset.place) { chemin.dataset.place = "1"; chemin.scrollLeft = chemin.scrollWidth; }
    chemin.style.setProperty("--zoom-cristal", z.toFixed(3));
    chemin.classList.toggle("chemin-agrandi", tient && Math.abs(z - 1) > 0.02);
    chemin.classList.toggle("chemin-2rangs", deux && z > 1.02);
    chemin.style.setProperty("--par-rang", String(Math.ceil(n / 2)));
  });
  ro.observe(chemin);
}

/** Fiche : étoiles obtenues en jeu et meilleure simulation de ce niveau (avec ses équipes, à replacer d'un clic). */
function blocPerfs(ctx, saison, etage, stell, eq, redessiner) {
  const pts = MODE === "fiction" || MODE === "ombre";
  const etoiles = (n, max, extra) => "★".repeat(n) + "☆".repeat(Math.max(0, max - n)) + (extra ? " +✦" : "");
  const mesure = (x) => (pts ? (x.points != null ? `${Number(x.points).toLocaleString(LOCALE)} points` : "") : x.cycles != null ? `${x.cycles} cycle${x.cycles > 1 ? "s" : ""}` : "");
  const j = etoilesJeu(saison, etage, MODE === "arbitrage" && stell);
  const m = meilleureSim(saison, etage, stell);
  const nom = (id) => (ctx.compte && ctx.compte.personnages[id] ? ctx.compte.personnages[id].nom : id);
  const regler = (n) => {
    if (!ctx.compte) return;
    ctx.compte.enregistrerEtoilesJeu([{ cle: cleNiveau(MODE, saison.id, etage.id, MODE === "arbitrage" && stell), val: { ...(j || {}), etoiles: n, extra: (j && j.extra) || 0, date: new Date().toISOString().slice(0, 10), source: "manuel" } }]);
    redessiner();
  };
  const reglerStellaire = () => {
    if (!ctx.compte) return;
    ctx.compte.enregistrerEtoilesJeu([{ cle: cleNiveau(MODE, saison.id, etage.id), val: { etoiles: 3, ...(j || {}), extra: (j && j.extra) > 0 ? 0 : 1, date: new Date().toISOString().slice(0, 10), source: "manuel" } }]);
    redessiner();
  };
  // Équipes jouées en jeu (import HoYoLAB) : les replacer et les simuler pour comparer au score réel.
  // Id du jeu → perso du compte : par gameId, sinon par nom (comptes importés avant les gameId).
  if (!PERSOS_JEU) fetch("data/reference/persos.json").then((r) => r.json()).then((d) => { PERSOS_JEU = d.persos || {}; }).catch(() => { PERSOS_JEU = {}; });
  const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const idDuJeu = (gid) => {
    const liste = ctx.compte ? ctx.compte.listePersos() : [];
    let p = liste.find((x) => String(x.gameId) === String(gid));
    const ref = PERSOS_JEU && PERSOS_JEU[String(gid)];
    if (!p && ref) p = liste.find((x) => !x.gameId && [ref.nom, ref.nomEn].some((n) => n && norm(n) === norm(x.nom)));
    return p ? p.id : null;
  };
  const noeudsJeu = [j && j.noeuds, j && j.stellaire && j.stellaire.noeuds].find((n) => Array.isArray(n) && n.length === eq.length) || null;
  const ligneJeu = noeudsJeu ? h("p", { class: "aide" }, h("b", {}, "Tes équipes en jeu : "),
    noeudsJeu.map((n, k) => `N${k + 1} ${n.ids.map((g) => { const id = idDuJeu(g); return id ? nom(id) : `#${g}`; }).join(", ")}${n.score != null ? ` → ${Number(n.score).toLocaleString(LOCALE)}` : n.cycles != null ? ` → ${n.cycles} cycles` : ""}`).join(" | "), " ",
    h("button", { type: "button", class: "btn btn-mini", onclick: () => {
      noeudsJeu.forEach((n, k) => { eq[k] = [0, 1, 2, 3].map((i) => idDuJeu(n.ids[i]) || null); });
      etat.place = null; etat.comparerJeu = true; redessiner();
    } }, "Les simuler pour comparer")) : null;
  return h("div", { class: "fiche-perfs" }, ligneJeu,
    h("p", {}, h("b", {}, "En jeu : "),
      // Étoiles cliquables : réglage à la main (Mémoires de Xianzhou / Belobog, absentes de HoYoLAB, ou correction).
      h("span", { class: "etoiles-jeu", role: "group", "aria-label": "Étoiles obtenues en jeu" }, [1, 2, 3].map((n) => h("button", { type: "button", class: `etoile-jeu${j && (j.etoiles || 0) >= n ? " on" : ""}`, title: `${n} étoile${n > 1 ? "s" : ""} en jeu`,
        onclick: () => { regler(j && j.etoiles === n ? n - 1 : n); } }, "★")),
        MODE !== "arbitrage" && aStellaireEtage(saison, etage) ? h("button", { type: "button", class: `etoile-jeu etoile4 ${j && j.extra > 0 ? "on" : "off"}`, title: "Étoile prismatique en jeu", "aria-label": "Étoile prismatique en jeu", "aria-pressed": String(!!(j && j.extra > 0)), onclick: reglerStellaire }, etoileStellaire()) : null), j && mesure(j) ? ` · ${mesure(j)}` : "",
      h("small", { class: "aide" }, j ? (j.source === "manuel" ? " (réglé à la main)" : ` (import HoYoLAB du ${j.date})`)
        : COMPTE && etage.id && MODE === "chaos" && MEMOIRES.find((x) => x.id === etat.memoire)?.saison ? " Mémoire permanente : HoYoLAB ne la donne pas, clique sur les étoiles."
        : " pas encore importé — Lier HoYoLAB → « Importer mes étoiles en jeu », ou clique sur les étoiles.")),
    h("p", {}, h("b", {}, "Meilleure simulation : "), m ? [etoiles(m.etoiles || 0, m.max || 3), mesure(m) ? ` · ${mesure(m)}` : "",
      h("small", { class: "aide" }, ` (${m.date}${m.profondeur ? `, ${m.profondeur}` : ""}) — ${m.equipes.map((e) => e.map(nom).join(", ")).join(" | ")} `),
      m.equipes.length === eq.length ? h("button", { type: "button", class: "btn btn-mini", onclick: () => {
        m.equipes.forEach((e, k) => { eq[k] = [0, 1, 2, 3].map((i) => e[i] || null); });
        etat.place = null; redessiner();
      } }, "Replacer ces équipes") : null]
      : h("span", { class: "aide" }, "aucune pour l'instant (chaque simulation qui fait mieux est gardée).")));
}

/** data/reference/persos.json (chargé à la demande) : nom des persos par id du jeu. */
let PERSOS_JEU = null;

/** Compte courant (posé par dessiner) : étoiles en jeu et meilleures simulations. */
let COMPTE = null;
/** Étoiles obtenues en jeu (import HoYoLAB) pour ce niveau, ou null. */
function etoilesJeu(saison, etage, stell = false) {
  const j = COMPTE && COMPTE.data && COMPTE.data.jeu;
  return (j && j[cleNiveau(MODE, saison.id, etage.id, stell)]) || null;
}
function meilleureSim(saison, etage, stell = false) {
  const m = COMPTE && COMPTE.data && COMPTE.data.meilleures;
  return (m && m[cleNiveau(MODE, saison.id, etage.id, stell)]) || null;
}

/** Étoiles affichées : celles obtenues en jeu (import HoYoLAB), sinon celles visées par la dernière simulation. */
function etoilesEtage(saison, etage) {
  const j = etoilesJeu(saison, etage);
  if (j) return [0, 1, 2].map((i) => i < (j.etoiles || 0));
  const r = etat.res[cleEtage(saison, etage)];
  return [0, 1, 2].map((i) => !!(r && r.etoiles && r.etoiles[i]));
}

function cristal(saison, etage, i, ouvrir) {
  const et = etoilesEtage(saison, etage);
  const num = etage.etage === 99 ? "★" : String(numEtage(etage)).padStart(2, "0");
  const r = etat.res[cleEtage(saison, etage)];
  const oiseau = MODES_JEU[MODE].forme === "oiseau";
  return h("button", { type: "button", class: `cristal ${oiseau ? "oiseau" : ""} cristal-${i % 3}`, style: `--i:${i}`, onclick: ouvrir, "aria-label": `Étage ${num}, ${et.filter(Boolean).length} étoile(s)` },
    oiseau ? figure("oiseau", SVG_OISEAU, "cristal-forme") : figure("cristal", SVG_CRISTAL[i % 3], "cristal-forme"),
    h("span", { class: "cristal-num" }, oiseau ? h("span", { class: "fanion", "aria-hidden": "true" }) : null, num),
    h("span", { class: "cristal-etoiles" }, et.map((x) => h("span", { class: x ? "on" : "off" }, "✦")),
      // Mode Stellaire activé : la 4e étoile (objectif spécial) avec l'étoile officielle.
      // Le dernier étage a toujours son emplacement de 4e étoile (Stellaire), obtenue ou non.
      aStellaireEtage(saison, etage)
        ? h("span", { class: `etoile4 ${(etoilesJeu(saison, etage) || {}).extra > 0 || (etat.res[cleEtage(saison, etage) + "|s"] || {}).etoiles?.[3] ? "on" : "off"}`, title: "4e étoile (Stellaire)" }, etoileStellaire()) : null),
    oiseau && r ? h("span", { class: "oiseau-score" }, `Score : ${Math.round(r.total).toLocaleString(LOCALE)}`) : null);
}

/** Ennemi mis en avant pour une moitié : le boss, sinon l'élite, sinon le premier. */
/** Portrait d'un perso ; le nom n'apparaît (en dessous) que si l'image ne charge pas. */
function portraitPerso(p) {
  const im = imgPerso(p);
  if (!im) return null;
  im.addEventListener("error", () => { im.parentElement && im.parentElement.classList.add("sans-image"); im.remove(); });
  return im;
}

function teteMoitie(moitie, ennemis) {
  const liste = (moitie.vagues || []).flat().map((k) => ennemis[k]).filter(Boolean);
  return liste.sort((a, b) => (RANG[b.rang] || 0) - (RANG[a.rang] || 0) || b.pv - a.pv)[0] || null;
}

function portrait(e) {
  const p = h("div", { class: "tete-ennemi" });
  const src = e && urlMonstre(e.icone);
  const initiale = () => h("span", {}, e.nom.slice(0, 1));
  if (src) p.append(h("img", { src, alt: e.nom, loading: "lazy", referrerpolicy: "no-referrer", onerror: (ev) => ev.currentTarget.replaceWith(initiale()) }));
  else p.append(h("span", {}, e ? e.nom.slice(0, 1) : "?"));
  return p;
}

/** Fiche d'un étage, comme l'écran du jeu. */
function fiche(ctx, D, saison, etage, redessiner) {
  const fermer = () => { etat.etage = null; etat.place = null; redessiner(); };
  // Nœud stellaire : difficulté renforcée du dernier étage (MoC, Fiction pure, Fantômes), activée par un curseur.
  const sup = (saison.etages || []).find((e) => e.etage === 99);
  const dernier = sup && (sup.apres === etage.id || (!sup.apres && etage.id === Math.max(...saison.etages.filter((e) => e.etage !== 99).map((e) => e.id))));
  const stell = !!(dernier && etat.stellaire);
  const parties = moitiesDe(MODE, saison, etage, stell ? "stellaire" : "normal");
  const cle = cleEtage(saison, etage) + (stell ? "|s" : "");
  const eq = (etat.equipes[cle] ||= parties.map(() => [null, null, null, null]));
  const compte = ctx.compte;
  const persos = compte ? compte.listePersos().filter((p) => niveauSim(p)) : [];
  const pris = new Set(eq.flat().filter(Boolean));

  const choisir = (id) => {
    if (!etat.place) {
      // Pas de place sélectionnée : première place libre.
      for (let k = 0; k < eq.length && !etat.place; k++) for (let j = 0; j < 4; j++) if (!eq[k][j]) { etat.place = [k, j]; break; }
      if (!etat.place) return toast("Toutes les places sont prises : clique sur une place pour la libérer.");
    }
    for (const r of eq) for (let j = 0; j < 4; j++) if (r[j] === id) r[j] = null; // un perso par place
    const [k, j] = etat.place;
    eq[k][j] = id;
    etat.place = null;
    redessiner();
  };

  const roster = h("div", { class: "fiche-roster" }, h("p", { class: "roster-aide" }, etat.place ? `Équipe ${etat.place[0] + 1}, place ${etat.place[1] + 1} : choisis un perso` : "Touche une place puis un perso (ou un perso directement)"), persos.map((p) => h("button", {
    type: "button", class: `roster-perso rarete-${p.rarete || 4}${pris.has(p.id) ? " pris" : ""}`, title: p.nom, onclick: () => choisir(p.id),
  }, h("span", { class: "roster-nom" }, p.nom), portraitPerso(p), h("span", { class: "roster-niv" }, `Niv. ${p.niveau || 80}`))));

  const res = etat.res[cle];
  const auto = compte && etage.etage !== 99 ? resultatSim(MODE, saison, etage, stell ? "stellaire" : "normal") : null;
  const enPoints = MODE === "fiction" || MODE === "ombre";
  const placesDe = (k) => eq[k].map((id, j) => {
    const pp = id && compte.personnages[id];
    const sel = etat.place && etat.place[0] === k && etat.place[1] === j;
    return h("button", { type: "button", class: `place${sel ? " place-sel" : ""}${pp ? " place-pleine" : ""}`, title: pp ? `${pp.nom} (cliquer pour retirer)` : "Choisir cette place",
      onclick: () => {
        if (pp) eq[k][j] = null; else etat.place = sel ? null : [k, j];
        redessiner();
        // Téléphone : la liste des persos est sous la fiche → on l'amène à l'écran.
        if (etat.place && window.matchMedia("(max-width: 760px)").matches) document.querySelector(".fiche-roster")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } },
      pp ? [h("span", { class: "place-nom" }, pp.nom.slice(0, 3)), portraitPerso(pp)] : h("span", { "aria-hidden": "true" }, "+"));
  });
  const zones = [];
  const lignes = parties.map((p, k) => {
    const tete = teteMoitie(p.moitie, D.ennemis);
    const places = h("div", { class: "ligne-places" }, placesDe(k));
    const ae = !res && auto && auto.equipes && auto.equipes[k];
    const memeEquipe = ae && ae.membres && ae.membres.every((id, j) => eq[k][j] === id);
    const resLigne = h("p", { class: "ligne-res" }, res && res.equipes && res.equipes[k] ? resumeMoitie(res.equipes[k])
      : memeEquipe && ae.resultat ? (ae.resultat.victoire < 0.5 && !enPoints ? "défaite" : enPoints ? `${Math.round(ae.resultat.points.med).toLocaleString(LOCALE)} points` : (ae.resultat.cycles.med === 0 ? "victoire dès le 1er cycle" : `${ae.resultat.cycles.med} cycle${ae.resultat.cycles.med > 1 ? "s" : ""}`)) : "");
    // Écart avec le jeu : même équipe que celle jouée en jeu (import HoYoLAB) → score réel à côté du simulé.
    const jN = (etoilesJeu(saison, etage, MODE === "arbitrage" && stell) || {}).noeuds;
    const nJ = jN && jN.length === parties.length ? jN[k] : null;
    if (res && res.equipes && res.equipes[k] && nJ && enPoints && nJ.score != null) {
      const sim = res.equipes[k].points.med;
      resLigne.append(h("b", { class: "ecart-jeu" }, ` · jeu ${Number(nJ.score).toLocaleString(LOCALE)} (simulé ${sim >= nJ.score ? "+" : ""}${Math.round(((sim - nJ.score) / Math.max(1, nJ.score)) * 100)} %)`));
    }
    resLigne.hidden = !resLigne.textContent;
    // Fin de la recherche automatique : cônes et reliques à mettre sur chaque perso, sous ses places.
    const fin = etat.finFiche && etat.finFiche[cle];
    const ef = fin && fin.equipes && fin.equipes[k];
    const equipement = ef && ef.membres && ef.membres.every((id, j) => eq[k][j] === id) ? h("div", { class: "ligne-equipement" }, equipementEquipe(ctx, ef)) : null;
    zones[k] = { places, resLigne };
    return h("div", { class: "ligne-equipe" },
      h("span", { class: "ligne-num" }, String(k + 1)),
      portrait(tete),
      h("div", { class: "ligne-infos" },
        h("span", { class: "ligne-niv" }, `Niv. ${p.moitie.niveau || etage.niveau || "?"}`),
        h("small", { class: "aide" }, tete ? tete.nom : "")),
      h("div", { class: "ligne-types" }, h("small", {}, "Types recommandés"),
        h("div", {}, ((p.moitie.faiblesses && p.moitie.faiblesses.length ? p.moitie.faiblesses : p.niv.faiblesses) || []).map((x) => imgElement(ELEM_SITE(x), "img-icone")))),
      places, resLigne, equipement);
  });
  // Recherche automatique : les meilleures équipes trouvées vont directement dans les places de chaque nœud.
  const placer = (k, membres, est) => {
    if (!zones[k]) return;
    // Nœud pas encore cherché dans l'aperçu : on garde son équipe, sauf les persos que l'aperçu place ailleurs
    // (pas de doublon) ; « recherche en cours » au lieu de places vides.
    if (!membres) {
      eq[k] = eq[k].map((id) => (id && utilisesAilleurs.has(id) ? null : id));
      vider(zones[k].places).append(...placesDe(k));
      zones[k].resLigne.textContent = trad("recherche en cours…"); zones[k].resLigne.hidden = false;
      return;
    }
    eq[k] = [0, 1, 2, 3].map((j) => membres[j] || null);
    vider(zones[k].places).append(...placesDe(k));
    if (est) {
      zones[k].resLigne.textContent = trad(enPoints || est.victoire >= 0.5 ? (enPoints ? `${Math.round(est.points).toLocaleString(LOCALE)} points` : (est.cycles === 0 ? "victoire dès le 1er cycle" : `${est.cycles} cycle${est.cycles > 1 ? "s" : ""}`)) : "défaite");
      zones[k].resLigne.hidden = false;
    }
  };
  let utilisesAilleurs = new Set();
  const surApercu = (a) => {
    etat.place = null;
    utilisesAilleurs = new Set(a.equipes.flatMap((e) => e.membres || []));
    for (const e of a.equipes) placer(e.k, e.membres, e.est);
  };
  const surFin = (r) => {
    if (!r || !r.equipes) return;
    r.equipes.forEach((e, k) => placer(k, e.membres, null));
    (etat.finFiche ||= {})[cle] = r;
    delete etat.res[cle]; // le résultat manuel ne correspond plus aux persos placés
    redessiner();
  };

  const complet = eq.every((r) => r.every(Boolean));
  const btnSim = h("button", { type: "button", class: "btn", disabled: !complet || !compte }, "Tester mes équipes");
  if (etat.comparerJeu) { etat.comparerJeu = false; if (complet && compte) setTimeout(() => btnSim.click(), 0); }
  btnSim.onclick = async () => {
    btnSim.disabled = true;
    btnSim.textContent = trad("Simulation…");
    try {
      etat.res[cle] = await simulerEquipes(ctx, saison, etage, parties, eq, objectifs);
      // Équipes testées à la main : elles comptent aussi pour la meilleure performance.
      const r0 = etat.res[cle];
      if (compte && r0 && r0.equipes) compte.enregistrerMeilleure(cleNiveau(MODE, saison.id, etage.id, stell),
        perfDeResultat(MODE, { etoiles: r0.etoiles, total: r0.total, equipes: eq.map((m) => ({ membres: m.filter(Boolean) })) }, "à la main"), (a, b) => meilleureQue(MODE, a, b));
    } catch (e) {
      toast(`Simulation impossible : ${e.message}`);
    }
    redessiner();
  };

  // Stellaire : les 3 objectifs des 3 nœuds + l'objectif spécial (4e étoile).
  const objectifs = stell || etage.cavaliers ? objectifsEtage(MODE, parties) : objectifsDe(MODE, etage);
  // Chargement de la recherche : collé en haut de la fiche, visible où qu'on soit.
  const zoneProgression = h("div", { class: "zone-charge" });
  const et = res ? res.etoiles : auto && Array.isArray(auto.etoiles) ? auto.etoiles : [false, false, false];
  // Bonus de l'étage : texte complet sur grand écran ; sur téléphone, un bouton qui l'ouvre en fenêtre.
  const bonus = [...(etage.particularites || []).map((x) => h("p", { class: "fiche-buff" }, h("b", {}, `${x.nom} : `), x.texte)),
    etage.buff ? h("p", { class: "fiche-buff" }, etage.buff.texte) : saison.buff ? h("p", { class: "fiche-buff" }, saison.buff.texte) : null].filter(Boolean);
  const popBonus = h("div", { class: "pop-bonus", hidden: true, role: "dialog", "aria-label": "Bonus de l'étage", onclick: (e) => { if (e.target === e.currentTarget) popBonus.hidden = true; } },
    h("div", { class: "pop-bonus-boite" },
      h("button", { type: "button", class: "pop-bonus-fermer", "aria-label": "Fermer", onclick: () => { popBonus.hidden = true; } }, "✕"),
      h("h4", {}, "Bonus de l'étage"), bonus.map((b) => b.cloneNode(true))));
  const panneau = h("div", { class: "salle-panneau" },
    h("h3", {}, etage.etage === 99 ? `${saison.nom} — nœud stellaire` : MODE === "ombre" || MODE === "arbitrage" ? `${saison.nom} — ${etage.nom}` : `${saison.nom} — étage ${numEtage(etage)}` + (stell ? " · Stellaire (3 nœuds)" : "")),
    bonus.length ? h("button", { type: "button", class: "btn btn-bonus", onclick: () => { popBonus.hidden = false; } }, "✦ Bonus de l'étage") : null,
    h("div", { class: "fiche-bonus" }, bonus),
    MODE === "arbitrage" && etage.cavaliers ? h("p", { class: "aide fiche-regle" }, "Comme en jeu : une équipe différente par Cavalier, aucun perso ne peut servir à deux Cavaliers. Le Roi se fait ensuite avec n'importe qui.") : null,
    MODE === "arbitrage" && etage.boss ? (() => {
      // Cavaliers battus ? D'après tes étoiles en jeu, sinon ta meilleure simulation des 3 Cavaliers.
      const cavs = (saison.niveaux || []).filter((n) => !n.boss);
      const jeu = cavs.map((c) => etoilesJeu(saison, c));
      const best = meilleureSim(saison, { id: `${saison.id}-cavaliers` });
      const battus = jeu.every(Boolean) ? jeu.every((x) => (x.etoiles || 0) > 0) : best && best.gagnes != null ? best.gagnes >= cavs.length : null;
      return h("p", { class: `aide fiche-regle${battus === false ? " fiche-alerte" : ""}` }, battus === false
        ? "Attention : un Cavalier n'est pas battu. En jeu, le Roi en échec garde alors de gros bonus de défense et de dégâts ; la simulation, elle, suppose les 3 Cavaliers battus."
        : "Simulé avec les 3 Cavaliers battus (sinon le Roi en échec garde de gros bonus de défense et de dégâts).");
    })() : null,
    h("h4", { class: "titre-objectifs" }, "Objectifs"),
    h("ul", { class: "fiche-objectifs" }, objectifs.map((o, i) => h("li", { class: `${et[i] ? "atteint" : ""}${o.special ? " obj-special" : ""}` },
      o.special ? h("span", { class: "obj-etoile obj-etoile4" }, etoileStellaire()) : h("span", { class: "obj-etoile" }, "✦"), o.texte))),
    blocPerfs(ctx, saison, etage, stell, eq, redessiner),
    h("div", { class: "fiche-config" }, h("h4", {}, "Configuration de l'équipe"),
      h("label", { class: "fiche-stats" }, h("span", {}, "Stats : "), selectStats(() => { etat.res = {}; redessiner(); })),
      // Bonus d'Aha dans les étapes corrompues par la Voracité (événement 4.6) : niveau obtenu par le joueur.
      h("label", { class: "fiche-stats", title: "Aide d'Aha (événement « Puissance des vœux », 4.6) : bonus de tous les alliés dans les étapes touchées par la Corrosion de la Voracité. Niv. 1 : ATQ +150, DÉF +120, PV +300, DGT CRIT +15 % ; niv. 2 : + VIT +8 ; niv. 3 : ATQ +300, DÉF +240, PV +600, VIT +12, DGT CRIT +30 %." },
        h("span", {}, "Aide d'Aha : "),
        h("select", { onchange: (e) => { compte && compte.enregistrerJoueur({ aideAha: Number(e.target.value) }); etat.res = {}; redessiner(); } },
          [3, 2, 1, 0].map((n) => h("option", { value: n, selected: niveauAideAha(compte) === n }, n ? `niv. ${n}` : "aucune")))),
      dernier ? h("label", { class: "interrupteur fiche-stellaire" }, h("input", { type: "checkbox", role: "switch", checked: stell,
        onchange: (e) => { etat.stellaire = e.target.checked; etat.place = null; redessiner(); } }), h("span", {}, "Stellaire")) : null),
    lignes,
    h("div", { class: "fiche-actions" }, btnSim,
      res ? h("span", { class: "fiche-total" }, `Total : ${MODE === "fiction" || MODE === "ombre" ? `${Math.round(res.total).toLocaleString(LOCALE)} points` : `${res.total} cycle(s)`} · ${res.etoiles.filter(Boolean).length} ✦`) : null),
    compte && etage.etage !== 99 ? h("div", { class: "fiche-auto" }, h("p", { class: "fiche-auto-titre" }, "Chercher les meilleures équipes du compte"),
      blocSimulation(ctx, MODE, saison, etage, stell ? "stellaire" : "normal", { compact: true, surApercu, surFin, zoneProgression })) : null,
    popBonus);

  return h("div", { class: "fiche-voile", role: "dialog", "aria-modal": "true", "aria-label": `Étage ${numEtage(etage)}`, onclick: (e) => { if (e.target === e.currentTarget) fermer(); } },
    h("div", { class: "fiche-jeu" },
      h("button", { type: "button", class: "fiche-fermer", "aria-label": "Fermer", onclick: fermer }, "✕"),
      zoneProgression, roster, panneau));
}

function resumeMoitie(r) {
  if (!r) return "";
  if (MODE === "fiction" || MODE === "ombre") return `${Math.round(r.points.med).toLocaleString(LOCALE)} points (de ${Math.round(r.points.p10).toLocaleString(LOCALE)} à ${Math.round(r.points.p90).toLocaleString(LOCALE)})${r.ko ? ` · ${r.ko} à terre` : ""}`;
  const v = Math.round(r.victoire * 100);
  return `${r.cycles.med} cycle(s) écoulé(s) (de ${r.cycles.p10} à ${r.cycles.p90}) · victoire ${v} %${r.ko ? ` · ${r.ko} à terre` : ""}`;
}

/** Simule les équipes placées par le joueur (12 combats par moitié) et calcule les étoiles. */
async function simulerEquipes(ctx, saison, etage, parties, eq, objectifs = objectifsDe(MODE, etage)) {
  const [ennemis, capacites, calage, corruption, boss, ia] = await Promise.all(["ennemis", "capacites", "calage", "corruption", "boss", "ia"].map((f) => charger(`data/modes/${f}.json`)));
  const DATA = { ennemis, capacites, calage, corruption, boss, ia, aideAha: niveauAideAha(ctx.compte) };
  const persos = persosPourCalcul(ctx.compte);
  const equipes = parties.map((p, k) => {
    const { team } = equipePourSim(eq[k], persos);
    return simulerMoitie(team, MODE, p.niv, p.moitie, DATA, 12, 7 + k * 101);
  });
  const total = MODE === "fiction" || MODE === "ombre" ? equipes.reduce((t, r) => t + r.points.med, 0) : equipes.reduce((t, r) => t + r.cycles.med, 0);
  const gagne = equipes.every((r) => r.victoire >= 0.5);
  // Mémoire du chaos : la réserve de cycles (30 ; 45 au nœud stellaire) est commune aux moitiés (données : un seul
  // ChallengeCountDown par étage ; run réelle stellaire 2 + 3 + 7 = 12 → « 33 cycles restants » sur 45).
  const cyclesMax = equipes[0].cyclesMax;
  const etoiles = objectifs.map((o) => {
    if (o.type === "points") return total >= o.valeur;
    if (o.type === "auPlus") return gagne && equipes.every((r) => r.cycles.med <= o.valeur);
    if (o.type === "restants") return equipes.every((r) => r.victoire >= 0.5) && cyclesMax - total >= o.valeur;
    if (o.type === "ko") return equipes.every((r) => r.ko === 0 && r.victoire >= 0.5);
    return false;
  });
  return { equipes, total, etoiles };
}

/* ------------------------- Fantômes de l'apocalypse ------------------------- */

function resteAvant(fin) {
  const ms = new Date(`${fin.replace(" ", "T")}+01:00`) - new Date();
  if (ms <= 0) return "terminée";
  const j = Math.floor(ms / 864e5);
  return `${j} j ${Math.floor((ms % 864e5) / 36e5)} h`;
}

/** Écran façon jeu : les deux boss de part et d'autre, la saison au centre, les cartes des nœuds, les difficultés en bas. */
function dessinerOmbre(ctx, corps, D) {
  const redessiner = () => dessiner(ctx, corps, D);
  const saison = saisonCourante(D);
  etat.saison = saison.id;
  const etages = (saison.etages || []).filter((e) => e.etage !== 99).sort((a, b) => numEtage(a) - numEtage(b));
  const etage = etages.find((e) => e.id === etat.diff) || etages[etages.length - 1];
  etat.diff = etage.id;
  // Difficulté Stellaire : les 2 nœuds restent et le nœud supplémentaire s'ajoute (3 nœuds), comme dans la fiche.
  const sup = (saison.etages || []).find((e) => e.etage === 99);
  const dernier = sup && (sup.apres === etage.id || (!sup.apres && etage === etages[etages.length - 1]));
  const stell = !!(dernier && etat.stellaire);
  const parties = moitiesDe("ombre", saison, etage, stell ? "stellaire" : "normal");
  const boss = parties.map((p) => teteMoitie(p.moitie, D.ennemis));
  const cleV = cleEtage(saison, etage) + (stell ? "|s" : "");
  const res = etat.res[cleV];
  const compte = ctx.compte;
  const eq = etat.equipes[cleV] || [];
  const grand = (e, cote) => {
    const src = e && urlMonstre(e.icone);
    return h("div", { class: `ombre-boss ombre-boss-${cote}` }, src ? h("img", { src, alt: e.nom, referrerpolicy: "no-referrer", onerror: (ev) => ev.currentTarget.remove() }) : null);
  };
  const carte = (p, k) => {
    const e = boss[k];
    const r = res && res.equipes && res.equipes[k];
    return h("button", { type: "button", class: "ombre-noeud", onclick: () => { etat.etage = etage.id; redessiner(); } },
      portrait(e),
      h("div", { class: "ombre-noeud-centre" },
        h("span", { class: "ombre-noeud-titre" }, `Nœud ${k + 1}${p.supplementaire ? " · Stellaire" : ""}`),
        h("span", { class: "ombre-noeud-equipe" }, (eq[k] || []).filter(Boolean).map((id) => compte && compte.personnages[id] ? h("span", { class: "mini-perso", title: compte.personnages[id].nom }, compte.personnages[id].nom.slice(0, 2)) : null))),
      h("span", { class: "ombre-noeud-score" }, r ? String(Math.round(r.points.med)) : "—"),
      h("span", { class: "ombre-noeud-bas" }, r ? (r.victoire >= 0.5 ? "✔ Vaincu" : "Non vaincu") : "Pas encore simulé", h("span", {}, "Configurer ›")));
  };
  // Fond officiel : bannière de la saison si le jeu la fournit, sinon dunes et aurore du mode ; sablier derrière l'emblème.
  const fondO = fondJeu(D, saison.id, "rgba(6,6,18,.15), rgba(6,6,18,.55)");
  const sablier = D.decors && D.decors.icones && D.decors.icones.sablier;
  const scene = h("section", { class: `salle salle-ombre${fondO ? " avec-fond" : ""}`, style: fondO },
    sablier ? h("img", { class: "ombre-sablier", src: sablier, alt: "", "aria-hidden": "true", decoding: "async" }) : null,
    grand(boss[0], "g"), grand(boss[1], "d"),
    h("div", { class: "ombre-haut" }, h("span", { class: "salle-surtitre" }, "Fantômes de l'apocalypse"), menuSaisons(D, saison, redessiner),
      dernier ? h("label", { class: "interrupteur fiche-stellaire" }, h("input", { type: "checkbox", role: "switch", checked: stell,
        onchange: (e) => { etat.stellaire = e.target.checked; etat.place = null; redessiner(); } }), h("span", {}, "Stellaire (3 nœuds)")) : null),
    h("div", { class: "ombre-centre" },
      iconeJeu(D, "ombre", "ombre-embleme-img") || h("span", { class: "ombre-embleme", "aria-hidden": "true" }, "⧗"),
      h("h2", { class: "salle-titre" }, saison.nom),
      saison.dates ? h("span", { class: "ombre-temps" }, `⏱ ${resteAvant(saison.dates.fin)}`) : null),
    h("div", { class: "ombre-noeuds" }, parties.map(carte)),
    h("div", { class: "ombre-diffs" }, etages.map((e) => {
      const r = etat.res[cleEtage(saison, e)];
      const et = etoilesEtage(saison, e);
      return h("button", { type: "button", class: "ombre-diff", "aria-current": e.id === etage.id ? "true" : "false", onclick: () => { etat.diff = e.id; redessiner(); } },
        h("b", {}, String(e.etage).padStart(2, "0")), h("span", { class: "ombre-diff-score" }, r ? String(Math.round(r.total)) : ""),
        h("span", { class: "cristal-etoiles" }, et.map((x) => h("span", { class: x ? "on" : "off" }, "✦")),
          aStellaireEtage(saison, e) ? h("span", { class: `etoile4 ${(etoilesJeu(saison, e) || {}).extra > 0 || (etat.res[cleEtage(saison, e) + "|s"] || {}).etoiles?.[3] ? "on" : "off"}`, title: "4e étoile (Stellaire)" }, etoileStellaire()) : null));
    })));
  vider(corps).append(scene, boutonVue(redessiner));
  if (etat.etage === etage.id) corps.append(fiche(ctx, D, saison, etage, redessiner));
}

/* ------------------------------ Arbitrage d'anomalie ------------------------------ */

/** Échiquier façon jeu : le boss d'Échec et mat en fond, trois Cavaliers en pièces d'échecs, Échec et mat au centre. */
function dessinerArbitrage(ctx, corps, D) {
  const redessiner = () => dessiner(ctx, corps, D);
  // Saisons de l'Arbitrage sans dates dans les données du jeu : la plus récente (id le plus grand) par défaut.
  const liste = D.chaos.slice().sort((a, b) => b.id - a.id);
  const saison = liste.find((s) => s.id === etat.saison) || liste[0];
  etat.saison = saison.id;
  const niveaux = saison.niveaux || [];
  const roi = niveaux.find((n) => n.boss) || niveaux[niveaux.length - 1];
  const teteRoi = roi && teteMoitie({ vagues: roi.vagues }, D.ennemis);
  const src = teteRoi && urlMonstre(teteRoi.icone);
  const total = niveaux.filter((n) => !n.boss).reduce((s2, n) => s2 + etoilesEtage(saison, n).filter(Boolean).length, 0);
  const piece = (n, i) => {
    const et = etoilesEtage(saison, n);
    return h("button", { type: "button", class: `piece ${n.boss ? "piece-roi" : "piece-cavalier"}`, style: `--i:${i}`, onclick: () => { etat.etage = !n.boss && cavaliers ? cavaliers.id : n.id; redessiner(); } },
      n.boss ? figure("roi", SVG_ROI, "piece-forme") : figure("cavalier", SVG_CAVALIER, "piece-forme"),
      h("span", { class: "piece-etoiles cristal-etoiles" }, et.map((x) => h("span", { class: x ? "on" : "off" }, "✦"))),
      h("span", { class: "piece-nom" }, n.boss ? "" : h("small", {}, String(i + 1)), " ", n.nom));
  };
  const cav = niveaux.filter((n) => !n.boss);
  // Comme en jeu : 3 équipes différentes pour les 3 Cavaliers (aucun perso réutilisé), puis le Roi au choix libre.
  // Les Cavaliers s'ouvrent donc ensemble, dans une seule fiche à 3 nœuds.
  const cavaliers = groupeCavaliers(saison);
  const fondA = fondJeu(D, saison.id, "rgba(4,4,20,.1), rgba(4,4,20,.55)");
  // Fond « Arbitrage_<saison> » : le Roi y figure déjà, pas de portrait par-dessus.
  // Fond générique (pas de bannière pour cette saison) : le boss actuel passe au premier plan du décor.
  const generique = /AbyssAlternationBgNew/.test(fondA);
  const scene = h("section", { class: `salle salle-arbitrage${fondA ? " avec-fond" : ""}${generique ? " fond-generique" : ""}`, style: fondA },
    src && !/Arbitrage_\d+\.webp/.test(fondA) ? h("div", { class: "arb-fond" }, h("img", { src, alt: teteRoi.nom, referrerpolicy: "no-referrer", onerror: (ev) => ev.currentTarget.remove() })) : null,
    h("div", { class: "arb-entete" },
      h("p", { class: "salle-surtitre" }, iconeJeu(D, "arbitrage", "icone-titre"), "Arbitrage d'anomalie"),
      h("h2", { class: "salle-titre" }, saison.nom),
      saison.dates ? h("span", { class: "ombre-temps" }, `⏱ ${resteAvant(saison.dates.fin)}`) : null,
      menuSaisons(D, saison, redessiner)),
    h("div", { class: "arb-plateau" },
      cav[0] ? piece(cav[0], 0) : null, cav[1] ? piece(cav[1], 1) : null,
      roi ? piece(roi, 3) : null,
      cav[2] ? piece(cav[2], 2) : null),
    h("div", { class: "arb-bas" }, h("span", { class: "salle-total" }, "✦ ", String(total), h("small", {}, `/${cav.length * 3}`)),
      roi ? h("span", { class: "salle-total arb-roi" }, "✧ ", String(etoilesEtage(saison, roi).filter(Boolean).length), h("small", {}, "/3")) : null));
  vider(corps).append(scene, boutonVue(redessiner));
  const n = cavaliers && etat.etage === cavaliers.id ? cavaliers : niveaux.find((x) => x.id === etat.etage);
  if (n) corps.append(fiche(ctx, D, saison, n, redessiner));
}
