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
    showAnswer(rsvp ? rsvp.response : null);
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
let currentAnswer = null; // 'yes' | 'maybe' | 'no' | null

const ANSWERS = {
  yes: {
    button: 'btn-yes',
    heading: "You're on the Nice List! 🎉",
    status: 'See you on the tee. Changed your mind? Just tap another button.',
  },
  maybe: {
    button: 'btn-maybe',
    heading: 'Fingers crossed! 🤞',
    status: "We've pencilled you in. Tap \"I'm in\" once you've teed it up.",
  },
  no: {
    button: 'btn-no',
    heading: "We'll miss you! 🎄",
    status: 'Mulligans are allowed — tap "I\'m in" any time if plans change.',
  },
};
const answerButtons = () => Object.values(ANSWERS).map((a) => $(a.button));

function showAnswer(response) {
  currentAnswer = ANSWERS[response] ? response : null;
  for (const [key, answer] of Object.entries(ANSWERS)) {
    $(answer.button).setAttribute('aria-pressed', String(key === currentAnswer));
  }
  document.querySelector('.choices').classList.toggle('answered', currentAnswer !== null);

  const status = $('rsvp-status');
  status.classList.toggle('declined', currentAnswer === 'no');
  status.classList.toggle('maybe', currentAnswer === 'maybe');
  const answer = ANSWERS[currentAnswer];
  $('rsvp-question').textContent = answer ? answer.heading : 'Will you be joining us?';
  status.textContent = answer ? answer.status : '';
}

