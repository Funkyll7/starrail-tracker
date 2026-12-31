/**
 * pulls.js — page Pulls : les personnages en bannière ou annoncés (data/bannieres.json), et celui qui ferait le plus progresser le compte du joueur.
 * Le calcul (domain/calcul.js, chercherPulls) rejoue le compte sans puis avec chaque personnage absent. Il continue quand on change de page ;
 * son résultat reste dans ce navigateur.
 */
import { t, EN, LOCALE, empreinte, dictionnaire } from "../core/langue.js";
import { charger, ELEM_JEU, nomPerso } from "./base.js";
import { urlJeu, urlElement, idPerso } from "./images.js";
import { A, el, esc, te, nb, pct, img, ouvre, peindre, dit, surClic, surRetour, pilules } from "./coque.js";
import { persosPourCalcul } from "./scenario.js";
import { equipesDuCompte, forcesMode } from "./simmode.js";
import { donneesCombat } from "./recherche.js";
import { chercherPulls } from "../domain/calcul.js";
import { rollsDuCompte, classer, equiperAvenir, provisoire } from "../domain/avenir.js";
import { guideDe } from "../domain/sim/builds.js";
import { personneDe } from "../domain/groupes.js";
import { role } from "../domain/roles.js";

const MODES = [["chaos", "Mémoire du Chaos"], ["fiction", "Pure fiction"], ["ombre", "Fantômes de l'apocalypse"], ["arbitrage", "Arbitre de l'instable"]];
const NOMS = Object.fromEntries(MODES), ETAGE = { chaos: 12, fiction: 4, ombre: 4 };
const CLE = "srt.pulls";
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
  if (b && b.offert) return t(b.offert);
  if (d === "beta") return t("Montré par HoYoverse pour la 5.0. Date pas encore annoncée.");
  if (d === "annonce") return `${t("Du")} ${jour(b.debut)} ${t("au")} ${jour(b.fin)}`;
  if (d === "ici") return b.fin ? `${t("Jusqu'au")} ${jour(b.fin)}` : t("Sans date de fin");
  return t(MOTS[d]);
}

async function charge() {
  const [p, c, b, ...m] = await Promise.all([charger("data/reference/persos.json"), charger("data/reference/cones.json"), charger("data/bannieres.json"), ...MODES.map(([k]) => charger(`data/modes/${k}.json`)), dictionnaire("textes")]);
  D = { P: p.persos, C: Object.values(c.cones), B: new Map(b.liste.map((x) => [x.id, x])), permanents: new Set(b.permanents), maj: b.maj, modes: Object.fromEntries(MODES.map(([k], i) => [k, m[i]])) };
}
/** Saison en cours d'un mode, à son étage le plus dur en difficulté normale. */
function combat(mode) {
  const l = D.modes[mode], now = new Date();
  if (mode === "arbitrage") { const s = l.slice().sort((a, b) => b.id - a.id)[0]; return { mode, saison: s, niv: { ...s.niveaux[0], cavaliers: s.niveaux.filter((n) => !n.boss) }, difficulte: "normal" }; }
  const s = l.find((x) => x.dates && serveur(x.dates.debut) <= now && now < serveur(x.dates.fin)) || l.filter((x) => x.dates && serveur(x.dates.debut) <= now).at(-1);
  return { mode, saison: s, niv: s.etages.find((x) => x.etage === ETAGE[mode]), difficulte: "normal" };
}
const equiper = (options) => equiperAvenir(D.P, D.C, options);
const modesDuJour = () => MODES.map(([k]) => combat(k));
/** Personnages du jeu que le joueur n'a pas (ni une autre forme gratuite de l'un des siens), équipés comme les siens. */
function absents() {
  const miens = persosPourCalcul(ctx.compte), ids = new Set(Object.values(miens).map((p) => String(idPerso(p) || p.gameId))), personnes = new Set([...ids].map((gameId) => personneDe({ id: gameId, gameId })));
  const rolls = rollsDuCompte(miens, (p) => (guideDe(p) || {}).subs || ((guideDe(p) || {}).jeu || {}).subs || []);
  const rang = (p) => ({ ici: 0, annonce: 1, beta: 2 })[dispo(p.gameId)] ?? 3; // les bannières d'abord : leur réponse arrive la première
  const l = Object.values(equiper({ rolls })).filter((p) => Number(p.gameId) < 8000 && !ids.has(p.gameId) && !personnes.has(personneDe(p))).sort((a, b) => rang(a) - rang(b));
  return { miens, ids, rolls, nouveaux: Object.fromEntries(l.map((p) => [p.id, p])) };
}
const cleModes = () => modesDuJour().map((c) => c.saison.id).join();
/** Calcul arrêté en route, pour les mêmes personnages et les mêmes saisons : il reprend où il en était. */
const aReprendre = () => !!R && !R.fini && R.cle === cleModes() && R.sig === signature();
const signature = () => empreinte(JSON.stringify(ctx.compte.data.personnages));
function relire() { if (R) return; try { const x = JSON.parse(localStorage.getItem(CLE) || "null"); if (x && x.parMode) R = x; } catch { /* rien de gardé */ } }

