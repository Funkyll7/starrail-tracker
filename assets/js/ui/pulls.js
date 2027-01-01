/**
 * pulls.js — page Pulls : les personnages en bannière ou annoncés (data/bannieres.json), et celui qui ferait le plus progresser le compte du joueur.
 * Le calcul (domain/calcul.js, chercherPulls) rejoue le compte sans puis avec chaque personnage absent. Il continue quand on change de page ;
 * son résultat reste dans ce navigateur.
 */
import { t, EN, LOCALE, empreinte, dictionnaire } from "../core/langue.js";
import { charger, ELEM_JEU, nomPerso } from "./base.js";
import { urlJeu, urlElement, idPerso } from "./images.js";
import { A, el, bouge, esc, te, nb, pct, img, ouvre, peindre, dit, surClic, surRetour } from "./coque.js";
import { styleVisage } from "./cadrages.js";
import { persosPourCalcul } from "./scenario.js";
import { equipesDuCompte, forcesMode } from "./simmode.js";
import { donneesCombat } from "./recherche.js";
import { chercherPulls, empreinteMoteur } from "../domain/calcul.js";
import { rollsDuCompte, classer, cleSaison, valeurPassee, equiperAvenir, provisoire } from "../domain/avenir.js";
import { guideDe } from "../domain/sim/builds.js";
import { personneDe } from "../domain/groupes.js";
import { signature as signaturePerso, meilleurPulls } from "../domain/compte.js";
import { role } from "../domain/roles.js";

const MODES = [["chaos", "Mémoire du Chaos"], ["fiction", "Pure fiction"], ["ombre", "Fantômes de l'apocalypse"], ["arbitrage", "Arbitre de l'instable"]];
const NOMS = Object.fromEntries(MODES), ETAGE = { chaos: 12, fiction: 4, ombre: 4 };
const CLE = "srt.pulls", METHODE = 4; // à augmenter quand le calcul change, pour ne pas mêler deux méthodes
let ctx = null, D = null, R = null, tache = null;
const V = { f: "tous", plus: false };

const serveur = (d) => new Date(`${d.replace(" ", "T")}+01:00`);
const portrait = (id) => urlJeu(`image/character_preview/${id}.png`);
const p100 = (v) => pct(Math.round(v * 100));
const nom = (id) => { const p = D.P[id], b = D.B.get(id); return te(p ? nomPerso(p) : b ? b.nom : id); };
const jour = (d) => new Date(d).toLocaleDateString(LOCALE, { day: "numeric", month: "long" });

/* ---------------------------------- données ---------------------------------- */

/** État d'un personnage aujourd'hui : en bannière, annoncé, révélé, permanent ou sans date. */
function dispo(id, now = Date.now()) {
  const b = D.B.get(id);
  if (b && !b.debut) return "beta";
  if (b && Date.parse(b.debut) > now) return "annonce";
  if (b && (!b.fin || now < Date.parse(b.fin))) return "ici";
  return D.permanents.has(id) ? "permanent" : (D.P[id] || {}).rarete === 4 ? "quatre" : "";
}
const MOTS = { ici: "En bannière", annonce: "Annoncé", beta: "Bêta", permanent: "Bannière permanente", quatre: "4★", "": "Pas de bannière" };
const puce = (id) => { const d = dispo(id); return `<i class="pud" data-d="${d}">${t(MOTS[d])}</i>`; };
function dates(id) {
  const b = D.B.get(id), d = dispo(id);
  if (d === "beta") return t("Montré par HoYoverse pour la 5.0. Date pas encore annoncée.");
  if (d === "annonce") return `${t("Du")} ${jour(b.debut)} ${t("au")} ${jour(b.fin)}`;
  if (d === "ici") return b.fin ? `${t("Jusqu'au")} ${jour(b.fin)}` : t("Sans date de fin");
  return t(MOTS[d]);
}

