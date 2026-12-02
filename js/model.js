// Procedural 3D model of a built quad, sized from its physical spec (metres).
import * as THREE from '../lib/three.module.min.js';
import { DEFAULT_LOOKS } from './parts.js?v=202612021230';

// ---------- shared textures ----------
const texCache = {};
function canvasTexture(key, size, draw, repeat = 1) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.repeat.set(repeat, repeat);
  return texCache[key] = t;
}
// 2x2 twill carbon weave (grey, tinted by the frame colour)
const carbonTex = () => canvasTexture('carbon', 128, (x, s) => {
  const n = 16, q = s / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const horiz = ((i + j) >> 1) % 2 === 0;
    const g = x.createLinearGradient(i * q, j * q, horiz ? i * q + q : i * q, horiz ? j * q : j * q + q);
    g.addColorStop(0, '#9a9a9a'); g.addColorStop(0.5, '#e4e4e4'); g.addColorStop(1, '#8a8a8a');
    x.fillStyle = g; x.fillRect(i * q, j * q, q, q);
  }
}, 1);
const forgedTex = () => canvasTexture('forged', 256, (x, s) => {
  x.fillStyle = '#9a9a9a'; x.fillRect(0, 0, s, s);
  let seed = 9; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    x.save(); x.translate(r() * s, r() * s); x.rotate(r() * Math.PI);
    x.fillStyle = `hsl(0,0%,${55 + r() * 40}%)`; x.globalAlpha = 0.8;
    x.beginPath(); x.ellipse(0, 0, 6 + r() * 22, 2 + r() * 6, 0, 0, Math.PI * 2); x.fill(); x.restore();
  }
}, 1);
function labelTex(text, bg) {
  return canvasTexture('lbl' + text + bg, 256, (x, s) => {
    x.fillStyle = bg; x.fillRect(0, 0, s, s);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, s * 0.36, s, s * 0.28);
    x.fillStyle = '#fff'; x.font = 'bold 44px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, s / 2, s / 2);
    x.fillStyle = 'rgba(255,255,255,.6)'; x.fillRect(0, s * 0.33, s, 3); x.fillRect(0, s * 0.66, s, 3);
  });
}
const glowTex = () => canvasTexture('glow', 64, (x, s) => {
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
});

