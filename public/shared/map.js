// The valley, drawn in letters: each is a square of 4 by 4 metres.
//   ^ cliff   ~ water   . ground   , paving   = planks   S the ship's deck
//   # house   % broken wall   K kiln   T dead tree   o crates   + graves   F fountain   L lamp
//   A B C the three bells   N a nest   X a cache   P where pickets get posted
//   w W where the Hush lie in wait, a few or many   @ where the wardens land
import { dice } from './math.js';

export const CELL = 4, COLS = 40, ROWS = 30;
export const WIDTH = COLS * CELL, DEPTH = ROWS * CELL;

export const PLAN = [
  '^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^',
  '^^^^^TT^^^^^T..T^^^^^^^^^^^^..++.+^^^^^^',
  '^^^T....T.T.....T^^^^^T.++..+.++..+^^^^^',
  '^^T..T....,,,,L..T..T.+.+.....w....+^^^^',
  '^^..X....,,.w,,,,,.....+..##..C...+..^^^',
  '^T....T..,.T....,,,,,L,,,,##.....+.+.^^^',
  '^^.T..w..,..T.T....T..,.,,,,,.W..+...T^^',
  '^T....o..L....T..T.##.,.+.+.,,.+..+.T^^^',
  '^^..##...,.T.......##.,w..+.L,.....T.^^^',
  '^T..##.o.,...T.##...P.,,.##..,,..T..^^^^',
  '^^.....P.,,.w..##.##.%.,.##...,.X..T.^^^',
  '^^T.T.##..,.%......##.,,....P.,.##...^^^',
  '^T....##..,...##......L,,.##..,.##.o.^^^',
  '^^..o..w..,,,.##.%....,,..##..,......^^^',
  '^^T....T..L.,,,,,,,,,,,,,,L,,,,..%.K..^^',
  '^^...##..,,..o.##.,,F,,.##..w,,..N..K.^^',
  '^T.X.##..,.....##.,,,,,.##.o..,....o..^^',
  '^^.......,,..T....w.,...P.....,..KK..N^^',
  '^^.T..o...,.##..%...,.##.##...,.B.....^^',
  '^^....##.w,.##.o....,.##.##..,,,,...K.^^',
  '^T....##..,......##.L..w....,,..%.o...^^',
  '^^.P.....,,.T....##.,,.....,,..N..KK.^^^',
  '^~~.o....,..w.....A..,,,,L,,.......^^^^^',
  '~~~~...,,L...##......,...,...##.o.^^^~~~',
  '~~~~~.,,...o.##.%.w..,.X...o.##..T~~~~~~',
  '~~~==,,.##......##...,..o#..o....~~~~~~~',
  '~SS=@,,.##.o....##.o.....##..~~~~~~~~~~~',
  '~SS==~~~~..~~~......~~~~~~~~~~~~~~~~~~~~',
  '~SS=~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
];

export const colX = (c) => (c - COLS / 2 + 0.5) * CELL;
export const rowZ = (r) => (r - ROWS / 2 + 0.5) * CELL;
export const plan = (c, r) => PLAN[r]?.[c] ?? '~';
const at = (c, r) => ({ x: colX(c), z: rowZ(r) });

/** Places named by a letter, in reading order. */
export const spots = (letter) => {
  const out = [];
  PLAN.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === letter) out.push(at(c, r)); }));
  return out;
};

export const LANDING_SPOT = spots('@')[0];
export const BELLS = [spots('A')[0], spots('B')[0], spots('C')[0]];
const deck = spots('S');
export const SHIP = { x: deck.reduce((s, d) => s + d.x, 0) / deck.length, z: deck.reduce((s, d) => s + d.z, 0) / deck.length };

// --- what stands in the way -------------------------------------------------
// Boxes { x0, x1, z0, z1, h, look }. Shots fly 1.1 m up, so lower ones stop feet but not bolts.
export const SHOT_HEIGHT = 1.1;
export const boxes = [];
const add = (x, z, w, d, h, look, extra) => boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h, look, ...extra });

/** Squares with this letter, joined into as few rectangles as possible. */
function patches(letter) {
  const used = new Set(), out = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (plan(c, r) !== letter || used.has(r * COLS + c)) continue;
      const free = (x, y) => y < ROWS && x < COLS && PLAN[y][x] === letter && !used.has(y * COLS + x);
      let w = 1, d = 1;
      while (free(c + w, r)) w++;
      while (Array.from({ length: w }, (_, i) => free(c + i, r + d)).every(Boolean)) d++;
      for (let y = r; y < r + d; y++) for (let x = c; x < c + w; x++) used.add(y * COLS + x);
      out.push({ x: (colX(c) + colX(c + w - 1)) / 2, z: (rowZ(r) + rowZ(r + d - 1)) / 2, w: w * CELL, d: d * CELL });
    }
  }
  return out;
}

