/**
 * Simulation des modes de fin de jeu sur les vrais niveaux du jeu (data/modes) :
 * Salle de l'oubli (Belobog, Xianzhou), Mémoire du chaos, Fiction pure, Ombre apocalyptique,
 * Arbitrage d'anomalie, en difficulté Normale ou Stellaire (nœud supplémentaire / « Échec et mat :
 * Désespérance »).
 *
 * Chaque moitié est jouée par une équipe avec le moteur de combat (battle.js, mode « rencontre ») ;
 * le résultat est exprimé comme dans le jeu : cycles écoulés (finir dans le 1er cycle = 0 ; Mémoire
 * du chaos, Arbitrage),
 * points (Fiction pure, Ombre apocalyptique) et étoiles obtenues.
 */
import { Battle, runRencontre, simulate, poserAbandon, derniereTrajectoire, avanceeA } from "./battle.js";

const ELEM_FR = { physiques: "phys", "de feu": "fire", "de glace": "ice", "de foudre": "light", "de vent": "wind", quantiques: "quantum", imaginaires: "imag" };

/** Bonus d'élément lu dans le texte de la bénédiction de l'étage (« Augmente les DGT de vent de tous les alliés de 50% »). */
export function bonusElementaire(texte) {
  const r = {};
  const m = /DGT (physiques|de feu|de glace|de foudre|de vent|quantiques|imaginaires) de tous les alliés de (\d+)\s?%/i.exec(texte || "");
  if (m) r[ELEM_FR[m[1].toLowerCase()]] = Number(m[2]) / 100;
  return r;
}

/** Cycles max et objectifs d'un niveau ; nombres lus dans les textes d'objectifs du jeu. */
export function objectifsDe(mode, niv) {
  const o = niv.objectifs || [];
  const nb = (t) => { const m = /(\d[\d\s]*)/.exec(t || ""); return m ? Number(m[1].replace(/\s/g, "")) : null; };
  return o.map((t) => ({ texte: t, valeur: nb(t), type: /restants/.test(t) ? "restants" : /cycles ou moins/.test(t) ? "auPlus" : /points/.test(t) ? "points" : /terre/.test(t) ? "ko" : "autre" }));
}

/**
 * Objectifs (étoiles) de l'étage tel qu'il est joué : 3 en Normale ; en Stellaire, les 3 du nœud supplémentaire
 * (qui portent sur les 3 nœuds) + l'objectif spécial = 4e étoile.
 */
export function objectifsEtage(mode, parties) {
  // Arbitrage, 3 Cavaliers : les objectifs de chacun (9 étoiles), évalués sur son seul nœud et ses propres cycles.
  if (mode === "arbitrage" && parties.length > 1) {
    return parties.flatMap((p, k) => objectifsDe(mode, p.niv).map((o) => ({ ...o, noeud: k, cyclesMax: p.niv.cycles || 0, texte: `${p.niv.nom} : ${o.texte}` })));
  }
  const l = objectifsDe(mode, parties[0].niv);
  const sp = parties.find((p) => p.supplementaire && p.niv.objectifSpecial);
  if (sp) {
    const t = sp.niv.objectifSpecial;
    const cyc = /(\d+)\s*cycles?[^.]*restants/.exec(t);
    const pts = /(\d[\d\s]*)\s*points/.exec(t);
    l.push(cyc ? { texte: t, valeur: Number(cyc[1]), type: "restants", special: true }
      : pts ? { texte: t, valeur: Number(pts[1].replace(/\s/g, "")), type: "points", special: true }
      : { texte: t, valeur: null, type: "autre", special: true });
  }
  return l;
}

/** Ce qu'il faut d'un nœud pour compter les étoiles : victoire, cycles écoulés, points, persos à terre (médianes). */
export function estDe(r) {
  if (!r) return null;
  return { victoire: r.victoire, cycles: r.cycles ? r.cycles.med : 0, points: r.points ? r.points.med : 0, ko: r.ko || 0, av: r.av ? r.av.moy : 0 };
}

/**
 * Étoiles obtenues par l'étage, d'après l'estimation de chaque nœud (estDe). Les cycles sont partagés entre les
 * nœuds (réserve commune : 30 en Normale, 45 en Stellaire) ; les points s'additionnent.
 */
export function etoilesDe(objectifs, noeuds, cyclesMax) {
  if (!noeuds.length || noeuds.some((x) => !x)) return objectifs.map(() => false);
  const cycles = noeuds.reduce((t, x) => t + x.cycles, 0);
  const gagne = noeuds.every((x) => x.victoire >= 0.5) && !(cyclesMax > 0 && cycles > cyclesMax); // réserve commune épuisée : étage perdu
  const points = noeuds.reduce((t, x) => t + x.points, 0);
  return objectifs.map((o) => {
    if (o.noeud !== undefined) {
      const x = noeuds[o.noeud];
      return etoilesDe([{ ...o, noeud: undefined }], [x], o.cyclesMax)[0];
    }
    if (o.type === "points") return points >= o.valeur;
    if (o.type === "restants") return gagne && cyclesMax - cycles >= o.valeur;
    if (o.type === "auPlus") return gagne && noeuds.every((x) => x.cycles <= o.valeur);
    if (o.type === "ko") return gagne && noeuds.every((x) => x.ko === 0);
    return false;
  });
}
export const nbEtoiles = (e) => e.filter(Boolean).length;

/** Construit les vagues d'une moitié avec les données d'ennemis. */
export function vaguesDe(moitie, ENNEMIS) {
  const e = moitie.epreuve; // domain/epreuve.js : mêmes ennemis, mais ils ne tombent pas, frappent plus ou moins fort et craignent les éléments de l'équipe
  const change = (d) => (e && d ? { ...d, pv: d.pv * e.pv, atq: d.atq * e.danger, faiblesses: e.faibles, res: Object.fromEntries(Object.entries(d.res || {}).filter(([k]) => !e.faibles.includes(k))) } : d);
  return (moitie.vagues || []).map((v) => v.map((cle) => ({ cle, d: change(ENNEMIS[cle]) })).filter((x) => x.d));
}

const CYCLES_PAR_MODE = { chaos: 30, fiction: 4, ombre: 4, arbitrage: 6 };
/** Ombre apocalyptique : jauge de 2 000 AV, boss en 2 phases (1 000 points chacune), AV restante = points. */
const AV_OMBRE = 2000;

/**
 * Joue une moitié n fois. team : [{kit, st}] ; niv : l'étage / le niveau ; mode : chaos | fiction | ombre | arbitrage.
 * Renvoie la distribution des résultats (p10 / médiane / p90).
 */
/**
 * Ombre, Guide de la putréfaction : modèle dédié du moteur (Rêve de mort −90 %, Bulle de désespoir,
 * Parfum de mort, Surcharge, bras), avec les PV du jeu. K (Bulle retirée par attaque pendant le
 * Parfum) : le dernier paramètre de « Rêve de mort imminente » [1, 0,8, 0,2, 1, 0, 5] vaut 5, mais seul K ≈ 12 reproduit les
 * runs réelles (1632 / 1385 AV) avec les PV du jeu (K = 5 : +300 AV) ;
 * Hh (soin par attaque, 5 %) : non publié, hypothèse.
 */
function ombreGuide(team, e, n, seed0, buff) {
  const r = simulate(team, buff || null, { H: e.pv, K: 12, Hh: 0.05 }, n, seed0, Math.min(2000, AV_COUPURE)); // K calé sur les runs réelles avec les PV du jeu (voir revue Ombre)
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))];
  const traj = derniereTrajectoire(); // un des n combats : référence de l'abandon (marge d'un facteur 3)
  const sc = r.scores, av = r.av;
  const z = { p10: 0, med: 0, p90: 0 };
  return {
    n, cyclesMax: 4, victoire: av.filter((x) => x < 2000).length / n, cycles: z, ko: 0,
    points: { p10: q(sc, 0.1), med: q(sc, 0.5), p90: q(sc, 0.9) },
    progres: { p10: q(sc, 0.1) / 4000, med: q(sc, 0.5) / 4000, p90: q(sc, 0.9) / 4000 },
    av: { moy: av.reduce((t, x) => t + x, 0) / Math.max(1, n), limite: 2000 },
    bruts: [], traj,
  };
}

/** Bénédictions de l'Ombre simulées (nom du jeu → clé du moteur). */
const BUFFS_OMBRE = { "Chute de la cité des démons": "chute", "Heure magique": "heure", "Innervation": "innervation", "Force inarrêtable": "force", "Force irrésistible": "momentum",
  "Empire de la richesse": "richesse", "Terre de fertilité": "fertilite", "Génie littéraire": "genie", "Félicité rayonnante": "felicite", "Moment opportun": "opportun",
  "La souplesse vainc la fermeté": "souplesse", "Colère alpine": "colere", "Rêverie noire d'une vie passée": "reverie", "Chaos enchevêtré": "chaosEnch",
  "Bataille de l'esprit": "esprit", "Prêt au combat": "pret", "Tempête rapide": "tempete", "Fission de la Finalité": "fission", "Regard perçant": "regard" };

/**
 * Coupure pendant la recherche (posée par contexteMode) : un combat qui dépasse cette AV ne peut plus battre la
 * meilleure équipe déjà trouvée → il s'arrête là (compté comme défaite). Seulement pour les modes où le
 * score est le temps (chaos, arbitrage, ombre) ; jamais pendant la simulation finale.
 */
let AV_COUPURE = Infinity;
const GAINS_BUFF = new Map(); // bénédiction de l'Ombre → nombre de fois où elle a été la meilleure (ordre d'essai)
// Abandon progressif (recherche seulement) : la meilleure équipe a fini en AV_ref ; à mi-chemin, un essai qui n'a pas
// retiré 20 % des PV ennemis (45 % aux 4/5) devrait ensuite frapper plus de 3 fois plus fort pour finir avant la
// coupure → il s'arrête. Marge large : une équipe qui monte en puissance (cumuls, ultimes) n'est pas écartée.
const ABANDON_POINTS = [0.15, 0.25, 0.4, 0.6, 0.8]; // 0.08 en plus : moins bon en Fiction (testé) // instants (part de l'AV de la référence) où l'on compare
const ABANDON_RAPPORT = 1 / 3; // abandon sous le tiers ; 1/2 écartait à tort une équipe de l Ombre qui rattrape son retard
/**
 * av : coupure en AV ; ref : { av, traj } de la meilleure équipe (trajectoire relevée toutes les TRAJ_PAS d'AV).
 * La comparaison se fait à la trajectoire de la référence (pas à une droite) : les vagues, les phases et la montée en
 * puissance sont les mêmes pour tous les essais du même combat.
 */
