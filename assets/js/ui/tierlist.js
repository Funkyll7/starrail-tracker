/**
 * tierlist.js — Tier list : les personnages rangés par la simulation (data/tierlist/, tools/tierlist/), pour chaque version du jeu.
 * Global : part des autres battus dans toutes les situations ; le premier est fort partout. Par mode, comme dans le jeu : points en Fiction pure et chez les Fantômes, cycles en Chaos et en Arbitrage.
 * Toucher un personnage montre ses trois équipes (de rêve, moyenne, F2P), où il est fort et où il est faible.
 */
import { t, dictionnaire } from "../core/langue.js";
import { comparerVersions } from "../core/maj.js";
import { charger, ELEM_JEU, VOIES, nomPerso } from "./base.js";
import { urlJeu, urlElement, urlCone } from "./images.js";
import { A, el, te, nb, pct, img, ouvre, peindre, surClic, surRetour, suite, SAUTE, pilules } from "./coque.js";

const MODES = [["global", "Global"], ["chaos", "Mémoire du Chaos"], ["fiction", "Pure fiction"], ["ombre", "Fantômes de l'apocalypse"], ["arbitrage", "Arbitre de l'instable"]];
const NOMS = Object.fromEntries(MODES);
const ROLES = [["attaquant", "Attaquants"], ["soutien", "Soutiens"], ["survie", "Survie"]];
const AUTRES = { attaquant: "des autres attaquants", soutien: "des autres soutiens", survie: "des autres soigneurs et protecteurs" };
const ENNEMIS = { un: "Un seul boss", peu: "Quelques ennemis", foule: "Une foule d'ennemis" };
const FAIBLESSE = { oui: "Ennemis faibles à son élément", non: "Ennemis pas faibles à son élément" };
const RANGS = ["S", "A", "B", "C", "D", "E"];
/** Pourquoi un rang est incertain : codes posés par tools/tierlist/publier.mjs. */
const DOUTES = {
  ecart: "Notre rang est loin de l'avis des joueurs, et on cherche encore pourquoi.",
  limite: "Il est juste à la limite du rang voisin.",
  main: "Joué à la main, Phaénon ou Robin fait mieux qu'en auto-combat. Ici, tout est joué en auto.",
  boss: "Une règle d'un des boss est encore approchée, et sans ce combat son rang changerait.",
};
/** À savoir sur un perso, sans douter de son rang. */
const PC = "En auto, ses alliés gardent leur compétence tant que l'équipe n'a pas 7 points, pour les lui laisser. C'est ainsi dans le jeu, et cela le fait beaucoup baisser. À la main, tu peux l'éviter.";
const NOTES = { 1015: PC, 1508: PC, 1310: "Les attaquants qui la devancent sont presque tous plus récents qu'elle. Et sans Le Dahlia, elle recule beaucoup.", 1224: "Elle accompagne un attaquant, son Maître : elle le renforce et attaque avec lui. Le guide officiel de HoYoverse la classe parmi les soutiens, nous aussi. On regarde donc ce que l'équipe gagne avec elle, ses propres dégâts compris.", 8010: "Il fait des dégâts, mais surtout il renforce l'équipe Allégresse. Le guide officiel de HoYoverse le classe parmi les soutiens, nous aussi. On regarde donc ce que l'équipe gagne avec lui, ses propres dégâts compris." };
const SANS_AFFINITE = "Ici, il joue sans son eidolon d'affinité. Les listes de joueurs le notent souvent avec : regarde aussi sa version « + affinité ».";
const V = { m: "global", r: "attaquant", v: "", vu: "" };
let I = null, T = null, P = null, C = null;

