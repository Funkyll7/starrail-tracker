/**
 * moncompte.js — page Compte : la carte du joueur, le guide pour lier HoYoLAB (ui/liaison.js) tant que ce n'est pas fait, puis les
 * données de jeu, la connexion, l'apparence et les sauvegardes. Chaque ligne ouvre une feuille.
 */
import { h } from "../core/dom.js";
import { CONFIG, APP_VERSION } from "../config.js";
import { t } from "../core/langue.js";
import { PALETTES, paletteActuelle, choisirPalette } from "../core/palette.js";
import { miseAJour } from "../core/maj.js";
import { A, el, esc, te, img, pct, ouvre, ferme, dit, peindre, surClic, suite, MONTE } from "./coque.js";
import { fournisseursActifs } from "../domain/nuage.js";
import { conesDuScanner, fusionnerCones } from "../domain/voeux.js";
import { lier, parUid, voeux, guide, estLie, lancerImport, ligneExtension, ligneVoies } from "./liaison.js";
import { urlJeu, urlCone, idPerso } from "./images.js";
import { carteVersion, carteBoss } from "./reglages.js";
import { reglerVolume, son, volume } from "../core/son.js";

let ctx = null, vu = "";
/** Cinq étoiles des bannières limitées d'abord, puis ceux de la bannière permanente et le Pionnier, puis les 4 étoiles. */
const PERMANENTS = ["1003", "1004", "1101", "1104", "1107", "1209", "1211"];
const ELEM = { lightning: "light" };
const rang = (p) => (p.rarete !== 5 ? 0 : PERMANENTS.includes(idPerso(p)) || idPerso(p) > "8000" ? 1 : 2);
const ligne = (cle, titre, sous, fin = "›", inerte = false, icone = "") => `<button data-${cle}${inerte ? " disabled" : ""}>${icone && img(`assets/img/${icone}`)}<span><b>${titre}</b>${sous ? `<small>${sous}</small>` : ""}</span><i>${fin}</i></button>`;

