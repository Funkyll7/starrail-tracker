/**
 * moncompte.js — page Compte : la carte du joueur, le guide pour lier HoYoLAB (ui/liaison.js) tant que ce n'est pas fait, puis les
 * données de jeu, la connexion, l'apparence et les sauvegardes. Chaque ligne ouvre une feuille.
 */
import { h } from "../core/dom.js";
import { CONFIG, APP_VERSION } from "../config.js";
import { t, EN } from "../core/langue.js";
import { PALETTES, paletteActuelle, choisirPalette } from "../core/palette.js";
import { miseAJour } from "../core/maj.js";
import { A, el, esc, te, img, ouvre, ferme, dit, peindre, surClic, suite, MONTE } from "./coque.js";
import { fournisseursActifs } from "../domain/nuage.js";
import { conesDuScanner, fusionnerCones } from "../domain/voeux.js";
import { lier, parUid, voeux, guide, estLie, lancerImport, ligneExtension } from "./liaison.js";
import { urlJeu } from "./images.js";
import { carteVersion, carteBoss } from "./reglages.js";

let ctx = null, vu = "";
const ligne = (cle, titre, sous, fin = "›", inerte = false) => `<button data-${cle}${inerte ? " disabled" : ""}><span><b>${titre}</b>${sous ? `<small>${sous}</small>` : ""}</span><i>${fin}</i></button>`;

export function rendreCompte(c, doux = false) {
  ctx = c;
  const { compte, nuage } = ctx, j = compte.data.joueur || {}, persos = compte.listePersos(), n = persos.length, on = nuage.configure, liee = estLie(ctx);
  const cones = (compte.data.cones || []).length, pal = PALETTES.find((p) => p.id === paletteActuelle()) || PALETTES[0], ext = liee && ligneExtension();
  const etape = liee ? "" : guide(ctx); // avant l'écriture : il lit l'état du lien
  const tetes = persos.filter((p) => p.gameId).sort((x, y) => (y.rarete || 0) - (x.rarete || 0) || (y.niveau || 0) - (x.niveau || 0)).slice(0, 7);
  const chiffre = (v, mot) => `<li><b>${v}</b><span>${t(mot)}</span></li>`;
  const joueur = n || liee ? `<section class="ctj"><div class="cth"><p><b>${esc(j.pseudo || t("Mon compte de jeu"))}</b>${j.uid ? `<span>UID ${esc(j.uid)}</span>` : ""}</p>${liee ? `<em>${t("HoYoLAB lié")} ✓</em>` : ""}</div>
${tetes.length ? `<div class="ctt" aria-hidden="true">${tetes.map((p) => img(urlJeu(`icon/character/${p.gameId}.png`) || "")).join("")}</div>` : ""}<ul>${chiffre(n, "Personnages")}${chiffre(cones, "Cônes")}${j.niveau ? chiffre(esc(j.niveau), "Niveau") : ""}</ul>
${liee ? `<button class="go" data-km>${n ? t("Mettre à jour mon compte") : t("Importer mon compte")}</button>` : ""}</section>` : "";
  const donnees = `<h3>${t("Mes données de jeu")}</h3><div class="lgn">${liee ? ligne("kh", "HoYoLAB", t("Voir ou retirer le lien")) : ""}${ext ? ligne("lins", t("Extension Layrical"), ext.sous, ext.fin, ext.fixe) : ""}${ligne("ku", t("Importer par UID"), t("Les personnages de ta vitrine, sans connexion"))}${ligne("kv", t("Retrouver tous mes cônes"), cones ? t(`${cones} cônes dans ton compte. Facultatif, avec un PC`) : t("Avec ton historique des vœux. Facultatif, avec un PC"))}${ligne("ki", t("Importer mon sac"), t("Tous tes cônes, lus par HSR-Scanner sur PC"))}</div>`;
  peindre({ doux, html: `<div class="cte"><h2>${t("Compte")}</h2><div class="ctg">${joueur}${etape}${liee ? donnees : ""}</div>
<div class="ctd">${liee ? "" : donnees}<h3>${t("Layrical")}</h3><div class="lgn">${on ? ligne("kc", t("Connecté"), esc(nuage.nom || ""), nuage.avatar ? img(nuage.avatar) : "›") : ligne("kc", t("Se connecter"), t("Pour retrouver ton compte sur tous tes appareils"))}
${ligne("kp", t("Couleurs"), te(pal.nom), `<s class="tons">${pal.couleurs.map((x) => `<u style="background:${x}"></u>`).join("")}</s>`)}${ligne("kl", t("Langue"), "", EN ? "English" : "Français")}${ligne("ks", t("Sauvegardes"), t("Télécharger ou reprendre une copie"))}${ligne("kn", t("Nouveautés"), t(`Version ${APP_VERSION}`), miseAJour.disponible ? `<em>${t("Mettre à jour")}</em>` : "›")}${ctx.estAdmin() ? ligne("kb", "Boss simulé", "Admin") : ""}</div>
<p class="legn">${t("Site non officiel, sans lien avec HoYoverse. Images et données : © HoYoverse.")} <a href="privacy.html" target="_blank" rel="noopener">${t("Confidentialité")}</a></p></div></div>` });
  if (vu !== "compte") suite(".ctj,.gui,.lgn", MONTE, 60);
  vu = "compte";
}
export const quitterCompte = () => { vu = ""; };

