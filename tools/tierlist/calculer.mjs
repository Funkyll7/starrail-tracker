/**
 * calculer.mjs — calcule la tier list et écrit data/tierlist.json. Compter 5 heures sur 4 cœurs ; reprend où il s'était arrêté.
 *   node tools/tierlist/calculer.mjs <dossier de travail> [modes] [persos]
 *   node tools/tierlist/calculer.mjs /tmp/tl                    tout
 *   node tools/tierlist/calculer.mjs /tmp/tl chaos phainon,robin   un essai
 * Bien plus vite sur GitHub (.github/workflows/tierlist.yml) : PART=i/n ne fait qu'une part des tâches, ETAPE=1 (attaquants), 2 (alliés) ou 3 (mesures).
 * À refaire à chaque nouvelle saison, nouveau personnage, ou règle du simulateur qui change des résultats.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { compteReference, D } from "./reference.mjs";

const [dossier, modes = "chaos,fiction,ombre,arbitrage", choix = ""] = process.argv.slice(2);
if (!dossier) { console.error("dossier de travail manquant"); process.exit(1); }
mkdirSync(dossier, { recursive: true });
const P = compteReference(), garde = (x) => !choix || choix.split(",").includes(x);
/** Voies sans attaquant principal : on ne leur cherche pas d'équipe où ils font le plus de DGT. */
const SANS_ATTAQUE = new Set(["Shaman", "Knight", "Priest"]);
/** Persos de la Nihilité, du Souvenir ou de l'Allégresse dont le kit aide surtout les autres : jugés comme alliés seulement. */
const AIDENT = new Set(["pela", "jiaoqiu", "fugue", "dahlia", "silverwolf", "cipher", "hyacine", "robinest", "rmc", "cyrene", "yaoguang", "aion", "perle"]);
const attaquants = Object.values(P).filter((p) => !SANS_ATTAQUE.has(p.voie) && !AIDENT.has(p.id) && garde(p.id)).map((p) => p.id);
/** Persos à eidolon d'affinité : classés une seconde fois avec lui (fichiers x- et y-). */
const AFFINITE = Object.keys(D("reference/ex-eidolons")).map((id) => Object.values(P).find((p) => p.gameId === id).id).filter(garde);
const tous = Object.keys(P).filter(garde);

let echecs = 0;
const lancer = (args) => new Promise((ok) => {
  const p = spawn(process.execPath, args, { stdio: ["ignore", "inherit", "inherit"] });
  p.on("close", (c) => { if (c) { echecs++; console.error("ÉCHEC", args.slice(1).join(" ")); } ok(); });
});
const [part, parts] = (process.env.PART || "0/1").split("/").map(Number), ETAPE = process.env.ETAPE || "";
async function tout(taches) {
  const l = taches.filter((_, i) => i % parts === part).filter((t) => !existsSync(t.at(-1)));
  await Promise.all(cpus().map(async () => { while (l.length) await lancer(l.shift()); }));
}
const ici = (f) => fileURLToPath(new URL(f, import.meta.url)), M = modes.split(",");
const etape = async (n, f) => { if (!ETAPE || ETAPE === n) await tout(M.flatMap(f)); };
await etape("1", (m) => [...attaquants.map((x) => [ici("attaquant.mjs"), m, x, `${dossier}/a-${m}-${x}.json`]), ...AFFINITE.map((x) => [ici("attaquant.mjs"), m, x + "@ex", `${dossier}/x-${m}-${x}.json`])]);
await etape("2", (m) => tous.map((y) => [ici("partenaire.mjs"), m, y, dossier, `${dossier}/p-${m}-${y}.json`]));
await etape("3", (m) => [...attaquants.map((x) => [ici("mesure.mjs"), m, x, dossier, `${dossier}/m-${m}-${x}.json`]), ...AFFINITE.map((x) => [ici("mesure.mjs"), m, x + "@ex", dossier, `${dossier}/y-${m}-${x}.json`])]);
if (echecs) { console.error(`${echecs} calcul(s) en échec : relancer la même commande`); process.exit(1); }
if (!choix && !ETAPE) await lancer([ici("publier.mjs"), dossier]);
