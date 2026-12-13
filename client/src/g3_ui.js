'use strict';
/* ================= CITY: screens =================
   The character creator (also used to change your look later), the HUD, chat and the pause menu. */
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('city.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('city.' + k, JSON.stringify(v)); } catch (e) { } }
};
const hex = c => '#' + c.toString(16).padStart(6, '0');

const AVES = ['1st Ave', '2nd Ave', '3rd Ave', '4th Ave', '5th Ave', '6th Ave'];
const STS = ['Harbor St', 'Elm St', 'Oak St', 'Maple St', 'Cedar St', 'Bay St'];
function whereAm(x, z) {
  const P = CITY.PITCH, s0 = CITY.streetC(0);
  const i = clamp(Math.round((x - s0) / P), 0, CITY.NB), j = clamp(Math.round((z - s0) / P), 0, CITY.NB);
  const dx = Math.abs(x - CITY.streetC(i)), dz = Math.abs(z - CITY.streetC(j));
  if (CityView.city) {
    const b = CityView.city.blocks.find(b => x > b.x0 + CITY.WALK && x < b.x1 - CITY.WALK && z > b.z0 + CITY.WALK && z < b.z1 - CITY.WALK);
    if (b && b.kind === 'park') return b.court ? 'Central Park' : 'Fountain Square';
  }
  if (dx < 10 && dz < 10) return `${STS[j]} & ${AVES[i]}`;
  return dz < dx ? `${STS[j]} near ${AVES[i]}` : `${AVES[i]} near ${STS[j]}`;
}

