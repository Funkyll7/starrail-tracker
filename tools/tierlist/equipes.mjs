/**
 * equipes.mjs — les types d'équipes où chaque personnage est testé : les MÊMES pour tous, pour mesurer le personnage et non son équipe.
 * Attaquant : lui, une paire de soutiens et un soigneur du type. Aucun autre attaquant dans ces équipes : le temps mesuré est donc le sien.
 * Soutien : chaque attaquant du panel (dix façons différentes de faire des dégâts), avec un second soutien et un soigneur.
 * Survie : chaque attaquant du panel, avec une paire de soutiens.
 */
export const TYPES = {
  gratuit: { nom: "Soutiens 4★", paires: [["tingyun", "pela"], ["tingyun", "asta"], ["hanya", "tingyun"], ["asta", "pela"], ["hanya", "pela"], ["yukong", "tingyun"]], survie: ["gallagher", "lynx"] },
  classique: { nom: "Harmonie, versions 1 à 3", paires: [["sunday", "robin"], ["sunday", "tribbie"], ["ruanmei", "robin"], ["ruanmei", "tribbie"], ["sparkle", "sunday"], ["bronya", "ruanmei"]], survie: ["aventurine", "huohuo"] },
  recent: { nom: "Soutiens récents", paires: [["robinest", "astrayao"], ["robinest", "sunday"], ["robinest", "tribbie"], ["astrayao", "tribbie"], ["cerydra", "robinest"], ["cerydra", "tribbie"]], survie: ["danhengpt", "hyacine"] },
  malus: { nom: "Malus sur l'ennemi", paires: [["cipher", "jiaoqiu"], ["cipher", "silverwolf"], ["cipher", "pela"], ["jiaoqiu", "silverwolf"], ["jiaoqiu", "pela"], ["silverwolf", "pela"]], survie: ["aventurine", "gallagher"] },
  rupture: { nom: "Rupture", paires: [["fugue", "ruanmei"], ["fugue", "mcharmo"], ["fugue", "dahlia"], ["dahlia", "ruanmei"], ["dahlia", "mcharmo"], ["ruanmei", "mcharmo"]], survie: ["gallagher", "lingsha"] },
  allegresse: { nom: "Allégresse", paires: [["yaoguang", "aion"], ["yaoguang", "tribbie"], ["yaoguang", "robinest"], ["yaoguang", "sunday"], ["yaoguang", "sparkle"], ["aion", "sunday"]], survie: ["perle", "danhengpt"] },
  souvenir: { nom: "Souvenir", paires: [["rmc", "cyrene"], ["cyrene", "sunday"], ["cyrene", "tribbie"], ["rmc", "tribbie"], ["rmc", "sunday"], ["cyrene", "robinest"]], survie: ["hyacine", "luocha"] },
};
/** Dix attaquants, dix façons de faire des dégâts, tous sortis avant la 4.5 sauf Ellen (ATQ normale, 4.8). */
export const PANEL = ["sparxie", "luciole", "hysilens", "feixiao", "castorice", "acheron", "archer", "jingliu", "theherta", "seele"];
export const SECONDS = ["robinest", "tribbie", "ruanmei", "tingyun"];
export const SOINS = ["hyacine", "gallagher"];
export const PAIRES = [["robinest", "tribbie"], ["sunday", "ruanmei"], ["tingyun", "pela"]];