/* ---------------------------------- calcul ---------------------------------- */

async function lancer() {
  const { miens, rolls, nouveaux } = absents(), sig = signature(), stop = new AbortController(), T = (tache = { part: 0, mode: "chaos", id: null, stop });
  const kits = Object.fromEntries(Object.values(nouveaux).map((p) => [p.id, p.gameId]));
  const garder = (parMode, fini) => { R = { sig, cle, date: Date.now(), rolls, kits, parMode, fini }; try { localStorage.setItem(CLE, JSON.stringify(R)); } catch { /* place insuffisante : gardé pour cette visite */ } };
  const cle = cleModes(), deja = aReprendre() ? R.parMode : {};
  rendre(true);
  try {
    const [DATA, prydwen, synergies] = await Promise.all([donneesCombat(ctx.compte), charger("data/reference/prydwen.json").catch(() => null), charger("data/modes/synergies.json").catch(() => null)]);
    const attaquants = Object.entries(miens).filter(([id, p]) => { const j = D.P[idPerso(p) || p.gameId]; return j && role({ id: p.kit || id, voie: j.voie }) === "attaquant"; }).map(([id]) => id);
    const modes = modesDuJour().map((c) => ({ ...c, forces: forcesMode(c.mode, prydwen), equipes: equipesDuCompte(ctx.compte, c.mode, c.saison.id) }));
    const parMode = await chercherPulls({ modes, personnages: miens, nouveaux, attaquants, DATA, synergies, equipesRef: (prydwen && prydwen.equipes) || {}, signal: stop.signal, deja }, (p) => {
      Object.assign(T, p);
      if (p.fini) garder(p.parMode, false);
      if (A.page !== "pulls") return;
      if (p.fini) rendre(true);
      else { const b = el("ec").querySelector(".bar i"), m = el("ec").querySelector("[data-avance]"); if (b) b.style.width = `${T.part * 100}%`; if (m) m.innerHTML = avance(); }
    });
    if (Object.keys(parMode).length) garder(parMode, true);
    else dit("Il te faut au moins 8 personnages équipés pour ce calcul.");
  } catch (e) {
    if (e.name !== "AbortError") dit(`Calcul impossible : ${e.message}`);
  }
  tache = null;
  if (A.page === "pulls") rendre(true);
}

/* ---------------------------------- écran ---------------------------------- */

const avance = () => `<b>${p100(tache.part)}</b> ${t(NOMS[tache.mode])}${tache.id ? ` · ${nom(absentsKits()[tache.id])}` : ` · ${t("tes équipes actuelles")}`}`;
let kitsVus = null;
const absentsKits = () => (kitsVus ||= Object.fromEntries(Object.values(equiper({})).map((p) => [p.id, p.gameId])));

function bannieres(miens) {
  const l = [...D.B.keys()].map((id) => [id, dispo(id)]), g = [["ici", "En ce moment"], ["annonce", "Annoncés"], ["beta", "Version 5.0, bêta : tout peut changer"]];
  return g.map(([d, n]) => [n, l.filter((x) => x[1] === d).map((x) => x[0])]).filter((x) => x[1].length).map(([n, ids]) => `<section class="pub"><h3>${t(n)}</h3><div class="gri">${ids.map((id) => {
    const p = D.P[id], e = ELEM_JEU[(p || D.B.get(id)).element], src = p && portrait(id);
    return `<button data-pb="${id}"><span class="im r5">${src ? img(src) : `<b>${esc(t(D.B.get(id).nom)[0])}</b>`}</span><img class="el" src="${urlElement(e)}" alt=""><span class="no">${nom(id)}</span><small>${miens.has(id) ? `<em>${t("Tu l'as")}</em>` : D.B.get(id).offert ? t("Offerte") : dates(id)}</small></button>`;
  }).join("")}</div></section>`).join("");
}

