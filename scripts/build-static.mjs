// scripts/build-static.mjs
//
// Arma la carpeta dist/ con SOLO lo que tiene que quedar público en un
// hosting estático (Netlify, Vercel). No es un build en el sentido de
// bundler/transpilador — el proyecto sigue siendo HTML/CSS/JS planos,
// esto solo copia archivos. La razón de que exista: si se publicara la
// raíz del repo tal cual, server.js, package.json, scripts/ y las
// migraciones SQL de supabase/ quedarían descargables por cualquiera —
// no tienen secretos adentro (esos viven en variables de entorno), pero
// sí exponen cómo está armada la lógica del servidor sin necesidad.
//
// Uso: node scripts/build-static.mjs

import "dotenv/config";
import { cpSync, rmSync, mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { listCustomPageSlugs, buildCustomPageRedirects, versionAssetRefs } from "./lib/custom-pages.mjs";
import { isDemoMode, applyDemoModeHtml, DEMO_ROBOTS_TXT, DEMO_NETLIFY_HEADERS } from "./lib/demo-mode.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

const files = [
  "index.html", "app.js", "admin.js", "styles.css", "404.html", "404.js",
  "legales.html", "legales.js", "legales.css", "robots.txt",
];
const dirs = ["Icons", "fonts", "custom-pages", "mantenimiento"];

for (const file of files) {
  const src = path.join(root, file);
  if (existsSync(src)) cpSync(src, path.join(dist, file));
  else console.warn(`(aviso) no se encontró ${file}, se omite`);
}
for (const dir of dirs) {
  const src = path.join(root, dir);
  if (!existsSync(src)) {
    console.warn(`(aviso) no se encontró la carpeta ${dir}, se omite`);
    continue;
  }
  // Filtra los .md: custom-pages/ tiene README.md y notas internas para
  // quien arma una página nueva (ver custom-pages/README.md) — no son
  // contenido para el sitio público, y antes de este cambio se
  // publicaban tal cual (cualquiera podía pedir
  // /custom-pages/README.md en el sitio en vivo).
  cpSync(src, path.join(dist, dir), {
    recursive: true,
    filter: (srcPath) => !srcPath.endsWith(".md"),
  });
}

// Versiona las referencias a app.js/styles.css con "?v=<commit>" para que
// netlify.toml pueda cachearlos agresivamente (immutable) sin que un
// negocio se quede viendo una versión vieja: cada deploy apunta a una URL
// distinta, así que la vieja nunca se vuelve a pedir. COMMIT_REF lo define
// Netlify solo en cada build; fuera de Netlify (build local) no existe, así
// que se usa la hora del build como fallback.
const version = (process.env.COMMIT_REF || String(Date.now())).slice(0, 10);
for (const htmlFile of ["index.html", "404.html", "legales.html"]) {
  const distPath = path.join(dist, htmlFile);
  if (!existsSync(distPath)) continue;
  const html = readFileSync(distPath, "utf8")
    .replace('href="/styles.css"', `href="/styles.css?v=${version}"`)
    .replace('href="styles.css"', `href="styles.css?v=${version}"`)
    .replace('src="/app.js"', `src="/app.js?v=${version}"`);
  writeFileSync(distPath, html);
}

// Minificación (B3c): saca espacios y comentarios de app.js, admin.js y
// styles.css en dist/ (el código fuente del repo no se toca). Sin renombrar
// variables: app.js y admin.js comparten nombres globales entre sí y con
// los onclick="..." del HTML, así que esos nombres tienen que quedar
// iguales. esbuild está en "dependencies" (no devDependencies) porque con
// NODE_ENV=production Netlify no instala las devDependencies; si igual
// falta, se publica sin minificar y se avisa, en vez de romper el deploy.
try {
  const esbuild = await import("esbuild");
  let saved = 0;
  for (const [file, loader] of [["app.js", "js"], ["admin.js", "js"], ["styles.css", "css"]]) {
    const distPath = path.join(dist, file);
    if (!existsSync(distPath)) continue;
    const source = readFileSync(distPath, "utf8");
    const { code } = await esbuild.transform(source, {
      loader,
      minifyWhitespace: true,
      minifySyntax: true,
      minifyIdentifiers: false,
      legalComments: "none",
      target: loader === "js" ? "es2020" : undefined,
    });
    writeFileSync(distPath, code);
    saved += source.length - code.length;
  }
  console.log(`minificado: ${Math.round(saved / 1024)} KB menos (sin comprimir)`);
} catch (err) {
  console.warn(`(aviso) no se minificó (${err.message}) — se publica sin minificar`);
}

// Páginas propias por negocio: versiona sus referencias a app.js/CSS y
// genera dist/_redirects para que Netlify las sirva (ver
// scripts/lib/custom-pages.mjs). Los dominios propios se leen de la base;
// si no se puede (sin variables de entorno, Supabase caído), se publica
// igual con las rutas por slug y se avisa — un dominio propio con página
// propia mostraría la plantilla compartida hasta el próximo deploy.
const customSlugs = listCustomPageSlugs(path.join(root, "custom-pages"));
for (const slug of customSlugs) {
  const distPath = path.join(dist, "custom-pages", slug, "index.html");
  writeFileSync(distPath, versionAssetRefs(readFileSync(distPath, "utf8"), version, slug));
}
const domainsBySlug = {};
if (customSlugs.length) {
  try {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) throw new Error("faltan SUPABASE_URL/SUPABASE_ANON_KEY");
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
    // Por RPC, igual que el sitio (la tabla no es legible con la clave
    // pública desde la migración 0044): una consulta por página propia.
    for (const slug of customSlugs) {
      const { data, error } = await sb.rpc("get_business_by_slug", { p_slug: slug }).maybeSingle();
      if (error) throw error;
      if (data?.custom_domain) domainsBySlug[slug] = data.custom_domain;
    }
  } catch (err) {
    console.warn(`(aviso) no se pudieron leer los dominios propios (${err.message}) — solo rutas por slug`);
  }
}
const redirects = buildCustomPageRedirects(customSlugs, domainsBySlug);
if (redirects) writeFileSync(path.join(dist, "_redirects"), redirects);
if (customSlugs.length) console.log(`páginas propias: ${customSlugs.join(", ")}`);

// Modo prueba (DEMO_MODE=true solo en el sitio de Netlify del demo, ver
// scripts/lib/demo-mode.mjs): todas las páginas con noindex + la señal que
// lee app.js, cabecera X-Robots-Tag y robots.txt que bloquea todo. Sin la
// variable no se toca nada (la plantilla de clientes queda igual).
if (isDemoMode(process.env)) {
  const htmlPages = ["index.html", "404.html", "legales.html", path.join("mantenimiento", "index.html")]
    .concat(customSlugs.map((slug) => path.join("custom-pages", slug, "index.html")));
  for (const page of htmlPages) {
    const distPath = path.join(dist, page);
    if (existsSync(distPath)) writeFileSync(distPath, applyDemoModeHtml(readFileSync(distPath, "utf8")));
  }
  writeFileSync(path.join(dist, "robots.txt"), DEMO_ROBOTS_TXT);
  writeFileSync(path.join(dist, "_headers"), DEMO_NETLIFY_HEADERS);
  console.log("🧪 MODO PRUEBA (DEMO_MODE): reservas simuladas, noindex en todo el sitio");
}

console.log(`✅ dist/ armada con: ${[...files, ...dirs].join(", ")} (versión de caché: ${version})`);
