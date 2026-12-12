// The screenshot scenes behind ?shot=cover|title|deep|clear. Each one
// drives the real world with a BFS autopilot — detouring to moonseeds,
// exploring toward unseen cells, walking the true solution route — so
// every frame is a state a player could really reach, and the same seed
// always gives the same frame. The clock advances at a walker's pace as
// the autopilot steps, keeping time, steps and explored % honest.
import { cellIndex, openNeighbors, solveMazeBfs } from './maze.js';
import { SCREEN_CLEAR, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createRandom } from './random.js';

const SAMPLE_BESTS = { sprout: 64.5, grove: 118.3, elderwood: null };

function playerCell(state) {
  return { x: state.player.cx, y: state.player.cy };
}

/**
 * BFS distances that treat one cell as blocked. Exploration walks block
 * the gate cell, so the autopilot never ends the run early by passing
 * through the way out on its way somewhere else.
 */
function bfsDistancesAvoiding(state, from, blockedIndex) {
  const dist = new Int32Array(state.cols * state.rows).fill(-1);
  const queue = [{ x: from.x, y: from.y }];
  dist[cellIndex(state.cols, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const nextDist = dist[cellIndex(state.cols, current.x, current.y)] + 1;
    for (const next of openNeighbors(state.cells, state.cols, state.rows, current.x, current.y)) {
      const index = cellIndex(state.cols, next.x, next.y);
      if (index === blockedIndex || dist[index] !== -1) continue;
      dist[index] = nextDist;
      queue.push(next);
    }
  }
  return dist;
}

/** The shortest route to a cell that never steps on the blocked cell. */
function solveAvoiding(state, from, to, blockedIndex) {
  if (cellIndex(state.cols, to.x, to.y) === blockedIndex) return null;
  const prev = new Int32Array(state.cols * state.rows).fill(-2);
  const queue = [{ x: from.x, y: from.y }];
  prev[cellIndex(state.cols, from.x, from.y)] = -1;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const next of openNeighbors(state.cells, state.cols, state.rows, current.x, current.y)) {
      const index = cellIndex(state.cols, next.x, next.y);
      if (index === blockedIndex || prev[index] !== -2) continue;
      prev[index] = cellIndex(state.cols, current.x, current.y);
      if (next.x === to.x && next.y === to.y) {
        const path = [];
        let cursor = index;
        while (cursor !== -1) {
          path.push({ x: cursor % state.cols, y: Math.floor(cursor / state.cols) });
          cursor = prev[cursor];
        }
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

/**
 * Walk the shortest route to a cell; returns false when already there.
 * With avoidGate set, the route never steps on the gate cell.
 */
function walkTo(world, tx, ty, secondsPerStep, random, avoidGate) {
  const state = world.state;
  const gateIndex = cellIndex(state.cols, state.gate.x, state.gate.y);
  const path = avoidGate
    ? solveAvoiding(state, playerCell(state), { x: tx, y: ty }, gateIndex)
    : solveMazeBfs(state.cells, state.cols, state.rows, playerCell(state), { x: tx, y: ty });
  if (path === null || path.length < 2) return false;
  world.walkPathSync(path, secondsPerStep, random);
  return true;
}

/** Walk to the nearest uncollected moonseed; false when none remain. */
function walkToNearestSeed(world, secondsPerStep, random) {
  const state = world.state;
  const gateIndex = cellIndex(state.cols, state.gate.x, state.gate.y);
  const dist = bfsDistancesAvoiding(state, playerCell(state), gateIndex);
  let best = null;
  let bestDist = Infinity;
  for (const seed of state.seeds) {
    if (seed.taken) continue;
    const d = dist[cellIndex(state.cols, seed.x, seed.y)];
    if (d >= 0 && d < bestDist) {
      bestDist = d;
      best = seed;
    }
  }
  if (best === null) return false;
  return walkTo(world, best.x, best.y, secondsPerStep, random, true);
}

/** Walk to the nearest cell the lantern has not revealed yet. */
function walkToNearestUnseen(world, secondsPerStep, random) {
  const state = world.state;
  const gateIndex = cellIndex(state.cols, state.gate.x, state.gate.y);
  const dist = bfsDistancesAvoiding(state, playerCell(state), gateIndex);
  let best = null;
  let bestDist = Infinity;
  for (let y = 0; y < state.rows; y += 1) {
    for (let x = 0; x < state.cols; x += 1) {
      const index = cellIndex(state.cols, x, y);
      if (state.seen[index]) continue;
      const d = dist[index];
      if (d >= 0 && d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  if (best === null) return false;
  return walkTo(world, best.x, best.y, secondsPerStep, random, true);
}

/**
 * Step along the solution route toward the gate, stopping a few steps
 * short of it — close enough that the gate stands in the lantern light,
 * never stepping through. With requireSeen, also wait until the gate
 * cell itself has been revealed.
 */
function walkTowardGate(world, secondsPerStep, random, stopDist, requireSeen) {
  const state = world.state;
  const gateIndex = cellIndex(state.cols, state.gate.x, state.gate.y);
  for (let guard = 0; guard < 600 && !state.cleared; guard += 1) {
    const path = solveMazeBfs(state.cells, state.cols, state.rows, playerCell(state), state.gate);
    if (path === null || path.length < 2) break;
    const distToGate = path.length - 1;
    if (distToGate <= stopDist && (!requireSeen || state.seen[gateIndex])) break;
    const next = path[1];
    if (next.x === state.gate.x && next.y === state.gate.y) break;
    world.walkPathSync([path[0], next], secondsPerStep, random);
  }
}

function stageCover(world, random) {
  world.resetRun('grove');
  // Two moonseed detours first, the way a curious player wanders.
  walkToNearestSeed(world, 0.45, random);
  walkToNearestSeed(world, 0.45, random);
  // Then press on toward the gate until it stands in the lantern light.
  walkTowardGate(world, 0.45, random, 4, true);
  // If the trail revealed too little, explore a touch more.
  for (let guard = 0; guard < 12 && world.exploredPercent() < 46; guard += 1) {
    if (!walkToNearestUnseen(world, 0.45, random)) break;
  }
  return { screen: SCREEN_PLAY, ui: { selectedDifficulty: 'grove', bests: { ...SAMPLE_BESTS }, newBest: false, animTime: 8.4 } };
}

function stageTitle(world, random) {
  world.resetRun('grove');
  // A short stroll so the dim backdrop maze has a lit trail in it.
  const state = world.state;
  const path = solveMazeBfs(state.cells, state.cols, state.rows, playerCell(state), state.gate);
  if (path !== null) world.walkPathSync(path.slice(0, 19), 0.3, random);
  return { screen: SCREEN_TITLE, ui: { selectedDifficulty: 'grove', bests: { ...SAMPLE_BESTS }, newBest: false, animTime: 5.2 } };
}

function stageDeep(world, random) {
  world.resetRun('elderwood');
  world.startLevel('elderwood', 3);
  world.state.totalScore = 1240;
  world.state.totalTime = 214.6;
  // Gather most of the moonseeds, then sweep the garden nearly bare.
  for (let i = 0; i < 5; i += 1) {
    if (!walkToNearestSeed(world, 0.3, random)) break;
  }
  for (let guard = 0; guard < 300 && world.exploredPercent() < 86; guard += 1) {
    if (!walkToNearestUnseen(world, 0.3, random)) break;
  }
  // Finish near the gate, close enough to see it, not yet through it.
  walkTowardGate(world, 0.3, random, 3, true);
  return { screen: SCREEN_PLAY, ui: { selectedDifficulty: 'elderwood', bests: { ...SAMPLE_BESTS }, newBest: false, animTime: 11.7 } };
}

function stageClear(world, random) {
  world.resetRun('grove');
  // A thorough player: every moonseed gathered, then every corner visited.
  for (let i = 0; i < world.state.seedsTotal; i += 1) {
    if (!walkToNearestSeed(world, 0.3, random)) break;
  }
  for (let guard = 0; guard < 600 && world.exploredPercent() < 99.5; guard += 1) {
    if (!walkToNearestUnseen(world, 0.3, random)) break;
  }
  walkTo(world, world.state.gate.x, world.state.gate.y, 0.3, random, false);
  const bests = { ...SAMPLE_BESTS };
  let newBest = false;
  if (world.state.lastResult !== null) {
    bests.grove = Math.min(SAMPLE_BESTS.grove, world.state.lastResult.time);
    newBest = world.state.lastResult.time <= SAMPLE_BESTS.grove;
  }
  return { screen: SCREEN_CLEAR, ui: { selectedDifficulty: 'grove', bests, newBest, animTime: 14.9 } };
}

/**
 * Set `world` to the named scene (cover, title, deep or clear; anything
 * else is the cover) and return the screen to draw and the ui to show.
 */
export function stageShot(name, world) {
  const random = createRandom(0x5eed);
  if (name === 'title') return stageTitle(world, random);
  if (name === 'deep') return stageDeep(world, random);
  if (name === 'clear') return stageClear(world, random);
  return stageCover(world, random);
}
