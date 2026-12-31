/**
 * persos.js — onglet « Compte » : import par UID et fiches des personnages.
 */

import { chargerPersosJeu, aCompleter } from "../domain/groupes.js";
import { tracesDe } from "../domain/sim/traces-jeu.js";
import { TRACES_BRANCHEES, RAISON_SANS_EFFET } from "../domain/sim/battle.js";
import { imgPerso, imgCone, imgSet, imgElement, imgVoie, rarete } from "./images.js";
import { couvertureDe } from "./scenario.js";
import { h, vider, remplir, toast, nb, dialogue, maintenant, pluriel } from "../core/dom.js";
import { CONFIG } from "../config.js";
import { importerUid, lireReponse, fusionImport, retrouver, NOM_STAT, NOM_SLOT, STAT_EN_PCT } from "../domain/mihomo.js";
import { NOM_KIT, repondA, cle, kitAutoDe, progression } from "../domain/sim/profils.js";
import { rollsActuels } from "../domain/sim/palier.js";
import { CONES, trouverCone, seulementS1 } from "../domain/sim/catalogue-cones.js";
import { ELEMENTS, pastilleElement, etoiles, badgeSim, badgeSource, champ, genre, libelleMineure } from "./commun.js";
import { t as trad } from "../core/langue.js";
import { avecBeta } from "../domain/beta.js";

const etat = { filtre: "", simulesSeulement: false, apercu: null, secours: false, message: "" };

export function rendrePersos(ctx, racine) {
  vider(racine);
  remplir(racine, blocImport(ctx), blocCones(ctx), blocListe(ctx));
}

/* ------------------------------ cônes possédés ------------------------------ */

/**
 * L'import UID ne voit que les cônes ÉQUIPÉS par les persos en vitrine : pour
 * que le calculateur propose des cônes, il faut savoir ceux qu'on possède.
 * Seuls les cônes du catalogue (effets vérifiés) sont listés.
 */
export function blocCones(ctx) {
  const { compte } = ctx;
  const possedes = new Map((compte.data.cones || []).map((c) => [c.id, c]));
  const etatLocal = new Map([...possedes].map(([k, v]) => [k, { ...v }]));
  const enregistrer = () => {
    compte.enregistrerCones([...etatLocal.values()].filter((c) => c.n > 0).map(({ id, s, n }) => ({ id, s, n })));
    toast("Cônes enregistrés.", "ok");
    ctx.rafraichir();
  };
  const voies = [...new Set(CONES.map((c) => c.voie))];
  const groupes = voies.map((voie) =>
    h("div", { class: "groupe-cones" },
      h("h4", {}, voie),
      CONES.filter((c) => c.voie === voie).map((c) => {
        const e = etatLocal.get(c.id) || { id: c.id, s: 1, n: 0 };
        const cb = h("input", { type: "checkbox", checked: e.n > 0 });
        const sup = h("select", { "aria-label": "Superposition" }, [1, 2, 3, 4, 5].map((k) => h("option", { value: k, selected: k === e.s }, `S${k}`)));
        const maj = () => etatLocal.set(c.id, { id: c.id, s: Number(sup.value), n: cb.checked ? Math.max(1, e.n || 1) : 0 });
        cb.addEventListener("change", maj);
        sup.addEventListener("change", () => { if (!cb.checked) cb.checked = true; maj(); });
        return h("label", { class: "ligne-cone", title: c.texte },
          cb, imgCone(c.nom, "icon", "ligne-cone-img") || h("span"), h("span", { class: `etoiles r${c.r}` }, "★".repeat(c.r)), " ",
          h("span", { class: "cone-nom" }, c.fr && !c.fr.startsWith("cône") ? `${c.fr} (${c.nom})` : c.nom),
          seulementS1(c) ? h("small", { title: "Seules les valeurs S1 sont connues" }, " S1*") : null,
          sup);
      }))
  );
  return h("details", { class: "carte bloc-cones" },
    h("summary", {}, h("h2", { class: "inline" }, `Mes cônes de lumière (${possedes.size} cochés)`)),
    h("p", { class: "aide" },
      "Coche ceux que tu possèdes, avec leur superposition. Le calculateur ne propose que ceux-là. Seuls les cônes dont les effets ont été vérifiés sont listés (Souvenir, Harmonie, Abondance : les voies des persos simulés). * = seules les valeurs S1 sont connues."),
    h("div", { class: "grille-cones" }, groupes),
    h("div", { class: "ligne" }, h("button", { class: "btn btn-primaire", type: "button", onclick: enregistrer }, "Enregistrer mes cônes")));
}

