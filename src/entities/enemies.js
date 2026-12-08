import * as THREE from 'three';
import { FX } from '../gfx/renderer.js';
import { createRig } from './rig.js';
import { resolveCircle, angleDiff, segmentHit } from '../systems/collision.js';
import { makePaleMaterial, makeStaticMaterial, makeConeMaterial } from '../gfx/materials.js';

class Enemy {
  constructor(game, x, z) {
    this.g = game;
    this.pos = new THREE.Vector3(x, 0, z);
    this.home = new THREE.Vector3(x, 0, z);
    this.yaw = Math.random() * 6.28;
    this.alive = true;
    this.targetable = true;
    this.radius = 0.5;
    this.centerY = 1.2;
    this.kind = 'enemy';
    this.root = null;
  }

  dist(p) {
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
  }

  faceTo(x, z, dt, rate = 8) {
    this.yaw += angleDiff(Math.atan2(x - this.pos.x, z - this.pos.z), this.yaw) * Math.min(1, dt * rate);
  }

  moveToward(x, z, speed, dt) {
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return d;
    const s = Math.min(speed * dt, d);
    this.pos.x += (dx / d) * s;
    this.pos.z += (dz / d) * s;
    resolveCircle(this.pos, this.radius, this.g.colliders);
    return d;
  }

  knock(dist, from) {
    const dx = this.pos.x - from.x;
    const dz = this.pos.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    this.pos.x += (dx / d) * dist;
    this.pos.z += (dz / d) * dist;
    resolveCircle(this.pos, this.radius, this.g.colliders);
  }

  beam() {}

  reset() {}

  remove() {
    this.alive = false;
    this.targetable = false;
    if (this.root) this.g.gfx.scene.remove(this.root);
  }
}

export class Forgotten extends Enemy {
  constructor(game, x, z, o = {}) {
    super(game, x, z);
    this.kind = 'forgotten';
    this.mat = makePaleMaterial();
    this.rig = createRig('xbot', { material: this.mat });
    this.root = this.rig.root;
    this.root.scale.setScalar(o.scale ?? 1);
    this.root.position.copy(this.pos);
    game.gfx.scene.add(this.root);
    this.name = o.name || 'Забытый';
    this.line = o.line || '...';
    this.tag = o.tag;
    this.passive = !!o.passive;
    this.speedMul = o.speed ?? 1;
    this.state = 'wander';
    this.memory = 0;
    this.dissolve = 0;
    this.waitT = Math.random() * 3;
    this.target = this.home.clone();
    this.lastHeard = new THREE.Vector3();
    this.attackCd = 0;
    this.stunT = 0;
    this.windT = 0;
    this.saveT = 0;
    this.lostT = 0;
    this.beamed = false;
    this.spoke = false;
  }

  get u() {
    return this.mat.userData.u;
  }

  reset() {
    if (this.state === 'saved') return;
    this.pos.copy(this.home);
    this.state = 'wander';
    this.memory = 0;
    this.stunT = 0;
    this.windT = 0;
  }

  onLow(pl) {
    if (this.state === 'saved' || this.state === 'dying') return;
    this.state = 'stunned';
    this.stunT = 2.8;
    this.windT = 0;
    this.knock(3.5, pl.pos);
  }

  onHigh() {
    if (this.state === 'saved' || this.state === 'dying') return;
    this.dissolve += 0.5;
    this.state = 'dying';
    this.u.uDissolve.value = Math.min(0.8, this.dissolve * 0.6);
    this.g.audio.dissolve();
    if (this.dissolve >= 1) {
      this.g.fx.burst({ x: this.pos.x, y: 1.2, z: this.pos.z }, 46, 0xffffff, 6, 0.45, 0.9, 0.5);
      this.g.stats.erased++;
      this.g.onErased(this);
      this.remove();
    }
  }

  beam(dt) {
    if (this.state === 'saved' || this.state === 'dying') return;
    this.beamed = true;
    if (this.state !== 'remembering') {
      this.state = 'remembering';
      this.lostT = 0;
      this.g.onRememberStart(this);
    }
    this.memory += dt / 2.4;
    if (Math.random() < 0.6) {
      const a = Math.random() * 6.28;
      this.g.fx.spawn(
        this.pos.x + Math.cos(a) * 0.6, 0.3 + Math.random() * 1.6, this.pos.z + Math.sin(a) * 0.6,
        -Math.cos(a) * 0.6, 1.2, -Math.sin(a) * 0.6,
        0.4, 0.95, 1.0, 0.22, 0.6
      );
    }
    if (this.memory >= 1) this.save();
  }

