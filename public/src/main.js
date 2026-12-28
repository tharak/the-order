import * as THREE from 'three';
import * as C from '../shared/config.js';
import { Autopilot } from '../shared/autopilot.js';
import { BELLS, SHIP } from '../shared/map.js';
import { stepBlade, throwBlade } from '../shared/body.js';
import { Room } from '../shared/room.js';
import { angleDiff, clamp, lerp } from '../shared/math.js';
import { Actors, COATS, COAT_CSS, gesture, lightOf, swing } from './actors.js';
import { Sound } from './audio.js';
import { Effects } from './fx.js';
import { ball, box, join as joined, lathe, piece, softSpot, tube } from './geo.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { alone, host, join, online, waysToMeet } from './net.js';
import { buildValley } from './scenery.js';
import { Predictor, Timeline } from './world.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(`the-order.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`the-order.${k}`, v); } catch { /* private window */ } },
};
/** For this tab only, but it outlives a reload. */
const tab = {
  get hosting() { try { return sessionStorage.getItem('hosting'); } catch { return null; } },
  set hosting(code) { try { sessionStorage.setItem('hosting', code); } catch { /* not allowed here */ } },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(pointer: coarse)').matches;

// --- the picture ------------------------------------------------------------

const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, powerPreference: 'high-performance' });
let sharp = Math.min(devicePixelRatio, phone ? 1.6 : 2);
renderer.setPixelRatio(sharp);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x1c2f2e, 30, 80);
scene.background = new THREE.Color(0x1c2f2e);
const camera = new THREE.PerspectiveCamera(38, 1, 1, 160);
const TILT = 0.99; // radians above the horizon
let back = 27; // how far the camera stays away

const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
const moon = new THREE.DirectionalLight(0xffffff, 1);
moon.position.set(-0.55, 1, -0.35);
const lantern = new THREE.SpotLight(0xffe0ad, 260, 30, 0.52, 0.55, 1.35);
lantern.castShadow = true;
lantern.shadow.mapSize.set(phone ? 512 : 1024, phone ? 512 : 1024);
lantern.shadow.camera.near = 0.8;
lantern.shadow.camera.far = 30;
lantern.shadow.bias = -0.002;
lantern.shadow.normalBias = 0.03;
const lampLight = new THREE.Color(0xffd9a0), near = new THREE.PointLight(lampLight, 16, 11, 1.2);
scene.add(sky, moon, lantern, lantern.target, near);

const valley = buildValley(scene, { phone });
const actors = new Actors(scene);
const fx = new Effects(scene, { calm });
const sound = new Sound();
const hud = new Hud();

// The light tells the story: dusk over the campaign, gold for the victory, red for what follows.
const mood = (fog, skyTop, skyLow, skyI, moonC, moonI, deep, glint, lamp, eyes) => ({ fog: new THREE.Color(fog), top: new THREE.Color(skyTop), low: new THREE.Color(skyLow), skyI, moonC: new THREE.Color(moonC), moonI, deep: new THREE.Color(deep), glint: new THREE.Color(glint), lamp, eyes: new THREE.Color(eyes) });
const MOODS = {
  dusk: mood(0x223b38, 0xa6cfc2, 0x454030, 1.9, 0xd4ecdf, 2.2, 0x0f2c30, 0x4d7f7a, 1, 0xffb648),
  gold: mood(0x4a3a22, 0xffe2a8, 0x4a3a26, 1.9, 0xffd890, 2.3, 0x2a3a34, 0xe0b060, 0.6, 0xffc860),
  still: mood(0x07090b, 0x6f7f8c, 0x101014, 0.75, 0x9fb4c8, 0.7, 0x05090c, 0x1a262c, 0.8, 0xf4f8ff),
  blood: mood(0x2c0d0e, 0xcc6450, 0x32161a, 1.65, 0xff8258, 1.9, 0x260a0e, 0x9a3020, 1.15, 0xff2a14),
};
const air = mood(0x1b302e, 0x9cc4b8, 0x3a3626, 1.35, 0xcfe8da, 1.5, 0x0f2c30, 0x4d7f7a, 1, 0xffb648);
function breathe(to, k) {
  for (const c of ['fog', 'top', 'low', 'moonC', 'deep', 'glint', 'eyes']) air[c].lerp(to[c], k);
  for (const n of ['skyI', 'moonI', 'lamp']) air[n] = lerp(air[n], to[n], k);
  scene.fog.color.copy(air.fog);
  scene.background.copy(air.fog);
  sky.color.copy(air.top); sky.groundColor.copy(air.low); sky.intensity = air.skyI;
  moon.color.copy(air.moonC); moon.intensity = air.moonI;
  const u = valley.water.material.uniforms;
  u.deep.value.copy(air.deep); u.glint.value.copy(air.glint); u.fog.value.copy(air.fog);
  u.range.value.set(scene.fog.near, scene.fog.far);
  actors.eyes.copy(air.eyes);
  fx.air.material.uniforms.color.value.copy(to === MOODS.blood ? air.moonC : air.top);
  fx.air.material.uniforms.fall.value = to === MOODS.blood ? -0.7 : 0.35; // embers rise
  fx.air.material.uniforms.a.value = to === MOODS.blood ? 0.75 : 0.3;
}
breathe(MOODS.dusk, 1);

// marks on the ground: who is who, where the army was sent, how far a bell holds
const flat = (geo, color, opacity, top = false) => {
  const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: !top, fog: false }));
  m.visible = false;
  m.renderOrder = 3;
  scene.add(m);
  return m;
};
const feet = COATS.map((c) => flat(new THREE.RingGeometry(0.62, 0.74, 32), new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.35), 0.8));
const flags = COATS.map((c) => flat(new THREE.RingGeometry(1.1, 1.28, 6), new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.3), 0.9));
const holdRing = flat(new THREE.RingGeometry(C.HOLD_RADIUS - 0.14, C.HOLD_RADIUS, 72), 0xd8a548, 0.7);
const shipRing = flat(new THREE.RingGeometry(0.97, 1, 4, 1, Math.PI / 4).scale(6.9, 10, 1), 0xffd98a, 0.8);
shipRing.position.set(SHIP.x, 0.05, SHIP.z);
const beams = COATS.map(() => { // friends' lanterns: painted cones, only yours is a real light
  const g = new THREE.CircleGeometry(12, 14, -0.42, 0.84), p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = Math.max(0, 1 - Math.hypot(p.getX(i), p.getY(i)) / 12); col.set([k, k * 0.82, k * 0.55], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = flat(g, 0xffffff, 0.3);
  m.material.vertexColors = true;
  m.material.blending = THREE.AdditiveBlending;
  return m;
});
const beads = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softSpot(), color: 0x050807, transparent: true, opacity: 0.55, depthWrite: false }), 140); // a soft shadow under everyone
beads.frustumCulled = false;
beads.renderOrder = 1;
scene.add(beads);

