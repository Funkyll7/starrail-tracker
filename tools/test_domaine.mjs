/**
 * test_domaine.mjs — import Mihomo, fusion du compte, conversion des stats.
 * Lancer : node tools/test_domaine.mjs
 */
import { TRACES_JEU } from "../assets/js/domain/sim/traces-jeu.js";
import assert from "node:assert/strict";
import { lireReponse, fusionImport, tracesImportees } from "../assets/js/domain/mihomo.js";
import { convertirHoyolab, importerDansCompte, voiesDesRecords, completerVoies, voiesNouvelles, fichesDesVoies, memeCompte, voiesNonLues, voiesIntactes } from "../assets/js/domain/hoyolab.js";
import { fusionner, signature, Compte, VIDE } from "../assets/js/domain/compte.js";
import { empreinte } from "../assets/js/core/langue.js";
import { statsPourSim, kitPour, NOM_KIT, nomOfficiel, repondA } from "../assets/js/domain/sim/profils.js";
import { ordreJeu } from "../assets/js/ui/images.js";
import { deltaDepuisRolls } from "../assets/js/domain/sim/palier.js";

let n = 0;
const ok = (nom, f) => { f(); n++; console.log(`ok  ${nom}`); };

// Réponse Mihomo minimale, au format du modèle pydantic de référence.
const A = (field, value, percent = false) => ({ field, name: field, icon: "", value, display: "", percent });
const S = (type, field, value, percent, count) => ({ type, field, name: field, icon: "", value, display: "", percent, count, step: 0 });
const reponse = {
  player: { uid: "700000001", nickname: "Exemple", level: 70 },
  characters: [
    {
      id: "1407", name: "Castorice", rarity: 5, rank: 0, level: 80, promotion: 6,
      path: { id: "Memory", name: "Le Souvenir" }, element: { id: "Quantum", name: "Quantique" },
      light_cone: { id: 23040, name: "Cône test", rarity: 5, rank: 1, level: 80, promotion: 6 },
      relics: [
        { id: 1, name: "Tête", set_id: 125, set_name: "Poétesse du deuil effondré", rarity: 5, level: 15, type: 1,
          main_affix: S("HPDelta", "hp", 705.6, false),
          sub_affix: [S("CriticalChanceBase", "crit_rate", 0.0648, true, 2), S("CriticalDamageBase", "crit_dmg", 0.1296, true, 2), S("HPAddedRatio", "hp", 0.0432, true, 1), S("SpeedDelta", "spd", 2.3, false, 1)] },
      ],
      relic_sets: [{ id: 125, name: "Poétesse du deuil effondré", num: 2 }, { id: 125, name: "Poétesse du deuil effondré", num: 4 }, { id: 318, name: "Demeure des os", num: 2 }],
      attributes: [A("hp", 2600), A("atk", 1000), A("def", 800), A("spd", 95), A("crit_rate", 0.05, true), A("crit_dmg", 0.5, true)],
      additions: [A("hp", 6338), A("atk", 622), A("def", 286), A("spd", -4), A("crit_rate", 0.465, true), A("crit_dmg", 1.351, true), A("quantum_dmg", 0.244, true)],
    },
    {
      id: "8008", name: "{NICKNAME}", rarity: 5, rank: 6, level: 80, promotion: 6,
      path: { id: "Memory", name: "Le Souvenir" }, element: { id: "Ice", name: "Glace" },
      light_cone: null, relics: [], relic_sets: [],
      attributes: [A("hp", 1500), A("spd", 103)], additions: [A("hp", 1233), A("spd", 43)],
    },
  ],
};

ok("lecture de la vitrine", () => {
  const { joueur, persos } = lireReponse(reponse);
  assert.equal(joueur.pseudo, "Exemple");
  assert.equal(persos.length, 2);
  const c = persos[0];
  assert.equal(c.id, "castorice");
  assert.equal(c.kit, "castorice");
  assert.equal(c.element, "quantum");
  assert.equal(c.stats.hp, 8938);
  assert.equal(c.stats.spd, 91);
  assert.equal(c.stats.cr, 51.5);
  assert.equal(c.stats.cd, 185.1);
  assert.equal(c.stats.dmg, 24.4);
  assert.deepEqual(c.sets, [{ nom: "Poétesse du deuil effondré", n: 4 }, { nom: "Demeure des os", n: 2 }]);
  assert.equal(c.base.hp, 2600);
  const subs = c.reliques[0].subs.map((s) => `${s.k}:${s.v}x${s.n}`);
  assert.deepEqual(subs, ["cr:6.48x2", "cd:12.96x2", "hp_pct:4.32x1", "spd:2.3x1"]);
  assert.equal(c.reliques[0].main.k, "hp");
  const p = persos[1];
  assert.equal(p.kit, "rmc");
  assert.equal(p.id, "rmc");
  assert.equal(p.nom, "Pionnier·ère Souvenir");
});

ok("réponse vide refusée", () => {
  assert.throws(() => lireReponse({ player: {}, detail: "User not found" }), /Mihomo/);
  assert.throws(() => lireReponse({ player: {} }), /vitrine/);
});

ok("Robin n'est pas Robin • Summeretto", () => {
  assert.equal(kitPour({ nom: "Robin" }), "robin");
  assert.equal(kitPour({ nom: "Robin • Summeretto" }), "robinest");
  assert.equal(kitPour({ nom: "Cygne noir" }), "blackswan");
  assert.equal(kitPour({ nom: "Achéron" }), "acheron");
});

