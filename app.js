/* ================================================================
  ACCESO A DATOS
  Centraliza la lectura y escritura de la configuración, los servicios
  y los turnos. Actualmente utiliza localStorage del navegador.
================================================================ */
const DB = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  },
  set(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  },
};
const KEYS = {
  CONFIG: "sr_config",
  SERVICES: "sr_services",
  BOOKINGS: "sr_bookings",
  TEAM: "sr_team",
  PORTFOLIO: "sr_portfolio",
  PRODUCTS: "sr_products",
  TESTIMONIALS: "sr_testimonials",
  FAQ: "sr_faq",
  ATTENDANCE: "sr_attendance",
  PRODUCT_SALES: "sr_product_sales",
  STOCK_MOVEMENTS: "sr_stock_movements",
  CLIENT_NOTES: "sr_client_notes",
};
function uid() {
  return "id" + Math.random().toString(36).slice(2, 10);
}
function seedIfEmpty() {
  if (!localStorage.getItem(KEYS.CONFIG))
    DB.set(KEYS.CONFIG, {
      name: "Studio Nyx",
      whatsapp: "5491122334455",
      heroTitle: "Tu espacio de <em>belleza</em> y bienestar",
      heroDesc:
        "Elegí tu servicio, tu horario ideal y confirmá en segundos. Sin llamadas, sin esperas.",
      professionals: ["Cualquiera disponible", "Ana Torres", "Bruno Ríos"],
      openHour: "09:00",
      closeHour: "19:00",
      address: "Av. Corrientes 1234, CABA",
      scheduleText: "Lun a Sáb de 9 a 19hs",
      gallery: [
        "https://images.unsplash.com/photo-1560066984-138dadb4c035?w=800",
        "https://images.unsplash.com/photo-1522337660859-02fbefca4702?w=500",
        "https://images.unsplash.com/photo-1521590832167-7bcbfaa6381f?w=500",
      ],
    });
  if (!localStorage.getItem(KEYS.SERVICES))
    DB.set(KEYS.SERVICES, [
      {
        id: "s1",
        title: "Corte Clásico",
        price: 9000,
        duration: 30,
        category: "Cortes",
        image:
          "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=500",
      },
      {
        id: "s2",
        title: "Corte + Barba",
        price: 14000,
        duration: 50,
        category: "Barbería",
        image:
          "https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=500",
      },
      {
        id: "s3",
        title: "Coloración",
        price: 22000,
        duration: 90,
        category: "Color",
        image:
          "https://images.unsplash.com/photo-1522336284037-91f7da073525?w=500",
      },
      {
        id: "s4",
        title: "Manicura Spa",
        price: 11000,
        duration: 40,
        category: "Uñas",
        image:
          "https://images.unsplash.com/photo-1604654894610-df63bc536371?w=500",
      },
    ]);
  if (!localStorage.getItem(KEYS.BOOKINGS)) DB.set(KEYS.BOOKINGS, []);
  if (!localStorage.getItem(KEYS.TEAM))
    DB.set(KEYS.TEAM, [
      {
        id: "t1",
        name: "Bruno Ríos",
        specialty: "Fade y diseño de barba",
        commissionRate: 40,
        photo:
          "https://images.unsplash.com/photo-1519345182560-3f2917c472ef?w=500",
      },
      {
        id: "t2",
        name: "Ana Torres",
        specialty: "Cortes clásicos y coloración",
        commissionRate: 45,
        photo:
          "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=500",
      },
      {
        id: "t3",
        name: "Facu Medina",
        specialty: "Barbería tradicional a navaja",
        commissionRate: 40,
        photo:
          "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500",
      },
    ]);
  if (!localStorage.getItem(KEYS.PORTFOLIO))
    DB.set(KEYS.PORTFOLIO, [
      {
        id: "p1",
        category: "Cortes",
        image:
          "https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=500",
      },
      {
        id: "p2",
        category: "Cortes",
        image:
          "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=500",
      },
      {
        id: "p3",
        category: "Local",
        image:
          "https://images.unsplash.com/photo-1585747860715-2ba37e788b70?w=500",
      },
      {
        id: "p4",
        category: "Equipo",
        image:
          "https://images.unsplash.com/photo-1585751119414-ef2636f8aede?w=500",
      },
      {
        id: "p5",
        category: "Cortes",
        image:
          "https://images.unsplash.com/photo-1599351431202-1e0f0137899a?w=500",
      },
      {
        id: "p6",
        category: "Local",
        image:
          "https://images.unsplash.com/photo-1622287162716-f311baa1a2b8?w=500",
      },
    ]);
  if (!localStorage.getItem(KEYS.PRODUCTS))
    DB.set(KEYS.PRODUCTS, [
      {
        id: "pr1",
        name: "Pomada mate 100g",
        price: 8500,
        stock: 14,
        lowStockThreshold: 5,
        image:
          "https://images.unsplash.com/photo-1621607512214-68297480165e?w=500",
      },
      {
        id: "pr2",
        name: "Aceite para barba",
        price: 7200,
        stock: 3,
        lowStockThreshold: 5,
        image:
          "https://images.unsplash.com/photo-1585232004423-ee8e4c9a9c9a?w=500",
      },
      {
        id: "pr3",
        name: "Shampoo anticaída",
        price: 6300,
        stock: 9,
        lowStockThreshold: 4,
        image:
          "https://images.unsplash.com/photo-1585751119414-ef2636f8aede?w=500",
      },
    ]);
  if (!localStorage.getItem(KEYS.ATTENDANCE)) DB.set(KEYS.ATTENDANCE, []);
  if (!localStorage.getItem(KEYS.PRODUCT_SALES)) DB.set(KEYS.PRODUCT_SALES, []);
  if (!localStorage.getItem(KEYS.STOCK_MOVEMENTS)) DB.set(KEYS.STOCK_MOVEMENTS, []);
  if (!localStorage.getItem(KEYS.CLIENT_NOTES)) DB.set(KEYS.CLIENT_NOTES, {});
  if (!localStorage.getItem(KEYS.TESTIMONIALS))
    DB.set(KEYS.TESTIMONIALS, [
      {
        id: "r1",
        name: "Martín Gauna",
        stars: 5,
        comment:
          "Excelente atención, el corte quedó perfecto y me explicaron todo el proceso. Vuelvo seguro.",
      },
      {
        id: "r2",
        name: "Lucas Fariña",
        stars: 5,
        comment:
          "Reservé por la web en dos minutos y me atendieron puntual. Muy recomendable.",
      },
      {
        id: "r3",
        name: "Nicolás Paz",
        stars: 4,
        comment:
          "Buen ambiente y buenos precios. El combo de corte y barba vale totalmente la pena.",
      },
    ]);
  if (!localStorage.getItem(KEYS.FAQ))
    DB.set(KEYS.FAQ, [
      {
        id: "f1",
        q: "¿Necesito reservar turno con anticipación?",
        a: "Podés reservar online cuando quieras. Para franjas horarias muy demandadas recomendamos hacerlo con 1 o 2 días de antelación.",
      },
      {
        id: "f2",
        q: "¿Puedo elegir con qué barbero atenderme?",
        a: "Sí, en el paso 2 de la reserva podés elegir un profesional específico o dejar 'Cualquiera disponible'.",
      },
      {
        id: "f3",
        q: "¿Qué pasa si necesito cancelar mi turno?",
        a: "Escribinos por WhatsApp con la mayor anticipación posible para liberar el horario y que otro cliente pueda tomarlo.",
      },
      {
        id: "f4",
        q: "¿Aceptan pagos con tarjeta?",
        a: "Sí, aceptamos efectivo, tarjeta y transferencia en el local.",
      },
    ]);
}
// Carga datos de ejemplo únicamente cuando todavía no existen datos guardados.
seedIfEmpty();
const getConfig = () => DB.get(KEYS.CONFIG, {}),
  getServices = () => DB.get(KEYS.SERVICES, []),
  getBookings = () => DB.get(KEYS.BOOKINGS, []),
  getTeam = () => DB.get(KEYS.TEAM, []),
  getPortfolio = () => DB.get(KEYS.PORTFOLIO, []),
  getProducts = () => DB.get(KEYS.PRODUCTS, []),
  getTestimonials = () => DB.get(KEYS.TESTIMONIALS, []),
  getFaq = () => DB.get(KEYS.FAQ, []),
  getAttendance = () => DB.get(KEYS.ATTENDANCE, []),
  getProductSales = () => DB.get(KEYS.PRODUCT_SALES, []),
  getStockMovements = () => DB.get(KEYS.STOCK_MOVEMENTS, []),
  getClientNotes = () => DB.get(KEYS.CLIENT_NOTES, {}),
  saveConfig = (v) => DB.set(KEYS.CONFIG, v),
  saveServices = (v) => DB.set(KEYS.SERVICES, v),
  saveBookings = (v) => DB.set(KEYS.BOOKINGS, v),
  saveTeam = (v) => DB.set(KEYS.TEAM, v),
  savePortfolio = (v) => DB.set(KEYS.PORTFOLIO, v),
  saveProducts = (v) => DB.set(KEYS.PRODUCTS, v),
  saveTestimonials = (v) => DB.set(KEYS.TESTIMONIALS, v),
  saveFaq = (v) => DB.set(KEYS.FAQ, v),
  saveAttendance = (v) => DB.set(KEYS.ATTENDANCE, v),
  saveProductSales = (v) => DB.set(KEYS.PRODUCT_SALES, v),
  saveStockMovements = (v) => DB.set(KEYS.STOCK_MOVEMENTS, v),
  saveClientNotes = (v) => DB.set(KEYS.CLIENT_NOTES, v);
