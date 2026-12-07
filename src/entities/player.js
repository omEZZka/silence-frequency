import * as THREE from 'three';
import { buildHumanoid, animateHumanoid } from './humanoid.js';
import { resolveCircle, angleDiff } from '../systems/collision.js';

const RUN = 7.2;
const WALK = 3.2;
const DODGE_SPEED = 14;
const DODGE_TIME = 0.36;
const R = 0.42;
const FREQ_COLORS = [0xffa64d, 0x59f3ff, 0xff6ad5];

export class Player {
  constructor(game) {
    this.g = game;
    this.pos = game.city.points.spawn.clone();
    this.yaw = Math.PI;
    this.vel = new THREE.Vector3();
    this.hp = 100;
    this.maxHp = 100;
    this.energy = 100;
    this.maxEnergy = 100;
    this.freq = 1;
    this.lowCd = 0;
    this.highCd = 0;
    this.dodgeCd = 0;
    this.dodgeT = 0;
    this.invuln = 0;
    this.beaming = false;
    this.noise = 0.5;
    this.noiseT = 0;
    this.noisePeak = 0;
    this.dead = false;
    this.stepT = 0;
    this.speed = 0;
    this.dodgeDir = new THREE.Vector3();
    this.build();
  }

  build() {
    const h = (this.h = buildHumanoid({
      coat: 0x1c2b36,
      skin: 0xd9a98a,
      pants: 0x12151a,
      accent: 0xc62a1e,
      hair: 0x1a1210,
      headphones: true,
      scarf: true,
    }));
    const packMat = new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.5, metalness: 0.5 });
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.17), packMat);
    pack.position.set(0, 0.5, -0.25);
    pack.castShadow = true;
    h.hips.add(pack);
    this.dialMat = new THREE.MeshBasicMaterial({ color: 0x59f3ff });
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.07, 14), this.dialMat);
    dial.position.set(0, 0.55, -0.34);
    dial.rotation.y = Math.PI;
    h.hips.add(dial);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 1.0, 5), packMat);
    ant.position.set(0.12, 1.2, -0.26);
    h.hips.add(ant);
    const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), this.dialMat);
    antTip.position.set(0.12, 1.72, -0.26);
    h.hips.add(antTip);
    const dev = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.09), packMat);
    dev.position.set(0, -0.66, 0.03);
    h.armR.add(dev);
    this.tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), this.dialMat);
    this.tip.position.set(0, -0.76, 0.03);
    h.armR.add(this.tip);
    this.light = new THREE.PointLight(0x59f3ff, 8, 10, 2);
    this.light.position.set(0, 1.5, 0.5);
    h.root.add(this.light);
    h.root.position.copy(this.pos);
    h.root.rotation.y = this.yaw;
    this.g.gfx.scene.add(h.root);
  }

  origin() {
    return new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.45, 1.25, this.pos.z + Math.cos(this.yaw) * 0.45);
  }

  handPos() {
    const v = new THREE.Vector3();
    this.tip.getWorldPosition(v);
    return v;
  }

  stopBeam() {
    if (!this.beaming) return;
    this.beaming = false;
    this.g.audio.beam(false);
    this.g.fx.setBeam(false);
  }

  canCast(cost) {
    const g = this.g;
    if (g.jammed) {
      g.ui.toast('Сигнал заглушен');
      g.audio.staticBurst(0.3, 0.2);
      return false;
    }
    if (this.energy < cost) {
      g.ui.flashEnergy();
      return false;
    }
    return true;
  }

  castLow() {
    const g = this.g;
    this.energy -= 20;
    this.lowCd = 0.9;
    this.freq = 0;
    this.noisePeak = 16;
    this.noiseT = 0.7;
    g.fx.ring(this.pos, 7.5, 0.55, 0xffa64d);
    g.fx.ring(this.pos, 4.5, 0.4, 0xffffff);
    g.fx.burst({ x: this.pos.x, y: 0.3, z: this.pos.z }, 26, 0xffa64d, 7, 0.5, 0.6, 0.6);
    g.audio.pulseLow();
    g.shake(0.55);
    for (const e of g.enemies) {
      if (e.onLow && Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z) < 7.5 + (e.radius || 0)) e.onLow(this);
    }
    for (const b of g.breakables) {
      if (b.pos.distanceTo(this.pos) < b.r) b.onLow(this);
    }
  }

  castHigh() {
    const g = this.g;
    this.energy -= 12;
    this.highCd = 0.32;
    this.freq = 2;
    this.noisePeak = 13;
    this.noiseT = 0.4;
    const aim = g.aim(28, 0.8);
    this.yaw = Math.atan2(aim.x, aim.z);
    const o = this.handPos();
    const end = new THREE.Vector3(o.x + aim.x * aim.dist, 1.2, o.z + aim.z * aim.dist);
    if (aim.target) end.set(aim.target.pos.x, aim.target.centerY ?? 1.2, aim.target.pos.z);
    g.fx.bolt(o, end, 0xff6ad5);
    g.fx.burst(end, 12, 0xff9ae6, 5, 0.35, 0.35);
    g.audio.bolt();
    g.shake(0.12);
    if (aim.target && aim.target.onHigh) aim.target.onHigh(this);
    for (const b of g.breakables) {
      if (b.onHigh && b.pos.distanceTo(end) < b.r + 0.6) b.onHigh(this);
    }
  }

  hurt(amount, from) {
    const g = this.g;
    if (this.dead || this.invuln > 0 || g.god) return false;
    this.hp -= amount;
    this.invuln = 0.6;
    g.fxDamage = 1;
    g.audio.hurt();
    g.shake(0.45);
    if (from) {
      const dx = this.pos.x - from.x;
      const dz = this.pos.z - from.z;
      const d = Math.hypot(dx, dz) || 1;
      this.vel.x += (dx / d) * 9;
      this.vel.z += (dz / d) * 9;
    }
    this.stopBeam();
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      g.onPlayerDeath();
    }
    return true;
  }

  update(dt) {
    const g = this.g;
    const inp = g.input;
    this.lowCd -= dt;
    this.highCd -= dt;
    this.dodgeCd -= dt;
    this.invuln -= dt;
    if (this.dead) return;
    const f = g.camForward();
    const rx = -f.z;
    const rz = f.x;
    let mx = inp.move.x;
    let my = inp.move.y;
    if (g.locked) {
      mx = 0;
      my = 0;
    }
    let dirX = f.x * my + rx * mx;
    let dirZ = f.z * my + rz * mx;
    const mag = Math.min(1, Math.hypot(dirX, dirZ));
    if (mag > 0.001) {
      dirX /= mag;
      dirZ /= mag;
    }
    if (!g.locked && inp.pressed.dodge && this.dodgeCd <= 0) {
      this.dodgeT = DODGE_TIME;
      this.dodgeCd = 0.75;
      this.invuln = Math.max(this.invuln, 0.45);
      if (mag > 0.1) this.dodgeDir.set(dirX, 0, dirZ);
      else this.dodgeDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      g.audio.step(1.6);
    }
    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      this.vel.set(this.dodgeDir.x * DODGE_SPEED, 0, this.dodgeDir.z * DODGE_SPEED);
      this.yaw = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
    } else {
      const targetSpeed = mag > 0.62 ? RUN : (mag / 0.62) * WALK;
      const k = 1 - Math.exp(-dt * (this.beaming ? 6 : 12));
      this.vel.x += (dirX * targetSpeed - this.vel.x) * k;
      this.vel.z += (dirZ * targetSpeed - this.vel.z) * k;
      if (!this.beaming && mag > 0.05) {
        this.yaw += angleDiff(Math.atan2(dirX, dirZ), this.yaw) * Math.min(1, dt * 14);
      }
    }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    resolveCircle(this.pos, R, g.colliders);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    this.noise = this.speed > 4.6 ? 11 : this.speed > 0.6 ? 4.2 : 0.6;
    if (this.noiseT > 0) {
      this.noiseT -= dt;
      this.noise = Math.max(this.noise, this.noisePeak);
    }
    if (!g.locked) this.abilities(dt, inp);
    if (!this.beaming && this.energy < this.maxEnergy * 0.35) {
      this.energy = Math.min(this.maxEnergy * 0.35, this.energy + 3 * dt);
    }
    this.stepT += this.speed * dt;
    if (this.stepT > 2.4) {
      this.stepT = 0;
      if (this.dodgeT <= 0) g.audio.step(this.speed > 4.6 ? 1 : 0.5);
    }
    animateHumanoid(this.h, dt, this.speed, {
      roll: this.dodgeT > 0 ? 1 - this.dodgeT / DODGE_TIME : -1,
      cast: this.beaming,
    });
    this.h.root.position.copy(this.pos);
    this.h.root.rotation.y = this.yaw;
    this.h.root.visible = this.invuln > 0 && this.dodgeT <= 0 ? Math.floor(FXNOW() * 18) % 2 === 0 : true;
    const c = FREQ_COLORS[this.freq];
    this.dialMat.color.setHex(c);
    this.light.color.setHex(c);
    this.light.intensity = this.beaming ? 26 : 8;
  }

  abilities(dt, inp) {
    const g = this.g;
    if (inp.pressed.low && this.lowCd <= 0 && this.canCast(20)) this.castLow();
    if (inp.pressed.high && this.highCd <= 0 && this.canCast(12)) this.castHigh();
    const want = inp.held.mid && !g.jammed && this.energy > 0.5;
    if (want && !this.beaming) {
      this.beaming = true;
      this.freq = 1;
      g.audio.beam(true);
      g.fx.setBeam(true, this.origin(), { x: Math.sin(this.yaw), z: Math.cos(this.yaw) });
    }
    if (!want && this.beaming) this.stopBeam();
    if (this.beaming) {
      this.energy = Math.max(0, this.energy - 8 * dt);
      const t = g.nearestForgotten(this.pos, 13);
      if (t) this.yaw += angleDiff(Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z), this.yaw) * Math.min(1, dt * 12);
      g.applyMid(dt, this);
    }
  }
}

let _fx = null;
export function bindFxTime(fx) {
  _fx = fx;
}
function FXNOW() {
  return _fx ? _fx.time.value : performance.now() / 1000;
}
