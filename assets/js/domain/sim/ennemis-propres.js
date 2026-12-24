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
import { poserMalusEnnemi, phFin, dgtMalus, dfEff, attaqueEnnemie, capEnn, gardienLibre as libre, noterRetard, porteMod, etatDissipe, tuerEnnemis, gainPanache, dgtCamp, explosionFrappe, tourbillonFin, pommyDgt, U, changerVit, tourSupFile } from "./battle.js";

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
  get "Monster_W5_Fallen_00_AI.json"() { return YABULI; },
  get "Monster_W5_Witch_00_AI.json"() { return GERME; },
  get "Monster_W2_Kafka_00_IF03_AI.json"() { return MAITRESSE; },
  get "Monster_XP_Elite01_00_AI_IF.json"() { return BRASIER_IF; },
  get "Monster_XP_Elite01_01_AI_IF.json"() { return GLACE_IF; },
  get "Monster_XP_Elite01_00_AI.json"() { return BRASIER; },
  get "Monster_XP_Elite01_01_AI.json"() { return GLACE; },
  get "Monster_XP_Elite01_02_AI.json"() { return DEMON; },
  get "Monster_XP_Elite02_01_AI.json"() { return OMBRE; },
  get "Monster_W2_Beast02_01_AI.json"() { return LIMOGORILLE; },
  get "Monster_W3_Death_00_AI.json"() { return MORT; },
  get "Monster_W4_Unicorn_00_AI.json"() { return PEGASE; },
  get "Monster_W4_Griffin_00_AI.json"() { return GRIFFON; },
  get "Monster_W3_Dinosaur_01_AI_IF.json"() { return CARAPACE_IF; },
  get "Monster_W5_Pam_00_AI.json"() { return POMPOM; },
  get "Monster_W5_Pam_00_AI_FantasticStory.json"() { return POMPOM; },
  get "Monster_W5_PamPart_00_AI.json"() { return POMMY_ENNEMI; },
  get "Monster_W4_Serpent_00_AI.json"() { return SERPENTES; },
  get "Monster_W4_Serpent_01_AI.json"() { return JUGE; },
  get "Monster_W4_FireProwler_00_AI_IF.json"() { return VOLEUR_IF; },
  get "Monster_W4_FireProwler_01_AI_IF.json"() { return RECEPTACLE_IF; },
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
  if (l) for (const [a, d] of l) if (a.alive && !a.parti && d > 0 && (!e.sangSeul || a === e.sangSeul)) marque(a, { nom: "Tache de sang impur", type: "sang", dot: true, controle: false, dissipable: true, total: d * e.sangImpur, tours: 1, src: e });
}

/* --- Juge de l'Oubli (Monster_W4_Serpent_01) : Désignation du coupable (Skill06) puis Décapitation (Skill07) ------------------------------------------ */
const JUGE = {
  caps: {
    // Version de l'Ombre (IF_Passive) : quatre Phasianus au lieu de deux, si son camp compte moins de 5 unités (CharacterNumber lu une seule fois).
    Skill02(s, e, c) {
      if (!e.jugeIF) return false;
      noterRetard(e, c);
      if (s.enc.champ.filter((x) => x.alive).length < 5) for (const d of [c.params[0], c.params[3], c.params[0], c.params[3]]) {
        const x = s.enc.invoquerCle((e.d.invocVar || {}).SummonID || (e.d.invocations || [])[0], e);
        if (x) x.av = (d * 10000) / x.spd;
      }
      jugeEssaim(s, e);
      return true;
    },
    // Le joueur désigne l'allié ; en auto, BattleEvent 20030 (Avatar_BattleEvent20030_ComplexSkillAI) : note = PV actuels × bouclier (1 sans bouclier), mnémesprits exclus.
    Skill06(s, e, c) {
      noterRetard(e, c);
      const note = (a) => Math.max(1, a.hp) * Math.max(1, a.shield || 0);
      e.coupable = s.cibles().filter((a) => !a.mem).sort((a, b) => note(b) - note(a))[0] || null;
      s.say(`${e.nom} : ${c.nom}${e.coupable ? ` (${e.coupable.name})` : ""}`);
      return true;
    },
    // Désigné : params[0], puis params[2] des DGT subis au début de son tour (Tache de sang impur) ; tous les autres : params[1].
    Skill07(s, e, c) {
      let u = e.coupable; e.coupable = null;
      if (!u || !u.alive || u.parti) u = s.cibleBoss(s.cibles());
      const avant = e.sangImpur;
      e.sangImpur = c.params[2];
      e.sangSeul = u;
      attaqueEnnemie(s, e, { ...c, cible: "tous", multDe: (a) => (a === u ? c.params[0] : c.params[1]) });
      e.sangSeul = null;
      e.sangImpur = avant;
      return true;
    },
  },
  rupture(s, e) { // MMonster_W4_Serpent_01_Charge02, OnBeingBreak
    e.coupable = null;
    if (e.jugeIF) { otePar(e, DEF_JUGE); e.riposteFin = true; }
  },
  debut(s, e) {
    if (!cap(s, e, "SkillP03")) return; // version de l'Ombre seulement
    e.jugeIF = true;
    e.delabre = (cap(s, e, "SkillP04") || {}).params;
    s.enc.delabre = true;
    jugeScission(s, e);
  },
  debutTour(s, e) { if (e.riposteFin && !e.broken) { e.riposteFin = false; otePar(e, RIPOSTE); } },
  finTour(s, e) { if (e.jugeIF) { if (e.riposteFin && !e.broken) { e.riposteFin = false; otePar(e, RIPOSTE); } jugeEssaim(s, e); } },
  phase(s, e) {
    if (!e.jugeIF) return;
    for (const x of s.enc.champ) if (x.invocateur === e) { x.alive = false; x.hp = 0; }
    s.enc.champ = s.enc.champ.filter((x) => x.alive);
    e.av = 0; e.coupable = null; e.fx = [];
    if (e.iaEtat) Object.assign(e.iaEtat.vars, { AIFlag: 1, Phase_Flag: 2 });
    differer(s, () => jugeScission(s, e));
  },
};

/* --- Voleur de flammes de l'apocalypse (Ombre apocalyptique, Monster_W4_FireProwler_00_Ability_IF) --------------------------------------------------
 * Deux barres de robustesse. Tant qu'il est enchaîné, notre équipe ne peut pas les réduire (IF_LockStance) : chaque Réceptacle éliminé en retire
 * SkillP01[5]. Une barre vidée, ou 8 débuts de tour passés (LMCountDown), et il se libère (IF_Limit) : ATQ + SkillP01[0], VIT + SkillP01[1], une seule action
 * par tour, robustesse réductible, SkillP01[2] retiré par Réceptacle éliminé. Il se charge alors (6 cumuls en phase 1, Skill04[0] ensuite) avec quatre
 * Réceptacles qui agissent ; chacun éliminé retire un cumul puis revient (IF_HPBack) ; à 0 cumul, l'attaque part tout de suite. */
