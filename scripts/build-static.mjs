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

import { cpSync, rmSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, "dist");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

const files = ["index.html", "app.js", "styles.css", "404.html"];
const dirs = ["Icons", "custom-pages"];

for (const file of files) {
  const src = path.join(root, file);
  if (existsSync(src)) cpSync(src, path.join(dist, file));
  else console.warn(`(aviso) no se encontró ${file}, se omite`);
}
for (const dir of dirs) {
  const src = path.join(root, dir);
  if (existsSync(src)) cpSync(src, path.join(dist, dir), { recursive: true });
  else console.warn(`(aviso) no se encontró la carpeta ${dir}, se omite`);
}

console.log(`✅ dist/ armada con: ${[...files, ...dirs].join(", ")}`);
