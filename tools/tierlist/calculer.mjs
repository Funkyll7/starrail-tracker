/**
 * calculer.mjs — calcule la tier list d'une version du jeu et écrit data/tierlist/<version>.json. Reprend où il s'était arrêté.
 *   VERSION=4.8-1 node tools/tierlist/calculer.mjs <dossier de travail> [modes] [persos]
 * Bien plus vite sur GitHub (.github/workflows/tierlist.yml, environ 30 minutes) : PART=i/n ne fait qu'une part des tâches, sans publier.
 * À refaire à chaque nouvelle saison, nouveau personnage, ou règle du simulateur qui change des résultats.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { D } from "./reference.mjs";
import { MODES, VERSION, roster } from "./combats.mjs";
import { role } from "./roles.mjs";

const [dossier, modes = MODES.join(","), choix = ""] = process.argv.slice(2);
if (!dossier) { console.error("dossier de travail manquant"); process.exit(1); }
mkdirSync(dossier, { recursive: true });
const P = Object.values(roster()).filter((p) => !choix || choix.split(",").includes(p.id));
/** Persos à eidolon d'affinité (jeu 4.7) : classés une seconde fois avec lui. */
const affinite = parseFloat(VERSION) >= 4.7 ? Object.keys(D("reference/ex-eidolons")).flatMap((id) => P.filter((p) => p.gameId === id).map((p) => `${p.id}@ex`)) : [];
const attaquants = [...P.filter((p) => role(p) === "attaquant").map((p) => p.id), ...affinite];

let echecs = 0;
const lancer = (args) => new Promise((ok) => {
  const p = spawn(process.execPath, args, { stdio: ["ignore", "inherit", "inherit"] });
  p.on("close", (c) => { if (c) { echecs++; console.error("ÉCHEC", args.slice(1).join(" ")); } ok(); });
});
const [part, parts] = (process.env.PART || "0/1").split("/").map(Number), ici = (f) => fileURLToPath(new URL(f, import.meta.url));
const taches = modes.split(",").flatMap((m) => [
  ...attaquants.map((x) => [ici("usage.mjs"), m, x, "attaquant", `${dossier}/u-${m}-${x}.json`]),
  ...P.filter((p) => role(p) !== "attaquant").map((p) => [ici("usage.mjs"), m, p.id, role(p), `${dossier}/u-${m}-${p.id}.json`]),
  ...attaquants.map((x) => [ici("attaquant.mjs"), m, x, `${dossier}/a-${m}-${x}.json`]), // sa meilleure équipe, parmi tous les personnages
]).filter((_, i) => i % parts === part).filter((t) => !existsSync(t.at(-1)));
await Promise.all(cpus().map(async () => { while (taches.length) await lancer(taches.shift()); }));
if (echecs) { console.error(`${echecs} calcul(s) en échec : relancer la même commande`); process.exit(1); }
if (!choix && parts === 1) await lancer([ici("publier.mjs"), dossier]);