export function poserCoupure(av, ref = null) {
  AV_COUPURE = av;
  const ok = ref && ref.traj && ref.traj.length > 2 && ref.av > 0;
  poserAbandon(ok ? ABANDON_POINTS.map((f) => ({ t: f * ref.av, p: ABANDON_RAPPORT * avanceeA(ref.traj, f * ref.av) })).filter((x) => x.p > 0) : null);
}
/** Fiction pure : 40 000 points par moitié au plus ; une fois plafonnée, seule l'AV départage → coupure possible. */
const PLAFOND_FICTION = 40000;
const plafonne = (r) => r.points && r.points.med >= PLAFOND_FICTION;
/** La meilleure équipe vue fixe une coupure : elle a gagné (chaos, arbitrage, ombre) ou plafonné (fiction). */
export function referenceCoupure(mode, r) {
  if (!r || !r.av) return false;
  return mode === "fiction" ? plafonne(r) : r.victoire >= 0.5;
}

/** Diagnostic : journaliser([]) range le journal du 1er combat de chaque simulerMoitie ; journaliser(null) arrête. */
let JOURNAL = null;
export function journaliser(t) { JOURNAL = t; }

/** Recherche d'équipes en Fiction pure : score visé (0 = combat entier). Rythme en dessous duquel il est hors d'atteinte ; Achéron, la plus tardive, reste au-dessus. */
let CIBLE_POINTS = 0;
const rythmePoints = (cible) => [[150, 0.35], [225, 0.55], [315, 0.75]].map(([t, q]) => ({ t, pts: (q * cible * t) / 450 }));

export function simulerMoitie(team, mode, niv, moitie, DATA, n = 30, seed0 = 1, buffOmbre = undefined) {
  if (mode === "ombre" && buffOmbre === undefined && niv.buffsNoeud) {
    // Ombre : le joueur choisit 1 des 3 bénédictions du nœud → on garde la meilleure pour l'équipe.
    const cles = niv.buffsNoeud.map((b) => BUFFS_OMBRE[b.nom]).filter(Boolean);
    let best = null;
    const coupure0 = AV_COUPURE;
    try {
      // La bénédiction qui gagne le plus souvent d'abord : sa coupure resserre tout de suite les deux autres.
      const ordre = (cles.length ? cles : [null]).slice().sort((x, y) => (GAINS_BUFF.get(y) || 0) - (GAINS_BUFF.get(x) || 0));
      for (const k of ordre) {
        const r = simulerMoitie(team, mode, niv, moitie, DATA, n, seed0, k);
        if (!best || r.points.med > best.points.med) best = { ...r, buffOmbre: k };
        // Recherche : la bénédiction suivante ne compte que si elle finit plus tôt → même coupure.
        if (Number.isFinite(coupure0) && best.victoire >= 0.5 && best.av) AV_COUPURE = Math.min(AV_COUPURE, best.av.moy + 1);
      }
    } finally { AV_COUPURE = coupure0; }
    if (best && best.victoire >= 0.5) GAINS_BUFF.set(best.buffOmbre, (GAINS_BUFF.get(best.buffOmbre) || 0) + 1);
    return best;
  }
  if (mode === "fiction" && niv.fever && !niv.fever.buff && (niv.fever.buffs || []).some((b) => FEVER_CLES[b.nom])) {
    // Fever : le joueur choisit 1 des 3 bénédictions → on garde la meilleure pour l'équipe.
    const cles = [...new Set((niv.fever.buffs || []).map((b) => FEVER_CLES[b.nom]).filter(Boolean))];
    let best = null;
    // Inutile d'essayer « Fan » sans mnémesprit ni « Euphorie » sans perso de l'Allégresse (comidégâts).
    const ela = team.some((m) => MNEMESPRITS_ELA.has(m.kit));
    const utile = (k) => (k === "ballade" || k === "cinabre" ? team.some((m) => MNEMESPRITS.has(m.kit)) : !["euphorie", "fan", "rythme"].includes(k)) || (k === "toccata" || k === "fugato" ? true : k === "rythme" ? ela : k === "delire") || (k === "fan" ? team.some((m) => MNEMESPRITS.has(m.kit)) : team.some((m) => MNEMESPRITS_ELA.has(m.kit)));
    const coupure0 = AV_COUPURE;
    try {
      for (const k of cles.filter(utile)) {
        const r = simulerMoitie(team, mode, { ...niv, fever: { ...niv.fever, buff: k } }, moitie, DATA, n, seed0, buffOmbre);
        if (!best || noteMoitie(mode, r) > noteMoitie(mode, best)) best = { ...r, feverBuff: k };
        if (Number.isFinite(coupure0) && plafonne(best) && best.av) AV_COUPURE = Math.min(AV_COUPURE, best.av.moy + 1);
        if (CIBLE_POINTS && plafonne(best)) break; // recherche : une autre bénédiction ne peut pas faire mieux que le plafond
        if (CIBLE_POINTS && best.points.med > CIBLE_POINTS) poserAbandon(rythmePoints(best.points.med)); // les suivantes doivent suivre la meilleure
      }
    } finally { AV_COUPURE = coupure0; }
    return best;
  }
  if (mode === "arbitrage" && niv.buffsRoi && niv.roiChoisi === undefined && niv.buffsRoi.length > 1) {
    // Échec et mat : le joueur choisit 1 bénédiction du Roi → on garde la meilleure pour l'équipe.
    let best = null;
    const coupure0 = AV_COUPURE;
    try {
      for (const b of niv.buffsRoi.filter((b) => b.nom !== "Joie suprême" || team.some((m) => MNEMESPRITS_ELA.has(m.kit)))) {
        const r = simulerMoitie(team, mode, { ...niv, roiChoisi: b.nom }, moitie, DATA, n, seed0, buffOmbre);
        if (!best || noteMoitie(mode, r) > noteMoitie(mode, best)) best = { ...r, buffRoi: b.nom };
        if (Number.isFinite(coupure0) && best.victoire >= 0.5 && best.av) AV_COUPURE = Math.min(AV_COUPURE, best.av.moy + 1);
      }
    } finally { AV_COUPURE = coupure0; }
    return best;
  }
  const guide = mode === "ombre" && (moitie.vagues || []).flat().find((k) => DATA.ennemis[k] && DATA.ennemis[k].nom === "Guide de la putréfaction");
  if (guide && globalThis.ANCIEN_GUIDE) return ombreGuide(team, DATA.ennemis[guide], n, seed0, buffOmbre);
  // Arbitrage : ChallengePeak_*_Turn_Limit (6, ou 2) est le nombre de cycles ÉCOULÉS permis. Le compteur part de 7 (ProgressValueList [3, 5] restants
  // pour « 4 / 2 cycles ou moins ») et BattleTarget_TurnLimit_PeakBattle n'ajoute 1 qu'à la fin du tour du marqueur : 300 + 6 × 100 = 900 AV.
  const cycles = (niv.cycles || niv.tours || CYCLES_PAR_MODE[mode] || 10) + (mode === "arbitrage" ? 1 : 0);
  const limite = mode === "ombre" ? AV_OMBRE : (mode === "arbitrage" ? 300 : 150) + 100 * (cycles - 1) // 1er cycle : 300 AV en Arbitrage, 150 ailleurs
    + (mode === "chaos" ? 150 * Math.max(0, (moitie.vagues || []).length - 1) : 0); // Chaos : chaque vague remet le cycle en cours à 150 AV (borne haute, la rencontre compte les cycles)
  const vagues = vaguesDe(moitie, DATA.ennemis);
  // Ombre : le boss a ses phases (PhaseList du jeu), gérées par le moteur.
  const parts = (niv.particularites || []).map((p) => p.texte).join(" ");
  const cfg = {
    mode, vagues, cycles, capacites: DATA.capacites, ennemis: DATA.ennemis, ia: DATA.ia || null,
    bonusElem: bonusElementaire(niv.buff && niv.buff.texte),
    buffTexte: (niv.buff && niv.buff.texte) || "",
    buffId: niv.buff && niv.buff.id,
    particularites: niv.particularites || [],
    corruption: corruptionDe(DATA.corruption, mode, niv),
    aideAha: corruptionDe(DATA.corruption, mode, niv) ? AIDE_AHA[DATA.aideAha ?? 3] || null : null,
    boss: DATA.boss || null,
    inebranlable: mode === "ombre",
    facteur: (DATA.calage && ((DATA.calage.parMode || {})[mode] || DATA.calage.facteurDegats)) || 1,
    elitesSeules: (niv.particularites || []).some((p) => /pas des ennemis élites/.test(p.texte)), // MazeBuff 3033004, « Sous bonne garde »
    fever: niv.fever ? { regle: niv.fever.regle || "aha", buff: niv.fever.buff || ((niv.fever.regle || "aha") === "aha" ? buffFever(team) : null) } : null,
    vaguesInfo: mode === "fiction" ? moitie.vaguesInfo || null : null, // StageInfiniteWaveConfig : bonus d'ATQ / de PV de chaque vague
    buffOmbre: buffOmbre || null,
    buffRoi: niv.roiChoisi !== undefined ? niv.roiChoisi : niv.buffsRoi ? buffRoi(team, niv.buffsRoi) : "",
    roiCumuls: (niv.buffsRoi || []).some((b) => Number(b.id) === 3033068) ? 3 : 4, // Enfoncer le couteau dans la plaie : 4 cumuls en saison 5, 3 en saison 8
  };
  const res = [];
  let traj0 = null;
  for (let i = 0; i < n; i++) {
    const b = new Battle(team, cfg.buffOmbre || null, { rencontre: cfg, ptsTechnique: undefined }, seed0 + i, JOURNAL && i === 0);
    const r = runRencontre(b, DATA.capacites, Math.min(limite, AV_COUPURE));
    if (JOURNAL && i === 0) JOURNAL.push(b.log);
    if (i === 0) traj0 = derniereTrajectoire();
    let points = r.points;
    if (mode === "ombre") {
      // 1 000 points par phase selon les PV retirés, puis l'AV restante si le boss tombe.
      const enc = b.enc;
      const fr = r.vaincu ? 1 : 1 - Math.min(1, enc.pvTotal() / Math.max(1, enc.pvMaxTotal()));
      points = Math.round(2000 * fr + (r.vaincu ? Math.max(0, AV_OMBRE - r.av) : 0)); // 1 000 par phase
    }
    // Cycles comptés comme en jeu : cycles ÉCOULÉS (finir pendant le 1er cycle = 0 cycle) ; une
    // défaite compte toute la limite.
    const ecoules = r.vaincu ? Math.max(0, r.cycles - 1) : cycles;
    res.push({ ...r, cycles: ecoules, points: Math.round(points), cyclesMax: cycles });
  }
  const traj = traj0;
  const tri = (k) => res.map((x) => x[k]).sort((a, b) => a - b);
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))];
  const cyc = tri("cycles"), pts = tri("points"), pro = tri("progres"), avs = tri("av");
  return {
    n, cyclesMax: cycles,
    victoire: res.filter((x) => x.vaincu).length / n,
    cycles: { p10: q(cyc, 0.1), med: q(cyc, 0.5), p90: q(cyc, 0.9) },
    points: { p10: q(pts, 0.1), med: q(pts, 0.5), p90: q(pts, 0.9) },
    ko: q(tri("ko"), 0.5),
    progres: { p10: q(pro, 0.1), med: q(pro, 0.5), p90: q(pro, 0.9) },
    // juste : un combat perdu compte toute la limite (sinon une équipe qui meurt vite « gagnait du temps »).
    av: { moy: avs.reduce((t, x) => t + x, 0) / Math.max(1, avs.length), juste: res.reduce((t, x) => t + (x.vaincu ? x.av : limite), 0) / n, limite }, traj,
    bruts: res,
  };
}