  save() {
    this.state = 'saved';
    this.saveT = 0;
    this.targetable = false;
    this.g.stats.saved++;
    this.g.audio.save();
    this.g.fx.burst({ x: this.pos.x, y: 1.3, z: this.pos.z }, 40, 0xffd9a0, 5, 0.4, 1.0, 0.6);
    this.g.player.energy = Math.min(this.g.player.maxEnergy, this.g.player.energy + 15);
    this.g.onSaved(this);
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    const d = this.dist(p.pos);
    this.attackCd -= dt;
    switch (this.state) {
      case 'wander': {
        this.waitT -= dt;
        if (this.waitT <= 0) {
          const a = Math.random() * 6.28;
          const r = Math.random() * 4;
          this.target.set(this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r);
          this.waitT = 2 + Math.random() * 4;
        }
        const dd = this.moveToward(this.target.x, this.target.z, 1.0, dt);
        if (dd > 0.3) this.faceTo(this.target.x, this.target.z, dt, 3);
        if (!this.passive && !p.dead && d < p.noise) {
          this.state = 'chase';
          this.lastHeard.copy(p.pos);
          g.onHeard(this);
        }
        break;
      }
      case 'chase': {
        if (d < p.noise + 1.5) this.lastHeard.copy(p.pos);
        this.faceTo(this.lastHeard.x, this.lastHeard.z, dt, 6);
        const dd = this.moveToward(this.lastHeard.x, this.lastHeard.z, 3.5 * this.speedMul, dt);
        if (d < 1.5 && this.attackCd <= 0) {
          this.state = 'wind';
          this.windT = 0.5;
        } else if (dd < 0.4 && d > p.noise + 1.5) {
          this.state = 'search';
          this.waitT = 2.5;
        }
        break;
      }
      case 'wind': {
        this.faceTo(p.pos.x, p.pos.z, dt, 10);
        this.windT -= dt;
        if (this.windT <= 0) {
          if (d < 2.0) p.hurt(12, this.pos);
          this.state = 'chase';
          this.attackCd = 1.3;
        }
        break;
      }
      case 'search': {
        this.waitT -= dt;
        if (d < p.noise) {
          this.state = 'chase';
          this.lastHeard.copy(p.pos);
        } else if (this.waitT <= 0) {
          this.state = 'wander';
        }
        break;
      }
      case 'stunned': {
        this.stunT -= dt;
        if (this.stunT <= 0) this.state = 'wander';
        break;
      }
      case 'remembering': {
        if (this.beamed) {
          this.lostT = 0;
        } else {
          this.lostT += dt;
          if (this.lostT > 0.5) {
            if (this.passive) this.state = 'wander';
            else {
              this.state = 'chase';
              this.lastHeard.copy(p.pos);
            }
          }
        }
        break;
      }
      case 'saved': {
        this.saveT += dt;
        this.u.uMem.value = Math.min(1, this.saveT / 1.2);
        if (this.saveT > 2.2 && !this.spoke) {
          this.spoke = true;
          g.ui.say(this.name, this.line);
        }
        break;
      }
      default:
        break;
    }
    this.beamed = false;
    const sp = this.state === 'chase' ? 3.5 : this.state === 'wander' ? 0.8 : 0;
    this.rig.update(dt, sp, {
      kneel: this.state === 'stunned' || this.state === 'saved' || this.state === 'remembering',
      wind: this.state === 'wind',
      hunch: this.state !== 'saved',
    });
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
}

export class StaticBlob extends Enemy {
  constructor(game, x, z, o = {}) {
    super(game, x, z);
    this.kind = 'static';
    this.scale = o.scale ?? 1;
    this.mat = makeStaticMaterial(game.gfx.scene.fog);
    this.root = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 5), this.mat);
    this.root.scale.setScalar(this.scale);
    this.centerY = 1.3;
    this.radius = 0.6 * this.scale;
    this.root.position.set(x, this.centerY, z);
    game.gfx.scene.add(this.root);
    this.maxHp = o.hp ?? 100;
    this.hp = this.maxHp;
    this.stunT = 0;
    this.cd = 0;
    this.vel = new THREE.Vector3();
    this.hit = 0;
    this.phase = Math.random() * 10;
    this.aggro = o.aggro ?? 18;
    this.speed = o.speed ?? 5.2;
    this.contact = 14;
  }

  reset() {
    this.pos.copy(this.home);
    this.vel.set(0, 0, 0);
    this.hp = this.maxHp;
    this.stunT = 0;
  }

  onLow(pl) {
    this.vel.set(this.pos.x - pl.pos.x, 0, this.pos.z - pl.pos.z).normalize().multiplyScalar(13);
    this.stunT = 1.6;
  }

  onHigh() {
    this.hp -= 36;
    this.hit = 1;
    this.g.audio.hit();
    if (this.hp <= 0) this.die();
  }

  die() {
    this.g.fx.burst({ x: this.pos.x, y: this.centerY, z: this.pos.z }, 44, 0xffffff, 8, 0.5, 0.6);
    this.g.audio.dissolve();
    this.g.stats.statics++;
    this.g.onStaticDead(this);
    this.remove();
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    const d = this.dist(p.pos);
    const t = FX.time.value;
    this.cd -= dt;
    this.stunT -= dt;
    this.hit = Math.max(0, this.hit - dt * 5);
    this.mat.uniforms.uHit.value = this.hit;
    if (this.stunT <= 0 && !p.dead && d < this.aggro) {
      const a = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z) + Math.sin(t * 2 + this.phase) * 0.5;
      this.vel.x += (Math.sin(a) * this.speed - this.vel.x) * Math.min(1, dt * 2.5);
      this.vel.z += (Math.cos(a) * this.speed - this.vel.z) * Math.min(1, dt * 2.5);
      if (d < this.radius + 0.8 && this.cd <= 0) {
        if (p.hurt(this.contact, this.pos)) this.cd = 0.9;
        this.vel.multiplyScalar(-1.2);
      }
    } else {
      this.vel.multiplyScalar(Math.max(0, 1 - dt * 3));
    }
    this.pos.x = Math.max(-96, Math.min(96, this.pos.x + this.vel.x * dt));
    this.pos.z = Math.max(-96, Math.min(111, this.pos.z + this.vel.z * dt));
    this.root.position.set(this.pos.x, this.centerY + Math.sin(t * 1.7 + this.phase) * 0.25, this.pos.z);
  }
}

