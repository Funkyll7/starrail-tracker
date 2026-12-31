/**
 * liaison.js — faire venir son compte de jeu : choix HoYoLAB / UID, lien HoYoLAB en trois étapes, import, historique des vœux.
 * Tout se passe dans la feuille (coque.js). Les cookies ne passent que par l'extension, ou par le formulaire « sans extension ».
 */
import { t, EN } from "../core/langue.js";
import { CONFIG } from "../config.js";
import { A, el, esc, te, bouge, SAUTE, ouvre, ferme, dit, surClic } from "./coque.js";
import { importerEtoilesJeu, demanderExtension } from "./reglages.js";
import { arrivee } from "./arrivee.js";
import { changement, enTrop } from "../domain/arrivee.js";
import { importerVoeux, COMMANDE_PS } from "./hoyolab.js";
import { fournisseursActifs } from "../domain/nuage.js";
import { convertirHoyolab, importerDansCompte, voiesNouvelles, fichesDesVoies, memeCompte, voiesNonLues, voiesIntactes, VOIES } from "../domain/hoyolab.js";
import { importerUid, lireReponse, retrouver, fusionImport } from "../domain/mihomo.js";
import { chargerPersosJeu, aCompleter, idGroupe } from "../domain/groupes.js";
import { maintenant } from "../core/dom.js";
import { comparerVersions } from "../core/maj.js";
import { navigateur, extensionVieille, MAGASINS, VERSION_EXT } from "../domain/extension.js";

let ctx = null;
const vue = { hoyo: null, copie: false, verif: false, erreur: "", google: false };
const NAV = navigateur(navigator.userAgent, { marques: JSON.stringify((navigator.userAgentData || {}).brands || []), brave: !!navigator.brave });
const ficheFirefox = () => `<a href="${MAGASINS.Firefox}" target="_blank" rel="noopener">${t("Extension pour Firefox")}</a>`;
const erreur = (s) => (s ? `<p class="er" role="alert">${te(s)}</p>` : "");
const extension = () => document.documentElement.dataset.layricalExt || null;
/** Attente dans la feuille ; rendue inutile si le joueur la ferme. */
const attente = (titre, texte) => ouvre(`<h3>${t(titre)}</h3><p>${t(texte)}</p><div class="bar" style="background:#ddd7ca"><i class="ind"></i></div>`, { annule: true });
const encore = () => el("dlg").open && !!el("dlg").querySelector(".ind");

export function importer(c) {
  ctx = c;
  ouvre(`<h3>${t("Importer mes personnages")}</h3><div class="pas cla"><button data-lh><i>›</i><p><b>HoYoLAB</b><span>${t("Tout ton compte : personnages, équipement, étoiles")}</span></p></button><button data-lu><i>›</i><p><b>UID</b><span>${t("Les personnages de ta vitrine en jeu, sans te connecter")}</span></p></button></div>`);
}

/* ---------------------------------- HoYoLAB ---------------------------------- */

const retenir = (cle) => { try { sessionStorage.setItem(cle, "1"); } catch { /* rien */ } };
const reprendre = (cle) => { try { const x = sessionStorage.getItem(cle); sessionStorage.removeItem(cle); return !!x; } catch { return false; } };
// « C'est fait » recharge la page : Chrome ne donne l'extension qu'aux pages ouvertes après son ajout.
if (reprendre("srt.ext") && !extension()) vue.erreur = "Je ne vois pas encore l'extension dans ce navigateur. Vérifie qu'elle est bien ajoutée et activée, puis réessaie.";
/** Le joueur est parti ajouter l'extension : on vérifiera à son retour. */
const ATTEND = "srt.attend";
const redessiner = () => { if (A.page === "compte" && ctx) ctx.rafraichir(); };
// Firefox, lui, la donne tout de suite : le guide passe seul à l'étape suivante.
new MutationObserver(() => { if (el("dlg").querySelector(".wiz,[data-lmag]")) ferme(); redessiner(); }).observe(document.documentElement, { attributeFilter: ["data-layrical-ext"] });

/** Retour de Discord ou de Google : on revient au guide de la page Compte. */
export function reprendreLien(c) {
  if (reprendre("srt.lier") && c.nuage.configure) c.aller("reglages");
}
let lecture = null; // une seule lecture du lien par connexion ; `relire` la redemande
function etatDuLien(relire = false) {
  if (relire) { lecture = null; vue.erreur = ""; }
  return lecture ||= ctx.nuage.hoyolab({ action: "etat" }).then((e) => { vue.hoyo = e; if (e.lie) noterJoueur(e); }, (e) => { vue.hoyo = null; vue.erreur = `Service HoYoLAB indisponible : ${e.message}`; });
}
/** Lié : la feuille du lien. Pas encore : le guide de la page Compte. */
export async function lier(c) {
  ctx = c;
  if (ctx.nuage.configure) {
    attente("Lier HoYoLAB", "Vérification du lien…");
    await etatDuLien(true);
    if (!encore()) return;
    if (vue.hoyo && vue.hoyo.lie) return lie();
    if (vue.hoyo && (ctx.compte.data.joueur || {}).hoyolab) ctx.compte.enregistrerJoueur({ hoyolab: false });
  }
  ctx.aller("reglages");
}
export const estLie = (c) => c.nuage.configure && !!((vue.hoyo && vue.hoyo.lie) || ((c.compte.data.joueur || {}).hoyolab && c.compte.data.joueur.uid));

