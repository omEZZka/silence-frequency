import * as THREE from 'three';
import { FX } from '../gfx/renderer.js';
import { Forgotten, StaticBlob, Howl, Guard, Npc } from '../entities/enemies.js';

const C = { marta: '#ffb347', sasha: '#e8f4f8', zero: '#ff3b4f', dan: '#59f3ff', worker: '#9fd6a8' };
const L = (who, text, color, choices) => ({ who, text, color, choices });
const BOSS = new THREE.Vector3(22.5, 0, 46);

export class Story {
  constructor(g) {
    this.g = g;
    this.flags = {};
    this.timer = -1;
    this.fireCd = 0;
    this.seen = {};
    this.boss = null;
    this.setup();
  }

  setup() {
    const g = this.g;
    const P = g.city.points;
    g.addNpc(new Npc(g, P.marta.x, P.marta.z, { coat: 0x4a3b32, skin: 0xd6b09a, hair: 0x8d8d90, pants: 0x20242a, accent: 0x7a4a2a, glasses: true, bun: true, long: true, name: 'МАРТА', yaw: 0 }));
    g.addInteract({ pos: P.marta, r: 2.6, label: 'Поговорить — Марта', enabled: () => !this.flags.martaDone, on: () => this.talkMarta() });
    g.addInteract({ pos: P.stationDoor, r: 2.4, label: 'Начать эфир', enabled: () => this.flags.martaDone && !this.flags.broadcast, on: () => {
      this.flags.broadcast = true;
      this.broadcast();
    } });
    for (const r of g.city.radios) {
      g.addInteract({ pos: r.pos, r: 2.4, label: 'Включить приёмник', enabled: () => !r.active, on: () => this.activateRadio(r) });
    }
    this.anchors = [];
    for (const [name, x, z] of [['Семейное фото', 38, 108], ['Игрушка', -22.5, 22.5], ['Кольцо', -51.8, -6.8]]) {
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 1.0), transparent: true, opacity: 0, depthWrite: false }));
      mesh.position.set(x, 0.9, z);
      mesh.visible = false;
      g.gfx.scene.add(mesh);
      const a = { pos: new THREE.Vector3(x, 0, z), name, mesh, taken: false, reveal: 0 };
      this.anchors.push(a);
      g.addInteract({ pos: a.pos, r: 2.2, label: 'Взять — ' + name, enabled: () => !a.taken && a.reveal > 0.2, on: () => {
        a.taken = true;
        a.mesh.visible = false;
        g.stats.anchors++;
        g.audio.checkpoint();
        g.ui.toast('Якорь памяти: ' + name);
      } });
    }
    const door = g.city.warehouseDoor;
    g.breakables.push({ pos: new THREE.Vector3(door.mesh.position.x, 0, door.mesh.position.z), r: 6, onLow: () => this.breakDoor() });
    const j = g.city.jammer;
    j.hits = 0;
    g.breakables.push({ pos: j.pos, r: 6.5, onLow: () => this.hitJammer() });
    g.addInteract({ pos: P.lighthouseGate, r: 3, label: 'Ворота маяка', enabled: () => !this.flags.gateSeen, on: () => {
      this.flags.gateSeen = true;
      g.locked = true;
      g.dialogue([
        L('САША', '«МАЯК. ВХОД ЗАПРЕЩЁН». Замок заржавел намертво. Не сегодня.', C.sasha),
        L('САША', 'Завтра в полночь. Он так сказал.', C.sasha),
      ]).then(() => {
        g.locked = false;
      });
    } });
  }

  talkMarta() {
    const g = this.g;
    g.locked = true;
    g.dialogue([
      L('МАРТА', 'Опаздываешь, Саша. Первый эфир через две минуты. Микрофон проверил, кофе остыл, город спит.', C.marta),
      L('САША', 'Я три года вела ночной эфир в столице. Здесь тише. Мне это нужно.', C.sasha),
      L('МАРТА', 'Тихо — это пока. Держи. Переносной передатчик, наш старый «Зеркало-7». В Поморске без него никуда.', C.marta),
      L('САША', 'Зачем мне передатчик? Я просто говорю в микрофон.', C.sasha),
      L('МАРТА', 'В Поморске звук — это не только звук. Увидишь. Иди, эфир ждёт.', C.marta),
    ]).then(() => {
      this.flags.martaDone = true;
      g.locked = false;
      g.ui.hint('Три частоты: ГУЛ — ударная волна, ГОЛОС — память, ВИЗГ — разрушение. Кнопки справа.', 8000);
    });
  }

  activateRadio(r) {
    const g = this.g;
    const p = g.player;
    r.active = true;
    g.stats.radios++;
    p.maxEnergy += 15;
    p.energy = p.maxEnergy;
    p.hp = p.maxHp;
    g.checkpoint = p.pos.clone();
    g.audio.checkpoint();
    g.ui.toast('Точка перезаписи: ' + r.name);
  }

  breakDoor() {
    const g = this.g;
    const d = g.city.warehouseDoor;
    if (d.broken) return;
    d.broken = true;
    d.collider.off = true;
    d.vel.set(10, 4, 0);
    g.audio.doorBreak();
    g.shake(0.7);
    g.fx.burst({ x: d.mesh.position.x, y: 2, z: d.mesh.position.z }, 40, 0xffc27a, 9, 0.4, 0.8);
  }

  hitJammer() {
    const g = this.g;
    const j = g.city.jammer;
    if (!j.active) return;
    j.hits++;
    g.fx.burst({ x: j.pos.x, y: 3.7, z: j.pos.z }, 30, 0xff5040, 7, 0.4, 0.6);
    g.audio.hit();
    g.shake(0.3);
    if (j.hits >= 2) {
      j.active = false;
      j.ring.visible = false;
      j.field.visible = false;
      j.mesh.visible = false;
      g.audio.explode();
      g.ui.toast('Глушилка уничтожена');
    }
  }

  once(key, cond, text, ms = 7000) {
    if (this.seen[key] || !cond()) return;
    this.seen[key] = true;
    this.g.ui.hint(text, ms);
  }

  async broadcast() {
    const g = this.g;
    g.locked = true;
    g.ui.show('onair', true);
    g.audio.staticBurst(0.5, 0.2);
    await g.dialogue([
      L('САША · ЭФИР', 'Доброй ночи, Поморск. Это Саша. 104 и 7. Сегодня я снова не сплю — и вы тоже.', C.sasha),
      L('САША · ЭФИР', 'Звоните. Расскажите, что не даёт вам уснуть.', C.sasha),
    ]);
    g.audio.ring();
    g.fxGlitch = 0.6;
    await g.wait(1.6);
    await g.dialogue([
      L('АБОНЕНТ 0', '...', C.zero),
      L('САША · ЭФИР', 'Слушаю. Вы в эфире.', C.sasha),
      L('АБОНЕНТ 0', 'Не называй меня по имени. Я звоню из 2031 года.', C.zero, ['Розыгрыш? Это прямой эфир.', 'Кто это? Откуда у вас этот номер?']),
      L('АБОНЕНТ 0', 'Склад № 4 на набережной. Через тридцать минут там будет пожар. Внутри люди.', C.zero, ['Почему я должна вам верить?', 'Зачем вы звоните мне?']),
      L('АБОНЕНТ 0', 'Потому что в мою ночь погибли все четверо. В твою — никто. Пока никто. Беги.', C.zero),
    ]);
    g.audio.staticBurst(1.0, 0.5);
    g.fxGlitch = 1;
    g.fxStatic = 0.8;
    await g.dialogue([
      L('САША · ЭФИР', 'Алло?.. Алло!', C.sasha),
      L('МАРТА · РАЦИЯ', 'Саша, я всё слышала. Это не шутка. Склад № 4 — на востоке, у порта. Пожарные не успеют. Иди!', C.marta),
      L('МАРТА · РАЦИЯ', 'Передатчик у тебя. ГУЛ выбивает двери. ГОЛОС возвращает память. ВИЗГ бьёт помехи.', C.marta),
    ]);
    g.ui.show('onair', false);
    g.locked = false;
  }

  spawnWorld() {
    const g = this.g;
    const VP = g.city.VP;
    this.fCross = g.spawnEnemy(new Forgotten(g, 0, -42, { name: 'ЗАБЫТЫЙ', line: 'Я... я шёл на смену. Или с неё. Спасибо.' }));
    this.fStreet = g.spawnEnemy(new Forgotten(g, 30, 8, { name: 'ЗАБЫТАЯ', line: 'Меня забыли первой. Я даже не заметила.' }));
    g.spawnEnemy(new Forgotten(g, 46, 40, { name: 'ЗАБЫТЫЙ', line: 'Там, в пятне, всё ещё горит свет. Не ходи.' }));
    g.spawnEnemy(new Forgotten(g, 38, 48, { name: 'ЗАБЫТЫЙ', line: 'Радио... я помню радио.' }));
    this.sA = g.spawnEnemy(new StaticBlob(g, 45, 22));
    this.sB = g.spawnEnemy(new StaticBlob(g, 50, 26));
    g.spawnEnemy(new StaticBlob(g, 2, 58));
    g.spawnEnemy(new StaticBlob(g, -22, 96));
    g.spawnEnemy(new StaticBlob(g, -16, 99));
    g.spawnEnemy(new StaticBlob(g, VP.x - 4, VP.z + 3, { aggro: 12 }));
    g.spawnEnemy(new StaticBlob(g, VP.x + 5, VP.z - 2, { aggro: 12 }));
    g.spawnEnemy(new StaticBlob(g, VP.x + 1, VP.z + 6, { aggro: 12 }));
    this.asya = g.spawnEnemy(new Forgotten(g, VP.x, VP.z, { name: 'АСЯ', line: 'Я помню только радио. Мама говорила: пока звучит эфир — город не забудут.', scale: 0.72, passive: true, tag: 'asya' }));
    this.guard = g.spawnEnemy(new Guard(g, g.city.points.guardPath));
  }

  startWarehouse() {
    const g = this.g;
    const P = g.city.points;
    g.quest('СКЛАД', 'Успей к складу № 4 — порт, восток', P.warehouseDoor);
    this.timer = 210;
    g.ui.hint('Бег шумит. Забытые не видят — они слышат.', 6000);
    g.addMarker({ pos: P.voidCenter, label: 'Белое пятно', optional: true });
    this.spawnWorld();
  }

  async warehouse() {
    const g = this.g;
    const P = g.city.points;
    const WH = g.city.WH;
    g.quest('СКЛАД', 'Выбей дверь склада — ГУЛ', P.warehouseDoor);
    g.ui.hint('Дверь заклинило. ГУЛ выбивает двери и оглушает.', 6000);
    await g.until(() => g.city.warehouseDoor.broken);
    this.timer = -1;
    g.ui.timer('');
    g.quest('СКЛАД', 'Вытащи людей из огня', P.worker1);
    g.ui.hint('Огонь жжёт. ГОЛОС возвращает память тем, кто забыл себя.', 6000);
    this.grisha = g.addNpc(new Npc(g, P.worker1.x, P.worker1.z, { coat: 0x5a4a2a, accent: 0xd9a520, pants: 0x2a2a2a, hardhat: 0xd9a520, vest: true, long: false, name: 'ГРИША', yaw: -Math.PI / 2, kneel: true }));
    this.lenya = g.spawnEnemy(new Forgotten(g, P.worker2.x, P.worker2.z, { name: 'ЛЁНЯ', line: 'Лёня. Я Лёня. Там был Михалыч... Почему я не помню его лица?', passive: true, tag: 'lenya' }));
    g.addInteract({ pos: P.worker1, r: 2.6, label: 'Поднять балку — Гриша', enabled: () => !this.flags.grishaFreed, on: () => this.freeGrisha() });
    if (this.flags.late) {
      this.mihalych = g.spawnEnemy(new Forgotten(g, 24, 60.5, { name: 'МИХАЛЫЧ', line: 'Маяк... Не ходи к маяку, Саша. Там... не свет.', passive: true, tag: 'mihalych' }));
    }
    await g.until(() => this.flags.grishaFreed && this.lenya.state === 'saved');
    g.quest('СКЛАД', 'Выйди во двор склада', BOSS);
    await g.until(() => g.player.pos.z < 57 && Math.abs(g.player.pos.x - WH.x) < 16);
    g.quest('СКЛАД', 'Разбей ГУЛ — ВИЗГ', null);
    this.boss = g.spawnEnemy(new Howl(g, BOSS.x, BOSS.z));
    await g.until(() => !this.boss.alive);
    g.ui.hideBoss();
    await g.dialogue([
      L('ЛЁНЯ', 'Михалыч пошёл за кассетами. Он не вернулся. Я не помню его лица. Почему я не помню его лица?', C.worker),
      L('САША', 'Ты вспомнил себя. Этого хватит. Иди отсюда.', C.sasha),
    ]);
    if (this.grisha && this.grisha.alive) this.grisha.walkTo(2, 67.5, 4);
    g.audio.ring();
    g.fxGlitch = 0.8;
    await g.dialogue([
      L('АБОНЕНТ 0', 'Ты вытащила двоих. В мою ночь погибли все четверо. Значит, это можно сдвинуть.', C.zero),
      L('АБОНЕНТ 0', 'Но Михалыча не было среди живых. Он уже забыт. И ты его не вспомнишь.', C.zero, ['Откуда ты знаешь?', 'Кто ты такой?']),
      L('АБОНЕНТ 0', 'Приходи на станцию. В архиве лежит то, что он искал. И будь осторожна: архив охраняют.', C.zero),
      L('МАРТА · РАЦИЯ', 'Саша, архив за главным зданием. Там «Сторожа» с глушилками. Глушилка давит твой передатчик.', C.marta),
    ]);
  }

  freeGrisha() {
    const g = this.g;
    g.locked = true;
    g.dialogue([
      L('ГРИША', 'Балка... придавило! Там Лёня и Михалыч, они у стеллажей!', C.worker),
      L('САША', 'Иди к воротам. Я найду остальных.', C.sasha),
    ]).then(() => {
      this.flags.grishaFreed = true;
      g.locked = false;
      this.grisha.kneel = false;
      this.grisha.walkTo(4, 67.5, 3.5);
    });
  }

  async archive() {
    const g = this.g;
    g.locked = true;
    await g.caption('АРХИВ СТАНЦИИ', 'кассеты · 2019');
    g.audio.tape();
    await g.dialogue([
      L('САША', 'Кассеты за 2019-й. «Д. Саша, не слушай». Это его почерк.', C.sasha),
      L('ДАНИИЛ · ЗАПИСЬ', 'Саша, если ты это слышишь — не ходи к маяку. Там не свет.', C.dan),
      L('ДАНИИЛ · ЗАПИСЬ', 'Я должен остаться в эфире. Иначе город... (шум) ...вторая частота. 66 и 6.', C.dan),
      L('ДАНИИЛ · ЗАПИСЬ', 'Не верь ему. Он — это ты.', C.dan),
    ]);
    g.audio.staticBurst(1.2, 0.5);
    g.fxGlitch = 1;
    g.fxStatic = 0.9;
    await g.dialogue([L('САША', 'Даня... Он был здесь. Он не погиб.', C.sasha)]);
    g.audio.ring();
    await g.dialogue([
      L('АБОНЕНТ 0', 'Теперь ты знаешь. Он двенадцать лет держит этот город. И его никто не помнит. Кроме тебя.', C.zero, ['Что с ним?', 'Что ты такое?']),
      L('АБОНЕНТ 0', 'Я — это ты. Из ночи, где ты не справилась. Завтра в полночь — маяк.', C.zero),
      L('АБОНЕНТ 0', 'А сегодня — смотри. Белые пятна растут.', C.zero),
    ]);
    g.locked = false;
  }

  async finale() {
    const g = this.g;
    g.locked = true;
    g.audio.staticBurst(3.5, 0.5);
    g.fxStatic = 1;
    g.tween((v) => {
      FX.white.value = v;
    }, 0, 1, 2.8);
    await g.wait(3.0);
    g.end();
  }

  onSaved(e) {
    if (e.tag === 'asya') {
      this.g.stats.anchors++;
      this.g.ui.toast('Якорь памяти: кукла Аси');
      this.g.audio.checkpoint();
    }
  }

  async run() {
    const g = this.g;
    const P = g.city.points;
    g.ui.hint('Левый стик — движение · правая часть экрана — камера', 7000);
    await g.wait(1.2);
    await g.caption('ПОМОРСК', '1 сентября · 00:00');
    g.locked = false;
    g.quest('ПЕРВАЯ СМЕНА', 'Поговори с Мартой у входа на станцию', P.marta);
    await g.until(() => this.flags.martaDone);
    g.quest('ПЕРВАЯ СМЕНА', 'Начни эфир — дверь станции', P.stationDoor);
    await g.until(() => this.flags.broadcast);
    await g.until(() => !g.locked);
    this.startWarehouse();
    await g.until(() => this.flags.broadcast && g.city.warehouseDoor.broken);
    await this.warehouse();
    g.quest('КАССЕТА', 'Вернись на станцию — архив за главным зданием', P.archiveDoor);
    g.ui.hint('Глушилка вытягивает заряд. Разбей её ГУЛОМ — и берегись сторожа.', 7000);
    g.spawnEnemy(new StaticBlob(g, -20, 30));
    g.spawnEnemy(new StaticBlob(g, -28, 36));
    g.addInteract({ pos: P.archiveDoor, r: 2.4, label: 'Открыть архив', enabled: () => !this.flags.archive, on: () => {
      if (g.city.jammer.active) {
        g.ui.toast('Замок заклинило от глушилки');
        g.audio.staticBurst(0.4, 0.3);
        return;
      }
      this.flags.archive = true;
      this.archive();
    } });
    await g.until(() => this.flags.archive);
    await g.until(() => !g.locked);
    await this.finale();
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    if (this.timer > 0) {
      this.timer -= dt;
      const s = Math.max(0, Math.ceil(this.timer));
      g.ui.timer(`${String((s / 60) | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`);
      if (this.timer <= 0) {
        this.timer = -1;
        this.flags.late = true;
        g.ui.timer('00:00');
        g.ui.toast('Слишком поздно');
        g.audio.alarm();
      }
    }
    this.fireCd -= dt;
    if (this.fireCd <= 0) {
      for (const f of g.city.fires) {
        if (Math.hypot(p.pos.x - f.x, p.pos.z - f.z) < 1.5 * f.scale) {
          p.hurt(7, null);
          this.fireCd = 0.7;
          break;
        }
      }
    }
    for (const a of this.anchors) {
      if (a.taken) continue;
      a.reveal = Math.max(0, a.reveal - dt * 0.7);
      const v = Math.min(1, a.reveal);
      a.mesh.visible = v > 0.02;
      a.mesh.material.opacity = v;
      a.mesh.rotation.y += dt * 2;
      a.mesh.position.y = 0.9 + Math.sin(FX.time.value * 2) * 0.1;
    }
    const d = g.city.warehouseDoor;
    if (d.broken && d.mesh.visible) {
      d.vel.y -= 14 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.z += dt * 2.5;
      if (d.mesh.position.y < 0.3) {
        d.mesh.position.y = 0.3;
        d.mesh.visible = false;
      }
    }
    if (this.fCross) this.once('forgot', () => this.fCross.dist(p.pos) < 13, 'Забытый. Он тебя не видит — он слышит. Удерживай ГОЛОС, чтобы вернуть ему память.');
    if (this.sA) this.once('static', () => this.sA.dist(p.pos) < 15 || this.sB.dist(p.pos) < 15, 'Помеха. ВИЗГ разбивает её. ГУЛ отбрасывает.');
    if (this.flags.broadcast) {
      this.once('radio', () => g.city.radios.some((r) => r.pos.distanceTo(p.pos) < 5), 'Старый приёмник восстановит заряд и станет точкой перезаписи.');
      this.once('low', () => p.energy < 12, 'Заряд садится. Ищи старые приёмники или бей слабее.');
      this.once('void', () => Math.hypot(p.pos.x - g.city.VP.x, p.pos.z - g.city.VP.z) < 24, 'Белое пятно. Здесь город забыт. Ясность падает — не задерживайся.');
      if (this.guard) this.once('guard', () => this.guard.dist(p.pos) < 22 && this.guard.state !== 'ko', 'Сторож. Он смотрит в свете фонаря. ГУЛ оглушает его — потом выруби.');
    }
  }
}
