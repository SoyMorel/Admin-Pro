// netlify/functions/demo-nightly.mjs
//
// Tarea programada: todas las noches a la 1:00 (hora de Argentina) vuelve
// cada negocio demo (is_demo = true) a su última foto — lo mismo que el
// botón "Restaurar demo" y que npm run demo:restore.
//
// El horario de Netlify va en UTC: "0 4 * * *" = 04:00 UTC = 01:00 en
// Argentina (UTC-3 todo el año, sin horario de verano).
//
// Netlify no deja llamar a una función programada desde una URL pública
// en producción: solo la dispara su propio reloj. Igual, la base se niega
// a restaurar cualquier negocio sin la marca de demo (demo_restore).
import { createClient } from "@supabase/supabase-js";
import { restoreDemo } from "../../scripts/lib/demo.mjs";

export default async () => {
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);
  const { data: demos, error } = await admin.from("businesses").select("id, slug").eq("is_demo", true);
  if (error) {
    console.error("demo-nightly: no se pudo leer la lista de demos:", error.message);
    return new Response("error", { status: 500 });
  }
  let failed = 0;
  for (const biz of demos || []) {
    try {
      const r = await restoreDemo(admin, biz.id);
      console.log(`demo-nightly: ${biz.slug} restaurado (fotos repuestas ${r.restoredPhotos}, borradas ${r.removedPhotos})`);
    } catch (err) {
      failed++;
      console.error(`demo-nightly: ${biz.slug} falló:`, err.message);
    }
  }
  return new Response(failed ? "con errores" : "ok", { status: failed ? 500 : 200 });
};

export const config = { schedule: "0 4 * * *" };
