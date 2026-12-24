/**
 * commun.js — petits morceaux d'interface partagés par les onglets.
 */

import { h, svg, nb } from "../core/dom.js";
import { niveauSim } from "../domain/sim/profils.js";
import { t as trad, LOCALE } from "../core/langue.js";

export const ELEMENTS = {
  quantum: { nom: "Quantique", c: "var(--el-quantum)" },
  imag: { nom: "Imaginaire", c: "var(--el-imag)" },
  ice: { nom: "Glace", c: "var(--el-ice)" },
  wind: { nom: "Vent", c: "var(--el-wind)" },
  fire: { nom: "Feu", c: "var(--el-fire)" },
  phys: { nom: "Physique", c: "var(--el-phys)" },
  lightning: { nom: "Foudre", c: "var(--el-lightning)" },
};

export const BUFFS = {
  force: "Force inarrêtable",
  innervation: "Innervation",
  momentum: "Élan inarrêtable",
};

export const BUFFS_AIDE = {
  force: "mnémosprites : −20 % DÉF ennemie",
  innervation: "+30 % DGT de compétence",
  momentum: "après un ultime : +40 % DGT CRIT, +100 % efficacité de Rupture",
};

export function pastilleElement(el) {
  const e = ELEMENTS[el];
  return h("span", { class: "pastille", style: { background: e ? e.c : "var(--muted)" }, title: e ? e.nom : "élément inconnu" });
}

export function etoiles(n) {
  return n ? h("span", { class: `etoiles r${n}` }, "★".repeat(n)) : null;
}

export function nomPerso(compte, id) {
  const p = compte.personnages[id];
  return p ? p.nom : id;
}

export function badgeSim(p) {
  const n = niveauSim(p);
  if (n === "fidele") return h("span", { class: "badge badge-sim", title: "Kit codé et relu sur les données du jeu 4.7" }, "simulé");
  if (n === "auto") return h("span", { class: "badge", title: "Kit générique lu dans les textes du jeu : DGT, soins, boucliers, coût en PV" }, "kit générique");
  return null;
}

export function badgeSource(p) {
  if (p.source === "uid") {
    const d = p.importeLe ? new Date(p.importeLe).toLocaleDateString(LOCALE) : "";
    return h("span", { class: "badge badge-uid", title: "Importé depuis la vitrine du profil" }, `UID ${d}`);
  }
  if (p.source === "manuel") return h("span", { class: "badge" }, "manuel");
  if (p.source === "captures") return h("span", { class: "badge", title: "Relevé sur captures d'écran" }, "captures");
  return h("span", { class: "badge badge-vide" }, "à relever");
}

/** Liste de sélection de persos. */
export function selectPerso(compte, valeur, attrs = {}) {
  const liste = compte.listePersos();
  return h(
    "select",
    attrs,
    h("option", { value: "" }, "—"),
    liste.map((p) =>
      h("option", { value: p.id, selected: p.id === valeur }, `${p.nom}${p.kit ? "" : " (non simulé)"}`)
    )
  );
}

export function selectBuff(valeur, attrs = {}) {
  return h(
    "select",
    attrs,
    h("option", { value: "" }, "—"),
    Object.entries(BUFFS).map(([k, v]) => h("option", { value: k, selected: k === valeur }, v))
  );
}

/** Champ de formulaire étiqueté. */
export function champ(label, controle, aide, large = false) {
  return h("label", { class: large ? "champ large" : "champ" }, h("span", { class: "champ-label" }, label), controle, aide ? h("small", { class: "aide" }, aide) : null);
}

/**
 * Histogramme des scores simulés. `ligne` = score visé (trait vertical).
 * Deux séries possibles (avant / après) superposées.
 */
export function histogramme(series, ligne) {
  const W = 320;
  const H = 110;
  const bornes = series[0].histo.bornes;
  const max = Math.max(1, ...series.flatMap((s) => s.histo.comptes.map((c) => c / s.histo.n)));
  const bw = W / bornes.length;
  const x = (score) => ((score - 2000) / 1400) * W;
  const enfants = [];
  series.forEach((s, k) => {
    s.histo.comptes.forEach((c, i) => {
      const hauteur = (c / s.histo.n / max) * (H - 18);
      enfants.push(svg("rect", { x: i * bw + 1 + k * (bw / 2 - 1), y: H - 14 - hauteur, width: bw / series.length - 1, height: hauteur, rx: 1, class: `barre barre-${k}` }));
    });
  });
  if (Number.isFinite(ligne)) {
    enfants.push(svg("line", { x1: x(ligne), x2: x(ligne), y1: 0, y2: H - 14, class: "cible" }));
    enfants.push(svg("text", { x: Math.min(W - 40, x(ligne) + 3), y: 10, class: "cible-txt" }, nb(ligne)));
  }
  for (const v of [2000, 2400, 2800, 3200]) enfants.push(svg("text", { x: x(v), y: H - 2, class: "axe" }, nb(v)));
  return h(
    "figure",
    { class: "histo" },
    svg("svg", { viewBox: `-16 0 ${W + 32} ${H}`, role: "img", "aria-label": "Répartition des scores simulés" }, enfants),
    series.length > 1
      ? h("figcaption", {}, h("span", { class: "leg leg-0" }, series[0].nom), h("span", { class: "leg leg-1" }, series[1].nom))
      : null
  );
}

export function progression() {
  const barre = h("div", { class: "prog-barre" });
  const txt = h("span", { class: "prog-txt" }, "");
  const el = h("div", { class: "prog", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100 }, barre, txt);
  return {
    el,
    maj(f, message) {
      barre.style.width = `${Math.round(Math.min(1, f) * 100)}%`;
      el.setAttribute("aria-valuenow", Math.round(f * 100));
      txt.textContent = trad(message || "");
    },
  };
}

/**
 * Textes du jeu genrés : « {M#du pionnier}{F#de la pionnière} ». `femme` : true / false pour
 * choisir (Pionnière = ID pair), absent pour garder les deux (« du pionnier / de la pionnière »).
 */
export function genre(t, femme) {
  return String(t ?? "").replace(/\{([MF])#([^}]*)\}\{([MF])#([^}]*)\}/g, (_, g1, a, g2, b) => {
    const m = g1 === "M" ? a : b;
    const f = g1 === "F" ? a : b;
    return femme === undefined ? (m === f ? m : `${m}/${f}`) : femme ? f : m;
  }).replace(/\{[MF]#([^}]*)\}/g, "$1");
}

/** Bonus d'une trace mineure, en clair (« DGT CRIT +5,3 % »). */
export const NOMS_MINEURES = {
  atk_pct: "ATQ", hp_pct: "PV", def_pct: "DÉF", cr: "CRIT", cd: "DGT CRIT", spd: "VIT", ehr: "chances d'app.", res: "RÉS effets", brk: "Rupture",
  dmg_physical: "DGT physiques", dmg_fire: "DGT de feu", dmg_ice: "DGT de glace", dmg_lightning: "DGT de foudre", dmg_wind: "DGT de vent",
  dmg_quantum: "DGT quantiques", dmg_imaginary: "DGT imaginaires", ElationDamageAddedRatioBase: "Allégresse",
};
export function libelleMineure(k, v) {
  if (k === "ElationDamageAddedRatioBase") return `Allégresse +${nb(v * 100, 1)} %`;
  return `${NOMS_MINEURES[k] || k} +${nb(v, 1)}${k === "spd" ? "" : " %"}`;
}