ok("noms français officiels : fiches, recherche et textes du site", () => {
  const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  for (const x of Object.values(JSON.parse(lire("data/reference/persos.json")).persos)) {
    if (/NICKNAME/.test(x.nom)) continue;
    const nom = x.nom.replace(/\u00a0/g, " "), kit = kitPour({ gameId: x.id });
    assert.equal(NOM_KIT[kit].replace(/^(March 7th) \(.*/, "$1"), nom);
    assert.ok(repondA({ nom, gameId: x.id }, x.nomEn), `${nom} introuvable en anglais`);
  }
  assert.equal(nomOfficiel({ nom: "Silver Wolf LV.999" }), "Louve d'argent Niv. 999");
  assert.equal(nomOfficiel({ nom: "March 7th", gameId: 1224 }), "March 7th (Chasse)");
  assert.equal(nomOfficiel({ nom: "Ma Kafka", gameId: 1005 }), "Ma Kafka");
  assert.ok(repondA({ nom: "Sunday" }, "dimanche") && repondA({ nom: "Huohuo" }, "Fuofuo") && !repondA({ nom: "Robin" }, "dimanche"));
  const c = new Compte();
  c.data.personnages = { phainon: { id: "phainon", nom: "Phainon", voie: "Destruction" } };
  assert.equal(c.personnages.phainon.nom, "Phaénon");
  assert.equal(c.data.personnages.phainon.nom, "Phainon", "le compte enregistré ne change pas");
});

ok("aucun ancien nom de personnage ou de mode dans un texte affiché en français", () => {
  const racine = new URL("../", import.meta.url), lire = (f) => readFileSync(new URL(f, racine), "utf8");
  const dossier = (d) => readdirSync(new URL(d, racine)).filter((f) => /\.(js|json)$/.test(f)).map((f) => d + f);
  const faux = /(?<![\wÀ-ÿ])(Dimanche|Fuofuo|Hanabi|Acheron|Phainon|Aglaea|Boothill|Misha|Black Swan|Numby|Netherwing(?! consumes)|Mydéimos|Robin • Summeretto|Seigneur-foudre|Dan Heng • (PT|IL)|DHPT|Mémoire du chaos|Fiction pure|Ombre apocalyptique|Arbitrage|Ombre(?! stagnante| gardienne| en décomposition| de Feixiao| dans la nuit| du croissant| n'est ni)|Salle de l['’]oubli)(?![\wÀ-ÿ])/g;
  const textes = ["index.html", "version.json", "data/modes/index.json", ...dossier("data/tierlist/"), ...["persos/", "ennemis/", "modes/", ""].flatMap((g) => dossier(`data/reference/revue/${g}`)), ...dossier("assets/js/ui/")].map((f) => [f, lire(f)]);
  textes.push(["data/en/ui.json (français)", Object.keys(JSON.parse(lire("data/en/ui.json"))).join("\n")]);
  textes.push(["battle.js (journal)", lire("assets/js/domain/sim/battle.js").split("\n").filter((l) => l.includes("s.say(")).join("\n")]);
  assert.deepEqual(textes.flatMap(([f, t]) => [...new Set(t.match(faux) || [])].map((x) => `${f} : ${x}`)), [], "noms officiels : NOM_KIT (profils.js) et data/modes/index.json");
});

ok("import : notes gardées, stats remplacées", () => {
  const ex = { id: "castorice", nom: "Castorice", notes: "à garder", stats: { hp: 1 }, kit: "castorice" };
  const v = fusionImport(ex, { id: "castorice", nom: "Castorice", stats: { hp: 2 }, kit: "castorice", source: "uid" }, "2026-11-29T00:00:00Z");
  assert.equal(v.notes, "à garder");
  assert.equal(v.stats.hp, 2);
  assert.equal(v.source, "uid");
});

ok("fusion : la modif la plus récente gagne, entité par entité", () => {
  const a = { personnages: { x: { id: "x", nom: "A", maj: "2026-01-02" }, y: { id: "y", nom: "Y1", maj: "2026-01-01" } }, equipes: [{ id: "e", nom: "vieux", maj: "2026-01-01" }], runs: [], joueur: {}, palier: {} };
  const b = { personnages: { x: { id: "x", nom: "B", maj: "2026-01-01" }, y: { id: "y", nom: "Y2", maj: "2026-01-03" }, z: { id: "z", nom: "Z", maj: "2026-01-01" } }, equipes: [{ id: "e", nom: "neuf", maj: "2026-01-05" }], runs: [{ id: "r", score: 1, maj: "2026-01-01" }], joueur: {}, palier: {} };
  const f = fusionner(a, b);
  assert.equal(f.personnages.x.nom, "A");
  assert.equal(f.personnages.y.nom, "Y2");
  assert.equal(f.personnages.z.nom, "Z");
  assert.equal(f.equipes[0].nom, "neuf");
  assert.equal(f.runs.length, 1);
});

ok("Voies du Pionnier et March 7th : eidolons lus dans les records, Voie active relevée sans effacer les autres", () => {
  const f = (id, gameId, plus = {}) => ({ id, gameId, nom: id, niveau: 70, eidolon: null, stats: {}, nonLu: true, ...plus });
  const pers = { mcharmo: f("mcharmo", 8005), march7p: f("march7p", 1001), rmc: f("rmc", 8007, { nonLu: false, eidolon: 6, stats: { hp: 3000 } }) };
  // Pionnière (8006) = même fiche que 8005 ; le reste de l'équipe est ignoré ; un objet sans niveau n'est pas un personnage
  const lus = voiesDesRecords({ all_floor_detail: [{ node_1: { avatars: [{ id: 8006, level: 80, rank: 6 }, { id: 1308, level: 80, rank: 2 }] } }, { node_2: { avatars: [{ id: 8006, level: 80, rank: 4 }], buff: { id: 1001, rank: 3 } } }] });
  assert.deepEqual(lus, { 8005: { eidolon: 6, niveau: 80 } });
  const c = completerVoies(pers, lus);
  assert.equal(c.length, 1);
  assert.equal(c[0].eidolon, 6); assert.equal(c[0].niveau, 80); assert.equal(c[0].nonLu, true);
  assert.equal(completerVoies({ mcharmo: c[0] }, lus).length, 0);
  const lu = convertirHoyolab({ avatar_list: [{ id: 8006, name: "Pionnière", rank: 6, level: 80, element: "imaginary", relics: [], ornaments: [], properties: [], skills: [] }, { id: 1308, name: "Achéron", rank: 2, level: 80, element: "lightning", relics: [], ornaments: [], properties: [], skills: [] }] }).persos;
  const v = voiesNouvelles(pers, lu, "2026-12-27");
  assert.equal(v.length, 1); assert.equal(v[0].id, "mcharmo"); assert.equal(v[0].nonLu, false);
  assert.equal(voiesNouvelles({ ...pers, mcharmo: v[0] }, lu, "2026-12-28").length, 0);
  assert.equal(voiesNouvelles({ ...pers, mcharmo: { ...v[0], niveauxComp: { Ultra: 3 } } }, [{ ...lu.find((x) => x.gameId === 8006 || x.gameId === "8006" || x.id === "mcharmo"), niveauxComp: { Ultra: 9 } }], "2026-12-28").length, 1); // seul un niveau d'aptitude a monté
});

ok("fusion : l'eidolon Ex coché à la main survit à un import plus récent venu d'un autre appareil", () => {
  const vide = { equipes: [], runs: [], joueur: {}, palier: {} };
  const coche = { ...vide, personnages: { x: { id: "x", eidolon: 0, exEidolon: true, exMaj: "2026-12-24", maj: "2026-12-24" } } };
  const importe = { ...vide, personnages: { x: { id: "x", eidolon: 1, maj: "2026-12-25" } }, jeuLu: { chaos: { extra: 1 } } };
  for (const f of [fusionner(coche, importe), fusionner(importe, coche)]) {
    assert.equal(f.personnages.x.eidolon, 1);
    assert.equal(f.personnages.x.exEidolon, true);
    assert.equal(f.jeuLu.chaos.extra, 1);
  }
  const decoche = { ...vide, personnages: { x: { id: "x", exEidolon: false, exMaj: "2026-12-26", maj: "2026-12-20" } } };
  assert.equal(fusionner(coche, decoche).personnages.x.exEidolon, false);
});

ok("fusion : les notes suivent le personnage gardé, d'un appareil à l'autre", () => {
  const vide = { equipes: [], runs: [], joueur: {}, palier: {} }, p = (atk, maj) => ({ id: "x", nom: "X", stats: { hp: 1, atk }, maj });
  const c = (perso, sig, reliques, maj, plus = {}) => ({ ...vide, personnages: { x: perso }, notesBuild: { x: { sig, reliques, maj, ...plus } } });
  const vieux = p(1, "2026-01-01"), neuf = p(2, "2026-01-02");
  assert.equal(signature(neuf), signature({ maj: "autre", stats: { atk: 2, hp: 1 }, nom: "Y", id: "x" })); // la base range les clés autrement
  assert.notEqual(signature(neuf), signature(vieux));
  const pc = c(vieux, signature(vieux), 0.5, "2026-01-05"), tel = c(neuf, signature(neuf), 0.9, "2026-01-03"), apres = c(neuf, signature(neuf), 0.95, "2026-01-04");
  for (const [a, b, v] of [[pc, tel, 0.9], [tel, apres, 0.95], [{ ...vide, personnages: { x: neuf } }, tel, 0.9]]) for (const f of [fusionner(a, b), fusionner(b, a)]) assert.equal(f.notesBuild.x.reliques, v);
  // Réimporter le même équipement ne change pas la signature ; une note d'avant la 1.269.0 (dates comprises dans sa signature) reste juste.
  const avant = { ...neuf, importeLe: "2026-01-04" }, apresImport = { ...avant, importeLe: "2026-01-05T08:00:00.000Z", kitForce: false, nonLu: false }, { maj: _, nom: __, ...signe } = avant;
  assert.equal(signature(apresImport), signature(neuf));
  const ancienne = empreinte(JSON.stringify(Object.fromEntries(Object.entries({ ...signe, stats: { atk: 2, hp: 1 } }).sort((a, b) => (a[0] < b[0] ? -1 : 1)))));
  const sigDe = (perso) => { const d = c(perso, ancienne, 0.9, "2026-01-04T10:00:00.000Z"); return fusionner(d, d).notesBuild.x.sig; };
  assert.equal(sigDe(apresImport), signature(apresImport));
  assert.equal(sigDe({ ...apresImport, stats: { hp: 1, atk: 3 } }), ancienne);
  assert.equal(fusionner(vide, vide).notesBuild, undefined);
  assert.equal(fusionner(tel, { ...vide, personnages: { x: { id: "x", supprime: true, maj: "2026-02-01" } } }).notesBuild, undefined);
});

ok("fusion : une suppression récente n'est pas ressuscitée", () => {
  const a = { personnages: { x: { id: "x", supprime: true, maj: "2026-02-01" } }, equipes: [], runs: [], joueur: {}, palier: {} };
  const b = { personnages: { x: { id: "x", nom: "X", maj: "2026-01-01" } }, equipes: [], runs: [], joueur: {}, palier: {} };
  assert.equal(fusionner(a, b).personnages.x.supprime, true);
  assert.equal(fusionner(b, a).personnages.x.supprime, true);
});

ok("Poétesse : +32 % CRIT sous 95 de VIT, +20 % sous 110, rien au-delà", () => {
  const p = { kit: "castorice", stats: { hp: 8938, spd: 91, cr: 51.5, cd: 185.1 }, sets: [{ nom: "Poétesse du deuil effondré", n: 4 }] };
  assert.equal(statsPourSim(p).crCond, 0.32);
  assert.equal(statsPourSim(p, { spd: 5 }).crCond, 0.2);
  assert.equal(statsPourSim(p, { spd: 20 }).crCond, 0);
  const sansSet = { ...p, sets: [{ nom: "Autre", n: 4 }] };
  assert.equal(statsPourSim(sansSet).crCond, 0);
});

ok("rolls → stats (base exacte)", () => {
  const p = { stats: { hp: 8938 }, base: { hp: 2600 } };
  const d = deltaDepuisRolls(p, { hp_pct: 2, cd: 3, spd: 1 });
  assert.equal(Math.round(d.hp), Math.round(2600 * 0.03888 * 2));
  assert.equal(Number(d.cd.toFixed(3)), 17.496);
  assert.equal(d.spd, 2.3);
});

console.log(`${n} tests passés`);

/* ----------------------- équipement hypothétique ----------------------- */
import { readFileSync, readdirSync } from "node:fs";
import { equipementHypothetique, statsPourSim as sps } from "../assets/js/domain/sim/profils.js";
import { lireConfig, configVersSets } from "../assets/js/domain/sim/sets.js";
import { trouverCone } from "../assets/js/domain/sim/catalogue-cones.js";
import { compteExemple } from "./compte-exemple.mjs";
const P = compteExemple().personnages;
let m = 0;
const ok2 = (nom, f) => { f(); m++; console.log(`ok  ${nom}`); };

ok2("équipement actuel passé en hypothèse = mêmes stats et mêmes effets que sans hypothèse", () => {
  for (const id of ["castorice", "rmc", "tribbie", "luocha", "kafka", "blackswan"]) {
    const st = sps(P[id], {}, { sets: P[id].sets, cone: P[id].cone ? { id: P[id].cone.id, nom: P[id].cone.nom, s: P[id].cone.s } : null });
    assert.deepEqual(st.effets, sps(P[id]).effets, id);
    const sans = sps(P[id]);
    assert.equal(Math.round(st.hp), Math.round(sans.hp), id);
    assert.equal(Number(st.spd.toFixed(3)), Number(sans.spd.toFixed(3)), id);
  }
});

ok2("sets génériques et noms du jeu reconnus", () => {
  assert.deepEqual(lireConfig([{ nom: "2p ATQ +12 %", n: 2 }, { nom: "2p VIT +6 %", n: 2 }]), { caverne: { deux: ["atk", "spd"] }, planaire: null, inconnus: [] });
  assert.deepEqual(lireConfig(P.luocha.sets), { caverne: { deux: ["atk", "spd"] }, planaire: "keel", inconnus: [] }); // Mousquetaire 2 + Supplice 2 + Quille brisée
  const c = lireConfig(P.castorice.sets);
  assert.equal(c.caverne.quatre, "poet");
  assert.equal(c.planaire, "bone");
  assert.deepEqual(lireConfig(configVersSets(c)), c);
});

ok2("Luocha 2p ATQ+VIT → 2p Soins×2 : −12 % ATQ de base, −6 % VIT de base, +20 % soins (en plus de ceux du panneau)", () => {
  const e = equipementHypothetique(P.luocha, { sets: [{ nom: "2p Soins +10 %", n: 2 }, { nom: "2p Soins +10 %", n: 2 }] });
  assert.equal(Number((P.luocha.stats.spd - e.stats.spd).toFixed(2)), Number((101 * 0.06).toFixed(2)));
  assert.ok(e.stats.atk < P.luocha.stats.atk);
  assert.equal(Number(e.stats.heal.toFixed(1)), Number(((P.luocha.stats.heal || 0) + 20).toFixed(1))); // soins du panneau + 20
});

ok2("Castorice sans son cône signature : PV recalculés, plus de DÉF ignorée", () => {
  const st = sps(P.castorice, {}, { cone: { id: "sweat", s: 1 } });
  assert.equal(st.fleur, false);
  assert.ok(st.hp < P.castorice.stats.hp && st.hp > 6000, `PV ${st.hp}`);
  assert.equal(Number(st.cr.toFixed(3)), Number((P.castorice.stats.cr / 100 + 0.12).toFixed(3)));
  assert.ok(st.effets.some((e) => e.t === "dmgSiMemo" && e.v === 0.24));
});

ok2("cônes reconnus par leur nom FR ou EN", () => {
  assert.equal(trouverCone("Ça n'arrête pas de danser !").id, "dance");
  assert.equal(trouverCone("Reflet du passé").id, "psim");
  assert.equal(trouverCone("Echoes of the Coffin").id, "echoes");
  assert.equal(trouverCone("Lumières nocturnes").auto, true); // tous les cônes du jeu sont au catalogue (générés)
});

const { guideSiNonLu, guideUtile, statsSansSets, appliquerBuild, persosAvecBuilds, copierBuild, listeBuilds, buildGuide, guideDe } = await import("../assets/js/domain/sim/builds.js");
ok2("builds : sans bonus de sets, build perso appliqué, source « reliques » = compte tel quel", () => {
  const ph = P.phainon; // Capitaine des mers déchaînées 4p (2p DGT CRIT +16) + Arène rutilante (CRIT +8)
  const sans = statsSansSets(ph);
  assert.equal(Number((ph.stats.cr - sans.cr).toFixed(1)), 8);
  assert.equal(Number((ph.stats.cd - sans.cd).toFixed(1)), 16);
  assert.equal(Math.round(sans.atk), Math.round(ph.stats.atk));
  const b = copierBuild(listeBuilds(ph)[0], "test");
  const atk = ph.stats.atk;
  b.stats.atk = 3200;
  const q = appliquerBuild(ph, b);
  assert.equal(q.stats.atk, 3200);
  assert.equal(ph.stats.atk, atk, "le compte n'est pas modifié");
  assert.equal(persosAvecBuilds(P, "reliques"), P);
  const avec = persosAvecBuilds({ ...P, phainon: { ...ph, builds: [b], buildChoisi: b.id } }, "choisis");
  assert.equal(avec.phainon.stats.atk, 3200);
  assert.equal(avec.kafka, P.kafka, "sans build choisi : panneau réel");
});
const { lireCible } = await import("./generer_guides.mjs");
ok2("guides : lecture des stats visées (« 2800+ », « 80% - 100% », « Base SPD or 137 », « In Combat »)", () => {
  assert.equal(lireCible("2800+"), 2800);
  assert.equal(lireCible("80% -100%"), 90);
  assert.equal(lireCible("3650-3750+"), 3700);
  assert.equal(lireCible("Base SPD or 137"), 137);
  assert.equal(lireCible("Base SPD"), null);
  assert.equal(lireCible("134/143"), 134);
  assert.equal(lireCible("4000+ (In Combat)"), null);
  assert.equal(lireCible("75%/100%"), 75);
});
ok2("guide de Kafka ramené à son cône réel (Juste de la patience)", () => {
  const g = buildGuide(P.kafka);
  assert.equal(g.cone.nom, P.kafka.cone.nom);
  assert.ok(g.stats.dmg > 60, `DGT ${g.stats.dmg}`); // +24 % DGT du cône
});
const { resoudre } = await import("../assets/js/domain/sim/equipement.js");
ok2("équipement : un exemplaire de cône par perso, jamais pire que l'équipement actuel", () => {
  // Deux persos veulent le même cône (1 exemplaire) : le plus gros gain le prend, l'autre garde le sien.
  const Q = { a: { id: "a", voie: "Chasse", cone: null }, b: { id: "b", voie: "Chasse", cone: null } };
  const cone = { id: "x", s: 1 };
  const choix = [
    { id: "a", k: 0, base: 100, combos: [{ hypo: { cone }, note: 150 }] },
    { id: "b", k: 0, base: 100, combos: [{ hypo: { cone }, note: 120 }, { hypo: { cone: null }, note: 90 }] },
  ];
  const notes = (h) => 100 + (h.a && h.a.cone ? 50 : 0) + (h.b && h.b.cone ? 20 : 0) - (h.a && h.a.cone && h.b && h.b.cone ? 1000 : 0);
  const [h] = resoudre({ equipes: [{ membres: ["a", "b"] }], choix, personnages: Q, inventaire: [{ id: "x", s: 1, n: 1 }], evaluer: (m, k, n, hy) => ({ note: notes(hy) }) });
  assert.deepEqual(h.a, { cone });
  assert.equal(h.b, undefined);
});
console.log(`${m} tests d'équipement passés`);

/* ------------------------------ eidolons ------------------------------ */
import { nv, tableNiveaux, effetsGeneriques, couvertureEidolons } from "../assets/js/domain/sim/eidolons.js";
import { simulateEnsemble } from "../assets/js/domain/sim/battle.js";
import { equipePourSim } from "../assets/js/domain/sim/profils.js";
const bossEid = JSON.parse(readFileSync(new URL("../data/boss/as-4.7-noeud2.json", import.meta.url)));
let ne = 0;
const ok3 = (nom, f) => {
  f();
  ne += 1;
  console.log("ok ", nom);
};
ok3("E3 de Kafka : compétence 160 % → 176 %, détonation 75 % → 78 % ; E2 : valeurs de base", () => {
  const u = (eid) => ({ eid, niv: tableNiveaux("1005") });
  assert.equal(nv(u(3), 1.6, "BPSkill"), 1.76);
  assert.equal(nv(u(3), 0.75, "BPSkill"), 0.78);
  assert.equal(nv(u(2), 1.6, "BPSkill"), 1.6);
  assert.equal(nv(u(6), 2.9, "Ultra"), 3.1827);
  assert.equal(nv(u(4), 2.9, "Ultra"), 2.9);
});
ok3("E5 de Robin : DGT CRIT du talent 20 % → 23 % ; valeur inconnue rendue telle quelle", () => {
  const u = { eid: 5, niv: tableNiveaux("1309") };
  assert.equal(nv(u, 0.2, "Talent"), 0.23);
  assert.equal(nv(u, 0.777, "Talent"), 0.777);
});
ok3("eidolons génériques lues dans les textes ; couverture exact / approché", () => {
  assert.ok(effetsGeneriques("1212", 6).some((e) => e.stat === "cd" && e.v === 0.24));
  assert.equal(effetsGeneriques("1212", 0).length, 0);
  assert.equal(couvertureEidolons("1005", true)[1], "exact");
  assert.equal(couvertureEidolons("1212", false)[1], "approché");
});
ok3("scénario d'eidolons : E0 ≤ compte ≤ E6 pour Kafka / Cygne noir / Robin / Luocha", () => {
  const m = ["kafka", "blackswan", "robin", "luocha"];
  const moy = (e) => {
    const r = simulateEnsemble(equipePourSim(m, P, {}, {}, e).team, "momentum", bossEid.calage.ensemble, 20, 5);
    return r.scores.reduce((a, b) => a + b, 0) / r.n;
  };
  const tous = (n) => Object.fromEntries(m.map((x) => [x, n]));
  const e0 = moy(tous(0));
  const e6 = moy(tous(6));
  const cpt = moy({});
  assert.ok(e0 < cpt && cpt < e6, `E0 ${e0} · compte ${cpt} · E6 ${e6}`);
});
console.log(`${ne} tests d'eidolons passés`);

// ---------------------------------------------------------------------------
// Système de mise à jour : versions cohérentes entre config.js, version.json, sw.js.
import { readFileSync as lireFichier } from "node:fs";
import { APP_VERSION } from "../assets/js/config.js";
import { comparerVersions, notesEntre, peutRecharger } from "../assets/js/core/maj.js";
{
  const racine = new URL("../", import.meta.url);
  const vj = JSON.parse(lireFichier(new URL("version.json", racine), "utf8"));
  const sw = lireFichier(new URL("sw.js", racine), "utf8");
  ok("sons : chaque son joué par le site a son fichier, et chaque fichier sert", () => {
    const code = ["core/son", "ui/revelation", "ui/arrivee", "ui/coque", "ui/effets", "ui/recherche", "ui/moncompte"].map((x) => lireFichier(new URL(`assets/js/${x}.js`, racine), "utf8")).join("\n");
    const noms = ["E", "D", "C", "B", "A", "S", "SS", "SSS"].map((x) => x.toLowerCase());
    for (const m of code.matchAll(/\bsonVarie\("(\w+)", (\d)/g)) for (let i = 1; i <= +m[2]; i++) noms.push(m[1] + i);
    for (const m of code.matchAll(/\bson\((?:[^"();]*\? )?"(\w+)"(?: : "(\w+)")?/g)) noms.push(...m.slice(1).filter(Boolean));
    const fichiers = readdirSync(new URL("assets/sons/", racine)).map((x) => x.replace(".mp3", "")).sort();
    assert.deepEqual([...new Set(noms)].filter((x) => x !== "1").sort(), fichiers);
  });
  ok("mise à jour : APP_VERSION = version.json = sw.js", () => {
    assert.equal(vj.version, APP_VERSION, "version.json doit annoncer APP_VERSION");
    assert.match(sw, new RegExp(`const VERSION = "funkyllrail-${APP_VERSION.replace(/\./g, "\\.")}"`), "sw.js : VERSION doit suivre APP_VERSION");
    assert.equal(vj.historique[0].version, APP_VERSION, "l'historique commence par la version courante");
    assert.deepEqual(vj.historique[0].notes, vj.notes);
    for (let i = 1; i < vj.historique.length; i++) assert.equal(comparerVersions(vj.historique[i - 1].version, vj.historique[i].version), 1, "historique trié du plus récent au plus ancien");
  });
  ok("mise à jour automatique : page intacte, à l'arrière-plan ou au repos, jamais en plein travail ni en boucle", () => {
    const p = (x) => peutRecharger({ nouvelle: true, occupe: false, cachee: false, age: 5e3, repos: null, ...x });
    assert.equal(p({}), true);
    assert.equal(p({ nouvelle: false }), false);
    assert.equal(p({ occupe: true, cachee: true }), false);
    assert.equal(p({ repos: 2e3 }), false);
    assert.equal(p({ repos: 61e3, age: 9e5 }), true);
    assert.equal(p({ age: 3e4 }), false);
    assert.equal(p({ cachee: true, repos: 2e3 }), true);
    assert.equal(p({ essai: 1e3 }), false);
    assert.equal(p({ essai: 16 * 60e3 }), true);
  });
  ok("mise à jour : comparaison et notes entre deux versions", () => {
    assert.equal(comparerVersions("1.15.0", "1.9.2"), 1);
    assert.equal(comparerVersions("1.15", "1.15.0"), 0);
    assert.equal(comparerVersions("1.2.0", "1.10.0"), -1);
    assert.deepEqual(notesEntre(vj, "1.12.0").map((e) => e.version), vj.historique.map((e) => e.version).filter((v) => comparerVersions(v, "1.12.0") > 0));
    assert.deepEqual(notesEntre(vj, "1.13.0", "1.14.0").map((e) => e.version), ["1.14.0"]);
    assert.equal(notesEntre(vj, APP_VERSION).length, 0);
  });
}

// Voies inactives lues dans le calculateur HoYoLAB : réponse fabriquée (aucune donnée réelle de compte).
ok("calculateur HoYoLAB : panneau porté, 4e sous-stat annoncée ignorée, superposition et élévation du cône déduites", () => {
  const s = (type, name, current, o = {}) => ({ type: String(type), name, current, times: "1", is_preview: false, ...o });
  const pan = (type, name, current, delta) => ({ type: String(type), name, current, delta });
  // March 7th Préservation 80 + Ambre 20 non élevé S5 : base 1206,24 PV / 557,76 ATQ / 631,05 DÉF ; aucune trace.
  const lue = {
    detail: { avatar: { item_id: "1001" }, skills: [{ point_id: "1001001", cur_level: 1 }, { point_id: "1001002", cur_level: 9 }], skills_other: [{ point_id: "1001101", cur_level: 1, progress: "CanLearnButStillNotLearn" }, { point_id: "1001201", cur_level: 1, progress: "Learned" }],
      equipment: { item_id: "20003", item_name: "Ambre", cur_level: 20 } },
    analyse: { avatar_list: [{ item_id: "1001", item_name: "March 7th", rarity: "4", rank: 6, level: 80, damage_type: "4",
      avatar_property_summary: { street_property_list: [pan(1, "PV", "2000", "682"), pan(2, "ATQ", "500", "-58"), pan(3, "DÉF", "900", "67"), pan(4, "VIT", "120", "19"), pan(5, "Chances de coup critique", "10.0%", "5.0%"), pan(9, "Taux de régénération d'énergie", "105.0%", "5.0%")] },
      relic_recommend: { relic_list: [
        { cur_relic: { item_id: "61161", item_name: "Tête", body_type: "HEAD", level: 0, rarity: "5", main_property: s(27, "PV", "112"), sub_property_list: [s(27, "PV", "38", { is_preview: true })] }, recommend_relic: {} },
        { cur_relic: null, recommend_relic: {} }] } }] },
  };
  const sets = { 116: { nom: "Prisonnier enchaîné", stats: [{ atk_pct: 12 }, {}] } };
  const { fiches: [f], douteux, inconnus } = fichesDesVoies({ march7p: { id: "march7p", kit: "march7p", gameId: 1001, nonLu: true, notes: "à moi" } }, [lue], sets, "2026-12-28");
  assert.deepEqual([douteux, inconnus], [[], []]);
  assert.deepEqual([f.id, f.nonLu, f.notes, f.eidolon, f.niveau], ["march7p", false, "à moi", 6, 80]);
  assert.deepEqual([f.stats.hp, f.stats.atk, f.stats.def, f.stats.spd, f.stats.cr, f.stats.err], [1318, 558, 833, 101, 5, 0]);
  assert.deepEqual(f.reliques.map((r) => [r.slot, r.set, r.main.v, r.subs.length]), [[1, "Prisonnier enchaîné", 112, 0]]);
  assert.deepEqual([f.cone.idJeu, f.cone.niveau, f.cone.elevation, f.cone.s], ["20003", 20, 0, 5]);
  assert.deepEqual([f.niveauxComp.Normal, f.niveauxComp.BPSkill, f.traces[1], f.traces.m201], [1, 9, false, true]);
  // Cône sans stat au panneau : superposition déjà connue gardée, sinon signalée
  const epee = { ...lue, detail: { ...lue.detail, equipment: { item_id: "21010", item_name: "Jeu d'épée", cur_level: 80 } } };
  // La Voie active arrive sans nom de Voie : elle ne doit pas être annoncée « pas lue ».
  const aVoies = [{ gameId: 8003, nom: "Pionnier (Préservation)" }, { gameId: 8008, nom: "Pionnière (Souvenir)" }, { gameId: 1001, nom: "March 7th (Préservation)" }, { gameId: 1005, nom: "Kafka" }];
  assert.deepEqual(voiesNonLues(aVoies, [{ gameId: 8003 }], [8007]), ["March 7th (Préservation)"]);
  assert.deepEqual(fichesDesVoies({}, [epee], sets, "d").douteux, ["Jeu d'épée"]);
  const su = fichesDesVoies({ march7p: { ...f, cone: { idJeu: "21010", s: 5 } } }, [epee], sets, "d");
  assert.deepEqual([su.douteux, su.fiches[0].cone.s], [[], 5]);
  // La Pionnière (identifiants pairs) : même fiche, même superposition déduite que le Pionnier
  const pio = (g) => {
    const l = structuredClone(lue), n = (x) => ({ ...x, point_id: g + x.point_id.slice(4) }), pr = TRACES_JEU[8001].noeuds[0];
    l.detail.avatar.item_id = l.analyse.avatar_list[0].item_id = g;
    l.detail.skills = l.detail.skills.map(n); l.detail.skills_other = [{ point_id: `${g}${pr.cle}`, cur_level: 1, progress: "Learned" }];
    l.detail.equipment = { item_id: "21026", item_name: "Ouaf ! C'est l'heure de la promenade !", cur_level: 80 };
    const [st, v] = Object.entries(pr.stats)[0], base = { hp: 2155.608, atk: 1097.208, def: 791.595 }, b = 15 + (st === "atk_pct" ? v : 0);
    l.analyse.avatar_list[0].avatar_property_summary.street_property_list = [pan(1, "PV", "2268", "0"), pan(2, "ATQ", String(Math.round(base.atk * (1 + b / 100))), "0"), pan(3, "DÉF", "792", "0"), pan(4, "VIT", "100", "0")];
    return fichesDesVoies({}, [l], sets, "d");
  };
  for (const g of ["8001", "8002"]) { const r = pio(g); assert.deepEqual([r.fiches[0].id, r.fiches[0].cone.s, r.douteux], ["mcdestru", 3, []], g); }
  const av = (item_id, is_own = true) => ({ item_id, is_own });
  assert.equal(memeCompte([av("1005"), av("8001"), av("1224"), av("1308", false)], [{ gameId: 1005 }, { gameId: 8006 }]), true);
  assert.equal(memeCompte([av("1005"), av("1308")], [{ gameId: 1005 }]), false);
  const vingt = [...Array(21).keys()].map((i) => 1300 + i);
  assert.equal(memeCompte(vingt.map((i) => av(String(i))), vingt.slice(1).map((gameId) => ({ gameId }))), true); // un perso tout juste obtenu
});

// Import HoYoLAB : libellés officiels du jeu en français (AvatarPropertyConfig + TextMapFR).
{
  const info = { 5: "Chances de coup critique", 6: "DGT CRIT", 9: "Taux de régénération d'énergie", 14: "Augm. des DGT de foudre", 12: "Augm. des DGT physiques", 10: "Chances d'app. des effets" };
  const p = (property_type, final) => ({ property_type, base: "", add: "", final });
  const { persos, inconnus } = convertirHoyolab({
    property_info: Object.fromEntries(Object.entries(info).map(([k, name]) => [k, { name, property_name_relic: name }])),
    avatar_list: [{ id: 1005, name: "Kafka", rarity: 5, rank: 2, level: 80, element: "lightning",
      properties: [p(5, "10.8%"), p(6, "50.0%"), p(9, "124.4%"), p(14, "62.9%"), p(12, "0.0%"), p(10, "77.1%")],
      ornaments: [{ id: 63145, pos: 5, name: "Sphère", level: 15, rarity: 5, main_property: { property_type: 14, value: "38.8%" }, properties: [{ property_type: 5, value: "5.8%", times: 2 }] }] }],
  });
  ok("HoYoLAB : taux CRIT, DGT « de foudre » et régénération d'énergie", () => {
    assert.deepEqual(inconnus, []);
    const st = persos[0].stats;
    assert.equal(st.cr, 10.8); assert.equal(st.dmg, 62.9); assert.equal(st.err, 24.4); assert.equal(st.ehr, 77.1);
    assert.equal(persos[0].reliques[0].main.k, "dmg_lightning"); assert.equal(persos[0].reliques[0].subs[0].k, "cr");
  });
}
{
  // « Épilogue à écrire » (8007501) : trace d'histoire du Pionnier que HoYoLAB ne cite pas (vidéo du joueur du 2026-12-23).
  ok("Trace d'histoire du Pionnier : absente de l'import = débloquée, citée au niveau 0 = verrouillée", () => {
    assert.equal(tracesImportees(8007, [{ id: "8007101", level: 1 }])[4], true);
    assert.equal(tracesImportees(8007, [{ id: "8007101", level: 1 }, { id: "8007501", level: 0 }])[4], false);
    assert.equal(tracesImportees(8007, [{ id: "8007101", level: 1 }])[2], false);
  });
}
{
  // Étoile stellaire : HoYoLAB peut rendre deux lignes pour le dernier étage (partie normale, partie Stellaire) ; la dernière lue effaçait l'autre.
  const { etoilesDepuisHoyolab } = await import("../assets/js/domain/performances.js");
  const { Compte } = await import("../assets/js/domain/compte.js");
  const lireMode = (m) => JSON.parse(readFileSync(new URL(`../data/modes/${m}.json`, import.meta.url)));
  const chaos = lireMode("chaos"), ombre = lireMode("ombre");
  const eq = (n) => ({ avatars: [1, 2, 3, 4].map((i) => ({ id: n * 10 + i })) });
  const normale = { maze_id: 5612, star_num: 3, extra_star_num: 0, is_tierce: false, round_num: 6, node_1: eq(1), node_2: eq(2) };
  const stellaire = { maze_id: 5612, star_num: 3, extra_star_num: 1, is_tierce: true, round_num: 9, node_1: eq(1), node_2: eq(2), node_3: eq(3) };
  const lire = (l, tete = {}) => etoilesDepuisHoyolab("chaos", { groups: [{ schedule_id: 1037 }], all_floor_detail: l, ...tete }, chaos);
  ok("Étoile stellaire du Chaos : gardée quel que soit l'ordre des lignes, ou sous l'id du nœud supplémentaire", () => {
    for (const l of [[normale, stellaire], [stellaire, normale], [normale, { ...stellaire, maze_id: 5613 }]]) {
      const e = lire(l);
      assert.equal(e.length, 1); assert.equal(e[0].cle, "chaos|1037|5612");
      assert.equal(e[0].val.extra, 1); assert.equal(e[0].val.noeuds.length, 2); assert.equal(e[0].val.stellaire.noeuds.length, 3);
    }
  });
  ok("Étoile stellaire : annoncée en tête de réponse ou déduite du score ; jamais inventée", () => {
    assert.equal(lire([normale], { extra_star_num: 1 })[0].val.extra, 1);
    assert.equal(lire([normale])[0].val.extra, 0);
    const n = (score) => ({ ...eq(1), score });
    const om = (s) => etoilesDepuisHoyolab("ombre", { groups: [{ schedule_id: 3022 }], all_floor_detail: [{ maze_id: 30224, star_num: 3, is_tierce: true, node_1: n(s), node_2: n(3500), node_3: n(3000) }] }, ombre)[0].val.extra;
    assert.equal(om(3700), 1); assert.equal(om(3600), 0);
  });
  ok("Record en 0 cycle : gardé à 0, et inconnu si l'étage n'a pas été joué", () => {
    assert.equal(lire([{ ...normale, round_num: 0 }])[0].val.cycles, 0);
    assert.equal(lire([{ maze_id: 5611, star_num: 3, round_num: 0 }])[0].val.cycles, null);
  });
  ok("Étoile stellaire : un nouvel import ne l'efface pas", () => {
    const c = { data: { jeu: { a: { etoiles: 3, extra: 1 } } }, modifier() {} };
    Compte.prototype.enregistrerEtoilesJeu.call(c, [{ cle: "a", val: { etoiles: 3, extra: 0, source: "hoyolab" } }]);
    assert.equal(c.data.jeu.a.extra, 1);
  });
}
{
  // Arbitrage : règles de saison (« particularités ») relues le 2026-12-25 dans Level_ChallengePeakBattle.
  const { lireParticularites } = await import("../assets/js/domain/sim/battle.js");
  const { moitiesDe, simulerMoitie } = await import("../assets/js/domain/sim/modes.js");
  const { equipePourSim } = await import("../assets/js/domain/sim/profils.js");
  const lire = (m) => JSON.parse(readFileSync(new URL(`../data/modes/${m}.json`, import.meta.url)));
  const saisons = lire("arbitrage");
  const regles = saisons.flatMap((s) => s.niveaux.flatMap((n) => [...(n.particularites || []), ...((n.difficile || {}).particularites || [])]));
  ok("Arbitrage : chaque règle de saison est lue par le moteur, sans valeur illisible", () => {
    for (const r of regles) {
      if (/^Sous bonne garde/.test(r.nom)) { assert.match(r.texte, /pas des ennemis élites/); continue; }
      const pa = lireParticularites([r]);
      assert.ok(Object.keys(pa).length, `règle non lue : ${r.nom}`);
      assert.ok(!/null/.test(JSON.stringify(pa)), `valeur illisible : ${r.nom} ${JSON.stringify(pa)}`);
    }
  });
  ok("Arbitrage : Oubli −150 % de DGT CRIT ; seules Armure tenace + et ++ reviennent à chaque phase", () => {
    assert.equal(lireParticularites([regles.find((r) => r.nom === "Oubli")]).oubli, 1.5);
    assert.equal(lireParticularites([regles.find((r) => r.nom === "Armure tenace")]).armurePhase, false);
    assert.equal(lireParticularites([regles.find((r) => r.nom === "Armure tenace++")]).armurePhase, true);
  });
  ok("Arbitrage : un combat par niveau de chaque saison, sans plantage", () => {
    const DATA = { ennemis: lire("ennemis"), capacites: lire("capacites"), calage: lire("calage"), ia: lire("ia"), corruption: lire("corruption"), boss: lire("boss") };
    const { team } = equipePourSim(["castorice", "tribbie", "rmc", "hyacine"], {});
    for (const s of saisons) for (const n of s.niveaux) for (const p of moitiesDe("arbitrage", s, n, "normal")) assert.ok(simulerMoitie(team, "arbitrage", p.niv, p.moitie, DATA, 1, 7));
  });
}

{
  // Plusieurs comptes Layrical dans le même navigateur (Discord, Google) : jamais mélangés.
  const boite = new Map();
  globalThis.localStorage = { getItem: (k) => (boite.has(k) ? boite.get(k) : null), setItem: (k, v) => boite.set(k, String(v)), removeItem: (k) => boite.delete(k) };
  const perso = (id) => ({ id, nom: id, niveau: 80, maj: "2026-12-26T00:00:00.000Z" });
  const enLigne = (uid, ...ids) => ({ ...VIDE(), joueur: { uid, hoyolab: true, maj: "2026-12-26T00:00:00.000Z" }, personnages: Object.fromEntries(ids.map((i) => [i, perso(i)])) });
  const ids = (c) => Object.keys(c.data.personnages).sort().join();
  const visiteur = (data) => { boite.clear(); const c = new Compte(); if (data) c.data = data; return c; };
  ok("comptes : changer de compte remplace les données, sans mélange, et l'ancien n'est pas écrit dans le nouveau", () => {
    const c = visiteur();
    c.prendrePour("A", enLigne("1", "aha"));
    assert.equal(c.prendrePour("B", enLigne("2", "blade")), true);
    assert.equal(ids(c), "blade"); assert.equal(c.data.joueur.uid, "2"); assert.equal(c.sale, false);
    c.prendrePour("C", null);
    assert.equal(ids(c), ""); assert.equal(new Compte().proprio, "C");
  });
  ok("comptes : une modification non envoyée est rendue quand son compte revient", () => {
    const c = visiteur();
    c.prendrePour("A", enLigne("1", "aha"));
    c.data.personnages.kafka = perso("kafka"); c.modifier("test");
    c.prendrePour("B", enLigne("2", "blade"));
    assert.equal(ids(c), "blade");
    c.prendrePour("A", enLigne("1", "aha"));
    assert.equal(ids(c), "aha,kafka"); assert.equal(c.sale, true);
  });
  ok("comptes : un visiteur jamais connecté garde ses persos ; une copie d'avant la 1.184.0 liée à HoYoLAB ne va pas dans un compte neuf", () => {
    const v = visiteur({ ...VIDE(), personnages: { seele: perso("seele") } });
    v.prendrePour("A", enLigne("1", "aha"));
    assert.equal(ids(v), "aha,seele");
    const w = visiteur(enLigne("1", "aha")); w.prendrePour("B", null);
    assert.equal(ids(w), "");
    const x = visiteur(enLigne("1", "aha")); x.prendrePour("A", enLigne("1", "aha", "kafka"));
    assert.equal(ids(x), "aha,kafka");
  });
}

ok("import HoYoLAB : eidolon Ex lu dans ex_ranks, pour tout perso ; sans ce champ, le choix à la main reste", () => {
  const av = (id, name, ex) => ({ id, name, rarity: 5, rank: 1, level: 80, element: "lightning", ranks: [], ...(ex ? { ex_ranks: ex } : {}) });
  const rang = (id, o) => ({ id, pos: 1, name: "Nom", icon: "", desc: "Fait <u>ceci</u>", is_unlocked: o });
  { // Niveaux de compétence : HoYoLAB les donne par nœud d'arbre (1309002), bonus d'eidolon compris si is_rank_work.
    const sk = (id, level, w) => ({ point_id: String(id), point_type: 2, level, is_activated: true, is_rank_work: w });
    const { persos: [r] } = convertirHoyolab({ avatar_list: [{ id: 1309, name: "Robin", rank: 3, level: 80, element: "physical", relics: [], ornaments: [], properties: [], ranks: [],
      skills: [sk(1309001, 4, false), sk(1309002, 9, true), sk(1309003, 12, true), sk(1309004, 8, false), sk(1309201, 1, false)] }], property_info: {} });
    assert.deepEqual(r.niveauxComp, { Normal: 4, BPSkill: 7, Ultra: 10, Talent: 8 });
  }
  const { persos } = convertirHoyolab({ avatar_list: [av(1308, "Achéron", [rang(130801, true)]), av(1204, "Jing Yuan", [rang(120401, false)]), av(1213, "Dan Heng • Imbibitor Lunae"), av(9999, "Futur perso", [rang(999901, true)])], property_info: {} });
  assert.deepEqual(persos.map((p) => p.exEidolon), [true, false, undefined, true]);
  assert.equal(persos[0].eidolon, 1);
  assert.deepEqual(persos[3].exJeu, { id: 999901, nom: "Nom", texte: "Fait ceci" });
  const c = { personnages: Object.fromEntries(persos.map((p) => [p.id, { ...p, exEidolon: p.gameId === "1213" || Number(p.gameId) === 1213, exMaj: "2026-12-24" }])), enregistrerPersos(l) { this.l = l; } };
  importerDansCompte(c, persos);
  assert.deepEqual(c.l.map((p) => p.exEidolon), [true, false, true, true]);
  assert.ok(c.l[0].exMaj > "2026-12-24"); assert.equal(c.l[2].exMaj, "2026-12-24");
});

ok("« Guide si meilleur » : le guide ne remplace que l'équipement nettement moins bon", () => {
  const g = buildGuide({ id: "aglaea", kit: "aglaea", nom: "Aglaé", stats: { hp: 1 } }), base = { id: "aglaea", kit: "aglaea", nom: "Aglaé" };
  const faible = { ...base, stats: { ...g.stats, cr: 40 }, sets: [] }, bon = { ...base, stats: { ...g.stats }, sets: g.sets };
  assert.ok(guideUtile(faible)); assert.equal(guideUtile(bon), null);
  const l = persosAvecBuilds({ a: faible, b: bon }, "mieux");
  assert.equal(l.a.buildUtilise, "guide"); assert.equal(l.b, bon);
  assert.equal(guideUtile({ id: "inconnu", nom: "Sans guide", stats: { hp: 1 } }), null);
});
ok2("Pionniers : chaque Voie jamais lue joue avec le guide du jeu, cône accessible", () => {
  for (let i = 8001; i <= 8010; i++) {
    const p = { id: `p${i}`, gameId: i, nom: "Pionnier", stats: {}, sets: [], cone: null, nonLu: true, eidolon: null, niveau: 80 }, b = guideUtile(p), q = guideSiNonLu(p);
    assert.ok(b && b.stats.hp > 2500 && b.stats.atk > 1000 && b.stats.spd >= 134, String(i));
    assert.ok(!/^23/.test(b.cone.idJeu)); assert.equal(q.stats.hp, b.stats.hp); assert.equal(q.sets.length, 2);
    for (const [k, v] of Object.entries(b.guide.cibles)) assert.ok(b.stats[k] >= v, `${i} ${k}`);
  }
  const lu = { id: "x", gameId: 8008, stats: { hp: 3000, atk: 1500, spd: 150 } }; assert.equal(guideSiNonLu(lu), lu);
});
const { personneDe, tousDifferents } = await import("../assets/js/domain/groupes.js");
const { vivier } = await import("../assets/js/domain/sim/recherche.js"), { explorer } = await import("../assets/js/domain/sim/exploration.js");
{
  assert.equal(personneDe({ id: "rmc", gameId: 8008 }), personneDe({ id: "mcharmo", gameId: 8005 })); assert.equal(personneDe({ id: "rmc", kit: "rmc" }), "8001");
  assert.equal(personneDe({ gameId: 1001 }), personneDe({ gameId: 1224 })); assert.notEqual(personneDe({ gameId: 1413 }), personneDe({ gameId: 1001 }));
  const st = { hp: 3000, atk: 2000, spd: 120 }, P = { rmc: { id: "rmc", kit: "rmc", gameId: 8008, stats: st }, mcharmo: { id: "mcharmo", kit: "mcharmo", gameId: 8005, stats: st, buildUtilise: "guide" }, kafka: { id: "kafka", kit: "kafka", gameId: 1005, stats: st } };
  assert.deepEqual(vivier(P), ["kafka", "rmc"]); assert.equal(vivier(P, [], { voies: true }).length, 3); assert.ok(!tousDifferents(["rmc", "mcharmo"], P));
  // Les deux Voies sont les meilleurs personnages : jamais ensemble, ni dans une équipe, ni dans deux équipes de l'étage.
  const ids = ["A1", "A2", ..."bcdefghijkl"], jouees = [];
  const r = await explorer({ ids, nb: 2, departs: [[["A1", "A2", "b", "c"]], []], mode: "chaos", essais: 300, personne: (x) => x[0], score: () => 0,
    jouer: async (l) => l.map((t) => { jouees.push(t.membres); const f = t.membres.reduce((s, x) => s + (x[0] === "A" ? 5 : 1), 0); return { choix: null, limite: 1000, l: Array.from({ length: t.n }, () => ({ v: true, p: 0, c: 1, ko: 0, av: 900 - 20 * f, pr: 1 })) }; }) });
  assert.ok(jouees.length > 50 && jouees.every((m) => !(m.includes("A1") && m.includes("A2")))); assert.ok(r.meilleures.length);
  for (const x of r.meilleures) assert.equal(new Set(x.equipes.flatMap((e) => e.membres.map((y) => y[0]))).size, 8);
  ok2("une seule Voie du Pionnier et une seule March 7th par étage", () => {});
  // Personnages imposés par le joueur : dans leur équipe à chaque combat, jamais dans l'autre ; l'autre Voie du même personnage non plus.
  const vus = [], r2 = await explorer({ ids, nb: 2, fixes: [["l"], ["A2", "k"]], departs: [[["l", "b", "c", "d"]], [["A2", "k", "e", "f"]]], mode: "chaos", essais: 300, personne: (x) => x[0], score: () => 0,
    jouer: async (l) => l.map((t) => { vus.push(t); return { choix: null, limite: 1000, l: Array.from({ length: t.n }, () => ({ v: true, p: 0, c: 1, ko: 0, av: 900 - 20 * t.membres.filter((x) => x < "h").length, pr: 1 })) }; }) });
  assert.ok(vus.length > 50 && vus.every(({ k, membres: m }) => m.includes("l") === !k && m.includes("A2") === !!k && m.includes("k") === !!k && !m.includes("A1")));
  assert.equal(r2.meilleures[0].equipes[0].membres.filter((x) => "bcdefg".includes(x)).length, 3);
  ok2("recherche autour des personnages choisis par le joueur", () => {});
}
ok2("guide officiel (HoYoLAB) : palier Avancé, avec ou sans id du jeu", () => {
  for (const p of [{ id: "phainon", gameId: 1408 }, { id: "phainon", kit: "phainon", nom: "Phaénon" }]) {
    const g = guideDe(p);
    assert.deepEqual(g.cibles, { cr: 88, cd: 160, atk: 2800 }); assert.match(g.source.nom, /HoYoLAB/); assert.equal(g.sets[0].nom, "Capitaine des mers déchaînées");
  }
});
ok2("guide du jeu : seules les pièces hors du guide changent, les sous-stats restent", () => {
  const p = { id: "rmc", kit: "rmc", gameId: 8008, element: "ice", nom: "Pionnier", sets: [{ nom: "Prisonnier enchaîné", n: 2 }], base: { hp: 1000, atk: 1000, def: 500, spd: 105 },
    stats: { hp: 3000, atk: 2000, def: 900, spd: 130, cr: 5, cd: 50, ehr: 60, err: 0, dmg: 0 }, reliques: [{ slot: 3, main: { k: "cd", v: 64.8 } }, { slot: 4, main: { k: "spd", v: 25 } }, { slot: 6, main: { k: "hp_pct", v: 43.2 } }] };
  const b = guideUtile(p);
  assert.ok(b.guide.jeu); assert.equal(b.stats.ehr, 60); assert.equal(b.reliques[0].main.k, "cd"); assert.equal(b.reliques[2].main.k, "err"); assert.ok(b.stats.err >= 19.4); assert.equal(b.stats.cd, 180); // objectif chiffré du guide
  assert.equal(guideUtile({ ...p, stats: b.stats, sets: b.sets, reliques: b.reliques }), null);
});

const { meilleureFacon } = await import("../assets/js/domain/sim/modes.js");
ok("auto ou à la main : le meilleur est choisi, l'auto reste sans gain net", () => {
  const b = (etoilesMax, gagnes, med) => ({ etoilesMax, gagnes, med });
  assert.equal(meilleureFacon({ "": b(0.5, 1, 8), robin: b(0.8, 1, 7), phainon: b(0.51, 1, 9), "phainon,robin": b(0.79, 1, 7) }, "chaos"), "robin");
  assert.equal(meilleureFacon({ "": b(1, 1, 3), robin: b(0.98, 1, 3) }, "chaos"), "");
  assert.equal(meilleureFacon({ "": b(0, 1, 3000), robin: b(0, 1, 3200) }, "ombre"), "robin");
  assert.equal(meilleureFacon({ "": b(0, 1, 3000), robin: b(0, 1, 2900) }, "ombre"), "");
});

ok("ensembles : nom brut de HoYoLAB reconnu, une seule pièce sans effet", () => {
  const brut = "{F#Libératrice}{M#Libérateur} d'un monde nouveau";
  const a = lireConfig([{ nom: brut, n: 4 }]), b = lireConfig([{ nom: "Libératrice d'un monde nouveau", n: 4 }]);
  assert.ok(a.caverne && a.caverne.quatre && !a.inconnus.length);
  assert.deepEqual(a, b);
  assert.equal(lireConfig([{ nom: "Quille brisée", n: 1 }, { nom: "Salsotto inerte", n: 1 }]).planaire, null);
  assert.equal(lireConfig([{ nom: "Prisonnier enchaîné", n: 1 }]).caverne, null);
});

const { conesDuScanner, fusionnerCones } = await import("../assets/js/domain/voeux.js");
ok3("import du sac : fichier de HSR-Scanner, meilleure superposition, 3★ ignorés, rien de retiré", () => {
  const l = (id, superimposition) => ({ id, superimposition, name: `cône ${id}` });
  const { cones, inconnus } = conesDuScanner({ light_cones: [l("23002", 1), l("21015", 2), l("21015", 5), l("20003", 5), l("99999", 1)] });
  assert.deepEqual(cones, [{ id: "j23002", s: 1, n: 1 }, { id: "j21015", s: 5, n: 2 }]);
  assert.deepEqual(inconnus, ["cône 99999"]);
  const f = fusionnerCones([{ id: "j23002", s: 3, n: 1 }, { id: "autre", s: 1, n: 1 }], cones);
  assert.deepEqual([f.liste.length, f.liste[0].s, f.ajoutes], [3, 3, 1]);
  assert.throws(() => conesDuScanner({ relics: [] }));
});

const lireJson = async (f) => JSON.parse(await (await import("node:fs/promises")).readFile(new URL(`../${f}`, import.meta.url), "utf8"));
const [formes, arbresJeu, fiches, eclats] = await Promise.all(["data/reference/arbres-forme.json", "data/reference/arbres.json", "data/reference/persos.json", "data/eidolons-img.json"].map(lireJson));
ok3("arbre des traces : chaque point a sa place officielle, aucune place partagée, éclats de tous les persos", () => {
  const VOIES = { Warrior: "Destruction", Rogue: "Chasse", Mage: "Érudition", Shaman: "Harmonie", Warlock: "Nihilité", Knight: "Préservation", Priest: "Abondance", Memory: "Souvenir", Elation: "Allégresse" };
  for (const p of Object.values(fiches.persos)) {
    const f = formes[p.id] || formes[VOIES[p.voie]], places = (arbresJeu[p.id] || []).map((x) => String(f.points[x.a]));
    assert.ok(places.length && !places.includes("undefined"), p.nom);
    assert.equal(new Set(places).size, places.length, p.nom);
    assert.ok(eclats.includes(p.id), `éclats de ${p.nom}`);
    assert.ok(!p.eidolons.some((e) => e.texte.includes("#{")), p.nom);
  }
});
/* --- Personnages Novaflare : textes et version du compte (1.241.0) --- */
const { readFileSync: lireF, readdirSync: dossier } = await import("node:fs");
const { NIVEAUX_COMP } = await import("../assets/js/domain/sim/niveaux-comp.js");
const { TRACES_ORIGINE, tracesDe } = await import("../assets/js/domain/sim/traces-jeu.js");
const NOVA = Object.keys(NIVEAUX_COMP).filter((i) => NIVEAUX_COMP[i].some((c) => c.id === `1${i}${c.id.slice(-2)}` && !c.type.startsWith("Memo")));
ok3("Novaflare : la fiche montre les textes renforcés, la version d'origine reste à part", () => {
  assert.equal(NOVA.length, 10, NOVA.join(" "));
  const net = (s) => s.replace(/[^\p{L}\p{N}]/gu, ""), regles = dossier(new URL("../docs/regles", import.meta.url));
  for (const i of NOVA) {
    const p = fiches.persos[i], o = p.origine, doc = net(lireF(new URL(`../docs/regles/${regles.find((f) => f.startsWith(i))}`, import.meta.url), "utf8")); // relu à part dans les fichiers du jeu
    assert.ok(o && p.competences.every((c) => c.id.startsWith(`1${i}`)) && o.competences.every((c) => c.id.startsWith(i)), p.nom);
    assert.equal(p.eidolons.length, 6);
    for (const e of p.eidolons) assert.ok(doc.includes(net(e.texte)), `${p.nom} E${e.rang} : ${e.texte}`);
    assert.ok(o.eidolons.some((e) => !doc.includes(net(e.texte))), `${p.nom} : eidolons d'origine`);
    for (const q of arbresJeu[i]) for (const s of q.sk || []) assert.ok(p.competences.some((c) => c.id === s), `${p.nom}, arbre : ${s}`);
    assert.ok(tracesDe(i, { renforce: false }) === TRACES_ORIGINE[i] && tracesDe(i, {}).majeures[1].id.startsWith(`1${i}`), p.nom);
  }
});
ok3("Novaflare : HoYoLAB dit quelle version le compte joue", () => {
  const lire = (id, champs, arbre) => convertirHoyolab({ avatar_list: [{ id, name: "x", rank: 0, level: 80, element: "imaginary", relics: [], ornaments: [], properties: [], ranks: [], skills: [{ point_id: `${arbre}001`, level: 6 }], ...champs }] }).persos[0].renforce;
  assert.equal(lire(1004, { cur_enhanced_id: 1 }, 11004), true);
  assert.equal(lire(1004, { cur_enhanced_id: 0 }, 1004), false);
  assert.equal(lire(1004, { cur_enhanced_id: 0 }, 11004), true, "arbre renforcé : version Novaflare");
  assert.equal(lire(1004, {}, 1004), undefined, "réponse muette : rien n'est changé");
  assert.equal(lire(1308, { cur_enhanced_id: 0 }, 1308), undefined, "pas de version Novaflare");
});
/* --- Arrivée des personnages à l'import (1.204.0) --- */
const { taille, changement, enTrop } = await import("../assets/js/domain/arrivee.js");
ok3("arrivée : les icônes tiennent à l'écran, avec le titre et le bouton", () => {
  for (const [n, larg, haut] of [[65, 390, 844], [65, 390, 664], [101, 412, 915], [65, 1280, 720], [1, 1920, 1080]]) {
    const s = taille(n, larg, haut), rangs = Math.ceil(n / Math.floor((Math.min(1000, larg - 32) + 6) / (s + 6)));
    assert.ok(s >= 26 && s <= 76, `${n} ${larg}x${haut} : ${s}`);
    assert.ok(rangs * (s + 6) < haut - 200, `${n} ${larg}x${haut} : ${rangs} rangs de ${s}`);
  }
});
ok3("arrivée : nouveau, mis à jour ou inchangé depuis le dernier import", () => {
  const rel = (v, set = "A") => ({ slot: 1, set, niveau: 15, main: { k: "hp", v: 705 }, subs: [{ k: "cr", v }] });
  const p = { id: "kafka", gameId: 1005, nom: "Kafka", source: "hoyolab", niveau: 80, eidolon: 0, cone: { idJeu: "1", s: 1, niveau: 80 }, reliques: [rel(3)], niveauxComp: { Ultra: 9 } };
  const avant = { kafka: p };
  assert.equal(changement({}, p), null, "premier import");
  assert.equal(changement(avant, { ...p, reliques: [rel(3.2)] }), null, "arrondi");
  assert.deepEqual(changement(avant, { ...p, id: "robin", gameId: 1309, nom: "Robin" }), { nouveau: true });
  assert.deepEqual(changement(avant, { ...p, cone: { idJeu: "2", s: 1, niveau: 80 }, reliques: [rel(3, "B")], niveauxComp: { Ultra: 10 } }), { quoi: ["cône", "reliques", "traces"] });
  assert.equal(changement({ kafka: p, m: { ...p, id: "m", gameId: 1001, nom: "March 7th", nonLu: true } }, { ...p, id: "m", gameId: 1001, nom: "March 7th", eidolon: 6 }), null, "jamais lue");
});
ok3("arrivée : personnages inconnus de HoYoLAB, sauf Voies liées et déjà gardés", () => {
  const f = (id, gameId, x = {}) => ({ id, gameId, nom: id, ...x });
  const c = { kafka: f("kafka", 1005), saber: f("saber", 1014), archer: f("archer", 1015, { garde: true }), robin: f("robin", 1309, { source: "hoyolab" }), chasse: f("chasse", 1224), pionnier: f("pionnier", 8005) };
  assert.deepEqual(enTrop(c, [f("kafka", 1005)]).map((p) => p.id), ["saber"]);
  assert.deepEqual(enTrop(c, []), [], "réponse vide : rien à proposer");
});
ok3("Voies en arrière-plan : rien de changé, supprimé ou ajouté entre-temps n'est écrasé", () => {
  const p = (id, gameId, x = {}) => ({ id, gameId, nom: id, eidolon: 0, nonLu: true, ...x });
  const avant = { a: p("a", 1001), b: p("b", 8003), c: p("c", 8005) }, lue = [p("a", 1001, { eidolon: 6, nonLu: false }), p("b", 8003), p("c", 8005), p("d", 8007)];
  const garde = (l) => voiesIntactes(avant, l, lue).map((f) => f.id);
  assert.deepEqual(garde({ ...avant, a: { ...avant.a, notes: "à moi", maj: "x" } }), ["a", "b", "c", "d"], "une note n'empêche rien");
  assert.deepEqual(garde({ a: p("a", 1001, { cone: { idJeu: "1" } }), b: p("b", 8003, { eidolon: 4 }), d: p("d", 8007) }), ["b"], "a rééquipée, eidolon de b lu dans un record, c supprimée, d ajoutée");
});
const { navigateur, extensionVieille, VERSION_EXT } = await import("../assets/js/domain/extension.js");
ok3("extension : fiche du magasin ou installation à la main selon le navigateur", () => {
  const manifeste = (f) => JSON.parse(readFileSync(new URL(`../extension/${f}`, import.meta.url), "utf8")).version;
  assert.deepEqual([manifeste("manifest.json"), manifeste("manifest.firefox.json")], [VERSION_EXT, VERSION_EXT]);
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
  const vu = (ua, o) => { const n = navigateur(ua, o); return [n.nom, !!n.magasin, n.mobile]; };
  assert.deepEqual(vu(chrome), ["Chrome", false, false]);
  assert.deepEqual(vu(chrome, { brave: true }), ["Brave", false, false]);
  assert.deepEqual(vu(`${chrome} Edg/140.0`), ["Edge", true, false]);
  assert.deepEqual(vu(`${chrome} OPR/120.0`, { marques: "Opera GX" }), ["Opera GX", false, false]);
  assert.deepEqual(vu("Mozilla/5.0 (Android 15; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0"), ["Firefox", true, true]);
  assert.deepEqual(["Android 15; Mobile", "iPhone; CPU iPhone OS 18_0 like Mac OS X"].map((x) => { const n = navigateur(`Mozilla/5.0 (${x}) Safari/604.1`); return [n.mobile, n.android]; }), [[true, true], [true, false]]);
  assert.equal(extensionVieille("1.3.0", navigateur(chrome)), true);
  assert.equal(extensionVieille("1.3.0", navigateur("Firefox/142.0")), false, "Firefox la met à jour seul");
});
const { confier, TEXTES } = await import("../assets/js/domain/calcul.js");
ok3("recherche : les données de combat partent une seule fois vers chaque cœur, en texte", () => {
  const ennemis = { a: 1 }, DATA = { ennemis, aideAha: 2 }, recus = [], w = { postMessage: (m) => recus.push(m) };
  TEXTES.set(ennemis, '{"a":1}');
  confier(w, { id: 0, type: "mode-membre", data: { DATA, k: 0 } });
  confier(w, { id: 1, type: "mode-membre", data: { DATA, k: 1 } });
  confier(w, { id: 2, type: "mode-eval", data: { k: 2 } });
  assert.deepEqual(recus, [
    { type: "data", objets: { aideAha: 2 }, textes: { ennemis: '{"a":1}' } },
    { id: 0, type: "mode-membre", data: { k: 0 }, garde: true },
    { id: 1, type: "mode-membre", data: { k: 1 }, garde: true },
    { id: 2, type: "mode-eval", data: { k: 2 }, garde: false },
  ]);
  confier(w, { id: 3, type: "mode", data: { DATA: { ennemis } } });
  assert.equal(recus.length, 6, "autres données : renvoyées");
});
const { importerEtoilesJeu } = await import("../assets/js/ui/reglages.js");
{
  const appels = [], refus = new Set(["fiction,false"]);
  let enVol = 0, max = 0;
  const nuage = { hoyolab: async ({ quoi, ancien }) => {
    appels.push(`${quoi},${ancien}`); max = Math.max(max, ++enVol);
    await new Promise((r) => setTimeout(r, 5)); enVol--;
    if (refus.delete(`${quoi},${ancien}`)) throw new Error("trop de demandes");
    if (quoi === "ombre" && !ancien) throw new Error("panne");
    return { data: {} };
  } };
  const vrai = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => [] });
  const { texte } = await importerEtoilesJeu(nuage, { data: {}, personnages: {}, enregistrerEtoilesJeu: (l) => l.length });
  globalThis.fetch = vrai;
  ok3("étoiles : quatre modes en même temps, une demande refusée refaite, une panne n'arrête pas les autres", () => {
    assert.equal(max, 4);
    assert.equal(new Set(appels).size, 8);
    assert.equal(appels.filter((a) => a === "fiction,false").length, 2);
    assert.ok(texte.includes("Fantômes : panne") && !texte.includes("Fiction pure :"), texte);
  });
}

ok("personnages triés comme en jeu : niveau, élévation, rareté, élément, puis les plus récents", () => {
  const p = (gameId, element, rarete = 5, niveau = 80, elevation) => ({ gameId, element, rarete, niveau, elevation });
  const attendu = [p(1408, "phys"), p(1309, "phys"), p(1310, "fire"), p(1401, "ice"), p(1308, "lightning"), p(1412, "wind"), p(1407, "quantum"), p(1305, "imag"),
    p(1301, "fire", 4), p(1211, "lightning", 5, 70, 6), p(1104, "ice", 5, 70, 5), p(1215, "phys", 4, 70, 5)];
  assert.deepEqual([...attendu].reverse().sort(ordreJeu), attendu);
});

{
  const { rang, SEUILS } = await import("./tierlist/publier.mjs");
  const { compteReference, ROLLS_REF } = await import("./tierlist/reference.mjs");
  const { roster } = await import("./tierlist/combats.mjs");
  const lireTl = (f) => JSON.parse(readFileSync(new URL(`../data/tierlist/${f}.json`, import.meta.url), "utf8")), I = lireTl("index"), P = Object.values(compteReference()), ids = new Set(P.map((p) => p.gameId));
  ok("tier list : même budget de sous-stats pour tous les persos de référence", () => {
    for (const p of P) assert.ok(Object.values(p.rolls).reduce((a, b) => a + b, 0) <= ROLLS_REF && p.stats.hp > 0, p.id);
  });
  ok("tier list : chaque rang vient de son chiffre, dans l'ordre, et tous les persos y sont", () => {
    for (const { id } of I.versions) {
      const T = lireTl(id);
      assert.deepEqual(T.seuils, SEUILS);
      assert.deepEqual(Object.keys(T.modes), ["chaos", "fiction", "ombre", "arbitrage"]);
      for (const [r, g] of Object.entries(T.global)) {
        const k = r === "attaquant" ? r : "allie";
        for (const a of g.liste) assert.equal(a.rang, rang(a.v, "global"), `${id} ${r} ${a.id}`);
        assert.deepEqual(g.liste.map((a) => a.v), g.liste.map((a) => a.v).sort((a, b) => b - a));
        Object.values(T.modes).forEach((m, i) => {
          for (const a of m[r].liste) {
            assert.equal(a.rang, rang(a.v, k), `${id} ${r} ${a.id}`);
            assert.equal(a.rang, g.liste.find((x) => x.id === a.id && !x.ex === !a.ex).rangs[i]);
            assert.ok(a.equipes.length && a.equipes.every((e) => e[0] in T.paliers), `${id} ${a.id}`);
            // Attaquant : [palier, équipe…]. Allié : [palier, attaquant, avec lui, sans lui].
            for (const [avec, sans] of a.equipes.map((e) => (r === "attaquant" ? [e.slice(1)] : [e[2], e[3]]))) {
              assert.ok(avec[0].includes(a.id) && avec[0].every((y) => ids.has(y)) && !sans?.[0].includes(a.id), `${id} ${a.id}`);
            }
          }
        });
      }
      if (id === I.versions[0].id) assert.deepEqual(Object.values(roster()).map((p) => p.gameId).filter((y) => !Object.values(T.global).some((g) => g.liste.some((a) => a.id === y))), [], "persos absents");
    }
  });
}

/* --- Page Pulls : répartition, classement, équipement d'un personnage absent --- */
{
  const { repartir, classer, cleSaison, valeurPassee, rollsDuCompte, ROLLS_DEFAUT, BancAvenir, equipesAidees, tempsCombat, tempsEquipe, resultat } = await import("../assets/js/domain/avenir.js");
  const eq = (k, m, t) => ({ k, membres: m.split(""), t, l: Array(4).fill({ v: 1, av: Math.exp(t) }), limite: 450 }), id = (x) => x;
  ok("Pulls : la répartition n'emploie personne deux fois", () => {
    const r = repartir([eq(0, "abcd", 1), eq(0, "efgh", 2), eq(1, "abij", 1), eq(1, "klmn", 5)], 2, id);
    assert.deepEqual(r.map((e) => e.membres.join("")), ["efgh", "abij"]);
    assert.equal(repartir([eq(0, "abcd", 1), eq(1, "defg", 1)], 2, id), null);
  });
  {
    const { garderCombats, partager } = await import("../assets/js/domain/calcul.js"), perso = (atk) => ({ id: "seele", nom: "Seele", kit: "seele", niveau: 80, eidolon: 0, stats: { hp: 3000, atk, def: 1000, spd: 130, cr: 60, cd: 150 } });
    const connus = new Map(), joues = [], jouer = async (t) => t.map((x) => { joues.push(x.data.deb); return { l: [{ v: x.data.deb }] }; }), t = (deb, avec = null) => ({ type: "mode-eval", data: { k: 0, membres: ["seele"], deb, avec } });
    const a = await garderCombats(jouer, connus, { seele: perso(3000) }).coeur([t(1), t(2), t(3, "x")]);
    a[0].l.push("ajout de l'appelant");
    const b = await garderCombats(jouer, connus, { seele: { ...perso(3000), maj: "2027-01-01" } }).coeur([t(2), t(4), t(1), t(3, "x")]);
    await garderCombats(jouer, connus, { seele: perso(3100) }).coeur([t(1)]);
    ok("Pulls : un combat déjà joué est relu dans le bon ordre, rejoué si l'équipement a changé ou si le personnage est à l'essai", () => {
      assert.deepEqual(joues, [1, 2, 3, 4, 3, 1]);
      assert.deepEqual(b.map((x) => x.l.map((y) => y.v)), [[2], [4], [1], [3]]);
    });
    const ordre = [], w = () => ({ postMessage(m) { if (m.type !== "mode-eval") return; ordre.push(m.data.nom); setTimeout(() => this.onmessage({ data: { type: "fin", res: m.data.nom } }), m.data.ms); } });
    const pour = partager([w(), w()]), lot = (...l) => l.map(([nom, ms]) => ({ type: "mode-eval", data: { nom, ms } }));
    const r = await Promise.all([pour(1)(lot(["b1", 1], ["b2", 1], ["b3", 1])), pour(0)(lot(["a1", 1], ["a2", 20])), pour(2)([])]);
    ok("Pulls : les cœurs libres passent à une autre saison, la première de la liste d'abord, et chaque série garde son ordre", () => {
      assert.deepEqual(r, [["b1", "b2", "b3"], ["a1", "a2"], []]);
      assert.equal(ordre.indexOf("b3"), 4, "a1 et a2 passent devant b3");
    });
  }
  ok("Pulls : entre deux appareils, le résultat le plus complet, ou le dernier si le compte a changé", () => {
    const r = (x) => ({ methode: 4, sig: "s", cle: "c", n: 10, date: 1, ...x }), g = (a, b) => [fusionner({ ...VIDE(), pulls: a }, { ...VIDE(), pulls: b }), fusionner({ ...VIDE(), pulls: b }, { ...VIDE(), pulls: a })].map((x) => x.pulls);
    for (const [a, b] of [[r({ n: 90 }), r({ date: 2 })], [r({ sig: "t", date: 2 }), r({ n: 90 })], [r({ methode: 5 }), r({ date: 2, n: 90 })], [r({}), undefined]]) assert.deepEqual(g(a, b), [a, a]);
  });
  ok("Moteur : aucun mélange par un tri au hasard (le résultat changerait d'un navigateur à l'autre)", () => {
    for (const f of readdirSync(new URL("../assets/js/domain/sim/", import.meta.url))) assert.ok(!/^(?!\s*\/\/).*sort\(\(\) =>/m.test(readFileSync(new URL(`../assets/js/domain/sim/${f}`, import.meta.url), "utf8")), f);
  });
  ok("Pulls : les équipes gardées pour un nœud en comptent de jouables à côté de l'autre", () => {
    const b = new BancAvenir({ mode: "chaos", nb: 2, vus: [eq(0, "abcd", 1), eq(0, "abce", 1.1), eq(0, "efgh", 2), eq(1, "abij", 0.5), eq(1, "klmn", 5)], jouer: null, personne: id });
    assert.deepEqual(b.choisir(b.sans, 0, 1).map((e) => e.membres.join("")), ["abcd", "efgh"]);
  });
  {
    const e = (k, m, t) => ({ ...eq(k, m, t), l: Array(8).fill(t) });
    const b = new BancAvenir({ mode: "chaos", nb: 2, vus: [eq(0, "abcd", 1), eq(0, "ebcd", 3), eq(1, "ebcd", 1.2), eq(1, "abcd", 1)], jouer: async () => [], personne: id });
    b.avec = new Map([["x", [e(0, "exbc", 2), e(1, "exbc", 1.1)]]]);
    b.finale = async (l) => l.map((y) => Array(8).fill(y.t));
    const [[a, v]] = await b.aide("x", ["e"]);
    b.avec = new Map([["x", [e(1, "axbc", 0.9), e(1, "aexc", 0.9)]]]);
    const r = await b.aide("x", ["a", "e"]), g = Math.round((1 - Math.exp(-0.1)) * 100);
    ok("Pulls : un attaquant d'appoint ne fait pas gagner de points à l'équipe d'un meilleur", () => assert.deepEqual(r.map((y) => [y[0], Math.round(y[1] * 100)]), [["a", g], ["e", g]]));
    ok("Pulls : un attaquant ne compte que sur le nœud où il jouerait, pas là où il est loin des autres", () => assert.deepEqual([a, Math.round(v * 100)], ["e", 10], "nœud 1 (10 %), pas nœud 0 (63 %)"));
  }
  ok("Pulls : chaque combat garde ses cycles ou ses points", () => {
    const l = [{ c: 3, p: 100, v: 1 }, { c: 6, p: 300, v: 0 }];
    assert.deepEqual([resultat("chaos", l), resultat("arbitrage", l).r, resultat("fiction", l).r, resultat("ombre", l).r], [{ r: 4.5, v: 0.5 }, 4.5, 200, 200]);
  });
  ok("Pulls : écart dans le bruit = même place ; aucun gain = dernier", () => {
    const l = classer({ chaos: { a: { g: 0.1, et: 0.03, aide: [] }, b: { g: 0.09, et: 0.03, aide: [] }, c: { g: 0.02, et: 0.03, aide: [] } } }, ["c", "b", "a"]);
    assert.deepEqual(l.map((x) => [x.id, x.place]), [["a", 1], ["b", 1], ["c", 3]]);
    const enCours = { chaos: { a: { g: 0.1, et: 0.03, aide: [] } } };
    assert.deepEqual(classer(enCours, ["a", "b"], ["a"]).map((x) => x.id), ["a"], "calcul en cours : personnages déjà faits");
    assert.equal(classer({ chaos: { a: { g: 0.2, et: 0, aide: [] }, b: { g: 0, et: 0, aide: [] } }, fiction: { a: { g: 0, et: 0, aide: [] } } }, ["a", "b"])[0].g, 0.2, "une saison en cours de calcul ne compte pas");
  });
  ok("Pulls : deux attaquants de la même équipe comptent une fois ; chaque équipe aidée ajoute son gain à la note", () => {
    assert.deepEqual(equipesAidees([["aha", 0.4, ["aha", "sw"]], ["sw", 0.4, ["aha", "sw"]], ["kafka", 0.1, ["kafka"]]]), [[0.4, ["aha", "sw"]], [0.1, ["kafka"]]]);
    const l = classer({ chaos: { a: { g: 0.1, et: 0.03, aide: [] }, b: { g: 0.09, et: 0.03, aide: [["kafka", 0.1, ["kafka"]]] }, c: { g: 0, et: 0, aide: [] }, d: { g: 0, et: 0, aide: [["aha", 0.05, ["aha"]]] } } }, ["a", "b", "c", "d"]);
    assert.deepEqual(l.map((x) => [x.id, x.place]), [["b", 1], ["a", 2], ["d", 3], ["c", 4]]);
  });
  ok("Pulls : à gain égal, qui aide son équipe passe devant qui fait les dégâts lui-même", () => {
    const l = classer({ chaos: { a: { g: 0.3, et: 0, aide: [["kafka", 0.5, ["kafka"]]], part: 0.9 }, b: { g: 0.3, et: 0, aide: [["kafka", 0.5, ["kafka"]]], part: 0 } } }, ["a", "b"]);
    assert.deepEqual(l.map((x) => [x.id, Math.round(x.note * 100)]), [["b", 80], ["a", 35]]);
  });
  ok("Pulls : à points presque égaux, même place", () => {
    const x = (...g) => g, S = { perle: x(0.5, 0.0, 0.4, 0.02), robin: x(0.0, 0.3, 0.02, 0.12), avw: x(0.11, 0.1, 0.11, 0.108), nul: x(0, 0, 0, 0) }, p = {};
    for (const i of [0, 1, 2, 3]) p[cleSaison("chaos", i)] = Object.fromEntries(Object.entries(S).map(([k, g]) => [k, { g: g[i], et: 0, aide: [] }]));
    const l = Object.fromEntries(classer(p, Object.keys(S)).map((y) => [y.id, y.place]));
    assert.ok(l.perle === 1 && l.robin === l.avw && l.nul === 4, JSON.stringify(l));
  });
  ok("Pulls : la note est la moyenne des saisons, le gain affiché celui des saisons en cours", () => {
    const x = (g) => ({ g, et: 0, aide: [] }), l = classer({ chaos: { a: x(0.2), b: x(0.1) }, "chaos+1": { a: x(0), b: x(0.12) }, "chaos+2": { a: x(0), b: x(0.11) } }, ["a", "b"]);
    assert.deepEqual(l.map((y) => [y.id, Math.round(y.note * 1000), y.g]), [["b", 110, 0.1], ["a", 67, 0.2]]);
    assert.deepEqual(l.map((y) => y.place), [1, 1], "a change trop d'une saison à l'autre");
    assert.deepEqual(Object.keys(l[0].modes), ["chaos"]);
  });
  ok("Pulls : la tier list remplace trois saisons passées par mode, sans ajouter de points", () => {
    const x = (g) => ({ g, et: 0, aide: [] }), p = { chaos: { a: x(0.2), b: x(0), beta: x(0.1) }, "chaos+1": { a: x(0.2), b: x(0), beta: x(0.1) } }, r = (l) => Object.fromEntries(l.map((y) => [y.id, Math.round(y.note * 1000) / 1000]));
    assert.deepEqual(r(classer(p, ["a", "b", "beta"], undefined, { a: 0.35, b: 0.85, beta: null })), { a: 0.08, b: 0.12, beta: 0.1 }, "2 saisons jouées + 3 : a = 2/5 × 0,2 ; un inconnu garde sa moyenne");
    assert.deepEqual(r(classer({ chaos: { a: x(0), b: x(0) } }, ["a", "b"], undefined, { a: 0.9, b: 0.5 })), { a: 0, b: 0 }, "personne n'aide ce compte : la tier list ne crée pas de points");
    const I = { versions: [{ id: "v3" }, { id: "v2" }, { id: "v1" }], rangs: { a: { v3: ["S", 0.9], v2: ["A", 0.6], v1: ["A", 0.8] }, neuf: { v3: ["S", 0.9] } } };
    assert.deepEqual([valeurPassee(I, "a"), valeurPassee(I, "neuf"), valeurPassee(I, "beta"), valeurPassee(undefined, "a")], [0.7, 0.9, null, null], "la tier list de la saison en cours ne compte que seule");
  });
  ok("Pulls : une équipe tombée recommence, elle ne dure pas jusqu'à la limite", () => {
    assert.equal(tempsCombat("chaos", { v: 0, av: 500, pr: 0.5 }, 3000), 1500);
    assert.equal(tempsCombat("chaos", { v: 0, av: 3000, pr: 0.5 }, 3000), 6000);
  });
  ok("Pulls : à rythme égal, une équipe qui tombe n'est jamais notée mieux qu'une équipe qui survit", () => {
    const L = 3000, v = { v: 1, av: 1000, pr: 1 }, geo = (l) => Math.exp(tempsEquipe("chaos", l, L).reduce((s, t) => s + Math.log(t), 0) / l.length);
    const tombe = (pr) => ({ v: 0, av: 1000 * pr, pr }), notes = [0, 1, 2, 3, 4].map((n) => geo([v, v, v, v].map((x, i) => (i < n ? tombe(0.5) : x))));
    assert.equal(Math.round(notes[0]), 1000);
    notes.slice(1).forEach((x, i) => assert.ok(x > notes[i], "plus elle tombe, plus elle est lente"));
    for (const pr of [0.05, 0.3, 0.6, 0.95]) assert.ok(geo([tombe(pr), v, v, v]) > 1000 && geo([tombe(pr), tombe(pr)]) > 1000);
    const jamais = (av) => geo([1, 1, 1, 1].map(() => ({ v: 0, av, pr: av / 3200 }))); // jamais gagné, même rythme : tenir plus longtemps ne pénalise pas
    assert.ok(jamais(1500) <= jamais(300) + 1e-6);
    // Jamais gagné : au plus 9 fois un combat plein, et 64 combats ne pénalisent pas plus que 4.
    const t = (n) => geo(Array.from({ length: n }, () => tombe(0.5)));
    assert.equal(Math.round(t(4)), 9000);
    assert.equal(Math.round(t(64)), 9000);
  });
  ok("Pulls : qualité des reliques = médiane du compte", () => {
    const p = (n) => ({ reliques: Array.from({ length: 6 }, () => ({ subs: [{ k: "cr", n }, { k: "def", n: 9 }] })) });
    assert.equal(rollsDuCompte({ a: p(1) }, () => ["cr"]), ROLLS_DEFAUT);
    assert.equal(rollsDuCompte({ a: p(2), b: p(3), c: p(4), d: p(4), e: p(5) }, () => ["cr"]), 24);
  });
  const { visageDe } = await import("../assets/js/ui/cadrages.js");
  ok("illustrations : le visage de chaque personnage est relevé (cadrages.js)", () => {
    const source = readFileSync(new URL("../assets/js/ui/cadrages.js", import.meta.url), "utf8").split("const V = {")[1];
    for (const x of Object.keys(JSON.parse(readFileSync(new URL("../data/reference/persos.json", import.meta.url))).persos)) assert.ok(source.includes(`${x}: [`) && visageDe(x).every((v) => v > 0 && v < 1), x);
  });
  ok("Pulls : bannières lisibles, dates dans l'ordre, source citée", () => {
    const b = JSON.parse(readFileSync(new URL("../data/bannieres.json", import.meta.url)));
    for (const x of b.liste) { assert.match(x.source, /^https:/, x.id); if (x.fin) assert.ok(Date.parse(x.fin) > Date.parse(x.debut), x.id); else assert.equal(x.debut === null, x.type === "beta", x.id); }
    assert.match(b.suite.version, /^\d+\.\d+$/); assert.ok(Date.parse(b.suite.debut) > 0);
  });
}

/* --- Note du build : banc, améliorations utiles, calcul --- */
{
  const { preparerNote, finirNote, mesuresDe, partiesDuBanc, lignesClassement, categories, rangDe, ordreCartes, objectifs, objectifsDe, SEUILS, STATS, COMBATS } = await import("../assets/js/domain/note.js");
  const { tempsEquipe } = await import("../assets/js/domain/avenir.js");
  const { compteReference } = await import("./tierlist/reference.mjs");
  const lireD = (f) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), "utf8"));
  const banc = lireD("reference/banc-note"), persos = lireD("reference/persos").persos, cones = Object.values(lireD("reference/cones").cones), parties = partiesDuBanc(banc, Object.fromEntries(Object.keys(banc.saisons).map((m) => [m, lireD(`modes/${m}`)])));
  const styles = lireD("reference/styles").styles, livres = lireD("reference/temps-note");
  const P = compteReference(), D = { banc, persos, cones, parties, styles }, tout = D;
  /** Résultats inventés : `f(tâche)` → { av } pour le banc, { dg } pour l'épreuve. */
  const jouees = (x, f) => x.taches.map((y) => ({ limite: 1e4, l: Array(y.n).fill({ v: 1, p: 40000, ...f(y) }) }));
  ok("note : banc de la dernière tier list, une équipe de quatre par mode, barème décroissant", () => {
    assert.equal(banc.version, lireD("tierlist/index").versions[0].id, "relancer tools/tierlist/banc.mjs");
    for (const [x, e] of Object.entries(banc.equipes)) for (const [mode, m] of Object.entries(e)) assert.ok(parties[mode].length && new Set(m).size === 4 && m.includes(x) && m.every((y) => P[y]), `${x} ${mode}`);
    assert.ok(SEUILS.length === 7 && SEUILS.every((v, i) => !i || v < SEUILS[i - 1]) && banc.appoint.every((x) => banc.equipes[x]));
  });
  const { temoin } = await import("./tierlist/temoin.mjs");
  ok("note : même calcul que les notes déjà classées", () => {
    assert.equal(temoin(banc), banc.calcul, "le moteur a changé : lancer node tools/tierlist/temoin.mjs, les anciennes notes sortiront du classement");
    assert.ok(banc.calcul.length <= 12, "colonne banc de supabase/classement.sql");
  });
  ok("note : le panneau rend les améliorations posées, et un autre cône ne les change pas", () => {
    for (const x of ["castorice", "acheron", "luocha"]) for (const rolls of [0, 12, 26]) for (const cone of ["guide", "accessible"]) {
      const p = compteReference({ rolls, cone })[x], pose = Object.values(p.rolls).reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(preparerNote(p, D).utiles - pose) < 0.2, `${x} ${rolls} ${cone}`);
    }
  });
  ok("note : la référence vaut 100 % et S ; deux fois plus vite vaut 200 % et SSS ; eidolons comparés à part", () => {
    const D = { ...tout, styles: {} }, note = (p, t) => { const x = preparerNote(p, D); return finirNote(x, jouees(x, (y) => ({ av: x.l[0].refNue === y.m ? 2000 : t[["moi", "ref", "egal"].find((k) => x.l[0][k] === y.m)] }))); };
    assert.equal(preparerNote(P.castorice, D).mesures.length, 2, "la référence, avec et sans reliques, n'est pas jouée deux fois");
    assert.deepEqual(preparerNote(P.castorice, tout).mesures.map((m) => m.cases.length), [20, 20, 10, 10, 10, 10, 10], "ses autres équipes, chacune avec son guide, sur un combat du banc sur deux");
    const autre = { ...P.castorice, stats: { ...P.castorice.stats, hp: 9000 } };
    assert.deepEqual([note(P.castorice, { moi: 500 }).rang, note(autre, { moi: 250, ref: 500 }).rang], ["S", "SSS"]);
    const r = note({ ...autre, eidolon: 2 }, { moi: 300, ref: 600, egal: 300 });
    assert.deepEqual([r.force, r.reliques, r.rang].map((v) => (v.toFixed ? Number(v.toFixed(6)) : v)), [2, 1, "S"]);
    assert.equal(preparerNote({ ...P.castorice, stats: {} }, D), null);
  });
  ok("note : une équipe qui tombe paie ses essais perdus, comptés sur tous les combats de la case", () => {
    const x = preparerNote(P.acheron, { ...tout, styles: {} }), t = x.taches.findIndex((y) => y.mode === "chaos"), { m, c } = x.taches[t], L = 3000;
    const res = x.taches.map((y) => ({ limite: L, l: Array.from({ length: y.n }, (_, i) => (i % 2 ? { v: 0, av: 400, pr: 0.5, p: 40000 } : { v: 1, av: 800, pr: 1, p: 40000 })) }));
    const attendu = tempsEquipe("chaos", res[t].l, L).reduce((s, v) => s + Math.log(v), 0) / x.taches[t].n;
    assert.ok(Math.abs(mesuresDe(x, res)[x.mesures[m].cle][c] - attendu) < 1e-3 && attendu > Math.log(1000));
  });
  ok("note : objectifs du guide pour les soutiens, la survie et les attaquants d'appoint ; les atteindre donne S, une stat en trop n'en rachète pas une autre", () => {
    // Les objectifs montrés sont ceux du guide de l'équipe retenue : son propre équipement les atteint.
    const selon = (x, rolls) => compteReference({ rolls, seul: P[x].gameId, guide: ((styles[x] || [])[0] || {}).guide || null })[x];
    for (const x of Object.keys(banc.equipes)) {
      const lui = selon(x), { role, objectifs: o } = preparerNote(lui, D);
      assert.equal(!!o, role !== "attaquant" || banc.appoint.includes(x), x);
      assert.deepEqual(objectifsDe(lui, D), o, x);
      if (o) { assert.equal(rangDe({ objectifs: o })[0], "S", `${x} ${o.v}`); assert.ok(preparerNote(selon(x, 0), D).objectifs.v < 0.95, `${x} ${preparerNote(selon(x, 0), D).objectifs.v}`); }
    }
    const avec = (x, s) => objectifs({ ...P[x], stats: { ...P[x].stats, ...s } }, P[x], "soutien").v;
    assert.ok(avec("tribbie", { cd: 400, cr: 5 }) < 0.8);
    assert.ok(avec("ruanmei", { brk: 400 }) > 1.05 && Math.abs(avec("ruanmei", { spd: 300 }) - 1) < 0.02);
    const { err, ...sans } = P.robin.stats, r = objectifs({ ...P.robin, stats: sans }, P.robin, "soutien");
    assert.ok(r.v >= 0.99 && r.l.find((x) => x[0] === "err")[1] === null, "une stat jamais lue ne compte pas");
    const sansGuide = { ...D, styles: {} }, err2 = (d) => objectifsDe(P.ruanmei, d).l.some((x) => x[0] === "err");
    assert.ok(!err2(sansGuide) && objectifsDe(P.robin, sansGuide).l.some((x) => x[0] === "err"), "corde de Rupture conseillée aussi pour Ruan Mei par son guide général");
    assert.equal(err2(D), styles.ruanmei[0].guide.mains.corde === "err", "la corde demandée est celle du guide de l'équipe");
    assert.ok(objectifs({ ...P.aventurine, stats: { ...P.aventurine.stats, cr: 5, cd: 50 } }, P.aventurine, "survie").v >= 0.5);
    assert.deepEqual([1.049, 1.02, 0.986, 0.926, 0.6, 0.59].map((reliques) => rangDe({ reliques })), ["SSS", "SS", "S", "A", "D", "E"]);
    for (const role of ["soutien", "survie"]) assert.deepEqual([1.05, 1.02, 0.99, 0.94, 0.93, 0.85, 0.84, 0.74, 0.73, 0.62, 0.61].map((reliques) => rangDe({ role, reliques })), ["SSS", "SS", "S", "A", "B", "B", "C", "C", "D", "D", "E"]);
    assert.equal(rangDe({ role: "attaquant", reliques: 0.93 }), "A");
    const paquet = [["attaquant", 0.81], ["soutien", 0.84], ["attaquant", 0.86], ["survie", 0.78], ["soutien", 0.93], ["attaquant", 0.9], ["attaquant", 0]].map(([role, reliques]) => ({ role, reliques, rang: rangDe({ role, reliques }) })).sort(ordreCartes);
    assert.deepEqual(paquet.map((x) => `${x.rang}${Math.round(x.reliques * 100)}`), ["E0", "C78", "C84", "B81", "B86", "B93", "A90"]); // rôles mélangés : jamais B, C, B, C
    // capture du joueur : Cygne noir (A) entre Sunday et Cérydra (B), Clara (B) entre Bronya et Pérégrine (C)
    const capture = [["Pérégrine", "soutien", 0.84], ["Clara", "attaquant", 0.84], ["Bronya", "soutien", 0.84], ["Cérydra", "soutien", 0.92], ["Cygne noir", "attaquant", 0.925], ["Sunday", "soutien", 0.93]].map(([nom, role, reliques]) => ({ nom, role, reliques, rang: rangDe({ role, reliques }) })).sort(ordreCartes);
    assert.deepEqual(capture.map((x) => `${x.nom} ${x.rang}`), ["Pérégrine C", "Bronya C", "Clara B", "Cérydra B", "Sunday B", "Cygne noir A"]);
  });
  ok("note : styles sourcés, une référence par style, la meilleure note gardée", () => {
    for (const [x, l] of Object.entries(styles)) for (const s of l) {
      assert.ok(s.equipe.length === 4 && new Set(s.equipe).size === 4 && s.equipe.includes(x) && s.equipe.every((y) => P[y]) && s.sources.length, `${x} ${s.equipe}`);
      assert.ok(preparerNote(P[x], D).role === "attaquant" && !banc.appoint.includes(x) ? !s.n : s.n >= 10 && s.n % 10 === 0, `${x} : nombre de combats`);
    }
    // Ruan Mei à corde de Rupture : jugée contre une référence à corde de Rupture, et sa meilleure équipe l'emporte.
    const p = { ...P.ruanmei, stats: { ...P.ruanmei.stats, brk: 250 } }, x = preparerNote(p, D), bon = x.scenes.findIndex((s) => s.nom === "Rupture");
    const r = finirNote(x, jouees(x, (y) => { const i = x.l.findIndex((s) => [s.moi, s.egal, s.egalNue, s.ref, s.refNue].includes(y.m)), s = x.l[i]; return { dg: y.m === s.egalNue || y.m === s.refNue ? 0.1 : y.m === s.moi ? (i === bon ? 0.21 : 0.15) : 0.2 }; }));
    assert.deepEqual([r.style, r.reliques, r.epreuve, r.rang], [bon, 1.05, true, "SSS"]);
    assert.deepEqual(r.styles.map((s) => s.v), x.scenes.map((_, i) => (i === bon ? 1.05 : 0.75)));
    // Un soigneur : la moyenne de deux parts, DGT de l'équipe et force d'ennemi tenue (16 fois plus de la plus faible à la plus forte).
    const h = preparerNote({ ...P.hyacine, stats: { ...P.hyacine.stats, hp: 6000 } }, D), qui = (y) => h.l.some((s) => s.moi === y.m) ? 0 : h.l.some((s) => [s.egalNue, s.refNue].includes(y.m)) ? 1 : 2;
    const hr = finirNote(h, jouees(h, (y) => ({ dg: [0.9, 0.5, 1][qui(y)], ko: y.parties[0].moitie.epreuve.danger < 0.2 ? 0 : [2.2, 3, 2][qui(y)] })));
    assert.deepEqual([hr.axes, hr.reliques], [[0.9, 0.871], 0.885]);
    assert.ok(finirNote(x, jouees(x, (y) => ({ dg: y.m }))).neufs[x.mesures[0].cle], "les combats joués sont gardés");
  });
  const sig = lireD("reference/signatures").cones;
  ok("note : combats de référence livrés, à jour ; sans relique, l'équipe fait toujours nettement moins de DGT", () => {
    assert.equal(livres.calcul, banc.calcul, "lancer node tools/tierlist/temps-note.mjs");
    for (const x of Object.keys(banc.equipes)) {
      const n = preparerNote(P[x], { ...D, temps: livres.temps });
      for (const s of n.l) for (const [k, i] of Object.entries(s)) if (["ref", "egal", "refNue", "egalNue"].includes(k) && i !== undefined) assert.ok(n.mesures[i].vu && n.mesures[i].vu.every(Number.isFinite), `${x} ${k} : lancer node tools/tierlist/temps-note.mjs`);
      // Sans relique : 50 % au plus sur l'échelle commune, dans chaque style.
      const nu = { ...n, l: n.l.map((s) => ({ ...s, moi: s.refNue, egal: s.ref, egalNue: false })) };
      for (const s of finirNote({ ...nu, taches: [] }, []).styles) assert.ok(s.v <= 0.505, `${x} ${s.equipe} ${s.v}`);
      n.scenes.forEach((_, style) => { const c = preparerNote(P[x], { ...D, temps: livres.temps, style, cats: { e0s1: sig[P[x].gameId], e2s1: sig[P[x].gameId] } }); for (const g of Object.values(c.l[style].guides)) assert.ok(c.mesures[g].vu, `${x} : lancer node tools/tierlist/temps-note.mjs`); });
    }
  });
  ok("classement : un personnage de bas niveau, sans relique, garde des statistiques possibles quand on lui prête un cône", () => {
    // Astra Yao niveau 1 et Fu Xuan niveau 80, sans aucune relique : le site leur retirait 705 PV et 352 ATQ de pièces qu'ils n'ont pas.
    for (const [x, niveau, stats, base] of [["astrayao", 1, { hp: 168, atk: 89, def: 62, spd: 99, cr: 5, cd: 50 }], ["fuxuan", 80, { ...P.fuxuan.base, cr: 5, cd: 50 }]]) for (const source of ["hoyolab", "uid"]) {
      const p = { ...P[x], niveau, elevation: undefined, cone: null, panneau: undefined, reliques: [], rolls: undefined, stats, base: { hp: stats.hp, atk: stats.atk, def: stats.def, spd: stats.spd }, source };
      const n = preparerNote(p, { ...D, cats: { e0s1: sig[P[x].gameId], e2s1: sig[P[x].gameId] }, style: 0 });
      for (const [c, s] of Object.entries(n.stats)) for (const [k, v] of Object.entries(s)) assert.ok(v >= (k === "utiles" ? 0 : (n.stats.libre[k] || 0) - 0.1), `${x} ${source} ${c} ${k} ${v}`);
    }
  });
  ok("classement : quatre catégories, eidolons et cône ramenés, réglages de simulation ignorés", () => {
    const E6 = { ...compteReference({ portes: { 1407: { idJeu: sig[1407], s: 5 } } }).castorice, eidolon: 6, exEidolon: true, source: "hoyolab", surcharge: { mult: { x: 9 } } };
    const x = preparerNote(E6, { ...D, cats: { e0s1: sig[1407], e2s1: sig[1407] }, style: 0 }), quel = (c) => x.taches.find((y) => y.m === x.l[0].cats[c]).personnages.castorice;
    assert.deepEqual(["e0s0", "e0s1", "e2s1", "libre"].map((c) => [quel(c).eidolon, quel(c).exEidolon, quel(c).cone.s]), [[0, false, 5], [0, false, 1], [2, false, 1], [6, true, 5]]);
    assert.notEqual(quel("e0s0").cone.idJeu, sig[1407]);
    assert.ok(x.taches.every((y) => !y.personnages.castorice.surcharge));
    assert.ok(Math.abs(x.stats.e0s1.hp - P.castorice.stats.hp) < 2, "ramené à S1, le panneau est celui de la référence");
    const r = finirNote(x, jouees(x, (y) => ({ av: 100 * (y.m + 1) }))), l = lignesClassement(E6, r);
    assert.deepEqual(l.map((y) => y.cat), ["e0s0", "e0s1", "e2s1", "libre"]);
    assert.ok(l.every((y) => y.perso === "castorice" && !("uid" in y) && Object.keys(y.stats).every((k) => ["utiles", "style"].includes(k) || STATS.includes(k))));
    assert.deepEqual(lignesClassement({ ...E6, source: "manuel" }, r), []);
    assert.deepEqual(lignesClassement(E6, { ...r, cats: undefined }), [], "note d'avant les catégories");
    assert.equal(preparerNote(P.castorice, { ...D, cats: { e0s1: sig[1407] }, style: 0 }).mesures.length, 4, "le personnage et son guide, avec chaque cône ; rien n'est joué deux fois");
    const t = preparerNote(P.tribbie, { ...D, cats: {}, style: 0 }), c = finirNote(t, jouees(t, (y) => ({ dg: y.m === t.l[0].refNue ? 0.1 : 0.2 }))).cats;
    assert.deepEqual([c.e0s0.note, c.libre.note, c.libre.stats.style], [1, 1, styles.tribbie[0].equipe.join("+")], "un soutien est classé sur ce qu'il apporte à son équipe");
  });
  ok("classement : droits par catégorie", () => {
    const ouvertes = (p, d) => Object.entries(categories(p, d)).filter(([, v]) => !v).map(([c]) => c).join();
    assert.equal(ouvertes({ eidolon: 6 }, { signature: null, aCone: false }), "e0s0,libre");
    assert.equal(ouvertes({ eidolon: 6 }, { signature: "1", aCone: false }), "e0s0,libre");
    assert.equal(ouvertes({ eidolon: 1 }, { signature: "1", aCone: true }), "e0s0,e0s1,libre");
    assert.equal(ouvertes({ eidolon: 2 }, { signature: "1", aCone: true }), "e0s0,e0s1,e2s1,libre");
  });
  ok("classement : la base connaît chaque personnage du banc et son cône signature", () => {
    const sql = readFileSync(new URL("../supabase/classement.sql", import.meta.url), "utf8");
    for (const k of Object.keys(banc.equipes)) {
      const g = P[k].gameId, m = sql.match(new RegExp(`\\('${k}', '\\{([0-9,]+)\\}', (?:'(\\d+)'|null)`));
      assert.ok(m && m[1].split(",").includes(g) && (m[2] || undefined) === sig[g], `${k} : lancer node tools/signatures.mjs, puis rejouer l'insertion dans la base`);
      assert.ok(P[k].rarete === 4 || Number(g) > 8000 || sig[g], `${k} : cône signature`);
    }
  });
}
{
  const { PETITES, petite } = await import("../assets/js/ui/images.js");
  ok("images : la version réduite couvre toujours la taille affichée, et chaque image a les siennes", () => {
    const g = "assets/img/jeu/image/character_preview/1001.webp";
    assert.equal(petite(g, 136), "assets/img/petites/136/jeu/image/character_preview/1001.webp");
    assert.equal(petite(g, 137), "assets/img/petites/240/jeu/image/character_preview/1001.webp");
    assert.equal(petite(g, 100, 300), "assets/img/petites/240/jeu/image/character_preview/1001.webp"); // recadrée en hauteur
    for (const w of [241, 0]) assert.equal(petite(g, w), g);
    assert.equal(petite("assets/img/accueil.webp", 10), "assets/img/accueil.webp");
    const img = (d) => new URL(`../assets/img/${d}/`, import.meta.url);
    for (const [d, [, ...l]] of Object.entries(PETITES)) {
      const noms = readdirSync(img(d)).filter((f) => f.endsWith(".webp"));
      for (const w of l) { const la = new Set(readdirSync(img(`petites/${w}/${d}`))); assert.deepEqual(noms.filter((f) => !la.has(f)), [], `${d} en ${w} px : lancer python3 tools/images_petites.py`); }
    }
  });
}