/** Dernière version du site dont une correction du moteur change ces résultats : ceux calculés avant le disent. */
const MOTEUR = "1.268.0";
const DATES = "La règle des équipes qui tombent au combat a changé dans les notes et dans Pulls. Cette tier list suit encore l'ancienne règle : elle sera recalculée.";
const PASSAGES = "Les versions 4.7 à 4.5 ont été calculées en moins de passages que la 4.8 : un écart de quelques points entre deux versions n'est pas sûr.";
const p100 = (v) => pct(Math.round(v * 100));
/** Le jeu compte ces deux modes en points. */
const POINTS = ["fiction", "ombre"], enPoints = (m = V.m) => POINTS.includes(m);
/** Valeur d'action → cycles du jeu : 150 pour le premier (300 dans l'Arbitre de l'instable), 100 pour les suivants. */
const cyc = (v, m = V.m) => { const x = Math.max(0, (v - (m === "arbitrage" ? 300 : 150)) / 100); return nb(x, x < 9.95 ? 1 : 0); };
const enCycles = (v) => t(`${cyc(v)} cycles`);
/** Points ; ceux qu'un allié fait gagner ou perdre portent leur signe. */
const pts = (v, signe) => (signe ? (v > 0 ? "+" : v < 0 ? "−" : "") : "") + nb(Math.abs(Math.round(v)));
const gagne = (v) => pts(v, V.r !== "attaquant");
const portrait = (id) => urlJeu(`image/character_preview/${id}.png`);
const nom = (id) => te(nomPerso(P[id]));
/** Achéron, Jing Yuan et Dan Heng • Imbibitor Lunae sont classés deux fois : sans puis avec leur eidolon d'affinité. */
const cle = (x) => x.id + (x.ex ? "x" : "");
const nomLigne = (x) => (x.ex ? `${nom(x.id)} ${t("+ affinité")}` : nom(x.id));
const cadre = () => (V.m === "global" ? T.global[V.r] : T.modes[V.m][V.r]);
const chiffre = (x) => (V.m === "global" ? p100(x.v) : enPoints() ? t(`${gagne(x.t)} points`) : enCycles(x.t));

/** Ce que veut dire un rang : les mêmes seuils pour toutes les versions. */
function sens(i) {
  const c = cadre(), s = T.seuils[V.m === "global" ? "global" : V.r === "attaquant" ? V.r : "allie"];
  if (V.m === "global") return i < 5 ? t(`Bat au moins ${p100(s[i])} ${AUTRES[V.r]}`) : t(`Bat moins de ${p100(s[4])} ${AUTRES[V.r]}`);
  if (enPoints()) { // bornes arrondies à trois chiffres
    const P0 = c.sans || 0, lim = (k) => { const v = V.r === "attaquant" ? c.milieu * s[k] : (P0 + c.milieu) / s[k] - P0, d = 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(v) || 1)) - 2); return gagne(Math.round(v / d) * d); };
    return i === 0 ? t(`${lim(0)} points ou plus`) : i < 5 ? t(`De ${lim(i)} à ${lim(i - 1)} points`) : t(`Moins de ${lim(4)} points`);
  }
  const lim = (k) => cyc(V.r === "attaquant" ? c.milieu / s[k] : c.milieu * s[k]);
  return i === 0 ? t(`${lim(0)} cycles ou moins`) : i < 5 ? t(`De ${lim(i - 1)} à ${lim(i)} cycles`) : t(`Plus de ${lim(4)} cycles`);
}
const case_ = (x) => `<button data-tp="${cle(x)}" aria-label="${nomLigne(x)}, ${t("rang")} ${x.rang}, ${chiffre(x)}${x.d ? `, ${t("rang incertain")}` : ""}"><span class="im r${P[x.id].rarete}">${img(portrait(x.id), "", "", true)}</span>${img(urlElement(ELEM_JEU[P[x.id].element]), "", "el")}${x.d ? "<u>?</u>" : ""}${x.ex ? `<i>${t("Affinité")}</i>` : ""}<span class="no">${nom(x.id)}</span><b>${enPoints() ? gagne(x.t) : chiffre(x)}</b>${enPoints() ? `<small>${t("équipe")} <span>${pts(x.pe)}</span></small>` : ""}</button>`;

