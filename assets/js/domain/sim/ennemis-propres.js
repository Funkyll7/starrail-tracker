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
import { remplirJauges, effetSurEnnemi, effetSurAllie, poserMalusEnnemi, retirerMalus, difficulteOmbre, phFin, dgtMalus, dfEff, attaqueEnnemie, capEnn, gardienLibre as libre, noterRetard, porteMod, etatDissipe, tuerEnnemis, gainPanache, dgtCamp, armureGuerreDe, explosionFrappe, tirePorteur, tourbillonFin, pommyDgt, U, changerVit, tourSupFile, techTempo, PORTEURS, peinture, festin } from "./battle.js";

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

const rancune = (s, e, c, a) => poserMalusEnnemi(s, e, a, { type: "rancune", elem: "fire", controle: true, chance: c.params[1], tours: c.params[2], v: 2 });
export const PROPRES = {
  get "Monster_W3_TV_01_AI.json"() { return MIROIR; },
  get "Monster_XP_Minion04_01_AI.json"() { return FUYARD; },
  get "Monster_W5_AsatPramad_00_AI.json"() { return ASAT; },
  get "Monster_W4_DawnsEye_00_AI.json"() { return OEIL; },
  get "Monster_W2_Huanlong_00_AI_IF.json"() { return HUANLONG; },
  get "Monster_W2_HuanlongPart_00_IF_AI.json"() { return HL_LOTUS; },
  get "Monster_W2_HuanlongPart_01_AI.json"() { return HL_LOTUS; },
  get "Monster_W4_IronTombCore_00_AI.json"() { return FER; },
  // Rejeton du théophage : Festin sacrificiel. Ceux que Murata invoque (502302001, 502302005) ont une autre IA et ne lancent que Rite de la dévoration.
  "Monster_W5_Eater_00_AI.json": { caps: { Skill02(s, e, c) { noterRetard(e, c); festin(s, e); return true; } } },
  // Murata Graphia (Monster_W5_Painter_00_Ability).
  "Monster_W5_Painter_00_AI.json": {
    phase(s, e) { varsIA(e, { AIFlag: 4 }); }, // SkillP01_PhaseChange01to02 : Paysage magistral dès le début de la phase 2
    caps: {
      Skill05(s, e, c) { noterRetard(e, c); peinture(s, e); return true; },
      // @TauntOrRandomEnemy.RemoveServant, puis un second personnage au hasard ; Rancune enflammée sur les deux.
      Skill03(s, e, c) {
        noterRetard(e, c);
        const l = s.cibles().filter((a) => !a.mem), a = s.cibleBoss(l), b = s.choice(l.filter((x) => x !== a));
        const t = attaqueEnnemie(s, e, { ...c, cible: "unique", surCibles: [a, b].filter(Boolean), texte: "", malus: [], effets: [] });
        for (const x of t || []) if (x.alive) rancune(s, e, c, x);
        return true;
      },
      // DGT à toutes les cibles ; Rancune enflammée sur Skill06[3] = 2 personnages au hasard (Shuffle, MaxTargetCount).
      Skill06(s, e, c) {
        noterRetard(e, c);
        attaqueEnnemie(s, e, { ...c, cible: "tous", texte: "", malus: [], effets: [] });
        const l = s.cibles().filter((a) => !a.mem);
        for (let i = 0; i < c.params[3] && l.length; i++) rancune(s, e, c, l.splice(Math.floor(s.rand() * l.length), 1)[0]);
        return true;
      },
    },
  },
  get "Monster_W2_Feixiao_00_AI_IF.json"() { return KARMA; },
  get "Monster_XP_Elite02_03_AI.json"() { return ASCENDANTE; },
  get "Monster_W3_Aventurine_00_AI.json"() { return AVENTURINE; },
  get "Monster_W3_Aventurine_00_AI_IF.json"() { return AVENTURINE_IF; },
  get "Monster_AML_Boss_00_Part1_AI_IF.json"() { return AML_MAIN; },
  get "Monster_AML_Boss_00_Part2_AI_IF.json"() { return AML_MOTEUR; },
  get "Monster_AML_Boss_00_Part3_AI_IF.json"() { return AML_MAIN; },
  get "Monster_W1_CocoliaP1_00_IF_02_AI.json"() { return COCOLIA_IF; },
  get "Monster_W1_CocoliaP2_00_IF_AI.json"() { return COCOLIA2; },
  get "Monster_W1_Gepard_00_AI.json"() { return GEPARD; },
  get "Monster_W1_Gepard_00_IF_04_AI.json"() { return GEPARD_IF; },
  get "Monster_W1_Mecha03_00_AI.json"() { return GRIZZLY; },
  get "Monster_W1_Mecha03_00_AI_Pingshu.json"() { return GRIZZLY; },
  get "Monster_W1_Svarog_00_AI.json"() { return SVAROG; },
  get "Monster_W1_SvarogPart_00_AI.json"() { return BRAS_SVAROG; },
  get "Monster_AML_Minion04_00_AI.json"() { return ELIMINATEUR; },
  get "Monster_AML_Minion03_01_AI.json"() { return AEDE; },
  get "Monster_W2_Yanqing_00_AI.json"() { return YANQING; },
  get "Monster_W2_Yanqing_00_AI_Pingshu.json"() { return YANQING; },
  get "Monster_W4_Mascot_00_AI.json"() { return BARTHOLOS; },
  get "Monster_W4_Scholar_01_AI.json"() { return CONSEILLER; },
  get "Monster_W3_Clock_03_AI.json"() { return CIVIL_SD; },
  get "Monster_W2_Xuanlu_00_AI.json"() { return CERF; },
  get "Monster_W2_Xuanlu_04_AI.json"() { return FRUITS; },
  get "Monster_W5_Snakeman_00_AI.json"() { return RAMPANT; },
  get "Monster_W4_Nikadory_00_AI.json"() { return NIKADOR; },
  get "Monster_W4_Nikadory_00_AI_A.json"() { return NIKADOR; },
  get "Monster_W3_Sunday_00_AI.json"() { return SUNDAY; },
  get "Monster_W3_FigureBoss_00_AI.json"() { return ORDRE; },
  get "Monster_W2_Beast02_00_AI.json"() { return SINGE_MALEFIQUE; },
  get "Monster_W1_Soldier03_00_AI.json"() { return LIEUTENANT; },
  get "Monster_W1_Soldier03_00_AI_Pingshu.json"() { return LIEUTENANT; },
  get "Monster_W4_Claymore_01_AI.json"() { return CHAMPION_NOIR; },
  get "Monster_W1_Mecha03_01_AI.json"() { return RODEUR_GLACIAL; },
  get "Monster_W3_TV_03_AI.json"() { return MAGICOIDE; },
  get "Monster_W5_Guardian_00_AI.json"() { return ASTROPOLIS; },
  get "Monster_W3_Clock_00_AI.json"() { return REVEILLEUR; },
  get "Monster_W5_Ripper_00_AI.json"() { return RIPPER; },
  get "Monster_W5_Ripper_00_AI_FantasticStory.json"() { return RIPPER; },
  get "Monster_W5_RipperPart_00_AI.json"() { return LOTUS; },
  get "Monster_W5_Ranger_00_AI.json"() { return AURORE; },
  get "Monster_W3_Dinosaur_00_Boss_AI.json"() { return SINGE; },
  get "Monster_W3_Dinosaur_00_Boss_AI_IF.json"() { return SINGE; },
  get "Monster_W1_Mecha01_03_AI_IF.json"() { return SINGE; },
  get "Monster_W3_TV_02_AI_IF.json"() { return SINGE; },
  get "Monster_W3_Clock_02_AI_IF.json"() { return SINGE; },
  get "Monster_W1_Mecha01_02_Boss_AI.json"() { return SINGE; },
  get "Monster_W3_Clock_00_Boss_AI.json"() { return SINGE; },
  get "Monster_W3_TV_00_AI.json"() { return SINGE; },
  get "Monster_W3_Figure_00_AI.json"() { return FIGURE_0; },
  get "Monster_W3_Figure_01_AI.json"() { return FIGURE_1; },
  get "Monster_W3_Figure_02_AI.json"() { return FIGURE_2; },
  get "Monster_W3_Figure_00_AI_Solo.json"() { return FIGURE_0; },
  get "Monster_W3_Figure_01_AI_Solo.json"() { return FIGURE_1; },
  get "Monster_W3_Figure_02_AI_Solo.json"() { return FIGURE_2; },
  get "Monster_W3_Sunday_00_IF_AI.json"() { return SUNDAY; },
  get "Monster_W5_Fallen_00_AI.json"() { return YABULI; },
  get "Monster_W5_Fallen_00_AI_FS.json"() { return YABULI_FS; },
  get "Monster_W5_Witch_00_AI.json"() { return GERME; },
  get "Monster_SW_Boss_01_AI.json"() { return SKARA; },
  get "Monster_SW_Boss_01_AI_IF.json"() { return SKARA_IF; },
  get "Monster_SW_Minion01_02_AI.json"() { return PERFORANT; },
  get "Monster_SW_Minion01_01_AI.json"() { return INFERIEUR; },
  get "Monster_W2_Kafka_00_AI.json"() { return KAFKA; },
  get "Monster_W2_Kafka_00_IF03_AI.json"() { return MAITRESSE; },
  get "Monster_XP_Elite01_00_AI_IF.json"() { return BRASIER_IF; },
  get "Monster_XP_Elite01_01_AI_IF.json"() { return GLACE_IF; },
  get "Monster_XP_Elite01_00_AI.json"() { return BRASIER; },
  get "Monster_XP_Elite01_01_AI.json"() { return GLACE; },
  get "Monster_XP_Elite01_02_AI.json"() { return DEMON; },
  get "Monster_XP_Elite02_01_AI.json"() { return OMBRE; },
  get "Monster_W2_Beast02_01_AI.json"() { return LIMOGORILLE; },
  get "Monster_W2_Beast02_01_AI_Pingshu.json"() { return LIMOGORILLE; },
  get "Monster_W3_Death_00_AI.json"() { return MORT; },
  get "Monster_W4_Unicorn_00_AI.json"() { return PEGASE; },
  get "Monster_W4_Griffin_00_AI.json"() { return GRIFFON; },
  get "Monster_W3_Dinosaur_01_AI_IF.json"() { return CARAPACE_IF; },
  get "Monster_W5_Pam_00_AI.json"() { return POMPOM; },
  get "Monster_W5_Pam_00_AI_FantasticStory.json"() { return POMPOM; },
  get "Monster_W5_PamPart_00_AI.json"() { return POMMY_ENNEMI; },
  get "Monster_W4_Harpy_00_AI.json"() { return HARPIE; },
  get "Monster_W4_Serpent_00_AI.json"() { return SERPENTES; },
  get "Monster_W4_Serpent_01_AI.json"() { return JUGE; },
  get "Monster_W4_Serpent_01_AI_FS.json"() { return JUGE; },
  get "Monster_W1_CocoliaP1_00_AI.json"() { return COCOLIA; },
  get "Monster_W3_Sam_00_AI.json"() { return SAM; },
  get "Monster_W1_CocoliaP1_00_AI_Pingshu.json"() { return COCOLIA; },
  get "Monster_W4_FireProwler_00_AI_IF.json"() { return VOLEUR_IF; },
  get "Monster_W4_FireProwler_01_AI_IF.json"() { return RECEPTACLE_IF; },
  get "Monster_W2_Argenti_00_AI.json"() { return ARGENTI; },
  get "Monster_W2_Argenti_00_AI_Pingshu.json"() { return ARGENTI; },
  // Rôdeur brûlant : seule la variante 1023011 remet son compteur à 1 à la Rupture (OnBeingBreak).
  // Skill01 : ATQ et VIT en plus jusqu'à la Rupture ; Skill02 : DGT en plus sur les cibles sous Brûlure, qui la perdent (1023011 : tous brûlent ensuite).
  "Monster_W1_Mecha04_01_AI.json": {
    caps: {
      Skill01(s, e, c) {
        noterRetard(e, c);
        const mod = "Monster_W1_Mecha_Fire_Burning";
        if (!(e.fx || []).some((x) => x.mod === mod)) {
          (e.fx ||= []).push({ mod, prop: "AttackAddedRatio", v: c.params[0], n: 1, src: e, rupture: true }, { mod, prop: "SpeedDelta", v: c.params[1], n: 1, src: e, rupture: true });
          changerVit(e, c.params[1]);
        }
        s.say(`${e.nom} : ${c.nom} (ATQ +${Math.round(c.params[0] * 100)} %, VIT +${c.params[1]})`);
        return true;
      },
      Skill02(s, e, c) {
        const brule = (a) => (a.malus || []).some((m) => m.type === "brulure"), l = s.cibles().filter(brule), garde = e.d.id === 1023011;
        attaqueEnnemie(s, e, { ...c, malus: garde ? c.malus : [], multDe: (a) => c.params[0] + (l.includes(a) ? c.params[1] : 0) });
        if (!garde) for (const a of l) retirerMalus(a, (m) => m.type !== "brulure");
        return true;
      },
    },
    rupture(s, e) { if (e.d.id === 1023011) { const v = { Monster_W1_Mecha_Fire_AICounter_01: 1 }; if (e.iaEtat) Object.assign(e.iaEtat.vars, v); else e.iaDepart = v; } },
  },
  // Automate loup : Ordre d'abattage sur une cible sans bouclier (Flag Shield, lu avant les DGT) → OneMore et InsertFlag : Démantèlement sur l'allié au plus haut % de PV.
  "Monster_W1_Mecha04_00_AI.json": {
    avant(s, e, c) {
      if (c.cle !== "Skill06" || e.d.id === 1013021) return;
      const a = e.verrou;
      e.demantele = !!a && a.alive && !((a.shield || 0) > 0 || (s.boucEq || 0) > 0);
    },
    apres(s, e, c) {
      if (c.cle !== "Skill06" || !e.demantele) return;
      e.demantele = false;
      varsIA(e, { Monster_W1_Mecha04_00_InsertFlag: 1 });
      e.oneMoreAjout = true;
    },
    caps: {
      Skill11(s, e, c) {
        const l = s.cibles();
        if (l.length) attaqueEnnemie(s, e, { ...c, surCibles: [l.reduce((x, y) => (y.hp / y.max > x.hp / x.max ? y : x))] });
        return true;
      },
    },
  },
  "Monster_W2_LycanKing_00_AI.json": {
    caps: {
      Skill04(s, e, c) { // Ravage de la terre : tout le monde sauf lui recule ; DGT aux personnages, puis à ses compagnons
        const p = c.params;
        for (const u of s.cibles()) if (Number.isFinite(u.av)) u.av += (p[0] * 10000) / u.spd;
        attaqueEnnemie(s, e, { ...c, texte: "", elem: c.elem || "light", cible: "tous", mult: p[2] });
        noterRetard(e, c);
        for (const x of vivants(s, e)) {
          x.av += (p[1] * 10000) / x.spd;
          s.enc.blesser(x, dgtCamp(s.enc, { d: e.d, max: e.atq }, x, p[3], c.elem || "light"), false, true);
        }
        return true;
      },
    },
    phase(s, e) { const f = s.enc.folie; if (f) { if (f.jeton) folieFin(s); f.soif = 0; } },
  },
  get "Monster_W2_LycanKing_00_AI_IF.json"() { return DUEL; },
  "Monster_W2_LycanMecha_00_AI.json": {
    caps: {
      Skill04(s, e, c) {
        attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", mult: c.params[3] });
        for (const a of s.cibles()) if (!aPeur(a)) poserPeur(s, e, a, c.params[0]);
        return true;
      },
      Skill05(s, e, c) {
        const p = c.params;
        attaqueEnnemie(s, e, { ...c, texte: "", cible: "diffusion", mult: p[0], adj: p[1], multDe: (a) => p[0] + (aPeur(a) ? p[2] : 0) });
        return true;
      },
    },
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
        const x = s.enc.invoquerCle((e.d.invocVar || {}).SummonID || (e.d.invocations || [])[0], e, "KeepOnEdge");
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

/* --- Septimus (Monster_W3_Sunday_00_Ability) et le Chef d'orchestre cacophonique (…_IF, Ombre) ------------------------------------------------------
 * Quatre Échos des rêves passés aux PV partagés. Une barre de robustesse vidée donne à notre équipe un bouclier commun (Marche dans la lumière).
 * Dernière phase (IF : 2, sinon 3) : 7 tours de charge, chacun aussitôt après l'action d'un allié, puis Au commencement était l'action.
 * Ombre, HardLevel 3 et 4 : les Échos portent chacun une faiblesse (feu, foudre, quantique, imaginaire), partagée quand il est brisé. */
const SUN_TYPES = ["fire", "light", "quantum", "imag"], SUN_BOUCLIER = "MMonster_W3_Sunday_00_Skill07_Shield_Modifier";
const sunFin = (e) => e.phase >= (e.sun.IF ? 2 : 3);
const sunEchos = (s, e, valides) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && x.sunEcho && (!valides || libre(x)));
function sunFaible(e, x, el) {
  if (x.faibles.has(el)) return;
  x.faibles.add(el);
  x.res[el] = (x.res[el] || 0) - e.sun.res;
}
function sunSansFaiblesse(e, x) {
  for (const el of x.faibles) x.res[el] = (x.res[el] || 0) + e.sun.res;
  x.faibles = new Set(); x.sunPartage = false;
}
/** SkillP03 : toutes les faiblesses effacées, une par Écho, de gauche à droite. */
function sunRepartit(s, e) {
  e.sun.pose = false;
  sunSansFaiblesse(e, e);
  sunEchos(s, e).forEach((x, i) => { sunSansFaiblesse(e, x); sunFaible(e, x, SUN_TYPES[i % 4]); });
}
/** Début de combat et de phase : lui seul porte les quatre faiblesses, jusqu'à son tour. */
function sunFaiblesses(s, e) {
  if (!e.sun.res) return;
  for (const x of [e, ...sunEchos(s, e)]) sunSansFaiblesse(e, x);
  for (const el of SUN_TYPES) sunFaible(e, e, el);
  e.sun.pose = true;
}
function sunRemet(s, e, dissipe) { // ExitBreakState, ResetStance
  for (const x of sunEchos(s, e)) {
    x.broken = false; x.tough = x.toughMax;
    if (dissipe) x.gel = 0;
  }
}
function sunBouclierFini(e) {
  e.bouclierSt = 0;
  otePar(e, SUN_BOUCLIER);
  if (!e.sun.IF) e.weakControl = false;
}
function sunChant(s, e, c, base) {
  const p = c.params;
  if (!e.sun.chante && base === p[0]) { // MMonster_W3_Sunday_00_LightTeamLockHP : PV verrouillés au premier chant
    e.sun.chante = true; s.verrouPV = true;
  }
  attaqueEnnemie(s, e, { ...c, cible: "tous", texte: "", effets: [], malus: [], params: [base + p[2] * sunEchos(s, e, true).length] });
  s.verrouPV = false;
}
/* Écho de l'horizon lointain (BattleEvent 60038), créé par Septimus quand le monstre porte l'étiquette « Peakbattle » : l'Arbitrage.
 * 200 d'énergie, 50 au départ, +12,5 par action d'un allié pendant un tour allié (hors ultime) et par Rupture d'un ennemi. Plein, il part :
 * 360 % de ses PV en DGT imaginaires partagés entre tous les ennemis, sans DÉF, et 60 de robustesse à chacun. */
const HORIZON = { max: 200, debut: 50, action: 12.5, rupture: 12.5, part: 3.6, rob: 60, pv: 90, ratio: { 90: 236.535, 95: 294.42172, 100: 363.84018 } };
function horizonGain(e, v) { if (e && e.sun && e.sun.horizon !== undefined) e.sun.horizon = Math.min(HORIZON.max, e.sun.horizon + v); }
function horizonFrappe(s, e) {
  e.sun.horizon = 0;
  const enc = s.enc, l = enc.vivants().slice();
  s.say("Écho de l'horizon lointain");
  const pv = HORIZON.pv * (HORIZON.ratio[e.niv] || HORIZON.ratio[100]);
  for (const c of l) {
    if (!c.alive) continue;
    const res = Math.max(-1, Math.min(0.9, c.res.imag || 0));
    enc.blesser(c, (pv * HORIZON.part / l.length) * (1 - res) * (c.broken ? 1 : 0.9));
    if (c.alive && !c.broken && c.faibles.has("imag") && !(c.bouclierSt > 0)) { robMoins(s, c, 3 * HORIZON.rob); }
  }
  if (enc.roi === "esprits") for (const a of [...s.allies, ...s.extra]) if (a.alive && a.batk) a.atk += 0.2 * a.batk; // Esprits passionnés : cumulable
}
const SUNDAY = {
  debut(s, e) {
    const v = !!cap(s, e, "SkillEX03");
    e.sun = { IF: v, res: 0, chante: false };
    if (!v && s.enc.mode === "arbitrage") e.sun.horizon = HORIZON.debut;
    e.res = { ...e.res };
    const i = s.enc.champ.indexOf(e);
    for (let k = 0; k < 4; k++) {
      const x = s.enc.invoquerCle((e.d.invocations || [])[0], e);
      if (!x) break;
      x.sunEcho = true; x.lie = true; x.partageAvec = e; x.res = { ...x.res };
      s.enc.champ.splice(s.enc.champ.indexOf(x), 1);
      s.enc.champ.splice(k < 2 ? i + k : i + k + 1, 0, x);
      if (v && difficulteOmbre(e) >= 4) { x.toughMax += (3 * cap(s, e, "SkillEX04").params[0]) / 3; x.tough = x.toughMax; }
    }
    if (v && difficulteOmbre(e) >= 3) { e.sun.res = cap(s, e, "SkillEX03").params[0]; sunFaiblesses(s, e); }
  },
  debutTour(s, e) { if (e.sun.pose && libre(e)) sunRepartit(s, e); },
  finTour(s, e) {
    // …_RemoveOneMore : une seule action en dernière phase, et pour le Tempestoso chargé
    e.omRetire = sunFin(e) || (!e.sun.IF && e.phase === 2 && !!e.iaEtat && e.iaEtat.vars.AIFlag === 7);
    if (e.sun.IF && e.phase >= 2 && libre(e)) sunRemet(s, e, true); // SkillP04
  },
  barre(s, e) { // OnBeingStanceCountDown → Insert_Phase03
    const p = cap(s, e, "SkillP02").params, o = (e.sun.IF ? p[0] : p[3]) * (e.d.atq || e.atq), n = s.boucEq || 0;
    s.boucEq = e.sun.IF && n > 0 ? n + (o * o) / (o + p[1] * n) : n + o;
    s.say(`Marche dans la lumière : bouclier d'équipe ${Math.round(s.boucEq)}`);
  },
  subi(s, e) { if (e.fx && e.fx.some((x) => x.mod === SUN_BOUCLIER) && !(e.bouclierSt > 0)) sunBouclierFini(e); },
  rupture(s, e) {
    SUNDAY.barre(s, e); // la dernière barre compte aussi
    horizonGain(e, HORIZON.rupture);
    if (e.bouclierSt > 0) sunBouclierFini(e);
    if (e.sun.IF) {
      for (const x of sunEchos(s, e)) if (!x.broken) { x.sunMuet = true; s.enc.casser(x, null, null); x.sunMuet = false; }
      if (e.phase === 1) { const f = e.iaEtat ? e.iaEtat.vars.AIFlag : 1; varsIA(e, { AIFlag: f >= 9 || f <= 2 ? 1 : 7 }); if (e.sun.res) e.sun.pose = true; }
      e.sun.reagit = false;
    } else {
      const p = cap(s, e, "SkillP02").params, f = e.iaEtat ? e.iaEtat.vars.AIFlag : 1;
      e.av += (p[sunFin(e) ? 4 : 0] * 10000) / e.spd;
      varsIA(e, { AIFlag: e.phase === 1 ? ([2, 4, 6].includes(f) ? f - 1 : f) : 1 });
      e.sun.reagit = false; e.sun.compte = null;
    }
    if (!sunFin(e)) e.omRetire = false;
  },
  phase(s, e) {
    if (e.bouclierSt > 0) sunBouclierFini(e);
    for (const a of s.allies) retirerMalus(a, (m) => m.type !== "reve" && m.type !== "sommeil");
    sunRemet(s, e, true);
    Object.assign(e.sun, { compte: null, reagit: false });
    if (sunFin(e)) {
      e.av = 0; e.omRetire = true;
      varsIA(e, { AIFlag: 1 });
      if (e.sun.IF) sunFaiblesses(s, e);
      else { // Phase02to03 : Échos retirés, Phase03_PowerUp
        for (const x of sunEchos(s, e)) { x.alive = false; x.hp = 0; }
        s.enc.champ = s.enc.champ.filter((x) => x.alive);
        (e.fx ||= []).push({ mod: "MMonster_W3_Sunday_00_Phase03_PowerUp", prop: "AllDamageTypeAddedRatio", v: cap(s, e, "SkillP01").params[0], n: 1, src: e });
        e.faibles = new Set(["phys", "ice", "wind", ...SUN_TYPES]);
      }
    } else { // Phase01to02 : le chœur chante aussitôt, puis un tour entier
      e.av = 10000 / e.spd;
      varsIA(e, { AIFlag: 8 });
      const c = cap(s, e, "Skill06");
      differer(s, () => { if (e.alive) sunChant(s, e, c, c.params[1]); });
    }
  },
  tourAllie(s, e) {
    if (e.sun.reagit && !e.broken) e.av = 0; // Skill09_ReactionModel
    horizonGain(e, HORIZON.action);
    if (e.sun.horizon >= HORIZON.max) horizonFrappe(s, e);
  },
  caps: {
    Skill04(s, e, c) { noterRetard(e, c); s.say(`${e.nom} : ${c.nom}`); return true; },
    Skill042(s, e, c) { noterRetard(e, c); if (e.sun.IF) sunRemet(s, e, true); s.say(`${e.nom} : ${c.nom}`); return true; },
    Skill05(s, e, c) {
      const n = sunEchos(s, e, true).length;
      attaqueEnnemie(s, e, { ...c, cible: "unique", texte: "", effets: [], malus: [], params: [c.params[0] * n] });
      if (!e.sun.IF) sunRemet(s, e, false);
      return true;
    },
    Skill052(s, e, c) {
      noterRetard(e, c); s.say(`${e.nom} : ${c.nom} échoue`);
      if (e.sun.IF) robMoins(s, e, e.iaEtat && e.iaEtat.vars.AIFlag === 10 ? cap(s, e, "Skill06").params[3] : cap(s, e, "Skill05").params[1]);
      else sunRemet(s, e, false);
      return true;
    },
    Skill06(s, e, c) { sunChant(s, e, c, c.params[0]); if (!e.sun.IF) sunRemet(s, e, false); return true; },
    Skill07(s, e, c) {
      const p = c.params;
      noterRetard(e, c);
      e.fx = (e.fx || []).filter((x) => x.mod !== SUN_BOUCLIER);
      e.bouclierSt = p[0] * e.max;
      e.fx.push({ mod: SUN_BOUCLIER, prop: "AllDamageTypeAddedRatio", v: p[1], n: 1, src: e });
      if (!e.sun.IF) { e.fx.push({ mod: SUN_BOUCLIER, prop: "AllDamageReduce", v: p[2], n: 1, src: e }); e.weakControl = true; }
      s.say(`${e.nom} : ${c.nom}`);
      return true;
    },
    Skill09(s, e, c) {
      noterRetard(e, c);
      const u = e.sun;
      if (u.compte == null) { u.compte = 7; for (const m of ["", "IF_"]) (e.iaMods ||= new Set()).add(`MMonster_W3_Sunday_00_${m}Skill08_TheWorld_V4`); }
      u.compte = Math.max(-1, u.compte - 1);
      varsIA(e, { W3_Sunday_00_TimePause_ActionCounter: u.compte });
      e.retardAction = 1.728;
      u.reagit = true;
      s.say(`${e.nom} : ${c.nom} (${u.compte})`);
      return true;
    },
    Skill10(s, e, c) {
      noterRetard(e, c);
      attaqueEnnemie(s, e, { ...c, cible: "tous", texte: "", effets: [], malus: [], sansDef: true });
      e.sun.compte = null; e.sun.reagit = false;
      for (const m of ["", "IF_"]) if (e.iaMods) e.iaMods.delete(`MMonster_W3_Sunday_00_${m}Skill08_TheWorld_V4`);
      return true;
    },
  },
};
const SUN_ECHO = {
  caps: {
    Skill01(s, x, c) {
      const l = attaqueEnnemie(s, x, { ...c, texte: "", effets: [], malus: [] });
      for (const a of l || []) if (a.av !== undefined) a.av += (c.params[1] * 10000) / a.spd;
      return true;
    },
  },
  rupture(s, x) {
    const e = x.invocateur;
    if (!e || !e.alive) return;
    horizonGain(e, HORIZON.rupture);
    if (!e.sun.IF) { x.av += (cap(s, e, "SkillP02").params[2] * 10000) / x.spd; return; }
    if (e.sun.res && !x.sunPartage) { // WeaknessShare
      x.sunPartage = true;
      const el = SUN_TYPES[sunEchos(s, e).indexOf(x) % 4];
      for (const y of [e, ...sunEchos(s, e)]) if (y !== x) sunFaible(e, y, el);
    }
    if (!x.sunMuet && !e.broken) robMoins(s, e, cap(s, x, "SkillP01").params[0]); // PartBreak_StanceValue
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
  const x = s.enc.invoquerCle((e.d.invocVar || {})[`SummonID_${type}`], e, type === 3 || !vfiInvocs(s, e, type).length ? "First" : "Last");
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
  e.tough -= v / 3; // l'excédent passe à la barre suivante (casser)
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
    const g = s.enc.invoquerCle(cle, e, "KeepOnEdge");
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
      // Skill03_Phase02 : UN Germe au hasard (Retarget MaxNumber 1), puis un seul bonus et un seul soin, dès qu'il reste un équipier.
      const autres = vivants(s, e).filter((x) => x !== e), germes = autres.filter((x) => x.iaMods && x.iaMods.has(FAIM));
      const g = germes.length ? germes[Math.floor(s.rand() * germes.length)] : null, l = g ? [g] : [];
      if (g) {
        g.devoreParBoss = true; // MDF_BossOrder : Yabuli ne perd pas ses 2 % de PV
        if (e.yabFS) { s.enc.blesser(g, g.max * c.params[4], true, true); g.devoreParBoss = false; } // Fiction pure : le Germe perd 50 % de ses PV max
        else tuerEnnemis(s, e, l);
      }
      if (autres.length) {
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
  finTour(s, e) { if ((e.phase >= 2 || e.yabFS) && e.yeux >= YEUX) differer(s, () => tousEnMoi(s, e)); },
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
/** Fiction pure (5034014, Monster_W5_Fallen_00_Config_FS, PassiveSkillInitiate_FS) : règles de la phase 2 dès l'arrivée, sans cérémonie ni Lysisgénèse ;
 *  les Germes sont ceux de la vague (Passive_FS : OnEnterBattle et OnListenCharacterCreate). */
const YABULI_FS = {
  ...YABULI,
  debut(s, e) {
    e.yabFS = true; e.yeux = 0; e.lysis = {};
    for (const g of s.enc.champ) if (g !== e && g.alive) affame(s, e, g);
  },
  phase: undefined,
  mort(s, e) { YABULI.mort(s, e); for (const g of s.enc.champ) if (g.yabuli === e) { g.yabuli = null; if (g.iaMods) g.iaMods.delete(FAIM); } }, // RemoveWhenCasterDead
};
function affame(s, e, g) { // SpecialPassive, OnStack : un ordre d'attaque de plus tant que les attaquants sont moins nombreux
  if (ia(g) !== "Monster_W5_Witch_00_AI.json" || g.yabuli) return;
  g.yabuli = e; (g.iaMods ||= new Set()).add(FAIM);
  const l = s.enc.champ.filter((x) => x.alive && x.iaMods && x.iaMods.has(FAIM)), n = l.filter((x) => x.ordre).length;
  if (n < l.length - n) { g.ordre = true; g.iaDepart = { AIFlag: 2 }; if (g.iaEtat) g.iaEtat.vars.AIFlag = 2; }
}
const GERME = {
  debut(s, e) { const y = s.enc.champ.find((x) => x.alive && x.yabFS); if (y) affame(s, y, e); },
  avantCap(s, e, c) {
    if (c.cle !== "Skill01") return c;
    const a = s.cibles().find((x) => (x.malus || []).some((m) => m.nom === CALIBRAGE));
    return a ? { ...c, surCibles: [a] } : c;
  },
  caps: {
    Skill02(s, e, c) { // cible : Yabuli (AIModifierNameSelector) ; sans lui, une autre unité de son camp
      const b = e.invocateur || e.yabuli;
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
  if (s.enc.roi === "poussee") vit *= 1.5; // Poussée logistique (BattleEvent 20032, SpeedAddedRatio +50 %)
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
        const r = s.enc.invoquerCle((e.d.invocations || [])[0], e, "KeepOnEdge");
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
/* --- Vestiges du rire (Monster_W5_JK_03) : Skill01, entre ses deux frappes (40 % / 60 %), vole jusqu'à Skill01[1] Panaches, un par un ; à chaque Panache
 * manquant, la cible perd SkillP01[0] de ses PV max (LoseHPByRatio, plancher 1). Au coup fatal, il rend le double des Panaches volés (Skill03). ------- */
const VESTIGES = {
  apres(s, e, c, cibles) {
    if (c.cle !== "Skill01") return;
    const a = cibles[0], p = cap(s, e, "SkillP01").params[0];
    for (let i = 0; i < c.params[1]; i++) {
      if ((s.panache || 0) >= 1) { s.panache -= 1; e.vole = (e.vole || 0) + 1; }
      else if (a && a.alive) s.lose(a, Math.max(0, Math.min(a.hp - 1, p * a.max)), true);
    }
    if (e.vole) s.say(`${e.nom} : ${e.vole} Panache(s) volé(s)`);
  },
  mort(s, e) { if (e.vole && !s.enc.explose) { gainPanache(s, 2 * e.vole); e.vole = 0; } },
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

/* --- Aigle météorique (Monster_W4_Harpy_00) : dès qu'un Aigle a utilisé une capacité (_ListenSkillUsed), Éclat des météores sur un compagnon sans
 * Chevauche-tempête, au plus une fois par 120 AV pour cette capacité (ByCompareSkillUsageLimit, ActionDelay 12) ; sinon, l'attaque. ----- */
const HARPIE = {
  caps: {
    Skill02(s, e, c) {
      const l = s.enc.champ.filter((x) => x !== e && x.alive && !x.horsPlace && !x.tempete && !(x.iaMods && x.iaMods.has("MCommon_FastAction_Permanent")));
      if (!l.length || (s.enc.harpieT !== undefined && s.t - s.enc.harpieT < 120)) {
        const a = cap(s, e, "Skill01");
        if (a) attaqueEnnemie(s, e, a);
        return true;
      }
      noterRetard(e, c);
      s.enc.harpieT = s.t;
      const x = l[Math.floor(s.rand() * l.length)];
      x.tempete = 1;
      (x.iaMods ||= new Set()).add("MCommon_FastAction");
      s.say(`${e.nom} : ${c.nom} sur ${x.nom}`);
      harpieVu(s);
      return true;
    },
  },
  apres(s) { harpieVu(s); },
};
/** OnListenAfterSkillUse : tous les Aigles présents savent qu'une capacité a été utilisée. */
function harpieVu(s) { for (const x of s.enc.champ) if (x.alive && propreDe(x) === HARPIE) varsIA(x, { _ListenSkillUsed: 1 }); }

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
const PAR_CAPACITE = { get 503204001() { return VESTIGES; }, get 801501201() { return AML_BOSS; }, get 100201501() { return COCO_LANCE; }, get 100201601() { return COCO_LANCE; }, get 100206001() { return COCO_LANCE; }, get 100206101() { return COCO_LANCE; }, get 100206201() { return COCO_LANCE; }, get 100206301() { return COCO_LANCE; }, get 100402001() { return GEPARD; }, get 200202001() { return EPEE_VOLANTE; }, get 200202101() { return EPEE_VOLANTE; }, get 401206001() { return CONQUIS_UNITE; }, get 501202001() { return LOYAUTE; }, get 200401006() { return KAFKA; }, get 401203001() { return CHASSERESSE; }, get 801204003() { return COMEDIOLOGUE; }, 801220203: { mort(s, e) { s.gagnePC(cap(s, e, "PassiveSkill01").params[0]); } }, get 302201101() { return SUN_ECHO; }, get 302201001() { return SUN_ECHO; }, 803301007: CHEF, 803201002: AGENT, 803202002: AGENT, 406202002: SANG, 300205003: POUBELLE, 501210004: MAGIQUE, 101203001: SCARABEE, 300203003: CHIEN, get 301203003() { return SEPULCRE; } };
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
/** Kafka de base (Monster_W2_Kafka_00) : mêmes capacités que la Maîtresse, sans Révélation ni Folie ; Cruauté : Skill06[1] fois par action. */
const KAFKA = {
  get caps() {
    return {
      Skill01(s, e, c) {
        noterRetard(e, c);
        const avant = new Set(s.cibles().filter(stupefait));
        for (const a of attaqueEnnemie(s, e, { ...c, texte: "" }) || []) if (avant.has(a) && a.alive) tremblement(s, a);
        return true;
      },
      Skill02: MAITRESSE.caps.Skill02,
      Skill03(s, e, c) {
        noterRetard(e, c);
        attaqueEnnemie(s, e, { ...c, texte: "" });
        for (const a of s.cibles()) if (a.alive && stupefait(a)) tremblement(s, a);
        return true;
      },
      Skill05: MAITRESSE.caps.Skill05,
    };
  },
};
/** Automate grizzly (Monster_W1_Mecha03_00_Ability). Ordre d'enragement : Provocation, chance [0], [1] tours ; Rupture pendant Ordre de surcombustion
 *  (Monster_Mecha03_00_BreakResetCharge) : la charge recommence (AIFlag 4). */
const GRIZZLY = {
  caps: {
    Skill04(s, e, c) {
      noterRetard(e, c);
      for (const a of s.cibles()) if (a.alive) {
        retirerMalus(a, (m) => m.type !== "provocation" || m.src !== e);
        poserMalusEnnemi(s, e, a, { type: "provocation", chance: c.params[0], tours: c.params[1] });
      }
      return true;
    },
  },
  rupture(s, e) { if ((e.fx || []).some((x) => x.mod === "W1_Mecha02_AttackBuff") && e.iaEtat) e.iaEtat.vars.AIFlag = 4; },
};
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
  const p = cap(s, b, "Skill05").params, stup = new Set(l.filter(stupefait));
  const a = frappeEquipier(s, u, b, l, p[1], p[2], p[3]);
  if (stup.has(a) && a.alive) cruaute(s, b, a);
}
/** MCommon_MindControl_Damage : ATQ du boss × v × part d'ATQ du personnage dominé dans l'équipe, bornée. */
function frappeEquipier(s, u, b, l, v, max, min) {
  const a = l[Math.floor(s.rand() * l.length)], eq = s.allies;
  const r = Math.max(min, Math.min(max, u.atk / (eq.reduce((x, y) => x + y.atk, 0) / eq.length)));
  const df = dfEff(a), el = u.el || u.elem;
  s.lose(a, b.atq * v * r * (1 - df / (df + 200 + 10 * b.niv)) * (1 - ((a.resElem && a.resElem[el]) || 0)) * s.reducSubie(a, "ennemi"));
  s.say(`${u.name} : dominé, attaque ${a.name}`);
  return a;
}
function suivreMaitresse(s, e, c, cibles) {
  const b = s.enc.champ.find((x) => x.alive && x !== e && (x.mde || propreDe(x) === KAFKA));
  if (b && !b.mde) { const k = `${s.t}|${e.id}`; if (b.cruaute === k) return; if (e.enAction && cibles.length) { const a = c.cible === "tous" ? s.cibleBoss(cibles) : cibles[0]; if (a.alive && stupefait(a)) { b.cruaute = k; differer(s, () => cruaute(s, b, a)); } } return; }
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
      if (!a) return true; // plus aucun allié vivant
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
  const x = s.enc.invoquerCle((e.d.invocations || [])[0], e, "Bord");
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
/** Fin du tour d'un de nos personnages. */
export function finTourAllie(s, u) {
  for (const e of s.enc.champ) if (e.alive) { const p = propreDe(e); if (p && p.tourAllie) p.tourAllie(s, e, u); }
}
/** Fin d'une ATQ normale, d'une compétence ou d'un ultime d'un de nos personnages. */
export function actionAlliee(s, a, genre) {
  s.pcN = 0;
  if (!a || a.mem || !s.enc) return;
  for (const e of s.enc.champ) if (e.alive) { const p = propreDe(e); if (p && p.action) p.action(s, e, a, genre); }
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
/* --- Projection dans le miroir (Monster_W3_TV_01_Ability, MonsterRandomPool 1) : elle agit dès le début (SetActionDelay 0) et devient un ennemi tiré au
 * hasard : élite à Skill01[0] de chances s'il n'y a pas déjà une élite copiée en vie, sinon un petit. Il garde les PV, les stats, les faiblesses et les malus
 * de la Projection (Monster_FormChange : InheritAllProperties, InheritSummonerWeakness, InfectModifier) et attend une jauge pleine. */
const MIROIR_ELITES = [1013020, 1023010, 2013020, 2023020, 2023030, 3003010, 8003010, 8003020, 8003030, 8003050, 8013010];
const MIROIR_PETITS = [1012020, 1002040, 1002030, 1012010, 2002010, 2002030, 2022060, 2012010, 3002010, 3001020, 3002040, 3001010, 8001030, 8002010, 8012030, 8032020];
const MIROIR = {
  debut(s, e) { e.av = 0; },
  caps: {
    Skill01(s, e, c) {
      const enc = s.enc, E = enc.cfg.ennemis, elite = !enc.champ.some((x) => x.alive && x.copieElite) && s.rand() < c.params[0];
      const id = s.choice(elite ? MIROIR_ELITES : MIROIR_PETITS), cle = Object.keys(E).find((k) => k.startsWith(`${id}@`));
      const { niveau, pv, atq, def, vit, robustesse, faiblesses, res, resEffets } = e.d;
      const x = enc.creer({ d: { ...E[cle], niveau, pv, atq, def, vit, robustesse, faiblesses, res, resEffets }, cle }, true);
      Object.assign(x, { copieElite: elite, hp: x.max * (e.hp / e.max), tough: e.tough, faibles: e.faibles, malus: e.malus, av: 10000 / x.spd });
      if (e.fx) (x.fx ||= []).push(...e.fx);
      for (const d of Object.values(s.dotsBrut || s.dots)) if (d.ennemi === e) d.ennemi = x;
      enc.champ.splice(enc.champ.indexOf(e), 1, x);
      if (enc.cible === e) enc.cible = x;
      e.alive = false;
      s.say(`${e.nom} devient ${x.nom}`);
      return true;
    },
  },
};
/* --- Magoret séquenceur (Monster_XP_Minion04_01_Ability) : effrayé, il panique, puis s'enfuit à sa 3e action (EscapeFromBattle, sans élimination). */
const FUYARD = {
  caps: {
    Skill03(s, e, c) { s.say(`${e.nom} : ${c.nom}`); s.enc.fuite(e); return true; },
  },
};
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
  if (e.tempete) { e.tempete = 0; if (e.iaMods) e.iaMods.delete("MCommon_FastAction"); } // MCommon_FastAction, OnBeingBreak
  if (e.couronne) { for (const el of e.couronne.poses) e.faibles.delete(el); e.couronne = null; e.iaMods.delete(COURONNE); }
  if (p && p.rupture) p.rupture(s, e);
}
/** Une barre de robustesse vidée avant la dernière (OnBeingStanceCountDown). */
export function barrePropre(s, e) { const p = propreDe(e); if (p && p.barre) p.barre(s, e); }
export function phasePropre(s, e) { const p = propreDe(e); if (p && p.phase) p.phase(s, e); }
export function mortPropre(s, e) {
  const p = propreDe(e), rip = ripper(s);
  if (rip && rip !== e) {
    const d = s.dernierAttaquant;
    finiDeRire(s, rip);
    if (!s.enc.explose && d && d.bonheur) bonheur(s, d, -1);
  }
  if (p && p.mort) p.mort(s, e);
  if (s.enc && s.enc.champ.some((x) => x.aguet)) aguetVerif(s.enc);
  if (e.invocateur && e.invocateur.jugeIF && e.invocateur.alive && !e.fusion) { // Skill02 : chaque Phasianus éliminé, −Skill02[2] de robustesse et une Riposte (rien en Rupture)
    const j = e.invocateur;
    differer(s, () => { if (!j.alive) return; if (!j.broken) { robMoins(s, j, cap(s, j, "Skill02").params[2]); riposteRempart(s, j); } jugeEssaim(s, j); });
  }
  if (e.invocateur && e.invocateur.duelIF && e.invocateur.alive) loupAbattu(s, e.invocateur);
  const c = s.enc.champ.filter((x) => x.alive && x !== e); // Insatiable vanité seule : elle disparaît
  if (c.length && c.every((x) => ia(x) === "Monster_W3_Ghost_00_AI.json")) differer(s, () => { const l = c.filter((x) => x.alive); if (l.length) tuerEnnemis(s, l[0], l); });
}
/** Capacité ajustée avant d'être jouée (multiplicateur dépendant de l'état). */
export function ajusterPropre(s, e, c) { const p = propreDe(e); return p && p.avantCap ? p.avantCap(s, e, c) : c; }
/** Un DoT de notre équipe vient de le toucher. */
export function dotPropre(s, e) { const p = propreDe(e); if (p && p.dot) p.dot(s, e); }
export function debutTourPropre(s, e) {
  if (e.saignCamp) { // Monster_W2_Beast01_03_Bleed, OnPhase1
    for (const x of e.saignCamp) if (e.alive) { s.enc.blesser(e, dgtCamp(s.enc, x.src, e, x.part, x.elem || "phys"), false, true); x.tours -= 1; }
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
export function allieComi(s, u) { for (const e of s.enc.champ) if (e.alive) { const p = propreDe(e); if (p && p.comi) p.comi(s, e, u); } }
export function allieAttaque(s, a, kind, touches) {
  if (s.enc.sam && s.pcN > 0 && touches) samFrappe(s, touches);
  if (touches && s.enc.champ.some((e) => e.loyal)) differer(s, () => { for (const e of touches) if (e.loyal) { if (e.loyal.alive && e.alive) gainPanache(s, e.loyalN); e.loyal = null; } }); // Loyauté : fin après une attaque
  if (s.enc.oeil && touches) differer(s, () => oeAttaque(s, a, touches));
  if (a.bonheur) bonheur(s, a, -1);
  duelNoirFrappe(s, a);
  if (a.duelCran > 0 || (a.owner && a.owner.duelCran > 0)) duelFrappe(s, a, touches);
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
export function allieCompetence(s, a) { if (s.pcN === 1) { nikGloirePlus(s, a); s.gloireDonnee = true; } if (s.enc.sam && s.pcN === 1) samCalcine(s, a); const m = a && a.malus && edit(a, 3); if (m) punir(s, a, m); }

/* --- Folie lunaire (MMonster_W2_Lycan_RageControllerV2, RageMarkV2, Modifier_BattleEventAbility_Rage) : Hoolay, Cercueil hurlant, Loups-soldats ------
 * Soif de sang : +1 à chaque attaque de leur camp, hors Folie ; seuil = le plus grand des paramètres des loups présents, −2 au premier Cercueil (Skill06).
 * Au seuil, le premier loup libre du plus haut rang lance la Folie : tous les loups l'ont, compte à rebours à VIT 105 (20009) ou 60 si c'est un Cercueil (20011).
 * Elle finit au tour du compte à rebours, ou quand plus aucun loup ne l'a : la Rupture la retire au loup touché.
 * Hoolay : VIT en plus, action immédiate, Colère ; ses loups gagnent une action par tour au lieu de la VIT. Cercueil : VIT en plus mais une seule action.
 * La meute (20008) est replacée juste après le compte à rebours (SetActionDelay : délai du compte à rebours + 0,1). */
const LOUPS = { 203201: "griffe", 203202: "devore", 203301: "cercueil", 203401: "chef" };
const genreLoup = (e) => (e.d.ia === "Monster_W2_LycanKing_00_AI_IF.json" ? null : LOUPS[String(e.d.id).slice(0, 6)] || null);
export function loupCree(enc, e) {
  const g = genreLoup(e);
  if (!g || enc.champ && enc.champ.some((x) => x.duelIF)) return;
  const f = (enc.folie ||= { soif: 0, max: 0, colere: 0, jeton: null, chef: null, cri: false, file: [] });
  const p = (cle) => (capEnn({ enc }, e, cle) || { params: [] }).params;
  e.capableFolie = g;
  let max;
  if (g === "chef") { f.chef = e; const p1 = p("SkillP01"), p2 = p("SkillP02"); e.loup = { vit: [p1[0], p1[3]], seuil: p2[0], depart: p2[1], rob: p2[2] / 3, remise: p2[3], retard: p2[4], parLoup: p("SkillP03")[0] || 0 }; max = p1[2]; }
  else if (g === "cercueil") { e.loup = { vit: p("SkillRage")[0] }; max = p("SkillP01")[0]; }
  else { const q = p("Skill02"); e.loup = { vit: q[0], soin: g === "devore" ? q[1] : 0 }; max = g === "devore" ? q[2] : q[3]; }
  if (!f.cri && f.max < max) f.max = max;
  if (g === "cercueil" && !f.cri) { f.cri = true; f.max -= p("SkillP01")[1]; }
  if (f.jeton && f.chef && f.chef.alive && enc.s) folieEntre(enc.s, e);
  vitMeute(enc, e);
}
/** SkillP03[0] : VIT de Hoolay en plus par loup de son camp. */
function vitMeute(enc, plus, mort) {
  const c = enc.folie.chef;
  if (!c || !c.alive || !c.loup.parLoup) return;
  const l = new Set((enc.champ || []).filter((x) => x.alive && x.capableFolie));
  if (plus) l.add(plus);
  l.delete(c); l.delete(mort);
  const v = c.loup.parLoup * l.size * c.vitBase;
  changerVit(c, v - (c.vitMeute || 0));
  c.vitMeute = v;
}
export function loupMort(s, e) {
  const f = s.enc.folie;
  if (e.folieOn) folieQuitte(s, e);
  vitMeute(s.enc, null, e);
  if (s.enc.champ.some((x) => x.alive && x !== e && x.capableFolie)) return;
  if (f.jeton) folieFin(s);
  Object.assign(f, { soif: 0, max: 0, cri: false, colere: 0 });
}
function folieEntre(s, x) {
  if (x.folieOn) return;
  const f = s.enc.folie, g = x.capableFolie;
  x.folieOn = true;
  if (g !== "chef" && g !== "cercueil" && f.chef && f.chef.alive) { x.folieMeute = true; x.loupActions = x.actions; x.actions = 2; return; }
  x.folieV = g === "chef" ? x.loup.vit[(x.phase || 1) >= 2 ? 1 : 0] : x.loup.vit;
  x.folieMult = 1 + x.folieV;
  changerVit(x, x.folieV * x.vitBase);
  if (g === "cercueil") varsIA(x, { Phase_Flag: 2, AIFlag: 4 });
  if (g !== "chef") return;
  varsIA(x, { AIFlag: (x.phase || 1) >= 2 ? 5 : 1 });
  f.colere = x.loup.depart;
  if (s.tourDe === x) x.retardAction = 0; else x.av = 0;
}
/** Un loup perd la Folie ; quand plus aucun ne l'a, elle est finie. */
export function folieQuitte(s, x, seul = false) {
  if (!x.folieOn) return;
  x.folieOn = false;
  if (x.folieMeute) { x.actions = x.loupActions; x.folieMeute = false; }
  if (x.folieV) { changerVit(x, -x.folieV * x.vitBase); x.folieV = 0; x.folieMult = 1; }
  if (x.capableFolie === "cercueil") varsIA(x, { Phase_Flag: 1, AIFlag: 1 });
  if (x.capableFolie === "chef") varsIA(x, { AIFlag: 1 });
  if (!seul && s.enc.folie.jeton && !s.enc.champ.some((y) => y.alive && y.folieOn)) folieFin(s);
}
function folieDebut(s) {
  const enc = s.enc, f = enc.folie, l = enc.champ.filter((x) => x.alive && x.capableFolie);
  const chef = l.find((x) => x.capableFolie === "chef" && libre(x)), cercueil = !chef && l.find((x) => x.capableFolie === "cercueil" && libre(x));
  if (!chef && !cercueil && !l.some((x) => x.capableFolie === "griffe" || x.capableFolie === "devore")) return;
  const spd = cercueil ? 60 : 105;
  f.jeton = { jeton: true, nom: "Compte à rebours de la Folie lunaire", spd, av: 10000 / spd, actif: () => !!f.jeton, agir: () => folieFin(s) };
  (enc.jetons ||= []).push(f.jeton);
  s.say(`Folie lunaire (${(chef || cercueil || l[0]).nom})`);
  for (const x of l) folieEntre(s, x);
  if (f.chef && f.chef.alive && f.chef.jetonMeute) f.chef.jetonMeute.av = f.jeton.av + 1;
}
function folieFin(s) {
  const f = s.enc.folie;
  if (!f.jeton) return;
  s.enc.jetons = (s.enc.jetons || []).filter((j) => j !== f.jeton);
  f.jeton = null;
  for (const x of s.enc.champ) folieQuitte(s, x, true);
  s.say("Fin de la Folie lunaire");
}
/** Une attaque d'un ennemi (OnListenAfterAttack, TeamDark) est comptée quand son action est finie. */
export function folieNote(s, e) {
  const h = s.enc.champ.find((x) => x.alive && x.duelIF);
  if (h) duelSoif(s, h);
  const f = s.enc.folie;
  if (!f) return;
  if (f.reflet) return; // MMonster_W2_LycanKing_00_RageEffectFadeout : le Reflet sanglant ne compte pas
  f.file.push(e);
  if (!e.enAction) differer(s, () => folieVide(s));
}
export function folieVide(s) {
  const f = s.enc.folie;
  while (f.file.length) {
    const e = f.file.shift(), chef = f.chef;
    if (e.folieOn && e.alive && e.loup.soin) e.hp = Math.min(e.max, e.hp + e.max * e.loup.soin);
    if (!f.jeton) {
      if (!f.max) continue;
      f.soif += 1;
      if (f.soif >= f.max) { f.soif = 0; folieDebut(s); }
    } else if (chef && chef.alive && chef.folieOn) {
      f.colere = Math.min(chef.loup.seuil, f.colere + (e === chef ? 2 : 1));
      if (f.colere < chef.loup.seuil || !libre(chef) || !s.allies.some((a) => a.alive)) continue;
      const c = cap(s, chef, "Skill05");
      f.colere = 0;
      f.reflet = true;
      let vise = null;
      attaqueEnnemie(s, chef, { ...c, texte: "", malus: [], multDe: (a) => { vise = a; return c.params[0]; } });
      f.reflet = false;
      if (vise && vise.alive) poserPeur(s, chef, vise, c.params[1]);
    }
  }
}
/** Une attaque de nos personnages retire 1 Colère ; à 0 : action de Hoolay retardée, robustesse réduite d'office, Colère remise. */
export function folieAttaqueAllie(s, a, kind) {
  const f = s.enc.folie, e = f.chef;
  if (!f.jeton || !e || !e.alive || !e.folieOn || f.colere <= 0 || f.colere >= e.loup.seuil) return;
  const cle = `${s.t}|${a.name}|${kind}`;
  if (f.vue === cle) return;
  f.vue = cle;
  if (--f.colere > 0) return;
  f.colere = e.loup.remise;
  e.av += (e.loup.retard * 10000) / e.spd;
  if (e.broken) return;
  e.tough = Math.max(0, e.tough - e.loup.rob);
  if (e.tough <= 0) s.enc.casser(e, a, (a.owner || a).elem); // élément de l'attaquant
}
/** Emprise de la peur (MCommon_FearPre) : pas sur un personnage déjà Terrifié. */
function poserPeur(s, e, a, chance) {
  if (a.mem || !a.alive || (a.malus || []).some((m) => m.type === "peur")) return;
  if (!s.malusAllie(a, { nom: "peurPre", chance, controle: false, dot: false, dissipable: false, src: e })) return;
  const l = a.malus[a.malus.length - 1];
  a.malus = a.malus.filter((m) => m === l || !(m.type === "peurPre" && m.src === e));
  Object.assign(l, { type: "peurPre", src: e, tours: Infinity, n: 2 });
  s.say(`${a.name} : Emprise de la peur (${e.nom})`);
}
/** Emprise de la peur ou Terrifié. */
function aPeur(a) { return (a.malus || []).some((m) => m.type === "peur" || m.type === "peurPre"); }

/* --- Seigneur loup de la tempête (Monster_W2_LycanKing_00_Ability_IF.json, Ombre apocalyptique) -------------------------------------------------------
 * Hors duel : robustesse protégée (ProtectWeakness, MuteBreak) ; +1 Soif de sang par attaque de son camp et par loup abattu ; à SkillP01[2], il sort de
 * Rupture et de contrôle, agit aussitôt et lance le duel (Skill08).
 * Loup abattu par l'équipe : Hoolay perd SkillP03[4] de ses PV max et SkillP03[3] de robustesse (d'office) ; chaque personnage gagne 1 Sang bouillonnant
 * (Skill08[3] au plus, cumuls déjà convertis compris) ; deux loups au plus, remplacés aussitôt.
 * Duel : le personnage choisi (AutoLockType HighWP_DamageCarry) reçoit les PV max et l'ATQ des autres, convertit ses cumuls (DGT et effet de rupture
 * pour tout le combat ; soin et robustesse après chaque attaque pendant le duel) ; tous les autres sont retirés, leur barre d'action figée.
 * Hoolay : DGT +SkillP02[2], DGT subis −SkillP02[5] (et −SkillEX04[0]) ; il frappe le personnage, qui agit juste après ; son délai est fixé à
 * SkillP01[0] au tour du personnage, puis le personnage agit dès que Hoolay a agi. Colère : 4, −1 à la fin de chacun de ses tours ; à 1, Skill05 seule. */
const DUEL_MOD = "MMonster_W2_LycanKing_00_IF_PickUpMarkLycanKing";
const estLoupDe = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e);
function duelLoups(s, e) {
  const p = cap(s, e, "SkillP03").params, n = estLoupDe(s, e).length;
  for (let i = n; i < 2; i++) {
    const x = s.enc.invoquerCle((e.d.invocations || [])[s.rand() < 0.75 ? 0 : 1], e, i ? "Last" : "First");
    if (!x) break;
    x.av = (p[1 + i - n] * 10000) / x.spd;
    if (e.duel) duelFige(x, true);
  }
}
function duelFige(x, oui) {
  if (oui === !!x.duelFige) return;
  x.duelFige = oui; x.intouchable = oui; x.inselectable = oui;
  if (oui) { x.avDuel = x.av; x.av = Infinity; } else x.av = x.avDuel;
}
function duelRetireLoups(s, e) {
  for (const x of estLoupDe(s, e)) { x.alive = false; x.hp = 0; for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) delete s.dots[k]; }
  s.enc.champ = s.enc.champ.filter((x) => x.alive);
  s.enc.cible = null;
}
function duelSoif(s, h) {
  const d = h.duelIF;
  if (h.duel || d.arme) return;
  d.soif += 1;
  if (d.soif < cap(s, h, "SkillP01").params[2]) return;
  d.arme = true;
  if (h.broken) { h.broken = false; h.tough = h.toughMax; h.weakControl = true; }
  h.gel = 0; h.prison = 0;
  if (s.tourDe !== h) h.av = 0; else if (!h.oneMore) h.retardAction = 0;
  varsIA(h, { AIFlag: 0 });
  s.say(`${h.nom} : Soif de sang au maximum`);
}
function loupAbattu(s, h) {
  const d = h.duelIF, enAttente = d.morts > 0;
  if (h.broken) return;
  d.morts += 1;
  if (enAttente) return;
  differer(s, () => {
    const n = d.morts, p = cap(s, h, "SkillP03").params, max = cap(s, h, "Skill08").params[3];
    d.morts = 0;
    if (!h.alive || !n) return;
    s.enc.blesser(h, n * p[4] * h.max, true, true);
    if (!h.alive || h.phase !== d.phase) return;
    for (const a of s.allies) if (a.alive && !a.mem && !a.parti) a.duelSang = Math.min(max - (a.duelCran || 0), (a.duelSang || 0) + n);
    for (let i = 0; i < n; i++) duelSoif(s, h);
    if (!h.broken) { h.tough = Math.max(0, h.tough - (n * p[3]) / 3); if (h.tough <= 0) s.enc.casser(h, null, null); }
    if (!h.broken) duelLoups(s, h);
  });
}
function duelFrappe(s, a, touches) {
  const o = a.mem ? a.owner : a, h = s.enc.champ.find((x) => x.alive && x.duel && x.duel.champion === o);
  if (!h) return;
  const p = cap(s, h, "Skill08").params, n = o.duelCran;
  if ((!touches || touches.has(h)) && a.elem && h.faibles.has(a.elem) && !h.broken) {
    h.tough = Math.max(0, h.tough - (p[2] * n) / 3);
    if (h.tough <= 0) s.enc.casser(h, a, a.elem);
  }
  s.heal(a, p[1] * n * a.max);
}
function duelDebut(s, e, c) {
  const l = s.allies.filter((a) => a.alive && !a.parti && !a.mem), p2 = cap(s, e, "SkillP02").params, ex4 = cap(s, e, "SkillEX04"), hard = difficulteOmbre(e);
  if (!l.length) return;
  const a = tirePorteur(s, l), d = (e.duel = { champion: a, n: p2[e.phase >= 2 ? 1 : 0], compte: false, partis: [], agi: false });
  e.duelIF.soif = 0; e.duelIF.arme = false;
  e.weakControl = false;
  if (!(e.phase >= 2 && hard >= 3)) e.omRetire = true;
  e.oneMore = false;
  varsIA(e, { AIFlag: 2 });
  (e.iaMods ||= new Set()).add("MMonster_W2_Lycan_RageMarkV2");
  s.sp = Math.min(s.spMax || 5, s.sp + p2[4]);
  (e.fx ||= []).push({ mod: DUEL_MOD, prop: "AllDamageTypeAddedRatio", v: p2[2], n: 1, src: e }, { mod: DUEL_MOD, prop: "AllDamageReduce", v: p2[5] + (hard >= 4 && ex4 ? ex4.params[0] : 0), n: 1, src: e });
  const autres = l.filter((x) => x !== a), r0 = a.hp / a.max;
  d.pv = autres.reduce((v, x) => v + x.max, 0); d.atk = autres.reduce((v, x) => v + x.atk, 0);
  a.max += d.pv; a.hp = a.max * r0; a.atk += d.atk;
  for (const x of [...s.allies, ...(s.extra || [])]) if (x !== a && x.owner !== a && !x.parti) { x.parti = true; x.duelSang = 0; d.partis.push(x); }
  for (const x of estLoupDe(s, e)) duelFige(x, true);
  s.enc.cible = null;
  const n = a.duelSang || 0, p = c.params;
  a.duelSang = 0; a.duelCran = (a.duelCran || 0) + n;
  a.dmg += p[4] * n; a.be = (a.be || 0) + p[5] * n;
  s.say(`${e.nom} : Mode un contre un, ${a.name} choisi (${a.duelCran} Sang bouillonnant)`);
  attaqueEnnemie(s, e, { ...cap(s, e, "Skill01"), params: [p[0]], mult: p[0] });
  if (e.duel && a.alive) a.av = 0;
}
/** Fin du duel ; `fin` : par Colère épuisée ou mort du personnage (action suivante au délai Skill05[1], robustesse de nouveau protégée). */
function duelFin(s, e, fin) {
  const d = e.duel;
  if (!d) return;
  e.duel = null;
  const a = d.champion, r0 = a.max ? a.hp / a.max : 0;
  a.max -= d.pv; a.atk -= d.atk;
  if (a.alive) a.hp = Math.max(1, a.max * r0);
  for (const x of d.partis) x.parti = false;
  for (const x of estLoupDe(s, e)) duelFige(x, false);
  e.fx = (e.fx || []).filter((x) => x.mod !== DUEL_MOD);
  e.iaMods.delete("MMonster_W2_Lycan_RageMarkV2");
  e.omRetire = false;
  e.duelIF.soif = 0;
  varsIA(e, { AIFlag: 1 });
  s.enc.cible = null;
  s.say(`${e.nom} : fin du Mode un contre un`);
  if (!fin) return;
  e.weakControl = true;
  const v = cap(s, e, "Skill05").params[1];
  if (s.tourDe === e) e.retardAction = v; else e.av = v * 10;
}
function duelColere(s, e) {
  const d = e.duel;
  if (!d) return; // le coup a mis fin au duel (allié à terre)
  d.n -= 1;
  if (d.n <= 0) return duelFin(s, e, true);
  if (d.n === 1) { e.omRetire = true; varsIA(e, { AIFlag: 5 }); }
}
const DUEL = {
  debut(s, e) {
    e.duelIF = { soif: 0, arme: false, morts: 0, phase: e.phase || 1 };
    e.weakControl = true;
    differer(s, () => { if (e.alive) duelLoups(s, e); });
  },
  debutTour(s, e) {
    if (!e.broken && !e.duel) e.weakControl = true;
    if (!e.broken) duelLoups(s, e); // OnEndBreak
    if (e.duel) e.duel.compte = false;
  },
  finTour(s, e) { if (e.duel && !e.duel.compte) duelColere(s, e); if (e.duel) { e.duel.compte = false; const a = e.duel.champion; if (a.alive) a.av = 0; } },
  tourAllie(s, e) { if (e.duel && !e.broken) e.av = cap(s, e, "SkillP01").params[e.phase >= 2 ? 3 : 0] * 10; },
  apres(s, e, c, cibles) {
    const d = e.duel;
    if (!d) return;
    const p = cap(s, e, "SkillP02").params;
    for (const a of new Set(cibles)) if (a && a.alive) s.lose(a, p[3] * a.max);
    if (!d.champion.alive) return duelFin(s, e, true);
    if (!e.oneMore) { d.compte = true; duelColere(s, e); }
  },
  rupture(s, e) { duelFin(s, e, false); duelRetireLoups(s, e); e.weakControl = false; e.duelIF.morts = 0; varsIA(e, { AIFlag: 1 }); },
  phase(s, e) {
    duelFin(s, e, false); duelRetireLoups(s, e);
    Object.assign(e.duelIF, { soif: 0, arme: false, morts: 0, phase: e.phase });
    e.weakControl = true; e.av = 0;
    varsIA(e, { AIFlag: 1 });
    differer(s, () => { if (e.alive) duelLoups(s, e); });
  },
  mort(s, e) { duelFin(s, e, false); },
  caps: {
    Skill04(s, e, c) {
      attaqueEnnemie(s, e, { ...c, texte: "", cible: "tous", mult: c.params[2] });
      noterRetard(e, c);
      if (difficulteOmbre(e) >= 1) duelRetireLoups(s, e); // ForceKill
      else for (const x of estLoupDe(s, e)) x.hp = Math.max(1, x.hp - dgtCamp(s.enc, { d: e.d, max: e.atq }, x, c.params[3], c.elem || "light"));
      duelLoups(s, e);
      return true;
    },
    Skill08(s, e, c) { noterRetard(e, c); e.oneMore = false; differer(s, () => { if (e.alive && !e.broken) duelDebut(s, e, c); }); return true; },
  },
};

/* --- Marionnettes de l'Ordre (Monster_W3_Figure_00 / 01 / 02) et leur boss, la Représentation (Monster_W3_FigureBoss_00, 300401x) ------------------------
 * Le boss n'est pas ciblable (AttachEntityUnselectable) ; ses PV sont communs aux trois Marionnettes (DefineHPSharedGroup). Skill01 = [retard du Juge à la
 * Rupture, VIT du Juge, PV perdus, retard commun, DGT subis en plus] ; Skill02 = [VIT de Commandement, retard par Rupture].
 *   Juge (TheChosenOne) : une action de plus par tour, VIT + ; au début, la Marionnette du milieu (Pos2 : la Figure_00, SummonIDList posée 3e, 2e, 1re, comme
 *   l'ordre des vagues). Sa Rupture : retard en plus, puis une autre Marionnette pas en Rupture devient Juge ; s'il n'y en a pas, explosion : chacune perd
 *   Skill01[2] de ses PV max, action retardée, DGT subis en plus 1 tour. Sortie de Rupture : Juge si aucune ne l'est (toujours en phase 2).
 *   Phase 2 : toutes Juges, robustesse rétablie, et Commandement agit tout de suite puis à chaque tour : Ruptures et contrôles dissipés, ordre d'action
 *   remis (00 : 0, 01 : 0,667, 02 : 1,333 jauge), Danse de la loi unique (Skill07 des trois). */
const ELU = "MMonster_W3_DollElite_Commnon_TheChosenOne";
const rangFigure = (x) => (/W3_Figure_0([012])_AI/.exec(ia(x) || "") || [])[1];
const figures = (e) => e.ordre.l.filter((x) => x.alive);
const figure = (e, r) => figures(e).find((x) => rangFigure(x) === r);
export const jugeOrdre = (x) => !!(x.iaMods && x.iaMods.has(ELU));
function jugeRetire(s, x) { if (jugeOrdre(x)) { x.iaMods.delete(ELU); changerVit(x, -x.ordreDe.ordre.p[1] * x.vitBase); } }
function jugePose(s, x) {
  jugeRetire(s, x);
  (x.iaMods ||= new Set()).add(ELU);
  changerVit(x, x.ordreDe.ordre.p[1] * x.vitBase);
  varsIA(x, { AIFlag: x.iaEtat && x.iaEtat.vars.AIFlag === 4 ? 5 : 1 });
  s.say(`${x.nom} devient Juge`);
}
function ordreExplosion(s, e) {
  const [, , pv, retard, subis] = e.ordre.p, l = figures(e);
  s.say(`${e.nom} : toutes les Marionnettes sont en Rupture`);
  for (const x of l) jugeRetire(s, x);
  for (const x of l) s.enc.blesser(e, pv * x.max, true, true);
  if (!e.alive) return;
  for (const x of l) { x.av += (retard * 10000) / x.spd; otePar(x, "MMonster_W3_DollElite_Common_DamageTakenUp"); (x.fx ||= []).push({ mod: "MMonster_W3_DollElite_Common_DamageTakenUp", prop: "AllDamageTypeTakenRatio", v: subis, n: 1, fin: 1, src: e }); }
}
/** Rupture du Juge : le relais se joue après l'action en cours (TurnInsertAbility, une seule à la fois). */
function ordreRelais(s, e) {
  if (e.ordre.attente) return;
  e.ordre.attente = true;
  differer(s, () => {
    e.ordre.attente = false;
    if (!e.alive) return;
    const l = figures(e).filter((x) => !x.broken);
    if ((e.phase || 1) >= 2) { if (!l.length) ordreExplosion(s, e); return; }
    if (!l.length) { ordreExplosion(s, e); return; }
    for (const x of figures(e)) if (x.broken) jugeRetire(s, x);
    if (!l.some(jugeOrdre)) jugePose(s, s.choice(l));
  });
}
function ordreReleve(s, x) { x.broken = false; x.tough = x.toughMax; x.rompueFig = false; }
function ordreRangs(e) { for (const [r, part] of [["0", 0.001], ["1", 0.667], ["2", 1.333]]) { const x = figure(e, r); if (x) x.av = (part * 10000) / x.spd; } }
/** Danse de la loi unique : DGT physiques à tous (Figure_02), Rêve étrange (Figure_00), et un seul des deux DoT, le même pour tous (Figure_01). */
function ordreDanse(s, e) {
  const [a, b, c] = ["2", "0", "1"].map((r) => figure(e, r));
  if (a && s.cibles().length) attaqueEnnemie(s, a, { ...cap(s, a, "Skill07"), nom: "Danse de la loi unique", cible: "tous", texte: "", malus: [], effets: [] });
  for (const x of [b, c]) {
    const k = x && cap(s, x, "Skill07");
    if (!k) continue;
    let l = k.malus || [];
    if (l.some((m) => m.choix)) l = [s.choice(l)];
    for (const u of s.cibles()) for (const m of l) if (!u.mem) poserMalusEnnemi(s, x, u, m);
  }
}
function ordreTour(s, e) {
  const l = figures(e).filter((x) => x.broken || x.gel > 0 || x.prison > 0);
  s.say(`Commandement : ${l.length ? "Ruptures et contrôles dissipés, " : ""}Danse de la loi unique`);
  for (const x of l) { if (x.broken) ordreReleve(s, x); etatDissipe(x); jugePose(s, x); }
  ordreRangs(e);
  ordreDanse(s, e);
}
const ORDRE = {
  rupture(s, e) { if (e.scene && e.scene.IF) theatreRupture(s, e); },
  debut(s, e) {
    if (e.d.id === 3004020 || Math.floor(e.d.id / 1000) === 300402) { theatreEntree(s, e); return; }
    if (Math.floor(e.d.id / 10) !== 300401) return;
    e.ordre = { p: cap(s, e, "Skill01").params, q: cap(s, e, "Skill02").params, l: [] };
    let l = s.enc.champ.filter((x) => x.alive && rangFigure(x));
    if (!l.length) {
      l = (e.d.invocations || []).slice().reverse().map((k) => s.enc.creer({ d: s.enc.cfg.ennemis[k], cle: k }, true));
      for (const x of l) { x.invocateur = e; x.av = (10000 / x.spd) * (x.d.delaiInitial ?? 1); }
      s.enc.champ.push(...l);
    }
    for (const x of l) { x.partageAvec = e; x.ordreDe = e; }
    e.ordre.l = l;
    e.intouchable = true; e.horsPlace = true; e.av = Infinity;
    s.enc.cible = null;
    const m = figure(e, "0");
    if (m) jugePose(s, m);
  },
  phase(s, e) {
    if (e.scene) theatrePhase(s, e);
    const o = e.ordre;
    if (!o) return;
    for (const x of figures(e)) {
      ordreReleve(s, x); etatDissipe(x);
      for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) { if (d.arc) d.n = Math.max(1, Math.floor(Math.min(50, d.n || 0) / 2)); else delete s.dots[k]; }
      jugePose(s, x);
      varsIA(x, { AIFlag: { 0: 1, 1: 3, 2: 7 }[rangFigure(x)] });
      if (x.chaines) x.chaines = null;
    }
    ordreRangs(e);
    const j = { jeton: true, nom: "Commandement", spd: o.q[0], av: 0, actif: () => e.alive, agir: () => ordreTour(s, e) };
    o.jeton = j;
    (s.enc.jetons ||= []).push(j);
  },
};
/** Rupture d'une Marionnette du boss, et sortie de Rupture pendant son propre tour (OnEndBreak). */
function figureRupture(s, x) {
  const e = x.ordreDe;
  if (!e || !e.alive) return;
  x.rompueFig = true;
  if (e.ordre.jeton) e.ordre.jeton.av += (e.ordre.q[1] * 10000) / e.ordre.jeton.spd;
  if (!jugeOrdre(x)) return;
  x.av += (e.ordre.p[0] * 10000) / x.spd;
  if ((e.phase || 1) >= 2 && figures(e).some((y) => y !== x && !y.broken)) jugeRetire(s, x);
  else ordreRelais(s, e);
}
function figureTour(s, x) {
  const e = x.ordreDe;
  if (!e || !x.rompueFig || x.flo) return; // Floraison incomplète : la Rupture continue
  x.rompueFig = false;
  if ((e.phase || 1) >= 2 || !figures(e).some(jugeOrdre)) jugePose(s, x);
}
const FIGURE_0 = {
  rupture(s, e) { varsIA(e, { AIFlag: 1 }); figureRupture(s, e); },
  debutTour: figureTour,
};
/* Figure_01 : tirage du DoT personnage par personnage (Skill02) ; Skill05 déclenche tous les DoT de l'équipe puis les retire. Skill04 surveille les DoT :
 * hors de son tour, dès qu'aucun allié n'en a plus, AIFlag = 7 (le grand coup est abandonné). */
const dotsDe = (a) => (a.malus || []).filter((m) => m.dot);
const banquetVide = (s, e) => { if (e.banquet && !s.equipe().some((a) => a.alive && dotsDe(a).length)) { e.banquet = false; varsIA(e, { AIFlag: 7 }); s.say(`${e.nom} : plus aucun dégât sur la durée, Purification des péchés abandonnée`); } };
const FIGURE_1 = {
  caps: {
    Skill02(s, e, c) { noterRetard(e, c); s.say(`${e.nom} : ${c.nom}`); for (const a of s.cibles()) if (!a.mem) poserMalusEnnemi(s, e, a, s.choice(c.malus)); return true; },
    Skill05(s, e, c) {
      noterRetard(e, c); s.say(`${e.nom} : ${c.nom}`);
      e.banquet = false;
      for (const a of s.equipe()) if (a.alive) {
        for (const m of dotsDe(a)) if (a.alive) dgtMalus(s, a, { ...m, v: (m.v || 0) * c.params[0] });
        retirerMalus(a, (m) => !m.dot);
      }
      return true;
    },
  },
  apres(s, e, c) { if (c.cle === "Skill04") e.banquet = true; },
  tourAllie: banquetVide,
  debutTour(s, e) { figureTour(s, e); },
  rupture(s, e) { e.banquet = false; varsIA(e, { AIFlag: 7 }); figureRupture(s, e); },
};
/* Figure_02 : Skill04 enchaîne une cible au hasard ; chaque assaillant pas encore enchaîné le devient (4 au plus) ; Skill05 partage ses DGT entre elles.
 * Rupture pendant la charge : action retardée de 0,5 jauge de plus, AIFlag = 7. */
const chainesVives = (s, e) => {
  e.chaines = e.chaines.filter((a) => a.alive && !a.parti && s.cibles().includes(a));
  if (!e.chaines.length && s.cibles().length) e.chaines = [s.choice(s.cibles())];
  return e.chaines;
};
const FIGURE_2 = {
  caps: {
    Skill04(s, e, c) { noterRetard(e, c); e.chaines = [s.choice(s.cibles())]; s.say(`${e.nom} : ${c.nom} (${e.chaines[0].name})`); return true; },
    Skill05(s, e, c) {
      noterRetard(e, c);
      const l = e.chaines ? chainesVives(s, e) : [];
      e.chaines = null;
      if (l.length) attaqueEnnemie(s, e, { ...c, cible: "tous", surCibles: l, texte: "", params: [c.params[0] / l.length] });
      return true;
    },
  },
  subi(s, e, coups) {
    if (!e.chaines || e.broken || !Array.isArray(coups)) return;
    chainesVives(s, e);
    for (const x of coups) if (x.attack && x.owner && x.owner.alive && !e.chaines.includes(x.owner) && s.cibles().includes(x.owner) && e.chaines.length < 4) { e.chaines.push(x.owner); s.say(`${x.owner.name} : enchaîné (${e.nom})`); }
  },
  debutTour: figureTour,
  rupture(s, e) {
    if (e.chaines) { e.chaines = null; e.av += 5000 / e.spd; varsIA(e, { AIFlag: 7 }); }
    figureRupture(s, e);
  },
};

/* --- Personnel bananacadémique (Monster_W3_Theater_00) et ses cinq représentants -----------------------------------------------------------------------
 * Le Personnel n'est pas ciblable ; PV communs. Entrée de gauche à droite : Tisserêve, Bananassistant, Ôdiapason, Bananassistant, Fortune ; délais en
 * parts de jauge : Skill08[3], [2], [0], [1], [4]. Canal de cours (Side2) → Canal de récréation (Side1) à chaque attaque subie, contrôle ou Rupture
 * (Flop : AIFlag = 0), sauf sous Soutien scolaire (FaceLock : 1 tour, retiré par la Rupture et les contrôles). En récréation, une action de plus par tour.
 * Phase 2 : Gala de fin d'année (BattleEvent 20010 : VIT Skill02[0], premier délai Skill02[2], retardé de Skill02[1] par Rupture d'un représentant).
 * PuzzleAbility (trois voisins en récréation) et AllBreakInsert sont définies mais jamais appelées. */
export const rangSinge = (x) => (/W\d_(Dinosaur|Mecha01|Clock|TV)_0/.exec(ia(x) || "") || [])[1];
const singes = (e) => e.scene.l.filter((x) => x.alive);
function singeCours(x) { x.recre = false; varsIA(x, { FlopSide: -1, AIFlag: 0 }); }
/** Flop : passage en récréation. */
function singeBascule(s, x) {
  const pris = x.broken || x.gel > 0 || x.prison > 0;
  if (pris) x.soutien = 0;
  if (x.soutien > 0) return;
  varsIA(x, { FlopSide: 1, AIFlag: 0 });
  if (!x.recre) { x.recre = true; s.say(`${x.nom} : Canal de récréation`); }
}
function theatreEntree(s, e) {
  const d = cap(s, e, "Skill08").params, q = cap(s, e, "Skill02").params, E = s.enc.cfg.ennemis;
  const cle = (r) => (e.d.invocations || []).find((k) => E[k] && rangSinge({ d: E[k] }) === r);
  const IF = e.d.id >= 300402100;
  const ordre = IF ? [["Clock", d[3]], ["TV", d[2]], ["Dinosaur", d[0]], ["Mecha01", d[4]], ["TV", d[1]]] : [["Clock", d[3]], ["TV", d[2]], ["Dinosaur", d[0]], ["TV", d[1]], ["Mecha01", d[4]]];
  const l = ordre.filter(([r]) => cle(r)).map(([r, delai]) => {
    const x = s.enc.creer({ d: E[cle(r)], cle: cle(r) }, true);
    x.invocateur = e; x.partageAvec = e; x.theatre = e; x.av = (delai * 10000) / x.spd;
    return x;
  });
  e.scene = { q, l, soutiens: 2, IF };
  if (IF) for (const x of l) { x.exA = cap(s, x, "SkillEX01").params; x.coups = 0; varsIA(x, { FlopSide: -1, AIFlag: 0 }); }
  s.enc.champ.push(...l);
  e.intouchable = true; e.horsPlace = true; e.av = Infinity;
  s.enc.cible = null;
  s.say(`${e.nom} : ${l.length} représentants entrent`);
}
/* Singe bananenflammé (Monster_W3_Theater_00_Ability_IF, difficultés 1 à 4) : un représentant ne passe en récréation que par la Rupture, donnée aussi par
 * SkillP01[0] attaques reçues en cours (difficulté 3 et plus : −SkillP01[1] au début de son tour). Le basculement avantage notre équipe et retire
 * SkillP01 (Ôdiapason [0], Bananassistant [1], Fortune [2], Tisserêve [3]) à la robustesse du Singe. Rupture du Singe : tous les représentants en Rupture,
 * prochaine action à 150 AV + part de jauge, DGT subis +SkillEX01[1] ; la sortie de Rupture d'un seul y met fin pour tous. */
const RETARDS_SINGE = { Dinosaur: 0, Mecha01: 0.8, Clock: 1.2 };
const tvGauche = (e, x) => e.scene.l.find((y) => rangSinge(y) === "TV") === x;
/** ATQ de notre équipe : +v, max cumuls, durée remise à n tours à chaque pose. */
function ouistipause(s, p, fois) {
  for (const a of s.allies) if (a.alive && !a.parti && a.batk) for (let i = 0; i < fois; i++) {
    const fin = (a.toursJoues || 0) + p[2], o = (a.lcTemp || []).find((x) => x.ouisti);
    if (!o) { techTempo(s, a, "atkPct", p[1], p[2]); Object.assign(a.lcTemp[a.lcTemp.length - 1], { ouisti: 1 }); continue; }
    o.fin = fin;
    if (o.ouisti < p[0]) { o.ouisti += 1; o.v += p[1]; s.effetGenerique(a, "atkPct", p[1]); }
  }
}
/** Rupture d'un représentant en cours : récréation, puis son avantage (capacité insérée) et la robustesse du Singe. */
function singeFlop(s, x) {
  const e = x.theatre, r = rangSinge(x);
  x.coups = 0;
  if (e.scene.jeton) x.theatre.scene.couches = (e.scene.couches || 0) + 1; // UltraDamageReduce : Rapport affaibli de Skill08[5] par Rupture
  if (x.recre) return;
  x.recre = true; varsIA(x, { FlopSide: 1, AIFlag: 1 });
  s.say(`${x.nom} : Canal de récréation`);
  differer(s, () => {
    if (!e.alive || !x.recre) return;
    if (r === "Dinosaur") ouistipause(s, cap(s, x, "Skill09").params, 1);
    if (r === "Mecha01") s.sp = Math.min(s.spMax || 5, s.sp + cap(s, x, "Skill01").params[0]);
    if (r === "Clock") for (const a of s.allies) if (a.alive && !a.parti && a.spd) a.av = Math.max(0, a.av - (cap(s, x, "Skill03").params[0] * 10000) / a.spd);
    if (r === "TV") { const l = s.allies.filter((a) => a.alive && !a.parti && !a.mem), a = l.length && s.choice(l); if (a && a.energy != null) a.energy = Math.min(a.ecost, a.energy + cap(s, x, "Skill01").params[0] * a.ecost); }
    robMoins(s, e, cap(s, e, "SkillP01").params[["Dinosaur", "TV", "Mecha01", "Clock"].indexOf(r)]);
  });
}
/** Rupture du Singe (StrongChallengeEX_Test_StageAbility_001_EX_BeingBreak_Multi). */
function theatreRupture(s, e) {
  for (const x of singes(e)) {
    if (!x.broken) s.enc.casser(x, null, null);
    const r = rangSinge(x);
    x.av = 150 + ((r === "TV" ? (tvGauche(e, x) ? 0.4 : 1.6) : RETARDS_SINGE[r]) * 10000) / x.spd;
  }
  const j = e.scene.jeton;
  if (j) j.av = (e.scene.q[2] * 10000) / j.spd + 150;
}
/** Fin de la Rupture du Singe : représentants relevés, contrôles retirés, retour en cours. */
function theatreReprise(s, e) {
  e.broken = false; e.tough = e.toughMax;
  for (const x of singes(e)) { ordreReleve(s, x); etatDissipe(x); x.recre = false; x.coups = 0; varsIA(x, { FlopSide: -1, AIFlag: 1 }); }
  s.say(`${e.nom} : fin de la Rupture`);
}
function theatrePhase(s, e) {
  const o = e.scene;
  if (o.IF) {
    const d = cap(s, e, "Skill08").params;
    for (const x of singes(e)) { const r = rangSinge(x); x.coups = 0; x.av = (({ Dinosaur: d[0], Mecha01: d[4], Clock: d[3] })[r] ?? (tvGauche(e, x) ? d[1] : d[2])) * 10000 / x.spd; }
  }
  for (const x of singes(e)) {
    ordreReleve(s, x); etatDissipe(x);
    for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) { if (d.arc) d.n = Math.max(1, Math.floor(Math.min(50, d.n || 0) / 2)); else delete s.dots[k]; }
    x.recre = false; x.soutien = 0;
    varsIA(x, { FlopSide: -1 });
  }
  o.soutiens = 3; // LockCount
  const j = { jeton: true, nom: "Gala de fin d'année", spd: o.q[0], av: (o.q[2] * 10000) / o.q[0], actif: () => e.alive, agir: () => theatreGala(s, e) };
  o.jeton = j;
  (s.enc.jetons ||= []).push(j);
}
function theatreGala(s, e) {
  const IF = e.scene.IF;
  if (IF && e.broken) theatreReprise(s, e);
  const reste = IF ? Math.max(0, 1 - cap(s, e, "Skill08").params[5] * (e.scene.couches || 0)) : 1;
  e.scene.couches = 0;
  const l = singes(e), par = (r) => l.filter((x) => rangSinge(x) === r);
  s.say(`${e.nom} : Rapport bananacadémique à l'attention du Docteur`);
  for (const x of l) {
    if (x.broken) ordreReleve(s, x);
    etatDissipe(x);
    if (x.recre) { singeCours(x); if (IF) { x.coups = 0; varsIA(x, { AIFlag: 1 }); } }
  }
  const [h] = par("Clock"), [o] = par("Dinosaur"), [m] = par("Mecha01");
  if (h) { const p = cap(s, h, "Skill08").params; for (const x of l) { otePar(x, "MCommon_AttackRatioUp"); (x.fx ||= []).push({ mod: "MCommon_AttackRatioUp", prop: "AttackAddedRatio", v: p[0], n: 1, fin: p[1], src: h }); } }
  if (m) s.sp = Math.max(0, s.sp - cap(s, m, "Skill08").params[0]);
  if (o && s.cibles().length) {
    const c = cap(s, o, "Skill08"), nom = "Rapport bananacadémique", p = c.params, b = cap(s, o, "Skill04").malus || [];
    attaqueEnnemie(s, o, { ...c, nom, cible: "tous", elem: "fire", mult: p[0] * reste, texte: "", malus: [], effets: [] });
    for (const eff of [[], c.effets]) if (s.cibles().length) attaqueEnnemie(s, o, { ...c, nom, cible: "tous", elem: "quantum", mult: p[2] * reste, energie: 0, texte: "", effets: eff, malus: eff.length ? b.map((x) => ({ ...x, chance: p[1] })) : [] });
  }
  for (const x of par("TV")) for (const a of s.allies) if (a.alive && !a.mem && a.energy != null) a.energy = Math.max(0, a.energy - cap(s, x, "Skill08").params[0]);
}
const SINGE = {
  caps: {
    Skill01(s, e, c) {
      const r = rangSinge(e);
      if (!e.theatre) return false;
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      if (r === "Clock") singeCours(e);
      if (e.exA) { varsIA(e, { AIFlag: 1 }); return true; }
      if (r === "Mecha01") s.sp = Math.min(s.spMax || 5, s.sp + c.params[0]);
      if (r === "TV") { const a = s.cibleBoss(s.cibles()); if (a && a.energy != null) a.energy = Math.min(a.ecost, a.energy + c.params[0] * a.ecost); }
      return true;
    },
    Skill02(s, e, c) {
      if (!e.theatre || rangSinge(e) !== "Mecha01") return false;
      noterRetard(e, c);
      s.sp = Math.max(0, s.sp - c.params[0]);
      s.say(`${e.nom} : ${c.nom} (−${c.params[0]} PC)`);
      return true;
    },
    Skill03(s, e, c) {
      if (!e.theatre) return false;
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      if (rangSinge(e) === "Clock") { for (const a of s.allies) if (a.alive && !a.parti && a.spd) a.av = Math.max(0, a.av - (c.params[0] * 10000) / a.spd); }
      else singeCours(e);
      if (e.exA) varsIA(e, { AIFlag: 1 });
      return true;
    },
    Skill07(s, e, c) { // Soutien scolaire : lui, puis d'autres représentants (2, 3 en phase 2), ceux en récréation d'abord ; un seul des deux Bananassistants
      if (!e.theatre) return false;
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      e.recre = false; varsIA(e, { FlopSide: -1 });
      if (e.exA) return true;
      let tv = false, n = e.theatre.scene.soutiens;
      for (const rec of [true, false]) while (n > 0) {
        const l = singes(e.theatre).filter((x) => x !== e && !!x.recre === rec && !(x.soutien > 0) && !x.broken && !(x.gel > 0) && !(x.prison > 0) && !(tv && rangSinge(x) === "TV"));
        if (!l.length) break;
        const x = s.choice(l);
        if (rangSinge(x) === "TV") tv = true;
        if (rec) singeCours(x);
        x.soutien = 1; n -= 1;
        s.say(`${x.nom} : Soutien scolaire`);
      }
      e.soutien = 2; // posé pendant son propre tour : ce tour ne compte pas
      return true;
    },
    Skill09(s, e, c) {
      if (!e.theatre) return false;
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      for (const a of s.allies) if (a.alive && !a.parti && a.batk) techTempo(s, a, "atkPct", c.params[1] * c.params[0], c.params[2]);
      return true;
    },
  },
  subi(s, e, coups) { if (e.theatre && Array.isArray(coups) && coups.some((x) => x.attack)) {
    if (!e.exA) { singeBascule(s, e); return; }
    if (e.recre || e.broken || !e.alive) return;
    e.coups += 1;
    if (e.coups >= cap(s, e, "SkillP01").params[0]) { s.say(`${e.nom} : ${e.coups} attaques reçues`); s.enc.casser(e, null, null); }
  } },
  debutTour(s, e) {
    if (!e.exA) return;
    if (e.broken) { e.coups = 0; if (e.theatre.broken) theatreReprise(s, e.theatre); }
    else if (!e.recre && e.theatre.d.id % 10 >= 3) e.coups = Math.max(0, e.coups - cap(s, e, "SkillP01").params[1]);
  },
  rupture(s, e) {
    if (!e.theatre) return;
    if (e.exA) { singeFlop(s, e); return; }
    const j = e.theatre.scene.jeton;
    if (j) j.av += (e.theatre.scene.q[1] * 10000) / j.spd;
    singeBascule(s, e);
  },
  finTour(s, e) { if (e.soutien > 0) e.soutien -= 1; },
};

/* --- Escadron Aurora (Monster_W5_Ranger_00) : Champ de force Aurora -------------------------------------------------------------------------------------
 * MMonster_W5_Ranger_00_Shield : robustesse protégée, contrôles sans effet, une seule action par tour. Chaque attaque reçue : Skill03[1] charge ; une
 * attaque de son type (hors DoT) le fait agir aussitôt (Skill04) ; à Skill03[0] charges, il agit aussitôt et joue Skill05 (AIFlag = 6), qui dissipe tout. */
const AURORE = {
  caps: {
    Skill03(s, e, c) {
      noterRetard(e, c);
      e.aurore = { n: 0, max: c.params[0], par: c.params[1] };
      e.weakControl = true;
      s.say(`${e.nom} : ${c.nom} (Champ de force Aurora)`);
      return true;
    },
    Skill05(s, e) { e.aurore = null; e.weakControl = false; return false; },
  },
  subi(s, e, coups) {
    const o = e.aurore;
    if (!o || !e.alive || !Array.isArray(coups) || !coups.some((x) => x.attack)) return;
    const el = cap(s, e, "Skill01").elem;
    o.n = Math.min(o.max, o.n + o.par);
    if (o.n >= o.max) varsIA(e, { AIFlag: 6 });
    if (o.n >= o.max || coups.some((x) => x.elem === el && !x.dot)) e.av = 0;
  },
};

/* --- Singe maléfique de l'Abondance (Monster_W2_Beast02_00) : Surveillance ------------------------------------------------------------------------------
 * Skill04 : 3 Vitalités et une cible surveillée. Tant qu'il en reste, un allié qui lance sa compétence devient la cible (OnListenBeforeSkillUse) ;
 * Skill01 et Skill02 visent la cible surveillée et dépensent une Vitalité. Cible à terre : la marque passe à un autre allié au hasard. */
const SINGE_MALEFIQUE = {
  caps: {
    Skill04(s, e, c) {
      noterRetard(e, c);
      e.vitalite = 3; e.surveille = s.cibleBoss(s.cibles());
      s.say(`${e.nom} : ${c.nom} (${e.surveille ? e.surveille.name : "aucune cible"})`);
      return true;
    },
  },
  action(s, e, a, genre) { if (genre === "skill" && e.vitalite > 0 && e.surveille !== a) { e.surveille = a; s.say(`${a.name} : sous Surveillance`); } },
  avantCap(s, e, c) {
    if (!(e.vitalite > 0) || !(c.cle === "Skill01" || c.cle === "Skill02")) return c;
    const l = s.cibles().filter((a) => !a.mem);
    if (l.length && !l.includes(e.surveille)) e.surveille = s.choice(l);
    return l.length ? { ...c, surCibles: [e.surveille] } : c;
  },
  apres(s, e, c) { if ((c.cle === "Skill01" || c.cle === "Skill02") && e.vitalite > 0 && --e.vitalite <= 0) e.surveille = null; },
};
/* --- Lieutenant de la crinière d'argent (Monster_W1_Soldier03_00) : contre ------------------------------------------------------------------------------
 * Skill07 pose ListenBeingAttacked. Première attaque reçue, hors contrôle et Rupture : Transperçage inséré sur l'assaillant, contre retiré, jauge
 * pleine à attendre (SetActionDelay 1) et AICounter = 1. */
const LIEUTENANT = {
  caps: {
    Skill07(s, e, c) { noterRetard(e, c); e.contreLt = true; s.say(`${e.nom} : ${c.nom} (contre)`); return true; },
    Skill06(s, e) { e.contreLt = false; return false; },
  },
  subi(s, e, coups) {
    const x = e.contreLt && e.alive && !e.broken && !(e.gel > 0) && !(e.prison > 0) && Array.isArray(coups) && coups.find((y) => y.attack);
    if (!x) return;
    e.contreLt = false;
    differer(s, () => {
      if (!e.alive || e.broken || e.gel > 0 || e.prison > 0) { if (e.alive && !e.broken) e.contreLt = true; return; }
      const l = s.cibles(), a = l.includes(x.owner) ? x.owner : null;
      if (a) attaqueEnnemie(s, e, { ...cap(s, e, "Skill06"), surCibles: [a] });
      varsIA(e, { W1_Soldier03_00_AICounter: 1 });
      e.av = 10000 / e.spd;
    });
  },
  rupture(s, e) { e.contreLt = false; },
};
/* --- Rôdeur glacial (Monster_W1_Mecha03_01) : Skill07 dévore un de ses Marcheurs, ATQ +Skill07[0] jusqu'à la fin de son attaque suivante (Rage),
 * et verrouille une cible, que vise Skill09. */
const RODEUR_GLACIAL = {
  caps: {
    Skill07(s, e, c) {
      noterRetard(e, c);
      const l = s.enc.champ.filter((x) => x.alive && x.invocateur === e);
      if (l.length) { const x = s.choice(l); s.say(`${e.nom} dévore ${x.nom}`); e.aMourir = [x]; }
      e.fx = (e.fx || []).filter((x) => x.mod !== "Monster_W1_Mecha03_01_Rage").concat({ mod: "Monster_W1_Mecha03_01_Rage", prop: "AttackAddedRatio", v: c.params[0], n: 1 });
      e.verrou = s.cibleBoss(s.cibles());
      s.say(`${e.nom} : ${c.nom} (cible : ${e.verrou ? e.verrou.name : "aucune"})`);
      return true;
    },
  },
  apres(s, e, c) { if (c.cle !== "Skill07" && e.fx) otePar(e, "Monster_W1_Mecha03_01_Rage"); },
  rupture(s, e) { if (e.fx) otePar(e, "Monster_W1_Mecha03_01_Rage"); e.verrou = null; },
};
/* --- Champion de la Marée noire (Monster_W4_Claymore_01) : Duel ----------------------------------------------------------------------------------------
 * Skill02 [0] PV à perdre, [1] réduction, [2]/[3] VIT du Champion / de la cible, [4] DGT par attaque, [5] DGT de l'équipe si le duel est gagné.
 * Le duelliste est l'allié qui a le plus de bonus. Les DGT qu'échangent les deux camps hors duel sont réduits de [1]. Chaque attaque du Champion, de
 * la cible ou de son mnémesprit donne +[4] DGT à son auteur. Quand la cible a infligé [0] des PV max, ou à la Rupture, le duel est gagné : tous les
 * alliés gagnent +[5] DGT pendant 2 tours. Si la cible tombe, le Champion agit aussitôt et joue Brise-esprit ; Brise-esprit finit le duel. */
const DUEL_NOIR = "MMonster_W4_Claymore_01_Skill02_DeadLock_";
const dansLeDuel = (o, u) => !!u && (u === o.cible || u.owner === o.cible);
export const dansDuel = (e, u) => dansLeDuel(e.duelNoir, u);
export const duelProtege = (s, e, a) => { const d = s.enc.champ.find((x) => x !== e && x.alive && x.duelNoir && dansLeDuel(x.duelNoir, a)); return d ? 1 - d.duelNoir.reduc : 1; };
const nbBonus = (a) => Object.values(a.buffs || {}).filter((v) => v === true || v > 0).length;
function duelNoirFrappe(s, a) {
  for (const e of s.enc.champ) if (e.alive && e.duelNoir && dansDuel(e, a)) { a.dmg += e.duelNoir.dgt; e.duelNoir.gains.set(a, (e.duelNoir.gains.get(a) || 0) + e.duelNoir.dgt); }
}
function duelNoirFin(s, e, gagne) {
  const d = e.duelNoir;
  if (!d) return;
  e.duelNoir = null;
  for (const [a, v] of d.gains) a.dmg -= v;
  for (const [a, v] of d.vit) changerVit(a, -v);
  otePar(e, `${DUEL_NOIR}PowerUp`);
  if (e.verrou === d.cible) e.verrou = null;
  if (!gagne || !e.alive) return;
  varsIA(e, { AIFlag: 1 });
  for (const a of [...s.allies, ...(s.extra || [])]) if (a.alive && !a.parti) effetSurAllie(s, e, a, { op: "stat", prop: "AllDamageTypeAddedRatio", mod: `${DUEL_NOIR}Win`, v: d.victoire, tours: 2 });
  s.say(`${e.nom} : duel gagné par ${d.cible.name}, DGT de l'équipe +${Math.round(d.victoire * 100)} %`);
}
/** OnAfterBeingHitAll : les DGT de la cible du duel (DoT compris) vident la jauge. */
export function duelNoirDgt(s, e, u, v) {
  const d = e.duelNoir;
  if (!dansLeDuel(d, u) || d.fini || (d.pv -= v) > 0) return;
  d.fini = true;
  differer(s, () => { if (e.alive) duelNoirFin(s, e, true); });
}
const corrNoire = (s, e) => cap(s, e, "SkillP01").params;
const CHAMPION_NOIR = {
  caps: {
    Skill02(s, e, c) {
      noterRetard(e, c);
      const l = s.cibles().filter((a) => !a.mem);
      if (!l.length) return true;
      const max = Math.max(...l.map(nbBonus)), cible = s.choice(l.filter((a) => nbBonus(a) === max)), p = c.params;
      e.duelNoir = { cible, pv: p[0] * e.max, reduc: p[1], dgt: p[4], victoire: p[5], gains: new Map(), vit: new Map() };
      const dv = p[2] * (e.vitBase || e.spd); changerVit(e, dv); e.duelNoir.vit.set(e, dv);
      for (const a of [cible, ...(s.extra || []).filter((x) => x.owner === cible && x.alive)]) if (a.spd) { const v = p[3] * (a.vitBase || a.spd); changerVit(a, v); e.duelNoir.vit.set(a, v); }
      e.oneMoreAjout = true;
      s.say(`${e.nom} : ${c.nom} (duel contre ${cible.name})`);
      return true;
    },
    Skill03(s, e, c) {
      noterRetard(e, c);
      const d = e.duelNoir;
      attaqueEnnemie(s, e, { ...c, surCibles: d && d.cible.alive && !d.cible.parti ? [d.cible] : undefined, corr: corrNoire(s, e) });
      return true;
    },
    Skill04(s, e, c) { attaqueEnnemie(s, e, { ...c, corr: corrNoire(s, e) }); duelNoirFin(s, e, false); return true; },
  },
  apres(s, e, c) { if (e.duelNoir && c.cle !== "Skill02") cumulFx(s, e, `${DUEL_NOIR}PowerUp`, "AllDamageTypeAddedRatio", e.duelNoir.dgt, 99, 99); },
  rupture(s, e) { if (e.duelNoir) duelNoirFin(s, e, true); },
  mort(s, e) { duelNoirFin(s, e, false); },
  tourAllie(s, e) { const d = e.duelNoir; if (d && !d.cible.alive && !d.tombe) { d.tombe = true; varsIA(e, { AIFlag: 6 }); e.av = 0; } },
};
/* --- Sentinelle d'Astropolis (Monster_W5_Guardian_00) : sous Justice rendue, Skill01 marque sa cible et Skill02 la frappe dans le même tour. */
const ASTROPOLIS = {
  apres(s, e, c, cibles) { if (c.cle === "Skill01" && cibles[0] && cibles[0].alive) e.verrou = cibles[0]; },
  rupture(s, e) { e.verrou = null; },
};
/* --- Magicoïde (Monster_W3_TV_03) : à la première attaque reçue hors contrôle et Rupture, +SkillP01[0] Panache pour nous, puis Charme du bonheur, un seul
 * effet tiré (poids Skill02[3..5]) : ATQ +[0], action de tout son camp avancée de [1], ou Forte réverbération sur ses équipiers (retard [2], 1 tour perdu). */
const controle = (e) => e.broken || e.gel > 0 || e.prison > 0 || !!e.secoue;
const MAGICOIDE = {
  subi(s, e, coups) {
    if (e.charme || !e.alive || controle(e) || !Array.isArray(coups) || !coups.some((x) => x.attack)) return;
    e.charme = true;
    gainPanache(s, cap(s, e, "SkillP01").params[0]);
    differer(s, () => {
      if (!e.alive || controle(e)) { e.charme = false; return; }
      const p = cap(s, e, "Skill02").params, r = s.rand() * (p[3] + p[4] + p[5]), l = s.enc.champ.filter((x) => x.alive);
      if (r < p[3]) { (e.fx ||= []).push({ mod: "MCommon_AttackRatioUp", prop: "AttackAddedRatio", v: p[0], n: 1, src: e }); s.say(`${e.nom} : Charme du bonheur, ATQ +${Math.round(p[0] * 100)} %`); }
      else if (r < p[3] + p[4]) { for (const x of l) x.av = Math.max(0, x.av - (p[1] * 10000) / x.spd); s.say(`${e.nom} : Charme du bonheur, son camp agit plus tôt`); }
      else { for (const x of l) if (x !== e) { x.av += (p[2] * 10000) / x.spd; x.secoue = true; } s.say(`${e.nom} : Charme du bonheur, Forte réverbération sur ses équipiers`); }
    });
  },
};
/* --- Réveilleur (Monster_W3_Clock_00) : Réveil programmé au plus une fois par 120 AV (ByCompareSkillUsageLimit, ActionDelay 12), sinon l'attaque. Il pose
 * une action de plus par tour (OneMorePerTurn), retirée après l'attaque qui suit Debout là-dedans, ou à la Rupture. */
const REVEIL = "MMonster_W3_Clock_00_Skill01_Charge";
const REVEILLEUR = {
  caps: {
    Skill01(s, e, c) {
      if (s.enc.reveilT !== undefined && s.t - s.enc.reveilT < 120) { varsIA(e, { AIFlag: 1 }); attaqueEnnemie(s, e, cap(s, e, "Skill03")); if (e.iaMods) e.iaMods.delete(REVEIL); return true; }
      s.enc.reveilT = s.t;
      noterRetard(e, c);
      (e.iaMods ||= new Set()).add(REVEIL);
      s.say(`${e.nom} : ${c.nom}`);
      return true;
    },
  },
  apres(s, e, c) { if (c.cle === "Skill03" && e.iaMods) e.iaMods.delete(REVEIL); },
  rupture(s, e) { if (e.iaMods) e.iaMods.delete(REVEIL); },
};
/* --- Archilotus malfaisant (Monster_W5_Ripper_00) et ses Lotus (Monster_W5_RipperPart_00) ----------------------------------------------------------------
 * Bonheur (Parasitism) : +Skill04[3] au début du tour du porteur, qui fait aussi venir jusqu'à Skill04[4] Lotus (délais [5] puis [6]) ; −1 après chacune de
 * ses attaques et par ennemi qu'il abat. À 0 : DGT CRIT +[7] pendant [8] tours. À [1] cumuls en fin de tour : Marionnette du bonheur, Skill06[2] tours.
 * Marionnette (Flesh) : ni ultime ni ATQ de suivi ; au début de son tour, PassiveSkill02[0] de chances d'attaquer un ennemi au hasard (seule en jeu : toujours),
 * sinon un équipier ([1] × part d'ATQ bornée par [3] et [2]). Skill06[4] de chances d'un coup fort : +[5] de DGT sur un ennemi sans rang d'élite, ou × [4].
 * Fini de rire : toutes les PassiveSkill01[0] morts de son camp, DGT subis +[1] ([2] cumuls, [5] tours) et Sourire malicieux retiré. */
const BONHEUR = "Monster_W5_Ripper_00_Parasitism", SOURIRE = "Monster_W5_RipperPart_00_Buff";
const ripper = (s) => s.enc && s.enc.champ.find((x) => x.alive && x.ripper);
export const aBonheur = (a) => !!a.bonheur && a.bonheur.src.alive;
export const marionnette = (a) => (a.malus || []).find((m) => m.type === "marionnette");
function poserMarionnette(s, e, a, tours) {
  if (!a.alive || (a.malus || []).some((m) => m.type === `fx:Monster_W5_Ripper_00_Bonus:CriticalDamageBase`)) return;
  const m = marionnette(a);
  a.bonheur = null;
  if (m) { m.tours = Math.max(m.tours, tours); return; }
  poserMalusEnnemi(s, e, a, { type: "marionnette", nom: "Marionnette du bonheur", controle: true, chance: Infinity, tours });
  const n = marionnette(a);
  if (n) { n.finTour = true; s.say(`${a.name} : Marionnette du bonheur`); }
}
function bonheur(s, a, n) {
  const b = a.bonheur;
  if (!b) return;
  b.n = Math.min(b.max, b.n + n);
  if (b.n > 0) return;
  a.bonheur = null;
  const k = cap(s, b.src, "Skill04").params;
  effetSurAllie(s, b.src, a, { op: "stat", mod: "Monster_W5_Ripper_00_Bonus", prop: "CriticalDamageBase", v: k[7], tours: k[8] + (s.acteur === a ? 1 : 0) });
}
export function bonheurDebut(s, u) {
  if (!u.bonheur) return;
  const e = u.bonheur.src;
  if (!e.alive) { u.bonheur = null; return; }
  const p = cap(s, e, "Skill04").params;
  if (!marionnette(u)) bonheur(s, u, p[3]);
  for (let i = 0; i < p[4]; i++) {
    const x = s.enc.champ.filter((y) => y.alive).length < 5 && s.enc.invoquerCle((e.d.invocations || [])[0], e, "KeepOnEdge");
    if (!x) break;
    x.av = ((i ? p[6] : p[5]) * 10000) / x.spd;
  }
}
/** Après le décompte de fin de tour : la conversion est une capacité insérée, la Marionnette garde tous ses tours. */
export function bonheurFin(s, u) {
  const b = u.bonheur;
  if (!b || !b.src.alive) return;
  if (b.n >= cap(s, b.src, "Skill04").params[1]) { poserMarionnette(s, b.src, u, cap(s, b.src, "Skill06").params[2]); u.bonheur = null; return; }
  if (--b.tours <= 0) u.bonheur = null;
}
function finiDeRire(s, e) {
  const p = cap(s, e, "PassiveSkill01").params;
  e.ripper.n += 1;
  if (e.ripper.n !== p[0]) return;
  differer(s, () => {
    e.ripper.n = 0;
    if (!e.alive) return;
    for (const x of s.enc.champ) if (x.alive) {
      const f = (x.fx ||= []).find((y) => y.mod === "Monster_W5_Ripper_00_DamageTakenUp") || (x.fx.push({ mod: "Monster_W5_Ripper_00_DamageTakenUp", prop: "AllDamageTypeTakenRatio", v: p[1], n: 0, src: e }), x.fx[x.fx.length - 1]);
      f.n = Math.min(p[2], f.n + 1); f.tours = p[5];
    }
    otePar(e, SOURIRE);
    s.say(`${e.nom} : Fini de rire, DGT subis par son camp +${Math.round(p[1] * 100)} %`);
  });
}
const RIPPER = {
  debut(s, e) { e.ripper = { n: 0 }; },
  caps: {
    Skill03(s, e, c) {
      noterRetard(e, c);
      const l = s.cibles().filter((a) => aBonheur(a) || marionnette(a)), p = c.params;
      if (!l.length) return true;
      attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], cible: "tous", surCibles: l, partPV: p[0] }); // FinalFormulaType ByBaseDamage
      e.hp = Math.min(e.max, e.hp + p[1] * l.length * e.max);
      return true;
    },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const l = s.cibles().filter((a) => !a.mem), p = c.params, libres = l.filter((a) => !marionnette(a)), v = [s.cibleBoss(libres.length ? libres : l)];
      const n = (e.phase || 1) === 1 && !/FantasticStory/.test(e.d.ia) ? 2 : 4;
      while (v.length < Math.min(n, l.length)) {
        const r = l.filter((a) => !v.includes(a)), k = r.filter((a) => !marionnette(a));
        v.push(s.choice(k.length ? k : r));
      }
      const avant = new Set(v.filter((a) => { const m = marionnette(a); return !m || m.speciale; }));
      attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], cible: "tous", surCibles: v });
      for (const a of v) if (a.alive && avant.has(a)) {
        if (!a.bonheur) { a.bonheur = { n: 0, max: p[1] + p[3], tours: p[2], src: e }; s.say(`${a.name} : Bonheur`); }
        bonheur(s, a, p[9]);
      }
      return true;
    },
    Skill06(s, e, c) {
      const sourire = (e.fx || []).some((x) => x.mod === SOURIRE && x.n > 0);
      noterRetard(e, c);
      attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], cible: "tous" });
      if (sourire) for (const a of s.cibles()) if (!a.mem) { poserMarionnette(s, e, a, c.params[1]); const m = marionnette(a); if (m) m.speciale = true; }
      return true;
    },
  },
  rupture(s, e) { if ((e.phase || 1) >= 2 || /FantasticStory/.test(e.d.ia)) { varsIA(e, { AIFlag: 6 }); e.omRetire = false; } },
  phase(s, e) { otePar(e, SOURIRE); for (const a of s.allies) if (a.bonheur && a.bonheur.src === e) a.bonheur = null; varsIA(e, { AIFlag: 1 }); e.omRetire = false; },
};
const LOTUS = {
  caps: {
    Skill01(s, e, c) {
      noterRetard(e, c);
      const b = ripper(s);
      if (b) { const p = cap(s, b, "PassiveSkill01").params; cumulFx(s, b, SOURIRE, "AllDamageTypeAddedRatio", p[3], p[4], 99); }
      return true;
    },
  },
};
/** Tour d'une Marionnette : rend { fort } si elle attaque un ennemi (l'appelant joue l'attaque de base), null si elle a frappé un équipier ou si l'Archilotus n'est plus là. */
export function marionnetteTour(s, u) {
  const e = marionnette(u).src;
  if (!e.alive) return { libre: true };
  const p = cap(s, e, "PassiveSkill02").params, k = cap(s, e, "Skill06").params, l = s.cibles().filter((a) => a !== u && !a.mem);
  const ennemi = !l.length || s.rand() < p[0], fort = s.rand() < k[4];
  if (ennemi) return { fort, dgt: p[5], gains: [k[3], k[5]] };
  frappeEquipier(s, u, e, l, p[1] * (fort ? p[4] : 1), p[2], p[3]);
  gainPanache(s, fort ? k[5] : k[3]);
  return null;
}
/* --- Chasseresse de la fureur divine (Monster_W4_Shooter_00) : sans Armure de guerre, un seul tir ; avec, Skill01[1] tirs : une fois chacun de droite à gauche,
 * puis au hasard, où [0] et [2] s'ajoutent pour la moitié de l'énergie. */
