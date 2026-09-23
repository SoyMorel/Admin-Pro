// scripts/bootstrap-admin.mjs
//
// Crea el usuario admin de bootstrap en Supabase Auth si no existe.
// Úsalo una sola vez al inicializar un nuevo proyecto.
//
// Uso: node scripts/bootstrap-admin.mjs

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRole = process.env.SUPABASE_SERVICE_ROLE;
const bootstrapEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || "").trim().toLowerCase();
const bootstrapPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;

if (!supabaseUrl || !supabaseServiceRole) {
  console.error("❌ SUPABASE_URL y SUPABASE_SERVICE_ROLE son requeridos en .env");
  process.exit(1);
}

if (!bootstrapEmail || !bootstrapPassword || bootstrapPassword.length < 12) {
  console.error("❌ ADMIN_BOOTSTRAP_EMAIL y ADMIN_BOOTSTRAP_PASSWORD (mín 12 caracteres) son requeridos en .env");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceRole);

async function bootstrap() {
  try {
    console.log(`⏳ Buscando usuario ${bootstrapEmail}...`);

    // Listar usuarios para ver si existe
    const { data, error: listError } = await supabase.auth.admin.listUsers();

    if (listError) throw listError;

    const adminExists = data.users.some(u => u.email === bootstrapEmail);

    if (adminExists) {
      console.log(`✅ Admin ${bootstrapEmail} ya existe en Supabase Auth`);
      return;
    }

    console.log(`🆕 Creando usuario ${bootstrapEmail}...`);

    const { data: newUser, error: createError } = await supabase.auth.admin.createUser({
      email: bootstrapEmail,
      password: bootstrapPassword,
      email_confirm: true,
    });

    if (createError) throw createError;

    console.log(`✅ Usuario creado: ${newUser.user.email}`);
    console.log(`✅ Role automáticamente asignado: employee (por trigger)`);

    // Actualizar role a admin
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", newUser.user.id);

    if (updateError) throw updateError;

    console.log(`✅ Role actualizado a: admin`);
    console.log(`\n✅ Bootstrap completado! Usuario: ${bootstrapEmail}`);
    console.log(`   (la contraseña es la que ya pusiste en ADMIN_BOOTSTRAP_PASSWORD — no se imprime acá para no dejarla en el historial de la terminal)`);
  } catch (error) {
    console.error(`❌ Error:`, error.message);
    process.exit(1);
  }
}

bootstrap();
