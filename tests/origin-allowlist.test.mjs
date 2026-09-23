import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAllowedOriginsSet, isOriginAllowed, normalizeDomain } from "../scripts/lib/origin-allowlist.mjs";

const set = buildAllowedOriginsSet({
  appOrigin: "https://studioreservas.com",
  allowedOriginsEnv: "https://staging.studioreservas.com, https://otro-fijo.com",
  customDomains: ["mi-barberia.com", "www.otra-barberia.com"],
});

test("acepta el APP_ORIGIN exacto", () => {
  assert.equal(isOriginAllowed("https://studioreservas.com", set), true);
});

test("acepta los orígenes fijos de ALLOWED_ORIGINS", () => {
  assert.equal(isOriginAllowed("https://staging.studioreservas.com", set), true);
  assert.equal(isOriginAllowed("https://otro-fijo.com", set), true);
});

test("acepta un dominio propio sin www. guardado en la base, con y sin www.", () => {
  assert.equal(isOriginAllowed("https://mi-barberia.com", set), true);
  assert.equal(isOriginAllowed("https://www.mi-barberia.com", set), true);
});

test("acepta un dominio propio guardado CON www. en la base, con y sin www.", () => {
  assert.equal(isOriginAllowed("https://otra-barberia.com", set), true);
  assert.equal(isOriginAllowed("https://www.otra-barberia.com", set), true);
});

test("rechaza http cuando el dominio solo está permitido en https", () => {
  assert.equal(isOriginAllowed("http://mi-barberia.com", set), false);
});

test("rechaza un puerto distinto del permitido", () => {
  assert.equal(isOriginAllowed("https://studioreservas.com:8080", set), false);
});

test("rechaza un dominio engañoso que solo se parece al permitido", () => {
  assert.equal(isOriginAllowed("https://evil-mi-barberia.com", set), false);
  assert.equal(isOriginAllowed("https://mi-barberia.com.evil.com", set), false);
  assert.equal(isOriginAllowed("https://evil-example.com", set), false);
});

test("rechaza un subdominio no listado (no es lo mismo que www.)", () => {
  assert.equal(isOriginAllowed("https://sub.mi-barberia.com", set), false);
});

test("rechaza sin ningún header Origin", () => {
  assert.equal(isOriginAllowed(undefined, set), false);
  assert.equal(isOriginAllowed("", set), false);
});

test("normalizeDomain saca www. y pasa a minúsculas", () => {
  assert.equal(normalizeDomain("WWW.MiDominio.COM"), "midominio.com");
  assert.equal(normalizeDomain("midominio.com"), "midominio.com");
  assert.equal(normalizeDomain(""), "");
  assert.equal(normalizeDomain(null), "");
});

test("customDomains vacíos o con valores vacíos no rompen nada", () => {
  const emptySet = buildAllowedOriginsSet({ appOrigin: "https://a.com", allowedOriginsEnv: "", customDomains: [null, "", undefined] });
  assert.equal(isOriginAllowed("https://a.com", emptySet), true);
  assert.equal(emptySet.size, 1);
});