const CHASSERESSE = {
  caps: {
    Skill01(s, e, c) {
      noterRetard(e, c);
      const p = c.params, d = { ...c, texte: "", malus: [], effets: [], cible: "unique" };
      if (!(e.guerre && e.guerre.n > 0)) { attaqueEnnemie(s, e, d); return true; }
      const l = s.cibles().slice().reverse();
      attaqueEnnemie(s, e, { ...d, cible: "tous", surCibles: l.slice(0, p[1]) });
      for (let i = l.length; i < p[1]; i++) { const v = s.cibles(); if (v.length) attaqueEnnemie(s, e, { ...d, surCibles: [s.choice(v)], params: [p[0] + p[2]], energie: c.energie / 2 }); }
      return true;
    },
  },
};
/* --- Comédiologue (Monster_W5_Shell_00) : ils n'agissent pas seuls. Un événement commun (BattleEvent 20047, VIT de base du premier) fait frapper chacun de ceux
 * qui ne sont ni contrôlés ni en Rupture sur une cible différente, puis remet tout le groupe debout. À sa mort : bouclier commun de notre équipe (ATQ de base × [0]). */
const comediologues = (s) => s.enc.champ.filter((x) => x.alive && propreDe(x) === COMEDIOLOGUE);
const COMEDIOLOGUE = {
  debut(s, e) {
    e.av = Infinity;
    if ((s.enc.jetons || []).some((j) => j.florilege && j.actif())) return;
    const spd = e.vitBase || e.spd;
    (s.enc.jetons ||= []).push({ jeton: true, florilege: true, nom: "Florilège de comiques", spd, av: 10000 / spd, actif: () => comediologues(s).length > 0, agir: () => {
      const l = comediologues(s), vus = new Set();
      s.say("Florilège de comiques");
      for (const x of l.filter((x) => !controle(x))) {
        const v = s.cibles(), n = v.filter((a) => !vus.has(a));
        if (!v.length) break;
        const a = s.choice(n.length ? n : v);
        vus.add(a);
        attaqueEnnemie(s, x, { ...cap(s, x, "Skill01"), surCibles: [a] });
      }
      for (const x of l) { if (x.broken) { x.broken = false; x.tough = x.toughMax; } x.gel = 0; x.prison = 0; x.secoue = false; }
    } });
  },
  mort(s, e) { s.boucEq = (s.boucEq || 0) + cap(s, e, "PassiveSkill01").params[0] * (e.d.atq || e.atq); },
};
/* --- Agent K-N1 (Monster_W2_Beast01_05) : Loyauté sur le plus haut rang (Élite au plus) qui ne l'a pas ; la prochaine attaque reçue par lui est détournée vers l'Agent et donne Skill02[0] de Panache. */
const RANGS = { Minion: 1, MinionLv2: 2, Elite: 3, LittleBoss: 4, BigBoss: 5 };
const LOYAUTE = {
  caps: {
    Skill02(s, e, c) {
      noterRetard(e, c);
      const l = vivants(s, e).filter((x) => !x.loyal && RANGS[x.d.rang] <= 3).sort((x, y) => RANGS[y.d.rang] - RANGS[x.d.rang]);
      if (l.length) { l[0].loyal = e; l[0].loyalN = c.params[0]; s.say(`${e.nom} : Loyauté sur ${l[0].nom}`); }
      return true;
    },
  },
};
/* --- Roi de l'Essaim Skaracabaz (Monster_SW_Boss_01) et Essaim couvre-cieux (…_IF, Ombre). Invocations : [0] Aiguillon perforant, [1] Aiguillon inférieur,
 * du côté du boss (LocationType First s'il est dans la moitié gauche, Last sinon), jamais au-delà de 5 ennemis. */
