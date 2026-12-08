export class Bot {
  constructor(g) {
    this.g = g;
    this.obj = '';
    this.dlgT = 0;
    this.t = 0;
    this.idleT = 0;
  }

  log(...a) {
    this.g.dbg('BOT', a);
  }

  tp(x, z) {
    const p = this.g.player;
    p.pos.set(x, 0, z);
    p.vel.set(0, 0, 0);
  }

  update(dt) {
    const g = this.g;
    const p = g.player;
    const inp = g.input;
    this.t += dt;
    this.frames = (this.frames || 0) + 1;
    if (g.flags.includes('maptest')) {
      if (this.frames % 900 === 0) g.openMap();
      if (this.frames % 900 === 20) g.closeMap();
    }
    if (g.flags.includes('ridetest') && this.frames === 500) g.ride(g.city.tram.stops[2]);
    const obj = g.ui.e['q-obj'].textContent;
    if (obj !== this.obj) {
      this.obj = obj;
      this.log('objective:', obj);
    }
    this.tickT = (this.tickT || 0) + dt;
    if (this.tickT > 3) {
      this.tickT = 0;
      this.log('tick', g.state, 'locked=' + g.locked, 'dlg=' + !!g.ui.dlg, 'ci=' + (g.currentInteract && g.currentInteract.label), 'lenya=' + (g.story.lenya ? g.story.lenya.state : '-'), 'grisha=' + !!g.story.f.grishaFreed);
    }
    if (g.state === 'nightend') {
      const b = document.getElementById('btn-next');
      if (b && !b.classList.contains('hidden')) {
        this.log('next night');
        b.click();
      }
      return;
    }
    if (g.state !== 'play') return;
    if (g.ui.dlg) {
      this.dlgT += dt;
      if (this.dlgT > 0.6) {
        this.dlgT = 0;
        const c = document.querySelector('#d-choices button');
        if (c) c.dispatchEvent(new Event('pointerdown'));
        else document.getElementById('dialogue').dispatchEvent(new Event('pointerdown'));
      }
      return;
    }
    if (g.locked) return;
    inp.held.mid = false;
    p.energy = p.maxEnergy;
    if (g.flags.includes('sidetest')) {
      const P = g.city.points;
      const st = g.story;
      let side = null;
      if (g.night === 1 && st.f.broadcast && !st.f.ferry) side = P.ferry;
      else if (g.night === 1 && st.f.broadcast && !st.f.dogCalled) side = P.dog;
      else if (g.night === 2 && st.ant !== undefined && st.ant < 3) side = P.antennas.find((q, i) => !st.f['ant' + i]);
      if (side) {
        this.tp(side.x + 1, side.z + 1);
        if (g.currentInteract && !g.currentInteract.label.startsWith('Трамвай')) {
          const it = g.currentInteract;
          g.currentInteract = null;
          this.log('side interact:', it.label);
          it.on();
        }
        return;
      }
    }
    const m0 = g.markers.find((x) => !x.optional);
    const j = g.city.jammers.find((x) => x.active && (x.pos.distanceTo(p.pos) < 45 || (m0 && x.pos.distanceTo(m0.pos) < 45)));
    if (j) {
      this.tp(j.pos.x + 2.5, j.pos.z + 0.6);
      inp.pressed.low = true;
      return;
    }
    if (g.currentInteract && !g.currentInteract.label.startsWith('Трамвай')) {
      const it = g.currentInteract;
      g.currentInteract = null;
      this.log('interact:', it.label);
      it.on();
      return;
    }
    let threat = null;
    let td = 1e9;
    for (const e of g.enemies) {
      if (!e.targetable || (e.kind !== 'static' && e.kind !== 'boss' && e.kind !== 'whisper')) continue;
      const d = e.dist(p.pos);
      if (d < 14 && d < td) {
        td = d;
        threat = e;
      }
    }
    if (threat) {
      g.cam.yaw = Math.atan2(p.pos.x - threat.pos.x, p.pos.z - threat.pos.z);
      inp.pressed.high = true;
      this.idleT = 0;
      return;
    }
    if (this.obj.startsWith('Вытащи')) {
      const len = g.story.lenya;
      if (len && len.targetable) {
        this.tp(len.pos.x + 1.6, len.pos.z + 1.6);
        inp.held.mid = true;
        return;
      }
    }
    const f = g.nearestForgotten(p.pos, 10);
    if (f) {
      inp.held.mid = true;
      this.idleT = 0;
      return;
    }
    if (this.obj.includes('НИИ') && g.story.niiClear && g.story.niiClear()) {
      const t = g.city.points.niiTerminal;
      this.tp(t.x + 0.9, t.z + 0.9);
      this.idleT = 0;
      return;
    }
    const door = g.city.warehouseDoor;
    if (!door.broken && this.obj.toLowerCase().includes('склад')) {
      this.tp(door.mesh.position.x - 2.5, door.mesh.position.z);
      inp.pressed.low = true;
      return;
    }
    const m = g.markers.find((x) => !x.optional);
    if (m) {
      if (this.obj.startsWith('Выйди')) this.tp(22.5, 56);
      else this.tp(m.pos.x + 0.8, m.pos.z + 0.8);
      this.idleT = 0;
      return;
    }
    const boss = g.enemies.find((e) => e.kind === 'boss' && e.alive);
    if (boss) {
      this.tp(boss.pos.x + 4, boss.pos.z + 2);
      this.idleT = 0;
      return;
    }
    this.idleT += dt;
    if (this.idleT > 4) {
      this.idleT = 0;
      this.log('idle: pos', p.pos.x.toFixed(1), p.pos.z.toFixed(1), 'enemies', g.enemies.length, 'markers', g.markers.length);
    }
  }
}
