// Keyboard and mouse, two thumbs, or a gamepad. All produce the same command.
import { drawn } from '../shared/config.js';
import { clamp } from '../shared/math.js';

const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'dash', ShiftLeft: 'dash', KeyF: 'toll', KeyE: 'toll', KeyQ: 'order', Digit1: 'w0', Digit2: 'w1', Digit3: 'w2', Digit4: 'w3', KeyV: 'w3', KeyR: 'swap',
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
    this.weapon = 0;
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
      if (e.button === 2) this.once.toll = true;
      if (e.button === 1) { e.preventDefault(); this.once.order = true; }
    });
    addEventListener('mousemove', (e) => { if (this.touch) return; this.mouse.x = e.clientX; this.mouse.y = e.clientY; if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.pad = false; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.down = false; });
    canvas.addEventListener('wheel', (e) => { if (this.active) this.once[e.deltaY > 0 ? 'swap' : 'back'] = true; }, { passive: true });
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
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.active) this.once[b.dataset.do] = true; });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  gamepad() {
    let p = null;
    try { p = [...navigator.getGamepads()].find((g) => g?.connected && g.mapping === 'standard'); } catch { /* not allowed here */ }
    if (!p) return null;
    const dead = (x, y) => { const d = Math.hypot(x, y); return d < 0.22 ? { x: 0, y: 0 } : { x: x / Math.max(1, d), y: y / Math.max(1, d) }; };
    const map = { 0: 'dash', 4: 'dash', 5: 'toll', 2: 'toll', 3: 'order', 1: 'swap', 9: 'pause' };
    for (const [i, k] of Object.entries(map)) {
      const on = p.buttons[i]?.pressed;
      if (on && !this.buttons[i]) { this.pad = true; if (k === 'pause') this.onPause(); else this.once[k] = true; }
      this.buttons[i] = on;
    }
    const move = dead(p.axes[0], p.axes[1]), aim = dead(p.axes[2], p.axes[3]);
    if (move.x || move.y || aim.x || aim.y) this.pad = true;
    return { move, aim, fire: p.buttons[7]?.pressed || p.buttons[6]?.pressed };
  }

  /**
   * One tick's command. toGround turns a place on the screen into one in the valley; me is where the
   * warden is; assist(yaw) bends a thumb's aim towards somebody close to it; ammo tells what can be drawn.
   */
  take({ me, toGround, assist, ammo }) {
    const h = this.held, o = this.once, pad = this.gamepad();
    let x = (h.right ? 1 : 0) - (h.left ? 1 : 0) + this.move.x, y = (h.down ? 1 : 0) - (h.up ? 1 : 0) + this.move.y;
    if (pad && this.pad) { x += pad.move.x; y += pad.move.y; }
    const walking = Math.hypot(x, y) > 0.18, m = walking ? Math.atan2(y, x) : null;
    let fire = false, d = 11;
    const stick = this.pad && pad ? pad.aim : this.touch ? this.aim : null;
    if (stick) {
      const pull = Math.hypot(stick.x, stick.y);
      if (pull > 0.25) { this.yaw = assist(Math.atan2(stick.y, stick.x)); fire = pull > (this.touch ? 0.45 : 0.3) && (this.touch || this.pad); }
      else if (walking) this.yaw = m;
      if (this.pad && pad?.fire) { fire = true; if (pull <= 0.25) this.yaw = assist(this.yaw); }
    } else {
      const g = toGround(this.mouse.x, this.mouse.y);
      if (g) { this.yaw = Math.atan2(g.z - me.z, g.x - me.x); d = Math.hypot(g.x - me.x, g.z - me.z); }
      fire = this.mouse.down;
    }
    const has = (w) => ammo[w] > 0, all = ammo.length;
    for (let w = 0; w < all; w++) if (o[`w${w}`] && has(w)) this.weapon = w;
    if (o.swap || o.back) { const s = o.back ? all - 1 : 1; let w = (this.weapon + s) % all; for (let i = 0; i < all && !has(w); i++) w = (w + s) % all; this.weapon = w; }
    this.weapon = drawn(ammo, this.weapon);
    const cmd = { m, y: this.yaw, d, w: this.weapon, f: fire, j: !!o.dash, t: !!o.toll, o: !!o.order };
    this.once = {};
    return cmd;
  }
}
