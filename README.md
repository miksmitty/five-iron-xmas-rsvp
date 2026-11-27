# Tee the Halls 🎄⛳ — Xmas at Five Iron RSVP

A small Node.js app where people say whether they're coming to the Christmas
event at Five Iron Golf: yes, maybe ("trying to tee it up") or no. One
response per person; they can change it any time.

## Run it

```bash
node server.js
```

Then open http://localhost:3030 (set `PORT` to change it). There are no
dependencies, so there is nothing to install: plain Node 18 or later.

## Set the event details

Edit `config/event.js` — the venue and address are still **placeholders**.
Each value can also come from an environment variable (`EVENT_NAME`,
`EVENT_STARTS_AT`, `EVENT_VENUE`, `EVENT_ADDRESS`, `EVENT_RSVP_BY`).
The countdown appears once `startsAt` is set.

## How it fits together

| File | Job |
| --- | --- |
| `server.js` | The whole backend: static files and the API (plain Node `http`) |
| `lib/identity.js` | Works out who is responding |
| `lib/store.js` | Saves RSVPs to `data/rsvps.json` |
| `config/event.js` | Event details |
| `public/` | The festive page (plain HTML/CSS/JS, no build step) |

API: `GET /api/event`, `GET /api/me`, `GET /api/rsvps`, `PUT /api/rsvp`
(`{ response: "yes" | "maybe" | "no", note?: string }`).

The app also works behind a proxy that serves it under a path prefix (for
example `/proxy/3030/`): the page uses relative URLs, the API is matched on the
end of the path, and static files fall back to a lookup by name. Open it with
the trailing slash.

## Who is responding (`AUTH_MODE`)

`lib/identity.js` is the only file that decides who the respondent is.

- `AUTH_MODE=form` (default): people type their name and email, stored in a
  cookie. Self-declared and **not secure** — for trying the app out only.
- `AUTH_MODE=azure`: uses Azure App Service built-in authentication with
  Microsoft Entra ID. The name/email form and "Not you?" button disappear and
  each person's RSVP is tied to their Entra account.

## Running on Azure App Service

1. Create a **Linux** Web App with a **Node 18 or later** runtime, set the
   startup command to `node server.js`, and deploy this repo (zip deploy,
   GitHub Actions or local Git). No build or install step is needed. App
   Service sets `PORT` itself.
2. In **Settings → Authentication**, add **Microsoft** as the identity
   provider, restricted to your tenant, and set *Restrict access* to
   **Require authentication**.
3. In **Settings → Environment variables**, add:

   | Name | Value |
   | --- | --- |
   | `AUTH_MODE` | `azure` |
   | `DATA_DIR` | `/home/data` |
   | `EVENT_STARTS_AT` etc. | optional, or edit `config/event.js` |

`/home` is App Service's persistent storage, so `DATA_DIR=/home/data` keeps
RSVPs across restarts and redeploys. Without it they are lost on redeploy.

Things to know:

- **Never set `AUTH_MODE=azure` anywhere except behind App Service
  authentication.** The app trusts the `X-MS-CLIENT-PRINCIPAL-*` headers; App
  Service overwrites them, but elsewhere a caller could forge them.
- **Keep it to one instance** (scale up, not out) and turn on **Always On**.
  RSVPs are held in memory and written to one JSON file; scaling out needs
  `lib/store.js` swapped for a database.
- The heading font comes from Google Fonts. If that is blocked on the
  corporate network it falls back to a system font; self-host it to keep the look.

Test Azure mode locally by faking the headers App Service would send:

```bash
AUTH_MODE=azure node server.js
curl -H 'X-MS-CLIENT-PRINCIPAL-ID: 123' -H 'X-MS-CLIENT-PRINCIPAL-NAME: you@example.com' localhost:3030/api/me
```
