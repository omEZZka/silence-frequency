import * as THREE from 'three';
import { Gfx, FX } from './gfx/renderer.js';
import { Sky } from './gfx/sky.js';
import { buildCity } from './world/city.js';
import { Fx } from './world/fx.js';
import { Input } from './systems/input.js';
import { AudioSys } from './systems/audio.js';
import { UI } from './ui/ui.js';
import { Player, bindFxTime } from './entities/player.js';
import { StaticBlob } from './entities/enemies.js';
import { Story } from './systems/quests.js';
import { camClip, segmentHit } from './systems/collision.js';
import { initNetLog } from './systems/netlog.js';
import { Bot } from './systems/bot.js';
import { loadModels } from './entities/rig.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const ENDINGS = {
  sacrifice: {
    title: 'ЖЕРТВА',
    text: 'Ты осталась в эфире вместо брата. Город живёт. Даниил вернулся домой, и никто не помнит, кто ведёт ночной эфир на 104 и 7. Марта находит кассету с твоим голосом и плачет, не зная почему.',
  },
  truth: {
    title: 'ПРАВДА',
    text: 'Передатчик выключен. Белые пятна гаснут, а вместе с ними гаснет и город — из памяти мира, из карт, из чужих разговоров. Но автобусы уходят вовремя, и на последнем — вы все, кто вспомнил друг друга.',
  },
  memory: {
    title: 'ПАМЯТЬ',
    text: 'Двенадцать тысяч человек одновременно называют его имя. «Даниил». Вторая частота вздрагивает и гаснет. Он выходит из маяка — худой, взрослый, живой. Город помнит всё. Эфир молчит: больше никого не нужно держать.',
  },
  third: {
    title: 'ТРЕТЬЯ ЧАСТОТА',
    text: 'Ты называешь частоту, с которой всё началось в 1994-м: 7 и 3. Передатчик отвечает. В эфир возвращается первый ведущий — тот, кто запустил «Зеркало» и сам стал его первой жертвой. Он отключает установку. Город остаётся. Даниил, первый ведущий и ты выходят из эфира живыми.',
  },
  noise: {
    title: 'БЕЛЫЙ ШУМ',
    text: 'Ты растворила слишком многих. Город не вспомнил ни брата, ни тебя. Белые пятна смыкаются над станцией, и последнее, что звучит в эфире, — ровный белый шум.',
  },
};

function showError(msg) {
  let d = document.getElementById('err');
  if (!d) {
    d = document.createElement('div');
    d.id = 'err';
    document.body.appendChild(d);
  }
  d.textContent = 'ERR: ' + msg;
}
window.addEventListener('unhandledrejection', (e) => showError(e.reason && e.reason.stack ? e.reason.stack : String(e.reason)));

