/**
 * kits-beta.js — Luciole • Luminescence, Apatris et Pionnier (La Finalité), bêta 5.0.
 *
 * Règles : textes de la bêta (data/beta/donnees.json), valeurs dans beta-donnees.js. Le jeu n'a publié ni les fichiers de ces capacités ni la
 * formule de la contre-rupture. Tout ce fichier reste donc une « approche » ; hypothèses :
 *   - DGT de contre-rupture = base de contre-rupture (BASE_CONTRE) × robustesse retirée / 10 × (1 + effet de Rupture) × % de la capacité, avec CRIT ;
 *   - contre-robustesse pleine, et Rupture devenue contre-rupture : même base × (0,5 + robustesse max du moment / 40), sans multiplicateur d'élément
 *     (une seule source : github.com/Phap-Lee/ALL-FOR-FIREFLY, docs/ENGINE.md 5zh) ; la contre-robustesse frappe toujours avec Luciole ;
 *   - rupture extrême devenue contre-rupture : même base, son multiplicateur gardé (non prouvé) ;
 *   - coup supplémentaire du suivi du Pionnier : 5 de robustesse (« 5 (Single Target) » sur la fiche 8011 de gachabase, lien avec ce coup déduit) ;
 *   - trois zones séparées : « base augmentée », « DGT de contretemps augmentés », « amplification finale » ;
 *   - fiche « Path of Finality Mechanics 5.0v1 » de Clockwork Princess (créateur, une seule source) : le personnage de la Finalité le plus à gauche mène ;
 *     vider la robustesse déclenche aussi une contre-rupture, et le surplus remplit la contre-robustesse ; elle se calcule sur la robustesse max entière,
 *     même en « Songe » ; si le Pionnier mène, une seule par ennemi et par Chœur ; le Chœur finit si le meneur tombe ;
 *   - en auto, le Chœur part dès 1 000 points d'énergie de la Finalité.
 * shortcut: niveaux de compétence toujours au maximum et cônes 4★ de la Finalité non simulés, à reprendre à la sortie de la 5.0.
 */
import { VALEURS, VAL_CONES } from "../beta-donnees.js";

const DIRECTS = new Set(["basic", "skill", "ult", "fua"]);
const MAX = 1000;
/** Base des DGT de contre-rupture, niveaux 1 à 80 (FinalityBreakDamage, bêta 4.8.51 : opentg.ai/c/Seele_Leaks/lv-base-lv-base-lv-base-1-42219). */
export const BASE_CONTRE = [23.2, 24.8, 26.4, 28.8, 30.4, 32, 32.8, 34.4, 35.2, 36.8, 39.2, 41.6, 44, 46.4, 48.8, 51.2, 52.8, 55.2, 57.6, 60, 64, 68, 72, 76, 80, 83.2, 87.2, 91.2, 95.2, 98.4, 104.8, 111.2, 117.6, 123.2, 128.8, 134.4, 140, 144.8, 149.6, 155.2, 173.6, 192, 210.4, 228, 245.6, 263.2, 280, 296.8, 313.6, 329.6, 370.4, 410.4, 448.8, 487.2, 524, 560, 595.2, 630.4, 664, 696.8, 744.8, 791.2, 836.8, 880.8, 924.8, 967.2, 1009.6, 1050.4, 1090.4, 1129.6, 1180.8, 1231.2, 1280.8, 1328.8, 1376, 1422.4, 1468, 1512.8, 1556.8, 1600];
const NORMALES = new Set(["160101", "160201", "801101"]), ULTIMES = new Set(["160103", "160203", "801103"]), CHOEURS = new Set(["160128", "160132", "801128", "801132"]);

