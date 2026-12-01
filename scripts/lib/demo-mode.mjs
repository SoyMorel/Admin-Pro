// Modo prueba del deploy demo (DEMO_MODE=true en las variables de entorno
// de ESE sitio de Netlify, nunca en el de los clientes).
//
// Con el modo prueba activo:
//   - las reservas del sitio público se simulan: el navegador no las manda
//     y el servidor responde "ok" sin escribir nada (ni siquiera el
//     contador de intentos);
//   - ningún botón abre el WhatsApp del negocio (se muestra la vista
//     previa del mensaje) y al final aparece la invitación de Matriz Lab;
//   - todo el sitio va con noindex (meta, cabecera X-Robots-Tag y
//     robots.txt que bloquea todo).
// Sin la variable, la plantilla funciona exactamente igual que antes.
//
// La base además bloquea por su cuenta las escrituras anónimas al negocio
// demo (migración 0047): esto es la capa de la web, aquella la de la base.

export const DEMO_CTA_URL = "https://wa.me/5491138678859";
export const DEMO_CTA_TEXT = "Así de fácil le llegaría a tu negocio. ¿Lo querés para el tuyo?";

export function isDemoMode(env = {}) {
  const v = String(env.DEMO_MODE ?? "").trim().toLowerCase();
  return v === "true" || v === "1";
}

const ROBOTS_META = '<meta name="robots" content="noindex, nofollow" />';
const DEMO_META = '<meta name="sr-demo-mode" content="1" />';

// Marca el HTML como demo: noindex + la señal que lee app.js. Reemplaza un
// meta robots que ya exista (legales.html trae "noindex") para no duplicarlo.
export function applyDemoModeHtml(html) {
  let out = String(html).replace(/<meta\s+name="robots"[^>]*>\s*/gi, "");
  const tags = `${ROBOTS_META}\n    ${DEMO_META}\n  `;
  if (/<\/head>/i.test(out)) return out.replace(/<\/head>/i, `  ${tags}</head>`);
  return tags + out;
}

export const DEMO_ROBOTS_TXT = "User-agent: *\nDisallow: /\n";

// Archivo _headers de Netlify: se suma a las cabeceras de netlify.toml.
export const DEMO_NETLIFY_HEADERS = "/*\n  X-Robots-Tag: noindex, nofollow\n";
