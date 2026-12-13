/* ================= CITY: money, the phone, cash machines, work at a hot dog cart =================
   (Ported from City 0.7 onto the Sunder client.) E does the thing in front of you: a cash machine, a cart, a person;
   P takes out your phone. */
const fmt$ = v => (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2);
const clockText = h => { const hd = ((h % 24) + 24) % 24, hh = Math.floor(hd), mm = Math.floor((hd - hh) * 60); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hd < 12 ? 'am' : 'pm'}`; };
const STREET_NS = ['1st Ave', '2nd Ave', '3rd Ave', '4th Ave', '5th Ave', '6th Ave', '7th Ave'], STREET_EW = ['Harbor St', 'Elm St', 'Oak St', 'River St', 'Maple St', 'Cedar St', 'Bay St'];
function whereAm(x, z) {
  const C = CityView.city; if (!C) return '';
  let bi = 0, bd = 1e9, bj = 0, bdj = 1e9;
  for (let i = 0; i <= CITY.NB; i++) { const d = Math.abs(CITY.streetC(i) - x); if (d < bd) { bd = d; bi = i; } const e = Math.abs(CITY.streetC(i) - z); if (e < bdj) { bdj = e; bj = i; } }
  if (z > CITY.QUAY - 2) return 'The harbour';
  return bd < bdj ? STREET_NS[bi] || 'Downtown' : STREET_EW[bj] || 'Downtown';
}

// what you have: cash, bank, the last few transactions (from the server)
const Money = {
  cash: 0, bank: 0, tx: [], wage: 16, known: false,
  set(m) {
    const first = !this.known; this.known = true;
    if (m.cash != null) this.cash = m.cash; if (m.bank != null) this.bank = m.bank; if (m.tx) this.tx = m.tx; if (m.wage) this.wage = m.wage;
    $('cashHud').innerHTML = `${fmt$(this.cash)}<small>bank ${fmt$(this.bank)}</small>`;
    if (!first && m.note && m.amt) this.toast(`${m.amt > 0 ? '+' : ''}${fmt$(m.amt)} · ${m.note}`, m.amt < 0);
    if (Phone.open && /money|home/.test(Phone.app)) Phone.render();
    if (ATMUI.open) ATMUI.fill();
  },
  toast(text, neg) {
    const d = document.createElement('div'); d.textContent = text; if (neg) d.className = 'neg';
    $('toast').appendChild(d); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 800); }, 2600);
  }
};

const CityUI = {
  open() { return Phone.open || ATMUI.open || (typeof TalkUI !== 'undefined' && TalkUI.open); },
  // a panel took the mouse: let go of the pointer and of any held keys
  grab() { if (document.pointerLockElement) document.exitPointerLock(); UI.focus(); },
  release() { UI.focus(); }
};

/* ---------- the phone ---------- */
const Phone = {
  open: false, app: 'home', talks: [],
  toggle(on) {
    this.open = on == null ? !this.open : on;
    $('phone').classList.toggle('hide', !this.open);
    send({ t: 'city', op: 'phone', on: this.open ? 1 : 0 });
    SFX.noise({ dur: 0.05, f: this.open ? 2400 : 1600, q: 3, v: 0.12, bus: 'ui' });
    if (this.open) { this.app = 'home'; this.render(); CityUI.grab(); } else CityUI.release();
  },
  go(app) { this.app = app; this.render(); SFX.noise({ dur: 0.03, f: 3000, q: 4, v: 0.08, bus: 'ui' }); },
  render() {
    const B = $('phBody'), h = timeOfDay(), c = me(); $('phTime').textContent = clockText(h);
    const head = t => `<div class="phHead"><span class="phBack" data-go="home">‹ Home</span><b>${t}</b></div>`;
    if (this.app === 'home') {
      B.innerHTML = `<div id="phHome"><div class="big">${clockText(h).replace(/ (am|pm)/, '')}</div><div class="date">${escH(c ? whereAm(c.pos.x, c.pos.z) : '')}</div>
        <div class="apps">
          <div class="papp" data-go="money"><i style="background:#27ae60">$</i>Money</div>
          <div class="papp" data-go="work"><i style="background:#d63c2f">🌭</i>Work</div>
          <div class="papp" data-go="map"><i style="background:#2e86c1">⌖</i>Map</div>
          <div class="papp" data-go="talks"><i style="background:#8e44ad">💬</i>Talks</div>
        </div></div>`;
    } else if (this.app === 'money') {
      B.innerHTML = head('Money') + `<div class="pcard"><div class="lbl">Cash on you</div><div class="amt">${fmt$(Money.cash)}</div></div>
        <div class="pcard"><div class="lbl">City Bank balance</div><div class="amt">${fmt$(Money.bank)}</div></div>
        <div class="pcard"><div class="lbl">Recent</div>${Money.tx.length ? Money.tx.slice(0, 10).map(t => `<div class="ptx"><span>${escH(t.what)}</span><span class="${t.amt >= 0 ? 'p' : 'm'}">${t.amt >= 0 ? '+' : ''}${fmt$(t.amt)}</span></div>`).join('') : '<div style="font-size:12px;opacity:.8">Nothing yet.</div>'}</div>
        <div style="font-size:12px;opacity:.8">Cash machines are on shop walls. The map shows them as $.</div>`;
    } else if (this.app === 'work') {
      const sh = Work.on, C = CityView.city, v = c ? c.pos : { x: 0, z: 0 };
      const carts = C.stands.map(s => [Math.hypot(s.x - v.x, s.z - v.z), s]).sort((a, b) => a[0] - b[0]).slice(0, 8);
      B.innerHTML = head('Work') + (sh ? `<div class="pcard"><div class="lbl">On shift · ${escH(sh.stand)}</div><div class="amt">${fmt$(Work.wage)}</div><div style="font-size:12px">wages so far, paid to your bank when you finish · tips ${fmt$(Work.tips)} · ${Work.sales} sold</div></div>`
        : `<div class="pcard"><div class="lbl">Hot dog vendor</div><div style="font-size:20px;font-weight:700">$${Money.wage}/hour + tips</div><div style="font-size:12px;margin-top:4px">Walk up to a cart and press E to start a shift. Customers come to you; stay behind the cart. Press E again to finish and get paid.</div></div>`)
        + `<div class="pcard"><div class="lbl">Nearest carts</div>${carts.map(([d, s]) => `<div class="ptx"><span>${escH(s.name)}</span><span>${Math.round(d)} m</span></div>`).join('')}</div>`;
    } else if (this.app === 'map') {
      B.innerHTML = head('Map') + `<canvas id="phMap" width="540" height="620"></canvas><div style="font-size:12px;margin-top:8px;opacity:.9">▲ you · <span style="color:#ffd04a">●</span> other players · <b style="color:#27ae60">$</b> cash machine · <b style="color:#d63c2f">H</b> hot dog cart</div>`;
      this.drawMap();
    } else if (this.app === 'talks') {
      B.innerHTML = head('Talks') + (this.talks.length ? this.talks.slice().reverse().map((t, i) => `<div class="pcard" data-log="${this.talks.length - 1 - i}" style="cursor:pointer"><b>${escH(t.name)}</b><div style="font-size:12px;opacity:.85">${escH(t.job || '')}${t.lines.length ? ' · ' + escH(t.lines[t.lines.length - 1].text.slice(0, 40)) : ''}</div></div>`).join('') : '<div class="pcard" style="font-size:13px">Nobody yet. Walk up to someone and press E to talk.</div>');
    } else if (this.app.startsWith('log')) {
      const t = this.talks[+this.app.slice(3)];
      B.innerHTML = `<div class="phHead"><span class="phBack" data-go="talks">‹ Talks</span><b>${escH(t.name)}</b></div>` + t.lines.map(l => `<div class="pcard" style="padding:8px 12px;${l.me ? 'background:rgba(22,163,184,.5);margin-left:30px' : 'margin-right:30px'}">${escH(l.text)}</div>`).join('');
    }
  },
  drawMap() {
    const cv = $('phMap'); if (!cv) return; const x = cv.getContext('2d'), C = CityView.city, B = CITY.BOUNDS;
    const w = B.x1 - B.x0, hgt = CITY.SEA_END - B.z0, k = Math.min(cv.width / w, cv.height / hgt), X = v => (v - B.x0) * k, Z = v => (v - B.z0) * k;
    x.fillStyle = '#4aa8c4'; x.fillRect(0, 0, cv.width, cv.height);
    x.fillStyle = '#5b5f68'; x.fillRect(X(-CITY.HALF), Z(-CITY.HALF), 2 * CITY.HALF * k, (CITY.QUAY + CITY.HALF) * k);
    const col = { row: '#d7c9b8', shops: '#e7b9a6', tower: '#b9c7d7', lot: '#9aa0a8', park: '#8cc463' };
    for (const b of C.blocks) { x.fillStyle = col[b.kind] || '#ccc'; x.fillRect(X(b.x0), Z(b.z0), (b.x1 - b.x0 || CITY.BLOCK) * k, (b.z1 - b.z0 || CITY.BLOCK) * k); }
    for (const wv of C.water) { x.fillStyle = '#4aa8c4'; if (wv.k === 'pond') { x.beginPath(); x.ellipse(X(wv.x), Z(wv.z), wv.rx * k, wv.rz * k, 0, 0, 7); x.fill(); } else if (wv.x0 != null) x.fillRect(X(wv.x0), Z(wv.z0), (wv.x1 - wv.x0) * k, (wv.z1 - wv.z0) * k); }
    x.font = 'bold 15px Segoe UI,system-ui,sans-serif'; x.textAlign = 'center';
    for (const a of C.atms) { x.fillStyle = '#1e8449'; x.fillText('$', X(a.x), Z(a.z) + 5); }
    for (const s of C.stands) { x.fillStyle = '#d63c2f'; x.fillText('H', X(s.x), Z(s.z) + 5); }
    for (const e of Net.chars.values()) { if (e.id === Net.myId || !e.c.isPlayer) continue; x.fillStyle = '#ffd04a'; x.beginPath(); x.arc(X(e.c.pos.x), Z(e.c.pos.z), 5, 0, 7); x.fill(); }
    const c = me(); if (!c) return;
    x.save(); x.translate(X(c.pos.x), Z(c.pos.z)); x.rotate(-c.yaw + Math.PI); x.fillStyle = '#fff'; x.strokeStyle = '#1d2733'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(0, -11); x.lineTo(8, 9); x.lineTo(0, 4); x.lineTo(-8, 9); x.closePath(); x.fill(); x.stroke(); x.restore();
  },
  init() {
    $('phBody').addEventListener('click', e => {
      const g = e.target.closest('[data-go]'); if (g) return this.go(g.dataset.go);
      const l = e.target.closest('[data-log]'); if (l) return this.go('log' + l.dataset.log);
    });
    setInterval(() => { if (this.open && (this.app === 'map' || this.app === 'home' || this.app === 'work')) this.render(); }, 1000);
  }
};

/* ---------- cash machine ---------- */
const ATMUI = {
  open: false,
  show() { this.open = true; this.fill(); $('atmMsg').textContent = 'Welcome. Choose an amount.'; $('atm').classList.remove('hide'); CityUI.grab(); },
  fill() { $('atmCash').textContent = fmt$(Money.cash); $('atmBank').textContent = fmt$(Money.bank); },
  close() { this.open = false; $('atm').classList.add('hide'); $('atmAmt').blur(); CityUI.release(); },
  init() {
    for (const b of document.querySelectorAll('#atm [data-w]')) b.onclick = () => send({ t: 'city', op: 'atm', dir: 'wd', amt: +b.dataset.w });
    $('atmDep').onclick = () => send({ t: 'city', op: 'atm', dir: 'dep', amt: +$('atmAmt').value });
    $('atmWd').onclick = () => send({ t: 'city', op: 'atm', dir: 'wd', amt: +$('atmAmt').value });
    $('atmAll').onclick = () => send({ t: 'city', op: 'atm', dir: 'dep', amt: Money.cash });
    $('atmClose').onclick = () => this.close();
    $('atmAmt').addEventListener('keydown', e => { if (e.key === 'Escape') this.close(); e.stopPropagation(); });
  }
};

/* ---------- work ---------- */
const Work = {
  on: null, wage: 0, tips: 0, sales: 0,
  set(m) {
    if (m.on) { this.on = { stand: m.stand }; this.wage = this.tips = this.sales = 0; feed(`You opened ${m.stand}. Customers will come to you. Press E at the cart to finish.`, 'good'); }
    else { this.on = null; feed(`${m.text || 'Shift over.'} Wages ${fmt$(m.pay || 0)} paid to your bank, ${fmt$(m.tips || 0)} in tips, ${m.sales || 0} hot dogs sold.`, 'good'); }
    this.hud();
  },
  tick(m) { this.wage = m.wage; this.tips = m.tips; this.sales = m.sales; this.hud(); },
  hud() {
    const h = $('shiftHud'); h.classList.toggle('hide', !this.on);
    if (this.on) h.innerHTML = `On shift at ${escH(this.on.stand)}<small>wages ${fmt$(this.wage)} · tips ${fmt$(this.tips)} · ${this.sales} sold · E to finish</small>`;
  }
};

/* ---------- what E does here ---------- */
function cityInteraction(c) {
  if (!c || c.state !== 'active' || CarNet.mine || c.swimming) return null;
  if (Work.on) return { label: 'Finish your shift', act: () => send({ t: 'city', op: 'work' }) };
  const C = CityView.city; if (!C) return null;
  for (const s of C.stands) if (Math.hypot(s.x - c.pos.x, s.z - c.pos.z) < 2.8) return { label: `Buy a hot dog ($${CITY.WORK.hotdog.price}) · <kbd>Hold E</kbd> work a shift ($${Money.wage}/h + tips)`, act: () => send({ t: 'city', op: 'buy' }), hold: () => send({ t: 'city', op: 'work' }) };
  for (const a of C.atms) if (Math.hypot(a.x - c.pos.x, a.z - c.pos.z) < 2.2) return { label: 'Use the cash machine', act: () => ATMUI.show() };
  if (typeof Talk !== 'undefined') { const t = Talk.target(c); if (t) return { label: `Talk to ${escH(t.name.split(' ')[0])}`, act: () => Talk.start(t) }; }
  return null;
}
// E: a tap does the thing; holding it does the second thing where there is one (work a shift at a cart)
const CityKeys = {
  eDown: 0, eHeld: false,
  down(e) {
    if (!SH.CITY_MODE || !Net.connected) return false;
    if (CityUI.open()) {
      if (e.code === 'Escape' || (e.code === 'KeyP' && Phone.open)) { if (Phone.open) Phone.toggle(false); else if (ATMUI.open) ATMUI.close(); else if (typeof TalkUI !== 'undefined' && TalkUI.open) TalkUI.bye(); return true; }
      return false;
    }
    if (G.uiFocus || e.repeat) return false;
    if (e.code === 'KeyP') { Phone.toggle(true); return true; }
    if (e.code === 'KeyE' && !CarNet.mine) { const it = cityInteraction(me()); if (it) { this.eDown = performance.now(); this.eIt = it; this.eHeld = false; return true; } }
    return false;
  },
  up(e) {
    if (e.code !== 'KeyE' || !this.eDown) return false;
    const it = this.eIt; this.eDown = 0; this.eIt = null;
    if (!this.eHeld && it) it.act();
    return true;
  },
  tick() { if (this.eDown && !this.eHeld && this.eIt && this.eIt.hold && performance.now() - this.eDown > 550) { this.eHeld = true; this.eIt.hold(); } }
};
addEventListener('keydown', e => { if (CityKeys.down(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
addEventListener('keyup', e => { if (CityKeys.up(e)) { e.preventDefault(); } }, true);
{ const go = () => { if ($('phBody')) { Phone.init(); ATMUI.init(); } }; if (document.readyState === 'loading') addEventListener('DOMContentLoaded', go); else go(); }
