/**
 * publier.mjs — range les calculs en rangs et écrit data/tierlist/<version>.json et data/tierlist/index.json (lus par assets/js/ui/tierlist.js).
 *   VERSION=4.8-1 node tools/tierlist/publier.mjs <dossier de travail>
 *
 * Global   : dans chaque situation (un palier d'équipe × un combat), la part des autres du même rôle qu'il bat ; puis la moyenne, les 4 modes comptant autant.
 *            Être premier dans un seul cas ne suffit donc pas : il faut rester bien placé partout, équipe chère ou F2P.
 * Par mode : Chaos et Arbitrage en cycles, Fiction pure et Fantômes en points (POINTS), comme dans le jeu, en moyenne sur les trois paliers.
 *   Attaquant : ses seuls DGT (et ceux de l'allié de son style) : temps ÷ part, ou points × part. Allié : temps ou points gagnés face à la meilleure équipe sans lui.
 * Seuils fixés d'avance, jamais ajustés pour ressembler à un autre site.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { D, ROLLS_REF } from "./reference.mjs";
import { MODES, VERSION, VERSIONS, roster, terrain, geo } from "./combats.mjs";
import { PALIERS } from "./equipes.mjs";
import { role } from "./roles.mjs";
import { APP_VERSION } from "../../assets/js/config.js";

export const RANGS = ["S", "A", "B", "C", "D", "E"];
/** Modes que le jeu compte en points. */
export const POINTS = ["fiction", "ombre"];
/** Global : part des autres battus. Attaquant dans un mode : vitesse (ou points) face à celui du milieu. Allié : durée des combats avec lui ÷ avec l'allié du milieu (ou l'inverse en points : 0,7 = 1 ÷ 0,7 fois ses points). */
export const SEUILS = { global: [0.85, 0.7, 0.55, 0.4, 0.25], attaquant: [2, 1.5, 1.15, 0.85, 0.6], allie: [0.7, 0.85, 0.95, 1.08, 1.25] };
const f = (v, k) => (k === "global" ? v : Math.log(v));
export const rang = (v, k) => { const i = SEUILS[k].findIndex((s) => (k === "allie" ? v <= s : v >= s)); return RANGS[i < 0 ? 5 : i]; };
/** Doutes connus : phainon et robin font mieux à la main ; march et ruanmei, rang loin de l'avis des joueurs, cause non établie. */
const connus = (x) => [["phainon", "robin"].includes(x) && "main", ["march", "ruanmei"].includes(x) && "ecart"].filter(Boolean);
/** Vrai si l'incertitude suffit à lui faire passer une limite de rang. */
const serre = (v, e, k) => SEUILS[k].some((c) => Math.abs(f(v, k) - f(c, k)) < e);
const ar = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const moy = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const med = (l) => { const s = l.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
/** Valeur d'action → cycles du jeu : 150 pour le premier, 100 pour les suivants. */
export const cycles = (t) => ar(Math.max(0, (t - 150) / 100), 1);
/** Incertitude : le même calcul en retirant une partie des situations à la fois. */
const secousse = (cles, calcul) => { const l = cles.map((k) => calcul(cles.filter((x) => x !== k))), m = moy(l); return Math.sqrt(moy(l.map((x) => (x - m) ** 2))); };

export function construire(dossier, date) {
  const P = roster(), J = (x) => P[x].gameId;
  const lire = (p) => readdirSync(dossier).filter((n) => n.startsWith(p)).map((n) => ({ ...JSON.parse(readFileSync(`${dossier}/${n}`)), ex: n.includes("@ex") }));
  const T = Object.fromEntries(MODES.map((m) => [m, terrain(m)])), PAL = Object.keys(PALIERS);
  // Allié : à chaque palier, le rapport « avec lui / sans lui » de chaque combat, moyenné sur ses attaquants. Attaquant : son temps.
  const lus = lire("e-");
  // Chaque allié profite des équipes trouvées par les autres : la meilleure équipe « sans lui » est la même pour tous.
  const vues = {};
  for (const u of lus) if (u.role !== "attaquant") for (const [g, l] of Object.entries(u.lignes)) for (const { sans: e } of Object.values(l)) (vues[`${u.mode} ${g} ${e.m[0]}`] ||= []).push(e);
  const bat = (m, y, b) => (POINTS.includes(m) ? y.p > b.p : y.t < b.t);
  const mieux = (e, u, g, banni) => vues[`${u.mode} ${g} ${e.m[0]}`].reduce((b, y) => (bat(u.mode, y, b) && !y.m.includes(banni) ? y : b), e);
  for (const u of lus) for (const [g, l] of Object.entries(u.lignes)) if (u.role !== "attaquant") for (const z of Object.values(l)) z.sans = mieux(z.sans, u, g, u.x);
  // Points de chaque combat : ceux de l'équipe, et pour un attaquant la part faite par ses DGT. `n` : toujours « moins = mieux ».
  const pts = (e, k) => moy(e.c[k].map((x) => x[1])), inv = (l) => l.map((x) => 1 / Math.max(1, x));
  const U = lus.map((u) => (POINTS.includes(u.mode) ? { ...u, ...(u.role === "attaquant" ? {} : { brut: u.lignes }), lignes: Object.fromEntries(Object.entries(u.lignes).filter(([, l]) => Object.keys(l).length).map(([g, l]) => {
    if (u.role === "attaquant") { const pn = l.c.map((_, k) => pts(l, k) * l.pn[k]); return [g, { ...l, n: inv(pn), pn, pe: l.c.map((_, k) => pts(l, k)) }]; }
    const z = Object.values(l), de = (q) => z[0].avec.c.map((_, k) => moy(z.map((y) => pts(y[q], k)))), pe = de("avec"), sans = de("sans"), pn = pe.map((x, k) => x - sans[k]);
    return [g, { n: z[0].avec.c.map((_, k) => geo(z.map((y) => Math.max(1, pts(y.sans, k)) / Math.max(1, pts(y.avec, k))))), pn, pe, sans }];
  })) } : u.role === "attaquant" ? u : { ...u, brut: u.lignes, lignes: Object.fromEntries(Object.entries(u.lignes).filter(([, l]) => Object.keys(l).length).map(([g, l]) => {
    const z = Object.values(l), n = z[0].avec.n.map((_, k) => geo(z.map((y) => y.avec.n[k] / y.sans.n[k])));
    return [g, { n, t: geo(n), sans: geo(z.map((y) => y.sans.t)) }];
  })) }));
  const approche = Object.fromEntries(MODES.map((m) => [m, T[m].map((x) => (x.moitie.vagues || []).flat().some((e) => { try { return D(`reference/revue/ennemis/${String(e).split("@")[0]}`).capacites.some((c) => c.statut === "approche"); } catch { return false; } }))]));
  const cle = (u) => u.x + (u.ex ? "@ex" : ""), modes = {}, roles = {};
  const combats = Object.fromEntries(MODES.map((m) => [m, T[m].map((x, k) => ({ nom: x.nom, n: (x.moitie.vagues || []).flat().length, faible: (x.faible || []).map((e) => (e === "light" ? "lightning" : e)), ...(approche[m][k] ? { approche: true } : {}) }))]));

  for (const R of ["attaquant", "soutien", "survie"]) {
    const L = U.filter((u) => u.role === R), noms = [...new Set(L.map(cle))].filter((x) => MODES.every((m) => L.some((u) => u.mode === m && cle(u) === x)));
    if (noms.length < 3) continue;
    const de = Object.fromEntries(L.map((u) => [`${u.mode} ${cle(u)}`, u.lignes])), groupes = PAL.filter((g) => L.some((u) => u.lignes[g]));
    const base = noms.filter((x) => !x.includes("@")), nu = (x) => x.replace("@ex", ""), autres = (x) => base.filter((y) => y !== nu(x));
    // Situations : palier × combat. Part des autres battus dans chacune.
    const sit = Object.fromEntries(noms.map((x) => [x, MODES.flatMap((m) => groupes.flatMap((g) => {
      const l = de[`${m} ${x}`][g];
      if (!l) return [];
      const con = autres(x).map((y) => de[`${m} ${y}`][g]).filter(Boolean);
      return con.length < 3 ? [] : l.n.map((t, k) => ({ m, g, k, b: moy(con.map((c) => (c.n[k] > t * 1.01 ? 1 : c.n[k] < t / 1.01 ? 0 : 0.5))) }));
    }))]));
    // Chaque mode compte autant, quel que soit son nombre de combats.
    const part = (l) => { const p = MODES.map((m) => l.filter((s) => s.m === m)).filter((z) => z.length).map((z) => moy(z.map((s) => s.b))); return p.length ? moy(p) : null; };
    const cases = MODES.flatMap((m) => groupes.map((g) => m + g));
    const G = noms.map((x) => ({ x, v: part(sit[x]), e: secousse(cases, (c) => part(sit[x].filter((s) => c.includes(s.m + s.g))) ?? 0) }));
    const k = R === "attaquant" ? "attaquant" : "allie";

    const parMode = Object.fromEntries(MODES.map((m) => {
      const rangs = combats[m].map((_, i) => i), l1 = (x) => groupes.map((g) => de[`${m} ${x}`][g]).filter(Boolean);
      if (POINTS.includes(m)) { // un allié : ses points gagnés s'ajoutent à ceux d'une équipe ordinaire
        const pm = (x, q, c = rangs) => moy(l1(x).flatMap((l) => c.map((i) => l[q][i]))), P0 = (c) => (R === "attaquant" ? 0 : moy(base.map((x) => pm(x, "sans", c)))), q0 = P0(rangs);
        const val = (x, c, mc = med(base.map((y) => pm(y, "pn", c))), z = P0(c)) => { const v = Math.max(1, z + pm(x, "pn", c)) / Math.max(1, z + mc); return R === "attaquant" ? v : 1 / v; };
        const milieu = med(base.map((x) => pm(x, "pn")));
        return [m, { milieu, sans: q0, l: noms.map((x) => ({ x, t: pm(x, "pn"), pe: pm(x, "pe"), v: val(x, rangs, milieu, q0), e: secousse(rangs, (c) => Math.log(val(x, c))) })) }];
      }
      const T0 = R === "attaquant" ? 1 : geo(base.flatMap((x) => l1(x).map((l) => l.sans))); // un combat ordinaire, pour lire le rapport en cycles
      const temps = (x, c = rangs) => T0 * geo(l1(x).flatMap((l) => c.map((i) => l.n[i])));
      const milieu = med(base.map((x) => temps(x)));
      const l = noms.map((x) => { const t = temps(x), v = R === "attaquant" ? milieu / t : t / milieu; return { x, t, v, e: secousse(rangs, (c) => { const mc = med(base.map((y) => temps(y, c))); return Math.log(R === "attaquant" ? mc / temps(x, c) : temps(x, c) / mc); }) }; });
      return [m, { milieu, l }];
    }));

    const eq = (e) => [e.m.map(J), e.brut, ar(e.vic, 2), e.p, ...(R === "attaquant" ? [e.part] : [])];
    const pc = (l) => (l.length ? ar(part(l), 2) : null), ELEM = Object.fromEntries(noms.map((x) => [x, P[nu(x)].element]));
    const NB = (s) => combats[s.m][s.k].n;
    roles[R] = {
      nombre: base.length, situations: Math.max(...noms.map((x) => sit[x].length)),
      liste: G.map((o) => {
        const s = sit[o.x], elem = ELEM[o.x], faible = (z) => combats[z.m][z.k].faible.includes(elem);
        const d = connus(nu(o.x));
        if (serre(o.v, o.e, "global")) d.push("limite");
        const forces = {
          equipe: groupes.map((g) => [g, pc(s.filter((z) => z.g === g))]).filter(([, v]) => v !== null),
          mode: MODES.map((m) => [m, pc(s.filter((z) => z.m === m))]),
          ennemis: [["un", s.filter((z) => NB(z) === 1)], ["peu", s.filter((z) => NB(z) > 1 && NB(z) < 20)], ["foule", s.filter((z) => NB(z) >= 20)]].map(([n, l]) => [n, pc(l)]).filter(([, v]) => v !== null),
          ...(R === "attaquant" ? { faiblesse: [["oui", pc(s.filter(faible))], ["non", pc(s.filter((z) => !faible(z)))]].filter(([, v]) => v !== null) } : {}),
        };
        return { id: J(nu(o.x)), ...(o.x.includes("@") ? { ex: true } : {}), rang: rang(ar(o.v, 4), "global"), v: ar(o.v, 4), e: ar(o.e), rangs: MODES.map((m) => { const y = parMode[m].l.find((z) => z.x === o.x); return rang(ar(y.v, 4), k); }), forces, cone: P[nu(o.x)].cone.idJeu, ...(d.length ? { d } : {}) };
      }).sort((a, b) => b.v - a.v),
    };
    for (const m of MODES) {
      const M = parMode[m];
      ((modes[m] ||= { combats: combats[m] })[R]) = {
        milieu: Math.round(M.milieu), ...(M.sans === undefined ? {} : { sans: Math.round(M.sans) }),
        liste: M.l.map((o) => {
          const u = L.find((z) => z.mode === m && cle(z) === o.x), d = connus(nu(o.x));
          // Attaquant : [palier, équipe…, part des DGT qui compte]. Allié : [palier, attaquant, équipe avec lui…, équipe sans lui…].
          const equipes = PAL.flatMap((g) => (R === "attaquant" ? (u.lignes[g] ? [[g, ...eq(u.lignes[g])]] : []) : Object.entries(u.brut[g] || {}).map(([a, z]) => [g, J(a), eq(z.avec), eq(z.sans)])));
          const sans = approche[m].some(Boolean) && !approche[m].every(Boolean);
          if (sans && R === "attaquant") { // rang différent sans les combats dont une règle de boss est approchée
            const t = (x) => (POINTS.includes(m) ? (l) => 1 / moy(l) : geo)(groupes.map((g) => de[`${m} ${x}`][g]).filter(Boolean).flatMap((l) => (POINTS.includes(m) ? l.pn : l.n).filter((_, i) => !approche[m][i])));
            if (rang(med(base.map(t)) / t(o.x), k) !== rang(o.v, k)) d.push("boss");
          }
          if (serre(o.v, o.e, k)) d.push("limite");
          return { id: J(nu(o.x)), ...(o.x.includes("@") ? { ex: true } : {}), rang: rang(ar(o.v, 4), k), v: ar(o.v, 4), t: Math.round(o.t), ...(o.pe === undefined ? {} : { pe: Math.round(o.pe) }), e: ar(o.e), equipes, cone: P[nu(o.x)].cone.idJeu, ...(d.length ? { d } : {}) };
        }).sort((x, y) => (k === "allie" ? x.v - y.v : y.v - x.v)),
      };
    }
  }
  return { version: APP_VERSION, jeu: VERSION, nom: VERSIONS[VERSION].nom, date, combats: U.reduce((t, x) => t + (x.combats || 0), 0), reference: { sousStats: ROLLS_REF }, paliers: Object.fromEntries(Object.entries(PALIERS).map(([t, x]) => [t, x.nom])), seuils: SEUILS, global: roles, modes };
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
