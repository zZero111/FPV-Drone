// Part catalogs for the drone builder. Units: grams, millimetres, inches (props), volts, amps, ohms.
// Numbers are realistic ballpark figures for generic (unbranded) FPV parts.

export const FRAMES = {
  whoop65:   { name: '65mm Whoop (ducted)',        wheelbase: 65,  maxProp: 1.25, mass: 4.5, armAngle: 45, ducted: true,  armW: 3,  armT: 2,   plate: 0.5,  durability: 0.7 },
  tooth3:    { name: '3" Toothpick',               wheelbase: 130, maxProp: 3.1,  mass: 17,  armAngle: 45, ducted: false, armW: 7,  armT: 2.5, plate: 0.38, durability: 0.8 },
  cine25:    { name: '2.5" Cinewhoop (ducted)',    wheelbase: 115, maxProp: 2.55, mass: 34,  armAngle: 45, ducted: true,  armW: 9,  armT: 2.5, plate: 0.45, durability: 1.2 },
  light4:    { name: '4" Lightweight',             wheelbase: 175, maxProp: 4.1,  mass: 38,  armAngle: 42, ducted: false, armW: 8,  armT: 3,   plate: 0.32, durability: 0.9 },
  cine3:     { name: '3" Cinewhoop (ducted)',      wheelbase: 142, maxProp: 3.1,  mass: 62,  armAngle: 45, ducted: true,  armW: 12, armT: 3,   plate: 0.42, durability: 1.3 },
  race5:     { name: '5" Racing (stretched X)',    wheelbase: 215, maxProp: 5.1,  mass: 82,  armAngle: 38, ducted: false, armW: 11, armT: 5,   plate: 0.3,  durability: 1.0 },
  free5:     { name: '5" Freestyle (true X)',      wheelbase: 225, maxProp: 5.2,  mass: 118, armAngle: 45, ducted: false, armW: 14, armT: 6,   plate: 0.34, durability: 1.35 },
  sqx5:      { name: '5" Squashed X',              wheelbase: 225, maxProp: 5.2,  mass: 112, armAngle: 52, ducted: false, armW: 13, armT: 5.5, plate: 0.33, durability: 1.3 },
  dead5:     { name: '5" Deadcat (props out of view)', wheelbase: 235, maxProp: 5.2, mass: 125, armAngle: 45, frontAngle: 62, rearAngle: 38, ducted: false, armW: 13, armT: 5.5, plate: 0.33, durability: 1.3 },
  lr6:       { name: '6" Mid-range',               wheelbase: 270, maxProp: 6.2,  mass: 140, armAngle: 45, ducted: false, armW: 13, armT: 5,   plate: 0.3,  durability: 1.15 },
  lr7:       { name: '7" Long Range',              wheelbase: 315, maxProp: 7.2,  mass: 165, armAngle: 45, ducted: false, armW: 15, armT: 5,   plate: 0.3,  durability: 1.1 },
  xclass10:  { name: '10" X-Class',                wheelbase: 450, maxProp: 10.2, mass: 380, armAngle: 45, ducted: false, armW: 25, armT: 8,   plate: 0.3,  durability: 1.5 },
};

// rm = phase resistance, i0 = no-load current, maxA = continuous current rating, bellR = bell radius (mm)
export const MOTORS = {
  m0802_19k: { name: '0802 19000KV',   kv: 19000, mass: 2.1, rm: 0.85,  i0: 0.25, maxA: 4,  bellR: 5,  height: 6 },
  m1103_11k: { name: '1103 11000KV',   kv: 11000, mass: 3.8, rm: 0.42,  i0: 0.3,  maxA: 7,  bellR: 7,  height: 7 },
  m1204_5k:  { name: '1204 5000KV',    kv: 5000,  mass: 7,   rm: 0.19,  i0: 0.4,  maxA: 12, bellR: 7.5, height: 8 },
  m1404_38:  { name: '1404 3800KV',    kv: 3800,  mass: 9,   rm: 0.21,  i0: 0.4,  maxA: 14, bellR: 9,  height: 9 },
  m1404_46:  { name: '1404 4600KV',    kv: 4600,  mass: 9,   rm: 0.15,  i0: 0.5,  maxA: 16, bellR: 9,  height: 9 },
  m1804_24:  { name: '1804 2450KV',    kv: 2450,  mass: 15,  rm: 0.12,  i0: 0.5,  maxA: 20, bellR: 11, height: 10 },
  m2207_19:  { name: '2207 1950KV',    kv: 1950,  mass: 32,  rm: 0.065, i0: 1.2,  maxA: 45, bellR: 14, height: 15 },
  m2207_25:  { name: '2207 2550KV',    kv: 2550,  mass: 32,  rm: 0.038, i0: 1.6,  maxA: 50, bellR: 14, height: 15 },
  m2306_24:  { name: '2306 2400KV',    kv: 2400,  mass: 31,  rm: 0.042, i0: 1.5,  maxA: 48, bellR: 14, height: 14 },
  m2306_17:  { name: '2306 1750KV',    kv: 1750,  mass: 31,  rm: 0.078, i0: 1.0,  maxA: 40, bellR: 14, height: 14 },
  m2806_13:  { name: '2806.5 1300KV',  kv: 1300,  mass: 46,  rm: 0.085, i0: 0.9,  maxA: 40, bellR: 16, height: 17 },
  m3115_9:   { name: '3115 900KV',     kv: 900,   mass: 76,  rm: 0.075, i0: 1.0,  maxA: 55, bellR: 18, height: 20 },
  m4214_49:  { name: '4214 490KV',     kv: 490,   mass: 140, rm: 0.09,  i0: 0.8,  maxA: 60, bellR: 23, height: 24 },
};

