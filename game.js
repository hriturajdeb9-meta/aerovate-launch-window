// game.js — game states, input, scoring and rendering for Aerovate: Launch Window.
// Physics lives in physics.js, level layouts in levels.js, sound in audio.js.

// ======================================================================
// Canvas setup: draw in a fixed 960×540 "logical" space, but back it with
// more real pixels on high-DPI screens so everything stays sharp.
// ======================================================================
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 960;
const H = 540;
const DPR = Math.min(window.devicePixelRatio || 1, 2);
canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

const PX_TO_M = 2;             // HUD scale: 1 px = 2 m
const SPEED_OF_SOUND = 343;    // m/s, for the Mach readout
const ATTEMPTS_PER_LEVEL = 3;
const PREVIEW_SECONDS = 0.35;  // how much of the path the aiming guide reveals
const COUNTDOWN_SECONDS = 1.2;
const LAUNCH_BTN = { x: W - 158, y: 497, w: 138, h: 36 };
const COLORS = {
  text: '#e8ecf5', dim: '#9aa4c4', gold: '#ffd166', orange: '#ff8a4c',
  green: '#7dffb0', blue: '#5ab0ff', red: '#ff5d73', purple: '#c48bff', cyan: '#6fd3ff',
  panel: 'rgba(8, 12, 30, 0.72)', panelEdge: 'rgba(120, 150, 255, 0.18)',
};
const EVENT_LABELS = {
  liftoff: 'LIFTOFF', maxq: 'MAX-Q', meco: 'MECO · stage 1 cutoff', separation: 'STAGE SEPARATION',
  ignition: 'STAGE 2 IGNITION', apogee: 'APOGEE', touchdown: 'TOUCHDOWN', impact: 'IMPACT', lost: 'SIGNAL LOST',
};
const EVENT_COLORS = {
  liftoff: COLORS.orange, maxq: COLORS.cyan, meco: COLORS.gold, cutoff: COLORS.gold, separation: COLORS.red,
  ignition: COLORS.orange, apogee: COLORS.purple, touchdown: COLORS.green, impact: COLORS.red, lost: COLORS.red,
};

// ======================================================================
// Game state
// state: 'title' | 'menu' | 'aim' | 'countdown' | 'flight' | 'result' | 'victory'
// ======================================================================
const game = {
  state: 'title',
  levelIndex: 0,
  attempts: ATTEMPTS_PER_LEVEL,
  angle: 52,
  power: 60,
  config: loadJSON('aerovate-config', { ...DEFAULT_CONFIG }),
  best: loadJSON('aerovate-best-per-mission', LEVELS.map(() => 0)), // best landing score per mission
  victoryShown: loadJSON('aerovate-victory', false),
  rocket: null,
  trail: [],          // current flight path
  ghosts: [],         // earlier attempts on this mission
  telemetry: [],      // { t, alt, spd } samples for the live graph
  log: [],            // flight event log: { type, t, x, y, label }
  logged: 0,          // how many of the rocket's own events are already in the log
  apogee: null,
  maxQ: null,         // { q, x, y, t, logged }
  stats: null,
  particles: [],
  smoke: [],
  debris: [],         // spent boosters falling back after stage separation
  result: null,
  showVectors: true,
  shake: 0,
  bannerTime: 0,
  countdown: 0,
  dragging: false,
  time: 0,
  buttons: [],        // clickable regions, rebuilt every frame
};
if (!PROPELLANTS[game.config.propellant] || ![1, 2].includes(game.config.stages)) game.config = { ...DEFAULT_CONFIG };
if (!Array.isArray(game.best) || game.best.length !== LEVELS.length) game.best = LEVELS.map(() => 0);

function level() { return LEVELS[game.levelIndex]; }
function totalScore() { return game.best.reduce((a, b) => a + b, 0); }
function missionsDone() { return game.best.filter(b => b > 0).length; }

function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

// ======================================================================
// Scenery: generated once
// ======================================================================
const rand = mulberry32(7); // seeded, so the scenery looks the same every visit
const stars = Array.from({ length: 140 }, () => ({
  x: rand() * W, y: rand() * (GROUND_Y - 60), r: rand() * 1.3 + 0.3, tw: rand() * 6.28,
}));
const ridgeFar = makeRidge(GROUND_Y - 70, 40, 0.008, 1);
const ridgeNear = makeRidge(GROUND_Y - 30, 26, 0.015, 2);
const windStreaks = Array.from({ length: 34 }, () => ({
  x: rand() * W, y: 70 + rand() * (GROUND_Y - 120), len: 20 + rand() * 40, a: 0.1 + rand() * 0.25,
}));
let shootingStar = null;
const background = renderBackground();

function makeRidge(base, amp, freq, seed) {
  const pts = [];
  for (let x = 0; x <= W; x += 8) {
    const y = base - amp * (0.6 * Math.sin(x * freq + seed) + 0.3 * Math.sin(x * freq * 2.7 + seed * 3) + 0.1 * Math.sin(x * freq * 7.1));
    pts.push([x, y]);
  }
  return pts;
}

// The static layers (sky, nebula, planet, mountains) are drawn once into an
// offscreen canvas and copied every frame, which is much cheaper.
function renderBackground() {
  const c = document.createElement('canvas');
  c.width = W * DPR; c.height = H * DPR;
  const g = c.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);

  const sky = g.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, '#03040d');
  sky.addColorStop(0.55, '#0b1433');
  sky.addColorStop(1, '#1f2f63');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  [[700, 120, 260, 'rgba(140, 80, 255, 0.10)'], [820, 200, 180, 'rgba(255, 90, 160, 0.07)'],
   [200, 90, 220, 'rgba(60, 140, 255, 0.08)']].forEach(([x, y, r, col]) => {
    const n = g.createRadialGradient(x, y, 0, x, y, r);
    n.addColorStop(0, col); n.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = n; g.fillRect(0, 0, W, H);
  });

  const px = 590, py = 125;
  const pg = g.createRadialGradient(px - 12, py - 12, 4, px, py, 34);
  pg.addColorStop(0, '#ffcf9e'); pg.addColorStop(1, '#a8573a');
  g.fillStyle = pg;
  g.beginPath(); g.arc(px, py, 30, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255, 220, 180, 0.55)'; g.lineWidth = 2.5;
  g.beginPath(); g.ellipse(px, py, 52, 11, -0.35, 0, Math.PI * 2); g.stroke();

  [[ridgeFar, '#16224a'], [ridgeNear, '#101935']].forEach(([pts, col]) => {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(0, GROUND_Y);
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.lineTo(W, GROUND_Y); g.closePath(); g.fill();
  });

  const gr = g.createLinearGradient(0, GROUND_Y, 0, H);
  gr.addColorStop(0, '#1c2440'); gr.addColorStop(1, '#0b0f1e');
  g.fillStyle = gr;
  g.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  g.fillStyle = '#3a4b85';
  g.fillRect(0, GROUND_Y, W, 2);

  g.font = '9px system-ui, sans-serif';
  g.textAlign = 'center';
  for (let x = LAUNCH_X + 100; x < W - 20; x += 100) {
    g.fillStyle = '#4c5a8c'; g.fillRect(x, GROUND_Y + 2, 1, 5);
    g.fillStyle = '#5d6a99'; g.fillText(`${(x - LAUNCH_X) * PX_TO_M} m`, x, GROUND_Y + 13);
  }

  const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  return c;
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ======================================================================
// Input: keyboard, mouse and touch
// ======================================================================
const held = new Set();

window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Backspace'].includes(e.code)) e.preventDefault();
  Sound.init();
  held.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyV') { game.showVectors = !game.showVectors; return Sound.click(); }
  if (e.code === 'KeyM') { Sound.toggleMute(); return; }

  switch (game.state) {
    case 'title':
      if (e.code === 'Space' || e.code === 'Enter') openMenu();
      break;
    case 'menu': {
      const n = Number(e.key);
      if (n >= 1 && n <= LEVELS.length) selectMission(n - 1);
      if (e.code === 'ArrowRight' || e.code === 'ArrowDown') selectMission((game.levelIndex + 1) % LEVELS.length);
      if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') selectMission((game.levelIndex + LEVELS.length - 1) % LEVELS.length);
      if (e.code === 'KeyP') cyclePropellant();
      if (e.code === 'KeyS') setStages(game.config.stages === 1 ? 2 : 1);
      if (e.code === 'Space' || e.code === 'Enter') goToPad();
      break;
    }
    case 'aim':
      if (e.code === 'Space' || e.code === 'Enter') launch();
      if (e.code === 'Escape' || e.code === 'Backspace') openMenu();
      if (e.code === 'KeyR') retryMission();
      break;
    case 'result':
      if (e.code === 'Space' || e.code === 'Enter') afterResult();
      if (e.code === 'Escape' || e.code === 'Backspace') openMenu();
      if (e.code === 'KeyR') { game.rocket = null; game.state = 'aim'; retryMission(); }
      break;
    case 'victory':
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') openMenu();
      break;
  }
});
window.addEventListener('keyup', e => held.delete(e.code));
window.addEventListener('blur', () => held.clear());

function pointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
}
function hitButton(pos) {
  for (let i = game.buttons.length - 1; i >= 0; i--) {
    const b = game.buttons[i];
    if (pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) return b;
  }
  return null;
}

// Drag anywhere in the sky to aim: direction from the pad sets the angle,
// distance from the pad sets the power. Release (after dragging) to launch.
let dragStart = null;
canvas.addEventListener('pointerdown', e => {
  Sound.init();
  const pos = pointerPos(e);
  const btn = hitButton(pos);
  if (btn) { btn.action(); Sound.click(); return; }
  switch (game.state) {
    case 'title': openMenu(); break;
    case 'result': afterResult(); break;
    case 'victory': openMenu(); break;
    case 'aim':
      game.dragging = true;
      dragStart = pos;
      canvas.setPointerCapture(e.pointerId);
      aimAt(pos);
      break;
  }
});
canvas.addEventListener('pointermove', e => {
  const pos = pointerPos(e);
  if (game.dragging) aimAt(pos);
  canvas.style.cursor = hitButton(pos) ? 'pointer' : (game.state === 'aim' ? 'crosshair' : 'default');
});
canvas.addEventListener('pointerup', e => {
  if (!game.dragging) return;
  game.dragging = false;
  const pos = pointerPos(e);
  if (Math.hypot(pos.x - dragStart.x, pos.y - dragStart.y) > 12) launch(); // a tap only aims
});
canvas.addEventListener('pointercancel', () => { game.dragging = false; });

function aimAt({ x, y }) {
  const dx = x - LAUNCH_X;
  const dy = GROUND_Y - y;
  game.angle = clamp((Math.atan2(dy, dx) * 180) / Math.PI, PHYS.minAngle, PHYS.maxAngle);
  game.power = clamp(20 + ((Math.hypot(dx, dy) - 40) / 320) * 80, 20, 100);
}

// Holding keys changes angle/power smoothly; the rate speeds up the longer
// a key is held, so big changes are quick and small ones are precise.
let holdTime = 0;
function handleAimInput(dt) {
  const left = held.has('ArrowLeft') || held.has('KeyA');
  const right = held.has('ArrowRight') || held.has('KeyD');
  const up = held.has('ArrowUp') || held.has('KeyW');
  const down = held.has('ArrowDown') || held.has('KeyS');
  if (left || right || up || down) holdTime += dt; else holdTime = 0;
  const fine = held.has('ShiftLeft') || held.has('ShiftRight');
  const rate = fine ? 5 : 12 + Math.min(holdTime, 1.5) * 30;
  if (left) game.angle += rate * dt;
  if (right) game.angle -= rate * dt;
  if (up) game.power += rate * dt;
  if (down) game.power -= rate * dt;
  game.angle = clamp(game.angle, PHYS.minAngle, PHYS.maxAngle);
  game.power = clamp(game.power, 20, 100);
}

// ======================================================================
// Game flow
// ======================================================================
function openMenu() {
  Sound.engineStop();
  game.state = 'menu';
  game.rocket = null;
  game.dragging = false;
}

function selectMission(i) {
  if (i !== game.levelIndex) { game.ghosts = []; game.trail = []; game.telemetry = []; game.log = []; game.apogee = null; game.maxQ = null; }
  game.levelIndex = i;
}
function cyclePropellant() {
  const keys = Object.keys(PROPELLANTS);
  setPropellant(keys[(keys.indexOf(game.config.propellant) + 1) % keys.length]);
}
function setPropellant(key) { game.config = { ...game.config, propellant: key }; saveJSON('aerovate-config', game.config); }
function setStages(n) { game.config = { ...game.config, stages: n }; saveJSON('aerovate-config', game.config); }

function goToPad() {
  Object.assign(game, {
    state: 'aim', attempts: ATTEMPTS_PER_LEVEL, rocket: null, trail: [], ghosts: [], telemetry: [],
    log: [], apogee: null, maxQ: null, debris: [], bannerTime: 1.8,
  });
}
function retryMission() {
  Object.assign(game, { attempts: ATTEMPTS_PER_LEVEL, trail: [], ghosts: [], telemetry: [], log: [], apogee: null, maxQ: null, debris: [], bannerTime: 1.2 });
}

// Space on the pad starts a short countdown, then the real launch.
function launch() {
  if (game.state !== 'aim') return;
  game.state = 'countdown';
  game.countdown = COUNTDOWN_SECONDS;
  Sound.click();
}

function liftoff() {
  if (game.trail.length > 1) game.ghosts.push(game.trail);
  if (game.ghosts.length > 3) game.ghosts.shift();
  game.rocket = createRocket(LAUNCH_X, GROUND_Y, Math.round(game.angle), Math.round(game.power), game.config);
  Object.assign(game, {
    trail: [], telemetry: [], log: [], logged: 0, apogee: null, maxQ: null, debris: [],
    stats: { maxAlt: 0, maxSpd: 0, time: 0, range: 0 }, state: 'flight', shake: 5,
  });
  const smokeAmount = 20 + 40 * PROPELLANTS[game.config.propellant].smoke;
  for (let i = 0; i < smokeAmount; i++) puffSmoke(LAUNCH_X + (Math.random() - 0.5) * 30, GROUND_Y - 4, true);
  Sound.engineStart();
}

function addLog(type, t, x, y, extra = '') {
  let label = EVENT_LABELS[type] || type;
  if (type === 'cutoff') label = game.config.stages === 2 ? 'SECO · stage 2 cutoff' : 'MECO · engine cutoff';
  game.log.push({ type, t, x, y, label: label + extra });
  game.log.sort((a, b) => a.t - b.t); // Max-Q is detected just after it happens, so keep time order
}

function endFlight(outcome, r) {
  const lv = level();
  const missBy = Math.abs(r.x - lv.target);
  let points = 0;
  let text;
  let newBest = false;
  Sound.engineStop();
  game.stats.time = r.t;
  game.stats.range = Math.max(0, (r.x - LAUNCH_X) * PX_TO_M);
  addLog(outcome === 'hit' ? 'touchdown' : outcome === 'lost' ? 'lost' : 'impact', r.t, r.x, r.y);

  if (outcome === 'hit') {
    const accuracy = 1 - missBy / (lv.width / 2); // 1.0 dead centre, 0.0 at the edge
    const firstTryBonus = game.attempts === ATTEMPTS_PER_LEVEL ? 25 : 0;
    points = Math.round(50 + 50 * accuracy) + firstTryBonus;
    if (points > game.best[game.levelIndex]) {
      newBest = true;
      game.best[game.levelIndex] = points;
      saveJSON('aerovate-best-per-mission', game.best);
    }
    text = `${Math.round(accuracy * 100)}% accuracy` + (firstTryBonus ? '  ·  +25 first-try bonus' : '');
    burst(r.x, GROUND_Y - 4, [COLORS.green, '#ffffff', COLORS.gold], 60, 260);
    Sound.success();
  } else {
    game.attempts -= 1;
    if (outcome === 'crash') text = 'Collision with an obstacle';
    else if (outcome === 'lost') text = 'Flew out of tracking range';
    else text = `Missed the pad by ${Math.round(missBy * PX_TO_M)} m ${r.x < lv.target ? '(short)' : '(long)'}`;
    burst(r.x, Math.min(r.y, GROUND_Y - 2), [COLORS.orange, COLORS.gold, '#ff4d4d'], 80, 300);
    for (let i = 0; i < 25; i++) puffSmoke(r.x, Math.min(r.y, GROUND_Y - 4), true);
    game.shake = 12;
    Sound.boom();
  }
  game.result = { outcome, text, points, newBest };
  game.state = 'result';
}

function afterResult() {
  const { outcome } = game.result;
  game.rocket = null;
  if (outcome === 'hit') {
    if (missionsDone() === LEVELS.length && !game.victoryShown) {
      game.victoryShown = true;
      saveJSON('aerovate-victory', true);
      game.state = 'victory';
      return;
    }
    if (game.levelIndex < LEVELS.length - 1) { selectMission(game.levelIndex + 1); goToPad(); }
    else openMenu();
  } else {
    if (game.attempts <= 0) game.attempts = ATTEMPTS_PER_LEVEL; // fresh set of rockets, same mission
    game.state = 'aim'; // last path stays visible as a ghost so the player can correct
  }
}