export function rendreCompte(c, doux = false) {
  ctx = c;
  const { compte, nuage } = ctx, j = compte.data.joueur || {}, persos = compte.listePersos(), n = persos.length, on = nuage.configure, liee = estLie(ctx);
  const cones = (compte.data.cones || []).length, pal = PALETTES.find((p) => p.id === paletteActuelle()) || PALETTES[0], ext = liee && ligneExtension(), vo = liee && ligneVoies();
  const etape = liee ? "" : guide(ctx); // avant l'écriture : il lit l'état du lien
  const vedettes = persos.filter((p) => idPerso(p)).sort((x, y) => rang(y) - rang(x) || (y.niveau || 0) - (x.niveau || 0) || (y.eidolon || 0) - (x.eidolon || 0) || idPerso(y) - idPerso(x)).slice(0, 5);
  const chiffre = (v, mot) => `<li><b>${v}</b>${t(mot)}</li>`;
  const joueur = n || liee ? `<section class="hro"><div class="hrt"><h2>${esc(j.pseudo || t("Mon compte de jeu"))}</h2><p>${j.uid ? `UID ${esc(j.uid)}` : ""}${liee ? `${j.uid ? ", " : ""}${t("HoYoLAB lié")}` : ""}</p><ul>${chiffre(n, "Personnages")}${chiffre(cones, "Cônes")}${j.niveau ? chiffre(esc(j.niveau), "Niveau") : ""}</ul>
${liee ? `<button class="go" data-km>${n ? t("Mettre à jour mon compte") : t("Importer mon compte")}</button>` : ""}</div>
${vedettes.length ? `<div class="hrb">${vedettes.map((p) => `<button data-kx="${esc(p.id)}" class="${ELEM[p.element] || p.element || ""}" aria-label="${te(p.nom)}">${img(urlJeu(`image/character_preview/${idPerso(p)}.png`) || "")}<span>${te(p.nom)}</span></button>`).join("")}</div>` : ""}</section>` : "";
  const tuile = (cle, src, titre, sous, classe = "") => `<button data-${cle}>${img(src || "", "", classe)}<span><b>${titre}</b>${sous}</span></button>`;
  peindre({ doux, html: `${joueur}${etape}<div class="cte"><h3>${t(liee ? "Compléter mon compte" : "Pour aller plus loin")}</h3>
<div class="tui">${liee ? tuile("ku", urlJeu("image/character_preview/8001.png"), t("Importer par UID"), t("Les personnages de ta vitrine, sans connexion")) : ""}${tuile("kv", urlCone("23044"), t("Retrouver tous mes cônes"), cones ? t(`${cones} cônes dans ton compte. Facultatif, avec un PC`) : t("Avec ton historique des vœux. Facultatif, avec un PC"), "i2")}${tuile("ki", "assets/img/icones/sac.webp", t("Importer mon sac"), t("Tous tes cônes, lus par HSR-Scanner sur PC"), "i4")}</div>
<h3>${t("Réglages")}</h3>${on ? `<button class="prf" data-kc>${photo(ctx)}<span><b>${t("Mon profil")}</b>${esc(nuage.nom || "")}${liee ? `, ${t("HoYoLAB lié")}` : ""}</span><i>›</i></button>` : `<button class="prf" data-kc><em>?</em><span><b>${t("Mon profil")}</b>${t("Connexion et sauvegardes")}</span><i>›</i></button>`}
<div class="lgn nu">${ligne("kp", t("Thèmes"), te(pal.nom), `<s class="tons">${pal.couleurs.map((x) => `<u style="background:${x}"></u>`).join("")}</s>`, false, "icones/nav-reglages.webp")}${ligne("ks", t("Sons"), volume() ? pct(volume()) : t("Coupés"), "›", false, "icones/nav-sons.webp")}${vo ? ligne("lvo", t("Pionnier et March 7th"), vo.sous, vo.fin, vo.fixe, "icones/nav-hoyolab.webp") : ""}${ext ? ligne("lins", t("Extension Layrical"), ext.sous, ext.fin, ext.fixe, "icones/nav-hoyolab.webp") : ""}${ligne("kn", t("Nouveautés"), t(`Version ${APP_VERSION}`), miseAJour.disponible ? `<em>${t("Mettre à jour")}</em>` : "›", false, "icones/nav-savoir.webp")}${ctx.estAdmin() ? ligne("kb", "Boss simulé", "Admin", "›", false, "icones/nav-accueil.webp") : ""}</div>
<p class="legn">${t("Site non officiel, sans lien avec HoYoverse. Images et données : © HoYoverse.")} <a href="privacy.html" target="_blank" rel="noopener">${t("Confidentialité")}</a></p></div>` });
  if (vu !== "compte") suite(".hrb button,.hrt,.gui,.tui button,.prf,.lgn", MONTE, 45);
  vu = "compte";
}
export const quitterCompte = () => { vu = ""; };

