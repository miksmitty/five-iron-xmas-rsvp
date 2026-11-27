const $ = (id) => document.getElementById(id);

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    err.loginUrl = data && data.loginUrl;
    throw err;
  }
  return data;
}

/* ---------------- Event details + countdown ---------------- */
async function loadEvent() {
  const event = await api('GET', 'api/event');
  $('event-name').textContent = event.name;
  $('event-where').textContent = [event.venue, event.address].filter(Boolean).join(' · ');
  $('rsvp-by').textContent = event.rsvpBy || '';

  const start = event.startsAt ? new Date(event.startsAt) : null;
  if (!start || Number.isNaN(start.getTime())) {
    $('event-when').textContent = 'Date to be announced';
    return;
  }
  $('event-when').textContent = start.toLocaleString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  });

  const tick = () => {
    const ms = start - Date.now();
    if (ms <= 0) {
      $('countdown').hidden = true;
      return;
    }
    const s = Math.floor(ms / 1000);
    $('cd-days').textContent = Math.floor(s / 86400);
    $('cd-hours').textContent = Math.floor((s % 86400) / 3600);
    $('cd-mins').textContent = Math.floor((s % 3600) / 60);
    $('cd-secs').textContent = s % 60;
    $('countdown').hidden = false;
  };
  tick();
  setInterval(tick, 1000);
}

/* ---------------- Identity ---------------- */
async function loadMe() {
  try {
    const { user, rsvp, selfDeclared } = await api('GET', 'api/me');
    $('not-you').hidden = !selfDeclared;
    $('who').hidden = true;
    $('rsvp').hidden = false;
    $('list').hidden = false;
    $('user-name').textContent = user.name;
    $('note').value = (rsvp && rsvp.note) || '';
    showAnswer(rsvp ? rsvp.attending : null);
    renderList(await api('GET', 'api/rsvps'));
  } catch (err) {
    if (err.status !== 401) throw err;
    // With corporate sign-in there is no form: send the browser to log in.
    if (err.loginUrl) {
      const back = encodeURIComponent(window.location.pathname);
      window.location.assign(`${err.loginUrl}?post_login_redirect_uri=${back}`);
      return;
    }
    $('who').hidden = false;
    $('rsvp').hidden = true;
    $('list').hidden = true;
  }
}

$('who-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  $('who-error').textContent = '';
  try {
    await api('POST', 'api/session', { name: form.get('name'), email: form.get('email') });
    await loadMe();
  } catch (err) {
    $('who-error').textContent = err.message;
  }
});

$('not-you').addEventListener('click', async () => {
  await api('DELETE', 'api/session');
  $('who-form').reset();
  await loadMe();
});

/* ---------------- RSVP ---------------- */
let currentAnswer = null;

function showAnswer(attending) {
  currentAnswer = attending;
  $('btn-yes').setAttribute('aria-pressed', String(attending === true));
  $('btn-no').setAttribute('aria-pressed', String(attending === false));
  document.querySelector('.choices').classList.toggle('answered', attending !== null);

  const status = $('rsvp-status');
  status.classList.toggle('declined', attending === false);
  if (attending === true) {
    $('rsvp-question').textContent = "You're on the Nice List! 🎉";
    status.textContent = "See you on the tee. Changed your mind? Just tap the other button.";
  } else if (attending === false) {
    $('rsvp-question').textContent = "We'll miss you! 🎄";
    status.textContent = 'Mulligans are allowed — tap "I\'m in" any time if plans change.';
  } else {
    $('rsvp-question').textContent = 'Will you be joining us?';
    status.textContent = '';
  }
}

async function respond(attending, { noteOnly = false } = {}) {
  const buttons = noteOnly ? [] : [$('btn-yes'), $('btn-no')];
  buttons.forEach((b) => (b.disabled = true));
  try {
    const { rsvp, summary } = await api('PUT', 'api/rsvp', { attending, note: $('note').value });
    showAnswer(rsvp.attending);
    renderList(summary);
    if (rsvp.attending && !noteOnly) celebrate();
  } catch (err) {
    if (err.status === 401) return loadMe();
    const status = $('rsvp-status');
    status.classList.add('declined');
    status.textContent = `Bah humbug — that didn't save. ${err.message}`;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

$('btn-yes').addEventListener('click', () => respond(true));
$('btn-no').addEventListener('click', () => respond(false));
// Editing the message after answering re-saves it (shortly after typing stops)
// with the same answer.
let noteTimer;
$('note').addEventListener('input', () => {
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    if (currentAnswer !== null) respond(currentAnswer, { noteOnly: true });
  }, 600);
});

function renderList(summary) {
  $('count-yes').textContent = summary.attendingCount;
  $('count-no').textContent = summary.declinedCount;
  $('empty').hidden = summary.attendingCount > 0;

  const icons = ['🎅', '🤶', '🦌', '⛄', '🧝', '🏌️', '🎁', '🔔'];
  const list = $('guests');
  list.replaceChildren(
    ...summary.attending.map((guest, i) => {
      const li = document.createElement('li');
      const icon = document.createElement('span');
      icon.textContent = icons[i % icons.length];
      icon.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = guest.name;
      text.append(name);
      if (guest.note) {
        const note = document.createElement('span');
        note.className = 'note';
        note.textContent = ` — “${guest.note}”`;
        text.append(note);
      }
      li.append(icon, text);
      return li;
    })
  );
}

/* ---------------- Snow + confetti ---------------- */
const canvas = $('sky');
const ctx = canvas.getContext('2d');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let flakes = [];
let confetti = [];

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

if (!reducedMotion) {
  const count = Math.min(120, Math.floor(window.innerWidth / 9));
  flakes = Array.from({ length: count }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    r: 1 + Math.random() * 2.6,
    speed: 0.4 + Math.random() * 1.1,
    drift: Math.random() * Math.PI * 2,
  }));
  requestAnimationFrame(frame);
}

function celebrate() {
  if (reducedMotion) return;
  const colours = ['#c8102e', '#2e8b57', '#f4c430', '#ffffff'];
  for (let i = 0; i < 160; i++) {
    confetti.push({
      x: canvas.width / 2,
      y: canvas.height * 0.45,
      vx: (Math.random() - 0.5) * 16,
      vy: -6 - Math.random() * 10,
      size: 5 + Math.random() * 6,
      spin: Math.random() * Math.PI,
      colour: colours[i % colours.length],
      life: 160,
    });
  }
}

function frame() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const f of flakes) {
    f.y += f.speed;
    f.drift += 0.01;
    f.x += Math.sin(f.drift) * 0.5;
    if (f.y > canvas.height + 4) {
      f.y = -4;
      f.x = Math.random() * canvas.width;
    }
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
  }

  confetti = confetti.filter((p) => p.life > 0 && p.y < canvas.height + 20);
  for (const p of confetti) {
    p.vy += 0.35;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.99;
    p.spin += 0.2;
    p.life -= 1;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.spin);
    ctx.globalAlpha = Math.min(1, p.life / 40);
    ctx.fillStyle = p.colour;
    ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    ctx.restore();
  }

  requestAnimationFrame(frame);
}

/* ---------------- Go ---------------- */
loadEvent().catch(console.error);
loadMe().catch(console.error);