// dia/pitch in inches, mass in grams (per prop)
export const PROPS = {
  p31mm:   { name: '31mm 4-blade (1.2")',  dia: 1.22, pitch: 0.75, blades: 4, mass: 0.3 },
  p2x3:    { name: '2" tri-blade',         dia: 2.0,  pitch: 1.9,  blades: 3, mass: 0.6 },
  p25x4:   { name: '2.5" quad-blade',      dia: 2.5,  pitch: 2.0,  blades: 4, mass: 0.9 },
  p3x3:    { name: '3x3 tri-blade',        dia: 3.0,  pitch: 3.0,  blades: 3, mass: 1.6 },
  p3x2:    { name: '3x2 bi-blade',         dia: 3.0,  pitch: 2.0,  blades: 2, mass: 1.2 },
  p4x25x3: { name: '4x2.5 tri-blade',      dia: 4.0,  pitch: 2.5,  blades: 3, mass: 2.4 },
  p5x43x3: { name: '5x4.3 tri-blade',      dia: 5.0,  pitch: 4.3,  blades: 3, mass: 4.3 },
  p51x5x3: { name: '5.1x5 tri-blade (race)', dia: 5.1, pitch: 5.0, blades: 3, mass: 4.0 },
  p51x35x3:{ name: '5.1x3.5 tri-blade (smooth)', dia: 5.1, pitch: 3.5, blades: 3, mass: 4.2 },
  p5x45x2: { name: '5x4.5 bi-blade',       dia: 5.0,  pitch: 4.5,  blades: 2, mass: 3.4 },
  p6x3x3:  { name: '6x3 tri-blade',        dia: 6.0,  pitch: 3.0,  blades: 3, mass: 5.5 },
  p7x4x2:  { name: '7x4 bi-blade',         dia: 7.0,  pitch: 4.0,  blades: 2, mass: 7.0 },
  p7x35x3: { name: '7x3.5 tri-blade',      dia: 7.0,  pitch: 3.5,  blades: 3, mass: 9.0 },
  p10x5x3: { name: '10x5 tri-blade',       dia: 10.0, pitch: 5.0,  blades: 3, mass: 24 },
};

// Electronics stack: ESC rating per motor + flight controller weight
export const ESCS = {
  aio5:   { name: 'Whoop AIO (5A)',       maxA: 5,  mass: 3 },
  aio20:  { name: 'AIO board (20A)',      maxA: 20, mass: 6 },
  s35:    { name: 'Stack 35A',            maxA: 35, mass: 14 },
  s45:    { name: 'Stack 45A',            maxA: 45, mass: 16 },
  s55:    { name: 'Stack 55A',            maxA: 55, mass: 19 },
  s80:    { name: 'Stack 80A (X-Class)',  maxA: 80, mass: 34 },
};

