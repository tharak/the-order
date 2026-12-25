// The valley itself: ground, houses, kilns, cliffs, water, bells and the ship.
import * as THREE from 'three';
import * as M from '../shared/map.js';
import { dice } from '../shared/math.js';
import { ball, box, join, lathe, piece, rock, softSpot, tube } from './geo.js';

const { CELL, COLS, ROWS, WIDTH, DEPTH, BELLS, SHIP, boxes, colX, rowZ, plan, spots } = M;
const BRASS = 0xb98a3a, PATINA = 0x4f8a78, SALT = 0xdfe6dc, CLAY = 0xa8502e;

// --- ground -----------------------------------------------------------------

const paved = (ch) => ',ABCPLF'.includes(ch);

function paintGround(scale) {
  const c = document.createElement('canvas');
  c.width = WIDTH * scale;
  c.height = DEPTH * scale;
  const g = c.getContext('2d'), roll = dice(4);
  const X = (x) => (x + WIDTH / 2) * scale, Z = (z) => (z + DEPTH / 2) * scale;
  g.fillStyle = '#4d4a38';
  g.fillRect(0, 0, c.width, c.height);
  const spot = (x, z, r, rgb, a) => {
    const f = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * scale);
    f.addColorStop(0, `rgba(${rgb},${a})`);
    f.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = f;
    g.fillRect(X(x - r), Z(z - r), 2 * r * scale, 2 * r * scale);
  };
  const anywhere = () => [(roll() - 0.5) * WIDTH, (roll() - 0.5) * DEPTH];
  for (let i = 0; i < 900; i++) spot(...anywhere(), 1.5 + roll() * 6, ['36,42,30', '96,84,58', '58,66,44', '40,34,28'][i % 4], 0.12 + roll() * 0.25);
  // tufts and pebbles
  for (let i = 0; i < 16000; i++) {
    const [x, z] = anywhere(), s = 0.05 + roll() * 0.13;
    g.fillStyle = ['#5f6a42', '#3b4330', '#7a7258', '#2f2c24', '#6e7b4c'][i % 5];
    if (i % 5 === 2) g.fillRect(X(x), Z(z), s * scale, s * scale * 0.8);
    else { g.fillRect(X(x), Z(z), 0.05 * scale, s * 3 * scale); g.fillRect(X(x + 0.08), Z(z + 0.04), 0.05 * scale, s * 2 * scale); }
  }
  // paving stones, thinning out at the edges of the road; one soft bed under all of them
  g.save();
  g.beginPath();
  for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) if (paved(plan(q, r))) g.roundRect(X(colX(q) - 2.1), Z(rowZ(r) - 2.1), 4.2 * scale, 4.2 * scale, 0.9 * scale);
  g.fillStyle = 'rgba(40,40,34,.62)';
  g.shadowColor = 'rgba(40,40,34,.9)';
  g.shadowBlur = 0.9 * scale;
  g.fill();
  g.restore();
  for (let r = 0; r < ROWS; r++) {
    for (let q = 0; q < COLS; q++) {
      if (!paved(plan(q, r))) continue;
      const x0 = colX(q) - 2, z0 = rowZ(r) - 2;
      for (let j = 0; j < 8; j++) {
        for (let i = 0; i < 6; i++) {
          const x = x0 + (i + (j % 2 ? 0.5 : 0)) * 0.667, z = z0 + j * 0.5;
          const edge = (i < 1 && !paved(plan(q - 1, r))) || (i > 4 && !paved(plan(q + 1, r))) || (j < 1 && !paved(plan(q, r - 1))) || (j > 6 && !paved(plan(q, r + 1)));
          if (roll() < (edge ? 0.4 : 0.05)) continue;
          const l = 74 + roll() * 34, w = roll() * 12;
          g.fillStyle = `rgb(${l + w},${l + w * 0.5},${l - 8})`;
          g.beginPath();
          g.roundRect(X(x + 0.04), Z(z + 0.04), (0.56 + roll() * 0.05) * scale, (0.41 + roll() * 0.04) * scale, 0.1 * scale);
          g.fill();
        }
      }
    }
  }
  for (let i = 0; i < 260; i++) spot(...anywhere(), 0.8 + roll() * 2.5, '24,24,20', 0.35);
  for (const s of spots('=')) {
    for (let i = 0; i < 8; i++) {
      const l = 74 + roll() * 28;
      g.fillStyle = `rgb(${l + 14},${l},${l - 18})`;
      g.fillRect(X(s.x - 2 + i * 0.5), Z(s.z - 2), 0.46 * scale, 4 * scale);
    }
  }
  // where the Hush have been, salt lies on everything
  const salt = (at, r, n) => {
    spot(at.x, at.z, r, '205,218,206', 0.42);
    for (let i = 0; i < n; i++) {
      const a = roll() * 6.28, d = Math.sqrt(roll()) * r;
      g.fillStyle = `rgba(226,234,222,${0.25 + roll() * 0.5})`;
      g.beginPath();
      g.ellipse(X(at.x + Math.cos(a) * d), Z(at.z + Math.sin(a) * d), (0.06 + roll() * 0.28) * scale, (0.05 + roll() * 0.16) * scale, roll() * 3, 0, 7);
      g.fill();
    }
  };
  for (const s of spots('N')) salt(s, 7, 320);
  for (const s of spots('w')) salt(s, 5, 90);
  for (const s of [...spots('W'), BELLS[2]]) salt(s, 10, 420);
  // a brass ring lies in the paving around each bell
  for (const b of BELLS) {
    for (const [r, w] of [[4.2, 0.22], [3.7, 0.08]]) {
      g.strokeStyle = 'rgba(176,134,62,.75)';
      g.lineWidth = w * scale;
      g.beginPath();
      g.arc(X(b.x), Z(b.z), r * scale, 0, 7);
      g.stroke();
    }
  }
  // soft contact shadows, and the long ones the moon throws
  for (const b of boxes) {
    if (b.look === 'water' || b.look === 'cliff' || b.look === 'mast') continue;
    const len = Math.min(b.h, 5) * 0.55;
    for (let i = 0; i < 7; i++) {
      const k = i / 6;
      g.fillStyle = 'rgba(8,12,12,.12)';
      g.fillRect(X(b.x0 + len * k - 0.15), Z(b.z0 + len * k * 0.6 - 0.1), (b.x1 - b.x0 + 0.3) * scale, (b.z1 - b.z0 + 0.3) * scale);
    }
    g.fillStyle = 'rgba(8,12,12,.2)';
    for (const o of [0.7, 0.4, 0.2]) { g.beginPath(); g.roundRect(X(b.x0 - o), Z(b.z0 - o), (b.x1 - b.x0 + 2 * o) * scale, (b.z1 - b.z0 + 2 * o) * scale, o * scale); g.fill(); }
  }
  // the shore: wet sand, then nothing
  const wet = [];
  for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) if (plan(q, r) === '~' || plan(q, r) === 'S') wet.push([colX(q), rowZ(r)]);
  for (const [x, z] of wet) spot(x, z, 5.5, '30,36,32', 0.35);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  for (const [x, z] of wet) {
    g.beginPath();
    g.roundRect(X(x - 2), Z(z - 2), 4 * scale, 4 * scale, 0.7 * scale);
    g.fill();
    g.fillRect(X(x - 1.6), Z(z - 2.02), 3.2 * scale, 4.04 * scale);
    g.fillRect(X(x - 2.02), Z(z - 1.6), 4.04 * scale, 3.2 * scale);
  }
  // round corners only where there is land: not where four squares of water meet
  const isWet = (c, r) => plan(c, r) === '~' || plan(c, r) === 'S';
  for (let r = 0; r <= ROWS; r++) for (let q = 0; q <= COLS; q++) if (isWet(q, r) && isWet(q - 1, r) && isWet(q, r - 1) && isWet(q - 1, r - 1)) g.fillRect(X(colX(q) - 3), Z(rowZ(r) - 3), 2 * scale, 2 * scale);
  return c;
}

