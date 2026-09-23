// scripts/lib/origin-allowlist.mjs
//
// Lógica pura (sin red, sin caché) para decidir qué orígenes puede
// llamar a las rutas protegidas de server.js. Separada del middleware
// de Express (que sí cachea y consulta la base) para poder testearla
// con node --test sin necesitar Supabase real — ver tests/origin-allowlist.test.mjs.

// Sin "www." adelante, en minúsculas — así "MiDominio.com" y
// "www.midominio.com" guardados en la base normalizan al mismo valor.
export function normalizeDomain(domain) {
  return String(domain || "").trim().toLowerCase().replace(/^www\./, "");
}

// appOrigin: el origen propio de la app (APP_ORIGIN), tal cual.
// allowedOriginsEnv: string separada por comas (ALLOWED_ORIGINS).
// customDomains: array de strings crudos de businesses.custom_domain
// (pueden venir con o sin "www.", eso se normaliza acá).
export function buildAllowedOriginsSet({ appOrigin, allowedOriginsEnv, customDomains }) {
  const set = new Set();
  if (appOrigin) set.add(appOrigin);

  for (const raw of String(allowedOriginsEnv || "").split(",")) {
    const trimmed = raw.trim();
    if (trimmed) set.add(trimmed);
  }

  for (const domain of customDomains || []) {
    const bare = normalizeDomain(domain);
    if (!bare) continue;
    // Dominio propio: siempre https (no hay forma de pedirle a un
    // cliente que use http, y mezclar esquemas solo abre la puerta a
    // que alguien intente pasar por http a propósito).
    set.add(`https://${bare}`);
    set.add(`https://www.${bare}`);
  }

  return set;
}

// El header Origin, cuando el navegador lo manda, es siempre
// "esquema://host[:puerto]" exacto — sin path, sin barra final. Por eso
// alcanza una comparación de igualdad de string contra el set: no hace
// falta parsear URLs ni comparar por partes.
export function isOriginAllowed(requestOrigin, allowedSet) {
  return Boolean(requestOrigin) && allowedSet.has(requestOrigin);
}
