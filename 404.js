// Página 404 (sin app.js). Antes era un <script> dentro de 404.html y un
// onclick en el botón: con el CSP estricto (B4d) los dos tienen que vivir
// en un archivo aparte.
document.getElementById("footer-year").textContent = new Date().getFullYear();
// Si no hay una página anterior en el historial (se llegó por un link
// externo, no navegando dentro del sitio), history.back() no hace nada —
// mandamos al inicio en vez de dejar el botón muerto.
document.getElementById("go-back-btn").addEventListener("click", () => {
  if (document.referrer && document.referrer.indexOf(location.origin) === 0) {
    history.back();
  } else {
    location.href = "/";
  }
});
