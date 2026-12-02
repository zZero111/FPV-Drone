// Extra flying locations: City, Coast and Stadium. Each map supplies terrain, colours, scenery, race tracks,
// named gaps (for freestyle scoring) and challenges. Scenery is built with the kit passed in by world.js.

const sstep = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (c, h) => c.set(h);

// ====================================================================== CITY
const PITCH = 58, BLOCK = 44, ROAD = 14, CITY_N = 4; // blocks at i*PITCH, roads at (i+0.5)*PITCH
const road = i => (i + 0.5) * PITCH;
function cityH(x, z) {
  const r = Math.hypot(x, z);
  if (r < 300) return 0;
  return Math.max(0, (r - 300) * 0.06) * (0.8 + 0.4 * Math.sin(x * 0.01) * Math.cos(z * 0.013));
}
const CITY_SPECIAL = { '0,0': 'plaza', '0,1': 'park', '2,-1': 'garage', '-2,1': 'crane', '1,-2': 'twins', '-1,-1': 'alley' };
const TOWER = { x: -PITCH, z: 2 * PITCH, h: 150 }; // tallest tower for the dive challenge (block -1,2)

function buildCity(K) {
  const { THREE, scene, R, addBox, addCyl, addSph, addCol, shadowy, canvasTex, plantTrees, mats } = K;
  // ---- street-level ground texture: roads, lane markings, sidewalks, plaza, park
  const S = 2048, span = (2 * CITY_N + 1) * PITCH; // metres covered
  const tex = canvasTex(S, (x) => {
    const m = S / span, o = span / 2;
    const px = v => (v + o) * m;
    x.fillStyle = '#34363a'; x.fillRect(0, 0, S, S);
    for (let i = -CITY_N; i <= CITY_N; i++) for (let j = -CITY_N; j <= CITY_N; j++) {
      const cx = i * PITCH, cz = j * PITCH, k = CITY_SPECIAL[i + ',' + j];
      x.fillStyle = '#a4a39d'; x.fillRect(px(cx - BLOCK / 2), px(cz - BLOCK / 2), BLOCK * m, BLOCK * m);          // sidewalk
      x.fillStyle = k === 'park' ? '#4f8a3a' : k === 'plaza' ? '#c9c2b3' : '#86857f';
      x.fillRect(px(cx - BLOCK / 2 + 3), px(cz - BLOCK / 2 + 3), (BLOCK - 6) * m, (BLOCK - 6) * m);
      if (k === 'plaza') { x.strokeStyle = '#b3ab9a'; x.lineWidth = 2; for (let t = -18; t <= 18; t += 3) { x.beginPath(); x.moveTo(px(cx + t), px(cz - 19)); x.lineTo(px(cx + t), px(cz + 19)); x.stroke(); } }
    }
    // lane markings + crosswalks
    x.strokeStyle = '#e8e2c8'; x.lineWidth = 2; x.setLineDash([3 * m, 3 * m]);
    for (let i = -CITY_N - 1; i <= CITY_N; i++) {
      const c = px(road(i));
      x.beginPath(); x.moveTo(c, 0); x.lineTo(c, S); x.stroke();
      x.beginPath(); x.moveTo(0, c); x.lineTo(S, c); x.stroke();
    }
    x.setLineDash([]); x.fillStyle = '#e9e9e9';
    for (let i = -CITY_N - 1; i <= CITY_N; i++) for (let j = -CITY_N - 1; j <= CITY_N; j++)
      for (let k = -5; k <= 5; k += 2) { x.fillRect(px(road(i) + k) - 2, px(road(j) - ROAD / 2 - 3), 0.9 * m, 2.5 * m); x.fillRect(px(road(i) - ROAD / 2 - 3), px(road(j) + k) - 2, 2.5 * m, 0.9 * m); }
  }, 1);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshLambertMaterial({ map: tex }));
  g.rotation.x = -Math.PI / 2; g.position.y = 0.02; g.receiveShadow = true; scene.add(g);

  // ---- building facades (window grid), tinted per material
  const facade = (bg, win, lit) => canvasTex(256, (x, s) => {
    x.fillStyle = bg; x.fillRect(0, 0, s, s);
    const r = K.rng(bg.length * 7 + win.length);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
      x.fillStyle = r() < lit ? '#ffe9a8' : win; x.fillRect(i * 64 + 10, j * 32 + 7, 44, 20);
      x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(i * 64 + 10, j * 32 + 7, 44, 4);
    }
  }, 1);
  const roofM = new THREE.MeshLambertMaterial({ color: '#5d5f63' });
  const fac = [
    facade('#8d939b', '#2b3b52', 0.08), facade('#c9b79a', '#3a3f4a', 0.1), facade('#6f4c3e', '#2a2f36', 0.12),
    facade('#d9dcdf', '#4b6a8a', 0.05), facade('#4a6a8c', '#9ec4e6', 0.02), facade('#7b7e83', '#1f2a36', 0.1),
  ].map(t => new THREE.MeshLambertMaterial({ map: t }));
  function building(cx, cz, w, d, h, k) {
    addCol({ t: 'box', c: [cx, h / 2, cz], h: [w / 2, h / 2, d / 2], cs: 1, sn: 0, r: Math.hypot(w, h, d) / 2, mu: 0.6 });
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv, nrm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) { const along = Math.abs(nrm.getX(i)) > 0.5 ? d : w; uv.setXY(i, uv.getX(i) * along / 16, uv.getY(i) * h / 28); }
    const m = new THREE.Mesh(geo, [fac[k], fac[k], roofM, roofM, fac[k], fac[k]]);
    m.position.set(cx, h / 2, cz); scene.add(shadowy(m));
    // rooftop clutter
    if (h > 12) {
      for (let n = 0; n < 2 + Math.floor(R() * 3); n++) addBox(cx + (R() - 0.5) * (w - 4), h + 0.8, cz + (R() - 0.5) * (d - 4), 2 + R() * 2, 1.6, 2 + R() * 2, 0, mats.metal);
      if (h > 60 && R() < 0.7) addCyl(cx + w * 0.25, cz - d * 0.25, 0.15, h, h + 8 + R() * 10, mats.metal, 6);
    }
    return m;
  }
  const lots = [];
  for (let i = -CITY_N; i <= CITY_N; i++) for (let j = -CITY_N; j <= CITY_N; j++) {
    const cx = i * PITCH, cz = j * PITCH, k = CITY_SPECIAL[i + ',' + j];
    const dc = Math.hypot(cx, cz), core = Math.max(0, 1 - dc / 260);
    if (k === 'plaza') {
      addCyl(cx, cz, 5, 0, 0.7, K.concreteTex ? new THREE.MeshLambertMaterial({ map: K.concreteTex }) : mats.white, 24); // fountain
      const water = new THREE.Mesh(new THREE.CircleGeometry(4.6, 24), new THREE.MeshPhongMaterial({ color: '#3d8fb5', shininess: 80 })); water.rotation.x = -Math.PI / 2; water.position.set(cx, 0.72, cz); scene.add(water);
      addCyl(cx, cz, 0.4, 0.7, 3.2, mats.white, 10);
      continue;
    }
    if (k === 'park') { lots.push(...[...Array(14)].map(() => ({ x: cx + (R() - 0.5) * 36, z: cz + (R() - 0.5) * 36, y: 0, h: 6 + R() * 6, pine: R() < 0.3 }))); continue; }
    if (k === 'garage') { // open parking garage: 4 decks on columns
      for (let l = 1; l <= 4; l++) addBox(cx, l * 3.2, cz, BLOCK - 4, 0.35, BLOCK - 4, 0, K.mats.concrete);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) addBox(cx + a * 9.5, 6.6, cz + b * 9.5, 0.5, 13.2, 0.5, 0, K.mats.concrete);
      for (let l = 1; l <= 4; l++) for (const s of [-1, 1]) addBox(cx + s * (BLOCK / 2 - 2), l * 3.2 + 0.6, cz, 0.2, 0.9, BLOCK - 4, 0, K.mats.concrete); // parapets (front/back open)
      continue;
    }
    if (k === 'crane') { // construction site: concrete skeleton + tower crane
      for (let l = 1; l <= 6; l++) addBox(cx - 6, l * 3.6, cz, 24, 0.3, 24, 0, K.mats.concrete);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) addBox(cx - 6 + a * 11, 10.8, cz + b * 11, 0.5, 21.6, 0.5, 0, K.mats.concrete);
      const yellow = new THREE.MeshLambertMaterial({ color: '#f2b705' });
      const mast = new THREE.Mesh(new THREE.BoxGeometry(2, 72, 2, 1, 24, 1), new THREE.MeshBasicMaterial({ color: '#e0a800', wireframe: true }));
      mast.position.set(cx + 14, 36, cz + 14); scene.add(mast);
      addCol({ t: 'box', c: [cx + 14, 36, cz + 14], h: [1, 36, 1], cs: 1, sn: 0, r: 37, mu: 0.6 });
      addBox(cx + 14 - 20, 73, cz + 14, 60, 1.6, 1.6, 0, yellow); // jib
      addBox(cx + 14 + 14, 73, cz + 14, 16, 1.6, 1.6, 0, yellow); // counter-jib
      addBox(cx + 14 + 19, 71, cz + 14, 5, 3, 3, 0, K.mats.concrete); // counterweight
      addBox(cx + 14, 75, cz + 14, 3, 3, 3, 0, yellow); // cab
      addCyl(cx + 14 - 38, cz + 14, 0.05, 40, 72, mats.metal, 4); // hook cable
      addBox(cx + 14 - 38, 39.5, cz + 14, 1.2, 1, 1.2, 0, yellow);
      continue;
    }
    if (k === 'twins') { // two towers joined by a skybridge
      building(cx, cz - 13, 18, 16, 110, 4); building(cx, cz + 13, 18, 16, 110, 4);
      addBox(cx, 70, cz, 8, 4, 12, 0, new THREE.MeshLambertMaterial({ color: '#9ec4e6' }));
      continue;
    }
    if (k === 'alley') { building(cx - 11.5, cz, 19, BLOCK - 4, 34, 2); building(cx + 11.5, cz, 19, BLOCK - 4, 28, 5); continue; } // 4 m alley
    if (i === TOWER.x / PITCH && j === TOWER.z / PITCH) { building(cx, cz, 28, 28, TOWER.h, 3); addBox(cx, TOWER.h + 0.2, cz, 10, 0.4, 10, 0, new THREE.MeshLambertMaterial({ color: '#2f6b3a' })); continue; }
    // ordinary block: 1-4 buildings
    const split = R() < 0.5 ? 1 : 2, w = (BLOCK - 4) / split;
    for (let a = 0; a < split; a++) for (let b = 0; b < split; b++) {
      const h = 8 + R() * 22 + core * core * (40 + R() * 70);
      building(cx - (BLOCK - 4) / 2 + w * (a + 0.5), cz - (BLOCK - 4) / 2 + w * (b + 0.5), w - 3, w - 3, h, Math.floor(R() * fac.length));
    }
  }
  // ---- street lamps + parked cars
  const lampM = new THREE.MeshLambertMaterial({ color: '#3a3d42' }), bulb = new THREE.MeshBasicMaterial({ color: '#fff2c0' });
  const carCols = ['#c0392b', '#2c3e50', '#ecf0f1', '#7f8c8d', '#2980b9', '#f1c40f', '#16a085'].map(c => new THREE.MeshLambertMaterial({ color: c }));
  const glassM = new THREE.MeshLambertMaterial({ color: '#1c2833' });
  for (let i = -CITY_N - 1; i <= CITY_N; i++) for (let j = -CITY_N; j <= CITY_N; j++) {
    const x = road(i) + ROAD / 2 + 1.2, z = j * PITCH;
    addCyl(x, z, 0.12, 0, 7, lampM, 6); addBox(x - 1, 7, z, 2.2, 0.25, 0.5, 0, lampM); const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.35), bulb); b.position.set(x - 1.6, 6.86, z); scene.add(b);
    if (R() < 0.6) { // a parked car along the kerb
      const cz = z + (R() - 0.5) * 30, cx = road(i) + (R() < 0.5 ? -1 : 1) * (ROAD / 2 - 1.3), col = carCols[Math.floor(R() * carCols.length)];
      addBox(cx, 0.65, cz, 1.8, 0.8, 4.3, 0, col); addBox(cx, 1.3, cz + 0.2, 1.6, 0.6, 2.2, 0, glassM);
    }
  }
  plantTrees(lots);
  // ---- traffic: cars and a bus driving round the grid (solid, they move!)
  const half = (CITY_N + 0.5) * PITCH;
  for (let n = 0; n < 18; n++) {
    const alongX = n % 2 === 0, lane = road(Math.floor(R() * (2 * CITY_N)) - CITY_N), dir = R() < 0.5 ? 1 : -1;
    const bus = n % 6 === 0, L = bus ? 11 : 4.4, Hh = bus ? 3 : 1.5, Wd = bus ? 2.5 : 1.9;
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(alongX ? L : Wd, Hh * 0.6, alongX ? Wd : L), bus ? new THREE.MeshLambertMaterial({ color: '#f2b705' }) : carCols[n % carCols.length]);
    body.position.y = Hh * 0.35; grp.add(shadowy(body));
    const cab = new THREE.Mesh(new THREE.BoxGeometry(alongX ? L * (bus ? 0.97 : 0.5) : Wd * 0.9, Hh * 0.4, alongX ? Wd * 0.9 : L * (bus ? 0.97 : 0.5)), glassM);
    cab.position.y = Hh * 0.85; grp.add(cab);
    scene.add(grp);
    const col = addCol({ t: 'box', c: [0, Hh / 2, 0], h: [(alongX ? L : Wd) / 2, Hh / 2, (alongX ? Wd : L) / 2], cs: 1, sn: 0, r: Math.hypot(L, Hh) / 2 + 0.5, mu: 0.5 });
    const off = dir * 3.2, speed = (bus ? 9 : 11 + R() * 6) * dir;
    let u = (R() - 0.5) * 2 * half;
    K.movers.push({ update(dt) {
      u += speed * dt; if (u > half) u -= 2 * half; if (u < -half) u += 2 * half;
      const x = alongX ? u : lane + off, z = alongX ? lane - off : u;
      grp.position.set(x, 0.05, z); col.c[0] = x; col.c[2] = z;
    } });
  }
}
const CITY = {
  name: 'City', about: 'Downtown grid: skyscrapers, a parking garage, a crane and a skybridge.',
  height: cityH, water: null, sky: '#a9c8e6', fog: [220, 1100], pad: [0, 18], pilot: [6, 1.7, 22],
  color(c, x, y, z, sl) { hex(c, Math.hypot(x, z) < 290 ? '#45474b' : '#5f8f3a'); if (sl > 0.15) c.lerp(new c.constructor('#7a6a4a'), 0.5); },
  spots: [
    { name: 'Central plaza', pos: [0, 0, 18], yaw: 0 },
    { name: 'Tallest tower roof', pos: [TOWER.x, TOWER.h + 0.4, TOWER.z], yaw: Math.PI },
    { name: 'Parking garage', pos: [2 * PITCH, 0, -PITCH + 30], yaw: 0 },
    { name: 'Construction crane', pos: [-2 * PITCH + 30, 0, PITCH], yaw: Math.PI / 2 },
    { name: 'Skybridge towers', pos: [PITCH, 0, road(-2) + 2], yaw: Math.PI },
  ],
  tracks: [
    { name: 'Downtown Circuit', about: 'Street race round the city blocks: 8 gates, long straights, tight corners.', spawn: [20, road(0)], gates: [
      { p: [0, road(0)], yaw: Math.PI / 2, w: 3, h: 2.6, color: '#ffd000' }, { p: [road(-2), 4], yaw: 0, w: 3, h: 2.6, color: '#ffd000' }, { p: [road(-2), -39], yaw: 0, w: 3, h: 2.6, color: '#ffd000' },
      { type: 'hoop', p: [-57, road(-2)], yaw: -Math.PI / 2, r: 1.6, y0: 4, color: '#ffd000' }, { p: [67, road(-2)], yaw: -Math.PI / 2, w: 3, h: 2.6, color: '#ffd000' },
      { p: [road(1), -19], yaw: Math.PI, w: 3, h: 2.6, color: '#ffd000' }, { type: 'flag', p: [road(1), 24], yaw: Math.PI, w: 5, color: '#ffd000' }, { p: [57, road(0)], yaw: Math.PI / 2, w: 3, h: 2.6, color: '#ffd000' }] },
    { name: 'Garage & Crane', about: 'In through the garage, back through the third deck, round the crane and through the skeleton building.', spawn: [road(2), -PITCH], gates: [
      { p: [2 * PITCH + 21, -PITCH + 4.75], yaw: Math.PI / 2, abs: 3.8, hang: true, w: 2.4, h: 1.9, color: '#ff2f6d' },
      { p: [2 * PITCH - 21, -PITCH + 4.75], yaw: -Math.PI / 2, abs: 10.2, hang: true, w: 2.4, h: 1.9, color: '#ff2f6d' },
      { type: 'hoop', p: [road(1), road(-2)], r: 1.6, y0: 12, color: '#ff2f6d' },
      { type: 'hoop', p: [road(-2), road(0) + 20], r: 2, y0: 40, color: '#ff2f6d' },
      { p: [-2 * PITCH + 7, PITCH + 5.5], yaw: Math.PI / 2, abs: 4.1, hang: true, w: 2.4, h: 2.4, color: '#ff2f6d' },
      { type: 'flag', p: [road(-1), PITCH + 30], w: 5, color: '#ff2f6d' }] },
    { name: 'Skyline Dive', about: 'Sprint: start on the tallest roof and chase floating rings down between the towers to the plaza.', sprint: true, spawn: [TOWER.x, TOWER.z], gates: [
      { type: 'hoop', p: [road(-1), road(1) + 10], abs: 120, r: 2.2, float: true, color: '#00e5ff' }, { type: 'hoop', p: [road(0), road(1)], abs: 95, r: 2.2, float: true, color: '#00e5ff' },
      { type: 'hoop', p: [road(1), road(1) - 20], abs: 70, r: 2.2, float: true, color: '#00e5ff' }, { type: 'hoop', p: [road(1), road(-1) + 10], abs: 45, r: 2.2, float: true, color: '#00e5ff' },
      { type: 'hoop', p: [road(0) + 5, road(-1)], abs: 25, r: 2.2, float: true, color: '#00e5ff' }, { p: [road(-1), 0], abs: 2, w: 3.2, h: 3, color: '#00e5ff' }] },
  ],
  gaps: [
    { name: 'Skybridge', p: [PITCH, 34, -2 * PITCH], yaw: Math.PI / 2, w: 9, h: 66, pts: 500 },
    { name: 'Alley', p: [-PITCH, 14, -PITCH], yaw: 0, w: 3.6, h: 28, pts: 500 },
    ...[1, 2, 3].map(l => ({ name: 'Garage deck ' + l, p: [2 * PITCH, l * 3.2 + 1.6, -PITCH], yaw: Math.PI / 2, w: 38, h: 2.6, pts: 350 + l * 50 })),
    { name: 'Under the crane jib', p: [-2 * PITCH + 14 - 20, 60, PITCH + 14], yaw: 0, w: 40, h: 24, pts: 250 },
    { name: 'Skeleton floor', p: [-2 * PITCH - 6, 5.4, PITCH], yaw: Math.PI / 2, w: 22, h: 3, pts: 350 },
    { name: 'Tower top dive', p: [TOWER.x, TOWER.h - 10, TOWER.z + 16], flat: true, w: 6, h: 6, pts: 300 },
  ],
  challenges: [
    { id: 'c_dive', type: 'reach', name: 'Tower drop', about: 'Start on the 150 m tower roof and touch down in the plaza.', start: { pos: [TOWER.x, TOWER.h + 0.4, TOWER.z], yaw: Math.PI }, target: [0, 18], radius: 4, medals: [14, 22, 35] },
    { id: 'c_rings', type: 'track', name: 'Skyline rings', about: 'The Skyline Dive ring course, against the clock.', track: 'Skyline Dive', medals: [20, 28, 40] },
    { id: 'c_gaps', type: 'gaps', name: 'Gap hunter', about: 'Hit 4 different city gaps: alley, skybridge, garage decks, crane…', count: 4, start: { pos: [0, 0, 18], yaw: 0 }, medals: [50, 80, 120] },
    { id: 'c_land', type: 'land', name: 'Rooftop landing', about: 'Land on the green helipad on top of the tallest tower.', start: { pos: [0, 0, 18], yaw: Math.PI }, target: [TOWER.x, TOWER.z], targetY: TOWER.h + 0.4, radius: 4, medals: [25, 40, 60] },
    { id: 'c_tricks', type: 'score', name: 'Trick attack', about: 'Most freestyle points in 60 seconds.', time: 60, start: { pos: [0, 0, 18], yaw: 0 }, medals: [7000, 4000, 1800] },
  ],
  scenery: buildCity,
};

