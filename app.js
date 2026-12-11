const STORAGE_KEY = 'tichu-counter-state';
const GOAL = 1000;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ---------- State ----------
   history ist die einzige Quelle der Wahrheit; die Punktestände werden daraus berechnet,
   damit jeder Eintrag einzeln gelöscht (= Fehler korrigiert) werden kann. */
let state = migrate(load()) || freshState();

function freshState(names = ['', '']) {
  return { started: false, names, history: [], winner: null };
}
function load() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { return null; }
}
function migrate(s) {
  if (!s) return null;
  if (!Array.isArray(s.history)) {
    // Alte Version speicherte nur Punktestände
    const scores = s.scores || [0, 0];
    s.history = scores.map((p, team) => p ? { id: uid(), team, points: p, label: 'Übertrag' } : null).filter(Boolean);
    delete s.scores;
  }
  if (!('winner' in s)) s.winner = null;
  return s;
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

const teamName = i => state.names[i] || `Team ${i + 1}`;
function scores() {
  const s = [0, 0];
  state.history.forEach(e => { s[e.team] += e.points; });
  return s;
}

/* ---------- Render ---------- */
function render() {
  $('#setup').classList.toggle('hidden', state.started);
  $('#game').classList.toggle('hidden', !state.started);
  $('#name-0').value = state.names[0];
  $('#name-1').value = state.names[1];

  const s = scores();
  $$('.team').forEach(el => {
    const i = Number(el.dataset.team);
    $('.team-name', el).textContent = teamName(i);
    $('.score', el).textContent = s[i];
    $('.progress-bar', el).style.width = `${Math.max(0, Math.min(100, s[i] / GOAL * 100))}%`;
    el.classList.toggle('leading', s[i] > s[1 - i]);
  });

  $('#undo-btn').disabled = state.history.length === 0;

  const list = $('#history-list');
  list.innerHTML = '';
  [...state.history].reverse().forEach(e => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = `h-dot t${e.team}`;
    const text = document.createElement('span');
    text.className = 'h-text';
    text.textContent = teamName(e.team) + ' ';
    const small = document.createElement('small');
    small.textContent = e.label;
    text.appendChild(small);
    const pts = document.createElement('span');
    pts.className = `h-pts ${e.points >= 0 ? 'pos' : 'neg'}`;
    pts.textContent = (e.points > 0 ? '+' : '') + e.points;
    const del = document.createElement('button');
    del.className = 'h-del';
    del.textContent = '✕';
    del.setAttribute('aria-label', 'Eintrag löschen');
    del.addEventListener('click', () => removeEntry(e.id));
    li.append(dot, text, pts, del);
    list.appendChild(li);
  });
  $('#history-empty').classList.toggle('hidden', state.history.length > 0);
}

function animateScore(team, positive) {
  const el = $(`.team[data-team="${team}"] .score`);
  el.classList.remove('up', 'down');
  void el.offsetWidth; // Animation neu starten
  el.classList.add(positive ? 'up' : 'down');
  setTimeout(() => el.classList.remove('up', 'down'), 600);
}

/* ---------- Aktionen ---------- */
function addEntry(team, points, label) {
  if (!Number.isFinite(points) || points === 0) return;
  state.history.push({ id: uid(), team, points, label });
  save();
  render();
  animateScore(team, points > 0);
  if (navigator.vibrate) navigator.vibrate(points > 0 ? 30 : [40, 40, 40]);
  checkWinner();
}

function removeEntry(id) {
  const e = state.history.find(x => x.id === id);
  if (!e) return;
  state.history = state.history.filter(x => x.id !== id);
  if (state.winner !== null && scores()[state.winner] < GOAL) state.winner = null;
  save();
  render();
  animateScore(e.team, e.points < 0);
  toast(`Gelöscht: ${teamName(e.team)} ${e.points > 0 ? '+' : ''}${e.points}`);
}

function undo() {
  const last = state.history[state.history.length - 1];
  if (last) removeEntry(last.id);
}

function checkWinner() {
  const s = scores();
  if (state.winner !== null) return;
  const reached = [0, 1].filter(i => s[i] >= GOAL);
  if (!reached.length) return;
  const w = reached.length === 2 ? (s[0] >= s[1] ? 0 : 1) : reached[0];
  if (reached.length === 2 && s[0] === s[1]) return; // Gleichstand: weiterspielen
  state.winner = w;
  save();
  setTimeout(() => {
    confetti(250);
    showModal('🏆', `${s[w]} : ${s[1 - w]}`, `${teamName(w)} gewinnt!`, [
      { label: 'Weiterspielen', cls: 'btn-cancel' },
      { label: 'Neues Spiel', cls: 'btn-gold', onClick: newGame },
    ]);
  }, 500);
}

function newGame() {
  state = freshState(state.names);
  save();
  render();
}

/* ---------- Modal ---------- */
function showModal(emoji, title, question, buttons) {
  $('#modal-emoji').textContent = emoji;
  $('#modal-title').textContent = title;
  $('#modal-question').textContent = question;
  const actions = $('#modal-actions');
  actions.innerHTML = '';
  buttons.forEach(({ label, cls, onClick }) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.className = cls;
    b.addEventListener('click', () => { hideModal(); onClick && onClick(); });
    actions.appendChild(b);
  });
  $('#modal').classList.remove('hidden');
}
function hideModal() { $('#modal').classList.add('hidden'); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') hideModal(); });

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
}

