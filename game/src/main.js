// Boot and the one loop for The Verdant Vault: input is read every
// frame, the world advances in fixed 1/60 s steps, and the renderer
// paints what is there. Screens: title (choose a garden), playing,
// paused, level-clear and game-complete. Best clear times persist per
// difficulty in localStorage.
//
// ?seed=N fixes the hedges. ?shot=cover|title|deep|clear (with &seed=N)
// stages that scene through the real rules, paints it twice and sets
// window.__shotReady for a screenshot. window.__verdant exposes the
// run's state for play-testing.
import { BEST_PREFIX, DIFFICULTIES, MAX_LEVEL, STEP, formatTime } from './config.js';
import { createAudio } from './audio.js';
import {
  ACTION_CONFIRM, ACTION_DIFF_1, ACTION_DIFF_2, ACTION_DIFF_3,
  ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput,
} from './input.js';
import { bfsDistances, cellIndex, solveMazeBfs } from './maze.js';
import {
  SCREEN_CLEAR, SCREEN_COMPLETE, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE,
  createRenderer, padButtons, pointInRect, titleLayout,
} from './render.js';
import { stageShot } from './shots.js';
import { EVENT_BUMP, EVENT_GATE, EVENT_SEED, EVENT_STEP, createWorld } from './world.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBests() {
  const bests = {};
  for (const difficulty of DIFFICULTIES) {
    try {
      const raw = window.localStorage.getItem(BEST_PREFIX + difficulty.key);
      const value = raw === null ? null : Number.parseFloat(raw);
      bests[difficulty.key] = Number.isFinite(value) && value > 0 ? value : null;
    } catch {
      bests[difficulty.key] = null;
    }
  }
  return bests;
}

function saveBest(key, seconds) {
  try {
    window.localStorage.setItem(BEST_PREFIX + key, String(seconds));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit.
  }
}

const ui = {
  selectedDifficulty: 'grove',
  bests: readBests(),
  animTime: 0,
  muted: false,
  newBest: false,
  activeButton: null,
};

let screen = SCREEN_TITLE;