/* ------------------------------------------------------------------------------------------
 * Recherche des meilleures équipes pour un niveau : une équipe par moitié (2 en Mémoire du
 * chaos / Fiction pure / Ombre, 3 en Stellaire avec le nœud supplémentaire, 1 en Arbitrage),
 * sans perso en double. Montée de colline à partir d'une équipe par DPS, puis meilleure
 * combinaison d'équipes disjointes, puis simulation finale (p10 / médiane / p90).
 * ------------------------------------------------------------------------------------------ */
import { equipePourSim, coneDe, progression } from "./profils.js";
import { optimiserMembre, resoudre, cleHypo, libelleHypo, candidatsMembre, TOP } from "./equipement.js";
import { vivier } from "./recherche.js";
import { CONES, VOIE_KIT, coneParId } from "./catalogue-cones.js";

const SOUTIENS = ["tribbie", "rmc", "sunday", "robin", "ruanmei", "bronya", "sparkle", "cyrene", "cerydra", "hyacine", "pela", "jiaoqiu", "silverwolf", "tingyun", "asta", "yukong", "hanya", "harmonie", "mcharmo"];
export const SURVIE = ["luocha", "gallagher", "aventurine", "fuxuan", "bailu", "natasha", "gepard", "danhengpermansorterrae", "lynx", "huohuo", "lingsha", "hyacine", "march7th", "mcpreserv"];

/** Équipes de départ variées : chaque DPS avec une survie et deux soutiens qui tournent. */
const FORCE_MIN_RAPIDE = 0.12; // Prydwen : sous le seuil d'affichage en Fiction pure / Ombre, ou T5 en Mémoire du chaos

export function departsDivers(ids) {
  const survie = SURVIE.filter((x) => ids.includes(x));
  const sout = SOUTIENS.filter((x) => ids.includes(x) && !survie.includes(x));
  const dps = ids.filter((x) => !survie.includes(x) && !sout.includes(x));
  const out = [];
  const vu = new Set();
  dps.forEach((d, i) => {
    const t = [d, survie[i % Math.max(1, survie.length)], sout[(2 * i) % Math.max(1, sout.length)], sout[(2 * i + 1) % Math.max(1, sout.length)]];
    const u = [...new Set(t.filter(Boolean))];
    for (const x of ids) if (u.length < 4 && !u.includes(x)) u.push(x);
    const k = u.slice().sort().join(",");
    if (u.length === 4 && !vu.has(k)) { vu.add(k); out.push(u); }
  });
  return out;
}

const KO_PENALITE_AV = 200;

/** Note à maximiser : points (Fiction, Ombre) ou cycles épargnés (Mémoire du chaos, Arbitrage). */
export function noteMoitie(mode, r) {
  // Fiction pure : une moitié plafonne à 40 000 points ; à score égal, la plus rapide l'emporte
  // (départage < 1 point, l'AV moyenne restante).
  if (mode === "fiction") return r.points.med + (r.av && r.av.limite ? Math.max(0, r.av.limite - r.av.moy) / r.av.limite : 0);
  if (mode === "ombre") return r.points.med;
  // Victoire : 1 000 + AV épargnée (moyenne, plus fine que les cycles entiers) ; sinon l'avancée.
  // Chaque perso à terre (médiane) coûte 2 cycles d'AV : l'étoile « personne à terre » compte plus qu'un peu de
  // vitesse ; la note reste au-dessus de 1 000 (victoire).
  if (r.victoire >= 0.5) return 1000 + Math.max(1, (r.av ? r.av.limite - (r.av.juste ?? r.av.moy) : (r.cyclesMax + 1 - r.cycles.med) * 100) - KO_PENALITE_AV * (r.ko || 0));
  return r.victoire * 500 + r.progres.med * 500;
}

/** Fiction pure « Fever » : bénédictions au choix simulées, et règles de Ferveur de la saison (les autres saisons gardent le tronc commun). */
export const FEVER_CLES = { "Euphorie": "euphorie", "Délire": "delire", "Fan de devinettes": "fan", "Toccata": "toccata", "Fugato": "fugato", "Rythme enjoué": "rythme",
  "Air vide": "vide", "Fausses promesses": "promesses", "Espoir creux": "espoir", "Révélation sacrée": "revelation", "Ballade": "ballade", "Euphonie": "euphonie", "Symphonie solitaire": "symphonie", "Ravages": "ravages",
  "Éclat": "eclat", "Universalité": "universalite", "Potentiel": "potentiel", "Partition divine": "partition", "Paradoxe": "paradoxe", "Réminiscence": "reminiscence", "Mémoire": "euphonie", "Épiphanie": "epiphanie",
  "« Streets Abuzz »": "streets", "Agitation": "agitation", "Manifestation": "manifestation", "Gnosis": "gnosis", "Santé mentale": "sante", "Exposition": "exposition", "Intertextualité": "intertextualite",
  "Mauvais emplacement": "emplacement", "Tissu déchiré": "tissu", "Inscription au cinabre": "cinabre", "Diatribe": "diatribe", "Improvisation": "improvisation", "Variation": "variation",
  "Propos hostiles": "hostiles", "Brillante tirade": "brillante", "Grande gueule": "grande" };
/** Famille de la saison : première bénédiction secondaire (BaseAddOn), MazeBuff. */
const FEVER_REGLES = { 3031202: "comp", 3031207: "ret", 3031212: "cassure", 3031217: "echo", 3031222: "aha", 3031227: "malus", 3031232: "suivi" };
/** Niveau de corruption (Corrosion de la Voracité) du niveau, avec ses règles ; null sinon. */
/**
 * Aide d'Aha contre la Corrosion de la Voracité (événement 4.6, « Puissance des vœux ») : bonus de tous les alliés
 * dans les étapes corrompues. Jeu 4.7, ExcelOutput/MazeBuff.json : 3034011 « Aha Be Useful » [150, 120, 300, 0, 0,15],
 * 3034012 « Aha's Tiny Aid » [150, 120, 300, 8, 0,15], 3034013 « Aha's Big Help » [300, 240, 600, 12, 0,3]
 * = ATQ, DÉF, PV max, VIT, DGT CRIT. Niveau réglable (Réglages), 3 par défaut.
 */
export const AIDE_AHA = {
  0: null,
  1: { atk: 150, def: 120, pv: 300, vit: 0, cd: 0.15 },
  2: { atk: 150, def: 120, pv: 300, vit: 8, cd: 0.15 },
  3: { atk: 300, def: 240, pv: 600, vit: 12, cd: 0.3 },
};

export function corruptionDe(C, mode, niv) {
  if (!C || !niv.saisonId) return null;
  const parSaison = (C[mode] || {})[niv.saisonId];
  if (!parSaison) return null;
  const e = parSaison[mode === "arbitrage" ? niv.nom : niv.etage];
  if (!e || (e.moitie && niv.rangMoitie && e.moitie !== niv.rangMoitie)) return null; // une étape (StageID) par moitié : seule celle de la table est corrompue, aide d'Aha comprise
  const regle = C.regles && C.regles.niveaux[e.niveau];
  return regle ? { ...e, regle } : null;
}

const MNEMESPRITS = new Set(["rmc", "castorice", "aglaea", "hyacine", "cyrene", "evernight", "mcrem", "danhengpt"]);
/** Bénédiction de Fiction pure « Fever » choisie pour une équipe : mnémesprits → Fan de devinettes, sinon Délire. */
/**
 * Bénédiction du Roi (Arbitrage, Échec et mat) : Joie suprême pour une équipe de l'Allégresse (≥ 2
 * persos), sinon Baiser de fin. Valeur par défaut seulement : simulerMoitie essaie toutes les
 * bénédictions simulées (Joie suprême, Baiser de fin, Le Marteau et l'Enclume ; saison 10 : Nuit d'extase,
 * Serment du navigateur, Endocytose).
 */
export function buffRoi(team, buffs) {
  const noms = (buffs || []).map((b) => b.nom);
  const ela = team.filter((m) => MNEMESPRITS_ELA.has(m.kit)).length;
  if (ela >= 2 && noms.includes("Joie suprême")) return "Joie suprême";
  if (ela >= 2 && noms.includes("Esclaffade")) return "Esclaffade";
  return noms.includes("Baiser de fin") ? "Baiser de fin" : noms[0] || "";
}
const MNEMESPRITS_ELA = new Set(["sparxie", "yaoguang", "perle", "evanescia", "sw999", "aion", "avw", "mcelation"]);

export function buffFever(team) {
  return team.some((m) => MNEMESPRITS.has(m.kit)) ? "fan" : "delire";
}

/** Moitiés jouées pour une difficulté : Normale (moitiés de l'étage) ou Stellaire (+ nœud supplémentaire). */
export function moitiesDe(mode, saison, niv, difficulte = "normal") {
  niv = { ...niv, saisonId: saison.id };
  if (mode === "arbitrage" && Array.isArray(niv.cavaliers)) {
    // Les 3 Cavaliers ensemble : 3 équipes distinctes (un perso ne sert qu'à un Cavalier), chacun ses objectifs et cycles.
    return niv.cavaliers.map((c) => ({ niv: { ...c, saisonId: saison.id }, moitie: { vagues: c.vagues } }));
  }
  if (mode === "arbitrage") {
    // Bénédictions du Roi : proposées pour Échec et mat comme pour Désespérance (hsrtierlist 4.7 ;
    // les fichiers du jeu ne les rattachent qu'à la version difficile).
    if (niv.difficile && niv.difficile.buffsAuChoix) niv.buffsRoi = niv.difficile.buffsAuChoix;
    if (difficulte === "stellaire" && niv.difficile) return [{ niv: { ...niv, ...niv.difficile, saisonId: saison.id, objectifs: niv.difficile.objectifs }, moitie: { vagues: niv.difficile.vagues } }];
    return [{ niv, moitie: { vagues: niv.vagues } }];
  }
  if (mode === "fiction" && saison.type === "Fever") niv = { ...niv, fever: { buffs: saison.buffsAuChoix, regle: FEVER_REGLES[((saison.buffsSecondaires || [])[0] || {}).id] || "commun" } };
  const sup = difficulte === "stellaire" ? (saison.etages || []).find((e) => e.etage === 99) : null;
  // Ombre : une liste de 3 bénédictions au choix par nœud (nœud 1, nœud 2, nœud supplémentaire).
  const bn = (i) => (mode === "ombre" && Array.isArray((saison.buffsAuChoix || [])[i]) ? { buffsNoeud: saison.buffsAuChoix[i] } : {});
  if (!sup) return (niv.moities || []).map((m, i) => ({ niv: { ...niv, rangMoitie: i + 1, ...bn(i) }, moitie: m }));
  // Mode stellaire : les deux moitiés de l'étage + le nœud supplémentaire, avec la bénédiction de
  // l'étage partout, la réserve de cycles du nœud supplémentaire (45 en Mémoire du chaos, partagée)
  // et ses objectifs (« au moins 33 cycles restants »…).
  const commun = { cycles: sup.cycles || niv.cycles, tours: sup.tours || niv.tours, buff: niv.buff || sup.buff, objectifs: sup.objectifs, stellaire: true };
  const l = (niv.moities || []).map((m, i) => ({ niv: { ...niv, rangMoitie: i + 1, ...commun, ...bn(i) }, moitie: m }));
  for (const m of sup.moities || []) l.push({ niv: { ...sup, ...commun, saisonId: saison.id, fever: niv.fever, particularites: sup.particularites, ...bn(l.length) }, moitie: m, supplementaire: true });
  return l;
}

