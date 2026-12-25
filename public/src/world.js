// Turns snapshots into smooth motion: everyone else is shown a few ticks in the
// past, between two known positions; your own warden is predicted ahead of the host.
import { TICK_RATE } from '../shared/config.js';
import { BODY_KEYS, newBody, stepBody } from '../shared/body.js';
import { angleDiff, clamp, lerp } from '../shared/math.js';

export class Timeline {
  constructor(delay) {
    this.delay = delay;
    this.snaps = [];
    this.now = 0; // the tick being shown
    this.age = 0;
  }

  push(snap) {
    this.snaps.push({ k: snap.k, units: new Map(snap.units.map((u) => [u[0], u])), wardens: new Map(snap.wardens.map((p) => [p[0], p])) });
    if (this.snaps.length > 30) this.snaps.shift();
    this.age = 0;
    if (this.snaps.length === 1) this.now = snap.k - this.delay;
  }

  advance(dt) {
    if (!this.snaps.length) return;
    this.age = Math.min(this.age + dt * TICK_RATE, 6);
    this.now += dt * TICK_RATE;
    const err = this.snaps.at(-1).k + this.age - this.delay - this.now;
    this.now += Math.abs(err) > 12 ? err : err * Math.min(1, dt * 3);
  }

  pair() {
    const s = this.snaps;
    let i = s.length - 1;
    while (i > 0 && s[i - 1].k > this.now) i--;
    const b = s[i], a = s[Math.max(0, i - 1)];
    return [a, b, b.k === a.k ? 1 : clamp((this.now - a.k) / (b.k - a.k), 0, 1)];
  }

  /** Calls fn(id, kind, x, z, yaw, st, health from 0 to 1) for each unit. */
  units(fn) {
    if (!this.snaps.length) return;
    const [a, b, t] = this.pair();
    for (const [id, q] of b.units) {
      const p = a.units.get(id) || q;
      fn(id, q[1], lerp(p[2], q[2], t), lerp(p[3], q[3], t), p[4] + angleDiff(p[4], q[4]) * t, t < 0.5 ? p[5] : q[5], q[6] / 20);
    }
  }

  /** Calls fn(row, x, z, yaw) for each warden. */
  wardens(fn) {
    if (!this.snaps.length) return;
    const [a, b, t] = this.pair();
    for (const [id, q] of b.wardens) {
      const p = a.wardens.get(id) || q, jump = Math.hypot(p[3] - q[3], p[4] - q[4]) > 4;
      fn(q, jump ? q[3] : lerp(p[3], q[3], t), jump ? q[4] : lerp(p[4], q[4], t), p[5] + angleDiff(p[5], q[5]) * t);
    }
  }
}

export class Predictor {
  constructor() {
    this.seq = 0;
    this.body = null;
    this.prev = newBody();
    this.pending = [];
    this.off = [0, 0]; // correction still being blended away
  }

  /** Take the host's word, then replay what it has not seen yet. */
  accept(me) {
    const old = this.body, body = {};
    BODY_KEYS.forEach((k, i) => { body[k] = me.body[i]; });
    this.pending = this.pending.filter((q) => q.s > me.ack);
    for (const q of this.pending) stepBody(body, q.cmd);
    this.body = body;
    const e = old ? [old.x - body.x, old.z - body.z] : [9, 9];
    if (Math.hypot(...e) > 3) { this.prev = { ...body }; this.off = [0, 0]; }
    else { this.off[0] += e[0]; this.off[1] += e[1]; this.prev.x -= e[0]; this.prev.z -= e[1]; }
  }

  step(cmd) {
    const s = ++this.seq;
    this.prev = { ...this.body };
    const dashed = stepBody(this.body, cmd);
    this.pending.push({ s, cmd });
    if (this.pending.length > 60) this.pending.shift();
    return { s, dashed };
  }

  shown(alpha, dt) {
    const k = Math.exp(-dt * 12);
    this.off = this.off.map((v) => v * k);
    const { prev: a, body: b, off } = this;
    return { x: lerp(a.x, b.x, alpha) + off[0], z: lerp(a.z, b.z, alpha) + off[1], dash: b.dash > 0, pace: Math.hypot(b.vx, b.vz) };
  }
}