const VF_LIMITE = "MMonster_W4_FireProwler_00_IF_Limit", VF_BONUS = "MMonster_W4_FireProwler_01_IF_Bonus";
const vfiInvocs = (s, e, type) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && x.vfi && (!type || x.vfi === type));
function vfiVide(s, e, l = vfiInvocs(s, e)) { // ForceKill sous IF_DuringSkill : aucune réaction
  for (const x of l) {
    x.alive = false; x.hp = 0;
    for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) delete s.dots[k];
    if (s.enc.cible === x) s.enc.cible = null;
  }
  s.enc.champ = s.enc.champ.filter((x) => !l.includes(x));
}
function vfiInvoque(s, e, type) {
  const x = s.enc.invoquerCle((e.d.invocVar || {})[`SummonID_${type}`], e);
  if (x) { x.vfi = type; x.lie = true; }
  return x;
}
/** IF_Bonus : PV + SkillP03[1], action à SkillP03[0]. */
function vfiBonus(s, e, x) {
  const p = cap(s, e, "SkillP03").params;
  (x.iaMods ||= new Set()).add(VF_BONUS);
  x.max *= 1 + p[1]; x.hp = x.max;
  x.av = (p[0] * 10000) / x.spd;
}
/** IF_Activated03 : délai SkillP02[1], [3], [5] à tour de rôle, en plus du délai d'arrivée. */
function vfiReceptacle(s, e, base) {
  const x = vfiInvoque(s, e, 3), v = e.voleurIF;
  if (!x) return null;
  x.av = ((base + cap(s, e, "SkillP02").params[2 * v.rang - 1]) * 10000) / x.spd;
  v.rang = (v.rang % 3) + 1;
  return x;
}
function vfiCharge(s, e, c, n) {
  noterRetard(e, c);
  vfiVide(s, e);
  const v = e.voleurIF;
  v.cumuls += n; v.rang = 1; v.bonus = 2; e.omRetire = true;
  s.say(`${e.nom} : ${c.nom} (${v.cumuls} cumuls)`);
  const l = [0, 1, 2, 3].map(() => vfiReceptacle(s, e, 1)).filter(Boolean);
  if (l.length) vfiBonus(s, e, l[Math.floor(s.rand() * l.length)]);
  return true;
}
function vfiEnchaine(e) {
  const v = e.voleurIF;
  if (v.limite && v.vit) { changerVit(e, -v.vit); v.vit = 0; }
  v.limite = false; v.cumuls = 0;
  otePar(e, VF_LIMITE);
  e.iaMods.delete(VF_LIMITE);
  e.omRetire = false;
}
const VOLEUR_IF = {
  debut(s, e) {
    e.voleurIF = { cumuls: 0, assist: 1, limite: false, rang: 1, bonus: 2 };
    e.robParInvocation = 0; e.weakControl = true; e.iaMods ||= new Set();
  },
  debutTour(s, e) {
    if (e.broken) return;
    if (!e.voleurIF.limite) e.weakControl = true; // OnEndBreak
    const n = e.iaEtat ? e.iaEtat.vars.LMCountDown : (e.iaDepart || {}).LMCountDown;
    varsIA(e, { LMCountDown: Math.max(0, (n ?? 8) - 1) });
  },
  barre(s, e) { // OnBeingStanceCountDown
    if (e.voleurIF.limite) return;
    vfiVide(s, e);
    e.gel = 0; e.av = 0;
    varsIA(e, { LMCountDown: 0 });
  },
  rupture(s, e) { vfiVide(s, e); vfiEnchaine(e); varsIA(e, { LMCountDown: 8, AIFlag: 1 }); },
  phase(s, e) {
    vfiVide(s, e); vfiEnchaine(e);
    e.voleurIF.assist = 1; e.weakControl = true; e.av = 0;
    varsIA(e, { LMCountDown: 8, AIFlag: 1, Phase_Flag: 2 });
  },
  caps: {
    Skill08(s, e, c) { // PassiveSkillInitiate_LMin_Phase02 : encore une action ce tour
      const v = e.voleurIF, p = cap(s, e, "SkillP01").params;
      noterRetard(e, c); vfiVide(s, e);
      v.limite = true; e.weakControl = false; e.iaMods.add(VF_LIMITE);
      (e.fx ||= []).push({ mod: VF_LIMITE, prop: "AttackAddedRatio", v: p[0], n: 1, src: e });
      v.vit = p[1] * e.vitBase; changerVit(e, v.vit);
      varsIA(e, { AIFlag: 1, SkillFlag: 1 });
      e.omRetire = false;
      s.say(`${e.nom} : ${c.nom}`);
      return true;
    },
    Skill01: (s, e, c) => vfiFrappe(s, e, c, 1),
    Skill02: (s, e, c) => vfiFrappe(s, e, c, 2),
    Skill03(s, e, c) {
      noterRetard(e, c);
      if (e.phase >= 2) e.retardAction = (e.retardAction ?? 1) + c.params[0]; // seulement à la dernière action du tour
      s.say(`${e.nom} : ${c.nom}`);
      return true;
    },
    Skill06(s, e, c) { // un coup de plus par Réceptacle du type, qui disparaît
      const v = e.voleurIF, type = v.assist, l = vfiInvocs(s, e).filter((x) => x.vfi === type || (e.phase >= 2 && x.vfi === 3)).slice(0, e.phase >= 2 ? 4 : 2);
      const cle = type === 1 ? "Skill01" : "Skill02", b = vfiCorr(s, e, cap(s, e, cle)), p = l.length ? cap(s, l[0], cle).params : null;
      v.assist = 3 - type;
      noterRetard(e, c);
      vfiVide(s, e, l);
      attaqueEnnemie(s, e, { ...b, id: c.id, nom: c.nom, cle: c.cle, retard: c.retard, energie: b.energie * (1 + 0.5 * l.length),
        params: b.params.map((x, i) => (i < (type === 1 ? 2 : 1) ? x + l.length * (p ? p[i] : 0) : x)) });
      return true;
    },
    Skill031: (s, e, c) => vfiCharge(s, e, c, 6),
    Skill04: (s, e, c) => vfiCharge(s, e, c, c.params[0]),
    Skill05(s, e, c) {
      const v = e.voleurIF, n = Math.min(8, v.cumuls * c.params[0]);
      vfiVide(s, e); v.cumuls = 0;
      attaqueEnnemie(s, e, { ...c, params: [n * c.params[1] + c.params[2]] });
      e.omRetire = false; // OneMorePerTurn rendu
      return true;
    },
    Skill07(s, e, c) {
      const v = e.voleurIF, n = v.cumuls * c.params[0];
      v.cumuls = 0;
      attaqueEnnemie(s, e, { ...c, params: [n * c.params[1] + c.params[2]] });
      vfiVide(s, e);
      return true;
    },
  },
};
const vfiCorr = (s, e, c) => (c.corr ? { ...c, corr: [cap(s, e, "PassiveSkill02").params[e.phase >= 2 ? 1 : 0], ...c.corr.slice(1)] } : c);
function vfiFrappe(s, e, c, type) {
  attaqueEnnemie(s, e, vfiCorr(s, e, c));
  const v = e.iaEtat ? e.iaEtat.vars.AIFlag : 1;
  if (e.alive && !e.voleurIF.limite && v !== 1 && !vfiInvocs(s, e, type).length) { vfiInvoque(s, e, type); vfiInvoque(s, e, type); }
  return true;
}
const RECEPTACLE_IF = {
  // IF_SuperArmor : AllDamageReduce PassiveSkill01[2], jamais retiré (à la Rupture du maître, les Réceptacles disparaissent).
  debut(s, x) { (x.fx ||= []).push({ mod: "MMonster_W4_FireProwler_01_IF_SuperArmor", prop: "AllDamageReduce", v: cap(s, x, "PassiveSkill01").params[2], n: 1, src: x }); },
  caps: {
    Skill04(s, x, c) { // Retour aux flammes : il se sacrifie, son maître gagne un cumul, un autre prend sa place
      const e = x.invocateur;
      attaqueEnnemie(s, x, c);
      if (!e || !e.voleurIF || !e.alive || !x.alive) return true;
      vfiVide(s, e, [x]);
      if (e.voleurIF.limite) { e.voleurIF.cumuls += 1; vfiRevient(s, e); }
      return true;
    },
  },
  mort(s, x) {
    const e = x.invocateur;
    if (!e || !e.alive || !e.voleurIF || !x.vfi) return;
    const v = e.voleurIF, p = cap(s, e, "SkillP01").params, bonus = !!(x.iaMods && x.iaMods.has(VF_BONUS)), a = x.tueur;
    s.enc.champ = s.enc.champ.filter((y) => y !== x);
    e.hp = Math.max(1, e.hp - cap(s, e, "PassiveSkill01").params[2] * e.max);
    if (v.limite) {
      if (v.cumuls > 0) { v.cumuls -= 1; if (!v.cumuls) e.av = 0; }
      if (x.vfi === 3) vfiRevient(s, e);
      if (!(bonus && Number(e.d.id) % 10 >= 3)) robMoins(s, e, p[2]); // SkillEX03 (difficulté 3 et 4) : pas pour le bonus
    } else robMoins(s, e, p[5]);
    if (bonus && a && a.alive && !a.parti) { // IF_Bonus_InsertAction : DGT + SkillP01[4] (5 cumuls au plus, 1 tour) et une action
      a.vfDgt = { v: p[4], n: Math.min(5, ((a.buffs.vfDgt || 0) > 0 && a.vfDgt ? a.vfDgt.n : 0) + 1) };
      a.buffs.vfDgt = s.acteur === a ? 2 : 1;
      s.say(`${a.name} : action supplémentaire (Réceptacle bonus)`);
      if (!a.mem) tourSupFile(s, a);
    }
  },
};
/** SummonMonster DelayRatio 0 ; le bonus revient une fois sur trois (TaskList_…_SummonBounsCheck, SkillP03[2]). */
function vfiRevient(s, e) {
  const x = vfiReceptacle(s, e, 0), v = e.voleurIF;
  if (!x) return;
  if (v.bonus < cap(s, e, "SkillP03").params[2]) v.bonus += 1; else { vfiBonus(s, e, x); v.bonus = 1; }
}

/* --- Juge du gouffre des égarés (Ombre apocalyptique, Monster_W4_Serpent_01_Ability_IF) ---------------------------------------------------------------
 * SkillP03, au début du combat et au changement de phase : il quitte le terrain, 5 Mnémesprits arrivent (Phasianus, Canis lupus, Serpentes volans, Canis
 * lupus, Phasianus ; délais P03[0] à [4]). À 0 PV ils ne meurent pas (LockHP, Mort simulée : ni action ni cible). Tous à terre : ils partent, il revient et
 * perd P03[6] × points / P03[5] de robustesse ; les points partent de P03[5], −1 par action d'un Mnémesprit.
 * Niveau 3 et plus, phase 2 : PV max de Serpentes volans +EX03[0], PV partagés par les cinq. Niveau 4 : camp entier, DGT +EX04[1] et DGT subis −EX04[0]
 * par Mnémesprit debout (5 au plus). SkillP01 : DÉF +150 % jusqu'à la Rupture. SkillP02 : −P02[0] de DÉF par Riposte, jusqu'à la fin de la Rupture. */