/**
 * Contexte d'un calcul de mode : vivier, parties et `evaluer(membres, k, n, hypos)` avec cache.
 * Mêmes graines pour une partie donnée (7 + k × 101) : deux équipements se comparent sur les mêmes combats.
 */
function contexteMode({ mode, saison, niv, difficulte = "normal", personnages, DATA, exclus = [], onProgress = () => {} }, total = 0) {
  const ids = vivier(personnages, exclus);
  const parties = moitiesDe(mode, saison, niv, difficulte);
  const cache = new Map();
  const ctx = { ids, parties, faits: 0, total };
  // coupure : AV au-delà de laquelle le combat ne peut plus battre la référence (voir poserCoupure).
  ctx.evaluer = (membres, k, n = 3, hypos = {}, coupure = Infinity, ref = null) => {
    const hk = Object.entries(hypos).map(([i, h]) => `${i}:${cleHypo(h)}`).sort().join(";");
    const cle = `${k}|${n}|${membres.slice().sort().join(",")}|${hk}`;
    const vu = cache.get(cle);
    if (!vu || (vu.coupe && coupure > vu.coupe)) {
      const { team } = equipePourSim(membres, personnages, {}, hypos);
      const p = parties[k];
      poserCoupure(coupure, ref);
      let r;
      try { r = simulerMoitie(team, mode, p.niv, p.moitie, DATA, n, 7 + k * 101); } finally { poserCoupure(Infinity); }
      delete r.bruts;
      cache.set(cle, { membres: membres.slice(), r, note: noteMoitie(mode, r), coupe: Number.isFinite(coupure) ? coupure : 0 });
      ctx.faits += 1;
      if (ctx.faits % 5 === 0) onProgress({ fait: Math.min(ctx.faits, ctx.total || ctx.faits), total: ctx.total || ctx.faits });
    }
    return cache.get(cle);
  };
  return ctx;
}

/**
 * Étape 1 : les meilleures équipes (une par partie, sans perso en double), équipement actuel.
 * Rend { parties, equipes: [{ membres, note }] } ou { parties, equipes: [], message }.
 */
export function chercherEquipesMode(args) {
  const parties = moitiesDe(args.mode, args.saison, args.niv, args.difficulte);
  const candidats = parties.map((_, k) => chercherPartieMode(args, k));
  let trouvees = combinerEquipesMode(args, candidats);
  for (let tour = 0; tour < 3; tour++) {
    const taches = reequilibrages(args.mode, candidats, trouvees, tour);
    if (!taches.length) break;
    for (const t of taches) fusionnerCandidats(candidats, t.k, chercherPartieMode({ ...args, exclus: [...(args.exclus || []), ...t.exclus], amorces: t.amorces }, t.k));
    const avant = trouvees.equipes.filter((e) => e.gagne).length;
    trouvees = combinerEquipesMode(args, candidats);
    if (complet(trouvees)) break;
    void avant;
  }
  return trouvees;
}

/**
 * Répartition entre nœuds (gagner partout d'abord). Les nœuds cherchent d'abord chacun de leur côté ; si la
 * combinaison sans doublon laisse un nœud perdu alors qu'il a des équipes gagnantes, ce sont les autres nœuds qui
 * lui ont pris ses persos clés. Recherches ciblées :
 *   - le nœud perdu, sans les persos des autres nœuds (sa meilleure équipe avec ce qui reste) ;
 *   - chaque autre nœud, sans les persos des 2 meilleures équipes gagnantes du nœud perdu (on lui laisse la place).
 * Renvoie [{ k, exclus }] (vide si tout est gagné ou si le nœud perdu ne gagne avec aucune équipe).
 */
export function reequilibrages(mode, candidats, trouvees, tour = 0) {
  // tour 0 : chaque nœud perdu, sans les persos des autres (souvent suffisant, une seule recherche) ;
  // tour 1 : les autres nœuds libèrent la meilleure équipe gagnante du nœud perdu ; tour 2 : la suivante.
  const eqs = (trouvees && trouvees.equipes) || [];
  const taches = [];
  const vu = new Set();
  const ajouter = (k, exclus) => {
    const ex = [...new Set(exclus)].sort();
    const cle = `${k}|${ex.join(",")}`;
    if (vu.has(cle)) return;
    vu.add(cle);
    const exS = new Set(ex);
    const amorces = (candidats[k] || []).filter((c) => !c.membres.some((x) => exS.has(x))).slice(0, 8).map((c) => c.membres);
    taches.push({ k, exclus: ex, amorces });
  };
  // Étoiles manquantes alors que tout est gagné : chaque nœud cherche mieux avec les persos laissés par les autres.
  const manque = trouvees && trouvees.etoilesMax && trouvees.etoiles != null && trouvees.etoiles < trouvees.etoilesMax;
  if (manque && tour === 0) eqs.forEach((e, k) => ajouter(k, eqs.flatMap((x, j) => (j === k ? [] : x.membres))));
  eqs.forEach((e, k) => {
    if (e.absent) { if (tour === 0) ajouter(k, eqs.flatMap((x, j) => (j === k ? [] : x.membres))); return; }
    if (gagneNote(mode, e.note)) return;
    // 1er tour : la meilleure équipe gagnante du nœud perdu ; 2e tour : la suivante (persos différents).
    const toutes = (candidats[k] || []).filter((c) => gagneNote(mode, c.note));
    if (!toutes.length) return; // ce nœud ne gagne avec aucune équipe : rien à libérer
    if (tour === 0) return ajouter(k, eqs.flatMap((x, j) => (j === k ? [] : x.membres)));
    const gagnantes = toutes.slice(tour - 1, tour);
    for (const g of gagnantes) eqs.forEach((_, j) => {
      if (j !== k) ajouter(j, [...g.membres, ...eqs.flatMap((x, i) => (i === j || i === k ? [] : x.membres))]);
    });
  });
  return taches;
}

/** Rien à améliorer : toutes les étoiles (ou, sans objectifs connus, tous les nœuds gagnés). */
export function complet(tr) {
  if (!tr || !tr.equipes || !tr.equipes.length) return false;
  if (tr.etoilesMax) return tr.etoiles != null && tr.etoiles >= tr.etoilesMax;
  return tr.equipes.every((e) => e.gagne);
}

/** Ajoute les équipes trouvées aux candidats d'un nœud (sans doublon, la meilleure note gardée). */
export function fusionnerCandidats(candidats, k, nouvelles) {
  const vus = new Map((candidats[k] || []).map((c) => [c.membres.slice().sort().join(","), c]));
  for (const c of nouvelles || []) {
    const cle = c.membres.slice().sort().join(",");
    if (!vus.has(cle) || vus.get(cle).note < c.note) vus.set(cle, c);
  }
  candidats[k] = [...vus.values()].sort((a, b) => b.note - a.note).slice(0, 150);
}

/**
 * Étape 1a (parallélisable, une partie par worker) : recherche locale des équipes d'UNE partie.
 * Rend les 40 meilleures équipes visitées [{ membres, note }].
 */
export function chercherPartieMode(args, k, idsK = null, budgetK = null) {
  // Recherche rapide en 3 temps (objectif : quelques secondes par partie, au lieu de plusieurs minutes) :
  //  1. criblage : chaque départ (un par DPS) en 1 seul combat ; un perso gagne la meilleure note des équipes où il passe ;
  //  2. recherche locale en 1 combat, voisins limités aux `largeur` persos les plus prometteurs, départs les plus
  //     prometteurs d'abord, arrêt à la date `fin` (temps limite) ;
  //  3. confirmation : les 12 meilleures équipes rejouées en `nConfirme` combats (la note retenue).
  // `parts` = [i, n] : ce worker ne prend qu'un départ sur n (répartition d'une partie sur plusieurs workers).
  const { budget = Infinity, largeur = 18, nCrible = 1, nConfirme = 4, fin = Infinity, parts = [0, 1], surMieux = null, amorces = [], coupureFixe = null } = args;
  const C = contexteMode(args, budgetK || budget);
  const ids = idsK || C.ids;
  const b = budgetK || budget;
  const temps = () => Date.now() < fin;
  const visites = new Map();
  let evals = 0;
  // Coupure : 10 % au-delà de l'AV de la meilleure équipe gagnante déjà vue (chaos, arbitrage, ombre).
  let coupure = Infinity;
  let ref = null;
  let refPerdante = 0;
  const evaluer = (m) => {
    // Croisement entre nœuds : coupure fixe (le nombre de cycles au-delà duquel l'étage ne peut plus viser ses
    // étoiles), pas celle de la meilleure équipe du nœud. Une équipe bien plus lente que la meilleure peut être la
    // seule place possible pour ses persos (les autres nœuds en ont besoin) : il faut sa vraie note.
    if (coupureFixe != null) { const rf = C.evaluer(m, k, nCrible, {}, coupureFixe, null); evals += 1; visites.set(m.slice().sort().join(","), rf); return rf; }
    const r = C.evaluer(m, k, nCrible, {}, coupure, ref);
    if (referenceCoupure(args.mode, r.r) && r.r.av.moy * 1.1 + 30 < coupure) {
      coupure = r.r.av.moy * 1.1 + 30;
      ref = { av: r.r.av.moy, traj: r.r.traj };
    } else if (!Number.isFinite(coupure) && r.r && r.r.traj && r.r.av && (!refPerdante || r.note > refPerdante)) {
      // Pas encore de gagnante (nœud très dur, répartition avec exclusions) : la meilleure défaite sert de référence
      // à l'abandon (pas à la coupure) — un essai sous le tiers de son avancée au même instant ne la dépassera pas.
      refPerdante = r.note;
      ref = { av: r.r.av.moy, traj: r.r.traj };
    }
    evals += 1;
    visites.set(m.slice().sort().join(","), r);
    return r;
  };
  const prior = new Map();
  const noter = (r) => { for (const x of r.membres) if (!prior.has(x) || prior.get(x) < r.note) prior.set(x, r.note); };
  // 1. criblage des départs. Amorces (répartition entre nœuds) : équipes déjà connues et permises, jouées d'abord
  // pour fixer tout de suite une référence gagnante (coupure et abandon) au lieu de jouer des défaites complètes.
  const permis = new Set(ids);
  const amorcesOk = parts[0] === 0 ? amorces.filter((m) => m.length === 4 && m.every((x) => permis.has(x))) : [];
  // Départs : les DPS les plus forts du mode d'abord (Prydwen) ; en recherche rapide, les DPS très faibles du mode
  // (sous le seuil de Prydwen, quasi jamais joués) sont sautés. Sans données Prydwen, ordre et liste inchangés.
  const F = args.forces || null;
  const force = (x) => (F && F[x] != null ? F[x] : 0.5);
  let divers = departsDivers(ids);
  if (F) {
    divers = divers.slice().sort((a, b) => force(b[0]) - force(a[0]));
    if (args.profondeur !== "approfondie") divers = divers.filter((d) => force(d[0]) > FORCE_MIN_RAPIDE);
  }
  const deps = [...amorcesOk, ...divers.filter((_, i) => i % parts[1] === parts[0])];
  const notes = [];
  let tete = null;
  for (const dep of deps) {
    if (evals >= b || !temps()) break;
    const r = evaluer(dep);
    noter(r);
    notes.push(r);
    // Aperçu dès le criblage (sans attendre la fin de tous les départs, long en approfondie) : chaque nouveau meilleur.
    if (surMieux && (!tete || r.note > tete.note)) { tete = r; surMieux({ k, membres: r.membres, note: r.note, est: estDe(r.r) }); }
  }
  notes.sort((x, y) => y.note - x.note);
  let meilleure = notes[0] || null;
  // Aperçu en direct : les meilleurs départs aussi (plusieurs équipes par nœud → combinaison sans doublon).
  if (surMieux) for (const x of notes.slice(0, 6)) surMieux({ k, membres: x.membres, note: x.note, est: estDe(x.r) });
  // 2. recherche locale depuis les meilleurs départs
  for (const dep of notes) {
    if (evals >= b || !temps()) break;
    let cour = dep;
    const voisins = () => ids.slice().sort((x, y) => ((prior.get(y) ?? -Infinity) - (prior.get(x) ?? -Infinity)) || (force(y) - force(x))).slice(0, largeur);
    for (let pas = 0; evals < b && temps(); pas++) {
      let mieux = null;
      const V = voisins();
      for (let i = 0; i < 4 && evals < b && temps(); i++) for (const c of V) {
        if (cour.membres.includes(c) || evals >= b || !temps()) continue;
        const essai = cour.membres.slice();
        essai[i] = c;
        const r = evaluer(essai);
        noter(r);
        if (r.note > (mieux ? mieux.note : cour.note)) mieux = r;
      }
      if (!mieux) break;
      cour = mieux;
      if (!meilleure || cour.note > meilleure.note) { meilleure = cour; if (surMieux) surMieux({ k, membres: cour.membres, note: cour.note, est: estDe(cour.r) }); }
    }
  }
  // 3. confirmation des meilleures en plus de combats
  const top = [...visites.values()].sort((x, y) => y.note - x.note).slice(0, 100);
  const conf = top.slice(0, 12).map((x) => C.evaluer(x.membres, k, nConfirme, {}));
  const reste = top.slice(12);
  // Les amorces restent dans la liste même hors des 100 premières : c'est pour elles que le croisement les a jouées.
  const dans = new Set([...conf, ...reste].map((x) => x.membres.slice().sort().join(",")));
  const amorcesVues = amorcesOk.map((m) => visites.get(m.slice().sort().join(","))).filter((x) => x && !dans.has(x.membres.slice().sort().join(",")));
  return [...conf, ...reste, ...amorcesVues].sort((x, y) => y.note - x.note).map((x) => ({ membres: x.membres, note: x.note, est: estDe(x.r) }));
}

