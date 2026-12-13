/* ================= MUSIC AND SURROUNDINGS (client) ================= */
/* Streams from game/audio through <audio> elements; every element's volume is master x music (or surroundings) x its own fade. */
const AudioLoop = {
  make(name, loop) { try { const a = new Audio('audio/' + name + '.ogg'); a.loop = !!loop; a.preload = 'auto'; a.volume = 0; return a; } catch (e) { return null; } },
  play(a) { if (!a) return; try { const p = a.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { } },
  /* move an entry's fade toward its target and write the element's volume */
  fade(e, dt, base) { if (!e || !e.el) return; const k = e.speed || 0.5; e.f += Math.sign(e.target - e.f) * Math.min(Math.abs(e.target - e.f), k * dt); try { e.el.volume = clamp(e.f * e.gain * base, 0, 1); } catch (x) { } }
};
/* music by situation: town tunes inside walls, roaming tunes out in the wilds, a sad one at night, the battle theme in fights, the defeat theme when you fall */
const Music = {
  cur: null, fading: [], ctx: '', gapUntil: 0, last: '', hp0: null, combatUntil: 0, wasDead: false,
  pools: { town: ['mus_town1', 'mus_town2', 'mus_town3', 'mus_town4'], explore: ['mus_explore1', 'mus_explore2', 'mus_explore3', 'mus_explore4'], night: ['mus_night1', 'mus_explore2', 'mus_explore1'], combat: ['mus_battle'] },
  start(name, loop, speed) { const el = AudioLoop.make(name, loop); if (!el) return; this.cur = { el, name, f: 0, target: 1, gain: name === 'mus_battle' ? 0.9 : 1, speed: speed || 0.35 }; this.last = name; AudioLoop.play(el); },
  stop(sec) { if (!this.cur) return; this.cur.target = 0; this.cur.speed = 1 / Math.max(0.2, sec); this.fading.push(this.cur); this.cur = null; },
  context(c) {
    const y = Net.you; if (!y || !c) return ''; if (y.dead) return 'dead'; const now = performance.now() / 1000;
    if (this.hp0 != null && y.hp < this.hp0 - 2) this.combatUntil = now + 14; this.hp0 = y.hp;
    if (c.pos.x > SH.DUN.x || now < this.combatUntil || !$('waveTag').classList.contains('hidden') || (y.bm && G.night > 0.2) || !$('capBar').classList.contains('hidden')) return 'combat';
    const st = SH.settlementAt(c.pos.x, c.pos.z, 6); if (st === 'town' || (st && Forts.mine(st))) return 'town';
    for (const s of Structs.map.values()) if (s.type === 'town_banner' && s.built && s.owner === Net.name && Math.hypot(s.x - c.pos.x, s.z - c.pos.z) < 32) return 'town';
    return G.night > 0.55 ? 'night' : 'explore';
  },
  step(dt) { if (SH.CITY_MODE) { if (this.cur) this.stop(1); for (const e of this.fading) AudioLoop.fade(e, dt, 0); return; }   // City: no fantasy soundtrack
    return this.step0(dt); },
  step0(dt) {
    const base = SFX.vols.master * SFX.vols.music, c = me(), now = performance.now() / 1000;
    if (SFX.ctx) {
      const ctx = this.context(c);
      if (ctx !== this.ctx) {
        const prev = this.ctx; this.ctx = ctx;
        if (ctx === 'dead') { this.stop(1.5); this.start('mus_defeat', false, 1); this.gapUntil = 1e12; }
        else if (ctx === 'combat') { if (!this.cur || this.cur.name !== 'mus_battle') { this.stop(2); this.start('mus_battle', true, 0.8); } }
        else if (prev === 'combat' || prev === 'dead') { this.stop(prev === 'dead' ? 3 : 5); this.gapUntil = now + rand(4, 10); }
        else if (!prev) this.gapUntil = now + 3;
        else if (this.cur && !(this.pools[ctx] || []).includes(this.cur.name)) { this.stop(5); this.gapUntil = now + 3; }
      }
      if (this.cur && this.cur.el.ended) { this.cur = null; this.gapUntil = now + (this.ctx === 'dead' ? 1e12 : rand(40, 110)); }
      if (!this.cur && now >= this.gapUntil && this.pools[this.ctx]) { const P = this.pools[this.ctx].filter(n => n !== this.last); this.start(pick(P.length ? P : this.pools[this.ctx]), this.ctx === 'combat'); }
    }
    AudioLoop.fade(this.cur, dt, base);
    for (let i = this.fading.length - 1; i >= 0; i--) { const e = this.fading[i]; AudioLoop.fade(e, dt, base); if (e.f <= 0.001) { try { e.el.pause(); e.el.src = ''; } catch (x) { } this.fading.splice(i, 1); } }
  }
};
/* surroundings: one background loop for the biome and time of day, plus running water near rivers and lakes and crackling near fires */
const Amb = {
  base: null, old: [], water: null, fire: null, scanT: 0, waterD: 99, fireD: 99,
  pickBase(c) {
    if (SH.CITY_MODE) return G.night > 0.55 ? 'amb_forest_night' : 'amb_clearing';   // City: birds and crickets, loud only by the parks (see step)
    if (c.pos.x > SH.DUN.x && !Lane.in(c.pos)) return 'amb_cave'; const night = G.night > 0.55, y = Net.you;
    if (y && y.bm && G.night > 0.2) return 'amb_spooky';
    const b = SH.BIOMES[SH.biomeAt(c.pos.x, c.pos.z)].id;
    switch (b) {
      case 'meadow': return night ? 'amb_forest_night' : 'amb_clearing';
      case 'plains': return night ? 'amb_forest_night' : G.night > 0.25 ? 'amb_evening' : 'amb_clearing';
      case 'forest': return night ? 'amb_forest_night' : 'amb_forest_day';
      case 'swamp': return 'amb_swamp';
      case 'taiga': return night ? 'amb_winter' : 'amb_pine';
      case 'snow': return GH(c.pos.x, c.pos.z) > 9 ? 'amb_peak' : 'amb_winter';
      case 'badlands': return 'amb_desert';
      case 'ash': return 'amb_embers';
    }
    return 'amb_clearing';
  },
  layer(name) { const el = AudioLoop.make(name, true); AudioLoop.play(el); return { el, name, f: 0, target: 0, gain: 1, speed: 0.4 }; },
  scan(c) {
    // nearest water: sample rings around you
    let wd = 99; for (const r of [3, 7, 12, 18]) { for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, x = c.pos.x + Math.cos(a) * r, z = c.pos.z + Math.sin(a) * r; if (SH.waterDepth(x, z) > 0.15) { wd = r; break; } } if (wd < 99) break; }
    this.waterD = c.pos.x > SH.DUN.x ? 99 : wd;
    let fd = 99; for (const s of Structs.map.values()) if (Math.abs(s.x - c.pos.x) < 12 && Math.abs(s.z - c.pos.z) < 12 && Structs.lit && Structs.lit(s)) fd = Math.min(fd, Math.hypot(s.x - c.pos.x, s.z - c.pos.z));
    for (const l of Town.lights) if (l.fire && Math.abs(l.x - c.pos.x) < 10 && Math.abs(l.z - c.pos.z) < 10) fd = Math.min(fd, Math.hypot(l.x - c.pos.x, l.z - c.pos.z) + 1.5);
    this.fireD = fd;
  },
  step(dt) {
    const c = me(), base = SFX.vols.master * SFX.vols.amb; if (!SFX.ctx || !c) { for (const e of [this.base, this.water, this.fire]) if (e) { e.target = 0; AudioLoop.fade(e, dt, base); } return; }
    this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 0.5; this.scan(c);
      const want = this.pickBase(c); if (!this.base || this.base.name !== want) { if (this.base) { this.base.target = 0; this.base.speed = 0.3; this.old.push(this.base); } this.base = this.layer(want); this.base.target = 1; this.base.speed = 0.3; } }
    if (SH.CITY_MODE && this.base && typeof CityAudio !== 'undefined') this.base.target = 0.1 + 0.9 * CityAudio.parkNear(c.pos.x, c.pos.z);
    if (!this.water) this.water = this.layer('amb_stream'); if (!this.fire) this.fire = this.layer('amb_campfire');
    this.water.target = clamp(1 - this.waterD / 20, 0, 1) * 0.9; this.fire.target = clamp(1 - this.fireD / 9, 0, 1);
    AudioLoop.fade(this.base, dt, base); AudioLoop.fade(this.water, dt, base); AudioLoop.fade(this.fire, dt, base);
    for (let i = this.old.length - 1; i >= 0; i--) { const e = this.old[i]; AudioLoop.fade(e, dt, base); if (e.f <= 0.001) { try { e.el.pause(); e.el.src = ''; } catch (x) { } this.old.splice(i, 1); } }
  }
};