export function connexion(c = ctx, er = "") {
  ctx = c;
  const { nuage, compte } = ctx;
  if (nuage.configure) return ouvre(`<h3>${t("Connecté")}</h3><p>${esc(nuage.nom || "")}. ${compte.sale ? t("Des modifications attendent l'envoi.") : t("Tout est enregistré.")}</p><p>${t("Plusieurs comptes de jeu ? Un compte Discord ou Google par compte de jeu : leurs données ne se mélangent pas.")}</p><button class="lien" data-kd>${t("Se déconnecter")}</button>`);
  ouvre(`<h3>${t("Se connecter")}</h3><p>${t("Tes personnages, équipes et étoiles te suivent sur tous tes appareils. Ce qui est déjà ici est gardé.")}</p>${er ? `<p class="er" role="alert">${te(er)}</p>` : ""}<div class="cnx"><button class="go" data-kf="discord">${t("Se connecter avec Discord")}</button></div>`);
  fournisseursActifs().then((l) => { const z = el("dlg").querySelector(".cnx"); if (l.includes("google") && z && z.children.length < 2) z.insertAdjacentHTML("beforeend", `<button class="go" data-kf="google">${t("Se connecter avec Google")}</button>`); });
}
const palettes = (garde) => ouvre(`<h3>${t("Couleurs")}</h3><div class="pals">${PALETTES.map((p) => `<button data-kq="${p.id}" aria-pressed="${p.id === paletteActuelle()}"><s class="tons">${p.couleurs.map((x) => `<u style="background:${x}"></u>`).join("")}</s>${te(p.nom)}</button>`).join("")}</div>`, { garde });
const sauvegardes = () => ouvre(`<h3>${t("Sauvegardes")}</h3><div class="pas cla"><button data-kt><i>↓</i><p><b>${t("Télécharger une copie")}</b><span>${t("Un fichier compte.json avec tout ton compte")}</span></p></button><button data-kr><i>↑</i><p><b>${t("Ajouter une copie")}</b><span>${t("Son contenu est fusionné avec ton compte")}</span></p></button><button data-ko><i>✕</i><p><b>${t("Oublier ce navigateur")}</b><span>${t("Ton compte en ligne n'est pas touché")}</span></p></button></div>`);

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
  if ("km" in d) lancerImport(ctx);
  else if ("kh" in d) lier(ctx);
  else if ("ku" in d) parUid(ctx);
  else if ("kv" in d) voeux(ctx);
  else if ("ki" in d) sac();
  else if ("kj" in d) importerSac();
  else if ("kc" in d) connexion();
  else if (d.kf) { b.disabled = true; ctx.nuage.connecter(d.kf).catch((e) => connexion(ctx, `Connexion impossible : ${e.message}`)); }
  else if ("kd" in d) ctx.nuage.deconnecter().then(() => { ferme(); ctx.rafraichir(); dit("Déconnecté. Ton compte reste dans ce navigateur."); });
  else if ("kp" in d) palettes();
  else if (d.kq) { choisirPalette(d.kq); palettes(true); rendreCompte(ctx, true); }
  else if ("kl" in d) ctx.changerLangue();
  else if ("ks" in d) sauvegardes();
  else if ("kt" in d) telecharger();
  else if ("kr" in d) fusionner();
  else if ("ko" in d) oublier();
  else if ("kz" in d) { try { for (const k of ["compte", "sale", "proprio"]) localStorage.removeItem(CONFIG.storage[k]); } catch { /* rien */ } location.reload(); }
  else if ("kn" in d) ouvre(carteVersion());
  else if ("kb" in d) ouvre(carteBoss(ctx), { large: true });
  else return false;
  return true;
});