/**
 * Les `n` meilleures équipes d'un nœud, en limitant le nombre d'équipes par perso : sinon les 60 premières tournent
 * toutes autour du même trio (ex. Louve 999 / Aha / Yao Guang, excellent partout) et, ce trio pris par un nœud,
 * les autres nœuds n'ont plus aucune équipe sans lui à proposer. Les équipes écartées comblent ensuite les places libres.
 */
export function diversifier(triees, n, parPerso = 10) {
  const compte = new Map();
  const garde = [];
  const reste = [];
  for (const e of triees) {
    if (garde.length >= n) break;
    if (e.membres.some((x) => (compte.get(x) || 0) >= parPerso)) { reste.push(e); continue; }
    for (const x of e.membres) compte.set(x, (compte.get(x) || 0) + 1);
    garde.push(e);
  }
  for (const e of reste) { if (garde.length >= n) break; garde.push(e); }
  return garde.sort((a, b) => b.note - a.note);
}

/**
 * Amorces « carry » pour le nœud k : chaque DPS du compte entouré des meilleurs soutiens et de la meilleure survie
 * du nœud (classés par la meilleure note des équipes où ils sont passés). Le départ de la recherche locale associe
 * chaque DPS à des soutiens pris à la suite : un carry qui dépend de soutiens précis (Phaénon + Sunday + Robin)
 * y fait un mauvais départ, est coupé, et n'est jamais revu.
 */
export function amorcesParCarry(candidats, k, ids) {
  const prior = new Map();
  for (const c of candidats[k] || []) for (const x of c.membres) if (!prior.has(x) || prior.get(x) < c.note) prior.set(x, c.note);
  const rang = (l) => l.filter((x) => ids.includes(x)).sort((a, b) => (prior.get(b) ?? -Infinity) - (prior.get(a) ?? -Infinity));
  const survie = rang(SURVIE);
  const sout = rang(SOUTIENS.filter((x) => !SURVIE.includes(x)));
  const dps = ids.filter((x) => !SURVIE.includes(x) && !SOUTIENS.includes(x));
  const out = [];
  for (const d of dps) {
    if (sout.length >= 2 && survie.length) out.push([d, sout[0], sout[1], survie[0]]);
    if (sout.length >= 3) out.push([d, sout[0], sout[1], sout[2]]);
  }
  return out;
}

/**
 * Amorces tirées des équipes les plus jouées (data/reference/prydwen.json) : les persos du compte de chaque équipe
 * (3 au moins), complétés par les meilleurs soutiens / survie du nœud (`candidats` : classement par note ; sans
 * classement, seules les équipes complètes du compte servent).
 */
export function amorcesReference(equipesRef, ids, candidatsK = null) {
  if (!equipesRef) return [];
  const permis = new Set(ids);
  const prior = new Map();
  for (const c of candidatsK || []) for (const x of c.membres) if (!prior.has(x) || prior.get(x) < c.note) prior.set(x, c.note);
  const parRang = [...new Set([...SOUTIENS, ...SURVIE])].filter((x) => permis.has(x)).sort((a, b) => (prior.get(b) ?? -Infinity) - (prior.get(a) ?? -Infinity));
  const out = [];
  const vu = new Set();
  for (const liste of Object.values(equipesRef)) for (const e of liste || []) {
    const a = [...new Set((e.membres || []).filter((x) => permis.has(x)))];
    if (a.length < 3 || (a.length < 4 && !candidatsK)) continue;
    for (const x of parRang) { if (a.length >= 4) break; if (!a.includes(x)) a.push(x); }
    const cle = a.slice().sort().join(",");
    if (a.length === 4 && !vu.has(cle)) { vu.add(cle); out.push(a); }
  }
  return out;
}

/** Pour chaque perso vu dans les candidats d'un nœud, la meilleure équipe qui le contient (amorces du croisement). */
export function meilleureParPerso(candidats) {
  const m = new Map();
  for (const liste of candidats) for (const c of liste || []) for (const x of c.membres) if (!m.has(x) || m.get(x).note < c.note) m.set(x, c);
  return [...m.values()];
}

/** Étape 1b : meilleure combinaison d'équipes sans perso en double, à partir des candidats de chaque partie. */
export function combinerEquipesMode(args, candidats, { absents = false } = {}) {
  const parties = moitiesDe(args.mode, args.saison, args.niv, args.difficulte);
  const ids = vivier(args.personnages, args.exclus || []);
  const budget = args.budget || Infinity;
  let best = null;
  // Gagner partout d'abord : chaque nœud gagné vaut plus que n'importe quel écart de note (valeur()), puis la
  // somme des notes départage. Séparation et évaluation : on coupe une branche qui ne peut plus dépasser la meilleure.
  // Priorité 1 : le maximum d'étoiles (3 en Normale, 4 en Stellaire), calculé sur l'étage entier (cycles partagés,
  // points additionnés). Priorité 2 : le nombre de nœuds gagnés. Priorité 3 : la somme des notes.
  const objectifs = objectifsEtage(args.mode, parties);
  const cyclesMax = parties[0].niv.cycles || 0;
  const E = 1e9; // une étoile vaut plus que tout le reste
  const enTemps = args.mode !== "fiction" && args.mode !== "ombre";
  const nMax = parties.length > 2 ? 60 : 100; // 3 nœuds : 60³ combinaisons au plus
  const tries = candidats.map((l) => diversifier((l || []).slice().sort((a, b) => valeur(args.mode, b.note) - valeur(args.mode, a.note)), nMax));
  const maxReste = new Array(parties.length + 1).fill(0);
  for (let k = parties.length - 1; k >= 0; k--) maxReste[k] = maxReste[k + 1] + (tries[k][0] ? valeur(args.mode, tries[k][0].note) : 0);
  const etoilesMax = objectifs.length;
  // Arbitrage, 3 Cavaliers : battre les 3 passe avant les étoiles (un Cavalier perdu = Roi renforcé en jeu).
  const G = args.mode === "arbitrage" && parties.length > 1 ? 1e12 : 0;
  const bonusGagnes = (acc) => (G ? acc.filter((c) => c !== ABSENT && gagneNote(args.mode, c.note)).length * G : 0);
  const rec = (k, pris, acc, score0) => {
    const score = score0 + etoilesMax * E + parties.length * G; // borne : toutes les étoiles (et victoires) encore possibles
    if (k === parties.length) {
      const absent = acc.some((c) => c === ABSENT);
      const et = absent ? 0 : nbEtoiles(etoilesDe(objectifs, acc.map((c) => c.est || null), cyclesMax));
      // Chances de gagner tout l'étage : trois étoiles obtenues une fois sur deux ne valent pas trois étoiles sûres.
      const chance = enTemps && !absent ? acc.reduce((t, c) => t * (c.est ? c.est.victoire : 1), 1) : 1;
      const s = score0 + et * chance * E + bonusGagnes(acc);
      if (!best || s > best.score) best = { score: s, etoiles: et, note: acc.reduce((t, c) => t + c.note, 0), equipes: acc.slice() };
      return;
    }
    if (best && score + maxReste[k] <= best.score) return;
    for (const c of tries[k]) {
      if (best && score + valeur(args.mode, c.note) + maxReste[k + 1] <= best.score) break; // liste triée : la suite est pire
      if (c.membres.some((x) => pris.has(x))) continue;
      for (const x of c.membres) pris.add(x);
      acc.push(c);
      rec(k + 1, pris, acc, score0 + valeur(args.mode, c.note));
      acc.pop();
      for (const x of c.membres) pris.delete(x);
    }
    // absents : un nœud peut rester sans équipe (aucun candidat compatible) ; la répartition le cherchera ensuite
    // dans les workers, au lieu du repli glouton sur le fil principal (qui bloquait la page).
    if (absents) {
      acc.push(ABSENT);
      rec(k + 1, pris, acc, score0 - 1e8);
      acc.pop();
    }
  };
  rec(0, new Set(), [], 0);
  if (best && best.equipes.some((c) => c === ABSENT)) {
    return { parties: parties.length, etoiles: 0, etoilesMax, equipes: best.equipes.map((c) => (c === ABSENT ? { membres: [], note: -Infinity, gagne: false, absent: true } : { membres: c.membres, note: c.note, est: c.est, gagne: gagneNote(args.mode, c.note) })) };
  }
  if (!best) {
    // Repli glouton : la moitié 1 prend sa meilleure équipe, les suivantes cherchent parmi les persos restants.
    const pris = new Set();
    const acc = [];
    let note = 0;
    for (let k = 0; k < parties.length; k++) {
      let c = candidats[k].find((x) => !x.membres.some((m) => pris.has(m)));
      if (!c) {
        const reste = ids.filter((x) => !pris.has(x));
        if (reste.length < 4) break;
        c = chercherPartieMode(args, k, reste, Math.max(20, Math.round(budget / 2)))[0];
      }
      if (!c) break;
      for (const m of c.membres) pris.add(m);
      acc.push(c);
      note += c.note;
    }
    if (acc.length === parties.length) best = { note, equipes: acc };
  }
  if (!best) return { parties: parties.length, equipes: [], message: "Pas assez de persos simulables pour former des équipes distinctes." };
  return { parties: parties.length, etoiles: best.etoiles ?? null, etoilesMax, equipes: best.equipes.map((c) => ({ membres: c.membres, note: c.note, est: c.est, gagne: gagneNote(args.mode, c.note) })) };
}

