// RSVP storage: one JSON file, keyed by user id. Fine for a single-instance
// party app; swap this module for a database if it needs to scale out.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'rsvps.json');

const RESPONSES = ['yes', 'maybe', 'no'];

let rsvps = {};
try {
  rsvps = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
// Records saved before "maybe" existed have `attending: true/false` instead.
for (const rsvp of Object.values(rsvps)) {
  if (!RESPONSES.includes(rsvp.response)) rsvp.response = rsvp.attending ? 'yes' : 'no';
  delete rsvp.attending;
}

function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rsvps, null, 2));
  fs.renameSync(tmp, FILE); // atomic replace so a crash can't leave half a file
}

module.exports = {
  RESPONSES,

  get(userId) {
    return rsvps[userId] || null;
  },

  save(user, { response, note }) {
    rsvps[user.id] = {
      userId: user.id,
      name: user.name,
      email: user.email,
      response,
      note,
      updatedAt: new Date().toISOString(),
    };
    persist();
    return rsvps[user.id];
  },

  all() {
    return Object.values(rsvps);
  },
};
