// Everyone in the valley. Each body part is one instanced mesh, so a hundred soldiers cost a dozen draw calls.
import * as THREE from 'three';
import * as C from '../shared/config.js';
import { angleDiff, clamp, lerp } from '../shared/math.js';
import { ball, box, join, lathe, piece, rock, softSpot, tube } from './geo.js';
import { bellShape } from './scenery.js';

const { WADER, SKITTER, SPITTER, CANTOR, NEST, RIFLE, BULWARK, PITCHER, UMBER } = C;
const man = { tip: 1.45, lift: 0.4, middle: 0.85 }; // how far it turns over, how high the middle then lies, and how far that is from the feet
const LYING = { [WADER]: man, [RIFLE]: man, [PITCHER]: man, [BULWARK]: { tip: 1.45, lift: 0.5, middle: 1 }, [SKITTER]: { tip: 2.9, lift: 0.75, middle: 0 }, [SPITTER]: { tip: 1.5, lift: 0.55, middle: 0.6 } };
export const COATS = [0x3f6fb5, 0xd9a62e, 0xb23a5a, 0x5aa36a];
export const COAT_CSS = ['#7fa8e6', '#f0c14e', '#e77a96', '#8fd19c'];

// Everything looks along +x, stands at y = 0, and has its right hand at +z.
const CLAY = 0xc0623a, CLAY_LOW = 0x7c3a24, BRONZE = 0x9a7434, DARK = 0x2a2320, IRON = 0x4c4a48;
const BONE = 0xe6ebe0, BONE_LOW = 0x7fa196;

