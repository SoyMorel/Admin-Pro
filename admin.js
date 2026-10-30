/* ================================================================
  PANEL DE ADMINISTRACIÓN — admin.js
  Todo lo que solo usa el panel (turnos, servicios, equipo, ventas,
  stock, clientes, usuarios, configuración). NO se descarga con el sitio
  público: app.js lo carga recién cuando alguien abre el panel (#admin),
  con goAdmin() → loadAdminBundle() (B3b). Comparte el ámbito global con
  app.js (los dos son scripts clásicos): acá se usan libremente las
  funciones y variables de app.js (supabaseClient, sbList, escapeHtml,
  todayKey, getConfig...). Al revés no: app.js nunca llama a nada de acá,
  salvo openAdminView() a través de goAdmin().

  Igual que app.js: un solo archivo para todos los negocios, nunca se
  copia ni se edita por negocio.
================================================================ */
// Se llama desde cualquier guardado que toque cfg (businesses) o
// services — las 2 tablas que cachea la clave "sr_public_data_v3:" en
// renderPublic(). Sin esto, alguien editando su propio negocio (ej:
// cargó un link de Instagram, o cambió un precio) seguiría viendo la
// versión vieja hasta que se le venza el TTL de 5 min, aunque el guardado
// haya salido bien — confuso, sobre todo mientras se está probando algo
// recién cargado.
function invalidatePublicDataCache() {
  try {
    localStorage.removeItem("sr_public_data_v3:" + currentBusinessId);
  } catch {}
}
// returnRow=false evita el .select() posterior al insert — hace falta para
// la reserva pública: un visitante sin login puede INSERTAR un turno (así
// está pensado), pero no tiene permiso para LEER de vuelta la fila que
// acaba de crear, así que pedir el .select() ahí tira error de RLS aunque
// el insert haya funcionado.
let lastSbInsertErrorCode = null;
async function sbInsert(table, row, returnRow = true) {
  const query = supabaseClient.from(table).insert({ ...row, business_id: currentBusinessId });
  const { data, error } = returnRow ? await query.select().single() : await query;
  if (error) {
    lastSbInsertErrorCode = error.code || null;
    console.error(`Error creando en ${table}:`, error.message);
    toast("No se pudo guardar");
    return null;
  }
  lastSbInsertErrorCode = null;
  invalidateTable(table);
  return returnRow ? data : true;
}
async function sbUpdate(table, id, patch, idColumn = "id") {
  const { error } = await supabaseClient.from(table).update(patch).eq(idColumn, id);
  if (error) {
    console.error(`Error actualizando ${table}:`, error.message);
    toast("No se pudo guardar el cambio");
    return false;
  }
  invalidateTable(table);
  return true;
}
async function sbDelete(table, id, idColumn = "id") {
  const { error } = await supabaseClient.from(table).delete().eq(idColumn, id);
  if (error) {
    console.error(`Error eliminando de ${table}:`, error.message);
    toast("No se pudo eliminar");
    return false;
  }
  invalidateTable(table);
  return true;
}
// Portfolio, Reseñas y FAQ se editan como una lista completa ("borrador")
// que se guarda toda junta — esto la sincroniza contra lo que ya había:
// borra lo que sacaron, actualiza lo que cambió, inserta lo nuevo.
async function sbSync(table, draftItems, originalIds) {
  const keepIds = draftItems.filter((x) => x.id && originalIds.includes(x.id)).map((x) => x.id);
  const toDelete = originalIds.filter((id) => !keepIds.includes(id));
  if (toDelete.length) await supabaseClient.from(table).delete().in("id", toDelete);
  for (const item of draftItems) {
    const { id, ...row } = item;
    if (id && originalIds.includes(id)) await supabaseClient.from(table).update(row).eq("id", id);
    else await supabaseClient.from(table).insert({ ...row, business_id: currentBusinessId });
  }
  invalidateTable(table);
}
// Escribir en una tabla invalida también su vista pública (team →
// team_public, products → products_public: B4b), que muestra las mismas filas.
function invalidateTable(table) {
  pageCache.delete(table);
  pageCache.delete(table + "_public");
}
const saveConfigDb = async (c) => {
  const { error } = await supabaseClient.from("businesses").update({
    name: c.name, whatsapp: c.whatsapp, hero_title: c.heroTitle, hero_desc: c.heroDesc,
    open_hour: c.openHour, close_hour: c.closeHour,
    address: c.address, schedule_text: c.scheduleText, gallery: c.gallery,
    theme_color: c.themeColor, logo_url: c.logoUrl, theme_font: c.themeFont,
    instagram_url: c.instagramUrl, facebook_url: c.facebookUrl, tiktok_url: c.tiktokUrl,
  }).eq("id", currentBusinessId);
  pageCache.delete("businesses:" + currentBusinessId);
  invalidatePublicDataCache();
  if (error) {
    console.error("Error actualizando businesses:", error.message);
    toast("No se pudo guardar el cambio");
    return false;
  }
  return true;
};
const svcToDb = (s) => ({ title: s.title, price: s.price, duration: s.duration, category: s.category, image: s.image, is_combo: s.isCombo, description: s.description || null });

const mapBooking = (r) => ({
  id: r.id, serviceId: r.service_id, serviceTitle: r.service_title, category: r.category,
  price: r.price, date: r.date, time: r.time, duration: r.duration, professional: r.professional,
  clientName: r.client_name, clientPhone: r.client_phone, status: r.status, type: r.type,
  createdAt: new Date(r.created_at).getTime(), remindedAt: r.reminded_at || null,
});
// Prioridad futura, no de esta ronda (auditoría de performance): trae
// TODA la historia de turnos del negocio, sin paginar ni filtrar por
// fecha. Hoy es barato (negocios chicos, pocas filas), pero conviene
// revisar cuando algún negocio supere ~500-1000 turnos acumulados.
const getBookings = async () => (await sbList("bookings")).map(mapBooking);
const getTeamWithCommissions = () => sbList("team");

const mapProduct = (r) => ({ id: r.id, name: r.name, price: r.price, stock: r.stock, lowStockThreshold: r.low_stock_threshold, image: r.image });
const getProducts = async () => (await sbList("products")).map(mapProduct);
const productToDb = (p) => ({ name: p.name, price: p.price, stock: p.stock, low_stock_threshold: p.lowStockThreshold, image: p.image });

const getProductSales = async () => (await sbList("product_sales")).map((r) => ({
  id: r.id, productId: r.product_id, productName: r.product_name, price: r.price, qty: r.qty,
  total: r.total, professional: r.professional, date: r.sale_date, createdAt: new Date(r.created_at).getTime(),
}));

const getStockMovements = async () => (await sbList("stock_movements")).map((r) => ({
  id: r.id, productId: r.product_id, productName: r.product_name, type: r.type, quantity: r.quantity,
  note: r.note, date: r.movement_date, createdAt: new Date(r.created_at).getTime(),
}));

const getClientNotes = async () => {
  const { data, error } = await supabaseClient.from("client_notes").select("*").eq("business_id", currentBusinessId);
  if (error) { console.error("Error leyendo client_notes:", error.message); return {}; }
  return Object.fromEntries(data.map((r) => [r.client_key, r.notes]));
};
const saveClientNoteDb = async (clientKey, notes) => {
  const { error } = await supabaseClient
    .from("client_notes")
    .upsert({ business_id: currentBusinessId, client_key: clientKey, notes }, { onConflict: "business_id,client_key" });
  if (error) { console.error("Error guardando nota:", error.message); toast("No se pudo guardar la nota"); }
};
// Para el tooltip "Creado el:" de la agenda — b.createdAt es un
// timestamp en ms (mapBooking, ver arriba), no un string "YYYY-MM-DD"
// como el resto de las fechas de la app, así que fmtDate no le sirve.
const fmtDateTime = (ms) =>
  new Date(ms).toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

// Instagram/Facebook/TikTok son opcionales (Task social links) — cada
// negocio carga los que quiera desde Landing → Datos del negocio; el
// ícono de la red que no cargó ninguna URL directamente no se muestra
// (nunca queda un botón roto apuntando a "").
// El panel (Landing → Datos del negocio) le pide al dueño solo el
// nombre de usuario — el prefijo (instagram.com/, etc.) es fijo en el
// campo, no algo que tipee — así que hay que armar la URL completa al
// guardar y, a la inversa, sacarle el prefijo al cargar para volver a
// mostrar solo el usuario.
const SOCIAL_URL_PREFIX = {
  instagramUrl: "https://www.instagram.com/",
  facebookUrl: "https://www.facebook.com/",
  tiktokUrl: "https://www.tiktok.com/@",
};
function socialUsernameToUrl(key, username) {
  // Por si alguien pega la URL entera (o "@usuario") en el campo de
  // usuario en vez de solo el nombre — se le saca cualquier prefijo
  // conocido (de cualquiera de las 3 redes, no solo la de este campo,
  // por si se confunde de casillero) y el "@" suelto, para no terminar
  // guardando una URL duplicada tipo ".../https://instagram.com/...".
  let clean = username.trim();
  Object.values(SOCIAL_URL_PREFIX).forEach((prefix) => {
    if (clean.toLowerCase().startsWith(prefix.toLowerCase())) clean = clean.slice(prefix.length);
  });
  clean = clean.replace(/^@/, "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return clean ? SOCIAL_URL_PREFIX[key] + clean : "";
}
function socialUrlToUsername(key, url) {
  if (!url) return "";
  const prefix = SOCIAL_URL_PREFIX[key];
  if (url.toLowerCase().startsWith(prefix.toLowerCase())) return url.slice(prefix.length).replace(/\/+$/, "");
  // Valor cargado antes de este cambio (URL completa con otro formato,
  // ej. sin "www.") — se muestra tal cual en vez de perderlo.
  return url;
}
/* ================================================================
  NAVEGACION Y AUTENTICACION
================================================================ */
// Abre la vista del panel. Se llega siempre por goAdmin() (app.js), que
// primero descarga este archivo.
async function openAdminView() {
  document.getElementById("public-view").classList.add("hidden");
  document.getElementById("admin-view").classList.remove("hidden");
  // El hint de scroll del sitio público vive fuera de #public-view (ver
  // el comentario en index.html — es position:fixed, no puede estar
  // anidado en un ancestro con overflow sin arriesgarse a quedar
  // recortado) — así que ocultar #public-view no lo tapa solo. Si
  // todavía no se había desvanecido (nadie scrolleó), quedaría flotando
  // encima del panel admin sin esto.
  document.getElementById("public-scroll-hint")?.classList.add("faded");
  // Ninguno de los dos se muestra todavía — se decide recién más abajo,
  // después de chequear si ya hay sesión. Antes se mostraba el
  // formulario de login primero y el chequeo de sesión (asíncrono) lo
  // tapaba después si correspondía: alguien ya logueado alcanzaba a ver
  // el login aparecer un instante (o quedaba trabado ahí si la red
  // tardaba) antes de entrar al panel.
  document.getElementById("admin-login").classList.add("hidden");
  document.getElementById("admin-shell").classList.add("hidden");
  const employeeShell = document.getElementById("employee-shell");
  if (employeeShell) employeeShell.classList.add("hidden");
  // Supabase manda el link de "recuperar contraseña" (type=recovery) y el
  // de "invitación a empleado nuevo" (type=invite) con esto en el hash de
  // la URL (no en ?query=), y supabase-js ya lo toma solo al cargar. Ambos
  // casos terminan en la misma pantalla de "elegí tu contraseña" — nunca
  // deben saltar directo al panel aunque haya una sesión activa.
  const resetMode = location.hash.includes("type=recovery") || location.hash.includes("type=invite");
  if (!resetMode) {
    // Si ya había una sesión activa (supabase-js la guarda en el
    // navegador), entra directo al panel sin mostrar el login ni un
    // instante.
    const { data } = await supabaseClient.auth.getSession();
    if (data.session) {
      hidePageLoader();
      await applySessionAndEnter(data.session);
      return;
    }
  }
  hidePageLoader();
  document.getElementById("admin-login").classList.remove("hidden");
  document.getElementById("admin-email").classList.toggle("hidden", resetMode);
  document.getElementById("admin-email").previousElementSibling.classList.toggle("hidden", resetMode);
  document.getElementById("auth-submit").classList.toggle("hidden", resetMode);
  document.getElementById("forgot-submit").classList.toggle("hidden", resetMode);
  document.getElementById("reset-submit").classList.toggle("hidden", !resetMode);
  // Por el "for" y no por previousElementSibling: el campo está dentro de
  // .password-wrap (el ojito), así que no tiene hermano anterior — antes
  // esto cortaba la función y la pantalla de "nueva contraseña" quedaba
  // diciendo "Clave de acceso" y sin la pista de 12 caracteres.
  document.querySelector('label[for="admin-pass"]').textContent = resetMode ? "Nueva contraseña" : "Clave de acceso";
  document.getElementById("admin-pass").placeholder = resetMode ? "Mínimo 12 caracteres" : "••••••••";
}
function goPublic() {
  document.getElementById("admin-view").classList.add("hidden");
  document.getElementById("public-view").classList.remove("hidden");
  // Mismo motivo que en goAdmin(), al revés: el hint del panel tampoco
  // queda tapado solo por ocultar #admin-view.
  document.getElementById("admin-scroll-hint")?.classList.add("faded");
  renderPublic();
  location.hash = "";
}
async function applySessionAndEnter(session) {
  window.supabaseToken = session.access_token;
  window.supabaseUser = session.user;
  const { data: profile, error } = await supabaseClient
    .from("profiles")
    .select("role, professional_name, business_id")
    .eq("id", session.user.id)
    .single();
  if (error || !profile) {
    showLoginError();
    return;
  }
  currentBusinessId = profile.business_id;
  clearPageCache();
  window.userRole = profile.role;
  window.userProfessionalName = profile.professional_name || "";
  const usuariosBtn = document.getElementById("tab-usuarios-btn");
  if (usuariosBtn) usuariosBtn.style.display = profile.role === "admin" ? "flex" : "none";
  await showAdminShell();
}
async function tryAdminLogin() {
  const email = document.getElementById("admin-email").value.trim();
  const password = document.getElementById("admin-pass").value;
  document.getElementById("admin-err").style.display = "none";
  try {
    // Pasa por server.js (POST /api/login) en vez de llamar a Supabase
    // Auth directo — así hay un freno real a fuerza bruta del lado del
    // servidor (ver loginRateLimit), algo que un pedido hecho directo
    // desde el navegador nunca podría tener.
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    // Si la respuesta no es JSON (servidor caído, puerto equivocado,
    // una página de error genérica del hosting, etc.) .json() tira su
    // propio error de parseo — antes eso se colaba tal cual hasta la
    // pantalla ("Unexpected end of JSON input"), un mensaje que no le
    // dice nada a quien está tratando de entrar. Sin nada útil que
    // sacar de ahí, cae al mensaje genérico de más abajo.
    let body = {};
    try {
      body = await response.json();
    } catch {}
    if (!response.ok) {
      throw new Error(
        body.error === "Email o contraseña incorrectos"
          ? "Contraseña incorrecta. Si no la recordás, usá \"¿Olvidaste tu contraseña?\" debajo."
          : body.error || "No se pudo conectar con el servidor. Probá de nuevo en un momento.",
      );
    }
    // El servidor ya hizo el login contra Supabase; acá solo se le pasa
    // esa sesión al cliente de supabase-js del navegador (setSession),
    // para que quede guardada y cada pedido posterior (RLS) la use
    // automáticamente — sin esto, applySessionAndEnter tendría el token
    // pero supabase-js no.
    const { error } = await supabaseClient.auth.setSession({
      access_token: body.session.access_token,
      refresh_token: body.session.refresh_token,
    });
    if (error) throw error;
    await applySessionAndEnter(body.session);
  } catch (error) {
    console.error("Error de login:", error);
    // Si el servidor frenó por demasiados intentos, se lo mostramos tal
    // cual — es un mensaje distinto de "contraseña incorrecta" y el
    // usuario necesita saber que tiene que esperar, no que escribió mal.
    showLoginError(error.message === "Failed to fetch" ? undefined : error.message);
  }
}

// El checkbox oculto de .pw-toggle (styles.css) ya anima el cambio de
// ícono (ojo abierto/tachado) solo, vía CSS — esto es lo que además
// hace el cambio real: sin tocar el "type" del input, el ícono cambiaría
// pero la contraseña seguiría tapada por los puntitos del navegador.
function togglePasswordVisibility(inputId, show) {
  const input = document.getElementById(inputId);
  if (input) input.type = show ? "text" : "password";
}
function showLoginError(message) {
  // Se asegura de que el formulario esté visible, no solo el mensaje de
  // error — goAdmin() ahora puede llegar hasta acá con #admin-login
  // todavía oculto (caso: había sesión guardada pero applySessionAndEnter
  // falló, ej. el perfil ya no existe) — sin esto el error quedaría
  // escrito en un elemento invisible, pantalla en blanco.
  document.getElementById("admin-login").classList.remove("hidden");
  const el = document.getElementById("admin-err");
  if (message) el.textContent = message;
  el.style.display = "block";
}

function showSignupView() {
  document.getElementById("admin-login").classList.add("hidden");
  document.getElementById("signup-view").classList.remove("hidden");
}
function showAdminLoginView() {
  document.getElementById("signup-view").classList.add("hidden");
  document.getElementById("admin-login").classList.remove("hidden");
}
async function registerBusiness() {
  const businessName = document.getElementById("signup-business-name").value.trim();
  const slug = document.getElementById("signup-slug").value.trim().toLowerCase();
  const email = document.getElementById("signup-email").value.trim();
  const password = document.getElementById("signup-password").value;
  const errEl = document.getElementById("signup-err");
  errEl.style.display = "none";

  if (!businessName || !slug || !email || !password) {
    errEl.textContent = "Completá todos los campos";
    errEl.style.display = "block";
    return;
  }
  if (password.length < 12) {
    errEl.textContent = "La contraseña debe tener al menos 12 caracteres";
    errEl.style.display = "block";
    return;
  }

  try {
    const response = await fetch("/api/businesses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessName, slug, email, password }),
    });
    if (!response.ok) {
      let message = "No se pudo crear el negocio";
      try {
        const body = await response.json();
        if (body?.error) message = body.error;
      } catch {}
      errEl.textContent = message;
      errEl.style.display = "block";
      return;
    }
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await applySessionAndEnter(data.session);
    toast("¡Negocio creado! Ya podés empezar a cargar tus datos.");
  } catch (error) {
    console.error("Error registrando negocio:", error);
    errEl.textContent = "No se pudo crear el negocio";
    errEl.style.display = "block";
  }
}

