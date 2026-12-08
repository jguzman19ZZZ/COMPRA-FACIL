(() => {
  "use strict";
  const API_BASE = "/api";
  const TOKEN_KEY = "cf_token";
  const $ = (id) => document.getElementById(id);
  const state = { products: [], category: "todas", query: "", sort: "featured", cart: {}, user: null, favorites: new Set(), authMode: "login" };

  // Light mode is always the default. Theme choice is temporary for this page visit.
  function applyTheme(theme) {
    const dark = theme === "dark";
    document.body.dataset.theme = dark ? "dark" : "light";
    $("themeIcon").textContent = dark ? "☀" : "☾";
    $("themeLabel").textContent = dark ? "Claro" : "Oscuro";
    $("themeToggle").setAttribute("aria-label", dark ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
  }

  const money = (value) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(Number(value || 0));
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
  const token = () => localStorage.getItem(TOKEN_KEY);
  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (token()) headers.Authorization = `Bearer ${token()}`;
    const response = await fetch(API_BASE + path, { ...options, headers });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      if (response.status === 401) {
        localStorage.removeItem(TOKEN_KEY);
        state.user = null;
        updateAccount();
      }
      throw new Error(data.error || `Error ${response.status}`);
    }
    return data;
  }
  function toast(message) {
    const el = $("toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 2400);
  }
  function categoryName(cat) {
    return ({ tecnologia:"Tecnología", moda:"Moda", accesorios:"Accesorios" })[cat] || "General";
  }
  function productById(id) { return state.products.find(p => String(p.id) === String(id)); }
  function updateAccount() {
    $("accountLabel").textContent = state.user ? (state.user.name.split(" ")[0] || "Mi cuenta") : "Mi cuenta";
  }
  function setCategory(category) {
    state.category = category;
    document.querySelectorAll("[data-category]").forEach(btn => btn.classList.toggle("active", btn.dataset.category === category));
    renderProducts();
  }
  function filteredProducts() {
    let items = [...state.products];
    if (state.category !== "todas") items = items.filter(p => p.cat === state.category);
    if (state.query) items = items.filter(p => `${p.name} ${p.cat}`.toLowerCase().includes(state.query));
    if (state.sort === "price-asc") items.sort((a,b) => a.price-b.price);
    if (state.sort === "price-desc") items.sort((a,b) => b.price-a.price);
    if (state.sort === "name") items.sort((a,b) => a.name.localeCompare(b.name, "es"));
    return items;
  }
  function renderProducts() {
    const items = filteredProducts();
    $("allCount").textContent = state.products.length;
    $("resultLabel").textContent = `${items.length} producto${items.length === 1 ? "" : "s"}`;
    $("productGrid").innerHTML = items.length ? items.map(p => `
      <article class="product-card">
        <div class="product-visual"><span class="product-emoji">${escapeHtml(p.emoji || "🛍️")}</span>
          <button class="fav-btn ${state.favorites.has(Number(p.id)) ? "active" : ""}" data-favorite="${p.id}" aria-label="Agregar a favoritos">${state.favorites.has(Number(p.id)) ? "♥" : "♡"}</button>
        </div>
        <div class="product-info"><span class="product-category">${escapeHtml(categoryName(p.cat))}</span><h3>${escapeHtml(p.name)}</h3>
          <div class="product-bottom"><span class="price">${money(p.price)}</span><button class="add-btn" data-add="${p.id}">＋ Agregar</button></div>
        </div>
      </article>`).join("") : `<div class="empty-state">No encontramos productos con esa búsqueda.</div>`;
  }
  function cartCount() { return Object.values(state.cart).reduce((sum, qty) => sum + qty, 0); }
  function cartTotal() { return Object.entries(state.cart).reduce((sum,[id,qty]) => sum + (productById(id)?.price || 0) * qty, 0); }
  function renderCart() {
    $("cartCount").textContent = cartCount();
    const entries = Object.entries(state.cart).filter(([id,qty]) => qty > 0 && productById(id));
    $("cartItems").innerHTML = entries.length ? entries.map(([id,qty]) => {
      const p = productById(id);
      return `<div class="cart-row"><div class="item-emoji">${escapeHtml(p.emoji || "🛍️")}</div><div><strong>${escapeHtml(p.name)}</strong><small>${money(p.price)} c/u</small></div><div class="qty-control"><button data-qty="${id}" data-delta="-1">−</button><span>${qty}</span><button data-qty="${id}" data-delta="1">+</button></div></div>`;
    }).join("") : `<div class="empty-state">Tu carrito está vacío.<br>Agrega productos para comenzar.</div>`;
    $("cartTotal").textContent = money(cartTotal());
    $("checkoutButton").disabled = !entries.length;
  }
  function openCart() {
    renderCart(); $("overlay").classList.add("show"); $("cartDrawer").classList.add("open"); $("cartDrawer").setAttribute("aria-hidden","false");
  }
  function closeCart() {
    $("overlay").classList.remove("show"); $("cartDrawer").classList.remove("open"); $("cartDrawer").setAttribute("aria-hidden","true");
  }
  function openAuth(mode = "login") {
    setAuthMode(mode); $("authModal").classList.add("open"); $("authModal").setAttribute("aria-hidden","false"); $("overlay").classList.add("show");
  }
  function closeAuth() {
    $("authModal").classList.remove("open"); $("authModal").setAttribute("aria-hidden","true");
    if (!$("cartDrawer").classList.contains("open")) $("overlay").classList.remove("show");
  }
  function setAuthMode(mode) {
    state.authMode = mode;
    const register = mode === "register";
    $("nameField").hidden = !register;
    $("nameInput").required = register;
    $("authTitle").textContent = register ? "Crea tu cuenta" : "¡Qué bueno verte!";
    $("authSubtitle").textContent = register ? "Regístrate para comenzar a comprar." : "Ingresa tus datos para continuar.";
    $("authSubmit").innerHTML = register ? "Crear cuenta <span>→</span>" : "Iniciar sesión <span>→</span>";
    $("passwordInput").autocomplete = register ? "new-password" : "current-password";
    $("switchAuthText").innerHTML = register ? '¿Ya tienes cuenta? <button type="button" data-mode="login">Inicia sesión</button>' : '¿Aún no tienes cuenta? <button type="button" data-mode="register">Regístrate</button>';
    document.querySelectorAll(".auth-tab").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    $("authMessage").textContent = ""; $("authMessage").classList.remove("success");
  }
  async function submitAuth(event) {
    event.preventDefault();
    const register = state.authMode === "register";
    const payload = { email: $("emailInput").value.trim(), password: $("passwordInput").value };
    if (register) payload.name = $("nameInput").value.trim();
    const submit = $("authSubmit"); submit.disabled = true; submit.textContent = "Procesando...";
    $("authMessage").textContent = "";
    try {
      const data = await api(register ? "/register" : "/login", { method:"POST", body:JSON.stringify(payload) });
      localStorage.setItem(TOKEN_KEY, data.token);
      state.user = data.user;
      await loadProfile();
      updateAccount(); closeAuth(); $("authForm").reset();
      toast(register ? "¡Tu cuenta fue creada!" : "¡Sesión iniciada!");
    } catch (error) {
      $("authMessage").textContent = error.message;
    } finally {
      submit.disabled = false;
      $("authSubmit").innerHTML = register ? "Crear cuenta <span>→</span>" : "Iniciar sesión <span>→</span>";
    }
  }
  async function loadProfile() {
    if (!token()) { state.user = null; state.favorites.clear(); updateAccount(); return; }
    try {
      const data = await api("/me");
      state.user = data.user;
      state.favorites = new Set((data.favorites || []).map(Number));
    } catch {
      state.user = null; state.favorites.clear();
      localStorage.removeItem(TOKEN_KEY);
    }
    updateAccount(); renderProducts();
  }
  async function toggleFavorite(id) {
    if (!state.user) { openAuth("login"); toast("Inicia sesión para guardar favoritos."); return; }
    try {
      const result = await api(`/favorites/${id}`, { method:"POST", body:"{}" });
      if (result.fav) state.favorites.add(Number(id)); else state.favorites.delete(Number(id));
      renderProducts();
    } catch (error) { toast(error.message); }
  }
  async function checkout() {
    if (!cartCount()) return;
    if (!state.user) { closeCart(); openAuth("login"); toast("Inicia sesión para finalizar tu compra."); return; }
    const items = Object.entries(state.cart).map(([id,qty]) => ({ id:Number(id), qty }));
    const button = $("checkoutButton"); button.disabled = true; button.textContent = "Procesando...";
    try {
      const order = await api("/orders", { method:"POST", body:JSON.stringify({ items }) });
      state.cart = {}; renderCart(); closeCart();
      toast(`¡Pedido #${order.id} registrado! Total: ${money(order.total)}`);
    } catch (error) { toast(error.message); }
    finally { button.innerHTML = 'Finalizar compra <span>→</span>'; button.disabled = !cartCount(); }
  }
  async function init() {
    $("year").textContent = new Date().getFullYear();
    $("productGrid").innerHTML = `<div class="loading">Cargando productos...</div>`;
    try {
      state.products = await api("/products");
      renderProducts();
    } catch (error) {
      $("productGrid").innerHTML = `<div class="empty-state">No se pudieron cargar los productos. ${escapeHtml(error.message)}</div>`;
    }
    await loadProfile();
    renderCart();
  }

  document.addEventListener("click", event => {
    const category = event.target.closest("[data-category]");
    if (category) setCategory(category.dataset.category);
    const add = event.target.closest("[data-add]");
    if (add) {
      // Require an authenticated user before adding any product to the cart.
      if (!state.user) {
        openAuth("login");
        toast("Inicia sesión o crea una cuenta para agregar productos al carrito.");
        return;
      }
      const id = String(add.dataset.add);
      state.cart[id] = (state.cart[id] || 0) + 1;
      renderCart();
      add.textContent = "✓ Agregado";
      setTimeout(() => { if (add.isConnected) add.textContent = "＋ Agregar"; }, 850);
    }
    const fav = event.target.closest("[data-favorite]");
    if (fav) toggleFavorite(fav.dataset.favorite);
    const qty = event.target.closest("[data-qty]");
    if (qty) {
      const id = qty.dataset.qty; state.cart[id] = (state.cart[id] || 0) + Number(qty.dataset.delta);
      if (state.cart[id] <= 0) delete state.cart[id]; renderCart();
    }
    const mode = event.target.closest("[data-mode]");
    if (mode) setAuthMode(mode.dataset.mode);
  });
  $("searchInput").addEventListener("input", e => { state.query = e.target.value.trim().toLowerCase(); renderProducts(); });
  $("sortSelect").addEventListener("change", e => { state.sort = e.target.value; renderProducts(); });
  $("themeToggle").addEventListener("click", () => {
    applyTheme(document.body.dataset.theme === "dark" ? "light" : "dark");
  });
  applyTheme("light");
  $("cartButton").addEventListener("click", openCart);
  $("closeCart").addEventListener("click", closeCart);
  $("overlay").addEventListener("click", () => { closeCart(); closeAuth(); });
  $("accountButton").addEventListener("click", () => state.user ? toast(`Sesión: ${state.user.email}`) : openAuth("login"));
  $("closeAuth").addEventListener("click", closeAuth);
  $("authForm").addEventListener("submit", submitAuth);
  $("checkoutButton").addEventListener("click", checkout);
  $("exploreButton").addEventListener("click", () => $("catalog").scrollIntoView({ behavior:"smooth" }));
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("searchInput").focus(); }
    if (e.key === "Escape") { closeCart(); closeAuth(); }
  });
  init();
})();