// --- buildings ----------------------------------------------------------------

const WALLS = [0x9c8f78, 0x8a7a68, 0x7f8478, 0xa3866a], ROOFS = [0x6d3a2c, 0x54443c, 0x3f5450, 0x6a4a34];

function house(b, roll, out) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, wall = WALLS[b.tone], low = 0x3e3a32, T = 0x3a2a20;
  if (b.ruin) { // open to the sky, its walls broken at uneven heights
    for (const [ax, az, lw, ld] of [[x, b.z0 + 0.2, w, 0.4], [x, b.z1 - 0.2, w, 0.4], [b.x0 + 0.2, z, 0.4, d], [b.x1 - 0.2, z, 0.4, d]]) {
      const along = lw > ld, n = Math.max(3, Math.round((along ? lw : ld) / 1.1)), len = (along ? lw : ld) / n;
      for (let i = 0; i < n; i++) {
        const o = -(along ? lw : ld) / 2 + (i + 0.5) * len, h = 1.7 + roll() * (b.h - 1.4);
        out.push(box(along ? len : ld * 0 + 0.4, h, along ? 0.4 : len, wall, along ? ax + o : ax, h / 2, along ? az : az + o, { low }));
      }
    }
    out.push(box(w - 0.8, 0.5, d - 0.8, 0x2a2622, x, 0.25, z));
    for (let i = 0; i < 6; i++) out.push(box(0.22, 0.22, 2 + roll() * 2, T, x + (roll() - 0.5) * (w - 2.4), 0.7 + roll() * 0.7, z + (roll() - 0.5) * (d - 3), { turn: [roll() * 0.6 - 0.3, roll() * 3, 0] }));
    for (let i = 0; i < 9; i++) out.push(rock(0.3 + roll() * 0.4, wall, x + (roll() - 0.5) * (w - 1.6), 0.55, z + (roll() - 0.5) * (d - 1.6), { turn: [roll() * 3, roll() * 3, 0] }));
    return;
  }
  out.push(box(w, b.h, d, wall, x, b.h / 2, z, { low }));
  // timber
  for (const cx of [b.x0, b.x1]) for (const cz of [b.z0, b.z1]) out.push(box(0.26, b.h, 0.26, T, cx, b.h / 2, cz));
  out.push(box(w + 0.1, 0.2, d + 0.1, T, x, b.h * 0.55, z));
  for (let i = 1; i < w / 2; i++) out.push(box(0.16, b.h, 0.08, T, b.x0 + i * 2, b.h / 2, b.z1 + 0.02));
  // windows and a door towards the camera
  for (let i = 0; i < Math.floor(w / 2); i++) {
    const wx = b.x0 + 1 + i * 2;
    if (i === Math.floor(w / 4)) out.push(box(1, 1.9, 0.1, 0x33231a, wx, 0.95, b.z1 + 0.05));
    else out.push(box(0.8, 0.8, 0.1, roll() < 0.25 ? 0xffb45a : 0x14181a, wx, b.h * 0.78, b.z1 + 0.04));
  }
  // a roof of overlapping rows, ridge along the longer side
  const along = w >= d, span = along ? d : w, len = (along ? w : d) + 0.9, rise = Math.min(2.4, span * 0.36), roof = new THREE.Color(ROOFS[b.tone]), rows = Math.max(4, Math.round(span / 1.1));
  const slope = Math.atan2(rise, span / 2), half = Math.hypot(rise, span / 2) + 0.5;
  for (const side of [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      const t = (i + 0.5) / rows, dist = half * (1 - t), y = b.h + rise - Math.sin(slope) * dist + 0.12 + (i % 2) * 0.015, off = Math.cos(slope) * dist * side;
      for (let j = 0; j < 3; j++) {
        if (roll() < 0.045) continue; // a hole
        const col = roof.clone().multiplyScalar(0.8 + roll() * 0.45).getHex();
        const o = (j - 1) * (len / 3);
        out.push(along ? box(len / 3 + 0.02, 0.12, half / rows + 0.16, col, x + o, y, z + off, { turn: [side * slope, 0, 0] })
          : box(half / rows + 0.16, 0.12, len / 3 + 0.02, col, x + off, y, z + o, { turn: [0, 0, -side * slope] }));
      }
    }
  }
  out.push(along ? box(len, 0.24, 0.3, 0x2c221d, x, b.h + rise + 0.14, z) : box(0.3, 0.24, len, 0x2c221d, x, b.h + rise + 0.14, z));
  // gables
  const tri = new THREE.BufferGeometry();
  const s = span / 2;
  tri.setAttribute('position', new THREE.Float32BufferAttribute(along ? [0, 0, s, 0, 0, -s, 0, rise, 0] : [-s, 0, 0, s, 0, 0, 0, rise, 0], 3));
  tri.computeVertexNormals();
  for (const e of [-1, 1]) {
    const g = piece(tri, wall, { at: along ? [x + e * w / 2, b.h, z] : [x, b.h, z + e * d / 2] });
    if (along ? e < 0 : e < 0) { const p = g.attributes.position.array, n = g.attributes.normal.array; for (let i = 0; i < 3; i++) { [p[i], p[3 + i]] = [p[3 + i], p[i]]; } for (let i = 0; i < 9; i++) n[i] *= -1; }
    out.push(g);
  }
  if (roll() < 0.8) {
    const cx = x + (along ? (roll() - 0.5) * (w - 2) : (roll() < 0.5 ? -1 : 1) * span * 0.2), cz = z + (along ? -span * 0.2 : (roll() - 0.5) * (d - 2));
    out.push(box(0.7, 2, 0.7, 0x5c4a40, cx, b.h + rise * 0.6 + 0.7, cz), box(0.84, 0.2, 0.84, 0x3a302a, cx, b.h + rise * 0.6 + 1.7, cz));
  }
}

