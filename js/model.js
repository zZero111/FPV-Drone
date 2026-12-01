// Procedural 3D model of a built quad, sized from its physical spec (metres).
import * as THREE from '../lib/three.module.min.js';

export function buildDroneModel(spec, colors) {
  const P = spec.parts, f = P.frame, W = spec.wheelbase;
  const root = new THREE.Group();
  const g = new THREE.Group(); // frame coordinates (frame centre at origin)
  g.position.set(-spec.cg[0], -spec.cg[1], -spec.cg[2]);
  root.add(g);
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.6, metalness: o.m ?? 0.1, ...(o.extra || {}) });
  const carbon = mat(colors.frame, { r: 0.45, m: 0.3 });
  const tpu = mat(colors.canopy, { r: 0.8 });
  const bell = mat(colors.motor, { r: 0.35, m: 0.7 });
  const dark = mat('#1a1a1a', { r: 0.5, m: 0.5 });
  const metal = mat('#9aa0a6', { r: 0.3, m: 0.9 });
  const add = (geo, m, x, y, z, parent = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); o.castShadow = true; return o; };

  const armT = f.armT / 1000, armW = f.armW / 1000;
  const plateW = W * f.plate, plateL = W * f.plate * 1.6;
  const motorsF = spec.motors.map(m => [m.pos[0] + spec.cg[0], 0, m.pos[2] + spec.cg[2]]);
  // bottom plate + arms
  add(new THREE.BoxGeometry(plateW, armT, plateL), carbon, 0, 0, 0);
  for (const p of motorsF) {
    const len = Math.hypot(p[0], p[2]);
    const arm = add(new THREE.BoxGeometry(armW, armT, len + armW), carbon, p[0] / 2, 0, p[2] / 2);
    arm.rotation.y = Math.atan2(p[0], p[2]);
  }
  // top plate + standoffs
  const standH = Math.max(0.006, W * 0.09);
  add(new THREE.BoxGeometry(plateW * 0.85, armT * 0.5, plateL * 0.8), carbon, 0, standH, 0);
  const sg = new THREE.CylinderGeometry(0.0025, 0.0025, standH, 6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(sg, metal, sx * plateW * 0.36, standH / 2, sz * plateL * 0.33);
  // stack (FC/ESC)
  add(new THREE.BoxGeometry(Math.min(0.03, plateW * 0.8), standH * 0.5, Math.min(0.03, plateL * 0.4)), mat('#16351f', { r: 0.7 }), 0, standH * 0.4, 0);

  // battery
  const [bw, bh, bl, batY, batZ] = spec.batBox;
  add(new THREE.BoxGeometry(bw, bh, bl), mat(colors.battery, { r: 0.5 }), 0, batY, batZ);
  add(new THREE.BoxGeometry(bw * 1.02, bh * 1.02, bl * 0.12), mat('#222', { r: 0.9 }), 0, batY, batZ + bl * 0.2); // strap
  add(new THREE.BoxGeometry(bw * 1.03, bh * 1.03, bl * 0.12), mat('#222', { r: 0.9 }), 0, batY, batZ - bl * 0.2);
  add(new THREE.CylinderGeometry(0.0015, 0.0015, bl * 0.6, 5), mat('#c22'), bw * 0.25, batY - bh * 0.2, batZ + bl * 0.75).rotation.x = Math.PI / 2;

  // camera, tilted up
  const camZ = spec.cam.pos[2] + spec.cg[2] + 0.01;
  const cs = Math.max(0.008, Math.min(0.019, W * 0.08));
  const camG = new THREE.Group(); camG.position.set(0, standH * 0.55, camZ); camG.rotation.x = spec.cam.tilt; g.add(camG);
  add(new THREE.BoxGeometry(cs, cs, cs), dark, 0, 0, 0, camG);
  const lens = add(new THREE.CylinderGeometry(cs * 0.38, cs * 0.42, cs * 0.6, 14), mat('#050505', { r: 0.1, m: 0.2 }), 0, 0, -cs * 0.75, camG);
  lens.rotation.x = Math.PI / 2;
  add(new THREE.CircleGeometry(cs * 0.3, 14), mat('#2a4a8a', { r: 0.05, m: 0.8 }), 0, 0, -cs * 1.06, camG).rotation.y = Math.PI;
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.003, cs * 1.4, cs * 1.3), tpu, sx * (cs / 2 + 0.002), standH * 0.55, camZ);
  if (P.camera.mass > 100) { // action camera on top
    const ac = add(new THREE.BoxGeometry(0.06, 0.044, 0.03), dark, 0, batY + bh / 2 + 0.03, batZ - bl * 0.25);
    ac.rotation.x = spec.cam.tilt * 0.8;
    add(new THREE.CylinderGeometry(0.01, 0.01, 0.01, 14), mat('#050505'), 0.012, 0, -0.018, ac).rotation.x = Math.PI / 2;
  }
  // antennas (rear)
  const antL = Math.max(0.02, W * 0.25);
  for (const sx of [-1, 1]) {
    const a = add(new THREE.CylinderGeometry(0.0012, 0.0012, antL, 5), mat('#111'), sx * plateW * 0.25, standH + antL * 0.4, plateL * 0.45);
    a.rotation.x = 0.6; a.rotation.z = -sx * 0.4;
    add(new THREE.BoxGeometry(0.003, 0.012, 0.008), tpu, sx * plateW * 0.25, standH, plateL * 0.42);
  }

  // motors + props
  const mh = P.motor.height / 1000, br = P.motor.bellR / 1000, R = spec.R;
  const props = [];
  const bladeMat = mat(colors.prop, { r: 0.4, extra: { transparent: true, opacity: 0.95 } });
  const discMat = new THREE.MeshBasicMaterial({ color: colors.prop, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  spec.motors.forEach((m, i) => {
    const p = motorsF[i];
    add(new THREE.CylinderGeometry(br * 0.95, br * 0.95, mh * 0.3, 16), dark, p[0], armT / 2 + mh * 0.15, p[2]);
    add(new THREE.CylinderGeometry(br, br, mh * 0.7, 16), bell, p[0], armT / 2 + mh * 0.65, p[2]);
    add(new THREE.CylinderGeometry(br * 0.25, br * 0.25, mh * 0.25, 8), metal, p[0], armT / 2 + mh * 1.1, p[2]);
    const hub = new THREE.Group(); hub.position.set(p[0], armT / 2 + mh * 1.05, p[2]); g.add(hub);
    const blades = new THREE.Group(); hub.add(blades);
    const nb = P.prop.blades;
    const chord = Math.max(0.004, R * 0.22);
    for (let b = 0; b < nb; b++) {
      const bg = new THREE.BoxGeometry(R * 0.92, 0.0012 + R * 0.01, chord);
      bg.translate(R * 0.5, 0, 0);
      const bl = new THREE.Mesh(bg, bladeMat);
      bl.rotation.y = b * Math.PI * 2 / nb; bl.rotation.x = 0.25 * -m.dir;
      const holder = new THREE.Group(); holder.rotation.y = b * Math.PI * 2 / nb; bl.rotation.y = 0;
      holder.add(bl); blades.add(holder);
    }
    add(new THREE.CylinderGeometry(br * 0.35, br * 0.35, 0.004, 10), bladeMat, 0, 0, 0, hub);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(R, 32), discMat.clone());
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.001; hub.add(disc);
    if (f.ducted) {
      const duct = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.003, R + 0.003, Math.max(0.01, R * 0.55), 28, 1, true), mat(colors.canopy, { r: 0.7, extra: { side: THREE.DoubleSide } }));
      duct.position.set(p[0], armT / 2 + mh * 0.7, p[2]); g.add(duct);
    }
    props.push({ blades, disc, dir: m.dir, angle: Math.random() * 6 });
  });

  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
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
        pr.disc.material.opacity = blur * 0.35;
        pr.blades.visible = blur < 0.85;
      });
    },
    dispose() { root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); } }); },
  };
}