const DEF_JUGE = "MMonster_W4_Serpent_01_IF_OriginalDefence", RIPOSTE = "MMonster_W4_Serpent_01_IF_BonusDefenceDown", EX04 = "MMonster_W4_Serpent_01_IF_SkillEX04_TGT";
const otePar = (e, mod) => { if (e.fx) e.fx = e.fx.filter((x) => x.mod !== mod); };
function jugeScission(s, e) {
  const p = cap(s, e, "SkillP03").params, E = s.enc.cfg.ennemis, l = e.d.invocations || [];
  const cle = (ia1) => l.find((k) => E[k] && E[k].ia === ia1 && k !== ((e.d.invocVar || {}).SummonID || l[0]));
  const phas = cle("Monster_W4_Turkey_00_AI.json"), serp = cle("Monster_W4_Serpent_00_AI.json"), canis = cle("Monster_Common_SequenceThree_AI.json");
  if (!phas || !serp || !canis) return;
  e.intouchable = true;
  e.horsPlace = true;
  e.scission = { points: p[5], retour: false };
  otePar(e, DEF_JUGE); otePar(e, RIPOSTE);
  (e.fx ||= []).push({ mod: DEF_JUGE, prop: "DefenceAddedRatio", v: cap(s, e, "SkillP01").params[0], n: 1, src: e });
  const niveau = e.d.id % 10, x3 = niveau >= 3 && e.phase >= 2 ? cap(s, e, "SkillEX03") : null, r = cap(s, e, "SkillP04");
  const nes = [[phas, p[3]], [canis, p[1]], [serp, p[0]], [canis, p[2]], [phas, p[4]]].map(([k, delai]) => {
    const x = s.enc.creer({ d: E[k], cle: k }, true);
    x.invocateur = e; x.fusion = e; x.av = (delai * 10000) / x.spd; x.delabre = r && r.params;
    return x;
  });
  if (x3) {
    const g = nes[2];
    g.max *= 1 + x3.params[0]; g.hp = g.max;
    for (const x of nes) if (x !== g) x.partageAvec = g;
  }
  s.enc.champ.push(...nes);
  s.enc.cible = null;
  s.say(`${e.nom} : Scission de singularité (${nes.length} Mnémesprits d'ichor)`);
  jugeEssaim(s, e);
}
/** SkillEX04 : recompté à chaque arrivée, mort ou Mort simulée. */
function jugeEssaim(s, e) {
  if (e.d.id % 10 < 4) return;
  const p = cap(s, e, "SkillEX04").params, camp = s.enc.champ.filter((x) => x.alive), n = Math.min(5, camp.filter((x) => x !== e && !x.aTerreFusion).length);
  for (const x of camp) {
    otePar(x, EX04);
    if (n) (x.fx ||= []).push({ mod: EX04, prop: "AllDamageTypeAddedRatio", v: p[1], n, src: e }, { mod: EX04, prop: "AllDamageReduce", v: p[0] * n, n: 1, src: e });
  }
}
/** Une action d'un Mnémesprit (capacités insérées comprises). */
export function fusionAgit(e) { const j = e.fusion; if (j && j.scission && j.scission.points > 0) j.scission.points -= 1; }
/** À 0 PV : Mort simulée. Renvoie vrai si l'unité ne meurt pas. */
export function limboPropre(s, e) {
  const j = e.fusion;
  if (!j || !j.alive || !j.scission) return false;
  for (const x of s.enc.champ) {
    if (x.fusion !== j || !x.alive || x.aTerreFusion || (x !== e && x.partageAvec !== e)) continue;
    Object.assign(x, { aTerreFusion: true, intouchable: true, broken: true, tough: 0, gel: 0, prison: 0, hp: 1 });
    s.say(`${x.nom} : Mort simulée`);
  }
  if (s.enc.cible && s.enc.cible.aTerreFusion) s.enc.cible = null;
  jugeEssaim(s, j);
  if (!j.scission.retour && !s.enc.champ.some((x) => x.alive && x.fusion === j && !x.aTerreFusion)) { j.scission.retour = true; differer(s, () => jugeRetour(s, j)); }
  return true;
}
function jugeRetour(s, e) {
  if (!e.alive || !e.scission) return;
  const p = cap(s, e, "SkillP03").params, pts = e.scission.points;
  for (const x of s.enc.champ) if (x.fusion === e) { x.alive = false; x.hp = 0; }
  s.enc.champ = s.enc.champ.filter((x) => x.alive);
  e.scission = null; e.intouchable = false; e.horsPlace = false;
  s.say(`${e.nom} revient (${pts} points : robustesse −${Math.round((p[6] * pts) / p[5])})`);
  jugeEssaim(s, e);
  robMoins(s, e, (p[6] * pts) / p[5]);
}
function robMoins(s, e, v) {
  if (e.broken || !(e.tough > 0)) return;
  e.tough = Math.max(0, e.tough - v / 3);
  if (e.tough <= 0) s.enc.casser(e, null, null);
}
/** Riposte du rempart : −P02[0] de DÉF, cumulable. */
export function riposteRempart(s, e) {
  const c = e.jugeIF && cap(s, e, "SkillP02");
  if (!c) return;
  const x = (e.fx ||= []).find((y) => y.mod === RIPOSTE) || (e.fx.push({ mod: RIPOSTE, prop: "DefenceAddedRatio", v: -c.params[0], n: 0, src: e }), e.fx[e.fx.length - 1]);
  x.n += 1;
  s.say(`${e.nom} : Riposte du rempart (DÉF −${Math.round(100 * c.params[0] * x.n)} %)`);
}
/** Réceptacle délabré (SkillP04) : attaque et malus d'un allié dans la même capacité : robustesse −P04[0], DGT réels de P04[1] × ses PV max. */
export function delabreMalus(s) {
  const k = s.capaEnCours ?? s.attacks;
  s.enc.malusCapa = k;
  for (const e of s.enc.champ) if (e.delabre && e.delAtk === k) delabrer(s, e, k);
}
function delabrer(s, e, k) {
  if (e.delFait === k || !e.alive || e.intouchable) return;
  e.delFait = k;
  robMoins(s, e, e.delabre[0]);
  s.enc.blesser(e, e.delabre[1] * e.max, false, true);
}

/* --- Serpentes volans (Monster_W4_Serpent_00) : Skill03[0] cumuls de Tourbillon ; Skill04 = params[0] + params[4] par cumul. Riposte : reactionsAttaque. --- */
const SERPENTES = {
  caps: { Skill03(s, e, c) { noterRetard(e, c); fusionAgit(e); e.tourbillon = c.params[0]; s.say(`${e.nom} : ${c.nom} (Tourbillon ${e.tourbillon})`); return true; } },
  avantCap: (s, e, c) => (c.cle === "Skill04" ? { ...c, mult: c.params[0] + c.params[4] * (e.tourbillon || 0) } : c),
  apres(s, e, c) { if (c.cle === "Skill04") tourbillonFin(e); },
};

/* --- Yabuli, sang de la déchéance divine (Monster_W5_Fallen_00) et ses Germes (Monster_W5_Witch_00) --------------------------------------------------
 * Phase 1 : VIT 0, il ne joue pas. Lysisgénèse (BattleEvent 20041, VIT 100, première action immédiate) invoque 2 Germes à chaque action (délai entier ; la
 * moitié en phase 2) tant que le camp compte moins de 6 unités. Chaque attaque d'un personnage sur lui avance les Germes de PassiveSkill01[0] (phase 1) et
 * désigne l'assaillant (« Calibrage ») aux Germes.
 * Phase 2 : lui et Lysisgénèse agissent aussitôt, « Tous sont en moi » insérée ; ensuite +1 Œil par Skill01, 02 ou 03, et à 6 yeux en fin de tour, de nouveau.
 * « Décomposition de la divinité déchue » : à 3 cumuls (−1 par compétence utilisée), le personnage est remplacé par un Germe allié : voir assimile(). */
