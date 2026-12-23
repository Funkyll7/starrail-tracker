/**
 * palier.js — « quelles stats farmer pour atteindre tel score ? »
 *
 * Principe : on ajoute des rolls de sous-stats aux persos de l'équipe, deux par
 * deux, et on garde à chaque étape celui qui fait le plus monter le score
 * simulé. On s'arrête dès que le score visé est atteint avec la confiance
 * demandée (1 chance sur 2 = médiane, 3 sur 4, …) ou quand plus rien n'aide.
 *
 * Toutes les évaluations rejouent LES MÊMES combats (mêmes graines) : une
 * différence de score entre deux candidats vient donc des stats, pas du hasard.
 *
 * Valeur d'un roll : la MOYENNE d'un roll de sous-stat sur relique 5★, soit
 * 90 % du roll maximal (les trois paliers 80 / 90 / 100 % sont équiprobables).
 */

import { simulateEnsemble } from "./battle.js";
import { equipePourSim, baseDe as baseProfil } from "./profils.js";

export const ROLLS = {
  hp_pct: { nom: "PV %", v: 3.888, unite: "%" },
  atk_pct: { nom: "ATQ %", v: 3.888, unite: "%" },
  def_pct: { nom: "DÉF %", v: 4.86, unite: "%" },
  spd: { nom: "VIT", v: 2.3, unite: "" },
  cr: { nom: "Taux CRIT", v: 2.916, unite: "%" },
  cd: { nom: "DGT CRIT", v: 5.832, unite: "%" },
  brk: { nom: "Effet de Rupture", v: 5.832, unite: "%" },
};