export class Howl extends StaticBlob {
  constructor(game, x, z) {
    super(game, x, z, { scale: 2.3, hp: 720, speed: 3.3, aggro: 80 });
    this.kind = 'boss';
    this.name = 'ГУЛ';
    this.centerY = 2.3;
    this.radius = 1.4;
    this.spawned = 0;
    this.blastT = 4;
    this.blast = 0;
    this.contact = 20;
  }

  reset() {
    this.vel.set(0, 0, 0);
    this.stunT = 0;
    this.blast = 0;
  }

  spawnMinions() {
    const g = this.g;
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * 6.28;
      g.spawnEnemy(new StaticBlob(g, this.pos.x + Math.cos(a) * 4, this.pos.z + Math.sin(a) * 4, { aggro: 60 }));
    }
    g.audio.alarm();
    g.shake(0.5);
  }

  update(dt) {
    super.update(dt);
    const g = this.g;
    const p = g.player;
    this.blastT -= dt;
    if (this.blast > 0) {
      this.blast -= dt;
      if (this.blast <= 0) {
        g.fx.ring(this.pos, 10, 0.5, 0xffffff);
        g.fx.burst({ x: this.pos.x, y: 1.5, z: this.pos.z }, 60, 0xffffff, 12, 0.6, 0.7);
        g.audio.explode();
        g.shake(0.9);
        if (this.dist(p.pos) < 10) p.hurt(28, this.pos);
      }
    } else if (this.blastT <= 0 && this.dist(p.pos) < 16) {
      this.blast = 1.15;
      this.blastT = 6.5;
      g.fx.ring(this.pos, 10, 1.15, 0xff2030, 0.1, 0.05);
      g.audio.alarm();
    }
    const k = this.hp / this.maxHp;
    if (this.spawned === 0 && k < 0.66) {
      this.spawned = 1;
      this.spawnMinions();
    }
    if (this.spawned === 1 && k < 0.33) {
      this.spawned = 2;
      this.spawnMinions();
    }
  }
}

