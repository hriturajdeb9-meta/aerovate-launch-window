# Aerovate: Launch Window

**A physics-based rocket launch game that runs in your browser.**
Pick a mission in Mission Control, build your launch vehicle by choosing propellant and single or two-stage, then set the launch angle and propellant load. Fly through wind and around obstacles, and land on the target pad. Stage separation, live force vectors, a flight event log and telemetry graphs show the physics as it happens.

**▶ Play it live:** https://hriturajdeb9-meta.github.io/aerovate-launch-window/
**Author:** Hrituraj Deb

![Gameplay demo: Mission Control, building a two-stage Kerosene/LOX rocket, launch with stage separation, and a landing on Mission 4](screenshots/demo.gif)

<sub>Demo (real time): choose Mission 4 and a two-stage Kerosene/LOX rocket in Mission Control, drag to aim, count down, separate the stages and land on the pad.</sub>

## The game

**1. Mission Control.** Choose any of the six missions. Each card shows a mini map of the course, the wind, the obstacles, the pad size, a difficulty rating and your best score. Then configure the **launch vehicle**:

| Propellant | Character | Thrust | Burn time |
|---|---|---|---|
| **Solid (APCP)** | Huge kick, short burn, heavy smoke | ×1.35 | ×0.70 |
| **Kerosene / LOX** | Balanced all-rounder | ×1.00 | ×1.00 |
| **Hydrogen / LOX** | Gentle push, longest and most efficient burn | ×0.80 | ×1.55 |

You also choose **single stage** or **two-stage**. A two-stage rocket splits its propellant 60/40. When the first stage burns out it **separates**, and the spent booster tumbles back to the ground. After a short coast the lighter upper stage ignites and burns **prograde**, along its direction of travel. Mission Control shows the vehicle's liftoff thrust-to-weight ratio, total burn time and ideal Δv for each setup.

![Mission Control](screenshots/mission-control.png)

**2. The launch pad.** Set the **launch angle** (30°–85°) and **propellant load** (20–100%), which decides how long the engines burn. Launch, and a short **T-minus countdown** runs before liftoff. The rocket rides a launch rail, then flies free. Thrust pushes it, gravity pulls it down, air drag slows it, and **wind** helps or works against you.

**3. Land on the pad.** You get 3 rockets per attempt. A miss leaves your path on screen as a dashed ghost so you can correct. Run out of rockets and you get a fresh set for the same mission. Land to score, then go to the next mission or back to Mission Control to try another vehicle.

| # | Mission | Challenge |
|---|---------|-----------|
| 1 | First Flight | Calm air, wide pad. Learn the controls. |
| 2 | Headwind | The wind pushes back, so you need more propellant. |
| 3 | The Tower | A tall service tower stands in the way. |
| 4 | Storm Cell | A floating no-fly zone. Go under it or over it, with a tailwind. |
| 5 | Needle | Thread the gap between a storm and a tower, into a headwind. |
| 6 | Ridge Line | Two ridges, a strong tailwind and a narrow pad. |

![Stage separation in flight](screenshots/staging.png)

## Theme: inspired by Aerovate

The game is built around **Aerovate**, a two-day rocket building, simulation and launching workshop. All three parts of that workshop appear in the game:

- **Building:** in Mission Control's vehicle builder you choose propellant and staging, and see each vehicle's thrust-to-weight ratio, burn time and Δv. Each setup flies a differently shaped trajectory.
- **Simulation:** every flight is a physics simulation of thrust, gravity, quadratic drag, wind, a launch rail and staging. The force vectors, event log and telemetry graph show what is happening.
- **Launching:** a countdown, then liftoff from a rail beside a launch gantry. The flight is narrated like a real launch: LIFTOFF, MAX-Q, MECO, STAGE SEPARATION, STAGE 2 IGNITION, SECO, APOGEE, TOUCHDOWN.
- **Objective:** a launch-and-recovery mission. The rocket has to come down on a pad, not just fly far.

## Features

