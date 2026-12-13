/* ================= CITY: the sound of the city =================
   (Ported from City 0.7 onto Sunder's sound.) Sunder already does footsteps, fights, water and the birds and crickets;
   this adds the city on top: engines and tyres for the cars nearby (yours loudest), horns, crashes, the traffic rumble and
   wind between the buildings, sizzling hot dog carts, fountains, the crossing signals ticking at the corners, a siren
   somewhere far off, and people talking as they pass. Sounds sit in the world (Web Audio panners) and the ears are
   at your head, turned the way the camera looks; with the camera behind your shoulder, at the camera. */
const CSound = {
  ctx: null, master: null, bus: {}, ear: new V3(), earF: new V3(0, 0, -1), _noise: null, _brown: null,
  ensure() {
    if (this.ctx) return this.ctx;
    if (!SFX.ctx) return null; const ctx = this.ctx = SFX.ctx;
    this.master = ctx.createGain(); this.master.gain.value = 1; this.master.connect(SFX.out);
    // the street echo: buildings either side throw sound back
    const verb = ctx.createConvolver(); verb.buffer = this.impulse(1.6); const vg = ctx.createGain(); vg.gain.value = 0.45; verb.connect(vg); vg.connect(this.master);
    const sends = { sfx: 0.22, amb: 0 };
    for (const k of ['sfx', 'amb']) {
      const g = this.bus[k] = ctx.createGain(); g.connect(this.master);
      if (sends[k]) { const s = ctx.createGain(); s.gain.value = sends[k]; g.connect(s); s.connect(verb); }
    }
    this.volumes();
    return ctx;
  },
  volumes() { if (!this.ctx) return; const t = this.ctx.currentTime; this.bus.sfx.gain.setTargetAtTime(SFX.muted ? 0 : SFX.vols.fx * 0.9, t, 0.1); this.bus.amb.gain.setTargetAtTime(SFX.muted ? 0 : Math.min(1, SFX.vols.amb * 3), t, 0.1); },
  running() { return this.ctx && this.ctx.state === 'running'; },
  impulse(sec) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 4.2) * 0.35 * Math.min(1, t / 0.02); }
      for (const [t, a] of [[0.019, 0.5], [0.031, 0.35], [0.047 + c * 0.006, 0.4], [0.071, 0.25], [0.094 - c * 0.008, 0.2]]) d[Math.floor(t * ctx.sampleRate)] += a * (c ? 0.9 : 1);
    }
    return b;
  },
  clip(name) { const a = SFX.banks[name]; return a && a.length ? a[Math.floor(Math.random() * a.length)] : null; },
  noise() {
    if (this._noise) return this._noise;
    const ctx = this.ctx, b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return (this._noise = b);
  },
  brown() {
    if (this._brown) return this._brown;
    const ctx = this.ctx, b = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = b.getChannelData(0);
    let y = 0; for (let i = 0; i < d.length; i++) { y = (y + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = y * 3.5; }
    return (this._brown = b);
  },
  panner(p) {
    const pan = this.ctx.createPanner();
    pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = 2.2; pan.rolloffFactor = 1.1; pan.maxDistance = 200;
    this.place(pan, p); return pan;
  },
  place(pan, p) { if (pan.positionX) { pan.positionX.value = p.x; pan.positionY.value = p.y; pan.positionZ.value = p.z; } else pan.setPosition(p.x, p.y, p.z); },
  far(p, max) { return p && Math.hypot(p.x - this.ear.x, p.z - this.ear.z) > max; },
  play(name, p, o = {}) {
    if (!this.running()) return null;
    if (p && this.far(p, o.max || 50)) return null;
    const buf = this.clip(name); if (!buf) return null;
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = buf;
    src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.vary == null ? 0.12 : o.vary));
    const g = ctx.createGain(); g.gain.value = (o.vol == null ? 1 : o.vol) * (1 + (Math.random() - 0.5) * 0.2);
    let tail = g;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; g.connect(f); tail = f; }
    src.connect(g);
    if (p) { const pan = this.panner(p); tail.connect(pan); pan.connect(this.bus[o.bus || 'sfx']); src.onended = () => { try { pan.disconnect(); } catch (e) { } }; }
    else tail.connect(this.bus[o.bus || 'sfx']);
    src.start(ctx.currentTime + (o.delay || 0));
    return src;
  },
  // a looping source whose loudness (and place) the game sets every frame
  loop(make, p, bus) {
    const ctx = this.ctx, g = ctx.createGain(); g.gain.value = 0;
    const pan = p ? this.panner(p) : null; if (pan) { g.connect(pan); pan.connect(this.bus[bus || 'sfx']); } else g.connect(this.bus[bus || 'amb']);
    const L = { g, pan, nodes: make(g) || [], vol: 0,
      set(v, tc) { v = Math.max(0, v); if (Math.abs(v - this.vol) < 0.002) return; this.vol = v; g.gain.setTargetAtTime(v, ctx.currentTime, tc || 0.15); },
      at(q) { if (pan) CSound.place(pan, q); },
      stop() { for (const n of this.nodes) { try { n.stop(); } catch (e) { } } try { g.disconnect(); if (pan) pan.disconnect(); } catch (e) { } } };
    return L;
  },
  noiseSrc(brown) { const s = this.ctx.createBufferSource(); s.buffer = brown ? this.brown() : this.noise(); s.loop = true; s.start(this.ctx.currentTime, Math.random() * 2); return s; },
  filter(type, f, q) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; },
  chain(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[0]; },
  tone(p, o) {
    if (!this.running() || p && this.far(p, o.max || 80)) return;
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0), g = ctx.createGain(), v = o.vol || 0.3;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + (o.att || 0.01)); g.gain.setValueAtTime(v, t + o.dur - (o.rel || 0.04)); g.gain.linearRampToValueAtTime(0, t + o.dur);
    let tail = g;
    if (o.lp) { const f = this.filter('lowpass', o.lp, 0.7); g.connect(f); tail = f; }
    if (p) { const pan = this.panner(p); tail.connect(pan); pan.connect(this.bus[o.bus || 'sfx']); } else tail.connect(this.bus[o.bus || 'sfx']);
    for (const f of o.freqs) { const os = ctx.createOscillator(); os.type = o.type || 'square'; os.frequency.setValueAtTime(f, t); if (o.bend) os.frequency.linearRampToValueAtTime(f * o.bend, t + o.dur); os.connect(g); os.start(t); os.stop(t + o.dur + 0.05); }
  },
  // the ears: at your head looking where the camera looks (from overhead), or at the camera itself (behind the shoulder)
  listen() {
    if (!this.ctx) return; const L = this.ctx.listener, c = me(), u = G.camU || 0, cam = camera.position, t = this.ctx.currentTime;
    const hx = c ? c.pos.x : cam.x, hy = c ? (c.gyS || c.groundY || 0) + 1.6 : cam.y, hz = c ? c.pos.z : cam.z;
    const p = this.ear.set(hx + (cam.x - hx) * u, hy + (cam.y - hy) * u, hz + (cam.z - hz) * u);
    const cy = G.camYaw || 0, f = this.earF.set(-Math.sin(cy), 0, -Math.cos(cy));
    if (L.positionX) { L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02); L.forwardX.setTargetAtTime(f.x, t, 0.02); L.forwardY.setTargetAtTime(0, t, 0.02); L.forwardZ.setTargetAtTime(f.z, t, 0.02); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, 0, f.z, 0, 1, 0); }
  }
};

