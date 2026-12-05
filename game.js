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
const ATTEMPTS_PER_LEVEL = 3;
const PREVIEW_SECONDS = 0.35;  // how much of the path the aiming guide reveals
const LAUNCH_BTN = { x: W - 158, y: 497, w: 138, h: 36 };
const COLORS = {
  text: '#e8ecf5', dim: '#9aa4c4', gold: '#ffd166', orange: '#ff8a4c',
  green: '#7dffb0', blue: '#5ab0ff', red: '#ff5d73', purple: '#c48bff',
  panel: 'rgba(8, 12, 30, 0.72)', panelEdge: 'rgba(120, 150, 255, 0.18)',
};

// ======================================================================
// Game state
// state: 'title' | 'aim' | 'flight' | 'result' | 'gameover' | 'victory'
// ======================================================================
const game = {
  state: 'title',
  levelIndex: 0,
  attempts: ATTEMPTS_PER_LEVEL,
  score: 0,
  angle: 52,
  power: 60,
  rocket: null,
  trail: [],          // current flight path
  ghosts: [],         // earlier attempts on this level
  telemetry: [],      // { t, alt, spd } samples for the live graph
  apogee: null,       // highest point of the current/last flight
  stats: null,        // max altitude, speed etc. for the mission report
  particles: [],      // flame, sparks
  smoke: [],          // exhaust smoke that drifts with the wind
  result: null,
  showVectors: true,
  best: loadBest(),
  shake: 0,
  bannerTime: 0,      // level intro banner timer
  dragging: false,
  time: 0,
};

function level() { return LEVELS[game.levelIndex]; }

function loadBest() {
  try { return Number(localStorage.getItem('aerovate-best')) || 0; } catch { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem('aerovate-best', String(v)); } catch { /* storage unavailable */ }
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

  // soft nebula clouds
  [[700, 120, 260, 'rgba(140, 80, 255, 0.10)'], [820, 200, 180, 'rgba(255, 90, 160, 0.07)'],
   [200, 90, 220, 'rgba(60, 140, 255, 0.08)']].forEach(([x, y, r, col]) => {
    const n = g.createRadialGradient(x, y, 0, x, y, r);
    n.addColorStop(0, col); n.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = n; g.fillRect(0, 0, W, H);
  });

  // ringed planet
  const px = 590, py = 125;
  const pg = g.createRadialGradient(px - 12, py - 12, 4, px, py, 34);
  pg.addColorStop(0, '#ffcf9e'); pg.addColorStop(1, '#a8573a');
  g.fillStyle = pg;
  g.beginPath(); g.arc(px, py, 30, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255, 220, 180, 0.55)'; g.lineWidth = 2.5;
  g.beginPath(); g.ellipse(px, py, 52, 11, -0.35, 0, Math.PI * 2); g.stroke();

  // mountains: far (lighter) then near (darker)
  [[ridgeFar, '#16224a'], [ridgeNear, '#101935']].forEach(([pts, col]) => {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(0, GROUND_Y);
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.lineTo(W, GROUND_Y); g.closePath(); g.fill();
  });

  // ground
  const gr = g.createLinearGradient(0, GROUND_Y, 0, H);
  gr.addColorStop(0, '#1c2440'); gr.addColorStop(1, '#0b0f1e');
  g.fillStyle = gr;
  g.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  g.fillStyle = '#3a4b85';
  g.fillRect(0, GROUND_Y, W, 2);

  // distance ticks every 100 px (= 200 m)
  g.font = '9px system-ui, sans-serif';
  g.textAlign = 'center';
  for (let x = LAUNCH_X + 100; x < W - 20; x += 100) {
    g.fillStyle = '#4c5a8c'; g.fillRect(x, GROUND_Y + 2, 1, 5);
    g.fillStyle = '#5d6a99'; g.fillText(`${(x - LAUNCH_X) * PX_TO_M} m`, x, GROUND_Y + 13);
  }

  // vignette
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
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  Sound.init();
  held.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyR') return restartGame();
  if (e.code === 'KeyV') { game.showVectors = !game.showVectors; return Sound.click(); }
  if (e.code === 'KeyM') { Sound.toggleMute(); return; }
  if (e.code === 'Space' || e.code === 'Enter') onAction();
});
window.addEventListener('keyup', e => held.delete(e.code));
window.addEventListener('blur', () => held.clear());

