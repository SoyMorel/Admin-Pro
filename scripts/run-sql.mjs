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
  console.error(`File not found: ${file}`);
  process.exit(1);
}

const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query(sql);
  console.log(`Applied ${file}`);
} finally {
  await client.end();
}
