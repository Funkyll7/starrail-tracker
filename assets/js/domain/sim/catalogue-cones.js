/**
 * catalogue-cones.js — cônes de lumière que le calculateur sait essayer.
 *
 * Uniquement des effets VÉRIFIÉS (sources en bas de fichier). Les valeurs sont
 * données par superposition : [S1, S2, S3, S4, S5]. Quand seule la valeur S1
 * est connue, le tableau n'a qu'une case et l'interface le signale.
 *
 * `base` : PV / ATQ / DÉF du cône au niveau 80 (null = inconnues : le
 * calculateur garde alors la base du cône actuel et le signale).
 *
 * `stats` : bonus visibles dans le panneau (mêmes clés que les sous-stats).
 * `effets` : ce que le panneau ne montre pas, en effets du simulateur :
 *   equipeDmg, crEquipe, cdEquipe, equipeAtkPct      buffs d'équipe (≈ permanents)
 *   dmgSiMemo     porteur (+ mnémosprite) quand le mnémosprite est présent
 *   cdMemo        DGT CRIT du mnémosprite
 *   memoIgnDef    DÉF ignorée par les mnémosprites
 *   dmgAllieMem   le perso soutenu par le mnémosprite (Castorice, ici)
 *   dmgEquipeSurUlt {tours}   après l'ultime du porteur (Reflet du passé)
 *   avanceEquipeSurUlt        après l'ultime (Ça n'arrête pas de danser !)
 *   vitEquipeSurUlt           +X VIT à l'équipe 1 tour après l'ultime
 *   dmgAllieSuivant           après la compétence : prochain allié à agir
 *   energieDebut / energieEquipeDebut / energieParCible / energieAttaque /
 *   energieAllieTour / energieEquipeCompetence
 *   avanceApresBasique
 *   castoriceSig, danse      effets déjà dans le modèle calé (traités à part)
 *   soinsSelonRes {cap}      Perfect Timing
 * `approx` : texte qui dit ce qui est simplifié.
 */

import { ETATS } from "./etats-cones.js";
import { CONES_JEU } from "./equipement-jeu.js";
import { ID_KIT } from "./eidolons.js";
import { KITS_AUTO } from "./kits-auto.js";