/** Les sous-stats qui comptent pour chaque kit (les autres ne changent rien au modèle). */
export const UTILES = {
  castorice: ["hp_pct", "cr", "cd", "spd"],
  tribbie: ["hp_pct", "cr", "cd", "spd"],
  rmc: ["cd", "spd", "atk_pct"],
  luocha: ["atk_pct", "spd"],
  sunday: ["cd", "spd"],
  ruanmei: ["spd", "brk"],
  robin: ["atk_pct", "spd"],
  gallagher: ["spd", "brk"],
  aventurine: ["def_pct", "spd"],
  feixiao: ["atk_pct", "cr", "cd", "spd"],
  moze: ["atk_pct", "cr", "cd", "spd"],
  acheron: ["atk_pct", "cr", "cd", "spd"],
  jiaoqiu: ["atk_pct", "spd"],
  pela: ["spd"],
  blackswan: ["atk_pct", "spd"],
  theherta: ["atk_pct", "cr", "cd", "spd"],
  himeko: ["atk_pct", "cr", "cd", "spd"],
  bronya: ["cd", "spd"],
  luciole: ["atk_pct", "brk", "spd"],
  kafka: ["atk_pct", "spd"],
  seele: ["atk_pct", "cr", "cd", "spd"],
  clara: ["atk_pct", "cr", "cd"],
  archer: ["atk_pct", "cr", "cd", "spd"],
  hysilens: ["atk_pct", "ehr", "spd"],
  danhengpt: ["atk_pct", "spd"],
  phainon: ["atk_pct", "cr", "cd"],
  fuxuan: ["hp_pct", "spd"],
  hanya: ["spd"],
  bailu: ["hp_pct", "spd"],
  gepard: ["def_pct", "spd"],
  luka: ["atk_pct", "spd"],
  rin: ["atk_pct", "cr", "cd"],
  gilgamesh: ["atk_pct", "cr", "cd"],
  ellen: ["atk_pct", "cr", "cd", "spd"],
  astrayao: ["atk_pct", "cd", "spd"],
  himekonova: ["atk_pct", "cr", "cd"],
  robinest: ["hp_pct", "spd"],
  march7p: ["def_pct", "spd"],
  mcdestru: ["atk_pct", "cr", "cd"],
  mcpreserv: ["def_pct", "spd"],
  mcharmo: ["brk", "spd"],
  bladem: ["hp_pct", "cr", "cd"],
  cipher: ["atk_pct", "cr", "cd", "spd"],
  hyacine: ["hp_pct", "spd"],
  cerydra: ["atk_pct", "spd"],
  nocterna: ["hp_pct", "cr", "cd"],
  cyrene: ["hp_pct", "spd"],
  ashveil: ["atk_pct", "cr", "cd"],
  silverwolf: ["ehr", "spd"],
  boothill: ["brk", "spd"],
  rappa: ["brk", "atk_pct", "spd"],
  dahlia: ["brk", "spd"],
  mydei: ["hp_pct", "cr", "cd"],
  anaxa: ["atk_pct", "cr", "cd"],
  fugue: ["brk", "spd"],
  argenti: ["atk_pct", "cr", "cd"],
  ratio: ["atk_pct", "cr", "cd"],
  sparkle: ["cd", "spd"],
  micha: ["atk_pct", "cr", "cd"],
  jade: ["atk_pct", "cr", "cd"],
  blade: ["hp_pct", "cr", "cd"],
  yukong: ["spd"],
  jingliu: ["hp_pct", "cr", "cd", "spd"],
  huohuo: ["hp_pct", "spd"],
  yunli: ["atk_pct", "cr", "cd"],
  lingsha: ["brk", "spd"],
  herta: ["atk_pct", "cr", "cd", "spd"],
  saber: ["atk_pct", "cr", "cd", "spd"],
  topaz: ["atk_pct", "cr", "cd", "spd"],
  jingyuan: ["atk_pct", "cr", "cd", "spd"],
  hook: ["atk_pct", "cr", "cd"],
  natasha: ["hp_pct", "spd"],
  guinaifen: ["atk_pct", "spd"],
  sampo: ["atk_pct", "spd"],
  serval: ["atk_pct", "spd"],
  asta: ["spd"],
  tingyun: ["atk_pct", "spd"],
  lynx: ["hp_pct", "spd"],
  aglaea: ["atk_pct", "cr", "cd", "spd"],
  dhil: ["atk_pct", "cr", "cd", "spd"],
  yanqing: ["atk_pct", "cr", "cd", "spd"],
  welt: ["atk_pct", "cr", "cd", "spd"],
  march: ["atk_pct", "cr", "cd", "spd"],
  qingque: ["atk_pct", "cr", "cd", "spd"],
  sushang: ["atk_pct", "cr", "cd", "spd"],
  arlan: ["atk_pct", "cr", "cd", "spd"],
  danheng: ["atk_pct", "cr", "cd", "spd"],
  xueyi: ["atk_pct", "cr", "cd", "spd"],
  sparxie: ["atk_pct", "cr", "cd", "spd"],
  yaoguang: ["spd", "cr", "cd"],
  perle: ["def_pct", "spd"],
  evanescia: ["atk_pct", "cr", "cd"],
  sw999: ["spd", "atk_pct", "cr", "cd"],
  aion: ["spd", "cr", "cd"],
  avw: ["spd", "atk_pct", "cr", "cd"],
  mcelation: ["atk_pct", "cr", "cd", "spd"],
};

/** Base (perso + cône) d'une stat : exacte après import UID, estimée sinon. */
export const baseDe = baseProfil;

/** Rolls (par stat) → stats ajoutées, dans les unités du compte. */
export function deltaDepuisRolls(perso, rolls) {
  const d = {};
  for (const [k, n] of Object.entries(rolls || {})) {
    if (!n) continue;
    const r = ROLLS[k].v * n;
    if (k === "hp_pct") d.hp = (d.hp || 0) + (baseDe(perso, "hp").v * r) / 100;
    else if (k === "atk_pct") d.atk = (d.atk || 0) + (baseDe(perso, "atk").v * r) / 100;
    else if (k === "def_pct") d.def = (d.def || 0) + (baseDe(perso, "def").v * r) / 100;
    else d[k] = (d[k] || 0) + r;
  }
  return d;
}

