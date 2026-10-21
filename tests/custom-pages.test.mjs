import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { listCustomPageSlugs, buildCustomPageRedirects, versionAssetRefs } from "../scripts/lib/custom-pages.mjs";

test("lista solo carpetas con index.html y nombre de slug válido", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "custom-pages-"));
  try {
    for (const name of ["barberia-a", "sin-index", "Mayusculas", "barberia-b"]) mkdirSync(path.join(dir, name));
    writeFileSync(path.join(dir, "barberia-a", "index.html"), "<html></html>");
    writeFileSync(path.join(dir, "barberia-b", "index.html"), "<html></html>");
    writeFileSync(path.join(dir, "Mayusculas", "index.html"), "<html></html>");
    writeFileSync(path.join(dir, "README.md"), "notas");
    assert.deepEqual(listCustomPageSlugs(dir), ["barberia-a", "barberia-b"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("sin páginas propias no genera reglas", () => {
  assert.equal(buildCustomPageRedirects([]), "");
});

test("regla por slug: la ruta exacta y cualquier subruta", () => {
  const out = buildCustomPageRedirects(["barberia-a"]);
  assert.match(out, /^\/barberia-a {2}\/custom-pages\/barberia-a\/index\.html {2}200$/m);
  assert.match(out, /^\/barberia-a\/\* {2}\/custom-pages\/barberia-a\/index\.html {2}200$/m);
  assert.doesNotMatch(out, /https?:\/\//);
});

test("dominio propio: con y sin www., http y https", () => {
  const out = buildCustomPageRedirects(["barberia-a", "barberia-b"], { "barberia-a": "mi-barberia.com" });
  for (const host of ["https://mi-barberia.com", "http://mi-barberia.com", "https://www.mi-barberia.com", "http://www.mi-barberia.com"]) {
    assert.ok(out.includes(`${host}/*  /custom-pages/barberia-a/index.html  200`), host);
  }
  assert.ok(!out.includes("barberia-b/index.html  200\nhttps"), "barberia-b no tiene dominio");
});

test("las reglas son 200 sin '!' — un archivo real (/app.js) nunca se reescribe", () => {
  const out = buildCustomPageRedirects(["barberia-a"], { "barberia-a": "mi-barberia.com" });
  assert.doesNotMatch(out, /200!/);
});

test("versiona app.js, el CSS compartido y el CSS propio del negocio", () => {
  const html = `<link rel="stylesheet" href="/custom-pages/barberia-a/styles.css" /><link href="/styles.css"><script src="/app.js" defer></script>`;
  const out = versionAssetRefs(html, "abc123", "barberia-a");
  assert.ok(out.includes('src="/app.js?v=abc123"'));
  assert.ok(out.includes('href="/styles.css?v=abc123"'));
  assert.ok(out.includes('href="/custom-pages/barberia-a/styles.css?v=abc123"'));
});
