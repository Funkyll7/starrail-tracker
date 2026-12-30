/**
 * simmode.js — « Simuler » sur un niveau d'un mode (Mémoire du Chaos, Pure fiction, Fantômes de l'apocalypse,
 * Arbitre de l'instable, Salle oubliée) : choix Normale / Stellaire, puis les
 * meilleures équipes du compte (une par moitié, sans perso en double) avec les variations exactes
 * de cycles ou de points (p10 / médiane / p90) et les étoiles visées.
 */
import { h, vider, nb, toast } from "../core/dom.js";
import { imgPerso, imgSet } from "./images.js";
import { progression, nomPerso } from "./commun.js";
import { cleNiveau, perfDeResultat, meilleureQue, repartitionsDuCompte } from "../domain/performances.js";
import { simulerMode } from "../domain/calcul.js";
import { persosPourCalcul, blocScenario, bandeauScenario } from "./scenario.js";
import { moitiesDe, objectifsDe } from "../domain/sim/modes.js";
import { trouverCone, coneParId } from "../domain/sim/catalogue-cones.js";
import { imgCone } from "./images.js";
import { t as trad } from "../core/langue.js";

const etat = { difficulte: "normal", res: {} };
const cleRes = (modeId, saison, etage, d) => `${modeId}|${saison.id}|${etage.id}|${d}`;

async function chargerJSON(chemin) {
  const r = await fetch(chemin, { cache: "force-cache" });
  if (!r.ok) throw new Error(`${chemin} : ${r.status}`);
  return r.json();
}

/** Le niveau a-t-il une difficulté Stellaire (nœud supplémentaire / « Désespérance ») ? */
export function aStellaire(modeId, saison, etage) {
  if (modeId === "arbitrage") return !!etage.difficile;
  return (saison.etages || []).some((e) => e.etage === 99) && etage.etage !== 99;
}

/** Dernier résultat de recherche d'un niveau (null si aucun). */
export function resultatSim(modeId, saison, etage, d) {
  return etat.res[cleRes(modeId, saison, etage, d)] || null;
}

/**
 * `forcee` : difficulté imposée par l'appelant (curseur « Nœud stellaire » de la fiche) ; le choix Normale/Stellaire est alors masqué.
 * `opts.compact` (fiche d'étage) : deux boutons « Simuler » (rapide / approfondi) toujours visibles, détail repliable ;
 * `opts.surApercu(a)` / `opts.surFin(r)` : la fiche place les persos trouvés directement dans ses places.
 */
