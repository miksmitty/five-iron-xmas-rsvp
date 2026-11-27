// ---------------------------------------------------------------------------
// WHO IS RESPONDING?
//
// This is the ONLY file that knows how a respondent is identified. Everything
// else just reads `req.user`, which must look like:
//
//     { id: string, name: string, email: string }
//
// Two modes, chosen with the AUTH_MODE environment variable:
//
//   AUTH_MODE=form   (default) People type their name + email once; it is kept
//                    in a cookie. Self-declared and NOT secure — anyone can
//                    claim to be anyone. For trying the app out only.
//
//   AUTH_MODE=azure  Azure App Service built-in authentication ("Easy Auth")
//                    with Microsoft Entra ID. App Service signs the person in
//                    and passes who they are in X-MS-CLIENT-PRINCIPAL-* headers.
//                    ONLY use this behind App Service with authentication
//                    turned on: App Service strips these headers from incoming
//                    requests, but anywhere else a caller could forge them.
// ---------------------------------------------------------------------------
const MODE = (process.env.AUTH_MODE || 'form').toLowerCase();
if (!['form', 'azure'].includes(MODE)) {
  throw new Error(`Unknown AUTH_MODE "${MODE}" — use "form" or "azure".`);
}

/* ------------------------------ azure mode ------------------------------ */

const EMAIL_CLAIM = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress';

function azureUser(req) {
  const principalId = req.headers['x-ms-client-principal-id'];
  const principalName = req.headers['x-ms-client-principal-name'];
  if (!principalId && !principalName) return null;

  // X-MS-CLIENT-PRINCIPAL is base64 JSON: { claims: [{ typ, val }, ...] }.
  const claims = {};
  try {
    const raw = Buffer.from(req.headers['x-ms-client-principal'] || '', 'base64').toString('utf8');
    for (const claim of JSON.parse(raw).claims || []) claims[claim.typ] = claim.val;
  } catch {
    // Header missing or unreadable: fall back to the simple headers above.
  }

  const email = String(claims.preferred_username || claims[EMAIL_CLAIM] || principalName || '')
    .toLowerCase();
  const name = String(claims.name || principalName || email).slice(0, 80);
  return { id: String(principalId || email), name, email };
}

/* ------------------------------- form mode ------------------------------ */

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

function formUser(req) {
  const raw = readCookie(req, COOKIE);
  if (!raw) return null;
  try {
    const { name, email } = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (typeof name === 'string' && typeof email === 'string' && EMAIL_RE.test(email)) {
      return { id: email.toLowerCase(), name, email: email.toLowerCase() };
    }
  } catch {
    // Malformed cookie: treat as not identified.
  }
  return null;
}

function formRoutes(app) {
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

/* -------------------------------- exports ------------------------------- */

module.exports = {
  mode: MODE,

  // True when people identify themselves by typing (so "Not you?" makes sense).
  selfDeclared: MODE === 'form',

  // Where the browser should go to sign in, or null to show the name/email form.
  loginUrl: MODE === 'azure' ? '/.auth/login/aad?post_login_redirect_uri=/' : null,

  middleware(req, _res, next) {
    req.user = MODE === 'azure' ? azureUser(req) : formUser(req);
    next();
  },

  routes(app) {
    if (MODE === 'form') formRoutes(app);
  },
};
