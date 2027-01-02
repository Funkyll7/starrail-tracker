/**
 * images.js — portraits, cônes, sets de reliques, éléments et voies.
 *
 * Les images viennent du dépôt public Mar-7th/StarRailRes (celles qu'utilise l'API Mihomo) ;
 * data/images.json (tools/extraire_images.py) relie les noms du site aux identifiants du jeu.
 * Si une image manque ou ne charge pas, elle disparaît sans casser la mise en page.
 */

import { h } from "../core/dom.js";
import { progression } from "../domain/sim/profils.js";
import { CAVERNES, PLANAIRES } from "../domain/sim/sets.js";
import { avecBeta } from "../domain/beta.js";

let T = null; // table chargée par chargerImages()

export async function chargerImages() {
  try {
    const r = await fetch("data/images.json");
    if (r.ok) T = await avecBeta("data/images.json")(await r.json());
  } catch {
    T = null;
  }
}

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\{[^}]*\}/g, "").replace(/[^a-z0-9]+/g, "");

/** Voie du site (français) → clé du jeu. */
const VOIE_JEU = { destruction: "Warrior", chasse: "Rogue", erudition: "Mage", harmonie: "Shaman", nihilite: "Warlock", preservation: "Knight", abondance: "Priest", souvenir: "Memory", memoire: "Memory", allegresse: "Elation", finalite: "Finality" };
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
  if (/pionnier/i.test(p.nom || "")) { const v = T.pionnier[VOIE_JEU[norm(p.voie)]]; if (v) return v; }
  // Identifiant du jeu (persos ajoutés à la main, imports) : image exacte, Pionnier compris.
  if (/^\d{4}$/.test(String(p.gameId || ""))) return String(p.gameId);
  for (const k of [ALIAS[norm(p.id)], ALIAS[norm(p.nom)], p.nom, p.id]) {
    if (/^\d{4}$/.test(k || "")) return k;
    const v = T.persos[norm(k)];
    if (v) return v;
  }
  return null;
}

/**
 * Versions réduites : largeur ÷ hauteur de l'image, puis largeurs disponibles dans assets/img/petites/<largeur>/ (tools/images_petites.py lit ce tableau et les crée).
 * Le navigateur réduit mal une image plus de deux fois trop grande (contours en escalier) : on lui donne celle qui est juste au-dessus de la taille affichée.
 */
export const PETITES = {
  "ennemis": [1, 48, 80, 136, 240],
  "icones": [1, 32, 64],
  "jeu/icon/character": [1, 32, 56, 104, 168],
  "jeu/icon/element": [1, 24, 48, 80],
  "jeu/icon/path": [1, 40, 64],
  "jeu/icon/property": [1, 32, 64],
  "jeu/icon/relic": [1, 48, 80, 136],
  "jeu/icon/skill": [1, 48],
  "jeu/image/character_portrait_hd": [1, 720, 1080],
  "jeu/image/character_preview": [0.73, 136, 240],
  "jeu/image/light_cone_portrait": [0.72, 256],
  "jeu/image/light_cone_preview": [0.85, 64, 136, 240]
};
/** La version la plus petite qui couvre `large` pixels d'écran, sinon l'image entière. */
export function petite(src, large, haut = 0) {
  const m = /^assets\/img\/(.+)\/([^/]+\.webp)$/.exec(src || ""), l = m && PETITES[m[1]];
  if (!l || !large) return src;
  const marge = m[1].endsWith("_hd") ? 1.25 : 1; // grandes illustrations : floues si le fichier fait à peine la taille affichée
  const w = l.slice(1).find((x) => x >= Math.max(large, haut * l[0]) * marge);
  return w ? `assets/img/petites/${w}/${m[1]}/${m[2]}` : src;
}
/** Choisit la taille des images posées par img() (`data-a`), dès leur arrivée dans la page et avant leur chargement. Une image agrandie ensuite reprend une version plus grande, jamais l'inverse. */
function ajuster(images) {
  const l = images.map((x) => [x, x.offsetWidth, x.offsetHeight, (x.currentCSSZoom || 1) * devicePixelRatio]);
  for (const [x, w, h, z] of l) {
    const g = x.dataset.g || x.getAttribute("src"), s = petite(g, w * z, h * z);
    if (s !== x.getAttribute("src") && !(x.dataset.g && w * z <= (+x.dataset.w || 0))) {
      x.dataset.g = g;
      x.dataset.w = s === g ? 1e9 : w * z;
      x.src = s;
    }
    if (x.dataset.a !== "t") x.loading = "eager"; // après le choix : sinon l'image entière part aussi
  }
}
if (typeof MutationObserver !== "undefined") {
  new MutationObserver((l) => {
    const n = l.flatMap((m) => [...m.addedNodes]).filter((x) => x.nodeType === 1 && x.isConnected);
    const i = [...new Set(n.flatMap((x) => (x.matches("img[data-a]") ? [x] : [...x.querySelectorAll("img[data-a]")])))].filter((x) => !x.dataset.g);
    if (i.length) ajuster(i);
  }).observe(document.documentElement, { childList: true, subtree: true });
  let attente = 0;
  addEventListener("resize", () => { clearTimeout(attente); attente = setTimeout(() => ajuster([...document.querySelectorAll("img[data-g]")]), 200); });
}

