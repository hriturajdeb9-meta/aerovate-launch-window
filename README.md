# Aerovate: Launch Window

**A physics-based rocket trajectory game that runs in your browser.**
Choose a launch angle and engine power, read the wind, clear obstacles and land the rocket on the target pad. Live force vectors and flight telemetry show the physics as it happens.

**▶ Play it live:** https://hriturajdeb9-meta.github.io/aerovate-launch-window/
**Author:** Hrituraj Deb

![Gameplay demo: aiming by drag, a landing on Mission 1, then a flight under the storm on Mission 4](screenshots/demo.gif)

<sub>Demo: drag to aim and launch on Mission 1, then a flight under the storm cell on Mission 4. The recording skips ahead from Mission 1 to Mission 4.</sub>

![Title screen](screenshots/title.png)

## The game

Every mission works the same way. Your rocket sits on the launch pad with a target pad somewhere downrange. You set **two numbers**:

- **Launch angle** (30°–85°): the direction the rocket flies while its engine burns.
- **Engine power** (20–100%): how long the engine burns. More power means more speed, height and distance.

Then you launch and watch. Thrust pushes the rocket, gravity pulls it back down and air drag slows it. **Wind** helps or works against you, depending on which way it blows. Land on the green pad to score. Miss, and your path stays on screen as a dashed ghost so you can see how far off you were and correct.

There are **six missions**, each harder than the last, and you have **3 rockets per mission**:

| # | Mission | Challenge |
|---|---------|-----------|
| 1 | First Flight | Calm air, wide pad. Learn the controls. |
| 2 | Headwind | The wind pushes back, so you need more power. |
| 3 | The Tower | A tall service tower stands in the way. |
| 4 | Storm Cell | A floating no-fly zone. Go under it or over it, with a tailwind. |
| 5 | Needle | Thread the gap between a storm and a tower, into a headwind. |
| 6 | Ridge Line | Two ridges, a strong tailwind and a narrow pad. |

![In flight with live force vectors](screenshots/flight.png)

## Theme: inspired by Aerovate

The game is built around **Aerovate**, a two-day rocket building, simulation and launching workshop. Its theme shapes every part of the game:

- **Objective:** a launch-and-recovery mission. The rocket has to come down on a pad, not just fly far, so you have to plan the whole trajectory.
- **Gameplay:** you plan the flight the way a launch team does, by choosing the launch angle and the engine burn, checking the wind, and adjusting after each flight.
- **Simulation:** the flight is a real (simplified) physics simulation of thrust, gravity, drag and wind. The force vectors and telemetry graph show it, the way a simulation session would.
- **Setting:** a night-time launch site with a gantry, service towers, ridges and storm no-fly zones.

## Features

**Flight visualisation**
- **Live force vectors** on the rocket: thrust (T), gravity (g), drag (D) and velocity (v). They change size and direction as the flight goes on. Press `V` to toggle them.
- **Live telemetry graph** plotting altitude and speed against time.
- **Apogee marker** at the highest point of every flight.
- **Mission report** after each flight: max altitude, top speed, flight time, range and landing accuracy.
- **Ghost trails** of your earlier attempts on the same mission.
- **Aim guide**: the angle arc, a power-length aim line and a short dotted preview of the start of the path. The preview comes from the same physics as the real flight, but shows only the first moments, so you still have to judge the rest.

**Look and feel**
- Sharp graphics on high-DPI and Retina screens.
- Night sky with twinkling stars, shooting stars, nebula glow, a ringed planet and layered mountains.
- Glowing engine flame, exhaust sparks, and smoke that drifts with the wind.
- Wind streaks across the sky that show wind direction and strength.
- Blinking tower beacons, chasing landing-pad lights, pulsing storm cells with lightning.
- Screen shake on launch and impact, mission intro banners, and fireworks when you finish.
- Synthesised sound for the engine rumble, landing chime and explosion, made with the Web Audio API (no audio files). Press `M` to mute.

**Controls**
- **Mouse / touch:** drag anywhere in the sky to aim. The direction from the pad sets the angle and the distance sets the power. Release to launch, or tap **LAUNCH**. Touch uses the same pointer events. It was tested in a phone emulator held sideways, where the game scales to fit the screen.
- **Keyboard:** arrow keys or WASD. Holding a key speeds up the change, and holding Shift slows it for fine adjustment.

![Mission report](screenshots/report.png)

## Controls

| Input | Action |
| --- | --- |
| Drag in the sky, then release | Aim and launch |
| `←` `→` or `A` `D` | Raise / lower the launch angle |
| `↑` `↓` or `W` `S` | More / less engine power |
| `Shift` (hold) | Fine adjustment |
| `Space` / `Enter` / LAUNCH button | Launch, continue |
| `V` | Show / hide force vectors |
| `M` | Sound on / off |
| `R` | Restart from mission 1 |

## Scoring

- Landing on the pad scores **50 points, plus up to 50 more for accuracy**. A landing dead centre earns all 100.
- Landing on your **first try** adds a **+25 bonus**.
- If you run out of rockets on a mission, the run ends. Your best score is saved in the browser.