const escapeHtml = (str) =>
  String(str ?? "").replace(
    /[&<>"']/g,
    (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        m
      ],
  );
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
/* ================================================================
  VISTA PUBLICA
  Actualiza el sitio visible para clientes usando la configuración y
  los servicios almacenados.
================================================================ */
function renderPublic() {
  const cfg = getConfig();
  document.getElementById("nav-brand-name").textContent = cfg.name || "Studio";
  document.getElementById("footer-brand").textContent = cfg.name || "Studio";
  document.getElementById("footer-year").textContent = new Date().getFullYear();
  document.getElementById("hero-title").innerHTML = cfg.heroTitle || "";
  document.getElementById("hero-desc").textContent = cfg.heroDesc || "";
  const gallery = cfg.gallery || [],
    g = document.getElementById("hero-gallery");
  // Muestra la primera foto en grande y el resto como miniaturas seleccionables.
  if (gallery.length) {
    g.innerHTML = `
      <div class="gallery-main">
        <img id="hero-main-image" src="${gallery[0]}" alt="Foto 1 del local">
      </div>
      <div class="gallery-thumbnails" role="list" aria-label="Fotos del local">
        ${gallery
          .map(
            (image, index) => `
              <button
                class="gallery-thumbnail ${index === 0 ? "active" : ""}"
                type="button"
                role="listitem"
                aria-label="Mostrar foto ${index + 1}"
                aria-pressed="${index === 0}"
                onclick="selectHeroImage(${index})"
              >
                <img src="${image}" alt="Miniatura ${index + 1} del local">
              </button>
            `,
          )
          .join("")}
      </div>
    `;
  } else {
    g.innerHTML = "";
  }
  const grid = document.getElementById("services-grid"),
    services = getServices();
  grid.innerHTML = services.length
    ? services
        .filter((s) => !s.isCombo)
        .map(
          (s) =>
            `<div class="service-card"><div class="img" style="background-image:url('${s.image || ""}')"></div><div class="body"><span class="cat">${escapeHtml(s.category)}</span><h3>${escapeHtml(s.title)}</h3><div class="meta"><span class="price">$${Number(s.price).toLocaleString("es-AR")}</span><span class="duration">${s.duration} min</span></div><button class="btn btn-gold btn-block btn-sm" onclick="openBooking('${s.id}')">Reservar</button></div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay servicios cargados.</div>';

  renderInfoBar(cfg);
  renderCombos(services);
  renderPortfolio();
  renderTeam();
  renderTestimonials();
  renderProducts();
  renderFaqPublic();
  renderMap(cfg);
}

function renderInfoBar(cfg) {
  document.getElementById("info-schedule").textContent =
    "🕒 " + (cfg.scheduleText || "Consultanos el horario");
  document.getElementById("info-address").textContent =
    "📍 " + (cfg.address || "Consultanos la dirección");
  document.getElementById("info-whatsapp").href = cfg.whatsapp
    ? `https://wa.me/${cfg.whatsapp}`
    : "#";
}

function renderCombos(services) {
  const combos = services.filter((s) => s.isCombo);
  const section = document.getElementById("combos-section");
  section.classList.toggle("hidden", combos.length === 0);
  document.getElementById("combos-grid").innerHTML = combos
    .map(
      (s) =>
        `<div class="service-card"><div class="img" style="background-image:url('${s.image || ""}')"><span class="combo-tag">Combo</span></div><div class="body"><span class="cat">${escapeHtml(s.category)}</span><h3>${escapeHtml(s.title)}</h3><div class="meta"><span class="price">$${Number(s.price).toLocaleString("es-AR")}</span><span class="duration">${s.duration} min</span></div><button class="btn btn-gold btn-block btn-sm" onclick="openBooking('${s.id}')">Reservar</button></div></div>`,
    )
    .join("");
}

let portfolioFilter = "Todos";
function setPortfolioFilter(cat) {
  portfolioFilter = cat;
  document
    .querySelectorAll("#portfolio-filters .filter-chip")
    .forEach((x) => x.classList.toggle("active", x.dataset.f === cat));
  document.querySelectorAll("#portfolio-masonry .portfolio-item").forEach((el) => {
    el.classList.toggle(
      "filtered-out",
      cat !== "Todos" && el.dataset.category !== cat,
    );
  });
}
function renderPortfolio() {
  const items = getPortfolio();
  const el = document.getElementById("portfolio-masonry");
  el.innerHTML = items.length
    ? items
        .map(
          (p) =>
            `<div class="portfolio-item" data-category="${escapeHtml(p.category)}"><img src="${p.image}" alt="${escapeHtml(p.category)}" loading="lazy"></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay fotos en el portfolio.</div>';
  portfolioFilter = "Todos";
  document
    .querySelectorAll("#portfolio-filters .filter-chip")
    .forEach((x) => x.classList.toggle("active", x.dataset.f === "Todos"));
}

function renderTeam() {
  const team = getTeam();
  document.getElementById("team-grid").innerHTML = team.length
    ? team
        .map(
          (t) =>
            `<div class="team-card"><div class="photo" style="background-image:url('${t.photo || ""}')"></div><h3>${escapeHtml(t.name)}</h3><p class="specialty">${escapeHtml(t.specialty || "")}</p><button class="btn btn-ghost btn-sm" style="margin:0 14px 14px;width:calc(100% - 28px)" onclick="openBooking(null, ${JSON.stringify(t.name)})">Agendar con ${escapeHtml(t.name.split(" ")[0])}</button></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no cargaste el equipo.</div>';
}

function renderTestimonials() {
  const list = getTestimonials();
  document.getElementById("testimonials-grid").innerHTML = list.length
    ? list
        .map(
          (r) =>
            `<div class="testimonial-card"><div class="stars">${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)}</div><p>"${escapeHtml(r.comment)}"</p><div class="author">${escapeHtml(r.name)}</div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay reseñas cargadas.</div>';
}

function renderProducts() {
  const list = getProducts();
  const cfg = getConfig();
  document.getElementById("products-grid").innerHTML = list.length
    ? list
        .map(
          (p) =>
            `<div class="product-card"><div class="img" style="background-image:url('${p.image || ""}')"></div><div class="body"><h3>${escapeHtml(p.name)}</h3><div class="meta"><span class="price">$${Number(p.price).toLocaleString("es-AR")}</span><a class="btn btn-whatsapp btn-sm" target="_blank" rel="noopener" href="https://wa.me/${cfg.whatsapp || ""}?text=${encodeURIComponent("Hola! Quiero consultar por: " + p.name)}">Consultar</a></div></div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no cargaste productos.</div>';
}

function renderFaqPublic() {
  const list = getFaq();
  document.getElementById("faq-list").innerHTML = list.length
    ? list
        .map(
          (f) =>
            `<div class="faq-item" id="faq-${f.id}" onclick="toggleFaq('${f.id}')"><div class="q"><span>${escapeHtml(f.q)}</span><span class="chevron">▾</span></div><div class="a">${escapeHtml(f.a)}</div></div>`,
        )
        .join("")
    : '<div class="empty-state">Todavía no hay preguntas frecuentes cargadas.</div>';
}
function toggleFaq(id) {
  document.getElementById("faq-" + id).classList.toggle("open");
}

function renderMap(cfg) {
  const address = cfg.address || "";
  const frame = document.getElementById("map-frame");
  const link = document.getElementById("directions-link");
  if (address) {
    frame.src = `https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`;
    link.href = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
  } else {
    frame.removeAttribute("src");
    link.href = "#";
  }
}

function selectHeroImage(index) {
  const gallery = getConfig().gallery || [];
  const image = gallery[index];
  const mainImage = document.getElementById("hero-main-image");

  if (!image || !mainImage) return;

  mainImage.src = image;
  mainImage.alt = `Foto ${index + 1} del local`;

  document.querySelectorAll(".gallery-thumbnail").forEach((thumbnail, i) => {
    const isActive = i === index;
    thumbnail.classList.toggle("active", isActive);
    thumbnail.setAttribute("aria-pressed", String(isActive));
  });
}
/* ================================================================
  RESERVAS
  Controla el asistente de reserva: servicio, fecha, horario y datos
  del cliente antes de enviar la confirmación por WhatsApp.
================================================================ */
let bookingDraft = {};
function openBooking(id, preselectProfessional) {
  bookingDraft = preselectProfessional
    ? { preselectProfessional }
    : {};
  document.getElementById("booking-overlay").classList.add("active");
  renderStep1(id);
  goStep(1);
}
function closeBooking() {
  document.getElementById("booking-overlay").classList.remove("active");
}
function renderStep1(preselect) {
  const list = document.getElementById("service-pick-list");
  list.innerHTML = getServices()
    .map(
      (s) =>
        `<div class="pick-item ${preselect === s.id ? "selected" : ""}" data-id="${s.id}" onclick="pickService('${s.id}')"><div><div class="t">${escapeHtml(s.title)}</div><div class="s">${s.duration} min · ${escapeHtml(s.category)}</div></div><div class="price">$${Number(s.price).toLocaleString("es-AR")}</div></div>`,
    )
    .join("");
  if (preselect) pickService(preselect);
}
function pickService(id) {
  bookingDraft.serviceId = id;
  document
    .querySelectorAll("#service-pick-list .pick-item")
    .forEach((x) => x.classList.toggle("selected", x.dataset.id === id));
  document.getElementById("step1-next").disabled = false;
}
function goStep(n) {
  ["step-1", "step-2", "step-3"].forEach((id, i) =>
    document.getElementById(id).classList.toggle("hidden", i + 1 !== n),
  );
  document.getElementById("step-success").classList.add("hidden");
  [1, 2, 3].forEach((i) =>
    document.getElementById("tk-" + i).classList.toggle("done", i <= n),
  );
  if (n === 2) renderStep2();
  if (n === 3) renderStep3();
}
function renderStep2() {
  const date = document.getElementById("pick-date"),
    today = new Date().toISOString().slice(0, 10);
  if (!date.value) {
    date.value = today;
    date.min = today;
  }
  const p = getConfig().professionals || ["Cualquiera disponible"],
    sel = document.getElementById("pick-professional");
  sel.innerHTML = p.map((x) => `<option>${escapeHtml(x)}</option>`).join("");
  const preselected =
    bookingDraft.preselectProfessional && p.includes(bookingDraft.preselectProfessional)
      ? bookingDraft.preselectProfessional
      : p[0];
  sel.value = preselected;
  bookingDraft.professional = preselected;
  renderTimeGrid();
  checkStep2Complete();
}
function renderTimeGrid() {
  const cfg = getConfig(),
    [oh, om] = (cfg.openHour || "09:00").split(":").map(Number),
    [ch, cm] = (cfg.closeHour || "19:00").split(":").map(Number),
    taken = getBookings()
      .filter(
        (b) =>
          b.date === document.getElementById("pick-date").value &&
          b.status !== "cancelado",
      )
      .map((b) => b.time);
  let slots = [],
    cur = oh * 60 + om;
  while (cur < ch * 60 + cm) {
    slots.push(
      `${String(Math.floor(cur / 60)).padStart(2, "0")}:${String(cur % 60).padStart(2, "0")}`,
    );
    cur += 30;
  }
  document.getElementById("time-grid").innerHTML = slots
    .map(
      (x) =>
        `<div class="time-chip ${bookingDraft.time === x ? "selected" : ""} ${taken.includes(x) ? "hidden" : ""}" onclick="pickTime('${x}')">${x}</div>`,
    )
    .join("");
}
function pickTime(time) {
  bookingDraft.time = time;
  bookingDraft.date = document.getElementById("pick-date").value;
  renderTimeGrid();
  checkStep2Complete();
}
function onDateChange() {
  bookingDraft.time = null;
  renderTimeGrid();
  checkStep2Complete();
}
function checkStep2Complete() {
  bookingDraft.professional =
    document.getElementById("pick-professional").value;
  document.getElementById("step2-next").disabled = !bookingDraft.time;
}
function renderStep3() {
  const s = getServices().find((x) => x.id === bookingDraft.serviceId) || {};
  Object.assign(bookingDraft, {
    serviceTitle: s.title,
    price: s.price,
    category: s.category,
  });
  document.getElementById("booking-summary").innerHTML =
    `<div><b>Servicio:</b> ${escapeHtml(s.title)}</div><div><b>Fecha:</b> ${bookingDraft.date} &nbsp; <b>Hora:</b> ${bookingDraft.time}</div><div><b>Profesional:</b> ${escapeHtml(bookingDraft.professional)}</div><div><b>Precio:</b> $${Number(s.price || 0).toLocaleString("es-AR")}</div>`;
}
function confirmBooking() {
  const name = document.getElementById("client-name").value.trim(),
    phone = document.getElementById("client-phone").value.trim();
  if (!name || !phone) {
    toast("Completá tu nombre y teléfono");
    return;
  }
  const b = {
    ...bookingDraft,
    id: uid(),
    clientName: name,
    clientPhone: phone,
    status: "pendiente",
    createdAt: Date.now(),
  };
  const all = getBookings();
  all.push(b);
  saveBookings(all);
  const msg = `Hola! Quiero confirmar mi turno%0A%0A*Servicio:* ${b.serviceTitle}%0A*Fecha:* ${b.date}%0A*Hora:* ${b.time}%0A*Nombre:* ${b.clientName}`;
  window.open(`https://wa.me/${getConfig().whatsapp}?text=${msg}`, "_blank");
  ["step-1", "step-2", "step-3"].forEach((x) =>
    document.getElementById(x).classList.add("hidden"),
  );
  document.getElementById("step-success").classList.remove("hidden");
}
/* ================================================================
  NAVEGACION Y AUTENTICACION
================================================================ */
function goAdmin() {
  document.getElementById("public-view").classList.add("hidden");
  document.getElementById("admin-view").classList.remove("hidden");
  document.getElementById("admin-login").classList.remove("hidden");
  document.getElementById("admin-shell").classList.add("hidden");
  const resetMode = new URLSearchParams(location.search).has("token");
  document.querySelector(".auth-mode-row").classList.toggle("hidden", resetMode);
  document.getElementById("admin-email").classList.toggle("hidden", resetMode);
  document.getElementById("auth-submit").classList.toggle("hidden", resetMode);
  document.getElementById("reset-submit").classList.toggle("hidden", !resetMode);
  document.querySelector("#admin-email").previousElementSibling.classList.toggle("hidden", resetMode);
  document.querySelector("#admin-pass").previousElementSibling.textContent = resetMode ? "Nueva contraseña" : "Clave de acceso";
  document.getElementById("admin-pass").placeholder = resetMode ? "Mínimo 8 caracteres" : "••••••••";
  fetch("/api/auth/session", { credentials: "same-origin" })
    .then((response) => (response.ok ? response.json() : Promise.reject()))
    .then((session) => ["admin", "employee"].includes(session.user.role) ? showAdminShell() : showLoginError())
    .catch(() => {});
}
function goPublic() {
  document.getElementById("admin-view").classList.add("hidden");
  document.getElementById("public-view").classList.remove("hidden");
  renderPublic();
  location.hash = "";
}
async function tryAdminLogin() {
  const email = document.getElementById("admin-email").value.trim();
  const password = document.getElementById("admin-pass").value;
  try {
    const endpoint = window.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) throw new Error();
    document.getElementById("admin-err").style.display = "none";
    showAdminShell();
  } catch {
    showLoginError();
  }
}
function setAuthMode(mode) {
  window.authMode = mode;
  const register = mode === "register";
  document.getElementById("auth-login-mode").classList.toggle("active", !register);
  document.getElementById("auth-register-mode").classList.toggle("active", register);
  document.getElementById("auth-submit").textContent = register ? "Crear usuario" : "Ingresar";
  document.getElementById("admin-pass").setAttribute("autocomplete", register ? "new-password" : "current-password");
  document.getElementById("admin-err").style.display = "none";
}
function showLoginError() {
  document.getElementById("admin-err").style.display = "block";
}
async function logoutAdmin() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  goPublic();
}
async function requestPasswordReset() {
  const email = document.getElementById("admin-email").value.trim();
  if (!email) {
    toast("Ingresá el correo con el que creaste tu cuenta");
    return;
  }
  const response = await fetch("/api/auth/forgot-password", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const result = await response.json().catch(() => ({}));
  toast(result.error || "Si la cuenta existe, recibirás instrucciones para recuperarla");
}
async function resetPassword() {
  const token = new URLSearchParams(location.search).get("token");
  const password = document.getElementById("admin-pass").value;
  if (!token || password.length < 8) {
    toast("La nueva contraseña debe tener al menos 8 caracteres");
    return;
  }
  const response = await fetch("/api/auth/reset-password", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  if (!response.ok) return showLoginError();
  history.replaceState({}, "", "/#admin");
  document.getElementById("admin-err").style.display = "none";
  toast("Contraseña actualizada. Ya podés ingresar");
  goAdmin();
}
function showAdminShell() {
  document.getElementById("admin-login").classList.add("hidden");
  document.getElementById("admin-shell").classList.remove("hidden");
  setAdminTab("dashboard");
}
/* ================================================================
  PANEL ADMINISTRADOR
  Cambia entre las pestañas del panel y actualiza su contenido.
================================================================ */
function setAdminTab(tab) {
  ["dashboard", "turnos", "servicios", "landing", "barberos", "stock", "clientes", "config"].forEach((x) =>
    document.getElementById("tab-" + x).classList.toggle("hidden", x !== tab),
  );
  document
    .querySelectorAll(".admin-tab-btn[data-tab]")
    .forEach((x) => x.classList.toggle("active", x.dataset.tab === tab));
  document.getElementById("admin-mobile-select").value = tab;
  if (tab === "dashboard") renderDashboard();
  if (tab === "turnos") renderTurnos();
  if (tab === "servicios") renderAdminServices();
  if (tab === "landing") renderLandingTab();
  if (tab === "barberos") renderBarberosTab();
  if (tab === "stock") renderStockTab();
  if (tab === "clientes") renderClientesTab();
  if (tab === "config") renderSettingsForm();
}
// Referencias a los gráficos para destruirlos antes de volver a dibujarlos.
let chartRevenue, chartCategory;
function renderDashboard() {
  const bs = getBookings(),
    valid = bs.filter((b) => b.status !== "cancelado"),
    month = new Date().toISOString().slice(0, 7),
    revenue = valid
      .filter((b) => b.date.startsWith(month))
      .reduce((a, b) => a + Number(b.price), 0),
    today = new Date().toISOString().slice(0, 10);
  document.getElementById("kpi-revenue").textContent =
    "$" + revenue.toLocaleString("es-AR");
  document.getElementById("kpi-today").textContent = bs.filter(
    (b) => b.date === today && b.status !== "cancelado",
  ).length;
  document.getElementById("kpi-cancel").textContent =
    (bs.length
      ? Math.round(
          (bs.filter((b) => b.status === "cancelado").length / bs.length) * 100,
        )
      : 0) + "%";
  const counts = {};
  valid.forEach(
    (b) => (counts[b.serviceTitle] = (counts[b.serviceTitle] || 0) + 1),
  );
  document.getElementById("kpi-top-service").textContent =
    Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
  if (typeof Chart === "undefined") return;
  const labels = [],
    data = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    labels.push(d.toLocaleDateString("es-AR", { weekday: "short" }));
    data.push(
      valid
        .filter((b) => b.date === key)
        .reduce((sum, b) => sum + Number(b.price), 0),
    );
  }
  if (chartRevenue) chartRevenue.destroy();
  chartRevenue = new Chart(document.getElementById("chart-revenue"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          data,
          borderColor: "#D4AF37",
          backgroundColor: "rgba(212,175,55,.15)",
          fill: true,
          tension: 0.35,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
    },
  });
  const categories = {};
  valid.forEach(
    (b) =>
      (categories[b.category || "Otros"] =
        (categories[b.category || "Otros"] || 0) + 1),
  );
  if (chartCategory) chartCategory.destroy();
  chartCategory = new Chart(document.getElementById("chart-category"), {
    type: "doughnut",
    data: {
      labels: Object.keys(categories),
      datasets: [
        {
          data: Object.values(categories),
          backgroundColor: [
            "#D4AF37",
            "#3B82F6",
            "#25D366",
            "#E5484D",
            "#9A6FE0",
          ],
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { color: "#9AA0AC" } } },
    },
  });
}
/* ================================================================
  GESTION DE TURNOS (Lista, Día, Semana + Walk-ins)
================================================================ */
let turnoFilter = "todos";
let turnoView = "lista";
let barberoFilter = "todos";
let agendaDate = new Date();

function setTurnoFilter(f) {
  turnoFilter = f;
  document
    .querySelectorAll("#turnos-filters .filter-chip")
    .forEach((x) => x.classList.toggle("active", x.dataset.f === f));
  renderTurnos();
}
function setBarberoFilter(v) {
  barberoFilter = v;
  renderTurnos();
}
function populateBarberoFilter() {
  const profs = getConfig().professionals || [];
  const sel = document.getElementById("turnos-barbero-filter");
  const current = barberoFilter;
  sel.innerHTML =
    '<option value="todos">Todos los barberos</option>' +
    profs
      .map((p) => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`)
      .join("");
  sel.value = profs.includes(current) ? current : "todos";
  barberoFilter = sel.value;
}
function setTurnoView(v) {
  turnoView = v;
  document
    .querySelectorAll(".view-switch-btn")
    .forEach((b) => b.classList.toggle("active", b.dataset.v === v));
  document.getElementById("turnos-view-lista").classList.toggle("hidden", v !== "lista");
  document.getElementById("turnos-view-dia").classList.toggle("hidden", v !== "dia");
  document.getElementById("turnos-view-semana").classList.toggle("hidden", v !== "semana");
  document.getElementById("agenda-nav").classList.toggle("hidden", v === "lista");
  renderTurnos();
}
function shiftAgendaDate(delta) {
  agendaDate.setDate(agendaDate.getDate() + delta * (turnoView === "semana" ? 7 : 1));
  renderTurnos();
}
function goToToday() {
  agendaDate = new Date();
  renderTurnos();
}
function fmtDateKey(d) {
  return d.toISOString().slice(0, 10);
}
function getWeekDates(date) {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    return x;
  });
}
function generateAgendaSlots() {
  const cfg = getConfig();
  const [oh, om] = (cfg.openHour || "09:00").split(":").map(Number);
  const [ch, cm] = (cfg.closeHour || "19:00").split(":").map(Number);
  let slots = [],
    cur = oh * 60 + om;
  const end = ch * 60 + cm;
  while (cur < end) {
    slots.push(
      `${String(Math.floor(cur / 60)).padStart(2, "0")}:${String(cur % 60).padStart(2, "0")}`,
    );
    cur += 30;
  }
  return slots;
}
function updateAgendaDateLabel() {
  const label = document.getElementById("agenda-date-label");
  if (turnoView === "dia") {
    label.textContent = agendaDate.toLocaleDateString("es-AR", {
      weekday: "long",
      day: "numeric",
      month: "short",
    });
  } else if (turnoView === "semana") {
    const dates = getWeekDates(agendaDate);
    label.textContent = `${dates[0].toLocaleDateString("es-AR", { day: "numeric", month: "short" })} – ${dates[6].toLocaleDateString("es-AR", { day: "numeric", month: "short" })}`;
  }
}

function renderTurnos() {
  populateBarberoFilter();
  updateAgendaDateLabel();
  if (turnoView === "lista") renderTurnosLista();
  else if (turnoView === "dia") renderDayView();
  else renderWeekView();
}

function renderTurnosLista() {
  let bs = getBookings();
  if (turnoFilter !== "todos") bs = bs.filter((b) => b.status === turnoFilter);
  if (barberoFilter !== "todos") bs = bs.filter((b) => b.professional === barberoFilter);
  document.getElementById("turnos-tbody").innerHTML = bs.length
    ? bs
        .map(
          (b) =>
            `<tr><td><b>${escapeHtml(b.clientName)}</b><br>${escapeHtml(b.clientPhone)}</td><td>${escapeHtml(b.serviceTitle)}</td><td>${b.date}<br>${b.time}</td><td>${escapeHtml(b.professional)}</td><td>$${Number(b.price).toLocaleString("es-AR")}</td><td><span class="badge ${b.status}">${b.status}</span><br><select class="status-select" onchange="changeStatus('${b.id}',this.value)"><option ${b.status === "pendiente" ? "selected" : ""}>pendiente</option><option ${b.status === "confirmado" ? "selected" : ""}>confirmado</option><option ${b.status === "atendido" ? "selected" : ""}>atendido</option><option ${b.status === "cancelado" ? "selected" : ""}>cancelado</option></select></td><td><div class="row-actions"><button class="btn btn-whatsapp btn-sm" onclick="sendReminder('${b.id}')">WhatsApp</button><button class="btn btn-danger btn-sm" onclick="deleteBooking('${b.id}')">Eliminar</button></div></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="7"><div class="empty-state">No hay turnos en esta categoría.</div></td></tr>';
}

function agendaChipHtml(b) {
  return `<div class="agenda-chip status-${b.status}">
    <div class="info"><b>${escapeHtml(b.clientName)}</b><span>${escapeHtml(b.serviceTitle)} · ${escapeHtml(b.professional || "")}</span></div>
    <div class="row-actions">
      <select class="status-select" onchange="changeStatus('${b.id}',this.value)">
        <option ${b.status === "pendiente" ? "selected" : ""}>pendiente</option>
        <option ${b.status === "confirmado" ? "selected" : ""}>confirmado</option>
        <option ${b.status === "atendido" ? "selected" : ""}>atendido</option>
        <option ${b.status === "cancelado" ? "selected" : ""}>cancelado</option>
      </select>
      <button class="icon-btn" onclick="sendReminder('${b.id}')" title="Recordatorio WhatsApp">💬</button>
      <button class="icon-btn" onclick="deleteBooking('${b.id}')" title="Eliminar">✕</button>
    </div>
  </div>`;
}
function renderDayView() {
  const dateKey = fmtDateKey(agendaDate);
  const slots = generateAgendaSlots();
  let bookings = getBookings().filter((b) => b.date === dateKey);
  if (barberoFilter !== "todos") bookings = bookings.filter((b) => b.professional === barberoFilter);
  document.getElementById("day-timeline").innerHTML = slots.length
    ? slots
        .map((slot) => {
          const items = bookings.filter((b) => b.time === slot);
          return `<div class="day-slot ${items.length ? "" : "empty-slot"}"><div class="time-label">${slot}</div><div class="slot-bookings">${items.map(agendaChipHtml).join("")}</div></div>`;
        })
        .join("")
    : '<div class="empty-state">No hay horario de atención configurado.</div>';
}

function renderWeekView() {
  const dates = getWeekDates(agendaDate);
  const slots = generateAgendaSlots();
  let bookings = getBookings();
  if (barberoFilter !== "todos") bookings = bookings.filter((b) => b.professional === barberoFilter);
  let html =
    `<div class="week-cell time-col head"></div>` +
    dates
      .map(
        (d) =>
          `<div class="week-cell head">${d.toLocaleDateString("es-AR", { weekday: "short" })}<div class="d">${d.getDate()}/${d.getMonth() + 1}</div></div>`,
      )
      .join("");
  slots.forEach((slot) => {
    html += `<div class="week-cell time-col">${slot}</div>`;
    dates.forEach((d) => {
      const key = fmtDateKey(d);
      const items = bookings.filter((b) => b.date === key && b.time === slot);
      html += `<div class="week-cell">${items
        .map(
          (b) =>
            `<div class="week-chip status-${b.status}" onclick="jumpToDayFromWeek('${key}')" title="${escapeHtml(b.clientName)} · ${escapeHtml(b.serviceTitle)}">${escapeHtml(b.clientName)}<br>${escapeHtml(b.serviceTitle)}</div>`,
        )
        .join("")}</div>`;
    });
  });
  document.getElementById("week-grid").innerHTML = html;
}
function jumpToDayFromWeek(dateKey) {
  agendaDate = new Date(dateKey + "T00:00:00");
  setTurnoView("dia");
}

function changeStatus(id, status) {
  const bs = getBookings(),
    b = bs.find((x) => x.id === id);
  if (b) {
    b.status = status;
    saveBookings(bs);
    renderTurnos();
  }
}
function deleteBooking(id) {
  if (confirm("¿Eliminar este turno definitivamente?")) {
    saveBookings(getBookings().filter((x) => x.id !== id));
    renderTurnos();
  }
}
function sendReminder(id) {
  const b = getBookings().find((x) => x.id === id);
  if (!b) return;
  if (!b.clientPhone || b.clientPhone === "-") {
    toast("Este turno no tiene teléfono cargado");
    return;
  }
  const msg = `Hola ${b.clientName}! 👋 Te recordamos tu turno de *${b.serviceTitle}* el ${b.date} a las ${b.time}hs. ¡Te esperamos!`;
  window.open(`https://wa.me/${b.clientPhone}?text=${encodeURIComponent(msg)}`, "_blank");
}

/* ---------- Walk-ins (cliente en puerta) ---------- */
function openWalkinForm() {
  document.getElementById("walkin-overlay").classList.add("active");
  const services = getServices();
  document.getElementById("walkin-service").innerHTML = services
    .map((s) => `<option value="${s.id}">${escapeHtml(s.title)} — $${Number(s.price).toLocaleString("es-AR")}</option>`)
    .join("");
  const profs = getConfig().professionals || ["Cualquiera disponible"];
  document.getElementById("walkin-professional").innerHTML = profs
    .map((p) => `<option>${escapeHtml(p)}</option>`)
    .join("");
  document.getElementById("walkin-date").value = new Date().toISOString().slice(0, 10);
  document.getElementById("walkin-name").value = "";
  document.getElementById("walkin-phone").value = "";
  document.getElementById("walkin-attended").checked = false;
  renderWalkinTimeOptions();
}
function onWalkinServiceChange() {}
function renderWalkinTimeOptions() {
  const slots = generateAgendaSlots();
  const dateVal = document.getElementById("walkin-date").value;
  const taken = getBookings()
    .filter((b) => b.date === dateVal && b.status !== "cancelado")
    .map((b) => b.time);
  const sel = document.getElementById("walkin-time");
  sel.innerHTML = slots
    .map((s) => `<option value="${s}" ${taken.includes(s) ? "disabled" : ""}>${s}${taken.includes(s) ? " (ocupado)" : ""}</option>`)
    .join("");
  if (dateVal === new Date().toISOString().slice(0, 10)) {
    const nowTime = new Date().toTimeString().slice(0, 5);
    const closest = slots.find((s) => s >= nowTime && !taken.includes(s));
    if (closest) sel.value = closest;
  }
}
function closeWalkinForm() {
  document.getElementById("walkin-overlay").classList.remove("active");
}
function saveWalkin() {
  const service = getServices().find((s) => s.id === document.getElementById("walkin-service").value);
  const professional = document.getElementById("walkin-professional").value;
  const date = document.getElementById("walkin-date").value;
  const time = document.getElementById("walkin-time").value;
  const name = document.getElementById("walkin-name").value.trim();
  const phone = document.getElementById("walkin-phone").value.trim();
  const attended = document.getElementById("walkin-attended").checked;
  if (!service) {
    toast("Elegí un servicio");
    return;
  }
  if (!name) {
    toast("Completá el nombre del cliente");
    return;
  }
  if (!date || !time) {
    toast("Elegí fecha y hora");
    return;
  }
  const bs = getBookings();
  bs.push({
    id: uid(),
    serviceId: service.id,
    serviceTitle: service.title,
    category: service.category,
    price: service.price,
    date,
    time,
    professional,
    clientName: name,
    clientPhone: phone || "-",
    status: attended ? "atendido" : "confirmado",
    createdAt: Date.now(),
    isWalkin: true,
  });
  saveBookings(bs);
  closeWalkinForm();
  renderTurnos();
  toast("Walk-in registrado");
}
/* ================================================================
  GESTION DE SERVICIOS
  Permite crear, editar y eliminar servicios desde el administrador.
================================================================ */
function renderAdminServices() {
  document.getElementById("admin-services-grid").innerHTML =
    getServices()
      .map(
        (s) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${s.image || ""}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(s.title)}</b><div>${escapeHtml(s.category)} · ${s.duration} min</div></div><div class="price">$${Number(s.price).toLocaleString("es-AR")}</div></div><div class="actions"><button class="btn btn-ghost btn-sm" onclick="openServiceForm('${s.id}')">Editar</button><button class="btn btn-danger btn-sm" onclick="deleteService('${s.id}')">Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste servicios.</div>';
}
// Contiene temporalmente la imagen seleccionada como una data URL.
let pendingImage = null;
function openServiceForm(id) {
  document.getElementById("service-overlay").classList.add("active");
  pendingImage = null;
  const s = id && getServices().find((x) => x.id === id);
  document.getElementById("service-form-title").textContent = s
    ? "Editar servicio"
    : "Nuevo servicio";
  document.getElementById("svc-id").value = s?.id || "";
  document.getElementById("svc-title").value = s?.title || "";
  document.getElementById("svc-price").value = s?.price || "";
  document.getElementById("svc-duration").value = s?.duration || "";
  document.getElementById("svc-category").value = s?.category || "";
  document.getElementById("svc-is-combo").checked = !!s?.isCombo;
  document.getElementById("svc-image").value = "";
  showImagePreview(s?.image || "", s?.image ? "Imagen actual" : "");
}
function showImagePreview(src, name) {
  const wrap = document.getElementById("svc-image-preview-wrap");
  wrap.classList.toggle("hidden", !src);
  document.getElementById("svc-image-preview").src = src;
  document.getElementById("svc-image-name").textContent = name;
}
function handleServiceImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    toast("Solo se permiten archivos JPG o PNG");
    event.target.value = "";
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    toast("La imagen no puede superar 2 MB");
    event.target.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    pendingImage = reader.result;
    showImagePreview(pendingImage, file.name);
  };
  reader.readAsDataURL(file);
}
function closeServiceForm() {
  document.getElementById("service-overlay").classList.remove("active");
}
function saveService() {
  const id = document.getElementById("svc-id").value,
    title = document.getElementById("svc-title").value.trim(),
    price = Number(document.getElementById("svc-price").value),
    duration = Number(document.getElementById("svc-duration").value),
    category = document.getElementById("svc-category").value.trim(),
    isCombo = document.getElementById("svc-is-combo").checked;
  if (!title || !price || !duration) {
    toast("Completá título, precio y duración");
    return;
  }
  let ss = getServices();
  if (id)
    ss = ss.map((s) =>
      s.id === id
        ? {
            ...s,
            title,
            price,
            duration,
            category,
            isCombo,
            image: pendingImage || s.image || "",
          }
        : s,
    );
  else
    ss.push({
      id: uid(),
      title,
      price,
      duration,
      category,
      isCombo,
      image: pendingImage || "",
    });
  saveServices(ss);
  closeServiceForm();
  renderAdminServices();
  renderPublic();
  toast("Servicio guardado");
}
function deleteService(id) {
  if (confirm("¿Eliminar este servicio?")) {
    saveServices(getServices().filter((s) => s.id !== id));
    renderAdminServices();
    renderPublic();
  }
}
/* ================================================================
  CONFIGURACION DEL NEGOCIO
================================================================ */
function renderSettingsForm() {
  const c = getConfig();
  document.getElementById("cfg-name").value = c.name || "";
  document.getElementById("cfg-whatsapp").value = c.whatsapp || "";
  document.getElementById("cfg-hero-title").value = (c.heroTitle || "").replace(
    /<\/?em>/g,
    "",
  );
  document.getElementById("cfg-hero-desc").value = c.heroDesc || "";
  document.getElementById("cfg-professionals").value = (
    c.professionals || []
  ).join(", ");
  document.getElementById("cfg-address").value = c.address || "";
  document.getElementById("cfg-schedule-text").value = c.scheduleText || "";
  document.getElementById("cfg-open").value = c.openHour || "09:00";
  document.getElementById("cfg-close").value = c.closeHour || "19:00";
  galleryImages = [...(c.gallery || [])];
  renderGalleryFields();
}
let galleryImages = [];

function renderGalleryFields() {
  const container = document.getElementById("gallery-inputs");
  container.innerHTML = "";

  if (galleryImages.length) {
    galleryImages.forEach((image, index) => addGalleryField(image, index));
  } else {
    addGalleryField();
  }

  updateGalleryCount();
}

function updateGalleryCount() {
  const count = galleryImages.filter(Boolean).length;
  const label = count === 1 ? "foto" : "fotos";
  document.getElementById("gallery-count").textContent = `${count} ${label}`;
}

function addGalleryField(image = "", index = galleryImages.length) {
  if (index === galleryImages.length) galleryImages.push(image);

  const row = document.createElement("div");
  row.className = "gallery-input-row";
  row.innerHTML = `
    <div class="gallery-file-control">
      <input type="file" accept="image/jpeg,image/png">
      <div class="gallery-preview ${image ? "" : "hidden"}">
        <img src="${image || ""}" alt="Vista previa de la galería">
        <span>${image ? "Imagen actual" : ""}</span>
      </div>
    </div>
    <button class="icon-btn" type="button" aria-label="Eliminar imagen">✕</button>
  `;

  const fileInput = row.querySelector("input[type='file']");
  const removeButton = row.querySelector(".icon-btn");
  fileInput.addEventListener("change", (event) =>
    handleGalleryImage(event, index, row),
  );
  removeButton.addEventListener("click", () => {
    galleryImages.splice(index, 1);
    renderGalleryFields();
  });
  document.getElementById("gallery-inputs").appendChild(row);
}

function handleGalleryImage(event, index, row) {
  const file = event.target.files[0];
  if (!file) return;

  if (!["image/jpeg", "image/png"].includes(file.type)) {
    toast("Solo se permiten archivos JPG o PNG");
    event.target.value = "";
    return;
  }

  compressImage(file)
    .then((imageData) => {
      galleryImages[index] = imageData;
      const preview = row.querySelector(".gallery-preview");
      preview.classList.remove("hidden");
      preview.querySelector("img").src = imageData;
      preview.querySelector("span").textContent = file.name;
      updateGalleryCount();
    })
    .catch(() => {
      toast("No se pudo procesar la imagen");
      event.target.value = "";
    });
}

// Reduce el peso de las fotos antes de guardarlas en localStorage.
// El formato visual se mantiene compatible con JPG y PNG en el selector.
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const maxDimension = 1600;
        const scale = Math.min(
          1,
          maxDimension / Math.max(image.width, image.height),
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas
          .getContext("2d")
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      image.onerror = reject;
      image.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function saveSettings() {
  const c = getConfig();
  c.name = document.getElementById("cfg-name").value.trim() || c.name;
  c.whatsapp = document.getElementById("cfg-whatsapp").value.trim();
  c.heroTitle = document.getElementById("cfg-hero-title").value.trim();
  c.heroDesc = document.getElementById("cfg-hero-desc").value.trim();
  c.professionals = document
    .getElementById("cfg-professionals")
    .value.split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  c.address = document.getElementById("cfg-address").value.trim();
  c.scheduleText = document.getElementById("cfg-schedule-text").value.trim();
  c.openHour = document.getElementById("cfg-open").value;
  c.closeHour = document.getElementById("cfg-close").value;
  c.gallery = galleryImages.filter(Boolean);
  try {
    saveConfig(c);
  } catch (error) {
    toast("No hay espacio suficiente para guardar más fotos");
    return;
  }
  renderPublic();
  toast("Configuración guardada");
}
/* ================================================================
  CONTENIDO DE LA LANDING (equipo, portfolio, productos, reseñas, FAQ)
  Se administra desde la pestaña "Landing" del panel. Equipo y
  Productos usan modal con foto (igual patrón que Servicios).
  Portfolio, Reseñas y FAQ se editan como listas repetibles inline.
================================================================ */
function renderLandingTab() {
  renderAdminTeam();
  portfolioDraft = [...getPortfolio()];
  renderPortfolioFields();
  renderAdminProducts();
  testimonialsDraft = [...getTestimonials()];
  renderTestimonialFields();
  faqDraft = [...getFaq()];
  renderFaqFields();
}

/* ---------- Equipo ---------- */
let pendingTeamPhoto = null;
function renderAdminTeam() {
  document.getElementById("admin-team-grid").innerHTML =
    getTeam()
      .map(
        (t) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${t.photo || ""}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(t.name)}</b><div>${escapeHtml(t.specialty || "")}</div></div></div><div class="actions"><button class="btn btn-ghost btn-sm" onclick="openTeamForm('${t.id}')">Editar</button><button class="btn btn-danger btn-sm" onclick="deleteTeamMember('${t.id}')">Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste barberos.</div>';
}
function openTeamForm(id) {
  document.getElementById("team-overlay").classList.add("active");
  pendingTeamPhoto = null;
  const t = id && getTeam().find((x) => x.id === id);
  document.getElementById("team-form-title").textContent = t
    ? "Editar barbero"
    : "Nuevo barbero";
  document.getElementById("team-id").value = t?.id || "";
  document.getElementById("team-name").value = t?.name || "";
  document.getElementById("team-specialty").value = t?.specialty || "";
  document.getElementById("team-photo").value = "";
  const wrap = document.getElementById("team-photo-preview-wrap");
  wrap.classList.toggle("hidden", !t?.photo);
  document.getElementById("team-photo-preview").src = t?.photo || "";
  document.getElementById("team-photo-name").textContent = t?.photo
    ? "Foto actual"
    : "";
}
function closeTeamForm() {
  document.getElementById("team-overlay").classList.remove("active");
}
document.getElementById("team-photo").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    toast("Solo se permiten archivos JPG o PNG");
    event.target.value = "";
    return;
  }
  compressImage(file).then((data) => {
    pendingTeamPhoto = data;
    document.getElementById("team-photo-preview-wrap").classList.remove("hidden");
    document.getElementById("team-photo-preview").src = data;
    document.getElementById("team-photo-name").textContent = file.name;
  });
});
function saveTeamMember() {
  const id = document.getElementById("team-id").value,
    name = document.getElementById("team-name").value.trim(),
    specialty = document.getElementById("team-specialty").value.trim();
  if (!name) {
    toast("Completá el nombre del barbero");
    return;
  }
  let team = getTeam();
  if (id)
    team = team.map((t) =>
      t.id === id
        ? { ...t, name, specialty, photo: pendingTeamPhoto || t.photo || "" }
        : t,
    );
  else team.push({ id: uid(), name, specialty, photo: pendingTeamPhoto || "" });
  try {
    saveTeam(team);
  } catch (e) {
    toast("No hay espacio suficiente para guardar la foto");
    return;
  }
  closeTeamForm();
  renderAdminTeam();
  renderPublic();
  toast("Barbero guardado");
}
function deleteTeamMember(id) {
  if (!confirm("¿Eliminar este barbero?")) return;
  saveTeam(getTeam().filter((t) => t.id !== id));
  renderAdminTeam();
  renderPublic();
}

