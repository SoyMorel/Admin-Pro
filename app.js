/* ================================================================
  ACCESO A DATOS
  Todo lo que antes vivía en localStorage (turnos, servicios, equipo,
  etc.) ahora vive en Supabase Postgres, así lo ve cualquiera que entre
  al panel, no solo el navegador de quien lo cargó. supabaseClient se
  arma con las credenciales públicas de abajo — es la MISMA conexión que
  usa el login, y la misma para todos los negocios (un solo proyecto).
================================================================ */

// Credenciales PÚBLICAS de Supabase (la clave "publishable" es la que
// cualquier visitante ve; los datos los protegen las reglas de la base).
// Antes vivían en un <script> dentro de index.html: con el CSP estricto
// (B4d) no puede haber scripts escritos dentro del HTML, así que van acá.
// Una página que defina su propio window.SUPABASE_CONFIG antes, la conserva.
window.SUPABASE_CONFIG = window.SUPABASE_CONFIG || {
  url: "https://lzjezebbvzbdrmtgmphk.supabase.co",
  key: "sb_publishable_WBEVzfG8Xjlvkyp8ehjNDA_ytYA1iDk",
};

/* ---------- Delegación central de eventos (B4d) ----------
   En vez de onclick="..." escrito en cada botón (que un CSP estricto
   bloquea, porque no distingue el nuestro de uno inyectado), cada elemento
   dice qué hacer con atributos de datos:
     data-click="nombreDeFuncion"  (también data-change, data-input, data-keydown)
     data-args='["un id", 3]'      argumentos en JSON. Valores especiales:
                                   "$el" = el elemento, "$value" = su .value,
                                   "$checked" = su .checked, "$event" = el evento
     data-prevent / data-stop      preventDefault() / stopPropagation()
     data-key="Enter"              (data-keydown) solo con esa tecla
   Un solo listener por tipo de evento en document recorre del elemento
   tocado hacia afuera, igual que el burbujeo de los onclick de antes.
   Solo llama a funciones propias del sitio: nada nativo del navegador
   (eval, alert, fetch...) aunque alguien lograra inyectar un
   data-click="eval". */
function resolveEventArg(arg, el, event) {
  if (arg === "$el") return el;
  if (arg === "$value") return el.value;
  if (arg === "$checked") return el.checked;
  if (arg === "$event") return event;
  return arg;
}
for (const type of ["click", "change", "input", "keydown"]) {
  document.addEventListener(type, (event) => {
    let el = event.target.closest?.(`[data-${type}]`);
    while (el) {
      const ds = el.dataset;
      if (type === "keydown" && ds.key && event.key !== ds.key) break;
      if ("prevent" in ds) event.preventDefault();
      const name = ds[type];
      const fn = name ? window[name] : null;
      if (name && (typeof fn !== "function" || /\[native code\]/.test(Function.prototype.toString.call(fn)))) {
        console.error(`data-${type}: "${name}" no es una función del sitio`);
      } else if (fn) {
        let args = [];
        try {
          args = ds.args ? JSON.parse(ds.args).map((a) => resolveEventArg(a, el, event)) : [];
        } catch {
          console.error(`data-args inválido en data-${type}="${name}"`);
          break;
        }
        fn.apply(el, args);
      }
      if ("stop" in ds) {
        event.stopPropagation();
        break;
      }
      el = el.parentElement?.closest(`[data-${type}]`);
    }
  });
}

let supabaseClient = null;
const initSupabase = () => {
  if (!window.SUPABASE_CONFIG?.url || !window.SUPABASE_CONFIG?.key) {
    console.error("Faltan credenciales de Supabase en window.SUPABASE_CONFIG — nada va a funcionar.");
    return;
  }
  const { createClient } = window.supabase;
  supabaseClient = createClient(window.SUPABASE_CONFIG.url, window.SUPABASE_CONFIG.key);
  // supabase-js renueva el access_token solo, en segundo plano, antes de
  // que venza (dura 1 hora por defecto) — sin este listener,
  // window.supabaseToken quedaba fijo en el valor del login inicial para
  // siempre, y las llamadas a server.js (listar/crear/editar/borrar
  // usuarios) empezaban a fallar con "Token inválido" pasado ese rato,
  // aunque la sesión real siguiera activa y válida.
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    window.supabaseToken = session?.access_token || null;
    window.supabaseUser = session?.user || null;
  });
};

// Caché en memoria, solo por la duración de una "pasada" de render (una
// pestaña admin abierta, o una carga del sitio público) — se vacía entera
// al entrar a una pestaña (setAdminTab) o al renderizar el público
// (renderPublic), así nunca sobrevive a una navegación. Existe únicamente
// para evitar pedir la misma tabla varias veces DENTRO de esa pasada (ej:
// abrir "Barberos" hoy dispara 5 lecturas seguidas de team) — no cambia
// cuándo se refresca el dato: cada escritura (sbInsert/Update/Delete/Sync)
// invalida al toque la tabla que tocó, y cada navegación arranca de cero.
let pageCache = new Map();
function clearPageCache() {
  pageCache.clear();
}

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
// Zona del negocio que muestra/administra esta pestaña — la carga getConfig().
let businessTimezone = DEFAULT_TIMEZONE;
function todayKey() {
  return dateKeyInTz(new Date(), businessTimezone);
}
function nowTimeKey() {
  return timeInTz(new Date(), businessTimezone);
}

// Multi-tenant: qué negocio está mostrando/administrando esta pestaña.
// En el sitio público se resuelve por el primer segmento de la URL (el
// "slug" del negocio, ej. tuapp.com/barberia1); en el panel admin, por el
// business_id de la cuenta logueada (ver applySessionAndEnter) — nunca
// por la URL ahí, para que no dependa de cómo llegó a /admin.
// "" (raíz, sin slug) resuelve al negocio migrado en la Task 1
// (slug 'negocio-1'), así el negocio que ya existía sigue andando en la
// misma URL que usa hoy, sin pedirle nada nuevo a nadie.
let currentBusinessId = null;
// Primero mira si el dominio actual es un dominio propio ya conectado
// (Decisión 7 del spec: businesses.custom_domain, conectado a mano por
// el operador) — si no hay coincidencia (el caso normal hoy, con 0
// dominios propios conectados todavía), cae a resolver por el slug en la
// ruta, igual que antes.
// Caché genérica en localStorage (a diferencia de pageCache, esta
// sobrevive a un F5 y a cerrar la pestaña). Pensada para datos que casi
// no cambian dentro de la ventana de tiempo dada — nunca para nada que
// dependa de una sesión de usuario. Cualquier error de acceso (modo
// privado, storage lleno, etc.) se ignora y cae al comportamiento normal
// sin caché, nunca rompe la carga de la página por esto.
function readLocalCache(key, maxAgeMs) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { value, ts } = JSON.parse(raw);
    if (Date.now() - ts > maxAgeMs) return null;
    return value;
  } catch {
    return null;
  }
}
function writeLocalCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify({ value, ts: Date.now() }));
  } catch {}
}
// Qué negocio es (dominio propio o slug) prácticamente nunca cambia una
// vez armado, así que se cachea con una ventana larga (24hs) — la 2da
// visita, y cualquier navegación entre pestañas del mismo negocio, no
// vuelve a pagar esta ida y vuelta a Supabase para nada.
const BUSINESS_ID_CACHE_MS = 24 * 60 * 60 * 1000;
// La RPC que resuelve la barbería por slug/dominio ya trae todas sus
// columnas públicas: se guardan acá para que el primer getConfig() no
// vuelva a pedirlas (B3c: un viaje menos antes de poder mostrar la foto
// principal). Se usa una sola vez.
let prefetchedBusinessRow = null;
// "¿Está al día?" ya respondido por el servidor (B5b), usado una vez.
let prefetchedIsCurrent = null;
// La Edge Function (netlify/edge-functions/business-html.js) deja los datos
// públicos del negocio en <script type="application/json"
// id="initial-business">: con eso no hace falta preguntarle nada a
// Supabase para arrancar (B5b). Solo se usa si es el negocio de esta URL.
function readInitialBusiness(slug) {
  const el = document.getElementById("initial-business");
  if (!el) return null;
  el.remove();
  try {
    const biz = JSON.parse(el.textContent);
    const host = window.location.hostname.replace(/^www\./, "");
    return biz?.id && (biz.slug === slug || biz.custom_domain === host) ? biz : null;
  } catch {
    return null;
  }
}
async function resolveBusinessFromUrl() {
  const segment = window.location.pathname.split("/").filter(Boolean)[0];
  const slug = segment || "negocio-1";
  const cacheKey = "sr_business_id:" + window.location.hostname + "|" + slug;
  const initial = readInitialBusiness(slug);
  if (initial) {
    currentBusinessId = initial.id;
    prefetchedIsCurrent = typeof initial.is_current === "boolean" ? initial.is_current : null;
    delete initial.is_current;
    prefetchedBusinessRow = initial;
    writeLocalCache(cacheKey, initial.id);
    return true;
  }
  const cached = readLocalCache(cacheKey, BUSINESS_ID_CACHE_MS);
  if (cached) {
    currentBusinessId = cached;
    return true;
  }
  // Antes esto era secuencial (primero dominio propio, recién si no había
  // match preguntaba por el slug) — dos idas y vuelta una atrás de la
  // otra. Hoy casi ningún negocio tiene dominio propio conectado, así que
  // esa 1ra consulta case siempre "pierde tiempo" antes de llegar a la
  // que realmente importa. Pedir las dos en paralelo tarda lo mismo que
  // la más lenta de las dos, en vez de la suma de ambas.
  // Por funciones RPC y no leyendo la tabla (B4b caso 3, migración 0043):
  // devuelven UNA barbería conocida por su dominio o slug, así nadie puede
  // listar todas las barberías de la plataforma con la clave pública.
  const [domainResult, slugResult] = await Promise.all([
    supabaseClient.rpc("get_business_by_domain", { p_domain: window.location.hostname }).maybeSingle(),
    supabaseClient.rpc("get_business_by_slug", { p_slug: slug }).maybeSingle(),
  ]);
  if (domainResult.error) {
    console.error("Error buscando negocio por dominio propio:", domainResult.error.message);
  }
  const resolvedId = domainResult.data?.id || slugResult.data?.id;
  if (!resolvedId) {
    console.error("No se encontró el negocio para el slug:", slug, slugResult.error?.message);
    return false;
  }
  currentBusinessId = resolvedId;
  prefetchedBusinessRow = domainResult.data?.id ? domainResult.data : slugResult.data;
  writeLocalCache(cacheKey, resolvedId);
  return true;
}

