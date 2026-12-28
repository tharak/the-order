// One run with its wardens: takes commands in, sends snapshots out. The transport is whatever
// `send` function a player joined with: a direct connection, a WebSocket, or a plain callback.
import * as C from './config.js';
import { Game } from './game.js';
import { BODY_KEYS } from './body.js';
import { dist } from './math.js';

const r2 = (v) => Math.round(v * 100) / 100;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export const cleanName = (s) =>
  String(s ?? '').replace(/[^\p{L}\p{M}\p{N}\p{P}\p{Zs}\p{S}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Warden';

export class Room {
  constructor({ start = 'landing', seed } = {}) {
    this.start = start;
    this.seed = seed;
    this.run = 1;
    this.game = new Game({ seed, start });
    this.clients = new Map();
  }

  get full() { return this.game.players.size >= C.MAX_PLAYERS; }

  join(id, name, send) {
    this.clients.set(id, { send, queue: [], budget: 6, ack: 0, events: [] });
    this.game.addPlayer(id, this.freeName(cleanName(name)));
    send({ t: 'hello', you: id });
  }

  freeName(name) {
    const taken = new Set([...this.game.players.values()].map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`;
  }

  leave(id) {
    this.clients.delete(id);
    this.game.removePlayer(id);
  }

  /** A new run with the same people. */
  again() {
    const names = [...this.game.players.values()].map((p) => [p.id, p.name]);
    const tick = this.game.tick;
    this.game = new Game({ start: this.start });
    this.game.tick = tick; // time never runs backwards for those who watch
    this.run++;
    for (const [id, name] of names) this.game.addPlayer(id, name);
    for (const c of this.clients.values()) { c.queue = []; c.events = []; }
  }

  /** A message from a player. Everything in it is untrusted. */
  receive(id, msg) {
    const c = this.clients.get(id);
    if (!c || !msg) return;
    if (msg.t === 'again' && this.game.stage === C.OVER && this.game.stageT > 2) { this.again(); return; }
    if (msg.t !== 'cmd' || !Number.isInteger(msg.s)) return;
    if (Number.isInteger(msg.c)) this.game.players.get(id).tint = msg.c & 0xffffff; // a new colour for the katana
    c.queue.push({
      s: msg.s,
      view: finite(msg.k) ? msg.k : this.game.tick,
      cmd: {
        m: finite(msg.m) ? msg.m : null,
        y: finite(msg.y) ? msg.y % (Math.PI * 2) : 0,
        d: finite(msg.d) ? msg.d : 0,
        f: msg.f === 1, j: msg.j === 1, t: msg.b === 1, o: msg.o === 1, throw: msg.h === 1, push: msg.p === 1, pull: msg.q === 1,
      },
    });
    if (c.queue.length > 12) { // too late to walk, but what was pressed still counts
      const { cmd } = c.queue.shift();
      for (const k of ['j', 't', 'o', 'throw', 'push', 'pull']) c.queue[0].cmd[k] ||= cmd[k];
    }
  }

  tick() {
    for (const [id, c] of this.clients) {
      // One command per tick on average. The budget lets a player whose packets
      // arrived late catch up, but nobody can move faster than time.
      c.budget = Math.min(6, c.budget + 1);
      for (let n = c.queue.length > 3 ? 2 : 1; n > 0 && c.queue.length && c.budget >= 1; n--) {
        const q = c.queue.shift();
        c.budget--;
        c.ack = q.s;
        this.game.command(id, q.cmd, Math.round(q.view));
      }
    }
    const g = this.game;
    g.step();
    for (const c of this.clients.values()) c.events.push(...g.events);
    g.events = [];
    if (g.tick % C.SNAPSHOT_EVERY === 0) this.broadcast();
  }

  broadcast() {
    const g = this.game;
    const units = g.units.map((u) => [u, [u.id, u.kind, r2(u.x), r2(u.z), r2(u.yaw % (Math.PI * 2)), u.st, Math.ceil((u.hp / u.max) * 20)]]);
    const wardens = [...g.players.values()].map((p) => [
      p.id, p.num, p.name, r2(p.b.x), r2(p.b.z), r2(p.yaw), p.state, Math.ceil(p.hp), +!!p.blade,
      p.hush, p.cast, p.seals, +p.firing, p.state === 'down' ? r2(p.revive / C.REVIVE_TIME) : 0, Math.ceil(p.downT), +(p.b.dash > 0), p.tint,
    ]);
    const orders = [...g.players.values()].filter((p) => p.order).map((p) => [p.num, r2(p.order.x), r2(p.order.z)]);
    const army = g.units.filter((u) => C.isCast(u.kind) && !u.post).length;
    const common = {
      t: 'snap', k: g.tick, run: this.run, stage: g.stage, time: r2(g.stageT), turned: g.turned, wardens, orders, army, tolls: g.tolls,
      bells: g.bells.map((b) => [b.open, r2(b.done), r2(b.ring), +b.busy, g.guards(b).length, +b.raided, r2(b.fall)]),
      posts: g.units.filter((u) => u.post).map((u) => [r2(u.post.x), r2(u.post.z)]),
      castoff: r2(g.castoff / C.CASTOFF_TIME), next: Math.ceil(C.TOLL_EVERY - g.tollT),
    };
    for (const [id, c] of this.clients) {
      const p = g.players.get(id);
      const eye = p.state === 'lost' || p.state === 'safe' ? (g.alive()[0] ?? p) : p;
      const close = (x, z) => Math.hypot(x - eye.b.x, z - eye.b.z) < C.SIGHT;
      c.send({
        ...common,
        units: units.filter(([u]) => u.kind === C.NEST || u.kind === C.CANTOR || u.kind === C.UMBER || dist(u, eye.b) < C.SIGHT).map((q) => q[1]),
        drops: g.drops.filter((d) => d.what >= C.CACHE || close(d.x, d.z)).map((d) => [d.id, r2(d.x), r2(d.z), d.what, +d.open]),
        ev: c.events.filter((e) => e.x === undefined || e.e === 'bell' || close(e.x, e.z)),
        me: {
          ack: c.ack, eye: eye.id, body: BODY_KEYS.map((k) => p.b[k]), state: p.state, hp: Math.ceil(p.hp), push: r2(p.push), pull: r2(p.pull), throw: p.blade ? C.THROW.pause : r2(p.throw),
          toll: Math.floor(p.toll), last: p.last, order: !!p.order, post: !p.order && !!g.postAt(p.b),
        },
      });
      c.events = [];
    }
  }
}