// Convert a pointer event into logical canvas coordinates.
function pointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
}
function inLaunchButton({ x, y }) {
  const b = LAUNCH_BTN;
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

// Drag anywhere in the sky to aim: direction from the pad sets the angle,
// distance from the pad sets the power. Release (after dragging) to launch.
let dragStart = null;
canvas.addEventListener('pointerdown', e => {
  Sound.init();
  const pos = pointerPos(e);
  if (game.state !== 'aim') return onAction();
  if (inLaunchButton(pos)) return launch();
  game.dragging = true;
  dragStart = pos;
  canvas.setPointerCapture(e.pointerId);
  aimAt(pos);
});
canvas.addEventListener('pointermove', e => {
  if (game.dragging) aimAt(pointerPos(e));
});
canvas.addEventListener('pointerup', e => {
  if (!game.dragging) return;
  game.dragging = false;
  const pos = pointerPos(e);
  const moved = Math.hypot(pos.x - dragStart.x, pos.y - dragStart.y);
  if (moved > 12) launch(); // a plain tap only aims; a drag-and-release launches
});
canvas.addEventListener('pointercancel', () => { game.dragging = false; });

function aimAt({ x, y }) {
  const dx = x - LAUNCH_X;
  const dy = GROUND_Y - y;
  game.angle = clamp((Math.atan2(dy, dx) * 180) / Math.PI, PHYS.minAngle, PHYS.maxAngle);
  game.power = clamp(20 + ((Math.hypot(dx, dy) - 40) / 320) * 80, 20, 100);
}

function onAction() {
  switch (game.state) {
    case 'title': game.state = 'aim'; game.bannerTime = 1.6; Sound.click(); break;
    case 'aim': launch(); break;
    case 'result': afterResult(); break;
    case 'gameover':
    case 'victory': restartGame(); break;
  }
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
function restartGame() {
  Object.assign(game, {
    levelIndex: 0, attempts: ATTEMPTS_PER_LEVEL, score: 0, rocket: null,
    trail: [], ghosts: [], telemetry: [], apogee: null, stats: null,
    particles: [], smoke: [], state: 'aim', bannerTime: 1.6,
  });
  Sound.engineStop();
}

function launch() {
  if (game.state !== 'aim') return;
  if (game.trail.length > 1) game.ghosts.push(game.trail);
  if (game.ghosts.length > 3) game.ghosts.shift();
  game.rocket = createRocket(LAUNCH_X, GROUND_Y, Math.round(game.angle), Math.round(game.power));
  game.trail = [];
  game.telemetry = [];
  game.apogee = null;
  game.stats = { maxAlt: 0, maxSpd: 0, time: 0, range: 0 };
  game.state = 'flight';
  game.shake = 4;
  for (let i = 0; i < 40; i++) puffSmoke(LAUNCH_X + (Math.random() - 0.5) * 30, GROUND_Y - 4, true);
  Sound.engineStart();
}

function endFlight(outcome, r) {
  const lv = level();
  const missBy = Math.abs(r.x - lv.target);
  let points = 0;
  let text;
  Sound.engineStop();
  game.stats.time = r.t;
  game.stats.range = Math.max(0, (r.x - LAUNCH_X) * PX_TO_M);

  if (outcome === 'hit') {
    const accuracy = 1 - missBy / (lv.width / 2); // 1.0 dead centre, 0.0 at the edge
    const firstTryBonus = game.attempts === ATTEMPTS_PER_LEVEL ? 25 : 0;
    points = Math.round(50 + 50 * accuracy) + firstTryBonus;
    game.score += points;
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
  game.result = { outcome, text, points };
  game.state = 'result';
}

function afterResult() {
  const { outcome } = game.result;
  game.rocket = null;
  if (outcome === 'hit') {
    if (game.levelIndex === LEVELS.length - 1) return finish('victory');
    game.levelIndex += 1;
    Object.assign(game, { attempts: ATTEMPTS_PER_LEVEL, trail: [], ghosts: [], telemetry: [], apogee: null, state: 'aim', bannerTime: 1.6 });
  } else if (game.attempts <= 0) {
    finish('gameover');
  } else {
    game.state = 'aim'; // last path stays visible as a ghost so the player can correct
  }
}

function finish(state) {
  if (game.score > game.best) { game.best = game.score; saveBest(game.best); }
  game.state = state;
}

// ======================================================================
// Update
// ======================================================================
function updateFlight() {
  const r = game.rocket;
  const lv = level();
  const prevVy = r.vy;
  const wasBurning = r.fuel > 0;
  stepRocket(r, lv.wind);

  if (wasBurning && r.fuel <= 0) Sound.engineStop();
  if (r.fuel > 0) { exhaust(r); if (Math.random() < 0.5) puffSmoke(r.x - Math.cos(r.heading) * 14, r.y + Math.sin(r.heading) * 14); }
  else if (Math.random() < 0.12) puffSmoke(r.x, r.y); // thin wisp after burnout

  // Apogee: vertical velocity changes from rising (vy < 0) to falling.
  if (!game.apogee && prevVy < 0 && r.vy >= 0) {
    game.apogee = { x: r.x, y: r.y, alt: (GROUND_Y - r.y) * PX_TO_M };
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

function updateEffects(dt) {
  const wind = level().wind;
  for (const p of game.particles) {
    p.vy += (p.gravity ?? 160) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
  }
  game.particles = game.particles.filter(p => p.life > 0);

  for (const s of game.smoke) {
    s.vx += (wind * 0.9 - s.vx) * 0.8 * dt; // smoke is carried by the wind
    s.vy += (-12 - s.vy) * 0.8 * dt;        // and rises slowly
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.r += s.grow * dt; s.life -= dt;
  }
  game.smoke = game.smoke.filter(s => s.life > 0);
  if (game.smoke.length > 350) game.smoke.splice(0, game.smoke.length - 350);

  // wind streaks move at the wind speed (with a gentle drift when calm)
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
function exhaust(r) {
  for (let i = 0; i < 2; i++) {
    const back = r.heading + Math.PI + (Math.random() - 0.5) * 0.45;
    const sp = 160 + Math.random() * 120;
    game.particles.push({
      x: r.x - Math.cos(r.heading) * 14, y: r.y + Math.sin(r.heading) * 14,
      vx: Math.cos(back) * sp + r.vx * 0.3, vy: -Math.sin(back) * sp + r.vy * 0.3,
      life: 0.28, max: 0.28, color: Math.random() < 0.5 ? COLORS.gold : COLORS.orange, size: 3.5, gravity: 0,
    });
  }
}

function puffSmoke(x, y, big = false) {
  game.smoke.push({
    x, y,
    vx: (Math.random() - 0.5) * (big ? 160 : 30), vy: (Math.random() - 0.5) * (big ? 40 : 20),
    r: big ? 6 + Math.random() * 6 : 3 + Math.random() * 3, grow: big ? 14 : 9,
    life: big ? 2.2 : 1.6, max: big ? 2.2 : 1.6,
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
  drawApogee();
  drawSmoke();
  drawParticles();

  const r = game.rocket;
  if (r) {
    drawRocket(r.x, r.y, r.heading, r.fuel > 0);
    if (game.showVectors && game.state === 'flight') drawForceVectors(r);
  } else if (game.state !== 'gameover' && game.state !== 'victory') {
    const a = (game.angle * Math.PI) / 180; // stand the rocket on its tail
    drawRocket(LAUNCH_X + Math.cos(a) * 14, GROUND_Y - 5 - Math.sin(a) * 14, a, false);
  }
  ctx.restore();

  drawHUD();
  drawBanner();
  drawOverlay();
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
      // pulsing storm cell with a moving dashed no-fly border
      const pulse = 0.14 + 0.06 * Math.sin(game.time * 2);
      const g = ctx.createRadialGradient(o.x + o.w / 2, o.y + o.h / 2, 5, o.x + o.w / 2, o.y + o.h / 2, Math.max(o.w, o.h) * 0.7);
      g.addColorStop(0, `rgba(255, 70, 110, ${pulse + 0.12})`); g.addColorStop(1, `rgba(255, 70, 110, ${pulse * 0.4})`);
      ctx.fillStyle = g;
      roundRect(o.x, o.y, o.w, o.h, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 110, 140, 0.85)';
      ctx.setLineDash([7, 5]); ctx.lineDashOffset = -game.time * 20; ctx.lineWidth = 1.5;
      roundRect(o.x, o.y, o.w, o.h, 10); ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      if (Math.random() < 0.02) { // occasional lightning flicker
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
      // steel lattice tower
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
  // launch gantry beside the pad
  ctx.fillStyle = '#2a3354';
  ctx.fillRect(LAUNCH_X - 36, GROUND_Y - 58, 6, 58);
  ctx.strokeStyle = '#3d4a7a'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = GROUND_Y - 58; y < GROUND_Y - 4; y += 10) { ctx.moveTo(LAUNCH_X - 36, y); ctx.lineTo(LAUNCH_X - 30, y + 10); }
  ctx.stroke();
  ctx.fillStyle = Math.sin(game.time * 3) > 0 ? '#ff3b4f' : '#5a1a22';
  ctx.beginPath(); ctx.arc(LAUNCH_X - 33, GROUND_Y - 62, 2.5, 0, Math.PI * 2); ctx.fill();
  // pad
  ctx.fillStyle = '#56628f';
  ctx.fillRect(LAUNCH_X - 24, GROUND_Y - 4, 48, 4);
  ctx.fillStyle = '#8a96c6';
  ctx.fillRect(LAUNCH_X - 24, GROUND_Y - 4, 48, 1);
}

function drawTargetPad() {
  const lv = level();
  const left = lv.target - lv.width / 2;
  // light beam
  const beam = ctx.createLinearGradient(0, GROUND_Y - 120, 0, GROUND_Y);
  beam.addColorStop(0, 'rgba(125, 255, 176, 0)'); beam.addColorStop(1, `rgba(125, 255, 176, ${0.18 + 0.06 * Math.sin(game.time * 3)})`);
  ctx.fillStyle = beam;
  ctx.fillRect(left, GROUND_Y - 120, lv.width, 120);
  // pad and chasing edge lights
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
  if (game.state === 'aim' && game.trail.length > 1) {
    ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
    ctx.setLineDash([4, 6]); ctx.lineWidth = 1.5;
    polyline(game.trail);
    ctx.setLineDash([]);
  }
}

function drawAimGuide() {
  const a = (game.angle * Math.PI) / 180;
  // angle arc
  ctx.strokeStyle = 'rgba(90, 176, 255, 0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(LAUNCH_X, GROUND_Y, 46, -a, 0); ctx.stroke();
  ctx.fillStyle = COLORS.blue; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(game.angle)}°`, LAUNCH_X + 50, GROUND_Y - 6);
  // aim line: its length shows power
  const len = 40 + (game.power / 100) * 120;
  const g = ctx.createLinearGradient(LAUNCH_X, GROUND_Y, LAUNCH_X + Math.cos(a) * len, GROUND_Y - Math.sin(a) * len);
  g.addColorStop(0, 'rgba(255, 209, 102, 0.05)'); g.addColorStop(1, game.power > 85 ? 'rgba(255,138,76,0.9)' : 'rgba(255,209,102,0.9)');
  ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(LAUNCH_X, GROUND_Y - 6); ctx.lineTo(LAUNCH_X + Math.cos(a) * len, GROUND_Y - 6 - Math.sin(a) * len); ctx.stroke();
  ctx.lineCap = 'butt';
  // trajectory preview: the first moments of the real simulated flight
  const r = createRocket(LAUNCH_X, GROUND_Y, Math.round(game.angle), Math.round(game.power));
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
  if (game.state === 'aim' || game.trail.length < 2) return;
  // glowing trail that fades towards its start
  const pts = game.trail;
  ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  for (let i = 1; i < pts.length; i++) {
    const k = i / pts.length;
    ctx.strokeStyle = `rgba(255, ${Math.round(170 + 60 * k)}, ${Math.round(80 + 40 * k)}, ${0.15 + 0.75 * k})`;
    ctx.beginPath(); ctx.moveTo(pts[i - 1].x, pts[i - 1].y); ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function drawApogee() {
  const ap = game.apogee;
  if (!ap || game.state === 'aim') return;
  ctx.strokeStyle = 'rgba(196, 139, 255, 0.5)'; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(ap.x, ap.y + 6); ctx.lineTo(ap.x, GROUND_Y); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = COLORS.purple;
  ctx.beginPath(); ctx.moveTo(ap.x, ap.y - 5); ctx.lineTo(ap.x + 5, ap.y); ctx.lineTo(ap.x, ap.y + 5); ctx.lineTo(ap.x - 5, ap.y); ctx.fill();
  ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(`APOGEE ${Math.round(ap.alt)} m`, ap.x, ap.y - 10);
}

function drawSmoke() {
  for (const s of game.smoke) {
    const a = (s.life / s.max) * 0.22;
    ctx.fillStyle = `rgba(190, 200, 225, ${a})`;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
  }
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

function drawRocket(x, y, heading, burning) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-heading); // canvas rotates clockwise; heading is counter-clockwise

  if (burning) {
    // engine glow and flickering flame
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(-16, 0, 0, -16, 0, 34);
    glow.addColorStop(0, 'rgba(255, 190, 90, 0.55)'); glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(-16, 0, 34, 0, Math.PI * 2); ctx.fill();
    const fl = 22 + Math.random() * 12;
    const fg = ctx.createLinearGradient(-14, 0, -14 - fl, 0);
    fg.addColorStop(0, '#fff6d5'); fg.addColorStop(0.35, '#ffc04d'); fg.addColorStop(1, 'rgba(255, 90, 40, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(-14, -4.5); ctx.quadraticCurveTo(-14 - fl * 0.5, -6, -14 - fl, 0); ctx.quadraticCurveTo(-14 - fl * 0.5, 6, -14, 4.5); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // fins
  ctx.fillStyle = '#d6435a';
  ctx.beginPath(); ctx.moveTo(-8, -5); ctx.lineTo(-16, -12); ctx.lineTo(-15, -5); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-8, 5); ctx.lineTo(-16, 12); ctx.lineTo(-15, 5); ctx.closePath(); ctx.fill();
  // nozzle
  ctx.fillStyle = '#5b6380';
  ctx.beginPath(); ctx.moveTo(-14, -3.5); ctx.lineTo(-17, -5); ctx.lineTo(-17, 5); ctx.lineTo(-14, 3.5); ctx.fill();
  // body with metallic shading
  const body = ctx.createLinearGradient(0, -5.5, 0, 5.5);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.5, '#d9deec'); body.addColorStop(1, '#8e97b5');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.moveTo(-14, -5.5); ctx.lineTo(8, -5.5); ctx.quadraticCurveTo(20, -3, 22, 0); ctx.quadraticCurveTo(20, 3, 8, 5.5); ctx.lineTo(-14, 5.5); ctx.closePath(); ctx.fill();
  // nose band and window
  ctx.fillStyle = '#ff5d73'; ctx.fillRect(6, -5.4, 3, 10.8);
  ctx.fillStyle = '#5ab0ff'; ctx.strokeStyle = '#2b3a66'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(-1, 0, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// Live force arrows: what is pushing the rocket right now.
function drawForceVectors(r) {
  const a = computeAccel(r, level().wind);
  const k = 0.085; // px of arrow per px/s² of acceleration
  arrow(r.x, r.y, a.gravity.x * k, a.gravity.y * k, COLORS.purple, 'g');
  if (r.fuel > 0) arrow(r.x, r.y, a.thrust.x * k, a.thrust.y * k, COLORS.orange, 'T');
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

// ---------------------------- HUD ----------------------------
function drawHUD() {
  const lv = level();

  // mission card (top-left)
  panel(14, 12, 270, 56);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(`MISSION ${game.levelIndex + 1} / ${LEVELS.length}`, 28, 30);
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(lv.name, 28, 49);
  ctx.fillStyle = COLORS.dim; ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(lv.brief, 28, 62);

  drawWindGauge(lv.wind);

  // score card (top-right)
  panel(W - 214, 12, 200, 56);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText(`BEST ${game.best}`, W - 28, 30);
  ctx.fillStyle = COLORS.gold; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(String(game.score), W - 28, 52);
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
  ctx.fillText('ROCKETS', W - 200, 30);
  for (let i = 0; i < ATTEMPTS_PER_LEVEL; i++) drawMiniRocket(W - 194 + i * 20, 52, i < game.attempts);

  drawTelemetryGraph();
  drawBottomBar();
  if (game.showVectors && game.state === 'flight') drawVectorLegend();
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
  // strength bar from the centre: left = headwind, right = tailwind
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

// Live altitude & speed chart, drawn from the telemetry samples.
function drawTelemetryGraph() {
  const data = game.telemetry;
  const x0 = W - 214, y0 = 76, w = 200, h = 92;
  panel(x0, y0, w, h);
  ctx.textAlign = 'left'; ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = COLORS.gold; ctx.fillText('● ALTITUDE', x0 + 12, y0 + 16);
  ctx.fillStyle = '#6fd3ff'; ctx.fillText('● SPEED', x0 + 92, y0 + 16);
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
  line('spd', spdMax, '#6fd3ff');
  ctx.fillStyle = COLORS.dim; ctx.textAlign = 'right';
  ctx.fillText(`${tMax.toFixed(1)} s`, gx + gw, gy + gh + 10);
  ctx.textAlign = 'left';
  ctx.fillText(`peak ${Math.round(altMax)} m`, gx, gy + gh + 10);
}

function drawVectorLegend() {
  const x0 = 14, y0 = 76;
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
    readout(138, y + 22, 'SPEED', `${spd.toFixed(0)} m/s`);
    readout(268, y + 22, 'RANGE', `${range.toFixed(0)} m`);
    readout(398, y + 22, 'T+', `${r.t.toFixed(1)} s`);
    ctx.fillStyle = r.fuel > 0 ? COLORS.orange : COLORS.dim;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(r.fuel > 0 ? '● ENGINE BURN' : '○ COASTING', 478, y + 23);
  } else {
    readout(28, y + 22, 'ANGLE', `${Math.round(game.angle)}°`);
    ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
    ctx.fillText('POWER', 138, y + 22);
    const bx = 182, bw = 200;
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(bx, y + 13, bw, 12, 6); ctx.fill();
    const pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    pg.addColorStop(0, '#5ab0ff'); pg.addColorStop(0.6, COLORS.gold); pg.addColorStop(1, COLORS.orange);
    ctx.fillStyle = pg; roundRect(bx, y + 13, Math.max(12, (game.power / 100) * bw), 12, 6); ctx.fill();
    ctx.fillStyle = COLORS.text; ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.fillText(`${Math.round(game.power)}%`, bx + bw + 10, y + 23);
    ctx.fillStyle = COLORS.dim; ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(`burn ${burnTimeFor(Math.round(game.power)).toFixed(2)} s`, bx + bw + 52, y + 23);
  }

  // launch button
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
  }
  // small status chips for the toggles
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
  ctx.fillText(`M I S S I O N   ${game.levelIndex + 1}`, W / 2, 215);
  ctx.fillStyle = COLORS.text; ctx.font = 'bold 42px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(90,176,255,0.6)'; ctx.shadowBlur = 20;
  ctx.fillText(level().name.toUpperCase(), W / 2, 258);
  ctx.shadowBlur = 0;
  ctx.fillStyle = COLORS.dim; ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(level().brief, W / 2, 284);
  ctx.globalAlpha = 1;
}

function drawOverlay() {
  if (game.state === 'result') return drawMissionReport();
  const screens = {
    title: {
      title: 'AEROVATE', sub: 'LAUNCH WINDOW',
      lines: ['Plan the launch, fight the wind, and land your rocket on the target pad.',
        'Drag in the sky to aim  ·  or ← → angle, ↑ ↓ power  ·  Space to launch'],
      cta: 'Click or press Space to begin',
    },
    gameover: {
      title: 'MISSION FAILED', sub: `OUT OF ROCKETS ON MISSION ${game.levelIndex + 1}`,
      lines: [`Final score ${game.score}   ·   Best ${game.best}`], cta: 'Click or press Space to fly again',
    },
    victory: {
      title: 'ALL MISSIONS COMPLETE', sub: 'FLIGHT DIRECTOR IS IMPRESSED',
      lines: [`Final score ${game.score}   ·   Best ${game.best}`], cta: 'Click or press Space to fly again',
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
  if (game.state === 'title') drawRocket(W / 2, 135 + Math.sin(game.time * 2) * 4, Math.PI / 2, true);
}

// Card shown after each flight with the flight statistics.
function drawMissionReport() {
  const { outcome, text, points } = game.result;
  const good = outcome === 'hit';
  const x0 = W / 2 - 210, y0 = 150, w = 420, h = 170;
  panel(x0, y0, w, h, good ? 'rgba(125,255,176,0.45)' : 'rgba(255,138,76,0.45)');
  ctx.textAlign = 'center';
  ctx.fillStyle = good ? COLORS.green : COLORS.orange;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(good ? `TOUCHDOWN  +${points}` : outcome === 'crash' ? 'VEHICLE LOST' : outcome === 'lost' ? 'SIGNAL LOST' : 'OFF TARGET', W / 2, y0 + 36);
  ctx.fillStyle = COLORS.text; ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(text, W / 2, y0 + 60);
  const st = game.stats;
  const cells = [['MAX ALTITUDE', `${Math.round(st.maxAlt)} m`], ['TOP SPEED', `${Math.round(st.maxSpd)} m/s`],
    ['FLIGHT TIME', `${st.time.toFixed(1)} s`], ['RANGE', `${Math.round(st.range)} m`]];
  cells.forEach(([label, val], i) => {
    const cx = x0 + 57 + i * 102;
    ctx.fillStyle = COLORS.dim; ctx.font = '9px system-ui, sans-serif'; ctx.fillText(label, cx, y0 + 92);
    ctx.fillStyle = COLORS.text; ctx.font = 'bold 15px ui-monospace, monospace'; ctx.fillText(val, cx, y0 + 112);
  });
  ctx.fillStyle = COLORS.dim; ctx.font = '12px system-ui, sans-serif';
  const next = good ? (game.levelIndex === LEVELS.length - 1 ? 'finish' : 'start the next mission')
    : game.attempts > 0 ? `try again (${game.attempts} rocket${game.attempts > 1 ? 's' : ''} left)` : 'continue';
  ctx.fillText(`Click or press Space to ${next}`, W / 2, y0 + 148);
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
