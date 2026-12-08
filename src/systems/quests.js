import * as THREE from 'three';
import { FX } from '../gfx/renderer.js';
import { Forgotten, StaticBlob, Howl, Guard, Npc, JammerBoss, Double, Whisper, Dog } from '../entities/enemies.js';

const C = { marta: '#ffb347', sasha: '#e8f4f8', zero: '#ff3b4f', dan: '#59f3ff', worker: '#9fd6a8', tonya: '#c9a0ff', ignat: '#9fb8d6' };
const L = (who, text, color, choices) => ({ who, text, color, choices });
const BOSS = new THREE.Vector3(22.5, 0, 46);
const NIGHT = ['', 'ШУМ', 'ПОМЕХИ', 'ОТРАЖЕНИЯ', 'ТИШИНА', 'ПОСЛЕДНИЙ ЭФИР'];
const T = (x, z) => new THREE.Vector3(x, 0, z);
const TAPES = [
  [0, -88, '1994. Первый эфир «Зеркала». Ведущий: «Сегодня мы говорим с городом. И город отвечает». Запись обрывается шумом.'],
  [88, 2, '1994. «Они не исчезают. Они просто перестают быть в эфире. И никто не помнит, что они были».'],
  [-86, 88, '1996. «Я остаюсь. Кто-то должен остаться. Иначе они забудут друг друга». Подпись: В.'],
  [60, 100, '2019. Даниил: «Мне двенадцать. Я слышу второй голос. Он говорит, что я должен остаться».'],
  [-22.5, 22.5, '2019. Даниил: «Саша уезжает. Я не хочу, чтобы она слышала. Я записал кассету на случай, если она вернётся».'],
  [67.5, -22.5, 'Марта: «Я помню только, что он был. Каждую ночь я ставлю пластинку и жду, что он позвонит».'],
  [0, -140, '2024. «Абонент 0 — это запись. Это Саша из 2031-го. Она не справилась и оставила себе сообщение».'],
  [-60, 160, '2031. «Если ты это слышишь — значит, я не успела. Не повторяй мою ночь. Третья частота — 7 и 3».'],
];

export class Story {
  constructor(g) {
    this.g = g;
    this.night = 0;
    this.f = {};
    this.seen = {};
    this.timer = -1;
    this.fireCd = 0;
    this.boss = null;
    this.cassette = false;
    this.items = [];
    this.tapes = 0;
    this.elena = null;
    this.dog = null;
  }

