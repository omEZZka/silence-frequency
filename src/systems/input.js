export class Input {
  constructor(canvas, stick, knob) {
    this.canvas = canvas;
    this.stickEl = stick;
    this.knobEl = knob;
    this.move = { x: 0, y: 0 };
    this.lookDX = 0;
    this.lookDY = 0;
    this.zoom = 0;
    this.pressed = { low: false, mid: false, high: false, dodge: false, interact: false, pause: false };
    this.held = { low: false, mid: false, high: false };
    this.keys = new Set();
    this.look = new Map();
    this.stickId = null;
    this.stickOrigin = null;
    this.touchMove = null;
    this.slow = false;
    this.isTouch = false;

    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.moveP(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => {
      this.zoom += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.key(e, true));
    window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.held.low = this.held.mid = this.held.high = false;
      this.look.clear();
    });
  }

  down(e) {
    if (e.pointerType === 'touch') this.isTouch = true;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      /* ignore */
    }
    const left = e.clientX < window.innerWidth * 0.45;
    if (e.pointerType === 'touch' && left && this.stickId === null) {
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.touchMove = { x: 0, y: 0 };
      const r = this.stickEl.offsetWidth / 2;
      this.stickEl.style.left = `${e.clientX - r}px`;
      this.stickEl.style.top = `${e.clientY - r}px`;
      this.stickEl.style.bottom = 'auto';
      this.setKnob(0, 0);
    } else {
      this.look.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }

  moveP(e) {
    if (e.pointerId === this.stickId) {
      const R = Math.min(window.innerWidth, window.innerHeight) * 0.11;
      let dx = (e.clientX - this.stickOrigin.x) / R;
      let dy = (e.clientY - this.stickOrigin.y) / R;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      this.touchMove = { x: dx, y: -dy };
      this.setKnob(dx * R, dy * R);
    } else if (this.look.has(e.pointerId)) {
      const p = this.look.get(e.pointerId);
      this.lookDX += e.clientX - p.x;
      this.lookDY += e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
    }
  }

  up(e) {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.touchMove = null;
      this.stickEl.style.left = '';
      this.stickEl.style.top = '';
      this.stickEl.style.bottom = '';
      this.setKnob(0, 0);
    }
    this.look.delete(e.pointerId);
  }

  setKnob(x, y) {
    this.knobEl.style.transform = `translate(${x}px, ${y}px)`;
  }

  key(e, down) {
    const c = e.code;
    if (down) {
      if (this.keys.has(c)) return;
      this.keys.add(c);
      switch (c) {
        case 'Digit1':
        case 'KeyJ':
          this.pressed.low = true;
          this.held.low = true;
          break;
        case 'Digit2':
        case 'KeyK':
          this.pressed.mid = true;
          this.held.mid = true;
          break;
        case 'Digit3':
        case 'KeyL':
          this.pressed.high = true;
          this.held.high = true;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
        case 'Space':
          this.pressed.dodge = true;
          break;
        case 'KeyE':
        case 'KeyF':
        case 'Enter':
          this.pressed.interact = true;
          break;
        case 'Escape':
        case 'KeyP':
          this.pressed.pause = true;
          break;
        default:
          break;
      }
    } else {
      this.keys.delete(c);
      switch (c) {
        case 'Digit1':
        case 'KeyJ':
          this.held.low = false;
          break;
        case 'Digit2':
        case 'KeyK':
          this.held.mid = false;
          break;
        case 'Digit3':
        case 'KeyL':
          this.held.high = false;
          break;
        default:
          break;
      }
    }
  }

  bindButton(el, name, hold) {
    const down = (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.pressed[name] = true;
      if (hold) this.held[name] = true;
      el.classList.add('press');
    };
    const up = (e) => {
      e.stopPropagation();
      if (hold) this.held[name] = false;
      el.classList.remove('press');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  update() {
    let x = 0;
    let y = 0;
    if (this.touchMove) {
      x = this.touchMove.x;
      y = this.touchMove.y;
    } else {
      const k = this.keys;
      if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
      const m = Math.hypot(x, y);
      if (m > 0) {
        x /= m;
        y /= m;
        if (k.has('KeyC')) {
          x *= 0.45;
          y *= 0.45;
        }
      }
    }
    this.move.x = x;
    this.move.y = y;
  }

  endFrame() {
    for (const k in this.pressed) this.pressed[k] = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.zoom = 0;
  }
}
