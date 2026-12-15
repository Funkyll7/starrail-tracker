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

/** Construit les vagues d'une moitié avec les données d'ennemis. */
export function vaguesDe(moitie, ENNEMIS) {
  return (moitie.vagues || []).map((v) => v.map((cle) => ({ cle, d: ENNEMIS[cle] })).filter((x) => x.d));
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
  "Empire de la richesse": "richesse", "Terre de fertilité": "fertilite", "Génie littéraire": "genie", "Félicité rayonnante": "felicite" };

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
  if (mode === "fiction" && niv.fever && !niv.fever.buff) {
    // Fever : le joueur choisit 1 des 3 bénédictions → on garde la meilleure pour l'équipe.
    const CLES = { "Euphorie": "euphorie", "Délire": "delire", "Fan de devinettes": "fan" };
    const cles = [...new Set((niv.fever.buffs || []).map((b) => CLES[b.nom]).filter(Boolean))];
    let best = null;
    // Inutile d'essayer « Fan » sans mnémesprit ni « Euphorie » sans perso de l'Allégresse (comidégâts).
    const utile = (k) => k === "delire" || (k === "fan" ? team.some((m) => MNEMESPRITS.has(m.kit)) : team.some((m) => MNEMESPRITS_ELA.has(m.kit)));
    const coupure0 = AV_COUPURE;
    try {
      for (const k of (cles.length ? cles : ["fan", "delire", "euphorie"]).filter(utile)) {
        const r = simulerMoitie(team, mode, { ...niv, fever: { ...niv.fever, buff: k } }, moitie, DATA, n, seed0, buffOmbre);
        if (!best || noteMoitie(mode, r) > noteMoitie(mode, best)) best = { ...r, feverBuff: k };
        if (Number.isFinite(coupure0) && plafonne(best) && best.av) AV_COUPURE = Math.min(AV_COUPURE, best.av.moy + 1);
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
  if (guide) return ombreGuide(team, DATA.ennemis[guide], n, seed0, buffOmbre);
  const cycles = niv.cycles || niv.tours || CYCLES_PAR_MODE[mode] || 10;
  const limite = mode === "ombre" ? AV_OMBRE : 150 + 100 * (cycles - 1);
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
    boss: DATA.boss || null,
    inebranlable: mode === "ombre",
    facteur: (DATA.calage && ((DATA.calage.parMode || {})[mode] || DATA.calage.facteurDegats)) || 1,
    elitesSeules: /Sous bonne garde/.test(parts),
    fever: niv.fever ? { buff: niv.fever.buff || buffFever(team) } : null,
    buffOmbre: buffOmbre || null,
    buffRoi: niv.roiChoisi !== undefined ? niv.roiChoisi : niv.buffsRoi ? buffRoi(team, niv.buffsRoi) : "",
  };
  const res = [];
  let traj0 = null;
  for (let i = 0; i < n; i++) {
    const b = new Battle(team, cfg.buffOmbre || null, { rencontre: cfg, ptsTechnique: undefined }, seed0 + i);
    const r = runRencontre(b, DATA.capacites, Math.min(limite, AV_COUPURE));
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
    av: { moy: avs.reduce((t, x) => t + x, 0) / Math.max(1, avs.length), limite }, traj,
    bruts: res,
  };
}

/* ------------------------------------------------------------------------------------------
 * Recherche des meilleures équipes pour un niveau : une équipe par moitié (2 en Mémoire du
 * chaos / Fiction pure / Ombre, 3 en Stellaire avec le nœud supplémentaire, 1 en Arbitrage),
 * sans perso en double. Montée de colline à partir d'une équipe par DPS, puis meilleure
 * combinaison d'équipes disjointes, puis simulation finale (p10 / médiane / p90).
 * ------------------------------------------------------------------------------------------ */
import { equipePourSim, coneDe } from "./profils.js";
import { optimiserMembre, resoudre, cleHypo, libelleHypo, candidatsMembre, TOP } from "./equipement.js";
import { vivier } from "./recherche.js";
import { CONES, VOIE_KIT, coneParId } from "./catalogue-cones.js";

const SOUTIENS = ["tribbie", "rmc", "sunday", "robin", "ruanmei", "bronya", "sparkle", "cyrene", "cerydra", "hyacine", "pela", "jiaoqiu", "silverwolf", "tingyun", "asta", "yukong", "hanya", "harmonie", "mcharmo"];
const SURVIE = ["luocha", "gallagher", "aventurine", "fuxuan", "bailu", "natasha", "gepard", "danhengpermansorterrae", "lynx", "huohuo", "lingsha", "hyacine", "march7th", "mcpreserv"];

/** Équipes de départ variées : chaque DPS avec une survie et deux soutiens qui tournent. */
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

/** Note à maximiser : points (Fiction, Ombre) ou cycles épargnés (Mémoire du chaos, Arbitrage). */
export function noteMoitie(mode, r) {
  // Fiction pure : une moitié plafonne à 40 000 points ; à score égal, la plus rapide l'emporte
  // (départage < 1 point, l'AV moyenne restante).
  if (mode === "fiction") return r.points.med + (r.av && r.av.limite ? Math.max(0, r.av.limite - r.av.moy) / r.av.limite : 0);
  if (mode === "ombre") return r.points.med;
  // Victoire : 1 000 + AV épargnée (moyenne, plus fine que les cycles entiers) ; sinon l'avancée.
  if (r.victoire >= 0.5) return 1000 + (r.av ? r.av.limite - r.av.moy : (r.cyclesMax + 1 - r.cycles.med) * 100);
  return r.victoire * 500 + r.progres.med * 500;
}

/** Niveau de corruption (Corrosion de la Voracité) du niveau, avec ses règles ; null sinon. */
export function corruptionDe(C, mode, niv) {
  if (!C || !niv.saisonId) return null;
  const parSaison = (C[mode] || {})[niv.saisonId];
  if (!parSaison) return null;
  const e = parSaison[mode === "arbitrage" ? niv.nom : niv.etage];
  if (!e) return null;
  const regle = C.regles && C.regles.niveaux[e.niveau];
  return regle ? { ...e, regle } : null;
}

const MNEMESPRITS = new Set(["rmc", "castorice", "aglaea", "hyacine", "cyrene", "evernight", "mcrem", "danhengpt"]);
/** Bénédiction de Fiction pure « Fever » choisie pour une équipe : mnémesprits → Fan de devinettes, sinon Délire. */
/**
 * Bénédiction du Roi (Arbitrage, Échec et mat) : Joie suprême pour une équipe de l'Allégresse (≥ 2
 * persos), sinon Baiser de fin. Valeur par défaut seulement : simulerMoitie essaie toutes les
 * bénédictions simulées (Joie suprême, Baiser de fin, Le Marteau et l'Enclume ; saison 10 : Nuit d'extase,
 * Serment du navigateur ; Endocytose n'a pas d'effet : le Déséquilibre homéostasique n'est pas simulé).
 */
export function buffRoi(team, buffs) {
  const noms = (buffs || []).map((b) => b.nom);
  const ela = team.filter((m) => MNEMESPRITS_ELA.has(m.kit)).length;
  if (ela >= 2 && noms.includes("Joie suprême")) return "Joie suprême";
  return noms.includes("Baiser de fin") ? "Baiser de fin" : noms[0] || "";
}
const MNEMESPRITS_ELA = new Set(["sparxie", "yaoguang", "perle", "evanescia", "sw999", "aion", "avw", "mcelation"]);

export function buffFever(team) {
  return team.some((m) => MNEMESPRITS.has(m.kit)) ? "fan" : "delire";
}

/** Moitiés jouées pour une difficulté : Normale (moitiés de l'étage) ou Stellaire (+ nœud supplémentaire). */
export function moitiesDe(mode, saison, niv, difficulte = "normal") {
  niv = { ...niv, saisonId: saison.id };
  if (mode === "arbitrage") {
    // Bénédictions du Roi : proposées pour Échec et mat comme pour Désespérance (hsrtierlist 4.7 ;
    // les fichiers du jeu ne les rattachent qu'à la version difficile).
    if (niv.difficile && niv.difficile.buffsAuChoix) niv.buffsRoi = niv.difficile.buffsAuChoix;
    if (difficulte === "stellaire" && niv.difficile) return [{ niv: { ...niv, ...niv.difficile, saisonId: saison.id, objectifs: niv.difficile.objectifs }, moitie: { vagues: niv.difficile.vagues } }];
    return [{ niv, moitie: { vagues: niv.vagues } }];
  }
  if (mode === "fiction" && saison.type === "Fever") niv = { ...niv, fever: { buffs: saison.buffsAuChoix } };
  const sup = difficulte === "stellaire" ? (saison.etages || []).find((e) => e.etage === 99) : null;
  // Ombre : une liste de 3 bénédictions au choix par nœud (nœud 1, nœud 2, nœud supplémentaire).
  const bn = (i) => (mode === "ombre" && Array.isArray((saison.buffsAuChoix || [])[i]) ? { buffsNoeud: saison.buffsAuChoix[i] } : {});
  if (!sup) return (niv.moities || []).map((m, i) => ({ niv: { ...niv, ...bn(i) }, moitie: m }));
  // Mode stellaire : les deux moitiés de l'étage + le nœud supplémentaire, avec la bénédiction de
  // l'étage partout, la réserve de cycles du nœud supplémentaire (45 en Mémoire du chaos, partagée)
  // et ses objectifs (« au moins 33 cycles restants »…).
  const commun = { cycles: sup.cycles || niv.cycles, tours: sup.tours || niv.tours, buff: niv.buff || sup.buff, objectifs: sup.objectifs, stellaire: true };
  const l = (niv.moities || []).map((m, i) => ({ niv: { ...niv, ...commun, ...bn(i) }, moitie: m }));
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
    if (trouvees.equipes.every((e) => e.gagne)) break;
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
  const { budget = Infinity, largeur = 18, nCrible = 1, nConfirme = 4, fin = Infinity, parts = [0, 1], surMieux = null, amorces = [] } = args;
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
  const deps = [...amorcesOk, ...departsDivers(ids).filter((_, i) => i % parts[1] === parts[0])];
  const notes = [];
  for (const dep of deps) {
    if (evals >= b || !temps()) break;
    const r = evaluer(dep);
    noter(r);
    notes.push(r);
  }
  notes.sort((x, y) => y.note - x.note);
  let meilleure = notes[0] || null;
  // 2. recherche locale depuis les meilleurs départs
  for (const dep of notes) {
    if (evals >= b || !temps()) break;
    let cour = dep;
    const voisins = () => ids.slice().sort((x, y) => (prior.get(y) ?? -Infinity) - (prior.get(x) ?? -Infinity)).slice(0, largeur);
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
      if (!meilleure || cour.note > meilleure.note) { meilleure = cour; if (surMieux) surMieux({ k, membres: cour.membres, note: cour.note }); }
    }
  }
  // 3. confirmation des meilleures en plus de combats
  const top = [...visites.values()].sort((x, y) => y.note - x.note).slice(0, 100);
  const conf = top.slice(0, 12).map((x) => C.evaluer(x.membres, k, nConfirme, {}));
  const reste = top.slice(12);
  return [...conf, ...reste].sort((x, y) => y.note - x.note).map((x) => ({ membres: x.membres, note: x.note }));
}

