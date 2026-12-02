// FPV quadcopter physics + flight controller. No rendering code here.
// Units SI. Body frame: +x right, +y up (thrust axis), -z forward (nose). World: +y up.
import { PART_LISTS, EXTRAS } from './parts.js?v=202612021230';

export const G = 9.81, RHO = 1.225, IN = 0.0254;
export const PHYS_HZ = 500;

// ---------- tiny vector / quaternion helpers (quaternions as [w,x,y,z]) ----------
export function qRot(q, x, y, z, out) { // rotate body vector into world
  const w = q[0], qx = q[1], qy = q[2], qz = q[3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out[0] = x + w * tx + (qy * tz - qz * ty);
  out[1] = y + w * ty + (qz * tx - qx * tz);
  out[2] = z + w * tz + (qx * ty - qy * tx);
  return out;
}
export function qRotInv(q, x, y, z, out) { // rotate world vector into body
  const w = q[0], qx = -q[1], qy = -q[2], qz = -q[3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out[0] = x + w * tx + (qy * tz - qz * ty);
  out[1] = y + w * ty + (qz * tx - qx * tz);
  out[2] = z + w * tz + (qx * ty - qy * tx);
  return out;
}
export function qFromAxisAngle(ax, ay, az, a) { const s = Math.sin(a / 2); return [Math.cos(a / 2), ax * s, ay * s, az * s]; }
export function qMul(a, b) {
  return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- build -> physical spec ----------
export function getParts(build) {
  const p = {};
  for (const k of Object.keys(PART_LISTS)) p[k] = PART_LISTS[k][build[k]] || Object.values(PART_LISTS[k])[0];
  return p;
}

function propCoeffs(prop, ducted) {
  const pr = prop.pitch / prop.dia;
  const bladeF = { 2: 1, 3: 1.28, 4: 1.45, 5: 1.55 }[prop.blades] || 1.3;
  let ct = (0.05 + 0.11 * pr) * bladeF;
  let cq = ct * (0.05 + 0.1 * pr);
  if (ducted) ct *= 1.12;
  return { ct, cq, jmax: pr * 1.0 + 0.12 };
}

export function deriveSpec(build) {
  const P = getParts(build);
  const f = P.frame, mo = P.motor, pr = P.prop, esc = P.esc, bat = P.battery, cam = P.camera;
  const W = f.wheelbase / 1000;                         // m, diagonal motor-motor
  const armLen = W / 2;
  const af = (f.frontAngle || f.armAngle) * Math.PI / 180, ar = (f.rearAngle || f.armAngle) * Math.PI / 180;
  const mx = armLen * Math.sin(af), mz = armLen * Math.cos(af), rx = armLen * Math.sin(ar), rz = armLen * Math.cos(ar);
  const ex = build.extras || {};
  const ductMass = 0; // frame mass already includes ducts
  const batMass = bat.cap * bat.cells * (bat.chem === 'liion' ? 0.0165 : 0.0275) + 0.6 * bat.cells;
  const guardMass = ex.guards && !f.ducted ? 1.3 * pr.dia : 0;
  const motorUnit = (mo.mass + pr.mass + ductMass + guardMass) / 1000;
  const masses = [];
  // motors (FR, FL, RR, RL). dir +1 = CW viewed from top (props-in Betaflight default)
  const motors = [
    { pos: [mx, 0, -mz], dir: -1 }, { pos: [-mx, 0, -mz], dir: 1 },
    { pos: [rx, 0, rz], dir: 1 }, { pos: [-rx, 0, rz], dir: -1 },
  ];
  if (build.propsOut) motors.forEach(m => m.dir = -m.dir);
  for (const m of motors) masses.push({ m: motorUnit, p: [m.pos[0], 0.008, m.pos[2]] });
  // battery box (density ~2.1 g/cm3), mounted on top
  const vol = batMass / 2.1 / 1e6; // m3
  const bh = Math.cbrt(vol / (3 * 1.6)), bl = bh * 3, bw = bh * 1.6;
  const batY = 0.006 + f.plate * W * 0.04 + bh / 2;
  masses.push({ m: batMass / 1000, p: [0, batY, 0], box: [bw, bh, bl] });
  masses.push({ m: f.mass * 0.55 / 1000, p: [0, 0, 0], box: [W * f.plate, 0.004 + W * 0.02, W * f.plate * 1.6] });
  for (const m of motors) masses.push({ m: f.mass * 0.45 / 4000, p: [m.pos[0] / 2, 0, m.pos[2] / 2], rod: armLen });
  masses.push({ m: esc.mass / 1000, p: [0, 0.01, 0] });
  const camZ = -Math.max(0.012, W * f.plate * 0.55);
  masses.push({ m: cam.mass / 1000, p: [0, 0.014, camZ] });
  const extra = Math.max(1, W * 45 - 2); // screws, wires, receiver, straps, antenna (g)
  masses.push({ m: extra / 1000, p: [0, 0.006, 0] });
  if (ex.leds) masses.push({ m: EXTRAS.leds.mass / 1000, p: [0, -0.004, 0] });
  if (ex.buzzer) masses.push({ m: EXTRAS.buzzer.mass / 1000, p: [0, 0.005, 0] });
  if (ex.gps) masses.push({ m: EXTRAS.gps.mass / 1000, p: [0, 0.03, W * f.plate * 0.7] });
  if (ex.cam2) masses.push({ m: EXTRAS.cam2.mass / 1000, p: [0, 0.05, -W * f.plate * 0.3] });

  { // slide the battery fore/aft to balance the quad, like a pilot would
    const bi = masses.findIndex(e => e.box && e.box[0] === bw);
    // balance point = centre of the four motors (matters for asymmetric frames like a deadcat)
    const zc = motors.reduce((t, m) => t + m.pos[2], 0) / 4;
    let mz = 0, mo = 0; masses.forEach((e, i) => { if (i !== bi) { mz += e.m * e.p[2]; mo += e.m; } });
    const bz = clamp((zc * (mo + masses[bi].m) - mz) / masses[bi].m, -bl * 0.6, bl * 0.6);
    masses[bi].p[2] = bz; var batZ = bz;
  }
  let M = 0; const cg = [0, 0, 0];
  for (const e of masses) { M += e.m; for (let i = 0; i < 3; i++) cg[i] += e.m * e.p[i]; }
  for (let i = 0; i < 3; i++) cg[i] /= M;
  const I = [0, 0, 0];
  for (const e of masses) {
    const x = e.p[0] - cg[0], y = e.p[1] - cg[1], z = e.p[2] - cg[2];
    I[0] += e.m * (y * y + z * z); I[1] += e.m * (x * x + z * z); I[2] += e.m * (x * x + y * y);
    if (e.box) { const [bx, by, bz] = e.box; I[0] += e.m * (by * by + bz * bz) / 12; I[1] += e.m * (bx * bx + bz * bz) / 12; I[2] += e.m * (bx * bx + by * by) / 12; }
  }
  const D = pr.dia * IN, R = D / 2;
  const cf = propCoeffs(pr, f.ducted);
  const kvRad = mo.kv * 2 * Math.PI / 60, kt = 1 / kvRad;
  const Jrot = (pr.mass / 1000) * D * D / 12 + 0.45 * (mo.mass / 1000) * (mo.bellR / 1000) ** 2 + (f.ducted ? 0 : 0);
  const capAh = bat.cap / 1000;
  const rCell = 156 / (bat.cap * Math.sqrt(bat.C)) * (bat.chem === 'liion' ? 1.6 : 1);
  const scale = W / 0.225;
  const ductDrag = f.ducted ? 1.7 : 1;
  const gd = ex.guards && !f.ducted ? EXTRAS.guards.drag : 1;
  const cdA = [0.0075 * scale * scale * ductDrag + bh * bl, 0.022 * scale * scale * (f.ducted ? 1.4 : 1) + bw * bl, 0.0055 * scale * scale * ductDrag + bw * bh * 1.1];
  // contact points (relative to CG): motor tips, prop tips, under-belly, battery top, camera nose
  const pts = [];
  for (const m of motors) {
    pts.push([m.pos[0], -0.008, m.pos[2]]); // motor base / arm tip
    pts.push([m.pos[0], 0.012 + mo.height / 1000, m.pos[2]]); // motor bell top
    const ox = m.pos[0] / armLen, oz = m.pos[2] / armLen;
    const reach = R + (f.ducted ? 0.004 : 0);
    pts.push([m.pos[0] + ox * reach, 0.012, m.pos[2] + oz * reach]); // prop/duct outer edge
    pts.push([m.pos[0] / 2, -0.006, m.pos[2] / 2]);
  }
  pts.push([0, -0.01, 0], [0, batY + bh / 2, batZ], [0, batY + bh / 2, batZ + bl / 2], [0, batY + bh / 2, batZ - bl / 2], [0, 0.014, camZ - 0.012], [0, -0.006, camZ]);
  for (const p of pts) { p[0] -= cg[0]; p[1] -= cg[1]; p[2] -= cg[2]; }
  for (const m of motors) { m.pos = [m.pos[0] - cg[0], m.pos[1] - cg[1], m.pos[2] - cg[2]]; }
  let radius = 0; for (const p of pts) radius = Math.max(radius, Math.hypot(p[0], p[1], p[2]));

  const spec = {
    build, parts: P, mass: M, inertia: I, cg, motors, contacts: pts, radius,
    D, R, ct: cf.ct, cq: cf.cq, jmax: cf.jmax, Jrot,
    kvRad, kt, rm: mo.rm, i0: mo.i0, motorMaxA: mo.maxA,
    escMaxA: esc.maxA, cells: bat.cells, capAh, rCell, battC: bat.C, chem: bat.chem,
    cdA: cdA.map(v => v * gd), hDrag: 1.25e-3 * D * D, ducted: f.ducted, durability: f.durability * (ex.guards ? EXTRAS.guards.tough : 1), baseDurability: f.durability * (ex.guards ? EXTRAS.guards.tough : 1), extras: ex,
    cam: { pos: [0 - cg[0], 0.016 - cg[1], camZ - 0.01 - cg[2]], tilt: (build.camTilt ?? 25) * Math.PI / 180 },
    batBox: [bw, bh, bl, batY, batZ], wheelbase: W, armXZ: [mx, mz], standH: Math.max(0.006, W * 0.09),
  };
  spec.stats = computeStats(spec);
  return spec;
}

// ---------- motor / prop steady-state solver (used for stats + PID authority) ----------
export function propThrust(spec, n, vin) {   // n = rev/s, vin = axial inflow (m/s, + = climbing)
  const J = n > 1 ? vin / (n * spec.D) : 0;
  let k = 1 - J / spec.jmax;
  k = clamp(k, -0.25, 1.25);
  return { T: spec.ct * k * RHO * n * n * spec.D ** 4, Q: spec.cq * clamp(1 - 0.55 * J / spec.jmax, 0.25, 1.2) * RHO * n * n * spec.D ** 5 };
}
export function steadyMotor(spec, volts, vin = 0) {
  // find omega where motor torque = prop torque. returns {w, T, Q, I}
  let lo = 0, hi = volts * spec.kvRad;
  for (let i = 0; i < 50; i++) {
    const w = (lo + hi) / 2;
    const I = (volts - w / spec.kvRad) / spec.rm;
    const tm = spec.kt * (I - spec.i0);
    const { Q } = propThrust(spec, w / (2 * Math.PI), vin);
    if (tm > Q) lo = w; else hi = w;
  }
  const w = lo, n = w / (2 * Math.PI);
  const { T, Q } = propThrust(spec, n, vin);
  return { w, T, Q, I: (volts - w / spec.kvRad) / spec.rm };
}
function ocv(soc, chem) { // per-cell open circuit voltage
  const lipo = [[0, 3.27], [0.05, 3.5], [0.1, 3.62], [0.2, 3.7], [0.4, 3.78], [0.6, 3.86], [0.8, 4.0], [0.9, 4.08], [1, 4.2]];
  const liion = [[0, 2.9], [0.05, 3.2], [0.1, 3.35], [0.2, 3.48], [0.4, 3.62], [0.6, 3.76], [0.8, 3.92], [0.9, 4.03], [1, 4.15]];
  const t = chem === 'liion' ? liion : lipo; soc = clamp(soc, 0, 1);
  for (let i = 1; i < t.length; i++) if (soc <= t[i][0]) { const [s0, v0] = t[i - 1], [s1, v1] = t[i]; return v0 + (v1 - v0) * (soc - s0) / (s1 - s0); }
  return t[t.length - 1][1];
}
export { ocv };

export function computeStats(spec) {
  const Vnom = spec.cells * 3.8, rPack = spec.rCell * spec.cells;
  // full throttle with sag (iterate battery current)
  let Ib = 0, full;
  for (let i = 0; i < 12; i++) { const V = Math.max(spec.cells * 3.0, spec.cells * 4.0 - Ib * rPack); full = steadyMotor(spec, V); Ib = 4 * full.I; }
  const weightN = spec.mass * G;
  const twr = 4 * full.T / weightN;
  // hover duty
  let lo = 0, hi = 1, hov = null;
  for (let i = 0; i < 40; i++) { const d = (lo + hi) / 2; const s = steadyMotor(spec, Vnom * d); if (4 * s.T > weightN) { hi = d; hov = s; } else lo = d; }
  const hoverDuty = hi;
  const hs = hov || steadyMotor(spec, Vnom);
  const hoverAmps = 4 * Math.max(0, hs.I) * hoverDuty;
  const usable = spec.capAh * 0.8;
  const flightMin = hoverAmps > 0 ? usable / (hoverAmps * 1.9) * 60 : 0; // x1.9 = typical active flying vs hover
  // top speed: find speed where tilted thrust balances drag (search over tilt angles)
  let vmax = 0;
  for (let ang = 20; ang <= 85; ang += 5) {
    const th = ang * Math.PI / 180;
    for (let v = 1; v < 120; v += 0.5) {
      const vin = v * Math.sin(th);
      const s = steadyMotor(spec, Math.max(spec.cells * 3.0, spec.cells * 3.95 - Ib * rPack), vin);
      const T = 4 * s.T;
      if (T * Math.cos(th) < weightN * 0.98) break; // can't hold altitude at this tilt+speed
      const vb = v; // body-frame airflow approx for drag
      const drag = 0.5 * RHO * vb * vb * (spec.cdA[2] * Math.cos(th) + spec.cdA[1] * Math.sin(th)) + spec.hDrag * 4 * s.w * vb * Math.cos(th);
      if (T * Math.sin(th) < drag) break;
      vmax = Math.max(vmax, v);
    }
  }
  const maxMotorA = full.I;
  const warnings = [], errors = [];
  const P = spec.parts;
  if (P.prop.dia > P.frame.maxProp + 1e-6) errors.push(`Props too big: ${P.frame.name} fits up to ${P.frame.maxProp}" props.`);
  if (P.prop.dia < P.frame.maxProp * 0.55) warnings.push('Props are much smaller than the frame is designed for: low efficiency.');
  if (twr < 1.05) errors.push(`Too heavy to fly: thrust-to-weight ${twr.toFixed(2)}:1.`);
  else if (twr < 2) warnings.push(`Low thrust-to-weight (${twr.toFixed(1)}:1). Sluggish, struggles in wind.`);
  if (maxMotorA > spec.escMaxA * 1.15) warnings.push(`Motors pull ${maxMotorA.toFixed(0)}A at full throttle but the ESC is rated ${spec.escMaxA}A. It will overheat and can burn out mid-flight.`);
  if (maxMotorA > spec.motorMaxA * 1.6) warnings.push(`Motors overloaded (${maxMotorA.toFixed(0)}A vs ${spec.motorMaxA}A rating): try lower KV, fewer cells or smaller props.`);
  const cMax = spec.capAh * spec.battC;
  if (4 * maxMotorA > cMax * 1.4) warnings.push(`Battery can only deliver ~${cMax.toFixed(0)}A (${spec.battC}C) but motors want ${(4 * maxMotorA).toFixed(0)}A: heavy voltage sag.`);
  if (hoverDuty > 0.62 && twr >= 1.05) warnings.push(`High hover throttle (${(hoverDuty * 100).toFixed(0)}%).`);
  if (P.frame.ducted !== undefined && P.frame.ducted && P.prop.dia > P.frame.maxProp * 1.0001) {}
  return { twr, hoverDuty, hoverAmps, flightMin, vmax, maxMotorA, maxThrustG: 4 * full.T / G * 1000, massG: spec.mass * 1000, peakAmps: 4 * maxMotorA, warnings, errors };
}

// ---------- Betaflight "Actual" rates ----------
export function actualRate(x, center, max, expo) {
  const ax = Math.abs(x);
  const expof = ax * (Math.pow(x, 5) * expo + x * (1 - expo));
  return (x * center + Math.max(0, max - center) * expof) * Math.PI / 180;
}

export const DEFAULT_TUNE = {
  rates: { roll: [70, 670, 0.54], pitch: [70, 670, 0.54], yaw: [70, 540, 0.0] },
  pid: { p: 1, i: 1, d: 1, ff: 1 },
  angleMax: 55, airmode: true, idle: 0.055, gyroLpf: 150,
  thrMidHover: true, thrExpo: 0.35, easySteer: true, easyAngle: 40, angleHold: true,
};

// ---------- the simulation ----------
export class Quad {
  constructor(spec, tune) {
    this.spec = spec; this.tune = tune || DEFAULT_TUNE;
    this.reset([0, 0.05, 0], 0);
    this.computeAuthority();
  }
  reset(pos, yaw) {
    const s = this.spec;
    this.altI = 0;
    this.p = [pos[0], pos[1] - s.contacts.reduce((m, c) => Math.min(m, c[1]), 0) + 0.002, pos[2]];
    this.v = [0, 0, 0]; this.w = [0, 0, 0];
    this.q = qFromAxisAngle(0, 1, 0, yaw || 0);
    this.mw = [0, 0, 0, 0]; this.mT = [0, 0, 0, 0]; this.mI = [0, 0, 0, 0]; this.cmd = [0, 0, 0, 0];
    this.escHeat = [0, 0, 0, 0]; this.escIf = [0, 0, 0, 0]; this.failMsg = '';
    this.propDmg = [0, 0, 0, 0]; this.motorTemp = [25, 25, 25, 25]; this.hitMotor = -1; this.dead = [false, false, false, false];
    this.soc = 1; this.mAh = 0; this.Ibatt = 0; this.vbatt = s.cells * 4.2; this.vMin = this.vbatt;
    this.armed = false; this.crashed = false; this.crashMsg = ''; this.mode = this.mode || 'acro';
    this.iTerm = [0, 0, 0]; this.gyroF = [0, 0, 0]; this.prevRate = [0, 0, 0]; this.prevGyro = [0, 0, 0]; this.dF = [0, 0, 0];
    this.time = 0; this.flightTime = 0; this.maxImpact = 0; this.contactNow = false; this.lastImpact = 0;
    this.vrs = 0; this.noiseSeed = 1; this.wind = [0, 0, 0]; this.gust = [0, 0, 0];
  }
  computeAuthority() {
    const s = this.spec, V = s.cells * 3.8;
    const d0 = s.stats.hoverDuty, a = steadyMotor(s, V * d0), b = steadyMotor(s, V * Math.min(1, d0 + 0.05));
    const dTdc = Math.max(1e-4, (b.T - a.T) / 0.05), dQdc = Math.max(1e-6, (b.Q - a.Q) / 0.05);
    const dWdc = (b.w - a.w) / 0.05;
    this.wHover = Math.max(1, a.w);
    let ax = 0, az = 0, zmax = 0, xmax = 0;
    for (const m of s.motors) { zmax = Math.max(zmax, Math.abs(m.pos[2])); xmax = Math.max(xmax, Math.abs(m.pos[0])); }
    for (const m of s.motors) { ax += m.pos[2] * m.pos[2] / zmax; az += m.pos[0] * m.pos[0] / xmax; }
    this.zmax = zmax; this.xmax = xmax;
    // torque per unit mixer command, about each body axis
    // yaw: steady prop drag torque + rotor-acceleration reaction torque (dominant around the ~15 rad/s crossover)
    this.auth = [ax * dTdc, 4 * (dQdc + s.Jrot * dWdc * 15), az * dTdc];
  }
  get grounded() { return this.time - (this.lastContact ?? -9) < 0.25; }
  // Easy, and Angle with "height hold" on: throttle stick = climb / sink, centre = hold height
  get heightHold() { return this.mode === 'easy' || (this.mode === 'angle' && this.tune.angleHold !== false); }
  setInputs(thr, roll, pitch, yaw) { this.in = [thr, roll, pitch, yaw]; }
  arm(on, lenient) {
    if (on && (this.crashed)) return 'CRASHED: reset first';
    if (on && this.in && this.in[0] > (this.heightHold || lenient ? 0.6 : 0.06)) return 'THROTTLE';
    if (on && this.spec.stats.errors.length) return 'BUILD INVALID';
    this.armed = on; if (on) { this.iTerm = [0, 0, 0]; this.altI = 0; this.landed = true; }
    return '';
  }
  rand() { // deterministic-ish noise
    this.noiseSeed = (this.noiseSeed * 16807) % 2147483647; return this.noiseSeed / 2147483647 - 0.5;
  }

  // flight controller: returns 4 motor commands 0..1
  controller(dt) {
    const t = this.tune, inp = this.in || [0, 0, 0, 0], s = this.spec;
    let [thrIn, rIn, pIn, yIn] = inp;
    if (this.mode === 'easy' && t.easySteer !== false) { // car-like: right stick left/right turns, with a gentle bank
      yIn = clamp(yIn + rIn * 0.9, -1, 1); rIn *= 0.3;
    }
    // gyro (body rates) with noise + low pass
    const pd = this.propDmg ? Math.max(...this.propDmg) : 0;
    const vib = pd * 0.6 + (0.002 + 0.02 * (this.mw[0] + this.mw[1] + this.mw[2] + this.mw[3]) / (4 * s.cells * 4.2 * s.kvRad + 1)) ;
    const fc = t.gyroLpf || 150, alpha = 1 - Math.exp(-2 * Math.PI * fc * dt);
    for (let i = 0; i < 3; i++) this.gyroF[i] += alpha * (this.w[i] + this.rand() * vib - this.gyroF[i]);
    // desired rates (body). Stick forward pitch -> nose down -> negative x rotation.
    const rm = this.rateMul || 1; // low / high dual rates
    let des = [
      -actualRate(pIn, ...t.rates.pitch) * rm,
      -actualRate(yIn, ...t.rates.yaw) * rm,
      -actualRate(rIn, ...t.rates.roll) * rm,
    ];
    const easy = this.mode === 'easy';
    if (easy) des[1] *= 0.55;
    if (this.mode === 'angle' || this.mode === 'horizon' || easy) {
      // target attitude: tilt from sticks, keep heading. Compute error between body up and target up (in body frame)
      const maxA = (easy ? (t.easyAngle || 30) : t.angleMax) * Math.PI / 180;
      const fwd = qRot(this.q, 0, 0, -1, [0, 0, 0]);
      const hd = Math.atan2(fwd[0], -fwd[2]);
      // target up vector in world: pitch forward tilts up toward heading, roll right tilts up to the right
      const ch = Math.cos(hd), sh = Math.sin(hd);
      let tp = pIn * maxA, tr = rIn * maxA;
      if (easy && Math.abs(pIn) > 0.85) tp += Math.sign(pIn) * (Math.abs(pIn) - 0.85) / 0.15 * 15 * Math.PI / 180; // full stick = speed boost
      if (easy && !this.landed) { // auto-brake: lean against drift, only once the stick is (nearly) released
        const vf = this.v[0] * sh - this.v[2] * ch, vr = this.v[0] * ch + this.v[2] * sh;
        tp += -clamp(0.07 * vf, -0.45, 0.45) * Math.max(0, 1 - Math.abs(pIn) / 0.15);
        tr += -clamp(0.07 * vr, -0.45, 0.45) * Math.max(0, 1 - Math.abs(rIn) / 0.15);
      }
      // heading forward (sh, 0, -ch), right (ch, 0, sh)
      let ux = Math.sin(tp) * sh + Math.sin(tr) * ch, uz = -Math.sin(tp) * ch + Math.sin(tr) * sh;
      let uy = Math.sqrt(Math.max(0.05, 1 - ux * ux - uz * uz));
      const tb = qRotInv(this.q, ux, uy, uz, [0, 0, 0]); // target up in body frame
      // rotation that brings body up (0,1,0) onto tb: axis = up x tb = (tb.z, 0, -tb.x)
      let axx = tb[2], axz = -tb[0], len = Math.hypot(axx, axz);
      if (len < 1e-4) { axx = 1; axz = 0; len = 1; }
      const ang = Math.atan2(len, tb[1]), kl = (easy ? 6 : 9) * ang / len;
      const lvl = [axx * kl, 0, axz * kl];
      if (this.mode !== 'horizon') { des[0] = lvl[0]; des[2] = lvl[2]; }
      else { const h = 1 - Math.max(Math.abs(rIn), Math.abs(pIn)); des[0] = des[0] * (1 - h) + lvl[0] * h; des[2] = des[2] * (1 - h) + lvl[2] * h; }
    }
    const kp = 30 * t.pid.p, ki = 40 * t.pid.i, kd = 0.12 * t.pid.d, kff = 0.6 * t.pid.ff;
    const u = [0, 0, 0];
    const Iax = s.inertia;
    // control authority grows with rotor speed (thrust ~ w^2): schedule gains on average rotor speed
    const wAvg = (this.mw[0] + this.mw[1] + this.mw[2] + this.mw[3]) / 4;
    const aScale = clamp(wAvg / this.wHover, 0.6, 3);
    for (let i = 0; i < 3; i++) {
      const e = des[i] - this.gyroF[i];
      const dGyro = (this.gyroF[i] - this.prevGyro[i]) / dt; this.prevGyro[i] = this.gyroF[i];
      this.dF[i] += (1 - Math.exp(-2 * Math.PI * 90 * dt)) * (dGyro - this.dF[i]);
      const ff = (des[i] - this.prevRate[i]) / dt; this.prevRate[i] = des[i];
      const ffl = clamp(ff, -300, 300);
      const yawK = i === 1 ? 0.6 : 1;
      const alphaDes = yawK * (kp * e - (i === 1 ? 0 : kd) * this.dF[i] + ki * this.iTerm[i]) + kff * ffl;
      const iRelax = Math.abs(ff) > 30 ? 0.2 : 1;
      // I-term: hold off on the ground at low throttle (prevents wind-up flips on take-off)
      if (this.armed && !(this.contactNow && (easy || thrIn < 0.25))) this.iTerm[i] = clamp(this.iTerm[i] + e * dt * iRelax, -8, 8);
      else this.iTerm[i] *= 0.98;
      u[i] = Iax[i] * alphaDes / (this.auth[i] * aScale);
    }
    // mixer (x: front motors raise nose? torque_x = -z*T, front z<0 => +x torque)
    const hold = this.heightHold;
    let thr = hold ? this.altHold(thrIn, dt) : this.throttleCurve(thrIn);
    if (!hold && this.mode !== 'acro' && t.tiltComp !== false && thr > 0.05) { // keep height when tilting in Angle / Horizon
      const up = qRot(this.q, 0, 1, 0, [0, 0, 0])[1];
      thr = Math.min(1, thr / Math.sqrt(Math.max(0.55, up)));
    }
    const mix = [0, 0, 0, 0];
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 4; k++) {
      const m = s.motors[k];
      const d = u[0] * (-m.pos[2] / this.zmax) + u[2] * (m.pos[0] / this.xmax) + u[1] * m.dir;
      mix[k] = d; lo = Math.min(lo, d); hi = Math.max(hi, d);
    }
    const range = hi - lo;
    if (range > 1) { for (let k = 0; k < 4; k++) mix[k] /= range; lo /= range; hi /= range; }
    let base = thr;
    if (t.airmode || thr > 0.05) { if (base + hi > 1) base = 1 - hi; if (base + lo < 0) base = -lo; }
    const idle = t.idle;
    for (let k = 0; k < 4; k++) {
      let c = clamp(base + mix[k], 0, 1);
      if ((!t.airmode || easy) && thr < 0.03) c = 0;
      this.cmd[k] = this.armed && !this.dead[k] ? idle + (1 - idle) * c : 0;
    }
  }

  // Betaflight-style throttle curve: mid-stick = hover throttle, flattened around the middle for fine control
  throttleCurve(x) {
    x = clamp(x, 0, 1);
    const t = this.tune;
    if (!t.thrMidHover) return x;
    const mid = clamp(this.spec.stats.hoverDuty * (this.spec.cells * 3.8) / Math.max(1, this.vbatt) * 1.04, 0.08, 0.85);
    const e = t.thrExpo ?? 0.35, f = u => (1 - e) * u + e * u * u * u;
    return x >= 0.5 ? mid + (1 - mid) * f((x - 0.5) * 2) : mid - mid * f((0.5 - x) * 2);
  }
  // Easy mode: throttle stick commands climb / sink rate; centre holds altitude
  altHold(x, dt) {
    const s = this.spec;
    let st = (clamp(x, 0, 1) - 0.5) * 2;
    // wide centre zone + gentle curve, so brushing the stick while steering doesn't make you climb
    st = Math.abs(st) < 0.15 ? 0 : Math.sign(st) * Math.pow((Math.abs(st) - 0.15) / 0.85, 1.6);
    let vzDes = st > 0 ? st * 10 : st * 6; // climb up to 10 m/s, sink 6 m/s
    if (st > 0.9) vzDes = 10 + (st - 0.9) / 0.1 * 40; // last bit of stick: punch out at full power
    // stick centred: lock the current height and hold it (corrects sag when flying fast)
    if (st === 0) { // brake first, then lock the height where the quad actually stops
      if (this.zRef == null) { vzDes = 0; if (Math.abs(this.v[1]) < 0.8) this.zRef = this.p[1]; }
      else vzDes = clamp(1.8 * (this.zRef - this.p[1]), -2, 2);
    }
    else this.zRef = null;
    if (this.contactNow && vzDes <= 0.05 && this.v[1] < 0.3) this.landed = true;
    if (this.landed) { if (vzDes > 0.4) { this.landed = false; this.zRef = null; } else { this.altI = 0; this.zRef = null; return 0; } }
    const err = vzDes - this.v[1];
    if (Math.abs(st) < 0.3) this.altI = clamp((this.altI || 0) + err * dt, -6, 6);
    // props make less thrust at speed (air rushing through them): feed forward a bit more throttle
    const spd = Math.hypot(this.v[0], this.v[2]);
    const aDes = 4 * err + 2 * this.altI;
    const up = qRot(this.q, 0, 1, 0, [0, 0, 0])[1];
    const W = s.mass * G, Treq = Math.max(0, s.mass * (G + aDes) / Math.max(0.5, up));
    return clamp(s.stats.hoverDuty * Math.sqrt(Treq / W) * (s.cells * 3.8) / Math.max(1, this.vbatt) * (1 + spd * 0.012), 0, 1);
  }

  step(dt, world) {
    const s = this.spec;
    if (!this.armed) this.iTerm = [0, 0, 0];
    this.controller(dt);
    this.time += dt; if (this.armed) this.flightTime += dt;
    // air velocity in body frame (wind)
    const va = [this.v[0] - this.wind[0] - this.gust[0], this.v[1] - this.wind[1] - this.gust[1], this.v[2] - this.wind[2] - this.gust[2]];
    const vb = qRotInv(this.q, va[0], va[1], va[2], [0, 0, 0]);
    const w = this.w;
    // battery
    const rPack = s.rCell * s.cells * (1 + Math.max(0, this.Ibatt / (s.capAh * s.battC) - 1) * 0.8) * (1 + (1 - this.soc) * 0.4);
    const vOpen = s.cells * ocv(this.soc, s.chem);
    this.vbatt = Math.max(s.cells * 2.5, vOpen - this.Ibatt * rPack);
    const height = world && world.height ? this.p[1] - world.height(this.p[0], this.p[2]) : this.p[1];
    this.agl = height;
    let F = [0, 0, 0], T = [0, 0, 0], Ib = 0, totalW = 0;
    for (let k = 0; k < 4; k++) {
      const m = s.motors[k], r = m.pos;
      // local airflow at rotor incl. body rotation
      const vy = vb[1] + (w[2] * r[0] - w[0] * r[2]);
      let om = this.mw[k];
      const n = om / (2 * Math.PI);
      const pt = propThrust(s, n, vy);
      let thrust = pt.T, Q = pt.Q;
      const dmg = this.propDmg[k];
      if (dmg > 0) { thrust *= 1 - 0.45 * dmg; Q *= 1 + 0.25 * dmg; }
      // ground effect (Cheeseman-Bennett)
      const h = Math.max(height, s.R * 0.6);
      const ge = 1 / (1 - Math.min(0.3, (s.R / (4 * h)) ** 2));
      thrust *= ge;
      const V = this.cmd[k] * this.vbatt * (this.motorTemp[k] > 110 ? Math.max(0.6, 1 - (this.motorTemp[k] - 110) * 0.006) : 1);
      let I = (V - om / s.kvRad) / s.rm;
      const Imin = -0.35 * s.motorMaxA, Imax = 2.2 * s.escMaxA;
      if (I > Imax) {
        I = Imax;
        om = om + dt * (s.kt * (I - s.i0) - Q) / s.Jrot;
      } else if (I > Imin) {
        // implicit on back-EMF term
        const a = s.kt / (s.kvRad * s.rm * s.Jrot);
        const fric = s.kt * s.i0 * (om > 1 ? 1 : 0);
        om = (om + dt * (s.kt * V / s.rm - fric - Q) / s.Jrot) / (1 + dt * a);
      } else {
        I = Imin;
        om = om + dt * (s.kt * I - Q) / s.Jrot;
      }
      if (this.dead[k]) { om = Math.max(0, om - dt * om * 4); }
      if (om < 0) om = 0;
      I = this.dead[k] ? 0 : clamp((V - om / s.kvRad) / s.rm, Imin, Imax);
      const tm = s.kt * (I - s.i0 * (om > 1 ? 1 : 0));
      this.mw[k] = om; this.mT[k] = thrust; this.mI[k] = I;
      totalW += om;
      Ib += I * this.cmd[k];
      // motor temperature (°C): I²R heating vs. prop-wash cooling
      { const P = I * I * s.rm * 1.6, cool = (this.motorTemp[k] - 25) * (0.05 + 0.0004 * om);
        this.motorTemp[k] += (P - cool) * dt / Math.max(3, s.parts.motor.mass * 0.45); }
      // ESC thermal
      this.escIf[k] += (I - this.escIf[k]) * Math.min(1, dt * 1.5);
      const ld = this.escIf[k] / s.escMaxA;
      if (ld > 1.1) this.escHeat[k] += (ld - 1.1) * dt * 0.9; else this.escHeat[k] = Math.max(0, this.escHeat[k] - dt * 0.08);
      if (this.escHeat[k] > 1 && !this.dead[k]) { this.dead[k] = true; this.failMsg = `ESC ${k + 1} BURNED OUT`; }
      // forces/torques
      F[1] += thrust;
      T[0] += -r[2] * thrust; T[2] += r[0] * thrust;
      T[1] += m.dir * (this.dead[k] ? Q : tm);
      // gyroscopic: rotor angular momentum along -dir*y
      const H = -m.dir * om * s.Jrot; // y component
      // tau = -w x H  (H = (0,H,0)) => -(w.z*0 - ...)
      T[0] += w[2] * H; T[2] += -w[0] * H;
    }
    this.Ibatt = Math.max(0, Ib + 0.25 * s.cells / 4);
    this.mAh += this.Ibatt * dt / 3.6;
    this.soc = Math.max(0, 1 - this.mAh / (s.capAh * 1000));
    this.vMin = Math.min(this.vMin, this.vbatt);
    // rotor drag (H-force) + body drag
    const hk = s.hDrag * totalW;
    F[0] += -hk * vb[0]; F[2] += -hk * vb[2];
    F[0] += -0.5 * RHO * s.cdA[0] * Math.abs(vb[0]) * vb[0];
    F[1] += -0.5 * RHO * s.cdA[1] * Math.abs(vb[1]) * vb[1];
    F[2] += -0.5 * RHO * s.cdA[2] * Math.abs(vb[2]) * vb[2];
    // vortex ring state / prop wash: descending into own wake with little forward speed
    const hoverVi = Math.sqrt(Math.max(0.01, (F[1]) / (2 * RHO * Math.PI * s.R * s.R * 4)));
    const desc = -vb[1], fwd = Math.hypot(vb[0], vb[2]);
    let vrs = 0;
    if (desc > 0.4 * hoverVi && F[1] > 0.1) vrs = clamp((desc - 0.4 * hoverVi) / hoverVi, 0, 1.2) * clamp(1 - fwd / (2.5 * hoverVi), 0, 1);
    this.vrs += (vrs - this.vrs) * Math.min(1, dt * 10);
    if (this.vrs > 0.02) {
      const amp = this.vrs * F[1];
      F[1] *= 1 - 0.25 * this.vrs;
      const L = s.wheelbase * 0.18;
      T[0] += this.rand() * amp * L; T[2] += this.rand() * amp * L; T[1] += this.rand() * amp * L * 0.2;
    }
    // bent props shake the whole quad (jello)
    if (this.propDmg[0] + this.propDmg[1] + this.propDmg[2] + this.propDmg[3] > 0.05) {
      for (let k = 0; k < 4; k++) { const a = this.propDmg[k] * this.mT[k] * s.wheelbase * 0.15; T[0] += this.rand() * a; T[2] += this.rand() * a; }
    }
    // turtle mode (flip over after landing upside down)
    if (this.turtle && !this.crashed && this.grounded) {
      const ub = qRotInv(this.q, 0, 1, 0, [0, 0, 0]); // world-up seen from the quad
      if (ub[1] < 0.6) {
        const Ft = s.mass * G;
        const side = ub[0] >= 0 ? 1 : -1;
        T[2] += -side * 2.6 * Ft * s.radius; F[1] += -0.8 * Ft; // roll towards upright, pushing off the ground
        for (let k = 0; k < 4; k++) this.mw[k] = Math.max(this.mw[k], (s.motors[k].pos[0] * side > 0 ? 900 : 0)); // spin one side's props
      } else this.turtle = false;
    }
    // angular aero damping
    for (let i = 0; i < 3; i++) T[i] += -0.00004 * s.wheelbase * s.wheelbase * 20 * w[i] * Math.abs(w[i]);

    // to world
    const Fw = qRot(this.q, F[0], F[1], F[2], [0, 0, 0]);
    Fw[1] -= s.mass * G;
    const I = s.inertia;
    const acc = [Fw[0] / s.mass, Fw[1] / s.mass, Fw[2] / s.mass];
    this.acc = acc;
    // integrate
    for (let i = 0; i < 3; i++) this.v[i] += acc[i] * dt;
    const wx = w[0], wy = w[1], wz = w[2];
    const ex = (T[0] - (wy * I[2] * wz - wz * I[1] * wy)) / I[0];
    const ey = (T[1] - (wz * I[0] * wx - wx * I[2] * wz)) / I[1];
    const ez = (T[2] - (wx * I[1] * wy - wy * I[0] * wx)) / I[2];
    w[0] += ex * dt; w[1] += ey * dt; w[2] += ez * dt;
    // contacts
    if (world) this.collide(world, dt);
    for (let i = 0; i < 3; i++) this.p[i] += this.v[i] * dt;
    // quaternion integrate
    const q = this.q, hw = 0.5 * dt;
    const qw = q[0] + hw * (-q[1] * w[0] - q[2] * w[1] - q[3] * w[2]);
    const qx = q[1] + hw * (q[0] * w[0] + q[2] * w[2] - q[3] * w[1]);
    const qy = q[2] + hw * (q[0] * w[1] + q[3] * w[0] - q[1] * w[2]);
    const qz = q[3] + hw * (q[0] * w[2] + q[1] * w[1] - q[2] * w[0]);
    const nq = 1 / Math.hypot(qw, qx, qy, qz);
    q[0] = qw * nq; q[1] = qx * nq; q[2] = qy * nq; q[3] = qz * nq;
    // safety: if something exploded numerically, reset velocities
    if (!isFinite(this.p[0] + this.p[1] + this.v[0] + w[0] + q[0])) { this.reset([0, 0, 0], 0); }
  }

  collide(world, dt) {
    const s = this.spec, I = s.inertia;
    const pw = [0, 0, 0], rw = [0, 0, 0], tmp = [0, 0, 0];
    let push = [0, 0, 0], touching = false, impact = 0, hitPt = null;
    const cols = world.nearby;
    for (let c = 0; c < s.contacts.length; c++) {
      const rb = s.contacts[c];
      qRot(this.q, rb[0], rb[1], rb[2], rw);
      pw[0] = this.p[0] + rw[0] + this.v[0] * dt; pw[1] = this.p[1] + rw[1] + this.v[1] * dt; pw[2] = this.p[2] + rw[2] + this.v[2] * dt;
      // deepest penetration among colliders
      let best = null;
      if (world.ground) best = world.ground(pw);
      else if (pw[1] < 0) best = { d: -pw[1], n: [0, 1, 0], mu: 0.7 };
      for (let i = 0; i < cols.length; i++) {
        const h = world.penetrate(cols[i], pw);
        if (h && (!best || h.d > best.d)) best = h;
      }
      if (!best) continue;
      touching = true;
      const n = best.n;
      // velocity of point (world): v + R (w x r)
      const wxr = [this.w[1] * rb[2] - this.w[2] * rb[1], this.w[2] * rb[0] - this.w[0] * rb[2], this.w[0] * rb[1] - this.w[1] * rb[0]];
      qRot(this.q, wxr[0], wxr[1], wxr[2], tmp);
      const vp = [this.v[0] + tmp[0], this.v[1] + tmp[1], this.v[2] + tmp[2]];
      const vn = vp[0] * n[0] + vp[1] * n[1] + vp[2] * n[2];
      // positional correction (accumulate max per axis)
      const corr = Math.max(0, best.d - 0.0005) * 0.6;
      for (let i = 0; i < 3; i++) { const cv = n[i] * corr; if (Math.abs(cv) > Math.abs(push[i])) push[i] = cv; }
      if (vn >= 0) continue;
      if (-vn > impact) { impact = -vn; hitPt = rb; }
      // effective mass along n
      const nb = qRotInv(this.q, n[0], n[1], n[2], [0, 0, 0]);
      const effInv = (dir) => {
        const rxn = [rb[1] * dir[2] - rb[2] * dir[1], rb[2] * dir[0] - rb[0] * dir[2], rb[0] * dir[1] - rb[1] * dir[0]];
        const a = [rxn[0] / I[0], rxn[1] / I[1], rxn[2] / I[2]];
        const b = [a[1] * rb[2] - a[2] * rb[1], a[2] * rb[0] - a[0] * rb[2], a[0] * rb[1] - a[1] * rb[0]];
        return 1 / s.mass + b[0] * dir[0] + b[1] * dir[1] + b[2] * dir[2];
      };
      const e = -vn > 1.5 ? 0.25 : 0;
      const jn = -(1 + e) * vn / effInv(nb);
      this.applyImpulse(rb, [n[0] * jn, n[1] * jn, n[2] * jn]);
      // friction
      const vt = [vp[0] - vn * n[0], vp[1] - vn * n[1], vp[2] - vn * n[2]];
      const vtl = Math.hypot(vt[0], vt[1], vt[2]);
      if (vtl > 1e-5) {
        const td = [vt[0] / vtl, vt[1] / vtl, vt[2] / vtl];
        const tdb = qRotInv(this.q, td[0], td[1], td[2], [0, 0, 0]);
        let jt = vtl / effInv(tdb);
        jt = Math.min(jt, (best.mu || 0.6) * jn);
        this.applyImpulse(rb, [-td[0] * jt, -td[1] * jt, -td[2] * jt]);
      }
    }
    for (let i = 0; i < 3; i++) this.p[i] += push[i];
    this.contactNow = touching;
    if (touching) this.lastContact = this.time;
    if (impact > 0.3) this.lastImpact = impact;
    const crashV = 6.5 * s.durability;
    if (impact > crashV && !this.crashed) {
      this.crashed = true; this.armed = false; this.crashMsg = `CRASH ${impact.toFixed(1)} m/s`;
    } else if (impact > crashV * 0.35 && hitPt && this.armed && this.realDamage !== false) {
      // a knock that you fly away from: the prop nearest the hit gets chipped / bent
      let kBest = 0, dBest = Infinity;
      s.motors.forEach((m, k) => { const d = Math.hypot(m.pos[0] - hitPt[0], m.pos[2] - hitPt[2]); if (d < dBest) { dBest = d; kBest = k; } });
      if (dBest < s.R * 1.6) { this.propDmg[kBest] = Math.min(1, this.propDmg[kBest] + (impact / crashV) * 0.6); this.hitMotor = kBest; this.propHit = true; }
    }
    if (touching) {
      // spinning props touching something get slowed
      for (let k = 0; k < 4; k++) this.mw[k] *= (impact > 2 ? 0.7 : 1);
    }
  }
  applyImpulse(rb, jw) {
    const s = this.spec, I = s.inertia;
    this.v[0] += jw[0] / s.mass; this.v[1] += jw[1] / s.mass; this.v[2] += jw[2] / s.mass;
    const jb = qRotInv(this.q, jw[0], jw[1], jw[2], [0, 0, 0]);
    const t = [rb[1] * jb[2] - rb[2] * jb[1], rb[2] * jb[0] - rb[0] * jb[2], rb[0] * jb[1] - rb[1] * jb[0]];
    this.w[0] += t[0] / I[0]; this.w[1] += t[1] / I[1]; this.w[2] += t[2] / I[2];
  }
}