const FAIM = "Monster_W5_Witch_00_SpecialPassive", CALIBRAGE = "Monster_W5_Fallen_00_Sign", ASSIMILE = "MAvatar_AvatarChange_W5_Witch_00_PassiveSkill";
const YEUX = 6;
/** Bonus cumulable posé sur un ennemi (Stacking Replace : la durée repart). */
function cumulFx(s, e, mod, prop, v, max, tours) {
  const x = (e.fx ||= []).find((y) => y.mod === mod) || (e.fx.push({ mod, prop, v, n: 0, src: e }), e.fx[e.fx.length - 1]);
  x.n = Math.min(max, x.n + 1);
  x.tours = tours + 1;
  s.say(`${e.nom} : DGT +${Math.round(x.n * v * 100)} %`);
}
function lysisgenese(s, e) {
  const cle = (e.d.invocations || [])[0];
  if (!cle || s.enc.champ.filter((x) => x.alive).length >= 6) return;
  for (let i = 0; i < 2; i++) {
    const g = s.enc.invoquerCle(cle, e);
    if (!g) break;
    if (e.phase >= 2) g.av *= 0.5;
    (g.iaMods ||= new Set()).add(FAIM);
    // SpecialPassive, OnStack : ordre d'attaque (AIFlag 2 : Skill01 d'abord) si les Germes qui l'ont sont moins nombreux que ceux qui ne l'ont pas.
    const l = s.enc.champ.filter((x) => x.alive && x.iaMods && x.iaMods.has(FAIM)), n = l.filter((x) => x.ordre).length;
    if (n < l.length - n) { g.ordre = true; g.iaDepart = { AIFlag: 2 }; }
  }
}
const tousEnMoi = (s, e) => { if (e.alive && libre(e) && s.cibles().length) { e.yeux = 0; if (e.iaEtat) e.iaEtat.vars.AIFlag = 1; attaqueEnnemie(s, e, cap(s, e, "Skill04")); } };
const YABULI = {
  debut(s, e) {
    e.av = Infinity;
    e.yeux = 0;
    const j = { jeton: true, nom: "Lysisgénèse", spd: 100, av: 0, actif: () => e.alive, agir: () => lysisgenese(s, e) };
    e.lysis = j;
    (s.enc.jetons ||= []).push(j);
  },
  caps: {
    Skill03(s, e, c) {
      noterRetard(e, c);
      const l = vivants(s, e).filter((x) => x.iaMods && x.iaMods.has(FAIM));
      for (const x of l) { x.devoreParBoss = true; }
      if (l.length) tuerEnnemis(s, e, l);
      for (let i = 0; i < l.length; i++) {
        cumulFx(s, e, "Monster_W5_Fallen_00_Buff", "AllDamageTypeAddedRatio", c.params[0], c.params[3], c.params[1]);
        e.hp = Math.min(e.max, e.hp + c.params[2] * e.max);
      }
      e.yeux += 1;
      s.say(`${e.nom} : ${c.nom} (${l.length} Germe(s) dévoré(s))`);
      return true;
    },
  },
  apres(s, e, c, cibles) {
    if (c.cle === "Skill01" || c.cle === "Skill02") e.yeux += 1;
    if (c.cle === "Skill01") for (const a of cibles) decompose(s, e, a, 2);
  },
  finTour(s, e) { if (e.phase >= 2 && e.yeux >= YEUX) differer(s, () => tousEnMoi(s, e)); },
  subi(s, e) {
    const a = s.dernierAttaquant && (s.dernierAttaquant.owner || s.dernierAttaquant);
    if (a && s.allies.includes(a) && !a.parti) { demarque(s, CALIBRAGE); marque(a, { nom: CALIBRAGE, type: "calibrage", src: e, tours: 999, controle: false, dot: false, dissipable: false }); }
    if ((e.phase || 1) === 1) {
      const v = cap(s, e, "PassiveSkill01").params[0];
      for (const g of vivants(s, e)) if (g.iaMods && g.iaMods.has(FAIM)) g.av = Math.max(0, g.av - (v * 10000) / g.spd);
    }
  },
  phase(s, e) {
    e.av = 0;
    e.yeux = 0;
    if (e.fx) e.fx = e.fx.filter((x) => x.mod !== "Monster_W5_Witch_00_Buff"); // DispelStatus
    if (e.lysis) e.lysis.av = 0;
    differer(s, () => tousEnMoi(s, e));
  },
  mort(s, e) {
    demarque(s, CALIBRAGE);
    for (const a of s.allies) { a.decomp = 0; if (a.germe) finAssimile(s, a); }
  },
};
const GERME = {
  avantCap(s, e, c) {
    if (c.cle !== "Skill01") return c;
    const a = s.cibles().find((x) => (x.malus || []).some((m) => m.nom === CALIBRAGE));
    return a ? { ...c, surCibles: [a] } : c;
  },
  caps: {
    Skill02(s, e, c) { // cible : Yabuli (AIModifierNameSelector) ; sans lui, une autre unité de son camp
      const b = e.invocateur;
      if (!b || !b.alive || !(e.iaMods && e.iaMods.has(FAIM))) return false;
      noterRetard(e, c);
      if (e.iaEtat && s.cibles().some((a) => !a.germeDe)) e.iaEtat.vars.AIFlag = 2; // Monster_W5_Fallen_00_AttackOrder posé avec Skill02 : Skill01 au tour suivant
      b.hp = Math.min(b.max, b.hp + c.params[0] * b.max);
      s.say(`${e.nom} : ${c.nom} sur ${b.nom}`);
      cumulFx(s, b, "Monster_W5_Witch_00_Buff", "AllDamageTypeAddedRatio", c.params[1], c.params[3], c.params[2]);
      return true;
    },
  },
  apres(s, e, c, cibles) { if (c.cle === "Skill01" && e.iaMods && e.iaMods.has(FAIM)) for (const a of cibles) decompose(s, e, a, c.params[2]); },
  finTour(s, e) { e.ordre = false; },
};
/** Un cumul de Décomposition de la divinité déchue ; à 3, l'assimilation est insérée. */
function decompose(s, e, a, tours) {
  if (!a || !a.alive || a.mem || a.germeDe || !s.allies.includes(a) || a.khaslana) return;
  a.decomp = Math.min(3, (a.decomp || 0) + 1);
  s.say(`${a.name} : Décomposition de la divinité déchue (${a.decomp})`);
  if (a.decomp >= 3) differer(s, () => { if (a.alive && !a.parti && a.decomp >= 3 && s.enc.champ.some((x) => x.alive && x.lysis)) assimile(s, a, tours); });
}
/** Une capacité utilisée (tour ou ultime) : −1 cumul. */
export function decompMoins(a) { if (a && a.decomp > 0) a.decomp -= 1; }
/** ChangeToSheep : le personnage et ses invocations se retirent ; un Germe allié (mêmes stats, PV pleins, ni soin ni ultime) joue 2 fois, la première aussitôt. */
function assimile(s, a, tours) {
  a.decomp = 0;
  const g = new U({ name: "germeallie", elem: "quantum", hp: a.max, spd: a.spd, vitBase: a.vitBase, df: a.df, atk: a.atk, energy: null, aggro: 125, ciblable: true });
  g.germeDe = a; g.tours = tours; g.av = 0;
  g.malus = [{ nom: ASSIMILE, type: "assimile", tours: 999, controle: false, dot: false, dissipable: false }];
  g.disparition = (b) => finAssimile(b, a);
  a.germe = g;
  a.parti = true;
  g.retires = (s.extra || []).filter((x) => x.owner === a && x.alive && !x.parti);
  for (const x of g.retires) x.parti = true;
  s.extra.push(g);
  s.enc.assimile = true;
  s.say(`${a.name} : assimilé (Germe allié, ${Math.round(g.hp)} PV)`);
}
function finAssimile(s, a) {
  const g = a.germe;
  if (!g) return;
  a.germe = null;
  g.alive = false;
  s.extra.splice(s.extra.indexOf(g), 1);
  a.parti = false;
  for (const x of g.retires) x.parti = false;
  s.say(`${a.name} revient en combat`);
}
/** Tour du Germe allié (ActivityAvatarSkillConfig 602501, choisie par ComplexSkillAIPreCheck : poids 2) : ennemi au hasard. */
const CLOCHE = [0.5, 0.1, 0, 2, 0.03, 5];
export function germeAllieTour(s, g) {
  const l = s.enc.champ.filter((x) => x.alive && !x.intouchable && !x.inselectable);
  if (l.length) {
    const x = s.choice(l), p = CLOCHE;
    const part = x.d.rang === "Minion" || x.d.rang === "MinionLv2" ? p[0] : p[4];
    s.say(`Germe allié : ${x.nom} −${Math.round(part * 100)} % PV max`);
    s.enc.blesser(x, part * x.max, false, true, false, true);
    if (x.alive) cumulFx(s, x, "Monster_W5_Witch_00_Buff", "AllDamageTypeAddedRatio", p[1], p[5], p[3]);
  }
  if (--g.tours <= 0) finAssimile(s, g.germeDe);
}

/* --- Roi Pom-Pom en alliage (Monster_W5_Pam_00, hors Ombre) ------------------------------------------------------------------------------------------
 * Responsable du protocole (BattleEvent 20033, VIT 120, première action à PassiveSkill01[1]) : à chaque action, 2 Pommy ennemis (délais 0,25 et 0,75) à moins
 * de 4 ennemis, 1 à 4, 0 au-delà ; à la première, le Pommy allié (BattleEvent 20032, VIT 110 ; Fiction : 20049, VIT 140, dès l'entrée en combat).
 * Pommy allié (Avatar_W5_PamPart) : 400 % de ses PV en quantique, robustesse 30, 5 Panaches ; 20 charges (1 par Panache) = action en plus : 1,5 % des PV max
 * en DGT réels + 300 % de ses PV, robustesse 60, −1 Antibactérien ; au dernier, 10 % des PV max (Skill03[3]) et fin du Lavage vapeur.
 * Ses PV : 90 × HPRatio (HardLevelGroup, groupe et niveau du combat). */
