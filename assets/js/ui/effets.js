/**
 * Décor animé des pages des modes, d'après les écrans du jeu (vidéo du joueur du 2026-12-29) :
 * éclats de cristal au Chaos, plumes en Pure fiction, braises et pluie dans les Fantômes de l'apocalypse, poussière et rayons à l'Arbitre de l'instable.
 * Tout est dessiné sur un canevas décoratif, jamais lancé si l'appareil demande moins d'animations.
 */
import { RM } from "./coque.js";
import { son } from "../core/son.js";

const TAU = Math.PI * 2, au = (a, b) => a + Math.random() * (b - a);
/** Par mode : couleur de l'éclair (r,v,b), couleurs des particules, et familles [forme, nombre, vx, vy, taille]. */
const GENRES = {
  chaos: { ec: "214,150,255", c: ["#f3d9ff", "#c99bff", "#ff9be8"], f: [["eclat", 18, 9, -7, 18], ["point", 40, 2, -3, 2]], part: "eclat" },
  memoire: { ec: "140,215,255", c: ["#d9f4ff", "#8fd2ff", "#a9b8ff"], f: [["eclat", 16, 9, -7, 17], ["point", 26, 2, -3, 1.6]], part: "eclat" },
  fiction: { ec: "150,225,255", c: ["#c9f6ff", "#8fe4ff", "#ffffff"], f: [["plume", 14, -24, 26, 24], ["point", 24, -5, 5, 1.6]], part: "plume" },
  ombre: { ec: "165,110,255", c: ["#ff8a5c", "#ffc27a", "#b79bff"], f: [["braise", 44, 8, -32, 2.6], ["pluie", 26, 70, 300, 46]], part: "trait" },
  arbitrage: { ec: "255,90,160", c: ["#ffffff", "#ff9db4", "#b7a4ff"], f: [["braise", 44, 9, -18, 2.6], ["trait", 6, 190, 105, 130]], part: "trait" },
};

