
/* ================= LEVELS: XP bar, character sheet, attribute points and card drafts ================= */
const Level = {
  p: null, open: false,
  onProg(m) {
    const was = this.p; this.p = m; this.bar();
    if (this.open) this.render(); Galaxy.onProg(); if (typeof Abil !== 'undefined') Abil.render(true); if (typeof Lane !== 'undefined') Lane.ui();
  },
  bar() {
    const p = this.p, el = $('xpwrap'); if (!p) return; el.classList.remove('hidden');
    $('xplv').textContent = 'LV ' + p.lvl; $('xpfill').style.width = (p.max ? 100 : Math.min(100, p.xp / p.need * 100)) + '%';
    el.title = p.max ? 'Max level' : `${p.xp} / ${p.need} XP to level ${p.lvl + 1}`;
    const todo = (p.pts || 0) + (p.draws || 0) + (p.spts || 0); const b = $('xpbadge'); b.classList.toggle('hidden', !todo); b.innerHTML = `<kbd>K</kbd> ${p.pts ? p.pts + ' point' + (p.pts > 1 ? 's' : '') : ''}${p.pts && p.draws ? ' · ' : ''}${p.draws ? p.draws + ' card' + (p.draws > 1 ? 's' : '') : ''}`;
  },
  toggle(on) { this.open = on === undefined ? !this.open : on; $('charPanel').classList.toggle('hidden', !this.open); if (this.open) { Input.lDown = Input.rDown = false; this.render(); } },
  render() {
    const p = this.p; if (!p) return; const A = SH.ATTRS, cls = p.cls && SH.CLASSES[p.cls];
    const RC = SH.RACES[p.race] || SH.RACES.human;
    $('chHead').innerHTML = `<b>Level ${p.lvl}</b> ${RC.name}${cls ? ' ' + cls.name : ''} <span class="dim">${p.max ? 'max level' : `${p.xp} / ${p.need} XP`}</span>`;
    let h = `<div class="chsec">ATTRIBUTES ${p.pts ? `<span class="pts">${p.pts} point${p.pts > 1 ? 's' : ''} to spend</span>` : ''}</div>`;
    let GE = 0; { const y = Net.you, X = (y && y.eqx) || {}; for (const sl in X) { const en = X[sl] && X[sl].en; if (en && y.equip[sl] && (en.k === 'might' || en.k === 'balanced')) GE += en.t >= 5 ? 3 : en.t >= 3 ? 2 : 1; } }   // enchanted gear worn or held that adds to every attribute (of Might, Balanced)
    const GA = SH.starAttrs(p); for (const k in A) { const g = GA[k] || 0, v = p.attrs[k] + g + GE, d = v - SH.BASE_ATTR; h += `<div class="attr" title="${escH(A[k].desc)}"><span class="an">${A[k].short}</span><span class="av"${g || GE ? ` title="${p.attrs[k]} from levels and race${g ? `, +${g} from galaxy stars` : ''}${GE ? `, +${GE} from enchanted gear` : ''}"` : ''}>${v}${g ? `<i class="gx">+${g}✦</i>` : ''}${GE ? `<i class="gx" style="color:#7ad07a">+${GE}⚒</i>` : ''}</span>${p.pts ? `<button class="mini plus" data-attr="${k}">+</button>` : '<span class="plus"></span>'}<span class="ad">${escH(SH.describeMods(Object.fromEntries(Object.entries(A[k].per).map(([q, x]) => [q, x]))))} per point</span></div>`; }
    h += `<div class="chsec">GALAXY</div><div class="drawrow"><button id="chGalaxy">✦ Open the galaxy (J)</button><span class="dim">${p.spts || 0} star point${p.spts === 1 ? '' : 's'} · ${(p.stars || []).length} stars</span></div>`;
    h += `<div class="chsec">ABILITIES</div><div class="bon" style="color:#e8e0cc">${SH.abilSlots(p).map((a, i) => a ? `<kbd>${'ZXTYU'[i]}</kbd> <b>${escH(SH.ABIL[a].name)}</b> <span class="dim">${escH(SH.ABIL[a].desc)} (${SH.ABIL[a].cd} s)</span>` : (i === 0 ? '<kbd>Z</kbd> <span class="dim">Choose a class to unlock: Second Wind, Vanish or Teleport.</span>' : '')).filter(Boolean).join('<br>')}</div>`;
    h += `<div class="chsec">YOUR BONUSES</div><div class="bon">${escH(SH.describeMods(p.mods)) || '<span class="dim">None yet</span>'}</div>`;
    const owned = {}; for (const id of p.cards) owned[id] = (owned[id] || 0) + 1;
    h += `<div class="chsec">CARDS</div><div class="owned">${Object.keys(owned).length ? Object.entries(owned).map(([id, n]) => `<span class="oc" title="${escH(SH.CARDS[id].desc)}">${escH(SH.CARDS[id].name)}${n > 1 ? ' ×' + n : ''}</span>`).join('') : '<span class="dim">No cards yet. You draw one each level.</span>'}</div>`;
    $('chLeft').innerHTML = h;
    // the draft
    let d = ''; const hand = p.hand;
    if (hand) {
      const up = new Map(hand.up); const flipsLeft = hand.cls ? 0 : SH.XPL.flips - hand.up.length;
      d += `<div class="chsec">${hand.cls ? 'CHOOSE YOUR CLASS' : flipsLeft ? `TURN OVER ${flipsLeft} MORE CARD${flipsLeft > 1 ? 'S' : ''}` : 'CHOOSE ONE CARD'}</div><div class="hand">`;
      for (let i = 0; i < hand.n; i++) { const id = up.get(i);
        if (!id) { d += `<div class="dcard back ${flipsLeft ? 'can' : ''}" data-flip="${i}"><div class="sig">✦</div><div class="cb">${flipsLeft ? 'Turn over' : ''}</div></div>`; continue; }
        const C = hand.cls ? SH.CLASSES[id] : SH.CARDS[id]; const n = hand.cls ? 0 : p.cards.filter(x => x === id).length;
        d += `<div class="dcard face ${hand.cls ? 'cls cls-' + id : 'deck-' + C.deck}"><div class="ct">${escH(C.name)}</div><div class="cd">${escH(hand.cls ? C.desc + ' Class bonus: ' + SH.describeMods(C.mods) + '.' : C.desc)}</div>${n ? `<div class="have">You have ${n}</div>` : ''}<button class="mini" data-pick="${i}" ${!hand.cls && flipsLeft ? 'disabled' : ''}>Choose</button></div>`; }
      d += '</div>';
    } else if (p.draws > 0) d += `<div class="chsec">CARD DRAW</div><div class="drawrow"><button id="chDraw">${p.cls ? `Draw ${SH.XPL.handSize} cards` : 'Choose a class'}</button><span class="dim">${p.draws} draw${p.draws > 1 ? 's' : ''} waiting${p.cls ? ` · turn over ${SH.XPL.flips}, keep 1` : ''}</span></div>`;
    else d += `<div class="chsec">CARD DRAW</div><div class="dim" style="padding:6px 0">${p.cls ? `You draw from the ${SH.CLASSES[p.cls].name.toLowerCase()} deck each time you level up.` : 'At level 2 you choose a class: Fighter, Ranger or Mage.'}</div>`;
    $('chRight').innerHTML = d;
  },
  init() {
    $('charPanel').addEventListener('click', e => {
      const t = e.target; if (t.id === 'chClose') return this.toggle(false);
      if (t.dataset.attr) return send({ t: 'lvl', op: 'attr', a: t.dataset.attr });
      if (t.id === 'chDraw') return send({ t: 'lvl', op: 'draw' }); if (t.id === 'chGalaxy') { this.toggle(false); return Galaxy.toggle(true); }
      if (t.dataset.pick != null) return send({ t: 'lvl', op: 'pick', i: +t.dataset.pick });
      const f = t.closest('[data-flip]'); if (f && f.classList.contains('can')) { f.classList.add('flipping'); send({ t: 'lvl', op: 'flip', i: +f.dataset.flip }); }
    });
  }
};
Level.init();

