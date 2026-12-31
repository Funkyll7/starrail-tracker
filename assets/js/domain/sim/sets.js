import { SETS_JEU } from "./equipement-jeu.js";
import { ID_KIT } from "./eidolons.js";
import { KITS_AUTO } from "./kits-auto.js";

/**
 * sets.js — catalogue des sets de reliques et de leurs effets.
 *
 * Deux sortes d'effets, et la différence compte :
 *   - `stats` : ce que le panneau du jeu AFFICHE déjà (ATQ +12 %, VIT +6 %…).
 *     Changer de set, c'est retirer ces stats du panneau et ajouter celles du
 *     nouveau set — à sous-stats égales, puisqu'on garde les mêmes pièces en tête.
 *   - `effets` : ce que le panneau ne montre PAS (bonus conditionnels, buffs
 *     d'équipe). Ils sont ajoutés par le simulateur au début du combat, que le
 *     set soit l'actuel ou une alternative.
 *
 * Hypothèse : le panneau ne contient aucun bonus conditionnel. C'est ce que
 * montre le jeu pour les sets testés ; si un jour un panneau les incluait, ces
 * bonus seraient comptés deux fois pour CE perso.
 *
 * Les noms : le jeu (et l'API) donnent des noms français ; on reconnaît les
 * sets par mots-clés FR/EN, pour que « Messager du hackerspace » et
 * « Messenger Traversing Hackerspace » tombent au même endroit.
 */

