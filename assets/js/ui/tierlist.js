/**
 * tierlist.js — Tier list : les personnages rangés par la simulation (data/tierlist/, tools/tierlist/), pour chaque version du jeu.
 * Global : part des autres battus dans toutes les situations ; le premier est fort partout. Par mode : cycles habituels.
 * Toucher un personnage montre où il est fort, où il est faible, et ses équipes.
 */
import { t, dictionnaire } from "../core/langue.js";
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
  limite: "Il est juste à la limite du rang voisin.",
  main: "Joué à la main, Phaénon ou Robin fait mieux qu'en auto-combat. Ici, tout est joué en auto.",
  auto: "Avec Robin • Estivaria, notre simulateur lui donne son ultime alors qu'en jeu, l'auto choisit un autre allié. Son rang sera recalculé.",
  panel: "Sur les 10 attaquants du test, un seul joue la Rupture, sa spécialité. Son rang est donc peu fiable.",
  ecart: "Notre rang est loin de l'avis des joueurs, et on cherche encore pourquoi.",
  boss: "Une règle d'un des boss est encore approchée, et sans ce combat son rang changerait.",
};
/** À savoir sur un perso, sans douter de son rang. */
const NOTES = { 1015: "En auto, ses alliés gardent leur compétence tant que l'équipe n'a pas 7 points, pour les lui laisser. C'est ainsi dans le jeu, et cela le fait beaucoup baisser. À la main, tu peux l'éviter." };
const V = { m: "global", r: "attaquant", v: "", vu: "" };
let I = null, T = null, P = null, C = null;

const p100 = (v) => pct(Math.round(v * 100));
/** Valeur d'action → cycles du jeu : 150 pour le premier, 100 pour les suivants. */
const cyc = (v) => { const x = Math.max(0, (v - 150) / 100); return nb(x, x < 9.95 ? 1 : 0); };
const enCycles = (v) => t(`${cyc(v)} cycles`);
const portrait = (id) => urlJeu(`image/character_preview/${id}.png`);
const nom = (id) => te(nomPerso(P[id]));
/** Achéron, Jing Yuan et Dan Heng • Imbibitor Lunae sont classés deux fois : sans puis avec leur eidolon d'affinité. */
const cle = (x) => x.id + (x.ex ? "x" : "");
const nomLigne = (x) => (x.ex ? `${nom(x.id)} ${t("+ affinité")}` : nom(x.id));
const cadre = () => (V.m === "global" ? T.global[V.r] : T.modes[V.m][V.r]);
const chiffre = (x) => (V.m === "global" ? p100(x.v) : enCycles(x.t));

/** Ce que veut dire un rang : les mêmes seuils pour toutes les versions. */
function sens(i) {
  const c = cadre(), s = T.seuils[V.m === "global" ? "global" : V.r === "attaquant" ? V.r : "allie"];
  if (V.m === "global") return i < 5 ? t(`Bat au moins ${p100(s[i])} ${AUTRES[V.r]}`) : t(`Bat moins de ${p100(s[4])} ${AUTRES[V.r]}`);
  const lim = (k) => cyc(V.r === "attaquant" ? c.milieu / s[k] : c.milieu * s[k]);
  return i === 0 ? t(`${lim(0)} cycles ou moins`) : i < 5 ? t(`De ${lim(i - 1)} à ${lim(i)} cycles`) : t(`Plus de ${lim(4)} cycles`);
}
const case_ = (x) => `<button data-tp="${cle(x)}" aria-label="${nomLigne(x)}, ${t("rang")} ${x.rang}, ${chiffre(x)}${x.d ? `, ${t("rang incertain")}` : ""}"><span class="im r${P[x.id].rarete}">${img(portrait(x.id), "", "", true)}</span>${img(urlElement(ELEM_JEU[P[x.id].element]), "", "el")}${x.d ? "<u>?</u>" : ""}${x.ex ? `<i>${t("Affinité")}</i>` : ""}<span class="no">${nom(x.id)}</span><b>${chiffre(x)}</b></button>`;

