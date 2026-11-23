// Dibuja la red de conexiones del logo (lineas + nodos) como SVG en cada elemento con data-net="semilla".
// Es determinista: la misma semilla da siempre la misma red.
(function () {
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function draw(el) {
    const w = el.clientWidth, h = el.clientHeight, r = rng(+el.dataset.net || 1);
    const density = +(el.dataset.netDensity || 1);
    const cols = Math.round(6 * density), rows = Math.round(cols * h / w);
    const pts = [];
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++)
      pts.push([(i + (r() - 0.5) * 0.9) * w / cols, (j + (r() - 0.5) * 0.9) * h / rows, r()]);
    const maxd = 1.55 * w / cols; let lines = '', nodes = '';
    pts.forEach((p, i) => pts.slice(i + 1).forEach(q => {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < maxd && r() < 0.55) lines += `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke-opacity="${(0.25 + 0.5 * (1 - d / maxd)).toFixed(2)}"/>`;
    }));
    pts.forEach(p => { if (p[2] < 0.45) nodes += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(2.5 + p[2] * 6).toFixed(1)}" fill-opacity="${(0.35 + p[2]).toFixed(2)}"/>`; });
    el.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><g stroke="var(--ml-net-line)" stroke-width="1.6">${lines}</g><g fill="var(--ml-node)">${nodes}</g></svg>`;
    el.style.opacity = el.dataset.netOpacity || 0.75;
  }
  window.mlNet = () => document.querySelectorAll('[data-net]').forEach(draw);
  if (document.readyState !== 'loading') window.mlNet(); else document.addEventListener('DOMContentLoaded', window.mlNet);
})();
