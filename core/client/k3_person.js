'use strict';
/* ================= CORE: people =================
   A low-poly person built from a look (skin, hair, clothes, height, build) with a walk / run / jump cycle.
   Each limb is its own small mesh on a joint, so the whole body bends from a handful of angles. */
const PERSON_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
const PERSON_SCALE = 0.9; // people are built about 1.95 m tall; this brings an average one to about 1.75 m, in proportion with cars and doors

class Person {
  constructor(look, opts = {}) {
    this.root = new THREE.Group();
    this.phase = Math.random() * 6; this.blend = { run: 0, air: 0, idle: 1 };
    this.yaw = 0; this.speed = 0; this.t = Math.random() * 10;
    this.label = null; this.lod = !!opts.lod; this.isFar = false;
    this.pose = { guard: 0, down: 0, seat: 0, punch: 0, side: 0, flinch: 0, phone: 0, serve: 0 };
    this.voiceSeed = opts.seed || opts.name || '';
    this.ik = !!opts.ik; // feet placed by inverse kinematics (players) instead of the walk cycle
    this.setLook(look);
    if (opts.name) this.setName(opts.name);
  }
  dispose() {
    this.root.traverse(o => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); if (o.material && o.material.map && o.material.map.dispose) { o.material.map.dispose(); o.material.dispose(); } });
    if (this.ragRoot && this.ragRoot.parent) this.ragRoot.parent.remove(this.ragRoot);
    if (this.root.parent) this.root.parent.remove(this.root);
  }
  part(parent, build, x, y, z) {
    const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g);
    if (build) { const mb = new MB(); build(mb); const m = new THREE.Mesh(mb.geometry(), PERSON_MAT); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    return g;
  }
  setLook(look) {
    const L = CITY.LOOK, l = this.look = CITY.cleanLook(look);
    if (typeof Voice !== 'undefined') this.voice = Voice.make(l, this.voiceSeed + JSON.stringify(l)); // their own voice, from their body
    if (this.body) { this.body.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.root.remove(this.body); }
    const skin = L.skin[l.skin], hairC = L.hairCol[l.hairCol], top = L.cloth[l.topCol], bot = L.cloth[l.botCol], shoe = L.shoes[l.shoes];
    const topK = L.top[l.top], botK = L.bottom[l.bottom], hairK = L.hair[l.hair];
    const fem = l.body === 1, w = l.build, sleeve = topK === 'tank top' ? 0 : topK === 't-shirt' ? 1 : 2;
    const legSkin = botK === 'shorts' ? 1 : botK === 'skirt' ? 2 : 0; // shins, or the whole leg below the skirt
    const sh = (fem ? 0.185 : 0.215) * w, hip = (fem ? 0.15 : 0.135) * w;
    const S = this.S = l.height * PERSON_SCALE; const B = this.body = new THREE.Group(); B.scale.setScalar(S); this.root.add(B);
    this.hipX = hip * 0.68; this.feet = null; const hadFace = !!this.faceRig; this.faceRig = null;
    const j = this.j = {};
    const legY = 0.925;
    j.hips = this.part(B, mb => {
      mb.taper(0, -0.1, 0, hip * 2 + 0.07, 0.24 * w, hip * 2 + 0.05, 0.23 * w, 0.2, bot);
      if (botK === 'skirt') mb.taper(0, -0.36, 0, hip * 2 + 0.2, 0.34 * w, hip * 2 + 0.04, 0.2 * w, 0.3, bot);
    }, 0, legY, 0);
    // torso: chest box narrowing to the waist; hoodies get a hood, jackets an open front, shirts a collar
    j.chest = this.part(j.hips, mb => {
      mb.taper(0, 0, 0, hip * 2 + 0.04, 0.23 * w, sh * 2 + 0.08, 0.26 * w, 0.5, top, fem ? 0.0 : 0.01);
      if (fem) mb.taper(0, 0.27, 0.07 * w, sh * 1.6, 0.06, sh * 1.5, 0.1, 0.12, top);
      if (topK === 'jacket') { mb.box(0, 0.04, 0.115 * w, 0.1, 0.44, 0.01, shade(top, 1.5)); mb.box(-0.07, 0.3, 0.12 * w, 0.03, 0.18, 0.02, shade(top, 0.7)); mb.box(0.07, 0.3, 0.12 * w, 0.03, 0.18, 0.02, shade(top, 0.7)); }
      if (topK === 'hoodie') { mb.taper(0, 0.44, -0.08 * w, 0.3, 0.12, 0.26, 0.1, 0.1, shade(top, 0.85)); mb.box(0, 0.08, 0.112 * w, 0.2, 0.12, 0.02, shade(top, 0.85)); }
      if (topK === 'button shirt') { mb.box(0, 0.05, 0.112 * w, 0.015, 0.42, 0.012, shade(top, 0.7)); mb.taper(0, 0.46, 0.02, 0.2, 0.16, 0.16, 0.14, 0.05, shade(top, 1.15)); }
      if (topK === 'tank top') mb.taper(0, 0.42, 0, sh * 2 - 0.1, 0.18 * w, sh * 1.6, 0.16 * w, 0.08, skin);
      // neck and head ride on the chest (one mesh: fewer draw calls with a crowd on screen)
      mb.prism(0, 0.5, 0, 0.065, 0.06, 0.08, 6, skin);
      mb.push().at(0, 0.56, 0).scale(1.14, 1.14, 1.14); this.headMesh(mb, skin, hairC, hairK, fem); mb.pop();
    }, 0, 0.1, 0);
    const arm = side => {
      const s = this.part(j.chest, mb => { mb.ico(0, -0.02, 0, 0.09 * w, sleeve ? top : skin); mb.prism(0, -0.27, 0, 0.066 * w, 0.08 * w, 0.27, 6, sleeve ? top : skin); }, side * (sh + 0.03), 0.44, 0);
      const e = this.part(s, mb => {
        mb.prism(0, -0.25, 0, 0.054, 0.064 * w, 0.25, 6, sleeve === 2 ? top : skin); if (sleeve === 2) mb.prism(0, -0.26, 0, 0.058, 0.058, 0.04, 6, shade(top, 0.85));
        mb.box(0, -0.36, 0.005, 0.085, 0.11, 0.06, skin); mb.box(side * -0.04, -0.33, 0.025, 0.03, 0.06, 0.035, skin); // hand
      }, 0, -0.27, 0);
      return [s, e];
    };
    [j.shL, j.elL] = arm(-1); [j.shR, j.elR] = arm(1);
    // a phone in the right hand (the -x side), out only when in use
    { const mb = new MB(); mb.box(0, -0.075, 0, 0.075, 0.15, 0.012, 0x1d1e22); mb.box(0, -0.07, 0.0065, 0.064, 0.13, 0.001, 0x6fc4ff, 'bnew'); const ph = this.phoneMesh = new THREE.Mesh(mb.geometry(), PERSON_MAT); ph.position.set(0.0, -0.34, 0.06); ph.rotation.set(-0.35, 0, 0); ph.visible = false; j.elL.add(ph); }
    const leg = side => {
      const hp = this.part(j.hips, mb => mb.prism(0, -0.43, 0, 0.082 * w, 0.106 * w, 0.43, 6, legSkin === 2 ? skin : bot), side * hip * 0.68, 0, 0);
      const shoeMesh = (mb, y) => { mb.taper(0, y - 0.49, 0.045, 0.135, 0.28, 0.12, 0.22, 0.09, shoe, 0.0); mb.box(0, y - 0.495, 0.05, 0.14, 0.024, 0.29, shade(shoe, shoe === 0xf2f2f2 ? 0.75 : 1.6)); };
      const kn = this.part(hp, mb => {
        mb.prism(0, -0.42, 0, 0.064, 0.082 * w, 0.43, 6, legSkin ? skin : bot); if (botK === 'joggers') mb.prism(0, -0.41, 0, 0.07, 0.07, 0.05, 6, shade(bot, 0.8));
        if (!this.ik) shoeMesh(mb, 0);
      }, 0, -0.43, 0);
      // with placed feet the shoe hangs from an ankle, so it can stay flat on the ground whatever the shin does
      if (this.ik) j['ft' + (side < 0 ? 'L' : 'R')] = this.part(kn, mb => shoeMesh(mb, 0.46), 0, -0.46, 0);
      return [hp, kn];
    };
    [j.hipL, j.knL] = leg(-1); [j.hipR, j.knR] = leg(1);
    if (this.label) this.root.add(this.label);
    // a one-piece stand-in for people far away
    if (this.far) { this.far.geometry.dispose(); this.root.remove(this.far); }
    if (this.lod) {
      const mb = new MB(), H = 0.925;
      mb.scale(S, S, S);
      for (const sd of [-1, 1]) { mb.box(sd * hip * 0.68, 0.04, 0.02, 0.15 * w, H - 0.04, 0.17 * w, legSkin ? skin : bot); mb.box(sd * hip * 0.68, 0, 0.06, 0.14, 0.09, 0.27, shoe); }
      mb.taper(0, H - 0.1, 0, hip * 2 + 0.07, 0.24 * w, sh * 2 + 0.08, 0.26 * w, 0.7, top);
      for (const sd of [-1, 1]) mb.box(sd * (sh + 0.06), H + 0.05, 0, 0.12 * w, 0.52, 0.13 * w, sleeve === 2 ? top : skin);
      mb.box(0, H + 0.62, 0.01, 0.24, 0.29, 0.26, skin);
      if (hairK !== 'bald') mb.box(0, H + 0.82, -0.01, 0.27, hairK === 'afro' ? 0.22 : 0.12, 0.29, hairC);
      const m = this.far = new THREE.Mesh(mb.geometry(), PERSON_MAT); m.visible = false; this.root.add(m);
    }
    this.body.visible = !this.isFar; if (this.far) this.far.visible = !!this.isFar;
    if (hadFace && this.setFace) this.setFace(true);
  }
  // where the voice comes from
  headPos(out) {
    const o = out || (this._hp || (this._hp = new V3()));
    if (this.rag) return o.copy(this.rag.pts.head.p);
    this.root.getWorldPosition(o); o.y += (this.pose.down > 0.5 ? 0.3 : 1.66) * (this.S || 1); return o;
  }
  headMesh(mb, skin, hair, k, fem) {
    mb.taper(0, 0, 0.01, 0.2, 0.22, 0.21, 0.23, 0.25, skin);                 // head block
    mb.box(0, 0.08, 0.125, 0.04, 0.05, 0.03, shade(skin, 0.93));               // nose
    mb.box(-0.05, 0.13, 0.121, 0.035, 0.03, 0.01, 0x22201e); mb.box(0.05, 0.13, 0.121, 0.035, 0.03, 0.01, 0x22201e); // eyes
    mb.box(0, 0.035, 0.121, 0.06, 0.012, 0.01, shade(skin, 0.7));              // mouth
    mb.box(-0.107, 0.09, 0.01, 0.02, 0.06, 0.05, shade(skin, 0.95)); mb.box(0.107, 0.09, 0.01, 0.02, 0.06, 0.05, shade(skin, 0.95));
    if (fem) { mb.box(-0.05, 0.168, 0.121, 0.05, 0.008, 0.012, 0x22201e); mb.box(0.05, 0.168, 0.121, 0.05, 0.008, 0.012, 0x22201e); }
    const cap = (h, back, fringe) => { mb.taper(0, 0.17, -0.005, 0.23, 0.25, 0.2, 0.2, h, hair); mb.box(0, back, -0.12, 0.22, 0.25 - back, 0.04, hair); if (fringe) mb.box(fringe < 0 ? -0.04 : 0.02, 0.19, 0.11, 0.15, 0.06, 0.04, hair); mb.box(-0.112, 0.12, -0.03, 0.02, 0.11, 0.15, hair); mb.box(0.112, 0.12, -0.03, 0.02, 0.11, 0.15, hair); };
    switch (k) {
      case 'short': cap(0.11, 0.08, 0.5); break;
      case 'buzz': mb.taper(0, 0.17, 0.0, 0.215, 0.235, 0.2, 0.21, 0.09, shade(hair, 1.25)); break;
      case 'side part': cap(0.12, 0.07, -1); mb.box(0.04, 0.29, 0.0, 0.12, 0.03, 0.18, hair); break;
      case 'curly': cap(0.1, 0.06, 0); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; mb.ico(Math.sin(a) * 0.09, 0.27 + (i % 2) * 0.03, Math.cos(a) * 0.09 - 0.02, 0.06, hair); } break;
      case 'long': cap(0.12, -0.18, 0.5); mb.box(-0.12, -0.12, -0.04, 0.03, 0.3, 0.16, hair); mb.box(0.12, -0.12, -0.04, 0.03, 0.3, 0.16, hair); break;
      case 'ponytail': cap(0.12, 0.05, 0.5); mb.prism(0, -0.18, -0.17, 0.03, 0.05, 0.3, 5, hair); mb.ico(0, 0.12, -0.15, 0.05, hair); break;
      case 'bun': cap(0.11, 0.05, 0); mb.ico(0, 0.33, -0.06, 0.075, hair); break;
      case 'afro': mb.ico(0, 0.22, -0.02, 0.2, hair, 1.05, 0.9, 1); break;
      case 'mohawk': mb.taper(0, 0.17, 0.0, 0.215, 0.235, 0.2, 0.21, 0.05, shade(hair, 1.3)); mb.taper(0, 0.2, -0.01, 0.05, 0.24, 0.03, 0.2, 0.16, hair); break;
      default: break; // bald
    }
  }
  setName(name) {
    if (this.label) { this.root.remove(this.label); this.label.material.map.dispose(); this.label.material.dispose(); }
    const cv = document.createElement('canvas'), x = cv.getContext('2d');
    cv.width = 256; cv.height = 64;
    x.font = '600 30px system-ui, Segoe UI, sans-serif'; const w = Math.min(244, x.measureText(name).width + 28);
    x.fillStyle = 'rgba(20,28,40,0.62)'; const r = 18, x0 = 128 - w / 2;
    x.beginPath(); x.moveTo(x0 + r, 8); x.lineTo(x0 + w - r, 8); x.arc(x0 + w - r, 32, 24, -Math.PI / 2, Math.PI / 2); x.lineTo(x0 + r, 56); x.arc(x0 + r, 32, 24, Math.PI / 2, Math.PI * 1.5); x.fill();
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, 128, 33);
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding;
    const sp = this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, toneMapped: false, transparent: true }));
    sp.scale.set(1.1, 0.275, 1); sp.position.y = 2.15 * this.S; sp.renderOrder = 5;
    this.root.add(sp);
  }
  // a speech bubble over the head for a few seconds
  say(text, quiet) {
    this.unsay();
    if (!quiet && typeof Voice !== 'undefined') Voice.speak(this, text);
    const cv = document.createElement('canvas'), x = cv.getContext('2d'), W = 512, pad = 22, font = '500 26px system-ui, Segoe UI, sans-serif';
    x.font = font;
    const words = String(text).split(/\s+/), lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > W - pad * 2 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    const L = lines.slice(0, 5); if (lines.length > 5) L[4] = L[4].replace(/.{0,3}$/, '…');
    const lh = 32, H = L.length * lh + pad * 2 + 18, wMax = Math.min(W, Math.max(...L.map(l => x.measureText(l).width)) + pad * 2);
    cv.width = W; cv.height = 256;
    x.font = font; const x0 = (W - wMax) / 2, y0 = 256 - H;
    x.fillStyle = 'rgba(255,255,255,0.95)'; x.strokeStyle = 'rgba(30,40,50,0.25)'; x.lineWidth = 2;
    x.beginPath(); const r = 18; x.moveTo(x0 + r, y0); x.arcTo(x0 + wMax, y0, x0 + wMax, y0 + H - 18, r); x.arcTo(x0 + wMax, y0 + H - 18, x0, y0 + H - 18, r); x.lineTo(W / 2 + 12, y0 + H - 18); x.lineTo(W / 2, 256); x.lineTo(W / 2 - 12, y0 + H - 18); x.arcTo(x0, y0 + H - 18, x0, y0, r); x.arcTo(x0, y0, x0 + wMax, y0, r); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#1d2733'; x.textAlign = 'center'; x.textBaseline = 'top';
    L.forEach((l, i) => x.fillText(l, W / 2, y0 + pad + i * lh));
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding;
    const sp = this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: false, toneMapped: false, transparent: true }));
    sp.scale.set(2.2, 1.1, 1); sp.position.y = 2.15 * (this.S || 1) + (this.label ? 0.85 : 0.6); sp.renderOrder = 6;
    this.root.add(sp); this.bubbleT = 4 + Math.min(6, String(text).length / 14);
  }
  unsay() { if (!this.bubble) return; this.root.remove(this.bubble); if (this.bubble.material.map && this.bubble.material.map.dispose) this.bubble.material.map.dispose(); if (this.bubble.material.dispose) this.bubble.material.dispose(); this.bubble = null; }
  tickBubble(dt) { if (this.bubble && (this.bubbleT -= dt) <= 0) this.unsay(); }
  // far away: one cheap mesh and no animation
  setFar(f) { if (!this.lod || f === this.isFar) return; if (f && this.rag) this.getUp(); this.isFar = f; this.body.visible = !f; this.far.visible = f; }
  punch(side) { this.pose.punch = 1; this.pose.side = side; }
  flinch() { this.pose.flinch = 1; }
  // st: {x, y, z, yaw, vx, vz, g, guard, down, seat}; called every frame
  update(dt, st) {
    this.t += dt;
    if (this.talking && this.talking.pan) Sound.place(this.talking.pan, this.headPos());
    // knocked down: go limp (needs Person.world for the ground); back up when the server says so
    if (st.down && !this.rag && !this.isFar && Person.world) { this.ragdoll(Person.world, this.push || new V3(Math.sin(this.yaw) * -1.5, 1, Math.cos(this.yaw) * -1.5)); this.push = null; }
    if (this.rag) { if (st.down) { this.ragUpdate(dt); return; } this.getUp(); }
    this.root.position.set(st.x, st.y, st.z);
    let d = st.yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * (st.seat ? 30 : 14));
    this.root.rotation.y = this.yaw;
    if (this.isFar) { this.far.rotation.x = st.down ? -1.5 : 0; this.far.position.y = st.down ? 0.15 : 0; this.tickBubble(dt); this.feet = null; return; }
    const sp = st.seat ? 0 : Math.hypot(st.vx || 0, st.vz || 0);
    this.speed += (sp - this.speed) * Math.min(1, dt * 10);
    const v = this.speed, air = st.g || st.seat || st.down ? 0 : 1;
    const B = this.blend, P = this.pose;
    B.air += (air - B.air) * Math.min(1, dt * (air ? 10 : 14));
    const run = clamp((v - 2.2) / 3.5, 0, 1); B.run += (run - B.run) * Math.min(1, dt * 6);
    const ease = (k, want, rate) => { P[k] += (want - P[k]) * Math.min(1, dt * rate); };
    ease('guard', st.guard ? 1 : 0, 10); ease('down', st.down ? 1 : 0, st.down ? 9 : 3); ease('seat', st.seat ? 1 : 0, 20);
    ease('phone', st.phone && !st.seat ? 1 : 0, 8); ease('serve', st.serve ? 1 : 0, 6);
    this.phoneMesh.visible = P.phone > 0.3;
    this.tickBubble(dt);
    P.punch = Math.max(0, P.punch - dt / 0.3); P.flinch = Math.max(0, P.flinch - dt / 0.35);
    const move = clamp(v / 1.2, 0, 1);
    // one stride (two steps) covers more ground the faster you go
    const stride = lerp(1.35, 2.6, B.run);
    this.phase += v * dt / stride * Math.PI * 2;
    // the walk cycle's footfalls (people without placed feet): one each time a leg passes under the body
    const sPrev = Math.sin(this.phase - v * dt / stride * Math.PI * 2);
    if (!this.ik && Person.onStep && move > 0.3 && B.air < 0.2 && !st.seat && (sPrev < 0) !== (Math.sin(this.phase) < 0)) Person.onStep(this, this.root.position, clamp(v / 4, 0.3, 1.2));
    const s = Math.sin(this.phase), c = Math.cos(this.phase), j = this.j;
    const A = lerp(0.45, 0.85, B.run) * move, ground = 1 - B.air;
    // legs: swing from the hip, bend the knee on the forward swing
    j.hipL.rotation.x = (-s * A) * ground + B.air * -0.6;
    j.hipR.rotation.x = (s * A) * ground + B.air * -0.15;
    j.knL.rotation.x = (Math.max(0, c) * A * 1.6 + 0.05) * ground + B.air * 1.1;
    j.knR.rotation.x = (Math.max(0, -c) * A * 1.6 + 0.05) * ground + B.air * 0.5;
    // arms swing against the legs; elbows bend more when running
    const breathe = Math.sin(this.t * 1.7) * 0.02 * (1 - move);
    let lx = (s * A * 0.9) * ground - B.air * 0.5, rx = (-s * A * 0.9) * ground - B.air * 0.5;
    let lz = -0.06 - B.air * 0.5 - breathe, rz = 0.06 + B.air * 0.5 + breathe;
    let le = -(0.15 + B.run * 1.25 + move * 0.15) - B.air * 0.4, re = le;
    // fists up: guard, then the punching arm shoots out and back
    const g = P.guard;
    if (g > 0.01) { lx = lerp(lx, -0.95, g); rx = lerp(rx, -0.8, g); lz = lerp(lz, 0.35, g); rz = lerp(rz, -0.35, g); le = lerp(le, -2.05, g); re = lerp(re, -2.15, g); }
    // working the cart: both hands busy over the grill
    if (P.serve > 0.01) { const w = Math.sin(this.t * 5.5) * 0.18; lx = lerp(lx, -0.95 + w, P.serve); rx = lerp(rx, -0.85 - w, P.serve); le = lerp(le, -0.75, P.serve); re = lerp(re, -0.8, P.serve); lz = lerp(lz, 0.15, P.serve); rz = lerp(rz, -0.15, P.serve); }
    // looking at a phone: right hand up in front of the face
    if (P.phone > 0.01) { lx = lerp(lx, -1.25, P.phone); lz = lerp(lz, 0.42, P.phone); le = lerp(le, -1.85, P.phone); }
    if (P.punch > 0) {
      const k = Math.sin(Math.PI * (1 - P.punch));
      if (P.side) { rx = lerp(rx, -1.6, k); rz = lerp(rz, -0.12, k); re = lerp(re, -0.1, k); } else { lx = lerp(lx, -1.6, k); lz = lerp(lz, 0.12, k); le = lerp(le, -0.1, k); }
    }
    // sitting at the wheel: thighs forward, shins down, hands on the wheel
    const st8 = P.seat;
    if (st8 > 0.01) {
      j.hipL.rotation.x = lerp(j.hipL.rotation.x, -1.45, st8); j.hipR.rotation.x = lerp(j.hipR.rotation.x, -1.45, st8);
      j.knL.rotation.x = lerp(j.knL.rotation.x, 1.35, st8); j.knR.rotation.x = lerp(j.knR.rotation.x, 1.35, st8);
      lx = lerp(lx, -0.45, st8); rx = lerp(rx, -0.45, st8); lz = lerp(lz, 0.1, st8); rz = lerp(rz, -0.1, st8); le = lerp(le, -1.15, st8); re = lerp(re, -1.15, st8); // hands in the lap (a driver's reach for the wheel below)
    }
    j.shL.rotation.set(lx, 0, lz); j.shR.rotation.set(rx, 0, rz); j.elL.rotation.set(le, 0, 0); j.elR.rotation.set(re, 0, 0);
    // body: bob with each step, lean into a run, twist a little; flinch back when hit; twist into a punch
    j.hips.position.y = 0.925 + (Math.abs(c) * 0.045 * move * ground - 0.02 * B.run - B.air * 0.05) * (1 - st8);
    j.chest.rotation.x = 0.08 * B.run + 0.04 * move + B.air * 0.1 + g * 0.12 - P.flinch * 0.35 - st8 * (st.recline || 0.18);
    j.chest.rotation.y = s * 0.12 * A + (P.punch > 0 ? (P.side ? 0.35 : -0.35) * Math.sin(Math.PI * (1 - P.punch)) : 0);
    j.hips.rotation.y = -s * 0.08 * A;
    j.chest.scale.y = 1 + breathe * 0.5;
    // knocked over: the whole body tips back onto the ground
    const dn = P.down;
    this.body.rotation.x = -1.5 * dn; this.body.position.y = 0.16 * dn;
    // hands on the wheel: reach for the two grips
    if ((st.reach || st.feet) && st8 > 0.9) {
      this.root.updateMatrixWorld(true);
      if (st.reach) { this.reach('L', st.reach[0]); this.reach('R', st.reach[1]); }
      if (st.feet) { this.reachLeg('L', st.feet[0]); this.reachLeg('R', st.feet[1]); }
    }
    // players: feet planted on the ground and stepping, legs solved to reach them
    if (this.ik) { if (!st.seat && dn < 0.05 && B.air < 0.3 && Person.world) this.ikLegs(dt, st); else if (this.feet) this.ikOff(); }
    if (this.faceRig) this.faceTick(dt);
    if (dn > 0.01) { j.shL.rotation.z = lerp(j.shL.rotation.z, -1.2, dn); j.shR.rotation.z = lerp(j.shR.rotation.z, 1.2, dn); j.hipL.rotation.x = lerp(j.hipL.rotation.x, 0.1, dn); j.hipR.rotation.x = lerp(j.hipR.rotation.x, -0.2, dn); j.knL.rotation.x *= 1 - dn * 0.7; j.knR.rotation.x = lerp(j.knR.rotation.x, 0.6, dn); }
  }
}