/** Le nœud est-il gagné, d'après la note de noteMoitie() ? Chaos / Arbitrage : victoire ; Ombre : boss vaincu
 * (2 000 points de PV + l'AV restante) ; Fiction pure : 40 000 points atteints. */
const ABSENT = { membres: [], note: -1e9 };

export function gagneNote(mode, note) {
  if (mode === "fiction") return note >= PLAFOND_FICTION;
  if (mode === "ombre") return note > 2000;
  return note >= 1000;
}
/** Valeur d'une équipe pour la répartition : un nœud gagné compte plus que tout écart de note. */
export function valeur(mode, note) {
  return (gagneNote(mode, note) ? 1e7 : 0) + note;
}

/** Étape 2 (parallélisable) : équipement d'UN perso d'une équipe trouvée, coéquipiers fixés. */
export function optimiserMembreMode(args, { k, id, membres, fin: fin0 = Infinity, tranche = Infinity, nTri = 2, nCroise = 3 }) {
  const fin = Math.min(fin0, Date.now() + tranche); // part du temps restant réservée à ce perso
  const C = contexteMode(args);
  return optimiserMembre({ id, k, membres, personnages: args.personnages, inventaire: args.inventaire, evaluer: C.evaluer, nTri, nCroise, fin, sansSets: !!args.sansSets, pas: () => {}, reference: (r) => referenceCoupure(args.mode, r) });
}

/** Nombre d'évaluations du tri + du croisement pour un perso (pour la barre de progression). */
export function essaisMembre(p, inventaire) {
  const c = candidatsMembre(p, inventaire);
  return 1 + c.cavernes.length + c.planaires.length + c.cones.length + 9 + TOP * TOP + 1;
}

/** Un changement de cône vaut-il la peine ? Victoire plus fréquente, un cycle de moins, ou 1 % de points en plus. */
function gainNet(mode, a, b) {
  if (!a || !b) return true;
  if (b.victoire >= a.victoire + 0.1) return true;
  if (mode === "chaos" || mode === "arbitrage") return b.cycles.med <= a.cycles.med - 1;
  return b.points.med >= a.points.med * 1.01;
}

/**
 * Étape 3 : cônes par exemplaire, revérification croisée, simulation finale (plus de combats).
 * `choix` : résultats de optimiserMembreMode (vide = équipement actuel).
 */
export function finirMode(args, equipesTrouvees, choix = []) {
  const { mode, personnages, inventaire = null, nFinal = 24, onProgress = () => {} } = args;
  const C = contexteMode(args);
  const { parties } = C;
  const equipes0 = equipesTrouvees.equipes;
  const hypos = choix.length ? resoudre({ equipes: equipes0, choix, personnages, inventaire, evaluer: C.evaluer }) : equipes0.map(() => ({}));
  const coneDe_ = (id, h) => (h && h.cone !== undefined ? h.cone : personnages[id] && personnages[id].cone ? { id: personnages[id].cone.id || coneDe(personnages[id])?.cat?.id || personnages[id].cone.idJeu, s: personnages[id].cone.s || 1 } : null);
  // Équipement proposé moins bon que celui porté (bruit des essais courts) : on garde celui du joueur, si ses cônes n'ont pas servi à une autre équipe.
  const stock = new Map();
  for (const c of inventaire || []) if (c && c.id) stock.set(c.id, (stock.get(c.id) || 0) + (c.n || 1));
  const conesLibres = (k) => {
    const pris = new Map();
    for (const [j, c] of equipes0.entries()) for (const id of c.membres) { const x = coneDe_(id, j === k ? null : hypos[j][id]); if (x) pris.set(x.id, (pris.get(x.id) || 0) + 1); }
    return [...pris].every(([id, n]) => n <= (stock.get(id) || 0));
  };
  const finales = equipes0.map((c, k) => C.evaluer(c.membres, k, nFinal, hypos[k]));
  const bases = choix.length ? equipes0.map((c, k) => C.evaluer(c.membres, k, nFinal, {})) : finales.slice();
  const garder = (k) => { hypos[k] = {}; finales[k] = bases[k]; };
  // Une équipe qui reprend ses cônes peut en libérer pour une autre : on recommence tant que quelque chose change.
  for (let change = choix.length > 0; change;) {
    change = false;
    for (const k of equipes0.keys()) {
      if (finales[k] === bases[k] || !(finales[k].note < bases[k].note || (args.sansSets && !gainNet(mode, bases[k].r, finales[k].r))) || !conesLibres(k)) continue;
      garder(k);
      change = true;
    }
  }
  // Un cône pris à une équipe pour une autre doit rapporter plus qu'il ne coûte sur l'étage entier.
  const somme = (l) => l.reduce((t, x) => t + x.note, 0);
  if (somme(finales) < somme(bases)) for (const k of equipes0.keys()) garder(k);
  const equipes = equipes0.map((c, k) => {
    const f = finales[k], base = bases[k];
    const fever = parties[k].niv.fever ? (f.r && f.r.feverBuff) || buffFever(equipePourSim(c.membres, personnages).team) : null;
    const conesEq = Object.fromEntries(c.membres.map((id) => [id, coneDe_(id, hypos[k][id])]));
    const equipements = Object.fromEntries(c.membres.map((id) => {
      const x = choix.find((y) => y.k === k && y.id === id);
      return [id, {
        hypo: hypos[k][id] || null,
        libelle: libelleHypo(personnages[id], hypos[k][id] || null),
        setsEssayes: x ? x.setsEssayes : false,
        essais: x ? x.essais : 0,
        sets: (hypos[k][id] && hypos[k][id].sets) || (personnages[id] && personnages[id].sets) || [],
      }];
    }));
    // Bénédiction choisie (Fantômes : 1 parmi 3 par nœud ; Fiction pure Fever et Roi de l'Arbitrage : 1 parmi 3), avec son texte du jeu.
    const nivK = parties[k].niv;
    const roi = (f.r && f.r.buffRoi) || (parties[k].niv.buffsRoi ? buffRoi(equipePourSim(c.membres, personnages).team, parties[k].niv.buffsRoi) : "");
    const bonus = mode === "ombre" && f.r && f.r.buffOmbre && nivK.buffsNoeud ? nivK.buffsNoeud.find((b) => BUFFS_OMBRE[b.nom] === f.r.buffOmbre)
      : fever && nivK.fever ? (nivK.fever.buffs || []).find((b) => FEVER_CLES[b.nom] === fever) : (nivK.buffsRoi || []).find((b) => b.nom === roi);
    return {
      membres: c.membres, moitie: k + 1, supplementaire: !!parties[k].supplementaire, resultat: f.r, buffPF: fever, buffRoi: roi, buffOmbre: (f.r && f.r.buffOmbre) || null,
      bonus: bonus ? { nom: bonus.nom, texte: bonus.texte || "" } : null,
      cones: conesEq, equipements, gain: choix.length ? { note: f.note - base.note, avant: base.r } : null,
    };
  });
  onProgress({ fait: 1, total: 1 });
  const objectifs = objectifsEtage(mode, parties);
  const etoiles = etoilesDe(objectifs, equipes.map((e) => estDe(e.resultat)), parties[0].niv.cycles || 0);
  return { parties: parties.length, equipes, total: totalMode(mode, equipes), stellaire: args.difficulte === "stellaire", objectifs, etoiles, hypos };
}

/* ----------------------- 100 combats de l'équipe retenue ----------------------- */

/**
 * Rejoue l'équipe retenue d'un nœud : n combats (graines deb, deb + 1…), mêmes équipements et même bénédiction que le résultat final.
 * Rend un combat par entrée : { victoire: 0 | 1, cycles, points, ko }.
 */
/** Personnages que le joueur mène autrement que l'auto-combat (battle.js : phBossRompu, robinAttend). */
const KITS_MAIN = new Set(["phainon", "robin"]);
export const seJoueALaMain = (p, id) => !!p && KITS_MAIN.has(p.kit || id);

/** Persos du compte, Phaénon et Robin réglés : `main` vaut true (à la main), false (auto) ou la liste de ceux qui sont à la main. */
export function reglerMain(personnages, membres, main) {
  const persos = { ...personnages };
  for (const id of membres) if (seJoueALaMain(persos[id], id)) persos[id] = { ...persos[id], modeMain: Array.isArray(main) ? main.includes(id) : main };
  return persos;
}

/** Rejoue une équipe retenue. `main` : true (Phaénon et Robin joués à la main au lieu de l'auto-combat) ou la liste de ceux qui le sont. `remplace` : { id: perso } autrement équipés. */
export function rejouerNoeud(args, { k, equipe, deb = 0, n = 10, main = false, remplace = null }) {
  const p = moitiesDe(args.mode, args.saison, args.niv, args.difficulte)[k];
  const persos = reglerMain(remplace ? { ...args.personnages, ...remplace } : args.personnages, equipe.membres, main);
  const hypos = Object.fromEntries(Object.entries(equipe.equipements || {}).map(([id, x]) => [id, x.hypo]).filter(([, x]) => x));
  const { team } = equipePourSim(equipe.membres, persos, {}, hypos);
  const niv = { ...p.niv };
  if (niv.fever && equipe.buffPF) niv.fever = { ...niv.fever, buff: equipe.buffPF };
  if (niv.buffsRoi && equipe.buffRoi) niv.roiChoisi = equipe.buffRoi;
  const r = simulerMoitie(team, args.mode, niv, p.moitie, args.DATA, n, 5000 + k * 1000 + deb, equipe.buffOmbre || undefined);
  return r.bruts.map((x) => ({ victoire: x.vaincu ? 1 : 0, cycles: x.cycles, points: x.points, ko: x.ko || 0 }));
}

