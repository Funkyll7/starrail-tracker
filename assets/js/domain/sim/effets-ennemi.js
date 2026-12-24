/**
 * effets-ennemi.js — effets NON-DGT des capacités d'ennemis, lus dans le texte français du jeu et les
 * paramètres (data/modes/capacites.json). Module pur : il ANALYSE (rien n'est appliqué ici), battle.js applique.
 *
 * Source : les tables du jeu (MonsterSkillConfig) ne donnent pas ces effets sous forme structurée
 * (« ModifierList » ne contient que Monster_APShow_OneTurn ; les effets sont dans Config/ConfigAbility avec des
 * valeurs indirectes par hachage de paramètres, non décodées). On lit donc le texte et la liste de paramètres,
 * PRUDEMMENT : une phrase n'est appliquée que si sa forme et la forme des paramètres sont sans ambiguïté ;
 * sinon elle est classée « non appliqué » (et le bestiaire le dit).
 *
 * analyserCapacite(c) → {
 *   phrases: [{ texte, classe, note? }],   classe ∈ "degats" | "applique" | "gere" | "non" | "texte"
 *   cible:   [effet]   appliqués à chaque allié touché (par coup)
 *   lancer:  [effet]   appliqués une fois par utilisation (soi / équipe ennemie)
 *   attaque: [effet]   passif « lorsqu'elle attaque » : appliqués à chaque attaque de l'ennemi
 * }
 * Effets : { t: "retard", v }  retard d'action de la cible (fraction de l'intervalle d'action de la cible)
 *          { t: "ralenti", chance, v, tours }  VIT −v (fraction de la VIT de base), tours de la cible
 *          { t: "defMoins", chance, v, tours }  DÉF −v (fraction de la DÉF de base), tours de la cible
 *          { t: "soinEquipe", v }  PV rendus à toute l'équipe ennemie (fraction des PV max)
 *          { t: "atqSoi", v, perm, cumul, rupture }  ATQ de l'ennemi +v (permanent, dissipé en Rupture si `rupture`)
 *          { t: "atqAllie", v, tours, agir }  ATQ +v d'un autre ennemi pendant `tours` tours ; `agir` = joue tout de suite
 */