// Se llama desde cualquier fetch a /api/admin/* que devuelva 401 en medio
// de una acción del panel (token JWT vencido por inactividad, no un login
// fallido — eso es un flujo aparte). Limpia la sesión igual que
// logoutAdmin(), pero manda directo a la pantalla de Login (goAdmin) en
// vez de al sitio público, para que quede claro qué pasó y cómo seguir.
async function handleExpiredSession() {
  try {
    await supabaseClient.auth.signOut();
  } catch (error) {
    console.error("Error al cerrar sesión:", error);
  }
  window.supabaseToken = null;
  window.supabaseUser = null;
  window.userRole = null;
  window.userProfessionalName = null;
  currentBusinessId = null;
  toast("Tu sesión expiró — iniciá sesión de nuevo");
  goAdmin();
}
// Wrapper de fetch para /api/admin/*: solo inyecta el header Authorization
// con el token actual — cada caller sigue haciendo su propio chequeo de
// response.status === 401 y su propio manejo de error, porque no todos
// reaccionan igual a una falla (algunos cortan la función al toque,
// openTeamForm sigue de largo con una lista vacía).
function adminFetch(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${window.supabaseToken}` },
  });
}
async function logoutAdmin() {
  try {
    await supabaseClient.auth.signOut();
  } catch (error) {
    console.error("Error al cerrar sesión:", error);
  }
  window.supabaseToken = null;
  window.supabaseUser = null;
  window.userRole = null;
  window.userProfessionalName = null;
  currentBusinessId = null;
  goPublic();
}
async function requestPasswordReset() {
  const email = document.getElementById("admin-email").value.trim();
  if (!email) {
    toast("Ingresá el correo con el que creaste tu cuenta");
    return;
  }
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
    // Sin "#admin" acá: Supabase le pega su propio #access_token=...&type=recovery
    // directo atrás de esta URL. Si esta URL ya trajera un "#", quedarían dos
    // "#" pegados y el parser de supabase-js no logra leer el token de sesión.
    redirectTo: window.location.origin + window.location.pathname,
  });
  toast(error ? "No se pudo enviar el correo. Probá más tarde." : "Si la cuenta existe, recibirás instrucciones para recuperarla");
}
async function resetPassword() {
  const password = document.getElementById("admin-pass").value;
  if (password.length < 12) {
    toast("La nueva contraseña debe tener al menos 12 caracteres");
    return;
  }
  const { error } = await supabaseClient.auth.updateUser({ password });
  if (error) {
    console.error("Error actualizando contraseña:", error);
    return showLoginError();
  }
  history.replaceState({}, "", window.location.pathname + "#admin");
  document.getElementById("admin-err").style.display = "none";
  toast("Contraseña actualizada. Ya podés ingresar");
  goAdmin();
}
// Aviso del plan en el panel (B1). Recibe la fila de my_business_billing()
// (migración 0037 — el criterio de "al día" se calcula ahí, no acá) y
// devuelve { text, danger } o null si no hay nada que avisar.
function billingNoticeText(b) {
  if (!b) return null;
  const KEEP_ONLINE = "Coordiná el pago para que tu sitio siga online sin interrupciones.";
  if (b.status === "suspendido") {
    return {
      danger: true,
      text: "Tu cuenta está suspendida: tu sitio muestra una página de mantenimiento y no recibe reservas online. Tus datos y turnos están guardados. Escribinos para reactivarla.",
    };
  }
  if (!b.is_current) {
    return {
      danger: true,
      text: "Tu sitio está en pausa porque venció el plan: tus clientes ven una página de mantenimiento y no pueden reservar online. Tus datos y turnos están guardados. Escribinos para regularizar y lo reactivamos.",
    };
  }
  if (b.plan === "vitalicio" || b.days_left == null || b.days_left > 7) return null;
  const d = b.days_left,
    date = fmtDate(b.paid_until);
  if (d >= 2) return { danger: false, text: `Tu plan se renueva el ${date}: quedan ${d} días. ${KEEP_ONLINE}` };
  if (d === 1) return { danger: false, text: `Tu plan vence mañana (${date}). ${KEEP_ONLINE}` };
  if (d === 0) return { danger: false, text: `Tu plan vence hoy. ${KEEP_ONLINE}` };
  const graceLeft = b.grace_days + d;
  if (graceLeft >= 1) {
    return {
      danger: false,
      text: `Tu plan venció el ${date} y estás en el período de gracia: tu sitio sigue online ${graceLeft === 1 ? "hasta mañana" : `${graceLeft} días más`}. Regularizá el pago para evitar la pausa.`,
    };
  }
  return {
    danger: true,
    text: "Hoy es el último día del período de gracia: si no se registra el pago, mañana tu sitio pasa a mantenimiento y deja de recibir reservas online.",
  };
}
async function renderBillingNotice() {
  const el = document.getElementById("billing-notice");
  if (!el) return;
  const { data, error } = await supabaseClient.rpc("my_business_billing");
  // Sin la migración 0037 todavía, o con un error de red: no se muestra
  // nada — el aviso nunca debe trabar la entrada al panel.
  const notice = error ? null : billingNoticeText(data?.[0]);
  el.textContent = notice?.text || "";
  el.classList.toggle("is-danger", !!notice?.danger);
  el.classList.toggle("hidden", !notice);
}
// Demo público (migración 0046): franja con el botón "Restaurar demo" y
// sin pestaña Usuarios. La marca la decide la base (my_business_is_demo);
// el servidor igual bloquea /api/admin/users en el demo.
async function renderDemoBar() {
  const bar = document.getElementById("demo-bar");
  if (!bar) return;
  const { data, error } = await supabaseClient.rpc("my_business_is_demo");
  const isDemo = !error && data === true;
  bar.classList.toggle("hidden", !isDemo);
  // En el demo, los botones de WhatsApp del panel muestran el mensaje (app.js).
  setDemoWhatsApp(isDemo ? "Cliente" : null, true);
  if (isDemo) document.getElementById("tab-usuarios-btn")?.style.setProperty("display", "none");
}
async function restoreDemoNow() {
  if (!confirm("¿Volver el demo a su estado original? Se borran todos los cambios hechos desde la última restauración.")) return;
  const btn = document.getElementById("demo-restore-btn");
  btn.disabled = true;
  try {
    const response = await adminFetch("/api/demo/restore", { method: "POST" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast(body.error || "No se pudo restaurar el demo");
      return;
    }
    toast("Demo restaurado");
    const sections = ["dashboard", "turnos", "servicios", "landing", "barberos", "ventas", "stock", "clientes"];
    await setAdminTab(sections.find((x) => !document.getElementById("tab-" + x).classList.contains("hidden")) || "dashboard");
  } catch (error) {
    console.error("Error restaurando demo:", error);
    toast("No se pudo restaurar el demo");
  } finally {
    btn.disabled = false;
  }
}
async function showAdminShell() {
  document.getElementById("admin-login").classList.add("hidden");
  const isAdmin = window.userRole === "admin";
  // El panel arranca siempre con WhatsApp normal; si es el demo, lo vuelve a
  // activar renderDemoBar (así un negocio real que entró desde la dirección
  // del demo nunca queda con la vista previa).
  setDemoWhatsApp(null);
  if (isAdmin) {
    renderBillingNotice();
    renderDemoBar();
  }
  // No depende de que quien llame haya limpiado el estado anterior —
  // siempre deja un solo panel visible, sea cual sea el rol previo.
  document.getElementById("admin-shell").classList.toggle("hidden", !isAdmin);
  document.getElementById("employee-shell").classList.toggle("hidden", isAdmin);
  if (isAdmin) {
    // Loader chico solo para esta primera entrada (mientras el Dashboard
    // trae sus datos reales) — setAdminTab("dashboard") ya espera a que
    // renderDashboard() termine, así que awaitarlo acá alcanza para saber
    // el momento exacto en que hay algo real para mostrar.
    const loader = document.getElementById("admin-content-loader");
    loader.classList.remove("hidden", "fade-out");
    await setAdminTab("dashboard");
    loader.classList.add("fade-out");
    setTimeout(() => loader.classList.add("hidden"), 320);
  } else {
    renderMyTurnosToday(); // Un empleado no ve el panel completo — solo sus turnos de hoy.
  }
}
async function renderMyTurnosToday() {
  const today = todayKey();
  const mine = (await getBookings()).filter(
    (b) =>
      b.date === today &&
      b.status !== "cancelado" &&
      (!window.userProfessionalName || b.professional === window.userProfessionalName),
  );
  document.getElementById("employee-turnos-list").innerHTML = mine.length
    ? mine
        .sort((a, b) => (a.time < b.time ? -1 : 1))
        .map(
          (b) =>
            `<div class="admin-service-card"><div class="body"><div class="top-row"><div><b>${escapeHtml(b.time)} — ${escapeHtml(b.clientName)}</b><div>${escapeHtml(b.serviceTitle)}${b.clientPhone ? " · " + escapeHtml(b.clientPhone) : ""}</div></div><span class="badge ${b.status}">${b.status}</span></div></div></div>`,
        )
        .join("")
    : '<div class="empty-state">No tenés turnos asignados para hoy.</div>';
}
/* ================================================================
  PANEL ADMINISTRADOR
  Cambia entre las pestañas del panel y actualiza su contenido.
================================================================ */
// Menú del panel en la franja móvil — misma mecánica que el menú del
// sitio público (toggleMobileNav/closeMobileNav): la barra lateral pasa
// a ser un cajón que entra deslizando, con backdrop clickeable.
function toggleAdminMobileNav() {
  const isOpen = document.getElementById("admin-sidebar").classList.toggle("open");
  document.getElementById("admin-nav-backdrop").classList.toggle("open", isOpen);
  document.querySelector(".admin-hamburger").setAttribute("aria-expanded", isOpen);
  document.body.classList.toggle("nav-open-lock", isOpen);
}
function closeAdminMobileNav() {
  document.getElementById("admin-sidebar")?.classList.remove("open");
  document.getElementById("admin-nav-backdrop")?.classList.remove("open");
  document.querySelector(".admin-hamburger")?.setAttribute("aria-expanded", "false");
  document.body.classList.remove("nav-open-lock");
}
async function setAdminTab(tab) {
  clearPageCache();
  const sections = ["dashboard", "turnos", "servicios", "landing", "barberos", "ventas", "stock", "clientes", "usuarios"];
  // Sale la sección visible con un fundido corto antes de mostrar la nueva
  // — si es la primerísima llamada (todavía no hay ninguna sección
  // "actual" distinta a la que ya se está por mostrar) no hay nada que
  // desvanecer, va directo al fundido de entrada de abajo.
  const currentTab = sections.find((x) => !document.getElementById("tab-" + x).classList.contains("hidden"));
  if (currentTab && currentTab !== tab) {
    const currentEl = document.getElementById("tab-" + currentTab);
    currentEl.classList.add("tab-fade-out");
    await new Promise((resolve) => setTimeout(resolve, 130));
    currentEl.classList.remove("tab-fade-out");
  }

  sections.forEach((x) =>
    document.getElementById("tab-" + x).classList.toggle("hidden", x !== tab),
  );
  document
    .querySelectorAll(".admin-tab-btn[data-tab]")
    .forEach((x) => x.classList.toggle("active", x.dataset.tab === tab));
  // En la franja móvil, la barra lateral es un cajón desplegable (ver
  // toggleAdminMobileNav) — elegir una pestaña lo cierra solo, mismo
  // criterio que los links del sitio público.
  closeAdminMobileNav();

  // Fundido de entrada: arranca en opacity:0 (recién visible) y en el
  // siguiente frame vuelve a opacity:1 — la transición CSS de .admin-main
  // > section anima ese cambio.
  const nextEl = document.getElementById("tab-" + tab);
  nextEl.classList.add("tab-fade-in");
  requestAnimationFrame(() => nextEl.classList.remove("tab-fade-in"));

  if (tab === "dashboard") await renderDashboard();
  if (tab === "turnos") renderTurnos();
  if (tab === "servicios") renderAdminServices();
  // Configuración se fusionó dentro de Página principal (Landing) — la
  // pestaña "config" independiente se eliminó, pero sus campos siguen
  // usando los mismos ids, así que renderSettingsForm() se sigue llamando
  // igual, ahora al abrir "landing" en vez de una pestaña propia.
  if (tab === "landing") {
    renderLandingTab();
    renderSettingsForm();
  }
  if (tab === "barberos") renderBarberosTab();
  if (tab === "ventas") renderVentasTab();
  if (tab === "stock") renderStockTab();
  if (tab === "clientes") renderClientesTab();
  if (tab === "usuarios") loadUsersList();
  initScrollHint("admin-scroll-hint");
}
// Referencias a los gráficos para destruirlos antes de volver a dibujarlos.
let chartRevenue, chartCategory;
// Chart.js (~200KB) solo lo usa esta pantalla — no va en el <head> del
// HTML para que ningún visitante público (ni el resto del panel admin) lo
// descargue de arriba. Se inyecta al vuelo la primera vez que se abre el
// Dashboard; llamadas siguientes reusan la misma promesa/el mismo script.
// flatpickr (~15KB) reemplaza los <input type="time"> nativos del horario
// semanal (Barberos → Nuevo/Editar): 14 campos con el picker nativo del
// navegador eran muy lentos de cargar a mano. Se difiere igual que
// Chart.js — solo la pestaña Barberos lo necesita.
let flatpickrPromise = null;
function loadFlatpickr() {
  if (window.flatpickr) return Promise.resolve();
  if (flatpickrPromise) return flatpickrPromise;
  flatpickrPromise = new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://cdn.jsdelivr.net/npm/flatpickr@4.6.13/dist/flatpickr.min.css";
    link.integrity = "sha384-RkASv+6KfBMW9eknReJIJ6b3UnjKOKC5bOUaNgIY778NFbQ8MtWq9Lr/khUgqtTt";
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);

    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/flatpickr@4.6.13/dist/flatpickr.min.js";
    script.integrity = "sha384-5JqMv4L/Xa0hfvtF06qboNdhvuYXUku9ZrhZh3bSk8VXF0A/RuSLHpLsSV9Zqhl6";
    script.crossOrigin = "anonymous";
    script.onload = () => resolve();
    script.onerror = () => {
      flatpickrPromise = null;
      reject(new Error("No se pudo cargar el selector de hora"));
    };
    document.head.appendChild(script);
  });
  return flatpickrPromise;
}
// Une flatpickr a los 14 campos de horario recién armados por
// renderTeamScheduleRows. Se llama de nuevo cada vez que se abre el
// formulario (openTeamForm) — como esa función rearma el HTML de la lista
// entera con innerHTML, los inputs viejos (y sus instancias de flatpickr)
// ya no existen, así que no hace falta "destruir" nada a mano.
async function initScheduleTimePickers() {
  try {
    await loadFlatpickr();
  } catch (e) {
    console.error(e);
    return;
  }
  document.querySelectorAll("#team-schedule-list .schedule-start, #team-schedule-list .schedule-end").forEach((input) => {
    const fp = window.flatpickr(input, {
      enableTime: true,
      noCalendar: true,
      dateFormat: "H:i",
      time_24hr: true,
      minuteIncrement: 5,
      allowInput: true,
      disableMobile: true,
    });
    // flatpickr no trae de fábrica "girar la rueda del mouse para cambiar
    // la hora" — solo flechitas para clickear, tipear, o ↑/↓ de teclado.
    // Como sí sabe manejar ↑/↓, en vez de reimplementar el incremento (y
    // arriesgarme a romper el paso de hora 23→0, minuto 55→00, etc.) el
    // scroll simplemente reusa esa lógica ya probada, simulando la tecla.
    const bindWheelToArrowKey = (el) => {
      if (!el) return;
      el.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          el.dispatchEvent(new KeyboardEvent("keydown", { key: e.deltaY < 0 ? "ArrowUp" : "ArrowDown", bubbles: true }));
        },
        { passive: false },
      );
    };
    bindWheelToArrowKey(fp.hourElement);
    bindWheelToArrowKey(fp.minuteElement);
  });
}
let chartJsPromise = null;
function loadChartJs() {
  if (window.Chart) return Promise.resolve();
  if (chartJsPromise) return chartJsPromise;
  chartJsPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    // Versión fija + integridad (B4a): igual que supabase-js y flatpickr. Si
    // el CDN sirviera otro archivo, el navegador no lo ejecuta.
    script.src = "https://cdn.jsdelivr.net/npm/chart.js@4.5.1/dist/chart.umd.min.js";
    script.integrity = "sha384-jb8JQMbMoBUzgWatfe6COACi2ljcDdZQ2OxczGA3bGNeWe+6DChMTBJemed7ZnvJ";
    script.crossOrigin = "anonymous";
    script.onload = () => resolve();
    script.onerror = () => {
      chartJsPromise = null;
      reject(new Error("No se pudo cargar Chart.js"));
    };
    document.head.appendChild(script);
  });
  return chartJsPromise;
}
function monthBounds() {
  return monthBoundsOfKey(todayKey());
}
// Por defecto el reporte es el mes actual completo, pero el admin puede
// elegir cualquier rango de fechas (ej: del 15 al 30 de cada mes) — los
// inputs #dashboard-from/#dashboard-to son la fuente de verdad, esto solo
// les pone un valor inicial la primera vez que se abre el dashboard.
function getDashboardRange() {
  const fromInput = document.getElementById("dashboard-from"),
    toInput = document.getElementById("dashboard-to");
  if (!fromInput.value || !toInput.value) {
    const { from, to } = monthBounds();
    fromInput.value = from;
    toInput.value = to;
  }
  return { from: fromInput.value, to: toInput.value };
}
function setDashboardRangeToCurrentMonth() {
  const { from, to } = monthBounds();
  document.getElementById("dashboard-from").value = from;
  document.getElementById("dashboard-to").value = to;
  renderDashboard();
}
async function renderDashboard() {
  const { from, to } = getDashboardRange();
  const bs = await getBookings(),
    // Todo el Dashboard (ingresos, ticket promedio, ranking por barbero,
    // los dos gráficos) cuenta como venta real recién a partir de
    // "confirmado" — un turno "pendiente" todavía puede no confirmarse,
    // así que no debe impactar ninguna de estas métricas todavía.
    valid = bs.filter((b) => b.status === "confirmado" || b.status === "atendido"),
    rangeBookings = valid.filter((b) => b.date >= from && b.date <= to),
    rangeAll = bs.filter((b) => b.date >= from && b.date <= to),
    revenue = rangeBookings.reduce((a, b) => a + Number(b.price), 0),
    today = todayKey();
  document.getElementById("kpi-revenue").textContent =
    fmtPrice(revenue);
  document.getElementById("kpi-today").textContent = bs.filter(
    (b) => b.date === today && b.status !== "cancelado",
  ).length;
  document.getElementById("kpi-cancel").textContent =
    (rangeAll.length
      ? Math.round(
          (rangeAll.filter((b) => b.status === "cancelado").length / rangeAll.length) * 100,
        )
      : 0) + "%";
  document.getElementById("kpi-avg-ticket").textContent =
    "$" +
    Math.round(rangeBookings.length ? revenue / rangeBookings.length : 0).toLocaleString(
      "es-AR",
    );
  const counts = {};
  rangeBookings.forEach(
    (b) => (counts[b.serviceTitle] = (counts[b.serviceTitle] || 0) + 1),
  );
  document.getElementById("kpi-top-service").textContent =
    Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";

  // Ranking de profesionales del período (por turnos atendidos, con ingresos generados).
  const profStats = {};
  rangeBookings.forEach((b) => {
    const name = b.professional || "Sin asignar";
    if (!profStats[name]) profStats[name] = { count: 0, revenue: 0 };
    profStats[name].count++;
    profStats[name].revenue += Number(b.price) || 0;
  });
  const ranking = Object.entries(profStats)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5);
  document.getElementById("ranking-profesionales-list").innerHTML = ranking
    .map(
      ([name, s], i) =>
        `<div class="rank-item"><span class="rank-num">${i + 1}</span><span class="rank-name">${escapeHtml(name)}</span><span class="rank-stat">${s.count} turnos · ${fmtPrice(s.revenue)}</span></div>`,
    )
    .join("");

  // Clientes con más de un turno en el período (nombre y teléfono).
  const clientStats = {};
  rangeBookings.forEach((b) => {
    const key = b.clientPhone && b.clientPhone !== "-" ? b.clientPhone : b.clientName;
    if (!clientStats[key]) clientStats[key] = { name: b.clientName, phone: b.clientPhone, count: 0 };
    clientStats[key].count++;
  });
  const recurring = Object.values(clientStats)
    .filter((c) => c.count > 1)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  document.getElementById("recurring-clients-list").innerHTML = recurring
    .map(
      (c) =>
        `<div class="recurring-item"><span class="rec-name">${escapeHtml(c.name)}</span><span class="rec-phone">${escapeHtml(c.phone && c.phone !== "-" ? c.phone : "Sin teléfono")}</span></div>`,
    )
    .join("");

  // Alertas de stock bajo (mismo criterio que la pestaña Stock).
  const lowStock = (await getProducts()).filter(isStockAlert);
  document
    .getElementById("dashboard-stock-alert-card")
    .classList.toggle("hidden", lowStock.length === 0);
  document.getElementById("dashboard-stock-alert-count").textContent =
    `${lowStock.length} ${lowStock.length === 1 ? "producto" : "productos"}`;
  document.getElementById("dashboard-stock-alert-list").innerHTML = lowStock
    .map(
      (p) =>
        `<div class="stock-alert-item"><b>${escapeHtml(p.name)}</b><strong>${Number(p.stock)} u.</strong><button class="btn btn-danger btn-sm" data-click="goRestockProduct" data-args='["${p.id}"]'>Reponer</button></div>`,
    )
    .join("");

  // Los gráficos se arman aparte, sin esperarlos acá: cargan Chart.js
  // (~200KB, diferido a propósito — ver loadChartJs) y eso no puede frenar
  // el resto del Dashboard, que ya tiene todos sus datos reales arriba. Si
  // renderDashboard() esperara esto, cualquiera que espere a
  // renderDashboard() (ej: el loader de entrada del panel) quedaría
  // colgado hasta que termine de bajar Chart.js — justo lo que la carga
  // diferida buscaba evitar.
  renderDashboardCharts(valid, rangeBookings, from, to);
}
async function renderDashboardCharts(valid, rangeBookings, from, to) {
  try {
    await loadChartJs();
  } catch {
    return;
  }
  const labels = [],
    data = [];
  const fromDate = keyToDate(from),
    toDate = keyToDate(to);
  // Antes: por cada día del rango se recorría TODO "valid" de nuevo con
  // .filter() — O(días × reservas). Se agrupa una sola vez en un mapa
  // {fecha: total} y el loop solo hace una lectura por día.
  const revenueByDate = valid.reduce((acc, b) => {
    acc[b.date] = (acc[b.date] || 0) + Number(b.price);
    return acc;
  }, {});
  for (let d = new Date(fromDate); d <= toDate; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    labels.push(d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }));
    data.push(revenueByDate[key] || 0);
  }
  if (chartRevenue) chartRevenue.destroy();
  chartRevenue = new Chart(document.getElementById("chart-revenue"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          data,
          borderColor: "#D4AF37",
          backgroundColor: "rgba(212,175,55,.15)",
          fill: true,
          tension: 0.35,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
    },
  });
  const byService = {};
  rangeBookings.forEach(
    (b) =>
      (byService[b.serviceTitle || "Otros"] =
        (byService[b.serviceTitle || "Otros"] || 0) + 1),
  );
  if (chartCategory) chartCategory.destroy();
  chartCategory = new Chart(document.getElementById("chart-category"), {
    type: "doughnut",
    data: {
      labels: Object.keys(byService),
      datasets: [
        {
          data: Object.values(byService),
          backgroundColor: [
            "#D4AF37",
            "#3B82F6",
            "#25D366",
            "#E5484D",
            "#9A6FE0",
          ],
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { color: "#9AA0AC" } } },
    },
  });
}
/* ================================================================
  GESTION DE TURNOS (Lista, Día, Semana + Walk-ins)
================================================================ */
// Selector de estado del turno: reemplaza el <select> nativo por un ícono
// único (el estado actual) que, al hacer clic, se expande en los 4 íconos
// para elegir uno nuevo. Elegir uno llama a changeStatus(), que ya dispara
// renderTurnos() — el re-render vuelve a mostrar el selector colapsado con
// el nuevo estado, sin necesidad de manejar el colapso a mano.
const STATUS_META = {
  pendiente: { icon: "🕐", label: "Pendiente" },
  confirmado: { icon: "✓", label: "Confirmado" },
  atendido: { icon: "✓✓", label: "Atendido" },
  cancelado: { icon: "✕", label: "Cancelado" },
};
// El slot exterior (id fijo, tamaño fijo) reserva siempre el mismo lugar
// en la celda de la tabla. La fila de botones (.status-picker) vive adentro
// y, al expandirse/cerrarse, pasa a position:absolute sobre el slot — así
// crece/anima por encima del contenido sin correr la columna ni la fila.
function statusPickerHtml(b) {
  return `<span class="status-picker-slot" id="status-picker-${b.id}"><span class="status-picker"><button class="status-icon-btn status-${b.status}" data-click="toggleStatusPicker" data-args='["${b.id}"]' title="${STATUS_META[b.status].label}">${STATUS_META[b.status].icon}</button></span></span>`;
}
function toggleStatusPicker(id) {
  const slot = document.getElementById(`status-picker-${id}`);
  const row = slot?.querySelector(".status-picker");
  if (!row || slot.classList.contains("expanded")) return;
  slot.classList.add("expanded");
  row.innerHTML = Object.entries(STATUS_META)
    .map(
      ([key, m]) =>
        `<button class="status-icon-btn status-${key}" data-click="selectStatus" data-args='["${id}","${key}"]' title="${m.label}"><span>${m.icon}</span></button>`,
    )
    .join("");
}
// Reproduce la animación de salida antes de aplicar el cambio: si se
// llamara a changeStatus() directamente, el re-render de renderTurnos()
// reemplazaría los 4 botones al instante, sin dar tiempo a animar el cierre.
function selectStatus(id, key) {
  const slot = document.getElementById(`status-picker-${id}`);
  if (slot) slot.classList.add("closing");
  setTimeout(() => changeStatus(id, key), 220);
}
let turnoFilter = "todos";
let turnoView = "lista";
let barberoFilter = "todos";

function setTurnoFilter(f) {
  turnoFilter = f;
  document
    .querySelectorAll("#turnos-filters .filter-chip")
    .forEach((x) => x.classList.toggle("active", x.dataset.f === f));
  renderTurnos();
}
function setBarberoFilter(v) {
  barberoFilter = v;
  renderTurnos();
}
async function populateBarberoFilter() {
  const profs = await getProfessionalNames();
  const sel = document.getElementById("turnos-barbero-filter");
  const current = barberoFilter;
  sel.innerHTML =
    '<option value="todos">Todos los barberos</option>' +
    profs
      .map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`)
      .join("");
  sel.value = profs.includes(current) ? current : "todos";
  barberoFilter = sel.value;
}
function setTurnoView(v) {
  turnoView = v;
  document
    .querySelectorAll(".view-switch-btn")
    .forEach((b) => b.classList.toggle("active", b.dataset.v === v));
  document.getElementById("turnos-view-lista").classList.toggle("hidden", v !== "lista");
  document.getElementById("turnos-view-dia").classList.toggle("hidden", v !== "dia");
  document.getElementById("turnos-view-semana").classList.toggle("hidden", v !== "semana");
  document.getElementById("agenda-nav").classList.toggle("hidden", v === "lista");
  renderTurnos();
}
function shiftAgendaDate(delta) {
  agendaDate.setUTCDate(agendaDate.getUTCDate() + delta * (turnoView === "semana" ? 7 : 1));
  renderTurnos();
}
function goToToday() {
  agendaDate = keyToDate(todayKey());
  renderTurnos();
}
// Solo para días de calendario armados con keyToDate (mediodía UTC) —
// para "hoy" usar todayKey(), que respeta la zona horaria del negocio.
function fmtDateKey(d) {
  return d.toISOString().slice(0, 10);
}
function getWeekDates(date) {
  const d = new Date(date);
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + (day === 0 ? -6 : 1 - day));
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setUTCDate(d.getUTCDate() + i);
    return x;
  });
}
async function generateAgendaSlots() {
  const cfg = await getConfig();
  const [oh, om] = (cfg.openHour || "09:00").split(":").map(Number);
  const [ch, cm] = (cfg.closeHour || "19:00").split(":").map(Number);
  let slots = [],
    cur = oh * 60 + om;
  const end = ch * 60 + cm;
  while (cur < end) {
    slots.push(
      `${String(Math.floor(cur / 60)).padStart(2, "0")}:${String(cur % 60).padStart(2, "0")}`,
    );
    cur += 30;
  }
  return slots;
}

