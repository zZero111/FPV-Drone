// Inputs: on-screen touch sticks (mode 2), keyboard, and gamepads / RC transmitters in USB joystick mode.
// Produces { thr 0..1, roll, pitch, yaw -1..1 } plus edge-triggered actions.

export const DEFAULT_PAD = {
  preset: 'gamepad',
  // axis indices for each channel; inv flips direction
  thr: { axis: 1, inv: true }, yaw: { axis: 0, inv: false }, pitch: { axis: 3, inv: true }, roll: { axis: 2, inv: false },
  arm: { kind: 'button', index: 5, thresh: 0.5 },      // R1 / RB
  mode: { kind: 'button', index: 4, thresh: 0.5 },     // L1 / LB
  reset: { kind: 'button', index: 3, thresh: 0.5 },    // Y / triangle
  view: { kind: 'button', index: 0, thresh: 0.5 },     // A / cross
  cal: {},                                             // axis -> [min, max]
  deadband: 0.02,
};
export const PAD_PRESETS = {
  gamepad: { thr: { axis: 1, inv: true }, yaw: { axis: 0, inv: false }, pitch: { axis: 3, inv: true }, roll: { axis: 2, inv: false },
    arm: { kind: 'button', index: 5, thresh: 0.5 }, mode: { kind: 'button', index: 4, thresh: 0.5 } },
  radio: { thr: { axis: 2, inv: false }, yaw: { axis: 3, inv: false }, pitch: { axis: 1, inv: false }, roll: { axis: 0, inv: false },
    arm: { kind: 'axis', index: 4, thresh: 0.5 }, mode: { kind: 'axis', index: 5, thresh: 0.5 } },
};