const HP_NIVEAU = { 1: { 32: 6.099, 36: 7.8118, 39: 9.0964, 42: 12.0477, 44: 14.5708, 45: 15.8323, 47: 18.3555, 50: 22.1401, 52: 28.2569, 54: 34.3737, 55: 37.4321, 57: 43.5489, 60: 52.7241, 63: 65.403, 65: 73.8557, 68: 86.5346, 70: 94.9872, 73: 110.8943, 75: 121.4991, 78: 137.4062, 80: 148.011, 82: 163.2405, 83: 171.2804, 85: 188.2636, 88: 216.1683, 90: 236.5347 }, 3: { 68: 86.5346, 70: 94.9872, 72: 110.0323, 73: 117.5548, 75: 132.5999, 76: 140.1225, 78: 155.1676, 80: 170.2127, 82: 189.7095, 83: 200.195, 84: 211.2047, 85: 222.7649, 88: 261.0308, 90: 289.8364, 92: 321.5946, 95: 375.4385, 100: 484.6909, 120: 1938.7634 } };
const POMMY = { charges: 20, normale: 4, rob: 30, panache: 5, reels: 0.015, renforcee: 3, robRenf: 60 }; // BattleEventSkillConfig 2003201, 2003202
function pommyNe(s, e, vit) {
  e.pomme.ne = true;
  (s.enc.jetons ||= []).push({ jeton: true, nom: "Pommy", spd: vit, av: 10000 / vit, actif: () => e.alive, agir: () => pommyFrappe(s, e, false) });
}
function pommyFrappe(s, e, fort) {
  const c = fort ? e : s.enc.slot("boss");
  if (!e.alive || !c) return;
  const src = { pam: { pv: e.pomme.pv } };
  s.say(`Pommy : ${fort ? "frappe renforcée" : "ATQ normale"} sur ${c.nom}`);
  const phase = c.phase;
  s.enc.blesser(c, (fort ? c.max * POMMY.reels : 0) + pommyDgt(s.enc, c, src, fort ? POMMY.renforcee : POMMY.normale));
  if (c.alive && c.phase === phase && !c.broken && c.faibles.has("quantum") && !(c.pomme && c.pomme.charge)) {
    c.tough -= (fort ? POMMY.robRenf : POMMY.rob) / 3;
    if (c.tough <= 0) s.enc.casser(c, null, null);
  }
  if (!fort) { gainPanache(s, POMMY.panache); return; }
  if (!c.alive || c.phase !== phase || !(c.lavage > 0)) return;
  c.lavage -= 1;
  if (c.lavage) return;
  s.say(`${c.nom} quitte le Lavage vapeur`);
  s.enc.blesser(c, c.max * c.bossData.lavage.sortie);
}
/** Après chaque action : le Pommy allié agit tant qu'il a assez de charges. */
export function pommeApres(s) {
  for (const e of s.enc.champ.slice()) while (e.pomme && e.alive && e.pomme.charges >= POMMY.charges) { e.pomme.charges -= POMMY.charges; pommyFrappe(s, e, true); }
}
const POMPOM = {
  debut(s, e) {
    if (e.bossData && e.bossData.lavage) return; // Ombre : pamEntree
    const [niv, groupe] = String(e.cle || "").split("@").pop().split(".");
    const L = cap(s, e, "Skill03").params;
    e.bossData = { ...(e.bossData || {}), lavage: { dgt: L[0], cumuls: { 1: L[1], 2: L[4] }, reduc: { 1: L[2], 2: L[5] }, sortie: L[3] } };
    e.pomme = { charges: 0, ne: false, charge: false, pv: 90 * ((HP_NIVEAU[groupe] || HP_NIVEAU[1])[niv] || HP_NIVEAU[1][80]) };
    if (/Fantastic/.test(ia(e))) { pommyNe(s, e, 140); return; }
    const P = cap(s, e, "PassiveSkill01").params;
    (s.enc.jetons ||= []).push({ jeton: true, nom: "Responsable du protocole", spd: 120, av: (P[1] * 10000) / 120, actif: () => e.alive, agir() {
      const n = s.enc.champ.filter((x) => x.alive && !x.horsPlace).length;
      for (const q of n < 4 ? [0.25, 0.75] : n === 4 ? [0.25] : []) {
        const r = s.enc.invoquerCle((e.d.invocations || [])[0], e);
        if (r) r.av = (q * 10000) / r.spd;
      }
      if (!e.pomme.ne) pommyNe(s, e, 110);
    } });
  },
  caps: {
    Skill03(s, e, c) { noterRetard(e, c); const l = e.bossData.lavage; e.lavage = l.cumuls[e.phase] || l.cumuls[1]; s.say(`${e.nom} : Lavage vapeur (${e.lavage} Antibactérien)`); return true; },
    Skill05(s, e, c) { noterRetard(e, c); if (e.pam || e.pomme) (e.pam || e.pomme).charge = true; s.say(`${e.nom} : ${c.nom} (Faiblesse protégée)`); return true; },
  },
  apres(s, e, c, cibles) {
    if (!c.effets) gainPanache(s, { Skill02: c.params[1], Skill04: c.params[4], Skill06: c.params[1] }[c.cle] || 0); // version de l'Ombre (Monster_W5_Pam_00_Ability_IF)
    if (c.cle === "Skill06" && (e.pam || e.pomme)) (e.pam || e.pomme).charge = false;
    if (c.cle === "Skill04") for (const a of cibles) if (a && a.alive && !a.mem) a.savon = c.params;
  },
  phase(s, e) { if (e.pomme) { e.lavage = 0; e.pomme.charge = false; } }, // PhaseController, OnLimboWaitHeal
};
/* --- Pommy ennemi (Monster_W5_PamPart_00) : à sa mort, PassiveSkill01[0] Panaches ------------------------------------------------------------------ */
const POMMY_ENNEMI = { mort(s, e) { if (!s.enc.explose) gainPanache(s, cap(s, e, "PassiveSkill01").params[0]); } };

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
const PAR_CAPACITE = { 803301007: CHEF, 803201002: AGENT, 803202002: AGENT, 406202002: SANG, 300205003: POUBELLE, 501210004: MAGIQUE, 101203001: SCARABEE, 300203003: CHIEN, get 301203003() { return SEPULCRE; } };
/** Statues : seulement celles d'Argenti (le Chevalier d'argent a les siennes, chevStatue…). */
/* --- Maîtresse de la domination (Ombre apocalyptique) et ses élites ------------------------------------------------------------------------------------
 * Monster_W2_Kafka_00_IFEX_Ability, _IF_Ability, _Ability ; Monster_XP_Elite01_00/01_Ability(_IF) ; Monster_W3_Dinosaur_00/01_Ability(_IF).
 *   - Tremblement (EnhanceElectric) : un tic de Stupéfaction en plus sur une cible touchée qui la portait déjà ;
 *   - Domination (MCommon_MindControl) : à son tour, l'allié frappe un autre allié : Skill05[1] × ATQ du boss × (ATQ du dominé ÷ ATQ moyenne de l'équipe,
 *     bornée à Skill05[3] et Skill05[2]), du type du dominé ; ni point de compétence (guide GameWith de Kafka) ni ultime ;
 *   - Révélation (Skill07) : 2 alliés marqués, dominés à son action ; annulée par la Rupture du boss ;
 *   - Cruauté (IF02_Pursuit) : après la capacité d'un autre ennemi sur une cible principale stupéfiée, ou l'attaque d'un dominé sur un allié stupéfié ;
 *   - Folie (AssistController, HardLevel ≥ 1) : compteur du boss +1 par tour ; au début du tour d'une invocation, il en dépense SkillIF01[1]. */
