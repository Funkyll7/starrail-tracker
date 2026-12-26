// Rejoue tous les nœuds réels importés de HoYoLAB (compte.jeu) avec leur équipe et leur bénédiction exactes, et compare au simulateur.
// COMPTE=/chemin/export.json N=200 node tools/mesure/reels.mjs [filtre]
import { lireCompte } from "./compte.mjs";
import { readFileSync } from "node:fs";
const R = new URL("../../", import.meta.url).pathname;
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte, equipePourSim } from "../../assets/js/domain/sim/profils.js";
import { simulerMoitie, moitiesDe } from "../../assets/js/domain/sim/modes.js";
const c = lireCompte();
if (process.env.MAIN) for (const k of ["phainon", "robin"]) if (c.personnages[k]) c.personnages[k].modeMain = true; // MAIN=1 : Phaénon et Robin joués à la main
definirGlobaux(globauxDuCompte(c.personnages));
const D = (f) => JSON.parse(readFileSync(R + "data/modes/" + f + ".json"));
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 1, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
const parJeu = {};
for (const [slug, p] of Object.entries(c.personnages)) if (p.gameId) parJeu[String(p.gameId)] = slug;
Object.assign(parJeu, { 8007: "rmc", 8008: "rmc" });
const N = Number(process.env.N || 200), filtre = process.argv[2];
const FEVER = { "Délire": "delire", "Euphorie": "euphorie", "Fan de devinettes": "fan" }; // Toccata, Fugato : effets non simulés (saison 2027)
// Un étage importé peut porter deux records : le normal et le stellaire (r.stellaire), chacun avec ses équipes.
const records = Object.entries(c.jeu || {}).flatMap(([cle, r]) => (r.stellaire && r.stellaire.noeuds ? [[cle, r], [cle, { ...r.stellaire, tierce: true, stel: true }]] : [[cle, r]]));
for (const [cle, r] of records) {
  if (r.stel) console.log(`${cle} STELLAIRE`);
  if (!r.noeuds || (filtre && !cle.includes(filtre))) continue;
  const [mode, sid0, bas0] = cle.split("|");
  // Record reporté par le jeu : HoYoLAB le range dans la saison en cours, mais ses bénédictions sont celles d'une saison passée (constaté le 2026-12-23 : Ombre 30223, Fiction 20283).
  const bonus = r.noeuds.map((n) => n.bonus).filter(Boolean);
  const aBonus = (x) => { const t = JSON.stringify(x.buffsAuChoix || []); return bonus.every((b) => t.includes(`"${b}"`)); };
  const saison = D(mode).filter((x) => Number(x.id) <= Number(sid0) && ((mode !== "ombre" && mode !== "fiction") || !(D(mode).find((y) => String(y.id) === sid0) || {}).buffsAuChoix || aBonus(x))).sort((a, b) => b.id - a.id)
    .find((x) => mode === "ombre" || mode === "fiction" || String(x.id) === sid0);
  const sid = saison ? String(saison.id) : sid0, bas = sid === sid0 ? bas0 : sid + bas0.slice(sid0.length);
  if (sid !== sid0) console.log(`${cle} : record de la saison ${sid}`);
  if (!saison) continue;
  const num = mode === "chaos" ? Number(bas) % 100 : Number(bas.slice(sid.length));
  const niveaux = saison.etages || saison.niveaux || [];
  const niv = niveaux.find((e) => String(e.id) === bas) || niveaux.find((e) => e.etage === num);
  if (!niv) { console.log(cle, "étage introuvable", niveaux.map((e) => `${e.id}:${e.etage}`).join(" ")); continue; }
  const parts = moitiesDe(mode, saison, niv, r.tierce ? "stellaire" : "normal");
  let somme = 0;
  const tirages = [];
  r.noeuds.forEach((n, i) => {
    const m = n.ids.map((id) => parJeu[id] || `?${id}`);
    const { team, manquants } = equipePourSim(m, c.personnages);
    if (!parts[i] || manquants.length) { console.log(cle, i + 1, m.join(","), "non simulable", manquants); return; }
    const p = parts[i], nv = { ...p.niv };
    if (mode === "fiction" && saison.type === "Fever" && FEVER[n.bonus]) nv.fever = { buff: FEVER[n.bonus] };
    if (mode === "ombre" && n.bonus && nv.buffsNoeud) nv.buffsNoeud = nv.buffsNoeud.filter((b) => b.nom === n.bonus);
    const x = simulerMoitie(team, mode, nv, p.moitie, DATA, N, 1);
    const pts = mode === "fiction" || mode === "ombre", v = pts ? x.points : x.cycles;
    somme += v.med;
    const pc = (l, reel) => `, réel au percentile ${Math.round((l.filter((y) => y < reel).length + l.filter((y) => y === reel).length / 2) / l.length * 100)}`;
    const lb = (x.bruts || []).map((b) => (pts ? b.points ?? b.score : b.cycles)).filter((y) => y != null);
    if (!pts) tirages.push(lb);
    const rang = lb.length && (pts ? n.score : n.cycles) != null ? pc(lb, pts ? n.score : n.cycles) : "";
    const reel = pts ? n.score : n.cycles; // part des combats au moins aussi bons que le record (garde-fou)
    const mieux = lb.length && reel != null ? `, au moins aussi bons ${Math.round(lb.filter((y) => (pts ? y >= reel : y <= reel)).length / lb.length * 1000) / 10} %` : "";
    console.log(`${cle} n${i + 1} ${m.join(",")} [${n.bonus || "-"}${mode === "ombre" && nv.buffsNoeud && !nv.buffsNoeud.length ? " INCONNUE" : ""}] réel ${pts ? n.score : n.cycles ?? "?"} sim ${v.med} (80 % : ${v.p10}-${v.p90} ; min-max : ${Math.min(...lb)}-${Math.max(...lb)}) v${Math.round(x.victoire * 100)}%${rang}${mieux}`);
  });
  if (mode === "chaos" && tirages.length === r.noeuds.length) {
    const t = tirages[0].map((y, k) => tirages.reduce((q, l) => q + (l[k] ?? 0), 0)).sort((a, b) => a - b);
    console.log(`${cle} total réel ${r.cycles} cycles, sim ${t[Math.floor(t.length / 2)]} (80 % : ${t[Math.floor(t.length * 0.1)]}-${t[Math.floor(t.length * 0.9)]} ; min-max : ${t[0]}-${t[t.length - 1]}), ${Math.round(t.filter((y) => y <= r.cycles).length / t.length * 100)} % des combats en ${r.cycles} ou moins`);
  }
}