function skaraInvoque(s, e, i, delai) {
  const x = s.enc.invoquerCle((e.d.invocations || [])[i], e, "Bord");
  if (!x) return null;
  x.av = (delai * 10000) / x.spd;
  const k = e.skara;
  if (k && k.IF && k.ex3) { // SummonEnhanceCounter (difficulté 3) : une invocation sur SkillEX03[0] + 1 arrive avec un cumul
    if (k.compte === k.ex3) { k.compte = 0; hormone(s, e, x); } else k.compte += 1;
  }
  return x;
}
/** Vague d'invocations : phase 1, un perforant ; phase 2, un inférieur et un perforant la première fois, puis une fois sur deux (sinon deux perforants). */
function skaraVague(s, e) {
  const k = e.skara, d0 = () => (k.IF ? (s.rand() < 0.4 ? k.d[0] : s.rand() < 0.5 ? k.d[1] : k.d[2]) : 0);
  if ((e.phase || 1) < 2) { skaraInvoque(s, e, 0, d0()); return; }
  const inf = k.premier || s.rand() < 0.5;
  k.premier = false;
  if (inf) skaraInvoque(s, e, 1, k.IF ? k.d[3] : 0); else skaraInvoque(s, e, 0, d0());
  skaraInvoque(s, e, 0, d0());
}
/** Rupture en Multiplication : DGT quantiques (part de ses PV max) à tout son camp, lui compris ; robustesse des autres retirée ; DGT subis augmentés. */
function skaraEclat(s, e) {
  const part = cap(s, e, "Skill05").params[1], v = cap(s, e, "Skill04").params, rob = e.toughMax;
  s.say(`${e.nom} : éclatement`);
  for (const x of vivants(s)) {
    const src = { max: e.max, d: e.d };
    if (x !== e) x.vulnMort = { v: v[2], t: v[3], n: Math.min(v[4], ((x.vulnMort && x.vulnMort.n) || 0) + v[1]) };
    s.enc.blesser(x, dgtCamp(s.enc, src, x, part, "quantum"), false, true);
    if (x.alive && x !== e) robMoins(s, x, (e.skara.IF ? x.tough : rob) * 3 + 1e-6);
  }
}
const SKARA = {
  debut(s, e) { e.skara = { premier: true }; },
  caps: {
    Skill02(s, e, c) { noterRetard(e, c); attaqueEnnemie(s, e, c); skaraInvoque(s, e, 0, c.params[4]); return true; },
    Skill04(s, e, c) { return skaraMulti(s, e, c); },
    Skill05(s, e, c) { return skaraMulti(s, e, c); },
  },
  avantCap(s, e, c) { if (c.cle === "Skill03" || c.cle === "Skill06") skaraFin(e); return c; },
  subi(s, e) {
    if (!e.skara.multi || !e.alive || e.broken || !(e.tough > 0) || vivants(s).length >= 5) return;
    differer(s, () => { if (e.alive && !e.skara.tour1) skaraVague(s, e); });
  },
  phase(s, e) { skaraFin(e); e.skara.tour1 = true; varsIA(e, { AIFlag: 1 }); },
  rupture(s, e) {
    varsIA(e, { AIFlag: 1 });
    if (!e.skara.multi) return;
    skaraFin(e);
    differer(s, () => {
      if (!e.alive || !e.broken) return;
      if (!e.skara.tour1) { skaraInvoque(s, e, 0, 0); if ((e.phase || 1) >= 2) skaraInvoque(s, e, 0, 0); }
      skaraEclat(s, e);
      const r = cap(s, e, "Skill04").params[5];
      for (const x of vivants(s)) x.av += (r * 10000) / x.spd;
    });
  },
};
function skaraFin(e) { e.skara.multi = false; if (e.fx) e.fx = e.fx.filter((x) => x.mod !== "Monster_SW_Boss_01_DamageReduce"); }
function skaraMulti(s, e, c) {
  noterRetard(e, c);
  skaraFin(e);
  e.skara.multi = true;
  e.skara.tour1 = false;
  (e.fx ||= []).push({ mod: "Monster_SW_Boss_01_DamageReduce", prop: "AllDamageReduce", v: cap(s, e, "Skill04").params[0], n: 1, fin: 2, src: e });
  s.say(`${e.nom} : ${c.nom} (Multiplication)`);
  return true;
}
/** Hormone de croissance (MinionsEnhancement) : ATQ +Skill07[0] par cumul, 3 au plus ; au 3e, l'Aiguillon inférieur agit aussitôt. */
function hormone(s, e, x) {
  const f = (x.fx ||= []).find((y) => y.mod === "MMonster_SW_Boss_01_IF_MinionsEnhancement") || (x.fx.push({ mod: "MMonster_SW_Boss_01_IF_MinionsEnhancement", prop: "AttackAddedRatio", v: cap(s, e, "Skill07").params[0], n: 0, src: e }), x.fx[x.fx.length - 1]);
  if (f.n >= 3) return;
  f.n += 1;
  if (f.n === 3 && propreDe(x) === INFERIEUR) x.av = 0;
}
const hormones = (x) => { const f = (x.fx || []).find((y) => y.mod === "MMonster_SW_Boss_01_IF_MinionsEnhancement"); return f ? f.n : 0; };
const flagDe = (e) => (e.iaEtat ? e.iaEtat.vars.AIFlag : (e.iaDepart || {}).AIFlag) || 0;
/** Coup d'un Aiguillon sur le boss : SkillP02[5] de robustesse, même protégée, puis un Œuf d'insecte de moins ; le dernier retire une action. */
export function skaraCoupPetit(s, e) {
  const k = e.skara;
  if (!e.alive) return;
  robMoins(s, e, k.rob);
  if (!(k.armure > 0) || --k.armure > 0) return;
  s.say(`${e.nom} : Œufs d'insecte épuisés`);
  const f = flagDe(e);
  if (f === 1 || f === 4 || f === 7) varsIA(e, { AIFlag: f + 1 });
  k.om = Math.max(0, k.om - 1);
}
const SKARA_IF = {
  debut(s, e) {
    const p2 = cap(s, e, "SkillP02").params, h = difficulteOmbre(e), ex4 = h >= 4 ? cap(s, e, "SkillEX04").params : [0, 0];
    e.skara = { IF: true, premier: true, om: 1, armure: 0, compte: 0, d: cap(s, e, "SkillP01").params, n: p2[0] + ex4[0], n5: p2[3] + ex4[1], vuln: p2[4], rob: p2[5], ex3: h >= 3 ? cap(s, e, "SkillEX03").params[0] : 0 };
  },
  caps: {
    Skill02(s, e, c) { noterRetard(e, c); attaqueEnnemie(s, e, c); skaraInvoque(s, e, 0, c.params[4]); return true; },
    Skill05(s, e, c) { noterRetard(e, c); e.skara.armure = e.skara.n5; e.skara.charge = true; s.say(`${e.nom} : ${c.nom} (${e.skara.n5} Œufs d'insecte)`); return true; },
    Skill07(s, e, c) {
      noterRetard(e, c);
      for (let i = 0; i < e.skara.armure; i++) {
        const l = vivants(s, e).filter((x) => x.invocateur === e), m = Math.min(...l.map(hormones));
        if (!l.length || m >= 3) break;
        hormone(s, e, s.choice(l.filter((x) => hormones(x) === m)));
      }
      s.say(`${e.nom} : ${c.nom} (${e.skara.armure})`);
      e.skara.armure = 0;
      return true;
    },
  },
  avantCap(s, e, c) { if (c.cle === "Skill06") e.skara.charge = false; return c; },
  subi(s, e) {
    if (!e.alive || vivants(s).length >= 5) return;
    differer(s, () => { if (e.alive && vivants(s).length < 5) skaraVague(s, e); });
  },
  debutTour(s, e) { // contrôle (DisableAction) : la capacité en cours de séquence est reprise du début
    if (e.broken || !controle(e)) return;
    const f = flagDe(e), a = e.skara.armure > 0;
    if (f === 2 || f === 3) varsIA(e, { AIFlag: a ? 1 : 2 });
    else if (f === 5 || f === 6) varsIA(e, { AIFlag: a ? 4 : 5 });
    else if (f === 8 && a) varsIA(e, { AIFlag: 7 });
  },
  finTour(s, e) {
    const k = e.skara;
    k.om = (e.phase || 1) >= 2 && flagDe(e) === 7 ? 1 : 2;
    if (!(k.armure > 0)) k.armure = k.n;
  },
  phase(s, e) { varsIA(e, { AIFlag: e.skara.armure > 0 ? 1 : 2 }); },
  rupture(s, e) {
    const k = e.skara, a = k.armure > 0;
    varsIA(e, { AIFlag: a ? 1 : 2 });
    k.om = a ? 2 : 1;
    k.charge = false;
    differer(s, () => { if (e.alive && e.broken) skaraEclat(s, e); });
  },
};
/** Aiguillon perforant : Choc des cornes ajoute un cran à l'Enchevêtrement de sa cible ; avec 3 Hormones de croissance, il l'enchevêtre si elle ne l'est pas.
 *  Version de l'Ombre : à sa mort, notre équipe récupère SkillP01[0] de son ATQ en PV. */