// ====================================================================== COAST
const coastZ = x => 110 + 35 * Math.sin(x / 140);
const gorgeX = z => 80 + 50 * Math.sin(z / 90);
function coastH(x, z) {
  const s = z - coastZ(x); // > 0 = sea side
  const hills = 5 * Math.sin(x * 0.02) * Math.cos(z * 0.017) + 3 * Math.sin(x * 0.041 + z * 0.03);
  const inland = Math.max(0, -s);
  const land = 3.5 + inland * 0.07 + Math.max(0, -z - 150) * 0.1 + hills * sstep(inland / 60);
  const beach = s > 0 ? Math.max(-12, -0.6 - s * 0.07) : s > -50 ? -s * 0.07 : land;
  const cliffTop = 34 + 6 * Math.sin(x / 30) + land * 0.4;
  const cliff = s > 4 ? Math.max(-14, -4 - (s - 4) * 0.12) : lerp(-4, cliffTop, sstep((4 - s) / 9));
  let h = lerp(beach, cliff, sstep((-60 - x) / 40));
  // gorge cut through the plateau to the north
  const gf = sstep((-40 - z) / 30);
  if (gf > 0) { const d = Math.abs(x - gorgeX(z)); const wall = sstep((d - 9) / 7); h = lerp(h, -0.6 + (h + 0.6) * wall, gf); }
  return h;
}
function buildCoast(K) {
  const { THREE, scene, R, addBox, addCyl, addSph, shadowy, plantTrees, mats } = K;
  const rockM = new THREE.MeshLambertMaterial({ color: '#7d746a', flatShading: true });
  const wood = new THREE.MeshLambertMaterial({ color: '#7a5a3a' });
  // ---- sea stacks + natural arch
  const stack = (x, z, r, h) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 1.1, h + 12, 9), rockM); m.position.set(x, h / 2 - 6, z); scene.add(shadowy(m)); K.addCol({ t: 'cyl', c: [x, h / 2 - 6, z], rad: r * 0.95, y0: -12, y1: h, r: Math.hypot(r, h), mu: 0.7 }); };
  const ax = -120, az = coastZ(-120) + 45;
  stack(ax - 9, az, 4, 18); stack(ax + 9, az, 4, 16); addBox(ax, 19, az, 26, 6, 7, 0, rockM); // the arch
  stack(-40, coastZ(-40) + 70, 5, 24); stack(-25, coastZ(-25) + 78, 3.5, 15); stack(-190, coastZ(-190) + 55, 6, 28);
  // ---- pier with pilings (fly underneath)
  const PX = 60, pz0 = coastZ(PX) - 10;
  addBox(PX, 3.6, pz0 + 45, 6, 0.5, 90, 0, wood);
  for (let k = 0; k <= 15; k++) for (const sx of [-2.6, 2.6]) addCyl(PX + sx, pz0 + k * 6, 0.25, -10, 3.4, wood, 6);
  for (const sx of [-3, 3]) addBox(PX + sx, 4.4, pz0 + 45, 0.15, 1.1, 90, 0, wood);
  addBox(PX, 5.6, pz0 + 86, 8, 3.5, 6, 0, new THREE.MeshLambertMaterial({ color: '#d8d2c2' })); // pier café
  // ---- lighthouse on the cliffs
  const LX = -230, LZ = coastZ(-230) - 18, LB = coastH(LX, LZ);
  const stripes = K.canvasTex(64, (x, s) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#d33a2c' : '#f4f1ea'; x.fillRect(0, i * s / 8, s, s / 8); } }, 1);
  const lh = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 26, 20), new THREE.MeshLambertMaterial({ map: stripes })); lh.position.set(LX, LB + 13, LZ); scene.add(shadowy(lh));
  K.addCol({ t: 'cyl', c: [LX, LB + 13, LZ], rad: 3, y0: LB - 1, y1: LB + 26, r: 14, mu: 0.6 });
  addCyl(LX, LZ, 2.6, LB + 26, LB + 26.6, mats.metal, 16);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 12), new THREE.MeshBasicMaterial({ color: '#fff6c8' })); lamp.position.set(LX, LB + 27.8, LZ); scene.add(lamp);
  addCyl(LX, LZ, 1.7, LB + 26.6, LB + 29, null);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2, 1.8, 16), new THREE.MeshLambertMaterial({ color: '#2b2b2b' })); cap.position.set(LX, LB + 29.9, LZ); scene.add(cap);
  // ---- lifeguard tower on stilts + beach huts
  const GX = 0, GZ = coastZ(0) - 18, GB = coastH(GX, GZ);
  for (const [a, b] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) addCyl(GX + a, GZ + b, 0.12, GB - 0.5, GB + 4, wood, 6);
  addBox(GX, GB + 5, GZ, 3.4, 2, 3.4, 0, new THREE.MeshLambertMaterial({ color: '#d63a2f' }));
  const hutCols = ['#3fa7d6', '#f6c85f', '#e85d75', '#7fc97f', '#ffffff'];
  for (let i = 0; i < 9; i++) { const x = 100 + i * 7, z = coastZ(x) - 30, b = coastH(x, z); addBox(x, b + 1.4, z, 4, 2.8, 4, 0, new THREE.MeshLambertMaterial({ color: hutCols[i % 5] })); addBox(x, b + 3.1, z, 4.6, 0.4, 4.6, 0, wood); }
  // ---- rope bridge across the gorge
  const BZ = -260, BXc = gorgeX(BZ), BY = coastH(BXc + 30, BZ);
  for (let k = -13; k <= 13; k++) addBox(BXc + k * 1.6, BY - 1.2 - 1.5 * (1 - (k / 13) ** 2), BZ, 1.4, 0.12, 1.6, 0, wood);
  for (const sx of [-1, 1]) addCyl(BXc + sx * 22, BZ, 0.2, BY - 3, BY + 1.5, wood, 6);
  // ---- palms on the beach
  const trunkM = new THREE.MeshLambertMaterial({ color: '#8a6b47' }), frond = new THREE.MeshLambertMaterial({ color: '#3f8f3a', side: THREE.DoubleSide });
  for (let i = 0; i < 40; i++) {
    const x = -50 + R() * 330, z = coastZ(x) - 15 - R() * 40, b = coastH(x, z);
    if (Math.abs(x - PX) < 8 || Math.abs(x - GX) < 6 || b < 0.5) continue;
    const h = 6 + R() * 4, lean = (R() - 0.5) * 0.3;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, h, 7), trunkM); t.position.set(x, b + h / 2, z); t.rotation.z = lean; scene.add(shadowy(t));
    K.addCol({ t: 'cyl', c: [x, b + h / 2, z], rad: 0.3, y0: b - 1, y1: b + h, r: h, mu: 0.6 });
    const top = [x - Math.sin(lean) * h / 2, b + h, z];
    for (let k = 0; k < 7; k++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.4), frond); f.position.set(...top); f.rotation.set(-1.0, k / 7 * Math.PI * 2, 0, 'YXZ'); f.translateY(1.5); scene.add(f); }
    addSph(top[0], top[1], top[2], 1.8);
  }
  // ---- woods on the plateau (not in the gorge)
  const trees = [];
  for (let n = 0; n < 6000 && trees.length < 650; n++) {
    const x = (R() - 0.5) * 900, z = -40 - R() * 520, y = coastH(x, z);
    if (y < 4 || Math.abs(x - gorgeX(z)) < 30) continue;
    const sl = Math.abs(coastH(x + 2, z) - y) + Math.abs(coastH(x, z + 2) - y); if (sl > 2.5) continue;
    if (nearLine(x, z, 6)) continue;
    trees.push({ x, z, y, h: 7 + R() * 10, pine: R() < 0.6 });
  }
  plantTrees(trees);
}
const COAST_TRACKS = [
  { name: 'Beach Dash', about: 'Along the sand, under the pier, round the sea stacks and through the arch.', spawn: [30, 75], gates: [
    { p: [10, coastZ(10) - 22], w: 3, h: 2.4, color: '#ff8a1f' }, { type: 'flag', p: [40, coastZ(40) - 8], w: 4, color: '#ff8a1f' },
    { p: [60, coastZ(60) + 20], yaw: Math.PI / 2, abs: 0.4, w: 2.5, h: 2.4, hang: true, color: '#ff8a1f' },
    { type: 'hoop', p: [-20, coastZ(-20) + 60], abs: 3, r: 1.8, float: true, color: '#ff8a1f' },
    { type: 'hoop', p: [-120, coastZ(-120) + 45], abs: 9, r: 2.5, float: true, yaw: 0, color: '#ff8a1f' },
    { type: 'hoop', p: [-80, coastZ(-80) + 10], abs: 3, r: 1.8, float: true, color: '#ff8a1f' }, { type: 'flag', p: [-30, coastZ(-30) - 18], w: 4, color: '#ff8a1f' }] },
  { name: 'Gorge Run', about: 'Sprint: drop into the canyon and follow the river all the way down to the beach.', sprint: true, spawn: [gorgeX(-420) + 26, -420], gates: [
    ...[-380, -320, -260, -200, -140, -90].map((z, i) => ({ type: i % 2 ? 'hoop' : 'gate', p: [gorgeX(z), z], abs: i % 2 ? 3 : 0.3, r: 1.8, float: true, w: 3, h: 2.6, color: '#2fd0ff' })),
    { type: 'flag', p: [gorgeX(-30), -20], w: 5, color: '#2fd0ff' }] },
  { name: 'Sea Rings', hidden: true, sprint: true, about: 'Challenge course', spawn: [20, 85], gates: [
    ...[[20, 30, 3], [-20, 50, 6], [-60, 40, 10], [-100, 60, 14], [-160, 55, 25], [-200, 30, 40]].map(([x, o, y]) => ({ type: 'hoop', p: [x, coastZ(x) + o], abs: y, r: 2, float: true, color: '#ffd000' }))] },
];
function nearLine(x, z, r) {
  for (const T of COAST_TRACKS) { const L = T.gates.map(g => g.p); if (T.sprint) L.unshift(T.spawn); else L.push(L[0]);
    for (let i = 0; i < L.length - 1; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); if (Math.hypot(x - ax - u * dx, z - az - u * dz) < r) return true; } }
  return false;
}
const COAST = {
  name: 'Coast', about: 'Beach, pier, sea stacks, a lighthouse on the cliffs and a deep river gorge.',
  height: coastH, water: 0, waterColor: '#2a86a8', sky: '#9fd0f0', pad: [30, 75], pilot: [34, 3.5, 80],
  color(c, x, y, z, sl) {
    const s = z - coastZ(x);
    hex(c, '#5f8f3a');
    if (y < 4.5 && s > -60) c.set('#d8c99a');
    if (y < 0.4) c.set('#b9a77a');
    if (sl > 0.25) c.lerp(new c.constructor('#857a6d'), Math.min(1, (sl - 0.25) * 3));
    if (y < -1) c.set('#8f8460');
  },
  spots: [
    { name: 'Beach', pos: [30, 0, 75], yaw: Math.PI },
    { name: 'Lighthouse', pos: [-230, 0, coastZ(-230) - 30], yaw: Math.PI },
    { name: 'Pier', pos: [60, 4, coastZ(60) - 14], yaw: Math.PI },
    { name: 'Gorge top', pos: [gorgeX(-420) + 26, 0, -420], yaw: Math.PI },
    { name: 'Clifftop', pos: [-150, 0, coastZ(-150) - 20], yaw: Math.PI },
  ],
  tracks: COAST_TRACKS,
  gaps: [
    { name: 'Under the pier', p: [60, 1.8, coastZ(60) + 35], yaw: Math.PI / 2, w: 80, h: 3, pts: 400 },
    { name: 'The arch', p: [-120, 8, coastZ(-120) + 45], yaw: 0, w: 13, h: 15, pts: 450 },
    { name: 'Sea stack split', p: [-32.5, 6, coastZ(-32.5) + 74], yaw: Math.PI / 2, w: 13, h: 14, pts: 300 },
    { name: 'Lifeguard stilts', p: [0, coastH(0, coastZ(0) - 18) + 2, coastZ(0) - 18], yaw: 0, w: 2.6, h: 3.8, pts: 500 },
    { name: 'Lifeguard stilts', p: [0, coastH(0, coastZ(0) - 18) + 2, coastZ(0) - 18], yaw: Math.PI / 2, w: 2.6, h: 3.8, pts: 500 },
    { name: 'Under the rope bridge', p: [gorgeX(-260), 10, -260], yaw: 0, w: 22, h: 20, pts: 300 },
    { name: 'Lighthouse dive', p: [-230, coastH(-230, coastZ(-230) - 18) + 22, coastZ(-230) - 18 + 6], flat: true, w: 6, h: 6, pts: 250 },
  ],
  challenges: [
    { id: 'k_dive', type: 'reach', name: 'Cliff dive', about: 'From the lighthouse cliffs down to the lifeguard tower on the beach.', start: { pos: [-230, 0, coastZ(-230) - 30], yaw: Math.PI / 2 }, target: [6, coastZ(6) - 18], radius: 4, medals: [16, 24, 36] },
    { id: 'k_rings', type: 'track', name: 'Sea rings', about: 'Low rings over the waves, climbing to the lighthouse.', track: 'Sea Rings', medals: [20, 28, 40] },
    { id: 'k_gorge', type: 'track', name: 'Gorge sprint', about: 'Gorge Run against the clock.', track: 'Gorge Run', medals: [24, 34, 48] },
    { id: 'k_gaps', type: 'gaps', name: 'Gap hunter', about: 'Hit 3 different gaps: pier, arch, stacks, lifeguard stilts…', count: 3, start: { pos: [30, 0, 75], yaw: Math.PI }, medals: [35, 60, 100] },
    { id: 'k_tricks', type: 'score', name: 'Trick attack', about: 'Most freestyle points in 60 seconds.', time: 60, start: { pos: [30, 0, 75], yaw: Math.PI }, medals: [6000, 3500, 1500] },
  ],
  scenery: buildCoast,
};