// things to pick up, in the order of their numbers in config.js
const LOOT = [
  () => joined([lathe([[0, 0], [0.24, 0.05], [0.27, 0.25], [0.1, 0.42], [0.09, 0.55], [0.13, 0.6], [0, 0.6]], 0xd23b2a, { low: 0x7c1c14 }), tube(0.07, 0.07, 0.1, 0xc9a968, 0, 0.64, 0)]),
  () => joined([box(1.3, 0.65, 0.85, 0x5f4528, 0, 0.33, 0, { low: 0x33241a }), tube(0.43, 0.43, 1.3, 0x7a5a34, 0, 0.64, 0, { turn: [0, 0, Math.PI / 2] }, 12), ...[-0.45, 0.45].map((x) => tube(0.45, 0.45, 0.12, 0xb98a3a, x, 0.64, 0, { turn: [0, 0, Math.PI / 2] }, 12)), box(0.2, 0.26, 0.1, 0xe0b04e, 0, 0.62, 0.45)]),
].map((make) => make());
const lootMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x332211 });
const lootGlow = new THREE.SpriteMaterial({ map: softSpot(), color: 0xe0a850, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
const loot = new Map();
function layLoot(drops, t) {
  const here = new Set();
  for (const [id, x, z, what, opened] of drops) {
    if (opened && what < C.CACHE) continue;
    here.add(id);
    let m = loot.get(id);
    if (!m) {
      m = new THREE.Group();
      const mesh = new THREE.Mesh(LOOT[Math.min(what, C.CACHE)], lootMat), glow = new THREE.Sprite(lootGlow);
      mesh.castShadow = true;
      glow.scale.setScalar(what >= C.CACHE ? 4.2 : 1.9);
      glow.position.y = 0.5;
      m.add(mesh, glow);
      m.position.set(x, 0, z);
      scene.add(m);
      loot.set(id, m);
    }
    m.children[1].visible = !opened;
    if (what < C.CACHE) { m.children[0].rotation.y = t * 1.6; m.children[0].position.y = 0.12 + Math.sin(t * 3 + id) * 0.07; } else m.children[0].scale.y = opened ? 0.62 : 1;
  }
  for (const [id, m] of loot) if (!here.has(id)) { scene.remove(m); loot.delete(id); }
}

function resize() {
  const w = innerWidth, h = innerHeight, tall = w < h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = tall ? 50 : 38;
  // far enough to see at least this many metres across
  back = clamp((tall ? 17 : 32) / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect), tall ? 27 : 24, 38);
  camera.updateProjectionMatrix();
  scene.fog.near = back + 5;
  scene.fog.far = back + 44;
}
addEventListener('resize', resize);
resize();

// --- one run, or the scene behind the menu ------------------------------------

let match = null, paused = false;

/** What is needed to show a run, whoever plays it. */
const viewer = (you, delay) => ({ you, line: new Timeline(delay), snap: null, me: new Predictor(), shown: [], owed: 0, kills: 0, run: 0, over: false, lead: 0, at: { x: SHIP.x + 10, z: SHIP.z - 6 }, look: { x: SHIP.x + 10, z: SHIP.z - 6 }, yaw: 0, cool: 0, hurt: 0, combo: 0, comboT: 0, sail: 0, gone: new Set(),
  blades: new Map(), want: { push: 0, pull: 0, throw: 0 }, wait: { push: 0, pull: 0, throw: 0 }, sent: { push: 0, pull: 0, throw: 0 } }); // katanas in the air; what was asked for, seconds until it can be done again, and with which command it was done

const demo = { room: null, pilot: null, v: null, owed: 0 };
function newDemo() {
  demo.room = new Room({ seed: 5 + Math.floor(Math.random() * 40) });
  demo.v = viewer('demo', 2.5);
  demo.room.join('demo', 'Warden', (m) => { if (m.t === 'snap') receive(demo.v, m); });
  demo.pilot = new Autopilot(demo.room.game, 'demo');
}

function begin(connect, code = '') {
  end();
  $('error').textContent = '';
  const m = match = { code, conn: null, v: null };
  m.conn = connect({
    onSnap: (s) => { if (match === m) receive(m.v, s); },
    onEnd: (why, vacant) => { if (match === m) { end(); menu(why, vacant ? code : ''); } },
  });
  m.v = viewer(null, m.conn.delay);
  paused = false;
  fx.clear();
  hud.clear();
  hud.show(true);
  $('menu').hidden = true;
  $('pause').hidden = true;
  for (const b of document.querySelectorAll('.copy')) b.hidden = !code;
  tab.hosting = m.conn.hosting ? code : '';
  if (code) address(code);
  sound.wake();
  input.start();
}

function end() {
  match?.conn?.close();
  match = null;
  paused = false;
  input.stop();
  $('alone').before($('blade'));
  hud.show(false);
  hud.clear();
  fx.clear();
  $('pause').hidden = true;
  document.body.style.setProperty('--hurt', 0);
  newDemo();
}

/** The address bar shows the invite link during a run, so copying or reloading that works too. */
function address(code) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('room', code); else u.searchParams.delete('room');
  try { if (u.href !== location.href) history.replaceState(null, '', u); } catch { /* embedded in another page */ }
}

let vacant = ''; // a code that friends have and nobody hosts with

