/**
 * beta.js — contenu de la bêta 5.0, prêté à tous les comptes pour l'essayer.
 *
 * Tout tient dans beta.js, beta-donnees.js, sim/kits-beta.js, data/beta/ et tools/beta/ ; le reste du site l'appelle par des lignes marquées « beta ».
 * Les fiches ne sont jamais écrites dans le compte : on les trouve par leur identifiant, mais aucune liste, sauvegarde, synchronisation
 * ni recherche automatique ne les voit (propriétés non énumérables du prototype de `compte.personnages`).
 */
import { FICHES, CROISSANCE, NOEUDS } from "./beta-donnees.js";
import { CROISSANCE_PERSOS } from "./sim/croissance-jeu.js";
import { TRACES_JEU } from "./sim/traces-jeu.js";
import { EN, ajouterPhrases } from "../core/langue.js";

for (const [id, c] of Object.entries(CROISSANCE)) { CROISSANCE_PERSOS[id] = c; TRACES_JEU[id] = NOEUDS[id]; }

const prete = {};
/** Garde une fiche d'essai modifiée, le temps de la visite. */
export const poserBeta = (p) => Object.defineProperty(prete, p.id, { value: p, enumerable: false, configurable: true });
for (const p of Object.values(FICHES)) poserBeta(p);
/** Personnages du compte, plus ceux de la bêta trouvables par leur identifiant seulement. */
export const avecPretes = () => Object.create(prete);
export const persosBeta = () => Object.keys(FICHES).map((id) => prete[id]);
export const estBeta = (id) => id in FICHES;

const CHEMINS = new Set(["data/reference/persos.json", "data/reference/cones.json", "data/reference/sets.json", "data/reference/arbres.json", "data/reference/arbres-forme.json", "data/eidolons-img.json", "data/images.json",
  "data/modes/ennemis.json", "data/modes/capacites.json", "data/modes/ombre.json", "data/modes/chaos.json", "data/reference/revue/index.json"]);
const lire = (f) => fetch(`data/beta/${f}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
let donnees = null;
export const donneesBeta = () => (donnees ||= Promise.all([lire("donnees"), EN ? lire("en").then(ajouterPhrases) : null]).then(([d]) => d));
function fusion(d, plus) {
  if (Array.isArray(d)) return d.push(...plus.filter((x) => { const i = d.findIndex((y) => y.id !== undefined && y.id === x.id); if (i >= 0) d[i] = x; return i < 0; })), d;
  for (const [k, v] of Object.entries(plus)) d[k] = v && typeof v === "object" && d[k] && typeof d[k] === "object" ? fusion(d[k], v) : v;
  return d;
}
/** À poser après la lecture d'un fichier du site : y ajoute ce que la bêta apporte. */
export const avecBeta = (chemin) => async (d) => { const plus = (CHEMINS.has(chemin) || /revue\/ennemis\//.test(chemin)) && (await donneesBeta())[chemin]; return plus ? (d ? fusion(d, plus) : plus) : d; };

/** Infos du jeu : la bêta passe en tête de son groupe de rareté ; le reste garde son ordre. */
export const betaEnTete = (l) => l.sort((a, b) => (b.r || 0) - (a.r || 0) || !!b.jeu.beta - !!a.jeu.beta);
