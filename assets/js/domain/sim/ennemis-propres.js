/**
 * Comportements propres à certains ennemis, lus dans leurs fichiers (Config/ConfigAbility/Monster/<modèle>_Ability.json) et que la lecture automatique
 * (malus, effets, appels de capacites.json) ne traduit pas. Une entrée par fichier d'IA :
 *   caps   { cle: (s, e, c) => true si la capacité est entièrement jouée ici }
 *   avant  (s, e, c, vivants)  avant ses DGT (photographie de l'état des cibles)
 *   apres  (s, e, c, cibles)   après les DGT et les effets d'une de ses attaques
 *   debut  (s, e)              arrivée en combat
 *   debutTour(s, e)            début de son tour
 *   avantTouche(s, e, a)       avant chaque coup reçu de notre équipe (hors DoT)
 *   comi   (s, e)              une comicompétence de notre équipe commence
 *   finTour(s, e)              fin de son tour
 *   rupture(s, e) / mort(s, e)
 *   subi   (s, e, coups, total) après une attaque de notre équipe qui l'a touché (coups : { owner, kind, attack… }, total : DGT reçus hors DoT et Rupture)
 * et, pour toute l'équipe ennemie : allieAttaque(s, a, kind, touches) et allieCompetence(s, a).
 */
import { attaqueEnnemie, capEnn, gardienLibre as libre, noterRetard, porteMod, etatDissipe, tuerEnnemis, gainPanache, dgtCamp, explosionFrappe } from "./battle.js";

const ia = (e) => e.d.ia;
/** Capacité insérée : jouée dès que l'action en cours est finie (enc.arrivees). */
export function differer(s, f) { (s.enc.differe ||= []).push(f); s.enc.aFrais = true; }
const cap = (s, e, cle) => capEnn(s, e, cle);
const vivants = (s, sauf) => s.enc.champ.filter((x) => x.alive && x !== sauf && !x.horsPlace);
const marque = (a, m) => { (a.malus ||= []).push(m); };
const demarque = (s, nom, src) => { for (const a of s.allies) if (a.malus) a.malus = a.malus.filter((m) => !(m.nom === nom && (!src || m.src === src))); };

/* --- Ombre gardienne (Monster_XP_Elite02_00) : Édits posés sur nos personnages (mnémesprits exclus), 1 tour ---------------------------------------- */
const EDIT = { Skill03: ["Monster_XP_Elite02_00_Edict01", "attaquer l'Ombre"], Skill04: ["Monster_XP_Elite02_00_Edict02", "l'ATQ normale"], Skill05: ["Monster_XP_Elite02_00_Edict03", "la compétence"] };
function poserEdit(s, e, c) {
  noterRetard(e, c);
  const [nom, quoi] = EDIT[c.cle];
  for (const a of s.cibles()) if (!a.mem && !porteMod(s, a, nom)) marque(a, { nom, type: "edit", src: e, tours: 1, finTour: true, controle: false, dot: false, dissipable: false });
  s.say(`${e.nom} : ${c.nom} (interdit : ${quoi})`);
  return true;
}
/** Interdit bravé : l'Édit tombe, et l'Ombre (ni contrôlée ni en Rupture) insère Skill07 sur le personnage. */
function punir(s, a, m) {
  a.malus = a.malus.filter((x) => x !== m);
  const e = m.src;
  differer(s, () => { const c = cap(s, e, "Skill07"); if (c && e.alive && a.alive && libre(e)) attaqueEnnemie(s, e, { ...c, cible: "unique", surCibles: [a] }); });
}
const edit = (a, n) => (a.malus || []).find((m) => m.type === "edit" && m.nom === `Monster_XP_Elite02_00_Edict0${n}`);

/* --- Portefoudre (Monster_AML_Elite01_01) ----------------------------------------------------------------------------------------------------------- */
const VISE = "MMonster_AML_Elite01_01_DOTAim";
const faille = (a) => (a.malus || []).some((m) => m.type === "faille");

/* --- Insatiable vanité (Monster_W3_Ghost_00) : Couronne d'illusion ----------------------------------------------------------------------------------- */
const COURONNE = "MMonster_W3_Ghost_00_Skill01_Parasitize_Target";