export function blocSimulation(ctx, modeId, saison, etage, forcee = null, opts = {}) {
  const sec = h("section", { class: "bloc sim-mode" });
  const stellaire = aStellaire(modeId, saison, etage);
  if (!stellaire) etat.difficulte = "normal";
  if (forcee) etat.difficulte = stellaire ? forcee : "normal";
  const resultat = h("div", { class: "sim-mode-res" });
  const prog = progression();
  prog.el.hidden = true;
  const diff = h("div", { class: "segment", role: "group", "aria-label": "Difficulté" },
    ...["normal", "stellaire"].map((d) => h("button", {
      type: "button", "aria-selected": String(etat.difficulte === d), disabled: d === "stellaire" && !stellaire,
      title: d === "stellaire" && !stellaire ? "Pas de difficulté Stellaire pour ce niveau" : "",
      onclick: () => { etat.difficulte = d; ctx.rafraichir(); },
    }, d === "normal" ? "Normale" : "Stellaire")));
  const parties = moitiesDe(modeId, saison, etage, etat.difficulte);
  const lancer = h("button", { class: "btn btn-primaire", type: "button" }, "Simuler");
  etat.profondeur = etat.profondeur || "rapide";
  const choixProfondeur = h("div", { class: "segment", role: "group", "aria-label": "Recherche", title: "Rapide : environ 1 min, toutes les équipes possibles sont explorées. Approfondie : quatre fois plus de combats, tous les sets et cônes, jusqu'à 10 min." },
    ...[["rapide", "Rapide (1 min)"], ["approfondie", "Approfondie (tout tester)"]].map(([v, lib]) => h("button", {
      type: "button", "aria-selected": String(etat.profondeur === v),
      onclick: () => { etat.profondeur = v; ctx.rafraichir(); },
    }, lib)));
  if (opts.page) {
    // Page d'un étage : le grand bouton du panneau lance la recherche ; les résultats s'affichent dessous, en pleine largeur.
    const charge = barreChargement();
    sec.classList.add("sim-page");
    opts.options.append(forcee ? "" : diff, h("div", { class: "champ" }, h("span", { class: "champ-label" }, "Recherche"), choixProfondeur), blocScenario(ctx, () => { etat.res = {}; ctx.rafraichir(); }));
    opts.charge = charge;
    sec.charge = charge.el;
  }
  const boutons = opts.compact ? [["rapide", "Simuler · rapide"], ["approfondie", "Simuler · approfondi"]].map(([v, lib]) => h("button", {
    class: `btn ${v === "rapide" ? "btn-primaire" : ""}`, type: "button",
    title: v === "rapide" ? "Environ 1 min : explore toutes les équipes possibles" : "Quatre fois plus de combats, tous les sets et cônes, jusqu'à 10 min",
    onclick: () => { etat.profondeur = v; lancer.onclick(); },
  }, lib)) : [];
  const chargement = opts.page ? opts.charge : opts.compact ? barreChargement() : null;
  if (opts.page) opts.bouton.onclick = () => lancer.onclick();
  if (chargement && !opts.page) (opts.zoneProgression || sec).append(chargement.el);
  lancer.onclick = async () => {
    if (Object.keys(ctx.compte.personnages).length < 4) { toast("Ajoute au moins 4 personnages (onglet Personnages) pour lancer une simulation."); return; }
    lancer.disabled = true;
    if (opts.page) { opts.bouton.disabled = true; opts.bouton.textContent = trad("Recherche en cours…"); }
    boutons.forEach((b) => { b.disabled = true; });
    if (chargement) chargement.demarrer();
    else prog.el.hidden = false;
    prog.maj(0, "Chargement des ennemis…");
    try {
      const [ennemis, capacites, calage, corruption, boss, ia, prydwen, synergies] = await Promise.all([
        chargerJSON("data/modes/ennemis.json"), chargerJSON("data/modes/capacites.json"), chargerJSON("data/modes/calage.json"),
        chargerJSON("data/modes/corruption.json"), chargerJSON("data/modes/boss.json"), chargerJSON("data/modes/ia.json"),
        chargerJSON("data/reference/prydwen.json").catch(() => null),
        chargerJSON("data/modes/synergies.json").catch(() => null), // point de départ de la recherche ; sans elles, elle marche encore
      ]);
      const res = await simulerMode({
        mode: modeId, saison, niv: etage, difficulte: etat.difficulte, profondeur: etat.profondeur,
        personnages: persosPourCalcul(ctx.compte), DATA: { ennemis, capacites, calage, corruption, boss, ia, synergies, aideAha: niveauAideAha(ctx.compte) },
        inventaire: ctx.compte.inventaireCones(trouverCone),
        // Départs de la recherche : d'abord les équipes du joueur (meilleures simulations et équipes jouées en jeu), puis les plus jouées.
        equipesRef: { compte: equipesDuCompte(ctx.compte, modeId, saison.id), ...((prydwen && prydwen.equipes) || {}) },
        repartitions: repartitionsDuCompte(ctx.compte, modeId, saison.id, etage.id, !!etat.difficulte && etat.difficulte !== "normal", etage.cavaliers),
        forces: forcesMode(modeId, prydwen),
      }, (p) => {
        if (chargement) chargement.maj(p);
        else prog.maj(p.total ? p.fait / p.total : 0, `${p.etape ? `${p.etape} : ` : ""}${p.fait || 0} / ${p.total || "?"}${Number.isFinite(p.restant) ? ` · ${Math.ceil(p.restant / 1000)} s` : ""}`);
        if (p.apercu) apercu(p.apercu);
      });
      etat.res[cleRes(modeId, saison, etage, etat.difficulte)] = { ...res, calage };
      // Suivi de la meilleure performance : gardée dans le compte si elle bat la précédente sur ce niveau.
      if (ctx.compte && ctx.compte.enregistrerMeilleure(cleNiveau(modeId, saison.id, etage.id, etat.difficulte && etat.difficulte !== "normal"),
        perfDeResultat(modeId, res, etat.profondeur), (a, b) => meilleureQue(modeId, a, b))) toast("Nouvelle meilleure simulation pour ce niveau !", "ok");
      afficher();
      if (opts.surFin) opts.surFin(etat.res[cleRes(modeId, saison, etage, etat.difficulte)]);
    } catch (e) {
      toast(`Simulation impossible : ${e.message}`);
    } finally {
      lancer.disabled = false;
      if (opts.page) { opts.bouton.disabled = false; opts.bouton.textContent = trad("Trouver mon équipe"); }
      boutons.forEach((b) => { b.disabled = false; });
      if (chargement) chargement.arreter();
      prog.el.hidden = true;
    }
  };
  // Aperçu en direct pendant la recherche : la meilleure équipe trouvée jusqu'ici pour chaque partie.
  const direct = h("div", { class: "apercu-direct", hidden: true });
  const apercu = (a) => {
    direct.hidden = false;
    const enPoints = modeId === "fiction" || modeId === "ombre";
    if (opts.surApercu) {
      // Fiche d'étage : les persos vont dans les places des nœuds ; ici, juste le bilan en cours.
      opts.surApercu(a);
      return;
      vider(direct).append(h("p", { class: "aide" }, h("b", {}, "En cours"), " — meilleures équipes trouvées pour l'instant, placées dans les nœuds ci-dessus."),
        bilanEtoiles(a.nbEtoiles, a.max, enPoints ? (a.points != null ? `${nb(Math.round(a.points))} points au total` : null) : (a.cycles != null ? `${nb(a.cycles)} cycles au total` : null)));
      return;
    }
    vider(direct).append(
      h("div", { class: "apercu-tete" }, h("b", {}, "En cours"), h("span", { class: "aide" }, " — meilleure combinaison trouvée pour l'instant (sans perso en double, équipement actuel)")),
      bilanEtoiles(a.nbEtoiles, a.max, enPoints ? (a.points != null ? `${nb(Math.round(a.points))} points au total` : null) : (a.cycles != null ? `${nb(a.cycles)} cycles au total` : null)),
      ...a.equipes.map((e) => h("article", { class: "carte-equipe-mode apercu-carte" },
        h("header", {}, h("b", {}, nomNoeud(parties, e.k)), e.est
          ? h("span", { class: "resume-noeud" }, enPoints || e.est.victoire >= 0.5 ? (enPoints ? `${nb(Math.round(e.est.points))} points` : `${nb(e.est.cycles)} cycle${e.est.cycles > 1 ? "s" : ""}`) : "défaite")
          : h("span", { class: "aide" }, "recherche…")),
        e.membres ? h("div", { class: "membres-mode" }, ...e.membres.map((id) => {
          const p = ctx.compte.personnages[id];
          return ficheMembre(ctx, id, p && p.cone ? { nom: p.cone.nom, s: p.cone.s } : null, p && p.sets ? p.sets : null);
        })) : null)));
  };
  const afficher = () => {
    direct.hidden = true;
    vider(resultat);
    const r = etat.res[cleRes(modeId, saison, etage, etat.difficulte)];
    if (r) resultat.append(...[bandeauScenario(ctx.compte), rendreResultat(ctx, modeId, etage, r, !!opts.compact)].filter(Boolean));
  };
  if (opts.compact) {
    const r = etat.res[cleRes(modeId, saison, etage, etat.difficulte)];
    sec.classList.add("sim-compacte");
    sec.append(...[
      h("div", { class: "sim-boutons" }, ...boutons), prog.el, direct,
      r && !r.essais && Array.isArray(r.etoiles) ? bilanEtoiles(r.etoiles.filter(Boolean).length, r.etoiles.length, null) : null,
      r ? blocEssais(r, modeId) : null,
      h("details", { class: "sim-detail" }, h("summary", {}, r ? "Détail : cônes, reliques, améliorations" : "Options de la recherche"),
        h("p", { class: "aide" }, `${parties.length} équipe${parties.length > 1 ? "s" : ""}, sans perso en double. Techniques lancées, points de compétence façon combat auto.`),
        blocScenario(ctx, () => { etat.res = {}; ctx.rafraichir(); }), resultat)].filter(Boolean));
    afficher();
    return sec;
  }
  if (opts.page) {
    sec.append(direct, resultat);
    afficher();
    return sec;
  }
  sec.append(
    h("h3", {}, "Simulation"),
    h("p", { class: "aide" }, `${parties.length} équipe${parties.length > 1 ? "s" : ""} nécessaire${parties.length > 1 ? "s" : ""} (une par ${modeId === "arbitrage" ? "combat" : "moitié"}${etat.difficulte === "stellaire" && modeId !== "arbitrage" ? ", nœud supplémentaire compris" : ""}), sans perso en double. Techniques lancées, points de compétence façon combat auto.`),
    blocScenario(ctx, () => { etat.res = {}; ctx.rafraichir(); }),
    h("div", { class: "options" }, forcee ? null : diff, choixProfondeur, lancer), prog.el, direct, resultat);
  afficher();
  return sec;
}

