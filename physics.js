// physics.js — the flight model for Aerovate: Launch Window.
// Kept separate from drawing code so it can be tested on its own (see test/sim.js).
//
// Coordinates: canvas pixels, x grows to the right, y grows DOWNWARD.
// Angles (heading) are measured in radians ABOVE the horizon, so "up" is +90°.
// Time is in seconds. Velocities are px/s, accelerations px/s².

const PHYS = {
  gravity: 250,     // constant downward acceleration
  thrust: 520,      // baseline engine acceleration (Kerosene/LOX, first stage)
  dragK: 0.0006,    // quadratic drag coefficient: drag = k * |v_air|² (opposite to v_air)
  dt: 1 / 120,      // fixed physics timestep (120 updates per second)
  minAngle: 30,
  maxAngle: 85,
  railLength: 22,   // the rocket rides a launch rail for this many px before flying free
  sepCoast: 0.15,   // seconds of unpowered coast between stage separation and ignition
  upperStageBoost: 1.3, // the upper stage is lighter, so the same engine accelerates it harder
};

// Propellant choices. Each trades thrust (how hard it pushes) against burn
// time (how long it pushes). Total impulse stays in the same ballpark, so every
// choice is viable, but each one flies a differently shaped trajectory.
const PROPELLANTS = {
  solid: {
    name: 'Solid (APCP)', short: 'SOLID', thrustMul: 1.35, burnMul: 0.7,
    desc: 'Huge kick, short burn, heavy smoke',
    flame: ['#fff2c4', '#ffb347', 'rgba(255, 110, 40, 0)'], smoke: 1.0,
  },
  kerolox: {
    name: 'Kerosene / LOX', short: 'KEROLOX', thrustMul: 1.0, burnMul: 1.0,
    desc: 'Balanced all-rounder',
    flame: ['#fff6d5', '#ffc04d', 'rgba(255, 90, 40, 0)'], smoke: 0.5,
  },
  hydrolox: {
    name: 'Hydrogen / LOX', short: 'HYDROLOX', thrustMul: 0.8, burnMul: 1.55,
    desc: 'Gentle push, longest most efficient burn',
    flame: ['#ffffff', '#9fdcff', 'rgba(90, 160, 255, 0)'], smoke: 0.12,
  },
};

const DEFAULT_CONFIG = { propellant: 'kerolox', stages: 1 };

// Power (20–100 %) is the propellant load: it decides the total burn time.
function burnTimeFor(power) {
  return 0.3 + (power / 100) * 0.9; // 0.48 s at 20 %, 1.2 s at 100 % (baseline propellant)
}

// The burn plan: one entry per stage, each with its thrust and burn time.
// A two-stage rocket splits the propellant 60/40 between the stages; the upper
// stage is lighter, so it accelerates harder (and gets more out of its fuel).
function buildStages(power, config = DEFAULT_CONFIG) {
  const p = PROPELLANTS[config.propellant];
  const burn = burnTimeFor(power) * p.burnMul;
  const thrust = PHYS.thrust * p.thrustMul;
  if (config.stages === 2) {
    return [
      { thrust, burn: burn * 0.6 },
      { thrust: thrust * PHYS.upperStageBoost, burn: burn * 0.4 },
    ];
  }
  return [{ thrust, burn }];
}

function createRocket(x, y, angleDeg, power, config = DEFAULT_CONFIG) {
  const stages = buildStages(power, config);
  return {
    x, y,
    vx: 0, vy: 0,
    heading: (angleDeg * Math.PI) / 180,
    config,
    stages,
    stage: 0,                // index of the active stage
    fuel: stages[0].burn,    // seconds of burn left in the active stage
    coast: 0,                // > 0 while coasting between stages
    onRail: true,            // still on the launch rail
    railDist: 0,
    t: 0,                    // time since launch
    events: [],              // flight events: { type, t, x, y }
  };
}

function engineOn(r) {
  return r.fuel > 0 && r.coast <= 0;
}

// Work out every acceleration acting on the rocket right now.
// `wind` is horizontal air speed in px/s (positive = blowing right). Wind acts
// THROUGH drag: the rocket feels the air moving past it, so drag uses the
// velocity relative to the air. Returned vectors use canvas axes (y down);
// the game also draws them as live force arrows.
function computeAccel(r, wind) {
  const thrust = { x: 0, y: 0 };
  if (engineOn(r)) {
    const T = r.stages[r.stage].thrust;
    thrust.x = Math.cos(r.heading) * T;
    thrust.y = -Math.sin(r.heading) * T; // minus because y points down
  }
  const gravity = { x: 0, y: PHYS.gravity };

  const airX = r.vx - wind;
  const airY = r.vy;
  const airSpeed = Math.hypot(airX, airY);
  const drag = { x: -PHYS.dragK * airSpeed * airX, y: -PHYS.dragK * airSpeed * airY };

  return {
    thrust, gravity, drag,
    total: { x: thrust.x + gravity.x + drag.x, y: thrust.y + gravity.y + drag.y },
  };
}

function logEvent(r, type) {
  r.events.push({ type, t: r.t, x: r.x, y: r.y });
}

// Advance the rocket by one timestep.
function stepRocket(r, wind, dt = PHYS.dt) {
  if (r.t === 0) logEvent(r, 'liftoff');
  const a = computeAccel(r, wind);
  let ax = a.total.x;
  let ay = a.total.y;

  // Launch rail: until the rocket has travelled railLength, it can only move
  // along the rail (its launch angle), like a real rail-launched rocket.
  if (r.onRail) {
    const hx = Math.cos(r.heading);
    const hy = -Math.sin(r.heading);
    const along = Math.max(0, ax * hx + ay * hy);
    ax = along * hx;
    ay = along * hy;
  }

  // Engine and staging sequence.
  if (engineOn(r)) {
    r.fuel = Math.max(0, r.fuel - dt);
    if (r.fuel === 0) {
      const last = r.stage === r.stages.length - 1;
      logEvent(r, last ? 'cutoff' : 'meco');
      if (!last) { logEvent(r, 'separation'); r.coast = PHYS.sepCoast; }
    }
  } else if (r.coast > 0) {
    r.coast -= dt;
    if (r.coast <= 0) {
      r.coast = 0;
      r.stage += 1;
      r.fuel = r.stages[r.stage].burn;
      r.heading = Math.atan2(-r.vy, r.vx); // the upper stage lights up pointing prograde
      logEvent(r, 'ignition');
    }
  }

  // Semi-implicit Euler integration: update velocity, then position.
  r.vx += ax * dt;
  r.vy += ay * dt;
  r.x += r.vx * dt;
  r.y += r.vy * dt;
  r.t += dt;

  if (r.onRail) {
    r.railDist += Math.hypot(r.vx, r.vy) * dt;
    if (r.railDist >= PHYS.railLength) r.onRail = false;
  }

  // Heading: the first stage holds the launch angle while it burns. The upper
  // stage burns prograde (along its velocity), and with the engine off the
  // fins weathervane the nose into the airflow.
  const holding = engineOn(r) && r.stage === 0;
  if (!holding && Math.hypot(r.vx, r.vy) > 1) {
    r.heading = Math.atan2(-r.vy, r.vx);
  }
}

// Allow `require('./physics.js')` from Node for testing; harmless in the browser.
if (typeof module !== 'undefined') {
  module.exports = {
    PHYS, PROPELLANTS, DEFAULT_CONFIG, burnTimeFor, buildStages, createRocket, engineOn, computeAccel, stepRocket,
  };
}