  persistent() {
    const g = this.g;
    for (const r of g.city.radios) {
      g.addInteract({ pos: r.pos, r: 2.4, label: 'Включить приёмник', enabled: () => !r.active, on: () => this.activateRadio(r) });
    }
    const addItem = (type, name, x, z, text) => {
      const mesh =
        type === 'anchor'
          ? new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 1.0), transparent: true, opacity: 0, depthWrite: false }))
          : new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 2.6), transparent: true, opacity: 0, depthWrite: false }));
      mesh.position.set(x, 0.9, z);
      mesh.visible = false;
      g.gfx.scene.add(mesh);
      const it = { type, name, pos: new THREE.Vector3(x, 0, z), mesh, taken: false, reveal: 0, text };
      this.items.push(it);
      g.addInteract({ pos: it.pos, r: 2.2, label: type === 'anchor' ? 'Взять — ' + name : 'Взять кассету', enabled: () => !it.taken && it.reveal > 0.2, on: () => {
        it.taken = true;
        it.mesh.visible = false;
        if (type === 'anchor') {
          g.audio.checkpoint();
          g.ui.toast('Якорь памяти: ' + name);
        } else {
          this.tapes++;
          g.stats.trust = Math.min(100, g.stats.trust + 2);
          g.audio.tape();
          g.ui.say(`КАССЕТА ${this.tapes}/8`, text);
          g.ui.toast('Кассета ' + this.tapes + '/8');
        }
      } });
    };
    addItem('anchor', 'Семейное фото', 38, 108);
    addItem('anchor', 'Игрушка', -22.5, 22.5);
    addItem('anchor', 'Кольцо', -51.8, -6.8);
    for (const [x, z, text] of TAPES) addItem('tape', 'Кассета', x, z, text);
    const stops = g.city.tram.stops;
    for (const st of stops) {
      g.addInteract({ pos: st.pos, r: 3, label: 'Трамвай — ' + st.name, enabled: () => !g.city.tram.off && g.night < 5 && !g.locked, on: () => {
        g.dialogue([L('ТРАМВАЙ', 'Куда едем?', C.sys, stops.map((x) => x.name))]).then((k) => {
          if (k >= 0 && k < stops.length) g.ride(stops[k]);
        });
      } });
    }
    g.addInteract({ pos: g.city.points.lighthouseGate, r: 3, label: 'Ворота маяка', enabled: () => this.night === 1 && !this.f.gateSeen, on: () => {
      this.f.gateSeen = true;
      g.locked = true;
      g.dialogue([
        L('САША', '«МАЯК. ВХОД ЗАПРЕЩЁН». Замок заржавел намертво. Не сегодня.', C.sasha),
        L('САША', 'Завтра в полночь. Он так сказал.', C.sasha),
      ]).then(() => {
        g.locked = false;
      });
    } });
  }

  restore(s) {
    this.cassette = !!s.cassette;
    if (!this.items.length) {
      this.pending = s;
      return;
    }
    (s.items || []).forEach((t, i) => {
      if (this.items[i]) {
        this.items[i].taken = !!t;
        this.items[i].mesh.visible = false;
      }
    });
    this.tapes = s.tapes || 0;
    (s.radios || []).forEach((a, i) => {
      if (this.g.city.radios[i]) this.g.city.radios[i].active = !!a;
    });
    this.g.stats.anchors = this.items.filter((i) => i.type === 'anchor' && i.taken).length + (this.cassette ? 1 : 0);
  }

  begin(n) {
    const g = this.g;
    this.night = n;
    this.f = {};
    this.seen = {};
    this.timer = -1;
    this.boss = null;
    this.elena = null;
    g.ui.setNight(n === 0 ? 'ПРОЛОГ · 31 АВГУСТА' : `НОЧЬ ${n} · ${NIGHT[n]}`);
    g.ui.anchors(g.stats.anchors, 5);
    this.persistent();
    if (this.pending) {
      this.restore(this.pending);
      this.pending = null;
    }
    for (const j of g.city.jammers) g.breakables.push({ pos: j.pos, r: 6.5, onLow: () => this.hitJammer(j) });
    if (n === 1) this.side1();
    if (n === 2) this.side2();
    const door = g.city.warehouseDoor;
    if (n === 1) g.breakables.push({ pos: new THREE.Vector3(door.mesh.position.x, 0, door.mesh.position.z), r: 6, onLow: () => this.breakDoor() });
  }

  run() {
    const fn = [this.night0, this.night1, this.night2, this.night3, this.night4, this.night5][this.night];
    return fn.call(this);
  }

  npc(pos, opts) {
    return this.g.addNpc(new Npc(this.g, pos.x, pos.z, opts));
  }

  talk(pos, r, label, enabled, fn) {
    this.g.addInteract({ pos, r, label, enabled, on: fn });
  }

  wave(x, z, n, spread = 12, o = {}) {
    const g = this.g;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      g.spawnEnemy(new StaticBlob(g, x + Math.cos(a) * spread, z + Math.sin(a) * spread, { aggro: 70, ...o }));
    }
  }

  niiClear() {
    return this.g.city.jammers.slice(1).every((j) => !j.active);
  }

  hitJammer(j) {
    const g = this.g;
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

  async endNight(n, text) {
    const g = this.g;
    g.locked = true;
    g.audio.staticBurst(3, 0.4);
    g.tween((v) => {
      FX.white.value = v;
    }, 0, 1, 2.2);
    await g.wait(2.4);
    g.nightEnd(n, text);
  }

  once(key, cond, text, ms = 7000) {
    if (this.seen[key] || !cond()) return;
    this.seen[key] = true;
    this.g.ui.hint(text, ms);
  }

  onSaved(e) {
    if (e.tag === 'asya') {
      this.g.audio.checkpoint();
      this.g.ui.toast('Якорь памяти: кукла Аси');
    }
    if (e.tag === 'elena') this.f.elena = true;
  }

  onBossDead() {
    this.g.ui.hideBoss();
  }

  // ================= пролог =================
  async night0() {
    const g = this.g;
    const P = g.city.points;
    this.npc(P.busDriver, { tint: 0x3a4250, name: 'ВОДИТЕЛЬ', yaw: Math.PI / 2 });
    this.talk(P.busDriver, 3, 'Поговорить — водитель', () => !this.f.driver, () => {
      g.locked = true;
      g.dialogue([
        L('ВОДИТЕЛЬ', 'Поморск?.. Не помню такого города. Я тридцать лет сюда езжу.', C.worker),
        L('САША', 'Радиостанция. 104 и 7. Меня зовут Саша.', C.sasha),
        L('ВОДИТЕЛЬ', 'Не ходи ночью по улицам. Тут бывает... тихо. Слишком тихо.', C.worker),
      ]).then(() => {
        this.f.driver = true;
        g.locked = false;
      });
    });
    this.npc(P.marta, { tint: 0x8a6f5a, glasses: true, bun: true, name: 'МАРТА', yaw: 0 });
    this.talk(P.marta, 2.6, 'Поговорить — Марта', () => this.f.driver && !this.f.marta0, () => {
      g.locked = true;
      g.dialogue([
        L('МАРТА', 'Приехала. Значит, не передумала. Завтра в полночь — первый эфир.', C.marta),
        L('САША', 'Не передумала.', C.sasha),
        L('МАРТА', 'Отдыхай. И не смотри на белые пятна по дороге — от них потом голова болит.', C.marta),
      ]).then(() => {
        this.f.marta0 = true;
        g.locked = false;
      });
    });
    g.spawnEnemy(new Forgotten(g, -45, -20, { name: 'ЗАБЫТЫЙ', line: 'Кто здесь?.. Я шёл домой. Тут был дом.' }));
    g.spawnEnemy(new StaticBlob(g, 10, 30));
    g.spawnEnemy(new StaticBlob(g, 14, 34));
    g.ui.hint('Левый стик — движение · правая часть экрана — камера · КАРТА — сверху справа', 9000);
    await g.wait(1.2);
    await g.caption('ПОМОРСК', '31 августа · 23:40');
    g.locked = false;
    g.quest('ПРИЕЗД', 'Поговори с водителем автобуса', P.busDriver);
    await g.until(() => this.f.driver);
    g.quest('ПРИЕЗД', 'Иди к радиостанции — на северо-западе', P.marta);
    await g.until(() => this.f.marta0);
    await g.until(() => !g.locked);
    await this.endNight(0, 'Завтра в полночь — первый эфир.');
  }

  side1() {
    const g = this.g;
    const P = g.city.points;
    g.addSide('Ночной паром');
    this.npc(P.ferry, { tint: 0x34506a, name: 'ПАРОМЩИК', yaw: Math.PI });
    this.talk(P.ferry, 3, 'Поговорить — паромщик', () => !this.f.ferry, () => {
      g.locked = true;
      g.dialogue([
        L('ПАРОМЩИК', 'Последний рейс... Я не помню, куда мы плыли. Тридцать лет на этой пристани.', C.worker),
        L('САША', 'Вспомни. Как тебя зовут?', C.sasha, ['Степан. Тебя зовут Степан.', 'Город не помнит тебя. А я помню.']),
        L('ПАРОМЩИК', 'Степан... Да. Я Степан. Спасибо. Если пойдёшь к маяку — не смотри в свет.', C.worker),
      ]).then(() => {
        this.f.ferry = true;
        g.locked = false;
        g.doneSide('Ночной паром');
        g.stats.trust = Math.min(100, g.stats.trust + 8);
        g.ui.toast('Побочное: Ночной паром');
      });
    });
    g.addSide('Собака Марты');
    this.dog = g.addDog(new Dog(g, P.dog.x, P.dog.z));
    this.talk(P.dog, 3, 'Позвать собаку', () => !this.f.dogCalled, () => {
      this.f.dogCalled = true;
      g.locked = true;
      g.dialogue([L('САША', 'Пальма! Ты же Пальма. Иди к Марте, она на станции.', C.sasha)]).then(() => {
        g.locked = false;
        this.dog.walkTo(-45, 45, 6);
        this.dog.path = [T(-45, -45), T(-25, -53)];
      });
    });
  }

  side2() {
    const g = this.g;
    const P = g.city.points;
    g.addSide('Антенны Тони');
    this.ant = 0;
    P.antennas.forEach((pos, i) => {
      this.talk(pos, 3, 'Включить антенну', () => !this.f['ant' + i], () => {
        this.f['ant' + i] = true;
        this.ant++;
        this.wave(pos.x, pos.z, 2, 9);
        g.audio.checkpoint();
        g.ui.toast(`Антенна ${this.ant}/3`);
        if (this.ant === 3) {
          g.doneSide('Антенны Тони');
          g.stats.trust = Math.min(100, g.stats.trust + 10);
          g.player.beamRange = 17;
          g.ui.say('ТОНЯ · РАЦИЯ', 'Три антенны! Теперь твой ГОЛОС дотянется дальше.');
        }
      });
    });
  }

  // ================= ночь 1 =================
  async night1() {
    const g = this.g;
    const P = g.city.points;
    this.npc(P.marta, { tint: 0x8a6f5a, glasses: true, bun: true, name: 'МАРТА', yaw: 0 });
    this.talk(P.marta, 2.6, 'Поговорить — Марта', () => !this.f.martaDone, () => this.talkMarta());
    this.talk(P.stationDoor, 2.4, 'Начать эфир', () => this.f.martaDone && !this.f.broadcast, () => {
      this.f.broadcast = true;
      this.broadcast();
    });
    this.talk(P.archiveDoor, 2.4, 'Открыть архив', () => !this.f.archive, () => {
      if (g.city.jammer.active) {
        g.ui.toast('Замок заклинило от глушилки');
        g.audio.staticBurst(0.4, 0.3);
        return;
      }
      this.f.archive = true;
      this.archive();
    });
    g.ui.hint('Левый стик — движение · правая часть экрана — камера', 7000);
    await g.wait(1.2);
    await g.caption('ПОМОРСК', '1 сентября · 00:00');
    g.locked = false;
    g.quest('ПЕРВАЯ СМЕНА', 'Поговори с Мартой у входа на станцию', P.marta);
    await g.until(() => this.f.martaDone);
    g.quest('ПЕРВАЯ СМЕНА', 'Начни эфир — дверь станции', P.stationDoor);
    await g.until(() => this.f.broadcast);
    await g.until(() => !g.locked);
    this.startWarehouse();
    this.side1();
    await g.until(() => g.city.warehouseDoor.broken);
    await this.warehouse();
    g.quest('КАССЕТА', 'Вернись на станцию — архив за главным зданием', P.archiveDoor);
    g.ui.hint('Глушилка вытягивает заряд. Разбей её ГУЛОМ — и берегись сторожа.', 7000);
    g.spawnEnemy(new StaticBlob(g, -20, 30));
    g.spawnEnemy(new StaticBlob(g, -28, 36));
    await g.until(() => this.f.archive);
    await g.until(() => !g.locked);
    await this.endNight(1, 'Кассета у тебя. Завтра в полночь — маяк.');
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
      this.f.martaDone = true;
      g.locked = false;
      g.ui.hint('Три частоты: ГУЛ — ударная волна, ГОЛОС — память, ВИЗГ — разрушение. Кнопки справа.', 8000);
    });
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

  startWarehouse() {
    const g = this.g;
    const P = g.city.points;
    g.quest('СКЛАД', 'Успей к складу № 4 — порт, восток', P.warehouseDoor);
    this.timer = 210;
    g.ui.hint('Бег шумит. Забытые не видят — они слышат.', 6000);
    g.addMarker({ pos: P.voidCenter, label: 'Белое пятно', optional: true });
    const VP = g.city.VP;
    this.fCross = g.spawnEnemy(new Forgotten(g, 0, -42, { name: 'ЗАБЫТЫЙ', line: 'Я... я шёл на смену. Или с неё. Спасибо.' }));
    g.spawnEnemy(new Forgotten(g, 30, 8, { name: 'ЗАБЫТАЯ', line: 'Меня забыли первой. Я даже не заметила.' }));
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
    this.guard = g.spawnEnemy(new Guard(g, P.guardPath));
  }

  async warehouse() {
    const g = this.g;
    const P = g.city.points;
    const WH = g.city.WH;
    g.quest('СКЛАД', 'Выбей дверь склада — ГУЛ', P.warehouseDoor);
    g.ui.hint('Дверь заклинило. ГУЛ выбивает двери и оглушает.', 6000);
    this.timer = -1;
    g.ui.timer('');
    g.quest('СКЛАД', 'Вытащи людей из огня', P.worker1);
    g.ui.hint('Огонь жжёт. ГОЛОС возвращает память тем, кто забыл себя.', 6000);
    this.grisha = g.addNpc(new Npc(g, P.worker1.x, P.worker1.z, { tint: 0xd98a2b, hardhat: 0xd9a520, name: 'ГРИША', yaw: -Math.PI / 2, kneel: true }));
    this.lenya = g.spawnEnemy(new Forgotten(g, P.worker2.x, P.worker2.z, { name: 'ЛЁНЯ', line: 'Лёня. Я Лёня. Там был Михалыч... Почему я не помню его лица?', passive: true, tag: 'lenya' }));
    this.talk(P.worker1, 2.6, 'Поднять балку — Гриша', () => !this.f.grishaFreed, () => this.freeGrisha());
    if (this.f.late) {
      g.spawnEnemy(new Forgotten(g, 24, 60.5, { name: 'МИХАЛЫЧ', line: 'Маяк... Не ходи к маяку, Саша. Там... не свет.', passive: true, tag: 'mihalych' }));
    }
    await g.until(() => this.f.grishaFreed && this.lenya.state === 'saved');
    g.quest('СКЛАД', 'Выйди во двор склада', BOSS);
    await g.until(() => g.player.pos.z < 57 && Math.abs(g.player.pos.x - WH.x) < 16);
    g.quest('СКЛАД', 'Разбей ГУЛ — ВИЗГ', null);
    this.boss = g.spawnEnemy(new Howl(g, BOSS.x, BOSS.z));
    await g.until(() => !this.boss.alive);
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
      this.f.grishaFreed = true;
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
    this.cassette = true;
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

  // ================= ночь 2 =================
  async night2() {
    const g = this.g;
    const P = g.city.points;
    g.ui.hint('Белые пятна растут. Город забывает новые улицы.', 6000);
    await g.wait(1.2);
    await g.caption('НОЧЬ ВТОРАЯ', '«Помехи» · 2 сентября, 00:40');
    g.locked = false;
    this.npc(P.marta, { tint: 0x8a6f5a, glasses: true, bun: true, name: 'МАРТА', yaw: 0 });
    this.npc(P.tonya, { tint: 0x7a5aa8, glasses: true, name: 'ТОНЯ', yaw: -Math.PI / 2 });
    this.talk(P.tonya, 2.8, 'Поговорить — Тоня', () => !this.f.tonya, () => this.talkTonya());
    g.quest('ВТОРАЯ ЧАСТОТА', 'Найди Тоню у киоска «24 часа»', P.tonya);
    this.spawn2();
    this.side2();
    await g.until(() => this.f.tonya);
    g.quest('ВТОРАЯ ЧАСТОТА', 'Удержи киоск, пока Тоня ловит частоту', P.tonya);
    this.timer = 50;
    for (let w = 0; w < 3; w++) {
      await g.wait(2);
      this.wave(P.tonya.x, P.tonya.z, 3 + w, 13);
      await g.wait(13);
    }
    await g.until(() => this.timer <= 0);
    await g.dialogue([
      L('ТОНЯ', 'Есть! 66 и 6. Это не эфир — это отражение. Тот же город, только наоборот.', C.tonya),
      L('САША', 'И там есть люди?', C.sasha),
      L('ТОНЯ', 'Там есть всё. И там есть ты. В НИИ «Зеркало» на севере лежит архив 1994 года — там всё началось. Но там «Сторожа».', C.tonya),
    ]);
    g.quest('АРХИВ 1994', 'Иди в НИИ «Зеркало» — на север по улице за станцией', P.niiGate);
    g.ui.hint('Ворота на север открыты. Глушилки вытягивают заряд — разбей их ГУЛОМ.', 8000);
    this.talk(P.niiTerminal, 2.6, 'Терминал архива', () => !this.f.niiDocs && this.niiClear(), () => this.niiDocs());
    await g.until(() => this.f.niiDocs);
    await g.until(() => !g.locked);
    g.audio.ring();
    g.fxGlitch = 0.8;
    await g.dialogue([
      L('АБОНЕНТ 0', 'Ты прочитала. Тогда слушай: на маяке стоит Глушитель. Пока он работает, город не вспомнит ничего.', C.zero),
      L('АБОНЕНТ 0', 'Ворота на пирсе открыты. Отключи его.', C.zero),
      L('МАРТА · РАЦИЯ', 'Саша, маяк — на юго-западе. По пирсу. Будь осторожна, он бьёт по площади.', C.marta),
    ]);
    g.quest('МАЯК', 'Иди к маяку — ворота на пирсе открыты', P.lighthouseArena);
    await g.until(() => g.player.pos.z > 128 && Math.abs(g.player.pos.x + 60) < 6);
    g.quest('МАЯК', 'Отключи Глушителя — ВИЗГ', null);
    this.boss = g.spawnEnemy(new JammerBoss(g, P.lighthouseArena.x, P.lighthouseArena.z));
    await g.until(() => !this.boss.alive);
    await g.dialogue([
      L('САША', 'Глушитель молчит. В эфире чисто.', C.sasha),
      L('АБОНЕНТ 0', 'На одну ночь. В маяке есть то, что он оставил тебе.', C.zero),
    ]);
    this.talk(P.lighthouseDoor, 3, 'Войти в маяк', () => !this.f.lighthouse, () => this.lighthouse2());
    g.quest('МАЯК', 'Войди в маяк', P.lighthouseDoor);
    await g.until(() => this.f.lighthouse);
    await g.until(() => !g.locked);
    await this.endNight(2, 'Вторая частота — это город-отражение. Завтра Тоня перебросит тебя туда.');
  }

  talkTonya() {
    const g = this.g;
    g.locked = true;
    g.dialogue([
      L('ТОНЯ', 'Ты Саша? Слышала твой эфир. Ты говорила с... с ним. Я ловлю вторую частоту. 66 и 6.', C.tonya),
      L('САША', 'Что на ней?', C.sasha),
      L('ТОНЯ', 'Тот же город. Тот же эфир. Только наоборот. Помоги мне настроить приёмник — и мы увидим, что там.', C.tonya),
      L('ТОНЯ', 'Они идут. Помехи. Держи их, пока я ловлю!', C.tonya),
    ]).then(() => {
      this.f.tonya = true;
      g.locked = false;
    });
  }

  spawn2() {
    const g = this.g;
    const P = g.city.points;
    g.spawnEnemy(new Forgotten(g, 0, -30, { name: 'ЗАБЫТЫЙ', line: 'Вчера здесь была улица. Я по ней ходил.' }));
    g.spawnEnemy(new Forgotten(g, 40, 30, { name: 'ЗАБЫТАЯ', line: 'Тоня говорила, что слышит нас. Я тоже слышу.' }));
    g.spawnEnemy(new Forgotten(g, -40, 40, { name: 'ЗАБЫТЫЙ', line: 'На севере закрыто. Говорят, там institute.' }));
    g.spawnEnemy(new StaticBlob(g, 20, 0));
    g.spawnEnemy(new StaticBlob(g, 24, 4));
    g.spawnEnemy(new StaticBlob(g, -20, 60));
    g.spawnEnemy(new StaticBlob(g, 0, 70));
    g.spawnEnemy(new Guard(g, P.niiPathA));
    g.spawnEnemy(new Guard(g, P.niiPathB));
    g.spawnEnemy(new StaticBlob(g, -10, -150, { aggro: 30 }));
    g.spawnEnemy(new StaticBlob(g, 10, -152, { aggro: 30 }));
    g.spawnEnemy(new StaticBlob(g, -60, 140, { aggro: 25 }));
    g.spawnEnemy(new StaticBlob(g, -60, 150, { aggro: 25 }));
  }

  niiDocs() {
    const g = this.g;
    g.locked = true;
    this.f.niiDocs = true;
    g.audio.tape();
    g.dialogue([
      L('АРХИВ 1994', '«Эксперимент "Зеркало". Передатчик должен транслировать на весь город одну и ту же передачу — идеальный эфир».', C.dan),
      L('АРХИВ 1994', '«Сигнал отразился от города-отражения и вернулся. Побочный эффект: зоны тишины. Белые пятна».', C.dan),
      L('АРХИВ 1994', '«Люди, которых не было в эфире, исчезали. Их не помнил никто. Один мальчик остался в эфире добровольно».', C.dan),
      L('САША', 'Даня... Он остался здесь в 2019-м. Он и есть вторая частота.', C.sasha),
    ]).then(() => {
      g.locked = false;
    });
  }

  lighthouse2() {
    const g = this.g;
    g.locked = true;
    this.f.lighthouse = true;
    g.audio.tape();
    g.dialogue([
      L('ДАНИИЛ · ЗАПИСЬ', 'Саша, если ты это слышишь — значит, ты уже здесь. Не включай вторую частоту. Город не выдержит.', C.dan),
      L('ДАНИИЛ · ЗАПИСЬ', 'Я держу эфир двенадцать лет. Каждую ночь. Чтобы они не забыли друг друга.', C.dan),
      L('САША', 'Я найду тебя. Завтра.', C.sasha),
    ]).then(() => {
      g.locked = false;
    });
  }

  // ================= ночь 3 =================
  async night3() {
    const g = this.g;
    const P = g.city.points;
    await g.wait(1.2);
    await g.caption('НОЧЬ ТРЕТЬЯ', '«Отражения» · 3 сентября, 01:10');
    g.locked = false;
    const tp = T(-21, -54);
    this.npc(tp, { tint: 0x7a5aa8, glasses: true, name: 'ТОНЯ', yaw: 0 });
    this.talk(tp, 2.8, 'Поговорить — Тоня', () => !this.f.tonya3, () => this.talkTonya3());
    g.quest('ЗЕРКАЛЬНЫЙ ГОРОД', 'Поговори с Тоней у станции', tp);
    g.spawnEnemy(new Forgotten(g, 10, -30, { name: 'ЗАБЫТЫЙ', line: 'Тоня слышит. Тоня — единственная.' }));
    g.spawnEnemy(new Forgotten(g, -30, 20, { name: 'ЗАБЫТАЯ', line: 'Не ходи по ту сторону. Там я.' }));
    g.spawnEnemy(new StaticBlob(g, 30, 20));
    g.spawnEnemy(new StaticBlob(g, -10, 60));
    g.spawnEnemy(new Whisper(g, -20, 30));
    g.spawnEnemy(new Whisper(g, 30, 60));
    await g.until(() => this.f.tonya3);
    g.quest('ЗЕРКАЛЬНЫЙ ГОРОД', 'Иди в белое пятно на северо-востоке', P.voidCenter);
    this.talk(P.voidCenter, 4, 'Настроить вторую частоту', () => !this.f.mirror, () => this.enterMirror());
    await g.until(() => this.f.mirror);
    await g.until(() => !g.locked);
    g.quest('ЗЕРКАЛЬНЫЙ ГОРОД', 'Пройди через город-отражение к маяку', P.lighthouseArena);
    await g.until(() => g.player.pos.z > 128 && Math.abs(g.player.pos.x + 60) < 6);
    g.quest('ВСТРЕЧА С СОБОЙ', 'Победи двойника — ВИЗГ', null);
    this.boss = g.spawnEnemy(new Double(g, P.lighthouseArena.x, P.lighthouseArena.z));
    await g.until(() => !this.boss.alive);
    await g.dialogue([
      L('САША', 'Ты — это я. Из ночи, где я не справилась.', C.sasha),
      L('АБОНЕНТ 0', 'Теперь ты понимаешь. В маяке — он. Иди.', C.zero),
    ]);
    this.talk(P.lighthouseDoor, 3, 'Войти в маяк', () => !this.f.lighthouse3, () => this.lighthouse3());
    g.quest('ПРАВДА О БРАТЕ', 'Войди в маяк', P.lighthouseDoor);
    await g.until(() => this.f.lighthouse3);
    await g.until(() => !g.locked);
    await this.endNight(3, 'Он двенадцать лет держит город в эфире. Завтра город замолчит.');
  }

  talkTonya3() {
    const g = this.g;
    g.locked = true;
    g.dialogue([
      L('ТОНЯ', 'Вторая частота открыта. Я могу перебросить тебя по ту сторону.', C.tonya),
      L('ТОНЯ', 'Но там всё наоборот. И там ты — не одна. Вторая Саша ведёт тот же эфир.', C.tonya),
      L('САША', 'Где вход?', C.sasha),
      L('ТОНЯ', 'В белом пятне на северо-востоке. Настрой передатчик на 66 и 6 — и иди к маяку. Там ответ.', C.tonya),
    ]).then(() => {
      this.f.tonya3 = true;
      g.locked = false;
    });
  }

  enterMirror() {
    const g = this.g;
    g.locked = true;
    this.f.mirror = true;
    g.audio.staticBurst(2, 0.5);
    g.fxGlitch = 1;
    g.dialogue([
      L('САША', '66 и 6. Вторая частота.', C.sasha),
      L('АБОНЕНТ 0', 'Не ходи. Там ты — не одна.', C.zero),
      L('САША', 'Тогда я пойду не одна. Я возьму с собой передатчик.', C.sasha),
    ]).then(() => {
      g.setMirror(true);
      g.locked = false;
      g.ui.hint('Город-отражение: здесь всё наоборот. Белые пятна — это улицы.', 8000);
      for (const [x, z, n, line] of [[0, 0, 'ЗАБЫТАЯ', 'Ты пришла. Мы ждали.'], [40, 40, 'ЗАБЫТЫЙ', 'Здесь нет эфира. Здесь есть память.'], [-40, 30, 'ЗАБЫТЫЙ', 'Не смотри на нас.'], [20, 80, 'ЗАБЫТАЯ', 'Она ждёт у маяка.'], [-30, -20, 'ЗАБЫТЫЙ', 'Ты — это она.']]) {
        g.spawnEnemy(new Forgotten(g, x, z, { name: n, line, speed: 1.35 }));
      }
      for (const [x, z] of [[20, -20], [-20, 0], [10, 50], [-30, 80], [50, 60]]) g.spawnEnemy(new StaticBlob(g, x, z, { aggro: 40, hp: 140 }));
      g.spawnEnemy(new Whisper(g, 0, 40));
    });
  }

  lighthouse3() {
    const g = this.g;
    g.locked = true;
    this.f.lighthouse3 = true;
    g.audio.tape();
    g.dialogue([
      L('САША', 'Комната радиста. Кассеты, фотографии. На стене — наша с Даней фотография. Ему тут двенадцать лет.', C.sasha),
      L('ДАНИИЛ · ЗАПИСЬ', 'Я не могу уйти. Если я уйду — город исчезнет. Но я слышу тебя каждую ночь.', C.dan),
      L('АБОНЕНТ 0', 'Теперь ты знаешь всё. Осталась последняя ночь.', C.zero),
      L('ТОНЯ · РАЦИЯ', 'Саша, вытаскиваю тебя! Держись!', C.tonya),
    ]).then(() => {
      g.setMirror(false);
      g.locked = false;
    });
  }

  // ================= ночь 4 =================
  async night4() {
    const g = this.g;
    const P = g.city.points;
    await g.wait(1.2);
    await g.caption('НОЧЬ ЧЕТВЁРТАЯ', '«Тишина» · 4 сентября, 02:00');
    g.setSilence(true);
    g.locked = false;
    this.npc(P.ignat, { tint: 0x3a4250, name: 'ИГНАТ', yaw: Math.PI / 2 });
    this.talk(P.ignat, 2.8, 'Поговорить — Игнат', () => !this.f.ignat, () => this.talkIgnat());
    g.quest('ГОРОД БЕЗ ЗВУКА', 'Найди Игната у бара «Прилив»', P.ignat);
    for (const [x, z, line] of [[0, 0, 'Я не слышу. Я не слышу.'], [30, 40, 'Тишина — это тоже эфир.'], [-20, -40, 'Не уходи.'], [50, -20, 'Где ты?']]) {
      g.spawnEnemy(new Forgotten(g, x, z, { name: 'ЗАБЫТЫЙ', line }));
    }
    g.spawnEnemy(new StaticBlob(g, 10, 20, { aggro: 30 }));
    g.spawnEnemy(new StaticBlob(g, -30, 50, { aggro: 30 }));
    g.spawnEnemy(new StaticBlob(g, 40, -10, { aggro: 30 }));
    g.spawnEnemy(new Guard(g, P.guardPath));
    g.spawnEnemy(new Whisper(g, 20, 10));
    g.spawnEnemy(new Whisper(g, -30, 60));
    g.spawnEnemy(new Whisper(g, 40, -40));
    await g.until(() => this.f.ignat);
    g.quest('ГОРОД БЕЗ ЗВУКА', 'Верни память Елене — Забытая у дома на северо-западе', P.elena);
    g.ui.hint('В тишине Забытые видны только вблизи или под ГОЛОСОМ.', 8000);
    await g.until(() => this.f.elena);
    await g.dialogue([
      L('ИГНАТ · РАЦИЯ', 'Лена... Я вспомнил. Её смех. Её голос. Спасибо.', C.ignat),
      L('ИГНАТ · РАЦИЯ', 'Код лаборатории НИИ: 1994. Там протокол отключения. Иди.', C.ignat),
    ]);
    g.quest('ЯКОРЯ ПАМЯТИ', 'Собери якоря под ГОЛОСОМ или иди в лабораторию НИИ', P.niiTerminal);
    for (const a of this.items) if (a.type === 'anchor' && !a.taken) g.addMarker({ pos: a.pos, label: a.name, optional: true });
    g.ui.hint('Якоря видны только под ГОЛОСОМ. Собери все пять — и город вспомнит брата.', 9000);
    this.talk(P.niiTerminal, 2.6, 'Ввести код 1994', () => !this.f.lab, () => this.lab());
    await g.until(() => this.f.lab);
    await g.until(() => !g.locked);
    await this.endNight(4, 'Протокол отключения у тебя. Завтра в полночь — последний эфир.');
  }

  talkIgnat() {
    const g = this.g;
    const P = g.city.points;
    g.locked = true;
    g.dialogue([
      L('ИГНАТ', 'Саша?.. Тихо. Ты тоже слышишь? Нет. Ничего.', C.ignat),
      L('ИГНАТ', 'Я забыл её лицо. Три года. Жена. Елена. Я следователь, я должен помнить. А помню только, что она любила радио.', C.ignat),
      L('САША', 'Где она?', C.sasha),
      L('ИГНАТ', 'У нашего дома на северо-западе. Верни её — и я открою лабораторию НИИ.', C.ignat),
    ]).then(() => {
      this.f.ignat = true;
      g.locked = false;
      this.elena = g.spawnEnemy(new Forgotten(g, P.elena.x, P.elena.z, { name: 'ЕЛЕНА', line: 'Игнат... Я вспомнила. Передай ему: я всё ещё жду.', passive: true, tag: 'elena' }));
    });
  }

  lab() {
    const g = this.g;
    g.locked = true;
    this.f.lab = true;
    g.audio.tape();
    g.dialogue([
      L('ЛАБОРАТОРИЯ', '«Протокол отключения. Чтобы выключить "Зеркало", нужен голос того, кто остался в эфире. Или того, кто займёт его место».', C.dan),
      L('САША', 'Значит, либо Даня, либо я.', C.sasha),
      L('АБОНЕНТ 0', 'Или никто. Завтра в полночь. Последний эфир.', C.zero),
    ]).then(() => {
      g.locked = false;
    });
  }

  // ================= ночь 5 =================
  async night5() {
    const g = this.g;
    const P = g.city.points;
    await g.wait(1.2);
    await g.caption('НОЧЬ ПЯТАЯ', '«Последний эфир» · 5 сентября, 23:50');
    g.locked = false;
    this.npc(P.marta, { tint: 0x8a6f5a, glasses: true, bun: true, name: 'МАРТА', yaw: 0 });
    this.npc(T(-21, -54), { tint: 0x7a5aa8, glasses: true, name: 'ТОНЯ', yaw: 0 });
    this.npc(T(-29, -54), { tint: 0x3a4250, name: 'ИГНАТ', yaw: 0 });
    await g.dialogue([
      L('МАРТА', 'Они идут со всего города. Все, кто забыл.', C.marta),
      L('ТОНЯ', 'Я держу вторую частоту. Если город вспомнит — мы вытащим его.', C.tonya),
      L('ИГНАТ', 'Я держу дверь. Саша, в эфир — когда мы удержим станцию.', C.ignat),
      L('САША', 'Тогда держимся. Все вместе.', C.sasha),
    ]);
    g.quest('ШТУРМ СТАНЦИИ', 'Удержи станцию: город вспоминает', P.stationYard);
    const total = 4;
    for (let w = 0; w < total; w++) {
      this.wave(P.stationYard.x, P.stationYard.z, 4 + w, 16);
      const a = Math.random() * 6.28;
      g.spawnEnemy(new Forgotten(g, P.stationYard.x + Math.cos(a) * 18, P.stationYard.z + Math.sin(a) * 18, { speed: 1.25 }));
      if (w >= 2) g.spawnEnemy(new Guard(g, [T(-10, -46), T(-40, -46), T(-40, -56), T(-10, -56)]));
      g.spawnEnemy(new Whisper(g, P.stationYard.x + 14, P.stationYard.z + 14));
      g.ui.boss('ПАМЯТЬ ГОРОДА', (w + 1) / total);
      await g.wait(22);
    }
    const t0 = g.t;
    await g.until(() => !g.enemies.some((e) => e.targetable && e.dist(g.player.pos) < 45) || g.t - t0 > 40);
    g.ui.hideBoss();
    await g.dialogue([
      L('ТОНЯ', 'Город вспомнил! Они называют его имя! Саша, скорее — в эфир!', C.tonya),
      L('МАРТА', 'Микрофон ждёт. Что бы ты ни сказала — мы рядом.', C.marta),
    ]);
    this.talk(P.stationDoor, 2.6, 'Начать последний эфир', () => !this.f.final, () => this.final());
    g.quest('ПОСЛЕДНИЙ ЭФИР', 'Иди к двери станции', P.stationDoor);
    await g.until(() => this.f.final);
  }

  final() {
    const g = this.g;
    g.locked = true;
    this.f.final = true;
    g.ui.show('onair', true);
    const lines = [
      L('САША · ЭФИР', 'Говорит Поморск. 104 и 7. Сегодня я не одна.', C.sasha),
      L('АБОНЕНТ 0', 'Ты дошла. Двенадцать лет назад он остался в эфире, чтобы город не исчез. Теперь его очередь кончилась.', C.zero),
    ];
    if (g.stats.erased >= 6) {
      lines.push(L('АБОНЕНТ 0', 'Но ты растворила слишком многих. Город не вспомнит ни его, ни тебя.', C.zero));
      g.dialogue(lines).then(() => {
        g.ui.show('onair', false);
        g.finish('noise');
      });
      return;
    }
    const choices = ['Я останусь в эфире. Вместо него.', 'Я выключу передатчик. Город уедет, но будет жив.'];
    if (g.stats.anchors >= 5 && g.stats.trust >= 40) choices.push('Даня! Его зовут Даниил! Город, вспомни его!');
    const hasThird = this.tapes >= 8;
    if (hasThird) choices.push('7 и 3. Третья частота. Я знаю, кто всё начал.');
    lines.push(L('АБОНЕНТ 0', 'Кто-то должен остаться. Кто?', C.zero, choices));
    g.dialogue(lines).then((k) => {
      g.ui.show('onair', false);
      g.finish(hasThird && k === choices.length - 1 ? 'third' : k === 0 ? 'sacrifice' : k === 1 ? 'truth' : 'memory');
    });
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
        if (this.night === 1) {
          this.f.late = true;
          g.ui.toast('Слишком поздно');
          g.audio.alarm();
        }
      }
    }
    this.fireCd -= dt;
    if (this.fireCd <= 0 && this.night === 1) {
      for (const f of g.city.fires) {
        if (Math.hypot(p.pos.x - f.x, p.pos.z - f.z) < 1.5 * f.scale) {
          p.hurt(7, null);
          this.fireCd = 0.7;
          break;
        }
      }
    }
    const n = this.items.filter((a) => a.type === 'anchor' && a.taken).length + (this.cassette ? 1 : 0);
    if (n !== g.stats.anchors) {
      g.stats.anchors = n;
      g.ui.anchors(n, 5);
    }
    for (const a of this.items) {
      if (a.taken) continue;
      a.reveal = Math.max(0, a.reveal - dt * 0.7);
      const v = Math.min(1, a.reveal);
      a.mesh.visible = v > 0.02;
      a.mesh.material.opacity = v;
      a.mesh.rotation.y += dt * 2;
      a.mesh.position.y = 0.9 + Math.sin(FX.time.value * 2) * 0.1;
    }
    if (this.dog) {
      if (this.dog.path && this.dog.path.length && this.dog.alive && !this.dog.target) {
        const nxt = this.dog.path.shift();
        this.dog.walkTo(nxt.x, nxt.z, 6);
      }
      if (this.f.dogCalled && !this.f.dogDone && !this.dog.alive) {
        this.f.dogDone = true;
        g.doneSide('Собака Марты');
        g.stats.trust = Math.min(100, g.stats.trust + 8);
        g.ui.say('МАРТА · РАЦИЯ', 'Пальма!.. Саша, спасибо. Она всё, что у меня осталось от прошлой жизни.');
        g.ui.toast('Побочное: Собака Марты');
      }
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
    if (this.elena && !this.f.elena && (this.elena.state === 'saved' || !this.elena.alive)) this.f.elena = true;
    if (this.fCross) this.once('forgot', () => this.fCross.dist(p.pos) < 13, 'Забытый. Он тебя не видит — он слышит. Удерживай ГОЛОС, чтобы вернуть ему память.');
    if (this.sA) this.once('static', () => this.sA.dist(p.pos) < 15 || this.sB.dist(p.pos) < 15, 'Помеха. ВИЗГ разбивает её. ГУЛ отбрасывает.');
    this.once('radio', () => g.city.radios.some((r) => r.pos.distanceTo(p.pos) < 5), 'Старый приёмник восстановит заряд и станет точкой перезаписи.');
    this.once('low', () => p.energy < 12, 'Заряд садится. Ищи старые приёмники или бей слабее.');
    this.once('void', () => Math.hypot(p.pos.x - g.city.VP.x, p.pos.z - g.city.VP.z) < 24, 'Белое пятно. Здесь город забыт. Ясность падает — не задерживайся.');
    this.once('guard', () => g.enemies.some((e) => e.kind === 'guard' && e.state !== 'ko' && e.dist(p.pos) < 22), 'Сторож. Он смотрит в свете фонаря. ГУЛ оглушает его — потом выруби.');
  }
}
