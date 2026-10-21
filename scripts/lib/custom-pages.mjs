// Páginas personalizadas por negocio (custom-pages/<slug>/index.html) en
// el hosting estático de Netlify.
//
// Netlify sirve cualquier ruta sin archivo con la regla general
// "/* -> /index.html" de netlify.toml, sin pasar por server.js — así que
// la elección de página propia que hace server.js (resolveSlugForRequest)
// nunca corría en producción. El build genera dist/_redirects con una
// regla por negocio con página propia; Netlify procesa _redirects ANTES
// que las reglas de netlify.toml, y como las reglas son 200 sin "!", un
// archivo que existe de verdad (/app.js, /Icons/...) se sigue sirviendo
// tal cual y no se reescribe.

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const SLUG_RE = /^[a-z0-9-]+$/;

export function listCustomPageSlugs(customPagesDir) {
  if (!existsSync(customPagesDir)) return [];
  return readdirSync(customPagesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && SLUG_RE.test(d.name))
    .filter((d) => existsSync(path.join(customPagesDir, d.name, "index.html")))
    .map((d) => d.name)
    .sort();
}

// domainsBySlug: { slug: "mi-barberia.com" } (sin protocolo ni www., como
// lo guarda scripts/add-domain.mjs). Un dominio propio sirve la página
// propia en su raíz y en cualquier ruta, con y sin www.
export function buildCustomPageRedirects(slugs, domainsBySlug = {}) {
  const lines = [];
  for (const slug of slugs) {
    const target = `/custom-pages/${slug}/index.html`;
    lines.push(`/${slug}  ${target}  200`, `/${slug}/*  ${target}  200`);
    const domain = domainsBySlug[slug];
    if (domain) {
      for (const host of [domain, `www.${domain}`]) {
        lines.push(`https://${host}/*  ${target}  200`, `http://${host}/*  ${target}  200`);
      }
    }
  }
  return lines.length ? lines.join("\n") + "\n" : "";
}

// Mismo versionado que index.html (ver build-static.mjs): /app.js y los CSS
// se cachean un año como "immutable", así que sin "?v=" una página propia
// seguiría usando el app.js viejo después de cada deploy.
export function versionAssetRefs(html, version, slug) {
  let out = html
    .replaceAll('src="/app.js"', `src="/app.js?v=${version}"`)
    .replaceAll('href="/styles.css"', `href="/styles.css?v=${version}"`);
  if (slug) {
    out = out.replaceAll(
      `href="/custom-pages/${slug}/styles.css"`,
      `href="/custom-pages/${slug}/styles.css?v=${version}"`,
    );
  }
  return out;
}
