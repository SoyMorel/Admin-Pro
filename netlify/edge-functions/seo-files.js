// Edge Function de Netlify (B5b): robots.txt y sitemap.xml con el dominio
// por el que se entró (cada barbería con dominio propio tiene el suyo). El
// contenido lo arma scripts/lib/business-html.mjs.
import { robotsTxt, sitemapXml } from "../../scripts/lib/business-html.mjs";

export default (request) => {
  const url = new URL(request.url);
  const origin = url.origin;
  if (url.pathname === "/sitemap.xml") {
    return new Response(sitemapXml(origin), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
  }
  return new Response(robotsTxt(origin), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
};

export const config = { path: ["/robots.txt", "/sitemap.xml"], onError: "bypass" };