// cells, capacity (mAh), C rating, chemistry
export const BATTERIES = {
  b1s300:  { name: '1S 300mAh LiPo',        cells: 1, cap: 300,  C: 60,  chem: 'lipo' },
  b1s450:  { name: '1S 450mAh LiPo',        cells: 1, cap: 450,  C: 80,  chem: 'lipo' },
  b2s450:  { name: '2S 450mAh LiPo',        cells: 2, cap: 450,  C: 80,  chem: 'lipo' },
  b3s650:  { name: '3S 650mAh LiPo',        cells: 3, cap: 650,  C: 75,  chem: 'lipo' },
  b4s450:  { name: '4S 450mAh LiPo',        cells: 4, cap: 450,  C: 80,  chem: 'lipo' },
  b4s650:  { name: '4S 650mAh LiPo',        cells: 4, cap: 650,  C: 75,  chem: 'lipo' },
  b4s850:  { name: '4S 850mAh LiPo',        cells: 4, cap: 850,  C: 100, chem: 'lipo' },
  b4s1300: { name: '4S 1300mAh LiPo',       cells: 4, cap: 1300, C: 100, chem: 'lipo' },
  b4s1550: { name: '4S 1550mAh LiPo',       cells: 4, cap: 1550, C: 100, chem: 'lipo' },
  b6s850:  { name: '6S 850mAh LiPo',        cells: 6, cap: 850,  C: 100, chem: 'lipo' },
  b6s1100: { name: '6S 1100mAh LiPo',       cells: 6, cap: 1100, C: 120, chem: 'lipo' },
  b6s1300: { name: '6S 1300mAh LiPo',       cells: 6, cap: 1300, C: 120, chem: 'lipo' },
  b6s1800: { name: '6S 1800mAh LiPo',       cells: 6, cap: 1800, C: 100, chem: 'lipo' },
  b4s3000li:{ name: '4S 3000mAh Li-ion',    cells: 4, cap: 3000, C: 12,  chem: 'liion' },
  b6s3000li:{ name: '6S 3000mAh Li-ion',    cells: 6, cap: 3000, C: 12,  chem: 'liion' },
  b6s4000: { name: '6S 4000mAh LiPo',       cells: 6, cap: 4000, C: 75,  chem: 'lipo' },
  b6s6000: { name: '6S 6000mAh LiPo',       cells: 6, cap: 6000, C: 60,  chem: 'lipo' },
};

export const CAMERAS = {
  whoopcam: { name: 'Whoop camera + VTX (AIO)', mass: 3.5 },
  nano:     { name: 'Analog nano camera + VTX', mass: 9 },
  micro:    { name: 'Analog micro camera + VTX', mass: 16 },
  digital:  { name: 'Digital HD system',         mass: 34 },
  actioncam:{ name: 'Digital HD + action camera', mass: 160 },
};

// Optional add-ons. mass in grams; drag = multiplier on body drag; tough = crash durability multiplier
export const EXTRAS = {
  guards: { name: 'Prop guards',        desc: 'Bumpers around the props: survive more knocks, but heavier and draggier.', mass: 0, drag: 1.25, tough: 1.35 },
  leds:   { name: 'LED strips',         desc: 'Glowing strips under the arms (+3g).', mass: 3 },
  gps:    { name: 'GPS module',         desc: 'GPS puck on the back (+9g). Adds a home arrow and distance to the OSD.', mass: 9 },
  buzzer: { name: 'Lost-model buzzer',  desc: 'Beeps after a crash so you can find it (+1g).', mass: 1 },
  cam2:   { name: 'Naked action cam',   desc: 'Stripped-down action camera on top for HD footage (+32g).', mass: 32 },
};
export const LOOKS = {
  finish:  { label: 'Frame finish',   opts: { gloss: 'Gloss carbon', matte: 'Matte carbon', forged: 'Forged carbon', painted: 'Painted' } },
  propStyle: { label: 'Prop style',   opts: { translucent: 'Translucent', solid: 'Solid', neon: 'Neon glow' } },
  bellStyle: { label: 'Motor bells',  opts: { anodized: 'Anodised', matte: 'Matte', chrome: 'Chrome' } },
  antenna: { label: 'VTX antenna',    opts: { lollipop: 'Lollipop', dipole: 'Dipole stick', stubby: 'Stubby', patch: 'Patch' } },
};
export const DEFAULT_LOOKS = { finish: 'gloss', propStyle: 'translucent', bellStyle: 'anodized', antenna: 'lollipop', led: '#00e5ff' };

export const PART_LISTS = {
  frame: FRAMES, motor: MOTORS, prop: PROPS, esc: ESCS, battery: BATTERIES, camera: CAMERAS,
};

export const DEFAULT_COLORS = { frame: '#222428', motor: '#e8442e', prop: '#ff8a1f', battery: '#f4c430', canopy: '#2fd0ff' };
export const PAINT_SCHEMES = {
  'Stealth':   { frame: '#18191c', motor: '#2a2b2f', prop: '#3a3d44', battery: '#202124', canopy: '#2f3136' },
  'Race Orange': { frame: '#1d1f24', motor: '#ff6a00', prop: '#ff8a1f', battery: '#f2f2f2', canopy: '#ff6a00' },
  'Ice':       { frame: '#d9e6f2', motor: '#8fd3ff', prop: '#e8f6ff', battery: '#2b6cb0', canopy: '#8fd3ff' },
  'Toxic':     { frame: '#141414', motor: '#7cff00', prop: '#b6ff3b', battery: '#262626', canopy: '#7cff00' },
  'Bubblegum': { frame: '#ff6fb5', motor: '#ffd1ec', prop: '#ffffff', battery: '#7a4cff', canopy: '#ff2f92' },
  'Gold':      { frame: '#1b1b1b', motor: '#d4af37', prop: '#d4af37', battery: '#111111', canopy: '#d4af37' },
  'Police':    { frame: '#0f1a3a', motor: '#1e5eff', prop: '#ff2a2a', battery: '#f2f2f2', canopy: '#1e5eff' },
};

