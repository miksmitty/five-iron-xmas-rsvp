# Tee the Halls 🎄⛳ — Xmas at Five Iron RSVP

A small Node.js app where people say whether they're coming to the Christmas
event at Five Iron Golf. One response per person; they can change it any time.

## Run it

```bash
npm install
npm start
```

Then open http://localhost:3030 (set `PORT` to change it).

## Set the event details

Edit `config/event.js` — the date, venue and address are **placeholders**.
Each value can also come from an environment variable (`EVENT_NAME`,
`EVENT_STARTS_AT`, `EVENT_VENUE`, `EVENT_ADDRESS`, `EVENT_RSVP_BY`).
The countdown appears once `startsAt` is set.

## How it fits together

| File | Job |
| --- | --- |
| `server.js` | Express app and the API routes |
| `lib/identity.js` | Works out who is responding and sets `req.user` |
| `lib/store.js` | Saves RSVPs to `data/rsvps.json` |
| `config/event.js` | Event details |
| `public/` | The festive page (plain HTML/CSS/JS, no build step) |

API: `GET /api/event`, `GET /api/me`, `GET /api/rsvps`, `PUT /api/rsvp`
(`{ attending: boolean, note?: string }`).

## Moving to corporate login

Today people type their name and email, which is stored in a cookie. That is
self-declared and **not secure** — fine for a trial, not for production.

Only `lib/identity.js` needs to change:

1. Replace `middleware` so it sets `req.user = { id, name, email }` from your
   login (OIDC/Entra ID/Okta session, or headers from an authenticating proxy).
2. Make `routes` a no-op (removes `POST`/`DELETE /api/session`).
3. Remove the "Not you?" button in `public/index.html`.

The page only shows the name/email form when `GET /api/me` returns 401, so it
disappears on its own once every request arrives already signed in.

Also worth doing for the corporate move: put `data/` on persistent storage (or
swap `lib/store.js` for a database), and self-host the heading font if external
Google Fonts requests are blocked (it falls back to a system font otherwise).