export class Guard extends Enemy {
  constructor(game, path) {
    super(game, path[0].x, path[0].z);
    this.kind = 'guard';
    this.path = path;
    this.wp = 1;
    this.radius = 0.45;
    this.rig = createRig('soldier', { tint: 0xc8ccd2, visor: new THREE.Color(3, 0.15, 0.1) });
    this.visorMat = this.rig.visorMat;
    const I = this.rig.info;
    this.lanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.4, 1.4) });
    const lan = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.17, 0.1), this.lanternMat);
    this.rig.attach('RightHand', lan, [I.RightHand.x, I.RightHand.y - 0.1, I.RightHand.z]);
    const cg = new THREE.ConeGeometry(2.6, 11, 20, 1, true);
    cg.translate(0, -5.5, 0);
    cg.rotateX(-Math.PI / 2);
    this.cone = new THREE.Mesh(cg, makeConeMaterial(0xffd9a0, 0.75));
    this.rig.attach('Spine2', this.cone, [I.Spine2.x + 0.25, I.Spine2.y + 0.1, I.Spine2.z + 0.3]);
    this.root = this.rig.root;
    this.root.position.copy(this.pos);
    game.gfx.scene.add(this.root);
    this.state = 'patrol';
    this.susp = 0;
    this.fireCd = 1.5;
    this.stunT = 0;
    this.alarmed = false;
    this.speedNow = 0;
  }

  reset() {
    if (this.state === 'ko') return;
    this.state = 'patrol';
    this.susp = 0;
    this.cone.visible = true;
  }

  onLow() {
    if (this.state === 'ko') return;
    this.state = 'stunned';
    this.stunT = 4.5;
    this.susp = 0;
    this.cone.visible = false;
  }

  ko() {
    this.state = 'ko';
    this.targetable = false;
    this.cone.visible = false;
    this.lanternMat.color.setRGB(0.05, 0.04, 0.03);
    this.visorMat.color.setRGB(0.02, 0.02, 0.02);
    this.g.audio.hit();
    this.g.onGuardKO(this);
  }

  fire() {
    const g = this.g;
    const p = g.player;
    const a = new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.5, 1.3, this.pos.z + Math.cos(this.yaw) * 0.5);
    const b = new THREE.Vector3(p.pos.x, 1.2, p.pos.z);
    g.fx.bolt(a, b, 0xff3030, 0.09, 0.25);
    g.audio.staticBurst(0.4, 0.4);
    if (p.hurt(8, this.pos)) {
      p.energy = Math.max(0, p.energy - 30);
      g.fxStatic = 0.8;
    }
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    const d = this.dist(p.pos);
    g.dynamicInteract = null;
    if (this.state === 'ko') {
      this.rig.update(dt, 0, { kneel: true });
      return;
    }
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const dot = d > 0.001 ? (fx * (p.pos.x - this.pos.x) + fz * (p.pos.z - this.pos.z)) / d : 1;
    if (this.state === 'stunned') {
      this.stunT -= dt;
      if (this.stunT <= 0) {
        this.state = 'patrol';
        this.cone.visible = true;
      } else if (d < 2.2) {
        g.dynamicInteract = { pos: this.pos, r: 2.4, label: 'Вырубить сторожа', on: () => this.ko() };
      }
    } else {
      let seen = false;
      if (!p.dead && d < 13 && dot > 0.86) seen = segmentHit(this.pos.x, this.pos.z, p.pos.x, p.pos.z, g.colliders, 1.5) >= 1;
      if (!p.dead && d < p.noise * 0.75) seen = true;
      if (seen) {
        this.susp += dt * (d < 6 ? 2.2 : 1.2);
        if (this.state !== 'alert' && this.susp >= 1) {
          this.state = 'alert';
          g.onGuardAlert(this);
        }
      } else {
        this.susp = Math.max(0, this.susp - dt * 0.5);
      }
      if (this.state === 'alert') {
        this.faceTo(p.pos.x, p.pos.z, dt, 6);
        this.fireCd -= dt;
        if (this.fireCd <= 0 && d < 17 && segmentHit(this.pos.x, this.pos.z, p.pos.x, p.pos.z, g.colliders, 1.5) >= 1) {
          this.fireCd = 2.0;
          this.fire();
        }
        if (!seen && this.susp <= 0) this.state = 'patrol';
        this.speedNow = 0;
      } else {
        const t = this.path[this.wp];
        this.faceTo(t.x, t.z, dt, 4);
        if (this.moveToward(t.x, t.z, 1.5, dt) < 0.4) this.wp = (this.wp + 1) % this.path.length;
        this.speedNow = 1.5;
        if (this.susp < 0.3 && d < 1.9 && dot < -0.2) {
          g.dynamicInteract = { pos: this.pos, r: 2.2, label: 'Оглушить со спины', on: () => this.ko() };
        }
      }
    }
    this.rig.update(dt, this.speedNow, { kneel: this.state === 'stunned' });
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
}