**Rocket engineering**
- Three propellants with different thrust and burn profiles, each with its own flame and exhaust: a smoky solid motor, an orange kerosene flame, and a pale blue hydrogen flame with shock diamonds and steam.
- Single or two-stage vehicles with real **stage separation**. The spent booster falls away under gravity and drag, tumbling and crashing to the ground, and the upper stage ignites and burns prograde.
- Vehicle stats in Mission Control: liftoff T/W, total burn time and ideal Δv.

**Flight visualisation**
- **Flight event log** with T+ timestamps: LIFTOFF, MAX-Q, MECO, STAGE SEPARATION, STAGE 2 IGNITION, SECO, APOGEE, TOUCHDOWN or IMPACT.
- **Live force vectors** on the rocket: thrust (T), gravity (g), drag (D) and velocity (v). Press `V` to toggle them.
- **Live telemetry graph** of altitude and speed, with flight events marked on the time axis.
- **Max-Q, staging and apogee markers** drawn on the flight path.
- **Live readouts**: altitude, speed, **Mach number**, range and engine status (stage burn, staging, coasting).
- **Mission report** after each flight: max altitude, top speed, flight time, range, accuracy and the vehicle used.
- **Ghost trails** of your earlier attempts, and an **aim guide** that shows the angle arc, a load-length aim line and a short preview of the start of the path, computed with the real physics.

**Look and feel**
- Sharp graphics on high-DPI and Retina screens.
- Night sky with twinkling stars, shooting stars, nebula glow, a ringed planet and layered mountains.
- Smoke that drifts with the wind, and wind streaks that show its direction and strength.
- Blinking beacons, chasing landing-pad lights, and pulsing storm cells with lightning.
- Countdown, screen shake, mission banners, and fireworks when every mission is complete.
- Synthesised sound for the engine rumble, countdown beeps, landing chime and explosion, made with the Web Audio API (no audio files). Press `M` to mute.

**Progress**
- A best score is saved for each mission. Your total score is the sum of your mission bests, so you can replay any mission with a different vehicle to improve it.
- Bests and your vehicle choice are saved in the browser.

![Mission report with flight event log](screenshots/report.png)

## Controls

| Where | Input | Action |
| --- | --- | --- |
| Mission Control | Click a card, or `1`–`6` / arrow keys | Choose a mission |
| Mission Control | Click, or `P` | Choose propellant |
| Mission Control | Click, or `S` | Single or two-stage |
| Mission Control | **PROCEED TO LAUNCH PAD**, or `Enter` | Go to the pad |
| Launch pad | Drag in the sky, then release | Aim and launch (works with touch) |
| Launch pad | `←` `→` or `A` `D` | Launch angle |
| Launch pad | `↑` `↓` or `W` `S` | Propellant load |
| Launch pad | `Shift` (hold) | Fine adjustment |
| Launch pad | `Space` / `Enter` / **LAUNCH** | Launch (with countdown) |
| Pad / report | `Esc`, or click the mission card | Back to Mission Control |
| Pad / report | `R` | Retry the mission with fresh rockets |
| Anywhere | `V` / `M` | Force vectors / sound on or off |

## Scoring

- Landing on the pad scores **50 points, plus up to 50 for accuracy**. A landing dead centre earns all 100.
- Landing on your **first try** adds a **+25 bonus**.
- Each mission keeps its **best** score, and the **total** is the sum of all six mission bests.

## How the physics works

All the flight physics is in [`physics.js`](physics.js), which contains no drawing code. On every step, 120 times a second:

1. **Thrust** pushes along the nose while the active stage has fuel. Propellant type and load set the thrust and burn time.
2. **Gravity** pulls straight down with a constant strength.
3. **Air drag** grows with the square of airspeed: `a = −k · |v_air| · v_air`. `v_air` is the velocity **relative to the wind**, which is how wind enters the model.
4. **Launch rail:** for the first 22 px of travel, motion is constrained along the launch angle.
5. **Staging:** when stage 1 burns out, the event is logged (MECO and separation). The rocket coasts for 0.15 s, then stage 2 ignites. The upper stage is lighter, so the same engine gives it 1.3× the acceleration, and it burns prograde. While stage 1 burns, guidance holds the launch angle. With the engine off, the nose follows the velocity vector.