/* ---------- Productos ---------- */
let pendingProductPhoto = null;
function renderAdminProducts() {
  document.getElementById("admin-products-grid").innerHTML =
    getProducts()
      .map(
        (p) =>
          `<div class="admin-service-card"><div class="img" style="background-image:url('${p.image || ""}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(p.name)}</b></div><div class="price">$${Number(p.price).toLocaleString("es-AR")}</div></div><div class="actions"><button class="btn btn-ghost btn-sm" onclick="openProductForm('${p.id}')">Editar</button><button class="btn btn-danger btn-sm" onclick="deleteProduct('${p.id}')">Eliminar</button></div></div></div>`,
      )
      .join("") ||
    '<div class="empty-state">Todavía no cargaste productos.</div>';
}
function openProductForm(id) {
  document.getElementById("product-overlay").classList.add("active");
  pendingProductPhoto = null;
  const p = id && getProducts().find((x) => x.id === id);
  document.getElementById("product-form-title").textContent = p
    ? "Editar producto"
    : "Nuevo producto";
  document.getElementById("product-id").value = p?.id || "";
  document.getElementById("product-name").value = p?.name || "";
  document.getElementById("product-price").value = p?.price || "";
  document.getElementById("product-stock").value =
    p?.stock !== undefined ? p.stock : 10;
  document.getElementById("product-low-stock").value =
    p?.lowStockThreshold !== undefined ? p.lowStockThreshold : 5;
  document.getElementById("product-photo").value = "";
  const wrap = document.getElementById("product-photo-preview-wrap");
  wrap.classList.toggle("hidden", !p?.image);
  document.getElementById("product-photo-preview").src = p?.image || "";
  document.getElementById("product-photo-name").textContent = p?.image
    ? "Imagen actual"
    : "";
}
function closeProductForm() {
  document.getElementById("product-overlay").classList.remove("active");
}
document
  .getElementById("product-photo")
  .addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      toast("Solo se permiten archivos JPG o PNG");
      event.target.value = "";
      return;
    }
    compressImage(file).then((data) => {
      pendingProductPhoto = data;
      document
        .getElementById("product-photo-preview-wrap")
        .classList.remove("hidden");
      document.getElementById("product-photo-preview").src = data;
      document.getElementById("product-photo-name").textContent = file.name;
    });
  });