function updateAgendaDateLabel() {
  const label = document.getElementById("agenda-date-label");
  if (turnoView === "dia") {
    label.textContent = agendaDate.toLocaleDateString("es-AR", {
      weekday: "long",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  } else if (turnoView === "semana") {
    const dates = getWeekDates(agendaDate);
    label.textContent = `${dates[0].toLocaleDateString("es-AR", { day: "numeric", month: "short", timeZone: "UTC" })} – ${dates[6].toLocaleDateString("es-AR", { day: "numeric", month: "short", timeZone: "UTC" })}`;
  }
}

function renderTurnos() {
  populateBarberoFilter();
  updateAgendaDateLabel();
  renderTomorrowReminders();
  if (turnoView === "lista") renderTurnosLista();
  else if (turnoView === "dia") renderDayView();
  else renderWeekView();
}

async function renderTurnosLista() {
  let bs = await getBookings();
  if (turnoFilter !== "todos") bs = bs.filter((b) => b.status === turnoFilter);
  if (barberoFilter !== "todos") bs = bs.filter((b) => b.professional === barberoFilter);
  document.getElementById("turnos-tbody").innerHTML = bs.length
    ? bs
        .map((b) =>
          b.type === "break"
            ? `<tr class="row-break"><td class="col-center"><b>😴 ${escapeHtml(b.clientName)}</b></td><td class="col-center">—</td><td class="col-center">${fmtDate(b.date)}<br>${b.time}</td><td class="col-center">${escapeHtml(b.professional)}</td><td class="col-center">—</td><td class="col-center">—</td><td class="col-center"><div class="row-actions" style="justify-content:center"><button class="btn btn-danger btn-sm" data-click="deleteBooking" data-args='["${b.id}"]'>Quitar</button></div></td></tr>`
            : `<tr><td class="col-center"><b>${escapeHtml(b.clientName)}</b><br>${escapeHtml(b.clientPhone)}</td><td class="col-center">${escapeHtml(b.serviceTitle)}</td><td class="col-center">${fmtDate(b.date)}<br>${b.time}</td><td class="col-center">${escapeHtml(b.professional)}</td><td class="col-center">${fmtPrice(b.price)}</td><td class="col-center">${statusPickerHtml(b)}</td><td class="col-center"><div class="row-actions" style="justify-content:center"><div class="tooltip-container"><button type="button" class="created-at-btn">Reservado el:</button><div role="tooltip" class="tooltip"><strong>${escapeHtml(fmtDateTime(b.createdAt))}</strong></div></div><button class="btn btn-whatsapp btn-sm" data-click="sendReminder" data-args='["${b.id}"]'>WhatsApp</button><button class="btn btn-gold btn-sm confirm-btn" data-click="sendConfirmation" data-args='["${b.id}","$el"]'>✓ Confirmar</button><button class="btn btn-danger btn-sm" data-click="deleteBooking" data-args='["${b.id}"]'>Eliminar</button></div></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="7"><div class="empty-state">No hay turnos en esta categoría.</div></td></tr>';
}

function agendaChipHtml(b) {
  if (b.type === "break") {
    return `<div class="agenda-chip type-break">
      <div class="info"><b>😴 ${escapeHtml(b.clientName)}</b><span>${escapeHtml(b.professional || "")}</span></div>
      <div class="row-actions">
        <button class="icon-btn" data-click="deleteBooking" data-args='["${b.id}"]' title="Quitar bloqueo">✕</button>
      </div>
    </div>`;
  }
  return `<div class="agenda-chip status-${b.status}">
    <div class="info"><b>${escapeHtml(b.clientName)}</b><span>${escapeHtml(b.serviceTitle)} · ${escapeHtml(b.professional || "")}</span></div>
    <div class="row-actions">
      ${statusPickerHtml(b)}
      <div class="tooltip-container">
        <button type="button" class="created-at-btn">Creado el:</button>
        <div role="tooltip" class="tooltip"><strong>${escapeHtml(fmtDateTime(b.createdAt))}</strong></div>
      </div>
      <button class="icon-btn" data-click="sendReminder" data-args='["${b.id}"]' title="Recordatorio WhatsApp">💬</button>
      <button class="icon-btn confirm-btn" data-click="sendConfirmation" data-args='["${b.id}","$el"]' title="Enviar confirmación">✓</button>
      <button class="icon-btn" data-click="deleteBooking" data-args='["${b.id}"]' title="Eliminar">✕</button>
    </div>
  </div>`;
}
async function renderDayView() {
  const dateKey = fmtDateKey(agendaDate);
  const slots = await generateAgendaSlots();
  let bookings = (await getBookings()).filter((b) => b.date === dateKey);
  if (barberoFilter !== "todos") bookings = bookings.filter((b) => b.professional === barberoFilter);
  document.getElementById("day-timeline").innerHTML = slots.length
    ? slots
        .map((slot) => {
          const items = bookings.filter((b) => b.time === slot);
          return `<div class="day-slot ${items.length ? "" : "empty-slot"}"><div class="time-label">${slot}</div><div class="slot-bookings">${items.map(agendaChipHtml).join("")}</div></div>`;
        })
        .join("")
    : '<div class="empty-state">No hay horario de atención configurado.</div>';
}

async function renderWeekView() {
  const dates = getWeekDates(agendaDate);
  const slots = await generateAgendaSlots();
  let bookings = await getBookings();
  if (barberoFilter !== "todos") bookings = bookings.filter((b) => b.professional === barberoFilter);
  let html =
    `<div class="week-cell time-col head"></div>` +
    dates
      .map(
        (d) =>
          `<div class="week-cell head">${d.toLocaleDateString("es-AR", { weekday: "short", timeZone: "UTC" })}<div class="d">${d.getUTCDate()}/${d.getUTCMonth() + 1}</div></div>`,
      )
      .join("");
  slots.forEach((slot) => {
    html += `<div class="week-cell time-col">${slot}</div>`;
    dates.forEach((d) => {
      const key = fmtDateKey(d);
      const items = bookings.filter((b) => b.date === key && b.time === slot);
      html += `<div class="week-cell">${items
        .map((b) =>
          b.type === "break"
            ? `<div class="week-chip type-break" data-click="jumpToDayFromWeek" data-args='["${key}"]' title="${escapeHtml(b.clientName)} · ${escapeHtml(b.professional || "")}">😴 ${escapeHtml(b.clientName)}</div>`
            : `<div class="week-chip status-${b.status}" data-click="jumpToDayFromWeek" data-args='["${key}"]' title="${escapeHtml(b.clientName)} · ${escapeHtml(b.serviceTitle)} · Creado el ${escapeHtml(fmtDateTime(b.createdAt))}">${escapeHtml(b.clientName)}<br>${escapeHtml(b.serviceTitle)}</div>`,
        )
        .join("")}</div>`;
    });
  });
  document.getElementById("week-grid").innerHTML = html;
}
function jumpToDayFromWeek(dateKey) {
  agendaDate = keyToDate(dateKey);
  setTurnoView("dia");
}

async function changeStatus(id, status) {
  if (await sbUpdate("bookings", id, { status })) renderTurnos();
}
async function deleteBooking(id) {
  if (!confirm("¿Eliminar este turno definitivamente?")) return;
  if (await sbDelete("bookings", id)) renderTurnos();
}
async function sendReminder(id) {
  const b = (await getBookings()).find((x) => x.id === id);
  if (!b) return;
  if (!b.clientPhone || b.clientPhone === "-") {
    toast("Este turno no tiene teléfono cargado");
    return;
  }
  const when = b.date === addDaysToKey(todayKey(), 1) ? `mañana (${fmtDate(b.date)})` : `el ${fmtDate(b.date)}`;
  const msg = `Hola ${b.clientName}! 👋 Te recordamos tu turno de *${b.serviceTitle}* ${when} a las ${b.time}hs. ¡Te esperamos!`;
  openWhatsApp(`https://wa.me/${sanitizePhoneForWhatsApp(b.clientPhone)}?text=${encodeURIComponent(msg)}`, b.clientName || "Cliente");
  // Queda registrado que ya se le recordó (B5a): sale de "Recordatorios de
  // mañana". Después de abrir WhatsApp, no antes, para que el navegador no
  // bloquee la ventana nueva por no venir directo del click.
  if (await sbUpdate("bookings", id, { reminded_at: new Date().toISOString() })) renderTomorrowReminders();
}
// Recordatorios de mañana (B5a): turnos de mañana (en la zona del negocio)
// que no estén cancelados ni sean descansos y a los que todavía no se les
// mandó el recordatorio. Respeta el filtro de barbero de la agenda.
async function renderTomorrowReminders() {
  const card = document.getElementById("reminders-tomorrow");
  if (!card) return;
  const tomorrow = addDaysToKey(todayKey(), 1);
  const all = (await getBookings()).filter(
    (b) => b.date === tomorrow && b.type !== "break" && b.status !== "cancelado" &&
      (barberoFilter === "todos" || b.professional === barberoFilter),
  );
  const pending = all.filter((b) => !b.remindedAt).sort((a, b) => a.time.localeCompare(b.time));
  card.classList.toggle("hidden", !all.length);
  document.getElementById("reminders-sub").textContent = pending.length
    ? `${pending.length} de ${all.length} turno${all.length === 1 ? "" : "s"} de mañana sin recordatorio.`
    : `Ya les mandaste el recordatorio a los ${all.length} turno${all.length === 1 ? "" : "s"} de mañana. 👌`;
  document.getElementById("reminders-list").innerHTML = pending
    .map(
      (b) =>
        `<li class="reminder-item"><span class="reminder-time">${escapeHtml(b.time)}</span><span class="reminder-info"><b>${escapeHtml(b.clientName)}</b> · ${escapeHtml(b.serviceTitle)} · ${escapeHtml(b.professional)}</span><button class="btn btn-whatsapp btn-sm" data-click="sendReminder" data-args='["${b.id}"]'>Enviar recordatorio</button></li>`,
    )
    .join("");
}
// Distinto de sendReminder (arriba): ese es para avisar de un turno que
// ya está confirmado, antes de que llegue la fecha; este es para el
// momento en que el admin confirma el turno con el cliente. El tick
// visual (clase "sent", ver .confirm-btn en styles.css) es puramente
// del lado del cliente — no depende de si wa.me/WhatsApp llega a abrir,
// pasa en simultáneo con eso, no uno atrás del otro. Reusa
// sanitizePhoneForWhatsApp (ver arriba) — ya se usa en los otros 4
// lugares del archivo que arman un link wa.me, no hace falta una nueva.
async function sendConfirmation(id, btnEl) {
  const b = (await getBookings()).find((x) => x.id === id);
  if (!b) return;
  if (!b.clientPhone || b.clientPhone === "-") {
    toast("Este turno no tiene teléfono cargado");
    return;
  }
  if (btnEl) {
    btnEl.classList.add("sent");
    setTimeout(() => btnEl.classList.remove("sent"), 1800);
  }
  const msg = `Hola ${b.clientName}, te envío mensaje para confirmar la reserva de hoy ${fmtDate(b.date)} a las ${b.time}hs, ¿Confirmamos?`;
  openWhatsApp(`https://wa.me/${sanitizePhoneForWhatsApp(b.clientPhone)}?text=${encodeURIComponent(msg)}`, b.clientName || "Cliente");
}

/* ---------- Walk-ins (cliente en puerta) ---------- */
async function openWalkinForm() {
  document.getElementById("walkin-overlay").classList.add("active");
  const services = await getServices();
  document.getElementById("walkin-service").innerHTML = services
    .map((s) => `<option value="${s.id}">${escapeHtml(s.title)} — ${fmtPrice(s.price)}</option>`)
    .join("");
  await populateWalkinProfessionals(document.getElementById("walkin-service").value);
  document.getElementById("walkin-date").value = todayKey();
  document.getElementById("walkin-name").value = "";
  document.getElementById("walkin-phone").value = "";
  document.getElementById("walkin-attended").checked = false;
  renderWalkinTimeOptions();
}
async function populateWalkinProfessionals(serviceId) {
  const qualified = await getQualifiedProfessionalNames(serviceId);
  const profs = ["Cualquiera disponible", ...qualified];
  const sel = document.getElementById("walkin-professional");
  const current = sel.value;
  sel.innerHTML = profs.map((p) => `<option>${escapeHtml(p)}</option>`).join("");
  sel.value = profs.includes(current) ? current : profs[0];
}
async function onWalkinServiceChange() {
  await populateWalkinProfessionals(document.getElementById("walkin-service").value);
  renderWalkinTimeOptions();
}
async function renderWalkinTimeOptions() {
  const dateVal = document.getElementById("walkin-date").value;
  const serviceId = document.getElementById("walkin-service").value;
  const service = (await getServices()).find((s) => s.id === serviceId);
  const professional = document.getElementById("walkin-professional").value;
  const qualified = await getQualifiedProfessionalNames(serviceId);
  const slots = await getAvailableSlots(dateVal, professional, service?.duration || 30, qualified);
  const sel = document.getElementById("walkin-time");
  sel.innerHTML = slots
    .map((s) => `<option value="${s.time}" ${s.available ? "" : "disabled"}>${s.time}${s.available ? "" : " (ocupado)"}</option>`)
    .join("");
  if (dateVal === todayKey()) {
    const nowTime = nowTimeKey();
    const closest = slots.find((s) => s.time >= nowTime && s.available);
    if (closest) sel.value = closest.time;
  }
}
function closeWalkinForm() {
  document.getElementById("walkin-overlay").classList.remove("active");
}

/* ---------- Descanso/almuerzo (bloqueo manual de un horario) ----------
   Se guarda como una fila más de bookings (type: "break"), así el mismo
   constraint de no-solapamiento (bookings_no_overlap) que ya protege los
   turnos reales bloquea automáticamente ese horario para clientes. */
async function openBreakForm() {
  document.getElementById("break-overlay").classList.add("active");
  const profs = await getProfessionalNames();
  document.getElementById("break-professional").innerHTML = profs
    .map((p) => `<option>${escapeHtml(p)}</option>`)
    .join("");
  document.getElementById("break-date").value = todayKey();
  document.getElementById("break-duration").value = 30;
  document.getElementById("break-reason").value = "";
  await renderBreakTimeOptions();
}
async function renderBreakTimeOptions() {
  const dateVal = document.getElementById("break-date").value;
  const professional = document.getElementById("break-professional").value;
  const duration = Number(document.getElementById("break-duration").value) || 30;
  const slots = await getAvailableSlots(dateVal, professional, duration, [professional]);
  const sel = document.getElementById("break-time");
  sel.innerHTML = slots
    .map((s) => `<option value="${s.time}" ${s.available ? "" : "disabled"}>${s.time}${s.available ? "" : " (ocupado)"}</option>`)
    .join("");
}
function closeBreakForm() {
  document.getElementById("break-overlay").classList.remove("active");
}
async function saveBreak() {
  const professional = document.getElementById("break-professional").value;
  const date = document.getElementById("break-date").value;
  const time = document.getElementById("break-time").value;
  const duration = Number(document.getElementById("break-duration").value) || 30;
  const reason = document.getElementById("break-reason").value.trim() || "Descanso";
  if (!professional) {
    toast("Elegí un barbero");
    return;
  }
  if (!date || !time) {
    toast("Elegí fecha y hora");
    return;
  }
  const b = await sbInsert("bookings", {
    service_id: null,
    service_title: reason,
    category: null,
    price: 0,
    duration,
    date,
    time,
    professional,
    client_name: reason,
    client_phone: "-",
    status: "confirmado",
    type: "break",
  });
  if (!b) {
    toast(
      lastSbInsertErrorCode === "23P01"
        ? "Ese horario se acaba de ocupar, elegí otro"
        : "No se pudo bloquear el horario, intentá de nuevo",
    );
    await renderBreakTimeOptions();
    return;
  }
  closeBreakForm();
  renderTurnos();
  toast("Horario bloqueado");
}
async function saveWalkin() {
  const service = (await getServices()).find((s) => s.id === document.getElementById("walkin-service").value);
  let professional = document.getElementById("walkin-professional").value;
  const date = document.getElementById("walkin-date").value;
  const time = document.getElementById("walkin-time").value;
  const name = document.getElementById("walkin-name").value.trim();
  const phone = document.getElementById("walkin-phone").value.trim();
  const attended = document.getElementById("walkin-attended").checked;
  if (!service) {
    toast("Elegí un servicio");
    return;
  }
  if (!name) {
    toast("Completá el nombre del cliente");
    return;
  }
  if (!date || !time) {
    toast("Elegí fecha y hora");
    return;
  }
  if (!professional || professional === "Cualquiera disponible") {
    const qualified = await getQualifiedProfessionalNames(service.id);
    const slots = await getAvailableSlots(date, null, service.duration || 30, qualified);
    const slot = slots.find((s) => s.time === time);
    const free = slot?.freeProfessionals || [];
    if (!free.length) {
      toast("Ese horario ya no está disponible, elegí otro");
      renderWalkinTimeOptions();
      return;
    }
    professional = free[Math.floor(Math.random() * free.length)];
  }
  const b = await sbInsert("bookings", {
    service_id: service.id,
    service_title: service.title,
    category: service.category,
    price: service.price,
    duration: service.duration,
    date,
    time,
    professional,
    client_name: name,
    client_phone: phone || "-",
    status: attended ? "atendido" : "confirmado",
  });
  if (!b) {
    toast(
      lastSbInsertErrorCode === "23P01"
        ? "Ese horario se acaba de ocupar, elegí otro"
        : "No se pudo completar el turno, intentá de nuevo",
    );
    renderWalkinTimeOptions();
    return;
  }
  closeWalkinForm();
  renderTurnos();
  toast("Walk-in registrado");
}
async function renderAdminServices() {
  document.getElementById("admin-services-grid").innerHTML =
    (await getServices())
      .map(
        (s) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${safeImg(s.image)}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(s.title)}</b><div>${escapeHtml(s.category)} · ${s.duration} min</div></div><div class="price">${fmtPrice(s.price)}</div></div><div class="actions"><button class="btn btn-ghost btn-sm" data-click="openServiceForm" data-args='["${s.id}"]'>Editar</button><button class="btn btn-danger btn-sm" data-click="deleteService" data-args='["${s.id}"]'>Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste servicios.</div>';
}
// Contiene temporalmente la imagen seleccionada como una data URL.
let pendingImage = null;
// Logo del negocio (Landing → Datos del negocio). null = no se tocó en
// esta pasada por el formulario (saveLandingContent mantiene el que ya
// había); "" = se sacó a propósito con el botón "Quitar" (sí debe
// guardar eso). Mismo patrón que pendingImage, variable aparte porque
// son dos formularios distintos que pueden convivir abiertos.
let pendingLogo = null;
function handleLogoImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (!validateImageFile(file, event.target)) return;
  compressImage(file)
    .then((data) => {
      pendingLogo = data;
      showLogoPreview(pendingLogo, file.name);
    })
    .catch(() => {
      toast("No se pudo subir el logo");
      event.target.value = "";
    });
}
function removeLogo() {
  pendingLogo = "";
  document.getElementById("cfg-logo").value = "";
  showLogoPreview("", "");
}
function showLogoPreview(src, name) {
  document.getElementById("cfg-logo-preview-wrap").classList.toggle("hidden", !src);
  document.getElementById("cfg-logo-preview").src = src;
  document.getElementById("cfg-logo-name").textContent = name;
}
async function openServiceForm(id) {
  document.getElementById("service-overlay").classList.add("active");
  pendingImage = null;
  const s = id && (await getServices()).find((x) => x.id === id);
  document.getElementById("service-form-title").textContent = s
    ? "Editar servicio"
    : "Nuevo servicio";
  document.getElementById("svc-id").value = s?.id || "";
  document.getElementById("svc-title").value = s?.title || "";
  document.getElementById("svc-price").value = s?.price || "";
  document.getElementById("svc-duration").value = s?.duration || "";
  document.getElementById("svc-category").value = s?.category || "";
  document.getElementById("svc-description").value = s?.description || "";
  document.getElementById("svc-is-combo").checked = !!s?.is_combo;
  document.getElementById("svc-image").value = "";
  showImagePreview(s?.image || "", s?.image ? "Imagen actual" : "");
}
function showImagePreview(src, name) {
  const wrap = document.getElementById("svc-image-preview-wrap");
  wrap.classList.toggle("hidden", !src);
  document.getElementById("svc-image-preview").src = src;
  document.getElementById("svc-image-name").textContent = name;
}
function handleServiceImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (!validateImageFile(file, event.target)) return;
  compressImage(file)
    .then((data) => {
      pendingImage = data;
      showImagePreview(pendingImage, file.name);
    })
    .catch(() => {
      toast("No se pudo subir la imagen");
      event.target.value = "";
    });
}
function closeServiceForm() {
  document.getElementById("service-overlay").classList.remove("active");
}
async function saveService() {
  const id = document.getElementById("svc-id").value,
    title = document.getElementById("svc-title").value.trim(),
    price = Number(document.getElementById("svc-price").value),
    duration = Number(document.getElementById("svc-duration").value),
    category = document.getElementById("svc-category").value.trim(),
    description = document.getElementById("svc-description").value.trim(),
    isCombo = document.getElementById("svc-is-combo").checked;
  if (!title || !price || !duration) {
    toast("Completá título, precio y duración");
    return;
  }
  const row = svcToDb({ title, price, duration, category, description, isCombo, image: pendingImage || undefined });
  if (!id) row.image = row.image || "";
  const ok = id ? await sbUpdate("services", id, row) : await sbInsert("services", row);
  if (!ok) return;
  invalidatePublicDataCache();
  closeServiceForm();
  renderAdminServices();
  renderPublic();
  toast("Servicio guardado");
}
async function deleteService(id) {
  if (!confirm("¿Eliminar este servicio?")) return;
  if (await sbDelete("services", id)) {
    invalidatePublicDataCache();
    renderAdminServices();
    renderPublic();
  }
}
/* ================================================================
  CONFIGURACION DEL NEGOCIO
================================================================ */
async function renderSettingsForm() {
  const c = await getConfig();
  document.getElementById("cfg-name").value = c.name || "";
  pendingLogo = null;
  document.getElementById("cfg-logo").value = "";
  showLogoPreview(c.logoUrl || "", c.logoUrl ? "Logo actual" : "");
  document.getElementById("cfg-whatsapp").value = c.whatsapp || "";
  document.getElementById("cfg-hero-title").value = (c.heroTitle || "").replace(
    /<\/?em>/g,
    "",
  );
  document.getElementById("cfg-hero-desc").value = c.heroDesc || "";
  document.getElementById("cfg-address").value = c.address || "";
  document.getElementById("cfg-instagram").value = socialUrlToUsername("instagramUrl", c.instagramUrl);
  document.getElementById("cfg-facebook").value = socialUrlToUsername("facebookUrl", c.facebookUrl);
  document.getElementById("cfg-tiktok").value = socialUrlToUsername("tiktokUrl", c.tiktokUrl);
  document.getElementById("cfg-schedule-text").value = c.scheduleText || "";
  document.getElementById("cfg-open").value = c.openHour || "09:00";
  document.getElementById("cfg-close").value = c.closeHour || "19:00";
  renderClosuresList();
}

/* ---------- Días cerrados (feriados) ---------- */
async function renderClosuresList() {
  const closures = (await getShopClosures()).slice().sort((a, b) => a.date.localeCompare(b.date));
  document.getElementById("closures-tbody").innerHTML = closures.length
    ? closures
        .map(
          (c) =>
            `<tr><td>${fmtDate(c.date)}</td><td>${escapeHtml(c.reason || "—")}</td><td><button class="btn btn-danger btn-sm" data-click="deleteClosure" data-args='["${c.id}"]'>Eliminar</button></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="3"><div class="empty-state">No hay días cerrados cargados.</div></td></tr>';
}
async function addClosure() {
  const date = document.getElementById("closure-date").value;
  const reason = document.getElementById("closure-reason").value.trim();
  if (!date) {
    toast("Elegí una fecha");
    return;
  }
  const row = await sbInsert("shop_closures", { date, reason: reason || null });
  if (!row) {
    toast(lastSbInsertErrorCode === "23505" ? "Ese día ya está cargado" : "No se pudo guardar");
    return;
  }
  document.getElementById("closure-date").value = "";
  document.getElementById("closure-reason").value = "";
  renderClosuresList();
  toast("Día cerrado agregado");
}
async function deleteClosure(id) {
  if (await sbDelete("shop_closures", id)) renderClosuresList();
}
// Reduce el peso de la foto (máx 1600px, JPEG calidad .82) y la sube al
// bucket "photos" de Supabase Storage (ver migración 0010) — devuelve la
// URL pública del archivo, no un data URL en base64. Antes ese base64 se
// guardaba directo en la fila (portfolio.image, products.image, etc.), lo
// que hacía lentísima cualquier consulta que trajera varias fotos a la
// vez. Las columnas siguen siendo texto: solo cambia qué texto guardan.
const PHOTOS_BUCKET = "photos";
// Carpeta = business_id: aísla los archivos de cada negocio dentro del
// mismo bucket compartido — hardening de septiembre 2026, ver
// docs/DECISIONES.md. Las policies nuevas de Storage exigen que el
// primer segmento de la ruta coincida con el business_id del perfil que
// escribe, así que subir sin esta carpeta empieza a fallar apenas se
// aplique la migración restrictiva correspondiente (después del deploy
// de este cambio, nunca antes).
async function uploadPhoto(blob) {
  const path = `${currentBusinessId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabaseClient.storage
    .from(PHOTOS_BUCKET)
    // Caché de un año (B3c): cada foto tiene nombre único (uuid) y nunca se
    // pisa — una foto nueva es otro archivo — así que el navegador puede
    // guardarla sin volver a preguntar (Supabase usa 1 hora por defecto).
    .upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (error) throw error;
  return supabaseClient.storage.from(PHOTOS_BUCKET).getPublicUrl(path).data
    .publicUrl;
}
// Valida tipo (JPG/PNG) y tamaño (máx. 2MB) de una imagen recién
// seleccionada, antes de gastar tiempo comprimiéndola/subiéndola. Si
// rechaza, ya muestra el toast y limpia el input — el caller solo
// necesita cortar (return) cuando esto da false.
function validateImageFile(file, input) {
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    toast("Solo se permiten archivos JPG o PNG");
    input.value = "";
    return false;
  }
  if (file.size > 2 * 1024 * 1024) {
    toast("La imagen no puede superar 2 MB");
    input.value = "";
    return false;
  }
  return true;
}
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const maxDimension = 1600;
        const scale = Math.min(
          1,
          maxDimension / Math.max(image.width, image.height),
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas
          .getContext("2d")
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("No se pudo comprimir la imagen"));
              return;
            }
            uploadPhoto(blob).then(resolve, reject);
          },
          "image/jpeg",
          0.82,
        );
      };
      image.onerror = reject;
      image.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* ================================================================
  CONTENIDO DE LA LANDING (equipo, portfolio, galería, productos, reseñas, FAQ)
  Se administra desde la pestaña "Página principal" del panel. Equipo,
  Productos, Portfolio y Galería usan modal/tarjeta con foto y guardan al
  instante (igual patrón que Servicios). Reseñas y FAQ se editan como
  listas repetibles inline, todas juntas con el botón de abajo.
