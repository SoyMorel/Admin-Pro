import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as lib from "../scripts/lib/dates.mjs";

// El mismo bloque vive en app.js (navegador) y en scripts/lib/dates.mjs
// (servidor). Se extrae el de app.js y se evalúa aparte para correr los
// mismos casos contra las dos copias.
const START = "// <fechas-zona-horaria>",
  END = "// </fechas-zona-horaria>";
const extractBlock = (file) => {
  const src = fs.readFileSync(new URL(file, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const from = src.indexOf(START),
    to = src.indexOf(END);
  assert.ok(from >= 0 && to > from, `no se encontró el bloque de fechas en ${file}`);
  return src.slice(from, to + END.length);
};
const appBlock = extractBlock("../app.js");
const app = new Function(
  `${appBlock}\nreturn { DEFAULT_TIMEZONE, dateKeyInTz, timeInTz, keyToDate, addDaysToKey, monthBoundsOfKey };`,
)();

test("el bloque de fechas de app.js es idéntico al de scripts/lib/dates.mjs", () => {
  assert.equal(appBlock, extractBlock("../scripts/lib/dates.mjs"));
});

const AR = "America/Argentina/Buenos_Aires";

for (const [name, impl] of [["servidor", lib], ["app.js", app]]) {
  test(`[${name}] 21:30 a 23:59 en Argentina sigue siendo el mismo día (en UTC ya es el siguiente)`, () => {
    for (const [utc, day, time] of [
      ["2026-10-21T00:30:00Z", "2026-10-20", "21:30"],
      ["2026-10-21T01:15:00Z", "2026-10-20", "22:15"],
      ["2026-10-21T02:59:00Z", "2026-10-20", "23:59"],
    ]) {
      assert.equal(impl.dateKeyInTz(new Date(utc), AR), day, utc);
      assert.equal(impl.timeInTz(new Date(utc), AR), time, utc);
    }
  });

  test(`[${name}] medianoche exacta en Argentina ya es el día nuevo, a las 00:00`, () => {
    const d = new Date("2026-10-21T03:00:00Z");
    assert.equal(impl.dateKeyInTz(d, AR), "2026-10-21");
    assert.equal(impl.timeInTz(d, AR), "00:00");
  });

  test(`[${name}] último día del mes a la noche: el mes del reporte no salta al siguiente`, () => {
    const lastNight = impl.dateKeyInTz(new Date("2026-11-01T02:30:00Z"), AR); // 31/10 23:30 AR
    assert.equal(lastNight, "2026-10-31");
    assert.deepEqual(impl.monthBoundsOfKey(lastNight), { from: "2026-10-01", to: "2026-10-31" });
    assert.deepEqual(impl.monthBoundsOfKey("2028-02-10"), { from: "2028-02-01", to: "2028-02-29" });
    assert.deepEqual(impl.monthBoundsOfKey("2026-12-31"), { from: "2026-12-01", to: "2026-12-31" });
  });

  test(`[${name}] un negocio en otra zona horaria usa la suya`, () => {
    const d = new Date("2026-10-20T22:30:00Z");
    assert.equal(impl.dateKeyInTz(d, AR), "2026-10-20"); // 19:30 en Argentina
    assert.equal(impl.dateKeyInTz(d, "Europe/Madrid"), "2026-10-21"); // 00:30 en Madrid
    assert.equal(impl.timeInTz(d, "Europe/Madrid"), "00:30");
    assert.equal(impl.dateKeyInTz(d, "America/Mexico_City"), "2026-10-20"); // 16:30
  });

  test(`[${name}] zona vacía o inválida cae a Argentina en vez de romper`, () => {
    const d = new Date("2026-10-21T01:00:00Z");
    assert.equal(impl.dateKeyInTz(d, undefined), "2026-10-20");
    assert.equal(impl.dateKeyInTz(d, "Marte/Olympus"), "2026-10-20");
  });

  test(`[${name}] sumar días cruza meses y años sin depender del reloj local`, () => {
    assert.equal(impl.addDaysToKey("2026-12-31", 1), "2027-01-01");
    assert.equal(impl.addDaysToKey("2026-03-01", -1), "2026-02-28");
    assert.equal(impl.addDaysToKey("2026-10-20", 90), "2027-01-18");
    assert.equal(impl.keyToDate("2026-10-20").getUTCDay(), 2); // martes
  });
}
