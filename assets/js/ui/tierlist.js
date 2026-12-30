/**
 * tierlist.js — Tier list : les personnages rangés par la simulation, mode par mode (data/tierlist.json, tools/tierlist/).
 * Trois rôles, trois listes : un attaquant se mesure au temps mis pour gagner, un allié à ce qu'il fait gagner aux attaquants.
 * Toucher un personnage montre les chiffres qui font son rang.
 */
import { t, dictionnaire } from "../core/langue.js";
import { charger, ELEM_JEU, VOIES, nomPerso } from "./base.js";
import { urlJeu, urlElement, urlCone } from "./images.js";
import { A, el, te, nb, pct, img, ouvre, peindre, surClic, surRetour, suite, SAUTE, pilules } from "./coque.js";

const MODES = [["chaos", "Mémoire du Chaos"], ["fiction", "Pure fiction"], ["ombre", "Fantômes de l'apocalypse"], ["arbitrage", "Arbitre de l'instable"]];
const ROLES = [["attaquant", "Attaquants"], ["soutien", "Soutiens"], ["survie", "Survie"]];
const RANGS = ["S", "A", "B", "C", "D", "E"];
/** Pourquoi un rang est incertain : codes posés par tools/tierlist/publier.mjs. */
const DOUTES = {
  limite: "Il est trop proche d'un personnage du rang voisin : l'écart est plus petit que la part de hasard des combats.",
  priorite: "Son équipe a deux attaquants, et la façon dont l'auto-combat choisit l'allié aidé est encore approchée pour ce soutien.",
  main: "Joué à la main, Phaénon ou Robin fait mieux qu'en auto-combat. Ici, tout est joué en auto.",
  boss: "Une règle d'un des boss est encore approchée, et sans ce combat son rang changerait.",
  points: "Le partage des points de compétence en auto-combat est peu prouvé pour cette équipe.",
};
const V = { m: "chaos", r: "attaquant", vu: "" };
let T = null, P = null, C = null;

const num = (x, d = 1) => nb(x, d);
const fois = (v) => `×${num(v, v >= 9.95 ? 0 : 1)}`;
/** Temps gagné (−) ou perdu (+) avec cet allié, en %. */
const ecart = (g) => { const x = Math.round((g - 1) * 100); return x === 0 ? pct(0) : `${x < 0 ? "−" : "+"}${pct(Math.abs(x))}`; };
const portrait = (id) => urlJeu(`image/character_preview/${id}.png`);
const nom = (id) => te(nomPerso(P[id]));
/** Achéron, Jing Yuan et Dan Heng • Imbibitor Lunae sont classés deux fois : sans puis avec leur eidolon d'affinité. */
const cle = (x) => x.id + (x.ex ? "x" : "");
const nomLigne = (x) => (x.ex ? `${nom(x.id)} ${t("+ affinité")}` : nom(x.id));
const liste = () => (V.r === "attaquant" ? T.modes[V.m].attaquants : T.modes[V.m].allies.filter((x) => x.role === V.r));
const chiffre = (x) => (x.v ? fois(x.v) : ecart(x.g));