function explication(l) {
  const n = T.modes.chaos.combats.length + T.modes.fiction.combats.length + T.modes.ombre.combats.length + T.modes.arbitrage.combats.length, x = l[0], att = V.r === "attaquant", G = V.m === "global";
  const etapes = [
    `<b>${t("Chacun joue dans des équipes faites pour lui.")}</b> ${t("Elles viennent des équipes conseillées par le guide officiel du jeu. Luciole ne joue donc qu'en équipe de Rupture.")}`,
    `<b>${t("Trois équipes, de la plus chère à la plus F2P.")}</b> ${t("Équipe de rêve : des 5★ limités avec leur cône. Équipe moyenne : un seul partenaire 5★ limité. Équipe F2P : aucun partenaire 5★ limité. Seulement des 4★, des 5★ de la bannière permanente, le Pionnier et Astra Yao, offerte à tous en 4.8.")}`,
    att ? t("À chaque palier, le simulateur essaie des dizaines d'équipes et garde la meilleure pour lui. Seuls comptent ses dégâts et ceux de l'allié de son style (Rupture, Allégresse ou dégâts continus) : sinon, une bonne équipe porterait n'importe qui.") : t("À chaque palier, on compare la meilleure équipe avec lui et la meilleure équipe sans lui, chez les attaquants pour qui il est fait."),
    G ? t(`Chaque équipe joue ${n} combats dans les 4 modes, en auto-combat. À chaque fois, on regarde combien des autres il bat, puis on fait la moyenne.`)
      : t(`Chaque équipe joue ${T.modes[V.m].combats.length} combats de ce mode en auto-combat. On fait la moyenne des trois équipes.`),
    G ? t("En Chaos et en Arbitre de l'instable, on compare des cycles. En Pure fiction et chez les Fantômes, on compare des points. C'est ce que compte le jeu.") : enPoints() ? t("Ce sont les points que le jeu donnerait à ces combats. Une équipe qui échoue garde les points gagnés avant la fin.") : t("Au dernier étage, en auto et sans eidolon, presque toutes les équipes F2P échouent : c'est normal, ce n'est pas une erreur. On compte alors les cycles qu'il aurait fallu pour gagner, et ils changent beaucoup d'un personnage à l'autre."),
  ];
  const clef = G ? t("Le premier est celui qui reste le plus fort partout.") : enPoints() ? `${att ? t("Le grand chiffre : les points qu'il rapporte avec ses seuls dégâts.") : t("Le grand chiffre : les points que l'équipe gagne grâce à lui, face à la meilleure équipe sans lui.")} ${t("Dessous : les points moyens de toute son équipe. Plus il y en a, mieux c'est.")}` : att ? t("Le chiffre est le nombre de cycles qu'il lui faudrait avec ses seuls dégâts. Moins il y en a, mieux c'est.") : t("Le chiffre est le nombre de cycles pour gagner. Moins il y en a, mieux c'est.");
  const exemple = G ? "" : enPoints() ? (att ? t(`L'équipe de ${nomLigne(x)} marque ${pts(x.pe)} points en moyenne. Sans les dégâts de ses partenaires, il en reste ${pts(x.t)}.`) : t(`Avec ${nomLigne(x)}, l'équipe marque ${pts(x.pe)} points en moyenne, soit ${gagne(x.t)} par rapport à la meilleure équipe sans ce personnage.`)) : att ? t(`Avec ses seuls dégâts, ${nomLigne(x)} finirait un combat en ${cyc(x.t)} cycles.`) : t(`Avec ${nomLigne(x)}, un combat dure d'habitude ${cyc(x.t)} cycles.`);
  const texte = `${comparerVersions(T.version, MOTEUR) < 0 ? `<p class="tli"><b>${t(DATES)}</b></p>` : ""}<p class="tli"><b>${clef}</b> ${G ? `${t(`${nomLigne(x)} bat en moyenne ${p100(x.v)} ${AUTRES[V.r]}, toutes situations confondues.`)} ` : ""}${t("Tous ont le même équipement, ce n'est pas le tien.")}</p>${V.v === I.versions[0].id ? "" : `<p class="tli">${t(PASSAGES)}</p>`}`;
  return [texte, `<details class="tlx"${V.ouvert ? " open" : ""}><summary>${t("Comment c'est calculé")}</summary><ol>${etapes.map((e) => `<li>${e}</li>`).join("")}</ol>${exemple ? `<p><b>${t("Exemple.")}</b> ${exemple}</p>` : ""}<button class="lien" data-tq>${t("Tous les détails")}</button></details>`];
}
const versions = () => `<div class="tlv" role="group" aria-label="${t("Version du jeu")}">${I.versions.map((v) => { const n = t(`Version ${v.nom}`), [a, b] = n.replace("Version ", "").split(", "); return `<button data-tv="${v.id}" aria-pressed="${v.id === V.v}" aria-label="${n}">${a}${b ? `<small>${b}</small>` : ""}</button>`; }).join("")}</div>`;
const roles = () => `<div class="ong">${ROLES.map(([k, n]) => `<button data-tr="${k}" aria-pressed="${k === V.r}">${t(n)}</button>`).join("")}</div>`;
const icone = (k) => img(`assets/img/icones/${k === "global" ? "nav-tierlist" : `mode-${k}`}.webp`);
const rangs = (l) => RANGS.map((r, i) => [r, l.filter((x) => x.rang === r), i]).filter(([, x]) => x.length).map(([r, x, i]) => `<section class="tlr" data-rang="${r}"><h3><span class="vh">${t("Rang")} </span>${r}</h3><p>${sens(i)}</p><div class="gri">${x.map(case_).join("")}</div></section>`).join("");
const page = () => {
  const l = cadre().liste, [texte, calcul] = explication(l), pied = `<p class="q">${t("« ? » : rang incertain, la fiche dit pourquoi.")} ${t(`Calculé le ${T.date.split("-").reverse().join("/")}, version ${T.version} du site.`)}</p>`;
  // Ordinateur : même page que le Classement, le premier du rang S derrière le titre.
  if (A.pc) return `<div class="arc acp acl tla"><header class="bdo"><span class="fo" aria-hidden="true">${img(urlJeu(`image/character_portrait_hd/${l[0].id}.png`))}</span><div><h2>${t("Tier list")}</h2><p>${t("N° 1 :")} <b>${nomLigne(l[0])}</b>, ${chiffre(l[0])}</p></div></header>
<aside><nav aria-label="${t("Tier list")}">${MODES.map(([k, n]) => `<button data-tm="${k}" aria-current="${k === V.m}"><span>${icone(k)}${t(n)}</span></button>`).join("")}</nav>${texte}</aside>
<div class="tls"><div class="tlo">${roles()}${versions()}</div>${rangs(l)}${calcul}${pied}</div></div>`;
  return `<div class="inf tls"><div class="tet"><button class="ret" data-na="base" aria-label="${t("Retour")}">‹</button><h2>${t("Tier list")}</h2></div>
${versions()}
<div class="mds tl5">${MODES.map(([k, n]) => `<button data-tm="${k}" aria-pressed="${k === V.m}">${icone(k)}${t(n)}</button>`).join("")}</div>
${roles()}
${texte}${calcul}
${rangs(l)}
${pied}</div>`;
};
function rendre(doux) {
  peindre({ html: page(), doux });
  pilules(el("ec"));
  const d = el("ec").querySelector(".tlx");
  d.ontoggle = () => { V.ouvert = d.open; };
  const k = V.m + V.r + V.v;
  if (V.vu !== k) suite(".gri button:nth-child(-n+12)", SAUTE, 12);
  V.vu = k;
}
const lireVersion = async (v) => { T = await charger(`data/tierlist/${v}.json`); V.v = v; };