const PERFORANT = {
  apres(s, e, c, cibles) {
    if (c.cle !== "Skill01") return;
    const a = (cibles || [])[0], x = a && a.alive && (a.malus || []).find((m) => m.type === "entrave");
    if (x) x.coups = (x.coups || 0) + 1;
    else if (a && a.alive && c.params.length > 1 && hormones(e) >= 3) poserMalusEnnemi(s, e, a, { type: "entrave", controle: true, chance: c.params[1], tours: 1, retard: c.params[2], v: c.params[3] });
  },
  mort(s, e) { const p = cap(s, e, "SkillP01"); if (p) for (const a of s.allies) if (a.alive) s.heal(a, p.params[0] * e.atq * (1 + (e.fx || []).reduce((v, f) => v + (f.prop === "AttackAddedRatio" ? f.v * f.n : 0), 0))); },
};
const INFERIEUR = { mort(s, e) { const p = cap(s, e, "SkillP01"); if (p) s.gagnePC(p.params[0]); } };

/* --- Cocolia (Monster_W1_CocoliaP1_00_Ability) --------------------------------------------------------------------------------------------------
 * Colère des saints se pose sur elle-même (TargetInfo Caster) ; brisée pendant la charge, elle perd le bonus et recommence la charge
 * (Straight_AIControl : AIFlag = 5). Deux actions par tour, sauf quand AIFlag vaut 3, 5 ou 6 (Monster_W1_CocoliaP1_00_RemoveOneMore). */
const COCOLIA_CHARGE = "Boss_Cocolia_P1_Skill05_Buff";
const COCOLIA = {
  rupture(s, e) {
    if (!(e.fx || []).some((x) => x.mod === COCOLIA_CHARGE)) return;
    otePar(e, COCOLIA_CHARGE);
    varsIA(e, { AIFlag: 5 });
  },
};

/* --- Sam (Monster_W3_Sam_00_Ability) ------------------------------------------------------------------------------------------------------------
 * Avant sa première Combustion secondaire, robustesse et faiblesses protégées (WeakPointProtected). Combustion (Skill04) : −3 % de ses PV, VIT +50 %,
 * deux actions par tour, 5 points de fusion, PC calcinés pour toute l'équipe (BurningBP) : une capacité qui consomme des PC blesse son lanceur
 * (feu, params[3] de l'ATQ de Sam, jamais mortel) et chaque cible touchée subit en plus params[2] des DGT de l'attaque ; soins venus d'un autre −90 %.
 * Chaque PC consommé par une attaque qui le touche ôte 1 point de fusion. À 0 ou à la Rupture (Skill06_Phase02) : Sam est brisé, tous les PC sont
 * rendus, DGT subis +50 % jusqu'à la fin de la Rupture, et la séquence repart du début (AIFlag = 1). */
const SAM_COMBUSTION = "Monster_W3_Sam_00_Enhance", SAM_VULN = "Monster_W3_Sam_00_TakenDamage";
function samFin(s, e) {
  const f = s.enc.sam; if (!f || f.e !== e) return;
  s.enc.sam = null;
  changerVit(e, -f.vit);
  if (e.iaMods) e.iaMods.delete(SAM_COMBUSTION);
  if (!e.alive) return;
  varsIA(e, { AIFlag: 1 });
  s.gagnePC(s.spMax || 5);
  (e.fx ||= []).push({ mod: SAM_VULN, prop: "AllDamageTypeTakenRatio", v: cap(s, e, "Skill04").params[4], n: 1 });
  s.say(`${e.nom} : fin de la Combustion secondaire`);
  if (!e.broken) s.enc.casser(e, null, null, true); // TriggerStanceCountDown
}
const samPerte = (e, part) => { e.hp = Math.max(Math.min(1, e.hp), e.hp - part * e.max); };
/** Attaque de l'équipe avec des PC calcinés. */
function samFrappe(s, touches) {
  const f = s.enc.sam, n = s.pcN;
  s.pcN = 0;
  differer(s, () => {
    for (const x of touches) if (x.alive && x.dernierCoup > 0) s.enc.blesser(x, x.dernierCoup * f.plus, true, true);
    if (!touches.has(f.e) || s.enc.sam !== f) return;
    f.n -= n;
    if (f.n <= 0) samFin(s, f.e);
  });
}
/** Le lanceur d'une capacité à PC perd des PV (une fois par capacité). */
function samCalcine(s, a) {
  if (!a || !a.alive) return;
  const e = s.enc.sam.e, df = dfEff(a);
  const d = e.atq * s.enc.sam.dgt * (1 - df / (df + 200 + 10 * e.niv)) * (1 - ((a.resElem && a.resElem.fire) || 0)) * s.reducSubie(a, "ennemi");
  s.lose(a, Math.min(d, (a.shield || 0) + a.hp - 1));
}
const SAM = {
  debut(s, e) { e.samProt = true; },
  caps: {
    Skill04(s, e, c) {
      const p = cap(s, e, "PassiveSkill01").params;
      noterRetard(e, c);
      samPerte(e, c.params[1]);
      e.samProt = false;
      (e.iaMods ||= new Set()).add(SAM_COMBUSTION);
      s.enc.sam = { e, n: c.params[5], dgt: p[3], plus: p[2], soin: p[4], vit: c.params[0] * e.vitBase };
      changerVit(e, s.enc.sam.vit);
      s.say(`${e.nom} : ${c.nom}`);
      return true;
    },
  },
  avantCap(s, e, c) {
    if (!(s.enc.sam && s.enc.sam.e === e)) return c;
    samPerte(e, cap(s, e, "PassiveSkill01").params[0]); // LoseHPByRatio, plancher 1
    return c.cle === "Skill02" ? { ...c, mult: c.params[2], adj: c.params[3] } : c;
  },
  debutTour(s, e) { if (e.broken && !e.flo) otePar(e, SAM_VULN); }, // OnEndBreak
  rupture(s, e) { samFin(s, e); },
  mort(s, e) { if (s.enc.sam && s.enc.sam.e === e) s.enc.sam = null; },
};

/* --- Dieu impétueux, Roi fou, incarnation du Conflit (Monster_W4_Nikadory_00), hors Ombre, et « Le Donateur » (Monster_W4_Hearse_00) ------------------
 *   - Armure de guerre : règles communes de MMonster_Heaven_StoneShieldController (battle.js), paramètres de PassiveSkill01 dans son propre ordre ;
 *   - Calamité éternelle (Skill05) : Corps titanique (Skill05[1] cumuls, DGT subis −Skill05[2]) à la place de l'Armure, Gloire pour toute l'équipe,
 *     DGT +PassiveSkill02[3]. Une attaque retire autant de cumuls que l'assaillant a de Gloire ; à 0 : retard, énergie pour toute l'équipe, DGT, fin de la charge ;
 *   - Gloire : +PassiveSkill02[0] de DGT et +PassiveSkill02[2] de régénération d'énergie par cumul (max PassiveSkill02[1]), +1 avant une compétence ou un ultime ;
 *   - avec le Donateur (PV partagés) : il agit juste après Nikador, aux tours 1, 3, 5… en phase 1 ; en phase 2, invocation au tour 1, rien au 2,
 *     attaque au 3, puis de nouveau invocation au 4 (vu à l'identique sur la vidéo du joueur du 2026-12-26, Chaos 1037). */
const GLOIRE = "Monster_W4_Nikadory_00_Brave", TERREUR = "Monster_W4_Hearse_00_Sign", CONQUIS = "Monster_W4_HearsePart_00_BlackBlood";
const nikNu = (e) => { const g = e.guerre; if (g) e.guerre = { ...g, titan: false, n: 0, nu: true, reduc: e.nk.reduc }; };
const nikPlein = (e) => { e.guerre = { ...e.guerre, titan: false, nu: false, n: e.guerre.max0, max: e.guerre.max0, reduc: e.nk.reduc }; };
function nikGloirePlus(s, a) {
  for (const e of s.enc.champ) {
    if (!e.alive || !e.nk || !e.nk.gloire) continue;
    const u = a && a.mem ? null : a, m = u && (u.malus || []).find((x) => x.nom === GLOIRE);
    if (m) nikDonne(s, e, u, cap(s, e, "PassiveSkill02").params);
  }
}
function nikDonne(s, e, a, p) {
  const avant = (a.malus || []).find((x) => x.nom === GLOIRE);
  if (avant && avant.n >= p[1]) return;
  effetSurAllie(s, e, a, { op: "stat", prop: "AllDamageTypeAddedRatio", mod: GLOIRE, v: p[0], max: p[1] });
  a.err = (a.err || 0) + p[2]; // SPRatioBase
  const m = (a.malus || []).find((x) => x.nom === GLOIRE);
  if (m) { m.dissipable = false; m.err = (avant ? avant.err || 0 : 0) + p[2]; }
}
function nikGloireFin(s, e) {
  e.nk.gloire = false;
  for (const a of tousAllies(s)) for (const m of a.malus || []) if (m.nom === GLOIRE && m.src === e) a.err -= m.err || 0;
  for (const a of tousAllies(s)) retirerMalus(a, (m) => !(m.nom === GLOIRE && m.src === e));
}
function nikChargeFin(e) { e.nk.charge = false; otePar(e, "Monster_W4_Nikadory_00_Charge"); }
/** Corps titanique touché (Monster_W4_Nikadory_00_Passive, OnAfterBeingAttacked) : appelé par armureGuerreTouchee à la fin de l'attaque. */
export function titanTouche(s, e, u) {
  const m = u && (u.malus || []).find((x) => x.nom === GLOIRE), g = e.guerre;
  if (!m || !e.nk.charge) return;
  if (g.n > m.n) { g.n -= m.n; return; }
  nikChargeFin(e);
  e.guerre = { ...g, titan: false, n: 0, reduc: e.nk.reduc };
  s.say(`${e.nom} : Corps titanique détruit`);
  if (Number.isFinite(e.av)) e.av += (g.retard * 10000) / e.spd;
  const p = cap(s, e, "Skill05").params;
  for (const a of s.allies) if (a.alive && a.ecost && !a.mem) s.gain(a, p[3] * a.ecost); // ModifySPNew AddMaxSPRatio
  s.enc.blesser(e, e.max * g.dgt, false, true);
  if (e.alive) s.enc.blesser(e, e.max * g.apres, false, true); // l'Armure est déjà à 0 quand le contrôleur commun passe
}
const conquisDe = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && x.conquisB);
/** Conquis retirés par le Donateur (MDF_KillByHearse) : ni PV perdus par le boss, ni énergie. */
function conquisRetire(s, e, l = conquisDe(s, e)) {
  for (const x of l) { x.alive = false; x.hp = 0; x.conquisB = null; for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) delete s.dots[k]; }
  s.enc.champ = s.enc.champ.filter((x) => x.alive);
  s.enc.cible = null;
}
const tousAllies = (s) => [...s.allies, ...(s.extra || []).filter((x) => x.mem)];
const finCorrupt = (s, e) => { for (const a of tousAllies(s)) retirerMalus(a, (m) => !(m.src === e && (m.nom === CONQUIS || m.nom === TERREUR))); };
function conquisCorrompt(s, e, x) { // OnAfterBeingHitAll : les PV max bloqués suivent les PV du Conquis
  const a = x.conquisB;
  retirerMalus(a, (m) => !(m.nom === CONQUIS && m.src === e));
  if (x.alive && x.hp > 0 && a.alive) { effetSurAllie(s, e, a, { op: "stat", prop: "DirtyHPRatio", mod: CONQUIS, v: (e.corbP.Skill01[0] * x.hp) / x.max }); const m = a.malus[a.malus.length - 1]; m.dissipable = false; }
}
function donateurInvoque(s, e) { // Skill01, Fléau des vaincus : un Conquis par personnage
  finCorrupt(s, e);
  conquisRetire(s, e);
  const l = s.allies.filter((a) => a.alive && !a.mem && !a.parti), enc = s.enc;
  l.slice(0, 4).forEach((a, i) => {
    const x = enc.creer({ d: enc.cfg.ennemis[e.corb.invocVar.SummonID1], cle: e.corb.invocVar.SummonID1 }, true);
    x.invocateur = e;
    x.av = Infinity; // LockActionDelayChange, MuteSpeed : n'agit jamais
    x.conquisB = a;
    x.vulnDe = cap(s, x, "Skill01").params[0];
    if (e.phase >= 2) { x.max *= cap(s, x, "Skill01").params[4]; x.hp = x.max; }
    const n = enc.champ.indexOf(e);
    if (i < 2) enc.champ.splice(n, 0, x); else enc.champ.push(x);
    conquisCorrompt(s, e, x);
  });
  enc.cible = null;
  s.say(`${e.corb.nom} : Fléau des vaincus (${l.length} Conquis)`);
}
function donateurTour(s, e) {
  const enc = s.enc;
  if (!e.alive || !s.allies.some((a) => a.alive)) return;
  if (e.phase < 2) { donateurInvoque(s, e); return; }
  if (!e.nk.don) {
    donateurInvoque(s, e);
    for (const a of s.allies) if (a.alive && !a.mem) { effetSurAllie(s, e, a, { op: "stat", prop: "AllDamageTypeTakenRatio", mod: TERREUR, v: e.corbP.Skill02[0] }); a.malus[a.malus.length - 1].dissipable = false; }
    e.nk.don = 1;
    return;
  }
  const n = conquisDe(s, e).length, p = e.corbP.Skill03; // Skill04, Puissance des déchus : absorbe les Conquis restants
  conquisRetire(s, e);
  e.gel = 0; e.secoue = false; e.reverbSoi = 0;
  if (e.broken) { e.broken = false; e.tough = e.toughMax; }
  s.say(`${e.corb.nom} : Puissance des déchus (${n})`);
  const part = p[0] - p[3] * (4 - n) + (n === 4 ? p[4] : 0);
  const c = Object.values(enc.cfg.capacites).find((x) => x === enc.cfg.capacites[e.corb.competences.find((id) => (enc.cfg.capacites[id] || {}).cle === "Skill03")]);
  attaqueEnnemie(s, e, { ...c, params: [1], multDe: (a) => (part * a.max) / e.atq, cible: "tous", surCibles: s.allies.filter((a) => a.alive && !a.mem && !a.parti), sansDef: true, texte: "", malus: [], effets: [] });
  for (const a of s.allies) if (a.alive && !a.mem && (a.malus || []).some((m) => m.nom === TERREUR && m.src === e)) poserMalusEnnemi(s, e, a, { type: "empris", controle: true, chance: p[1], tours: 1, retard: p[2], sur: true, vit: 0 });
  finCorrupt(s, e);
  e.nk.don = 0;
}
const NIKADOR = {
  debut(s, e) {
    const g = armureGuerreDe(s.enc, e);
    e.nk = { reduc: g.reduc, charge: false, gloire: false, don: 0, tours: 0, pret: true, act: 0 };
    g.max0 = g.max;
    if (/_AI_A/.test(ia(e))) { (e.iaMods ||= new Set()).add("Monster_W4_Nikadory_00_FullPhase1"); e.phases = 1; } // modèle 4014014 : pas de PhaseController
    if (!e.corb) return;
    (e.iaMods ||= new Set()).add("Monster_W4_Nikadory_00_WithHearse");
    e.corbP = {};
    for (const id of e.corb.competences) { const c = s.enc.cfg.capacites[id]; if (c) e.corbP[c.cle] = c.params; }
  },
  caps: { Skill13(s, e, c) { attaqueEnnemie(s, e, { ...c, params: [cap(s, e, "Skill03").params[1]], texte: "", malus: [], effets: [] }); return true; } },
  avantCap(s, e, c) {
    if (c.cle === "Skill04") return { ...c, tournant: true };
    if (c.cle === "Skill14") { const p = cap(s, e, "Skill04").params; return { ...c, elem: "imag", params: [p[0], p[2]], cible: "aleatoire", tournant: true, texte: "", malus: [], effets: [] }; }
    if (c.cle === "Skill05") {
      nikChargeFin(e);
      const p = c.params;
      e.guerre = { ...e.guerre, titan: true, nu: false, n: p[1], max: p[1], reduc: p[2] };
      return { ...c, texte: "", malus: [], effets: [] };
    }
    return c;
  },
  apres(s, e, c, cibles) {
    if (c.cle === "Skill05") {
      const p = cap(s, e, "PassiveSkill02").params;
      e.nk.gloire = true;
      for (const a of s.allies) if (a.alive && !a.mem) nikDonne(s, e, a, p);
      if (e.phase >= 2 || e.corb || /_AI_A/.test(ia(e))) (e.iaMods ||= new Set()).add("Monster_W4_Nikadory_00_UltraPrepare");
      e.nk.charge = true;
      (e.fx ||= []).push({ mod: "Monster_W4_Nikadory_00_Charge", prop: "AllDamageTypeAddedRatio", v: p[3], n: 1, src: e });
      s.say(`${e.nom} : Corps titanique, Gloire`);
      return;
    }
    if (!["Skill02", "Skill06", "Skill12", "Skill14"].includes(c.cle)) return;
    if (e.nk.charge) { const p = cap(s, e, "PassiveSkill02").params; for (const a of new Set(cibles || [])) if (a && a.alive && !a.mem) poserMalusEnnemi(s, e, a, { type: "empris", controle: true, chance: p[4], tours: 1, retard: p[5], sur: true, vit: 0 }); }
    nikChargeFin(e);
    nikGloireFin(s, e);
    if (e.guerre.titan || e.guerre.nu) nikPlein(e);
  },
  action(s, e, a, genre) { if (genre === "ult") nikGloirePlus(s, a); else if (genre === "skill") { if (!s.gloireDonnee) nikGloirePlus(s, a); } s.gloireDonnee = false; },
  debutTour(s, e) {
    if (!e.corb) return;
    if (e.phase >= 2 && [1, 2, 3].includes(e.nk.act)) varsIA(e, { AIFlag: [1, 3, 5][e.nk.act - 1] });
    e.nk.act += 1;
    if (e.nk.act > 3) e.nk.act -= 3;
  },
  finTour(s, e) {
    if (!e.corb) { if (e.guerre.nu && !e.broken) nikPlein(e); return; }
    if (e.phase >= 2 && e.nk.act > 2) e.iaMods.delete("Monster_W4_Nikadory_00_UltraPrepare");
    // MDF_TurnCount du Donateur (OnListenTurnPhase2Begin, fin du tour de Nikador) : à 1, SetupActionDelayLink le relie au tour SUIVANT de Nikador, pas à
    // celui qui se termine. Après son attaque (AIFlag revenu à 1 en phase 2, ou modèle 4014023), le lien se refait tout de suite.
    const agit = e.nk.pret;
    e.nk.pret = e.nk.tours === 1;
    e.nk.tours = e.nk.pret ? 0 : 1;
    if (!agit) return;
    donateurTour(s, e);
    if ((e.phase >= 2 && !e.nk.don) || /^4014023/.test(String(e.corb.id))) { e.nk.tours = 0; e.nk.pret = true; }
  },
  phase(s, e) {
    nikChargeFin(e);
    nikGloireFin(s, e);
    varsIA(e, { AIFlag: 1 });
    if (!e.corb) { if (e.guerre.titan) nikNu(e); return; }
    nikPlein(e);
    finCorrupt(s, e);
    conquisRetire(s, e);
    e.broken = false; e.tough = e.toughMax;
    Object.assign(e.nk, { don: 0, tours: 2, pret: true, act: s.tourDe === e ? 2 : 1 });
  },
  mort(s, e) { nikGloireFin(s, e); if (e.corb) { finCorrupt(s, e); conquisRetire(s, e); } },
};
/** Conquérir ou être conquis (Monster_W4_HearsePart_00) : lié à un personnage. */
const CONQUIS_UNITE = {
  subi(s, x) { const e = x.invocateur; if (x.conquisB && e && e.alive && x.alive) conquisCorrompt(s, e, x); },
  mort(s, x) {
    const e = x.invocateur, a = x.conquisB;
    if (!a || !e || !e.alive) return;
    retirerMalus(a, (m) => !(m.src === e && (m.nom === CONQUIS || m.nom === TERREUR)));
    x.conquisB = null;
    s.enc.blesser(e, e.max * cap(s, x, "Skill01").params[e.phase >= 2 ? 3 : 2], true, true); // LoseHPByRatio
  },
};
/* --- Protoplasme de Rampant des profondeurs (Monster_W5_Snakeman_00) --------------------------------------------------------------------------------
 *   - Toxine bestiale (Fossil01, FatigueRatio −Skill02[2]) : retirée, avec une action immédiate, si le personnage lance sa comicompétence ou si le boss passe en Rupture ;
 *   - Communion primordiale (Skill04) la change en Paralysie (Fossil02 : contrôle, Skill04[0] tour, −Skill04[2] d'énergie). */