async function charge() {
  const [p, c, b, tier, ...m] = await Promise.all([charger("data/reference/persos.json"), charger("data/reference/cones.json"), charger("data/bannieres.json"), charger("data/tierlist/index.json").catch(() => undefined), ...MODES.map(([k]) => charger(`data/modes/${k}.json`)), dictionnaire("textes")]);
  D = { P: p.persos, C: Object.values(c.cones), B: new Map(b.liste.map((x) => [x.id, x])), permanents: new Set(b.permanents), maj: b.maj, suite: b.suite, tier, modes: Object.fromEntries(MODES.map(([k], i) => [k, m[i]])) };
}
/** Saison en cours d'un mode, ou la `apres`-ième à venir, à son étage le plus dur en difficulté normale. */
function combat(mode, apres = 0) {
  const l = D.modes[mode].slice().sort((a, b) => a.id - b.id), now = new Date(), arbitre = mode === "arbitrage";
  const i = arbitre ? l.length - 1 : l.findLastIndex((x) => x.dates && serveur(x.dates.debut) <= now), s = l[i + apres];
  if (!s) return null;
  const niv = arbitre ? { ...s.niveaux[0], cavaliers: s.niveaux.filter((n) => !n.boss) } : s.etages.find((x) => x.etage === ETAGE[mode]);
  return niv && { cle: cleSaison(mode, apres), mode, saison: s, niv, difficulte: "normal" };
}
const equiper = (options) => equiperAvenir(D.P, D.C, options);
/** Saison en cours de chaque mode d'abord (première réponse rapide), puis celles déjà connues. Les saisons passées ne sont pas rejouées (demande de Funkyll) : la tier list les remplace. */
const combats = () => Array.from({ length: 4 }, (_, apres) => MODES.map(([k]) => combat(k, apres))).flat().filter(Boolean);
/** Ce que le calcul simule, et ce qu'il ne peut pas encore simuler. La version vient de data/bannieres.json. */
function portee() {
  const { version, debut } = D.suite, l = combats(), dans = (k) => l.filter((c) => c.mode === k && c.saison.dates && serveur(c.saison.dates.fin) > serveur(debut)), liste = (x) => x.map(([, n]) => t(n)).join(", ");
  const sans = MODES.filter(([k]) => !dans(k).length), beta = MODES.filter(([k]) => dans(k).some((c) => c.saison.beta));
  return `<p class="q"><b>${t(`Simulé seulement jusqu'à la version ${version} du jeu.`)}</b> ${t("Le calcul joue la saison en cours de chaque mode et celles déjà connues. La tier list remplace les saisons passées.")}${sans.length ? ` ${t(`Pas encore de saison ${version} connue :`)} ${liste(sans)}.` : ""}${beta.length ? ` ${t("Saison tirée de la bêta, qui peut changer :")} ${liste(beta)}.` : ""}</p>`;
}
/** Personnages du jeu que le joueur n'a pas (ni une autre forme gratuite de l'un des siens), équipés comme les siens. */
function absents() {
  const miens = persosPourCalcul(ctx.compte), ids = new Set(Object.values(miens).map((p) => String(idPerso(p) || p.gameId))), personnes = new Set([...ids].map((gameId) => personneDe({ id: gameId, gameId })));
  const rolls = rollsDuCompte(miens, (p) => (guideDe(p) || {}).subs || ((guideDe(p) || {}).jeu || {}).subs || []);
  const rang = (p) => ({ ici: 0, annonce: 1, beta: 2 })[dispo(p.gameId)] ?? 3; // les bannières d'abord : leur réponse arrive la première
  const l = Object.values(equiper({ rolls })).filter((p) => Number(p.gameId) < 8000 && !ids.has(p.gameId) && !personnes.has(personneDe(p))).sort((a, b) => rang(a) - rang(b));
  return { miens, ids, rolls, nouveaux: Object.fromEntries(l.map((p) => [p.id, p])) };
}
const idSaison = (c) => `${c.mode}${c.saison.id}${c.saison.beta ? "b" : ""}`; // la vraie saison remplacera celle de la bêta
const cleModes = () => combats().map(idSaison).join();
/** Résultats encore bons : mêmes personnages, mêmes saisons. Un calcul arrêté reprend où il en était, et les autres personnages s'y ajoutent. */
const aJour = () => !!R && R.methode === METHODE && R.cle === cleModes() && R.sig === signature();
const aReprendre = () => aJour() && !R.fini;
/** Les personnages tels que le calcul les joue, sans leur date : la même sur tous les appareils, et après un import qui n'a rien changé. */
const signature = () => { const p = persosPourCalcul(ctx.compte); return empreinte(Object.keys(p).sort().map((id) => id + signaturePerso(p[id])).join()); };
const passer = (octets, flux) => new Response(new Blob([octets]).stream().pipeThrough(flux));
const compresser = async (x) => { let s = ""; for (const o of new Uint8Array(await passer(JSON.stringify(x), new CompressionStream("gzip")).arrayBuffer())) s += String.fromCharCode(o); return btoa(s); };
const decompresser = (s) => passer(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), new DecompressionStream("gzip")).json();
/** Le résultat de ce navigateur, ou celui d'un autre appareil du même compte Layrical s'il est meilleur. */
async function relire() {
  if (!R) try { const x = JSON.parse(localStorage.getItem(CLE) || "null"); if (x && x.parMode) R = x; } catch { /* rien de gardé */ }
  const c = ctx.compte.data.pulls;
  if (tache || !c || c === R || (R && c.date === R.date) || meilleurPulls(R, c) !== c) return;
  try { R = { ...c, z: undefined, ...(await decompresser(c.z)) }; } catch { /* illisible : on garde celui d'ici */ }
}
/** Met le résultat dans le compte : 590 Ko pour tous les personnages, 40 Ko une fois compressés. */
async function partager() {
  if (!R || R.methode !== METHODE) return;
  const { parMode, kits, rolls, ...tete } = R;
  try { ctx.compte.enregistrerPulls({ ...tete, z: await compresser({ parMode, kits, rolls }) }); ctx.nuage.planifier(); } catch { /* vieux navigateur : le résultat reste ici */ }
}

/* ---------------------------------- calcul ---------------------------------- */

