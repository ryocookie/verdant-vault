// Maze growing and solving for The Verdant Vault. A maze is a flat array
// of cells, each holding its four hedge walls. Generation is an iterative
// recursive backtracker; a braiding pass knocks a few dead ends open into
// loops so a wrong turn can sometimes circle back. Breadth-first search
// gives the par step count, click-to-walk paths and the shot autopilot.

/** The four ways out of a cell: index 0 up, 1 right, 2 down, 3 left. */
export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opp: 's', name: 'up' },
  { dx: 1, dy: 0, wall: 'e', opp: 'w', name: 'right' },
  { dx: 0, dy: 1, wall: 's', opp: 'n', name: 'down' },
  { dx: -1, dy: 0, wall: 'w', opp: 'e', name: 'left' },
];

export function cellIndex(cols, x, y) {
  return y * cols + x;
}

export function cellAt(cells, cols, x, y) {
  return cells[cellIndex(cols, x, y)];
}

function makeCell(x, y) {
  return { x, y, walls: { n: true, e: true, s: true, w: true } };
}

function inBounds(cols, rows, x, y) {
  return x >= 0 && y >= 0 && x < cols && y < rows;
}

/** Knock down the hedge between (x,y) and its neighbour in direction dir. */
export function removeWallBetween(cells, cols, x, y, dirIndex) {
  const dir = DIRS[dirIndex];
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  cellAt(cells, cols, x, y).walls[dir.wall] = false;
  cellAt(cells, cols, nx, ny).walls[dir.opp] = false;
}

/**
 * Grow a perfect maze with the recursive backtracker (iterative, so big
 * gardens cannot overflow the stack). Every cell ends up reachable and
 * exactly one route joins any two cells — until braidMaze loosens it.
 */
export function generateMaze(cols, rows, random) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) cells.push(makeCell(x, y));
  }
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: 0 }];
  visited[0] = 1;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (let d = 0; d < DIRS.length; d += 1) {
      const nx = current.x + DIRS[d].dx;
      const ny = current.y + DIRS[d].dy;
      if (inBounds(cols, rows, nx, ny) && !visited[cellIndex(cols, nx, ny)]) options.push(d);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dirIndex = options[Math.floor(random() * options.length)];
    removeWallBetween(cells, cols, current.x, current.y, dirIndex);
    const next = { x: current.x + DIRS[dirIndex].dx, y: current.y + DIRS[dirIndex].dy };
    visited[cellIndex(cols, next.x, next.y)] = 1;
    stack.push(next);
  }
  return cells;
}

/** How many hedges still stand around a cell; three means a dead end. */
export function wallCount(cell) {
  return (cell.walls.n ? 1 : 0) + (cell.walls.e ? 1 : 0) + (cell.walls.s ? 1 : 0) + (cell.walls.w ? 1 : 0);
}

/**
 * Braid the maze: with the given chance, open one wall of a dead end so
 * the garden gains a few loops. Loops reward a player who keeps their
 * bearings instead of punishing every wrong turn with a full backtrack.
 */
export function braidMaze(cells, cols, rows, random, chance) {
  for (const cell of cells) {
    if (wallCount(cell) !== 3) continue;
    if (random() >= chance) continue;
    const closed = [];
    for (let d = 0; d < DIRS.length; d += 1) {
      const nx = cell.x + DIRS[d].dx;
      const ny = cell.y + DIRS[d].dy;
      if (inBounds(cols, rows, nx, ny) && cell.walls[DIRS[d].wall]) closed.push(d);
    }
    if (closed.length === 0) continue;
    removeWallBetween(cells, cols, cell.x, cell.y, closed[Math.floor(random() * closed.length)]);
  }
}

/** The neighbours of (x,y) reachable without crossing a hedge. */
export function openNeighbors(cells, cols, rows, x, y) {
  const cell = cellAt(cells, cols, x, y);
  const result = [];
  for (let d = 0; d < DIRS.length; d += 1) {
    if (cell.walls[DIRS[d].wall]) continue;
    const nx = x + DIRS[d].dx;
    const ny = y + DIRS[d].dy;
    if (inBounds(cols, rows, nx, ny)) result.push({ x: nx, y: ny, dir: d });
  }
  return result;
}

/** Breadth-first distances from one cell; -1 where a cell cannot be reached. */
export function bfsDistances(cells, cols, rows, from) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const queue = [{ x: from.x, y: from.y }];
  dist[cellIndex(cols, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const nextDist = dist[cellIndex(cols, current.x, current.y)] + 1;
    for (const next of openNeighbors(cells, cols, rows, current.x, current.y)) {
      const index = cellIndex(cols, next.x, next.y);
      if (dist[index] !== -1) continue;
      dist[index] = nextDist;
      queue.push(next);
    }
  }
  return dist;
}

/**
 * The shortest walking route from one cell to another, both ends included,
 * or null when no route exists. Its length minus one is the par step count.
 */
export function solveMazeBfs(cells, cols, rows, from, to) {
  if (from.x === to.x && from.y === to.y) return [{ x: from.x, y: from.y }];
  const prev = new Int32Array(cols * rows).fill(-2);
  const queue = [{ x: from.x, y: from.y }];
  prev[cellIndex(cols, from.x, from.y)] = -1;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const next of openNeighbors(cells, cols, rows, current.x, current.y)) {
      const index = cellIndex(cols, next.x, next.y);
      if (prev[index] !== -2) continue;
      prev[index] = cellIndex(cols, current.x, current.y);
      if (next.x === to.x && next.y === to.y) {
        const path = [];
        let cursor = index;
        while (cursor !== -1) {
          path.push({ x: cursor % cols, y: Math.floor(cursor / cols) });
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
 * Scatter moonseeds into dead ends worth detouring for: farthest from the
 * start first, kept a few cells apart so they spread across the garden.
 * Gardens short on dead ends fall back to their farthest cells.
 */
export function placeMoonseeds(cells, cols, rows, start, gate, count, random) {
  const dist = bfsDistances(cells, cols, rows, start);
  const isSpecial = (x, y) => (x === start.x && y === start.y) || (x === gate.x && y === gate.y);
  const deadEnds = [];
  const farCells = [];
  for (const cell of cells) {
    if (isSpecial(cell.x, cell.y)) continue;
    const d = dist[cellIndex(cols, cell.x, cell.y)];
    if (d < 4) continue;
    farCells.push({ x: cell.x, y: cell.y, d });
    if (wallCount(cell) === 3) deadEnds.push({ x: cell.x, y: cell.y, d });
  }
  const byFar = (a, b) => b.d - a.d || random() - 0.5;
  deadEnds.sort(byFar);
  farCells.sort(byFar);
  const chosen = [];
  const farEnough = (spot) => chosen.every((other) => Math.abs(other.x - spot.x) + Math.abs(other.y - spot.y) >= 4);
  for (const pool of [deadEnds, farCells]) {
    for (const spot of pool) {
      if (chosen.length >= count) break;
      if (chosen.some((other) => other.x === spot.x && other.y === spot.y)) continue;
      if (!farEnough(spot)) continue;
      chosen.push({ x: spot.x, y: spot.y, taken: false });
    }
    if (chosen.length >= count) break;
  }
  return chosen;
}
