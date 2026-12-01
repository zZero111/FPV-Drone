// Synthesised motor + prop sound driven by the simulated rotor speeds.
export class DroneAudio {
  constructor() { this.ctx = null; this.on = true; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 0.7; lp.connect(this.master);
    this.lp = lp;
    this.osc = [];
    for (let i = 0; i < 4; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g); g.connect(lp); o.start();
      this.osc.push({ o, g });
    }
    // broadband prop wash noise
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 800; bp.Q.value = 0.6;
    const ng = ctx.createGain(); ng.gain.value = 0;
    n.connect(bp); bp.connect(ng); ng.connect(this.master); n.start();
    this.noise = { bp, g: ng };
    // crash thud
    this.buf = buf;
  }
  update(mw, blades, maxW, airspeed, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.on && active ? 0.32 : 0, t, 0.05);
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const w = mw[i] || 0, rel = Math.min(1, w / maxW);
      sum += rel;
      // blade-pass frequency scaled into a pleasant range
      const f = 30 + (w / (2 * Math.PI)) * blades * 0.55;
      this.osc[i].o.frequency.setTargetAtTime(f, t, 0.02);
      this.osc[i].g.gain.setTargetAtTime(0.04 + 0.12 * rel * rel * (w > 5 ? 1 : 0), t, 0.03);
    }
    const avg = sum / 4;
    this.lp.frequency.setTargetAtTime(900 + 3200 * avg, t, 0.05);
    this.noise.bp.frequency.setTargetAtTime(400 + 1400 * avg + airspeed * 15, t, 0.05);
    this.noise.g.gain.setTargetAtTime(Math.min(0.6, avg * 0.5 + airspeed * 0.006), t, 0.05);
  }
  thud(strength) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    const g = ctx.createGain(); g.gain.value = Math.min(1, 0.2 + strength * 0.08);
    g.gain.setTargetAtTime(0, ctx.currentTime + 0.05, 0.08);
    s.connect(f); f.connect(g); g.connect(ctx.destination); s.start(); s.stop(ctx.currentTime + 0.6);
  }
  beep() {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = 3800; g.gain.value = 0.06;
    g.gain.setTargetAtTime(0, ctx.currentTime + 0.12, 0.02);
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.25);
  }
  suspend() { if (this.ctx) this.ctx.suspend(); }
}
