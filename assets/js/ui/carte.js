/**
 * carte.js — effet de carte holographique au passage de la souris (demande de Funkyll, d'après sa vidéo) :
 * l'image s'incline vers le pointeur et un reflet arc-en-ciel, découpé à sa forme, glisse dessus.
 * Affiches et cônes de lumière de la page Personnages. Souris seulement ; rien si le système demande moins d'animations.
 */
const CONES = ".con>img,.dc>img,.gri .co>img.im,.bui [data-tb='1']>img";
const calme = matchMedia("(prefers-reduced-motion:reduce)");
let carte = null, reflet = null, attente = 0, dernier = null;

/** Image sous le pointeur. L'affiche passe sous la colonne centrale : on la cherche par sa position. */
function visee(e) {
  const c = e.target.closest("button"), i = c ? c.querySelector(CONES) : e.target.matches(CONES) ? e.target : null;
  if (i || c) return i;
  const a = e.target.closest(".cen") && document.querySelector(".dec .fond");
  if (!a) return null;
  const r = a.getBoundingClientRect();
  return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom ? a : null;
}

function lacher() {
  if (!carte) return;
  const r = reflet;
  carte.style.transform = r.style.transform = "";
  r.style.opacity = 0;
  setTimeout(() => r.remove(), 400);
  carte = reflet = null;
}

function prendre(i) {
  lacher();
  const r = document.createElement("x-reflet"), fond = i.classList.contains("fond");
  i.classList.add("holo");
  r.style.cssText = `left:${i.offsetLeft}px;top:${i.offsetTop}px;width:${i.offsetWidth}px;height:${i.offsetHeight}px;border-radius:${getComputedStyle(i).borderRadius}`;
  if (!fond) r.style.setProperty("--m", `url("${i.currentSrc || i.src}")`);
  i.after(r);
  r.offsetWidth; // départ à opacité 0, sinon pas de fondu
  carte = i; reflet = r;
}

function suivre() {
  attente = 0;
  const e = dernier, i = visee(e);
  if (i !== carte) { if (i) prendre(i); else lacher(); }
  if (!carte) return;
  const b = reflet.parentNode === carte.parentNode ? carte.getBoundingClientRect() : null;
  if (!b) return lacher();
  const x = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y = Math.min(1, Math.max(0, (e.clientY - b.top) / b.height));
  const a = carte.classList.contains("fond") ? 5 : 13;
  carte.style.transform = reflet.style.transform = `perspective(${Math.round(carte.offsetWidth * 2.5)}px) rotateX(${((0.5 - y) * 2 * a).toFixed(2)}deg) rotateY(${((x - 0.5) * 2 * a).toFixed(2)}deg) scale(1.02)`;
  reflet.style.opacity = carte.classList.contains("fond") ? 0.45 : 0.6;
  reflet.style.setProperty("--x", `${(x * 100).toFixed(1)}%`);
  reflet.style.setProperty("--y", `${(y * 100).toFixed(1)}%`);
}

document.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || calme.matches || !(e.target instanceof Element)) return;
  dernier = e;
  attente ||= requestAnimationFrame(suivre);
}, { passive: true });
document.documentElement.addEventListener("pointerleave", lacher);