/* ================= ABILITIES: Z = class, X / T = race ================= */
const ABIL_ICON = { triple: '⫸', smite: '✠', heal_circle: '✚', rally: '⚑', fey_step: '✦', stubborn: '⛰', dirty_trick: '✲', snack: '🍞', boulder: '●', rear: '♞', tail_whip: '↺', tongue: '〰', cave_rage: '☄', bone_chill: '❄', second_wind: '❤', vanish: '◌', blink: '✧', resolve: '⛨', elf_focus: '➶', stoneskin: '⬢', orc_str: '✊', orc_tough: '⛊', scurry: '»', lucky: '☘', slam: '✺', charge: '⇶', shed: '♲', leap: '⤴', stench: '☁', deathsdoor: '☠', bite: '⩔', consume: '♨', wolf: '☾', howl: '◖' };
const Abil = {
  slots: [null, null, null, null, null], at: 0, night: false,
  onYou(m) { this.blood = m.blood || 0; this.slots = m.ab || [null, null, null, null, null]; this.at = performance.now() / 1000; this.night = !!m.night; this.render(true); },
  use(i) { if (!Net.you || Net.you.dead || G.invOpen) return; send({ t: 'abil', slot: i }); },
  render(full) {
    const bar = $('abilbar'); if (!Net.you) return; if (typeof Lane !== 'undefined' && Lane.side) { bar.classList.add('hidden'); return; }   /* in the lane the match draws its own bar */ bar.classList.remove('hidden'); const keys = ['ab1', 'ab2', 'ab3', 'ab4', 'ab5'].map(k => Keys.label(k)), ORD = [2, 5, 6, 3, 4], el = performance.now() / 1000 - this.at, p = Level.p, open = p ? SH.starState({ lvl: p.lvl, race: p.race, stars: p.stars || [], sfree: p.sfree || 0 }).slots : 1, cls = p && (p.stars || []).filter(id => SH.GALAXY.stars[id] && SH.GALAXY.stars[id].kind === 'class').map(id => SH.GALAXY.stars[id]);
    if (full || bar.children.length !== 6 || bar.dataset.kv !== String(Keys.ver)) (bar.dataset.kv = String(Keys.ver)), bar.innerHTML = `<div class="ab clsb" style="order:1;${cls && cls.length ? 'border-color:' + SH.GALAXY.col[cls[0].arm] : ''}" title="${cls && cls.length ? escH(cls.map(c => c.name).join(' / ')) + ': your class. Open the galaxy (J) to grow it.' : 'No class yet: open the galaxy (J) and take a class star.'}"><span><span style="font-size:18px">${cls && cls.length ? Galaxy.ARM_ICO[cls[0].arm] : '?'}</span><br>${cls && cls.length ? escH(cls[0].name) : 'Class'}</span></div>` + this.slots.map((s, i) => { const lock = (i === 3 && open < 2) || (i === 4 && open < 3); if (!s) return `<div class="ab empty" style="order:${ORD[i]};${lock ? 'display:none' : ''}" title="${i === 0 || i > 2 ? 'Empty skill slot: open the galaxy (J), take a skill star and put it here' : 'No ability'}"><kbd>${keys[i]}</kbd></div>`; const A = SH.ABIL[s[0]]; return `<div class="ab" data-i="${i}" style="order:${ORD[i]}" title="${escH(A.name + ': ' + A.desc + ' Cooldown ' + A.cd + ' s.')}"><kbd>${keys[i]}</kbd><span><span style="font-size:17px">${ABIL_ICON[s[0]] || A.ico || '•'}</span><br>${escH(A.name)}</span><div class="cdv"></div><span class="cdt"></span>${s[0] === 'consume' && this.blood ? `<span style="position:absolute;right:2px;top:1px;font:700 10px system-ui;color:#ff6a5a">×${this.blood}</span>` : ''}</div>`; }).join('');
    this.slots.forEach((s, i) => { if (!s) return; const d = bar.children[i + 1]; const A = SH.ABIL[s[0]], left = Math.max(0, s[1] - el); d.classList.toggle('night', !!A.night && !this.night); const cv = d.querySelector('.cdv'); cv.style.height = (left > 0 ? left / A.cd * 100 : 0) + '%'; cv.style.top = 'auto'; d.querySelector('.cdt').textContent = left > 0 ? Math.ceil(left) : ''; });
  },
  fx(e) {
    const t = Net.chars.get(e.id); const p = t ? t.c.pos.clone() : new V3(e.x || 0, 0, e.z || 0); p.y = GH(p.x, p.z) + 0.1; const me = e.id === Net.myId;
    switch (e.a) {
      case 'phase': if (t) { const ms = []; const fade = o => { if (o.isMesh && o.material && !o.material.isArray) { ms.push([o, o.material]); o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.18; o.material.depthWrite = false; } }; for (const k in t.c.segs) t.c.segs[k].traverse(fade); for (const w of [t.c.weaponObj, t.c.offObj]) if (w) w.traverse(fade); setTimeout(() => { for (const [o, m0] of ms) o.material = m0; }, (e.t || 2.5) * 1000); for (let i = 0; i < 25; i++) FXS.spawn(p.clone().setY(p.y + rand(0.5, 2.4)), rand(-1, 1), rand(0, 1), rand(-1, 1), 0xcfe4ff, rand(0.4, 0.8)); SFX.tone({ f: 900, f2: 300, dur: 0.6, v: 0.18, type: 'sine', pos: p }); } break;
      case 'drainup': { const r = e.r || 6; for (let i = 0; i < 60; i++) { const a = i / 60 * 6.28; FXS.spawn(new V3(e.x + Math.cos(a) * r, GH(e.x, e.z) + 0.2, e.z + Math.sin(a) * r), 0, rand(0.3, 0.8), 0, 0xa01818, rand(0.6, 1.0)); } SFX.tone({ f: 140, f2: 90, dur: 1.1, v: 0.3, type: 'sawtooth', pos: p }); break; }
      case 'drain': { const r = e.r || 6; for (const o of Net.chars.values()) { if (o === t || !o.c.alive) continue; const q = o.c.pos; if (Math.hypot(q.x - e.x, q.z - e.z) > r) continue; for (let i = 0; i < 12; i++) { const s0 = new V3(q.x, GH(q.x, q.z) + rand(0.6, 1.6), q.z); FXS.spawn(s0, (e.x - q.x) * rand(1.2, 1.8), rand(0.3, 1), (e.z - q.z) * rand(1.2, 1.8), 0xc01818, rand(0.4, 0.7)); } } break; }
      case 'split': for (let i = 0; i < 40; i++) FXB.spawn(p.clone().setY(p.y + 1.2), rand(-3, 3), rand(1, 4), rand(-3, 3), 0x8aa040, rand(0.5, 1), 1); G.shake = Math.max(G.shake, 0.3); break;
      case 'sk': { const A = SH.ABIL[e.s] || {}, col = A.fire ? 0xff7a30 : A.mana ? 0x8ab8ff : e.fx === 'buff' ? 0xffe08a : 0xf0e6d0, q = new V3(e.x, GH(e.x, e.z) + 0.15, e.z);
        if (e.fx === 'nova') { for (let i = 0; i < 70; i++) { const a = i / 70 * 6.28; FXS.spawn(q.clone().setY(q.y + 0.4), Math.cos(a) * e.r * 2.6, rand(0.2, 1.2), Math.sin(a) * e.r * 2.6, col, rand(0.4, 0.8)); } SFX.whoosh(q); if (me) G.shake = Math.max(G.shake, 0.15); }
        else if (e.fx === 'cone') { const f = new V3(Math.sin(e.yaw), 0, Math.cos(e.yaw)); for (let i = 0; i < 50; i++) { const a = e.yaw + rand(-0.8, 0.8), sp = rand(4, 9) * e.r / 3; FXS.spawn(q.clone().setY(q.y + 0.9).addScaledVector(f, 0.6), Math.sin(a) * sp, rand(-0.2, 0.8), Math.cos(a) * sp, col, rand(0.3, 0.6)); } SFX.whoosh(q); }
        else if (e.fx === 'strike') { for (let i = 0; i < 14; i++) FXS.spawn(q.clone().setY(q.y + 1.1), rand(-2, 2), rand(0, 2), rand(-2, 2), 0xfff2c8, rand(0.2, 0.4)); }
        else if (e.fx === 'buff') { for (let i = 0; i < 34; i++) FXS.spawn(p.clone().add(new V3(rand(-0.5, 0.5), rand(0.2, 1.8), rand(-0.5, 0.5))), 0, rand(0.6, 1.4), 0, col, rand(0.6, 1.1)); if (e.r > 1) for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28; FXS.spawn(q.clone().setY(q.y + 0.2), Math.cos(a) * e.r, 0.3, Math.sin(a) * e.r, col, 0.7); } SFX.tone({ f: 392, f2: 784, dur: 0.45, v: 0.18, type: 'triangle', pos: p }); }
        break; }
      case 'second_wind': case 'shed': case 'resolve': for (let i = 0; i < 30; i++) FXS.spawn(p.clone().add(new V3(rand(-0.4, 0.4), rand(0.2, 1.6), rand(-0.4, 0.4))), 0, rand(0.6, 1.6), 0, e.a === 'resolve' ? 0xf3d998 : 0x8ae07a, rand(0.6, 1.1)); SFX.tone({ f: 330, f2: 660, dur: 0.5, v: 0.2, type: 'triangle', pos: p }); break;
      case 'vanish': Smoke.plume(p.clone().setY(p.y + 0.8), new V3(0, 0.3, 0), 0.6, 10); SFX.whoosh(p); break;
      case 'unhide': for (let i = 0; i < 14; i++) FXS.spawn(p.clone().setY(p.y + 1), rand(-1, 1), rand(0, 1), rand(-1, 1), 0xd8d4cc, 0.5); break;
      case 'blinkout': { const q = new V3(e.x, GH(e.x, e.z) + 1, e.z); for (let i = 0; i < 30; i++) FXS.spawn(q, rand(-1.5, 1.5), rand(-1, 2), rand(-1.5, 1.5), 0x9ab8ff, rand(0.3, 0.7)); SFX.zap(q); break; }
      case 'blink': for (let i = 0; i < 30; i++) FXS.spawn(p.clone().setY(p.y + 1), rand(-1.5, 1.5), rand(-1, 2), rand(-1.5, 1.5), 0x9ab8ff, rand(0.3, 0.7)); break;
      case 'slam': { const q = new V3(e.x, GH(e.x, e.z) + 0.1, e.z); SFX.boom(q); G.shake = Math.max(G.shake, me ? 0.4 : 0.2); for (let i = 0; i < 60; i++) { const a = i / 60 * 6.28; FXS.spawn(q, Math.cos(a) * e.r * 2.2, rand(0.5, 1.5), Math.sin(a) * e.r * 2.2, pick([0x6a5a40, 0x8a7a5a, 0x4a3a28]), rand(0.5, 0.9), 4); } Decals.add && Decals.add(e.x, e.z, e.r * 0.5, 0x2a2218, 0.006); break; }
      case 'stench': { const q = new V3(e.x, GH(e.x, e.z) + 0.6, e.z); for (let i = 0; i < 26; i++) { const pq = q.clone().add(new V3(rand(-2.5, 2.5), rand(0, 1.2), rand(-2.5, 2.5))); Smoke.puff(pq, rand(-0.3, 0.3), rand(0.1, 0.4), rand(-0.3, 0.3), rand(1.2, 2.2), rand(2.5, 4), 0.55); } SFX.noise({ dur: 1.2, f: 180, f2: 90, q: 0.8, v: 0.4, pos: q, a: 0.2 }); break; }
      case 'howl': case 'wolf': SFX.tone({ f: 260, f2: 520, dur: 0.6, v: 0.3, type: 'sawtooth', pos: p, a: 0.15 }); setTimeout(() => SFX.tone({ f: 520, f2: 300, dur: 1.4, v: 0.25, type: 'sawtooth', pos: p, a: 0.05 }), 550); if (me) G.shake = Math.max(G.shake, 0.15); break;
      case 'bite': { const v = Net.chars.get(e.t); if (v) { const q = v.c.joints.neck.clone(); SFX.squish(q); Blood.burst(q, new V3(0, 1, 0), 26, 1.6); } break; }
      case 'consume': { if (me) Abil.blood = (Abil.blood || 0); const q = new V3(e.x, GH(e.x, e.z) + 0.3, e.z); SFX.squish(q); Blood.burst(q, new V3(0, 1, 0), 30, 1.2); for (let i = 0; i < 20; i++) FXS.spawn(q, (p.x - q.x) * 2 + rand(-0.3, 0.3), rand(0.5, 1.5), (p.z - q.z) * 2 + rand(-0.3, 0.3), 0xb01818, rand(0.4, 0.7)); break; }
      case 'charge': case 'leap': for (let i = 0; i < 20; i++) FXS.spawn(p, rand(-1.5, 1.5), rand(0.3, 1.5), rand(-1.5, 1.5), pick([0x6a5a40, 0x8a7a5a]), rand(0.4, 0.8), 4); SFX.whoosh(p); break;
      case 'smite': { const q = new V3(e.x, GH(e.x, e.z), e.z); SFX.boom(q); for (let i = 0; i < 50; i++) FXS.spawn(q.clone().add(new V3(rand(-0.3, 0.3), rand(0, 3), rand(-0.3, 0.3))), 0, rand(1, 4), 0, pick([0xfff2c0, 0xffe080, 0xffffff]), rand(0.4, 0.9)); flashLight.position.copy(q).setY(q.y + 2); flashLight.intensity = 5; flashLight.color.set(0xfff0b0); break; }
      case 'heal_circle': { const q = new V3(e.x, GH(e.x, e.z) + 0.05, e.z); const ring = new THREE.Mesh(new THREE.RingGeometry(e.r - 0.18, e.r, 48), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.copy(q); scene.add(ring);
        const fill = new THREE.Mesh(new THREE.CircleGeometry(e.r, 40), new THREE.MeshBasicMaterial({ color: 0xa8ff90, transparent: true, opacity: 0.16, depthWrite: false })); fill.rotation.x = -Math.PI / 2; fill.position.copy(q); scene.add(fill); SFX.tone({ f: 523, f2: 784, dur: 0.8, v: 0.2, type: 'sine', pos: q });
        const t0 = performance.now(), iv = setInterval(() => { const k = (performance.now() - t0) / 1000; for (let i = 0; i < 3; i++) { const a = rand(0, 6.28), rr = rand(0, e.r); FXS.spawn(new V3(e.x + Math.cos(a) * rr, GH(e.x, e.z) + 0.1, e.z + Math.sin(a) * rr), 0, rand(0.8, 1.6), 0, pick([0xb8ff9a, 0xffef9a]), 0.9); } if (k > e.dur) { clearInterval(iv); scene.remove(ring); scene.remove(fill); } }, 100); break; }
      case 'dirty_trick': { const q = new V3(e.x, GH(e.x, e.z) + 1.2, e.z), fx = Math.sin(e.yaw), fz = Math.cos(e.yaw); for (let i = 0; i < 40; i++) FXS.spawn(q, fx * rand(3, 8) + rand(-2, 2), rand(-0.5, 1), fz * rand(3, 8) + rand(-2, 2), pick([0x8a7a5a, 0xb8a888, 0x6a5a40]), rand(0.4, 0.8), 6); SFX.whoosh(q); break; }
      case 'boulder': SFX.whoosh(p); G.shake = Math.max(G.shake, me ? 0.15 : 0.05); break;
      case 'rear': { SFX.boom(p); G.shake = Math.max(G.shake, me ? 0.25 : 0.1); for (let i = 0; i < 30; i++) FXS.spawn(p, rand(-2, 2), rand(0.5, 2), rand(-2, 2), pick([0x6a5a40, 0x8a7a5a]), rand(0.4, 0.9), 5); break; }
      case 'tail_whip': { const q = new V3(e.x, GH(e.x, e.z) + 0.3, e.z); SFX.whoosh(q); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28; FXS.spawn(q, Math.cos(a) * 5, rand(0.2, 1), Math.sin(a) * 5, pick([0x6a5a40, 0x8a7a5a]), 0.5, 4); } break; }
      case 'tongue': { const v = Net.chars.get(e.t), q = new V3(e.x, e.y !== undefined ? e.y : GH(e.x, e.z) + 1.2, e.z), from = p.clone().setY(p.y + 1.3); const g = new THREE.BufferGeometry().setFromPoints([from, q]); const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xd05a6a })); scene.add(ln); setTimeout(() => scene.remove(ln), 220); SFX.squish(q); break; }
      case 'bone_chill': { const q = new V3(e.x, GH(e.x, e.z) + 0.3, e.z); SFX.frost(q); for (let i = 0; i < 70; i++) { const a = rand(0, 6.28); FXS.spawn(q, Math.cos(a) * rand(2, e.r * 2), rand(0, 1.5), Math.sin(a) * rand(2, e.r * 2), pick([0xc8f0ff, 0x9ad8ff, 0xffffff]), rand(0.5, 1), 1); } break; }
      case 'rally': SFX.tone({ f: 392, f2: 587, dur: 0.5, v: 0.25, type: 'square', pos: p }); for (let i = 0; i < 30; i++) FXS.spawn(p.clone().setY(p.y + 1.5), rand(-2, 2), rand(1, 3), rand(-2, 2), 0xf3d998, rand(0.5, 1)); break;
      case 'wail': { const q = new V3(e.x, GH(e.x, e.z) + 1.4, e.z); SFX.tone({ f: 620, f2: 380, dur: 1.4, v: 0.25, type: 'sine', pos: q, a: 0.3 }); SFX.tone({ f: 640, f2: 410, dur: 1.3, v: 0.15, type: 'triangle', pos: q, a: 0.25 }); for (let i = 0; i < 40; i++) { const a = rand(0, 6.28); FXS.spawn(q, Math.cos(a) * 6, rand(-0.5, 0.5), Math.sin(a) * 6, 0xc8dcff, 0.6); } break; }
      case 'portal': { SFX.zap(p); for (let i = 0; i < 40; i++) FXS.spawn(p.clone().setY(p.y + 1), rand(-1.5, 1.5), rand(-1, 2), rand(-1.5, 1.5), 0xb08aff, rand(0.4, 0.8)); break; }
      case 'snack': case 'stubborn': case 'cave_rage': case 'triple': case 'fey_step':
      default: for (let i = 0; i < 16; i++) FXS.spawn(p.clone().setY(p.y + 1), rand(-1, 1), rand(0, 1.5), rand(-1, 1), 0xf3d998, rand(0.4, 0.8));
    }
  }
};
setInterval(() => { if (Net.you) Abil.render(false); }, 200);

