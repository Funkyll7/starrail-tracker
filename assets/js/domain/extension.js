/**
 * extension.js — où et comment ajouter l'extension Layrical, selon le navigateur.
 */
import { comparerVersions } from "../core/maj.js";

/** Dernière version de l'extension (extension/manifest.json ; npm test vérifie qu'elles concordent). */
export const VERSION_EXT = "1.3.1";

/** Fiches publiées. Opera est en examen : ajouter son lien ici suffit pour que la page Compte y envoie. */
export const MAGASINS = {
  Firefox: "https://addons.mozilla.org/firefox/addon/layrical/",
  Edge: "https://microsoftedge.microsoft.com/addons/detail/ogogghbglpnohoogbmdgfpbikgekbcgf",
};

/** Navigateur du joueur : { nom, mobile, android (Firefox y accepte l'extension, essayé avec un vrai compte le 2026-12-30), magasin (lien de la fiche, sinon null), page (adresse de sa page d'extensions) }. */
export function navigateur(ua, { marques = "", brave = false } = {}) {
  const mobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const [nom, page] = /Firefox\//.test(ua) ? ["Firefox", "about:addons"]
    : /OPR\//.test(ua) ? [/OPRGX|Opera GX/i.test(ua + marques) ? "Opera GX" : "Opera", "opera://extensions"]
    : /Edg\//.test(ua) ? ["Edge", "edge://extensions"]
    : brave ? ["Brave", "brave://extensions"]
    : ["Chrome", "chrome://extensions"];
  return { nom, page, mobile, android: /Android/.test(ua), magasin: MAGASINS[nom.replace(" GX", "")] || null };
}

/** Extension chargée à la main et dépassée : les magasins, eux, la mettent à jour seuls. */
export const extensionVieille = (version, nav) => !!version && !nav.magasin && comparerVersions(version, VERSION_EXT) < 0;
