// Plays a warden, well enough for the scene behind the menu and to test that a run can be finished.
import * as C from './config.js';
import { SHIP, onDeck, reach, sees, spots } from './map.js';
import { Field } from './nav.js';
import { angleTo, dist } from './math.js';

const { isCast, NEST, S_ASLEEP, S_KNEEL } = C;

export class Autopilot {
  constructor(game, id) { this.g = game; this.id = id; this.wander = 0; this.nest = null; this.stuck = 0; this.last = { x: 0, z: 0 }; }

  goal() {
    const g = this.g, p = g.players.get(this.id);
    const down = [...g.players.values()].find((q) => q.state === 'down' && q !== p);
    if (down && dist(down.b, p.b) < 30) return { at: down.b, field: g.toWardens, stop: 0.8, direct: true };
    if (p.ammo[0] < 120) { // worth a detour
      const box = g.drops.filter((d) => d.what > C.FLASK && d.what <= C.LIGHT && p.ammo[d.what - 1] < C.WEAPONS[d.what - 1].max && dist(d, p.b) < 9 && sees(p.b, d)).sort((x, y) => dist(x, p.b) - dist(y, p.b))[0];
      if (box) return { at: box, field: g.toShip, stop: 0.6, direct: true };
    }
    if (g.stage === C.ESCAPE) return { at: SHIP, field: g.toShip, stop: 2.5 };
    if (g.stage !== C.CONQUEST) return null;
    const b = g.bells.find((q) => q.open === 2) || g.bells.find((q) => q.open === 1);
    if (!b) return null;
    if (b.i === 1 && b.open === 1) {
      const n = g.units.filter((u) => u.kind === NEST).sort((x, y) => dist(x, p.b) - dist(y, p.b))[0];
      if (n && this.nest?.id !== n.id) this.nest = { id: n.id, at: n, field: new Field().aim([n]) };
      if (n) return { at: n, field: this.nest.field, stop: 9 };
    }
    return { at: b, field: g.toBell[b.i], stop: b.open === 2 ? 2 : 4 };
  }

  command() {
    const g = this.g, p = g.players.get(this.id), b = p.b;
    const cmd = { m: null, y: p.yaw, f: false, j: false, t: false, o: false, d: 0, w: 0 };
    if (p.state === 'lost' || p.state === 'safe') return cmd;
    const foe = (u) => (isCast(u.kind) ? g.turned : true) && u.st !== S_KNEEL;
    const near = g.units.filter((u) => foe(u) && dist(u, b) < 17).sort((x, y) => dist(x, b) - dist(y, b));
    const target = near.find((u) => sees(b, u) && !(u.st === S_ASLEEP && dist(u, b) > 12));
    if (target) {
      cmd.y = angleTo(b, target);
      cmd.f = g.stage !== C.ORDER;
      if (p.ammo[1] > 0 && dist(target, b) < 6 && near.length > 2) cmd.w = 1;
      if (p.ammo[C.SABER] > 0 && dist(target, b) - target.r < 2.4) cmd.w = C.SABER;
      if (p.ammo[2] > 0 && near.length > 5 && dist(target, b) > 5) cmd.w = 2;
      cmd.w = C.drawn(p.ammo, cmd.w);
    }
    const close = near.filter((u) => dist(u, b) < 6);
    cmd.t = p.toll >= 100 && (close.length > 3 || (close.length > 1 && p.hp < 45));
    const goal = this.goal();
    let dx = 0, dz = 0;
    if (goal) {
      const d = dist(goal.at, b);
      if (d > goal.stop) {
        const way = goal.direct && sees(b, goal.at) ? [(goal.at.x - b.x) / d, (goal.at.z - b.z) / d] : goal.field.way(b.x, b.z);
        if (way) { dx += way[0]; dz += way[1]; }
      } else if (g.stage === C.CONQUEST && this.g.bells.some((q) => q.busy)) { this.wander += 0.02; dx += Math.cos(this.wander) * 0.7; dz += Math.sin(this.wander) * 0.7; }
    }
    // keep them off
    for (const u of close) {
      const d = dist(u, b), k = u.r > 0.7 ? 7 : 3.4;
      if (d < k) { dx += ((b.x - u.x) / d) * (k - d) * 0.5; dz += ((b.z - u.z) / d) * (k - d) * 0.5; }
    }
    for (const l of g.lobs) {
      const d = Math.hypot(b.x - l.x, b.z - l.z) || 0.1;
      if (l.foe && d < l.r + 1) { dx += ((b.x - l.x) / d) * 3; dz += ((b.z - l.z) / d) * 3; if (l.t < 0.3) cmd.j = true; }
    }
    for (const s of g.shots) {
      if (!s.foe) continue;
      const rx = b.x - s.x, rz = b.z - s.z, along = rx * s.dx + rz * s.dz, side = -rx * s.dz + rz * s.dx;
      if (along > 0 && along < 6 && Math.abs(side) < 0.9) { const k = side >= 0 ? 1.4 : -1.4; dx += -s.dz * k; dz += s.dx * k; if (along < 1.6 && p.hp < 70) cmd.j = true; }
    }
    const want = goal && dist(goal.at, b) > goal.stop + 1;
    this.stuck = want && dist(this.last, b) < 0.03 ? this.stuck + 1 : Math.max(0, this.stuck - 1);
    this.last = { x: b.x, z: b.z };
    if (this.stuck > 25) { dx = Math.cos(g.tick); dz = Math.sin(g.tick); if (this.stuck > 40) this.stuck = 0; }
    if (g.stage === C.ESCAPE && onDeck(b, -0.5) && Math.hypot(dx, dz) < 0.5) return cmd;
    if (Math.hypot(dx, dz) > 0.15) {
      cmd.m = Math.atan2(dz, dx);
      if (reach(b.x, b.z, Math.cos(cmd.m), Math.sin(cmd.m), 0.7, 0) < 0.6) cmd.m += 0.7;
    }
    if (!target && cmd.m !== null) cmd.y = cmd.m;
    return cmd;
  }
}