/* ----------------------- recherche de l'étage entier (exploration.js) ----------------------- */

/** Bénédictions que le joueur choisit sur un nœud : celle jouée par le combat `r`, ou un nœud où elle est imposée. */
function avecChoix(mode, niv, choix) {
  if (!choix) return niv;
  if (mode === "fiction" && niv.fever) return { ...niv, fever: { ...niv.fever, buff: choix } };
  if (mode === "arbitrage" && niv.buffsRoi) return { ...niv, roiChoisi: choix };
  return niv;
}

/**
 * `n` combats d'une équipe sur le nœud k, graines `deb`, `deb` + 1… (équipement actuel). `choix` : bénédiction imposée, sinon la meilleure est gardée.
 * Rend un combat par entrée, au format court attendu par exploration.js.
 */
export function evaluerEquipe(args, { k, membres, deb = 0, n = 1, choix = null, coupe = Infinity, main = null, part = null }) {
  const p = (args.parties ||= moitiesDe(args.mode, args.saison, args.niv, args.difficulte))[k];
  const { team } = equipePourSim(membres, main === null ? args.personnages : reglerMain(args.personnages, membres, main));
  let r;
  const points = args.mode === "fiction" && Number.isFinite(coupe); // en Fiction pure, `coupe` est le score des équipes de tête, pas une AV
  if (!points) poserCoupure(coupe);
  // Équipe très en retard sur les meilleures : arrêtée avant la coupure, son rythme suffit à la noter (valeurCombat).
  CIBLE_POINTS = points ? coupe : 0;
  if (points) poserAbandon(rythmePoints(coupe));
  else if (Number.isFinite(coupe)) poserAbandon([[0.35, 0.08], [0.55, 0.25], [0.75, 0.45]].map(([t, q]) => ({ t: t * coupe, p: q })));
  if (part) globalThis.SOURCES = {};
  try { r = simulerMoitie(team, args.mode, avecChoix(args.mode, p.niv, choix), p.moitie, args.DATA, n, 7 + k * 101 + deb, args.mode === "ombre" && choix ? choix : undefined); } finally { poserCoupure(Infinity); poserAbandon(null); CIBLE_POINTS = 0; }
  let sienne = null;
  if (part) { // part des dégâts de l'équipe que `part` fait lui-même
    const l = Object.entries(globalThis.SOURCES), tot = l.reduce((a, [, x]) => a + x.d, 0);
    globalThis.SOURCES = null;
    sienne = tot ? l.reduce((a, [c, x]) => a + (c.startsWith(`${part} |`) ? x.d : 0), 0) / tot : 0;
  }
  return {
    choix: r.buffOmbre || r.feverBuff || r.buffRoi || choix || null, limite: r.av.limite, ...(part ? { part: sienne } : {}),
    l: r.bruts.map((x) => ({ v: x.vaincu ? 1 : 0, p: x.points, c: x.cycles, ko: x.ko || 0, av: Math.round(x.av), pr: x.progres, dg: x.dgts, coupe: Number.isFinite(coupe) && !x.vaincu && (x.ko || 0) < membres.length && x.av < r.av.limite - 1 && !(points && x.points >= 40000) })),
  };
}

const phi = (z) => 1 / (1 + Math.exp(-1.7 * z)); // loi normale cumulée, à 1 % près
/** Moyenne et incertitude d'une équipe jouée, gardées tant qu'elle n'est pas rejouée. */
function resumeDe(e, points) {
  if (e.res && e.res.n === e.l.length) return e.res;
  const n = e.l.length, x = e.l.map((y) => (points ? y.p : y.c)), moy = x.reduce((a, b) => a + b, 0) / n;
  const base = points ? (0.04 * moy) ** 2 : 0.5; // écart d'un combat à l'autre tant que l'équipe est peu jouée
  const va = (x.reduce((a, b) => a + (b - moy) ** 2, 0) + 2 * base) / (n + 1);
  const vic = e.l.reduce((a, y) => a + y.v, 0), deb = e.l.reduce((a, y) => a + (y.ko ? 0 : 1), 0);
  // `o` : lecture optimiste, comme si un combat de plus s'était bien passé.
  e.res = { n, o: { moy: moy + (points ? 1 : -1) * 0.7 * Math.sqrt(va / n), va, gagne: (vic + 1) / (n + 1), debout: (deb + 1) / (n + 1) }, moy, va, gagne: (e.l.reduce((a, y) => a + y.v, 0) + 0.02) / (n + 0.04), debout: (e.l.reduce((a, y) => a + (y.ko ? 0 : 1), 0) + 0.05) / (n + 0.1) };
  return e.res;
}

/** Étoiles attendues d'une répartition (moyenne sur les tirages possibles), plus un point par nœud gagné : ce que la recherche maximise. */
export function scoreEtage(mode, objectifs, cyclesMax) {
  const points = mode === "fiction" || mode === "ombre";
  return (eqs, optimiste = false) => {
    const R = eqs.map((e) => { const r = resumeDe(e, points); return optimiste ? r.o : r; });
    let moy = 0, va = 0, g = 1, debout = 1;
    for (const r of R) { moy += r.moy; va += r.va; g *= r.gagne; debout *= r.debout; }
    const s = Math.sqrt(va);
    let v = points ? 0 : g * eqs.length;
    if (!points && cyclesMax > 0) g *= phi((cyclesMax + 0.5 - moy) / s);
    for (const o of objectifs) {
      if (o.noeud !== undefined) {
        const r = R[o.noeud];
        if (o.type === "auPlus") v += r.gagne * phi((o.valeur + 0.5 - r.moy) / Math.sqrt(r.va));
        else if (o.type === "ko") v += r.gagne * r.debout;
      } else if (o.type === "points") v += phi((moy - o.valeur) / s);
      else if (o.type === "restants") v += g * phi((cyclesMax - o.valeur + 0.5 - moy) / s);
      else if (o.type === "auPlus") v += g * phi((o.valeur + 0.5 - moy) / s);
      else if (o.type === "ko") v += g * debout;
    }
    return v;
  };
}

/** Équipe jouée par exploration.js → même forme que les candidats de combinerEquipesMode ({ membres, note, est }). */
export function candidatDe(mode, e) {
  const tri = (f) => e.l.map(f).sort((a, b) => a - b), med = (l) => l[Math.floor(l.length / 2)];
  const av = e.l.reduce((t, x) => t + x.av, 0) / e.l.length, juste = e.l.reduce((t, x) => t + (x.v ? x.av : e.limite), 0) / e.l.length;
  const r = { victoire: e.l.reduce((t, x) => t + x.v, 0) / e.l.length, cycles: { med: med(tri((x) => x.c)) }, points: { med: med(tri((x) => x.p)) }, ko: med(tri((x) => x.ko)), progres: { med: med(tri((x) => x.pr)) }, av: { moy: av, juste, limite: e.limite } };
  const note = noteMoitie(mode, r);
  return { membres: e.membres, note, est: estDe(r), gagne: gagneNote(mode, note) };
}

/** Minimum, médiane et maximum d'une série. */
export function minMedMax(l) {
  const t = l.slice().sort((a, b) => a - b);
  return { min: t[0], med: t[Math.floor(t.length / 2)], max: t[t.length - 1] };
}

/**
 * Bilan de N essais de l'étage entier : l'essai i réunit le combat i de chaque nœud. parNoeud : [[{ victoire, cycles, points, ko }…]…].
 * etoilesMax : part des essais qui donnent TOUTES les étoiles ; gagnes : part des essais où chaque nœud est vaincu.
 */
/** Meilleure façon de jouer parmi `combis` ({ "": auto, "robin": …, "phainon,robin": … }) : l'auto reste choisi sans gain net sur les 100 combats. */
export function meilleureFacon(combis, mode) {
  const pts = mode === "fiction" || mode === "ombre";
  const mieux = (a, b) => {
    if (Math.abs(a.etoilesMax - b.etoilesMax) >= 0.03) return a.etoilesMax > b.etoilesMax;
    if (Math.abs(a.gagnes - b.gagnes) >= 0.03) return a.gagnes > b.gagnes;
    return pts ? a.med > b.med * 1.01 : a.med < b.med;
  };
  return Object.keys(combis).sort((a, b) => a.length - b.length).reduce((m, k) => (mieux(combis[k], combis[m]) ? k : m), "");
}
export function bilanEssais(mode, objectifs, parNoeud, cyclesMax) {
  const n = Math.min(...parNoeud.map((l) => l.length));
  const cle = mode === "fiction" || mode === "ombre" ? "points" : "cycles";
  const essais = Array.from({ length: n }, (_, i) => {
    const l = parNoeud.map((x) => x[i]);
    return { total: l.reduce((t, x) => t + x[cle], 0), gagne: l.every((x) => x.victoire), etoiles: nbEtoiles(etoilesDe(objectifs, l, cyclesMax)) };
  });
  return {
    n, cle, ...minMedMax(essais.map((x) => x.total)), max_etoiles: objectifs.length,
    combats: essais, // un par combat : { total, gagne, etoiles }, pour la répartition affichée
    etoilesMax: essais.filter((x) => objectifs.length && x.etoiles === objectifs.length).length / n,
    gagnes: essais.filter((x) => x.gagne).length / n,
    repartition: Array.from({ length: objectifs.length + 1 }, (_, e) => essais.filter((x) => x.etoiles === e).length / n),
    noeuds: parNoeud.map((l) => ({ ...minMedMax(l.map((x) => x[cle])), victoire: l.filter((x) => x.victoire).length / l.length })),
  };
}

/* ----------------------- améliorations sans nouveau perso ----------------------- */

// Valeur moyenne d'un jet de sous-stat de relique 5★ (jeu : 3 paliers par jet, moyenne du milieu).
const JET = { cr: 2.916, cd: 5.832, atk_pct: 3.888, hp_pct: 3.888, def_pct: 4.86, spd: 2.3, brk: 5.832, ehr: 3.888 };
const LIB_STAT = { cr: "taux CRIT", cd: "DGT CRIT", atk_pct: "ATQ", hp_pct: "PV", def_pct: "DÉF", spd: "VIT", brk: "effet de Rupture", ehr: "chances d'app. des effets" };
const JETS_PAR_PAS = 5; // une pièce bien relancée ≈ 5 jets dans la bonne stat
const PAS_MAX_PAR_STAT = 2;

