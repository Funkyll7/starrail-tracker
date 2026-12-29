/**
 * liaison.js — faire venir son compte de jeu : choix HoYoLAB / UID, lien HoYoLAB en trois étapes, import, historique des vœux.
 * Tout se passe dans la feuille (coque.js). Les cookies ne passent que par l'extension, ou par le formulaire « sans extension ».
 */
import { t } from "../core/langue.js";
import { CONFIG } from "../config.js";
import { el, esc, te, bouge, SAUTE, ouvre, ferme, surClic, img, dit } from "./coque.js";
import { importerEtoilesJeu, demanderExtension, telechargerExtension } from "./reglages.js";
import { arrivee } from "./arrivee.js";
import { urlPerso } from "./images.js";
import { changement, enTrop } from "../domain/arrivee.js";
import { importerVoeux, COMMANDE_PS } from "./hoyolab.js";
import { fournisseursActifs } from "../domain/nuage.js";
import { convertirHoyolab, importerDansCompte, voiesNouvelles, fichesDesVoies, memeCompte, voiesNonLues, VOIES } from "../domain/hoyolab.js";
import { importerUid, lireReponse, retrouver, fusionImport } from "../domain/mihomo.js";
import { chargerPersosJeu, aCompleter, idGroupe } from "../domain/groupes.js";
import { maintenant } from "../core/dom.js";
import { comparerVersions } from "../core/maj.js";

let ctx = null;
const vue = { hoyo: null, copie: false, verif: false, erreur: "", google: false };
const erreur = (s) => (s ? `<p class="er" role="alert">${te(s)}</p>` : "");
const mobile = () => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const extension = () => document.documentElement.dataset.layricalExt || null;
/** Attente dans la feuille ; rendue inutile si le joueur la ferme. */
const attente = (titre, texte) => ouvre(`<h3>${t(titre)}</h3><p>${t(texte)}</p><div class="bar" style="background:#ddd7ca"><i class="ind"></i></div>`, { annule: true });
const encore = () => el("dlg").open && !!el("dlg").querySelector(".ind");

export function importer(c) {
  ctx = c;
  ouvre(`<h3>${t("Importer mes personnages")}</h3><div class="pas cla"><button data-lh><i>›</i><p><b>HoYoLAB</b><span>${t("Tout ton compte : personnages, équipement, étoiles")}</span></p></button><button data-lu><i>›</i><p><b>UID</b><span>${t("Les personnages de ta vitrine en jeu, sans te connecter")}</span></p></button></div>`);
}

/* ---------------------------------- HoYoLAB ---------------------------------- */