/** `J` : ce que battle.js prête. Rend les crochets posés dans le moteur ; ils ne servent que si `s.fin` existe (un de ces trois persos est dans l'équipe). */
export function brancherBeta(J) {
  const { KITS, unit, fwd, changerVit, energieUlt, gainFixe, mom, tribbieFua, TOUT, cibleAlea, cibleSoutien, implanter, effetRupture, baseRupt, nivA, encRupture, protege, robProtegee, estBoss, nbFaiblesses, fxStat, E, T } = J;
  const ELEMS = ["phys", "fire", "ice", "light", "wind", "quantum", "imag"];
  const comp = (u, id) => {
    const l = VALEURS[u.name].comp[id];
    const i = NORMALES.has(id) ? E(u, 5) : ULTIMES.has(id) ? 2 * E(u, 5) : CHOEURS.has(id) ? E(u, 3) + E(u, 5) : 2 * E(u, 3);
    return l[Math.min(l.length - 1, Number(i))];
  };
  const trace = (u, n) => VALEURS[u.name].traces[n - 1];
  const eido = (u, n) => VALEURS[u.name].eidolons[n - 1];
  const vit = (s, n) => { const u = s.get(n); return u && u.alive && !u.parti ? u : null; };
  const lum = (s) => vit(s, "luminescence"), tbf = (s) => vit(s, "mcfinalite"), apa = (s) => vit(s, "apatris");
  const meneur = (s) => s.allies.find((x) => x.name === "luminescence" || x.name === "mcfinalite");
  const mene = (s, u) => !!u && meneur(s) === u;
  const second = (s, u) => { const a = apa(s); return !!a && !!a.second && (u.name === a.second || (u === a && E(a, 6))); };
  const baseContre = (u) => BASE_CONTRE[Math.min(80, Math.max(1, nivA(u))) - 1];
  const tous = (m, tg) => TOUT(tg).map(([c, , r]) => [c, m, r]);

  /** État de la Finalité : « rupt », « temps » ou null. */
  function etat(s, u) {
    if (!s.fin.on || !u) return null;
    if (u.name === "luminescence") return "rupt";
    if (u.name === "mcfinalite") return u.heraut && u.heraut !== u.name && s.get(u.heraut) && s.get(u.heraut).alive && etat(s, s.get(u.heraut)) === "rupt" ? "rupt" : "temps";
    return u.name === "apatris" ? "temps" : null;
  }

  /** Énergie de la Finalité ; `par` : l'attaquant, dont le taux de récupération compte (absent : gain fixe). */
  function charge(s, v, par = null) {
    const f = s.fin, l = meneur(s), a = s.get("apatris");
    if (!l) return;
    if (par) v *= 1 + (l.name === "luminescence" && par === l ? comp(l, "160132")[3] : 0) + (a && a.cone5 ? a.cone5[4] : 0);
    f.e = Math.min(MAX, f.e + v);
  }

  /* ---------------------------- Chœur de la Finalité ---------------------------- */

  function vitesses(s) { // Pionnier meneur : lui et le Héraut, VIT +10 % ; suit un changement de Héraut
    const f = s.fin, t = tbf(s), l = f.on && mene(s, t) ? [t, ...(t.heraut && t.heraut !== t.name ? [s.get(t.heraut)] : [])].filter(Boolean) : [];
    for (const [u, v] of [...f.vit]) if (!l.includes(u)) { changerVit(u, -v); f.vit.delete(u); }
    for (const u of l) if (!f.vit.has(u)) { const v = comp(t, "801128")[1] * u.vitBase; changerVit(u, v); f.vit.set(u, v); }
  }
  function choeur(s) {
    const f = s.fin, l = meneur(s), lu = lum(s), t = tbf(s), a = apa(s);
    f.e = 0; f.on = true; f.n = (f.n || 0) + 1; f.a4 = 0; f.e1 = 0;
    s.say("Chœur de la Finalité");
    const v = l.name === "luminescence" ? comp(l, "160132")[0] : comp(l, "801132")[0];
    f.jeton ||= { jeton: true, nom: "Compte à rebours de la Finalité", spd: v, av: 0, actif: () => f.on, agir() { fin(s); } };
    f.jeton.av = 10000 / v;
    if (s.enc) { s.enc.jetons ||= []; if (!s.enc.jetons.includes(f.jeton)) s.enc.jetons.push(f.jeton); }
    if (lu) { changerVit(lu, comp(lu, "160104")[1]); f.vitLu = comp(lu, "160104")[1]; if (T(lu, 3)) fwd(s, lu, 1); }
    vitesses(s);
    if (t && t.cone5) gainFixe(s, t, t.cone5[2]);
    if (a && finalite(s)) ouverture(s, a);
  }
  function fin(s) {
    const f = s.fin, lu = s.get("luminescence");
    f.on = false; f.aube = false;
    if (lu && f.vitLu) { changerVit(lu, -f.vitLu); f.vitLu = 0; }
    vitesses(s);
    if (s.enc) for (const e of s.enc.champ) { e.contreRob = 0; reveil(e); }
    s.say("Fin du Chœur de la Finalité");
  }
  const reveil = (e) => { if (!e.songe) return; changerVit(e, e.songe.vit); e.songe = null; };
  /** Part de la robustesse max que l'ennemi récupère. */
  function recuperable(s, e) {
    const l = s.get("luminescence");
    if (!l) return 1;
    return Math.max(0.05, 1 - (e.songe ? comp(l, "160128")[1] : 0) - (lum(s) && E(l, 6) ? eido(l, 6)[2] : 0));
  }
  /** Avant chaque série d'ultimes : départ du combat, Chœur prêt, suivis du Pionnier. */
  function verif(s) {
    const f = s.fin, l = meneur(s), t = tbf(s);
    if (!f.debut) {
      f.debut = true;
      if (s.enc && s.enc.finCharge) charge(s, s.enc.finCharge); // Mémoire du Chaos 1039, première vague
      if (l && l.name === "luminescence" && E(l, 1)) charge(s, eido(l, 1)[0]);
      if (t && t.cone5) gainFixe(s, t, t.cone5[2]);
    }
    if (s.enc) for (const e of s.enc.champ) if (e.songe && e.songe.phase !== e.phase) reveil(e);
    if (f.on && !l.alive) fin(s);
    if (s.tourEnnemiEnCours || s.dansTourEnnemi || s.enUlts || (s.enc && (s.enc.finie || !s.enc.vivants().length))) return;
    if (!f.on && f.e >= MAX && l && l.alive && !l.parti) choeur(s);
    if (t && f.on) suiviPionnier(s, t);
  }

  /* ---------------------------- calcul ---------------------------- */

  /** Bonus d'une attaque, lus par hit(). */
  function bonus(s, a, u, kind, o) {
    const f = s.fin, et = etat(s, u), t = tbf(s), l = s.get("luminescence"), ap = apa(s), b = { cr: 0, cd: 0, dmg: 0, pen: 0, ign: 0, brk: 0, mult: 1 };
    if (t && t.heraut === u.name) { b.cr += comp(t, "801102")[0]; if (etat(s, t) === "temps") b.dmg += comp(t, "801102")[3]; }
    if (u === t && et && E(t, 2)) { b.cr += eido(t, 2)[1]; b.cd += eido(t, 2)[0]; }
    b.cd += [lum(s), t].filter((x) => x && x.set4 === "136").length * (f.on ? 0.18 : 0.1); // le texte ne dit pas « sans cumul »
    const luMene = mene(s, l);
    if (l && l.alive && f.on) {
      if (u === l) b.cr += comp(l, "160104")[4];
      if (E(l, 4)) b.pen += eido(l, 4)[1];
      if (luMene && l.cone5) b.brk += l.cone5[1];
    } else if (luMene && u === l && l.cone5) b.brk += l.cone5[1];
    if (s.buff === "fission" && (o.contra || kind === "rupture")) b.cd += f.on ? 0.8 : 0.4; // Ombre 3024
    if (o.contra) b.ign += (u.set4 === "135" ? 0.15 : 0) + (u === l && f.aube && l.cone5 ? l.cone5[2] : 0);
    if (!ap) return b;
    const odyssee = !finalite(s), mien = second(s, u);
    if ((u.buffs.apaPen || 0) > 0) b.pen += comp(ap, "160203")[0];
    if (odyssee) { b.cd += comp(ap, "160230")[0]; if (ap.cone5 && kind === "skill") b.dmg += ap.cone5[3]; }
    if (ap.second && (u === ap || u.name === ap.second)) b.cd += comp(ap, "160202")[4] + comp(ap, "160202")[5] * ap.cap;
    if (u === ap) {
      if (ap.second && T(ap, 2)) b.cr += trace(ap, 2)[0];
      const [seuil, v, p, max] = trace(ap, 3);
      if (T(ap, 3) && ap.spd >= seuil) b.dmg += (v + p * Math.min(max, ap.spd - seuil)) * (E(ap, 4) ? 1 + eido(ap, 4)[0] : 1);
    }
    if (mien && odyssee && kind === "skill") {
      b.dmg += comp(ap, "160204")[0] + (s.tourDe === u ? 0 : comp(ap, "160204")[1]) + (E(ap, 2) ? eido(ap, 2)[0] * ap.cap : 0);
      if (E(ap, 6)) b.mult = eido(ap, 6)[0];
    }
    return b;
  }
  const finalite = (s) => !!(s.get("luminescence") || s.get("mcfinalite"));

  /** Multiplicateur des DGT de contretemps ; `rupt` : contre-rupture (qui en fait partie). `vu` : DGT subis déjà comptés. */
  function contre(s, e, u, vu, rupt) {
    const t = tbf(s), l = lum(s), a = apa(s), mien = second(s, u);
    const base = 1 + (t ? comp(t, "801130")[1] : 0) + (a && finalite(s) ? comp(a, "160230")[1] : 0) + (rupt && l ? comp(l, "160130")[0] : 0);
    let plus = 1, amp = 1, subis = 0;
    if (mien) plus += comp(a, "160204")[2] + ((u.buffs.apaOuv || 0) > 0 ? comp(a, "160204")[3] : 0) + (E(a, 2) ? eido(a, 2)[1] * a.cap : 0);
    if (u === t && (t.buffs.tbE4 || 0) > 0) plus += eido(t, 4)[1];
    if (rupt && t && t.cone5 && (u === t || mene(s, u))) plus += t.cone5[4];
    if (u === l && s.fin.on && E(l, 6)) amp += eido(l, 6)[0];
    if (mien && E(a, 6)) amp += eido(a, 6)[1];
    if (e) {
      subis += fxStat(e, "ContretempsSubis") + ((s.enc && s.enc.braises && s.enc.braises.temps) || 0);
      if (s.fin.on && mene(s, t)) { const n = nbFaiblesses(s, e), p = comp(t, "801128"); subis += n >= p[3] ? p[6] : n >= p[2] ? p[5] : n >= p[0] ? p[4] : 0; }
    }
    return base * plus * amp * (1 + subis / Math.max(0.01, vu));
  }
  const protegee = (s, e) => robProtegee(e) || e.barriere > 0 || !!(s.enc.pa && s.enc.pa.inebranlable) || !!(s.enc.cfg.inebranlable && estBoss(e) && protege(e));
  const nomFin = (u) => (u.mem && u.owner) || u;

  /** Coup sur un ennemi : DGT en plus de la formule commune (contretemps, contre-rupture) et déclencheurs « lorsqu'un allié attaque ». */
  function coup(s, e, x, c) {
    const f = s.fin, u = x.owner, t = tbf(s), a = apa(s);
    if (!u || !s.allies.includes(nomFin(u)) || x.kind === "dot" || x.o.dot) return 0;
    if (x.attack) {
      const cle = `${s.cleCapa()}|${x.att ? x.att.name : u.name}|${x.kind}`;
      if (a && a.second === u.name && a.capCle !== cle) { a.capCle = cle; cap(a, 1); }
      if (t && mene(s, t) && !f.on && f.tb5 < comp(t, "801132")[2] && f.tbCle !== cle && s.hasWeak(e, x.elem)) { f.tbCle = cle; f.tb5 += 1; charge(s, comp(t, "801132")[1], nomFin(u)); }
    }
    const crit6 = x.o.tbSuivi && x.crit > 1 && E(t, 6) && nbFaiblesses(s, e) >= 3 ? (x.crit + eido(t, 6)[0]) / x.crit : 1;
    if (x.o.contra) {
      const l = lum(s), prot = protegee(s, e);
      let d = baseContre(u) * ((x.o.contra * x.brkEff) / 10) * (1 + effetRupture(s, u)) * x.m * x.crit * crit6 * c.commun * contre(s, e, u, c.vu, true);
      if (prot && l && T(l, 2)) d *= trace(l, 2)[0];
      if (t && t.cone5 && etat(s, t) === "rupt" && (u === t || u === l)) d *= 1 + t.cone5[1] + (x.o.conjointe ? t.cone5[3] : 0);
      if (u === l && f.on && E(l, 6)) d *= 1 + eido(l, 6)[1];
      if (l && f.on) f.aube = true;
      if (u.set4 === "135") u.buffs.finBE = Math.max(u.buffs.finBE || 0, s.tours(u, 2));
      if (x.o.renf && prot) e2Luciole(s, u);
      return d;
    }
    if (x.ela || !DIRECTS.has(x.kind)) return 0;
    const temps = x.o.contretemps || etat(s, u) === "temps" || (a && a.second === u.name && etat(s, a) === "temps");
    return c.d * ((temps ? contre(s, e, u, c.vu, false) : 1) * crit6 - 1);
  }
  /** Rupture et rupture extrême pendant le Chœur de Luciole : ce sont des contre-ruptures, qui peuvent être critiques. Remplace la base de Rupture et le multiplicateur d'élément `elem`. */
  function rupture(s, u, elem, e = null, vu = 1) {
    const l = lum(s);
    if (!s.fin.on || !l || !u) return 1;
    s.fin.aube = true;
    const b = bonus(s, u, u, "rupture", {});
    const t = tbf(s), cone = t && t.cone5 && etat(s, t) === "rupt" && (u === t || u === l) ? 1 + t.cone5[1] : 1;
    return (baseContre(u) / (baseRupt(u) * elem)) * cone * contre(s, e, u, vu, true) * (s.rand() < (u.cr || 0) + b.cr ? 1 + (u.cd || 0) + b.cd : 1);
  }
  /** PÉN de RÉS et DÉF ignorée des DGT d'une barre de robustesse vidée. */
  const perce = (s, u) => bonus(s, u, u, "rupture", { contra: s.fin.on && !!lum(s) });
  /** Effet de Rupture en plus. */
  function be(s, u) {
    const l = lum(s), t = tbf(s);
    return (l && s.fin.on && mene(s, l) ? comp(l, "160128")[0] : 0) + (t && t.heraut === u.name && etat(s, u) === "rupt" ? comp(t, "801102")[2] : 0)
      + ((u.buffs || {}).finBE > 0 ? 0.45 : 0) + (u === t && t.enSuivi && T(t, 1) && etat(s, t) === "rupt" ? trace(t, 1)[0] : 0);
  }
  /** E4 de Luciole pendant son Chœur : DGT subis par les alliés réduits, et elle ne craint plus les contrôles. */
  const reduction = (s) => { const l = lum(s); return l && s.fin.on && E(l, 4) ? eido(l, 4)[0] : 0; };
  /** Robustesse retirée par un allié : énergie de la Finalité, Lueurs de braise, contre-robustesse. */
  function robustesse(s, e, x, rob) {
    const f = s.fin, l = lum(s);
    if (!l || !(rob > 0) || x.suite) return; // suite : reste d'une attaque qui vient de rompre, déjà compté en entier
    if (!f.on) { if (mene(s, l)) { const p = comp(l, "160132"); charge(s, (rob / p[1]) * p[2], nomFin(x.owner)); } return; }
    if (!l.enUlt) {
      const p = comp(l, "160104"), cle = s.cleCapa();
      if (l.brCle !== cle) { l.brCle = cle; l.br = 0; }
      const v = Math.min(p[3] - l.br, rob * p[0] * (T(l, 2) ? 1 + trace(l, 2)[1] : 1));
      l.br += v;
      if (v > 0) gainFixe(s, l, v);
    }
    if (!e.broken) { e.surplus = Math.max(0, rob - e.tough); return; }
    e.contreRob = (e.contreRob || 0) + rob;
    const seuil = e.toughMax * recuperable(s, e);
    if (seuil > 0 && e.contreRob >= seuil) { // une seule contre-rupture par coup, le reste compte pour la suivante
      e.contreRob = Math.min(e.contreRob - seuil, seuil);
      contreRupture(s, e, x.o);
    }
  }
  /** Contre-robustesse pleine ou robustesse vidée. Une seule par ennemi et par Chœur si le Pionnier mène. */
  function contreRupture(s, e, o) {
    const l = lum(s);
    if (!mene(s, l)) { if (e.contrePile === s.fin.n) return; e.contrePile = s.fin.n; }
    s.say(`Contre-rupture : ${e.nom}`);
    encRupture(s, l, "fire", e.toughMax, e, E(l, 1) ? 1 + eido(l, 1)[2] : 1, true);
    if (e.alive) brisee(s, e, o);
  }
  /** Robustesse vidée (Rupture) : effets de la faiblesse brisée, puis contre-rupture ; le surplus remplit la contre-robustesse. */
  function rompue(s, e) {
    if (!s.fin.on || !lum(s) || !e.alive) return;
    brisee(s, e);
    e.contreRob = e.surplus || 0;
    contreRupture(s, e);
  }
  /** Faiblesse brisée ou contre-rupture. */
  function brisee(s, e, o) {
    const l = lum(s);
    if (!s.fin.on || !l) return;
    if (T(l, 1) && !l.enUlt) gainFixe(s, l, trace(l, 1)[1] + (/Elite|Boss/.test(e.d.rang || "") ? trace(l, 1)[0] : 0));
    if (!e.songe && mene(s, l)) { const v = comp(l, "160128")[2] * (e.vitBase || e.spd); e.songe = { vit: v, phase: e.phase }; changerVit(e, -v); }
    if ((o && o.renf) || l.renfEnCours) e2Luciole(s, l);
  }
  function e2Luciole(s, l) { if (E(l, 2) && !l.e2Pris) { l.e2Pris = true; l.supDu = (l.supDu || 0) + 1; } }

  /* ---------------------------- déclencheurs d'alliés ---------------------------- */

  function apresUlt(s, u) {
    const l = lum(s), t = tbf(s), a = apa(s), f = s.fin;
    if (l && (u === l || u === t)) { f.voeux += comp(l, "160105")[3] * (t && t.cone5 ? 2 : 1); conjointe(s); }
    if (a && a.second === u.name && !finalite(s) && !a.suiviUlt) { a.suiviUlt = true; s.suivre(() => renforcee(s, a, true)); }
  }
  function conjointe(s) {
    const l = lum(s), t = tbf(s), f = s.fin, p = l && comp(l, "160105");
    if (!l || !t || !f.on || f.voeux < p[0]) return;
    f.voeux -= p[0];
    s.suivre(() => {
      s.hit(l, 0, "fire", tous(p[1], 20), { kind: "fua", contra: 20, conjointe: true });
      s.hit(t, 0, "wind", tous(p[2], 20), { kind: "fua", contra: 20, conjointe: true });
    });
  }
  function apresAction(s, u) {
    const a = apa(s), l = lum(s), f = s.fin;
    if (a && a.second === u.name && u.lastSkill && T(a, 1) && !a.a2Pris) { a.a2Pris = true; renforcee(s, a, true); }
    if (u === l && f.on && mene(s, l) && E(l, 1) && f.e1 < eido(l, 1)[3]) { f.e1 += eido(l, 1)[1]; charge(s, eido(l, 1)[1]); }
  }

  /* ---------------------------- kits ---------------------------- */

  const creer = (nom, elem, energie) => (s, st) => {
    const u = unit(nom, elem, st, { energy: energie / 2, ecost: energie, voie: nom === "apatris" ? "Shaman" : "Finality" });
    s.fin ||= { e: 0, on: false, voeux: 0, tb5: 0, a4: 0, e1: 0, vit: new Map() };
    const g = st.beta || {}, sig = { luminescence: "23068", apatris: "23069", mcfinalite: "23070" }[nom], c = g.cone || {};
    u.cone5 = String(c.idJeu) === sig ? VAL_CONES[sig][Math.max(0, Math.min(4, (c.s || 1) - 1))] : null;
    u.set4 = String(((g.sets || []).find((x) => x.n >= 4 && x.idJeu) || {}).idJeu || "");
    if (u.set4 === "136" && nom !== "apatris") u.spd += 0.08 * u.vitBase;
    if (nom === "apatris") {
      u.cap = 0;
      if (E(u, 2)) { u.spd += eido(u, 2)[2] * u.vitBase; u.cap = eido(u, 2)[3]; }
    }
    return u;
  };

  KITS.luminescence = {
    make: creer("luminescence", "fire", 100),
    ult(s, a, free = false) {
      if (etat(s, a) !== "rupt" || !(free || a.energy >= a.ecost)) return;
      if (!free) a.energy = 0;
      const p = comp(a, "160103");
      a.enUlt = true;
      energieUlt(a, 0);
      if (E(a, 2) && s.enc) { // robustesse fixe : part de la robustesse max d'origine
        const [v, min, max] = eido(a, 2);
        for (const e of s.enc.vivants()) s.hit(a, 0, "fire", [[e, 0, Math.max(min, Math.min(max, v * (e.toughOrig || e.toughMax)))]], { kind: "other", attack: false, robFixe: true });
      }
      s.hit(a, 0, "fire", tous(p[0], 30), { kind: "ult", contra: 30 });
      rebonds(s, a, p[2], p[3], p[1], "ult", true);
      a.enUlt = false;
      mom(s, a);
      tribbieFua(s, a);
    },
    turn(s, a) {
      if (!s.tourSupEnCours) a.e2Pris = false;
      if (etat(s, a) === "rupt") {
        const p = comp(a, "160109");
        a.renfEnCours = true;
        s.hit(a, 0, "fire", tous(p[0], 20), { kind: "skill", contra: 20, renf: true });
        rebonds(s, a, p[1], p[2], p[3], "skill", true, true);
        a.renfEnCours = false;
        a.lastSkill = true;
        return;
      }
      if (s.peutPC()) {
        s.depensePC();
        const p = comp(a, "160102");
        s.hit(a, 0, "fire", tous(p[1], 20), { kind: "skill", contra: 20 });
        rebonds(s, a, p[2], p[0], p[3], "skill", false);
        a.lastSkill = true;
        return;
      }
      s.hit(a, 0, "fire", [["boss", comp(a, "160101")[0], 10]], { kind: "basic", contra: 10 });
      s.gagnePC();
      a.lastBasic = true;
    },
  };
  /** Coups supplémentaires : ennemi au hasard, ou celui qui a le plus de PV. */
  function rebonds(s, a, n, m, rob, kind, plusDePV, renf = false) {
    for (let i = 0; i < n; i++) {
      if (s.enc && (s.enc.finie || !s.enc.vivants().length)) return;
      const c = plusDePV && s.enc ? s.enc.vivants().filter((e) => !e.inselectable).sort((x, y) => y.hp - x.hp)[0] || "boss" : plusDePV ? "boss" : cibleAlea(s);
      s.hit(a, 0, "fire", [[c, m, rob]], { kind, attack: false, contra: rob, renf });
    }
  }

  /** Points de « Cap » d'Apatris. */
  function cap(a, n) { a.cap = Math.min(comp(a, "160202")[3] + (E(a, 2) ? 10 : 0), a.cap + n); }
  function designer(s, a, cible) {
    const u = cible || (a.second && s.get(a.second) && s.get(a.second).alive && s.get(a.second)) || lum(s) || cibleSoutien(s, a), p = comp(a, "160202");
    a.second = u.name;
    if (finalite(s)) charge(s, p[1]); else if (u.ecost) gainFixe(s, u, p[0]);
    a.traversee = p[2];
    s.cibler(a, [u]);
    s.gain(a, 30);
    if (E(a, 1)) { a.traversee -= 1; s.suivre(() => renforcee(s, a, true)); }
  }
  function renforcee(s, a, suivi) {
    if (!a.alive || (s.enc && (s.enc.finie || !s.enc.vivants().length))) return;
    const p = comp(a, "160209"), kind = suivi ? "fua" : "skill", o = { kind };
    cap(a, p[1]);
    if (s.enc) for (const e of s.enc.vivants()) {
      if (E(a, 1)) malus(e, "DefenceAddedRatio", -eido(a, 1)[0], eido(a, 1)[1], "apaE1");
      if (a.cone5) malus(e, "AllDamageTypeTakenRatio", a.cone5[1], a.cone5[2], "apaTourbillon");
    }
    s.hit(a, a.atk * p[0], "phys", tous(1, 10), o);
    if (E(a, 6)) for (let i = 0; i < eido(a, 6)[2]; i++) s.hit(a, a.atk * eido(a, 6)[3], "phys", [[cibleAlea(s), 1, 0]], { ...o, attack: false });
    s.gain(a, 30);
  }
  /** Malus sur un ennemi, durée remise s'il l'a déjà. */
  function malus(e, prop, v, tours, mod) {
    e.fx = (e.fx || []).filter((x) => x.mod !== mod);
    e.fx.push({ prop, v, n: 1, mod, fin: tours });
  }
  function ouverture(s, a) {
    if ((a.ouv || 0) >= comp(a, "160204")[5]) return;
    a.ouv = (a.ouv || 0) + 1;
    const u = a.second && s.get(a.second);
    if (u) u.buffs.apaOuv = s.tours(u, comp(a, "160204")[4]);
    renforcee(s, a, true);
  }
  KITS.apatris = {
    make: creer("apatris", "phys", 220),
    ult(s, a, free = false) {
      if (!free && a.energy < a.ecost) return;
      if (!free) a.energy = energieUlt(a, 5);
      const p = comp(a, "160203");
      cap(a, p[3]);
      for (const x of s.allies) if (x.alive) x.buffs.apaPen = s.tours(x, p[1]);
      if (T(a, 2)) s.gagnePC();
      s.hit(a, a.atk * p[2], "phys", tous(1, 20), { kind: "ult" });
      mom(s, a);
      tribbieFua(s, a);
    },
    turn(s, a) {
      a.suiviUlt = false; a.ouv = 0;
      if (E(a, 6)) a.a2Pris = false;
      if (a.traversee > 0 && --a.traversee === 0) { a.a2Pris = false; if (!E(a, 1)) a.cap *= 0.25; }
      if (a.traversee > 0) { renforcee(s, a, false); a.lastSkill = true; return; }
      if (s.peutPC()) { s.depensePC(); designer(s, a); a.lastSkill = true; return; }
      s.hit(a, a.atk * comp(a, "160201")[0], "phys", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
      a.lastBasic = true;
    },
  };

  /** Attaque du Pionnier : multiplicateur d'ATQ (contretemps) ou de contre-rupture selon son état. */
  function frappe(s, t, atq, rupt, cibles, tg, o) {
    const et = etat(s, t);
    if (s.enc) for (const e of new Set(cibles.length > 1 ? s.enc.vivants() : [s.enc.slot(cibles[0][0])])) if (e) { // 1 faiblesse que l'ennemi n'a pas, d'abord parmi les éléments de l'équipe
      const l = ELEMS.filter((x) => !s.hasWeak(e, x)), eq = l.filter((x) => s.allies.some((y) => y.elem === x));
      if (l.length) implanter(s, e, s.choice(eq.length ? eq : l), comp(t, "801104")[0]);
      if (E(t, 4) && nbFaiblesses(s, e) >= eido(t, 4)[0]) t.buffs.tbE4 = s.tours(t, eido(t, 4)[2]);
    }
    if (et === "rupt") s.hit(t, 0, "wind", cibles.map(([c, m, r]) => [c, m * rupt, r]), { ...o, contra: tg });
    else s.hit(t, t.atk * atq, "wind", cibles, { ...o, contretemps: true });
    if (et && o.attack !== false && T(t, 2) && s.fin.a4 < trace(t, 2)[0]) { s.fin.a4 += 1; charge(s, trace(t, 2)[1]); }
  }
  function suiviPionnier(s, t) {
    const p = comp(t, "801104");
    if ((t.charge || 0) < p[2] || t.enSuivi) return;
    t.charge -= p[2]; t.enSuivi = true;
    s.nouvelleCapa();
    const o = { kind: "fua", tbSuivi: true, dmg_bonus: T(t, 1) && etat(s, t) === "temps" ? trace(t, 1)[1] : 0 };
    frappe(s, t, p[3], p[4], tous(1, 20), 20, o);
    if (s.enc) for (const e of s.enc.vivants()) if (nbFaiblesses(s, e) >= p[7]) {
      if (etat(s, t) === "rupt") s.hit(t, 0, "wind", [[e, p[5], 5]], { ...o, attack: false, contra: 5 });
      else s.hit(t, t.atk * p[6], "wind", [[e, 1, 5]], { ...o, attack: false, contretemps: true });
    }
    s.gain(t, 5);
    t.enSuivi = false;
  }
  KITS.mcfinalite = {
    make: creer("mcfinalite", "wind", 110),
    ult(s, a, free = false) {
      if (!free && a.energy < a.ecost) return;
      if (!free) a.energy = energieUlt(a, 5);
      const p = comp(a, "801103");
      charge(s, p[1]);
      if (E(a, 1) && s.enc) for (const e of s.enc.vivants()) malus(e, "ContretempsSubis", eido(a, 1)[0], eido(a, 1)[1], "tbE1");
      frappe(s, a, p[0], p[2], tous(1, 20), 20, { kind: "ult" });
      mom(s, a);
      tribbieFua(s, a);
    },
    turn(s, a) {
      s.fin.tb5 = 0;
      const h = a.heraut && s.get(a.heraut);
      a.charge = (a.charge || 0) + comp(a, "801104")[1];
      if (!(h && h.alive) && s.peutPC()) {
        s.depensePC();
        const u = lum(s) || cibleSoutien(s, a);
        a.heraut = u.name;
        vitesses(s);
        s.cibler(a, [u]);
        s.gain(a, 30);
        a.lastSkill = true;
        return;
      }
      const p = comp(a, "801101");
      if (T(a, 3)) a.charge += 1;
      frappe(s, a, p[0], p[1], [["boss", 1, 10]], 10, { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
      a.lastBasic = true;
    },
  };

  const techniques = {
    luminescence: { g: "etat", prio: 80, f() {}, vague(s, u) { const [rob, m] = comp(u, "160107"); s.hit(u, 0, "fire", tous(m, rob), { kind: "technique", attack: false, contra: rob }); } },
    apatris: { g: "dimension", prio: 80, f(s, u) { cap(u, comp(u, "160207")[1]); designer(s, u); } },
    mcfinalite: { g: "soutien", prio: 80, f(s, u) { const p = comp(u, "801107"); charge(s, p[0] + (mene(s, u) ? p[1] : 0)); } },
  };
  return { techniques, verif, bonus, coup, rupture, perce, be, robustesse, rompue, recuperable, reduction, apresUlt, apresAction, charge, plein: (s) => charge(s, MAX) };
}
export const VIT_ATQ_BETA = { luminescence: [105, false], apatris: [102, true], mcfinalite: [106, true] };
export const DEFAUTS_BETA = { luminescence: { hp: 3818, atk: 1406, df: 1094, spd: 157, cr: 0.53, cd: 1.8, brk: 1.7 }, apatris: { hp: 3203, atk: 2796, df: 948, spd: 152, cr: 0.25, cd: 1.86 }, mcfinalite: { hp: 3363, atk: 1531, df: 1111, spd: 154, cr: 0.85, cd: 1.04, brk: 0.75 } };