function menu(message = '', free = '', mine = false) {
  vacant = free;
  tab.hosting = '';
  address('');
  document.body.classList.remove('invited');
  $('menu').hidden = false;
  $('onlineTitle').textContent = 'Play with up to three friends';
  $('join').textContent = 'Join';
  $('host').textContent = !free ? 'Host a game' : mine ? 'Host it again' : 'Host it yourself';
  if (free) $('code').value = free;
  $('error').textContent = !free ? message : `${message} ${mine ? 'Host it again' : 'You can host it yourself'}: the same link and code will work.`;
  if (message) $('error').scrollIntoView({ block: 'center' });
}

function pause(quiet = false) {
  if (!match || paused || match.v.over) return;
  if (quiet === true && !match.conn.pausable) return; // others play on
  paused = true;
  input.stop();
  $('pause').hidden = false;
  $('resume').before($('blade')); // the colour can be changed here too
  const { pausable, hosting } = match.conn;
  $('pauseTitle').textContent = pausable ? 'Paused' : hosting ? 'You are still hosting' : 'You are still in the game';
  $('pauseNote').textContent = pausable ? 'The valley waits for you.'
    : `Friends can join with the code ${match.code}. Your warden stands still until you are back.${hosting ? ' Keep this tab open: the game runs in it.' : ''}`;
  $('leave').textContent = hosting ? 'End the game for everyone' : 'Leave the game';
  $('resume').focus();
}
function resume() { paused = false; $('pause').hidden = true; input.start(); }

const input = new Input(canvas, { onPause: pause, onMute: mute });
function mute() { const off = sound.toggle(); $('mute').setAttribute('aria-pressed', off); $('mute').querySelector('use').setAttribute('href', off ? '#i-mute' : '#i-sound'); }

// --- news from the run -----------------------------------------------------------

function receive(v, snap) {
  if (snap.run !== v.run) { // a new run with the same people
    const { you, line } = v;
    if (v.run) { Object.assign(v, viewer(you, line.delay)); fx.clear(); if (match?.v === v) { hud.clear(); input.start(); } }
    v.run = snap.run;
  }
  v.snap = snap;
  if (match?.v === v) v.you = match.conn.you;
  v.line.push(snap);
  v.me.accept(snap.me);
  for (const k of ['push', 'pull', 'throw']) if (snap.me.ack >= v.sent[k]) v.wait[k] = snap.me[k];
  if (v.sent.throw && snap.me.ack >= v.sent.throw && !snap.wardens.find((w) => w[0] === v.you)?.[8]) { v.blades.delete(v.you); v.sent.throw = 0; } // the host knows better
  for (const e of snap.ev) happen(v, e);
}

const LANCE = { len: 0.85, w: 0.13, color: 0xff5230 }, FRIENDLY = { len: 1.2, w: 0.06, color: 0xffc070 }, SONG = { len: 0.55, w: 0.3, color: 0x7ff0c4 };