/* ---------- Helpers genéricos de lectura/escritura ----------
   Todo el resto del archivo pasa por estas funciones en vez de llamar a
   supabaseClient.from(...) directamente — así el manejo de errores (y el
   toast que avisa si algo falla) vive en un solo lugar. */
function sbList(table, orderBy = "created_at") {
  if (pageCache.has(table)) return pageCache.get(table);
  // Guarda la PROMESA en la caché, no el resultado ya resuelto: dentro de
  // una misma pestaña, varias funciones piden la misma tabla una atrás de
  // otra sin esperarse entre sí (ej: renderBarberosTab), así que todas
  // llegan acá antes de que la primera termine. Cachear el resultado recién
  // al final no evita eso — cachear la promesa sí, porque la 2da/3ra/4ta
  // llamada la encuentran ya guardada y esperan esa misma, en vez de
  // disparar cada una su propio pedido a Supabase.
  const promise = supabaseClient
    .from(table)
    .select("*")
    .eq("business_id", currentBusinessId)
    .order(orderBy)
    .then(({ data, error }) => {
      if (error) {
        console.error(`Error leyendo ${table}:`, error.message);
        toast("No se pudieron cargar los datos");
        pageCache.delete(table);
        return [];
      }
      return data;
    });
  pageCache.set(table, promise);
  return promise;
}

/* ---------- Una función por dominio: lee de Supabase y adapta las
   columnas (snake_case) a los nombres que ya usa el resto del código
   (camelCase). Si agregás una columna nueva a una tabla, el mapeo va acá. */
const getConfig = () => {
  // Clave por negocio (no una clave fija como antes): pageCache igual se
  // vacía entera en cada navegación (setAdminTab/renderPublic), así que
  // esto solo importa si dos negocios comparten una misma pasada — no
  // pasa hoy, pero es más prolijo que asumirlo.
  const cacheKey = "businesses:" + currentBusinessId;
  if (pageCache.has(cacheKey)) return pageCache.get(cacheKey);
  // Misma razón que sbList: cachea la promesa, no el resultado, para que
  // llamadas simultáneas (sin await entre ellas) compartan el mismo pedido.
  // Por RPC (B4b caso 3): solo las columnas públicas — el mismo dato sirve
  // para el sitio y para el formulario del panel, que no edita nada más.
  const rowRequest =
    prefetchedBusinessRow?.id === currentBusinessId
      ? Promise.resolve({ data: prefetchedBusinessRow, error: null })
      : supabaseClient.rpc("get_business_public", { p_id: currentBusinessId }).single();
  prefetchedBusinessRow = null;
  const promise = rowRequest.then(({ data, error }) => {
    if (error) {
      console.error("Error leyendo businesses:", error.message);
      pageCache.delete(cacheKey);
      return {};
    }
    // La agenda arrancó en "hoy" con la zona default — si el negocio usa
    // otra, se recalcula una sola vez con la suya.
    if (data.timezone && data.timezone !== businessTimezone) {
      businessTimezone = data.timezone;
      agendaDate = keyToDate(todayKey());
    }
    return {
      name: data.name, slug: data.slug, whatsapp: data.whatsapp, heroTitle: data.hero_title, heroDesc: data.hero_desc,
      openHour: data.open_hour, closeHour: data.close_hour,
      address: data.address, scheduleText: data.schedule_text, gallery: data.gallery || [],
      themeColor: data.theme_color, logoUrl: data.logo_url, themeFont: data.theme_font,
      instagramUrl: data.instagram_url, facebookUrl: data.facebook_url, tiktokUrl: data.tiktok_url,
    };
  });
  pageCache.set(cacheKey, promise);
  return promise;
};

const getServices = () => sbList("services");

// Disponibilidad pública sin PII (ver migración 0025) — la usa
// getAvailableSlots() para que un visitante anónimo también vea la
// agenda real, no solo staff logueado. Antes consultaba directo la vista
// bookings_availability con un .eq("business_id", ...) del lado del
// cliente — cualquiera podía omitir ese filtro y leer la agenda de
// cualquier otro negocio, porque una vista no tiene RLS propia. Ahora el
// negocio a consultar es un parámetro obligatorio de la función del
// lado del servidor, no algo que el cliente pueda decidir omitir.
const getBookingsAvailability = async (date) => {
  const { data, error } = await supabaseClient.rpc("get_bookings_availability", {
    p_business_id: currentBusinessId,
    p_date: date,
  });
  if (error) {
    console.error("Error leyendo disponibilidad:", error.message);
    return [];
  }
  return data;
};

// B4b caso 1: la comisión de cada barbero es un dato interno del negocio.
// getTeam() (sitio público y la mayoría del panel) lee la vista team_public
// (sin commission_rate; migración 0040); solo la pantalla de comisiones lee
// la tabla team, que con la migración 0041 solo deja ver el equipo propio.
const getTeam = () => sbList("team_public");
// Los "profesionales" para elegir al reservar/filtrar son los nombres del
// Equipo (Landing) — es la única lista de quién trabaja acá, no hay una
// segunda lista de texto por separado.
const getProfessionalNames = async () => (await getTeam()).map((t) => t.name);
// Qué barberos pueden atender un servicio dado (por id, team.service_ids).
// Sin ningún tag de servicio elegido, el barbero queda calificado para
// TODOS los servicios — así nadie que no configuró esto queda afuera de
// la reserva.
async function getQualifiedProfessionalNames(serviceId) {
  const team = await getTeam();
  return team
    .filter((t) => !t.service_ids?.length || t.service_ids.includes(serviceId))
    .map((t) => t.name);
}
// "Corte + Barba + Color" — lo que se muestra en la ficha pública del
// barbero y en su tarjeta del admin, calculado a partir de los mismos tags
// (team.service_ids) que filtran para qué servicios aparece disponible.
function formatBarberServices(teamMember, services) {
  return (teamMember.service_ids || [])
    .map((id) => services.find((s) => s.id === id)?.title)
    .filter(Boolean)
    .join(" / ");
}

// Horario semanal por barbero (0=domingo … 6=sábado, igual que Date#getDay).
// Un barbero SIN ninguna fila acá usa el horario general del local todos los
// días (ver getAvailableSlots) — así nadie se rompe por no cargar el dato.
const mapTeamSchedule = (r) => ({ id: r.id, teamId: r.team_id, weekday: r.weekday, startTime: r.start_time, endTime: r.end_time });
const getTeamSchedules = async () => (await sbList("team_schedules")).map(mapTeamSchedule);

// Días puntuales en que el local no abre (feriados, vacaciones) — distinto
// del horario semanal recurrente. Ver getAvailableSlots.
const mapShopClosure = (r) => ({ id: r.id, date: r.date, reason: r.reason });
const getShopClosures = async () => (await sbList("shop_closures")).map(mapShopClosure);

// Ausencia puntual de un barbero (falta un día concreto) — distinta de su
// horario semanal recurrente (team_schedules). Ver getAvailableSlots.
const mapTeamAbsence = (r) => ({ id: r.id, teamId: r.team_id, date: r.date, reason: r.reason });
const getTeamAbsences = async () => (await sbList("team_absences")).map(mapTeamAbsence);

const getPortfolio = () => sbList("portfolio");
const getTestimonials = () => sbList("testimonials");
// B4b caso 2: el sitio público no necesita el stock exacto ni el umbral de
// "poco stock" (datos internos) — solo si hay o no. Lee la vista
// products_public (migración 0040: in_stock en vez de la cantidad).
const getPublicProducts = async () =>
  (await sbList("products_public")).map((r) => ({
    id: r.id, name: r.name, price: r.price, image: r.image, inStock: r.in_stock !== false,
  }));

