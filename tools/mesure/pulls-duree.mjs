/**
 * Page Pulls : un personnage garde-t-il son utilité ? On remonte le temps : comptes tirés au sort avec les personnages sortis à une date passée, gain de chaque
 * personnage absent à cette date, puis sur les saisons suivantes pendant que le compte tire de nouveaux personnages. Aucun rôle n'est traité à part.
 *   PART=1/4 OUT=dossier node tools/mesure/pulls-duree.mjs     (une part des tâches, un fichier par tâche, reprend où il s'était arrêté)
 * Limites : tous les personnages au même équipement (E0, cône facile), avec leurs règles d'aujourd'hui ; ennemis et bénédictions des anciennes saisons lus dans data/modes.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { D } from "../tierlist/reference.mjs";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { moitiesDe, evaluerEquipe, objectifsEtage, scoreEtage, amorcesReference, amorcesParCarry, departsDivers } from "../../assets/js/domain/sim/modes.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
import { personneDe } from "../../assets/js/domain/groupes.js";
import { explorer } from "../../assets/js/domain/sim/exploration.js";
import { vivier } from "../../assets/js/domain/sim/recherche.js";
import { BancAvenir, equiperAvenir } from "../../assets/js/domain/avenir.js";
import { role } from "../../assets/js/domain/roles.js";

const { sorties } = JSON.parse(readFileSync(new URL("sorties.json", import.meta.url)));
const M = (f) => D("modes/" + f), DATA = Object.fromEntries(["ennemis", "capacites", "calage", "corruption", "boss", "ia"].map((f) => [f, M(f)]));
const persos = D("reference/persos").persos, REF = equiperAvenir(persos, Object.values(D("reference/cones").cones), { rolls: 20 }), pry = D("reference/prydwen");
const sortie = (x) => sorties[REF[x].gameId], roleDe = (x) => role({ id: x, voie: persos[REF[x].gameId].voie });
const STANDARD = new Set(D("bannieres").permanents.map(String).filter((g) => sorties[g] === "2023-04-26"));
const TOUS = Object.keys(REF).filter((x) => sortie(x)), gratuit = (x) => persos[REF[x].gameId].rarete === 4 || Number(REF[x].gameId) >= 8000, standard = (x) => STANDARD.has(REF[x].gameId);
const limites = TOUS.filter((x) => !gratuit(x) && !standard(x));

const DECAL = Number(process.env.DECAL || 0); // autres tirages de combat, pour mesurer la part du hasard
const alea = (g) => () => { g = (g + 0x6d2b79f5) | 0; let t = Math.imul(g ^ (g >>> 15), 1 | g); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const melanger = (l, r) => l.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const plus = (date, semaines) => new Date(Date.parse(date) + semaines * 7 * 864e5).toISOString().slice(0, 10);
const PAS = 6; // semaines d'une version

/** Compte à la date `t0` (la moitié des 5★ limités sortis, trois 5★ permanents, tous les 4★), ses personnages à essayer, puis un 5★ de plus par version. */
export function compteTire(t0, graine, versions) {
  const r = alea(graine), dispo = melanger(limites.filter((x) => sortie(x) <= t0), r), n = Math.round(dispo.length / 2);
  const essais = dispo.slice(n, n + 12), cartes = [...dispo.slice(0, n), ...melanger(TOUS.filter(standard), r).slice(0, 3)], suite = [];
  for (let v = 0; v <= versions; v++) {
    const d = plus(t0, v * PAS);
    if (v) { const libres = limites.filter((x) => sortie(x) <= d && !cartes.includes(x) && !essais.includes(x)), neufs = libres.filter((x) => sortie(x) > plus(d, -PAS)), l = neufs.length && r() < 0.7 ? neufs : libres; if (l.length) cartes.push(l[Math.floor(r() * l.length)]); }
    suite.push({ date: d, compte: [...cartes, ...TOUS.filter((x) => gratuit(x) && sortie(x) <= d)] });
  }
  // Essais connus dès t0 : la saison d'avant (6, 12, 18 semaines), et le compte avec un des personnages les plus récents qu'il n'a pas.
  const neufs = dispo.filter((x) => !essais.includes(x) && !suite[0].compte.includes(x)).sort((a, b) => (sortie(a) < sortie(b) ? 1 : -1));
  [1, 2, 3].forEach((v) => { suite[-v] = { date: plus(t0, -v * PAS), compte: neufs[v - 1] && !process.env.SEUL ? [...suite[0].compte, neufs[v - 1]] : suite[0].compte }; });
  return { essais, suite };
}
/** Saison jouée à une date ; une saison sans dates (Chaos 1034 et 1035) commence six semaines après la précédente. */
export function saisonDu(mode, d) {
  let avant = "", s = null;
  for (const x of M(mode)) { const debut = x.dates && x.dates.debut ? x.dates.debut.slice(0, 10) : avant && plus(avant, PAS); if (!debut || debut > "2030") continue; avant = debut; if (debut <= plus(d, 3)) s = x; }
  return s;
}