// ======================================================================
// Update
// ======================================================================
function updateFlight() {
  const r = game.rocket;
  const lv = level();
  const prevVy = r.vy;
  const wasOn = engineOn(r);
  stepRocket(r, lv.wind);

  // Pick up the rocket's own events (liftoff, cutoff, separation, ignition).
  while (game.logged < r.events.length) {
    const ev = r.events[game.logged++];
    addLog(ev.type, ev.t, ev.x, ev.y);
    if (ev.type === 'separation') separateStage(r);
    if (ev.type === 'ignition') { Sound.engineStart(); game.shake = 3; burst(r.x, r.y, ['#ffffff', COLORS.gold], 18, 140, 0); }
  }
  if (wasOn && !engineOn(r)) Sound.engineStop();

  const prop = PROPELLANTS[game.config.propellant];
  const tail = tailOffset(r);
  if (engineOn(r)) {
    exhaust(r, tail, prop);
    if (Math.random() < 0.25 + prop.smoke * 0.6) puffSmoke(r.x - Math.cos(r.heading) * tail, r.y + Math.sin(r.heading) * tail, false, prop.smoke < 0.2);
  } else if (Math.random() < 0.08) puffSmoke(r.x, r.y);

  // Max-Q: dynamic pressure (∝ airspeed²) peaks during the climb, then falls.
  const air = Math.hypot(r.vx - lv.wind, r.vy);
  const q = air * air;
  if (!game.maxQ) game.maxQ = { q: 0, logged: false };
  if (!game.maxQ.logged) {
    if (q > game.maxQ.q) Object.assign(game.maxQ, { q, x: r.x, y: r.y, t: r.t });
    else if (q < game.maxQ.q * 0.97 && game.maxQ.q > 40000) {
      game.maxQ.logged = true;
      addLog('maxq', game.maxQ.t, game.maxQ.x, game.maxQ.y);
    }
  }

  if (!game.apogee && prevVy < 0 && r.vy >= 0) {
    game.apogee = { x: r.x, y: r.y, alt: (GROUND_Y - r.y) * PX_TO_M };
    addLog('apogee', r.t, r.x, r.y, ` ${Math.round(game.apogee.alt)} m`);
  }

  const alt = Math.max(0, (GROUND_Y - r.y) * PX_TO_M);
  const spd = Math.hypot(r.vx, r.vy) * PX_TO_M;
  game.stats.maxAlt = Math.max(game.stats.maxAlt, alt);
  game.stats.maxSpd = Math.max(game.stats.maxSpd, spd);

  const last = game.trail[game.trail.length - 1];
  if (!last || r.t - last.t > 0.02) {
    game.trail.push({ x: r.x, y: r.y, t: r.t });
    game.telemetry.push({ t: r.t, alt, spd });
  }

  if (hitsObstacle(r.x, r.y, lv.obstacles)) return endFlight('crash', r);
  if (r.x < -50 || r.x > W + 50) return endFlight('lost', r);
  if (r.y >= GROUND_Y && r.vy > 0) {
    r.y = GROUND_Y;
    return endFlight(Math.abs(r.x - lv.target) <= lv.width / 2 ? 'hit' : 'miss', r);
  }
}

// The spent first stage drops away and tumbles back to the ground.
function separateStage(r) {
  game.debris.push({
    x: r.x - Math.cos(r.heading) * 12, y: r.y + Math.sin(r.heading) * 12,
    vx: r.vx * 0.85, vy: r.vy * 0.85 + 20, rot: r.heading, vr: (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 2),
    landed: false, life: 3,
  });
  for (let i = 0; i < 10; i++) puffSmoke(r.x, r.y);
  burst(r.x, r.y, ['#ffffff', '#c9d6ff'], 14, 90, 0);
  game.shake = 4;
  Sound.click();
}

function updateEffects(dt) {
  const wind = level().wind;
  for (const p of game.particles) {
    p.vy += (p.gravity ?? 160) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
  }
  game.particles = game.particles.filter(p => p.life > 0);
  if (game.particles.length > 700) game.particles.splice(0, game.particles.length - 700);

  for (const s of game.smoke) {
    s.vx += (wind * 0.9 - s.vx) * 0.8 * dt; // smoke is carried by the wind
    s.vy += (-12 - s.vy) * 0.8 * dt;        // and rises slowly
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.r += s.grow * dt; s.life -= dt;
  }
  game.smoke = game.smoke.filter(s => s.life > 0);
  if (game.smoke.length > 380) game.smoke.splice(0, game.smoke.length - 380);

  for (const d of game.debris) {
    if (d.landed) { d.life -= dt; continue; }
    const air = Math.hypot(d.vx - wind, d.vy);
    d.vx += -0.002 * air * (d.vx - wind) * dt;
    d.vy += (PHYS.gravity - 0.002 * air * d.vy) * dt;
    d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.vr * dt;
    if (Math.random() < 0.3) puffSmoke(d.x, d.y);
    if (d.y >= GROUND_Y - 3) {
      d.y = GROUND_Y - 3; d.landed = true;
      burst(d.x, GROUND_Y - 3, [COLORS.orange, COLORS.gold], 24, 160);
      for (let i = 0; i < 10; i++) puffSmoke(d.x, GROUND_Y - 4, true);
    }
  }
  game.debris = game.debris.filter(d => d.life > 0 && d.x > -60 && d.x < W + 60);

  for (const w of windStreaks) {
    w.x += (wind === 0 ? 6 : wind * 2.2) * dt;
    if (w.x > W + 60) w.x = -60;
    if (w.x < -60) w.x = W + 60;
  }

  if (!shootingStar && Math.random() < dt * 0.15) {
    shootingStar = { x: 200 + Math.random() * 600, y: 30 + Math.random() * 120, life: 0.8 };
  }
  if (shootingStar) {
    shootingStar.x += 520 * dt; shootingStar.y += 160 * dt; shootingStar.life -= dt;
    if (shootingStar.life <= 0) shootingStar = null;
  }

  if (game.state === 'countdown') {
    const before = Math.ceil(game.countdown / (COUNTDOWN_SECONDS / 3));
    game.countdown -= dt;
    const after = Math.ceil(game.countdown / (COUNTDOWN_SECONDS / 3));
    if (after !== before && after > 0) Sound.click();
    if (Math.random() < 0.5) puffSmoke(LAUNCH_X + (Math.random() - 0.5) * 20, GROUND_Y - 6); // venting
    if (game.countdown <= 0) liftoff();
  }

  if (game.state === 'victory' && Math.random() < dt * 2.5) {
    burst(150 + Math.random() * 660, 100 + Math.random() * 200,
      [[COLORS.gold, COLORS.green, COLORS.blue, COLORS.red, COLORS.purple][Math.floor(Math.random() * 5)], '#fff'], 50, 200, 60);
  }
  game.shake = Math.max(0, game.shake - dt * 30);
  game.bannerTime = Math.max(0, game.bannerTime - dt);
}

// ======================================================================
// Particles
// ======================================================================
function exhaust(r, tail, prop) {
  const n = prop.smoke > 0.8 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const back = r.heading + Math.PI + (Math.random() - 0.5) * 0.45;
    const sp = 160 + Math.random() * 120;
    game.particles.push({
      x: r.x - Math.cos(r.heading) * tail, y: r.y + Math.sin(r.heading) * tail,
      vx: Math.cos(back) * sp + r.vx * 0.3, vy: -Math.sin(back) * sp + r.vy * 0.3,
      life: 0.28, max: 0.28, color: Math.random() < 0.5 ? prop.flame[1] : (prop.smoke < 0.2 ? '#d9f1ff' : COLORS.orange),
      size: 3.2, gravity: 0,
    });
  }
}

function puffSmoke(x, y, big = false, steam = false) {
  game.smoke.push({
    x, y,
    vx: (Math.random() - 0.5) * (big ? 160 : 30), vy: (Math.random() - 0.5) * (big ? 40 : 20),
    r: big ? 6 + Math.random() * 6 : 3 + Math.random() * 3, grow: big ? 14 : 9,
    life: steam ? 0.8 : big ? 2.2 : 1.6, max: steam ? 0.8 : big ? 2.2 : 1.6, steam,
  });
}

function burst(x, y, colors, n, speed, gravity = 160) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.25 + Math.random() * 0.75);
    game.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3,
      life: 0.7 + Math.random() * 0.6, max: 1.3, color: colors[i % colors.length],
      size: 2 + Math.random() * 2.5, gravity,
    });
  }
}

// ======================================================================
// Rendering
// ======================================================================
function draw() {
  game.buttons = [];
  ctx.save();
  if (game.shake > 0) ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  ctx.drawImage(background, 0, 0, W, H);
  drawStars();
  drawWindStreaks();
  drawObstacles();
  drawLaunchSite();
  drawTargetPad();
  drawGhosts();
  if (game.state === 'aim') drawAimGuide();
  drawTrail();
  drawTrailMarkers();
  drawSmoke();
  drawDebris();
  drawParticles();

  const r = game.rocket;
  if (r) {
    drawRocket(r.x, r.y, r.heading, engineOn(r), rocketKind(r), game.config.propellant);
    if (game.showVectors && game.state === 'flight') drawForceVectors(r);
  } else if (['aim', 'countdown', 'title', 'menu'].includes(game.state)) {
    const a = (game.angle * Math.PI) / 180; // stand the rocket on its tail
    const kind = game.config.stages === 2 ? 'full' : 'single';
    const t = kind === 'full' ? 30 : 14;
    drawRocket(LAUNCH_X + Math.cos(a) * t, GROUND_Y - 5 - Math.sin(a) * t, a, false, kind, game.config.propellant);
  }
  ctx.restore();

  if (game.state === 'menu') return drawMenu();
  drawHUD();
  drawBanner();
  drawCountdown();
  drawOverlay();
}

