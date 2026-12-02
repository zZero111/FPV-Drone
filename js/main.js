import * as THREE from '../lib/three.module.min.js';
import { PART_LISTS, PRESETS, DEFAULT_COLORS, defaultBuild, normalizeBuild, EXTRAS, LOOKS, PAINT_SCHEMES } from './parts.js?v=202612021230';
import { deriveSpec, Quad, PHYS_HZ, DEFAULT_TUNE, actualRate, qRot } from './sim.js?v=202612021230';
import { buildDroneModel } from './model.js?v=202612021230';
import { buildWorld, TRACKS, MAPS } from './world.js?v=202612021230';
import { TrickScorer, MEDALS, medalFor, trackMedals, Recorder, sampleAt, packGhost } from './game.js?v=202612021230';
import { VideoFX } from './fx.js?v=202612021230';
import { Net } from './net.js?v=202612021230';
import { TRICK_GUIDE } from './game.js?v=202612021230';
import { Input, DEFAULT_PAD, PAD_PRESETS, DEFAULT_TOUCH, DEFAULT_KBM, RADIO_RE } from './input.js?v=202612021230';
import { DroneAudio } from './audio.js?v=202612021230';

export const VERSION = '202612021230';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clone = o => JSON.parse(JSON.stringify(o));
const fmtTime = t => { if (t == null) return '--:--.--'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };

// ---------------- persistent state ----------------
const SAVE_KEY = 'fpvforge.v1';
const DEFAULT_SETTINGS = { fov: 118, quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high', sound: true, wind: 2, gusts: true, crash: 'tough', sticks: true, mode: 'easy', track: 0, autoRespawn: true, touchSens: 1, pilotName: '', gateScale: 1.4, map: 'valley', gameMode: 'race', look: 'digital', ghost: true, tiltComp: true, rateProfile: 'intermediate', view: 'fpv', staticFx: true };
let state = { kbm: clone(DEFAULT_KBM), trackByMap: {}, chal: {}, ghosts: {}, touch: clone(DEFAULT_TOUCH), build: defaultBuild(), tune: clone(DEFAULT_TUNE), settings: clone(DEFAULT_SETTINGS), pad: clone(DEFAULT_PAD), saved: [], best: {} };
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (s) {
    state = Object.assign(state, s);
    state.settings = Object.assign(clone(DEFAULT_SETTINGS), s.settings || {});
    if (!state.settings.v2) { state.settings.v2 = true; state.settings.mode = 'easy'; state.settings.crash = 'tough'; } // new easier defaults
    state.tune = Object.assign(clone(DEFAULT_TUNE), s.tune || {});
    if (!state.settings.v3) { state.settings.v3 = true; state.tune.easyAngle = Math.max(40, state.tune.easyAngle || 0); state.tune.angleHold = true; } // faster Easy mode + height hold in Angle
    state.pad = Object.assign(clone(DEFAULT_PAD), s.pad || {});
    normalizeBuild(state.build);
    state.touch = Object.assign(clone(DEFAULT_TOUCH), s.touch || {});
    state.kbm = Object.assign(clone(DEFAULT_KBM), s.kbm || {});
  }
} catch (e) { /* ignore corrupt save */ }
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { } };

// ---------------- renderer + scenes ----------------
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const fx = new VideoFX(renderer);
const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 4000);
let world = null; // built lazily on first flight
const show = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(32, 1, 0.005, 50), yaw: 0.6, pitch: 0.42, zoom: 0.72, drag: null, model: null };
{
  const s = show.scene;
  s.background = new THREE.Color('#12151b');
  s.add(new THREE.HemisphereLight('#e8eef8', '#20242c', 0.75));
  const key = new THREE.DirectionalLight('#ffffff', 2.4); key.position.set(2, 4, 3); s.add(key);
  const rim = new THREE.DirectionalLight('#a9c8ff', 0.7); rim.position.set(-3, 2, -3); s.add(rim);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.02, 64), new THREE.MeshStandardMaterial({ color: '#161a21', roughness: 0.95, envMapIntensity: 0.1 }));
  floor.position.y = -0.01; s.add(floor); show.floor = floor;
  const grid = new THREE.GridHelper(2, 20, '#2c3440', '#232a33'); grid.position.y = 0.001; s.add(grid); show.grid = grid;
}

// studio environment map: soft light panels so carbon, metal and clear-coat get real reflections
let ENV_MAP = null;
{
  const env = new THREE.Scene();
  env.background = new THREE.Color('#1c1f25');
  const panel = (c, i, x, y, z, sx, sy, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m); };
  panel('#ffffff', 1.5, 0, 6, 0, 8, 8, 0, Math.PI / 2);
  panel('#fff3e0', 1.0, 7, 2, 0, 5, 4, -Math.PI / 2);
  panel('#d8e8ff', 0.8, -7, 2, 2, 5, 4, Math.PI / 2);
  panel('#ffffff', 0.5, 0, 1, -7, 10, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: '#22252b' })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2; env.add(floor);
  const pm = new THREE.PMREMGenerator(renderer);
  ENV_MAP = pm.fromScene(env, 0.02).texture;
  show.scene.environment = ENV_MAP;
}
function applyQuality() {
  const q = state.settings.quality;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 2 : 1.25));
  renderer.shadowMap.enabled = q === 'high';
}
applyQuality();

// ---------------- app state ----------------
let mode = 'garage'; // 'garage' | 'fly'
let spec = deriveSpec(state.build);
let quad = null, flyModel = null, blob = null, portal = null;
const input = new Input($('#sticks'));
input.setPadConfig(state.pad);
input.kbm = state.kbm;
const audio = new DroneAudio();
let lap = { next: 0, running: false, start: 0, last: null, count: 0 };
let staticT = 0, paused = false, toastT = 0, gust = [0, 0, 0], prevPadArm = null, prevPadMode = null;

function toast(msg, ms = 1800) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); toastT = performance.now() + ms; }

// ---------------- garage UI ----------------
function partSpecLine(kind, p) {
  switch (kind) {
    case 'frame': return `${p.wheelbase}mm wheelbase · fits ≤${p.maxProp}" props · ${p.mass}g${p.ducted ? ' · ducted' : ''}`;
    case 'motor': return `${p.kv}KV · ${p.mass}g · ${p.maxA}A rated`;
    case 'prop': return `${p.dia}" × ${p.pitch}" pitch · ${p.blades} blades · ${p.mass}g each`;
    case 'esc': return `${p.maxA}A per motor · ${p.mass}g`;
    case 'battery': return `${p.cells}S (${(p.cells * 3.7).toFixed(1)}V nominal) · ${p.cap}mAh · ${p.C}C`;
    case 'camera': return `${p.mass}g`;
  }
  return '';
}
const PART_LABEL = { frame: 'Frame', motor: 'Motors', prop: 'Propellers', esc: 'ESC / Flight controller', battery: 'Battery', camera: 'Camera & video' };
function buildPartUI() {
  const box = $('#parts'); box.innerHTML = '';
  for (const kind of Object.keys(PART_LISTS)) {
    const row = document.createElement('div'); row.className = 'part';
    const opts = Object.entries(PART_LISTS[kind]).map(([id, p]) => `<option value="${id}">${p.name}</option>`).join('');
    row.innerHTML = `<label>${PART_LABEL[kind]}</label><select data-kind="${kind}">${opts}</select><div class="specline"></div>`;
    box.appendChild(row);
    const sel = row.querySelector('select');
    sel.value = state.build[kind];
    sel.addEventListener('change', () => { state.build[kind] = sel.value; onBuildChanged(); });
  }
}
function syncBuildUI() {
  for (const sel of $$('#parts select')) {
    const k = sel.dataset.kind; sel.value = state.build[k];
    sel.parentElement.querySelector('.specline').textContent = partSpecLine(k, PART_LISTS[k][state.build[k]]);
  }
  for (const inp of $$('#colors input')) inp.value = state.build.colors[inp.dataset.c] || DEFAULT_COLORS[inp.dataset.c];
  $('#camTilt').value = state.build.camTilt; $('#camTiltV').textContent = state.build.camTilt + '°';
  $('#propsOut').checked = !!state.build.propsOut;
  $('#buildName').value = state.build.name || '';
  for (const c of $$('#extras input')) c.checked = !!state.build.extras[c.dataset.x];
  for (const sel of $$('#looks select')) sel.value = state.build.looks[sel.dataset.l];
  $('#ledColor').value = state.build.looks.led || '#00e5ff';
}
function renderStats() {
  const st = spec.stats;
  const cell = (k, v, sub = '', cls = '') => `<div class="stat ${cls}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`;
  const twrCls = st.twr < 1.05 ? 'bad' : st.twr < 2 ? 'warn' : 'good';
  $('#stats').innerHTML =
    cell('All-up weight', `${st.massG.toFixed(0)} g`, `${(spec.mass * 9.81).toFixed(1)} N`) +
    cell('Max thrust', `${(st.maxThrustG / 1000).toFixed(2)} kg`, `${(st.maxThrustG / 4).toFixed(0)} g / motor`) +
    cell('Thrust : weight', `${st.twr.toFixed(1)} : 1`, '', twrCls) +
    cell('Hover throttle', `${(st.hoverDuty * 100).toFixed(0)} %`, `${st.hoverAmps.toFixed(1)} A at hover`) +
    cell('Flight time', `${st.flightMin.toFixed(1)} min`, 'mixed flying, 80% discharge') +
    cell('Top speed', `${(st.vmax * 3.6).toFixed(0)} km/h`, `${(st.vmax * 2.237).toFixed(0)} mph`) +
    cell('Peak current', `${st.peakAmps.toFixed(0)} A`, `${st.maxMotorA.toFixed(0)} A / motor`) +
    cell('Best lap', fmtTime(state.best[bestKey()]), world ? ((world.tracks[world.track] || {}).name || 'no track') : ((TRACKS[state.settings.track] || {}).name || 'no track'));
  const w = $('#warnings');
  w.innerHTML = st.errors.map(e => `<div class="err">⛔ ${e}</div>`).join('') + st.warnings.map(e => `<div class="wrn">⚠️ ${e}</div>`).join('') +
    (st.errors.length + st.warnings.length === 0 ? '<div class="ok">✅ Balanced build. Ready to fly.</div>' : '');
  $('#flyBtn').classList.toggle('disabled', st.errors.length > 0);
}
const trackName = () => world ? (world.map + '|' + ((world.tracks[world.track] || {}).name || 'free')) : ((TRACKS[state.settings.track] || {}).name || 'free');
const bestKey = () => [trackName(), state.build.frame, state.build.motor, state.build.prop, state.build.battery, state.build.esc, state.build.camera].join('|');
function onBuildChanged() {
  spec = deriveSpec(state.build);
  syncBuildUI(); renderStats(); rebuildShowModel(); save();
}
function rebuildShowModel() {
  if (show.model) { show.scene.remove(show.model.group); show.model.dispose(); }
  show.model = buildDroneModel(spec, state.build.colors, state.build.looks, state.build.extras);
  const lift = -Math.min(...spec.contacts.map(c => c[1]));
  show.model.group.position.y = lift;
  show.scene.add(show.model.group);
  const s = spec.wheelbase / 2 + spec.R + 0.02;
  show.floor.scale.set(s * 1.3, 1, s * 1.3); show.grid.scale.setScalar(s * 1.3);
}
function renderSaved() {
  const box = $('#savedList');
  box.innerHTML = state.saved.length ? '' : '<div class="muted">No saved builds yet.</div>';
  state.saved.forEach((b, i) => {
    const d = document.createElement('div'); d.className = 'saved';
    d.innerHTML = `<span>${b.name || 'Build ' + (i + 1)}</span><button data-a="load">Load</button><button data-a="del" class="ghost">✕</button>`;
    d.querySelector('[data-a=load]').onclick = () => { state.build = normalizeBuild(clone(b)); onBuildChanged(); toast('Loaded ' + (b.name || 'build')); };
    d.querySelector('[data-a=del]').onclick = () => { state.saved.splice(i, 1); save(); renderSaved(); };
    box.appendChild(d);
  });
}
function initGarage() {
  buildPartUI();
  const pre = $('#presetSel');
  pre.innerHTML = '<option value="">Load a preset build…</option>' + PRESETS.map((p, i) => `<option value="${i}">${p.name}</option>`).join('');
  pre.onchange = () => { if (pre.value === '') return; state.build = normalizeBuild(clone(PRESETS[+pre.value])); pre.value = ''; onBuildChanged(); toast('Preset loaded'); };
  // accessories
  $('#extras').innerHTML = Object.entries(EXTRAS).map(([k, x]) => `<label class="extra"><input type="checkbox" data-x="${k}"><span><b>${x.name}</b><br><small>${x.desc}</small></span></label>`).join('');
  for (const c of $$('#extras input')) c.onchange = () => { state.build.extras[c.dataset.x] = c.checked; onBuildChanged(); };
  // looks
  $('#looks').innerHTML = Object.entries(LOOKS).map(([k, l]) => `<div class="look"><label>${l.label}</label><select data-l="${k}">${Object.entries(l.opts).map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>`).join('')
    + `<div class="look"><label>LED colour</label><input type="color" id="ledColor"></div>`;
  for (const sel of $$('#looks select')) sel.onchange = () => { state.build.looks[sel.dataset.l] = sel.value; rebuildShowModel(); save(); };
  $('#ledColor').oninput = e => { state.build.looks.led = e.target.value; if (!state.build.extras.leds) { state.build.extras.leds = true; onBuildChanged(); } else { rebuildShowModel(); save(); } };
  $('#schemes').innerHTML = Object.entries(PAINT_SCHEMES).map(([n, c]) => `<button class="scheme" data-s="${n}" title="${n}"><i style="background:linear-gradient(135deg,${c.frame} 0 40%,${c.motor} 40% 60%,${c.prop} 60% 80%,${c.canopy} 80%)"></i>${n}</button>`).join('');
  for (const b of $$('#schemes button')) b.onclick = () => { state.build.colors = Object.assign({}, PAINT_SCHEMES[b.dataset.s]); syncBuildUI(); rebuildShowModel(); save(); };
  for (const inp of $$('#colors input')) inp.addEventListener('input', () => { state.build.colors[inp.dataset.c] = inp.value; rebuildShowModel(); save(); });
  $('#camTilt').addEventListener('input', e => { state.build.camTilt = +e.target.value; $('#camTiltV').textContent = e.target.value + '°'; spec = deriveSpec(state.build); rebuildShowModel(); save(); });
  $('#propsOut').addEventListener('change', e => { state.build.propsOut = e.target.checked; onBuildChanged(); });
  $('#buildName').addEventListener('input', e => { state.build.name = e.target.value; save(); });
  $('#saveBuild').onclick = () => {
    const name = (state.build.name || '').trim() || 'My build';
    state.build.name = name;
    const i = state.saved.findIndex(b => b.name === name);
    if (i >= 0) state.saved[i] = clone(state.build); else state.saved.push(clone(state.build));
    save(); renderSaved(); toast('Saved "' + name + '"');
  };
  for (const t of $$('.tabs button')) t.onclick = () => {
    $$('.tabs button').forEach(b => b.classList.toggle('on', b === t));
    $$('.tab').forEach(s => s.classList.toggle('on', s.id === 'tab-' + t.dataset.tab));
    if (t.dataset.tab === 'tune') drawRates();
  };
  $('#flyBtn').onclick = startFlying;
  initTune(); initControls();
  syncBuildUI(); renderStats(); renderSaved(); rebuildShowModel();
  // orbit drag on the preview
  canvas.addEventListener('pointerdown', e => { if (mode !== 'garage') return; show.drag = [e.clientX, e.clientY, show.yaw, show.pitch]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!show.drag) return; show.yaw = show.drag[2] - (e.clientX - show.drag[0]) * 0.01; show.pitch = Math.max(-0.2, Math.min(1.4, show.drag[3] + (e.clientY - show.drag[1]) * 0.01)); });
  canvas.addEventListener('pointerup', () => { show.drag = null; });
  canvas.addEventListener('wheel', e => { if (mode === 'garage') { show.zoom = Math.max(0.5, Math.min(2.5, show.zoom * (1 + e.deltaY * 0.001))); e.preventDefault(); } }, { passive: false });
}

