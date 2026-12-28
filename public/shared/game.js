// The rules. One copy of this runs in the host's browser (or on the server) and decides everything.
import * as C from './config.js';
import { BELLS, LANDING_SPOT, SHIP, onDeck, reach, sees, slide, spots } from './map.js';
import { Field, centre, clearWay, open, standNear } from './nav.js';
import { newBody, stepBlade, stepBody, throwBlade } from './body.js';
import { angleDiff, angleTo, clamp, dice, dist } from './math.js';

const { FLASK, CACHE, RELIC } = C;
const { DT, KINDS, WADER, SKITTER, SPITTER, CANTOR, NEST, RIFLE, BULWARK, PITCHER, UMBER, isCast } = C;
const { S_STAND, S_WALK, S_WINDUP, S_STRIKE, S_STUN, S_RISE, S_ASLEEP, S_KNEEL, S_FLUNG, S_FALLEN, S_GETUP } = C;
const IDLE = { m: null, y: 0, f: false, j: false, t: false, o: false, d: 0, throw: false, push: false, pull: false };
const floored = (u) => u.st === S_FLUNG || u.st === S_FALLEN || u.st === S_GETUP;
const heavy = (u) => u.r > 0.7; // too big for magic to lift
const SQUAD = [RIFLE, RIFLE, BULWARK, RIFLE, PITCHER]; // the mix in which soldiers come
const HOLDING = 0, NESTS = 1, CHOIR = 2; // the three tasks, one for each bell