/** Combats des équipes du compte, gardés dans le cache du navigateur : un nouveau calcul ne rejoue que ce qui a changé. `moteur` : empreinteMoteur ; un autre moteur vide ce cache. */
async function memoire(moteur) {
  const url = (cle) => `pulls/${moteur}/${cle}`;
  try { const c = await caches.open("pulls"); for (const r of await c.keys()) if (!r.url.includes(`/pulls/${moteur}/`)) await c.delete(r); } catch { /* sans cache : tout sera rejoué */ }
  return {
    lire: async (cle) => { try { const r = await (await caches.open("pulls")).match(url(cle)); return r ? await r.json() : null; } catch { return null; } },
    garder: async (cle, v) => { try { await (await caches.open("pulls")).put(url(cle), new Response(JSON.stringify(v))); } catch { /* sans cache : ils seront rejoués */ } },
  };
}

/** En bannière ou annoncé, et à tirer : un personnage offert viendra de toute façon. */
const aTirer = (id) => ["ici", "annonce"].includes(dispo(id)) && !(D.B.get(id) || {}).offert;

/** `large` : tous les personnages absents ; sinon ceux à tirer en ce moment. */
async function lancer(large) {
  const { miens, rolls, nouveaux: tous } = absents(), nouveaux = large ? tous : Object.fromEntries(Object.entries(tous).filter(([, p]) => aTirer(p.gameId))), sig = signature(), stop = new AbortController(), T = (tache = { part: 0, mode: "chaos", id: null, stop });
  const kits = Object.fromEntries(Object.values(nouveaux).map((p) => [p.id, p.gameId]));
  const garder = (parMode, fini) => { R = { methode: METHODE, large, sig, cle, saisons, date: Date.now(), rolls, kits, parMode, fini, n: Object.values(parMode).reduce((t, x) => t + Object.keys(x).length, 0) }; try { localStorage.setItem(CLE, JSON.stringify(R)); } catch { /* place insuffisante : gardé pour cette visite */ } };
  const cle = cleModes(), saisons = Object.fromEntries(combats().map((c) => [c.cle, idSaison(c)]));
  // Saison déjà calculée avec les mêmes personnages : gardée, même si elle a changé de place.
  const deja = R && R.methode === METHODE && R.sig === sig ? Object.fromEntries(Object.entries(saisons).flatMap(([c, s]) => { const avant = Object.keys(R.saisons || {}).find((x) => R.saisons[x] === s); return avant && R.parMode[avant] ? [[c, R.parMode[avant]]] : []; })) : {};
  const ecran = await (navigator.wakeLock ? navigator.wakeLock.request("screen").catch(() => null) : null); // téléphone : l'écran éteint arrête le calcul
  rendre(true);
  try {
    const [DATA, prydwen, synergies, parts] = await Promise.all([donneesCombat(ctx.compte, true), charger("data/reference/prydwen.json").catch(() => null), charger("data/modes/synergies.json").catch(() => null), charger("data/reference/parts.json").catch(() => ({}))]);
    const attaquants = Object.entries(miens).filter(([id, p]) => { const j = D.P[idPerso(p) || p.gameId]; return j && role({ id: p.kit || id, voie: j.voie }) === "attaquant"; }).map(([id]) => id);
    const modes = combats().map((c) => ({ ...c, forces: forcesMode(c.mode, prydwen), equipes: equipesDuCompte(ctx.compte, c.mode, c.saison.id) }));
    const parMode = await chercherPulls({ modes, personnages: miens, nouveaux, attaquants, DATA, synergies, equipesRef: (prydwen && prydwen.equipes) || {}, signal: stop.signal, deja, priorites: Object.keys(nouveaux).filter((x) => aTirer(kits[x])), memoire: await memoire(await empreinteMoteur([DATA, D.modes])), parts }, (p) => {
      Object.assign(T, p);
      if (T.part !== undefined) T.depuis ||= { part: T.part, a: Date.now() };
      if (p.fini) garder(p.parMode, false);
      if (A.page !== "pulls") return bandePulls();
      if (p.fini) rendre(true);
      else { const b = el("ec").querySelector(".bar i"), m = el("ec").querySelector("[data-avance]"); if (b) b.style.width = `${T.part * 100}%`; if (m) m.innerHTML = avance(); }
    });
    if (Object.keys(parMode).length) { garder(parMode, true); pret = true; }
    else dit("Il te faut au moins 8 personnages équipés pour ce calcul.");
  } catch (e) {
    if (e.name !== "AbortError") dit(`Calcul impossible : ${e.message}`);
  }
  if (ecran) ecran.release();
  tache = null;
  await partager(); // même arrêté en route : l'autre appareil reprend la suite
  bandePulls();
  if (A.page === "pulls") rendre(true);
}

/* ---------------------------------- écran ---------------------------------- */

