// scripts/verify-schema.mjs
//
// Read-only report of everything in the `public` schema: tables, columns,
// RLS on/off, and policies. Run this after applying migrations to confirm
// they landed — and run it any time something in the app can't read/write
// data, since a missing RLS policy is the most common cause.
//
// Usage: node scripts/verify-schema.mjs
import "dotenv/config";
import pg from "pg";

if (!process.env.SUPABASE_DB_URL) {
  console.error("SUPABASE_DB_URL environment variable not set");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  try {
    await client.connect();

  const tables = await client.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' ORDER BY table_name;
  `);
  console.log("=== TABLES ===");
  console.log(tables.rows.map((r) => r.table_name).join(", ") || "(none)");

  for (const { table_name } of tables.rows) {
    const cols = await client.query(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position;`,
      [table_name],
    );
    console.log(`\n--- ${table_name} ---`);
    cols.rows.forEach((c) =>
      console.log(`  ${c.column_name} : ${c.data_type} ${c.is_nullable === "NO" ? "NOT NULL" : ""} ${c.column_default ? "DEFAULT " + c.column_default : ""}`),
    );
  }

  const rls = await client.query(`
    SELECT relname AS table_name, relrowsecurity AS rls_enabled
    FROM pg_class JOIN pg_namespace ON pg_namespace.oid = pg_class.relnamespace
    WHERE pg_namespace.nspname = 'public' AND relkind = 'r' ORDER BY relname;
  `);
  console.log("\n=== RLS STATUS ===");
  rls.rows.forEach((r) => console.log(`  ${r.table_name}: ${r.rls_enabled ? "ENABLED" : "DISABLED"}`));

  const policies = await client.query(`
    SELECT tablename, policyname, cmd, roles FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname;
  `);
  console.log("\n=== POLICIES ===");
  if (policies.rows.length === 0) console.log("  (none defined)");
  policies.rows.forEach((p) => console.log(`  ${p.tablename}.${p.policyname} (${p.cmd}) roles=${p.roles}`));

  const triggers = await client.query(`
    SELECT tgname, relname FROM pg_trigger
    JOIN pg_class ON pg_class.oid = pg_trigger.tgrelid
    WHERE NOT tgisinternal ORDER BY tgname;
  `);
  console.log("\n=== TRIGGERS ===");
  if (triggers.rows.length === 0) console.log("  (none defined)");
  triggers.rows.forEach((t) => console.log(`  ${t.tgname} on ${t.relname}`));
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
