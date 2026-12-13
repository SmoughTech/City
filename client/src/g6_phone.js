'use strict';
/* ================= CITY: phone, conversations, cash machines, work ================= */
const fmt$ = v => (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2);
const clockText = h => { const hd = ((h % 24) + 24) % 24, hh = Math.floor(hd), mm = Math.floor((hd - hh) * 60); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')}`; };

// what you have: cash, bank, the last few transactions (from the server)
const Money = {
  cash: 0, bank: 0, tx: [], wage: 16,
  set(m) { if (m.cash != null) this.cash = m.cash; if (m.bank != null) this.bank = m.bank; if (m.tx) this.tx = m.tx; if (Phone.open && /money|home/.test(Phone.app)) Phone.render(); },
  toast(text, neg) {
    const d = document.createElement('div'); d.textContent = text; if (neg) d.className = 'neg';
    $('toast').appendChild(d); setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 800); }, 2600);
  }
};

/* ---------- the phone: lifted to your face, first person, click the screen ---------- */
const Phone = {
  open: false, app: 'home', talks: [],
  toggle(on) {
    this.open = on == null ? !this.open : on;
    $('phone').classList.toggle('hide', !this.open);
    Net.send({ t: 'phone', on: this.open ? 1 : 0 });
    Sound.play(this.open ? 'ui_open' : 'ui_close', null, { vol: 0.3 });
    if (this.open) { this.app = 'home'; this.render(); Input.unlock(); } else Input.lock();
    UI.hint();
  },
  go(app) { this.app = app; this.render(); Sound.play('ui_click', null, { vol: 0.35 }); },
  render() {
    const B = $('phBody'); $('phTime').textContent = clockText(Game.hour);
    const head = t => `<div class="phHead"><span class="phBack" data-go="home">‹ Home</span><b>${t}</b></div>`;
    if (this.app === 'home') {
      const day = Math.floor(Game.hour / 24) + 1;
      B.innerHTML = `<div id="phHome"><div class="big">${clockText(Game.hour)}</div><div class="date">Day ${day} · ${UI.esc(whereAm(Game.view.x, Game.view.z))}</div>
        <div class="apps">
          <div class="app" data-go="money"><i style="background:#27ae60">$</i>Money</div>
          <div class="app" data-go="work"><i style="background:#d63c2f">🌭</i>Work</div>
          <div class="app" data-go="map"><i style="background:#2e86c1">⌖</i>Map</div>
          <div class="app" data-go="talks"><i style="background:#8e44ad">💬</i>Talks</div>
        </div></div>`;
    } else if (this.app === 'money') {
      B.innerHTML = head('Money') + `<div class="card"><div class="lbl">Cash on you</div><div class="amt">${fmt$(Money.cash)}</div></div>
        <div class="card"><div class="lbl">City Bank balance</div><div class="amt">${fmt$(Money.bank)}</div></div>
        <div class="card"><div class="lbl">Recent</div>${Money.tx.length ? Money.tx.slice(0, 10).map(t => `<div class="tx"><span>${UI.esc(t.what)}</span><span class="${t.amt >= 0 ? 'p' : 'm'}">${t.amt >= 0 ? '+' : ''}${fmt$(t.amt)}</span></div>`).join('') : '<div class="tx">Nothing yet.</div>'}</div>
        <div style="font-size:12px;opacity:.8">Cash machines are on shop walls. The map shows them as $.</div>`;
    } else if (this.app === 'work') {
      const sh = Work.on, C = CityView.city, v = Game.view;
      const carts = C.stands.map(s => [Math.hypot(s.x - v.x, s.z - v.z), s]).sort((a, b) => a[0] - b[0]);
      B.innerHTML = head('Work') + (sh ? `<div class="card"><div class="lbl">On shift · ${UI.esc(sh.stand)}</div><div class="amt">${fmt$(Net.status[6] > 0 ? Net.status[6] : 0)}</div><div style="font-size:12px">wages so far, paid to your bank when you finish · tips ${fmt$(Work.tips)} in cash · ${Work.sales} sold</div></div><div style="font-size:12px;opacity:.85">Press E at the cart to finish your shift.</div>`
        : `<div class="card"><div class="lbl">Hot dog vendor</div><div style="font-size:20px;font-weight:700">$${Money.wage}/hour + tips</div><div style="font-size:12px;margin-top:4px">Walk up to a cart and press E to start a shift. Customers come to you; you keep the tips.</div></div>`)
        + `<div class="card"><div class="lbl">Carts</div>${carts.map(([d, s]) => `<div class="tx"><span>${UI.esc(s.name)}</span><span>${Math.round(d)} m</span></div>`).join('')}</div>`;
    } else if (this.app === 'map') {
      B.innerHTML = head('Map') + `<canvas id="phMap" width="540" height="540"></canvas><div style="font-size:12px;margin-top:8px;opacity:.9">▲ you · <span style="color:#ffd04a">●</span> friends · <b style="color:#27ae60">$</b> cash machine · <b style="color:#d63c2f">H</b> hot dog cart</div>`;
      this.drawMap();
    } else if (this.app === 'talks') {
      B.innerHTML = head('Talks') + (this.talks.length ? this.talks.slice().reverse().map((t, i) => `<div class="card" data-log="${this.talks.length - 1 - i}" style="cursor:pointer"><b>${UI.esc(t.name)}</b><div style="font-size:12px;opacity:.85">${UI.esc(t.job)}${t.place ? ' at ' + UI.esc(t.place) : ''}</div><div style="font-size:12px;margin-top:4px;opacity:.9">“${UI.esc((t.lines[t.lines.length - 1] || {}).text || '')}”</div></div>`).join('') : '<div class="card">Walk up to someone and press E to talk.</div>');
    } else if (this.app.startsWith('log')) {
      const t = this.talks[+this.app.slice(3)];
      B.innerHTML = `<div class="phHead"><span class="phBack" data-go="talks">‹ Talks</span><b>${UI.esc(t.name)}</b></div>` + t.lines.map(l => `<div class="card" style="padding:8px 12px;${l.me ? 'background:rgba(22,163,184,.5);margin-left:30px' : 'margin-right:30px'}">${UI.esc(l.text)}</div>`).join('');
    }
  },
  drawMap() {
    const cv = $('phMap'); if (!cv) return; const x = cv.getContext('2d'), C = CityView.city, H = CITY.HALF, k = cv.width / (2 * H + 8), X = v => (v + H + 4) * k;
    x.fillStyle = '#4aa8c4'; x.fillRect(0, 0, cv.width, cv.height);
    x.fillStyle = '#5b5f68'; x.fillRect(X(-H), X(-H), 2 * H * k, 2 * H * k);
    const col = { row: '#d7c9b8', shops: '#e7b9a6', tower: '#b9c7d7', lot: '#9aa0a8', park: '#8cc463' };
    for (const b of C.blocks) { x.fillStyle = col[b.kind] || '#ccc'; x.fillRect(X(b.x0), X(b.z0), CITY.BLOCK * k, CITY.BLOCK * k); }
    x.fillStyle = '#fff'; x.font = 'bold 13px system-ui'; x.textAlign = 'center';
    ['1st', '2nd', '3rd', '4th', '5th', '6th'].forEach((n, i) => { x.save(); x.translate(X(CITY.streetC(i)), X(-H) + 40); x.rotate(-Math.PI / 2); x.fillText(n + ' Ave', 0, 4); x.restore(); });
    ['Harbor', 'Elm', 'Oak', 'Maple', 'Cedar', 'Bay'].forEach((n, i) => x.fillText(n + ' St', X(-H) + 46, X(CITY.streetC(i)) + 5));
    x.font = 'bold 16px system-ui';
    for (const a of C.atms) { x.fillStyle = '#1e8449'; x.fillText('$', X(a.x), X(a.z) + 5); }
    for (const s of C.stands) { x.fillStyle = '#d63c2f'; x.fillText('H', X(s.x), X(s.z) + 6); }
    for (const [, o] of Net.others) { const st = o.st; if (st.x == null) continue; x.fillStyle = '#ffd04a'; x.beginPath(); x.arc(X(st.x), X(st.z), 6, 0, 7); x.fill(); }
    const v = Game.view, yaw = Game.me ? Game.me.yaw : 0;
    x.save(); x.translate(X(v.x), X(v.z)); x.rotate(-yaw + Math.PI); x.fillStyle = '#fff'; x.strokeStyle = '#1d2733'; x.lineWidth = 2;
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

/* ---------- talking to a citizen ---------- */
/* ---------- taking turns ----------
   Everything said in my conversation goes through one queue, so nobody talks over anyone: a reply waits until my line has
   been spoken, and its text appears as it starts to be said. */
const Convo = {
  floor: 0, chain: Promise.resolve(),
  line(person, text, show, gap) {
    this.chain = this.chain.then(async () => {
      let r = null;
      if (person && Voice.on && Sound.running()) r = await Voice.speak(person, text, { force: true, at: () => this.floor + (gap || 0.35) }).catch(() => null);
      if (!r) { show(); if (person) person.say(text, true); return; }
      this.floor = r.end;
      setTimeout(() => { show(); if (person) person.say(text, true); }, Math.max(0, (r.start - Sound.ctx.currentTime) * 1000));
    });
  },
  // a new conversation starts with nobody holding the floor
  reset() { this.floor = 0; }
};
const TalkUI = {
  open: false, id: 0, log: null, typedAt: 0,
  partner() { return Crowd.views.get(this.id); },
  start(m) {
    this.open = true; this.id = m.id; Convo.reset();
    const them = this.partner(); if (them) them.setFace(true); if (Game.me) Game.me.setFace(true);
    $('talkName').textContent = m.name; $('talkJob').textContent = m.job + (m.place && !/^(retired|student|between jobs|driver)$/.test(m.job) ? ' at ' + m.place : '');
    $('talkNote').textContent = m.ai ? '' : 'Simple replies. To have real conversations, set up a model in the launcher (Conversation settings).';
    const L = $('talkLog'); L.innerHTML = '';
    for (const h of m.history || []) this.add(h.content, h.role === 'user', true);
    this.log = Phone.talks.find(t => t.id === m.id) || { id: m.id, name: m.name, job: m.job, place: m.place, lines: [] };
    if (!Phone.talks.includes(this.log)) Phone.talks.push(this.log);
    Convo.line(this.partner(), m.line, () => this.add(m.line, false), 0.1);
    $('talk').classList.remove('hide'); Input.unlock(); setTimeout(() => $('talkIn').focus(), 30);
  },
  add(text, me, old) {
    const d = document.createElement('div'); d.className = 'm ' + (me ? 'me' : 'them') + (old ? ' old' : ''); d.textContent = text;
    const L = $('talkLog'); const t = L.querySelector('.typing'); if (t) t.remove(); L.appendChild(d); L.scrollTop = L.scrollHeight;
    if (!old && this.log) { this.log.lines.push({ text, me }); if (this.log.lines.length > 40) this.log.lines.shift(); }
  },
  typing() { const d = document.createElement('div'); d.className = 'typing'; d.textContent = `${$('talkName').textContent.split(' ')[0]} is thinking…`; $('talkLog').appendChild(d); $('talkLog').scrollTop = 1e9; },
  send() {
    const v = $('talkIn').value.trim(); if (!v) return;
    $('talkIn').value = ''; this.add(v, true); Net.send({ t: 'say', text: v });
    // I say it out loud too; their answer will wait for me to finish
    Convo.line(Game.me, v, () => this.typing(), 0.15);
  },
  end(text) {
    if (!this.open) return;
    const them = this.partner(); if (them) setTimeout(() => { if (TalkUI.partner() !== them) them.setFace(false); }, 4000); if (Game.me) Game.me.setFace(false);
    this.open = false; this.id = 0;
    $('talk').classList.add('hide'); $('talkIn').blur();
    if (text) UI.say(UI.esc(text), true);
    if (!Phone.open && !ATMUI.open) Input.lock();
  },
  init() {
    $('talkIn').addEventListener('keydown', e => {
      // while I am typing, they wait for me
      if (performance.now() - this.typedAt > 4000) { this.typedAt = performance.now(); Net.send({ t: 'typing' }); }
      if (e.key === 'Enter') this.send();
      else if (e.key === 'Escape') Net.send({ t: 'bye' });
      e.stopPropagation();
    });
    $('talkBye').onclick = () => Net.send({ t: 'bye' });
  }
};

/* ---------- cash machine ---------- */
const ATMUI = {
  open: false,
  show() { this.open = true; this.fill(); $('atmMsg').textContent = 'Welcome. Choose an amount.'; $('atm').classList.remove('hide'); Input.unlock(); },
  fill() { $('atmCash').textContent = fmt$(Money.cash); $('atmBank').textContent = fmt$(Money.bank); },
  close() { this.open = false; $('atm').classList.add('hide'); if (!Phone.open && !TalkUI.open) Input.lock(); },
  init() {
    for (const b of document.querySelectorAll('#atm [data-w]')) b.onclick = () => Net.send({ t: 'atm', op: 'wd', amt: +b.dataset.w });
    $('atmDep').onclick = () => Net.send({ t: 'atm', op: 'dep', amt: +$('atmAmt').value });
    $('atmWd').onclick = () => Net.send({ t: 'atm', op: 'wd', amt: +$('atmAmt').value });
    $('atmAll').onclick = () => Net.send({ t: 'atm', op: 'dep', amt: Money.cash });
    $('atmClose').onclick = () => this.close();
    $('atmAmt').addEventListener('keydown', e => { if (e.key === 'Escape') this.close(); e.stopPropagation(); });
  }
};

/* ---------- work ---------- */
const Work = {
  on: null, tips: 0, sales: 0,
  set(m) {
    if (m.on) { this.on = { stand: m.stand }; this.tips = 0; this.sales = 0; UI.say(`You opened <b>${UI.esc(m.stand)}</b>. Customers will come to you. Press E at the cart to finish.`, true); }
    else { this.on = null; UI.say(`${UI.esc(m.text || 'Shift over.')} Wages ${fmt$(m.pay || 0)} paid to your bank, ${fmt$(m.tips || 0)} in tips, ${m.sales || 0} hot dogs sold.`, true); }
    this.hud();
  },
  hud() {
    const h = $('shiftHud'); h.classList.toggle('hide', !this.on);
    if (this.on) h.innerHTML = `On shift at ${UI.esc(this.on.stand)}<small>wages ${fmt$(Math.max(0, Net.status[6] || 0))} · tips ${fmt$(this.tips)} · ${this.sales} sold · E to finish</small>`;
  }
};

/* ---------- what E does here ---------- */
function interaction(v) {
  if (Net.veh || (Net.status[1] & 2)) return null;
  if (Work.on) return { label: 'Finish your shift', act: () => Net.send({ t: 'work' }) };
  const C = CityView.city;
  for (const s of C.stands) if (Math.hypot(s.x - v.x, s.z - v.z) < 2.8) return { label: `Work a shift at ${s.name} ($${Money.wage}/h + tips)`, act: () => Net.send({ t: 'work' }) };
  for (const a of C.atms) if (Math.hypot(a.x - v.x, a.z - v.z) < 2.2) return { label: 'Use the cash machine', act: () => ATMUI.show() };
  const n = Crowd.nearest(v, Game.me ? Game.me.yaw : 0);
  if (n && n.st && !n.st.down && !n.st.flee && !n.st.guard && Math.hypot(n.st.x - v.x, n.st.z - v.z) < 2.8) {
    const id = [...Net.ents].find(([, o]) => o === n)[0];
    return { label: `Talk to ${n.info.name.split(' ')[0]}`, act: () => Net.send({ t: 'talk', id }) };
  }
  return null;
}