const TOXINE = "MMonster_W5_Snakeman_00_Fossil01";
function toxineFin(s, e, a) {
  if (!(a.malus || []).some((m) => m.nom === TOXINE && m.src === e)) return;
  retirerMalus(a, (m) => !(m.nom === TOXINE && m.src === e));
  const f = () => { if (a.alive) a.av = 0; };
  if (s.enc && s.acteur === a) differer(s, f); else f(); // ModifyCurrentSkillDelayCost 0 pendant son propre tour
  s.say(`${a.name} : Toxine bestiale dissipée, action immédiate`);
}
const RAMPANT = {
  comi(s, e, u) { if (u && !u.mem) toxineFin(s, e, u); },
  rupture(s, e) { for (const a of s.allies) if (a.alive) toxineFin(s, e, a); },
  apres(s, e, c) {
    if (c.cle !== "Skill04") return;
    for (const a of s.allies) if (a.alive && (a.malus || []).some((m) => m.nom === TOXINE)) {
      retirerMalus(a, (m) => m.nom !== TOXINE);
      poserMalusEnnemi(s, e, a, { type: "paralysie", controle: true, chance: Infinity, tours: c.params[0] });
      if ((a.malus || []).some((m) => m.type === "paralysie" && m.src === e)) effetSurAllie(s, e, a, { op: "energie", fixedaddvalue: -c.params[2] });
    }
  },
  mort(s, e) { for (const a of s.allies) retirerMalus(a, (m) => !(m.nom === TOXINE && m.src === e)); },
};
/* --- Cerf d'ébène de l'Abondance, version de base (Monster_W2_Xuanlu_00, ConfigAI Monster_W2_Xuanlu_00_AI) ------------------------------------------
 *   - MinionState_1 à 4 : nombre de branches de chaque sorte encore là (MinionMark_n), lu par l'IA avant d'en invoquer une autre ;
 *   - 2e action d'un Rameau des Fruits d'abondance (Fruits mûrs) : CanUseUltra = 1 et action immédiate du boss, Coup de corne flamboyant (poids 99) ;
 *   - Skill08 : +Skill08[1] de DGT par branche présente, puis toutes les branches meurent (ForceKill) et OneMore est retiré pour ce tour. */
const RAMEAUX = { 2022070: 1, 2022080: 2, 2022090: 3, 2022100: 4 };
const rameaux = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e);
const rameauDe = (x) => RAMEAUX[String(x.d.id).slice(0, 7)] || (/^20220[789]|^202210/.test(String(x.d.id)) ? RAMEAUX[String(x.d.id).slice(0, 6) + "0"] : 0) || 0;
function cerfCompte(s, e) {
  const v = { MinionState_1: 0, MinionState_2: 0, MinionState_3: 0, MinionState_4: 0 };
  for (const x of rameaux(s, e)) { const n = rameauDe(x); if (n) v[`MinionState_${n}`] = Math.min(2, v[`MinionState_${n}`] + 1); }
  varsIA(e, v);
}
const CERF = {
  debutTour(s, e) { cerfCompte(s, e); e.omRetire = !!(e.iaEtat && e.iaEtat.vars.CanUseUltra === 1); },
  avantCap(s, e, c) {
    if (c.cle === "Skill08") return { ...c, mult: c.params[0] * (1 + c.params[1] * rameaux(s, e).length) };
    return c;
  },
  apres(s, e, c) {
    if (c.cle !== "Skill08") return;
    for (const x of rameaux(s, e)) {
      x.alive = false; x.hp = 0;
      for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) delete s.dots[k];
    }
    s.enc.champ = s.enc.champ.filter((x) => x.alive);
    if (s.enc.cible && !s.enc.cible.alive) s.enc.cible = null;
  },
};
const FRUITS = {
  caps: {
    Skill02(s, e, c) {
      const b = e.invocateur;
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      if (b && b.alive) { varsIA(b, { CanUseUltra: 1 }); b.av = 0; }
      return true;
    },
  },
};
/* --- Bartholos (Monster_W4_Mascot_00) : trois énigmes en boucle, dans l'ordre de ses CustomValues AISequence (2, 1, 3) : compétence, ATQ normale, ultime.
 * La bonne attaque lui inflige SkillP01[0] de ses PV max (ByBaseDamage : sans réduction) et fait passer à l'énigme suivante, son action repartant d'un
 * tour complet. Le reste : DGT subis −SkillP01[2], robustesse protégée. Vaincu : DGT de toute notre équipe +SkillP01[1], sans limite de durée. */
const ENIGMES = ["Skill02", "Skill01", "Skill03"], REPONSES = { Skill01: "basic", Skill02: "skill", Skill03: "ult" };
function enigme(s, e, avance) {
  e.enigme = ENIGMES[(e.rangEnigme = (e.rangEnigme ?? -1) + 1) % 3];
  if (avance) e.av = 10000 / e.spd;
  s.say(`${e.nom} : énigme (${{ basic: "ATQ normale", skill: "compétence", ult: "ultime" }[REPONSES[e.enigme]]})`);
}
const poseEnigme = (s, e, c) => { noterRetard(e, c); return true; }; // énigme déjà posée au début du tour (IA à SwitchCase, lue à la main)
const BARTHOLOS = {
  debut(s, e) {
    e.av = 0;
    (e.fx ||= []).push({ mod: "MMonster_W4_Mascot_00_MuteBreak", prop: "AllDamageReduce", v: cap(s, e, "SkillP01").params[2], n: 1 });
  },
  debutTour(s, e) { if (!e.broken) enigme(s, e, false); },
  caps: { Skill01: poseEnigme, Skill02: poseEnigme, Skill03: poseEnigme },
  subi(s, e, coups) {
    if (!e.enigme || e.resolue || !Array.isArray(coups)) return;
    const x = coups.find((y) => y.attack && y.kind === REPONSES[e.enigme]);
    if (!x) return;
    e.resolue = true;
    s.enc.blesser(e, cap(s, e, "SkillP01").params[0] * e.max, true, true);
    if (e.alive) differer(s, () => { e.resolue = false; if (e.alive) enigme(s, e, true); });
  },
  mort(s, e) {
    const v = cap(s, e, "SkillP01").params[1];
    for (const a of tousAllies(s)) effetSurAllie(s, e, a, { op: "stat", prop: "AllDamageTypeAddedRatio", mod: "MCommon_AllDamageTypeAddedRatio", v, tours: 999 });
  },
};
/* --- Conseiller de la Marée noire (Monster_W4_Scholar_01) : Aguet (Stealth) si moins de la moitié de son camp y est déjà (int(n / 2) − n en Aguet ≥ 1).
 * Aguet : pas de cible principale, DGT subis +SkillP01[1] ; dissipé par Agitation insidieuse, par la Rupture (action retardée de SkillP01[0] en plus et même
 * vulnérabilité jusqu'au début de son tour suivant) ou quand il ne reste plus d'ennemi hors Aguet. */
const AGUET = "MMonster_W4_Scholar_01_Stealth", AGUET_FIN = "MMonster_W4_Scholar_01_StealthBreak";
function aguetFin(e) {
  if (!e.aguet) return false;
  e.aguet = false; e.inselectable = false;
  otePar(e, AGUET);
  if (e.iaMods) e.iaMods.delete(AGUET);
  return true;
}
/** OnListenCharacterDie / OnListenModifierAdd : plus personne hors Aguet dans son camp. */
export function aguetVerif(enc) {
  const l = enc.champ.filter((x) => x.alive);
  if (l.length && l.some((x) => x.aguet) && l.every((x) => x.inselectable)) for (const x of l) aguetFin(x);
}
const CONSEILLER = {
  debutTour(s, e) {
    otePar(e, AGUET_FIN);
    const l = s.enc.champ.filter((x) => x.alive);
    varsIA(e, { StealthCondition: Math.trunc(l.length / 2) - l.filter((x) => x.aguet).length });
  },
  caps: {
    Skill01(s, e, c) {
      noterRetard(e, c);
      e.aguet = true; e.inselectable = true;
      (e.iaMods ||= new Set()).add(AGUET);
      (e.fx ||= []).push({ mod: AGUET, prop: "AllDamageTypeTakenRatio", v: cap(s, e, "SkillP01").params[1], n: 1 });
      if (s.enc.cible === e) s.enc.cible = null;
      s.say(`${e.nom} : ${c.nom} (DGT subis +${Math.round(cap(s, e, "SkillP01").params[1] * 100)} %)`);
      aguetVerif(s.enc);
      return true;
    },
  },
  apres(s, e, c) { if (c.cle === "Skill03") aguetFin(e); },
  rupture(s, e) {
    if (!aguetFin(e)) return;
    const p = cap(s, e, "SkillP01").params;
    e.av += (p[0] * 10000) / e.spd;
    (e.fx ||= []).push({ mod: AGUET_FIN, prop: "AllDamageTypeTakenRatio", v: p[1], n: 1 });
  },
};
/* --- Mécanoïde civil SD (Monster_W3_Clock_03) : Force améliorée (Skill01) le fait agir dès qu'il est attaqué, hors contrôle et Rupture. À la première
 * attaque reçue, PassiveSkill01[2] de chances (toujours si elle inflige des comidégâts) que son coup vise un voisin de son camp : DGT physiques de
 * PassiveSkill01[0] de ses PV max, 30 de robustesse et +PassiveSkill01[1] Panache ; sinon Mouline-visage (+Skill02[2] Panache). */
const CIVIL_SD = {
  caps: {
    Skill01(s, e, c) { noterRetard(e, c); e.force = { touche: false, traitre: false }; s.say(`${e.nom} : ${c.nom}`); return true; },
    Skill02(s, e, c) {
      const f = e.force || {}, l = s.enc.champ.filter((x) => x.alive), i = l.indexOf(e);
      e.force = null;
      const v = [l[i - 1], l[i + 1]].filter(Boolean);
      if (!f.traitre || !v.length) return false;
      const x = v[Math.floor(s.rand() * v.length)], p = cap(s, e, "PassiveSkill01").params;
      noterRetard(e, c);
      s.say(`${e.nom} : se trompe de cible (${x.nom})`);
      s.enc.blesser(x, dgtCamp(s.enc, { d: e.d, max: e.max }, x, p[0], "phys"), false, true);
      if (x.alive && x.faibles.has("phys")) robMoins(s, x, 30);
      gainPanache(s, p[1]);
      return true;
    },
  },
  apres(s, e, c) { if (c.cle === "Skill02") gainPanache(s, c.params[2]); },
  subi(s, e, coups) {
    const f = e.force;
    if (!f || !e.alive || !Array.isArray(coups) || !coups.some((x) => x.attack)) return;
    if (!f.touche) { f.touche = true; f.traitre = coups.some((x) => x.kind === "elation") || s.rand() < cap(s, e, "PassiveSkill01").params[2]; }
    if (!controle(e)) e.av = 0;
  },
  finTour(s, e) { if (e.force && controle(e)) { e.force = null; varsIA(e, { AIFlag: 1 }); } },
  rupture(s, e) { e.force = null; varsIA(e, { AIFlag: 1 }); },
};
/* --- Yanqing, l'ennemi (Monster_W2_Yanqing_00) : Retour de l'hirondelle appelle 4 Épées volantes (les anciennes partent) et pose Formation d'épée : VIT
 * +Skill02[0], robustesse protégée. Chaque épée n'a qu'une faiblesse (vent, foudre, imaginaire ; tirage 2/1/1) et disparaît quand elle subit une
 * Rupture. Les 4 vaincues : fin de la Formation, Skill02[1] des PV max perdus (Skill02_Insert_Over). */
const FORMATION = "MMonster_W2_Yanqing_00_Skill02_UnknownWeakPoint_Core";
function formationFin(s, e, perte) {
  const f = (e.fx || []).find((x) => x.mod === FORMATION);
  if (!f) return;
  otePar(e, FORMATION);
  changerVit(e, -f.v);
  if (perte > 0) { e.hp = Math.max(1, e.hp - perte * e.max); s.say(`${e.nom} : Formation d'épée brisée, −${Math.round(perte * 100)} % de ses PV max`); }
}
const YANQING = {
  caps: {
    Skill02(s, e, c) {
      noterRetard(e, c);
      const epees = () => s.enc.champ.filter((x) => x.alive && x.invocateur === e);
      const vieilles = epees();
      e.formationN = -1;
      if (vieilles.length) tuerEnnemis(s, e, vieilles);
      if (!(e.fx || []).some((x) => x.mod === FORMATION)) { (e.fx ||= []).push({ mod: FORMATION, prop: "SpeedDelta", v: c.params[0], n: 1, src: e }); changerVit(e, c.params[0]); }
      s.say(`${e.nom} : ${c.nom}`);
      const [a, b] = e.d.invocations, l = [a, a, b, b].map((cle, i) => s.enc.invoquerCle(cle, e, ["BeforeCaster", "AfterCaster", "First", "Last"][i])).filter(Boolean);
      const el = ["wind", "light", "imag"], k = Math.floor(s.rand() * 3), faibles = [el[k], el[(k + 1) % 3], el[(k + 2) % 3], el[(k + 2) % 3]];
      l.forEach((x, i) => { x.av = i < 2 ? 0 : 5000 / x.spd; const j = Math.floor(s.rand() * faibles.length); x.faibles = new Set(faibles.splice(j, 1)); });
      e.formationN = l.length;
      return true;
    },
  },
};
const EPEE_VOLANTE = {
  rupture(s, e) { differer(s, () => { if (e.alive) tuerEnnemis(s, e.invocateur || e, [e]); }); },
  mort(s, e) {
    const y = e.invocateur;
    if (y && y.alive && y.formationN > 0 && !(y.formationN -= 1)) differer(s, () => { if (y.alive) formationFin(s, y, cap(s, y, "Skill02").params[1]); });
  },
};
/* --- Aède de la fureur divine (Monster_AML_Minion03_01) : Chant guerrier, dès l'entrée (un seul chanteur à la fois) puis par Ode à Nikador. Tant que son
 * Armure de guerre tient, celle des autres unités de son camp a Skill03[1] cumuls de plus (au maximum et tout de suite) ; à la fin du Chant ces cumuls
 * partent, sans descendre sous 1 (MMonster_Heaven_StoneShieldController, OnModifierOnStack / OnModifierRemove). */
const CHANT = "MModifier_Monster_AML_Minion03_01_Halo", INEBRANLE = "MModifier_Monster_AML_Minion03_01_StoneShieldEnhance";
export function chantMaj(s) {
  const l = s.enc.champ.filter((x) => x.alive), ch = l.filter((x) => x.chant > 0);
  for (const x of l) {
    const g = armureGuerreDe(s.enc, x), src = g && !g.gloire && !g.titan && ch.find((y) => y !== x);
    if (!g) continue;
    if (src && !g.chante) { g.chante = src.chant; g.max += g.chante; if (g.n > 0) g.n += g.chante; (x.iaMods ||= new Set()).add(INEBRANLE); s.say(`${x.nom} : Armure de guerre, ${g.n} cumuls (Chant guerrier)`); }
    else if (!src && g.chante) { g.max -= g.chante; if (g.n > 0) g.n = Math.max(1, g.n - g.chante); g.chante = 0; if (x.iaMods) x.iaMods.delete(INEBRANLE); }
  }
}
/** Armure de guerre détruite : le Chant s'arrête. */
export function chantFin(s, e) { if (e.chant) { e.chant = 0; if (e.iaMods) e.iaMods.delete(CHANT); chantMaj(s); } }
const chanter = (s, e) => { e.chant = cap(s, e, "Skill03").params[1]; (e.iaMods ||= new Set()).add(CHANT); s.say(`${e.nom} : Chant guerrier`); chantMaj(s); };
const AEDE = {
  debut(s, e) { if (!s.enc.champ.some((x) => x !== e && x.alive && x.crieur)) { e.crieur = true; chanter(s, e); } },
  caps: { Skill03(s, e, c) { noterRetard(e, c); chanter(s, e); return true; } },
  mort(s, e) { e.chant = 0; chantMaj(s); },
};
/* --- Éliminateur des Rangers du néant (Monster_AML_Minion04_00) : Canon du néant pose Détonateur (sans condition de chance dans la capacité). */
const ELIMINATEUR = {
  apres(s, e, c, cibles) {
    const a = cibles[0];
    if (c.cle !== "Skill01" || !a || !a.alive || a.mem) return;
    const l = (a.malus || []).filter((m) => m.type === "detonateur");
    poserMalusEnnemi(s, e, a, { type: "detonateur", elem: "imag", chance: 1, tours: 2, v: c.params[1] });
    const m = (a.malus || []).find((x) => x.type === "detonateur" && !l.includes(x));
    if (m) { m.n = 4; retirerMalus(a, (x) => x.type !== "detonateur" || x === m); } // Stacking Replace
  },
};
/* --- Svarog (Monster_W1_Svarog_00) et son bras auxiliaire (Monster_W1_SvarogPart_00) ------------------------------------------------------------------
 * Contrainte (Svarog_Control_Modifier) : posée sans jet, un seul personnage à la fois, si l'équipe en compte plus d'un, si Svarog n'est ni en Rupture ni
 * contrôlé et si le bras n'est pas en Rupture. Tant qu'elle dure : plus d'action (MuteSpeed), d'ultime ni de soin, pas de cible principale ; DGT physiques
 * sur Skill03[0] de ses PV max tout de suite puis à chaque tour du bras. Levée : Rupture ou mort du bras, Avertissement de surcharge, dernier debout.
 * CountDown : au tour Skill06[0] + 1, Surcharge (Svarog agit aussitôt s'il a plus de 30 % de ses PV), puis Explosion contrôlée. */
const PRISE = "Svarog_Control_OnPart_Modifier", BRAS_CD = "Monster_W1_SvarogPart_00_CD";
export const contraint = (a) => (a.malus || []).some((m) => m.type === "contrainte");
function prisLibre(s, e) {
  const a = e.pris;
  if (e.iaMods) e.iaMods.delete(PRISE);
  if (!a) return;
  e.pris = null;
  a.malus = (a.malus || []).filter((m) => !(m.type === "contrainte" && m.src === e));
  if (!a.alive) return;
  if (!Number.isFinite(a.av)) a.av = a.avGel;
  s.say(`${a.name} : Contrainte levée`);
}
function prisDgt(s, e) {
  const a = e.pris;
  s.say(`${e.nom} : Champ de désactivation (${a.name})`);
  dgtMalus(s, a, { src: { atq: a.max, niv: e.niv }, type: "contrainte", elem: "phys", v: cap(s, e, "Skill03").params[0] });
}
const persosLibres = (s) => s.cibles().filter((a) => !a.mem && s.allies.includes(a));
const BRAS_SVAROG = {
  debutTour(s, e) {
    e.tourBras = (e.tourBras || 0) + 1;
    if (e.pris && (!e.pris.alive || persosLibres(s).length <= 1)) prisLibre(s, e);
    if (e.tourBras > cap(s, e, "Skill06").params[0] && !e.surcharge) { e.surcharge = true; varsIA(e, { PartDecisionFlag: 2 }); }
  },
  caps: {
    Skill02(s, e, c) {
      const y = e.invocateur, l = persosLibres(s);
      if (e.surcharge || l.length <= 1 || l.some(contraint) || (y && (controle(y) || y.broken))) return false;
      const a = s.cibleBoss(l), c3 = cap(s, e, "Skill03");
      noterRetard(e, c);
      s.say(`${e.nom} : ${c3.nom} (${a.name})`);
      e.pris = a;
      (e.iaMods ||= new Set()).add(PRISE);
      (a.malus ||= []).push({ type: "contrainte", nom: "contrainte", src: e, controle: true, dissipable: false, tours: Infinity });
      a.avGel = Number.isFinite(a.av) ? a.av : 0;
      a.av = Infinity;
      prisDgt(s, e);
      return true;
    },
    Skill04(s, e, c) { noterRetard(e, c); if (e.pris && e.pris.alive) prisDgt(s, e); return true; },
    Skill06(s, e) { prisLibre(s, e); const y = e.invocateur; if (y && y.alive && y.hp / y.max > 0.3) differer(s, () => { y.av = 0; }); return false; },
  },
  rupture(s, e) { prisLibre(s, e); e.av += 5000 / e.spd; },
  mort(s, e) {
    prisLibre(s, e);
    const y = e.invocateur;
    if (y && y.alive) { (y.iaMods ||= new Set()).add(BRAS_CD); }
  },
};
const SVAROG = { finTour(s, e) { if (e.iaMods) e.iaMods.delete(BRAS_CD); } }; // CD : LifeTime 1
/* --- Gepard (Monster_W1_Gepard_00) : renforts alternés (Gepard_SummonCounter part de 1 : le Canonnier d'abord), une cible commune à tout son camp pendant
 * Skill12[0] tours (Monster_Gepard_Attack_Sign, TeamAction), Barrière sur toutes les autres unités (BlockDamageExcludeDot et robustesse protégée). */
const GEPARD = {
  debut(s, e) { (e.appelVars ||= {}).Gepard_SummonCounter = 1; },
  avant(s, e, c) {
    if (c.cle !== "Skill12") return;
    const l = s.cibles(), u = l.length && s.cibleBoss(l);
    if (!u) return;
    for (const a of l) if (a.malus) a.malus = a.malus.filter((m) => m.type !== "marqueGepard");
    const m = { type: "marqueGepard", nom: "marqueGepard", src: e, dissipable: false, tours: c.params[0] };
    (u.malus ||= []).push(m);
    s.g.verrouTous = { u, src: e, garde: true, tient: () => e.alive && u.alive && (u.malus || []).includes(m) };
    s.say(`${e.nom} verrouille ${u.name}`);
  },
  caps: {
    Skill12(s, e, c) { GEPARD.avant(s, e, c); noterRetard(e, c); return true; },
    Skill03(s, e, c) {
      noterRetard(e, c);
      for (const x of s.enc.champ) if (x.alive && x !== e && !x.intouchable) { x.barrierePleine = true; x.barriereRob = true; }
      s.say(`${e.nom} : ${c.nom} (Barrière sur toute son équipe)`);
      return true;
    },
  },
};
/* Gepard de l'Ombre (Monster_W1_Gepard_00_IF_02_Ability) : bouclier commun de Skill03[1] de ses PV max pour tout son camp, robustesse des autres unités
 * protégée. Brisé, ou lui en Rupture : il perd Skill03[2] de ses PV max, passe en Rupture avec les unités sans rang d'élite, actions remises à un tour.
 * La loi du talion : jusqu'à la fin de son tour suivant, chaque attaque reçue vaut à l'assaillant Skill07[0] de l'ATQ ; annulée par la Rupture. */
export function boucCampFin(s, enc = s.enc) {
  const b = enc.boucCamp;
  if (!b) return;
  enc.boucCamp = null;
  const e = b.e;
  for (const x of enc.champ) x.garnison = false;
  if (!e.alive) return;
  s.say(`${e.nom} : bouclier commun brisé`);
  e.hp = Math.max(1, e.hp - b.perte * e.max);
  for (const x of enc.champ.filter((y) => y.alive && (y === e || RANGS[y.d.rang] <= 2))) {
    if (!x.broken) enc.casser(x, null, null, true);
    x.av = 10000 / x.spd;
  }
}
const GEPARD_IF = {
  caps: {
    Skill03(s, e, c) {
      noterRetard(e, c);
      s.enc.boucCamp = { e, v: c.params[1] * e.max, perte: c.params[2] };
      for (const x of s.enc.champ) if (x.alive && x !== e) x.garnison = true;
      s.say(`${e.nom} : ${c.nom} (bouclier commun de ${Math.round(c.params[1] * e.max)})`);
      return true;
    },
    Skill08(s, e, c) { noterRetard(e, c); e.talion = 2; s.say(`${e.nom} : ${c.nom}`); return true; },
  },
  subi(s, e, coups) {
    if (!(e.talion > 0) || e.riposte || !Array.isArray(coups)) return;
    const x = coups.find((y) => y.attack && y.owner);
    if (!x) return;
    e.riposte = true;
    differer(s, () => {
      e.riposte = false;
      const a = x.owner.alive && s.cibles().includes(x.owner) ? x.owner : null;
      if (!e.alive || !(e.talion > 0) || controle(e) || !a) return;
      const c = cap(s, e, "Skill07");
      s.say(`${e.nom} : riposte sur ${a.name}`);
      const cd = e.capCd; attaqueEnnemie(s, e, { ...c, cible: "unique", surCibles: [a], texte: "", malus: [], effets: [] }); e.capCd = cd;
    });
  },
  finTour(s, e) { if (e.talion > 0) e.talion -= 1; },
  rupture(s, e) { e.talion = 0; if (s.enc.boucCamp && s.enc.boucCamp.e === e) boucCampFin(s); },
  mort(s, e) { if (s.enc.boucCamp && s.enc.boucCamp.e === e) boucCampFin(s); },
};
/* --- Cocolia de l'Ombre (Monster_W1_CocoliaP1_00_IF_02_Ability, Monster_W1_CocoliaP2_00_IF_Ability) : deux boss à la suite, même barre de saison -----
 * Lances : les faiblesses de Cocolia passent sur elles ; détruite, une Lance les lui rend et lui retire SkillEX02[2] de robustesse. Robustesse de Cocolia
 * + SkillEX02[1]. Chaque Lance verrouille un allié (perdu en Rupture, repris au tour suivant) : les attaques à cible unique sont rejouées sur lui. */
const cocoVerrous = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && x.cocoLance && x.cocoCible && s.cibles().includes(x.cocoCible)).map((x) => x.cocoCible);
const cocoGele = (a) => (a.malus || []).some((m) => m.type === "gel");
function cocoVise(s, l, ...filtres) {
  for (const f of filtres) { const q = l.filter(f); if (q.length) return q[Math.floor(s.rand() * q.length)]; }
  return null;
}
function cocoVerrou(s, x) {
  if (!x.alive || x.broken || !x.invocateur || (x.cocoCible && s.cibles().includes(x.cocoCible))) return;
  const pris = s.enc.champ.filter((y) => y.alive && y !== x && y.cocoLance && y.invocateur === x.invocateur).map((y) => y.cocoCible);
  const u = cocoVise(s, s.cibles(), (a) => !cocoGele(a) && !pris.includes(a), (a) => !pris.includes(a));
  x.cocoCible = u;
  if (u) s.say(`${x.nom} verrouille ${u.name}`);
}
const COCO_LANCE = {
  debutTour(s, x) { if (x.cocoLance) cocoVerrou(s, x); },
  rupture(s, x) { if (x.cocoLance) x.cocoCible = null; },
  mort(s, x) {
    const e = x.invocateur;
    if (!x.cocoLance || !e || !e.alive || !e.coco) return;
    for (const f of x.d.faiblesses || []) e.faibles.add(f);
    cocoCompte(s, e);
    robMoins(s, e, cap(s, e, "SkillEX02").params[2]);
  },
};
const cocoLances = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && x.cocoLance);
const cocoCompte = (s, e) => varsIA(e, { SummonCount: cocoLances(s, e).length });
function cocoInvoque(s, e, cle, part) {
  const x = s.enc.invoquerCle(cle, e, cocoLances(s, e).length % 2 ? "Last" : "First");
  if (!x) return;
  x.cocoLance = true;
  x.av = (part * 10000) / x.spd;
  cocoVerrou(s, x);
}
function cocoRob(s, e) {
  e.toughMax *= 1 + cap(s, e, "SkillEX02").params[1]; // MaxStance
  e.tough = e.toughMax;
}
const cocoFrappe = (s, e, c, a, o = {}) => attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], cible: "unique", surCibles: [a], ...o });
const COCOLIA_IF = {
  debut(s, e) { if (e.coco) return; e.coco = 1; cocoRob(s, e); },
  phase(s, e) {
    const cle = (e.d.invocVar || {}).Monster_SummonID3;
    if (e.coco !== 1 || !cle) return;
    const l = vivants(s, e); // ForceKill de ses invocations et de tout son camp (Gepard)
    for (const x of l) x.cocoLance = false;
    if (l.length) tuerEnnemis(s, e, l);
    s.enc.muer(e, cle); // Monster_SummonID3, DelayRatio 0 ; la première est retirée
    e.coco = 2; e.av = 0; e.cocoTrois = false;
    cocoRob(s, e);
  },
  caps: {
    Skill02(s, e, c) {
      noterRetard(e, c);
      const l = cocoLances(s, e), inv = e.d.invocations;
      s.say(`${e.nom} : ${c.nom}`);
      for (const f of ["quantum", "light", "wind", "fire"]) e.faibles.delete(f);
      const manque = (i) => !l.some((x) => x.cle === inv[i]);
      if (manque(2)) cocoInvoque(s, e, inv[2], l.length ? 0.5 : 0.25);
      if (manque(3)) cocoInvoque(s, e, inv[3], 1);
      cocoCompte(s, e);
      return true;
    },
    Skill01(s, e, c) {
      noterRetard(e, c);
      const v = cocoVerrous(s, e), u = cocoVise(s, s.cibles(), (a) => !v.includes(a), () => true);
      if (u) cocoFrappe(s, e, c, u);
      for (const a of v) if (a.alive && e.alive && !controle(e)) cocoFrappe(s, e, c, a, { cle: "Skill01_Insert" });
      return true;
    },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const v = cocoVerrous(s, e), u = cocoVise(s, s.cibles(), (a) => !cocoGele(a) && !v.includes(a), () => true);
      const p = c.params, gel = cap(s, e, "SkillEX02").params[0]; // ExtraFrozenDamageRatio remplace Skill04[3]
      const frappe = (a, o) => { poserMalusEnnemi(s, e, a, { type: "gel", elem: "ice", controle: true, chance: p[1], tours: p[2], v: gel }); cocoFrappe(s, e, c, a, o); };
      if (u) frappe(u);
      for (const a of v) if (a.alive && e.alive && !controle(e)) frappe(a, { cle: "Skill04_Insert" });
      return true;
    },
    Skill07(s, e, c) {
      noterRetard(e, c);
      const mult = cap(s, e, "SkillEX02").params[0]; // ExtraFrozenDamageRatio remplace Skill07[0]
      let u = cocoVise(s, s.cibles(), cocoGele);
      for (let i = 0; u && u.alive && i < 8; i++) {
        const l = s.cibles().filter((a) => !a.mem), k = l.indexOf(u);
        const vois = k < 0 ? [] : [l[k - 1], l[k + 1]].filter(Boolean);
        e.verrou = u;
        attaqueEnnemie(s, e, { ...c, cle: i ? "Skill07_Insert" : c.cle, mult, adj: c.params[1], texte: "", malus: [], effets: [], cible: "diffusion" });
        e.verrou = null;
        retirerMalus(u, (m) => m.type !== "gel");
        if (!e.alive || controle(e)) break;
        u = vois.find((a) => a.alive && cocoGele(a)); // SkillP07 : rejouée sur un voisin gelé
      }
      return true;
    },
  },
};
const COCOLIA2 = {
  finTour(s, e) { if (e.iaEtat && e.iaEtat.vars.AIFlag === 3) e.cocoTrois = true; }, // OneMorePerTurn remplacé par MoreOneMorePerTurn : trois actions
  rupture(s, e) {
    e.cocoTrois = false;
    e.cocoVisee = null;
    if (!e.cocoFort) return;
    e.cocoFort = false; // BOSS_PowerUp, OnBeingBreak
    otePar(e, "Monster_W1_CocoliaP2_00_IF_BOSS_PowerUp");
    changerVit(e, -e.cocoVit);
    differer(s, () => { const l = cocoLances(s, e); for (const x of l) x.cocoLance = false; if (l.length) tuerEnnemis(s, e, l); });
    varsIA(e, { AIFlag: 1 });
  },
  caps: {
    Skill02(s, e, c) {
      noterRetard(e, c);
      const l = cocoLances(s, e), i = e.d.invocations, p = c.params;
      for (const x of l) x.cocoLance = false;
      if (l.length) tuerEnnemis(s, e, l);
      s.say(`${e.nom} : ${c.nom}`);
      cocoInvoque(s, e, i[0], p[0]); cocoInvoque(s, e, i[2], p[1]); cocoInvoque(s, e, i[3], p[0]); cocoInvoque(s, e, i[1], p[1]);
      for (const f of ["quantum", "light", "wind", "fire"]) e.faibles.delete(f);
      return true;
    },
    Skill10(s, e, c) {
      noterRetard(e, c);
      e.oneMore = false; // RemoveModifier OneMore : tour terminé
      const v = cocoVerrous(s, e);
      e.cocoVisee = cocoVise(s, s.cibles(), (a) => !v.includes(a), () => true);
      if (e.cocoVisee) s.say(`${e.nom} vise ${e.cocoVisee.name}`);
      return true;
    },
    Skill06(s, e, c) {
      noterRetard(e, c);
      const g = cap(s, e, "SkillP02").params, x2 = cap(s, e, "SkillEX02").params[0], x3 = cap(s, e, "SkillEX03").params;
      const v = cocoVerrous(s, e), u = s.cibles().includes(e.cocoVisee) ? e.cocoVisee : cocoVise(s, s.cibles(), () => true);
      e.cocoVisee = null;
      const frappe = (a, chance, o) => { cocoFrappe(s, e, c, a, { ...o, nh: [4, 1] }); if (a.alive && chance) poserMalusEnnemi(s, e, a, { type: "gel", elem: "ice", controle: true, chance, tours: g[2], v: x2 }); };
      if (u) frappe(u, g[0]);
      for (const a of v) if (a.alive && e.alive && !controle(e)) frappe(a, x3[Math.min(4, vivants(s, e).filter((x) => !x.broken).length) - 1] || 0, { cle: "Skill06_Insert" });
      return true;
    },
    Skill07(s, e, c) {
      noterRetard(e, c);
      const v = cocoVerrous(s, e), u = cocoVise(s, s.cibles(), () => true), p = c.params;
      const frappe = (a, o) => { cocoFrappe(s, e, c, a, o); if (a.alive) poserMalusEnnemi(s, e, a, { type: "empris", controle: true, chance: p[1], tours: 1, retard: p[2], sur: true, vit: 0 }); };
      if (u) frappe(u);
      for (const a of v) if (a.alive && e.alive && !controle(e)) frappe(a, { cle: "Skill07_Insert" });
      return true;
    },
    Skill11(s, e, c) {
      noterRetard(e, c);
      const mod = "Monster_W1_CocoliaP2_00_IF_BOSS_PowerUp", p = c.params;
      if (!e.cocoFort) {
        e.fx = (e.fx || []).concat([{ mod, prop: "AllDamageReduce", v: p[0], n: 1, src: e }, { mod, prop: "AllDamageTypeAddedRatio", v: p[1], n: 1, src: e }]);
        e.cocoVit = p[2] * e.vitBase;
        changerVit(e, e.cocoVit);
        e.cocoFort = true;
      }
      e.retardAction = 0;
      s.say(`${e.nom} : ${c.nom}`);
      return true;
    },
    Skill08(s, e, c) { noterRetard(e, c); e.oneMore = false; s.say(`${e.nom} : ${c.nom} (charge)`); return true; },
  },
};
/* --- Provocatrice rusée, Ombre (Monster_W2_Huanlong_00_Ability_IF, Monster_W2_HuanlongPart_00/01_Ability_IF) ---
 * Lotus noirs (Destruction, rangs 1 et 2) et blancs (Abondance, rangs 3 et 4) autour d'elle. Un Lotus éliminé lui ôte une part de ses PV max et de la
 * robustesse, lève sa Protection de robustesse, et fait monter un seul des deux bonus de l'équipe (`niv` : > 0 Abondance, DGT ; < 0 Destruction,
 * effet de Rupture ; 8 niveaux). Phase 2 : quatre Lotus par invocation, Néant leur fait lancer ensemble Condamnation éternelle. */
