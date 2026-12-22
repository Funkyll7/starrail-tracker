// Dégâts par source (moyenne par combat, surplus compris) : lancer un script avec SOURCES=1.
export function afficherSources(n = 1, max = 14) {
  const S = globalThis.SOURCES;
  if (!S) return;
  const l = Object.entries(S).sort((a, b) => b[1].d - a[1].d);
  const tot = l.reduce((t, [, v]) => t + v.d, 0) || 1;
  for (const [k, v] of l.slice(0, max)) console.log(`${((v.d / tot) * 100).toFixed(1).padStart(5)} % ${(v.d / n / 1e6).toFixed(2).padStart(8)} M ${(v.n / n).toFixed(0).padStart(5)} coups  ${k}`);
}
