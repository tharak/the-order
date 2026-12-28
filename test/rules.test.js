import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../public/shared/config.js';
import { Autopilot } from '../public/shared/autopilot.js';
import { Game } from '../public/shared/game.js';
import { BELLS, LANDING_SPOT, PLAN, COLS, SHIP, onDeck, reach, spots } from '../public/shared/map.js';
import { Field, canStand, open } from '../public/shared/nav.js';
import { Room } from '../public/shared/room.js';

const still = { m: null, y: 0, f: false, j: false, t: false, o: false, d: 0, throw: false, push: false, pull: false };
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
  assert.ok(g.guards(hold).length && g.guards(nests).length, 'somebody holds the bells');
  assert.ok(g.units.filter((u) => u.post && u.bell === undefined).length >= 9, 'and there are pickets on the roads');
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
  const stores = g.drops.filter((d) => d.what === C.FLASK && onDeck(d));
  assert.ok(stores.length >= 2 && stores.every((d) => canStand(d.x, d.z)), 'there are flasks on the ship, within reach');
});

/** The harbour bell has been rung, and its warden stands beside it with five soldiers. */
const held = () => {
  const [g, p] = empty(), b = g.bells[0];
  g.enter(C.CONQUEST);
  g.ring(b);
  p.b.x = b.x; p.b.z = b.z + 3;
  for (let i = 0; i < 5; i++) g.recruit(p.b, i);
  return [g, p, b];
};

test('beside a rung bell the flag posts one soldier at a time, and calls them back', () => {
  const [g, p, b] = held(), army = () => g.units.filter((u) => C.isCast(u.kind) && !u.post).length;
  assert.equal(g.guards(b).length, C.POST_START);
  const before = army();
  g.command('a', { ...still, y: 0, d: 6, o: true });
  assert.equal(g.guards(b).length, C.POST_START + 1);
  assert.equal(army(), before - 1);
  assert.equal(p.order, null, 'the others stay with the warden');
  g.command('a', { ...still, y: 0, d: 6, o: true });
  assert.equal(g.guards(b).length, C.POST_START, 'the same place again calls them back');
  for (let i = 0; i < 12; i++) { g.recruit(p.b, i); g.command('a', { ...still, y: i * 0.5, d: 6 + (i % 2) * 3, o: true }); }
  assert.ok(g.guards(b).length <= C.POST_MOST);
});

test('a bell that nobody defends falls to the Hush and has to be rung again', () => {
  const [g, p, b] = held();
  g.units = [];
  p.b.x = LANDING_SPOT.x; p.b.z = LANDING_SPOT.z;
  b.raidT = 1;
  const seen = run(g, 40, () => { p.hp = C.HP; g.musterT = 0; });
  assert.ok(seen.some((e) => e.e === 'raid') && seen.some((e) => e.e === 'fell'));
  assert.equal(b.open, 2);
  assert.equal(g.bells[2].open, 0, 'the chapel is shut');
  p.b.x = b.x; p.b.z = b.z + 2;
  run(g, 2, () => { p.hp = C.HP; });
  assert.equal(b.open, 3);
});

test('a strong post holds its bell alone, and stands in the way later', () => {
  const [g, p, b] = held();
  g.units = [];
  g.garrison(b, C.POST_MOST);
  p.b.x = LANDING_SPOT.x; p.b.z = LANDING_SPOT.z;
  b.raidT = 1;
  run(g, 40, () => { p.hp = C.HP; g.musterT = 0; });
  assert.equal(b.open, 3);
  const n = g.guards(b).length;
  assert.ok(n > 0);
  g.betray();
  assert.equal(g.guards(b).length, n);
  assert.ok(g.guards(b).every((u) => !u.hunting), 'they wait at their post');
});

