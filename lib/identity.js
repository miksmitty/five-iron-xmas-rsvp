// ---------------------------------------------------------------------------
// WHO IS RESPONDING?
//
// This is the ONLY file that knows how a respondent is identified. Everything
// else just reads `req.user`, which must look like:
//
//     { id: string, name: string, email: string }
//
// INTERIM (now): people type their name + email once; it is kept in a cookie.
// This is self-declared and NOT secure — anyone can claim to be anyone.
//
// CORPORATE (later): replace `middleware` so it sets req.user from your login
// (e.g. passport / OIDC / Entra ID session, or headers from an auth proxy),
// and make `routes` a no-op. The front end needs no changes: it only shows the
// "who are you?" form when GET /api/me returns 401, which will no longer happen.
// ---------------------------------------------------------------------------
const COOKIE = 'rsvp_user';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 60;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

function middleware(req, _res, next) {
  req.user = null;
  const raw = readCookie(req, COOKIE);
  if (raw) {
    try {
      const { name, email } = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
      if (typeof name === 'string' && typeof email === 'string' && EMAIL_RE.test(email)) {
        req.user = { id: email.toLowerCase(), name, email: email.toLowerCase() };
      }
    } catch {
      // Malformed cookie: treat as not identified.
    }
  }
  next();
}

function routes(app) {
  app.post('/api/session', (req, res) => {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 200);
    if (!name || !EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter your name and a valid email.' });
    }
    const value = Buffer.from(JSON.stringify({ name, email })).toString('base64url');
    res.setHeader(
      'Set-Cookie',
      `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SECONDS}`
    );
    res.json({ user: { id: email, name, email } });
  });

  app.delete('/api/session', (_req, res) => {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.status(204).end();
  });
}

module.exports = { middleware, routes };