export class JammerBoss extends Enemy {
  constructor(game, x, z) {
    super(game, x, z);
    this.kind = 'boss';
    this.name = 'ГЛУШИТЕЛЬ';
    this.rig = createRig('soldier', { tint: 0x6a7078, visor: new THREE.Color(4, 0.2, 0.1) });
    const I = this.rig.info;
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.5, metalness: 0.5 });
    const pack = new THREE.Group();
    pack.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.3), mat));
    const a1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 1.4, 5), mat);
    a1.position.set(-0.15, 0.95, 0);
    pack.add(a1);
    const a2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 1.6, 5), mat);
    a2.position.set(0.15, 1.05, 0);
    pack.add(a2);
    this.coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.2, 0.1) });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.coreMat);
    core.position.set(0, 0.1, -0.17);
    pack.add(core);
    this.rig.attach('Spine2', pack, [I.Spine2.x, I.Spine2.y, I.Spine2.z - 0.25]);
    this.root = this.rig.root;
    this.root.scale.setScalar(1.3);
    this.root.position.copy(this.pos);
    game.gfx.scene.add(this.root);
    this.maxHp = 520;
    this.hp = 520;
    this.radius = 0.75;
    this.centerY = 1.4;
    this.pulseT = 3.5;
    this.pulsing = 0;
    this.stunT = 0;
    this.summoned = false;
    this.speedNow = 0;
    this.hit = 0;
  }

  onLow(pl) {
    if (this.stunT > 0.6) return;
    this.stunT = 1.4;
    this.pulsing = 0;
    this.knock(2.2, pl.pos);
  }

  onHigh() {
    this.hp -= 36;
    this.hit = 1;
    this.g.audio.hit();
    if (this.hp <= 0) this.die();
  }

  die() {
    this.g.fx.burst({ x: this.pos.x, y: 1.4, z: this.pos.z }, 70, 0xff5040, 10, 0.6, 0.9);
    this.g.audio.explode();
    this.g.shake(1);
    this.g.onBossDead(this);
    this.remove();
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    const d = this.dist(p.pos);
    this.stunT -= dt;
    this.pulseT -= dt;
    this.hit = Math.max(0, this.hit - dt * 5);
    this.coreMat.color.setRGB(4 * (1 + this.hit), 0.2 + this.hit * 2, 0.1);
    this.speedNow = 0;
    if (this.stunT <= 0 && !p.dead) {
      this.faceTo(p.pos.x, p.pos.z, dt, 4);
      if (d > 5) {
        this.moveToward(p.pos.x, p.pos.z, 2.3, dt);
        this.speedNow = 2.3;
      }
      if (this.pulsing > 0) {
        this.pulsing -= dt;
        if (this.pulsing <= 0) {
          g.fx.ring(this.pos, 9.5, 0.5, 0xff3030);
          g.fx.burst({ x: this.pos.x, y: 1.2, z: this.pos.z }, 50, 0xff5040, 10, 0.5, 0.6);
          g.audio.explode();
          g.shake(0.7);
          if (d < 9.5 && p.hurt(16, this.pos)) p.energy = Math.max(0, p.energy - 45);
        }
      } else if (this.pulseT <= 0 && d < 13) {
        this.pulsing = 1.2;
        this.pulseT = 5.5;
        g.fx.ring(this.pos, 9.5, 1.2, 0xff2030, 0.1, 0.05);
        g.audio.alarm();
      }
      if (!this.summoned && this.hp < this.maxHp * 0.5) {
        this.summoned = true;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * 6.28;
          g.spawnEnemy(new StaticBlob(g, this.pos.x + Math.cos(a) * 3, this.pos.z + Math.sin(a) * 3, { aggro: 60 }));
        }
        g.audio.alarm();
      }
    }
    this.rig.update(dt, this.speedNow, { kneel: this.stunT > 0 });
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
}

export class Double extends Enemy {
  constructor(game, x, z) {
    super(game, x, z);
    this.kind = 'boss';
    this.name = 'ДВОЙНИК';
    this.mat = makePaleMaterial();
    this.rig = createRig('xbot', { material: this.mat });
    const I = this.rig.info;
    const NB = this.rig.boxes.neck;
    const nc = NB.getCenter(new THREE.Vector3());
    const nr = Math.max(NB.max.x - NB.min.x, NB.max.z - NB.min.z) / 2;
    const red = new THREE.MeshStandardMaterial({ color: 0xc62a1e, roughness: 0.6, emissive: 0xc62a1e, emissiveIntensity: 0.5 });
    const scarf = new THREE.Group();
    scarf.add(new THREE.Mesh(new THREE.TorusGeometry(nr + 0.028, 0.036, 8, 16).rotateX(Math.PI / 2), red));
    this.rig.attach('Neck', scarf, [nc.x, I.Neck.y + 0.012, nc.z]);
    this.root = this.rig.root;
    this.root.position.copy(this.pos);
    game.gfx.scene.add(this.root);
    this.maxHp = 460;
    this.hp = 460;
    this.radius = 0.6;
    this.centerY = 1.2;
    this.atkT = 2.5;
    this.atk = null;
    this.atkT2 = 0;
    this.boltDir = 0;
    this.stunT = 0;
    this.strafe = 1;
    this.hit = 0;
    this.speedNow = 0;
    this.said = 0;
  }