export function connexion(c = ctx, er = "") {
  ctx = c;
  ouvre(`<h3>${t("Se connecter")}</h3><p>${t("Tes personnages, équipes et étoiles te suivent sur tous tes appareils. Ce qui est déjà ici est gardé.")}</p>${er ? `<p class="er" role="alert">${te(er)}</p>` : ""}<div class="cnx"><button class="go" data-kf="discord">${t("Se connecter avec Discord")}</button></div>`);
  fournisseursActifs().then((l) => { const z = el("dlg").querySelector(".cnx"); if (l.includes("google") && z && z.children.length < 2) z.insertAdjacentHTML("beforeend", `<button class="go" data-kf="google">${t("Se connecter avec Google")}</button>`); });
}
const palettes = (garde) => ouvre(`<h3>${t("Thèmes")}</h3><div class="pals">${PALETTES.map((p) => `<button data-kq="${p.id}" aria-pressed="${p.id === paletteActuelle()}"><s class="tons">${p.couleurs.map((x) => `<u style="background:${x}"></u>`).join("")}</s>${te(p.nom)}</button>`).join("")}</div>`, { garde });
/** Volume : le glissement règle, le relâchement fait entendre ; 0 coupe tout. */
const sons = () => {
  ouvre(`<h3>${t("Sons")}</h3><p class="nvl" id="snv">${volume() ? pct(volume()) : t("Coupés")}</p><input type="range" id="snr" min="0" max="100" step="5" value="${volume()}" aria-label="${t("Volume des sons")}"><p>${t("À zéro, les sons sont coupés et ne sont plus téléchargés. Ce réglage reste sur cet appareil.")}</p>`, { apres: () => { if (A.page === "compte") rendreCompte(ctx, true); } });
  const r = el("snr");
  r.oninput = () => { reglerVolume(Number(r.value)); el("snv").textContent = volume() ? pct(volume()) : t("Coupés"); };
  r.onchange = () => son("neuf");
};
/** Photo de profil : le personnage choisi, sinon celle de Discord ou de Google, sinon une initiale. */
export function photo(c, defaut = false) {
  const { nuage, compte } = c, j = compte.data.joueur || {}, src = (!defaut && /^\d+$/.test(j.photo || "") && urlJeu(`icon/character/${j.photo}.png`)) || nuage.avatar;
  return `<em>${src ? img(src) : esc((j.pseudo || nuage.nom || "?").slice(0, 1).toUpperCase())}</em>`;
}
const photos = (garde) => {
  const choix = (ctx.compte.data.joueur || {}).photo || "", persos = ctx.compte.listePersos().filter((p) => idPerso(p));
  const b = (id, image, nom) => `<button data-kw="${id}" aria-pressed="${id === choix}" aria-label="${nom}" title="${nom}">${image}</button>`;
  ouvre(`<h3>${t("Ma photo")}</h3><p>${t("Choisis un de tes personnages. Le premier rond remet ta photo d'origine.")}</p><div class="pho">${b("", photo(ctx, true), t("Photo d'origine"))}${persos.map((p) => b(esc(idPerso(p)), `<em>${img(urlJeu(`icon/character/${idPerso(p)}.png`) || "")}</em>`, te(p.nom))).join("")}</div><button class="lien" data-kc>${t("Revenir")}</button>`, { garde });
};
/** Mon profil : connexion, lien HoYoLAB et sauvegardes au même endroit. */
function profil() {
  const { nuage, compte } = ctx, on = nuage.configure, uid = (compte.data.joueur || {}).uid;
  const acte = (cle, i, titre, sous) => `<button data-${cle}><i>${i}</i><p><b>${titre}</b><span>${sous}</span></p></button>`;
  ouvre(`<div class="prh">${on ? photo(ctx) : "<em>?</em>"}<div><h3>${on ? esc(nuage.nom || "") : t("Mon profil")}</h3><p>${!on ? t("Tu n'es pas connecté.") : compte.sale ? t("Des modifications attendent l'envoi.") : t("Connecté, tout est enregistré.")}</p>${on ? `<button class="lien" data-ka>${t("Changer la photo")}</button>` : ""}</div></div>
${on ? "" : `<button class="go" data-kg>${t("Se connecter")}</button>`}<div class="pas cla">${on ? `<h4>HoYoLAB</h4>${estLie(ctx) ? acte("kh", "✓", t("Compte de jeu lié"), `${uid ? `UID ${esc(uid)}. ` : ""}${t("Voir ou retirer le lien")}`) : acte("kh", "+", t("Lier mon compte de jeu"), t("Tes personnages arrivent tout seuls"))}` : ""}
${on ? `<h4>${t("Classement")}</h4>${acte("cin", "★", t("Participer au classement"), t("Oui ou non, et le nom et la photo montrés aux autres"))}` : ""}<h4>${t("Sauvegardes")}</h4>${acte("kt", "↓", t("Télécharger une copie"), t("Un fichier compte.json avec tout ton compte"))}${acte("kr", "↑", t("Ajouter une copie"), t("Son contenu est fusionné avec ton compte"))}${acte("ko", "✕", t("Oublier ce navigateur"), t("Ton compte en ligne n'est pas touché"))}</div>
${on ? `<p class="prn">${t("Plusieurs comptes de jeu ? Un compte Discord ou Google par compte de jeu : leurs données ne se mélangent pas.")}</p><button class="lien" data-kd>${t("Se déconnecter")}</button>` : ""}`);
}