function happen(v, e) {
  const playing = match?.v === v, mine = e.id !== undefined && e.id === v.you, pos = e.x === undefined ? null : { x: e.x, z: e.z };
  const s = playing ? sound : null;
  switch (e.e) {
    case 'slash': if (!mine || !playing) cut(v, e.id, e.a, e.n); break;
    case 'throw': if (!mine || !playing) hurl(v, e.id, e.a); break;
    case 'push': case 'pull': if (!mine || !playing) magic(v, e.id, e.a, e.e); break;
    case 'gash': {
      const color = tintOf(v, e.id);
      fx.slash(pos, e.a + 0.5, 1.5, 1.1, 1, false, color);
      fx.spark(e.x, 1.1, e.z, 12, color.clone().lerp(white, 0.4), { speed: 9, t: 0.3, s: 0.2, dir: e.a });
      if (mine) fx.shake = Math.max(fx.shake, 0.22);
      s?.slash(pos, mine, false);
      break;
    }
    case 'fall':
      fx.puff(e.x, 0.25, e.z, e.s ? 9 : 5, 0x8a8676, { s: 0.8, a: 0.4, speed: 2 });
      if (e.s) { fx.spark(e.x, 1, e.z, 14, 0xffe0b0, { speed: 7, t: 0.3 }); fx.shake = Math.max(fx.shake, 0.24); }
      s?.fall(pos, !!e.s);
      break;
    case 'burn': for (const [x, z] of e.at) { fx.spark(x, 1.1, z, 7, 0xffd9a8, { speed: 5, t: 0.25 }); fx.douse(x, z); } s?.clink(pos); break;
    case 'volley': {
      const foe = e.u < 10 || v.snap.turned;
      for (const a of e.a) fx.bolt({ x: e.x, z: e.z, a, speed: e.v, range: e.l, look: e.u < 10 ? SONG : foe ? LANCE : FRIENDLY, foe, ahead: foe ? v.lead : 0 });
      fx.spark(e.x, 1.1, e.z, 2, foe ? 0xff7040 : 0xffd090, { speed: 4, t: 0.12, s: 0.26, dir: e.a[0] });
      s?.volley(e.u, pos);
      break;
    }
    case 'lob': fx.lob({ x: e.x, z: e.z }, { x: e.tx, z: e.tz }, e.r, e.t, !!e.c, e.u < 10); break;
    case 'mark': fx.mark(e.x, e.z, e.r, e.t, 0x7fe0b8); break;
    case 'boom': {
      const spit = !!e.c && !v.snap.turned;
      fx.boom(e.x, e.z, e.r, { spit, near: clamp(1.4 - Math.hypot(e.x - v.at.x, e.z - v.at.z) / 14, 0, 1) });
      s?.boom(pos, spit);
      break;
    }
    case 'kill': {
      v.gone.add(e.id);
      if (C.isCast(e.u)) {
        fx.break(e.x, e.z, e.a, e.u === C.BULWARK ? 1.3 : 1);
        fx.puff(e.x, 0.8, e.z, 5, 0x9a5a3c, { a: 0.45, s: 0.9 });
        fx.stain(e.x, e.z, 1.7 + Math.random(), 0x7a3a22);
      } else {
        const big = e.u === C.CANTOR || e.u === C.NEST ? 4 : 1;
        fx.break(e.x, e.z, e.a, big > 1 ? 2.4 : 0.8, [0xe6ebe0, 0xb7c9bc, 0x8fb0a2], big > 1 ? 34 : 7);
        fx.puff(e.x, 0.9, e.z, 6 * big, 0xdde8dc, { a: 0.4, s: 1 * Math.sqrt(big), speed: 2 * Math.sqrt(big) });
        fx.stain(e.x, e.z, (1.5 + Math.random()) * Math.sqrt(big), 0xc4d4c8);
        if (big > 1) { fx.shake = Math.max(fx.shake, 0.6); fx.ring(e.x, e.z, 9, 0x9ff0cc, 0.7); }
      }
      s?.broke(C.isCast(e.u), pos);
      break;
    }
    case 'clink': fx.spark(e.x, 1.1, e.z, 6, 0xffe0a0, { speed: 6, t: 0.2 }); s?.clink(pos); break;
    case 'toll':
      fx.ring(e.x, e.z, e.r, 0xffcf70, 0.6);
      fx.flash(e.x, 2.4, e.z, 0xffd890, 120, 0.35);
      if (mine) fx.shake = Math.max(fx.shake, 0.55);
      s?.toll(pos, mine);
      break;
    case 'dash': if (!mine || !playing) dashed(v, actors.seen.get(`w${e.id}`), e.id); break;
    case 'ow': if (mine) { v.hurt = 1; fx.shake = Math.max(fx.shake, 0.28); s?.hurt(); } { const a = actors.seen.get(`w${e.id}`); if (a) { a.hurt = 1; fx.spark(a.x, 1.2, a.z, 6, 0xff8060, { speed: 4 }); } } break;
    case 'down': if (mine) { s?.down(); if (playing) hud.big('You are down', v.snap.wardens.some((w) => w[0] !== v.you && w[6] === 'up') ? 'A friend can lift you up' : v.snap.turned ? '' : 'The Cast are carrying you back'); } break;
    case 'up': if (mine) hud.bigT = 0; break;
    case 'last': if (mine && playing) hud.big('One last note', 'Your bell will not save you again', 2.6); break;
    case 'lost': if (mine && playing) hud.big('You are lost', '', 4); break;
    case 'get': s?.get(e.what); fx.spark(e.x, 0.6, e.z, 12, e.what === 0 ? 0xff7060 : 0xffd080, { speed: 3, up: 5, t: 0.5 }); if (mine && playing && e.what === C.RELIC) hud.big(`${C.RELIQUARY} seals`, '', 1.4); break;
    case 'order': if (mine) s?.order(); break;
    case 'post':
      fx.ring(e.x, e.z, 1.6, e.on < 0 ? 0x9a8a80 : 0xffcf70, 0.5);
      if (mine) { s?.order(); if (playing) hud.big('', e.on > 0 ? `${e.n} posted here` : e.on ? (e.n >= C.POST_MOST ? 'No room for more' : 'Nobody left to post') : `Called back, ${e.n} stay`, 1.4); }
      break;
    case 'raid': if (playing) hud.big('', `The Hush attack the ${['harbour', 'kiln'][e.i]} bell`, 2.4); break;
    case 'fell': if (playing) hud.big(`The ${['harbour', 'kiln'][e.i]} bell has fallen`, 'Ring it again', 3); break;
    case 'silence': if (mine && playing) { s.silence(); hud.big('', 'Nobody answers.', 1.6); } break;
    case 'say': if (playing) hud.say(e.k); break;
    case 'roar': s?.roar(pos); fx.shake = Math.max(fx.shake, 0.8); if (playing) hud.big('The Cantor', '', 2.4); break;
    case 'bell': valley.ringBell(e.i); fx.ring(e.x, e.z, 26, 0xffcf70, 1.8, 0.07); fx.shake = Math.max(fx.shake, 0.4); s?.ringBell(e.i, pos); if (playing) hud.big(['The harbour bell rings', 'The kiln bell rings', 'The eighth bell rings'][e.i], '', 3); break;
    case 'ninth': s?.ninth(); fx.shake = 1; if (playing) hud.big('A ninth bell', '', 2.8); break;
    case 'gong': s?.gong(e.n); break;
    case 'betrayed': fx.shake = 1.1; if (playing) { hud.big('Run', 'Reach your ship', 2.6); hud.sayT = 0; } break;
    case 'gone': v.gone.add(e.id); fx.puff(e.x, 1, e.z, 14, 0x9a8a80, { s: 1.6, speed: 2.5, a: 0.5 }); break;
    case 'kneel': fx.ring(e.x, e.z, 24, 0xffcf70, 1.4, 0.08); s?.toll(pos, false); break;
    default:
  }
}

function dashed(v, a, id) {
  if (!a) return;
  fx.puff(a.x, 0.3, a.z, 6, 0x8a8676, { s: 0.7, a: 0.35, speed: 1.2 });
  fx.streak(a, tintOf(v, id), C.DASH_TIME);
  if (match?.v === v) sound.dash(a);
}

// Your katana's colour: yours to pick at any time, and sent along until the host has it.
const white = new THREE.Color(0xffffff), theirs = new THREE.Color(), blade = lightOf(C.TINT);
let tint = C.TINT;
/** The light of somebody's katana. */
const tintOf = (v, id) => (id === v.you ? blade : lightOf(v.snap.wardens.find((w) => w[0] === id)?.[16] ?? C.TINT, theirs));

/** A swing of the katana, as it looks and sounds. */
function cut(v, id, yaw, n) {
  const a = actors.seen.get(`w${id}`), w = C.CUT, spin = n % 3 === 0;
  if (!a) return;
  const color = tintOf(v, id), pale = color.clone().lerp(white, 0.4);
  swing(a, n);
  fx.slash(a, yaw, w.range, w.arc, n % 2 ? 1 : -1, spin, color);
  fx.flash(a.x + Math.cos(yaw), 1.5, a.z + Math.sin(yaw), color, spin ? 46 : 26, 0.16);
  for (const u of v.shown) {
    const dx = u.x - a.x, dz = u.z - a.z, d = Math.hypot(dx, dz);
    if (!isFoe(v, u) || d - u.r > w.range || (!spin && Math.abs(angleDiff(yaw, Math.atan2(dz, dx))) > w.arc + 0.2)) continue;
    fx.spark(u.x - (dx / (d || 1)) * u.r, 1.1, u.z - (dz / (d || 1)) * u.r, 7, pale, { speed: 7, t: 0.28, s: 0.18 });
  }
  if (match?.v === v) sound.slash(a, id === v.you, spin);
}