function saveProduct() {
  const id = document.getElementById("product-id").value,
    name = document.getElementById("product-name").value.trim(),
    price = Number(document.getElementById("product-price").value),
    stock = Number(document.getElementById("product-stock").value) || 0,
    lowStockThreshold =
      Number(document.getElementById("product-low-stock").value) || 0;
  if (!name || !price) {
    toast("Completá nombre y precio del producto");
    return;
  }
  let products = getProducts();
  if (id)
    products = products.map((p) =>
      p.id === id
        ? {
            ...p,
            name,
            price,
            stock,
            lowStockThreshold,
            image: pendingProductPhoto || p.image || "",
          }
        : p,
    );
  else
    products.push({
      id: uid(),
      name,
      price,
      stock,
      lowStockThreshold,
      image: pendingProductPhoto || "",
    });
  try {
    saveProducts(products);
  } catch (e) {
    toast("No hay espacio suficiente para guardar la foto");
    return;
  }
  closeProductForm();
  renderAdminProducts();
  renderStockTab();
  renderPublic();
  toast("Producto guardado");
}
function deleteProduct(id) {
  if (!confirm("¿Eliminar este producto?")) return;
  saveProducts(getProducts().filter((p) => p.id !== id));
  renderAdminProducts();
  renderStockTab();
  renderPublic();
}