/** Étape 1b : meilleure combinaison d'équipes sans perso en double, à partir des candidats de chaque partie. */
export function combinerEquipesMode(args, candidats, { absents = false } = {}) {
  const parties = moitiesDe(args.mode, args.saison, args.niv, args.difficulte);
  const ids = vivier(args.personnages, args.exclus || []);
  const budget = args.budget || Infinity;
  let best = null;
  // Gagner partout d'abord : chaque nœud gagné vaut plus que n'importe quel écart de note (valeur()), puis la
  // somme des notes départage. Séparation et évaluation : on coupe une branche qui ne peut plus dépasser la meilleure.
  const tries = candidats.map((l) => (l || []).slice().sort((a, b) => valeur(args.mode, b.note) - valeur(args.mode, a.note)));
  const maxReste = new Array(parties.length + 1).fill(0);
  for (let k = parties.length - 1; k >= 0; k--) maxReste[k] = maxReste[k + 1] + (tries[k][0] ? valeur(args.mode, tries[k][0].note) : 0);
  const rec = (k, pris, acc, score) => {
    if (k === parties.length) {
      if (!best || score > best.score) best = { score, note: acc.reduce((t, c) => t + c.note, 0), equipes: acc.slice() };
      return;
    }
    if (best && score + maxReste[k] <= best.score) return;
    for (const c of tries[k]) {
      if (best && score + valeur(args.mode, c.note) + maxReste[k + 1] <= best.score) break; // liste triée : la suite est pire
      if (c.membres.some((x) => pris.has(x))) continue;
      for (const x of c.membres) pris.add(x);
      acc.push(c);
      rec(k + 1, pris, acc, score + valeur(args.mode, c.note));
      acc.pop();
      for (const x of c.membres) pris.delete(x);
    }
    // absents : un nœud peut rester sans équipe (aucun candidat compatible) ; la répartition le cherchera ensuite
    // dans les workers, au lieu du repli glouton sur le fil principal (qui bloquait la page).
    if (absents) {
      acc.push(ABSENT);
      rec(k + 1, pris, acc, score - 1e9);
      acc.pop();
    }
  };
  rec(0, new Set(), [], 0);
  if (best && best.equipes.some((c) => c === ABSENT)) {
    return { parties: parties.length, equipes: best.equipes.map((c) => (c === ABSENT ? { membres: [], note: -Infinity, gagne: false, absent: true } : { membres: c.membres, note: c.note, gagne: gagneNote(args.mode, c.note) })) };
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
  return { parties: parties.length, equipes: best.equipes.map((c) => ({ membres: c.membres, note: c.note, gagne: gagneNote(args.mode, c.note) })) };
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
  return optimiserMembre({ id, k, membres, personnages: args.personnages, inventaire: args.inventaire, evaluer: C.evaluer, nTri, nCroise, fin, pas: () => {}, reference: (r) => referenceCoupure(args.mode, r) });
}

/** Nombre d'évaluations du tri + du croisement pour un perso (pour la barre de progression). */
export function essaisMembre(p, inventaire) {
  const c = candidatsMembre(p, inventaire);
  return 1 + c.cavernes.length + c.planaires.length + c.cones.length + 9 + TOP * TOP + 1;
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
  const coneDe_ = (id, h) => (h && h.cone !== undefined ? h.cone : personnages[id] && personnages[id].cone ? { id: personnages[id].cone.id || (coneDe(personnages[id]) || { cat: {} }).cat.id, s: personnages[id].cone.s || 1 } : null);
  const equipes = equipes0.map((c, k) => {
    const f = C.evaluer(c.membres, k, nFinal, hypos[k]);
    const base = choix.length ? C.evaluer(c.membres, k, nFinal, {}) : f;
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
    const roi = (f.r && f.r.buffRoi) || (parties[k].niv.buffsRoi ? buffRoi(equipePourSim(c.membres, personnages).team, parties[k].niv.buffsRoi) : "");
    return {
      membres: c.membres, moitie: k + 1, supplementaire: !!parties[k].supplementaire, resultat: f.r, buffPF: fever, buffRoi: roi,
      cones: conesEq, equipements, gain: choix.length ? { note: f.note - base.note, avant: base.r } : null,
    };
  });
  onProgress({ fait: 1, total: 1 });
  return { parties: parties.length, equipes, total: totalMode(mode, equipes), stellaire: args.difficulte === "stellaire", objectifs: objectifsDe(mode, parties[0].niv) };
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
  return finirMode(args, trouvees, choix);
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