function deltasEquipe(personnages, rollsParPerso) {
  const out = {};
  for (const [id, rolls] of Object.entries(rollsParPerso)) {
    if (personnages[id]) out[id] = deltaDepuisRolls(personnages[id], rolls);
  }
  return out;
}

/** Score au quantile qui correspond à la confiance voulue (0,5 → médiane). */
export function scoreA(res, confiance) {
  const i = Math.min(res.n - 1, Math.max(0, Math.floor((1 - confiance) * res.n)));
  return res.scores[i];
}

export function moyenne(res) {
  return res.scores.reduce((a, b) => a + b, 0) / res.n;
}

export function evaluer({ membres, personnages, buff, ensemble, n = 40, seed0 = 1000, rolls = {}, hypos = {} }) {
  const { team, manquants } = equipePourSim(membres, personnages, deltasEquipe(personnages, rolls), hypos);
  const res = simulateEnsemble(team, buff, ensemble, n, seed0);
  return { res, manquants };
}

/**
 * @param {object} o
 * @param {string[]} o.membres          ids de compte.personnages
 * @param {object}   o.personnages
 * @param {string}   o.buff
 * @param {object[]} o.ensemble         paramètres calés du boss
 * @param {number}   o.cible            score visé sur CE nœud
 * @param {number}   [o.confiance=0.5]  0,5 = une run sur deux, 0,75 = trois sur quatre
 * @param {number}   [o.n=40]           combats par jeu de paramètres et par évaluation
 * @param {number}   [o.pas=2]          rolls ajoutés par étape
 * @param {number}   [o.maxEtapes=14]
 * @param {number}   [o.plafond=10]     rolls supplémentaires max par stat et par perso
 * @param {(p: object) => void} [o.onProgress]
 */
export function optimiser(o) {
  const {
    membres, personnages, buff, ensemble, cible, confiance = 0.5, n = 40, pas = 2,
    maxEtapes = 14, plafond = 10, onProgress = () => {}, hypos = {},
  } = o;
  const seed0 = 1000;
  const rolls = {};
  const evalue = (r) => evaluer({ membres, personnages, buff, ensemble, n, seed0, rolls: r, hypos }).res;

  const depart = evaluer({ membres, personnages, buff, ensemble, n: Math.max(n, 80), seed0, hypos });
  const avant = depart.res;
  let courant = evalue(rolls);
  let obj = scoreA(courant, confiance);
  const etapes = [];

  const candidats = [];
  for (const id of membres) {
    const p = personnages[id];
    if (!p || !UTILES[p.kit]) continue;
    for (const stat of UTILES[p.kit]) candidats.push({ id, stat });
  }

  // Le temps de victoire avance PAR PALIERS (un tour de plus ou de moins) :
  // deux rolls peuvent ne rien changer là où quatre font gagner un tour. On
  // essaie donc +pas, puis +2×pas et +3×pas, et on compare le gain PAR ROLL.
  const tailles = [pas, 2 * pas, 3 * pas];
  const total = Math.max(1, maxEtapes * candidats.length * tailles.length);
  let fait = 0;
  for (let etape = 0; etape < maxEtapes && obj < cible; etape++) {
    let best = null;
    const moyCourante = moyenne(courant);
    for (const c of candidats) {
      const deja = (rolls[c.id] && rolls[c.id][c.stat]) || 0;
      for (const taille of tailles) {
        fait++;
        if (deja + taille > plafond) continue;
        const essai = structuredClone(rolls);
        essai[c.id] = essai[c.id] || {};
        essai[c.id][c.stat] = deja + taille;
        const r = evalue(essai);
        const so = scoreA(r, confiance);
        const sm = moyenne(r);
        // Efficacité : points gagnés par roll, au quantile visé d'abord, en
        // moyenne ensuite (départage, et seul signal quand le quantile stagne).
        const eff = (so - obj) / taille;
        const effm = (sm - moyCourante) / taille;
        if (so <= obj && sm <= moyCourante + 1) continue;
        if (!best || eff > best.eff || (eff === best.eff && effm > best.effm)) {
          best = { c, essai, r, so, sm, eff, effm, taille };
        }
      }
      onProgress({ fait, total, etape: etape + 1, obj });
    }
    if (!best) break;
    Object.assign(rolls, best.essai);
    courant = best.r;
    obj = best.so;
    etapes.push({ id: best.c.id, stat: best.c.stat, rolls: best.taille, score: obj });
    onProgress({ fait, total, etape: etape + 1, obj });
  }

  // Résultat final rejoué sur plus de combats, pour des chiffres affichés stables.
  const apres = evaluer({ membres, personnages, buff, ensemble, n: Math.max(n, 80), seed0, rolls, hypos }).res;
  const chanceDe = (res) => res.scores.filter((x) => x >= cible).length / res.n;
  return {
    cible,
    confiance,
    atteint: scoreA(apres, confiance) >= cible,
    avant: resumeCourt(avant),
    apres: resumeCourt(apres),
    chanceAvant: chanceDe(avant),
    chanceApres: chanceDe(apres),
    rolls,
    etapes,
    manquants: depart.manquants,
    besoins: besoins(personnages, rolls),
  };
}