// ---------------- tune tab ----------------
function slider(parent, label, min, max, step, get, set, fmt = v => v) {
  const d = document.createElement('div'); d.className = 'slider';
  d.innerHTML = `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}"><span></span>`;
  const inp = d.querySelector('input'), out = d.querySelector('span');
  inp.value = get(); out.textContent = fmt(get());
  inp.addEventListener('input', () => { set(+inp.value); out.textContent = fmt(+inp.value); save(); });
  parent.appendChild(d); return inp;
}
function initTune() {
  const r = $('#rates'); r.innerHTML = '';
  for (const ax of ['roll', 'pitch', 'yaw']) {
    const h = document.createElement('h4'); h.textContent = ax[0].toUpperCase() + ax.slice(1); r.appendChild(h);
    slider(r, 'Center sensitivity', 10, 400, 5, () => state.tune.rates[ax][0], v => { state.tune.rates[ax][0] = v; drawRates(); }, v => v + '°/s');
    slider(r, 'Max rate', 100, 1800, 10, () => state.tune.rates[ax][1], v => { state.tune.rates[ax][1] = v; drawRates(); }, v => v + '°/s');
    slider(r, 'Expo', 0, 1, 0.01, () => state.tune.rates[ax][2], v => { state.tune.rates[ax][2] = v; drawRates(); }, v => (+v).toFixed(2));
  }
  const p = $('#pids'); p.innerHTML = '';
  const pct = v => Math.round(v * 100) + '%';
  slider(p, 'P gain', 0.2, 2.5, 0.05, () => state.tune.pid.p, v => state.tune.pid.p = v, pct);
  slider(p, 'I gain', 0, 3, 0.05, () => state.tune.pid.i, v => state.tune.pid.i = v, pct);
  slider(p, 'D gain', 0, 3, 0.05, () => state.tune.pid.d, v => state.tune.pid.d = v, pct);
  slider(p, 'Feedforward', 0, 2, 0.05, () => state.tune.pid.ff, v => state.tune.pid.ff = v, pct);
  slider(p, 'Gyro filter', 40, 400, 5, () => state.tune.gyroLpf, v => state.tune.gyroLpf = v, v => v + ' Hz');
  slider(p, 'Motor idle', 0.02, 0.12, 0.005, () => state.tune.idle, v => state.tune.idle = v, v => (v * 100).toFixed(1) + '%');
  slider(p, 'Angle mode limit', 20, 80, 1, () => state.tune.angleMax, v => state.tune.angleMax = v, v => v + '°');
  const RP = { beginner: [[45, 380, 0.4], [45, 380, 0.4], [45, 300, 0.2]], intermediate: [[70, 670, 0.54], [70, 670, 0.54], [70, 540, 0]], pro: [[110, 900, 0.62], [110, 900, 0.62], [90, 700, 0.3]], cine: [[35, 420, 0.35], [35, 420, 0.35], [30, 280, 0.2]] };
  const rp = $('#rateProfile'); rp.value = state.settings.rateProfile || 'intermediate';
  rp.onchange = () => { state.settings.rateProfile = rp.value; if (RP[rp.value]) { const [r, p, y] = RP[rp.value]; state.tune.rates = { roll: [...r], pitch: [...p], yaw: [...y] }; initTune(); drawRates(); } save(); toast('Rates: ' + rp.options[rp.selectedIndex].text, 1200); };
  const ah = $('#angleHold'); ah.checked = state.tune.angleHold !== false; ah.onchange = () => { state.tune.angleHold = ah.checked; save(); };
  const tcp = $('#tiltComp'); tcp.checked = state.tune.tiltComp !== false; tcp.onchange = () => { state.tune.tiltComp = tcp.checked; save(); };
  const tm = $('#thrMid'); tm.checked = state.tune.thrMidHover !== false; tm.onchange = () => { state.tune.thrMidHover = tm.checked; save(); };
  const am = $('#airmode'); am.checked = state.tune.airmode; am.onchange = () => { state.tune.airmode = am.checked; save(); };
  $('#resetTune').onclick = () => { state.tune = clone(DEFAULT_TUNE); initTune(); drawRates(); save(); toast('Tune reset to defaults'); };
  const e = $('#envSettings'); e.innerHTML = '';
  slider(e, 'Wind', 0, 12, 0.5, () => state.settings.wind, v => state.settings.wind = v, v => v + ' m/s');
  slider(e, 'Easy mode speed', 15, 55, 1, () => state.tune.easyAngle ?? 40, v => state.tune.easyAngle = v, v => v <= 20 ? v + '° (gentle)' : v >= 40 ? v + '° (fast)' : v + '°');
  slider(e, 'Camera FOV', 70, 150, 1, () => state.settings.fov, v => state.settings.fov = v, v => v + '°');
  const S = state.settings;
  const bindSel = (id, key, after) => { const el = $(id); el.value = String(S[key]); el.onchange = () => { S[key] = el.type === 'checkbox' ? el.checked : el.value; save(); after && after(); }; if (el.type === 'checkbox') el.checked = !!S[key]; };
  bindSel('#gusts', 'gusts'); bindSel('#crashSel', 'crash'); bindSel('#qualitySel', 'quality', () => { applyQuality(); if (world) toast('Graphics change applies fully after reload'); });
  bindSel('#soundChk', 'sound', () => audio.on = S.sound); bindSel('#respawnChk', 'autoRespawn');
  const es = $('#easySteer'); es.checked = state.tune.easySteer !== false; es.onchange = () => { state.tune.easySteer = es.checked; save(); }; bindSel('#sticksChk', 'sticks'); bindSel('#staticChk', 'staticFx'); bindSel('#modeSel', 'mode');
  audio.on = S.sound;
}
function drawRates() {
  const c = $('#rateCurve'); if (!c) return;
  const dpr = devicePixelRatio || 1, w = c.clientWidth || 300, h = c.clientHeight || 140;
  c.width = w * dpr; c.height = h * dpr; const x = c.getContext('2d'); x.scale(dpr, dpr);
  x.clearRect(0, 0, w, h);
  const maxR = Math.max(...['roll', 'pitch', 'yaw'].map(a => state.tune.rates[a][1]), 200) * 1.08;
  x.strokeStyle = '#2a313c'; x.lineWidth = 1;
  for (let r = 0; r <= maxR; r += 200) { const y = h - 18 - (r / maxR) * (h - 28); x.beginPath(); x.moveTo(30, y); x.lineTo(w - 4, y); x.stroke(); x.fillStyle = '#6b7685'; x.font = '10px system-ui'; x.fillText(r, 2, y + 3); }
  const cols = { roll: '#ff8a1f', pitch: '#2fd0ff', yaw: '#b98cff' };
  for (const ax of ['roll', 'pitch', 'yaw']) {
    x.strokeStyle = cols[ax]; x.lineWidth = 2; x.beginPath();
    for (let i = 0; i <= 60; i++) { const s = i / 60, r = actualRate(s, ...state.tune.rates[ax]) * 180 / Math.PI; const px = 30 + s * (w - 36), py = h - 18 - (r / maxR) * (h - 28); i ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.stroke(); x.fillStyle = cols[ax]; x.fillText(`${ax} ${state.tune.rates[ax][1]}°/s`, w - 92, 14 + ['roll', 'pitch', 'yaw'].indexOf(ax) * 13);
  }
  x.fillStyle = '#6b7685'; x.fillText('stick deflection →', 34, h - 4);
}

// ---------------- controls tab ----------------
let calibrating = null;
function initControls() {
  const P = state.pad;
  const chSel = (id, ch) => {
    const el = $(id); el.innerHTML = [...Array(8)].map((_, i) => `<option value="${i}">Axis ${i}</option>`).join('') + '<option value="b7">Right trigger (RT)</option><option value="b6">Left trigger (LT)</option>';
    el.value = P[ch].btn != null ? 'b' + P[ch].btn : String(P[ch].axis);
    el.onchange = () => { if (el.value[0] === 'b') { P[ch].btn = +el.value.slice(1); } else { delete P[ch].btn; P[ch].axis = +el.value; } P.preset = 'custom'; input.setPadConfig(P); save(); showConflicts(); };
    const inv = $(id + 'Inv'); inv.checked = P[ch].inv; inv.onchange = () => { P[ch].inv = inv.checked; input.setPadConfig(P); save(); };
  };
  chSel('#mapThr', 'thr'); chSel('#mapYaw', 'yaw'); chSel('#mapPitch', 'pitch'); chSel('#mapRoll', 'roll');
  // press-to-bind buttons
  const ASK = { thr: 'Push the THROTTLE stick UP', yaw: 'Push the YAW stick RIGHT', pitch: 'Push the PITCH stick UP (forward)', roll: 'Push the ROLL stick RIGHT',
    arm: 'Press the button / flip the switch you want for ARM', mode: 'Press the button / flip the switch for FLIGHT MODE', reset: 'Press the button for RESET', view: 'Press the button for CAMERA VIEW', rates: 'Press the button for LOW/HIGH RATES', turtle: 'Press the button for TURTLE (flip over)' };
  for (const b of $$('[data-bind]')) b.onclick = () => {
    const what = b.dataset.bind, isSw = ['arm', 'mode', 'reset', 'view', 'rates', 'turtle'].includes(what);
    if (!input.findPad()) { toast('Connect a controller and press any button first', 2500); return; }
    b.textContent = '…'; $('#bindMsg').textContent = ASK[what] + ' (10 s)';
    input.startBind(what, isSw, r => {
      b.textContent = 'Bind'; $('#bindMsg').textContent = '';
      if (!r) { toast('Nothing detected'); return; }
      P[what] = r; P.preset = 'custom'; input.setPadConfig(P); save(); initControls();
      toast(`${what.toUpperCase()} → ${r.kind ? (r.kind === 'button' ? 'button ' : 'axis ') + r.index : 'axis ' + r.axis + (r.inv ? ' (inverted)' : '')}`, 2000);
    });
  };
  const pc = $('#padSliders'); pc.innerHTML = '';
  slider(pc, 'Stick deadzone', 0, 0.2, 0.01, () => P.deadband ?? 0.04, v => { P.deadband = v; input.setPadConfig(P); }, v => Math.round(v * 100) + '%');
  slider(pc, 'Stick expo', 0, 0.8, 0.05, () => P.expo ?? 0.2, v => { P.expo = v; input.setPadConfig(P); }, v => Math.round(v * 100) + '%');
  const rb = $('#rumbleChk'); rb.checked = P.rumble !== false; rb.onchange = () => { P.rumble = rb.checked; input.setPadConfig(P); save(); };
  // touch options
  const T = state.touch;
  const tm = $('#stickMode'); tm.value = String(T.stickMode); tm.onchange = () => { T.stickMode = +tm.value; input.setTouchOptions(T); save(); };
  const tc = $('#touchSliders'); tc.innerHTML = '';
  slider(tc, 'Stick size', 0.7, 1.5, 0.05, () => T.size, v => { T.size = v; input.setTouchOptions(T); }, v => Math.round(v * 100) + '%');
  slider(tc, 'Stick opacity', 0.2, 1, 0.05, () => T.opacity, v => { T.opacity = v; input.setTouchOptions(T); }, v => Math.round(v * 100) + '%');
  slider(tc, 'Stick sensitivity', 0.6, 1.8, 0.05, () => state.settings.touchSens || 1, v => state.settings.touchSens = v, v => Math.round(v * 100) + '%');
  slider(tc, 'Tilt sensitivity', 0.5, 2, 0.05, () => T.tiltSens, v => { T.tiltSens = v; input.setTouchOptions(T); }, v => Math.round(v * 100) + '%');
  const chk = (id, key, after) => { const el = $(id); el.checked = !!T[key]; el.onchange = () => { T[key] = el.checked; input.setTouchOptions(T); save(); after && after(); }; };
  chk('#tiltChk', 'tilt', () => { if (T.tilt) input.enableTilt().then(ok => toast(ok ? 'Tilt control on. It re-centres to however you hold the phone when you start flying' : 'Tilt not available on this device', 2800)); });
  for (const el of $$('.kbmPanel')) buildKbmUI(el);
  chk('#tiltInvP', 'tiltInvP'); chk('#tiltInvR', 'tiltInvR'); chk('#vibrateChk', 'vibrate');
  const swSel = (id, key) => {
    const el = $(id);
    el.innerHTML = [...Array(16)].map((_, i) => `<option value="button:${i}">Button ${i}</option>`).join('') + [...Array(8)].map((_, i) => `<option value="axis:${i}">Switch on axis ${i}</option>`).join('');
    el.value = `${P[key].kind}:${P[key].index}`;
    el.onchange = () => { const [k, i] = el.value.split(':'); P[key] = { kind: k, index: +i, thresh: 0.5 }; P.preset = 'custom'; input.setPadConfig(P); save(); showConflicts(); };
  };
  for (const k of ['rates', 'turtle']) if (!P[k]) P[k] = clone(DEFAULT_PAD[k]);
  swSel('#mapArm', 'arm'); swSel('#mapMode', 'mode'); swSel('#mapReset', 'reset'); swSel('#mapView', 'view'); swSel('#mapRates', 'rates'); swSel('#mapTurtle', 'turtle');
  $('#padPreset').value = P.preset || 'gamepad';
  $('#padPreset').onchange = e => { if (!PAD_PRESETS[e.target.value]) return; Object.assign(P, clone(PAD_PRESETS[e.target.value]), { preset: e.target.value }); input.setPadConfig(P); save(); initControls(); };
  $('#calBtn').onclick = () => {
    if (!calibrating) { calibrating = {}; $('#calBtn').textContent = 'Finish calibration'; toast('Move every stick to its limits, then let go (throttle DOWN) and press Finish', 4000); }
    else {
      const gp = input.findPad(), cal = {};
      for (const [i, c] of Object.entries(calibrating)) {
        // centre = where the stick rests now; the throttle stick doesn't centre, so use the middle of its range
        const rest = gp ? gp.axes[i] : (c[0] + c[1]) / 2;
        cal[i] = { min: c[0], max: c[1], center: +i === P.thr.axis ? (c[0] + c[1]) / 2 : rest };
      }
      P.cal = cal; calibrating = null; input.setPadConfig(P); save(); $('#calBtn').textContent = 'Calibrate sticks'; toast('Calibration saved');
    }
  };
  $('#wizBtn').onclick = startWizard;
  $('#wizSkip').onclick = () => wizardNext(true);
  $('#wizCancel').onclick = () => { wiz = null; $('#wizard').classList.remove('on'); };
  showConflicts();
  $('#calClear').onclick = () => { P.cal = {}; input.setPadConfig(P); save(); toast('Calibration cleared'); };
}
// ---- controller conflicts: two controls on the same axis / button
function showConflicts() {
  const P = state.pad, uses = {};
  const note = (key, name) => (uses[key] = uses[key] || []).push(name);
  for (const ch of ['thr', 'yaw', 'pitch', 'roll']) note(P[ch].btn != null ? 'button:' + P[ch].btn : 'axis:' + P[ch].axis, ch);
  for (const sw of ['arm', 'mode', 'reset', 'view', 'rates', 'turtle']) if (P[sw]) note(P[sw].kind + ':' + P[sw].index, sw);
  const NAMES = { thr: 'Throttle', yaw: 'Yaw', pitch: 'Pitch', roll: 'Roll', arm: 'Arm', mode: 'Mode', reset: 'Reset', view: 'Camera', rates: 'Rates', turtle: 'Turtle' };
  const bad = Object.entries(uses).filter(([, v]) => v.length > 1);
  for (const row of $$('#tab-controls .map')) row.classList.remove('clash');
  bad.forEach(([, v]) => v.forEach(n => { const b = $(`[data-bind=${n}]`); if (b) b.closest('.map').classList.add('clash'); }));
  $('#conflicts').innerHTML = bad.map(([k, v]) => `⚠️ ${v.map(n => NAMES[n]).join(' and ')} both use ${k.replace(':', ' ')}. Re-bind one of them.`).join('<br>');
}

// ---- guided controller setup: works out axis, direction, centre and range for each stick
let wiz = null;
const WIZ_STEPS = [
  { id: 'rest', text: 'Let go of every stick and put the THROTTLE all the way DOWN. Then press Next.', manual: true },
  { id: 'thr', text: 'Push the THROTTLE stick all the way UP and hold it (or pull the trigger you want as throttle).' },
  { id: 'yaw', text: 'Push the YAW stick (throttle stick, sideways) all the way RIGHT and hold.' },
  { id: 'pitch', text: 'Push the PITCH stick (right stick) all the way UP / forward and hold.' },
  { id: 'roll', text: 'Push the ROLL stick (right stick, sideways) all the way RIGHT and hold.' },
  { id: 'arm', text: 'Press the button, or flip the switch, you want to ARM with. (Skip to keep the current one.)', sw: true },
  { id: 'mode', text: 'Press the button, or flip the switch, to change FLIGHT MODE. (Skip to keep the current one.)', sw: true },
];
function startWizard() {
  const gp = input.findPad();
  if (!gp) { toast('Connect your controller and press any button first', 2500); return; }
  wiz = { step: 0, used: new Set(), hold: 0, res: {}, cal: {} };
  $('#wizard').classList.add('on'); wizardShow();
}
function wizardShow() {
  const st = WIZ_STEPS[wiz.step];
  $('#wizText').textContent = `Step ${wiz.step + 1}/${WIZ_STEPS.length}: ${st.text}`;
  $('#wizSkip').textContent = st.manual ? 'Next' : 'Skip';
  $('#wizState').textContent = '';
}
function wizardNext(skipped) {
  if (!wiz) return;
  const st = WIZ_STEPS[wiz.step];
  if (st.manual) { const gp = input.findPad(); if (!gp) return; wiz.rest = gp.axes.slice(); }
  else if (skipped && !st.sw) { toast('Every stick is needed. Move it a bit further if it isn\'t being detected.', 2500); return; }
  wiz.step++; wiz.hold = 0; wiz.base = null; wiz.cand = -1; wiz.wait = false;
  if (wiz.step >= WIZ_STEPS.length) return wizardFinish();
  const gp = input.findPad(); wiz.base = gp ? gp.axes.slice() : wiz.rest; wiz.baseBtn = gp ? gp.buttons.map(b => b.pressed) : [];
  wizardShow();
}
function wizardFinish() {
  const P = state.pad, r = wiz.res;
  for (const ch of ['thr', 'yaw', 'pitch', 'roll']) if (r[ch]) P[ch] = r[ch].btn != null ? { btn: r[ch].btn, axis: 0, inv: false } : { axis: r[ch].axis, inv: r[ch].inv };
  for (const sw of ['arm', 'mode']) if (r[sw]) P[sw] = r[sw];
  P.cal = Object.assign({}, P.cal, wiz.cal); P.preset = 'custom';
  input.setPadConfig(P); save(); wiz = null; $('#wizard').classList.remove('on'); initControls();
  toast('Controller set up! Check the bars below: centred sticks should read 0.', 3500);
}
function wizardTick(gp) {
  if (!wiz || !gp || wiz.wait) return;
  const st = WIZ_STEPS[wiz.step];
  if (st.manual) { $('#wizState').textContent = 'Waiting for you to press Next…'; return; }
  if (!wiz.base) { wiz.base = gp.axes.slice(); wiz.baseBtn = gp.buttons.map(b => b.pressed); }
  if (st.sw) {
    const bi = gp.buttons.findIndex((b, i) => b.pressed && !wiz.baseBtn[i]);
    if (bi >= 0) { wiz.res[st.id] = { kind: 'button', index: bi, thresh: 0.5 }; $('#wizState').textContent = `✓ Button ${bi}`; wiz.wait = true; return setTimeout(() => wizardNext(), 500); }
  }
  // biggest deflection from where the sticks rested, on an axis not used yet
  let best = -1, bd = 0;
  gp.axes.forEach((v, i) => { if (wiz.used.has(i)) return; const d = v - wiz.base[i]; if (Math.abs(d) > Math.abs(bd)) { bd = d; best = i; } });
  if (st.id === 'thr') { // a pulled trigger counts as the throttle too
    const tb = [7, 6].find(i => gp.buttons[i] && gp.buttons[i].value > 0.7);
    if (tb !== undefined) { wiz.res.thr = { btn: tb, inv: false }; $('#wizState').textContent = `✓ ${tb === 7 ? 'Right' : 'Left'} trigger. Let go.`; wiz.wait = true; return setTimeout(() => wizardNext(), 700); }
  }
  if (best < 0 || Math.abs(bd) < (st.sw ? 0.8 : 0.45)) { wiz.cand = -1; $('#wizState').textContent = st.sw ? '' : 'Waiting for movement…'; return; }
  if (wiz.cand !== best) { wiz.cand = best; wiz.hold = performance.now(); }
  $('#wizState').textContent = `Detected axis ${best}… hold it`;
  if (performance.now() - wiz.hold < 400) return; // hold steady for 0.4 s
  const v = gp.axes[best], rest = wiz.rest ? wiz.rest[best] : wiz.base[best];
  wiz.used.add(best);
  if (st.sw) { wiz.res[st.id] = { kind: 'axis', index: best, thresh: rest + (v - rest) / 2, invSw: v < rest }; }
  else {
    wiz.res[st.id] = { axis: best, inv: v < rest };
    const lo = Math.min(v, rest), hi = Math.max(v, rest);
    if (st.id === 'thr') wiz.cal[best] = { min: lo, max: hi, center: (lo + hi) / 2 }; // rest = throttle down, v = throttle up
    else { const span = Math.abs(v - rest); wiz.cal[best] = { min: rest - span, max: rest + span, center: rest }; } // sprung stick: symmetric around its rest point
  }
  $('#wizState').textContent = `✓ Axis ${best}${v < rest ? ' (inverted)' : ''}. Let go.`;
  wiz.wait = true; setTimeout(() => wizardNext(), 700);
}
// keyboard & mouse settings (shown in the Controls tab and the pause menu)
function buildKbmUI(el) {
  const KM = state.kbm;
  el.innerHTML = `<h3>Keyboard &amp; mouse</h3>
    <p class="muted" style="margin:4px 0">Keys ease in instead of snapping to full stick. Hold <kbd>Shift</kbd> for full stick, <kbd>Ctrl</kbd> for fine control.</p>
    <div class="kbmSl"></div>
    <div class="row"><label><input class="kMouse" type="checkbox"> Steer with the mouse (click the screen in flight, <kbd>Esc</kbd> to release)</label></div>
    <div class="row"><span class="grow muted">Mouse left/right</span><select class="kMx" style="width:auto"><option value="roll">Roll (tilt sideways)</option><option value="yaw">Yaw (turn)</option></select></div>
    <div class="row"><label><input class="kInv" type="checkbox"> Invert mouse up/down</label></div>`;
  const kc = el.querySelector('.kbmSl');
  const sync = () => { for (const other of $$('.kbmPanel')) if (other !== el) buildKbmUI(other); };
  const sl = (label, min, max, step, key, fmt) => slider(kc, label, min, max, step, () => KM[key], v => { KM[key] = v; clearTimeout(buildKbmUI.t); buildKbmUI.t = setTimeout(sync, 400); }, fmt);
  sl('Key ramp time', 0, 0.8, 0.05, 'ramp', v => v < 0.03 ? 'instant' : v.toFixed(2) + ' s');
  sl('Key strength', 0.3, 1, 0.05, 'strength', v => Math.round(v * 100) + '%');
  sl('Curve (expo)', 0, 0.8, 0.05, 'expo', v => Math.round(v * 100) + '%');
  sl('Mouse sensitivity', 0.3, 3, 0.05, 'mouseSens', v => Math.round(v * 100) + '%');
  sl('Mouse re-centre', 0, 6, 0.25, 'mouseReturn', v => v === 0 ? 'stays put' : v.toFixed(1) + '/s');
  const mc = el.querySelector('.kMouse'); mc.checked = !!KM.mouse; mc.onchange = () => { KM.mouse = mc.checked; save(); sync(); if (mc.checked) toast('In flight: click the screen to steer with the mouse, Esc to release', 3500); };
  const mi = el.querySelector('.kInv'); mi.checked = !!KM.mouseInvY; mi.onchange = () => { KM.mouseInvY = mi.checked; save(); sync(); };
  const mx = el.querySelector('.kMx'); mx.value = KM.mouseX; mx.onchange = () => { KM.mouseX = mx.value; save(); sync(); };
}
function showCtlSub(sub) { $$('#ctlTabs button').forEach(b => b.classList.toggle('on', b.dataset.sub === sub)); $$('#tab-controls .sub').forEach(s => s.classList.toggle('on', s.dataset.sub === sub)); }
for (const b of $$('#ctlTabs button')) b.onclick = () => showCtlSub(b.dataset.sub);
// open on the input you're most likely using
showCtlSub((navigator.getGamepads && [...navigator.getGamepads()].some(p => p && p.connected)) ? 'pad' : matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbm');
addEventListener('gamepadconnected', () => showCtlSub('pad'), { once: true });
function updateControlsTab() {
  const gp = (navigator.getGamepads ? [...navigator.getGamepads()] : []).find(p => p && p.connected);
  $('#padStatus').textContent = gp ? `Connected: ${gp.id}${gp.mapping === 'standard' ? ' (standard layout: Start = pause)' : ''}` : 'No controller detected. Plug in a gamepad or your radio (USB joystick mode) and press any button.';
  const box = $('#axes');
  if (!gp) { box.innerHTML = ''; return; }
  wizardTick(gp);
  if (box.children.length !== gp.axes.length) box.innerHTML = gp.axes.map((_, i) => `<div class="axis"><span>Axis ${i}</span><div class="bar"><i></i></div><b></b></div>`).join('');
  gp.axes.forEach((v, i) => {
    const el = box.children[i]; el.querySelector('i').style.width = ((v + 1) * 50) + '%'; el.querySelector('b').textContent = v.toFixed(2);
    if (calibrating) { const c = calibrating[i] || [v, v]; calibrating[i] = [Math.min(c[0], v), Math.max(c[1], v)]; }
  });
  input.update(0);
  const o = input.out;
  $('#chanOut').textContent = `Throttle ${(o.thr * 100).toFixed(0)}%  Yaw ${o.yaw.toFixed(2)}  Pitch ${o.pitch.toFixed(2)}  Roll ${o.roll.toFixed(2)}  Arm ${o.armSw ? 'ON' : 'off'}`;
}

// ---------------- flying ----------------
function disposeWorld() {
  if (!world) return;
  world.scene.traverse(o => { if (o.isMesh || o.isLine) { o.geometry && o.geometry.dispose(); } });
  world = null;
}
function ensureWorld() {
  if (world && world.map === state.settings.map && world.gateScale === state.settings.gateScale) return;
  disposeWorld();
  world = buildWorld(state.settings.quality, state.settings.map, { gateScale: state.settings.gateScale });
  world.gateScale = state.settings.gateScale;
  world.scene.environment = ENV_MAP;
  // challenge target marker (landing pads / finish zones)
  {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: '#40ffb0', transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.85, 48), new THREE.MeshBasicMaterial({ color: '#40ffb0', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.01; g.add(disc);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 60, 8, 1, true), new THREE.MeshBasicMaterial({ color: '#40ffb0', transparent: true, opacity: 0.35, depthWrite: false }));
    beam.position.y = 30; g.add(beam);
    g.visible = false; world.scene.add(g); world.target = g;
  }
  if (flyModel) world.scene.add(flyModel.group);
  if (ghostModel) world.scene.add(ghostModel.group);
  for (const r of remotes.values()) world.scene.add(r.group);
  for (const g of world.tracks.flatMap(t => t.gates)) {
    const m = new THREE.Mesh(g.round ? new THREE.CircleGeometry(g.round, 32) : new THREE.PlaneGeometry(g.w, g.h), new THREE.MeshBasicMaterial({ color: '#40ffb0', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...g.right), new THREE.Vector3(...g.up), new THREE.Vector3(-g.fwd[0], -g.fwd[1], -g.fwd[2]));
    m.quaternion.setFromRotationMatrix(basis); m.position.set(...g.c); m.visible = false;
    world.scene.add(m); g.portal = m;
  }
  const bt = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c; })());
  blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; world.scene.add(blob);
  const ss = $('#spotSel');
  ss.innerHTML = world.spots.map((p, i) => `<option value="${i}">${p.name}</option>`).join('');
  ss.onchange = () => { startAt = world.spots[+ss.value]; resetQuad(); togglePause(false); toast(startAt.name, 1500); };
  const ts = $('#trackSel');
  ts.innerHTML = world.tracks.map((t, i) => t.hidden ? '' : `<option value="${i}">${t.name} · ${t.gates.length} gates${t.sprint ? ' · sprint' : ''}</option>`).join('');
  ts.onchange = () => { selectTrack(+ts.value); resetQuad(); togglePause(false); };
  const saved = state.trackByMap[world.map];
  setGameMode(state.settings.gameMode === 'challenge' ? 'race' : state.settings.gameMode, true, saved ?? world.tracks.findIndex(t => !t.hidden));
  renderChallengeList();
}
function changeMap(id) {
  if (id === state.settings.map && world) return;
  state.settings.map = id; save();
  chal = null; $('#chalResult').classList.remove('on');
  ensureWorld(); resetQuad(); toast(MAPS[id].name, 1500);
}
// ---------------------------------------------------------------- game modes
function setGameMode(m, quiet, trackIdx) {
  state.settings.gameMode = m; save();
  $$('#modeTabs button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  $$('.modePanel').forEach(p => p.classList.toggle('on', p.dataset.m === m));
  if (m !== 'challenge') { chal = null; world.target.visible = false; }
  if (m === 'race') {
    let i = trackIdx ?? state.trackByMap[world.map] ?? 0;
    if (!world.tracks[i] || world.tracks[i].hidden) i = world.tracks.findIndex(t => !t.hidden);
    selectTrack(i, quiet);
  } else if (m !== 'challenge') { world.setTrack(-1); lap.next = 0; startAt = startAt && world.spots.includes(startAt) ? startAt : world.spots[0]; }
  scorer.reset();
  document.body.classList.toggle('freestyle', m === 'freestyle');
}
function selectTrack(i, quiet) {
  if (i >= world.tracks.length) i = 0;
  state.settings.track = i; if (world.tracks[i] && !world.tracks[i].hidden) state.trackByMap[world.map] = i; save();
  world.setTrack(i);
  $('#trackSel').value = String(i);
  const t = world.tracks[i];
  if (t) { const md = trackMedals(t); $('#trackAbout').innerHTML = `${t.about}<br><span class="medals">🥇 ${md[0]}s · 🥈 ${md[1]}s · 🥉 ${md[2]}s · best ${fmtTime(state.best[bestKey()])}</span>`; }
  if (t) startAt = t.spot;
  if (!quiet) toast(t ? t.name : 'Free flight', 1500);
}
function startFlying() {
  if (spec.stats.errors.length) { toast(spec.stats.errors[0], 3000); return; }
  ensureWorld();
  spec = deriveSpec(state.build);
  quad = new Quad(spec, state.tune);
  quad.mode = state.settings.mode;
  if (flyModel) { world.scene.remove(flyModel.group); flyModel.dispose(); }
  flyModel = buildDroneModel(spec, state.build.colors, state.build.looks, state.build.extras);
  world.scene.add(flyModel.group);
  if (ghostModel) { world.scene.remove(ghostModel.group); ghostModel.dispose(); }
  ghostModel = buildDroneModel(spec, { frame: '#9ff', motor: '#9ff', prop: '#9ff', battery: '#9ff', canopy: '#9ff' }, { propStyle: 'translucent' }, {});
  ghostModel.group.traverse(o => { if (o.isMesh || o.isSprite) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.28; o.material.depthWrite = false; o.castShadow = false; } });
  ghostModel.group.visible = false; world.scene.add(ghostModel.group);
  applyRates();
  blob.visible = state.settings.quality !== 'high';
  resetQuad();
  mode = 'fly'; paused = false;
  document.body.classList.add('flying'); document.body.classList.remove('paused');
  input.enabled = true; input.showSticks = state.settings.sticks;
  input.setTouchOptions(state.touch);
  if (state.touch.tilt) input.enableTilt();
  input.tiltZero = null;
  audio.start(); audio.on = state.settings.sound;
  try { if (matchMedia('(pointer: coarse)').matches && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { })).catch(() => { }); } catch (e) { }
  if (!state.seenHelp3) { $('#help').classList.add('on'); state.seenHelp3 = true; save(); }
  resize();
}
let startAt = null, respawnT = 0, ghostModel = null, chal = null, lowRates = false, replay = null, prevPos = null;
const scorer = new TrickScorer();
const ghostRec = new Recorder(15, 240), replayRec = new Recorder(30, 60);
function syncCamTilt() { const el = $('#flyCamTilt'); if (el) { el.value = state.build.camTilt; $('#flyCamTiltV').textContent = state.build.camTilt + '°'; } }
function applyRates() { if (quad) quad.rateMul = lowRates ? 0.6 : 1; const b = $('#ratesBtn'); if (b) b.textContent = lowRates ? 'RATES LO' : 'RATES HI'; }
function resetQuad() {
  const sp = startAt || world.spots[0];
  quad.reset([sp.pos[0], Math.max(world.height(sp.pos[0], sp.pos[2]), sp.pos[1] || 0) + 0.03, sp.pos[2]], sp.yaw);
  quad.mode = quad.mode || state.settings.mode;
  quad._crashShown = false; quad._failShown = false; respawnT = 0;
  lap = { next: 0, running: false, start: 0, last: null, count: 0, respawn: null };
  chase.init = false; prevPos = null;
  updateGatePortals();
  if (chal) { chal.t = 0; chal.started = false; chal.done = false; chal.gaps = new Set(); chal.hold = 0; scorer.reset(); }
  applyRates();
}
// ---------------------------------------------------------------- multiplayer
const remotes = new Map(); // id -> { group, model, label, name, key, cur, tgt, t, s }
let mpEvent = null, mpSendT = 0, mpSessSent = '', mpResults = null;
const myProfile = () => ({ build: state.build });
const pilotName = () => (state.settings.pilotName || '').trim() || 'Pilot';
function nameSprite(name, color = '#40ffb0') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,.55)'; x.beginPath(); x.roundRect(4, 8, 248, 48, 22); x.fill();
  x.fillStyle = color; x.font = 'bold 30px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name.slice(0, 16), 128, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set(1.6, 0.4, 1); sp.renderOrder = 10; return sp;
}
function ensureRemote(id) {
  const p = net.players.get(id); if (!p || id === net.myId) return null;
  const key = JSON.stringify(p.profile && p.profile.build) + p.name;
  let r = remotes.get(id);
  if (r && r.key === key) return r;
  if (r) { r.group.parent && r.group.parent.remove(r.group); r.model.dispose(); }
  let rs; try { rs = deriveSpec(normalizeBuild(clone((p.profile && p.profile.build) || PRESETS[0]))); } catch (e) { rs = deriveSpec(defaultBuild()); }
  const b = rs.build;
  const model = buildDroneModel(rs, b.colors, b.looks, b.extras);
  const group = new THREE.Group(); group.add(model.group);
  const label = nameSprite(p.name); label.position.y = 0.45 + rs.wheelbase; group.add(label);
  group.visible = false;
  r = { group, model, label, key, name: p.name, cur: null, tgt: null, t: 0, s: null, spec: rs };
  remotes.set(id, r); if (world) world.scene.add(group);
  return r;
}
function dropRemote(id) { const r = remotes.get(id); if (!r) return; r.group.parent && r.group.parent.remove(r.group); r.model.dispose(); remotes.delete(id); }
const net = new Net({
  status(text, kind) { const el = $('#mpStatus'); el.textContent = text; el.className = kind || ''; renderMP(); },
  players(map) { for (const id of [...remotes.keys()]) if (!map.has(id)) dropRemote(id); for (const id of map.keys()) ensureRemote(id); renderMP(); },
  state(id, st) {
    const r = ensureRemote(id); if (!r) return;
    r.s = st; r.t = performance.now();
    r.tgt = { p: st.p, q: st.q };
    if (!r.cur) r.cur = { p: st.p.slice(), q: st.q.slice() };
  },
  session(ss) { if (!net.isHost) applySession(ss); },
  chat(name, text) { chatLine(name, text); },
  msg(id, m) { onNetEvent(id, m); },
});
function chatLine(name, text) {
  const line = document.createElement('div');
  line.innerHTML = name ? `<b>${esc(name)}:</b> ${esc(text)}` : `<i>${esc(text)}</i>`;
  $('#mpChatLog').appendChild(line.cloneNode(true)); $('#mpChatLog').scrollTop = 1e9;
  const feed = $('#chatFeed'); line.dataset.t = performance.now(); feed.appendChild(line);
  while (feed.children.length > 5) feed.firstChild.remove();
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// host keeps everyone on the same map / mode / track
function sessionNow() { return { map: state.settings.map, mode: state.settings.gameMode === 'challenge' ? 'free' : state.settings.gameMode, track: world ? world.track : state.settings.track, ev: mpEvent && !mpEvent.over ? mpEvent.def : null }; }
function applySession(ss) {
  if (!ss) return;
  if (!world || mode !== 'fly') { state.settings.map = ss.map; state.settings.gameMode = ss.mode; state.trackByMap[ss.map] = ss.track; save(); renderMP(); return; }
  if (ss.map !== world.map) changeMap(ss.map);
  if (ss.mode !== state.settings.gameMode || (ss.mode === 'race' && ss.track !== world.track)) { setGameMode(ss.mode, true, ss.track); resetQuad(); }
  if (ss.ev && (!mpEvent || mpEvent.def.id !== ss.ev.id)) beginMpEvent(ss.ev);
}
function hostStartEvent(kind) {
  if (!net.isHost) return;
  if (mode !== 'fly') { toast('Press FLY first, then start the event from the menu', 2500); return; }
  if (kind === 'race' && world.track < 0) setGameMode('race', true);
  const def = { id: Math.random().toString(36).slice(2, 8), kind, laps: +$('#mpLaps').value, dur: +$('#mpDur').value, map: world.map, track: world.track, order: [...net.players.keys()] };
  if (kind === 'battle') setGameMode('freestyle', true);
  beginMpEvent(def); net.setSession(sessionNow()); mpSessSent = JSON.stringify(sessionNow());
  $('#mpCard').classList.remove('on'); togglePause(false);
}
function beginMpEvent(def) {
  if (def.map !== world.map) changeMap(def.map);
  if (def.kind === 'race') { setGameMode('race', true, def.track); } else setGameMode('freestyle', true);
  mpEvent = { def, phase: 'count', t: 5, tEnd: performance.now() + 5000, results: {}, myDone: false };
  // grid start: everyone side by side behind the start
  const idx = Math.max(0, def.order.indexOf(net.myId)), sp = (def.kind === 'race' ? world.tracks[def.track].spot : startAt) || world.spots[0];
  const side = (idx - (def.order.length - 1) / 2) * 1.6, cs = Math.cos(sp.yaw), sn = Math.sin(sp.yaw);
  startAt = { name: sp.name, pos: [sp.pos[0] + side * cs, sp.pos[1], sp.pos[2] - side * sn], yaw: sp.yaw };
  resetQuad(); scorer.reset(); mpResults = null; $('#mpResults').classList.remove('on');
  togglePause(false); $('#mpCard').classList.remove('on');
}
function updateMpEvent(dt) {
  const e = mpEvent; if (!e || e.over) { $('#countdown').style.display = 'none'; return; }
  const cd = $('#countdown');
  if (e.phase === 'count') {
    e.t = (e.tEnd - performance.now()) / 1000; // wall clock, so slow devices start at the same moment
    quad.armed = false; quad.v = [0, 0, 0]; quad.w = [0, 0, 0];
    cd.style.display = 'block'; cd.textContent = e.t > 0.05 ? Math.ceil(e.t) : 'GO!';
    if (e.t <= 0) { e.phase = 'go'; e.t0 = quad.time; if (quad.mode !== 'easy') quad.arm(true, true); else { quad.armed = true; quad.landed = true; } }
    return;
  }
  if (quad.time - e.t0 > 0.8) cd.style.display = 'none'; else { cd.style.display = 'block'; cd.textContent = 'GO!'; }
  const el = quad.time - e.t0;
  if (e.def.kind === 'race' && !e.myDone) {
    const T = world.tracks[world.track];
    const done = T && (T.sprint ? !!lap.finished : lap.count >= e.def.laps);
    if (done) { e.myDone = true; net.event({ kind: 'fin', ev: e.def.id, time: el, name: pilotName() }); }
  }
  if (e.def.kind === 'battle' && !e.myDone && el >= e.def.dur) { e.myDone = true; scorer.bank(); net.event({ kind: 'score', ev: e.def.id, score: scorer.total, name: pilotName() }); }
  // event ends when everyone reported, or 90 s after the first finisher / battle end
  const n = net.players.size || 1, got = Object.keys(e.results).length;
  if (got >= n || (e.firstAt && performance.now() - e.firstAt > 90000)) endMpEvent();
}
function onNetEvent(id, m) {
  const e = mpEvent; if (!e || m.ev !== e.def.id) return;
  e.results[id] = { name: m.name, time: m.time, score: m.score };
  if (!e.firstAt) e.firstAt = performance.now();
  chatLine(null, m.kind === 'fin' ? `${m.name} finished in ${fmtTime(m.time)}` : `${m.name} scored ${m.score} pts`);
  showResults();
}
function endMpEvent() { if (!mpEvent) return; mpEvent.over = true; showResults(true); if (net.isHost) net.setSession(sessionNow()); }
function showResults(final) {
  const e = mpEvent; if (!e) return;
  const race = e.def.kind === 'race';
  const rows = [...net.players.values()].map(p => ({ name: p.name, r: e.results[p.id] }))
    .sort((a, b) => race ? ((a.r ? a.r.time : 1e9) - (b.r ? b.r.time : 1e9)) : ((b.r ? b.r.score : -1) - (a.r ? a.r.score : -1)));
  $('#mpResTitle').textContent = race ? (final ? '🏁 Race results' : '🏁 Finishers') : (final ? '🤸 Battle results' : '🤸 Scores');
  $('#mpResBody').innerHTML = rows.map((x, i) => `<div class="rrow"><span>${i < 3 && x.r ? ['🥇', '🥈', '🥉'][i] : (i + 1) + '.'}</span><b>${esc(x.name)}</b><span>${x.r ? (race ? fmtTime(x.r.time) : x.r.score + ' pts') : (final ? 'DNF' : '…')}</span></div>`).join('');
  $('#mpResults').classList.add('on');
}
// live board: race positions / battle scores / who's in the room
function mpBoard() {
  const el = $('#mpBoard');
  if (!net.active) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  const N = world.gates.length || 1, e = mpEvent && !mpEvent.over ? mpEvent : null;
  const rows = [...net.players.values()].map(p => {
    const me = p.id === net.myId, st = me ? myNetState() : p.s;
    return { name: p.name, me, prog: st ? st.g : -1, sc: st ? st.sc : 0, cr: st && st.cr };
  });
  if (e && e.def.kind === 'race') rows.sort((a, b) => b.prog - a.prog); else if (e) rows.sort((a, b) => b.sc - a.sc);
  const title = e ? (e.def.kind === 'race' ? `RACE · ${e.def.laps} lap${e.def.laps > 1 ? 's' : ''}` : `BATTLE · ${Math.max(0, Math.ceil(e.def.dur - (e.t0 != null ? quad.time - e.t0 : 0)))}s`) : `ROOM ${net.code}`;
  el.innerHTML = `<div class="bt">${title}</div>` + rows.map((r, i) => `<div class="${r.me ? 'me' : ''}">${e ? (i + 1) + '. ' : ''}${esc(r.name)}${e && e.def.kind === 'battle' ? ' · ' + r.sc : ''}${r.cr ? ' 💥' : ''}</div>`).join('') + (net.ping != null && !net.isHost ? `<div class="pg">${net.ping} ms</div>` : '');
}
function myNetState() {
  const N = world.gates.length || 1, g = world.gates[lap.next];
  const frac = g ? 1 - Math.min(1, Math.hypot(g.c[0] - quad.p[0], g.c[2] - quad.p[2]) / 150) : 0;
  return { m: world.map, p: quad.p.map(v => Math.round(v * 100) / 100), q: quad.q.map(v => Math.round(v * 1000) / 1000), w: Math.round((quad.mw[0] + quad.mw[1] + quad.mw[2] + quad.mw[3]) / 4), g: lap.count * N + lap.next + frac, sc: scorer.total, cr: quad.crashed };
}
function updateRemotes(dt) {
  const a = 1 - Math.exp(-dt * 12), now = performance.now();
  for (const [id, r] of remotes) {
    const fresh = r.s && now - r.t < 5000 && r.s.m === world.map;
    r.group.visible = !!fresh;
    if (!fresh || !r.cur) continue;
    for (let i = 0; i < 3; i++) r.cur.p[i] += (r.tgt.p[i] - r.cur.p[i]) * a;
    let dot = 0; for (let i = 0; i < 4; i++) dot += r.cur.q[i] * r.tgt.q[i];
    for (let i = 0; i < 4; i++) r.cur.q[i] += ((dot < 0 ? -r.tgt.q[i] : r.tgt.q[i]) - r.cur.q[i]) * a;
    const n = Math.hypot(...r.cur.q) || 1;
    r.group.position.set(...r.cur.p);
    r.model.group.quaternion.set(r.cur.q[1] / n, r.cur.q[2] / n, r.cur.q[3] / n, r.cur.q[0] / n);
    r.model.update([r.s.w, r.s.w, r.s.w, r.s.w], dt);
    const d = camera.position.distanceTo(r.group.position);
    r.label.scale.set(Math.max(0.6, d * 0.07) * 4, Math.max(0.6, d * 0.07), 1);
  }
}
function renderMP() {
  const inRoom = !!net.peer;
  $('#mpLobby').style.display = inRoom ? 'none' : 'grid';
  $('#mpRoom').style.display = inRoom ? 'grid' : 'none';
  $('#mpCodeBig').textContent = net.code || '';
  $('#mpHostCtl').style.display = net.isHost ? 'grid' : 'none';
  $('#mpPlayers').innerHTML = [...net.players.values()].map(p => `<div>${p.host ? '👑 ' : ''}${esc(p.name)}${p.id === net.myId ? ' (you)' : ''}</div>`).join('') || '<div class="muted">Waiting…</div>';
  $('#mpBtn').textContent = net.peer ? `👥 Room ${net.code || ''}` : '👥 Multiplayer';
}
function openMP() { $('#mpName').value = state.settings.pilotName || ''; renderMP(); $('#mpCard').classList.add('on'); }

// ---------------------------------------------------------------- challenges
function renderChallengeList() {
  const box = $('#chalList'); if (!box) return;
  box.innerHTML = world.challenges.map((c, i) => {
    const b = state.chal[c.id]; const m = b ? b.medal : -1;
    const best = b ? (c.type === 'score' ? b.best + ' pts' : fmtTime(b.best)) : '—';
    return `<button class="chal" data-i="${i}"><span class="cm">${m >= 0 && m < 3 ? MEDALS[m] : m === 3 ? '✔️' : '⬜'}</span><span><b>${c.name}</b><br><small>${c.about}</small><br><small class="muted">Best: ${best} · 🥇 ${c.type === 'score' ? c.medals[0] + ' pts' : c.medals[0] + 's'}</small></span></button>`;
  }).join('') || '<div class="muted">No challenges on this map.</div>';
  for (const b of $$('#chalList .chal')) b.onclick = () => startChallenge(world.challenges[+b.dataset.i]);
}
function startChallenge(c) {
  setGameMode('challenge', true);
  chal = { c, t: 0, started: false, done: false, gaps: new Set(), hold: 0 };
  $('#chalResult').classList.remove('on');
  if (c.type === 'track') { const i = world.tracks.findIndex(t => t.name === c.track); world.setTrack(i); state.settings.track = i; startAt = world.tracks[i].spot; }
  else { world.setTrack(-1); startAt = { name: c.name, pos: c.start.pos, yaw: c.start.yaw }; }
  world.target.visible = c.type === 'reach' || c.type === 'land';
  if (world.target.visible) {
    const [tx, tz] = c.target, ty = c.targetY ?? world.height(tx, tz);
    world.target.position.set(tx, ty + 0.03, tz); world.target.scale.setScalar(c.radius);
  }
  togglePause(false); resetQuad();
  if (!quad.armed && quad.mode !== 'easy') toast('Arm and go! The timer starts when you take off', 2500); else toast(c.name + ': ' + c.about, 3000);
}
function finishChallenge(val) {
  if (!chal || chal.done) return;
  chal.done = true;
  const c = chal.c, m = medalFor(c, val), prev = state.chal[c.id];
  const better = !prev || (c.type === 'score' ? val > prev.best : val < prev.best);
  if (better) state.chal[c.id] = { best: c.type === 'score' ? Math.round(val) : val, medal: m };
  save(); renderChallengeList();
  const txt = c.type === 'score' ? `${Math.round(val)} points` : fmtTime(val);
  $('#chalResTitle').textContent = m < 3 ? `${MEDALS[m]} ${['Gold', 'Silver', 'Bronze'][m]}!` : 'Finished';
  $('#chalResBody').innerHTML = `<b>${c.name}</b><br>${txt}${better && prev ? '<br>New personal best!' : ''}<br><small class="muted">🥇 ${c.medals[0]} · 🥈 ${c.medals[1]} · 🥉 ${c.medals[2]}${c.type === 'score' ? ' pts' : ' s'}</small>`;
  $('#chalResult').classList.add('on');
  input.rumble(0.5, 200);
}
function failChallenge(msg) {
  if (!chal || chal.done) return;
  toast(msg + ' · restarting', 1800);
  setTimeout(() => { if (chal && !chal.done) resetQuad(); }, 1500);
  chal.done = true; setTimeout(() => { if (chal) chal.done = false; }, 1500);
}
function updateChallenge(dt) {
  if (!chal || chal.done) return;
  const c = chal.c;
  if (!chal.started && (quad.armed && (!quad.contactNow || Math.hypot(...quad.v) > 0.6))) chal.started = true;
  if (chal.started && c.type !== 'track') chal.t += dt;
  if (quad.crashed && c.type !== 'score') { failChallenge('Crashed'); return; }
  const d2 = c.target ? Math.hypot(quad.p[0] - c.target[0], quad.p[2] - c.target[1]) : 0;
  if (c.type === 'reach' && chal.started && quad.contactNow && d2 <= c.radius) finishChallenge(chal.t);
  if (c.type === 'land' && chal.started) {
    const up = qRot(quad.q, 0, 1, 0, [0, 0, 0])[1];
    if (quad.contactNow && d2 <= c.radius && Math.hypot(...quad.v) < 0.8 && up > 0.85) { chal.hold += dt; if (chal.hold > 0.6) finishChallenge(chal.t); }
    else chal.hold = 0;
  }
  if (c.type === 'gaps' && scorer.lastGap) { chal.gaps.add(scorer.lastGap); scorer.lastGap = null; if (chal.gaps.size >= c.count) finishChallenge(chal.t); }
  if (c.type === 'score' && chal.started && chal.t >= c.time) { scorer.bank(); finishChallenge(scorer.total); }
}
function challengeHud() {
  const el = $('#chalHud');
  if (!chal) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  const c = chal.c;
  let line = '';
  if (c.type === 'score') line = `${Math.max(0, c.time - chal.t).toFixed(1)}s left · ${scorer.total} pts`;
  else if (c.type === 'gaps') line = `${fmtTime(chal.t)} · gaps ${chal.gaps.size}/${c.count}`;
  else if (c.type === 'track') line = lap.running ? fmtTime(quad.time - lap.start) : 'Fly through ring 1';
  else line = fmtTime(chal.t) + (c.target ? ` · ${Math.hypot(quad.p[0] - c.target[0], quad.p[2] - c.target[1]).toFixed(0)}m to go` : '');
  el.innerHTML = `<b>${c.name}</b><br>${line}`;
}

// ---------------------------------------------------------------- replays
function startReplay() {
  if (replayRec.s.length < 10) { toast('Fly a bit first: nothing recorded yet', 2000); return; }
  replay = { t: replayRec.s[0][0], t0: replayRec.s[0][0], t1: replayRec.s[replayRec.s.length - 1][0], speed: 1, playing: true, cam: 'chase', orbit: 0 };
  replay.data = replayRec.s.slice();
  replay.t = Math.max(replay.t0, replay.t1 - 20);
  togglePause(false); document.body.classList.add('replaying');
  $('#rpSlider').min = replay.t0; $('#rpSlider').max = replay.t1; $('#rpSlider').step = 0.01;
  updateReplayUI();
}
function stopReplay() { replay = null; document.body.classList.remove('replaying'); chase.init = false; }
function updateReplayUI() {
  if (!replay) return;
  $('#rpPlay').textContent = replay.playing ? '❚❚' : '▶';
  $('#rpSpeed').textContent = replay.speed + '×';
  $$('#rpCams button').forEach(b => b.classList.toggle('on', b.dataset.c === replay.cam));
}

function backToGarage() {
  mode = 'garage'; input.enabled = false;
  document.body.classList.remove('flying', 'paused');
  audio.update([0, 0, 0, 0], 3, 1, 0, false);
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { }
  renderStats(); resize();
}
function togglePause(on) { paused = on ?? !paused; document.body.classList.toggle('paused', paused); if (paused) syncCamTilt(); }
function updateGatePortals() {
  world.tracks.forEach(t => t.gates.forEach(g => { g.portal.visible = false; g.mat.emissive.set(g.base || '#000000'); }));
  world.gates.forEach((g, i) => { const nx = i === lap.next; g.portal.visible = nx; g.mat.emissive.set(nx ? (g.led ? '#39ff88' : '#553300') : (g.base || '#000000')); });
}
// respawn: Easy mode drops you back in the air just before the last gate you passed; other modes go back to the start
function respawn() {
  const r = lap.respawn;
  if (quad.mode === 'easy' && r) {
    const keep = { next: lap.next, running: lap.running, start: lap.start, respawn: r };
    quad.reset(r.pos, r.yaw); Object.assign(lap, keep);
    quad.armed = true; quad.landed = false; quad.altI = 0;
    quad._crashShown = false; quad._failShown = false; chase.init = false; respawnT = 0;
    toast('Respawned', 900);
  } else resetQuad();
}

function doArm(on) {
  const P = state.pad, sprung = input.out.source === 'pad' && P.thr.btn == null && P.preset !== 'radio';
  const msg = quad.arm(on, sprung);
  if (msg === 'THROTTLE') toast('Lower the throttle fully to arm');
  else if (msg) toast(msg);
}
function handleActions() {
  for (const a of input.takeActions()) {
    if (a === 'arm') doArm(!quad.armed);
    if (a === 'reset') resetQuad();
    if (a === 'view') cycleView();
    if (a === 'mode') cycleMode();
    if (a === 'menu') togglePause();
    if (a === 'camup' || a === 'camdown') { state.build.camTilt = Math.max(0, Math.min(60, (state.build.camTilt || 25) + (a === 'camup' ? 3 : -3))); spec.cam.tilt = state.build.camTilt * Math.PI / 180; save(); toast(`Camera tilt ${state.build.camTilt}°`, 700); syncCamTilt(); }
    if (a === 'chat') { togglePause(true); openMP(); setTimeout(() => $('#mpChatIn').focus(), 50); }
    if (a === 'rates') { lowRates = !lowRates; applyRates(); toast(lowRates ? 'Low rates (60%)' : 'High rates', 900); }
  }
  turtleHeld = input.turtleHeld || turtleBtnHeld;
  // switch-style arm / mode from a controller
  const o = input.out;
  if (o.source === 'pad' || o.armSw !== undefined) {
    const P = state.pad;
    if (o.armSw !== undefined && o.armSw !== prevPadArm) {
      if (prevPadArm !== null) { if (P.arm.kind === 'axis') doArm(o.armSw); else if (o.armSw) doArm(!quad.armed); }
      prevPadArm = o.armSw;
    }
    if (o.modeSw !== undefined && o.modeSw !== prevPadMode) {
      if (prevPadMode !== null) { if (P.mode.kind === 'axis') { quad.mode = o.modeSw ? 'easy' : 'acro'; toast(quad.mode.toUpperCase()); } else if (o.modeSw) cycleMode(); }
      prevPadMode = o.modeSw;
    }
  }
}
function cycleView() { const v = ['fpv', 'chase', 'los']; state.settings.view = v[(v.indexOf(state.settings.view) + 1) % 3]; save(); toast({ fpv: 'FPV camera', chase: 'Chase camera', los: 'Line of sight' }[state.settings.view], 900); }
const MODE_NAME = { easy: 'EASY', angle: 'ANGLE', horizon: 'HORIZON', acro: 'ACRO' };
function cycleMode() { const m = ['easy', 'angle', 'horizon', 'acro']; quad.mode = m[(m.indexOf(quad.mode) + 1) % 4];
  if (quad.mode === 'easy') quad.landed = !!quad.contactNow; state.settings.mode = quad.mode; save(); toast({ easy: 'EASY: self-level + height hold', angle: 'ANGLE: self-level', horizon: 'HORIZON: self-level, flips on full stick', acro: 'ACRO: full manual (real FPV)' }[quad.mode], 1600); }

let wrongT = 0, wrongMsg = '', wrongFlash = 0, missCool = 0;
function gateHit(g, a, b, back) { // did a->b pass through gate g (forward, or backward if back)?
  const d0 = (a[0] - g.c[0]) * g.fwd[0] + (a[1] - g.c[1]) * g.fwd[1] + (a[2] - g.c[2]) * g.fwd[2];
  const d1 = (b[0] - g.c[0]) * g.fwd[0] + (b[1] - g.c[1]) * g.fwd[1] + (b[2] - g.c[2]) * g.fwd[2];
  if (back ? !(d0 > 0 && d1 <= 0) : !(d0 < 0 && d1 >= 0)) return false;
  const t = d0 / (d0 - d1), p = [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t - g.c[k]);
  const lr = p[0] * g.right[0] + p[1] * g.right[1] + p[2] * g.right[2], lu = p[0] * g.up[0] + p[1] * g.up[1] + p[2] * g.up[2];
  return g.round ? Math.hypot(lr, lu) <= g.round + 0.15 : Math.abs(lr) <= g.w / 2 + 0.15 && Math.abs(lu) <= g.h / 2 + 0.15;
}
function checkGates(prev, cur) {
  const g = world.gates[lap.next]; if (!g) return;
  if (gateHit(g, prev, cur, true)) { wrongMsg = `Wrong way through gate ${lap.next + 1}! Go through the other side`; wrongFlash = 2.2; input.rumble(0.4, 120); }
  missCool -= 1 / 60;
  if (lap.running && missCool <= 0) world.gates.forEach((o, i) => { if (i !== lap.next && gateHit(o, prev, cur, false)) { missCool = 1.5; toast(`Gate ${i + 1} isn't next: find gate ${lap.next + 1}`, 1600); } });
  const d0 = (prev[0] - g.c[0]) * g.fwd[0] + (prev[1] - g.c[1]) * g.fwd[1] + (prev[2] - g.c[2]) * g.fwd[2];
  const d1 = (cur[0] - g.c[0]) * g.fwd[0] + (cur[1] - g.c[1]) * g.fwd[1] + (cur[2] - g.c[2]) * g.fwd[2];
  if (!(d0 < 0 && d1 >= 0)) return;
  const t = d0 / (d0 - d1), p = [prev[0] + (cur[0] - prev[0]) * t - g.c[0], prev[1] + (cur[1] - prev[1]) * t - g.c[1], prev[2] + (cur[2] - prev[2]) * t - g.c[2]];
  const lr = p[0] * g.right[0] + p[1] * g.right[1] + p[2] * g.right[2], lu = p[0] * g.up[0] + p[1] * g.up[1] + p[2] * g.up[2];
  if (g.round ? Math.hypot(lr, lu) > g.round + 0.15 : (Math.abs(lr) > g.w / 2 + 0.15 || Math.abs(lu) > g.h / 2 + 0.15)) return;
  const now = quad.time, T = world.tracks[world.track], N = world.gates.length;
  // respawn point: a few metres before this gate (or above a dive gate)
  if (g.fwd[1] === 0) lap.respawn = { pos: [g.c[0] - g.fwd[0] * 4, g.c[1], g.c[2] - g.fwd[2] * 4], yaw: Math.atan2(-g.fwd[0], -g.fwd[2]) };
  else lap.respawn = { pos: [g.c[0], g.c[1] + 2, g.c[2] + 3], yaw: 0 };
  input.rumble(0.25, 60); if (state.touch.vibrate && navigator.vibrate && input.out.source === 'touch') navigator.vibrate(15);
  const medalTxt = lt => { const md = trackMedals(T); const m = lt <= md[0] ? 0 : lt <= md[1] ? 1 : lt <= md[2] ? 2 : -1; return m >= 0 ? ' ' + MEDALS[m] : ''; };
  const lapDone = lt => {
    const k = bestKey(), isBest = !state.best[k] || lt < state.best[k];
    if (isBest) { state.best[k] = lt; state.ghosts[k] = packGhost(ghostRec.s.map(r => [r[0] - lap.start, ...r.slice(1)])); try { save(); } catch (e) { } }
    if (chal && chal.c.type === 'track') finishChallenge(lt);
    else toast(`${isBest ? 'NEW BEST ' : ''}${T.sprint ? 'FINISH' : 'LAP'} ${fmtTime(lt)}${medalTxt(lt)}`, 2600);
  };
  if (T && T.sprint && lap.next === N - 1 && lap.running) {
    const lt = now - lap.start; lapDone(lt);
    lap.running = false; lap.last = lt; lap.next = 0; lap.finished = true; updateGatePortals(); return;
  }
  if (T && T.sprint && lap.next === 0) { lap.running = true; lap.finished = false; lap.start = now; ghostRec.clear(); toast('GO!', 800); }
  else if (lap.next === 0) {
    if (lap.running) { const lt = now - lap.start; lap.last = lt; lap.count++; lapDone(lt); }
    else toast('Lap started', 900);
    lap.running = true; lap.start = now; ghostRec.clear();
  }
  lap.next = (lap.next + 1) % N;
  updateGatePortals();
}

const chase = { pos: new THREE.Vector3(), init: false };
const tmpQ = new THREE.Quaternion(), tiltQ = new THREE.Quaternion(), v3 = new THREE.Vector3(), v3b = new THREE.Vector3();
let physAcc = 0, osdT = 0, buzzT = 0.6;
function replayFrame(dt) {
  input.update(dt); input.takeActions();
  const r = replay;
  if (r.playing) { r.t += dt * r.speed; if (r.t >= r.t1) { r.t = r.t1; r.playing = false; updateReplayUI(); } }
  $('#rpSlider').value = r.t;
  $('#rpTime').textContent = fmtTime(r.t - r.t0) + ' / ' + fmtTime(r.t1 - r.t0);
  const sm = sampleAt(r.data, r.t);
  const p = [sm[1], sm[2], sm[3]], q = [sm[4], sm[5], sm[6], sm[7]];
  flyModel.group.position.set(...p); flyModel.group.quaternion.set(q[1], q[2], q[3], q[0]);
  flyModel.update([sm[8] || 0, sm[9] || 0, sm[10] || 0, sm[11] || 0], dt * r.speed);
  flyModel.group.visible = r.cam !== 'fpv';
  ghostModel.group.visible = false;
  if (r.cam === 'fpv') {
    const cp = qRot(q, spec.cam.pos[0], spec.cam.pos[1], spec.cam.pos[2], [0, 0, 0]);
    camera.position.set(p[0] + cp[0], p[1] + cp[1], p[2] + cp[2]);
    tmpQ.set(q[1], q[2], q[3], q[0]); tiltQ.setFromAxisAngle(v3.set(1, 0, 0), spec.cam.tilt); camera.quaternion.copy(tmpQ).multiply(tiltQ);
    const hf = state.settings.fov * Math.PI / 180; camera.fov = Math.min(150, 2 * Math.atan(Math.tan(hf / 2) / camera.aspect) * 180 / Math.PI); camera.near = 0.01;
  } else if (r.cam === 'chase') {
    const fw = qRot(q, 0, 0, -1, [0, 0, 0]); let fx2 = fw[0], fz = fw[2]; const l = Math.hypot(fx2, fz) || 1; fx2 /= l; fz /= l;
    v3.set(p[0] - fx2 * (0.4 + spec.wheelbase * 4), p[1] + 0.25 + spec.wheelbase, p[2] - fz * (0.4 + spec.wheelbase * 4));
    if (!chase.init) { chase.pos.copy(v3); chase.init = true; } chase.pos.lerp(v3, 1 - Math.exp(-dt * 6 * r.speed));
    camera.position.copy(chase.pos); camera.lookAt(p[0], p[1], p[2]); camera.fov = 70; camera.near = 0.02;
  } else if (r.cam === 'orbit') {
    r.orbit += dt * 0.5; const d = 1.2 + spec.wheelbase * 6;
    camera.position.set(p[0] + Math.cos(r.orbit) * d, p[1] + d * 0.35, p[2] + Math.sin(r.orbit) * d); camera.lookAt(p[0], p[1], p[2]); camera.fov = 55; camera.near = 0.02;
  } else { // tripod: a fixed camera that pans to follow, moving on when the quad gets far away
    if (!r.tri || Math.hypot(p[0] - r.tri[0], p[2] - r.tri[2]) > 45) { const fw = qRot(q, 0, 0, -1, [0, 0, 0]); r.tri = [p[0] + fw[0] * 25 + 6, 0, p[2] + fw[2] * 25 + 6]; r.tri[1] = Math.max(world.height(r.tri[0], r.tri[2]), world.water) + 1.5; }
    camera.position.set(...r.tri); camera.lookAt(p[0], p[1], p[2]);
    const d = Math.hypot(p[0] - r.tri[0], p[1] - r.tri[1], p[2] - r.tri[2]); camera.fov = Math.max(10, Math.min(60, 900 / Math.max(5, d))); camera.near = 0.05;
  }
  camera.updateProjectionMatrix();
  world.sun.position.set(p[0] + 60, 120, p[2] + 40); world.sun.target.position.set(p[0], 0, p[2]);
  input.draw();
  renderView(r.cam === 'fpv', Math.hypot(...(sm.length > 12 ? [sm[12], sm[13], sm[14]] : [0, 0, 0])), 0);
}
// render through the goggle effects (FPV) or straight to screen
function renderView(isFpv, speed, breakup) {
  const look = state.settings.look;
  if (isFpv && look !== 'clean') fx.render(world.scene, camera, { look, blur: Math.max(0, Math.min(1, (speed - 12) / 40)), breakup });
  else renderer.render(world.scene, camera);
  const ro = $('#recOsd');
  ro.style.display = isFpv && look !== 'clean' && !replay ? 'block' : 'none';
}
function flyFrame(dt) {
  if (replay) return replayFrame(dt);
  input.update(dt);
  handleActions();
  const o = input.out;
  quad.setInputs(o.thr, o.roll, o.pitch, o.yaw);
  input.sens = state.settings.touchSens || 1;
  // Easy mode: just push up to take off (auto-arm)
  if (!paused && quad.heightHold && !quad.armed && !quad.crashed && o.thr > 0.72 && !spec.stats.errors.length && !(mpEvent && mpEvent.phase === 'count' && !mpEvent.over)) {
    quad.armed = true; quad.iTerm = [0, 0, 0]; quad.altI = 0; quad.landed = true; toast('Taking off', 800);
  }
  if (!paused && quad.crashed && state.settings.autoRespawn) { respawnT += dt; if (respawnT > 1.6) respawn(); }
  if (!paused) {
    // wind: steady breeze + Ornstein-Uhlenbeck gusts
    const S = state.settings, wdir = 0.7;
    quad.wind = [Math.cos(wdir) * S.wind, 0, Math.sin(wdir) * S.wind];
    const gs = S.gusts ? S.wind * 0.45 + 0.2 : 0;
    for (let i = 0; i < 3; i++) gust[i] += (-gust[i] * 0.6 * dt) + gs * (Math.random() - 0.5) * Math.sqrt(dt) * 2.2 * (i === 1 ? 0.4 : 1);
    quad.gust = gust;
    const prev = quad.p.slice();
    const speed = Math.hypot(...quad.v);
    world.updateNearby(quad.p, spec.radius + speed * dt + 1);
    physAcc += dt;
    const h = 1 / PHYS_HZ; let n = 0;
    quad.spec.durability = spec.baseDurability * ({ realistic: 1, tough: 2.2, off: 1000 }[S.crash] || 1);
    while (physAcc >= h && n < 60) { quad.step(h, world); physAcc -= h; n++; }
    if (n >= 60) physAcc = 0;
    checkGates(prev, quad.p);
    const others = net.active ? [...remotes.values()].filter(r => r.group.visible && r.cur).map(r => r.cur.p) : null;
    if (state.settings.gameMode === 'freestyle' || (chal && (chal.c.type === 'score' || chal.c.type === 'gaps'))) scorer.update(quad, world, dt, prevPos || prev, others);
    world.update(dt);
    prevPos = quad.p.slice();
    updateChallenge(dt);
    updateMpEvent(dt);
    // recordings: replay buffer (always) + ghost of the current lap
    replayRec.tick(dt, quad.time, quad, [quad.mw[0], quad.mw[1], quad.mw[2], quad.mw[3], quad.v[0], quad.v[1], quad.v[2]]);
    if (lap.running) ghostRec.tick(dt, quad.time, quad);
    quad.turtle = turtleHeld && !quad.armed && !quad.crashed;
    // water: electronics + water = dead quad
    if (!quad.crashed && quad.p[1] < world.water + 0.02 && world.height(quad.p[0], quad.p[2]) < world.water) { quad.crashed = true; quad.armed = false; quad.crashMsg = 'SPLASHED'; quad.v = quad.v.map(x => x * 0.2); }
    if (quad.p[1] < world.water) { for (let i = 0; i < 3; i++) quad.v[i] *= 0.9; quad.w = quad.w.map(x => x * 0.9); }
    if (quad.lastImpact > 1.5) { audio.thud(quad.lastImpact); if (!quad.crashed) input.rumble(Math.min(0.8, quad.lastImpact / 8), 120); if (quad.crashed && quad.lastImpact > 4) staticT = 0.7; quad.lastImpact = 0; }
    if (quad.crashed && !quad._crashShown) {
      input.rumble(1, 400); if (state.touch.vibrate && navigator.vibrate && input.out.source === 'touch') navigator.vibrate([60, 40, 120]);
      quad._crashShown = true; staticT = Math.max(staticT, 0.6); toast(quad.crashMsg + ' · press RESET', 2500); }
    if (quad.propHit) { quad.propHit = false; toast(`Prop ${quad.hitMotor + 1} chipped`, 1200); input.rumble(0.6, 150); }
    if (quad.failMsg && !quad._failShown) { quad._failShown = true; toast(quad.failMsg + ' (ESC overloaded)', 3000); }
  }
  // drone model
  const q = quad.q;
  flyModel.group.position.set(quad.p[0], quad.p[1], quad.p[2]);
  flyModel.group.quaternion.set(q[1], q[2], q[3], q[0]);
  flyModel.update(quad.mw, dt);
  // ghost of the best lap
  const gd = state.settings.ghost && lap.running && world.track >= 0 ? state.ghosts[bestKey()] : null;
  if (gd && gd.length) {
    const sm = sampleAt(gd, quad.time - lap.start);
    ghostModel.group.position.set(sm[1], sm[2], sm[3]); ghostModel.group.quaternion.set(sm[5], sm[6], sm[7], sm[4]);
    ghostModel.update([900, 900, 900, 900], dt); ghostModel.group.visible = quad.time - lap.start <= gd[gd.length - 1][0];
  } else ghostModel.group.visible = false;
  // camera
  const view = state.settings.view;
  const aspect = camera.aspect;
  flyModel.group.visible = view !== 'fpv';
  if (view === 'fpv') {
    const cp = qRot(q, spec.cam.pos[0], spec.cam.pos[1], spec.cam.pos[2], [0, 0, 0]);
    camera.position.set(quad.p[0] + cp[0], quad.p[1] + cp[1], quad.p[2] + cp[2]);
    tmpQ.set(q[1], q[2], q[3], q[0]); tiltQ.setFromAxisAngle(v3.set(1, 0, 0), spec.cam.tilt);
    camera.quaternion.copy(tmpQ).multiply(tiltQ);
    const hf = state.settings.fov * Math.PI / 180;
    camera.fov = Math.min(150, 2 * Math.atan(Math.tan(hf / 2) / aspect) * 180 / Math.PI);
    camera.near = 0.01;
  } else if (view === 'chase') {
    const fw = qRot(q, 0, 0, -1, [0, 0, 0]); let fx = fw[0], fz = fw[2]; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    const dist = 0.35 + spec.wheelbase * 3.2, up = 0.18 + spec.wheelbase;
    v3.set(quad.p[0] - fx * dist, quad.p[1] + up, quad.p[2] - fz * dist);
    if (!chase.init) { chase.pos.copy(v3); chase.init = true; }
    chase.pos.lerp(v3, 1 - Math.exp(-dt * 6));
    const gh = Math.max(world.water, world.height(chase.pos.x, chase.pos.z)) + 0.15; if (chase.pos.y < gh) chase.pos.y = gh;
    camera.position.copy(chase.pos); camera.lookAt(quad.p[0], quad.p[1] + spec.wheelbase * 0.3, quad.p[2]);
    camera.fov = 70; camera.near = 0.02;
  } else {
    camera.position.set(...world.pilot);
    camera.lookAt(quad.p[0], quad.p[1], quad.p[2]);
    const d = camera.position.distanceTo(v3b.set(...quad.p));
    camera.fov = Math.max(8, Math.min(65, 2 * Math.atan((0.9 + spec.wheelbase * 6) / Math.max(1, d)) * 180 / Math.PI * 3.2));
    camera.near = 0.05;
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  updateGateMarker();
  // shadows follow the quad
  world.sun.position.set(quad.p[0] + 60, 120, quad.p[2] + 40); world.sun.target.position.set(quad.p[0], 0, quad.p[2]);
  if (blob.visible) { const gy = world.height(quad.p[0], quad.p[2]), hgt = Math.max(0, quad.p[1] - gy); const s = (spec.wheelbase + spec.R * 2) * (1.1 + hgt * 0.1); blob.scale.set(s, s, 1); blob.position.set(quad.p[0], gy + 0.05, quad.p[2]); blob.material.opacity = Math.max(0, 1 - hgt / 12); }
  // audio
  audio.update(quad.mw, spec.parts.prop.blades, spec.cells * 4.2 * spec.kvRad * 0.8, Math.hypot(...quad.v), mode === 'fly' && !paused);
  // OSD (throttled)
  osdT -= dt; if (osdT <= 0) { osdT = 0.08; updateOSD(o); }
  staticT = Math.max(0, staticT - dt);
  // lost-model buzzer
  if (spec.extras && spec.extras.buzzer && quad.crashed) { buzzT -= dt; if (buzzT <= 0) { buzzT = 0.9; audio.beep(); } } else buzzT = 0.6;
  $('#static').style.opacity = state.settings.staticFx && view === 'fpv' ? Math.min(1, staticT * 2) : 0;
  input.setCenterThrottle(quad.heightHold);
  input.easySteer = state.tune.easySteer !== false;
  input.showSticks = state.settings.sticks; input.draw();
  // analog video breaks up with range from the start point and when crashed
  const sp = startAt || world.spots[0], range = Math.hypot(quad.p[0] - sp.pos[0], quad.p[1] - (sp.pos[1] || 0), quad.p[2] - sp.pos[2]);
  const breakup = state.settings.look === 'analog' ? Math.min(1, Math.max(0, (range - 220) / 380) + staticT * 0.8) : 0;
  renderView(view === 'fpv', Math.hypot(...quad.v), breakup);
  if (view === 'fpv' && state.settings.look !== 'clean') {
    const t = quad.flightTime, mm = String(Math.floor(t / 60)).padStart(2, '0'), ss = String(Math.floor(t % 60)).padStart(2, '0');
    $('#recOsd').innerHTML = state.settings.look === 'analog' ? `<span>CH 5 · 5.8G · 400mW</span><span>RSSI ${'▮'.repeat(Math.max(1, Math.round(5 * (1 - breakup))))}${'▯'.repeat(5 - Math.max(1, Math.round(5 * (1 - breakup))))}</span>` : `<span class="rec">● REC ${mm}:${ss}</span><span>HD 1080p · 60fps · ${(28 + 12 * Math.random()).toFixed(0)}ms</span>`;
  }
  freestyleHud(); challengeHud();
  { // WRONG WAY: flying away from the next gate during a lap / race
    const g = world.gates[lap.next], racing = lap.running || (mpEvent && !mpEvent.over && mpEvent.phase === 'go' && mpEvent.def.kind === 'race');
    const sp = Math.hypot(...quad.v);
    if (g && racing && quad.armed && sp > 4) {
      const to = [g.c[0] - quad.p[0], g.c[1] - quad.p[1], g.c[2] - quad.p[2]], d = Math.hypot(...to) || 1;
      const dot = (quad.v[0] * to[0] + quad.v[1] * to[1] + quad.v[2] * to[2]) / (d * sp);
      if (dot < -0.35 && d > 6) wrongT += dt; else wrongT = Math.max(0, wrongT - dt * 2);
    } else wrongT = Math.max(0, wrongT - dt * 2);
    wrongFlash = Math.max(0, wrongFlash - dt);
    const ww = $('#wrongWay');
    if (wrongFlash > 0 || wrongT > 1.1) { ww.style.display = 'block'; ww.innerHTML = `WRONG WAY<small>${wrongFlash > 0 ? wrongMsg : `Turn around: gate ${lap.next + 1} is behind you`}</small>`; }
    else ww.style.display = 'none';
  }
  if (net.peer) {
    updateRemotes(dt);
    mpSendT -= dt; if (mpSendT <= 0) { mpSendT = 1 / 15; net.sendState(myNetState()); }
    if (net.isHost) { const ss = JSON.stringify(sessionNow()); if (ss !== mpSessSent) { mpSessSent = ss; net.setSession(sessionNow()); } }
  } else for (const r of remotes.values()) r.group.visible = false;
  mpBoard();
  const feed = $('#chatFeed'); for (const l of [...feed.children]) if (performance.now() - l.dataset.t > 9000) l.remove();
  $('#turtleBtn').style.display = !quad.armed && !quad.crashed && quad.grounded && qRot(quad.q, 0, 1, 0, [0, 0, 0])[1] < 0 ? 'block' : 'none';
}
function freestyleHud() {
  const el = $('#trickHud');
  if (state.settings.gameMode !== 'freestyle' && !(chal && chal.c.type === 'score')) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  const now = performance.now();
  const recent = scorer.events.filter(e => now - e.t < 2500).map(e => `<div class="ev">${e.name} <b>+${e.pts}</b></div>`).join('');
  const combo = scorer.combo.length ? `<div class="combo">COMBO ×${scorer.mult.toFixed(2)} · ${Math.round(scorer.comboPts * scorer.mult)}</div>` : '';
  const bank = scorer.lastBank && now - scorer.lastBank.t < 1500 ? `<div class="bank">+${scorer.lastBank.pts}</div>` : scorer.lastBail && now - scorer.lastBail.t < 1500 ? `<div class="bail">BAILED −${scorer.lastBail.pts}</div>` : '';
  el.innerHTML = `<div class="score">${scorer.total.toLocaleString()}</div>${combo}${bank}${recent}${scorer.proxNow ? '<div class="prox">PROXIMITY</div>' : ''}`;
}
// on-screen pointer to the next gate: a marker when it's on screen, an edge arrow when it isn't
function updateGateMarker() {
  const mk = $('#gateMark'), ar = $('#gateArrow');
  const g = world.gates[lap.next];
  if (!g) { mk.style.display = ar.style.display = 'none'; return; }
  const W = innerWidth, H = innerHeight;
  v3.set(g.c[0], g.c[1], g.c[2]);
  const dist = v3.distanceTo(camera.position);
  v3b.copy(v3).applyMatrix4(camera.matrixWorldInverse);
  const front = v3b.z < 0;
  v3.project(camera);
  if (front && Math.abs(v3.x) < 0.92 && Math.abs(v3.y) < 0.9) {
    mk.style.display = 'block'; ar.style.display = 'none';
    mk.style.left = ((v3.x + 1) / 2 * W) + 'px'; mk.style.top = ((1 - v3.y) / 2 * H) + 'px';
    mk.dataset.d = `${lap.next + 1} · ${dist.toFixed(0)}m`;
  } else {
    mk.style.display = 'none'; ar.style.display = 'block';
    const ang = Math.atan2(v3b.x, v3b.y), R = Math.min(W, H) * 0.36;
    ar.style.left = (W / 2 + Math.sin(ang) * R) + 'px'; ar.style.top = (H / 2 - Math.cos(ang) * R) + 'px';
    ar.style.transform = `translate(-50%,-50%) rotate(${ang}rad)`;
    ar.dataset.d = `${lap.next + 1}`;
  }
}
let turtleHeld = false;
function updateOSD(o) {
  if (state.settings.gameMode === 'freestyle') { const k = 'fs|' + world.map; if (scorer.total > (state.best[k] || 0)) { state.best[k] = scorer.total; } }
  const s = spec, cellV = quad.vbatt / s.cells;
  const spd = Math.hypot(...quad.v) * 3.6;
  const amps = quad.Ibatt;
  $('#osdBat').innerHTML = `<b class="${cellV < 3.3 ? 'blink' : ''}">${quad.vbatt.toFixed(1)}V</b> ${cellV.toFixed(2)}v/cell<br>${amps.toFixed(1)}A · ${quad.mAh.toFixed(0)}mAh`;
  $('#osdMode').innerHTML = `${quad.armed ? '<b class="armed">ARMED</b>' : '<b>DISARMED</b>'} · ${MODE_NAME[quad.mode]}`;
  const t = quad.flightTime, m = Math.floor(t / 60);
  const T = world.tracks[world.track];
  let lapTxt = '';
  if (T) lapTxt = `<br>${T.sprint ? 'RUN' : 'LAP'} ${lap.running ? fmtTime(quad.time - lap.start) : (lap.last != null ? fmtTime(lap.last) : '--')}<br>GATE ${lap.next + 1}/${world.gates.length}<br>BEST ${fmtTime(state.best[bestKey()])}`;
  $('#osdTime').innerHTML = `⏱ ${m}:${String(Math.floor(t % 60)).padStart(2, '0')}${lapTxt}`;
  let home = '';
  if (spec.extras && spec.extras.gps) {
    const sp = startAt || world.spots[0], dx = sp.pos[0] - quad.p[0], dz = sp.pos[2] - quad.p[2];
    const fw = qRot(quad.q, 0, 0, -1, [0, 0, 0]);
    const rel = Math.atan2(dx, -dz) - Math.atan2(fw[0], -fw[2]);
    home = `<br><span style="display:inline-block;transform:rotate(${rel}rad)">⬆</span> HOME ${Math.hypot(dx, dz).toFixed(0)}m<br>SATS 14`;
  }
  $('#osdTel').innerHTML = `${spd.toFixed(0)} km/h<br>AGL ${(quad.agl ?? quad.p[1]).toFixed(1)} m<br>THR ${Math.round(o.thr * 100)}%<br>MOTORS ${Math.round((quad.cmd[0] + quad.cmd[1] + quad.cmd[2] + quad.cmd[3]) / 4 * 100)}%${quad.heightHold && quad.armed ? `<br>${quad.v[1] >= 0 ? '▲' : '▼'} ${Math.abs(quad.v[1]).toFixed(1)} m/s` : ''}${home}`;
  const warn = [];
  if (quad.crashed) warn.push(quad.crashMsg);
  if (quad.dead.some(d => d)) warn.push('MOTOR FAILURE');
  else if (quad.escHeat.some(h => h > 0.4)) warn.push('ESC HOT');
  if (cellV < 3.3 && quad.armed) warn.push('LOW BATTERY');
  if (quad.soc < 0.12) warn.push('LAND NOW');
  if (quad.vrs > 0.3) warn.push('PROPWASH');
  if (Math.max(...quad.propDmg) > 0.25) warn.push('PROP DAMAGED');
  if (Math.max(...quad.motorTemp) > 95) warn.push(`MOTOR HOT ${Math.max(...quad.motorTemp).toFixed(0)}°C`);
  if (!quad.armed && !quad.crashed && quad.mode === 'easy') warn.push('PUSH LEFT STICK UP TO TAKE OFF');
  else if (!quad.armed && !quad.crashed && o.thr > 0.06) warn.push('THROTTLE UP — lower to arm');
  if (quad.crashed && state.settings.autoRespawn) warn.push('respawning…');
  $('#osdWarn').textContent = warn.join('  ·  ');
  $('#armBtn').textContent = quad.armed ? 'DISARM' : 'ARM';
  $('#armBtn').classList.toggle('armed', quad.armed);
  $('#modeBtn').textContent = MODE_NAME[quad.mode];
  $('#viewBtn').textContent = { fpv: 'FPV', chase: 'CHASE', los: 'LOS' }[state.settings.view];
}

// ---------------- garage render ----------------
function garageFrame(dt) {
  if (!show.drag) show.yaw += dt * 0.25;
  const r = ((spec.wheelbase / 2 + spec.R) * 4.2 * show.zoom + 0.05) * (innerHeight > innerWidth ? 1.9 : 1);
  const c = show.cam;
  c.position.set(Math.sin(show.yaw) * Math.cos(show.pitch) * r, Math.sin(show.pitch) * r + 0.02, Math.cos(show.yaw) * Math.cos(show.pitch) * r);
  c.lookAt(0, spec.wheelbase * 0.08, 0);
  if (show.model) show.model.update([0, 0, 0, 0].map(() => 30), dt);
  if ($('#tab-controls').classList.contains('on')) updateControlsTab();
  renderer.render(show.scene, c);
}

// ---------------- loop + resize ----------------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  show.cam.aspect = w / h;
  // keep the preview drone centred in the area not covered by the garage panel
  const panel = $('#garage');
  const landscape = w > h * 1.05 && w > 700;
  if (landscape) show.cam.setViewOffset(w, h, panel.offsetWidth / 2, 0, w, h);
  else show.cam.setViewOffset(w, h, 0, (h - $('#header').offsetHeight) * 0.0 + Math.min(panel.offsetHeight, h * 0.6) / 2 - $('#header').offsetHeight / 2, w, h);
  show.cam.updateProjectionMatrix();
  $('#rotateHint').classList.toggle('on', mode === 'fly' && h > w && matchMedia('(pointer: coarse)').matches);
}
addEventListener('resize', resize);
let last = performance.now();
function loop(t) {
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t;
  if (mode === 'fly') flyFrame(dt); else garageFrame(dt);
  if (toastT && performance.now() > toastT) { $('#toast').classList.remove('on'); toastT = 0; }
  requestAnimationFrame(loop);
}

// fly-mode buttons
$('#armBtn').onclick = () => doArm(!quad.armed);
let turtleBtnHeld = false;
{ const tb = $('#turtleBtn'); tb.addEventListener('pointerdown', e => { turtleBtnHeld = true; e.preventDefault(); }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) tb.addEventListener(ev, () => turtleBtnHeld = false); }
$('#ratesBtn').onclick = () => { lowRates = !lowRates; applyRates(); };
$('#replayBtn').onclick = startReplay;
$('#rpExit').onclick = stopReplay;
$('#rpPlay').onclick = () => { if (!replay) return; if (replay.t >= replay.t1) replay.t = replay.t0; replay.playing = !replay.playing; updateReplayUI(); };
$('#rpSpeed').onclick = () => { if (!replay) return; const sp = [0.25, 0.5, 1, 2]; replay.speed = sp[(sp.indexOf(replay.speed) + 1) % sp.length]; updateReplayUI(); };
$('#rpSlider').oninput = e => { if (replay) { replay.t = +e.target.value; replay.playing = false; updateReplayUI(); } };
for (const b of $$('#rpCams button')) b.onclick = () => { if (replay) { replay.cam = b.dataset.c; replay.tri = null; chase.init = false; updateReplayUI(); } };
for (const b of $$('#modeTabs button')) b.onclick = () => { setGameMode(b.dataset.m); if (b.dataset.m !== 'challenge') { resetQuad(); } };
$('#mapSel').innerHTML = Object.entries(MAPS).map(([k, m]) => `<option value="${k}">${m.name}: ${m.about}</option>`).join('');
$('#mapSel').value = state.settings.map;
$('#mapSel').onchange = e => changeMap(e.target.value);
$('#gateSizeSel').value = String(state.settings.gateScale);
$('#gateSizeSel').onchange = e => { state.settings.gateScale = +e.target.value; save(); if (world && mode === 'fly') { ensureWorld(); resetQuad(); toast('Gate size changed', 1200); } };
$('#lookSel').value = state.settings.look; $('#lookSel').onchange = e => { state.settings.look = e.target.value; save(); };
$('#ghostChk').checked = state.settings.ghost; $('#ghostChk').onchange = e => { state.settings.ghost = e.target.checked; save(); };
$('#verTag').textContent = 'v' + VERSION; $('#verTag2').textContent = 'Version ' + VERSION;
$('#mpBtn').onclick = openMP;
$('#mpBtn2').onclick = openMP;
$('#mpClose').onclick = () => $('#mpCard').classList.remove('on');
$('#mpName').oninput = e => { state.settings.pilotName = e.target.value.slice(0, 16); save(); };
$('#mpHost').onclick = () => { state.settings.pilotName = $('#mpName').value.trim().slice(0, 16); save(); try { net.host(pilotName(), myProfile()); } catch (e) { $('#mpStatus').textContent = e.message; } renderMP(); };
$('#mpJoin').onclick = () => { state.settings.pilotName = $('#mpName').value.trim().slice(0, 16); save(); try { net.join($('#mpCode').value, pilotName(), myProfile()); } catch (e) { $('#mpStatus').textContent = e.message; } renderMP(); };
$('#mpLeave').onclick = () => { net.leave(); mpEvent = null; for (const id of [...remotes.keys()]) dropRemote(id); renderMP(); };
$('#mpCopy').onclick = () => { const url = location.origin + location.pathname + '?join=' + net.code; navigator.clipboard && navigator.clipboard.writeText(url).then(() => toast('Invite link copied', 1500), () => toast(url, 4000)); };
$('#mpStartRace').onclick = () => hostStartEvent('race');
$('#mpStartBattle').onclick = () => hostStartEvent('battle');
$('#mpChatIn').onkeydown = e => { if (e.key === 'Enter') { net.chat(e.target.value); e.target.value = ''; } e.stopPropagation(); };
$('#mpResClose').onclick = () => $('#mpResults').classList.remove('on');
$('#flyCamTilt').oninput = e => { state.build.camTilt = +e.target.value; spec.cam.tilt = state.build.camTilt * Math.PI / 180; $('#flyCamTiltV').textContent = e.target.value + '°'; save(); };
$('#trickGuide').innerHTML = TRICK_GUIDE.map(([n, p, h]) => `<div class="tg"><b>${n}</b> <span class="medals">${p}</span><br><small class="muted">${h}</small></div>`).join('');
{ const j = new URLSearchParams(location.search).get('join'); if (j) setTimeout(() => { openMP(); $('#mpCode').value = j.toUpperCase(); }, 300); }
$('#chalRetry').onclick = () => { if (chal) startChallenge(chal.c); };
$('#chalMenu').onclick = () => { $('#chalResult').classList.remove('on'); togglePause(true); setGameMode('challenge', true); };
$('#chalClose').onclick = () => { $('#chalResult').classList.remove('on'); };
$('#modeBtn').onclick = cycleMode;
$('#viewBtn').onclick = cycleView;
$('#resetBtn').onclick = resetQuad;
$('#menuBtn').onclick = () => togglePause(true);
$('#resumeBtn').onclick = () => togglePause(false);
$('#tiltBtn').onclick = () => { input.recenterTilt(); togglePause(false); toast('Tilt re-centred', 900); };
addEventListener('gamepadconnected', e => {
  const gp = e.gamepad, P = state.pad;
  P.seen = P.seen || {};
  let msg = `Controller connected: ${gp.id.slice(0, 40)}`;
  if (!P.seen[gp.id] && P.preset !== 'custom') { // first time we see this device: pick a sensible layout
    const preset = RADIO_RE.test(gp.id) ? 'radio' : gp.mapping === 'standard' ? 'gamepad' : null;
    if (preset) { Object.assign(P, clone(PAD_PRESETS[preset]), { preset, cal: {} }); input.setPadConfig(P); msg += preset === 'radio' ? ' · radio layout' : ' · gamepad layout'; }
    else msg += ' · unknown layout: run Controls → Setup wizard';
  }
  P.seen[gp.id] = true; save();
  if (mode === 'garage') initControls();
  toast(msg, 3500);
});
addEventListener('gamepaddisconnected', () => toast('Controller disconnected', 2000));
$('#garageBtn').onclick = backToGarage;
$('#helpBtn').onclick = () => $('#help').classList.add('on');
$('#helpClose').onclick = () => $('#help').classList.remove('on');
document.addEventListener('visibilitychange', () => { if (document.hidden) { audio.suspend(); if (mode === 'fly') togglePause(true); } else if (mode === 'fly') audio.start(); });

initGarage();
resize();
requestAnimationFrame(loop);
window.__fpv = { get quad() { return quad; }, get spec() { return spec; }, get world() { return world; }, get chal() { return chal; }, get mpEvent() { return mpEvent; }, get lap() { return lap; }, get paused() { return paused; }, state, startFlying, input, scorer, net, remotes };
