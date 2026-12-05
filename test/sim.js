// test/sim.js — checks every mission can be won with EVERY vehicle setup
// (each propellant, single- and two-stage), using the same physics as the game.
// Run with:  node test/sim.js
const { createRocket, stepRocket, PHYS, PROPELLANTS } = require('../physics.js');
const { GROUND_Y, LAUNCH_X, LEVELS, hitsObstacle } = require('../levels.js');

// Returns 'hit' | 'miss' | 'crash' | 'lost' for one launch.
function fly(level, angle, power, config) {
  const r = createRocket(LAUNCH_X, GROUND_Y, angle, power, config);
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

const configs = [];
for (const propellant of Object.keys(PROPELLANTS))
  for (const stages of [1, 2]) configs.push({ propellant, stages });

let ok = true;
const header = 'Mission'.padEnd(16) + configs.map(c => `${PROPELLANTS[c.propellant].short}-${c.stages}`.padStart(12)).join('');
console.log(header);
LEVELS.forEach((lv, i) => {
  let row = `${i + 1} ${lv.name}`.padEnd(16);
  for (const cfg of configs) {
    let wins = 0, example = '';
    for (let a = PHYS.minAngle; a <= PHYS.maxAngle; a++)
      for (let p = 20; p <= 100; p++)
        if (fly(lv, a, p, cfg) === 'hit') { wins++; if (!example) example = `${a}/${p}`; }
    if (!wins) ok = false;
    row += String(wins).padStart(12);
  }
  console.log(row);
});
console.log('(numbers = winning angle/power settings for that mission and vehicle)');
console.log(ok ? 'PASS: every mission is winnable with every vehicle setup' : 'FAIL: some mission/vehicle pair cannot be won');
process.exit(ok ? 0 : 1);