const stupefait = (a) => (a.malus || []).some((m) => m.type === "choc");
const REVELATION = "Suggestion psychologique";
function tremblement(s, a) { for (const m of [...(a.malus || [])]) if (m.type === "choc" && a.alive) dgtMalus(s, a, m); }
function dominer(s, e, a, chance, tours) {
  if (!a.alive) return;
  a.malus = (a.malus || []).filter((m) => m.type !== "domine");
  poserMalusEnnemi(s, e, a, { type: "domine", controle: true, chance, tours: 1 + tours });
  a.av = 0; // ModifyActionDelay −1, sans condition de réussite
}
function cruaute(s, b, a) {
  const c = cap(s, b, "Skill06");
  if (!c || !b.alive || !libre(b) || !a.alive) return;
  attaqueEnnemie(s, b, { ...c, cible: "unique", texte: "", surCibles: [a] });
  if (a.alive) tremblement(s, a);
}
/** Tour d'un allié dominé (CharmUseSkill, MCommon_MindControl_Damage). */
export function domineTour(s, u) {
  const m = u.malus.find((x) => x.type === "domine"), b = m && m.src, l = s.cibles().filter((a) => a !== u && !a.mem);
  if (!b || !l.length) { s.say(`${u.name} : dominé, tour passé`); return; }
  const a = l[Math.floor(s.rand() * l.length)], p = cap(s, b, "Skill05").params, eq = s.allies;
  const r = Math.max(p[3], Math.min(p[2], u.atk / (eq.reduce((v, x) => v + x.atk, 0) / eq.length)));
  const df = dfEff(a), el = u.el || u.elem, stup = stupefait(a);
  s.lose(a, b.atq * p[1] * r * (1 - df / (df + 200 + 10 * b.niv)) * (1 - ((a.resElem && a.resElem[el]) || 0)) * s.reducSubie(a, "ennemi"));
  s.say(`${u.name} : dominé, attaque ${a.name}`);
  if (stup && a.alive) cruaute(s, b, a);
}
function suivreMaitresse(s, e, c, cibles) {
  const b = s.enc.champ.find((x) => x.alive && x.mde && x !== e);
  if (!b || !e.enAction || !cibles.length || c.cle === "Skill06" && e === b) return;
  const a = c.cible === "tous" ? s.cibleBoss(cibles) : cibles[0];
  if (a.alive && stupefait(a)) differer(s, () => cruaute(s, b, a));
}
const MAITRESSE = {
  caps: {
    Skill02(s, e, c) {
      noterRetard(e, c);
      const avant = new Set(s.cibles().filter(stupefait));
      const l = attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [] }) || [];
      const k = cap(s, e, "Skill01").params;
      if (l.length && avant.has(l[0])) for (const a of l.slice(1)) if (a.alive && !a.mem) poserMalusEnnemi(s, e, a, { type: "choc", elem: "light", chance: 1, tours: k[2], v: k[3] });
      for (const a of l) if (avant.has(a) && a.alive) tremblement(s, a);
      return true;
    },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const avant = s.cibles().filter(stupefait), v = s.cibles();
      const pv = s.g.provoc, cible = (pv && pv.n > 0 && v.find((x) => x.name === pv.cible)) || v[Math.floor(s.rand() * v.length)]; // TauntOrRandomEnemy
      const k = cap(s, e, "Skill01").params;
      attaqueEnnemie(s, e, { ...c, texte: "", surCibles: [cible], malus: [{ type: "choc", elem: "light", chance: k[1], tours: k[2], v: k[3], sur: "touches" }] });
      const autres = avant.filter((a) => a !== cible && a.alive);
      if (autres.length) attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", surCibles: autres, params: [c.params[1]], malus: [], effets: [] });
      for (const a of avant) if (a.alive) tremblement(s, a);
      return true;
    },
    Skill05(s, e, c) {
      noterRetard(e, c);
      const l = s.cibles().filter((a) => !a.mem);
      if (l.length) dominer(s, e, s.cibleBoss(l), c.params[4], c.params[0]);
      return true;
    },
    Skill07(s, e, c) {
      noterRetard(e, c);
      for (const a of s.allies) if (a.malus) a.malus = a.malus.filter((m) => m.type !== "domine");
      demarque(s, REVELATION);
      const l = s.cibles().filter((a) => !a.mem), n = Math.min(2, l.length);
      for (let i = 0; i < n; i++) marque(l.splice(Math.floor(s.rand() * l.length), 1)[0], { nom: REVELATION, type: "suggestion", src: e, tours: 999, controle: false, dot: false, dissipable: false });
      const vit = e.vitBase || e.spd;
      if (e.mde.revelation) e.mde.revelation.mort = true;
      const j = { jeton: true, nom: "Révélation", spd: vit, av: (c.params[0] * 10000) / vit, actif: () => e.alive && !j.mort, agir: () => {
        j.mort = true;
        for (const a of s.allies.filter((x) => x.alive && (x.malus || []).some((m) => m.nom === REVELATION))) dominer(s, e, a, c.params[2], c.params[1]);
        demarque(s, REVELATION);
      } };
      e.mde.revelation = j;
      (s.enc.jetons ||= []).push(j);
      s.say(`${e.nom} : Suggestion psychologique, Révélation dans l'ordre d'action`);
      return true;
    },
  },
  rupture(s, e) { if (e.mde.revelation) e.mde.revelation.mort = true; demarque(s, REVELATION); }, // CancelMindControlBEOnBeingBreak
};
const varsIA = (e, o) => { if (e.iaEtat) Object.assign(e.iaEtat.vars, o); else e.iaDepart = { ...(e.iaDepart || {}), ...o }; };
/** Début du tour d'une unité du camp de la Maîtresse (OnListenTurnPhase1Begin). `apte` : ni contrôlée ni en Rupture. */
export function maitresseFolie(s, e, apte) {
  const b = e.mde ? e : e.invocateur;
  if (!b || !b.mde || !b.alive || !(b.d.id % 10 >= 1)) return;
  const p = cap(s, b, "SkillIF01").params, f = (b.mde.folie ??= p[3]);
  if (e === b) { b.mde.folie = Math.min(p[0], f + 1); return; }
  if (!apte || !libre(b) || f < p[1] || (f < p[0] && e.folieM)) return;
  b.mde.folie = f - p[1];
  donnerFolie(s, e);
  if (b.d.id % 10 >= 4 && b.phase >= 2) for (const x of vivants(s, e)) if (x.invocateur === b && libre(x)) donnerFolie(s, x, true);
}
function atqBrasier(s, e, v) {
  const x = (e.fx ||= []).find((y) => y.mod === "XP_Elite_Fire_Skill07_AttackUp_Modifier");
  if (x) x.n = Math.min(3, x.n + 1); else e.fx.push({ mod: "XP_Elite_Fire_Skill07_AttackUp_Modifier", prop: "AttackAddedRatio", v, n: 1, src: e });
}
function donnerFolie(s, e, horsTour) {
  const neuf = !e.folieM;
  e.folieM = true;
  s.say(`${e.nom} : Folie`);
  const m = ia(e);
  if (m === "Monster_XP_Elite01_00_AI_IF.json" || m === "Monster_XP_Elite01_01_AI_IF.json") {
    e.actions = 2; e.omRetire = false;
    if (m.includes("_00_AI")) { varsIA(e, neuf ? { Phase_Flag: 2, AIFlag: 1 } : { Phase_Flag: 2 }); atqBrasier(s, e, cap(s, e, "Skill07").params[0]); }
    else varsIA(e, { Phase_Flag: 2, Monster_XP_Elite01_01_AIFlag: 1 });
  } else if (m === "Monster_W3_Dinosaur_01_AI_IF.json") {
    varsIA(e, { AIFlag_IF: 2 });
    e.assist = Math.min(cap(s, e, "Skill04").params[0], (e.assist || 0) + 1);
    e.cumuls = Math.min(5, (e.cumuls || 0) + 3);
  } else if (m === "Monster_W3_Dinosaur_00_AI_IF.json") {
    e.gel = 0;
    if (e.fourCharge) e.chauffage = Math.max(0, (e.chauffage || 0) - cap(s, e, "Skill05").params[4]);
    else { e.fourCharge = true; e.chauffage = 0; if (horsTour) e.av = 0; }
  }
}
const finFolie = (s, e, o) => { e.folieM = false; varsIA(e, o); };
const BRASIER_IF = {
  caps: {
    Skill05(s, e, c) { // 5 tirs : le premier sur TauntOrRandomEnemy, les suivants à tour de rôle (RetargetPerSequence)
      noterRetard(e, c);
      const p = c.params;
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "aleatoire", tournant: true, coups: p[4], params: [p[0]], malus: [{ type: "brulure", elem: "fire", chance: p[1], tours: p[2], v: p[3], sur: "touches" }] });
      return true;
    },
    Skill07(s, e, c) { noterRetard(e, c); atqBrasier(s, e, c.params[0]); return true; },
    Skill08(s, e, c) {
      noterRetard(e, c);
      e.absorbe = 0;
      for (const a of s.cibles()) if (a.malus) { const n = a.malus.length; a.malus = a.malus.filter((m) => !(m.type === "brulure" && m.src === e)); e.absorbe += n - a.malus.length; }
      s.say(`${e.nom} : ${e.absorbe} Embrasement(s) absorbé(s)`);
      return true;
    },
    Skill09(s, e, c) {
      noterRetard(e, c);
      const p = cap(s, e, "Skill05").params;
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", params: [c.params[0] + c.params[1] * (e.absorbe || 0)], malus: [{ type: "brulure", elem: "fire", chance: 1, tours: p[2], v: p[3], sur: "touches" }] });
      e.absorbe = 0;
      return true;
    },
  },
  rupture(s, e) { finFolie(s, e, { Phase_Flag: 1, AIFlag: 1 }); if (e.fx) e.fx = e.fx.filter((x) => x.mod !== "XP_Elite_Fire_Skill07_AttackUp_Modifier"); },
};
const enFolie = (e) => !!e.iaEtat && e.iaEtat.vars.Phase_Flag === 2;
const gele = (a) => (a.malus || []).some((m) => m.type === "gel");
const GLACE_IF = {
  caps: {
    Skill01(s, e, c) {
      noterRetard(e, c);
      const p = c.params, a = s.cibleBoss(s.cibles());
      attaqueEnnemie(s, e, { ...c, texte: "", malus: [], surCibles: [a], params: [enFolie(e) ? p[1] + (gele(a) ? p[4] : 0) : p[0]] });
      return true;
    },
    Skill03(s, e, c) {
      noterRetard(e, c);
      const p = c.params, f = enFolie(e), { frappes, ...k } = c;
      attaqueEnnemie(s, e, { ...k, texte: "", cible: "tous", malus: [], effets: [], params: [f ? p[1] : p[0]] });
      if (!f) return true;
      const l = s.cibles().filter((a) => !gele(a)), n = s.cibles().length > 2 ? 2 : 1;
      for (let i = 0; i < n && l.length; i++) {
        const a = l.splice(Math.floor(s.rand() * l.length), 1)[0];
        if (a.mem) continue;
        poserMalusEnnemi(s, e, a, { type: "gel", elem: "ice", controle: true, chance: p[2], tours: p[3], v: p[4] });
        if (gele(a)) a.av = ((p[5] + (e.invocateur && e.invocateur.mde ? cap(s, e, "Skill02").params[3] : 0)) * 10000) / a.spd; // SetActionDelay ; + 1 cumul d'AssistBuff chez la Maîtresse
      }
      return true;
    },
    Skill06(s, e, c) {
      noterRetard(e, c);
      const l = s.cibles().filter(gele), a = l.length ? l[Math.floor(s.rand() * l.length)] : s.cibleBoss(s.cibles()), v = s.cibles(), i = v.indexOf(a);
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "unique", malus: [], effets: [], surCibles: [a], params: [c.params[0]] });
      if (a.malus) a.malus = a.malus.filter((m) => m.type !== "gel");
      const adj = [v[i - 1], v[i + 1]].filter((x) => x && x.alive);
      if (adj.length) attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", malus: [], effets: [], surCibles: adj, params: [c.params[1]] });
      return true;
    },
  },
  rupture(s, e) { finFolie(s, e, { Phase_Flag: 1, Monster_XP_Elite01_01_AIFlag: 1 }); },
};
/**
 * Pégase sélène et Griffon du zénith (Monster_W4_Unicorn_00_Ability, Monster_W4_Griffin_00_Ability) : Marques d'Oronyx et d'Aquila.
 * Deuxième Oronyx : DGT quantiques et Enchevêtrement ; deuxième Aquila : −énergie et DGT de feu ; les deux ensemble : −énergie et
 * part des PV max. L'ultime du porteur retire Oronyx ; un ennemi vaincu retire Aquila (la sienne d'abord, sinon celle d'un allié).
 */
