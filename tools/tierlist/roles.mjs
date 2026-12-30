/** roles.mjs — qui est classé où. Un personnage n'a qu'un rôle, celui pour lequel on le joue. */
const AIDE = new Set(["Shaman", "Knight", "Priest"]); // Harmonie, Préservation, Abondance
/** Persos d'autres Voies dont le kit aide surtout les autres. */
const SOUTIENS = new Set(["pela", "jiaoqiu", "fugue", "dahlia", "silverwolf", "cipher", "robinest", "rmc", "cyrene", "yaoguang", "aion"]);
const SURVIE = new Set(["hyacine", "perle"]);
export const role = (p) => (SURVIE.has(p.id) || ["Knight", "Priest"].includes(p.voie) ? "survie" : AIDE.has(p.voie) || SOUTIENS.has(p.id) ? "soutien" : "attaquant");
