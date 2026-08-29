// scripts/migrate-all.mjs
//
// Applies every .sql file in supabase/migrations/, in filename order, using
// one shared connection. Every migration in this repo is idempotent (create
// table if not exists, drop policy if exists before create, etc.), so
// re-running this against an already-migrated database is safe — that's
// what makes this the right tool for a new client's fresh Supabase project
// *and* for re-syncing an existing one after adding a new migration file.
//
// Usage: node scripts/migrate-all.mjs
import "dotenv/config";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";

if (!process.env.SUPABASE_DB_URL) {
  console.error("SUPABASE_DB_URL environment variable not set");
  process.exit(1);
}

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");

let files;
try {
  files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    // Filenames are numerically prefixed (0001_, 0002_, ...), so a plain
    // string sort puts them in the correct order.
    .sort();
} catch (err) {
  if (err.code === "ENOENT") {
    console.error(`Migrations directory not found: ${migrationsDir}`);
  } else {
    console.error(err.message);
  }
  process.exit(1);
}

if (files.length === 0) {
  console.error(`No .sql files found in ${migrationsDir}`);
  process.exit(1);
}

const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  // Supabase's pooler doesn't chain to a bundled system CA in all Node
  // environments; disabling verification is a scoped, deliberate tradeoff
  // here (connection strings for this app never get shared beyond .env). A
  // stricter setup would pin Supabase's CA certificate instead.
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await client.connect();
  try {
    for (const file of files) {
      const filePath = path.join(migrationsDir, file);
      const sql = readFileSync(filePath, "utf8");
      await client.query(sql);
      console.log(`Applied ${path.join("supabase", "migrations", file)}`);
    }
    console.log(`\nDone: ${files.length} migration file(s) applied.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