/** Temps restant, d'après l'avancée depuis le lancement ; rien avant la première minute. */
function reste() {
  const { part, a } = tache.depuis || {}, fait = tache.part - part, ms = Date.now() - a;
  if (!(fait > 0.005) || ms < 60000) return t("Temps restant : estimation dans une minute.");
  const min = Math.max(1, Math.round((ms / fait) * (1 - tache.part) / 60000));
  return t(min < 60 ? `Encore environ ${min} min.` : `Encore environ ${Math.floor(min / 60)} h ${min % 60} min.`);
}
const avance = () => `<b>${p100(tache.part)}</b> ${t(NOMS[tache.mode])} ${tache.saison || ""}${tache.id ? ` · ${nom(absentsKits()[tache.id])}` : ` · ${t("tes équipes actuelles")}`}<br><small>${reste()}</small>`;
let pret = false; // calcul fini pendant que le joueur était sur une autre page
/** Bande au-dessus du menu, sur toutes les autres pages : avancement du calcul, puis résultat prêt. Un clic ramène ici. */
export function bandePulls(c = ctx) {
  const b = el("bnp"), avant = b.hidden;
  ctx = c;
  if (A.page === "pulls") pret = false;
  b.hidden = A.page === "pulls" || !(tache || pret);
  if (b.hidden) return;
  b.onclick = () => ctx.aller("pulls");
  b.innerHTML = tache ? `<span>${t("Calcul des pulls :")} ${p100(tache.part)}<small>${reste()}</small></span><b>${t("Voir")}</b><i style="width:${tache.part * 100}%"></i>`
    : `<span>${t("Calcul des pulls terminé")}<small>${t("Ton classement est prêt")}</small></span><b>${t("Voir")}</b>`;
  if (avant) bouge(b, [{ translate: "0 100%", opacity: 0 }, { translate: "0 0", opacity: 1 }]);
}
let kitsVus = null;
const absentsKits = () => (kitsVus ||= Object.fromEntries(Object.values(equiper({})).map((p) => [p.id, p.gameId])));

const grand = (id) => urlJeu(`image/character_portrait_hd/${id}.png`);
/** L'illustration cadrée sur le visage, quelle que soit la forme de la boîte. */
const visee = (id) => `<span class="vg" style="${styleVisage(id)}">${image(id, grand)}</span>`;
const image = (id, src) => (D.P[id] ? img(src(id)) : `<b class="ini">${esc(t(D.B.get(id).nom)[0])}</b>`);
const parDispo = (...d) => [...D.B.keys()].filter((id) => d.includes(dispo(id)));
/** Bannières limitées, la première à partir en tête ; le même jour : les retours, puis les personnages offerts, puis les nouveaux. */
const limitees = () => parDispo("ici", "annonce").map((id) => D.B.get(id)).filter((b) => b.fin)
  .sort((a, b) => Date.parse(a.fin) - Date.parse(b.fin) || (b.type === "retour") - (a.type === "retour") || !!b.offert - !!a.offert).map((b) => b.id);
const mot = (id, miens) => (dispo(id) === "beta" ? "Bientôt" : miens.has(id) ? "Tu l'as" : D.B.get(id).offert ? "Offerte" : dispo(id) === "annonce" ? "Annoncé" : "");
/** Les bannières limitées puis les personnages à venir : des panneaux à la file, qu'on fait glisser sur téléphone. */
const bannieres = (miens) => `<div class="bnr">${limitees().concat(parDispo("beta")).map((id) => { const m = mot(id, miens), b = dispo(id) === "beta"; return `<button data-pb="${id}"${b ? ' class="bie"' : ""}><span class="fo">${visee(id)}</span><span class="ti">${m ? `<em>${t(m)}</em>` : ""}<b>${nom(id)}</b><small>${b ? t("Version 5.0, bêta : tout peut changer") : dates(id)}</small></span></button>`; }).join("")}</div>`;
function sansFin(miens) {
  const l = parDispo("ici").filter((id) => !D.B.get(id).fin);
  return l.length ? `<h3>${t("Bannières sans date de fin")}</h3><div class="gal">${l.map((id) => `<button data-pb="${id}"><span class="im r5">${image(id, portrait)}</span><img class="el" src="${urlElement(ELEM_JEU[(D.P[id] || D.B.get(id)).element])}" alt=""><span class="no"><b>${nom(id)}</b>${miens.has(id) ? `<small>${t("Tu l'as")}</small>` : ""}</span></button>`).join("")}</div>` : "";
}