/** A seen cell a few steps away, in logical pixels — for play-testing clicks. */
function findClickTarget() {
  const state = world.state;
  const from = { x: state.player.cx, y: state.player.cy };
  const dist = bfsDistances(state.cells, state.cols, state.rows, from);
  let best = null;
  let bestDist = Infinity;
  for (let y = 0; y < state.rows; y += 1) {
    for (let x = 0; x < state.cols; x += 1) {
      if (!state.seen[cellIndex(state.cols, x, y)]) continue;
      const d = dist[cellIndex(state.cols, x, y)];
      if (d >= 2 && d <= 5 && d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  if (best === null) return null;
  const point = renderer.cellCenterLogical(state, best.x, best.y);
  return { x: point.x, y: point.y, cellX: best.x, cellY: best.y };
}

function exposeDebugHandle() {
  window.__verdant = {
    get state() { return screen; },
    get level() { return world.state.level; },
    get steps() { return world.state.steps; },
    get seeds() { return world.state.seedsTaken; },
    get explored() { return Math.round(world.exploredPercent()); },
    get player() { return { x: world.state.player.cx, y: world.state.player.cy }; },
    get gate() { return { x: world.state.gate.x, y: world.state.gate.y }; },
    get cleared() { return world.state.cleared; },
    debug: { world, findClickTarget, solveMazeBfs },
  };
}

function runShot(name) {
  const staged = stageShot(name, world);
  screen = staged.screen;
  Object.assign(ui, staged.ui);
  ui.activeButton = null;
  exposeDebugHandle();
  let painted = 0;
  function paint() {
    renderer.draw(world.state, screen, ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toLogical);
  let accumulator = 0;
  let last = performance.now();
  exposeDebugHandle();

  function announce(message) {
    status.textContent = message;
  }

  function startRun() {
    world.resetRun(ui.selectedDifficulty);
    ui.newBest = false;
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.ensure();
    audio.click();
    announce(`Exploring the ${world.state.difficultyName}. Find the golden gate. Par is ${world.state.par} steps.`);
  }

  function onLevelCleared() {
    const result = world.state.lastResult;
    const key = world.state.difficultyKey;
    ui.newBest = false;
    if (result !== null && (ui.bests[key] === null || result.time < ui.bests[key])) {
      ui.bests[key] = result.time;
      saveBest(key, result.time);
      ui.newBest = true;
    }
    audio.gate();
    if (world.state.level >= MAX_LEVEL) {
      screen = SCREEN_COMPLETE;
      announce(`All mazes cleared. Total time ${formatTime(world.state.totalTime)}. Score ${world.state.totalScore}.`);
    } else {
      screen = SCREEN_CLEAR;
      announce(`Maze cleared in ${formatTime(result.time)}, ${result.steps} steps against par ${result.par}. Press Enter for the next maze.`);
    }
  }

  function selectDifficulty(key) {
    if (ui.selectedDifficulty === key) return;
    ui.selectedDifficulty = key;
    world.resetRun(key);
    audio.ensure();
    audio.click();
    announce(`${world.state.difficultyName} selected. Press Enter to start.`);
  }

  function handleClick(click) {
    audio.ensure();
    if (screen === SCREEN_TITLE) {
      const layout = titleLayout();
      for (const box of layout.boxes) {
        if (pointInRect(click.x, click.y, box)) {
          selectDifficulty(box.key);
          return;
        }
      }
      if (pointInRect(click.x, click.y, layout.start)) startRun();
      return;
    }
    if (screen === SCREEN_CLEAR || screen === SCREEN_COMPLETE) {
      confirmAdvance();
      return;
    }
    if (screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
      return;
    }
    // Playing: panel buttons first, then the maze itself.
    for (const button of padButtons()) {
      if (!pointInRect(click.x, click.y, button)) continue;
      if (button.dir !== undefined) {
        world.clearPath();
        const events = world.tryMoveDirection(button.dir);
        if (events & EVENT_BUMP) audio.bump();
      } else if (button.id === 'pause') {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (button.id === 'restart') {
        world.restartLevel();
        announce('Maze restarted.');
      } else if (button.id === 'mute') {
        ui.muted = audio.toggleMute();
      }
      return;
    }
    const cell = renderer.cellAtLogical(world.state, click.x, click.y);
    if (cell !== null && world.state.seen[cellIndex(world.state.cols, cell.x, cell.y)]) {
      if (world.setPathTo(cell.x, cell.y)) audio.click();
    }
  }

  function confirmAdvance() {
    if (screen === SCREEN_TITLE) {
      startRun();
    } else if (screen === SCREEN_CLEAR) {
      world.nextLevel();
      ui.newBest = false;
      screen = SCREEN_PLAY;
      audio.click();
      announce(`Level ${world.state.level}. Par is ${world.state.par} steps.`);
    } else if (screen === SCREEN_COMPLETE) {
      world.resetRun(ui.selectedDifficulty);
      screen = SCREEN_TITLE;
      announce('The Verdant Vault. Choose a garden and press Enter.');
    } else if (screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) ui.muted = audio.toggleMute();
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_DIFF_1) selectDifficulty(DIFFICULTIES[0].key);
      else if (actions & ACTION_DIFF_2) selectDifficulty(DIFFICULTIES[1].key);
      else if (actions & ACTION_DIFF_3) selectDifficulty(DIFFICULTIES[2].key);
      if (actions & ACTION_CONFIRM) startRun();
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (actions & ACTION_RESTART) {
        world.restartLevel();
        announce('Maze restarted.');
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_RESTART) {
        world.restartLevel();
        screen = SCREEN_PLAY;
        announce('Maze restarted.');
      } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (screen === SCREEN_CLEAR || screen === SCREEN_COMPLETE) {
      if (actions & ACTION_CONFIRM) confirmAdvance();
    }
    for (const click of input.takeClicks()) handleClick(click);
  }

  /** The held direction: keyboard first, then a held pad button. */
  function heldDirection() {
    const keyDir = input.direction();
    if (keyDir !== -1) {
      ui.activeButton = null;
      return keyDir;
    }
    const pointer = input.pointer();
    ui.activeButton = null;
    if (pointer.down && screen === SCREEN_PLAY) {
      for (const button of padButtons()) {
        if (button.dir !== undefined && pointInRect(pointer.x, pointer.y, button)) {
          ui.activeButton = button.id;
          return button.dir;
        }
      }
    }
    return -1;
  }

  function step() {
    const events = world.update(STEP, heldDirection());
    if (events & EVENT_STEP) audio.step();
    if (events & EVENT_SEED) {
      audio.seed();
      announce(`Moonseed gathered. ${world.state.seedsTaken} of ${world.state.seedsTotal}.`);
    }
    if (events & EVENT_BUMP) audio.bump();
    if (events & EVENT_GATE) onLevelCleared();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const frameDt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    ui.animTime += frameDt;
    handleActions();
    if (screen === SCREEN_PLAY) {
      accumulator += frameDt;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      ui.activeButton = null;
    }
    renderer.draw(world.state, screen, ui);
  }

  // Leaving the tab pauses a running maze rather than letting the clock run.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  world.resetRun(ui.selectedDifficulty);
  announce('The Verdant Vault. Choose a garden with 1, 2 or 3, then press Enter to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
