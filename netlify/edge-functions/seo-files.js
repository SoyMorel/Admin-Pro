// Edge Function de Netlify (B5b): robots.txt y sitemap.xml con el dominio
// por el que se entró (cada barbería con dominio propio tiene el suyo). El
// contenido lo arma scripts/lib/business-html.mjs.
//
// En el sitio del demo (DEMO_MODE=true, ver scripts/lib/demo-mode.mjs)
// robots.txt bloquea todo y el sitemap sale vacío: el demo no se indexa.
import { robotsTxt, sitemapXml } from "../../scripts/lib/business-html.mjs";
import { isDemoMode, DEMO_ROBOTS_TXT } from "../../scripts/lib/demo-mode.mjs";

export default (request) => {
  const url = new URL(request.url);
  const origin = url.origin;
  const demo = isDemoMode({ DEMO_MODE: Netlify.env.get("DEMO_MODE") });
  const extra = demo ? { "x-robots-tag": "noindex, nofollow" } : {};
  if (url.pathname === "/sitemap.xml") {
    const body = demo
      ? '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>\n'
      : sitemapXml(origin);
    return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600", ...extra } });
  }
  return new Response(demo ? DEMO_ROBOTS_TXT : robotsTxt(origin), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600", ...extra } });
};

export const config = { path: ["/robots.txt", "/sitemap.xml"], onError: "bypass" };