const ETOILE = "★";

/**
 * Équipes déjà connues du joueur : une recherche au temps limité ne doit jamais finir sur moins bien qu'elles. Celles de cette saison d'abord,
 * puis ses plus récentes des autres saisons et modes (12 au plus) : sans elles, une saison jamais jouée partait de zéro et ratait son équipe habituelle.
 */
export function equipesDuCompte(compte, modeId, saisonId) {
  const { jeu = {}, meilleures = {} } = (compte && compte.data) || {};
  const pre = `${modeId}|${saisonId}|`;
  const parId = new Map(Object.entries((compte && compte.personnages) || {}).map(([id, p]) => [String(p.gameId), id]));
  const de = (o, f) => Object.entries(o).filter(([k, v]) => k.startsWith(pre) && v).flatMap(([, v]) => f(v));
  const jouees = (v) => (v.noeuds || []).map((n) => (n.ids || []).map((x) => parId.get(String(x))).filter(Boolean));
  const saison = [...de(meilleures, (v) => v.equipes || []), ...de(jeu, jouees)].filter((e) => e.length === 4);
  const cle = (e) => e.slice().sort().join(",");
  const vu = new Set(saison.map(cle));
  const recent = (k) => k.split("|").slice(1).map((x) => parseInt(x, 10) || 0);
  const ailleurs = [];
  // Les numéros de saison ne se comparent qu'au sein d'un mode : on prend tour à tour dans chaque mode, du plus récent au plus ancien.
  const parMode = ["arbitrage", "chaos", "ombre", "fiction"].map((m) => Object.entries(jeu).filter(([k, v]) => k.startsWith(`${m}|`) && !k.startsWith(pre) && v && !/^chaos\|(100|900)\|/.test(k))
    .sort(([a], [b]) => { const x = recent(a), y = recent(b); return y[0] - x[0] || y[1] - x[1]; }).flatMap(([, v]) => jouees(v)).filter((e) => e.length === 4));
  for (let i = 0; ailleurs.length < 12 && parMode.some((l) => i < l.length); i++) for (const l of parMode) {
    if (l[i] && ailleurs.length < 12 && !vu.has(cle(l[i]))) { vu.add(cle(l[i])); ailleurs.push(l[i]); }
  }
  return [...saison, ...ailleurs].map((membres) => ({ membres }));
}

/**
 * Force de chaque perso dans le mode (0 à 1), d'après Prydwen : score moyen des 2 dernières phases pour la
 * Pure fiction et les Fantômes de l'apocalypse (pages Analytics), tier de la tier list pour la Mémoire du Chaos et l'Arbitre de l'instable.
 * Sert à l'ordre de la recherche (départs, voisins essayés d'abord) et, en rapide, à sauter les DPS très faibles.
 */
