/* ================= PETS: orders, stance, barding and bags ================= */
const Pets = {
  p: null, open: false, stance: 'def', el: null,
  panel() {
    if (this.el) return; const d = this.el = document.createElement('div');
    d.style.cssText = 'position:fixed;right:22px;top:150px;z-index:40;width:340px;max-height:74vh;overflow:auto;padding:12px 14px;border-radius:8px;background:rgba(20,17,12,0.94);border:1px solid rgba(232,200,120,0.45);color:#e8e0cc;font:13px/1.45 Segoe UI,system-ui,sans-serif;display:none;box-shadow:0 6px 30px rgba(0,0,0,0.6)';
    document.body.appendChild(d);
    d.addEventListener('mousedown', e => e.stopPropagation());
    d.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || !this.p) return; const a = b.dataset.a, v = b.dataset.v, id = this.p.id;
      if (a === 'close') return this.close(); if (a === 'stance') return send({ t: 'pet', id, op: 'stance', v }); if (a === 'follow') return send({ t: 'pet', id, op: 'follow', v: +v });
      if (a === 'attack') return send({ t: 'pet', op: 'cmd', cmd: 'attack' }); if (a === 'gear') return send({ t: 'pet', id, op: 'gear', item: v }); if (a === 'ungear') return send({ t: 'pet', id, op: 'ungear', slot: v });
      if (a === 'put' || a === 'take') return send({ t: 'pet', id, op: a, item: v, n: e.shiftKey ? -1 : (e.ctrlKey || e.metaKey) ? 0 : 1 }); });
    d.addEventListener('contextmenu', e => { const b = e.target.closest('[data-a]'); if (!b || !this.p || (b.dataset.a !== 'put' && b.dataset.a !== 'take')) return; e.preventDefault(); send({ t: 'pet', id: this.p.id, op: b.dataset.a, item: b.dataset.v, n: 0 }); });
  },
  /* a health bar and a stamina bar for each of your pets nearby, under your own bars */
  hud(L) {
    if (!this.hd) { const d = this.hd = document.createElement('div'); d.style.cssText = 'position:fixed;left:18px;top:128px;z-index:19;width:190px;pointer-events:none;font:600 11px/1.2 Segoe UI,system-ui,sans-serif;color:#e8e0cc;text-shadow:0 1px 2px #000'; document.body.appendChild(d); }
    const d = this.hd, inLane = typeof Lane !== 'undefined' && Lane.side; d.style.display = L && L.length && !inLane ? 'block' : 'none'; if (!L || !L.length) return;
    const bar = (v, mx, col, h) => `<div style="height:${h}px;margin-top:2px;border-radius:3px;background:rgba(0,0,0,0.55);overflow:hidden"><div style="height:100%;width:${Math.max(0, Math.min(100, v / mx * 100))}%;background:${col}"></div></div>`;
    d.innerHTML = L.map(p => `<div style="margin-bottom:7px"><div style="display:flex;justify-content:space-between"><span>${escH(p[1])}${p[5] ? ' <small style="opacity:.8">(riding)</small>' : ''}</span><span style="opacity:.75">${p[2]}/${p[3]}</span></div>${bar(p[2], p[3], '#c8483a', 6)}${bar(p[4], 100, p[4] < 30 ? '#c8a03a' : '#7ab648', 4)}</div>`).join('');
  },
  on(m) { this.p = m; this.stance = m.stance; if (m.open) this.open = true; if (this.open) this.draw(); },
  toggle() { if (this.open) this.close(); else send({ t: 'pet', op: 'open' }); },
  close() { this.open = false; if (this.el) this.el.style.display = 'none'; if (this.p) send({ t: 'pet', id: this.p.id, op: 'close' }); },
  cmd(c) { send({ t: 'pet', op: 'cmd', cmd: c }); },
  cycle() { this.stance = { def: 'agg', agg: 'pas', pas: 'def' }[this.stance] || 'def'; this.cmd(this.stance); },
  tick() { if (!this.open || !this.p) return; if ((this.n = (this.n || 0) + 1) % 20 === 0) { const a = Net.chars.get(this.p.id); if (!a || !a.c.alive) return this.close(); this.draw(); } },
  draw() {
    this.panel(); const p = this.p, d = this.el, y = Net.you; if (!p || !y) return; d.style.display = 'block';
    const nm = id => (ITEMS[id] || { name: id }).name, btn = (a, v, lab, on, tip) => `<span data-a="${a}" data-v="${v}" title="${tip || ''}" style="display:inline-block;margin:2px 4px 2px 0;padding:3px 9px;border-radius:5px;cursor:pointer;border:1px solid ${on ? '#e8c878' : 'rgba(232,200,120,0.3)'};background:${on ? 'rgba(232,200,120,0.22)' : 'rgba(255,255,255,0.05)'};color:${on ? '#ffe9b0' : '#e8e0cc'}">${lab}</span>`;
    const cell = (a, id, n) => `<span data-a="${a}" data-v="${id}" title="${escH(nm(id))} ×${n}" style="position:relative;display:inline-block;width:38px;height:38px;margin:2px;border-radius:5px;background:rgba(255,255,255,0.06);border:1px solid rgba(232,200,120,0.22);cursor:pointer"><img src="${icon(id)}" alt="" style="width:100%;height:100%">${n > 1 ? `<i style="position:absolute;right:2px;bottom:0;font:700 11px Georgia;color:#fff;text-shadow:0 0 3px #000">${n}</i>` : ''}</span>`;
    let h = `<div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:16px;color:#ffe9b0">${escH(p.name)}</b><span data-a="close" style="cursor:pointer;opacity:.7">✕</span></div>`;
    h += `<div style="height:7px;margin:5px 0 2px;border-radius:4px;background:rgba(255,255,255,0.12);overflow:hidden"><div style="height:100%;width:${Math.max(0, Math.min(100, p.hp / p.mhp * 100))}%;background:#c8483a"></div></div><div style="font-size:11px;opacity:.75">${p.hp}/${p.mhp} health${p.mount ? ' · press F beside it to ride' : ''}</div>`;
    h += `<div style="margin-top:9px;opacity:.75">Orders</div>` + btn('follow', 1, 'Follow', p.follow) + btn('follow', 0, 'Stay', !p.follow) + (p.fights ? btn('attack', 1, 'Attack what I point at', false) : '');
    h += `<div style="margin-top:7px;opacity:.75">Stance${p.fights ? '' : ' <small>(this animal does not fight)</small>'}</div>` + btn('stance', 'agg', 'Aggressive', p.stance === 'agg', 'Goes for bandits, the dead and wild predators that come near') + btn('stance', 'def', 'Defensive', p.stance === 'def', 'Fights what attacks you') + btn('stance', 'pas', 'Passive', p.stance === 'pas', 'Never fights unless ordered');
    const mine = id => y.inv.filter(q => q && q.id === id && !q.en).length;
    h += `<div style="margin-top:9px;opacity:.75">Armour</div>` + (p.armor ? `<img src="${icon(p.armor)}" alt="" style="width:26px;height:26px;vertical-align:middle"> ${nm(p.armor)} ${btn('ungear', 'armor', 'Take off')}` : '<span style="opacity:.6">None. </span>') + ['barding_leather', 'barding_iron'].filter(id => id !== p.armor && mine(id)).map(id => btn('gear', id, 'Put on ' + nm(id))).join('');
    h += `<div style="margin-top:7px;opacity:.75">Bags${p.bags ? ` · ${SH.storeUsed({ store: { stacks: p.slots } }, p.inv)}/${p.slots} stacks` : ''}</div>` + (p.bags ? `${nm(p.bags)} ${btn('ungear', 'bags', 'Take off')}` : '<span style="opacity:.6">None. </span>' + (mine('saddlebags') ? btn('gear', 'saddlebags', 'Put on Saddlebags') : ''));
    if (p.bags) { const ks = Object.keys(p.inv || {}); h += `<div style="margin-top:4px">${ks.length ? ks.map(k => cell('take', k, p.inv[k])).join('') : '<span style="opacity:.6">Empty.</span>'}</div><div style="margin-top:7px;opacity:.75">Your things <small>(click one · Ctrl or right-click a stack · Shift all)</small></div><div>${y.inv.filter(q => q && !q.en && !(q.inv && q.inv.length)).map(q => cell('put', q.id, q.n)).join('') || '<span style="opacity:.6">Nothing.</span>'}</div>`; }
    h += `<div style="margin-top:10px;font-size:11px;opacity:.7">Keys (for every pet in earshot): ${KB('petstay')} stay · ${KB('petfollow')} follow · ${KB('petattack')} attack what you point at · ${KB('petstance')} next stance · ${KB('petmenu')} this window</div>`;
    d.innerHTML = h;
  }
};
const KB = id => { try { const k = KEYBINDS.find(b => b[0] === id); return '<kbd>' + ({ Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';' }[k[2]] || k[2]) + '</kbd>'; } catch (e) { return ''; } };