/** A katana flies off, as it looks and sounds. */
function hurl(v, id, yaw) {
  const a = actors.seen.get(`w${id}`);
  if (!a) return;
  v.blades.set(id, { ...throwBlade(a.x, a.z, yaw), age: 0, turns: 0 });
  a.swing = 0;
  if (match?.v === v) sound.hurl(a, id === v.you);
}

/** Moves the katanas in the air and draws them. */
function flyBlades(v, dt) {
  for (const [id, k] of v.blades) {
    const home = actors.seen.get(`w${id}`), color = tintOf(v, id);
    if (!home || v.snap.wardens.find((w) => w[0] === id)?.[6] !== 'up') { v.blades.delete(id); continue; }
    if (stepBlade(k, home, dt)) {
      v.blades.delete(id);
      if (id === v.you) { v.cool = 0.15; v.wait.throw = C.THROW.pause; }
      fx.spark(home.x, 1.1, home.z, 6, color, { speed: 3, t: 0.2 });
      if (match?.v === v) sound.caught(home, id === v.you);
      continue;
    }
    k.age += dt;
    if (k.age > k.turns * 0.13) { // one crescent after another, so that it looks like a disc of light
      k.turns++;
      fx.slash(k, k.age * 26, 1.35, 2, 1, true, color);
      if (match?.v === v && k.turns % 2) sound.whir(k);
    }
    if (dt > 0) fx.spark(k.x, 1.05, k.z, 1, color, { speed: 2, up: 1, t: 0.35, s: 0.2, fall: 1 });
    actors.thrown(k.x, k.z, k.age, color);
  }
}

/** A push or a pull, as it looks and sounds. */
function magic(v, id, yaw, what) {
  const a = actors.seen.get(`w${id}`), w = what === 'push' ? C.PUSH : C.PULL, color = tintOf(v, id);
  if (!a) return;
  gesture(a, what === 'pull');
  fx.wave(a.x, a.z, yaw, w.range, w.arc, color, what === 'pull');
  fx.flash(a.x + Math.cos(yaw), 1.4, a.z + Math.sin(yaw), color, 60, 0.25);
  if (what === 'push') for (let i = 0; i < 6; i++) { const b = yaw + (i / 5 - 0.5) * w.arc * 1.6, d = 1.5 + Math.random() * 3; fx.puff(a.x + Math.cos(b) * d, 0.25, a.z + Math.sin(b) * d, 1, 0x8a8676, { s: 0.9, a: 0.35, speed: 2 }); }
  if (id === v.you) fx.shake = Math.max(fx.shake, what === 'push' ? 0.35 : 0.2);
  if (match?.v === v) sound[what](a);
}

// --- your own warden --------------------------------------------------------------

const ray = new THREE.Raycaster(), spot = new THREE.Vector2(), hand = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1), hitAt = new THREE.Vector3();
function toGround(px, py) {
  ray.setFromCamera(spot.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), camera);
  return ray.ray.intersectPlane(hand, hitAt);
}
const isFoe = (v, u) => (C.isCast(u.kind) ? v.snap.turned : true) && u.st !== C.S_KNEEL;

/** Thumbs are less exact than a mouse: bend their aim to a foe that is nearly in line. */
function assist(v) {
  return (yaw) => {
    let best = 0, low = 0.24;
    for (const u of v.shown) {
      if (!isFoe(v, u) || u.st === C.S_RISE) continue;
      const dx = u.x - v.at.x, dz = u.z - v.at.z, d = Math.hypot(dx, dz);
      if (d > 20 || d < 0.5) continue;
      const off = angleDiff(yaw, Math.atan2(dz, dx)), cost = Math.abs(off) * (d < 3.6 ? 0.35 : 1) + d * 0.004; // more help up close
      if (cost < low) { low = cost; best = off; }
    }
    return yaw + best * 0.9;
  };
}

/** The way to the closest foe within so many metres, for thumbs that press a button instead of aiming. */
function nearest(v) {
  return (far) => {
    let best = null, low = far;
    for (const u of v.shown) {
      if (!isFoe(v, u)) continue;
      const dx = u.x - v.at.x, dz = u.z - v.at.z, d = Math.hypot(dx, dz) - u.r + (u.kind === C.NEST ? 2 : 0);
      if (d < low) { low = d; best = Math.atan2(dz, dx); }
    }
    return best;
  };
}

function playerTick(v) {
  const m = match, b = v.me.body, me = v.snap.me;
  if (!b) return;
  const cmd = paused || v.over ? { m: null, y: v.yaw, d: 0, f: false, j: false, t: false, o: false, throw: false, push: false, pull: false }
    : input.take({ me: b, toGround, assist: assist(v), nearest: nearest(v) });
  v.yaw = cmd.y;
  const { s, dashed: now } = v.me.step(cmd);
  if (now) dashed(v, actors.seen.get(`w${v.you}`), v.you);
  if (me.state === 'up' && v.snap.stage !== C.OVER) act(v, me, b, cmd, s);
  m.conn.send({ ...wire(cmd), s, k: Math.round(v.line.now), ...(v.snap.wardens.find((w) => w[0] === v.you)?.[16] !== tint && { c: tint }) });
}

/** Does at once what the host will do too as soon as it hears of command s; see Game.command. */
function act(v, me, b, cmd, s) {
  const { want, wait } = v;
  v.cool = Math.max(0, v.cool - C.DT);
  v.comboT = Math.max(0, v.comboT - C.DT);
  for (const k of ['push', 'pull', 'throw']) {
    wait[k] = Math.max(0, wait[k] - C.DT);
    want[k] = cmd[k] ? 0.35 : Math.max(0, want[k] - C.DT); // pressed a moment too early still counts
    cmd[k] = false;
  }
  for (const k of ['push', 'pull']) {
    if (!want[k] || wait[k]) continue;
    cmd[k] = true;
    want[k] = 0;
    wait[k] = (k === 'push' ? C.PUSH : C.PULL).pause;
    v.sent[k] = s;
    magic(v, v.you, cmd.y, k);
  }
  if (v.blades.has(v.you) || b.dash > 0 || v.snap.stage === C.ORDER) return;
  if (want.throw && !wait.throw) {
    want.throw = 0;
    cmd.throw = true;
    v.sent.throw = s;
    hurl(v, v.you, cmd.y);
  } else if (cmd.f && !v.cool) {
    v.combo = v.comboT > 0 ? v.combo + 1 : 1;
    v.cool = C.CUT.every;
    v.comboT = C.CUT.every + C.COMBO_TIME;
    cut(v, v.you, cmd.y, v.combo);
  }
}
const wire = (c) => ({ t: 'cmd', m: c.m, y: c.y, d: c.d, f: +c.f, j: +c.j, b: +c.t, o: +c.o, h: +c.throw, p: +c.push, q: +c.pull });