const TIER = { T0: 1, "T0.5": 0.9, T1: 0.8, "T1.5": 0.7, T2: 0.6, T3: 0.45, T4: 0.3, T5: 0.1 };
export function forcesMode(modeId, prydwen) {
  if (!prydwen) return null;
  const a = prydwen.analytique && prydwen.analytique[{ fiction: "pf", ombre: "as" }[modeId]];
  const out = {};
  if (a) {
    const scores = Object.values(a.persos).map((x) => x.score).filter((x) => x != null);
    const min = Math.min(...scores), max = Math.max(...scores);
    for (const [id, x] of Object.entries(a.persos)) out[id] = x.score == null ? 0.1 : 0.2 + 0.8 * (x.score - min) / Math.max(1, max - min);
    return out;
  }
  for (const [id, t] of Object.entries(prydwen.tiers || {})) if (t && TIER[t.moc] != null) out[id] = TIER[t.moc];
  return out;
}

/* Chargement de la fiche d'étage : un seul pourcentage global et des phrases qui tournent. */
const PHASES = [
  { cle: "équipes", de: 0, a: 78, phrases: ["Composition des équipes…", "Chaque perso essayé à chaque place…", "Comparaison des cycles de chaque nœud…", "À la recherche du 4 étoiles…"] },
  { cle: "répartition entre nœuds", de: 60, a: 70, phrases: ["Répartition des persos entre les nœuds…", "Aucun perso en double…"] },
  { cle: "équipement", de: 78, a: 88, phrases: ["Essai des cônes de lumière…", "Essai des sets de reliques…", "Essai des ornements planaires…"] },
  { cle: "simulation finale", de: 88, a: 99, phrases: ["Combats de vérification…", "Calcul des améliorations possibles…", "Presque fini…"] },
];
function barreChargement() {
  const barre = h("div", { class: "charge-barre" });
  const pct = h("b", { class: "charge-pct" }, "0 %");
  const phrase = h("span", { class: "charge-phrase" }, "Préparation…");
  const el = h("div", { class: "charge", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, hidden: true }, barre, h("div", { class: "charge-txt" }, pct, phrase));
  let phase = null, val = 0, tour = 0, minuteur = null, depuis = 0;
  const afficher = (v) => {
    val = Math.max(val, Math.min(99, v));
    barre.style.width = `${val}%`;
    pct.textContent = trad(`${Math.floor(val)} %`);
    el.setAttribute("aria-valuenow", Math.floor(val));
  };
  const tourner = () => {
    const ph = phase || PHASES[0];
    phrase.textContent = trad(ph.phrases[tour++ % ph.phrases.length]);
    // Dernière phase sans progression mesurée : on avance doucement vers 99 %.
    if (ph.cle === "simulation finale") afficher(ph.de + (ph.a - ph.de) * (1 - Math.exp(-(Date.now() - depuis) / 20000)));
  };
  return {
    el,
    demarrer() { val = 0; tour = 0; phase = null; el.hidden = false; afficher(0); tourner(); minuteur = setInterval(tourner, 2500); },
    maj(p) {
      const ph = PHASES.find((x) => x.cle === p.etape);
      if (!ph) return;
      if (ph !== phase) { phase = ph; tour = 0; depuis = Date.now(); tourner(); }
      afficher(ph.de + (ph.a - ph.de) * (p.total ? Math.min(1, (p.fait || 0) / p.total) : 0));
    },
    arreter() { clearInterval(minuteur); el.hidden = true; },
  };
}

/** Nom d'un nœud de l'aperçu (k = index de la partie). */
function nomNoeud(parties, k) {
  if (parties.length <= 1) return "Équipe";
  return parties[k] && parties[k].supplementaire ? `Nœud ${k + 1} · stellaire` : `Nœud ${k + 1}`;
}

/** Bandeau « ★★★☆ 3 / 4 étoiles · 17 cycles au total ». */
function bilanEtoiles(n, max, total) {
  if (!max) return total ? h("p", { class: "bilan-mode" }, h("b", {}, total)) : null;
  return h("p", { class: `bilan-mode${n === max ? " complet" : ""}` },
    h("span", { class: "etoiles-bilan", "aria-label": `${n} étoiles sur ${max}` }, ETOILE.repeat(n) + "☆".repeat(Math.max(0, max - n))),
    h("b", {}, ` ${n} / ${max} étoiles`), total ? h("span", { class: "bilan-total" }, total) : null);
}

/** Chances en % : jamais « 100 % » ni « 0 % » par simple arrondi. */
const pct = (x) => `${Math.round(x * 100)} %`;

/** Pas lisible (1, 2, 5 × 10ⁿ) pour couvrir `etendue` en `nb` barres au plus. */
export function pasLisible(etendue, max, entier) {
  if (entier && etendue < max) return 1;
  const brut = Math.max(1, etendue / max), d = 10 ** Math.floor(Math.log10(brut));
  return [1, 2, 5, 10].map((k) => k * d).find((x) => x >= brut);
}

