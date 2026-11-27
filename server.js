const express = require('express');
const path = require('path');

const event = require('./config/event');
const store = require('./lib/store');
const identity = require('./lib/identity');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use(identity.middleware);
identity.routes(app);

function requireUser(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'not_identified', loginUrl: identity.loginUrl });
  }
  next();
}

function summary() {
  const all = store.all();
  const attending = all
    .filter((r) => r.attending)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .map((r) => ({ name: r.name, note: r.note }));
  return {
    attending,
    attendingCount: attending.length,
    declinedCount: all.length - attending.length,
  };
}

app.get('/api/event', (_req, res) => res.json(event));

app.get('/api/me', requireUser, (req, res) => {
  const rsvp = store.get(req.user.id);
  res.json({
    user: req.user,
    selfDeclared: identity.selfDeclared,
    rsvp: rsvp && { attending: rsvp.attending, note: rsvp.note },
  });
});

app.get('/api/rsvps', requireUser, (_req, res) => res.json(summary()));

app.put('/api/rsvp', requireUser, (req, res) => {
  const { attending } = req.body || {};
  if (typeof attending !== 'boolean') {
    return res.status(400).json({ error: '`attending` must be true or false.' });
  }
  const note = String(req.body.note || '').trim().slice(0, 140);
  const saved = store.save(req.user, { attending, note });
  res.json({ rsvp: { attending: saved.attending, note: saved.note }, summary: summary() });
});

app.use(express.static(path.join(__dirname, 'public')));

const port = Number(process.env.PORT) || 3030;
app.listen(port, () => {
  console.log(`🎄 Five Iron Xmas RSVP running at http://localhost:${port} (AUTH_MODE=${identity.mode})`);
});