// ====================================================================== STADIUM + SKATEPARK
const SK = [190, 0]; // skatepark centre
function skateFeatures(x, z) {
  const dx = x - SK[0], dz = z - SK[1];
  if (Math.abs(dx) > 40 || Math.abs(dz) > 30) return 0;
  let h = 0;
  const rb = Math.hypot(dx + 18, dz + 10); if (rb < 10) h = Math.min(h, -3.2 * (1 - sstep((rb - 5.5) / 4.5)));           // bowl
  if (Math.abs(dx - 8) < 16 && Math.abs(dz - 14) < 8) { const t = Math.abs(dz - 14) / 8; h = Math.max(h, 4.2 * Math.pow(Math.max(0, (t - 0.25) / 0.75), 2)); } // half-pipe
  const py = Math.max(Math.abs(dx - 18), Math.abs(dz + 12)); if (py < 7) h = Math.max(h, Math.min(1.4, (7 - py) * 0.45)); // pyramid funbox
  if (dx < -36 && Math.abs(dz) < 26) h = Math.max(h, 2.8 * Math.pow((dx + 36) / -4, 2)); // quarter pipe wall
  return h;
}
const stadiumH = (x, z) => skateFeatures(x, z);
function buildStadium(K) {
  const { THREE, scene, R, addBox, addCyl, addSph, addCol, shadowy, canvasTex, mats } = K;
  const CX = 0, CZ = -40, RX = 75, RZ = 52;
  // ---- pitch + running track texture
  const pitch = canvasTex(1024, (x, s) => {
    x.fillStyle = '#b5523b'; x.fillRect(0, 0, s, s);
    x.save(); x.translate(s / 2, s / 2);
    x.fillStyle = '#3f8d3a'; x.beginPath(); x.ellipse(0, 0, s * 0.41, s * 0.4, 0, 0, Math.PI * 2); x.fill();
    for (let i = -6; i < 6; i++) { x.fillStyle = i % 2 ? '#3a8536' : '#45953f'; x.fillRect(i * s * 0.06, -s * 0.3, s * 0.06, s * 0.6); }
    x.strokeStyle = '#f2f2f2'; x.lineWidth = 3; x.strokeRect(-s * 0.36, -s * 0.28, s * 0.72, s * 0.56);
    x.beginPath(); x.moveTo(0, -s * 0.28); x.lineTo(0, s * 0.28); x.stroke(); x.beginPath(); x.arc(0, 0, s * 0.07, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 2; for (let k = 1; k < 6; k++) { x.beginPath(); x.ellipse(0, 0, s * (0.41 + k * 0.014), s * (0.4 + k * 0.014), 0, 0, Math.PI * 2); x.stroke(); }
    x.restore();
  }, 1);
  pitch.wrapS = pitch.wrapT = THREE.ClampToEdgeWrapping;
  const pm = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2.3, RZ * 2.3), new THREE.MeshLambertMaterial({ map: pitch })); pm.rotation.x = -Math.PI / 2; pm.position.set(CX, 0.03, CZ); pm.receiveShadow = true; scene.add(pm);
  // ---- stands: 3 tiers of seating segments round the oval, with 4 entrance openings
  const seat = [new THREE.MeshLambertMaterial({ color: '#2b5fa8' }), new THREE.MeshLambertMaterial({ color: '#c23b3b' }), new THREE.MeshLambertMaterial({ color: '#d9d9d9' })];
  const NSEG = 56;
  for (let i = 0; i < NSEG; i++) {
    const a = (i + 0.5) / NSEG * Math.PI * 2;
    const open = [0, 14, 28, 42].some(k => Math.abs(i - k) < 1.5 || Math.abs(i - k - NSEG) < 1.5);
    for (let t = 0; t < 3; t++) {
      if (open && t === 0) continue;
      const off = 4 + t * 6, x = CX + Math.cos(a) * (RX + off), z = CZ + Math.sin(a) * (RZ + off);
      const nx = Math.cos(a) / (RX + off), nz = Math.sin(a) / (RZ + off), yaw = Math.atan2(nx, nz);
      const segLen = 2 * Math.PI * Math.hypot(RX + off, RZ + off) / Math.SQRT2 / NSEG + 0.6;
      const h = 4 + t * 5;
      addBox(x, open ? h - 2 : h / 2, z, segLen, open ? 4 : h, 6, yaw + Math.PI / 2, seat[t]);
    }
  }
  // LED advertising boards round the pitch
  const led = ['#ff2f6d', '#00e5ff', '#ffd000', '#39d353'].map(c => new THREE.MeshBasicMaterial({ color: c }));
  for (let i = 0; i < 40; i++) {
    const a = (i + 0.5) / 40 * Math.PI * 2, x = CX + Math.cos(a) * (RX + 1.2), z = CZ + Math.sin(a) * (RZ + 1.2);
    if ([0, 10, 20, 30].some(k => Math.abs(i - k) < 1.2 || Math.abs(i - k - 40) < 1.2)) continue;
    addBox(x, 0.5, z, 8.5, 1, 0.3, Math.atan2(Math.cos(a) / RX, Math.sin(a) / RZ) + Math.PI / 2, led[i % 4]);
  }
  // floodlight towers
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = CX + sx * (RX + 30), z = CZ + sz * (RZ + 26);
    addCyl(x, z, 0.8, 0, 45, mats.metal, 10);
    addBox(x, 46, z, 9, 5, 1, Math.atan2(sx, sz), new THREE.MeshBasicMaterial({ color: '#fffbe6' }));
  }
  // giant scoreboard on two legs (gap underneath)
  addBox(CX, 28, CZ - RZ - 34, 30, 12, 1.5, 0, new THREE.MeshBasicMaterial({ color: '#111827' }));
  for (const sx of [-12, 12]) addBox(CX + sx, 11, CZ - RZ - 34, 1.2, 22, 1.2, 0, mats.metal);
  // ---- skatepark: hi-res concrete patch for the bowl / half-pipe / pyramid / quarter
  {
    const W = 84, D = 64, geo = new THREE.PlaneGeometry(W, D, 168, 128); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, skateFeatures(p.getX(i) + SK[0], p.getZ(i) + SK[1]) + 0.04);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: K.concreteTex, color: '#c8c6c0' })); m.position.set(SK[0], 0, SK[1]); m.receiveShadow = true; scene.add(m);
    const geoUV = geo.attributes.uv; for (let i = 0; i < geoUV.count; i++) geoUV.setXY(i, geoUV.getX(i) * W / 3, geoUV.getY(i) * D / 3);
    // graffiti walls + rails
    const graf = ['#ff2f6d', '#00e5ff', '#ffd000', '#7a5cff'].map(c => new THREE.MeshLambertMaterial({ color: c }));
    for (let k = 0; k < 4; k++) addBox(SK[0] - 20 + k * 14, 1.5, SK[1] - 31, 10, 3, 0.4, 0, graf[k]);
    addBox(SK[0] + 2, 0.7, SK[1] - 2, 10, 0.08, 0.08, 0, mats.metal);
    for (const dx of [-3, 7]) addCyl(SK[0] + dx, SK[1] - 2, 0.04, 0, 0.7, mats.metal, 6);
  }
  // trees round the outside
  const trees = [];
  for (let n = 0; n < 2000 && trees.length < 160; n++) {
    const a = R() * Math.PI * 2, d = 150 + R() * 300, x = Math.cos(a) * d, z = Math.sin(a) * d - 40;
    if (Math.abs(x - SK[0]) < 50 && Math.abs(z - SK[1]) < 40) continue;
    trees.push({ x, z, y: 0, h: 7 + R() * 8, pine: R() < 0.4 });
  }
  K.plantTrees(trees);
}
const STADIUM = {
  name: 'Stadium', about: 'Pro race stadium with floodlights and LED boards, plus a skatepark next door.',
  height: stadiumH, water: null, sky: '#8fb8e0', pad: [0, -40], pilot: [0, 8, 20], size: 1600, seg: 200,
  meshH: (x, z) => (Math.abs(x - SK[0]) < 33 && Math.abs(z - SK[1]) < 23) ? -4 : 0, // sink the coarse ground under the hi-res skatepark patch
  color(c, x, y, z) { c.set(Math.hypot(x, z + 40) < 120 ? '#5c5f63' : '#5f8f3a'); },
  spots: [
    { name: 'Centre spot', pos: [0, 0, -40], yaw: 0 },
    { name: 'Skatepark', pos: [SK[0] - 4, 0, SK[1] + 26], yaw: 0 },
    { name: 'Top of the stands', pos: [0, 16, -40 + 52 + 17], yaw: 0 },
  ],
  tracks: [
    { name: 'Stadium GP', about: 'Pro-style track on the pitch: ladders, a dive gate, hoops, and out through the tunnels.', spawn: [0, -28], gates: [
      { p: [0, -40], w: 3, h: 2.4, color: '#ff2f6d', led: true }, { type: 'ladder', p: [-30, -62], color: '#00e5ff', led: true },
      { type: 'dive', p: [-60, -40], y0: 6, color: '#ffd000' }, { type: 'hoop', p: [-40, -14], r: 1.4, color: '#ff2f6d' },
      { p: [0, -40 + 52 + 4], w: 3, h: 3, color: '#00e5ff' }, { type: 'flag', p: [30, 0], w: 4, color: '#ff2f6d' },
      { type: 'hoop', p: [55, -25], r: 1.4, y0: 4, color: '#00e5ff' }, { p: [40, -70], color: '#ffd000' }, { p: [15, -75], y0: 2.5, color: '#ff2f6d' }] },
    { name: 'Skate Line', about: 'Sprint through the skatepark: bowl, half-pipe, pyramid and the quarter wall.', sprint: true, spawn: [SK[0] + 30, SK[1] + 26], gates: [
      { type: 'hoop', p: [SK[0] + 22, SK[1] + 14], abs: 2.2, r: 1.3, float: true, color: '#39d353' }, { type: 'hoop', p: [SK[0] - 2, SK[1] + 14], abs: 1.6, r: 1.3, float: true, color: '#39d353' },
      { type: 'hoop', p: [SK[0] - 18, SK[1] - 10], abs: -1, r: 1.3, float: true, color: '#39d353' }, { type: 'hoop', p: [SK[0] + 18, SK[1] - 12], abs: 3, r: 1.3, float: true, color: '#39d353' },
      { type: 'flag', p: [SK[0] - 30, SK[1] + 20], w: 4, color: '#39d353' }] },
    { name: 'Stadium Rings', hidden: true, sprint: true, about: 'Challenge course', spawn: [0, -28], gates: [
      ...[[-20, -50, 4], [-55, -30, 9], [-40, 0, 15], [0, 8, 22], [40, 0, 15], [60, -40, 8], [20, -70, 3]].map(([x, z, y]) => ({ type: 'hoop', p: [x, z], abs: y, r: 1.8, float: true, color: '#ffd000' }))] },
  ],
  gaps: [
    { name: 'Under the scoreboard', p: [0, 10, -40 - 52 - 34], yaw: 0, w: 22.5, h: 20, pts: 300 },
    { name: 'Half-pipe channel', p: [SK[0] + 8, 1.8, SK[1] + 14], yaw: Math.PI / 2, w: 6, h: 3.5, pts: 350 },
    { name: 'Bowl drop', p: [SK[0] - 18, -1.2, SK[1] - 10], flat: true, w: 6, h: 6, pts: 300 },
    ...[0, 1, 2, 3].map(k => { const a = (k * 14 + 0.5) / 56 * Math.PI * 2; return { name: 'Tunnel', p: [Math.cos(a) * 79, 1.6, -40 + Math.sin(a) * 56], yaw: Math.atan2(Math.cos(a) / 75, Math.sin(a) / 52), w: 7, h: 3, pts: 250 }; }),
  ],
  challenges: [
    { id: 's_rings', type: 'track', name: 'Stadium rings', about: 'Seven floating rings round the bowl.', track: 'Stadium Rings', medals: [16, 22, 32] },
    { id: 's_land', type: 'land', name: 'Centre spot landing', about: 'Take off from the stands and land on the centre spot.', start: { pos: [0, 16, -40 + 52 + 17], yaw: 0 }, target: [0, -40], radius: 2, medals: [8, 13, 20] },
    { id: 's_tricks', type: 'score', name: 'Trick attack', about: 'Most freestyle points in 60 seconds.', time: 60, start: { pos: [0, 0, -40], yaw: 0 }, medals: [6000, 3500, 1500] },
    { id: 's_gaps', type: 'gaps', name: 'Gap hunter', about: 'Hit 3 different gaps: scoreboard, tunnels, half-pipe, bowl.', count: 3, start: { pos: [0, 0, -40], yaw: 0 }, medals: [30, 50, 80] },
  ],
  scenery: buildStadium,
};

