// Demo público (negocio con businesses.is_demo = true): sacar la "foto" del
// estado limpio y restaurarlo. Lo usan los tres caminos — el botón del
// panel (POST /api/demo/restore en server.js), la tarea de todas las noches
// (netlify/functions/demo-nightly.mjs) y los comandos a mano
// (npm run demo:snapshot / demo:restore).
//
// Los datos (filas) los guarda y restaura la base, en una sola transacción
// (funciones demo_save_snapshot / demo_restore, migración 0046), que además
// se NIEGAN si el negocio no tiene la marca de demo. Acá se manejan las
// fotos de Storage, que la base no puede copiar: al sacar la foto se copia
// cada imagen que usa el demo a una carpeta de resguardo; al restaurar se
// reponen las que falten y se borran las subidas después (de su carpeta).
//
// Siempre con la service role (cliente "admin"): nunca desde el navegador.

export const PHOTOS_BUCKET = "photos";
export const SNAPSHOT_PREFIX = "demo-snapshot";
const PUBLIC_MARK = `/storage/v1/object/public/${PHOTOS_BUCKET}/`;

// Rutas dentro del bucket de todas las fotos que usa el demo según la foto
// (galería, logo, servicios, productos, equipo, portfolio).
export function photoPathsFromSnapshot(snapshot) {
  const urls = [];
  const biz = snapshot?.business || {};
  urls.push(...(Array.isArray(biz.gallery) ? biz.gallery : []), biz.logo_url);
  const tables = snapshot?.tables || {};
  for (const [table, column] of [["services", "image"], ["products", "image"], ["team", "photo"], ["portfolio", "image"]]) {
    for (const row of tables[table] || []) urls.push(row[column]);
  }
  const paths = new Set();
  for (const url of urls) {
    if (typeof url !== "string") continue;
    const i = url.indexOf(PUBLIC_MARK);
    if (i >= 0) paths.add(decodeURIComponent(url.slice(i + PUBLIC_MARK.length).split("?")[0]));
  }
  return [...paths].sort();
}

const dirAndName = (path) => {
  const cut = path.lastIndexOf("/");
  return cut < 0 ? ["", path] : [path.slice(0, cut), path.slice(cut + 1)];
};

async function exists(storage, path) {
  const [dir, name] = dirAndName(path);
  const { data, error } = await storage.list(dir, { search: name, limit: 100 });
  if (error) throw error;
  return (data || []).some((f) => f.name === name);
}

async function copyOver(storage, from, to) {
  await storage.remove([to]); // copy() falla si el destino ya existe
  const { error } = await storage.copy(from, to);
  if (error) throw new Error(`no se pudo copiar ${from} → ${to}: ${error.message}`);
}

export async function getDemoBusiness(admin, { slug, id } = {}) {
  let query = admin.from("businesses").select("id, slug, name, is_demo");
  query = id ? query.eq("id", id) : query.eq("slug", slug);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

// Saca la foto: filas (en la base) + resguardo de las imágenes.
export async function takeSnapshot(admin, businessId) {
  const { data: counts, error } = await admin.rpc("demo_save_snapshot", { p_business_id: businessId, p_photos: [] });
  if (error) throw new Error(error.message);
  const { data: row, error: readError } = await admin.from("demo_snapshots").select("snapshot").eq("business_id", businessId).single();
  if (readError) throw readError;
  const photos = photoPathsFromSnapshot(row.snapshot);
  const storage = admin.storage.from(PHOTOS_BUCKET);
  const missing = [];
  for (const path of photos) {
    if (await exists(storage, path)) await copyOver(storage, path, `${SNAPSHOT_PREFIX}/${path}`);
    else missing.push(path);
  }
  const { error: saveError } = await admin.from("demo_snapshots").update({ photos }).eq("business_id", businessId);
  if (saveError) throw saveError;
  return { counts, photos: photos.length, missingPhotos: missing };
}

// Restaura: filas (transacción en la base) + fotos que falten + borra las
// subidas después dentro de la carpeta del negocio.
export async function restoreDemo(admin, businessId) {
  const { data: counts, error } = await admin.rpc("demo_restore", { p_business_id: businessId });
  if (error) throw new Error(error.message);
  const { data: row, error: readError } = await admin.from("demo_snapshots").select("photos").eq("business_id", businessId).single();
  if (readError) throw readError;
  const photos = new Set(row.photos || []);
  const storage = admin.storage.from(PHOTOS_BUCKET);
  let restoredPhotos = 0;
  for (const path of photos) {
    if (!(await exists(storage, path))) {
      await copyOver(storage, `${SNAPSHOT_PREFIX}/${path}`, path);
      restoredPhotos++;
    }
  }
  const { data: files, error: listError } = await storage.list(businessId, { limit: 1000 });
  if (listError) throw listError;
  // f.id nulo = subcarpeta, no archivo.
  const extra = (files || []).filter((f) => f.id).map((f) => `${businessId}/${f.name}`).filter((p) => !photos.has(p));
  if (extra.length) await storage.remove(extra);
  return { counts, restoredPhotos, removedPhotos: extra.length };
}
