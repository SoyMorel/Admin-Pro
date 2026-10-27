// scripts/add-domain.mjs
//
// Conecta el dominio propio de un cliente a su negocio: guarda
// businesses.custom_domain y muestra, en lenguaje simple, los pasos de
// DNS que hay que hacer (en el lugar donde se compró el dominio) y en
// Netlify (para que emita el certificado SSL de ese dominio).
//
// Uso: npm run add-domain -- --slug mi-barberia --domain mibarberia.com
import "dotenv/config";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE) {
  console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE environment variable not set");
  process.exit(1);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

const { slug, domain } = parseArgs(process.argv.slice(2));
if (!slug || !domain) {
  console.error("Uso: npm run add-domain -- --slug mi-negocio --domain midominio.com");
  process.exit(1);
}

// Sin protocolo, sin "www.", sin barra final — un dominio limpio.
const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");

const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE);

// El demo público (0046) no se toca desde acá: no lleva dominio de cliente.
const { data: target } = await supabaseAdmin.from("businesses").select("is_demo").eq("slug", slug).maybeSingle();
if (target?.is_demo) {
  console.error(`❌ "${slug}" es el negocio DEMO: no se le conecta un dominio con este comando.`);
  process.exit(1);
}

const { data: business, error } = await supabaseAdmin
  .from("businesses")
  .update({ custom_domain: cleanDomain })
  .eq("slug", slug)
  .select("id, slug, name")
  .maybeSingle();

if (error) {
  console.error(`❌ ${error.message}`);
  process.exit(1);
}
if (!business) {
  console.error(`❌ No existe ningún negocio con slug "${slug}"`);
  process.exit(1);
}

console.log(`\n✅ Dominio "${cleanDomain}" guardado para "${business.name}" (${business.slug})\n`);
console.log(`Ahora faltan 2 pasos, uno en el lugar donde compraste el dominio`);
console.log(`(GoDaddy, NIC.ar, Namecheap, etc.) y otro acá en Netlify:\n`);
console.log(`1) EN EL PANEL DE DNS DEL DOMINIO:`);
console.log(`   Agregá un registro:`);
console.log(`   - Si es "${cleanDomain}" (sin www): un registro tipo A apuntando a 75.2.60.5`);
console.log(`     (la IP de Netlify — puede cambiar, confirmar en https://docs.netlify.com/domains-https/netlify-dns/#configure-external-dns-for-a-primary-domain)`);
console.log(`   - Si es "www.${cleanDomain}": un registro tipo CNAME apuntando al nombre`);
console.log(`     que te dio Netlify para este sitio (algo como "tu-sitio.netlify.app")`);
console.log(`   Los cambios de DNS pueden tardar desde minutos hasta 24-48hs en propagarse.\n`);
console.log(`2) EN NETLIFY:`);
console.log(`   Site settings → Domain management → Add a domain alias → escribís`);
console.log(`   "${cleanDomain}" → Netlify se encarga solo de pedir el certificado`);
console.log(`   SSL (candadito) una vez que el DNS del paso 1 ya esté apuntando bien.\n`);
console.log(`Cuando los dos pasos estén hechos, "${cleanDomain}" va a mostrar directo`);
console.log(`el sitio de "${business.name}", sin que el visitante vea la URL de Netlify.`);
// Las reglas que sirven una página propia en su dominio se arman en el
// build (ver scripts/lib/custom-pages.mjs): sin un deploy nuevo, el
// dominio mostraría la plantilla compartida.
if (existsSync(`custom-pages/${business.slug}/index.html`)) {
  console.log(`\n3) ESTE NEGOCIO TIENE PÁGINA PROPIA (custom-pages/${business.slug}/):`);
  console.log(`   Netlify → Deploys → "Trigger deploy" → "Deploy site", para que el`);
  console.log(`   dominio nuevo muestre su página propia y no la plantilla compartida.`);
}