// ====================================================================== ARENA (indoor league venue)
const HX = 74, HZ = 38, ROOF = 22;
function buildArena(K) {
  const { THREE, scene, R, addBox, addCyl, addCol, addObj, shadowy, canvasTex, mats } = K;
  // polished floor with tape lines, start grid and centre logo
  const floor = canvasTex(2048, (x, s) => {
    const m = s / (2 * HX), px = v => (v + HX) * m, pz = v => (v + HZ) * m + (s - 2 * HZ * m) / 2;
    x.fillStyle = '#34363c'; x.fillRect(0, 0, s, s);
    for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; x.fillRect(Math.random() * s, Math.random() * s, 30, 3); }
    x.strokeStyle = 'rgba(255,210,0,.55)'; x.lineWidth = 4; x.strokeRect(px(-HX + 3), pz(-HZ + 3), (2 * HX - 6) * m, (2 * HZ - 6) * m);
    x.fillStyle = 'rgba(255,255,255,.08)'; x.font = `900 ${18 * m}px system-ui`; x.textAlign = 'center'; x.fillText('FPV FORGE ARENA', px(0), pz(4));
    for (let k = 0; k < 4; k++) { x.strokeStyle = '#ffffff'; x.lineWidth = 3; x.strokeRect(px(-62), pz(-4.5 + k * 3), 2.2 * m, 2.2 * m); x.fillStyle = '#fff'; x.font = `700 ${1.2 * m}px system-ui`; x.fillText(k + 1, px(-60.9), pz(-3 + k * 3)); }
  }, 1);
  floor.wrapS = floor.wrapT = THREE.ClampToEdgeWrapping;
  const fm = new THREE.Mesh(new THREE.PlaneGeometry(2 * HX, 2 * HX), new THREE.MeshStandardMaterial({ map: floor, roughness: 0.35, metalness: 0.1 }));
  fm.rotation.x = -Math.PI / 2; fm.position.y = 0.02; fm.receiveShadow = true; scene.add(fm);
  // hall: walls, roof, trusses + light rigs (light comes from the rigs, not the sky)
  const wallTex = canvasTex(128, (x, s) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#8d95a6' : '#a3abbb'; x.fillRect(i * 8, 0, 8, s); } }, 1);
  const wallM = new THREE.MeshLambertMaterial({ map: wallTex, color: '#9aa3b5', emissive: '#1b1f29' });
  addBox(0, ROOF / 2, -HZ - 0.5, 2 * HX + 2, ROOF, 1, 0, wallM, { tile: [4, 22] }); addBox(0, ROOF / 2, HZ + 0.5, 2 * HX + 2, ROOF, 1, 0, wallM, { tile: [4, 22] });
  addBox(-HX - 0.5, ROOF / 2, 0, 1, ROOF, 2 * HZ, 0, wallM, { tile: [4, 22] }); addBox(HX + 0.5, ROOF / 2, 0, 1, ROOF, 2 * HZ, 0, wallM, { tile: [4, 22] });
  addCol({ t: 'box', c: [0, ROOF + 0.5, 0], h: [HX + 1, 0.5, HZ + 1], cs: 1, sn: 0, r: 90, mu: 0.6 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2 * HX + 2, 1, 2 * HZ + 2), new THREE.MeshLambertMaterial({ color: '#1a1c22' })); roof.position.y = ROOF + 0.5; scene.add(roof);
  const truss = new THREE.MeshBasicMaterial({ color: '#5b6270', wireframe: true }), lamp = new THREE.MeshBasicMaterial({ color: '#f4f7ff' });
  for (let x = -HX + 8; x <= HX - 8; x += 12) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.6, 2 * HZ, 1, 2, 24), truss); t.position.set(x, ROOF - 1.4, 0); scene.add(t);
    addCol({ t: 'box', c: [x, ROOF - 1.4, 0], h: [0.6, 0.8, HZ], cs: 1, sn: 0, r: HZ + 1, mu: 0.6 });
    for (let z = -HZ + 8; z <= HZ - 8; z += 10) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 3), lamp); l.position.set(x, ROOF - 2.3, z); scene.add(l); }
  }
  // LED strips round the walls + a big screen
  const ledCols = ['#ff2f6d', '#00e5ff', '#7a5cff', '#39ff88'];
  for (let i = 0; i < 4; i++) { const m = new THREE.MeshBasicMaterial({ color: ledCols[i] }); const b = new THREE.Mesh(new THREE.BoxGeometry(2 * HX, 0.25, 0.1), m); b.position.set(0, 3 + i * 4.5, -HZ + 0.05); scene.add(b); const b2 = b.clone(); b2.position.z = HZ - 0.05; scene.add(b2); }
  const scr = canvasTex(512, (x, s) => { const g = x.createLinearGradient(0, 0, s, s); g.addColorStop(0, '#0b1d3a'); g.addColorStop(1, '#3a0b2e'); x.fillStyle = g; x.fillRect(0, 0, s, s); x.fillStyle = '#fff'; x.font = '900 64px system-ui'; x.textAlign = 'center'; x.fillText('LIVE', s / 2, s * 0.42); x.font = '700 34px system-ui'; x.fillStyle = '#ffd000'; x.fillText('FPV FORGE LEAGUE', s / 2, s * 0.6); }, 1);
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(20, 11), new THREE.MeshBasicMaterial({ map: scr })); sm.position.set(HX - 0.05, 12, 0); sm.rotation.y = -Math.PI / 2; scene.add(sm);
  // bleachers along the north wall
  const seatM = new THREE.MeshLambertMaterial({ color: '#3b4a6b' });
  for (let t = 0; t < 4; t++) addBox(10, 0.6 + t * 1.1, HZ - 2 - t * 1.4, 80, 1.2 + t * 2.2, 1.6, 0, seatM);
  // pilot pit with safety net, desks and screens
  const net = new THREE.MeshLambertMaterial({ color: '#111318', transparent: true, opacity: 0.45 });
  addBox(-56, 2.5, -24, 0.2, 5, 16, 0, net); addBox(-64, 2.5, -16, 16, 5, 0.2, 0, net);
  for (let i = 0; i < 4; i++) { addBox(-66 + i * 3.4, 0.75, -26, 2.6, 0.08, 1, 0, mats.white); const sc = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.65), new THREE.MeshBasicMaterial({ color: '#2f6bff' })); sc.position.set(-66 + i * 3.4, 1.25, -26.3); scene.add(sc); }
  // container tunnel: two stacks with one container bridging across (fly over AND under)
  const cont = ['#b8452e', '#2e6fb8', '#d9a21b'].map(c => new THREE.MeshLambertMaterial({ color: c, map: K.rustTex }));
  for (const zc of [-9, 9]) { addBox(0, 1.3, zc, 2.45, 2.6, 6.1, 0, cont[0]); addBox(0, 3.9, zc, 2.45, 2.6, 6.1, 0, cont[1]); }
  addBox(0, 6.5, 0, 2.45, 2.6, 24.2, 0, cont[2]);
  addBox(32, 1.3, -22, 12.2, 2.6, 2.45, 0, cont[1]); addBox(-30, 1.3, 20, 6.1, 2.6, 2.45, 0.4, cont[0]);
  // scaffold tower with a platform
  const scaf = new THREE.MeshBasicMaterial({ color: '#c9ced8', wireframe: true });
  const st = new THREE.Mesh(new THREE.BoxGeometry(4, 10, 4, 2, 5, 2), scaf); st.position.set(42, 5, 14); scene.add(st);
  addCol({ t: 'box', c: [42, 5, 14], h: [2, 5, 2], cs: 1, sn: 0, r: 6, mu: 0.6 });
  addBox(42, 10.1, 14, 4.4, 0.2, 4.4, 0, mats.metal);
  // inflatable pylons to slalom round
  const inf = new THREE.MeshLambertMaterial({ color: '#ff6a00' });
  for (const [x, z] of [[-10, -26], [12, -28], [-48, 24]]) { addCyl(x, z, 1.2, 0, 4, inf, 16); }
}
const ARENA = {
  name: 'Arena', about: 'Indoor league venue: LED gates, inflatable arches, a container tunnel and a scaffold dive under the roof lights.',
  height: () => 0, water: null, sky: '#07080c', fog: [80, 320], pad: [-61, -3], pilot: [-62, 1.7, -24], size: 600, seg: 30,
  light: { sky: '#c4cce0', ground: '#3a3d46', hemi: 1.1, sun: 0.8, sunColor: '#dfe6ff' },
  color(c) { c.set('#2a2c31'); },
  spots: [
    { name: 'Start grid', pos: [-61, 0, -3], yaw: -Math.PI / 2 },
    { name: 'Pilot pit', pos: [-62, 0, -20], yaw: -Math.PI / 2 },
    { name: 'Scaffold top', pos: [42, 10.3, 14], yaw: Math.PI / 2 },
    { name: 'Container tunnel', pos: [-14, 0, 0], yaw: -Math.PI / 2 },
  ],
  tracks: [
    { name: 'Arena League', about: 'Pro league layout: LED gates, over-and-under the container tunnel, a ladder, the scaffold dive and a split-S.', spawn: [-61, 0], gates: [
      { type: 'arch', p: [-48, 0], r: 3.2, yaw: -Math.PI / 2, color: '#ff2f6d', led: true },
      { p: [-30, -14], led: true, color: '#00e5ff' },
      { p: [0, 0], yaw: -Math.PI / 2, abs: 8.2, hang: true, w: 2.6, h: 2.4, led: true, color: '#7a5cff' },   // over the top of the tunnel
      { p: [-3, 0], yaw: Math.PI / 2, abs: 0.25, hang: true, w: 2.2, h: 2.2, led: true, color: '#7a5cff' },  // ...then back underneath
      { type: 'ladder', p: [-24, 20], led: true, color: '#39ff88' },
      { p: [20, 26], led: true, color: '#00e5ff' },
      { type: 'dive', p: [46.5, 14], y0: 9.5, led: true, color: '#ffd000' },
      { type: 'splits', p: [40, -10], led: true, color: '#ff2f6d' },
      { p: [12, -22], led: true, color: '#00e5ff' },
      { type: 'hoop', p: [-18, -18], y0: 3.5, led: true, color: '#39ff88' }] },
    { name: 'Arena Club', about: 'Club spec layout: start arch, flag slalom, ladder, hurdle, dive gate and a hairpin back to the finish.', spawn: [-61, -6], gates: [
      { type: 'arch', p: [-48, -6], r: 3.2, yaw: -Math.PI / 2, color: '#00b3ff' },
      { type: 'flag', p: [-30, -20], color: '#ffd000' }, { type: 'flag', p: [-14, -12], color: '#ffd000' }, { type: 'flag', p: [6, -20], color: '#ffd000' },
      { type: 'ladder', p: [28, -10], color: '#ff6a00' },
      { p: [52, -4], y0: 0, w: 3.2, h: 1.1, color: '#ff2f6d' },                          // hurdle: low and wide
      { type: 'dive', p: [55, 20], y0: 6, color: '#00b3ff' },
      { type: 'arch', p: [25, 28], r: 2.8, color: '#ff2f6d' },
      { type: 'flag', p: [-8, 26], color: '#ffd000' }, { p: [-36, 14], color: '#ff6a00' }] },
  ],
  gaps: [
    { name: 'Container tunnel', p: [0, 2.6, 0], yaw: Math.PI / 2, w: 11.5, h: 5, pts: 400 },
    { name: 'Over the containers', p: [0, 9.5, 0], yaw: Math.PI / 2, w: 24, h: 3, pts: 200 },
  ],
  challenges: [
    { id: 'a_league', type: 'track', name: 'League qualifier', about: 'One lap of Arena League. Beat the qualifying times.', track: 'Arena League', medals: [24, 32, 45] },
    { id: 'a_land', type: 'land', name: 'Scaffold perch', about: 'Take off from the grid and land on top of the scaffold tower.', start: { pos: [-61, 0, -3], yaw: -Math.PI / 2 }, target: [42, 14], targetY: 10.2, radius: 2, medals: [10, 15, 24] },
    { id: 'a_tricks', type: 'score', name: 'Indoor trick attack', about: 'Most freestyle points in 60 seconds, under the roof.', time: 60, start: { pos: [-14, 0, 0], yaw: -Math.PI / 2 }, medals: [5000, 3000, 1300] },
  ],
  scenery: buildArena,
};

export const MAPS_EXTRA = { city: CITY, coast: COAST, stadium: STADIUM, arena: ARENA };
