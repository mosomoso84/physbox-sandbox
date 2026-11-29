# Physbox — a physics sandbox (make.fun: best physics sandbox game, round 1)

## make.fun campaign

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/mosomoso84/physbox-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/mosomoso84/physbox-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A complete, original physics sandbox that runs offline in a desktop browser
from static files only — no library, no network request, no build step.
Open `game/index.html` (or run `node serve.ts` and visit localhost) and play.

## What's simulated

- **Cellular sand field** (320×180 cells): sand piles and avalanches, water
  and oil flow and spread, stone and ice as solids, wood that burns, fire
  that spreads through flammable material and dies in water, acid that
  dissolves stone and wood, smoke that rises and fades.
- **Rigid bodies**: oriented boxes (crates, planks) and circles (balls,
  wheels, balloons, bullets) with a sequential-impulse solver, friction,
  restitution, positional correction, and SAT (OBB) collision detection.
- **Joints**: link any two bodies (distance/pin constraints) — chains,
  bridges, chassis + wheels.
- **Vehicles**: wheels are driven by a motor while you hold A/D; friction
  with the ground and sand makes linked carts actually drive.
- **Rockets**: hold W — thrust along the body axis plus live exhaust
  particles; link one to a plank and it becomes a flying machine.
- **Balloons**: negative gravity, buoyant against the ceiling.
- **Fluid buoyancy & drag**: bodies float, bob and slow down in water, oil,
  acid.
- **Gun**: a turret with a heat-cooldown fires dense bullets that drill
  holes through sand, ricochet, and carry energy into bodies.
- **Explosions**: right-click — radial sand excavation plus impulse blast on
  every body; breakable crates lose HP and burst.
- **Body–sand interaction**: solid sand supports bodies; fast bodies crush
  and dig cells as they plough through the pile.

## Controls

| Input | Action |
| --- | --- |
| 1–8 | paint Sand, Water, Stone, Wood, Fire, Acid, Oil, Ice |
| E | erase (hold and drag to paint continuously) |
| Q N L W R U | spawn Crate, Ball, Plank, Wheel, Rocket, Balloon |
| C | connect tool — click two bodies to joint them |
| G | gun mode — click to fire the turret at the cursor |
| hold A / D | drive every wheel backwards / forwards |
| hold W | ignite every rocket |
| right-click | explode at the cursor |
| mouse wheel | brush / spawn size |
| Space | pause |
| F | clear all bodies |

## Deterministic demo shots

`?shot=start&seed=N` builds a world (stone towers, a jointed plank bridge, a
crate castle, a linked cart, a rocket, balloons over a pond); `?shot=play`
drives the cart, ignites the rocket, fires the gun and blows the bridge up;
`?shot=end` rains acid on the castle and chain-detonates it. The simulation
is seeded (mulberry32) so the same seed replays the same world.

## Layout

- `main.ts`, `serve.ts`, `vendor/makefun-game.ts` — kit files, unchanged.
- `game/index.html` + `game/src/{game,sand,rigid,shots}.js` — the game.
- `screenshots/` — three captures from the shot scripts.
- `transcript/` — the AI coding agent transcript (Hermes session export).

Written from scratch: the sand cellular automaton, the SAT/impulse rigid-body
solver, the joint solver, the tools and the renderer. Roughly 700 lines of
plain browser JavaScript (classic scripts, no modules), so the entry page
opens directly from `file://`.
