/**
 * publier.mjs — range les calculs en rangs et écrit data/tierlist/<version>.json et data/tierlist/index.json (lus par assets/js/ui/tierlist.js).
 *   VERSION=4.8-1 node tools/tierlist/publier.mjs <dossier de travail>
 *
 * Global   : dans chaque situation (un type d'équipe × un combat), la part des autres du même rôle qu'il bat ; puis la moyenne de toutes les situations.
 *            Être premier dans un seul cas ne suffit donc pas : il faut rester bien placé partout.
 * Par mode : temps habituel, moyenne de ses meilleurs types d'équipes (4 sur 7 pour un attaquant, 5 attaquants sur 10 pour un allié), en cycles.
 * Seuils fixés d'avance, jamais ajustés pour ressembler à un autre site.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { D, ROLLS_REF } from "./reference.mjs";
import { MODES, VERSION, VERSIONS, roster, terrain, geo } from "./combats.mjs";
import { TYPES } from "./equipes.mjs";
import { role } from "./roles.mjs";
import { APP_VERSION } from "../../assets/js/config.js";

export const RANGS = ["S", "A", "B", "C", "D", "E"];
/** Global : part des autres battus. Attaquant dans un mode : vitesse face à celui du milieu. Allié : durée des combats avec lui ÷ avec l'allié du milieu. */
export const SEUILS = { global: [0.85, 0.7, 0.55, 0.4, 0.25], attaquant: [2, 1.5, 1.15, 0.85, 0.6], allie: [0.7, 0.85, 0.95, 1.08, 1.25] };
const f = (v, k) => (k === "global" ? v : Math.log(v));
export const rang = (v, k) => { const i = SEUILS[k].findIndex((s) => (k === "allie" ? v <= s : v >= s)); return RANGS[i < 0 ? 5 : i]; };
/** Doutes connus sur le jeu en auto : phainon et robin font mieux à la main, les persos sans énergie ordinaire reçoivent à tort l'ultime de robinest (moteur 1.235.0).
 *  fugue : un seul attaquant de Rupture dans PANEL. sunday, luocha et rin : loin des autres tier lists, cause cherchée. */