/** Répartition des combats rejoués : une barre par nombre de cycles (ou tranche de points), les combats perdus à part. */
export function histogramme(x, sansDefaite = false) {
  if (!x.combats || !x.combats.length) return null;
  const pts = x.cle === "points", n = x.combats.length;
  const joues = x.combats.filter((c) => pts || sansDefaite || c.gagne), perdus = n - joues.length;
  const complet = (c) => x.max_etoiles > 0 && c.etoiles === x.max_etoiles;
  const barres = [];
  if (joues.length) {
    const v = joues.map((c) => c.total), min = Math.min(...v), max = Math.max(...v);
    const pas = pasLisible(max - min, pts && max >= 1e4 ? 5 : 7, !pts), deb = Math.floor(min / pas) * pas;
    for (let a = deb; a <= max; a += pas) {
      const l = joues.filter((c) => c.total >= a && c.total < a + pas);
      barres.push({ nom: pas === 1 ? nb(a) : pts ? nb(a) : `${nb(a)}-${nb(a + pas - 1)}`, plein: l.filter(complet).length, reste: l.filter((c) => !complet(c)).length });
    }
  }
  if (perdus) barres.push({ nom: "perdu", perdu: perdus, plein: 0, reste: 0 });
  const haut = Math.max(...barres.map((b) => b.plein + b.reste + (b.perdu || 0)));
  const mot = pts ? "points" : "cycles";
  const txt = (b) => (b.perdu ? `Perdu : ${pct(b.perdu / n)}` : `${pts ? `À partir de ${b.nom}` : b.nom} ${mot} : ${pct((b.plein + b.reste) / n)}, dont ${pct(b.plein / n)} avec toutes les étoiles`);
  return h("figure", { class: "histo" },
    h("figcaption", {}, `Répartition des ${n} combats`),
    h("div", { class: "histo-barres", role: "img", "aria-label": barres.map(txt).join(" ; ") }, ...barres.map((b) => {
      const t = b.plein + b.reste + (b.perdu || 0);
      return h("div", { class: "histo-col", title: txt(b) },
        h("b", {}, t ? pct(t / n) : ""),
        h("span", { class: "histo-pile", style: `height:${(t / haut) * 72}px` },
          b.reste ? h("i", { class: "reste", style: `flex-grow:${b.reste}` }) : null, b.plein ? h("i", { class: "plein", style: `flex-grow:${b.plein}` }) : null, b.perdu ? h("i", { class: "perdu", style: "flex-grow:1" }) : null),
        h("small", {}, b.nom));
    })),
    h("p", { class: "histo-legende" }, h("span", {}, pts ? "Points" : "Cycles"),
      barres.some((b) => b.plein) ? h("span", {}, h("i", { class: "plein" }), `${x.max_etoiles} étoiles`) : null,
      barres.some((b) => b.reste) ? h("span", {}, h("i", { class: "reste" }), "étoiles manquantes") : null));
}

/** L'équipe retenue rejouée 100 fois : chances d'avoir toutes les étoiles, puis minimum / médiane / maximum de l'étage et de chaque nœud. */
export function blocEssais(r, modeId = null) {
  const x = r && r.essais;
  if (!x) return null;
  if (!x.main) return essaisDe(x, modeId);
  // Phaénon ou Robin dans l'équipe : le même étage joué de deux façons, l'une après l'autre.
  return h("div", { class: "essais-deux" }, essaisDe(x, modeId, "En auto-combat"), essaisDe(x.main, modeId, "À la main", AIDE_MAIN.filter(([id]) => x.main.persos.includes(id)).map(([, t]) => t)));
}

/** Ce que change le jeu à la main (battle.js : phBossRompu, robinAttend). */
export const AIDE_MAIN = [
  ["phainon", "Phaénon garde son attaque normale renforcée, au lieu de Calamité, quand le boss est en Rupture."],
  ["robin", "Robin garde son ultime jusqu'à ce que chaque autre allié ait joué, puis les fait tous rejouer."],
];