/* --- Canonnier (Monster_W1_Soldier04_00) : un coéquipier soutenu ------------------------------------------------------------------------------------- */
const SOUTENU = "MMonster_W1_Soldier04_00_SkillP01_Supported";
function soutenir(s, e) {
  const l = vivants(s, e).filter((x) => !(x.soutiens && x.soutiens.has(e)));
  const x = l.length ? s.choice(l) : null;
  if (!x) return;
  (x.soutiens ||= new Set()).add(e);
  (x.iaMods ||= new Set()).add(SOUTENU);
  s.say(`${e.nom} : soutien à ${x.nom}`);
}
function finSoutien(s, e) {
  for (const x of s.enc.champ) if (x.soutiens && x.soutiens.delete(e) && !x.soutiens.size && x.iaMods) x.iaMods.delete(SOUTENU);
}

const NIHILITE = "MMonster_AML_Minion03_00_Target";
function finNihilite(s, e) { demarque(s, NIHILITE, e); if (s.g.verrouTous && s.g.verrouTous.src === e) s.g.verrouTous = null; }

export const PROPRES = {
  get "Monster_W2_Argenti_00_AI.json"() { return ARGENTI; },
  // Rôdeur brûlant : seule la variante 1023011 remet son compteur à 1 à la Rupture (OnBeingBreak).
  "Monster_W1_Mecha04_01_AI.json": {
    rupture(s, e) { if (e.d.id === 1023011) { const v = { Monster_W1_Mecha_Fire_AICounter_01: 1 }; if (e.iaEtat) Object.assign(e.iaEtat.vars, v); else e.iaDepart = v; } },
  },
  "Monster_XP_Elite02_00_AI.json": { caps: { Skill03: poserEdit, Skill04: poserEdit, Skill05: poserEdit } },
  "Monster_AML_Elite01_01_AI.json": {
    caps: {
      Skill04(s, e, c) { // vise les porteurs de Faille du vent ; OneMorePerTurn retiré jusqu'à Skill01, Skill05 ou Skill06
        noterRetard(e, c);
        for (const a of s.cibles()) if (faille(a)) marque(a, { nom: VISE, type: "vise", src: e, tours: 99, controle: false, dot: false, dissipable: false });
        s.say(`${e.nom} : ${c.nom}`);
        return true;
      },
      Skill05(s, e, c) {
        const l = s.cibles().filter((a) => porteMod(s, a, VISE));
        noterRetard(e, c);
        if (l.length) attaqueEnnemie(s, e, { ...c, cible: "tous", surCibles: l, malus: [] }); // le renouvellement de Faille est réservé à 8003051
        demarque(s, VISE, e);
        return true;
      },
      Skill06(s, e, c) { noterRetard(e, c); demarque(s, VISE, e); s.say(`${e.nom} : ${c.nom} échoue`); return true; },
    },
    // ListenPoison : +8 % d'ATQ par coup porté à une cible déjà sous Faille du vent (OnBeforeHit), 2 tours, 5 cumuls, Stacking Replace ; retiré à la Rupture.
    avant: (s, e, c, live) => { e.faillesAvant = new Set(live.filter(faille)); },
    apres(s, e, c, cibles) {
      const n = cibles.filter((a) => e.faillesAvant && e.faillesAvant.has(a)).length;
      const p = n && (cap(s, e, "PassiveSkillInitiate") || {}).params;
      if (!p) return;
      const mod = "MMonster_AML_Elite01_01_AttackAdd";
      const x = (e.fx ||= []).find((y) => y.mod === mod) || (e.fx.push({ mod, prop: "AttackAddedRatio", v: p[0], n: 0, src: e, rupture: true }), e.fx[e.fx.length - 1]);
      x.n = Math.min(p[2], x.n + n);
      x.fin = p[1] + (e.enAction ? 1 : 0);
    },
    // Rupture : action retardée de 50 % de plus, compteurs de l'IA remis à 3 et 1 (Marcheur du vent d'abord).
    rupture(s, e) {
      demarque(s, VISE, e);
      e.av += 5000 / e.spd;
      const v = { Monster_AML_Elite01_01_AICounter_01: 3, Monster_AML_Elite01_01_AICounter_02: 1 };
      if (e.iaEtat) Object.assign(e.iaEtat.vars, v); else e.iaDepart = v;
    },
    mort: (s, e) => demarque(s, VISE, e),
  },
  // Distorseur (Monster_AML_Minion03_00) : une cible tirée au sort, DGT subis +params[1], visée par tout son camp jusqu'à sa Skill02 (qui la vise encore) ou sa mort.
  "Monster_AML_Minion03_00_AI.json": {
    caps: {
      Skill01(s, e, c) {
        noterRetard(e, c);
        const l = s.cibles(), u = l.length ? s.choice(l) : null;
        if (!u) return true;
        s.g.verrouTous = { u, src: e, garde: true };
        marque(u, { nom: NIHILITE, type: "nihilite", src: e, tours: 99, subis: c.params[1], controle: false, dot: false, dissipable: false });
        s.say(`${e.nom} : ${c.nom} sur ${u.name}`);
        return true;
      },
    },
    apres(s, e, c) { if (c.cle === "Skill02") finNihilite(s, e); },
    mort: finNihilite,
  },
  "Monster_W3_Ghost_00_AI.json": {
    caps: {
      Skill01(s, e, c) {
        const l = vivants(s, e).filter((x) => ia(x) !== ia(e) && !porteMod(s, x, COURONNE));
        noterRetard(e, c);
        const x = l.length ? s.choice(l) : null;
        if (!x) return true;
        const p = (cap(s, e, "SkillP01") || { params: [0.35, 1] }).params;
        etatDissipe(x);
        (x.iaMods ||= new Set()).add(COURONNE);
        x.couronne = { soin: p[0], rupture: p[1], poses: ["fire", "phys"].filter((el) => !x.faibles.has(el)) };
        for (const el of x.couronne.poses) x.faibles.add(el);
        if (x.broken) x.broken = false;
        x.tough = x.toughMax;
        s.say(`${e.nom} : ${c.nom} sur ${x.nom}`);
        (e.aMourir ||= []).push(e); // ForceKill
        return true;
      },
    },
  },
  "Monster_W1_Soldier04_00_AI.json": {
    debut: (s, e) => { if (libre(e)) soutenir(s, e); },
    caps: { Skill02(s, e, c) { noterRetard(e, c); soutenir(s, e); return true; } },
    rupture: finSoutien,
    mort: finSoutien,
  },
};