function tree(b, roll, out) {
  const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, bark = 0x4a4038, h = 4.2 + roll() * 2;
  out.push(tube(0.14, 0.36, h, bark, x, h / 2, z, { turn: [roll() * 0.16 - 0.08, 0, roll() * 0.16 - 0.08], low: 0x2a2420 }, 6));
  for (let i = 0; i < 11; i++) {
    const a = b.turn + i * 2.4, y = 1.8 + (i / 11) * (h - 1.6), l = 1.1 + roll() * 1.7, up = 0.5 + roll() * 0.5;
    const g = new THREE.CylinderGeometry(0.015, 0.09, l, 4).translate(0, l / 2, 0);
    out.push(piece(g, bark, { at: [x, y, z], turn: [Math.cos(a) * (1.57 - up), 0, Math.sin(a) * (1.57 - up)] }));
  }
  for (let i = 0; i < 4; i++) { const a = b.turn + i * 1.7; out.push(box(0.9, 0.16, 0.2, 0x2f2823, x + Math.cos(a) * 0.5, 0.06, z + Math.sin(a) * 0.5, { turn: [0, -a, 0.2] })); }
}

function kiln(b, roll, out) {
  const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
  const at = { at: [x, 0, z] };
  const rings = [[1.85, 0], [1.9, 0.7], [1.8, 1.8], [1.5, 2.9], [1.05, 3.9], [0.72, 4.8], [0.66, 5.7], [0.8, 5.9]];
  for (let i = 0; i < rings.length - 1; i++) out.push(lathe([rings[i], rings[i + 1]], new THREE.Color(0x8a4a34).multiplyScalar(0.75 + roll() * 0.5).getHex(), at, 14));
  for (const [y, r] of [[1.75, 1.88], [3.85, 1.12]]) out.push(lathe([[r, y], [r + 0.08, y + 0.1], [r, y + 0.2]], 0x2c2826, at, 14));
  out.push(lathe([[0.62, 5.6], [0, 5.5]], 0xff7a2a, at, 14));
  out.push(box(1.3, 1.5, 0.5, 0x4a3228, x, 0.75, z + 1.75), box(0.9, 1.05, 0.1, 0xff8a34, x, 0.6, z + 2.02));
}

