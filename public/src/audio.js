// Every sound is synthesised, the drums included; there are no audio files to load.
const BELL = [[0.5, 0.5, 1], [1, 1, 0.8], [1.19, 0.55, 0.6], [1.5, 0.3, 0.5], [2, 0.5, 0.42], [2.52, 0.24, 0.3], [2.98, 0.18, 0.22], [4.1, 0.1, 0.14]]; // partials: pitch, loudness, how long it rings

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.ear = { x: 0, z: 0 }; this.beat = 0; this.next = 0; this.mood = 'march'; this.heat = 0; this.last = {}; }

  /** Browsers allow sound only after a click or key press. */
  wake() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      const c = this.ctx = new Ctx();
      this.out = c.createGain();
      this.out.gain.value = this.muted ? 0 : 0.75;
      const squash = c.createDynamicsCompressor();
      this.out.connect(squash).connect(c.destination);
      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      // a hall for the bells
      const hall = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const h = hall.getChannelData(ch); for (let i = 0; i < h.length; i++) h[i] = (Math.random() * 2 - 1) * (1 - i / h.length) ** 2.6; }
      this.hall = c.createConvolver();
      this.hall.buffer = hall;
      const wet = c.createGain();
      wet.gain.value = 0.5;
      this.hall.connect(wet).connect(this.out);
      // wind and a low drone under everything
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = n; s.loop = true; f.type = 'bandpass'; f.frequency.value = 320; f.Q.value = 0.6; g.gain.value = 0.05;
      s.connect(f).connect(g).connect(this.out); s.start();
      this.wind = f;
      this.drone = c.createGain();
      this.drone.gain.value = 0;
      const low = c.createBiquadFilter();
      low.type = 'lowpass'; low.frequency.value = 220;
      this.droneOsc = [55, 55.4, 82.5].map((hz) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.connect(low); o.start(); return o; });
      low.connect(this.drone).connect(this.out);
      this.next = c.currentTime + 0.1;
    } catch { this.ctx = null; }
  }

  toggle() {
    this.muted = !this.muted;
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  /** At most one of these per so many seconds, so that a volley is not a wall of noise. */
  rare(key, gap) { const t = this.ctx?.currentTime ?? 0; if (t - (this.last[key] ?? -9) < gap) return false; this.last[key] = t; return true; }

  at(pos, reach = 14) {
    const g = this.ctx.createGain();
    if (!pos) { g.connect(this.out); return g; }
    const dx = pos.x - this.ear.x, dz = pos.z - this.ear.z, d = Math.hypot(dx, dz), v = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    v.gain.value = 1 / (1 + (d / reach) ** 2 * 2.4);
    p.pan.value = Math.max(-0.8, Math.min(0.8, dx / 22));
    g.connect(v).connect(p).connect(this.out);
    return g;
  }

  env(g, peak, attack, decay, t) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  tone(type, f0, f1, time, peak, pos, when = 0, to = null) {
    if (!this.ctx) return;
    const t = Math.max(this.ctx.currentTime, when || 0), o = this.ctx.createOscillator(), g = to ? this.ctx.createGain() : this.at(pos);
    if (to) g.connect(to);
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + time);
    this.env(g, peak, 0.004, time, t);
    o.connect(g); o.start(t); o.stop(t + time + 0.05);
  }

  hiss(type, freq, time, peak, pos, when = 0, q = 0.8) {
    if (!this.ctx) return;
    const t = Math.max(this.ctx.currentTime, when || 0), s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.at(pos);
    s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    this.env(g, peak, 0.003, time, t);
    s.connect(f).connect(g); s.start(t, Math.random()); s.stop(t + time + 0.05);
  }

  bell(hz, peak, long, pos = null, sour = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, g = this.at(pos, 60);
    g.connect(this.hall);
    BELL.forEach(([p, loud, ring], i) => {
      const o = this.ctx.createOscillator(), e = this.ctx.createGain();
      o.frequency.value = hz * p * (1 + (i % 2 ? sour : -sour) * 0.02) * (1 + (Math.random() - 0.5) * 0.002);
      this.env(e, peak * loud * 0.4, 0.004, long * ring, t);
      o.connect(e).connect(g); o.start(t); o.stop(t + long * ring + 0.1);
    });
    this.hiss('bandpass', hz * 6, 0.05, peak * 0.4, pos);
  }

  ringBell(i, pos) { this.bell([196, 220, 261.6][i], 0.6, 7, pos); }
  ninth() { this.bell(103.8, 1.1, 11, null, 1); this.tone('sine', 52, 38, 3.5, 0.6); }
  gong(n) { this.bell(103.8, 0.5 + Math.min(0.3, n * 0.04), 6, null, 1); }
  toll(pos, mine) { this.bell(mine ? 392 : 440, 0.5, 2.6, pos); this.tone('sine', 120, 34, 0.6, 0.7, pos); }

  /** Air being parted, and a clear note, as if a glass had been struck. */
  slash(pos, mine, spin) {
    if (!mine && !this.rare('slash', 0.06)) return;
    const v = mine ? 1 : 0.55, t = this.ctx?.currentTime ?? 0;
    this.hiss('bandpass', spin ? 1100 : 1700, spin ? 0.26 : 0.14, 0.6 * v, pos, 0, 1.6);
    this.hiss('highpass', 5200, 0.07, 0.16 * v, pos, t + 0.03);
    const f = spin ? 1320 : 1760;
    [[1, 0.13], [2.76, 0.05], [5.4, 0.02]].forEach(([k, g]) => this.tone('sine', f * k, f * k * 0.995, spin ? 0.5 : 0.28, g * v, pos, t + 0.02));
  }

  /** The katana leaves the hand; it whirs until it is back. */
  hurl(pos, mine) { this.slash(pos, mine, true); }
  whir(pos) { this.hiss('bandpass', 1250, 0.09, 0.3, pos, 0, 2.4); }
  caught(pos, mine) { const v = mine ? 1 : 0.5; this.tone('sine', 1760, 1750, 0.22, 0.09 * v, pos); this.tone('triangle', 420, 260, 0.05, 0.3 * v, pos); }

  /** A blow of air, or one that is drawn in. */
  push(pos) { this.tone('sine', 150, 34, 0.4, 0.9, pos); this.hiss('lowpass', 900, 0.35, 0.75, pos); this.hiss('bandpass', 420, 0.5, 0.4, pos, 0, 1.4); }
  pull(pos) { this.tone('sine', 44, 190, 0.34, 0.6, pos); this.swell(700, 0.34, 0.6, pos); }
  swell(freq, time, peak, pos) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.at(pos);
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(freq * 0.4, t);
    f.frequency.exponentialRampToValueAtTime(freq * 2.2, t + time);
    this.env(g, peak, time, 0.07, t);
    s.connect(f).connect(g); s.start(t, Math.random()); s.stop(t + time + 0.15);
  }
  /** Somebody lands on the ground. */
  fall(pos, wall) {
    if (!this.rare('fall', 0.05)) return;
    this.tone('sine', 105, 42, 0.16, wall ? 0.8 : 0.5, pos);
    this.hiss('lowpass', wall ? 1500 : 600, wall ? 0.22 : 0.12, wall ? 0.7 : 0.4, pos);
  }

  volley(kind, pos) {
    if (!this.rare('volley', 0.045)) return;
    if (kind < 10) { this.tone('sawtooth', 210, 90, 0.7, 0.3, pos); this.hiss('bandpass', 900, 0.6, 0.3, pos); return; }
    this.tone('square', 820 + Math.random() * 120, 240, 0.11, 0.13, pos); this.hiss('highpass', 2600, 0.05, 0.2, pos);
  }

  boom(pos, spit) {
    if (spit) { this.hiss('lowpass', 900, 0.3, 0.5, pos); return; }
    this.hiss('lowpass', 700, 0.7, 1, pos); this.tone('sine', 110, 28, 0.6, 0.9, pos);
  }

  broke(cast, pos) {
    if (!this.rare(cast ? 'clay' : 'salt', 0.04)) return;
    if (cast) { for (let i = 0; i < 4; i++) this.tone('triangle', 900 + Math.random() * 1400, 500, 0.06 + Math.random() * 0.06, 0.16, pos, this.ctx ? this.ctx.currentTime + i * 0.03 : 0); this.hiss('bandpass', 2200, 0.16, 0.45, pos); }
    else { this.hiss('highpass', 1800, 0.25, 0.32, pos); this.tone('sine', 700, 180, 0.2, 0.14, pos); }
  }

  clink(pos) { if (this.rare('clink', 0.06)) this.tone('triangle', 2300, 1900, 0.12, 0.16, pos); }
  dash(pos) { this.hiss('bandpass', 750, 0.2, 0.35, pos); }
  hurt() { if (this.rare('hurt', 0.1)) { this.tone('sawtooth', 160, 70, 0.18, 0.4); this.hiss('lowpass', 900, 0.12, 0.5); } }
  down() { this.tone('sawtooth', 220, 55, 1, 0.35); }
  get(what) { const f = what === 0 ? 520 : what >= 1 ? 392 : 660; [1, 1.25, 1.5].forEach((k, i) => this.tone('triangle', f * k, f * k, 0.14, 0.2, null, this.ctx ? this.ctx.currentTime + i * 0.07 : 0)); }
  order() { this.tone('triangle', 330, 330, 0.12, 0.24); this.tone('triangle', 440, 440, 0.2, 0.24, null, this.ctx ? this.ctx.currentTime + 0.1 : 0); }
  silence() { this.tone('triangle', 330, 300, 0.12, 0.16); }
  roar(pos) { this.tone('sawtooth', 95, 48, 2.2, 0.55, pos); this.tone('sawtooth', 142, 70, 2, 0.35, pos); this.hiss('bandpass', 500, 2, 0.5, pos); }

  /** Drums, played a little ahead of time. mood: march, hush, still or flight; heat from 0 to 1. */
  music(mood, heat) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    this.heat += (heat - this.heat) * 0.02;
    if (mood !== this.mood) { this.mood = mood; this.beat = 0; this.next = t + 0.3; }
    const loud = { march: 0.035, still: 0.0001, flight: 0.075, off: 0.02 }[mood] ?? 0.03;
    this.drone.gain.setTargetAtTime(loud * (1 + this.heat), t, 0.8);
    this.droneOsc.forEach((o, i) => o.frequency.setTargetAtTime([55, 55.4, 82.5][i] * (mood === 'flight' ? 0.944 : 1), t, 0.5));
    if (this.next < t - 1) this.next = t + 0.05; // back from the background
    while (this.next < t + 0.15) {
      const b = this.beat++, at = this.next, h = this.heat;
      const drum = (hz, v) => { this.tone('sine', hz * 2, hz, 0.28, v, null, at); this.hiss('lowpass', 420, 0.07, v * 0.5, null, at); };
      const tick = (v) => this.hiss('highpass', 5000, 0.04, v, null, at);
      if (mood === 'march') {
        this.next += 0.27 - h * 0.04;
        const i = b % 16;
        if (i === 0 || i === 6 || (i === 10 && h > 0.2)) drum(52, 0.35 + h * 0.3);
        if (h > 0.35 && (i === 4 || i === 12)) drum(88, 0.28);
        if (h > 0.2 && i % 2 === 0) tick(0.05 + h * 0.05);
        if (i === 0 && b % 64 < 48) this.tone('triangle', [110, 130.8, 98, 110][Math.floor(b / 16) % 4], [110, 130.8, 98, 110][Math.floor(b / 16) % 4], 3.2, 0.06 + h * 0.04, null, at);
      } else if (mood === 'flight') {
        this.next += 0.165;
        const i = b % 16, bar = Math.floor(b / 16) % 4;
        if ([0, 3, 6, 8, 11, 14].includes(i)) drum(48, 0.5 + h * 0.2);
        if (i === 4 || i === 12) drum(92, 0.4);
        tick(i % 2 ? 0.04 : 0.09);
        const hz = [103.8, 103.8, 123.5, 110][bar] * [1, 1, 1.5, 1, 1.189, 1, 1.5, 1.335][i % 8];
        this.tone('sawtooth', hz, hz, 0.13, 0.055 + h * 0.04, null, at);
      } else this.next += 0.3;
    }
  }
}