/* --- Pièce de performance (Monster_Company_Coin, Monster_Company_Coin_Elite) : agents de la Paix interastrale et Chef d'équipe -------------------------
 * CoinPassive (OnAfterAttack) : sans pièce, il en gagne une ; avec, la pièce sert à cette attaque et tombe (OnAfterAttack de la pièce). DGT +v par pièce.
 * Rupture ou coup fatal par notre équipe : l'assaillant prend les pièces (Coin_Avater, 3 au plus), DGT +v chacune jusqu'à la fin de sa prochaine attaque
 * de tour ou d'ultime (les suivis ne la consomment pas). */
const PIECE = /^Monster_Company_Coin/;
function piece(s, e, v, n = 1) {
  const mod = propreDe(e) === CHEF ? "Monster_Company_Coin_Elite" : "Monster_Company_Coin"; // noms du jeu : Esprit d'équipe (effet lu) pose la même
  const x = (e.fx ||= []).find((y) => y.mod === mod);
  if (x) x.n = Math.min(3, x.n + n); else e.fx.push({ mod, prop: "AllDamageTypeAddedRatio", v, n: Math.min(3, n), src: e });
}
const pieces = (e) => { const x = (e.fx || []).find((y) => PIECE.test(y.mod)); return x ? x.n || 1 : 0; };
const sansPiece = (e) => { if (e.fx) e.fx = e.fx.filter((y) => !PIECE.test(y.mod)); };
function volerPiece(s, e, v) {
  const n = pieces(e);
  if (!n) return;
  sansPiece(e);
  const d = s.dernierAttaquant, a = d && d.mem ? d.owner : d;
  if (!a || !a.alive || !s.allies.includes(a)) return;
  const m = Math.min(3, ((a.pieces && a.pieces.n) || 0) + n);
  a.dmg += v * m - (a.pieces ? a.pieces.n * a.pieces.v : 0);
  a.pieces = { ...(a.pieces || {}), n: m, v, neuve: true };
  s.say(`${a.name} vole ${n} point(s) de performance à ${e.nom}`);
  differer(s, () => { if (a.pieces) a.pieces.neuve = false; });
}
const valeurPiece = (s, e) => ((cap(s, e, "PassiveSkill01") || cap(s, e, "PassiveSkillInitiate") || { params: [0.5] }).params[0]);
const AGENT = {
  apres(s, e, c) { if (c.mult === 0 || !(c.params && c.params[0] > 0) || !c.elem) return; if (pieces(e)) sansPiece(e); else piece(s, e, valeurPiece(s, e)); },
  rupture: (s, e) => volerPiece(s, e, valeurPiece(s, e)),
  mort: (s, e) => volerPiece(s, e, valeurPiece(s, e)),
};
const agent = (x) => propreDe(x) === AGENT;
const CHEF = {
  ...AGENT,
  caps: {
    Skill04(s, e, c) { // vole les pièces des agents
      noterRetard(e, c);
      let n = 0;
      for (const x of vivants(s, e)) if (agent(x) && pieces(x)) { n += pieces(x); sansPiece(x); }
      if (n) piece(s, e, valeurPiece(s, e), n);
      s.say(`${e.nom} : ${c.nom} (${n})`);
      return true;
    },
  },
  apres(s, e, c, cibles) {
    if (c.cle === "Skill05") return;
    AGENT.apres(s, e, c, cibles);
  },
};

