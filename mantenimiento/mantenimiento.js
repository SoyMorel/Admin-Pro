// Completa el nombre del negocio cuando app.js manda acá a un negocio que
// no está al día (B1): /mantenimiento/#<nombre codificado>. Va como texto
// (textContent), nunca como HTML. Sin nombre, se esconde esa línea en vez
// de mostrar "Nombre del negocio".
document.addEventListener("DOMContentLoaded", () => {
  const el = document.getElementById("business-name");
  if (!el) return;
  let name = "";
  try {
    name = decodeURIComponent(location.hash.slice(1)).trim().slice(0, 80);
  } catch {
    name = "";
  }
  if (name) el.textContent = name;
  else el.style.display = "none";
});