function particule(g, [forme, , vx, vy, taille], w, h) {
  return { forme, c: g.c[(Math.random() * g.c.length) | 0], x: au(0, w), y: au(0, h), vx: vx * au(0.5, 1.4), vy: vy * au(0.5, 1.4), t: taille * au(0.5, 1.3),
    r: au(0, TAU), vr: au(-0.5, 0.5), a: au(0.35, 0.85), p: au(0, TAU), pts: [0.1, 0.35, 0.6, 0.85].map((q) => [q * TAU, au(0.5, 1)]) };
}
/** Particules lancées depuis l'éclair : elles ralentissent et s'éteignent (`vie` en secondes). */
function salve(g, w, h) {
  return Array.from({ length: 26 }, () => {
    const a = au(0, TAU), v = au(0.25, 1) * Math.max(w, h) * 0.9;
    return { ...particule(g, [g.part, 1, 0, 0, g.part === "trait" ? 60 : 16], w, h), x: w / 2, y: h * 0.38, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: au(-5, 5), vie: au(0.7, 1.3) };
  });
}
function dessine(x, p, t) {
  const fin = p.vie == null ? 1 : Math.min(1, Math.max(0, p.vie) * 2);
  x.globalAlpha = p.a * fin * (p.forme === "point" || p.forme === "braise" ? 0.55 + 0.45 * Math.sin(t * 2 + p.p) : 1);
  x.fillStyle = x.strokeStyle = p.c;
  x.beginPath();
  if (p.forme === "point" || p.forme === "braise") { x.arc(p.x, p.y, p.t, 0, TAU); x.fill(); return; }
  if (p.forme === "trait" || p.forme === "pluie") {
    const n = Math.hypot(p.vx, p.vy) || 1;
    x.globalAlpha *= p.forme === "pluie" ? 0.45 : 0.75;
    x.lineWidth = p.forme === "pluie" ? 1 : 1.5;
    x.moveTo(p.x, p.y); x.lineTo(p.x - (p.vx / n) * p.t, p.y - (p.vy / n) * p.t); x.stroke();
    return;
  }
  x.save();
  x.translate(p.x, p.y); x.rotate(p.r);
  if (p.forme === "eclat") {
    // L'éclat tourne aussi sur lui-même : on l'aplatit.
    x.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + p.p)));
    p.pts.forEach(([a, r], i) => x[i ? "lineTo" : "moveTo"](Math.cos(a) * r * p.t, Math.sin(a) * r * p.t));
    x.closePath(); x.globalAlpha *= 0.6; x.fill(); x.globalAlpha *= 1.6; x.lineWidth = 1; x.stroke();
  } else {
    x.rotate(Math.sin(t * 1.3 + p.p) * 0.5);
    x.moveTo(-p.t, 0); x.quadraticCurveTo(-p.t * 0.1, -p.t * 0.55, p.t, -p.t * 0.12); x.quadraticCurveTo(0, p.t * 0.16, -p.t, 0); x.fill();
  }
  x.restore();
}
/** Éclair en étoile à quatre branches, comme au changement de mode dans le jeu. */
function eclair(x, g, w, h, k) {
  const cx = w / 2, cy = h * 0.38, R = Math.max(w, h) * 0.55 * (0.5 + 0.5 * k), al = Math.sin(Math.PI * Math.sqrt(k)) * 0.6;
  const d = x.createRadialGradient(cx, cy, 0, cx, cy, R);
  d.addColorStop(0, `rgba(255,255,255,${al})`); d.addColorStop(0.12, `rgba(${g.ec},${al * 0.8})`); d.addColorStop(1, `rgba(${g.ec},0)`);
  x.globalAlpha = 1; x.fillStyle = d; x.fillRect(0, 0, w, h);
  x.globalAlpha = al; x.fillStyle = "#fff"; x.beginPath();
  for (let i = 0; i < 8; i++) { const r = i % 2 ? R * 0.012 : R * (i % 4 ? 0.22 : 0.6), a = (i * TAU) / 8; x[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  x.closePath(); x.fill();
}

const gardees = {}; // particules de fond par mode : l'écran redessiné reprend où il en était
/** Anime le canevas `C`. `fond` : particules permanentes ; `coup` : éclair et salve d'arrivée. S'arrête quand le canevas quitte la page. */
export function animer(C, nom, { fond = true, coup = false } = {}) {
  if (!C || RM.matches) return;
  const g = GENRES[nom], x = C.getContext("2d"), e = Math.min(devicePixelRatio || 1, 1.5);
  let w = 0, h = 0, l = [], s = [], avant = 0, debut = 0;
  const taille = () => {
    w = C.clientWidth; h = C.clientHeight;
    C.width = w * e; C.height = h * e;
    x.setTransform(e, 0, 0, e, 0, 0);
  };
  const pas = (ms) => {
    if (!C.isConnected) return;
    if (C.clientWidth !== w || C.clientHeight !== h) taille();
    if (!w || !h) { requestAnimationFrame(pas); return; }
    if (!avant) {
      debut = avant = ms;
      // Un téléphone a moins de place : moins de particules.
      if (fond) l = gardees[nom] ||= g.f.flatMap((f) => Array.from({ length: Math.ceil(f[1] * (w < 700 ? 0.6 : 1)) }, () => particule(g, f, w, h)));
      if (coup) s = salve(g, w, h);
    }
    const dt = Math.min(0.05, (ms - avant) / 1000), t = ms / 1000, k = (ms - debut) / 900;
    avant = ms;
    x.clearRect(0, 0, w, h);
    for (const p of l) {
      p.x += (p.vx + Math.sin(t * 0.6 + p.p) * 6) * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      const m = p.t + 10;
      if (p.x < -m) p.x = w + m; else if (p.x > w + m) p.x = -m;
      if (p.y < -m) p.y = h + m; else if (p.y > h + m) p.y = -m;
      dessine(x, p, t);
    }
    if (coup && k < 1) eclair(x, g, w, h, k);
    for (const p of s) {
      const f = Math.exp(-2.6 * dt);
      p.vx *= f; p.vy *= f; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.vie -= dt;
      if (p.vie > 0) dessine(x, p, t);
    }
    if (fond || k < 1.6) requestAnimationFrame(pas); else C.remove();
  };
  // La page d'abord : la première image de l'effet attend que l'écran soit affiché.
  requestAnimationFrame(() => requestAnimationFrame(pas));
}
/** Éclat du mode par-dessus un écran (bouton Stellaire / Désespérance). */
export function eclat(R, nom) {
  son("eclat");
  if (!R || RM.matches) return;
  const C = document.createElement("canvas");
  C.className = "ecl"; C.setAttribute("aria-hidden", "true");
  R.append(C);
  animer(C, nom, { fond: false, coup: true });
}