## How the physics works

All the flight physics is in [`physics.js`](physics.js). On every step, 120 times a second, the game adds up three accelerations:

1. **Thrust** pushes along the rocket's nose while there is fuel. Engine power sets the burn time, 0.48–1.2 s.
2. **Gravity** pulls straight down with a constant strength.
3. **Air drag** grows with the square of airspeed: `a = −k · |v_air| · v_air`. `v_air` is the velocity **relative to the wind**. That is how wind enters the model, and why a headwind shortens the flight and a tailwind stretches it.

Velocity and position are then updated with **semi-implicit Euler integration**. While the engine burns, guidance holds the launch angle. After burnout, the nose turns into the airflow and follows the velocity vector, the way fins keep a real rocket pointed forward.

The game loop runs physics on a **fixed timestep**, separate from the screen's frame rate. That keeps flights identical on 60 Hz and 144 Hz displays.

![Storm Cell mission](screenshots/storm.png)

## Project structure

```
index.html      page and controls bar
style.css       page layout
physics.js      flight model (thrust, gravity, drag, wind), no drawing code
levels.js       the six missions and the collision check
audio.js        synthesised sound effects (Web Audio API)
game.js         game states, input, scoring, particles and all rendering
test/sim.js     automated check that every mission can be won
screenshots/    images used in this README
```

## Prerequisites

- A modern web browser (Chrome, Edge, Firefox or Safari).
- Optional: Python 3, to serve the folder locally instead of opening the file.
- Optional: Node.js 18+, only for running the automated test.

**Dependencies:** none. There are no npm packages, libraries, CDNs, build step or external assets, so there is nothing to install.

## Run it locally

```bash
git clone https://github.com/hriturajdeb9-meta/aerovate-launch-window.git
cd aerovate-launch-window
```

Open `index.html` in your browser, or serve the folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Verification

**1. Automated level test.** `test/sim.js` tries every angle and power setting on every mission, using the **same physics code as the game**. It confirms that each mission can be won and that difficulty rises from mission to mission:

```bash
node test/sim.js
```

Expected output:

```
Level 1 First Flight: 651 winning settings e.g. 30°/90%, 54°/62%
Level 2 Headwind: 350 winning settings e.g. 33°/99%, 50°/87%
Level 3 The Tower: 55 winning settings e.g. 61°/90%, 64°/96%
Level 4 Storm Cell: 206 winning settings e.g. 31°/98%, 45°/71%
Level 5 Needle: 33 winning settings e.g. 58°/79%, 62°/85%
Level 6 Ridge Line: 11 winning settings e.g. 60°/98%, 63°/98%
PASS: every level is winnable
```

**2. Browser playthrough.** The game was run in Chrome from a clean clone of this repository, with no console errors. These were checked:
- the title screen, mission banner, and aiming by mouse drag, keyboard and the LAUNCH button
- a landing on the pad with the mission report, a miss with the ghost trail and rocket count, and a collision with an obstacle
- moving to the next mission, game over after 3 misses, the victory screen, and restart with `R`
- the `V` vector toggle and `M` sound toggle
- tap and drag in a phone emulator (landscape), where the whole game fits on screen

**3. Check it yourself in under a minute:**
1. Open the live link (or `index.html`) and press Space.
2. Use the arrow keys to set **54°** and **62%** (hold Shift for fine steps), then press Space. The rocket should land on the pad and the mission report should appear.
3. Press Space for Mission 2, then press `R`. The game should restart at Mission 1 with the score reset.

## Tech stack

Plain **HTML5 Canvas, CSS and JavaScript**, with the **Web Audio API** for sound. There are no frameworks, libraries or external assets. It is hosted on **GitHub Pages**.

## Known limitations

- The physics is simplified 2D: constant gravity, no mass loss as fuel burns, no lift, and constant wind (no gusts).
- HUD units (1 px = 2 m) are chosen for feel, not real-world accuracy.
- Collisions are checked at the rocket's centre point, not its full outline.
- On phones the HUD text is small and the keyboard hints are hidden. Landscape works best, and touch was tested only in an emulator, not on a real device.
- Sound starts only after your first click or key press, because browsers block audio before the player interacts. It hasn't been tested on every browser.

## Ideas for the future

In-flight fin steering with a limited fuel budget, mass that drops as fuel burns (the rocket equation), wind gusts, a level editor, and an online leaderboard.

## Credits

- Made by **Hrituraj Deb**.
- All code, graphics and sounds are original. Graphics are drawn with the Canvas API and sounds are synthesised with the Web Audio API. No external assets, libraries, images, audio files or web fonts are used; text uses the device's own system font.
- The screenshots and demo GIF were captured from the game itself.
- Developed with help from Claude (an AI assistant) for code structure, visual polish and physics tuning.

## Project info

| | |
|---|---|
| **Author** | Hrituraj Deb |
| **Task** | Task 3: Build an event-themed game (theme: Aerovate) |
| **Context** | VIT Stellar, Web & Tech recruitment, Round 1 |
| **Live demo** | https://hriturajdeb9-meta.github.io/aerovate-launch-window/ |
