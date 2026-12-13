'use strict';
/* ================= City sound =================
   Footsteps by surface, engines and tyres, horns, crashes, punches, doors and money, and the city's own background:
   distant traffic, wind between the buildings, birds in the parks by day and crickets by night, fountains, sizzling hot dog
   carts, crossing signals ticking at the corners, a siren somewhere far off, and people on the street talking. */
const AMBIENT_LINES = {
  phone: ["Yeah, I'm on my way.", "No, I said Thursday.", "Can you hear me now?", "I'll call you back in five.", "Okay. Okay. Love you too.", "He said what?",
    "I'm literally right outside.", "Did you get my message?", "Just pick up some milk.", "Sure, put me through.", "Sorry, you're breaking up."],
  street: ['Excuse me.', 'Morning!', 'Nice day, huh?', 'Sorry, pardon me.', 'Is this the right way?', 'Where did I park?', 'Hey, how are you?', 'Ha, no way.',
    'Come on, come on.', "I'm starving.", 'Look at that.', 'We should get coffee.', 'Is that the bus?', 'Hmm.'],
  night: ['Long day.', 'Is it me, or is it cold?', 'Night.', 'See you tomorrow.', 'Taxi!']
};
const CityAudio = {
  ready: false, t: 0, bed: null, slots: [], fx: {}, chatT: 4, sirenT: 40 + Math.random() * 80, hornCool: new Map(), mine: null, stepBudget: 0,
  init() {
    if (this.ready || !Sound.running() || !Sound.clips.step_stone || !Sound.clips.step_stone.length) return;
    this.ready = true;
    const C = CityView.city;
    this.areas = C ? C.areas : [];
    this.fountains = C ? C.props.filter(p => p.kind === 'fountain') : [];
    this.stands = C ? C.stands || [] : [];
    const roads = []; for (let i = 0; i <= 5; i++) roads.push(-216 + 6 + i * 84);
    this.junctions = []; for (const x of roads) for (const z of roads) this.junctions.push({ x, z });
    // the city bed: a low traffic rumble, the hiss of cars further off, wind
    const S = Sound;
    this.bed = {
      rumble: S.loop(g => { const n = S.noiseSrc(true); S.chain(n, S.filter('lowpass', 260, 0.5), g); return [n]; }),
      hiss: S.loop(g => { const n = S.noiseSrc(); const f = S.filter('bandpass', 900, 0.6); S.chain(n, f, S.filter('lowpass', 2200), g); this.hissF = f; return [n]; }),
      wind: S.loop(g => { const n = S.noiseSrc(); const f = S.filter('bandpass', 500, 1.2); S.chain(n, f, g); this.windF = f; return [n]; }),
      birds: S.loop(g => { const s = S.clipSrc('amb_birds'); if (s) s.connect(g); return s ? [s] : []; }),
      crickets: S.loop(g => { const s = S.clipSrc('amb_crickets'); if (s) s.connect(g); return s ? [s] : []; })
    };
  },
  // what is underfoot
  surface(x, z) {
    for (const a of this.areas || []) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) {
      if (a.k === 'path' || a.k === 'court' || a.k === 'plaza' || a.k === 'park_lot') return 'hard';
      if (a.k === 'grass') { let path = false; for (const b of this.areas) if (b.k === 'path' && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) path = true; return path ? 'hard' : 'grass'; }
    }
    return 'hard';
  },
  step(person, p, k) {
    if (!this.ready) return;
    const me = person === Game.me, d = Math.hypot(p.x - Sound.ear.x, p.z - Sound.ear.z);
    if (!me && (d > 22 || this.stepBudget <= 0)) return;
    if (!me) this.stepBudget--;
    const surf = this.surface(p.x, p.z), soft = person.look && person.look.shoes === 0; // white trainers are quiet
    Sound.play(surf === 'grass' ? 'step_grass' : 'step_stone', { x: p.x, y: p.y + 0.05, z: p.z },
      { vol: (me ? 0.55 : 0.4) * k * (surf === 'grass' ? 0.8 : 1), rate: surf === 'grass' ? 1 : 1.05, vary: 0.18, lp: soft ? 1800 : surf === 'grass' ? 5000 : 3600, max: 25 });
  },
  // an engine: buzzing cylinders and intake roar through a filter that opens with the throttle
  engine(p) {
    const S = Sound, ctx = S.ctx, parts = {}, L = S.loop(g => {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = S.filter('lowpass', 600, 2), m = ctx.createGain(), n = S.noiseSrc(), nf = S.filter('bandpass', 400, 1.5), ng = ctx.createGain();
      o1.type = 'sawtooth'; o2.type = 'square'; const g2 = ctx.createGain(); g2.gain.value = 0.5; ng.gain.value = 0.6;
      o1.connect(m); o2.connect(g2); g2.connect(m); n.connect(nf); nf.connect(ng); ng.connect(m); m.connect(lp); lp.connect(g);
      // tyre noise on the road, and a squeal for sliding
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
    const t = Sound.ctx.currentTime, a = Math.abs(sp);
    // a simple gearbox: each gear runs the engine from about 2000 rpm up to 5500
    const tops = [9, 16, 24, 33, 44, 70]; let g = 0; while (g < 5 && a > tops[g]) g++;
    const lo = g ? tops[g - 1] : 0, frac = clamp((a - lo) / (tops[g] - lo), 0, 1);
    let rpm = g === 0 ? lerp(900, 5200, frac) : lerp(2100, 5500, frac);
    if (a < 0.6) rpm = 850 + load * 2400;
    L.rpm += (rpm - L.rpm) * 0.25;
    const low = kind === 'van' ? 0.8 : kind === 'sports' ? 1.25 : 1, f = L.rpm / 30 * low;
    L.o1.frequency.setTargetAtTime(f, t, 0.04); L.o2.frequency.setTargetAtTime(f / 2, t, 0.04);
    L.lp.frequency.setTargetAtTime(250 + load * 1600 + L.rpm * 0.12, t, 0.06); L.nf.frequency.setTargetAtTime(200 + L.rpm * 0.12, t, 0.06);
    L.rg.gain.setTargetAtTime(clamp(a / 25, 0, 1) * 0.6, t, 0.1);
    L.sqg.gain.setTargetAtTime(clamp((slip - 2.2) / 4, 0, 1) * (a > 4 ? 0.5 : 0), t, 0.05);
    L.set(vol * (0.35 + load * 0.4 + L.rpm / 9000), 0.08);
  },
  horn(p, long) {
    Sound.tone(p, { freqs: [405, 510], type: 'square', dur: long ? 0.6 : 0.28, vol: 0.13, lp: 2200, max: 90 });
    if (!long && Math.random() < 0.5) Sound.tone(p, { freqs: [405, 510], type: 'square', dur: 0.22, vol: 0.13, lp: 2200, delay: 0.38, max: 90 });
  },
  crash(p, k) {
    Sound.play('clang', p, { vol: 0.6 + k * 0.5, rate: 0.7, max: 80 }); Sound.play('thud_big', p, { vol: 0.8 + k * 0.4, rate: 0.8, max: 80 });
    if (k > 0.4) Sound.play('bottle', p, { vol: 0.4 * k, rate: 1.4, delay: 0.05, max: 60 }); // glass
  },
  siren() {
    // a police car somewhere a few blocks away, passing by
    const S = Sound, ctx = S.ctx, a = Math.random() * Math.PI * 2, d = 140 + Math.random() * 80, e = Sound.ear;
    const p = { x: e.x + Math.cos(a) * d, y: 2, z: e.z + Math.sin(a) * d }, dur = 9 + Math.random() * 6, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = S.filter('lowpass', 1800), pan = S.panner(p); pan.refDistance = 40;
    o.type = 'triangle'; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 2); g.gain.setValueAtTime(0.5, t + dur - 3); g.gain.linearRampToValueAtTime(0, t + dur);
    for (let k = 0; k < dur; k += 1.6) { o.frequency.setValueAtTime(650, t + k); o.frequency.linearRampToValueAtTime(1350, t + k + 0.8); o.frequency.linearRampToValueAtTime(650, t + k + 1.6); }
    o.connect(lp); lp.connect(g); g.connect(pan); pan.connect(S.bus.amb); o.start(t); o.stop(t + dur + 0.1);
    // it drifts across as it drives
    const b = a + (Math.random() < 0.5 ? 1 : -1) * 0.9, p2 = { x: e.x + Math.cos(b) * d, y: 2, z: e.z + Math.sin(b) * d };
    if (pan.positionX) { pan.positionX.linearRampToValueAtTime(p2.x, t + dur); pan.positionZ.linearRampToValueAtTime(p2.z, t + dur); }
  },
  update(dt, hour) {
    if (!this.ready) { this.init(); if (!this.ready) return; }
    this.t += dt; this.stepBudget = Math.min(6, this.stepBudget + dt * 14);
    const ear = Sound.ear, night = clamp(hour < 6 ? 1 : hour < 7 ? 7 - hour : hour > 21 ? 1 : hour > 20 ? hour - 20 : 0, 0, 1);
    // nearby cars: how many and how close, for the traffic bed; the closest few get engines of their own
    let busy = 0; const near = [];
    for (const [id, cv] of CarViews.views) {
      const p = cv.root.position, d = Math.hypot(p.x - ear.x, p.z - ear.z);
      if (d < 120) busy += Math.abs(cv.sp || 0) > 1 ? 1 - d / 120 : 0.2 * (1 - d / 120);
      if (d < 45) near.push([d, id, cv]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const high = clamp((ear.y - 8) / 40, 0, 1), B = this.bed;
    B.rumble.set((0.08 + Math.min(1, busy / 14) * 0.35) * (1 - night * 0.45));
    B.hiss.set((0.02 + Math.min(1, busy / 18) * 0.06) * (1 - night * 0.5));
    if (this.hissF) this.hissF.frequency.setTargetAtTime(700 + Math.sin(this.t * 0.37) * 200 + Math.sin(this.t * 0.13) * 150, Sound.ctx.currentTime, 0.5);
    const gust = 0.5 + 0.5 * Math.sin(this.t * 0.21) * Math.sin(this.t * 0.077 + 1);
    B.wind.set((0.015 + high * 0.12) * (0.4 + gust)); if (this.windF) this.windF.frequency.setTargetAtTime(350 + gust * 500 + high * 300, Sound.ctx.currentTime, 0.8);
    // parks: birds by day, crickets by night, louder the closer you are to the grass
    let park = 1e9; for (const a of this.areas) if (a.k === 'grass') { const dx = Math.max(a.x0 - ear.x, 0, ear.x - a.x1), dz = Math.max(a.z0 - ear.z, 0, ear.z - a.z1); park = Math.min(park, Math.hypot(dx, dz)); }
    const pk = clamp(1 - park / 60, 0, 1);
    B.birds.set((0.06 + pk * 0.5) * (1 - night) * (hour > 5 && hour < 20.5 ? 1 : 0), 1);
    B.crickets.set((0.03 + pk * 0.55) * night, 1);
    // engines for the closest cars (mine first)
    const want = near.slice(0, 4).map(n => n[1]);
    if (Net.veh && CarViews.views.has(Net.veh) && !want.includes(Net.veh)) want.unshift(Net.veh), want.length = Math.min(want.length, 4);
    for (const s of this.slots) if (!want.includes(s.id)) { s.L.stop(); s.dead = true; }
    this.slots = this.slots.filter(s => !s.dead);
    for (const id of want) {
      const cv = CarViews.views.get(id); if (!cv) continue;
      let s = this.slots.find(q => q.id === id);
      if (!s) { s = { id, L: this.engine(cv.root.position) }; this.slots.push(s); }
      s.L.at({ x: cv.root.position.x, y: 0.6, z: cv.root.position.z });
      const mine = id === Net.veh, inp = Game.input;
      const load = mine && Net.mode === 'drive' ? Math.abs(inp.th || 0) : clamp((cv.acc || 0) / 2.5, 0, 1) * 0.8 + 0.1;
      // a parked car nobody is in is silent
      const running = mine || cv.npcLook || cv.driven;
      this.driveEngine(s.L, cv.sp || 0, load, cv.slip || 0, cv.T && cv.T.k, running ? (mine ? 0.5 : 0.32) : 0);
      // a hard stop against something solid
      if ((cv.acc || 0) < -22 && Math.abs(cv.lastSp0 || 0) > 5 && (!cv.bangAt || this.t - cv.bangAt > 0.8)) { cv.bangAt = this.t; this.crash(cv.root.position, clamp(Math.abs(cv.lastSp0) / 20, 0.2, 1)); }
    }
    for (const [, cv] of CarViews.views) cv.lastSp0 = cv.sp;
    // horns: drivers held up for a long time, or by someone standing in the road in front of them
    const me = Game.view;
    for (const [d, id, cv] of near) {
      if (id === Net.veh || !cv.npcLook) continue;
      const cool = this.hornCool.get(id) || 0; if (this.t < cool) continue;
      const yaw = cv.root.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), dx = me.x - cv.root.position.x, dz = me.z - cv.root.position.z;
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      const blocked = Net.mode === 'foot' && ahead > 1.5 && ahead < 9 && side < 1.6 && Math.abs(cv.sp || 0) < 3;
      cv.stopT = Math.abs(cv.sp || 0) < 0.3 ? (cv.stopT || 0) + dt : 0;
      if (blocked && Math.random() < dt * 1.5 || cv.stopT > 25 && Math.random() < dt * 0.04) { this.horn(cv.root.position, blocked && Math.random() < 0.4); this.hornCool.set(id, this.t + 4 + Math.random() * 4); }
    }
    // static sources: the nearest fountain, the nearest hot dog cart, the nearest crossing signal
    this.place('fountain', this.fountains, 35, p => Sound.loop(g => { const s = Sound.clipSrc('amb_water'); if (s) s.connect(g); return s ? [s] : []; }, p, 'amb'), (L, d) => L.set(0.9 * clamp(1 - d / 35, 0, 1)));
    this.place('cart', this.stands, 18, p => Sound.loop(g => { const n = Sound.noiseSrc(), hp = Sound.filter('highpass', 2500), crackle = Sound.ctx.createGain(); crackle.gain.value = 0.4; Sound.chain(n, hp, crackle, g); this.cartG = crackle; return [n]; }, p, 'sfx'),
      (L, d) => { L.set(0.12 * clamp(1 - d / 18, 0, 1)); if (this.cartG) this.cartG.gain.setTargetAtTime(0.25 + Math.random() * 0.4, Sound.ctx.currentTime, 0.03); });
    this.crossing(dt);
    // something happening a few blocks away
    if ((this.sirenT -= dt) <= 0) { this.sirenT = 90 + Math.random() * 150; this.siren(); }
    if (Math.random() < dt * 0.02 * (1 - night * 0.6)) { const a = Math.random() * 6.28, d = 70 + Math.random() * 60; this.horn({ x: ear.x + Math.cos(a) * d, y: 1, z: ear.z + Math.sin(a) * d }, Math.random() < 0.3); }
    // people talking as they pass: someone on the phone, a greeting, a mutter
    if ((this.chatT -= dt) <= 0) { this.chatT = 3 + Math.random() * 5; this.chatter(night); }
  },
  place(key, list, range, make, tick) {
    const ear = Sound.ear; let best = null, bd = range;
    for (const p of list) { const d = Math.hypot(p.x - ear.x, p.z - ear.z); if (d < bd) { bd = d; best = p; } }
    const cur = this.fx[key];
    if (cur && cur.src !== best) { cur.L.stop(); this.fx[key] = null; }
    if (best && !this.fx[key]) this.fx[key] = { src: best, L: make({ x: best.x, y: 1, z: best.z }) };
    if (this.fx[key]) tick(this.fx[key].L, bd);
  },
  // the accessible crossing signal: a slow tick while waiting, quick ticks while it is safe to cross
  crossing(dt) {
    const ear = Sound.ear; let best = null, bd = 16;
    for (const j of this.junctions) { const d = Math.hypot(j.x - ear.x, j.z - ear.z); if (d < bd) { bd = d; best = j; } }
    if (!best) return;
    const t = Net.serverNow(), dx = Math.abs(ear.x - best.x), dz = Math.abs(ear.z - best.z);
    // which road the listener is about to cross: the one they stand beside
    const axis = dx > dz ? 'z' : 'x', walk = CITY.light(t, axis) === 'r';
    this.tickT = (this.tickT || 0) - dt;
    if (this.tickT <= 0) {
      this.tickT = walk ? 0.11 : 1;
      const corner = { x: best.x + Math.sign(ear.x - best.x) * 7, y: 1.2, z: best.z + Math.sign(ear.z - best.z) * 7 };
      Sound.tone(corner, { freqs: [walk ? 880 : 760], type: 'square', dur: 0.025, vol: walk ? 0.06 : 0.08, lp: 3000, max: 20 });
    }
  },
  chatter(night) {
    const ear = Sound.ear, cand = [];
    for (const [id, p] of Crowd.views) {
      if (p.isFar || p.talking || p === TalkUI.partner() || !p.root.visible) continue;
      const d = Math.hypot(p.root.position.x - ear.x, p.root.position.z - ear.z); if (d < 14) cand.push([d, p, id]);
    }
    if (!cand.length) return;
    const [d, p, id] = cand[Math.floor(Math.random() * cand.length)];
    const o = Net.ents.get(id), onPhone = o && o.st && o.st.phone;
    const bank = onPhone ? AMBIENT_LINES.phone : night > 0.5 && Math.random() < 0.5 ? AMBIENT_LINES.night : AMBIENT_LINES.street;
    Voice.speak(p, bank[Math.floor(Math.random() * bank.length)], { vol: 0.55, range: 14 });
  }
};
