// Edge Function de Netlify (B5b): completa el HTML de cada barbería antes de
// entregarlo — título, descripción, vista previa para WhatsApp/Instagram
// (Open Graph), datos para Google (JSON-LD), la foto principal y los datos
// del negocio para app.js. La lógica vive en scripts/lib/business-html.mjs
// (testeada en tests/business-html.test.mjs); esto solo busca el negocio y
// la aplica.
//
// Regla de oro: si algo falla o tarda (Supabase lento, un error), se
// entrega la página tal cual, sin agregados — nunca se rompe el sitio por
// esto. Corre en Deno (no en Node), en los servidores de Netlify.
import { injectBusinessHtml, slugFromPath } from "../../scripts/lib/business-html.mjs";

// Mismos valores públicos que index.html (window.SUPABASE_CONFIG): la clave
// "publishable" es pública por diseño. Se pueden pisar con variables de
// entorno de Netlify si algún día cambian.
const SUPABASE_URL = Netlify.env.get("SUPABASE_URL") || "https://lzjezebbvzbdrmtgmphk.supabase.co";
const SUPABASE_KEY = Netlify.env.get("SUPABASE_ANON_KEY") || "sb_publishable_WBEVzfG8Xjlvkyp8ehjNDA_ytYA1iDk";
const TIMEOUT_MS = 1500;
const CACHE_MS = 60_000;

// Caché en memoria, mientras el servidor de Netlify esté "despierto": evita
// preguntarle a Supabase en cada visita. 60 s: un cambio del panel tarda
// como mucho un minuto en verse en la vista previa.
const cache = new Map();

async function rpc(fn, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${fn}: HTTP ${res.status}`);
  return res.json();
}

async function findBusiness(host, slug) {
  const key = `${host}|${slug}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const [byDomain, bySlug] = await Promise.all([
    rpc("get_business_by_domain", { p_domain: host }),
    slug ? rpc("get_business_by_slug", { p_slug: slug }) : Promise.resolve([]),
  ]);
  const biz = byDomain?.[0] || bySlug?.[0] || null;
  const isCurrent = biz ? await rpc("business_is_current", { p_business_id: biz.id }) : null;
  const value = biz ? { biz, isCurrent } : null;
  cache.set(key, { at: Date.now(), value });
  return value;
}

export default async (request, context) => {
  if (request.method !== "GET") return;
  const response = await context.next();
  try {
    if (!(response.headers.get("content-type") || "").includes("text/html") || response.status !== 200) return response;
    const url = new URL(request.url);
    const found = await findBusiness(url.hostname, slugFromPath(url.pathname));
    if (!found) return response;
    const html = injectBusinessHtml(await response.text(), found.biz, { pageUrl: url, isCurrent: found.isCurrent });
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("etag");
    return new Response(html, { status: response.status, headers });
  } catch (err) {
    console.error("business-html:", err.message);
    return response;
  }
};

export const config = {
  path: "/*",
  // Solo páginas: nada de archivos, API, panel de mantenimiento ni páginas
  // propias por ruta directa (esas se completan igual cuando se piden por
  // /<slug>, que es como llegan los visitantes).
  excludedPath: [
    "/api/*", "/.netlify/*", "/fonts/*", "/Icons/*", "/mantenimiento/*", "/custom-pages/*",
    "/*.js", "/*.css", "/*.png", "/*.jpg", "/*.jpeg", "/*.webp", "/*.svg", "/*.ico", "/*.woff2",
    "/*.txt", "/*.xml", "/*.json", "/*.html",
  ],
  onError: "bypass",
};