function rocketKind(r) {
  if (r.config.stages === 1) return 'single';
  return r.stage === 0 && r.coast <= 0 ? 'full' : 'upper'; // the booster is gone once staging starts
}
function tailOffset(r) {
  const k = rocketKind(r);
  return k === 'full' ? 34 : k === 'upper' ? 12 : 16;
}

function drawStars() {
  ctx.fillStyle = '#fff';
  for (const s of stars) {
    ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(game.time * 0.8 + s.tw));
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
  }
  if (shootingStar) {
    const s = shootingStar;
    const g = ctx.createLinearGradient(s.x, s.y, s.x - 80, s.y - 25);
    g.addColorStop(0, `rgba(255,255,255,${s.life})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 1; ctx.strokeStyle = g; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - 80, s.y - 25); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawWindStreaks() {
  const wind = level().wind;
  const strength = Math.min(1, Math.abs(wind) / 80);
  ctx.lineWidth = 1;
  for (const w of windStreaks) {
    const len = w.len * (0.3 + strength);
    ctx.strokeStyle = `rgba(150, 200, 255, ${w.a * (0.25 + strength)})`;
    ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.lineTo(w.x - Math.sign(wind || 1) * len, w.y); ctx.stroke();
  }
}

function drawObstacles() {
  const blink = Math.sin(game.time * 5) > 0;
  for (const o of level().obstacles) {
    if (o.kind === 'storm') {
      const pulse = 0.14 + 0.06 * Math.sin(game.time * 2);
      const g = ctx.createRadialGradient(o.x + o.w / 2, o.y + o.h / 2, 5, o.x + o.w / 2, o.y + o.h / 2, Math.max(o.w, o.h) * 0.7);
      g.addColorStop(0, `rgba(255, 70, 110, ${pulse + 0.12})`); g.addColorStop(1, `rgba(255, 70, 110, ${pulse * 0.4})`);
      ctx.fillStyle = g;
      roundRect(o.x, o.y, o.w, o.h, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 110, 140, 0.85)';
      ctx.setLineDash([7, 5]); ctx.lineDashOffset = -game.time * 20; ctx.lineWidth = 1.5;
      roundRect(o.x, o.y, o.w, o.h, 10); ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      if (Math.random() < 0.02) {
        ctx.strokeStyle = 'rgba(255, 240, 200, 0.9)'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        let lx = o.x + o.w * (0.3 + Math.random() * 0.4), ly = o.y + 8;
        ctx.moveTo(lx, ly);
        while (ly < o.y + o.h - 10) { lx += (Math.random() - 0.5) * 18; ly += 10 + Math.random() * 12; ctx.lineTo(lx, ly); }
        ctx.stroke();
      }
      ctx.fillStyle = '#ffb3c2'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('NO-FLY ZONE', o.x + o.w / 2, o.y + o.h / 2 + 4);
    } else {
      const g = ctx.createLinearGradient(o.x, 0, o.x + o.w, 0);
      g.addColorStop(0, '#2b3558'); g.addColorStop(0.5, '#46527f'); g.addColorStop(1, '#262f50');
      ctx.fillStyle = g; ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = 'rgba(140, 160, 220, 0.35)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = o.y; y < o.y + o.h - 1; y += 16) {
        ctx.moveTo(o.x, y); ctx.lineTo(o.x + o.w, Math.min(y + 16, o.y + o.h));
        ctx.moveTo(o.x + o.w, y); ctx.lineTo(o.x, Math.min(y + 16, o.y + o.h));
      }
      ctx.stroke();
      ctx.fillStyle = blink ? '#ff3b4f' : '#5a1a22';
      ctx.shadowColor = '#ff3b4f'; ctx.shadowBlur = blink ? 14 : 0;
      ctx.beginPath(); ctx.arc(o.x + o.w / 2, o.y - 4, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}

function drawLaunchSite() {
  ctx.fillStyle = '#2a3354';
  ctx.fillRect(LAUNCH_X - 36, GROUND_Y - 70, 6, 70);
  ctx.strokeStyle = '#3d4a7a'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = GROUND_Y - 70; y < GROUND_Y - 4; y += 10) { ctx.moveTo(LAUNCH_X - 36, y); ctx.lineTo(LAUNCH_X - 30, y + 10); }
  ctx.stroke();
  ctx.fillStyle = Math.sin(game.time * 3) > 0 ? '#ff3b4f' : '#5a1a22';
  ctx.beginPath(); ctx.arc(LAUNCH_X - 33, GROUND_Y - 74, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#56628f';
  ctx.fillRect(LAUNCH_X - 24, GROUND_Y - 4, 48, 4);
  ctx.fillStyle = '#8a96c6';
  ctx.fillRect(LAUNCH_X - 24, GROUND_Y - 4, 48, 1);
}

function drawTargetPad() {
  const lv = level();
  const left = lv.target - lv.width / 2;
  const beam = ctx.createLinearGradient(0, GROUND_Y - 120, 0, GROUND_Y);
  beam.addColorStop(0, 'rgba(125, 255, 176, 0)'); beam.addColorStop(1, `rgba(125, 255, 176, ${0.18 + 0.06 * Math.sin(game.time * 3)})`);
  ctx.fillStyle = beam;
  ctx.fillRect(left, GROUND_Y - 120, lv.width, 120);
  ctx.fillStyle = COLORS.green;
  ctx.shadowColor = COLORS.green; ctx.shadowBlur = 10;
  ctx.fillRect(left, GROUND_Y - 4, lv.width, 4);
  const n = Math.max(3, Math.round(lv.width / 15));
  for (let i = 0; i <= n; i++) {
    const on = Math.floor(game.time * 6) % (n + 1) === i;
    ctx.fillStyle = on ? '#ffffff' : 'rgba(125,255,176,0.5)';
    ctx.beginPath(); ctx.arc(left + (lv.width * i) / n, GROUND_Y - 6, on ? 2.5 : 1.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(lv.target - 1, GROUND_Y - 14, 2, 10);
  ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = COLORS.green;
  ctx.fillText(`TARGET  ${(lv.target - LAUNCH_X) * PX_TO_M} m`, lv.target, GROUND_Y - 126);
}

function drawGhosts() {
  game.ghosts.forEach((trail, i) => {
    ctx.strokeStyle = `rgba(255, 209, 102, ${0.12 + 0.08 * i})`;
    ctx.setLineDash([3, 6]); ctx.lineWidth = 1.5;
    polyline(trail);
    ctx.setLineDash([]);
  });
  if ((game.state === 'aim' || game.state === 'countdown') && game.trail.length > 1) {
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
    ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5;
    polyline(game.trail);
    ctx.setLineDash([]);
  }
}

function drawAimGuide() {
  const a = (game.angle * Math.PI) / 180;
  ctx.strokeStyle = 'rgba(90, 176, 255, 0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(LAUNCH_X, GROUND_Y, 46, -a, 0); ctx.stroke();
  ctx.fillStyle = COLORS.blue; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(game.angle)}°`, LAUNCH_X + 50, GROUND_Y - 6);
  const len = 40 + (game.power / 100) * 120;
  const g = ctx.createLinearGradient(LAUNCH_X, GROUND_Y, LAUNCH_X + Math.cos(a) * len, GROUND_Y - Math.sin(a) * len);
  g.addColorStop(0, 'rgba(255, 209, 102, 0.05)'); g.addColorStop(1, game.power > 85 ? 'rgba(255,138,76,0.9)' : 'rgba(255,209,102,0.9)');
  ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(LAUNCH_X, GROUND_Y - 6); ctx.lineTo(LAUNCH_X + Math.cos(a) * len, GROUND_Y - 6 - Math.sin(a) * len); ctx.stroke();
  ctx.lineCap = 'butt';
  // trajectory preview: the first moments of the real simulated flight
  const r = createRocket(LAUNCH_X, GROUND_Y, Math.round(game.angle), Math.round(game.power), game.config);
  let i = 0;
  while (r.t < PREVIEW_SECONDS) {
    stepRocket(r, level().wind);
    if (i++ % 4 === 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.9 - (r.t / PREVIEW_SECONDS) * 0.7})`;
      ctx.beginPath(); ctx.arc(r.x, r.y, 2, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawTrail() {
  if (game.state === 'aim' || game.state === 'countdown' || game.trail.length < 2) return;
  const pts = game.trail;
  ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  for (let i = 1; i < pts.length; i++) {
    const k = i / pts.length;
    ctx.strokeStyle = `rgba(255, ${Math.round(170 + 60 * k)}, ${Math.round(80 + 40 * k)}, ${0.15 + 0.75 * k})`;
    ctx.beginPath(); ctx.moveTo(pts[i - 1].x, pts[i - 1].y); ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

// Labels on the flight path: Max-Q, staging and apogee.
function drawTrailMarkers() {
  if (game.state === 'aim' || game.state === 'countdown') return;
  for (const ev of game.log) {
    if (!['maxq', 'separation', 'apogee'].includes(ev.type)) continue;
    const c = EVENT_COLORS[ev.type];
    if (ev.type === 'apogee') {
      ctx.strokeStyle = 'rgba(196, 139, 255, 0.5)'; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ev.x, ev.y + 6); ctx.lineTo(ev.x, GROUND_Y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(ev.x, ev.y - 5); ctx.lineTo(ev.x + 5, ev.y); ctx.lineTo(ev.x, ev.y + 5); ctx.lineTo(ev.x - 5, ev.y); ctx.fill();
      ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`APOGEE ${Math.round((GROUND_Y - ev.y) * PX_TO_M)} m`, ev.x, ev.y - 10);
    } else {
      ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(ev.x, ev.y, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(ev.x, ev.y); ctx.lineTo(ev.x - 10, ev.y + 16); ctx.stroke();
      ctx.font = 'bold 9px system-ui, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(ev.type === 'maxq' ? 'MAX-Q' : 'STAGE SEP', ev.x - 12, ev.y + 24);
    }
  }
}

function drawSmoke() {
  for (const s of game.smoke) {
    const a = (s.life / s.max) * (s.steam ? 0.35 : 0.22);
    ctx.fillStyle = s.steam ? `rgba(235, 245, 255, ${a})` : `rgba(190, 200, 225, ${a})`;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawDebris() {
  for (const d of game.debris) {
    ctx.save();
    ctx.globalAlpha = d.landed ? Math.max(0, d.life / 3) : 1;
    ctx.translate(d.x, d.y);
    ctx.rotate(-d.rot);
    drawBooster(-11, 11);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawParticles() {
  ctx.globalCompositeOperation = 'lighter'; // additive blending makes sparks glow
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------- rocket art ----------------------------
// kind: 'single' (one stage), 'full' (two-stage stack), 'upper' (after staging)
function drawRocket(x, y, heading, burning, kind = 'single', propellant = 'kerolox') {
  const prop = PROPELLANTS[propellant];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-heading); // canvas rotates clockwise; heading is counter-clockwise
  const tail = kind === 'full' ? -34 : kind === 'upper' ? -12 : -16;
  if (burning) drawFlame(tail, prop, kind === 'upper' ? 0.8 : 1);

  if (kind === 'full') {
    drawBooster(-34, -10);
    drawFins(-34, -26, 5.5, 13);
    drawUpper(-10, 14, 4.6);
    drawNose(14, 10, 4.6);
  } else if (kind === 'upper') {
    drawNozzle(-12, 3.4);
    drawUpper(-10, 10, 4.6);
    drawNose(10, 9, 4.6);
    drawFins(-10, -4, 4.6, 8);
  } else {
    drawNozzle(-16, 3.6);
    drawFins(-14, -6, 5.5, 12);
    drawUpper(-14, 8, 5.5);
    drawNose(8, 14, 5.5);
    ctx.fillStyle = COLORS.red; ctx.fillRect(6, -5.4, 3, 10.8);
  }
  // porthole
  ctx.fillStyle = COLORS.blue; ctx.strokeStyle = '#2b3a66'; ctx.lineWidth = 1;
  const px = kind === 'full' ? 4 : kind === 'upper' ? 1 : -1;
  ctx.beginPath(); ctx.arc(px, 0, 2.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawFlame(tail, prop, scale) {
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(tail - 2, 0, 0, tail - 2, 0, 34 * scale);
  glow.addColorStop(0, prop.flame[1] + '88'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(tail - 2, 0, 34 * scale, 0, Math.PI * 2); ctx.fill();
  const fl = (prop.smoke > 0.8 ? 30 : prop.smoke < 0.2 ? 26 : 24) * scale + Math.random() * 12;
  const fg = ctx.createLinearGradient(tail, 0, tail - fl, 0);
  fg.addColorStop(0, prop.flame[0]); fg.addColorStop(0.35, prop.flame[1]); fg.addColorStop(1, prop.flame[2]);
  ctx.fillStyle = fg;
  const w = (prop.smoke > 0.8 ? 6 : 4.5) * scale;
  ctx.beginPath(); ctx.moveTo(tail, -w); ctx.quadraticCurveTo(tail - fl * 0.5, -w - 1.5, tail - fl, 0); ctx.quadraticCurveTo(tail - fl * 0.5, w + 1.5, tail, w); ctx.fill();
  if (prop.smoke < 0.2) { // hydrogen engines show bright shock diamonds
    ctx.fillStyle = 'rgba(220, 240, 255, 0.8)';
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.ellipse(tail - i * fl * 0.2, 0, 2.2, 1.6, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalCompositeOperation = 'source-over';
}
function bodyGradient(r) {
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#d9deec'); g.addColorStop(1, '#8e97b5');
  return g;
}
function drawUpper(x0, x1, r) { ctx.fillStyle = bodyGradient(r); ctx.fillRect(x0, -r, x1 - x0, r * 2); }
function drawNose(x0, len, r) {
  ctx.fillStyle = bodyGradient(r);
  ctx.beginPath(); ctx.moveTo(x0, -r); ctx.quadraticCurveTo(x0 + len * 0.8, -r * 0.6, x0 + len, 0); ctx.quadraticCurveTo(x0 + len * 0.8, r * 0.6, x0, r); ctx.closePath(); ctx.fill();
}
function drawNozzle(x, r) {
  ctx.fillStyle = '#5b6380';
  ctx.beginPath(); ctx.moveTo(x + 2, -r); ctx.lineTo(x - 1, -r - 1.5); ctx.lineTo(x - 1, r + 1.5); ctx.lineTo(x + 2, r); ctx.fill();
}
function drawFins(x0, x1, r, span) {
  ctx.fillStyle = '#d6435a';
  ctx.beginPath(); ctx.moveTo(x1, -r); ctx.lineTo(x0 - 2, -span); ctx.lineTo(x0, -r); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x1, r); ctx.lineTo(x0 - 2, span); ctx.lineTo(x0, r); ctx.closePath(); ctx.fill();
}
// First stage: darker body with black-and-white roll pattern, like test rockets.
function drawBooster(x0, x1) {
  const r = 5.5;
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#f2f4fa'); g.addColorStop(0.5, '#c3c9da'); g.addColorStop(1, '#7c859f');
  ctx.fillStyle = g; ctx.fillRect(x0, -r, x1 - x0, r * 2);
  ctx.fillStyle = '#1d2238';
  const seg = (x1 - x0) / 4;
  ctx.fillRect(x0 + seg, -r, seg, r); ctx.fillRect(x0 + seg * 2, 0, seg, r);
  ctx.fillStyle = '#5b6380'; ctx.fillRect(x1 - 1.5, -r, 1.5, r * 2); // interstage ring
  drawNozzle(x0 - 1, 4);
}

// Live force arrows: what is pushing the rocket right now.
function drawForceVectors(r) {
  const a = computeAccel(r, level().wind);
  const k = 0.085; // px of arrow per px/s² of acceleration
  arrow(r.x, r.y, a.gravity.x * k, a.gravity.y * k, COLORS.purple, 'g');
  if (engineOn(r)) arrow(r.x, r.y, a.thrust.x * k, a.thrust.y * k, COLORS.orange, 'T');
  arrow(r.x, r.y, a.drag.x * k * 1.6, a.drag.y * k * 1.6, COLORS.blue, 'D');
  arrow(r.x, r.y, r.vx * 0.1, r.vy * 0.1, COLORS.green, 'v');
}

function arrow(x, y, dx, dy, color, label) {
  const len = Math.hypot(dx, dy);
  if (len < 4) return;
  const ang = Math.atan2(dy, dx);
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + dx, y + dy);
  ctx.lineTo(x + dx - Math.cos(ang - 0.45) * 7, y + dy - Math.sin(ang - 0.45) * 7);
  ctx.lineTo(x + dx - Math.cos(ang + 0.45) * 7, y + dy - Math.sin(ang + 0.45) * 7);
  ctx.fill();
  ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(label, x + dx + Math.cos(ang) * 9, y + dy + Math.sin(ang) * 9 + 3);
}

// ---------------------------- Mission Control ----------------------------
function drawMenu() {
  ctx.fillStyle = 'rgba(3, 5, 15, 0.84)';
  ctx.fillRect(0, 0, W, H);
  // blueprint grid
  ctx.strokeStyle = 'rgba(90, 140, 255, 0.05)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x < W; x += 24) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
  for (let y = 0; y < H; y += 24) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.blue; ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText('A E R O V A T E   ·   L A U N C H   W I N D O W', 30, 30);
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('MISSION CONTROL', 30, 58);
  ctx.fillStyle = COLORS.dim; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('Choose a mission and configure your launch vehicle', 30, 76);

  panel(W - 230, 18, 200, 58);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(`MISSIONS COMPLETE ${missionsDone()} / ${LEVELS.length}`, W - 44, 36);
  ctx.fillStyle = COLORS.gold; ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(String(totalScore()), W - 44, 64);
  ctx.textAlign = 'left'; ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('TOTAL SCORE', W - 216, 64);

  // mission cards
  const cx0 = 30, cy0 = 92, cw = 268, ch = 112, gap = 12;
  LEVELS.forEach((lv, i) => {
    const x = cx0 + (i % 2) * (cw + gap);
    const y = cy0 + Math.floor(i / 2) * (ch + gap);
    const sel = i === game.levelIndex;
    if (sel) { ctx.shadowColor = 'rgba(255, 209, 102, 0.5)'; ctx.shadowBlur = 18; }
    panel(x, y, cw, ch, sel ? 'rgba(255, 209, 102, 0.9)' : COLORS.panelEdge);
    ctx.shadowBlur = 0;
    ctx.textAlign = 'left';
    ctx.fillStyle = sel ? COLORS.gold : COLORS.dim; ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.fillText(`MISSION 0${i + 1}`, x + 14, y + 22);
    ctx.fillStyle = COLORS.text; ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(lv.name, x + 14, y + 42);
    ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
    const wind = lv.wind === 0 ? 'Calm' : `Force ${Math.round(Math.abs(lv.wind) / 10)} ${lv.wind > 0 ? 'tailwind' : 'headwind'}`;
    ctx.fillText(`Wind: ${wind}`, x + 14, y + 60);
    ctx.fillText(`Obstacles: ${lv.obstacles.length || 'none'}  ·  Pad ${lv.width * PX_TO_M} m`, x + 14, y + 74);
    ctx.fillStyle = COLORS.gold; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('★'.repeat(lv.stars) + '☆'.repeat(5 - lv.stars), x + 14, y + 96);
    ctx.textAlign = 'right'; ctx.font = 'bold 11px system-ui, sans-serif';
    if (game.best[i] > 0) { ctx.fillStyle = COLORS.green; ctx.fillText(`✓ BEST ${game.best[i]}`, x + cw - 14, y + 96); }
    else { ctx.fillStyle = COLORS.dim; ctx.fillText('NOT FLOWN', x + cw - 14, y + 96); }
    drawMissionThumb(lv, x + cw - 108, y + 12, 94, 54);
    game.buttons.push({ x, y, w: cw, h: ch, action: () => selectMission(i) });
  });

  // selected mission brief under the cards
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim; ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(`Selected: Mission 0${game.levelIndex + 1} · ${level().name}  —  ${level().brief}`, 30, 482);

  drawVehiclePanel();

  // launch pad button
  const bx = 590, by = 460, bw = 340, bh = 44;
  const pulse = 0.5 + 0.5 * Math.sin(game.time * 4);
  ctx.shadowColor = COLORS.orange; ctx.shadowBlur = 10 + pulse * 12;
  const bg = ctx.createLinearGradient(0, by, 0, by + bh);
  bg.addColorStop(0, '#ff9a5a'); bg.addColorStop(1, '#e8553a');
  ctx.fillStyle = bg; roundRect(bx, by, bw, bh, 12); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('PROCEED TO LAUNCH PAD  ▶', bx + bw / 2, by + 28);
  game.buttons.push({ x: bx, y: by, w: bw, h: bh, action: goToPad });

  ctx.fillStyle = 'rgba(154,164,196,0.75)'; ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('1–6 or arrows: mission   ·   P: propellant   ·   S: stages   ·   Enter: launch pad   ·   M: sound', W / 2, 526);
}

function drawMissionThumb(lv, x, y, w, h) {
  ctx.save();
  roundRect(x, y, w, h, 6); ctx.clip();
  ctx.fillStyle = 'rgba(20, 30, 70, 0.8)'; ctx.fillRect(x, y, w, h);
  const sx = w / W, sy = h / 540;
  ctx.fillStyle = '#2a3560'; ctx.fillRect(x, y + GROUND_Y * sy, w, h);
  for (const o of lv.obstacles) {
    ctx.fillStyle = o.kind === 'storm' ? 'rgba(255, 90, 120, 0.7)' : '#7d8bc0';
    ctx.fillRect(x + o.x * sx, y + o.y * sy, Math.max(2, o.w * sx), o.h * sy);
  }
  ctx.fillStyle = COLORS.green;
  ctx.fillRect(x + (lv.target - lv.width / 2) * sx, y + GROUND_Y * sy - 2, lv.width * sx, 3);
  ctx.fillStyle = COLORS.text; ctx.fillRect(x + LAUNCH_X * sx - 1, y + GROUND_Y * sy - 5, 2, 5);
  if (lv.wind) { // wind arrow
    ctx.strokeStyle = COLORS.blue; ctx.lineWidth = 1.2;
    const d = Math.sign(lv.wind);
    ctx.beginPath(); ctx.moveTo(x + w / 2 - 12 * d, y + 9); ctx.lineTo(x + w / 2 + 12 * d, y + 9);
    ctx.lineTo(x + w / 2 + 8 * d, y + 6); ctx.moveTo(x + w / 2 + 12 * d, y + 9); ctx.lineTo(x + w / 2 + 8 * d, y + 12); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(120,150,255,0.25)'; ctx.lineWidth = 1; roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 6); ctx.stroke();
}

function drawVehiclePanel() {
  const vx = 590, vy = 92, vw = 340, vh = 356;
  panel(vx, vy, vw, vh);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('LAUNCH VEHICLE', vx + 16, vy + 24);

  // blueprint view of the rocket
  const bx = vx + 14, by = vy + 36, bw = 84, bh = 220;
  ctx.fillStyle = 'rgba(30, 60, 140, 0.25)'; roundRect(bx, by, bw, bh, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(90, 150, 255, 0.12)'; ctx.beginPath();
  for (let gx = bx + 12; gx < bx + bw; gx += 12) { ctx.moveTo(gx + 0.5, by); ctx.lineTo(gx + 0.5, by + bh); }
  for (let gy = by + 12; gy < by + bh; gy += 12) { ctx.moveTo(bx, gy + 0.5); ctx.lineTo(bx + bw, gy + 0.5); }
  ctx.stroke();
  ctx.save();
  roundRect(bx, by, bw, bh, 8); ctx.clip();
  ctx.translate(bx + bw / 2, by + bh / 2);
  ctx.scale(3.2, 3.2);
  drawRocket(0, game.config.stages === 2 ? -5 : -6, Math.PI / 2, true, game.config.stages === 2 ? 'full' : 'single', game.config.propellant);
  ctx.restore();
  ctx.fillStyle = COLORS.dim; ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(game.config.stages === 2 ? '2-STAGE' : '1-STAGE', bx + bw / 2, by + bh - 8);

  // propellant choices
  const ox = vx + 110, ow = vw - 124;
  ctx.textAlign = 'left'; ctx.fillStyle = COLORS.dim; ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText('PROPELLANT', ox, vy + 46);
  Object.entries(PROPELLANTS).forEach(([key, p], k) => {
    const y = vy + 54 + k * 50;
    const sel = game.config.propellant === key;
    ctx.fillStyle = sel ? 'rgba(255, 209, 102, 0.10)' : 'rgba(255,255,255,0.03)';
    roundRect(ox, y, ow, 44, 8); ctx.fill();
    ctx.strokeStyle = sel ? 'rgba(255, 209, 102, 0.8)' : 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1;
    roundRect(ox + 0.5, y + 0.5, ow - 1, 43, 8); ctx.stroke();
    ctx.fillStyle = p.flame[1]; ctx.beginPath(); ctx.arc(ox + 12, y + 15, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = sel ? COLORS.text : COLORS.dim; ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(p.name, ox + 22, y + 19);
    ctx.fillStyle = COLORS.dim; ctx.font = '9.5px system-ui, sans-serif';
    ctx.fillText(p.desc, ox + 12, y + 35);
    // mini bars: thrust and burn time
    const barX = ox + ow - 58;
    [['THR', p.thrustMul / 1.4], ['BURN', p.burnMul / 1.6]].forEach(([lab, v], j) => {
      ctx.fillStyle = COLORS.dim; ctx.font = '8px system-ui, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(lab, barX - 4, y + 13 + j * 10);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(barX, y + 8 + j * 10, 48, 5);
      ctx.fillStyle = j ? COLORS.cyan : COLORS.orange; ctx.fillRect(barX, y + 8 + j * 10, 48 * v, 5);
      ctx.textAlign = 'left';
    });
    game.buttons.push({ x: ox, y, w: ow, h: 44, action: () => setPropellant(key) });
  });

  // stage toggle
  const sy = vy + 214;
  ctx.fillStyle = COLORS.dim; ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText('STAGES', ox, sy);
  [[1, 'SINGLE STAGE'], [2, 'TWO-STAGE']].forEach(([n, label], j) => {
    const x = ox + j * (ow / 2 + 2), y = sy + 8, w = ow / 2 - 2;
    const sel = game.config.stages === n;
    ctx.fillStyle = sel ? 'rgba(90, 176, 255, 0.18)' : 'rgba(255,255,255,0.03)';
    roundRect(x, y, w, 32, 8); ctx.fill();
    ctx.strokeStyle = sel ? COLORS.blue : 'rgba(255,255,255,0.08)';
    roundRect(x + 0.5, y + 0.5, w - 1, 31, 8); ctx.stroke();
    ctx.fillStyle = sel ? COLORS.text : COLORS.dim; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + 20);
    ctx.textAlign = 'left';
    game.buttons.push({ x, y, w, h: 32, action: () => setStages(n) });
  });

  // vehicle stats at 100 % load (ideal, ignoring gravity and drag)
  const st = buildStages(100, game.config);
  const burn = st.reduce((s, x) => s + x.burn, 0);
  const dv = st.reduce((s, x) => s + x.thrust * x.burn, 0) * PX_TO_M;
  const tw = st[0].thrust / PHYS.gravity;
  const y0 = vy + 272;
  ctx.fillStyle = 'rgba(255,255,255,0.03)'; roundRect(vx + 14, y0, vw - 28, 72, 8); ctx.fill();
  ctx.fillStyle = COLORS.dim; ctx.font = 'bold 9px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('VEHICLE STATS AT FULL PROPELLANT LOAD', vx + 26, y0 + 16);
  [['LIFTOFF T/W', tw.toFixed(2)], ['TOTAL BURN', `${burn.toFixed(2)} s`], ['IDEAL Δv', `${Math.round(dv)} m/s`]].forEach(([lab, val], j) => {
    const x = vx + 26 + j * 104;
    ctx.fillStyle = COLORS.dim; ctx.font = '9px system-ui, sans-serif'; ctx.fillText(lab, x, y0 + 36);
    ctx.fillStyle = COLORS.text; ctx.font = 'bold 15px ui-monospace, monospace'; ctx.fillText(val, x, y0 + 56);
  });
}

// ---------------------------- HUD ----------------------------
function drawHUD() {
  const lv = level();

  // mission card (top-left) — click to return to Mission Control
  panel(14, 12, 270, 56);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(`MISSION 0${game.levelIndex + 1}  ·  ${PROPELLANTS[game.config.propellant].short} ${game.config.stages}-STAGE`, 28, 30);
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(lv.name, 28, 49);
  ctx.fillStyle = COLORS.dim; ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(lv.brief, 28, 62);
  if (game.state === 'aim' || game.state === 'result') {
    ctx.textAlign = 'right'; ctx.fillStyle = COLORS.blue; ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.fillText('◀ MENU (Esc)', 274, 30);
    game.buttons.push({ x: 14, y: 12, w: 270, h: 56, action: openMenu });
  }

  drawWindGauge(lv.wind);

  // score card (top-right)
  panel(W - 214, 12, 200, 56);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(`MISSION BEST ${game.best[game.levelIndex]}`, W - 28, 30);
  ctx.fillStyle = COLORS.gold; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(String(totalScore()), W - 28, 54);
  const scoreW = ctx.measureText(String(totalScore())).width;
  ctx.fillStyle = COLORS.dim; ctx.font = '9px system-ui, sans-serif';
  ctx.fillText('TOTAL', W - 34 - scoreW, 54);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('ROCKETS', W - 200, 30);
  for (let i = 0; i < ATTEMPTS_PER_LEVEL; i++) drawMiniRocket(W - 194 + i * 20, 52, i < game.attempts);

  drawTelemetryGraph();
  const logBottom = drawEventLog();
  drawBottomBar();
  if (game.showVectors && game.state === 'flight') drawVectorLegend(logBottom + 8);
}

function drawWindGauge(wind) {
  const cx = W / 2;
  panel(cx - 95, 12, 190, 46);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('WIND', cx, 27);
  const force = Math.round(Math.abs(wind) / 10);
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(wind === 0 ? 'Calm' : `Force ${force} ${wind > 0 ? 'tailwind  →' : '←  headwind'}`, cx, 43);
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(cx - 80, 49, 160, 3);
  ctx.fillStyle = COLORS.blue; ctx.fillRect(cx, 49, (wind / 100) * 80, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(cx - 0.5, 47, 1, 7);
}

function drawMiniRocket(x, y, alive) {
  ctx.fillStyle = alive ? COLORS.text : 'rgba(255,255,255,0.15)';
  ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x + 4, y - 4); ctx.lineTo(x + 4, y + 2); ctx.lineTo(x - 4, y + 2); ctx.lineTo(x - 4, y - 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = alive ? COLORS.red : 'rgba(255,255,255,0.1)';
  ctx.fillRect(x - 6, y - 1, 3, 4); ctx.fillRect(x + 3, y - 1, 3, 4);
}

// Mission-control style list of flight events with their T+ times.
function drawEventLog() {
  if (!game.log.length || game.state === 'countdown') return 68;
  const x0 = 14, y0 = 76, w = 200, h = 26 + game.log.length * 14;
  panel(x0, y0, w, h);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim; ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.fillText('FLIGHT EVENTS', x0 + 12, y0 + 16);
  game.log.forEach((ev, i) => {
    const y = y0 + 31 + i * 14;
    ctx.fillStyle = COLORS.dim; ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(`T+${ev.t.toFixed(2)}`, x0 + 12, y);
    ctx.fillStyle = EVENT_COLORS[ev.type] || COLORS.text; ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText(ev.label, x0 + 66, y);
  });
  return y0 + h;
}

// Live altitude & speed chart, with flight events marked on the time axis.
function drawTelemetryGraph() {
  const data = game.telemetry;
  const x0 = W - 214, y0 = 76, w = 200, h = 92;
  panel(x0, y0, w, h);
  ctx.textAlign = 'left'; ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = COLORS.gold; ctx.fillText('● ALTITUDE', x0 + 12, y0 + 16);
  ctx.fillStyle = COLORS.cyan; ctx.fillText('● SPEED', x0 + 92, y0 + 16);
  const gx = x0 + 12, gy = y0 + 24, gw = w - 24, gh = h - 36;
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(gx, gy + (gh * i) / 3); ctx.lineTo(gx + gw, gy + (gh * i) / 3); ctx.stroke(); }
  if (data.length < 2) {
    ctx.fillStyle = COLORS.dim; ctx.textAlign = 'center';
    ctx.fillText('Telemetry appears after launch', gx + gw / 2, gy + gh / 2 + 3);
    return;
  }
  const tMax = Math.max(2, data[data.length - 1].t);
  let altMax = 100, spdMax = 100;
  for (const d of data) { altMax = Math.max(altMax, d.alt); spdMax = Math.max(spdMax, d.spd); }
  for (const ev of game.log) {
    if (ev.type === 'liftoff' || ev.t > tMax) continue;
    ctx.strokeStyle = EVENT_COLORS[ev.type] || COLORS.dim; ctx.globalAlpha = 0.45; ctx.setLineDash([2, 3]);
    const ex = gx + (ev.t / tMax) * gw;
    ctx.beginPath(); ctx.moveTo(ex, gy); ctx.lineTo(ex, gy + gh); ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  const line = (key, max, color) => {
    ctx.strokeStyle = color; ctx.lineWidth = 1.6;
    ctx.beginPath();
    data.forEach((d, i) => {
      const px = gx + (d.t / tMax) * gw, py = gy + gh - (d[key] / max) * gh;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    });
    ctx.stroke();
  };
  line('alt', altMax, COLORS.gold);
  line('spd', spdMax, COLORS.cyan);
  ctx.fillStyle = COLORS.dim; ctx.textAlign = 'right';
  ctx.fillText(`${tMax.toFixed(1)} s`, gx + gw, gy + gh + 10);
  ctx.textAlign = 'left';
  ctx.fillText(`peak ${Math.round(altMax)} m · ${Math.round(spdMax)} m/s`, gx, gy + gh + 10);
}

function drawVectorLegend(y0) {
  const x0 = 14;
  panel(x0, y0, 150, 74);
  ctx.textAlign = 'left'; ctx.font = '10px system-ui, sans-serif';
  [['T  thrust', COLORS.orange], ['g  gravity', COLORS.purple], ['D  drag (×1.6)', COLORS.blue], ['v  velocity', COLORS.green]]
    .forEach(([t, c], i) => {
      ctx.fillStyle = c; ctx.fillRect(x0 + 12, y0 + 12 + i * 15, 12, 3);
      ctx.fillStyle = COLORS.text; ctx.fillText(t, x0 + 30, y0 + 17 + i * 15);
    });
}

function drawBottomBar() {
  const y = 498;
  panel(14, y, 560, 34);
  ctx.textAlign = 'left';
  const r = game.rocket;
  if (r) {
    const alt = Math.max(0, (GROUND_Y - r.y) * PX_TO_M);
    const spd = Math.hypot(r.vx, r.vy) * PX_TO_M;
    const range = (r.x - LAUNCH_X) * PX_TO_M;
    readout(28, y + 22, 'ALT', `${alt.toFixed(0)} m`);
    readout(128, y + 22, 'SPEED', `${spd.toFixed(0)} m/s`);
    readout(248, y + 22, 'MACH', (spd / SPEED_OF_SOUND).toFixed(2));
    readout(338, y + 22, 'RANGE', `${range.toFixed(0)} m`);
    let status, color = COLORS.dim;
    if (engineOn(r)) { status = r.config.stages === 2 ? `● STAGE ${r.stage + 1} BURN` : '● ENGINE BURN'; color = COLORS.orange; }
    else if (r.coast > 0) { status = '◆ STAGING'; color = COLORS.red; }
    else status = '○ COASTING';
    ctx.fillStyle = color; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(status, 462, y + 22);
  } else {
    readout(28, y + 22, 'ANGLE', `${Math.round(game.angle)}°`);
    ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
    ctx.fillText('PROPELLANT LOAD', 112, y + 21);
    const bx = 210, bw = 170;
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(bx, y + 12, bw, 12, 6); ctx.fill();
    const pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    pg.addColorStop(0, '#5ab0ff'); pg.addColorStop(0.6, COLORS.gold); pg.addColorStop(1, COLORS.orange);
    ctx.fillStyle = pg; roundRect(bx, y + 12, Math.max(12, (game.power / 100) * bw), 12, 6); ctx.fill();
    ctx.fillStyle = COLORS.text; ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.fillText(`${Math.round(game.power)}%`, bx + bw + 10, y + 22);
    const burn = buildStages(Math.round(game.power), game.config).reduce((s, x) => s + x.burn, 0);
    ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(`burn ${burn.toFixed(2)} s`, bx + bw + 52, y + 22);
  }

  if (game.state === 'aim') {
    const b = LAUNCH_BTN;
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 4);
    ctx.shadowColor = COLORS.orange; ctx.shadowBlur = 10 + pulse * 10;
    const bg = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    bg.addColorStop(0, '#ff9a5a'); bg.addColorStop(1, '#e8553a');
    ctx.fillStyle = bg; roundRect(b.x, b.y, b.w, b.h, 10); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('LAUNCH  ▲', b.x + b.w / 2, b.y + 24);
    game.buttons.push({ ...b, action: launch });
  }
  ctx.textAlign = 'left'; ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = game.showVectors ? COLORS.green : COLORS.dim;
  ctx.fillText(`[V] vectors ${game.showVectors ? 'on' : 'off'}`, 590, 520);
  ctx.fillStyle = Sound.muted ? COLORS.dim : COLORS.green;
  ctx.fillText(`[M] sound ${Sound.muted ? 'off' : 'on'}`, 690, 520);
}

function readout(x, y, label, value) {
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif'; ctx.fillText(label, x, y);
  const lw = ctx.measureText(label).width;
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 13px ui-monospace, monospace';
  ctx.fillText(value, x + lw + 8, y);
}

function drawBanner() {
  if (game.bannerTime <= 0 || game.state !== 'aim') return;
  const a = Math.min(1, game.bannerTime / 0.4);
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.blue; ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(`M I S S I O N   0 ${game.levelIndex + 1}`, W / 2, 215);
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 42px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(90,176,255,0.6)'; ctx.shadowBlur = 20;
  ctx.fillText(level().name.toUpperCase(), W / 2, 258);
  ctx.shadowBlur = 0;
  ctx.fillStyle = COLORS.dim; ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`${level().brief}   ·   ${PROPELLANTS[game.config.propellant].name}, ${game.config.stages}-stage`, W / 2, 284);
  ctx.globalAlpha = 1;
}

function drawCountdown() {
  if (game.state !== 'countdown') return;
  const n = Math.ceil(game.countdown / (COUNTDOWN_SECONDS / 3));
  const frac = (game.countdown % (COUNTDOWN_SECONDS / 3)) / (COUNTDOWN_SECONDS / 3);
  ctx.textAlign = 'center';
  ctx.globalAlpha = 0.4 + 0.6 * frac;
  ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(W / 2, 240, 46, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke();
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 52px ui-monospace, monospace';
  ctx.fillText(`${n}`, W / 2, 258);
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLORS.dim; ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText('T  -  M I N U S', W / 2, 176);
}

function drawOverlay() {
  if (game.state === 'result') return drawMissionReport();
  const screens = {
    title: {
      title: 'AEROVATE', sub: 'LAUNCH WINDOW',
      lines: ['Build your rocket, plan the launch, fight the wind and land on the target pad.',
        'Choose propellant and staging  ·  drag in the sky to aim  ·  Space to launch'],
      cta: 'Click or press Space to open Mission Control',
    },
    victory: {
      title: 'ALL MISSIONS COMPLETE', sub: 'FLIGHT DIRECTOR IS IMPRESSED',
      lines: [`Total score ${totalScore()}  ·  try other vehicles to raise your mission bests`], cta: 'Click or press Space for Mission Control',
    },
  };
  const s = screens[game.state];
  if (!s) return;
  ctx.fillStyle = game.state === 'victory' ? 'rgba(3, 5, 15, 0.45)' : 'rgba(3, 5, 15, 0.72)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  const tg = ctx.createLinearGradient(W / 2 - 200, 0, W / 2 + 200, 0);
  tg.addColorStop(0, COLORS.gold); tg.addColorStop(1, COLORS.orange);
  ctx.fillStyle = tg; ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(255, 160, 80, 0.5)'; ctx.shadowBlur = 24;
  ctx.fillText(s.title, W / 2, 230);
  ctx.shadowBlur = 0;
  ctx.fillStyle = COLORS.blue; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(s.sub.split('').join(' '), W / 2, 262);
  ctx.fillStyle = COLORS.text; ctx.font = '15px system-ui, sans-serif';
  s.lines.forEach((l, i) => ctx.fillText(l, W / 2, 312 + i * 26));
  ctx.globalAlpha = 0.6 + 0.4 * Math.sin(game.time * 4);
  ctx.fillStyle = COLORS.green; ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(s.cta, W / 2, 312 + s.lines.length * 26 + 36);
  ctx.globalAlpha = 1;
  if (game.state === 'title') drawRocket(W / 2, 128 + Math.sin(game.time * 2) * 4, Math.PI / 2, true, 'full', 'kerolox');
}

// Card shown after each flight with the flight statistics.
function drawMissionReport() {
  const { outcome, text, points, newBest } = game.result;
  const good = outcome === 'hit';
  const x0 = W / 2 - 220, y0 = 150, w = 440, h = 182;
  panel(x0, y0, w, h, good ? 'rgba(125,255,176,0.45)' : 'rgba(255,138,76,0.45)');
  ctx.textAlign = 'center';
  ctx.fillStyle = good ? COLORS.green : COLORS.orange;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(good ? `TOUCHDOWN  +${points}` : outcome === 'crash' ? 'VEHICLE LOST' : outcome === 'lost' ? 'SIGNAL LOST' : 'OFF TARGET', W / 2, y0 + 36);
  if (newBest) {
    ctx.fillStyle = COLORS.gold; ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillText('★ NEW MISSION BEST ★', W / 2, y0 + 14);
  }
  ctx.fillStyle = COLORS.text; ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(text, W / 2, y0 + 58);
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(`${PROPELLANTS[game.config.propellant].name}  ·  ${game.config.stages}-stage  ·  ${Math.round(game.angle)}° at ${Math.round(game.power)}% load`, W / 2, y0 + 76);
  const st = game.stats;
  const cells = [['MAX ALTITUDE', `${Math.round(st.maxAlt)} m`], ['TOP SPEED', `${Math.round(st.maxSpd)} m/s`],
    ['FLIGHT TIME', `${st.time.toFixed(1)} s`], ['RANGE', `${Math.round(st.range)} m`]];
  cells.forEach(([label, val], i) => {
    const cx = x0 + 60 + i * 107;
    ctx.fillStyle = COLORS.dim; ctx.font = '9px system-ui, sans-serif'; ctx.fillText(label, cx, y0 + 104);
    ctx.fillStyle = COLORS.text; ctx.font = 'bold 15px ui-monospace, monospace'; ctx.fillText(val, cx, y0 + 124);
  });
  ctx.fillStyle = COLORS.dim; ctx.font = '12px system-ui, sans-serif';
  let next;
  if (good) next = missionsDone() === LEVELS.length && !game.victoryShown ? 'Space: mission summary'
    : game.levelIndex < LEVELS.length - 1 ? 'Space: next mission' : 'Space: Mission Control';
  else next = game.attempts > 0 ? `Space: try again (${game.attempts} rocket${game.attempts > 1 ? 's' : ''} left)` : 'Out of rockets · Space: retry with a fresh set';
  ctx.fillText(`${next}   ·   Esc: Mission Control`, W / 2, y0 + 160);
}

// ---------------------------- helpers ----------------------------
function panel(x, y, w, h, edge = COLORS.panelEdge) {
  ctx.fillStyle = COLORS.panel; roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 1; roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 10); ctx.stroke();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function polyline(pts) {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) ctx.lineTo(p.x, p.y);
  ctx.stroke();
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// ======================================================================
// Main loop: fixed physics timestep, rendering every animation frame
// ======================================================================
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); // cap after a tab switch
  last = now;
  game.time += dt;
  if (game.state === 'aim') handleAimInput(dt);
  if (game.state === 'flight') {
    acc += dt;
    while (acc >= PHYS.dt && game.state === 'flight') { updateFlight(); acc -= PHYS.dt; }
  } else acc = 0;
  updateEffects(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