/* ---------- Konfetti ---------- */
const canvas = $('#confetti');
const ctx = canvas.getContext('2d');
let particles = [];
let confettiRunning = false;
const COLORS = ['#f2c14e', '#1f8a5b', '#2563b8', '#d63a2f', '#fbf3e0', '#222'];

function confetti(count = 120) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let i = 0; i < count; i++) {
    particles.push({
      x: innerWidth / 2 + (Math.random() - .5) * 80,
      y: innerHeight * .45,
      vx: (Math.random() - .5) * 14,
      vy: -Math.random() * 14 - 4,
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 8,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - .5) * .3,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      life: 0,
    });
  }
  if (!confettiRunning) { confettiRunning = true; requestAnimationFrame(tick); }
}
function tick() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  particles.forEach(p => {
    p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life++;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life / 6)));
    ctx.restore();
  });
  particles = particles.filter(p => p.y < innerHeight + 40 && p.life < 400);
  if (particles.length) requestAnimationFrame(tick);
  else { confettiRunning = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
}

/* ---------- Events ---------- */
$('#setup-form').addEventListener('submit', e => {
  e.preventDefault();
  state = freshState([$('#name-0').value.trim(), $('#name-1').value.trim()]);
  state.started = true;
  save();
  render();
});

$$('.points-form').forEach(form => {
  const team = Number(form.closest('.team').dataset.team);
  const input = $('input', form);
  const submit = sign => {
    const value = parseInt(input.value.replace(/[^\d-]/g, ''), 10);
    if (Number.isNaN(value)) { input.focus(); return; }
    addEntry(team, sign * value, 'Punkte');
    input.value = '';
    input.blur();
  };
  form.addEventListener('submit', e => { e.preventDefault(); submit(1); });
  $('.sub', form).addEventListener('click', () => submit(-1));
});

const WIN_LINES = ['Stark gespielt! 🎉', 'Der Drache ist stolz! 🐉', 'Wie ein Phönix! 🔥', 'Meisterhaft! ✨'];
const LOSE_LINES = ['Autsch! 🐕', 'Das nächste Mal! 💪', 'Der Hund hat\'s gefressen 🐕', 'Kopf hoch! 🍀'];
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

$$('.tichu').forEach(btn => {
  btn.addEventListener('click', () => {
    const team = Number(btn.closest('.team').dataset.team);
    const pts = Number(btn.dataset.points);
    const label = btn.dataset.label;
    const emoji = { 100: '⭐', 200: '🐉', 400: '🙈' }[pts];
    showModal(emoji, `${teamName(team)} · ${label} (${pts})`, 'Gewonnen?', [
      { label: 'Nein 😬', cls: 'btn-no', onClick: () => {
        addEntry(team, -pts, `${label} ✗`);
        toast(pick(LOSE_LINES));
      } },
      { label: 'Ja 🎉', cls: 'btn-yes', onClick: () => {
        addEntry(team, pts, `${label} ✓`);
        confetti(pts / 2 + 60);
        toast(pick(WIN_LINES));
      } },
    ]);
  });
});

$('#undo-btn').addEventListener('click', undo);

// Drache spuckt Feuer beim Antippen
function breatheFire(dragon) {
  dragon.classList.remove('roar');
  void dragon.offsetWidth;
  dragon.classList.add('roar');
  setTimeout(() => dragon.classList.remove('roar'), 700);
  if (navigator.vibrate) navigator.vibrate([20, 30, 20]);

  const r = dragon.getBoundingClientRect();
  const mouthX = r.left + r.width * 0.18;   // Maul oben links
  const mouthY = r.top + r.height * 0.3;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flames = reduced ? 3 : 16;
  for (let i = 0; i < flames; i++) {
    const f = document.createElement('span');
    f.className = 'flame';
    f.textContent = Math.random() < 0.25 ? '✨' : '🔥';
    f.style.left = `${mouthX}px`;
    f.style.top = `${mouthY}px`;
    f.style.fontSize = `${(r.height * (0.18 + Math.random() * 0.22)).toFixed(0)}px`;
    document.body.appendChild(f);
    const dist = r.width * (1 + Math.random() * 1.4);
    const spread = (Math.random() - 0.5) * r.height * 0.9;
    const anim = f.animate([
      { transform: 'translate(-50%, -50%) scale(.2)', opacity: 1 },
      { transform: `translate(calc(-50% - ${dist * 0.5}px), calc(-50% + ${spread * 0.4}px)) scale(1)`, opacity: 1, offset: 0.4 },
      { transform: `translate(calc(-50% - ${dist}px), calc(-50% + ${spread - 20}px)) scale(.4)`, opacity: 0 },
    ], { duration: 600 + Math.random() * 400, delay: i * 25, easing: 'ease-out', fill: 'backwards' });
    anim.onfinish = () => f.remove();
  }
}
$$('.logo-dragon, .mini-dragon').forEach(d => d.addEventListener('click', () => breatheFire(d)));

// Startseite: Farb-Karten leuchten beim Antippen (iPhone hat kein Hover)
$$('.suit').forEach(card => {
  card.addEventListener('click', () => {
    const on = !card.classList.contains('glow');
    $$('.suit').forEach(c => c.classList.remove('glow'));
    if (on) card.classList.add('glow');
  });
});

$('#reset-btn').addEventListener('click', () => {
  showModal('🀄', 'Alle Punkte gehen verloren', 'Spiel zurücksetzen?', [
    { label: 'Abbrechen', cls: 'btn-cancel' },
    { label: 'Reset', cls: 'btn-no', onClick: newGame },
  ]);
});

render();

/* ---------- Offline-Support ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
