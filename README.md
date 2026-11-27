# Strato Archipelago — Ring Runner

[![make.fun bounty](https://img.shields.io/badge/make.fun-best%20flight%20game-blue)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![license](https://img.shields.io/badge/license-MIT-green)](https://make.fun/bounty/best-flight-game-20261126-0057)

A 3D flight game in the browser. Pilot a twin-prop aircraft through gold
rings across a mountainous archipelago — take off from a high mountain
strip, thread a winding river valley squeezed between ridges, and land at
the home field before the clock runs out.

![Valley run](screenshots/shot-2-ring.jpg)

## The courses

- **VALLEY RUN** — the signature route: take off from the mountain strip
  (runway B, 152 m plateau), follow the river through 9 rings in a winding
  ridge-walled valley, land at home field A.
- **RING RUN** — 12 rings on a full circuit of the main island.
- **LIGHTHOUSE RUN** — 9 rings around the coast and the lighthouse point.
- **VOLCANO STORM** — 11 rings around the 900 m volcano, with gusts.
- **Free flight** — no rings, no clock, just the archipelago.

## Flying

| Control | Action |
| --- | --- |
| W / S or ↑ / ↓ | Pitch |
| A / D or ← / → | Roll / turn |
| Q / E | Rudder |
| Shift / Ctrl | Throttle up / down |
| G | Landing gear |
| F | Flaps |
| B | Brakes |
| C | Camera (chase / cockpit / tower) |
| R | Back to the runway |
| P | Pause |
| 1–4 | Select course |

The cockpit view carries a working six-gauge panel; the HUD shows altitude,
speed, heading and vertical speed, plus a live map. Scoring rewards clean
ring passes and a smooth touchdown in the marked zone — best scores are
saved per course.

## Running it

The game is fully static and offline: serve the `game/` directory with any
static file server and open `game/index.html` in desktop Chrome.

```
python3 -m http.server 8931
# then open http://localhost:8931/game/
```

## Building the submission

```
node main.ts            # copies game/ + screenshots/ into MAKEFUN_OUTPUT_DIR
                        # (or ./dist) and writes dossier.json
```

## Credits

Built with Three.js (vendored under `game/vendor/`). Aircraft and world
props modelled in Blender. Terrain, vegetation and water are procedural;
photo textures are CC0 from Poly Haven. MIT licensed — see `LICENSE`.