function telecharger() {
  const a = h("a", { href: URL.createObjectURL(new Blob([`${JSON.stringify(ctx.compte.versExport("export navigateur"), null, 1)}\n`], { type: "application/json" })), download: "compte.json" });
  document.body.append(a); a.click(); a.remove();
}
function fusionner() {
  const f = h("input", { type: "file", accept: "application/json,.json" });
  f.onchange = async () => {
    try { ctx.compte.adopter(JSON.parse(await f.files[0].text())); ctx.compte.modifier("import d'un fichier"); ferme(); ctx.rafraichir(); dit("Copie ajoutée à ton compte."); }
    catch (e) { dit(`Fichier illisible : ${e.message}`); }
  };
  f.click();
}
const sac = () => ouvre(`<h3>${t("Importer mon sac")}</h3><p>${t("HoYoLAB ne donne pas la liste de ton sac. Un logiciel gratuit pour Windows, HSR-Scanner, la lit à l'écran et l'enregistre dans un fichier.")}</p><ol><li>${t("Télécharge HSR-Scanner sur sa page officielle.")}</li><li>${t("Mets le jeu en anglais, en plein écran 16:9, puis lance la lecture des cônes de lumière.")}</li><li>${t("Choisis ici le fichier .json obtenu.")}</li></ol><p>${t("Il n'est pas de HoYoverse : il fait défiler ton inventaire à ta place. À toi de juger si tu veux l'utiliser.")}</p><div class="pas cla"><button data-kj><i>↑</i><p><b>${t("Choisir le fichier")}</b><span>${t("Tes cônes s'ajoutent, aucun n'est retiré")}</span></p></button></div><p><a href="https://github.com/kel-z/HSR-Scanner/releases" target="_blank" rel="noopener">${t("Page officielle de HSR-Scanner")}</a></p>`);
function importerSac() {
  const f = h("input", { type: "file", accept: "application/json,.json" });
  f.onchange = async () => {
    try {
      const { cones, inconnus } = conesDuScanner(JSON.parse(await f.files[0].text()));
      const { liste, ajoutes, augmentes } = fusionnerCones(ctx.compte.data.cones, cones);
      ctx.compte.enregistrerCones(liste); ferme(); ctx.rafraichir();
      dit(`${ajoutes} cônes ajoutés, ${augmentes} mis à jour.${inconnus.length ? ` Non reconnus : ${inconnus.slice(0, 3).join(", ")}.` : ""}`);
    } catch (e) { dit(`Fichier illisible : ${e.message}`); }
  };
  f.click();
}
const oublier = () => ouvre(`<h3>${t("Oublier ce navigateur ?")}</h3><p>${ctx.nuage.configure && !ctx.compte.sale ? t("Tout est enregistré en ligne : tu le retrouveras en te reconnectant.") : t("Tes personnages n'existent que dans ce navigateur : ils seront perdus. Télécharge d'abord une copie.")}</p><button class="go" data-kt>${t("Télécharger une copie")}</button><button class="lien" data-kz>${t("Oublier quand même")}</button>`);

surClic((b, d) => {
  if (A.page !== "compte" && !("kf" in d)) return false;
  if (d.kx) ctx.ouvrirPerso(d.kx);
  else if ("km" in d) lancerImport(ctx);
  else if ("kh" in d) lier(ctx);
  else if ("ku" in d) parUid(ctx);
  else if ("kv" in d) voeux(ctx);
  else if ("ki" in d) sac();
  else if ("kj" in d) importerSac();
  else if ("kc" in d) profil();
  else if ("kg" in d) connexion();
  else if ("ka" in d) photos();
  else if ("kw" in d) { ctx.compte.enregistrerJoueur({ photo: d.kw }); ctx.rafraichir(); photos(true); }
  else if (d.kf) { b.disabled = true; ctx.nuage.connecter(d.kf).catch((e) => connexion(ctx, `Connexion impossible : ${e.message}`)); }
  else if ("kd" in d) ctx.nuage.deconnecter().then(() => { ferme(); ctx.rafraichir(); dit("Déconnecté. Ton compte reste dans ce navigateur."); });
  else if ("kp" in d) palettes();
  else if ("ks" in d) sons();
  else if (d.kq) { choisirPalette(d.kq); palettes(true); rendreCompte(ctx, true); }
  else if ("kt" in d) telecharger();
  else if ("kr" in d) fusionner();
  else if ("ko" in d) oublier();
  else if ("kz" in d) { try { for (const k of ["compte", "sale", "proprio"]) localStorage.removeItem(CONFIG.storage[k]); } catch { /* rien */ } location.reload(); }
  else if ("kn" in d) ouvre(carteVersion());
  else if ("kb" in d) ouvre(carteBoss(ctx), { large: true });
  else return false;
  return true;
});