const marqueSelene = (a) => (a.oronyx && a.oronyx.alive ? a.oronyx : (a.oronyx = null)); // RemoveWhenCasterDead
const marqueZenith = (a) => (a.aquila && a.aquila.alive ? a.aquila : (a.aquila = null));
function perdreEnergieFixe(a, v) { if (!a.mem && a.energy !== null && a.energy !== undefined) a.energy = Math.max(0, a.energy - v); }
function poserMarque(s, e, a, lune) {
  if (!a.alive || a.parti) return;
  const p1 = cap(s, e, "PassiveSkill01").params, p2 = cap(s, e, "PassiveSkill02").params;
  const o = marqueSelene(a), q = marqueZenith(a);
  if (lune ? q : o) {
    a.oronyx = null; a.aquila = null;
    s.say(`${a.name} : Marques d'Oronyx et d'Aquila réunies`);
    perdreEnergieFixe(a, p1[0]);
    s.lose(a, p1[2] * a.max); // ByBaseDamage
  } else if (lune && o) {
    a.oronyx = null;
    s.say(`${a.name} : deuxième Marque d'Oronyx`);
    dgtMalus(s, a, { src: e, elem: "quantum", v: p2[4] });
    if (a.alive) poserMalusEnnemi(s, e, a, { type: "entrave", elem: "quantum", controle: true, chance: p2[0], tours: p2[1], retard: p2[2], v: p2[3] });
  } else if (!lune && q) {
    a.aquila = null;
    s.say(`${a.name} : deuxième Marque d'Aquila`);
    perdreEnergieFixe(a, p1[0]);
    dgtMalus(s, a, { src: e, elem: "fire", v: p1[1] });
  } else if (lune) a.oronyx = e;
  else a.aquila = e;
}
export function marqueUltime(a) { if (a.oronyx) a.oronyx = null; }
export function marqueVictoire(s, a) {
  if (!a) return;
  if (marqueZenith(a)) { a.aquila = null; return; }
  const l = s.cibles().filter((x) => marqueZenith(x));
  if (l.length) l[Math.floor(s.rand() * l.length)].aquila = null;
}
/** n cibles verrouillées, porteurs de la marque d'abord. */
function verrouMarque(s, e, n, marque) {
  const live = s.cibles(), pris = [];
  const tirer = (l) => { while (l.length && pris.length < n) pris.push(l.splice(Math.floor(s.rand() * l.length), 1)[0]); };
  tirer(live.filter((a) => marque(a)));
  tirer(live.filter((a) => !pris.includes(a)));
  e.verrous = pris;
  s.say(`${e.nom} verrouille ${pris.map((a) => a.name).join(" et ")}`);
}
function verrousVivants(s, e, n) {
  const live = s.cibles();
  let l = (e.verrous || []).filter((a) => live.includes(a));
  if (!l.length) { const r = [...live]; while (r.length && l.length < n) l.push(r.splice(Math.floor(s.rand() * r.length), 1)[0]); }
  e.verrous = null;
  return l.sort((a, b) => live.indexOf(a) - live.indexOf(b));
}
const PEGASE = {
  caps: {
    Skill02(s, e, c) { noterRetard(e, c); for (const a of attaqueEnnemie(s, e, { ...c, effets: [] }) || []) poserMarque(s, e, a, true); return true; },
    Skill03(s, e, c) { noterRetard(e, c); verrouMarque(s, e, 2, marqueSelene); return true; },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const force = e.verrou && e.verrou.alive ? [e.verrou] : null; // Provocation : toutes les frappes sur le provocateur
      const l = force || verrousVivants(s, e, 2);
      e.verrous = null;
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", surCibles: l, effets: [] });
      for (const a of l) poserMarque(s, e, a, true);
      return true;
    },
  },
  rupture(s, e) { e.verrous = null; },
};
const GRIFFON = {
  caps: {
    Skill03(s, e, c) { noterRetard(e, c); verrouMarque(s, e, 1, marqueZenith); return true; },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const force = e.verrou && e.verrou.alive;
      if (!force) e.verrou = verrousVivants(s, e, 1)[0] || null;
      const l = attaqueEnnemie(s, e, { ...c, texte: "", adj: c.params[1], effets: [] }) || [];
      if (!force) e.verrou = null;
      for (const a of l) poserMarque(s, e, a, false);
      return true;
    },
  },
  apres(s, e, c, cibles) { if (c.cle === "Skill02") for (const a of cibles || []) poserMarque(s, e, a, false); },
  rupture(s, e) { e.verrous = null; },
};
/**
 * Ombre en décomposition (Monster_XP_Elite02_01_Ability) : Skill05 donne 9 crans d'EnergyLayer, chaque attaque subie en retire un ;
 * Skill04 tire autant de coups qu'il en reste (Skill06, sans effet, à 0). La Rupture vide la jauge et retarde l'action de 25 %.
 */
const OMBRE = {
  caps: {
    Skill05(s, e, c) { noterRetard(e, c); e.reminisc = 9; varsIA(e, { EnergyLayer: 9 }); s.say(`${e.nom} : ${c.nom} (9)`); return true; },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const n = Math.max(0, e.reminisc || 0);
      if (n) attaqueEnnemie(s, e, { ...c, texte: "", cible: "aleatoire", coups: n });
      e.reminisc = -1; varsIA(e, { EnergyLayer: -1 });
      return true;
    },
  },
  subi(s, e, coups) { if (coups !== 0 && e.reminisc > 0) { e.reminisc -= 1; varsIA(e, { EnergyLayer: e.reminisc }); } },
  rupture(s, e) { if (e.reminisc > 0) { e.reminisc = 0; varsIA(e, { EnergyLayer: 0 }); } e.av += 2500 / e.spd; },
};
/**
 * Projection de la mort (Monster_W3_Death_00_Ability) et ses Sépulcres sinistres (Monster_W3_DeathPart_00_Ability).
 *   - Crépuscule (Skill04, HuntingMode) : la [PassiveSkill02][0]e ATQ normale, compétence ou ultime de l'équipe déclenche Skill05 sur son auteur ;
 *     Rupture : état retiré, AIFlag 3 en phase 1, 6 ensuite ;
 *   - Nuit tombante (Skill06, ChargeShoot) : verrouille les deux premiers personnages qui agissent, frappés par Skill07 (sinon deux au hasard) ;
 *   - coup fatal : Sommeil mortel (LockTargetHP, Death_Control_Modifier) ; mort réelle avec 5 unités ou plus dans son camp ;
 *   - Sommeil mortel : hors combat, un Sépulcre par dormeur ; Sépulcre détruit : +Skill05[0] des PV max et +Skill05[1] d'énergie ;
 *   - Sépulcre : SkillP01[0] barres ; une de moins par attaque reçue, par DGT de Rupture et par DGT continus.
 */
const camp37 = (s) => s.enc.champ.filter((x) => x.alive && !x.horsPlace).length;
function endormir(s, e, a) {
  a.hp = 1; a.over = 0;
  a.sepulcre = e; a.parti = true;
  if (a.khaslana) { phFin(s, a, 0, true); a.hp = 1; a.parti = true; } // la transformation s'arrête, l'équipe revient
  for (const x of s.extra || []) if (x.owner === a && !x.mem) x.parti = true; // GetBattleEvent : VIT 0
  s.say(`${a.name} : Sommeil mortel (${e.nom})`);
  const x = s.enc.invoquerCle((e.d.invocations || [])[0], e);
  if (x) { x.av = Infinity; x.dormeur = a; x.lie = true; x.barres = cap(s, x, "SkillP01").params[0]; }
  if (!s.allies.some((y) => y.alive && !y.parti && !y.mem)) { // toutes les cibles endormies ou à terre : défaite
    for (const y of s.allies) y.alive = false;
    s.say("Toute l'équipe est en Sommeil mortel : combat perdu");
  }
}
function reveiller(s, a) {
  const e = a.sepulcre;
  if (!e) return;
  a.sepulcre = null; a.parti = false;
  for (const x of s.extra || []) if (x.owner === a && !x.mem) x.parti = false;
  if (!a.alive) return;
  const p = cap(s, e, "Skill05").params;
  if (a.energy !== null && a.energy !== undefined) a.energy = Math.max(a.energy, Math.min(a.ecost || 100, a.energy + p[1]));
  s.heal(a, p[0] * a.max);
  s.say(`${a.name} se réveille`);
}
function coupMortel(s, e, a, tue) {
  if (!a.alive || a.parti) return;
  if (tue) s.coupFatal(a); else endormir(s, e, a);
}
function finCrepuscule(s, e) { e.crepuscule = null; }
function detruireSepulcres(s, e) {
  for (const x of s.enc.champ) if (x.alive && x.invocateur === e && x.dormeur) { x.alive = false; x.hp = 0; }
  for (const a of s.allies) if (a.sepulcre === e) reveiller(s, a);
}
const MORT = {
  caps: {
    Skill04(s, e, c) { noterRetard(e, c); e.crepuscule = { n: 0 }; s.say(`${e.nom} : ${c.nom}`); return true; },
    Skill06(s, e, c) {
      noterRetard(e, c);
      if (e.phase >= 2) for (const a of s.allies) if (a.alive && !a.mem && a.energy !== null && a.energy !== undefined) a.energy = Math.max(a.energy, a.ecost || 100);
      e.nuit = { verrous: [], reste: 2 };
      s.say(`${e.nom} : ${c.nom}`);
      return true;
    },
    Skill07(s, e, c) {
      noterRetard(e, c);
      const live = s.cibles().filter((a) => !a.mem && s.allies.includes(a));
      let l = ((e.nuit && e.nuit.verrous) || []).filter((a) => live.includes(a));
      if (!l.length) { const r = [...live]; while (r.length && l.length < 2) l.push(r.splice(Math.floor(s.rand() * r.length), 1)[0]); }
      l.sort((a, b) => live.indexOf(a) - live.indexOf(b));
      e.nuit = null;
      if (e.fx) e.fx = e.fx.filter((x) => x.mod !== "Monster_W3_Death_00_AllDamageUp");
      s.say(`${e.nom} : ${c.nom}`);
      const n = camp37(s);
      l.forEach((a, i) => coupMortel(s, e, a, n >= 5 || (n === 4 && i > 0)));
      return true;
    },
  },
  action(s, e, a) {
    const n = e.nuit;
    if (n && !e.broken && n.reste > 0 && !n.verrous.includes(a)) { n.verrous.push(a); n.reste -= 1; }
    const h = e.crepuscule;
    if (!h || h.pret || !libre(e)) return;
    h.n += 1;
    if (h.n < cap(s, e, "PassiveSkill02").params[0]) return;
    h.pret = true;
    differer(s, () => {
      if (e.crepuscule !== h) return;
      if (!e.alive || !libre(e)) { h.pret = false; return; }
      finCrepuscule(s, e);
      if (e.fx) e.fx = e.fx.filter((x) => x.mod !== "Monster_W3_Death_00_AllDamageUp");
      s.say(`${e.nom} : ${cap(s, e, "Skill05").nom} (${a.name})`);
      coupMortel(s, e, a, camp37(s) >= 5);
    });
  },
  rupture(s, e) {
    if (e.fx) e.fx = e.fx.filter((x) => x.mod !== "Monster_W3_Death_00_AllDamageUp");
    if (e.crepuscule) { finCrepuscule(s, e); varsIA(e, { AIFlag: e.phase >= 2 ? 6 : 3 }); }
  },
  phase(s, e) { finCrepuscule(s, e); e.nuit = null; detruireSepulcres(s, e); },
  mort(s, e) { detruireSepulcres(s, e); },
};
/** Une barre de moins ; la dernière réveille le dormeur. */
export function barreSepulcre(s, x) {
  if (!x.alive || !(x.barres > 0)) return;
  x.barres -= 1;
  x.barreOk = true;
  s.enc.blesser(x, x.barres > 0 ? x.max / cap(s, x, "SkillP01").params[0] : x.hp + 1, false, true);
  x.barreOk = false;
}
const SEPULCRE = {
  subi(s, x) { barreSepulcre(s, x); },
  dot(s, x) { barreSepulcre(s, x); },
  rupture(s, x) { barreSepulcre(s, x); },
  mort(s, x) { const a = x.dormeur; x.dormeur = null; if (a) reveiller(s, a); },
};
/** Fin d'une ATQ normale, d'une compétence ou d'un ultime d'un de nos personnages. */
export function actionAlliee(s, a) {
  if (!a || a.mem || !s.enc) return;
  for (const e of s.enc.champ) if (e.alive) { const p = propreDe(e); if (p && p.action) p.action(s, e, a); }
}
/**
 * Limogorille de la Troupe Chocmar (Monster_W2_Beast02_01_Ability) : une cible protégée par un bouclier renvoie la boule ; l'attaquant
 * subit alors [1] de ses PV max en DGT de glace et une DÉF −[3] (chance de base [2], [4] tours).
 */