export const CONES = [
  /* ------------------------------ Souvenir ------------------------------ */
  {
    id: "mfmb", voie: "Souvenir", r: 5, nom: "Make Farewells More Beautiful", fr: "cône signature de Castorice",
    motif: /farewell|adieu|signature.*castorice|castorice.*signature/,
    base: { hp: 1270, atk: 529, def: 396 }, stats: { hp_pct: [30] }, effets: [{ t: "castoriceSig" }],
    texte: "PV +30 % ; perte de PV pendant son tour → 30 % de DÉF ignorée ; avance de 12 % quand le mnémosprite disparaît",
  },
  {
    id: "sweat", voie: "Souvenir", r: 4, nom: "Sweat Now, Cry Less", motif: /sweat now|cry less/,
    base: { hp: 847, atk: 476, def: 397 }, stats: { cr: [12] }, effets: [{ t: "dmgSiMemo", v: [0.24, 0.27, 0.3, 0.33, 0.36] }],
    texte: "CRIT +12 % ; mnémosprite présent : porteur et mnémosprite +24 % DGT",
  },
  {
    id: "victory", voie: "Souvenir", r: 4, nom: "Victory In a Blink", motif: /victory in a blink/,
    base: { hp: 846, atk: 476, def: 396 }, stats: { cd: [12] }, effets: [{ t: "dmgAllieMem", v: [0.08, 0.1, 0.12, 0.14, 0.16] }],
    texte: "DGT CRIT +12 % ; alliés ciblés par le mnémosprite +8 % DGT 3 tours", approx: "compté sur Castorice en permanence",
  },
  {
    id: "geniuses", voie: "Souvenir", r: 4, nom: "Geniuses' Greetings", motif: /genius.*greeting/,
    base: { hp: 952, atk: 476, def: 330 }, stats: { atk_pct: [16] }, effets: [{ t: "dmgBasic", v: [0.2, 0.25, 0.3, 0.35, 0.4] }],
    texte: "ATQ +16 % ; après l'ultime, DGT d'ATQ normale +20 % (porteur et mnémosprite) 3 tours", approx: "compté en permanence",
  },
  {
    id: "flower", voie: "Souvenir", r: 4, nom: "The Flower Remembers", motif: /flower remembers/,
    base: null, stats: { cd: [24] }, effets: [{ t: "cdMemo", v: [0.24, 0.3, 0.36, 0.42, 0.48] }],
    texte: "DGT CRIT +24 % ; DGT CRIT du mnémosprite +24 %",
  },
  {
    id: "pink", voie: "Souvenir", r: 4, nom: "Fly Into a Pink Tomorrow", motif: /pink tomorrow/,
    base: null, stats: { cd: [12] }, effets: [{ t: "equipeDmgSiRmc", v: [0.08, 0.1, 0.12, 0.14, 0.16] }],
    texte: "DGT CRIT +12 % ; porté par le Pionnier Souvenir : +8 % DGT à toute l'équipe",
  },
  {
    id: "curtain", voie: "Souvenir", r: 5, nom: "Memory's Curtain Never Falls", motif: /curtain never falls/,
    base: null, stats: { spd_pct: [6] }, effets: [{ t: "equipeDmg", v: [0.08, 0.1, 0.12, 0.14, 0.16] }],
    texte: "VIT +6 % ; après la compétence, toute l'équipe +8 % DGT 3 tours", approx: "compté en permanence",
  },
  {
    id: "evernight", voie: "Souvenir", r: 5, nom: "To Evernight's Stars", motif: /evernight/,
    base: null, stats: { hp_pct: [30] }, effets: [{ t: "memoIgnDef", v: [0.2, 0.225, 0.25, 0.275, 0.3] }, { t: "dmgSiMemo", v: [0.3, 0.375, 0.45, 0.525, 0.6] }],
    texte: "PV +30 % ; quand le mnémosprite agit : mnémosprites −20 % DÉF ennemie, porteur et mnémosprite +30 % DGT",
  },
  {
    id: "woven", voie: "Souvenir", r: 5, nom: "Time Woven into Gold", motif: /time woven/,
    base: null, stats: { spd: [12] }, effets: [{ t: "cd", v: [0.45, 0.525, 0.6, 0.675, 0.75] }],
    texte: "VIT de base +12 ; jusqu'à 6 × 9 % DGT CRIT (porteur et mnémosprite)", approx: "cumuls comptés à 5 en moyenne",
  },
  {
    id: "reminiscence", voie: "Souvenir", r: 3, nom: "Reminiscence", motif: /reminiscence/,
    base: null, stats: {}, effets: [{ t: "dmgSiMemo", v: [0.24, 0.27, 0.3, 0.33, 0.36] }],
    texte: "+8 % DGT par tour du mnémosprite (4 cumuls max)", approx: "compté à 3 cumuls",
  },

  /* ------------------------------ Harmonie ------------------------------ */
  {
    id: "dance", voie: "Harmonie", r: 4, nom: "Dance! Dance! Dance!", fr: "Ça n'arrête pas de danser !", motif: /dance! dance|danser/,
    base: { hp: 952, atk: 423, def: 396 }, stats: {}, effets: [{ t: "danse", v: [0.16, 0.18, 0.2, 0.22, 0.24] }],
    texte: "ultime : toute l'équipe avance de 16/18/20/22/24 %",
  },
  {
    id: "psim", voie: "Harmonie", r: 5, nom: "Past Self in Mirror", fr: "Reflet du passé", motif: /past self|reflet du passe/,
    base: { hp: 1058, atk: 529, def: 529 }, stats: { brk: [60, 70, 80, 90, 100] },
    effets: [{ t: "dmgEquipeSurUlt", v: [0.24, 0.28, 0.32, 0.36, 0.4], tours: 3 }, { t: "energieEquipeDebut", v: [10, 12.5, 15, 17.5, 20], fixe: true }, { t: "energieVague", v: [10, 12.5, 15, 17.5, 20] }, { t: "pcUltRupture", v: [1.5, 1.5, 1.5, 1.5, 1.5] }],
    texte: "Rupture +60–100 % ; ultime : équipe +24–40 % DGT 3 tours ; +10–20 énergie à tous au départ",
  },
  {
    id: "btbio", voie: "Harmonie", r: 5, nom: "But the Battle Isn't Over", motif: /battle isn.?t over/,
    base: { hp: 1164, atk: 529, def: 463 }, stats: { err: [10, 12, 14, 16, 18] },
    effets: [{ t: "dmgAllieSuivant", v: [0.3, 0.35, 0.4, 0.45, 0.5] }],
    texte: "RÉG +10–18 % ; compétence : le prochain allié à agir +30–50 % DGT ; +1 PC tous les 2 ultimes lancés sur un allié",
  },
  {
    id: "earthly", voie: "Harmonie", r: 5, nom: "Earthly Escapade", motif: /earthly escapade/,
    base: { hp: 1164, atk: 529, def: 463 }, stats: { cd: [32, 39, 46, 53, 60] },
    effets: [{ t: "crEquipe", v: [0.07, 0.077, 0.084, 0.091, 0.098] }, { t: "cdEquipe", v: [0.196, 0.245, 0.294, 0.343, 0.392] }],
    texte: "DGT CRIT +32–60 % ; Masque : alliés CRIT +10–14 %, DGT CRIT +28–56 %", approx: "Masque compté actif 70 % du temps",
  },
  {
    id: "iftime", voie: "Harmonie", r: 5, nom: "If Time Were a Flower", motif: /if time were a flower/,
    base: null, stats: { cd: [36] }, effets: [{ t: "energieDebut", v: [21, 21, 21, 21, 21] }, { t: "cdEquipe", v: [0.48, 0.6, 0.72, 0.84, 0.96] }],
    texte: "DGT CRIT +36 % ; +21 énergie au départ ; Présage (au départ et après chaque ATQ de suivi, 2 tours) : DGT CRIT de toute l'équipe +48 %", approx: "Présage compté en permanence",
  },
  {
    id: "carve", voie: "Harmonie", r: 4, nom: "Carve the Moon, Weave the Clouds", motif: /carve the moon/,
    base: { hp: 952, atk: 476, def: 330 }, stats: {},
    effets: [{ t: "equipeAtkPct", v: [0.033, 0.04, 0.05, 0.057, 0.067] }, { t: "cdEquipe", v: [0.04, 0.05, 0.06, 0.07, 0.08] }],
    texte: "un buff d'équipe au hasard à chaque tour (ATQ, DGT CRIT ou RÉG)", approx: "moyenne des trois tirages",
  },
  {
    id: "memories", voie: "Harmonie", r: 4, nom: "Memories of the Past", motif: /memories of the past/,
    base: { hp: 952, atk: 423, def: 396 }, stats: { brk: [28, 35, 42, 49, 56] }, effets: [{ t: "energieAttaque", v: [4, 5, 6, 7, 8] }],
    texte: "Rupture +28–56 % ; +4–8 énergie quand il attaque (1 fois par tour)",
  },
  {
    id: "pastfuture", voie: "Harmonie", r: 4, nom: "Past and Future", motif: /past and future/,
    base: { hp: 952, atk: 423, def: 396 }, stats: {}, effets: [{ t: "dmgAllieSuivant", v: [0.16, 0.2, 0.24, 0.28, 0.32] }],
    texte: "compétence : le prochain allié à agir +16–32 % DGT",
  },
  {
    id: "planetary", voie: "Harmonie", r: 4, nom: "Planetary Rendezvous", motif: /planetary rendezvous/,
    base: { hp: 1058, atk: 423, def: 330 }, stats: {}, effets: [{ t: "memeElementTous", v: [0.12, 0.15, 0.18, 0.21, 0.24] }],
    texte: "alliés du même élément que le porteur +12–24 % DGT",
  },
  {
    id: "dreamville", voie: "Harmonie", r: 4, nom: "Dreamville Adventure", motif: /dreamville/,
    base: { hp: 952, atk: 423, def: 396 }, stats: {}, effets: [{ t: "equipeDmg", v: [0.06, 0.07, 0.08, 0.09, 0.1] }],
    texte: "équipe +12–20 % DGT pour le type de sa dernière action", approx: "compté à moitié",
  },
  {
    id: "chorus", voie: "Harmonie", r: 3, nom: "Chorus", motif: /^chorus|choeur/,
    base: { hp: 846, atk: 317, def: 264 }, stats: {}, effets: [{ t: "equipeAtkPct", v: [0.08, 0.09, 0.1, 0.11, 0.12] }],
    texte: "équipe ATQ +8–12 %",
  },

  /* ------------------------------ Abondance ----------------------------- */
  {
    id: "echoes", voie: "Abondance", r: 5, nom: "Echoes of the Coffin", motif: /echoes of the coffin|echos du cercueil/,
    base: { hp: 1164, atk: 582, def: 396 }, stats: { atk_pct: [24, 28, 32, 36, 40] },
    effets: [{ t: "energieParCible", v: [3, 3.5, 4, 4.5, 5] }, { t: "vitEquipeSurUlt", v: [12, 14, 16, 18, 20] }],
    texte: "ATQ +24–40 % ; +3–5 énergie par ennemi touché ; ultime : équipe +12–20 VIT 1 tour",
  },
  {
    id: "nightfright", voie: "Abondance", r: 5, nom: "Night of Fright", motif: /night of fright/,
    base: { hp: 1164, atk: 476, def: 529 }, stats: { err: [12, 14, 16, 18, 20] }, effets: [{ t: "equipeAtkPct", v: [0.12, 0.14, 0.16, 0.18, 0.2] }],
    texte: "RÉG +12–20 % ; chaque soin : ATQ +2,4 % (5 cumuls, 2 tours) à l'allié soigné", approx: "5 cumuls comptés sur toute l'équipe",
  },
  {
    id: "timewaits", voie: "Abondance", r: 5, nom: "Time Waits for No One", motif: /time waits/,
    base: { hp: 1270, atk: 476, def: 463 }, stats: { hp_pct: [18, 21, 24, 27, 30], heal: [12, 14, 16, 18, 20] }, effets: [{ t: "tempsAdd", v: [0.36, 0.42, 0.48, 0.54, 0.6] }],
    texte: "PV +18–30 %, soins +12–20 % ; quand un allié attaque : DGT additionnels = 36–60 % des soins enregistrés (1 fois par tour, sans bonus)",
    approx: "soins enregistrés : ceux prodigués pendant les actions du porteur",
  },
  {
    id: "postop", voie: "Abondance", r: 4, nom: "Post-Op Conversation", motif: /post.?op/,
    base: { hp: 1058, atk: 423, def: 330 }, stats: { err: [8, 10, 12, 14, 16] }, effets: [{ t: "soinsUlt", v: [0.12, 0.15, 0.18, 0.21, 0.24] }],
    texte: "RÉG +8–16 % ; soins prodigués +12–24 % pendant l'ultime",
  },
  {
    id: "quid", voie: "Abondance", r: 4, nom: "Quid Pro Quo", motif: /quid pro quo/,
    base: { hp: 952, atk: 423, def: 396 }, stats: {}, effets: [{ t: "energieAllieTour", v: [8, 10, 12, 14, 16] }],
    texte: "début de tour : +8–16 énergie à un allié sous 50 % d'énergie",
  },
  {
    id: "shared", voie: "Abondance", r: 4, nom: "Shared Feeling", motif: /shared feeling/,
    base: { hp: 952, atk: 423, def: 396 }, stats: { heal: [10, 12, 15, 17, 20] }, effets: [{ t: "energieEquipeCompetence", v: [2, 2.5, 3, 3.5, 4] }],
    texte: "soins +10–20 % ; compétence : +2–4 énergie à toute l'équipe",
  },
  {
    id: "perfect", voie: "Abondance", r: 4, nom: "Perfect Timing", motif: /perfect timing/,
    base: { hp: 952, atk: 423, def: 396 }, stats: { res: [16, 20, 24, 28, 32] },
    effets: [{ t: "soinsSelonRes", v: [0.33, 0.36, 0.39, 0.42, 0.45], cap: [0.15, 0.18, 0.21, 0.24, 0.27] }],
    texte: "RÉS +16–32 % ; soins + 33–45 % de la RÉS (plafond 15–27 %)",
  },
  {
    id: "heyover", voie: "Abondance", r: 4, nom: "Hey, Over Here", motif: /hey, over here/,
    base: { hp: 952, atk: 423, def: 396 }, stats: { hp_pct: [8, 9, 10, 11, 12] }, effets: [{ t: "heal", v: [0.08, 0.095, 0.11, 0.125, 0.14] }],
    texte: "PV +8–12 % ; soins +16–28 % après la compétence", approx: "soins comptés à moitié",
  },
  {
    id: "warmth", voie: "Abondance", r: 4, nom: "Warmth Shortens Cold Nights", motif: /warmth shortens/,
    base: { hp: 1058, atk: 370, def: 396 }, stats: { hp_pct: [16, 20, 24, 28, 32] }, effets: [{ t: "soinEquipeBasComp", v: [0.02, 0.025, 0.03, 0.035, 0.04] }],
    texte: "PV +16–32 % ; ATQ normale ou compétence : soin de 2–4 % des PV max à tous",
  },
  {
    id: "whatisreal", voie: "Abondance", r: 4, nom: "What Is Real?", motif: /what is real/,
    base: { hp: 1058, atk: 423, def: 330 }, stats: { brk: [24, 30, 36, 42, 48] }, effets: [{ t: "soinBasique", v: [0.02, 0.025, 0.03, 0.035, 0.04] }],
    texte: "Rupture +24–48 % ; l'ATQ normale rend 2–4 % des PV max + 800",
  },
  {
    id: "multiplication", voie: "Abondance", r: 3, nom: "Multiplication", motif: /multiplication/,
    base: { hp: 952, atk: 317, def: 198 }, stats: {}, effets: [{ t: "avanceApresBasique", v: [0.12, 0.14, 0.16, 0.18, 0.2] }],
    texte: "après une attaque normale : prochaine action avancée de 12–20 %",
  },
  {
    id: "finefruit", voie: "Abondance", r: 3, nom: "Fine Fruit", motif: /fine fruit/,
    base: { hp: 952, atk: 317, def: 198 }, stats: {}, effets: [{ t: "energieEquipeDebut", v: [6, 7, 9, 10, 12] }],
    texte: "+6–12 énergie à toute l'équipe au départ",
  },
];