const HL_P2 = { mort: [0.033, 135], siphon: [0.25, 3, 1.5] }; // 8012205 et 8012215, Lotus de la phase 2 : PassiveSkill01 et Skill03
const hlServ = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e);
const hlActif = (x) => x.alive && !x.broken && !controle(x);
export const hlProtege = (e) => !!(e.hl && e.hl.protege);
export const hlFige = (e) => !!(e.invocateur && e.invocateur.hl && e.invocateur.hl.fige);
function hlCree(s, e, rang, noir, delai) {
  const cle = e.d.invocations[noir ? 1 : 0], x = s.enc.creer({ d: s.enc.cfg.ennemis[cle], cle }, true);
  Object.assign(x, { invocateur: e, hlRang: rang, hlNoir: noir, hlP2: e.phase >= 2, frais: true });
  if (x.hlP2 && difficulteOmbre(e) >= 4) { const v = 1 + cap(s, e, "SkillEX03").params[0]; x.max *= v; x.maxOrig = x.max; x.hp = x.max; }
  if (noir) { const p = cap(s, x, "PassiveSkill03").params; x.reducHorsRupture = p[0]; x.ruptureSpeciale = { vuln: p[1], retard: p[2], pvMax: 0 }; } // Sauvegarde
  x.av = (delai * 10000) / x.spd;
  const l = s.enc.champ, i = l.indexOf(e);
  l.splice(rang === 1 ? 0 : rang === 2 ? i : rang === 3 ? i + 1 : l.length, 0, x);
  s.enc.aFrais = true;
  return x;
}
function hlVide(s, e) { // ForceKill, OnDeathrattle retiré
  for (const x of hlServ(s, e)) {
    x.alive = false; x.hp = 0;
    for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k];
  }
  s.enc.champ = s.enc.champ.filter((x) => x.alive || x.invocateur !== e);
}
function hlNiveau(s, e) {
  const n = e.hl.niv, plus = Math.max(0, n) * cap(s, e, "PassiveSkill03").params[0], rupt = Math.max(0, -n) * cap(s, e, "PassiveSkill02").params[0];
  for (const a of [...s.allies, ...s.extra]) {
    const o = a.hlNiv || [0, 0];
    a.dmg = (a.dmg || 0) + plus - o[0]; a.be = (a.be || 0) + rupt - o[1];
    a.hlNiv = [plus, rupt];
  }
}
const hlSiphon = (s, e, a, [part, tours, chance]) => effetSurAllie(s, e, a, { op: "stat", mod: "MCommon_BlackBlood", prop: "DirtyHPRatio", v: part, tours, chance });
const hlEnergie = (s, e, a, v) => effetSurAllie(s, e, a, { op: "energie", fixedaddvalue: v });
const hlSigne = (s, x) => { // marqué par Néant : le personnage de même rang, sinon un au hasard
  const l = s.allies.filter((a) => a.alive && !a.parti && !a.mem);
  return l[x.hlRang - 1] || (l.length ? s.choice(l) : null);
};
const HUANLONG = {
  debut(s, e) { if (!e.hl) { e.hl = { niv: 0, om: 3, invP1: 0, invP2: 0, protege: false, fige: false }; e.av = 0; } },
  debutTour(s, e) { e.hl.fige = false; e.hlTrois = e.hl.om === 3; hlNiveau(s, e); },
  tourAllie(s, e) { hlNiveau(s, e); },
  mort(s, e) { hlVide(s, e); },
  phase(s, e) {
    hlVide(s, e);
    Object.assign(e.hl, { protege: false, fige: false });
    varsIA(e, { AIFlag: 0 });
  },
  rupture(s, e) {
    const h = e.hl;
    for (const x of hlServ(s, e)) { varsIA(x, { PartDecisionFlag: 1 }); x.hlSigne = null; if (!x.broken) s.enc.casser(x, null, null, true); }
    h.fige = true; // MuteSpeed et LockActionDelayChange jusqu'à sa prochaine action
    if (e.phase >= 2) { h.om = h.invP2 === 0 ? 2 : 3; varsIA(e, { AIFlag: 0 }); }
  },
  caps: {
    Skill02(s, e, c) { noterRetard(e, c); hlFrappe(s, e, c, { cible: "tous" }); e.hl.om = 2; return true; },
    Skill03(s, e, c) {
      noterRetard(e, c);
      const t = hlFrappe(s, e, c, { cible: "unique" }) || [];
      for (const a of t) if (a.alive) {
        a.av += (c.params[1] * 10000) / a.spd;
        for (const x of hlServ(s, e)) if (!x.hlNoir && hlActif(x)) hlEnergie(s, e, a, -c.params[2]);
      }
      return true;
    },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const t = hlFrappe(s, e, c, { cible: "unique" }) || [];
      for (const a of t) if (a.alive) {
        a.av += (c.params[1] * 10000) / a.spd;
        for (const x of hlServ(s, e)) if (x.hlNoir && hlActif(x)) hlSiphon(s, e, a, c.params.slice(2));
      }
      return true;
    },
    // Les deux Chutes d'étoile ont leurs éléments et leurs multiplicateurs croisés dans le fichier du jeu : Skill06 foudre à Skill07[0], Skill07 vent à Skill06[0].
    Skill06(s, e, c) { noterRetard(e, c); hlFrappe(s, e, c, { cible: "tous", elem: "light", mult: cap(s, e, "Skill07").params[0] }); return true; },
    Skill07(s, e, c) { noterRetard(e, c); hlFrappe(s, e, c, { cible: "tous", elem: "wind", mult: cap(s, e, "Skill06").params[0] }); return true; },
    Skill08(s, e, c) {
      noterRetard(e, c);
      const h = e.hl, p = cap(s, e, "PassiveSkill04").params, l = hlServ(s, e), delai = { 1: p[3], 2: p[2], 3: p[0], 4: p[1] };
      if (l.length < 4) h.protege = true;
      if (h.invP1 > 0 && difficulteOmbre(e) >= 3) for (const x of l) { // SkillEX03 : les Lotus restants sont soignés, purifiés et retrouvent leur robustesse
        x.hp = Math.min(x.max, x.hp + cap(s, e, "SkillEX03").params[1] * x.max);
        hlPurifie(s, x);
      }
      for (const r of h.invP1 === 0 ? [2, 3] : [2, 1, 3, 4]) if (!l.some((x) => x.hlRang === r)) hlCree(s, e, r, r <= 2, delai[r]);
      h.invP1 += 1;
      s.say(`${e.nom} : ${c.nom} (${hlServ(s, e).length} Lotus)`);
      return true;
    },
    Skill11(s, e, c) {
      noterRetard(e, c);
      const h = e.hl, p = cap(s, e, "PassiveSkill05").params;
      hlVide(s, e);
      const blanc = h.invP2 === 1 ? h.niv >= 0 : h.niv < 0;
      const premiere = h.invP2 === 0, noir = (r) => (premiere ? r <= 2 : !blanc);
      h.invP2 = (h.invP2 + 1) % 3;
      for (const [i, r] of [2, 1, 3, 4].entries()) hlCree(s, e, r, noir(r), p[i]);
      varsIA(e, { SummonTimes: h.invP2 });
      h.protege = true;
      s.say(`${e.nom} : ${c.nom} (${hlServ(s, e).map((x) => (x.hlNoir ? "Destruction" : "Abondance")).join(", ")})`);
      return true;
    },
    Skill12(s, e, c) {
      noterRetard(e, c);
      for (const a of hlFrappe(s, e, c, { cible: "tous" }) || []) if (a.alive) a.av += (c.params[1] * 10000) / a.spd;
      const l = s.allies.filter((a) => a.alive && !a.parti && !a.mem);
      for (const x of hlServ(s, e)) {
        const a = l[4 - x.hlRang];
        if (!a || !a.alive || !hlActif(x)) continue;
        if (x.hlNoir) hlSiphon(s, e, a, cap(s, e, "Skill04").params.slice(2)); else hlEnergie(s, e, a, -c.params[2]);
      }
      return true;
    },
    Skill13(s, e, c) {
      noterRetard(e, c);
      for (const x of hlServ(s, e)) {
        x.hlSigne = hlActif(x) ? hlSigne(s, x) : null;
        x.av = (c.params[0] * 10000) / x.spd;
        varsIA(x, { PartDecisionFlag: 2 });
      }
      e.hl.om = 2;
      s.say(`${e.nom} : ${c.nom} (${hlServ(s, e).filter((x) => x.hlSigne).length} Lotus prêts)`);
      return true;
    },
  },
};
const hlFrappe = (s, e, c, o) => attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], ...o });
function hlPurifie(s, x) {
  for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k];
  x.fx = (x.fx || []).filter((f) => !f.malus);
  x.gel = 0; x.prison = 0;
  x.broken = false; x.tough = x.toughMax;
}
/** Condamnation éternelle (Skill04 du premier Lotus à jouer, Skill14 de la Provocatrice) : chaque Lotus prêt frappe son personnage, puis tous disparaissent. */
function hlCondamne(s, e) {
  const c = cap(s, e, "Skill14"), l = hlServ(s, e), prets = l.filter((x) => x.hlSigne && hlActif(x)), n = l.filter((x) => !x.broken).length;
  s.say(`${e.nom} : ${c.nom} (${prets.length} Lotus)`);
  if (prets.length && n) hlFrappe(s, e, c, { params: [c.params[n - 1]], mult: c.params[n - 1], elem: "imag", cible: "tous", plan: (frappe) => { for (const x of prets) if (x.hlSigne && x.hlSigne.alive) frappe(x.hlSigne); } });
  hlVide(s, e);
  varsIA(e, { AIFlag: 4 });
  e.av = 0;
  e.hl.om = e.hl.invP2 === 0 ? 2 : 3;
}
/** Tour d'un Lotus (Monster_W2_HuanlongPart_00_IF_AI, Monster_W2_HuanlongPart_01_AI). */
export function hlTour(s, x) {
  const e = x.invocateur;
  if (x.iaEtat && x.iaEtat.vars.PartDecisionFlag === 2) {
    if (e.broken || controle(e)) return; // Skill02 : attend
    hlCondamne(s, e);
    return;
  }
  const l = s.cibles().filter((a) => a.alive);
  if (!l.length) return;
  const a = s.cibleBoss(l);
  s.say(`${x.nom} : ${a.name}`);
  if (x.hlNoir) hlSiphon(s, x, a, x.hlP2 ? HL_P2.siphon : cap(s, x, "Skill03").params);
  else hlEnergie(s, x, a, -cap(s, x, "Skill01").params[0]);
}
const HL_LOTUS = {
  rupture(s, x) { x.hlSigne = null; const p3 = !x.hlNoir && cap(s, x, "PassiveSkill03"); if (p3) x.av += (p3.params[0] * 10000) / x.spd; },
  mort(s, x) {
    const e = x.invocateur;
    if (!e || !e.hl) return;
    differer(s, () => {
      if (!e.alive || s.enc.fini) return;
      const p = cap(s, x, "PassiveSkill01").params, [part, rob] = x.hlP2 ? HL_P2.mort : p, h = e.hl;
      if (x.hlNoir) for (const a of [...s.allies, ...s.extra]) { // DispelStatus et soin de toute l'équipe
        if (!a.alive || a.parti || !(a.max > 0)) continue;
        if (a.malus) retirerMalus(a, (m) => m.dissipable === false);
        s.heal(a, p[2] * a.max);
      } else for (const a of s.allies) if (a.alive && !a.parti) hlEnergie(s, x, a, p[2]);
      h.protege = false;
      if (h.niv === 0 || (h.niv > 0) !== x.hlNoir) h.niv = Math.max(-cap(s, e, "PassiveSkill02").params[1], Math.min(cap(s, e, "PassiveSkill03").params[1], h.niv + (x.hlNoir ? -1 : 1)));
      hlNiveau(s, e);
      if (e.phase >= 2 && !hlServ(s, e).length && e.iaEtat && e.iaEtat.vars.AIFlag === 4) h.om = 3;
      s.say(`${x.nom} éliminé : ${e.nom} perd ${Math.round(part * 100 * 10) / 10} % de ses PV max (bonus ${h.niv})`);
      s.enc.blesser(e, part * e.max, false, true, false, true);
      if (e.alive && !e.broken) robMoins(s, e, rob);
    });
  },
};
/* --- Asat Pramad, Seigneur du Samvartasthâyi (Monster_W5_AsatPramad_00_Ability) ---
 * Phases 1 et 2 : un seul corps, deux actions par tour. Phase 3 : trois visages à PV partagés ; seul Décadence est ciblable et joue l'IA ;
 * Formation agit par l'événement 20050 (Scuds, puis leur explosion) et Existence par l'événement 20051 (dés).
 * Événements : 20045 « Entrée en scène » (VIT 115), 20046 « Que le spectacle commence » (VIT 95), 20050 (VIT 120), 20051 (VIT 140). */
const asatJeton = (s, e, nom, vit, delai, agir) => {
  const j = { jeton: true, asat: e, nom, spd: vit, vit0: vit, av: (delai * 10000) / vit, actif: () => e.alive && !e.aTerre };
  j.agir = () => agir(j);
  (s.enc.jetons ||= []).push(j);
  return j;
};
const asatVite = (j, part) => changerVit(j, j.vit0 * (1 + part) - j.spd);
function asatRenforts(s, e) { // BattleEventAbility_…_SummonMonster : 4 invocations tant que le camp a moins de 5 unités (les trois visages comptent)
  const pris = e.phase >= 3 ? 2 : 0;
  for (let i = 0; i < 4 && vivants(s).length + pris < 5; i++) {
    const x = s.enc.invoquerCle((e.d.invocations || [])[0], e);
    if (!x) return;
    const l = s.enc.champ, k = l.indexOf(e);
    if (k === 0) { l.pop(); l.unshift(x); } else { l.pop(); l.splice(l.indexOf(e) + 1, 0, x); }
  }
}
/** Siphon du prana (DirtyBlood) : [1] des PV max bloqués par cumul, [2] cumuls au plus, sauf sous bouclier. */
function asatSiphon(s, e) {
  const p = cap(s, e, "Skill03").params;
  for (const a of s.cibles()) {
    if (!a.alive || (a.shield || 0) > 0 || s.boucEq > 0) continue;
    let m = (a.malus ||= []).find((x) => x.type === "siphonPrana");
    if (!m) a.malus.push(m = { type: "siphonPrana", nom: "Siphon du prana", dissipable: true, n: 0, src: e });
    m.n = Math.min(p[2], m.n + 1);
    m.sale = p[1] * m.n;
    a.hp = Math.min(a.hp, Math.max(1, a.max * (1 - m.sale)));
  }
}
const asatReverb = (s, e, a, chance) => {
  if (!a || !a.alive || a.mem || !a.spd || (a.malus || []).some((m) => m.type === "forteReverb")) return;
  poserMalusEnnemi(s, e, a, { type: "forteReverb", elem: "phys", controle: true, chance, tours: 1, v: 0, retard: 0 });
};
const asatCoup = (s, e, o) => attaqueEnnemie(s, e, { cle: "", nom: "", elem: "quantum", cible: "tous", params: [], energie: 0, texte: "", malus: [], effets: [], ...o }) || [];
function asatPose(s, e) { // 4 cumuls de Scud : d'abord un par personnage qui n'en a pas, puis au hasard
  for (let i = 0; i < 4; i++) {
    const l = s.allies.filter((a) => a.alive && !a.parti);
    if (!l.length) return;
    const sans = l.filter((a) => !a.scud), a = s.choice(sans.length ? sans : l);
    a.scud = Math.min(4, (a.scud || 0) + 1);
  }
  e.asat.charge = true;
}
function asatExplose(s, e) { // chaque cumul restant : Siphon du prana, puis Skill04[0] à toute l'équipe
  const c = cap(s, e, "Skill04");
  for (const a of [...s.allies]) {
    const n = a.scud || 0;
    a.scud = 0;
    for (let i = 0; i < n && s.allies.some((x) => x.alive); i++) { asatSiphon(s, e); asatCoup(s, e, { nom: c.nom, cle: "Skill04", params: c.params, energie: c.energie }); }
  }
  e.asat.charge = false;
}
/** Scud lancé par son porteur (auto-combat : PV les plus bas de l'équipe, bouclier compris, au-dessus de 55 % ; porteur libre de ses actes). */
export function asatScuds(s) {
  const e = s.enc.asat;
  if (!e || !e.alive) return;
  for (let k = 0; k < 16; k++) {
    if (Math.min(...s.cibles().map((a) => (a.hp + (a.shield || 0)) / a.max)) <= 0.55) return;
    const a = s.allies.find((x) => x.alive && !x.parti && x.scud > 0 && !controle(x));
    if (!a) return;
    const p = cap(s, e, "Skill03").params, ac = s.acteur;
    s.acteur = null;
    a.scud -= 1;
    s.say(`${a.name} : Scud`);
    asatSiphon(s, e);
    asatCoup(s, e, { nom: "Scud", params: [p[0]] });
    asatReverb(s, e, a, p[3]);
    s.acteur = ac;
  }
}
/** Duel des destinées convergentes, variante de l'Arbitrage : deux jeux de trois dés en alternance ; l'auto-combat garde le dé au poids le plus haut. */
function asatDes(s, e) {
  const o = e.asat, joie = s.allies.some((a) => a.alive && a.voie === "Allégresse") || !!s.aha;
  const jeu = o.jeu === 0 ? [["aha", joie ? 20 : 10], ["barriere", 11], ["degats", 13]] : [["faible", 9], ["bouclier", 7], ["degats", 13]];
  o.jeu = 1 - o.jeu;
  const pris = jeu.reduce((x, y) => (y[1] > x[1] ? y : x))[0];
  s.say(`${e.nom} : Duel des destinées convergentes (${{ aha: "Moment d'Aha", degats: "DGT aux ennemis" }[pris]})`);
  if (pris === "aha") s.enc.asatAha();
  else for (const x of vivants(s)) { // 700029 : [0] des PV max en DGT de base non mortels, Forte réverbération sur deux Comédiologues
    s.enc.blesser(x, Math.min(0.025 * x.max, Math.max(0, x.hp - 1)), true, true);
    if (x !== e && x.alive) x.secoue = true;
  }
  for (const [d] of jeu) {
    if (d === pris) continue;
    if (d === "aha") { if (o.ultra) o.ultra.av = 0; }
    else if (d === "barriere") for (const x of vivants(s)) x.barrAsat = true;
    else if (d === "bouclier") for (const x of vivants(s)) x.bouclierSt = 0.05 * x.max;
    else if (d === "faible") for (const a of s.cibles()) effetSurAllie(s, e, a, { op: "stat", mod: "MMonster_W5_AsatPramad_00_Debuff_23_Modifier", prop: "FatigueRatio", v: 0.3, tours: 2 });
    else { // 700030 : 300 % de l'ATQ en feu à tous, puis Forte réverbération (90 %) sur chacun
      asatCoup(s, e, { nom: "Infliction de DGT", elem: "fire", params: [3] });
      for (const a of s.cibles()) asatReverb(s, e, a, 0.9);
    }
  }
}
function asatUltra(s, e) { // 20046 : la Rupture et les contrôles sont levés, puis Skill07 (phase 2) ou Skill08 (phase 3)
  if (e.broken) { e.broken = false; e.tough = e.toughMax; }
  e.gel = 0; e.secoue = false;
  const c = cap(s, e, e.phase >= 3 ? "Skill08" : "Skill07");
  asatCoup(s, e, { nom: c.nom, cle: c.cle, params: c.params, energie: c.energie });
}
/** Fin de l'Entaille du néant (RestartPhase3AfterBE) : délais des quatre événements. */
export function asatReleve(s, e) {
  const o = e.asat;
  for (const [j, d] of [[o.renforts, 0], [o.ultra, 1], [o.formation, 0.5], [o.existence, 1]]) if (j) j.av = (d * 10000) / j.spd;
}
const ASAT = {
  debut(s, e) {
    if (e.asat) return;
    e.asat = { jeu: 0, charge: false };
    s.enc.asat = e;
    e.asat.renforts = asatJeton(s, e, "Entrée en scène", 115, 0, () => asatRenforts(s, e));
    varsIA(e, { AIFlag: 20 });
  },
  rupture(s, e) { if (e.phase < 3 && e.asat.charge) { e.asat.charge = false; for (const a of s.allies) a.scud = 0; } },
  phase(s, e) {
    const o = e.asat, p4 = cap(s, e, "SkillP04").params;
    if (e.phase === 2) {
      asatVite(o.renforts, p4[2]);
      o.ultra = asatJeton(s, e, "Que le spectacle commence", 95, 1, () => asatUltra(s, e));
      differer(s, () => { if (e.alive) asatDes(s, e); }); // Skill05 insérée
    } else {
      for (const x of vivants(s, e)) if (x.invocateur === e) { x.alive = false; x.hp = 0; for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k]; }
      s.enc.champ = s.enc.champ.filter((x) => x.alive || x.invocateur !== e);
      changerVit(e, cap(s, e, "SkillP01").params[5] * e.vitBase);
      asatVite(o.renforts, p4[3]);
      asatVite(o.ultra, cap(s, e, "Skill08").params[1]);
      o.ultra.av = 10000 / o.ultra.spd;
      o.formation = asatJeton(s, e, "Formation", 120, 1, () => { if (o.charge) asatExplose(s, e); else asatPose(s, e); });
      o.existence = asatJeton(s, e, "Existence", 140, 0.5, () => asatDes(s, e));
    }
    o.renforts.av = 0;
    e.av = 0;
    if (e.iaEtat) e.iaEtat.phaseVue = e.phase;
    varsIA(e, { AIFlag: 1 });
  },
  mort(s, e) { s.enc.jetons = (s.enc.jetons || []).filter((j) => j.asat !== e); for (const a of s.allies) a.scud = 0; },
  caps: {
    Skill03(s, e, c) { noterRetard(e, c); s.say(`${e.nom} : ${c.nom}`); asatPose(s, e); return true; },
    Skill04(s, e, c) { noterRetard(e, c); s.say(`${e.nom} : ${c.nom} (${s.allies.reduce((n, a) => n + (a.scud || 0), 0)} Scuds)`); asatExplose(s, e); return true; },
    Skill05(s, e, c) { noterRetard(e, c); asatDes(s, e); return true; },
    Skill06(s, e, c) { noterRetard(e, c); attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [] }); asatReverb(s, e, s.choice(s.cibles()), c.params[1]); return true; },
  },
};
/* --- Avatar du ciel radiant et sublime, roi de l'Arbitrage (Monster_W4_DawnsEye_00/01_Ability, DawnsEyePart_00/01/03_Ability) ---
 * Phase 1, Soleil : Température (40 au départ, +1 au début du tour de chaque unité) ; elle augmente les DGT de l'équipe et la brûle à chaque tour.
 * Phase 2, Orage : cumuls de Nuage orageux, à saisir pendant la charge (tous saisis : Rupture immédiate).
 * Phase 3, Marée noire : DGT fixes selon le taux de synchronisation, Putréfaction (PV max bloqués), Corrosion des marées au lieu de la mort,
 * et Arc-en-ciel de la guérison (événement 60037, VIT 120) qui relève l'équipe.
 * Les pièces (`oeRole` "piece") n'agissent pas ; tous leurs DGT passent au boss ; à 0 PV elles redeviennent inciblables jusqu'à être guéries. */
const oeServ = (s, e, role) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && (!role || x.oeRole === role));
const oeEcart = (e) => Math.max(10, e.oe.temp - e.oe.temp0 + 10); // DamageAddHeat
export const oeProtege = (e) => !!(e.oe && e.oe.bloc);
export const oeFige = (e) => e.oeRole === "piece" || !!e.oeFige;
function oeUnite(s, e, cle, role, cote, delai) {
  const d0 = s.enc.cfg.ennemis[cle];
  // Pièces de la phase 3 (4012092 et 4012093) : PV de base 1674 au lieu de 1116, robustesse 360, faibles au quantique, au physique et à l'imaginaire.
  const d = role === "piece" && e.phase >= 3 ? { ...d0, pv: d0.pv * 1.5, robustesse: 120, faiblesses: ["phys", "quantum", "imag"], res: { fire: 0.2, ice: 0.2, light: 0.2, wind: 0.2 }, nom: cote === "droite" ? "Os ethmoïde languide" : "Os lacrymal séché" } : d0;
  const x = s.enc.creer({ d, cle }, true);
  Object.assign(x, { invocateur: e, oeRole: role, oeCote: cote, frais: true, propre: OE_SERV });
  if (role === "piece") { x.av = Infinity; x.intouchable = true; } else x.av = (delai * 10000) / x.spd;
  const l = s.enc.champ, i = l.indexOf(e), g = e.phase >= 3 ? cote === "droite" : cote === "gauche"; // phase 3 : décalages inversés
  l.splice(role === "piece" ? (g ? i : i + 1) : cote === "gauche" ? 0 : l.length, 0, x);
  s.enc.aFrais = true;
  return x;
}
function oeVide(s, e) {
  for (const x of oeServ(s, e)) {
    x.alive = false; x.hp = 0;
    for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k];
  }
  s.enc.champ = s.enc.champ.filter((x) => x.alive || x.invocateur !== e);
}
function oeCorbeaux(s, e, g, d) {
  for (const [cote, delai] of [["gauche", g], ["droite", d]]) if (!oeServ(s, e, "corbeau").some((x) => x.oeCote === cote)) oeUnite(s, e, e.d.invocations[2], "corbeau", cote, delai);
}
const oePieces = (s, e) => { for (const cote of ["gauche", "droite"]) oeUnite(s, e, e.d.invocations[cote === "gauche" ? 1 : 0], "piece", cote); };
/** « Guérit » : la pièce redevient ciblable, sort de Rupture. */
function oeGuerit(s, e, ...cotes) {
  for (const x of oeServ(s, e, "piece")) if (cotes.includes(x.oeCote)) { x.intouchable = false; if (x.broken) { x.broken = false; x.tough = x.toughMax; } }
}
function oeMeteo(s, e) {
  const v = e.oe.meteo === "soleil" ? cap(s, e, "SkillP04").params[2] * oeEcart(e) : 0;
  for (const a of [...s.allies, ...s.extra]) { a.dmg = (a.dmg || 0) + v - (a.oeDmg || 0); a.oeDmg = v; }
}
const oeTemp = (s, e, dv) => { e.oe.temp = Math.max(0, Math.min(999, e.oe.temp + dv)); oeMeteo(s, e); };
/** Début du tour d'une unité (Burn, puis HeatAddPerAct). */
export function oeTourUnite(s, u) {
  const e = s.enc.oeil;
  if (!e || !e.alive || e.oe.meteo !== "soleil") return;
  const allie = !(u.d && u.invocateur !== undefined) && u !== e && !u.jeton && !s.enc.champ.includes(u);
  if (allie && u.alive && u.hp > 0 && u.max > 1) {
    const df = dfEff(u), v = cap(s, e, "SkillP04").params[0] * oeEcart(e) * e.atq * (1 - df / (df + 200 + 10 * e.niv)) * (1 - ((u.resElem && u.resElem.fire) || 0)) * s.reducSubie(u, "ennemi");
    s.lose(u, Math.min(v, Math.max(0, (u.shield || 0) + u.hp - 1)));
  }
  oeTemp(s, e, cap(s, e, "SkillP04").params[1]);
}
/** Pertes de PV max du boss dues aux Nuages orageux (FormulaType ByMaxHP, DGT de base). */
const oeFoudre = (s, e, n) => { if (n > 0 && e.alive) { s.say(`${e.nom} : ${n} Nuage(s) orageux le frappent`); s.enc.blesser(e, cap(s, e, "SkillP02").params[1] * n * e.max, true, true); } };
function oeSaisis(s, e, n) { // cumuls pris par l'équipe pendant l'Ionisation
  const o = e.oe, v = Math.min(n, o.sombre);
  o.clair += v; o.sombre -= v;
  if (o.sombre <= 0 && o.ion) differer(s, () => { if (e.alive && o.ion && !e.broken) { s.say(`${e.nom} : tous les Nuages orageux sont saisis`); s.enc.casser(e, null, null, true); } });
}
function oeChute(s, e, x) { // une pièce ou un Corbeau subit un coup fatal
  const o = e.oe, p = cap(s, e, "SkillP01").params, n = cap(s, e, "SkillP02").params[4];
  if (o.meteo === "soleil") oeTemp(s, e, -Math.max(p[2] * o.temp, p[3]));
  else if (o.meteo === "orage") {
    if (o.ion) oeSaisis(s, e, n);
    else if (o.sombre >= 1) { const v = Math.min(o.sombre, n); o.sombre -= v; oeFoudre(s, e, v); }
  } else oeSync(s, e, -cap(s, e, "SkillP09").params[3]);
  if (e.alive && !e.broken && (e.phase < 3 || x.oeRole === "piece")) robMoins(s, e, e.phase >= 3 ? cap(s, e, "SkillP06").params[2] : p[5]);
}
/** DGT reçus par une pièce ou un Corbeau : le boss perd autant de PV, surplus compris (Dawnseye_Peakbattle, OnHPOverflow). */
export function oeSubi(enc, x, d) {
  const e = x.invocateur, s = enc.s;
  x.hp = Math.max(0, x.hp - d);
  if (e && e.alive) enc.blesser(e, d, true, true);
  if (!(x.hp <= 0) || x.oeTombe) return;
  x.oeTombe = true;
  differer(s, () => {
    x.oeTombe = false;
    if (!x.alive || !e.alive) return;
    if (x.oeRole === "corbeau") { oeLibere(s, x); x.alive = false; x.hp = 0; for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k]; s.say(`${x.nom} vaincu`); s.enc.champ = s.enc.champ.filter((y) => y !== x); }
    else { // DispelStatus, PartBlock, PV au maximum
      x.hp = x.max; x.intouchable = true; x.fx = [];
      for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k];
      s.say(`${x.nom} : hors d'atteinte`);
    }
    oeChute(s, e, x);
  });
}
function oeLibere(s, x) { // WeatherEnhanced retiré : Rupture ou mort du Corbeau
  const e = x.invocateur;
  if (!x.oeFige) return;
  x.oeFige = false; x.av = 10000 / x.spd;
  e.oe.bloc = oeServ(s, e, "corbeau").some((y) => y.oeFige);
  const p = cap(s, x, "Skill02").params;
  if (e.oe.meteo === "soleil") oeTemp(s, e, -p[4]);
  else if (e.oe.meteo === "orage" && e.oe.sombre >= 1) { e.oe.sombre = Math.max(0, e.oe.sombre - p[3]); if (!e.oe.sombre && e.oe.ion) oeSaisis(s, e, 0); }
}
const OE_SERV = { rupture(s, x) { if (x.oeRole === "corbeau") oeLibere(s, x); } };
/** Tour d'un Corbeau d'orage diurne (Monster_W4_DawnsEyePart_00_AI). */
export function oeTour(s, x) {
  if (oeFige(x)) return; // pièces et Corbeau renforcé : jauge figée, aucune action (tour forcé par Khaslana compris)
  const e = x.invocateur, o = e.oe;
  if (o.meteo === "orage" && !o.ion) { const c = cap(s, x, "Skill01"); attaqueEnnemie(s, x, { ...c, texte: "", malus: [], effets: [], cible: "unique" }); return; }
  if (o.meteo === "soleil") oeTemp(s, e, cap(s, x, "Skill02").params[1]); else o.sombre += cap(s, x, "Skill02").params[0];
  x.oeFige = true; o.bloc = true;
  s.say(`${x.nom} : ${o.meteo === "soleil" ? `Température ${Math.round(o.temp)}` : `${o.sombre} Nuages orageux`}`);
}
/** Attaque de l'équipe terminée : unités touchées. */
function oeAttaque(s, a, touches) {
  const e = s.enc.oeil;
  if (!e || !e.alive || !touches) return;
  const l = [...touches].filter((x) => x.alive && !x.intouchable && (x === e || x.invocateur === e)), o = e.oe;
  if (!l.length) return;
  if (o.meteo === "soleil" && o.helium > 0) { const p = cap(s, e, "Skill04P1").params; o.helium = Math.max(p[3], Math.min(p[0], o.helium - l.length * p[1])); }
  else if (o.meteo === "orage" && o.ion) oeSaisis(s, e, l.length);
  else if (o.meteo === "maree") { // DGT réels, non mortels
    const v = o.sync * cap(s, e, "SkillP09").params[4] * e.max;
    for (const x of l) s.enc.blesser(x, Math.min(v, Math.max(0, x.hp - 1)), true, true);
  }
}
const oeSync = (s, e, dv) => { const p = cap(s, e, "SkillP09").params; e.oe.sync = Math.max(p[0], Math.min(p[1], e.oe.sync + dv)); };
function oePutrefie(s, a, v) { // DirtyHPDelta : PV max bloqués d'un montant fixe, cumulable, non dissipable
  let m = (a.malus ||= []).find((x) => x.type === "putrefaction");
  if (!m) a.malus.push(m = { type: "putrefaction", nom: "Putréfaction", dissipable: false, total: 0 });
  m.total += v;
  oePlafond(a);
}
function oePlafond(a) {
  const m = a.malus && a.malus.find((x) => x.type === "putrefaction");
  if (!m) return;
  m.sale = Math.min(0.99, m.total / a.max);
  a.hp = Math.min(a.hp, Math.max(1, a.max * (1 - m.sale)));
}
/** Coup fatal en phase 3 : Corrosion des marées (1 PV, inciblable, ne joue plus, jauge figée). */
export function oeCorrode(s, a) {
  const e = s.enc && s.enc.oeil;
  if (!e || !e.alive || e.oe.meteo !== "maree" || a.mem) return false;
  a.hp = 1;
  if (!a.noye) {
    a.noye = { av: a.av };
    s.say(`${a.name} : Corrosion des marées`);
    if (!s.allies.some((x) => x.alive && !x.parti && !x.noye)) { s.say("Toute l'équipe est en Corrosion des marées : combat perdu"); for (const x of s.allies) x.alive = false; }
  }
  return true;
}
function oeArc(s, e) { // Avatar_MissionBattleEvent60037_Skill03 : 1,95 × ATQ du boss
  const roi = s.enc.roi, v = 1.95 * e.atq, pv = v * (1 + (roi === "vitalite" ? 0.6 : 0));
  s.say("Arc-en-ciel de la guérison");
  for (const a of [...s.allies, ...s.extra]) {
    if (!a.alive || a.parti || !(a.max > 1)) continue;
    if (a.noye) { a.av = a.noye.av; a.noye = null; }
    const r = a.hp / a.max;
    a.max += pv; a.hp = r * a.max;
    if (roi === "surtension") a.atk += 2000;
    if (roi === "traversee" && a.spd) changerVit(a, 0.3 * (a.vitBase || 0));
    oePlafond(a);
    s.heal(a, v, null);
  }
}
const OE_J = (s, e) => {
  const p7 = cap(s, e, "SkillP07").params, p9 = cap(s, e, "SkillP09").params;
  const maree = { jeton: true, oe: e, nom: "Marée noire", spd: p7[4], av: (p7[3] * 10000) / p7[4], actif: () => e.alive };
  maree.agir = () => { s.say(`Marée noire : Putréfaction (synchronisation ${Math.round(e.oe.sync * 10) / 10})`); for (const a of [...s.allies, ...s.extra]) if (a.alive && !a.parti && a.max > 1) oePutrefie(s, a, p7[1] * e.atq); oeSync(s, e, p9[2]); };
  const arc = { jeton: true, oe: e, nom: "Arc-en-ciel de la guérison", spd: 120, av: 10000 / 120, actif: () => e.alive };
  arc.agir = () => oeArc(s, e);
  e.oe.arc = arc;
  (s.enc.jetons ||= []).push(maree, arc);
};
/** OnListenAfterSkillUse : toute capacité utilisée avance l'Arc-en-ciel de 3 % de jauge. */
const oeUse = (e) => { const j = e.oe.arc; if (j) j.av = Math.max(0, j.av - (0.03 * 10000) / j.spd); };
const oeFrappe = (s, e, c, o) => { const t = attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], ...o }) || []; oeUse(e); return t; };
const oeNuages = (e, n) => { e.oe.sombre += n; };
/** Trois mille lieues sous les flammes, Foudre au loin : 6 frappes, de gauche à droite puis au hasard. */
const oeSix = (s, e, c, mult) => oeFrappe(s, e, c, { mult, cible: "tous", plan: (f) => {
  const l = s.cibles().filter((a) => a.alive), vus = new Set();
  for (let i = 0; i < 6; i++) { const a = l.find((x) => x.alive && !vus.has(x)) || s.choice(l.filter((x) => x.alive)); if (!a) return; vus.add(a); f(a); }
} });
const OEIL = {
  debut(s, e) {
    if (e.oe) return;
    const p = cap(s, e, "SkillP05").params;
    e.oe = { meteo: "soleil", temp0: p[1], temp: p[1], helium: 0, sombre: 0, clair: 0, ion: false, bloc: false, sync: 0, un: false };
    s.enc.oeil = e;
    oePieces(s, e);
    const d = cap(s, e, "SkillP03").params;
    oeCorbeaux(s, e, d[0], d[1]);
    oeMeteo(s, e);
  },
  debutTour(s, e) { for (const x of oeServ(s, e, "piece")) if (x.broken && !e.broken && x.oeBrise) { x.broken = false; x.tough = x.toughMax; x.oeBrise = false; } },
  finTour(s, e) { if (e.oe.meteo === "maree") oeSync(s, e, cap(s, e, "SkillP09").params[2]); },
  action(s, e) { oeUse(e); },
  phase(s, e) {
    const o = e.oe;
    oeVide(s, e);
    Object.assign(o, { helium: 0, sombre: 0, clair: 0, ion: false, bloc: false, un: false, meteo: e.phase === 2 ? "orage" : "maree" });
    oeMeteo(s, e);
    oePieces(s, e);
    if (e.phase === 2) { const d = cap(s, e, "SkillP03").params; oeCorbeaux(s, e, d[0], d[1]); } else { o.sync = cap(s, e, "SkillP09").params[0]; OE_J(s, e); }
    if (e.iaEtat) e.iaEtat.phaseVue = e.phase;
    varsIA(e, { AIFlag: 1 });
  },
  rupture(s, e) {
    const o = e.oe;
    o.helium = 0; o.un = false;
    for (const x of oeServ(s, e, "piece")) { x.intouchable = false; x.oeBrise = true; }
    if (o.ion) { // RainChargeBreak
      const n = o.clair + o.sombre;
      Object.assign(o, { ion: false, clair: 0, sombre: 0 });
      differer(s, () => oeFoudre(s, e, n));
    }
    varsIA(e, { AIFlag: e.phase >= 3 ? 3 : 1 });
  },
  mort(s, e) {
    e.oe.meteo = ""; oeMeteo(s, e); oeVide(s, e);
    s.enc.jetons = (s.enc.jetons || []).filter((j) => j.oe !== e);
  },
  caps: {
    Skill01P1(s, e, c) { noterRetard(e, c); oeTemp(s, e, c.params[2]); oeSix(s, e, c, c.params[0] + c.params[1] * oeEcart(e)); oeGuerit(s, e, "gauche"); return true; },
    Skill02P1(s, e, c) { noterRetard(e, c); oeTemp(s, e, c.params[2]); oeFrappe(s, e, c, { cible: "tous", mult: c.params[0] + c.params[1] * oeEcart(e) }); oeGuerit(s, e, "droite"); return true; },
    Skill03P1(s, e, c) {
      noterRetard(e, c); oeTemp(s, e, c.params[3]);
      oeFrappe(s, e, c, { cible: "tous", mult: c.params[0] + c.params[1] * oeEcart(e) });
      for (const a of [...s.allies, ...s.extra]) if (a.alive && a.spd && !a.parti) a.av += c.params[2] * oeEcart(e) * 10; // AddValue : délai absolu
      oeGuerit(s, e, "gauche", "droite"); return true;
    },
    Skill04P1(s, e, c) { noterRetard(e, c); oeCharge(s, e, c); e.oe.helium = c.params[0]; return true; },
    Skill05P1(s, e, c) {
      noterRetard(e, c);
      const h = e.oe.helium, n = s.allies.filter((a) => a.alive && !a.parti).length + (s.memU && s.memU.alive && !s.memU.parti ? 1 : 0);
      oeFrappe(s, e, c, { cible: "tous", mult: (c.params[0] * h) / Math.max(1, n) });
      e.oe.helium = 0; e.oe.un = false;
      oeTemp(s, e, h); oeGuerit(s, e, "gauche", "droite"); return true;
    },
    Skill01P2(s, e, c) { noterRetard(e, c); oeNuages(e, c.params[1]); oeSix(s, e, c, c.params[0]); oeGuerit(s, e, "gauche"); return true; },
    Skill02P2(s, e, c) { noterRetard(e, c); oeNuages(e, c.params[1]); oeFrappe(s, e, c, { cible: "tous" }); oeGuerit(s, e, "droite"); return true; },
    Skill03P2(s, e, c) { noterRetard(e, c); oeNuages(e, c.params[1]); oeFrappe(s, e, c, { cible: "tous" }); oeGuerit(s, e, "gauche", "droite"); return true; },
    Skill04P2(s, e, c) { noterRetard(e, c); oeCharge(s, e, c); oeNuages(e, c.params[0]); e.oe.clair = 0; e.oe.ion = true; return true; },
    Skill05P2(s, e, c) {
      noterRetard(e, c);
      const o = e.oe, n = Math.min(o.sombre, c.params[1]);
      oeFrappe(s, e, c, { cible: "tous" });
      const l = s.cibles().filter((a) => a.alive);
      for (const a of l) s.lose(a, (cap(s, e, "SkillP02").params[0] * e.atq * n) / l.length);
      const clair = o.clair;
      Object.assign(o, { sombre: o.sombre - n, clair: 0, ion: false, un: false });
      oeGuerit(s, e, "gauche", "droite");
      oeFoudre(s, e, clair); return true;
    },
    Skill01P3(s, e, c) { noterRetard(e, c); oeGuerit(s, e, "droite"); for (const a of oeFrappe(s, e, c, { cible: "unique", mult: 1, fixe: c.params[0] * e.atq * e.oe.sync })) if (a.alive) oePutrefie(s, a, c.params[3] * e.atq); return true; },
    Skill02P3(s, e, c) { noterRetard(e, c); oeGuerit(s, e, "gauche"); oeFrappe(s, e, c, { cible: "tous", mult: 1, fixe: (c.params[0] * e.atq * e.oe.sync) / Math.max(1, s.cibles().filter((a) => a.alive).length) }); return true; },
    Skill03P3(s, e, c) { noterRetard(e, c); e.oe.un = true; e.oneMore = false; e.retardAction = c.params[0]; oeGuerit(s, e, "gauche", "droite"); oeUse(e); s.say(`${e.nom} : ${c.nom}`); return true; },
    Skill04P3(s, e, c) { noterRetard(e, c); oeFrappe(s, e, c, { cible: "tous", mult: 1, fixe: c.params[0] * e.atq * e.oe.sync }); e.oe.un = false; oeGuerit(s, e, "gauche", "droite"); return true; },
  },
};
function oeCharge(s, e, c) { // charge : plus qu'une action au tour suivant, Corbeaux ramenés à deux
  e.oe.un = true; e.oneMore = false;
  const d = cap(s, e, "SkillP03").params;
  oeCorbeaux(s, e, d[2], d[3]);
  oeUse(e);
  s.say(`${e.nom} : ${c.nom}`);
}
/* --- Anti-créateur, Incarnation de la haine (Monster_W4_IronTombCore_00_Ability, Monster_W4_IronTombCorePart_00/01_Ability, Avatar_MissionBattleEvent60030 à 60032) ---
 * Mythos (à gauche) et Logos (à droite) agissent juste après lui (SetupActionDelayLink) et lui transmettent tous les DGT subis, même à 0 PV. À 0 PV :
 * Blessure béante ; la réduction de DGT des trois unités passe de P02[0] à P02[1] puis à 0. Haine amphoréenne : chaque attaque l'augmente, une valeur de
 * 100 fait perdre le combat ; à 35, 60 et 85, limite de PC −1, −2 ou −4 et PV max récupérables −10, −20 ou −40 %. Cyrène aide l'équipe : 8 ultimes chargent
 * une attaque qui rend 20 de Haine, et son Soutien (VIT 70) remplit la jauge d'un personnage et lève son Immobilité. */
