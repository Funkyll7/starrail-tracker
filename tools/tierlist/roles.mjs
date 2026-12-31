/** roles.mjs — qui est classé où. Un personnage n'a qu'un rôle, celui pour lequel on le joue. */
const AIDE = new Set(["Shaman", "Knight", "Priest"]); // Harmonie, Préservation, Abondance
/** Persos d'autres Voies dont le kit aide surtout les autres. Contrôlé sur le « Guide stratégique » officiel de HoYoLAB (champ avatar_number_type, 31/12/2026) : les rôles de tous les persos concordent. */
const SOUTIENS = new Set(["pela", "jiaoqiu", "fugue", "dahlia", "silverwolf", "cipher", "robinest", "rmc", "cyrene", "yaoguang", "aion", "march", "mcelation"]);
const SURVIE = new Set(["hyacine", "perle"]);
export const role = (p) => (SURVIE.has(p.id) || ["Knight", "Priest"].includes(p.voie) ? "survie" : AIDE.has(p.voie) || SOUTIENS.has(p.id) ? "soutien" : "attaquant");
