// scripts/run-sql.mjs
//
// Applies one .sql file to the database at SUPABASE_DB_URL. Used to apply
// every file in supabase/migrations/, in order, when setting up a new
// client's Supabase project — or to re-run one file while iterating.
//
// Usage: node scripts/run-sql.mjs supabase/migrations/0001_profiles_and_trigger.sql
import "dotenv/config";
import { readFileSync } from "node:fs";
import pg from "pg";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/run-sql.mjs <path-to-sql-file>");
  process.exit(1);
}

if (!process.env.SUPABASE_DB_URL) {
  console.error("SUPABASE_DB_URL environment variable not set");
  process.exit(1);
}

let sql;
try {
  sql = readFileSync(file, "utf8");
} catch (err) {
  if (err.code === "ENOENT") {
    console.error(`File not found: ${file}`);
  } else {
    console.error(err.message);
  }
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
    await client.query(sql);
    console.log(`Applied ${file}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
