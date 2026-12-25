import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../public/shared/config.js';
import { Autopilot } from '../public/shared/autopilot.js';
import { Game } from '../public/shared/game.js';
import { BELLS, LANDING_SPOT, PLAN, COLS, SHIP, onDeck, reach, spots } from '../public/shared/map.js';
import { Field, canStand, open } from '../public/shared/nav.js';
import { Room } from '../public/shared/room.js';

const still = { m: null, y: 0, f: false, j: false, t: false, o: false, d: 0, w: 0 };
const run = (g, seconds, each = () => {}) => { const seen = []; for (let i = 0; i < seconds * C.TICK_RATE; i++) { each(i); g.step(); seen.push(...g.events); g.events = []; } return seen; };
const empty = (more = {}) => { const g = new Game({ seed: 1, ...more }); g.units = []; const p = g.addPlayer('a', 'Ann'); g.units = []; return [g, p]; };
const escape = () => { const [g, p] = empty(); g.enter(C.ESCAPE); g.turned = true; p.toll = 0; return [g, p]; };

test('the map is whole and every place can be reached on foot', () => {
  for (const row of PLAN) assert.equal(row.length, COLS);
  const f = new Field().aim([LANDING_SPOT]);
  for (let i = 0; i < open.length; i++) assert.ok(!open[i] || f.d[i] >= 0, `square ${i} is cut off`);
  for (const l of 'NXP') assert.ok(spots(l).length >= 3);
  assert.ok(f.far(BELLS[2].x, BELLS[2].z + 4) > 150, 'the last bell is far from the ship');
});

test('walls stop walkers and shots, water only walkers', () => {
  const [g, p] = empty();
  run(g, 6, () => g.command('a', { ...still, m: Math.PI / 2 }));
  assert.ok(canStand(p.b.x, p.b.z), 'still on land');
  const house = spots('#')[0];
  assert.ok(reach(house.x - 12, house.z, 1, 0, 40) < 12);
  assert.ok(reach(LANDING_SPOT.x, LANDING_SPOT.z, 0, 1, 10) > 9.9);
});

test('bells: hold one, break the nests of the other, and only then the chapel opens', () => {
  const [g, p] = empty();
  g.enter(C.CONQUEST);
  const [hold, nests, choir] = g.bells;
  const stay = (b) => () => { p.b.x = b.x; p.b.z = b.z + 2; p.hp = C.HP; g.units = g.units.filter((u) => u.kind === C.NEST || u.kind === C.CANTOR || C.isCast(u.kind)); };
  for (const s of spots('N')) g.add(C.NEST, s.x, s.z);
  run(g, C.HOLD_TIME + 1, stay(hold));
  assert.equal(hold.open, 3);
  assert.equal(choir.open, 0);
  run(g, 1, stay(nests));
  assert.equal(nests.open, 1);
  for (const u of g.units.filter((v) => v.kind === C.NEST)) g.hurt(u, 9999, 'a');
  run(g, 2.5, stay(nests));
  assert.equal(nests.open, 3);
  assert.equal(choir.open, 1);
  run(g, 1, stay(choir));
  const boss = g.units.find((u) => u.kind === C.CANTOR);
  assert.ok(boss);
  g.hurt(boss, 9999, 'a');
  run(g, 2.5, stay(choir));
  assert.equal(g.stage, C.TRIUMPH);
  assert.ok(g.units.filter((u) => u.post).length >= 15, 'the posts are manned');
});

test('the ninth bell turns every soldier, wherever they were posted', () => {
  const g = new Game({ seed: 2, start: 'ninth' }), p = g.addPlayer('a', 'Ann');
  const seen = run(g, 5 + C.ORDER_TIME + 0.2);
  assert.equal(g.stage, C.ESCAPE);
  assert.ok(g.turned);
  assert.ok(seen.some((e) => e.e === 'ninth') && seen.some((e) => e.e === 'betrayed'));
  assert.ok(!g.units.some((u) => u.kind === C.UMBER), 'the captain broke away');
  assert.ok(g.units.filter((u) => u.post).length >= 10, 'garrisons wait on the way');
  const close = g.units.filter((u) => Math.hypot(u.x - p.b.x, u.z - p.b.z) < C.TOLL_RADIUS);
  assert.ok(close.every((u) => u.st === C.S_STUN), 'the bell gives a moment to run');
  assert.equal(p.hp, C.HP);
  assert.ok(g.drops.some((d) => d.what === C.RELIC));
  const stores = g.drops.filter((d) => d.what > C.FLASK && d.what <= C.LIGHT && onDeck(d));
  assert.ok(stores.length >= 4 && stores.every((d) => canStand(d.x, d.z)), 'there is ammo on the ship, within reach');
});

