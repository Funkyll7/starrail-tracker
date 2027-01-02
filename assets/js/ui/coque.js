/**
 * coque.js — la coque du site : en-tête, zone centrale, bouton principal, bande de recherche, menu du bas, feuille (fenêtre qui monte)
 * et message « Annuler ». Les écrans Combats et Personnages sont écrits en HTML (chaînes) et leurs boutons portent des attributs
 * data-… : chaque écran inscrit son gestionnaire avec `surClic`. Les autres pages (h() de dom.js) vivent dans #vue.
 * Animations : courtes, élastiques, coupées si le système demande moins de mouvement.
 */
import { genre } from "./commun.js";
import { t, EN } from "../core/langue.js";
import { nb as nombre, remplir } from "../core/dom.js";
import { son } from "../core/son.js";

export const el = (i) => document.getElementById(i);
/** État partagé : `pc` = grand écran. */
export const A = { pc: false, page: "", racine: true };
/** Toute donnée (noms, notes, import) passe par ici avant d'entrer dans du HTML. */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Texte traduit et sûr. */
export const te = (s) => esc(t(String(s ?? "")));
export const nb = (x, d = 0) => nombre(x, d).replace(/\u202f/g, "\u00a0");
export const pct = (x) => (EN ? `${x}%` : `${x}\u00a0%`);
export const badgeBeta = (p) => (p && p.beta ? `<strong class="bet">${t("Bêta")}</strong>` : "");
/** Ce que la simulation de la bêta ne sait pas encore, affiché sur la fiche. */
const LIMITES = {
  perso: "Noms français provisoires. Dans la simulation, les DGT de contre-rupture et le choix du meneur sont estimés : le jeu ne publie pas leur règle.",
  objet: "Nom et effet provisoires.",
  inactif: "Son effet n'est pas encore simulé.",
  ennemi: "Nom français provisoire, capacités en anglais. Ses DGT sont estimés, car ils ne sont pas publiés, et ses états spéciaux ne sont pas tous joués.",
  saison: "Résultats approchés : les DGT des nouveaux ennemis sont estimés.",
  etage: "Leurs vraies valeurs ne sont pas publiées et leurs états spéciaux ne sont pas tous joués. Luocha, Lingsha, Le Fossoyeur et Rappa jouent sans leurs changements de la 5.0.",
};
export const limiteBeta = (x, ...quoi) => (x && x.beta ? `<p class="q">${quoi.filter(Boolean).map((k) => t(LIMITES[k])).join(" ")}</p>` : "");
export const par = (s) =>
  t(String(s || ""))
    .replace(/(?<![\d.,])1 tours\b/g, "1 tour") // pluriel fixe dans les textes français du jeu
    .split("\n")
    .filter((x) => x.trim())
    .map((x) => `<p>${esc(x)}</p>`)
    .join("");
const NOMBRE = /\d+(?:[.,]\d+)?(?:\s?%)?/g;
/** Effet d'un cône à la superposition `k`, en couleur ce qui change d'une superposition à l'autre. `a` : celle du cône porté, rappelée quand `k` n'est qu'un aperçu. */
export const parCone = (textes, k, a = k) => {
  const P = textes.map((x) => par(genre(x))), T = P.map((x) => x.match(NOMBRE) || []), ici = T[k - 1] ? k : 1;
  let i = -1;
  return (P[ici - 1] || "").replace(NOMBRE, (v) => (i++, T.every((x) => x[i] === v) ? v : ici === a ? `<b class="vsu">${v}</b>` : `<s class="vsu">${T[a - 1][i]}</s> <b class="vsu ape">${v}</b>`));
};
export const img = (src, alt = "", classe = "", tard = false) => `<img${classe ? ` class="${classe}"` : ""} loading="lazy" data-a="${tard ? "t" : ""}" src="${esc(src)}" alt="${esc(alt)}" decoding="async">`;

