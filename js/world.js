// The flying field: scenery, colliders and race gates.
import * as THREE from '../lib/three.module.min.js';
import { MAPS_EXTRA } from './maps.js?v=202612021230';

export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
export function noiseFill(ctx, size, base, vary, count, r = rng(7), rad = 2) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    const v = vary[Math.floor(r() * vary.length)];
    ctx.fillStyle = v; ctx.globalAlpha = 0.25 + r() * 0.5;
    const x = r() * size, y = r() * size, s = 0.5 + r() * rad;
    ctx.fillRect(x, y, s, s * (0.6 + r() * 2.5));
  }
  ctx.globalAlpha = 1;
}

// ---------------- terrain ----------------
// Flat mown race field in the middle, rolling hills around it, a big mountain to the north-west,
// and a river carving through the hills to the east.
export const WATER = -1.5;
const FIELD = [0, -35], FIELD_R0 = 135, FIELD_R1 = 245;
const MOUNT = [-330, -360];
const riverX = z => 262 + 40 * Math.sin(z / 110);
const sstep = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
export function terrainH(x, z) {
  const fx = x - FIELD[0], fz = z - FIELD[1];
  const m = sstep((Math.sqrt(fx * fx + fz * fz) - FIELD_R0) / (FIELD_R1 - FIELD_R0));
  if (m === 0) return 0;
  let h = 12 + 9 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.009) + 6 * Math.sin(x * 0.021 + z * 0.016)
    + 3 * Math.sin(x * 0.047 - z * 0.039) + 1.2 * Math.cos(x * 0.09 + z * 0.11);
  const mx = x - MOUNT[0], mz = z - MOUNT[1], md2 = mx * mx + mz * mz;
  h += 150 * Math.exp(-md2 / 45000) * (0.82 + 0.18 * Math.sin(mx * 0.05) * Math.cos(mz * 0.045)) + 35 * Math.exp(-md2 / 120000);
  h += 6 * Math.max(0, Math.sin(mx * 0.03 + mz * 0.02)) * Math.exp(-md2 / 90000); // ridges / gullies
  const rx = x - riverX(z), rf = Math.exp(-rx * rx / 512);
  h = h * (1 - rf) + -5 * rf;
  return h * m;
}