const FER_CHARGE = ["MMonster_W4_IronTombCorePart_00_Skill02_Charge", "MMonster_W4_IronTombCorePart_01_Skill02_Charge"];
const FER_REDUC = [0, 1]; // rangs dans PassiveSkill02
export const ferDe = (e) => e.fer || (e.ferRang !== undefined && e.invocateur && e.invocateur.fer) || null;
export function ferReduc(s, e) {
  const f = ferDe(e), n = f ? f.p.filter((x) => x.brise).length : 2;
  return n < 2 ? cap(s, f.e, "PassiveSkill02").params[FER_REDUC[n]] : 0;
}
function ferHaine(s, e, v, brut = false) {
  const f = e.fer, n = s.allies.filter((a) => a.alive && !a.mem && !a.parti).length, r = cap(s, e, "Skill09").params;
  const h = (f.haine = Math.max(0, Math.min(100, f.haine + (brut ? v : 100 * v * (n >= 4 ? 1 : n === 3 ? r[2] : n === 2 ? r[1] : r[0])))));
  const p = cap(s, e, "PassiveSkill01").params, c = h >= 100 * p[2] - 1e-9 ? 4 : h >= 100 * p[1] - 1e-9 ? 2 : h >= 100 * p[0] - 1e-9 ? 1 : 0;
  ferChaos(s, f, c, c * p[4]);
  if (h >= 100) {
    s.say("Haine amphoréenne à 100 % : combat perdu (Cendres de la Genèse universelle)");
    for (const a of [...s.allies, ...s.extra]) { a.alive = false; a.hp = 0; }
  }
}
/** Appel du chaos (MModifier_W4_IronTombCore_00_BlackBP et BlackBlood). */
function ferChaos(s, f, pc, sale) {
  if (f.pc !== pc) {
    s.spMax += f.pc - pc;
    s.sp = Math.min(s.sp, s.spMax);
    f.pc = pc;
    s.say(`Haine amphoréenne ${Math.round(f.haine)} % : limite de points de compétence ${s.spMax}`);
  }
  for (const a of [...s.allies, ...s.extra]) {
    if (!a.alive || !(a.max > 0)) continue;
    const m = (a.malus ||= []).find((x) => x.type === "appelChaos");
    if (m) { if (sale) m.sale = sale; else a.malus.splice(a.malus.indexOf(m), 1); }
    else if (sale) a.malus.push({ type: "appelChaos", nom: "appelChaos", sale, src: f.e, dissipable: false, tours: Infinity });
    if (sale) a.hp = Math.min(a.hp, a.max * (1 - sale));
  }
}
/** DGT subis par Mythos ou Logos : leurs PV ne passent pas sous 0, et tout est transmis à l'Anti-créateur. */
export function ferSubi(enc, x, d, allie) {
  const s = enc.s, e = x.invocateur;
  if (!x.brise) {
    x.hp = Math.max(x.max * 1e-6, x.hp - d);
    if (x.hp <= x.max * 1.1e-6) ferBrise(s, e, x);
  }
  if (e.alive) enc.blesser(e, d, false, true, false, allie);
}
function ferBrise(s, e, x) {
  const f = e.fer, p = cap(s, x, "PassiveSkill02").params;
  x.brise = true;
  varsIA(x, { AIFlag: 99 });
  ferMarque(e, x.ferRang, []);
  s.say(`${x.nom} : Blessure béante`);
  if (x.ferRang === 0) for (const a of [...s.allies, ...s.extra]) { if (a.alive && !a.parti) a.av = Math.max(0, a.av - (p[0] * 10000) / a.spd); }
  else for (const a of s.allies) if (a.alive && !a.parti) ferEnergie(s, a, p[0]);
  if (f.charge && f.p.every((y) => y.brise)) differer(s, () => { // Skill082 : la charge tombe et l'Anti-créateur passe en Rupture
    if (!f.charge || !e.alive || !f.p.every((y) => y.brise)) return;
    ferCharge(s, e, false);
    if (!e.broken) s.enc.casser(e, null, null, true);
  });
}
function ferRemet(x) { x.brise = false; x.hp = x.max; }
/** Verrou posé par Mythos (rang 0) ou Logos (rang 1) pour la prochaine action de l'Anti-créateur ; liste vide : retiré. */
function ferMarque(e, rang, l) {
  e.fer.marques[rang] = l;
  (e.iaMods ||= new Set()).delete(FER_CHARGE[rang]);
}
function ferCharge(s, e, oui) {
  const f = e.fer;
  f.charge = oui;
  e.inselectable = oui;
  f.muet = [true, true];
  (e.iaMods ||= new Set())[oui ? "add" : "delete"]("MModifier_W4_IronTombCore_00_Skill07_Charge");
  if (oui) f.p.forEach(ferRemet);
}
function ferEnergie(s, a, part) {
  if (a.energy === null || a.energy === undefined) return;
  const v = part * (a.ecost || 0);
  a.energy = Math.max(0, Math.min(Math.max(a.energy, a.ecost || 0), a.energy + v));
  if (v > 0) immobileGagne(a, v);
}
/** Immobilité (TimeLock) : jauge figée, aucun ultime ; 100 points de déblocage, retirés par l'énergie gagnée et les avances d'action (voir immobileTour). */
function immobilise(s, e, a, p, i) { poserMalusEnnemi(s, e, a, { type: "immobilite", controle: true, chance: 1, tours: Infinity, v: p[i], plaf: p[i + 1] }); }
const immobile = (a) => (a.malus || []).find((m) => m.type === "immobilite");
export function immobileGagne(a, v) {
  const m = a.malus && a.malus.length && immobile(a);
  if (m && a.ecost > 0) m.reste = (m.reste ?? 100) - (100 * v * m.v) / a.ecost;
}
/** Avant chaque tour de la frise : rend vrai si l'unité reste figée. */
export function immobileTour(s, a) {
  if (a.noye) { a.av = a.noye.av; return true; }
  const m = a.malus && a.malus.length && immobile(a);
  if (!m) return false;
  if (m.av0 === undefined) { m.av0 = m.base = Math.max(1e-6, a.av); m.reste ??= 100; }
  if (a.av < m.av0) { m.reste -= (100 * (m.av0 - a.av) * m.plaf) / m.base; m.av0 = a.av; } else a.av = m.av0;
  if (m.reste > 0.1 && a.av > 0) return true;
  a.malus.splice(a.malus.indexOf(m), 1);
  s.say(`${a.name} : Immobilité dissipée`);
  return false;
}
const ferFrappe = (s, e, c, o = {}) => attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], ...o });
/** 8 ultimes de l'équipe : Cyrène frappe d'elle-même (BattleEvent60030_AutoLock) ; en phase 3, elle touche tout le camp (événement 60049). */
function ferCyrene(s, e) {
  const f = e.fer;
  if (!e.alive || f.ults < 8) return;
  f.ults = 0;
  s.say("Les héros brûlent comme les étoiles");
  ferHaine(s, e, -20, true);
  const coup = (x, p) => s.enc.blesser(x, x.max * p, false, true, false, true);
  if (e.phase >= 3) { coup(e, 0.012); for (const x of f.p) if (e.alive) coup(x, 0.06); return; }
  const tout = [e, ...f.p], pv = tout.reduce((t, x) => t + x.hp, 0) || 1;
  const note = (x) => 25 * (1 - x.hp / pv) + (x.brise ? 0 : 50) + (x.ferRang !== undefined && e.iaMods && e.iaMods.has(FER_CHARGE[x.ferRang]) ? 100 : 0);
  const x = tout.reduce((a, b) => (note(b) > note(a) ? b : a));
  coup(x, x === e ? 0.03 : 0.15);
}
const FER = {
  debut(s, e) {
    if (e.fer) return;
    const f = (e.fer = { e, p: [], marques: [[], []], muet: [false, false], haine: 0, pc: 0, ults: 0, charge: false });
    f.p = [e.d.invocations[1], e.d.invocations[2]].map((cle, i) => {
      const x = s.enc.creer({ d: s.enc.cfg.ennemis[cle], cle }, true);
      Object.assign(x, { invocateur: e, ferRang: i, brise: false, ferDu: false, propre: FER_BRAS[i], frais: true });
      // Lié à la jauge de l'Anti-créateur : il agit après lui, une fois par tour de celui-ci.
      Object.defineProperty(x, "av", { configurable: true, get: () => (x.ferDu ? 0 : e.av) + 1e-7 * (i + 1), set: () => {} });
      Object.defineProperty(x, "phase", { configurable: true, get: () => e.phase, set: () => {} });
      return x;
    });
    const n = s.enc.champ.indexOf(e);
    s.enc.champ.splice(n < 0 ? s.enc.champ.length : n, n < 0 ? 0 : 1, f.p[0], e, f.p[1]);
    s.enc.aFrais = true;
    const j = { jeton: true, fer: e, nom: "Soutien de Cyrène", spd: 70, av: 10000 / 70, actif: () => e.alive };
    j.agir = () => { // BattleEvent60032 : Immobilité 0,6, jauge non pleine 0,3, porteur de DGT 0,1
      const l = s.allies.filter((a) => a.alive && !a.parti);
      const note = (a) => (immobile(a) ? 0.6 : 0) + (a.energy === null || a.energy < a.ecost ? 0.3 : 0) + (PORTEURS.has(a.name) ? 0.1 : 0);
      const a = l.sort((x, y) => note(y) - note(x))[0];
      if (!a) return;
      const m = immobile(a);
      if (m) a.malus.splice(a.malus.indexOf(m), 1);
      s.say(`Soutien de Cyrène : ${a.name}`);
      remplirJauges(s, null, a);
    };
    (s.enc.jetons ||= []).push(j);
  },
  finTour(s, e) { for (const x of e.fer.p) x.ferDu = true; },
  rupture(s, e) {
    const f = e.fer;
    ferMarque(e, 0, []);
    ferMarque(e, 1, []);
    if (f.charge) ferCharge(s, e, false);
    varsIA(e, { AIFlag: 1 });
    for (const x of f.p) if (!x.brise) varsIA(x, { AIFlag: 1 });
  },
  phase(s, e) {
    const f = e.fer;
    ferMarque(e, 0, []);
    ferMarque(e, 1, []);
    for (const x of f.p) { ferRemet(x); x.ferDu = false; varsIA(x, { AIFlag: 1 }); }
    f.muet = [false, false];
    ferHaine(s, e, Math.max(f.haine, 100 * cap(s, e, "PassiveSkill01").params[0]) - f.haine, true);
    for (const y of [e, ...f.p]) if (y.iaEtat) y.iaEtat.phaseVue = e.phase; // drapeaux posés ici, pas au tour suivant
    if (e.phase >= 3) { // PassiveSkill_Insert02 : Résister et détruire dès le début, puis Incandescence des cieux après Skill07[0]
      varsIA(e, { AIFlag: 0 });
      ferCharge(s, e, true);
      e.av = cap(s, e, "Skill07").params[0] * 10;
    } else varsIA(e, { AIFlag: 1 });
  },
  action(s, e, a, genre) { if (genre === "ult" && !a.mem) { e.fer.ults += 1; if (e.fer.ults >= 8) differer(s, () => ferCyrene(s, e)); } },
  mort(s, e) {
    const f = e.fer;
    ferChaos(s, f, 0, 0);
    s.enc.jetons = (s.enc.jetons || []).filter((j) => j.fer !== e);
    for (const x of f.p) { x.alive = false; x.hp = 0; for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k]; }
  },
  caps: {
    Skill01(s, e, c) { noterRetard(e, c); ferFrappe(s, e, c, { cible: "unique" }); ferHaine(s, e, c.params[1]); return true; },
    Skill02(s, e, c) { noterRetard(e, c); ferFrappe(s, e, c, { cible: "tous" }); ferHaine(s, e, c.params[1]); return true; },
    Skill03(s, e, c) {
      noterRetard(e, c);
      const l = e.fer.marques[1].filter((a) => a.alive);
      ferMarque(e, 1, []);
      for (const a of ferFrappe(s, e, c, { cible: "unique", surCibles: l.length ? l : undefined }) || []) if (a.alive) ferEnergie(s, a, -c.params[1]);
      ferHaine(s, e, c.params[2]);
      return true;
    },
    Skill04(s, e, c) {
      noterRetard(e, c);
      const l = e.fer.marques[0].filter((a) => a.alive);
      ferMarque(e, 0, []);
      const t = ferFrappe(s, e, c, { cible: "unique", surCibles: l.length ? l : undefined }) || [];
      ferHaine(s, e, c.params[1]);
      for (const a of t) if (a.alive) immobilise(s, e, a, c.params, 2);
      return true;
    },
    Skill05(s, e, c) {
      noterRetard(e, c);
      ferMarque(e, 1, []);
      ferFrappe(s, e, c, { cible: "tous" });
      ferHaine(s, e, c.params[2]);
      for (const a of s.allies) if (a.alive && !a.parti) ferEnergie(s, a, -c.params[1]);
      return true;
    },
    Skill06(s, e, c) {
      noterRetard(e, c);
      let l = e.fer.marques[0].filter((a) => a.alive);
      if (!l.length) l = ferDeux(s);
      ferMarque(e, 0, []);
      ferFrappe(s, e, c, { cible: "tous", surCibles: l });
      ferHaine(s, e, c.params[1]);
      for (const a of l) if (a.alive) immobilise(s, e, a, c.params, 2);
      return true;
    },
    Skill07(s, e, c) { noterRetard(e, c); s.say(`${e.nom} : ${c.nom} (charge)`); ferCharge(s, e, true); return true; },
    Skill08(s, e, c) {
      noterRetard(e, c);
      const [m, l] = e.fer.p.map((x) => !x.brise);
      ferCharge(s, e, false);
      ferFrappe(s, e, c, { cible: "tous" });
      ferHaine(s, e, c.params[1]);
      const v = s.cibles().filter((a) => !a.mem);
      if (m && v.length) immobilise(s, e, s.choice(v), cap(s, e, "Skill04").params, 2);
      if (l) for (const a of s.allies) if (a.alive && !a.parti) ferEnergie(s, a, -c.params[2]);
      return true;
    },
  },
};
/** Deux personnages distincts, au hasard (@AllLightTeamIgnoreServant ByRandom). */
function ferDeux(s) {
  const l = s.cibles().filter((a) => !a.mem), a = l.length ? s.choice(l) : null, r = l.filter((x) => x !== a);
  return [a, r.length ? s.choice(r) : null].filter(Boolean);
}
/** Capacité d'un bras : muet pendant la charge et juste après elle, ou si l'Anti-créateur est en Rupture. */
const ferCap = (agir) => (s, x, c) => {
  if (c) noterRetard(x, c);
  const e = x.invocateur, f = e.fer;
  if (f.charge || f.muet[x.ferRang] || e.broken) { if (!f.charge) f.muet[x.ferRang] = false; return true; }
  agir(s, x, c, e, f);
  return true;
};
const ferVise = (rang) => ferCap((s, x, c, e, f) => {
  const l = s.cibles().filter((a) => !a.mem);
  const cibles = rang ? (e.phase === 1 && l.length ? [s.cibleBoss(l)] : []) : e.phase === 1 ? (l.length ? [s.cibleBoss(l)] : []) : ferDeux(s);
  f.marques[rang] = cibles;
  (e.iaMods ||= new Set()).add(FER_CHARGE[rang]);
  s.say(`${x.nom} : ${c.nom}${cibles.length ? ` (${cibles.map((a) => a.name).join(", ")})` : ""}`);
});
export const ferSoigne = ferCap((s, x, c, e) => { // PassiveSkill03 : rien en phase 1 (Récurrence éternelle n'existe qu'à partir de la phase 2)
  if (e.phase === 1) return;
  ferRemet(x);
  varsIA(x, { AIFlag: e.iaEtat && e.iaEtat.vars.AIFlag !== undefined ? e.iaEtat.vars.AIFlag : 1 });
  s.say(`${x.nom} : Blessure béante dissipée`);
});
const ferCoup = (o, i, apres) => ferCap((s, x, c, e) => {
  const t = ferFrappe(s, x, c, o(c)) || [];
  if (apres) apres(s, c, t);
  ferHaine(s, e, c.params[i]);
});
const ferBras = (caps) => ({ finTour(s, x) { x.ferDu = false; }, caps });
const mythos = ferCoup(() => ({ cible: "unique" }), 2, (s, c, t) => { for (const a of t) if (a.alive) a.av += (c.params[1] * 10000) / a.spd; });
const logos = ferCoup((c) => ({ cible: "diffusion", params: [c.params[0], c.params[1]] }), 2);
const FER_BRAS = [
  ferBras({ Skill01: mythos, Skill03: mythos, Skill02: ferVise(0), Skill022: ferVise(0) }),
  ferBras({ Skill01: logos, Skill03: logos, Skill02: ferVise(1), Skill022: ferVise(1),
    Skill04: ferCap((s, x, c, e) => { s.sp = Math.max(0, s.sp - c.params[0]); ferFrappe(s, x, c, { cible: "tous", params: [c.params[1]] }); ferHaine(s, e, c.params[2]); }) }),
];
/* --- Sombre générale du karma, Ombre (Monster_W2_Feixiao_00_Ability_IF, Monster_W2_FeixiaoPart_00_Ability_IF) --------------------------------------------
 * La Bête impitoyable corrompue (ni ciblable, ni active : VIT 0) porte la Protection inébranlable de tout le camp. Seules les Ruptures de la générale et
 * de ses trois membres entament sa robustesse (PassiveSkill04[1]) ; vide, tout le camp passe en Rupture, avec les délais absolus SkillEX06 de gauche à
 * droite. Les membres partagent les PV de la générale. Étreinte divine : les deux membres les plus lents sortent de Rupture et de contrôle, et un
 * événement (VIT PassiveSkill01[0]) agit juste avant chacun : la générale lance l'attaque de résonance et le membre repart d'une jauge entière. Un
 * membre qui a perdu sa résonance avance toute l'équipe de PassiveSkill01[1] à sa Rupture. Malédiction fragmentâme : l'allié choisi devient un Loup. */
