// Keyboard and mouse, two thumbs, or a gamepad. All produce the same command.
import { PULL, PUSH, THROW } from '../shared/config.js';
import { clamp } from '../shared/math.js';

const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'dash', ShiftLeft: 'dash', KeyQ: 'pull', KeyE: 'push', KeyR: 'throw', KeyF: 'toll', KeyC: 'order', KeyG: 'order',
};

export class Input {
  constructor(canvas, { onPause, onMute }) {
    this.active = false;
    this.held = {};
    this.once = {};
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };
    this.move = { x: 0, y: 0 };
    this.aim = { x: 0, y: 0 };
    this.yaw = 0;
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.pad = false; // a gamepad was used last
    this.buttons = {};
    this.onPause = onPause;

    addEventListener('keydown', (e) => {
      const typing = /^(INPUT|SELECT)$/.test(e.target.tagName);
      if (e.code === 'KeyM' && !typing) onMute();
      if (!this.active || typing) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { onPause(); return; }
      const k = KEYS[e.code];
      if (!k) return;
      e.preventDefault();
      this.pad = false;
      if (!e.repeat) { this.held[k] = true; this.once[k] = true; }
    });
    addEventListener('keyup', (e) => { if (KEYS[e.code]) this.held[KEYS[e.code]] = false; });
    addEventListener('blur', () => { this.held = {}; this.mouse.down = false; if (this.active) onPause(true); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active || this.touch) return;
      this.pad = false;
      if (e.button === 0) this.mouse.down = true;
      if (e.button === 2) this.once.throw = true;
      if (e.button === 1) { e.preventDefault(); this.once.order = true; }
    });
    addEventListener('mousemove', (e) => { if (this.touch) return; this.mouse.x = e.clientX; this.mouse.y = e.clientY; if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.pad = false; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.down = false; });
    this.thumbs(canvas);
  }

  start() { this.active = true; this.held = {}; this.once = {}; this.mouse.down = false; }
  stop() { this.active = false; this.held = {}; this.once = {}; this.mouse.down = false; this.move = { x: 0, y: 0 }; this.aim = { x: 0, y: 0 }; }

  /** Each half of the screen is a stick; it appears where the thumb lands. */
  thumbs(canvas) {
    const make = (id, side) => ({ el: document.getElementById(id), side, id: null, x: 0, y: 0 });
    const sticks = [make('stickL', 'move'), make('stickR', 'aim')], R = 56;
    const show = (s) => { s.el.firstElementChild.style.transform = `translate(${this[s.side].x * R * 0.8}px, ${this[s.side].y * R * 0.8}px)`; };
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || e.pointerType === 'mouse') return;
      this.pad = false;
      const s = sticks[e.clientX < innerWidth / 2 ? 0 : 1];
      if (s.id !== null) return;
      s.id = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      s.x = clamp(e.clientX, R + 8, innerWidth - R - 8);
      s.y = clamp(e.clientY, R + 8, innerHeight - R - 8);
      Object.assign(s.el.style, { left: `${s.x}px`, top: `${s.y}px`, bottom: 'auto', right: 'auto' });
      s.el.classList.add('on');
    });
    canvas.addEventListener('pointermove', (e) => {
      const s = sticks.find((q) => q.id === e.pointerId);
      if (!s) return;
      let x = (e.clientX - s.x) / R, y = (e.clientY - s.y) / R;
      const d = Math.hypot(x, y);
      if (d > 1) {
        x /= d; y /= d;
        if (d > 1.5) { s.x = e.clientX - x * R * 1.5; s.y = e.clientY - y * R * 1.5; Object.assign(s.el.style, { left: `${s.x}px`, top: `${s.y}px` }); }
      }
      this[s.side] = { x, y };
      show(s);
    });
    const up = (e) => {
      const s = sticks.find((q) => q.id === e.pointerId);
      if (!s) return;
      s.id = null;
      this[s.side] = { x: 0, y: 0 };
      show(s);
      s.el.classList.remove('on');
      s.el.removeAttribute('style');
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    for (const b of document.querySelectorAll('#bar [data-do]')) {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.active) this.once[b.dataset.do] = this.held[b.dataset.do] = true; });
      for (const end of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(end, () => { this.held[b.dataset.do] = false; });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  gamepad() {
    let p = null;
    try { p = [...navigator.getGamepads()].find((g) => g?.connected && g.mapping === 'standard'); } catch { /* not allowed here */ }
    if (!p) return null;
    const dead = (x, y) => { const d = Math.hypot(x, y); return d < 0.22 ? { x: 0, y: 0 } : { x: x / Math.max(1, d), y: y / Math.max(1, d) }; };
    const map = { 0: 'dash', 6: 'pull', 4: 'push', 5: 'throw', 2: 'toll', 3: 'order', 9: 'pause' };
    for (const [i, k] of Object.entries(map)) {
      const on = p.buttons[i]?.pressed;
      if (on && !this.buttons[i]) { this.pad = true; if (k === 'pause') this.onPause(); else this.once[k] = true; }
      this.buttons[i] = on;
    }
    const move = dead(p.axes[0], p.axes[1]), aim = dead(p.axes[2], p.axes[3]);
    if (move.x || move.y || aim.x || aim.y) this.pad = true;
    return { move, aim, cut: p.buttons[7]?.pressed };
  }

  /**
   * One tick's command. toGround turns a place on the screen into one in the valley; me is where the
   * warden is; assist(yaw) bends a thumb's aim towards somebody close to it; nearest(far) is the way to
   * the closest foe within that many metres, or null.
   */
  take({ me, toGround, assist, nearest }) {
    const h = this.held, o = this.once, pad = this.gamepad();
    let x = (h.right ? 1 : 0) - (h.left ? 1 : 0) + this.move.x, y = (h.down ? 1 : 0) - (h.up ? 1 : 0) + this.move.y;
    if (pad && this.pad) { x += pad.move.x; y += pad.move.y; }
    const walking = Math.hypot(x, y) > 0.18, m = walking ? Math.atan2(y, x) : null;
    let cut = false, d = 11;
    const stick = this.pad && pad ? pad.aim : this.touch ? this.aim : null;
    if (stick) {
      const pull = Math.hypot(stick.x, stick.y);
      if (pull > 0.25) { this.yaw = assist(Math.atan2(stick.y, stick.x)); cut = pull > (this.touch ? 0.45 : 0.3); }
      else if (walking) this.yaw = m;
      if (h.cut || o.cut || (this.pad && pad?.cut)) cut = true;
      // a thumb that presses a button does not aim: whatever it does goes to the closest foe
      if (pull <= 0.25) { const far = o.pull ? PULL.range : o.throw ? THROW.range : o.push ? PUSH.range : cut ? 5 : 0; if (far) this.yaw = nearest(far) ?? this.yaw; }
    } else {
      const g = toGround(this.mouse.x, this.mouse.y);
      if (g) { this.yaw = Math.atan2(g.z - me.z, g.x - me.x); d = Math.hypot(g.x - me.x, g.z - me.z); }
      cut = this.mouse.down;
    }
    const cmd = { m, y: this.yaw, d, f: cut, j: !!o.dash, t: !!o.toll, o: !!o.order, throw: !!o.throw, push: !!o.push, pull: !!o.pull };
    this.once = {};
    return cmd;
  }
}