const shapes = {
  castBody: () => join([
    lathe([[0.16, 0.52], [0.3, 0.58], [0.4, 0.86], [0.42, 1.04], [0.33, 1.22], [0.15, 1.3]], CLAY, { low: CLAY_LOW }),
    lathe([[0.405, 0.84], [0.45, 0.9], [0.415, 0.96]], BRONZE),
    lathe([[0.14, 1.26], [0.25, 1.38], [0.27, 1.52], [0.2, 1.68], [0.07, 1.74], [0.09, 1.8], [0, 1.84]], CLAY, { low: 0xa04c2c }),
    lathe([[0.275, 1.56], [0.31, 1.6], [0.24, 1.66]], BRONZE),
    ball(0.21, BRONZE, 0, 1.17, 0.42, { size: [1.1, 0.75, 0.95] }), ball(0.21, BRONZE, 0, 1.17, -0.42, { size: [1.1, 0.75, 0.95] }),
    box(0.2, 0.42, 0.44, 0x5a4030, -0.38, 0.98, 0),
  ]),
  castEye: () => join([box(0.06, 0.075, 0.3, 0xffffff, 0.255, 1.5, 0)]),
  castLeg: () => join([tube(0.13, 0.1, 0.4, CLAY_LOW, 0, -0.2, 0), tube(0.12, 0.17, 0.2, CLAY, 0, -0.46, 0), box(0.32, 0.1, 0.22, DARK, 0.05, -0.55, 0)]),
  lance: () => join([
    tube(0.04, 0.05, 1.35, IRON, 0.5, 0, 0, { turn: [0, 0, -Math.PI / 2] }), box(0.55, 0.13, 0.1, 0x5a3c26, -0.12, -0.04, 0), box(0.12, 0.2, 0.12, BRONZE, 0.18, 0, 0),
    piece(new THREE.ConeGeometry(0.06, 0.3, 5), BRONZE, { at: [1.3, 0, 0], turn: [0, 0, -Math.PI / 2] }),
    tube(0.075, 0.075, 0.5, CLAY, 0.02, 0.0, 0.2, { turn: [1, 0, -0.9] }), tube(0.075, 0.075, 0.62, CLAY, 0.22, 0, -0.26, { turn: [-1, 0, -0.9] }),
  ]),
  shield: () => join([
    piece(new THREE.CylinderGeometry(0.95, 0.95, 1.5, 9, 1, true, Math.PI / 2 - 0.62, 1.24).translate(-0.62, 0, 0), BRONZE, { low: 0x4d6b58 }),
    piece(new THREE.CylinderGeometry(0.9, 0.9, 1.5, 9, 1, true, Math.PI / 2 - 0.62, 1.24).scale(-1, 1, 1).rotateY(Math.PI).translate(-0.62, 0, 0), 0x4a3a24),
    ball(0.17, 0x4f8a78, 0.34, 0.05, 0, { size: [0.6, 1, 1] }), box(0.06, 1.5, 0.1, 0x6e5222, 0.34, 0, 0),
    box(0.08, 0.1, 1.1, 0x6e5222, 0.27, 0.66, 0), box(0.08, 0.1, 1.1, 0x6e5222, 0.27, -0.66, 0),
  ]),
  mace: () => join([tube(0.035, 0.045, 0.9, 0x5a3c26, 0, 0.35, 0), ball(0.17, IRON, 0, 0.85, 0), tube(0.08, 0.08, 0.4, CLAY, 0, -0.05, 0), ...[0, 1, 2, 3].map((i) => box(0.05, 0.2, 0.42, BRONZE, 0, 0.85, 0, { turn: [0, i * 0.785, 0] }))]),
  basket: () => join([lathe([[0.2, 0], [0.32, 0.5], [0.28, 0.5], [0, 0.3]], 0x6d5230, { at: [-0.5, 0.85, 0] }, 9), ball(0.15, 0x8c4a30, -0.5, 1.38, 0.1), ball(0.15, 0xa35a38, -0.45, 1.4, -0.12), ball(0.13, 0x8c4a30, -0.62, 1.4, -0.02)]),
  pot: () => join([ball(0.17, 0x9a5236, 0, 0, 0), tube(0.06, 0.08, 0.1, 0x3a2a20, 0, 0.18, 0), ball(0.05, 0xffc060, 0, 0.26, 0)]),
  crest: () => join([
    ...[-2, -1, 0, 1, 2].map((i) => box(0.42, 0.4, 0.05, 0x3c7a6a, -0.08 - Math.abs(i) * 0.04, 1.86, i * 0.045, { turn: [i * 0.28, 0, 0.3] })),
    tube(0.03, 0.03, 2, DARK, -0.5, 1.7, 0), box(0.04, 0.95, 0.62, 0x2f6a5c, -0.52, 2.15, 0.33, { low: 0x1d443c }), ball(0.09, BRONZE, -0.5, 2.72, 0),
    lathe([[0.43, 0.96], [0.5, 1.06], [0.4, 1.2]], 0x4f8a78),
  ]),
  coat: () => join([ // tinted with the warden's own colour
    lathe([[0.5, 0.22], [0.46, 0.3], [0.33, 0.8], [0.3, 1.05], [0.32, 1.2], [0.2, 1.36], [0.1, 1.42]], 0xffffff, { low: 0x8a8a8a }, 14),
    ball(0.15, 0xffffff, 0, 1.22, 0.3), ball(0.15, 0xffffff, 0, 1.22, -0.3),
    box(0.5, 0.05, 0.2, 0xffffff, -0.42, 1.32, 0.05, { turn: [0, 0.2, 0.25] }),
  ]),
  gear: () => join([
    ball(0.17, 0xb98560, 0.03, 1.5, 0), lathe([[0.64, 1.56], [0.66, 1.585], [0.3, 1.72], [0.16, 1.9], [0, 2.0]], 0xc9a968, { low: 0x8a6a38 }, 16), lathe([[0.63, 1.56], [0, 1.62]].reverse(), 0x3d2e1c, {}, 16),
    lathe([[0.3, 1.725], [0.32, 1.76], [0.25, 1.8]], 0x3a2a20, {}, 16),
    lathe([[0.335, 0.86], [0.36, 0.91], [0.33, 0.96]], 0x3a2a20, {}, 14), box(0.1, 0.12, 0.14, BRONZE, 0.34, 0.91, 0),
  ]),
  back: () => { const g = bellShape(0.3); return g; },
  boot: () => join([tube(0.09, 0.09, 0.42, DARK, 0, -0.21, 0), box(0.28, 0.12, 0.16, 0x1c1714, 0.05, -0.42, 0)]),
  sleeve: () => join([tube(0.13, 0.1, 0.5, 0xffffff, 0.25, 0, 0, { turn: [0, 0, -Math.PI / 2] })]), // the left arm, which does the magic
  palm: () => join([ball(0.085, 0xb98560, 0.55, 0, 0), box(0.14, 0.13, 0.04, 0xb98560, 0.62, 0.05, 0, { turn: [0, Math.PI / 2, 0] })]),
  lamp: () => join([box(0.14, 0.2, 0.14, 0xffe2a0, 0, 0, 0), box(0.18, 0.04, 0.18, DARK, 0, 0.11, 0), box(0.18, 0.04, 0.18, DARK, 0, -0.11, 0), tube(0.012, 0.012, 0.16, DARK, 0, 0.2, 0)]),
  // a katana: an ordinary hilt, and a blade that is nothing but light
  hilt: () => join([
    tube(0.052, 0.058, 0.62, 0x1f2a33, -0.22, 0, 0, { turn: [0, 0, -Math.PI / 2] }), ...[0, 1, 2, 3, 4, 5].map((i) => box(0.075, 0.075, 0.075, 0xcdbb95, -0.46 + i * 0.094, 0.028, 0, { turn: [0, Math.PI / 4, 0] })),
    tube(0.066, 0.066, 0.06, BRONZE, -0.54, 0, 0, { turn: [0, 0, -Math.PI / 2] }), tube(0.19, 0.19, 0.045, BRONZE, 0.1, 0, 0, { turn: [0, 0, -Math.PI / 2] }, 14), box(0.09, 0.08, 0.11, BRONZE, 0.15, 0, 0),
    ball(0.08, 0xb98560, -0.03, 0, 0), ball(0.08, 0xb98560, -0.38, 0, 0),
  ]),
  blade: () => blade(0),
  bladeRim: () => blade(0.05),
  bladeGlow: () => new THREE.PlaneGeometry(2.9, 1.15).rotateX(-Math.PI / 2).translate(1.05, 0, 0.1),
  wader: () => join([
    lathe([[0.1, 0.7], [0.3, 0.85], [0.34, 1.15], [0.24, 1.5], [0.13, 1.72]], BONE, { low: BONE_LOW, turn: [0, 0, -0.16] }, 9),
    ...[0.9, 1.08, 1.26].map((y) => lathe([[0.335, y], [0.37, y + 0.03], [0.33, y + 0.07]], 0xb7c9bc, { turn: [0, 0, -0.16] }, 9)),
    ...Array.from({ length: 7 }, (_, i) => { const a = (i / 7) * 6.28; return piece(new THREE.ConeGeometry(0.11, 0.55, 4).translate(0, 0.27, 0), BONE, { at: [0.33, 1.72, 0], turn: [Math.sin(a) * 0.95, 0, -0.75 - Math.cos(a) * 0.95], low: 0xa9bfb2, flat: true }); }),
    ...[0, 1, 2].map((i) => piece(new THREE.ConeGeometry(0.07, 0.4, 4), BONE, { at: [-0.2, 1.05 + i * 0.22, (i - 1) * 0.12], turn: [0, 0, 1.2], flat: true })),
  ]),
  waderMaw: () => join([ball(0.12, 0xffffff, 0.42, 1.8, 0)]),
  waderArm: () => join([tube(0.055, 0.045, 0.6, BONE, 0, -0.3, 0), tube(0.045, 0.02, 0.65, BONE_LOW, 0.12, -0.85, 0, { turn: [0, 0, 0.35] }), piece(new THREE.ConeGeometry(0.05, 0.3, 4), 0xf4f6ea, { at: [0.3, -1.2, 0], turn: [0, 0, -2.4] })]),
  waderLeg: () => join([tube(0.07, 0.045, 0.45, BONE_LOW, 0.06, -0.2, 0, { turn: [0, 0, 0.3] }), tube(0.045, 0.02, 0.5, BONE_LOW, 0.02, -0.6, 0, { turn: [0, 0, -0.3] })]),
  skitter: () => join([
    ball(0.3, BONE, 0, 0.36, 0, { size: [1.1, 0.65, 1], low: BONE_LOW }), ...Array.from({ length: 5 }, (_, i) => piece(new THREE.ConeGeometry(0.07, 0.4, 4), 0xf4f6ea, { at: [-0.05 + Math.cos(i * 1.26) * 0.14, 0.6, Math.sin(i * 1.26) * 0.14], turn: [Math.sin(i * 1.26) * 0.6, 0, -Math.cos(i * 1.26) * 0.6], flat: true })),
  ]),
  skitterLeg: () => join([tube(0.045, 0.035, 0.42, BONE, 0.2, 0.1, 0, { turn: [0, 0, -1.1] }), piece(new THREE.ConeGeometry(0.045, 0.55, 4), BONE_LOW, { at: [0.45, -0.06, 0], turn: [0, 0, 2.8] })]),
  spitter: () => join([
    lathe([[0.2, 0.3], [0.5, 0.5], [0.62, 0.85], [0.5, 1.2], [0.26, 1.42], [0.3, 1.62], [0.22, 1.6], [0, 1.4]], 0xcfdcc4, { low: 0x6f9a86 }, 10),
    ...Array.from({ length: 8 }, (_, i) => ball(0.09 + (i % 3) * 0.03, 0xb4e0c4, Math.cos(i * 2.4) * 0.52, 0.65 + (i % 4) * 0.16, Math.sin(i * 2.4) * 0.52, {}, 6)),
    ...[0, 1, 2, 3].map((i) => piece(new THREE.ConeGeometry(0.13, 0.7, 5), BONE_LOW, { at: [Math.cos(i * 1.57 + 0.78) * 0.45, 0.2, Math.sin(i * 1.57 + 0.78) * 0.45], turn: [Math.sin(i * 1.57 + 0.78) * -2.6, 0, Math.cos(i * 1.57 + 0.78) * 2.6] })),
  ]),
  cantor: () => join([
    lathe([[1.5, 0], [1.35, 0.4], [1, 1.5], [0.85, 2.6], [0.95, 3.2], [0.6, 3.7], [0.3, 3.95]], 0xd4ddcf, { low: 0x55786c }, 12),
    ...[0.9, 1.5, 2.1, 2.7].map((y, i) => lathe([[1.22 - i * 0.12, y], [1.34 - i * 0.13, y + 0.08], [1.18 - i * 0.12, y + 0.16]], 0xf2f5e8, {}, 12)),
    ...[-3, -2, -1, 0, 1, 2, 3].map((i) => tube(0.15, 0.17, 3 - Math.abs(i) * 0.45, 0x8fae9e, -0.75 - Math.abs(i) * 0.02, 3.5 - Math.abs(i) * 0.3, i * 0.34, { low: 0x3f6257 })),
    ...[-3, -2, -1, 0, 1, 2, 3].map((i) => tube(0.12, 0.12, 0.05, 0x18302a, -0.75, 5.02 - Math.abs(i) * 0.525, i * 0.34)),
    ...Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * 6.28; return piece(new THREE.ConeGeometry(0.26, 1.5, 4).translate(0, 0.75, 0), BONE, { at: [0.55, 3.8, 0], turn: [Math.sin(a) * 1, 0, -0.95 - Math.cos(a) * 1], low: 0xa9bfb2, flat: true }); }),
  ]),
  cantorMaw: () => join([ball(0.42, 0xffffff, 0.85, 4, 0)]),
  cantorArm: () => join([tube(0.2, 0.15, 1.7, BONE, 0, -0.8, 0), tube(0.15, 0.07, 1.6, BONE_LOW, 0.35, -2.2, 0, { turn: [0, 0, 0.45] }), ...[-1, 0, 1].map((i) => piece(new THREE.ConeGeometry(0.09, 0.8, 4), 0xf4f6ea, { at: [0.75, -3.05, i * 0.16], turn: [0, 0, -2.6] }))]),
  nest: () => join([
    ...Array.from({ length: 13 }, (_, i) => { const a = i * 2.4, r = 0.25 + (i / 13) * 1.15, h = 3 - r * 1.5 + (i % 3) * 0.3; return piece(new THREE.ConeGeometry(0.34, h, 6), BONE, { at: [Math.cos(a) * r, h / 2 - 0.1, Math.sin(a) * r], turn: [Math.sin(a) * r * 0.25, 0, -Math.cos(a) * r * 0.25], low: BONE_LOW, flat: true }); }),
    ...Array.from({ length: 9 }, (_, i) => rock(0.35, 0xb7c9bc, Math.cos(i * 0.7) * 1.45, 0.15, Math.sin(i * 0.7) * 1.45, { turn: [i, i * 2, 0] })),
  ]),
  nestGlow: () => join(Array.from({ length: 7 }, (_, i) => ball(0.14, 0xffffff, Math.cos(i * 0.9 + 0.3) * 0.95, 0.5 + (i % 3) * 0.45, Math.sin(i * 0.9 + 0.3) * 0.95, {}, 6))),
};
const CAPACITY = { castBody: 90, castEye: 90, castLeg: 180, lance: 70, shield: 40, mace: 40, basket: 30, pot: 50, crest: 2, coat: 4, gear: 4, back: 4, boot: 8, sleeve: 4, palm: 4, lamp: 4, hilt: 4, blade: 4, bladeRim: 4, bladeGlow: 4, wader: 70, waderMaw: 70, waderArm: 140, waderLeg: 140, skitter: 50, skitterLeg: 250, spitter: 30, cantor: 1, cantorMaw: 1, cantorArm: 4, nest: 3, nestGlow: 3 };
const GLOWING = new Set(['blade', 'bladeRim', 'bladeGlow', 'castEye', 'waderMaw', 'cantorMaw', 'nestGlow']);