================================================================ */
let testimonialsOriginalIds = [], faqOriginalIds = [];
async function renderLandingTab() {
  renderAdminPortfolio();
  renderAdminGallery();
  renderAdminProducts();
  const testimonials = await getTestimonials();
  testimonialsOriginalIds = testimonials.map((x) => x.id);
  testimonialsDraft = [...testimonials];
  renderTestimonialFields();
  const faq = await getFaq();
  faqOriginalIds = faq.map((x) => x.id);
  faqDraft = [...faq];
  renderFaqFields();
}

/* ---------- Equipo ---------- */
let pendingTeamPhoto = null;
let currentScheduleIds = [];
const WEEKDAY_LABELS = { 1: "Lunes", 2: "Martes", 3: "Miércoles", 4: "Jueves", 5: "Viernes", 6: "Sábado", 0: "Domingo" };
// Lunes primero para que se lea natural, aunque weekday se guarda con la
// convención de Date#getDay() (0=domingo).
function renderTeamScheduleRows(existingRows) {
  document.getElementById("team-schedule-list").innerHTML = [1, 2, 3, 4, 5, 6, 0]
    .map((weekday) => {
      const row = existingRows.find((r) => r.weekday === weekday);
      return `<div class="schedule-row" data-weekday="${weekday}" ${row ? `data-schedule-id="${row.id}"` : ""}><span class="schedule-day">${WEEKDAY_LABELS[weekday]}</span><input type="text" placeholder="--:--" class="schedule-start" value="${row ? row.startTime.slice(0, 5) : ""}"><span class="schedule-sep">a</span><input type="text" placeholder="--:--" class="schedule-end" value="${row ? row.endTime.slice(0, 5) : ""}"></div>`;
    })
    .join("");
}
async function renderAdminTeam() {
  const [team, services] = await Promise.all([getTeam(), getServices()]);
  document.getElementById("admin-team-grid").innerHTML =
    team
      .map(
        (t) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${safeImg(t.photo)}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(t.name)}</b><div>${escapeHtml(formatBarberServices(t, services))}</div></div></div><div class="actions"><button class="btn btn-ghost btn-sm" data-click="openTeamForm" data-args='["${t.id}"]'>Editar</button><button class="btn btn-danger btn-sm" data-click="deleteTeamMember" data-args='["${t.id}"]'>Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste barberos.</div>';
}
// Marca/desmarca una etiqueta de servicio en el formulario de barbero
// (antes era onclick="this.classList.toggle('active')" escrito en el HTML).
function toggleActiveClass(el) {
  el.classList.toggle("active");
}
async function openTeamForm(id) {
  document.getElementById("team-overlay").classList.add("active");
  pendingTeamPhoto = null;
  const t = id && (await getTeam()).find((x) => x.id === id);
  document.getElementById("team-form-title").textContent = t
    ? "Editar barbero"
    : "Nuevo barbero";
  document.getElementById("team-id").value = t?.id || "";

  const team = await getTeam();
  const usedNames = team.filter((x) => x.id !== id).map((x) => x.name);
  let eligibleUsers = [];
  try {
    const response = await adminFetch("/api/admin/users");
    if (response.status === 401) return handleExpiredSession();
    if (response.ok) eligibleUsers = await response.json();
  } catch (e) {
    console.error("Error cargando usuarios para el formulario de barbero:", e);
  }
  const options = eligibleUsers
    .filter((u) => u.professional_name && !usedNames.includes(u.professional_name))
    .map((u) => u.professional_name);
  const nameSel = document.getElementById("team-name");
  if (t && !options.includes(t.name)) options.unshift(t.name);
  nameSel.innerHTML = options.length
    ? options.map((n) => `<option value="${escapeHtml(n)}" ${n === t?.name ? "selected" : ""}>${escapeHtml(n)}</option>`).join("")
    : `<option value="">No hay usuarios disponibles — creá uno en Usuarios primero</option>`;

  const services = await getServices();

  // Tags: uno por servicio ya cargado en la pestaña Servicios. Tocar un tag
  // lo prende/apaga (clase .active) — se leen al guardar en
  // saveTeamMember(). Son los mismos que filtran para qué servicios
  // aparece disponible este barbero (getQualifiedProfessionalNames) y los
  // que arman el texto público "Corte + Barba" (formatBarberServices).
  const selectedServiceIds = t?.service_ids || [];
  document.getElementById("team-services-tags").innerHTML = services
    .map(
      (s) =>
        `<button type="button" class="service-tag ${selectedServiceIds.includes(s.id) ? "active" : ""}" data-id="${s.id}" data-click="toggleActiveClass" data-args='["$el"]'>${escapeHtml(s.title)}</button>`,
    )
    .join("");

  const teamSchedules = t
    ? (await getTeamSchedules()).filter((s) => s.teamId === t.id)
    : [];
  currentScheduleIds = teamSchedules.map((s) => s.id);
  renderTeamScheduleRows(teamSchedules);
  initScheduleTimePickers();

  document.getElementById("team-photo").value = "";
  const wrap = document.getElementById("team-photo-preview-wrap");
  wrap.classList.toggle("hidden", !t?.photo);
  document.getElementById("team-photo-preview").src = t?.photo || "";
  document.getElementById("team-photo-name").textContent = t?.photo
    ? "Foto actual"
    : "";
}
function closeTeamForm() {
  document.getElementById("team-overlay").classList.remove("active");
}
document.getElementById("team-photo").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (!validateImageFile(file, event.target)) return;
  compressImage(file)
    .then((data) => {
      pendingTeamPhoto = data;
      document.getElementById("team-photo-preview-wrap").classList.remove("hidden");
      document.getElementById("team-photo-preview").src = data;
      document.getElementById("team-photo-name").textContent = file.name;
    })
    .catch(() => {
      toast("No se pudo subir la imagen");
      event.target.value = "";
    });
});
async function saveTeamMember() {
  const id = document.getElementById("team-id").value,
    name = document.getElementById("team-name").value.trim();
  if (!name) {
    toast("Completá el nombre del barbero");
    return;
  }
  const serviceIds = [...document.querySelectorAll("#team-services-tags .service-tag.active")].map(
    (el) => el.dataset.id,
  );
  const row = {
    name,
    service_ids: serviceIds,
    ...(pendingTeamPhoto ? { photo: pendingTeamPhoto } : id ? {} : { photo: "" }),
  };
  const ok = id ? await sbUpdate("team", id, row) : await sbInsert("team", row);
  if (!ok) return;
  const teamId = id || ok.id;
  const scheduleDraft = [...document.querySelectorAll("#team-schedule-list .schedule-row")]
    .map((rowEl) => {
      const start = rowEl.querySelector(".schedule-start").value;
      const end = rowEl.querySelector(".schedule-end").value;
      if (!start || !end) return null;
      const scheduleId = rowEl.dataset.scheduleId;
      return {
        ...(scheduleId ? { id: scheduleId } : {}),
        team_id: teamId,
        weekday: Number(rowEl.dataset.weekday),
        start_time: start,
        end_time: end,
      };
    })
    .filter(Boolean);
  await sbSync("team_schedules", scheduleDraft, currentScheduleIds);
  closeTeamForm();
  renderAdminTeam();
  renderPublic();
  toast("Barbero guardado");
}
async function deleteTeamMember(id) {
  if (!confirm("¿Eliminar este barbero?")) return;
  if (await sbDelete("team", id)) {
    renderAdminTeam();
    renderPublic();
  }
}

