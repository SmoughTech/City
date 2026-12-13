'use strict';
/* ================= CORE: sound =================
   One mixer for the whole game: voices, effects and ambience each on a bus with its own volume, a shared street echo, and
   sounds placed in the world (they pan and fade with distance from the camera). Recorded clips come from window.GAME_SFX
   (base64 Ogg, decoded once the player has clicked); everything else is synthesized. */
const Sound = {
  ctx: null, master: null, bus: {}, vol: { master: 0.9, voice: 0.9, sfx: 0.8, amb: 0.7 },
  clips: {}, decoding: false, ear: new V3(), earF: new V3(0, 0, -1), _noise: null, _brown: null,
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => { }); return this.ctx; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    let ctx; try { ctx = this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return null; }
    // a gentle limiter at the end so a pile-up of sounds never clips
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 10; lim.ratio.value = 5; lim.attack.value = 0.004; lim.release.value = 0.25;
    this.master = ctx.createGain(); this.master.gain.value = this.vol.master; this.master.connect(lim); lim.connect(ctx.destination);
    // the street echo: buildings either side throw sound back
    const verb = ctx.createConvolver(); verb.buffer = this.impulse(1.6); const vg = ctx.createGain(); vg.gain.value = 0.5; verb.connect(vg); vg.connect(this.master);
    const sends = { voice: 0.16, sfx: 0.22, amb: 0 };
    for (const k of ['voice', 'sfx', 'amb']) {
      const g = this.bus[k] = ctx.createGain(); g.gain.value = this.vol[k]; g.connect(this.master);
      if (sends[k]) { const s = ctx.createGain(); s.gain.value = sends[k]; g.connect(s); s.connect(verb); }
    }
    this.decode();
    return ctx;
  },
  running() { return this.ctx && this.ctx.state === 'running'; },
  setVol(k, v) { this.vol[k] = v; const n = k === 'master' ? this.master : this.bus[k]; if (n) n.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); },
  // a synthetic echo: early reflections off nearby walls, then a decaying tail
  impulse(sec) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 4.2) * 0.35 * Math.min(1, t / 0.02); }
      for (const [t, a] of [[0.019, 0.5], [0.031, 0.35], [0.047 + c * 0.006, 0.4], [0.071, 0.25], [0.094 - c * 0.008, 0.2]]) d[Math.floor(t * ctx.sampleRate)] += a * (c ? 0.9 : 1);
    }
    return b;
  },
  // clips: decoded in the background; a clip asked for before it is ready is simply skipped
  decode() {
    if (this.decoding || !window.GAME_SFX) return; this.decoding = true;
    for (const [k, list] of Object.entries(window.GAME_SFX)) {
      this.clips[k] = [];
      for (const b64 of list) {
        const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        this.ctx.decodeAudioData(u.buffer).then(buf => this.clips[k].push(buf)).catch(() => { });
      }
    }
  },
  clip(name) { const a = this.clips[name]; return a && a.length ? a[Math.floor(Math.random() * a.length)] : null; },
  noise() {
    if (this._noise) return this._noise;
    const ctx = this.ctx, b = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return (this._noise = b);
  },
  brown() { // deep rumbling noise, for distant traffic
    if (this._brown) return this._brown;
    const ctx = this.ctx, b = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = b.getChannelData(0);
    let y = 0; for (let i = 0; i < d.length; i++) { y = (y + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = y * 3.5; }
    return (this._brown = b);
  },
  // a sound source at a point in the world
  panner(p, hq) {
    const ctx = this.ctx, pan = ctx.createPanner();
    pan.panningModel = hq ? 'HRTF' : 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = 2.2; pan.rolloffFactor = 1.1; pan.maxDistance = 200;
    this.place(pan, p); return pan;
  },
  place(pan, p) { if (pan.positionX) { pan.positionX.value = p.x; pan.positionY.value = p.y; pan.positionZ.value = p.z; } else pan.setPosition(p.x, p.y, p.z); },
  far(p, max) { return p && Math.hypot(p.x - this.ear.x, p.z - this.ear.z) > max; },
  // play a recorded clip, at a point or straight to the ears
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
  // a looping source whose loudness (and place) the game sets every frame; silent ones cost little
  loop(make, p, bus) {
    const ctx = this.ctx, g = ctx.createGain(); g.gain.value = 0;
    const pan = p ? this.panner(p) : null; if (pan) { g.connect(pan); pan.connect(this.bus[bus || 'sfx']); } else g.connect(this.bus[bus || 'amb']);
    const L = { g, pan, nodes: make(g) || [], vol: 0,
      set(v, tc) { v = Math.max(0, v); if (Math.abs(v - this.vol) < 0.002) return; this.vol = v; g.gain.setTargetAtTime(v, ctx.currentTime, tc || 0.15); },
      at(q) { if (pan) Sound.place(pan, q); },
      stop() { for (const n of this.nodes) { try { n.stop(); } catch (e) { } } try { g.disconnect(); if (pan) pan.disconnect(); } catch (e) { } } };
    return L;
  },
  // building blocks for loops
  noiseSrc(brown) { const s = this.ctx.createBufferSource(); s.buffer = brown ? this.brown() : this.noise(); s.loop = true; s.loopStart = Math.random(); s.start(this.ctx.currentTime, Math.random() * 2); return s; },
  clipSrc(name) { const b = this.clip(name); if (!b) return null; const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start(this.ctx.currentTime, Math.random() * b.duration); return s; },
  filter(type, f, q) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; },
  chain(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[0]; },
  // a short synthesized tone, for beeps and horns
  tone(p, o) {
    if (!this.running() || p && this.far(p, o.max || 80)) return;
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0), g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol || 0.3, t + (o.att || 0.01)); g.gain.setValueAtTime(o.vol || 0.3, t + o.dur - (o.rel || 0.04)); g.gain.linearRampToValueAtTime(0, t + o.dur);
    let tail = g;
    if (o.lp) { const f = this.filter('lowpass', o.lp, 0.7); g.connect(f); tail = f; }
    if (p) { const pan = this.panner(p); tail.connect(pan); pan.connect(this.bus[o.bus || 'sfx']); } else tail.connect(this.bus[o.bus || 'sfx']);
    for (const f of o.freqs) { const os = ctx.createOscillator(); os.type = o.type || 'square'; os.frequency.setValueAtTime(f, t); if (o.bend) os.frequency.linearRampToValueAtTime(f * o.bend, t + o.dur); os.connect(g); os.start(t); os.stop(t + o.dur + 0.05); }
  },
  // the ears sit at the camera, facing where it looks
  listen(cam) {
    if (!this.ctx) return; const L = this.ctx.listener, p = cam.position, f = this.earF.set(0, 0, -1).applyQuaternion(cam.quaternion), t = this.ctx.currentTime;
    this.ear.copy(p);
    if (L.positionX) { L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02); L.forwardX.setTargetAtTime(f.x, t, 0.02); L.forwardY.setTargetAtTime(f.y, t, 0.02); L.forwardZ.setTargetAtTime(f.z, t, 0.02); L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
};
// browsers only allow sound after the player has clicked or pressed a key
if (typeof window !== 'undefined') for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => Sound.ensure(), { capture: true });