const AMBIENT_LINES = {
  phone: ["Yeah, I'm on my way.", 'No, I said Thursday.', 'Can you hear me now?', "I'll call you back in five.", 'Okay. Okay. Love you too.', 'He said what?',
    "I'm literally right outside.", 'Did you get my message?', 'Just pick up some milk.', "Sorry, you're breaking up."],
  street: ['Excuse me.', 'Morning!', 'Nice day, huh?', 'Sorry, pardon me.', 'Is this the right way?', 'Where did I park?', 'Hey, how are you?', 'Ha, no way.',
    'Come on, come on.', "I'm starving.", 'Look at that.', 'We should get coffee.', 'Is that the bus?', 'Hmm.'],
  night: ['Long day.', 'Is it me, or is it cold?', 'Night.', 'See you tomorrow.', 'Taxi!']
};
const CityAudio = {
  ready: false, t: 0, bed: null, slots: [], fx: {}, chatT: 4, sirenT: 40 + Math.random() * 80, hornCool: new Map(),
  init() {
    if (this.ready || !CSound.ensure() || !CSound.running() || !CityView.city) return;
    this.ready = true;
    const C = CityView.city, S = CSound;
    this.areas = C.areas || [];
    this.grass = this.areas.filter(a => a.k === 'grass');
    this.fountains = (C.props || []).filter(p => p.kind === 'fountain');
    this.stands = C.stands || [];
    this.junctions = []; for (let i = 0; i <= CITY.NB; i++) for (let j = 0; j <= CITY.NB; j++) if (CITY.junctionOK(i, j) && j !== CITY.RIVER_J) this.junctions.push({ x: CITY.streetC(i), z: CITY.streetC(j) });
    // the city bed: a low traffic rumble, the hiss of cars further off, wind
    this.bed = {
      rumble: S.loop(g => { const n = S.noiseSrc(true); S.chain(n, S.filter('lowpass', 260, 0.5), g); return [n]; }),
      hiss: S.loop(g => { const n = S.noiseSrc(); const f = S.filter('bandpass', 900, 0.6); S.chain(n, f, S.filter('lowpass', 2200), g); this.hissF = f; return [n]; }),
      wind: S.loop(g => { const n = S.noiseSrc(); const f = S.filter('bandpass', 500, 1.2); S.chain(n, f, g); this.windF = f; return [n]; })
    };
  },
  // how near the closest park grass is (for birds and crickets, which Sunder's own ambience plays)
  parkNear(x, z) { let d = 1e9; for (const a of this.grass || []) { const dx = Math.max(a.x0 - x, 0, x - a.x1), dz = Math.max(a.z0 - z, 0, z - a.z1); d = Math.min(d, Math.hypot(dx, dz)); } return clamp(1 - d / 60, 0, 1); },
  // an engine: buzzing cylinders and intake roar through a filter that opens with the throttle, tyre roar, and a squeal for sliding
  engine(p) {
    const S = CSound, ctx = S.ctx, parts = {}, L = S.loop(g => {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = S.filter('lowpass', 600, 2), m = ctx.createGain(), n = S.noiseSrc(), nf = S.filter('bandpass', 400, 1.5), ng = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'square'; const g2 = ctx.createGain(); g2.gain.value = 0.5; ng.gain.value = 0.6;
      o1.connect(m); o2.connect(g2); g2.connect(m); n.connect(nf); nf.connect(ng); ng.connect(m); m.connect(lp); lp.connect(g);
      const rn = S.noiseSrc(true), rf = S.filter('lowpass', 500), rg = ctx.createGain(); rg.gain.value = 0; rn.connect(rf); rf.connect(rg); rg.connect(g);
      const sq = ctx.createOscillator(), sqf = S.filter('bandpass', 1100, 6), sqg = ctx.createGain(), sqn = S.noiseSrc(); sq.type = 'sawtooth'; sq.frequency.value = 820; sqg.gain.value = 0;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 13; lg.gain.value = 40; lfo.connect(lg); lg.connect(sq.frequency);
      sq.connect(sqf); sqn.connect(sqf); sqf.connect(sqg); sqg.connect(g);
      for (const o of [o1, o2, sq, lfo]) o.start();
      Object.assign(parts, { o1, o2, lp, nf, rg, sqg });
      return [o1, o2, n, rn, sq, sqn, lfo];
    }, p, 'sfx');
    Object.assign(L, parts); L.rpm = 900;
    return L;
  },
  driveEngine(L, sp, load, slip, kind, vol) {
    const t = CSound.ctx.currentTime, a = Math.abs(sp);
    // a simple gearbox: each gear runs the engine from about 2000 rpm up to 5500
    const tops = [9, 16, 24, 33, 44, 70]; let g = 0; while (g < 5 && a > tops[g]) g++;
    const lo = g ? tops[g - 1] : 0, frac = clamp((a - lo) / (tops[g] - lo), 0, 1);
    let rpm = g === 0 ? 900 + (5200 - 900) * frac : 2100 + (5500 - 2100) * frac;
    if (a < 0.6) rpm = 850 + load * 2400;
    L.rpm += (rpm - L.rpm) * 0.25;
    const low = kind === 'van' ? 0.8 : kind === 'coupe' ? 1.25 : 1, f = L.rpm / 30 * low;
    L.o1.frequency.setTargetAtTime(f, t, 0.04); L.o2.frequency.setTargetAtTime(f / 2, t, 0.04);
    L.lp.frequency.setTargetAtTime(250 + load * 1600 + L.rpm * 0.12, t, 0.06); L.nf.frequency.setTargetAtTime(200 + L.rpm * 0.12, t, 0.06);
    L.rg.gain.setTargetAtTime(clamp(a / 25, 0, 1) * 0.6, t, 0.1);
    L.sqg.gain.setTargetAtTime(clamp((slip - 2.2) / 4, 0, 1) * (a > 4 ? 0.5 : 0), t, 0.05);
    L.set(vol * (0.35 + load * 0.4 + L.rpm / 9000), 0.08);
  },
  horn(p, long) {
    if (!this.ready) return; const q = { x: p.x, y: 1, z: p.z };
    CSound.tone(q, { freqs: [405, 510], type: 'square', dur: long ? 0.6 : 0.28, vol: 0.13, lp: 2200, max: 90 });
    if (!long && Math.random() < 0.5) CSound.tone(q, { freqs: [405, 510], type: 'square', dur: 0.22, vol: 0.13, lp: 2200, delay: 0.38, max: 90 });
  },
  crash(p, k, body) {
    if (!this.ready) return; const q = { x: p.x, y: 0.6, z: p.z };
    if (body) { CSound.play('thud_big', q, { vol: 0.9, rate: 0.9, max: 60 }); CSound.play('hit_big', q, { vol: 0.6, max: 60 }); return; }
    CSound.play('clang', q, { vol: 0.6 + k * 0.5, rate: 0.7, max: 80 }); CSound.play('thud_big', q, { vol: 0.8 + k * 0.4, rate: 0.8, max: 80 });
    if (k > 0.4) CSound.play('bottle', q, { vol: 0.4 * k, rate: 1.4, delay: 0.05, max: 60 });   // glass
  },
  door(p) { if (this.ready) CSound.play('door_close', { x: p.x, y: 1, z: p.z }, { vol: 0.5, rate: 1.3, max: 30 }); },
  coins(p) { if (this.ready) CSound.play('coins', { x: p.x, y: 1, z: p.z }, { vol: 0.5, max: 25 }); },
  siren() {
    const S = CSound, ctx = S.ctx, a = Math.random() * Math.PI * 2, d = 140 + Math.random() * 80, e = S.ear;
    const p = { x: e.x + Math.cos(a) * d, y: 2, z: e.z + Math.sin(a) * d }, dur = 9 + Math.random() * 6, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = S.filter('lowpass', 1800), pan = S.panner(p); pan.refDistance = 40;
    o.type = 'triangle'; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 2); g.gain.setValueAtTime(0.5, t + dur - 3); g.gain.linearRampToValueAtTime(0, t + dur);
    for (let k = 0; k < dur; k += 1.6) { o.frequency.setValueAtTime(650, t + k); o.frequency.linearRampToValueAtTime(1350, t + k + 0.8); o.frequency.linearRampToValueAtTime(650, t + k + 1.6); }
    o.connect(lp); lp.connect(g); g.connect(pan); pan.connect(S.bus.amb); o.start(t); o.stop(t + dur + 0.1);
    const b = a + (Math.random() < 0.5 ? 1 : -1) * 0.9, p2 = { x: e.x + Math.cos(b) * d, z: e.z + Math.sin(b) * d };
    if (pan.positionX) { pan.positionX.linearRampToValueAtTime(p2.x, t + dur); pan.positionZ.linearRampToValueAtTime(p2.z, t + dur); }
  },
  update(dt) {
    if (!this.ready) { this.init(); if (!this.ready) return; }
    CSound.listen(); if ((this.volT = (this.volT || 0) - dt) <= 0) { this.volT = 0.5; CSound.volumes(); }
    this.t += dt;
    const ear = CSound.ear, hour = timeOfDay(), night = clamp(hour < 6 ? 1 : hour < 7 ? 7 - hour : hour > 21 ? 1 : hour > 20 ? hour - 20 : 0, 0, 1);
    // nearby cars: how many and how close, for the traffic bed; the closest few get engines of their own
    let busy = 0; const near = [];
    for (const [id, cv] of CarNet.views) {
      const p = cv.pos, d = Math.hypot(p.x - ear.x, p.z - ear.z);
      if (d < 120) busy += Math.abs(cv.sp || 0) > 1 ? 1 - d / 120 : 0.2 * (1 - d / 120);
      if (d < 45) near.push([d, id, cv]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const high = clamp((ear.y - 8) / 40, 0, 1), B = this.bed;
    B.rumble.set((0.1 + Math.min(1, busy / 14) * 0.4) * (1 - night * 0.45));
    B.hiss.set((0.025 + Math.min(1, busy / 18) * 0.07) * (1 - night * 0.5));
    if (this.hissF) this.hissF.frequency.setTargetAtTime(700 + Math.sin(this.t * 0.37) * 200 + Math.sin(this.t * 0.13) * 150, CSound.ctx.currentTime, 0.5);
    const gust = 0.5 + 0.5 * Math.sin(this.t * 0.21) * Math.sin(this.t * 0.077 + 1);
    B.wind.set((0.015 + high * 0.12) * (0.4 + gust)); if (this.windF) this.windF.frequency.setTargetAtTime(350 + gust * 500 + high * 300, CSound.ctx.currentTime, 0.8);
    // engines for the closest cars (mine first)
    const M = CarNet.mine, want = near.slice(0, 4).map(n => n[1]);
    if (M && CarNet.views.has(M.id) && !want.includes(M.id)) { want.unshift(M.id); want.length = Math.min(want.length, 4); }
    for (const s of this.slots) if (!want.includes(s.id)) { s.L.stop(); s.dead = true; }
    this.slots = this.slots.filter(s => !s.dead);
    for (const id of want) {
      const cv = CarNet.views.get(id); if (!cv) continue;
      let s = this.slots.find(q => q.id === id);
      if (!s) { s = { id, L: this.engine({ x: cv.pos.x, y: 0.6, z: cv.pos.z }) }; this.slots.push(s); }
      s.L.at({ x: cv.pos.x, y: 0.6, z: cv.pos.z });
      const mine = M && id === M.id, drv = mine && M.seat === 0;
      const load = drv ? Math.abs(M.inp.th || 0) : clamp((cv.acc || 0) / 2.5, 0, 1) * 0.8 + 0.1;
      const running = mine || cv.bust || cv.driven;   // a parked car nobody is in is silent
      this.driveEngine(s.L, cv.sp || 0, load, cv.slip || 0, cv.T && cv.T.k, running ? (mine ? 0.5 : 0.32) : 0);
      // a hard stop against something solid
      if ((cv.acc || 0) < -22 && Math.abs(cv.lastSp0 || 0) > 5 && (!cv.bangAt || this.t - cv.bangAt > 0.8)) { cv.bangAt = this.t; this.crash(cv.pos, clamp(Math.abs(cv.lastSp0) / 20, 0.2, 1)); }
    }
    for (const [, cv] of CarNet.views) cv.lastSp0 = cv.sp;
    // horns: drivers held up for a long time, or by someone standing in the road in front of them
    const c = me();
    if (c) for (const [, id, cv] of near) {
      if ((M && id === M.id) || !cv.npc) continue;
      const cool = this.hornCool.get(id) || 0; if (this.t < cool) continue;
      const yaw = cv.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), dx = c.pos.x - cv.pos.x, dz = c.pos.z - cv.pos.z;
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      const blocked = !M && ahead > 1.5 && ahead < 9 && side < 1.6 && Math.abs(cv.sp || 0) < 3;
      cv.stopT = Math.abs(cv.sp || 0) < 0.3 ? (cv.stopT || 0) + dt : 0;
      if (blocked && Math.random() < dt * 1.5 || cv.stopT > 25 && Math.random() < dt * 0.04) { this.horn(cv.pos, blocked && Math.random() < 0.4); this.hornCool.set(id, this.t + 4 + Math.random() * 4); }
    }
    // the nearest fountain splashing, the nearest hot dog cart sizzling
    this.place('fountain', this.fountains, 30, p => CSound.loop(g => { const n = CSound.noiseSrc(), bp = CSound.filter('bandpass', 1400, 0.7), lp = CSound.filter('lowpass', 4200), am = CSound.ctx.createGain(); am.gain.value = 0.7; CSound.chain(n, bp, lp, am, g); this.fountG = am; return [n]; }, p, 'amb'),
      (L, d) => { L.set(0.5 * clamp(1 - d / 30, 0, 1)); if (this.fountG) this.fountG.gain.setTargetAtTime(0.5 + Math.random() * 0.4, CSound.ctx.currentTime, 0.05); });
    this.place('cart', this.stands, 18, p => CSound.loop(g => { const n = CSound.noiseSrc(), hp = CSound.filter('highpass', 2500), crackle = CSound.ctx.createGain(); crackle.gain.value = 0.4; CSound.chain(n, hp, crackle, g); this.cartG = crackle; return [n]; }, p, 'amb'),
      (L, d) => { L.set(0.12 * clamp(1 - d / 18, 0, 1)); if (this.cartG) this.cartG.gain.setTargetAtTime(0.25 + Math.random() * 0.4, CSound.ctx.currentTime, 0.03); });
    this.crossing(dt);
    // something happening a few blocks away
    if ((this.sirenT -= dt) <= 0) { this.sirenT = 90 + Math.random() * 150; this.siren(); }
    if (Math.random() < dt * 0.02 * (1 - night * 0.6)) { const a = Math.random() * 6.28, d = 70 + Math.random() * 60; this.horn({ x: ear.x + Math.cos(a) * d, z: ear.z + Math.sin(a) * d }, Math.random() < 0.3); }
    // people talking as they pass: someone on the phone, a greeting, a mutter
    if ((this.chatT -= dt) <= 0) { this.chatT = 3 + Math.random() * 5; this.chatter(night); }
  },
  place(key, list, range, make, tick) {
    const ear = CSound.ear; let best = null, bd = range;
    for (const p of list) { const d = Math.hypot(p.x - ear.x, p.z - ear.z); if (d < bd) { bd = d; best = p; } }
    const cur = this.fx[key];
    if (cur && cur.src !== best) { cur.L.stop(); this.fx[key] = null; }
    if (best && !this.fx[key]) this.fx[key] = { src: best, L: make({ x: best.x, y: 1, z: best.z }) };
    if (this.fx[key]) tick(this.fx[key].L, bd);
  },
  // the accessible crossing signal: a slow tick while waiting, quick ticks while it is safe to cross
  crossing(dt) {
    const ear = CSound.ear; let best = null, bd = 16;
    for (const j of this.junctions) { const d = Math.hypot(j.x - ear.x, j.z - ear.z); if (d < bd) { bd = d; best = j; } }
    if (!best) return;
    const dx = Math.abs(ear.x - best.x), dz = Math.abs(ear.z - best.z), axis = dx > dz ? 'z' : 'x', walk = CITY.light(performance.now() / 1000 + (Net.offset || 0), axis) === 'r';
    this.tickT = (this.tickT || 0) - dt;
    if (this.tickT <= 0) {
      this.tickT = walk ? 0.11 : 1;
      const corner = { x: best.x + Math.sign(ear.x - best.x) * 7, y: 1.2, z: best.z + Math.sign(ear.z - best.z) * 7 };
      CSound.tone(corner, { freqs: [walk ? 880 : 760], type: 'square', dur: 0.025, vol: walk ? 0.05 : 0.07, lp: 3000, max: 20 });
    }
  },
  chatter(night) {
    const ear = CSound.ear, cand = [];
    for (const e of Net.chars.values()) {
      if (!e.look || !e.look.cz || e.c.talking || !e.c.alive || e.c.state !== 'active' || e.c.panic || (TalkUI.open && e.id === TalkUI.id)) continue;
      const d = Math.hypot(e.c.pos.x - ear.x, e.c.pos.z - ear.z); if (d < 14) cand.push(e);
    }
    if (!cand.length) return;
    const e = cand[Math.floor(Math.random() * cand.length)], r = Math.random();
    const bank = r < 0.25 ? AMBIENT_LINES.phone : night > 0.5 && r < 0.6 ? AMBIENT_LINES.night : AMBIENT_LINES.street;
    Voice.speak(e, bank[Math.floor(Math.random() * bank.length)], { vol: 0.55, range: 14 });
  }
};
