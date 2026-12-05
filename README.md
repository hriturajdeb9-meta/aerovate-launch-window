# Aerovate: Launch Window

**A physics-based rocket trajectory game that runs in your browser.**
Choose a launch angle and engine power, read the wind, clear obstacles and land the rocket on the target pad. Live force vectors and flight telemetry show the physics as it happens.

**▶ Play it live:** https://hriturajdeb9-meta.github.io/aerovate-launch-window/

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
- **Mouse / touch:** drag anywhere in the sky to aim. The direction from the pad sets the angle and the distance sets the power. Release to launch, or tap **LAUNCH**. Works on phones and tablets.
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

## Run it locally

You only need a modern browser. No install or build step is required.

```bash
git clone https://github.com/hriturajdeb9-meta/aerovate-launch-window.git
cd aerovate-launch-window
```

Open `index.html` in your browser, or serve the folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Testing

`test/sim.js` tries every angle and power setting on every mission, using the **same physics code as the game**. It confirms that each mission can be won and that difficulty rises from mission to mission. It needs Node.js 18 or newer:

```bash
node test/sim.js
```

Expected result: `PASS: every level is winnable`. Mission 1 has 651 winning settings and the final mission has 11.

I also played through by hand and checked aiming with mouse and keyboard, launch, landing, misses, collisions, the out-of-range case, mission progress, game over, victory, restart, and the vector and sound toggles.

## Tech stack

Plain **HTML5 Canvas, CSS and JavaScript**, with the **Web Audio API** for sound. There are no frameworks, libraries or external assets. It is hosted on **GitHub Pages**.

## Known limitations

- The physics is simplified 2D: constant gravity, no mass loss as fuel burns, no lift, and constant wind (no gusts).
- HUD units (1 px = 2 m) are chosen for feel, not real-world accuracy.
- Collisions are checked at the rocket's centre point, not its full outline.
- On very small phone screens the HUD text gets small. Landscape works best.

## Ideas for the future

In-flight fin steering with a limited fuel budget, mass that drops as fuel burns (the rocket equation), wind gusts, a level editor, and an online leaderboard.

## Credits

- Made by **Hrituraj Deb**.
- All code, graphics and sounds are original. Graphics are drawn with the Canvas API and sounds are synthesised in code. No external assets, libraries or fonts are used.
- Developed with help from Claude (an AI assistant) for code structure, visual polish and physics tuning.

---

<sub>Built as a Round 1 submission for VIT Stellar's Web & Tech recruitment (event-themed game, inspired by the Aerovate rocketry workshop).</sub>