  get u() {
    return this.mat.userData.u;
  }

  onLow(pl) {
    this.stunT = 1.2;
    if (this.atk === 'voice') this.g.audio.beam(false);
    this.atk = null;
    this.knock(2.5, pl.pos);
  }

  onHigh() {
    this.hp -= 36;
    this.hit = 1;
    this.g.audio.hit();
    const k = this.hp / this.maxHp;
    if (this.said === 0 && k < 0.66) {
      this.said = 1;
      this.g.ui.say('ДВОЙНИК', 'Ты не справилась. Я — это ты, из ночи, где ты проиграла.');
    }
    if (this.said === 1 && k < 0.33) {
      this.said = 2;
      this.g.ui.say('ДВОЙНИК', 'Он остался в эфире ради тебя. А ты пришла его заменить.');
    }
    if (this.hp <= 0) this.die();
  }

  die() {
    if (this.atk === 'voice') this.g.audio.beam(false);
    this.g.fx.burst({ x: this.pos.x, y: 1.2, z: this.pos.z }, 70, 0xffffff, 9, 0.5, 0.9);
    this.g.audio.dissolve();
    this.g.shake(0.8);
    this.g.onBossDead(this);
    this.remove();
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    const d = this.dist(p.pos);
    this.stunT -= dt;
    this.atkT -= dt;
    this.hit = Math.max(0, this.hit - dt * 5);
    this.u.uMem.value = 0.12 + this.hit * 0.6;
    this.speedNow = 0;
    if (this.stunT > 0 || p.dead) {
      this.rig.update(dt, 0, { kneel: this.stunT > 0 });
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
      return;
    }
    const ang = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    this.faceTo(p.pos.x, p.pos.z, dt, 8);
    if (!this.atk) {
      if (d > 9) {
        this.moveToward(p.pos.x, p.pos.z, 4.2, dt);
        this.speedNow = 4.2;
      } else if (d < 4.5) {
        this.pos.x -= Math.sin(ang) * 3.5 * dt;
        this.pos.z -= Math.cos(ang) * 3.5 * dt;
        resolveCircle(this.pos, this.radius, g.colliders);
        this.speedNow = 3.5;
      } else {
        const a = ang + (Math.PI / 2) * this.strafe;
        this.pos.x += Math.sin(a) * 2.6 * dt;
        this.pos.z += Math.cos(a) * 2.6 * dt;
        resolveCircle(this.pos, this.radius, g.colliders);
        this.speedNow = 2.6;
        if (Math.random() < dt * 0.3) this.strafe = -this.strafe;
      }
      if (this.atkT <= 0) {
        if (d < 5.5) {
          this.atk = 'pulse';
          this.atkT2 = 0.8;
          g.fx.ring(this.pos, 6.5, 0.8, 0xff6ad5, 0.1, 0.05);
          g.audio.alarm();
        } else if (Math.random() < 0.55) {
          this.atk = 'bolt';
          this.atkT2 = 0.7;
          this.boltDir = ang;
        } else {
          this.atk = 'voice';
          this.atkT2 = 2.2;
          g.audio.beam(true);
        }
        this.atkT = 3.2;
      }
    } else {
      this.atkT2 -= dt;
      const o = new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.5, 1.3, this.pos.z + Math.cos(this.yaw) * 0.5);
      if (this.atk === 'bolt') {
        const e = new THREE.Vector3(o.x + Math.sin(this.boltDir) * 16, 1.2, o.z + Math.cos(this.boltDir) * 16);
        if (Math.random() < 0.4) g.fx.bolt(o, e, 0x661020, 0.02, 0.06);
        if (this.atkT2 <= 0) {
          g.fx.bolt(o, e, 0xff6ad5, 0.09, 0.25);
          g.audio.bolt();
          const px = p.pos.x - o.x;
          const pz = p.pos.z - o.z;
          const along = px * Math.sin(this.boltDir) + pz * Math.cos(this.boltDir);
          const side = Math.abs(px * Math.cos(this.boltDir) - pz * Math.sin(this.boltDir));
          if (along > 0 && along < 16 && side < 1.0) p.hurt(18, this.pos);
          this.atk = null;
        }
      } else if (this.atk === 'pulse') {
        if (this.atkT2 <= 0) {
          g.fx.ring(this.pos, 6.5, 0.45, 0xffffff);
          g.audio.pulseLow();
          g.shake(0.5);
          if (d < 6.5) p.hurt(14, this.pos);
          this.atk = null;
        }
      } else if (this.atk === 'voice') {
        if (Math.random() < 0.7) {
          g.fx.spawn(
            this.pos.x + (Math.random() - 0.5), 1.2 + (Math.random() - 0.5) * 0.6, this.pos.z + (Math.random() - 0.5),
            (p.pos.x - this.pos.x) * 1.2, 0, (p.pos.z - this.pos.z) * 1.2,
            1.0, 0.4, 0.9, 0.2, 0.7
          );
        }
        if (this.atkT2 <= 0 || d > 18) {
          if (this.atkT2 <= 0) {
            p.hurt(22, null);
            g.fxStatic = 0.9;
            g.audio.staticBurst(0.6, 0.5);
            g.ui.say('ДВОЙНИК', 'Ты забываешь.');
          }
          g.audio.beam(false);
          this.atk = null;
        }
      }
    }
    this.rig.update(dt, this.speedNow, { cast: this.atk === 'voice' });
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
}

