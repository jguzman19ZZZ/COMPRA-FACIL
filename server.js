
// CompraFácil – servidor: Express + SQLite + login con JWT
const express = require('express'), Database = require('better-sqlite3'),
  bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken'), path = require('path');

const SECRET = process.env.JWT_SECRET || 'cambia-este-secreto-antes-de-publicar';
const db = new Database(path.join(__dirname, 'comprafacil.db'));
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, email TEXT UNIQUE, hash TEXT);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT, price INTEGER, emoji TEXT, cat TEXT);
CREATE TABLE IF NOT EXISTS favorites(user_id INTEGER, product_id INTEGER, PRIMARY KEY(user_id, product_id));
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, user_id INTEGER, total INTEGER, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(order_id INTEGER, product_id INTEGER, qty INTEGER);
CREATE TABLE IF NOT EXISTS addresses(id INTEGER PRIMARY KEY, user_id INTEGER, label TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, user_id INTEGER, label TEXT, detail TEXT);
`);

if (!db.prepare('SELECT COUNT(*) c FROM products').get().c) {
  const ins = db.prepare('INSERT INTO products(name,price,emoji,cat) VALUES(?,?,?,?)');
  [
    ['Audífonos Pro', 4999, '🎧', 'tecnologia'],
    ['Tenis Urbanos', 3499, '👟', 'moda'],
    ['Reloj Smart', 6299, '⌚', 'accesorios'],
    ['Mochila Ciudad', 1899, '🎒', 'moda'],
    ['Cámara Mini', 8750, '📷', 'tecnologia'],
    ['Lentes de sol', 1250, '🕶️', 'accesorios']
  ].forEach(p => ins.run(...p));
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const bad = (res, m, c = 400) => res.status(c).json({ error: m });

const sign = u => ({
  token: jwt.sign({ id: u.id }, SECRET, { expiresIn: '30d' }),
  user: { id: u.id, name: u.name, email: u.email }
});

const auth = (req, res, next) => {
  try {
    req.uid = jwt.verify(
      (req.headers.authorization || '').slice(7),
      SECRET
    ).id;
    next();
  } catch {
    return bad(res, 'Tu sesión expiró. Inicia sesión de nuevo.', 401);
  }
};

// ---- Cuenta ----
app.post('/api/register', (req, res) => {
  const body = req.body || {};

  const name = typeof body.name === 'string'
    ? body.name.trim()
    : '';

  const email = typeof body.email === 'string'
    ? body.email.trim().toLowerCase()
    : '';

  const password = typeof body.password === 'string'
    ? body.password
    : '';

  if (name.length < 2) {
    return bad(res, 'Escribe tu nombre.');
  }

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return bad(res, 'Escribe un correo válido.');
  }

  if (password.length < 6) {
    return bad(res, 'La contraseña debe tener al menos 6 caracteres.');
  }

  try {
    const hash = bcrypt.hashSync(password, 10);

    const result = db.prepare(
      'INSERT INTO users(name, email, hash) VALUES (?, ?, ?)'
    ).run(name, email, hash);

    console.log('Cuenta creada:', email);

    return res.status(201).json(sign({
      id: result.lastInsertRowid,
      name,
      email
    }));

  } catch (err) {
    if (err && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return bad(
        res,
        'Ese correo ya tiene una cuenta. Inicia sesión.',
        409
      );
    }

    console.error('Error al registrar usuario:', err);

    return bad(
      res,
      'No se pudo crear la cuenta. Revisa la terminal del servidor.',
      500
    );
  }
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {};

  const u = db.prepare(
    'SELECT * FROM users WHERE email=?'
  ).get((email || '').toLowerCase());

  if (!u || !bcrypt.compareSync(password || '', u.hash)) {
    return bad(res, 'Correo o contraseña incorrectos.', 401);
  }

  res.json(sign(u));
});

app.get('/api/me', auth, (req, res) => {
  const u = db.prepare(
    'SELECT id,name,email FROM users WHERE id=?'
  ).get(req.uid);

  if (!u) return bad(res, 'Cuenta no encontrada.', 401);

  const favorites = db.prepare(
    'SELECT product_id p FROM favorites WHERE user_id=?'
  ).all(req.uid).map(x => x.p);

  res.json({ user: u, favorites });
});

app.put('/api/me', auth, (req, res) => {
  const n = ((req.body || {}).name || '').trim();

  if (n.length < 2) return bad(res, 'Escribe tu nombre.');

  db.prepare('UPDATE users SET name=? WHERE id=?').run(n, req.uid);

  res.json({ ok: true, name: n });
});

// ---- Productos y favoritos ----
app.get('/api/products', (req, res) =>
  res.json(db.prepare('SELECT * FROM products').all())
);

app.post('/api/favorites/:id', auth, (req, res) => {
  const a = [req.uid, +req.params.id];

  if (db.prepare(
    'DELETE FROM favorites WHERE user_id=? AND product_id=?'
  ).run(...a).changes) {
    return res.json({ fav: false });
  }

  if (!db.prepare('SELECT 1 FROM products WHERE id=?').get(a[1])) {
    return bad(res, 'Producto no encontrado.', 404);
  }

  db.prepare('INSERT INTO favorites VALUES(?,?)').run(...a);

  res.json({ fav: true });
});

// ---- Pedidos ----
app.post('/api/orders', auth, (req, res) => {
  const items = ((req.body || {}).items || []).filter(i => i.qty > 0);

  if (!items.length) return bad(res, 'Tu carrito está vacío.');

  const tx = db.transaction(() => {
    let total = 0;

    const o = db.prepare(
      'INSERT INTO orders(user_id,total) VALUES(?,0)'
    ).run(req.uid).lastInsertRowid;

    for (const i of items) {
      const p = db.prepare(
        'SELECT price FROM products WHERE id=?'
      ).get(i.id);

      if (!p) throw new Error('Producto no encontrado.');

      const q = Math.min(Math.floor(i.qty), 99);

      total += p.price * q;

      db.prepare(
        'INSERT INTO order_items VALUES(?,?,?)'
      ).run(o, i.id, q);
    }

    db.prepare(
      'UPDATE orders SET total=? WHERE id=?'
    ).run(total, o);

    return { id: o, total };
  });

  try {
    res.json(tx());
  } catch (e) {
    bad(res, e.message);
  }
});

app.get('/api/orders', auth, (req, res) =>
  res.json(db.prepare(`
    SELECT o.id, o.total, o.created,
    group_concat(p.emoji||' '||p.name||' x'||i.qty, ', ') items
    FROM orders o
    JOIN order_items i ON i.order_id=o.id
    JOIN products p ON p.id=i.product_id
    WHERE o.user_id=?
    GROUP BY o.id
    ORDER BY o.id DESC
  `).all(req.uid))
);

// ---- Direcciones y métodos de pago ----
for (const t of ['addresses', 'payments']) {
  app.get('/api/' + t, auth, (req, res) =>
    res.json(db.prepare(
      `SELECT id,label,detail FROM ${t} WHERE user_id=? ORDER BY id DESC`
    ).all(req.uid))
  );

  app.post('/api/' + t, auth, (req, res) => {
    let { label, detail } = req.body || {};

    label = (label || '').trim().slice(0, 40);
    detail = (detail || '').trim().slice(0, 120);

    if (!label || !detail) {
      return bad(res, 'Completa los dos campos.');
    }

    if (t === 'payments') {
      if (!/^\d{4}$/.test(detail)) {
        return bad(res, 'Escribe solo los últimos 4 dígitos.');
      }

      detail = '•••• ' + detail;
    }

    db.prepare(
      `INSERT INTO ${t}(user_id,label,detail) VALUES(?,?,?)`
    ).run(req.uid, label, detail);

    res.json({ ok: true });
  });

  app.delete('/api/' + t + '/:id', auth, (req, res) => {
    db.prepare(
      `DELETE FROM ${t} WHERE id=? AND user_id=?`
    ).run(+req.params.id, req.uid);

    res.json({ ok: true });
  });
}

const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () =>
  console.log(`CompraFácil lista en http://localhost:${PORT}`)
);