/*
 * Tous les autres cônes du jeu (172 en 4.7), générés depuis ses données
 * (equipement-jeu.js) : stats du panneau exactes, effets lus dans le texte, puis
 * conditions suivies en combat (ci-dessous) ; `approx` ne reste que sur un cône ajouté sans relecture. Les cônes vérifiés ci-dessus gardent la priorité.
 */
const VOIE_JEU = { Warrior: "Destruction", Rogue: "Chasse", Mage: "Érudition", Shaman: "Harmonie", Warlock: "Nihilité", Knight: "Préservation", Priest: "Abondance", Memory: "Souvenir", Elation: "Allégresse" };
const echapper = (t) => normal(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
for (const [id, c] of Object.entries(CONES_JEU)) {
  const deja = CONES.find((x) => x.motif.test(normal(c.nomEn)) || x.motif.test(normal(c.nom)) || normal(x.nom) === normal(c.nomEn));
  if (deja) {
    // Stats du panneau et base : celles du jeu, à chaque superposition (exactes).
    deja.idJeu = id;
    deja.nomFr = c.nom; // nom français du jeu (les entrées vérifiées sont écrites avec le nom anglais)
    if (c.base) deja.base = c.base;
    deja.stats = c.stats;
    continue;
  }
  CONES.push({
    id: `j${id}`, idJeu: id, voie: c.voie, r: c.r, nom: c.nomEn, fr: c.nom, nomFr: c.nom,
    motif: new RegExp(`^(${echapper(c.nomEn)}|${echapper(c.nom)})$`),
    base: c.base, stats: c.stats, effets: c.effets, auto: true,
    texte: c.textes[0], approx: "effet lu dans le texte du jeu, conditions supposées remplies",
  });
}

/*
 * Cônes dont l'effet se déclenche en éliminant un ennemi (textes du jeu, valeurs S1 → S5) :
 * actifs dans les rencontres à plusieurs ennemis (modes de fin de jeu), sans effet sur un boss seul.
 */
/* Cônes de l'Allégresse : Panache gagné avant la compétence (23065) ou l'ultime sur soi (23057), EquipmentSkillConfig S1 → S5. */
for (const [idJeu, ef] of [["23065", { t: "panacheComp", v: [10, 12, 14, 16, 18] }], ["23057", { t: "panacheUltSoi", v: [20, 25, 30, 35, 40] }],
  // Ascension terrestre (Sunday) : énergie à chaque compétence ou ultime sur un seul allié, 1 PC toutes les 2 fois.
  ["23034", { t: "ascension", v: [6, 6.5, 7, 7.5, 8] }],
  // Pas de service les jours de pluie (Ellen) : En-cas (ATQ) et Boisson glacée (DÉF ignorée) ; D'une même lueur (Astra Yao) : avance et DGT CRIT de tous.
  ["23066", { t: "encasAtk", v: [0.2, 0.23, 0.26, 0.29, 0.32] }], ["23066", { t: "boissonIgn", v: [0.12, 0.14, 0.16, 0.18, 0.2] }],
  ["23067", { t: "melodieCd", v: [0.4, 0.5, 0.6, 0.7, 0.8] }], ["23067", { t: "melodieAvance", v: [0.24, 0.24, 0.24, 0.24, 0.24] }]]) {
  const c = CONES.find((x) => x.idJeu === idJeu);
  if (c) c.effets = [...(c.effets || []), ef];
}
/* Au premier écho d'Aha : DÉF ignorée par toute l'équipe à partir de la première compétence lancée sur un seul autre allié (MEquip_23065_TeamAura), pas dès le départ. */
{ const c = CONES.find((x) => x.idJeu === "23065"); if (c) c.effets = c.effets.map((e) => (e.t === "defIgn" ? { t: "auraEcho", v: e.v, relu: true } : e)); }
/* Ascension terrestre sur Sunday : l'Hymne se cumule en combat (cumulsDimanche dans battle.js) au lieu d'être acquis d'emblée. */
const t23034 = CONES.find((c) => c.idJeu === "23034");
if (t23034) t23034.effets = t23034.effets.map((e) => (e.t === "dmg" && e.cible ? { ...e, hymne: true } : e));
/* Ce pourquoi chantent les océans (Hysilens) : Envoûtement selon les malus du porteur ; VIT des seuls alliés qui attaquent. */
const t23047 = CONES.find((c) => c.idJeu === "23047");
if (t23047) {
  t23047.effets = t23047.effets.map(({ equipe, ...e }) => ({ ...e, t: { vulnDot: "envoutement", spdPct: "envoutementVit" }[e.t] || e.t }));
  t23047.approx = undefined; // chance de base 80 %, portée au-delà de 100 % par l'EHR du porteur attitré
}
/* Juste de la patience (Kafka) : la VIT monte d'un cumul après chaque attaque (3 max), pas dès le départ (MEquip_23006_Main). */
const t23006 = CONES.find((c) => c.idJeu === "23006");
if (t23006) {
  t23006.effets = t23006.effets.map((e) => (e.t === "spdPct" ? { ...e, t: "vitParAttaque", v: e.v.map((x) => x / 3), max: 3 } : e));
  t23006.approx = undefined;
}
/* Le combat n'est pas terminé : après la compétence du porteur, DGT + au prochain allié à agir, 1 tour (MEquip_23003_Sub). */
const t23003 = CONES.find((c) => c.idJeu === "23003");
if (t23003 && !(t23003.effets || []).some((e) => e.t === "dmgAllieSuivant")) t23003.effets = [...(t23003.effets || []), { t: "dmgAllieSuivant", v: [0.3, 0.35, 0.4, 0.45, 0.5] }];
/* Le long de la rive : la Bulle du vide est un malus posé à chaque attaque (MEquip_23024_Main) : Rêve flétri d'Achéron, Exploratrice des abîmes. */
const t23024 = CONES.find((c) => c.idJeu === "23024");
if (t23024 && !(t23024.effets || []).some((e) => e.t === "bulleVide")) t23024.effets = [...(t23024.effets || []), { t: "bulleVide", v: [1, 1, 1, 1, 1] }];
/* Lumières nocturnes : recharge par attaque alliée (5 cumuls, perdus à l'ultime) ; ATQ et DGT d'équipe posés par l'ultime. */
const t23026 = CONES.find((c) => c.idJeu === "23026");
if (t23026) {
  t23026.effets = t23026.effets.map((e) => ({ ...e, t: { errPct: "noctErr", atkPct: "noctAtk", dmg: "noctDmg" }[e.t] || e.t }));
  t23026.approx = undefined;
}
/* Retour aux ténèbres : après un coup critique, chance fixe de dissiper 1 bonus de la cible (texte du jeu). */
const t21031 = CONES.find((c) => c.idJeu === "21031");
if (t21031) {
  t21031.effets = [...(t21031.effets || []), { t: "dissipeBonusCrit", v: [0.16, 0.2, 0.24, 0.28, 0.32] }];
  t21031.approx = undefined;
}

/* Thus Burns the Dawn (Phaénon) : « Soleil ardent » (DGT +60 % S1) seulement après l'ultime, pendant
 * la transformation en Khaslana (texte du jeu) — pas en permanence. */
const t23044 = CONES.find((c) => c.id === "j23044");
if (t23044) {
  t23044.effets = (t23044.effets || []).map((e) => (e.t === "dmg" ? { ...e, t: "dmgKhaslana" } : e));
  t23044.approx = "Soleil ardent : DGT + pendant Khaslana uniquement";
}

/*
 * Cônes dont la condition est suivie en combat (Config/ConfigAbility/Equip, version 4.8 ; valeurs S1 → S5 d'EquipmentSkillConfig).
 */
const serie = (a, b) => [0, 1, 2, 3, 4].map((i) => a + ((b - a) * i) / 4);
const EFFETS_RELUS = {
  21001: [{ t: "dmg", v: serie(0.12, 0.24), si: "parMalus3" }], // Bonne nuit et dors bien : par malus de la cible
  21010: [{ t: "memeCible", v: serie(0.08, 0.16) }], // Coup d'épée
  21053: [{ t: "bouclierDonne", v: serie(0.12, 0.24) }, { t: "dmg", v: serie(0.12, 0.2), equipe: true, si: "attaquantBouclier" }], // Une route à jamais paisible
  21064: [{ t: "vulnComidgt", v: serie(0.06, 0.1) }],
  22002: [{ t: "dmgPostUlt", v: serie(0.18, 0.3) }],
  23000: [{ t: "atkParEnnemi", v: serie(0.09, 0.15) }, { t: "dmgRuptureCamp", v: serie(0.3, 0.5) }],
  23002: [{ t: "irreprochable", v: serie(0.24, 0.4), soinAtk: serie(0.08, 0.12) }],
  23003: [{ t: "dmgAllieSuivant", v: serie(0.3, 0.5) }, { t: "pcUltAllie", v: serie(1, 1) }],
  23004: [{ t: "dmg", v: serie(0.24, 0.4), si: "malus" }, { t: "atkComp", v: serie(0.24, 0.4), ehr: serie(0.18, 0.3) }],
  23029: [{ t: "sansDefense", v: serie(0.1, 0.18) }, { t: "cerne", v: serie(0.14, 0.22) }],
  23036: [{ t: "tapisserie", v: serie(0.09, 0.15), basique: serie(0.09, 0.15) }],
  23046: [{ t: "atkPct", v: serie(0.4, 0.8), si: "pcMax6" }, { t: "atkParCompetence", v: serie(0.1, 0.2), max: 4 }],
  24000: [{ t: "atkParAttaque", v: serie(0.08, 0.16), max: 4 }, { t: "dmgApresRupture", v: serie(0.12, 0.24) }],
  24004: [{ t: "atkParCible", v: serie(0.04, 0.08) }, { t: "vitTroisCibles", v: serie(0.08, 0.16) }],
};
for (const [id, eff] of Object.entries(EFFETS_RELUS)) {
  const c = CONES.find((x) => String(x.idJeu) === id);
  if (c) { c.effets = eff; c.approx = undefined; }
}
{ const c = CONES.find((x) => x.idJeu === "22006"); if (c) c.effets = [...c.effets, { t: "tracons", v: serie(0.6, 1) }]; }
{ const c = CONES.find((x) => x.idJeu === "24003"); if (c) c.effets = [...c.effets, { t: "energieMortDot", v: serie(4, 6) }]; } // MEquip_24003_Main, OnListenCharacterDie
/* Relus sans écart avec le jeu : bonus de départ, conditions suivies, effets permanents. */
for (const id of ["20000", "20004", "21003", "21008", "21009", "21016", "21022", "21040", "23024", "23034", "23057", "23065", "24001", "24002", "24003"]) {
  const c = CONES.find((x) => String(x.idJeu) === id);
  if (c) c.approx = undefined;
}

/* Cônes à déclencheur, durée ou cumuls (etats-cones.js) : seuls les effets permanents restent ici. */
const PERMANENTS = {
  21006: [{ t: "dmgFua", v: serie(0.24, 0.48) }],
  21017: [{ t: "dmgBasic", v: serie(0.24, 0.48) }, { t: "dmgSkill", v: serie(0.24, 0.48) }],
  23005: [{ t: "aggroPct", v: serie(2, 2) }], // MEquip_23005_Main, AggroAddedRatio
  23030: [{ t: "aggroPct", v: serie(5, 5) }], // MEquip_23030_Main, AggroAddedRatio
  23039: [{ t: "soinRecu", v: serie(0.2, 0.4) }], // AbilityProperty, HealTakenRatio
  23010: [{ t: "dmgSkill", v: serie(0.18, 0.3) }, { t: "dmgUlt", v: serie(0.18, 0.3) }],
  23016: [{ t: "dmgFua", v: serie(0.3, 0.5) }],
  23033: [{ t: "energieDebut", v: serie(30, 40) }],
  23058: [{ t: "errPct", v: serie(0.1, 0.16) }],
  23060: [{ t: "defIgn", v: serie(0.32, 0.48) }],
  23063: [{ t: "avance", v: serie(0.3, 0.4) }],
};
const DONNE = new Set(["equipe", "coequipiers", "cible", "soutien", "invocateurs", "touches", "ennemis", "ennemi", "toucheHasard"]);
for (const [id, defs] of Object.entries(ETATS)) {
  const c = CONES.find((x) => String(x.idJeu) === id);
  if (!c) continue;
  c.effets = [...(PERMANENTS[id] || []), { t: "etats", id, v: serie(1, 1), donne: defs.some((d) => DONNE.has(d.sur) || d.equipe) }];
  c.approx = undefined;
}

const EFFETS_ELIMINATION = {
  20007: [{ t: "atkPct", v: [0.24, 0.3, 0.36, 0.42, 0.48], tue: true, tours: 3 }], // Flèche plongeante
  20014: [{ t: "spdPct", v: [0.1, 0.12, 0.14, 0.16, 0.18], tue: true, tours: 2 }], // Résistance
  21019: [{ t: "cr", v: [0.12, 0.15, 0.18, 0.21, 0.24], tue: true, tours: 3 }], // Sous le ciel bleu
  21020: [{ t: "cd", v: [0.24, 0.3, 0.36, 0.42, 0.48], tue: true, tours: 3 }], // Repos des génies
  21027: [{ t: "atkPct", v: [0.04, 0.05, 0.06, 0.07, 0.08], tue: true, tours: 999, max: 3 }], // Le petit-déjeuner, c'est sacré
  21033: [{ t: "soinAtk", v: [0.12, 0.15, 0.18, 0.21, 0.24], tue: true }], // Sans échappatoire
};
for (const [id, eff] of Object.entries(EFFETS_ELIMINATION)) {
  const c = CONES.find((x) => String(x.idJeu) === id);
  if (c && !(c.effets && c.effets.length)) {
    c.effets = eff;
    c.approx = "effet à l'élimination d'un ennemi (rencontres à plusieurs ennemis)";
  }
}

/* Conditions suivies en combat ou effets permanents, relus un par un (4.8) : plus d'approximation. */
for (const id of ("20002 20003 20006 20007 20009 20010 20011 20012 20013 20014 20016 20017 20018 20019 21002 21012 21013 21019 21020 21023 21024 21026 21027 "
  + "21029 21030 21033 21034 21038 21039 21043 21044 21046 21048 21056 21058 21060 21062 21066 22000 22004 22009 23009 23012 23013 23018 23027 23044 23061 23066 23067").split(" ")) {
  const c = CONES.find((x) => String(x.idJeu) === id);
  if (c) c.approx = undefined;
}

/** Voie de chaque kit simulé (pour savoir quels cônes il peut porter avec effet) : tous les kits. */
export const VOIE_KIT = {
  castorice: "Souvenir", rmc: "Souvenir", tribbie: "Harmonie", sunday: "Harmonie", ruanmei: "Harmonie",
  robin: "Harmonie", luocha: "Abondance", gallagher: "Abondance", bronya: "Harmonie",
};
for (const [kit, id] of Object.entries(ID_KIT)) if (!VOIE_KIT[kit] && KITS_AUTO[id]) VOIE_KIT[kit] = VOIE_JEU[KITS_AUTO[id].voie];

function normal(t) {
  return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function trouverCone(nom) {
  if (!nom) return null;
  const n = normal(nom);
  return CONES.find((c) => c.motif.test(n) || normal(c.nom) === n || (c.fr && normal(c.fr) === n) || (c.nomFr && normal(c.nomFr) === n)) || null;
}

/** Cône par son identifiant du jeu (« 23044 »). */
export function coneParIdJeu(idJeu) {
  if (!idJeu) return null;
  return CONES.find((c) => String(c.idJeu) === String(idJeu)) || null;
}

export function coneParId(id) {
  return CONES.find((c) => c.id === id) || null;
}

/** Valeur à la superposition s (1..5) ; si seule S1 est connue, S1. */
export function aS(v, s) {
  if (!Array.isArray(v)) return v;
  return v[Math.min(v.length, Math.max(1, s || 1)) - 1];
}

export function seulementS1(c) {
  return [...Object.values(c.stats || {}), ...(c.effets || []).map((e) => e.v).filter(Boolean)].some((v) => Array.isArray(v) && v.length === 1);
}

/*
 * Sources (vérifiées le 2026-11-29) :
 *   Abondance, Harmonie — srl.keqingmains.com/equipment/lightcones/{abundance,harmony}
 *   Souvenir — game8.co (liste des cônes du Souvenir, fiches Victory In a Blink,
 *   Geniuses' Greetings, Make Farewells More Beautiful, This Love Forever)
 */