const CS = getComputedStyle(document.documentElement);
export const REB = CS.getPropertyValue("--rebond") || "ease-out";
export const RES = CS.getPropertyValue("--res") || "ease-out";
export const RM = matchMedia("(prefers-reduced-motion:reduce)"),
  bouge = (x, k, o = {}) => {
    if (!x || RM.matches) return;
    return x.animate(k, { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards", ...o });
  };
export const suite = (q, k, pas = 45, o = {}, R = el("ec")) => [...R.querySelectorAll(q)].forEach((x, i) => bouge(x, k, { delay: (o.d || 0) + i * pas, ...o }));
export const MONTE = [
    { opacity: 0, translate: "0 16px" },
    { opacity: 1, translate: "0 0" },
  ],
  SAUTE = [
    { opacity: 0, scale: 0.6 },
    { opacity: 1, scale: 1.08, offset: 0.65 },
    { opacity: 1, scale: 1 },
  ];
const POS = {};
export function pilules(R) {
  R.querySelectorAll(".ong,.mds,.nav").forEach((g) => {
    const b = g.querySelector("[aria-pressed=true],[aria-current=true]");
    if (!b) return;
    g.querySelector(".pil")?.remove();
    const k = (g.closest("dialog") ? "d" : "") + g.className + Object.keys(g.querySelector("button").dataset)[0],
      p = { x: b.offsetLeft, w: b.offsetWidth },
      v = POS[k];
    POS[k] = p;
    const i = document.createElement("i");
    i.className = "pil";
    i.style.cssText = `left:${p.x}px;top:${b.offsetTop}px;width:${p.w}px;height:${b.offsetHeight}px`;
    g.prepend(i);
    if (v && v.x != p.x && g.matches(".ong") && !RM.matches) {
      const c = getComputedStyle(b).color,
        l = getComputedStyle([...g.querySelectorAll("button")].find((y) => y != b)).color,
        W = g.clientWidth,
        H = g.clientHeight,
        co = (q) => `inset(${b.offsetTop}px ${W - q.x - q.w}px ${H - b.offsetTop - b.offsetHeight}px ${q.x}px round 8px)`,
        o = document.createElement("span");
      o.setAttribute("aria-hidden", "true");
      o.style.cssText = "position:absolute;inset:0;z-index:2;pointer-events:none";
      g.querySelectorAll("button").forEach((y) => {
        const k = document.createElement("span");
        k.textContent = y.textContent;
        const cs = getComputedStyle(y);
        k.style.cssText = `position:absolute;left:${y.offsetLeft}px;top:${y.offsetTop}px;width:${y.offsetWidth}px;height:${y.offsetHeight}px;display:grid;place-items:center;text-align:center;font:${cs.font};color:${c}`;
        o.append(k);
      });
      g.append(o);
      b.animate([{ color: l }, { color: l }], { duration: 320 });
      o.animate([{ clipPath: co(v) }, { clipPath: co(p) }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)", fill: "both" })
        .finished.then(() => o.remove())
        .catch(() => {});
    }
    if (v && v.x != p.x)
      bouge(i, [
        { left: v.x + "px", width: v.w + "px" },
        { left: p.x + "px", width: p.w + "px" },
      ]);
  });
}
export const pileF = () => {
  const g = el("lay").querySelector(".fpg");
  if (!g) return;
  const b = g.querySelector("[aria-current=true]"),
    i = document.createElement("i");
  i.className = "pil";
  i.style.cssText = `left:${b.offsetLeft}px;width:${b.offsetWidth}px`;
  g.prepend(i);
  const v = POS.fpg;
  POS.fpg = { x: b.offsetLeft, w: b.offsetWidth };
  if (v && v.x != b.offsetLeft)
    bouge(i, [
      { left: v.x + "px", width: v.w + "px" },
      { left: b.offsetLeft + "px", width: b.offsetWidth + "px" },
    ]);
};
/* Les cartes de l'étage se transforment d'une disposition à l'autre (bouton Stellaire). */
export const pose = () => {
  const E = el("ec").querySelector(".en");
  if (!E || !el("ec").querySelector(".obj")) return;
  const z = 1,
    B = E.getBoundingClientRect(),
    q = (x, o) => {
      const b = x.getBoundingClientRect();
      return { x: (b.x - o.x) / z, y: (b.y - o.y) / z, w: b.width / z, h: b.height / z };
    };
  return {
    h: B.height / z,
    o: el("ec").querySelector(".obj").getBoundingClientRect().height / z,
    li: el("ec").querySelectorAll(".obj li").length,
    a: [...E.querySelectorAll("article:not(.fan)")].map((n) => {
      const A = n.getBoundingClientRect(),
        i = n.querySelector("img"),
        d = n.querySelector("div:not(.vx)");
      return { n, d0: d, op: getComputedStyle(d).opacity, b: q(n, B), i: q(i, A), d: q(d, A) };
    }),
  };
};

const px = (r) => ({ left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
/* Deux temps : les cartes se séparent, puis s'étirent. Elles ne se croisent jamais. */
export function morph(v) {
  const w = pose(),
    E = el("ec").querySelector(".en"),
    O = el("ec").querySelector(".obj");
  if (!v || !w || RM.matches) return;
  const ligne = E.matches(".tr"),
    VT = { duration: 560, delay: ligne ? 50 : 210, easing: REB, fill: "backwards" },
    HT = { duration: ligne ? 480 : 420, delay: ligne ? 230 : 50, easing: RES, fill: "backwards" };
  const net = [],
    note = (x) => net.push([x, x.style.cssText]),
    fixe = (x, r, o) => {
      note(x);
      Object.assign(x.style, { position: "absolute", margin: 0, ...px(r), ...o });
    };
  const va = (x, a, b) => {
    x.animate(
      [
        { left: a.x + "px", width: a.w + "px" },
        { left: b.x + "px", width: b.w + "px" },
      ],
      HT,
    );
    x.animate(
      [
        { top: a.y + "px", height: a.h + "px" },
        { top: b.y + "px", height: b.h + "px" },
      ],
      VT,
    );
  };
  const part = (A, d, r, op) => {
    const c = d.cloneNode(true);
    c.setAttribute("aria-hidden", "true");
    c.className = "vx";
    Object.assign(c.style, { position: "absolute", margin: 0, boxSizing: "border-box", ...px({ ...r, w: r.w + 1, h: r.h + 1 }) });
    A.append(c);
    const x = c.animate([{ opacity: op }, { opacity: 0 }], { duration: 55, fill: "forwards" });
    x.finished.then(() => c.remove()).catch(() => {});
  };
  note(E);
  E.style.position = "relative";
  E.style.height = w.h + "px";
  const fin = E.animate([{ height: v.h + "px" }, { height: w.h + "px" }], VT);
  const L = v.a.length,
    N = w.a.length;
  w.a.forEach((c, k) => {
    const neuve = k >= L,
      s = v.a[Math.min(k, L - 1)],
      i = c.n.querySelector("img"),
      d = c.n.querySelector("div:not(.vx)");
    fixe(c.n, c.b, { display: "block", zIndex: neuve ? 0 : 1 });
    fixe(i, c.i, { zIndex: 1 });
    fixe(d, { ...c.d, w: c.d.w + 1, h: c.d.h + 1 }, { boxSizing: "border-box" });
    va(c.n, s.b, c.b);
    va(i, s.i, c.i);
    i.animate([{ objectPosition: "50% 0%" }, { objectPosition: "50% 24%", offset: 0.3 }, { objectPosition: "50% 24%", offset: 0.55 }, { objectPosition: "50% 0%" }], {
      duration: 700,
    });
    if (!neuve) part(c.n, s.d0, s.d, s.op);
    d.animate(
      [
        { opacity: 0, translate: ligne ? "-10px 0" : "0 8px" },
        { opacity: 1, translate: "0 0" },
      ],
      { duration: 200, delay: ligne ? 290 : 270, easing: "ease-out", fill: "backwards" },
    );
  });
  v.a.slice(N).forEach((c) => {
    const g = c.n.cloneNode(true),
      b = w.a[N - 1];
    g.className = "fan";
    g.setAttribute("aria-hidden", "true");
    g.inert = true;
    g.querySelectorAll(".vx").forEach((x) => x.remove());
    const i = g.querySelector("img"),
      d = g.querySelector("div");
    Object.assign(g.style, { position: "absolute", display: "block", zIndex: 0, ...px(b.b) });
    Object.assign(i.style, { position: "absolute", margin: 0, zIndex: 1, ...px(b.i) });
    Object.assign(d.style, { position: "absolute", margin: 0, boxSizing: "border-box", ...px({ ...c.d, w: c.d.w + 1 }) });
    E.append(g);
    va(g, c.b, b.b);
    va(i, c.i, b.i);
    d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 55, fill: "forwards" });
    g.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 420, fill: "forwards" })
      .finished.then(() => g.remove())
      .catch(() => {});
  });
  note(O);
  O.style.overflow = "hidden";
  O.animate(
    [
      { height: v.o + "px", boxSizing: "border-box" },
      { height: w.o + "px", boxSizing: "border-box" },
    ],
    VT,
  );
  [...O.querySelectorAll("li")].forEach((x, k) =>
    k >= v.li
      ? bouge(
          x,
          [
            { opacity: 0, scale: 0.6, transformOrigin: "0 50%" },
            { opacity: 1, scale: 1, transformOrigin: "0 50%" },
          ],
          { delay: 300, duration: 480, easing: REB },
        )
      : 0,
  );
  Promise.allSettled(E.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => {
    if (E.isConnected) net.forEach(([x, c]) => (x.style.cssText = c));
  });
}

export const anim = (c) =>
  [...el("ec").children].forEach((x) => {
    x.classList.add(c);
    x.addEventListener("animationend", () => x.classList.remove(c), { once: true });
  });
export const fondu = () => {
  const D = el("ec").querySelector(".fpc.c1,.det");
  if (!D) return;
  const f = () => D.classList.toggle("lo", D.scrollHeight - D.clientHeight - D.scrollTop > 6);
  f();
  D.onscroll = f;
};

/* ---------------------------------- feuille ---------------------------------- */
let fg = 0;
const glisse = () => (A.pc && !el("dlg").matches(".fen") ? "100% 0" : "0 100%");
let surFerme = null;
export const ferme = () => {
  const D = el("dlg");
  if (!D.open) return;
  const k = ++fg,
    fin = () => {
      if (k == fg) {
        D.close();
        el("voi").hidden = true;
        const f = surFerme;
        surFerme = null;
        f && f();
      }
    };
  bouge(el("voi"), [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
  const x = bouge(D, [{ translate: "0 0" }, { translate: glisse() }], { duration: 220, easing: "cubic-bezier(.5,0,.9,.5)", fill: "forwards" });
  el("voi").style.pointerEvents = "none";
  x ? (x.onfinish = fin) : fin();
};
/** Ouvre la feuille. `h` : HTML d'un écran, ou élément DOM (pages h()). `o` : large, plein (tout l'écran sur ordinateur), cote (sur ordinateur, panneau à droite qui laisse la page utilisable ; les autres feuilles y sont des fenêtres sombres au centre), annule (libellé du bouton du bas), apres (à la fermeture). */
export const ouvre = (h, o = {}) => {
  const D = el("dlg"),
    deja = D.open && el("voi").style.pointerEvents !== "none";
  fg++;
  [D, el("voi")].forEach((x) => x.getAnimations().forEach((y) => y.cancel()));
  el("voi").style.pointerEvents = "";
  surFerme = o.apres || null;
  const bas = `<button class="fer" data-x>${o.annule ? t("Annuler") : t("Fermer")}</button>`;
  if (typeof h === "string") D.innerHTML = `<div class="n">${h}${bas}</div>`;
  else {
    D.innerHTML = `<div class="feuille"></div><div class="n">${bas}</div>`;
    remplir(D.firstChild, h);
  }
  D.classList.toggle("large", !!o.large);
  D.classList.toggle("plein", !!o.plein);
  D.classList.toggle("cote", A.pc && !!o.cote);
  D.classList.toggle("fen", A.pc && !o.plein && !o.cote);
  el("voi").hidden = A.pc && !!o.cote;
  if (!D.open) { D.show(); D.focus({ preventScroll: true }); } // sans cela, le premier réglage prend le contour de sélection dès l'ouverture
  if (!o.garde || !deja) D.scrollTo({ top: 0, behavior: "instant" }); // l'ouverture vise le premier bouton, parfois tout en bas
  pilules(D);
  if (deja) [...D.firstChild.children].forEach((x) => x.matches(".fer,.ong") || bouge(x, [{ opacity: 0.2 }, { opacity: 1 }], { duration: 220 }));
  else {
    bouge(D, [{ translate: glisse() }, { translate: "0 0" }], { duration: 320 });
    bouge(el("voi"), [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  }
  suite(".rgs u", [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 35, { d: deja ? 0 : 60, duration: 420 }, D);
  if (D.querySelector(".er"))
    bouge(
      el("uid"),
      [0, -7, 6, -4, 2, 0].map((x) => ({ translate: `${x}px 0` })),
      { duration: 340, easing: "linear" },
    );
};

/* ------------------- message : changement enregistré, annulable ------------------- */
let annule = null,
  minuteur = 0;
export const dit = (s, f) => {
  annule = f;
  let T = el("tst");
  if (!T) {
    T = document.createElement("div");
    T.id = "tst";
    T.className = "n";
    T.setAttribute("role", "status");
    el("lay").append(T);
  }
  son("message");
  T.hidden = false;
  T.innerHTML = `<span>${te(s)}</span>${f ? `<button data-un>${t("Annuler")}</button>` : ""}`;
  bouge(
    T,
    [
      { translate: "0 30px", opacity: 0 },
      { translate: "0 0", opacity: 1 },
    ],
    { duration: 360, easing: RES },
  );
  clearTimeout(minuteur);
  minuteur = setTimeout(tait, 4500);
};
export const tait = () => {
  const T = el("tst");
  if (T) T.hidden = true;
  annule = null;
  clearTimeout(minuteur);
};

/* ---------------------------------- peindre ---------------------------------- */
/** Affiche un écran HTML. `doux` : même écran, on garde le défilement. */
export function peindre({ html, pied = "", fic = false, rail = "", doux = false }) {
  const E = el("ec"),
    y = E.scrollTop;
  el("vue").hidden = true;
  E.hidden = false;
  E.className = `n${fic ? " fic" : ""}`;
  E.innerHTML = html;
  el("pied").innerHTML = pied;
  E.scrollTop = doux ? y : 0;
  el("lay").querySelector(":scope>.fpg")?.remove();
  el("nav").hidden = !!rail;
  if (rail) el("nav").insertAdjacentHTML("beforebegin", rail);
}
/** La barre du haut se voile dès que du contenu passe dessous. */
el("ec").addEventListener("scroll", (e) => el("lay").classList.toggle("dfl", e.target.scrollTop > 8), { passive: true });
/** Affiche la zone des pages construites avec h(). */
export function montrerVue() {
  el("ec").hidden = true;
  el("ec").innerHTML = "";
  el("lay").classList.remove("dfl");
  el("pied").innerHTML = "";
  el("lay").querySelector(":scope>.fpg")?.remove();
  el("nav").hidden = false;
  el("vue").hidden = false;
}

/* ---------------------------------- gestes ---------------------------------- */
const gestes = [];
/** `f(bouton, dataset, évènement)` renvoie vrai si le clic est pour lui. */
export const surClic = (f) => gestes.push(f);
const retours = [];
/** `f()` renvoie vrai si le retour du téléphone a été traité. */
export const surRetour = (f) => retours.push(f);
let glissement = null;
/** Écran où l'on passe d'une fiche à l'autre (balayage, flèches) : `f(1 | -1)`. */
export const surGlisse = (f) => {
  glissement = f;
};

document.addEventListener("click", (ev) => {
  if (ev.target.id === "voi") return ferme();
  const b = ev.target.closest?.("button");
  if (!b || b.disabled) return;
  if (!b.closest(".n")) return;
  const d = b.dataset;
  requestAnimationFrame(
    () => b.isConnected && bouge(b, [{ scale: 0.94 }, { scale: 1.035, offset: 0.4 }, { scale: 0.99, offset: 0.7 }, { scale: 1 }], { duration: 380, easing: "ease-out" }),
  );
  if ("un" in d) {
    const f = annule;
    tait();
    f && f();
    return;
  }
  if ("x" in d) return ferme();
  tait();
  for (const g of gestes) if (g(b, d, ev)) return;
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && el("dlg").open && !arrivee()) {
    ev.preventDefault();
    return ferme();
  }
  if (glissement && !el("dlg").open && !/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName) && /^Arrow(Left|Right)$/.test(ev.key))
    glissement(ev.key === "ArrowRight" ? 1 : -1);
});
let gx = null;
document.addEventListener(
  "touchstart",
  (ev) => {
    const g = ev.target.closest?.("[data-gl]");
    gx = g && ev.touches.length === 1 ? [ev.touches[0].clientX, ev.touches[0].clientY] : null;
  },
  { passive: true },
);
document.addEventListener("touchend", (ev) => {
  if (!gx) return;
  const p = ev.changedTouches[0],
    dx = p.clientX - gx[0];
  if (glissement && Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(p.clientY - gx[1])) glissement(dx < 0 ? 1 : -1);
  gx = null;
});
/* Retour du téléphone : ferme la feuille, puis remonte d'un écran, au lieu de quitter le site.
   Chrome saute les entrées d'historique ajoutées sans geste : chaque appui en ajoute donc une, jusqu'à trois d'avance. */
/** Arrivée des personnages (arrivee.js), par-dessus la feuille d'import : retour et Échap ne ferment qu'elle. */
const arrivee = () => document.querySelector("dialog.arr[open]");
const garde = (max) => {
  try {
    const n = history.state?.lay || 0;
    if ((!A.racine || el("dlg").open) && n < max) history.pushState({ lay: n + 1 }, "");
  } catch {
    /* rien */
  }
};
addEventListener("popstate", () => {
  if (arrivee()) arrivee().close();
  else if (el("dlg").open) ferme();
  else if (!retours.some((f) => f())) {
    if (!A.racine) A.accueil?.();
    else if (history.state?.lay) return history.back();
  }
  A.adresse?.();
  setTimeout(garde, 260, 1);
});
document.addEventListener("click", () => setTimeout(garde, 60, 3));
