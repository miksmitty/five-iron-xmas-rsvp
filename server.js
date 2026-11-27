// Plain Node, no dependencies: nothing to install, run with `node server.js`.
const http = require('http');
const fs = require('fs');
const path = require('path');

const event = require('./config/event');
const store = require('./lib/store');
const identity = require('./lib/identity');

const PORT = Number(process.env.PORT) || 3030;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 10 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJSON(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function readJSON(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        // Keep draining (without storing) so the 413 reply can be delivered.
        chunks.length = 0;
        reject(Object.assign(new Error('Request too large.'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) return;
      if (!size) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(Object.assign(new Error('Request body must be JSON.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function summary() {
  const all = store.all();
  const guests = (response) =>
    all
      .filter((r) => r.response === response)
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
      .map((r) => ({ name: r.name, note: r.note }));
  const attending = guests('yes');
  const maybe = guests('maybe');
  return {
    attending,
    maybe,
    attendingCount: attending.length,
    maybeCount: maybe.length,
    declinedCount: all.length - attending.length - maybe.length,
  };
}

// Behind a proxy the app may be served under a path prefix that isn't stripped
// (e.g. /proxy/3030/). So the API is matched on the END of the path, and a
// static file that isn't found at its full path is looked for by name alone.
// The page uses relative URLs (api/me, style.css) for the same reason.
async function handleApi(req, res, pathname) {
  const is = (method, route) => req.method === method && pathname.endsWith(route);

  if (is('GET', '/api/event')) return sendJSON(res, 200, event);

  // Name/email form sign-in: only exists in AUTH_MODE=form.
  if (identity.selfDeclared && is('POST', '/api/session')) {
    const result = identity.signIn(await readJSON(req));
    if (result.error) return sendJSON(res, 400, { error: result.error });
    return sendJSON(res, 200, { user: result.user }, { 'Set-Cookie': result.cookie });
  }
  if (identity.selfDeclared && is('DELETE', '/api/session')) {
    res.writeHead(204, { 'Set-Cookie': identity.signOutCookie });
    return res.end();
  }

  const routes = ['/api/me', '/api/rsvps', '/api/rsvp'];
  if (!routes.some((route) => pathname.endsWith(route))) {
    return sendJSON(res, 404, { error: 'Not found' });
  }

  // Everything below needs to know who is asking.
  const user = identity.identify(req);
  if (!user) return sendJSON(res, 401, { error: 'not_identified', loginUrl: identity.loginUrl });

  if (is('GET', '/api/me')) {
    const rsvp = store.get(user.id);
    return sendJSON(res, 200, {
      user,
      selfDeclared: identity.selfDeclared,
      rsvp: rsvp && { response: rsvp.response, note: rsvp.note },
    });
  }

  if (is('GET', '/api/rsvps')) return sendJSON(res, 200, summary());

  if (is('PUT', '/api/rsvp')) {
    const body = await readJSON(req);
    if (!store.RESPONSES.includes(body.response)) {
      return sendJSON(res, 400, { error: '`response` must be "yes", "maybe" or "no".' });
    }
    const note = String(body.note || '').trim().slice(0, 140);
    const saved = store.save(user, { response: body.response, note });
    return sendJSON(res, 200, {
      rsvp: { response: saved.response, note: saved.note },
      summary: summary(),
    });
  }

  return sendJSON(res, 405, { error: 'Method not allowed' });
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end('Method not allowed');
  }
  const wantsIndex = pathname.endsWith('/');
  const full = path.join(PUBLIC_DIR, wantsIndex ? pathname + 'index.html' : pathname);
  const byName = path.join(PUBLIC_DIR, wantsIndex ? 'index.html' : path.basename(pathname));
  if (!full.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  const send = (err, data, filePath) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  };
  fs.readFile(full, (err, data) => {
    if (err) return fs.readFile(byName, (err2, data2) => send(err2, data2, byName));
    send(null, data, full);
  });
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad request');
  }

  if (/\/api\/[^/]+$/.test(pathname)) {
    handleApi(req, res, pathname).catch((err) => {
      if (!err.status) console.error(err);
      if (!res.headersSent) {
        sendJSON(res, err.status || 500, { error: err.status ? err.message : 'Something went wrong.' });
      }
    });
    return;
  }
  serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`🎄 Five Iron Xmas RSVP running at http://localhost:${PORT} (AUTH_MODE=${identity.mode})`);
});