/* --- Mnémesprit d'ichor (Monster_W2_Beast01_04) : après son attaque, SkillP01[0] des DGT infligés à chaque cible reviennent au début de son tour (DoT, ByBaseDamage). */
const SANG = {
  debut: (s, e) => { e.sangImpur = (cap(s, e, "SkillP01") || { params: [0.5] }).params[0]; },
  mort(s, e) { // SkillP02 : les deux voisins vivants prennent la Tache
    const i = s.enc.champ.indexOf(e);
    if (e.sangImpur) for (const x of [s.enc.champ[i - 1], s.enc.champ[i + 1]]) if (x && x.alive && !x.horsPlace) x.sangImpur = e.sangImpur;
  },
};
function sangApres(s, e) {
  const l = e.dgtFaits; e.dgtFaits = null;
  if (l) for (const [a, d] of l) if (a.alive && !a.parti && d > 0) marque(a, { nom: "Tache de sang impur", type: "sang", dot: true, controle: false, dissipable: true, total: d * e.sangImpur, tours: 1, src: e });
}

/* --- Poubelle (Monster_W3_Junk_00) : une Faiblesse du type de l'attaquant par attaque (2 au plus) ; la Rupture l'élimine. Skill02 est lue comme effet. ----- */
const POUBELLE = {
  avantTouche(s, e, a) {
    const el = a && (a.mem && a.owner ? a.owner.elem : a.elem);
    if (!el || (e.faiblessesPosees || 0) >= 2 || e.faibles.has(el)) return;
    e.faiblessesPosees = (e.faiblessesPosees || 0) + 1;
    e.faibles.add(el);
    s.say(`${e.nom} : Faiblesse ${el}`);
  },
  rupture: (s, e) => differer(s, () => { if (e.alive) tuerEnnemis(s, e, [e]); }),
};

