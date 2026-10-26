// Completa el HTML del sitio público con los datos de una barbería, del
// lado del servidor (B5b + punto 5 de B3b). Lo usa la Edge Function de
// Netlify (netlify/edge-functions/business-html.js) antes de entregar la
// página; acá es una función pura (texto entra, texto sale) para poder
// testearla sin Netlify (tests/business-html.test.mjs).
//
// Por qué: WhatsApp, Instagram y Facebook no ejecutan JavaScript — si el
// HTML no trae título/descripción/imagen, la vista previa del link sale
// genérica. Y para la velocidad: con la foto principal ya en el HTML, el
// navegador la empieza a bajar enseguida, sin esperar a app.js ni a los
// datos (era ~4 s de espera en celular).
//
// Todo lo que viene de la base se escapa: los textos los escribe cada
// negocio desde su panel.

const SAFE_URL = /^https:\/\/[^\s"'()<>\\`]+$/i;
export const safeHttpsUrl = (url) => (typeof url === "string" && SAFE_URL.test(url.trim()) ? url.trim() : "");

export const escapeHtml = (str) =>
  String(str ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);

// Igual que safeInlineHtml() de app.js: el título del inicio puede tener
// <em>, <strong> y <br>; lo demás se escapa.
const safeInlineHtml = (str) =>
  escapeHtml(str).replace(/&lt;(\/?)(em|strong|br)\s*\/?&gt;/gi, (_, slash, tag) => `<${slash}${tag.toLowerCase()}>`);

const stripTags = (str) => String(str ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

// JSON dentro de <script type="application/json">: "<" escapado para que
// ningún texto pueda cerrar la etiqueta (</script>).
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
const jsonForScript = (value) =>
  JSON.stringify(value).replace(/</g, "\\u003c").replaceAll(LS, "\\u2028").replaceAll(PS, "\\u2029");

// El primer segmento de la ruta (/negocio-x/... -> "negocio-x"); la raíz
// es negocio-1, igual que resolveBusinessFromUrl() en app.js.
export function slugFromPath(pathname) {
  const segment = pathname.split("/").filter(Boolean)[0] || "negocio-1";
  return /^[a-z0-9-]{1,60}$/.test(segment) ? segment : null;
}

export function businessMeta(biz, pageUrl) {
  const name = stripTags(biz.name) || "Studio Reservas";
  const title = `${name} — Reservá tu turno online`;
  const description = (stripTags(biz.hero_desc) ||
    `Reservá tu turno en ${name}: elegí el servicio, el profesional y el horario en segundos.`).slice(0, 160);
  const gallery = (Array.isArray(biz.gallery) ? biz.gallery : []).map(safeHttpsUrl).filter(Boolean);
  const image = gallery[0] || safeHttpsUrl(biz.logo_url);
  const canonical = pageUrl.origin + pageUrl.pathname;
  return { name, title, description, image, gallery, canonical };
}

function jsonLd(biz, meta) {
  const data = { "@context": "https://schema.org", "@type": "HairSalon", name: meta.name, url: meta.canonical };
  if (meta.image) data.image = meta.image;
  const phone = String(biz.whatsapp || "").replace(/\D/g, "");
  if (phone) data.telephone = "+" + phone;
  if (stripTags(biz.address)) data.address = { "@type": "PostalAddress", streetAddress: stripTags(biz.address), addressCountry: "AR" };
  return data;
}

// Reemplaza el contenido de la etiqueta con ese id, si la página la tiene
// (las páginas propias pueden no tenerla: entonces no se toca nada).
function replaceById(html, tag, id, innerHtml) {
  const re = new RegExp(`(<${tag}\\b[^>]*\\bid="${id}"[^>]*>)[\\s\\S]*?(</${tag}>)`);
  return re.test(html) ? html.replace(re, (_, open, close) => `${open}${innerHtml}${close}`) : html;
}

export function injectBusinessHtml(html, biz, { pageUrl, isCurrent }) {
  const meta = businessMeta(biz, pageUrl);
  let out = html;

  // <head>: título, descripción, canónica.
  out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  out = out.replace(/(<meta name="description" content=")[^"]*(")/, `$1${escapeHtml(meta.description)}$2`);
  out = out.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${escapeHtml(meta.canonical)}$2`);

  const head = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtml(meta.name)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonical)}" />`,
    `<meta property="og:locale" content="es_AR" />`,
    `<meta name="twitter:card" content="${meta.image ? "summary_large_image" : "summary"}" />`,
  ];
  if (meta.image) {
    head.push(`<meta property="og:image" content="${escapeHtml(meta.image)}" />`);
    // La foto principal, pedida desde la primera línea y con prioridad alta.
    if (meta.gallery[0]) head.push(`<link rel="preload" as="image" href="${escapeHtml(meta.gallery[0])}" fetchpriority="high" />`);
  }
  head.push(`<script type="application/ld+json">${jsonForScript(jsonLd(biz, meta))}</script>`);
  // Datos del negocio para app.js: con esto no vuelve a pedirlos (dos
  // viajes menos). type="application/json" no se ejecuta (y el CSP no lo
  // bloquea): es solo un dato.
  head.push(`<script type="application/json" id="initial-business">${jsonForScript({ ...biz, is_current: isCurrent })}</script>`);
  out = out.replace("</head>", `    ${head.join("\n    ")}\n  </head>`);

  // Inicio ya armado: primera foto, título y descripción (si la página
  // tiene esas etiquetas — la plantilla compartida sí).
  if (meta.gallery[0]) {
    out = replaceById(
      out,
      "div",
      "hero-gallery",
      `<div class="gallery-main"><img src="${escapeHtml(meta.gallery[0])}" alt="Foto de fondo 1" class="active" fetchpriority="high" decoding="async"></div>`,
    );
  }
  if (biz.hero_title) out = replaceById(out, "h1", "hero-title", safeInlineHtml(biz.hero_title));
  if (biz.hero_desc) out = replaceById(out, "p", "hero-desc", escapeHtml(biz.hero_desc));
  out = replaceById(out, "span", "nav-brand-name", escapeHtml(meta.name));
  // Marca la página como "ya armada por el servidor": el CSS no muestra la
  // pantalla de carga (taparía un inicio que ya está listo y demoraba la
  // foto principal ~0,4 s). Sin la Edge Function, el spinner sigue igual.
  out = out.replace(/<html\b([^>]*)>/, (m, attrs) => (/class="/.test(attrs) ? m.replace('class="', 'class="ssr ') : `<html${attrs} class="ssr">`));
  return out;
}

// robots.txt y sitemap.xml por dominio. En el dominio compartido de la
// plataforma, el sitemap solo lista la raíz: listar todos los slugs
// publicaría la lista de clientes (que B4b justamente cerró).
export function robotsTxt(origin) {
  return `User-agent: *\nDisallow: /api/\nDisallow: /mantenimiento/\n\nSitemap: ${origin}/sitemap.xml\n`;
}
export function sitemapXml(origin) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${escapeHtml(origin)}/</loc><changefreq>weekly</changefreq></url>\n</urlset>\n`;
}