export class Whisper extends Enemy {
  constructor(game, x, z) {
    super(game, x, z);
    this.kind = 'whisper';
    this.mat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true });
    this.body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), this.mat);
    this.body.position.y = 1.2;
    this.body.visible = false;
    this.root = new THREE.Group();
    this.root.add(this.body);
    this.root.position.copy(this.pos);
    game.gfx.scene.add(this.root);
    this.hp = 2;
    this.revealT = 0;
    this.stunT = 0;
    this.cd = 0;
    this.rippleT = 0;
    this.radius = 0.6;
    this.centerY = 1.2;
    this.targetable = false;
  }

  reset() {
    this.pos.copy(this.home);
    this.revealT = 0;
    this.stunT = 0;
  }

  onLow(pl) {
    this.revealT = 4.5;
    this.stunT = 2.5;
    this.knock(4, pl.pos);
    this.g.audio.staticBurst(0.4, 0.3);
  }

  onHigh() {
    this.hp -= 1;
    this.revealT = Math.max(this.revealT, 2);
    this.g.audio.hit();
    if (this.hp <= 0) this.die();
  }

  die() {
    this.g.fx.burst({ x: this.pos.x, y: 1.2, z: this.pos.z }, 30, 0xdfe8ff, 6, 0.4, 0.6);
    this.g.audio.dissolve();
    this.g.stats.statics++;
    this.remove();
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    const d = this.dist(p.pos);
    this.revealT -= dt;
    this.stunT -= dt;
    this.cd -= dt;
    this.targetable = this.revealT > 0;
    this.body.visible = this.revealT > 0;
    this.mat.opacity = Math.min(0.75, this.revealT * 0.6);
    this.body.rotation.y += dt * 3;
    if (this.stunT <= 0 && !p.dead) {
      const sp = d < p.noise + 5 ? 3.3 : 1.1;
      this.moveToward(p.pos.x, p.pos.z, sp, dt);
      this.faceTo(p.pos.x, p.pos.z, dt, 4);
    }
    this.rippleT -= dt;
    if (this.rippleT <= 0 && d < 32) {
      this.rippleT = 1.2;
      g.fx.ring(this.pos, 1.5, 0.9, 0xbfd8ff, 0.08, 0.1);
    }
    if (d < 2.2 && this.cd <= 0 && !p.dead) {
      if (p.hurt(8, this.pos)) {
        p.energy = Math.max(0, p.energy - 15);
        g.fxStatic = 0.7;
        g.audio.staticBurst(0.5, 0.3);
      }
      this.cd = 1.6;
    }
    this.root.position.copy(this.pos);
  }
}