/* ------------------------------ import UID ------------------------------ */

export function blocImport(ctx) {
  const { compte } = ctx;
  const uid = h("input", { type: "text", inputmode: "numeric", value: compte.data.joueur.uid || CONFIG.uidParDefaut, size: 11, "aria-label": "UID" });
  const msg = h("p", { class: "aide" }, etat.message);
  const bouton = h("button", { class: "btn btn-primaire", type: "button" }, "Importer la vitrine");

  const lire = async () => {
    bouton.disabled = true;
    msg.textContent = trad("Lecture du profil…");
    try {
      const res = await importerUid(uid.value.trim());
      etat.apercu = res;
      etat.secours = false;
      etat.message = `${pluriel(res.persos.length, "personnage trouvé", "personnages trouvés")} dans la vitrine de ${res.joueur.pseudo || uid.value}.`;
    } catch (e) {
      etat.message = e.message;
      etat.secours = Boolean(e.bloque);
    }
    ctx.rafraichir();
  };
  bouton.addEventListener("click", lire);

  const bloc = h(
    "section",
    { class: "carte bloc-import" },
    h("h2", {}, "Importer par UID"),
    h("p", { class: "aide" },
      "Lit la vitrine du profil en jeu (persos exposés + soutien) : eidolon, cône, reliques avec chaque sous-stat et son nombre de rolls. ",
      "Pour importer d'autres persos, mets-les en vitrine (Profil → Vitrine des personnages), attends quelques minutes, réimporte : les imports se cumulent."),
    h("div", { class: "ligne" }, uid, bouton),
    msg
  );
  if (etat.secours) bloc.append(blocSecours(ctx, uid.value.trim()));
  if (etat.apercu) bloc.append(blocApercu(ctx));
  return bloc;
}

function blocSecours(ctx, uid) {
  const { sync } = ctx;
  const zone = h("textarea", { rows: 4, placeholder: "Colle ici tout le texte de la page ouverte (Ctrl+A, Ctrl+C)…" });
  const lireCollage = () => {
    try {
      etat.apercu = lireReponse(JSON.parse(zone.value));
      etat.secours = false;
      etat.message = `${pluriel(etat.apercu.persos.length, "personnage lu", "personnages lus")} depuis le JSON collé.`;
    } catch (e) {
      toast(`JSON illisible : ${e.message}`, "erreur");
      return;
    }
    ctx.rafraichir();
  };
  const viaGithub = async () => {
    try {
      await sync.lancerImport(uid);
      toast("Import lancé sur GitHub. Compte une minute, puis « Lire l'import GitHub ».", "ok", 6000);
    } catch (e) {
      toast(`${e.message} Le jeton doit avoir le droit « Actions : lecture et écriture ».`, "erreur", 8000);
    }
  };
  const lireGithub = async () => {
    try {
      const { json } = await sync.lireImport(uid);
      etat.apercu = lireReponse(json);
      etat.secours = false;
      etat.message = `${pluriel(etat.apercu.persos.length, "personnage lu", "personnages lus")} depuis l'import GitHub.`;
      ctx.rafraichir();
    } catch (e) {
      toast(e.message, "erreur", 6000);
    }
  };
  return h(
    "div",
    { class: "secours" },
    h("h3", {}, "Le navigateur bloque l'appel direct — deux secours"),
    h("ol", {},
      h("li", {}, "Ouvre ", h("a", { href: CONFIG.mihomo(uid), target: "_blank", rel: "noopener" }, "la réponse de l'API"), ", sélectionne tout, copie, colle ci-dessous :"),
    ),
    zone,
    h("div", { class: "ligne" }, h("button", { class: "btn", type: "button", onclick: lireCollage }, "Lire le JSON collé")),
    h("ol", { start: 2 },
      h("li", {}, "Ou fais télécharger la vitrine par GitHub (workflow « Import UID ») puis relis le fichier produit :")),
    h("div", { class: "ligne" },
      h("button", { class: "btn", type: "button", onclick: viaGithub, disabled: !sync.configure, title: sync.configure ? "" : "Connecte d'abord le dépôt dans Réglages" }, "Lancer l'import GitHub"),
      h("button", { class: "btn", type: "button", onclick: lireGithub }, "Lire l'import GitHub"))
  );
}