/* ---------- Productos ---------- */
let pendingProductPhoto = null;
async function renderAdminProducts() {
  document.getElementById("admin-products-grid").innerHTML =
    (await getProducts())
      .map(
        (p) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${safeImg(p.image)}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(p.name)}</b></div><div class="price">${fmtPrice(p.price)}</div></div><div class="actions"><button class="btn btn-ghost btn-sm" data-click="openProductForm" data-args='["${p.id}"]'>Editar</button><button class="btn btn-danger btn-sm" data-click="deleteProduct" data-args='["${p.id}"]'>Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste productos.</div>';
}
async function openProductForm(id) {
  document.getElementById("product-overlay").classList.add("active");
  pendingProductPhoto = null;
  const p = id && (await getProducts()).find((x) => x.id === id);
  document.getElementById("product-form-title").textContent = p
    ? "Editar producto"
    : "Nuevo producto";
  document.getElementById("product-id").value = p?.id || "";
  document.getElementById("product-name").value = p?.name || "";
  document.getElementById("product-price").value = p?.price || "";
  document.getElementById("product-stock").value =
    p?.stock !== undefined ? p.stock : 10;
  document.getElementById("product-low-stock").value =
    p?.lowStockThreshold !== undefined ? p.lowStockThreshold : 5;
  document.getElementById("product-photo").value = "";
  const wrap = document.getElementById("product-photo-preview-wrap");
  wrap.classList.toggle("hidden", !p?.image);
  document.getElementById("product-photo-preview").src = p?.image || "";
  document.getElementById("product-photo-name").textContent = p?.image
    ? "Imagen actual"
    : "";
}
function closeProductForm() {
  document.getElementById("product-overlay").classList.remove("active");
}
document
  .getElementById("product-photo")
  .addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!validateImageFile(file, event.target)) return;
    compressImage(file)
      .then((data) => {
        pendingProductPhoto = data;
        document
          .getElementById("product-photo-preview-wrap")
          .classList.remove("hidden");
        document.getElementById("product-photo-preview").src = data;
        document.getElementById("product-photo-name").textContent = file.name;
      })
      .catch(() => {
        toast("No se pudo subir la imagen");
        event.target.value = "";
      });
  });
