// game.js — game states, input, scoring and drawing for Aerovate: Launch Window.
// Physics lives in physics.js; level layouts live in levels.js.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;   // 960
const H = canvas.height;  // 540
const PX_TO_M = 2;        // shown on the HUD: 1 px = 2 m
const ATTEMPTS_PER_LEVEL = 3;
const PREVIEW_SECONDS = 0.35; // how much of the path the aiming guide reveals

// ---------- Game state ----------
// state: 'title' | 'aim' | 'flight' | 'result' | 'gameover' | 'victory'
const game = {
  state: 'title',
  levelIndex: 0,
  attempts: ATTEMPTS_PER_LEVEL,
  score: 0,
  angle: 50,
  power: 60,
  rocket: null,
  trail: [],
  particles: [],
  result: null,          // { outcome, text, points }
  best: loadBest(),
};

const stars = Array.from({ length: 90 }, () => ({
  x: Math.random() * W,
  y: Math.random() * (GROUND_Y - 40),
  r: Math.random() * 1.4 + 0.3,
  tw: Math.random() * Math.PI * 2,
}));

function level() {
  return LEVELS[game.levelIndex];
}

// ---------- Saving the best score (wrapped: storage can be unavailable) ----------
function loadBest() {
  try { return Number(localStorage.getItem('aerovate-best')) || 0; } catch { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem('aerovate-best', String(v)); } catch { /* ignore */ }
}

// ---------- Input ----------
const held = new Set();

window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  held.add(e.code);
  if (e.repeat) return;

  if (e.code === 'KeyR') return restartGame();
  if (e.code === 'Space' || e.code === 'Enter') onAction();
});
window.addEventListener('keyup', e => held.delete(e.code));
canvas.addEventListener('click', () => { if (game.state !== 'aim') onAction(); });

// Space / Enter does whatever makes sense for the current screen.
function onAction() {
  switch (game.state) {
    case 'title': game.state = 'aim'; break;
    case 'aim': launch(); break;
    case 'result': afterResult(); break;
    case 'gameover':
    case 'victory': restartGame(); break;
  }
}

// Holding arrow keys changes angle/power smoothly while aiming.
function handleAimInput(dt) {
  const rate = held.has('ShiftLeft') || held.has('ShiftRight') ? 8 : 30; // Shift = fine control
  if (held.has('ArrowLeft')) game.angle += rate * dt;   // tilt back towards vertical
  if (held.has('ArrowRight')) game.angle -= rate * dt;  // tilt down towards horizon
  if (held.has('ArrowUp')) game.power += rate * dt;
  if (held.has('ArrowDown')) game.power -= rate * dt;
  game.angle = clamp(game.angle, PHYS.minAngle, PHYS.maxAngle);
  game.power = clamp(game.power, 20, 100);
}

// ---------- Flow ----------
function restartGame() {
  game.levelIndex = 0;
  game.attempts = ATTEMPTS_PER_LEVEL;
  game.score = 0;
  game.rocket = null;
  game.trail = [];
  game.particles = [];
  game.state = 'aim';
}

function launch() {
  game.rocket = createRocket(LAUNCH_X, GROUND_Y, Math.round(game.angle), Math.round(game.power));
  game.trail = [];
  game.state = 'flight';
}

function endFlight(outcome, r) {
  const lv = level();
  const missBy = Math.abs(r.x - lv.target);
  let points = 0;
  let text;

  if (outcome === 'hit') {
    // Accuracy: 1.0 at the pad centre, 0.0 at its edge.
    const accuracy = 1 - missBy / (lv.width / 2);
    const firstTryBonus = game.attempts === ATTEMPTS_PER_LEVEL ? 25 : 0;
    points = Math.round(50 + 50 * accuracy) + firstTryBonus;
    game.score += points;
    text = `Touchdown! ${Math.round(accuracy * 100)}% accuracy` +
      (firstTryBonus ? '  +25 first-try bonus' : '');
    burst(r.x, GROUND_Y, '#7dffb0', 30);
  } else {
    game.attempts -= 1;
    if (outcome === 'crash') text = 'Collision! Vehicle lost.';
    else if (outcome === 'lost') text = 'Out of range. Telemetry lost.';
    else text = `Missed the pad by ${Math.round(missBy * PX_TO_M)} m ` +
      (r.x < lv.target ? '(short)' : '(long)');
    burst(r.x, Math.min(r.y, GROUND_Y), '#ff8a4c', 45);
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
    game.attempts = ATTEMPTS_PER_LEVEL;
    game.trail = [];
    game.state = 'aim';
  } else if (game.attempts <= 0) {
    finish('gameover');
  } else {
    game.state = 'aim'; // keep the old trail visible so the player can correct
  }
}

