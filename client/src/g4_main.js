'use strict';
/* ================= CITY: start-up and the frame loop ================= */
const Game = {
  mode: 'creator', me: null, myLook: null, people: new Map(), previewP: null,
  input: { mx: 0, mz: 0, gait: 1, jump: false, th: 0, st: 0, hb: false, face: null }, walk: false,
  view: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, g: 1 }, t: 0, hudT: 0, fightUntil: 0, hour: CITY.CLOCK.start, shake: 0,
  boot() {
    GFX.init($('game'));
    Input.init(GFX.renderer.domElement);
    CityView.build(1);
    Cam.init(CityView.world); Net.world = CityView.world; Person.world = CityView.world;
    UI.init(); Phone.init(); TalkUI.init(); ATMUI.init();
    this.spot = CITY.spawn(CityView.city, () => 0.4);
    this.preview(UI.look);
    Sky.apply(this.hour);
    const busy = () => Phone.open || TalkUI.open || ATMUI.open;
    GFX.renderer.domElement.addEventListener('click', () => { if (this.mode === 'play' && !UI.menuOpen && !busy()) Input.lock(); });
    Input.onLock = locked => { UI.hint(); if (!locked && this.mode === 'play' && !UI.menuOpen && !busy() && document.activeElement !== $('chatIn')) UI.menu(true); };
    Input.onKey = e => {
      if (this.mode !== 'play') return false;
      if (e.code === 'Escape') {
        if (TalkUI.open) { Net.send({ t: 'bye' }); return true; }
        if (ATMUI.open) { ATMUI.close(); return true; }
        if (Phone.open) { Phone.toggle(false); return true; }
        if (performance.now() - (UI.menuAt || 0) < 400) return true; if (UI.menuOpen) UI.resume(); else UI.menu(true); return true;
      }
      if (e.code === 'KeyP' && !UI.menuOpen && !TalkUI.open && !ATMUI.open && !Net.veh) { Phone.toggle(); return true; }
      if (UI.menuOpen) return true;
      if (e.code === 'Enter') { UI.chatOpen(); return true; }
      if (e.code === 'KeyH') { $('keys').classList.toggle('hide'); return true; }
      return false;
    };
    $('fade').style.opacity = '0';
    const q = new URLSearchParams(location.search);
    if (q.get('auto') && q.get('name')) { $('cName').value = q.get('name'); setTimeout(() => UI.go(), 200); }
    let last = performance.now();
    const loop = now => { requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now; this.frame(dt); };
    requestAnimationFrame(loop);
  },
  // the character on the creator screen, standing on the pavement
  preview(look) {
    if (!look) { if (this.previewP) { this.previewP.dispose(); this.previewP = null; } return; }
    if (!this.previewP) { this.previewP = new Person(look); GFX.scene.add(this.previewP.root); } else this.previewP.setLook(look);
  },
  join(url, name, look) {
    Net.connect(url, { name, look }, {
      welcome: m => {
        if (m.seed !== CityView.seed) { CityView.hiddenParked = []; CityView.build(m.seed); Cam.init(CityView.world); Net.world = CityView.world; Person.world = CityView.world; }
        for (const i of m.pk || []) CityView.hideParked(i);
        this.hour = m.h; Sky.apply(this.hour);
        this.preview(null);
        this.myLook = m.me.look;
        this.me = new Person(m.me.look, { seed: m.me.name, ik: true }); GFX.scene.add(this.me.root);
        for (const p of m.players) this.addPerson(p);
        Cam.yaw = m.at[3]; Cam.pitch = 0.3; Cam.want = Cam.dist = 6;
        Money.set(m); Money.wage = m.wage || 16; this.ai = m.ai;
        this.mode = 'play'; UI.playing();
        UI.say(`Welcome to the city, <b>${UI.esc(m.me.name)}</b>. Click to look around; F gets you into a car.`, true);
      },
      add: m => this.addPerson(m.p),
      del: m => { const p = this.people.get(m.id); if (p) { p.dispose(); this.people.delete(m.id); } Net.others.delete(m.id); },
      look: m => { if (m.id === Net.id) { this.myLook = m.look; if (this.me) this.me.setLook(m.look); } else { const p = this.people.get(m.id); if (p) p.setLook(m.look); } },
      chat: m => UI.say(`<b>${UI.esc(m.name)}</b> ${UI.esc(m.text)}`),
      sys: m => UI.say(UI.esc(m.text), true),
      clock: h => { this.hour = h; },
      npcIn: id => Crowd.add(id), npcOut: id => Crowd.remove(id),
      carIn: id => CarViews.add(id), carOut: id => CarViews.remove(id),
      pk: m => CityView.hideParked(m.i),
      talk: m => { if (Phone.open) Phone.toggle(false); TalkUI.start(m); },
      talkLine: m => { if (TalkUI.open && m.id === TalkUI.id) Convo.line(TalkUI.partner(), m.text, () => TalkUI.add(m.text, false)); },
      talkEnd: m => TalkUI.end(m.text),
      // lines in my own conversation go through the turn-taking queue instead
      bubble: m => { if (TalkUI.open && (m.id === TalkUI.id || m.id === Net.id)) return; const p = this.who(m.id); if (p) p.say(m.text); },
      money: m => { if (m.amt && Math.abs(m.amt) > 0.009 && !/Wages/.test(m.note || '')) Sound.play('coins', null, { vol: 0.35 }); Money.set(m); if (m.note && m.amt) Money.toast(`${m.amt > 0 ? '+' : '-'}$${Math.abs(m.amt).toFixed(2)} ${/^Tip/.test(m.note) ? 'tip' : /Wages/.test(m.note) ? 'wages' : ''}`, m.amt < 0); if (ATMUI.open) ATMUI.fill(); },
      atmMsg: m => { $('atmMsg').textContent = m.text; },
      shift: m => Work.set(m),
      sale: m => { if (m.by === Net.id) { Work.sales++; Work.tips += m.tip || 0; Work.hud(); } const n = this.who(m.id); if (n) n.say(m.tip ? pick2(['Thanks!', 'Keep the change.', 'Smells great!', 'Perfect, thanks.']) : pick2(['Thanks.', 'Cheers.'])); },
      pu: m => { if (m.id === Net.id) return; const p = this.who(m.id); if (p) { p.punch(m.side); Sound.play('swing', p.headPos(), { vol: 0.35, max: 20 }); } },
      hit: m => { const p = this.who(m.id); if (p) { p.flinch(); Sound.play('hit', p.headPos(), { vol: 0.8 }); Voice.react(p, Math.random() < 0.5 ? 'grunt' : 'oof'); } if (m.id === Net.id) this.shake = Math.max(this.shake, 0.25); },
      // knocked over: the body goes limp with the blow's direction and force
      down: m => { const p = this.who(m.id); if (p) { p.push = new V3(m.dx * m.sp, 1.5 + m.sp * 0.35, m.dz * m.sp); Voice.react(p, 'yelp'); Sound.play('thud', p.root.position, { vol: 0.7, delay: 0.35, rate: 0.85 }); } if (m.id === Net.id) this.shake = Math.max(this.shake, 0.5); },
      crash: m => { CityAudio.crash({ x: m.x, y: 0.6, z: m.z }, m.k); const d = Math.hypot(m.x - this.view.x, m.z - this.view.z); if (d < 25) this.shake = Math.max(this.shake, m.k * (1 - d / 25) * 0.6); },
      veh: m => { Sound.play(m.id ? 'door_close' : 'door_open', this.view, { vol: 0.7, rate: 0.9 }); if (m.id) { Cam.want = 7.5; this.fightUntil = 0; } else { Cam.want = 6; } },
      horn: m => { if (m.id === Net.id) return; const p = this.who(m.id); if (p) CityAudio.horn(p.headPos(), true); },
      fail: reason => { this.mode = 'creator'; UI.failed(reason); },
      lost: reason => { this.mode = 'creator'; this.reset(); UI.openCreator(false); UI.failed(reason + ' Press Enter the city to rejoin.'); }
    });
  },
  who(id) { return id === Net.id ? this.me : this.people.get(id) || Crowd.views.get(id); },
  addPerson(p) { if (p.id === Net.id || this.people.has(p.id)) return; const P = new Person(p.look, { name: p.name, seed: p.name, ik: true }); GFX.scene.add(P.root); this.people.set(p.id, P); },
  reset() {
    if (this.me) { this.me.dispose(); this.me = null; }
    for (const p of this.people.values()) p.dispose(); this.people.clear(); Net.others.clear();
    Crowd.clear(); CarViews.clear(); Net.ents.clear(); Net.cars.clear(); Net.me = null;
  },
  frame(dt) {
    this.t += dt;
    this.hour += dt / CITY.CLOCK.secPerHour;
    if (this.mode === 'creator' || this.mode === 'edit') {
      const at = this.mode === 'edit' && this.me ? this.view : this.spot;
      if (this.previewP) { this.previewP.update(dt, { x: at.x, y: at.y, z: at.z, yaw: Math.sin(this.t * 0.5) * 0.4, vx: 0, vz: 0, g: 1 }); if (this.me && this.mode === 'edit') this.me.root.visible = false; }
      Cam.showcase(dt, at, this.t);
      GFX.follow(at);
      if (this.mode === 'edit') this.tickNet(dt, true);
    } else if (this.mode === 'play') {
      if (this.me) this.me.root.visible = true;
      this.tickNet(dt, false);
    }
    if ((this.skyT = (this.skyT || 0) - dt) <= 0) { this.skyT = 0.5; Sky.apply(this.hour); }
    CityView.signals(Net.serverNow());
    Sound.listen(GFX.camera);
    if (this.mode === 'play') CityAudio.update(dt, this.hour % 24);
    GFX.render();
    Input.endFrame();
  },
  // where my car is, if I am in one (driving: my own prediction; riding: as the server sends it)
  myCar() {
    if (!Net.veh) return null;
    const o = Net.cars.get(Net.veh); if (!o) return null;
    if (Net.mode === 'drive') { const v = this.view; return { x: v.x, y: v.y, z: v.z, yaw: v.yaw, sp: v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw), steer: v.steer }; }
    return Net.sampleCar(o);
  },
  // put a person in their seat (inside the car's own model), or back on the street
  sit(p, carId, seat, dt) {
    const cv = carId ? CarViews.views.get(carId) : null;
    if (cv) { cv.seat(p, seat, dt); return true; }
    if (p.root.parent !== GFX.scene) GFX.scene.add(p.root);
    return false;
  },
  tickNet(dt, frozen) {
    if (!Net.me) return;
    const inp = this.input, mode = Net.mode, now = this.t;
    const typing = document.activeElement === $('chatIn'), free = !frozen && !typing && !UI.menuOpen;
    inp.mx = inp.mz = inp.th = inp.st = 0; inp.hb = false; inp.face = null;
    if (free) {
      Cam.input(Input.dx, Input.dy, Input.wheel);
      if (Input.pressed('KeyF') && !Work.on) { if (Phone.open) Phone.toggle(false); Net.send({ t: 'use' }); }
      if (Input.pressed('KeyE') && !ATMUI.open && !TalkUI.open) { const a = interaction(this.view); if (a) { if (Phone.open) Phone.toggle(false); a.act(); } }
      if (mode === 'foot') {
        const f = (Input.held('KeyW', 'ArrowUp') ? 1 : 0) - (Input.held('KeyS', 'ArrowDown') ? 1 : 0);
        const r = (Input.held('KeyD', 'ArrowRight') ? 1 : 0) - (Input.held('KeyA', 'ArrowLeft') ? 1 : 0);
        const [fx, fz] = Cam.fwd();
        inp.mx = fx * f - fz * r; inp.mz = fz * f + fx * r;
        const l = Math.hypot(inp.mx, inp.mz); if (l > 1) { inp.mx /= l; inp.mz /= l; }
        if (Input.pressed('KeyC')) this.walk = !this.walk;
        if (Input.pressed('Space')) inp.jump = true;
        // a click throws a punch and puts your fists up; they come down after four quiet seconds
        if (Input.clicks && !(Net.status[1] & 10) && !Phone.open && now >= (this.punchAt || 0)) { this.punchAt = now + 0.4; Net.send({ t: 'punch' }); this.fightUntil = now + 4; if (this.me) { this.me.punch((this.side = this.side ? 0 : 1)); Sound.play('swing', this.me.headPos(), { vol: 0.4 }); } }
        if (now < this.fightUntil) inp.face = Cam.yaw;
      } else if (mode === 'drive') {
        inp.th = (Input.held('KeyW', 'ArrowUp') ? 1 : 0) - (Input.held('KeyS', 'ArrowDown') ? 1 : 0);
        inp.st = (Input.held('KeyD', 'ArrowRight') ? 1 : 0) - (Input.held('KeyA', 'ArrowLeft') ? 1 : 0);
        inp.hb = Input.held('Space');
        // E sounds the horn (everyone nearby hears it)
        if (Input.pressed('KeyE') && now >= (this.hornAt || 0)) { this.hornAt = now + 0.5; const c = this.myCar(); if (c) CityAudio.horn({ x: c.x, y: 1, z: c.z }, true); Net.send({ t: 'horn' }); }
      }
    }
    const fighting = now < this.fightUntil;
    inp.gait = mode === 'foot' && Input.held('ShiftLeft', 'ShiftRight') && !frozen && !fighting ? 2 : this.walk ? 0 : 1;
    Net.tick(dt, inp);
    const v = Net.view(this.view);
    const h = this.myLook ? this.myLook.height : 1;
    // me: walking, or sat in a car
    const car = Net.veh ? this.myCar() : null;
    CarViews.update(dt, car || v, Net.mode === 'drive' ? v : null);
    // driving: brake lights when braking
    this.view.braking = mode === 'drive' && (inp.hb || (inp.th < 0 && (v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw)) > 0.5));
    if (this.me) {
      if (!(car && this.sit(this.me, Net.veh, Net.seat, dt))) { this.sit(this.me, 0); this.me.update(dt, Object.assign({}, v, { guard: fighting || (Net.status[1] & 1), down: Net.status[1] & 2, phone: Phone.open, serve: !!Work.on })); }
    }
    // other players, on foot or in their seats
    for (const [id, o] of Net.others) {
      const p = this.people.get(id); if (!p) continue;
      const st = Net.sample(o);
      if ((st.veh || 0) !== (p.lastVeh || 0)) { Sound.play(st.veh ? 'door_close' : 'door_open', p.root.getWorldPosition(new V3()), { vol: 0.6, max: 30 }); p.lastVeh = st.veh || 0; }
      if (st.veh && this.sit(p, st.veh, st.seat, dt)) continue;
      this.sit(p, 0);
      p.update(dt, st);
    }
    const camAt = car || v;
    Crowd.update(dt, camAt);
    if (!frozen) {
      if (car) { Cam.chase(dt, car.yaw, car.sp || 0); Cam.update(dt, car, 1.35); }
      else if (Phone.open) Cam.firstPerson(v, this.me);
      else if (TalkUI.open && TalkUI.partner()) { const t = TalkUI.partner(); Cam.talk(dt, v, 1.55 * (this.me ? this.me.S : 0.9), t.root.position, 1.55 * t.S); }
      else Cam.update(dt, v, 1.42 * h);
      if (this.me && !car) this.me.root.visible = !Phone.open;
      if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt * 1.5); const k = this.shake * 0.15; GFX.camera.position.x += (Math.random() - 0.5) * k; GFX.camera.position.y += (Math.random() - 0.5) * k; }
      GFX.follow(camAt);
    }
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.2; UI.hudTick(camAt, car); }
  }
};
const pick2 = a => a[Math.floor(Math.random() * a.length)];
Person.onStep = (p, at, k) => CityAudio.step(p, at, k);
addEventListener('load', () => Game.boot());
