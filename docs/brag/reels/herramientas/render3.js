// Igual que render2 pero acepta parametros en la URL y fondo transparente (OMIT=1).
const { chromium } = require('playwright'); const path = require('path');
const [, , html, query, outDir, mode, a, b] = process.argv;
(async () => {
  const br = await chromium.launch(); const p = await br.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto('file://' + path.resolve(html) + query); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  const omit = process.env.OMIT === '1'; const fps = 30; let jobs;
  if (mode === 'preview') jobs = a.split(',').map(t => [+t, `p_${t}.png`]);
  else { jobs = []; for (let i = +a; i < +b; i++) jobs.push([i / fps, `f_${String(i).padStart(5, '0')}.png`]); }
  for (const [t, name] of jobs) { await p.evaluate(t => render(t), t); await p.screenshot({ path: path.join(outDir, name), omitBackground: omit }); }
  await br.close();
})();