/* ================= AIM: right mouse with a drawn bow or loaded crossbow/gun shows where the shot will go ================= */
const Aim = {
  hover: null, pt: new V3(), tmp: new V3(), on: false, line: null, mark: null, dir: new V3(),
  init() {
    const n = 360; this.buf = new Float32Array(n * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.buf, 3));
    this.line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xd0d0d0, transparent: true, opacity: 0.75, depthWrite: false })); this.line.frustumCulled = false; this.line.renderOrder = 6; this.line.visible = false; scene.add(this.line);
    this.mark = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf3d998, transparent: true, opacity: 0.85, depthWrite: false })); this.mark.visible = false; this.mark.renderOrder = 6; scene.add(this.mark);
  },
  update() {
    if (!this.line) this.init(); const c = me(), y = Net.you; this.on = false; if (c) c.launchDir = null;
    const w = y && SH.WEAPONS[y.equip.main]; const kind = w && w.ranged;
    const ready = c && y && !y.dead && c.state === 'active' && Net.armed !== false && (kind === 'bow' ? c.drawing : (kind === 'xbow' || kind === 'gun') && c.loaded);
    if (!ready || !Input.rDown || G.invOpen || G.uiFocus || Build.type || Net.swim) { this.line.visible = this.mark.visible = false; return; }
    this.on = true; const type = kind === 'bow' ? 'arrow' : kind === 'xbow' ? 'bolt' : 'ball', g = kind === 'gun' ? 2.5 : 9.8;
    const T = c.aim, yaw = Math.atan2(T.x - c.pos.x, T.z - c.pos.z), fx = Math.sin(yaw), fz = Math.cos(yaw);
    const o = new V3(c.pos.x + fx * 0.45, (Net.localY || 0) + (type === 'ball' ? 1.3 : 1.35) * SH.raceH(c.race, c.wolf), c.pos.z + fz * 0.45);
    const tgt = T.clone(); if (this.hover) { const hc = this.hover.c; tgt.x = hc.pos.x; tgt.z = hc.pos.z; }
    const v = kind === 'bow' ? w.vel * (0.35 + 0.65 * clamp(c.drawAmt || 0, 0, 1)) : w.vel;
    // same aiming maths as the server
    const dx = tgt.x - o.x, dz = tgt.z - o.z, dy = tgt.y - o.y, d = Math.hypot(dx, dz) || 0.01, v2 = v * v, disc = v2 * v2 - g * (g * d * d + 2 * dy * v2), far = disc < 0;
    const th = far ? Math.PI / 4 : Math.atan((v2 - Math.sqrt(disc)) / (g * d)); this.dir.set(dx / d * Math.cos(th), Math.sin(th), dz / d * Math.cos(th)); c.launchDir = this.dir;
    const p = o.clone(), vel = this.dir.clone().multiplyScalar(v); let n = 0, hit = false; const B = this.buf;
    for (let i = 0; i < 359; i++) {
      B[n * 3] = p.x; B[n * 3 + 1] = p.y; B[n * 3 + 2] = p.z; n++; const st = 1 / 90; vel.y -= g * st; p.addScaledVector(vel, st);
      if (!far && Math.hypot(p.x - o.x, p.z - o.z) >= d) { B[n * 3] = tgt.x; B[n * 3 + 1] = tgt.y; B[n * 3 + 2] = tgt.z; n++; hit = true; break; }
      if (p.y < GH(p.x, p.z)) { B[n * 3] = p.x; B[n * 3 + 1] = GH(p.x, p.z); B[n * 3 + 2] = p.z; n++; break; }
    }
    this.n = n; this.line.geometry.setDrawRange(0, n); this.line.geometry.attributes.position.needsUpdate = true; this.line.visible = true;
    this.line.material.color.set(far ? 0xc08070 : this.hover ? 0xf3d998 : 0xd0d0d0);
    this.mark.visible = hit || n > 1; this.mark.position.set(B[(n - 1) * 3], B[(n - 1) * 3 + 1], B[(n - 1) * 3 + 2]); this.mark.material.color.set(this.hover ? 0xffd060 : 0xd0d0d0);
  }
};