async function respond(response, { noteOnly = false } = {}) {
  const buttons = noteOnly ? [] : answerButtons();
  buttons.forEach((b) => (b.disabled = true));
  try {
    const { rsvp, summary } = await api('PUT', 'api/rsvp', { response, note: $('note').value });
    showAnswer(rsvp.response);
    renderList(summary);
    if (rsvp.response === 'yes' && !noteOnly) celebrate();
  } catch (err) {
    if (err.status === 401) return loadMe();
    const status = $('rsvp-status');
    status.classList.remove('maybe');
    status.classList.add('declined');
    status.textContent = `Bah humbug — that didn't save. ${err.message}`;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

for (const [key, answer] of Object.entries(ANSWERS)) {
  $(answer.button).addEventListener('click', () => respond(key));
}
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
  $('count-maybe').textContent = summary.maybeCount;
  $('count-no').textContent = summary.declinedCount;
  $('empty').hidden = summary.attendingCount + summary.maybeCount > 0;

  const icons = ['🎅', '🤶', '🦌', '⛄', '🧝', '🏌️', '🎁', '🔔'];
  const row = (guest, icon, tag) => {
    const li = document.createElement('li');
    const iconEl = document.createElement('span');
    iconEl.textContent = icon;
    iconEl.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = guest.name;
    text.append(name);
    if (tag) {
      const tagEl = document.createElement('span');
      tagEl.className = 'tag';
      tagEl.textContent = tag;
      text.append(tagEl);
    }
    if (guest.note) {
      const note = document.createElement('span');
      note.className = 'note';
      note.textContent = ` — “${guest.note}”`;
      text.append(note);
    }
    li.append(iconEl, text);
    return li;
  };

  // Definite yeses first, then the maybes with a tag.
  $('guests').replaceChildren(
    ...summary.attending.map((guest, i) => row(guest, icons[i % icons.length])),
    ...summary.maybe.map((guest) => row(guest, '🤞', 'trying to tee it up'))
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

/* ---------------- Watching faces ----------------
   The elf on "I'm in" and the face on "Can't make it" both follow the cursor
   with their eyes. Each reacts more strongly the closer the cursor gets to its
   own button (level 0 = far away, 1 = on the button): the elf with glee, the
   other with horror. */
const lerp = (from, to, t) => from + (to - from) * t;
const setAttrs = (el, attrs) => {
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
};
const REACT_DISTANCE = 260; // px from a button at which its face starts to react
const watchers = [];
let pointer = null; // last known cursor position, or null for "look straight ahead"
let facesQueued = false;

function redrawFaces() {
  if (facesQueued) return;
  facesQueued = true;
  requestAnimationFrame(() => {
    facesQueued = false;
    watchers.forEach((draw) => draw());
  });
}

// eyes: [{ cx, cy, white, pupil }] in the SVG's own 64x64 units.
// eyeR / pupilR: [calm, fully reacting] radii. express(level) does the rest.
function watchFace({ button, face, eyes, eyeR, pupilR, express }) {
  let focused = false;

  watchers.push(() => {
    const box = button.getBoundingClientRect();
    let level = 0;
    if (pointer) {
      const dx = Math.max(box.left - pointer.x, 0, pointer.x - box.right);
      const dy = Math.max(box.top - pointer.y, 0, pointer.y - box.bottom);
      level = Math.max(0, 1 - Math.hypot(dx, dy) / REACT_DISTANCE) ** 1.5;
    }
    if (focused) level = 1;

    const whiteR = lerp(eyeR[0], eyeR[1], level);
    const dotR = lerp(pupilR[0], pupilR[1], level);
    const faceBox = face.getBoundingClientRect();
    const scale = faceBox.width / 64 || 1;
    for (const eye of eyes) {
      let px = eye.cx;
      let py = eye.cy;
      if (pointer) {
        const ex = faceBox.left + eye.cx * scale;
        const ey = faceBox.top + eye.cy * scale;
        const angle = Math.atan2(pointer.y - ey, pointer.x - ex);
        const dist = Math.hypot(pointer.x - ex, pointer.y - ey);
        const travel = Math.max(0, whiteR - dotR - 0.8) * Math.min(1, dist / 40);
        px += Math.cos(angle) * travel;
        py += Math.sin(angle) * travel;
      }
      setAttrs(eye.white, { rx: whiteR, ry: whiteR });
      setAttrs(eye.pupil, { cx: px, cy: py, r: dotR });
    }
    express(level);
  });

  // Keyboard users get the full reaction when they tab onto the button.
  button.addEventListener('focus', () => { focused = button.matches(':focus-visible'); redrawFaces(); });
  button.addEventListener('blur', () => { focused = false; redrawFaces(); });
}

// The elf: bigger eyes, raised brows, rosy cheeks, a widening grin, then bouncing.
watchFace({
  button: $('btn-yes'),
  face: $('yes-face'),
  eyes: [
    { cx: 25, cy: 39, white: $('elf-eye-l'), pupil: $('elf-pupil-l') },
    { cx: 39, cy: 39, white: $('elf-eye-r'), pupil: $('elf-pupil-r') },
  ],
  eyeR: [4.5, 6],
  pupilR: [2.2, 3.2], // pupils widen with delight
  express(level) {
    const browY = lerp(32, 29, level);
    setAttrs($('elf-brow-l'), { y1: browY, y2: browY - level });
    setAttrs($('elf-brow-r'), { y1: browY - level, y2: browY });
    const half = lerp(5, 9, level);
    const depth = lerp(52, 62, level);
    $('elf-mouth').setAttribute('d', `M${32 - half} 49 Q32 ${depth} ${32 + half} 49 Z`);
    $('elf-cheek-l').setAttribute('opacity', level * 0.85);
    $('elf-cheek-r').setAttribute('opacity', level * 0.85);
    $('yes-face').classList.toggle('excited', level > 0.8);
  },
});

// The "Can't make it" face: eyes pop, pupils shrink, brows shoot up, the mouth
// opens into a scream, the colour drains, it sweats, then trembles.
watchFace({
  button: $('btn-no'),
  face: $('no-face'),
  eyes: [
    { cx: 21, cy: 29, white: $('eye-l'), pupil: $('pupil-l') },
    { cx: 43, cy: 29, white: $('eye-r'), pupil: $('pupil-r') },
  ],
  eyeR: [7, 9.5],
  pupilR: [3.2, 1.9],
  express(level) {
    setAttrs($('brow-l'), { y1: lerp(17, 14, level), y2: lerp(17, 8, level) });
    setAttrs($('brow-r'), { y1: lerp(17, 8, level), y2: lerp(17, 14, level) });
    setAttrs($('mouth'), { rx: lerp(7, 6, level), ry: lerp(1.5, 9.5, level), cy: lerp(48, 50, level) });
    const drain = (from, to) => Math.round(lerp(from, to, level));
    $('face-skin').setAttribute('fill', `rgb(${drain(255, 214)}, ${drain(211, 234)}, ${drain(77, 255)})`);
    $('sweat').setAttribute('opacity', Math.min(1, Math.max(0, (level - 0.35) / 0.35)));
    $('no-face').classList.toggle('terrified', level > 0.8);
  },
});

window.addEventListener('pointermove', (e) => {
  pointer = { x: e.clientX, y: e.clientY };
  redrawFaces();
});
document.documentElement.addEventListener('pointerleave', () => {
  pointer = null;
  redrawFaces();
});
window.addEventListener('scroll', redrawFaces, { passive: true });
window.addEventListener('resize', redrawFaces);

/* ---------------- Go ---------------- */
loadEvent().catch(console.error);
loadMe().catch(console.error);
