import * as THREE from 'three';
import { FX } from './renderer.js';

const NOISE = /* glsl */ `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), f.x),
               mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.02 + 13.7; a *= 0.5; }
    return s;
  }`;

export const FOG_COLOR = 0x0b141c;

export class Sky {
  constructor(scene) {
    this.moonDir = new THREE.Vector3(-0.42, 0.36, 0.83).normalize();
    scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0095);
    this.fog = scene.fog;

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: FX.time,
        uMoonDir: { value: this.moonDir },
        uFlash: FX.flash,
        uAurora: FX.aurora,
        uFogColor: { value: scene.fog.color },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vDir;
        uniform float uTime, uFlash, uAurora;
        uniform vec3 uMoonDir, uFogColor;
        ${NOISE}
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 horizon = vec3(0.04, 0.07, 0.1);
          vec3 zenith = vec3(0.004, 0.007, 0.02);
          vec3 col = mix(horizon, zenith, smoothstep(-0.02, 0.55, h));
          col += vec3(0.22, 0.1, 0.035) * pow(1.0 - clamp(h, 0.0, 1.0), 10.0) * 0.45;
          float md = max(dot(d, uMoonDir), 0.0);
          vec2 sp = d.xz / (abs(d.y) + 0.4) * 90.0;
          vec2 cell = floor(sp);
          float sr = hash12(cell);
          vec2 so = vec2(hash12(cell + 3.1), hash12(cell + 7.7)) - 0.5;
          float star = step(0.992, sr) * smoothstep(0.45, 0.0, length(fract(sp) - 0.5 - so * 0.6));
          star *= 0.55 + 0.45 * sin(uTime * (1.0 + sr * 5.0) + sr * 40.0);
          star *= smoothstep(0.03, 0.3, h);
          vec2 cp = d.xz / (max(h, 0.0) + 0.22) * 0.9 + vec2(uTime * 0.006, uTime * 0.002);
          float cl = fbm(cp * 1.6);
          float cover = smoothstep(0.42, 0.78, cl) * smoothstep(-0.02, 0.2, h);
          vec3 cloudCol = vec3(0.018, 0.024, 0.036)
            + vec3(0.22, 0.27, 0.36) * pow(md, 5.0) * 0.6
            + vec3(0.6, 0.7, 0.9) * uFlash;
          col += star * (1.0 - cover) * vec3(0.8, 0.9, 1.0) * 1.6;
          vec3 moon = smoothstep(0.9992, 0.9996, md) * vec3(2.4, 2.5, 2.7)
            + pow(md, 900.0) * vec3(0.5, 0.6, 0.8)
            + pow(md, 40.0) * vec3(0.05, 0.07, 0.11);
          col += moon * (1.0 - cover * 0.85);
          col = mix(col, cloudCol, cover * 0.9);
          col += uFlash * vec3(0.35, 0.42, 0.55) * (0.25 + cover * 0.8);
          if (uAurora > 0.01 && h > 0.04) {
            vec2 ap = d.xz / (h + 0.35);
            float band = fbm(vec2(ap.x * 1.3 + uTime * 0.02, ap.y * 0.35));
            float ribbon = smoothstep(0.48, 0.6, band) * smoothstep(0.74, 0.6, band);
            float ray = 0.55 + 0.45 * vnoise(vec2(ap.x * 14.0, uTime * 0.3));
            float au = ribbon * ray * smoothstep(0.04, 0.3, h) * (1.0 - smoothstep(0.6, 0.95, h));
            col += vec3(0.07, 0.5, 0.3) * au * uAurora * 0.55;
          }
          col = mix(col, uFogColor, smoothstep(0.07, -0.03, h));
          gl_FragColor = vec4(col, 1.0);
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), this.mat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight(0x33475f, 0x0a0b0e, 1.0);
    scene.add(this.hemi);

    this.moon = new THREE.DirectionalLight(0x9fbcff, 1.5);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const sc = this.moon.shadow.camera;
    sc.left = -48;
    sc.right = 48;
    sc.top = 48;
    sc.bottom = -48;
    sc.near = 10;
    sc.far = 320;
    this.moon.shadow.bias = -0.0004;
    this.moon.shadow.normalBias = 0.6;
    scene.add(this.moon, this.moon.target);

    this.flashT = -1;
    this.nextFlash = 9 + Math.random() * 12;
    this.onThunder = null;
  }

  update(dt, camera, focus) {
    this.dome.position.copy(camera.position);
    this.nextFlash -= dt;
    if (this.nextFlash <= 0) {
      this.nextFlash = 14 + Math.random() * 22;
      this.flashT = 0;
      if (this.onThunder) this.onThunder(0.6 + Math.random() * 2.2);
    }
    let f = 0;
    if (this.flashT >= 0) {
      this.flashT += dt;
      const t = this.flashT;
      f = t < 0.07 ? 1 : t < 0.15 ? 0.15 : t < 0.26 ? 0.8 : Math.max(0, 0.5 * Math.exp(-(t - 0.26) * 7));
      if (t > 1.2) this.flashT = -1;
    }
    FX.flash.value = f;
    this.moon.intensity = 1.5 * (1 + f * 6);
    this.hemi.intensity = 1.0 * (1 + f * 5);
    const sx = Math.round(focus.x / 4) * 4;
    const sz = Math.round(focus.z / 4) * 4;
    this.moon.target.position.set(sx, 0, sz);
    this.moon.position.set(sx + this.moonDir.x * 150, this.moonDir.y * 150, sz + this.moonDir.z * 150);
    this.moon.target.updateMatrixWorld();
  }
}