// ---------------- race tracks ----------------
// p = [x, z]; gates face along the racing line unless yaw is given. y0 = height of the gate bottom above ground,
// abs = absolute bottom height (used over water). sprint = point-to-point instead of laps.
const W_ = WATER + 0.7, river = z => [riverX(z), z];
const MD = [297 / 440, 325 / 440], MP = [-MD[1], MD[0]]; // mountain: downhill direction + perpendicular
const mtn = (d, off) => [-297 + MD[0] * d + MP[0] * off, -360 + MD[1] * d + MP[1] * off];
export const TRACKS = [
  { name: 'Beginner Loop', about: '6 big, wide gates in the open field. Start here.', spawn: [0, 4], gates: [
    { p: [21, -14], w: 3.4, h: 2.6, color: '#3ddc84' }, { type: 'hoop', p: [42, -50], r: 1.8, y0: 2.6, color: '#3ddc84' },
    { type: 'flag', p: [21, -86], w: 5, color: '#3ddc84' }, { p: [-21, -86], w: 3.4, h: 2.6, color: '#3ddc84' },
    { type: 'hoop', p: [-40, -50], r: 1.8, y0: 2.6, color: '#3ddc84' }, { type: 'flag', p: [-11, -20], w: 5, color: '#3ddc84' }] },
  { name: 'Field Sprint', about: 'The classic 8-gate field track: a high gate, a dive and a pass through the bando.', spawn: [0, 0], gates: [
    { p: [0, -18] }, { p: [18, -44] }, { p: [34, -18], y0: 5.4, color: '#ffd000' }, { type: 'dive', p: [45, -60], y0: 7 },
    { p: [30, -86], color: '#ff2f6d' }, { p: [-40, -73], w: 2.2, h: 2.4, color: '#7a5cff' }, { p: [-30, -40], y0: 2.5, color: '#00d084' }, { p: [-14, -10] }] },
  { name: 'Bando Run', about: 'Tight and technical: through the factory, between the silos, round the smokestack and back through the first floor.', spawn: [-22, -52], gates: [
    { p: [-32, -64], color: '#ffd000' }, { p: [-52, -71.5], y0: 0.3, h: 1.8, color: '#ffd000' }, { p: [-71, -78.5], w: 2, h: 2, color: '#ffd000' },
    { type: 'flag', p: [-85, -60], w: 3, color: '#ff8a1f' }, { p: [-102, -44.25], yaw: Math.PI / 2, hang: true, y0: 3, w: 2.4, h: 2.4, color: '#ff8a1f' },
    { type: 'hoop', p: [-118, -78], r: 1.2, y0: 2.5, color: '#ff8a1f' }, { p: [-95, -113], yaw: -Math.PI / 2, color: '#ff8a1f' },
    { p: [-74, -71.5], yaw: -Math.PI / 2, color: '#ffd000' }, { p: [-58, -71.5], yaw: -Math.PI / 2, hang: true, y0: 4.25, w: 2.4, h: 2.4, color: '#ffd000' },
    { type: 'hoop', p: [-24, -88], r: 1.2, y0: 3, color: '#ffd000' }] },
  { name: 'Hill Flow', about: 'Flowing lines over the hills, through tree gaps and twice under the power lines.', spawn: [150, 14], gates: [
    { p: [160, 40], color: '#00d084' }, { type: 'hoop', p: [205, 95], r: 1.3, color: '#00d084' }, { p: [168, 160], color: '#00d084' },
    { type: 'flag', p: [120, 210], color: '#00d084' }, { p: [62, 196], y0: 1, color: '#00d084' }, { type: 'hoop', p: [60, 150], r: 1.3, color: '#00d084' },
    { type: 'flag', p: [100, 105], color: '#00d084' }] },
  { name: 'River Run', about: 'Low over the water, under the bridge, then back over the east hills. Don\'t touch the water!', spawn: [riverX(175) - 26, 175], gates: [
    { p: river(140), abs: W_, w: 2.4, h: 2, color: '#2fd0ff' }, { p: river(75), abs: W_, w: 2.4, h: 2, color: '#2fd0ff' },
    { type: 'hoop', p: river(15), abs: W_ + 1.3, r: 1.3, color: '#2fd0ff' }, { p: [riverX(-35) - 8.5, -35], abs: W_, w: 2.4, h: 2.2, color: '#2fd0ff' },
    { p: river(-100), abs: W_, w: 2.4, h: 2, color: '#2fd0ff' }, { type: 'hoop', p: river(-165), abs: W_ + 1.3, r: 1.3, color: '#2fd0ff' },
    { type: 'flag', p: [338, -110], color: '#2fd0ff' }, { p: [352, 0], color: '#2fd0ff' }, { type: 'flag', p: [335, 95], color: '#2fd0ff' }] },
  { name: 'Club Spec Track', about: 'Laid out like a real club race: start arch, flag slalom, ladder, dive gate, hurdle and a split-S before the finish.', spawn: [86, -4], gates: [
    { type: 'arch', p: [88, -16], r: 3, color: '#00b3ff' }, { type: 'flag', p: [102, -30], color: '#ffd000' }, { type: 'flag', p: [88, -44], color: '#ffd000' },
    { type: 'flag', p: [102, -58], color: '#ffd000' }, { type: 'ladder', p: [118, -74], color: '#ff6a00' }, { type: 'dive', p: [126, -46], y0: 6, color: '#00b3ff' },
    { p: [122, -24], w: 3.2, h: 1.1, color: '#ff2f6d' }, { type: 'splits', p: [106, -4], color: '#ff6a00' }] },
  { name: 'Sky Rings', hidden: true, sprint: true, about: 'Challenge course', spawn: [0, 6], gates: [
    { type: 'hoop', p: [0, -20], abs: 4, r: 1.6, float: true, color: '#ffd000' }, { type: 'hoop', p: [12, -45], abs: 9, r: 1.6, float: true, color: '#ffd000' },
    { type: 'hoop', p: [40, -60], abs: 14, r: 1.6, float: true, color: '#ffd000' }, { type: 'hoop', p: [60, -30], abs: 20, r: 1.6, float: true, color: '#ffd000' },
    { type: 'hoop', p: [45, 5], abs: 12, r: 1.6, float: true, color: '#ffd000' }, { type: 'hoop', p: [10, 20], abs: 6, r: 1.6, float: true, color: '#ffd000' },
    { type: 'hoop', p: [-25, 0], abs: 10, r: 1.6, float: true, color: '#ffd000' }, { type: 'hoop', p: [-35, -35], abs: 3, r: 1.6, float: true, color: '#ffd000' }] },
  { name: 'Mountain Descent', about: 'Point-to-point: dive off the summit and chase the gates down the slope to the valley.', sprint: true, spawn: [-297, -360], gates: [
    { p: mtn(28, 6), y0: 1.4, color: '#ff5050' }, { type: 'hoop', p: mtn(65, -12), r: 1.4, y0: 2.8, color: '#ff5050' }, { type: 'flag', p: mtn(105, 12), w: 4, color: '#ff5050' },
    { p: mtn(150, -10), y0: 1.4, color: '#ff5050' }, { type: 'hoop', p: mtn(200, 12), r: 1.4, y0: 2.8, color: '#ff5050' }, { type: 'flag', p: mtn(255, -8), w: 4, color: '#ff5050' },
    { p: mtn(310, 4), w: 3, h: 2.4, color: '#ff5050' }] },
];
// ---- gaps + challenges in the valley
const BRX_ = 262 + 40 * Math.sin(-35 / 110);
const VALLEY_GAPS = [
  { name: 'Silo gap', p: [-102, 6, -44.25], yaw: Math.PI / 2, w: 3.2, h: 12 },
  { name: 'Bridge pier gap', p: [BRX_ - 8.5, 1.8, -35], yaw: 0, w: 15, h: 6, pts: 250 },
  { name: 'Bridge pier gap', p: [BRX_ + 8.5, 1.8, -35], yaw: 0, w: 15, h: 6, pts: 250 },
  { name: 'Bando first floor', p: [-55, 5.4, -75], yaw: Math.PI / 2, w: 13, h: 3, pts: 400 },
  { name: 'Bando ground floor', p: [-55, 1.7, -75], yaw: Math.PI / 2, w: 13, h: 3, pts: 300 },
  { name: 'Water tower legs', p: [55, 8, 25], yaw: 0, w: 4.6, h: 15, pts: 250 },
  { name: 'Water tower legs', p: [55, 8, 25], yaw: Math.PI / 2, w: 4.6, h: 15, pts: 250 },
  { name: 'Barn door', p: [-60, 2, 46], yaw: 0, w: 3, h: 4, pts: 300 },
  { name: 'Smokestack dive', p: [-95, 49, -100], flat: true, w: 8, h: 8, pts: 300 },
];
const VALLEY_CHALLENGES = [
  { id: 'v_rings', type: 'track', name: 'Sky rings', about: 'Fly through 8 floating rings over the field.', track: 'Sky Rings', medals: [22, 30, 42] },
  { id: 'v_dive', type: 'reach', name: 'Smokestack drop', about: 'Start on top of the 46 m smokestack and touch down on the launch pad.', start: { pos: [-95, 47.3, -100], yaw: -2.2 }, target: [0, 0], radius: 2.5, medals: [12, 18, 28] },
  { id: 'v_gaps', type: 'gaps', name: 'Gap hunter', about: 'Hit 4 different gaps (silos, bando, water tower, barn…) as fast as you can.', count: 4, start: { pos: [-30, 0, -62], yaw: Math.PI / 2 }, medals: [45, 70, 110] },
  { id: 'v_tricks', type: 'score', name: 'Trick attack', about: 'Score as many freestyle points as you can in 60 seconds.', time: 60, start: { pos: [0, 0, 0], yaw: 0 }, medals: [6000, 3500, 1500] },
  { id: 'v_land', type: 'land', name: 'Precision landing', about: 'Fly to the helipad behind the bando and land on it gently.', start: { pos: [0, 0, 0], yaw: 0 }, target: [-30, -95], radius: 1.4, medals: [14, 22, 35] },
];
// is (x, z) on or near a racing line? (keeps trees and rocks out of the way)
export function nearTrack(x, z, r, tracks = TRACKS) {
  for (const T of tracks) {
    const L = T.gates.map(g => g.p);
    if (T.sprint) L.unshift(T.spawn); else L.push(L[0]);
    for (let i = 0; i < L.length - 1; i++) {
      const [ax, az] = L[i], [bx, bz] = L[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      if (Math.hypot(x - ax - u * dx, z - az - u * dz) < r) return true;
    }
  }
  return false;
}

export function buildWorld(quality = 'high', mapId = 'valley', opts = {}) {
  const GS = opts.gateScale ?? 1.4; // gate size multiplier (bigger = easier)
  const MAP = MAPS[mapId] || MAPS.valley;
  const H = MAP.height, WL = MAP.water ?? -1000;
  const scene = new THREE.Scene();
  const SKY = new THREE.Color(MAP.sky || '#9fcdf0');
  scene.background = SKY;
  scene.fog = new THREE.Fog(SKY, MAP.fog ? MAP.fog[0] : 160, MAP.fog ? MAP.fog[1] : 950);
  const colliders = [];
  const R = rng(1234);

  // ---- lights
  const LT = MAP.light || {};
  const hemi = new THREE.HemisphereLight(LT.sky || '#d7ecff', LT.ground || '#56703a', LT.hemi ?? 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(LT.sunColor || '#fff3dc', LT.sun ?? 2.2);
  sun.position.set(60, 120, 40);
  if (quality === 'high') {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 400;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  }
  scene.add(sun); scene.add(sun.target);

  // ---- sky dome with gradient + clouds
  {
    const geo = new THREE.SphereGeometry(1800, 32, 16);
    const col = [], pos = geo.attributes.position;
    const top = new THREE.Color('#3f86d6'), hor = new THREE.Color('#cfe6f7'), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 1800; c.copy(hor).lerp(top, Math.pow(Math.max(0, y), 0.6)); col.push(c.r, c.g, c.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
    const cm = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#8a9bb0', fog: false, transparent: true, opacity: 0.92 });
    const cg = new THREE.SphereGeometry(1, 10, 7);
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2, d = 350 + R() * 900, y = 180 + R() * 160;
      const grp = new THREE.Group(); grp.position.set(Math.cos(a) * d, y, Math.sin(a) * d);
      for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(cg, cm); const s = 25 + R() * 35; m.scale.set(s * 1.6, s * 0.45, s); m.position.set((R() - 0.5) * 90, R() * 10, (R() - 0.5) * 50); grp.add(m); }
      scene.add(grp);
    }
  }

  // ---- terrain mesh: neutral detail texture, colour comes from vertex colours (grass / dirt / rock / sand / snow)
  const detail = canvasTex(512, (ctx, s) => noiseFill(ctx, s, '#d8d8d8', ['#bdbdbd', '#ececec', '#a9a9a9', '#cfcfcf', '#e6e6e6'], 11000), 1);
  {
    const size = MAP.size || 2400, seg = MAP.seg || 300;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * size / 4, uv.getY(i) * size / 4);
    const pos = geo.attributes.position;
    const MH = MAP.meshH || H;
    for (let i = 0; i < pos.count; i++) pos.setY(i, MH(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal, col = [];
    const C = k => new THREE.Color(k);
    const grassA = C('#5f8f3a'), grassB = C('#4b7a2c'), mown = C('#6a9c40'), dirt = C('#7a6a4a'), rock = C('#7d7a74'), rock2 = C('#9a968e'), sand = C('#b9a979'), snow = C('#f2f4f6'), c = new THREE.Color();
    const n2 = (x, z) => Math.sin(x * 0.013) * Math.cos(z * 0.011) + 0.6 * Math.sin(x * 0.031 + z * 0.027) + 0.4 * Math.cos(x * 0.05 - z * 0.07);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
      if (MAP.color) { MAP.color(c, x, y, z, 1 - ny); col.push(c.r, c.g, c.b); continue; }
      c.copy(grassA).lerp(grassB, 0.5 + 0.5 * Math.sin(n2(x, z) * 2));
      if (Math.hypot(x, z + 35) < 100) c.lerp(mown, 0.6);
      const slope = 1 - ny;
      if (slope > 0.12) c.lerp(dirt, Math.min(1, (slope - 0.12) * 4));
      if (slope > 0.3 || y > 95) c.lerp(rock, Math.min(1, Math.max((slope - 0.3) * 4, (y - 95) / 20)));
      if (y > 120) c.lerp(rock2, Math.min(1, (y - 120) / 15));
      if (y > 140 && slope < 0.45) c.lerp(snow, Math.min(1, (y - 140) / 6));
      if (y < WL + 1.2) c.lerp(sand, Math.min(1, (WL + 1.2 - y) / 1.2));
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: detail, vertexColors: true }));
    ground.receiveShadow = true; scene.add(ground);
    // mown stripes (valley race field)
    if (mapId === 'valley') {
    const stripe = new THREE.MeshLambertMaterial({ color: '#7fae52', transparent: true, opacity: 0.22, depthWrite: false });
    for (let i = -8; i <= 8; i += 2) { const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 180), stripe); m.rotation.x = -Math.PI / 2; m.position.set(i * 10, 0.01, -40); m.receiveShadow = true; scene.add(m); }
    }
    // water
    if (MAP.water != null) {
    const water = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshPhongMaterial({ color: '#2f6b8a', specular: '#9fd4ff', shininess: 90, transparent: true, opacity: 0.86 }));
    water.rotation.x = -Math.PI / 2; water.position.y = WL; water.receiveShadow = true; scene.add(water);
    if (MAP.waterColor) water.material.color.set(MAP.waterColor);
    }
  }

  const concreteTex = canvasTex(256, (ctx, s) => noiseFill(ctx, s, '#9c9a94', ['#86847e', '#b3b0a8', '#77756f', '#a7a49b'], 5000, rng(3), 2), 1);
  const rustTex = canvasTex(256, (ctx, s) => { noiseFill(ctx, s, '#888', ['#777', '#999', '#6a6a6a'], 1500, rng(5), 1); ctx.globalAlpha = 0.35; for (let x = 0; x < s; x += 16) { ctx.fillStyle = '#555'; ctx.fillRect(x, 0, 5, s); } ctx.globalAlpha = 1; }, 1);
  const mats = {
    concrete: new THREE.MeshLambertMaterial({ map: concreteTex }),
    pad: new THREE.MeshLambertMaterial({ color: '#2b2f36' }),
    trunk: new THREE.MeshLambertMaterial({ color: '#5a3d24' }),
    leaf: new THREE.MeshLambertMaterial({ color: '#2f6b2a' }),
    leaf2: new THREE.MeshLambertMaterial({ color: '#3d7d2e' }),
    metal: new THREE.MeshLambertMaterial({ color: '#8d949c' }),
    white: new THREE.MeshLambertMaterial({ color: '#e9e9e9' }),
  };
  const shadowy = o => { o.castShadow = true; o.receiveShadow = true; return o; };

  // ---- collider helpers
  // while building a race track, everything created is also captured so the track can be shown / hidden
  let cap = null;
  const addCol = c => { colliders.push(c); if (cap) cap.cols.push(c); return c; };
  const addObj = o => { scene.add(o); if (cap) cap.meshes.push(o); return o; };
  function addBox(cx, cy, cz, sx, sy, sz, yaw = 0, mat = mats.concrete, opts = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    addCol({ t: 'box', c: [cx, cy, cz], h: [hx, hy, hz], cs: Math.cos(yaw), sn: Math.sin(yaw), r: Math.hypot(hx, hy, hz), mu: opts.mu ?? 0.6 });
    if (mat) {
      let m;
      if (mat === mats.concrete || opts.tile) {
        const [tx, ty] = opts.tile || [2, 2];
        const geo = new THREE.BoxGeometry(sx, sy, sz);
        const uv = geo.attributes.uv, nrm = geo.attributes.normal;
        for (let i = 0; i < uv.count; i++) { // world-ish uv scale (1 tex = 2m)
          const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
          const a = nx > 0.5 ? sz : sx, b = ny > 0.5 ? sz : sy;
          uv.setXY(i, uv.getX(i) * a / tx, uv.getY(i) * b / ty);
        }
        m = new THREE.Mesh(geo, mat);
      } else m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(cx, cy, cz); m.rotation.y = yaw; addObj(shadowy(m)); return m;
    }
  }
  function addCyl(x, z, r, y0, y1, mat, seg = 12) {
    addCol({ t: 'cyl', c: [x, (y0 + y1) / 2, z], rad: r, y0, y1, r: Math.hypot(r, (y1 - y0) / 2), mu: 0.6 });
    if (mat) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, seg), mat); m.position.set(x, (y0 + y1) / 2, z); addObj(shadowy(m)); return m; }
  }
  function addSph(x, y, z, r) { addCol({ t: 'sph', c: [x, y, z], rad: r, r, mu: 0.9, soft: true }); }

  // ---- launch pad
  { const [px, pz] = MAP.pad || [0, 0], py = H(px, pz);
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.02, 2.2), mats.pad); m.position.set(px, py + 0.01, pz); m.receiveShadow = true; scene.add(m);
    const h = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 32), new THREE.MeshBasicMaterial({ color: '#f5d742' })); h.rotation.x = -Math.PI / 2; h.position.set(px, py + 0.025, pz); scene.add(h); }
  // ---- race gates (built per track, see TRACKS below)
  let gates = [];
  const texCache = {};
  function numberTex(n) {
    if (texCache[n]) return texCache[n];
    return texCache[n] = canvasTex(128, (ctx, s) => {
      ctx.fillStyle = n === 1 ? '#fff' : '#111'; ctx.fillRect(0, 0, s, s);
      if (n === 1) { ctx.fillStyle = '#111'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) ctx.fillRect(i * 16, j * 16, 16, 16); ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(10, 34, 108, 60); }
      ctx.fillStyle = '#fff'; ctx.font = 'bold 92px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), s / 2, s / 2 + 6);
    });
  }
  function sign(n, x, y, z, yaw, size = 0.55) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: numberTex(n), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = yaw; addObj(m);
  }
  // LED gates glow in their colour; the next gate lights up green
  const gateMat = (color, led) => new THREE.MeshLambertMaterial({ color: led ? '#222' : color, emissive: led ? color : '#000000', emissiveIntensity: led ? 1.2 : 1 });
  const gateBase = (o) => o.led ? (o.color || '#ff2f6d') : '#000000';
  const basis = yaw => { const cs = Math.cos(yaw), sn = Math.sin(yaw); return { cs, sn, fwd: [-sn, 0, -cs], right: [cs, 0, -sn] }; };
  // square gate. o: { y0 (bottom above ground) | abs (bottom world height), w, h, color, hang (no posts) }
  function frameGate(x, z, yaw, o = {}) {
    const t = o.led ? 0.18 : 0.12, w = o.w || 1.6, h = o.h || 1.6, mat = gateMat(o.color || '#ff6a00', o.led);
    const g0 = H(x, z), bot = o.abs ?? g0 + (o.y0 || 0);
    const { cs, sn, fwd, right } = basis(yaw);
    const loc = lx => [x + lx * cs, z - lx * sn];
    if (o.hang) {
      for (const side of [-1, 1]) { const [px, pz] = loc(side * (w / 2 + t / 2)); addBox(px, bot + h / 2, pz, t, h + 2 * t, t, yaw, mat); }
    } else {
      for (const side of [-1, 1]) { const [px, pz] = loc(side * (w / 2 + t / 2)); addBox(px, (g0 + bot + h + t) / 2, pz, t, bot + h + t - g0, t, yaw, mat); addBox(px, g0 + 0.04, pz, 0.14, 0.08, 0.9, yaw, mats.pad); }
    }
    addBox(x, bot + h + t / 2, z, w + 2 * t, t, t, yaw, mat);
    if (bot - g0 > 0.2 || o.hang) addBox(x, bot - t / 2, z, w + 2 * t, t, t, yaw, mat);
    const n = gates.length + 1;
    sign(n, x, bot + h + t + 0.32, z, yaw);
    gates.push({ c: [x, bot + h / 2, z], fwd, right, up: [0, 1, 0], w, h, mat, n, led: !!o.led, base: gateBase(o) });
  }
  // inflatable arch (start/finish and big sweepers at real race events). o: { r, color }
  function archGate(x, z, yaw, o = {}) {
    const r = o.r || 2.6, g0 = H(x, z), tube = Math.max(0.25, r * 0.12), mat = gateMat(o.color || '#ff2f6d', o.led);
    const { cs, sn, fwd, right } = basis(yaw);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 36, Math.PI), mat); arch.position.set(x, g0, z); arch.rotation.y = yaw; addObj(shadowy(arch));
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, tube * 1.02, 6, 36, Math.PI), new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
    band.scale.set(1, 1, 0.25); band.position.copy(arch.position); band.rotation.y = yaw; addObj(band);
    for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * Math.PI, lx = Math.cos(a) * r, ly = Math.sin(a) * r, seg = Math.PI * r / 12;
      addBox(x + lx * cs, g0 + ly, z - lx * sn, Math.abs(Math.sin(a)) * seg + tube * 2, Math.abs(Math.cos(a)) * seg + tube * 2, tube * 2, yaw, null); }
    for (const sd of [-1, 1]) addBox(x + sd * r * cs, g0 + 0.15, z - sd * r * sn, tube * 3, 0.3, tube * 3, yaw, mats.pad);
    const n = gates.length + 1;
    sign(n, x, g0 + r + tube + 0.45, z, yaw, 0.8);
    gates.push({ c: [x, g0 + r * 0.45, z], fwd, right, up: [0, 1, 0], w: 2 * r * 0.85, h: r * 0.9, mat, n, led: !!o.led, base: gateBase(o) });
  }
  // round hoop on a stand. o: { y0 = height of hoop centre above ground, r }
  function hoopGate(x, z, yaw, o = {}) {
    const r = o.r || 1.1, g0 = H(x, z), cy = o.abs ?? g0 + Math.max(o.y0 || 0, r + 0.6), mat = gateMat(o.color || '#00b3ff', o.led);
    const { cs, sn, fwd, right } = basis(yaw);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 8, 40), mat); ring.position.set(x, cy, z); ring.rotation.y = yaw; addObj(shadowy(ring));
    for (let k = 0; k < 14; k++) { // collision: short segments around the ring
      const a = (k + 0.5) / 14 * Math.PI * 2, lx = Math.cos(a) * r, ly = Math.sin(a) * r, seg = 2 * Math.PI * r / 14;
      addBox(x + lx * cs, cy + ly, z - lx * sn, Math.abs(Math.sin(a)) * seg + 0.14, Math.abs(Math.cos(a)) * seg + 0.14, 0.14, yaw, null);
    }
    if (!o.float) addCyl(x, z, 0.045, g0 - 0.5, cy - r, mats.metal, 6);
    const n = gates.length + 1;
    sign(n, x, cy + r + 0.35, z, yaw);
    if (!o.float) addBox(x, cy + r + 0.08, z, 0.03, 0.08, 0.03, yaw, mats.metal);
    gates.push({ c: [x, cy, z], fwd, right, up: [0, 1, 0], w: 2 * r, h: 2 * r, round: r, mat, n, led: !!o.led, base: gateBase(o) });
  }
  // two flag poles: fly between them. o: { w (gap), color }
  function flagGate(x, z, yaw, o = {}) {
    const w = o.w || 3.2, g0 = H(x, z), FH = 3.4, mat = gateMat(o.color || '#ff2f6d');
    const { cs, sn, fwd, right } = basis(yaw);
    for (const side of [-1, 1]) {
      const px = x + side * w / 2 * cs, pz = z - side * w / 2 * sn;
      addCyl(px, pz, 0.04, g0 - 0.3, g0 + FH, mats.metal, 6);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.2), new THREE.MeshLambertMaterial({ color: o.color || '#ff2f6d', emissive: '#000000', side: THREE.DoubleSide }));
      flag.position.set(px - side * 0.3 * cs, g0 + FH - 1.15, pz + side * 0.3 * sn); flag.rotation.y = yaw; addObj(flag);
      if (side === -1) var flagMat = flag.material; // highlight one flag when this gate is next
    }
    const n = gates.length + 1;
    sign(n, x + w / 2 * cs, g0 + FH + 0.4, z - w / 2 * sn, yaw, 0.5);
    gates.push({ c: [x, g0 + FH / 2, z], fwd, right, up: [0, 1, 0], w: w - 0.1, h: FH, mat: flagMat, n, base: '#000000' });
  }
  // horizontal gate on a scaffold: dive down through it. o: { y0 = height above ground }
  function diveGate(x, z, o = {}) {
    const t = o.led ? 0.16 : 0.12, w = o.w || 1.8, g0 = H(x, z), y = g0 + (o.y0 || 7), mat = gateMat(o.color || '#00b3ff', o.led);
    addBox(x, y, z - w / 2 - t / 2, w + 2 * t, t, t, 0, mat); addBox(x, y, z + w / 2 + t / 2, w + 2 * t, t, t, 0, mat);
    addBox(x - w / 2 - t / 2, y, z, t, t, w, 0, mat); addBox(x + w / 2 + t / 2, y, z, t, t, w, 0, mat);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(x + sx * (w / 2 + t), z + sz * (w / 2 + t), 0.05, g0 - 0.3, y - t / 2, mats.metal, 6);
    const n = gates.length + 1;
    sign(n, x, y + 0.45, z - w / 2 - t, 0, 0.6);
    gates.push({ c: [x, y, z], fwd: [0, -1, 0], right: [1, 0, 0], up: [0, 0, -1], w, h: w, mat, n, led: !!o.led, base: gateBase(o) });
  }

  // ---- trees (instanced) helper: list of { x, z, y, h, pine }
  function plantTrees(trees, leafA = mats.leaf, leafB = mats.leaf2) {
    if (!trees.length) return;
    const trunkG = new THREE.CylinderGeometry(0.18, 0.28, 1, 7); trunkG.translate(0, 0.5, 0);
    const pineG = new THREE.ConeGeometry(1, 1, 8); pineG.translate(0, 0.5, 0);
    const roundG = new THREE.IcosahedronGeometry(1, 1);
    const pines = trees.filter(t => t.pine), rounds = trees.filter(t => !t.pine);
    const trunkI = new THREE.InstancedMesh(trunkG, mats.trunk, trees.length);
    const pineI = new THREE.InstancedMesh(pineG, leafA, Math.max(1, pines.length));
    const roundI = new THREE.InstancedMesh(roundG, leafB, Math.max(1, rounds.length));
    pineI.count = pines.length; roundI.count = rounds.length;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let pi = 0, ri = 0;
    trees.forEach((t, i) => {
      const th = t.pine ? t.h * 0.3 : t.h * 0.45;
      const y0 = t.y; m4.compose(p.set(t.x, y0 - 0.3, t.z), q.identity(), s.set(1 + t.h * 0.03, th + 0.8, 1 + t.h * 0.03)); trunkI.setMatrixAt(i, m4);
      addCyl(t.x, t.z, 0.25 + t.h * 0.008, y0 - 2, y0 + th + 0.4, null);
      if (t.pine) {
        const cr = t.h * 0.22;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.x);
        m4.compose(p.set(t.x, y0 + th, t.z), q, s.set(cr, t.h - th, cr)); pineI.setMatrixAt(pi++, m4);
        addSph(t.x, y0 + th + (t.h - th) * 0.25, t.z, cr * 0.75); addSph(t.x, y0 + th + (t.h - th) * 0.6, t.z, cr * 0.42);
      } else {
        const cr = t.h * 0.33;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.z);
        m4.compose(p.set(t.x, y0 + th + cr * 0.7, t.z), q, s.set(cr, cr * 0.85, cr)); roundI.setMatrixAt(ri++, m4);
        addSph(t.x, y0 + th + cr * 0.7, t.z, cr * 0.85);
      }
    });
    for (const im of [trunkI, pineI, roundI]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
  }
  let SPOTS = MAP.spots || [];
  const movers = []; // moving scenery (traffic): { update(dt) }
  const K = { THREE, scene, R, mats, H, WL, movers, addBox, addCyl, addSph, addObj, addCol, shadowy, canvasTex, noiseFill, rng, plantTrees, concreteTex, rustTex, quality };
  if (mapId !== 'valley') MAP.scenery(K);
  else {
  addBox(4, 0.38, 3, 1.8, 0.05, 0.8, 0.3, mats.white); // table
  for (const [dx, dz] of [[-0.8, -0.3], [0.8, -0.3], [-0.8, 0.3], [0.8, 0.3]]) { const cs = Math.cos(0.3), sn = Math.sin(0.3); addCyl(4 + dx * cs + dz * sn, 3 - dx * sn + dz * cs, 0.02, 0, 0.36, mats.metal, 5); }
  { // pop-up tent
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.0, 4, 1, true), new THREE.MeshLambertMaterial({ color: '#d33a2c', side: THREE.DoubleSide }));
    tent.position.set(4, 2.9, 3); tent.rotation.y = Math.PI / 4 + 0.3; scene.add(shadowy(tent));
    colliders.push({ t: 'box', c: [4, 2.9, 3], h: [1.6, 0.5, 1.6], cs: Math.cos(0.3), sn: Math.sin(0.3), r: 2.3, mu: 0.5 });
    for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) { const cs = Math.cos(0.3), sn = Math.sin(0.3); addCyl(4 + dx * cs + dz * sn, 3 - dx * sn + dz * cs, 0.03, 0, 2.4, mats.metal, 5); }
  }

  // ---- bando (abandoned concrete building)
  const BX = -55, BZ = -75;
  {
    const L = 24, Wd = 14, fl = 3.6, slab = 0.3;
    for (let lvl = 1; lvl <= 2; lvl++) {
      const y = lvl * fl;
      // slab with a hole (stair void)
      addBox(BX - 3, y, BZ, L - 6, slab, Wd);
      addBox(BX + L / 2 - 1.5, y, BZ - Wd / 4 - 0.25, 3, slab, Wd / 2 - 0.5);
    }
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++) addBox(BX - L / 2 + i * L / 4, fl, BZ - Wd / 2 + j * Wd / 2, 0.45, fl * 2, 0.45);
    // back wall with windows (ground + first floor)
    for (let lvl = 0; lvl < 2; lvl++) {
      const y0 = lvl * fl + slab / 2;
      for (let i = 0; i < 4; i++) {
        const x0 = BX - L / 2 + i * L / 4;
        addBox(x0 + 0.8, y0 + (fl - slab) / 2, BZ + Wd / 2, 1.6, fl - slab, 0.25);
        addBox(x0 + L / 4 - 0.8, y0 + (fl - slab) / 2, BZ + Wd / 2, 1.6, fl - slab, 0.25);
        addBox(x0 + L / 8, y0 + 0.5, BZ + Wd / 2, L / 4 - 3.2, 1.0, 0.25);
        addBox(x0 + L / 8, y0 + fl - slab - 0.35, BZ + Wd / 2, L / 4 - 3.2, 0.7, 0.25);
      }
    }
    // side wall with a doorway
    addBox(BX - L / 2, fl / 2, BZ + 3.5, 0.25, fl, 7);
    addBox(BX - L / 2, fl - 0.5, BZ - 3.5, 0.25, 1.0, 7);
    // rubble
    for (let i = 0; i < 8; i++) addBox(BX + (R() - 0.5) * L, 0.2, BZ + (R() - 0.5) * Wd, 0.5 + R(), 0.4, 0.5 + R(), R() * 3);
  }

  // ---- containers
  const contCols = ['#b8452e', '#2e6fb8', '#d9a21b', '#3a8a4f', '#7a7f87'];
  const contMat = contCols.map(c => new THREE.MeshLambertMaterial({ color: c, map: rustTex }));
  const container = (x, y, z, yaw, k) => addBox(x, y + 1.3, z, 2.45, 2.6, 6.1, yaw, contMat[k % contMat.length]);
  container(30, 0, -30, 0.2, 0); container(33, 0, -30, 0.2, 1); container(31.5, 2.6, -30.3, 0.2, 2);
  container(-25, 0, -10, 1.4, 3); container(-24, 0, -16, 1.4, 4);
  container(70, 0, -95, -0.4, 1); container(70, 2.6, -95, -0.4, 0); container(73, 0, -96, -0.4, 2);

  // ---- water tower (dive spot)
  {
    const X = 55, Z = 25, TH = 16;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) addCyl(X + sx * 2.5, Z + sz * 2.5, 0.22, 0, TH, mats.metal, 8);
    for (let y = 4; y < TH; y += 4) { addBox(X, y, Z - 2.5, 5, 0.12, 0.12, 0, mats.metal); addBox(X, y, Z + 2.5, 5, 0.12, 0.12, 0, mats.metal); addBox(X - 2.5, y, Z, 0.12, 0.12, 5, 0, mats.metal); addBox(X + 2.5, y, Z, 0.12, 0.12, 5, 0, mats.metal); }
    addCyl(X, Z, 3.6, TH, TH + 5, new THREE.MeshLambertMaterial({ color: '#d6d2c4' }), 20);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.8, 1.6, 20), new THREE.MeshLambertMaterial({ color: '#8a3b2b' })); roof.position.set(X, TH + 5.8, Z); scene.add(shadowy(roof));
    colliders.push({ t: 'cyl', c: [X, TH + 5.5, Z], rad: 2.4, y0: TH + 5, y1: TH + 6.4, r: 3, mu: 0.6 });
  }

  // ---- old barn
  {
    const X = -60, Z = 40;
    const wall = new THREE.MeshLambertMaterial({ color: '#8b3a2b' });
    addBox(X, 3, Z - 6, 12, 6, 0.3, 0, wall); addBox(X - 6, 3, Z, 0.3, 6, 12, 0, wall); addBox(X + 6, 3, Z, 0.3, 6, 12, 0, wall);
    addBox(X - 3.75, 3, Z + 6, 4.5, 6, 0.3, 0, wall); addBox(X + 3.75, 3, Z + 6, 4.5, 6, 0.3, 0, wall); addBox(X, 5, Z + 6, 3, 2, 0.3, 0, wall);
    const roofM = new THREE.MeshLambertMaterial({ color: '#4a4f55' });
    for (const s of [-1, 1]) { const m = addBox(X + s * 3.2, 7.4, Z, 7.2, 0.15, 12.8, 0, roofM); m.rotation.z = -s * 0.6; colliders.pop(); colliders.push({ t: 'box', c: [X + s * 3, 7.2, Z], h: [3.2, 1.4, 6.4], cs: 1, sn: 0, r: 7.3, mu: 0.6 }); }
  }

  // ---- industrial bando extras: smokestack + silos
  const brick = new THREE.MeshLambertMaterial({ color: '#8c4a36' });
  addCyl(-95, -100, 2.4, 0, 46, brick, 16);
  addCyl(-95, -100, 2.7, 46, 47.2, mats.concrete, 16);
  for (const [x, z] of [[-102, -50], [-102, -38.5]]) {
    addCyl(x, z, 4, 0, 18, new THREE.MeshLambertMaterial({ color: '#b9bcc0', map: rustTex }), 20);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.metal); dome.position.set(x, 18, z); scene.add(shadowy(dome));
    addSph(x, 18, z, 4);
  }
  addBox(-102, 14, -44.25, 1.2, 0.8, 3.5, 0, mats.metal); // catwalk between silos

  // ---- river bridge (fly under it, between the piers)
  const BRZ = -35, BRX = riverX(BRZ);
  {
    addBox(BRX, 6, BRZ, 70, 0.8, 7, 0, mats.concrete);
    for (const sz of [-1, 1]) addBox(BRX, 6.9, BRZ + sz * 3.4, 70, 1, 0.2, 0, mats.metal);
    for (const dx of [-17, 0, 17]) for (const sz of [-1, 1]) addCyl(BRX + dx, BRZ + sz * 2.2, 0.9, -6, 5.6, mats.concrete, 10);
  }

  // ---- power lines across the hills
  const PLZ = 178;
  {
    const lattice = new THREE.MeshBasicMaterial({ color: '#59606a', wireframe: true });
    const towerG = new THREE.CylinderGeometry(0.7, 2.4, 26, 4, 8, true); towerG.rotateY(Math.PI / 4); towerG.translate(0, 13, 0);
    const xs = []; for (let x = -520; x <= 520; x += 80) xs.push(x);
    const tips = [[-5.5, 20], [5.5, 20], [-3.5, 24.5], [3.5, 24.5]];
    const lineMat = new THREE.LineBasicMaterial({ color: '#1b1d20' });
    xs.forEach((x, i) => {
      const b = H(x, PLZ);
      if (b < WL) return;
      const t = new THREE.Mesh(towerG, lattice); t.position.set(x, b, PLZ); scene.add(t);
      addBox(x, b + 20, PLZ, 0.5, 0.5, 12, 0, mats.metal); addBox(x, b + 24.5, PLZ, 0.5, 0.5, 8, 0, mats.metal);
      colliders.push({ t: 'cyl', c: [x, b + 10, PLZ], rad: 1.7, y0: b - 1, y1: b + 26, r: 14, mu: 0.6 });
      const x2 = xs[i + 1]; if (x2 === undefined) return;
      const b2 = H(x2, PLZ); if (b2 < WL) return;
      for (const [oz, oy] of tips) {
        const pts = [], N = 12;
        for (let k = 0; k <= N; k++) { const u = k / N; pts.push(new THREE.Vector3(x + (x2 - x) * u, b + oy + (b2 - b) * u - 3.5 * 4 * u * (1 - u), PLZ + oz)); }
        scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
        for (let k = 0; k < N; k++) { const p0 = pts[k], p1 = pts[k + 1]; addBox((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, PLZ + oz, p1.x - p0.x, Math.abs(p1.y - p0.y) + 0.25, 0.25, 0, null); }
      }
    });
  }

  // ---- boulders on the mountain
  {
    const rg = new THREE.DodecahedronGeometry(1, 0), rm = new THREE.MeshLambertMaterial({ color: '#8a867e', flatShading: true });
    for (let i = 0; i < 70; i++) {
      const a = R() * Math.PI * 2, d = 40 + R() * 220, x = MOUNT[0] + Math.cos(a) * d, z = MOUNT[1] + Math.sin(a) * d;
      const y = H(x, z); if (y < 3 || nearTrack(x, z, 9)) continue;
      const r = 1 + R() * 3.5;
      const m = new THREE.Mesh(rg, rm); m.position.set(x, y + r * 0.3, z); m.scale.set(r, r * 0.8, r * 1.1); m.rotation.set(R() * 3, R() * 3, 0); scene.add(shadowy(m));
      addSph(x, y + r * 0.3, z, r * 0.9);
    }
  }

  // ---- trees (instanced): woods on the hills, a dense forest to the south, pines on the mountain
  SPOTS = [
    { name: 'Race field', pos: [0, 0, 0], yaw: 0 },
    { name: 'Bando & factory', pos: [-30, 0, -62], yaw: Math.PI / 2 },
    { name: 'Mountain summit', pos: [-297, 0, -360], yaw: Math.atan2(-297, -325) }, // faces the valley and the field
    { name: 'River bridge', pos: [BRX - 42, 0, BRZ + 14], yaw: -Math.PI / 2 },
    { name: 'Forest clearing', pos: [60, 0, 300], yaw: 0 },
    { name: 'Power lines', pos: [-150, 0, 225], yaw: 0 },
  ];
  const trees = [];
  const avoid = [[0, 0, 14], [0, -40, 30], [BX, BZ, 18], [55, 25, 9], [-60, 40, 11], [30, -30, 7], [70, -95, 8], [-25, -13, 7], [-95, -100, 6], [-102, -44, 14], [BRX, BRZ, 40]];
  for (const sp of SPOTS) avoid.push([sp.pos[0], sp.pos[2], 14]);
  let tries = 0;
  const forest = (x, z) => 0.5 + 0.35 * Math.sin(x * 0.019 + 1) * Math.cos(z * 0.023) + 0.25 * Math.sin(x * 0.007 - z * 0.011) + (z > 200 ? 0.45 : 0);
  while (trees.length < 1100 && tries++ < 30000) {
    const a = R() * Math.PI * 2, d = 25 + Math.pow(R(), 0.8) * 560;
    const x = Math.cos(a) * d, z = Math.sin(a) * d - 35;
    const fd = Math.hypot(x, z + 35);
    if (fd < 125 && R() < 0.9) continue; // field mostly open
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar)) continue;
    if (Math.abs(z - PLZ) < 14) continue; // cleared power-line corridor
    if (nearTrack(x, z, fd < 125 ? 6 : 4.5)) continue; // racing lines stay flyable (tight tree gaps in the woods)
    const y = H(x, z);
    if (y < WL + 0.8 || y > 118) continue;
    const sl = Math.abs(H(x + 2, z) - y) + Math.abs(H(x, z + 2) - y);
    if (sl > 3) continue;
    if (fd > 125 && R() > forest(x, z)) continue;
    trees.push({ x, z, y, h: 6 + R() * 11, pine: y > 40 || R() < 0.5 });
  }
  // a few lone trees in the field to dodge
  for (const [x, z] of [[-12, -55], [26, 4], [-30, -38], [8, -88]]) if (!nearTrack(x, z, 3)) trees.push({ x, z, y: 0, h: 8 + R() * 3, pine: false });
  plantTrees(trees);

  // ---- distant hills (scenery only)
  {
    const hm = new THREE.MeshLambertMaterial({ color: '#5c7a52', flatShading: true });
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * Math.PI * 2 + R() * 0.2, d = 900 + R() * 300;
      const m = new THREE.Mesh(new THREE.ConeGeometry(120 + R() * 150, 60 + R() * 120, 7), hm);
      m.position.set(Math.cos(a) * d, H(Math.cos(a) * d, Math.sin(a) * d) - 4, Math.sin(a) * d); scene.add(m);
    }
  }

  } // end valley scenery

  // ---- build every race track; only the selected one is shown and solid
  const tracks = MAP.tracks.map(T => {
    cap = { cols: [], meshes: [] }; gates = [];
    const L = T.gates, N = L.length;
    const list = [];
    L.forEach((g, i) => {
      let yaw = g.yaw;
      if (yaw === undefined) { // face along the racing line: from previous gate towards next
        const a = T.sprint && i === 0 ? T.spawn : L[(i + N - 1) % N].p, c = T.sprint && i === N - 1 ? g.p.map((v, k) => 2 * v - L[i - 1].p[k]) : L[(i + 1) % N].p;
        yaw = Math.atan2(-(c[0] - a[0]), -(c[1] - a[1]));
      }
      const k = g.hang || g.fixed ? 1 : GS;
      const sc = { ...g, yaw };
      if (g.type === 'hoop') sc.r = (g.r || 1.1) * k;
      else if (g.type === 'flag') sc.w = (g.w || 3.2) * k;
      else if (g.type === 'dive') sc.w = (g.w || 1.8) * k;
      else if (g.type === 'arch') sc.r = (g.r || 2.6) * Math.min(k, 1.2);
      else { sc.w = (g.w || 1.6) * k; sc.h = (g.h || 1.6) * k; }
      if (g.type === 'ladder') { // three stacked gates: up through the bottom, back through the middle, out the top
        const step = sc.h + 0.35;
        for (let j = 0; j < 3; j++) list.push({ ...sc, type: 'gate', y0: (g.y0 || 0) + j * step, yaw: yaw + (j % 2) * Math.PI });
      } else if (g.type === 'splits') { // split-S: through the top one way, roll and dive back under through the bottom
        list.push({ ...sc, type: 'gate', y0: (g.y0 || 0) + sc.h + 0.8 }); list.push({ ...sc, type: 'gate', y0: g.y0 || 0, yaw: yaw + Math.PI });
      } else list.push(sc);
    });
    list.forEach(g => {
      const yaw = g.yaw;
      const kind = g.type || 'gate';
      if (kind === 'gate') frameGate(g.p[0], g.p[1], yaw, g);
      else if (kind === 'hoop') hoopGate(g.p[0], g.p[1], yaw, g);
      else if (kind === 'flag') flagGate(g.p[0], g.p[1], yaw, g);
      else if (kind === 'dive') diveGate(g.p[0], g.p[1], g);
      else if (kind === 'arch') archGate(g.p[0], g.p[1], yaw, g);
    });
    // a little length estimate for medal times
    let len = 0; for (let i = 1; i < gates.length; i++) len += Math.hypot(...[0, 1, 2].map(k => gates[i].c[k] - gates[i - 1].c[k]));
    if (!T.sprint && gates.length > 1) len += Math.hypot(...[0, 1, 2].map(k => gates[0].c[k] - gates[gates.length - 1].c[k]));
    const g1 = L[0].p, sp = T.spawn;
    const tr = { name: T.name, about: T.about, sprint: !!T.sprint, gates, cols: cap.cols, meshes: cap.meshes, len, hidden: !!T.hidden,
      spot: { name: T.name, pos: [sp[0], 0, sp[1]], yaw: Math.atan2(-(g1[0] - sp[0]), -(g1[1] - sp[1])) } };
    cap = null;
    return tr;
  });

  // ---- named gaps for freestyle scoring (invisible two-way triggers)
  const gaps = (MAP.gaps || []).map(g => {
    const yaw = g.yaw || 0, cs = Math.cos(yaw), sn = Math.sin(yaw);
    if (g.flat) return { name: g.name, c: g.p, fwd: [0, -1, 0], right: [cs, 0, -sn], up: [sn, 0, cs], w: g.w, h: g.h, pts: g.pts || 300 };
    return { name: g.name, c: g.p, fwd: [-sn, 0, -cs], right: [cs, 0, -sn], up: [0, 1, 0], w: g.w, h: g.h, pts: g.pts || 300 };
  });

  // nearby-collider query
  const world = {
    map: mapId, mapName: MAP.name, gaps, challenges: MAP.challenges || [],
    update(dt) { for (const m of movers) m.update(dt); },
    scene, sun, colliders, gates: [], tracks, nearby: [], track: -1,
    setTrack(i) {
      this.track = i;
      tracks.forEach((t, k) => { const on = k === i; t.meshes.forEach(m => m.visible = on); t.cols.forEach(c => c.off = !on); });
      this.gates = i >= 0 ? tracks[i].gates : [];
    },
    spawn: { pos: [0, 0.03, 0], yaw: 0 }, spots: SPOTS, water: WL,
    height: terrainH,
    ground(p) { // terrain contact for a point
      const h = H(p[0], p[2]);
      if (p[1] >= h) return null;
      const e = 0.4, hx = H(p[0] + e, p[2]) - H(p[0] - e, p[2]), hz = H(p[0], p[2] + e) - H(p[0], p[2] - e);
      const nx = -hx / (2 * e), nz = -hz / (2 * e), l = Math.hypot(nx, 1, nz);
      return { d: (h - p[1]) / l, n: [nx / l, 1 / l, nz / l], mu: 0.7 };
    },
    pilot: MAP.pilot || [1.2, 1.7, 5.5],
    updateNearby(p, rad) {
      const out = this.nearby; out.length = 0;
      for (const c of colliders) {
        if (c.off) continue;
        const dx = c.c[0] - p[0], dy = c.c[1] - p[1], dz = c.c[2] - p[2], rr = c.r + rad;
        if (dx * dx + dy * dy + dz * dz < rr * rr) out.push(c);
      }
    },
    penetrate(c, p) {
      if (c.t === 'box') {
        const dx = p[0] - c.c[0], dy = p[1] - c.c[1], dz = p[2] - c.c[2];
        const lx = dx * c.cs - dz * c.sn, lz = dx * c.sn + dz * c.cs; // into box local (inverse yaw)
        const ox = c.h[0] - Math.abs(lx), oy = c.h[1] - Math.abs(dy), oz = c.h[2] - Math.abs(lz);
        if (ox <= 0 || oy <= 0 || oz <= 0) return null;
        let nlx = 0, nly = 0, nlz = 0, d;
        if (ox < oy && ox < oz) { d = ox; nlx = Math.sign(lx) || 1; } else if (oy < oz) { d = oy; nly = Math.sign(dy) || 1; } else { d = oz; nlz = Math.sign(lz) || 1; }
        return { d, n: [nlx * c.cs + nlz * c.sn, nly, -nlx * c.sn + nlz * c.cs], mu: c.mu };
      }
      if (c.t === 'cyl') {
        if (p[1] < c.y0 || p[1] > c.y1) return null;
        const dx = p[0] - c.c[0], dz = p[2] - c.c[2], r = Math.hypot(dx, dz);
        if (r >= c.rad) return null;
        const side = c.rad - r, top = c.y1 - p[1], bot = p[1] - c.y0;
        if (top < side && top < bot) return { d: top, n: [0, 1, 0], mu: c.mu };
        if (bot < side && c.y0 > 0.05) return { d: bot, n: [0, -1, 0], mu: c.mu };
        return { d: side, n: r > 1e-6 ? [dx / r, 0, dz / r] : [1, 0, 0], mu: c.mu };
      }
      if (c.t === 'sph') {
        const dx = p[0] - c.c[0], dy = p[1] - c.c[1], dz = p[2] - c.c[2], r = Math.hypot(dx, dy, dz);
        if (r >= c.rad) return null;
        return { d: c.rad - r, n: r > 1e-6 ? [dx / r, dy / r, dz / r] : [0, 1, 0], mu: c.mu, soft: true };
      }
      return null;
    },
  };
  return world;
}

export const MAPS = {
  valley: { name: 'Valley', about: 'Race field, bando & factory, hills, mountain, river and power lines.', height: terrainH, water: WATER, tracks: TRACKS, gaps: VALLEY_GAPS, challenges: VALLEY_CHALLENGES },
  ...MAPS_EXTRA,
};
