// Graba un recorrido real por la tienda de demo (celular), con un circulo en cada toque.
const { chromium, devices } = require('playwright');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await c.route('http://marea.com.ar/**', async (route) => {
    const url = route.request().url().replace('http://marea.com.ar', 'http://127.0.0.1');
    const resp = await route.fetch({ url });
    await route.fulfill({ response: resp });
  });
  const p = await c.newPage();
  const log = [];
  let t0 = Date.now();
  const mark = (name) => { log.push([name, (Date.now() - t0) / 1000]); };
  await p.goto('http://marea.com.ar/', { waitUntil: 'networkidle' });
  const fs = require('fs'); fs.mkdirSync(out + '/frames', { recursive: true });
  let done = false; const shots = []; const T0 = Date.now();
  t0 = T0; const loop = (async () => { let n = 0; while (!done) { const name = `s_${String(n++).padStart(5, '0')}.jpg`; const ts = (Date.now() - T0) / 1000; await p.screenshot({ path: out + '/frames/' + name, type: 'jpeg', quality: 90 }); shots.push([name, ts]); } })();
  await p.addStyleTag({ content: `.tap{position:fixed;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(143,135,242,.45);border:3px solid #fff;z-index:99999;pointer-events:none;animation:tap .6s ease-out forwards}@keyframes tap{from{transform:scale(.4);opacity:1}to{transform:scale(1.6);opacity:0}}` });
  const tap = async (loc) => {
    await loc.scrollIntoViewIfNeeded();
    const bb = await loc.boundingBox();
    await p.evaluate(([x, y]) => { const d = document.createElement('div'); d.className = 'tap'; d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 700); }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
    await p.waitForTimeout(180);
    await loc.click();
  };
  await p.waitForTimeout(1200); mark('inicio');
  const card = p.locator('.pcard').first();
  await p.evaluate(() => window.scrollTo({ top: 0 }));
  await card.evaluate(el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await p.waitForTimeout(1300); mark('tarjeta');
  const sel = card.locator('select.pcard__select');
  await tap(sel);
  await sel.selectOption('premium'); await p.waitForTimeout(900); mark('version');
  await tap(card.locator('label.swatch[title="Gris"]')); await p.waitForTimeout(700); mark('color');
  await tap(card.locator('label.chip', { hasText: /^L$/ })); await p.waitForTimeout(700); mark('talle');
  await tap(card.locator('button.pcard__add')); await p.waitForTimeout(1000); mark('agregado');
  await tap(p.locator('button.cart-btn')); await p.waitForTimeout(1400); mark('carrito');
  await tap(p.locator('button.cart-send')); await p.waitForTimeout(2600); mark('whatsapp');
  done = true; await loop;
  fs.writeFileSync(out + '/shots.json', JSON.stringify(shots));
  await c.close(); await b.close();
  require('fs').writeFileSync(out + '/marks.json', JSON.stringify(log));
  console.log(JSON.stringify(log));
})();
