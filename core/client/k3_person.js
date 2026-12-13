'use strict';
/* ================= CORE: people =================
   A low-poly person built from a look (skin, hair, clothes, height, build) with a walk / run / jump cycle.
   Each limb is its own small mesh on a joint, so the whole body bends from a handful of angles. */
const PERSON_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });

class Person {
  constructor(look, opts = {}) {
    this.root = new THREE.Group();
    this.phase = Math.random() * 6; this.blend = { run: 0, air: 0, idle: 1 };
    this.yaw = 0; this.speed = 0; this.t = Math.random() * 10;
    this.label = null;
    this.setLook(look);
    if (opts.name) this.setName(opts.name);
  }
  dispose() {
    this.root.traverse(o => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); if (o.material && o.material.map && o.material.map.dispose) { o.material.map.dispose(); o.material.dispose(); } });
    if (this.root.parent) this.root.parent.remove(this.root);
  }
  part(parent, build, x, y, z) {
    const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g);
    if (build) { const mb = new MB(); build(mb); const m = new THREE.Mesh(mb.geometry(), PERSON_MAT); m.castShadow = true; m.receiveShadow = true; g.add(m); }
    return g;
  }
  setLook(look) {
    const L = CITY.LOOK, l = this.look = CITY.cleanLook(look);
    if (this.body) { this.body.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.root.remove(this.body); }
    const skin = L.skin[l.skin], hairC = L.hairCol[l.hairCol], top = L.cloth[l.topCol], bot = L.cloth[l.botCol], shoe = L.shoes[l.shoes];
    const topK = L.top[l.top], botK = L.bottom[l.bottom], hairK = L.hair[l.hair];
    const fem = l.body === 1, w = l.build, sleeve = topK === 'tank top' ? 0 : topK === 't-shirt' ? 1 : 2;
    const legSkin = botK === 'shorts' ? 1 : botK === 'skirt' ? 2 : 0; // shins, or the whole leg below the skirt
    const sh = (fem ? 0.185 : 0.215) * w, hip = (fem ? 0.15 : 0.135) * w;
    const B = this.body = new THREE.Group(); B.scale.setScalar(l.height); this.root.add(B);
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
    }, 0, 0.1, 0);
    j.neck = this.part(j.chest, mb => mb.prism(0, 0, 0, 0.065, 0.06, 0.08, 6, skin), 0, 0.5, 0);
    j.head = this.part(j.neck, mb => this.headMesh(mb, skin, hairC, hairK, fem), 0, 0.06, 0); j.head.scale.setScalar(1.14);
    const arm = side => {
      const s = this.part(j.chest, mb => { mb.ico(0, -0.02, 0, 0.09 * w, sleeve ? top : skin); mb.prism(0, -0.27, 0, 0.066 * w, 0.08 * w, 0.27, 6, sleeve ? top : skin); }, side * (sh + 0.03), 0.44, 0);
      const e = this.part(s, mb => { mb.prism(0, -0.25, 0, 0.054, 0.064 * w, 0.25, 6, sleeve === 2 ? top : skin); if (sleeve === 2) mb.prism(0, -0.26, 0, 0.058, 0.058, 0.04, 6, shade(top, 0.85)); }, 0, -0.27, 0);
      const h = this.part(e, mb => { mb.box(0, -0.11, 0.005, 0.085, 0.11, 0.06, skin); mb.box(side * -0.04, -0.08, 0.025, 0.03, 0.06, 0.035, skin); }, 0, -0.25, 0);
      return [s, e, h];
    };
    [j.shL, j.elL, j.haL] = arm(-1); [j.shR, j.elR, j.haR] = arm(1);
    const leg = side => {
      const hp = this.part(j.hips, mb => mb.prism(0, -0.43, 0, 0.082 * w, 0.106 * w, 0.43, 6, legSkin === 2 ? skin : bot), side * hip * 0.68, 0, 0);
      const kn = this.part(hp, mb => { mb.prism(0, -0.42, 0, 0.064, 0.082 * w, 0.43, 6, legSkin ? skin : bot); if (botK === 'joggers') mb.prism(0, -0.41, 0, 0.07, 0.07, 0.05, 6, shade(bot, 0.8)); }, 0, -0.43, 0);
      const ft = this.part(kn, mb => { mb.taper(0, -0.07, 0.045, 0.135, 0.28, 0.12, 0.22, 0.09, shoe, 0.0); mb.box(0, -0.075, 0.05, 0.14, 0.024, 0.29, shade(shoe, shoe === 0xf2f2f2 ? 0.75 : 1.6)); }, 0, -0.42, 0);
      return [hp, kn, ft];
    };
    [j.hipL, j.knL, j.ftL] = leg(-1); [j.hipR, j.knR, j.ftR] = leg(1);
    if (this.label) this.root.add(this.label);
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
    sp.scale.set(1.1, 0.275, 1); sp.position.y = 2.15 * this.look.height; sp.renderOrder = 5;
    this.root.add(sp);
  }
  // st: {x, y, z, yaw, vx, vy, vz, g}; called every frame
  update(dt, st) {
    this.t += dt;
    this.root.position.set(st.x, st.y, st.z);
    let d = st.yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 14);
    this.root.rotation.y = this.yaw;
    const sp = Math.hypot(st.vx || 0, st.vz || 0);
    this.speed += (sp - this.speed) * Math.min(1, dt * 10);
    const v = this.speed, air = st.g ? 0 : 1;
    const B = this.blend;
    B.air += (air - B.air) * Math.min(1, dt * (air ? 10 : 14));
    const run = clamp((v - 2.2) / 3.5, 0, 1); B.run += (run - B.run) * Math.min(1, dt * 6);
    const move = clamp(v / 1.2, 0, 1);
    // one stride (two steps) covers more ground the faster you go
    const stride = lerp(1.35, 2.6, B.run);
    this.phase += v * dt / stride * Math.PI * 2;
    const s = Math.sin(this.phase), c = Math.cos(this.phase), j = this.j;
    const A = lerp(0.45, 0.85, B.run) * move, ground = 1 - B.air;
    // legs: swing from the hip, bend the knee on the forward swing
    j.hipL.rotation.x = (-s * A) * ground + B.air * -0.6;
    j.hipR.rotation.x = (s * A) * ground + B.air * -0.15;
    j.knL.rotation.x = (Math.max(0, c) * A * 1.6 + 0.05) * ground + B.air * 1.1;
    j.knR.rotation.x = (Math.max(0, -c) * A * 1.6 + 0.05) * ground + B.air * 0.5;
    j.ftL.rotation.x = -j.knL.rotation.x * 0.3; j.ftR.rotation.x = -j.knR.rotation.x * 0.3;
    // arms swing against the legs; elbows bend more when running
    const breathe = Math.sin(this.t * 1.7) * 0.02 * (1 - move);
    j.shL.rotation.x = (s * A * 0.9) * ground - B.air * 0.5; j.shR.rotation.x = (-s * A * 0.9) * ground - B.air * 0.5;
    j.shL.rotation.z = -0.06 - B.air * 0.5 - breathe; j.shR.rotation.z = 0.06 + B.air * 0.5 + breathe;
    j.elL.rotation.x = -(0.15 + B.run * 1.25 + move * 0.15) - B.air * 0.4; j.elR.rotation.x = j.elL.rotation.x;
    // body: bob with each step, lean into a run, twist a little
    j.hips.position.y = 0.925 + Math.abs(c) * 0.045 * move * ground - 0.02 * B.run - B.air * 0.05;
    j.chest.rotation.x = 0.08 * B.run + 0.04 * move + B.air * 0.1;
    j.chest.rotation.y = s * 0.12 * A;
    j.hips.rotation.y = -s * 0.08 * A;
    j.chest.scale.y = 1 + breathe * 0.5;
    j.head.rotation.x = -0.06 * B.run;
  }
}