export class Dog {
  constructor(game, x, z) {
    this.g = game;
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = Math.random() * 6.28;
    this.alive = true;
    this.target = null;
    this.speed = 0;
    const g = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.7), fur);
    body.position.y = 0.42;
    g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.3), fur);
    head.position.set(0, 0.62, 0.45);
    g.add(head);
    for (const sx of [-0.09, 0.09]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.05), fur);
      ear.position.set(sx, 0.78, 0.4);
      g.add(ear);
    }
    this.tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.3), fur);
    this.tail.position.set(0, 0.55, -0.45);
    this.tail.rotation.x = 0.6;
    g.add(this.tail);
    for (const [lx, lz] of [[-0.1, 0.25], [0.1, 0.25], [-0.1, -0.25], [0.1, -0.25]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), fur);
      leg.position.set(lx, 0.15, lz);
      g.add(leg);
    }
    g.traverse((m) => {
      if (m.isMesh) m.castShadow = true;
    });
    this.root = g;
    g.position.copy(this.pos);
    g.rotation.y = this.yaw;
    game.gfx.scene.add(g);
  }

  walkTo(x, z, speed = 5) {
    this.target = new THREE.Vector3(x, 0, z);
    this.speed = speed;
  }

  update(dt) {
    if (!this.alive) return;
    if (this.target) {
      const dx = this.target.x - this.pos.x;
      const dz = this.target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.5) {
        this.alive = false;
        return;
      }
      const s = Math.min(this.speed * dt, d);
      this.pos.x += (dx / d) * s;
      this.pos.z += (dz / d) * s;
      this.yaw = Math.atan2(dx, dz);
    }
    this.tail.rotation.y = Math.sin(performance.now() * 0.012) * 0.6;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
}

export class Npc {
  constructor(game, x, z, o = {}) {
    this.g = game;
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = o.yaw ?? 0;
    this.name = o.name || '';
    this.rig = createRig(o.model || 'xbot', { tint: o.tint ?? 0x8a6f5a });
    const I = this.rig.info;
    const HB = this.rig.boxes.head;
    const hc = HB.getCenter(new THREE.Vector3());
    const hs = HB.getSize(new THREE.Vector3());
    const hy = (v) => v - I.Head.y;
    const hz = (v) => v - I.Head.z;
    if (o.hardhat) {
      const mat = new THREE.MeshStandardMaterial({ color: o.hardhat, roughness: 0.5 });
      const r = Math.max(hs.x, hs.z) / 2 + 0.022;
      const y0 = hc.y + (HB.max.y - hc.y) * 0.3;
      const hat = new THREE.Group();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mat);
      dome.position.set(0, hy(y0), hz(hc.z));
      hat.add(dome);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.012, 16), mat);
      brim.position.set(0, hy(y0), hz(hc.z));
      hat.add(brim);
      const peak = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.08), mat);
      peak.position.set(0, hy(y0), hz(hc.z) + r + 0.02);
      hat.add(peak);
      this.rig.attach('Head', hat, [I.Head.x, I.Head.y, I.Head.z]);
    }
    if (o.bun) {
      const mat = new THREE.MeshStandardMaterial({ color: o.hair ?? 0x8d8d90, roughness: 0.9 });
      const hair = new THREE.Group();
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), mat);
      cap.scale.set(hs.x / 2 + 0.01, HB.max.y - hc.y + 0.012, hs.z / 2 + 0.01);
      cap.rotation.x = -0.3;
      cap.position.set(0, hy(hc.y), hz(hc.z) - 0.004);
      hair.add(cap);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat);
      bun.position.set(0, hy(HB.max.y) - 0.03, hz(HB.min.z) - 0.02);
      hair.add(bun);
      this.rig.attach('Head', hair, [I.Head.x, I.Head.y, I.Head.z]);
    }
    if (o.glasses) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.4 });
      const gl = new THREE.Group();
      for (const s of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 6, 14), mat);
        ring.position.set(s * 0.036, hy(hc.y + 0.012), hz(HB.max.z) + 0.006);
        gl.add(ring);
      }
      this.rig.attach('Head', gl, [I.Head.x, I.Head.y, I.Head.z]);
    }
    this.root = this.rig.root;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    game.gfx.scene.add(this.root);
    this.alive = true;
    this.target = null;
    this.speed = 0;
    this.speedNow = 0;
    this.kneel = !!o.kneel;
  }

  walkTo(x, z, speed = 3.5) {
    this.target = new THREE.Vector3(x, 0, z);
    this.speed = speed;
  }

  update(dt) {
    if (!this.alive) return;
    if (this.target) {
      const dx = this.target.x - this.pos.x;
      const dz = this.target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) {
        this.alive = false;
        this.g.gfx.scene.remove(this.root);
        return;
      }
      const s = Math.min(this.speed * dt, d);
      this.pos.x += (dx / d) * s;
      this.pos.z += (dz / d) * s;
      this.yaw = Math.atan2(dx, dz);
      this.speedNow = this.speed;
    } else {
      this.speedNow = 0;
      const p = this.g.player;
      if (p.pos.distanceTo(this.pos) < 6) {
        this.yaw += angleDiff(Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z), this.yaw) * Math.min(1, dt * 3);
      }
    }
    this.rig.update(dt, this.speedNow, { kneel: this.kneel });
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
}
