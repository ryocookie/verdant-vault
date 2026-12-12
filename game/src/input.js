// Keyboard and pointer input for The Verdant Vault. Held keys give a
// walking direction (the most recently pressed one wins, so turning a
// corner feels immediate); one-shot presses — confirm, pause, restart,
// mute, difficulty picks — are queued as bit flags and taken once by the
// loop. Pointer presses are converted to logical field coordinates and
// queued as clicks, with the live pointer position kept for the on-screen
// direction pad.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;
export const ACTION_DIFF_1 = 16;
export const ACTION_DIFF_2 = 32;
export const ACTION_DIFF_3 = 64;

const KEY_DIRS = new Map([
  ['ArrowUp', 0], ['KeyW', 0],
  ['ArrowRight', 1], ['KeyD', 1],
  ['ArrowDown', 2], ['KeyS', 2],
  ['ArrowLeft', 3], ['KeyA', 3],
]);
const CONFIRM_KEYS = new Set(['Space', 'Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const DIFF_KEYS = new Map([['Digit1', ACTION_DIFF_1], ['Digit2', ACTION_DIFF_2], ['Digit3', ACTION_DIFF_3]]);

export function createInput(canvas, toLogical) {
  const heldDirs = [];
  let actions = 0;
  let clicks = [];
  const pointer = { x: -1, y: -1, down: false };

  function pressDir(dir) {
    const at = heldDirs.indexOf(dir);
    if (at !== -1) heldDirs.splice(at, 1);
    heldDirs.push(dir);
  }

  function releaseDir(dir) {
    const at = heldDirs.indexOf(dir);
    if (at !== -1) heldDirs.splice(at, 1);
  }

  window.addEventListener('keydown', (event) => {
    if (KEY_DIRS.has(event.code)) {
      pressDir(KEY_DIRS.get(event.code));
    } else if (CONFIRM_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyR') {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (event.code === 'KeyM') {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (DIFF_KEYS.has(event.code)) {
      if (!event.repeat) actions |= DIFF_KEYS.get(event.code);
    } else {
      return;
    }
    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    if (KEY_DIRS.has(event.code)) releaseDir(KEY_DIRS.get(event.code));
  });

  // A key released while the tab is hidden never sends keyup: let go of
  // everything on blur so the lantern-bearer does not walk on alone.
  window.addEventListener('blur', () => {
    heldDirs.length = 0;
    pointer.down = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    const point = toLogical(event.clientX, event.clientY);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.down = true;
    clicks.push(point);
    event.preventDefault();
  });
  canvas.addEventListener('pointermove', (event) => {
    const point = toLogical(event.clientX, event.clientY);
    pointer.x = point.x;
    pointer.y = point.y;
  });
  window.addEventListener('pointerup', () => {
    pointer.down = false;
  });

  return {
    /** The walking direction being held (a DIRS index), or -1 for none. */
    direction() {
      return heldDirs.length === 0 ? -1 : heldDirs[heldDirs.length - 1];
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Logical-coordinate clicks since the last call. */
    takeClicks() {
      const taken = clicks;
      clicks = [];
      return taken;
    },
    /** The live pointer in logical coordinates, for the direction pad. */
    pointer() {
      return pointer;
    },
  };
}