/* ---------- Portfolio (fotos de trabajos, equipo y local) ---------- */
let portfolioDraft = [];
function renderPortfolioFields() {
  const container = document.getElementById("portfolio-inputs");
  container.innerHTML = "";
  portfolioDraft.forEach((item, index) => addPortfolioField(item, index));
  updatePortfolioCount();
}
function updatePortfolioCount() {
  const count = portfolioDraft.filter((x) => x?.image).length;
  document.getElementById("portfolio-count").textContent =
    count + (count === 1 ? " foto" : " fotos");
}
function addPortfolioField(item = { image: "", category: "Cortes" }, index = portfolioDraft.length) {
  if (index === portfolioDraft.length) portfolioDraft.push(item);
  const row = document.createElement("div");
  row.className = "gallery-input-row";
  row.innerHTML = `
    <div class="gallery-file-control">
      <input type="file" accept="image/jpeg,image/png">
      <div class="gallery-preview ${item.image ? "" : "hidden"}">
        <img src="${item.image || ""}" alt="Vista previa del portfolio">
        <span>${item.image ? "Imagen cargada" : ""}</span>
      </div>
      <select style="margin-top:8px;max-width:180px;background:var(--card-2);border:1px solid var(--border);color:var(--text);padding:8px 10px;border-radius:8px;">
        <option value="Cortes" ${item.category === "Cortes" ? "selected" : ""}>Cortes</option>
        <option value="Equipo" ${item.category === "Equipo" ? "selected" : ""}>Equipo</option>
        <option value="Local" ${item.category === "Local" ? "selected" : ""}>Local</option>
      </select>
    </div>
    <button class="icon-btn" type="button" aria-label="Eliminar foto">✕</button>
  `;
  const fileInput = row.querySelector("input[type='file']");
  const select = row.querySelector("select");
  const removeBtn = row.querySelector(".icon-btn");
  fileInput.addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      toast("Solo se permiten archivos JPG o PNG");
      event.target.value = "";
      return;
    }
    compressImage(file).then((data) => {
      portfolioDraft[index] = { ...portfolioDraft[index], image: data };
      const preview = row.querySelector(".gallery-preview");
      preview.classList.remove("hidden");
      preview.querySelector("img").src = data;
      preview.querySelector("span").textContent = file.name;
      updatePortfolioCount();
    });
  });
  select.addEventListener("change", () => {
    portfolioDraft[index] = { ...portfolioDraft[index], category: select.value };
  });
  removeBtn.addEventListener("click", () => {
    portfolioDraft.splice(index, 1);
    renderPortfolioFields();
  });
  container_for_portfolio().appendChild(row);
}
function container_for_portfolio() {
  return document.getElementById("portfolio-inputs");
}

