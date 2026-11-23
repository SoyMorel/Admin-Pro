// Saca una captura de cada <section class="post"> del HTML a 1080x1350.
const { chromium } = require('playwright');
const path = require('path');
const [, , html, out] = process.argv;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await p.goto('file://' + path.resolve(html));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  for (const el of await p.$$('section.post')) {
    const id = await el.getAttribute('id');
    await el.screenshot({ path: path.join(out, id + '.png') });
  }
  await b.close();
})();