function boulesRenvoyees(s, e, c, n) {
  for (let i = 0; i < n && e.alive; i++) explosionFrappe(s.enc, e, e, { part: c.params[1], elem: "ice", robV: 0, p: c.params, def: [3, 4, 2] });
}
const LIMOGORILLE = {
  caps: {
    Skill04(s, e, c) { noterRetard(e, c); e.weakControl = true; s.say(`${e.nom} : ${c.nom}`); return true; }, // Monster_Common_WeakControl, retiré par Skill02
    Skill01(s, e, c) {
      noterRetard(e, c);
      let n = 0;
      const l = s.cibles(), a = e.verrou && l.includes(e.verrou) ? e.verrou : s.cibleBoss(l);
      if (!a) return true;
      if ((a.shield || 0) > 0) n = 1;
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", surCibles: [a], effets: [] });
      boulesRenvoyees(s, e, c, n);
      return true;
    },
    Skill02(s, e, c) {
      noterRetard(e, c);
      e.weakControl = false;
      const tirs = [];
      for (let i = 0; i < 4; i++) { const l = s.cibles(); if (l.length) tirs.push(!i ? s.cibleBoss(l) : l[Math.floor(s.rand() * l.length)]); }
      let n = 0;
      for (const a of tirs) if (a.alive) { if ((a.shield || 0) > 0) n += 1; attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", surCibles: [a], effets: [] }); }
      boulesRenvoyees(s, e, c, n);
      return true;
    },
  },
};
/** Versions ordinaires : Phase_Flag vient des règles d'ia.json (Skill03 / Skill02, Rupture). */
const BRASIER = {
  caps: { Skill05: BRASIER_IF.caps.Skill05, Skill07: BRASIER_IF.caps.Skill07 },
  rupture(s, e) { if (e.fx) e.fx = e.fx.filter((x) => x.mod !== "XP_Elite_Fire_Skill07_AttackUp_Modifier"); },
};
const GLACE = { caps: GLACE_IF.caps };
/**
 * Démon corrodé de la Marée noire (Monster_XP_Elite01_02_Ability) : chaque Corrosion absorbée (Skill03) donne une Souillure ; à SkillP01[0],
 * charge complète : Déchéance puis Déferlement. Sans Corrosion à absorber (Skill06), DÉF −Skill06[0] pendant Skill06[1] tour.
 */
const corrDemon = (s, e) => { const p = cap(s, e, "SkillP01").params; return [p[1], p[2], p[3], p[4]]; };
const DEMON = {
  caps: {
    Skill01(s, e, c) { noterRetard(e, c); attaqueEnnemie(s, e, { ...c, corr: corrDemon(s, e) }); return true; },
    Skill02(s, e, c) { // 5 projectiles (ParallelCount), jamais deux de suite sur la même cible
      noterRetard(e, c);
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "aleatoire", cumul: true, params: [c.params[0], 5], corr: corrDemon(s, e) });
      return true;
    },
    Skill03(s, e, c) {
      noterRetard(e, c);
      let n = 0;
      for (const a of s.cibles()) if (a.rally) { a.rally = null; n += 1; }
      e.souillure = Math.min(cap(s, e, "SkillP01").params[0], (e.souillure || 0) + n);
      s.say(`${e.nom} : ${n} Corrosion(s) absorbée(s), Souillure ${e.souillure}`);
      return true;
    },
    Skill06(s, e, c) {
      noterRetard(e, c);
      e.fx = (e.fx || []).filter((x) => x.mod !== "MMonster_XP_Elite01_02_DefenceDown");
      e.fx.push({ mod: "MMonster_XP_Elite01_02_DefenceDown", prop: "DefenceAddedRatio", v: -c.params[0], n: 1, fin: c.params[1] + 1, src: e });
      return true;
    },
    Skill05(s, e, c) {
      noterRetard(e, c);
      const q = corrDemon(s, e);
      attaqueEnnemie(s, e, { ...c, texte: "", corr: null, effets: [] });
      for (const a of s.cibles()) {
        const r = a.hp / a.max;
        s.lose(a, Math.max(0, Math.min(a.hp - 1, c.params[1] * a.max)), true); // LoseHPByRatio (hors bouclier), plancher 1 PV
        s.corrosion = true;
        if (!a.rally) a.rally = { r, soin: q[1], ren: q[3] };
      }
      e.souillure = 0;
      return true;
    },
  },
  finTour(s, e) { if (e.iaEtat) e.flagAvant = e.iaEtat.vars.AIFlag; },
  rupture(s, e) { if (!(e.souillure >= cap(s, e, "SkillP01").params[0]) && e.flagAvant) varsIA(e, { AIFlag: e.flagAvant }); }, // AIFlag = 4 seulement avec la charge complète
};
const CARAPACE_IF = {
  caps: {
    Skill07(s, e, c) { // chaque frappe : Skill07[0], plus Skill07[2] par cumul d'AssistBuff ; Skill07[1] frappes, plus 1 par Brasier obscur
      noterRetard(e, c);
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "aleatoire", cumul: true, params: [c.params[0] + c.params[2] * (e.assist || 0), c.params[1]] });
      return true;
    },
  },
  rupture(s, e) { finFolie(s, e, { AIFlag_IF: 1, AIFlag: 1 }); },
};
const STATUES = { 3021020: HONNEUR, 3021030: LANCE, 3021032: { avantCap: LANCE.avantCap }, 3021040: BOUCLIER };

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
  if (e.fusion) fusionAgit(e);
  if (p && p.apres) p.apres(s, e, c, cibles);
  suivreMaitresse(s, e, c, cibles);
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
/** Une barre de robustesse vidée avant la dernière (OnBeingStanceCountDown). */
export function barrePropre(s, e) { const p = propreDe(e); if (p && p.barre) p.barre(s, e); }
export function phasePropre(s, e) { const p = propreDe(e); if (p && p.phase) p.phase(s, e); }
export function mortPropre(s, e) {
  const p = propreDe(e);
  if (p && p.mort) p.mort(s, e);
  if (e.invocateur && e.invocateur.jugeIF && e.invocateur.alive && !e.fusion) { // Skill02 : chaque Phasianus éliminé, −Skill02[2] de robustesse et une Riposte (rien en Rupture)
    const j = e.invocateur;
    differer(s, () => { if (!j.alive) return; if (!j.broken) { robMoins(s, j, cap(s, j, "Skill02").params[2]); riposteRempart(s, j); } jugeEssaim(s, j); });
  }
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
export const ecouteSubi = (e) => !!(e.couronne || e.delabre || (propreDe(e) && propreDe(e).subi));
export function subiPropre(s, e, coups, total) {
  if (e.couronne && e.hp > 0 && !e.broken && total > 0) e.hp = Math.min(e.max, e.hp + total * e.couronne.soin);
  if (e.delabre) { e.delAtk = s.capaEnCours ?? s.attacks; if (s.enc.malusCapa === e.delAtk) delabrer(s, e, e.delAtk); }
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