/* --- Brigade des magical girls (Monster_W5_Magical_00) : Jour de pluie → Jour radieux après des comidégâts ou une comicompétence ------------------------- */
function soleil(s, e) {
  if (e.soleil || !e.alive) return;
  e.soleil = 1;
  const p = cap(s, e, "PassiveSkill01").params;
  differer(s, () => { if (!e.alive) return; gainPanache(s, p[1]); e.av += (p[2] * 10000) / e.spd; e.soleil = 2; s.say(`${e.nom} : Jour radieux`); });
}
const MAGIQUE = {
  subi(s, e, coups) { if (coups.some((x) => x.kind === "elation")) soleil(s, e); },
  comi: soleil,
  debutTour(s, e) { if (e.soleil === 2) e.soleil = 0; },
  mort(s, e) {
    let beau = e.soleil;
    if (!beau && s.enc.kindCoup === "elation") { beau = true; gainPanache(s, cap(s, e, "PassiveSkill01").params[1]); } // OnBeforeMortallyWonded
    const c = cap(s, e, beau ? "Skill03" : "Skill02");
    if (!c) return;
    if (beau) {
      for (const a of s.cibles()) if (!a.parti) { a.cd += c.params[0]; marque(a, { nom: c.nom, type: "radieux", cd: -c.params[0], tours: c.params[1], finTour: true, controle: false, dot: false, dissipable: false, src: e }); }
      s.say(`${e.nom} : ${c.nom}`);
    } else differer(s, () => {
      const l = s.cibles();
      if (l.length) attaqueEnnemie(s, e, { ...c, params: [c.params[3]], mult: c.params[3], cible: "tous", surCibles: [s.cibleBoss(l), ...[0, 0, 0, 0].map(() => s.choice(l))],
        malus: [{ type: "choc", chance: c.params[2], tours: c.params[1], v: c.params[0], elem: "light", sur: "touches" }] });
    });
  },
};

/* --- Automate scarabée (Monster_W1_Mecha01_01) : Monster_Mecha_BlockDamage sur lui-même avant son attaque (barrière d'une attaque, DoT exclus, MuteBreak). ----- */
const SCARABEE = { avant: (s, e, c) => { if (c.cle === "Skill01") e.barrierePleine = true; } };

/* --- Chien-bulle (Monster_W2_Beast01_03) : un cumul par attaque et par DoT subis (SkillP01[0] au plus) ; DGT Skill01[0] + Skill01[1] par cumul ; à sa mort, Saignement des voisins. */
const maxFeli = (s, e) => (cap(s, e, "SkillP01") || { params: [4] }).params[0];
const CHIEN = {
  subi: (s, e) => { e.felicite = Math.min(maxFeli(s, e), (e.felicite || 0) + 1); },
  dot: (s, e) => { e.felicite = Math.min(maxFeli(s, e), (e.felicite || 0) + 1); },
  avantCap: (s, e, c) => (c.cle === "Skill01" && c.params.length > 1 ? { ...c, mult: c.params[0] + c.params[1] * (e.felicite || 0) } : c),
  mort(s, e) { // Skill02 : [tours de VIT, VIT, tours du Saignement, part des PV max de la cible par cumul, plafond (PV max du Chien-bulle), part de l'explosion]
    const c = cap(s, e, "Skill02"), n = e.felicite || 0;
    if (!c || !n) return;
    const i = s.enc.champ.indexOf(e), p = c.params;
    for (const x of [s.enc.champ[i - 1], s.enc.champ[i + 1]]) if (x && x.alive && !x.horsPlace) (x.saignCamp ||= []).push({ src: e, tours: p[2], part: Math.min(x.max * p[3] * n, e.max * p[4]) / e.max });
  },
};

/* --- Statues d'Argenti (Monster_W2_ArgentiTotem_01 et _02), hors combat du Chevalier d'argent. Âme libérée (MMonster_W2_Argenti_00_Power) :
 * posée par Argenti (Skill04) sur une statue qui ne l'a pas encore, sinon au hasard, Skill04[0] tours ; elle agit tout de suite pour 3024011 et 302401100 seulement. */
