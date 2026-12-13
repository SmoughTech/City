// Core: the multiplayer hub. Owns the WebSocket server, the fixed-rate tick and snapshot sends.
// The game plugs in through handlers: join, leave, message, tick, snapshot.
const WebSocket = require('ws');

class Hub {
  constructor(o) {
    this.port = o.port;
    this.protocol = o.protocol;
    this.tickRate = o.tickRate || 30;
    this.sendEvery = o.sendEvery || 2;
    this.log = o.log || (() => {});
    this.clients = new Map();
    this.nextId = 1;
    this.tickNo = 0;
    this.time = 0;
    this.game = null;
    this.onListen = o.onListen || null;
    this.onError = o.onError || null;
  }

  start(game) {
    this.game = game;
    this.wss = new WebSocket.Server({ port: this.port, perMessageDeflate: false, maxPayload: 64 * 1024 });
    this.wss.on('connection', ws => this.accept(ws));
    this.wss.on('listening', () => { if (this.onListen) this.onListen(this.port); });
    // a busy port or a refused address: stop cleanly and tell the owner instead of crashing the process
    this.wss.on('error', e => { this.log('server error: ' + e.message); this.stop(); if (this.onError) this.onError(e); });
    const dt = 1 / this.tickRate;
    let last = process.hrtime.bigint(), acc = 0;
    this.timer = setInterval(() => {
      const now = process.hrtime.bigint();
      acc += Number(now - last) / 1e9; last = now;
      if (acc > 0.5) acc = 0.5; // after a long stall, do not try to catch up forever
      while (acc >= dt) { acc -= dt; this.step(dt); }
    }, 1000 / this.tickRate / 2);
    this.pinger = setInterval(() => { for (const c of this.clients.values()) if (c.joined) this.send(c, { t: 'ping', c: Date.now() }); }, 2000);
    this.log(`listening on ${this.port}`);
  }

  stop() {
    if (this.stopped) return; this.stopped = true;
    clearInterval(this.timer); clearInterval(this.pinger);
    for (const c of this.clients.values()) try { c.ws.close(1001, 'server stopping'); } catch (e) { }
    if (this.wss) this.wss.close();
  }

  accept(ws) {
    const c = { id: this.nextId++, ws, joined: false, rtt: 0, budget: 120, last: Date.now() };
    this.clients.set(c.id, c);
    ws.on('message', data => {
      if (--c.budget < 0) return; // flood guard, refilled every second
      let m; try { m = JSON.parse(data); } catch (e) { return; }
      if (!m || typeof m.t !== 'string') return;
      c.last = Date.now();
      if (!c.joined) {
        if (m.t !== 'hello') return;
        if (m.proto !== this.protocol) { this.send(c, { t: 'reject', reason: m.proto > this.protocol ? 'The server is older than your game. Ask for the server to be updated.' : 'Your game is out of date. Restart the launcher to update.' }); ws.close(); return; }
        const r = this.game.join(c, m);
        if (!r || !r.ok) { this.send(c, { t: 'reject', reason: (r && r.reason) || 'Could not join.' }); ws.close(); return; }
        c.joined = true;
        return;
      }
      if (m.t === 'pong') { c.rtt = Math.max(0, Date.now() - (+m.c || 0)); return; }
      try { this.game.message(c, m); } catch (e) { this.log('message error: ' + e.stack); }
    });
    ws.on('close', () => { this.clients.delete(c.id); if (c.joined) try { this.game.leave(c); } catch (e) { this.log('leave error: ' + e.stack); } });
    ws.on('error', () => { });
  }

  step(dt) {
    this.tickNo++; this.time += dt;
    if (this.tickNo % this.tickRate === 0) for (const c of this.clients.values()) c.budget = 120;
    try { this.game.tick(dt, this.time); } catch (e) { this.log('tick error: ' + e.stack); }
    if (this.tickNo % this.sendEvery === 0) for (const c of this.clients.values()) {
      if (!c.joined || c.ws.readyState !== 1) continue;
      if (c.ws.bufferedAmount > 512 * 1024) continue; // a stalled connection skips snapshots instead of piling them up
      const s = this.game.snapshot(c);
      if (s) this.send(c, s);
    }
  }

  send(c, m) { if (c.ws.readyState === 1) c.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  broadcast(m, except) { const s = JSON.stringify(m); for (const c of this.clients.values()) if (c.joined && c !== except) this.send(c, s); }
}

module.exports = { Hub };
