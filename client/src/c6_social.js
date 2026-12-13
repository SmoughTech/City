/* ================= SOCIAL: map, hold-F menu, parties, duels, trades ================= */
const Social = {
  party: [], duel: null, trade: null, hold: null, menuFor: null, mapOpen: false, mapImg: null, mapSeed: null, mapZoom: 1, mapPan: { x: 0, z: 0 },   // zoom is kept for the whole session; panning resets each time the map opens
  inParty(name) { return this.party.some(p => p.name === name); },
  /* the player the cursor is on (or the one right in front of you) */
  lookTarget() {
    const c = me(); if (!c) return null; const mw = mouseWorld(); let best = null, bd = 1.4;
    for (const e of Net.chars.values()) { if (e.id === Net.myId || !(e.look.kind === 'player' || e.look.recruit || e.look.comp === Net.name) || !e.c.alive) continue; const d0 = Math.hypot(e.c.pos.x - c.pos.x, e.c.pos.z - c.pos.z); if (d0 > 6) continue; const d = Math.hypot(e.c.pos.x - mw.x, e.c.pos.z - mw.z); if (d < bd) { bd = d; best = e; } }
    if (!best) { bd = 2.2; for (const e of Net.chars.values()) { if (e.id === Net.myId || !(e.look.kind === 'player' || e.look.recruit || e.look.comp === Net.name) || !e.c.alive) continue; const dx = e.c.pos.x - c.pos.x, dz = e.c.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d < bd && (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / (d || 1) > 0.3) { bd = d; best = e; } } }
    return best;
  },
  fDown() { const t = this.lookTarget(); if (!t) return false; this.hold = { t0: performance.now(), id: t.id }; $('holdRing').classList.remove('hidden'); return true; },
  fUp() { if (!this.hold) return; const el = performance.now() - this.hold.t0; this.hold = null; $('holdRing').classList.add('hidden'); if (el < 500) UI.interactKey(); },
  step() {
    if (this.hold) { const f = (performance.now() - this.hold.t0) / 500; $('holdRing').style.left = Input.mx + 'px'; $('holdRing').style.top = Input.my + 'px'; $('holdRing').style.setProperty('--p', Math.min(1, f) * 360 + 'deg'); if (f >= 1) { const id = this.hold.id; this.hold = null; $('holdRing').classList.add('hidden'); this.openMenu(id); } }
    if (this.menuFor) { const e = Net.chars.get(this.menuFor), c = me(); if (!e || !c || Math.hypot(e.c.pos.x - c.pos.x, e.c.pos.z - c.pos.z) > 8) this.closeMenu(); }
    if (this.duel) { const left = Math.max(0, this.duel.left - (performance.now() / 1000 - this.duel.at)); $('duelBox').textContent = `⚔ Duel with ${this.duel.with} · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`; if (left <= 0) { this.duel = null; $('duelBox').classList.add('hidden'); } }
    if (this.mapOpen && (this._mt = (this._mt || 0) + 1) % 8 === 0) this.drawMap();
  },
  openMenu(id) {
    const e = Net.chars.get(id); if (!e) return; this.menuFor = id; const m = $('imenu'); m.querySelector('.who').textContent = e.look.name;
    const npc = e.look.kind !== 'player'; for (const b of m.querySelectorAll('button[data-k]')) b.style.display = npc ? 'none' : ''; for (const b of m.querySelectorAll('button[data-n]')) b.style.display = 'none';
    if (npc) { const b = m.querySelector(e.look.comp === Net.name ? '[data-n="dismiss"]' : '[data-n="recruit"]'); b.style.display = ''; }
    else { m.querySelector('[data-k="ride"]').style.display = me() && me().race === 'centaur' && e.c.race !== 'centaur' ? '' : 'none'; m.querySelector('[data-k="party"]').textContent = this.inParty(e.look.name) ? 'In your party' : 'Invite to party'; m.querySelector('[data-k="party"]').disabled = this.inParty(e.look.name); }
    m.style.left = Math.min(innerWidth - 200, Input.mx + 12) + 'px'; m.style.top = Math.min(innerHeight - 170, Input.my - 20) + 'px'; m.classList.remove('hidden');
  },
  closeMenu() { this.menuFor = null; $('imenu').classList.add('hidden'); },
  request(m) {
    const box = document.createElement('div'); box.className = 'req'; const what = m.kind === 'party' ? 'invites you to their party' : m.kind === 'duel' ? 'challenges you to a duel' : m.kind === 'ride' ? 'offers you a ride on their back' : 'wants to trade with you';
    box.innerHTML = `<div><b>${escH(m.from)}</b> ${what}</div><button class="mini" data-a="accept">Accept</button> <button class="mini" data-a="decline">Decline</button>`;
    box.onclick = ev => { const b = ev.target.closest('button[data-a]'); if (!b) return; send({ t: 'social', op: b.dataset.a, kind: m.kind, from: m.from }); box.remove(); };
    $('reqBox').appendChild(box); SFX.tone({ f: 660, f2: 880, dur: 0.15, v: 0.12, type: 'triangle' }); setTimeout(() => box.remove(), 30000);
  },
  onParty(m) {
    const before = new Set(this.party.map(p => p.name)); this.party = m.members.filter(p => p.name !== Net.name); const after = new Set(this.party.map(p => p.name));
    for (const e of Net.chars.values()) { const nm = e.look.kind === 'player' ? e.look.name : e.look.comp; if (nm && before.has(nm) !== after.has(nm)) refreshTag(e); }
    const pb = $('partyBox'); if (!this.party.length) { pb.classList.add('hidden'); return; } pb.classList.remove('hidden');
    pb.innerHTML = '<div class="ph">PARTY <span id="pLeave">leave</span></div>' + this.party.map(p => `<div class="pm ${p.off ? 'off' : ''}"><span>${escH(p.name)}${p.dead ? ' ☠' : ''}</span><div class="pb"><i style="width:${p.off ? 0 : p.hp}%"></i></div></div>`).join('');
    $('pLeave').onclick = () => send({ t: 'social', op: 'leave' });
  },
  onDuel(m) { if (m.left > 0) { this.duel = { with: m.with, left: m.left, at: performance.now() / 1000 }; $('duelBox').classList.remove('hidden'); } else { if (this.duel) feed(`Your duel with ${m.with} is over.`, 'info'); this.duel = null; $('duelBox').classList.add('hidden'); } },
  onTrade(m) {
    const P = $('tradePanel'); if (m.closed) { this.trade = null; P.classList.add('hidden'); if (m.why) feed(m.why, 'info'); return; }
    this.trade = m; P.classList.remove('hidden'); P.querySelector('.with').textContent = m.with;
    const row = q => `<div class="trow"><img src="${icon(q.id)}" alt=""><span>${escH((ITEMS[q.id] || { name: q.id }).name)}</span><b>${q.n > 1 ? '×' + q.n : ''}</b></div>`;
    $('tMine').innerHTML = m.mine.map(row).join('') || '<div class="tempty">Click items below to offer them</div>'; $('tTheirs').innerHTML = m.theirs.map(row).join('') || '<div class="tempty">Nothing yet</div>';
    $('tOkMine').textContent = m.okMine ? '✔ You accepted' : ''; $('tOkTheirs').textContent = m.okTheirs ? `✔ ${m.with} accepted` : '';
    const offered = new Set(m.mine.map(q => q.idx)); const inv = Net.you ? Net.you.inv : [];
    $('tInv').innerHTML = inv.map((s, i) => s ? `<div class="tslot ${offered.has(i) ? 'on' : ''}" data-i="${i}" title="${escH((ITEMS[s.id] || { name: s.id }).name)}"><img src="${icon(s.id)}" alt="">${s.n > 1 ? `<b>${s.n}</b>` : ''}</div>` : '').join('');
  },
  toggleMap(on) {
    this.mapOpen = on === undefined ? !this.mapOpen : on; $('mapPanel').classList.toggle('hidden', !this.mapOpen); if (this.mapOpen) { this.mapPan.x = this.mapPan.z = 0; this.drawMap(); }
  },
  baseMap() {
    if (this.mapImg && this.mapSeed === World.seed) return this.mapImg; const S = Math.round((SH.HALF - SH.XMIN) / 2), SZ = Math.round((SH.ZMAX + SH.HALF) / 2), cv = document.createElement('canvas'); cv.width = S; cv.height = SZ; const x = cv.getContext('2d'), img = x.createImageData(S, SZ), H = SH.HALF;
    const bc = SH.BIOMES.map(b => [(b.ground >> 16) & 255, (b.ground >> 8) & 255, b.ground & 255]);
    for (let j = 0; j < SZ; j++) for (let i = 0; i < S; i++) {
      const wx = SH.XMIN + (i + 0.5) * 2, wz = -H + (j + 0.5) * 2, h = SH.terrainH(wx, wz), k = (j * S + i) * 4; let r, g, b;
      if (h < SH.WL) { const d = Math.min(1, (SH.WL - h) / 2), dd = Math.min(1, Math.max(0, (SH.WL - h - 2) / 9)); r = 40 - d * 15 - dd * 12; g = 80 - d * 25 - dd * 22; b = 110 - d * 20 - dd * 25; }
      else {
        const sl = SH.slopeAt(wx, wz), [br, bg, bb] = bc[SH.biomeAt(wx, wz)], shade = clamp(1 + (SH.terrainH(wx - 1.5, wz - 1.5) - h) * 0.35, 0.6, 1.3), t = clamp(h / 14, 0, 0.4);
        r = br * shade + t * 60; g = bg * shade + t * 60; b = bb * shade + t * 60; if (sl > 0.9) { r = r * 0.6 + 50; g = g * 0.6 + 48; b = b * 0.6 + 46; } if (h < SH.WL + 0.4) { r = 170; g = 160; b = 120; }
      }
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); this.mapImg = cv; this.mapSeed = World.seed; return cv;
  },
  waysAll() { if (this._wS !== World.seed) { this._wS = World.seed; this._wA = SH.genWaystones(World.seed); this._cA = SH.genIsleLife(World.seed).filter(q => q.kind === 'pirates' || q.kind === 'castaways'); } return this._wA; }, campsAll() { this.waysAll(); return this._cA; },
  ZOOMS: [1, 1.5, 2, 3, 4],
  /* the part of the world the map shows: all of it at zoom 1, otherwise a window centred on you (plus any drag) */
  mapView() {
    const H = SH.HALF, ZM = SH.ZMAX, z = this.mapZoom, XW = SH.XMIN, full = (ZM + H) / 2, VH = full / z, c = me(); let cx = (XW + H) / 2, cz = (ZM - H) / 2;   // zoom 1 shows the whole world, mainland and sea
    if (z > 1) { if (c && c.pos.x <= SH.DUN.x) { cx = c.pos.x; cz = c.pos.z; } cx = clamp(cx + this.mapPan.x, XW + VH, H - VH); cz = clamp(cz + this.mapPan.z, -H + VH, ZM - VH); }
    return { x0: cx - VH, z0: cz - VH, span: 2 * VH };
  },
  zoomMap(dir) { const Z = this.ZOOMS, i = Z.indexOf(this.mapZoom); this.mapZoom = Z[clamp((i < 0 ? 0 : i) + dir, 0, Z.length - 1)]; if (this.mapZoom === 1) this.mapPan.x = this.mapPan.z = 0; const zl = $('mapZoomLbl'); if (zl) zl.textContent = this.mapZoom + '×'; this.drawMap(); },
  drawMap() {
    const cv = $('mapCanvas'), x = cv.getContext('2d'), S = cv.width, H = SH.HALF, V = this.mapView(), P = (wx, wz) => [(wx - V.x0) / V.span * S, (wz - V.z0) / V.span * S], sc = S / V.span, seen = (wx, wz) => Explore.seen(wx, wz);
    const XW = SH.XMIN, src = (img) => { const k = img.width / (H - XW), sx0 = Math.max(0, (V.x0 - XW) * k), sz0 = Math.max(0, (V.z0 + H) * k), sx1 = Math.min(img.width, (V.x0 + V.span - XW) * k), sz1 = Math.min(img.height, (V.z0 + V.span + H) * k); if (sx1 <= sx0 || sz1 <= sz0) return; const [dx0, dz0] = P(sx0 / k + XW, sz0 / k - H), [dx1, dz1] = P(sx1 / k + XW, sz1 / k - H); x.drawImage(img, sx0, sz0, sx1 - sx0, sz1 - sz0, dx0, dz0, dx1 - dx0, dz1 - dz0); };
    x.imageSmoothingEnabled = true; x.clearRect(0, 0, S, S); src(this.baseMap());
    // fog of war: only the places you have been show up
    src(Explore.fogCanvas());
    if (!this.mineT || performance.now() - this.mineT > 3000) { this.mineT = performance.now(); send({ t: 'mine' }); }
    // territory: hex outlines where you have explored, claimed hexes tinted, watchtowers you have seen
    { const hx = Towers.hexes(); x.lineWidth = 1; for (const h of hx.values()) { if (h.sea || !seen(h.x, h.z)) continue; const t = Towers.towerIn(h.key), own = t && t.built ? t.owner : null; x.beginPath(); SH.hexCorners(h.q, h.r).forEach(([cx, cz], i) => { const [px, py] = P(cx, cz); i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.closePath();
      if (own) { x.fillStyle = Towers.side(own) ? 'rgba(90,200,90,.18)' : 'rgba(210,70,50,.16)'; x.fill(); } x.strokeStyle = 'rgba(240,225,190,.16)'; x.stroke();
      if (t && seen(t.x, t.z)) { const [px, py] = P(t.x, t.z); x.fillStyle = !t.built ? '#8a8478' : Towers.side(own) ? '#7ae07a' : '#e06a50'; x.fillRect(px - 2.5, py - 6, 5, 9); x.beginPath(); x.moveTo(px - 4, py - 6); x.lineTo(px, py - 10); x.lineTo(px + 4, py - 6); x.closePath(); x.fill(); } } }
    /* the grid: every hex, land or sea, explored or not, carries its reference (a letter and a number) in its top corner, with a faint outline so the
       reference has a tile to belong to. Drawn once the hexes are big enough on screen to read. */
    { const hw = SH.HEX * Math.sqrt(3) * sc; if (hw >= 26) { const [q0, r0] = SH.hexOf(V.x0, V.z0), [q1, r1] = SH.hexOf(V.x0 + V.span, V.z0 + V.span), myRef = (() => { const m = me(); return m ? SH.hexRefAt(m.pos.x, m.pos.z) : ''; })();
        x.font = `${hw >= 60 ? 11 : 9}px system-ui`; x.textAlign = 'left'; x.lineWidth = 1;
        for (let r = r0 - 1; r <= r1 + 1; r++) for (let q = Math.min(q0, q1) - 24; q <= Math.max(q0, q1) + 24; q++) { const c = SH.hexCenter(q, r); if (c.x < SH.XMIN - 30 || c.x > H + 30 || c.z < -H - 30 || c.z > SH.ZMAX + 30) continue; const [px, py] = P(c.x, c.z); if (px < -hw || px > S + hw || py < -hw || py > S + hw) continue;
          x.beginPath(); SH.hexCorners(q, r).forEach(([cx, cz], i) => { const [ax, ay] = P(cx, cz); i ? x.lineTo(ax, ay) : x.moveTo(ax, ay); }); x.closePath(); x.strokeStyle = 'rgba(240,225,190,.07)'; x.stroke();
          const ref = SH.hexRef(q, r), mine = ref === myRef; x.fillStyle = 'rgba(0,0,0,.5)'; x.fillText(ref, px - hw * 0.36 + 1, py - hw * 0.3 + 1); x.fillStyle = mine ? '#ffe9a8' : 'rgba(240,228,196,.5)'; x.fillText(ref, px - hw * 0.36, py - hw * 0.3); } } }
    x.font = '600 12px system-ui'; x.textAlign = 'center'; const label = (s, px, py, col) => { if (px < -6 || px > S + 6 || py < -6 || py > S + 20) return; const hw = x.measureText(s).width / 2 + 4; px = Math.max(hw, Math.min(S - hw, px)); x.fillStyle = 'rgba(0,0,0,.65)'; x.fillText(s, px + 1, py + 1); x.fillStyle = col || '#f3e2b0'; x.fillText(s, px, py); }, close = this.mapZoom >= 2;   // names stay inside the frame; the small print (lair names, garrisons) waits until you zoom in
    const wall = (cx, cz, r, fill) => { const [px, py] = P(cx, cz); x.strokeStyle = '#3a2a1a'; x.lineWidth = 2.5; x.fillStyle = fill; x.beginPath(); x.arc(px, py, Math.max(4, r * sc), 0, Math.PI * 2); x.fill(); x.stroke(); return [px, py, Math.max(4, r * sc)]; };
    { const [px, py, r] = wall(SH.TC.x, SH.TC.z, SH.TOWN_HALF, 'rgba(160,130,90,.75)'); label(SH.TOWN_NAME, px, py - r - 5, '#f3e2b0'); }
    for (const F of Town.forts) { if (!seen(F.cx, F.cz)) continue; const T = Forts.st[F.id] || {}, mine = Forts.mine(F.id); const [px, py, r] = wall(F.cx, F.cz, F.half, T.owner ? (mine ? 'rgba(90,170,90,.75)' : 'rgba(170,90,70,.75)') : 'rgba(110,60,60,.75)');
      label(F.name, px, py - r - 5, '#f3e2b0'); if (close || T.owner || T.cap) label(T.owner ? `${T.owner} (lv ${T.level})${T.cap ? ' · under attack' : ''}` : `mercenaries · tier ${F.tier}${T.cap ? ' · under attack' : ''}`, px, py + r + 13, T.cap ? '#ff9070' : mine ? '#9fd08a' : '#e8c8b8'); }
    { const SC = Camps.seenCool(), now = Date.now();
      for (const c of Camps.list.values()) { const p = c.poi; if (!seen(p.x, p.z)) continue; const [px, py] = P(p.x, p.z), cdl = SC[p.id] && SC[p.id] > now ? Math.ceil((SC[p.id] - now) / 1000) : 0; x.fillStyle = cdl ? '#8a8478' : '#d0402a'; x.beginPath(); x.arc(px, py, 7, 0, 7); x.fill(); x.strokeStyle = '#000'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#fff'; x.fillText('☠', px, py + 4);
        if (close) label(`${p.name} · tier ${p.tier || 1}`, px, py - 11, '#ffb8a0'); if (cdl) { x.strokeStyle = '#f3d998'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, cdl / (p.cd || 600))); x.stroke(); label(`quiet ${Math.floor(cdl / 60)}:${String(cdl % 60).padStart(2, '0')}`, px, py + 20, '#f3d998'); } } }
    for (const s of Structs.map.values()) if (s.type === 'town_banner' && s.built && (s.owner === Net.name || seen(s.x, s.z))) { const [px, py] = P(s.x, s.z); x.fillStyle = s.owner === Net.name ? '#9fd08a' : '#d8d0b8'; x.fillRect(px - 2, py - 10, 2, 12); x.fillRect(px, py - 10, 7, 5); label(`${s.owner}'s settlement`, px, py - 13, s.owner === Net.name ? '#b8f0a0' : '#e8e0cc'); }
    { const g = Net.you && Net.you.grave; if (g && !g.dun) { const [px, py] = P(g.x, g.z); x.fillStyle = '#cfe0f0'; x.strokeStyle = '#000'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px - 5, py + 6); x.lineTo(px - 5, py - 3); x.arc(px, py - 3, 5, Math.PI, 0); x.lineTo(px + 5, py + 6); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#4a5a6a'; x.fillRect(px - 0.75, py - 5, 1.5, 7); x.fillRect(px - 2.5, py - 3, 5, 1.5); label('Your belongings', px, py - 10, '#cfe0f0'); } }
    { const known = new Set(((Net.you && Net.you.ways) || []).map(w => w[0])); for (const w of this.waysAll()) { if (known.has(w.key) || !seen(w.x, w.z)) continue; const [px, py] = P(w.x, w.z); x.strokeStyle = 'rgba(190,200,210,.75)'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 5, 0.5, Math.PI * 2 - 0.3); x.stroke(); if (close) label('Waystone (asleep)', px, py - 9, '#c8d0d8'); }   // waystones you have seen but not woken
      for (const q of this.campsAll()) { if (!seen(q.x, q.z)) continue; const [px, py] = P(q.x, q.z); x.fillStyle = '#e0a060'; x.strokeStyle = '#000'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(px, py - 6); x.lineTo(px + 6, py + 4); x.lineTo(px - 6, py + 4); x.closePath(); x.fill(); x.stroke(); if (close) label(q.kind === 'pirates' ? 'Pirate camp' : 'Castaway camp', px, py - 9, '#f0c898'); } }   // island camps you have come across
    for (const w of (Net.you && Net.you.ways) || []) { const [px, py] = P(w[2], w[3]); x.strokeStyle = w[4] ? '#7fd8ff' : '#9fb8ff'; x.lineWidth = 2.5; x.beginPath(); x.arc(px, py, 6, 0.5, Math.PI * 2 - 0.3); x.stroke(); x.fillStyle = x.strokeStyle; x.beginPath(); x.arc(px, py, 1.8, 0, 7); x.fill(); label(w[1], px, py - 10, '#bfe8ff'); }   // the waystones you know
    for (const [k, wx, wz, own] of this.mine || []) { const [px, py] = P(wx, wz), col = own ? '#8fd0ff' : '#9fd08a'; x.save(); x.translate(px, py); x.strokeStyle = '#000'; x.lineWidth = 1.5; x.fillStyle = col;   // your boats, wagons and wrecks
      if (k === 'wagon') { x.fillRect(-6, -4, 12, 6); x.strokeRect(-6, -4, 12, 6); for (const sx of [-4, 4]) { x.beginPath(); x.arc(sx, 4, 2.6, 0, 7); x.fill(); x.stroke(); } }
      else if (k === 'wreck') { x.strokeStyle = '#e0c070'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(-5, -5); x.lineTo(5, 5); x.moveTo(5, -5); x.lineTo(-5, 5); x.stroke(); }
      else { const big = k === 'galleon'; x.beginPath(); x.moveTo(-7, 0); x.lineTo(7, 0); x.lineTo(4, 5); x.lineTo(-4, 5); x.closePath(); x.fill(); x.stroke(); if (k !== 'rowboat') { x.beginPath(); x.moveTo(0, 0); x.lineTo(0, big ? -11 : -8); x.lineTo(big ? 6 : 5, -2); x.closePath(); x.fillStyle = '#f0ead8'; x.fill(); x.stroke(); } }
      x.restore(); label(k === 'wagon' ? 'Wagon' : k === 'wreck' ? 'Wreck' : SH.BOATS[k] ? SH.BOATS[k].name : k, px, py - (k === 'galleon' ? 15 : 12), col); }
    for (const pg of Pings.list) { const [px, py] = P(pg.m.x, pg.m.z), k = (pg.t % 1); x.strokeStyle = pg.m.from === Net.name ? '#ffd860' : '#7ad0ff'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 5 + k * 10, 0, Math.PI * 2); x.stroke(); x.fillStyle = x.strokeStyle; x.beginPath(); x.arc(px, py, 3, 0, Math.PI * 2); x.fill(); }
    for (const p of this.party) { if (p.off || p.x == null) continue; const [px, py] = P(p.x, p.z); x.fillStyle = p.dead ? '#888' : '#6ae06a'; x.beginPath(); x.arc(px, py, 5, 0, 7); x.fill(); x.strokeStyle = '#000'; x.stroke(); label(p.name, px, py - 9, '#b8f0a0'); }
    const c = me(); if (c && c.pos.x <= SH.DUN.x) { const [px, py] = P(c.pos.x, c.pos.z); x.save(); x.translate(px, py); x.rotate(-c.yaw + Math.PI); x.fillStyle = '#f3d998'; x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.closePath(); x.fill(); x.strokeStyle = '#000'; x.lineWidth = 1.5; x.stroke(); x.restore();
      const B = SH.BIOMES[SH.biomeAt(c.pos.x, c.pos.z)]; x.textAlign = 'left'; label(`${B.name} · danger tier ${SH.tierAt(c.pos.x, c.pos.z)}`, 10, S - 10, '#f3e2b0'); x.textAlign = 'center'; }
  }
};
/* fog of war: the map starts dark; every 4 m cell within 45 m of you is remembered (per server, character and world) */
const Explore = {
  N: 500, NZ: 500, cell: 4, R: 45, grid: null, key: '', dirty: false, saveT: 0, lastX: 1e9, lastZ: 1e9, fog: null, fogDirty: true,
  ensure() {
    const old = `sunder.explore.${Net.url || ''}.${Net.name || ''}.${World.seed}`, key = old + '.w2'; if (this.grid && this.key === key) return; this.key = key; this.grid = new Uint8Array(this.N * this.NZ); this.fogDirty = true;
    try { const b = localStorage.getItem(key); if (b) { const raw = atob(b); for (let i = 0; i < this.grid.length && (i >> 3) < raw.length; i++) this.grid[i] = (raw.charCodeAt(i >> 3) >> (i & 7)) & 1; }
      else { const o = localStorage.getItem(old); if (o) { const raw = atob(o), ON = 250; for (let i = 0; i < ON * this.NZ && (i >> 3) < raw.length; i++) if ((raw.charCodeAt(i >> 3) >> (i & 7)) & 1) this.grid[Math.floor(i / ON) * this.N + (i % ON) + (this.N - ON)] = 1; this.dirty = true; } }   // what you explored before the world grew west is carried over (the old map was the eastern half)
    } catch (e) { }
    // the starter town is always known
    this.reveal(SH.TC.x, SH.TC.z, 60);
  },
  idx(x, z) { const i = Math.floor((x - SH.XMIN) / this.cell), j = Math.floor((z + SH.HALF) / this.cell); return i < 0 || j < 0 || i >= this.N || j >= this.NZ ? -1 : j * this.N + i; },
  seen(x, z) { this.ensure(); const k = this.idx(x, z); return k >= 0 && this.grid[k] === 1; },
  reveal(x, z, R) { const c = this.cell, r = Math.ceil(R / c); const ci = Math.floor((x - SH.XMIN) / c), cj = Math.floor((z + SH.HALF) / c);
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (i < 0 || j < 0 || i >= this.N || j >= this.NZ) continue; if ((i - ci) ** 2 + (j - cj) ** 2 > r * r) continue; const k = j * this.N + i; if (!this.grid[k]) { this.grid[k] = 1; this.dirty = true; this.fogDirty = true; } } },
  step(x, z) {
    if (World.seed == null || x > SH.DUN.x) return; this.ensure();
    if (Math.abs(x - this.lastX) + Math.abs(z - this.lastZ) > 3) { this.lastX = x; this.lastZ = z; this.reveal(x, z, this.R); }
    const now = performance.now(); if (this.dirty && now - this.saveT > 5000) { this.saveT = now; this.dirty = false; this.save(); }
  },
  save() { try { let out = ''; for (let b = 0; b < this.grid.length; b += 8) { let v = 0; for (let k = 0; k < 8; k++) if (this.grid[b + k]) v |= 1 << k; out += String.fromCharCode(v); } localStorage.setItem(this.key, btoa(out)); } catch (e) { } },
  /* debug: light the whole map, or put it all back in the dark (the town and where you stand stay known) */
  setAll(on) { this.ensure(); this.grid.fill(on ? 1 : 0); if (!on) { this.reveal(SH.TC.x, SH.TC.z, 60); const c = me(); if (c && c.pos.x <= SH.DUN.x) this.reveal(c.pos.x, c.pos.z, this.R); } this.dirty = true; this.fogDirty = true; this.save(); if (typeof Social !== 'undefined' && Social.drawMap) try { Social.drawMap(); } catch (e) { } },
  fogCanvas() {
    this.ensure(); if (this.fog && !this.fogDirty) return this.fog; const N = this.N, NZ = this.NZ; if (!this.fog) { this.fog = document.createElement('canvas'); this.fog.width = N; this.fog.height = NZ; }
    const x = this.fog.getContext('2d'), img = x.createImageData(N, NZ); for (let k = 0; k < N * NZ; k++) { img.data[k * 4] = 3; img.data[k * 4 + 1] = 3; img.data[k * 4 + 2] = 5; img.data[k * 4 + 3] = this.grid[k] ? 0 : 255; }
    x.putImageData(img, 0, 0); this.fogDirty = false; return this.fog;
  }
};
// wiring
$('imenu').addEventListener('click', e => { const nb = e.target.closest('button[data-n]'); if (nb && Social.menuFor) { send({ t: 'social', op: nb.dataset.n, to: Social.menuFor }); Social.closeMenu(); return; } const b = e.target.closest('button[data-k]'); if (!b || !Social.menuFor) return; send({ t: 'social', op: 'invite', kind: b.dataset.k, to: Social.menuFor }); Social.closeMenu(); });
$('imClose').onclick = () => Social.closeMenu();
$('tInv').addEventListener('click', e => { const s = e.target.closest('.tslot[data-i]'); if (s) send({ t: 'trade', op: 'offer', idx: +s.dataset.i }); });
$('tAccept').onclick = () => send({ t: 'trade', op: 'accept' }); $('tCancel').onclick = () => send({ t: 'trade', op: 'cancel' });
$('mapClose').onclick = () => Social.toggleMap(false);
addEventListener('keyup', e => { if (e.code === 'KeyF') Social.fUp(); });
setInterval(() => Social.step(), 50);