const getFaqRaw = () => sbList("faq");
const getFaq = async () => (await getFaqRaw()).map((r) => ({ id: r.id, q: r.question, a: r.answer }));
const escapeHtml = (str) =>
  String(str ?? "").replace(
    /[&<>"']/g,
    (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        m
      ],
  );
// URL de una imagen o un link que cargó el negocio (B4a): solo https:, y
// sin comillas, espacios, paréntesis, "<>", backslash ni backtick — una URL
// legítima de Storage o de una red social nunca los tiene, y son justo los
// que permitirían salirse del atributo src/href o del url('...') donde se
// inserta. Cualquier otra cosa (javascript:, data:, http:) devuelve "". El
// único data: aceptado es el placeholder propio de foto rota.
function safeUrl(url) {
  const str = String(url ?? "").trim();
  if (str === BROKEN_IMG_PLACEHOLDER) return str;
  if (!/^https:\/\//i.test(str) || /[\s"'()<>\\`]/.test(str)) return "";
  try {
    return new URL(str).protocol === "https:" ? str : "";
  } catch {
    return "";
  }
}
// Para interpolar dentro de src="..." / href="..." / url('...') en un template.
const safeImg = (url) => escapeHtml(safeUrl(url));
// Título del inicio: el negocio puede usar <em> (la palabra en cursiva de
// color), <strong> y <br>. Todo lo demás se escapa y se ve como texto (B4a:
// antes se insertaba el HTML tal cual).
function safeInlineHtml(str) {
  return escapeHtml(str).replace(/&lt;(\/?)(em|strong|br)\s*\/?&gt;/gi, (_, slash, tag) => `<${slash}${tag.toLowerCase()}>`);
}
// Foto rota en cualquier <img> del sitio (se borró del bucket de
// Storage, la URL quedó inválida, etc.) — sin esto el navegador muestra
// su ícono nativo de "imagen rota" a tamaño real, que en una tarjeta con
// alto fijo (catálogo/equipo/portfolio) se ve mal aunque no llegue a
// descuadrar el layout (los contenedores ya tienen alto fijo propio). Un
// solo listener en la fase de captura (el evento "error" de <img> no
// burbujea, así que delegarlo normal no alcanza) cubre TODAS las
// imágenes del sitio — presentes y las que se agreguen después — sin
// tener que escribir onerror="" a mano en cada plantilla.
const BROKEN_IMG_PLACEHOLDER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23232323'/%3E%3Ccircle cx='38' cy='36' r='7' fill='%233a3a3a'/%3E%3Cpath d='M22 72 L42 46 L56 62 L68 44 L80 72 Z' fill='%233a3a3a'/%3E%3C/svg%3E";
document.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (img.tagName !== "IMG" || img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = "true";
    img.src = BROKEN_IMG_PLACEHOLDER;
    img.style.objectFit = "contain";
  },
  true,
);

// ================================================================
// SCROLL REVEAL (landing pública) — elementos con [data-reveal] entran
// suave la primera vez que asoman en pantalla (nunca se repite al
// scrollear de un lado a otro, una sola entrada por elemento, más
// prolijo que un parpadeo constante). El estilo visual de cada variante
// (fade de texto, o "tarjeta" con desplazamiento + pop) vive en el CSS
// — acá solo se decide CUÁNDO agregar la clase .revealed.
//
// Como casi todo el contenido de la landing se arma con innerHTML en
// funciones que corren en paralelo (ver renderPublic), en vez de tener
// que enganchar esto a mano en cada una, un MutationObserver sobre
// #public-view agarra cualquier [data-reveal] que aparezca en el DOM,
// sea cuando sea, y lo pone en observación solo.
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("revealed");
      revealObserver.unobserve(entry.target);
    });
  },
  { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
);
function observeReveal(el) {
  // Quien pidió esto pidió explícitamente animaciones controladas — a
  // alguien con prefers-reduced-motion activado (mareos/migrañas con
  // movimiento en pantalla) se le respeta directo mostrando todo ya
  // revelado, sin pasar ni un frame por el observer.
  if (prefersReducedMotion) {
    el.classList.add("revealed");
    return;
  }
  revealObserver.observe(el);
}
// Carga diferida propia de las fotos del sitio público (B3c). El
// loading="lazy" del navegador es muy generoso en celular (adelanta lo que
// esté a ~2500px), así que igual se bajaban de entrada casi todas las fotos
// (3,7 MB medidos). Acá cada foto se baja recién a ~300px de aparecer: las
// imágenes se arman con data-src (o data-bg para un fondo) y esto les pone
// la URL real. Sin IntersectionObserver (navegador muy viejo), se cargan ya.
const lazyImageObserver =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            loadLazyImage(entry.target);
            lazyImageObserver.unobserve(entry.target);
          });
        },
        { rootMargin: "300px 0px" },
      )
    : null;
function loadLazyImage(el) {
  if (el.dataset.src) {
    el.src = el.dataset.src;
    delete el.dataset.src;
  }
  if (el.dataset.bg) {
    el.style.backgroundImage = el.dataset.bg;
    delete el.dataset.bg;
  }
}
function observeLazyImage(el) {
  if (lazyImageObserver) lazyImageObserver.observe(el);
  else loadLazyImage(el);
}
new MutationObserver((mutations) => {
  mutations.forEach((m) => {
    m.addedNodes.forEach((node) => {
      if (node.nodeType !== 1) return;
      if (node.matches?.("[data-reveal]")) observeReveal(node);
      node.querySelectorAll?.("[data-reveal]:not(.revealed)").forEach(observeReveal);
      if (node.matches?.("[data-src], [data-bg]")) observeLazyImage(node);
      node.querySelectorAll?.("[data-src], [data-bg]").forEach(observeLazyImage);
    });
  });
}).observe(document.getElementById("public-view"), { childList: true, subtree: true });
// Los 7 <div class="section-head"> son HTML estático (ya están en la
// página desde el primer momento, un MutationObserver nunca los ve
// "aparecer") — se observan una vez acá, a mano.
document.querySelectorAll("#public-view [data-reveal]").forEach(observeReveal);
// Delay creciente entre tarjetas de una misma grilla (servicios, equipo,
// portfolio, etc.) para que entren en cascada, una atrás de otra, en vez
// de las 8 a la vez — tope en 6 items para que una grilla larga no
// tarde una eternidad en terminar de aparecer.
const staggerDelay = (i) => `transition-delay:${Math.min(i, 6) * 70}ms`;
// Las fechas se guardan en la base como YYYY-MM-DD (formato ISO, el que
// entienden los <input type="date">) — para mostrarlas en pantalla se
// convierten a DD/MM/AAAA. Si no matchea ese patrón (fechas vacías, el
// placeholder "-" de clientes sin visitas, etc.) se devuelve tal cual,
// sin romper nada.
const fmtDate = (isoDate) =>
  /^\d{4}-\d{2}-\d{2}$/.test(isoDate || "")
    ? isoDate.split("-").reverse().join("/")
    : isoDate || "";
const fmtPrice = (n) => "$" + Number(n).toLocaleString("es-AR");
// wa.me necesita el número completo en formato internacional. Los
// números guardados (el whatsapp del negocio, o el teléfono que un
// cliente tipeó al reservar) vienen sueltos — a veces con el 0 de larga
// distancia, casi nunca con el 54 de Argentina, y wa.me exige además el
// 9 de celular justo después del 54 (si falta, el link no abre ningún
// chat). Asume Argentina — si el día de mañana hay negocios de otro
// país, esto necesita un campo de código de país por negocio.
const sanitizePhoneForWhatsApp = (raw) => {
  let digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("549")) return digits;
  if (digits.startsWith("54")) return "549" + digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return "549" + digits;
};

/* ---------- Demo público: vista previa del mensaje de WhatsApp ----------
   En el negocio demo ningún botón abre WhatsApp: se abre una ventana con
   el chat de ejemplo, el mensaje tal como le llegaría al negocio (o al
   cliente, desde el panel). No se manda nada. En cualquier otro negocio
   todo sigue igual (demoWhatsApp queda en null).
   - Sitio público: modo prueba del deploy demo. Lo activa la variable
     DEMO_MODE=true de ese sitio, que el build (o server.js en local) deja
     como <meta name="sr-demo-mode"> en el HTML (scripts/lib/demo-mode.mjs).
     Sin esa variable (la plantilla de clientes) no cambia nada.
     En modo prueba las reservas tampoco se guardan (confirmBooking) y al
     final se muestra la invitación de Matriz Lab (DEMO_CTA_URL).
   - Panel: lo decide la base con my_business_is_demo (renderDemoBar). */