function blocApercu(ctx) {
  const { compte } = ctx;
  const { persos, joueur } = etat.apercu;
  const coches = new Map(persos.map((p) => [p.gameId, true]));
  const lignes = persos.map((p) => {
    const ex = retrouver(compte.personnages, p);
    const cb = h("input", { type: "checkbox", checked: true, onchange: (e) => coches.set(p.gameId, e.target.checked) });
    const diff = (k, dec = 0, suffixe = "") => {
      const a = ex && ex.stats ? ex.stats[k] : null;
      const b = p.stats[k];
      const change = Number.isFinite(a) && Math.abs(a - b) > 0.05;
      return h("td", { class: change ? "change" : "" }, `${nb(b, dec)}${suffixe}`, change ? h("small", {}, ` (${nb(a, dec)})`) : null);
    };
    return h(
      "tr",
      {},
      h("td", {}, cb),
      h("td", {}, pastilleElement(p.element), " ", p.nom, " ", p.kit ? h("span", { class: "badge badge-sim" }, "simulé") : null, ex ? null : h("span", { class: "badge badge-uid" }, "nouveau")),
      h("td", {}, `E${p.eidolon ?? "?"}`),
      h("td", {}, p.cone ? `${p.cone.nom} S${p.cone.s}` : "—"),
      diff("hp"), diff("atk"), diff("def"), diff("spd", 1), diff("cr", 1, " %"), diff("cd", 1, " %")
    );
  });
  const enregistrer = () => {
    const date = maintenant();
    const liste = persos
      .filter((p) => coches.get(p.gameId))
      .map((p) => fusionImport(retrouver(compte.personnages, p), p, date));
    if (joueur.uid) compte.enregistrerJoueur(joueur);
    compte.enregistrerPersos(liste, `import UID (${liste.map((p) => p.nom).join(", ")})`);
    // Vitrine : une seule March 7th / Voie du Pionnier → les autres du groupe, au même niveau.
    chargerPersosJeu().then((jeu) => {
      const plus = aCompleter(compte.personnages, jeu);
      if (plus.length) compte.enregistrerPersos(plus, `persos liés (${plus.map((p) => p.nom).join(", ")})`);
    });
    toast(`${pluriel(liste.length, "personnage enregistré", "personnages enregistrés")}.`, "ok");
    etat.apercu = null;
    etat.message = "";
    ctx.rafraichir();
  };
  return h(
    "div",
    { class: "apercu" },
    h("h3", {}, "Aperçu — entre parenthèses, la valeur actuelle si elle change"),
    h("div", { class: "table-defile" },
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ["", "Perso", "Eid.", "Cône", "PV", "ATQ", "DÉF", "VIT", "CRIT", "DGT CRIT"].map((t) => h("th", {}, t)))),
        h("tbody", {}, lignes))),
    h("div", { class: "ligne" },
      h("button", { class: "btn btn-primaire", type: "button", onclick: enregistrer }, "Enregistrer la sélection"),
      h("button", { class: "btn", type: "button", onclick: () => { etat.apercu = null; ctx.rafraichir(); } }, "Annuler"))
  );
}

/* ------------------------------ liste ------------------------------ */

