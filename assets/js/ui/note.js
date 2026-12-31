/**
 * note.js — note du build d'un personnage (onglet Personnages) : lance les combats du banc (domain/note.js) et montre le résultat.
 * La note reste dans ce navigateur, avec l'empreinte du build noté : un build changé depuis le dit.
 */
import { t, empreinte } from "../core/langue.js";
import { charger } from "./base.js";
import { ouvre, te, nb, pct, dit, el } from "./coque.js";
import { donneesCombat } from "./recherche.js";
import { jouerNote } from "../domain/calcul.js";
import { preparerNote, finirNote, partiesDuBanc, kitDe, SEUILS_UTILES, RANGS } from "../domain/note.js";
import { aDesStats } from "../domain/sim/profils.js";
import { APP_VERSION } from "../config.js";

const CLE = "srt.notes", MODES = ["chaos", "fiction", "ombre", "arbitrage"];
let N = null, banc = null, tache = null, vu = null;
const notes = () => { if (!N) try { N = JSON.parse(localStorage.getItem(CLE) || "{}"); } catch { N = {}; } return N; };
/** Ce qui compte dans la note : tout le personnage, sauf ses notes, ses dates et ses autres builds. */
const signature = (p) => { const { builds, buildChoisi, notes: _, maj, exMaj, source, ...x } = p; return empreinte(JSON.stringify(x)); };
// Arrondi au point : rejouée sur d'autres graines, la mesure bouge d'environ 1 point (Castorice, Luciole).
const p100 = (v) => pct(Math.round(v * 100));

export const chargerBanc = async () => { banc = await charger("data/reference/banc-note.json"); };
export const notable = (p) => !p.beta && !!banc && !!banc.equipes[kitDe(p)];
/** Note gardée : { rang, force, reliques, utiles, ref, role, vieux } ou null. `vieux` : le build ou le banc a changé depuis. */
export function noteDe(p) { const x = notes()[p.id]; return x ? { ...x, vieux: x.sig !== signature(p) || x.banc !== banc.version } : null; }

async function noter(p, apres) {
  tache = { id: p.id, part: 0 };
  const sig = signature(p);
  feuilleNote(p, apres);
  try {
    const [persos, cones, D, ...m] = await Promise.all([charger("data/reference/persos.json"), charger("data/reference/cones.json"), donneesCombat({ personnages: {}, data: {} }), ...MODES.map((k) => charger(`data/modes/${k}.json`))]);
    const { aideAha, ...DATA } = D; // réglage du compte : le banc est le même pour tous
    const x = preparerNote(p, { banc, persos: persos.persos, cones: Object.values(cones.cones), parties: partiesDuBanc(banc, Object.fromEntries(MODES.map((k, i) => [k, m[i]]))) });
    const r = finirNote(x, await jouerNote(x.taches, DATA, (part) => { tache.part = part; const b = vu === p.id && el("dlg").querySelector("[data-barre]"); if (b) b.style.width = `${part * 100}%`; }));
    notes()[p.id] = { ...r, sig, banc: banc.version, v: APP_VERSION };
    try { localStorage.setItem(CLE, JSON.stringify(N)); } catch { /* place insuffisante : gardée pour cette visite */ }
  } catch (e) { dit(`Calcul impossible : ${e.message}`); }
  tache = null;
  if (vu === p.id && el("dlg").open) feuilleNote(p, apres);
  apres();
}

/** Ce que la note dit, en une phrase. */
function sens(x) {
  if (x.role !== "attaquant") return t(`Ses statistiques montrent ${nb(x.utiles)} améliorations utiles de sous-statistiques. L'équipement de référence en a ${x.ref}.`);
  const d = Math.round(x.reliques * 100) - 100;
  return Math.abs(d) < 2 ? t("À cône et eidolons égaux, son équipe finit ses combats aussi vite qu'avec l'équipement de référence.")
    : t(`À cône et eidolons égaux, son équipe finit ses combats ${pct(Math.abs(d))} plus ${d > 0 ? "vite" : "lentement"} qu'avec l'équipement de référence.`);
}
export function feuilleNote(p, apres) {
  vu = p.id;
  const x = noteDe(p), ici = tache && tache.id === p.id;
  const res = x ? `<div class="nob" data-rang="${x.rang}"><b>${x.rang}</b><p>${sens(x)}</p></div>
<table class="tlt"><tr><th scope="row">${t("Reliques, niveau et traces")}</th><td><b>${p100(x.reliques)}</b></td></tr><tr><th scope="row">${t("Avec ton cône et tes eidolons")}</th><td><b>${p100(x.force)}</b></td></tr><tr><th scope="row">${t("Améliorations utiles")}</th><td><b>${nb(x.utiles)}</b></td></tr></table>
<p class="q">${t("100 % : l'équipement de référence. Un écart d'un point n'est pas sûr. Près d'une limite, la lettre peut donc changer d'un cran.")}${x.vieux ? ` <b>${t("Ce build a changé depuis : relance le calcul.")}</b>` : ""}</p>` : `<p>${t("Le site joue des combats avec ton personnage, puis les mêmes avec l'équipement conseillé par le guide. La note dit ce que valent tes reliques.")}</p>`;
  const action = ici ? `<p>${t("Calcul en cours. Garde le site ouvert.")}</p><div class="bar"><i data-barre style="width:${tache.part * 100}%"></i></div>`
    : tache ? `<p>${t("Un autre personnage est en cours de calcul.")}</p>`
      : !aDesStats(p) ? `<p>${t("Ses statistiques n'ont pas encore été lues : importe ton compte, ou remplis-les à la main.")}</p>`
        : x && !x.vieux ? "" : `<button class="go" data-nog>${t(x ? "Recalculer la note" : "Calculer la note")}</button>`;
  ouvre(`<h3>${t("Note du build")} ${te(p.nom)}</h3>${res}${action}<details class="tlx"><summary>${t("Comment c'est calculé")}</summary><ul class="tlm">
<li>${t("Équipement de référence : niveau 80, sans eidolon pour un 5★, avec le cône et les reliques du guide et 26 améliorations de sous-statistiques.")}</li>
<li>${t("Son équipe est la meilleure de la tier list dans chacun des 4 modes. Ses alliés et les ennemis sont les mêmes pour tous les joueurs.")}</li>
<li>${t("La lettre compare à cône et eidolons égaux. Un joueur qui n'a pas le cône signature n'est donc pas pénalisé.")}</li>
<li>${t(`Repères : ${SEUILS_UTILES.map((n, i) => `${RANGS[i]} dès ${n}`).join(", ")} améliorations utiles. Pour un attaquant, c'est la vitesse obtenue en combat avec autant d'améliorations.`)}</li>
<li>${t("Pour un soutien ou un soigneur, la lettre vient de ses statistiques : au-delà de quelques seuils, elles changent à peine la durée d'un combat.")}</li></ul></details>`, { garde: !!ici || !!x, apres: () => { vu = null; } });
}
export const lancerNote = (p, apres) => { if (!tache) noter(p, apres); };