/** Installation à la main, une chose à la fois. Le pas en cours survit au rechargement de la page. */
const PAS = "srt.pas";
const pasActuel = () => { try { return Math.min(2, +sessionStorage.getItem(PAS) || 0); } catch { return 0; } };
const ZIP = "layrical-extension.zip";
function aLaMain(n = pasActuel()) {
  const vieille = extensionVieille(extension(), NAV), mac = /Macintosh/.test(navigator.userAgent);
  const fichier = `<div class="dzi"><i></i><u>${ZIP}</u></div>`;
  const pas = [
    [t("Télécharge le fichier"), t("C'est l'extension Layrical, dans un petit fichier .zip."), fichier,
      `<a class="go" href="assets/extension/layrical-extension-chrome.zip" download="${ZIP}" data-lpas="1">${t("Télécharger")}</a>`],
    [t("Décompresse-le"), t(vieille ? "Mets-le dans le même dossier que la dernière fois, et accepte de remplacer les fichiers." : mac ? "Ouvre tes téléchargements et double-clique dessus. Garde le dossier qui apparaît." : "Ouvre tes téléchargements : clic droit sur le fichier, puis « Extraire tout ». Garde le dossier qui apparaît."),
      mac ? fichier : `<div class="dcl">${fichier}<p><span>${t("Ouvrir")}</span><b>${t("Extraire tout…")}</b><span>${t("Copier")}</span></p></div>`,
      `<button class="go" data-lpas="2">${t("C'est décompressé")}</button>`],
    [t(vieille ? "Recharge-la dans ton navigateur" : "Ajoute-la à ton navigateur"),
      `<ol><li>${t("Copie cette adresse et colle-la dans un nouvel onglet.")}<div class="gua"><code>${NAV.page}</code><button data-la>${t("Copier")}</button></div></li>${vieille ? `<li>${t("Sur la carte de Layrical, touche la flèche ronde.")}</li>` : `<li>${t("Active « Mode développeur ».")}</li><li>${t("Touche « Charger l'extension non empaquetée » et choisis le dossier décompressé.")}</li>`}</ol>`,
      vieille ? "" : `<div class="gus"><p><u>${NAV.page}</u></p><div><b>Extensions</b><span><i>2</i>${t("Mode développeur")}<s></s></span></div><em><i>3</i>${t("Charger l'extension non empaquetée")}</em></div>`,
      `<button class="go" data-lr>${t(vieille ? "C'est rechargé" : "C'est ajouté")}</button>`],
  ][n];
  return `<div class="wiz"><p class="wzp"><span>${t(`${n + 1} sur 3`)}</span>${[0, 1, 2].map((i) => `<i${i <= n ? ' class="ok"' : ""}></i>`).join("")}</p>${pas[2] ? `<div class="wzd" aria-hidden="true">${pas[2]}</div>` : ""}<div class="wzt"><b>${pas[0]}</b><div>${pas[1]}</div><p class="bts">${pas[3]}${n ? `<button class="lien" data-lpas="${n - 1}">${t("Revenir")}</button>` : `<button class="lien" data-lpas="1">${t("Déjà téléchargé")}</button>`}</p></div></div>`;
}
/** Ajouter l'extension dans CE navigateur : la fiche de son magasin, sinon l'installation à la main. */
const installation = () => (NAV.magasin
  ? `<div class="bts"><a class="go" href="${NAV.magasin}" target="_blank" rel="noopener" data-lmag>${t(`Ajouter à ${NAV.nom}`)}</a><button class="lien" data-lr>${t("C'est ajouté")}</button></div>`
  : aLaMain());
const allerPas = (n) => { try { sessionStorage.setItem(PAS, n); } catch { /* rien */ } const w = document.querySelector("dialog[open] .wiz") || document.querySelector(".wiz"); if (w) { w.outerHTML = aLaMain(+n); bouge(document.querySelector("dialog[open] .wiz") || document.querySelector(".wiz"), [{ opacity: 0, translate: "14px 0" }, { opacity: 1, translate: "0 0" }]); } };
document.addEventListener("click", (ev) => {
  const a = ev.target.closest?.("a[data-lpas],a[data-lmag]");
  if (!a) return;
  if ("lmag" in a.dataset) retenir(ATTEND); else setTimeout(allerPas, 400, a.dataset.lpas); // le téléchargement part d'abord
});
// Retour du magasin ou de la page des extensions : Edge et Chrome ne donnent l'extension qu'à une page rechargée, on le fait à la place du joueur.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && A.page === "compte" && !extension() && reprendre(ATTEND)) location.reload();
});
const ouvreInstallation = () => ouvre(`<h3>${t(extensionVieille(extension(), NAV) ? "Mettre à jour l'extension" : "Ajouter l'extension Layrical")}</h3>${NAV.magasin ? `<p>${t("Accepte, puis reviens ici.")}</p>` : ""}${installation()}`);

/** Ligne « Extension » de la page Compte une fois le compte lié (rien sur un téléphone qui ne peut pas l'avoir). */
export function ligneExtension() {
  const v = extension();
  if (!v && NAV.mobile && !NAV.magasin) return null;
  if (!v) return { sous: t("Pas dans ce navigateur. Elle sert à lire toutes tes Voies et tes vœux."), fin: `<em>${t("Ajouter")}</em>` };
  return extensionVieille(v, NAV) ? { sous: t(`Version ${v} installée, ${VERSION_EXT} disponible`), fin: `<em>${t("Mettre à jour")}</em>` } : { sous: t(`Version ${v} installée`), fin: "✓", fixe: true };
}

/** L'Express astral roule de l'étape précédente à celle en cours, retenue pour l'onglet : la connexion et l'ajout de l'extension rechargent la page.
 *  Rend l'avancée du trajet en ms (la page se redessine souvent : il reprend où il en était), ou rien une fois arrivé. */
const TRAJET = 2200, GARE = "srt.gare";
let gare = -1, dep = -1;
function trajet(n) {
  const a = document.querySelector(".exp img")?.getAnimations()[0], fait = a ? a.currentTime - a.effect.getTiming().delay : TRAJET;
  if (n === gare) return fait < TRAJET ? fait : null;
  let avant = gare;
  try { if (gare < 0) avant = +(sessionStorage.getItem(GARE) ?? -1); sessionStorage.setItem(GARE, n); } catch { /* rien */ }
  if (!a || fait > 0) dep = gare < 0 ? Math.min(avant, n - 1) : avant; // pas encore parti : il garde sa gare de départ
  gare = n;
  return 0;
}