/* ---------- Reseñas ---------- */
let testimonialsDraft = [];
function renderTestimonialFields() {
  const container = document.getElementById("testimonial-inputs");
  container.innerHTML = "";
  if (!testimonialsDraft.length) testimonialsDraft.push({ name: "", stars: 5, comment: "" });
  testimonialsDraft.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "repeatable-row";
    row.innerHTML = `
      <div class="fields">
        <input type="text" placeholder="Nombre del cliente" value="${item.name ? escapeHtml(item.name) : ""}" data-f="name">
        <select data-f="stars">
          ${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${item.stars === n ? "selected" : ""}>${"★".repeat(n)} (${n})</option>`).join("")}
        </select>
        <textarea rows="2" placeholder="Comentario del cliente" data-f="comment">${item.comment ? escapeHtml(item.comment) : ""}</textarea>
      </div>
      <button class="icon-btn" type="button" aria-label="Eliminar reseña">✕</button>
    `;
    row.querySelector("[data-f='name']").addEventListener("input", (e) => {
      testimonialsDraft[index].name = e.target.value;
    });
    row.querySelector("[data-f='stars']").addEventListener("change", (e) => {
      testimonialsDraft[index].stars = Number(e.target.value);
    });
    row.querySelector("[data-f='comment']").addEventListener("input", (e) => {
      testimonialsDraft[index].comment = e.target.value;
    });
    row.querySelector(".icon-btn").addEventListener("click", () => {
      testimonialsDraft.splice(index, 1);
      renderTestimonialFields();
    });
    document.getElementById("testimonial-inputs").appendChild(row);
  });
}
function addTestimonialField() {
  testimonialsDraft.push({ name: "", stars: 5, comment: "" });
  renderTestimonialFields();
}

/* ---------- Preguntas frecuentes ---------- */
let faqDraft = [];
function renderFaqFields() {
  const container = document.getElementById("faq-inputs");
  container.innerHTML = "";
  if (!faqDraft.length) faqDraft.push({ q: "", a: "" });
  faqDraft.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "repeatable-row";
    row.innerHTML = `
      <div class="fields">
        <input type="text" placeholder="Pregunta" value="${item.q ? escapeHtml(item.q) : ""}" data-f="q">
        <textarea rows="2" placeholder="Respuesta" data-f="a">${item.a ? escapeHtml(item.a) : ""}</textarea>
      </div>
      <button class="icon-btn" type="button" aria-label="Eliminar pregunta">✕</button>
    `;
    row.querySelector("[data-f='q']").addEventListener("input", (e) => {
      faqDraft[index].q = e.target.value;
    });
    row.querySelector("[data-f='a']").addEventListener("input", (e) => {
      faqDraft[index].a = e.target.value;
    });
    row.querySelector(".icon-btn").addEventListener("click", () => {
      faqDraft.splice(index, 1);
      renderFaqFields();
    });
    document.getElementById("faq-inputs").appendChild(row);
  });
}
function addFaqField() {
  faqDraft.push({ q: "", a: "" });
  renderFaqFields();
}

/* ---------- Guardado conjunto de Portfolio + Reseñas + FAQ ---------- */
function saveLandingContent() {
  const portfolio = portfolioDraft
    .filter((x) => x?.image)
    .map((x) => ({ id: x.id || uid(), image: x.image, category: x.category || "Cortes" }));
  const testimonials = testimonialsDraft
    .filter((x) => x?.name && x?.comment)
    .map((x) => ({ id: x.id || uid(), name: x.name, stars: x.stars || 5, comment: x.comment }));
  const faq = faqDraft
    .filter((x) => x?.q && x?.a)
    .map((x) => ({ id: x.id || uid(), q: x.q, a: x.a }));
  try {
    savePortfolio(portfolio);
    saveTestimonials(testimonials);
    saveFaq(faq);
  } catch (e) {
    toast("No hay espacio suficiente para guardar todas las fotos");
    return;
  }
  portfolioDraft = [...portfolio];
  testimonialsDraft = [...testimonials];
  faqDraft = [...faq];
  renderPortfolioFields();
  renderTestimonialFields();
  renderFaqFields();
  renderPublic();
  toast("Contenido de la landing guardado");
}

/* ================================================================
  BARBEROS: COMISIONES, VENTAS DE PRODUCTOS Y ASISTENCIA
================================================================ */
function renderBarberosTab() {
  populateCommissionMonthSelect();
  renderCommissions();
  populateSaleAndAttendanceSelects();
  renderProductSalesTable();
  if (!document.getElementById("attendance-date").value)
    document.getElementById("attendance-date").value = new Date()
      .toISOString()
      .slice(0, 10);
  renderAttendanceTable();
}

function populateCommissionMonthSelect() {
  const sel = document.getElementById("commission-month");
  const current = sel.value;
  const now = new Date();
  const months = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString("es-AR", { month: "long", year: "numeric" });
    months.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
  }
  sel.innerHTML = months.map((m) => `<option value="${m.value}">${m.label}</option>`).join("");
  sel.value = months.some((m) => m.value === current) ? current : months[0].value;
}

function renderCommissions() {
  const month = document.getElementById("commission-month").value;
  const team = getTeam();
  const bookings = getBookings().filter((b) => b.status === "atendido" && b.date.startsWith(month));
  const sales = getProductSales().filter((s) => s.date.startsWith(month));
  document.getElementById("commissions-tbody").innerHTML = team.length
    ? team
        .map((t) => {
          const tBookings = bookings.filter((b) => b.professional === t.name);
          const serviceRevenue = tBookings.reduce((sum, b) => sum + Number(b.price), 0);
          const tSales = sales.filter((s) => s.professional === t.name);
          const productRevenue = tSales.reduce((sum, s) => sum + Number(s.total), 0);
          const rate = t.commissionRate !== undefined ? t.commissionRate : 40;
          const commission = Math.round(((serviceRevenue + productRevenue) * rate) / 100);
          return `<tr><td><b>${escapeHtml(t.name)}</b></td><td>${tBookings.length}</td><td>$${serviceRevenue.toLocaleString("es-AR")}</td><td>$${productRevenue.toLocaleString("es-AR")}</td><td><input type="number" class="status-select" style="width:64px" value="${rate}" onchange="updateCommissionRate('${t.id}', this.value)"> %</td><td><b style="color:var(--gold)">$${commission.toLocaleString("es-AR")}</b></td></tr>`;
        })
        .join("")
    : '<tr><td colspan="6"><div class="empty-state">Todavía no cargaste barberos en la pestaña Landing.</div></td></tr>';
}
function updateCommissionRate(id, value) {
  saveTeam(getTeam().map((t) => (t.id === id ? { ...t, commissionRate: Number(value) } : t)));
  renderCommissions();
}

function populateSaleAndAttendanceSelects() {
  const products = getProducts();
  document.getElementById("sale-product").innerHTML = products
    .map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (stock: ${p.stock})</option>`)
    .join("");
  const profs = getConfig().professionals || [];
  document.getElementById("sale-professional").innerHTML = profs
    .map((p) => `<option>${escapeHtml(p)}</option>`)
    .join("");
  document.getElementById("attendance-professional").innerHTML = profs
    .map((p) => `<option>${escapeHtml(p)}</option>`)
    .join("");
}
function registerProductSale() {
  const productId = document.getElementById("sale-product").value;
  const qty = Number(document.getElementById("sale-qty").value) || 1;
  const professional = document.getElementById("sale-professional").value;
  const products = getProducts();
  const product = products.find((p) => p.id === productId);
  if (!product) {
    toast("Cargá al menos un producto en la pestaña Landing");
    return;
  }
  if (qty > Number(product.stock)) {
    toast("No hay stock suficiente para esa cantidad");
    return;
  }
  const total = product.price * qty;
  const sales = getProductSales();
  sales.push({
    id: uid(),
    productId,
    productName: product.name,
    price: product.price,
    qty,
    total,
    professional,
    date: new Date().toISOString().slice(0, 10),
    createdAt: Date.now(),
  });
  saveProductSales(sales);
  saveProducts(products.map((p) => (p.id === productId ? { ...p, stock: p.stock - qty } : p)));
  document.getElementById("sale-qty").value = 1;
  renderBarberosTab();
  toast("Venta registrada, stock actualizado");
}
function deleteProductSale(id) {
  if (!confirm("¿Eliminar este registro de venta? El stock no se repone automáticamente.")) return;
  saveProductSales(getProductSales().filter((s) => s.id !== id));
  renderProductSalesTable();
  renderCommissions();
}
function renderProductSalesTable() {
  const sales = getProductSales().slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 25);
  document.getElementById("product-sales-tbody").innerHTML = sales.length
    ? sales
        .map(
          (s) =>
            `<tr><td>${s.date}</td><td>${escapeHtml(s.productName)}</td><td>${s.qty}</td><td>${escapeHtml(s.professional)}</td><td>$${Number(s.total).toLocaleString("es-AR")}</td><td><button class="btn btn-danger btn-sm" onclick="deleteProductSale('${s.id}')">Eliminar</button></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="6"><div class="empty-state">Todavía no se registraron ventas.</div></td></tr>';
}

function registerAttendance() {
  const professional = document.getElementById("attendance-professional").value;
  const date = document.getElementById("attendance-date").value;
  const checkIn = document.getElementById("attendance-checkin").value;
  const checkOut = document.getElementById("attendance-checkout").value;
  if (!professional || !date) {
    toast("Elegí barbero y fecha");
    return;
  }
  if (!checkIn && !checkOut) {
    toast("Cargá al menos un horario de entrada o salida");
    return;
  }
  const records = getAttendance();
  records.push({
    id: uid(),
    professional,
    date,
    checkIn: checkIn || "-",
    checkOut: checkOut || "-",
    createdAt: Date.now(),
  });
  saveAttendance(records);
  document.getElementById("attendance-checkin").value = "";
  document.getElementById("attendance-checkout").value = "";
  renderAttendanceTable();
  toast("Asistencia registrada");
}
function deleteAttendance(id) {
  saveAttendance(getAttendance().filter((a) => a.id !== id));
  renderAttendanceTable();
}
function renderAttendanceTable() {
  const records = getAttendance().slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
  document.getElementById("attendance-tbody").innerHTML = records.length
    ? records
        .map(
          (a) =>
            `<tr><td>${a.date}</td><td>${escapeHtml(a.professional)}</td><td>${a.checkIn}</td><td>${a.checkOut}</td><td><button class="btn btn-danger btn-sm" onclick="deleteAttendance('${a.id}')">Eliminar</button></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="5"><div class="empty-state">Todavía no hay registros de asistencia.</div></td></tr>';
}