function clutter(b, roll, out) {
  const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0;
  if (b.look === 'crate') {
    const t = [0, roll() * 0.3 - 0.15, 0];
    out.push(box(w - 0.08, b.h - 0.06, d - 0.08, 0x7c5f3e, x, b.h / 2, z, { turn: t, low: 0x4a3826 }));
    for (const y of [0.1, b.h - 0.08]) out.push(box(w + 0.04, 0.14, d + 0.04, 0x574129, x, y, z, { turn: t }));
    out.push(box(w * 0.2, 0.05, d, 0x5e472e, x, b.h, z, { turn: t }), box(w, 0.06, d * 0.2, 0x5e472e, x, b.h, z, { turn: t }));
  } else if (b.look === 'barrel') {
    out.push(lathe([[0.36, 0], [0.48, 0.55], [0.38, 1.12], [0.32, 1.12], [0.32, 1.02], [0, 1.02]], 0x6b4c30, { at: [x, 0, z], low: 0x3b2a1c }));
    for (const y of [0.25, 0.85]) out.push(lathe([[0.45, y], [0.47, y + 0.05], [0.45, y + 0.1]], 0x2f2f2d, { at: [x, 0, z] }));
  } else if (b.look === 'grave') {
    const t = [roll() * 0.3 - 0.15, 0, roll() * 0.3 - 0.15];
    out.push(box(w, b.h, d * 0.8, 0x8c938a, x, b.h / 2, z, { turn: t, low: 0x4b5148 }), tube(w / 2, w / 2, d * 0.8, 0x8c938a, x, b.h, z, { turn: [Math.PI / 2 + t[0], 0, 0] }, 10));
    out.push(box(w * 1.1, 0.1, 1.2, 0x3f3c30, x, 0.03, z + 0.8));
  } else if (b.look === 'wall') {
    const along = w > d, n = Math.round((along ? w : d) / 0.8);
    for (let i = 0; i < n; i++) {
      const o = ((i + 0.5) / n - 0.5) * (along ? w : d), h = b.h * (0.65 + roll() * 0.45);
      out.push(box(along ? w / n : w, h, along ? d : d / n, new THREE.Color(0x857d6c).multiplyScalar(0.8 + roll() * 0.35).getHex(), along ? x + o : x, h / 2, along ? z : z + o, { low: 0x3d3a31 }));
    }
  } else if (b.look === 'fountain') {
    out.push(lathe([[1.7, 0], [1.8, 0.5], [1.75, 0.75], [1.4, 0.75], [1.4, 0.35], [0, 0.35]], 0x8e8f82, { at: [x, 0, z], low: 0x4a4c44 }, 8));
    out.push(tube(0.22, 0.34, 1.9, 0x8e8f82, x, 0.95, z), lathe([[0.1, 1.75], [0.85, 2], [0.8, 2.1], [0, 1.95]], 0x9a9b8e, { at: [x, 0, z] }, 8));
    for (let i = 0; i < 12; i++) out.push(rock(0.14 + roll() * 0.2, SALT, x + Math.cos(i) * (0.6 + roll() * 0.7), 0.4, z + Math.sin(i) * (0.6 + roll() * 0.7)));
  } else if (b.look === 'lamp') {
    out.push(tube(0.06, 0.1, 3, 0x25211e, x, 1.5, z), box(0.7, 0.07, 0.07, 0x25211e, x + 0.3, 2.95, z), box(0.32, 0.42, 0.32, 0xffc878, x + 0.55, 2.62, z), box(0.4, 0.08, 0.4, 0x25211e, x + 0.55, 2.86, z));
  } else if (b.look === 'post') {
    out.push(box(0.5, 5.2, 0.5, 0x5a4634, x, 2.6, z, { low: 0x342a20 }), box(0.8, 0.5, 0.8, 0x7e7a6c, x, 0.25, z));
  }
}

