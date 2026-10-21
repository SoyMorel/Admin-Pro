import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildBillingUpdate, isValidDateKey } from "../scripts/lib/billing.mjs";

test("fechas: solo AAAA-MM-DD que existan de verdad", () => {
  assert.equal(isValidDateKey("2026-12-01"), true);
  assert.equal(isValidDateKey("2028-02-29"), true);
  for (const bad of ["2026-02-30", "2026-13-01", "01/12/2026", "2026-12-1", "", undefined]) {
    assert.equal(isValidDateKey(bad), false, String(bad));
  }
});

test("alta mensual con fecha, y vitalicio sin fecha", () => {
  assert.deepEqual(buildBillingUpdate({ plan: "mensual", paidUntil: "2026-12-01" }).values, {
    plan: "mensual",
    paid_until: "2026-12-01",
  });
  assert.deepEqual(buildBillingUpdate({ plan: "vitalicio" }).values, { plan: "vitalicio" });
});

test("rechaza plan 'prueba', estado inventado y mensual sin fecha", () => {
  assert.match(buildBillingUpdate({ plan: "prueba" }).error, /mensual o vitalicio/);
  assert.match(buildBillingUpdate({ status: "pausado" }, { plan: "vitalicio" }).error, /activo o suspendido/);
  assert.match(buildBillingUpdate({ plan: "mensual" }).error, /--paid-until/);
  assert.match(buildBillingUpdate({}).error, /nada para cambiar/);
});

test("set-plan: renovar solo la fecha, o suspender, usando la fila actual", () => {
  const current = { plan: "mensual", paid_until: "2026-11-01", status: "activo" };
  assert.deepEqual(buildBillingUpdate({ paidUntil: "2026-12-01" }, current).values, { paid_until: "2026-12-01" });
  assert.deepEqual(buildBillingUpdate({ status: "suspendido" }, current).values, { status: "suspendido" });
  assert.match(buildBillingUpdate({ status: "activo" }, { plan: "mensual", paid_until: null }).error, /--paid-until/);
});

// billingNoticeText vive en admin.js (navegador, panel): se extrae y se
// evalúa aparte, con un fmtDate equivalente al de app.js.
const appSrc = fs.readFileSync(new URL("../admin.js", import.meta.url), "utf8");
const fnSrc = appSrc.slice(appSrc.indexOf("function billingNoticeText(b)"), appSrc.indexOf("async function renderBillingNotice"));
const billingNoticeText = new Function(
  `const fmtDate = (k) => k.split("-").reverse().join("/");\n${fnSrc}\nreturn billingNoticeText;`,
)();
const mensual = (days_left, extra = {}) => ({
  is_current: days_left >= -3,
  plan: "mensual",
  status: "activo",
  paid_until: "2026-11-15",
  days_left,
  grace_days: 3,
  ...extra,
});

test("aviso: nada si faltan más de 7 días, o si es vitalicio", () => {
  assert.equal(billingNoticeText(mensual(8)), null);
  assert.equal(billingNoticeText({ is_current: true, plan: "vitalicio", status: "activo", paid_until: null, days_left: null, grace_days: 3 }), null);
  assert.equal(billingNoticeText(undefined), null);
});

test("aviso: cuenta regresiva de 7 días a hoy", () => {
  assert.match(billingNoticeText(mensual(7)).text, /se renueva el 15\/11\/2026: quedan 7 días/);
  assert.match(billingNoticeText(mensual(3)).text, /quedan 3 días/);
  assert.match(billingNoticeText(mensual(1)).text, /vence mañana \(15\/11\/2026\)/);
  assert.match(billingNoticeText(mensual(0)).text, /vence hoy/);
  for (const d of [7, 3, 1, 0]) assert.equal(billingNoticeText(mensual(d)).danger, false);
});

test("aviso: período de gracia de 3 días, el último en rojo", () => {
  assert.match(billingNoticeText(mensual(-1)).text, /venció el 15\/11\/2026 .*2 días más/);
  assert.match(billingNoticeText(mensual(-2)).text, /hasta mañana/);
  const last = billingNoticeText(mensual(-3));
  assert.match(last.text, /último día del período de gracia/);
  assert.equal(last.danger, true);
});

test("aviso: cortado por falta de pago, o suspendido a mano (aunque sea vitalicio)", () => {
  const cut = billingNoticeText(mensual(-4));
  assert.match(cut.text, /en pausa porque venció el plan/);
  assert.equal(cut.danger, true);
  const suspended = billingNoticeText({ is_current: false, plan: "vitalicio", status: "suspendido", paid_until: null, days_left: null, grace_days: 3 });
  assert.match(suspended.text, /suspendida/);
});
