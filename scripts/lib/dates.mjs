// Fechas en la zona horaria de cada negocio (Tarea B2).
//
// El bloque entre los marcadores es una COPIA IDÉNTICA del que vive en
// app.js: el navegador no puede importar este archivo (app.js es un
// script clásico, y las custom-pages/ lo cargan tal cual), así que por
// ahora hay dos copias. tests/dates.test.mjs verifica que el texto de
// las dos sea exactamente el mismo y corre los mismos casos contra
// ambas — si alguien edita una sola, el test falla.

// <fechas-zona-horaria>
// "Hoy" y "ahora" en la zona horaria del negocio, no en UTC: con
// toISOString(), entre las 21:00 y las 23:59 de Argentina ya era "mañana".
// Las fechas siguen guardándose como 'YYYY-MM-DD' (un día de calendario,
// sin hora); para hacer cuentas con ellas (sumar días, armar la semana)
// se usa el mediodía UTC de ese día, que es el mismo día de calendario en
// cualquier zona entre UTC-11 y UTC+11 — así esas cuentas no dependen del
// reloj de la computadora de quien mira.
const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires";
const tzFormatters = new Map();
function tzFormatter(tz) {
  let f = tzFormatters.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      });
    } catch {
      // Zona inválida guardada en la base: se usa la default en vez de romper.
      f = tzFormatter(DEFAULT_TIMEZONE);
    }
    tzFormatters.set(tz, f);
  }
  return f;
}
function partsInTz(date, tz) {
  const p = {};
  for (const { type, value } of tzFormatter(tz || DEFAULT_TIMEZONE).formatToParts(date)) p[type] = value;
  return p;
}
function dateKeyInTz(date, tz) {
  const p = partsInTz(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}
function timeInTz(date, tz) {
  const p = partsInTz(date, tz);
  return `${p.hour}:${p.minute}`;
}
function keyToDate(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
function addDaysToKey(key, n) {
  const d = keyToDate(key);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function monthBoundsOfKey(key) {
  const [y, m] = key.split("-").map(Number);
  return { from: `${key.slice(0, 7)}-01`, to: new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10) };
}
// </fechas-zona-horaria>

export { DEFAULT_TIMEZONE, dateKeyInTz, timeInTz, keyToDate, addDaysToKey, monthBoundsOfKey };