function essaisDe(x, modeId, titre = null, aides = null) {
  const fiction = modeId === "fiction"; // la Pure fiction se joue aux points : pas de victoire ni de défaite
  const pts = x.cle === "points";
  const mot = pts ? "points" : "cycles";
  // En cycles, le minimum est le meilleur combat ; en points, c'est le maximum.
  const trois = (v) => [[pts ? "Minimum (pire)" : "Minimum (meilleur)", v.min], ["Médiane", v.med], [pts ? "Maximum (meilleur)" : "Maximum (pire)", v.max]];
  const mieux = x.repartition.reduce((m, p, e) => (p > 0 ? e : m), 0);
  const ligne = (nom, v, fort) => h("tr", { class: fort ? "essais-total" : null }, h("th", { scope: "row" }, nom),
    ...trois(v).map(([, n], i) => h("td", {}, !pts && v.victoire < [1e-9, 0.5, 1][i] ? "perdu" : nb(n))), fiction ? null : h("td", {}, pct(v.victoire)));
  return h("section", { class: "essais" },
    titre ? h("h4", { class: "essais-titre" }, titre) : null,
    ...(aides || []).map((t) => h("p", { class: "aide" }, t)),
    h("div", { class: "essais-tete" },
      h("div", { class: `essais-chance${x.etoilesMax >= 0.8 ? " sur" : x.etoilesMax < 0.3 ? " risque" : ""}` },
        h("b", {}, pct(x.etoilesMax)), h("span", {}, `de réussite pour les ${x.max_etoiles} étoiles`),
        mieux < x.max_etoiles ? h("small", {}, `Au mieux ${mieux} étoiles, dans ${pct(x.repartition[mieux])} des combats`) : null),
      h("div", { class: "essais-trois" }, ...trois(x).map(([nom, n]) => h("div", {}, h("span", {}, nom), h("b", {}, nb(n)), h("small", {}, Math.abs(n) < 2 ? mot.slice(0, -1) : mot)))),
      histogramme(x, fiction)),
    h("div", { class: "essais-barre", role: "img", "aria-label": x.repartition.map((p, e) => `${e} étoiles : ${pct(p)}`).join(", ") },
      ...x.repartition.map((p, e) => (p > 0 ? h("i", { class: `e${x.max_etoiles - e}`, style: `flex-grow:${p}`, title: `${e} étoile${e > 1 ? "s" : ""} : ${pct(p)}` }, "") : null))),
    h("p", { class: "essais-legende" }, ...x.repartition.map((p, e) => (p > 0 ? h("span", {}, h("i", { class: `e${x.max_etoiles - e}` }), `${e} étoile${e > 1 ? "s" : ""} : ${pct(p)}`) : null)).reverse()),
    x.noeuds.length > 1 ? h("table", { class: "essais-noeuds" },
      h("thead", {}, h("tr", {}, h("th", {}, `En ${mot}`), h("th", {}, "Min."), h("th", {}, "Méd."), h("th", {}, "Max."), fiction ? null : h("th", {}, "Gagné"))),
      h("tbody", {}, ...x.noeuds.map((v, k) => ligne(`Nœud ${k + 1}`, v)))) : null,
    h("p", { class: "aide" }, `Équipe rejouée ${x.n} fois ${aides ? "à la main" : "en auto-combat"}. ${pts ? "Points" : "Cycles"} additionnés sur tout l'étage${pts ? "" : " ; un nœud perdu compte un cycle de plus que sa limite"}.`));
}

/** Un perso d'une équipe : portrait, nom, cône (Sx) et sets de reliques, lisibles sur mobile. */
function ficheMembre(ctx, id, cone, sets, propose = false, nonEssayes = false, image = "icon") {
  const p = ctx.compte.personnages[id];
  const setsTxt = sets && sets.length ? sets.map((x) => `${x.nom} ${x.n}p`).join(" + ") : null;
  return h("div", { class: "membre-mode" },
    imgPerso(p, image, "membre-img"),
    h("div", { class: "membre-txt" },
      h("b", { class: "membre-nom" }, nomPerso(ctx.compte, id)),
      cone ? h("span", { class: "membre-cone", title: `${cone.nom} S${cone.s}` }, imgCone(cone.nom, "icon", "membre-mini"), h("span", {}, `${cone.fr || cone.nom} S${cone.s}`)) : h("span", { class: "membre-cone aide" }, "sans cône"),
      setsTxt ? h("span", { class: "membre-sets", title: propose ? "Sets proposés (différents de ceux enregistrés)" : "Sets enregistrés" },
        ...sets.map((x) => imgSet(x.nom, "membre-mini")), image === "preview" ? h("span", {}, sets.map((x) => h("span", { class: "set-ligne" }, `${propose ? "→ " : ""}${x.nom} ${x.n}p`))) : h("span", {}, `${propose ? "→ " : ""}${setsTxt}`)) : h("span", { class: "membre-sets aide" }, "sets inconnus"),
      nonEssayes ? h("span", { class: "aide membre-sets", title: "Sets actuels inconnus : leurs bonus ne peuvent pas être retirés du panneau, donc les autres sets ne sont pas essayés." }, "sets non essayés") : null));
}

/** Équipement retenu pour une équipe d'un résultat de mode (cône Sx + sets de chaque perso), réutilisé par la fiche. */
export function equipementEquipe(ctx, e) {
  const nomFever = e.buffPF ? { fan: "Fan de devinettes", delire: "Délire", euphorie: "Euphorie" }[e.buffPF] : null;
  const bonus = e.bonus ? e.bonus : nomFever ? { nom: nomFever, texte: "" } : e.buffRoi ? { nom: e.buffRoi, texte: "", roi: true } : null;
  return h("div", {}, bonus ? h("p", { class: "bonus-choisi" }, h("b", {}, bonus.roi ? "Bénédiction du Roi : " : "Bénédiction à choisir : "), bonus.nom,
    bonus.texte ? h("small", { class: "aide" }, ` — ${bonus.texte.replace(/\n/g, " ")}`) : null) : null,
  h("div", { class: "membres-mode" }, ...e.membres.map((id) => {
    const eq = e.equipements && e.equipements[id];
    const sets = eq && eq.sets && eq.sets.length ? eq.sets : null;
    const c = e.cones && e.cones[id] ? coneParId(e.cones[id].id) : null;
    return ficheMembre(ctx, id, c ? { nom: c.nom, fr: c.nomFr || (c.fr && !c.fr.startsWith("cône") ? c.fr : null), s: e.cones[id].s } : null, sets, !!(eq && eq.hypo && eq.hypo.sets), eq && !eq.setsEssayes);
  })));
}

/** Niveau d'« Aide d'Aha » du joueur (bonus contre la Corrosion de la Voracité), 3 par défaut. */
export function niveauAideAha(compte) {
  const v = compte && compte.data && compte.data.joueur ? compte.data.joueur.aideAha : undefined;
  return Number.isFinite(v) ? v : 3;
}

