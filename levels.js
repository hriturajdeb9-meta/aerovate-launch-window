// levels.js — level layouts for Aerovate: Launch Window.
//
// stars   : difficulty shown in Mission Control (1–5)
// target  : x position (px) of the centre of the landing pad
// width   : landing pad width (px) — smaller is harder
// wind    : horizontal wind speed in px/s (negative = headwind, blowing left)
// obstacles: rectangles the rocket must not touch.
//   kind 'tower'  is drawn as a launch tower / ridge standing on the ground
//   kind 'storm'  is drawn as a floating no-fly storm cell

const GROUND_Y = 480;
const LAUNCH_X = 90;

const LEVELS = [
  {
    name: 'First Flight', stars: 1,
    brief: 'Calm skies. Land on the green pad.',
    target: 520, width: 100, wind: 0,
    obstacles: [],
  },
  {
    name: 'Headwind', stars: 2,
    brief: 'Wind is pushing back. Aim long.',
    target: 650, width: 80, wind: -60,
    obstacles: [],
  },
  {
    name: 'The Tower', stars: 3,
    brief: 'Clear the service tower.',
    target: 700, width: 70, wind: 0,
    obstacles: [{ kind: 'tower', x: 400, y: 280, w: 40, h: 200 }],
  },
  {
    name: 'Storm Cell', stars: 3,
    brief: 'Fly under or over the storm. Tailwind!',
    target: 600, width: 60, wind: 50,
    obstacles: [{ kind: 'storm', x: 290, y: 190, w: 120, h: 150 }],
  },
  {
    name: 'Needle', stars: 4,
    brief: 'Thread the gap. Gusty headwind.',
    target: 560, width: 45, wind: -80,
    obstacles: [
      { kind: 'storm', x: 260, y: 40, w: 60, h: 240 },
      { kind: 'tower', x: 430, y: 360, w: 40, h: 120 },
    ],
  },
  {
    name: 'Ridge Line', stars: 5,
    brief: 'Two ridges and a strong tailwind.',
    target: 820, width: 60, wind: 70,
    obstacles: [
      { kind: 'tower', x: 340, y: 360, w: 50, h: 120 },
      { kind: 'tower', x: 600, y: 290, w: 40, h: 190 },
    ],
  },
];

function hitsObstacle(x, y, obstacles) {
  return obstacles.some(o => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h);
}

if (typeof module !== 'undefined') {
  module.exports = { GROUND_Y, LAUNCH_X, LEVELS, hitsObstacle };
}
