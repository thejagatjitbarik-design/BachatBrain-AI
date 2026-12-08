import crypto from 'node:crypto';

export function normalizePhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function getAuthSecret(db) {
  const envSecret = (process.env.AUTH_SECRET || '').trim();
  if (envSecret && !envSecret.includes('change_this')) {
    return envSecret;
  }
  const row = db.prepare("SELECT value FROM settings WHERE key = 'auth_secret'").get();
  if (row?.value) {
    return row.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('auth_secret', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(generated);
  return generated;
}

export function createToken(user, secret) {
  const payload = {
    uid: user.id,
    role: user.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed?.uid || !parsed?.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    email: user.email || '',
    role: user.role,
    is_active: Number(user.is_active) === 1,
    created_at: user.created_at,
    last_login_at: user.last_login_at || '',
  };
}

export function requireAuth(db) {
  const secret = getAuthSecret(db);
  return (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyToken(token, secret);
    if (!payload) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid);
    if (!user || Number(user.is_active) !== 1) {
      return res.status(401).json({ error: 'Account not found or disabled.' });
    }

    req.user = sanitizeUser(user);
    next();
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}