function blocListe(ctx) {
  const { compte } = ctx;
  const recherche = h("input", { type: "search", placeholder: "Chercher un perso…", value: etat.filtre, "aria-label": "Chercher" });
  const grille = h("div", { class: "grille-persos" });
  const remplir = () => {
    vider(grille);
    const f = cle(etat.filtre);
    const liste = compte
      .listePersos()
      .filter((p) => (!f || cle(trad(p.nom)).includes(f) || repondA(p, f)) && (!etat.simulesSeulement || p.kit));
    if (!liste.length) grille.append(h("p", { class: "vide" }, "Aucun perso ne correspond."));
    for (const p of liste) grille.append(cartePerso(ctx, p));
  };
  recherche.addEventListener("input", () => {
    etat.filtre = recherche.value;
    remplir();
  });
  const simules = h("input", { type: "checkbox", checked: etat.simulesSeulement, onchange: (e) => { etat.simulesSeulement = e.target.checked; remplir(); } });
  remplir();
  const n = Object.keys(compte.personnages).length;
  return h(
    "section",
    { class: "bloc-liste" },
    h("div", { class: "ligne entete-liste" },
      h("h2", {}, `Personnages (${n})`),
      recherche,
      h("label", { class: "case" }, simules, " simulés seulement"),
      h("button", { class: "btn", type: "button", onclick: () => editerPerso(ctx, null) }, "+ Ajouter")),
    grille
  );
}

function stat(label, v, dec = 0, suffixe = "") {
  return h("div", { class: "stat" }, h("span", {}, label), h("b", {}, Number.isFinite(v) && v ? `${nb(v, dec)}${suffixe}` : "—"));
}

function cartePerso(ctx, p) {
  const s = p.stats || {};
  // Carte façon inventaire du jeu : portrait sur fond de rareté, étiquette claire au nom,
  // stats sur lignes alternées, cône et sets en vignettes.
  return h(
    "button",
    { class: `carte carte-perso ${rarete(p.rarete)}`, type: "button", onclick: () => editerPerso(ctx, p.id), style: { "--el": ELEMENTS[p.element]?.c || "var(--muted)" } },
    h("div", { class: "cp-portrait" },
      imgPerso(p, "preview", "cp-img"),
      h("span", { class: "cp-icones" }, p.element ? imgElement(p.element) || pastilleElement(p.element) : null, imgVoie(p.voie)),
      p.eidolon !== null && p.eidolon !== undefined ? h("span", { class: "cp-eido" }, `E${p.eidolon}`) : null,
      etoiles(p.rarete)),
    h("div", { class: "cp-etiquette" }, h("strong", {}, p.nom), h("span", {}, `Niv. ${p.niveau || 80}`)),
    h("div", { class: "cp-corps" },
      h("div", { class: "cp-meta" }, badgeSim(p), badgeSource(p)),
      h("div", { class: "cp-stats" },
        stat("PV", s.hp), stat("ATQ", s.atk), stat("DÉF", s.def), stat("VIT", s.spd, 1),
        stat("Taux CRIT", s.cr, 1, " %"), stat("DGT CRIT", s.cd, 1, " %")),
      p.cone ? h("div", { class: "cp-cone", title: p.cone.nom }, imgCone(p.cone.nom, "preview", "cp-cone-img"), h("span", {}, `${tronquer(p.cone.nom, 30)} · S${p.cone.s}`)) : null,
      p.sets && p.sets.length ? h("div", { class: "cp-sets" }, p.sets.map((x) => h("span", { class: "set-pastille", title: x.nom }, imgSet(x.nom), `${tronquer(x.nom, 18)} ${x.n}p`))) : null)
  );
}