const DEMO_MODE = document.querySelector('meta[name="sr-demo-mode"]')?.getAttribute("content") === "1";
// WhatsApp real de Matriz Lab: el único número real que muestra el demo.
const DEMO_CTA_URL = "https://wa.me/5491138678859";
const DEMO_CTA_TEXT = "Así de fácil le llegaría a tu negocio. ¿Lo querés para el tuyo?";
let demoWhatsApp = null; // { to: a quién le llega, toClient } solo en el demo
// toClient: los mensajes son para el cliente (panel), no para el negocio.
function setDemoWhatsApp(to, toClient = false) {
  demoWhatsApp = to ? { to, toClient } : null;
}
// Todos los botones de WhatsApp que se abren desde el código pasan por acá.
// to: a quién le llega (desde el panel, el nombre del cliente).
function openWhatsApp(url, to) {
  if (demoWhatsApp) return showDemoWhatsApp(url, to);
  window.open(url, "_blank");
}
// La ventana de las vistas previas del demo (WhatsApp y redes sociales).
function demoDialog() {
  let dialog = document.getElementById("demo-wa");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "demo-wa";
    dialog.className = "demo-wa";
    dialog.setAttribute("aria-labelledby", "demo-wa-title");
    // Tocar afuera de la ventana también la cierra.
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
    document.body.appendChild(dialog);
  }
  return dialog;
}
function showDemoWhatsApp(url, to) {
  let text = "";
  try {
    text = new URL(url).searchParams.get("text") || "";
  } catch {
    // Link raro: se muestra el mensaje genérico
  }
  const name = to || demoWhatsApp.to;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const hour = new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  // Como en WhatsApp: *texto* se ve en negrita.
  const body = escapeHtml(text || "Hola! (acá va lo que escribe la persona)").replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>");
  const toClient = !!to || demoWhatsApp.toClient;
  const dialog = demoDialog();
  dialog.innerHTML = `
    <p class="demo-wa-kicker">Demo · así funciona</p>
    <h2 class="demo-wa-title" id="demo-wa-title">${toClient ? "Así le llega el mensaje al cliente" : "Así le llega el mensaje a " + escapeHtml(name)}</h2>
    <div class="demo-wa-chat">
      <div class="demo-wa-bar"><span class="demo-wa-avatar" aria-hidden="true">${escapeHtml(initials)}</span>
        <span><span class="demo-wa-name">${escapeHtml(name)}</span><span class="demo-wa-status">WhatsApp</span></span></div>
      <div class="demo-wa-body"><p class="demo-wa-bubble" data-demo-text>${body}<span class="demo-wa-meta">${hour} ✓✓</span></p></div>
    </div>
    <p class="demo-wa-note">${toClient ? "En el sistema real, este botón abre WhatsApp con el mensaje para el cliente ya escrito." : "En el sistema real, este botón abre WhatsApp con el mensaje ya escrito: el cliente solo toca enviar."} En la demo no se manda nada.</p>
    ${DEMO_MODE && !toClient ? demoCtaHtml("btn btn-whatsapp btn-block demo-wa-cta") : ""}
    <form method="dialog"><button class="demo-wa-ok">Entendido</button></form>`;
  if (!dialog.open) dialog.showModal();
}
// Modo prueba: los botones de redes sociales no salen de la página.
function showDemoSocial(network) {
  const dialog = demoDialog();
  dialog.innerHTML = `
    <p class="demo-wa-kicker">Demo · así funciona</p>
    <h2 class="demo-wa-title" id="demo-wa-title">Este botón lleva a tus redes sociales</h2>
    <p class="demo-wa-note">En el sistema real, este botón abre el ${escapeHtml(network)} de tu negocio para que tus clientes te sigan. En la demo no sale de la página.</p>
    ${demoCtaHtml("btn btn-whatsapp btn-block demo-wa-cta", "¿Querés una web así para tu negocio?")}
    <form method="dialog"><button class="demo-wa-ok">Entendido</button></form>`;
  if (!dialog.open) dialog.showModal();
}
// Invitación final del modo prueba (texto + botón al WhatsApp de Matriz Lab).
// data-demo-cta: el único link de WhatsApp que el demo deja abrir.
function demoCtaHtml(btnClass, text = DEMO_CTA_TEXT) {
  return `<p class="demo-wa-note" data-demo-cta-text>${escapeHtml(text)}</p><a class="${btnClass}" data-demo-cta href="${DEMO_CTA_URL}" target="_blank" rel="noopener">Lo quiero para mi negocio</a>`;
}
// Los links de WhatsApp que están en la página (pie, barra de datos,
// productos, botón flotante) muestran la ventana en el demo, y las redes
// sociales en el modo prueba. auxclick: el clic con la rueda tampoco sale.
function interceptDemoLink(e) {
  if (!(e.target instanceof Element)) return;
  const social = DEMO_MODE ? e.target.closest("#social-links a") : null;
  if (social) {
    e.preventDefault();
    if (e.type === "click") showDemoSocial(social.getAttribute("aria-label") || "perfil");
    return;
  }
  if (!demoWhatsApp) return;
  const link = e.target.closest('a[href^="https://wa.me/"]');
  if (!link || link.hasAttribute("data-demo-cta")) return;
  e.preventDefault();
  if (e.type === "click") showDemoWhatsApp(link.href);
}
document.addEventListener("click", interceptDemoLink, true);
document.addEventListener("auxclick", interceptDemoLink, true);
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
// Saca el loader de pantalla completa apenas hay algo real para mostrar
// (sitio público listo, o login/panel admin visible). Llamarlo de más no
// hace nada raro: si ya no está en el DOM, no hace nada.
function hidePageLoader() {
  const el = document.getElementById("page-loader");
  if (!el || el.classList.contains("fade-out")) return;
  el.classList.add("fade-out");
  setTimeout(() => el.remove(), 450);
}
/* ================================================================
  VISTA PUBLICA
  Actualiza el sitio visible para clientes usando la configuración y
  los servicios almacenados.
================================================================ */
// Carrusel automático de fondo del Hero: crossfade entre todas las fotos
// de la galería cada 6s. clearInterval() primero por si renderPublic() se
// vuelve a llamar (ej: después de guardar contenido de la landing).
let heroCarouselTimer;
function startHeroCarousel(count) {
  clearInterval(heroCarouselTimer);
  if (count <= 1) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  let i = 0;
  // Las fotos 2, 3... se bajan de a una, la siguiente siempre un paso antes
  // de mostrarse (B3c). La 2da arranca cuando la página terminó de cargar,
  // para no competir con lo que se ve primero.
  const preload = (n) => {
    const img = document.querySelectorAll("#hero-gallery .gallery-main img")[n];
    if (img?.dataset.gallerySrc) {
      img.src = img.dataset.gallerySrc;
      delete img.dataset.gallerySrc;
    }
  };
  if (document.readyState === "complete") preload(1);
  else window.addEventListener("load", () => preload(1), { once: true });
  heroCarouselTimer = setInterval(() => {
    const imgs = document.querySelectorAll("#hero-gallery .gallery-main img");
    if (!imgs.length) return;
    preload((i + 1) % imgs.length);
    imgs[i].classList.remove("active");
    i = (i + 1) % imgs.length;
    imgs[i].classList.add("active");
    preload((i + 1) % imgs.length);
  }, 6000);
}
// Tema por negocio: 3 valores guardados en businesses (Task 1/5), leídos
// una vez al cargar el sitio público. themeColor pisa el dorado de
// --gold en tiempo de ejecución (todo el CSS que ya usa var(--gold) se
// re-pinta solo, sin tocar una sola regla). themeFont es uno de un set
// preset (no cualquier fuente arbitraria) — si no coincide con ninguna
// opción conocida, se ignora y queda la tipografía de fábrica (Jost).
const THEME_FONTS = {
  default: null,
  poppins: "'Poppins', sans-serif",
  merriweather: "'Merriweather', serif",
};
// URL de Google Fonts por preset — solo Jost/Playfair Display van fijas
// en el <head> (las usa cualquier negocio); estas dos son opcionales, así
// que se inyectan recién cuando un negocio puntual las elige, en vez de
// pagar el peso de las 4 familias en todas las visitas.
const THEME_FONT_URLS = {
  poppins: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&display=swap",
  merriweather: "https://fonts.googleapis.com/css2?family=Merriweather:wght@400;700&display=swap",
};
const loadedThemeFonts = new Set();
function loadThemeFont(key) {
  if (!THEME_FONT_URLS[key] || loadedThemeFonts.has(key)) return;
  loadedThemeFonts.add(key);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = THEME_FONT_URLS[key];
  document.head.appendChild(link);
}
function applyBusinessTheme(cfg) {
  const root = document.documentElement.style;
  if (/^#[0-9a-f]{6}$/i.test(cfg.themeColor || "")) {
    root.setProperty("--gold", cfg.themeColor);
    root.setProperty("--gold-soft", cfg.themeColor + "24");
  }
  const fontFamily = Object.hasOwn(THEME_FONTS, cfg.themeFont || "") ? THEME_FONTS[cfg.themeFont] : null;
  if (fontFamily) {
    loadThemeFont(cfg.themeFont);
    root.setProperty("--font-body", fontFamily);
  }
}
// Arma el contenido de la marca del nav público (logo y/o nombre) según
// lo que el negocio tenga cargado — antes esto vivía repartido en dos
// lugares (acá reemplazaba el punto por el logo si había uno, y
// renderPublic ponía el nombre aparte, con "Studio" de relleno si
// estaba vacío), así que nunca quedaba realmente vacío. Ahora es una
// sola decisión: si hay logo, el logo solo ocupa todo el espacio (sin
// texto al lado); si no hay logo pero sí nombre, el punto + el nombre
// de siempre; si no hay ninguno de los dos, no se muestra nada ahí — el
// resto del nav (links, botón de reservar) ocupa ese lugar solo.
//
// Escopeado a ".public-nav .brand" a propósito, no "el primer .brand
// que encuentre": el panel admin también tiene sus propios ".brand"
// (con su propio ".dot") en el topbar y el sidebar — un selector más
// amplio los pisaría con el logo del negocio sin querer.
function renderNavBrand(cfg) {
  const brand = document.querySelector(".public-nav .brand");
  if (!brand) return;
  if (cfg.logoUrl) {
    brand.innerHTML = `<img src="${safeImg(cfg.logoUrl)}" alt="${escapeHtml(cfg.name || "")}" class="nav-logo">`;
  } else if (cfg.name) {
    brand.innerHTML = `<span class="dot"></span><span id="nav-brand-name">${escapeHtml(cfg.name)}</span>`;
  } else {
    brand.innerHTML = "";
  }
  // Sin nombre ni logo no queda nada para mostrar — se saca el <a> del
  // layout (no solo vacío por dentro) para que no quede un link
  // invisible pero clickeable/tabulable ocupando ese lugar. Clase
  // ".hidden" (con !important, ver styles.css) y no el atributo
  // "hidden" nativo a propósito: .brand ya trae su propio
  // "display:flex", que le ganaría al "display:none" del atributo
  // nativo (mismo peso de selector, pero un estilo de autor le gana a
  // uno del navegador) y el elemento no llegaría a esconderse de verdad.
  brand.classList.toggle("hidden", !cfg.logoUrl && !cfg.name);
}
// Título de la pestaña, descripción y URL canónica de cada negocio (B3c,
// SEO base). Google ejecuta JavaScript y los toma de acá; WhatsApp e
// Instagram no — para la vista previa al compartir un link hace falta que
// el HTML ya llegue con estas etiquetas desde el servidor (B5b).
function applyBusinessMeta(cfg) {
  if (!cfg.name) return;
  document.title = `${cfg.name} — Reservá tu turno online`;
  const description = (cfg.heroDesc || "").trim() ||
    `Reservá tu turno en ${cfg.name}: elegí el servicio, el profesional y el horario en segundos.`;
  document.querySelector('meta[name="description"]')?.setAttribute("content", description.slice(0, 160));
  // Canónica: la dirección del negocio sin "#..." ni "?..." (una sola URL
  // por negocio para los buscadores, venga de donde venga el link).
  document.querySelector('link[rel="canonical"]')?.setAttribute("href", location.origin + location.pathname);
}
// Nombre de la plataforma en la franja final del pie. Cuando exista una
// página propia de Studio Reservas, poner su dirección en PLATFORM_URL y la
// firma pasa a ser un link (ver renderFooter).
const PLATFORM_NAME = "Studio Reservas";
const PLATFORM_URL = "";
// Página legal (privacidad + términos) de ESTE negocio: legales.html lee el
// slug (o el dominio propio) y completa los datos de la barbería.
function legalPageUrl(cfg, section) {
  const query = cfg.slug ? `?negocio=${encodeURIComponent(cfg.slug)}` : "";
  return `/legales.html${query}#${section}`;
}
// Pie de página dinámico: lo completa con los datos del negocio y esconde
// lo que no tenga cargado. Tolera que falten elementos (las páginas propias
// de custom-pages/ pueden no tener el pie completo).
function renderFooter(cfg) {
  const $ = (id) => document.getElementById(id);
  const setText = (id, text) => {
    if ($(id)) $(id).textContent = text;
  };
  const show = (id, visible) => $(id)?.classList.toggle("hidden", !visible);
  const name = cfg.name || "Studio";
  setText("footer-brand", name);
  setText("footer-year", todayKey().slice(0, 4));
  setText("footer-name", name);
  const desc = (cfg.heroDesc || "").trim();
  setText("footer-desc", desc);
  show("footer-desc", !!desc);
  const address = (cfg.address || "").trim();
  if ($("footer-address")) {
    $("footer-address").textContent = "📍 " + address;
    $("footer-address").href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  }
  show("footer-address-item", !!address);
  const phone = sanitizePhoneForWhatsApp(cfg.whatsapp);
  if ($("footer-whatsapp") && phone) $("footer-whatsapp").href = `https://wa.me/${phone}`;
  show("footer-whatsapp-item", !!phone);
  const schedule = (cfg.scheduleText || "").trim();
  setText("footer-schedule", "🕒 " + schedule);
  show("footer-schedule-item", !!schedule);
  show("footer-contact", !!(address || phone || schedule));
  for (const [id, section] of [["footer-privacy-link", "privacidad"], ["footer-terms-link", "terminos"], ["booking-privacy-link", "privacidad"]]) {
    if ($(id)) $(id).href = legalPageUrl(cfg, section);
  }
  const credit = $("footer-credit");
  if (credit) {
    const url = safeUrl(PLATFORM_URL);
    credit.innerHTML = url
      ? `Reservas online por <a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(PLATFORM_NAME)}</a>`
      : `Reservas online por ${escapeHtml(PLATFORM_NAME)}`;
  }
}
async function renderPublic() {
  if (!currentBusinessId && !(await resolveBusinessFromUrl())) {
    // No se pudo resolver a qué negocio corresponde esta URL — puede ser
    // un slug que realmente no existe, o (como pasó) que Supabase esté
    // pausado/caído y ni siquiera se pudo preguntar. En los dos casos,
    // mandar a la página de error real (standalone, no depende de
    // Supabase) es mejor que un mensaje suelto sin ningún link para
    // seguir navegando.
    window.location.href = "/404.html";
    return;
  }
  clearPageCache();
  // cfg + services son las 2 consultas que bloquean el loader de entrada
  // (todo lo demás de renderPublic se pinta en segundo plano sin
  // esperarlas — ver el resto de la función). Datos de contenido, no de
  // identidad: sí cambian (un dueño edita el precio de un servicio), por
  // eso la ventana es corta (5 min) en vez de las 24hs del business_id —
  // total sensación de carga instantánea en visitas repetidas cercanas,
  // sin arriesgarse a mostrar un precio viejo por mucho tiempo.
  const publicDataCacheKey = "sr_public_data_v3:" + currentBusinessId;
  const cachedPublicData = readLocalCache(publicDataCacheKey, 5 * 60 * 1000);
  // Plan al día (B1, criterio único en la base — migración 0037). Se pide
  // en paralelo con los datos para no sumar espera, y nunca se cachea.
  const currentPromise =
    prefetchedIsCurrent !== null
      ? Promise.resolve({ data: prefetchedIsCurrent, error: null })
      : supabaseClient.rpc("business_is_current", { p_business_id: currentBusinessId });
  prefetchedIsCurrent = null;
  const [cfg, services] = cachedPublicData || (await Promise.all([getConfig(), getServices()]));
  if (!cachedPublicData) writeLocalCache(publicDataCacheKey, [cfg, services]);
  const { data: isCurrent, error: currentError } = await currentPromise;
  // Con el panel abierto (renderPublic también se llama al guardar cambios
  // desde ahí) no se saca al dueño: tiene que poder entrar a regularizar.
  const inAdmin = !document.getElementById("admin-view")?.classList.contains("hidden");
  if (!currentError && isCurrent === false && !inAdmin) {
    window.location.replace("/mantenimiento/#" + encodeURIComponent(cfg.name || ""));
    return;
  }
  // Demo: los botones de WhatsApp muestran el mensaje en vez de abrirlo. Con
  // el panel abierto no se toca (ahí lo decide renderDemoBar, en admin.js).
  if (!inAdmin) setDemoWhatsApp(DEMO_MODE ? cfg.name || "el negocio" : null);
  applyBusinessTheme(cfg);
  renderNavBrand(cfg);
  applyBusinessMeta(cfg);
  renderFooter(cfg);
  document.getElementById("hero-title").innerHTML = safeInlineHtml(cfg.heroTitle);
  document.getElementById("hero-desc").textContent = cfg.heroDesc || "";
  // Las fotos de la galería del panel (Landing > Datos del negocio) se
  // usan de fondo en dos secciones de la landing: el Hero ("Reservá
  // online") las muestra todas en un carrusel automático con crossfade;
  // Reseñas usa la segunda como foto fija (background-attachment:fixed,
  // no se mueve al scrollear).
  const gallery = cfg.gallery || [],
    g = document.getElementById("hero-gallery");
  // Si la foto principal ya vino en el HTML (B5b), se deja ese mismo <img>
  // (ya está bajando o dibujado) y solo se agregan las demás; reemplazarlo
  // la volvería a dibujar.
  const serverImg = g.querySelector(".gallery-main img.active");
  const onlyServerImg = serverImg && g.querySelectorAll(".gallery-main img").length === 1;
  if (gallery.length && onlyServerImg && serverImg.getAttribute("src") === safeUrl(gallery[0])) {
    serverImg.parentElement.insertAdjacentHTML(
      "beforeend",
      gallery
        .slice(1)
        .map((src, i) => `<img data-gallery-src="${safeImg(src)}" alt="Foto de fondo ${i + 2}" decoding="async">`)
        .join(""),
    );
  } else g.innerHTML = gallery.length
    ? `<div class="gallery-main">${gallery
        .map(
          (src, i) =>
            i === 0
              ? `<img src="${safeImg(src)}" alt="Foto de fondo 1" class="active" fetchpriority="high" decoding="async">`
              : `<img data-gallery-src="${safeImg(src)}" alt="Foto de fondo ${i + 1}" decoding="async">`,
        )
        .join("")}</div>`
    : "";
  startHeroCarousel(gallery.length);
  const opiniones = document.getElementById("opiniones"),
    opinionesPhoto = gallery[1] || gallery[0];
  if (opiniones) {
    opiniones.style.backgroundImage = "";
    if (opinionesPhoto) {
      opiniones.dataset.bg = `linear-gradient(rgba(28,28,28,.82), rgba(28,28,28,.88)), url('${safeUrl(opinionesPhoto)}')`;
      observeLazyImage(opiniones);
    }
  }
  const grid = document.getElementById("services-grid");
  grid.innerHTML = services.length
    ? services
        .filter((s) => !s.is_combo)
        .map(
          (s, i) =>
            `<div class="service-card" data-reveal="card" style="${staggerDelay(i)}"><div class="img">${s.image ? `<img data-src="${safeImg(s.image)}" alt="${escapeHtml(s.title)}" decoding="async">` : ""}</div><div class="body"><span class="cat">${escapeHtml(s.category)}</span><h3>${escapeHtml(s.title)}</h3>${s.description ? `<p class="service-desc">${escapeHtml(s.description)}</p>` : ""}<div class="meta"><span class="price">${fmtPrice(s.price)}</span><span class="duration">${s.duration} min</span></div><button class="btn btn-gold btn-block btn-sm" data-click="openBooking" data-args='["${s.id}"]'>Reservar</button></div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay servicios cargados.</div>';

  renderInfoBar(cfg);
  renderSocialLinks(cfg);
  renderCombos(services);
  renderPortfolio();
  renderTeam();
  renderTestimonials();
  renderProducts();
  renderFaqPublic();
  renderMap(cfg);
  initScrollHint("public-scroll-hint");
  hidePageLoader();
}
const SOCIAL_NETWORKS = [
  { key: "instagramUrl", name: "Instagram", icon: "/Icons/instagram.png" },
  { key: "facebookUrl", name: "Facebook", icon: "/Icons/facebook.png" },
  { key: "tiktokUrl", name: "TikTok", icon: "/Icons/tik-tok.png" },
];
function renderSocialLinks(cfg) {
  const wrap = document.getElementById("social-links");
  const active = SOCIAL_NETWORKS.filter((n) => safeUrl(cfg[n.key]));
  wrap.classList.toggle("hidden", active.length === 0);
  wrap.innerHTML = active
    .map(
      (n) =>
        `<li class="icon-content"><a href="${safeImg(cfg[n.key])}" target="_blank" rel="noopener" aria-label="${n.name}"><div class="filled"></div><img src="${n.icon}" alt="" loading="lazy"></a><div class="tooltip">${n.name}</div></li>`,
    )
    .join("");
}

function renderInfoBar(cfg) {
  document.getElementById("info-schedule").textContent =
    "🕒 " + (cfg.scheduleText || "Consultanos el horario");
  document.getElementById("info-address").textContent =
    "📍 " + (cfg.address || "Consultanos la dirección");
  document.getElementById("info-whatsapp").href = cfg.whatsapp
    ? `https://wa.me/${sanitizePhoneForWhatsApp(cfg.whatsapp)}`
    : "#";
}

function renderCombos(services) {
  const combos = services.filter((s) => s.is_combo);
  const section = document.getElementById("combos-section");
  section.classList.toggle("hidden", combos.length === 0);
  document.getElementById("combos-grid").innerHTML = combos
    .map(
      (s, i) =>
        `<div class="service-card" data-reveal="card" style="${staggerDelay(i)}"><div class="img">${s.image ? `<img data-src="${safeImg(s.image)}" alt="${escapeHtml(s.title)}" decoding="async">` : ""}<span class="combo-tag">Combo</span></div><div class="body"><span class="cat">${escapeHtml(s.category)}</span><h3>${escapeHtml(s.title)}</h3><div class="meta"><span class="price">${fmtPrice(s.price)}</span><span class="duration">${s.duration} min</span></div><button class="btn btn-gold btn-block btn-sm" data-click="openBooking" data-args='["${s.id}"]'>Reservar</button></div></div>`,
    )
    .join("");
}

let portfolioFilter = "Todos";
// Título de la sección Portfolio: cambia según el filtro elegido, con un
// efecto de tipeo (una letra a la vez, fundido suave, 0.2s de por medio).
const PORTFOLIO_TITLES = { Todos: "Nuestro trabajo", Cortes: "Cortes", Equipo: "Equipo", Local: "Local" };
function typeTitle(el, text, stepMs) {
  if (!el) return;
  clearInterval(el._typeTimer);
  el.innerHTML = "";
  let i = 0;
  el._typeTimer = setInterval(() => {
    if (i >= text.length) {
      clearInterval(el._typeTimer);
      return;
    }
    const letter = document.createElement("span");
    letter.textContent = text[i];
    letter.style.opacity = "0";
    letter.style.transition = "opacity .18s ease";
    el.appendChild(letter);
    requestAnimationFrame(() => {
      letter.style.opacity = "1";
    });
    i++;
  }, stepMs);
}
function setPortfolioFilter(cat) {
  portfolioFilter = cat;
  const applyFilter = () => {
    document
      .querySelectorAll("#portfolio-filters .filter-chip")
      .forEach((x) => x.classList.toggle("active", x.dataset.f === cat));
    document.querySelectorAll("#portfolio-masonry .portfolio-item").forEach((el) => {
      el.classList.toggle(
        "filtered-out",
        cat !== "Todos" && el.dataset.category !== cat,
      );
    });
  };
  // View Transitions anima solo el reacomodo de cada foto a su nueva
  // posición (usa el view-transition-name único que le puso renderPortfolio).
  // Si el navegador no lo soporta, se aplica el filtro directo — igual se ve
  // bien gracias al fundido que ya tiene .filtered-out en CSS.
  if (document.startViewTransition) document.startViewTransition(applyFilter);
  else applyFilter();
  typeTitle(document.querySelector("#portfolio h2"), PORTFOLIO_TITLES[cat] || cat, 70);
}
async function renderPortfolio() {
  const items = await getPortfolio();
  const el = document.getElementById("portfolio-masonry");
  el.innerHTML = items.length
    ? items
        .map(
          // El view-transition-name único por foto es lo que le permite al
          // navegador animar el reacomodo al cambiar de filtro (ver
          // setPortfolioFilter). Sin esto, View Transitions solo haría un
          // fundido general de toda la sección, no el reacomodo de cada foto.
          (p, i) =>
            `<div class="portfolio-item" data-category="${escapeHtml(p.category)}" data-reveal="card" style="view-transition-name: portfolio-item-${p.id}; ${staggerDelay(i)}"><img data-src="${safeImg(p.image)}" alt="${escapeHtml(p.category)}" decoding="async"></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay fotos en el portfolio.</div>';
  portfolioFilter = "Todos";
  document
    .querySelectorAll("#portfolio-filters .filter-chip")
    .forEach((x) => x.classList.toggle("active", x.dataset.f === "Todos"));
}

async function renderTeam() {
  const [team, services] = await Promise.all([getTeam(), getServices()]);
  document.getElementById("team-grid").innerHTML = team.length
    ? team
        .map(
          (t, i) =>
            `<div class="team-card" data-reveal="card" style="${staggerDelay(i)}"><div class="photo">${t.photo ? `<img data-src="${safeImg(t.photo)}" alt="${escapeHtml(t.name)}" decoding="async">` : ""}</div><h3>${escapeHtml(t.name)}</h3><p class="specialty">${escapeHtml(formatBarberServices(t, services))}</p><button class="btn btn-ghost btn-sm" style="margin:0 14px 14px;width:calc(100% - 28px)" data-click="openBooking" data-args='[null,${escapeHtml(JSON.stringify(t.name))}]'>Agendar con ${escapeHtml(t.name.split(" ")[0])}</button></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no cargaste el equipo.</div>';
}

async function renderTestimonials() {
  const list = await getTestimonials();
  document.getElementById("testimonials-grid").innerHTML = list.length
    ? list
        .map(
          (r, i) =>
            `<div class="testimonial-card" data-reveal="card" style="${staggerDelay(i)}"><div class="stars">${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)}</div><p>"${escapeHtml(r.comment)}"</p><div class="author">${escapeHtml(r.name)}${DEMO_MODE ? " · Reseña de ejemplo" : ""}</div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay reseñas cargadas.</div>';
}

async function renderProducts() {
  const [list, cfg] = await Promise.all([getPublicProducts(), getConfig()]);
  document.getElementById("products-grid").innerHTML = list.length
    ? list
        .map(
          (p, i) =>
            `<div class="product-card" data-reveal="card" style="${staggerDelay(i)}"><div class="img">${p.image ? `<img data-src="${safeImg(p.image)}" alt="${escapeHtml(p.name)}" decoding="async">` : ""}</div><div class="body"><h3>${escapeHtml(p.name)}</h3><div class="meta"><span class="price">${fmtPrice(p.price)}${p.inStock ? "" : ` <small class="out-of-stock">Sin stock</small>`}</span><a class="btn btn-whatsapp btn-sm" target="_blank" rel="noopener" href="https://wa.me/${sanitizePhoneForWhatsApp(cfg.whatsapp)}?text=${encodeURIComponent("Hola! Quiero consultar por: " + p.name)}">Consultar</a></div></div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no cargaste productos.</div>';
}

async function renderFaqPublic() {
  const list = await getFaq();
  document.getElementById("faq-list").innerHTML = list.length
    ? list
        .map(
          (f) =>
            `<div class="faq-item" id="faq-${f.id}" data-click="toggleFaq" data-args='["${f.id}"]'><div class="q"><span>${escapeHtml(f.q)}</span><span class="chevron">▾</span></div><div class="a">${escapeHtml(f.a)}</div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay preguntas frecuentes cargadas.</div>';
}
function toggleFaq(id) {
  document.getElementById("faq-" + id).classList.toggle("open");
}

function renderMap(cfg) {
  const address = cfg.address || "";
  const frame = document.getElementById("map-frame");
  const link = document.getElementById("directions-link");
  if (address) {
    frame.src = `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`;
    link.href = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
  } else {
    frame.removeAttribute("src");
    link.href = "#";
  }
}

/* ================================================================
  NAVEGACIÓN PÚBLICA (menú móvil, scroll activo y sección resaltada)
  El menú hamburguesa es puramente visual — no toca ningún dato ni la
  función de ningún link (siguen siendo los mismos <a href> de siempre,
  solo cambia cómo se muestran en pantallas angostas). El resaltado
  dorado de la sección actual reusa el mismo tratamiento que ya tienen
  otros elementos "activos" del sitio (filtros, vistas de agenda), y el
  scroll al hacer clic descuenta la altura de la barra fija para que la
  sección no quede tapada debajo.
================================================================ */
function toggleMobileNav() {
  const isOpen = document.getElementById("nav-links").classList.toggle("open");
  document.getElementById("nav-backdrop").classList.toggle("open", isOpen);
  document.querySelector(".nav-hamburger").setAttribute("aria-expanded", isOpen);
  document.body.classList.toggle("nav-open-lock", isOpen);
}
function closeMobileNav() {
  document.getElementById("nav-links").classList.remove("open");
  document.getElementById("nav-backdrop").classList.remove("open");
  document.querySelector(".nav-hamburger").setAttribute("aria-expanded", "false");
  document.body.classList.remove("nav-open-lock");
}
function scrollToSection(event, hash) {
  event.preventDefault();
  const target = document.querySelector(hash);
  if (!target) return;
  closeMobileNav();
  const navHeight = document.querySelector(".public-nav")?.offsetHeight || 0;
  const top = target.getBoundingClientRect().top + window.scrollY - navHeight - 12;
  window.scrollTo({ top, behavior: "smooth" });
}
// El link "Catálogo" del menú siempre tiene que llevar a la 2da sección
// de la landing (la que está justo después del hero) — hoy esa sección
// es #combos-section (Combos y packs primero, ver reorder), pero
// combos-section se oculta sola (class "hidden") cuando el negocio no
// tiene ningún combo cargado. En ese caso la 2da sección real pasa a ser
// #servicios (Catálogo) — de ahí este chequeo en vez de un href fijo.
function scrollToCatalog(event) {
  const combos = document.getElementById("combos-section");
  const hash = combos && !combos.classList.contains("hidden") ? "#combos-section" : "#servicios";
  scrollToSection(event, hash);
}
// Marca en dorado el link de la sección que está en pantalla en cada
// momento, a medida que se scrollea — mismo criterio que .active en
// filtros/vistas del resto del sitio. La franja angosta al medio del
// viewport (-45%/-50% de margen) es la zona que cuenta como "sección
// actual", para que el cambio ocurra cuando la sección ya está bien
// visible, no apenas asoma un borde.
function initNavScrollSpy() {
  const links = [...document.querySelectorAll(".nav-links a[href^='#']")];
  if (!links.length) return;
  const sections = links
    .map((a) => document.querySelector(a.getAttribute("href")))
    .filter(Boolean);
  if (!sections.length) return;
  const setActive = (id) => {
    links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + id));
  };
  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries.filter((e) => e.isIntersecting);
      if (visible.length) setActive(visible[0].target.id);
    },
    { rootMargin: "-45% 0px -50% 0px" },
  );
  sections.forEach((s) => observer.observe(s));
}
document.addEventListener("DOMContentLoaded", initNavScrollSpy);

/* ================================================================
  RESERVAS
  Controla el asistente de reserva: servicio, fecha, horario y datos
  del cliente antes de enviar la confirmación por WhatsApp.
================================================================ */
let bookingDraft = {};
function openBooking(id, preselectProfessional) {
  bookingDraft = preselectProfessional
    ? { preselectProfessional }
    : {};
  document.getElementById("booking-overlay").classList.add("active");
  renderStep1(id);
  goStep(1);
}
function closeBooking() {
  document.getElementById("booking-overlay").classList.remove("active");
}
async function renderStep1(preselect) {
  const list = document.getElementById("service-pick-list");
  let services = await getServices();
  // Si se entró con un profesional ya elegido (botón "Agendar con
  // [nombre]" en Equipo), el Paso 1 solo debe ofrecer los servicios que
  // ESE barbero realmente hace — mismo criterio de team.service_ids que
  // se usa en todos lados (sin tags configurados, el barbero califica
  // para todos los servicios).
  if (bookingDraft.preselectProfessional) {
    const member = (await getTeam()).find((t) => t.name === bookingDraft.preselectProfessional);
    if (member?.service_ids?.length) {
      services = services.filter((s) => member.service_ids.includes(s.id));
    }
  }
  list.innerHTML = services.length
    ? services
        .map(
          (s) =>
            `<div class="pick-item ${preselect === s.id ? "selected" : ""}" data-id="${s.id}" data-click="pickService" data-args='["${s.id}"]'><div><div class="t">${escapeHtml(s.title)}</div><div class="s">${s.duration} min · ${escapeHtml(s.category)}</div></div><div class="price">${fmtPrice(s.price)}</div></div>`,
        )
        .join("")
    : '<div class="empty-state">Este profesional no tiene servicios cargados todavía.</div>';
  if (preselect) pickService(preselect);
}
function pickService(id) {
  bookingDraft.serviceId = id;
  document
    .querySelectorAll("#service-pick-list .pick-item")
    .forEach((x) => x.classList.toggle("selected", x.dataset.id === id));
  document.getElementById("step1-next").disabled = false;
}
function goStep(n) {
  ["step-1", "step-2", "step-3"].forEach((id, i) =>
    document.getElementById(id).classList.toggle("hidden", i + 1 !== n),
  );
  document.getElementById("step-success").classList.add("hidden");
  [1, 2, 3].forEach((i) =>
    document.getElementById("tk-" + i).classList.toggle("done", i <= n),
  );
  if (n === 2) renderStep2();
  if (n === 3) renderStep3();
}
async function renderStep2() {
  bookingDraft.time = null;
  const date = document.getElementById("pick-date"),
    today = todayKey();
  if (!date.value) {
    date.value = today;
    date.min = today;
  }
  const service = (await getServices()).find((s) => s.id === bookingDraft.serviceId);
  bookingDraft.duration = service?.duration || 30;
  bookingDraft.qualifiedProfessionals = await getQualifiedProfessionalNames(bookingDraft.serviceId);
  const p = ["Cualquiera disponible", ...bookingDraft.qualifiedProfessionals],
    sel = document.getElementById("pick-professional");
  sel.innerHTML = p.map((x) => `<option>${escapeHtml(x)}</option>`).join("");
  const preselected =
    bookingDraft.preselectProfessional && p.includes(bookingDraft.preselectProfessional)
      ? bookingDraft.preselectProfessional
      : p[0];
  sel.value = preselected;
  bookingDraft.professional = preselected;
  renderTimeGrid();
  checkStep2Complete();
}
async function renderTimeGrid() {
  const dateVal = document.getElementById("pick-date").value;
  const closures = await getShopClosures();
  const grid = document.getElementById("time-grid");
  if (closures.some((c) => c.date === dateVal)) {
    grid.innerHTML = `<div class="empty-state">Local cerrado ese día. Elegí otra fecha.</div>`;
    return;
  }
  const slots = await getAvailableSlots(
    dateVal,
    bookingDraft.professional,
    bookingDraft.duration || 30,
    bookingDraft.qualifiedProfessionals || (await getProfessionalNames()),
  );
  // Hoy: los horarios que ya pasaron (en la zona del negocio) se muestran
  // tachados — mismo criterio que POST /api/public/bookings, que los
  // rechaza con "Ese horario ya pasó".
  if (dateVal === todayKey()) {
    const nowTime = nowTimeKey();
    slots.forEach((s) => {
      if (s.time <= nowTime) s.available = false;
    });
  }
  grid.innerHTML = slots
    .map(
      (s) =>
        `<a href="#" data-time="${s.time}" class="time-chip ${bookingDraft.time === s.time ? "selected" : ""} ${s.available ? "" : "disabled"}" data-click="${s.available ? "pickTime" : ""}" data-args='["${s.time}"]' data-prevent>${s.time}</a>`,
    )
    .join("");
}
// No reconstruye toda la grilla (antes llamaba a renderTimeGrid(), que
// además volvía a pedirle los horarios disponibles a Supabase en cada
// click): solo mueve la clase "selected" de un <a> al otro, sobre los
// mismos elementos que ya estaban en pantalla. Así la transición de
// .time-chip (ver CSS) se puede animar de verdad — reemplazar el HTML
// entero no anima nada, el cambio "aparece" ya hecho de golpe.
function pickTime(time) {
  bookingDraft.time = time;
  bookingDraft.date = document.getElementById("pick-date").value;
  document.querySelectorAll("#time-grid .time-chip").forEach((el) => {
    el.classList.toggle("selected", el.dataset.time === time);
  });
  checkStep2Complete();
}
function onDateChange() {
  bookingDraft.time = null;
  renderTimeGrid();
  checkStep2Complete();
}
function checkStep2Complete() {
  bookingDraft.professional =
    document.getElementById("pick-professional").value;
  document.getElementById("step2-next").disabled = !bookingDraft.time;
}
async function renderStep3() {
  const s = (await getServices()).find((x) => x.id === bookingDraft.serviceId) || {};
  Object.assign(bookingDraft, {
    serviceTitle: s.title,
    price: s.price,
    category: s.category,
    duration: s.duration || 30,
  });
  document.getElementById("booking-summary").innerHTML =
    `<div><b>Servicio:</b> ${escapeHtml(s.title)}</div><div><b>Fecha:</b> ${fmtDate(bookingDraft.date)} &nbsp; <b>Hora:</b> ${bookingDraft.time}</div><div><b>Profesional:</b> ${escapeHtml(bookingDraft.professional)}</div><div><b>Precio:</b> ${fmtPrice(s.price || 0)}</div>`;
}
async function confirmBooking() {
  const name = document.getElementById("client-name").value.trim(),
    phone = document.getElementById("client-phone").value.trim();
  if (!name || !phone) {
    toast("Completá tu nombre y teléfono");
    return;
  }
  if (!document.getElementById("booking-consent").checked) {
    toast("Tenés que aceptar la política de privacidad para reservar");
    return;
  }
  let professional = bookingDraft.professional;
  if (!professional || professional === "Cualquiera disponible") {
    const slots = await getAvailableSlots(
      bookingDraft.date,
      null,
      bookingDraft.duration || 30,
      bookingDraft.qualifiedProfessionals || (await getProfessionalNames()),
    );
    const slot = slots.find((s) => s.time === bookingDraft.time);
    const free = slot?.freeProfessionals || [];
    if (!free.length) {
      toast("Ese horario se acaba de ocupar, elegí otro");
      renderTimeGrid();
      return;
    }
    professional = free[Math.floor(Math.random() * free.length)];
  }
  // Modo prueba: la reserva se simula, no se manda a ningún lado (el
  // servidor y la base también la rechazarían, ver 0047).
  if (DEMO_MODE) return finishBooking(name, true);
  // Antes insertaba directo en "bookings" con la clave anon — ahora pasa
  // por el servidor (POST /api/public/bookings, ver server.js), que es
  // quien decide el precio/duración real (de "services", no de lo que
  // mande el navegador) y revalida todo lo demás.
  let response;
  try {
    response = await fetch("/api/public/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessId: currentBusinessId,
        serviceId: bookingDraft.serviceId,
        professional,
        date: bookingDraft.date,
        time: bookingDraft.time,
        clientName: name,
        clientPhone: phone,
        website: document.getElementById("booking-website")?.value || "",
        turnstileToken: window.turnstileResponse || undefined,
      }),
    });
  } catch {
    toast("No se pudo completar la reserva, intentá de nuevo");
    goStep(2);
    return;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    toast(body.error || "No se pudo completar la reserva, intentá de nuevo");
    goStep(2);
    return;
  }
  return finishBooking(name, false);
}
async function finishBooking(name, simulated) {
  const msg = `Hola! Quiero confirmar mi turno%0A%0A*Servicio:* ${bookingDraft.serviceTitle}%0A*Fecha:* ${fmtDate(bookingDraft.date)}%0A*Hora:* ${bookingDraft.time}%0A*Nombre:* ${name}`;
  openWhatsApp(`https://wa.me/${sanitizePhoneForWhatsApp((await getConfig()).whatsapp)}?text=${msg}`);
  ["step-1", "step-2", "step-3"].forEach((x) =>
    document.getElementById(x).classList.add("hidden"),
  );
  const success = document.getElementById("step-success");
  if (simulated) {
    // Mismo lugar y mismos estilos que el texto normal: solo cambia qué dice.
    const text = success.querySelector("p");
    if (text) text.textContent = "Reserva de prueba: no se guardó nada y no se envió ningún mensaje.";
    if (!success.querySelector("[data-demo-cta]")) {
      success.querySelector("button")?.insertAdjacentHTML("beforebegin", demoCtaHtml("btn btn-whatsapp btn-block demo-wa-cta demo-success-cta"));
    }
  }
  success.classList.remove("hidden");
}
// Siempre un día de calendario a mediodía UTC (ver keyToDate), nunca "ahora".
let agendaDate = keyToDate(todayKey());

// Disponibilidad real por peluquero: para cada franja candidata de 30 min
// dentro del horario de atención, calcula si el turno completo (inicio +
// duración del servicio elegido) entra sin solaparse con turnos ya
// cargados de cada peluquero. professionalFilter puede ser un nombre
// puntual, o "Cualquiera disponible"/null para considerar a todos los
// qualifiedProfessionals (los que dan ese servicio, ver getQualifiedProfessionalNames).
// También filtra por shop_closures (local cerrado ese día, para todos) y
// team_absences (barbero puntual que falta ese día, sin tocar su horario
// semanal habitual en team_schedules).
async function getAvailableSlots(date, professionalFilter, durationMinutes, qualifiedProfessionals) {
  const cfg = await getConfig();
  const [oh, om] = (cfg.openHour || "09:00").split(":").map(Number);
  const [ch, cm] = (cfg.closeHour || "19:00").split(":").map(Number);
  const openMin = oh * 60 + om,
    closeMin = ch * 60 + cm;

  // Local cerrado ese día puntual (feriado, vacaciones): no hay ningún
  // horario disponible, sin importar barbero ni horario semanal.
  const closures = await getShopClosures();
  if (closures.some((c) => c.date === date)) return [];

  const dayBookings = (await getBookingsAvailability(date)).filter(
    (b) => b.status !== "cancelado",
  );

  const candidates =
    professionalFilter && professionalFilter !== "Cualquiera disponible"
      ? [professionalFilter]
      : qualifiedProfessionals;

  const toMinutes = (t) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };

  // Horario propio de cada peluquero para el día de la semana de `date`
  // (0=domingo…6=sábado, ver mapTeamSchedule). Sin filas cargadas para ese
  // peluquero, usa el horario general del local todos los días — mismo
  // criterio de compatibilidad que team.service_ids vacío = "todos". Con
  // filas cargadas pero ninguna para este día puntual, no trabaja hoy.
  const weekday = keyToDate(date).getUTCDay();
  const [team, schedules, absences] = await Promise.all([getTeam(), getTeamSchedules(), getTeamAbsences()]);
  const workRangeFor = (profName) => {
    const member = team.find((t) => t.name === profName);
    if (!member) return { start: openMin, end: closeMin };
    // Ausencia puntual: no trabaja este día concreto, aunque su horario
    // semanal (o la falta de uno) diga lo contrario.
    if (absences.some((a) => a.teamId === member.id && a.date === date)) return null;
    const memberRows = schedules.filter((s) => s.teamId === member.id);
    if (!memberRows.length) return { start: openMin, end: closeMin };
    const today = memberRows.find((s) => s.weekday === weekday);
    if (!today) return null;
    return { start: toMinutes(today.startTime), end: toMinutes(today.endTime) };
  };
  const workRanges = {};
  candidates.forEach((prof) => {
    workRanges[prof] = workRangeFor(prof);
  });

  const slots = [];
  for (let cur = openMin; cur < closeMin; cur += 30) {
    const start = cur,
      end = cur + durationMinutes;
    const fitsBeforeClose = end <= closeMin;
    const freeProfessionals = fitsBeforeClose
      ? candidates.filter((prof) => {
          const range = workRanges[prof];
          if (!range || start < range.start || end > range.end) return false;
          const profBookings = dayBookings.filter((b) => b.professional === prof);
          return !profBookings.some((b) => {
            const bStart = toMinutes(b.time);
            const bEnd = bStart + (Number(b.duration) || 30);
            return start < bEnd && end > bStart;
          });
        })
      : [];
    const time = `${String(Math.floor(cur / 60)).padStart(2, "0")}:${String(cur % 60).padStart(2, "0")}`;
    slots.push({ time, available: freeProfessionals.length > 0, freeProfessionals });
  }
  return slots;
}
/* ================================================================
  GESTION DE SERVICIOS
  Permite crear, editar y eliminar servicios desde el administrador.
================================================================ */
// "Deslizá" en mobile (ver .scroll-hint en styles.css) — solo se
// muestra si de verdad hay contenido de sobra debajo del pliegue; si ya
// entra todo en pantalla, no tiene sentido mostrarlo. Desaparece suave
// con la clase "faded" (no "hidden" — esa ya es la utility class global
// con display:none!important de todo el sitio, que no se puede animar/
// transicionar) apenas el usuario hace el primer scroll, y no vuelve a
// aparecer. Recibe el id del hint a usar — hay uno para el panel admin
// (setAdminTab lo relanza en cada cambio de pestaña) y otro aparte para
// el sitio público (renderPublic), cada uno con su propio elemento.
//
// El elemento que scrollea de verdad acá varía (a veces window, a
// veces .admin-main según el contenido) — confirmado con logs reales
// que valía la pena escuchar los dos con un solo listener en la FASE DE
// CAPTURA sobre document en vez de apostar a uno solo: "scroll" no
// burbujea, pero sí viaja en la fase de captura desde window hacia
// abajo antes de llegar a su objetivo, así que un listener ahí se
// entera pase lo que pase, sin tener que saber de antemano cuál es.
function initScrollHint(hintId) {
  const hint = document.getElementById(hintId);
  if (!hint) return;
  hint.classList.remove("faded");
  // setTimeout, no requestAnimationFrame: varias pestañas (Ventas,
  // Clientes, etc.) piden sus datos de forma asíncrona y recién arman
  // su HTML cuando responde Supabase — un solo frame no alcanza para
  // que ese contenido ya esté en el DOM al medir.
  setTimeout(() => {
    const scroller = document.querySelector(".admin-main");
    const hasOverflow =
      document.documentElement.scrollHeight > window.innerHeight + 40 ||
      (!!scroller && scroller.scrollHeight > scroller.clientHeight + 40);
    if (!hasOverflow) {
      hint.classList.add("faded");
      return;
    }
    document.addEventListener("scroll", () => hint.classList.add("faded"), {
      capture: true,
      once: true,
      passive: true,
    });
  }, 300);
}

initSupabase();
document
  .getElementById("pick-professional")
  .addEventListener("change", () => {
    bookingDraft.time = null;
    checkStep2Complete();
    renderTimeGrid();
  });
// El código del panel (admin.js) no se descarga con el sitio público: un
// cliente que solo quiere reservar no lo necesita (B3b, ~2/3 del código).
// Se baja la primera vez que alguien abre el panel, con la misma versión
// (?v=...) que este app.js, así la caché larga de Netlify no mezcla
// versiones. Las páginas propias (custom-pages/) cargan /app.js igual que
// siempre: este mismo mecanismo les trae el panel.
const APP_SCRIPT_SRC = document.currentScript?.src || "";
let adminBundlePromise = null;
function loadAdminBundle() {
  if (typeof openAdminView === "function") return Promise.resolve();
  if (adminBundlePromise) return adminBundlePromise;
  adminBundlePromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const appUrl = APP_SCRIPT_SRC ? new URL(APP_SCRIPT_SRC) : null;
    script.src = "/admin.js" + (appUrl?.search || "");
    script.onload = () => resolve();
    script.onerror = () => {
      adminBundlePromise = null;
      script.remove();
      reject(new Error("No se pudo cargar el panel"));
    };
    document.head.appendChild(script);
  });
  return adminBundlePromise;
}
async function goAdmin() {
  try {
    await loadAdminBundle();
  } catch {
    hidePageLoader();
    toast("No se pudo cargar el panel. Revisá tu conexión y volvé a intentar.");
    return;
  }
  return openAdminView();
}

// Supabase redirige acá después de un link de "recuperar contraseña" o de
// "invitación a empleado nuevo" con #access_token=...&type=recovery (o
// type=invite) en el hash (no con "#admin" literal), así que hay que
// detectar los tres casos o el link manda a la página pública.
const isAdminOrRecoveryHash = () =>
  location.hash === "#admin" || location.hash.includes("type=recovery") || location.hash.includes("type=invite");
window.addEventListener("hashchange", () => {
  if (isAdminOrRecoveryHash()) goAdmin();
  // Un hash vacío NO manda al sitio público acá: supabase-js limpia el
  // hash solo (window.location.hash = "") apenas termina de procesar un
  // link de recuperación, y eso no debe sacarte de la pantalla de "nueva
  // contraseña". goPublic() ya se llama directo desde los botones que
  // realmente quieren salir (Volver al sitio, Cerrar sesión).
});
if (isAdminOrRecoveryHash()) goAdmin();
else renderPublic();
