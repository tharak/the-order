// Finding the way: a grid of one-metre squares, and fields that tell from any square how far it is to a goal.
import { DEPTH, WIDTH, boxes } from './map.js';

const N = WIDTH * DEPTH;
export const open = new Uint8Array(N); // 1 where a unit can stand
{
  const R = 0.42;
  open.fill(1);
  for (const b of boxes) {
    for (let z = Math.max(0, Math.floor(b.z0 - 1 + DEPTH / 2)); z < Math.min(DEPTH, b.z1 + 1 + DEPTH / 2); z++) {
      for (let x = Math.max(0, Math.floor(b.x0 - 1 + WIDTH / 2)); x < Math.min(WIDTH, b.x1 + 1 + WIDTH / 2); x++) {
        const px = x + 0.5 - WIDTH / 2, pz = z + 0.5 - DEPTH / 2;
        const dx = px - Math.max(b.x0, Math.min(b.x1, px)), dz = pz - Math.max(b.z0, Math.min(b.z1, pz));
        if (dx * dx + dz * dz < R * R) open[z * WIDTH + x] = 0;
      }
    }
  }
  for (let x = 0; x < WIDTH; x++) open[x] = open[N - 1 - x] = 0;
  for (let z = 0; z < DEPTH; z++) open[z * WIDTH] = open[z * WIDTH + WIDTH - 1] = 0;
}

export const cellOf = (x, z) => {
  const c = Math.floor(x + WIDTH / 2), r = Math.floor(z + DEPTH / 2);
  return c < 0 || r < 0 || c >= WIDTH || r >= DEPTH ? -1 : r * WIDTH + c;
};
export const centre = (i) => ({ x: (i % WIDTH) + 0.5 - WIDTH / 2, z: Math.floor(i / WIDTH) + 0.5 - DEPTH / 2 });
export const canStand = (x, z) => { const i = cellOf(x, z); return i >= 0 && open[i] === 1; };

/** The nearest square to stand on. */
export function standNear(x, z) {
  if (canStand(x, z)) return { x, z };
  for (let r = 1; r < 14; r++) {
    for (let a = 0; a < 8 * r; a++) {
      const t = (a / (8 * r)) * Math.PI * 2, px = x + Math.cos(t) * r, pz = z + Math.sin(t) * r;
      if (canStand(px, pz)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

/** Whether a unit can walk straight from a to b. */
export function clearWay(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) * 2);
  for (let i = 1; i < n; i++) if (!canStand(a.x + (dx * i) / n, a.z + (dz * i) / n)) return false;
  return true;
}

const queue = new Int32Array(N);
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Field {
  constructor() { this.d = new Int16Array(N).fill(-1); }

  /** Distances to the nearest of these places, for every square that can reach one. */
  aim(places) {
    const d = this.d;
    d.fill(-1);
    let head = 0, tail = 0;
    for (const p of places) {
      const s = standNear(p.x, p.z), i = cellOf(s.x, s.z);
      if (i >= 0 && d[i] < 0) { d[i] = 0; queue[tail++] = i; }
    }
    while (head < tail) {
      const i = queue[head++], n = d[i] + 1;
      for (const j of [i + 1, i - 1, i + WIDTH, i - WIDTH]) if (open[j] && d[j] < 0) { d[j] = n; queue[tail++] = j; }
    }
    return this;
  }

  far(x, z) { const i = cellOf(x, z); return i < 0 ? -1 : this.d[i]; }

  /** The direction to walk from here, as a unit vector, or null when there is no way or no need. */
  way(x, z) {
    const c = Math.floor(x + WIDTH / 2), r = Math.floor(z + DEPTH / 2);
    const get = (cc, rr) => (cc < 0 || rr < 0 || cc >= WIDTH || rr >= DEPTH ? -1 : this.d[rr * WIDTH + cc]);
    const here = get(c, r);
    if (here === 0) return null;
    let best = here < 0 ? 1e9 : here, to = null;
    for (const [dc, dr] of STEPS) {
      const v = get(c + dc, r + dr);
      if (v < 0 || v >= best) continue;
      if (dc && dr && (get(c + dc, r) < 0 || get(c, r + dr) < 0)) continue;
      best = v;
      to = [dc, dr];
    }
    if (!to) return null;
    const dx = c + to[0] + 0.5 - WIDTH / 2 - x, dz = r + to[1] + 0.5 - DEPTH / 2 - z, l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }
}