/* ---------- guilds: the panel at a guildstone (shares the town panel's frame) ---------- */
const Guild = {
  stone: null, m: null, arm: null,
  esc: s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])),
  op(op, extra) { send(Object.assign({ t: 'guild', op, stone: this.stone }, extra || {})); },
  close() { this.stone = null; this.arm = null; $('townPanel').classList.add('hidden'); },
  open(m) { this.m = m; this.stone = m.stone; if (typeof Forts !== 'undefined') Forts.panelFor = null; if (typeof Towers !== 'undefined') Towers.panelFor = null; this.render(); },
  tick() {
    if (!this.stone) return; if ($('townPanel').classList.contains('hidden')) { this.stone = null; return; }
    const s = Structs.map.get(this.stone), c = me(); if (!s || !c || Math.hypot(s.x - c.pos.x, s.z - c.pos.z) > 5) this.close();
  },
  render() {
    const m = this.m, g = m.guild, E = this.esc, P = $('townPanel'), lead = m.me === 'leader', off = lead || m.me === 'officer', inG = off || m.me === 'member';
    const btn = (op, label, name, cls) => `<button class="mini${cls ? ' ' + cls : ''}" data-gop="${op}"${name ? ` data-gname="${E(name)}"` : ''}>${label}</button>`;
    let h = `<h3>${g ? 'GUILDSTONE · ' + E(g.name).toUpperCase() : 'UNBOUND GUILDSTONE'} <span style="cursor:pointer" id="townCl">✕</span></h3>`;
    if (!g) {
      if (m.owner === Net.name && !m.myGuild) h += `<div class="tl">Found a guild: a lasting party that stays together while members are offline. Its members can share chests set to <b>My guild</b>, count as allies, and wear its name under theirs.</div>
        <div class="tl"><input id="gName" maxlength="20" placeholder="Guild name (3–20 letters)" style="width:210px"> ${btn('found', 'Found guild')}</div>`;
      else if (m.owner === Net.name && m.myLead) h += `<div class="tl">${E(m.myGuild)} has lost its guildstone. Bind it to this one.</div><div class="tl">${btn('bind', 'Bind ' + E(m.myGuild) + ' here')}</div>`;
      else if (m.owner === Net.name) h += `<div class="tl dim">You are already in ${E(m.myGuild)}. Leave it at its guildstone to found a new guild here.</div>`;
      else h += `<div class="tl dim">${E(m.owner)}'s guildstone has no guild yet.</div>`;
    } else {
      const online = g.members.filter(q => q[1]).length;
      h += `<div class="tl">Led by <b>${E(g.leader)}</b> · ${g.members.length}/${g.max} members · ${online} online${g.made ? ' · founded ' + new Date(g.made).toLocaleDateString() : ''}</div>`;
      if (m.me === 'none') h += m.myGuild ? `<div class="tl dim">You are in ${E(m.myGuild)}.</div>` : `<div class="tl">${btn('apply', 'Apply to join')}</div>`;
      if (m.me === 'applicant') h += `<div class="tl">Your application is waiting for an officer. ${btn('cancel', 'Withdraw')}</div>`;
      if (off && g.apps.length) h += `<div class="tl"><b>Applications</b></div>` + g.apps.map(n => `<div class="tl">${E(n)} ${btn('accept', 'Accept', n)} ${btn('deny', 'Deny', n)}</div>`).join('');
      if (inG) {
        const rank = n => n === g.leader ? 'leader' : g.officers.includes(n) ? 'officer' : 'member';
        h += `<div class="tl"><b>Members</b></div><div style="max-height:190px;overflow:auto">` + g.members.slice().sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0])).map(([n, on]) => {
          const r = rank(n); let b = '';
          if (n !== Net.name) { if (lead) b = (r === 'officer' ? btn('demote', 'Demote', n) : btn('promote', 'Make officer', n)) + ' ' + btn('lead', 'Make leader', n) + ' ' + btn('kick', 'Remove', n); else if (off && r === 'member') b = btn('kick', 'Remove', n); }
          return `<div class="tl"><span style="color:${on ? '#9fd08a' : '#776'}">●</span> ${E(n)} <span class="dim">${r}</span> ${b}</div>`; }).join('') + '</div>';
        h += `<div class="tl dim">Set a chest to <b>My guild</b> to share it with every member, even while you're away.</div>`;
        h += `<div class="tl">${btn('leave', this.arm === 'leave' ? 'Click again to leave' : 'Leave guild')}${lead ? ' ' + btn('disband', this.arm === 'disband' ? 'Click again to disband' : 'Disband guild') : ''}</div>`;
      }
    }
    P.innerHTML = h; P.classList.remove('hidden');
    $('townCl').onclick = () => this.close();
    const inp = $('gName'); if (inp) { inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') this.op('found', { gname: inp.value }); if (e.key === 'Escape') this.close(); }); inp.addEventListener('keyup', e => e.stopPropagation()); }
    for (const b of P.querySelectorAll('[data-gop]')) b.onclick = () => {
      const op = b.dataset.gop, name = b.dataset.gname;
      if ((op === 'leave' || op === 'disband') && this.arm !== op) { this.arm = op; return this.render(); } this.arm = null;
      if (op === 'found') return this.op('found', { gname: $('gName').value });
      this.op(op, name ? { name } : null);
    };
  }
};