const equipes = (x) => Object.values(x.modes).filter((m) => m.g > 0).reduce((n, m) => n + m.noeuds.filter((q) => q.apres.some((y) => y === x.id)).length, 0);
/** « Améliore 3 équipes, de 12 % en moyenne » : une par une, même celles qu'il ne peut pas jouer en même temps. */
const aidees = (x) => { const l = x.aidees, m = l.length && p100(l.reduce((s, [v]) => s + v, 0) / l.length); return !l.length ? "" : t(l.length > 1 ? `Améliore ${l.length} équipes, de ${m} en moyenne` : `Améliore une équipe, de ${m}`); };
const points = (x) => nb(Math.round(x.note * 100));
/** Pourquoi : les équipes où il entre, puis celles qu'il améliore. */
function pourquoi(x) {
  const att = x.aidees.flatMap(([, eq]) => eq).slice(0, 3).map((id) => te((ctx.compte.personnages[id] || {}).nom || id)), n = equipes(x);
  return `${!x.g ? t(x.mesure ? "Pas de gain net dans les saisons en cours, mais utile dans une autre saison" : x.note ? "N'améliore aucune de tes équipes simulées : ses points viennent seulement de la tier list, ce n'est pas un gain mesuré" : "Pas de gain net dans tes meilleures équipes") : `${t(n > 1 ? `Dans ${n} de tes meilleures équipes` : "Dans une de tes meilleures équipes")}, ${t(`combats ${p100(x.g)} plus courts aujourd'hui`)}`}${x.aidees.length ? `. ${aidees(x)}${att.length ? ` (${att.join(", ")})` : ""}` : ""}`;
}
const ligne = (x, _, l) => { const id = R.kits[x.id]; return `<button data-pp="${x.id}"><b class="pla">${!x.note ? "–" : `${l.some((y) => y !== x && y.place === x.place) ? "=" : ""}${x.place}`}</b><span class="vn r${D.P[id].rarete}">${img(portrait(id), "", "", true)}</span><span><b>${nom(id)} ${puce(id)}</b><small>${pourquoi(x)}</small></span><strong>${points(x)}<small>${t("points")}${provisoire(x.id) ? `<br>${t("provisoire")}` : ""}</small></strong></button>`; };

const tirables = () => Object.keys(R.kits).filter((x) => aTirer(R.kits[x]));
const faits = () => { const p = tirables(); return classer(R.parMode, Object.keys(R.kits), p.length ? p : undefined, R.methode !== METHODE ? {} : Object.fromEntries(Object.entries(R.kits).map(([k, id]) => [k, valeurPassee(D.tier, id)]))).filter((x) => D.P[R.kits[x.id]]); };
/** Le classement en deux morceaux : les filtres (colonne de gauche sur ordinateur), puis le meilleur choix et la liste. */
function classement() {
  const tous = faits(), tenu = (x) => { const d = dispo(R.kits[x.id]); return V.f === "tous" || (V.f === "ici" ? d === "ici" : d === "annonce"); };
  const l = tous.filter(tenu), utiles = l.filter((x) => x.note), nuls = l.filter((x) => !x.note), choix = tous.find((x) => x.note && aTirer(R.kits[x.id]));
  const finies = R.fini || tirables().every((x) => Object.values(R.parMode).every((m) => m[x])); // toutes les bannières jouées : la réponse est là
  const exAequo = choix ? tous.filter((x) => x !== choix && x.place === choix.place && aTirer(R.kits[x.id])) : [];
  const tete = choix ? (() => { const id = R.kits[choix.id]; return `<button class="puh" data-pp="${choix.id}">${visee(id)}<span class="tx"><small>${t(finies ? "Le meilleur choix, parmi les bannières en cours et annoncées" : "Le meilleur pour l'instant : le calcul n'est pas fini")}</small><b>${nom(id)}</b><strong>${points(choix)} <small>${t("points")}</small></strong>${pourquoi(choix)}.${exAequo.length ? ` ${t("Presque à égalité :")} ${exAequo.map((x) => nom(R.kits[x.id])).join(", ")}.` : ""}<small>${dates(id)}</small></span></button>`; })()
    : !finies ? "" : `<p class="pun">${t("Aucun personnage en bannière ou annoncé n'améliore tes meilleures équipes. Garde tes sauts !")}</p>`;
  const vieux = R.sig !== signature(), ancien = R.methode !== METHODE;
  const n = tous.length ? Object.keys(tous[0].saisons).length : 0, N = Object.keys(R.parMode).length;
  const etat = R.fini ? "" : `<p class="q"><b>${t(finies ? "Pas encore fini." : "Classement provisoire.")}</b> ${t(finies ? `${tous.length} personnages sur ${Object.keys(R.kits).length}.` : n > 1 ? `${n} saisons calculées sur ${N} : l'ordre peut encore changer.` : `Une saison calculée sur ${N} : l'ordre peut encore changer.`)}</p>`;
  return [`<div class="flt"><nav class="cat c3" aria-label="${t("Filtrer")}">${[["tous", "Tous"], ["ici", "En bannière"], ["annonce", "Annoncés"]].map(([k, n]) => `<button data-pf="${k}" aria-pressed="${V.f === k}"><span>${t(n)}</span></button>`).join("")}</nav>
<p class="q">${t("Les points comptent le temps gagné par ton compte et par chaque équipe améliorée, dans la saison en cours et celles à venir, puis la valeur du personnage dans la tier list. Un = devant le numéro : à égalité, l'écart est trop petit pour les départager.")}</p>
<p class="q">${t(`Calcul du ${new Date(R.date).toLocaleDateString(LOCALE)}.`)} ${ancien ? `<b>${t("La méthode a changé depuis : relance le calcul.")}</b> ` : vieux ? `<b>${t("Tes personnages ont changé depuis : relance le calcul.")}</b> ` : ""}<button class="lien" data-pm>${t("Comment c'est calculé")}</button></p></div>`, `<div class="tt">${tete}${etat}</div>
<div class="lst2"><div class="pul">${utiles.map(ligne).join("") || `<p class="vid0">${t("Aucun ici n'améliore tes meilleures équipes.")}</p>`}</div>
${nuls.length ? `<details class="tlx"${V.plus ? " open" : ""}><summary>${t(`${nuls.length} personnages n'améliorent pas tes meilleures équipes, ou trop peu pour le dire`)}</summary><div class="pul">${nuls.map(ligne).join("")}</div></details>` : ""}</div>`];
}