export class Input {
  constructor(overlay) {
    this.cv = overlay; this.ctx = overlay.getContext('2d');
    this.touch = { thr: 0, yaw: 0, roll: 0, pitch: 0 };
    this.keys = new Set(); this.kbThr = 0;
    this.out = { thr: 0, roll: 0, pitch: 0, yaw: 0, source: 'touch' };
    this.pad = JSON.parse(JSON.stringify(DEFAULT_PAD));
    this.padPrev = {}; this.actions = [];
    this.pointers = new Map();
    this.showSticks = true; this.enabled = false;
    this.lastPadActive = 0; this.lastTouch = 0; this.lastKey = 0;
    this.centerThr = false; this.sens = 1; // Easy mode: throttle stick springs to centre (= hold altitude)
    this.bind();
  }
  setCenterThrottle(on) {
    if (on === this.centerThr) return;
    this.centerThr = on;
    if (on) { this.touch.thr = 0.5; this.kbThr = 0.5; } // leaving Easy keeps the stick mid (= hover on the throttle curve)
  }
  setPadConfig(cfg) { this.pad = Object.assign(JSON.parse(JSON.stringify(DEFAULT_PAD)), cfg || {}); }
  stickGeom() {
    const w = this.cv.clientWidth, h = this.cv.clientHeight;
    const size = Math.min(190, Math.max(120, Math.min(w, h) * 0.4));
    const m = Math.max(24, size * 0.25);
    const y = h - m - size / 2;
    return { size, L: [m + size / 2, y], R: [w - m - size / 2, y] };
  }
  bind() {
    const cv = this.cv;
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      const [x, y] = pos(e); const g = this.stickGeom();
      const side = x < cv.clientWidth / 2 ? 'L' : 'R';
      if (y < cv.clientHeight * 0.25) return; // top strip reserved for buttons
      // right stick (and left in Easy mode) floats: wherever your thumb lands becomes the centre
      const float = side === 'R' || this.centerThr;
      const p = { side, ox: g[side][0], oy: g[side][1] };
      if (float) { p.ox = Math.max(g.size / 2, Math.min(cv.clientWidth - g.size / 2, x)); p.oy = Math.max(g.size / 2, Math.min(cv.clientHeight - g.size / 2, y)); }
      this.pointers.set(e.pointerId, p);
      cv.setPointerCapture(e.pointerId);
      this.moveStick(e.pointerId, x, y); this.lastTouch = performance.now();
      e.preventDefault();
    });
    cv.addEventListener('pointermove', e => {
      if (!this.pointers.has(e.pointerId)) return;
      const [x, y] = pos(e); this.moveStick(e.pointerId, x, y); this.lastTouch = performance.now(); e.preventDefault();
    });
    const up = e => {
      const p = this.pointers.get(e.pointerId); if (!p) return;
      this.pointers.delete(e.pointerId);
      if (p.side === 'L') { this.touch.yaw = 0; if (this.centerThr) this.touch.thr = 0.5; } else { this.touch.roll = 0; this.touch.pitch = 0; }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    addEventListener('keydown', e => {
      if (!this.enabled || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (!this.keys.has(k)) {
        if (k === ' ') this.actions.push('arm');
        if (k === 'r') this.actions.push('reset');
        if (k === 'c' || k === 'v') this.actions.push('view');
        if (k === 'm') this.actions.push('mode');
        if (k === 'escape') this.actions.push('menu');
      }
      this.keys.add(k); this.lastKey = performance.now();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
  }
  moveStick(id, x, y) {
    const p = this.pointers.get(id), g = this.stickGeom(), half = g.size / 2 / (this.sens || 1);
    const nx = Math.max(-1, Math.min(1, (x - p.ox) / half)), ny = Math.max(-1, Math.min(1, (p.oy - y) / half));
    if (p.side === 'L') { this.touch.yaw = nx; this.touch.thr = (ny + 1) / 2; }
    else { this.touch.roll = nx; this.touch.pitch = ny; }
  }
  readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected && p.axes.length >= 2) { gp = p; break; }
    this.gp = gp;
    if (!gp) return null;
    const c = this.pad;
    const ax = (ch) => {
      const a = c[ch]; let v = gp.axes[a.axis] ?? 0;
      const cal = c.cal[a.axis];
      if (cal && cal[1] - cal[0] > 0.2) v = (v - cal[0]) / (cal[1] - cal[0]) * 2 - 1;
      v = Math.max(-1, Math.min(1, v));
      if (a.inv) v = -v;
      return v;
    };
    const db = v => Math.abs(v) < c.deadband ? 0 : (v - Math.sign(v) * c.deadband) / (1 - c.deadband);
    const r = { thr: (ax('thr') + 1) / 2, yaw: db(ax('yaw')), pitch: db(ax('pitch')), roll: db(ax('roll')) };
    const sw = (s) => {
      if (!s) return false;
      if (s.kind === 'button') return !!(gp.buttons[s.index] && gp.buttons[s.index].pressed);
      return (gp.axes[s.index] ?? -1) > s.thresh;
    };
    r.armSw = sw(c.arm); r.modeSw = sw(c.mode);
    for (const name of ['reset', 'view']) { const v = sw(c[name]); if (v && !this.padPrev[name]) this.actions.push(name); this.padPrev[name] = v; }
    // detect activity so we know which device is in use
    const sig = gp.axes.map(a => a.toFixed(2)).join() + gp.buttons.map(b => b.pressed ? 1 : 0).join();
    if (sig !== this.padSig) { this.padSig = sig; this.lastPadActive = performance.now(); }
    return r;
  }
  update(dt) {
    const pad = this.readPad();
    // keyboard: W/S throttle (holds), A/D yaw, arrows pitch/roll
    const k = this.keys;
    if (this.centerThr) this.kbThr = 0.5 + (k.has('w') ? 0.5 : 0) - (k.has('s') ? 0.5 : 0);
    else {
      if (k.has('w')) this.kbThr = Math.min(1, this.kbThr + dt * 0.6);
      if (k.has('s')) this.kbThr = Math.max(0, this.kbThr - dt * 0.6);
      if (k.has('x')) this.kbThr = 0;
    }
    const kb = { thr: this.kbThr, yaw: (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0), pitch: (k.has('arrowup') ? 1 : 0) - (k.has('arrowdown') ? 1 : 0), roll: (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0) };
    const latest = Math.max(this.lastTouch, this.lastKey, pad ? this.lastPadActive : 0);
    let src = 'touch', o = this.touch;
    if (pad && latest === this.lastPadActive && this.lastPadActive > 0) { src = 'pad'; o = pad; }
    else if (latest === this.lastKey && this.lastKey > 0) { src = 'keys'; o = kb; }
    this.out = { thr: o.thr, yaw: o.yaw, pitch: o.pitch, roll: o.roll, source: src, armSw: pad ? pad.armSw : undefined, modeSw: pad ? pad.modeSw : undefined };
    if (src !== 'keys' && !this.centerThr) this.kbThr = this.out.thr;
    return this.out;
  }
  takeActions() { const a = this.actions; this.actions = []; return a; }
  draw() {
    const cv = this.cv, ctx = this.ctx, dpr = Math.min(2, devicePixelRatio || 1);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    if (!this.showSticks || this.out.source === 'pad') return;
    const g = this.stickGeom(), half = g.size / 2;
    const st = this.out;
    const drawStick = (c, sx, sy, label) => {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.roundRect(c[0] - half, c[1] - half, g.size, g.size, 18); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c[0] - half, c[1]); ctx.lineTo(c[0] + half, c[1]); ctx.moveTo(c[0], c[1] - half); ctx.lineTo(c[0], c[1] + half);
      ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.stroke();
      const x = c[0] + sx * half, y = c[1] - sy * half;
      ctx.beginPath(); ctx.arc(x, y, g.size * 0.16, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(label, c[0], c[1] + half + 14);
    };
    const at = { L: g.L, R: g.R };
    for (const p of this.pointers.values()) at[p.side] = [p.ox, p.oy];
    drawStick(at.L, st.yaw, st.thr * 2 - 1, this.centerThr ? 'UP·DOWN / TURN' : 'THROTTLE / YAW');
    drawStick(at.R, st.roll, st.pitch, this.centerThr ? 'MOVE' : 'PITCH / ROLL');
  }
}
