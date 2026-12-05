# Aerovate: Launch Window

**Applicant:** Hrituraj Deb
**Play it live:** https://hriturajdeb9-meta.github.io/aerovate-launch-window/
**Task:** Task 3, Build an event-themed game (theme: **Aerovate**, the two-day rocket building, simulation and launching workshop)

A browser game about rocket trajectories. On each level you choose a **launch angle** and **engine power**, launch, and try to land on the target pad. Gravity, air drag and wind all act on the rocket, and later levels add towers and no-fly storm cells you have to fly over or under.

![Title screen](screenshots/title.png)
![In flight](screenshots/flight.png)
![Storm Cell level](screenshots/level4.png)

## How the Aerovate theme shapes the game

- **Objective:** a launch-and-recovery mission. The rocket has to land on a pad, not just fly far.
- **Gameplay:** you plan the flight the way a launch team does, by choosing the launch angle and how long the engine burns. Then you watch the flight with live telemetry: altitude, speed, range and engine state.
- **Physics:** thrust, gravity, quadratic air drag and wind are all modelled (see "How it works").
- **Setting:** launch pad, service towers, ridges and storm no-fly zones.

## Controls

| Key | Action |
| --- | --- |
| `←` / `→` | Raise / lower launch angle (30°–85°) |
| `↑` / `↓` | Increase / decrease engine power (20–100%) |
| `Shift` (hold) | Fine adjustment |
| `Space` or `Enter` | Start, launch, continue |
| `R` | Restart from level 1 |

## Rules, score and progress

- 6 levels and 3 rockets per level. Run out of rockets and the mission fails.
- Landing on the pad scores **50 + up to 50 for accuracy**, measured from the centre of the pad. Landing on your first try adds **+25**.
- When you miss, the game tells you whether you were short or long and by how much, and keeps your last path on screen as a dashed line so you can adjust.
- The short dotted guide shows only the first 0.35 s of your path, so you still have to judge the rest.
- Best score is saved in the browser (localStorage).
- Restart at any time with `R`, or from the game-over and victory screens.

## Tech stack

Plain HTML5 Canvas, CSS and JavaScript. No frameworks, build step or external assets. Node.js is used only for the optional level test.

## Setup / run

You need any modern browser. Node.js 18+ is only needed for the test.

```bash
git clone https://github.com/hriturajdeb9-meta/aerovate-launch-window.git
cd aerovate-launch-window
```

Then open `index.html` in a browser by double-clicking it. You can also serve the folder:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Verification

`test/sim.js` brute-forces every angle and power setting using the **same physics code as the game**. It confirms that every level can be won and isn't impossible:

```bash
node test/sim.js
```

Expected output ends with `PASS: every level is winnable`. Levels get harder as you go: the first level has 651 winning settings, and the last one has 11.

I also played through manually and checked that launching, landing, misses, collisions, the out-of-range case, level progress, game over, victory and restart all work.

## How it works

Files:

- `physics.js`: the flight model, kept separate from drawing so it can be tested.
- `levels.js`: level layouts (target pad, pad width, wind, obstacles) and collision check.
- `game.js`: game states, input, scoring, particles and all canvas drawing.

Every physics step (120 per second, fixed timestep) adds up these accelerations:

1. **Thrust:** while fuel remains, along the rocket's nose. Engine power sets the burn time (0.48–1.2 s).
2. **Gravity:** constant, downward.
3. **Quadratic drag:** `a = −k · |v_air| · v_air`, where `v_air` is the velocity *relative to the wind*. That's why a headwind shortens your range and a tailwind stretches it.

Then velocity and position are updated with semi-implicit Euler integration. Guidance holds the launch angle while the engine burns. After burnout, the nose turns to follow the velocity vector, the way fins point a real rocket into the airflow.

The game loop uses `requestAnimationFrame` with a fixed-timestep accumulator, so the physics behaves the same on 60 Hz and 144 Hz screens.

## Known limitations

- Keyboard only. There are no touch controls yet, so it can't be played on phones.
- The physics is simplified 2D: constant gravity, no mass loss as fuel burns, no lift, and wind is constant (no gusts).
- Units shown on the HUD (1 px = 2 m) are for feel, not real-world accuracy.
- Collision is checked at the rocket's centre point, not its full outline.
- No sound.

## Ideas for next steps

Touch controls, in-flight fin steering with limited fuel, mass that drops as fuel burns (rocket equation), randomised wind gusts, sound effects.

## Credits

- All code and graphics are original and drawn with the Canvas API. No external assets, libraries or fonts.
- Developed with help from Claude (an AI assistant) for code structure and physics tuning.
