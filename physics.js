// physics.js — the flight model for Aerovate: Launch Window.
// Kept separate from drawing code so it can be tested on its own (see test/sim.js).
//
// Coordinates: canvas pixels, x grows to the right, y grows DOWNWARD.
// Angles (heading) are measured in radians ABOVE the horizon, so "up" is +90°.
// Time is in seconds. Velocities are px/s, accelerations px/s².

const PHYS = {
  gravity: 250,   // constant downward acceleration
  thrust: 520,    // engine acceleration while fuel remains
  dragK: 0.0006,  // quadratic drag coefficient: drag = k * |v_air|² (opposite to v_air)
  dt: 1 / 120,    // fixed physics timestep (120 updates per second)
  minAngle: 30,   // below this, thrust can't beat gravity on the pad
  maxAngle: 85,
};

// Power (20–100 %) decides how long the engine burns.
function burnTimeFor(power) {
  return 0.3 + (power / 100) * 0.9; // 0.48 s at 20 %, 1.2 s at 100 %
}

function createRocket(x, y, angleDeg, power) {
  return {
    x, y,
    vx: 0, vy: 0,
    heading: (angleDeg * Math.PI) / 180,
    fuel: burnTimeFor(power), // seconds of burn left
    t: 0,                     // time since launch
  };
}

// Advance the rocket by one timestep. `wind` is horizontal air speed in px/s
// (positive = blowing right). Wind acts THROUGH drag: the rocket feels the air
// moving past it, so drag uses velocity relative to the air.
function stepRocket(r, wind, dt = PHYS.dt) {
  let ax = 0;
  let ay = PHYS.gravity;

  // 1. Thrust along the nose direction while there is fuel.
  if (r.fuel > 0) {
    ax += Math.cos(r.heading) * PHYS.thrust;
    ay -= Math.sin(r.heading) * PHYS.thrust; // minus because y points down
    r.fuel = Math.max(0, r.fuel - dt);
  }

  // 2. Quadratic air drag, using airspeed (velocity relative to the wind).
  const airX = r.vx - wind;
  const airY = r.vy;
  const airSpeed = Math.hypot(airX, airY);
  ax -= PHYS.dragK * airSpeed * airX;
  ay -= PHYS.dragK * airSpeed * airY;

  // 3. Semi-implicit Euler integration: update velocity, then position.
  r.vx += ax * dt;
  r.vy += ay * dt;
  r.x += r.vx * dt;
  r.y += r.vy * dt;
  r.t += dt;

  // 4. While the engine burns, guidance holds the launch angle.
  //    After burnout the fins weathervane the nose into the airflow, so it
  //    points along the velocity vector (this only changes how it is drawn).
  if (r.fuel <= 0 && Math.hypot(r.vx, r.vy) > 1) {
    r.heading = Math.atan2(-r.vy, r.vx);
  }
}

// Allow `require('./physics.js')` from Node for testing; harmless in the browser.
if (typeof module !== 'undefined') {
  module.exports = { PHYS, burnTimeFor, createRocket, stepRocket };
}
