# The Verdant Vault

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/c/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=verdant-vault)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/ryocookie/verdant-vault/rank.svg)](https://make.fun/c/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=verdant-vault#leaderboard)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/ryocookie/verdant-vault/reward.svg)](https://make.fun/c/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=verdant-vault#leaderboard)

A lantern-lit hedge maze at dusk. You are a small lantern-bearer exploring a
procedurally grown hedge maze: your lantern lifts the fog around you, explored
paths stay faintly revealed, and the map in the side panel fills in cell by
cell as you walk. Gather the glowing moonseeds hidden in dead ends, find the
golden gate — its beam rises over the hedges so the way out is always worth
hunting for — and beat the clock and the par step count. Clear a maze and the
next one grows a little larger, through five mazes in all.

## How to play

- **Goal:** reach the golden gate. Moonseeds in dead ends score extra.
- **Walk:** arrow keys or WASD — hold to keep going. Movement is smooth and
  turns the moment you press a new direction.
- **Click to walk:** click any path you can see and you will walk there.
  On-screen direction buttons in the panel cover mouse-only play.
- **Pause** with P or Esc, **restart** the maze with R, **mute** with M.
- **Difficulties:** Sprout (15×11, 3 moonseeds), Grove (21×15, 5 moonseeds)
  and Elderwood (27×19, 7 moonseeds), chosen on the title screen with
  1 · 2 · 3 or a click. Best clear times are kept per difficulty.
- Every run is timed and counted: the panel shows the clock, your steps
  against par (the shortest route), moonseeds, explored % and score.
- Add `?seed=N` to the URL to regrow the same hedges every time.

## How to run

Play it locally (Node 22.18 or later, no build step):

```sh
node serve.ts
```

then open <http://localhost:8080> in desktop Chrome. The game is plain static
files under `game/` and plays offline with no network requests.

Build the make.fun dossier the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the vendored `vendor/makefun-game.ts` library.

Retake the screenshots (Playwright + Chromium):

```sh
node tools/shots.mjs          # the four entry screenshots
node tools/shots.mjs --play   # play-test: walk, click, pause, autopilot
```

## Source layout

- `game/src/config.js` — field size, layout, difficulties, palette, tuning
- `game/src/random.js` — seeded RNG and per-cell texture hash
- `game/src/maze.js` — maze generation, braiding, BFS solving, moonseeds
- `game/src/world.js` — player, fog, timer, steps, score and level flow
- `game/src/input.js` — keyboard, pointer and the direction pad
- `game/src/render.js` — hedges, lantern glow, minimap, HUD and panels
- `game/src/audio.js` — small synthesised WebAudio effects
- `game/src/shots.js` — the `?shot=` screenshot scenes, driven by an autopilot
- `game/src/main.js` — boot, the loop, screen flow

---

Entered in [Make the best maze game](https://make.fun/c/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=verdant-vault) on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=verdant-vault).