/* ---------- Stock ---------- */
function renderStockTab() {
  const products = getProducts();
  const sales = getProductSales();
  const low = products.filter(isStockAlert);
  const stockValue = products.reduce((sum, p) => sum + Number(p.stock) * Number(p.price), 0);
  const month = new Date().toISOString().slice(0, 7);
  const monthSales = sales
    .filter((sale) => sale.date.startsWith(month))
    .reduce((sum, sale) => sum + Number(sale.total), 0);
  document.getElementById("stock-kpi-grid").innerHTML = [
    ["Unidades disponibles", products.reduce((sum, p) => sum + Number(p.stock), 0), ""],
    ["Productos con alerta", low.length, low.length ? "danger" : ""],
    ["Valor del inventario", "$" + stockValue.toLocaleString("es-AR"), "gold"],
    ["Ventas del mes", "$" + monthSales.toLocaleString("es-AR"), "neon"],
  ]
    .map((item) => `<div class="kpi-card ${item[2]}"><div class="label">${item[0]}</div><div class="value">${item[1]}</div></div>`)
    .join("");
  const alertCard = document.getElementById("stock-alert-card");
  alertCard.classList.toggle("hidden", low.length === 0);
  document.getElementById("stock-alert-count").textContent = `${low.length} ${low.length === 1 ? "producto" : "productos"}`;
  document.getElementById("stock-alert-grid").innerHTML = low
    .map((p) => `<div class="stock-alert-item"><b>${escapeHtml(p.name)}</b><strong>${Number(p.stock)} u.</strong><span>Mínimo: ${Number(p.lowStockThreshold)}</span><button class="btn btn-danger btn-sm" onclick="goRestockProduct('${p.id}')">Reponer</button></div>`)
    .join("");

  const productSelect = document.getElementById("stock-movement-product");
  productSelect.innerHTML = products.length
    ? products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (actual: ${p.stock})</option>`).join("")
    : '<option value="">No hay productos cargados</option>';
  document.getElementById("stock-products-grid").innerHTML = products.length
    ? products.map((p) => {
        const isLow = isStockAlert(p);
        return `<div class="stock-item ${isLow ? "is-low" : ""}"><div><b>${escapeHtml(p.name)}</b><span> Mínimo: ${p.lowStockThreshold}</span></div><strong>${p.stock} u.</strong><small>${isLow ? "Reponer pronto" : "Stock disponible"}</small></div>`;
      }).join("")
    : '<div class="empty-state">Todavía no cargaste productos en Landing.</div>';
  renderStockMovements();
}

function isStockAlert(product) {
  const stock = Number(product.stock);
  const threshold = Number(product.lowStockThreshold);
  return stock <= 0 || (Number.isFinite(threshold) && threshold > 0 && stock <= threshold);
}

function updateStockMovementHint() {
  const isAdjustment = document.getElementById("stock-movement-type").value === "ajuste";
  const label = document.getElementById("stock-movement-quantity-label");
  const input = document.getElementById("stock-movement-quantity");
  label.textContent = isAdjustment ? "Nuevo stock contado" : "Cantidad a ingresar";
  input.min = isAdjustment ? "0" : "1";
  input.value = isAdjustment ? getProducts().find((p) => p.id === document.getElementById("stock-movement-product").value)?.stock || 0 : 1;
}

function registerStockMovement() {
  const productId = document.getElementById("stock-movement-product").value;
  const type = document.getElementById("stock-movement-type").value;
  const quantity = Number(document.getElementById("stock-movement-quantity").value);
  const note = document.getElementById("stock-movement-note").value.trim();
  const products = getProducts();
  const product = products.find((p) => p.id === productId);
  if (!product || !Number.isFinite(quantity) || quantity < 0 || (type === "ingreso" && quantity < 1)) {
    toast("Completá un movimiento válido");
    return;
  }
  const currentStock = Number(product.stock) || 0;
  const delta = type === "ajuste" ? quantity - currentStock : quantity;
  if (type === "ajuste" && delta === 0) {
    toast("El stock contado no cambió");
    return;
  }
  saveProducts(products.map((p) => (p.id === productId ? { ...p, stock: currentStock + delta } : p)));
  const movements = getStockMovements();
  movements.push({ id: uid(), productId, productName: product.name, type, quantity: delta, note, date: new Date().toISOString().slice(0, 10), createdAt: Date.now() });
  saveStockMovements(movements);
  document.getElementById("stock-movement-note").value = "";
  renderStockTab();
  toast("Stock actualizado");
}

function renderStockMovements() {
  const movements = [
    ...getStockMovements(),
    ...getProductSales().map((sale) => ({ ...sale, type: "venta", quantity: -Number(sale.qty), note: `Barberos · ${sale.professional}` })),
  ].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
  document.getElementById("stock-movements-tbody").innerHTML = movements.length
    ? movements.map((movement) => `<tr><td>${movement.date}</td><td>${escapeHtml(movement.productName)}</td><td><span class="stock-movement-type ${movement.type}">${movement.type === "ingreso" ? "Ingreso" : movement.type === "ajuste" ? "Ajuste" : "Venta"}</span></td><td class="${movement.quantity < 0 ? "stock-out" : "stock-in"}">${movement.quantity > 0 ? "+" : ""}${movement.quantity}</td><td>${escapeHtml(movement.note || "-")}</td></tr>`).join("")
    : '<tr><td colspan="5"><div class="empty-state">Todavía no hay movimientos registrados.</div></td></tr>';
}

/* ================================================================
  CLIENTES (CRM) E INVENTARIO
================================================================ */
function renderClientesTab() {
  renderLowStockAlerts();
  renderClients();
}
function renderLowStockAlerts() {
  const low = getProducts().filter((p) => Number(p.stock) <= Number(p.lowStockThreshold));
  document.getElementById("low-stock-card").classList.toggle("hidden", low.length === 0);
  document.getElementById("low-stock-grid").innerHTML = low
    .map(
      (p) =>
        `<div class="admin-service-card"><div class="img" style="background-image:url('${p.image || ""}')"></div><div class="body"><div class="top-row"><div><b>${escapeHtml(p.name)}</b><div style="color:var(--danger);font-size:.78rem;margin-top:4px;">Stock: ${p.stock} (mínimo ${p.lowStockThreshold})</div></div></div><div class="actions"><button class="btn btn-gold btn-sm" onclick="goRestockProduct('${p.id}')">Reponer stock</button></div></div></div>`,
    )
    .join("");
}
function goRestockProduct(id) {
  setAdminTab("landing");
  setTimeout(() => openProductForm(id), 60);
}

function getClientsList() {
  const bookings = getBookings().filter((b) => b.status !== "cancelado");
  const map = {};
  bookings.forEach((b) => {
    const key = b.clientPhone && b.clientPhone !== "-" ? b.clientPhone : b.clientName;
    if (!map[key]) map[key] = { phone: b.clientPhone, name: b.clientName, visits: [], totalSpent: 0 };
    map[key].visits.push(b);
    map[key].totalSpent += Number(b.price) || 0;
    map[key].name = b.clientName;
  });
  return Object.values(map).map((c) => {
    const counts = {};
    c.visits.forEach((v) => (counts[v.serviceTitle] = (counts[v.serviceTitle] || 0) + 1));
    const preferred = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const lastVisit = c.visits.slice().sort((a, b) => ((a.date + a.time < b.date + b.time) ? 1 : -1))[0];
    return {
      phone: c.phone,
      name: c.name,
      visitsCount: c.visits.length,
      preferredService: preferred ? preferred[0] : "-",
      lastVisitDate: lastVisit ? lastVisit.date : "-",
      totalSpent: c.totalSpent,
    };
  });
}
function renderClients() {
  const search = (document.getElementById("client-search").value || "").toLowerCase();
  let clients = getClientsList();
  if (search)
    clients = clients.filter(
      (c) => c.name.toLowerCase().includes(search) || (c.phone || "").includes(search),
    );
  clients.sort((a, b) => b.visitsCount - a.visitsCount);
  document.getElementById("clients-tbody").innerHTML = clients.length
    ? clients
        .map(
          (c) =>
            `<tr><td><b>${escapeHtml(c.name)}</b></td><td>${escapeHtml(c.phone || "-")}</td><td>${c.visitsCount}</td><td>${escapeHtml(c.preferredService)}</td><td>${c.lastVisitDate}</td><td>$${Number(c.totalSpent).toLocaleString("es-AR")}</td><td><button class="btn btn-ghost btn-sm" onclick="openClientModal('${encodeURIComponent(c.phone || c.name)}')">Ver ficha</button></td></tr>`,
        )
        .join("")
    : '<tr><td colspan="7"><div class="empty-state">Todavía no hay clientes con turnos registrados.</div></td></tr>';
}

let currentClientKey = null;
function openClientModal(encodedKey) {
  currentClientKey = decodeURIComponent(encodedKey);
  const client = getClientsList().find((c) => (c.phone || c.name) === currentClientKey);
  if (!client) return;
  document.getElementById("client-modal-name").textContent = client.name;
  document.getElementById("client-modal-summary").innerHTML =
    `<div><b>Teléfono:</b> ${escapeHtml(client.phone || "-")}</div>` +
    `<div><b>Visitas:</b> ${client.visitsCount}</div>` +
    `<div><b>Servicio preferido:</b> ${escapeHtml(client.preferredService)}</div>` +
    `<div><b>Última visita:</b> ${client.lastVisitDate}</div>` +
    `<div><b>Total gastado:</b> $${Number(client.totalSpent).toLocaleString("es-AR")}</div>`;
  document.getElementById("client-modal-notes").value = getClientNotes()[currentClientKey] || "";
  document.getElementById("client-overlay").classList.add("active");
}
function closeClientModal() {
  document.getElementById("client-overlay").classList.remove("active");
}
function saveClientNote() {
  const notes = getClientNotes();
  notes[currentClientKey] = document.getElementById("client-modal-notes").value.trim();
  saveClientNotes(notes);
  closeClientModal();
  toast("Notas guardadas");
}

document
  .getElementById("svc-image")
  .addEventListener("change", handleServiceImage);
document
  .getElementById("pick-professional")
  .addEventListener("change", checkStep2Complete);
window.addEventListener("hashchange", () =>
  location.hash === "#admin" ? goAdmin() : goPublic(),
);
if (location.hash === "#admin") goAdmin();
else renderPublic();