function finAme(s, e) { if (e.ame && --e.ame <= 0) { e.ame = 0; if (e.iaMods) e.iaMods.delete("MMonster_W2_Argenti_00_Power"); } }
const estArgenti = (x) => /^Monster_W2_Argenti_00/.test(ia(x) || "");
const cumuls = (s, e, v, n, tours) => {
  const mod = "MMonster_Argenti_DamageUP", l = (e.fx ||= []), x = l.find((y) => y.mod === mod);
  if (x) { x.n += n; x.fin = tours; } else l.push({ mod, prop: "AllDamageTypeAddedRatio", v, n, fin: tours, src: e });
};
const HONNEUR = { // le bonus du tueur (SkillP01) est posé par effetsMort
  finTour: finAme,
  caps: {
    Skill01(s, e, c) {
      noterRetard(e, c);
      const x = vivants(s, e).find(estArgenti);
      if (x) { cumuls(s, x, c.params[0], c.params[e.ame ? 2 : 1], c.params[3]); s.say(`${e.nom} : ${c.nom} sur ${x.nom}`); }
      return true;
    },
  },
};
const BOUCLIER = {
  caps: {
    Skill01(s, e, c) {
      noterRetard(e, c);
      const l = e.ame ? vivants(s) : vivants(s, e).filter(estArgenti).slice(0, 1);
      for (const x of l) x.barrierePleine = true;
      if (l.length) s.say(`${e.nom} : ${c.nom} (${l.length})`);
      return true;
    },
  },
  finTour: finAme,
  mort(s, e) { // SkillP01 : l'assaillant (toute l'équipe avec l'Âme libérée) est protégé d'une attaque (BlockDamageExcludeDot)
    const d = s.dernierAttaquant;
    for (const a of e.ame ? s.cibles() : [d]) if (a && a.alive) { a.barriereAlliee = true; s.say(`${a.name} : Barrière`); }
  },
};
const LANCE = {
  avantCap: (s, e, c) => (c.cle === "Skill01" && e.ame ? { ...c, mult: c.params[1] } : c),
  finTour: finAme,
  mort(s, e) { // SkillP01 : [part, robustesse, part et robustesse avec l'Âme libérée], à tout son camp
    const p = (cap(s, e, "SkillP01") || {}).params;
    if (!p) return;
    const x = { elem: "phys", part: p[e.ame ? 2 : 0], robV: p[e.ame ? 3 : 1] };
    differer(s, () => { for (const y of vivants(s, e)) explosionFrappe(s.enc, e, y, x); });
  },
};
const ARGENTI = {
  caps: {
    Skill04(s, e, c) {
      noterRetard(e, c);
      const l = vivants(s, e).filter((x) => STATUES[x.d.id]), sans = l.filter((x) => !x.ame), x = l.length ? s.choice(sans.length ? sans : l) : null;
      if (x) {
        x.ame = c.params[0];
        (x.iaMods ||= new Set()).add("MMonster_W2_Argenti_00_Power");
        if (e.d.id === 3024011 || e.d.id === 302401100) x.av = 0;
        s.say(`${e.nom} : ${c.nom} sur ${x.nom}`);
      }
      return true;
    },
  },
};

/** Par compétence plutôt que par fichier d'IA : modèles qui partagent l'IA commune. */
const PAR_CAPACITE = { 803301007: CHEF, 803201002: AGENT, 803202002: AGENT, 406202002: SANG, 300205003: POUBELLE, 501210004: MAGIQUE, 101203001: SCARABEE, 300203003: CHIEN };
/** Statues : seulement celles d'Argenti (le Chevalier d'argent a les siennes, chevStatue…). */
const STATUES = { 3021020: HONNEUR, 3021030: LANCE, 3021040: BOUCLIER };

