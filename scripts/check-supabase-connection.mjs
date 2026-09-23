// scripts/check-supabase-connection.mjs
//
// Renombrado durante el hardening de sep. 2026 (era test-supabase.mjs):
// el runner de tests de Node (node --test) descubre por nombre
// cualquier archivo que empiece con "test-" en todo el proyecto, y este
// script no es un test — es un chequeo manual con efectos reales
// (se conecta a Supabase de producción). Con el nombre viejo, corría
// por accidente cada vez que alguien ejecutaba "node --test" sin el
// glob explícito de tests/*.test.mjs.
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

console.log("🔍 Testing Supabase connection...");
console.log("SUPABASE_URL:", process.env.SUPABASE_URL ? "✓ loaded" : "✗ missing");
console.log("SUPABASE_SERVICE_ROLE:", process.env.SUPABASE_SERVICE_ROLE ? "✓ loaded" : "✗ missing");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE
);

try {
  console.log("\n⏳ Listing users...");
  const { data, error } = await supabase.auth.admin.listUsers();
  
  if (error) {
    console.error("❌ Error:", error.message);
  } else {
    console.log("✅ Connected!");
    console.log("Users:", data.users.length);
    data.users.forEach(u => console.log("  -", u.email));
  }
} catch (err) {
  console.error("❌ Exception:", err.message);
}

process.exit(0);