/** Dossiers copiés en local (tools/images_locales.py : WebP réduits à la taille d'affichage). */
const LOCAL = /^(icon\/(character|avatar|light_cone|relic|element|path|skill|property)\/|image\/(character_preview|light_cone_preview|light_cone_portrait|character_portrait(_hd)?)\/)/;
const BASE_LOCALE = "assets/img/jeu/";
/** URL d'une image : la copie locale WebP si elle existe, sinon StarRailRes (repli au chargement, voir img()). */
const url = (chemin) => (T && chemin ? (LOCAL.test(chemin) ? BASE_LOCALE + chemin.replace(/\.png$/, ".webp") : T.base + chemin) : null);
const distante = (x) => { const s = x.getAttribute("src"), g = x.dataset.g; return g && g !== s ? g : copieDistante(s); };
const copieDistante = (src) => (T && src && src.startsWith(BASE_LOCALE) ? T.base + src.slice(BASE_LOCALE.length).replace("_hd/", "/").replace(/\.webp$/, ".png") : null);
/** URL d'une image StarRailRes à partir de son chemin (icon/skill/…, image/…). */
export const urlJeu = url;
/** URL de l'icône de voie (clé du jeu « Warlock » ou nom du site). */
export const urlVoie = (voie) => (T ? url(T.voies[VOIE_JEU[norm(voie)] || voie] || T.voies[norm(voie)]) : null);

/**
 * <img> : copie locale chargée tout de suite, à la bonne taille (`loading="lazy"` ne sert qu'à laisser à ajuster() le temps de
 * la choisir : gardé, il faisait apparaître les images en retard pendant le défilement) ; si elle manque, l'image de StarRailRes ; sinon l'image s'efface.
 */
function img(src, cls, alt = "") {
  if (!src) return null;
  return h("img", { class: cls, loading: "lazy", "data-a": "", src, alt, decoding: "async", referrerpolicy: "no-referrer", onerror: (e) => {
    const el = e.currentTarget;
    const d = distante(el);
    if (d) el.src = d; else el.remove();
  } });
}

/**
 * Images à prendre d'avance, les plus utiles d'abord : icônes puis vignettes des persos du compte, leurs cônes, et les fonds des modes.
 * Rien si le joueur économise ses données ou si le réseau est lent.
 */
export async function imagesDAvance(compte) {
  const cx = navigator.connection;
  if (!T || (cx && (cx.saveData || /(^|-)2g|3g/.test(cx.effectiveType || "")))) return [];
  const l = Object.values((compte && compte.personnages) || {});
  const decors = await fetch("data/decors.json").then((r) => r.text()).then((x) => [...x.matchAll(/"([^"]+\.webp)"/g)].map((m) => (m[1].startsWith("assets/") ? m[1] : `assets/img/decors/${m[1]}`)), () => []);
  return [...l.map((p) => petite(urlPerso(p, "icon"), 50 * devicePixelRatio)), ...l.map((p) => petite(urlPerso(p, "preview"), 130 * devicePixelRatio)), ...l.map((p) => p.cone && petite(urlCone(p.cone.idJeu || p.cone.nom), 110 * devicePixelRatio)), ...decors].filter(Boolean);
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

/** Portrait d'un ennemi : copie locale (assets/img/ennemis), du jeu ou fournie par le joueur ; null si aucune source configurée. */
export const urlMonstre = (icone) => (T && T.monstres && icone ? T.monstres.modele.replace("{icone}", icone) : null);
/** Rang des éléments dans le jeu (ExcelOutput/DamageType.json). */
const RANG_ELEM = ["physical", "fire", "ice", "thunder", "wind", "quantum", "imaginary"];
const rangElem = (p) => { const i = RANG_ELEM.indexOf(ELEM_JEU[p.element]); return i < 0 ? 9 : i; };
/**
 * Ordre de la liste de personnages du jeu, tri par défaut « Niveau » (scripts du jeu, AvatarUtils._default_compare) :
 * niveau, élévation, rareté, élément, puis identifiant décroissant (les plus récents d'abord).
 * Les favoris, les nouveaux et l'objectif de développement, que le jeu met en tête, ne sont pas dans les imports.
 */
export const ordreJeu = (a, b) => (b.niveau || 80) - (a.niveau || 80) || progression(b).elevation - progression(a).elevation || (b.rarete || 0) - (a.rarete || 0)
  || rangElem(a) - rangElem(b) || Number(idPerso(b) || b.gameId || 0) - Number(idPerso(a) || a.gameId || 0);

export const imgElement = (el, cls = "img-icone") => (T ? img(url(T.elements[ELEM_JEU[el] || norm(el)]), cls) : null);
export const imgVoie = (voie, cls = "img-icone") => (T ? img(url(T.voies[VOIE_JEU[norm(voie)] || voie] || T.voies[norm(voie)]), cls) : null);

/** Adresses seules, pour les écrans écrits en HTML. */
export const urlElement = (el) => (T ? url(T.elements[ELEM_JEU[el] || norm(el)]) : null) || "";
export const urlCone = (nomOuId, type = "preview") => { const id = idCone(nomOuId); return (id && url(type === "icon" ? `icon/light_cone/${id}.png` : `image/light_cone_${type}/${id}.png`)) || ""; };
export const urlSet = (nomOuId) => { const id = idSet(nomOuId); return (id && url(`icon/relic/${id}.png`)) || ""; };
/** Écrans HTML : copie locale absente → StarRailRes ; toujours absente → l'image disparaît sans laisser de cadre cassé. */
if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("error", (e) => {
  const x = e.target;
  if (!x || x.tagName !== "IMG" || !x.closest(".n")) return;
  const d = distante(x);
  x.removeAttribute("srcset");
  if (d) x.src = d; else x.style.visibility = "hidden";
}, true);

/** Classe de rareté (fond des cartes, comme l'inventaire du jeu). */
export const rarete = (n) => `r${Number(n) === 4 ? 4 : Number(n) === 3 ? 3 : 5}`;