function page() {
  const miens = new Set(ctx.compte.listePersos().map((p) => String(idPerso(p) || p.gameId))), vide = !miens.size;
  const action = tache ? `<div class="puc"><p data-avance aria-live="off">${avance()}</p><div class="bar"><i style="width:${tache.part * 100}%"></i></div><p class="q">${t("Tu peux changer de page, le calcul continue. Garde le site ouvert. Sur téléphone, garde l'écran allumé : le calcul se met en pause sinon.")}</p><button class="sec" data-ps>${t("Arrêter")}</button></div>`
    : vide ? `<button class="go" data-pi>${t("Importer mes personnages")}</button>`
      : `<button class="${R && !aReprendre() ? "sec" : "go"}" data-pl="${aReprendre() && R.large ? 1 : ""}">${t(aReprendre() ? "Reprendre le calcul" : R ? "Relancer le calcul" : "Calculer pour les bannières")}</button>${aJour() && R.fini && !R.large ? ` <button class="go" data-pl="1">${t("Calculer aussi les autres personnages")}</button>` : ""}`;
  const fait = R && !vide;
  const [filtres, liste] = fait ? classement() : ["", ""];
  return `<div class="arc apu"><header><button class="ret" data-na="base" aria-label="${t("Retour")}">‹</button><h2>${t("Pulls et personnages à venir")}</h2></header>
${bannieres(miens)}
<h3 class="put">${t("Qui améliore le plus ton compte ?")}</h3>
<div class="plg${tache || !fait || aReprendre() ? " act1" : ""}${fait ? "" : " neuf"}"><div><div class="act">${fait ? "" : `<p class="tli">${t("Le site rejoue tes combats sans puis avec chaque personnage que tu n'as pas, dans les 4 modes. Il compte aussi combien de tes équipes chacun améliorerait.")} ${vide ? "" : t("Les personnages en bannière d'abord, les autres si tu le demandes. Tu peux l'arrêter et le reprendre.")}</p>`}${vide ? "" : portee()}${action}</div>
${filtres}</div><div>${liste}</div></div>
${sansFin(miens)}
<p class="q">${t(`Bannières vérifiées le ${new Date(D.maj).toLocaleDateString(LOCALE)}, heures du serveur Europe.`)}</p></div>`;
}
function rendre(doux) {
  const x = doux ? el("ec").querySelector(".bnr")?.scrollLeft : 0;
  peindre({ html: page(), doux });
  if (x) el("ec").querySelector(".bnr").scrollLeft = x;
  const d = el("ec").querySelector(".tlx");
  if (d) d.ontoggle = () => { V.plus = d.open; };
}

