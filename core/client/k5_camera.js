'use strict';
/* ================= CORE: follow camera =================
   Third person: orbits the player with the mouse, zooms with the wheel from over-the-shoulder out to a high city view,
   and pulls in when a wall would come between the camera and the player. */
const Cam = {
  yaw: Math.PI, pitch: 0.32, dist: 6, want: 6, min: 2.2, max: 60, sens: 0.0024, invert: false,
  target: new V3(), pos: new V3(), _w: null,
  init(world) { this._w = world; },
  idle: 9,
  input(dx, dy, wheel) {
    if (dx || dy) this.idle = 0;
    this.yaw -= dx * this.sens;
    this.pitch = clamp(this.pitch + dy * this.sens * (this.invert ? -1 : 1), -0.35, 1.45);
    if (wheel) this.want = clamp(this.want * (wheel > 0 ? 1.15 : 1 / 1.15), this.min, this.max);
  },
  // in a car: swing round behind it when the mouse has been left alone and the car is moving
  chase(dt, yaw, speed) {
    this.idle += dt;
    if (this.idle < 1.2 || Math.abs(speed) < 2) return;
    const want = speed < 0 ? yaw + Math.PI : yaw;
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 2.2);
    this.pitch += (0.26 - this.pitch) * Math.min(1, dt * 1.5);
  },
  // forward and right along the ground, for movement keys
  fwd() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; },
  update(dt, at, height) {
    this.inTalk = false;
    this.dist += (this.want - this.dist) * Math.min(1, dt * 8);
    const h = height || 1.6;
    // a little over the right shoulder up close, centred when far out
    const side = clamp(1 - (this.dist - 3) / 8, 0, 1) * 0.55;
    const [fx, fz] = this.fwd();
    this.target.set(at.x - fz * side, at.y + h - Math.min(0.25, this.dist * 0.02), at.z + fx * side);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let px = this.target.x - fx * cp * this.dist, py = this.target.y + sp * this.dist, pz = this.target.z - fz * cp * this.dist;
    if (this._w) {
      const f = this._w.ray(this.target.x, this.target.y, this.target.z, px, py, pz);
      if (f < 1) { const k = Math.max(0.08, f - 0.4 / Math.max(1, this.dist)); px = lerp(this.target.x, px, k); py = lerp(this.target.y, py, k); pz = lerp(this.target.z, pz, k); }
    }
    if (py < 0.35) py = 0.35;
    this.pos.set(px, py, pz);
    const c = GFX.camera; c.position.copy(this.pos); c.lookAt(this.target);
  },
  // first person, from the eyes (looking at the phone): the body is hidden, the view keeps the camera's heading
  firstPerson(at, person) {
    const S = person ? person.S || 1 : 1, eye = at.y + 1.62 * S, [fx, fz] = this.fwd();
    const c = GFX.camera; c.position.set(at.x + fx * 0.12, eye, at.z + fz * 0.12);
    c.lookAt(at.x + fx * 5, eye - 0.35, at.z + fz * 5);
  },
  // a conversation: over my shoulder onto their face, which sits left of centre (the conversation panel is on the right)
  talk(dt, me, meH, them, themH) {
    const dx = them.x - me.x, dz = them.z - me.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, rx = -uz, rz = ux;
    const want = this._tp || (this._tp = new V3()), look = this._tl || (this._tl = new V3()), c = GFX.camera;
    want.set(me.x - ux * 0.6 + rx * 0.42, me.y + meH * 1.02, me.z - uz * 0.6 + rz * 0.42);
    look.set(them.x + rx * 0.3, them.y + themH * 0.97, them.z + rz * 0.3);
    if (!this.inTalk) { this.inTalk = true; this._cp = (this._cp || new V3()).copy(c.position); this._cl = (this._cl || new V3()).copy(this.target); }
    const k = 1 - Math.exp(-dt * 5);
    this._cp.lerp(want, k); this._cl.lerp(look, k);
    c.position.copy(this._cp); c.lookAt(this._cl);
  },
  // an orbit for showing a character (the creator screen)
  showcase(dt, at, t) {
    const a = t * 0.25 + 0.4, d = 3.4;
    GFX.camera.position.set(at.x + Math.sin(a) * d * 0.6 + 0.6, at.y + 1.45, at.z + Math.cos(a) * d * 0.25 + d * 0.9);
    GFX.camera.lookAt(at.x + 0.55, at.y + 1.0, at.z);
  }
};