function tronquer(t, n) {
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/* ------------------------------ édition ------------------------------ */

const CHAMPS_STATS = [
  ["hp", "PV", 0], ["atk", "ATQ", 0], ["def", "DÉF", 0], ["spd", "VIT", 1],
  ["cr", "Taux CRIT %", 1], ["cd", "DGT CRIT %", 1], ["dmg", "Bonus DGT élém. %", 1],
  ["brk", "Effet de Rupture %", 1], ["err", "Régén. énergie %", 1], ["ehr", "Chances d'app. %", 1], ["res", "RÉS effets %", 1],
];

export function editerPerso(ctx, id, apres = () => ctx.rafraichir()) {
  const { compte } = ctx;
  const p = id ? structuredClone(compte.personnages[id]) : { id: "", nom: "", kit: null, stats: {}, sets: [], source: "manuel", rarete: 5, eidolon: 0 };
  const val = (k, def = "") => (p[k] === null || p[k] === undefined ? def : p[k]);
  const f = {
    nom: h("input", { type: "text", value: val("nom"), required: true }),
    kit: h("select", {},
      h("option", { value: "" }, "— pas simulé —"),
      Object.entries(NOM_KIT).map(([k, n]) => h("option", { value: k, selected: p.kit === k }, n))),
    element: h("select", {}, h("option", { value: "" }, "—"), Object.entries(ELEMENTS).map(([k, e]) => h("option", { value: k, selected: p.element === k }, e.nom))),
    voie: h("input", { type: "text", value: val("voie") }),
    rarete: h("select", {}, [5, 4].map((r) => h("option", { value: r, selected: Number(p.rarete) === r }, `${r}★`))),
    niveau: h("input", { type: "number", min: 1, max: 80, value: val("niveau", 80) }),
    eidolon: h("input", { type: "number", min: 0, max: 6, value: val("eidolon", "") }),
    cone: h("input", { type: "text", value: p.cone ? p.cone.nom : "", list: "liste-cones" }),
    coneS: h("input", { type: "number", min: 1, max: 5, value: p.cone ? p.cone.s : 1 }),
    sets: h("input", { type: "text", value: (p.sets || []).map((s) => `${s.nom} ${s.n}`).join(" ; "), placeholder: "Poétesse du déclin funèbre 4 ; Tranquille demeure des os 2" }),
    notes: h("textarea", { rows: 2 }, val("notes")),
  };
  const st = {};
  for (const [k, , dec] of CHAMPS_STATS) {
    st[k] = h("input", { type: "number", step: dec ? "0.1" : "1", value: p.stats && Number.isFinite(p.stats[k]) ? p.stats[k] : "" });
  }
  const base = {};
  for (const k of ["hp", "atk", "def"]) base[k] = h("input", { type: "number", step: "0.1", value: p.base && Number.isFinite(p.base[k]) ? p.base[k] : "" });

  const contenu = h(
    "div",
    { class: "form-perso" },
    h("datalist", { id: "liste-cones" }, CONES.map((c) => h("option", { value: c.nom }))),
    h("div", { class: "grille-form" },
      champ("Niveau", f.niveau), champ("Eidolon", f.eidolon),
      champ("Cône", f.cone), champ("Superposition", f.coneS)),
    champ("Sets (nom + pièces, séparés par ;)", f.sets, "Noms du jeu, ou génériques : « 2p ATQ +12 % ; 2p VIT +6 % ; Quille brisée 2 ». Sans planaire renseigné, le calcul ne peut pas retirer ses effets."),
    h("h3", {}, "Statistiques affichées en jeu"),
    h("div", { class: "grille-form" }, CHAMPS_STATS.map(([k, label]) => champ(label, st[k]))),
    h("details", {},
      h("summary", {}, "Statistiques de base (remplies par l'import)"),
      h("p", { class: "aide" }, "Servent à convertir un roll de PV % / ATQ % / DÉF % en points. Sans elles, l'optimiseur les estime."),
      h("div", { class: "grille-form" }, champ("PV de base", base.hp), champ("ATQ de base", base.atk), champ("DÉF de base", base.def))),
    h("details", { open: !p.id },
      h("summary", {}, "Nom, élément et kit simulé"),
      h("div", { class: "grille-form" }, champ("Nom", f.nom), champ("Kit simulé", f.kit), champ("Élément", f.element), champ("Voie", f.voie), champ("Rareté", f.rarete))),
    champ("Notes", f.notes)
  );

  const enregistrer = (e) => {
    e.preventDefault();
    const nom = f.nom.value.trim();
    if (!nom) {
      toast("Le nom est obligatoire.", "erreur");
      return;
    }
    const kit = f.kit.value || null;
    const stats = {};
    for (const [k] of CHAMPS_STATS) {
      const v = parseFloat(st[k].value);
      if (Number.isFinite(v)) stats[k] = v;
    }
    const b = {};
    for (const k of ["hp", "atk", "def"]) {
      const v = parseFloat(base[k].value);
      if (Number.isFinite(v)) b[k] = v;
    }
    const sets = f.sets.value
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => {
        const m = x.match(/^(.*?)\s*(\d)\s*p?$/i);
        return m ? { nom: m[1].trim(), n: Number(m[2]) } : { nom: x, n: 2 };
      });
    const eid = parseInt(f.eidolon.value, 10);
    const nouvelId = p.id || kit || cle(nom);
    if (!p.id && compte.personnages[nouvelId]) {
      toast("Ce perso existe déjà : ouvre sa fiche pour la modifier.", "erreur");
      return;
    }
    const v = {
      ...p,
      id: nouvelId,
      nom,
      kit,
      kitForce: kit !== (p.kit ?? null) ? true : p.kitForce || false,
      element: f.element.value || null,
      voie: f.voie.value.trim(),
      rarete: Number(f.rarete.value),
      niveau: parseInt(f.niveau.value, 10) || null,
      eidolon: Number.isFinite(eid) ? eid : null,
      cone: f.cone.value.trim()
        ? { nom: f.cone.value.trim(), s: parseInt(f.coneS.value, 10) || 1, id: (trouverCone(f.cone.value.trim()) || {}).id || null }
        : null,
      sets,
      stats,
      base: Object.keys(b).length ? { ...(p.base || {}), ...b } : p.base || null,
      notes: f.notes.value,
      source: p.source === "uid" && !modifieStats(p.stats, stats) ? "uid" : p.source === "uid" ? "uid+manuel" : p.source || "manuel",
    };
    // Stats tapées à la main : elles valent pour la progression actuelle (niveau, élévation, cône).
    if (modifieStats(p.stats, stats) || !v.panneau) v.panneau = progression(v);
    compte.enregistrerPerso(v);
    d.close();
    toast(`${nom} enregistré.`, "ok");
    apres();
  };

  const supprimer = () => {
    if (!confirm(trad(`Retirer ${p.nom} du compte ? (récupérable dans l'historique du dépôt)`))) return;
    compte.supprimerPerso(p.id);
    d.close();
    apres();
  };

  const d = dialogue(id ? p.nom : "Nouveau perso", contenu, [
    id ? h("button", { class: "btn btn-danger", type: "button", onclick: supprimer }, "Retirer") : null,
    h("span", { class: "espace" }),
    h("button", { class: "btn", value: "annuler" }, "Annuler"),
    h("button", { class: "btn btn-primaire", type: "button", onclick: enregistrer }, "Enregistrer"),
  ]);
}

