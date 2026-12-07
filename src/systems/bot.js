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
    const obj = g.ui.e['q-obj'].textContent;
    if (obj !== this.obj) {
      this.obj = obj;
      this.log('objective:', obj);
    }
    this.tickT = (this.tickT || 0) + dt;
    if (this.tickT > 3) {
      this.tickT = 0;
      this.log('tick', g.state, 'locked=' + g.locked, 'dlg=' + !!g.ui.dlg, 'ci=' + (g.currentInteract && g.currentInteract.label), 'lenya=' + (g.story.lenya ? g.story.lenya.state : '-'), 'grisha=' + !!g.story.flags.grishaFreed);
    }
    if (g.state !== 'play') return;
    if (g.ui.dlg) {
      this.dlgT += dt;
      if (this.dlgT > 0.6) {
        this.dlgT = 0;
        document.getElementById('dialogue').dispatchEvent(new Event('pointerdown'));
      }
      return;
    }
    if (g.locked) return;
    inp.held.mid = false;
    p.energy = p.maxEnergy;
    const j = g.city.jammer;
    if (j.active && this.obj.toLowerCase().includes('архив')) {
      this.tp(j.pos.x + 2.5, j.pos.z + 0.6);
      inp.pressed.low = true;
      return;
    }
    if (g.currentInteract) {
      const it = g.currentInteract;
      g.currentInteract = null;
      this.log('interact:', it.label);
      it.on();
      return;
    }
    let threat = null;
    let td = 1e9;
    for (const e of g.enemies) {
      if (!e.targetable || (e.kind !== 'static' && e.kind !== 'boss')) continue;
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
    this.idleT += dt;
    if (this.idleT > 4) {
      this.idleT = 0;
      this.log('idle: pos', p.pos.x.toFixed(1), p.pos.z.toFixed(1), 'enemies', g.enemies.length, 'markers', g.markers.length);
    }
  }
}
