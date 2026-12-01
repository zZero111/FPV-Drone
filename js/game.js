// Game systems: freestyle trick scoring, challenges + medals, ghost laps and flight replays.
import { qRot } from './sim.js';

// ---------------------------------------------------------------- distance helpers
// distance from point p to a collider's surface (negative = inside)
export function surfaceDist(c, p) {
  if (c.t === 'box') {
    const dx = p[0] - c.c[0], dy = p[1] - c.c[1], dz = p[2] - c.c[2];
    const lx = Math.abs(dx * c.cs - dz * c.sn) - c.h[0], ly = Math.abs(dy) - c.h[1], lz = Math.abs(dx * c.sn + dz * c.cs) - c.h[2];
    const ox = Math.max(lx, 0), oy = Math.max(ly, 0), oz = Math.max(lz, 0);
    return Math.hypot(ox, oy, oz) + Math.min(Math.max(lx, ly, lz), 0);
  }
  if (c.t === 'cyl') {
    const r = Math.hypot(p[0] - c.c[0], p[2] - c.c[2]) - c.rad;
    const y = Math.max(c.y0 - p[1], p[1] - c.y1);
    return Math.hypot(Math.max(r, 0), Math.max(y, 0)) + Math.min(Math.max(r, y), 0);
  }
  if (c.t === 'sph') return Math.hypot(p[0] - c.c[0], p[1] - c.c[1], p[2] - c.c[2]) - c.rad;
  return Infinity;
}
// did the segment a->b pass through a rectangular (or round) opening? sign: 0 = either direction
export function crossed(g, a, b, twoWay) {
  const d0 = (a[0] - g.c[0]) * g.fwd[0] + (a[1] - g.c[1]) * g.fwd[1] + (a[2] - g.c[2]) * g.fwd[2];
  const d1 = (b[0] - g.c[0]) * g.fwd[0] + (b[1] - g.c[1]) * g.fwd[1] + (b[2] - g.c[2]) * g.fwd[2];
  if (!((d0 < 0 && d1 >= 0) || (twoWay && d0 > 0 && d1 <= 0))) return false;
  const t = d0 / (d0 - d1), p = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t - g.c[k]);
  const lr = p[0] * g.right[0] + p[1] * g.right[1] + p[2] * g.right[2], lu = p[0] * g.up[0] + p[1] * g.up[1] + p[2] * g.up[2];
  return g.round ? Math.hypot(lr, lu) <= g.round : Math.abs(lr) <= g.w / 2 && Math.abs(lu) <= g.h / 2;
}

// ---------------------------------------------------------------- freestyle tricks
export class TrickScorer {
  constructor() { this.reset(); }
  reset() {
    this.total = 0; this.combo = []; this.comboPts = 0; this.comboT = 0;
    this.rp = 0; this.rr = 0; this.ry = 0; this.calm = 0; this.loopY = [1e9, -1e9]; this.loopT = 0;
    this.diveTop = null; this.prox = 0; this.proxBank = 0; this.gapCool = {}; this.events = []; this.air = 0;
  }
  add(name, pts) {
    this.combo.push(name); this.comboPts += pts; this.comboT = 3;
    this.events.push({ name, pts, t: performance.now() });
    if (this.events.length > 6) this.events.shift();
  }
  get mult() { return 1 + 0.25 * Math.max(0, Math.min(12, this.combo.length - 1)); }
  bank() { if (this.combo.length) { this.total += Math.round(this.comboPts * this.mult); this.lastBank = { pts: Math.round(this.comboPts * this.mult), n: this.combo.length, t: performance.now() }; } this.combo = []; this.comboPts = 0; }
  bail() { if (this.combo.length) this.lastBail = { pts: Math.round(this.comboPts * this.mult), t: performance.now() }; this.combo = []; this.comboPts = 0; }
  // call every frame while flying
  update(q, world, dt, prevP) {
    if (q.crashed) { this.bail(); this.rp = this.rr = this.ry = 0; return; }
    const airborne = q.armed && !q.contactNow && (q.agl ?? 2) > 0.6;
    this.air = airborne ? this.air + dt : 0;
    const w = q.w, speed = Math.hypot(...q.v);
    if (airborne) { this.rp += w[0] * dt; this.rr += w[2] * dt; this.ry += w[1] * dt; }
    const busy = Math.abs(w[0]) + Math.abs(w[2]) > 2.5;
    this.calm = busy ? 0 : this.calm + dt;
    if (busy) { this.loopY[0] = Math.min(this.loopY[0], q.p[1]); this.loopY[1] = Math.max(this.loopY[1], q.p[1]); }
    const FULL = Math.PI * 2 - 0.35;
    // pitch rotations: flips / power loops
    if (Math.abs(this.rp) > FULL) {
      const forward = this.rp < 0; // negative x rotation = nose down = front flip
      if (this.loopY[1] - this.loopY[0] > 4 && speed > 6) this.add('Power loop', 600);
      else this.add(forward ? 'Front flip' : 'Back flip', 250);
      this.rp -= Math.sign(this.rp) * Math.PI * 2; this.loopY = [q.p[1], q.p[1]];
      if (Math.abs(this.rr) > Math.PI) { this.add('Twister', 300); this.rr = 0; }
    }
    if (Math.abs(this.rr) > FULL) { this.add(this.rr < 0 ? 'Roll right' : 'Roll left', 200); this.rr -= Math.sign(this.rr) * Math.PI * 2; }
    if (Math.abs(this.ry) > FULL) {
      const up = qRot(q.q, 0, 1, 0, [0, 0, 0])[1];
      this.add(up < -0.3 ? 'Inverted yaw spin' : 'Yaw spin', up < -0.3 ? 350 : 120); this.ry -= Math.sign(this.ry) * Math.PI * 2;
    }
    if (this.calm > 0.6) { this.rp *= 0.9; this.rr *= 0.9; this.ry *= 0.95; this.loopY = [q.p[1], q.p[1]]; }
    // dives: big drop with speed, pulled out safely
    if (airborne) {
      if (!this.diveTop || q.p[1] > this.diveTop.y) this.diveTop = { y: q.p[1], t: 0 };
      this.diveTop.t += dt;
      if (q.v[1] > -1.5 && this.diveTop.y - q.p[1] > 12 && this.diveTop.t < 6) {
        const d = this.diveTop.y - q.p[1]; this.add(`Dive ${d.toFixed(0)}m`, Math.round(15 * d)); this.diveTop = { y: q.p[1], t: 0 };
      }
      if (q.v[1] > -1.5 && this.diveTop.y - q.p[1] < 12) this.diveTop = { y: q.p[1], t: 0 };
    } else this.diveTop = null;
    // proximity: fast and close to something solid
    let near = Infinity;
    if (airborne && speed > 8) {
      for (const c of world.nearby) { if (c.off) continue; const d = surfaceDist(c, q.p); if (d < near) near = d; }
      const ga = q.agl ?? 10; if (ga < near) near = ga * 1.3; // skimming the ground counts a bit less
    }
    if (near < 1.6) { this.prox += dt * speed * (1.6 - near) * 12; }
    else if (this.prox > 40) { this.add('Proximity', Math.round(Math.min(800, this.prox))); this.prox = 0; }
    else this.prox = Math.max(0, this.prox - dt * 30);
    this.proxNow = near < 1.6;
    // named gaps
    if (prevP && airborne) for (const g of world.gaps) {
      const k = g.name + g.c[0].toFixed(0);
      if ((this.gapCool[k] || 0) > 0) continue;
      if (crossed(g, prevP, q.p, true)) { this.add('GAP: ' + g.name, g.pts); this.gapCool[k] = 2.5; this.lastGap = g.name; }
    }
    for (const k in this.gapCool) this.gapCool[k] -= dt;
    // combos bank after 3 s without a new trick, or on landing
    if (this.combo.length) { this.comboT -= dt; if (this.comboT <= 0 || (!airborne && q.contactNow)) this.bank(); }
  }
}