const equipes = (x) => Object.values(x.modes).filter((m) => m.g > 0).reduce((n, m) => n + m.noeuds.filter((q) => q.apres.some((y) => y === x.id)).length, 0);
/** Pourquoi : les attaquants aidés, sinon les modes où il entre dans une équipe. */
function pourquoi(x) {
  const att = x.aide.filter(([, v]) => v >= 0.05).slice(0, 3).map(([id]) => te((ctx.compte.personnages[id] || {}).nom || id)), n = equipes(x), moi = role({ id: x.id, voie: (D.P[R.kits[x.id]] || {}).voie }) === "attaquant";
  return `${!x.g ? t("Pas de gain net dans tes meilleures équipes.").replace(/\.$/, "") : t(n > 1 ? `Dans ${n} de tes meilleures équipes` : "Dans une de tes meilleures équipes")}${att.length && !moi ? `. ${t("Aide surtout :")} ${att.join(", ")}` : ""}`;
}
const ligne = (x) => { const id = R.kits[x.id]; return `<button data-pp="${x.id}"><b class="pla">${x.g ? x.place : "–"}</b>${img(portrait(id), "", `r${D.P[id].rarete}`, true)}<span><b>${nom(id)} ${puce(id)}</b><small>${pourquoi(x)}</small></span><strong>${x.g ? `+${p100(x.g)}` : "0"}${provisoire(x.id) ? `<small>${t("provisoire")}</small>` : ""}</strong></button>`; };

/** « Mémoire du Chaos 37 sur 37, Pure fiction 4 sur 37 » */
const avancees = () => Object.entries(R.parMode).map(([m, r]) => t(`${t(NOMS[m])} : ${Object.keys(r).length} sur ${Object.keys(R.kits).length}`)).join(", ");
function classement() {
  const tous = classer(R.parMode, Object.keys(R.kits)).filter((x) => D.P[R.kits[x.id]]), tenu = (x) => { const d = dispo(R.kits[x.id]); return V.f === "tous" || (V.f === "ici" ? d === "ici" : d === "annonce"); };
  const l = tous.filter(tenu), utiles = l.filter((x) => x.g), nuls = l.filter((x) => !x.g), choix = tous.find((x) => x.g && ["ici", "annonce"].includes(dispo(R.kits[x.id])));
  const exAequo = choix ? tous.filter((x) => x !== choix && x.place === choix.place && ["ici", "annonce"].includes(dispo(R.kits[x.id]))) : [];
  const tete = choix ? (() => { const id = R.kits[choix.id]; return `<button class="puh" data-pp="${choix.id}">${img(portrait(id))}<span><small>${t(R.fini ? "Le meilleur choix, parmi les bannières en cours et annoncées" : "Le meilleur pour l'instant : le calcul n'est pas fini")}</small><b>${nom(id)}</b>${t(`Tes combats durent en moyenne ${p100(choix.g)} de moins avec ce personnage.`)} ${pourquoi(choix)}.${exAequo.length ? ` ${t("Trop proche pour les départager :")} ${exAequo.map((x) => nom(R.kits[x.id])).join(", ")}.` : ""}<small>${dates(id)}</small></span></button>`; })()
    : !R.fini ? "" : `<p class="pun">${t("Aucun personnage en bannière ou annoncé n'améliore tes meilleures équipes. Garde tes sauts !")}</p>`;
  const vieux = R.sig !== signature();
  return `${tete}
<div class="ong">${[["tous", "Tous"], ["ici", "En bannière"], ["annonce", "Annoncés"]].map(([k, n]) => `<button data-pf="${k}" aria-pressed="${V.f === k}">${t(n)}</button>`).join("")}</div>
<p class="q">${t("Le chiffre dit de combien tes combats raccourcissent, en moyenne sur les modes calculés. Même numéro : l'écart est trop petit pour les départager.")}</p>
<div class="lgn pul">${utiles.map(ligne).join("") || `<p class="vid0">${t("Aucun ici n'améliore tes meilleures équipes.")}</p>`}</div>
${nuls.length ? `<details class="tlx"${V.plus ? " open" : ""}><summary>${t(`${nuls.length} personnages n'améliorent pas tes meilleures équipes, ou trop peu pour le dire`)}</summary><div class="lgn pul">${nuls.map(ligne).join("")}</div></details>` : ""}
<p class="q">${t(`Calcul du ${new Date(R.date).toLocaleDateString(LOCALE)}.`)} ${R.fini ? "" : `<b>${t("Pas encore fini.")}</b> ${avancees()}.`} ${vieux ? `<b>${t("Tes personnages ont changé depuis : relance le calcul.")}</b> ` : ""}<button class="lien" data-pm>${t("Comment c'est calculé")}</button></p>`;
}

