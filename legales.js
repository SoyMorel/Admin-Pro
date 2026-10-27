// Completa legales.html con los datos de la barbería: nombre, dirección,
// WhatsApp, color y el link para volver a su sitio. La barbería sale de
// ?negocio=<slug> (los links del pie lo agregan) o del dominio propio.
// Si no se encuentra (o falla la conexión), la página queda con los textos
// genéricos ("el negocio"), que igual se leen bien.
// Archivo aparte (no <script> dentro del HTML) por el CSP del sitio (B4d).
(() => {
  // Mismos valores públicos que app.js (clave "publishable": pública por diseño).
  const SUPABASE_URL = "https://lzjezebbvzbdrmtgmphk.supabase.co";
  const SUPABASE_KEY = "sb_publishable_WBEVzfG8Xjlvkyp8ehjNDA_ytYA1iDk";

  const rpc = (fn, args) =>
    fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    }).then((res) => (res.ok ? res.json() : []));

  // Mismo criterio que sanitizePhoneForWhatsApp() de app.js.
  const whatsappDigits = (raw) => {
    let digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("549")) return digits;
    if (digits.startsWith("54")) return "549" + digits.slice(2);
    if (digits.startsWith("0")) digits = digits.slice(1);
    return "549" + digits;
  };

  async function findBusiness() {
    const slug = new URLSearchParams(location.search).get("negocio");
    if (slug && /^[a-z0-9-]{1,60}$/.test(slug)) {
      const [biz] = await rpc("get_business_by_slug", { p_slug: slug });
      if (biz) return biz;
    }
    const [byDomain] = await rpc("get_business_by_domain", { p_domain: location.hostname });
    return byDomain || null;
  }

  function fill(biz) {
    const name = String(biz.name || "").trim();
    if (name) {
      // textContent: el nombre lo escribe cada negocio, nunca se inserta como HTML.
      document.querySelectorAll('[data-biz="name"]').forEach((el) => (el.textContent = name));
      document.title = `Legales — ${name}`;
    }
    const address = String(biz.address || "").trim();
    if (address) {
      document.querySelectorAll('[data-biz="address"]').forEach((el) => (el.textContent = address));
      document.querySelectorAll('[data-biz-show="address"]').forEach((el) => el.classList.remove("hidden"));
    }
    const phone = whatsappDigits(biz.whatsapp);
    if (phone) {
      document.querySelectorAll('[data-biz-link="whatsapp"]').forEach((el) => (el.href = `https://wa.me/${phone}`));
      document.querySelectorAll('[data-biz-show="whatsapp"]').forEach((el) => el.classList.remove("hidden"));
    }
    // En un dominio propio, el sitio de la barbería es la raíz; en el
    // dominio compartido, su slug.
    const site = biz.custom_domain && location.hostname.replace(/^www\./, "") === biz.custom_domain ? "/" : `/${biz.slug}`;
    document.querySelectorAll('[data-biz-link="site"]').forEach((el) => (el.href = site));
    if (/^#[0-9a-f]{6}$/i.test(biz.theme_color || "")) document.documentElement.style.setProperty("--gold", biz.theme_color);
  }

  findBusiness()
    .then((biz) => biz && fill(biz))
    .catch(() => {});
})();
