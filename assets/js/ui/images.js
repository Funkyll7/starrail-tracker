/**
 * images.js — portraits, cônes, sets de reliques, éléments et voies.
 *
 * Les images viennent du dépôt public Mar-7th/StarRailRes (celles qu'utilise l'API Mihomo) ;
 * data/images.json (tools/extraire_images.py) relie les noms du site aux identifiants du jeu.
 * Si une image manque ou ne charge pas, elle disparaît sans casser la mise en page.
 */

import { h } from "../core/dom.js";
import { CAVERNES, PLANAIRES } from "../domain/sim/sets.js";

let T = null; // table chargée par chargerImages()

export async function chargerImages() {
  try {
    const r = await fetch("data/images.json");
    if (r.ok) T = await r.json();
  } catch {
    T = null;
  }
}

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\{[^}]*\}/g, "").replace(/[^a-z0-9]+/g, "");

/** Voie du site (français) → clé du jeu. */
const VOIE_JEU = { destruction: "Warrior", chasse: "Rogue", erudition: "Mage", harmonie: "Shaman", nihilite: "Warlock", preservation: "Knight", abondance: "Priest", souvenir: "Memory", memoire: "Memory", allegresse: "Elation" };
/** Élément du site → nom de l'icône du jeu. */
const ELEM_JEU = { quantum: "quantum", imag: "imaginary", ice: "ice", wind: "wind", fire: "fire", phys: "physical", lightning: "thunder", light: "thunder" };
/** Noms du site qui ne suivent pas ceux du jeu. */
const ALIAS = { danhengpt: "danhengpermansorterrae", dhil: "danhengimbibitorlunae", silverwolflv999: "silverwolflv999", march7thimaginaire: "1224", aha: "1511" };

/** Identifiant du jeu d'un perso du compte (ou d'un nom). */
export function idPerso(p) {
  if (!T) return null;
  if (!p) return null;
  if (typeof p === "string") return T.persos[norm(p)] || (/^\d{4}$/.test(ALIAS[norm(p)] || "") ? ALIAS[norm(p)] : T.persos[ALIAS[norm(p)]]) || null;
  if (/^\d{4}$/.test(String(p.idJeu || ""))) return String(p.idJeu);
  if (/pionnier/i.test(p.nom || "")) return T.pionnier[VOIE_JEU[norm(p.voie)]] || null;
  for (const k of [ALIAS[norm(p.id)], ALIAS[norm(p.nom)], p.nom, p.id]) {
    if (/^\d{4}$/.test(k || "")) return k;
    const v = T.persos[norm(k)];
    if (v) return v;
  }
  return null;
}

const url = (chemin) => (T && chemin ? T.base + chemin : null);
/** URL d'une image StarRailRes à partir de son chemin (icon/skill/…, image/…). */
export const urlJeu = url;
/** URL de l'icône de voie (clé du jeu « Warlock » ou nom du site). */
export const urlVoie = (voie) => (T ? url(T.voies[VOIE_JEU[norm(voie)] || voie] || T.voies[norm(voie)]) : null);

/** <img> qui s'efface si l'image ne charge pas. */
function img(src, cls, alt = "") {
  if (!src) return null;
  return h("img", { class: cls, src, alt, loading: "lazy", decoding: "async", referrerpolicy: "no-referrer", onerror: (e) => e.currentTarget.remove() });
}

export const urlPerso = (p, type = "icon") => {
  const id = idPerso(p);
  if (!id) return null;
  return url({ icon: `icon/character/${id}.png`, avatar: `icon/avatar/${id}.png`, preview: `image/character_preview/${id}.png`, portrait: `image/character_portrait/${id}.png` }[type]);
};
export const imgPerso = (p, type = "icon", cls = "img-perso") => img(urlPerso(p, type), cls);

export function idCone(nomOuId) {
  if (!T || !nomOuId) return null;
  if (/^\d{5}$/.test(String(nomOuId))) return String(nomOuId);
  return T.cones[norm(nomOuId)] || null;
}
export const imgCone = (nomOuId, type = "preview", cls = "img-cone") => {
  const id = idCone(nomOuId);
  return id ? img(url(type === "icon" ? `icon/light_cone/${id}.png` : `image/light_cone_preview/${id}.png`), cls) : null;
};

export function idSet(nomOuId) {
  if (!T || !nomOuId) return null;
  if (/^\d{3}$/.test(String(nomOuId))) return String(nomOuId);
  if (T.sets[norm(nomOuId)]) return T.sets[norm(nomOuId)];
  const n = norm(nomOuId);
  const cat = [...CAVERNES, ...PLANAIRES].find((x) => norm(x.nom) === n || (x.motif && x.motif.test && x.motif.test(String(nomOuId).toLowerCase())));
  return cat && cat.idJeu ? String(cat.idJeu) : null;
}
export const imgSet = (nomOuId, cls = "img-set") => {
  const id = idSet(nomOuId);
  return id ? img(url(`icon/relic/${id}.png`), cls) : null;
};

/** Portrait d'ennemi (style « fiche d'ennemi » du jeu) ; null si aucune source configurée. */
export const urlMonstre = (icone) => (T && T.monstres && icone ? T.monstres.modele.replace("{icone}", icone) : null);
export const imgElement = (el, cls = "img-icone") => (T ? img(url(T.elements[ELEM_JEU[el] || norm(el)]), cls) : null);
export const imgVoie = (voie, cls = "img-icone") => (T ? img(url(T.voies[VOIE_JEU[norm(voie)] || voie] || T.voies[norm(voie)]), cls) : null);

/** Classe de rareté (fond des cartes, comme l'inventaire du jeu). */
export const rarete = (n) => `r${Number(n) === 4 ? 4 : Number(n) === 3 ? 3 : 5}`;