async function saveProduct() {
  const id = document.getElementById("product-id").value,
    name = document.getElementById("product-name").value.trim(),
    price = Number(document.getElementById("product-price").value),
    stock = Number(document.getElementById("product-stock").value) || 0,
    lowStockThreshold =
      Number(document.getElementById("product-low-stock").value) || 0;
  if (!name || !price) {
    toast("Completá nombre y precio del producto");
    return;
  }
  const row = productToDb({ name, price, stock, lowStockThreshold, image: pendingProductPhoto || (id ? undefined : "") });
  const ok = id ? await sbUpdate("products", id, row) : await sbInsert("products", row);
  if (!ok) return;
  closeProductForm();
  renderAdminProducts();
  renderStockTab();
  renderPublic();
  toast("Producto guardado");
}
async function deleteProduct(id) {
  if (!confirm("¿Eliminar este producto?")) return;
  if (await sbDelete("products", id)) {
    renderAdminProducts();
    renderStockTab();
    renderPublic();
  }
}

/* ---------- Portfolio (fotos de trabajos, equipo y local) ----------
   Misma presentación y patrón que Productos: tarjetas con foto y botones
   Editar/Eliminar, cada una se guarda al instante (nada de "borrador" +
   guardar todo junto — portfolio.image/category tiene su propia fila con
   id, se presta bien a esto, a diferencia de la galería de abajo). */
async function renderAdminPortfolio() {
  document.getElementById("admin-portfolio-grid").innerHTML =
    (await getPortfolio())
      .map(
        (p) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${safeImg(p.image)}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(p.category)}</b></div></div><div class="actions"><button class="btn btn-ghost btn-sm" data-click="openPortfolioForm" data-args='["${p.id}"]'>Editar</button><button class="btn btn-danger btn-sm" data-click="deletePortfolioItem" data-args='["${p.id}"]'>Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste fotos de portfolio.</div>';
}
let pendingPortfolioPhoto = null;
async function openPortfolioForm(id) {
  document.getElementById("portfolio-overlay").classList.add("active");
  pendingPortfolioPhoto = null;
  const p = id && (await getPortfolio()).find((x) => x.id === id);
  document.getElementById("portfolio-form-title").textContent = p ? "Editar foto" : "Nueva foto";
  document.getElementById("portfolio-id").value = p?.id || "";
  document.getElementById("portfolio-category").value = p?.category || "Cortes";
  document.getElementById("portfolio-photo").value = "";
  const wrap = document.getElementById("portfolio-photo-preview-wrap");
  wrap.classList.toggle("hidden", !p?.image);
  document.getElementById("portfolio-photo-preview").src = p?.image || "";
  document.getElementById("portfolio-photo-name").textContent = p?.image ? "Imagen actual" : "";
}
function closePortfolioForm() {
  document.getElementById("portfolio-overlay").classList.remove("active");
}
document.getElementById("portfolio-photo").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (!validateImageFile(file, event.target)) return;
  compressImage(file)
    .then((data) => {
      pendingPortfolioPhoto = data;
      document.getElementById("portfolio-photo-preview-wrap").classList.remove("hidden");
      document.getElementById("portfolio-photo-preview").src = data;
      document.getElementById("portfolio-photo-name").textContent = file.name;
    })
    .catch(() => {
      toast("No se pudo subir la imagen");
      event.target.value = "";
    });
});
async function savePortfolioItem() {
  const id = document.getElementById("portfolio-id").value;
  const category = document.getElementById("portfolio-category").value;
  if (!pendingPortfolioPhoto && !id) {
    toast("Subí una foto");
    return;
  }
  const row = { category, ...(pendingPortfolioPhoto ? { image: pendingPortfolioPhoto } : {}) };
  const ok = id ? await sbUpdate("portfolio", id, row) : await sbInsert("portfolio", row);
  if (!ok) return;
  closePortfolioForm();
  renderAdminPortfolio();
  renderPublic();
  toast("Foto guardada");
}
async function deletePortfolioItem(id) {
  if (!confirm("¿Eliminar esta foto del portfolio?")) return;
  if (await sbDelete("portfolio", id)) {
    renderAdminPortfolio();
    renderPublic();
  }
}