const KAR_ORDRE = [2, 1, 3, 0]; // de gauche à droite : Queue (−2), Griffes (−1), la Bête, la générale (3), Gueule (+2)
const KAR_PREPARE = "Monster_W2_Feixiao_00_IF_Skill09_Prepare";
export const karDe = (e) => e.kar || (e.partageAvec && e.partageAvec.kar) || null;
const karCamp = (e) => KAR_ORDRE.map((i) => (i === 3 ? e : e.kar.p[i])).filter((x) => x && x.alive);
const karVivants = (s) => s.allies.filter((a) => a.alive && !a.mem && (!a.parti || a.loup));
function karTours(s, e, n) {
  e.kar.tc = Math.max(0, Math.min(4, n));
  karPrepare(s, e);
}
function karPrepare(s, e) { (e.iaMods ||= new Set())[e.kar.tc <= 1 && karVivants(s).length > 1 ? "add" : "delete"](KAR_PREPARE); }
function karLache(x) { if (x && x.karLien) { x.karLien = null; x.karPerdu = true; } }
function karEvenements(s, e) {
  s.enc.jetons = (s.enc.jetons || []).filter((j) => j.kar !== e);
  for (const x of e.kar.p) karLache(x);
}
function karRemet(x) { x.broken = false; x.tough = x.toughMax; }
function karLibere(x) { x.gel = 0; x.gelDgt = null; if (x.prison > 0) { x.prison = 0; changerVit(x, 0.1 * x.vitBase); } }
/** Rupture d'un membre ou de la générale. */
function karBris(s, e) {
  const k = e.kar;
  if (k.brise || k.enCours) return;
  k.rob -= cap(s, e, "PassiveSkill04").params[1];
  if (k.rob > 0) { s.say(`Bête impitoyable corrompue : robustesse ${Math.round(k.rob)}`); return; }
  k.enCours = true;
  k.brise = true; k.nu = true;
  karEvenements(s, e);
  k.ultra = null;
  e.intouchable = false;
  s.say("Rupture : Bête impitoyable corrompue");
  for (const a of s.allies.slice()) if (a.loup) loupFin(s, a);
  s.enc.braisesOmbre();
  const l = karCamp(e), d = cap(s, e, "SkillEX06").params;
  for (const x of l) if (!x.broken) s.enc.casser(x, null, null, true);
  l.forEach((x, i) => { x.av = Math.max(x.av, d[i] * 100); });
  k.enCours = false;
}
/** Première sortie de Rupture du camp : la Bête se relève. */
function karFinBris(s, e, x) {
  if (e.kar.brise && x.broken) { e.kar.brise = false; e.kar.rob = e.kar.max; }
}
function karResonance(s, e, x) {
  if (controle(x)) { karLibere(x); karRemet(x); }
  const vit = cap(s, e, "PassiveSkill01").params[0];
  const j = { jeton: true, kar: e, nom: "Résonance", spd: vit, av: Math.max(0, x.av - 1e-8), actif: () => e.alive };
  j.agir = () => {
    s.enc.jetons = s.enc.jetons.filter((y) => y !== j);
    if (!e.alive || !s.cibles().length) return;
    if (x.karLien !== j) { karFrappe(s, e, { ...cap(s, e, "Skill03"), elem: "wind", cible: "unique", params: [cap(s, e, "Skill03").params[0]], energie: 10 }); return; }
    const c = capEnn(s, x, "Skill02");
    if (x.karRang === 1) karFrappe(s, e, { ...c, cible: "diffusion", params: [c.params[0], c.params[0]] });
    else {
      karFrappe(s, e, { ...c, cible: "tous" });
      if (x.karRang === 0) karIndigne(s, e); else karFatigue(s, e, s.cibles());
    }
    karLache(x);
    x.av = 10000 / x.spd;
  };
  karLache(x);
  x.karLien = j;
  (s.enc.jetons ||= []).push(j);
}
const karFrappe = (s, e, c, o = {}) => attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], ...o });
function karIndigne(s, e) {
  const p = cap(s, e, "PassiveSkill03").params, l = s.cibles();
  for (let i = 0; i < p[4] && l.length; i++) {
    const a = l.splice(Math.floor(s.rand() * l.length), 1)[0];
    if (!a.mem) poserMalusEnnemi(s, e, a, { type: "indignation", elem: "wind", controle: true, chance: cap(s, e, "Skill03").params[5], tours: p[3], v: 0 });
  }
}
function karFatigue(s, e, l) {
  const p = cap(s, e, "Skill02").params;
  for (const a of l) if (a.alive) effetSurAllie(s, e, a, { op: "stat", mod: "MCommon_FatigueRatio", prop: "FatigueRatio", v: p[1], tours: cap(s, e, "PassiveSkill03").params[2], chance: p[2] });
}
/** ChangeToSheep, 6024 : mêmes PV et statistiques, VIT + SkillP01[0], première action immédiate (ActivityAvatarSkillConfig 602401, 602402, 602404). */
const LOUP = { basic: [2, 0.3, 1.5, 3, 15, 4, 0.05], skill: [3, 1.5, 3, 15, 4, 0.05], vit: 0.5, cumuls: 2, avance: 0.1 };
function loupNe(s, e, a) {
  const g = new U({ ...a, name: "loupsang", elem: "phys", hp: a.hp, energy: 0, ecost: 0, mem: false, owner: undefined, buffs: {}, malus: [], fx: undefined, surcharge: null, reglesTemp: null, shield: 0, ciblable: true, aggro: 125, eid: 0, idJeu: null, parti: false, alive: true });
  g.max = a.max;
  changerVit(g, LOUP.vit * g.vitBase);
  Object.assign(g, { loupDe: a, av: 0, soif: 0, soifMax: LOUP.cumuls + (difficulteOmbre(e) >= 4 ? 1 : 0) });
  g.disparition = (b) => { loupFin(b, a); if (a.alive) b.lose(a, a.max * 10); }; // OnBeingLimbo : le personnage perd tous ses PV
  a.loup = g;
  a.parti = true;
  g.retires = (s.extra || []).filter((x) => x.owner === a && x.alive && !x.parti);
  for (const x of g.retires) x.parti = true;
  s.extra.push(g);
  s.say(`${a.name} : Malédiction (Loup sanguinolent)`);
}
function loupFin(s, a) {
  const g = a.loup;
  if (!g) return;
  a.loup = null;
  g.alive = false;
  s.extra.splice(s.extra.indexOf(g), 1);
  a.parti = false;
  for (const x of g.retires) x.parti = false;
  s.say(`${a.name} : fin de la Malédiction`);
}
/** Auto-combat (Avatar_AvatarChange_W2_Lycan_00_ComplexSkillAI) : ATQ normale, qui soigne, dès qu'un allié est à 50 % de ses PV ou moins ; sinon la compétence, gratuite. */
export function loupTour(s, g) {
  const v = [...s.allies.filter((a) => a.alive && !a.parti), ...s.extra.filter((a) => a.alive && !a.parti && a.ciblable)];
  const normale = Math.min(...v.map((a) => a.hp / a.max)) <= 0.5, p = normale ? LOUP.basic : LOUP.skill, i = normale ? 2 : 1;
  const l = [["boss", 1, normale ? 10 : 20], ...(normale ? [] : [["L", 1, 10], ["R", 1, 10]])].map((x) => [s.enc.slot(x[0]), x[1], x[2]]).filter((x) => x[0]);
  s.say(`Loup sanguinolent : ${normale ? "ATQ normale" : "compétence"}`);
  for (const [x] of l) s.poserDot(`saign:loup#${x.id}`, { src: g, elem: "phys", mult: (b, d) => Math.min(p[i + 3], d.ennemi ? (p[i + 4] * d.ennemi.max) / Math.max(1, g.atk) : p[i + 3]), tours: p[i + 1], cible: x });
  s.hit(g, g.atk * p[0], "phys", l, { kind: normale ? "basic" : "skill" });
  for (const [x] of l) if (x.alive && !x.broken && !x.intouchable) { // sans égard aux faiblesses
    x.tough -= p[i + 2] * s.nbDotsSur(x);
    if (x.tough <= 0) s.enc.casser(x, g, "phys");
  }
  if (normale) { s.gagnePC(1); for (const a of v) if (a.alive) s.heal(a, p[1] * g.max, g); }
  if (!g.loupDe.loup || ++g.soif < g.soifMax) return;
  const a = g.loupDe;
  loupFin(s, a);
  for (const x of [...s.allies, ...s.extra]) if (x.alive && !x.parti) x.av = Math.max(0, x.av - (LOUP.avance * 10000) / x.spd);
}
const KARMA = {
  debut(s, e) {
    if (e.kar) return;
    const b = s.enc.cfg.ennemis[e.d.invocations[0]], p = cap(s, e, "PassiveSkill02").params;
    e.kar = { p: [], max: b.robustesse, rob: b.robustesse, brise: false, nu: false, tc: 2, ultra: null }; // compteur affiché à côté du boss : 2 au départ dans les 6 combats filmés
    e.kar.p = b.invocations.map((cle, i) => {
      const x = s.enc.creer({ d: s.enc.cfg.ennemis[cle], cle }, true);
      Object.assign(x, { invocateur: e, partageAvec: e, karRang: i, propre: KAR_MEMBRE, frais: true });
      x.av = ([p[3], p[4], 1 + p[5]][i] * 10000) / x.spd;
      return x;
    });
    const n = s.enc.champ.indexOf(e);
    s.enc.champ.splice(n < 0 ? s.enc.champ.length : n, n < 0 ? 0 : 1, ...karCamp(e));
    s.enc.aFrais = true;
  },
  debutTour(s, e) {
    karFinBris(s, e, e);
    e.intouchable = false;
    karPrepare(s, e);
  },
  finTour(s, e) { karTours(s, e, e.kar.tc - 1); },
  rupture(s, e) { karEvenements(s, e); karBris(s, e); },
  phase(s, e) {
    karEvenements(s, e);
    for (const x of [e, ...e.kar.p]) { karRemet(x); karLibere(x); x.nu = false; for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k]; }
    for (const a of s.allies.slice()) if (a.loup) loupFin(s, a);
    Object.assign(e.kar, { brise: false, nu: false, rob: e.kar.max, ultra: null });
    e.intouchable = false;
    varsIA(e, { AIFlag: 1 });
    karTours(s, e, 2);
  },
  mort(s, e) {
    karEvenements(s, e);
    for (const a of s.allies.slice()) if (a.loup) loupFin(s, a);
    for (const x of e.kar.p) { x.alive = false; x.hp = 0; for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k]; }
  },
  caps: {
    Skill03(s, e, c) {
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      const l = e.kar.p.filter((x) => x.alive).sort((x, y) => x.av - y.av).slice(-2);
      for (const x of l) karResonance(s, e, x);
      return true;
    },
    Skill07(s, e, c) {
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom} (charge)`);
      karEvenements(s, e);
      for (const x of e.kar.p) { karLibere(x); if (x.broken) karRemet(x); x.av += (c.params[0] * 10000) / e.spd; x.karLien = "ultra"; }
      e.kar.ultra = [true, true, true];
      e.intouchable = true;
      s.enc.cible = null;
      return true;
    },
    Skill08(s, e, c) {
      noterRetard(e, c);
      const u = e.kar.ultra || [], p = c.params;
      for (const x of e.kar.p) karLache(x);
      e.kar.ultra = null;
      karFrappe(s, e, c, { cible: "tous", params: [p[0] + (u[0] ? p[2] : 0) + (u[2] ? p[2] : 0) + (u[1] ? p[1] : 0)] });
      if (u[0]) karIndigne(s, e);
      if (u[2]) karFatigue(s, e, s.cibles());
      return true;
    },
    Skill09(s, e, c) {
      noterRetard(e, c);
      const l = karVivants(s).filter((a) => !a.parti), a = l.findLast((x) => !PORTEURS.has(x.name)) || l[l.length - 1]; // BattleEvent20023_Pick : DamageCarry en dernier ; à égalité, le dernier de l'équipe (7 combats filmés, BV1W7t469ESf p3 à p5)
      if (!a) return true;
      karFrappe(s, e, c, { cible: "unique", surCibles: [a], params: [c.params[0]] });
      e.kar.tc = 4;
      if (a.alive && !a.parti) loupNe(s, e, a);
      karPrepare(s, e);
      return true;
    },
  },
};
const KAR_MEMBRE = {
  debutTour(s, x) { karFinBris(s, x.partageAvec, x); },
  rupture(s, x) {
    const e = x.partageAvec;
    karLache(x);
    if (e.kar.ultra) e.kar.ultra[x.karRang] = false;
    if (x.karPerdu) {
      x.karPerdu = false;
      const v = cap(s, e, "PassiveSkill01").params[1];
      for (const a of [...s.allies, ...s.extra]) if (a.alive && !a.parti) a.av = Math.max(0, a.av - (v * 10000) / a.spd);
      s.say(`${x.nom} : résonance brisée, actions avancées de ${Math.round(v * 100)} %`);
    }
    karBris(s, e);
  },
};
/* --- Destructeur d'étoiles de l'Ombre (Monster_AML_Boss_00_Ability_IF et ses _Part1, _Part2, _Part3) -------------------------------------------------------
 * Le boss n'est pas ciblable : il perd les PV que perdent la Main droite, le Moteur et la Main gauche. Une Main vaincue disparaît, donne ses faiblesses au
 * Moteur, lui retire SkillEX02[0] de robustesse, et revient au bout de SkillP01[5] (absolu), ciblable à son tour. Le Moteur vaincu reste en Mort simulée
 * jusqu'à son tour. Les trois à terre : le boss tombe (Rupture forcée, DGT subis + SkillP01[0], action à SkillP01[1]), puis les reconstruit à son tour. */
const AML_FAIBLES = [["fire", "ice", "phys"], null, ["fire", "wind", "phys"]];
const AML_RENFORT = "MMonster_AML_Boss_00_Part2_IF_Enhancement";
const amlArmure = (x, brise) => {
  otePar(x, "MCommon_SuperArmor");
  const p = x.invocateur.aml.ex1;
  (x.fx ||= []).push({ mod: "MCommon_SuperArmor", prop: brise ? "AllDamageTypeTakenRatio" : "AllDamageReduce", v: brise ? p[1] : p[0], n: 1, src: x, fixe: true });
};
/** StackWeakness : le Moteur n'a que les faiblesses des Mains vaincues. */
function amlFaibles(e) {
  const m = e.aml.p[1];
  if (m) m.faibles = new Set([0, 2].flatMap((i) => (e.aml.vie[i] ? [] : AML_FAIBLES[i])));
}
function amlPiece(s, e, i, av, attente = false) {
  const cle = e.d.invocations[i], x = s.enc.creer({ d: s.enc.cfg.ennemis[cle], cle }, true);
  Object.assign(x, { invocateur: e, amlRang: i, amlN: 0, phase: e.phase, phases: e.phase, frais: true, intouchable: attente });
  x.av = attente ? av : (av * 10000) / x.spd;
  if (i === 1) { x.actions = 2; varsIA(x, { AIFlag: 1 }); } else amlArmure(x, false);
  e.aml.p[i] = x;
  e.aml.vie[i] = !attente;
  s.enc.champ.push(x);
  s.enc.aFrais = true;
  return x;
}
function amlOte(s, e) {
  for (const x of e.aml.p) if (x && x.alive) {
    x.alive = false; x.hp = 0;
    for (const [k, y] of Object.entries(s.dots)) if (y.ennemi === x) delete s.dots[k];
  }
  s.enc.champ = s.enc.champ.filter((x) => x.alive);
  e.aml.p = [null, null, null];
  e.aml.vie = [false, false, false];
  e.aml.charge = false;
}
function amlMonte(s, e, delais) {
  amlOte(s, e);
  delais.forEach((v, i) => amlPiece(s, e, i, v));
  e.aml.bas = false;
  otePar(e, "MMonster_AML_Boss_00_IF_DamageTakenUp");
  amlFaibles(e);
  Object.assign(e, { intouchable: true, horsPlace: true, av: Infinity });
  s.enc.cible = null;
}
/** Insert02 : les trois membres sont à terre. */
function amlChute(s, e) {
  if (!e.alive || e.aml.bas || e.aml.vie.some(Boolean)) return;
  const p = cap(s, e, "SkillP01").params;
  amlOte(s, e);
  Object.assign(e, { intouchable: false, horsPlace: false, av: (p[1] * 10000) / e.spd });
  e.aml.bas = true;
  (e.fx ||= []).push({ mod: "MMonster_AML_Boss_00_IF_DamageTakenUp", prop: "AllDamageTypeTakenRatio", v: p[0], n: 1, src: e, fixe: true });
  s.enc.cible = null;
  s.say(`${e.nom} : à terre`);
  s.enc.casser(e, null, null, true);
}
const amlFrappe = (s, e, c, o = {}) => attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [], ...o });
/** Fusion opposée déjà portée : DGT purs (moitié imaginaires, moitié quantiques) et Emprisonnement enchevêtré. */
function amlCollision(s, e, a) {
  const p = cap(s, e, "SkillP01").params;
  a.fusion = null;
  if (!a.alive) return;
  s.say(`${a.name} : Collision oblitératrice`);
  s.lose(a, e.atq * p[0]);
  if (a.alive) poserMalusEnnemi(s, e, a, { type: "fusion", elem: "quantum", controle: true, chance: p[1], tours: 1, retard: p[3], v: p[4], sur: true, vit: p[2] });
}
function amlFusion(s, a, f) { a.fusion = f; s.say(`${a.name} : Fusion ${f === "Q" ? "quantique" : "imaginaire"}`); }
/** Main droite : n tirages, d'abord une cible à la Fusion quantique, sinon une cible sans Fusion imaginaire. */
function amlImaginaire(s, e, n) {
  const vus = new Set(), heurt = [];
  for (let i = 0; i < n; i++) {
    const l = s.cibles().filter((a) => !vus.has(a));
    let a = cocoVise(s, l, (x) => x.fusion === "Q");
    if (a) heurt.push(a); else { a = cocoVise(s, l, (x) => x.fusion !== "I"); if (a) amlFusion(s, a, "I"); }
    if (a) vus.add(a);
  }
  for (const a of heurt) amlCollision(s, e, a);
}
/** Moteur : toutes les cibles ; sans Fusion, tirage sans remise entre les deux types. */
function amlDouble(s, e) {
  const heurt = [];
  let sac = [];
  for (const a of s.cibles()) {
    if (a.fusion) { heurt.push(a); continue; }
    if (!sac.length) sac = s.rand() < 0.5 ? ["I", "Q"] : ["Q", "I"];
    amlFusion(s, a, sac.pop());
  }
  for (const a of heurt) amlCollision(s, e, a);
}
/** SkillEX03 (difficulté 3 et plus) : ATQ ou VIT après une attaque, 1 tour. */
function amlElan(s, x, prop) {
  const q = x.invocateur.aml.ex3;
  if (q && x.alive) effetSurEnnemi(s, x, x, { op: "stat", mod: prop === "AttackAddedRatio" ? "MCommon_AttackRatioUp" : "MCommon_SpeedRatioUp", prop, v: prop === "AttackAddedRatio" ? q[0] : q[1], tours: 1 });
}
function amlRenfort(s, m, i) {
  const x = m.invocateur.aml.p[i], q = m.invocateur.aml.ex3;
  if (!x || !x.alive || x.intouchable) return;
  x.amlN = Math.min(2, x.amlN + 1);
  amlMarque(x);
  if (q) x.hp = Math.min(x.max, x.hp + q[2] * x.max);
  s.say(`${x.nom} : renforcement ${x.amlN}`);
}
function amlMarque(x) {
  x.couchesIA = { ...x.couchesIA, [AML_RENFORT]: x.amlN };
  (x.iaMods ||= new Set())[x.amlN ? "add" : "delete"](AML_RENFORT);
}
function amlVars(m) {
  const { p, vie } = m.invocateur.aml, o = {};
  for (const i of [0, 2]) { // Rupture comprise dans « vivante » : les décisions testent toujours les deux ensemble
    o[`PartEntity0:_Part${i + 1}_Alive`] = vie[i] && p[i] && !p[i].broken ? 1 : 0;
    o[`PartEntity${i + 1}:AML_Boss_00_Part_EnhancementLevel`] = p[i] ? p[i].amlN : 0;
  }
  varsIA(m, o);
}
export function amlLimbo(s, x) {
  const e = x.invocateur;
  Object.assign(x, { hp: 1, intouchable: true });
  e.aml.vie[1] = false;
  if (e.aml.charge) { e.aml.charge = false; varsIA(x, { AIFlag: 1 }); }
  s.enc.cible = null;
  s.say(`${x.nom} : Mort simulée`);
  differer(s, () => amlChute(s, e));
  return true;
}
/** Fusion portée par un allié : robustesse retirée + SkillP01[5], faiblesse ignorée contre le membre du type opposé (et le Moteur ou le boss qui en a les faiblesses). */
export function amlVise(a, x) {
  const e = x.aml ? x : x.invocateur && x.invocateur.aml ? x.invocateur : null;
  if (!e) return false;
  if (x === e) return true;
  const i = a.fusion === "Q" ? 0 : 2;
  return x.amlRang === i || (x.amlRang === 1 && !e.aml.vie[i]);
}
const AML_BOSS = {
  debut(s, e) {
    if (e.aml) return;
    e.aml = { p: [], vie: [], ex1: cap(s, e, "SkillEX01").params, ex3: difficulteOmbre(e) >= 3 ? cap(s, e, "SkillEX03").params : null };
    amlMonte(s, e, cap(s, e, "SkillP01").params.slice(2, 5));
  },
  phase(s, e) { amlMonte(s, e, [1, 0, 0.5]); },
  debutTour(s, e) {
    if (!e.aml.bas) return;
    e.retardAction = Infinity;
    differer(s, () => { if (e.alive && e.aml.bas) { e.broken = false; e.tough = e.toughMax; amlMonte(s, e, [1, 0, 0.5]); s.say(`${e.nom} se relève`); } });
  },
  mort(s, e) { amlOte(s, e); },
};
function amlLeve(s, x) {
  if (!x.intouchable) return;
  x.intouchable = false;
  x.invocateur.aml.vie[x.amlRang] = true;
  amlFaibles(x.invocateur);
}
const AML_MAIN = {
  debutTour(s, x) { amlLeve(s, x); if (x.broken) amlArmure(x, false); },
  rupture(s, x) {
    x.amlN = 0; amlMarque(x);
    amlArmure(x, true);
    x.av += (x.invocateur.aml.ex1[2] * 10000) / x.spd;
  },
  mort(s, x) {
    const e = x.invocateur, i = x.amlRang;
    if (!e.alive || !e.aml.p.includes(x)) return;
    e.aml.vie[i] = false;
    amlFaibles(e);
    differer(s, () => {
      if (!e.alive || e.aml.p[i] !== x) return;
      if (e.aml.vie[1]) robMoins(s, e.aml.p[1], cap(s, e, "SkillEX02").params[0]);
      amlChute(s, e);
      if (!e.aml.bas && e.aml.p[i] === x) amlPiece(s, e, i, cap(s, e, "SkillP01").params[5] * 10, true);
    });
  },
  caps: {
    Skill01(s, x, c) { noterRetard(x, c); amlFrappe(s, x, c); amlElan(s, x, "AttackAddedRatio"); return true; },
    Skill02(s, x, c) { noterRetard(x, c); amlFrappe(s, x, c); amlImaginaire(s, x, 2); amlElan(s, x, "AttackAddedRatio"); return true; },
    Skill03(s, x, c) { noterRetard(x, c); amlFrappe(s, x, c, { nh: [2, 2] }); amlImaginaire(s, x, 3); amlElan(s, x, "AttackAddedRatio"); return true; },
    Skill04(s, x, c) { noterRetard(x, c); amlFrappe(s, x, c); amlElan(s, x, "SpeedAddedRatio"); return true; },
    Skill05(s, x, c) { return amlQuantique(s, x, c); },
    Skill06(s, x, c) { return amlQuantique(s, x, c); },
  },
};
function amlQuantique(s, x, c) {
  noterRetard(x, c);
  const [a] = amlFrappe(s, x, c) || [];
  if (a && a.alive) { if (a.fusion === "I") amlCollision(s, x, a); else if (!a.fusion) amlFusion(s, a, "Q"); }
  amlElan(s, x, "SpeedAddedRatio");
  return true;
}
const AML_MOTEUR = {
  debutTour(s, x) {
    if (x.intouchable) { x.broken = false; x.tough = x.toughMax; x.hp = x.max; }
    amlLeve(s, x);
    amlVars(x);
    x.amlTrois = x.phase === 2 && !(x.iaEtat && x.iaEtat.vars.AIFlag === 7);
    x.omRetire = x.phase === 2 && !x.amlTrois;
  },
  rupture(s, x) { const v = x.iaEtat && x.iaEtat.vars; if (x.phase === 1 && v && [2, 4, 6].includes(v.AIFlag)) v.AIFlag -= 1; },
  caps: {
    Skill07(s, x, c) { noterRetard(x, c); s.say(`${x.nom} : ${c.nom}`); amlRenfort(s, x, 0); amlVars(x); return true; },
    Skill08(s, x, c) { noterRetard(x, c); s.say(`${x.nom} : ${c.nom}`); amlRenfort(s, x, 2); amlVars(x); return true; },
    Skill09(s, x, c) { noterRetard(x, c); s.say(`${x.nom} : ${c.nom}`); amlRenfort(s, x, 0); amlRenfort(s, x, 2); amlVars(x); return true; },
    Skill10(s, x, c) { noterRetard(x, c); amlMoitie(s, x, c); amlElan(s, x, "SpeedAddedRatio"); return true; },
    Skill11(s, x, c) { noterRetard(x, c); s.say(`${x.nom} : ${c.nom} (charge)`); x.invocateur.aml.charge = true; return true; },
    Skill12(s, x, c) { noterRetard(x, c); amlMoitie(s, x, c); x.invocateur.aml.charge = false; amlDouble(s, x); amlElan(s, x, "AttackAddedRatio"); return true; },
    Skill13(s, x, c) { noterRetard(x, c); s.say(`${x.nom} : ${c.nom}`); amlDouble(s, x); return true; },
    Skill14(s, x, c) { noterRetard(x, c); amlMoitie(s, x, c); amlElan(s, x, "AttackAddedRatio"); return true; },
  },
};
/** Une moitié imaginaire, une moitié quantique, sur la même cible. */
function amlMoitie(s, x, c) {
  const l = c.cible === "unique" ? [s.cibleBoss(s.cibles())] : s.cibles();
  amlFrappe(s, x, c, { nh: undefined, plan: (frappe) => { for (const a of l) { frappe(a, 0.5, "imag", 1); frappe(a, 0.5, "quantum", 0); } } });
}
/* --- Aventurine de l'Ombre, « Parieur décadent » (Monster_W3_Aventurine_00_Ability_IF, Monster_W3_AventurinePart_00_Ability_IF) ---------------------
 * Notre équipe et chaque ennemi ont des points. Tant que nous en avons moins que lui, un ennemi subit SkillP01[1] (boss) ou SkillEX03 (« Tout ou rien »)
 * de DGT en moins et sa robustesse est protégée ; sinon il subit 1 % de DGT en plus par point (SkillP01[2]). Vaincre un « Tout ou rien » nous donne ses
 * points, retire PassiveSkill01[0] de robustesse au boss (même protégé) et PassiveSkill01[1] de ses PV max. Suites de points : SummonScoreSequence.
 * SummonCountNumber et StartScore ne sont écrits que pour la phase 2 (1 et 9) ; en phase 1 leur valeur par défaut n'est pas dans l'extraction :
 * 1 est imposé par « jusqu'à 6 » (SkillP03) et la suite de six valeurs ; 8 par le total de 88 points relevé en jeu une fois les six vaincus
 * (gamersky.com/handbook/202409/1817522.shtml : « une phase, 2 à la fois, 88 points au plus »), moins les 80 de la suite, confirmé par le wiki Fandom (Daring_Diceroller, Gameplay Notes : 8 puis 9). */
const AVT_SUITE = { 1: [7, 12, 5, 34, 18, 4], 2: [5, 10, 30, 75, 8, 22, 8, 25, 12] };
const AVT_DEF = "MMonster_W3_Aventurine_00_IF_Defence", AVT_PROT = "MMonster_W3_Aventurine_00_IF_Defence_Protect", AVT_SCORE = "MMonster_W3_Aventurine_00_IF_Score_Light";
const avtDes = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && x.avtPts !== undefined);
function avtMaj(s, e) {
  const g = e.avt;
  for (const x of [e, ...avtDes(s, e)]) {
    otePar(x, AVT_DEF); otePar(x, AVT_SCORE);
    const def = g.pts < (x === e ? g.final : x.avtPts) && !x.avtDouble;
    x.avtDef = def;
    (x.fx ||= []).push(def ? { mod: AVT_DEF, prop: "AllDamageReduce", v: x === e ? g.p[1] : g.reduc, n: 1, src: e, fixe: true }
      : { mod: AVT_SCORE, prop: "AllDamageTypeTakenRatio", v: g.p[2] * g.pts, n: 1, src: e, fixe: true });
  }
  (e.iaMods ||= new Set())[e.avtDef ? "add" : "delete"](AVT_PROT);
}
function avtDe(s, e, double = false) {
  const g = e.avt, cle = e.d.invocations[double ? 1 : 0];
  const x = s.enc.creer({ d: s.enc.cfg.ennemis[cle], cle }, true);
  Object.assign(x, { invocateur: e, propre: AVT_DE, frais: true, av: Infinity, avtDouble: double, avtPts: double ? 0 : AVT_SUITE[e.phase === 2 ? 2 : 1][g.n - 1] || 0 });
  if (!double) { g.n += 1; if (g.parPoint) { x.max *= 1 + g.parPoint * x.avtPts; x.hp = x.max; } }
  s.enc.champ.push(x);
  s.enc.aFrais = true;
}
function avtMise(s, e) {
  const g = e.avt, p2 = e.phase === 2;
  for (const x of avtDes(s, e)) { x.alive = false; x.hp = 0; }
  s.enc.champ = s.enc.champ.filter((x) => x.alive);
  Object.assign(g, { n: 1, dbl: 0, pts: p2 ? 9 : 8, final: g.p[p2 ? 4 : 3], charge: null, cible: null });
  for (let i = 0; i < (p2 ? 4 : 2); i++) avtDe(s, e);
  avtMaj(s, e);
  s.enc.cible = null;
}
/** Skill03_InsertAbility : Réduction des profits, jouée avant chaque nouvelle mise (début du combat et phase 2). */
function avtOuvre(s, e) {
  const c = cap(s, e, "Skill03");
  attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [] });
  avtEnergie(s, c.params[1]);
  avtMise(s, e);
}
function avtEnergie(s, v) { for (const a of s.allies) if (a.alive && !a.mem && a.energy > 0) a.energy = Math.max(0, a.energy - v); }
function avtFinCharge(e, mod) { for (const x of e.avt.charge || []) x.avtCharge = false; e.avt.charge = null; if (e.iaMods) e.iaMods.delete(mod); }
const AVT_B1 = "MMonster_W3_Aventurine_00_IF_Skill11_BonusController", AVT_B2 = "MMonster_W3_Aventurine_00_IF_Skill12_BonusController";
function avtCharge(s, e, c, l, mod) {
  noterRetard(e, c);
  for (const x of l) x.avtCharge = true;
  e.avt.charge = l;
  (e.iaMods ||= new Set()).add(mod);
  s.say(`${e.nom} : ${c.nom} (${l.length} « Tout ou rien » activés)`);
  return true;
}
const AVENTURINE_IF = {
  debut(s, e) {
    if (e.avt) return;
    const d = difficulteOmbre(e), q = cap(s, e, "SkillEX03").params;
    e.avt = { p: cap(s, e, "SkillP01").params, reduc: d >= 3 ? q[0] + q[1] : q[0], parPoint: d >= 4 ? cap(s, e, "SkillEX04").params[0] : 0 };
    avtOuvre(s, e);
  },
  phase(s, e) {
    avtFinCharge(e, AVT_B1); avtFinCharge(e, AVT_B2);
    varsIA(e, { AIFlag: 1 });
    e.avt.flag = 1;
    e.av = 10000 / e.spd;
    differer(s, () => { if (e.alive) avtOuvre(s, e); });
  },
  finTour(s, e) { e.avt.flag = flagDe(e); },
  rupture(s, e) { const f = e.avt.flag ?? 1; varsIA(e, { AIFlag: f === 2 || f === 4 ? f - 1 : f === 6 ? 1 : f }); e.avt.flag = flagDe(e); },
  caps: {
    Skill02(s, e, c) { noterRetard(e, c); attaqueEnnemie(s, e, { ...c, cumul: true, params: [c.params[0], c.params[e.phase === 2 ? 2 : 1]], texte: "", malus: [], effets: [] }); return true; },
    Skill03(s, e, c) {
      noterRetard(e, c);
      attaqueEnnemie(s, e, { ...c, texte: "", malus: [], effets: [] });
      avtEnergie(s, c.params[1]);
      if (e.phase === 2 && e.avt.pts < 100) { e.avt.pts = Math.max(0, e.avt.pts - 4); avtMaj(s, e); s.say(`Points de l'équipe : ${e.avt.pts}`); }
      return true;
    },
    Skill11(s, e, c) { // les deux plus petits scores, égalités au hasard
      const l = avtDes(s, e).map((x) => [x.avtPts, s.rand(), x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 2).map((x) => x[2]);
      e.avt.cible = s.cibleBoss(s.cibles());
      return avtCharge(s, e, c, l, AVT_B1);
    },
    Skill12(s, e, c) { return avtCharge(s, e, c, avtDes(s, e), AVT_B2); },
    Skill13(s, e, c) {
      const n = (e.avt.charge || []).filter((x) => x.alive).length, a = e.avt.cible;
      noterRetard(e, c);
      for (const x of attaqueEnnemie(s, e, { ...c, params: [c.params[0] * n], texte: "", malus: [], effets: [], ...(a && a.alive ? { surCibles: [a] } : {}) }) || [])
        if (x.alive) poserMalusEnnemi(s, e, x, { type: "empris", controle: true, chance: c.params[1] * n, tours: 1, retard: c.params[2], sur: true, vit: 0 });
      avtFinCharge(e, AVT_B1);
      return true;
    },
    Skill14(s, e, c) {
      const n = (e.avt.charge || []).filter((x) => x.alive).length;
      noterRetard(e, c);
      for (const x of new Set(attaqueEnnemie(s, e, { ...c, params: [c.params[0] * n], texte: "", malus: [], effets: [] }) || []))
        if (x.alive) poserMalusEnnemi(s, e, x, { type: "empris", controle: true, chance: c.params[1] * n, tours: 1, retard: c.params[2], sur: true, vit: 0 });
      avtFinCharge(e, AVT_B2);
      return true;
    },
  },
};
const AVT_DE = {
  mort(s, x) {
    const e = x.invocateur;
    if (!e || !e.avt || !e.alive || s.enc.changePhase) return;
    const g = e.avt, ph = e.phase, q = cap(s, x, "PassiveSkill01").params;
    differer(s, () => {
      if (!e.alive || e.phase !== ph) return;
      g.pts = Math.min(100, g.pts + (x.avtDouble ? g.pts : x.avtPts));
      s.say(`Points de l'équipe : ${g.pts}`);
      robMoins(s, e, q[0]);
      e.hp = Math.max(1, e.hp - Math.min(e.hp - 1, q[1] * e.max));
      if (g.n < (ph === 2 ? 10 : 7)) {
        if (ph === 2 && g.dbl === 4) { g.dbl = 0; avtDe(s, e, true); } else { if (ph === 2) g.dbl += 1; avtDe(s, e); }
      }
      avtMaj(s, e);
      if (x.avtCharge && g.charge && !g.charge.some((y) => y.alive)) { // Skill13 / Skill14_InsertAbility : ultime rempli
        const l = s.allies.filter((a) => a.alive && !a.mem && !a.parti), un = ph === 2 ? null : s.choice(l);
        s.say(un ? `Mises au flop déjouées : ultime de ${un.name}` : "Tapis déjoué : ultimes de l'équipe");
        remplirJauges(s, null, un);
        avtFinCharge(e, ph === 2 ? AVT_B2 : AVT_B1);
      }
    });
  },
};
/* --- Aventurine du Stratagème (Monster_W3_Aventurine_00_Ability, Monster_W3_AventurinePart_00_Ability) ----------------------------------------------
 * Les paris sont ouverts (phase 1) : 2 « Tout ou rien », une cible joue aussitôt et parie, les autres ne peuvent pas utiliser leur ultime ; règlement à la
 * fin de son tour. Fête des parieurs (phase 2) : 4 « Tout ou rien », toute l'équipe joue aussitôt et parie ; règlement au début de son tour suivant.
 * Chaque attaque d'un parieur tire un dé à 6 faces par « Tout ou rien » touché. Au-dessus du score d'Aventurine : jauge d'ultime remplie et DGT infligés
 * +Skill05[0] ; égalité : rien ; en dessous : DGT subis +Skill05[1] et riposte. */
const parisDes = (s, e) => s.enc.champ.filter((x) => x.alive && x.invocateur === e && x.pari);
function parisOte(s, e) {
  for (const x of parisDes(s, e)) { x.alive = false; x.hp = 0; }
  s.enc.champ = s.enc.champ.filter((x) => x.alive);
  if (s.enc.cible && !s.enc.cible.alive) s.enc.cible = null;
}
function parisFin(s, e) {
  parisOte(s, e);
  for (const a of s.allies) { a.parie = undefined; if (a.malus) retirerMalus(a, (m) => m.type !== "observateur"); }
  e.jeu = null;
}
/** Score d'Aventurine : dés liés au total déjà obtenu (Monster_W3_AventurinePart_00_Result, OnStack, porteur de rang 4). */
function parisScore(s, n, p2) {
  let t = 0;
  for (let i = 0; i < n; i++) {
    const r = (p) => s.rand() < p;
    if (p2) t += r(0.2) ? 2 : t === 6 || r(0.25) ? 3 : t === 5 || r(0.3333) ? 4 : t === 4 || r(0.5) ? 5 : 6;
    else t += t === 5 || r(0.2449) ? 1 : t === 4 || r(0.4054) ? 2 : t === 3 || r(0.6818) ? 3 : t === 2 || r(0.7143) ? 4 : 5;
  }
  return t;
}
function parisOuvre(s, e, c, l) {
  const p2 = e.phase === 2, cle = e.d.invocations[0];
  noterRetard(e, c);
  parisFin(s, e);
  for (let i = 0; i < (p2 ? 4 : 2); i++) {
    const x = s.enc.creer({ d: s.enc.cfg.ennemis[cle], cle }, true);
    s.enc.champ.push(Object.assign(x, { invocateur: e, propre: PARI_DE, pari: true, frais: true, av: Infinity }));
  }
  s.enc.aFrais = true;
  e.jeu = { score: parisScore(s, p2 ? 4 : 2, p2), joueurs: l, p2 };
  for (const a of l) a.parie = 0;
  if (!p2) for (const a of s.allies) if (a.alive && !a.parti && !l.includes(a) && !l.includes(a.owner)) (a.malus ||= []).push({ type: "observateur", nom: "Observateur silencieux", controle: false, dissipable: false, tours: 99, src: e });
  for (const a of s.allies) if (a.alive && a.spd && (l.includes(a) || (p2 && a.mem))) a.av = Math.max(0, a.av - 10000 / a.spd);
  s.say(`${e.nom} : ${c.nom} (score ${e.jeu.score})`);
  return true;
}
/** Skill09 / Skill10 : règlement. Rend les perdants. */
function parisRegle(s, e) {
  const g = e.jeu, q = cap(s, e, "Skill05").params, perd = [];
  for (const a of g.joueurs) {
    if (!a.alive || a.parie === undefined) continue;
    s.say(`Pari : ${a.name} ${a.parie} contre ${g.score}`);
    if (a.parie > g.score) {
      remplirJauges(s, null, a);
      effetSurAllie(s, e, a, { op: "stat", prop: "AllDamageTypeAddedRatio", mod: "Monster_W3_Aventurine_00_DamageUp", v: q[0], tours: q[2] });
    } else if (a.parie < g.score) {
      perd.push(a);
      effetSurAllie(s, e, a, { op: "stat", prop: "AllDamageTypeTakenRatio", mod: "Monster_W3_Aventurine_00_DamageTakenUp", v: q[1], tours: q[3] });
    }
  }
  parisFin(s, e);
  return perd;
}
const parisFrappe = (s, e, c, a) => {
  attaqueEnnemie(s, e, { ...c, surCibles: [a], cible: "unique", texte: "", malus: [], effets: [], nh: undefined });
  if (a.alive) poserMalusEnnemi(s, e, a, { type: "empris", controle: true, chance: c.params[1], tours: 1, retard: c.params[2], sur: true, vit: 0 });
};
const PARI_DE = {
  subi(s, x, coups) { // BlockDamage, OnAfterBeingHit
    const k = coups.find((c) => c.owner), u = k && k.owner, a = u && (u.mem ? u.owner : u), e = x.invocateur;
    if (e && e.jeu && a && a.parie !== undefined) { const d = 1 + Math.floor(s.rand() * 6); a.parie += d; s.say(`${a.name} : dé ${d} (total ${a.parie})`); }
    x.broken = false; x.tough = x.toughMax;
  },
};
const AVENTURINE = {
  phase(s, e) { parisFin(s, e); e.perdants = []; varsIA(e, { AIFlag: 7 }); },
  rupture(s, e) { if (e.phase === 1) { parisFin(s, e); varsIA(e, { AIFlag: 1 }); } },
  debutTour(s, e) { if (e.jeu && e.jeu.p2) e.perdants = parisRegle(s, e); },
  tourAllie(s, e, u) {
    const g = e.jeu, a = g && !g.p2 && g.joueurs[0];
    if (!a || (a.alive && u !== a)) return;
    if (!a.alive) return parisFin(s, e);
    const [p] = parisRegle(s, e), c = cap(s, e, "Skill06");
    if (p && p.alive && !e.broken && !controle(e)) parisFrappe(s, e, c, p); // interrompue en Rupture ou sous contrôle
  },
  mort(s, e) { parisFin(s, e); },
  caps: {
    Skill02(s, e, c) { return AVENTURINE_IF.caps.Skill02(s, e, c); },
    Skill04(s, e, c) { return parisOuvre(s, e, c, [s.cibleBoss(s.cibles().filter((a) => !a.mem))].filter(Boolean)); },
    Skill05(s, e, c) { return parisOuvre(s, e, c, s.cibles().filter((a) => !a.mem)); },
    Skill07(s, e, c) {
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      for (const a of e.perdants || []) if (a.alive) parisFrappe(s, e, c, a);
      e.perdants = [];
      return true;
    },
  },
};
/* --- Ascendante de la joie et ses fissions (Monster_XP_Elite02_03_Ability) -------------------------------------------------------------------------
 * Sourire joyeux : 4 frappes au hasard, jamais deux de suite sur la même cible et de préférence sans Béatitude suprême (ElationControl) ; chaque frappe
 * la pose avec Skill02[1] de chance (ByRandomChance : la RÉS aux effets n'intervient pas). Les autres Ascendantes libres ajoutent chacune, à chaque
 * frappe, une frappe réduite à Skill02[2] (DGT, énergie et chance) sur une autre cible. */
const BEATITUDE = "beatitudeSup";
const beate = (a) => !!(a.malus && a.malus.some((m) => m.type === BEATITUDE));
const ASCENDANTE = {
  mort(s, e) { for (const a of s.allies) if (a.malus) retirerMalus(a, (m) => !(m.type === BEATITUDE && m.src === e)); }, // RemoveWhenCasterDead
  caps: {
    Skill02(s, e, c) {
      const [mult, chance, part] = c.params, aides = vivants(s, e).filter((x) => x.d.ia === e.d.ia && libre(x)).length;
      let der = null;
      noterRetard(e, c);
      attaqueEnnemie(s, e, { ...c, coups: undefined, texte: "", malus: [], effets: [], params: [mult], plan: (frappe) => {
        const coup = (a, k) => {
          frappe(a, k);
          if (a.alive && s.rand() < chance * k && !beate(a)) {
            (a.malus ||= []).push({ type: BEATITUDE, nom: "Béatitude suprême", controle: false, dissipable: true, tours: 99, src: e });
            s.say(`${a.name} : Béatitude suprême`);
          }
        };
        for (let i = 0; i < 4 && e.alive; i++) {
          const l = s.cibles();
          if (!l.length) break;
          const a = i === 0 && e.verrou ? s.cibleBoss(l) : cocoVise(s, l, (x) => !beate(x) && x !== der, () => true);
          der = a;
          coup(a, 1);
          const vus = new Set([a]);
          for (let j = 0; j < aides; j++) {
            const b = cocoVise(s, s.cibles(), (x) => !vus.has(x), () => true);
            if (!b) break;
            vus.add(b);
            coup(b, part);
          }
        }
      } });
      return true;
    },
  },
  apres(s, e, c, cibles) {
    if (c.cle !== "Skill04") return;
    for (const a of new Set(cibles)) if (a.alive && beate(a)) {
      retirerMalus(a, (m) => m.type !== BEATITUDE);
      s.sp = Math.max(0, s.sp - c.params[2]);
      if (a.spd) a.av += (c.params[1] * 10000) / a.spd;
      s.say(`${a.name} : Béatitude suprême dissipée, −${c.params[2]} PC, action retardée de ${Math.round(c.params[1] * 100)} %`);
    }
  },
};
/** Le Donateur n'est jamais ciblable et partage ses PV avec Nikador (DefineHPSharedGroup) : c'est Nikador qui entre, lié à lui. */
export function corbillard(enc, d) {
  const v = d.d || d;
  if (v.ia !== "Monster_W4_Hearse_00_AI.json" || !v.invocVar || globalThis.SANS_DONATEUR) return null;
  const cle = v.invocVar.SummonID0, n = enc.cfg.ennemis[cle];
  return n ? { d: { ...n, pv: v.pv }, cle, corb: v } : null;
}
