/** traduire_fiches.mjs DOSSIER — rassemble les lots traduits (NOM.json : phrases françaises, NOM.en.txt : « n|anglais ») dans data/en/fiches.json. */
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { empreinte } from "../assets/js/core/langue.js";
const dossier = process.argv[2], sortie = new URL("../data/en/fiches.json", import.meta.url);
const d = existsSync(sortie) ? JSON.parse(readFileSync(sortie, "utf8")) : {};
for (const f of readdirSync(dossier).filter((x) => x.endsWith(".en.txt")).sort()) {
  const fr = JSON.parse(readFileSync(`${dossier}/${f.replace(".en.txt", ".json")}`, "utf8"));
  const en = readFileSync(`${dossier}/${f}`, "utf8").trimEnd().split("\n").map((l) => /^(\d+)\|(.*)$/.exec(l));
  if (en.length !== fr.length || en.some((m, i) => !m || Number(m[1]) !== i)) { console.log("lot ignoré :", f, en.length, fr.length); continue; }
  fr.forEach((s, i) => { if (en[i][2].trim()) d[empreinte(s.replace(/[\s\u00a0\u202f]+/g, " ").replace(/’/g, "'").trim())] = en[i][2].trim(); });
}
writeFileSync(sortie, JSON.stringify(Object.fromEntries(Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1)))));
console.log(Object.keys(d).length, "phrases");