function finish(state) {
  if (game.score > game.best) { game.best = game.score; saveBest(game.best); }
  game.state = state;
}

// ---------- Update ----------
function updateFlight() {
  const r = game.rocket;
  const lv = level();
  stepRocket(r, lv.wind);

  if (r.fuel > 0 && Math.random() < 0.8) exhaust(r);
  if (game.trail.length === 0 || r.t - game.trail[game.trail.length - 1].t > 0.03) {
    game.trail.push({ x: r.x, y: r.y, t: r.t });
  }

  if (hitsObstacle(r.x, r.y, lv.obstacles)) return endFlight('crash', r);
  if (r.x < -50 || r.x > W + 50) return endFlight('lost', r);
  if (r.y >= GROUND_Y && r.vy > 0) {
    r.y = GROUND_Y;
    const onPad = Math.abs(r.x - lv.target) <= lv.width / 2;
    return endFlight(onPad ? 'hit' : 'miss', r);
  }
}

function updateParticles(dt) {
  for (const p of game.particles) {
    p.vy += 120 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  game.particles = game.particles.filter(p => p.life > 0);
}

// ---------- Particles ----------
function exhaust(r) {
  const back = r.heading + Math.PI + (Math.random() - 0.5) * 0.5;
  game.particles.push({
    x: r.x - Math.cos(r.heading) * 10, y: r.y + Math.sin(r.heading) * 10,
    vx: Math.cos(back) * 120, vy: -Math.sin(back) * 120,
    life: 0.35, max: 0.35, color: Math.random() < 0.5 ? '#ffd166' : '#ff8a4c', size: 3,
  });
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 60 + Math.random() * 180;
    game.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80,
      life: 0.9, max: 0.9, color, size: 2 + Math.random() * 2,
    });
  }
}

// ---------- Drawing ----------
function draw(time) {
  drawSky(time);
  drawGround();
  drawObstacles();
  drawPads();
  if (game.state === 'aim') drawPreview();
  drawTrail();
  drawParticles();
  if (game.rocket) drawRocket(game.rocket.x, game.rocket.y, game.rocket.heading, game.rocket.fuel > 0);
  else if (game.state === 'aim' || game.state === 'title') {
    drawRocket(LAUNCH_X, GROUND_Y - 5, (game.angle * Math.PI) / 180, false);
  }
  drawHUD();
  drawOverlay();
}

function drawSky(time) {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, '#050816');
  g.addColorStop(1, '#1b2a55');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (const s of stars) {
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time / 600 + s.tw);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGround() {
  ctx.fillStyle = '#1a1f2e';
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  ctx.fillStyle = '#2c3550';
  ctx.fillRect(0, GROUND_Y, W, 3);
  // distance ticks every 100 px (= 200 m)
  ctx.fillStyle = '#56607d';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let x = LAUNCH_X + 100; x < W; x += 100) {
    ctx.fillRect(x, GROUND_Y + 3, 1, 6);
    ctx.fillText(`${(x - LAUNCH_X) * PX_TO_M} m`, x, GROUND_Y + 22);
  }
}