// ---------------------------------------------------------------- medals
export const MEDALS = ['🥇', '🥈', '🥉'];
export function medalFor(ch, val) {
  const m = ch.medals; if (!m) return -1;
  const higher = ch.type === 'score';
  for (let i = 0; i < 3; i++) if (higher ? val >= m[i] : val <= m[i]) return i;
  return 3; // finished, no medal
}
export function trackMedals(tr) { // estimated medal times from the racing-line length
  const n = tr.gates.length, L = tr.len || 100;
  return [L / 16 + n * 0.3, L / 12 + n * 0.5, L / 8.5 + n * 0.8].map(v => Math.round(v * 10) / 10);
}

// ---------------------------------------------------------------- ghost laps + replays
export class Recorder { // fixed-rate sampler of the quad's pose
  constructor(hz, maxSec) { this.hz = hz; this.max = Math.round(hz * maxSec); this.clear(); }
  clear() { this.s = []; this.acc = 0; }
  push(t, q, extra) {
    this.s.push([t, q.p[0], q.p[1], q.p[2], q.q[0], q.q[1], q.q[2], q.q[3], ...(extra || [])]);
    if (this.s.length > this.max) this.s.shift();
  }
  tick(dt, t, q, extra) { this.acc += dt; if (this.acc >= 1 / this.hz) { this.acc = 0; this.push(t, q, extra); } }
}
// interpolate a recorded pose at time t (samples sorted by time)
export function sampleAt(s, t, out) {
  if (!s.length) return null;
  let lo = 0, hi = s.length - 1;
  if (t <= s[0][0]) return s[0]; if (t >= s[hi][0]) return s[hi];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m][0] <= t) lo = m; else hi = m; }
  const a = s[lo], b = s[hi], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
  out = out || new Array(a.length);
  out[0] = t;
  for (let i = 1; i < a.length; i++) out[i] = a[i] + (b[i] - a[i]) * u;
  // keep quaternion short-path + normalised
  if (a[4] * b[4] + a[5] * b[5] + a[6] * b[6] + a[7] * b[7] < 0) for (let i = 4; i < 8; i++) out[i] = a[i] - (b[i] + a[i]) * u;
  const n = Math.hypot(out[4], out[5], out[6], out[7]) || 1; for (let i = 4; i < 8; i++) out[i] /= n;
  return out;
}
export function packGhost(s) { return s.map(r => r.map((v, i) => i === 0 ? Math.round(v * 100) / 100 : i < 4 ? Math.round(v * 100) / 100 : Math.round(v * 1000) / 1000)); }