test('soldiers do not hurt their warden before the order, and do after it', () => {
  const [g, p] = empty();
  const u = g.add(C.RIFLE, p.b.x + 5, p.b.z - 1);
  run(g, 5);
  assert.equal(p.hp, C.HP);
  assert.equal(u.hp, u.max);
  g.enter(C.ESCAPE);
  g.turned = true;
  u.hunting = true;
  run(g, 6);
  assert.ok(p.hp < C.HP);
});

test('a dash passes through bolts', () => {
  const [g, p] = escape();
  g.shoot({ x: p.b.x + 3, z: p.b.z, a: Math.PI, speed: 13, range: 10, dmg: 30, foe: true, by: null });
  run(g, 0.5, (i) => g.command('a', { ...still, m: 0, j: i === 3 }));
  assert.equal(p.hp, C.HP);
  g.shoot({ x: p.b.x + 3, z: p.b.z, a: Math.PI, speed: 13, range: 10, dmg: 30, foe: true, by: null });
  run(g, 0.5, () => g.command('a', still));
  assert.equal(p.hp, C.HP - 30);
});

test('a shield stops shots from the front only', () => {
  const [g, p] = escape();
  const u = g.add(C.BULWARK, p.b.x + 5, p.b.z);
  const shot = (a, x) => g.shoot({ x, z: u.z, a, speed: 36, range: 20, dmg: 40, foe: false, by: 'a' });
  u.st = C.S_RISE; u.t = 9; u.yaw = Math.PI;
  shot(0, u.x - 3);
  run(g, 0.3);
  assert.ok(u.max - u.hp < 6);
  shot(Math.PI, u.x + 3);
  run(g, 0.3);
  assert.ok(u.max - u.hp > 40);
});

test('the saber cuts what is in front, through shields, and every third swing all around', () => {
  const [g, p] = escape();
  const front = g.add(C.BULWARK, p.b.x + 2, p.b.z), behind = g.add(C.RIFLE, p.b.x - 2, p.b.z), far = g.add(C.RIFLE, p.b.x + 5, p.b.z);
  for (const u of [front, behind, far]) { u.st = C.S_RISE; u.t = 99; u.yaw = Math.PI; }
  const cuts = [];
  run(g, 0.45, () => { g.command('a', { ...still, f: true, w: C.SABER }); front.kx = 0; });
  assert.ok(front.max - front.hp >= C.WEAPONS[C.SABER].dmg, 'the shield does not help');
  assert.equal(behind.hp, behind.max);
  assert.equal(far.hp, far.max);
  cuts.push(...run(g, 0.9, () => g.command('a', { ...still, f: true, w: C.SABER })).filter((e) => e.e === 'slash').map((e) => e.n));
  assert.ok(cuts.includes(3));
  assert.ok(behind.hp < behind.max, 'the third swing goes round');
});

test('the saber burns bolts out of the air', () => {
  const [g, p] = escape();
  g.shoot({ x: p.b.x + 4, z: p.b.z, a: Math.PI, speed: 13, range: 10, dmg: 30, foe: true, by: null });
  const seen = run(g, 0.6, () => g.command('a', { ...still, f: true, w: C.SABER }));
  assert.equal(p.hp, C.HP);
  assert.ok(seen.some((e) => e.e === 'burn'));
});

test('the saber spares the Cast while they are loyal', () => {
  const [g, p] = empty(), u = g.add(C.RIFLE, p.b.x + 1.5, p.b.z);
  run(g, 1.5, () => g.command('a', { ...still, f: true, w: C.SABER }));
  assert.equal(u.hp, u.max);
});

test('every weapon runs dry, the next one is drawn, and the saber always finds a little light again', () => {
  const [g, p] = escape();
  p.b.mode = C.UP;
  for (let w = 0; w < C.WEAPONS.length; w++) {
    p.ammo = C.WEAPONS.map((_, i) => (i === w ? 2 : 0));
    p.weapon = w; p.cool = 0; p.glow = -9; // its light stays away for now
    const seen = run(g, 0.9 + C.WEAPONS[w].every, () => g.command('a', { ...still, f: true, w }));
    assert.equal(seen.filter((e) => e.e === 'shot' || e.e === 'slash').length, 2, `${C.WEAPONS[w].name} fires twice with two left`);
    assert.equal(p.ammo[w], 0);
  }
  p.ammo = [0, 4, 0, 0]; p.weapon = 0;
  g.command('a', { ...still, f: true, w: 1 });
  assert.equal(p.weapon, 1);
  p.ammo = [0, 0, 0, 0]; p.glow = 0;
  run(g, C.GLOW_EVERY * (C.GLOW_TO + 3), () => g.command('a', still));
  assert.deepEqual(p.ammo, [0, 0, 0, C.GLOW_TO]);
});