export const PRESETS = [
  { name: '5" Freestyle 6S', extras: { leds: true, buzzer: true }, frame: 'free5', motor: 'm2207_19', prop: 'p5x43x3', esc: 's45', battery: 'b6s1300', camera: 'digital', camTilt: 30,
    colors: { frame: '#1d1f24', motor: '#e8442e', prop: '#ff8a1f', battery: '#f4c430', canopy: '#2fd0ff' } },
  { name: '5" Racer 4S', frame: 'race5', motor: 'm2207_25', prop: 'p51x5x3', esc: 's55', battery: 'b4s1300', camera: 'nano', camTilt: 40,
    colors: { frame: '#14161a', motor: '#39d353', prop: '#39d353', battery: '#ececec', canopy: '#ff2f6d' } },
  { name: '3" Cinewhoop', frame: 'cine3', motor: 'm1404_38', prop: 'p3x3', esc: 'aio20', battery: 'b4s850', camera: 'digital', camTilt: 10,
    colors: { frame: '#2b2b33', motor: '#7a5cff', prop: '#9fd1ff', battery: '#3a7bd5', canopy: '#7a5cff' } },
  { name: '2.5" Cinewhoop', frame: 'cine25', motor: 'm1204_5k', prop: 'p25x4', esc: 'aio20', battery: 'b4s450', camera: 'nano', camTilt: 8,
    colors: { frame: '#26262e', motor: '#ffb020', prop: '#ffe08a', battery: '#2b2b2b', canopy: '#ffb020' } },
  { name: '4" Lightweight', frame: 'light4', motor: 'm1804_24', prop: 'p4x25x3', esc: 'aio20', battery: 'b4s650', camera: 'nano', camTilt: 30,
    colors: { frame: '#121212', motor: '#00d0ff', prop: '#00d0ff', battery: '#eeeeee', canopy: '#00d0ff' } },
  { name: '5" Deadcat Cine', frame: 'dead5', motor: 'm2306_17', prop: 'p51x35x3', esc: 's45', battery: 'b6s1300', camera: 'digital', camTilt: 12,
    colors: { frame: '#1c1c20', motor: '#c0c4cc', prop: '#9fd1ff', battery: '#222222', canopy: '#ff5050' }, extras: { cam2: true, gps: true }, looks: { finish: 'matte', propStyle: 'translucent', bellStyle: 'chrome', antenna: 'patch', led: '#ff3030' } },
  { name: '3" Toothpick', frame: 'tooth3', motor: 'm1404_46', prop: 'p3x2', esc: 'aio20', battery: 'b3s650', camera: 'nano', camTilt: 25,
    colors: { frame: '#111', motor: '#ffd23f', prop: '#ff4d4d', battery: '#ececec', canopy: '#ffd23f' } },
  { name: 'Tiny Whoop', frame: 'whoop65', motor: 'm0802_19k', prop: 'p31mm', esc: 'aio5', battery: 'b1s300', camera: 'whoopcam', camTilt: 15,
    colors: { frame: '#ff4fb0', motor: '#c0c0c0', prop: '#ffffff', battery: '#7b7b7b', canopy: '#ff4fb0' } },
  { name: '7" Long Range', frame: 'lr7', motor: 'm2806_13', prop: 'p7x4x2', esc: 's45', battery: 'b6s3000li', camera: 'digital', camTilt: 20,
    colors: { frame: '#1b1e22', motor: '#4ca3ff', prop: '#d9dde3', battery: '#2a6f3c', canopy: '#4ca3ff' } },
  { name: '10" X-Class', frame: 'xclass10', motor: 'm4214_49', prop: 'p10x5x3', esc: 's80', battery: 'b6s6000', camera: 'micro', camTilt: 30,
    colors: { frame: '#202020', motor: '#ff7b00', prop: '#ff7b00', battery: '#f2f2f2', canopy: '#ff7b00' } },
];

export function normalizeBuild(b) {
  b.colors = Object.assign({}, DEFAULT_COLORS, b.colors || {});
  b.extras = Object.assign({}, b.extras || {});
  b.looks = Object.assign({}, DEFAULT_LOOKS, b.looks || {});
  return b;
}
export function defaultBuild() {
  return normalizeBuild(JSON.parse(JSON.stringify(PRESETS[0])));
}
