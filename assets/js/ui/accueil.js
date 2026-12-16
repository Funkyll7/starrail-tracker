/**
 * accueil.js — page d'accueil (les quatre modes de jeu) et page de chaque mode.
 *
 * Accueil : Mémoire du chaos, Fiction pure et Fantômes de l'apocalypse côte à côte, puis
 * l'Arbitrage d'anomalie en dessous, présenté comme le boss final (le mode le plus dur, qui ne
 * s'ouvre qu'après trois étoiles partout). Les emblèmes sont des dessins originaux, pas les
 * logos du jeu. Saison en cours et dates : data/modes/index.json (données du jeu 4.7).
 *
 * Page d'un mode : en-tête du mode, puis ses sous-onglets. Pour les Fantômes de l'apocalypse
 * (le mode simulé) : Saison, Équipes, Palier, Top 3, Runs ; pour les autres : Saison.
 */

import { h, vider, nb } from "../core/dom.js";
import { charger, rendreSaison } from "./base.js";
import { rendreEquipes } from "./equipes.js";
import { rendrePalier } from "./palier.js";
import { rendreTop3 } from "./top3.js";
import { rendreRuns } from "./runs.js";
import { rendreSalle } from "./salle.js";

/** Emblèmes originaux (traits dorés), un par mode. */
const EMBLEMES = {
  chaos: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="27" stroke="currentColor" stroke-width="2"/><path d="M32 8 L36 28 L56 32 L36 36 L32 56 L28 36 L8 32 L28 28 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M15 15 L49 49 M49 15 L15 49" stroke="currentColor" stroke-width="1" opacity="0.5"/></svg>',
  fiction: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M32 18 C24 12 14 12 8 14 V50 C14 48 24 48 32 54 C40 48 50 48 56 50 V14 C50 12 40 12 32 18 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M32 18 V54" stroke="currentColor" stroke-width="2"/><path d="M14 22 C19 21 24 22 27 24 M14 30 C19 29 24 30 27 32 M37 24 C40 22 45 21 50 22 M37 32 C40 30 45 29 50 30" stroke="currentColor" stroke-width="1.5" opacity="0.6" stroke-linecap="round"/></svg>',
  ombre: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="18" stroke="currentColor" stroke-width="2"/><path d="M40 16 A18 18 0 1 0 40 48 A14 14 0 1 1 40 16 Z" fill="currentColor" opacity="0.85"/><path d="M32 4 V10 M32 54 V60 M4 32 H10 M54 32 H60 M12 12 L16 16 M48 48 L52 52 M52 12 L48 16 M16 48 L12 52" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.6"/></svg>',
  arbitrage: '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M32 6 V16 M27 11 H37" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M22 22 C22 17 42 17 42 22 L39 42 H25 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M22 46 H42 L45 52 H19 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16 58 H48" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M50 40 C50 34 56 34 57 38 C58 41 55 42 55 45 H58 V50 H48 C47 46 49 44 50 40 Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" opacity="0.7"/><path d="M10 44 a3 3 0 1 1 6 0 a3 3 0 1 1 -6 0 M9 50 H17 L16 47 H10 Z" stroke="currentColor" stroke-width="1.5" opacity="0.7"/></svg>',
};

/** Les modes, dans l'ordre de l'accueil. `id` = clé de data/modes/index.json. */
export const MODES = [
  { id: "chaos", nom: "Salle de l'oubli", lieu: "Mémoire du chaos · Xianzhou · Belobog", resume: "Mémoire du chaos (12 étages, 2 équipes) et les mémoires de Xianzhou et de Belobog" },
  { id: "fiction", nom: "Fiction pure", lieu: "Trésors de lumière", resume: "4 niveaux · 2 équipes · score par vagues d'ennemis" },
  { id: "ombre", nom: "Fantômes de l'apocalypse", lieu: "Trésors de lumière", resume: "4 niveaux · 2 nœuds · score contre un boss", simule: true },
  { id: "arbitrage", nom: "Arbitrage d'anomalie", lieu: "Défi ultime", resume: "3 Cavaliers puis le Roi en échec · ennemis niv. 95", boss: true },
];