function rendreResultat(ctx, modeId, etage, r, compact = false) {
  const div = h("div", {});
  if (!r.equipes || !r.equipes.length) {
    div.append(h("p", { class: "alerte" }, r.message || "Aucune équipe trouvée."));
    return div;
  }
  const enPoints = modeId === "fiction" || modeId === "ombre";
  const unite = enPoints ? "points" : "cycles écoulés"; // comme en jeu : finir dans le 1er cycle = 0
  const objectifs = r.objectifs || objectifsDe(modeId, etage);
  // Bilan en tête : étoiles obtenues sur le maximum, et total de cycles / points.
  if (Array.isArray(r.etoiles)) {
    const cmax = r.equipes[0] && r.equipes[0].resultat ? r.equipes[0].resultat.cyclesMax : null;
    const tot = r.total ? (enPoints ? `${nb(r.total.med)} points au total`
      : `${nb(r.total.med)} cycles utilisés au total${cmax ? ` sur ${cmax} (${nb(Math.max(0, cmax - r.total.med))} restants)` : ""}`) : null;
    if (compact || !r.essais) div.append(bilanEtoiles(r.etoiles.filter(Boolean).length, r.etoiles.length, tot)); // sinon les 100 combats le disent déjà
  }
  if (r.essais && !compact) div.append(blocEssais(r, modeId));
  const plus = h("details", { class: "calcul-detail" }, h("summary", {}, "Détails du calcul"));
  const grille = h("div", { class: "noeuds-grille" }); // une colonne par nœud
  div.append(grille);
  for (const e of r.equipes) {
    const x = e.resultat;
    const v = enPoints ? x.points : x.cycles;
    const perdu = !enPoints && x.victoire < 0.5;
    const carte = h("article", { class: "carte-equipe-mode" },
      h("header", {},
        h("b", {}, e.supplementaire ? `Nœud ${e.moitie || r.equipes.length} · stellaire` : r.equipes.length > 1 ? `Nœud ${e.moitie}` : "Équipe"),
        h("span", { class: "resume-noeud" }, perdu ? "défaite" : `${nb(v.med)} ${enPoints ? "points" : `cycle${v.med > 1 ? "s" : ""}`}`)),
      h("p", { class: "aide sous-tete", title: e.bonus ? e.bonus.texte : "" }, enPoints
        ? (e.bonus ? `Bénédiction à choisir : ${e.bonus.nom}` : e.buffPF ? `Bénédiction : ${{ fan: "Fan de devinettes", delire: "Délire", euphorie: "Euphorie" }[e.buffPF]}` : "")
        : `Victoire ${Math.round(x.victoire * 100)} % des combats${e.buffRoi ? ` · bénédiction du Roi : ${e.buffRoi}` : ""}`),
      h("div", { class: "membres-mode" }, ...e.membres.map((id) => {
        const eq = e.equipements && e.equipements[id];
        const sets = eq && eq.sets && eq.sets.length ? eq.sets : null;
        const propose = !!(eq && eq.hypo && eq.hypo.sets);
        const c = e.cones && e.cones[id] ? coneParId(e.cones[id].id) : null;
        return ficheMembre(ctx, id, c ? { nom: c.nom, fr: c.nomFr || (c.fr && !c.fr.startsWith("cône") ? c.fr : null), s: e.cones[id].s } : null, sets, propose, eq && !eq.setsEssayes, compact ? "icon" : "preview");
      })),
      e.gain && Math.abs(e.gain.note) >= 1 ? h("p", { class: "aide" }, `Équipement proposé : ${enPoints ? `${e.gain.note > 0 ? "+" : ""}${nb(e.gain.note)} points` : `${e.gain.note > 0 ? "+" : ""}${nb(e.gain.note)} (AV épargnée)`} par rapport à l'équipement enregistré (${enPoints ? `${nb(e.gain.avant.points.med)} points` : `${nb(e.gain.avant.cycles.med)} cycles`} avant).`) : null,
      h("p", { class: "variations" },
        h("span", { title: "1 combat sur 10 fait moins bien" }, `p10 ${nb(v.p10)}`), " · ",
        h("b", {}, `médiane ${nb(v.med)} ${v.med < 2 && !enPoints ? "cycle écoulé" : unite}`), " · ",
        h("span", { title: "1 combat sur 10 fait mieux" }, `p90 ${nb(v.p90)}`)),
      enPoints || x.victoire >= 0.5 ? null : h("p", { class: "aide" }, `Avancée médiane : ${Math.round((x.progres ? x.progres.med : 0) * 100)} % des PV ennemis.`));
    grille.append(carte);
  }
  if (r.total && r.equipes.length > 1) {
    plus.append(h("p", { class: "total-mode" }, h("b", {}, `Total : ${nb(r.total.med)} ${unite}`), ` (p10 ${nb(r.total.p10)} · p90 ${nb(r.total.p90)})`));
  }
  const etoiles = etoilesVisees(modeId, objectifs, r);
  if (etoiles) div.append(h("p", { class: "etoiles-mode" }, etoiles));
  if (Array.isArray(r.etoiles)) {
    const n = r.etoiles.filter(Boolean).length;
    if (n < r.etoiles.length) div.append(h("p", { class: "aide" }, `Maximum (${r.etoiles.length} étoiles) pas atteint : voici la meilleure répartition possible avec les persos du compte (priorité : étoiles, puis nœuds gagnés, puis score).`));
  }
  if (r.ameliorations) div.append(blocAmeliorations(ctx, modeId, r.ameliorations));
  div.append(plus);
  if (r.reparti) plus.append(h("p", { class: "aide" }, "✔ Persos redistribués entre les nœuds : un nœud restait perdu ou une étoile manquait parce qu'un autre nœud prenait des persos clés. Priorité : le maximum d'étoiles, puis gagner partout, puis le meilleur score."));
  else if (r.equipes && r.equipes.some((e) => e.resultat && e.resultat.victoire < 0.5)) plus.append(h("p", { class: "aide" }, "Un nœud reste perdu : aucune répartition des persos du compte ne le gagne en simulation."));
  if (r.duree) {
    const ph = r.phases ? ` (équipes ${nb(r.phases.equipes / 1000, 1)} s${r.phases.repartition > 50 ? `, répartition entre nœuds ${nb(r.phases.repartition / 1000, 1)} s` : ""}${r.phases.autre > 300 ? `, divers ${nb(r.phases.autre / 1000, 1)} s` : ""}, équipement ${nb(r.phases.equipement / 1000, 1)} s, simulation finale ${nb(r.phases.finale / 1000, 1)} s)` : "";
    const quoi = r.profondeur === "approfondie"
      ? "recherche approfondie : chaque perso essayé à chaque place, puis tous les sets de reliques, planaires et cônes de chaque perso croisés"
      : "recherche rapide : équipes, puis sets de reliques, planaires et cônes de chaque perso (5 meilleurs croisés)";
    plus.append(h("p", { class: "aide" }, `Calculé en ${nb(r.duree / 1000, 1)} s sur ${r.workers} cœur${r.workers > 1 ? "s" : ""}${ph} : ${quoi}, un exemplaire de cône par perso.`));
  }
  const facteur = r.calage?.parMode?.[r.mode] ?? 1;
  plus.append(h("p", { class: "aide" }, facteur === 1 ? "Aucun multiplicateur de calage : les DGT suivent les chiffres du jeu." : `Calage du modèle : ×${facteur} sur les DGT.`));
  return div;
}