/** Gain et équipes aidées de chaque personnage de `essais` pour le compte `compte` (ids) sur une saison. */
export async function mesurer(mode, saison, compte, essais) {
  const niv = saison.etages.find((x) => x.etage === { chaos: 12, fiction: 4, ombre: 4 }[mode]), parties = moitiesDe(mode, saison, niv), pris = (l) => Object.fromEntries(l.map((x) => [x, REF[x]]));
  const ids = vivier(pris(compte), [], { voies: true }), args = { mode, saison, niv, personnages: pris([...compte, ...essais]), DATA };
  const jouer = async (t) => t.map((q) => { definirGlobaux(globauxDuCompte(pris([...new Set([...ids, ...q.membres])]))); return evaluerEquipe(args, { ...q, deb: (q.deb || 0) + DECAL }); });
  const prior = ids.map((x) => ({ membres: [x], note: 0.4 })), personne = (x) => personneDe(REF[x]);
  const deps = [...amorcesReference(pry.equipes, ids), ...amorcesReference(pry.equipes, ids, prior), ...amorcesParCarry([prior], 0, ids), ...departsDivers(ids)];
  const base = await explorer({ acquis: M("synergies")[mode], ids, nb: parties.length, mode, essais: 900, fin: Infinity, graine: 1, lot: 48, personne, departs: parties.map(() => deps), score: scoreEtage(mode, objectifsEtage(mode, parties), niv.cycles || 0), jouer });
  const b = new BancAvenir({ mode, nb: parties.length, vus: base.vus, jouer, personne }), res = {};
  await b.preparer(ids.filter((x) => roleDe(x) === "attaquant"));
  for (const x of essais) {
    await b.trier(x, { refs: amorcesReference(pry.equipes, [...ids, x], prior).filter((m) => m.includes(x)).slice(0, 16) });
    await b.approfondir(x);
    const g = await b.gain(x);
    res[x] = { role: roleDe(x), g: g ? g.g : 0, et: g ? g.et : 0, t: g && g.noeuds.map((q) => [Math.round(q.tAvant), Math.round(q.tApres), q.apres.join("/"), q.avant.join("/")]),
      bruts: g && g.noeuds.map((q, k) => [q.avant, q.apres].map((m) => b.neufs.get(b.cle(k, m)).map((y) => [y.v, Math.round(y.av), Number(y.pr.toFixed(2)), y.p]))), limites: b.limites, // combats joués, pour d'autres règles sans tout rejouer
      aide: await b.aide(x), part: await b.part(x) };
    b.avec.delete(x);
  }
  return res;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const dossier = process.env.OUT || "/tmp/pulls-duree", [i, n] = (process.env.PART || "1/1").split("/").map(Number), T = [];
  mkdirSync(dossier, { recursive: true });
  for (const graine of (process.env.GRAINES || "1,2").split(",").map(Number)) for (const v of (process.env.V || "0,8,4,2,6").split(",").map(Number)) for (const t0 of ["2024-09-15", "2025-03-01", "2025-07-15", "2025-12-20"]) for (const mode of ["chaos", "ombre", "fiction"]) T.push({ graine, v, t0, mode });
  for (const [k, { graine, v, t0, mode }] of T.entries()) {
    const f = `${dossier}/${mode}-${t0}-${graine}-${v}.json`;
    if (k % n !== i - 1 || existsSync(f)) continue;
    const { essais, suite } = compteTire(t0, graine * 1000 + Number(t0.replace(/-/g, "")), 8), { date, compte } = suite[v], s = saisonDu(mode, date), d = Date.now();
    if (!s) continue;
    const res = await mesurer(mode, s, compte, essais);
    writeFileSync(f, JSON.stringify({ mode, t0, graine, v, date, saison: s.id, compte, res }));
    console.log(f.split("/").pop(), s.id, compte.length, `${Math.round((Date.now() - d) / 1000)} s`, Object.entries(res).filter(([, x]) => x.g > 0.01).map(([x, y]) => `${x} ${Math.round(y.g * 100)}`).join(", "));
  }
}
