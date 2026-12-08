/* CompraFácil – conecta la interfaz con el servidor (se carga después del script principal) */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let user = null, mode = 'login';

async function API(url, opt = {}) {
  const t = localStorage.getItem('cf_token');
  const r = await fetch('/api' + url, {
    method: opt.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) localStorage.removeItem('cf_token');
  if (!r.ok) throw new Error(d.error || 'Algo salió mal. Intenta de nuevo.');
  return d;
}

/* ---------- Navegación ---------- */
ORDER.splice(1, 0, 'auth');
function go(name) {
  current = name;
  const i = ORDER.indexOf(name);
  ORDER.forEach((s, k) => $(s).className = 'screen ' + (k < i ? 'left' : k > i ? 'right' : ''));
  $('sub').className = 'screen right';
  $('tabs').classList.toggle('hide', name === 'welcome' || name === 'auth');
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === name));
  closeCart();
}
function openSub(title, body) {
  $('sub').innerHTML = `<div class="top"><button onclick="closeSub()" aria-label="Volver"><span style="display:block;transform:rotate(180deg)">${ic('chev')}</span></button><b>${title}</b><span style="width:28px"></span></div><div class="subbody">${body}</div>`;
  $('sub').className = 'screen';
}
function closeSub() { $('sub').className = 'screen right'; }

/* ---------- Sesión ---------- */
function showAuth(m) {
  mode = m;
  $('atitle').textContent = m === 'login' ? 'Inicia sesión' : 'Crea tu cuenta';
  $('aname').style.display = m === 'login' ? 'none' : 'block';
  $('asubmit').textContent = m === 'login' ? 'Entrar' : 'Registrarme';
  $('aswitch').textContent = m === 'login' ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión';
  $('aerr').textContent = '';
  go('auth');
}
function start() { localStorage.getItem('cf_token') && user ? go('home') : showAuth('register'); }
async function submitAuth(e) {
  e.preventDefault();
  try {
    const d = await API('/' + mode, { method: 'POST', body: { name: $('aname').value, email: $('aemail').value, password: $('apass').value } });
    localStorage.setItem('cf_token', d.token);
    await loadSession();
    $('apass').value = '';
    go('home');
  } catch (err) { $('aerr').textContent = err.message; }
}
async function loadSession() {
  const d = await API('/me');
  user = d.user; favs = new Set(d.favorites);
  $('pname').textContent = user.name; $('pmail').textContent = user.email;
  $('pav').textContent = user.name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  render();
}
function logout() {
  localStorage.removeItem('cf_token');
  user = null; favs = new Set(); cart = {}; updateBadge(); render();
  $('pname').textContent = 'Invitado'; $('pmail').textContent = 'Inicia sesión para ver tu perfil'; $('pav').textContent = '?';
  closeSub(); go('welcome');
}

/* ---------- Favoritos y compra con el servidor ---------- */
async function toggleFav(id, btn) {
  if (!user) { toast('Inicia sesión para guardar favoritos'); return showAuth('login'); }
  try {
    const d = await API('/favorites/' + id, { method: 'POST' });
    d.fav ? favs.add(id) : favs.delete(id);
    btn.classList.toggle('on', d.fav); btn.classList.add('pop');
    setTimeout(() => btn.classList.remove('pop'), 400);
    toast(d.fav ? 'Agregado a favoritos' : 'Quitado de favoritos');
  } catch (e) { toast(e.message); }
}
async function checkout() {
  if (!count()) return toast('Agrega al menos un producto');
  if (!user) { closeCart(); toast('Inicia sesión para comprar'); return showAuth('login'); }
  try {
    await API('/orders', { method: 'POST', body: { items: Object.entries(cart).map(([id, qty]) => ({ id: +id, qty })) } });
    cart = {}; updateBadge(); closeCart(); toast('¡Compra realizada! Gracias 🎉');
  } catch (e) { toast(e.message); }
}

/* ---------- Pantallas del perfil ---------- */
async function menuTap(t) {
  if (t === 'Cerrar sesión') return logout();
  if (!user) return showAuth('login');
  try {
    if (t === 'Mis pedidos') {
      const o = await API('/orders');
      return openSub(t, o.length ? o.map(x => `<div class="rowc"><b>Pedido #${x.id}</b><span>${money(x.total)}</span><small>${esc(x.items)}</small><small>${x.created.slice(0, 10)}</small></div>`).join('')
        : '<div class="empty">Aún no tienes pedidos. Tu primera compra aparecerá aquí.</div>');
    }
    if (t === 'Mis favoritos') {
      const l = PRODUCTS.filter(p => favs.has(p.id));
      return openSub(t, l.length ? l.map(p => `<div class="rowc"><b>${p.emoji} ${p.name}</b><span>${money(p.price)}</span></div>`).join('')
        : '<div class="empty">Toca el corazón de un producto para guardarlo aquí.</div>');
    }
    if (t === 'Direcciones' || t === 'Métodos de pago') return listSub(t);
    if (t === 'Configuración') return openSub(t, `<input class="inp" id="f1" value="${esc(user.name)}" placeholder="Tu nombre"><button class="btn" onclick="saveName()">Guardar cambios</button>`);
    if (t === 'Ayuda y soporte') return openSub(t, '<div class="rowc"><b>¿Necesitas ayuda?</b><small>Escríbenos a soporte@tudominio.com (cambia este correo por el tuyo) y te respondemos en menos de 24 horas.</small></div>');
  } catch (e) { toast(e.message); if (!localStorage.getItem('cf_token')) { user = null; showAuth('login'); } }
}
async function saveName() {
  try {
    const d = await API('/me', { method: 'PUT', body: { name: $('f1').value } });
    user.name = d.name; await loadSession(); closeSub(); toast('Nombre actualizado');
  } catch (e) { toast(e.message); }
}
async function listSub(t) {
  const k = t === 'Direcciones' ? 'addresses' : 'payments', pay = k === 'payments';
  const l = await API('/' + k);
  openSub(t, (l.length ? l.map(x => `<div class="rowc"><b>${esc(x.label)}</b><span>${esc(x.detail)}</span><button class="del" onclick="delItem('${k}',${x.id},'${t}')">Quitar</button></div>`).join('')
    : '<div class="empty">Aún no tienes ninguno. Agrega el primero aquí abajo.</div>')
    + `<input class="inp" id="f1" placeholder="${pay ? 'Tarjeta (ej. Visa)' : 'Nombre (ej. Casa)'}">`
    + `<input class="inp" id="f2" placeholder="${pay ? 'Últimos 4 dígitos' : 'Calle, sector, ciudad'}" ${pay ? 'maxlength="4" inputmode="numeric"' : ''}>`
    + `<button class="btn" onclick="addItem('${k}','${t}')">Guardar</button>`);
}
async function addItem(k, t) {
  try { await API('/' + k, { method: 'POST', body: { label: $('f1').value, detail: $('f2').value } }); listSub(t); }
  catch (e) { toast(e.message); }
}
async function delItem(k, id, t) { try { await API('/' + k + '/' + id, { method: 'DELETE' }); listSub(t); } catch (e) { toast(e.message); } }

/* ---------- Arranque ---------- */
(async () => {
  $('ic-bag2').innerHTML = ic('bag');
  go('welcome');
  try { const p = await API('/products'); PRODUCTS.length = 0; PRODUCTS.push(...p); render(); }
  catch { toast('No hay conexión con el servidor'); }
  if (localStorage.getItem('cf_token')) { try { await loadSession(); go('home'); } catch {} }
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
