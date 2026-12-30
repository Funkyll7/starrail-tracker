/**
 * partenaire.mjs — ce qu'un allié (soutien, soigneur, appui) apporte aux meilleurs attaquants d'un mode.
 *   node tools/tierlist/partenaire.mjs <mode> <perso> <dossier des attaquants> <sortie.json>
 *
 * Pour un attaquant donné : temps de sa meilleure équipe AVEC l'allié ÷ temps de sa meilleure équipe SANS lui. 0,80 = 20 % plus rapide avec lui.
 * Ici : les meilleures équipes avec et sans lui, chez les attaquants (parmi les PANEL plus rapides du mode) qui l'aiment le plus. Le rapport final est fait
 * par publier.mjs, qui réunit les équipes trouvées par tous ces calculs.
 * L'attaquant doit rester le premier en DGT.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { Banc } from "./combats.mjs";

const PANEL = 12, ESSAIS = 6, COURTE = 10, SOINS = 5, CONNUES = 8;
const [mode, Y, dossier, sortie] = process.argv.slice(2), t0 = Date.now();
const B = new Banc(mode), TOUS = B.noeuds.map((_, k) => k), CRIBLE = B.noeuds.length > 6 ? [0, 3, 6] : [0, 3, 4];
const panel = readdirSync(dossier).filter((f) => f.startsWith(`a-${mode}-`)).map((f) => JSON.parse(readFileSync(`${dossier}/${f}`)))
  .filter((c) => c.equipe && B.personne(c.x) !== B.personne(Y)).sort((a, b) => a.temps - b.temps).slice(0, PANEL);
const vu = (c) => (c.equipe.includes(Y) ? 0 : c.allies[Y] ? c.allies[Y].t / Math.min(...Object.values(c.allies).map((a) => a.t)) : 9);
const essais = panel.map((c) => ({ c, r: vu(c) })).sort((a, b) => a.r - b.r).slice(0, ESSAIS);

/** Meilleure équipe parmi `equipes` où l'attaquant mène : crible, puis tous les nœuds, puis mesure sur les graines du duel final. */
function meilleure(c, equipes) {
  const vus = new Set(), l = equipes.filter((m) => m && B.valide(m) && !vus.has(m.slice(1).sort().join()) && vus.add(m.slice(1).sort().join()));
  const ref = Object.values(c.allies).reduce((a, x) => Math.min(a, x.t), Infinity);
  const tri = l.map((m) => ({ m, t: B.note(m, CRIBLE, { choix: c.choix, cibles: TOUS.map(() => ref * 6) }).temps })).sort((a, b) => a.t - b.t);
  const sur = [];
  for (const e of tri) {
    if (sur.length >= 3) break;
    const p = B.parts(e.m, [0, 3], c.choix);
    if ((p[c.x] || 0) >= Math.max(...e.m.map((x) => p[x] || 0)) - 1e-9) sur.push(B.note(e.m, TOUS, { n: 1, deb: 50 }));
  }
  sur.sort((a, b) => a.temps - b.temps);
  return sur.slice(0, 2).map((e) => B.note(e.m, TOUS, { n: 4, deb: 200, choix: e.choix })).sort((a, b) => a.temps - b.temps)[0] || null;
}
const survie = (y) => ["Knight", "Priest"].includes(B.P[y].voie) || ["hyacine", "perle"].includes(y);
const lignes = essais.map(({ c }) => {
  const tri = Object.entries(c.allies).filter(([y]) => y !== Y).sort((a, b) => a[1].t - b[1].t);
  // Les meilleurs alliés vus, et toujours quelques soigneurs : sans eux, retirer le seul soigneur d'une équipe la ferait mourir.
  const courte = [...new Set([...tri.slice(0, COURTE), ...tri.filter(([y]) => survie(y)).slice(0, SOINS)].map(([y]) => y))];
  const connue = [c, ...c.autres.map((e) => ({ equipe: e.m, temps: e.temps }))].map((e) => ({ m: e.equipe, temps: e.temps }));
  const mini = (l) => l.filter(Boolean).sort((a, b) => a.temps - b.temps)[0] || null;
  let avec = mini(connue.filter((e) => e.m.includes(Y))), sans = mini(connue.filter((e) => !e.m.includes(Y)));
  if (c.equipe.includes(Y)) {
    sans = mini([sans, meilleure(c, [...courte.map((z) => c.equipe.map((x) => (x === Y ? z : x))), ...tri.map(([, a]) => a).filter((a) => !a.m.includes(Y)).slice(0, CONNUES).map((a) => a.m)])]);
  } else {
    const base = [c.allies[Y] && c.allies[Y].m, ...[1, 2, 3].map((s) => c.equipe.map((x, i) => (i === s ? Y : x)))].filter(Boolean);
    const m0 = base[0], libres = [1, 2, 3].filter((s) => m0[s] !== Y);
    avec = mini([avec, meilleure(c, [...base, ...libres.flatMap((s) => courte.map((z) => m0.map((x, i) => (i === s ? z : x))))])]);
  }
  const net = (e) => e && { m: e.m, t: Math.round(e.temps) };
  return { x: c.x, avec: net(avec), sans: net(sans) };
});
writeFileSync(sortie, JSON.stringify({ mode, y: Y, lignes, combats: B.combats, s: Math.round((Date.now() - t0) / 1000) }));
console.log(mode, Y, lignes.map((l) => `${l.x} ${l.avec ? l.avec.t : "-"}/${l.sans ? l.sans.t : "-"}`).join(", "), `${B.combats} combats ${Math.round((Date.now() - t0) / 1000)} s`);