export function emblemeMode(id, classe = "embleme") {
  const s = h("span", { class: `${classe} embleme-jeu` });
  // Insigne officiel du mode (spriteoutput/challengetierce, challengepeak) ; dessin doré de repli si l'image manque.
  s.append(h("img", { src: `assets/img/icones/mode-${id}.webp`, alt: "", decoding: "async",
    onerror: (e) => { s.classList.remove("embleme-jeu"); s.innerHTML = EMBLEMES[id] || ""; } }));
  return s;
}

/** Saison en cours d'un mode (dates du jeu, heure du serveur Europe = UTC+1). */
function dateServeur(d) {
  return new Date(`${d.replace(" ", "T")}+01:00`);
}
function saisonEnCours(m) {
  const maintenant = new Date();
  const avecDates = (m.saisons || []).filter((s) => s.dates);
  return avecDates.find((s) => dateServeur(s.dates.debut) <= maintenant && maintenant < dateServeur(s.dates.fin))
    || (m.saisons || []).slice(-1)[0] || null;
}
function resteJusqua(fin) {
  const ms = dateServeur(fin) - new Date();
  if (ms <= 0) return "terminée";
  const j = Math.floor(ms / 864e5);
  const hres = Math.floor((ms % 864e5) / 36e5);
  return j > 0 ? `${j} j ${hres} h` : `${hres} h`;
}

/** Ce que le compte sait du mode : meilleur total des Fantômes de l'apocalypse. */
function statutMode(ctx, mode) {
  if (mode.id !== "ombre") return mode.resume;
  const { compte } = ctx;
  const n1 = compte.meilleurScore(1);
  const n2 = compte.meilleurScore(2);
  if (!Number.isFinite(n1) || !Number.isFinite(n2)) return "Nœud 2 simulé · " + mode.resume;
  const objectif = (compte.data.palier && compte.data.palier.objectifTotal) || 6600;
  return `Meilleur total ${nb(n1 + n2)}${n1 + n2 >= objectif ? " ✓" : ` / ${nb(objectif)}`} · Nœud 2 simulé`;
}

function puce(texte, titre = "") {
  return h("span", { class: "puce", title: titre }, texte);
}

/* --------------------------------- accueil --------------------------------- */

export function rendreAccueil(ctx, vue) {
  const principaux = h("div", { class: "modes-principaux" });
  const boss = h("div", { class: "modes-boss" });
  vue.append(
    h("section", { class: "accueil" },
      h("header", { class: "accueil-titre" },
        h("p", { class: "surtitre" }, "Trésors inestimables"),
        h("h2", {}, "Choisis un mode de jeu"),
        h("p", { class: "aide" }, "Saison en cours, tes meilleurs scores et la simulation de chaque mode.")),
      principaux,
      h("div", { class: "separateur-boss" }, h("span", {}, "Défi ultime")),
      boss)
  );
  const index = { modes: [], decors: null };
  // Image officielle de la saison en cours (data/decors.json), sous un voile pour garder le texte lisible.
  const fond = (m, s, voile) => {
    const d = index.decors && index.decors[m.id];
    const url = d && ((s && d[s.id]) || Object.values(d).filter((v) => typeof v === "string").pop());
    if (!url) return "";
    // Fantômes : le sablier officiel du mode par-dessus le fond (dunes et aurore), voile plus léger.
    const sablier = m.id === "ombre" && index.decors.icones && index.decors.icones.sablier;
    if (sablier) return `background-image: linear-gradient(180deg, rgba(10,12,22,.35), rgba(10,12,22,.88)), url("${sablier}"), url("${url}"); background-size: cover, auto 115%, cover; background-position: center, 50% 30%, center; background-repeat: no-repeat;`;
    return `background-image: linear-gradient(180deg, ${voile}), url("${url}"); background-size: cover; background-position: center;`;
  };
  const remplir = () => {
    vider(principaux);
    vider(boss);
    for (const m of MODES) {
      const data = index.modes.find((x) => x.id === m.id) || {};
      const s = saisonEnCours(data);
      const infos = [
        s && s.dates ? puce(`⏱ ${resteJusqua(s.dates.fin)}`, `Jusqu'au ${dateServeur(s.dates.fin).toLocaleDateString("fr-FR")}`) : null,
        m.simule ? puce("Simulé") : puce("Données de la saison"),
      ];
      const aller = () => ctx.aller(`mode-${m.id}`);
      if (m.boss) {
        boss.append(h("button", { type: "button", class: "carte-boss avec-fond", style: fond(m, s, "rgba(20,12,6,.72), rgba(20,12,6,.88)"), onclick: aller },
          emblemeMode(m.id, "embleme embleme-boss"),
          h("div", { class: "carte-boss-textes" },
            h("p", { class: "surtitre" }, "Boss final"),
            h("h3", {}, m.nom),
            h("p", { class: "aide" }, s ? `${s.nom} · ${m.resume}` : m.resume),
            h("div", { class: "puces" }, puce("Se débloque après 3★ partout"), puce("Récompenses cosmétiques"))),
          h("span", { class: "btn btn-or" }, "Affronter")));
      } else {
        principaux.append(h("button", { type: "button", class: "carte-mode avec-fond", style: fond(m, s, "rgba(10,12,22,.55), rgba(10,12,22,.92)"), onclick: aller },
          emblemeMode(m.id),
          h("h3", {}, m.nom),
          h("p", { class: "carte-mode-saison" }, s ? s.nom : "—"),
          h("div", { class: "puces" }, infos),
          h("hr"),
          h("p", { class: "aide" }, statutMode(ctx, m)),
          h("span", { class: "btn btn-primaire" }, "Entrer")));
      }
    }
  };
  remplir();
  charger("data/modes/index.json").then((d) => {
    index.modes = d.modes;
    remplir();
  }).catch(() => {});
  charger("data/decors.json").then((d) => {
    index.decors = d;
    remplir();
  }).catch(() => {});
}