/* ---------- Galería de fotos del local ----------
   A diferencia de portfolio/productos, estas fotos no son filas propias:
   viven todas juntas en business_config.gallery (un array). Se ven como
   tarjetas igual que Productos, pero "Editar"/"+ Subir imagen" reusan el
   mismo <input type="file"> oculto — galleryEditIndex marca si el archivo
   elegido reemplaza una foto existente (número) o agrega una nueva (null). */
let galleryEditIndex = null;
async function renderAdminGallery() {
  const cfg = await getConfig();
  document.getElementById("admin-gallery-grid").innerHTML =
    (cfg.gallery || [])
      .map(
        (url, index) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${safeImg(url)}')"></div><div class="body"><div class="actions"><button class="btn btn-ghost btn-sm" data-click="editGalleryImage" data-args='[${index}]'>Editar</button><button class="btn btn-danger btn-sm" data-click="deleteGalleryImage" data-args='[${index}]'>Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste fotos de la galería.</div>';
}
function openGalleryUpload() {
  galleryEditIndex = null;
  document.getElementById("gallery-upload-input").click();
}
function editGalleryImage(index) {
  galleryEditIndex = index;
  document.getElementById("gallery-upload-input").click();
}
document.getElementById("gallery-upload-input").addEventListener("change", (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  if (!validateImageFile(file, event.target)) return;
  compressImage(file)
    .then(async (data) => {
      const cfg = await getConfig();
      const gallery = [...(cfg.gallery || [])];
      if (galleryEditIndex === null) gallery.push(data);
      else gallery[galleryEditIndex] = data;
      if (!(await saveConfigDb({ ...cfg, gallery }))) return;
      renderAdminGallery();
      renderPublic();
      toast("Galería actualizada");
    })
    .catch(() => toast("No se pudo subir la imagen"));
});
async function deleteGalleryImage(index) {
  if (!confirm("¿Eliminar esta foto de la galería?")) return;
  const cfg = await getConfig();
  const gallery = [...(cfg.gallery || [])];
  gallery.splice(index, 1);
  if (!(await saveConfigDb({ ...cfg, gallery }))) return;
  renderAdminGallery();
  renderPublic();
}

/* ---------- Reseñas ---------- */
let testimonialsDraft = [];
function renderTestimonialFields() {
  const container = document.getElementById("testimonial-inputs");
  container.innerHTML = "";
  if (!testimonialsDraft.length) testimonialsDraft.push({ name: "", stars: 5, comment: "" });
  testimonialsDraft.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "repeatable-row";
    row.innerHTML = `
      <div class="fields">
        <input type="text" placeholder="Nombre del cliente" value="${item.name ? escapeHtml(item.name) : ""}" data-f="name">
        <select data-f="stars">
          ${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${item.stars === n ? "selected" : ""}>${"★".repeat(n)} (${n})</option>`).join("")}
        </select>
        <textarea rows="2" placeholder="Comentario del cliente" data-f="comment">${item.comment ? escapeHtml(item.comment) : ""}</textarea>
      </div>
      <button class="icon-btn" type="button" aria-label="Eliminar reseña">✕</button>
    `;
    row.querySelector("[data-f='name']").addEventListener("input", (e) => {
      testimonialsDraft[index].name = e.target.value;
    });
    row.querySelector("[data-f='stars']").addEventListener("change", (e) => {
      testimonialsDraft[index].stars = Number(e.target.value);
    });
    row.querySelector("[data-f='comment']").addEventListener("input", (e) => {
      testimonialsDraft[index].comment = e.target.value;
    });
    row.querySelector(".icon-btn").addEventListener("click", () => {
      testimonialsDraft.splice(index, 1);
      renderTestimonialFields();
    });
    document.getElementById("testimonial-inputs").appendChild(row);
  });
}
function addTestimonialField() {
  testimonialsDraft.push({ name: "", stars: 5, comment: "" });
  renderTestimonialFields();
}

/* ---------- Preguntas frecuentes ---------- */
let faqDraft = [];
function renderFaqFields() {
  const container = document.getElementById("faq-inputs");
  container.innerHTML = "";
  if (!faqDraft.length) faqDraft.push({ q: "", a: "" });
  faqDraft.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "repeatable-row";
    row.innerHTML = `
      <div class="fields">
        <input type="text" placeholder="Pregunta" value="${item.q ? escapeHtml(item.q) : ""}" data-f="q">
        <textarea rows="2" placeholder="Respuesta" data-f="a">${item.a ? escapeHtml(item.a) : ""}</textarea>
      </div>
      <button class="icon-btn" type="button" aria-label="Eliminar pregunta">✕</button>
    `;
    row.querySelector("[data-f='q']").addEventListener("input", (e) => {
      faqDraft[index].q = e.target.value;
    });
    row.querySelector("[data-f='a']").addEventListener("input", (e) => {
      faqDraft[index].a = e.target.value;
    });
    row.querySelector(".icon-btn").addEventListener("click", () => {
      faqDraft.splice(index, 1);
      renderFaqFields();
    });
    document.getElementById("faq-inputs").appendChild(row);
  });
}
function addFaqField() {
  faqDraft.push({ q: "", a: "" });
  renderFaqFields();
}

/* ---------- Guardado conjunto de Portfolio + Reseñas + FAQ ---------- */
async function saveLandingContent() {
  // Único botón de guardado de toda la pestaña Página principal — antes
  // "Datos del negocio" (nombre, logo, whatsapp, horarios, redes) tenía
  // su propio botón aparte ("Guardar cambios"); se fusionó acá para que
  // haya un solo lugar donde guardar todo lo de esta pestaña.
  //
  // Arma un objeto nuevo (no muta el que devuelve getConfig(), que puede
  // ser el mismo que tiene cacheado pageCache) y lo desparrama sobre una
  // copia — así "gallery" (que se administra aparte, ver renderAdminGallery)
  // queda intacta sin tener que repetirla acá a mano.
  const c = await getConfig();
  const updated = {
    ...c,
    name: document.getElementById("cfg-name").value.trim() || c.name,
    whatsapp: document.getElementById("cfg-whatsapp").value.trim(),
    heroTitle: document.getElementById("cfg-hero-title").value.trim(),
    heroDesc: document.getElementById("cfg-hero-desc").value.trim(),
    address: document.getElementById("cfg-address").value.trim(),
    instagramUrl: socialUsernameToUrl("instagramUrl", document.getElementById("cfg-instagram").value),
    facebookUrl: socialUsernameToUrl("facebookUrl", document.getElementById("cfg-facebook").value),
    tiktokUrl: socialUsernameToUrl("tiktokUrl", document.getElementById("cfg-tiktok").value),
    scheduleText: document.getElementById("cfg-schedule-text").value.trim(),
    openHour: document.getElementById("cfg-open").value,
    closeHour: document.getElementById("cfg-close").value,
    // null = no se tocó el logo en esta pasada por el formulario, se
    // mantiene el que ya había (...c más arriba). "" (Quitar) sí debe
    // pisarlo, por eso el chequeo es contra null puntual, no un if truthy.
    ...(pendingLogo !== null ? { logoUrl: pendingLogo } : {}),
  };
  if (!(await saveConfigDb(updated))) return;

  const testimonials = testimonialsDraft
    .filter((x) => x?.name && x?.comment)
    .map((x) => ({ id: x.id, name: x.name, stars: x.stars || 5, comment: x.comment }));
  const faq = faqDraft
    .filter((x) => x?.q && x?.a)
    .map((x) => ({ id: x.id, question: x.q, answer: x.a }));
  await sbSync("testimonials", testimonials, testimonialsOriginalIds);
  await sbSync("faq", faq, faqOriginalIds);
  await renderLandingTab();
  renderPublic();
  toast("Contenido de la landing guardado");
}

/* ================================================================
  BARBEROS: EQUIPO Y COMISIONES
================================================================ */
function renderBarberosTab() {
  renderAdminTeam();
  renderCommissions();
  populateAbsenceSelect();
  renderAbsencesTable();
}

/* ================================================================
  VENTAS: registro de ventas de productos del mostrador
================================================================ */
function renderVentasTab() {
  populateSaleSelects();
  renderProductSalesTable();
}

/* ---------- Ausencias puntuales ---------- */
async function populateAbsenceSelect() {
  const team = await getTeam();
  document.getElementById("absence-professional").innerHTML = team
    .map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`)
    .join("");
}
async function renderAbsencesTable() {
  const [absences, team] = await Promise.all([getTeamAbsences(), getTeam()]);
  const rows = absences.slice().sort((a, b) => a.date.localeCompare(b.date));
  document.getElementById("absences-tbody").innerHTML = rows.length
    ? rows
        .map((a) => {
          const name = team.find((t) => t.id === a.teamId)?.name || "—";
          return `<tr><td>${fmtDate(a.date)}</td><td>${escapeHtml(name)}</td><td>${escapeHtml(a.reason || "—")}</td><td><button class="btn btn-danger btn-sm" data-click="deleteAbsence" data-args='["${a.id}"]'>Eliminar</button></td></tr>`;
        })
        .join("")
    : '<tr><td colspan="4"><div class="empty-state">No hay ausencias cargadas.</div></td></tr>';
}
async function addAbsence() {
  const teamId = document.getElementById("absence-professional").value;
  const date = document.getElementById("absence-date").value;
  const reason = document.getElementById("absence-reason").value.trim();
  if (!teamId || !date) {
    toast("Elegí barbero y fecha");
    return;
  }
  const row = await sbInsert("team_absences", { team_id: teamId, date, reason: reason || null });
  if (!row) {
    toast(lastSbInsertErrorCode === "23505" ? "Ese barbero ya tiene una ausencia cargada ese día" : "No se pudo guardar");
    return;
  }
  document.getElementById("absence-date").value = "";
  document.getElementById("absence-reason").value = "";
  renderAbsencesTable();
  toast("Ausencia registrada");
}
async function deleteAbsence(id) {
  if (await sbDelete("team_absences", id)) renderAbsencesTable();
}

async function renderCommissions() {
  // Solo cotiza el mes en curso — es una calculadora de "cuánto le doy a
  // cada uno ESTE mes", no un historial para andar mirando meses viejos.
  const month = todayKey().slice(0, 7);
  const [team, allBookings, allSales] = await Promise.all([getTeamWithCommissions(), getBookings(), getProductSales()]);
  const bookings = allBookings.filter((b) => b.status === "atendido" && b.date.startsWith(month));
  const sales = allSales.filter((s) => s.date.startsWith(month));
  document.getElementById("commissions-tbody").innerHTML = team.length
    ? team
        .map((t) => {
          const tBookings = bookings.filter((b) => b.professional === t.name);
          const serviceRevenue = tBookings.reduce((sum, b) => sum + Number(b.price), 0);
          const tSales = sales.filter((s) => s.professional === t.name);
          const productRevenue = tSales.reduce((sum, s) => sum + Number(s.total), 0);
          const rate = t.commission_rate !== undefined && t.commission_rate !== null ? t.commission_rate : 40;
          const commission = Math.round(((serviceRevenue + productRevenue) * rate) / 100);
          return `<tr><td><b>${escapeHtml(t.name)}</b></td><td>${tBookings.length}</td><td>${fmtPrice(serviceRevenue)}</td><td>${fmtPrice(productRevenue)}</td><td><input type="number" class="status-select" style="width:64px" value="${rate}" min="0" max="99" step="1" data-change="updateCommissionRate" data-args='["${t.id}","$value"]'> %</td><td><b style="color:var(--gold)">${fmtPrice(commission)}</b></td></tr>`;
        })
        .join("")
    : '<tr><td colspan="6"><div class="empty-state">Todavía no cargaste barberos arriba, en Equipo de barberos.</div></td></tr>';
}
async function updateCommissionRate(id, value) {
  const rate = Number(value);
  // El atributo max="99" del input ya frena las flechitas del campo,
  // pero no impide escribir "120" a mano y que el navegador lo acepte
  // igual — la validación real tiene que estar acá.
  if (!Number.isFinite(rate) || rate < 0 || rate >= 100) {
    toast("La comisión tiene que ser un número entre 0 y 99%");
    renderCommissions();
    return;
  }
  if (await sbUpdate("team", id, { commission_rate: rate })) renderCommissions();
}

async function populateSaleSelects() {
  const products = await getProducts();
  document.getElementById("sale-product").innerHTML = products
    .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (stock: ${p.stock})</option>`)
    .join("");
  const profs = await getProfessionalNames();
  document.getElementById("sale-professional").innerHTML = profs
    .map((p) => `<option>${escapeHtml(p)}</option>`)
    .join("");
}
async function registerProductSale() {
  const productId = document.getElementById("sale-product").value;
  const qty = Number(document.getElementById("sale-qty").value) || 1;
  const professional = document.getElementById("sale-professional").value;
  const product = (await getProducts()).find((p) => p.id === productId);
  if (!product) {
    toast("Cargá al menos un producto en la pestaña Landing");
    return;
  }
  if (qty > Number(product.stock)) {
    toast("No hay stock suficiente para esa cantidad");
    return;
  }
  const sale = await sbInsert("product_sales", {
    product_id: productId,
    product_name: product.name,
    price: product.price,
    qty,
    total: product.price * qty,
    professional,
    sale_date: todayKey(),
  });
  if (!sale) return;
  await sbUpdate("products", productId, { stock: product.stock - qty });
  document.getElementById("sale-qty").value = 1;
  renderVentasTab();
  toast("Venta registrada, stock actualizado");
}
async function deleteProductSale(id) {
  if (!confirm("¿Eliminar este registro de venta? El stock no se repone automáticamente.")) return;
  if (await sbDelete("product_sales", id)) {
    renderProductSalesTable();
    renderCommissions();
  }
}
async function renderProductSalesTable() {
  const sales = (await getProductSales()).slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 25);
  document.getElementById("product-sales-tbody").innerHTML = sales.length
    ? sales
        .map(
          (s) =>
            `<tr><td>${fmtDate(s.date)}</td><td>${escapeHtml(s.productName)}</td><td>${s.qty}</td><td>${escapeHtml(s.professional)}</td><td>${fmtPrice(s.total)}</td><td><button class="btn btn-danger btn-sm" data-click="deleteProductSale" data-args='["${s.id}"]'>Eliminar</button></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="6"><div class="empty-state">Todavía no se registraron ventas.</div></td></tr>';
}