function page() {
  const miens = new Set(ctx.compte.listePersos().map((p) => String(idPerso(p) || p.gameId))), vide = !miens.size;
  const action = tache ? `<div class="puc"><p data-avance aria-live="off">${avance()}</p><div class="bar"><i style="width:${tache.part * 100}%"></i></div><p class="q">${t("Tu peux changer de page, le calcul continue. Garde le site ouvert.")}</p><button class="sec" data-ps>${t("Arrêter")}</button></div>`
    : vide ? `<button class="go" data-pi>${t("Importer mes personnages")}</button>`
      : `<button class="${R && !aReprendre() ? "sec" : "go"}" data-pl>${t(aReprendre() ? "Reprendre le calcul" : R ? "Relancer le calcul" : "Calculer pour mon compte")}</button>`;
  return `<div class="inf tls pus"><div class="tet"><button class="ret" data-na="base" aria-label="${t("Retour")}">‹</button><h2>${t("Pulls et personnages à venir")}</h2></div>
${bannieres(miens)}
<h3 class="put">${t("Qui améliore le plus ton compte ?")}</h3>
${R && !vide ? "" : `<p class="tli">${t("Le site rejoue tes combats sans puis avec chaque personnage que tu n'as pas, dans les 4 modes. Un soutien qui aide plusieurs de tes équipes gagne donc des points dans chacune.")} ${vide ? "" : t("Compte environ un quart d'heure sur ordinateur, bien plus sur téléphone. Tu peux l'arrêter et le reprendre.")}</p>`}
${action}${R && !vide ? classement() : ""}
<p class="q">${t(`Bannières vérifiées le ${new Date(D.maj).toLocaleDateString(LOCALE)}, heures du serveur Europe.`)}</p></div>`;
}
function rendre(doux) {
  peindre({ html: page(), doux });
  pilules(el("ec"));
  const d = el("ec").querySelector(".tlx");
  if (d) d.ontoggle = () => { V.plus = d.open; };
}