function drawObstacles() {
  for (const o of level().obstacles) {
    if (o.kind === 'storm') {
      ctx.fillStyle = 'rgba(255, 70, 90, 0.18)';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = 'rgba(255, 90, 110, 0.8)';
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(o.x, o.y, o.w, o.h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#ff8090';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NO-FLY', o.x + o.w / 2, o.y + o.h / 2 + 4);
    } else {
      ctx.fillStyle = '#3a4466';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = '#59658f';
      ctx.lineWidth = 1;
      for (let y = o.y + 12; y < o.y + o.h; y += 14) { // lattice lines
        ctx.beginPath(); ctx.moveTo(o.x, y); ctx.lineTo(o.x + o.w, y); ctx.stroke();
      }
      ctx.fillStyle = '#ff4d5e'; // warning beacon
      ctx.fillRect(o.x + o.w / 2 - 3, o.y - 6, 6, 6);
    }
  }
}

function drawPads() {
  // launch pad
  ctx.fillStyle = '#8892b0';
  ctx.fillRect(LAUNCH_X - 22, GROUND_Y - 4, 44, 4);
  // landing pad
  const lv = level();
  const left = lv.target - lv.width / 2;
  ctx.fillStyle = 'rgba(125, 255, 176, 0.25)';
  ctx.fillRect(left, GROUND_Y - 30, lv.width, 30);
  ctx.fillStyle = '#7dffb0';
  ctx.fillRect(left, GROUND_Y - 4, lv.width, 4);
  ctx.fillRect(lv.target - 1, GROUND_Y - 12, 2, 12); // centre mark
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TARGET', lv.target, GROUND_Y - 36);
}

function drawPreview() {
  // Simulate the start of the flight with the real physics and show it as dots.
  const r = createRocket(LAUNCH_X, GROUND_Y, Math.round(game.angle), Math.round(game.power));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  let i = 0;
  while (r.t < PREVIEW_SECONDS) {
    stepRocket(r, level().wind);
    if (i++ % 4 === 0) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawTrail() {
  if (game.trail.length < 2) return;
  ctx.strokeStyle = game.rocket ? 'rgba(255, 209, 102, 0.8)' : 'rgba(255, 209, 102, 0.3)';
  ctx.lineWidth = 2;
  ctx.setLineDash(game.rocket ? [] : [4, 6]);
  ctx.beginPath();
  ctx.moveTo(game.trail[0].x, game.trail[0].y);
  for (const p of game.trail) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawParticles() {
  for (const p of game.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

function drawRocket(x, y, heading, burning) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-heading); // canvas rotates clockwise; our heading is counter-clockwise
  if (burning) {
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(-10, -3); ctx.lineTo(-20 - Math.random() * 8, 0); ctx.lineTo(-10, 3);
    ctx.fill();
  }
  ctx.fillStyle = '#e8ecf5';           // body
  ctx.fillRect(-10, -3.5, 16, 7);
  ctx.fillStyle = '#ff5d73';           // nose cone
  ctx.beginPath();
  ctx.moveTo(6, -3.5); ctx.lineTo(13, 0); ctx.lineTo(6, 3.5);
  ctx.fill();
  ctx.fillStyle = '#5ab0ff';           // fins
  ctx.beginPath();
  ctx.moveTo(-10, -3.5); ctx.lineTo(-14, -8); ctx.lineTo(-6, -3.5);
  ctx.moveTo(-10, 3.5); ctx.lineTo(-14, 8); ctx.lineTo(-6, 3.5);
  ctx.fill();
  ctx.restore();
}

function drawHUD() {
  const lv = level();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8ecf5';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`Level ${game.levelIndex + 1}/${LEVELS.length}: ${lv.name}`, 20, 30);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#aab3cf';
  ctx.fillText(lv.brief, 20, 50);

  // right side: score / attempts / best
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8ecf5';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`Score ${game.score}`, W - 20, 30);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#aab3cf';
  ctx.fillText(`Rockets ${'▲'.repeat(game.attempts)}${'△'.repeat(ATTEMPTS_PER_LEVEL - game.attempts)}   Best ${game.best}`, W - 20, 50);

  drawWind(lv.wind);

  // bottom-left panel: angle & power, or live telemetry in flight
  ctx.textAlign = 'left';
  const y0 = H - 24;
  if (game.rocket) {
    const r = game.rocket;
    const alt = Math.max(0, (GROUND_Y - r.y) * PX_TO_M);
    const speed = Math.hypot(r.vx, r.vy) * PX_TO_M;
    const range = (r.x - LAUNCH_X) * PX_TO_M;
    ctx.fillStyle = '#e8ecf5';
    ctx.font = '13px ui-monospace, monospace';
    ctx.fillText(`ALT ${alt.toFixed(0).padStart(4)} m   SPD ${speed.toFixed(0).padStart(4)} m/s   ` +
      `RANGE ${range.toFixed(0).padStart(4)} m   ENGINE ${r.fuel > 0 ? 'BURN' : 'OFF'}`, 20, y0);
  } else {
    ctx.fillStyle = '#e8ecf5';
    ctx.font = '13px ui-monospace, monospace';
    ctx.fillText(`ANGLE ${Math.round(game.angle)}°`, 20, y0);
    ctx.fillText('POWER', 130, y0);
    ctx.strokeStyle = '#56607d';
    ctx.strokeRect(185, y0 - 11, 120, 12);
    ctx.fillStyle = game.power > 85 ? '#ff8a4c' : '#ffd166';
    ctx.fillRect(186, y0 - 10, (game.power / 100) * 118, 10);
    ctx.fillStyle = '#e8ecf5';
    ctx.fillText(`${Math.round(game.power)}%`, 315, y0);
  }
}

function drawWind(wind) {
  const cx = W / 2;
  ctx.textAlign = 'center';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#aab3cf';
  if (wind === 0) { ctx.fillText('WIND  calm', cx, 30); return; }
  const dir = Math.sign(wind);
  const len = 20 + Math.abs(wind) * 0.6;
  ctx.fillText(`WIND  force ${Math.round(Math.abs(wind) / 10)} ${dir > 0 ? 'tailwind' : 'headwind'}`, cx, 30);
  ctx.strokeStyle = '#5ab0ff';
  ctx.fillStyle = '#5ab0ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - (dir * len) / 2, 42); ctx.lineTo(cx + (dir * len) / 2, 42);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + (dir * len) / 2, 42);
  ctx.lineTo(cx + (dir * len) / 2 - dir * 8, 37);
  ctx.lineTo(cx + (dir * len) / 2 - dir * 8, 47);
  ctx.fill();
}

function drawOverlay() {
  const panels = {
    title: ['AEROVATE: LAUNCH WINDOW',
      'Set your launch angle and engine power, then land the rocket on the target pad.',
      '← → angle   ↑ ↓ power   Shift = fine   Space = launch   R = restart',
      'Press Space to begin'],
    gameover: ['MISSION FAILED', `Out of rockets on level ${game.levelIndex + 1}.`,
      `Final score ${game.score}   Best ${game.best}`, 'Press Space or R to try again'],
    victory: ['ALL MISSIONS COMPLETE', 'Every rocket delivered. Flight director is impressed.',
      `Final score ${game.score}   Best ${game.best}`, 'Press Space or R to fly again'],
  };

  if (game.state === 'result') {
    const good = game.result.outcome === 'hit';
    ctx.fillStyle = 'rgba(5, 8, 22, 0.75)';
    ctx.fillRect(W / 2 - 230, 80, 460, 70);
    ctx.textAlign = 'center';
    ctx.fillStyle = good ? '#7dffb0' : '#ff8a4c';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(good ? `+${game.result.points} points` : 'Attempt lost', W / 2, 108);
    ctx.fillStyle = '#e8ecf5';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`${game.result.text}   ·   Space to continue`, W / 2, 132);
    return;
  }

  const p = panels[game.state];
  if (!p) return;
  ctx.fillStyle = 'rgba(5, 8, 22, 0.82)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(p[0], W / 2, H / 2 - 50);
  ctx.fillStyle = '#e8ecf5';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(p[1], W / 2, H / 2 - 10);
  ctx.fillStyle = '#aab3cf';
  ctx.fillText(p[2], W / 2, H / 2 + 20);
  ctx.fillStyle = '#7dffb0';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(p[3], W / 2, H / 2 + 65);
}

// ---------- Main loop (fixed physics timestep) ----------
let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); // cap to avoid huge jumps after tab switch
  last = now;

  if (game.state === 'aim') handleAimInput(dt);
  if (game.state === 'flight') {
    acc += dt;
    while (acc >= PHYS.dt && game.state === 'flight') {
      updateFlight();
      acc -= PHYS.dt;
    }
  } else {
    acc = 0;
  }
  updateParticles(dt);
  draw(now);
  requestAnimationFrame(frame);
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

requestAnimationFrame(frame);