// --- each frame -----------------------------------------------------------------------

let last = performance.now(), clock = 0, slow = 0;
const bead = new THREE.Matrix4(), rung = [false, false, false], eyeV = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(1, Math.max(0, (now - last) / 1000)), dt = Math.min(0.1, real);
  last = now;
  // a device that cannot keep up gets fewer pixels
  slow = lerp(slow, real, 0.03);
  if (slow > 0.03 && sharp > 1 && clock > 4) { sharp = Math.max(1, sharp - 0.25); renderer.setPixelRatio(sharp); resize(); slow = 0.016; }
  const frozen = paused && match?.conn.pausable, step = frozen ? 0 : dt;
  clock += step;
  if (match) {
    const v = match.v;
    if (v.snap) for (v.owed += step; v.owed >= C.DT; v.owed -= C.DT) playerTick(v);
    match.conn.update(step);
    if (match) {
      notices();
      if (v.snap) show(v, step, match.conn.pausable ? step : real, true);
    }
  } else {
    for (demo.owed += dt; demo.owed >= C.DT; demo.owed -= C.DT) {
      const g = demo.room.game;
      demo.room.receive('demo', { ...wire(demo.pilot.command()), s: ++demoSeq, k: g.tick });
      demo.room.tick();
      if (g.stage === C.OVER && g.stageT > 5) { newDemo(); fx.clear(); }
    }
    if (demo.v.snap) show(demo.v, dt, dt, false);
  }
  renderer.render(scene, camera);
}
let demoSeq = 0;