const CONDITION = /^(Lorsque|Lorsqu'|Si |Après|Chaque fois|En cas|Quand|Une fois|Tant que|Dès que|Pendant|À chaque|Au début|Avant)/i;
const MOT_EFFET = /DÉF|RÉS |RÉS\b|ATQ|VIT\b|retard|avance|bouclier|soigne|restaure|régénère|PV max|DGT subis|DGT infligés|nvoque|Applique|applique|appliquer|dissipe|Dissipe|robustesse|errouille|énergie|points de compétence|cumul|Entre |entre dans|état|Corrosion|Faiblesse|faiblesse|Immunis|immunis|domin|aléatoirement|Utilise|utilise/;
const GERE = /(geler|gel\b|emprisonnement|entrave|enchevêtrement|faille du vent|saignement|brûlure|stupéfaction|rancune enflammée|ralenti|réduit (?:leur|son|l')énergie|points d'énergie|nvoque|erroui)/i;

const dansPlage = (v, a, b) => typeof v === "number" && v > a && v <= b;

export function phrasesDe(texte) {
  return String(texte || "").split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
}

/** Analyse d'une capacité (voir l'en-tête). `c` = entrée de capacites.json. */
export function analyserCapacite(c) {
  const p = (c && c.params) || [];
  const r = { phrases: [], cible: [], lancer: [], attaque: [] };
  if (!c || !c.texte) return r;
  const frappe = !!(c.elem && p[0] > 0);
  const texteEntier = c.texte;
  for (const ph of phrasesDe(texteEntier)) {
    const cond = CONDITION.test(ph);
    let m;
    // 1. Retard d'action de la cible : « Inflige des DGT … et retarde son/leur action »
    if (!cond && frappe && /(?:^|, | et )retarde(?:nt)? (?:son|leur) action/i.test(ph) && !/cette unité|Rupture|Enchevêtrement/i.test(ph)) {
      if (p[0] >= 1 && dansPlage(p[1], 0, 0.6)) { r.cible.push({ t: "retard", v: p[1] }); r.phrases.push({ texte: ph, classe: "applique", note: `retard d'action de la cible : ${Math.round(p[1] * 100)} % (2e paramètre)` }); continue; }
      r.phrases.push({ texte: ph, classe: "non", note: "retard d'action : valeur du paramètre ambiguë" }); continue;
    }
    // 1b. DÉF − de la cible : « … avec de fortes chances de réduire sa/leur DÉF » ; paramètres [mult, chance, DÉF −, tours]
    if (!cond && frappe && /(?:de réduire|réduit) (?:sa|leur|la) DÉF/i.test(ph) && !/cette unité|bouclier/i.test(ph)) {
      if (p.length >= 4 && dansPlage(p[1], 0, 1.5) && dansPlage(p[2], 0, 0.6) && Number.isInteger(p[3]) && p[3] >= 1 && p[3] <= 5) {
        r.cible.push({ t: "defMoins", chance: p[1], v: p[2], tours: p[3] });
        r.phrases.push({ texte: ph, classe: "applique", note: `chance de base ${Math.round(p[1] * 100)} % (réduite par la RÉS aux effets), DÉF −${Math.round(p[2] * 100)} % de la DÉF de base, ${p[3]} tours de la cible (pas de cumul)` });
        continue;
      }
      r.phrases.push({ texte: ph, classe: "non", note: "DÉF − : paramètres ambigus (forme [mult, chance, valeur, tours] absente)" }); continue;
    }
    // 2. Restauration de PV de toute l'équipe ennemie (un seul paramètre : fraction des PV max)
    if (!cond && !frappe && /^Restaure immédiatement des PV à toutes les unités de son équipe/i.test(ph)) {
      if (p.length === 1 && dansPlage(p[0], 0, 1)) { r.lancer.push({ t: "soinEquipe", v: p[0] }); r.phrases.push({ texte: ph, classe: "applique", note: `soin de ${Math.round(p[0] * 100)} % des PV max à chaque ennemi vivant` }); continue; }
    }
    // 3. ATQ de l'ennemi lui-même : « Augmente (légèrement) l'ATQ (de cette unité). » + un seul paramètre = bonus
    if (!cond && !frappe && (m = /^Augmente (?:légèrement |fortement |considérablement )?l'ATQ(?: de cette unité)?\.?$/i.exec(ph))) {
      if (dansPlage(p[0], 0, 1.5)) {
        const cumul = /cumulable/i.test(texteEntier);
        const rupture = /dissipé en cas de Rupture/i.test(texteEntier);
        r.lancer.push({ t: "atqSoi", v: p[0], cumul, rupture });
        r.phrases.push({ texte: ph, classe: "applique", note: `ATQ +${Math.round(p[0] * 100)} % (1er paramètre), sans limite de durée${cumul ? ", cumulable (plafond +300 %)" : ""}${rupture ? ", dissipé à la Rupture" : ""}` });
        continue;
      }
    }
    // 4. ATQ +v d'un autre ennemi (+ « lui permet d'agir immédiatement ») : [v, ?, tours]
    if (!cond && !frappe && /^Augmente l'ATQ d'une unité de son équipe/i.test(ph)) {
      if (dansPlage(p[0], 0, 1.5) && Number.isInteger(p[2]) && p[2] >= 1 && p[2] <= 5) {
        r.lancer.push({ t: "atqAllie", v: p[0], tours: p[2], agir: /agir immédiatement/i.test(ph) });
        r.phrases.push({ texte: ph, classe: "applique", note: `ATQ +${Math.round(p[0] * 100)} % pendant ${p[2]} tours d'un autre ennemi tiré au hasard${/agir immédiatement/i.test(ph) ? ", qui agit tout de suite" : ""}` });
        continue;
      }
    }
    // 5. Passif « lorsqu'elle attaque : chance de ralentir la cible » : [?, chance, VIT −, tours]
    if (!frappe && /^Lorsqu'(?:elle|il) attaque, cette unité (?:a|ont) (?:de fortes chances|une chance|une faible chance) (?:de ralentir|d'appliquer l'état Ralenti à) la cible/i.test(ph)) {
      if (dansPlage(p[1], 0, 1.5) && dansPlage(p[2], 0, 0.6) && Number.isInteger(p[3]) && p[3] >= 1 && p[3] <= 5) {
        r.attaque.push({ t: "ralenti", chance: p[1], v: p[2], tours: p[3] });
        r.phrases.push({ texte: ph, classe: "applique", note: `à chaque attaque : chance de base ${Math.round(p[1] * 100)} % (réduite par la RÉS aux effets), VIT −${Math.round(p[2] * 100)} %, ${p[3]} tours de la cible` });
        continue;
      }
    }
    // Phrases de dégâts pures (formule générale d'ATQ × multiplicateur)
    if (/^Inflige des DGT/i.test(ph) && !/(retarde|réduit|applique|avec (?:de fortes |une )?chances?|dissipe|verrouille|convertit)/i.test(ph)) { r.phrases.push({ texte: ph, classe: "degats" }); continue; }
    if (GERE.test(ph) && !cond) { r.phrases.push({ texte: ph, classe: "gere", note: "traité par le code existant (malus de contrôle / DoT / énergie / invocation) ; chances et durées déduites des paramètres" }); continue; }
    if (MOT_EFFET.test(ph) || cond) { r.phrases.push({ texte: ph, classe: "non", note: cond ? "effet conditionnel ou propre au boss : non interprété" : "effet non interprété (valeur ou portée ambiguë)" }); continue; }
    r.phrases.push({ texte: ph, classe: "texte" });
  }
  return r;
}

const _cache = new WeakMap();
/** Version mémorisée (par objet capacité). */
export function effetsDe(c) {
  if (!c) return { phrases: [], cible: [], lancer: [], attaque: [] };
  let r = _cache.get(c);
  if (!r) { r = c.effets ? { phrases: [], cible: [], lancer: [], attaque: analyserCapacite(c).attaque } : analyserCapacite(c); _cache.set(c, r); }
  return r;
}

// ── Effets lus dans Config/ConfigAbility (tools/extraire_effets.py, champ « effets ») ───────────────────────────
/** Cibles que le moteur sait désigner : « n » = nos personnages, « e » = le camp ennemi. */
export const CIBLES_EFFET = {
  Caster: "e", AllTeamMember: "e", AllTeammate: "e", AllDarkTeam: "e", CasterSummonedMinions: "e", LastSummonMonsters: "e", "Caster + CasterSummonedMinions": "e", CasterSummoner: "e", AllieEntity: "e",
  AbilityTargetEntity: "n", AbilityTargetAdjoinEntity: "n", AbilityTargetAndAdjoinEntity: "n", SkillTargetEntityList: "n", AllEnemy: "n", AllEnemyWithUnSelectable: "n", "AllEnemy.RemoveServant": "n", AllLightTeam: "n", "AllLightTeam.RemoveServant": "n", AllLightTeamOnlyAddSPOnceForServant: "n",
};
const PROPS_E = /^(AttackAddedRatio|SpeedAddedRatio|SpeedDelta|DefenceAddedRatio|AllDamageTypeAddedRatio|AllDamageTypeTakenRatio|AllDamageReduce|AllDamageTypeResistance|(Physical|Fire|Ice|Thunder|Wind|Quantum|Imaginary)ResistanceDelta)$/;
const PROPS_N = /^(AttackAddedRatio|SpeedAddedRatio|DefenceAddedRatio|AllDamageTypeAddedRatio|AllDamageReduce|AllDamageTypeTakenRatio|CriticalDamageBase|FatigueRatio|DirtyHPRatio|AllDamageTypeResistance|(Physical|Fire|Ice|Thunder|Wind|Quantum|Imaginary)ResistanceDelta)$/;
/** Vrai si battle.js applique cet effet tel quel (effetsJeu) ; sinon la fiche le dit. */
export function effetApplique(x) {
  if (x.si) return false;
  const camp = CIBLES_EFFET[x.sur];
  if (x.op === "pc") return typeof x.v === "number";
  if (x.op === "panache") return x.v >= 0; // un vol (v < 0) n'est pas joué
  if (!camp) return false;
  if (x.op === "stat") return typeof x.v === "number" && (camp === "e" ? PROPS_E : PROPS_N).test(x.prop);
  if (x.op === "action") return typeof x.v === "number";
  if (x.op === "soin") return camp === "e" && typeof x.pct === "number" && /HealBy(Healer|Target)MaxHP/.test(x.base || "");
  if (x.op === "energie") return camp === "n" && ["addvalue", "addmaxspratio", "fixedaddvalue", "fixedaddmaxspratio"].some((k) => typeof x[k] === "number");
  if (x.op === "robustesse") return camp === "e" && x.plein && x.v === undefined;
  if (x.op === "meurt") return x.sur === "Caster" || x.sur === "CasterSummonedMinions";
  if (x.op === "perte") return x.sur === "Caster" && /^(MaxHP|CurrentHP)$/.test(x.base || "");
  if (x.op === "dissipe") return camp === "e";
  return false;
}