/* ---------- Stock ---------- */
async function renderStockTab() {
  const [products, sales] = await Promise.all([getProducts(), getProductSales()]);
  const low = products.filter(isStockAlert);
  const stockValue = products.reduce((sum, p) => sum + Number(p.stock) * Number(p.price), 0);
  const month = todayKey().slice(0, 7);
  const monthSales = sales
    .filter((sale) => sale.date.startsWith(month))
    .reduce((sum, sale) => sum + Number(sale.total), 0);
  document.getElementById("stock-kpi-grid").innerHTML = [
    ["Unidades disponibles", products.reduce((sum, p) => sum + Number(p.stock), 0), ""],
    ["Productos con alerta", low.length, low.length ? "danger" : ""],
    ["Valor del inventario", fmtPrice(stockValue), "gold"],
    ["Ventas del mes", fmtPrice(monthSales), "neon"],
  ]
    .map((item) => `<div class="kpi-card ${item[2]}"><div class="label">${item[0]}</div><div class="value">${item[1]}</div></div>`)
    .join("");
  const alertCard = document.getElementById("stock-alert-card");
  alertCard.classList.toggle("hidden", low.length === 0);
  document.getElementById("stock-alert-count").textContent = `${low.length} ${low.length === 1 ? "producto" : "productos"}`;
  document.getElementById("stock-alert-grid").innerHTML = low
    .map((p) => `<div class="stock-alert-item"><b>${escapeHtml(p.name)}</b><strong>${Number(p.stock)} u.</strong><button class="btn btn-danger btn-sm" data-click="goRestockProduct" data-args='["${p.id}"]'>Reponer</button></div>`)
    .join("");

  const productSelect = document.getElementById("stock-movement-product");
  productSelect.innerHTML = products.length
    ? products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (actual: ${p.stock})</option>`).join("")
    : '<option value="">No hay productos cargados</option>';
  document.getElementById("stock-products-grid").innerHTML = products.length
    ? products.map((p) => {
        const isLow = isStockAlert(p);
        return `<div class="stock-item ${isLow ? "is-low" : ""}"><div><b>${escapeHtml(p.name)}</b></div><strong>${p.stock} u.</strong><small>${isLow ? "Reponer pronto" : "Stock disponible"}</small></div>`;
      }).join("")
    : '<div class="empty-state">Todavía no cargaste productos en Landing.</div>';
  renderStockMovements();
}

function isStockAlert(product) {
  const stock = Number(product.stock);
  const threshold = Number(product.lowStockThreshold);
  return stock <= 0 || (Number.isFinite(threshold) && threshold > 0 && stock <= threshold);
}

async function updateStockMovementHint() {
  const isAdjustment = document.getElementById("stock-movement-type").value === "ajuste";
  const label = document.getElementById("stock-movement-quantity-label");
  const input = document.getElementById("stock-movement-quantity");
  label.textContent = isAdjustment ? "Nuevo stock contado" : "Cantidad a ingresar";
  input.min = isAdjustment ? "0" : "1";
  input.value = isAdjustment ? (await getProducts()).find((p) => p.id === document.getElementById("stock-movement-product").value)?.stock || 0 : 1;
}

async function registerStockMovement() {
  const productId = document.getElementById("stock-movement-product").value;
  const type = document.getElementById("stock-movement-type").value;
  const quantity = Number(document.getElementById("stock-movement-quantity").value);
  const note = document.getElementById("stock-movement-note").value.trim();
  const product = (await getProducts()).find((p) => p.id === productId);
  if (!product || !Number.isFinite(quantity) || quantity < 0 || (type === "ingreso" && quantity < 1)) {
    toast("Completá un movimiento válido");
    return;
  }
  const currentStock = Number(product.stock) || 0;
  const delta = type === "ajuste" ? quantity - currentStock : quantity;
  if (type === "ajuste" && delta === 0) {
    toast("El stock contado no cambió");
    return;
  }
  await sbUpdate("products", productId, { stock: currentStock + delta });
  await sbInsert("stock_movements", {
    product_id: productId, product_name: product.name, type, quantity: delta, note,
    movement_date: todayKey(),
  });
  document.getElementById("stock-movement-note").value = "";
  renderStockTab();
  toast("Stock actualizado");
}

async function renderStockMovements() {
  const [stockMovs, sales] = await Promise.all([getStockMovements(), getProductSales()]);
  const movements = [
    ...stockMovs,
    ...sales.map((sale) => ({ ...sale, type: "venta", quantity: -Number(sale.qty), note: `Barberos · ${sale.professional}` })),
  ].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
  document.getElementById("stock-movements-tbody").innerHTML = movements.length
    ? movements.map((movement) => `<tr><td>${fmtDate(movement.date)}</td><td>${escapeHtml(movement.productName)}</td><td><span class="stock-movement-type ${movement.type}">${movement.type === "ingreso" ? "Ingreso" : movement.type === "ajuste" ? "Ajuste" : "Venta"}</span></td><td class="${movement.quantity < 0 ? "stock-out" : "stock-in"}">${movement.quantity > 0 ? "+" : ""}${movement.quantity}</td><td>${escapeHtml(movement.note || "-")}</td></tr>`).join("")
    : '<tr><td colspan="5"><div class="empty-state">Todavía no hay movimientos registrados.</div></td></tr>';
}

/* ================================================================
  CLIENTES (CRM)
================================================================ */
function renderClientesTab() {
  renderClients();
}
function goRestockProduct(id) {
  setAdminTab("landing");
  setTimeout(() => openProductForm(id), 60);
}

async function getClientsList() {
  const bookings = (await getBookings()).filter((b) => b.status !== "cancelado");
  const map = {};
  bookings.forEach((b) => {
    const key = b.clientPhone && b.clientPhone !== "-" ? b.clientPhone : b.clientName;
    if (!map[key]) map[key] = { phone: b.clientPhone, name: b.clientName, visits: [], totalSpent: 0 };
    map[key].visits.push(b);
    map[key].totalSpent += Number(b.price) || 0;
    map[key].name = b.clientName;
  });
  return Object.values(map).map((c) => {
    const counts = {};
    c.visits.forEach((v) => (counts[v.serviceTitle] = (counts[v.serviceTitle] || 0) + 1));
    const preferred = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const lastVisit = c.visits.slice().sort((a, b) => ((a.date + a.time < b.date + b.time) ? 1 : -1))[0];
    return {
      phone: c.phone,
      name: c.name,
      visitsCount: c.visits.length,
      preferredService: preferred ? preferred[0] : "-",
      lastVisitDate: lastVisit ? lastVisit.date : "-",
      totalSpent: c.totalSpent,
    };
  });
}

/* ================================================================
  PLAN 3: GESTIÓN DE USUARIOS (Supabase Auth)
  Admin puede crear, editar y eliminar empleados.
================================================================ */

async function createUser() {
  if (window.userRole !== "admin") {
    toast("Solo admins pueden crear usuarios");
    return;
  }

  const email = document.getElementById("new-user-email").value.trim();
  const role = document.getElementById("new-user-role").value;
  const professionalName = document.getElementById("new-user-professional-name").value.trim();

  if (!email) {
    document.getElementById("user-err").textContent = "Completa el correo";
    document.getElementById("user-err").style.display = "block";
    return;
  }

  try {
    const response = await adminFetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, role, professionalName }),
    });
    if (response.status === 401) return handleExpiredSession();

    if (!response.ok) {
      // Si el servidor no devolvió JSON válido (por ejemplo, se reinició a
      // mitad de la petición mientras estaba en modo desarrollo con
      // --watch), .json() tira su propio error de parseo — nos quedamos
      // con el mensaje genérico en vez de mostrar ese error crudo.
      let message = "Error creando usuario";
      try {
        const error = await response.json();
        message = error.error || message;
      } catch {}
      throw new Error(message);
    }

    document.getElementById("user-err").style.display = "none";
    document.getElementById("new-user-email").value = "";
    document.getElementById("new-user-role").value = "employee";
    document.getElementById("new-user-professional-name").value = "";

    toast(`✅ Invitación enviada a ${email}`);
    loadUsersList();
  } catch (error) {
    console.error("Error creando usuario:", error);
    document.getElementById("user-err").textContent = error.message;
    document.getElementById("user-err").style.display = "block";
  }
}

async function deleteUser(userId, email) {
  if (window.userRole !== "admin") {
    toast("Solo admins pueden eliminar usuarios");
    return;
  }

  if (!confirm(`¿Estás seguro de que querés eliminar a ${email}?`)) return;

  try {
    const response = await adminFetch(`/api/admin/users/${userId}`, {
      method: "DELETE",
    });
    if (response.status === 401) return handleExpiredSession();

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || "Error eliminando usuario");
    }

    toast(`✅ Usuario ${email} eliminado`);
    loadUsersList();
  } catch (error) {
    console.error("Error eliminando usuario:", error);
    toast("❌ " + error.message);
  }
}

async function changeUserRole(userId, newRole, email) {
  if (window.userRole !== "admin") {
    toast("Solo admins pueden cambiar roles");
    return;
  }

  try {
    const response = await adminFetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    if (response.status === 401) return handleExpiredSession();

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || "Error cambiando rol");
    }

    toast(`✅ Rol de ${email} actualizado a ${newRole}`);
    loadUsersList();
  } catch (error) {
    console.error("Error cambiando rol:", error);
    toast("❌ " + error.message);
  }
}

async function loadUsersList() {
  if (window.userRole !== "admin") return;

  try {
    const response = await adminFetch("/api/admin/users");
    if (response.status === 401) return handleExpiredSession();

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const body = await response.json();
        if (body?.error) detail = body.error;
      } catch {}
      throw new Error(detail);
    }

    const users = await response.json();
    updateUsersList(users);
  } catch (error) {
    console.error("Error cargando usuarios:", error);
    document.getElementById("users-list").innerHTML = `<p style="color: var(--danger)">Error cargando usuarios: ${escapeHtml(error.message)}</p>`;
  }
}

function updateUsersList(users) {
  const container = document.getElementById("users-list");

  if (!users || users.length === 0) {
    container.innerHTML = "<p style='color: var(--text-dim)'>No hay usuarios</p>";
    return;
  }

  container.innerHTML = users
    .map(
      (user) =>
        `<div style="padding: 12px; border: 1px solid var(--border); border-radius: 6px; margin-bottom: 8px">
      <p style="margin: 0; font-weight: 500">${escapeHtml(user.professional_name || user.email)}</p>
      <p style="margin: 4px 0 10px; font-size: 12px; color: var(--text-dim)">Rol: ${user.role}</p>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <select style="padding: 6px; border-radius: 4px; border: 1px solid var(--border); background: var(--card-2); color: var(--text)" data-change="changeUserRole" data-args='["${user.id}","$value",${escapeHtml(JSON.stringify(user.email))}]'>
          <option value="">Cambiar rol...</option>
          <option value="employee" ${user.role === "employee" ? "selected" : ""}>Empleado</option>
          <option value="admin" ${user.role === "admin" ? "selected" : ""}>Admin</option>
        </select>
        <button class="btn btn-danger btn-sm" data-click="deleteUser" data-args='["${user.id}",${escapeHtml(JSON.stringify(user.email))}]'>
          Eliminar
        </button>
      </div>
    </div>`,
    )
    .join("");
}

// Cargar usuarios cuando se abre el tab
async function renderClients() {
  const search = (document.getElementById("client-search").value || "").toLowerCase();
  let clients = await getClientsList();
  if (search)
    clients = clients.filter(
      (c) => c.name.toLowerCase().includes(search) || (c.phone || "").includes(search),
    );
  clients.sort((a, b) => b.visitsCount - a.visitsCount);
  // El teléfono/nombre viene de reservas públicas, sin login (bookings:
  // public insert permite a cualquier anónimo cargarlos) — nunca hay que
  // interpolarlo directo dentro de un atributo onclick="...('${...}')":
  // alguien podría reservar con un nombre/teléfono armado para romper
  // las comillas y meter JS que se ejecuta apenas un empleado abre esta
  // pestaña. Por eso va como atributo data-* (donde HTML lo trata como
  // texto, no como código) y un único listener delegado en vez de un
  // onclick por fila.
  document.getElementById("clients-tbody").innerHTML = clients.length
    ? clients
        .map(
          (c) =>
            `<tr><td><b>${escapeHtml(c.name)}</b></td><td>${escapeHtml(c.phone || "-")}</td><td>${c.visitsCount}</td><td>${escapeHtml(c.preferredService)}</td><td>${fmtDate(c.lastVisitDate)}</td><td>${fmtPrice(c.totalSpent)}</td><td><button class="btn btn-ghost btn-sm" data-client-key="${escapeHtml(c.phone || c.name)}">Ver ficha</button></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="7"><div class="empty-state">Todavía no hay clientes con turnos registrados.</div></td></tr>';
}
document.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-client-key]");
  if (btn) openClientModal(btn.dataset.clientKey);
});

let currentClientKey = null;
async function openClientModal(clientKey) {
  currentClientKey = clientKey;
  const client = (await getClientsList()).find((c) => (c.phone || c.name) === currentClientKey);
  if (!client) return;
  document.getElementById("client-modal-name").textContent = client.name;
  document.getElementById("client-modal-summary").innerHTML =
    `<div><b>Teléfono:</b> ${escapeHtml(client.phone || "-")}</div>` +
    `<div><b>Visitas:</b> ${client.visitsCount}</div>` +
    `<div><b>Servicio preferido:</b> ${escapeHtml(client.preferredService)}</div>` +
    `<div><b>Última visita:</b> ${fmtDate(client.lastVisitDate)}</div>` +
    `<div><b>Total gastado:</b> ${fmtPrice(client.totalSpent)}</div>`;
  document.getElementById("client-modal-notes").value = (await getClientNotes())[currentClientKey] || "";
  document.getElementById("client-overlay").classList.add("active");
}
function closeClientModal() {
  document.getElementById("client-overlay").classList.remove("active");
}
async function saveClientNote() {
  await saveClientNoteDb(currentClientKey, document.getElementById("client-modal-notes").value.trim());
  closeClientModal();
  toast("Notas guardadas");
}

document
  .getElementById("svc-image")
  .addEventListener("change", handleServiceImage);
document
  .getElementById("cfg-logo")
  .addEventListener("change", handleLogoImage);