export async function rendreTierlist(doux = false) {
  if (!T) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try {
      const [i, p, co] = await Promise.all([charger("data/tierlist/index.json"), charger("data/reference/persos.json"), charger("data/reference/cones.json"), dictionnaire("textes")]);
      I = i; P = p.persos; C = co.cones;
      await lireVersion(I.versions[0].id);
    } catch { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-ta>${t("Réessayer")}</button></div>` }); }
    if (A.page !== "tierlist") return;
  }
  if (!doux) V.vu = "";
  rendre(doux);
}

/* ---------------------------------- fiches ---------------------------------- */

const equipe = (l) => `<div class="tle">${l.map((id) => `<span>${img(portrait(id), "", `r${P[id].rarete}`)}${nom(id)}</span>`).join("")}</div>`;
const doutes = (x) => (x.d ? `<h4>${t("Rang incertain")}</h4><ul class="tld">${x.d.map((d) => `<li>${te(DOUTES[d])}</li>`).join("")}</ul>` : "");
const cone = (id) => (C[id] ? te(C[id].nom) : "");
const ligne = (a, b) => `<tr><th>${a}</th><td>${b}</td></tr>`;
const palier = (g) => te(T.paliers[g]);
const barres = (l) => `<div class="tlb">${l.map(([n, v]) => `<div><small>${n}</small><i style="--v:${Math.round(v * 100)}%;--u:50%"></i><b>${p100(v)}</b></div>`).join("")}</div>`;
/** Que devient-il quand ses partenaires sont moins chers ? */
function dependance(l) {
  const v = Object.fromEntries(l), e = (v.f2p ?? 0) - (v.reve ?? 0);
  if (v.f2p === undefined || v.reve === undefined) return "";
  return e <= -0.12 ? t("Il a besoin de partenaires 5★ : en équipe F2P, il recule face aux autres.") : e >= 0.12 ? t("Il est meilleur que les autres en équipe F2P : un bon choix sans beaucoup de 5★.") : t("Il garde à peu près sa place, équipe chère ou F2P.");
}
/** Ce qui le fait le plus baisser : la situation où il bat le moins des autres. */
function faible(g) {
  const [nomme, v] = [...g.forces.equipe.map(([a, y]) => [T.paliers[a], y]), ...g.forces.mode.map(([a, y]) => [NOMS[a], y]), ...g.forces.ennemis.map(([a, y]) => [ENNEMIS[a], y])].sort((a, b) => a[1] - b[1])[0];
  return g.v - v < 0.05 ? "" : `${t("Ce qui le fait le plus baisser :")} <b>${te(nomme)}</b> (${p100(v)}).`;
}
/** Une équipe : [persos, temps, part de combats gagnés, points, part des dégâts qui compte (attaquant)]. */
const perdu = (e) => (V.m === "fiction" ? false : e[2] < 0.5);
const bilan = (e) => `${e[4] === undefined ? "" : `${t(`Dégâts comptés pour lui : ${p100(e[4])}`)}<br>`}${gagnes(e)}`;
const gagnes = (e) => (V.m === "fiction" ? "" : perdu(e) ? t(`Échec : ${pct(Math.round(e[2] * 100))} des combats gagnés`) : t(`${pct(Math.round(e[2] * 100))} des combats gagnés`));
/** Ses résultats par palier et par mode : cycles (ou échec) ou points de l'équipe d'un attaquant, temps ou points gagnés grâce à un allié. */
function tableau(k) {
  const att = V.r === "attaquant", l = MODES.slice(1).map(([m]) => [m, T.modes[m][V.r].liste.find((y) => cle(y) === k)]);
  const cell = (m, x, g) => {
    const e = x.equipes.filter((y) => y[0] === g);
    if (!e.length) return "–";
    if (enPoints(m)) return att ? pts(e[0][4]) : pts(e.reduce((z, y) => z + y[2][3] - y[3][3], 0) / e.length, true);
    if (att) return cyc(e[0][2], m) + (e[0][3] < 0.5 ? `<small class="tlk">${t("Échec")}</small>` : "");
    const r = Math.exp(e.reduce((z, y) => z + Math.log(y[2][1] / y[3][1]), 0) / e.length) - 1;
    return `${r > 0.005 ? "+" : r < -0.005 ? "−" : ""}${pct(Math.round(Math.abs(r) * 100))}`;
  };
  return `<table class="tlp"><tr><td></td>${l.map(([m]) => `<th scope="col">${img(`assets/img/icones/mode-${m}.webp`)}<span class="vh">${te(NOMS[m])}</span></th>`).join("")}</tr>${Object.keys(T.paliers).map((g) => `<tr><th scope="row">${palier(g)}</th>${l.map(([m, x]) => `<td>${cell(m, x, g)}</td>`).join("")}</tr>`).join("")}</table><p class="q">${att ? t("Toute son équipe : cycles pour gagner en Chaos et en Arbitre de l'instable, points moyens en Pure fiction et chez les Fantômes. « Échec » : moins d'un combat sur deux gagné dans la limite du mode, en auto. C'est normal pour presque toutes les équipes F2P, et le chiffre dit combien de cycles il aurait fallu. Son rang, lui, ne compte que ses dégâts.") : t("Face à la meilleure équipe sans lui. En Chaos et en Arbitre de l'instable, le temps du combat : −20 %, il finit plus vite grâce à lui. En Pure fiction et chez les Fantômes, les points gagnés grâce à lui.")}</p>`;
}
function fiche(k) {
  const l = cadre().liste, i = l.findIndex((x) => cle(x) === k), x = l[i];
  if (!x) return;
  const id = x.id, p = P[id], att = V.r === "attaquant", G = V.m === "global", jumeau = l.find((y) => y.id === id && y !== x);
  const g = T.global[V.r].liste.find((y) => cle(y) === k), eid = `${p.rarete === 4 || Number(id) > 8000 ? "E6" : "E0"}${x.ex ? ` ${t("+ affinité")}` : ""}`;
  const tete = `<div class="dc">${img(portrait(id))}<div><h3>${nomLigne(x)}</h3><p>${t(`Rang ${x.rang}`)}, ${t(`n° ${i + 1} sur ${l.length}`)}</p><p>${te(VOIES[p.voie] || p.voie)}, ${G ? t("Classement global") : te(NOMS[V.m])}</p></div></div>`;
  const note = NOTES[id] || (jumeau && !x.ex ? SANS_AFFINITE : "");
  const bas = `<table class="tlt">${jumeau ? ligne(t(x.ex ? "Sans son eidolon d'affinité" : "Avec son eidolon d'affinité"), `${chiffre(jumeau)}, ${t(`Rang ${jumeau.rang}`)}`) : ""}${ligne(t("Équipement de test"), `${eid}, ${cone(x.cone)}`)}</table>${note ? `<h4>${t("À savoir")}</h4><p>${t(note)}</p>` : ""}${doutes(x)}`;
  if (G) {
    const h = I.versions.map((v) => [v, (I.rangs[id] || {})[v.id]]).filter(([, r]) => r);
    return ouvre(`${tete}<p class="tlg"><b>${p100(x.v)}</b> ${t(`${AUTRES[V.r]} battus en moyenne`)}</p><p>${dependance(g.forces.equipe)} ${faible(g)}</p>
<div class="tlm4">${g.rangs.map((r, n) => `<button data-tf="${MODES[n + 1][0]}" data-tk="${k}"><b>${r}</b>${t(MODES[n + 1][1])}</button>`).join("")}</div><p class="q">${t("Touche un mode pour voir ses trois équipes.")}</p>
<h4>${t("Ses résultats, de l'équipe chère à la F2P")}</h4>${tableau(k)}
<h4>${t("Face aux autres")}</h4><p class="q">${t("Chaque barre montre la part des autres qu'il bat. Le trait au milieu, c'est 50 % : s'il le dépasse, il bat plus de la moitié des autres.")}</p>${barres([...g.forces.equipe.map(([a, v]) => [palier(a), v]), ...g.forces.mode.map(([a, v]) => [te(NOMS[a]), v])])}
<h4>${t("Selon les ennemis")}</h4>${barres([...g.forces.ennemis.map(([a, v]) => [t(ENNEMIS[a]), v]), ...(g.forces.faiblesse || []).map(([a, v]) => [t(FAIBLESSE[a]), v])])}
${h.length > 1 && !x.ex ? `<h4>${t("Au fil des versions")}</h4><table class="tlt">${h.map(([v, r]) => ligne(t(`Version ${v.nom}`), `${t(`Rang ${r[0]}`)}, ${p100(r[1])}`)).join("")}</table><p class="tli">${t(PASSAGES)}</p>` : ""}${bas}`, { large: true });
  }
  const une = (e, titre) => `<div class="tla"><div>${titre ? `<small>${titre}</small>` : ""}${equipe(e[0])}<small>${bilan(e)}</small></div><b>${enPoints() ? t(`${pts(e[3])} points`) : enCycles(e[1])}</b></div>`;
  ouvre(`${tete}<p class="tlg"><b>${chiffre(x)}</b> ${t(att ? "en moyenne, avec ses seuls dégâts" : enPoints() ? "grâce à lui, en moyenne" : "pour un combat ordinaire avec lui")}</p>${enPoints() ? `<p>${t("Points moyens de toute son équipe :")} <b>${pts(x.pe)}</b></p>` : ""}
${Object.keys(T.paliers).map((g) => [g, x.equipes.filter((e) => e[0] === g)]).filter(([, l]) => l.length).map(([g, l]) => `<h4>${palier(g)}</h4>${l.map((e) => (att ? une(e.slice(1)) : une(e[2], t("Avec lui")) + une(e[3], t("Sans lui")))).join("")}`).join("")}${bas}`, { large: true });
}
function methode() {
  const s = Object.values(T.modes).map((m) => [...new Set(m.combats.map((c) => c.nom.split(" · ")[0]))].map((x) => te(x)).join(", ")).join(" ; ");
  ouvre(`<h3>${t("Comment ce classement est calculé")}</h3><ul class="tlm">
<li><b>${t("Le même équipement pour tous.")}</b> ${t(`Niveau 80, reliques du guide officiel (HoYoLAB), et le même nombre d'améliorations de sous-stats (${T.reference.sousStats}). Les 5★ sont en E0, les 4★ et le Pionnier en E6.`)}</li>
<li><b>${t("De vrais combats du jeu.")}</b> ${t("Dernier étage en difficulté normale, dans la saison en cours et la précédente :")} ${s}.</li>
<li><b>${t("Des équipes qui ont du sens.")}</b> ${t("Elles partent des équipes du guide officiel. Un attaquant de Rupture, d'Allégresse ou de dégâts continus garde toujours un allié de son style. Un second attaquant n'est permis que si le guide le met avec lui.")}</li>
<li><b>${t("Ses seuls dégâts.")}</b> ${t("Pour un attaquant, on ne compte que ses dégâts et ceux de l'allié de son style (Rupture, Allégresse ou dégâts continus), car il ne peut pas s'en passer. Un soutien est jugé sur le temps qu'il fait gagner à toute l'équipe.")}</li>
<li><b>${t("Les cônes.")}</b> ${t("Équipe de rêve : le cône du guide pour tous. Équipe moyenne : lui garde son cône, ses partenaires ont un cône 4★ ou de la boutique d'Herta. Équipe F2P : tout le monde a un cône 4★ ou de la boutique d'Herta, en S5.")}</li>
<li><b>${t("Classement global.")}</b> ${t("On compte la part des autres qu'il bat dans chaque combat, à chaque palier, puis la moyenne ; les 4 modes comptent autant.")}</li>
<li><b>${t("En points.")}</b> ${t("En Pure fiction et chez les Fantômes, on garde les points que le jeu donnerait à chaque combat. Ceux d'un attaquant sont les points de son équipe, multipliés par la part des dégâts qu'il fait. Chez les Fantômes, le temps restant donne aussi des points : ils sont partagés de la même façon.")}</li>
<li><b>${t("Un cycle.")}</b> ${t("C'est l'unité de temps du jeu : 150 de valeur d'action pour le premier (300 dans l'Arbitre de l'instable), 100 pour les suivants. Quand une équipe ne finit pas à temps, le reste du combat est estimé au même rythme.")}</li>
<li><b>${t("Rang incertain : « ? ».")}</b> ${t("Le calcul est refait en retirant une partie des combats à la fois. Si cela peut suffire à changer un personnage de rang, il porte un « ? ».")}</li>
<li><b>${t("Eidolon d'affinité.")}</b> ${t("Offert au choix pendant la version 4.7, il marche dès E0. Achéron, Jing Yuan et Dan Heng • Imbibitor Lunae sont donc classés sans, puis avec.")}</li>
<li><b>${t("Tout est joué en auto-combat.")}</b> ${t("Un joueur qui joue à la main peut faire mieux, surtout avec Phaénon et Robin.")}</li>
<li><b>${t("Anciennes versions.")}</b> ${t("Les combats et les personnages de l'époque, mais avec les règles d'aujourd'hui pour chaque personnage.")} ${t(PASSAGES)}</li>
<li><b>${t("Ce que le classement ne dit pas.")}</b> ${t("Il dépend des ennemis des saisons choisies, et de ton équipement. Pour ton compte, lance une recherche dans Combats.")}</li></ul>
<p class="q">${t(`${nb(T.combats)} combats simulés.`)}</p>`, { large: true });
}

surRetour(() => { if (A.page !== "tierlist" || A.pc) return false; el("ec").querySelector(".ret").click(); return true; });
surClic((b, d) => {
  if (A.page !== "tierlist") return false;
  if (d.tm) { V.m = d.tm; rendre(true); }
  else if (d.tr) { V.r = d.tr; rendre(true); }
  else if (d.tv) { if (d.tv !== V.v) lireVersion(d.tv).then(() => A.page === "tierlist" && rendre(true), () => {}); }
  else if (d.tf) { V.m = d.tf; rendre(true); fiche(d.tk); }
  else if (d.tp) fiche(d.tp);
  else if ("tq" in d) methode();
  else if ("ta" in d) rendreTierlist();
  else return false;
  return true;
});
