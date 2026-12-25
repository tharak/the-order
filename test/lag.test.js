import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../public/shared/config.js';
import { Room } from '../public/shared/room.js';
import { Predictor, Timeline } from '../public/src/world.js';

/** A warden on a delayed connection walks about and cuts at a soldier running past whenever the screen shows them just within reach. */
function cutAtScreen(oneWay, jitter = 0) {
  const room = new Room({ seed: 2 }), toClient = [], toHost = [];
  let now = 0, n = 0;
  const wait = () => oneWay + (jitter ? (n++ * 7) % (jitter + 1) : 0);
  room.join('a', 'a', (m) => toClient.push({ at: now + wait(), m: structuredClone(m) }));
  const g = room.game, p = g.players.get('a');
  g.units = [];
  g.drops = [];
  g.enter(C.ESCAPE);
  g.turned = true;
  Object.assign(p.b, { x: 0, z: -4 });
  const u = g.add(C.UMBER, 3, -4);
  g.think = () => {};
  g.hunter = () => null;
  const line = new Timeline(4), me = new Predictor();
  let snap = null, gap = 0, drift = 0, cuts = 0, hits = 0, late = 0;
  const cut = g.cut.bind(g);
  g.cut = (...a) => { hits++; if (Math.hypot(u.x - p.b.x, u.z - p.b.z) - u.r > C.CUT.range) late++; u.hp = u.max; cut(...a); u.kx = u.kz = 0; };
  for (now = 1; now < 700; now++) {
    u.st = C.S_STAND; u.cool = 9; u.target = null;
    u.x = 1.2 + Math.abs(((now * 0.15) % 12) - 6); u.z = -4; // away and back, at a run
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
      const cmd = { m: now % 40 < 20 ? Math.PI / 2 : -Math.PI / 2, y: 0, d: 0, f: false, j: false, t: false, o: false };
      line.units((id, kind, x, z) => {
        const d = Math.hypot(x - me.body.x, z - me.body.z) - u.r;
        if (now < 50 || p.cool > 0 || d > C.CUT.range - 0.12 || d < C.CUT.range - 0.6) return;
        gap = Math.max(gap, Math.abs(x - u.x));
        cmd.f = true;
        cuts++;
        cmd.y = Math.atan2(z - me.body.z, x - me.body.x);
      });
      const { s } = me.step(cmd);
      toHost.push({ at: now + wait(), m: { t: 'cmd', s, m: cmd.m, y: cmd.y, f: +cmd.f, k: Math.round(line.now) } });
    }
    while (toHost.length && toHost[0].at <= now) room.receive('a', toHost.shift().m);
    room.tick();
  }
  return { cuts, hits, late, gap, drift };
}

test('cuts at what the screen shows land despite the delay, and your own warden stays put', () => {
  // ticks are 33 ms: round trips of 0, 130, 200 and 130 to 200 ms
  for (const [oneWay, jitter] of [[0, 0], [2, 0], [3, 0], [2, 1]]) {
    const r = cutAtScreen(oneWay, jitter), all = JSON.stringify(r);
    assert.ok(r.gap > 0.5, `the target had moved on: ${all}`);
    assert.ok(r.hits > 10 && r.late > 3, `cuts landed though the target was out of reach by then: ${all}`);
    assert.ok(r.drift < 0.05, `drift: ${all}`);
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