/* --- Accroches communes ------------------------------------------------------------------------------------------------------------------------------ */
export function propreDe(e) {
  if (e.propre !== undefined) return e.propre;
  const k = (e.d.competences || []).map((id) => String(id).split("v")[0]).find((id) => PAR_CAPACITE[id]);
  return (e.propre = PROPRES[ia(e)] || (k && PAR_CAPACITE[k]) || STATUES[e.d.id] || null);
}
export function jouerPropre(s, e, c) { const p = propreDe(e); return !!(p && p.caps && p.caps[c.cle] && p.caps[c.cle](s, e, c)); }
export function avantPropre(s, e, c, live) { const p = propreDe(e); if (p && p.avant) p.avant(s, e, c, live); }
export function apresPropre(s, e, c, cibles) {
  const p = propreDe(e);
  if (p && p.apres) p.apres(s, e, c, cibles);
  if (e.sangImpur) sangApres(s, e);
  if (e.soutiens && e.soutiens.size && e.enAction && cibles.length) for (const k of [...e.soutiens]) { // attaque pendant son propre tour
    const c2 = cap(s, k, "SkillP01"), a = cibles[0];
    finSoutien1(e, k);
    if (c2 && k.alive && libre(k)) differer(s, () => { if (k.alive && a.alive && libre(k)) attaqueEnnemie(s, k, { ...c2, cible: "unique", surCibles: [a] }); });
  }
}
function finSoutien1(x, k) { x.soutiens.delete(k); if (!x.soutiens.size && x.iaMods) x.iaMods.delete(SOUTENU); }
export function rupturePropre(s, e) {
  const p = propreDe(e);
  if (e.couronne) { for (const el of e.couronne.poses) e.faibles.delete(el); e.couronne = null; e.iaMods.delete(COURONNE); }
  if (p && p.rupture) p.rupture(s, e);
}
export function mortPropre(s, e) {
  const p = propreDe(e);
  if (p && p.mort) p.mort(s, e);
  const c = s.enc.champ.filter((x) => x.alive && x !== e); // Insatiable vanité seule : elle disparaît
  if (c.length && c.every((x) => ia(x) === "Monster_W3_Ghost_00_AI.json")) differer(s, () => { const l = c.filter((x) => x.alive); if (l.length) tuerEnnemis(s, l[0], l); });
}
/** Capacité ajustée avant d'être jouée (multiplicateur dépendant de l'état). */
export function ajusterPropre(s, e, c) { const p = propreDe(e); return p && p.avantCap ? p.avantCap(s, e, c) : c; }
/** Un DoT de notre équipe vient de le toucher. */
export function dotPropre(s, e) { const p = propreDe(e); if (p && p.dot) p.dot(s, e); }
export function debutTourPropre(s, e) {
  if (e.saignCamp) { // Monster_W2_Beast01_03_Bleed, OnPhase1
    for (const x of e.saignCamp) if (e.alive) { s.enc.blesser(e, dgtCamp(s.enc, x.src, e, x.part, "phys"), false, true); x.tours -= 1; }
    e.saignCamp = e.saignCamp.filter((x) => x.tours > 0);
    if (!e.alive) return;
  }
  const p = propreDe(e); if (p && p.debutTour) p.debutTour(s, e); }
/** Un coup de notre équipe arrive (avant ses DGT). */
export function avantTouchePropre(s, e, a) { const p = propreDe(e); if (p && p.avantTouche) p.avantTouche(s, e, a); }
export function finTourPropre(s, e) { const p = propreDe(e); if (p && p.finTour) p.finTour(s, e); }
export const ecouteSubi = (e) => !!(e.couronne || (propreDe(e) && propreDe(e).subi));
export function subiPropre(s, e, coups, total) {
  if (e.couronne && e.hp > 0 && !e.broken && total > 0) e.hp = Math.min(e.max, e.hp + total * e.couronne.soin);
  const p = propreDe(e);
  if (p && p.subi) p.subi(s, e, coups, total);
}
/** Une attaque de notre équipe commence (une fois par coup) : « touches » se remplit pendant l'attaque. */
export function allieComi(s) { for (const e of s.enc.champ) if (e.alive) { const p = propreDe(e); if (p && p.comi) p.comi(s, e); } }
export function allieAttaque(s, a, kind, touches) {
  if (a.pieces && !a.pieces.neuve && !a.pieces.finie && a.pieces.n > 0 && (kind === "basic" || kind === "skill" || kind === "ult")) { // Coin_Avater, OnAfterAttack
    const n = a.pieces.n;
    a.pieces.finie = true;
    differer(s, () => { a.dmg -= n * a.pieces.v; a.pieces.n -= n; a.pieces.finie = false; if (a.pieces.n <= 0) a.pieces = null; }); // celles volées pendant cette attaque restent
  }
  if (a.mem || !a.malus || !a.malus.some((m) => m.type === "edit")) return;
  const m2 = kind === "basic" && edit(a, 2);
  if (m2) punir(s, a, m2);
  const m1 = edit(a, 1);
  if (m1 && !m1.vu) { m1.vu = true; differer(s, () => { m1.vu = false; if (a.malus && a.malus.includes(m1) && touches && touches.has(m1.src)) punir(s, a, m1); }); }
}
export function allieCompetence(s, a) { const m = a && a.malus && edit(a, 3); if (m) punir(s, a, m); }