/** Whether x, z is within r of the way from a to b. */
function onWay(a, b, x, z, r) {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz, t = l ? clamp(((x - a.x) * dx + (z - a.z) * dz) / l, 0, 1) : 0;
  return (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2 < r * r;
}

export class Game {
  constructor({ seed = Math.floor(Math.random() * 1e9), start = 'landing' } = {}) {
    this.roll = dice(seed);
    this.start = start;
    this.tick = 0;
    this.ids = 1;
    this.players = new Map();
    this.units = [];
    this.shots = [];
    this.lobs = [];
    this.drops = [];
    this.events = [];
    this.stage = C.LANDING;
    this.stageT = 0;
    this.turned = false; // the Cast obey someone else now
    this.tolls = 0;
    this.tollT = 0;
    this.castoff = 0;
    this.answer = 0;
    this.picketed = false;
    this.musterT = 0;
    this.waveT = 0;
    this.said = new Set();
    this.home = { ...LANDING_SPOT };
    // open: 0 not yet, 1 to be fought for, 2 to be rung, 3 rung
    this.bells = BELLS.map((b, i) => ({ ...b, i, open: i === CHOIR ? 0 : 1, done: 0, ring: 0, busy: false, fall: 0, raidT: 0, raids: 0, raided: false }));
    this.toWardens = new Field();
    this.toAnyone = new Field();
    this.toShip = new Field().aim([SHIP]);
    this.toBell = BELLS.map((b) => new Field().aim([b]));
    for (const s of spots('X')) this.drop(s.x, s.z, CACHE);
    if (start === 'ninth') this.setNinth();
    else this.setLanding();
  }

  // --- setting the scene ---------------------------------------------------

  setLanding() {
    spots('w').forEach((s, i) => this.lurk(s, 5, i % 3 ? 0 : 1));
    for (const s of spots('W')) this.lurk(s, 8, 2);
    for (const s of spots('N')) this.add(NEST, s.x, s.z);
    this.add(UMBER, LANDING_SPOT.x + 4, LANDING_SPOT.z - 2);
    for (let i = 0; i < C.ARMY; i++) this.recruit(LANDING_SPOT, i);
  }

  lurk(s, n, spitters) {
    for (let i = 0; i < n + spitters; i++) {
      const p = this.around(s, 0.5, 4.5);
      this.add(i >= n ? SPITTER : this.roll() < 0.3 ? SKITTER : WADER, p.x, p.z, { st: S_ASLEEP });
    }
  }

  /** Straight to the moment when the last bell has been rung. */
  setNinth() {
    for (const b of this.bells) b.open = 3;
    this.home = this.beside(CHOIR);
    this.add(UMBER, this.home.x + 3, this.home.z + 1);
    for (let i = 0; i < C.ARMY; i++) this.recruit(this.home, i);
    for (const b of this.bells) this.garrison(b, 5);
    this.pickets();
    this.enter(C.TRIUMPH);
    this.stageT = C.TRIUMPH_TIME - 5;
  }

  beside(i) { return standNear(BELLS[i].x, BELLS[i].z + 4); }

  add(kind, x, z, more = {}) {
    const k = KINDS[kind], p = standNear(x, z);
    const big = kind === UMBER || kind === CANTOR || kind === NEST;
    const hp = k.hp * (big ? 1 + C.EXTRA_HP * Math.max(0, this.players.size - 1) : 1);
    const u = {
      id: this.ids++, kind, x: p.x, z: p.z, yaw: this.roll() * 6.28, hp, max: hp, r: k.r, st: S_STAND, t: 0,
      cool: this.roll() * k.every, target: null, slot: 0, post: null, hunting: false, kx: 0, kz: 0, burst: 0, extra: 0,
      hx: new Float32Array(16).fill(p.x), hz: new Float32Array(16).fill(p.z), strafe: 0, ...more,
    };
    this.units.push(u);
    return u;
  }

  recruit(at, i = Math.floor(this.roll() * 5), more) {
    const p = this.around(at, 1.5, 6);
    const u = this.add(SQUAD[i % SQUAD.length], p.x, p.z, more);
    u.slot = this.freeSlot();
    return u;
  }

  freeSlot() {
    const taken = new Set(this.units.filter((u) => isCast(u.kind) && !u.post).map((u) => u.slot));
    let i = 1;
    while (taken.has(i)) i++;
    return i;
  }

  /** n fresh soldiers around a bell. */
  garrison(b, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + 0.4, p = standNear(b.x + Math.cos(a) * 4.6, b.z + Math.sin(a) * 4.6);
      this.add(SQUAD[i % 5], p.x, p.z, { post: p, bell: b.i, yaw: a, st: S_RISE, t: 1.2 + i * 0.2 });
    }
  }

  /** The soldiers who hold a bell. */
  guards(b) { return this.units.filter((u) => u.post && u.bell === b.i); }

  /** The rung bell that somebody could be posted at from here, while there is still a choice. */
  postAt(at) {
    if (this.turned || this.stage !== C.CONQUEST) return null;
    return this.bells.find((b) => b.i !== CHOIR && b.open === 3 && dist(b, at) < C.POST_REACH) ?? null;
  }

  /** Whoever stands at that place comes along again; if nobody does, the closest follower stays there. */
  station(p, b, at) {
    const there = this.guards(b).filter((u) => dist(u.post, at) < 1.5).sort((x, y) => dist(x.post, at) - dist(y.post, at))[0];
    if (there) {
      there.post = null;
      there.bell = undefined;
      there.slot = this.freeSlot();
      this.tell('post', { id: p.id, x: r2(at.x), z: r2(at.z), on: 0, n: this.guards(b).length });
      return;
    }
    const full = this.guards(b).length >= C.POST_MOST;
    const u = full ? null : this.units.filter((v) => isCast(v.kind) && v.kind !== UMBER && !v.post && !floored(v)).sort((x, y) => dist(x, at) - dist(y, at))[0];
    if (u) { u.post = at; u.bell = b.i; }
    this.tell('post', { id: p.id, x: r2(at.x), z: r2(at.z), on: u ? 1 : -1, n: this.guards(b).length });
  }

  pickets() {
    for (const s of spots('P')) {
      for (let i = 0; i < 3; i++) {
        const p = this.around(s, 0.8, 2.6);
        this.add(SQUAD[(i * 2) % 5], p.x, p.z, { post: p, st: S_RISE, t: 1 + this.roll() });
      }
    }
  }

  around(at, min, max) {
    for (let n = 0; n < 12; n++) {
      const a = this.roll() * 6.28, d = min + this.roll() * (max - min), p = standNear(at.x + Math.cos(a) * d, at.z + Math.sin(a) * d);
      if (clearWay(at, p)) return p;
    }
    return standNear(at.x, at.z);
  }

  drop(x, z, what) { this.drops.push({ id: this.ids++, x, z, what, open: false }); }
  tell(e, more) { this.events.push({ e, ...more }); }
  say(key) { if (!this.said.has(key)) { this.said.add(key); this.tell('say', { k: key }); } }

  // --- players -------------------------------------------------------------

  addPlayer(id, name) {
    const nums = new Set([...this.players.values()].map((p) => p.num));
    let num = 0;
    while (nums.has(num)) num++;
    const friend = this.standing()[0];
    const at = this.around(friend?.b ?? this.home, 1, 3);
    const p = {
      id, num, name, b: newBody(at.x, at.z), yaw: 0, hp: C.HP, tint: C.TINT, cool: 0, push: 0, pull: 0, throw: 0, blade: null, sweep: null, dashed: new Set(),
      toll: 60, safeT: 0, downT: 0, revive: 0, state: 'up', order: null, last: 0, combo: 0, comboT: 0, hush: 0, cast: 0, seals: 0, heading: 0, firing: false,
    };
    this.players.set(id, p);
    if (this.stage < C.CONQUEST) this.recruit(this.home);
    if (this.stage === C.OVER) { p.state = 'lost'; p.b.mode = C.GONE; }
    return p;
  }

  removePlayer(id) { this.players.delete(id); }
  standing() { return [...this.players.values()].filter((p) => p.state === 'up'); }
  alive() { return [...this.players.values()].filter((p) => p.state === 'up' || p.state === 'down'); }

  command(id, cmd, view = this.tick) {
    const p = this.players.get(id);
    if (!p) return;
    const b = p.b;
    if (this.stage === C.OVER) cmd = IDLE;
    p.yaw = cmd.y;
    const rewind = clamp(this.tick - view, 0, C.MAX_REWIND), from = { x: b.x, z: b.z };
    let dashing = b.dash > 0;
    if (stepBody(b, cmd)) { this.tell('dash', { id }); p.dashed.clear(); dashing = true; }
    if (cmd.m !== null) p.heading += angleDiff(p.heading, cmd.m) * 0.06;
    p.firing = false;
    if (p.state !== 'up') return;
    if (dashing) this.dashThrough(p, from, rewind);
    if (cmd.push && p.push <= 0) { p.push = C.PUSH.pause; this.push(p, rewind); }
    if (cmd.pull && p.pull <= 0) { p.pull = C.PULL.pause; this.pull(p, rewind); }
    if (!p.blade && b.dash <= 0 && this.stage !== C.ORDER) {
      if (cmd.throw && p.throw <= 0) this.hurl(p, rewind);
      else if (cmd.f && p.cool <= 0) this.slash(p, rewind);
    }
    p.firing = cmd.f && !p.blade;
    if (cmd.t && p.toll >= 100) { p.toll = 0; this.toll(p); }
    if (cmd.o) this.order(p, cmd);
  }

  /** Whether a warden's blade can hurt this one. */
  prey(u) { return u.st !== S_KNEEL && (!isCast(u.kind) || this.turned); }

  /** The katana meets somebody. A shield stops it from the front, as long as its bearer is on their feet. */
  cut(u, dmg, p, a, shove = 6) {
    const stopped = u.kind === BULWARK && !floored(u) && u.st !== S_STUN && u.st !== S_ASLEEP && Math.abs(angleDiff(u.yaw, a + Math.PI)) < 1.1;
    if (stopped) this.tell('clink', { x: r2(u.x - Math.cos(a) * 0.6), z: r2(u.z - Math.sin(a) * 0.6), id: u.id });
    if (u.kind !== NEST && u.st !== S_FLUNG) { const k = heavy(u) ? 1 : shove; u.kx += Math.cos(a) * k; u.kz += Math.sin(a) * k; }
    p.cutting = true;
    this.hurt(u, stopped ? dmg * C.SHIELDED : dmg, p.id, a);
    p.cutting = false;
  }

  /** One swing of the katana. */
  slash(p, rewind) {
    const w = C.CUT, b = p.b;
    p.cool += w.every;
    p.combo = p.comboT > 0 ? p.combo + 1 : 1;
    p.comboT = w.every + C.COMBO_TIME;
    const spin = p.combo % 3 === 0, i = (this.tick - 1 - rewind) & 15;
    const within = (x, z, r) => {
      const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
      if (d - r > w.range) return false;
      return spin || d < r + 0.6 || Math.abs(angleDiff(p.yaw, Math.atan2(dz, dx))) < w.arc + Math.asin(Math.min(1, r / d));
    };
    this.tell('slash', { id: p.id, a: r2(p.yaw), n: p.combo });
    const met = this.units.filter((u) => this.prey(u) && within(u.hx[i], u.hz[i], u.r) && sees(b, u));
    for (const u of met) this.cut(u, w.dmg * (spin ? C.SPIN_DMG : 1), p, angleTo(b, u));
    p.sweep = { t: C.CUT_TIME, within };
    this.parry(p);
  }

  /** As long as the katana sweeps, no bolt gets past it. */
  parry(p) {
    const w = p.sweep;
    this.burn(p.b, (s) => w.within(s.x, s.z, 0.5));
    if ((w.t -= DT) <= 0) p.sweep = null;
  }

  /** Foes' bolts vanish. */
  burn(at, where) {
    const burnt = this.shots.filter((s) => s.foe && where(s));
    if (!burnt.length) return;
    this.shots = this.shots.filter((s) => !burnt.includes(s));
    this.tell('burn', { x: r2(at.x), z: r2(at.z), at: burnt.map((s) => [r2(s.x), r2(s.z)]) });
  }

  /** The katana leaves the hand and comes back to it. */
  hurl(p, rewind) {
    p.sweep = null;
    p.blade = { ...throwBlade(p.b.x, p.b.z, p.yaw), rewind, met: new Set() };
    this.tell('throw', { id: p.id, a: r2(p.yaw) });
  }

  tickBlade(p) {
    const k = p.blade, from = { x: k.x, z: k.z }, out = k.left > 0;
    if (p.state !== 'up' || stepBlade(k, p.b, DT)) { p.blade = null; p.throw = C.THROW.pause; p.cool = 0.1; return; }
    if (out && k.left <= 0.05) k.met.clear(); // everyone can be met once more on the way back
    const i = (this.tick - 1 - k.rewind) & 15, a = out ? k.a : angleTo(from, k);
    for (const u of [...this.units]) {
      if (!this.prey(u) || k.met.has(u.id) || !onWay(from, k, u.hx[i], u.hz[i], u.r + C.THROW.r)) continue;
      k.met.add(u.id);
      this.cut(u, C.THROW.dmg, p, a, 3);
    }
    this.burn(k, (s) => onWay(from, k, s.x, s.z, C.THROW.r));
  }

  /** A dash goes through everybody, and cuts them. */
  dashThrough(p, from, rewind) {
    const i = (this.tick - 1 - rewind) & 15, a = Math.atan2(p.b.dz, p.b.dx);
    for (const u of [...this.units]) {
      if (!this.prey(u) || p.dashed.has(u.id) || !onWay(from, p.b, u.hx[i], u.hz[i], u.r + C.DASH_REACH)) continue;
      p.dashed.add(u.id);
      this.tell('gash', { x: r2(u.x), z: r2(u.z), id: p.id, a: r2(a) });
      this.cut(u, C.DASH_DMG, p, a, 2);
    }
  }

  // --- magic ---------------------------------------------------------------

  /** Those in front of a warden whom magic can reach. */
  before(p, { range, arc }, rewind) {
    const b = p.b, i = (this.tick - 1 - rewind) & 15;
    return this.units.filter((u) => {
      if (!this.prey(u) || u.kind === NEST) return false;
      const dx = u.hx[i] - b.x, dz = u.hz[i] - b.z, d = Math.hypot(dx, dz);
      return d < range + u.r && (d < 1.6 || Math.abs(angleDiff(p.yaw, Math.atan2(dz, dx))) < arc) && sees(b, u);
    });
  }

  /** Throws those in front of the warden away. */
  push(p, rewind) {
    const w = C.PUSH, b = p.b;
    this.tell('push', { id: p.id, a: r2(p.yaw) });
    for (const u of this.before(p, w, rewind)) {
      const a = dist(b, u) < 0.3 ? p.yaw : angleTo(b, u);
      if (heavy(u)) this.stagger(u, a, 9);
      else this.fling(u, a, w.far * (1.1 - 0.5 * (dist(b, u) / w.range)), p);
      this.hurt(u, w.dmg, p.id, a);
    }
    this.burn(b, (s) => Math.hypot(s.x - b.x, s.z - b.z) < w.range && Math.abs(angleDiff(p.yaw, angleTo(b, s))) < w.arc);
  }

  /** Brings those in front of the warden to their feet. */
  pull(p, rewind) {
    const w = C.PULL, b = p.b;
    this.tell('pull', { id: p.id, a: r2(p.yaw) });
    for (const u of this.before(p, w, rewind)) {
      const a = angleTo(u, b);
      if (heavy(u)) this.stagger(u, a, 9);
      else this.fling(u, a, Math.max(0.1, dist(b, u) - w.near), p);
    }
  }

  stagger(u, a, k) {
    u.kx += Math.cos(a) * k;
    u.kz += Math.sin(a) * k;
    u.st = S_STUN;
    u.t = 0.7;
  }

  /** u flies far metres in the direction a, falls, and has to get up before anything else. */
  fling(u, a, far, p) {
    if (u.st === S_ASLEEP) this.wake(u);
    u.st = S_FLUNG;
    u.t = 9;
    u.kx = u.kz = 0;
    u.fling = { dx: Math.cos(a), dz: Math.sin(a), left: far, by: p.id };
  }

  /** One tick of being flung, lying there or getting up. */
  tickFloored(u) {
    if (u.st === S_FLUNG) {
      const f = u.fling, step = Math.min(f.left, C.FLING_SPEED * DT), x = u.x, z = u.z;
      u.x += f.dx * step;
      u.z += f.dz * step;
      slide(u, u.r);
      f.left -= step;
      const wall = (u.x - x) * f.dx + (u.z - z) * f.dz < step * 0.5 && f.left > 0.3;
      if (f.left > 1e-3 && !wall) return;
      u.st = S_FALLEN;
      u.t = C.FALLEN_TIME * (0.9 + this.roll() * 0.3);
      this.tell('fall', { x: r2(u.x), z: r2(u.z), s: +wall });
      if (wall) this.hurt(u, C.SLAM_DMG, f.by, Math.atan2(-f.dz, -f.dx));
    } else if (u.t <= 0) {
      if (u.st === S_FALLEN) { u.st = S_GETUP; u.t = C.GETUP_TIME; }
      else { u.st = S_STAND; u.cool = Math.max(u.cool, 0.3); }
    }
  }

  // --- shots, the bell and orders -------------------------------------------

  shoot({ x, z, a, speed, range, ...rest }) {
    const dx = Math.cos(a), dz = Math.sin(a);
    this.shots.push({ x, z, dx, dz, speed, left: reach(x, z, dx, dz, range), ...rest });
  }

  /** The bell on a warden's back: throws everyone off their feet. The loyal take heart from it. */
  toll(p, wide = 1) {
    const at = p.b, R = C.TOLL_RADIUS * wide;
    this.tell('toll', { id: p.id, x: r2(at.x), z: r2(at.z), r: R });
    for (const u of [...this.units]) {
      const d = dist(u, at);
      if (isCast(u.kind) && !this.turned) { if (d < C.RALLY_RADIUS) u.rally = C.RALLY_TIME; continue; }
      if (d > R + u.r) continue;
      const a = angleTo(at, u), push = u.r > 0.7 ? 5 : 17;
      if (u.kind !== NEST) { u.kx += Math.cos(a) * push; u.kz += Math.sin(a) * push; }
      if (floored(u)) u.t += u.st === S_FLUNG ? 0 : 1;
      else if (u.st !== S_KNEEL) { u.st = S_STUN; u.t = u.r > 0.7 ? 1 : C.TOLL_STUN; }
      this.hurt(u, isCast(u.kind) ? 14 : 34, p.id, a);
    }
    this.shots = this.shots.filter((s) => !s.foe || Math.hypot(s.x - at.x, s.z - at.z) > R);
  }

  order(p, cmd) {
    if (this.turned) { this.tell('silence', { id: p.id }); return; }
    if (this.stage > C.CONQUEST) return;
    if (p.order) p.order = null;
    else {
      const d = clamp(cmd.d || (this.postAt(p.b) ? 5 : 11), 2, 17), a = p.yaw, far = reach(p.b.x, p.b.z, Math.cos(a), Math.sin(a), d);
      const at = standNear(p.b.x + Math.cos(a) * (far - 0.6), p.b.z + Math.sin(a) * (far - 0.6));
      const bell = this.postAt(at);
      if (bell) { this.station(p, bell, at); return; }
      p.order = { ...at, field: new Field().aim([at]) };
    }
    this.tell('order', { id: p.id, at: p.order ? [r2(p.order.x), r2(p.order.z)] : null });
  }

  /** A warden gets hurt. */
  wound(p, dmg, from) {
    if (p.state !== 'up' || p.b.dash > 0 || this.stage === C.OVER || this.stage === C.TRIUMPH || this.stage === C.ORDER) return;
    p.hp -= dmg;
    p.safeT = 0;
    this.tell('ow', { id: p.id, a: from ? r2(angleTo(p.b, from)) : 0 });
    if (p.hp > 0) return;
    p.hp = 0;
    if (this.stage === C.ESCAPE && p.last > 0) { // alone, the bell answers for you, once
      p.last--;
      p.hp = 60;
      this.tell('last', { id: p.id });
      this.toll(p, 1.25);
      return;
    }
    p.state = 'down';
    p.b.mode = C.DOWN;
    p.order = null;
    p.revive = 0;
    const friends = this.standing().length > 0;
    p.downT = friends ? C.BLEED_TIME : this.turned ? 1.6 : C.CARRY_TIME;
    this.tell('down', { id: p.id });
  }

  tickPlayer(p) {
    p.cool = Math.max(0, p.cool - DT);
    p.comboT = Math.max(0, p.comboT - DT);
    p.push = Math.max(0, p.push - DT);
    p.pull = Math.max(0, p.pull - DT);
    p.throw = Math.max(0, p.throw - DT);
    if (p.blade) this.tickBlade(p);
    if (p.sweep) this.parry(p);
    if (p.state === 'up') {
      p.safeT += DT;
      if (p.safeT > C.MEND_AFTER && p.hp < C.MEND_TO) p.hp = Math.min(C.MEND_TO, p.hp + C.MEND_RATE * DT);
      p.toll = Math.min(100, p.toll + C.TOLL_PER_SECOND * DT);
      if (p.order && dist(p.b, p.order) > 34) p.order = null;
    } else if (p.state === 'down') {
      const helper = this.standing().find((q) => dist(q.b, p.b) < C.REVIVE_REACH);
      if (helper) {
        p.revive += DT;
        if (p.revive >= C.REVIVE_TIME) this.raise(p, 50);
        return;
      }
      p.revive = Math.max(0, p.revive - DT * 2);
      if (!this.standing().length) p.downT = Math.min(p.downT, this.turned ? 1.6 : C.CARRY_TIME);
      p.downT -= DT;
      if (p.downT > 0) return;
      if (this.turned) {
        p.state = 'lost';
        p.b.mode = C.GONE;
        this.tell('lost', { id: p.id });
      } else {
        const at = this.around(this.home, 0.5, 2.5);
        Object.assign(p.b, newBody(at.x, at.z));
        this.raise(p, C.HP);
        this.say('carried');
      }
    }
  }

  raise(p, hp) {
    p.state = 'up';
    p.b.mode = C.UP;
    p.hp = hp;
    p.revive = 0;
    p.safeT = 0;
    this.tell('up', { id: p.id });
  }

  // --- blows and deaths ----------------------------------------------------

  hurt(u, dmg, by, a = 0) {
    if (u.hp <= 0 || u.st === S_KNEEL) return;
    if (isCast(u.kind) && this.stage === C.ORDER) return;
    u.hp -= dmg;
    if (u.st === S_ASLEEP) this.wake(u);
    u.hunting = u.hunting || (this.turned && isCast(u.kind));
    if (u.post && this.turned) this.alert(u);
    if (u.hp > 0) return;
    if (u.kind === UMBER) {
      if (!this.turned) { u.hp = 1; return; } // not in this story, not yet
      this.kneel(u, by);
      return;
    }
    this.units.splice(this.units.indexOf(u), 1);
    this.tell('kill', { id: u.id, u: u.kind, x: r2(u.x), z: r2(u.z), a: r2(a), by });
    const p = this.players.get(by);
    if (p) {
      p.toll = Math.min(100, p.toll + C.TOLL_PER_KILL * (p.cutting ? 2 : 1)); // up close is braver
      if (isCast(u.kind)) { p.cast++; p.seals += KINDS[u.kind].seals; } else p.hush++;
    }
    if (u.kind === CANTOR) for (const v of this.units.filter((q) => !isCast(q.kind) && dist(q, u) < 30)) this.hurt(v, 999, by, angleTo(u, v));
    if (isCast(u.kind) && !this.turned) return;
    const r = this.roll(), turned = this.turned ? 1.25 : 1;
    if (u.kind === NEST || u.kind === CANTOR) { this.drop(u.x - 0.7, u.z + 1, FLASK); this.drop(u.x + 0.7, u.z + 1, FLASK); }
    else if (r < C.FLASK_CHANCE * turned) this.drop(u.x, u.z, FLASK);
  }

  kneel(u, by) {
    u.hp = 1;
    u.st = S_KNEEL;
    const p = this.players.get(by);
    if (p) { p.cast++; p.seals += KINDS[UMBER].seals; }
    this.say('umberFalls');
    this.tell('kneel', { x: r2(u.x), z: r2(u.z) });
    // while he is himself, the others hear him
    for (const v of this.units) if (v !== u && dist(u, v) < 26) { v.st = S_STUN; v.t = 6; v.fling = null; }
  }

  wake(u) {
    for (const v of this.units) if (v.st === S_ASLEEP && dist(u, v) < 8) { v.st = S_STAND; v.cool = this.roll(); }
  }

  alert(u) {
    for (const v of this.units) if (v.post && isCast(v.kind) && dist(u, v) < 8) { v.post = null; v.hunting = true; }
  }

  blast(x, z, r, dmg, by, foe) {
    this.tell('boom', { x: r2(x), z: r2(z), r, c: foe ? 1 : 0 });
    if (!foe) {
      for (const u of [...this.units]) {
        if (isCast(u.kind) && !this.turned) continue;
        const d = Math.hypot(u.x - x, u.z - z) - u.r;
        if (d > r) continue;
        const a = angleTo({ x, z }, u);
        if (u.kind !== NEST) { u.kx += Math.cos(a) * (u.r > 0.7 ? 2 : 9); u.kz += Math.sin(a) * (u.r > 0.7 ? 2 : 9); }
        this.hurt(u, dmg * (1 - 0.5 * clamp(d / r, 0, 1)), by, a);
      }
    } else {
      for (const p of this.standing()) if (dist(p.b, { x, z }) < r + 0.3) this.wound(p, dmg, { x, z });
      if (!this.turned) for (const u of [...this.units]) if (isCast(u.kind) && Math.hypot(u.x - x, u.z - z) < r + u.r) this.hurt(u, dmg, null, 0);
    }
  }

  // --- one tick ------------------------------------------------------------

  step() {
    this.tick++;
    this.stageT += DT;
    if (this.tick % 8 === 1) this.toWardens.aim(this.alive().map((p) => p.b));
    if (this.tick % 10 === 5 && !this.turned) this.toAnyone.aim([...this.alive().map((p) => p.b), ...this.units.filter((u) => isCast(u.kind))]);
    for (const p of this.players.values()) this.tickPlayer(p);
    this.aiming = new Map();
    for (const u of this.units) if (u.st === S_WINDUP && u.target) this.aiming.set(u.target, (this.aiming.get(u.target) || 0) + 1);
    for (const u of [...this.units]) if (u.hp > 0) this.tickUnit(u);
    this.spread();
    this.tickShots();
    this.tickLobs();
    this.tickDrops();
    this.story();
    const i = this.tick & 15;
    for (const u of this.units) { u.hx[i] = u.x; u.hz[i] = u.z; }
  }

  // --- soldiers and the Hush -----------------------------------------------

  /** Wardens count as targets through their bodies. */
  pick(u, far) {
    let best = null, near = far;
    const look = (o, d) => { if (d < near) { near = d; best = o; } };
    if (isCast(u.kind) && !this.turned) {
      for (const v of this.units) if (!isCast(v.kind)) look(v, dist(u, v) - v.r + (v.st === S_ASLEEP ? 4 : 0));
    } else {
      for (const p of this.standing()) look(p.b, dist(u, p.b));
      if (!isCast(u.kind) && !this.turned) for (const v of this.units) if (isCast(v.kind) && v.st !== S_RISE) look(v, dist(u, v) + 1);
    }
    return best;
  }

  strike(u, o, dmg, a) {
    const p = [...this.players.values()].find((q) => q.b === o);
    if (p) this.wound(p, dmg, u);
    else this.hurt(o, dmg, null, a);
  }

  tickUnit(u) {
    const k = KINDS[u.kind];
    u.kx *= 0.84;
    u.kz *= 0.84;
    u.cool = Math.max(0, u.cool - DT);
    u.rally = Math.max(0, (u.rally || 0) - DT);
    u.t = Math.max(0, u.t - DT);
    let go = null, pace = k.speed;
    const frozen = this.stage === C.ORDER && isCast(u.kind);
    if (frozen || u.st === S_KNEEL) {
      const near = this.pickWarden(u);
      if (near && u.st !== S_KNEEL && this.stageT > 2.4) u.yaw += angleDiff(u.yaw, angleTo(u, near)) * 0.12;
      if (u.st !== S_KNEEL) u.st = S_STAND;
    } else if (floored(u)) this.tickFloored(u);
    else if (u.st === S_RISE || u.st === S_STUN) {
      if (u.t <= 0) u.st = S_STAND;
    } else if (u.st === S_ASLEEP) {
      if ((this.tick + u.id) % 9 === 0 && this.pick(u, 12)) this.wake(u);
    } else {
      if ((this.tick + u.id) % 5 === 0) this.think(u, k);
      if (u.kind === NEST) this.tickNest(u);
      else if (!isCast(u.kind)) go = this.hush(u, k);
      else if (!this.turned) [go, pace] = this.loyal(u, k);
      else go = this.hunter(u, k);
    }
    if (u.st === S_STAND || u.st === S_WALK) u.st = go ? S_WALK : S_STAND;
    const slow = u.st === S_WINDUP || u.st === S_STRIKE ? 0.15 : 1;
    if (go) {
      u.x += go[0] * pace * slow * DT;
      u.z += go[1] * pace * slow * DT;
      if (!u.target || slow === 1) u.yaw += angleDiff(u.yaw, Math.atan2(go[1], go[0])) * 0.22;
    }
    if (u.target && !floored(u) && (slow < 1 || !go)) u.yaw += angleDiff(u.yaw, angleTo(u, u.target)) * 0.3;
    u.x += u.kx * DT;
    u.z += u.kz * DT;
    if (u.kind !== NEST) slide(u, Math.min(u.r, 0.95));
  }

  pickWarden(u) {
    let best = null, near = 1e9;
    for (const p of this.alive()) { const d = dist(u, p.b); if (d < near) { near = d; best = p.b; } }
    return best;
  }

  think(u, k) {
    if (u.st === S_WINDUP) return;
    const hunting = u.hunting || u.kind === CANTOR || u.kind === UMBER;
    u.target = this.pick(u, hunting && u.raid === undefined && (this.turned || !isCast(u.kind)) ? 200 : u.raid === undefined ? k.see : 10);
    u.clear = !!u.target && dist(u, u.target) < 24 && sees(u, u.target);
    if (this.turned && u.post) {
      if (u.target && (u.clear || dist(u, u.target) < 8)) this.alert(u);
      else u.target = null;
    }
    if (this.roll() < 0.12) u.strafe = Math.floor(this.roll() * 3) - 1;
  }

  /** Straight at o when nothing is in between, else along the field. */
  walk(u, o, field, stop = 0) {
    const d = dist(u, o);
    if (d < stop) return null;
    if (d < 9 && clearWay(u, o)) return [(o.x - u.x) / (d || 1), (o.z - u.z) / (d || 1)];
    return field.way(u.x, u.z);
  }

  /** Winds up, then calls act once. Returns true while busy. */
  busy(u, k, act) {
    if (u.st === S_WINDUP) {
      if (u.t <= 0) { act(); u.st = S_STRIKE; u.t = 0.25; u.cool = k.every * (0.85 + this.roll() * 0.3) / (u.rally ? 1.9 : 1); }
      return true;
    }
    if (u.st === S_STRIKE) { if (u.t <= 0) u.st = S_STAND; return true; }
    return false;
  }

  windup(u, k, scale = 1) { u.st = S_WINDUP; u.t = k.windup * scale; }

  melee(u, k) {
    const o = u.target;
    if (!o || o.hp <= 0) return;
    if (dist(u, o) < k.reach * 1.25 + (o.r || C.RADIUS)) this.strike(u, o, k.dmg, u.yaw);
  }

  hush(u, k) {
    const o = u.target;
    if (u.kind === CANTOR) return this.cantor(u, k);
    if (u.kind === SPITTER) {
      if (this.busy(u, k, () => o && this.lob(u, o, 1.7, k.dmg, 1.15, true))) return null;
      if (!o) return this.toRaid(u);
      const d = dist(u, o);
      if (d < k.reach && u.clear) { if (u.cool <= 0) this.windup(u, k); return d < 6 ? [(u.x - o.x) / d, (u.z - o.z) / d] : null; }
      return this.walk(u, o, this.toAnyone);
    }
    if (this.busy(u, k, () => this.melee(u, k))) return null;
    if (!o) return this.toRaid(u);
    const d = dist(u, o) - (o.r || C.RADIUS);
    if (d < k.reach && u.cool <= 0) { this.windup(u, k); return null; }
    if (d < k.reach * 0.7) return null;
    const to = this.walk(u, o, this.toAnyone);
    if (!to || u.kind !== SKITTER) return to;
    const sway = Math.sin(this.tick * 0.2 + u.id) * 0.7; // skitters come in zigzags
    return [to[0] - to[1] * sway, to[1] + to[0] * sway];
  }

  /** Those who came for a bell go there when nobody is in their way. */
  toRaid(u) { return u.raid === undefined ? null : this.walk(u, this.bells[u.raid], this.toBell[u.raid], 2.5); }

  cantor(u, k) {
    const o = u.target;
    u.extra += DT;
    if (this.busy(u, k, () => {
      if (u.burst === 1) {
        const n = 16, off = this.roll();
        const turns = Array.from({ length: n }, (_, i) => r2(((i + off) / n) * Math.PI * 2));
        for (const a of turns) this.shoot({ x: u.x, z: u.z, a, speed: 7.5, range: 20, dmg: 13, foe: true, by: null });
        this.tell('volley', { u: u.kind, x: r2(u.x), z: r2(u.z), a: turns, v: 7.5, l: 20 });
      } else if (u.burst === 2) {
        const n = 4 + this.players.size;
        for (let i = 0; i < n; i++) { const p = this.around(u, 3, 7); this.add(this.roll() < 0.4 ? SKITTER : WADER, p.x, p.z, { st: S_RISE, t: 0.9, hunting: true }); }
      } else this.blast(u.x + Math.cos(u.yaw) * 2.2, u.z + Math.sin(u.yaw) * 2.2, 3.4, k.dmg, null, true);
    })) return null;
    if (!o) return null;
    if (u.cool <= 0) {
      const next = u.extra > 8 && this.units.length < 60 ? 2 : dist(u, o) < 4 ? 0 : this.roll() < 0.5 ? 1 : -1;
      if (next >= 0) {
        u.burst = next;
        if (next === 2) u.extra = 0;
        if (next === 0) this.tell('mark', { x: r2(u.x + Math.cos(u.yaw) * 2.2), z: r2(u.z + Math.sin(u.yaw) * 2.2), r: 3.4, t: k.windup });
        this.windup(u, k);
        return null;
      }
      u.cool = 0.5;
    }
    return this.walk(u, o, this.toAnyone, 2.6);
  }

  tickNest(u) {
    if (u.cool > 0 || !u.target) return;
    u.cool = KINDS[NEST].every / (1 + 0.3 * (this.players.size - 1));
    if (this.units.filter((v) => v.nest === u.id).length >= 6) return;
    const p = this.around(u, 2, 3.5), r = this.roll();
    this.add(r < 0.15 ? SPITTER : r < 0.5 ? SKITTER : WADER, p.x, p.z, { st: S_RISE, t: 0.8, nest: u.id, hunting: true });
  }

  /** The Cast while they are yours: near their warden or where they were sent, shooting at what comes. */
  loyal(u, k) {
    if (u.kind === UMBER) u.hp = u.max;
    const act = () => {
      const o = u.target;
      if (!o || o.hp <= 0) return;
      if (u.kind === BULWARK) this.melee(u, k);
      else if (u.kind === PITCHER) this.lob(u, o, 2.1, 40, 0.9, false);
      else this.bolts(u, o, 1, 22, 11, false, 0.05);
    };
    const busy = this.busy(u, k, act);
    const o = u.target, d = o ? dist(u, o) - (o.r || 0) : 1e9;
    let to = null, spot = u.post, field = this.toWardens;
    if (!spot) {
      const lead = this.leader(u);
      if (!lead) return [null, k.speed];
      if (lead.order) { spot = this.slotOf(u, lead.order, 0); field = lead.order.field; }
      else spot = this.slotOf(u, lead.b, lead.heading);
    }
    const away = dist(u, spot);
    if (u.kind === BULWARK && o && d < 9 && away < 11) {
      if (!busy && d < k.reach && u.cool <= 0) this.windup(u, k, 0.6);
      if (d > k.reach * 0.7) to = this.walk(u, o, this.toWardens);
      return [to, k.speed];
    }
    if (!busy && o && u.clear && d < k.reach && u.cool <= 0 && away < 9) this.windup(u, k, 0.5);
    if (away > (o && u.clear ? 4 : 0.9)) to = u.post ? this.walk(u, spot, this.toWardens) : this.walk(u, spot, field);
    return [to, away > 7 ? k.speed * 1.45 : k.speed];
  }

  leader(u) {
    const all = this.alive();
    return all.length ? all[u.slot % all.length] : null;
  }

  /** A loose half circle behind the warden, or a line around the place they were sent to. */
  slotOf(u, at, heading) {
    const n = this.players.size || 1, i = Math.floor(u.slot / n);
    const row = Math.floor(i / 5), col = (i % 5) - 2;
    const a = heading + Math.PI + col * 0.52, d = 2.6 + row * 1.7 + (u.slot % 2) * 0.4;
    const p = { x: at.x + Math.cos(a) * d, z: at.z + Math.sin(a) * d };
    return standNear(p.x, p.z);
  }

  /** The Cast once the order has been given. */
  hunter(u, k) {
    if (u.kind === UMBER) return this.umber(u, k);
    const o = u.target;
    const act = () => {
      if (!o || o.mode === C.GONE) return;
      if (u.kind === BULWARK) this.melee(u, k);
      else if (u.kind === PITCHER) this.lob(u, { x: o.x + (o.vx || 0) * 0.5, z: o.z + (o.vz || 0) * 0.5 }, 2.2, k.dmg, 1.25, true);
      else this.bolts(u, o, 3, C.BOLT_SPEED, k.dmg, true, 0.1);
    };
    if (this.busy(u, k, act) || !o) return null;
    const d = dist(u, o);
    if (u.kind === BULWARK) {
      if (d < k.reach + C.RADIUS && u.cool <= 0) { this.windup(u, k); return null; }
      return d < 1.4 ? null : this.walk(u, o, this.toWardens);
    }
    const turn = (this.aiming.get(o) || 0) < 3 + Math.min(3, Math.floor(this.tolls / 3));
    if (u.clear && d < k.reach && u.cool <= 0 && turn) { this.windup(u, k); this.aiming.set(o, (this.aiming.get(o) || 0) + 1); return null; }
    if (!u.clear || d > k.reach * 0.75) return this.walk(u, o, this.toWardens);
    const ax = (o.x - u.x) / d, az = (o.z - u.z) / d;
    if (d < 3.2) return [-ax * 0.8, -az * 0.8]; // slow enough to be caught
    return u.strafe ? [-az * u.strafe * 0.6, ax * u.strafe * 0.6] : null;
  }

  umber(u, k) {
    const o = u.target;
    if (u.dash > 0) {
      u.dash -= DT;
      if (o && !u.struck && dist(u, o) < 2) { u.struck = true; this.strike(u, o, k.dmg + 8, u.yaw); }
    }
    if (this.busy(u, k, () => {
      if (!o) return;
      if (u.burst === 2) { u.dash = 0.55; u.kx = Math.cos(u.yaw) * 30; u.kz = Math.sin(u.yaw) * 30; u.struck = false; }
      else if (u.burst === 1) for (const off of [-3, 0, 3]) this.lob(u, { x: o.x + off * Math.sin(u.yaw), z: o.z - off * Math.cos(u.yaw) }, 2.2, 22, 1.2, true);
      else {
        const turns = [-0.36, -0.18, 0, 0.18, 0.36].map((d) => r2(u.yaw + d));
        for (const a of turns) this.shoot({ x: u.x, z: u.z, a, speed: C.BOLT_SPEED, range: 20, dmg: 12, foe: true, by: null });
        this.tell('volley', { u: u.kind, x: r2(u.x), z: r2(u.z), a: turns, v: C.BOLT_SPEED, l: 20 });
      }
    }) || !o) return null;
    const d = dist(u, o);
    if (u.cool <= 0 && u.clear) {
      u.burst = d < 7 && this.roll() < 0.45 ? 2 : this.roll() < 0.35 ? 1 : 0;
      this.windup(u, k, u.burst === 2 ? 1.2 : 1);
      return null;
    }
    // he keeps between the wardens and the ship
    const home = dist(u, SHIP);
    if (home > 17 && d > 6) return this.walk(u, SHIP, this.toShip);
    return this.walk(u, o, this.toWardens, 4.5);
  }

  bolts(u, o, n, speed, dmg, foe, spread) {
    const d = dist(u, o), lead = foe ? this.roll() * 0.8 : 0.5, t = d / speed;
    const aim = angleTo(u, { x: o.x + (o.vx || 0) * t * lead, z: o.z + (o.vz || 0) * t * lead });
    const turns = Array.from({ length: n }, (_, i) => r2(aim + (n > 1 ? (i - (n - 1) / 2) * spread * 1.2 : 0) + (this.roll() - 0.5) * spread));
    const x = u.x + Math.cos(aim) * 0.7, z = u.z + Math.sin(aim) * 0.7;
    for (const a of turns) this.shoot({ x, z, a, speed, range: 17, dmg, foe, by: null });
    this.tell('volley', { u: u.kind, x: r2(x), z: r2(z), a: turns, v: speed, l: 17 });
  }

  lob(u, o, r, dmg, t, foe) {
    const x = o.x, z = o.z;
    this.lobs.push({ x, z, r, dmg, t, foe, by: null });
    this.tell('lob', { x: r2(u.x), z: r2(u.z), tx: r2(x), tz: r2(z), r, t, c: foe ? 1 : 0, u: u.kind });
  }

  /** Nobody stands inside anybody else. */
  spread() {
    const all = this.units, wardens = this.alive();
    for (let i = 0; i < all.length; i++) {
      const u = all[i];
      for (let j = i + 1; j < all.length; j++) {
        const v = all[j];
        if (u.st === S_FLUNG || v.st === S_FLUNG) continue;
        const dx = v.x - u.x, dz = v.z - u.z, min = u.r + v.r, d2 = dx * dx + dz * dz;
        if (d2 >= min * min || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (min - d) * 0.35, share = u.kind === NEST ? 0 : v.kind === NEST ? 1 : v.r / min;
        u.x -= (dx / d) * push * share * 2;
        u.z -= (dz / d) * push * share * 2;
        v.x += (dx / d) * push * (1 - share) * 2;
        v.z += (dz / d) * push * (1 - share) * 2;
      }
      for (const p of wardens) {
        if (p.b.dash > 0 || u.st === S_FLUNG) continue;
        const dx = u.x - p.b.x, dz = u.z - p.b.z, min = u.r + C.RADIUS, d = Math.hypot(dx, dz);
        if (d < min && d > 1e-3 && u.kind !== NEST) { u.x += (dx / d) * (min - d) * 0.6; u.z += (dz / d) * (min - d) * 0.6; }
      }
    }
  }

  // --- what flies ----------------------------------------------------------

  tickShots() {
    const keep = [];
    for (const s of this.shots) {
      const step = Math.min(s.left, s.speed * DT);
      const gone = s.foe || !this.turned ? this.travel(s, step) : true;
      if (gone) continue;
      s.x += s.dx * step;
      s.z += s.dz * step;
      s.left -= step;
      if (s.left > 1e-3) keep.push(s);
    }
    this.shots = keep;
  }

  /** Whether the shot meets someone within this step. */
  travel(s, step) {
    const meet = (x, z, r) => {
      const dx = x - s.x, dz = z - s.z, along = clamp(dx * s.dx + dz * s.dz, 0, step);
      return (dx - s.dx * along) ** 2 + (dz - s.dz * along) ** 2 < r * r ? along : -1;
    };
    if (s.foe) {
      for (const p of this.standing()) {
        if (p.b.dash > 0 || meet(p.b.x, p.b.z, C.RADIUS + 0.08) < 0) continue;
        this.wound(p, s.dmg, { x: s.x - s.dx, z: s.z - s.dz });
        return true;
      }
      if (!this.turned) for (const u of this.units) if (isCast(u.kind) && meet(u.x, u.z, u.r) >= 0) { this.hurt(u, s.dmg, null, 0); return true; }
      return false;
    }
    for (const u of this.units) {
      if (isCast(u.kind) || meet(u.x, u.z, u.r + 0.05) < 0) continue;
      if (u.kind !== NEST && u.r < 0.7) { u.kx += s.dx * 1.6; u.kz += s.dz * 1.6; }
      this.hurt(u, s.dmg, null, Math.atan2(s.dz, s.dx));
      return true;
    }
    return false;
  }

  tickLobs() {
    for (const l of this.lobs) if ((l.t -= DT) <= 0) this.blast(l.x, l.z, l.r, l.dmg, l.by, l.foe);
    this.lobs = this.lobs.filter((l) => l.t > 0);
  }

  tickDrops() {
    for (const d of this.drops) {
      if (d.open) continue;
      for (const p of this.standing()) {
        if (dist(p.b, d) > (d.what >= CACHE ? 1.9 : 1.2)) continue;
        if (d.what === FLASK && p.hp >= C.HP) continue;
        d.open = true;
        if (d.what === FLASK) p.hp = Math.min(C.HP, p.hp + 35);
        else {
          if (d.what === RELIC) p.seals += C.RELIQUARY;
          for (const q of this.standing()) if (dist(q.b, d) < 14) q.hp = Math.min(C.HP, q.hp + 40);
        }
        this.tell('get', { id: p.id, what: d.what, x: r2(d.x), z: r2(d.z) });
        break;
      }
    }
    this.drops = this.drops.filter((d) => !d.open || d.what >= CACHE);
  }

  // --- the story -----------------------------------------------------------

  enter(stage) { this.stage = stage; this.stageT = 0; }

  story() {
    if (!this.players.size) return;
    if (this.stage === C.LANDING) {
      if (this.stageT > 1) this.say('landing');
      if (this.stageT > 7) this.enter(C.CONQUEST);
    } else if (this.stage === C.CONQUEST) this.conquest();
    else if (this.stage === C.TRIUMPH) {
      if (this.stageT > 1.5) this.say('triumph');
      if (this.stageT > C.TRIUMPH_TIME) { this.enter(C.ORDER); this.tell('ninth'); }
    } else if (this.stage === C.ORDER) {
      if (this.stageT > 1.2) this.say('order');
      if (this.stageT > 3.6) this.say('run');
      if (this.stageT > C.ORDER_TIME) this.betray();
    } else if (this.stage === C.ESCAPE) this.escape();
  }

  conquest() {
    const [hold, nests, choir] = this.bells, up = this.standing();
    const near = (b, r) => up.filter((p) => dist(p.b, b) < r).length;
    if (this.stageT > 4) this.say('orders');

    if (hold.open === 1) {
      const n = near(hold, C.HOLD_RADIUS);
      hold.busy = n > 0;
      if (n) {
        this.say('hold');
        hold.done = Math.min(1, hold.done + DT / C.HOLD_TIME);
        this.waveT -= DT;
        if (this.waveT <= 0) {
          this.waveT = 4.6;
          this.wave(hold, 3 + this.players.size + Math.floor(hold.done * 4), 22 + this.players.size * 6);
        }
        if (hold.done >= 1) this.ring(hold);
      } else hold.done = Math.max(0, hold.done - DT * 0.008);
    }

    if (nests.open === 1) {
      const left = this.units.filter((u) => u.kind === NEST).length, all = spots('N').length;
      nests.done = 1 - left / all;
      nests.busy = near(nests, 26) > 0;
      if (nests.busy) this.say('nests');
      if (!left) { nests.open = 2; this.say('nestsGone'); }
    }

    if (choir.open === 0 && hold.open === 3 && nests.open === 3) {
      choir.open = 1;
      if (!this.picketed) { this.picketed = true; this.pickets(); this.say('pickets'); }
    }
    for (const b of [hold, nests]) if (b.open === 3) this.raid(b, choir.met);
    if (choir.open === 1) {
      const boss = this.units.find((u) => u.kind === CANTOR);
      choir.busy = !!boss;
      if (!choir.met && near(choir, 20)) {
        choir.met = true;
        this.add(CANTOR, choir.x + 5, choir.z - 1, { st: S_RISE, t: 1.6 });
        this.tell('roar', { x: choir.x, z: choir.z });
        this.say('cantor');
      } else if (boss) choir.done = 1 - boss.hp / boss.max;
      else if (choir.met) { choir.open = 2; choir.done = 1; choir.busy = false; this.say('cantorGone'); }
    } else if (choir.open === 0 && near(choir, 12)) this.say('frozen');

    for (const b of this.bells) {
      if (b.open !== 2) continue;
      b.ring = near(b, C.RING_REACH) ? b.ring + DT / C.RING_TIME : 0;
      if (b.ring >= 1) this.ring(b);
    }

    // fresh clay from the kilns, as long as someone needs it
    this.musterT += DT;
    if (this.musterT > 11) {
      this.musterT = 0;
      const have = this.units.filter((u) => isCast(u.kind) && !u.post).length, want = C.ARMY + this.players.size + 1;
      for (let i = have; i < Math.min(want, have + 3); i++) this.recruit(this.home, undefined, { st: S_RISE, t: 1 });
    }
  }

  /** The Hush want their bells back, and get one that nobody defends. Once the Cantor has come no more of them do, and no bell falls. */
  raid(b, last) {
    if (!last && (b.raidT -= DT) <= 0) {
      b.raidT = C.RAID_EVERY;
      this.wave(b, C.RAID_SIZE + C.RAID_GROWS * b.raids++ + 2 * (this.players.size - 1), 99, { raid: b.i });
      this.tell('raid', { i: b.i });
      this.say('raid');
    }
    const foes = this.units.filter((u) => u.raid === b.i);
    b.raided = foes.length > 0;
    const held = this.guards(b).length > 0 || this.standing().some((p) => dist(p.b, b) < C.POST_REACH);
    b.fall = !last && !held && foes.some((u) => dist(u, b) < 6) ? b.fall + DT / C.FALL_TIME : Math.max(0, b.fall - DT / C.FALL_TIME);
    if (b.fall < 1) return;
    Object.assign(b, { open: 2, fall: 0, ring: 0, raided: false });
    this.bells[CHOIR].open = 0;
    const other = this.bells.find((q) => q.i !== b.i && q.i !== CHOIR && q.open === 3);
    this.home = other ? this.beside(other.i) : { ...LANDING_SPOT };
    this.tell('fell', { i: b.i });
    this.said.delete('fell');
    this.say('fell');
  }

  /** The Hush come out of the fog around a place. */
  wave(at, n, most, more) {
    const live = this.units.filter((u) => !isCast(u.kind) && u.st !== S_ASLEEP).length;
    n = Math.min(n, most - live);
    const a = this.roll() * 6.28;
    for (let i = 0; i < n; i++) {
      const t = a + (this.roll() - 0.5) * 1.6, d = 17 + this.roll() * 6, p = standNear(at.x + Math.cos(t) * d, at.z + Math.sin(t) * d);
      if (this.toAnyone.far(p.x, p.z) < 0) continue;
      const r = this.roll();
      this.add(r < 0.08 ? SPITTER : r < 0.36 ? SKITTER : WADER, p.x, p.z, { st: S_RISE, t: 0.8, hunting: true, ...more });
    }
  }

  ring(b) {
    b.open = 3;
    b.done = 1;
    b.busy = false;
    this.home = this.beside(b.i);
    this.tell('bell', { i: b.i, x: b.x, z: b.z });
    for (const u of this.units.filter((v) => !isCast(v.kind) && v.kind !== NEST && dist(v, b) < 28)) this.hurt(u, 999, null, angleTo(b, u));
    if (b.i === CHOIR) { this.enter(C.TRIUMPH); return; }
    this.garrison(b, Math.max(0, C.POST_START - this.guards(b).length));
    b.raidT = C.RAID_FIRST;
    this.say(`bell${b.i}`);
    this.say('post');
    this.musterT = 9;
  }

  betray() {
    this.enter(C.ESCAPE);
    this.turned = true;
    this.answer = Math.round(this.bells.reduce((n, b) => n + this.guards(b).length, 0) * C.ANSWER); // your own posts answer the ninth bell
    this.tollT = 0;
    this.shots = [];
    this.lobs = [];
    for (const u of [...this.units]) {
      if (!isCast(u.kind)) { this.units.splice(this.units.indexOf(u), 1); continue; }
      u.hp = u.max;
      u.target = null;
      u.cool = 0.4 + this.roll() * 1.6;
      u.hunting = !u.post;
    }
    // the captain breaks away; he is next seen at the ship
    const captain = this.units.find((u) => u.kind === UMBER);
    if (captain) { this.units.splice(this.units.indexOf(captain), 1); this.tell('gone', { id: captain.id, x: r2(captain.x), z: r2(captain.z) }); }
    for (const d of this.drops) if (d.what === CACHE) { d.what = RELIC; d.open = false; }
    for (const [x, z] of [[-2.4, 2.5], [2.4, 2.5]]) this.drop(SHIP.x + x, SHIP.z + z, FLASK); // for the last stand on deck
    const all = [...this.players.values()];
    for (const p of all) {
      if (p.state === 'down') this.raise(p, C.HP);
      p.order = null;
      p.hp = C.HP;
      p.last = all.length === 1 ? 1 : 0;
      this.toll(p); // your own bell answers, and gives you a moment
      p.toll = 70;
    }
    this.tell('betrayed');
  }

  escape() {
    const up = this.standing();
    if (!this.alive().length) { this.finish(); return; }
    if (this.stageT > 3) this.say('escape');
    this.tollT += DT;
    if (this.tollT > C.TOLL_EVERY) {
      this.tollT = 0;
      this.tolls++;
      this.tell('gong', { n: this.tolls });
      this.squad(2 + Math.min(5, this.tolls) + this.answer + 2 * (this.players.size - 1));
    }
    if (!this.met && up.some((p) => this.toShip.far(p.b.x, p.b.z) < 34)) {
      this.met = true;
      const p = standNear(LANDING_SPOT.x + 1, LANDING_SPOT.z - 1);
      this.add(UMBER, p.x, p.z, { hunting: true });
      this.say('umber');
    }
    const aboard = up.filter((p) => onDeck(p.b, 1));
    if (aboard.length) {
      if (!this.castoff) { this.say('castoff'); this.tell('castoff'); }
      const before = this.castoff;
      this.castoff += DT;
      if (Math.floor(before / 7) !== Math.floor(this.castoff / 7)) this.squad(3 + this.players.size);
      if (this.castoff >= C.CASTOFF_TIME) {
        for (const p of this.players.values()) if (p.state !== 'lost') { p.state = onDeck(p.b, 1) && p.state === 'up' ? 'safe' : 'lost'; p.b.mode = C.GONE; }
        this.finish();
      }
    }
  }

  finish() {
    this.enter(C.OVER);
    this.shots = [];
    this.lobs = [];
    this.tell('over');
  }

  /** Hunters from out of sight, most of them between the wardens and the ship. */
  squad(n) {
    const up = this.standing();
    if (!up.length) return;
    const room = C.MAX_HUNTERS + 8 * (this.players.size - 1) - this.units.filter((u) => u.hunting).length;
    n = Math.min(n, room);
    const lead = up[Math.floor(this.roll() * up.length)].b, here = this.toShip.far(lead.x, lead.z), ahead = this.roll() < 0.6;
    let at = null;
    for (let t = 0; t < 80 && !at; t++) {
      const i = Math.floor(this.roll() * open.length);
      if (!open[i]) continue;
      const c = centre(i), way = this.toShip.d[i];
      if (way < 0 || up.some((p) => dist(p.b, c) < 23) || dist(lead, c) > 40) continue;
      if (t < 55 && ahead !== way < here) continue;
      at = c;
    }
    for (let i = 0; at && i < n; i++) {
      const p = this.around(at, 0.5, 4);
      this.add(SQUAD[(i + this.tolls) % 5], p.x, p.z, { hunting: true });
    }
  }
}

const r2 = (v) => Math.round(v * 100) / 100;
