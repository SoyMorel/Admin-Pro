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
  // Supabase's pooler doesn't chain to a bundled system CA in all Node
  // environments; disabling verification is a scoped, deliberate tradeoff
  // here (connection strings for this app never get shared beyond .env). A
  // stricter setup would pin Supabase's CA certificate instead.
  ssl: { rejectUnauthorized: false },
});

// Long predicates are truncated to keep the report scannable; the full
// expression is what matters for "is this policy actually constrained",
// not formatting.
function truncate(text, max = 80) {
  if (text === null || text === undefined) return "";
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

const DELETE_RULES = {
  a: "NO ACTION",
  r: "RESTRICT",
  c: "CASCADE",
  n: "SET NULL",
  d: "SET DEFAULT",
};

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

    // schemaname IN ('public', 'storage'): storage.objects vive en su
    // propio esquema — las policies del bucket "photos" (aislamiento
    // por negocio, hardening sep. 2026) quedaban afuera de este reporte
    // si solo se miraba "public".
    const policies = await client.query(`
      SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check
      FROM pg_policies WHERE schemaname IN ('public', 'storage') ORDER BY schemaname, tablename, policyname;
    `);
    console.log("\n=== POLICIES (public + storage) ===");
    if (policies.rows.length === 0) console.log("  (none defined)");
    policies.rows.forEach((p) => {
      console.log(`  ${p.schemaname}.${p.tablename}.${p.policyname} (${p.cmd}) roles=${p.roles}`);
      console.log(`    using: ${truncate(p.qual) || "(none)"}`);
      console.log(`    with_check: ${truncate(p.with_check) || "(none)"}`);
    });

    // Funciones propias de public (no built-ins ni de extensiones) con
    // quién puede ejecutarlas — check_rate_limit en particular debe
    // salir SIN anon/authenticated en la lista (ver docs/DECISIONES.md,
    // Tarea 5, el bug real que esto hubiera detectado antes).
    const functions = await client.query(`
      SELECT p.proname AS name,
        (SELECT string_agg(grantee, ', ') FROM information_schema.role_routine_grants g
         WHERE g.specific_name = p.proname || '_' || p.oid AND g.privilege_type = 'EXECUTE') AS grantees
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prokind = 'f'
        -- Sin las funciones que vinieron con una extensión (btree_gist,
        -- etc.) — son ruido, no algo que este proyecto haya definido.
        AND NOT EXISTS (
          SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e'
        )
      ORDER BY p.proname;
    `);
    console.log("\n=== FUNCIONES (public) — quién puede ejecutarlas ===");
    if (functions.rows.length === 0) console.log("  (none defined)");
    functions.rows.forEach((f) => console.log(`  ${f.name}: ${f.grantees || "(sin grants explícitos)"}`));

    const triggers = await client.query(`
      SELECT tgname, relname FROM pg_trigger
      JOIN pg_class ON pg_class.oid = pg_trigger.tgrelid
      WHERE NOT tgisinternal ORDER BY tgname;
    `);
    console.log("\n=== TRIGGERS ===");
    if (triggers.rows.length === 0) console.log("  (none defined)");
    triggers.rows.forEach((t) => console.log(`  ${t.tgname} on ${t.relname}`));

    // Planes y corte automático (B1, migración 0037): estado de cobro de
    // cada negocio, calculado con el mismo criterio que usa el sistema.
    // business_billing_core debe salir arriba SIN anon/authenticated, y el
    // trigger businesses_guard tiene que figurar en la lista de triggers.
    const hasBilling = await client.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'paid_until'",
    );
    console.log("\n=== PLANES (businesses) ===");
    if (hasBilling.rows.length === 0) {
      console.log("  (migración 0037 todavía no aplicada)");
    } else {
      const plans = await client.query(`
        SELECT slug, plan, paid_until::text AS paid_until, status, timezone,
          public.business_is_current(id) AS al_dia
        FROM public.businesses ORDER BY slug;
      `);
      plans.rows.forEach((b) =>
        console.log(
          `  ${b.slug}: ${b.plan}${b.plan === "mensual" ? ` hasta ${b.paid_until || "(sin fecha)"}` : ""}, ${b.status}, ${b.timezone} — ${b.al_dia ? "AL DÍA" : "NO al día (mantenimiento)"}`,
        ),
      );
    }

    const foreignKeys = await client.query(`
      SELECT
        con.conname AS constraint_name,
        rel.relname AS table_name,
        att.attname AS column_name,
        con.confdeltype AS delete_rule
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      JOIN unnest(con.conkey) AS k(attnum) ON true
      JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = k.attnum
      WHERE con.contype = 'f' AND nsp.nspname = 'public'
      ORDER BY rel.relname, con.conname;
    `);
    console.log("\n=== FOREIGN KEYS ===");
    if (foreignKeys.rows.length === 0) console.log("  (none defined)");
    foreignKeys.rows.forEach((fk) =>
      console.log(`  ${fk.constraint_name} on ${fk.table_name}.${fk.column_name}: on delete ${DELETE_RULES[fk.delete_rule] || fk.delete_rule}`),
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