/** Guide de la page Compte tant que HoYoLAB n'est pas lié : trois étapes, celle à faire est ouverte. */
export function guide(c) {
  ctx = c;
  const on = ctx.nuage.configure, ext = extension(), tel = NAV.mobile && !NAV.magasin && !ext;
  if (!on) { vue.hoyo = null; lecture = null; if (!vue.google) fournisseursActifs().then((l) => { if (l.includes("google") && !vue.google) { vue.google = true; redessiner(); } }); }
  else if (!lecture) etatDuLien().then(redessiner);
  const n = !on ? 0 : ext ? 2 : 1;
  const fait = trajet(n);
  const noms = [t("Connexion"), t(tel && !NAV.android ? "Ordinateur" : "Extension"), "HoYoLAB"];
  const [titre, texte, corps] = [
    [t("Connecte-toi pour commencer"), t("Un seul bouton à toucher, sans mot de passe à créer. Ton compte te suit ensuite sur tous tes appareils."), `<div class="bts"><button class="go" data-lc="discord">${t("Se connecter avec Discord")}</button>${vue.google ? `<button class="go" data-lc="google">${t("Se connecter avec Google")}</button>` : ""}</div>`],
    tel ? [t(NAV.android ? "Passe une fois par Firefox" : "Passe une fois sur ton ordinateur"), `${NAV.android ? `${t("Installe Firefox pour Android, puis l'extension Layrical :")} ${ficheFirefox()}. ${t("Un ordinateur marche aussi.")} ` : ""}${t("Ouvre Layrical là-bas avec le même compte et suis les étapes. Ton téléphone sera lié tout seul.")}`, `<div class="bts"><button class="go" data-ll>${vue.copie ? t("Lien copié ✓") : t("Copier le lien")}</button><button class="sec" data-lverif>${vue.verif ? t("Revérifier") : t("C'est fait")}</button></div>`]
      : [t("Ajoute l'extension Layrical"), t(NAV.magasin ? `Elle est gratuite. Touche le bouton, accepte dans ${NAV.nom}, puis reviens ici : la suite s'affiche toute seule.` : "Elle est gratuite et va chercher tes personnages pour toi. Une seule fois à faire."), installation()],
    [t("Lie ton compte HoYoLAB"), t("Déjà connecté à HoYoLAB dans ce navigateur ? Lie-le directement. Sinon, ouvre HoYoLAB, connecte-toi et reviens."), `<p class="gun">${t("En touchant « Lier avec l'extension », tu acceptes que l'extension lise deux cookies de connexion HoYoLAB (ltuid_v2 et ltoken_v2) et les envoie au serveur de Layrical. Ils y sont gardés chiffrés, servent seulement à lire tes données Star Rail, et sont effacés quand tu délies ton compte.")} <a href="privacy.html" target="_blank" rel="noopener">${t("Confidentialité")}</a></p><div class="bts"><button class="go" data-lx>${t("Lier avec l'extension")}</button><a class="sec" href="https://www.hoyolab.com/" target="_blank" rel="noopener">${t("Ouvrir HoYoLAB")}</a></div>`],
  ][n];
  return `<section class="gui${fait === null ? "" : " rou"}" style="--n:${n};--de:${dep};--f:${-(fait || 0)}ms;--dur:${TRAJET}ms"><div class="gui-l"><header><img src="assets/img/pompom.webp" alt=""><div><h2>${t("Importe ton compte")}</h2><p>${t("Trois petites étapes, et tous tes personnages arrivent avec leur équipement et tes étoiles.")}</p></div></header>
<div class="exp" aria-hidden="true"><img src="assets/img/express.webp" alt=""></div><ol class="voy">${noms.map((x, i) => `<li class="${i < n ? "ok" : i === n ? "now" : ""}"${i === n ? ' aria-current="step"' : ""}><span><b>${i < n ? "✓" : i + 1}</b>${x}</span></li>`).join("")}</ol>
<div class="gue"><h3>${titre}</h3><p>${texte}</p>${erreur(vue.erreur)}${corps}</div>
<footer><p><b>${t("Juste envie d'essayer ?")}</b> ${t("Ton UID suffit : rien à installer, mais seulement les personnages de ta vitrine.")}</p><button class="sec" data-lu>${t("Utiliser mon UID")}</button>${on && !NAV.mobile ? `<button class="lien" data-lk>${t("Lier sans extension")}</button>` : ""}</footer></div></section>`;
}
function noterJoueur(e) {
  if (!e.pseudo && !e.uid) return;
  const j = ctx.compte.data.joueur || {};
  if (j.uid !== e.uid || (e.pseudo && j.pseudo !== e.pseudo) || !j.hoyolab) ctx.compte.enregistrerJoueur({ uid: e.uid, ...(e.pseudo ? { pseudo: e.pseudo } : {}), ...(e.niveau ? { niveau: e.niveau } : {}), hoyolab: true });
}
function lie() {
  const j = ctx.compte.data.joueur || {};
  ouvre(`<h3>${t("HoYoLAB est lié")}</h3><p>${esc(j.pseudo || "Star Rail")}, UID ${esc(vue.hoyo.uid || j.uid || "")}</p><button class="go" data-li>${ctx.compte.listePersos().length ? t("Mettre à jour mon compte") : t("Importer mon compte")}</button><p>${t("Personnages, équipement, traces, eidolons et étoiles.")}</p><button class="lien" data-ld>${t("Délier")}</button>${ctx.estAdmin && ctx.estAdmin() ? `<details class="plus"><summary>Essai : profil public d'un autre UID</summary><input id="lpu" inputmode="numeric" placeholder="UID" aria-label="UID" style="background:#fff;color:#152033"><button class="lien" data-lpub>Essayer</button><p id="lpr" style="white-space:pre-line"></p></details>` : ""}`);
}
/** Essai réservé à l'admin : que rend HoYoLAB pour le profil public d'un autre joueur ? Rien n'est enregistré. */
async function essaiPublic(uid) {
  const lire = (quoi) => ctx.nuage.hoyolab({ action: "lire", quoi, uid }).then((r) => r.data || {});
  const lignes = await Promise.all([
    lire("index").then((d) => `Profil : ${(d.avatar_list || []).length} personnages`, (e) => `Profil : ${e.message}`),
    lire("persos").then(({ avatar_list: l = [] }) => `Détail : ${l.length} personnages, ${l.filter((a) => (a.relics || []).length).length} avec reliques, ${l.filter((a) => (a.properties || []).length).length} avec stats, ${l.filter((a) => (a.skills || []).length).length} avec traces, ${l.filter((a) => a.equip).length} avec cône`, (e) => `Détail : ${e.message}`),
    ...["chaos", "fiction", "ombre", "arbitrage"].map((q) => lire(q).then((d) => `${q} : lu, ${JSON.stringify(d).length} caractères`, (e) => `${q} : ${e.message}`)),
  ]);
  return lignes.join("\n");
}
/** Une lecture du calculateur HoYoLAB, par l'extension : il refuse la connexion gardée par le serveur (essayé le 2026-12-29). */
async function calculateur(demande) {
  const r = await demanderExtension({ type: "calculateur", ...demande });
  if (!r.ok) throw new Error(r.erreur);
  return r.json;
}
async function reliquesPortees(perso, equipe, valable) {
  const limite = Date.now() + 90e3;
  for (let job; valable() && Date.now() < limite; await new Promise((r) => setTimeout(r, 2000))) {
    const d = await calculateur({ quoi: "reliques", perso, equipe, job });
    if (d.job_status === "JobStatusFinished") return d;
    if (["JobStatusFailed", "JobStatusCanceled"].includes(d.job_status)) break;
    job = d.job_id;
  }
  throw new Error("analyse HoYoLAB non terminée");
}
/**
 * Voies du Pionnier et March 7th non actives, lues dans le calculateur HoYoLAB (par l'extension 1.3.0). Une Voie en échec n'arrête pas les autres.
 * Rend { lues: [réponses], ids, manque: raison, fermee: calculateur jamais ouvert dans ce navigateur }. Rien n'est enregistré ici.
 */
async function lireVoies(compte, persos, sets, valable) {
  const actives = persos.map((p) => String(idGroupe(p.gameId))), reste = VOIES.filter((v) => !actives.includes(v));
  const lues = [], ids = [], erreurs = new Set();
  try {
    const { avatars, is_login } = await calculateur({ quoi: "liste" });
    if (!is_login) return { lues, ids, manque: "", fermee: true }; // sa session n'existe qu'une fois sa page ouverte dans ce navigateur (constaté le 2026-12-29)
    if (!memeCompte(avatars, persos)) throw new Error("ce navigateur est connecté à un autre compte HoYoLAB que celui lié à Layrical");
    const eues = avatars.filter((a) => a.is_own).map((a) => String(a.item_id)), aLire = eues.filter((i) => reste.includes(String(idGroupe(i)))); // la Pionnière a des identifiants pairs
    const equipe = eues.filter((i) => !VOIES.includes(String(idGroupe(i)))).slice(0, 3);
    if (valable()) montrerVoies({ n: 0, sur: aLire.length });
    const lire = async (perso) => {
      const [detail, analyse] = await Promise.all([calculateur({ quoi: "detail", perso }), reliquesPortees(perso, equipe, valable)]);
      fichesDesVoies(compte.personnages, [{ detail, analyse }], sets, maintenant()); // réponse incomplète : refusée ici, donc redemandée
      lues.push({ detail, analyse }); ids.push(idGroupe(perso));
      if (valable()) montrerVoies({ n: lues.length, sur: aLire.length });
    };
    // Toutes en même temps ; celles que HoYoLAB refuse sont redemandées ensuite, une par une.
    const refusees = (await Promise.all(aLire.map((perso) => lire(perso).then(() => null, () => perso)))).filter(Boolean);
    for (const perso of refusees) if (valable()) await lire(perso).catch((e) => erreurs.add(e.message));
  } catch (e) { erreurs.add(e.message); }
  return { lues, ids, manque: [...erreurs].join(" ; "), fermee: false };
}

/* Lecture en arrière-plan : le joueur continue pendant ce temps. `srt.voies` retient le compte dont la lecture n'est pas finie : site fermé en route,
   elle reprend à la visite suivante. Le verrou dit aux autres onglets qu'elle tourne déjà. */
const A_LIRE = "srt.voies", VERROU = "layrical-voies";
let tour = 0, voies = null; // voies : { n, sur } pendant la lecture, { html } si une partie n'a pas pu être lue
export const voiesEnCours = () => !!voies && !voies.html;
/** Mot court de l'en-tête pendant la lecture. */
export const motVoies = () => (voiesEnCours() ? t(voies.sur ? `Voies ${voies.n}/${voies.sur}` : "Voies…") : "");
const texteVoies = () => (voies.sur ? t(`Tes autres Voies arrivent en arrière-plan : ${voies.n} sur ${voies.sur}`) : t("Tes autres Voies arrivent en arrière-plan"));
const attenteVoies = () => `<p><b>${texteVoies()}</b></p><p>${t("Tu peux continuer. Si tu fermes le site, la lecture reprendra à ta prochaine visite.")}</p>`;
/** Ligne « Pionnier et March 7th » de la page Compte : lecture en cours, ou ce qui n'a pas pu être lu. */
export const ligneVoies = () => voies && (voies.html ? { sous: t("Certaines Voies n'ont pas été lues"), fin: `<em>${t("Voir")}</em>` } : { sous: texteVoies(), fin: "…", fixe: true });
const zoneVoies = () => el("dlg").open && el("lvoi"); // dans la feuille du bilan, tant qu'elle est ouverte
function montrerVoies(etat) {
  voies = etat;
  const z = zoneVoies();
  if (z && voiesEnCours()) z.innerHTML = attenteVoies();
  if (ctx) ctx.entete();
  redessiner();
}
/** À qui sont ces données : compte Layrical, UID, lien HoYoLAB. */
const aQui = ({ proprio, data: { joueur: j = {} } }) => [proprio, j.uid, !!j.hoyolab].join("|");
const retenirLecture = (qui) => { try { if (qui) localStorage.setItem(A_LIRE, qui); else localStorage.removeItem(A_LIRE); } catch { /* rien */ } };
const lectureLaissee = () => { try { return localStorage.getItem(A_LIRE); } catch { return null; } };
const voiesLisibles = () => !!extension() && comparerVersions(extension(), "1.3.0") >= 0;

/**
 * Lit les autres Voies sans retenir le joueur, puis les enregistre d'un coup, quand il n'est pas au milieu d'une recherche ou d'une saisie.
 * Un nouvel import, un autre compte ou un lien retiré rendent la lecture caduque. `change(fiche)` : appelé pour chaque Voie enregistrée.
 */
function voiesEnFond(c, persos, sets, change = () => {}) {
  ctx = c;
  const { compte } = c, moi = ++tour, qui = aQui(compte), avant = structuredClone(compte.personnages);
  const valable = () => moi === tour && aQui(compte) === qui;
  retenirLecture(qui);
  montrerVoies({ n: 0, sur: 0 });
  const lire = async () => {
    const r = await lireVoies(compte, persos, sets, valable);
    while (valable() && c.occupe()) await new Promise((ok) => setTimeout(ok, 1000));
    if (!valable()) return null;
    const f = fichesDesVoies(compte.personnages, r.lues, sets, maintenant()), fiches = voiesIntactes(avant, compte.personnages, f.fiches);
    // Raison sans « import » ni « perso » : les équipes déjà trouvées restent affichées (main.js), le message propose de relancer.
    if (fiches.length) compte.enregistrerPersos(fiches, `Voies lues par HoYoLAB (${fiches.map((x) => x.nom).join(", ")})`);
    fiches.forEach(change);
    return { ...r, n: fiches.length, douteux: f.douteux, nonLues: voiesNonLues(compte.listePersos(), persos, fiches.map((x) => idGroupe(x.gameId))) };
  };
  (navigator.locks ? navigator.locks.request(VERROU, { mode: "shared" }, lire) : lire()).catch((e) => ({ n: 0, douteux: [], nonLues: [], manque: e.message })).then((b) => {
    if (moi !== tour) return;
    retenirLecture(null);
    if (!b) return montrerVoies(null);
    const rate = b.manque || b.fermee, html = bilanVoies(b), z = zoneVoies();
    montrerVoies(rate || b.douteux.length ? { html } : null);
    if (z) z.innerHTML = `${b.n && !rate ? `<p><b>${t("Tes autres Voies sont arrivées.")}</b></p>` : ""}${html}`;
    else if (rate) dit("Certaines Voies n'ont pas été lues. Le détail est dans Compte.");
    else if (b.n) dit(c.chercheFaite() ? "Tes autres Voies sont arrivées. Relance ta recherche pour en tenir compte." : "Tes autres Voies sont arrivées.");
    if (b.n) c.rafraichir();
  });
}
/** Import HoYoLAB des persos. `recus(liste)` est appelé dès qu'ils sont enregistrés. Étoiles et autres Voies suivent en arrière-plan. */
async function importerHoyolab(c, recus) {
  const { nuage, compte } = c;
  const [r, sets] = await Promise.all([nuage.hoyolab({ action: "lire", quoi: "persos" }), fetch("data/reference/sets.json").then((x) => x.json()).then((x) => x.sets || {})]);
  const { persos, inconnus } = convertirHoyolab(r.data, sets);
  // Trace courte (noms de champs seulement, aucun identifiant) : montre dans un export ce que HoYoLAB donne pour les eidolons d'Achéron, Ex compris.
  const ach = ((r.data && r.data.avatar_list) || []).find((a) => Number(a.id) === 1308);
  if (ach) (compte.data.jeuLu ||= {}).eidolons = { champs: Object.keys(ach), rank: ach.rank ?? null, ...Object.fromEntries(["ranks", "ex_ranks"].map((k) => [k, (ach[k] || []).map((e) => ({ champs: Object.keys(e), pos: e.pos ?? null, ouvert: e.is_unlocked ?? null }))])) };
  const n = importerDansCompte(compte, persos);
  recus(persos);
  // HoYoLAB ne renvoie qu'une March 7th et une Voie du Pionnier : les autres du groupe, au même niveau.
  const plus = aCompleter(compte.personnages, await chargerPersosJeu());
  if (plus.length) compte.enregistrerPersos(plus, `persos liés (${plus.map((p) => p.nom).join(", ")})`);
  return { n, inconnus, persos, sets };
}
/**
 * À l'ouverture du site et au retour sur l'onglet, compte HoYoLAB lié : relève en silence la Voie active du Pionnier et de March 7th.
 * Chaque Voie jouée finit ainsi dans le compte, sans import à la main ; celles déjà lues restent. Rien d'autre n'est modifié.
 */
const ENTRE_RELEVES = 30 * 60e3;
let relevee = 0;
export async function releverVoie(c) {
  const { nuage, compte } = c;
  const j = compte.data.joueur || {};
  if (!nuage.configure || !nuage.user || !j.hoyolab || Date.now() - relevee < ENTRE_RELEVES) return 0;
  relevee = Date.now();
  const [r, sets] = await Promise.all([nuage.hoyolab({ action: "lire", quoi: "persos" }), fetch("data/reference/sets.json").then((x) => x.json()).then((x) => x.sets || {})])
    .catch((e) => { relevee = 0; throw e; }); // panne : nouvel essai au prochain retour sur l'onglet
  const { persos } = convertirHoyolab(r.data, sets), fiches = voiesNouvelles(compte.personnages, persos, maintenant());
  if (fiches.length) compte.enregistrerPersos(fiches, `import HoYoLAB, Voie active (${fiches.map((p) => p.nom).join(", ")})`);
  // Lecture des autres Voies interrompue (site fermé) : elle reprend, sauf si un onglet s'en charge déjà.
  if (lectureLaissee() === aQui(compte) && voiesLisibles() && !voiesEnCours() && !(await navigator.locks?.query())?.held.some((x) => x.name === VERROU)) voiesEnFond(c, persos, sets);
  return fiches.length;
}
/** Navigateur sans l'extension (téléphone surtout) : rien n'arrivera ici tout seul, on dit où lire les autres Voies. `jamais` : noms des fiches jamais lues. */
const sansLecture = (jamais) => `<p><b>${t("Les autres Voies du Pionnier et l'autre March 7th ne se lisent pas ici.")}</b> ${NAV.mobile && !NAV.magasin ? `${NAV.android ? `${t("Il faut Firefox pour Android ou un ordinateur, avec l'extension Layrical.")} ${ficheFirefox()}.` : t("Il faut un ordinateur avec l'extension Layrical.")} ${t("Une fois lues là-bas, elles arrivent ici avec ton compte.")}` : t("Installe la dernière extension Layrical dans ce navigateur, puis réimporte.")}</p>${jamais.length ? `<p>${t("Pas encore lues :")} ${jamais.map(te).join(", ")}</p>` : ""}`;
function bilanVoies({ n, douteux, manque, fermee, nonLues }) {
  const p = [];
  if (n && !manque) p.push(t("Tes autres Voies ont été lues, reliques et eidolons compris."));
  if (douteux.length) p.push(`${t("Superposition inconnue, comptée S1 :")} ${[...new Set(douteux)].map(te).join(", ")}`);
  if (nonLues.length) {
    if (fermee) p.push(`${t("Pour lire toutes tes Voies, ouvre une fois cette page HoYoLAB dans ce navigateur, attends tes personnages, puis réimporte :")} <a href="https://act.hoyolab.com/sr/event/cultivation-tool/index.html?game_biz=hkrpg_global&hyl_auth_required=true&hyl_hide_status_bar=true&hyl_landscape=true&hyl_presentation_style=fullscreen&mode=fullscreen&win_mode=fullscreen&lang=${EN ? "en-us" : "fr-fr"}&bbs_theme=dark&bbs_theme_device=1#/tools/suggestion" target="_blank" rel="noopener">${t("Améliorations recommandées")}</a>`);
    if (manque) p.push(`${t("Voies non lues par le calculateur HoYoLAB :")} ${te(manque)}`);
    p.push(`${t("Pas lues cette fois :")} ${nonLues.map(te).join(", ")}`);
  }
  return p.length ? `<details class="plus"${douteux.length || manque || fermee ? " open" : ""}><summary>${t("Pionnier et March 7th")}</summary>${p.map((x) => `<p>${x}</p>`).join("")}</details>` : "";
}
/** Personnages nouveaux ou changés depuis le dernier import, avec ce qui a changé. */
function bilanChangements(bilan) {
  if (!bilan.size) return "";
  return `<details class="plus" open><summary>${t("Depuis ton dernier import")}</summary>${[...bilan].map(([nom, x]) => `<p><b>${te(nom)}</b> : ${x.nouveau ? t("nouveau personnage") : x.quoi.map((q) => t(q)).join(", ")}</p>`).join("")}</details>`;
}
let otes = []; // personnages supprimés pendant l'import en cours, pour « Annuler »
const bilanOtes = () => (otes.length ? `<p class="otes">${t(otes.length > 1 ? `${otes.length} personnages supprimés` : `${otes[0].nom} retiré de ton compte`)} <button class="lien" data-lz>${t("Annuler")}</button></p>` : "");
export async function lancerImport(c = ctx) {
  ctx = c;
  attente("Import en cours", "Lecture de tes personnages et de leur équipement.");
  let film = null; // l'écran où les personnages arrivent
  try {
    const avant = structuredClone(ctx.compte.personnages), bilan = new Map();
    const change = (p) => { const x = changement(avant, p); if (x) bilan.set(p.nom, x); return x; };
    otes = [];
    /** Gardé : la fiche est marquée, la question ne revient plus. */
    const choisir = (p, garder) => { if (garder) ctx.compte.enregistrerPerso({ ...p, garde: true }); else { otes.push(p); ctx.compte.supprimerPerso(p.id); } };
    const b = await importerHoyolab(ctx, (l) => {
      l.forEach(change);
      if (!encore()) return;
      film = arrivee(l, { change, choisir, manuels: enTrop(ctx.compte.personnages, l) });
    });
    // Lancé tout de suite : ni l'écran d'arrivée, ni « Passer », ni le bilan n'arrêtent la suite.
    const etoiles = importerEtoilesJeu(ctx.nuage, ctx.compte).then((r) => r.texte, (e) => `Étoiles non lues : ${e.message}`);
    const lisibles = voiesLisibles();
    if (lisibles) voiesEnFond(ctx, b.persos, b.sets, (p) => { change(p); const z = el("lchg"); if (z) z.innerHTML = bilanChangements(bilan); });
    await film;
    if (encore()) fini(b.n, `${bilanOtes()}<div id="lchg">${bilanChangements(bilan)}</div><p id="letoi" role="status">${t("Lecture de tes étoiles.")}</p>${lisibles ? `<div id="lvoi" role="status">${voiesEnCours() ? attenteVoies() : voies ? voies.html : `<p><b>${t("Tes autres Voies sont arrivées.")}</b></p>`}</div>` : sansLecture(voiesNonLues(ctx.compte.listePersos().filter((p) => p.nonLu), b.persos, []))}${b.inconnus.length ? `<p>${t("Statistiques inconnues, ignorées :")} ${esc(b.inconnus.join(", "))}</p>` : ""}`);
    etoiles.then((texte) => {
      const z = el("dlg").open && el("letoi");
      if (z) z.innerHTML = te(texte); else dit(texte);
      if (!ctx.occupe()) ctx.rafraichir();
    });
  } catch (e) { await film; if (encore()) { ouvre(`<h3>${t("L'import n'a pas marché")}</h3>${erreur(e.message)}${bilanOtes()}<button class="go" data-li>${t("Réessayer")}</button>`); } }
}
function fini(n, suite) {
  ouvre(`<h3>${t(`${n} personnages importés`)}</h3>${suite}<button class="go" data-lo style="margin-top:10px">${t("Choisir un étage")}</button>`, { apres: () => ctx.rafraichir() });
}
/** Formulaire « sans extension » : le joueur colle lui-même ses deux cookies, envoyés chiffrés dans son compte. */
function sansExtension() {
  const j = ctx.compte.data.joueur || {};
  const ch = (id, type, place, v = "") => `<input id="${id}" type="${type}" placeholder="${place}" aria-label="${place}" value="${esc(v)}" autocomplete="off" spellcheck="false">`;
  ouvre(`<h3>${t("Lier sans extension")}</h3><ol class="pts"><li>${t("Sur ordinateur, connecte-toi à www.hoyolab.com.")}</li><li>${t("Ouvre les outils de développement (Ctrl+Maj+I), onglet « Application » ou « Stockage », puis Cookies.")}</li><li>${t("Copie ltuid_v2 et ltoken_v2 dans les cases ci-dessous.")}</li></ol>${ch("luid", "text", "UID", j.uid || "")}${ch("ltu", "text", "ltuid_v2")}${ch("lto", "password", "ltoken_v2")}${erreur(vue.erreur)}<button class="go" data-ls style="margin-top:10px">${t("Lier")}</button><p>${t("Ils sont gardés chiffrés dans ton compte Layrical ; personne d'autre ne peut les lire.")}</p>`);
  vue.erreur = "";
}

/* ---------------------------------- UID ---------------------------------- */

function uid(v = "", er = "", secours = false) {
  ouvre(`<h3>${t("Importer par UID")}</h3><p>${t("Mets tes personnages dans la vitrine de ton profil en jeu, puis écris ton UID.")}</p><input id="uid" inputmode="numeric" aria-label="UID" placeholder="UID" value="${esc(v)}" ${er ? 'aria-invalid="true"' : ""}>${erreur(er)}<button class="go" data-lw style="margin-top:12px">${t("Importer")}</button>${secours ? `<details class="plus"><summary>${t("Autre méthode")}</summary><p><a href="${esc(CONFIG.mihomo(v))}" target="_blank" rel="noopener">${t("Ouvre cette page")}</a>, ${t("copie tout son texte et colle-le ici.")}</p><textarea id="uidt" rows="3" aria-label="${t("Texte copié")}"></textarea><button class="lien" data-lt>${t("Lire ce texte")}</button></details>` : ""}`);
  if (!secours) el("uid").focus();
}
function garder({ persos, joueur }) {
  const { compte } = ctx, date = maintenant();
  const liste = persos.map((p) => fusionImport(retrouver(compte.personnages, p), p, date));
  if (joueur && joueur.uid) compte.enregistrerJoueur(joueur);
  compte.enregistrerPersos(liste, `import UID (${liste.map((p) => p.nom).join(", ")})`);
  // Vitrine : une seule March 7th / Voie du Pionnier → les autres du groupe, au même niveau.
  chargerPersosJeu().then((jeu) => { const plus = aCompleter(compte.personnages, jeu); if (plus.length) compte.enregistrerPersos(plus, `persos liés (${plus.map((p) => p.nom).join(", ")})`); });
  fini(liste.length, `<p>${t("Ceux de ta vitrine. Pour avoir tout ton compte, lie HoYoLAB plus tard dans Compte.")}</p>`);
}
async function lireUid() {
  const v = el("uid").value.trim();
  if (!/^\d{9,10}$/.test(v)) return uid(v, "Un UID a 9 ou 10 chiffres. Il est affiché en bas à gauche de l'écran du jeu.");
  attente("Import en cours", "Lecture de tes personnages et de leur équipement.");
  try {
    const r = await importerUid(v);
    if (!encore()) return;
    if (!r.persos.length) return uid(v, "Vitrine vide ou privée. Ajoute des personnages dans ton profil en jeu, puis réessaie.");
    garder(r);
  } catch (e) { if (encore()) uid(v, e.bloque ? "Le service ne répond pas. Réessaie dans quelques minutes, ou utilise HoYoLAB." : e.message, !!e.bloque); }
}
export const parUid = (c) => { ctx = c; uid(((c.compte.data.joueur || {}).uid) || ""); };

/* ---------------------------------- cônes des vœux ---------------------------------- */

export function voeux(c, etat = "") {
  ctx = c;
  const v = c.compte.data.voeux || [], d = v.map((x) => x.time).filter(Boolean).sort();
  ouvre(`<h3>${t("Retrouver tous mes cônes")}</h3><p>${t("HoYoLAB ne donne que les cônes portés. Ton historique des vœux donne les autres.")}</p><div class="pas cla et"><div><i>1</i><p><b>${t("Sur PC, ouvre l'historique")}</b><span>${t("Dans le jeu : Vœux, puis Historique")}</span></p></div><div><i>2</i><p><b>${t("Copie la commande")}</b><span>${t("Colle-la dans PowerShell : elle trouve le lien, sans rien envoyer")}</span></p><div class="bts"><button data-lp>${t("Copier")}</button></div></div><div><i>3</i><p><b>${t("Reviens ici")}</b><span>${t("Le lien reste valable 24 h")}</span></p><div class="bts"><button data-lq>${t("Coller")}</button></div></div></div><input class="plq" id="lvx" type="url" placeholder="${t("Ou colle le lien ici")}" aria-label="${t("Lien de l'historique")}"><p id="lve" role="status">${etat || (v.length ? t(`${v.length} vœux gardés, du ${d[0].slice(0, 10)} au ${d[d.length - 1].slice(0, 10)}.`) : "")}</p><p>${t("Le jeu n'en montre que 6 mois : recommence tous les 5 mois. Les cônes de boutique s'ajoutent dans Personnages, Cônes.")}</p>`);
}

/* ---------------------------------- clics ---------------------------------- */

surClic((b, d) => {
  const { nuage } = ctx || {};
  const rate = (texte) => { vue.erreur = texte; redessiner(); };
  if ("lh" in d) lier(ctx);
  else if ("lu" in d) parUid(ctx);
  else if (d.lc) { retenir("srt.lier"); b.disabled = true; nuage.connecter(d.lc).catch((e) => rate(`Connexion impossible : ${e.message}`)); }
  else if ("ll" in d) navigator.clipboard.writeText(location.origin + location.pathname).then(() => { vue.copie = true; vue.erreur = ""; redessiner(); }, () => rate(`Copie impossible. Adresse : ${location.origin}${location.pathname}`));
  else if ("la" in d) navigator.clipboard.writeText(NAV.page).then(() => { retenir(ATTEND); b.textContent = t("Copié ✓"); bouge(b, SAUTE); }, () => { b.textContent = t("Copie impossible"); });
  else if (d.lpas) allerPas(d.lpas);
  else if ("lr" in d) { retenir("srt.ext"); location.reload(); }
  else if ("lins" in d) ouvreInstallation();
  else if ("lvo" in d) ouvre(`<h3>${t("Certaines Voies n'ont pas été lues")}</h3>${voies.html}<button class="go" data-li>${t("Réessayer")}</button>`);
  else if ("lverif" in d) {
    b.disabled = true; vue.verif = true;
    etatDuLien(true).then(() => { if (vue.hoyo && vue.hoyo.lie) return lancerImport(); rate(vue.erreur || "Rien reçu pour l'instant. Vérifie : même compte Discord ou Google, extension ajoutée, bouton « Lier » cliqué."); });
  } else if ("lx" in d) {
    vue.erreur = "";
    attente("Lier HoYoLAB", "Lecture de ta session HoYoLAB par l'extension…");
    nuage.jeton().then((jeton) => demanderExtension({ type: "lier", jeton, uid: (ctx.compte.data.joueur || {}).uid || "" })).then((r) => { if (!r.ok) throw new Error(r.erreur); vue.hoyo = { lie: true, ...r }; noterJoueur(r); lancerImport(); }).catch((e) => { ferme(); rate(e.message); });
  } else if ("lk" in d) sansExtension();
  else if ("ls" in d) {
    const v = (i) => el(i).value.trim();
    b.disabled = true;
    nuage.hoyolab({ action: "lier", uid: v("luid"), ltuid_v2: v("ltu"), ltoken_v2: v("lto") }).then((r) => { vue.hoyo = { lie: true, ...r }; noterJoueur(r); lancerImport(); }).catch((e) => { vue.erreur = `Lien impossible : ${e.message}`; sansExtension(); });
  } else if ("li" in d) lancerImport();
  else if ("lz" in d) { ctx.compte.enregistrerPersos(otes, "suppression annulée"); otes = []; b.closest(".otes").textContent = t("Suppression annulée."); }
  else if ("ld" in d) { nuage.hoyolab({ action: "delier" }).catch(() => {}).then(() => { vue.hoyo = null; lecture = null; ctx.compte.enregistrerJoueur({ hoyolab: false }); ferme(); ctx.rafraichir(); }); }
  else if ("lo" in d && b.closest("#dlg")) { ferme(); ctx.aller("mode-chaos"); }
  else if ("lpub" in d) {
    const u = el("lpu").value.trim(), z = el("lpr");
    if (!/^\d{9}$/.test(u)) z.textContent = "Écris un UID de 9 chiffres.";
    else { b.disabled = true; z.textContent = "Lecture…"; essaiPublic(u).then((x) => { z.textContent = x; b.disabled = false; }); }
  }
  else if ("lw" in d) lireUid();
  else if ("lt" in d) { try { garder(lireReponse(JSON.parse(el("uidt").value))); } catch { uid(el("uid").value, "Ce texte n'est pas lisible. Copie toute la page.", true); } }
  else if ("lp" in d) { navigator.clipboard.writeText(COMMANDE_PS).then(() => { b.textContent = t("Copié ✓"); bouge(b, SAUTE); }, () => { el("lvx").value = COMMANDE_PS; el("lvx").select(); }); }
  else if ("lq" in d) {
    const etat = (s) => { const x = el("lve"); if (x) x.textContent = t(s); };
    const lire = (texte) => { b.disabled = true; importerVoeux(ctx, texte, etat).catch((e) => etat(e.message)).finally(() => { b.disabled = false; }); };
    if (el("lvx").value.trim()) lire(el("lvx").value);
    else navigator.clipboard.readText().then(lire, () => { etat("Le navigateur bloque le presse-papiers : colle le lien dans la case, puis réessaie."); el("lvx").focus(); });
  } else return false;
  return true;
});
