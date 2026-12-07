import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const IDS = ['hud', 'menu', 'pause', 'end', 'q-title', 'q-obj', 'q-timer', 'b-hp', 'b-en', 'noise', 'freq', 'prompt', 'toast', 'hint', 'markers', 'boss', 'dialogue', 'd-who', 'd-wave', 'd-text', 'd-choices', 'd-next', 'onair', 'caption', 'end-title', 'end-text', 'end-stats', 'stick', 'q-night', 'anchors'];

export class UI {
  constructor() {
    this.e = {};
    for (const id of IDS) this.e[id] = $(id);
    this.freqEls = [...this.e.freq.querySelectorAll('.f')];
    this.hpFill = this.e['b-hp'].querySelector('i');
    this.enFill = this.e['b-en'].querySelector('i');
    this.noiseFill = this.e.noise.querySelector('i');
    this.bossFill = this.e.boss.querySelector('i');
    this.bossName = this.e.boss.querySelector('span');
    this.dlg = null;
    this.onTick = null;
    this.onPrompt = null;
    this._v = new THREE.Vector3();
    this.toastT = 0;
    this.hintT = 0;
    this.e.prompt.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (this.onPrompt) this.onPrompt();
    });
  }

  show(id, v) {
    this.e[id].classList.toggle('hidden', !v);
  }

  quest(title, text) {
    this.e['q-title'].textContent = title;
    this.e['q-obj'].textContent = text;
  }

  timer(text) {
    this.e['q-timer'].textContent = text;
  }

  bars(hp, en, noise, low) {
    this.hpFill.style.transform = `scaleX(${Math.max(0, Math.min(1, hp))})`;
    this.enFill.style.transform = `scaleX(${Math.max(0, Math.min(1, en))})`;
    this.noiseFill.style.width = `${Math.max(0, Math.min(1, noise)) * 100}%`;
    this.e['b-en'].classList.toggle('low', !!low);
  }

  flashEnergy() {
    this.e['b-en'].classList.add('low');
    clearTimeout(this._fl);
    this._fl = setTimeout(() => this.e['b-en'].classList.remove('low'), 500);
  }

  freq(i) {
    this.freqEls.forEach((el, k) => el.classList.toggle('on', k === i));
  }

  prompt(label) {
    const el = this.e.prompt;
    if (!label) {
      el.classList.add('hidden');
      return;
    }
    const key = '<kbd>E</kbd>';
    if (el.dataset.l !== label) {
      el.dataset.l = label;
      el.innerHTML = key + label;
    }
    el.classList.remove('hidden');
  }

  toast(text, ms = 2600) {
    const el = this.e.toast;
    el.textContent = text;
    el.classList.remove('hidden');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => el.classList.add('hidden'), ms);
  }

  hint(text, ms = 6000) {
    const el = this.e.hint;
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => el.classList.add('hidden'), ms);
  }

  say(name, text) {
    this.hint(`${name}: ${text}`, 6000);
  }

  boss(name, k) {
    this.e.boss.classList.remove('hidden');
    this.bossName.textContent = name;
    this.bossFill.style.transform = `scaleX(${Math.max(0, Math.min(1, k))})`;
  }

  hideBoss() {
    this.e.boss.classList.add('hidden');
  }

  caption(title, sub, ms = 3200) {
    return new Promise((res) => {
      const el = this.e.caption;
      el.innerHTML = title + (sub ? `<small>${sub}</small>` : '');
      el.classList.remove('hidden');
      setTimeout(() => {
        el.classList.add('hidden');
        res();
      }, ms);
    });
  }

  markers(list, camera, w, h) {
    const root = this.e.markers;
    while (root.children.length < list.length) {
      const d = document.createElement('div');
      d.className = 'mk';
      d.innerHTML = '<i></i><span></span>';
      root.appendChild(d);
    }
    for (let i = 0; i < root.children.length; i++) {
      const d = root.children[i];
      const m = list[i];
      if (!m) {
        d.style.display = 'none';
        continue;
      }
      d.style.display = '';
      d.classList.toggle('opt', !!m.optional);
      const v = this._v.copy(m.pos);
      v.y += 2.2;
      v.project(camera);
      let x = v.x;
      let y = v.y;
      const behind = v.z > 1;
      if (behind) {
        x = -x;
        y = -y;
      }
      const k = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.82);
      if (behind || k > 1) {
        x /= k || 1;
        y /= k || 1;
      }
      d.style.transform = `translate(${(x * 0.5 + 0.5) * w}px,${(-y * 0.5 + 0.5) * h}px)`;
      d.lastChild.textContent = m.label ? `${m.label} · ${Math.round(m.dist)} м` : `${Math.round(m.dist)} м`;
    }
  }

  setNight(t) {
    this.e['q-night'].textContent = t;
  }

  anchors(n, total) {
    this.e.anchors.textContent = `ЯКОРЯ ПАМЯТИ ${n}/${total}`;
  }

  menuContinue(label) {
    const b = document.getElementById('btn-continue');
    b.textContent = label;
    b.classList.remove('hidden');
  }

  end(title, text, rows, nextLabel, onNext) {
    this.e['end-title'].textContent = title;
    this.e['end-text'].textContent = text;
    this.e['end-stats'].innerHTML = rows.map((r) => `<span>${r[0]}</span><b>${r[1]}</b>`).join('');
    const nb = document.getElementById('btn-next');
    const rb = document.getElementById('btn-restart');
    if (nextLabel) {
      nb.textContent = nextLabel;
      nb.classList.remove('hidden');
      rb.classList.add('hidden');
      nb.onclick = onNext;
    } else {
      nb.classList.add('hidden');
      rb.classList.remove('hidden');
    }
    this.show('end', true);
  }

  dialogue(lines) {
    if (this._finish) this._finish();
    return new Promise((resolve) => {
      const D = this.e;
      const box = D.dialogue;
      const wave = D['d-wave'].getContext('2d');
      box.classList.remove('hidden');
      let i = 0;
      let typing = false;
      let full = '';
      let shown = 0;
      let t = 0;
      let result = 0;
      let waitChoice = false;
      let color = '#59f3ff';
      const finish = () => {
        box.classList.add('hidden');
        window.removeEventListener('keydown', onKey);
        box.removeEventListener('pointerdown', onTap);
        D['d-choices'].innerHTML = '';
        this.dlg = null;
        this._finish = null;
        resolve(result);
      };
      this._finish = finish;
      const advance = () => {
        if (waitChoice) return;
        i++;
        if (i >= lines.length) finish();
        else show(i);
      };
      const next = () => {
        if (typing) {
          typing = false;
          D['d-text'].textContent = full;
          if (lines[i].choices) offer();
          return;
        }
        advance();
      };
      const offer = () => {
        waitChoice = true;
        D['d-next'].classList.add('hidden');
        lines[i].choices.forEach((c, k) => {
          const b = document.createElement('button');
          b.textContent = `${k + 1}. ${c}`;
          b.addEventListener('pointerdown', (ev) => {
            ev.stopPropagation();
            result = k;
            waitChoice = false;
            advance();
          });
          D['d-choices'].appendChild(b);
        });
      };
      const show = (n) => {
        const ln = lines[n];
        color = ln.color || '#59f3ff';
        D['d-who'].textContent = ln.who;
        D['d-who'].style.color = color;
        full = ln.text;
        shown = 0;
        t = 0;
        typing = true;
        D['d-text'].textContent = '';
        D['d-choices'].innerHTML = '';
        D['d-next'].classList.toggle('hidden', !!ln.choices);
      };
      const onTap = (ev) => {
        ev.preventDefault();
        next();
      };
      const onKey = (ev) => {
        if (['Space', 'Enter', 'KeyE'].includes(ev.code)) {
          ev.preventDefault();
          next();
        } else if (waitChoice && /^Digit[1-3]$/.test(ev.code)) {
          const b = D['d-choices'].children[+ev.code.slice(5) - 1];
          if (b) b.dispatchEvent(new Event('pointerdown'));
        }
      };
      box.addEventListener('pointerdown', onTap);
      window.addEventListener('keydown', onKey);
      this.dlg = {
        update: (dt) => {
          const now = performance.now() * 0.001;
          if (typing) {
            t += dt * 50;
            const n = Math.min(full.length, Math.floor(t));
            if (n !== shown) {
              shown = n;
              D['d-text'].textContent = full.slice(0, n);
              if (n % 3 === 0 && this.onTick) this.onTick();
            }
            if (shown >= full.length) {
              typing = false;
              if (lines[i].choices) offer();
            }
          }
          wave.clearRect(0, 0, 200, 32);
          wave.strokeStyle = color;
          wave.lineWidth = 2;
          wave.beginPath();
          const env = typing ? 1 : 0.22;
          for (let x = 0; x <= 200; x += 2) {
            const y = 16 + Math.sin(x * 0.18 + now * 14) * (3 + Math.sin(x * 0.05 + now * 3) * 7) * env * Math.sin((Math.PI * x) / 200);
            if (x === 0) wave.moveTo(x, y);
            else wave.lineTo(x, y);
          }
          wave.stroke();
        },
      };
      show(0);
    });
  }
}
