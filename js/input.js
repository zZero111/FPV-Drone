// Inputs: on-screen touch sticks (stick modes 1-4), phone tilt, keyboard, and gamepads / RC transmitters in USB joystick mode.
// Produces { thr 0..1, roll, pitch, yaw -1..1 } plus edge-triggered actions.

export const DEFAULT_PAD = {
  preset: 'gamepad',
  // axis indices for each channel; inv flips direction
  thr: { axis: 1, inv: true }, yaw: { axis: 0, inv: false }, pitch: { axis: 3, inv: true }, roll: { axis: 2, inv: false },
  arm: { kind: 'button', index: 5, thresh: 0.5 },      // R1 / RB
  mode: { kind: 'button', index: 4, thresh: 0.5 },     // L1 / LB
  reset: { kind: 'button', index: 3, thresh: 0.5 },    // Y / triangle
  view: { kind: 'button', index: 0, thresh: 0.5 },     // A / cross
  rates: { kind: 'button', index: 2, thresh: 0.5 },    // X / square: low / high rates
  turtle: { kind: 'button', index: 1, thresh: 0.5 },   // B / circle: hold to flip over (turtle mode)
  cal: {},                                             // axis -> [min, max]
  deadband: 0.04, expo: 0.2, rumble: true,
};
export const PAD_PRESETS = {
  gamepad: { thr: { axis: 1, inv: true }, yaw: { axis: 0, inv: false }, pitch: { axis: 3, inv: true }, roll: { axis: 2, inv: false },
    arm: { kind: 'button', index: 5, thresh: 0.5 }, mode: { kind: 'button', index: 4, thresh: 0.5 } },
  gamepadTrig: { thr: { btn: 7, inv: false }, yaw: { axis: 0, inv: false }, pitch: { axis: 3, inv: true }, roll: { axis: 2, inv: false },
    arm: { kind: 'button', index: 5, thresh: 0.5 }, mode: { kind: 'button', index: 4, thresh: 0.5 } },
  gamepad1: { thr: { axis: 3, inv: true }, yaw: { axis: 0, inv: false }, pitch: { axis: 1, inv: true }, roll: { axis: 2, inv: false },
    arm: { kind: 'button', index: 5, thresh: 0.5 }, mode: { kind: 'button', index: 4, thresh: 0.5 } },
  radio: { thr: { axis: 2, inv: false }, yaw: { axis: 3, inv: false }, pitch: { axis: 1, inv: false }, roll: { axis: 0, inv: false },
    arm: { kind: 'axis', index: 4, thresh: 0.5 }, mode: { kind: 'axis', index: 5, thresh: 0.5 } },
};
// which channel each on-screen stick controls: [horizontal, vertical]
export const STICK_MODES = {
  1: { L: ['yaw', 'pitch'], R: ['roll', 'thr'] },
  2: { L: ['yaw', 'thr'], R: ['roll', 'pitch'] },
  3: { L: ['roll', 'pitch'], R: ['yaw', 'thr'] },
  4: { L: ['roll', 'thr'], R: ['yaw', 'pitch'] },
};
// keyboard & mouse: ramp = seconds for a key to reach full deflection; strength = deflection without Shift;
// expo = softer centre; mouse = steer by moving the mouse (pointer lock), re-centring at mouseReturn per second
export const DEFAULT_KBM = { ramp: 0.35, strength: 0.6, expo: 0.35, mouse: false, mouseSens: 1, mouseInvY: false, mouseX: 'roll', mouseReturn: 2.5 };
export const DEFAULT_TOUCH = { stickMode: 2, size: 1, opacity: 1, tilt: false, tiltSens: 1, tiltInvP: false, tiltInvR: false, vibrate: true };

// raw axis value -> -1..1 using a calibration { min, max, center } (older saves used [min, max])
export function normAxis(v, cal) {
  if (cal) {
    if (Array.isArray(cal)) cal = { min: cal[0], max: cal[1] };
    if (cal.max - cal.min > 0.2) {
      const ce = cal.center ?? (cal.min + cal.max) / 2;
      v = v >= ce ? (v - ce) / Math.max(0.05, cal.max - ce) : (v - ce) / Math.max(0.05, ce - cal.min);
    }
  }
  return Math.max(-1, Math.min(1, v));
}
// RC radios in USB joystick mode: names commonly reported by EdgeTX / OpenTX / Ghost / Crossfire etc.
export const RADIO_RE = /radiomaster|edgetx|opentx|frsky|taranis|jumper|tx16|tx12|zorro|boxer|pocket|betafpv|literadio|tbs|tango|mambo|flysky|crossfire|elrs|expresslrs|rc ?joystick|stm32/i;