function show(v, dt, lineDt, playing) {
  const snap = v.snap;
  v.line.advance(lineDt);
  v.lead = clamp((v.me.pending.length + 2) * C.DT, 0, 0.35);
  const mine = snap.wardens.find((w) => w[0] === v.you), me = snap.me, over = snap.stage === C.OVER;
  if (over) v.sail += dt;
  const away = over && snap.wardens.some((w) => w[6] === 'safe') ? Math.max(0, v.sail - 0.6) ** 1.5 * 1.1 : 0;

  // where you are, and where the camera is
  const own = playing && v.me.body && (me.state === 'up' || me.state === 'down') ? v.me.shown(v.owed / C.DT, dt) : null;
  let at = own;
  v.line.wardens((w, x, z, yaw) => { if (!at && w[0] === (me.state === 'lost' ? me.eye : v.you)) { at = { x, z }; if (!own) v.yaw = yaw; } });
  if (at) { v.at.x = at.x; v.at.z = at.z; }
  const ahead = playing ? 2.6 : 1.5, tx = v.at.x + Math.cos(v.yaw) * ahead, tz = v.at.z + Math.sin(v.yaw) * ahead + (away ? away * 0.5 : 0);
  const k = 1 - Math.exp(-dt * 5);
  if (Math.hypot(v.look.x - tx, v.look.z - tz) > 25) { v.look.x = tx; v.look.z = tz; }
  v.look.x = lerp(v.look.x, tx, k);
  v.look.z = lerp(v.look.z, tz, k);
  const far = playing ? back : back * (innerWidth > 820 ? 0.8 : 0.9), jolt = calm ? 0 : fx.shake ** 2 * 0.7;
  const tall = innerWidth < innerHeight, side = !playing && innerWidth > 820 ? 1.5 : 0, lift = playing ? (tall && phone ? 3.2 : 0) : innerWidth <= 820 ? 6 : 2.6; // the menu covers a part of the picture
  camera.position.set(v.look.x + side + Math.sin(clock * 47) * jolt, Math.sin(TILT) * far, v.look.z + lift + Math.cos(TILT) * far + Math.cos(clock * 53) * jolt);
  camera.lookAt(v.look.x + side + Math.sin(clock * 47) * jolt * 0.6, 0.6, v.look.z + lift);
  camera.updateMatrixWorld();

  // the light
  const to = snap.stage === C.TRIUMPH ? MOODS.gold : snap.stage === C.ORDER ? MOODS.still : snap.turned ? MOODS.blood : MOODS.dusk;
  breathe(to, 1 - Math.exp(-dt * (snap.stage === C.ORDER ? 2.2 : 1.1)));
  const lit = me.state !== 'lost' && !over, cx = Math.cos(v.yaw), cz = Math.sin(v.yaw);
  lantern.position.set(v.at.x - cx * 0.5, 2.7, v.at.z - cz * 0.5);
  lantern.target.position.set(v.at.x + cx * 9, 0.2, v.at.z + cz * 9);
  lantern.intensity = lit ? 250 * air.lamp * (0.96 + Math.sin(clock * 23) * 0.02 + Math.sin(clock * 9.1) * 0.02) : 0;
  near.position.set(v.at.x, 3.2, v.at.z + 0.6);
  const cutting = lit && !v.blades.has(v.you) && me.state === 'up';
  near.color.lerp(cutting ? theirs.copy(blade).lerp(lampLight, 0.25) : lampLight, 1 - Math.exp(-dt * 12)); // the blade lights the ground too
  near.intensity = lit ? (cutting ? 26 : 15) : 0;
  eyeV.set(v.at.x, 0.9, v.at.z).applyMatrix4(camera.matrixWorldInverse);
  const depth = -eyeV.z, ratio = renderer.getPixelRatio(), h = innerHeight * ratio;
  eyeV.applyMatrix4(camera.projectionMatrix);
  valley.eye.value.set((eyeV.x * 0.5 + 0.5) * innerWidth * ratio, (eyeV.y * 0.5 + 0.5) * h, depth, (h / (2 * Math.tan((camera.fov * Math.PI) / 360) * depth)) * 3.6);

  // everyone
  actors.begin();
  v.shown.length = 0;
  let n = 0;
  const under = (x, z, r) => { if (n < 140) beads.setMatrixAt(n++, bead.makeScale(r, 1, r).setPosition(x, 0.045, z)); };
  v.line.units((id, kind, x, z, yaw, st, health) => {
    if (v.gone.has(id)) return; // the picture lags the news
    actors.unit(id, kind, x, z, yaw, st, health, dt, clock);
    v.shown.push({ x, z, r: C.KINDS[kind].r, kind, st });
    under(x, z, C.KINDS[kind].r * 3.4);
  });
  if (v.gone.size > 200) v.gone.clear();
  feet.forEach((f, i) => { f.visible = false; flags[i].visible = false; beams[i].visible = false; });
  v.line.wardens((w, x, z, yaw) => {
    const [id, num, , , , , state] = w, self = id === v.you && own, shipped = state === 'safe';
    if (state === 'lost') return;
    if (self) { x = own.x; z = own.z; yaw = v.yaw; }
    if (shipped) { x -= away * 0.25; z += away; }
    const seen = actors.seen.get(`w${id}`);
    if (seen) seen.hurt = Math.max(0, (seen.hurt || 0) - dt * 5);
    actors.warden(id, num, x, z, yaw, state, dt, clock, { dash: self ? own.dash : !!w[15], hurt: seen?.hurt || 0, armed: !v.blades.has(id), color: tintOf(v, id) });
    under(x, z, 1.7);
    feet[num].visible = !shipped;
    feet[num].position.set(x, 0.08, z);
    feet[num].material.opacity = state === 'down' ? 0.5 + Math.sin(clock * 6) * 0.4 : id === v.you ? 0.85 : 0.6;
    if (id !== v.you && state === 'up') { beams[num].visible = true; beams[num].position.set(x, 0.09, z); beams[num].rotation.y = -yaw; }
  });
  flyBlades(v, dt);
  beads.count = n;
  beads.instanceMatrix.needsUpdate = true;
  actors.end();
  for (const [num, x, z] of snap.orders) { flags[num].visible = true; flags[num].position.set(x, 0.09, z); flags[num].rotation.y = clock * 0.8; }
  holdRing.visible = snap.bells[0][0] === 1;
  holdRing.position.set(BELLS[0].x, 0.06, BELLS[0].z);
  holdRing.material.opacity = snap.bells[0][3] ? 0.6 + Math.sin(clock * 5) * 0.25 : 0.4;
  shipRing.visible = snap.stage === C.ESCAPE;
  shipRing.material.opacity = 0.55 + Math.sin(clock * 4) * 0.3;
  layLoot(snap.drops, clock);
  snap.bells.forEach((b, i) => { rung[i] = b[0] === 3; });
  valley.update(dt, clock, rung, { open: snap.castoff > 0 ? 1 : 0, away });

  fx.update(dt, clock, camera, h, (x, z, dx, dz, step, foe) => {
    let best = -1;
    const meet = (ox, oz, r) => { const rx = ox - x, rz = oz - z, along = clamp(rx * dx + rz * dz, 0, step); if ((rx - dx * along) ** 2 + (rz - dz * along) ** 2 < r * r && (best < 0 || along < best)) best = along; };
    if (foe) { for (const w of snap.wardens) if (w[6] === 'up') meet(w[0] === v.you && own ? own.x : w[3], w[0] === v.you && own ? own.z : w[4], 0.5); }
    else for (const u of v.shown) if (isFoe(v, u)) meet(u.x, u.z, u.r);
    return best;
  });

  v.hurt = Math.max(0, v.hurt - dt * 1.8);
  if (!playing) return;
  document.body.style.setProperty('--hurt', Math.max(v.hurt * 0.8, me.state === 'up' && me.hp < 35 ? 0.35 + Math.sin(clock * 5) * 0.12 : 0).toFixed(2));
  sound.ear.x = v.at.x;
  sound.ear.z = v.at.z;
  const foes = v.shown.filter((u) => isFoe(v, u) && u.st !== C.S_ASLEEP && Math.hypot(u.x - v.at.x, u.z - v.at.z) < 20).length;
  sound.music(over ? 'off' : snap.stage === C.ORDER || (snap.stage === C.TRIUMPH && snap.time > 5) ? 'still' : snap.turned ? 'flight' : 'march', clamp(foes / 12, 0, 1));
  hud.frame(dt, { snap, you: v.you, me, pause: v.me.body?.pause ?? 0, wait: v.wait, away: v.blades.has(v.you) });
  hud.drawMap(dt, snap, v.you, own);
  hud.point(marks(v, snap), project, innerWidth, innerHeight);

  if (over && !v.over && snap.time > (away ? 3.2 : 2)) {
    v.over = true;
    input.stop();
    const safe = mine?.[6] === 'safe', best = safe && mine[11] > Number(store.get('best') || 0);
    if (best) store.set('best', mine[11]);
    hud.over(snap, v.you, best);
  }
}

const seenAt = new THREE.Vector3();
function project(x, z) {
  seenAt.set(x, 1, z).applyMatrix4(camera.matrixWorldInverse);
  const behind = seenAt.z > -1;
  seenAt.applyMatrix4(camera.projectionMatrix);
  return { x: (seenAt.x * 0.5 + 0.5) * innerWidth, y: (0.5 - seenAt.y * 0.5) * innerHeight, behind };
}

