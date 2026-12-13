'use strict';
/* ================= CITY: start-up and the frame loop ================= */
const Game = {
  mode: 'creator', me: null, myLook: null, people: new Map(), previewP: null, input: { mx: 0, mz: 0, gait: 1, jump: false }, walk: false,
  view: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, g: 1 }, t: 0, hudT: 0,
  boot() {
    GFX.init($('game'));
    Input.init(GFX.renderer.domElement);
    CityView.build(1);
    Cam.init(CityView.world); Net.world = CityView.world;
    UI.init();
    this.spot = CITY.spawn(CityView.city, () => 0.4);
    this.preview(UI.look);
    GFX.renderer.domElement.addEventListener('click', () => { if (this.mode === 'play' && !UI.menuOpen) Input.lock(); });
    Input.onLock = locked => { UI.hint(); if (!locked && this.mode === 'play' && !UI.menuOpen && document.activeElement !== $('chatIn')) UI.menu(true); };
    Input.onKey = e => {
      if (this.mode !== 'play') return false;
      if (e.code === 'Escape') { if (performance.now() - (UI.menuAt || 0) < 400) return true; if (UI.menuOpen) UI.resume(); else UI.menu(true); return true; }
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
        if (m.seed !== CityView.seed) { CityView.build(m.seed); Cam.init(CityView.world); Net.world = CityView.world; }
        this.preview(null);
        this.myLook = m.me.look;
        this.me = new Person(m.me.look); GFX.scene.add(this.me.root);
        for (const p of m.players) this.addPerson(p);
        Cam.yaw = m.at[3]; Cam.pitch = 0.3; Cam.want = Cam.dist = 6;
        this.mode = 'play'; UI.playing();
        UI.say(`Welcome to the city, <b>${UI.esc(m.me.name)}</b>.`, true);
      },
      add: m => this.addPerson(m.p),
      del: m => { const p = this.people.get(m.id); if (p) { p.dispose(); this.people.delete(m.id); } Net.others.delete(m.id); },
      look: m => { if (m.id === Net.id) { this.myLook = m.look; if (this.me) this.me.setLook(m.look); } else { const p = this.people.get(m.id); if (p) p.setLook(m.look); } },
      chat: m => UI.say(`<b>${UI.esc(m.name)}</b> ${UI.esc(m.text)}`),
      sys: m => UI.say(UI.esc(m.text), true),
      fail: reason => { this.mode = 'creator'; UI.failed(reason); },
      lost: reason => { this.mode = 'creator'; this.reset(); UI.openCreator(false); UI.failed(reason + ' Press Enter the city to rejoin.'); }
    });
  },
  addPerson(p) { if (p.id === Net.id || this.people.has(p.id)) return; const P = new Person(p.look, { name: p.name }); GFX.scene.add(P.root); this.people.set(p.id, P); },
  reset() { if (this.me) { this.me.dispose(); this.me = null; } for (const p of this.people.values()) p.dispose(); this.people.clear(); Net.others.clear(); Net.me = null; },
  frame(dt) {
    this.t += dt;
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
    GFX.render();
    Input.endFrame();
  },
  tickNet(dt, frozen) {
    if (!Net.me) return;
    const inp = this.input; let mx = 0, mz = 0;
    const typing = document.activeElement === $('chatIn');
    if (!frozen && !typing && !UI.menuOpen) {
      const f = (Input.held('KeyW', 'ArrowUp') ? 1 : 0) - (Input.held('KeyS', 'ArrowDown') ? 1 : 0);
      const r = (Input.held('KeyD', 'ArrowRight') ? 1 : 0) - (Input.held('KeyA', 'ArrowLeft') ? 1 : 0);
      const [fx, fz] = Cam.fwd();
      mx = fx * f - fz * r; mz = fz * f + fx * r;
      const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
      if (Input.pressed('KeyC')) this.walk = !this.walk;
      if (Input.pressed('Space')) inp.jump = true;
      Cam.input(Input.dx, Input.dy, Input.wheel);
    }
    inp.mx = mx; inp.mz = mz;
    inp.gait = Input.held('ShiftLeft', 'ShiftRight') && !frozen ? 2 : this.walk ? 0 : 1;
    Net.tick(dt, inp);
    const v = Net.view(this.view);
    if (this.me) this.me.update(dt, v);
    for (const [id, o] of Net.others) { const p = this.people.get(id); if (p) p.update(dt, Net.sample(o)); }
    if (!frozen) { Cam.update(dt, v, 1.55 * (this.myLook ? this.myLook.height : 1)); GFX.follow(v); }
    if ((this.hudT -= dt) <= 0) { this.hudT = 0.25; UI.hudTick(v); }
  }
};
addEventListener('load', () => Game.boot());