const case_ = (x) => `<button data-tp="${cle(x)}" aria-label="${nomLigne(x)}, ${t("rang")} ${x.rang}, ${chiffre(x)}${x.d ? `, ${t("rang incertain")}` : ""}"><span class="im r${P[x.id].rarete}">${img(portrait(x.id), "", "", true)}</span>${img(urlElement(ELEM_JEU[P[x.id].element]), "", "el")}${x.d ? "<u>?</u>" : ""}${x.ex ? `<i>${t("Affinité")}</i>` : ""}<span class="no">${nom(x.id)}</span><b>${chiffre(x)}</b></button>`;
/** Ce que veut dire chaque rang, écrit à côté de sa lettre. */
const SENS = {
  attaquant: ["environ deux fois plus rapide que le milieu de la liste, ou mieux", "au moins 1,5 fois plus rapide", "un peu plus rapide", "dans la moyenne", "plus lent", "beaucoup plus lent"],
  allie: ["fait gagner au moins 10 % de temps", "fait gagner un peu de temps", "un autre allié fait un peu mieux", "un autre allié fait mieux", "un autre allié fait nettement mieux", "un autre allié fait beaucoup mieux"],
};
const role = () => (V.r === "attaquant" ? "attaquant" : "allie");
/** L'attaquant du milieu de la liste : le ×1 du mode. */
const milieu = () => T.modes[V.m].attaquants.filter((x) => !x.ex).reduce((a, x) => (Math.abs(x.v - 1) < Math.abs(a.v - 1) ? x : a));
/** « 1 813 ÷ 245 = ×7,4 » : le calcul du chiffre, avec les vrais temps. */
const calcul = (x) => `${num(T.modes[V.m].median, 0)} ÷ ${num(x.t, 0)} = ${fois(x.v)}`;
const but = () => (V.m === "fiction" ? "pour atteindre 40 000 points" : "pour gagner");
function explication(l) {
  const M = T.modes[V.m], x = l[0], [c, r] = x.avec ? x.avec[0] : [];
  const etapes = V.r === "attaquant" ? [
    t("Le simulateur essaie tous les personnages comme alliés et garde la meilleure équipe de chaque attaquant."),
    t(`Cette équipe joue ${M.combats.length} vrais combats du mode, 10 fois chacun. On mesure le temps qu'elle met ${but()}, en valeur d'action (l'unité de temps du jeu).`),
    t("Ce temps est comparé à celui de l'attaquant du milieu de la liste. ×2 veut dire deux fois plus rapide, ×0,5 deux fois plus lent."),
  ] : [
    t("Le simulateur prend les 12 attaquants les plus rapides et cherche leur meilleure équipe avec cet allié, puis leur meilleure équipe sans lui."),
    t(`Les deux équipes jouent les ${M.combats.length} mêmes combats. On compare le temps qu'elles mettent ${but()}.`),
    t("Le chiffre est la moyenne chez les trois attaquants à qui il va le mieux. −30 % : l'équipe met 30 % de temps en moins avec lui. +30 % : elle va plus vite avec un autre allié."),
  ];
  const exemple = x.avec
    ? t(`${nom(x.id)} : la meilleure équipe avec ${nom(c)} met ${pct(Math.round(Math.abs(r - 1) * 100))} de temps en ${r < 1 ? "moins" : "plus"} que sans cet allié.`)
    : `${t(`${nomLigne(x)} met ${num(x.t, 0)} de temps de jeu. ${nom(milieu().id)}, au milieu de la liste, met ${num(M.median, 0)}.`)}<br>${calcul(x)}, ${t(`Rang ${x.rang}`)}.`;
  return `<details class="tlx"${V.ferme ? "" : " open"}><summary>${t("Comment c'est calculé")}</summary><ol><li>${t("Tout le monde reçoit le même équipement : niveau 80, 5★ en E0, 4★ en E6, cône et reliques du guide officiel. Tout est joué en auto-combat.")}</li>${etapes.map((e) => `<li>${e}</li>`).join("")}</ol><p><b>${t("Exemple.")}</b> ${exemple}</p><button class="lien" data-tq>${t("Tous les détails")}</button></details>`;
}
const page = () => {
  const l = liste();
  return `<div class="inf tls"><div class="tet"><button class="ret" data-na="base" aria-label="${t("Retour")}">‹</button><h2>${t("Tier list")}</h2></div><p class="q">${t("Classement calculé par le simulateur, pas par des avis.")} ${t(`Calculé le ${T.date.split("-").reverse().join("/")}, version ${T.version} du site.`)}</p>
<div class="mds">${MODES.filter(([k]) => T.modes[k]).map(([k, n]) => `<button data-tm="${k}" aria-pressed="${k === V.m}">${img(`assets/img/icones/mode-${k}.webp`)}${te(n)}</button>`).join("")}</div>
<div class="ong">${ROLES.map(([k, n]) => `<button data-tr="${k}" aria-pressed="${k === V.r}">${t(n)}</button>`).join("")}</div>
${explication(l)}
${RANGS.map((r) => [r, l.filter((x) => x.rang === r)]).filter(([, x]) => x.length).map(([r, x]) => `<section class="tlr" data-rang="${r}"><h3><span class="vh">${t("Rang")} </span>${r}</h3><p>${t(SENS[role()][RANGS.indexOf(r)])}</p><div class="gri">${x.map(case_).join("")}</div></section>`).join("")}
${V.r === "attaquant" && T.modes[V.m].sansRang ? `<p class="q">${t("Sans rang, car aucune équipe essayée où il fait le plus de dégâts :")} ${T.modes[V.m].sansRang.map(nom).join(", ")}.</p>` : ""}
<p class="q">${t("« ? » : rang incertain, la fiche dit pourquoi.")}</p></div>`;
};
function rendre(doux) {
  peindre({ html: page(), doux });
  pilules(el("ec"));
  const d = el("ec").querySelector(".tlx");
  d.ontoggle = () => { V.ferme = !d.open; };
  const k = V.m + V.r;
  if (V.vu !== k) suite(".gri button:nth-child(-n+12)", SAUTE, 12);
  V.vu = k;
}