function explication(l) {
  const n = T.modes.chaos.combats.length + T.modes.fiction.combats.length + T.modes.ombre.combats.length + T.modes.arbitrage.combats.length, x = l[0], att = V.r === "attaquant", G = V.m === "global";
  const etapes = [
    `<b>${t("Le même équipement pour tous.")}</b> ${t("Niveau 80, 5★ en E0, 4★ en E6, reliques et cône conseillés par le jeu. Ton compte n'est pas utilisé.")}`,
    att ? t("Chaque attaquant est testé dans 7 types d'équipes, les mêmes pour tous : avec des soutiens 4★, avec les derniers soutiens sortis, en Rupture, en Allégresse, etc.")
      : t("Chaque allié est testé avec 10 attaquants très différents, les mêmes pour tous."),
    G ? t(`Chaque équipe joue ${n} combats du jeu en auto-combat : boss seul, petits groupes et foules d'ennemis, dans les 4 modes.`)
      : t(`Chaque équipe joue ${T.modes[V.m].combats.length} combats de ce mode en auto-combat.`),
    G ? t("À chaque fois, on regarde combien des autres il bat, puis on fait la moyenne. Briller dans un seul cas ne suffit pas.")
      : att ? t("On garde la moyenne de ses 4 meilleurs types d'équipes.") : t("On garde la moyenne avec les 5 attaquants à qui il va le mieux."),
  ];
  const clef = G ? t("Le premier est celui qui reste le plus fort partout.") : V.m === "fiction" ? t("Le chiffre est le nombre de cycles pour atteindre 40 000 points. Moins il y en a, mieux c'est.") : t("Le chiffre est le nombre de cycles pour gagner. Moins il y en a, mieux c'est.");
  const exemple = G ? '' : t(`Avec ${nomLigne(x)}, un combat dure d'habitude ${cyc(x.t)} cycles.`);
  return `<p class="tli tln">${t("Ce classement va changer : chaque personnage sera bientôt testé seulement dans des équipes faites pour lui, de la plus chère à la plus F2P.")}</p><p class="tli"><b>${clef}</b> ${G ? `${t(`${nomLigne(x)} bat en moyenne ${p100(x.v)} ${AUTRES[V.r]}, toutes situations confondues.`)} ` : ""}${t("Tous ont le même équipement, ce n'est pas le tien.")}</p><details class="tlx"${V.ouvert ? " open" : ""}><summary>${t("Comment c'est calculé")}</summary><ol>${etapes.map((e) => `<li>${e}</li>`).join("")}</ol>${exemple ? `<p><b>${t("Exemple.")}</b> ${exemple}</p>` : ""}<button class="lien" data-tq>${t("Tous les détails")}</button></details>`;
}
const page = () => {
  const l = cadre().liste;
  return `<div class="inf tls"><div class="tet"><button class="ret" data-na="base" aria-label="${t("Retour")}">‹</button><h2>${t("Tier list")}</h2></div>
<div class="tlv" role="group" aria-label="${t("Version du jeu")}">${I.versions.map((v) => `<button data-tv="${v.id}" aria-pressed="${v.id === V.v}">${t(`Version ${v.nom}`)}</button>`).join("")}</div>
<div class="mds tl5">${MODES.map(([k, n]) => `<button data-tm="${k}" aria-pressed="${k === V.m}">${img(`assets/img/icones/${k === "global" ? "nav-tierlist" : `mode-${k}`}.webp`)}${t(n)}</button>`).join("")}</div>
<div class="ong">${ROLES.map(([k, n]) => `<button data-tr="${k}" aria-pressed="${k === V.r}">${t(n)}</button>`).join("")}</div>
${explication(l)}
${RANGS.map((r, i) => [r, l.filter((x) => x.rang === r), i]).filter(([, x]) => x.length).map(([r, x, i]) => `<section class="tlr" data-rang="${r}"><h3><span class="vh">${t("Rang")} </span>${r}</h3><p>${sens(i)}</p><div class="gri">${x.map(case_).join("")}</div></section>`).join("")}
<p class="q">${t("« ? » : rang incertain, la fiche dit pourquoi.")} ${t("Les équipes avec Robin • Estivaria seront recalculées : en auto, son ultime vise parfois le mauvais allié dans notre simulateur.")} ${t(`Calculé le ${T.date.split("-").reverse().join("/")}, version ${T.version} du site.`)}</p></div>`;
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
const groupe = (g) => (T.types[g] ? te(T.types[g]) : t(`Avec ${nom(g)}`));
const qui = (g) => (T.types[g] ? te(T.types[g]) : nom(g));
const barres = (l) => `<div class="tlb">${l.map(([n, v]) => `<div><small>${n}</small><i style="--v:${Math.round(v * 100)}%;--u:50%"></i><b>${p100(v)}</b></div>`).join("")}</div>`;
/** Dépend-il de son équipe ? L'écart entre ses meilleures et ses pires situations d'équipe. */
function dependance(l) {
  const v = l.map((x) => x[1]), e = Math.max(...v) - Math.min(...v), att = V.r === "attaquant";
  return e >= 0.45 ? t(att ? "Il dépend beaucoup de son équipe." : "Il dépend beaucoup de l'attaquant.") : e <= 0.2 ? t(att ? "Il marche dans presque toutes les équipes." : "Il marche avec presque tous les attaquants.") : t(att ? "Il dépend un peu de son équipe." : "Il dépend un peu de l'attaquant.");
}
function fiche(k) {
  const l = cadre().liste, i = l.findIndex((x) => cle(x) === k), x = l[i];
  if (!x) return;
  const id = x.id, p = P[id], att = V.r === "attaquant", G = V.m === "global", jumeau = l.find((y) => y.id === id && y !== x);
  const g = T.global[V.r].liste.find((y) => cle(y) === k), eid = `${p.rarete === 4 || Number(id) > 8000 ? "E6" : "E0"}${x.ex ? ` ${t("+ affinité")}` : ""}`;
  const tete = `<div class="dc">${img(portrait(id))}<div><h3>${nomLigne(x)}</h3><p>${t(`Rang ${x.rang}`)}, ${t(`n° ${i + 1} sur ${l.length}`)}</p><p>${te(VOIES[p.voie] || p.voie)}, ${G ? t("Classement global") : te(NOMS[V.m])}</p></div></div>`;
  const bas = `<table class="tlt">${jumeau ? ligne(t(x.ex ? "Sans son eidolon d'affinité" : "Avec son eidolon d'affinité"), `${chiffre(jumeau)}, ${t(`Rang ${jumeau.rang}`)}`) : ""}${ligne(t("Équipement de test"), `${eid}, ${cone(x.cone)}`)}</table>${NOTES[id] ? `<h4>${t("À savoir")}</h4><p>${t(NOTES[id])}</p>` : ""}${doutes(x)}`;
  if (G) {
    const tri = g.forces.equipe.slice().sort((a, b) => b[1] - a[1]), h = I.versions.map((v) => [v, (I.rangs[id] || {})[v.id]]).filter(([, r]) => r);
    return ouvre(`${tete}<p class="tlg"><b>${p100(x.v)}</b> ${t(`${AUTRES[V.r]} battus en moyenne`)}</p>
<p>${dependance(tri)} ${t(`Le mieux pour lui : ${qui(tri[0][0])}. Le moins bien : ${qui(tri.at(-1)[0])}.`)}</p>
<div class="tlm4">${g.rangs.map((r, n) => `<span data-rang="${r}"><b>${r}</b>${t(MODES[n + 1][1])}</span>`).join("")}</div>
<p class="q">${t("Chaque barre montre la part des autres qu'il bat. Le trait au milieu, c'est 50 % : s'il le dépasse, il bat plus de la moitié des autres.")}</p>
<h4>${t(att ? "Selon son équipe" : "Selon l'attaquant")}</h4>${barres(tri.map(([a, v]) => [groupe(a), v]))}
<h4>${t("Selon le mode")}</h4>${barres(g.forces.mode.map(([a, v]) => [te(NOMS[a]), v]))}
<h4>${t("Selon les ennemis")}</h4>${barres([...g.forces.ennemis.map(([a, v]) => [t(ENNEMIS[a]), v]), ...(g.forces.faiblesse || []).map(([a, v]) => [t(FAIBLESSE[a]), v])])}
${h.length > 1 && !x.ex ? `<h4>${t("Au fil des versions")}</h4><table class="tlt">${h.map(([v, r]) => ligne(t(`Version ${v.nom}`), `${t(`Rang ${r[0]}`)}, ${p100(r[1])}`)).join("")}</table>` : ""}${bas}`, { large: true });
  }
  ouvre(`${tete}<p class="tlg"><b>${enCycles(x.t)}</b> ${t(V.m === "fiction" ? "d'habitude pour atteindre 40 000 points" : "d'habitude pour gagner")}</p>
<h4>${t("Meilleure équipe trouvée")}</h4>${equipe(x.mieux.m)}<p>${t(`Avec elle : ${cyc(x.mieux.t)} cycles.`)}</p>
<h4>${t(att ? "Dans chaque type d'équipe" : "Avec chaque attaquant")}</h4><p class="q">${t("Du plus rapide au plus lent.")}</p>${x.types.map(([a, m, tt, vic, pts]) => `<div class="tla"><div><small>${groupe(a)}</small>${equipe(m)}<small>${V.m === "fiction" ? t(`${nb(pts)} points en moyenne`) : t(`${pct(Math.round(vic * 100))} des combats gagnés`)}</small></div><b>${enCycles(tt)}</b></div>`).join("")}${bas}`, { large: true });
}
function methode() {
  const s = Object.values(T.modes).map((m) => [...new Set(m.combats.map((c) => c.nom.split(" · ")[0]))].map((x) => te(x)).join(", ")).join(" ; ");
  ouvre(`<h3>${t("Comment ce classement est calculé")}</h3><ul class="tlm">
<li><b>${t("Le même équipement pour tous.")}</b> ${t(`Niveau 80, reliques et cône du guide officiel (HoYoLAB), cône en S1, et le même nombre d'améliorations de sous-stats (${T.reference.sousStats}). Les 5★ sont en E0, les 4★ et le Pionnier en E6.`)}</li>
<li><b>${t("De vrais combats du jeu.")}</b> ${t("Dernier étage en difficulté normale, dans la saison en cours et la précédente :")} ${s}.</li>
<li><b>${t("Des équipes variées, les mêmes pour tous.")}</b> ${t("Pour un attaquant, 7 types d'équipes, 12 équipes par type, et la meilleure de chaque type est gardée. Aucun autre attaquant dedans : l'écart entre deux personnages vient donc d'eux.")}</li>
<li><b>${t("Classement global.")}</b> ${t("Une situation, c'est un type d'équipe dans un combat. On compte la part des autres qu'il bat dans chaque situation, puis la moyenne ; les 4 modes comptent autant.")}</li>
<li><b>${t("Classement par mode.")}</b> ${t("Un spécialiste peut y être premier : seules ses 4 meilleures façons de jouer comptent.")}</li>
<li><b>${t("Un cycle.")}</b> ${t("C'est l'unité de temps du jeu : 150 de valeur d'action pour le premier, 100 pour les suivants. Quand une équipe ne finit pas à temps, le reste du combat est estimé au même rythme.")}</li>
<li><b>${t("Rang incertain : « ? ».")}</b> ${t("Le calcul est refait en retirant un type d'équipe à la fois. Si cela peut suffire à changer un personnage de rang, il porte un « ? ».")}</li>
<li><b>${t("Eidolon d'affinité.")}</b> ${t("Offert au choix pendant la version 4.7, il marche dès E0. Achéron, Jing Yuan et Dan Heng • Imbibitor Lunae sont donc classés sans, puis avec.")}</li>
<li><b>${t("Tout est joué en auto-combat.")}</b> ${t("Un joueur qui joue à la main peut faire mieux, surtout avec Phaénon et Robin.")}</li>
<li><b>${t("Anciennes versions.")}</b> ${t("Les combats et les personnages de l'époque, mais avec les règles d'aujourd'hui pour chaque personnage.")}</li>
<li><b>${t("Ce que le classement ne dit pas.")}</b> ${t("Il dépend des ennemis des saisons choisies, et de ton équipement. Pour ton compte, lance une recherche dans Combats.")}</li></ul>
<p class="q">${t(`${nb(T.combats)} combats simulés.`)}</p>`, { large: true });
}

surRetour(() => { if (A.page !== "tierlist" || A.pc) return false; el("ec").querySelector(".ret").click(); return true; });
surClic((b, d) => {
  if (A.page !== "tierlist") return false;
  if (d.tm) { V.m = d.tm; rendre(true); }
  else if (d.tr) { V.r = d.tr; rendre(true); }
  else if (d.tv) { if (d.tv !== V.v) lireVersion(d.tv).then(() => A.page === "tierlist" && rendre(true), () => {}); }
  else if (d.tp) fiche(d.tp);
  else if ("tq" in d) methode();
  else if ("ta" in d) rendreTierlist();
  else return false;
  return true;
});