const UI = {
  look: null, editing: false,
  init() {
    const L = CITY.LOOK, prof = store.get('profile', {});
    this.look = CITY.cleanLook(prof.look || CITY.randomLook());
    $('cName').value = prof.name || '';
    const q = new URLSearchParams(location.search);
    $('cServer').value = q.get('server') || prof.server || 'ws://localhost:7778';
    if (q.get('server')) $('srvRow').classList.add('hide');
    const swatches = (id, list, key) => { const el = $(id); el.innerHTML = list.map((c, i) => `<i data-i="${i}" style="background:${hex(c)}"></i>`).join(''); el.onclick = e => { const i = e.target.dataset.i; if (i == null) return; this.look[key] = +i; this.changed(); }; };
    const chips = (id, list, key) => { const el = $(id); el.innerHTML = list.map((c, i) => `<span data-i="${i}">${c}</span>`).join(''); el.onclick = e => { const i = e.target.dataset.i; if (i == null) return; this.look[key] = +i; this.changed(); }; };
    chips('cBodyType', ['Type A', 'Type B'], 'body');
    swatches('cSkin', L.skin, 'skin'); chips('cHair', L.hair, 'hair'); swatches('cHairCol', L.hairCol, 'hairCol');
    chips('cTop', L.top, 'top'); swatches('cTopCol', L.cloth, 'topCol'); chips('cBottom', L.bottom, 'bottom'); swatches('cBotCol', L.cloth, 'botCol'); swatches('cShoes', L.shoes, 'shoes');
    $('cHeight').oninput = e => { this.look.height = +e.target.value; this.changed(); };
    $('cBuild').oninput = e => { this.look.build = +e.target.value; this.changed(); };
    $('cRandom').onclick = () => { this.look = CITY.randomLook(); this.changed(); };
    $('cGo').onclick = () => this.go();
    $('cCancel').onclick = () => this.closeCreator();
    $('cName').addEventListener('keydown', e => { if (e.key === 'Enter') this.go(); });
    this.mark();
    // pause menu
    const set = store.get('settings', { shadows: true, sens: 0.0024, invert: false });
    $('mShadows').checked = set.shadows; $('mSens').value = set.sens; $('mInvert').checked = set.invert;
    Cam.sens = set.sens; Cam.invert = set.invert; if (!set.shadows) GFX.setShadows(false);
    const saveSet = () => store.set('settings', { shadows: $('mShadows').checked, sens: +$('mSens').value, invert: $('mInvert').checked });
    $('mShadows').onchange = e => { GFX.setShadows(e.target.checked); saveSet(); };
    $('mSens').oninput = e => { Cam.sens = +e.target.value; saveSet(); };
    $('mInvert').onchange = e => { Cam.invert = e.target.checked; saveSet(); };
    $('mResume').onclick = () => this.resume();
    $('mLook').onclick = () => { this.menu(false); this.openCreator(true); };
    $('mLeave').onclick = () => { if (window.cityShell) window.cityShell.leave(); else location.reload(); };
    // chat
    $('chatIn').addEventListener('keydown', e => {
      if (e.key === 'Enter') { const t = e.target.value.trim(); if (t) Net.send({ t: 'chat', text: t }); this.chatClose(); }
      else if (e.key === 'Escape') this.chatClose();
      e.stopPropagation();
    });
  },
  mark() {
    const l = this.look, on = (id, i) => { const el = $(id); for (const c of el.children) c.classList.toggle('on', +c.dataset.i === i); };
    on('cBodyType', l.body); on('cSkin', l.skin); on('cHair', l.hair); on('cHairCol', l.hairCol); on('cTop', l.top); on('cTopCol', l.topCol); on('cBottom', l.bottom); on('cBotCol', l.botCol); on('cShoes', l.shoes);
    $('cHeight').value = l.height; $('cBuild').value = l.build;
  },
  changed() { this.look = CITY.cleanLook(this.look); this.mark(); Game.preview(this.look); },
  status(t, err) { $('cStatus').textContent = t || ''; $('cStatus').classList.toggle('err', !!err); },
  go() {
    const name = CITY.cleanName($('cName').value);
    if (this.editing) { Net.send({ t: 'look', look: this.look }); store.set('profile', Object.assign(store.get('profile', {}), { look: this.look })); this.closeCreator(); return; }
    if (name.length < 2) { this.status('Pick a name of at least 2 letters.', true); $('cName').focus(); return; }
    let srv = $('cServer').value.trim();
    if (!/^wss?:\/\//.test(srv)) srv = 'ws://' + srv;
    if (!/:\d+\/?$/.test(srv)) srv = srv.replace(/\/$/, '') + ':7778';
    store.set('profile', { name, look: this.look, server: srv });
    $('cGo').disabled = true; this.status('Connecting…');
    Game.join(srv, name, this.look);
  },
  failed(reason) { $('cGo').disabled = false; this.status(reason, true); },
  openCreator(edit) {
    this.editing = !!edit;
    $('creator').classList.remove('hide'); $('hud').classList.add('hide');
    $('cGo').textContent = edit ? 'Save my look' : 'Enter the city'; $('cGo').disabled = false;
    $('cCancel').classList.toggle('hide', !edit); $('cName').disabled = !!edit; $('srvRow').classList.toggle('hide', !!edit || !!new URLSearchParams(location.search).get('server'));
    this.status(''); Input.unlock(); Game.mode = edit ? 'edit' : 'creator'; this.mark(); Game.preview(this.look);
  },
  closeCreator() { $('creator').classList.add('hide'); $('hud').classList.remove('hide'); Game.mode = 'play'; Game.preview(null); if (Game.me) Game.me.setLook(Game.myLook); this.hint(); },
  playing() { $('creator').classList.add('hide'); $('hud').classList.remove('hide'); this.hint(); },
  hint() { $('clickHint').classList.toggle('hide', Input.locked); },
  menuOpen: false,
  menu(on) { this.menuOpen = on; this.menuAt = performance.now(); $('menu').classList.toggle('hide', !on); if (on) Input.unlock(); },
  resume() { this.menu(false); Input.lock(); },
  chatOpen() { $('chatIn').classList.remove('hide'); $('chatIn').focus(); Input.down.clear(); },
  chatClose() { const c = $('chatIn'); c.value = ''; c.blur(); c.classList.add('hide'); },
  say(html, sys) {
    const d = document.createElement('div'); d.innerHTML = html; if (sys) d.className = 'sys';
    const log = $('log'); log.appendChild(d); while (log.children.length > 8) log.firstChild.remove();
    setTimeout(() => { d.style.opacity = '0'; setTimeout(() => d.remove(), 1000); }, 12000);
  },
  esc: s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  hudTick(view) {
    $('whereT').textContent = whereAm(view.x, view.z);
    $('net').textContent = `${Net.others.size + 1} in the city · ${Net.rtt | 0} ms`;
  }
};
