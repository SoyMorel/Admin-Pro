// scripts/db-backup.mjs
//
// Backup de solo lectura antes de tocar la base real: exporta cada tabla
// entera a un archivo JSON y guarda un listado del bucket de Storage
// (no descarga los archivos, solo nombre/tamaño/fecha — son públicos y
// recuperables por URL, lo que importa preservar es a qué fila de la base
// apuntaba cada uno). No borra ni modifica nada.
//
// Uso: npm run db:backup
import "dotenv/config";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

if (!process.env.SUPABASE_DB_URL) {
  console.error("SUPABASE_DB_URL environment variable not set");
  process.exit(1);
}
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE) {
  console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE environment variable not set");
  process.exit(1);
}

// Todas las tablas de public en el momento de escribir este script — si
// se agrega una tabla nueva más adelante, hay que sumarla acá.
const TABLES = [
  "businesses", "profiles", "services", "bookings", "team",
  "team_schedules", "team_absences", "shop_closures", "portfolio",
  "testimonials", "faq", "products", "product_sales", "stock_movements",
  "client_notes",
];

// Columnas DATE tal cual vienen de la base ('2026-09-07'): sin esto, pg las
// convierte a un Date en la zona de la compu y el JSON queda como
// '2026-09-07T03:00:00.000Z' — recuperable, pero no es el dato original.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);

async function main() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(process.cwd(), "backups", stamp);
  mkdirSync(dir, { recursive: true });

  await client.connect();
  try {
    let totalRows = 0;
    for (const table of TABLES) {
      const { rows } = await client.query(`select * from public.${table}`);
      writeFileSync(path.join(dir, `${table}.json`), JSON.stringify(rows, null, 2));
      console.log(`  ${table}: ${rows.length} fila(s)`);
      totalRows += rows.length;
    }

    // Listado recursivo del bucket "photos" — Storage no tiene un
    // "listar todo" directo, hay que recorrer carpeta por carpeta.
    const allObjects = [];
    async function listRecursive(prefix) {
      const { data, error } = await supabase.storage.from("photos").list(prefix, { limit: 1000 });
      if (error) throw error;
      for (const item of data || []) {
        const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.id === null) {
          // Carpeta (no tiene id de archivo real) — bajar un nivel.
          await listRecursive(fullPath);
        } else {
          allObjects.push({ path: fullPath, size: item.metadata?.size, updated_at: item.updated_at });
        }
      }
    }
    await listRecursive("");
    writeFileSync(path.join(dir, "storage-photos.json"), JSON.stringify(allObjects, null, 2));
    console.log(`  storage/photos: ${allObjects.length} archivo(s) listado(s)`);

    console.log(`\n✅ Backup completo en backups/${stamp}/ (${totalRows} filas + listado de storage)`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
