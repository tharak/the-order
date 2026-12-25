// How a warden moves. The host runs this for everyone, and each browser for its own warden, ahead of the host's answer.
import * as C from './config.js';
import { slide } from './map.js';

export const BODY_KEYS = ['x', 'z', 'vx', 'vz', 'dash', 'pause', 'dx', 'dz', 'mode'];
export const newBody = (x = 0, z = 0) => ({ x, z, vx: 0, vz: 0, dash: 0, pause: 0, dx: 0, dz: 0, mode: C.UP });

/** One tick. cmd: m direction to walk or null, y aim, f firing, w weapon, j dash. Returns whether a dash began. */
export function stepBody(b, cmd) {
  b.pause = Math.max(0, b.pause - C.DT);
  if (b.mode === C.GONE) { b.vx = b.vz = 0; return false; }
  let dashed = false;
  if (cmd.j && b.mode === C.UP && b.pause <= 0) {
    const a = cmd.m ?? cmd.y;
    b.dx = Math.cos(a);
    b.dz = Math.sin(a);
    b.dash = C.DASH_TIME;
    b.pause = C.DASH_PAUSE;
    dashed = true;
  }
  if (b.dash > 0 && b.mode === C.UP) {
    b.dash = Math.max(0, b.dash - C.DT);
    b.vx = b.dx * C.DASH_SPEED;
    b.vz = b.dz * C.DASH_SPEED;
  } else {
    b.dash = 0;
    const top = b.mode === C.DOWN ? C.SPEED_DOWN : !cmd.f ? C.SPEED : cmd.w === C.SABER ? C.SPEED_SABER : C.SPEED_FIRING;
    const tx = cmd.m === null ? 0 : Math.cos(cmd.m) * top, tz = cmd.m === null ? 0 : Math.sin(cmd.m) * top;
    const ex = tx - b.vx, ez = tz - b.vz, e = Math.hypot(ex, ez), k = e > C.ACCEL * C.DT ? (C.ACCEL * C.DT) / e : 1;
    b.vx += ex * k;
    b.vz += ez * k;
  }
  b.x += b.vx * C.DT;
  b.z += b.vz * C.DT;
  slide(b, C.RADIUS);
  return dashed;
}