test('once the Cantor has come no bell falls, and a raid is over with its last raider', () => {
  const [g, p, b] = held(), [, nests, choir] = g.bells, raiders = () => g.units.filter((u) => u.raid === b.i);
  g.units = [];
  p.b.x = LANDING_SPOT.x; p.b.z = LANDING_SPOT.z;
  b.raidT = 1;
  run(g, 1.5, () => { p.hp = C.HP; g.musterT = 0; });
  assert.ok(b.raided && raiders().length);
  Object.assign(nests, { open: 3, raidT: 1.5 });
  const seen = run(g, 40, () => { p.b.x = choir.x; p.b.z = choir.z + 2; p.hp = C.HP; g.musterT = 0; g.units = g.units.filter((u) => u.kind === C.CANTOR || u.raid === b.i); for (const u of raiders()) Object.assign(u, { x: b.x + 1, z: b.z }); });
  assert.ok(choir.met);
  assert.ok(b.raided && b.open === 3 && b.fall === 0, 'they stand at the bell, and it is still yours');
  assert.ok(!seen.some((e) => e.e === 'raid'), 'and no others come');
  g.units = g.units.filter((u) => u.raid !== b.i);
  run(g, 0.1);
  assert.equal(b.raided, false);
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

const dummy = (g, kind, x, z, yaw = Math.PI) => g.add(kind, x, z, { st: C.S_RISE, t: 99, yaw }); // stands there and does nothing

test('the katana cuts what is in front, and every third swing all around, for as long as one likes', () => {
  const [g, p] = escape(), swing = { ...still, f: true };
  const front = dummy(g, C.UMBER, p.b.x + 2, p.b.z), behind = dummy(g, C.RIFLE, p.b.x - 2, p.b.z), far = dummy(g, C.RIFLE, p.b.x + 5, p.b.z);
  g.command('a', swing);
  assert.equal(front.max - front.hp, C.CUT.dmg);
  assert.equal(behind.hp, behind.max);
  assert.equal(far.hp, far.max);
  const cuts = run(g, C.CUT.every * 2 + 0.1, () => g.command('a', swing)).filter((e) => e.e === 'slash').map((e) => e.n);
  assert.ok(cuts.includes(3));
  assert.ok(behind.hp < behind.max, 'the third swing goes round');
  const more = run(g, 60, () => { g.command('a', swing); front.hp = front.max; p.hp = C.HP; }).filter((e) => e.e === 'slash').length;
  assert.ok(more > 60 / C.CUT.every * 0.85, `${more} cuts in a minute`);
});

test('the katana cuts bolts out of the air', () => {
  const [g, p] = escape();
  g.shoot({ x: p.b.x + 4, z: p.b.z, a: Math.PI, speed: 13, range: 10, dmg: 30, foe: true, by: null });
  const seen = run(g, 0.6, () => g.command('a', { ...still, f: true }));
  assert.equal(p.hp, C.HP);
  assert.ok(seen.some((e) => e.e === 'burn'));
});

test('a shield stops a cut from the front, but not from behind or on the ground', () => {
  const [g, p] = escape(), u = dummy(g, C.BULWARK, p.b.x + 2, p.b.z);
  const cut = () => { const was = u.hp; p.cool = p.comboT = 0; g.command('a', { ...still, f: true }); return was - u.hp; };
  assert.equal(cut(), C.CUT.dmg * C.SHIELDED);
  u.yaw = 0;
  assert.equal(cut(), C.CUT.dmg);
  u.yaw = Math.PI; u.st = C.S_FALLEN;
  assert.equal(cut(), C.CUT.dmg);
});

test('a thrown katana hits on the way out and on the way back, and only then can cut again', () => {
  const [g, p] = escape(), one = dummy(g, C.UMBER, p.b.x + 4, p.b.z), two = dummy(g, C.UMBER, p.b.x + 8, p.b.z);
  g.command('a', { ...still, throw: true });
  assert.ok(p.blade);
  let far = 0;
  const seen = run(g, 0.5, () => { g.command('a', { ...still, f: true }); far = Math.max(far, p.blade.x - p.b.x); });
  assert.ok(!seen.some((e) => e.e === 'slash'), 'no cut with an empty hand');
  run(g, 1.5, () => g.command('a', still));
  assert.ok(far > 9);
  assert.equal(p.blade, null);
  assert.equal(one.max - one.hp, C.THROW.dmg * 2);
  assert.equal(two.max - two.hp, C.THROW.dmg * 2);
  assert.ok(run(g, 0.5, () => g.command('a', { ...still, f: true })).some((e) => e.e === 'slash'));
});

test('push throws those in front away, pull brings them close; both fall, and have to get up before they attack', () => {
  for (const [spell, from, there] of [['push', 3, (d) => d > 7], ['pull', 10, (d) => d < 2.6]]) {
    const [g, p] = escape();
    Object.assign(p.b, { x: BELLS[0].x - 6, z: BELLS[0].z + 5 }); // an open square
    const u = g.add(C.BULWARK, p.b.x + from, p.b.z, { hunting: true }), side = dummy(g, C.RIFLE, p.b.x, p.b.z + 4);
    const states = new Set();
    let down = 0, hit = false;
    g.command('a', { ...still, [spell]: true });
    assert.equal(u.st, C.S_FLUNG);
    assert.equal(side.st, C.S_RISE, 'not those beside');
    run(g, 0.6, () => { g.command('a', still); states.add(u.st); });
    assert.ok(there(Math.hypot(u.x - p.b.x, u.z - p.b.z)), `${spell}: ${Math.hypot(u.x - p.b.x, u.z - p.b.z).toFixed(1)} m away`);
    run(g, 5, () => { g.command('a', still); states.add(u.st); if (u.st === C.S_FALLEN || u.st === C.S_GETUP) { down++; hit ||= p.hp < C.HP; } });
    assert.ok(states.has(C.S_FALLEN) && states.has(C.S_GETUP));
    assert.ok(down * C.DT > 1.2, 'takes its time');
    assert.ok(!hit, 'does nothing until it stands');
    assert.ok(![C.S_FLUNG, C.S_FALLEN, C.S_GETUP].includes(u.st), 'and does stand up');
    assert.ok(p[spell] < C[spell.toUpperCase()].pause);
    g.command('a', { ...still, [spell]: true });
  }
});

test('whoever is pushed into a wall is hurt by it; the big ones only stagger', () => {
  const [g, p] = escape(), wall = spots('#').find((s) => reach(s.x - 2.6, s.z, -1, 0, 8) > 7.9 && canStand(s.x - 3, s.z));
  Object.assign(p.b, { x: wall.x - 6, z: wall.z });
  const u = dummy(g, C.BULWARK, wall.x - 3.2, wall.z);
  g.command('a', { ...still, push: true });
  const seen = run(g, 0.6, () => g.command('a', still));
  assert.ok(seen.some((e) => e.e === 'fall' && e.s === 1));
  assert.equal(u.max - u.hp, C.PUSH.dmg + C.SLAM_DMG);
  const [h, q] = escape(), boss = dummy(h, C.UMBER, q.b.x + 3, q.b.z);
  h.command('a', { ...still, push: true });
  assert.equal(boss.st, C.S_STUN);
});

test('a dash cuts everyone it goes through, once', () => {
  const [g, p] = escape(), on = dummy(g, C.UMBER, p.b.x + 2, p.b.z), off = dummy(g, C.RIFLE, p.b.x + 2, p.b.z + 3);
  run(g, 0.5, (i) => g.command('a', { ...still, m: 0, j: i === 0 }));
  assert.equal(on.max - on.hp, C.DASH_DMG);
  assert.equal(off.hp, off.max);
  assert.ok(p.b.x > on.x, 'and comes out behind them');
});

test('nothing a warden does hurts the Cast while they are loyal', () => {
  const [g, p] = empty(), u = g.add(C.RIFLE, p.b.x + 2, p.b.z);
  for (const what of ['f', 'throw', 'push', 'pull', 'j']) run(g, 1.5, () => g.command('a', { ...still, y: Math.atan2(u.z - p.b.z, u.x - p.b.x), [what]: true }));
  assert.equal(u.hp, u.max);
  assert.ok(u.st < C.S_FLUNG);
});

test('a warden picks the colour of their katana, and everyone sees it', () => {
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

test('a key press survives a connection that stalls', () => {
  const room = new Room({ seed: 1, start: 'ninth' });
  room.join('a', 'Ann', () => {});
  const p = room.game.players.get('a');
  for (let s = 1; s <= 30; s++) room.receive('a', { t: 'cmd', s, m: null, y: 0, d: 0, p: +(s === 2) }); // all at once
  for (let i = 0; i < 4; i++) room.tick();
  assert.ok(p.push > 0);
});
