/* ================= THE GALAXY (J): a spinning spiral, one arm per class, a hundred stars on each ================= */
const Galaxy = {
  open: false, spin: 0, zoom: 1, pan: { x: 0, y: 0 }, hover: null, sel: null, bg: null, last: 0, drag: null, dpr: 1, cache: null,
  KIND_R: { class: 10, keystone: 8.5, skill: 6.5, slot: 6.5, notable: 5.2, race: 5.2, attr: 3.4, minor: 2.8 },
  ARM_ICO: { fighter: '⚔', ranger: '➶', mage: '✧', rogue: '🗡', paladin: '✠', cleric: '✚' },
  p() { return Level.p; },
  state() { const p = this.p(); return p ? SH.starState({ lvl: p.lvl, race: p.race, stars: p.stars || [], sfree: p.sfree || 0, sbonus: p.sbonus || 0 }) : null; },
  block(id) { const p = this.p(); return p ? SH.starBlock({ lvl: p.lvl, race: p.race, stars: p.stars || [], sfree: p.sfree || 0, sbonus: p.sbonus || 0 }, id) : 'Not ready'; },
  toggle(on) {
    this.open = on === undefined ? !this.open : on; $('galaxy').classList.toggle('hidden', !this.open);
    if (this.open) { Input.lDown = Input.rDown = false; Input.keys = {}; G.uiFocus = true; this.resize(); this.last = performance.now(); this.renderSide(); this.renderSlots(); requestAnimationFrame(t => this.frame(t)); }
    else UI.focus();
  },
  resize() { const cv = $('galCanvas'), r = cv.getBoundingClientRect(); this.dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.max(1, r.width * this.dpr); cv.height = Math.max(1, r.height * this.dpr); this.bg = null; },
  /* The galaxy is a thick disc seen from above and to one side. Each star has a height off the plane (zOf): the arms rise and fall in long waves and
     every star sits a little above or below its neighbours. galaxy space -> screen pixels, plus how near it is (k: bigger = nearer). */
  TILT: 0.92, SPREAD: 1.42, armHi: null, held: 0,
  zOf(s) { if (s.gz === undefined) { let h = 0; for (let i = 0; i < s.id.length; i++) h = (h * 31 + s.id.charCodeAt(i)) % 9973; const r = Math.hypot(s.x, s.y), ai = Object.keys(SH.CLASSES).indexOf(s.arm); s.gz = (Math.sin(r * 7 + ai * 1.9) * 0.085 + (h / 9973 - 0.5) * (s.kind === 'minor' || s.kind === 'attr' ? 0.15 : 0.07)) * Math.min(1, r * 3.2); } return s.gz; },
  proj(x, y, z) { const cv = $('galCanvas'), S = Math.min(cv.width, cv.height) * 0.46 * this.zoom * this.SPREAD, c = Math.cos(this.spin), s = Math.sin(this.spin), ct = Math.cos(this.TILT), stt = Math.sin(this.TILT); const rx = x * c - y * s, ry = x * s + y * c, yy = ry * ct - z * stt * 1.5, dep = ry * stt + z * ct, k = 1 / (1 - dep * 0.26); return [cv.width / 2 + this.pan.x * this.dpr + rx * S * k, cv.height / 2 + this.pan.y * this.dpr + yy * S * k, k]; },
  toScreen(x, y, z) { return this.proj(x, y, z || 0); },
  starAt(mx, my) { let best = null, bd = 16 * this.dpr; for (const s of Object.values(SH.GALAXY.stars)) { const [x, y] = this.proj(s.x, s.y, this.zOf(s)), d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = s; } } return best; },
  /* a soft round puff of light in one colour, drawn once and stamped many times */
  puff(col) { this.puffs = this.puffs || {}; if (this.puffs[col]) return this.puffs[col]; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, col + 'ff'); g.addColorStop(0.35, col + '66'); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (this.puffs[col] = c); },
  /* the dust and gas that give the disc its body: clouds strung along every arm at all heights, a swollen bright core, dark lanes between */
  dust() { if (this.clouds) return this.clouds; const R = SH.rng(4242), G = SH.GALAXY, arms = Object.keys(SH.CLASSES), L = [], gs = () => (R() + R() + R() - 1.5) / 1.5;
    arms.forEach((arm, ai) => { const base = ai / arms.length * Math.PI * 2; for (let i = 0; i < 150; i++) { const t = Math.pow(R(), 0.8), r = 0.14 + 0.9 * t, th = base + t * 3.2 + gs() * 0.1, w = 0.03 + 0.085 * t; L.push({ x: Math.cos(th) * r + gs() * w, y: Math.sin(th) * r + gs() * w, z: gs() * (0.05 + 0.07 * t) + Math.sin(r * 7 + ai * 1.9) * 0.085 * Math.min(1, r * 3.2), s: 0.05 + R() * 0.11, a: 0.022 + R() * 0.04, col: R() < 0.12 ? '#ffffff' : G.col[arm], arm }); } });
    for (let i = 0; i < 170; i++) { const r = Math.abs(gs()) * 0.2, th = R() * 6.283; L.push({ x: Math.cos(th) * r, y: Math.sin(th) * r, z: gs() * 0.1 * (1 - r * 2.5), s: 0.04 + R() * 0.08, a: 0.02 + R() * 0.035, col: R() < 0.5 ? '#ffe2b0' : R() < 0.5 ? '#ffc890' : '#d8b8ff' }); }
    for (let i = 0; i < 260; i++) { const r = 0.2 + R() * 1.0, th = R() * 6.283; L.push({ x: Math.cos(th) * r, y: Math.sin(th) * r, z: gs() * 0.2, s: 0.004 + R() * 0.007, a: 0.3 + R() * 0.5, col: '#dfe6ff', mote: 1 }); }   // stray suns between the arms, above and below
    return (this.clouds = L); },
  background(w, h) {
    const b = document.createElement('canvas'); b.width = w; b.height = h; const x = b.getContext('2d'), R = SH.rng(99);
    const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7); g.addColorStop(0, '#171230'); g.addColorStop(0.5, '#0a0916'); g.addColorStop(1, '#030308'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) { const cx = R() * w, cy = R() * h, r = (0.15 + R() * 0.3) * Math.max(w, h), cols = ['80,40,120', '30,60,120', '120,40,70', '30,90,100']; const ng = x.createRadialGradient(cx, cy, 0, cx, cy, r); ng.addColorStop(0, `rgba(${cols[i % 4]},0.09)`); ng.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = ng; x.fillRect(0, 0, w, h); }
    this.far = []; const D = Math.ceil(Math.hypot(w, h)) + 80;
    for (let l = 0; l < 3; l++) { const c = document.createElement('canvas'); c.width = c.height = D; const y = c.getContext('2d'); for (let i = 0; i < 520 - l * 150; i++) { const a = (0.25 + R() * 0.6) * (0.55 + l * 0.22), sz = (R() < 0.08 ? 1.7 : 0.8) * (0.8 + l * 0.35) * this.dpr; y.fillStyle = `rgba(${200 + R() * 55},${200 + R() * 55},255,${a})`; y.beginPath(); y.arc(R() * D, R() * D, sz * 0.6, 0, 7); y.fill(); } this.far.push(c); }
    return b;
  },
  frame(t) {
    if (!this.open) return; requestAnimationFrame(tt => this.frame(tt)); const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t; this.held = Math.max(0, this.held - dt); this.spinK = (this.spinK ?? 1) + ((this.hover || this.drag || this.held > 0 || this.armHi ? 0 : 1) - (this.spinK ?? 1)) * Math.min(1, dt * 8); this.spin += dt * 0.018 * this.spinK;   // holds still while a star is under the mouse, so it can be read and clicked
    const cv = $('galCanvas'), x = cv.getContext('2d'), w = cv.width, h = cv.height; if (!this.bg || this.bg.width !== w || this.bg.height !== h) this.bg = this.background(w, h); x.drawImage(this.bg, 0, 0);
    const p = this.p(); if (!p) return; const own = new Set(p.stars || []), G = SH.GALAXY, pulse = 0.5 + 0.5 * Math.sin(t / 300), Z = Math.sqrt(this.zoom) * this.dpr;
    // far stars in three layers: each turns and slides at its own rate, so the sky has depth behind the disc
    if (this.far) this.far.forEach((c, l) => { const k = 0.03 + l * 0.05; x.save(); x.translate(w / 2 + this.pan.x * this.dpr * k, h / 2 + this.pan.y * this.dpr * k); x.rotate(this.spin * (0.25 + l * 0.3)); const sc = 1 + (this.zoom - 1) * (0.02 + l * 0.04); x.scale(sc, sc); x.drawImage(c, -c.width / 2, -c.height / 2); x.restore(); });
    // the swollen core: layers of light, flattened like the disc
    { const [cx, cy, ck] = this.proj(0, 0, 0), r = Math.min(w, h) * 0.15 * this.zoom * ck; x.globalCompositeOperation = 'lighter'; for (const [rr, col, fl] of [[1.5, 'rgba(120,90,200,0.07)', 0.5], [1.0, 'rgba(255,200,150,0.08)', 0.6], [0.55, 'rgba(255,232,196,0.12)', 0.72], [0.22, 'rgba(255,250,236,0.2)', 0.9]]) { const cg = x.createRadialGradient(0, 0, 0, 0, 0, r * rr); cg.addColorStop(0, col); cg.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.translate(cx, cy); x.scale(1, fl); x.fillStyle = cg; x.beginPath(); x.arc(0, 0, r * rr, 0, 7); x.fill(); x.restore(); } x.globalCompositeOperation = 'source-over'; }
    // dust and gas through the whole thickness of the disc
    { x.globalCompositeOperation = 'lighter'; const S0 = Math.min(w, h) * 0.46 * this.zoom * this.SPREAD; for (const d of this.dust()) { const [sx, sy, k] = this.proj(d.x, d.y, d.z), r = d.s * S0 * k; if (sx < -r || sy < -r || sx > w + r || sy > h + r) continue; x.globalAlpha = (this.armHi && d.arm ? (d.arm === this.armHi ? 1.5 : 0.3) : 1) * Math.min(1, d.a * (d.mote ? 1 : (0.55 + k * 0.5) / Math.max(1, Math.pow(this.zoom, 0.8))) * (d.mote ? 0.6 + 0.4 * Math.sin(t / 700 + d.x * 40) : 1)); x.drawImage(this.puff(d.col), sx - r, sy - r, r * 2, r * 2); } x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
    // every star, with where it stands in depth
    const st = this.state(), P = []; for (const s of Object.values(G.stars)) { const z = this.zOf(s), q = this.proj(s.x, s.y, z); P.push({ s, x: q[0], y: q[1], k: q[2], z }); s._p = P[P.length - 1]; }
    // links: nearer ones brighter; the ones you have taken glow
    for (const a of P) { const s = a.s; for (const l of s.links) { if (l < s.id) continue; const o = G.stars[l], b = o._p, lit = own.has(s.id) && own.has(l), kk = (a.k + b.k) / 2; x.strokeStyle = G.col[s.arm]; if (lit) { x.globalAlpha = 0.25; x.lineWidth = 5 * this.dpr * kk; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); } x.globalAlpha = (this.armHi && s.arm !== this.armHi ? 0.25 : 1) * (lit ? 0.95 : clamp(0.1 + (kk - 0.8) * 0.5, 0.08, 0.36) * (this.armHi === s.arm ? 2.2 : 1)); x.lineWidth = (lit ? 1.6 : 1) * this.dpr * kk; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke(); } }
    x.globalAlpha = 1;
    // stars, far ones first; each is a lit ball with a halo, on a thin stalk down to the plane of the disc so its height can be read
    P.sort((a, b) => a.k - b.k);
    for (const q of P) {
      const s = q.s, sx = q.x, sy = q.y; if (sx < -40 || sy < -40 || sx > w + 40 || sy > h + 40) continue; const r = this.KIND_R[s.kind] * Z * 0.66 * q.k, mine = own.has(s.id), can = !mine && !this.block(s.id), col = G.col[s.arm], dim = !(mine || can), fade = clamp(0.55 + (q.k - 0.8) * 1.1, 0.4, 1) * (this.armHi && s.arm !== this.armHi ? 0.28 : 1);
      if (Math.abs(q.z) > 0.012) { const f = this.proj(s.x, s.y, 0); x.strokeStyle = col; x.globalAlpha = (dim ? 0.1 : 0.3) * fade; x.lineWidth = 1 * this.dpr; x.beginPath(); x.moveTo(sx, sy); x.lineTo(f[0], f[1]); x.stroke(); x.fillStyle = col; x.beginPath(); x.ellipse(f[0], f[1], r * 0.55, r * 0.22, 0, 0, 7); x.fill(); x.globalAlpha = 1; }
      { x.globalCompositeOperation = 'lighter'; const gr = r * (mine ? 4.2 : can || s === this.hover || s === this.sel ? 3.2 : 2.3); x.globalAlpha = (mine ? 0.75 : can ? 0.3 + pulse * 0.3 : s === this.hover || s === this.sel ? 0.5 : 0.16) * fade; x.drawImage(this.puff(mine ? '#fff2d0' : col), sx - gr, sy - gr, gr * 2, gr * 2); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
      const base = mine ? '#fff8e8' : can ? col : (s.races && !s.races.includes(p.race) ? '#3a3040' : col), bg = x.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.05, sx, sy, r * 1.35); bg.addColorStop(0, mine ? '#ffffff' : dim ? base : '#ffffff'); bg.addColorStop(0.35, base); bg.addColorStop(1, mine ? '#b89858' : '#0a0814');
      x.fillStyle = bg; x.globalAlpha = (dim ? 0.5 : 1) * fade; x.beginPath();
      if (s.kind === 'skill' || s.kind === 'slot') { x.moveTo(sx, sy - r * 1.3); x.lineTo(sx + r * 1.1, sy); x.lineTo(sx, sy + r * 1.3); x.lineTo(sx - r * 1.1, sy); x.closePath(); } else if (s.kind === 'keystone') { for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? r * 0.55 : r * 1.4; k ? x.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr) : x.moveTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } x.closePath(); } else x.arc(sx, sy, r, 0, 7);
      x.fill(); x.globalAlpha = 1;
      if (mine && r > 3 * this.dpr) { x.globalCompositeOperation = 'lighter'; x.strokeStyle = 'rgba(255,244,214,0.55)'; x.lineWidth = 1 * this.dpr; x.beginPath(); x.moveTo(sx - r * 2.6, sy); x.lineTo(sx + r * 2.6, sy); x.moveTo(sx, sy - r * 2.6); x.lineTo(sx, sy + r * 2.6); x.stroke(); x.globalCompositeOperation = 'source-over'; }
      if (can) { x.strokeStyle = col; x.lineWidth = 1.5 * this.dpr; x.beginPath(); x.arc(sx, sy, r + (3 + pulse * 3) * this.dpr, 0, 7); x.stroke(); }
      if (s === this.sel) { x.strokeStyle = '#ffe9a8'; x.lineWidth = 2 * this.dpr; x.beginPath(); x.arc(sx, sy, r + 7 * this.dpr, 0, 7); x.stroke(); }
      if (s.kind === 'class') { x.font = `${Math.round(13 * Z * q.k)}px Georgia`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = mine ? '#3a2a10' : '#100c18'; x.fillText(this.ARM_ICO[s.arm], sx, sy + 1);
        x.font = `600 ${Math.round(12 * Math.max(1, Z * 0.8))}px Georgia`; const [ox, oy] = this.proj(0, 0, 0), dl = Math.hypot(sx - ox, sy - oy) || 1; x.fillStyle = col; x.shadowColor = '#000'; x.shadowBlur = 6; x.fillText(SH.CLASSES[s.arm].name.toUpperCase(), sx + (sx - ox) / dl * 46 * this.dpr, sy + (sy - oy) / dl * 26 * this.dpr); x.shadowBlur = 0; }
      else if (this.zoom > 1.7 && (s.kind === 'skill' || s.kind === 'keystone' || s.kind === 'notable' || s.kind === 'slot')) { x.font = `${Math.round(10 * this.dpr)}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillStyle = mine ? '#f3e2b0' : 'rgba(220,210,240,.7)'; x.fillText(s.name, sx, sy + r + 4 * this.dpr); }
    }
    // tooltip
    const hv = this.hover; if (hv) { const [sx, sy] = this.proj(hv.x, hv.y, this.zOf(hv)), why = own.has(hv.id) ? 'Yours' : this.block(hv.id); const lines = [hv.name, hv.desc, why ? why : 'Click to take it (1 star point)'].filter(Boolean); x.font = `${Math.round(12 * this.dpr)}px system-ui`; const tw = Math.max(...lines.map(l => x.measureText(l).width)) + 16 * this.dpr, th = lines.length * 16 * this.dpr + 10 * this.dpr; let tx = sx + 16 * this.dpr, ty = sy - th / 2; if (tx + tw > w) tx = sx - tw - 16 * this.dpr; x.fillStyle = 'rgba(12,10,20,.92)'; x.strokeStyle = G.col[hv.arm]; x.lineWidth = 1; x.fillRect(tx, ty, tw, th); x.strokeRect(tx, ty, tw, th); x.textAlign = 'left'; x.textBaseline = 'top'; lines.forEach((l, i) => { x.fillStyle = i === 0 ? '#ffe9b8' : i === lines.length - 1 ? (why && !own.has(hv.id) ? '#ff9a80' : '#9fd08a') : '#cfc6e0'; x.fillText(l, tx + 8 * this.dpr, ty + 6 * this.dpr + i * 16 * this.dpr); }); }
  },
  renderSide() {
    const p = this.p(); if (!p) return; const s = this.sel, st = this.state(), E = escH, G = SH.GALAXY;
    $('galHead').innerHTML = `<b>THE GALAXY</b> · Level ${p.lvl} · <span style="color:#ffe08a">${st.avail} star point${st.avail === 1 ? '' : 's'}</span> · ${st.own.size} stars · ${st.classes ? [...st.own].filter(id => G.stars[id].kind === 'class').map(id => `<span style="color:${G.col[G.stars[id].arm]}">${G.stars[id].name}</span>`).join(' / ') : '<span style="color:#ff9a80">choose your class: click a glowing class star</span>'}`;
    let h = '';
    if (!s) h = `<div class="gdim">Each arm is a class. Your first class star is free; a second arm opens at level 5 (then 20, 35, 45, 55).<br><br>Take stars linked to ones you already have. You earn 1 star point a level, 3 at every fifth level and 10 at level 60.<br><br><b>Diamonds</b> are skills you can put in Z (and Y, U once a Discipline star opens them). <b>Big stars</b> are notable bonuses, the <b>spiked star</b> at each arm's tip is its keystone. Some stars only open to certain races.<br><br>Drag to turn and tip the galaxy; right-drag (or Shift-drag) slides it; scroll zooms. Click a star to light up its whole arm, click empty sky to clear.</div>`;
    else {
      const mine = st.own.has(s.id), why = mine ? null : this.block(s.id), kindName = { class: 'Class', skill: 'Skill', slot: 'Discipline', keystone: 'Keystone', notable: 'Notable', race: 'Bloodline', attr: 'Attribute', minor: 'Minor star' }[s.kind];
      h += `<div class="gk" style="color:${G.col[s.arm]}">${kindName} · ${E(SH.CLASSES[s.arm].name)} arm</div><div class="gn">${E(s.name)}</div><div class="gd">${E(s.desc)}</div>`;
      if (s.kind === 'skill') { const A = SH.ABIL[s.skill]; h += `<div class="gdim">Cooldown ${A.cd} s${A.mana ? ` · ${A.mana} mana` : ''}</div>`; }
      if (s.lvl) h += `<div class="gdim">Needs level ${s.lvl}</div>`; if (s.races) h += `<div class="gdim">Only ${s.races.map(r => SH.RACES[r] ? SH.RACES[r].name + 's' : r).join(', ')}</div>`;
      if (mine) { h += `<div class="gok">✦ Yours</div>`; if (s.kind === 'skill') h += `<div class="gslots">${['Z', 'Y', 'U'].slice(0, st.slots).map((k, i) => `<button data-gslot="${i}" data-gsk="${s.skill}">Put on ${k}</button>`).join(' ')}</div>`; }
      else if (why) h += `<div class="gno">${E(why)}</div>`; else h += `<button id="galTake" data-gstar="${s.id}">Take this star${s.kind === 'class' && !st.classes ? ' (free)' : ' (1 star point)'}</button>`;
    }
    $('galSide').innerHTML = h;
  },
  renderSlots() {
    const p = this.p(); if (!p) return; const st = this.state(), sl = p.slots || [], skills = [...st.skills];
    $('galSlots').innerHTML = ['Z', 'Y', 'U'].map((k, i) => { const open = i < st.slots, cur = sl[i];
      if (!open) return `<div class="gslot locked"><kbd>${k}</kbd><span>${i === 1 ? 'Second' : 'Third'} Discipline star opens this slot</span></div>`;
      return `<div class="gslot"><kbd>${k}</kbd><select data-gsel="${i}"><option value="">${skills.length ? '— empty —' : 'take a skill star'}</option>${skills.map(id => `<option value="${id}" ${id === cur ? 'selected' : ''}>${escH(SH.ABIL[id].name)}</option>`).join('')}</select></div>`; }).join('');
  },
  onProg() { if (this.open) { this.renderSide(); this.renderSlots(); } },
  init() {
    const cv = $('galCanvas'), pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * this.dpr, (e.clientY - r.top) * this.dpr]; };
    cv.addEventListener('mousemove', e => { const [mx, my] = pos(e); if (this.drag) { const d = this.drag, dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true; if (d.pan) { this.pan.x = d.px + dx; this.pan.y = d.py + dy; } else if (d.moved) { this.spin = d.spin - dx * 0.006; this.TILT = clamp(d.tilt + dy * 0.005, 0.12, 1.35); this.held = 6; } } this.hover = this.starAt(mx, my); cv.style.cursor = this.hover ? 'pointer' : this.drag ? 'grabbing' : 'grab'; });
    cv.addEventListener('mousedown', e => { this.drag = { x: e.clientX, y: e.clientY, px: this.pan.x, py: this.pan.y, spin: this.spin, tilt: this.TILT, pan: e.button !== 0 || e.shiftKey, moved: false }; e.preventDefault(); }); cv.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mouseup', e => { if (!this.drag) return; const d = this.drag; this.drag = null; if (!d.moved && this.open && e.target === cv) { const [mx, my] = pos(e), s = this.starAt(mx, my); this.sel = s; this.armHi = s ? s.arm : null; this.renderSide(); } });
    cv.addEventListener('dblclick', e => { const [mx, my] = pos(e), s = this.starAt(mx, my); if (s && !this.block(s.id)) send({ t: 'lvl', op: 'star', id: s.id }); });
    cv.addEventListener('wheel', e => { e.preventDefault(); const [mx, my] = pos(e), old = this.zoom; this.zoom = clamp(this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.45, 6); const k = this.zoom / old, cx = cv.width / 2, cy = cv.height / 2; this.pan.x = (this.pan.x * this.dpr - (mx - cx)) * k / this.dpr + (mx - cx) / this.dpr; this.pan.y = (this.pan.y * this.dpr - (my - cy)) * k / this.dpr + (my - cy) / this.dpr; }, { passive: false });
    $('galaxy').addEventListener('click', e => { const t = e.target; if (t.id === 'galClose') return this.toggle(false); if (t.dataset.gstar) return send({ t: 'lvl', op: 'star', id: t.dataset.gstar }); if (t.dataset.gslot != null) return send({ t: 'lvl', op: 'slot', i: +t.dataset.gslot, skill: t.dataset.gsk }); if (t.id === 'galReset') { this.zoom = 1; this.pan.x = this.pan.y = 0; this.TILT = 0.92; this.armHi = null; } });
    $('galaxy').addEventListener('change', e => { const t = e.target; if (t.dataset.gsel != null) send({ t: 'lvl', op: 'slot', i: +t.dataset.gsel, skill: t.value || null }); });
    addEventListener('keydown', e => { if (!this.open) return; if (e.code === 'Escape' || e.code === 'KeyJ') { e.preventDefault(); e.stopPropagation(); this.toggle(false); } }, true);
    addEventListener('resize', () => { if (this.open) this.resize(); });
  }
};
Galaxy.init();