class Game {
  constructor() {
    this.flags = window.__HASH || location.hash;
    this.dbg = this.flags.includes('netlog') ? initNetLog() : () => {};
    this.canvas = document.getElementById('c');
    this.gfx = new Gfx(this.canvas);
    const scene = this.gfx.scene;
    this.sky = new Sky(scene);
    this.gfx.moon = this.sky.moon;
    this.gfx.setQuality(this.gfx.q);
    this.city = buildCity(scene, this.sky);
    this.colliders = this.city.colliders;
    this.makeEnv();
    this.fx = new Fx(this.gfx);
    bindFxTime(FX);
    this.fx.setFires(this.city.fires);
    this.fx.voidPts.position.set(this.city.VP.x, 0, this.city.VP.z);
    this.fx.voidPts.visible = true;
    this.audio = new AudioSys();
    this.ui = new UI();
    this.input = new Input(this.canvas, this.ui.e.stick, this.ui.e.stick.querySelector('i'));
    if (this.flags.includes('noenv')) this.gfx.scene.environment = null;
    if (this.flags.includes('nobloom')) this.gfx.bloom.enabled = false;
    if (this.flags.includes('nofinal')) this.gfx.final.enabled = false;
    if (this.flags.includes('nomenu')) this.ui.show('menu', false);
    for (let q = 0; q < 3; q++) {
      if (this.flags.includes('q' + q)) {
        this.gfx.auto = false;
        this.gfx.setQuality(q);
      }
    }
    this.fx.setScale();
    this.cam = { yaw: 0, pitch: 0.42, dist: 9, cur: 9, shake: 0 };
    this._f = { x: 0, z: -1 };
    this.focus = new THREE.Vector3(-20, 0, -60);
    this.enemies = [];
    this.npcs = [];
    this.interactables = [];
    this.breakables = [];
    this.markers = [];
    this.waiters = [];
    this.side = [];
    this.dogs = [];
    this.stats = { saved: 0, erased: 0, statics: 0, radios: 0, anchors: 0, deaths: 0, time: 0, trust: 50 };
    this.state = 'menu';
    this.locked = true;
    this.god = false;
    this.jammed = false;
    this.night = 1;
    this.mirror = false;
    this.silence = false;
    this.saved = null;
    this.fromWhite = false;
    this.fxDamage = 0;
    this.fxStatic = 0;
    this.fxGlitch = 0;
    this.dynamicInteracts = [];
    this.currentInteract = null;
    this.tapInteract = false;
    this.checkpoint = null;
    this.t = 0;
    this.fast = this.flags.includes('fast') ? 5 : 1;
    this.player = new Player(this);
    this.story = new Story(this);
    if (this.flags.includes('bot')) this.bot = new Bot(this);
    this.bindUi();
    this.sky.onThunder = (d) => this.audio.thunder(d);
    this.gfx.onDrop = (n) => this.ui.toast('Графика снижена: ' + n);
    window.addEventListener('resize', () => this.fx.setScale());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'play') this.togglePause();
    });
    FX.fade.value = 0;
    FX.white.value = 0;
    this.last = performance.now();
    requestAnimationFrame((n) => this.frame(n));
    this.saved = this.loadSave();
    if (this.saved) this.ui.menuContinue('ПРОДОЛЖИТЬ · ' + (this.saved.night === 0 ? 'ПРОЛОГ' : 'НОЧЬ ' + this.saved.night));
    if (this.flags.includes('autostart')) {
      this.god = this.flags.includes('god');
      const m = this.flags.match(/night(\d)/);
      this.start(m ? +m[1] : 0);
    }
  }

  makeEnv() {
    const pm = new THREE.PMREMGenerator(this.gfx.renderer);
    const envScene = new THREE.Scene();
    if (!this.flags.includes('envempty')) envScene.add(this.sky.dome.clone());
    const rt = pm.fromScene(envScene, 0, 1, 1300);
    this.gfx.scene.environment = rt.texture;
    this.gfx.scene.environmentIntensity = 0.7;
    pm.dispose();
    if (this.flags.includes('envprobe')) this.probeEnv(rt);
  }

  probeEnv(rt) {
    const r = this.gfx.renderer;
    const half = rt.texture.type === THREE.HalfFloatType;
    const w = rt.width;
    const h = rt.height;
    const out = [];
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.75], [0.1, 0.9], [0.5, 0.1], [0.9, 0.5]]) {
      const buf = half ? new Uint16Array(4) : new Float32Array(4);
      const x = Math.floor(fx * w);
      const y = Math.floor(fy * h);
      try {
        r.readRenderTargetPixels(rt, x, y, 1, 1, buf);
        out.push(`${x},${y}: ${half ? [...buf].map((v) => THREE.DataUtils.fromHalfFloat(v).toFixed(3)).join(' ') : [...buf].map((v) => v.toFixed(3)).join(' ')}`);
      } catch (e) {
        out.push('ERR ' + e.message);
      }
    }
    this.dbg('ENVPROBE', ['type=' + rt.texture.type + ' size=' + w + 'x' + h + ' | ' + out.join(' | ')]);
  }

  bindUi() {
    const $ = (id) => document.getElementById(id);
    const sb = $('btn-start');
    sb.disabled = false;
    sb.textContent = 'НАЧАТЬ';
    sb.addEventListener('click', () => {
      try {
        localStorage.removeItem('ct_save');
      } catch (e) {
        /* ignore */
      }
      this.start(0);
    });
    $('btn-continue').addEventListener('click', () => this.start(this.saved.night, this.saved));
    $('btn-map').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.openMap();
    });
    $('btn-map-close').addEventListener('click', () => this.closeMap());
    $('btn-pause').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.togglePause();
    });
    $('btn-resume').addEventListener('click', () => this.togglePause());
    $('btn-restart').addEventListener('click', () => location.reload());
    document.querySelectorAll('.qsel button').forEach((b) =>
      b.addEventListener('click', () => {
        const q = +b.dataset.q;
        this.gfx.auto = false;
        this.gfx.setQuality(q);
        this.fx.setScale();
        document.querySelectorAll('.qsel button').forEach((x) => x.classList.toggle('on', +x.dataset.q === q));
      })
    );
    this.input.bindButton($('a-low'), 'low', false);
    this.input.bindButton($('a-mid'), 'mid', true);
    this.input.bindButton($('a-high'), 'high', false);
    this.input.bindButton($('a-dodge'), 'dodge', false);
    this.ui.onPrompt = () => {
      this.tapInteract = true;
    };
    this.ui.onTick = () => this.audio.tick();
  }

  loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem('ct_save'));
      return s && s.night ? s : null;
    } catch (e) {
      return null;
    }
  }

  saveGame() {
    try {
      localStorage.setItem(
        'ct_save',
        JSON.stringify({
          night: this.night,
          stats: this.stats,
          items: this.story.items.map((a) => a.taken),
          tapes: this.story.tapes,
          cassette: this.story.cassette,
          radios: this.city.radios.map((r) => r.active),
        })
      );
    } catch (e) {
      /* ignore */
    }
  }

  start(n = 1, save = null) {
    if (this.state !== 'menu') return;
    this.audio.start();
    this.audio.click();
    this.ui.show('menu', false);
    this.ui.show('hud', true);
    this.state = 'play';
    if (save) {
      Object.assign(this.stats, save.stats);
      this.story.pending = save;
    }
    this.beginNight(n);
  }

  beginNight(n) {
    this.clearWorld();
    this.night = n;
    this.city.setNight(n, false);
    const p = this.player;
    p.pos.copy(n === 0 ? this.city.points.busStop : this.city.points.spawn);
    p.yaw = n === 0 ? Math.PI / 2 : Math.PI;
    p.vel.set(0, 0, 0);
    p.hp = p.maxHp;
    p.energy = p.maxEnergy;
    p.dead = false;
    p.invuln = 0;
    p.stopBeam();
    this.cam.yaw = n === 0 ? -Math.PI / 2 : 0;
    this.cam.pitch = 0.42;
    this.locked = true;
    this.fxDamage = 0;
    this.fxStatic = 0;
    this.fxGlitch = 0;
    if (this.fromWhite) {
      FX.white.value = 1;
      this.tween((v) => {
        FX.white.value = v;
      }, 1, 0, 1.8);
    } else {
      FX.white.value = 0;
    }
    this.fromWhite = false;
    this.sky.fog.density = [0.0085, 0.0095, 0.011, 0.0125, 0.0115][n] || 0.0095;
    FX.aurora.value = [0.25, 0.3, 0, 0.8, 1][n] || 0.3;
    FX.tint.value.set(...([[1, 1, 1], [1, 1, 1], [1, 1, 1], [0.92, 0.98, 1.08], [1.08, 0.95, 0.92]][n] || [1, 1, 1]));
    this.fx.rainMat.uniforms.uOpacity.value = [0.3, 0.32, 0.36, 0.22, 0.42][n] || 0.32;
    FX.fade.value = 1;
    this.tween((v) => {
      FX.fade.value = v;
    }, 1, 0, 2.5);
    this.story.begin(n);
    this.saveGame();
    this.story.run().catch((e) => showError(e.stack || e));
  }

  addSide(title) {
    if (!this.side.some((q) => q.title === title)) this.side.push({ title, done: false });
  }

  doneSide(title) {
    const q = this.side.find((x) => x.title === title);
    if (q) q.done = true;
  }

  addDog(d) {
    this.dogs.push(d);
    return d;
  }

  openMap() {
    if (this.state !== 'play') return;
    this.state = 'map';
    this.audio.beam(false);
    this.ui.drawMap(this);
    this.ui.show('map', true);
  }

  closeMap() {
    if (this.state !== 'map') return;
    this.ui.show('map', false);
    this.state = 'play';
    this.last = performance.now();
  }

  async ride(stop) {
    this.locked = true;
    await this.tween((v) => {
      FX.fade.value = v;
    }, 0, 1, 0.6);
    this.player.pos.copy(stop.pos);
    this.player.vel.set(0, 0, 0);
    this.ui.caption('ТРАМВАЙ', 'едем: ' + stop.name, 1600);
    await this.tween((v) => {
      FX.fade.value = v;
    }, 1, 0, 0.8);
    this.locked = false;
  }

  clearWorld() {
    for (const e of this.enemies) if (e.root) this.gfx.scene.remove(e.root);
    for (const n of this.npcs) if (n.root) this.gfx.scene.remove(n.root);
    for (const d of this.dogs) if (d.root) this.gfx.scene.remove(d.root);
    this.dogs = [];
    this.side = [];
    this.enemies = [];
    this.npcs = [];
    this.interactables = [];
    this.breakables = [];
    this.markers = [];
    this.waiters = [];
    this.dynamicInteracts = [];
    this.currentInteract = null;
    this.setMirror(false);
    this.setSilence(false);
    this.fx.setBeam(false);
    this.audio.beam(false);
    this.ui.hideBoss();
    this.ui.timer('');
    this.ui.show('onair', false);
    const d = this.city.warehouseDoor;
    const WH = this.city.WH;
    d.broken = false;
    d.collider.off = false;
    d.mesh.visible = true;
    d.mesh.position.set(WH.x - WH.w / 2, 2.5, WH.z);
    d.mesh.rotation.set(0, 0, 0);
    for (const j of this.city.jammers) {
      j.active = true;
      j.hits = 0;
      j.mesh.visible = true;
      j.ring.visible = true;
      j.field.visible = true;
    }
  }

  setMirror(on) {
    this.mirror = on;
    this.city.setNight(this.night, on);
  }

  setSilence(on) {
    this.silence = on;
    if (!on) for (const e of this.enemies) if (e.root) e.root.visible = true;
  }

  resetJammer(j) {
    j.active = true;
    j.hits = 0;
    j.mesh.visible = true;
    j.ring.visible = true;
    j.field.visible = true;
  }

  statsRows() {
    const s = this.stats;
    return [
      ['Время', `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`],
      ['Спасено Забытых', s.saved],
      ['Растворено', s.erased],
      ['Разбито помех', s.statics],
      ['Приёмников', `${s.radios}/4`],
      ['Якорей памяти', `${s.anchors}/5`],
      ['Доверие города', `${s.trust}%`],
      ['Перезаписей', s.deaths],
    ];
  }

  nightEnd(n, text) {
    this.dbg('NIGHTEND', [String(n), JSON.stringify(this.stats)]);
    this.state = 'nightend';
    this.locked = true;
    this.audio.beam(false);
    this.ui.end(n === 0 ? 'ПРОЛОГ ОКОНЧЕН' : `НОЧЬ ${n} ОКОНЧЕНА`, text, this.statsRows(), n < 5 ? 'СЛЕДУЮЩАЯ НОЧЬ' : null, () => this.nextNight());
  }

  nextNight() {
    this.ui.show('end', false);
    this.state = 'play';
    this.fromWhite = true;
    this.beginNight(this.night + 1);
  }

  finish(key) {
    const E = ENDINGS[key] || ENDINGS.sacrifice;
    this.dbg('END', [key, JSON.stringify(this.stats)]);
    this.state = 'end';
    this.locked = true;
    this.ui.show('hud', false);
    this.audio.beam(false);
    try {
      localStorage.removeItem('ct_save');
    } catch (e) {
      /* ignore */
    }
    this.ui.end(E.title, E.text, this.statsRows(), null);
  }

  end() {
    this.finish('sacrifice');
  }

  togglePause() {
    if (this.state === 'play') {
      this.state = 'pause';
      this.ui.show('pause', true);
      this.audio.beam(false);
    } else if (this.state === 'pause') {
      this.state = 'play';
      this.ui.show('pause', false);
      this.last = performance.now();
    }
  }

  end() {
    const s = this.stats;
    this.dbg('END', [JSON.stringify(s)]);
    this.state = 'end';
    this.locked = true;
    this.ui.show('hud', false);
    this.audio.beam(false);
    this.ui.end('НОЧЬ ПЕРВАЯ', 'Кассета у тебя. Завтра в полночь — маяк.', [
      ['Время', `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`],
      ['Спасено Забытых', s.saved],
      ['Растворено', s.erased],
      ['Разбито помех', s.statics],
      ['Приёмников', `${s.radios}/4`],
      ['Якорей памяти', `${s.anchors}/4`],
      ['Перезаписей', s.deaths],
    ]);
  }

  wait(sec) {
    let t = 0;
    return new Promise((res) =>
      this.waiters.push((dt) => {
        t += dt;
        if (t >= sec) {
          res();
          return true;
        }
        return false;
      })
    );
  }

  until(fn) {
    return new Promise((res) =>
      this.waiters.push(() => {
        if (fn()) {
          res();
          return true;
        }
        return false;
      })
    );
  }

  tween(setter, from, to, sec) {
    let t = 0;
    return new Promise((res) =>
      this.waiters.push((dt) => {
        t = Math.min(1, t + dt / sec);
        setter(from + (to - from) * t);
        if (t >= 1) {
          res();
          return true;
        }
        return false;
      })
    );
  }

  caption(title, sub) {
    return this.ui.caption(title, sub);
  }

  dialogue(lines) {
    return this.ui.dialogue(lines);
  }

  spawnEnemy(e) {
    this.enemies.push(e);
    return e;
  }

  addNpc(n) {
    this.npcs.push(n);
    return n;
  }

  addInteract(it) {
    this.interactables.push(it);
  }

  addMarker(m) {
    this.markers.push(m);
  }

  quest(title, text, pos) {
    this.ui.quest(title, text);
    this.markers = this.markers.filter((m) => m.optional);
    if (pos) this.markers.unshift({ pos, label: '' });
  }

  shake(a) {
    this.cam.shake = Math.max(this.cam.shake, a);
  }

  camForward() {
    this._f.x = -Math.sin(this.cam.yaw);
    this._f.z = -Math.cos(this.cam.yaw);
    return this._f;
  }

  aim(maxDist, maxAngle) {
    const p = this.player;
    const f = this._f;
    let best = null;
    let bs = 1e9;
    let bd = 0;
    for (const e of this.enemies) {
      if (!e.targetable) continue;
      const dx = e.pos.x - p.pos.x;
      const dz = e.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > maxDist || d < 0.01) continue;
      const ang = Math.acos(clamp((dx * f.x + dz * f.z) / d, -1, 1));
      if (ang > maxAngle) continue;
      const score = ang + d * 0.02;
      if (score < bs) {
        bs = score;
        best = e;
        bd = d;
      }
    }
    if (best) return { x: (best.pos.x - p.pos.x) / bd, z: (best.pos.z - p.pos.z) / bd, dist: bd, target: best };
    const wall = segmentHit(p.pos.x, p.pos.z, p.pos.x + f.x * maxDist, p.pos.z + f.z * maxDist, this.colliders, 1.3);
    return { x: f.x, z: f.z, dist: maxDist * wall, target: null };
  }

  nearestForgotten(pos, r) {
    let best = null;
    let bd = r;
    for (const e of this.enemies) {
      if (e.kind !== 'forgotten' || !e.targetable) continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  applyMid(dt, p) {
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const o = p.origin();
    this.fx.setBeam(true, o, { x: fx, z: fz });
    for (const e of this.enemies) {
      if (e.kind !== 'forgotten' && e.kind !== 'guard') continue;
      const dx = e.pos.x - p.pos.x;
      const dz = e.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > (p.beamRange || 13)) continue;
      if (d < 2.5 || (dx * fx + dz * fz) / d > 0.78) e.beam(dt);
    }
    for (const a of this.story.items) {
      if (!a.taken && Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) < 15) a.reveal = 1.5;
    }
    for (let i = 0; i < 2; i++) {
      const t = Math.random() * (p.beamRange || 13);
      const s = (Math.random() - 0.5) * t * 0.35;
      this.fx.spawn(o.x + fx * t - fz * s, 1.2 + (Math.random() - 0.5) * t * 0.25, o.z + fz * t + fx * s, fx * 5, 0, fz * 5, 0.35, 0.95, 1.0, 0.16, 0.35);
    }
  }

  onSaved(e) {
    this.stats.trust = Math.min(100, this.stats.trust + 5);
    this.story.onSaved(e);
  }

  onErased() {
    this.stats.trust = Math.max(0, this.stats.trust - 8);
  }

  onBossDead(e) {
    this.story.onBossDead(e);
  }

  onStaticDead() {}

  onHeard() {}

  onRememberStart() {}

  onGuardAlert(g) {
    if (g.alarmed) return;
    g.alarmed = true;
    this.audio.alarm();
    this.ui.toast('Сторож поднял тревогу');
    this.spawnEnemy(new StaticBlob(this, g.pos.x + 2, g.pos.z + 2, { aggro: 40 }));
    this.spawnEnemy(new StaticBlob(this, g.pos.x - 2, g.pos.z + 2, { aggro: 40 }));
  }

  onGuardKO() {
    this.ui.toast('Сторож вырублен');
  }

  async onPlayerDeath() {
    this.stats.deaths++;
    this.locked = true;
    this.audio.staticBurst(1.4, 0.5);
    await this.tween((v) => {
      FX.fade.value = v;
    }, 0, 1, 1.2);
    await this.caption('ПЕРЕЗАПИСЬ', 'Город забыл тебя. Эфир помнит.');
    this.respawn();
    await this.tween((v) => {
      FX.fade.value = v;
    }, 1, 0, 1.0);
    this.locked = false;
  }

  respawn() {
    const p = this.player;
    p.pos.copy(this.checkpoint || this.city.points.spawn);
    p.hp = p.maxHp;
    p.energy = p.maxEnergy;
    p.dead = false;
    p.invuln = 2;
    p.vel.set(0, 0, 0);
    p.stopBeam();
    for (const e of this.enemies) e.reset();
  }

  combatLevel() {
    const p = this.player;
    for (const e of this.enemies) {
      if (!e.targetable) continue;
      if (e.kind === 'forgotten' && (e.state === 'chase' || e.state === 'wind')) return 1;
      if (e.kind === 'static' && e.dist(p.pos) < 12) return 1;
      if (e.kind === 'boss') return 1;
      if (e.kind === 'guard' && e.state === 'alert') return 1;
    }
    return 0;
  }

  separate() {
    const es = this.enemies;
    for (let i = 0; i < es.length; i++) {
      const a = es[i];
      if (a.kind !== 'forgotten' && a.kind !== 'guard') continue;
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j];
        if (b.kind !== 'forgotten' && b.kind !== 'guard') continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.9 && d > 0.001) {
          const k = (0.9 - d) / 2 / d;
          a.pos.x -= dx * k;
          a.pos.z -= dz * k;
          b.pos.x += dx * k;
          b.pos.z += dz * k;
        }
      }
    }
  }

  updateJammer(dt) {
    const p = this.player;
    this.jammed = false;
    for (const j of this.city.jammers) {
      if (j.active && Math.hypot(p.pos.x - j.pos.x, p.pos.z - j.pos.z) < j.radius) this.jammed = true;
    }
    if (this.jammed) {
      p.energy = Math.max(0, p.energy - 4 * dt);
      this.fxStatic = Math.max(this.fxStatic, 0.45);
    }
  }

  updateInteract() {
    const p = this.player;
    let best = null;
    let bd = 1e9;
    const consider = (it) => {
      const en = typeof it.enabled === 'function' ? it.enabled() : it.enabled !== false;
      if (!en) return;
      const d = Math.hypot(it.pos.x - p.pos.x, it.pos.z - p.pos.z);
      if (d < it.r && d < bd) {
        bd = d;
        best = it;
      }
    };
    for (const it of this.interactables) consider(it);
    for (const it of this.dynamicInteracts) consider(it);
    this.dynamicInteracts = [];
    this.currentInteract = best && !this.locked && !p.dead ? best : null;
    this.ui.prompt(this.currentInteract ? best.label : null);
    if (best && !this.locked && (this.input.pressed.interact || this.tapInteract)) {
      this.input.pressed.interact = false;
      best.on();
    }
    this.tapInteract = false;
  }

  updateCamera(dt) {
    const p = this.player;
    const c = this.cam;
    const cam = this.gfx.camera;
    const tx = p.pos.x;
    const ty = 1.55;
    const tz = p.pos.z;
    const cp = Math.cos(c.pitch);
    const ox = Math.sin(c.yaw) * cp;
    const oy = Math.sin(c.pitch);
    const oz = Math.cos(c.yaw) * cp;
    const k = camClip(tx, ty, tz, tx + ox * c.dist, ty + oy * c.dist, tz + oz * c.dist, this.colliders);
    const allowed = Math.max(1.6, c.dist * k - 0.3);
    c.cur += (allowed - c.cur) * Math.min(1, dt * (allowed < c.cur ? 18 : 4));
    c.shake = Math.max(0, c.shake - dt * 2.2);
    const sx = (Math.random() - 0.5) * c.shake * 0.5;
    const sy = (Math.random() - 0.5) * c.shake * 0.5;
    cam.position.set(tx + ox * c.cur + sx, ty + oy * c.cur + sy, tz + oz * c.cur);
    cam.lookAt(tx + sx, ty + 0.2 + sy, tz);
    this.focus.set(p.pos.x, 0, p.pos.z);
  }

  updateFx(dt) {
    const p = this.player;
    this.fxDamage = Math.max(0, this.fxDamage - dt * 1.8);
    this.fxStatic = Math.max(0, this.fxStatic - dt * 0.8);
    this.fxGlitch = Math.max(0, this.fxGlitch - dt * 1.5);
    let near = 0;
    for (const e of this.enemies) {
      if (!e.targetable) continue;
      const d = e.dist(p.pos);
      if (d < 9) near = Math.max(near, (1 - d / 9) * (e.kind === 'static' || e.kind === 'boss' ? 0.55 : 0.25));
    }
    const vd = Math.hypot(p.pos.x - this.city.VP.x, p.pos.z - this.city.VP.z);
    const inVoid = clamp(1 - (vd - 12) / 10, 0, 1);
    FX.voidAmt.value = inVoid;
    FX.mirror.value += ((this.mirror ? 1 : 0) - FX.mirror.value) * Math.min(1, dt * 1.5);
    FX.silence.value += ((this.silence ? 1 : 0) - FX.silence.value) * Math.min(1, dt * 1.2);
    this.audio.setMuffle(this.silence);
    FX.staticAmt.value = Math.min(1, this.fxStatic + near * 0.6 + inVoid * 0.3 + (1 - p.hp / p.maxHp) * 0.25);
    FX.damage.value = this.fxDamage;
    FX.glitch.value = this.fxGlitch;
    FX.desat.value = p.dead ? 1 : Math.max(0, 0.5 - p.hp / p.maxHp) * 1.2;
    const WH = this.city.WH;
    const fd = Math.hypot(p.pos.x - WH.x, p.pos.z - WH.z);
    this.audio.setLoops(clamp(1 - (fd - 14) / 45, 0, 1), near);
    if (inVoid > 0.5 && !p.dead) p.hurt(3, null);
    this.audio.update(dt, { combat: this.combatLevel(), tension: Math.max(inVoid, this.jammed ? 0.8 : 0, 1 - p.hp / p.maxHp) });
  }

  updateHud() {
    const p = this.player;
    this.ui.bars(p.hp / p.maxHp, p.energy / p.maxEnergy, Math.min(1, p.noise / 16), p.energy < 15);
    this.ui.freq(p.freq);
    const list = this.markers
      .map((m) => ({ pos: m.pos, label: m.label, optional: m.optional, dist: Math.hypot(m.pos.x - p.pos.x, m.pos.z - p.pos.z) }))
      .filter((m) => m.dist > 3);
    this.ui.markers(list, this.gfx.camera, window.innerWidth, window.innerHeight);
    this.fx.setBeacons(this.markers);
    const b = this.story.boss;
    if (b && b.alive) this.ui.boss(b.name || 'ГУЛ', b.hp / b.maxHp);
  }

  orbit(dt) {
    this.t += dt;
    const a = this.t * 0.06 + 2.2;
    const cam = this.gfx.camera;
    const m = this.flags.match(/cam=([-0-9.,]+)/);
    if (m) {
      const v = m[1].split(',').map(Number);
      cam.position.set(v[0], v[1], v[2]);
      cam.lookAt(v[3], v[4], v[5]);
      this.focus.set(v[3], 0, v[5]);
    } else {
      cam.position.set(-22 + Math.sin(a) * 40, 11 + Math.sin(a * 0.7) * 3, -58 + Math.cos(a) * 40);
      cam.lookAt(-18, 10, -64);
      this.focus.set(-20, 0, -60);
    }
  }

  update(dt) {
    const inp = this.input;
    this.t += dt;
    this.stats.time += dt;
    inp.update();
    if (inp.pressed.pause) this.togglePause();
    if (!this.locked) {
      this.cam.yaw -= inp.lookDX * 0.0055;
      this.cam.pitch = clamp(this.cam.pitch + inp.lookDY * 0.004, 0.1, 1.15);
      this.cam.dist = clamp(this.cam.dist + inp.zoom * 0.8, 5, 14);
    }
    this.camForward();
    if (this.bot) this.bot.update(dt);
    this.updateJammer(dt);
    this.player.update(dt);
    for (const e of this.enemies) e.update(dt);
    for (const n of this.npcs) n.update(dt);
    for (const d of this.dogs) d.update(dt);
    if (this.silence) {
      const pl = this.player;
      for (const e of this.enemies) {
        if (e.kind === 'forgotten') e.root.visible = e.dist(pl.pos) < 7 || e.beamed || e.state === 'saved';
      }
    }
    this.separate();
    if (this.enemies.some((e) => !e.alive)) this.enemies = this.enemies.filter((e) => e.alive);
    this.story.update(dt);
    for (let i = this.waiters.length - 1; i >= 0; i--) {
      if (this.waiters[i](dt)) this.waiters.splice(i, 1);
    }
    this.updateInteract();
    this.updateCamera(dt);
    this.updateFx(dt);
    this.updateHud();
    if (this.ui.dlg) this.ui.dlg.update(dt);
  }

  frame(now) {
    requestAnimationFrame((n) => this.frame(n));
    if (this.crashed) return;
    try {
      this.step(now);
    } catch (e) {
      this.crashed = true;
      showError(e && e.stack ? e.stack : String(e));
    }
  }

  step(now) {
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this._fpsT = (this._fpsT || 0) + (now - this._lastReal || 0);
    this._lastReal = now;
    this._fpsN = (this._fpsN || 0) + 1;
    if (this._fpsT > 2000) {
      const fps = Math.round((this._fpsN * 1000) / this._fpsT);
      this._fpsT = 0;
      this._fpsN = 0;
      const inf = this.gfx.renderer.info;
      this.dbg('STAT', ['state=' + this.state + ' fps=' + fps + ' calls=' + inf.render.calls + ' tris=' + inf.render.triangles + ' q=' + this.gfx.q + ' pos=' + this.player.pos.x.toFixed(1) + ',' + this.player.pos.z.toFixed(1) + ' enemies=' + this.enemies.length]);
    }
    this.gfx.paused = this.state === 'pause' || this.state === 'map';
    if (this.state === 'play') {
      for (let i = 0; i < this.fast; i++) this.update(dt);
    } else if (this.state === 'menu' || this.state === 'end' || this.state === 'nightend') {
      this.orbit(dt);
      if (this.state === 'menu') this.fx.setBeacons([]);
      if (this.state === 'nightend' && this.bot) this.bot.update(0.016);
    } else {
      dt = 0;
    }
    if (dt > 0) {
      FX.time.value += dt;
      this.sky.update(dt, this.gfx.camera, this.focus);
      this.city.update(dt, FX.time.value, this.focus);
      this.fx.update(dt, this.gfx.camera);
    }
    this.gfx.render(dt || 0.016);
    this.input.endFrame();
  }
}

async function boot() {
  try {
    await loadModels();
  } catch (e) {
    showError('Не удалось загрузить модели: ' + (e && e.message ? e.message : e));
  }
  try {
    window.__game = new Game();
  } catch (e) {
    showError(e.stack || e);
    throw e;
  }
}
boot();
