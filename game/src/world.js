// The rules of The Verdant Vault, with no drawing and no browser in it:
// the lantern-bearer and their tweened steps, the fog that lifts around
// the lantern, moonseeds, the golden gate, the clock, the step counter,
// par, score and the level flow. update() advances one fixed step and
// returns what happened as bit flags, so the caller can play sounds and
// announce changes without the world knowing about screens.
import { BRAID_CHANCE, DIFFICULTIES, LANTERN, difficultyByKey, levelSize } from './config.js';
import { DIRS, braidMaze, cellIndex, generateMaze, placeMoonseeds, removeWallBetween, solveMazeBfs } from './maze.js';
import { createRandom } from './random.js';

export const EVENT_STEP = 1;
export const EVENT_SEED = 2;
export const EVENT_GATE = 4;
export const EVENT_BUMP = 8;

export function createWorld(baseSeed) {
  const state = {
    difficultyKey: 'grove',
    difficultyName: 'Grove',
    level: 1,
    cols: 0,
    rows: 0,
    cells: [],
    start: { x: 0, y: 0 },
    gate: { x: 0, y: 0 },
    seeds: [],
    seedsTotal: 0,
    seedsTaken: 0,
    player: { cx: 0, cy: 0, rx: 0, ry: 0, facing: 1, moving: false },
    seen: new Uint8Array(0),
    seenCount: 0,
    steps: 0,
    elapsed: 0,
    par: 0,
    cleared: false,
    lastResult: null,
    totalScore: 0,
    totalTime: 0,
  };

  let moveAnim = null;
  let pathQueue = [];
  let bumpCooldown = 0;

  function seedFor(difficultyKey, level) {
    const diffIndex = Math.max(0, DIFFICULTIES.findIndex((d) => d.key === difficultyKey));
    return (baseSeed ^ Math.imul(level, 0x9e3779b9) ^ Math.imul(diffIndex + 1, 0x85ebca6b)) >>> 0;
  }

  /** Lift the fog around the lantern: every cell inside its radius is seen. */
  function revealAroundLantern() {
    const { cols, rows, seen, player } = state;
    const radius = LANTERN.radius;
    const minX = Math.max(0, Math.floor(player.cx - radius - 1));
    const maxX = Math.min(cols - 1, Math.ceil(player.cx + radius + 1));
    const minY = Math.max(0, Math.floor(player.cy - radius - 1));
    const maxY = Math.min(rows - 1, Math.ceil(player.cy + radius + 1));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x - player.cx;
        const dy = y - player.cy;
        if (dx * dx + dy * dy > radius * radius) continue;
        const index = cellIndex(cols, x, y);
        if (!seen[index]) {
          seen[index] = 1;
          state.seenCount += 1;
        }
      }
    }
  }

  function exploredPercent() {
    const total = state.cols * state.rows;
    return total === 0 ? 0 : (state.seenCount / total) * 100;
  }

  function levelScore() {
    const seedPoints = state.seedsTaken * 150;
    const parPoints = Math.max(0, state.par * 2 - state.steps) * 4;
    const timePoints = Math.max(0, Math.round(300 - state.elapsed)) * 2;
    return seedPoints + parPoints + timePoints;
  }

  /** Step onto the gate: close the run and bank its score and time. */
  function finishLevel() {
    state.cleared = true;
    const score = levelScore();
    state.lastResult = {
      time: state.elapsed,
      steps: state.steps,
      par: state.par,
      seeds: state.seedsTaken,
      seedsTotal: state.seedsTotal,
      explored: exploredPercent(),
      score,
    };
    state.totalScore += score;
    state.totalTime += state.elapsed;
  }

  /** Collect a moonseed if one waits on this cell; true when one was taken. */
  function collectSeedAt(x, y) {
    for (const seed of state.seeds) {
      if (!seed.taken && seed.x === x && seed.y === y) {
        seed.taken = true;
        state.seedsTaken += 1;
        return true;
      }
    }
    return false;
  }

  /** Grow a fresh garden for a difficulty and level and put the player in it. */
  function startLevel(difficultyKey, level) {
    const difficulty = difficultyByKey(difficultyKey);
    const { cols, rows } = levelSize(difficulty, level);
    const random = createRandom(seedFor(difficultyKey, level));
    const cells = generateMaze(cols, rows, random);
    braidMaze(cells, cols, rows, random, BRAID_CHANCE);
    const start = { x: 0, y: rows - 1 };
    const gate = { x: cols - 1, y: 0 };
    // The first step east is always open, so a new player is never boxed in.
    removeWallBetween(cells, cols, start.x, start.y, 1);
    const solution = solveMazeBfs(cells, cols, rows, start, gate);

    state.difficultyKey = difficultyKey;
    state.difficultyName = difficulty.name;
    state.level = level;
    state.cols = cols;
    state.rows = rows;
    state.cells = cells;
    state.start = start;
    state.gate = gate;
    state.seeds = placeMoonseeds(cells, cols, rows, start, gate, difficulty.seeds, random);
    state.seedsTotal = state.seeds.length;
    state.seedsTaken = 0;
    state.player.cx = start.x;
    state.player.cy = start.y;
    state.player.rx = start.x;
    state.player.ry = start.y;
    state.player.facing = 1;
    state.player.moving = false;
    state.seen = new Uint8Array(cols * rows);
    state.seenCount = 0;
    state.steps = 0;
    state.elapsed = 0;
    state.par = solution === null ? 0 : solution.length - 1;
    state.cleared = false;
    state.lastResult = null;
    moveAnim = null;
    pathQueue = [];
    bumpCooldown = 0;
    revealAroundLantern();
  }

  /** A whole new run at level 1: totals wiped, first garden grown. */
  function resetRun(difficultyKey) {
    state.totalScore = 0;
    state.totalTime = 0;
    startLevel(difficultyKey, 1);
  }

  function nextLevel() {
    startLevel(state.difficultyKey, state.level + 1);
  }

  function restartLevel() {
    startLevel(state.difficultyKey, state.level);
  }

  function canStep(dirIndex) {
    const { cells, cols, rows, player } = state;
    const dir = DIRS[dirIndex];
    const nx = player.cx + dir.dx;
    const ny = player.cy + dir.dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) return false;
    return !cells[cellIndex(cols, player.cx, player.cy)].walls[dir.wall];
  }

  function beginStep(dirIndex) {
    const dir = DIRS[dirIndex];
    moveAnim = {
      fromX: state.player.cx,
      fromY: state.player.cy,
      toX: state.player.cx + dir.dx,
      toY: state.player.cy + dir.dy,
      t: 0,
    };
    state.player.facing = dirIndex;
    state.player.moving = true;
  }

  /** Ask for one step in a direction; returns event flags (bump when walled). */
  function tryMoveDirection(dirIndex) {
    if (state.cleared || moveAnim !== null) return 0;
    pathQueue = [];
    if (!canStep(dirIndex)) return bumpCooldown > 0 ? 0 : EVENT_BUMP;
    beginStep(dirIndex);
    return 0;
  }

  /** Plan a click-to-walk route to a cell; true when a route was queued. */
  function setPathTo(tx, ty) {
    if (state.cleared) return false;
    const from = moveAnim === null
      ? { x: state.player.cx, y: state.player.cy }
      : { x: moveAnim.toX, y: moveAnim.toY };
    const path = solveMazeBfs(state.cells, state.cols, state.rows, from, { x: tx, y: ty });
    if (path === null || path.length < 2) return false;
    pathQueue = path.slice(1);
    return true;
  }

  function clearPath() {
    pathQueue = [];
  }

  function directionToward(from, to) {
    for (let d = 0; d < DIRS.length; d += 1) {
      if (from.x + DIRS[d].dx === to.x && from.y + DIRS[d].dy === to.y) return d;
    }
    return -1;
  }

  /** Land on the destination cell: count the step, lift fog, gather, finish. */
  function landOnCell(x, y) {
    let events = EVENT_STEP;
    state.player.cx = x;
    state.player.cy = y;
    state.player.rx = x;
    state.player.ry = y;
    state.steps += 1;
    revealAroundLantern();
    if (collectSeedAt(x, y)) events |= EVENT_SEED;
    if (x === state.gate.x && y === state.gate.y) {
      finishLevel();
      events |= EVENT_GATE;
    }
    return events;
  }

  /**
   * One fixed step of the run. heldDir is a DIRS index or -1. The clock
   * runs only while this is called, which the caller limits to play.
   */
  function update(dt, heldDir) {
    if (state.cleared) return 0;
    state.elapsed += dt;
    if (bumpCooldown > 0) bumpCooldown = Math.max(0, bumpCooldown - dt);
    let events = 0;

    if (moveAnim !== null) {
      moveAnim.t += dt / LANTERN.moveSeconds;
      const t = Math.min(1, moveAnim.t);
      state.player.rx = moveAnim.fromX + (moveAnim.toX - moveAnim.fromX) * t;
      state.player.ry = moveAnim.fromY + (moveAnim.toY - moveAnim.fromY) * t;
      if (moveAnim.t >= 1) {
        const landed = { x: moveAnim.toX, y: moveAnim.toY };
        moveAnim = null;
        state.player.moving = false;
        events |= landOnCell(landed.x, landed.y);
        if (state.cleared) return events;
      }
    }

    if (moveAnim === null) {
      if (pathQueue.length > 0) {
        const next = pathQueue.shift();
        const dir = directionToward({ x: state.player.cx, y: state.player.cy }, next);
        if (dir !== -1 && canStep(dir)) beginStep(dir);
        else pathQueue = [];
      } else if (heldDir !== -1) {
        if (canStep(heldDir)) beginStep(heldDir);
        else if (bumpCooldown === 0) {
          events |= EVENT_BUMP;
          bumpCooldown = 0.25;
        }
      }
    }
    return events;
  }

  /**
   * Walk a planned route instantly, cell by cell, under the real rules —
   * steps counted, fog lifted, seeds gathered, gate honoured. The
   * screenshot scenes use this to stage honest mid-run frames; each step
   * also advances the clock by a walker's pace.
   */
  function walkPathSync(path, secondsPerStep, random) {
    let events = 0;
    for (const cell of path) {
      if (state.cleared) break;
      if (cell.x === state.player.cx && cell.y === state.player.cy) continue;
      state.player.facing = directionToward({ x: state.player.cx, y: state.player.cy }, cell);
      state.elapsed += secondsPerStep * (0.85 + random() * 0.3);
      events |= landOnCell(cell.x, cell.y);
    }
    state.player.moving = false;
    return events;
  }

  resetRun('grove');
  return {
    state,
    resetRun,
    startLevel,
    nextLevel,
    restartLevel,
    update,
    tryMoveDirection,
    setPathTo,
    clearPath,
    walkPathSync,
    exploredPercent,
  };
}