{
  const roll = dice(9);
  for (const p of patches('^')) add(p.x, p.z, p.w, p.d, 7, 'cliff');
  for (const p of patches('~')) add(p.x, p.z, p.w, p.d, 0, 'water');
  for (const p of patches('#')) add(p.x, p.z, p.w - 0.8, p.d - 0.8, 3.1 + roll() * 0.7, 'house', { tone: Math.floor(roll() * 4), ruin: roll() < 0.3 });
  for (const s of spots('%')) {
    add(s.x, s.z - 1.5, 4, 0.5, 2.1, 'wall');
    add(s.x + (roll() < 0.5 ? -1.75 : 1.75), s.z + 0.35, 0.5, 3.2, 1.6, 'wall');
  }
  for (const s of spots('K')) add(s.x, s.z, 3.4, 3.4, 5, 'kiln');
  for (const s of spots('T')) add(s.x + roll() * 1.6 - 0.8, s.z + roll() * 1.6 - 0.8, 0.7, 0.7, 6, 'tree', { turn: roll() * 6 });
  for (const s of spots('F')) add(s.x, s.z, 3.2, 3.2, 0.7, 'fountain');
  for (const s of spots('L')) add(s.x - 1.5, s.z - 1.5, 0.3, 0.3, 3, 'lamp');
  for (const s of spots('o')) {
    add(s.x - 0.75, s.z, 1.3, 1.3, 1.25, 'crate');
    add(s.x + 0.75, s.z + 0.5, 1.2, 1.2, 1.15, 'crate');
    if (roll() < 0.6) add(s.x + 0.3, s.z - 1, 1, 1, 1.2, 'barrel');
  }
  for (const s of spots('+')) for (const [dx, dz] of [[-1.1, -0.9], [1, -0.4], [-0.4, 1.2]]) add(s.x + dx, s.z + dz, 0.75, 0.3, 0.9, 'grave');
  for (const b of BELLS) for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) add(b.x + dx, b.z + dz, 0.5, 0.5, 6, 'post');
  add(SHIP.x, SHIP.z - 1.5, 0.6, 0.6, 9, 'mast');
}

// For quick look-ups, each square of the plan knows the boxes in and next to it.
const near = Array.from({ length: COLS * ROWS }, () => []);
for (const b of boxes) {
  const c0 = Math.floor((b.x0 - 1 + WIDTH / 2) / CELL), c1 = Math.floor((b.x1 + 1 + WIDTH / 2) / CELL);
  const r0 = Math.floor((b.z0 - 1 + DEPTH / 2) / CELL), r1 = Math.floor((b.z1 + 1 + DEPTH / 2) / CELL);
  for (let r = Math.max(0, r0); r <= Math.min(ROWS - 1, r1); r++) for (let c = Math.max(0, c0); c <= Math.min(COLS - 1, c1); c++) near[r * COLS + c].push(b);
}
const tile = (x, z) => {
  const c = Math.floor((x + WIDTH / 2) / CELL), r = Math.floor((z + DEPTH / 2) / CELL);
  return c < 0 || r < 0 || c >= COLS || r >= ROWS ? null : near[r * COLS + c];
};

/** Moves o out of anything solid. r at most 1. Returns true if it touched something. */
export function slide(o, r) {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    const list = tile(o.x, o.z);
    if (!list) { o.x = Math.max(-WIDTH / 2 + 1, Math.min(WIDTH / 2 - 1, o.x)); o.z = Math.max(-DEPTH / 2 + 1, Math.min(DEPTH / 2 - 1, o.z)); return true; }
    for (const b of list) {
      const px = Math.max(b.x0, Math.min(b.x1, o.x)), pz = Math.max(b.z0, Math.min(b.z1, o.z));
      const dx = o.x - px, dz = o.z - pz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        o.x = px + (dx / d) * r;
        o.z = pz + (dz / d) * r;
      } else { // inside: leave by the nearest side
        const out = [o.x - b.x0, b.x1 - o.x, o.z - b.z0, b.z1 - o.z], i = out.indexOf(Math.min(...out));
        if (i === 0) o.x = b.x0 - r; else if (i === 1) o.x = b.x1 + r; else if (i === 2) o.z = b.z0 - r; else o.z = b.z1 + r;
      }
    }
  }
  return hit;
}

/** How far a shot gets from (x, z) along (dx, dz), a unit vector, before something at least h high stops it. */
export function reach(x, z, dx, dz, max, h = SHOT_HEIGHT) {
  let best = max, gone = 0;
  const ix = 1 / (dx || 1e-9), iz = 1 / (dz || 1e-9);
  while (gone < best) {
    const px = x + dx * (gone + 1e-4), pz = z + dz * (gone + 1e-4), list = tile(px, pz);
    if (!list) return Math.min(best, gone);
    for (const b of list) {
      if (b.h < h) continue;
      const ax = (b.x0 - x) * ix, bx = (b.x1 - x) * ix, az = (b.z0 - z) * iz, bz = (b.z1 - z) * iz;
      const t0 = Math.max(Math.min(ax, bx), Math.min(az, bz)), t1 = Math.min(Math.max(ax, bx), Math.max(az, bz));
      if (t1 >= Math.max(0, t0) && t0 < best) best = Math.max(0, t0);
    }
    // on to the next square of the plan
    const c = Math.floor((px + WIDTH / 2) / CELL), r = Math.floor((pz + DEPTH / 2) / CELL);
    const nx = ((dx > 0 ? c + 1 : c) * CELL - WIDTH / 2 - x) * ix, nz = ((dz > 0 ? r + 1 : r) * CELL - DEPTH / 2 - z) * iz;
    gone = Math.max(gone + 1e-3, Math.min(dx ? nx : Infinity, dz ? nz : Infinity));
  }
  return best;
}
export function sees(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  return d < 0.01 || reach(a.x, a.z, dx / d, dz / d, d) >= d - 0.01;
}

export const onDeck = (o, slack = 0) => Math.abs(o.x - SHIP.x) < CELL + slack && Math.abs(o.z - SHIP.z) < CELL * 1.5 + slack;