/** Leviers possibles pour un perso du compte, sans nouveau perso ni nouvel eidolon. */
function leviersPerso(p) {
  const l = [];
  const pr = progression(p);
  if (pr.niveau < 80 || (pr.cone && pr.cone.niveau < 80)) l.push({ type: "niveau", lib: `monter ${p.nom} au niveau 80${pr.cone && pr.cone.niveau < 80 ? " (et son cône)" : ""}` });
  if (p.traces && Object.values(p.traces).some((v) => v === false)) l.push({ type: "traces", lib: `débloquer toutes les traces majeures de ${p.nom}` });
  const nc = p.niveauxComp || {};
  const MAXC = { Normal: 6, BPSkill: 10, Ultra: 10, Talent: 10, MemospriteSkill: 6, MemospriteTalent: 6 };
  const bas = Object.entries(nc).filter(([k, v]) => MAXC[k] && v < MAXC[k]);
  if (bas.length) l.push({ type: "competences", lib: `monter les compétences de ${p.nom} au max (${bas.map(([k, v]) => `${{ Normal: "ATQ normale", BPSkill: "compétence", Ultra: "ultime", Talent: "talent", MemospriteSkill: "comp. du mnémesprit", MemospriteTalent: "talent du mnémesprit" }[k]} ${v}→${MAXC[k]}`).join(", ")})` });
  for (const st of Object.keys(JET)) l.push({ type: "stat", stat: st, lib: `+${JETS_PAR_PAS} jets de ${LIB_STAT[st]} sur les reliques de ${p.nom}` });
  return l;
}

/** Applique un levier : perso modifié (clone) et/ou deltas de stats (unités de statsPourSim). */
function appliquerLevier(p, lev, delta) {
  if (lev.type === "niveau") {
    const pr = progression(p);
    return { p: { ...p, panneau: p.panneau || { niveau: pr.niveau, elevation: pr.elevation, cone: p.cone }, niveau: 80, elevation: 6, cone: p.cone ? { ...p.cone, niveau: 80, elevation: 6 } : p.cone }, delta };
  }
  if (lev.type === "traces") return { p: { ...p, traces: Object.fromEntries(Object.keys(p.traces).map((k) => [k, true])) }, delta };
  if (lev.type === "competences") { const q = { ...p }; delete q.niveauxComp; return { p: q, delta }; }
  const d = { ...delta };
  const v = JET[lev.stat] * JETS_PAR_PAS;
  const base = p.base || {};
  if (lev.stat === "atk_pct") d.atk = (d.atk || 0) + ((base.atk || 0) * v) / 100;
  else if (lev.stat === "hp_pct") d.hp = (d.hp || 0) + ((base.hp || 0) * v) / 100;
  else if (lev.stat === "def_pct") d.def = (d.def || 0) + ((base.def || 0) * v) / 100;
  else d[lev.stat] = (d[lev.stat] || 0) + v;
  return { p, delta: d };
}

/**
 * Chemin d'améliorations vers le maximum d'étoiles, avec les persos du compte (équipes et équipement trouvés
 * fixés) : à chaque pas, on essaie chaque levier sur chaque perso de chaque nœud et on garde celui qui rapporte le
 * plus (étoiles, puis cycles gagnés / points). Jusqu’à 10 pas, arrêt au maximum d'étoiles ou sans progrès.
 * Leviers : niveau 80 (perso et cône), traces majeures, niveaux de compétence, +5 jets d'une sous-stat.
 */
export function ameliorerEtage(args, fini, { n = 8, pasMax = 10, duree = Infinity } = {}) {
  const { mode, DATA } = args;
  const parties = moitiesDe(mode, args.saison, args.niv, args.difficulte);
  const objectifs = objectifsEtage(mode, parties);
  const cyclesMax = parties[0].niv.cycles || 0;
  const nMax = objectifs.length;
  if (!nMax || !fini.equipes || !fini.equipes.length) return null;
  const persos = { ...args.personnages };
  const deltas = {};
  const usage = {};
  const temps = mode !== "fiction" && mode !== "ombre";
  const evalNoeud = (k, p2 = persos, d2 = deltas, nn = n) => {
    const e = fini.equipes[k];
    const { team } = equipePourSim(e.membres, p2, d2, (fini.hypos && fini.hypos[k]) || {});
    const p = parties[k];
    // Coupure : un essai nettement plus lent que l'état actuel du nœud ne sert à rien (modes au temps seulement).
    const ref = ests && ests[k];
    poserCoupure(temps && ref && ref.victoire >= 0.5 ? ref.av * 1.3 + 50 : Infinity);
    try { return estDe(simulerMoitie(team, mode, p.niv, p.moitie, DATA, nn, 7 + k * 101)); } finally { poserCoupure(Infinity); }
  };
  // Mesure fine : étoiles d'abord, puis cycles restants (chaos, arbitrage) ou points.
  const mesure = (ests) => {
    const et = nbEtoiles(etoilesDe(objectifs, ests, cyclesMax));
    const gagnes = ests.filter((x) => x.victoire >= 0.5).length;
    // Départage fin : cycles, puis AV moyenne (un gain de quelques AV finit par faire gagner un cycle).
    const fin = mode === "fiction" || mode === "ombre" ? ests.reduce((t, x) => t + x.points, 0) / 1e5 : -ests.reduce((t, x) => t + x.cycles + x.av / 1e4, 0) / 100;
    return { et, v: et * 100 + gagnes * 10 + fin };
  };
  const t0 = Date.now();
  let ests = null;
  ests = fini.equipes.map((_, k) => evalNoeud(k));
  const depart = mesure(ests);
  const etapes = [];
  let cour = depart;
  const fin = t0 + duree; // la recherche rapide ne doit pas attendre des minutes ici
  for (let pas = 0; pas < pasMax && cour.et < nMax && Date.now() < fin; pas++) {
    // Deux temps : tous les leviers en 2 combats (tri), puis les 6 meilleurs en n combats (décision).
    const essais = [];
    fini.equipes.forEach((e, k) => {
      for (const id of e.membres) {
        const p = persos[id];
        if (!p) continue;
        for (const lev of leviersPerso(p)) {
          const cle = `${id}|${lev.type}|${lev.stat || ""}`;
          if (Date.now() >= fin) continue;
          if ((usage[cle] || 0) >= (lev.type === "stat" ? PAS_MAX_PAR_STAT : 1)) continue;
          const a = appliquerLevier(p, lev, deltas[id] || {});
          const est = evalNoeud(k, { ...persos, [id]: a.p }, { ...deltas, [id]: a.delta }, 2);
          const e2 = ests.slice(); e2[k] = est;
          essais.push({ k, id, lev, a, v: mesure(e2).v });
        }
      }
    });
    essais.sort((x, y) => y.v - x.v);
    let mieux = null;
    for (const x of essais.slice(0, 6)) {
      const est = evalNoeud(x.k, { ...persos, [x.id]: x.a.p }, { ...deltas, [x.id]: x.a.delta });
      const e2 = ests.slice(); e2[x.k] = est;
      const m = mesure(e2);
      // Progrès réel exigé : une étoile, un cycle, ou ≥ 1,5 % d'AV sur ce nœud (≥ 1 % des points) — pas du bruit.
      const av0 = ests[x.k].av, av1 = est.av;
      const reel = m.et > cour.et || (temps ? est.cycles < ests[x.k].cycles || (est.victoire >= ests[x.k].victoire && av1 <= av0 * 0.985)
        : est.points >= ests[x.k].points * 1.01 + 1);
      if (reel && m.v > cour.v + 1e-9 && (!mieux || m.v > mieux.m.v)) mieux = { ...x, est, m };
    }
    if (!mieux) break;
    persos[mieux.id] = mieux.a.p;
    deltas[mieux.id] = mieux.a.delta;
    const cle = `${mieux.id}|${mieux.lev.type}|${mieux.lev.stat || ""}`;
    usage[cle] = (usage[cle] || 0) + 1;
    ests = ests.slice(); ests[mieux.k] = mieux.est;
    etapes.push({ noeud: mieux.k + 1, perso: mieux.id, libelle: mieux.lev.lib, etoiles: mieux.m.et, est: mieux.est, totalCycles: ests.reduce((t, x) => t + x.cycles, 0), totalPoints: ests.reduce((t, x) => t + x.points, 0) });
    cour = mieux.m;
  }
  return { etoilesAvant: depart.et, etoiles: cour.et, etoilesMax: nMax, atteint: cour.et >= nMax, etapes, mesure: { n }, limite: etapes.length >= pasMax, duree: Date.now() - t0 };
}

/**
 * Tout en un (repli sans workers, tests) : équipes, puis — si un inventaire de cônes est fourni —
 * sets et cônes de chaque perso, puis simulation finale.
 */
export function meilleuresEquipes(args) {
  const trouvees = chercherEquipesMode(args);
  if (!trouvees.equipes.length) return trouvees;
  const choix = [];
  if (args.inventaire) {
    for (const [k, e] of trouvees.equipes.entries()) for (const id of e.membres) choix.push(optimiserMembreMode(args, { k, id, membres: e.membres, fin: args.fin ?? Infinity }));
  }
  const res = finirMode(args, trouvees, choix);
  if (res.etoiles && res.etoiles.some((x) => !x)) res.ameliorations = ameliorerEtage(args, res);
  delete res.hypos;
  return res;
}

/** Total de l'étage (points ou cycles) aux trois repères p10 / médiane / p90. */
function totalMode(mode, equipes) {
  const somme = (k, cle) => equipes.reduce((t, e) => t + e.resultat[cle][k], 0);
  const cle = mode === "fiction" || mode === "ombre" ? "points" : "cycles";
  return { cle, p10: somme("p10", cle), med: somme("med", cle), p90: somme("p90", cle) };
}


const VOIE_FR_JEU = { Abondance: "Abondance", Allégresse: "Allégresse", Chasse: "Chasse", Destruction: "Destruction", Harmonie: "Harmonie", Nihilité: "Nihilité", Préservation: "Préservation", Souvenir: "Souvenir", Érudition: "Érudition" };

/**
 * Cônes testés indépendamment des persos : réserve = cônes cochés (inventaire, avec superposition
 * et nombre d'exemplaires). Équipe par équipe, chaque perso essaie tous les cônes disponibles de
 * sa Voie (et « aucun ») ; le meilleur est gardé et retiré de la réserve.
 * Rend, par équipe, { idPerso: { cone: { id, s } | null } } (hypothèses pour equipePourSim).
 */
export function attribuerCones(equipes, personnages, inventaire, evaluer) {
  const reserve = new Map();
  for (const c of inventaire || []) if (c && c.id && (c.n || 1) > 0) reserve.set(c.id, { id: c.id, s: c.s || 1, n: c.n || 1 });
  return equipes.map((eq, k) => {
    const hypos = {};
    for (const id of eq.membres) {
      const p = personnages[id];
      if (!p) continue;
      const voie = VOIE_FR_JEU[p.voie] || VOIE_KIT[p.kit];
      const essais = [...reserve.values()].filter((c) => c.n > 0 && (!voie || (coneParId(c.id) || {}).voie === voie));
      let mieux = null;
      let noteMieux = evaluer(eq.membres, k, { ...hypos, [id]: { cone: null } }).note;
      for (const c of essais) {
        const r = evaluer(eq.membres, k, { ...hypos, [id]: { cone: { id: c.id, s: c.s } } });
        if (r.note > noteMieux) { noteMieux = r.note; mieux = c; }
      }
      hypos[id] = { cone: mieux ? { id: mieux.id, s: mieux.s } : null };
      if (mieux) mieux.n -= 1;
    }
    return hypos;
  });
}
