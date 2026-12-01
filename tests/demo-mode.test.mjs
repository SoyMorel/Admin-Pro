import { test } from "node:test";
import assert from "node:assert/strict";
import { isDemoMode, applyDemoModeHtml, DEMO_ROBOTS_TXT, DEMO_NETLIFY_HEADERS, DEMO_CTA_URL } from "../scripts/lib/demo-mode.mjs";

test("isDemoMode: solo con DEMO_MODE=true/1 (la plantilla de clientes queda apagada)", () => {
  assert.equal(isDemoMode({}), false);
  assert.equal(isDemoMode({ DEMO_MODE: "" }), false);
  assert.equal(isDemoMode({ DEMO_MODE: "false" }), false);
  assert.equal(isDemoMode({ DEMO_MODE: "0" }), false);
  assert.equal(isDemoMode({ DEMO_MODE: "true" }), true);
  assert.equal(isDemoMode({ DEMO_MODE: " TRUE " }), true);
  assert.equal(isDemoMode({ DEMO_MODE: "1" }), true);
});

test("applyDemoModeHtml: agrega noindex y la señal de modo prueba dentro del <head>", () => {
  const out = applyDemoModeHtml("<html><head><title>x</title></head><body></body></html>");
  assert.match(out, /<meta name="robots" content="noindex, nofollow" \/>[\s\S]*<\/head>/);
  assert.match(out, /<meta name="sr-demo-mode" content="1" \/>[\s\S]*<\/head>/);
  assert.ok(out.indexOf("sr-demo-mode") < out.indexOf("<body>"));
});

test("applyDemoModeHtml: no duplica un meta robots que ya existía (legales.html)", () => {
  const out = applyDemoModeHtml('<head>\n<meta name="robots" content="noindex" />\n</head>');
  assert.equal(out.match(/name="robots"/g).length, 1);
  assert.match(out, /noindex, nofollow/);
});

test("robots.txt y _headers del demo bloquean la indexación de todo el sitio", () => {
  assert.match(DEMO_ROBOTS_TXT, /User-agent: \*\nDisallow: \/\n/);
  assert.match(DEMO_NETLIFY_HEADERS, /^\/\*\n\s+X-Robots-Tag: noindex, nofollow/);
});

test("la invitación final va al WhatsApp de Matriz Lab", () => {
  assert.equal(DEMO_CTA_URL, "https://wa.me/5491138678859");
});