export function resumeCourt(res) {
  return {
    n: res.n, med: res.med, p10: res.p10, p90: res.p90, p1: res.p1, fail: res.fail,
    scoreMed: res.scoreMed, scoreP10: res.scoreP10, scoreP90: res.scoreP90,
    histo: histogramme(res.scores),
  };
}

function histogramme(scores) {
  const bornes = [];
  for (let x = 2000; x <= 3400; x += 50) bornes.push(x);
  const comptes = bornes.map(() => 0);
  for (const s of scores) {
    let i = Math.floor((Math.min(3399, Math.max(2000, s)) - 2000) / 50);
    comptes[i]++;
  }
  return { bornes, comptes, n: scores.length };
}

/** Traduit les rolls en « stat actuelle → stat visée » par perso. */
export function besoins(personnages, rolls) {
  const out = [];
  for (const [id, r] of Object.entries(rolls)) {
    const p = personnages[id];
    if (!p) continue;
    const lignes = [];
    for (const [stat, n] of Object.entries(r)) {
      if (!n) continue;
      const roll = ROLLS[stat];
      const champ = { hp_pct: "hp", atk_pct: "atk", def_pct: "def" }[stat] || stat;
      const actuel = (p.stats || {})[champ] || 0;
      const ajout = deltaDepuisRolls(p, { [stat]: n })[champ] || 0;
      const base = champ === stat ? null : baseDe(p, champ);
      // La Poétesse 4p perd son bonus de CRIT en passant 95 puis 110 de VIT.
      let alerte = "";
      if (stat === "spd" && /po[eé]t|mourning/i.test((p.sets || []).map((s) => `${s.nom}:${s.n}`).join(" "))) {
        const v = actuel + ajout;
        if (actuel < 95 && v >= 95) alerte = "Passe 95 de VIT : le bonus Poétesse tombe de +32 % à +20 % de CRIT (déjà compté dans la simulation).";
        if (actuel < 110 && v >= 110) alerte = "Passe 110 de VIT : plus aucun bonus de CRIT Poétesse (déjà compté dans la simulation).";
      }
      lignes.push({
        alerte,
        stat,
        nom: roll.nom,
        rolls: n,
        gainAffiche: roll.v * n,
        unite: roll.unite,
        champ,
        actuel,
        vise: actuel + ajout,
        baseEstimee: base ? base.estimee : false,
      });
    }
    if (lignes.length) out.push({ id, nom: p.nom, lignes, total: lignes.reduce((t, l) => t + l.rolls, 0) });
  }
  return out;
}

/** Rolls « utiles » déjà présents sur les reliques d'un perso (si importées). */
export function rollsActuels(perso) {
  const out = {};
  for (const r of perso.reliques || []) {
    for (const s of r.subs || []) out[s.k] = (out[s.k] || 0) + (s.n || 1);
  }
  return out;
}
