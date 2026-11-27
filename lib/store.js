// RSVP storage: one JSON file, keyed by user id. Fine for a single-instance
// party app; swap this module for a database if it needs to scale out.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'rsvps.json');

let rsvps = {};
try {
  rsvps = JSON.parse(fs.readFileSync(FILE, 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}

function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rsvps, null, 2));
  fs.renameSync(tmp, FILE); // atomic replace so a crash can't leave half a file
}

module.exports = {
  get(userId) {
    return rsvps[userId] || null;
  },

  save(user, { attending, note }) {
    rsvps[user.id] = {
      userId: user.id,
      name: user.name,
      email: user.email,
      attending,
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