export async function rendrePulls(c, doux = false) {
  ctx = c;
  relire();
  if (!D) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try { await charge(); } catch { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-pr>${t("Réessayer")}</button></div>` }); }
    if (A.page !== "pulls") return;
  }
  rendre(doux);
}

/* ---------------------------------- fiches ---------------------------------- */

const membre = (id) => { const p = ctx.compte.personnages[id], j = p ? idPerso(p) : R.kits[id], q = D.P[j]; return `<span>${img(portrait(j), "", `r${q ? q.rarete : 5}`)}${p ? te(p.nom) : nom(j)}</span>`; };
function fiche(x) {
  const id = R.kits[x.id], g = Object.entries(x.modes), ref = equiper({ rolls: R.rolls })[x.id];
  const aide = x.aide.slice(0, 6);
  ouvre(`<div class="dc">${img(portrait(id))}<div><h3>${nom(id)}</h3><p>${puce(id)}</p><p>${dates(id)}</p></div></div>
<p class="tlg"><b>${x.g ? `+${p100(x.g)}` : "0"}</b> ${x.g ? t("de temps gagné en moyenne") : t("Pas de gain net dans tes meilleures équipes.")}</p>
${provisoire(x.id) ? `<p class="q"><b>${t("Gain provisoire.")}</b> ${t("Ses compétences viennent de la bêta et peuvent encore changer. Une partie de ses règles est encore approchée.")}</p>` : ""}<h4>${t("Dans chaque mode")}</h4><table class="tlt">${g.map(([m, y]) => `<tr><th>${t(NOMS[m])}</th><td>${y.g >= 0.005 ? `+${p100(y.g)}` : "0"}</td></tr>`).join("")}</table>
${aide.length ? `<h4>${t("Tes attaquants aidés")}</h4><p class="q">${t("Leur meilleure équipe avec ce personnage, comparée à leur meilleure équipe actuelle.")}</p><div class="tlb">${aide.map(([a, v]) => `<div><small>${te((ctx.compte.personnages[a] || {}).nom || a)}</small><i style="--v:${Math.round(v * 100)}%;--u:-9px"></i><b>+${p100(v)}</b></div>`).join("")}</div>` : ""}
${g.filter(([, y]) => y.g >= 0.005).map(([m, y]) => `<h4>${t(NOMS[m])}</h4>${y.noeuds.map((q, k) => (q.apres.slice().sort().join() === q.avant.slice().sort().join() ? "" : `<p class="q">${t(`Combat ${k + 1} : ${nb(q.tAvant)} de valeur d'action aujourd'hui, ${nb(q.tApres)} avec ce personnage.`)}</p><p class="q">${t("Aujourd'hui")}</p><div class="tle">${q.avant.map(membre).join("")}</div><p class="q">${t(`Avec ${nom(id)}`)}</p><div class="tle">${q.apres.map(membre).join("")}</div>`)).join("")}`).join("")}
<h4>${t("Équipement supposé")}</h4><p>${t(`Niveau 80, ${D.P[id].rarete === 4 ? "E6" : "E0"}, sans son cône signature : ${te(ref.cone.nom)} (S${ref.cone.s}). Des reliques aussi bonnes que les tiennes.`)}</p>`, { large: true });
}
function ficheBanniere(id) {
  const b = D.B.get(id), k = R && Object.keys(R.kits).find((x) => R.kits[x] === id);
  if (k) return fiche(classer(R.parMode, Object.keys(R.kits)).find((x) => x.id === k));
  const miens = ctx.compte.listePersos().some((p) => String(idPerso(p) || p.gameId) === id);
  ouvre(`<div class="dc">${D.P[id] ? img(portrait(id)) : ""}<div><h3>${nom(id)}</h3><p>${puce(id)}</p><p>${dates(id)}</p></div></div><p>${miens ? t("Tu as déjà ce personnage.") : b.type === "beta" ? id === "8011" ? t("Tout le monde l'aura : cette Voie du Pionnier est gratuite.") : t("Lance le calcul pour voir son gain, provisoire tant que la bêta dure.") : t("Lance le calcul pour savoir ce qu'il apporte à ton compte.")}</p><p class="q"><a href="${esc(b.source)}" target="_blank" rel="noopener">${t("Source")}</a></p>`);
}
function methode() {
  ouvre(`<h3>${t("Comment c'est calculé")}</h3><ul class="tlm">
<li><b>${t("Ton compte d'abord.")}</b> ${t("Le site cherche tes meilleures équipes dans chaque mode, à l'étage le plus dur en difficulté normale, avec ton équipement réel.")}</li>
<li><b>${t("Puis avec un personnage de plus.")}</b> ${t("Il prend chaque place de tes bonnes équipes et joue aussi dans ses équipes les plus connues. Les autres places sont ensuite réglées autour de lui.")}</li>
<li><b>${t("Tes équipes sont refaites en entier.")}</b> ${t("Personne ne joue deux fois. Si le nouveau libère un bon soutien pour une autre équipe, cela compte aussi.")}</li>
<li><b>${t("Des combats neufs départagent.")}</b> ${t("Les deux versions de ton compte jouent les mêmes combats, en auto-combat. Le chiffre est le temps gagné, en moyenne sur les modes.")}</li>
<li><b>${t("Un équipement comme le tien.")}</b> ${t(`Niveau 80, E0 pour un 5★ et E6 pour un 4★, un cône facile à avoir, et des reliques de la qualité des tiennes.${R ? ` Ici : ${R.rolls} améliorations utiles.` : ""}`)}</li>
<li><b>${t("Ce que le calcul ne dit pas.")}</b> ${t("Un seul personnage est ajouté à la fois, sans son cône signature. Les ennemis sont ceux des saisons en cours : le résultat peut changer à la prochaine.")}</li></ul>`, { large: true });
}

surRetour(() => { if (A.page !== "pulls" || A.pc) return false; el("ec").querySelector(".ret").click(); return true; });
surClic((b, d) => {
  if (A.page !== "pulls") return false;
  if ("pl" in d) { if (!tache) lancer(); }
  else if ("ps" in d) tache && tache.stop.abort();
  else if ("pi" in d) ctx.aller("reglages");
  else if ("pr" in d) rendrePulls(ctx);
  else if ("pm" in d) methode();
  else if (d.pf) { V.f = d.pf; rendre(true); }
  else if (d.pp) fiche(classer(R.parMode, Object.keys(R.kits)).find((x) => x.id === d.pp));
  else if (d.pb) ficheBanniere(d.pb);
  else return false;
  return true;
});
