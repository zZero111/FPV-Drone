// Game systems: freestyle trick scoring, challenges + medals, ghost laps and flight replays.
import { qRot } from './sim.js?v=202612021230';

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
export const TRICK_GUIDE = [
  ['Front / back flip', 250, 'Full 360° pitch rotation in the air (Acro).'],
  ['Roll left / right', 200, 'Full 360° roll.'],
  ['Barrel roll', 300, 'A roll while moving fast (over 10 m/s).'],
  ['Power loop', 600, 'A flip that climbs and comes back down around something: big loop, 4 m+ tall, with speed.'],
  ['Mac twist', 450, 'A flip with a 180°+ yaw spin mixed in.'],
  ['Twister', 300, 'A flip and a roll at the same time.'],
  ['Split-S', 400, 'Half roll to inverted, then pull through half a flip diving down.'],
  ['Juicy flick', 250, 'Flick 150°+ over and straight back, inside a second.'],
  ['Yaw spin / inverted yaw spin', 120, 'Full 360° yaw. Inverted pays almost 3× more.'],
  ['Inverted hang', '150/s', 'Hang upside down in the air for more than 0.8 s.'],
  ['Orbit', 350, 'Circle a full 360° while yawing into the turn.'],
  ['Dive', '15/m', 'Drop 12 m+ quickly and pull out safely.'],
  ['Rocket', 200, 'Punch straight up 20 m+ at full speed.'],
  ['Proximity', 'up to 800', 'Fly fast within 1.6 m of anything solid.'],
  ['Named gaps', '250-500', 'Thread the gaps on each map (silos, skybridge, under the pier, tunnels…).'],
  ['Perch landing', '400+', 'Land softly on top of something 2 m+ off the ground.'],
  ['Smooth landing', 60, 'Touch down gently after a flight.'],
  ['Formation flight', 300, 'Multiplayer: fly fast right next to a friend for a second.'],
];
export class TrickScorer {
  constructor() { this.reset(); }
  reset() {
    this.total = 0; this.combo = []; this.comboPts = 0; this.comboT = 0;
    this.rp = 0; this.rr = 0; this.ry = 0; this.calm = 0; this.loopY = [1e9, -1e9]; this.loopT = 0;
    this.diveTop = null; this.prox = 0; this.proxBank = 0; this.gapCool = {}; this.events = []; this.air = 0;
    this.inv = 0; this.flick = null; this.halfRollT = -9; this.hdg = null; this.orbit = 0; this.climb0 = null; this.form = 0; this.formCool = 0; this.t = 0;
  }
  add(name, pts) {
    const base = name.startsWith('Dive') ? 'Dive' : name.startsWith('GAP') ? name : name.replace(/ \d.*$/, '');
    const reps = this.combo.filter(n => n === base).length;
    if (reps) pts = Math.round(pts * Math.pow(0.5, reps)); // variety pays: repeats in a combo are worth half each time
    this.combo.push(base); this.comboPts += pts; this.comboT = 3;
    this.events.push({ name, pts, t: performance.now() });
    if (this.events.length > 6) this.events.shift();
  }
  get mult() { return 1 + 0.25 * Math.max(0, Math.min(12, this.combo.length - 1)); }
  bank() { if (this.combo.length) { this.total += Math.round(this.comboPts * this.mult); this.lastBank = { pts: Math.round(this.comboPts * this.mult), n: this.combo.length, t: performance.now() }; } this.combo = []; this.comboPts = 0; }
  bail() { if (this.combo.length) this.lastBail = { pts: Math.round(this.comboPts * this.mult), t: performance.now() }; this.combo = []; this.comboPts = 0; }
  // call every frame while flying
  update(q, world, dt, prevP, others) {
    this.t += dt;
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
    const upNow = qRot(q.q, 0, 1, 0, [0, 0, 0])[1];
    // split-S: half roll to inverted, then half a flip downwards
    if (Math.abs(this.rr) > 2.6 && this.t - this.halfRollT > 2) { this.halfRollT = this.t; this.splitY = q.p[1]; }
    if (Math.abs(this.rp) > 2.6 && this.t - this.halfRollT < 1.6 && this.splitY - q.p[1] > 3 && upNow > 0.3) {
      this.add('Split-S', 400); this.rp = 0; this.rr = 0; this.halfRollT = -9;
    }
    // juicy flick: 150°+ over and straight back
    if (!this.flick && Math.abs(this.rp) > 2.6 && Math.abs(this.rp) < FULL - 0.5) this.flick = { t: this.t, s: Math.sign(this.rp) };
    if (this.flick) {
      if (this.t - this.flick.t > 1.1 || Math.abs(this.rp) > FULL - 0.3) this.flick = null;
      else if (Math.abs(this.rp) < 0.5) { this.add('Juicy flick', 250); this.flick = null; this.rp = 0; }
    }
    if (Math.abs(this.rp) > FULL) {
      const forward = this.rp < 0; // negative x rotation = nose down = front flip
      if (this.loopY[1] - this.loopY[0] > 4 && speed > 6) this.add('Power loop', 600);
      else if (Math.abs(this.ry) > 2.5) { this.add('Mac twist', 450); this.ry = 0; }
      else this.add(forward ? 'Front flip' : 'Back flip', 250);
      this.rp -= Math.sign(this.rp) * Math.PI * 2; this.loopY = [q.p[1], q.p[1]]; this.flick = null;
      if (Math.abs(this.rr) > Math.PI) { this.add('Twister', 300); this.rr = 0; }
    }
    if (Math.abs(this.rr) > FULL) { this.add(speed > 10 ? 'Barrel roll' : this.rr < 0 ? 'Roll right' : 'Roll left', speed > 10 ? 300 : 200); this.rr -= Math.sign(this.rr) * Math.PI * 2; }
    if (Math.abs(this.ry) > FULL) {
      const up = qRot(q.q, 0, 1, 0, [0, 0, 0])[1];
      this.add(up < -0.3 ? 'Inverted yaw spin' : 'Yaw spin', up < -0.3 ? 350 : 120); this.ry -= Math.sign(this.ry) * Math.PI * 2;
    }
    // inverted hang
    if (airborne && upNow < -0.75) this.inv += dt;
    else { if (this.inv > 0.8) this.add(`Inverted hang ${this.inv.toFixed(1)}s`, Math.round(150 * this.inv)); this.inv = 0; }
    // orbit: velocity heading turns a full circle while yawing the same way
    const hs = Math.hypot(q.v[0], q.v[2]);
    if (airborne && hs > 4 && Math.abs(w[1]) > 0.35) {
      const h = Math.atan2(q.v[0], q.v[2]);
      if (this.hdg != null) { let d = h - this.hdg; d = Math.atan2(Math.sin(d), Math.cos(d)); if (this.orbit === 0 || Math.sign(d) === Math.sign(this.orbit)) this.orbit += d; else this.orbit = d; } // keep turning the same way
      this.hdg = h;
      if (Math.abs(this.orbit) > Math.PI * 2) { this.add('Orbit', 350); this.orbit = 0; }
    } else { this.hdg = null; this.orbit *= 0.95; }
    // rocket: straight up, fast
    if (airborne && q.v[1] > 14) { if (this.climb0 == null) this.climb0 = q.p[1]; if (q.p[1] - this.climb0 > 20) { this.add('Rocket', 200); this.climb0 = 1e9; } }
    else if (q.v[1] < 5) this.climb0 = null;
    // landings
    if (this.wasAir > 1 && q.contactNow && !airborne) {
      const sp = Math.hypot(...q.v), surf = q.p[1] - world.height(q.p[0], q.p[2]);
      if (sp < 1.8 && upNow > 0.85) { if (surf > 2) this.add(`Perch landing ${surf.toFixed(0)}m`, 400 + Math.round(10 * surf)); else this.add('Smooth landing', 60); }
    }
    this.wasAir = airborne ? (this.wasAir || 0) + dt : (q.contactNow ? 0 : this.wasAir);
    // formation flight with friends (multiplayer)
    this.formCool -= dt;
    if (others && airborne && speed > 8 && this.formCool <= 0) {
      const close = others.some(o => Math.hypot(o[0] - q.p[0], o[1] - q.p[1], o[2] - q.p[2]) < 3.5);
      this.form = close ? this.form + dt : 0;
      if (this.form > 1) { this.add('Formation flight', 300); this.form = 0; this.formCool = 3; }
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
