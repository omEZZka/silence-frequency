export class AudioSys {
  constructor() {
    this.ctx = null;
    this.on = false;
    this.mood = { combat: 0, tension: 0 };
    this.nextBar = 0;
    this.nextBeat = 0;
    this.beat = 0;
    this.chord = 0;
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try {
      ctx = new AC();
    } catch (e) {
      return;
    }
    this.ctx = ctx;
    this.on = true;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.9;
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.noise = this.noiseBuf(2);
    this.buildAmbient();
    this.buildBeam();
    this.buildLoops();
    this.nextBar = ctx.currentTime + 0.6;
    this.nextBeat = ctx.currentTime + 0.6;
  }

  noiseBuf(sec) {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  loopNoise(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start();
    return s;
  }

  buildAmbient() {
    const ctx = this.ctx;
    const rain = this.loopNoise(this.noise);
    const rh = ctx.createBiquadFilter();
    rh.type = 'highpass';
    rh.frequency.value = 1500;
    const rl = ctx.createBiquadFilter();
    rl.type = 'lowpass';
    rl.frequency.value = 8000;
    const rg = ctx.createGain();
    rg.gain.value = 0.045;
    rain.connect(rh);
    rh.connect(rl);
    rl.connect(rg);
    rg.connect(this.master);

    const sea = this.loopNoise(this.noise);
    const sl = ctx.createBiquadFilter();
    sl.type = 'lowpass';
    sl.frequency.value = 420;
    const sg = ctx.createGain();
    sg.gain.value = 0.09;
    sea.connect(sl);
    sl.connect(sg);
    sg.connect(this.master);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lg = ctx.createGain();
    lg.gain.value = 0.05;
    lfo.connect(lg);
    lg.connect(sg.gain);
    lfo.start();

    const dg = ctx.createGain();
    dg.gain.value = 0.05;
    const dl = ctx.createBiquadFilter();
    dl.type = 'lowpass';
    dl.frequency.value = 170;
    dl.connect(dg);
    dg.connect(this.master);
    for (const f of [55, 55.45, 82.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(dl);
      o.start();
    }
    const dlfo = ctx.createOscillator();
    dlfo.frequency.value = 0.05;
    const dlg = ctx.createGain();
    dlg.gain.value = 60;
    dlfo.connect(dlg);
    dlg.connect(dl.frequency);
    dlfo.start();
  }

  buildBeam() {
    const ctx = this.ctx;
    this.beamGain = ctx.createGain();
    this.beamGain.gain.value = 0;
    this.beamGain.connect(this.sfxBus);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.2;
    const vg = ctx.createGain();
    vg.gain.value = 3;
    vib.connect(vg);
    vib.start();
    [220, 277.18, 329.63, 440].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      vg.connect(o.frequency);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = [700, 1150, 2600, 900][i];
      bp.Q.value = 4;
      const g = ctx.createGain();
      g.gain.value = 0.5;
      o.connect(bp);
      bp.connect(g);
      g.connect(this.beamGain);
      o.start();
    });
    const n = this.loopNoise(this.noise);
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 1800;
    nf.Q.value = 1;
    const ng = ctx.createGain();
    ng.gain.value = 0.25;
    n.connect(nf);
    nf.connect(ng);
    ng.connect(this.beamGain);
  }

  buildLoops() {
    const ctx = this.ctx;
    const crack = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = crack.getChannelData(0);
    for (let n = 0; n < 260; n++) {
      const at = (Math.random() * (d.length - 2000)) | 0;
      const amp = Math.random() ** 2;
      for (let i = 0; i < 1500; i++) d[at + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / 220);
    }
    const fire = this.loopNoise(crack);
    const fl = ctx.createBiquadFilter();
    fl.type = 'lowpass';
    fl.frequency.value = 2600;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0;
    fire.connect(fl);
    fl.connect(this.fireGain);
    this.fireGain.connect(this.master);
    const rumble = this.loopNoise(this.noise);
    const rlf = ctx.createBiquadFilter();
    rlf.type = 'lowpass';
    rlf.frequency.value = 180;
    const rlg = ctx.createGain();
    rlg.gain.value = 0.5;
    rumble.connect(rlf);
    rlf.connect(rlg);
    rlg.connect(this.fireGain);

    const es = this.loopNoise(this.noise);
    const ef = ctx.createBiquadFilter();
    ef.type = 'bandpass';
    ef.frequency.value = 3200;
    ef.Q.value = 2.5;
    this.enemyGain = ctx.createGain();
    this.enemyGain.gain.value = 0;
    es.connect(ef);
    ef.connect(this.enemyGain);
    this.enemyGain.connect(this.master);
    const trem = ctx.createOscillator();
    trem.frequency.value = 17;
    const tg = ctx.createGain();
    tg.gain.value = 0.02;
    trem.connect(tg);
    tg.connect(this.enemyGain.gain);
    trem.start();
  }

  setMuffle(on) {
    if (!this.on || this.muffled === on) return;
    this.muffled = on;
    this.master.gain.setTargetAtTime(on ? 0.12 : 0.9, this.ctx.currentTime, 0.4);
  }

  setLoops(fire, enemy) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    this.fireGain.gain.setTargetAtTime(fire * 0.5, t, 0.2);
    this.enemyGain.gain.setTargetAtTime(enemy * 0.07, t, 0.15);
  }

  beam(on) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    this.beamGain.gain.cancelScheduledValues(t);
    this.beamGain.gain.setTargetAtTime(on ? 0.11 : 0, t, on ? 0.05 : 0.08);
  }

  tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.on) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  burstNoise(dur, vol, type, freq, q = 1, delay = 0) {
    if (!this.on) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  bell(f, delay, dur, vol) {
    if (!this.on) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    for (const [m, v] of [[1, vol], [2.01, vol * 0.3]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * m;
      const g = ctx.createGain();
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.sfxBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  pulseLow() {
    this.tone('sine', 95, 32, 0.7, 0.9);
    this.tone('triangle', 180, 40, 0.35, 0.35);
    this.burstNoise(0.5, 0.5, 'lowpass', 320);
  }

  bolt() {
    this.tone('sawtooth', 2100, 260, 0.16, 0.22);
    this.burstNoise(0.14, 0.28, 'highpass', 3200);
  }

  hit() {
    this.burstNoise(0.14, 0.4, 'bandpass', 900, 1.2);
  }

  hurt() {
    this.tone('sine', 140, 50, 0.3, 0.7);
    this.burstNoise(0.25, 0.4, 'lowpass', 700);
  }

  save() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.12, 1.4, 0.2));
  }

  dissolve() {
    this.burstNoise(0.7, 0.5, 'bandpass', 1800, 0.7);
    this.tone('sawtooth', 900, 60, 0.6, 0.18);
  }

  ring() {
    for (let k = 0; k < 2; k++) {
      this.tone('square', 440, 440, 0.4, 0.08, k * 0.9);
      this.tone('square', 480, 480, 0.4, 0.08, k * 0.9);
    }
  }

  staticBurst(dur = 0.5, vol = 0.35) {
    this.burstNoise(dur, vol, 'bandpass', 2400, 0.6);
  }

  click() {
    this.tone('square', 880, 660, 0.04, 0.08);
  }

  tick() {
    this.tone('square', 1400 + Math.random() * 400, 1200, 0.018, 0.025);
  }

  thunder(delay) {
    this.burstNoise(3.2, 0.7, 'lowpass', 160, 0.5, delay);
    this.burstNoise(0.5, 0.4, 'lowpass', 900, 0.5, delay);
  }

  step(vol) {
    this.burstNoise(0.06, 0.1 * vol, 'lowpass', 700 + Math.random() * 500);
  }

  doorBreak() {
    this.tone('sine', 120, 30, 0.6, 1);
    this.burstNoise(0.6, 0.8, 'lowpass', 1200);
    this.burstNoise(0.3, 0.4, 'highpass', 2500, 1, 0.05);
  }

  explode() {
    this.tone('sine', 160, 25, 0.9, 1);
    this.burstNoise(1.0, 0.9, 'lowpass', 900);
  }

  checkpoint() {
    this.bell(392, 0, 1.2, 0.18);
    this.bell(587.33, 0.15, 1.4, 0.18);
    this.bell(783.99, 0.3, 1.8, 0.16);
  }

  tape() {
    this.burstNoise(1.2, 0.3, 'bandpass', 1200, 0.8);
    this.tone('sine', 60, 58, 1.2, 0.25);
  }

  alarm() {
    this.tone('square', 620, 620, 0.18, 0.12);
    this.tone('square', 465, 465, 0.18, 0.12, 0.2);
  }

  playChord(t) {
    const ctx = this.ctx;
    const chords = [
      [110, 164.81, 220, 261.63, 329.63],
      [87.31, 130.81, 174.61, 220, 329.63],
      [73.42, 146.83, 220, 261.63, 349.23],
      [82.41, 123.47, 164.81, 220, 293.66],
    ];
    const ch = chords[this.chord++ % chords.length];
    for (const f of ch) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.value = f * 1.004;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.03, t + 2.4);
      g.gain.linearRampToValueAtTime(0.0001, t + 7.5);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700 + this.mood.tension * 900;
      o.connect(lp);
      o2.connect(lp);
      lp.connect(g);
      g.connect(this.musicBus);
      o.start(t);
      o2.start(t);
      o.stop(t + 7.6);
      o2.stop(t + 7.6);
    }
  }

  playBeat(t, i) {
    const c = this.mood.combat;
    if (c < 0.05) return;
    const ctx = this.ctx;
    const root = [55, 43.65, 36.71, 41.2][(this.chord + 3) % 4];
    if (i % 2 === 0) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = root;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(500, t);
      lp.frequency.exponentialRampToValueAtTime(120, t + 0.18);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16 * c, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(lp);
      lp.connect(g);
      g.connect(this.musicBus);
      o.start(t);
      o.stop(t + 0.25);
    }
    if (i % 4 === 0) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.3 * c, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g);
      g.connect(this.musicBus);
      o.start(t);
      o.stop(t + 0.2);
    }
    if (i % 4 === 2) {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 6000;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.05 * c, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      s.connect(f);
      f.connect(g);
      g.connect(this.musicBus);
      s.start(t, Math.random());
      s.stop(t + 0.08);
    }
  }

  update(dt, mood) {
    if (!this.on) return;
    const now = this.ctx.currentTime;
    this.mood.combat += (mood.combat - this.mood.combat) * Math.min(1, dt * 1.5);
    this.mood.tension += (mood.tension - this.mood.tension) * Math.min(1, dt * 0.8);
    if (this.nextBar < now) this.nextBar = now + 0.05;
    while (this.nextBar < now + 0.3) {
      this.playChord(this.nextBar);
      this.nextBar += 6;
    }
    const step = 60 / 112 / 2;
    if (this.nextBeat < now) this.nextBeat = now + 0.05;
    while (this.nextBeat < now + 0.2) {
      this.playBeat(this.nextBeat, this.beat++);
      this.nextBeat += step;
    }
  }
}