export async function rendrePulls(c, doux = false) {
  ctx = c;
  await relire();
  if (!D) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try { await charge(); } catch { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-pr>${t("Réessayer")}</button></div>` }); }
    if (A.page !== "pulls") return;
  }
  rendre(doux);
}

/* ---------------------------------- fiches ---------------------------------- */

const haut = (id) => `<div class="tfi t-persos r${(D.P[id] || {}).rarete || 5}">${D.P[id] ? img(grand(id)) : ""}<div><h3>${nom(id)}</h3><p>${puce(id)}</p><p>${dates(id)}</p>${(D.B.get(id) || {}).offert ? `<p>${t(D.B.get(id).offert)}</p>` : ""}</div></div>`;
/** Une case du tableau des saisons : plus elle rapporte, plus elle est dorée. */
const caseSaison = (v, max) => `<td${v > 0 ? ` style="--i:${Math.round((v / max) * 60) + 8}%"` : ""}>${v === undefined ? "–" : nb(Math.round(v * 100))}</td>`;

const membre = (id, neuf) => { const p = ctx.compte.personnages[id], j = p ? idPerso(p) : R.kits[id], q = D.P[j]; return `<span${neuf ? ' class="moi"' : ""}>${img(portrait(j), "", `r${q ? q.rarete : 5}`)}${p ? te(p.nom) : nom(j)}</span>`; };
const memes = (q) => q.apres.slice().sort().join() === q.avant.slice().sort().join();
/** Avant → après, dans la mesure du mode : points (Fiction, Fantômes) ou cycles. Un calcul d'avant la 1.264.0 ne les a pas gardés : seul l'écart de temps est montré. */
function avantApres(mode, l) {
  if (!l.every((q) => q.rAvant)) return "";
  const pts = mode === "fiction" || mode === "ombre", s = (k) => l.reduce((n, q) => n + q[k].r, 0), a = s("rAvant"), b = s("rApres"), f = (v) => (pts ? nb(Math.round(v)) : v.toLocaleString(LOCALE, { maximumFractionDigits: 1 })), e = b - a;
  return `<span class="avp"><s>${f(a)}</s><b>${f(b)}</b> ${t(pts ? "points" : "cycles")} <i class="${(pts ? e > 0 : e < 0) ? "ok" : ""}">${e < 0 ? "−" : "+"}${f(Math.abs(e))}</i></span>`;
}
const ecart = (v) => (Math.abs(v) < 0.005 ? t("même vitesse") : t(v > 0 ? `${p100(v)} plus rapide` : `${p100(-v)} plus lent`));
/** Un mode de la saison en cours : d'abord le combat où il joue, puis ceux où les équipes ont seulement été réorganisées. */
function modeJoue(x, m, y) {
  const l = y.noeuds.map((q, k) => ({ ...q, k })).filter((q) => !memes(q)).sort((a, b) => b.apres.includes(x.id) - a.apres.includes(x.id) || a.k - b.k);
  if (!l.some((q) => q.apres.includes(x.id))) return "";
  return `<section class="pmd"><h4>${t(NOMS[m])}<small>${t("Tout le mode")} : ${avantApres(m, y.noeuds) || ecart(y.g)}</small></h4>${l.map((q) => { const la = q.apres.includes(x.id); return `<div class="pcb${la ? " la" : ""}"><p><b>${t(`Combat ${q.k + 1}`)}</b> ${la ? `${nom(R.kits[x.id])} ${t("joue ici")}` : t("équipes réorganisées")}<span>${avantApres(m, [q]) || ecart(1 - q.tApres / q.tAvant)}</span></p><div><small>${t("Aujourd'hui")}</small><div class="tle">${q.avant.map((i) => membre(i)).join("")}</div></div><div><small>${t("Après")}</small><div class="tle">${q.apres.map((i) => membre(i, i === x.id)).join("")}</div></div></div>`; }).join("")}</section>`;
}
function fiche(x) {
  const id = R.kits[x.id], g = Object.entries(x.modes), cols = 1 + Math.max(...Object.keys(x.saisons).map((k) => Number(k.split("+")[1] || 0))), ref = equiper({ rolls: R.rolls })[x.id];
  const aide = x.aide.slice(0, 6), joue = g.filter(([, y]) => y.g >= 0.005).map(([m, y]) => modeJoue(x, m, y)).join("");
  ouvre(`${haut(id)}
<p class="tlg"><b>${points(x)}</b> ${t("points")}</p>
${provisoire(x.id) ? `<p class="q"><b>${t("Gain provisoire.")}</b> ${t("Ses compétences viennent de la bêta et peuvent encore changer. Une partie de ses règles est encore approchée.")}</p>` : ""}<h4>${t("Points à chaque saison")}</h4><table class="tlt sai"><tr><th></th>${Array.from({ length: cols }, (_, i) => `<td>${t(["En cours", "Suivante"][i] || `Dans ${i} saisons`)}</td>`).join("")}</tr>${MODES.map(([m, n]) => `<tr><th>${t(n)}</th>${Array.from({ length: cols }, (_, i) => caseSaison(x.saisons[cleSaison(m, i)], Math.max(...Object.values(x.saisons), x.passe))).join("")}</tr>`).join("")}${R.methode !== METHODE ? "" : `<tr><th>${t("Saisons passées, d'après la tier list")}</th>${caseSaison(x.passe, Math.max(...Object.values(x.saisons), x.passe)).replace("<td", `<td colspan="${cols}"`)}</tr>`}</table>
${R.methode !== METHODE ? `<p class="q"><b>${t("La méthode a changé depuis : relance le calcul.")}</b></p>` : portee()}
<p class="q">${x.g ? t(`Aujourd'hui, tes combats seraient ${p100(x.g)} plus courts en moyenne.`) : t("Pas de gain net dans les saisons en cours.")}</p>
${aide.length ? `<h4>${t("Tes attaquants aidés")}</h4><p class="q">${aidees(x)}. ${t("Leur meilleure équipe avec ce personnage, comparée à leur meilleure équipe actuelle, dans le mode où il les aide le plus. Il ne peut jouer que dans une équipe à la fois.")}</p><div class="tlb">${aide.map(([a, v]) => `<div><small>${te((ctx.compte.personnages[a] || {}).nom || a)}</small><i style="--v:${Math.round(v * 100)}%"></i><b>+${p100(v)}</b></div>`).join("")}</div>` : ""}
${joue ? `<h4>${t("Ses combats, saisons en cours")}</h4>${g.some(([, y]) => y.noeuds.some((q) => !q.rAvant)) ? `<p class="q">${t("Ce calcul n'a gardé que l'écart de vitesse. Les cycles et les points s'afficheront au prochain calcul.")}</p>` : ""}${joue}` : ""}
<h4>${t("Équipement supposé")}</h4><p>${t(`Niveau 80, ${D.P[id].rarete === 4 ? "E6" : "E0"}, sans son cône signature : ${te(ref.cone.nom)} (S${ref.cone.s}). Des reliques aussi bonnes que les tiennes.`)}</p>`, { large: true });
}
function ficheBanniere(id) {
  const b = D.B.get(id), k = R && Object.keys(R.kits).find((x) => R.kits[x] === id);
  const x = k && faits().find((y) => y.id === k);
  if (x) return fiche(x);
  const miens = ctx.compte.listePersos().some((p) => String(idPerso(p) || p.gameId) === id);
  ouvre(`${haut(id)}<p>${miens ? t("Tu as déjà ce personnage.") : b.type === "beta" ? id === "8011" ? t("Tout le monde l'aura : cette Voie du Pionnier est gratuite.") : t("Lance le calcul pour voir son gain, provisoire tant que la bêta dure.") : t("Lance le calcul pour savoir ce qu'il apporte à ton compte.")}</p><p class="q"><a href="${esc(b.source)}" target="_blank" rel="noopener">${t("Source")}</a></p>`);
}
function methode() {
  ouvre(`<h3>${t("Comment c'est calculé")}</h3><ul class="tlm">
<li><b>${t("Ton compte d'abord.")}</b> ${t("Le site cherche tes meilleures équipes dans chaque mode, à l'étage le plus dur en difficulté normale, avec ton équipement réel.")}</li>
<li><b>${t("Puis avec un personnage de plus.")}</b> ${t("Il prend chaque place de tes bonnes équipes, passe dans l'équipe de chacun de tes 12 meilleurs attaquants et joue aussi dans ses équipes les plus connues. Les autres places sont ensuite réglées autour de lui.")}</li>
<li><b>${t("Tes équipes sont refaites en entier.")}</b> ${t("Personne ne joue deux fois. Si le nouveau libère un bon soutien pour une autre équipe, cela compte aussi.")}</li>
<li><b>${t("Des combats neufs départagent.")}</b> ${t("Les deux versions de ton compte jouent les mêmes combats, en auto-combat. Le temps gagné par ton compte donne les premiers points : 1 % de temps en moins, 1 point.")}</li>
<li><b>${t("Chaque équipe améliorée compte.")}</b> ${t("Le même calcul est fait pour chacun de tes 12 meilleurs attaquants, équipe par équipe. Un personnage utile à trois équipes différentes marque donc des points trois fois. Un attaquant ne compte que dans le combat où il jouerait vraiment. Deux attaquants de la même équipe ne comptent qu'une fois. Ce gain compte pour la part des dégâts que fait le reste de l'équipe : aider, c'est renforcer les autres, pas frapper à leur place.")}</li>
<li><b>${t(`Jusqu'à la version ${D.suite.version}, pas plus loin.`)}</b> ${t("Le calcul joue la saison en cours de chaque mode et celles déjà connues, pas les anciennes.")}</li>
<li><b>${t("La tier list remplace les saisons passées.")}</b> ${t("Un personnage fort seulement contre les ennemis du moment perd des points. Sa valeur dans les tier lists précédentes compte comme trois saisons par mode. Elle répartit autrement les points de ton compte, sans en ajouter. Un personnage absent de la tier list reçoit la moyenne.")}</li>
<li><b>${t("Une prévision vérifiée.")}</b> ${t("Sur 16 comptes tirés au sort, rejoués pendant un an, ce classement prévoit la suite aussi bien que l'ancien calcul sur quatre saisons. Il annonce une partie de l'utilité, pas toute. L'essai reste petit, avec tous les personnages en E0.")}</li>
<li><b>${t("Aucun bonus de rôle.")}</b> ${t("Attaquants, soutiens et soigneurs suivent la même règle. Un soutien à 0 n'est pas mauvais : à E0, il ne fait pas mieux que ceux que tu as déjà. Dans nos essais sur un an, l'écart moyen entre les rôles reste sous un point.")}</li>
<li><b>${t("Un équipement comme le tien.")}</b> ${t(`Niveau 80, E0 pour un 5★ et E6 pour un 4★, un cône facile à avoir, et des reliques de la qualité des tiennes.${R ? ` Ici : ${R.rolls} améliorations utiles.` : ""}`)}</li>
<li><b>${t("Ce que le calcul ne dit pas.")}</b> ${t("Un seul personnage est ajouté à la fois, sans son cône signature. Les personnages qui sortiront plus tard ne sont pas connus : c'est une prévision, pas une certitude.")}</li></ul>`, { large: true });
}

surRetour(() => { if (A.page !== "pulls" || A.pc) return false; el("ec").querySelector(".ret").click(); return true; });
surClic((b, d) => {
  if (A.page !== "pulls") return false;
  if ("pl" in d) { if (!tache) { if (!d.pl && aJour() && R.fini) R = null; lancer(!!d.pl); } }
  else if ("ps" in d) tache && tache.stop.abort();
  else if ("pi" in d) ctx.aller("reglages");
  else if ("pr" in d) rendrePulls(ctx);
  else if ("pm" in d) methode();
  else if (d.pf) { V.f = d.pf; rendre(true); }
  else if (d.pp) fiche(faits().find((x) => x.id === d.pp));
  else if (d.pb) ficheBanniere(d.pb);
  else return false;
  return true;
});
