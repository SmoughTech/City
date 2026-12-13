'use strict';
/* ================= CORE: network client =================
   Sends one input every 1/30 s and moves the local player straight away with the same code the server runs (prediction):
   on foot the walking code, at the wheel the car physics. Each snapshot says which input the server reached; the client
   rewinds to the server's state and replays the inputs not yet confirmed, then hides the correction by easing it out.
   Everything else (other players, citizens, cars) is drawn a little in the past, between two snapshots, so it moves smoothly. */
const Net = {
  ws: null, id: 0, open: false, seq: 0, pending: [], rtt: 0,
  mode: 'foot', veh: 0, seat: 0, carType: null, status: [100, 0, 0, 0],
  me: null, prev: null, err: new V3(), errYaw: 0, world: null, handlers: {},
  others: new Map(),   // players: id -> {buf, st}
  ents: new Map(),     // citizens: id -> {buf, info, st}
  cars: new Map(),     // cars: id -> {buf, info, st}
  clock: null, delay: 0.12, STEP: 1 / 30, acc: 0,
  connect(url, hello, handlers) {
    this.handlers = handlers || {};
    let ws;
    try { ws = this.ws = new WebSocket(url); } catch (e) { setTimeout(() => this.fire('fail', 'That server address does not look right.'), 0); return; }
    let welcomed = false;
    ws.onopen = () => { this.open = true; this.send(Object.assign({ t: 'hello', proto: CITY.PROTOCOL }, hello)); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } if (m.t === 'welcome') welcomed = true; this.recv(m); };
    ws.onclose = () => { this.open = false; this.fire(welcomed ? 'lost' : 'fail', welcomed ? 'Connection to the server was lost.' : (this.rejected || `Could not reach the server at ${url}.`)); };
    ws.onerror = () => { };
  },
  close() { if (this.ws) { this.ws.onclose = null; try { this.ws.close(); } catch (e) { } } this.open = false; },
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); },
  fire(k, a) { const h = this.handlers[k]; if (h) h(a); },
  recv(m) {
    switch (m.t) {
      case 'welcome':
        this.id = m.id; this.mode = 'foot'; this.veh = 0; this.seat = 0;
        this.me = CORE_MOVE.fresh(m.at[0], m.at[1], m.at[2], m.at[3]); this.prev = Object.assign({}, this.me);
        this.pending.length = 0; this.seq = 0; this.err.set(0, 0, 0);
        this.fire('welcome', m); break;
      case 'reject': this.rejected = m.reason; break;
      case 'ping': this.send({ t: 'pong', c: m.c }); break;
      case 's': this.snapshot(m); break;
      case 'veh': this.switchTo(m.id, m.seat, m.at); this.fire('veh', m); break;
      default: this.fire(m.t, m);
    }
  },
  // getting in or out of a car changes what the local prediction moves
  switchTo(id, seat, at) {
    this.veh = id; this.seat = seat; this.pending.length = 0; this.err.set(0, 0, 0); this.errYaw = 0;
    const car = id ? this.cars.get(id) : null;
    if (id && seat === 0 && car) {
      this.mode = 'drive'; this.carType = CITY.CAR_TYPES[car.info.t];
      const s = this.sampleCar(car, true);
      this.me = Object.assign(CORE_CAR.fresh(s.x, s.z, s.yaw), { y: s.y, vx: Math.sin(s.yaw) * s.sp, vz: Math.cos(s.yaw) * s.sp, steer: s.steer });
    } else if (id && seat === 0) { this.mode = 'pending'; } // the car has not been described yet; the next snapshot will
    else if (id) { this.mode = 'ride'; }
    else {
      this.mode = 'foot';
      const p = at || [this.me.x, this.me.y, this.me.z, this.me.yaw];
      this.me = CORE_MOVE.fresh(p[0], p[1], p[2], p[3]);
    }
    this.prev = Object.assign({}, this.me);
  },
  snapshot(m) {
    const now = performance.now() / 1000;
    // server clock estimate: the lowest offset seen recently is the one with the least network delay in it
    const off = m.tm - now;
    if (this.clock === null || off > this.clock) this.clock = off; else this.clock += (off - this.clock) * 0.02;
    if (m.rtt) this.rtt = m.rtt;
    if (m.h != null) this.fire('clock', m.h);
    const push = (map, id, row, info) => {
      let o = map.get(id);
      if (!o) { o = { buf: [], info: info || {}, st: {} }; map.set(id, o); }
      o.buf.push(row); if (o.buf.length > 30) o.buf.shift();
      return o;
    };
    for (const r of m.p) push(this.others, r[0], [m.tm, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10]]);
    if (m.ni) for (const r of m.ni) { const o = this.ents.get(r[0]) || { buf: [], st: {} }; o.info = { look: r[1], name: r[2], job: r[3], place: r[4] }; this.ents.set(r[0], o); this.fire('npcIn', r[0]); }
    if (m.ng) for (const id of m.ng) { this.ents.delete(id); this.fire('npcOut', id); }
    if (m.n) for (const r of m.n) { const o = this.ents.get(r[0]); if (o) { o.buf.push([m.tm, r[1] / 20, r[2] / 20, r[3] / 100, r[4], r[5] / 10, r[6]]); if (o.buf.length > 20) o.buf.shift(); } }
    if (m.vi) for (const r of m.vi) { const o = this.cars.get(r[0]) || { buf: [], st: {} }; o.info = { t: r[1], c: r[2], npc: r[3] || null }; this.cars.set(r[0], o); this.fire('carIn', r[0]); }
    if (m.vg) for (const id of m.vg) { this.cars.delete(id); this.fire('carOut', id); }
    if (m.v) for (const r of m.v) { const o = this.cars.get(r[0]); if (o) { o.buf.push([m.tm, r[1] / 20, r[2] / 20, r[3] / 1000, r[4] / 10, r[5] / 100, r[6], r[7] / 100]); if (o.buf.length > 20) o.buf.shift(); } }
    if (m.st) {
      this.status = m.st;
      if (m.st[2] !== this.veh || m.st[3] !== this.seat) this.switchTo(m.st[2], m.st[3]);
      else if (this.mode === 'pending' && this.cars.has(this.veh) && this.cars.get(this.veh).buf.length) this.switchTo(this.veh, this.seat);
    }
    // reconcile the local player (or the car they drive)
    if (!this.me) return;
    while (this.pending.length && this.pending[0].s <= m.a) this.pending.shift();
    const s = this.me, before = new V3(s.x, s.y, s.z), yaw0 = s.yaw;
    if (this.mode === 'drive' && m.mv) {
      const a = m.mv;
      Object.assign(s, { x: a[0], y: a[1], z: a[2], yaw: a[3], vx: a[4], vz: a[5], w: a[6], steer: a[7] });
      for (const inp of this.pending) CORE_CAR.step(s, inp, this.STEP, this.world, this.carType);
    } else if (this.mode === 'foot' && m.me) {
      const a = m.me;
      s.x = a[0]; s.y = a[1]; s.z = a[2]; s.vx = a[3]; s.vy = a[4]; s.vz = a[5]; s.g = a[6]; s.yaw = a[7];
      for (const inp of this.pending) CORE_MOVE.step(s, this.footInput(inp), this.STEP, this.world);
    } else return;
    const e = before.sub(new V3(s.x, s.y, s.z));
    if (e.lengthSq() > 25) { this.err.set(0, 0, 0); this.errYaw = 0; } else { this.err.add(e); let dy = yaw0 - s.yaw; this.errYaw += Math.atan2(Math.sin(dy), Math.cos(dy)); }
  },
  // the server ignores walking while you are knocked down, and turns you to face your aim in a fight
  footInput(inp) { return this.status[1] & 10 ? { mx: 0, mz: 0, gait: 1 } : inp; },
  // called every frame with the current input; runs the fixed 30 Hz steps
  tick(dt, input) {
    if (!this.me) return;
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= this.STEP) {
      this.acc -= this.STEP;
      const inp = { s: ++this.seq, mx: input.mx, mz: input.mz, gait: input.gait, jump: input.jump ? 1 : 0, th: input.th, st: input.st, hb: input.hb ? 1 : 0, face: input.face };
      input.jump = false;
      this.prev = Object.assign(this.prev || {}, this.me);
      if (this.mode === 'drive') CORE_CAR.step(this.me, inp, this.STEP, this.world, this.carType);
      else if (this.mode === 'foot') CORE_MOVE.step(this.me, this.footInput(inp), this.STEP, this.world);
      this.pending.push(inp); if (this.pending.length > 90) this.pending.shift();
      const r3 = v => Math.round(v * 1000) / 1000;
      this.send({ t: 'in', s: inp.s, mx: r3(inp.mx || 0), mz: r3(inp.mz || 0), gait: inp.gait, jump: inp.jump, th: inp.th || 0, st: r3(inp.st || 0), hb: inp.hb, face: inp.face == null ? null : r3(inp.face) });
    }
    this.err.multiplyScalar(Math.exp(-dt * 12)); this.errYaw *= Math.exp(-dt * 12);
  },
  // where to draw the local player (or car) this frame: between the last two steps, plus the eased correction
  view(out) {
    const a = this.acc / this.STEP, p = this.prev, s = this.me;
    let dy = s.yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    return Object.assign(out, { x: lerp(p.x, s.x, a) + this.err.x, y: lerp(p.y, s.y, a) + this.err.y, z: lerp(p.z, s.z, a) + this.err.z, yaw: p.yaw + dy * a + this.errYaw, vx: s.vx, vy: s.vy || 0, vz: s.vz, g: s.g, w: s.w || 0, steer: s.steer || 0 });
  },
  serverNow() { return performance.now() / 1000 + (this.clock || 0); },
  // the two buffered rows around (server time - delay), and how far between them
  bracket(b, delay) {
    const t = this.serverNow() - (delay || this.delay);
    let i = b.length - 1;
    while (i > 0 && b[i - 1][0] > t) i--;
    const B = b[i], A = b[i - 1] || B;
    const k = B[0] > A[0] ? clamp((t - A[0]) / (B[0] - A[0]), 0, 1.25) : 1;
    return [A, B, k];
  },
  sample(o) {
    const b = o.buf, st = o.st; if (!b.length) return st;
    const [A, B, k] = this.bracket(b);
    let dy = B[4] - A[4]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    st.x = lerp(A[1], B[1], k); st.y = lerp(A[2], B[2], k); st.z = lerp(A[3], B[3], k); st.yaw = A[4] + dy * Math.min(1, k);
    st.vx = B[5]; st.vz = B[6]; st.g = B[7]; st.guard = B[8] & 1; st.down = B[8] & 2; st.phone = B[8] & 4; st.serve = B[8] & 8; st.veh = B[9]; st.seat = B[10];
    return st;
  },
  sampleNpc(o) {
    const b = o.buf, st = o.st; if (!b.length) return null;
    const [A, B, k] = this.bracket(b, 0.2);
    let dy = B[3] - A[3]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    st.x = lerp(A[1], B[1], k); st.z = lerp(A[2], B[2], k); st.yaw = A[3] + dy * Math.min(1, k);
    const sp = B[5]; st.vx = Math.sin(st.yaw) * sp; st.vz = Math.cos(st.yaw) * sp; st.g = 1;
    st.down = B[4] & 4; st.guard = B[4] & 8; st.flee = B[4] & 32; st.phone = B[4] & 64; st.talking = B[4] & 128; st.doing = B[6];
    return st;
  },
  sampleCar(o, latest) {
    const b = o.buf, st = o.st; if (!b.length) return null;
    const [A, B, k] = latest ? [b[b.length - 1], b[b.length - 1], 1] : this.bracket(b, 0.15);
    let dy = B[3] - A[3]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    st.x = lerp(A[1], B[1], k); st.z = lerp(A[2], B[2], k); st.yaw = A[3] + dy * Math.min(1, k);
    st.sp = lerp(A[4], B[4], Math.min(1, k)); st.steer = B[5]; st.driver = B[6]; st.y = lerp(A[7], B[7], Math.min(1, k));
    return st;
  }
};