const connus = (x) => [["phainon", "robin"].includes(x) && "main", ["castorice", "acheron", "feixiao", "phainon", "sw999"].includes(x) && "auto", x === "fugue" && "panel", ["sunday", "luocha", "rin"].includes(x) && "ecart"].filter(Boolean);
/** Vrai si l'incertitude suffit à lui faire passer une limite de rang. */
const serre = (v, e, k) => SEUILS[k].some((c) => Math.abs(f(v, k) - f(c, k)) < e);
const ar = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const moy = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const med = (l) => { const s = l.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
/** Valeur d'action → cycles du jeu : 150 pour le premier, 100 pour les suivants. */
export const cycles = (t) => ar(Math.max(0, (t - 150) / 100), 1);
/** Incertitude due au choix des équipes : le même calcul en retirant un type d'équipe à la fois. */
const secousse = (cles, calcul) => { const l = cles.map((k) => calcul(cles.filter((x) => x !== k))), m = moy(l); return Math.sqrt(moy(l.map((x) => (x - m) ** 2))); };
const meilleurs = (l, n) => geo(l.slice().sort((a, b) => a - b).slice(0, n));

export function construire(dossier, date) {
  const P = roster(), J = (x) => P[x].gameId;
  const lire = (p) => readdirSync(dossier).filter((n) => n.startsWith(p)).map((n) => ({ ...JSON.parse(readFileSync(`${dossier}/${n}`)), ex: n.includes("@ex") }));
  const U = lire("u-"), A = lire("a-"), T = Object.fromEntries(MODES.map((m) => [m, terrain(m)]));
  const approche = Object.fromEntries(MODES.map((m) => [m, T[m].map((x) => (x.moitie.vagues || []).flat().some((e) => { try { return D(`reference/revue/ennemis/${String(e).split("@")[0]}`).capacites.some((c) => c.statut === "approche"); } catch { return false; } }))]));
  const cle = (u) => u.x + (u.ex ? "@ex" : ""), modes = {}, roles = {};
  const combats = Object.fromEntries(MODES.map((m) => [m, T[m].map((x, k) => ({ nom: x.nom, n: (x.moitie.vagues || []).flat().length, faible: (x.faible || []).map((e) => (e === "light" ? "lightning" : e)), ...(approche[m][k] ? { approche: true } : {}) }))]));

  for (const R of ["attaquant", "soutien", "survie"]) {
    const L = U.filter((u) => u.role === R), noms = [...new Set(L.map(cle))].filter((x) => MODES.every((m) => L.some((u) => u.mode === m && cle(u) === x)));
    if (noms.length < 3) continue;
    const de = Object.fromEntries(L.map((u) => [`${u.mode} ${cle(u)}`, u.lignes])), groupes = [...new Set(L.flatMap((u) => Object.keys(u.lignes)))];
    const base = noms.filter((x) => !x.includes("@")), nu = (x) => x.replace("@ex", ""), autres = (x) => base.filter((y) => y !== nu(x));
    // Situations : type d'équipe (ou attaquant du panel) × combat. Part des autres battus dans chacune.
    const sit = Object.fromEntries(noms.map((x) => [x, MODES.flatMap((m) => groupes.flatMap((g) => {
      const l = de[`${m} ${x}`][g];
      if (!l) return [];
      const con = autres(x).map((y) => de[`${m} ${y}`][g]).filter(Boolean);
      return con.length < 3 ? [] : l.n.map((t, k) => ({ m, g, k, b: moy(con.map((c) => (c.n[k] > t * 1.01 ? 1 : c.n[k] < t / 1.01 ? 0 : 0.5))) }));
    }))]));
    // Chaque mode compte autant, quel que soit son nombre de combats.
    const part = (l) => { const p = MODES.map((m) => l.filter((s) => s.m === m)).filter((z) => z.length).map((z) => moy(z.map((s) => s.b))); return p.length ? moy(p) : null; };
    const G = noms.map((x) => ({ x, v: part(sit[x]), e: secousse(groupes, (c) => part(sit[x].filter((s) => c.includes(s.g))) ?? 0) }));
    const k = R === "attaquant" ? "attaquant" : "allie", garde = R === "attaquant" ? 4 : 5;

    const parMode = Object.fromEntries(MODES.map((m) => {
      // Un allié est comparé, chez chaque attaquant, à l'allié du milieu ; puis ramené à un combat ordinaire pour être lu en cycles.
      const mil = Object.fromEntries(groupes.map((g) => [g, med(base.map((x) => de[`${m} ${x}`][g]).filter(Boolean).map((l) => l.t))])), T0 = geo(Object.values(mil));
      const brut = (x, c, n) => meilleurs(c.map((g) => de[`${m} ${x}`][g]).filter(Boolean).map((l, i) => l.t), n);
      const temps = (x, c = groupes) => (R === "attaquant" ? brut(x, c, garde) : T0 * meilleurs(c.filter((g) => de[`${m} ${x}`][g]).map((g) => de[`${m} ${x}`][g].t / mil[g]), garde));
      const milieu = med(base.map((x) => temps(x)));
      const l = noms.map((x) => { const t = temps(x), v = R === "attaquant" ? milieu / t : t / milieu; return { x, t, v, e: secousse(groupes, (c) => { const mc = med(base.map((y) => temps(y, c))); return Math.log(R === "attaquant" ? mc / temps(x, c) : temps(x, c) / mc); }) }; });
      return [m, { milieu, l }];
    }));

    const court = (g, l) => [g, l.m.map(J), l.t, ar(l.vic, 2), l.p];
    const pc = (l) => (l.length ? ar(part(l), 2) : null), ELEM = Object.fromEntries(noms.map((x) => [x, P[nu(x)].element]));
    const NB = (s) => combats[s.m][s.k].n;
    roles[R] = {
      nombre: base.length, situations: Math.max(...noms.map((x) => sit[x].length)),
      liste: G.map((o) => {
        const s = sit[o.x], elem = ELEM[o.x], faible = (z) => combats[z.m][z.k].faible.includes(elem);
        const d = connus(nu(o.x));
        if (serre(o.v, o.e, "global")) d.push("limite");
        const forces = {
          equipe: groupes.map((g) => [R === "attaquant" ? g : J(g), pc(s.filter((z) => z.g === g))]).filter(([, v]) => v !== null),
          mode: MODES.map((m) => [m, pc(s.filter((z) => z.m === m))]),
          ennemis: [["un", s.filter((z) => NB(z) === 1)], ["peu", s.filter((z) => NB(z) > 1 && NB(z) < 20)], ["foule", s.filter((z) => NB(z) >= 20)]].map(([n, l]) => [n, pc(l)]).filter(([, v]) => v !== null),
          ...(R === "attaquant" ? { faiblesse: [["oui", pc(s.filter(faible))], ["non", pc(s.filter((z) => !faible(z)))]].filter(([, v]) => v !== null) } : {}),
        };
        return { id: J(nu(o.x)), ...(o.x.includes("@") ? { ex: true } : {}), rang: rang(o.v, "global"), v: ar(o.v, 4), e: ar(o.e), rangs: MODES.map((m) => { const y = parMode[m].l.find((z) => z.x === o.x); return rang(y.v, k); }), forces, cone: P[nu(o.x)].cone.idJeu, ...(d.length ? { d } : {}) };
      }).sort((a, b) => b.v - a.v),
    };
    for (const m of MODES) {
      const M = parMode[m];
      ((modes[m] ||= { combats: combats[m] })[R]) = {
        milieu: Math.round(M.milieu),
        liste: M.l.map((o) => {
          const li = de[`${m} ${o.x}`], tri = groupes.filter((g) => li[g]).map((g) => court(R === "attaquant" ? g : J(g), li[g])).sort((a, b) => a[2] - b[2]), a = A.find((z) => z.mode === m && cle(z) === o.x && z.equipe), d = connus(nu(o.x));
          const libre = a && a.temps < tri[0][2] ? { m: a.equipe.map(J), t: Math.round(a.temps) } : { m: tri[0][1], t: tri[0][2] };
          const sans = approche[m].some(Boolean) && !approche[m].every(Boolean);
          if (sans && R === "attaquant") { // rang différent sans les combats dont une règle de boss est approchée
            const t = (x) => meilleurs(groupes.map((g) => de[`${m} ${x}`][g]).filter(Boolean).map((l) => geo(l.n.filter((_, i) => !approche[m][i]))), garde);
            if (rang(med(base.map(t)) / t(o.x), k) !== rang(o.v, k)) d.push("boss");
          }
          if (serre(o.v, o.e, k)) d.push("limite");
          return { id: J(nu(o.x)), ...(o.x.includes("@") ? { ex: true } : {}), rang: rang(o.v, k), v: ar(o.v, 4), t: Math.round(o.t), e: ar(o.e), types: tri, mieux: libre, cone: P[nu(o.x)].cone.idJeu, ...(d.length ? { d } : {}) };
        }).sort((x, y) => (k === "allie" ? x.v - y.v : y.v - x.v)),
      };
    }
  }
  return { version: APP_VERSION, jeu: VERSION, nom: VERSIONS[VERSION].nom, date, combats: [...U, ...A].reduce((t, x) => t + (x.combats || 0), 0), reference: { sousStats: ROLLS_REF }, types: Object.fromEntries(Object.entries(TYPES).map(([t, x]) => [t, x.nom])), seuils: SEUILS, global: roles, modes };
}
/** Versions calculées, et le rang global de chaque personnage dans chacune. */
export function index(dossier) {
  const l = Object.keys(VERSIONS).filter((v) => existsSync(`${dossier}/${v}.json`)).map((v) => [v, JSON.parse(readFileSync(`${dossier}/${v}.json`))]), rangs = {};
  for (const [v, t] of l) for (const r of Object.values(t.global)) for (const x of r.liste) if (!x.ex) (rangs[x.id] ||= {})[v] = [x.rang, x.v];
  return { versions: l.map(([id]) => ({ id, nom: VERSIONS[id].nom })), rangs };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dossier = process.argv[2], sortie = new URL("../../data/tierlist/", import.meta.url).pathname;
  if (!dossier || !existsSync(dossier)) { console.error("dossier de travail introuvable"); process.exit(1); }
  mkdirSync(sortie, { recursive: true });
  const T = construire(dossier, new Date().toISOString().slice(0, 10));
  writeFileSync(`${sortie}${VERSION}.json`, JSON.stringify(T) + "\n");
  writeFileSync(`${sortie}index.json`, JSON.stringify(index(sortie)) + "\n");
  for (const [r, x] of Object.entries(T.global)) for (const g of RANGS) console.log(r, g, x.liste.filter((a) => a.rang === g).length);
}