function normal(nom) {
  // HoYoLAB envoie le nom brut du jeu : « {F#Libératrice}{M#Libérateur} d'un monde nouveau ».
  return String(nom || "").replace(/\{F#([^}]*)\}\{M#[^}]*\}/g, "$1").replace(/\{M#[^}]*\}\{F#([^}]*)\}/g, "$1").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Minuscules, sans accents ni ponctuation (copie locale : évite un import circulaire avec profils.js). */
function cle(nom) {
  return String(nom || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Bonus 2 pièces, par TYPE : plusieurs sets donnent le même. */
export const TYPES_2P = {
  atk: { nom: "ATQ +12 %", stats: { atk_pct: 12 }, ex: "Mousquetaire, Prisonnier, Héros de la chanson, Vaillance…" },
  hp: { nom: "PV +12 %", stats: { hp_pct: 12 }, ex: "Disciple longévive…" },
  spd: { nom: "VIT +6 %", stats: { spd_pct: 6 }, ex: "Messager du hackerspace, Supplice du prêtre…" },
  cr: { nom: "Taux CRIT +8 %", stats: { cr: 8 }, ex: "Perdition dans l'Érudition…" },
  cd: { nom: "DGT CRIT +16 %", stats: { cd: 16 }, ex: "Capitaine des vagues…" },
  brk: { nom: "Rupture +16 %", stats: { brk: 16 }, ex: "Voleur, Horloger, Brigade de fer…" },
  dmg: { nom: "DGT de son élément +10 %", stats: { dmg: 10 }, ex: "Génie (Quantique), Chasseur (Glace)…" },
  heal: { nom: "Soins +10 %", stats: { heal: 10 }, ex: "Vagabond foulenuage" },
  def: { nom: "DÉF +15 %", stats: { def_pct: 15 }, ex: "Chevalier du palais…" },
  malus: { nom: "DGT +12 % contre un ennemi sous malus", stats: {}, effets: [{ t: "dmg", v: 0.12, si: "malus" }], ex: "Exploratrice des abîmes" },
  bouclier: { nom: "Boucliers accordés +10 %", stats: {}, effets: [{ t: "bouclierDonne", v: 0.1 }], ex: "Ermite des étoiles" },
};

/**
 * Sets de caverne (4 pièces). `deux` = type du bonus 2p ; `quatre` = ce que
 * le 4p ajoute ; `pour` = kits pour lesquels le 4p vaut la peine d'être testé.
 */
export const CAVERNES = [
  { id: "poet", nom: "Poétesse du déclin funèbre", motif: /poet|deuil|mourning/, deux: "dmg", elem: "quantum",
    quatre: { stats: { spd_pct: -8 }, effets: [{ t: "poete" }] }, pour: ["castorice", "tribbie"],
    aide: "−8 % VIT ; +32 % CRIT si VIT < 95 (+20 % sous 110)" },
  { id: "hero", nom: "Héros de la chanson triomphale", motif: /heros|chanson|triumphant/, deux: "atk",
    quatre: { effets: [{ t: "heros" }] }, pour: ["rmc", "castorice"],
    aide: "mnémosprite présent : +6 % VIT ; quand il attaque : +30 % DGT CRIT" },
  { id: "longevous", nom: "Disciple longévive", motif: /longev/, deux: "hp",
    quatre: { effets: [{ t: "crParPertePv", v: 0.08 }] }, pour: ["castorice", "tribbie"],
    aide: "+8 % CRIT par perte de PV (2 cumuls, 2 tours) — suivi en combat" },
  { id: "messenger", nom: "Messager du hackerspace", motif: /messag|hackerspace/, deux: "spd",
    quatre: { effets: [{ t: "messager" }] }, pour: ["sunday", "luocha", "ruanmei", "rmc", "tribbie", "robin", "gallagher"],
    aide: "ultime visant un allié ou l'équipe : +12 % VIT à l'équipe 1 tour (Sunday, Ruan Mei, Robin oui ; Luocha, Tribbie non)" },
  { id: "sacerdos", nom: "Supplice du prêtre", motif: /sacerdos|supplice du pr/, deux: "spd",
    quatre: { effets: [{ t: "sacerdos" }] }, pour: ["sunday"],
    aide: "compétence/ultime sur un allié : +18 % DGT CRIT ×2 à cet allié" },
  { id: "musketeer", nom: "Mousquetaire du blé sauvage", motif: /mousquet|musketeer/, deux: "atk",
    quatre: { stats: { spd_pct: 6 }, effets: [{ t: "dmgBasic", v: 0.1 }] }, pour: ["luocha", "robin", "feixiao", "himeko", "theherta", "acheron", "moze", "jiaoqiu"],
    aide: "+6 % VIT, +10 % DGT d'attaque normale" },
  { id: "passerby", nom: "Vagabond foulenuage", motif: /foulenuage|passant|passerby|nuage errant/, deux: "heal",
    quatre: { effets: [{ t: "pcDebut", v: 1 }] }, pour: ["luocha", "gallagher"], aide: "+1 point de compétence au départ" },
  { id: "valorous", nom: "Vaillance du guerrier du vent", motif: /vaillance|valorous|guerrier du vent/, deux: "atk",
    quatre: { stats: { cr: 6 }, effets: [{ t: "dmgUltApresFua", v: 0.36 }] }, pour: ["feixiao", "moze"], aide: "+6 % CRIT ; après une ATQ de suivi : DGT d'ultime +36 % 1 tour" },
  { id: "scholar", nom: "Perdition dans l'Érudition", motif: /erudit|scholar/, deux: "cr",
    quatre: { effets: [{ t: "dmgSkill", v: 0.2 }, { t: "dmgUlt", v: 0.2 }, { t: "dmgSkillApresUlt", v: 0.25 }] }, pour: ["theherta", "himeko"], aide: "DGT de compétence et d'ultime +20 % ; +25 % à la compétence qui suit l'ultime" },
  { id: "prisoner", nom: "Prisonnier enchaîné", motif: /prisonnier|prisoner/, deux: "atk",
    quatre: { effets: [{ t: "prisonnier", v: 1 }] }, pour: ["kafka", "blackswan", "hysilens", "jiaoqiu"],
    aide: "DÉF ignorée 6 % par DoT sur la cible (3 max)" },
  { id: "eagle", nom: "Aigle de la frontière du crépuscule", motif: /aigle|eagle/, deux: "dmg", elem: "wind",
    quatre: { effets: [{ t: "avanceApresUlt", v: 0.25 }] }, pour: ["kafka", "blackswan", "bronya", "robin", "sunday"],
    aide: "2p DGT de vent ; 4p action avancée de 25 % après l'ultime" },
  { id: "pioneer", nom: "Exploratrice des abîmes", motif: /exploratri|pioneer|abimes|abîmes/, deux: "malus",
    quatre: { stats: { cr: 4 }, effets: [{ t: "cd", v: 0.08, si: "deuxMalus" }, { t: "cd", v: 0.04, si: "troisMalus" }, { t: "cd", v: 0.08, si: "malusPose2" }, { t: "cd", v: 0.04, si: "malusPose3" }, { t: "cr", v: 0.04, si: "malusPose" }] }, pour: ["acheron", "blackswan", "kafka"],
    aide: "2p DGT +12 % contre un ennemi sous malus ; 4p CRIT +4 % (panneau), DGT CRIT +8 / 12 % contre au moins 2 / 3 malus, doublés 1 tour quand le porteur pose un malus" },
  { id: "recluse", nom: "Ermite des étoiles", motif: /ermite|recluse/, deux: "bouclier",
    quatre: { effets: [{ t: "bouclierDonne", v: 0.12 }, { t: "cdBouclierEquipe", v: 0.15 }] }, pour: ["danhengpt", "aventurine", "gepard"],
    aide: "boucliers +10 / +12 % ; alliés sous bouclier : DGT CRIT +15 %" },
  { id: "ironcav", nom: "Brigade de fer à l'assaut du fléau", motif: /brigade de fer|iron cavalry/, deux: "brk",
    quatre: { effets: [{ t: "cavalerie", v: 1 }] }, pour: ["luciole", "gallagher", "ruanmei"],
    aide: "Rupture ≥ 150 % : DGT de rupture ignorent 10 % DÉF ; ≥ 250 % : super-rupture 15 %" },
];

/** Sets planaires (2 pièces). */
export const PLANAIRES = [
  { id: "bone", nom: "Tranquille demeure des os", motif: /demeure|\bos\b|bone/, stats: { hp_pct: 12 },
    effets: [{ t: "cdSiPv", seuil: 5000, v: 0.28 }], aide: "PV +12 % ; PV max ≥ 5000 : +28 % DGT CRIT (porteur + mnémosprite)" },
  { id: "fleet", nom: "Flotte de l'éternel", motif: /flotte|fleet|ageless|sans.?age/, stats: { hp_pct: 12 },
    effets: [{ t: "equipeAtk", v: 0.08, spdMin: 120 }], aide: "PV +12 % ; VIT ≥ 120 : ATQ +8 % à toute l'équipe" },
  { id: "keel", nom: "Quille brisée", motif: /quille|keel/, stats: { res: 10 },
    effets: [{ t: "equipeCd", v: 0.1, resMin: 30 }], aide: "RÉS effets +10 % ; RÉS ≥ 30 % : DGT CRIT +10 % à toute l'équipe" },
  { id: "lushaka", nom: "Lushaka, les mers englouties", motif: /lushaka/, stats: { err: 5 },
    effets: [{ t: "premierAtk", v: 0.12 }], aide: "RÉG +5 % ; si le porteur n'est pas 1er : ATQ +12 % au 1er perso" },
  { id: "vonwacq", nom: "La vie sur Vonwacq", motif: /vonwacq/, stats: { err: 5 },
    effets: [{ t: "avance", v: 0.4, spdMin: 120 }], aide: "RÉG +5 % ; VIT ≥ 120 : action avancée de 40 % au départ" },
  { id: "penacony", nom: "Penacony, terre des rêves", motif: /penacony/, stats: { err: 5 },
    effets: [{ t: "memeElement", v: 0.1 }], aide: "RÉG +5 % ; +10 % DGT aux alliés du même élément" },
  { id: "salsotto", nom: "Salsotto inerte", motif: /salsotto/, stats: { cr: 8 },
    effets: [{ t: "dmgUlt", v: 0.15, crMin: 50 }, { t: "dmgFua", v: 0.15, crMin: 50 }], aide: "CRIT +8 % ; CRIT ≥ 50 % : DGT d'ultime et de suivi +15 %" },
  { id: "sealing", nom: "Station de scellement spatial", motif: /scellement|sealing/, stats: { atk_pct: 12 },
    effets: [{ t: "atkPct", v: 0.12, spdMin: 120 }], aide: "ATQ +12 % ; VIT ≥ 120 : encore +12 %" },
  { id: "glamoth", nom: "Glamoth, ligne de front du firmament", motif: /glamoth/, stats: { atk_pct: 12 },
    effets: [{ t: "dmgVit" }], aide: "ATQ +12 % ; VIT ≥ 135 : DGT +12 % (≥ 160 : +18 %)" },
  { id: "rutilant", nom: "Arène rutilante", motif: /rutilant|arene/, stats: { cr: 8 },
    effets: [{ t: "dmgBasic", v: 0.2, crMin: 70 }, { t: "dmgSkill", v: 0.2, crMin: 70 }], aide: "CRIT +8 % ; CRIT ≥ 70 % : DGT d'attaque normale et de compétence +20 %" },
  { id: "kalpagni", nom: "Forge de la lanterne Kalpagni", motif: /kalpagni/, stats: { spd_pct: 6 },
    effets: [{ t: "brkFeu", v: 0.4 }], aide: "VIT +6 % ; toucher une cible faible au feu : effet de Rupture +40 % 1 tour" },
  { id: "revelry", nom: "Rives enivrantes", motif: /rives enivrantes|revelry/, stats: { atk_pct: 12 },
    effets: [{ t: "revelry" }], aide: "ATQ +12 % ; DoT +12 % (ATQ ≥ 2400) ou +24 % (≥ 3600)" },
  { id: "izumo", nom: "Vie présente d'Izumo et royaume divin de Takama", motif: /izumo/, stats: { atk_pct: 12 },
    effets: [{ t: "crMemeVoie", v: 0.12 }], aide: "ATQ +12 % ; un autre allié de la même voie : CRIT +12 %" },
  { id: "pancosmic", nom: "Entreprise commerciale intersidérale", motif: /entreprise commerciale|pan.?cosmic/, stats: { ehr: 10 },
    effets: [{ t: "pancosmic" }], aide: "Chances d'app. +10 % ; ATQ +25 % des chances d'app. (max 25 %)" },
  { id: "arbre", nom: "Arbre géant des réflexions profondes", motif: /arbre|giant tree/, stats: { spd_pct: 6 },
    effets: [{ t: "heal", v: 0.12, spdMin: 135 }, { t: "heal", v: 0.08, spdMin: 180 }], aide: "VIT +6 % ; VIT ≥ 135 / 180 : soins +12 % / +20 %" },
];

/*
 * Tous les autres sets du jeu (64 en 4.7), générés depuis ses données (equipement-jeu.js) :
 * bonus 2p / 4p du panneau exacts, effets lus dans le texte, conditions suivies en combat (battle.js, appliquerEffets).
 * Les sets vérifiés ci-dessus gardent la priorité.
 */
const ELEM_SET = { physical: "phys", fire: "fire", ice: "ice", lightning: "lightning", wind: "wind", quantum: "quantum", imaginary: "imag" };
const echapper = (t) => normal(t).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function typeDeux(id, st, effets) {
  const k = Object.keys(st);
  if (!effets.length && k.length === 1) {
    const [c] = k;
    const v = st[c];
    const m = { atk_pct: ["atk", 12], hp_pct: ["hp", 12], spd_pct: ["spd", 6], cr: ["cr", 8], cd: ["cd", 16], brk: ["brk", 16], heal: ["heal", 10], def_pct: ["def", 15] }[c];
    if (m && m[1] === v) return { type: m[0] };
    if (/^dmg_/.test(c) && v === 10) return { type: "dmg", elem: ELEM_SET[c.slice(4)] };
  }
  const t = `s${id}`;
  const dmgElem = k.find((c) => /^dmg_/.test(c));
  const stats = { ...st };
  if (dmgElem) { stats.dmg = stats[dmgElem]; delete stats[dmgElem]; }
  TYPES_2P[t] = { nom: SETS_JEU[id].nom, stats, effets, elem: dmgElem ? ELEM_SET[dmgElem.slice(4)] : null, auto: true };
  return { type: t, elem: dmgElem ? ELEM_SET[dmgElem.slice(4)] : null };
}
/*
 * Panoplies de l'Allégresse dont le bonus ne vaut pas dès le départ (Equip40 / Equip46, relues le 2026-12-27 et vérifiées au point près sur la vidéo du même jour) :
 * 129 : DÉF ignorée +1 % par tranche de 5 Panaches gagnés, 10 fois au plus. 130 : Allégresse de tous à la première comicompétence du porteur.
 * 133 : Allégresse de l'allié visé (3 tours), DGT CRIT de tous (3 tours) si le porteur a au moins 10 points de Banger absolu.
 */
const RELUS_ALLEGRESSE = {
  129: (e) => (e.t === "defIgnElation" ? [e, { ...e, t: "magical", v: 0.01 }] : [e]),
  130: (e) => (e.t === "elation" ? [{ t: "oracleComi", v: e.v, piece: e.piece, relu: true }] : [e]),
  133: (e) => (e.t === "elation" ? [{ t: "actriceEla", v: e.v, piece: e.piece, relu: true }] : e.t === "cd" ? [{ t: "actriceCd", v: e.v, piece: e.piece, relu: true }] : [e]),
};
/* Effets absents de l'extraction, relus dans RelicAbility.json / Equip41.json (Ability51031, 53131, 53261). */
const RELUS_MANQUANTS = {
  103: [{ t: "bouclierDonne", v: 0.2, piece: 4, relu: true }],
  106: [{ t: "dgtSubis", v: 0.08, piece: 2, relu: true }], // MRelic_106_Main2, AllDamageReduce
  313: [{ t: "cdParMort", v: 0.04, piece: 2, relu: true }],
  326: [{ t: "cdEquipeMort", v: 0.12, piece: 2, relu: true }],
};
for (const [id, brut] of Object.entries(SETS_JEU)) {
  const j = { ...brut, effets: [...(RELUS_ALLEGRESSE[id] ? brut.effets.flatMap(RELUS_ALLEGRESSE[id]) : brut.effets), ...(RELUS_MANQUANTS[id] || [])] };
  const n1 = normal(j.nom), n2 = normal(j.nomEn);
  const liste = j.planaire ? PLANAIRES : CAVERNES;
  const deja = liste.find((x) => x.motif.test(n1) || x.motif.test(n2));
  if (deja) { deja.idJeu = id; continue; }
  const motif = new RegExp(`^(${echapper(j.nom.replace(/\{F#([^}]*)\}\{M#([^}]*)\}/, "$1"))}|${echapper(j.nom.replace(/\{F#([^}]*)\}\{M#([^}]*)\}/, "$2"))}|${echapper(j.nomEn)})$`);
  const nom = j.nom.replace(/\{F#([^}]*)\}\{M#([^}]*)\}/, "$1");
  const aide = `${j.textes.join(" — ")} (effets du jeu, conditions suivies en combat)`;
  if (j.planaire) {
    PLANAIRES.push({ id: `j${id}`, idJeu: id, nom, motif, stats: j.deux, effets: j.effets, aide, auto: true });
  } else {
    const d = typeDeux(id, j.deux, j.effets.filter((e) => e.piece === 2));
    CAVERNES.push({ id: `j${id}`, idJeu: id, nom, motif, deux: d.type, elem: d.elem, quatre: { stats: j.quatre, effets: j.effets.filter((e) => e.piece === 4) }, pour: [], texte: j.textes.join(" "), aide, auto: true });
  }
}

/** Persos dont le kit est surtout soin / soutien : le type « Soins » leur est proposé. */
const SOIGNEURS = ["luocha", "gallagher"];
/** Persos dont les DGT comptent vraiment : le type « DGT de l'élément » leur est proposé. */
const ATTAQUANTS = ["castorice", "tribbie", "feixiao", "acheron", "theherta", "himeko", "moze", "blackswan", "jiaoqiu"];

/** Sous-stats utiles d'un kit → types de bonus 2p à essayer. */
const TYPES_PAR_KIT = {
  castorice: ["hp", "cr", "cd", "dmg"],
  tribbie: ["hp", "cr", "cd", "dmg", "spd"],
  rmc: ["cd", "spd", "atk"],
  luocha: ["atk", "spd", "heal"],
  sunday: ["cd", "spd"],
  ruanmei: ["spd", "brk"],
  robin: ["atk", "spd"],
  gallagher: ["spd", "brk", "heal"],
  aventurine: ["def", "spd"],
};

export function typesPour(kit) {
  if (TYPES_PAR_KIT[kit]) return TYPES_PAR_KIT[kit];
  const t = ["atk", "cr", "cd", "spd"];
  if (ATTAQUANTS.includes(kit)) t.push("dmg");
  if (SOIGNEURS.includes(kit)) t.push("heal");
  return t;
}

/* --------------------------- reconnaissance --------------------------- */

const GENERIQUE = /^(set\s*)?2p\s+(.*)$/i;

function typeGenerique(nom) {
  const m = String(nom).match(GENERIQUE);
  if (!m) return null;
  const k = cle(m[2]);
  if (/^(atq|atk)/.test(k)) return "atk";
  if (/^(pv|hp)/.test(k)) return "hp";
  if (/^(vit|spd)/.test(k)) return "spd";
  if (/^(dgtcrit|cd)/.test(k)) return "cd";
  if (/^(tauxcrit|crit|cr)/.test(k)) return "cr";
  if (/^(rupture|brk)/.test(k)) return "brk";
  if (/^(dgt|dmg)/.test(k)) return "dmg";
  if (/^(soin|heal)/.test(k)) return "heal";
  if (/^(def)/.test(k)) return "def";
  return null;
}


export function trouverCaverne(nom) {
  const n = normal(nom);
  return CAVERNES.find((c) => c.motif.test(n)) || null;
}

export function trouverPlanaire(nom) {
  const n = normal(nom);
  return PLANAIRES.find((p) => p.motif.test(n)) || null;
}

/**
 * Lit les sets d'un perso → configuration :
 *   { caverne: { quatre: id } | { deux: [type, type] } | null, planaire: id | null, inconnus: [noms] }
 * Un set 2p de caverne non catalogué compte par son TYPE s'il est générique
 * (« 2p ATQ +12 % »), sinon il est signalé comme inconnu.
 */
export function lireConfig(sets) {
  const cfg = { caverne: null, planaire: null, inconnus: [] };
  const deux = [];
  for (const s of sets || []) {
    if (s.n !== undefined && s.n < 2) continue; // une seule pièce : aucun effet
    const gen = typeGenerique(s.nom);
    if (gen) {
      for (let i = 0; i < Math.max(1, Math.floor((s.n || 2) / 2)); i++) deux.push(gen);
      continue;
    }
    const p = trouverPlanaire(s.nom);
    if (p) {
      cfg.planaire = p.id;
      continue;
    }
    const c = trouverCaverne(s.nom);
    if (c) {
      if ((s.n || 0) >= 4) cfg.caverne = { quatre: c.id };
      else deux.push(c.deux);
      continue;
    }
    cfg.inconnus.push(s.nom);
  }
  if (!cfg.caverne && deux.length) cfg.caverne = { deux: deux.slice(0, 2) };
  return cfg;
}

/** Configuration → `sets` du compte (noms lisibles, relus par lireConfig). */
export function configVersSets(cfg) {
  const out = [];
  if (cfg.caverne && cfg.caverne.quatre) {
    out.push({ nom: CAVERNES.find((c) => c.id === cfg.caverne.quatre).nom, n: 4 });
  } else if (cfg.caverne && cfg.caverne.deux) {
    for (const t of cfg.caverne.deux) out.push({ nom: `2p ${TYPES_2P[t].nom}`, n: 2 });
  }
  if (cfg.planaire) out.push({ nom: PLANAIRES.find((p) => p.id === cfg.planaire).nom, n: 2 });
  return out;
}

export function libelleConfig(cfg) {
  const morceaux = [];
  if (cfg.caverne && cfg.caverne.quatre) morceaux.push(`4p ${CAVERNES.find((c) => c.id === cfg.caverne.quatre).nom}`);
  else if (cfg.caverne && cfg.caverne.deux) morceaux.push(cfg.caverne.deux.map((t) => `2p ${TYPES_2P[t].nom}`).join(" + "));
  else morceaux.push("caverne ?");
  morceaux.push(cfg.planaire ? PLANAIRES.find((p) => p.id === cfg.planaire).nom : "planaire ?");
  return morceaux.join(" · ");
}

/* ------------------------------- effets ------------------------------- */

/** Stats « panneau » d'une configuration (unités du compte, % non convertis). */
export function statsConfig(cfg, element) {
  const s = {};
  const ajouter = (o) => {
    for (const [k, v] of Object.entries(o || {})) s[k] = (s[k] || 0) + v;
  };
  const deuxDe = (type, elemSet) => {
    const t = TYPES_2P[type];
    if (!t) return;
    const el = elemSet || t.elem;
    if (t.stats.dmg && el && element && el !== element) {
      // DGT d'un élément : seulement si c'est celui du perso.
      const { dmg, ...reste } = t.stats;
      ajouter(reste);
      return;
    }
    ajouter(t.stats);
  };
  if (cfg.caverne && cfg.caverne.quatre) {
    const c = CAVERNES.find((x) => x.id === cfg.caverne.quatre);
    deuxDe(c.deux, c.elem);
    ajouter(c.quatre.stats);
  } else if (cfg.caverne && cfg.caverne.deux) {
    for (const t of cfg.caverne.deux) deuxDe(t);
  }
  if (cfg.planaire) ajouter(PLANAIRES.find((p) => p.id === cfg.planaire).stats);
  return s;
}

/** Effets non affichés d'une configuration (bruts, conditions non évaluées). */
export function effetsConfig(cfg) {
  const e = [];
  const deux = cfg.caverne ? (cfg.caverne.quatre ? [CAVERNES.find((x) => x.id === cfg.caverne.quatre).deux] : cfg.caverne.deux || []) : [];
  for (const t of deux) if (TYPES_2P[t] && TYPES_2P[t].effets) e.push(...TYPES_2P[t].effets);
  if (cfg.caverne && cfg.caverne.quatre) e.push(...(CAVERNES.find((x) => x.id === cfg.caverne.quatre).quatre.effets || []));
  if (cfg.planaire) e.push(...(PLANAIRES.find((p) => p.id === cfg.planaire).effets || []));
  return e;
}

/** VIT de base des persos (niveau 80, sans cône) : sert à convertir les % de VIT. */
export const VIT_BASE = {
  castorice: 95, rmc: 103, tribbie: 96, luocha: 101, sunday: 96, ruanmei: 104, gallagher: 98,
  aventurine: 106, robin: 102, feixiao: 112, moze: 111, acheron: 101, jiaoqiu: 98, pela: 105,
  blackswan: 102, theherta: 99, himeko: 96, bronya: 99, luciole: 104, kafka: 100, seele: 115, clara: 90,
  archer: 105, hysilens: 102, danhengpt: 97, phainon: 94, fuxuan: 100, hanya: 110,
  bailu: 98, gepard: 92, luka: 103, rin: 102, gilgamesh: 97, ellen: 96, astrayao: 99, himekonova: 98, robinest: 95, march7p: 101, mcdestru: 100, mcpreserv: 95, mcharmo: 105, bladem: 107, cipher: 106, hyacine: 110, cerydra: 99, nocterna: 99, cyrene: 101, ashveil: 106, silverwolf: 107, boothill: 107, rappa: 96, dahlia: 96, mydei: 95, anaxa: 97, fugue: 102, argenti: 103, ratio: 103, sparkle: 101, micha: 96, jade: 103, blade: 97, yukong: 107, jingliu: 96, huohuo: 98, yunli: 94, lingsha: 98, herta: 100, saber: 101, topaz: 110, jingyuan: 99, hook: 94, natasha: 98,
  guinaifen: 106, sampo: 102, serval: 104, asta: 106, tingyun: 112, lynx: 100,
  aglaea: 102, dhil: 102, yanqing: 109, welt: 102, march: 102, qingque: 98, sushang: 107, arlan: 102, danheng: 110, xueyi: 103,
  sparxie: 107, yaoguang: 101, perle: 99, evanescia: 104, sw999: 110, aion: 94, avw: 107, mcelation: 106,
};

/** Configurations candidates pour un perso (4p pertinents + toutes les paires 2+2). */
/** Le texte d'un set généré concerne-t-il ce kit ? (élément, voie, mécanique) */
function concerne(c, kit) {
  const a = KITS_AUTO[ID_KIT[kit]];
  if (!a || !c.texte || !c.quatre.effets.length) return false;
  const t = c.texte;
  const EL = { phys: "physiques", fire: "de feu", ice: "de glace", light: "de foudre", wind: "de vent", quantum: "quantiques", imag: "imaginaires" };
  if (/DGT (physiques|de feu|de glace|de foudre|de vent|quantiques|imaginaires)/.test(t)) return t.includes(`DGT ${EL[a.elem]}`);
  if (/comidégâts|Allégresse|Panache|Banger/.test(t)) return a.voie === "Elation";
  if (/mnémesprit/.test(t)) return a.voie === "Memory";
  if (/sur la durée/.test(t)) return DOT.includes(kit);
  if (/ATQ de suivi/.test(t)) return FUA.includes(kit);
  if (/Rupture/.test(t)) return RUPTURE.includes(kit);
  if (/bouclier/.test(t)) return a.voie === "Knight";
  if (/soign|soins/.test(t)) return a.voie === "Priest";
  if (/sur une cible alliée|sur un allié|cible d'une capacité/.test(t)) return ["Shaman", "Priest", "Knight"].includes(a.voie);
  return ATTAQUANTS.includes(kit) || ["Warrior", "Rogue", "Mage", "Warlock", "Elation", "Memory"].includes(a.voie);
}
const DOT = ["kafka", "blackswan", "hysilens", "sampo", "guinaifen", "luka", "jiaoqiu", "serval"];
const FUA = ["feixiao", "moze", "topaz", "jingyuan", "herta", "theherta", "clara", "yunli", "blade", "ratio", "himeko", "march7p", "cipher", "aventurine", "lingsha", "robin"];
const RUPTURE = ["luciole", "boothill", "rappa", "dahlia", "mcharmo", "fugue", "ruanmei", "gallagher", "lingsha", "himeko", "xueyi"];

export function candidatsCaverne(kit) {
  const out = [];
  for (const c of CAVERNES) if (c.pour.includes(kit) || (c.auto && concerne(c, kit))) out.push({ quatre: c.id });
  const types = typesPour(kit);
  for (let i = 0; i < types.length; i++) for (let j = i; j < types.length; j++) out.push({ deux: [types[i], types[j]] });
  return out;
}

export function memeCaverne(a, b) {
  if (!a || !b) return !a && !b;
  if (a.quatre || b.quatre) return a.quatre === b.quatre;
  return [...a.deux].sort().join() === [...b.deux].sort().join();
}
