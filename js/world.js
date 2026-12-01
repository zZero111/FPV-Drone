// The flying field: scenery, colliders and race gates.
import * as THREE from '../lib/three.module.min.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
function noiseFill(ctx, size, base, vary, count, r = rng(7), rad = 2) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    const v = vary[Math.floor(r() * vary.length)];
    ctx.fillStyle = v; ctx.globalAlpha = 0.25 + r() * 0.5;
    const x = r() * size, y = r() * size, s = 0.5 + r() * rad;
    ctx.fillRect(x, y, s, s * (0.6 + r() * 2.5));
  }
  ctx.globalAlpha = 1;
}

export function buildWorld(quality = 'high') {
  const scene = new THREE.Scene();
  const SKY = new THREE.Color('#9fcdf0');
  scene.background = SKY;
  scene.fog = new THREE.Fog(SKY, 160, 950);
  const colliders = [];
  const R = rng(1234);

  // ---- lights
  const hemi = new THREE.HemisphereLight('#d7ecff', '#56703a', 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff3dc', 2.2);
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

  // ---- ground with texture + large-scale colour variation
  const grass = canvasTex(512, (ctx, s) => noiseFill(ctx, s, '#5f8f3a', ['#4d7a2e', '#6fa246', '#86b158', '#3f6826', '#7a9a45'], 9000), 1);
  {
    const size = 2400, seg = 120;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * size / 4, uv.getY(i) * size / 4);
    const pos = geo.attributes.position, col = [];
    const n2 = (x, z) => Math.sin(x * 0.013) * Math.cos(z * 0.011) + 0.6 * Math.sin(x * 0.031 + z * 0.027) + 0.4 * Math.cos(x * 0.05 - z * 0.07);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let v = 0.86 + 0.12 * n2(x, z);
      const d = Math.hypot(x, z + 40);
      if (d < 95) v *= 1.06; // mown field
      col.push(v * 0.98, v, v * 0.9);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: grass, vertexColors: true }));
    ground.receiveShadow = true; scene.add(ground);
    // mown stripes
    const stripe = new THREE.MeshLambertMaterial({ color: '#7fae52', transparent: true, opacity: 0.22, depthWrite: false });
    for (let i = -8; i <= 8; i += 2) { const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 180), stripe); m.rotation.x = -Math.PI / 2; m.position.set(i * 10, 0.01, -40); m.receiveShadow = true; scene.add(m); }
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
  function addBox(cx, cy, cz, sx, sy, sz, yaw = 0, mat = mats.concrete, opts = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    colliders.push({ t: 'box', c: [cx, cy, cz], h: [hx, hy, hz], cs: Math.cos(yaw), sn: Math.sin(yaw), r: Math.hypot(hx, hy, hz), mu: opts.mu ?? 0.6 });
    if (mat) {
      let m;
      if (mat === mats.concrete || opts.uvScale) {
        const geo = new THREE.BoxGeometry(sx, sy, sz);
        const uv = geo.attributes.uv, nrm = geo.attributes.normal;
        for (let i = 0; i < uv.count; i++) { // world-ish uv scale (1 tex = 2m)
          const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
          const a = nx > 0.5 ? sz : sx, b = ny > 0.5 ? sz : sy;
          uv.setXY(i, uv.getX(i) * a / 2, uv.getY(i) * b / 2);
        }
        m = new THREE.Mesh(geo, mat);
      } else m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(cx, cy, cz); m.rotation.y = yaw; scene.add(shadowy(m)); return m;
    }
  }
  function addCyl(x, z, r, y0, y1, mat, seg = 12) {
    colliders.push({ t: 'cyl', c: [x, (y0 + y1) / 2, z], rad: r, y0, y1, r: Math.hypot(r, (y1 - y0) / 2), mu: 0.6 });
    if (mat) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, seg), mat); m.position.set(x, (y0 + y1) / 2, z); scene.add(shadowy(m)); return m; }
  }
  function addSph(x, y, z, r) { colliders.push({ t: 'sph', c: [x, y, z], rad: r, r, mu: 0.9, soft: true }); }

  // ---- launch pad + pilot area
  { const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.02, 2.2), mats.pad); m.position.set(0, 0.01, 0); m.receiveShadow = true; scene.add(m);
    const h = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 32), new THREE.MeshBasicMaterial({ color: '#f5d742' })); h.rotation.x = -Math.PI / 2; h.position.y = 0.025; scene.add(h); }
  addBox(4, 0.38, 3, 1.8, 0.05, 0.8, 0.3, mats.white); // table
  for (const [dx, dz] of [[-0.8, -0.3], [0.8, -0.3], [-0.8, 0.3], [0.8, 0.3]]) { const cs = Math.cos(0.3), sn = Math.sin(0.3); addCyl(4 + dx * cs + dz * sn, 3 - dx * sn + dz * cs, 0.02, 0, 0.36, mats.metal, 5); }
  { // pop-up tent
    const tent = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.0, 4, 1, true), new THREE.MeshLambertMaterial({ color: '#d33a2c', side: THREE.DoubleSide }));
    tent.position.set(4, 2.9, 3); tent.rotation.y = Math.PI / 4 + 0.3; scene.add(shadowy(tent));
    colliders.push({ t: 'box', c: [4, 2.9, 3], h: [1.6, 0.5, 1.6], cs: Math.cos(0.3), sn: Math.sin(0.3), r: 2.3, mu: 0.5 });
    for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) { const cs = Math.cos(0.3), sn = Math.sin(0.3); addCyl(4 + dx * cs + dz * sn, 3 - dx * sn + dz * cs, 0.03, 0, 2.4, mats.metal, 5); }
  }

  // ---- race gates
  const gates = [];
  const gateGroup = new THREE.Group(); scene.add(gateGroup);
  function numberTex(n) {
    return canvasTex(128, (ctx, s) => { ctx.fillStyle = '#111'; ctx.fillRect(0, 0, s, s); ctx.fillStyle = '#fff'; ctx.font = 'bold 92px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), s / 2, s / 2 + 6); });
  }
  // standing gate: opening w x h, bottom at y0, facing direction yaw (fly through toward -z rotated by yaw)
  function standingGate(x, z, yaw, y0 = 0, w = 1.6, h = 1.6, color = '#ff6a00') {
    const t = 0.12, mat = new THREE.MeshLambertMaterial({ color, emissive: '#000000' });
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const loc = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    const parts = [];
    for (const side of [-1, 1]) { const [px, pz] = loc(side * (w / 2 + t / 2), 0); parts.push(addBox(px, (y0 + h + t) / 2, pz, t, y0 + h + t, t, yaw, mat)); }
    parts.push(addBox(x, y0 + h + t / 2, z, w + 2 * t, t, t, yaw, mat));
    if (y0 > 0.2) parts.push(addBox(x, y0 - t / 2, z, w + 2 * t, t, t, yaw, mat));
    // feet
    for (const side of [-1, 1]) { const [px, pz] = loc(side * (w / 2 + t / 2), 0); addBox(px, 0.04, pz, 0.14, 0.08, 0.9, yaw, mats.pad); }
    const n = gates.length + 1;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: numberTex(n), side: THREE.DoubleSide }));
    sign.position.set(x, y0 + h + t + 0.3, z); sign.rotation.y = yaw; scene.add(sign);
    addBox(x, y0 + h + t + 0.05, z, 0.04, 0.1, 0.04, yaw, mats.metal);
    gates.push({ c: [x, y0 + h / 2, z], fwd: [-sn, 0, -cs], right: [cs, 0, -sn], up: [0, 1, 0], w, h, mat, n });
  }
  // horizontal dive gate on scaffold (fly down through it)
  function diveGate(x, z, y, w = 1.8, color = '#00b3ff') {
    const t = 0.12, mat = new THREE.MeshLambertMaterial({ color, emissive: '#000000' });
    addBox(x, y, z - w / 2 - t / 2, w + 2 * t, t, t, 0, mat); addBox(x, y, z + w / 2 + t / 2, w + 2 * t, t, t, 0, mat);
    addBox(x - w / 2 - t / 2, y, z, t, t, w, 0, mat); addBox(x + w / 2 + t / 2, y, z, t, t, w, 0, mat);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addCyl(x + sx * (w / 2 + t), z + sz * (w / 2 + t), 0.05, 0, y - t / 2, mats.metal, 6);
    const n = gates.length + 1;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: numberTex(n), side: THREE.DoubleSide }));
    sign.position.set(x, y + 0.45, z - w / 2 - t); scene.add(sign);
    gates.push({ c: [x, y, z], fwd: [0, -1, 0], right: [1, 0, 0], up: [0, 0, -1], w, h: w, mat, n });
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
    const X = 55, Z = 25, H = 16;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) addCyl(X + sx * 2.5, Z + sz * 2.5, 0.22, 0, H, mats.metal, 8);
    for (let y = 4; y < H; y += 4) { addBox(X, y, Z - 2.5, 5, 0.12, 0.12, 0, mats.metal); addBox(X, y, Z + 2.5, 5, 0.12, 0.12, 0, mats.metal); addBox(X - 2.5, y, Z, 0.12, 0.12, 5, 0, mats.metal); addBox(X + 2.5, y, Z, 0.12, 0.12, 5, 0, mats.metal); }
    addCyl(X, Z, 3.6, H, H + 5, new THREE.MeshLambertMaterial({ color: '#d6d2c4' }), 20);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.8, 1.6, 20), new THREE.MeshLambertMaterial({ color: '#8a3b2b' })); roof.position.set(X, H + 5.8, Z); scene.add(shadowy(roof));
    colliders.push({ t: 'cyl', c: [X, H + 5.5, Z], rad: 2.4, y0: H + 5, y1: H + 6.4, r: 3, mu: 0.6 });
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

  // ---- trees (instanced)
  const trees = [];
  const avoid = [[0, 0, 14], [0, -40, 30], [BX, BZ, 18], [55, 25, 9], [-60, 40, 11], [30, -30, 7], [70, -95, 8], [-25, -13, 7]];
  let tries = 0;
  while (trees.length < 230 && tries++ < 5000) {
    const a = R() * Math.PI * 2, d = 25 + Math.pow(R(), 0.7) * 300;
    const x = Math.cos(a) * d, z = Math.sin(a) * d - 30;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar)) continue;
    if (Math.abs(x) < 70 && z < -10 && z > -100 && R() < 0.85) continue; // keep the race area open
    trees.push({ x, z, h: 5 + R() * 9, k: R() < 0.5 ? 0 : 1, pine: R() < 0.55 });
  }
  // a few lone trees in the field to dodge
  for (const [x, z] of [[-12, -55], [22, -12], [-30, -38], [8, -88]]) trees.push({ x, z, h: 8 + R() * 3, k: 1, pine: false });
  {
    const trunkG = new THREE.CylinderGeometry(0.18, 0.28, 1, 7); trunkG.translate(0, 0.5, 0);
    const pineG = new THREE.ConeGeometry(1, 1, 8); pineG.translate(0, 0.5, 0);
    const roundG = new THREE.IcosahedronGeometry(1, 1);
    const pines = trees.filter(t => t.pine), rounds = trees.filter(t => !t.pine);
    const trunkI = new THREE.InstancedMesh(trunkG, mats.trunk, trees.length);
    const pineI = new THREE.InstancedMesh(pineG, mats.leaf, pines.length);
    const roundI = new THREE.InstancedMesh(roundG, mats.leaf2, rounds.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    let pi = 0, ri = 0;
    trees.forEach((t, i) => {
      const th = t.pine ? t.h * 0.3 : t.h * 0.45;
      m4.compose(p.set(t.x, 0, t.z), q.identity(), s.set(1 + t.h * 0.03, th + 0.5, 1 + t.h * 0.03)); trunkI.setMatrixAt(i, m4);
      addCyl(t.x, t.z, 0.25 + t.h * 0.008, 0, th + 0.4, null);
      if (t.pine) {
        const cr = t.h * 0.22;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.x);
        m4.compose(p.set(t.x, th, t.z), q, s.set(cr, t.h - th, cr)); pineI.setMatrixAt(pi++, m4);
        addSph(t.x, th + (t.h - th) * 0.25, t.z, cr * 0.75); addSph(t.x, th + (t.h - th) * 0.6, t.z, cr * 0.42);
      } else {
        const cr = t.h * 0.33;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.z);
        m4.compose(p.set(t.x, th + cr * 0.7, t.z), q, s.set(cr, cr * 0.85, cr)); roundI.setMatrixAt(ri++, m4);
        addSph(t.x, th + cr * 0.7, t.z, cr * 0.85);
      }
    });
    for (const im of [trunkI, pineI, roundI]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
  }

  // ---- distant hills (scenery only)
  {
    const hm = new THREE.MeshLambertMaterial({ color: '#5c7a52', flatShading: true });
    for (let i = 0; i < 22; i++) {
      const a = i / 22 * Math.PI * 2 + R() * 0.2, d = 900 + R() * 300;
      const m = new THREE.Mesh(new THREE.ConeGeometry(120 + R() * 150, 60 + R() * 120, 7), hm);
      m.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); scene.add(m);
    }
  }

  // ---- race track: gates face along the racing line (direction from previous to next gate)
  const track = [
    { p: [0, -18] },                                         // 1 start / finish
    { p: [18, -44] },
    { p: [34, -18], y0: 5.4, color: '#ffd000', pole: true }, // high gate on a pole
    { p: [45, -60], dive: 7 },                               // dive gate on scaffold
    { p: [30, -86], color: '#ff2f6d' },
    { p: [BX + 15, BZ + 2], w: 2.2, h: 2.4, color: '#7a5cff' }, // into the bando
    { p: [-30, -40], y0: 2.5, color: '#00d084' },
    { p: [-14, -10] },
  ];
  track.forEach((g, i) => {
    if (g.dive) { diveGate(g.p[0], g.p[1], g.dive); return; }
    const a = track[(i + track.length - 1) % track.length].p, c = track[(i + 1) % track.length].p;
    const dx = c[0] - a[0], dz = c[1] - a[1];
    const yaw = Math.atan2(-dx, -dz);
    standingGate(g.p[0], g.p[1], yaw, g.y0 || 0, g.w || 1.6, g.h || 1.6, g.color || '#ff6a00');
    if (g.pole) addCyl(g.p[0], g.p[1], 0.06, 0, g.y0 - 0.12, mats.metal, 6);
  });

  // nearby-collider query
  const world = {
    scene, sun, colliders, gates, nearby: [],
    spawn: { pos: [0, 0.03, 0], yaw: 0 },
    pilot: [1.2, 1.7, 5.5],
    updateNearby(p, rad) {
      const out = this.nearby; out.length = 0;
      for (const c of colliders) {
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
