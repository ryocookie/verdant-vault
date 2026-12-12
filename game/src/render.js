// Drawing only for The Verdant Vault: the world's state and the current
// screen in, pixels out. The 1280x720 field is scaled to fit the window
// and centred. The maze view (left) paints stone paths, leafy hedges,
// the lantern's fog and glow, moonseeds, the golden gate with its beam
// and drifting fireflies; the panel (right) paints the big clock and
// step counter, the minimap that fills as you explore, stats, legend
// and the on-screen direction pad. Button rectangles live here so the
// pointer handling in main.js clicks exactly what is drawn.
import { DIFFICULTIES, FIELD, FONT, LANTERN, LAYOUT, MAX_LEVEL, PALETTE, formatTime } from './config.js';
import { cellHash } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'playing';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_CLEAR = 'clear';
export const SCREEN_COMPLETE = 'complete';

export function pointInRect(x, y, rect) {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

const PANEL_INNER_X = LAYOUT.panel.x + 16;
const PANEL_INNER_W = LAYOUT.panel.width - 32;
const PAD_BUTTON = 44;

/** The on-screen direction pad and panel action buttons, bottom of the panel. */
export function padButtons() {
  const top = LAYOUT.panel.y + LAYOUT.panel.height - 16 - (PAD_BUTTON * 3 + 8);
  const cx = PANEL_INNER_X + 92;
  const actionX = PANEL_INNER_X + 196;
  return [
    { id: 'up', dir: 0, x: cx - PAD_BUTTON / 2, y: top, w: PAD_BUTTON, h: PAD_BUTTON },
    { id: 'left', dir: 3, x: cx - PAD_BUTTON - 4 - PAD_BUTTON / 2, y: top + PAD_BUTTON + 4, w: PAD_BUTTON, h: PAD_BUTTON },
    { id: 'right', dir: 1, x: cx + PAD_BUTTON / 2 + 4, y: top + PAD_BUTTON + 4, w: PAD_BUTTON, h: PAD_BUTTON },
    { id: 'down', dir: 2, x: cx - PAD_BUTTON / 2, y: top + (PAD_BUTTON + 4) * 2, w: PAD_BUTTON, h: PAD_BUTTON },
    { id: 'pause', x: actionX, y: top, w: 148, h: 40 },
    { id: 'restart', x: actionX, y: top + 48, w: 148, h: 40 },
    { id: 'mute', x: actionX, y: top + 96, w: 148, h: 40 },
  ];
}

/** The title panel's geometry: difficulty boxes and the start button. */
export function titleLayout() {
  const view = LAYOUT.mazeView;
  const panel = { x: view.x + (view.width - 660) / 2, y: view.y + (view.height - 540) / 2, w: 660, h: 540 };
  const boxW = 196;
  const boxH = 118;
  const gap = 12;
  const boxesX = panel.x + (panel.w - (boxW * 3 + gap * 2)) / 2;
  const boxesY = panel.y + 158;
  const boxes = DIFFICULTIES.map((difficulty, i) => ({
    id: `diff:${difficulty.key}`,
    key: difficulty.key,
    x: boxesX + i * (boxW + gap),
    y: boxesY,
    w: boxW,
    h: boxH,
  }));
  const start = { id: 'start', x: panel.x + (panel.w - 300) / 2, y: panel.y + panel.h - 76, w: 300, h: 50 };
  return { panel, boxes, start };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Client (mouse) coordinates to logical field coordinates. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  /** Where the maze sits inside its view: square cells, centred. */
  function mazeGeometry(state) {
    const box = LAYOUT.mazeView;
    const cell = Math.floor(Math.min(box.width / state.cols, box.height / state.rows));
    return {
      cell,
      ox: box.x + Math.floor((box.width - cell * state.cols) / 2),
      oy: box.y + Math.floor((box.height - cell * state.rows) / 2),
    };
  }

  function cellCenterLogical(state, x, y) {
    const geo = mazeGeometry(state);
    return { x: geo.ox + (x + 0.5) * geo.cell, y: geo.oy + (y + 0.5) * geo.cell };
  }

  /** The maze cell under a logical point, or null outside the hedges. */
  function cellAtLogical(state, lx, ly) {
    const geo = mazeGeometry(state);
    const x = Math.floor((lx - geo.ox) / geo.cell);
    const y = Math.floor((ly - geo.oy) / geo.cell);
    if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return null;
    return { x, y };
  }

  function text(value, x, y, size, color, align, bold) {
    context.font = `${bold ? '700 ' : ''}${size}px ${FONT}`;
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function roundedRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawBackdrop(animTime) {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.duskTop);
    gradient.addColorStop(0.55, PALETTE.duskMid);
    gradient.addColorStop(1, PALETTE.duskLow);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Early stars over the garden wall.
    for (let i = 0; i < 46; i += 1) {
      const sx = cellHash(i, 3, 11) * FIELD.width;
      const sy = cellHash(i, 5, 13) * 120;
      const twinkle = 0.35 + 0.4 * Math.abs(Math.sin(animTime * 0.7 + i * 1.7));
      context.fillStyle = `rgba(230,238,255,${twinkle.toFixed(3)})`;
      context.fillRect(sx, sy, 2, 2);
    }
  }

  function drawHeader(state, ui) {
    context.textBaseline = 'middle';
    text('THE VERDANT VAULT', 24, 30, 21, PALETTE.text, 'left', true);
    text('a lantern-lit hedge maze at dusk', 252, 31, 13, PALETTE.muted, 'left', false);
    const right = `${state.difficultyName} · Level ${state.level} of ${MAX_LEVEL} · ${ui.muted ? 'sound off' : 'sound on'} (M)`;
    text(right, FIELD.width - 24, 30, 14, PALETTE.muted, 'right', false);
  }

  function drawStoneFloors(state, geo) {
    const { cell, ox, oy } = geo;
    for (let y = 0; y < state.rows; y += 1) {
      for (let x = 0; x < state.cols; x += 1) {
        const px = ox + x * cell;
        const py = oy + y * cell;
        context.fillStyle = (x + y) % 2 === 0 ? PALETTE.pathLight : PALETTE.pathDark;
        context.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        context.fillStyle = 'rgba(0,0,0,0.10)';
        for (let k = 0; k < 2; k += 1) {
          const fx = px + 4 + cellHash(x, y, 20 + k) * (cell - 8);
          const fy = py + 4 + cellHash(x, y, 30 + k) * (cell - 8);
          context.fillRect(fx, fy, 3, 2);
        }
        context.strokeStyle = PALETTE.pathLine;
        context.lineWidth = 1;
        context.strokeRect(px + 1.5, py + 1.5, cell - 3, cell - 3);
      }
    }
    // The gate's own paving glows gold under the arch.
    const gx = ox + state.gate.x * cell;
    const gy = oy + state.gate.y * cell;
    context.fillStyle = 'rgba(242,201,76,0.35)';
    context.fillRect(gx + 1, gy + 1, cell - 2, cell - 2);
  }

  function drawHedgeSegment(x, y, w, h, saltA, saltB) {
    context.fillStyle = PALETTE.hedgeBase;
    context.fillRect(x, y, w, h);
    context.fillStyle = PALETTE.hedgeHighlight;
    if (w > h) context.fillRect(x, y, w, 2);
    else context.fillRect(x, y, 2, h);
    const dots = 7;
    for (let k = 0; k < dots; k += 1) {
      const dx = x + 2 + cellHash(saltA, saltB, 40 + k) * Math.max(1, w - 5);
      const dy = y + 2 + cellHash(saltA, saltB, 60 + k) * Math.max(1, h - 5);
      context.fillStyle = k % 3 === 0 ? PALETTE.hedgeLeafLight : PALETTE.hedgeLeaf;
      context.beginPath();
      context.arc(dx, dy, 1.6 + cellHash(saltA, saltB, 80 + k) * 1.8, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawHedges(state, geo) {
    const { cell, ox, oy } = geo;
    const t = Math.max(6, Math.round(cell * 0.30));
    for (let y = 0; y < state.rows; y += 1) {
      for (let x = 0; x < state.cols; x += 1) {
        const walls = state.cells[y * state.cols + x].walls;
        const px = ox + x * cell;
        const py = oy + y * cell;
        if (walls.e) drawHedgeSegment(px + cell - t / 2, py - t / 2, t, cell + t, x * 2 + 1, y);
        if (walls.s) drawHedgeSegment(px - t / 2, py + cell - t / 2, cell + t, t, x, y * 2 + 1);
        if (y === 0 && walls.n) drawHedgeSegment(px - t / 2, py - t / 2, cell + t, t, x, -1);
        if (x === 0 && walls.w) drawHedgeSegment(px - t / 2, py - t / 2, t, cell + t, -1, y);
      }
    }
    // Leafy blobs where hedges meet, so corners read as grown, not drawn.
    for (let gy = 0; gy <= state.rows; gy += 1) {
      for (let gx = 0; gx <= state.cols; gx += 1) {
        const px = ox + gx * cell;
        const py = oy + gy * cell;
        context.fillStyle = PALETTE.hedgeDark;
        context.beginPath();
        context.arc(px, py, t * 0.60, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = PALETTE.hedgeLeaf;
        context.beginPath();
        context.arc(px - t * 0.18, py - t * 0.18, t * 0.22, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawMoonseeds(state, geo, animTime) {
    const { cell, ox, oy } = geo;
    for (const seed of state.seeds) {
      if (seed.taken) continue;
      if (!state.seen[seed.y * state.cols + seed.x]) continue;
      const cx = ox + (seed.x + 0.5) * cell;
      const cy = oy + (seed.y + 0.5) * cell;
      const pulse = 0.85 + 0.15 * Math.sin(animTime * 3 + seed.x * 1.3 + seed.y);
      const glow = context.createRadialGradient(cx, cy, 1, cx, cy, cell * 0.46 * pulse);
      glow.addColorStop(0, 'rgba(180,245,255,0.75)');
      glow.addColorStop(0.4, 'rgba(111,227,255,0.30)');
      glow.addColorStop(1, 'rgba(111,227,255,0)');
      context.fillStyle = glow;
      context.fillRect(cx - cell * 0.5, cy - cell * 0.5, cell, cell);
      context.fillStyle = PALETTE.seedCore;
      context.beginPath();
      context.arc(cx, cy, Math.max(3, cell * 0.15 * pulse), 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = PALETTE.seedGlow;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(cx, cy, Math.max(4.5, cell * 0.22 * pulse), 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawGateArch(state, geo, animTime) {
    const { cell, ox, oy } = geo;
    const gx = ox + state.gate.x * cell;
    const gy = oy + state.gate.y * cell;
    const seen = state.seen[state.gate.y * state.cols + state.gate.x] === 1;
    // Inner glow behind the arch.
    const inner = context.createRadialGradient(gx + cell / 2, gy + cell * 0.62, 2, gx + cell / 2, gy + cell * 0.62, cell * 0.55);
    inner.addColorStop(0, 'rgba(255,233,168,0.85)');
    inner.addColorStop(1, 'rgba(242,201,76,0)');
    context.fillStyle = inner;
    context.fillRect(gx, gy, cell, cell);
    // Two pillars and a lintel of golden stone.
    const pillarW = Math.max(4, cell * 0.17);
    context.fillStyle = PALETTE.gateGold;
    context.fillRect(gx + cell * 0.08, gy + cell * 0.30, pillarW, cell * 0.66);
    context.fillRect(gx + cell * 0.92 - pillarW, gy + cell * 0.30, pillarW, cell * 0.66);
    context.fillRect(gx + cell * 0.04, gy + cell * 0.16, cell * 0.92, Math.max(4, cell * 0.16));
    context.fillStyle = PALETTE.gateGoldLight;
    context.fillRect(gx + cell * 0.08, gy + cell * 0.30, 2, cell * 0.66);
    context.fillRect(gx + cell * 0.04, gy + cell * 0.16, cell * 0.92, 2);
    // Keystone diamond.
    const kx = gx + cell / 2;
    const ky = gy + cell * 0.24;
    const kr = Math.max(3, cell * 0.09);
    context.beginPath();
    context.moveTo(kx, ky - kr);
    context.lineTo(kx + kr, ky);
    context.lineTo(kx, ky + kr);
    context.lineTo(kx - kr, ky);
    context.closePath();
    context.fill();
    if (seen) {
      context.textBaseline = 'middle';
      text('EXIT', kx, gy + cell * 0.08, Math.max(9, cell * 0.26), PALETTE.gateGoldLight, 'center', true);
    }
    void animTime;
  }

  function drawPlayer(state, geo, animTime) {
    const { cell, ox, oy } = geo;
    const player = state.player;
    const px = ox + (player.rx + 0.5) * cell;
    const bob = player.moving ? Math.sin(animTime * 18) * 1.4 : Math.sin(animTime * 2) * 0.7;
    const py = oy + (player.ry + 0.5) * cell + bob;
    const s = cell * 0.64;
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.30)';
    context.beginPath();
    context.ellipse(px, py + s * 0.42, s * 0.30, s * 0.11, 0, 0, Math.PI * 2);
    context.fill();
    // Cloak body.
    context.fillStyle = PALETTE.playerCloak;
    roundedRect(px - s * 0.30, py - s * 0.06, s * 0.60, s * 0.48, s * 0.16);
    context.fill();
    context.fillStyle = PALETTE.playerCloakDark;
    context.fillRect(px - s * 0.30, py + s * 0.30, s * 0.60, s * 0.10);
    // Hood and face.
    context.fillStyle = PALETTE.playerCloakDark;
    context.beginPath();
    context.arc(px, py - s * 0.20, s * 0.26, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.playerSkin;
    context.beginPath();
    context.arc(px, py - s * 0.17, s * 0.17, 0, Math.PI * 2);
    context.fill();
    // The lantern, held toward the facing direction.
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const facing = dirs[player.facing] || dirs[1];
    const lx = px + facing[0] * s * 0.38;
    const ly = py + s * 0.08 + facing[1] * s * 0.20;
    const glow = context.createRadialGradient(lx, ly, 1, lx, ly, s * 0.5);
    glow.addColorStop(0, 'rgba(255,224,150,0.85)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    context.fillStyle = glow;
    context.fillRect(lx - s * 0.5, ly - s * 0.5, s, s);
    context.fillStyle = PALETTE.gateGold;
    context.fillRect(lx - 3.5, ly - 4.5, 7, 9);
    context.fillStyle = '#fff6d8';
    context.fillRect(lx - 2, ly - 2.5, 4, 5);
  }

  function drawFogAndGlow(state, geo, animTime) {
    const { cell, ox, oy } = geo;
    const player = state.player;
    const radius = LANTERN.radius;
    for (let y = 0; y < state.rows; y += 1) {
      for (let x = 0; x < state.cols; x += 1) {
        const index = y * state.cols + x;
        const dx = x - player.rx;
        const dy = y - player.ry;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (!state.seen[index]) {
          context.fillStyle = PALETTE.fogUnseen;
          context.fillRect(ox + x * cell, oy + y * cell, cell, cell);
        } else {
          const alpha = Math.min(0.34, Math.max(0, (dist - radius + 0.7) / 1.3) * 0.34);
          if (alpha > 0.01) {
            context.fillStyle = `rgba(8,10,26,${alpha.toFixed(3)})`;
            context.fillRect(ox + x * cell, oy + y * cell, cell, cell);
          }
        }
      }
    }
    // The lantern's warm pool of light.
    const px = ox + (player.rx + 0.5) * cell;
    const py = oy + (player.ry + 0.5) * cell;
    const glow = context.createRadialGradient(px, py, 2, px, py, cell * 3.4);
    glow.addColorStop(0, PALETTE.lanternCore);
    glow.addColorStop(0.45, PALETTE.lanternGlow);
    glow.addColorStop(1, 'rgba(255,180,80,0)');
    context.globalCompositeOperation = 'lighter';
    context.fillStyle = glow;
    const box = LAYOUT.mazeView;
    context.fillRect(box.x, box.y, box.width, box.height);
    // The gate's beam, rising over the hedges so the way out can be found.
    const gx = ox + (state.gate.x + 0.5) * cell;
    const gy = oy + (state.gate.y + 0.5) * cell;
    const pulse = 0.24 + 0.07 * Math.sin(animTime * 2.2);
    const beam = context.createLinearGradient(0, gy, 0, box.y);
    beam.addColorStop(0, `rgba(255,215,110,${pulse.toFixed(3)})`);
    beam.addColorStop(1, 'rgba(255,215,110,0)');
    context.fillStyle = beam;
    context.beginPath();
    context.moveTo(gx - cell * 0.22, gy);
    context.lineTo(gx + cell * 0.22, gy);
    context.lineTo(gx + cell * 0.42, box.y);
    context.lineTo(gx - cell * 0.42, box.y);
    context.closePath();
    context.fill();
    const halo = context.createRadialGradient(gx, gy, 2, gx, gy, cell * 1.1);
    halo.addColorStop(0, `rgba(255,225,140,${(pulse + 0.18).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(255,215,110,0)');
    context.fillStyle = halo;
    context.fillRect(gx - cell * 1.1, gy - cell * 1.1, cell * 2.2, cell * 2.2);
    context.globalCompositeOperation = 'source-over';
  }

  function drawFireflies(animTime) {
    const box = LAYOUT.mazeView;
    for (let i = 0; i < 22; i += 1) {
      const baseX = box.x + cellHash(i, 7, 101) * box.width;
      const baseY = box.y + cellHash(i, 9, 103) * box.height;
      const fx = baseX + Math.sin(animTime * 0.5 + i * 2.1) * 16;
      const fy = baseY + Math.cos(animTime * 0.4 + i * 1.3) * 12;
      const alpha = 0.20 + 0.55 * Math.abs(Math.sin(animTime * 0.9 + i * 1.9));
      context.fillStyle = `rgba(255,233,168,${(alpha * 0.35).toFixed(3)})`;
      context.beginPath();
      context.arc(fx, fy, 4, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = `rgba(255,240,190,${alpha.toFixed(3)})`;
      context.beginPath();
      context.arc(fx, fy, 1.7, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawMazeView(state, animTime) {
    const box = LAYOUT.mazeView;
    const geo = mazeGeometry(state);
    context.save();
    roundedRect(box.x, box.y, box.width, box.height, 10);
    context.clip();
    context.fillStyle = PALETTE.soil;
    context.fillRect(box.x, box.y, box.width, box.height);
    drawStoneFloors(state, geo);
    drawHedges(state, geo);
    drawMoonseeds(state, geo, animTime);
    drawGateArch(state, geo, animTime);
    drawPlayer(state, geo, animTime);
    drawFogAndGlow(state, geo, animTime);
    drawFireflies(animTime);
    // Vignette to settle the dusk mood.
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const vignette = context.createRadialGradient(cx, cy, 240, cx, cy, 560);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.30)');
    context.fillStyle = vignette;
    context.fillRect(box.x, box.y, box.width, box.height);
    context.restore();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    roundedRect(box.x, box.y, box.width, box.height, 10);
    context.stroke();
    context.strokeStyle = 'rgba(242,201,76,0.30)';
    context.lineWidth = 1;
    roundedRect(box.x + 3, box.y + 3, box.width - 6, box.height - 6, 8);
    context.stroke();
  }

  function drawMinimap(state, x, y) {
    const mmCell = Math.max(4, Math.floor(Math.min(PANEL_INNER_W / state.cols, 196 / state.rows)));
    const mmW = mmCell * state.cols;
    const mmH = mmCell * state.rows;
    const ox = x + Math.floor((PANEL_INNER_W - mmW) / 2);
    context.fillStyle = PALETTE.panelInset;
    context.fillRect(ox - 4, y - 4, mmW + 8, mmH + 8);
    for (let cy = 0; cy < state.rows; cy += 1) {
      for (let cx = 0; cx < state.cols; cx += 1) {
        const seen = state.seen[cy * state.cols + cx] === 1;
        context.fillStyle = seen ? PALETTE.mapSeen : PALETTE.mapUnseen;
        context.fillRect(ox + cx * mmCell, y + cy * mmCell, mmCell, mmCell);
        if (seen) {
          const walls = state.cells[cy * state.cols + cx].walls;
          context.strokeStyle = PALETTE.mapWall;
          context.lineWidth = 1.4;
          context.beginPath();
          if (walls.e) {
            context.moveTo(ox + (cx + 1) * mmCell, y + cy * mmCell);
            context.lineTo(ox + (cx + 1) * mmCell, y + (cy + 1) * mmCell);
          }
          if (walls.s) {
            context.moveTo(ox + cx * mmCell, y + (cy + 1) * mmCell);
            context.lineTo(ox + (cx + 1) * mmCell, y + (cy + 1) * mmCell);
          }
          context.stroke();
        }
      }
    }
    // Moonseeds once their cell has been seen.
    for (const seed of state.seeds) {
      if (seed.taken || !state.seen[seed.y * state.cols + seed.x]) continue;
      context.fillStyle = PALETTE.seedGlow;
      context.beginPath();
      context.arc(ox + (seed.x + 0.5) * mmCell, y + (seed.y + 0.5) * mmCell, Math.max(2, mmCell * 0.22), 0, Math.PI * 2);
      context.fill();
    }
    // The gate marker appears once its cell has been seen.
    if (state.seen[state.gate.y * state.cols + state.gate.x]) {
      const gx = ox + (state.gate.x + 0.5) * mmCell;
      const gy = y + (state.gate.y + 0.5) * mmCell;
      const r = Math.max(3.5, mmCell * 0.36);
      context.fillStyle = PALETTE.gateGold;
      context.beginPath();
      context.moveTo(gx, gy - r);
      context.lineTo(gx + r, gy);
      context.lineTo(gx, gy + r);
      context.lineTo(gx - r, gy);
      context.closePath();
      context.fill();
    }
    // The lantern-bearer.
    const px = ox + (state.player.rx + 0.5) * mmCell;
    const py = y + (state.player.ry + 0.5) * mmCell;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(px, py, Math.max(3, mmCell * 0.30), 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.gateGold;
    context.beginPath();
    context.arc(px, py, Math.max(2, mmCell * 0.20), 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.strokeRect(ox - 4.5, y - 4.5, mmW + 9, mmH + 9);
    return mmH;
  }

  function drawPadButton(button, active) {
    context.fillStyle = active ? '#2a3654' : PALETTE.panelInset;
    roundedRect(button.x, button.y, button.w, button.h, 8);
    context.fill();
    context.strokeStyle = active ? PALETTE.accent : PALETTE.panelBorder;
    context.lineWidth = active ? 2 : 1;
    context.stroke();
    const cx = button.x + button.w / 2;
    const cy = button.y + button.h / 2;
    if (button.dir !== undefined) {
      const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      const d = dirs[button.dir];
      const r = 9;
      context.fillStyle = PALETTE.text;
      context.beginPath();
      context.moveTo(cx + d[0] * r, cy + d[1] * r);
      context.lineTo(cx - d[1] * r * 0.7 - d[0] * r * 0.5, cy + d[0] * r * 0.7 - d[1] * r * 0.5);
      context.lineTo(cx + d[1] * r * 0.7 - d[0] * r * 0.5, cy - d[0] * r * 0.7 - d[1] * r * 0.5);
      context.closePath();
      context.fill();
    } else {
      const labels = { pause: 'Pause · P', restart: 'Restart · R', mute: 'Mute · M' };
      context.textBaseline = 'middle';
      text(labels[button.id] || button.id, cx, cy + 1, 14, PALETTE.text, 'center', true);
    }
  }

  function drawPanel(state, ui) {
    const panel = LAYOUT.panel;
    context.fillStyle = PALETTE.panel;
    roundedRect(panel.x, panel.y, panel.width, panel.height, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    context.stroke();

    let y = panel.y + 18;
    context.textBaseline = 'top';
    // The clock and the counter, big enough to read across the room.
    text('TIME', PANEL_INNER_X, y, 12, PALETTE.muted, 'left', true);
    text('STEPS', PANEL_INNER_X + 176, y, 12, PALETTE.muted, 'left', true);
    text(formatTime(state.elapsed), PANEL_INNER_X, y + 15, 34, PALETTE.accent, 'left', true);
    text(String(state.steps), PANEL_INNER_X + 176, y + 15, 34, PALETTE.text, 'left', true);
    y += 56;
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(PANEL_INNER_X, y);
    context.lineTo(PANEL_INNER_X + PANEL_INNER_W, y);
    context.stroke();
    y += 8;

    const explored = Math.round((state.seenCount / (state.cols * state.rows)) * 100);
    text('MAP — FILLS AS YOU EXPLORE', PANEL_INNER_X, y, 12.5, PALETTE.text, 'left', true);
    text(`${explored}%`, PANEL_INNER_X + PANEL_INNER_W, y - 2, 16, PALETTE.accent, 'right', true);
    y += 18;
    const mmH = drawMinimap(state, PANEL_INNER_X, y);
    y += mmH + 12;

    const best = ui.bests[state.difficultyKey];
    const rows = [
      ['Moonseeds', `${state.seedsTaken} / ${state.seedsTotal}`],
      ['Par steps', String(state.par)],
      [`Best (${state.difficultyName})`, best === null || best === undefined ? '—' : formatTime(best)],
      ['Score', String(state.totalScore)],
    ];
    for (const [label, value] of rows) {
      text(label, PANEL_INNER_X, y, 14.5, PALETTE.muted, 'left', false);
      text(value, PANEL_INNER_X + PANEL_INNER_W, y, 14.5, PALETTE.text, 'right', true);
      y += 20;
    }
    y += 2;
    // Legend: the three marks a player hunts for.
    const legend = [
      ['gate', 'Golden gate — the way out'],
      ['seed', 'Moonseed — gather from dead ends'],
      ['you', 'You, the lantern-bearer'],
    ];
    for (const [kind, label] of legend) {
      const ix = PANEL_INNER_X + 8;
      const iy = y + 8;
      if (kind === 'gate') {
        context.fillStyle = PALETTE.gateGold;
        context.beginPath();
        context.moveTo(ix, iy - 6);
        context.lineTo(ix + 6, iy);
        context.lineTo(ix, iy + 6);
        context.lineTo(ix - 6, iy);
        context.closePath();
        context.fill();
      } else if (kind === 'seed') {
        context.fillStyle = PALETTE.seedCore;
        context.beginPath();
        context.arc(ix, iy, 4, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = PALETTE.seedGlow;
        context.stroke();
      } else {
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(ix, iy, 5, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = PALETTE.gateGold;
        context.beginPath();
        context.arc(ix, iy, 3, 0, Math.PI * 2);
        context.fill();
      }
      text(label, PANEL_INNER_X + 24, y, 13, PALETTE.muted, 'left', false);
      y += 18;
    }
    y += 2;
    text('Arrows / WASD — walk, hold to keep going', PANEL_INNER_X, y, 12, PALETTE.muted, 'left', false);
    y += 15;
    text('Click a seen path — walk there', PANEL_INNER_X, y, 12, PALETTE.muted, 'left', false);

    for (const button of padButtons()) {
      drawPadButton(button, ui.activeButton === button.id);
    }
  }

  function drawOverlayDim() {
    const box = LAYOUT.mazeView;
    context.fillStyle = 'rgba(8,10,22,0.55)';
    roundedRect(box.x, box.y, box.width, box.height, 10);
    context.fill();
  }

  function drawTitlePanel(state, ui) {
    drawOverlayDim();
    const { panel, boxes, start } = titleLayout();
    context.fillStyle = 'rgba(16,22,40,0.96)';
    roundedRect(panel.x, panel.y, panel.w, panel.h, 14);
    context.fill();
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.stroke();
    const cx = panel.x + panel.w / 2;
    context.textBaseline = 'top';
    text('The Verdant Vault', cx, panel.y + 30, 46, PALETTE.text, 'center', true);
    text('A lantern-lit hedge maze at dusk', cx, panel.y + 88, 17, PALETTE.muted, 'center', false);
    text('Find the golden gate · Gather moonseeds · Beat par', cx, panel.y + 116, 16, PALETTE.accent, 'center', true);

    for (const box of boxes) {
      const difficulty = DIFFICULTIES.find((d) => d.key === box.key);
      const selected = ui.selectedDifficulty === box.key;
      context.fillStyle = selected ? '#243354' : PALETTE.panelInset;
      roundedRect(box.x, box.y, box.w, box.h, 10);
      context.fill();
      context.strokeStyle = selected ? PALETTE.accent : PALETTE.panelBorder;
      context.lineWidth = selected ? 3 : 1;
      context.stroke();
      const bx = box.x + box.w / 2;
      text(difficulty.name, bx, box.y + 12, 22, PALETTE.text, 'center', true);
      text(`${difficulty.cols} × ${difficulty.rows} hedges`, bx, box.y + 42, 14, PALETTE.muted, 'center', false);
      text(`${difficulty.seeds} moonseeds`, bx, box.y + 62, 14, PALETTE.muted, 'center', false);
      text(difficulty.blurb, bx, box.y + 82, 11.5, PALETTE.muted, 'center', false);
      const best = ui.bests[box.key];
      text(best === null || best === undefined ? 'Best —' : `Best ${formatTime(best)}`, bx, box.y + 98, 12.5, PALETTE.accent, 'center', true);
    }
    text('Choose with 1 · 2 · 3 or a click', cx, panel.y + 284, 12.5, PALETTE.muted, 'center', false);

    const lines = [
      'Walk with arrow keys or WASD — hold to keep going.',
      'Click a path you can see and you will walk there.',
      'Your lantern lifts the fog; the map fills as you explore.',
      'Reach the golden gate. Moonseeds hide in dead ends.',
    ];
    let ly = panel.y + 312;
    for (const line of lines) {
      text(line, cx, ly, 15, PALETTE.text, 'center', false);
      ly += 24;
    }
    text('Five mazes await. Each one grows a little larger.', cx, ly + 4, 13.5, PALETTE.muted, 'center', false);

    context.fillStyle = PALETTE.accent;
    roundedRect(start.x, start.y, start.w, start.h, 10);
    context.fill();
    context.textBaseline = 'middle';
    text('Start exploring — Enter', start.x + start.w / 2, start.y + start.h / 2 + 1, 18, '#231a04', 'center', true);
    void state;
  }

  function drawPausedPanel() {
    drawOverlayDim();
    const view = LAYOUT.mazeView;
    const w = 420;
    const h = 210;
    const x = view.x + (view.width - w) / 2;
    const y = view.y + (view.height - h) / 2;
    context.fillStyle = 'rgba(16,22,40,0.96)';
    roundedRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    context.stroke();
    const cx = x + w / 2;
    context.textBaseline = 'top';
    text('Paused', cx, y + 34, 36, PALETTE.text, 'center', true);
    text('The hedges will wait for you.', cx, y + 84, 15, PALETTE.muted, 'center', false);
    text('P or Enter — resume', cx, y + 122, 16, PALETTE.accent, 'center', true);
    text('R — restart this maze', cx, y + 150, 14, PALETTE.muted, 'center', false);
  }

  function drawClearPanel(state, ui) {
    drawOverlayDim();
    const view = LAYOUT.mazeView;
    const w = 540;
    const h = 440;
    const x = view.x + (view.width - w) / 2;
    const y = view.y + (view.height - h) / 2;
    context.fillStyle = 'rgba(16,22,40,0.97)';
    roundedRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.stroke();
    const cx = x + w / 2;
    const result = state.lastResult;
    context.textBaseline = 'top';
    text('Maze Cleared!', cx, y + 28, 38, PALETTE.accent, 'center', true);
    text(`Level ${state.level} · ${state.difficultyName}`, cx, y + 78, 16, PALETTE.muted, 'center', false);
    if (result !== null) {
      const delta = result.steps - result.par;
      const deltaText = delta <= 0 ? `${-delta} under par` : `${delta} over par`;
      const best = ui.bests[state.difficultyKey];
      const rows = [
        ['Time', formatTime(result.time)],
        ['Steps', `${result.steps} · par ${result.par} (${deltaText})`],
        ['Moonseeds', `${result.seeds} / ${result.seedsTotal}`],
        ['Explored', `${Math.round(result.explored)}%`],
        ['Score', `+${result.score}`],
        [`Best (${state.difficultyName})`, best === null || best === undefined ? '—' : formatTime(best)],
      ];
      let ry = y + 118;
      for (const [label, value] of rows) {
        text(label, x + 64, ry, 17, PALETTE.muted, 'left', false);
        text(value, x + w - 64, ry, 17, PALETTE.text, 'right', true);
        ry += 32;
      }
      if (ui.newBest) {
        text('New best time!', cx, ry + 2, 17, PALETTE.gateGoldLight, 'center', true);
      }
    }
    const next = { x: cx - 150, y: y + h - 76, w: 300, h: 50 };
    context.fillStyle = PALETTE.accent;
    roundedRect(next.x, next.y, next.w, next.h, 10);
    context.fill();
    context.textBaseline = 'middle';
    text('Next maze — Enter', cx, next.y + next.h / 2 + 1, 18, '#231a04', 'center', true);
  }

  function drawCompletePanel(state, ui) {
    drawOverlayDim();
    const view = LAYOUT.mazeView;
    const w = 540;
    const h = 400;
    const x = view.x + (view.width - w) / 2;
    const y = view.y + (view.height - h) / 2;
    context.fillStyle = 'rgba(16,22,40,0.97)';
    roundedRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.stroke();
    const cx = x + w / 2;
    context.textBaseline = 'top';
    text('The Vault Is Yours!', cx, y + 34, 36, PALETTE.accent, 'center', true);
    text(`All ${MAX_LEVEL} mazes cleared · ${state.difficultyName}`, cx, y + 86, 16, PALETTE.muted, 'center', false);
    const rows = [
      ['Total time', formatTime(state.totalTime)],
      ['Total score', String(state.totalScore)],
      ['Final maze', state.lastResult === null ? '—' : formatTime(state.lastResult.time)],
    ];
    let ry = y + 130;
    for (const [label, value] of rows) {
      text(label, x + 64, ry, 17, PALETTE.muted, 'left', false);
      text(value, x + w - 64, ry, 17, PALETTE.text, 'right', true);
      ry += 34;
    }
    text('The lantern dims. The hedges keep their secrets.', cx, ry + 10, 14, PALETTE.muted, 'center', false);
    const again = { x: cx - 170, y: y + h - 76, w: 340, h: 50 };
    context.fillStyle = PALETTE.accent;
    roundedRect(again.x, again.y, again.w, again.h, 10);
    context.fill();
    context.textBaseline = 'middle';
    text('Back to the garden gate — Enter', cx, again.y + again.h / 2 + 1, 17, '#231a04', 'center', true);
    void ui;
  }

  /** Paint one frame: backdrop, header, maze, panel, then the screen's panel. */
  function draw(state, screen, ui) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawBackdrop(ui.animTime);
    drawHeader(state, ui);
    drawMazeView(state, ui.animTime);
    drawPanel(state, ui);
    if (screen === SCREEN_TITLE) drawTitlePanel(state, ui);
    else if (screen === SCREEN_PAUSED) drawPausedPanel();
    else if (screen === SCREEN_CLEAR) drawClearPanel(state, ui);
    else if (screen === SCREEN_COMPLETE) drawCompletePanel(state, ui);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toLogical, mazeGeometry, cellCenterLogical, cellAtLogical };
}