export async function rendreTierlist(doux = false) {
  if (!T) {
    peindre({ html: `<p class="att">${t("Chargement…")}</p>` });
    try {
      const [x, p, co] = await Promise.all([charger("data/tierlist.json"), charger("data/reference/persos.json"), charger("data/reference/cones.json"), dictionnaire("textes")]);
      T = x; P = p.persos; C = co.cones;
    } catch { return peindre({ html: `<div class="vde"><p>${t("Les données n'ont pas pu être chargées.")}</p><button class="go" data-ta>${t("Réessayer")}</button></div>` }); }
    if (A.page !== "tierlist") return;
  }
  if (!doux) V.vu = "";
  rendre(doux);
}

/* ---------------------------------- fiches ---------------------------------- */

const equipe = (l) => `<div class="tle">${l.map((id) => `<span>${img(portrait(id), "", `r${P[id].rarete}`)}${nom(id)}</span>`).join("")}</div>`;
const nomCombat = (n) => n.split(" · ").map((x) => te(x)).join(", ");
const doutes = (x) => (x.d ? `<h4>${t("Rang incertain")}</h4><ul class="tld">${x.d.map((d) => `<li>${te(DOUTES[d])}</li>`).join("")}</ul>` : "");
const cone = (id) => (C[id] ? te(C[id].nom) : "");
const ligne = (a, b) => `<tr><th>${a}</th><td>${b}</td></tr>`;
function fiche(k) {
  const l = liste(), i = l.findIndex((x) => cle(x) === k), x = l[i];
  if (!x) return;
  const id = x.id, M = T.modes[V.m], p = P[id], jumeau = l.find((y) => y.id === id && y !== x);
  const eid = p.rarete === 4 || Number(id) > 8000 ? "E6" : "E0";
  const tete = `<div class="dc">${img(portrait(id))}<div><h3>${nomLigne(x)}</h3><p>${t(`Rang ${x.rang}`)}, ${t(`n° ${i + 1} sur ${l.length}`)}</p><p>${te(VOIES[p.voie] || p.voie)}, ${te(MODES.find(([k]) => k === V.m)[1])}</p></div></div>`;
  if (x.v) {
    const max = Math.max(...x.n, 1), res = x.pts !== undefined ? ligne(t("Points par combat"), num(x.pts, 0)) : ligne(t("Cycles par combat"), num(x.cy, 1));
    return ouvre(`${tete}<p class="tlg"><b>${fois(x.v)}</b> ${t("la vitesse de l'attaquant du milieu de la liste")}</p><p class="q">${t(`Temps moyen ${but()} : ${num(x.t, 0)}. Milieu de la liste (${nom(milieu().id)}) : ${num(M.median, 0)}.`)}<br>${calcul(x)}</p><h4>${t("Sa meilleure équipe")}</h4>${equipe(x.eq)}
<table class="tlt">${res}${ligne(t(V.m === "fiction" ? "Combats à 40 000 points" : "Combats gagnés"), pct(Math.round((V.m === "fiction" ? x.plein : x.vic) * 100)))}${ligne(t("Sa part des dégâts"), pct(Math.round(x.part * 100)))}${ligne(t("Équipement"), `${eid}${x.ex ? ` ${t("+ affinité")}` : ""}, ${cone(x.cone)}`)}${jumeau ? ligne(t(x.ex ? "Sans son eidolon d'affinité" : "Avec son eidolon d'affinité"), `${fois(jumeau.v)}, ${t(`Rang ${jumeau.rang}`)}`) : ""}${x.libre ? ligne(`${t("Avec un cône plus facile à avoir :").replace(" :", "\u00a0:")} ${cone(x.libre[0])}`, fois(x.v / x.libre[1])) : ""}</table>
<h4>${t("Combat par combat")}</h4><p class="q">${t("Vitesse face à l'attaquant du milieu de la liste (trait).")}</p><div class="tlb">${x.n.map((v, k) => `<div><small>${nomCombat(M.combats[k].nom)}${M.combats[k].approche ? ` (${t("règle du boss approchée")})` : ""}</small><i style="--v:${(100 * v) / max}%;--u:${100 / max}%"></i><b>${fois(v)}</b></div>`).join("")}</div>${doutes(x)}`, { large: true });
  }
  const chez = M.attaquants.filter((y) => y.id !== id && y.eq.includes(id));
  const g = Math.round(Math.abs(x.g - 1) * 100);
  ouvre(`${tete}<p class="tlg"><b>${ecart(x.g)}</b> ${g === 0 ? t("de temps : l'équipe est aussi rapide sans lui") : x.g < 1 ? t("de temps pour gagner avec lui") : t("de temps pour gagner : un autre allié fait mieux à sa place")}</p>
<h4>${t("Ses meilleures équipes")}</h4><p class="q">${t("Comparées à la meilleure équipe du même attaquant sans lui.")}</p>${x.avec.map(([, r, e]) => `<div class="tla">${equipe(e)}<b>${ecart(r)}</b></div>`).join("")}
<table class="tlt">${chez.length ? ligne(t("Dans la meilleure équipe de"), `${chez.slice(0, 6).map(nomLigne).join(", ")}${chez.length > 6 ? ` ${t(`et ${chez.length - 6} autres`)}` : ""}`) : ""}${ligne(t("Équipement"), `${eid}, ${cone(x.cone)}`)}</table>${doutes(x)}`, { large: true });
}
function methode() {
  const s = [...new Set(T.modes[V.m].combats.map((c) => c.nom.split(" · ")[0]))].map((x) => te(x)).join(", ");
  ouvre(`<h3>${t("Comment ce classement est calculé")}</h3><ul class="tlm">
<li><b>${t("Le même équipement pour tous.")}</b> ${t(`Niveau 80, reliques et cône du guide officiel (HoYoLAB), cône en S1, et le même nombre d'améliorations de sous-stats (${T.reference.sousStats}). Les 5★ sont en E0, les 4★ et le Pionnier en E6.`)}</li>
<li><b>${t("De vrais combats du jeu.")}</b> ${t("Dernier étage en difficulté normale, saisons :")} ${s}.</li>
<li><b>${t("La meilleure équipe de chacun.")}</b> ${t("Le simulateur essaie tous les personnages comme alliés. Un attaquant doit faire plus de dégâts que chacun d'eux.")}</li>
<li><b>${t("Attaquants : la vitesse.")}</b> ${t("Le temps pour finir le combat (en Pure fiction, pour atteindre 40 000 points), comparé à l'attaquant du milieu de la liste. S : environ ×2 et plus, A : ×1,5, B : ×1,15, C : ×0,85, D : ×0,6, E : moins.")}</li>
<li><b>${t("Soutiens et survie : le temps gagné.")}</b> ${t("La meilleure équipe d'un attaquant avec lui, comparée à la meilleure sans lui, pour ses trois meilleurs attaquants parmi les 12 plus rapides. Un allié qui sert surtout un attaquant plus lent, comme ceux de la Rupture, est donc plus bas. S : 10 % de temps gagné ou plus, A : rien de perdu, B : jusqu'à 10 % de perdu, C : 25 %, D : 50 %, E : plus.")}</li>
<li><b>${t("Un attaquant peut aussi être un bon second.")}</b> ${t("Il est alors rangé une deuxième fois parmi les soutiens, s'il y est S, A ou B.")}</li>
<li><b>${t("Trop proches pour être départagés : même rang.")}</b> ${t("La limite entre deux rangs passe toujours dans un vrai écart, plus grand que la part de hasard des combats, quand il y en a un près du seuil.")}</li>
<li><b>${t("Eidolon d'affinité.")}</b> ${t("Offert au choix pendant la version 4.7, il marche dès E0. Achéron, Jing Yuan et Dan Heng • Imbibitor Lunae sont donc classés sans, puis avec.")}</li>
<li><b>${t("Tout est joué en auto-combat.")}</b> ${t("Un joueur qui joue à la main peut faire mieux, surtout avec Phaénon et Robin.")}</li>
<li><b>${t("Ce que le classement ne dit pas.")}</b> ${t("Il dépend des ennemis des saisons choisies, et de ton équipement. Pour ton compte, lance une recherche dans Combats.")}</li></ul>
<p class="q">${t(`${nb(T.combats)} combats simulés.`)}</p>`, { large: true });
}

surRetour(() => { if (A.page !== "tierlist" || A.pc) return false; el("ec").querySelector(".ret").click(); return true; });
surClic((b, d) => {
  if (A.page !== "tierlist") return false;
  if (d.tm) { V.m = d.tm; rendre(true); }
  else if (d.tr) { V.r = d.tr; rendre(true); }
  else if (d.tp) fiche(d.tp);
  else if ("tq" in d) methode();
  else if ("ta" in d) rendreTierlist();
  else return false;
  return true;
});