/* ------------------------------- page d'un mode ------------------------------- */

const SOUS_ONGLETS_OMBRE = {
  salle: { titre: "Fantômes", rendre: (ctx, corps) => rendreSalle(ctx, corps, "ombre") },
  saison: { titre: "Saison", rendre: (ctx, corps) => rendreSaison(ctx, corps, "ombre") },
  equipes: { titre: "Équipes", rendre: rendreEquipes },
  palier: { titre: "Palier", rendre: rendrePalier },
  top3: { titre: "Top 3", rendre: rendreTop3 },
  runs: { titre: "Runs", rendre: rendreRuns },
};

export function rendreMode(ctx, vue, id) {
  const m = MODES.find((x) => x.id === id) || MODES[2];
  const sous = m.simule ? SOUS_ONGLETS_OMBRE
    : m.id === "chaos" ? { salle: { titre: "Étages", rendre: (c, corps) => rendreSalle(c, corps, "chaos") }, saison: { titre: "Données", rendre: (c, corps) => rendreSaison(c, corps, m.id) } }
    : m.id === "arbitrage" ? { salle: { titre: "Échiquier", rendre: (c, corps) => rendreSalle(c, corps, "arbitrage") }, saison: { titre: "Données", rendre: (c, corps) => rendreSaison(c, corps, m.id) } }
    : m.id === "fiction" ? { salle: { titre: "Étages", rendre: (c, corps) => rendreSalle(c, corps, "fiction") }, saison: { titre: "Données", rendre: (c, corps) => rendreSaison(c, corps, m.id) } }
    : { saison: { titre: "Saison", rendre: (c, corps) => rendreSaison(c, corps, m.id) } };
  const actif = sous[ctx.sous] ? ctx.sous : m.simule ? "salle" : ["chaos", "fiction", "arbitrage"].includes(m.id) ? "salle" : "saison";
  const entete = h("section", { class: "entete-mode" },
    h("button", { type: "button", class: "lien-retour", onclick: () => ctx.aller("accueil") }, "‹ Accueil"),
    emblemeMode(m.id, "embleme embleme-petit"),
    h("div", {},
      h("p", { class: "surtitre" }, m.boss ? "Boss final" : m.lieu),
      h("h2", {}, m.nom),
      h("p", { class: "aide" }, statutMode(ctx, m))),
    h("nav", { class: "sous-onglets", "aria-label": `Sections — ${m.nom}` },
      Object.entries(sous).map(([k, o]) => h("button", { type: "button", "aria-current": k === actif ? "page" : "false", onclick: () => ctx.aller(`mode-${m.id}`, { sous: k }) }, o.titre))));
  const corps = h("div", { class: "corps-mode" });
  vue.append(entete, corps);
  sous[actif].rendre(ctx, corps);
}
