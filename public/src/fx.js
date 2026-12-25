// Bolts, sparks, shards, stains, shock waves, thrown pots and the weather.
import * as THREE from 'three';
import { reach } from '../shared/map.js';
import { ball, join, piece, softSpot, tube } from './geo.js';

const MAX_SPARKS = 900, MAX_SHARDS = 260, MAX_STAINS = 170, MAX_BOLTS = 160;
const M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), K = new THREE.Color();
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;

/** Dots with their own size, colour and opacity. */
class Dots {
  constructor(scene, max, additive) {
    this.max = max;
    this.list = [];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute vec4 look; attribute float size; uniform float scale; varying vec4 c; void main(){ c = look; vec4 v = modelViewMatrix * vec4(position, 1.); gl_PointSize = size * scale / -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .1, d) * c.a; if (a < .004) discard; gl_FragColor = vec4(c.rgb, a); \n#include <colorspace_fragment>\n }',
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 5 : 4;
    scene.add(this.points);
  }

  add(p) { if (this.list.length >= this.max) this.list.shift(); p.life = p.t; K.set(p.color); p.r = K.r; p.g = K.g; p.b = K.b; this.list.push(p); }

  update(dt) {
    const { position, look, size } = this.points.geometry.attributes;
    let n = 0;
    this.list = this.list.filter((p) => (p.t -= dt) > 0);
    for (const p of this.list) {
      const drag = Math.exp(-dt * (p.drag ?? 1));
      p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag - (p.fall ?? 0) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.04) { p.y = 0.04; p.vy *= -0.35; }
      const k = p.t / p.life;
      position.setXYZ(n, p.x, p.y, p.z);
      look.setXYZW(n, p.r, p.g, p.b, (p.a ?? 1) * (p.fade ? Math.sin(k * Math.PI) : k));
      size.setX(n, p.s + (p.grow ?? 0) * (1 - k));
      n++;
    }
    this.points.geometry.setDrawRange(0, n);
    position.needsUpdate = look.needsUpdate = size.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, { calm = false } = {}) {
    this.calm = calm;
    this.bolts = [];
    this.shards = [];
    this.stains = 0;
    this.rings = [];
    this.pots = [];
    this.marks = [];
    this.arcs = [];
    this.streaks = [];
    this.spare = {};
    this.shake = 0;
    this.smoke = new Dots(scene, 420, false);
    this.sparks = new Dots(scene, MAX_SPARKS, true);

    const inst = (geo, mat, max, order = 0) => {
      const m = new THREE.InstancedMesh(geo, mat, max);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = order;
      scene.add(m);
      return m;
    };
    const glow = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
    this.boltMesh = inst(new THREE.BoxGeometry(1, 1, 1).translate(-0.5, 0, 0), new THREE.MeshBasicMaterial(glow), MAX_BOLTS * 2, 6);
    this.shardMesh = inst(new THREE.TetrahedronGeometry(0.17), new THREE.MeshLambertMaterial(), MAX_SHARDS);
    this.shardMesh.castShadow = true;
    this.stainMesh = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.splat(), transparent: true, depthWrite: false, opacity: 0.62, polygonOffset: true, polygonOffsetFactor: -2 }), MAX_STAINS, 1);
    this.ringGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.streakGeo = new THREE.PlaneGeometry(1, 1.7).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
    this.scene = scene;
    this.potGeo = join([ball(0.2, 0x9a5236, 0, 0, 0), tube(0.07, 0.09, 0.12, 0x3a2a20, 0, 0.2, 0)]);
    this.potMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.spitGeo = piece(new THREE.SphereGeometry(0.26, 8, 6), 0xb4f0d0);
    this.spitMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.soft = softSpot();

    // a few real lights, passed around between flashes; their number never changes
    this.lights = Array.from({ length: 3 }, () => { const l = new THREE.PointLight(0xffc070, 0, 13, 1.4); l.userData.t = 0; scene.add(l); return l; });

    // weather: motes that wrap around the camera
    const n = calm ? 60 : 420, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([Math.random() * 50, Math.random() * 14, Math.random() * 50], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.air = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, at: { value: new THREE.Vector3() }, color: { value: new THREE.Color(0xbfd8cc) }, fall: { value: 0.3 }, scale: { value: 600 }, a: { value: 0.35 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `uniform float t, fall, scale; uniform vec3 at; varying float k;
        void main(){ vec3 p = position + vec3(t * .9 + sin(t * .6 + position.z) * .8, -t * fall, t * .35 + cos(t * .5 + position.x) * .6);
          p.xz = mod(p.xz - at.xz, 50.) - 25. + at.xz; p.y = mod(p.y, 14.);
          k = smoothstep(0., 1.5, p.y) * smoothstep(14., 10., p.y); vec4 v = modelViewMatrix * vec4(p, 1.);
          gl_PointSize = (.05 + fract(position.x * 7.3) * .07) * scale / -v.z; gl_Position = projectionMatrix * v; }`,
      fragmentShader: 'uniform vec3 color; uniform float a; varying float k; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(color, smoothstep(1., .2, d) * k * a); \n#include <colorspace_fragment>\n }',
    }));
    this.air.frustumCulled = false;
    this.air.renderOrder = 7;
    scene.add(this.air);
  }

  splat() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    for (let i = 0; i < 46; i++) { const a = Math.random() * 7, d = Math.random() ** 1.5 * 52; g.globalAlpha = 0.25 + Math.random() * 0.6; g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + (1 - d / 56) * 15 * Math.random(), 0, 7); g.fill(); }
    return new THREE.CanvasTexture(c);
  }

  flash(x, y, z, color = 0xffc070, power = 26, time = 0.09) {
    const l = this.lights.reduce((a, b) => (a.userData.t < b.userData.t ? a : b));
    l.position.set(x, y, z);
    l.color.set(color);
    l.userData = { t: time, all: time, power };
  }

  spark(x, y, z, n, color, { speed = 6, up = 3, t = 0.35, s = 0.16, fall = 12, dir = null } = {}) {
    for (let i = 0; i < n; i++) {
      const a = dir === null ? Math.random() * 6.28 : dir + rnd(0.7), v = speed * (0.3 + Math.random() * 0.7);
      this.sparks.add({ x, y, z, vx: Math.cos(a) * v, vy: up * Math.random(), vz: Math.sin(a) * v, t: t * (0.5 + Math.random() * 0.8), s: s * (0.6 + Math.random() * 0.8), color, fall, drag: 2 });
    }
  }

  puff(x, y, z, n, color, { speed = 1.5, s = 0.8, grow = 1.4, t = 0.9, a = 0.4, up = 0.8 } = {}) {
    for (let i = 0; i < n; i++) { const b = Math.random() * 6.28, v = speed * Math.random(); this.smoke.add({ x: x + rnd(0.2), y: y + rnd(0.2), z: z + rnd(0.2), vx: Math.cos(b) * v, vy: up * Math.random(), vz: Math.sin(b) * v, t: t * (0.6 + Math.random() * 0.6), s: s * (0.6 + Math.random() * 0.6), grow, color, a, drag: 2.4 }); }
  }

  /** A bolt to look at. foe: whose; ahead: seconds it has to catch up; hits: called with (x, z, dx, dz, step), returns how far until it meets someone, or -1. */
  bolt({ x, z, a, speed, range, foe, look, ahead = 0 }) {
    if (this.bolts.length >= MAX_BOLTS) this.bolts.shift();
    const dx = Math.cos(a), dz = Math.sin(a);
    this.bolts.push({ x, z, dx, dz, a, speed, left: reach(x, z, dx, dz, range), wall: reach(x, z, dx, dz, range) < range - 0.01, gone: 0, foe, look, ahead });
  }

  /** Takes a foe's bolt that was cut out of the air off the picture. */
  douse(x, z) {
    let best = -1, near = 2.5;
    this.bolts.forEach((b, i) => { const d = Math.hypot(b.x - x, b.z - z); if (b.foe && d < near) { near = d; best = i; } });
    if (best >= 0) this.bolts.splice(best, 1);
  }

  break(x, z, a, k = 1, colors = [0xb85c34, 0x8a4028, 0xd07a4a, 0x9a7434], n = 13) {
    for (let i = 0; i < n; i++) {
      if (this.shards.length >= MAX_SHARDS) this.shards.shift();
      const b = a + rnd(1.3), v = 2 + Math.random() * 6;
      this.shards.push({ x: x + rnd(0.25), y: 0.3 + Math.random() * 1.3 * k, z: z + rnd(0.25), vx: Math.cos(b) * v, vy: 1.5 + Math.random() * 4.5, vz: Math.sin(b) * v, rx: rnd(3), ry: rnd(3), w: rnd(12), t: 3.5 + Math.random() * 4, s: (0.55 + Math.random() * 1.3) * k, color: colors[i % colors.length] });
    }
  }

  stain(x, z, size, color) {
    const i = this.stains++ % MAX_STAINS, m = this.stainMesh;
    M.compose(V.set(x, 0.025 + (i % 20) * 0.0012, z), Q.setFromEuler(E.set(0, Math.random() * 6.28, 0)), S.set(size, 1, size));
    m.setMatrixAt(i, M);
    m.setColorAt(i, K.set(color));
    m.count = Math.min(MAX_STAINS, this.stains);
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }

  /** A flat piece of light with a shader of its own. They are used again and again, as building a shader takes longer than a frame. */
  sheet(kind, geo, values, look) {
    let m = this.spare[kind]?.pop();
    if (!m) {
      m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...look, uniforms: Object.fromEntries(Object.keys(values).map((k) => [k, { value: null }])) }));
      m.userData.kind = kind;
    }
    for (const [k, v] of Object.entries(values)) m.material.uniforms[k].value = v;
    return m;
  }

  /** Off the picture, and ready for the next time. */
  putAway(m) { this.scene.remove(m); if (m.userData.kind) (this.spare[m.userData.kind] ??= []).push(m); }

  /** An expanding wave on the ground. */
  ring(x, z, r, color, t = 0.55, width = 0.16) {
    const m = this.sheet('ring', this.ringGeo, { k: 0, w: width, color: new THREE.Color(color) }, {
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float k, w; uniform vec3 color; varying vec2 u; void main(){ float d = length(u), e = 1. - pow(1. - k, 2.5); float a = smoothstep(e - w * 2.5, e, d) * smoothstep(e + .02, e, d) * (1. - k); a += smoothstep(e, 0., d) * .16 * (1. - k); gl_FragColor = vec4(color * a * 1.6, a); }',
    });
    m.position.set(x, 0.12, z);
    m.scale.setScalar(r);
    m.renderOrder = 3;
    this.scene.add(m);
    this.rings.push({ m, t: 0, all: t });
  }

  /** The light a katana leaves behind: a crescent, sharp outside. who: { x, z } to stay with; way: 1 or -1, the direction of the swing. */
  slash(who, a, r, arc, way, spin, color) {
    const m = this.sheet('slash', this.ringGeo, { k: 0, a: a, arc: spin ? 3.14 : arc + 0.2, way: way, color: new THREE.Color(color) }, {
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float k, a, arc, way; uniform vec3 color; varying vec2 u;
        void main(){
          float d = length(u), off = mod(atan(u.y, u.x) - a + 3.14159, 6.28318) - 3.14159, s = (off * way + arc) / (2. * arc); // 0 where the swing starts, 1 where it ends
          float head = 1. - pow(1. - min(1., k * 1.3), 2.2); // keeps up with the blade in actors.js
          float old = clamp((head - s) / .85, 0., 1.), on = step(s, head) * step(0., s);
          float rim = smoothstep(mix(.6, .92, old), .955, d) * smoothstep(.985, .955, d);
          float a = on * rim * (1. - old) * (1. - k * k);
          gl_FragColor = vec4(mix(color, vec3(1.), pow(rim, 4.) * (1. - old) * .85 * (1. - k)), min(1., a * 1.25));
          #include <colorspace_fragment>
        }`,
    });
    m.position.set(who.x, 1.05, who.z);
    m.scale.setScalar(r * 1.12);
    m.renderOrder = 6;
    this.scene.add(m);
    this.arcs.push({ m, who, t: 0, all: spin ? 0.36 : 0.27 });
  }

  /** Magic rolling over the ground in front of somebody: outwards, or back to them. */
  wave(x, z, a, r, arc, color, inwards) {
    const m = this.sheet('wave', this.ringGeo, { k: 0, a: a, arc: arc, back: inwards ? 1 : 0, color: new THREE.Color(color) }, {
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float k, a, arc, back; uniform vec3 color; varying vec2 u;
        void main(){
          float d = length(u), off = mod(atan(u.y, u.x) - a + 3.14159, 6.28318) - 3.14159;
          float side = smoothstep(arc, arc * .72, abs(off)) * smoothstep(1., .9, d), e = 1. - pow(1. - k, 2.2);
          float front = mix(e * 1.05, 1.05 - e * 1.02, back), behind = mix(front - d, d - front, back); // how far the front has passed this place
          float wave = step(0., behind) * (exp(-behind * 16.) + .55 * exp(-abs(behind - .13) * 34.) + .3 * exp(-abs(behind - .25) * 34.));
          float streak = back * pow(abs(sin(off * 23.)), 14.) * smoothstep(0., .1, behind) * smoothstep(.55, .1, behind) * .5;
          float v = side * (wave + streak + .1 * (1. - k)) * (1. - k * k) * smoothstep(.02, .12, d);
          gl_FragColor = vec4(mix(color, vec3(1.), min(1., wave * .35)) * v * 1.5, v);
        }`,
    });
    m.position.set(x, 0.35, z);
    m.scale.setScalar(r);
    m.renderOrder = 6;
    this.scene.add(m);
    this.rings.push({ m, t: 0, all: inwards ? 0.5 : 0.42 });
  }

  /** The light a dash leaves behind. who: { x, z } to follow for as long as it lasts. */
  streak(who, color, long) {
    const m = this.sheet('streak', this.streakGeo, { k: 0, color: new THREE.Color(color) }, {
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float k; uniform vec3 color; varying vec2 u; void main(){ float w = abs(u.y - .5) * 2., tail = pow(u.x, .8), core = smoothstep(.3 * tail + .02, 0., w), a = (smoothstep(1., 0., w / max(.05, tail)) * .75 + core) * tail * (1. - k); gl_FragColor = vec4(mix(color, vec3(1.), core * .7) * a, a); }',
    });
    m.renderOrder = 6;
    m.visible = false;
    this.scene.add(m);
    this.streaks.push({ m, who, x: who.x, z: who.z, t: 0, long, all: long + 0.28 });
  }

  /** A warning on the ground that fills up until something lands there. */
  mark(x, z, r, t, color) {
    const m = this.sheet('mark', this.ringGeo, { k: 0, color: new THREE.Color(color) }, {
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float k; uniform vec3 color; varying vec2 u; void main(){ float d = length(u); if (d > 1.) discard; float a = smoothstep(.9, .96, d) * .9 + step(d, k) * .34 + .1; gl_FragColor = vec4(color, a); \n#include <colorspace_fragment>\n }',
    });
    m.position.set(x, 0.07, z);
    m.scale.setScalar(r);
    m.renderOrder = 2;
    this.scene.add(m);
    this.marks.push({ m, t: 0, all: t });
  }

  lob(from, to, r, t, foe, spit) {
    const m = new THREE.Mesh(spit ? this.spitGeo : this.potGeo, spit ? this.spitMat : this.potMat);
    this.scene.add(m);
    this.pots.push({ m, from, to, t: 0, all: t, spit });
    if (foe) this.mark(to.x, to.z, r, t, spit ? 0x7fe0b8 : 0xff5a2e);
  }

  boom(x, z, r, { spit = false, near = 1 } = {}) {
    if (spit) {
      this.spark(x, 0.3, z, 16, 0x9ff0cc, { speed: 5, up: 5, s: 0.2 });
      this.puff(x, 0.4, z, 7, 0xcfe6d8, { speed: 2.5, a: 0.35 });
      this.stain(x, z, r * 1.8, 0xb9d6c6);
      return;
    }
    this.flash(x, 1.6, z, 0xff9040, 110, 0.28);
    this.spark(x, 0.6, z, 30, 0xffa040, { speed: 11, up: 8, t: 0.6, s: 0.24 });
    this.spark(x, 0.6, z, 12, 0xfff0c0, { speed: 5, up: 4, t: 0.25, s: 0.6 });
    this.puff(x, 0.7, z, 13, 0x4a4038, { speed: 3.5, s: 1.4, grow: 2.6, t: 1.4, a: 0.5 });
    this.ring(x, z, r * 1.15, 0xff9a50, 0.32, 0.12);
    this.stain(x, z, r * 1.7, 0x0c0a08);
    this.shake = Math.max(this.shake, 0.5 * near);
  }

  clear() {
    this.bolts = [];
    this.shards = [];
    this.stains = 0;
    this.stainMesh.count = 0;
    this.smoke.list = [];
    this.sparks.list = [];
    for (const list of [this.rings, this.marks, this.pots, this.arcs, this.streaks]) { for (const o of list) this.putAway(o.m); list.length = 0; }
  }

  /** meets(x, z, dx, dz, step, foe) tells how far along the step a bolt runs into someone, or -1. */
  update(dt, t, camera, height, meets) {
    const scale = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const m of [this.smoke.material, this.sparks.material, this.air.material]) m.uniforms.scale.value = scale;
    this.air.material.uniforms.t.value = t;
    this.shake = Math.max(0, this.shake - dt * 1.7);

    let n = 0;
    const draw = (x, z, a, len, w, color) => {
      if (n >= MAX_BOLTS * 2) return;
      this.boltMesh.setMatrixAt(n, M.compose(V.set(x, 1.1, z), Q.setFromEuler(E.set(0, -a, 0)), S.set(len, w, w)));
      this.boltMesh.setColorAt(n++, K.set(color));
    };
    this.bolts = this.bolts.filter((b) => {
      let go = dt;
      if (b.ahead > 0) { const more = Math.min(b.ahead, dt * 1.6); go += more; b.ahead -= more; }
      let step = Math.min(b.left, b.speed * go);
      const met = step > 0 ? meets(b.x, b.z, b.dx, b.dz, step, b.foe) : -1;
      if (met >= 0) step = met;
      b.x += b.dx * step;
      b.z += b.dz * step;
      b.left -= step;
      b.gone += step;
      const end = met >= 0 || b.left < 1e-3;
      const len = Math.min(b.gone, b.look.len);
      draw(b.x, b.z, b.a, len, b.look.w, b.look.color);
      draw(b.x, b.z, b.a, len * 0.8, b.look.w * 0.45, 0xffffff);
      if (!end) return true;
      if (met >= 0 || b.wall) this.spark(b.x, 1.1, b.z, met >= 0 ? 4 : 5, met >= 0 ? b.look.color : 0xffc890, { speed: 5, t: 0.22, s: 0.13, dir: b.a + Math.PI });
      return false;
    });
    this.boltMesh.count = n;
    this.boltMesh.instanceMatrix.needsUpdate = this.boltMesh.instanceColor.needsUpdate = true;

    this.shards = this.shards.filter((s) => (s.t -= dt) > 0);
    this.shards.forEach((s, i) => {
      s.vy -= 16 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.y < 0.06) { s.y = 0.06; s.vy = s.vy < -2 ? s.vy * -0.35 : 0; s.vx *= 0.6; s.vz *= 0.6; s.w *= 0.5; }
      s.rx += s.w * dt;
      this.shardMesh.setMatrixAt(i, M.compose(V.set(s.x, s.y, s.z), Q.setFromEuler(E.set(s.rx, s.ry, 0)), S.setScalar(s.s * Math.min(1, s.t))));
      this.shardMesh.setColorAt(i, K.set(s.color));
    });
    this.shardMesh.count = this.shards.length;
    this.shardMesh.instanceMatrix.needsUpdate = this.shardMesh.instanceColor.needsUpdate = true;

    const ripe = (list, each) => { for (let i = list.length - 1; i >= 0; i--) { const o = list[i]; o.t += dt; if (o.t >= o.all) { this.putAway(o.m); list.splice(i, 1); } else each(o, o.t / o.all); } };
    ripe(this.rings, (o, k) => { o.m.material.uniforms.k.value = k; });
    ripe(this.arcs, (o, k) => { o.m.material.uniforms.k.value = k; o.m.position.set(o.who.x, 1.05, o.who.z); });
    ripe(this.streaks, (o) => {
      if (o.t < o.long) { o.tx = o.who.x; o.tz = o.who.z; }
      const dx = o.tx - o.x, dz = o.tz - o.z;
      o.m.visible = Math.hypot(dx, dz) > 0.3;
      o.m.position.set(o.x, 1, o.z);
      o.m.rotation.y = -Math.atan2(dz, dx);
      o.m.scale.x = Math.hypot(dx, dz) + 0.5;
      o.m.material.uniforms.k.value = Math.max(0, (o.t - o.long) / (o.all - o.long));
    });
    ripe(this.marks, (o, k) => { o.m.material.uniforms.k.value = k; });
    ripe(this.pots, (o, k) => {
      o.m.position.set(o.from.x + (o.to.x - o.from.x) * k, 1.6 * (1 - k) + Math.sin(k * Math.PI) * 4.2, o.from.z + (o.to.z - o.from.z) * k);
      o.m.rotation.x += dt * 9;
      if (dt > 0) this.sparks.add({ x: o.m.position.x, y: o.m.position.y + 0.2, z: o.m.position.z, vx: rnd(0.4), vy: 0.6, vz: rnd(0.4), t: 0.3, s: 0.22, color: o.spit ? 0x8ff0c4 : 0xffa040 });
    });

    for (const l of this.lights) {
      const d = l.userData;
      d.t = Math.max(0, d.t - dt);
      l.intensity = d.all ? d.power * (d.t / d.all) : 0;
    }
    this.smoke.update(dt);
    this.sparks.update(dt);
  }
}