const root = new THREE.Matrix4(), out = new THREE.Matrix4(), local = new THREE.Matrix4();
const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), tint = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);

export class Actors {
  constructor(scene) {
    const solid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), bright = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const light = { fog: false, toneMapped: false }; // keeps the colour its owner picked
    const own = {
      blade: new THREE.MeshBasicMaterial(light),
      bladeRim: new THREE.MeshBasicMaterial({ ...light, side: THREE.BackSide }), // seen only around the edges of the blade
      bladeGlow: new THREE.MeshBasicMaterial({ ...light, map: softSpot(), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }),
    };
    this.parts = {};
    for (const [name, make] of Object.entries(shapes)) {
      const mesh = new THREE.InstancedMesh(make(), own[name] || (GLOWING.has(name) ? bright : solid), CAPACITY[name]);
      if (name === 'bladeGlow') mesh.renderOrder = 5;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY[name] * 3).fill(1), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = !GLOWING.has(name);
      mesh.count = 0;
      scene.add(mesh);
      this.parts[name] = mesh;
    }
    this.seen = new Map(); // what each unit was doing, for smooth motion
    // round shadows under everyone, as only the lantern casts real ones
    this.eyes = new THREE.Color(0xffc060);
    this.tip = this.lift = this.middle = 0;
  }

  begin() { for (const p of Object.values(this.parts)) p.count = 0; }
  end() {
    for (const p of Object.values(this.parts)) {
      p.visible = p.count > 0;
      if (!p.count) continue;
      p.instanceMatrix.clearUpdateRanges();
      p.instanceMatrix.addUpdateRange(0, p.count * 16);
      p.instanceMatrix.needsUpdate = true;
      p.instanceColor.clearUpdateRanges();
      p.instanceColor.addUpdateRange(0, p.count * 3);
      p.instanceColor.needsUpdate = true;
    }
    for (const [id, a] of this.seen) if (a.on) a.on = false; else this.seen.delete(id);
  }

  stand(x, y, z, yaw, lean = 0, side = 0, k = 1, ky = k) {
    if (this.tip) { // lying, or on the way there: turned over around the middle, not the feet
      const by = Math.sin(this.tip) * this.middle;
      x += Math.cos(yaw) * by; z += Math.sin(yaw) * by; y += this.lift; lean += this.tip;
    }
    root.compose(v.set(x, y, z), q.setFromEuler(e.set(side, -yaw, lean, 'YXZ')), s.set(k, ky, k));
  }

  add(name, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, k = 1) {
    const p = this.parts[name];
    if (p.count >= CAPACITY[name]) return;
    local.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s.setScalar(k));
    out.multiplyMatrices(root, local);
    p.setMatrixAt(p.count, out);
    p.setColorAt(p.count, color || WHITE);
    p.count++;
  }

  memory(id, x, z) {
    let a = this.seen.get(id);
    if (!a) this.seen.set(id, a = { x, z, step: Math.random() * 6, pace: 0, flash: 0, health: 1, st: 0, since: 0, tip: 0, lift: 0, tone: 0.88 + Math.random() * 0.24, yaw: null });
    a.on = true;
    return a;
  }

  /** Draws one unit and returns what is remembered about it. */
  unit(id, kind, x, z, yaw, st, health, dt, t) {
    const a = this.memory(id, x, z);
    if (dt > 0) a.pace += (Math.hypot(x - a.x, z - a.z) / dt - a.pace) * Math.min(1, dt * 10);
    this.topple(a, kind, st, (x - a.x) * Math.cos(yaw) + (z - a.z) * Math.sin(yaw), dt);
    a.x = x;
    a.z = z;
    a.kind = kind;
    if (health < a.health - 0.01) a.flash = 1;
    a.health = health;
    a.flash = Math.max(0, a.flash - dt * 7);
    if (st !== a.st) { a.st = st; a.since = 0; }
    a.since += dt;
    a.step += a.pace * dt * 2.3;
    const hot = 1 + a.flash * 2.2;
    tint.setRGB(a.tone * hot, a.tone * hot, a.tone * hot);
    let rise = 1;
    if (st === C.S_RISE) rise = clamp(a.since / 0.8, 0.02, 1);
    if (C.isCast(kind)) this.cast(a, kind, x, z, yaw, st, rise, t);
    else this.hush(a, kind, x, z, yaw, st, rise, t);
    this.tip = 0;
    return a;
  }

  /** Flung by magic, lying there, or getting up again. ahead: how far the unit just moved the way it looks. */
  topple(a, kind, st, ahead, dt) {
    const flung = st === C.S_FLUNG, down = flung || st === C.S_FALLEN, how = LYING[kind];
    if (!how) return;
    if (!a.tip && down) a.over = 0;
    if (down && !a.over && (Math.abs(ahead) > 0.02 || !flung)) a.over = ahead > 0.02 ? -1 : 1; // on its face or on its back
    const k = Math.min(1, dt * (down ? 13 : 5.5));
    a.tip += ((down ? how.tip * (a.over || 1) : 0) - a.tip) * k;
    a.lift += ((down ? how.lift + (flung ? 0.7 : 0) : 0) - a.lift) * k;
    if (!down && Math.abs(a.tip) < 0.02) a.tip = a.lift = 0;
    this.tip = a.tip;
    this.lift = a.lift;
    this.middle = how.middle;
  }

  cast(a, kind, x, z, yaw, st, rise, t) {
    const k = kind === UMBER ? 1.45 : kind === BULWARK ? 1.2 : 1, walk = clamp(a.pace / 3, 0, 1), sw = Math.sin(a.step) * 0.75 * walk;
    const stun = st === C.S_STUN || st === C.S_FALLEN || st === C.S_FLUNG ? 1 : 0, kneel = st === C.S_KNEEL ? 1 : 0, wind = st === C.S_WINDUP ? 1 : 0;
    const bob = Math.abs(Math.cos(a.step)) * 0.06 * walk;
    this.stand(x, (rise - 1) * 1.6 + bob - kneel * 0.42 * k, z, yaw, -0.05 - walk * 0.1 - kneel * 0.3 + stun * Math.sin(t * 9 + a.step) * 0.18, stun * Math.cos(t * 7 + a.step) * 0.16, k);
    this.add('castBody', tint);
    const flick = stun || kneel ? (Math.sin(t * 30 + a.step * 5) > 0 ? 0.25 : 1) : 1;
    this.add('castEye', eyeTint.copy(this.eyes).multiplyScalar(flick * (1 + wind * 1.2)));
    this.add('castLeg', tint, 0, 0.6, 0.17, 0, 0, sw - kneel * 1.2);
    this.add('castLeg', tint, 0, 0.6, -0.17, 0, 0, -sw + kneel * 0.4);
    const hit = st === C.S_STRIKE ? 1 - clamp(a.since / 0.2, 0, 1) : 0;
    if (kind === RIFLE || kind === UMBER) {
      if (kind === UMBER) this.add('crest', tint);
      if (!kneel) this.add('lance', tint, 0.2 - hit * 0.18, 1.06, 0.2, 0, wind ? 0 : 0.25, stun ? -0.6 : wind ? 0 : -0.22);
    } else if (kind === BULWARK) {
      this.add('shield', tint, stun ? 0.3 : 0.5, stun ? 0.75 : 0.86, -0.12, 0, stun ? 0.9 : 0, stun ? 0.4 : 0);
      this.add('mace', tint, 0.1, 1.05, 0.55, 0, 0, wind ? 0.9 : -0.5 - hit * 1.4);
    } else if (kind === PITCHER) {
      this.add('basket', tint);
      if (wind) this.add('pot', tint, -0.1, 1.98, 0.32);
      else if (!hit) this.add('pot', tint, 0.38, 1, 0.3);
    }
  }

  hush(a, kind, x, z, yaw, st, rise, t) {
    const walk = clamp(a.pace / 2.4, 0, 1), sw = Math.sin(a.step * 1.1), wind = st === C.S_WINDUP ? 1 : 0, asleep = st === C.S_ASLEEP ? 1 : 0, stun = st === C.S_STUN ? 1 : 0;
    const maw = eyeTint.setRGB(0.35, 0.95, 0.78).multiplyScalar(wind ? 2.2 : 0.75 + Math.sin(t * 3 + a.step) * 0.2);
    const hit = st === C.S_STRIKE ? 1 : 0;
    if (kind === WADER) {
      this.stand(x, (rise - 1) * 1.9 - asleep * 0.62, z, yaw, asleep * -0.9 - walk * 0.12 + stun * Math.sin(t * 11) * 0.25 - hit * 0.35 + wind * 0.25, sw * 0.08 * walk, 1.06);
      this.add('wader', tint);
      this.add('waderMaw', maw);
      const swing = wind ? 2.3 : hit ? 0.7 : 0.35 + sw * 0.35 * walk;
      this.add('waderArm', tint, 0.12, 1.45, 0.3, 0.12, 0, swing);
      this.add('waderArm', tint, 0.12, 1.45, -0.3, -0.12, 0, wind ? 2.1 : hit ? 0.7 : 0.35 - sw * 0.35 * walk);
      this.add('waderLeg', tint, 0, 0.85, 0.14, 0, 0, sw * 0.6 * walk);
      this.add('waderLeg', tint, 0, 0.85, -0.14, 0, 0, -sw * 0.6 * walk);
    } else if (kind === SKITTER) {
      this.stand(x, (rise - 1) + Math.abs(sw) * 0.08 * walk - asleep * 0.12 + (hit ? 0.35 : 0), z, yaw, wind * 0.4 - hit * 0.3, stun * Math.sin(t * 14) * 0.4, 1.15);
      this.add('skitter', tint);
      for (let i = 0; i < 5; i++) { const b = (i / 5) * 6.28 + 0.3; this.add('skitterLeg', tint, 0, 0.32, 0, 0, b, Math.sin(a.step * 3 + i * 2.1) * 0.35 * walk); }
    } else if (kind === SPITTER) {
      const puff = 1 + (wind ? 0.25 * clamp(a.since / 0.5, 0, 1) : hit ? -0.12 : Math.sin(t * 2.2 + a.step) * 0.04);
      this.stand(x, (rise - 1) * 1.6, z, yaw, wind * 0.2 - hit * 0.25, sw * 0.12 * walk + stun * Math.sin(t * 11) * 0.2, puff, (asleep ? 0.6 : 1) / puff);
      this.add('spitter', tint);
    } else if (kind === CANTOR) {
      this.stand(x, (rise - 1) * 5 + Math.sin(t * 1.7) * 0.08, z, yaw, -0.06 - hit * 0.3 + wind * 0.2, Math.sin(t * 1.1) * 0.05, 1.05);
      this.add('cantor', tint);
      this.add('cantorMaw', maw, 0, 0, 0, 0, 0, 0, 1);
      const up = wind ? 1.9 : hit ? 0.5 : 0.35;
      this.add('cantorArm', tint, 0.3, 3.1, 0.95, 0.25, 0, up + Math.sin(t * 1.3) * 0.15);
      this.add('cantorArm', tint, 0.3, 3.1, -0.95, -0.25, 0, up + Math.cos(t * 1.2) * 0.15);
      this.add('cantorArm', tint, 0, 2.5, 1, 0.7, 0, 0.1 + Math.sin(t * 1.9) * 0.2, 0.8);
      this.add('cantorArm', tint, 0, 2.5, -1, -0.7, 0, 0.1 + Math.cos(t * 1.8) * 0.2, 0.8);
    } else if (kind === NEST) {
      const beat = 1 + Math.sin(t * 2.4 + a.step) * 0.025;
      this.stand(x, 0, z, yaw, 0, 0, beat, 1.05 / beat);
      this.add('nest', tint);
      this.add('nestGlow', maw);
    }
  }

  /** A warden. feet: how fast they walk; state: up, down, lost or safe. */
  warden(id, num, x, z, yaw, state, dt, t, { dash = false, hurt = 0, armed = true, color = lightOf(C.TINT) } = {}) {
    const a = this.memory(`w${id}`, x, z);
    let vx = 0, vz = 0;
    if (dt > 0) { vx = (x - a.x) / dt; vz = (z - a.z) / dt; a.pace += (Math.min(9, Math.hypot(vx, vz)) - a.pace) * Math.min(1, dt * 12); }
    a.x = x;
    a.z = z;
    if (a.pace > 0.6) a.way = Math.atan2(vz, vx) || a.way || 0;
    a.step += a.pace * dt * 1.9;
    const walk = clamp(a.pace / 4, 0, 1), rel = angleDiff(yaw, a.way ?? yaw), fwd = Math.cos(rel) * walk, side = Math.sin(rel) * walk, sw = Math.sin(a.step * 2.2) * 0.8;
    const hot = 1 + hurt * 1.6, coat = coatTint.set(COATS[num]).multiplyScalar(1.25 * hot);
    tint.setRGB(hot, hot, hot);
    if (state === 'down') this.stand(x, -0.25, z, yaw, 0.25, 1.1 + Math.sin(t * 3) * 0.05, 1.08);
    else this.stand(x, Math.abs(Math.cos(a.step * 2.2)) * 0.05 * walk, z, yaw, -fwd * 0.14 - (dash ? 0.5 : 0), side * 0.14, 1.08);
    this.add('coat', coat);
    this.add('gear', tint);
    this.add('back', tint, -0.42, 0.82, 0, 0, 0, 0.12 + sw * 0.12 * walk);
    this.add('boot', tint, 0, 0.48, 0.13, sw * side * 0.6, 0, sw * fwd * 0.9);
    this.add('boot', tint, 0, 0.48, -0.13, -sw * side * 0.6, 0, -sw * fwd * 0.9);
    if (state !== 'up') return a;
    this.add('lamp', tint, 0.36, 0.72, -0.24, 0, 0, sw * 0.18 * walk);
    a.spell = Math.max(0, (a.spell || 0) - dt);
    const reach = Math.min(1, a.spell * 6), draw = a.pulls ? 0.22 * (1 - a.spell / SPELL) : -0.1 * (1 - a.spell / SPELL); // the hand comes back, or thrusts out
    const arm = [reach * (0.2 - draw), 1.2, -0.3 + reach * 0.12, 0, 0, lerp(-1.25 + sw * 0.25 * walk, 0.06, reach)];
    this.add('sleeve', coat, ...arm);
    this.add('palm', tint, ...arm);
    if (!armed) return a;
    a.swing = Math.max(0, (a.swing || 0) - dt);
    const k = 1 - a.swing / SWING, busy = a.swing > 0, way = a.swingWay || 1, ease = 1 - (1 - k) ** 2.2;
    const turn = dash ? 0.12 : !busy ? -0.75 : a.spin ? way * (3.14 - ease * 6.28) : way * (1.35 - ease * 2.7), hand = 0.48;
    const flip = busy && way < 0 ? Math.PI : 0; // the edge leads
    this.katana(tint, color, (busy || dash ? 1.25 : 0.85) + Math.sin(t * 5 + num) * 0.06, Math.cos(turn) * hand, busy || dash ? 1.1 : 0.95, -Math.sin(turn) * hand, flip, turn, busy || dash ? 0 : -0.14);
    return a;
  }

  katana(shade, color, glow, ...at) {
    this.add('hilt', shade, ...at);
    this.add('blade', eyeTint.copy(color).lerp(WHITE, 0.82), ...at);
    this.add('bladeRim', color, ...at);
    this.add('bladeGlow', eyeTint.copy(color).multiplyScalar(glow), ...at);
  }

  /** A katana in flight, spinning around its middle. */
  thrown(x, z, t, color) {
    this.stand(x, 1.05, z, t * 26);
    this.katana(WHITE, color, 1.35, -0.75, 0, 0, Math.PI);
  }
}
/** Starts a swing; n counts those in a row. */
export function swing(a, n) { a.swing = SWING; a.swingWay = n % 2 ? 1 : -1; a.spin = n % 3 === 0; }
/** Starts a push or a pull. */
export function gesture(a, pulls) { a.spell = SPELL; a.pulls = pulls; }
const SWING = C.CUT_TIME, SPELL = 0.42;
const eyeTint = new THREE.Color(), coatTint = new THREE.Color();
export { NEST, CANTOR, UMBER, SPITTER, SKITTER };
/** The blade, seen from the side: gently curved, the edge on the outside, cut at a slant at the tip. grow makes it larger all round. */
function blade(grow) {
  const BEND = 0.34, R = 1.95 / BEND, edge = [], back = [];
  const at = (t, w) => { const a = t * BEND; return new THREE.Vector2(0.17 + Math.sin(a) * R + Math.sin(a) * w, R * (1 - Math.cos(a)) - Math.cos(a) * w); };
  for (let i = 0; i <= 14; i++) { const t = (i / 14) * 0.91; edge.push(at(t, 0.085 - t * 0.022 + grow)); }
  for (let i = 0; i <= 14; i++) { const t = i / 14 + (i === 14 ? grow / 2 : 0); back.push(at(t, -0.055 + t * 0.012 - grow)); }
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([...edge, ...back.reverse()]), { depth: 0.05 + grow, bevelEnabled: false });
  return g.translate(0, 0, -(0.05 + grow) / 2).rotateX(Math.PI / 2);
}
/** A colour as light: as bright as it can be. Black, which no light is, becomes white. */
export function lightOf(rgb, to = new THREE.Color()) {
  to.set(rgb);
  const m = Math.max(to.r, to.g, to.b);
  return m < 0.004 ? to.set(0xffffff) : to.multiplyScalar(1 / m);
}
