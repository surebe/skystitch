# SKYSTITCH — Thread the Rings, Close the Loop, Land the Route

[![Competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![Rank](https://make.fun/badge/best-flight-game-20261219-1200/surebe/skystitch/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![Reward](https://make.fun/badge/best-flight-game-20261219-1200/surebe/skystitch/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A flight game for the [best-flight-game bounty on make.fun](https://make.fun/bounty/best-flight-game-20261219-1200).

**The signature mechanic: every ring you thread sews a glowing golden
stitch-line to the last — land home to close the loop and bank the whole
route.** Each stitch raises the loop multiplier (×1.0 → ×4.0); crash, run out
of fuel or clock, and the thread unravels with nothing banked. The route
itself is the score object, drawn in the sky behind you as a dashed golden
seam with stitch ticks, and on the route map as a closing loop.

- **36 sky rings** across **6 stitched routes**, each a loop out of Home Field
- **18 named landmarks** — Mount Ember volcano, Lantern Point lighthouse,
  Port Saffron, Rice Terraces, Glass Lagoon, Snowcap Sister and more
- **12 aircraft** in the hangar, each with its own livery and speed/turn/climb
- **24 missions** in the ledger, **3 modes** (Route Run, Storm Courier with
  crosswind + storm cells, Free Flight), dusk patrol toggle
- Chase view with a big detailed aircraft and golden stitch wake, plus a
  cockpit view with lit ALT/SPD/HDG/STITCH gauges and an artificial horizon
- Route Atlas map screen, hangar screen, minimap loop tracker, compass tape,
  altitude/speed tapes, bird near-miss bonuses, synthesised engine + chimes

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

- **Arrow keys** steer and climb/dive (or hold the mouse to steer)
- **W/S** throttle, **SHIFT** boost, **C** cockpit/chase, **T** dusk
- **P** pause, **R** restart, **M** mute; on the title: **1/2/3** modes,
  **H** hangar, **A** atlas, arrow keys pick the route

Static files under `game/`, no build step, no network. `main.ts` hands the
game in: it copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored make.fun library.