const relier = () => { try { sessionStorage.setItem("srt.lier", "1"); } catch { /* rien */ } };
/** Retour de Discord ou de Google : on rouvre la fenêtre là où elle en était. */
export function reprendreLien(c) {
  try { if (!sessionStorage.getItem("srt.lier")) return; sessionStorage.removeItem("srt.lier"); } catch { return; }
  if (c.nuage.configure) lier(c);
}
export async function lier(c, garde = false) {
  ctx = c;
  const { nuage } = ctx;
  if (nuage.configure && !vue.hoyo) {
    if (!garde) attente("Lier HoYoLAB", "Vérification du lien…");
    try { vue.hoyo = await nuage.hoyolab({ action: "etat" }); } catch (e) { vue.hoyo = null; vue.erreur = `Service HoYoLAB indisponible : ${e.message}`; }
    if (!garde && !encore()) return;
  }
  if (vue.hoyo && vue.hoyo.lie) { noterJoueur(vue.hoyo); return lie(); }
  if (!vue.google) fournisseursActifs().then((l) => { if (l.includes("google") && !vue.google) { vue.google = true; if (el("dlg").querySelector("[data-lc]")) lier(ctx, true); } });
  const ext = extension(), tel = mobile() && !ext, n = !nuage.configure ? 0 : tel ? (vue.copie ? 2 : 1) : ext ? 2 : 1;
  const bouton = (k, x, i) => (i > n ? `<button disabled>${x}</button>` : `<button data-${k}>${x}</button>`);
  const pas = [
    [t("Connecte-toi à Layrical"), t("Avec Discord ou Google"), n > 0 ? "" : `<button data-lc="discord">Discord</button>${vue.google ? `<button data-lc="google">Google</button>` : ""}`],
    [t("Ajoute l'extension Layrical"), tel ? (vue.copie ? t("Lien copié. Colle-le dans le navigateur de ton ordinateur et connecte-toi avec le même compte.") : t("Ouvre Layrical sur ton ordinateur, une seule fois.")) : t("Une seule fois. Ton téléphone sera lié aussi."), n > 1 && !tel ? "" : bouton(tel ? "ll" : "le", tel ? (vue.copie ? t("Recopier") : t("Copier le lien")) : t("Obtenir"), 1)],
    [t("Lie ton compte"), tel ? t("Toujours sur ordinateur, puis reviens ici.") : t("Connecte-toi sur hoyolab.com dans ce navigateur, puis reviens ici."), tel ? bouton("lverif", vue.verif ? t("Revérifier") : t("C'est fait"), 2) : bouton("lx", t("Lier"), 2)],
  ];
  ouvre(`<h3>${t("Lier HoYoLAB")}</h3><div class="pas cla et">${pas.map((x, i) => `<div class="${tel && n > 1 && i ? "bas" : ""}"><i>${i < n && !(tel && i === 1) ? "✓" : i + 1}</i><p><b>${x[0]}</b><span>${x[1]}</span></p>${x[2] ? `<div class="bts">${x[2]}</div>` : ""}</div>`).join("")}</div>${erreur(vue.erreur)}
<button class="lien" style="width:100%" data-lu>${mobile() ? t("Pas d'ordinateur ? Utilise ton UID") : t("Utiliser plutôt mon UID")}</button>${n > 0 && !mobile() ? `<button class="lien" style="width:100%" data-lk>${t("Lier sans extension")}</button>` : ""}`, { garde });
  vue.erreur = "";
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
/** Une lecture du calculateur HoYoLAB : par le serveur (sans extension, sur tout appareil), sinon par l'extension. */
async function calculateur(demande, nuage) {
  if (nuage) return (await nuage.hoyolab({ action: "calculateur", ...demande })).data;
  const r = await demanderExtension({ type: "calculateur", ...demande });
  if (!r.ok) throw new Error(r.erreur);
  return r.json;
}
async function reliquesPortees(perso, equipe, nuage) {
  const limite = Date.now() + 90e3;
  for (let job; Date.now() < limite; await new Promise((r) => setTimeout(r, 2000))) {
    const d = await calculateur({ quoi: "reliques", perso, equipe, job }, nuage);
    if (d.job_status === "JobStatusFinished") return d;
    if (["JobStatusFailed", "JobStatusCanceled"].includes(d.job_status)) break;
    job = d.job_id;
  }
  throw new Error("analyse HoYoLAB non terminée");
}
/**
 * Voies du Pionnier et March 7th non actives, lues d'un coup dans le calculateur HoYoLAB (par le serveur, sinon par l'extension 1.3.0). Une Voie en échec n'arrête pas les
 * autres. Rend { lues: [ids], douteux: [cônes], manque: raison, vieille: extension absente ou trop ancienne, serveur: Voies lues sans extension, refus: raison du serveur }.
 */
async function lireVoies({ compte, nuage }, persos, sets, suivi) {
  const actives = persos.map((p) => String(idGroupe(p.gameId))), reste = VOIES.filter((v) => !actives.includes(v));
  const lues = [], erreurs = new Set();
  let serveur = nuage, refus = "";
  try {
    let liste = await calculateur({ quoi: "liste" }, serveur).catch((e) => { refus = e.message; return {}; });
    if (!liste.is_login) {
      serveur = null;
      // « Action inconnue. » : fonction Supabase pas encore redéployée, rien à dire au joueur.
      refus = refus === "Action inconnue." ? "" : refus || "connexion refusée par le calculateur";
      if (!extension() || comparerVersions(extension(), "1.3.0") < 0) return { lues: [], douteux: [], manque: "", vieille: true, refus };
      liste = await calculateur({ quoi: "liste" });
    }
    const { avatars, is_login } = liste;
    if (!is_login) throw new Error("connecte-toi sur www.hoyolab.com dans ce navigateur, puis réimporte");
    if (!memeCompte(avatars, persos)) throw new Error("ce navigateur est connecté à un autre compte HoYoLAB que celui lié à Layrical");
    const eues = avatars.filter((a) => a.is_own).map((a) => String(a.item_id)), aLire = eues.filter((i) => reste.includes(String(idGroupe(i)))); // la Pionnière a des identifiants pairs
    const equipe = eues.filter((i) => !VOIES.includes(String(idGroupe(i)))).slice(0, 3);
    suivi.voies?.(aLire);
    const lire = async (perso) => {
      const [detail, analyse] = await Promise.all([calculateur({ quoi: "detail", perso }, serveur), reliquesPortees(perso, equipe, serveur)]);
      const f = fichesDesVoies(compte.personnages, [{ detail, analyse }], sets, maintenant());
      compte.enregistrerPersos(f.fiches, `import HoYoLAB, Voie (${f.fiches.map((x) => x.nom).join(", ")})`);
      lues.push({ id: idGroupe(perso), douteux: f.douteux });
      const p = encore() && el("dlg").querySelector("p");
      if (p) p.textContent = t(`Lecture des autres Voies : ${lues.length} sur ${aLire.length}`);
      suivi.voie?.(perso, f.fiches[0]);
    };
    // Toutes en même temps ; celles que HoYoLAB refuse sont redemandées ensuite, une par une.
    const refusees = (await Promise.all(aLire.map((perso) => lire(perso).then(() => null, () => perso)))).filter(Boolean);
    for (const perso of refusees) await lire(perso).catch((e) => { erreurs.add(e.message); suivi.voie?.(perso, false); });
  } catch (e) { erreurs.add(e.message); }
  return { lues: lues.map((x) => x.id), douteux: lues.flatMap((x) => x.douteux), manque: [...erreurs].join(" ; "), vieille: false, serveur: Boolean(serveur), refus };
}
/** Import HoYoLAB : persos, Voies puis étoiles. Rend le bilan. `suivi` : { persos(liste), voies(ids à lire), voie(id, fiche lue ou false) }, appelés au fil de l'import. */
export async function importerHoyolab(c, suivi = {}) {
  const { nuage, compte } = c;
  const [r, sets] = await Promise.all([nuage.hoyolab({ action: "lire", quoi: "persos" }), fetch("data/reference/sets.json").then((x) => x.json()).then((x) => x.sets || {})]);
  const { persos, inconnus } = convertirHoyolab(r.data, sets);
  // Trace courte (noms de champs seulement, aucun identifiant) : montre dans un export ce que HoYoLAB donne pour les eidolons d'Achéron, Ex compris.
  const ach = ((r.data && r.data.avatar_list) || []).find((a) => Number(a.id) === 1308);
  if (ach) (compte.data.jeuLu ||= {}).eidolons = { champs: Object.keys(ach), rank: ach.rank ?? null, ...Object.fromEntries(["ranks", "ex_ranks"].map((k) => [k, (ach[k] || []).map((e) => ({ champs: Object.keys(e), pos: e.pos ?? null, ouvert: e.is_unlocked ?? null }))])) };
  const n = importerDansCompte(compte, persos);
  suivi.persos?.(persos);
  // HoYoLAB ne renvoie qu'une March 7th et une Voie du Pionnier : les autres du groupe, au même niveau.
  const plus = aCompleter(compte.personnages, await chargerPersosJeu());
  if (plus.length) compte.enregistrerPersos(plus, `persos liés (${plus.map((p) => p.nom).join(", ")})`);
  const calc = await lireVoies(c, persos, sets, suivi);
  let etoiles = "";
  try { etoiles = (await importerEtoilesJeu(nuage, compte)).texte; } catch (e) { etoiles = `Étoiles non lues : ${e.message}`; }
  return { trop: enTrop(compte.personnages, persos), n: n + calc.lues.length, inconnus, etoiles, calc, nonLues: voiesNonLues(compte.listePersos(), persos, calc.lues) };
}
/**
 * À l'ouverture du site et au retour sur l'onglet, compte HoYoLAB lié : relève en silence la Voie active du Pionnier et de March 7th.
 * Chaque Voie jouée finit ainsi dans le compte, sans import à la main ; celles déjà lues restent. Rien d'autre n'est modifié.
 */
const ENTRE_RELEVES = 30 * 60e3;
let relevee = 0;
export async function releverVoie({ nuage, compte }) {
  const j = compte.data.joueur || {};
  if (!nuage.configure || !nuage.user || !j.hoyolab || Date.now() - relevee < ENTRE_RELEVES) return 0;
  relevee = Date.now();
  const [r, sets] = await Promise.all([nuage.hoyolab({ action: "lire", quoi: "persos" }), fetch("data/reference/sets.json").then((x) => x.json()).then((x) => x.sets || {})])
    .catch((e) => { relevee = 0; throw e; }); // panne : nouvel essai au prochain retour sur l'onglet
  const fiches = voiesNouvelles(compte.personnages, convertirHoyolab(r.data, sets).persos, maintenant());
  if (fiches.length) compte.enregistrerPersos(fiches, `import HoYoLAB, Voie active (${fiches.map((p) => p.nom).join(", ")})`);
  return fiches.length;
}
function bilanVoies({ calc, nonLues }) {
  const p = [];
  if (calc.lues.length) p.push(t(calc.serveur ? "Tes autres Voies ont été lues sans extension, reliques et eidolons compris." : "Tes autres Voies ont été lues, reliques et eidolons compris."));
  if (calc.refus) p.push(`${t("Lecture sans extension impossible :")} ${te(calc.refus)}`);
  if (calc.douteux.length) p.push(`${t("Superposition inconnue, comptée S1 :")} ${[...new Set(calc.douteux)].map(te).join(", ")}`);
  if (nonLues.length) {
    if (calc.vieille) p.push(t("Pour lire toutes tes Voies d'un coup, installe la dernière extension Layrical sur ordinateur (1.3.0), puis réimporte. Sinon, le site relève la Voie active à chaque visite."));
    if (calc.manque) p.push(`${t("Voies non lues par le calculateur HoYoLAB :")} ${te(calc.manque)}`);
    p.push(`${t("Pas lues cette fois :")} ${nonLues.map(te).join(", ")}`);
  }
  return p.length ? `<details class="plus"${calc.douteux.length || calc.manque || calc.refus ? " open" : ""}><summary>${t("Pionnier et March 7th")}</summary>${p.map((x) => `<p>${x}</p>`).join("")}</details>` : "";
}
/** Personnages nouveaux ou changés depuis le dernier import, avec ce qui a changé. */
function bilanChangements(bilan) {
  if (!bilan.size) return "";
  return `<details class="plus" open><summary>${t("Depuis ton dernier import")}</summary>${[...bilan].map(([nom, x]) => `<p><b>${te(nom)}</b> : ${x.nouveau ? t("nouveau personnage") : x.quoi.map((q) => t(q)).join(", ")}</p>`).join("")}</details>`;
}
/** Personnages ajoutés à la main que HoYoLAB ne connaît pas : le joueur touche ceux à retirer (rien de coché d'avance). */
const choixEnTrop = (l) => (l.length ? `<div class="trop"><p><b>${t("Ces personnages ne sont pas sur ton compte HoYoLAB")}</b><br>${t("Ajoutés à la main ou par erreur ? Touche ceux à supprimer.")}</p><div class="gri">${l.map((p) => `<button data-lz="${esc(p.id)}" aria-pressed="false">${img(urlPerso(p, "icon") || "", "", `im r${p.rarete === 4 ? 4 : 5}`)}<span>${te(p.nom)}</span></button>`).join("")}</div><button class="go" data-lzs disabled>${t("Supprimer")}</button><button class="lien" data-lzg>${t("Tout garder")}</button></div>` : "");
/** `garder` : ne plus proposer ces fiches ; sinon retire celles choisies (annulable), et garde les autres. */
function trancher(garder) {
  const z = el("dlg").querySelector(".trop"), { compte } = ctx;
  const fiche = (b) => compte.personnages[b.dataset.lz], b = [...z.querySelectorAll("[data-lz]")];
  const choisis = garder ? [] : b.filter((x) => x.getAttribute("aria-pressed") === "true").map(fiche).filter(Boolean);
  const gardes = b.map(fiche).filter((p) => p && !choisis.includes(p));
  if (gardes.length) compte.enregistrerPersos(gardes.map((p) => ({ ...p, garde: true })), "personnages ajoutés à la main, gardés");
  for (const p of choisis) compte.supprimerPerso(p.id);
  z.remove();
  if (choisis.length) dit(choisis.length > 1 ? `${choisis.length} personnages supprimés` : `${choisis[0].nom} retiré de ton compte`, () => { compte.enregistrerPersos(choisis, "suppression annulée"); ctx.rafraichir(); });
}
async function lancerImport() {
  attente("Import en cours", "Lecture de tes personnages et de leur équipement.");
  try {
    let film = null; // les personnages arrivent à l'écran pendant que HoYoLAB rend les Voies
    const avant = structuredClone(ctx.compte.personnages), bilan = new Map();
    const change = (p) => { const x = changement(avant, p); if (x) bilan.set(p.nom, x); return x; };
    const b = await importerHoyolab(ctx, { persos: (l) => { l.forEach(change); if (encore()) film = arrivee(l, change); }, voies: (l) => film?.voies(l), voie: (id, p) => film?.voie(id, p && { change: change(p) }) }).finally(() => film?.fini());
    if (encore()) fini(b.n, `${choixEnTrop(b.trop)}${bilanChangements(bilan)}<p>${te(b.etoiles)}</p>${bilanVoies(b)}${b.inconnus.length ? `<p>${t("Statistiques inconnues, ignorées :")} ${esc(b.inconnus.join(", "))}</p>` : ""}`);
  } catch (e) { if (encore()) { ouvre(`<h3>${t("L'import n'a pas marché")}</h3>${erreur(e.message)}<button class="go" data-li>${t("Réessayer")}</button>`); } }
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
  if ("lh" in d) { vue.hoyo = null; lier(ctx); }
  else if ("lu" in d) parUid(ctx);
  else if (d.lc) { relier(); b.disabled = true; nuage.connecter(d.lc).catch((e) => { vue.erreur = `Connexion impossible : ${e.message}`; lier(ctx, true); }); }
  else if ("ll" in d) { const f = () => { vue.copie = true; lier(ctx, true); bouge(el("dlg").querySelectorAll(".pas i")[1], SAUTE); }; navigator.clipboard.writeText(location.origin + location.pathname).then(f, () => { vue.erreur = `Copie impossible. Adresse : ${location.origin}${location.pathname}`; lier(ctx, true); }); }
  else if ("le" in d) { ferme(); telechargerExtension(); }
  else if ("lverif" in d) { vue.hoyo = null; vue.verif = true; b.disabled = true; vue.erreur = "Rien reçu pour l'instant. Vérifie : même compte Discord ou Google, extension ajoutée, bouton « Lier » cliqué."; lier(ctx, true); }
  else if ("lx" in d) {
    attente("Lier HoYoLAB", "Lecture de ta session HoYoLAB par l'extension…");
    nuage.jeton().then((jeton) => demanderExtension({ type: "lier", jeton, uid: (ctx.compte.data.joueur || {}).uid || "" })).then((r) => { if (!r.ok) throw new Error(r.erreur); vue.hoyo = { lie: true, ...r }; noterJoueur(r); lancerImport(); }).catch((e) => { vue.erreur = e.message; lier(ctx, true); });
  } else if ("lk" in d) sansExtension();
  else if ("ls" in d) {
    const v = (i) => el(i).value.trim();
    b.disabled = true;
    nuage.hoyolab({ action: "lier", uid: v("luid"), ltuid_v2: v("ltu"), ltoken_v2: v("lto") }).then((r) => { vue.hoyo = { lie: true, ...r }; noterJoueur(r); lancerImport(); }).catch((e) => { vue.erreur = `Lien impossible : ${e.message}`; sansExtension(); });
  } else if ("li" in d) lancerImport();
  else if (d.lz) {
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    const n = document.querySelectorAll('.trop [aria-pressed="true"]').length, s = document.querySelector("[data-lzs]");
    s.disabled = !n;
    s.textContent = n ? t(`Supprimer (${n})`) : t("Supprimer");
  } else if ("lzs" in d || "lzg" in d) trancher("lzg" in d);
  else if ("ld" in d) { nuage.hoyolab({ action: "delier" }).catch(() => {}).then(() => { vue.hoyo = null; ctx.compte.enregistrerJoueur({ hoyolab: false }); ferme(); ctx.rafraichir(); }); }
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