Velocity and position are updated with **semi-implicit Euler integration** on a **fixed timestep**, separate from the screen's frame rate, so flights are identical on 60 Hz and 144 Hz displays.

The game also tracks **Max-Q**, the peak of dynamic pressure (∝ airspeed²), and **apogee**, where vertical velocity changes sign.

## Project structure

```
index.html      page and controls bar
style.css       page layout (fits the game to any screen at 16:9)
physics.js      flight model: propellants, staging, launch rail, thrust, gravity, drag, wind
levels.js       the six missions and the collision check
audio.js        synthesised sound effects (Web Audio API)
game.js         Mission Control, game states, input, scoring, particles and all rendering
test/sim.js     automated check that every mission can be won with every vehicle
screenshots/    images and demo GIF used in this README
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

**1. Automated mission × vehicle test.** `test/sim.js` tries every angle (30–85°) and propellant load (20–100%) for **every mission and every vehicle setup**: 3 propellants × single or two-stage, so 36 combinations. It uses the same physics code as the game:

```bash
node test/sim.js
```

Expected output, where each number is how many angle/load settings win that mission with that vehicle:

```
Mission              SOLID-1     SOLID-2   KEROLOX-1   KEROLOX-2  HYDROLOX-1  HYDROLOX-2
1 First Flight           599         656         597         724         585         764
2 Headwind               343         431         358         386         382         411
3 The Tower               96         106          76          76         103          65
4 Storm Cell             150         227         159         265         183         295
5 Needle                  32          15          33          15          27           7
6 Ridge Line              32          56          16          28          55          33
(numbers = winning angle/power settings for that mission and vehicle)
PASS: every mission is winnable with every vehicle setup
```

**2. Browser playthrough.** A scripted run in Chrome, from a clean clone of this repository, checked the following with no console errors:
- title screen, then Mission Control: choosing missions, propellant and stages by mouse and by keyboard
- going to the pad, a mission banner, the countdown and launch
- a two-stage flight logging LIFTOFF, MECO, STAGE SEPARATION, STAGE 2 IGNITION, SECO, MAX-Q and APOGEE
- a landing with the mission report and a new mission best; a miss with the ghost trail; a collision with a tower
- rockets refilling after 3 misses; `R` retry; `Esc` back to Mission Control
- winning all six missions, then the victory screen; bests and vehicle choice kept after a page reload
- the `V` and `M` toggles
- tap and drag in a phone emulator (landscape), where the whole game fits on screen

**3. Check it yourself in under a minute:**
1. Open the live link (or `index.html`) and press Space to open Mission Control.
2. Keep **Mission 01**, **Kerosene / LOX** and **single stage**, then press Enter.
3. Leave the angle at **52°**. Press `↑` (hold Shift for fine steps) until the load reads **62%**, then press Space. After the countdown the rocket should land on the pad and the mission report should appear.
4. Press Esc, choose **two-stage**, go to the pad and launch. The flight events panel should show **MECO, STAGE SEPARATION and STAGE 2 IGNITION**, and the booster should fall away.

## Tech stack

Plain **HTML5 Canvas, CSS and JavaScript**, with the **Web Audio API** for sound. There are no frameworks, libraries or external assets. It is hosted on **GitHub Pages**.

## Known limitations

- The physics is a simplified 2D model. Gravity is constant, there is no lift and no change of air density with altitude, and wind is constant (no gusts).
- Rocket mass doesn't decrease as fuel burns. The extra kick of an upper stage is modelled as a fixed thrust multiplier (×1.3), not with the rocket equation.
- Propellant numbers are tuned for gameplay. They reflect the real character of each propellant (solid gives high thrust, hydrogen/LOX is the most efficient) but are not real engine data.
- HUD units (1 px = 2 m) are chosen for feel, not real-world accuracy. Collisions are checked at the rocket's centre point.
- On phones the HUD text is small and the keyboard hints are hidden. Landscape works best, and touch was tested only in an emulator, not on a real device.
- Sound starts only after your first click or key press, because browsers block audio before the player interacts.

## Ideas for the future

Mass that drops as fuel burns (the full rocket equation), altitude-dependent air density, in-flight fin steering, wind gusts, a level editor and an online leaderboard.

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
