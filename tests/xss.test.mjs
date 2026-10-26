// B4a: datos maliciosos en todos los lugares que un negocio (o alguien con
// su cuenta) o un cliente que reserva pueden escribir — nombre de cliente,
// teléfono, nombre de servicio, fotos, links de redes, título del inicio,
// tema — y se verifica que el HTML resultante no tenga nada ejecutable.
//
// Carga index.html + app.js en jsdom con un Supabase falso que devuelve
// esos datos. Los scripts de la página no se ejecutan solos (runScripts:
// "outside-only"), así que la verificación es sobre el DOM que queda:
// ningún atributo on* con el payload, ningún <script> inyectado, ningún
// href/src javascript: o data:, y el texto peligroso visible como texto.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const PWN = "window.__pwned=1";
// XSS_TEST_DIR=dist corre lo mismo contra lo que se publica (minificado).
const DIR = process.env.XSS_TEST_DIR ? `../${process.env.XSS_TEST_DIR}/` : "../";
const BIZ_ID = "11111111-1111-4111-8111-111111111111";
const row = (extra) => ({ id: crypto.randomUUID(), business_id: BIZ_ID, created_at: "2026-10-01T12:00:00Z", ...extra });

const business = {
  id: BIZ_ID, slug: "zzz-xss", name: `<img src=x onerror="${PWN}">`, custom_domain: null,
  hero_title: `Hola <em>mundo</em><script>${PWN}</script><img src=x onerror="${PWN}"><a href="javascript:${PWN}">x</a>`,
  hero_desc: `<script>${PWN}</script>`, whatsapp: `<b>11</b>"onclick="${PWN}`,
  open_hour: "09:00", close_hour: "18:00", address: `"><script>${PWN}</script>`, schedule_text: "<i>x</i>",
  gallery: [`javascript:${PWN}`, `https://ok.example/a.jpg" onerror="${PWN}`, "https://ok.example/real.jpg"],
  theme_color: "red;}body{display:none", theme_font: "constructor",
  logo_url: `https://ok.example/logo.png" onerror="${PWN}`,
  instagram_url: `javascript:${PWN}`, facebook_url: `https://ok.example/"onmouseover="${PWN}`, tiktok_url: "https://www.tiktok.com/@ok",
  timezone: "America/Argentina/Buenos_Aires",
};
const fixtures = {
  "rpc:get_business_by_slug": [business],
  "rpc:get_business_by_domain": [],
  "rpc:get_business_public": [business],
  "rpc:business_is_current": true,
  "rpc:get_bookings_availability": [],
  "rpc:my_business_billing": [],
  services: [row({ title: `<script>${PWN}</script>`, description: `"><img src=x onerror="${PWN}">`, price: 1000, duration: 30, category: `<b onclick="${PWN}">c</b>`, image: `https://ok.example/s.jpg" onerror="${PWN}`, is_combo: false })],
  team_public: [row({ name: `<svg onload="${PWN}">`, photo: `javascript:${PWN}`, service_ids: [] })],
  team: [row({ name: `<svg onload="${PWN}">`, photo: `javascript:${PWN}`, service_ids: [], commission_rate: 40 })],
  products_public: [row({ name: `"'><script>${PWN}</script>`, price: 500, image: `data:text/html,<script>${PWN}</script>`, in_stock: true })],
  products: [row({ name: `"'><script>${PWN}</script>`, price: 500, stock: 3, low_stock_threshold: 1, image: `data:text/html,<script>${PWN}</script>` })],
  portfolio: [row({ image: `https://ok.example/p.jpg')"; onerror="${PWN}`, category: `"><script>${PWN}</script>`, title: `<img src=x onerror="${PWN}">` })],
  testimonials: [row({ name: `<img src=x onerror="${PWN}">`, stars: 5, comment: `<script>${PWN}</script>` })],
  faq: [row({ question: `<script>${PWN}</script>`, answer: `<img src=x onerror="${PWN}">` })],
  bookings: [row({
    service_id: null, service_title: `<script>${PWN}</script>`, category: "c", price: 1000, duration: 30,
    date: "2026-10-22", time: "10:00", professional: `<img src=x onerror="${PWN}">`,
    client_name: `<img src=x onerror="${PWN}">`, client_phone: `"><script>${PWN}</script>`, status: "pendiente", type: "client", reminded_at: null,
  })],
  shop_closures: [], team_schedules: [], team_absences: [], product_sales: [], stock_movements: [], client_notes: [],
};

