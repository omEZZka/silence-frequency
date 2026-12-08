import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const FX = {
  time: { value: 0 },
  staticAmt: { value: 0 },
  glitch: { value: 0 },
  desat: { value: 0 },
  damage: { value: 0 },
  fade: { value: 1 },
  flash: { value: 0 },
  voidAmt: { value: 0 },
  white: { value: 0 },
  mirror: { value: 0 },
  silence: { value: 0 },
  aurora: { value: 0 },
  tint: { value: new THREE.Vector3(1, 1, 1) },
};

export const QUALITY = [
  { name: 'НИЗКОЕ', ratio: 0.5, shadows: false, shadowSize: 1024, bloom: false },
  { name: 'СРЕДНЕЕ', ratio: 0.85, shadows: true, shadowSize: 1024, bloom: true },
  { name: 'ВЫСОКОЕ', ratio: 1.2, shadows: true, shadowSize: 2048, bloom: true },
];

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uAberr: { value: 0.0022 },
    uGrain: { value: 0.055 },
    uStatic: { value: 0 },
    uGlitch: { value: 0 },
    uDesat: { value: 0 },
    uDamage: { value: 0 },
    uFade: { value: 0 },
    uVoid: { value: 0 },
    uWhite: { value: 0 },
    uMirror: { value: 0 },
    uSilence: { value: 0 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uAberr, uGrain, uStatic, uGlitch, uDesat, uDamage, uFade, uVoid, uWhite, uMirror, uSilence;
    uniform vec2 uRes;
    uniform vec3 uTint;
    varying vec2 vUv;
    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * .1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      float r2 = dot(c, c);
      uv = 0.5 + c * (1.0 - 0.05 * r2);
      float t = floor(uTime * 24.0);
      float band = floor(uv.y * 34.0);
      float g = step(1.0 - uGlitch * 0.4, hash(vec2(band, t))) * uGlitch;
      uv.x += g * (hash(vec2(band, t + 7.0)) - 0.5) * 0.14;
      float st = clamp(uStatic + uVoid * 0.22, 0.0, 1.0);
      float ab = uAberr * (1.0 + 4.0 * r2) + st * 0.007 + uDamage * 0.005;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;
      vec2 px = floor(vUv * uRes / 3.0);
      float sn = hash(px + t * 17.0);
      float mask = step(1.0 - st * 0.55, sn) * st;
      col = mix(col, vec3(sn * 0.85 + 0.1), mask * 0.8);
      float line = hash(vec2(floor(vUv.y * uRes.y * 0.5), t));
      col *= 1.0 - 0.06 * line * st;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l), clamp(uDesat + uVoid * 0.55, 0.0, 1.0));
      col += vec3(-0.006, 0.008, 0.022) * (1.0 - l);
      float v = smoothstep(0.98, 0.22, length(c) * 1.08);
      col *= mix(0.3, 1.0, v);
      col = mix(col, vec3(0.55, 0.02, 0.04), uDamage * smoothstep(0.12, 0.7, length(c)));
      col *= uTint;
      col += (hash(vUv * uRes + fract(uTime) * 91.0) - 0.5) * uGrain;
      col *= 1.0 - uFade;
      col = mix(col, vec3(1.0), uWhite);
      vec3 inv = 1.0 - col;
      inv = mix(inv, inv.gbr, 0.15) * vec3(0.9, 0.95, 1.06);
      col = mix(col, inv, uMirror);
      float sl = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(sl) * vec3(0.82, 0.9, 1.05), uSilence * 0.85);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Gfx {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.setClearColor(0x05070a, 1);
    r.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1400);
    this.composer = new EffectComposer(r);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.14, 0.3, 1.3);
    this.output = new OutputPass();
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.output);
    this.composer.addPass(this.final);
    this.moon = null;
    this.auto = true;
    this.onDrop = null;
    this.q = 2;
    this._acc = 0;
    this._frames = 0;
    this._warm = 0;
    this.setQuality(2);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
  }

  setQuality(q) {
    this.q = Math.max(0, Math.min(QUALITY.length - 1, q));
    const Q = QUALITY[this.q];
    const dpr = window.devicePixelRatio || 1;
    this.pixelRatio = Math.min(dpr, 2) * Q.ratio;
    this.bloom.enabled = Q.bloom;
    if (this.moon) {
      this.moon.castShadow = Q.shadows;
      if (this.moon.shadow.mapSize.x !== Q.shadowSize) {
        this.moon.shadow.mapSize.set(Q.shadowSize, Q.shadowSize);
        if (this.moon.shadow.map) {
          this.moon.shadow.map.dispose();
          this.moon.shadow.map = null;
        }
      }
    }
    this.resize();
  }

  resize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.final.uniforms.uRes.value.set(w * this.pixelRatio, h * this.pixelRatio);
  }

  render(dt) {
    const u = this.final.uniforms;
    u.uTime.value = FX.time.value;
    u.uStatic.value = FX.staticAmt.value;
    u.uGlitch.value = FX.glitch.value;
    u.uDesat.value = FX.desat.value;
    u.uDamage.value = FX.damage.value;
    u.uFade.value = FX.fade.value;
    u.uVoid.value = FX.voidAmt.value;
    u.uWhite.value = FX.white.value;
    u.uMirror.value = FX.mirror.value;
    u.uSilence.value = FX.silence.value;
    u.uTint.value.copy(FX.tint.value);
    this.renderer.info.reset();
    this.composer.render(dt);
    this._adapt();
  }

  _adapt() {
    const now = performance.now();
    if (this._last === undefined) {
      this._last = now;
      this._warm = now;
      return;
    }
    const el = now - this._last;
    this._last = now;
    if (this.paused || now - this._warm < 8000 || el > 250) return;
    this._acc += el / 1000;
    this._frames++;
    if (this._acc >= 3) {
      const fps = this._frames / this._acc;
      this._acc = 0;
      this._frames = 0;
      if (fps < 40 && this.auto && this.q > 0) {
        this._bad = (this._bad || 0) + 1;
        if (this._bad >= 2) {
          this._bad = 0;
          this.setQuality(this.q - 1);
          this._warm = now;
          if (this.onDrop) this.onDrop(QUALITY[this.q].name);
        }
      } else {
        this._bad = 0;
      }
    }
  }
}
