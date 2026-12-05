// test/sim.js — checks every level can be won, using the same physics as the game.
// Run with:  node test/sim.js
const { createRocket, stepRocket, PHYS } = require('../physics.js');
const { GROUND_Y, LAUNCH_X, LEVELS, hitsObstacle } = require('../levels.js');

// Returns 'hit' | 'miss' | 'crash' | 'lost' for one launch.
function fly(level, angle, power) {
  const r = createRocket(LAUNCH_X, GROUND_Y, angle, power);
  while (r.t < 30) {
    stepRocket(r, level.wind);
    if (hitsObstacle(r.x, r.y, level.obstacles)) return 'crash';
    if (r.x < -50 || r.x > 1010) return 'lost';
    if (r.y >= GROUND_Y && r.vy > 0) {
      return Math.abs(r.x - level.target) <= level.width / 2 ? 'hit' : 'miss';
    }
  }
  return 'lost';
}

let ok = true;
LEVELS.forEach((lv, i) => {
  const wins = [];
  for (let a = PHYS.minAngle; a <= PHYS.maxAngle; a++)
    for (let p = 20; p <= 100; p++)
      if (fly(lv, a, p) === 'hit') wins.push(`${a}°/${p}%`);
  console.log(`Level ${i + 1} ${lv.name}: ${wins.length} winning settings` +
    (wins.length ? ` e.g. ${wins[0]}, ${wins[Math.floor(wins.length / 2)]}` : ''));
  if (!wins.length) ok = false;
});
console.log(ok ? 'PASS: every level is winnable' : 'FAIL: some level cannot be won');
process.exit(ok ? 0 : 1);