test('the dead leave ammo for what a warden is short of; full weapons leave it lying', () => {
  const [g, p] = escape(), got = [0, 0, 0, 0];
  for (let w = 0; w < 4; w++) {
    p.ammo = C.WEAPONS.map((q, i) => (i === w ? 0 : q.max));
    for (let i = 0; i < 40; i++) if (g.wanted(p) === w) got[w]++;
    assert.ok(got[w] > 30, `${C.WEAPONS[w].name}: ${got[w]} of 40`);
  }
  p.ammo = C.WEAPONS.map((q) => q.max);
  p.ammo[1] = 0;
  g.drops = [];
  g.drop(p.b.x, p.b.z, C.ROUNDS);
  g.drop(p.b.x, p.b.z, C.SHELLS);
  g.step();
  assert.deepEqual(g.drops.map((d) => d.what), [C.ROUNDS]);
  assert.equal(p.ammo[1], C.WEAPONS[1].box);
});

test('a warden picks the colour of their saber, and everyone sees it', () => {
  const room = new Room({ seed: 1 });
  let seen = null;
  room.join('a', 'Ann', () => {});
  room.join('b', 'Bea', (m) => { if (m.t === 'snap') seen = m; });
  room.receive('a', { t: 'cmd', s: 1, c: 0xff3355 });
  room.receive('a', { t: 'cmd', s: 2, c: 'url(x)' });
  for (let i = 0; i < 4; i++) room.tick();
  assert.equal(seen.wardens.find((w) => w[0] === 'a')[16], 0xff3355);
  assert.equal(seen.wardens.find((w) => w[0] === 'b')[16], C.TINT);
});

test('alone, the bell saves you once; the second time is the end', () => {
  const [g, p] = escape();
  p.last = 1;
  g.wound(p, 500);
  assert.equal(p.state, 'up');
  g.wound(p, 500);
  assert.equal(p.state, 'down');
  run(g, 3);
  assert.equal(p.state, 'lost');
  assert.equal(g.stage, C.OVER);
});

test('friends lift each other up, and the last one down ends the run', () => {
  const [g, p] = escape(), q = g.addPlayer('b', 'Bea');
  q.b.x = p.b.x + 1; q.b.z = p.b.z;
  g.wound(p, 500);
  assert.equal(p.state, 'down');
  run(g, C.REVIVE_TIME + 0.2);
  assert.equal(p.state, 'up');
  g.wound(p, 500);
  g.wound(q, 500);
  run(g, 3);
  assert.equal(g.stage, C.OVER);
});

test('during the conquest a fallen warden is carried back to the last bell', () => {
  const [g, p] = empty();
  g.enter(C.CONQUEST);
  p.b.x = 0; p.b.z = -4;
  g.wound(p, 500);
  run(g, C.CARRY_TIME + 0.3);
  assert.equal(p.state, 'up');
  assert.ok(Math.hypot(p.b.x - LANDING_SPOT.x, p.b.z - LANDING_SPOT.z) < 5);
});

test('whoever is aboard when the ship sails keeps their seals; whoever is not, does not', () => {
  const [g, p] = escape(), q = g.addPlayer('b', 'Bea');
  g.met = true;
  p.seals = 7;
  q.seals = 9;
  run(g, C.CASTOFF_TIME + 0.5, () => { p.b.x = SHIP.x - 2; p.b.z = SHIP.z; q.b.x = -30; q.b.z = 0; p.hp = q.hp = C.HP; g.units = []; });
  assert.equal(g.stage, C.OVER);
  assert.equal(p.state, 'safe');
  assert.equal(q.state, 'lost');
});

test('kills after the order pay seals, and flasks heal', () => {
  const [g, p] = escape(), u = g.add(C.BULWARK, p.b.x + 6, p.b.z);
  g.hurt(u, 999, 'a');
  assert.equal(p.seals, C.KINDS[C.BULWARK].seals);
  p.hp = 50;
  g.drops = [];
  g.drop(p.b.x, p.b.z, C.FLASK);
  g.step();
  assert.equal(p.hp, 85);
});

test('the captain kneels instead of dying, and holds the others back', () => {
  const [g, p] = escape(), u = g.add(C.UMBER, p.b.x + 5, p.b.z), v = g.add(C.RIFLE, p.b.x + 8, p.b.z);
  g.hurt(u, 99999, 'a');
  assert.equal(u.st, C.S_KNEEL);
  assert.equal(v.st, C.S_STUN);
  assert.equal(p.seals, C.KINDS[C.UMBER].seals);
});

test('whole runs come to an end, alone and together', () => {
  for (const [players, seed] of [[1, 1], [2, 2], [4, 3]]) {
    const g = new Game({ seed }), pilots = [];
    for (let i = 0; i < players; i++) { g.addPlayer(`p${i}`, `P${i}`); pilots.push(new Autopilot(g, `p${i}`)); }
    while (g.stage !== C.OVER && g.tick < C.TICK_RATE * 900) { for (const a of pilots) g.command(a.id, a.command()); g.step(); g.events = []; }
    assert.equal(g.stage, C.OVER, `${players} players, stage ${g.stage}`);
    assert.ok(g.turned);
    for (const u of g.units) assert.ok(Number.isFinite(u.x) && Number.isFinite(u.z));
  }
});