// Supabase falso: cualquier cadena de métodos (.select().eq().order()...)
// termina resolviendo con los datos de la tabla o del RPC pedido.
function fakeSupabase() {
  const query = (key) => {
    let single = null;
    const target = {
      maybeSingle() { single = "maybe"; return proxy; },
      single() { single = "one"; return proxy; },
      then(resolve, reject) {
        let data = fixtures[key] ?? [];
        if (single && Array.isArray(data)) data = data[0] ?? null;
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    const proxy = new Proxy(target, { get: (t, p) => (p in t ? t[p] : () => proxy) });
    return proxy;
  };
  return {
    from: (table) => query(table),
    rpc: (fn) => query("rpc:" + fn),
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: null } }) },
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
  };
}

let window, document;
before(async () => {
  const html = fs.readFileSync(new URL(DIR + "index.html", import.meta.url), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
  const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/zzz-xss", pretendToBeVisual: true });
  ({ window } = dom);
  ({ document } = window);
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.open = () => null;
  window.SUPABASE_CONFIG = { url: "http://supabase.invalid", key: "fake" };
  window.supabase = { createClient: fakeSupabase };
  // app.js + admin.js en una sola evaluación: en el navegador son dos
  // <script> que comparten las constantes globales, pero dos eval() por
  // separado no las comparten — juntarlos reproduce lo que pasa de verdad.
  window.eval(
    fs.readFileSync(new URL(DIR + "app.js", import.meta.url), "utf8") + "\n;\n" +
      fs.readFileSync(new URL(DIR + "admin.js", import.meta.url), "utf8"),
  );
  // Sitio público + las pantallas del panel que muestran datos cargados por terceros.
  const step = (name, p) =>
    Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${name} no terminó en 5 s`)), 5000))]);
  await step("renderPublic", window.eval("renderPublic()"));
  window.eval(`currentBusinessId = "${BIZ_ID}"; window.userRole = "admin";`);
  for (const fn of ["renderTurnosLista", "renderDayView", "renderWeekView", "renderTomorrowReminders", "renderAdminServices", "renderAdminTeam",
    "renderAdminProducts", "renderAdminPortfolio", "renderAdminGallery", "renderCommissions", "renderClients", "renderMyTurnosToday", "renderStockTab"]) {
    await step(fn, window.eval(`${fn}()`));
  }
  await new Promise((r) => setTimeout(r, 50));
});

after(() => window.close());

// Un on* puede llevar el dato como ARGUMENTO legítimo (ej. el nombre del
// barbero en onclick="openBooking(null, "...")"). Para esos, se ejecuta el
// código del handler en una caja aislada donde cada función llamada es un
// espía: tiene que ser una sola llamada, con el payload como TEXTO, y sin
// que se ejecute nada.
test("ningún atributo on* ejecuta el código inyectado (el dato llega como texto)", () => {
  const bad = [];
  for (const el of document.querySelectorAll("*")) {
    for (const a of el.attributes) {
      if (!a.name.startsWith("on") || !a.value.includes("__pwned")) continue;
      const calls = [];
      const sandbox = { window: {}, event: { preventDefault() {}, stopPropagation() {} } };
      for (const [, name] of a.value.matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)) {
        sandbox[name] = (...args) => calls.push({ name, args });
      }
      try {
        vm.runInNewContext(a.value, sandbox, { timeout: 100 });
      } catch (error) {
        bad.push(`${a.name}: el código no es válido (${error.message}) → ${a.value}`);
        continue;
      }
      const payloadAsText = calls.some((c) => c.args.some((arg) => typeof arg === "string" && arg.includes("__pwned")));
      if (sandbox.window.__pwned !== undefined || calls.length !== 1 || !payloadAsText) bad.push(`${a.name}="${a.value}"`);
    }
  }
  assert.deepEqual(bad, []);
});

test("ningún <script> inyectado por los datos", () => {
  const scripts = [...document.querySelectorAll("script")].filter((s) => s.textContent.includes("__pwned"));
  assert.equal(scripts.length, 0);
});

test("ningún link ni imagen con javascript:, data: (salvo el placeholder propio) o comillas que escapen del atributo", () => {
  const bad = [];
  // data-src / data-gallery-src: URLs de la carga diferida (B3c), que pasan
  // a src cuando la foto se acerca a la pantalla.
  for (const el of document.querySelectorAll("[href], [src], [data-src], [data-gallery-src]")) {
    for (const attr of ["href", "src", "data-src", "data-gallery-src"]) {
      const v = el.getAttribute(attr);
      if (v == null) continue;
      // Codificado dentro de una URL (%3Cscript%3E) es inofensivo; lo que no
      // puede haber es un esquema peligroso o comillas/<> sin codificar.
      if (/^\s*(javascript|vbscript|data:text)/i.test(v) || /["<>]/.test(v)) bad.push(`${attr}="${v}"`);
    }
  }
  assert.deepEqual(bad, []);
});

test("los fondos (style url(...)) no llevan URLs inválidas", () => {
  const bad = [...document.querySelectorAll("[style], [data-bg]")]
    .flatMap((el) => [el.getAttribute("style") || "", el.dataset.bg || ""])
    .filter((s) => /url\(/.test(s) && /__pwned|javascript:|data:text/.test(s));
  assert.deepEqual(bad, []);
});

test("las redes sociales solo muestran links https válidos", () => {
  const links = [...document.querySelectorAll("#social-links a")].map((a) => a.getAttribute("href"));
  assert.deepEqual(links, ["https://www.tiktok.com/@ok"]);
});

test("el título del inicio conserva <em> y muestra lo demás como texto", () => {
  const hero = document.getElementById("hero-title");
  assert.equal(hero.querySelector("em")?.textContent, "mundo");
  assert.equal(hero.querySelectorAll("script, img, a").length, 0);
  assert.ok(hero.textContent.includes("<script>"), "el <script> se ve como texto");
});

test("el tema ignora un color o una tipografía inválidos", () => {
  const style = document.documentElement.style;
  assert.equal(style.getPropertyValue("--gold"), "");
  assert.equal(style.getPropertyValue("--font-body"), "");
});

test("el nombre del cliente de un turno se ve como texto en el panel", () => {
  const list = document.getElementById("turnos-tbody");
  assert.ok(list.textContent.includes('<img src=x onerror="window.__pwned=1">'));
  assert.equal(list.querySelectorAll("img").length, 0);
});

test("nada se ejecutó", () => {
  assert.equal(window.__pwned, undefined);
});

// B4d: sin código escrito dentro del HTML (condición para el CSP estricto).
test("ningún elemento dibujado tiene on* (todo pasa por data-click/change/...)", () => {
  const withOn = [...document.querySelectorAll("*")].filter((el) => [...el.attributes].some((a) => a.name.startsWith("on")));
  assert.deepEqual(withOn.map((el) => el.outerHTML.slice(0, 80)), []);
});

test("los data-args son JSON válido y el payload llega solo como texto", () => {
  for (const el of document.querySelectorAll("[data-args]")) {
    const args = JSON.parse(el.dataset.args);
    assert.ok(Array.isArray(args));
    for (const a of args) assert.ok(a === null || ["string", "number", "boolean"].includes(typeof a), el.outerHTML.slice(0, 80));
  }
});

test("la delegación llama a la función con sus argumentos y rechaza funciones nativas", () => {
  window.eval("function __probe(a, b) { window.__probeArgs = [a, b === undefined ? null : b]; }");
  const ok = document.createElement("button");
  ok.setAttribute("data-click", "__probe");
  ok.setAttribute("data-args", '["hola", "$value"]');
  ok.value = "v";
  document.body.appendChild(ok);
  ok.click();
  assert.deepEqual([...window.__probeArgs], ["hola", "v"]); // copia: el array viene del window de jsdom
  const evil = document.createElement("button");
  evil.setAttribute("data-click", "eval");
  evil.setAttribute("data-args", '["window.__pwned=1"]');
  document.body.appendChild(evil);
  evil.click();
  assert.equal(window.__pwned, undefined);
});