/* ================= CHARACTER SELECT: five slots ================= */
const CharSel = {
  list: [], auto: null, pendingPlay: null,
  show(m) {
    this.list = m.list; $('connect').classList.add('hidden'); $('death').classList.add('hidden'); $('charsel').classList.remove('hidden'); Net.connected = false; Net.you = null; G.player = null;
    $('hotbar').classList.add('hidden'); $('abilbar').classList.add('hidden'); $('xpwrap').classList.add('hidden'); Level.toggle(false);
    $('csErr').textContent = m.err || ''; $('csTag').textContent = `Pick a character or make a new one (${m.list.length}/${m.max} slots). Each character keeps its own race, level, class, cards and gear.`;
    const play = this.pendingPlay && m.list.find(c => c.name.toLowerCase() === this.pendingPlay.toLowerCase()); this.pendingPlay = null;
    if (play && !m.err) return send({ t: 'play', name: play.name });
    if (UI.autoName) { const a = UI.autoName; UI.autoName = null; const c = m.list.find(x => x.name.toLowerCase() === a.toLowerCase()); if (c) return send({ t: 'play', name: c.name }); if (!c) { $('cName').value = a; return $('csCreate').click(); } }
    this.showNew(!m.list.length && !m.err ? true : $('csNew').classList.contains('hidden') ? false : !!m.err);
    this.render(m);
  },
  showNew(on) { $('csNew').classList.toggle('hidden', !on); $('csSlots').classList.toggle('hidden', on); if (on) setTimeout(() => $('cName').focus(), 50); },
  render(m) {
    let h = '';
    for (let i = 0; i < m.max; i++) { const c = m.list[i];
      if (!c) { h += `<div class="cslot empty" data-act="new">+ New character</div>`; continue; }
      const R = SH.RACES[c.race] || SH.RACES.human, skin = (c.app && c.app.skin) || 0xd9a07a, cls = c.cls ? SH.CLASSES[c.cls].name : 'No class yet';
      h += `<div class="cslot"><div style="display:flex;gap:8px;align-items:center"><span class="face" style="background:#${skin.toString(16).padStart(6, '0')}"></span><div><div class="nm">${escH(c.name)}</div><div class="sub">Level ${c.lvl} ${escH(R.name)} · ${escH(cls)}</div></div></div>
        <div class="st">${c.online ? 'In the world right now.' : ''}</div><div class="btn" data-act="play" data-name="${escH(c.name)}">PLAY</div><div class="del" data-act="delchar" data-name="${escH(c.name)}">Delete</div></div>`; }
    $('csSlots').innerHTML = h;
  }
};
