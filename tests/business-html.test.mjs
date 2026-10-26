// B5b: lo que la Edge Function le agrega al HTML de cada barbería.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { injectBusinessHtml, slugFromPath, robotsTxt, sitemapXml, safeHttpsUrl } from "../scripts/lib/business-html.mjs";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const pageUrl = new URL("https://barberia-matriz-lab.netlify.app/barberia-x?utm=1#admin");
const biz = {
  id: "11111111-1111-4111-8111-111111111111", slug: "barberia-x", custom_domain: null,
  name: "Barbería X", hero_title: "Barbería <em>X</em>", hero_desc: "Cortes clásicos en el centro.",
  gallery: ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"], logo_url: "",
  whatsapp: "54 9 11 5555-0000", address: "Av. Siempreviva 742",
};
const out = injectBusinessHtml(html, biz, { pageUrl, isCurrent: true });

test("título, descripción y canónica del negocio (sin ?query ni #hash)", () => {
  assert.match(out, /<title>Barbería X — Reservá tu turno online<\/title>/);
  assert.match(out, /<meta name="description" content="Cortes clásicos en el centro\." \/>/);
  assert.match(out, /<link rel="canonical" href="https:\/\/barberia-matriz-lab\.netlify\.app\/barberia-x" \/>/);
});

test("vista previa para WhatsApp/Instagram (Open Graph) con la foto principal", () => {
  assert.match(out, /<meta property="og:title" content="Barbería X — Reservá tu turno online" \/>/);
  assert.match(out, /<meta property="og:image" content="https:\/\/cdn\.example\/a\.jpg" \/>/);
  assert.match(out, /<meta name="twitter:card" content="summary_large_image" \/>/);
});

test("la foto principal va precargada y ya puesta en el inicio, con título y descripción", () => {
  assert.match(out, /<link rel="preload" as="image" href="https:\/\/cdn\.example\/a\.jpg" fetchpriority="high" \/>/);
  assert.match(out, /id="hero-gallery"><div class="gallery-main"><img src="https:\/\/cdn\.example\/a\.jpg"[^>]*class="active"/);
  assert.match(out, /id="hero-title">Barbería <em>X<\/em><\/h1>/);
  assert.match(out, /id="hero-desc"[^>]*>Cortes clásicos en el centro\.<\/p>/);
  assert.match(out, /<html lang="es-AR" class="ssr">/, "marca la página como armada (sin pantalla de carga)");
  assert.match(out, /id="nav-brand-name">Barbería X<\/span>/);
});

test("datos para Google (JSON-LD HairSalon) y datos del negocio para app.js", () => {
  const ld = JSON.parse(out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld["@type"], "HairSalon");
  assert.equal(ld.telephone, "+5491155550000");
  assert.equal(ld.address.streetAddress, "Av. Siempreviva 742");
  const initial = JSON.parse(out.match(/<script type="application\/json" id="initial-business">([\s\S]*?)<\/script>/)[1]);
  assert.equal(initial.id, biz.id);
  assert.equal(initial.is_current, true);
});

test("datos maliciosos del negocio no rompen el HTML ni ejecutan nada", () => {
  const evil = {
    ...biz,
    name: `X</title><script>alert(1)</script>`,
    hero_title: `<img src=x onerror=alert(1)><em>ok</em>`,
    hero_desc: `"><script>alert(1)</script>`,
    gallery: [`javascript:alert(1)`, `https://ok.example/a.jpg" onerror="alert(1)`],
    address: `</script><script>alert(1)</script>`,
  };
  const bad = injectBusinessHtml(html, evil, { pageUrl, isCurrent: true });
  const injectedScripts = [...bad.matchAll(/<script(?![^>]*type="application\/(ld\+)?json")[^>]*>/g)].length;
  const originalScripts = [...html.matchAll(/<script(?![^>]*type="application\/(ld\+)?json")[^>]*>/g)].length;
  assert.equal(injectedScripts, originalScripts, "ningún <script> ejecutable nuevo");
  // Como texto escapado (&lt;img ... onerror=...&gt;) es inofensivo; lo que no puede haber
  // es una etiqueta real con onerror.
  assert.ok(!/<[a-z][^>]*\sonerror=/i.test(bad), "ninguna etiqueta real con onerror");
  // En el JSON de datos puede aparecer (es solo un dato, app.js lo filtra con safeUrl);
  // lo que no puede haber es un atributo src/href/content con javascript:.
  assert.ok(!/(src|href|content)="\s*javascript:/i.test(bad), "ninguna URL javascript: en atributos");
  assert.ok(!/<\/script><script>alert/.test(bad), "el JSON no puede cerrar su <script>");
  assert.match(bad, /id="hero-title">&lt;img src=x onerror=alert\(1\)&gt;<em>ok<\/em><\/h1>/);
});

test("slug de la URL: raíz = negocio-1, y nada raro", () => {
  assert.equal(slugFromPath("/"), "negocio-1");
  assert.equal(slugFromPath("/barberia-x/algo"), "barberia-x");
  assert.equal(slugFromPath("/../etc"), null);
  assert.equal(slugFromPath("/Mayus"), null);
});

test("solo URLs https sin caracteres peligrosos", () => {
  assert.equal(safeHttpsUrl("https://ok.example/a.jpg"), "https://ok.example/a.jpg");
  for (const bad of ["http://x.com/a.jpg", "javascript:alert(1)", 'https://x.com/a"b', "data:image/png;base64,AA"]) assert.equal(safeHttpsUrl(bad), "");
});

test("robots.txt y sitemap.xml con el dominio por el que se entró", () => {
  assert.match(robotsTxt("https://mibarberia.com"), /Sitemap: https:\/\/mibarberia\.com\/sitemap\.xml/);
  assert.match(sitemapXml("https://mibarberia.com"), /<loc>https:\/\/mibarberia\.com\/<\/loc>/);
});