export class Input {
  constructor(overlay) {
    this.cv = overlay; this.ctx = overlay.getContext('2d');
    this.raw = { L: [0, -1], R: [0, 0] }; // touch stick positions -1..1
    this.keys = new Set(); this.kbThr = 0;
    this.kbm = { ...DEFAULT_KBM }; this.kbS = { yaw: 0, pitch: 0, roll: 0, thr: 0 }; this.mouse = { x: 0, y: 0 };
    this.out = { thr: 0, roll: 0, pitch: 0, yaw: 0, source: 'touch' };
    this.pad = JSON.parse(JSON.stringify(DEFAULT_PAD));
    this.opt = { ...DEFAULT_TOUCH };
    this.padPrev = {}; this.actions = [];
    this.pointers = new Map();
    this.showSticks = true; this.enabled = false;
    this.lastPadActive = 0; this.lastTouch = 0; this.lastKey = 0;
    this.centerThr = false; this.sens = 1; this.easySteer = false; // Easy mode: throttle stick springs to centre (= hold altitude)
    this.tilt = null; this.tiltZero = null;
    this.bind();
    this.applyMode();
  }
  setTouchOptions(o) {
    const prevMode = this.opt.stickMode;
    Object.assign(this.opt, o || {});
    if (this.opt.stickMode !== prevMode) this.applyMode();
  }
  applyMode() {
    const m = STICK_MODES[this.opt.stickMode] || STICK_MODES[2];
    this.map = m;
    this.thrSide = m.L[1] === 'thr' ? 'L' : 'R';
    const o = this.thrSide === 'L' ? 'R' : 'L';
    this.raw[o] = [0, 0];
    this.raw[this.thrSide] = [0, this.centerThr ? 0 : -1];
  }
  setCenterThrottle(on) {
    if (on === this.centerThr) return;
    this.centerThr = on;
    if (on) { this.raw[this.thrSide][1] = 0; this.kbThr = 0.5; } // leaving Easy keeps the stick mid (= hover on the throttle curve)
  }
  setPadConfig(cfg) { this.pad = Object.assign(JSON.parse(JSON.stringify(DEFAULT_PAD)), cfg || {}); }
  stickGeom() {
    const w = this.cv.clientWidth, h = this.cv.clientHeight;
    const size = Math.min(240, Math.max(100, Math.min(w, h) * 0.4 * (this.opt.size || 1)));
    const m = Math.max(20, size * 0.22);
    const y = h - m - size / 2;
    return { size, L: [m + size / 2, y], R: [w - m - size / 2, y] };
  }
  // ---- phone tilt (DeviceOrientation). Must be enabled from a tap on iOS.
  async enableTilt() {
    try { // iOS asks for permission (must come from a tap); Android just works
      if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
        const r = await DeviceOrientationEvent.requestPermission(); if (r === 'denied') return false;
      }
    } catch (e) { /* no permission API or not from a tap: try listening anyway */ }
    if (!this._tiltBound) {
      this._tiltBound = true;
      addEventListener('deviceorientation', e => { if (e.beta != null) this.tilt = { b: e.beta, g: e.gamma }; });
    }
    this.tiltZero = null;
    return true;
  }
  recenterTilt() { this.tiltZero = this.tilt ? { ...this.tilt } : null; }
  readTilt() {
    if (!this.opt.tilt || !this.tilt) return null;
    if (!this.tiltZero) this.recenterTilt();
    const ang = (screen.orientation && screen.orientation.angle) || (typeof orientation === 'number' ? orientation : 0);
    let db = this.tilt.b - this.tiltZero.b, dg = this.tilt.g - this.tiltZero.g;
    if (dg > 90) dg -= 180; if (dg < -90) dg += 180;
    let pitch, roll;
    if (ang === 90) { roll = db; pitch = dg; } else if (ang === 270 || ang === -90) { roll = -db; pitch = -dg; } else { roll = dg; pitch = -db; }
    const full = 28 / (this.opt.tiltSens || 1); // degrees of tilt for full stick
    const shape = v => { v = Math.max(-1, Math.min(1, v / full)); return Math.abs(v) < 0.05 ? 0 : v; };
    return { pitch: shape(pitch) * (this.opt.tiltInvP ? -1 : 1), roll: shape(roll) * (this.opt.tiltInvR ? -1 : 1) };
  }
  bind() {
    const cv = this.cv;
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse' && this.kbm.mouse) { // mouse steering: capture the pointer instead of grabbing a touch stick
        if (document.pointerLockElement !== cv && cv.requestPointerLock) cv.requestPointerLock();
        e.preventDefault(); return;
      }
      const [x, y] = pos(e); const g = this.stickGeom();
      const side = x < cv.clientWidth / 2 ? 'L' : 'R';
      if (y < cv.clientHeight * 0.2) return; // top strip reserved for buttons
      // sticks float (your thumb lands = centre) except a throttle stick that holds its position
      const float = side !== this.thrSide || this.centerThr;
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
      const r = this.raw[p.side]; r[0] = 0;
      if (p.side !== this.thrSide || this.centerThr) r[1] = 0; // throttle stays where you left it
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
        if (k === 'escape' || k === 'p') this.actions.push('menu');
        if (k === 'l') this.actions.push('rates');
        if (k === ']') this.actions.push('camup');
        if (k === '[') this.actions.push('camdown');
        if (k === 'enter') this.actions.push('chat');
      }
      this.keys.add(k); this.lastKey = performance.now();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('mousemove', e => {
      if (!this.enabled || !this.kbm.mouse || document.pointerLockElement !== cv) return;
      const k = 0.0035 * (this.kbm.mouseSens || 1);
      this.mouse.x = Math.max(-1, Math.min(1, this.mouse.x + e.movementX * k));
      this.mouse.y = Math.max(-1, Math.min(1, this.mouse.y + e.movementY * k * (this.kbm.mouseInvY ? -1 : 1)));
      this.lastKey = performance.now();
    });
    addEventListener('blur', () => this.keys.clear());
  }
  moveStick(id, x, y) {
    const p = this.pointers.get(id), g = this.stickGeom(), half = g.size / 2 / (this.sens || 1);
    let ny = Math.max(-1, Math.min(1, (p.oy - y) / half));
    if (p.side === this.thrSide && !this.centerThr) ny = Math.max(-1, Math.min(1, (p.oy - y) / (g.size / 2))); // throttle: absolute
    this.raw[p.side] = [Math.max(-1, Math.min(1, (x - p.ox) / half)), ny];
  }
  touchChannels() {
    const c = {};
    for (const side of ['L', 'R']) { const [h, v] = this.map[side]; c[h] = this.raw[side][0]; c[v] = this.raw[side][1]; }
    c.thr = (c.thr + 1) / 2;
    return c;
  }
  // ---- gamepad
  rumble(strength = 0.6, ms = 220) {
    const gp = this.gp; if (!gp || !this.pad.rumble) return;
    try {
      const a = gp.vibrationActuator;
      if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.7) });
      else if (gp.hapticActuators && gp.hapticActuators[0]) gp.hapticActuators[0].pulse(Math.min(1, strength), ms);
    } catch (e) { }
  }
  // press-to-bind: next big stick movement / button press is assigned to `what`
  startBind(what, isSwitch, cb) {
    const gp = this.findPad();
    if (!gp) { cb(null); return; }
    this.binding = { what, isSwitch, cb, axes: gp.axes.slice(), buttons: gp.buttons.map(b => b.pressed), t: performance.now() };
  }
  cancelBind() { if (this.binding) { const b = this.binding; this.binding = null; b.cb(null); } }
  findPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) if (p && p.connected && p.axes.length >= 2) return p;
    return null;
  }
  checkBind(gp) {
    const b = this.binding; if (!b) return;
    if (performance.now() - b.t > 10000) { this.cancelBind(); return; }
    if (b.isSwitch) {
      const bi = gp.buttons.findIndex((x, i) => x.pressed && !b.buttons[i]);
      if (bi >= 0) { this.binding = null; b.cb({ kind: 'button', index: bi, thresh: 0.5 }); return; }
    }
    let best = -1, bd = 0;
    gp.axes.forEach((v, i) => { const d = v - b.axes[i]; if (Math.abs(d) > Math.abs(bd)) { bd = d; best = i; } });
    if (best >= 0 && Math.abs(bd) > (b.isSwitch ? 0.8 : 0.55)) {
      this.binding = null;
      if (b.isSwitch) b.cb({ kind: 'axis', index: best, thresh: b.axes[best] + bd / 2, invSw: bd < 0 });
      else b.cb({ axis: best, inv: bd < 0 }); // user was asked to push UP / RIGHT
    }
  }
  readPad() {
    const gp = this.findPad();
    this.gp = gp;
    if (!gp) return null;
    if (this.binding) { this.checkBind(gp); return null; }
    const c = this.pad;
    const ax = (ch) => {
      const a = c[ch]; let v;
      if (a.btn != null) {
        const tv = i => (gp.buttons[i] && gp.buttons[i].value) || 0;
        // height-hold modes: right trigger climbs, left trigger sinks, both released = hold height
        if (ch === 'thr' && this.centerThr) return Math.max(-1, Math.min(1, tv(a.btn) - tv(a.btn === 7 ? 6 : 7)));
        v = tv(a.btn) * 2 - 1; // trigger 0..1 -> -1..1
      }
      else v = normAxis(gp.axes[a.axis] ?? 0, c.cal[a.axis]);
      if (a.inv) v = -v;
      return v;
    };
    const dbz = c.deadband ?? 0.04, ex = c.expo ?? 0;
    const shape = v => { v = Math.abs(v) < dbz ? 0 : (v - Math.sign(v) * dbz) / (1 - dbz); return v * (1 - ex) + v * v * v * ex; };
    const r = { thr: (ax('thr') + 1) / 2, yaw: shape(ax('yaw')), pitch: shape(ax('pitch')), roll: shape(ax('roll')) };
    const sw = (s) => {
      if (!s) return false;
      if (s.kind === 'button') return !!(gp.buttons[s.index] && gp.buttons[s.index].pressed);
      const v = gp.axes[s.index] ?? -1;
      return s.invSw ? v < s.thresh : v > s.thresh;
    };
    r.armSw = sw(c.arm); r.modeSw = sw(c.mode);
    for (const name of ['reset', 'view', 'rates']) { const v = sw(c[name]); if (v && !this.padPrev[name]) this.actions.push(name); this.padPrev[name] = v; }
    this.padTurtle = sw(c.turtle);
    if (gp.mapping === 'standard') { // Start = pause, Select = camera
      const st = !!(gp.buttons[9] && gp.buttons[9].pressed); if (st && !this.padPrev.start) this.actions.push('menu'); this.padPrev.start = st;
    }
    // detect real activity (ignore jitter on noisy axes) so we know which device is in use
    const st = this.padStable;
    let moved = !st || st.axes.length !== gp.axes.length;
    if (!moved) for (let i = 0; i < gp.axes.length; i++) if (Math.abs(gp.axes[i] - st.axes[i]) > 0.15) { moved = true; break; }
    const btn = gp.buttons.map(b => Math.round((b.value || (b.pressed ? 1 : 0)) * 5)).join(); // includes analog triggers
    if (!moved && st && btn !== st.btn) moved = true;
    if (moved) { this.padStable = { axes: gp.axes.slice(), btn }; if (st) this.lastPadActive = performance.now(); }
    return r;
  }
  update(dt) {
    const pad = this.readPad();
    // keyboard: W/S throttle (holds), A/D yaw, arrows pitch/roll
    const k = this.keys;
    // keys ease in/out (ramp) instead of snapping to full stick; Shift = full, Ctrl = fine
    const K = this.kbm, full = k.has('shift'), fine = k.has('control');
    const str = full ? 1 : fine ? 0.3 : (K.strength ?? 0.6);
    const ramp = Math.max(0.02, K.ramp ?? 0.35), S = this.kbS;
    const ease = (name, dir, strength = str) => {
      const target = dir * strength, back = target === 0 || Math.sign(target) !== Math.sign(S[name]);
      const rate = 1 / (back ? ramp * 0.6 : ramp);
      S[name] += Math.max(-rate * dt, Math.min(rate * dt, target - S[name]));
      return S[name];
    };
    const ex = K.expo ?? 0.35, curve = v => v * (1 - ex) + v * v * v * ex;
    const kThr = ease('thr', (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0), 1); // throttle keys always reach 100% (strength is for tilt/turn)
    if (this.centerThr) this.kbThr = 0.5 + 0.5 * kThr;
    else {
      if (k.has('w')) this.kbThr = Math.min(1, this.kbThr + dt * 0.6);
      if (k.has('s')) this.kbThr = Math.max(0, this.kbThr - dt * 0.6);
      if (k.has('x')) this.kbThr = 0;
    }
    const kb = { thr: this.kbThr,
      yaw: curve(ease('yaw', (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0))),
      pitch: curve(ease('pitch', (k.has('arrowup') ? 1 : 0) - (k.has('arrowdown') ? 1 : 0))),
      roll: curve(ease('roll', (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0))) };
    if (K.mouse) { // mouse acts like a stick that drifts back to centre
      const m = this.mouse, dec = Math.exp(-dt * (K.mouseReturn ?? 2.5));
      if (document.pointerLockElement) { m.x *= dec; m.y *= dec; } else { m.x = 0; m.y = 0; }
      const mx = curve(m.x), my = curve(-m.y);
      if (K.mouseX === 'yaw') kb.yaw = Math.max(-1, Math.min(1, kb.yaw + mx)); else kb.roll = Math.max(-1, Math.min(1, kb.roll + mx));
      kb.pitch = Math.max(-1, Math.min(1, kb.pitch + my));
    }
    const latest = Math.max(this.lastTouch, this.lastKey, pad ? this.lastPadActive : 0);
    let src = 'touch', o = this.touchChannels();
    { // smooth touch input a little (fingers are jittery)
      const sm = this.smooth || (this.smooth = { ...o }), a = Math.min(1, dt / 0.045);
      for (const k2 of ['thr', 'yaw', 'pitch', 'roll']) sm[k2] += (o[k2] - sm[k2]) * a;
      o = { ...sm };
    }
    if (pad && latest === this.lastPadActive && this.lastPadActive > 0) { src = 'pad'; o = pad; }
    else if (latest === this.lastKey && this.lastKey > 0) { src = 'keys'; o = kb; }
    else { const t = this.readTilt(); if (t) { o.pitch = t.pitch; o.roll = t.roll; } }
    this.turtleHeld = k.has('t') || !!this.padTurtle;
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
    if (!this.showSticks) return;
    if (this.out.source === 'pad' || this.out.source === 'keys') { // small stick monitor, like a sim's input display
      const s = 46, y = h - s - 14, st = this.out;
      const mini = (cx, sx, sy) => {
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(cx - s / 2, y - s / 2, s, s, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#40ffb0'; ctx.beginPath(); ctx.arc(cx + sx * s * 0.42, y - sy * s * 0.42, 5, 0, Math.PI * 2); ctx.fill();
      };
      mini(40, st.yaw, st.thr * 2 - 1); mini(40 + s + 10, st.roll, st.pitch);
      return;
    }
    const g = this.stickGeom(), half = g.size / 2, op = this.opt.opacity ?? 1;
    const easy = this.centerThr;
    const name = ch => easy ? { thr: 'UP·DOWN', yaw: 'TURN', pitch: 'FORWARD', roll: this.easySteer ? 'TURN' : 'SIDEWAYS' }[ch] : ch.toUpperCase();
    const tiltOn = this.opt.tilt && this.tilt;
    const drawStick = (side, c) => {
      const [hc, vc] = this.map[side];
      const tiltSide = tiltOn && hc !== 'yaw' && vc !== 'thr' ? true : false;
      ctx.globalAlpha = op * (tiltSide ? 0.35 : 1);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.roundRect(c[0] - half, c[1] - half, g.size, g.size, 18); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c[0] - half, c[1]); ctx.lineTo(c[0] + half, c[1]); ctx.moveTo(c[0], c[1] - half); ctx.lineTo(c[0], c[1] + half);
      ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.stroke();
      const sx = hc === 'thr' ? this.out.thr * 2 - 1 : this.out[hc], sy = vc === 'thr' ? this.out.thr * 2 - 1 : this.out[vc];
      const x = c[0] + sx * half, y = c[1] - sy * half;
      ctx.beginPath(); ctx.arc(x, y, g.size * 0.16, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
      const label = tiltSide ? 'TILT PHONE' : `${name(vc)} / ${name(hc)}`.replace('TURN / TURN', 'TURN');
      ctx.fillText(label, c[0], c[1] + half + 14);
      ctx.globalAlpha = 1;
    };
    const at = { L: g.L, R: g.R };
    for (const p of this.pointers.values()) at[p.side] = [p.ox, p.oy];
    drawStick('L', at.L); drawStick('R', at.R);
  }
}
