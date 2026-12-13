'use strict';
/* ================= CORE: network client =================
   Sends one input every 1/30 s and moves the local player straight away with the same movement code the server runs
   (prediction). Each snapshot says which input the server reached; the client rewinds to the server's position and replays
   the inputs not yet confirmed, then hides the correction by easing it out. Other players are drawn a little in the past,
   between two snapshots, so they move smoothly. */
const Net = {
  ws: null, id: 0, open: false, seq: 0, pending: [], rtt: 0,
  me: null, prev: null, err: new V3(), world: null, handlers: {},
  others: new Map(),   // id -> {buf: [[tm, x, y, z, yaw, vx, vz, g]], st}
  clock: null, delay: 0.12, STEP: 1 / 30, acc: 0,
  connect(url, hello, handlers) {
    this.handlers = handlers || {};
    let ws;
    try { ws = this.ws = new WebSocket(url); } catch (e) { setTimeout(() => this.fire('fail', 'That server address does not look right.'), 0); return; }
    let welcomed = false;
    ws.onopen = () => { this.open = true; this.send(Object.assign({ t: 'hello', proto: CITY.PROTOCOL }, hello)); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (er) { return; } if (m.t === 'welcome') welcomed = true; this.recv(m); };
    ws.onclose = e => { this.open = false; this.fire(welcomed ? 'lost' : 'fail', welcomed ? 'Connection to the server was lost.' : (this.rejected || `Could not reach the server at ${url}.`)); };
    ws.onerror = () => { };
  },
  close() { if (this.ws) { this.ws.onclose = null; try { this.ws.close(); } catch (e) { } } this.open = false; },
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); },
  fire(k, a) { const h = this.handlers[k]; if (h) h(a); },
  recv(m) {
    switch (m.t) {
      case 'welcome':
        this.id = m.id; this.me = CORE_MOVE.fresh(m.at[0], m.at[1], m.at[2], m.at[3]); this.prev = Object.assign({}, this.me);
        this.pending.length = 0; this.seq = 0; this.err.set(0, 0, 0);
        this.fire('welcome', m); break;
      case 'reject': this.rejected = m.reason; break;
      case 'ping': this.send({ t: 'pong', c: m.c }); break;
      case 's': this.snapshot(m); break;
      default: this.fire(m.t, m);
    }
  },
  snapshot(m) {
    const now = performance.now() / 1000;
    // server clock estimate: the lowest offset seen recently is the one with the least network delay in it
    const off = m.tm - now;
    if (this.clock === null || off > this.clock) this.clock = off; else this.clock += (off - this.clock) * 0.02;
    if (m.rtt) this.rtt = m.rtt;
    for (const r of m.p) {
      let o = this.others.get(r[0]);
      if (!o) { o = { buf: [], st: { x: r[1], y: r[2], z: r[3], yaw: r[4], vx: 0, vy: 0, vz: 0, g: 1 } }; this.others.set(r[0], o); }
      o.buf.push([m.tm, r[1], r[2], r[3], r[4], r[5], r[6], r[7]]);
      if (o.buf.length > 30) o.buf.shift();
      o.seen = m.tm;
    }
    // reconcile the local player
    if (!this.me) return;
    const before = new V3(this.me.x, this.me.y, this.me.z);
    while (this.pending.length && this.pending[0].s <= m.a) this.pending.shift();
    const s = this.me, a = m.me;
    s.x = a[0]; s.y = a[1]; s.z = a[2]; s.vx = a[3]; s.vy = a[4]; s.vz = a[5]; s.g = a[6]; s.yaw = a[7];
    for (const inp of this.pending) CORE_MOVE.step(s, inp, this.STEP, this.world);
    const e = before.sub(new V3(s.x, s.y, s.z));
    if (e.lengthSq() > 25) this.err.set(0, 0, 0); else this.err.add(e); // a big jump (teleport) is taken at once
  },
  // called every frame with the current input; runs the fixed 30 Hz steps
  tick(dt, input) {
    if (!this.me) return;
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= this.STEP) {
      this.acc -= this.STEP;
      const inp = { s: ++this.seq, mx: input.mx, mz: input.mz, gait: input.gait, jump: input.jump ? 1 : 0 };
      input.jump = false;
      this.prev = Object.assign(this.prev || {}, this.me);
      CORE_MOVE.step(this.me, inp, this.STEP, this.world);
      this.pending.push(inp); if (this.pending.length > 90) this.pending.shift();
      this.send({ t: 'in', s: inp.s, mx: Math.round(inp.mx * 1000) / 1000, mz: Math.round(inp.mz * 1000) / 1000, gait: inp.gait, jump: inp.jump });
    }
    this.err.multiplyScalar(Math.exp(-dt * 12));
  },
  // where to draw the local player this frame: between the last two steps, plus the eased correction
  view(out) {
    const a = this.acc / this.STEP, p = this.prev, s = this.me;
    let dy = s.yaw - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    return Object.assign(out, { x: lerp(p.x, s.x, a) + this.err.x, y: lerp(p.y, s.y, a) + this.err.y, z: lerp(p.z, s.z, a) + this.err.z, yaw: p.yaw + dy * a, vx: s.vx, vy: s.vy, vz: s.vz, g: s.g });
  },
  // other players at (server time - delay)
  sample(o) {
    const t = performance.now() / 1000 + (this.clock || 0) - this.delay, b = o.buf, st = o.st;
    if (!b.length) return st;
    let i = b.length - 1;
    while (i > 0 && b[i - 1][0] > t) i--;
    const B = b[i], A = b[i - 1] || B;
    const k = B[0] > A[0] ? clamp((t - A[0]) / (B[0] - A[0]), 0, 1.2) : 1;
    let dy = B[4] - A[4]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    st.x = lerp(A[1], B[1], k); st.y = lerp(A[2], B[2], k); st.z = lerp(A[3], B[3], k); st.yaw = A[4] + dy * Math.min(1, k);
    st.vx = B[5]; st.vz = B[6]; st.g = B[7];
    return st;
  }
};
