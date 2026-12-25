import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../public/shared/config.js';
import { Room } from '../public/shared/room.js';
import { Predictor, Timeline } from '../public/src/world.js';

/** A warden on a delayed connection walks about and shoots at a soldier running past, aiming ahead of what is on the screen by as far as it runs while the bolt flies. */
function shootAcross(oneWay, jitter = 0) {
  const room = new Room({ seed: 2 }), toClient = [], toHost = [];
  let now = 0, k = 0;
  const wait = () => oneWay + (jitter ? (k++ * 7) % (jitter + 1) : 0);
  room.join('a', 'a', (m) => toClient.push({ at: now + wait(), m: structuredClone(m) }));
  const g = room.game, p = g.players.get('a');
  g.units = [];
  g.drops = [];
  g.enter(C.ESCAPE);
  g.turned = true;
  Object.assign(p.b, { x: 0, z: -4 });
  const u = g.add(C.RIFLE, 9, -8);
  g.think = () => {};
  const line = new Timeline(4), me = new Predictor();
  let snap = null, gap = 0, drift = 0, shots = 0, was = null;
  for (now = 1; now < 110; now++) {
    u.st = C.S_STAND; u.cool = 9; u.target = null;
    u.z = -8 + Math.abs(((now * 0.14) % 14) - 7); // back and forth, at a run
    while (toClient.length && toClient[0].at <= now) {
      const { m } = toClient.shift();
      if (m.t !== 'snap') continue;
      const before = me.body && { ...me.body };
      snap = m;
      line.push(m);
      me.accept(m.me);
      if (before && now > 30) drift = Math.max(drift, Math.hypot(before.x - me.body.x, before.z - me.body.z));
    }
    line.advance(C.DT);
    if (snap && me.body) {
      const cmd = { m: now % 40 < 20 ? 0 : Math.PI, y: 0, d: 0, w: 0, f: false, j: false, t: false, o: false };
      line.units((id, kind, x, z) => {
        const pace = was === null ? 0 : (z - was) / C.DT;
        was = z;
        if (now < 50) return;
        cmd.f = true;
        shots++;
        gap = Math.max(gap, Math.abs(z - u.z));
        const flight = Math.hypot(x - me.body.x, z - me.body.z) / C.WEAPONS[0].speed;
        cmd.y = Math.atan2(z + pace * flight - me.body.z, x - me.body.x);
      });
      const { s } = me.step(cmd);
      toHost.push({ at: now + wait(), m: { t: 'cmd', s, m: cmd.m, y: cmd.y, w: 0, f: +cmd.f, k: Math.round(line.now) } });
    }
    while (toHost.length && toHost[0].at <= now) room.receive('a', toHost.shift().m);
    room.tick();
    if (!g.units.includes(u)) break;
  }
  return { killed: !g.units.includes(u), gap, drift, shots };
}

test('shots at what the screen shows land despite the delay, and your own warden stays put', () => {
  // ticks are 33 ms: round trips of 0, 130, 200 and 130 to 200 ms
  for (const [oneWay, jitter] of [[0, 0], [2, 0], [3, 0], [2, 1]]) {
    const r = shootAcross(oneWay, jitter);
    assert.ok(r.gap > 0.5, `the target had moved on by ${r.gap.toFixed(2)}`);
    assert.ok(r.killed, `killed with ${oneWay} ticks each way`);
    assert.ok(r.drift < 0.05, `drift ${r.drift.toFixed(3)}`);
  }
});

test('a snapshot of a crowded fight stays small', () => {
  const room = new Room({ seed: 3, start: 'ninth' });
  let most = 0, sum = 0, n = 0;
  for (let i = 0; i < 4; i++) room.join(`p${i}`, `Warden ${i}`, (m) => { const l = JSON.stringify(m).length; most = Math.max(most, l); sum += l; n++; });
  for (let i = 0; i < 30 * 40; i++) room.tick();
  assert.ok(most < 15000, `${most} bytes at most`); // PeerJS cannot send more than 16 kB of JSON at once
  assert.ok(sum / n < 5000, `${Math.round(sum / n)} bytes on average`);
});
