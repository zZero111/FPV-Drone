// "Goggle" video post-processing: render the scene to a texture, then one full-screen pass that adds
// speed blur, vignette, chromatic fringing, and for analog video: scanlines, noise, colour bleed and range breakup.
import * as THREE from '../lib/three.module.min.js';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
uniform sampler2D tScene; uniform vec2 res; uniform float time, blur, analog, breakup, vignette, digital, aces;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
vec3 acesFit(vec3 x){ x *= 0.9; return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
void main(){
  vec2 uv = vUv;
  // analog: horizontal tearing + line jitter when the signal breaks up
  if (analog > 0.5) {
    float line = floor(uv.y * res.y / 2.0);
    float jit = (hash(vec2(line, floor(time * 30.0))) - 0.5) * 0.004 * (0.3 + breakup * 6.0);
    float tear = step(0.985 - breakup * 0.25, hash(vec2(floor(uv.y * 24.0), floor(time * 12.0)))) * (hash(vec2(time, uv.y)) - 0.5) * 0.06 * breakup;
    uv.x += jit + tear;
  }
  // radial speed blur from the centre
  vec2 dir = uv - 0.5; vec3 col = vec3(0.0); float tot = 0.0;
  for (int i = 0; i < 8; i++) { float k = float(i) / 7.0; float w = 1.0 - k * 0.5; col += texture2D(tScene, uv - dir * blur * k * 0.06).rgb * w; tot += w; }
  col /= tot;
  // chromatic fringe towards the edges (lens), stronger on analog
  float ca = (0.0015 + analog * 0.003) * length(dir) * 2.0;
  col.r = mix(col.r, texture2D(tScene, uv - dir * ca).r, 0.8);
  col.b = mix(col.b, texture2D(tScene, uv + dir * ca).b, 0.8);
  if (aces > 0.5) col = acesFit(col);
  if (analog > 0.5) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, 0.82);                                  // slightly washed-out colour
    col = mix(col, col * vec3(1.06, 0.98, 0.92), 0.6);              // warm CCD tint
    col *= 0.9 + 0.1 * sin(uv.y * res.y * 1.4);                     // scanlines
    float n = hash(uv * res + fract(time * 13.0)) - 0.5;
    col += n * (0.06 + breakup * 0.9);                              // grain -> static
    col = mix(col, vec3(hash(uv * res * 0.5 + time)), clamp(breakup * breakup * 1.4, 0.0, 0.95));
    col += 0.04 * smoothstep(0.0, 0.02, fract(uv.y * 0.5 - time * 0.2)) * (1.0 - smoothstep(0.02, 0.06, fract(uv.y * 0.5 - time * 0.2))); // rolling bar
  } else if (digital > 0.5) {
    col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);            // a touch of contrast
  }
  float v = smoothstep(0.95, 0.35, length(dir * vec2(res.x / res.y, 1.0) * 0.9));
  col *= mix(1.0, v, vignette);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class VideoFX {
  constructor(renderer) {
    this.r = renderer;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true, samples: 0 });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: { tScene: { value: this.rt.texture }, res: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, blur: { value: 0 }, analog: { value: 0 }, breakup: { value: 0 }, vignette: { value: 0.5 }, digital: { value: 1 }, aces: { value: 1 } },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  // look: 'clean' | 'digital' | 'analog'
  render(scene, camera, o) {
    const r = this.r, size = r.getDrawingBufferSize(new THREE.Vector2());
    if (this.rt.width !== size.x || this.rt.height !== size.y) this.rt.setSize(size.x, size.y);
    const u = this.mat.uniforms;
    u.res.value.set(size.x, size.y); u.time.value = performance.now() / 1000;
    u.blur.value = o.blur || 0; u.analog.value = o.look === 'analog' ? 1 : 0; u.digital.value = o.look === 'digital' ? 1 : 0;
    u.breakup.value = o.breakup || 0; u.vignette.value = o.look === 'clean' ? 0.25 : o.look === 'analog' ? 0.75 : 0.5;
    const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(this.rt); r.render(scene, camera);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
    r.toneMapping = tm;
  }
}