/* ================= THE ALCHEMIST: transmute a ring or necklace for gold ================= */
const Alch = {
  m: null, el: null, open: false, sure: -1, sureT: 0, last: '',
  on(m) {
    this.m = m; this.open = true; this.sure = -1; if (!this.el) { const d = this.el = document.createElement('div'); d.style.cssText = 'position:fixed;left:50%;top:120px;transform:translateX(-50%);z-index:41;width:440px;max-height:70vh;overflow:auto;padding:14px 16px;border-radius:8px;background:rgba(20,17,12,0.95);border:1px solid rgba(232,200,120,0.45);color:#e8e0cc;font:13px/1.45 Segoe UI,system-ui,sans-serif;box-shadow:0 6px 30px rgba(0,0,0,0.6)'; document.body.appendChild(d); d.addEventListener('mousedown', e => e.stopPropagation());
      d.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'close') return this.close(); const i = +b.dataset.x; if (this.sure !== i || performance.now() > this.sureT) { this.sure = i; this.sureT = performance.now() + 4000; this.draw(); return; } this.sure = -1; send({ t: 'shop', id: this.m.id, op: 'transmute', idx: i }); this.draw(); }); }
    this.draw();
  },
  close() { this.open = false; if (this.el) this.el.style.display = 'none'; },
  tick() { if (!this.open || !this.m) return; const a = Net.chars.get(this.m.id), c = me(); if (!a || !c || Math.hypot(a.c.pos.x - c.pos.x, a.c.pos.z - c.pos.z) > 5) return this.close(); if (this.sure >= 0 && performance.now() > this.sureT) this.sure = -1; const k = this.sig(); if (k !== this.last) this.draw(); },
  sig() { const y = Net.you; return y ? y.inv.map(q => q ? q.id + ':' + q.n : '').join('|') + '#' + this.sure : ''; },
  draw() {
    const m = this.m, y = Net.you, d = this.el; if (!m || !y) return; d.style.display = 'block'; this.last = this.sig(); const gold = Math.floor(y.inv.reduce((a, q) => a + (q ? (q.id === 'gold_coin' ? q.n : q.id === 'silver_coin' ? q.n / 10 : 0) : 0), 0));
    const rows = y.inv.map((q, i) => ({ q, i, D: q && SH.ringDef(q.id) })).filter(r => r.D);
    let h = `<div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:16px;color:#ffe9b0">The Alchemist${m.town ? ' of ' + escH(m.town) : ''}</b><span data-x="close" style="cursor:pointer;opacity:.7">✕</span></div><div style="opacity:.75;margin:4px 0 10px">A ring or necklace goes into the alembic and comes out the same rarity with a fresh roll of what it gives. There is no taking it back. You carry <b>${gold}</b> gold.</div>`;
    h += rows.length ? rows.map(r => { const T = SH.RING_TIERS[r.D.ring.tier], cost = m.costs[r.D.ring.tier], col = '#' + T.col.toString(16).padStart(6, '0'); return `<div style="display:flex;align-items:center;gap:10px;padding:7px 8px;margin-bottom:6px;border:1px solid ${r.q.id === m.made ? '#e8c878' : 'rgba(255,255,255,.1)'};border-radius:5px;background:rgba(0,0,0,.3)"><img src="${icon(r.q.id)}" alt="" style="width:36px;height:36px"><div style="flex:1"><b style="color:${col}">${escH(r.D.name)}</b>${r.q.id === m.made ? ' <small style="color:#e8c878">new</small>' : ''}<div style="opacity:.8;font-size:12px">${SH.describeRing(r.D.ring)}</div></div><button class="mini" data-x="${r.i}" ${gold >= cost ? '' : 'disabled'}>${this.sure === r.i ? 'Click again to confirm' : `Transmute · ${cost} gold`}</button></div>`; }).join('') : '<div style="opacity:.7">You have no rings or necklaces in your bags. Take off the one you are wearing to have it transmuted.</div>';
    h += `<div style="margin-top:8px;font-size:11px;opacity:.65">Common ${m.costs[0]} · Uncommon ${m.costs[1]} · Rare ${m.costs[2]} · Epic ${m.costs[3]} · Legendary ${m.costs[4]} gold.</div>`;
    d.innerHTML = h;
  }
};