/** Améliorations proposées sans nouveau perso (modes.js ameliorerEtage). */
export function blocAmeliorations(ctx, modeId, a) {
  const enPoints = modeId === "fiction" || modeId === "ombre";
  if (a.erreur) return h("p", { class: "aide" }, `Améliorations : calcul impossible (${a.erreur}).`);
  const titre = a.atteint
    ? `Pour obtenir ${a.etoilesMax} étoiles sans nouveau perso, dans cet ordre :`
    : a.etapes.length
      ? `Améliorations sans nouveau perso (${a.etoilesAvant} → ${a.etoiles} étoile${a.etoiles > 1 ? "s" : ""} sur ${a.etoilesMax}) :`
      : "Aucune amélioration testée (niveaux, traces, compétences, sous-stats de reliques) ne fait gagner d'étoile ni de cycle à ces équipes.";
  return h("section", { class: "ameliorations-mode" },
    h("h4", {}, titre),
    a.etapes.length ? h("ol", {}, a.etapes.map((x) => h("li", {},
      h("b", {}, `Nœud ${x.noeud} : `), x.libelle,
      h("span", { class: "aide" }, ` → ${x.etoiles}/${a.etoilesMax} ${ETOILE} · ${enPoints ? `${nb(Math.round(x.totalPoints))} points au total` : `${nb(x.totalCycles)} cycles au total`}`)))) : null,
    !a.atteint && a.etapes.length ? h("p", { class: "aide" }, a.limite
      ? `Maximum d'étoiles pas encore atteint après ${a.etapes.length} améliorations (limite du calcul) : la recherche approfondie va plus loin.`
      : "Plus aucune de ces améliorations ne fait progresser : le maximum d'étoiles demanderait d'autres persos, eidolons ou cônes.") : null,
    h("p", { class: "aide" }, `Chaque pas est le plus rentable parmi : niveau 80 (perso et cône), traces majeures, niveaux de compétence au max, +5 jets d'une sous-stat de relique (taux CRIT, DGT CRIT, ATQ, PV, DÉF, VIT, Rupture, chances d'app.), essayés sur chaque perso des équipes trouvées (${a.mesure ? a.mesure.n : 8} combats par essai).`));
}

/** Étoiles atteintes à la médiane, d'après les objectifs du jeu. */
function etoilesVisees(modeId, objectifs, r) {
  if (Array.isArray(r.etoiles) && r.etoiles.length === objectifs.length) return objectifs.map((o, i) => `${r.etoiles[i] ? ETOILE : "☆"} ${o.texte}`).join("  ·  ");
  if (!objectifs.length || !r.total) return null;
  const tot = r.total.med;
  const cyclesMax = r.equipes[0].resultat.cyclesMax;
  const ok = objectifs.map((o) => {
    if (o.type === "points") return tot >= o.valeur;
    if (o.type === "restants") return r.equipes.every((e) => e.resultat.victoire >= 0.5) && (cyclesMax - tot) >= o.valeur;
    if (o.type === "auPlus") return r.equipes.every((e) => e.resultat.victoire >= 0.5 && e.resultat.cycles.med <= o.valeur);
    if (o.type === "ko") return r.equipes.every((e) => e.resultat.ko === 0);
    return null;
  });
  return objectifs.map((o, i) => `${ok[i] === true ? ETOILE : ok[i] === false ? "☆" : "?"} ${o.texte}`).join("  ·  ");
}