// spinning-prop blur: faint blade-shaped streaks, brighter tips, transparent hub
function propBlurTex(blades) {
  return canvasTexture('blur' + blades, 256, (x, s) => {
    const c = s / 2; x.clearRect(0, 0, s, s);
    for (let a = 0; a < 360; a += 1) {
      const ph = (a / 360 * blades) % 1, k = Math.pow(Math.max(0, Math.cos(ph * Math.PI * 2)), 6) * 0.55 + 0.25;
      const g = x.createLinearGradient(c, c, c + Math.cos(a * Math.PI / 180) * c, c + Math.sin(a * Math.PI / 180) * c);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.22, `rgba(255,255,255,${0.15 * k})`); g.addColorStop(0.85, `rgba(255,255,255,${0.55 * k})`); g.addColorStop(0.96, `rgba(255,255,255,${0.9 * k})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.strokeStyle = g; x.lineWidth = 3; x.beginPath(); x.moveTo(c, c); x.lineTo(c + Math.cos(a * Math.PI / 180) * c, c + Math.sin(a * Math.PI / 180) * c); x.stroke();
    }
  });
}
function decalTex(text, color) {
  return canvasTexture('decal' + text + color, 256, (x, s) => {
    x.clearRect(0, 0, s, s); x.font = 'italic 900 64px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillText(text, s / 2 + 3, s / 2 + 3); x.fillStyle = color; x.fillText(text, s / 2, s / 2);
  });
}

// ---------- geometry helpers ----------
function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function hole(cx, cy, r) { const p = new THREE.Path(); p.absarc(cx, cy, r, 0, Math.PI * 2, true); return p; }
function slot(cx, cy, w, h) { const p = new THREE.Path(), r = Math.min(w, h) / 2; p.absarc(cx - w / 2 + r, cy, r, Math.PI / 2, Math.PI * 1.5, false); p.absarc(cx + w / 2 - r, cy, r, -Math.PI / 2, Math.PI / 2, false); return p; }
// extrude a 2D shape (in X/Z plane) upward by `depth`, with a small bevel
function plate(shape, depth, bevel = 0.0006) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.rotateX(-Math.PI / 2); // shape Y -> -Z, extrude -> +Y
  // world-scale UVs so the weave is the same size everywhere
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 40, pos.getZ(i) * 40 + pos.getY(i) * 40);
  return g;
}

export function buildDroneModel(spec, colors, looksIn, extrasIn) {
  const looks = Object.assign({}, DEFAULT_LOOKS, looksIn || {});
  const ex = extrasIn || spec.extras || {};
  const P = spec.parts, f = P.frame, W = spec.wheelbase;
  const root = new THREE.Group();
  const g = new THREE.Group(); // frame coordinates (frame centre at origin)
  g.position.set(-spec.cg[0], -spec.cg[1], -spec.cg[2]);
  root.add(g);
  const std = (c, r = 0.5, m = 0.1, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...extra });
  const phys = (c, o) => new THREE.MeshPhysicalMaterial({ color: c, ...o });

  // materials
  let frameMat;
  if (looks.finish === 'painted') frameMat = phys(colors.frame, { roughness: 0.35, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.2 });
  else frameMat = phys(colors.frame, { map: looks.finish === 'forged' ? forgedTex() : carbonTex(), roughness: looks.finish === 'matte' ? 0.85 : 0.55, metalness: 0.05, clearcoat: looks.finish === 'matte' ? 0 : 0.15, clearcoatRoughness: 0.45, envMapIntensity: 0.15 });
  const edgeMat = std('#0c0c0c', 0.6, 0.2);
  const tpu = std(colors.canopy, 0.85, 0);
  const bell = looks.bellStyle === 'chrome' ? std('#e8e8ea', 0.08, 1) : looks.bellStyle === 'matte' ? std(colors.motor, 0.7, 0.2) : std(colors.motor, 0.25, 0.85);
  const dark = std('#151515', 0.45, 0.6), black = std('#0a0a0a', 0.6, 0.1), metal = std('#b9bec5', 0.25, 0.95), copper = std('#b87333', 0.35, 0.9);
  const pcb = std('#13402a', 0.6, 0.1), wireR = std('#c4161c', 0.5, 0), wireB = std('#111', 0.5, 0), gold = std('#d4a537', 0.3, 1);
  const glass = phys('#0b1a33', { roughness: 0.02, metalness: 0.3, clearcoat: 1, transmission: 0 });
  const add = (geo, m, x = 0, y = 0, z = 0, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };

  const armT = f.armT / 1000, armW = f.armW / 1000;
  const plateW = W * f.plate, plateL = W * f.plate * 1.6;
  const standH = spec.standH;
  const motorsF = spec.motors.map(m => [m.pos[0] + spec.cg[0], 0, m.pos[2] + spec.cg[2]]);
  const br = P.motor.bellR / 1000, mh = P.motor.height / 1000, R = spec.R;

  // ---- bottom plate with lightening slots
  {
    const s = roundedRect(plateW, plateL, plateW * 0.22);
    s.holes.push(slot(0, plateL * 0.28, plateW * 0.42, plateW * 0.12), slot(0, -plateL * 0.28, plateW * 0.42, plateW * 0.12));
    add(plate(s, armT), frameMat, 0, -armT / 2, 0);
  }
  // ---- arms: rounded dog-bone with motor mount and screw holes
  motorsF.forEach(p => {
    const L = Math.hypot(p[0], p[2]), rm = Math.max(br * 1.15, armW * 0.75);
    const phi = Math.asin(Math.min(0.95, (armW / 2) / rm));
    const s = new THREE.Shape();
    s.moveTo(-armW * 0.6, -armW / 2);
    s.lineTo(L - rm * Math.cos(phi), -armW / 2);
    s.absarc(L, 0, rm, phi - Math.PI, Math.PI - phi, false);
    s.lineTo(-armW * 0.6, armW / 2); s.closePath();
    s.holes.push(hole(L, 0, rm * 0.28));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; s.holes.push(hole(L + Math.cos(a) * rm * 0.62, Math.sin(a) * rm * 0.62, Math.max(0.0007, rm * 0.09))); }
    if (L > 0.05) s.holes.push(slot(L * 0.5, 0, L * 0.35, armW * 0.32));
    const m = add(plate(s, armT), frameMat, 0, -armT / 2, 0);
    m.rotation.y = Math.atan2(-p[2], p[0]);
    // motor wires running along the arm
    const wg = new THREE.CylinderGeometry(armW * 0.09, armW * 0.09, L * 0.75, 6); wg.rotateZ(Math.PI / 2);
    const wm = add(wg, wireB, 0, 0, 0); wm.position.set(p[0] * 0.45, -armT / 2 - armW * 0.1, p[2] * 0.45); wm.rotation.y = Math.atan2(-p[2], p[0]);
  });
  // ---- top plate + standoffs
  {
    const s = roundedRect(plateW * 0.82, plateL * 0.78, plateW * 0.2);
    s.holes.push(slot(0, 0, plateW * 0.36, plateL * 0.3));
    add(plate(s, armT * 0.5), frameMat, 0, standH, 0);
    const sg = new THREE.CylinderGeometry(0.0022, 0.0022, standH, 8);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(sg, std('#b03030', 0.3, 0.8), sx * plateW * 0.32, standH / 2, sz * plateL * 0.3);
    // button-head screws (anodised in the motor colour)
    const screwG = new THREE.CylinderGeometry(0.0027, 0.003, 0.0016, 12), screwM = std(colors.motor, 0.25, 0.9), hexM = std('#111', 0.5, 0.3);
    const screw = (x, y, z) => { add(screwG, screwM, x, y, z); add(new THREE.CylinderGeometry(0.0011, 0.0011, 0.0018, 6), hexM, x, y + 0.0002, z); };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { screw(sx * plateW * 0.32, standH + armT * 0.5 + 0.0012, sz * plateL * 0.3); screw(sx * plateW * 0.32, armT / 2 + 0.0009, sz * plateL * 0.3 + sz * 0.006); }
    // frame decals on the arms
    if (W > 0.1) {
      const dm = new THREE.MeshBasicMaterial({ map: decalTex('FORGE', '#ffffff'), transparent: true, depthWrite: false });
      motorsF.forEach((p, i) => {
        if (i < 2) return; // rear arms only
        const L = Math.hypot(p[0], p[2]), d = add(new THREE.PlaneGeometry(L * 0.42, L * 0.42), dm, p[0] * 0.55, armT / 2 + 0.0006, p[2] * 0.55);
        d.rotation.x = -Math.PI / 2; d.rotation.z = Math.atan2(-p[2], p[0]);
      });
    }
  }
  // ---- electronics stack: two boards, chips, capacitor
  {
    const sw = Math.min(0.0305, plateW * 0.8), sl = Math.min(0.0305, plateL * 0.42);
    for (const [y, c] of [[standH * 0.25, pcb], [standH * 0.55, std('#1d1d4a', 0.6, 0.1)]]) {
      add(new THREE.BoxGeometry(sw, 0.0012, sl), c, 0, y, 0);
      add(new THREE.BoxGeometry(sw * 0.3, 0.0012, sl * 0.3), black, 0, y + 0.001, 0);
      for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(sw * 0.12, 0.001, sl * 0.12), black, (k % 2 - 0.5) * sw * 0.55, y + 0.001, (Math.floor(k / 2) - 0.5) * sl * 0.55);
    }
    if (W > 0.1) { // low-ESR capacitor hanging out the back
      const cap = add(new THREE.CylinderGeometry(0.004, 0.004, 0.012, 12), std('#1b1b1b', 0.4, 0.3), 0, -armT / 2 - 0.004, plateL * 0.5 + 0.004); cap.rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.0041, 0.0041, 0.0015, 12), std('#9aa', 0.3, 0.9), 0, 0, -0.006, cap);
    }
  }

  // ---- battery (rounded pack, label, strap, leads)
  const [bw, bh, bl, batY, batZ] = spec.batBox;
  {
    const s = roundedRect(bw, bh, Math.min(bw, bh) * 0.18);
    const geo = new THREE.ExtrudeGeometry(s, { depth: bl, bevelEnabled: false, curveSegments: 6 }); geo.translate(0, 0, -bl / 2);
    add(geo, std(colors.battery, 0.45, 0.05), 0, batY, batZ);
    // printed label on both long sides
    const lbl = `${P.battery.cells}S ${P.battery.cap}`;
    const lm = std('#ffffff', 0.45, 0.05, { map: labelTex(lbl, colors.battery), transparent: false });
    for (const sx of [-1, 1]) { const l = add(new THREE.PlaneGeometry(bl * 0.8, bh * 0.8), lm, sx * (bw / 2 + 0.0004), batY, batZ); l.rotation.y = sx * Math.PI / 2; }
    const capM = std(colors.battery, 0.5, 0.05);
    for (const sz of [-1, 1]) { const c = add(new THREE.ShapeGeometry(s), capM, 0, batY, batZ + sz * bl / 2); if (sz < 0) c.rotation.y = Math.PI; }
    // strap + buckle
    const strap = std('#141414', 0.85, 0);
    for (const sz of [-0.22, 0.22]) {
      add(new THREE.BoxGeometry(bw + 0.003, 0.0012, 0.012), strap, 0, batY + bh / 2 + 0.0006, batZ + sz * bl);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.0012, bh + standH, 0.012), strap, sx * (bw / 2 + 0.0012), batY - standH / 2, batZ + sz * bl);
    }
    add(new THREE.BoxGeometry(0.01, 0.003, 0.014), metal, bw * 0.2, batY + bh / 2 + 0.002, batZ + 0.22 * bl);
    // main lead + XT60 + balance lead
    const lead = add(new THREE.CylinderGeometry(0.002, 0.002, bl * 0.35, 6), wireR, bw * 0.18, batY - bh * 0.25, batZ + bl * 0.6); lead.rotation.x = Math.PI / 2;
    if (W > 0.1) add(new THREE.BoxGeometry(0.006, 0.012, 0.013), std('#e8b923', 0.5, 0), bw * 0.18, batY - bh * 0.3, batZ + bl * 0.75);
    add(new THREE.BoxGeometry(0.006, 0.003, 0.012), std('#f2f2f2', 0.6, 0), -bw * 0.25, batY + bh / 2 + 0.002, batZ + bl * 0.42);
  }

  // ---- camera in TPU side mounts, tilted up
  const camZ = spec.cam.pos[2] + spec.cg[2] + 0.01;
  const cs = Math.max(0.008, Math.min(0.019, W * 0.08)) * (P.camera.mass > 25 ? 1.12 : 1);
  {
    const camG = new THREE.Group(); camG.position.set(0, standH * 0.55, camZ); camG.rotation.x = spec.cam.tilt; g.add(camG);
    const body = roundedRect(cs, cs, cs * 0.2);
    const bg = new THREE.ExtrudeGeometry(body, { depth: cs * 0.95, bevelEnabled: true, bevelSize: cs * 0.03, bevelThickness: cs * 0.03, bevelSegments: 2 }); bg.translate(0, 0, -cs * 0.47);
    add(bg, std('#1c1d20', 0.4, 0.5), 0, 0, 0, camG);
    if (P.camera.mass > 25) for (let k = -2; k <= 2; k++) add(new THREE.BoxGeometry(cs * 0.08, cs * 0.25, cs * 0.8), metal, k * cs * 0.2, cs * 0.6, 0, camG); // heat-sink fins
    const lens = add(new THREE.CylinderGeometry(cs * 0.36, cs * 0.42, cs * 0.55, 20), black, 0, 0, -cs * 0.75, camG); lens.rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(cs * 0.43, cs * 0.43, cs * 0.12, 20), std('#333', 0.3, 0.8), 0, 0, -cs * 0.55, camG).rotation.x = Math.PI / 2;
    add(new THREE.CircleGeometry(cs * 0.29, 20), glass, 0, 0, -cs * 1.03, camG).rotation.y = Math.PI;
    // TPU side mounts (rounded)
    const ms = roundedRect(cs * 1.5, cs * 1.6, cs * 0.45);
    for (const sx of [-1, 1]) {
      const mg = new THREE.ExtrudeGeometry(ms, { depth: 0.0025, bevelEnabled: false, curveSegments: 6 }); mg.rotateY(Math.PI / 2);
      add(mg, tpu, sx * (cs / 2 + 0.0015) - (sx > 0 ? 0 : 0.0025), standH * 0.5, camZ + cs * 0.1);
    }
  }
  // ---- action cameras on top
  const topY = batY + bh / 2;
  const actionCam = (w, h, d, y, z, tilt) => {
    const grp = new THREE.Group(); grp.position.set(0, y, z); grp.rotation.x = tilt; g.add(grp);
    const s = roundedRect(w, h, h * 0.15);
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2 }); geo.translate(0, 0, -d / 2);
    add(geo, std('#1a1a1c', 0.5, 0.2), 0, 0, 0, grp);
    const l = add(new THREE.CylinderGeometry(h * 0.28, h * 0.3, d * 0.4, 20), black, w * 0.2, 0, -d * 0.65, grp); l.rotation.x = Math.PI / 2;
    add(new THREE.CircleGeometry(h * 0.22, 20), glass, w * 0.2, 0, -d * 0.86, grp).rotation.y = Math.PI;
    add(new THREE.BoxGeometry(w * 0.8, 0.003, d * 1.1), tpu, 0, -h / 2 - 0.0015, 0, grp);
  };
  if (P.camera.mass > 100) actionCam(0.062, 0.045, 0.032, topY + 0.026, batZ - bl * 0.2, spec.cam.tilt * 0.8);
  else if (ex.cam2) actionCam(0.042, 0.03, 0.026, topY + 0.018, batZ - bl * 0.22, spec.cam.tilt * 0.8);
  // ---- GPS puck
  if (ex.gps) {
    const gz = plateL * 0.45;
    add(new THREE.CylinderGeometry(0.002, 0.003, 0.02, 6), tpu, 0, standH + 0.01, gz);
    add(new THREE.BoxGeometry(0.02, 0.006, 0.02), black, 0, standH + 0.023, gz);
    add(new THREE.SphereGeometry(0.01, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std('#f2f2f2', 0.5, 0.05), 0, standH + 0.026, gz).scale.set(1, 0.4, 1);
  }
  // ---- VTX antenna (rear) + receiver antennas
  {
    const antL = Math.max(0.025, W * 0.22);
    const grp = new THREE.Group(); grp.position.set(0, standH, plateL * 0.42); grp.rotation.x = 0.55; g.add(grp);
    add(new THREE.BoxGeometry(0.008, 0.012, 0.01), tpu, 0, 0.004, 0, grp);
    if (looks.antenna === 'patch') {
      add(new THREE.BoxGeometry(0.022, 0.026, 0.006), std('#e9e9e9', 0.6, 0), 0, 0.02, 0, grp);
    } else {
      const len = looks.antenna === 'stubby' ? antL * 0.35 : antL;
      add(new THREE.CylinderGeometry(0.0013, 0.0013, len, 6), black, 0, len / 2 + 0.008, 0, grp);
      if (looks.antenna === 'lollipop') add(new THREE.SphereGeometry(0.009, 16, 10), std(colors.canopy, 0.6, 0), 0, len + 0.01, 0, grp).scale.set(1, 1, 0.45);
      else if (looks.antenna === 'dipole') add(new THREE.CylinderGeometry(0.0025, 0.0025, len * 0.4, 8), std('#222', 0.5, 0), 0, len * 0.85 + 0.008, 0, grp);
      else add(new THREE.CylinderGeometry(0.004, 0.0025, len * 0.6, 10), std('#222', 0.5, 0), 0, len * 0.55 + 0.008, 0, grp);
    }
    for (const sx of [-1, 1]) {
      const rx = add(new THREE.CylinderGeometry(0.0006, 0.0006, antL * 0.6, 4), std('#222', 0.5, 0), sx * plateW * 0.3, standH + antL * 0.2, plateL * 0.4);
      rx.rotation.z = -sx * 0.9; rx.rotation.x = 0.4;
    }
  }

  // ---- motors + props (+ ducts / guards / LEDs)
  const props = [];
  const propOpacity = looks.propStyle === 'solid' ? 1 : 0.78;
  const bladeMat = new THREE.MeshStandardMaterial({ color: colors.prop, roughness: 0.35, metalness: 0.05, transparent: propOpacity < 1, opacity: propOpacity, side: THREE.DoubleSide,
    emissive: looks.propStyle === 'neon' ? colors.prop : '#000000', emissiveIntensity: looks.propStyle === 'neon' ? 0.9 : 0 });
  const discMat = new THREE.MeshBasicMaterial({ color: colors.prop, map: propBlurTex(P.prop.blades), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const nb = P.prop.blades, r0 = Math.max(0.0035, br * 0.38);
  const chord = R * (nb >= 4 ? 0.2 : nb === 3 ? 0.22 : 0.18);
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(r0, -chord * 0.35);
  bladeShape.bezierCurveTo(R * 0.35, -chord * 0.75, R * 0.8, -chord * 0.55, R * 0.97, -chord * 0.12);
  bladeShape.quadraticCurveTo(R * 1.0, chord * 0.12, R * 0.9, chord * 0.28);
  bladeShape.bezierCurveTo(R * 0.7, chord * 0.42, R * 0.35, chord * 0.48, r0, chord * 0.35);
  bladeShape.closePath();
  const bladeGeoBase = new THREE.ShapeGeometry(bladeShape, 10); bladeGeoBase.rotateX(-Math.PI / 2);
  const ledOn = !!ex.leds, ledCol = new THREE.Color(looks.led || '#00e5ff');
  spec.motors.forEach((m, i) => {
    const p = motorsF[i];
    const base = armT / 2;
    add(new THREE.CylinderGeometry(br * 0.92, br * 0.92, mh * 0.22, 20), dark, p[0], base + mh * 0.11, p[2]);
    add(new THREE.CylinderGeometry(br * 0.86, br * 0.86, mh * 0.1, 20), copper, p[0], base + mh * 0.27, p[2]); // windings peeking out
    add(new THREE.CylinderGeometry(br, br, mh * 0.62, 24), bell, p[0], base + mh * 0.62, p[2]);
    add(new THREE.CylinderGeometry(br * 1.01, br * 1.01, mh * 0.08, 24), black, p[0], base + mh * 0.42, p[2]); // magnet band
    // vented top cap
    const top = add(new THREE.CylinderGeometry(br * 0.98, br, mh * 0.06, 24), bell, p[0], base + mh * 0.96, p[2]);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; const v = add(new THREE.BoxGeometry(br * 0.5, mh * 0.07, br * 0.18), black, Math.cos(a) * br * 0.52, 0.0005, Math.sin(a) * br * 0.52, top); v.rotation.y = -a; }
    add(new THREE.CylinderGeometry(br * 0.18, br * 0.18, mh * 0.35, 10), metal, p[0], base + mh * 1.1, p[2]);
    const hub = new THREE.Group(); hub.position.set(p[0], base + mh * 1.07, p[2]); g.add(hub);
    const blades = new THREE.Group(); hub.add(blades);
    for (let b = 0; b < nb; b++) {
      const bl = new THREE.Mesh(bladeGeoBase, bladeMat);
      bl.rotation.x = 0.22 * -m.dir; // blade pitch, mirrored for CW/CCW
      if (m.dir > 0) bl.scale.z = -1;  // mirror planform for the other rotation direction
      const holder = new THREE.Group(); holder.rotation.y = b * Math.PI * 2 / nb; holder.add(bl); blades.add(holder);
    }
    add(new THREE.CylinderGeometry(r0 * 1.05, r0 * 1.15, 0.005, 16), bladeMat, 0, 0, 0, hub);
    add(new THREE.CylinderGeometry(r0 * 0.6, r0 * 0.75, 0.005, 6), std(colors.motor, 0.3, 0.9), 0, 0.004, 0, hub); // prop nut
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 48), discMat.clone());
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.0015; hub.add(disc);
    // ducts (cinewhoop) or bolt-on prop guards
    if (f.ducted) {
      const duct = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.003, R + 0.0045, Math.max(0.01, R * 0.55), 36, 1, true), std(colors.canopy, 0.75, 0, { side: THREE.DoubleSide }));
      duct.position.set(p[0], base + mh * 0.75, p[2]); g.add(duct);
      add(new THREE.TorusGeometry(R + 0.0045, 0.0018, 6, 36), std(colors.canopy, 0.7, 0), p[0], base + mh * 0.75 + R * 0.275, p[2]).rotation.x = Math.PI / 2;
    } else if (ex.guards) {
      const gr = add(new THREE.TorusGeometry(R + 0.006, Math.max(0.0015, R * 0.03), 8, 40), tpu, p[0], base + mh * 0.9, p[2]); gr.rotation.x = Math.PI / 2;
      const L = Math.hypot(p[0], p[2]), ux = p[0] / L, uz = p[2] / L;
      for (const a of [-0.9, 0, 0.9]) {
        const dx = Math.cos(a) * ux - Math.sin(a) * uz, dz = Math.sin(a) * ux + Math.cos(a) * uz;
        const st = add(new THREE.BoxGeometry(0.003, 0.003, R + 0.006), tpu, p[0] + dx * (R + 0.006) / 2, base + mh * 0.9, p[2] + dz * (R + 0.006) / 2);
        st.rotation.y = Math.atan2(dx, dz);
      }
    }
    if (ledOn) {
      const L = Math.hypot(p[0], p[2]);
      const strip = add(new THREE.BoxGeometry(armW * 0.5, 0.0015, L * 0.55), new THREE.MeshBasicMaterial({ color: ledCol }), p[0] * 0.55, -armT / 2 - 0.0012, p[2] * 0.55);
      strip.rotation.y = Math.atan2(p[0], p[2]);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: ledCol, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.set(p[0] * 0.55, -armT / 2 - 0.004, p[2] * 0.55); glow.scale.setScalar(L * 0.8); g.add(glow);
    }
    props.push({ blades, disc, dir: m.dir, angle: Math.random() * 6 });
  });

  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return {
    group: root,
    update(mw, dt) { // mw: motor angular speeds (rad/s)
      props.forEach((pr, i) => {
        const w = mw ? mw[i] : 0;
        // spin visually; above ~25 rev/s show a blurred disc instead of crisp blades (like a camera would)
        const shown = Math.min(w, 60);
        pr.angle += -pr.dir * shown * dt;
        pr.blades.rotation.y = pr.angle;
        const blur = Math.min(1, Math.max(0, (w - 120) / 600));
        pr.disc.material.opacity = blur * 0.85;
        pr.disc.rotation.z += -pr.dir * Math.min(w, 400) * dt * 0.37; // streaks drift like a rolling-shutter camera sees them
        pr.blades.visible = blur < 0.85;
      });
    },
    dispose() { root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); },
  };
}