function cliffs(roll, out) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (plan(c, r) !== '^') continue;
      const edge = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dc, dr]) => r + dr >= 0 && r + dr < ROWS && c + dc >= 0 && c + dc < COLS && plan(c + dc, r + dr) !== '^');
      const x = colX(c), z = rowZ(r), h = 4.4 + roll() * 2.6;
      if (!edge) { out.push(box(4.1, 5.6, 4.1, 0x3c463f, x, 2.8 + roll(), z, { low: 0x23281f })); continue; }
      for (let i = 0; i < 5; i++) {
        const s = 1.3 + roll() * 0.9, col = new THREE.Color(0x5f665a).multiplyScalar(0.7 + roll() * 0.55).getHex();
        out.push(rock(s, col, x + (roll() - 0.5) * 2, h * roll() * 0.7, z + (roll() - 0.5) * 2, { turn: [roll() * 3, roll() * 3, roll()], size: [1.1, 1.4, 1.1], low: 0x2e3329 }));
      }
      out.push(box(3.8, h * 0.8, 3.8, 0x4a5147, x, h * 0.4, z, { turn: [0, roll() * 0.4 - 0.2, 0], low: 0x272b23 }));
    }
  }
}

/** Shapes joined into a few meshes by area, so that those out of sight cost nothing. */
class Yard {
  constructor() { this.areas = new Map(); }
  at(x, z) {
    const k = `${Math.floor(x / 40)},${Math.floor(z / 30)}`;
    if (!this.areas.has(k)) this.areas.set(k, []);
    return this.areas.get(k);
  }
  build(scene, material) {
    for (const list of this.areas.values()) {
      const mesh = new THREE.Mesh(join(list), material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
  }
}

/** A material that opens a window around your warden when something stands between them and the camera. */
export function cutaway(options) {
  const eye = { value: new THREE.Vector4(0, 0, 0, 0) }; // x, y in pixels, depth, radius
  const material = new THREE.MeshLambertMaterial(options);
  material.onBeforeCompile = (s) => {
    s.uniforms.eye = eye;
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec4 eye;
      void main() {
        if (vViewPosition.z < eye.z - 0.9) {
          float far = distance(gl_FragCoord.xy, eye.xy) / max(eye.w, 1.);
          vec2 g = mod(floor(gl_FragCoord.xy), 4.);
          float dots = fract(dot(g, vec2(.25, .5625)) + .1);
          if (far < .72 + dots * .28) discard;
        }`);
  };
  return { material, eye };
}

// --- the bells ------------------------------------------------------------------

export function bellShape(k = 1) {
  return join([
    lathe([[0.98, 0], [1.02, 0.08], [0.86, 0.3], [0.68, 0.75], [0.6, 1.2], [0.5, 1.45], [0.2, 1.6], [0, 1.62]].map(([r, y]) => [r * k, y * k]), BRASS, { low: 0x6e5222 }, 20),
    lathe([[0.94, 0.02], [0.6, 0.7], [0.45, 1.3], [0, 1.4]].map(([r, y]) => [r * k * 0.97, y * k]).reverse(), 0x2a2013, {}, 20),
    lathe([[0.72, 0.62], [0.75, 0.68], [0.7, 0.74]].map(([r, y]) => [r * k, y * k]), PATINA, {}, 20),
    tube(0.05 * k, 0.05 * k, 1.1 * k, 0x2c2722, 0, 0.5 * k, 0), ball(0.17 * k, 0x3a332c, 0, -0.08 * k, 0),
  ]);
}

function belfry(b, material, solid, scene, roll) {
  const group = new THREE.Group();
  group.position.set(b.x, 0, b.z);
  const T = 0x4e3c2c, frame = [];
  for (const e of [-1.5, 1.5]) frame.push(box(3.9, 0.36, 0.36, T, 0, 5, e), box(0.36, 0.36, 3.9, T, e, 5.2, 0));
  frame.push(box(3.4, 0.44, 0.44, 0x3b2c20, 0, 5.1, 0));
  // open rafters rather than a roof, so that the bell can be seen from above
  for (const e of [-1.7, 1.7]) for (const s of [-1, 1]) frame.push(box(0.2, 0.2, 2.5, T, e, 6, s * 0.95, { turn: [s * 0.75, 0, 0] }));
  frame.push(box(4, 0.22, 0.22, T, 0, 6.8, 0));
  const top = new THREE.Mesh(join(frame), solid);
  top.castShadow = true;
  const bell = new THREE.Mesh(bellShape(1.15), material);
  bell.geometry.translate(0, -1.9, 0);
  bell.position.y = 5.1;
  const crust = [];
  for (let i = 0; i < 34; i++) {
    const a = roll() * 6.28, y = roll(), r = 1.15 - y * 0.55, l = 0.35 + roll() * 0.8;
    crust.push(piece(new THREE.ConeGeometry(0.16, l, 5), SALT, { at: [Math.cos(a) * r, 3.2 + y * 1.8, Math.sin(a) * r], turn: [Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3], low: 0x8fb3a8, flat: true }));
  }
  for (let i = 0; i < 12; i++) { const a = roll() * 6.28, r = 1.1 + roll() * 1.6; crust.push(piece(new THREE.ConeGeometry(0.22 + roll() * 0.2, 0.7 + roll(), 5), SALT, { at: [Math.cos(a) * r, 0.4, Math.sin(a) * r], turn: [roll() * 0.6 - 0.3, 0, roll() * 0.6 - 0.3], low: 0x8fb3a8, flat: true })); }
  const salt = new THREE.Mesh(join(crust), material);
  salt.castShadow = true;
  group.add(top, bell, salt);
  scene.add(group);
  return { bell, salt, swing: 0, rung: false, t: 0 };
}

// --- the ship ---------------------------------------------------------------------

function buildShip(material, solid) {
  const g = new THREE.Group(), out = [], W = 4.1, H = 0x5a3f2a, D = 0x86694a;
  for (let i = 0; i < 16; i++) out.push(box(W * 2 / 16 - 0.03, 0.12, 12, new THREE.Color(D).multiplyScalar(0.85 + (i * 7 % 5) * 0.07).getHex(), -W + (i + 0.5) * W / 8, -0.05, 0));
  // the bow, narrowing towards the open sea
  for (let i = 0; i < 6; i++) out.push(box(W * 2 * (1 - (i + 1) / 7), 0.12, 0.72, D, 0, -0.05, 6.3 + i * 0.7));
  const rail = (x0, z0, x1, z1) => {
    const l = Math.hypot(x1 - x0, z1 - z0), a = -Math.atan2(z1 - z0, x1 - x0), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    out.push(box(l, 0.16, 0.22, 0x3e2b1d, x, 0.85, z, { turn: [0, a, 0] }), box(l, 1.6, 0.16, H, x, -0.4, z, { turn: [0, a, 0], low: 0x2a1d14 }));
  };
  rail(-W, -6, -W, 6); rail(-W, 6, 0, 10.8); rail(0, 10.8, W, 6); rail(-W, -6, W, -6); rail(W, 2.6, W, 6); rail(W, -6, W, -3.4);
  out.push(tube(0.2, 0.3, 11, 0x4b3626, 0, 5.4, -1.5), box(7.4, 0.24, 0.24, 0x4b3626, 0, 9.4, -1.5), box(6.4, 0.2, 0.2, 0x4b3626, 0, 4, -1.5));
  out.push(tube(0.09, 0.16, 5, 0x4b3626, 0, 1.3, 11.6, { turn: [1.15, 0, 0] }));
  out.push(box(2.6, 1.5, 1.7, 0x6b4f36, 0, 0.7, -4.9), box(2.9, 0.16, 2, 0x3e2b1d, 0, 1.5, -4.9));
  for (const x of [-3.2, 3.2]) out.push(box(0.4, 0.55, 0.4, 0xffc878, x, 1.3, -5.7), tube(0.05, 0.05, 1, 0x222, x, 0.7, -5.7));
  const hull = new THREE.Mesh(join(out), solid);
  hull.castShadow = hull.receiveShadow = true;
  const cloth = new THREE.PlaneGeometry(6.6, 5.2, 8, 8);
  for (let i = 0; i < cloth.attributes.position.count; i++) { const x = cloth.attributes.position.getX(i) / 3.3, y = cloth.attributes.position.getY(i) / 2.6; cloth.attributes.position.setZ(i, (1 - x * x) * (1 - y * y) * 1.1); }
  cloth.translate(0, -2.6, 0);
  cloth.computeVertexNormals();
  const sail = new THREE.Mesh(piece(cloth, 0xcbb994, { low: 0xa8916a }), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  sail.position.set(0, 9.3, -1.3);
  g.add(hull, sail);
  g.position.set(SHIP.x, 0, SHIP.z);
  return { group: g, sail, open: 0, away: 0 };
}

// --- all of it -----------------------------------------------------------------------

export function buildValley(scene, { phone }) {
  const roll = dice(31);
  const texture = new THREE.CanvasTexture(paintGround(phone ? 12.8 : 20));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, DEPTH).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5 }));
  ground.receiveShadow = true;
  scene.add(ground);

  const { material: solid, eye } = cutaway({ vertexColors: true });
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
  const yard = new Yard();
  const make = { house, tree, kiln };
  for (const b of boxes) {
    if (b.look === 'water' || b.look === 'cliff' || b.look === 'mast') continue;
    const out = yard.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    (make[b.look] || clutter)(b, roll, out);
  }
  const rocks = [];
  cliffs(roll, rocks);
  for (const g of rocks) { const p = g.attributes.position.array; yard.at(p[0], p[2]).push(g); }
  for (const s of spots('=')) for (const [dx, dz] of [[-1.7, -1.7], [1.7, 1.7]]) yard.at(s.x, s.z).push(tube(0.16, 0.16, 1.6, 0x3c2d20, s.x + dx, -0.2, s.z + dz));
  yard.build(scene, solid);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(420, 360).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, deep: { value: new THREE.Color() }, glint: { value: new THREE.Color() }, fog: { value: new THREE.Color() }, range: { value: new THREE.Vector2(30, 80) } },
    vertexShader: 'varying vec3 w; varying float d; void main(){ w = position; vec4 v = modelViewMatrix * vec4(position, 1.); d = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: `uniform float t; uniform vec3 deep, glint, fog; uniform vec2 range; varying vec3 w; varying float d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec2 p = w.xz * vec2(.35, .8);
        float a = n(p + vec2(t * .35, t * .2)) + n(p * 2.1 - vec2(t * .5, 0.)) * .5;
        vec3 c = deep * (.7 + a * .45) + glint * smoothstep(1.12, 1.3, a);
        gl_FragColor = vec4(mix(c, fog, smoothstep(range.x, range.y, d)), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  water.position.y = -0.55;
  scene.add(water);

  const bells = BELLS.map((b) => belfry(b, plain, solid, scene, roll));
  const ship = buildShip(plain, solid);
  scene.add(ship.group);

  // pools of light under lamps, kilns and rung bells: painted, as real lights would be too many
  const spotMap = softSpot();
  const glows = [];
  const glow = (x, z, r, color, a) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: spotMap, color, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.set(x, 0.06, z);
    m.userData.a = a;
    scene.add(m);
    glows.push(m);
    return m;
  };
  for (const b of boxes) {
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    if (b.look === 'lamp') glow(x + 0.55, z, 5, 0xc98a3c, 0.34);
    if (b.look === 'kiln') glow(x, z + 3, 4, 0xe0662a, 0.45);
  }
  glow(SHIP.x, SHIP.z - 3, 9, 0xc98a3c, 0.3);
  const halo = BELLS.map((b) => { const m = glow(b.x, b.z, 9, 0xd99a3e, 0); return m; });

  return {
    eye, water, ship, bells,
    /** rung: which bells have been rung; dt and t in seconds. */
    update(dt, t, rung, { open = 0, away = 0 } = {}) {
      water.material.uniforms.t.value = t;
      glows.forEach((g, i) => { g.material.opacity = g.userData.a * (0.86 + Math.sin(t * 7 + i * 5) * 0.06 + Math.sin(t * 13.7 + i) * 0.05); });
      bells.forEach((b, i) => {
        if (rung[i] !== b.rung) { b.rung = rung[i]; b.salt.visible = !b.rung; }
        halo[i].userData.a = b.rung ? 0.4 : 0;
        b.t += dt;
        b.swing *= Math.exp(-dt * 0.28);
        b.bell.rotation.x = Math.sin(b.t * 3.1) * b.swing;
      });
      ship.open += (open - ship.open) * Math.min(1, dt * 1.5);
      ship.away = away;
      ship.sail.scale.y = 0.08 + ship.open * 0.92;
      ship.group.position.set(SHIP.x - away * 0.25, Math.sin(t * 0.9) * 0.05, SHIP.z + away);
    },
    ringBell(i, how = 0.55) { bells[i].swing = how; bells[i].t = 0; },
  };
}