function modifieStats(a = {}, b = {}) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (Math.abs((a[k] || 0) - (b[k] || 0)) > 0.05) return true;
  return false;
}

export function blocReliques(p) {
  const rolls = rollsActuels(p);
  const fmt = (k, v) => `${NOM_STAT[k] || k} ${nb(v, STAT_EN_PCT(k) ? 1 : 0)}${STAT_EN_PCT(k) ? " %" : ""}`;
  return h(
    "details",
    { open: true },
    h("summary", {}, `Reliques importées (${p.reliques.length})`),
    h("div", { class: "reliques" },
      p.reliques
        .slice()
        .sort((a, b) => a.slot - b.slot)
        .map((r) =>
          h("div", { class: "relique" },
            h("div", { class: "rl-tete" }, h("b", {}, NOM_SLOT[r.slot] || r.slot), h("small", {}, ` ${r.set} +${r.niveau ?? ""}`)),
            h("div", { class: "rl-main" }, fmt(r.main.k, r.main.v)),
            h("ul", {}, r.subs.map((s) => h("li", {}, fmt(s.k, s.v), s.n > 1 ? h("span", { class: "rolls" }, ` ×${s.n}`) : null)))))),
    h("p", { class: "aide" }, "Rolls par sous-stat sur les 6 pièces : ",
      Object.entries(rolls).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${NOM_STAT[k] || k} ${n}`).join(" · "))
  );
}

/* ------------------------- kit officiel (jeu 4.7) ------------------------- */

let donneesJeu = null;
export async function chargerDonneesJeu() {
  if (!donneesJeu) donneesJeu = fetch("data/reference/persos.json").then((r) => r.json()).then(avecBeta("data/reference/persos.json"));
  return donneesJeu;
}

/** Fiche du jeu dans la version que le compte utilise : Novaflare, ou celle d'origine (`renforce: false`) si le joueur l'a remise. */
export const kitDe = (c, p) => (c && c.origine && p && p.renforce === false ? { ...c, ...c.origine } : c);

/** Compétences, traces et eidolons tels que le jeu les décrit, avec les valeurs au niveau max. */
export function blocKitOfficiel(p) {
  const auto = p.id ? kitAutoDe(p) : null;
  const id = (p.gameId && String(p.gameId)) || (auto && auto.id);
  if (!id) return null;
  const corps = h("div", { class: "kit-officiel" }, h("p", { class: "aide" }, "Chargement…"));
  const d = h("details", {}, h("summary", {}, "Kit officiel (données du jeu 4.7)"), corps);
  d.addEventListener("toggle", async () => {
    if (!d.open || corps.dataset.pret) return;
    corps.dataset.pret = "1";
    const data = await chargerDonneesJeu();
    const c = kitDe(data.persos[id], p);
    vider(corps);
    if (!c) {
      corps.append(h("p", { class: "aide" }, "Perso introuvable dans les données du jeu."));
      return;
    }
    const vus = new Set();
    const fem = Number(id) >= 8000 ? Number(id) % 2 === 0 : undefined;
    const g = (t) => genre(t, fem);
    const couv = couvertureDe(p);
    corps.append(
      h("p", { class: "aide" }, `${c.nom} · ${c.voie} · ${c.element} · énergie ${c.energie ?? "spéciale"} · base niv. 80 : PV ${nb(c.base80.hp)}, ATQ ${nb(c.base80.atk)}, DÉF ${nb(c.base80.def)}, VIT ${c.base80.spd}`),
      h("ul", { class: "liste-kit" }, c.competences
        .filter((x) => x.type !== "Maze" && !vus.has(x.texte) && vus.add(x.texte))
        .map((x) => h("li", {}, h("b", {}, `${x.typeTexte || x.type} — ${g(x.nom)}`), h("small", {}, ` (niv. ${x.niveau})`), h("div", {}, g(x.texte))))),
      h("h4", {}, "Traces"),
      blocTraces(p, id, g),
      h("h4", {}, "Eidolons"),
      h("p", { class: "aide" }, "Dans la simulation : ✓ effet exact · ≈ effet chiffré lu dans le texte (conditions supposées remplies) · – non modélisé. Les eidolons possédées sont en surbrillance ; l'onglet Équipes permet de simuler n'importe quel rang."),
      h("ul", { class: "liste-kit" }, c.eidolons.map((e) => h("li", { class: p.eidolon >= e.rang ? "actif" : "" },
        h("span", { class: `couv couv-${couv[e.rang] === "exact" ? "ok" : couv[e.rang] === "approché" ? "app" : "non"}`, title: couv[e.rang] }, { exact: "✓", approché: "≈", "non modélisé": "–" }[couv[e.rang]]),
        " ", h("b", {}, `E${e.rang} ${g(e.nom)}`), " : ", g(e.texte))))
    );
  });
  return d;
}

/**
 * Traces d'un perso : majeures (A2, A4, A6, spéciale) et les 10 traces mineures nœud par nœud.
 * Cocher un nœud coche ce dont il dépend, décocher un nœud décoche ce qui en dépend (comme en jeu).
 * Un import par UID coche exactement ce qui est débloqué en jeu.
 */
/**
 * Règle des traces (comme en jeu) : cocher un nœud coche ce dont il dépend, décocher un nœud
 * décoche ce qui en dépend. Clés : "1".."4" traces majeures, "m201".."m210" traces mineures.
 */
export function regleTraces(p, id, apres = () => {}) {
  const noeuds = tracesDe(id, p).noeuds || [];
  const parent = Object.fromEntries(noeuds.map((n) => ["m" + n.cle, n.parent ? (/^\d$/.test(n.parent) ? n.parent : "m" + n.parent) : null]));
  const actif = (k) => !(p.traces && p.traces[k] === false);
  const poser = (k, v) => {
    p.traces = { ...(p.traces || {}), [k]: v };
    apres(k, v);
  };
  const cocher = (k) => { for (let x = k; x; x = parent[x]) poser(x, true); };
  const decocher = (k) => {
    poser(k, false);
    for (const [e, par] of Object.entries(parent)) if (par === k) decocher(e);
  };
  return { parent, actif, poser, cocher, decocher };
}

export function blocTraces(p, id, g = genre) {
  const tj = tracesDe(id, p);
  const noeuds = tj.noeuds || [];
  if (p.traces && p.traces.mineures === false) { // ancien réglage « toutes les mineures décochées »
    const t = { ...p.traces };
    delete t.mineures;
    for (const n of noeuds) t["m" + n.cle] = false;
    p.traces = t;
  }
  const cases = {};
  const { actif, poser, cocher, decocher } = regleTraces(p, id, (k, v) => { if (cases[k]) cases[k].checked = v; });
  const caseDe = (k) => (cases[k] = h("input", { type: "checkbox", checked: actif(k), onchange: (e) => (e.target.checked ? cocher(k) : decocher(k)) }));
  const nomMaj = { 1: "A2", 2: "A4", 3: "A6", 4: "Spéciale" };
  const tout = (v) => {
    for (const k of Object.keys(tj.majeures || {})) poser(k, v);
    for (const n of noeuds) poser("m" + n.cle, v);
  };
  return h("div", { class: "bloc-traces" },
    h("p", { class: "aide" }, p.tracesPanneau
      ? "État relevé au dernier import (traces débloquées en jeu). Coche ou décoche pour simuler une autre progression, puis enregistre la fiche."
      : "Décoche ce qui n'est pas débloqué en jeu (un import par UID le fait tout seul), puis enregistre la fiche. Les traces mineures cochées ou décochées ajoutent ou retirent leur bonus du panneau."),
    h("div", { class: "ligne" },
      h("button", { type: "button", class: "btn", onclick: () => tout(true) }, "Tout cocher"),
      h("button", { type: "button", class: "btn", onclick: () => tout(false) }, "Tout décocher")),
    h("ul", { class: "liste-kit" }, Object.entries(tj.majeures || {}).map(([n, t]) => {
      const branchee = (TRACES_BRANCHEES[p.kit] || []).includes(Number(n));
      const raison = RAISON_SANS_EFFET[p.kit]?.[n];
      const etat = raison ? ` (sans effet en fin de jeu : ${raison})` : branchee ? " (prise en compte par la simulation)" : " (toujours active dans la simulation)";
      return h("li", {}, h("label", {}, caseDe(n), " ", h("b", {}, `${nomMaj[n]} — ${g(t.nom)}`)),
        h("small", { class: "aide" }, etat), " : ", g(t.texte));
    })),
    noeuds.length ? h("p", { class: "aide" }, h("b", {}, "Traces mineures"), " (bonus de stats, ajoutés ou retirés du panneau pour la simulation)") : null,
    noeuds.length ? h("div", { class: "noeuds-traces" }, noeuds.map((n) => h("label", { class: "noeud" }, caseDe("m" + n.cle), " ",
      Object.entries(n.stats).map(([k, v]) => libelleMineure(k, v)).join(", "),
      h("small", { class: "aide" }, n.niveau ? ` niv. ${n.niveau}` : n.ascension ? ` Élévation ${n.ascension}` : "")))) : null);
}