/** What the arrows at the edge of the screen point at. */
function marks(v, snap) {
  const out = [], far = (x, z) => `${Math.round(Math.hypot(x - v.at.x, z - v.at.z))} m`;
  if (snap.stage === C.CONQUEST) {
    snap.bells.forEach((b, i) => { if (b[0] === 1 || b[0] === 2 || b[5]) out.push({ x: BELLS[i].x, z: BELLS[i].z, color: '#f0d9a8', text: `${b[5] ? 'Raid: ' : ''}${['Harbour', 'Kilns', 'Chapel'][i]} ${far(BELLS[i].x, BELLS[i].z)}` }); });
    if (snap.bells[1][3]) for (const u of snap.units) if (u[1] === C.NEST) out.push({ x: u[2], z: u[3], color: '#bfeeda', text: 'Nest' });
  } else if (snap.stage === C.ESCAPE) {
    out.push({ x: SHIP.x, z: SHIP.z, color: '#ffd98a', text: `Ship ${far(SHIP.x, SHIP.z)}` });
    for (const d of snap.drops) if (d[3] === C.RELIC && !d[4] && Math.hypot(d[1] - v.at.x, d[2] - v.at.z) < 45) out.push({ x: d[1], z: d[2], color: '#d8a548', text: `${C.RELIQUARY} seals` });
  }
  for (const w of snap.wardens) if (w[0] !== v.you && (w[6] === 'up' || w[6] === 'down')) out.push({ x: w[3], z: w[4], color: COAT_CSS[w[1]], text: w[6] === 'down' ? `${w[2]} is down` : w[2] });
  return out;
}

/** The card at the top, for whatever there is to wait for. */
function notices() {
  const { conn, v, code } = match;
  if (conn.status) hud.waiting(conn.status);
  else if (code && conn.hosting && v.snap?.stage === C.LANDING) hud.waiting(match.copied ? 'Invite link copied. Paste it to your friends.' : `Friends join with the code ${code}`, 'They can join at any time.');
  else hud.waiting('');
}

// --- menu ---------------------------------------------------------------------------------

const typed = () => $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
$('name').value = store.get('name') || '';
if (phone) document.body.classList.add('touch');
if (Number(store.get('best'))) { $('best').hidden = false; $('best').textContent = `Your best run: ${Number(store.get('best'))} seals`; }

const TINTS = [['Ice', C.TINT], ['Blue', 0x3f63ff], ['Violet', 0xa24bff], ['Pink', 0xff4db2], ['Red', 0xff3526], ['Amber', 0xffa31a], ['Green', 0x36f576]];
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
function pickTint(n) {
  tint = n;
  lightOf(n, blade);
  store.set('tint', n);
  document.documentElement.style.setProperty('--tint', `#${blade.getHexString()}`);
  let listed = false;
  for (const b of $('tints').querySelectorAll('button')) { const on = Number(b.value) === n; listed ||= on; b.setAttribute('aria-pressed', on); }
  $('tints').lastElementChild.classList.toggle('on', !listed);
  $('anyTint').value = hex(n);
}
for (const [name, n] of TINTS) {
  const b = document.createElement('button');
  Object.assign(b, { type: 'button', value: n, title: name });
  b.setAttribute('aria-label', name);
  b.style.setProperty('--c', hex(n));
  b.addEventListener('click', () => pickTint(n));
  $('tints').append(b);
}
$('tints').insertAdjacentHTML('beforeend', '<label title="Any colour"><input type="color" id="anyTint" aria-label="Any other colour"></label>');
$('anyTint').addEventListener('input', (e) => pickTint(parseInt(e.target.value.slice(1), 16)));
{ const kept = Number(store.get('tint') ?? NaN); pickTint(Number.isInteger(kept) && kept >= 0 && kept <= 0xffffff ? kept : C.TINT); }

let way = ''; // how to reach other players, see net.js
const inviteLink = (code) => { const u = new URL(location.href); u.hash = ''; u.search = `?room=${code}`; return u.href; };

/** Works only straight from a click or a key press. */
async function copyInvite(m = match) {
  if (!m?.code) return;
  try { await navigator.clipboard.writeText(inviteLink(m.code)); m.copied = true; } catch { m.copied = false; }
}

function hostGame() {
  store.set('name', $('name').value);
  // letters that cannot be mistaken for one another
  const pick = crypto.getRandomValues(new Uint32Array(6));
  const code = vacant || Array.from(pick, (n) => 'ABCDEFGHJKMNPQRSTUVWXYZ'[n % 23]).join('');
  begin((on) => (way === 'server' ? online : host)({ name: $('name').value || 'Warden', code, start: $('start').value, ...on }), code);
  copyInvite();
}
function joinGame() {
  const code = typed();
  if (!code) { menu('Type the code your friend gave you, or host a game yourself.'); $('code').focus(); return; }
  store.set('name', $('name').value);
  begin((on) => (way === 'server' ? online : join)({ name: $('name').value, code, ...on }), code);
}
function leave() {
  const solo = match.conn.pausable;
  end();
  if (solo) $('menu').hidden = false; else menu();
}

$('alone').addEventListener('click', () => { store.set('name', $('name').value); begin((on) => alone({ name: $('name').value || 'Warden', start: $('start').value, ...on })); });
$('host').addEventListener('click', hostGame);
$('onlineForm').addEventListener('submit', (e) => { e.preventDefault(); joinGame(); });
$('resume').addEventListener('click', resume);
$('leave').addEventListener('click', leave);
$('overLeave').addEventListener('click', leave);
$('again').addEventListener('click', () => { match?.conn.again(); });
$('mute').addEventListener('click', mute);
$('menuButton').addEventListener('click', pause);
for (const b of document.querySelectorAll('.copy')) {
  b.addEventListener('click', async () => {
    const label = b.textContent;
    await copyInvite();
    b.textContent = match?.copied ? 'Copied' : `Code: ${match?.code}`;
    setTimeout(() => { b.textContent = label; }, 1500);
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });

waysToMeet().then((w) => {
  way = w;
  $('onlineForm').hidden = !w;
  $('hostNote').hidden = w !== 'direct';
  $('soloNote').hidden = !!w;
  const wanted = new URLSearchParams(location.search).get('room');
  if (!w || !wanted) return;
  $('code').value = wanted;
  const code = $('code').value = typed();
  if (tab.hosting === code) { menu('This page was reloaded, which closed your game.', code, true); return; }
  document.body.classList.add('invited');
  $('onlineTitle').textContent = 'A friend invited you';
  $('join').textContent = 'Join the game';
  $('host').textContent = 'Or host a new game';
});

newDemo();
// a handle for the console and for scripted browser checks
window.theOrder = { get match() { return match; }, input, demo, renderer, Autopilot };
requestAnimationFrame(frame);
