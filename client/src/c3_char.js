/* ================= CHARACTER ================= */
const PV = (x, y, z) => new V3(x, y, z);
const ATK = {
  right: { w: PV(0.42, 0.28, -0.16), m: PV(0.16, 0.12, 0.62), e: PV(-0.42, -0.02, 0.3), tw: 0.55, te: -0.55 },
  left: { w: PV(-0.34, 0.3, 0.06), m: PV(-0.04, 0.12, 0.62), e: PV(0.48, 0.0, 0.26), tw: -0.45, te: 0.5 },
  up: { w: PV(0.12, 0.62, -0.1), m: PV(0.08, 0.36, 0.55), e: PV(0.04, -0.28, 0.5), tw: 0.2, te: -0.1 },
  down: { w: PV(0.22, -0.02, -0.2), m: PV(0.12, 0.05, 0.42), e: PV(0.04, 0.06, 0.8), tw: 0.35, te: -0.25, thrust: true, b: PV(0, 0.05, 1) }
};
const ATK_SPEAR = {
  right: { w: PV(0.26, 0.0, -0.18), m: PV(0.16, 0.03, 0.2), e: PV(0.04, 0.05, 0.56), tw: 0.5, te: -0.2, thrust: true, b: PV(-0.3, 0.02, 1) },
  left: { w: PV(0.2, 0.02, -0.16), m: PV(0.1, 0.04, 0.2), e: PV(-0.02, 0.05, 0.56), tw: 0.3, te: -0.3, thrust: true, b: PV(0.3, 0.02, 1) },
  up: { w: PV(0.2, 0.3, -0.12), m: PV(0.12, 0.25, 0.2), e: PV(0.04, 0.22, 0.56), tw: 0.4, te: -0.2, thrust: true, b: PV(0, -0.22, 1) },
  down: { w: PV(0.2, -0.1, -0.16), m: PV(0.12, -0.06, 0.2), e: PV(0.04, -0.04, 0.6), tw: 0.4, te: -0.2, thrust: true, b: PV(0, 0.12, 1) }
};
const FISTA = { w: PV(0.17, 0.08, 0.02), m: PV(0.12, 0.12, 0.35), e: PV(0.07, 0.14, 0.56), tw: 0.4, te: -0.35, thrust: true, b: PV(0, 0, 1) };
const ATK_FIST = { right: FISTA, left: { w: PV(0.34, 0.1, 0.08), m: PV(0.2, 0.14, 0.4), e: PV(-0.06, 0.14, 0.46), tw: 0.6, te: -0.5, thrust: true, b: PV(-0.4, 0, 1) }, up: FISTA, down: FISTA };
const IDLE = { one: { h: PV(0.27, -0.1, 0.28), b: PV(0.08, 0.6, 0.8) }, two: { h: PV(0.1, -0.12, 0.32), b: PV(0, 0.65, 0.75) }, spear: { h: PV(0.16, -0.08, 0.02), b: PV(0, 0.12, 1) }, fist: { h: PV(0.12, 0.2, 0.28), b: PV(0, 0, 1) } };
const BLK = {
  left: { h: PV(-0.18, 0.18, 0.38), b: PV(0.12, 1, 0.2) }, right: { h: PV(0.36, 0.18, 0.36), b: PV(-0.1, 1, 0.2) },
  up: { h: PV(0.15, 0.48, 0.32), b: PV(-1, 0.15, 0.25) }, down: { h: PV(0.14, -0.04, 0.42), b: PV(-0.5, -0.55, 0.55) }
};
const PIVOT = PV(0, -0.12, -0.06);
const _pf = new V3(), _pr = new V3(), _pu = new V3(), _prT = new V3(), _pfT = new V3(), _ph = new V3(), _phf = new V3(), _pt = new V3(), _pp = new V3(), _pff = new V3(), _pc = new V3();
const _cE = new V3(), _cD = new V3(), _cR = new V3(), _cT = new V3(), _v9b = new V3();
const SH_ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const _lR = new V3(), _lL = new V3(), _lB = new V3(), _hm = [new V3(), new V3()], _ta = new V3(), _tb = new V3(), _tc = new V3();
function bez(out, a, m, e, u) { const w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u; out.set(a.x * w0 + (2 * m.x - 0.5 * (a.x + e.x)) * w1 + e.x * w2, a.y * w0 + (2 * m.y - 0.5 * (a.y + e.y)) * w1 + e.y * w2, a.z * w0 + (2 * m.z - 0.5 * (a.z + e.z)) * w1 + e.z * w2); return out; }
function bladeFor(out, h, A) { if (A && A.thrust) return out.copy(A.b).normalize(); return out.subVectors(h, PIVOT).normalize(); }
const toW = (out, C, r, u, f, l) => out.copy(C).addScaledVector(r, l.x).addScaledVector(u, l.y).addScaledVector(f, l.z);

let CHAR_ID = 0;
/* [child, parent, which body-plan length applies] */
const BONE_PLAN = [['neck', 'pelvis', 'torso'], ['sternum', 'pelvis', 'torso'], ['headTop', 'neck', 'head'], ['face', 'neck', 'head'], ['shL', 'neck', 'wide'], ['shR', 'neck', 'wide'], ['elL', 'shL', 'arm'], ['elR', 'shR', 'arm'], ['haL', 'elL', 'arm'], ['haR', 'elR', 'arm'], ['hipL', 'pelvis', 'wide'], ['hipR', 'pelvis', 'wide'], ['knL', 'hipL', 'leg'], ['knR', 'hipR', 'leg'], ['ftL', 'knL', 'leg'], ['ftR', 'knR', 'leg'], ['toL', 'ftL', 'foot'], ['toR', 'ftR', 'foot']];
const HUNCH_J = ['neck', 'sternum', 'headTop', 'face', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR']; const _bv = new V3();
class Character {
  constructor(o = {}) {
    this.id = ++CHAR_ID; this.scene = o.scene || scene; this.preview = !!o.preview; this.isPlayer = !!o.isPlayer;
    this.team = o.team || 'civ'; this.name = o.name || 'Civilian'; this.voice = o.voice || rand(380, 640);
    this.pos = (o.pos || new V3()).clone(); this.pos.y = 0; this.vel = new V3(); this.desired = new V3(); this.yaw = o.yaw || 0; this.faceYaw = this.yaw;
    this.app = { skin: o.skin != null ? o.skin : pick(SKINS), hair: o.hair != null ? o.hair : pick(HAIRS), hairStyle: o.hairStyle != null ? o.hairStyle : randi(0, 2), beard: o.beard != null ? o.beard : Math.random() < 0.25 };
    this.equip = { head: null, chest: null, legs: null, feet: null, hands: null, back: null, main: null, off: null }; Object.assign(this.equip, o.equip || {});
    this.maxHp = o.hp || 100; this.hp = this.maxHp; this.alive = true; this.state = 'active'; this.downed = false; this.gone = false;
    this.missing = new Set(); this.missingJ = new Set(); this.missingS = new Set();
    this.joints = {}; this.prevJ = {}; this.jVel = {}; for (const n of JOINTS) { this.joints[n] = new V3(); this.prevJ[n] = new V3(); this.jVel[n] = new V3(); }
    this.lean = new V3(); this.leanV = new V3(); this.pOff = new V3(); this.pOffV = new V3(); this.lastVel = new V3();
    this.feet = [-1, 1].map(side => ({ side, cur: new V3(), from: new V3(), to: new V3(), t: 1, dur: 0.25, h: 0.08, lift: 0 }));
    this.idleT = 0; this.phase = 0; this.crouch = 0; this.crouchT = 0; this.cower = false; this.panicArms = 0; this.twist = 0; this.atkLean = 0; this.combatT = 0;
    this.hRL = PV(0.2, -0.47, 0.04); this.hLL = PV(-0.2, -0.47, 0.04); this.bladeL = PV(0, 0.6, 0.8).normalize();
    this.hL = new V3(); this.hR = new V3(); this.bladeDir = new V3(0, 0, 1);
    this._f = new V3(0, 0, 1); this._tu = new V3(0, 1, 0); this.aimDirW = new V3(0, 0, 1); this.bowUp = new V3(0, 1, 0);
    this.combat = { st: 'idle', t: 0, dur: 0, dir: 'right', blockDir: 'left', hit: new Set(), blockT: 0 };
    this.drawing = false; this.drawAmt = 0; this.loaded = true; this.reloadT = 0; this.cd = 0; this.castT = 0;
    this.kickT = -1; this.kickHit = new Set();
    this.aim = new V3(0, 1, 5); this.frozen = 0; this.burning = 0; this.charred = false; this.bleed = 0; this.stumps = [];
    this.segs = {}; this.weaponObj = null; this.offObj = null; this.cape = null; this.rag = null; this.ragT = 0; this.gu = null;
    this.ai = null; this.lastHitBy = null; this.deadT = 0; this.pooled = false; this.bladePrev = { b: new V3(), t: new V3(), ok: false }; this.writheT = 0;
    this.ring = null; this.tele = null;
    this.armed = true; this.groundY = 0; this.gyS = 0; this.climbU = -1; this.climbData = null; this.rollU = -1; this.banding = false; this._rT = new V3(-1, 0, 0); this._fT = new V3(0, 0, 1);
    this.race = o.race || null; this.wolf = !!o.wolf; this.sc = 1; this.wide = 1; this.applyRace(); this.hiddenFx = false;
    this.rebuild(); this.snap();
  }
  get mainDef() { return this.equip.main ? ITEMS[this.equip.main] : null; }
  get offDef() { return this.equip.off ? ITEMS[this.equip.off] : null; }
  /* which way an axe's or pick's head faces: it leads the swing (the way the haft is turning), and at rest it faces forward, away from you.
     Kept per hand as the 'ref' the model is oriented by (the head is on the model's +x, and x = haft × ref, so ref = edge × haft). */
  edgeOf(hand, dir, fwd, dt) {
    const E = this._edge || (this._edge = {}), e = E[hand] || (E[hand] = { p: dir.clone(), d: fwd.clone(), ref: new V3(1, 0, 0) });
    if (dt > 0) { const v = _tc.subVectors(dir, e.p), sp = v.length() / dt; e.p.copy(dir); const tgt = sp > 2.2 ? v.normalize() : _tc.copy(fwd).addScaledVector(dir, -fwd.dot(dir)); if (tgt.lengthSq() > 1e-4) e.d.lerp(tgt.normalize(), 1 - Math.exp(-dt * (sp > 2.2 ? 30 : 7))).normalize(); }
    e.ref.crossVectors(e.d, dir); if (e.ref.lengthSq() < 1e-4) e.ref.set(1, 0, 0); return e.ref;
  }
  headed(id) { return id === 'axe' || id === 'iron_axe' || id === 'execaxe' || id === 'iron_pick'; }
  /* a second weapon in the off hand (and a main hand that leaves it free) */
  dualOff() { return this.offObj && this.hasLeftHand() ? SHARED.dualOff(this.equip) : null; }
  wtype() { const d = this.mainDef; return d && this.weaponObj ? d.wtype : 'fists'; }
  hasRightHand() { return !this.missing.has('foreR') && !this.missing.has('armR'); }
  hasLeftHand() { return !this.missing.has('foreL') && !this.missing.has('armL'); }
  hasShield() { return !!(this.offDef && this.offDef.shield && this.offObj); }
  get reach() { const d = this.mainDef; return this.wtype() === 'melee' ? d.reach : 0.12; }
  applyRace() {
    this.body = SHARED.bodyOf(this.race, this.wolf); this.sc = this.body.sc; this.wide = this.body.wide; const B = this.body; this.shaped = ['sc', 'leg', 'torso', 'arm', 'head', 'foot', 'wide', 'girth'].some(k => B[k] !== 1) || !!(B.hunch || B.horse || B.float);
    const wantHorse = !!this.body.horse && !this.preview; if (wantHorse && !this.horse) this.makeHorse(); else if (!wantHorse && this.horse) { this.scene.remove(this.horse.root); this.horse = null; }
  }
  /* a centaur's lower body is a real horse body that walks under the human torso */
  makeHorse() {
    const h = this.horse = new Beast({ sp: 'horse', seed: this.id * 7919 + 3, pos: this.pos.clone(), yaw: this.yaw, scene: this.scene });
    for (const m of [h.neckM, h.headM, h.maneM, h.muzzle, h.headG, ...(h.ears || [])]) if (m) m.visible = false;
  }
  /* horse armor: the second body piece covers the horse's barrel, leg pieces wrap the front and hind legs */
  dressHorse() {
    const h = this.horse; if (!h || !h.body) return; const col = id => { const v = id && ITEMS[id] && ITEMS[id].vis; const p = v && v.paint || {}; const c = p.chest || p.waist || p.thigh || p.hips || p.shin; return c == null ? null : typeof c === 'object' ? c : { c, m: 0 }; };
    if (h.bard) { h.body.remove(h.bard); h.bard = null; } const b = col(this.equip.chest2);
    if (b) { h.bard = new THREE.Mesh(new THREE.SphereGeometry(1.07, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.MeshStandardMaterial({ color: b.c, roughness: b.m ? 0.35 : 0.85, metalness: b.m ? 0.7 : 0 })); h.bard.castShadow = true; h.body.add(h.bard); }
    for (const L of h.legs || []) { L.baseMat = L.baseMat || L.up.material; const c = col(L.front ? this.equip.legs : this.equip.legs2); L.up.material = c ? new THREE.MeshStandardMaterial({ color: c.c, roughness: c.m ? 0.35 : 0.85, metalness: c.m ? 0.7 : 0 }) : L.baseMat; }
  }
  stepHorse(dt) {
    const h = this.horse; if (!h || h.gone) return; const f = Math.sin(this.yaw), g = Math.cos(this.yaw);
    h.pos.set(this.pos.x - f * 0.55, 0, this.pos.z - g * 0.55); h.yaw = h.faceYaw = this.yaw; this.cenK = (this.cenK || 0) + ((this.state === 'kd' ? 1 : 0) - (this.cenK || 0)) * Math.min(1, dt * 7); h.gy = (this.gyS || 0) + (this.airY || 0);
    if ((this.state === 'dead' || this.state === 'ragdoll') && h.state !== 'dead') h.state = 'dead';
    h.root.visible = !(this.hiddenFx && !this.isPlayer); h.netUpdate(dt);
    h.sink = 0.62 * (this.cenK || 0); h.lean = 0.5 * (this.cenK || 0);   // knocked down: the legs fold under, the barrel drops to the ground and rolls half onto its side; the torso goes with it
  }
  centaurPose(f) {
    const o = this._cep || (this._cep = { pel: new V3(), tu: new V3(), ftL: new V3(), ftR: new V3(), haL: new V3(), haR: new V3(), knee: new V3(), hw: 0 });
    const h = this.horse, D = h.D; h.root.updateMatrixWorld(); h.root.localToWorld(o.pel.set(0, D.back + D.bh * 0.45 + (h.y || 0), D.len * 0.36));
    o.tu.copy(UP).addScaledVector(f, 0.06 + 0.1 * clamp((h.speed || 0) / 8, 0, 1)).normalize();
    o.ftL.copy(o.pel); o.ftR.copy(o.pel); o.haL.copy(o.pel); o.haR.copy(o.pel); o.knee.copy(f); o.hw = 0; return o;
  }
  setRace(race, wolf) { if (race === this.race && !!wolf === this.wolf) return; this.race = race; this.wolf = !!wolf; this.applyRace(); this.rebuild(); }
  /* race features stuck on the head: elf and goblin ears, orc tusks, wolf ears and snout */
  raceBits() {
    const h = this.segs.head; if (!h) return; const R = this.race && SHARED.RACES[this.race]; const skinM = mat(this.wolf ? 0x3a3028 : this.app.skin, { rough: 0.8 });
    const B = this.body || {}; const tor = this.segs.torso;
    if (B.ghost) for (const k in this.segs) this.segs[k].traverse(o => { if (o.isMesh) { o.material = new THREE.MeshStandardMaterial({ color: B.ghost, transparent: true, opacity: B.alpha, roughness: 0.6, emissive: B.ghost, emissiveIntensity: 0.25, depthWrite: false }); o.castShadow = false; } });
    if ((B.ghost || B.robe) && tor) { const sk = mk(new THREE.ConeGeometry(0.26 * B.girth, 0.95, 10, 1, true), B.robe ? mat(B.robe, { rough: 1 }) : new THREE.MeshStandardMaterial({ color: B.ghost, transparent: true, opacity: B.alpha * 0.8, depthWrite: false, side: THREE.DoubleSide }), 0, -0.25, 0); tor.add(sk); }
    if (B.robe && h) { const hood = mk(new THREE.ConeGeometry(0.17, 0.34, 8), mat(B.robe, { rough: 1 }), 0, 0.22, -0.03); h.add(hood); }
    if (B.eyes && h) for (const sd of [-1, 1]) h.add(mk(sph(0.022, 6), new THREE.MeshBasicMaterial({ color: B.eyes }), sd * 0.045, 0.14, 0.1));
    if (this.race && this.race.startsWith('warden') && h) { // an iron crown of spikes and bone pauldrons
      const iron = mat(0x3a3836, { metal: 0.7, rough: 0.45 }), bone = mat(0xd8d0bc, { rough: 0.6 }); const band = mk(new THREE.TorusGeometry(0.115, 0.018, 6, 16), iron, 0, 0.21, 0); band.rotation.x = Math.PI / 2; h.add(band);
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, sp = mk(new THREE.ConeGeometry(0.022, i % 2 ? 0.09 : 0.14, 5), iron, Math.sin(a) * 0.112, 0.27 + (i % 2 ? 0 : 0.025), Math.cos(a) * 0.112); h.add(sp); }
      if (tor) for (const sd of [-1, 1]) { const pa = mk(sph(0.1, 8, 6), bone, sd * 0.2, 0.26, 0); pa.scale.set(1.1, 0.6, 1); tor.add(pa); for (let k = 0; k < 2; k++) { const sp = mk(new THREE.ConeGeometry(0.025, 0.12, 5), bone, sd * (0.2 + k * 0.05), 0.33, -0.02 + k * 0.04); sp.rotation.z = -sd * 0.5; tor.add(sp); } } }
    if ((this.race === 'abomination' || this.race === 'warden_bloat') && tor) for (let i = 0; i < 4; i++) { const l = mk(sph(1, 7, 5), mat(0x9a6a62, { rough: 0.9 }), rand(-0.15, 0.15), rand(0.1, 0.4), rand(-0.12, 0.1)); l.scale.set(rand(0.05, 0.09), rand(0.05, 0.08), rand(0.05, 0.08)); tor.add(l); }
    if (B.skel && !this.wolf) { // undead: a skull face, a ribcage showing through a sunken chest, a ridge of spine
      const bone = mat(0xe0d8c4, { rough: 0.55 }), hole = new THREE.MeshBasicMaterial({ color: 0x120c0a });
      if (h) { for (const sd of [-1, 1]) { const so = mk(sph(0.032, 7, 5), hole, sd * 0.046, 0.14, 0.088); so.scale.set(1, 1.15, 0.6); h.add(so); } const ns = mk(new THREE.ConeGeometry(0.014, 0.03, 3), hole, 0, 0.1, 0.1); ns.rotation.x = Math.PI; h.add(ns); h.add(mk(box(0.085, 0.024, 0.012), bone, 0, 0.055, 0.1)); for (let i = -2; i <= 2; i++) h.add(mk(box(0.003, 0.026, 0.004), hole, i * 0.016, 0.055, 0.107)); }
      if (tor && !this.equip.chest) { tor.add(mk(box(0.27, 0.27, 0.01), mat(new THREE.Color(this.app.skin).multiplyScalar(0.45).getHex(), { rough: 1 }), 0, 0.31, 0.104)); tor.add(mk(box(0.024, 0.22, 0.016), bone, 0, 0.32, 0.112));
        for (let i = 0; i < 5; i++) { const y = 0.42 - i * 0.052, w = 0.12 - i * 0.008; for (const sd of [-1, 1]) { const r = mk(box(w, 0.017, 0.016), bone, sd * (0.018 + w / 2), y, 0.113); r.rotation.z = -sd * 0.32; tor.add(r); const wr = mk(box(0.017, 0.05, 0.08), bone, sd * (0.02 + w), y - 0.03, 0.07); wr.rotation.y = sd * 0.4; tor.add(wr); } }
        for (let i = 0; i < 6; i++) tor.add(mk(box(0.03, 0.03, 0.02), bone, 0, 0.12 + i * 0.065, -0.11)); }
    }
    if (B.tail && tor) { const tm = mat(this.wolf ? 0x3a3028 : this.app.skin, { rough: 0.85 }); const t = mk(new THREE.ConeGeometry(0.07, 0.75, 6), tm, 0, 0.02, -0.38); t.rotation.x = -1.95; tor.add(t); }
    if (!this.wolf) this.raceKit();
    if (this.wolf) { // a wolf's head, ruff, claws
      const fur = mat(0x4a3c32, { rough: 0.95 }), dark = mat(0x2e2620, { rough: 1 }), bone = mat(0xece4d4, { rough: 0.6 });
      const mz = mk(new THREE.CylinderGeometry(0.04, 0.075, 0.2, 7), fur, 0, 0.09, 0.15); mz.rotation.x = Math.PI / 2; h.add(mz);
      const jaw = mk(box(0.08, 0.028, 0.15), dark, 0, 0.035, 0.13); jaw.rotation.x = 0.12; h.add(jaw);
      h.add(mk(sph(0.024, 7), mat(0x101010), 0, 0.11, 0.255));
      for (const s of [-1, 1]) {
        const e = mk(new THREE.ConeGeometry(0.045, 0.15, 4), fur, s * 0.07, 0.27, -0.02); e.rotation.z = -s * 0.22; h.add(e);
        h.add(mk(sph(0.016, 6), new THREE.MeshBasicMaterial({ color: 0xffd040 }), s * 0.05, 0.155, 0.095));
        const f = mk(new THREE.ConeGeometry(0.008, 0.035, 4), bone, s * 0.028, 0.045, 0.21); f.rotation.x = Math.PI; h.add(f);
      }
      const tor = this.segs.torso; if (tor) { const ruff = mk(sph(1, 8, 6), dark, 0, 0.44, -0.02); ruff.scale.set(0.2, 0.13, 0.17); tor.add(ruff); const back = mk(sph(1, 7, 5), dark, 0, 0.3, -0.1); back.scale.set(0.13, 0.2, 0.06); tor.add(back); }
      for (const sd of ['L', 'R']) { const fa = this.segs['fArm' + sd]; if (fa) for (let i = -1; i <= 1; i++) { const cl = mk(new THREE.ConeGeometry(0.009, 0.055, 4), bone, i * 0.022, 0.3, 0.02); cl.rotation.x = 0.35; fa.add(cl); } const ft = this.segs['foot' + sd]; if (ft) for (let i = -1; i <= 1; i++) { const cl = mk(new THREE.ConeGeometry(0.008, 0.04, 4), bone, i * 0.025, 0.22, -0.01); ft.add(cl); } }
      return; }
    if (R && R.ears && !(this._look && this._look.hideFace)) { const L = R.ears === 'long' ? 0.13 : 0.1; for (const s of [-1, 1]) { const e = mk(new THREE.ConeGeometry(0.022, L, 4), skinM, s * 0.12, 0.14, -0.01); e.rotation.z = -s * (R.ears === 'long' ? 1.05 : 1.4); h.add(e); } }
    if (R && R.tusks) for (const s of [-1, 1]) { const t = mk(new THREE.ConeGeometry(0.01, 0.05, 5), mat(0xf0e8d0), s * 0.045, 0.122, 0.112); t.rotation.z = -s * 0.15; h.add(t); }
  }
  /* each race's own shape: heads reshaped from the human skull and jaw, and the bits that make them read at a glance */
  raceKit() {
    const race = this.race, h = this.segs.head, tor = this.segs.torso; if (!race || !h) return;
    const L = this._look || {}, face = !L.hideFace, sk = this.app.skin;
    const hx = c => c, mix = (a, b, t) => { const r = (a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * t, g = (a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * t, bl = (a & 255) + ((b & 255) - (a & 255)) * t; return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl); };
    const M = (c, o) => mat(c, Object.assign({ rough: 0.8 }, o || {})), skinM = M(sk), darkM = M(mix(sk, 0x000000, 0.35)), paleM = M(mix(sk, 0xf0e8b0, 0.55));
    const of = (seg, p) => seg ? seg.children.filter(o => o.userData.part === p) : [], [skull, jaw] = of(h, 'head'), neck = of(h, 'neck')[0];
    const E = (seg, m, x, y, z, sx, sy, sz, det) => { const o = mk(sph(1, det || 10, det ? Math.max(4, det - 2) : 8), m, x, y, z); o.scale.set(sx, sy, sz); seg.add(o); return o; };
    const C = (seg, m, r, len, x, y, z, rx, ry, rz, n) => { const o = mk(new THREE.ConeGeometry(r, len, n || 5), m, x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); seg.add(o); return o; };
    const Bx = (seg, m, w, hh, d, x, y, z) => { const o = mk(box(w, hh, d), m, x, y, z); seg.add(o); return o; };
    const hide = L2 => { for (const o of L2) o.visible = false; }; const hat = of(h, 'add').length > 0, shirt = !!(this.equip.chest || this.equip.chest2);
    const claws = (n, len, m) => { if (this.equip.hands) return; for (const sd of ['L', 'R']) { const fa = this.segs['fArm' + sd]; if (fa) for (let i = 0; i < n; i++) C(fa, m, 0.008, len, (i - (n - 1) / 2) * 0.024, 0.305, 0.02, 0.35, 0, 0, 4); } };
    const eyeBall = (x, y, z, r, iris, scl, slit) => { for (const s of [-1, 1]) { E(h, M(scl || 0xf4f0e0, { rough: 0.3 }), s * x, y, z, r, r, r); E(h, M(iris, { rough: 0.25 }), s * x * 1.02, y, z + r * 0.55, r * 0.72, r * 0.72, r * 0.5); const p = slit ? Bx(h, M(0x0a0a0a), slit === 'h' ? r * 0.9 : r * 0.22, slit === 'h' ? r * 0.25 : r * 0.9, 0.006, s * x * 1.03, y, z + r * 0.92) : E(h, M(0x0a0a0a), s * x * 1.03, y, z + r * 0.85, r * 0.3, r * 0.3, r * 0.2); } };
    if (race === 'frogfolk') {   // a wide flat frog head straight on the shoulders, eyes bulging on top, a long mouth, a pale throat and belly, webbed feet
      if (neck) neck.visible = false; hide(of(h, 'ear')); hide(of(h, 'eye')); hide(of(h, 'brow')); hide(of(h, 'nose'));
      if (skull) { skull.position.set(0, 0.13, -0.005); skull.scale.set(1.55, 0.74, 1.3); } if (jaw) { jaw.position.set(0, 0.088, 0.018); jaw.scale.set(1.78, 0.5, 1.42); }
      E(h, paleM, 0, 0.07, 0.04, 0.12, 0.045, 0.1);   // throat
      if (face) {
        const mo = mk(new THREE.TorusGeometry(0.125, 0.006, 4, 14, Math.PI * 0.86), darkM, 0, 0.102, 0.004); mo.rotation.set(Math.PI / 2, 0, Math.PI / 2 - Math.PI * 0.43); mo.scale.set(1.12, 1, 1); h.add(mo);
        for (const s of [-1, 1]) { E(h, skinM, s * 0.085, 0.19, 0.045, 0.058, 0.052, 0.058); E(h, darkM, s * 0.022, 0.152, 0.128, 0.006, 0.004, 0.004); E(h, darkM, s * 0.158, 0.135, -0.005, 0.006, 0.03, 0.03); }   // eye mounds, nostrils, ear drums
        eyeBall(0.088, 0.207, 0.06, 0.042, 0xd8a028, 0x8a6a1a, 'h');
      }
      if (tor && !this.equip.chest) { for (const o of of(tor, 'chest')) o.scale.set(0.8, 0.9, 0.95); for (const o of of(tor, 'waist')) o.scale.set(1.3, 1, 1.25); for (const o of of(tor, 'hips')) o.scale.set(1.22, 1, 1.18); }   // narrow shoulders, a round pot belly
      if (tor && !this.equip.chest) { hide(of(tor, 'chest')); hide(of(tor, 'waist')); E(tor, skinM, 0, 0.27, -0.005, 0.175, 0.29, 0.13, 14); E(tor, skinM, 0, 0.44, -0.01, 0.17, 0.09, 0.1); E(tor, paleM, 0, 0.22, 0.045, 0.15, 0.22, 0.1, 14); for (const [x, y] of [[-0.08, 0.42], [0.09, 0.33], [-0.03, 0.22], [0.06, 0.48]]) E(tor, darkM, x, y, -0.103, 0.035, 0.03, 0.008); }
      for (const sd of ['L', 'R']) { const ft = this.segs['foot' + sd]; if (ft && !this.equip.feet) { Bx(ft, skinM, 0.17, 0.16, 0.014, 0, 0.12, -0.064); for (const i of [-1, 0, 1]) E(ft, skinM, i * 0.075, 0.205, -0.064, 0.022, 0.022, 0.014); }
        const fa = this.segs['fArm' + sd]; if (fa && !this.equip.hands) for (const i of [-1, 0, 1]) E(fa, skinM, i * 0.028, 0.305, 0.012, 0.016, 0.016, 0.016);
        const th = this.segs['thigh' + sd]; if (th && !this.equip.legs) { E(th, skinM, 0, 0.2, 0.005, 0.085, 0.2, 0.085); E(th, darkM, 0.03, 0.25, -0.08, 0.03, 0.04, 0.008); } }
    } else if (race === 'reptilian') {   // a long lizard snout and jaw, slit eyes on the sides, a crest of spines down the head and back, scaled belly, claws
      hide(of(h, 'ear')); hide(of(h, 'nose')); hide(of(h, 'brow')); hide(of(h, 'eye'));
      if (skull) skull.scale.set(0.86, 0.9, 1.02); if (jaw) { jaw.position.set(0, 0.1, 0.03); jaw.scale.set(0.8, 0.62, 1.1); }
      E(h, skinM, 0, 0.142, 0.14, 0.054, 0.042, 0.15); E(h, darkM, 0, 0.1, 0.12, 0.05, 0.022, 0.14);   // snout, lower jaw
      if (face) { for (const s of [-1, 1]) { E(h, darkM, s * 0.016, 0.158, 0.275, 0.007, 0.005, 0.005); Bx(h, darkM, 0.04, 0.014, 0.05, s * 0.05, 0.215, 0.07).rotation.z = s * 0.25; } eyeBall(0.07, 0.188, 0.068, 0.024, 0xe0c020, 0, 'v');
        for (let i = 0; i < 5; i++) for (const s of [-1, 1]) C(h, M(0xf0ead8), 0.005, 0.018, s * 0.03, 0.117, 0.24 - i * 0.032, Math.PI, 0, 0, 3); }
      if (!hat) for (let i = 0; i < 6; i++) C(h, darkM, 0.016, 0.05 + (i < 3 ? 0.02 : 0), 0, 0.29 - i * 0.025, 0.06 - i * 0.04, -0.5 - i * 0.18, 0, 0, 4);
      if (tor && !shirt) { for (let i = 0; i < 7; i++) C(tor, darkM, 0.018, 0.06, 0, 0.5 - i * 0.065, -0.115, -1.0, 0, 0, 4); for (let i = 0; i < 5; i++) Bx(tor, paleM, 0.16 - Math.abs(i - 2) * 0.012, 0.035, 0.01, 0, 0.14 + i * 0.07, 0.1); }
      claws(3, 0.045, M(0x2a2420));
      for (const sd of ['L', 'R']) { const ft = this.segs['foot' + sd]; if (ft && !this.equip.feet) for (const i of [-1, 0, 1]) C(ft, M(0x2a2420), 0.01, 0.05, i * 0.028, 0.18, -0.03, 0, 0, 0, 4); }
    } else if (race === 'troglodyte') {   // a cave dweller: heavy bony brow and head ridges, big milky eyes, a flat pug nose, an underbite with fangs, warty hide, long claws
      hide(of(h, 'nose')); hide(of(h, 'eye')); hide(of(h, 'brow'));
      if (skull) skull.scale.set(1.08, 0.98, 1.0); if (jaw) { jaw.position.set(0, 0.098, 0.03); jaw.scale.set(1.12, 0.85, 1.05); }
      E(h, darkM, 0, 0.212, 0.08, 0.1, 0.025, 0.04); if (!hat) for (let i = 0; i < 4; i++) E(h, darkM, 0, 0.29 - i * 0.012, 0.05 - i * 0.05, 0.024, 0.018, 0.03);   // brow, head ridge
      if (face) { eyeBall(0.045, 0.185, 0.088, 0.028, 0xc8d0d4, 0, null); E(h, darkM, 0, 0.148, 0.112, 0.035, 0.022, 0.02); for (const s of [-1, 1]) { E(h, M(0x1a1410), s * 0.013, 0.145, 0.128, 0.008, 0.008, 0.006); C(h, M(0xe8e0c8), 0.008, 0.035, s * 0.035, 0.13, 0.105, 0, 0, 0, 4); } }
      if (!hat) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) E(h, darkM, s * (0.06 + i * 0.02), 0.24 - i * 0.03, -0.02 - i * 0.02, 0.014, 0.012, 0.014);
      if (tor && !shirt) for (let i = 0; i < 6; i++) E(tor, darkM, 0, 0.48 - i * 0.07, -0.11, 0.03, 0.022, 0.025);
      claws(3, 0.07, M(0x2a2420));
    } else if (race === 'goblin') {   // a long crooked nose, big yellow eyes, a wide toothy grin
      hide(of(h, 'nose')); hide(of(h, 'eye'));
      if (jaw) jaw.scale.set(0.8, 0.7, 0.95);
      if (face) { const n = C(h, skinM, 0.024, 0.11, 0, 0.152, 0.155, 1.75, 0, 0, 6); n.scale.set(1, 1, 0.8); eyeBall(0.045, 0.19, 0.088, 0.024, 0xd8c030, 0, null); Bx(h, M(0x2a1a14), 0.07, 0.012, 0.01, 0, 0.098, 0.096); for (let i = -2; i <= 2; i++) C(h, M(0xe8e0b8), 0.005, 0.014, i * 0.013, 0.104, 0.1, Math.PI, 0, 0, 3); }
    } else if (race === 'orc') {   // a heavy brow, a broad flat nose, a jutting underbite under the tusks, a hump of shoulder muscle
      if (jaw) { jaw.position.set(0, 0.1, 0.03); jaw.scale.set(1.05, 0.92, 1.05); } hide(of(h, 'nose'));
      if (face) { E(h, darkM, 0, 0.212, 0.082, 0.088, 0.02, 0.032); E(h, skinM, 0, 0.158, 0.11, 0.026, 0.022, 0.02); for (const s of [-1, 1]) E(h, darkM, s * 0.012, 0.15, 0.124, 0.006, 0.005, 0.004); }
      if (tor && !shirt) for (const s of [-1, 1]) E(tor, skinM, s * 0.1, 0.5, -0.03, 0.1, 0.07, 0.09);
    } else if (race === 'dwarf') {   // always bearded: a long braided beard down the chest, a big nose, bushy brows
      if (face && !L.hideFace) { const hm = M(this.app.hair); E(h, hm, 0, 0.085, 0.04, 0.095, 0.075, 0.08); const bd = C(h, hm, 0.075, 0.2, 0, -0.04, 0.075, Math.PI, 0, 0, 7); bd.scale.set(1, 1, 0.55); for (let i = 0; i < 3; i++) E(h, M(0xb08a3a, { metal: 1, rough: 0.4 }), 0, 0.03 - i * 0.045, 0.1 - i * 0.008, 0.012, 0.01, 0.012); E(h, M(mix(sk, 0xd06050, 0.25)), 0, 0.15, 0.115, 0.024, 0.024, 0.022); for (const s of [-1, 1]) E(h, hm, s * 0.042, 0.22, 0.098, 0.032, 0.013, 0.014); }
    } else if (race === 'giant') {   // a jutting brow and a big square jaw
      if (jaw) { jaw.position.set(0, 0.1, 0.025); jaw.scale.set(1.08, 0.95, 1.05); } if (face) E(h, darkM, 0, 0.212, 0.085, 0.085, 0.02, 0.03);
    } else if (race === 'halfling') {   // round rosy cheeks, curly hair, big hairy bare feet
      if (face) for (const s of [-1, 1]) E(h, M(mix(sk, 0xe07060, 0.3)), s * 0.055, 0.15, 0.085, 0.022, 0.018, 0.012);
      if (!L.hideHair) { const hm = M(this.app.hair); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; E(h, hm, Math.cos(a) * 0.09, 0.25 + Math.sin(i * 1.7) * 0.02, Math.sin(a) * 0.08 - 0.01, 0.035, 0.03, 0.035); } }
      for (const sd of ['L', 'R']) { const ft = this.segs['foot' + sd]; if (ft && !this.equip.feet) { const hm = M(this.app.hair); for (let i = 0; i < 4; i++) E(ft, hm, (i % 2 - 0.5) * 0.04, 0.04 + i * 0.03, 0.01, 0.03, 0.025, 0.018); } }
    } else if (race === 'elf') {   // a narrow jaw, high cheekbones, sharp swept brows
      if (jaw) jaw.scale.set(0.74, 0.78, 0.92); if (skull) skull.scale.set(0.9, 1.12, 1.0);
      for (const b of of(h, 'brow')) b.rotation.z *= 3;
    } else if (race === 'vampire') {   // pointed ears, fangs, red eyes and a widow's peak
      for (const e of of(h, 'ear')) e.scale.set(0.4, 1.4, 0.9);
      if (face) { hide(of(h, 'eye')); for (const s of [-1, 1]) { C(h, M(0xf4f0e4), 0.006, 0.026, s * 0.016, 0.108, 0.098, Math.PI, 0, 0, 4); E(h, new THREE.MeshBasicMaterial({ color: 0xe02a2a }), s * 0.04, 0.19, 0.094, 0.016, 0.013, 0.012); E(h, M(0x1a0808), s * 0.04, 0.19, 0.106, 0.005, 0.009, 0.004); } }
    } else if (race === 'werewolf') {   // in human shape: thick sideburns and amber eyes
      if (face) { hide(of(h, 'eye')); for (const s of [-1, 1]) { E(h, M(this.app.hair), s * 0.088, 0.125, 0.035, 0.014, 0.04, 0.025); E(h, new THREE.MeshBasicMaterial({ color: 0xe0a020 }), s * 0.04, 0.19, 0.094, 0.016, 0.013, 0.012); E(h, M(0x100a04), s * 0.04, 0.19, 0.106, 0.006, 0.008, 0.004); } }
    }
    // helmets, hats, hoods and hair follow the race's skull: stretched, squashed and moved with it
    if (skull) { const H0 = [0.95, 1.1, 1.02], k = [skull.scale.x / H0[0], skull.scale.y / H0[1], skull.scale.z / H0[2]], c = skull.position;
      if (Math.abs(k[0] - 1) + Math.abs(k[1] - 1) + Math.abs(k[2] - 1) + Math.abs(c.y - 0.18) + Math.abs(c.z) > 0.01) for (const o of of(h, 'add').concat(of(h, 'hair'))) { const fr = race === 'frogfolk' && face, kx = fr ? k[0] * 0.8 : k[0], kz = fr ? k[2] * 0.85 : k[2];   // a frog's hat sits on top between and behind its eyes
        o.position.set(c.x + o.position.x * kx, c.y + (o.position.y - 0.18) * k[1] + (fr ? 0.07 : 0), c.z + o.position.z * kz + (fr ? -0.035 : 0)); o.scale.set(o.scale.x * kx, o.scale.y * k[1], o.scale.z * kz); } }
  }
  computeLook() {
    const R = this.race && SHARED.RACES[this.race];
    const L = { skin: this.wolf ? 0x4a3c32 : this.app.skin, hair: this.wolf ? 0x2a2420 : this.app.hair, hairStyle: this.wolf ? 1 : this.app.hairStyle, beard: this.wolf ? false : this.app.beard, paint: { hips: this.wolf ? 0x3e3229 : 0x4a3a2a }, adds: {}, hideHair: !!this.wolf || !!(R && R.bald && !this.wolf), hideFace: !!this.wolf }; if (R && R.bald && !this.wolf) L.beard = false;

    for (const s of SLOT_ORDER) { if (this.horse && s === 'legs') continue; const id = this.equip[s]; if (id && ITEMS[id]) applyItemLook(L, ITEMS[id]); }
    if (R && R.legs) { L.paint.thigh = L.paint.shin = L.paint.hips = R.legs; L.paint.foot = 0x2a2018; }
    return L;
  }
  calcArmor() {
    const a = { head: 0, torso: 0, arms: 0, legs: 0 }; let w = 0;
    for (const s in this.equip) { const id = this.equip[s]; if (!id) continue; const d = ITEMS[id]; if (!d) continue; const kk = SHARED.armorK(this.race, s); if (d.armor) for (const k in d.armor) a[k] += d.armor[k] * kk; w += (d.weight || 0) * kk; }
    for (const k in a) a[k] = Math.min(0.85, a[k]); this.armor = a; this.weight = Math.min(0.45, w);
  }
  recalcMissing() { this.missingJ.clear(); this.missingS.clear(); for (const p of this.missing) { for (const j of PIECES[p].j) this.missingJ.add(j); for (const s of PIECES[p].s) this.missingS.add(s); } }
  rebuild() {
    for (const k in this.segs) { this.scene.remove(this.segs[k]); disposeMerged(this.segs[k]); } this.segs = {};
    if (this.weaponObj) { this.scene.remove(this.weaponObj); this.weaponObj = null; }
    if (this.offObj) { this.scene.remove(this.offObj); this.offObj = null; }
    this.recalcMissing(); const L = this.computeLook(); this._look = L;
    const B = this.body || SHARED.bodyOf(null), k = this.sc;
    for (const s in SEG_DEFS) { if (this.missingS.has(s)) continue; const b = segBase(s); if ((this.horse || B.noLegs) && (b === 'thigh' || b === 'shin' || b === 'foot')) continue; const g = buildSegment(s, L, false); this.scene.add(g); this.segs[s] = g;
      if (this.shaped) { const len = b === 'torso' ? B.torso : b === 'head' ? B.head : b === 'uArm' || b === 'fArm' ? B.arm : b === 'foot' ? B.foot : B.leg, th = b === 'head' ? B.head : b === 'foot' ? Math.sqrt(B.foot) * B.girth : B.girth; g.scale.set(k * th * (b === 'torso' ? B.wide / B.girth * Math.sqrt(B.girth) : 1), k * len, k * th); } }
    this.raceBits(); this.dressHorse();
    // each body part's small pieces (eyes, hair, trims...) become one mesh per look: a third of the draw calls
    for (const sg in this.segs) mergeGroup(this.segs[sg]);
    const md = this.mainDef;
    if (md && this.hasRightHand() && !((md.wtype === 'bow' || md.wtype === 'xbow') && !this.hasLeftHand())) { this.weaponObj = buildItemModel(this.equip.main); this.scene.add(this.weaponObj); if (this.sc !== 1) this.weaponObj.scale.setScalar(this.sc); }
    if (this.offDef && this.hasLeftHand() && !(md && md.twoH)) { this.offObj = buildItemModel(this.equip.off); this.scene.add(this.offObj); if (this.sc !== 1) this.offObj.scale.setScalar(this.sc); }
    const back = this.equip.back && ITEMS[this.equip.back];
    if (back && back.cape) { if (!this.cape || this.cape.def !== back) { if (this.cape) this.cape.dispose(); this.cape = new Cape(this, back); } }
    else if (this.cape) { this.cape.dispose(); this.cape = null; }
    this.calcArmor();
    if (this.charred) this.applyCharred();
  }
  snap() {
    const f = _pf.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = _pr.set(-f.z, 0, f.x);
    for (const ft of this.feet) { ft.cur.set(this.pos.x + r.x * ft.side * 0.11, 0, this.pos.z + r.z * ft.side * 0.11); ft.t = 1; ft.lift = 0; }
    this.pose(0); for (const n of JOINTS) { this.prevJ[n].copy(this.joints[n]); this.jVel[n].set(0, 0, 0); }
  }
  dispose() {
    for (const k in this.segs) { this.scene.remove(this.segs[k]); disposeMerged(this.segs[k]); } this.segs = {};
    if (this.weaponObj) this.scene.remove(this.weaponObj); if (this.offObj) this.scene.remove(this.offObj);
    if (this.horse) { this.scene.remove(this.horse.root); this.horse.gone = true; } if (this.cape) this.cape.dispose(); if (this.ring) this.scene.remove(this.ring); if (this.tele) this.scene.remove(this.tele); if (this.carryObj) this.scene.remove(this.carryObj); if (this.tag) this.scene.remove(this.tag); if (this.blob) { scene.remove(this.blob); this.blob = null; }
    this.gone = true;
  }
  /* ---------- per-frame ---------- */
  update(dt) {
    if (this.gone) return;
    if (this.state === 'active') {
      if (this.frozen > 0) { this.frozen -= dt; if (this.frozen <= 0) this.unfreeze(); else { this.vel.set(0, 0, 0); for (const n of JOINTS) this.jVel[n].set(0, 0, 0); this.effects(dt); return; } }
      this.move(dt); this.updateCombat(dt); this.pose(dt);
    } else if (this.state === 'kd') { this.vel.set(0, 0, 0); this.pose(dt);   // a centaur knocked down: no ragdoll, the whole body is posed going down together
    } else if (this.state === 'getup') {
      this.gu.t += dt / 0.7; this.vel.set(0, 0, 0); this.pose(dt);
      const t = ease(this.gu.t); for (const n of JOINTS) if (this.gu.from[n]) this.joints[n].lerpVectors(this.gu.from[n], this.joints[n], t);
      if (this.gu.t >= 1) { this.state = 'active'; this.gu = null; }
    } else if (this.state === 'ragdoll') {
      this.ragT -= dt;
      if (this.downed && this.alive) { this.writheT -= dt; if (this.writheT < 0) { this.writheT = rand(0.3, 0.9); this.rag.impulse([pick(['haL', 'haR', 'headTop', 'ftL', 'ftR'])], new V3(rand(-2, 2), rand(1, 3), rand(-2, 2))); if (Math.random() < 0.4) SFX.scream(this.joints.neck, this.voice * 0.9, this.race); } }
      if (!this.downed && this.alive && this.ragT <= 0 && (this.rag.asleep || this.ragT < -1.2)) this.getUp();
    } else if (this.state === 'dead') { this.deadT += dt; }
    this.effects(dt);
  }
  effects(dt) {
    for (const s of this.stumps) {
      s.t -= dt; if (s.t <= 0) continue; const jp = this.joints[s.j], fr = this.joints[STUMP_FROM[s.j]];
      if (!jp || !fr) continue;
      if (Math.random() < dt * 45 * (0.3 + s.t / s.max)) { _v9.subVectors(jp, fr).normalize(); Blood.spurt(jp, _v9, 0.5 + 0.8 * Math.max(0, Math.sin(G.time * 9))); }
    }
    if (this.alive && this.bleed > 0 && !this.net) { this.hp -= this.bleed * dt; if (this.hp <= 0) this.die(this.lastHitBy, null, null); }
    if (this.burning > 0) {
      this.burning -= dt;
      if (Math.random() < dt * 30) { const j = this.joints[pick(['pelvis', 'neck', 'shL', 'shR', 'knL', 'knR', 'headTop'])]; if (j) FXB.spawn(j, rand(-0.3, 0.3), rand(0.8, 2), rand(-0.3, 0.3), pick([0xff7a1a, 0xffa030, 0xff4a10]), rand(0.3, 0.6), -2); }
      if (this.alive && !this.net) { this.hp -= 9 * dt; if (this.ai && this.ai.fear) this.ai.fear(this.pos, 1); if (this.hp <= 0) this.die(this.lastHitBy, null, null); }
    }
    if (!this.alive && !this.pooled && this.rag && this.rag.asleep) { this.pooled = true; const p = this.rag.pts.pelvis || this.rag.pts.neck; if (p) Decals.pool(p.p.x, p.p.z, rand(0.45, 0.9)); }
  }
  move(dt) {
    const d = this.desired; const acc = (this.isPlayer ? 22 : 15) * (1 - this.weight * 0.5);
    const dvx = d.x - this.vel.x, dvz = d.z - this.vel.z; const dl = Math.hypot(dvx, dvz), mx = acc * dt;
    if (dl > mx) { this.vel.x += dvx / dl * mx; this.vel.z += dvz / dl * mx; } else { this.vel.x = d.x; this.vel.z = d.z; }
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const tr = (this.combat.st === 'strike' ? 4 : 11) * dt; const da = angWrap(this.faceYaw - this.yaw); this.yaw += clamp(da, -tr, tr);
    this.springs(dt);
  }
  springs(dt) {
    if (dt > 0) {
      const ax = (this.vel.x - this.lastVel.x) / dt, az = (this.vel.z - this.lastVel.z) / dt; this.lastVel.copy(this.vel);
      const ltx = clamp(this.vel.x * 0.04 + ax * 0.01, -0.5, 0.5), ltz = clamp(this.vel.z * 0.04 + az * 0.01, -0.5, 0.5);
      this.leanV.x += ((ltx - this.lean.x) * 80 - this.leanV.x * 11) * dt; this.leanV.z += ((ltz - this.lean.z) * 80 - this.leanV.z * 11) * dt;
      this.lean.x += this.leanV.x * dt; this.lean.z += this.leanV.z * dt; this.lean.y = 0;
      if (this.lean.length() > 0.8) this.lean.setLength(0.8);
      this.pOffV.x += (-this.pOff.x * 140 - this.pOffV.x * 13) * dt; this.pOffV.y += (-this.pOff.y * 140 - this.pOffV.y * 13) * dt; this.pOffV.z += (-this.pOff.z * 140 - this.pOffV.z * 13) * dt;
      this.pOff.addScaledVector(this.pOffV, dt); if (this.pOff.length() > 0.25) this.pOff.setLength(0.25);
    }
    this.crouch += (this.crouchT - this.crouch) * Math.min(1, dt * 8);
    this.combatT -= dt;
  }
  netUpdate(dt) {
    if (this.gone) return;
    if (this.state === 'active') { if (this.frozen > 0) return; this.springs(dt); this.pose(dt); }
    else if (this.state === 'kd') { this.vel.set(0, 0, 0); this.pose(dt); }
    else if (this.state === 'getup') {
      this.gu.t += dt / 0.7; this.vel.set(0, 0, 0); this.springs(dt); this.pose(dt);
      const t = ease(this.gu.t); for (const n of JOINTS) if (this.gu.from[n]) this.joints[n].lerpVectors(this.gu.from[n], this.joints[n], t);
      if (this.gu.t >= 1) { this.state = 'active'; this.gu = null; }
    } else if (this.state === 'ragdoll' && this.downed && this.alive) {
      this.writheT -= dt; if (this.writheT < 0) { this.writheT = rand(0.3, 0.9); this.rag.impulse([pick(['haL', 'haR', 'headTop', 'ftL', 'ftR'])], new V3(rand(-2, 2), rand(1, 3), rand(-2, 2))); }
    } else if (this.state === 'dead') this.deadT += dt;
    this.effects(dt);
  }
  setCarry(cv) {
    const key = cv ? cv.type + cv.n + (cv.wood || '') : '';
    if (key === this.carryKey) return; this.carryKey = key; this.carry = cv;
    if (this.carryObj) { this.scene.remove(this.carryObj); this.carryObj = null; }
    if (!cv) return;
    const g = new THREE.Group();
    if (cv.type === 'log') for (let i = 0; i < cv.n; i++) { const l = resourceModel('log_' + (cv.wood || 'oak')); if (i) { l.position.y += 0.2; l.position.z -= 0.04; l.rotation.y += 0.08; } g.add(l); }
    else for (let i = 0; i < cv.n; i++) { const b = mk(cyl(0.018, 0.024, 0.95, 5), mat(0x6a4a30)); b.rotation.z = Math.PI / 2 + rand(-0.12, 0.12); b.rotation.y = rand(-0.15, 0.15); b.position.set(rand(-0.06, 0.06), 0.03 + Math.floor(i / 4) * 0.04, (i % 4) * 0.04 - 0.06); g.add(b); }
    this.scene.add(g); this.carryObj = g;
  }
  applyImpulse(dir, mag) {
    if (this.state !== 'active') return;
    this.leanV.x += dir.x * mag * 0.9; this.leanV.z += dir.z * mag * 0.9;
    this.pOffV.x += dir.x * mag * 0.25; this.pOffV.z += dir.z * mag * 0.25; this.pOffV.y -= mag * 0.08;
    this.vel.x += dir.x * mag * 0.45; this.vel.z += dir.z * mag * 0.45;
  }
  /* ---------- procedural pose ---------- */
  pose(dt) {
    const J = this.joints;
    const f = _pf.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = _pr.set(-f.z, 0, f.x);
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * (2 + speed * 2.2);
    const gk = dt > 0 ? 1 - Math.exp(-dt * 14) : 1, gT = (this.groundY || 0) + (this.waveY || 0); this.gyS += (gT - this.gyS) * gk; if (Math.abs(gT - this.gyS) > 1.6) this.gyS = gT; const G0 = this.gyS;
    if (this.horse) this.stepHorse(dt);
    const GR = this.grab && this.alive && this.state === 'active' ? this.grabPose(f, r, G0) : null;
    const CE = !GR && this.horse && (this.state === 'active' || this.state === 'getup' || this.state === 'kd' || this.state === 'down') ? this.centaurPose(f) : null;
    const CL = !CE && this.climbU >= 0 && this.climbData ? this.climbPose(this.climbU) : null;
    const RO = !CE && !CL && this.rollU >= 0 ? this.rollPose(this.rollU, f, r, G0) : null;
    const RI = !CL && !RO && this.mountC && !this.mountC.gone ? this.ridePose() : null, SL = !CL && !RO && !RI && this.sleeping ? this.sleepPose(f, r) : null, SW = !CL && !RO && !RI && !SL && this.swimming ? this.swimPose(f, r) : null;
    const cs = this.crouch;
    const hipH = 0.85 - cs * 0.38 - Math.min(speed, 6) * 0.022 - 0.03 * Math.min(speed / 5, 1) * (0.5 + 0.5 * Math.cos(this.phase * 2));
    const extra = cs * 0.6 + this.atkLean;
    const tu = _pu.set(this.lean.x + f.x * extra, 1, this.lean.z + f.z * extra).normalize();
    J.pelvis.set(this.pos.x + this.pOff.x, hipH + this.pOff.y + (this.airY || 0) + G0, this.pos.z + this.pOff.z);
    const SP = GR || CE || CL || RO || RI || SL || SW; if (SP) { tu.copy(SP.tu); J.pelvis.copy(SP.pel); }
    const tw = this.twist;
    const rT = _prT.copy(r).multiplyScalar(Math.cos(tw)).addScaledVector(f, -Math.sin(tw)); rT.addScaledVector(tu, -rT.dot(tu)).normalize();
    const fT = _pfT.crossVectors(tu, rT);
    J.neck.copy(J.pelvis).addScaledVector(tu, 0.55);
    J.shL.copy(J.neck).addScaledVector(tu, -0.065).addScaledVector(rT, -0.19);
    J.shR.copy(J.neck).addScaledVector(tu, -0.065).addScaledVector(rT, 0.19);
    J.sternum.copy(J.pelvis).addScaledVector(tu, 0.3).addScaledVector(fT, 0.12);
    { const hr2 = (SP && SP.kR) || r; J.hipL.copy(J.pelvis).addScaledVector(hr2, -0.1); J.hipR.copy(J.pelvis).addScaledVector(hr2, 0.1); }
    const hu = _ph.copy(tu).addScaledVector(fT, this.cower ? 0.5 : 0).normalize();
    const hf = _phf.copy(f).multiplyScalar(0.6).addScaledVector(fT, 0.4); hf.addScaledVector(hu, -hf.dot(hu)).normalize();
    J.headTop.copy(J.neck).addScaledVector(hu, 0.27); J.face.copy(J.neck).addScaledVector(hu, 0.15).addScaledVector(hf, 0.12);
    this._f.copy(f); this._tu.copy(tu); this._rT.copy(rT); this._fT.copy(fT);
    // legs
    if (!SP) this.stepFeet(dt, f, r, speed);
    for (const ft of this.feet) {
      const L = ft.side < 0; const hip = L ? J.hipL : J.hipR, kn = L ? J.knL : J.knR, an = L ? J.ftL : J.ftR, to = L ? J.toL : J.toR;
      let tx = ft.cur.x, tz = ft.cur.z; const onBox = this.preview || this.swimming || gT - GH(this.pos.x, this.pos.z) > 0.08; let ty = 0.075 + ft.lift + (onBox ? G0 : G0 + clamp(GH(tx, tz) - GH(this.pos.x, this.pos.z), -0.45, 0.45)); let kick = 0;
      if (!L && this.kickT >= 0) { kick = Math.sin(Math.PI * clamp(this.kickT / 0.42, 0, 1)); tx = lerp(tx, this.pos.x + f.x * 0.74, kick); tz = lerp(tz, this.pos.z + f.z * 0.74, kick); ty = lerp(ty, 0.62, kick); }
      if ((this.airY || 0) > 0.03 && !SP) { tx = this.pos.x + r.x * ft.side * 0.12 + f.x * (L ? 0.08 : -0.04); tz = this.pos.z + r.z * ft.side * 0.12 + f.z * (L ? 0.08 : -0.04); ty = 0.075 + this.airY * 0.9 + 0.13 + G0; ft.cur.set(tx, 0, tz); ft.t = 1; ft.lift = 0; }
      if (SP) { const q = L ? SP.ftL : SP.ftR; tx = q.x; ty = q.y; tz = q.z; ft.cur.set(tx, 0, tz); ft.t = 1; ft.lift = 0; }
      _pt.set(tx, ty, tz); if (SP) _pp.copy(SP.knee).addScaledVector(SP.kR || r, ft.side * (SP.kOut || 0.15)); else _pp.copy(f).addScaledVector(r, ft.side * 0.15).addScaledVector(UP, 0.1);
      ik2(hip, _pt, 0.41, 0.41, _pp, kn, an);
      const ff = _pff.copy(f).addScaledVector(r, ft.side * 0.18).normalize();
      to.copy(an).addScaledVector(ff, 0.17).addScaledVector(UP, -0.045 - ft.lift * 0.25 + kick * 0.12);
    }
    // arms
    this.poseHands(dt, f, r, tu, fT, rT, speed);
    if (SP && SP.haL) { if (SP.hw >= 1) { this.hL.copy(SP.haL); this.hR.copy(SP.haR); } else { this.hL.lerp(SP.haL, SP.hw); this.hR.lerp(SP.haR, SP.hw); } }
    _pp.copy(tu).multiplyScalar(-0.6).addScaledVector(fT, -0.35).addScaledVector(rT, -0.5); ik2(J.shL, this.hL, 0.28, 0.28, _pp, J.elL, J.haL);
    _pp.copy(tu).multiplyScalar(-0.6).addScaledVector(fT, -0.35).addScaledVector(rT, 0.5); ik2(J.shR, this.hR, 0.28, 0.28, _pp, J.elR, J.haR);
    if (dt > 0) for (const n of JOINTS) this.jVel[n].subVectors(J[n], this.prevJ[n]).multiplyScalar(1 / dt);
  }
  climbPose(u) {
    const cl = this.climbData, E = _cE.set(cl.ex, cl.top, cl.ez), d = _cD.set(cl.dx, 0, cl.dz), rr = _cR.set(-cl.dz, 0, cl.dx), o = this._cp || (this._cp = { pel: new V3(), tu: new V3(), ftL: new V3(), ftR: new V3(), haL: new V3(), haR: new V3(), knee: new V3(), hw: 1 });
    const top = cl.top, hy = Math.max(cl.y0, top - 0.8), hx = cl.ex - cl.dx * 0.32, hz = cl.ez - cl.dz * 0.32;
    o.haL.copy(E).addScaledVector(rr, -0.21).addScaledVector(d, 0.06).setY(top + 0.03); o.haR.copy(E).addScaledVector(rr, 0.21).addScaledVector(d, 0.06).setY(top + 0.03);
    o.hw = Math.min(1, u / 0.14); o.knee.copy(d).addScaledVector(UP, 0.6);
    if (u < 0.5) {
      const k = SH_ease(u / 0.5), kk = Math.min(1, u / 0.18), fy = cl.y0 + (hy - cl.y0) * k;
      o.pel.set(cl.x0 + (hx - cl.x0) * kk, fy + 0.85 - 0.08 * Math.sin(Math.PI * k), cl.z0 + (hz - cl.z0) * kk);
      o.tu.copy(UP).addScaledVector(d, 0.18).normalize();
      const st = Math.sin(k * Math.PI * 2) * 0.14;
      o.ftL.copy(E).addScaledVector(d, -0.2).addScaledVector(rr, -0.12).setY(Math.max(cl.y0 + 0.075, fy + 0.1 + st)); o.ftR.copy(E).addScaledVector(d, -0.2).addScaledVector(rr, 0.12).setY(Math.max(cl.y0 + 0.075, fy + 0.1 - st));
      if (kk < 1) { o.ftL.lerp(_cT.set(cl.x0, cl.y0 + 0.075, cl.z0).addScaledVector(rr, -0.11), 1 - kk); o.ftR.lerp(_cT.set(cl.x0, cl.y0 + 0.075, cl.z0).addScaledVector(rr, 0.11), 1 - kk); }
    } else if (u < 0.8) {
      const k = SH_ease((u - 0.5) / 0.3);
      o.pel.set(hx + (cl.ex + cl.dx * 0.15 - hx) * k, hy + 0.85 - 0.08 + (top + 0.5 - (hy + 0.77)) * k, hz + (cl.ez + cl.dz * 0.15 - hz) * k);
      o.tu.copy(UP).addScaledVector(d, 0.18 + 0.9 * Math.sin(Math.PI * k)).normalize();
      o.ftR.copy(E).addScaledVector(d, -0.2 + 0.32 * k).addScaledVector(rr, 0.12).setY(hy + 0.1 + (top + 0.075 - hy - 0.1) * k + 0.25 * Math.sin(Math.PI * k));
      o.ftL.copy(E).addScaledVector(d, -0.18).addScaledVector(rr, -0.12).setY(hy + 0.1 + 0.35 * k);
      o.haL.addScaledVector(d, 0.06 * k); o.haR.addScaledVector(d, 0.06 * k);
    } else {
      const k = SH_ease((u - 0.8) / 0.2), y1 = cl.y1, hop = cl.mode === 'over' ? Math.sin(Math.PI * k) * 0.2 : 0;
      const sx = cl.ex + cl.dx * 0.15, sz = cl.ez + cl.dz * 0.15;
      o.pel.set(sx + (cl.x1 - sx) * k, top + 0.42 + (y1 + 0.85 - top - 0.42) * k + hop, sz + (cl.z1 - sz) * k);
      o.tu.copy(UP).addScaledVector(d, 0.6 * (1 - k)).normalize();
      const fx = cl.x1, fz = cl.z1, fyE = y1 + 0.075;
      o.ftR.copy(E).addScaledVector(d, 0.12).addScaledVector(rr, 0.12).setY(top + 0.075).lerp(_cT.set(fx, fyE, fz).addScaledVector(rr, 0.11), k);
      o.ftL.copy(E).addScaledVector(d, -0.18).addScaledVector(rr, -0.12).setY(top - 0.45).lerp(_cT.set(fx, fyE, fz).addScaledVector(rr, -0.11), Math.min(1, k * 1.3));
      o.hw = 1 - k; o.knee.copy(d).addScaledVector(UP, 0.2);
    }
    return o;
  }
  ridePose() {
    const o = this._rip || (this._rip = { pel: new V3(), tu: new V3(), ftL: new V3(), ftR: new V3(), haL: new V3(), haR: new V3(), knee: new V3(), hw: 1 });
    if (this.mountC.car) return this.carPose(o, this.mountC);
    const h = this.mountC; h.saddle(o.pel, this.seat || 0); const hf = _cD.set(Math.sin(h.rYaw), 0, Math.cos(h.rYaw)), hr = _cR.set(-hf.z, 0, hf.x);
    if (h.D && h.D.boat && SH.BOATS[h.sp].deck) {   // standing at a ship's wheel, hands on the spokes
      o.tu.copy(UP); for (const [q, sd] of [[o.ftL, -1], [o.ftR, 1]]) q.copy(o.pel).addScaledVector(hr, sd * 0.13).addScaledVector(UP, -0.9);
      for (const [q, sd] of [[o.haL, -1], [o.haR, 1]]) q.copy(o.pel).addScaledVector(hf, 0.42).addScaledVector(UP, 0.2).addScaledVector(hr, sd * 0.32);
      o.hw = this.armed === false ? 1 : 0; o.knee.copy(hf); o.kOut = 0.05; (o.kR || (o.kR = new V3())).copy(hr); return o; }
    if (h.D && h.D.boat) {   // sitting on a thwart: knees up, feet on the bottom boards, hands out on the oars or the tiller
      const row = h.sp === 'rowboat' && !this.seat, sw = row ? Math.sin((h.oarPh || 0) * 3.2) : 0; o.tu.copy(UP).addScaledVector(hf, row ? -0.05 + sw * 0.22 : 0.05).normalize();
      for (const [q, sd] of [[o.ftL, -1], [o.ftR, 1]]) q.copy(o.pel).addScaledVector(hf, 0.5).addScaledVector(hr, sd * 0.16).addScaledVector(UP, -0.32);
      for (const [q, sd] of [[o.haL, -1], [o.haR, 1]]) q.copy(o.pel).addScaledVector(hf, row ? 0.35 + sw * 0.18 : 0.3).addScaledVector(UP, row ? 0.22 : 0.15).addScaledVector(hr, sd * (row ? 0.32 : 0.12));
      o.hw = this.armed === false ? 1 : 0; o.knee.copy(hf).addScaledVector(UP, 0.6); o.kOut = 0.2; (o.kR || (o.kR = new V3())).copy(hr); return o; }
    o.tu.copy(UP).addScaledVector(hf, 0.05 + 0.14 * clamp((h.speed || 0) / 8, 0, 1)).normalize();
    const bw = (h.D && h.D.bw || 0.3) + 0.24; for (const [q, sd] of [[o.ftL, -1], [o.ftR, 1]]) q.copy(o.pel).addScaledVector(hr, sd * bw).addScaledVector(UP, -0.6).addScaledVector(hf, 0.1);
    o.haL.copy(o.pel).addScaledVector(hf, 0.42).addScaledVector(UP, 0.3).addScaledVector(hr, -0.1); o.haR.copy(o.pel).addScaledVector(hf, 0.42).addScaledVector(UP, 0.3).addScaledVector(hr, 0.1);
    o.hw = this.armed === false ? 1 : 0; o.knee.copy(hf).addScaledVector(UP, 0.3); o.kOut = 1.0; (o.kR || (o.kR = new V3())).copy(hr); return o;
  }
  /* City: sat in a car seat. Back against the seat (it leans with the model), thighs along the cushion, feet flat in the
     footwell, the driver's hands on the wheel (turning with it), a passenger's on their lap. */
  carPose(o, h) {
    const v = h.view; if (!v) { h.gone = true; return o; }
    const K = v.K, s = K.seats[h.seatN] || K.seats[0], front = h.seatN < 2;
    h.local(o.pel, s[0], s[1], s[2]);
    const yw = v.yaw, hf = _cD.set(Math.sin(yw), 0, Math.cos(yw)), hr = _cR.set(-hf.z, 0, hf.x);
    o.tu.copy(UP).addScaledVector(hf, -Math.sin(K.recline * 0.8)).normalize();
    const fz = s[2] + (front ? K.foot : K.foot * 0.75) + 0.08, fy = K.sill + 0.09;
    h.local(o.ftL, s[0] + 0.13, fy, fz); h.local(o.ftR, s[0] - 0.13, fy, fz);
    if (h.seatN === 0) { const g = v.grips(h._g); o.haR.copy(g[0]); o.haL.copy(g[1]); }
    else { h.local(o.haL, s[0] + 0.14, s[1] + 0.06, s[2] + 0.3); h.local(o.haR, s[0] - 0.14, s[1] + 0.06, s[2] + 0.3); }
    o.hw = 1; o.knee.copy(hf).addScaledVector(UP, 0.9); o.kOut = 0.12; (o.kR || (o.kR = new V3())).copy(hr); this.yaw = yw; this.faceYaw = yw;
    return o;
  }
  swimPose(f, r) {
    const o = this._swp || (this._swp = { pel: new V3(), tu: new V3(), ftL: new V3(), ftR: new V3(), haL: new V3(), haR: new V3(), knee: new V3(), hw: 1 });
    const mv = Math.hypot(this.vel.x, this.vel.z) > 0.3, t = G.time * (mv ? 5 : 2.2), wl = SHARED.WL;
    o.pel.set(this.pos.x, wl - 0.26 + Math.sin(t * 0.5) * 0.03, this.pos.z);
    o.tu.copy(f).multiplyScalar(mv ? 0.9 : 0.35).addScaledVector(UP, mv ? 0.5 : 0.95).normalize();
    for (const [q, sd] of [[o.ftL, -1], [o.ftR, 1]]) { q.copy(o.pel).addScaledVector(f, mv ? -0.78 : -0.25).addScaledVector(r, sd * 0.13); q.y = wl - (mv ? 0.5 : 1.0) + Math.sin(t * 1.6 + (sd > 0 ? 0 : Math.PI)) * 0.12; }
    for (const [q, sd] of [[o.haL, -1], [o.haR, 1]]) { const a = t + (sd > 0 ? 0 : Math.PI); q.copy(o.pel).addScaledVector(f, (mv ? 0.6 : 0.3) + 0.22 * Math.cos(a)).addScaledVector(r, sd * (mv ? 0.26 : 0.38)); q.y = wl - 0.04 + 0.14 * Math.sin(a); }
    const fight = this.combat && this.combat.st !== 'idle'; if (fight) o.tu.copy(f).multiplyScalar(0.2).addScaledVector(UP, 1).normalize();
    o.hw = fight ? 0 : 1; o.knee.copy(f).multiplyScalar(-0.3).addScaledVector(UP, -0.6); return o;
  }
  /* vampire grab: hands on the victim's shoulders and a lunge to the neck, or a body held up to drink from */
  grabPose(f, r, G0) {
    const g = this.grab, o = this._grp || (this._grp = { pel: new V3(), tu: new V3(), ftL: new V3(), ftR: new V3(), haL: new V3(), haR: new V3(), knee: new V3(), hw: 1 });
    if (G.time > g.t0 + g.dur + 1) { this.grab = null; return null; }
    const u = clamp((G.time - g.t0) / g.dur, 0, 1), tc = g.c, bite = g.kind === 'bite';
    const lean = bite ? 0.25 + 0.45 * Math.sin(Math.min(1, u / 0.75) * Math.PI * 0.5) * (u > 0.85 ? (1 - u) / 0.15 : 1) : 0.32 + 0.06 * Math.sin(G.time * 7);
    o.pel.set(this.pos.x - f.x * 0.04, G0 + 0.8, this.pos.z - f.z * 0.04); o.tu.copy(UP).addScaledVector(f, lean).normalize();
    for (const [q, sd] of [[o.ftL, -1], [o.ftR, 1]]) q.set(this.pos.x + r.x * sd * 0.14 - f.x * (sd > 0 ? 0.12 : -0.05), G0 + 0.075, this.pos.z + r.z * sd * 0.14 - f.z * (sd > 0 ? 0.12 : -0.05));
    if (bite && tc && tc.joints && tc.joints.shL && !tc.beast) { o.haL.copy(tc.joints.shL); o.haR.copy(tc.joints.shR); }
    else { const fx = this.pos.x + f.x * 0.42, fz = this.pos.z + f.z * 0.42; o.haL.set(fx - r.x * 0.17, G0 + 1.08, fz - r.z * 0.17); o.haR.set(fx + r.x * 0.17, G0 + 1.02, fz + r.z * 0.17); }
    o.hw = 1; o.knee.copy(f).addScaledVector(UP, 0.3); return o;
  }
  /* a body being drunk from hangs in the vampire's arms */
  holdCorpse() {
    const g = this.grab; if (!g || g.kind !== 'consume' || !g.c || !g.c.rag) return; const R = g.c.rag, f = this._f, gy = this.gyS || 0;
    const pin = (n, x, y, z) => { const P = R.pts[n]; if (!P) return; P.p.set(x, y, z); P.o.copy(P.p); };
    const rx = -f.z, rz = f.x; pin('neck', this.pos.x + f.x * 0.42 + rx * 0.05, gy + 1.42, this.pos.z + f.z * 0.42 + rz * 0.05); pin('pelvis', this.pos.x + f.x * 0.5 + rx * 0.42, gy + 0.98, this.pos.z + f.z * 0.5 + rz * 0.42); R.wake(); if (Math.random() < 0.12) Blood.burst(R.pts.neck ? R.pts.neck.p : this.pos, UP, 3, 0.6);
  }
  sleepPose(f, r) {
    const o = this._slp || (this._slp = { pel: new V3(), tu: new V3(), ftL: new V3(), ftR: new V3(), haL: new V3(), haR: new V3(), knee: new V3(), hw: 1 });
    const br = Math.sin(G.time * 1.3 + this.id) * 0.012; o.pel.set(this.pos.x, 0.64 + br, this.pos.z).addScaledVector(f, -0.22);
    o.tu.copy(f).addScaledVector(UP, 0.1).normalize();
    for (const [q, sd] of [[o.ftL, -1], [o.ftR, 1]]) { q.copy(o.pel).addScaledVector(f, -0.82).addScaledVector(r, sd * 0.12); q.y = 0.6; }
    for (const [q, sd] of [[o.haL, -1], [o.haR, 1]]) q.copy(o.pel).addScaledVector(f, 0.3).addScaledVector(r, sd * 0.12).setY(0.74 + br);
    o.hw = 1; o.knee.copy(UP); return o;
  }
  rollPose(u, f, r, G0) {
    const o = this._rp || (this._rp = { pel: new V3(), tu: new V3(), ftL: new V3(), ftR: new V3(), haL: new V3(), haR: new V3(), knee: new V3(), hw: 1 });
    const a = Math.PI * 2 * Math.min(1, u * 1.08), ca = Math.cos(a), sa = Math.sin(a);
    const w = Math.min(1, Math.sin(Math.PI * Math.min(1, u)) * 2.6);
    o.tu.copy(UP).multiplyScalar(ca).addScaledVector(f, sa).normalize();
    const bf = _cD.copy(f).multiplyScalar(ca).addScaledVector(UP, -sa);
    const ch = 0.42 + 0.36 * Math.max(0, -ca) + G0;
    _cT.set(this.pos.x, ch, this.pos.z).addScaledVector(o.tu, -0.14);
    o.pel.set(this.pos.x, 0.85 + G0 - 0.25 * this.crouch, this.pos.z).lerp(_cT, w);
    o.tu.lerp(UP, 1 - w).normalize();
    for (const [q, sd] of [[o.ftL, -1], [o.ftR, 1]]) {
      q.copy(o.pel).addScaledVector(bf, 0.14).addScaledVector(o.tu, -0.3).addScaledVector(r, sd * 0.12); q.y = Math.max(G0 + 0.07, q.y);
      q.lerp(_cE.set(this.pos.x, G0 + 0.075, this.pos.z).addScaledVector(r, sd * 0.11), 1 - w);
    }
    o.haL.copy(o.pel).addScaledVector(bf, 0.27).addScaledVector(o.tu, 0.1).addScaledVector(r, -0.13); o.haR.copy(o.pel).addScaledVector(bf, 0.27).addScaledVector(o.tu, 0.1).addScaledVector(r, 0.13);
    o.hw = w; o.knee.copy(bf).addScaledVector(o.tu, 0.4);
    return o;
  }
  stepFeet(dt, f, r, speed) {
    this.idleT = speed < 0.2 ? this.idleT + dt : 0;
    for (const ft of this.feet) {
      if (ft.t < 1) {
        ft.t = Math.min(1, ft.t + dt / ft.dur); ft.cur.lerpVectors(ft.from, ft.to, ease(ft.t)); ft.lift = Math.sin(Math.PI * ft.t) * ft.h;
        if (ft.t >= 1) { ft.lift = 0; if (speed > 1.5 && !this.preview) SFX.step(ft.cur); }
      }
    }
    if (this.crouch > 0.7 && speed < 0.5) return;
    let best = -1, bd = 0;
    for (let i = 0; i < 2; i++) {
      const ft = this.feet[i], o = this.feet[1 - i];
      const h = _hm[i].set(this.pos.x + r.x * ft.side * 0.11 + this.vel.x * 0.1, 0, this.pos.z + r.z * ft.side * 0.11 + this.vel.z * 0.1);
      if (ft.t < 1) continue; if (!(o.t >= 1 || (speed > 2.5 && o.t > 0.55))) continue;
      const d = Math.hypot(ft.cur.x - h.x, ft.cur.z - h.z);
      const th = speed > 0.25 ? 0.16 + Math.min(speed, 6) * 0.06 : (this.idleT > 0.15 ? 0.05 : 9);
      if (d > th && d > bd) { bd = d; best = i; }
    }
    if (best >= 0) {
      const ft = this.feet[best], h = _hm[best]; ft.from.copy(ft.cur); ft.dur = clamp(0.34 - speed * 0.022, 0.2, 0.34);
      const lead = ft.dur * 0.5 + 0.06; ft.to.set(h.x + this.vel.x * lead, 0, h.z + this.vel.z * lead); ft.h = 0.06 + Math.min(speed, 6) * 0.014; ft.t = 0;
      if (bd > 1.5) { ft.cur.copy(ft.to); ft.t = 1; }
    }
  }
  poseHands(dt, f, r, tu, fT, rT, speed) {
    const J = this.joints; const C = _pc.copy(J.neck).addScaledVector(tu, -0.14);
    const c = this.combat; const wt = this.wtype(); const def = this.mainDef;
    const hR = _lR, hL = _lL, bl = _lB; let tw = 0, lean = 0, sm = 14, twoH = false, offGrip = 0;
    const fl = (this.feet[0].cur.x - this.pos.x) * f.x + (this.feet[0].cur.z - this.pos.z) * f.z;
    const fr = (this.feet[1].cur.x - this.pos.x) * f.x + (this.feet[1].cur.z - this.pos.z) * f.z;
    hR.set(0.2, -0.47 + Math.abs(fl) * 0.12, 0.04 + fl * 0.7); hL.set(-0.2, -0.47 + Math.abs(fr) * 0.12, 0.04 + fr * 0.7); bl.set(0, 0.5, 0.85);
    this.drawingPose = false;
    if (this.carry) { const lg = this.carry.type === 'log'; hR.set(lg ? 0.2 : 0.15, lg ? -0.1 : -0.06, lg ? 0.26 : 0.3); hL.set(lg ? -0.2 : -0.15, lg ? -0.1 : -0.06, lg ? 0.26 : 0.3); }
    else if (this.zombie && (this.combat.st === 'idle' || this.combat.st === 'block') && this.alive) { const s = Math.sin(G.time * 2.2 + this.id) * 0.04; hR.set(0.17, -0.05 + s, 0.47); hL.set(-0.16, -0.05 - s, 0.46); }
    else if (this.cower || this.heldT > G.time) { hR.set(0.09, 0.38, 0.16); hL.set(-0.09, 0.38, 0.16); }
    else if (this.working === 1) { const a = G.time * 5.2, up = Math.max(0, Math.sin(a)); hR.set(0.12, 0.05 + up * 0.32, 0.36 - up * 0.08); hL.set(-0.12, -0.08, 0.34); tw = 0.1; }
    else if (this.working === 2) { const a = G.time * 7, s = Math.sin(a) * 0.17; hR.set(0.1, -0.06, 0.32 + s); hL.set(-0.1, -0.12, 0.36 + s * 0.6); tw = 0.18; }
    else if (this.banding) { const a = G.time * 7.5; hL.set(-0.04, 0.0, 0.32); hR.set(-0.03 + Math.cos(a) * 0.075, 0.02 + Math.sin(a) * 0.075, 0.31 + Math.sin(a) * 0.035); tw = 0.15; }
    else if (this.armed === false && !(this.panicArms > 0)) {
      const br = Math.sin(G.time * 1.7 + this.id) * 0.008, sw = Math.min(1, speed / 3) * 0.2;
      hR.set(0.19 - sw * 0.04, -0.47 + Math.abs(fl) * 0.14 + br, 0.03 + fl * (0.75 + sw)); hL.set(-0.19 + sw * 0.04, -0.47 + Math.abs(fr) * 0.14 + br, 0.03 + fr * (0.75 + sw)); bl.set(0, -0.3, 1);
    }
    else if (wt === 'melee' || (wt === 'fists' && (c.st !== 'idle' || (this.team !== 'civ' && (this.combatT > 0 || this.isPlayer))))) {
      const fists = wt === 'fists';
      const idle = fists ? IDLE.fist : def.spear ? IDLE.spear : def.twoH ? IDLE.two : IDLE.one;
      const T = fists ? ATK_FIST : def.spear ? ATK_SPEAR : ATK;
      const dual = !!this.dualOff(), lAtk = dual && this.atkLeft && (c.st === 'windup' || c.st === 'strike' || c.st === 'recover'), MIR = { left: 'right', right: 'left' };
      const A = (lAtk ? ATK : T)[lAtk ? (MIR[c.dir] || c.dir) : c.dir] || T[c.dir]; this._lAtk = lAtk; this._dual = dual;
      if (c.st === 'windup') { const u = ease(c.t / c.dur); hR.lerpVectors(idle.h, A.w, u); bladeFor(_ta, A.w, A); bl.copy(idle.b).normalize().lerp(_ta, u); tw = A.tw * u; if (c.t > c.dur + 0.02) { const k = Math.min(1, (c.t - c.dur) / 0.8); hR.x += Math.sin(G.time * 47) * 0.012 * k; hR.y += Math.cos(G.time * 39) * 0.012 * k + 0.04 * k; tw *= 1 + 0.35 * k; this.charging = k; } else this.charging = 0; }
      else if (c.st === 'strike') { const u = clamp(c.t / c.dur, 0, 1); bez(hR, A.w, A.m, A.e, u); bladeFor(bl, hR, A); tw = lerp(A.tw, A.te, u); lean = 0.18 * Math.sin(Math.PI * u); sm = 45; }
      else if (c.st === 'recover') { const u = ease(c.t / c.dur); hR.lerpVectors(A.e, idle.h, u); bladeFor(_ta, A.e, A); bl.copy(_ta).lerp(_tb.copy(idle.b).normalize(), u); tw = A.te * (1 - u); }
      else if (c.st === 'block') {
        if (fists) { hR.set(0.1, 0.34, 0.24); bl.set(0, 0, 1); } else if (def.spear) { hR.set(0.15, 0.1, 0.1); bl.set(-0.6, 0.6, 0.6); } else { hR.copy(BLK[c.blockDir].h); bl.copy(BLK[c.blockDir].b); }
      }
      else if (c.st === 'stagger') { const u = Math.sin(Math.PI * clamp(c.t / c.dur, 0, 1)); hR.lerpVectors(idle.h, _ta.set(0.38, 0.32, -0.12), u); bl.copy(idle.b).lerp(_tb.set(0.4, 0.8, -0.4), u); tw = -0.35 * u; lean = -0.12 * u; }
      else { hR.copy(idle.h); bl.copy(idle.b); }
      if (fists) { hL.set(-0.12, 0.22, 0.26); if (c.st === 'block') hL.set(-0.1, 0.34, 0.24); }
      else if (def.twoH) { twoH = true; offGrip = def.offGrip || -0.15; }
      else if (this.hasShield()) { if (c.st === 'block') hL.set(-0.04, 0.2, 0.44); else hL.set(-0.2, 0.0, 0.32); }
      else if (c.st === 'strike' || c.st === 'windup') hL.set(-0.26, -0.1, 0.18);
      if (dual) {   // the off hand holds its weapon up like the main one; when it is the one striking, it takes the blow's path mirrored and the main hand waits
        const bl2 = this._bl2 || (this._bl2 = new V3());
        if (lAtk) { hL.set(-hR.x, hR.y, hR.z); bl2.set(-bl.x, bl.y, bl.z); hR.copy(IDLE.one.h); bl.copy(IDLE.one.b); tw = -tw; }
        else { hL.set(-IDLE.one.h.x, IDLE.one.h.y, IDLE.one.h.z); bl2.set(-IDLE.one.b.x, IDLE.one.b.y, IDLE.one.b.z); if (c.st === 'block') { hL.set(-0.1, 0.3, 0.3); bl2.set(0.5, 0.75, 0.3); } }
      }
    } else if (wt === 'bow') {
      this.drawingPose = this.drawing;
      if (this.drawing) { hL.set(0.0, 0.1, 0.58); hR.set(0, 0.11, 0.5).lerp(_ta.set(0.05, 0.14, 0.03), Math.min(1, this.drawAmt * 1.2)); tw = 0.5; }
      else { hL.set(-0.14, -0.12, 0.36); }
      bl.set(0, 0, 1);
    } else if (wt === 'xbow') {
      if (this.loaded) { hR.set(0.04, 0.0, 0.3); hL.set(0.0, 0.02, 0.52); bl.set(0, 0.02, 1); }
      else { const k = Math.sin(G.time * 10); hR.set(0.06, -0.16, 0.26); hL.set(0.02, -0.22 + k * 0.08, 0.46); bl.set(0, -0.5, 0.85); }
    } else if (wt === 'gun') {
      const rifle = def && def.twoH, k = Math.abs(Math.sin(G.time * (rifle ? 5 : 6)));
      if (this.loaded) { if (rifle) { hR.set(0.06, 0.1, 0.22); hL.set(-0.02, 0.1, 0.56); } else hR.set(0.12, 0.1, 0.55); bl.set(0, 0.03, 1); }
      else if (rifle) { hR.set(0.1, -0.24, 0.28); hL.set(0.06, 0.12 + k * 0.2, 0.34); bl.set(0, 1, 0.3); }
      else { hR.set(0.08, -0.12, 0.32); hL.set(0.03, 0.02 + k * 0.12, 0.34); bl.set(0, 0.9, 0.45); }
    } else if (wt === 'wand') {
      if (this.castT > 0) { hR.set(0.08, 0.14, 0.56); bl.set(0, 0.3, 1); } else if (this.combatT > 0 || this.isPlayer) { hR.set(0.14, 0.02, 0.46); bl.set(0, 0.1, 1); } else { hR.set(0.25, -0.12, 0.3); bl.set(0, 0.6, 0.8); }
    } else if (this.panicArms > 0) { const s = Math.sin(G.time * 13 + this.id); hR.set(0.24, 0.24 + s * 0.12, 0.14); hL.set(-0.24, 0.24 - s * 0.12, 0.14); }
    if (!this.carry && this.offDef && this.offDef.id === 'torch' && this.offObj && !(def && def.twoH) && !this.cower) hL.set(-0.22, 0.08, 0.3);
    const k = dt > 0 ? 1 - Math.exp(-dt * sm) : 1;
    this.hRL.lerp(hR, k); this.bladeL.lerp(bl.normalize(), k).normalize();
    if (twoH && this.hasLeftHand()) this.hLL.copy(this.hRL).addScaledVector(this.bladeL, offGrip); else this.hLL.lerp(hL, dt > 0 ? 1 - Math.exp(-dt * (this._lAtk ? sm : 14)) : 1);
    if (this._bl2) { const b2 = this.bladeL2 || (this.bladeL2 = new V3(-0.08, 0.6, 0.8).normalize()); if (this._dual) b2.lerp(_tb.copy(this._bl2).normalize(), k).normalize(); (this.bladeDirL || (this.bladeDirL = new V3())).set(0, 0, 0).addScaledVector(r, b2.x).addScaledVector(tu, b2.y).addScaledVector(f, b2.z).normalize(); this.edgeOf('L', this.bladeDirL, f, dt); }
    if (dt > 0) { this.twist += (tw - this.twist) * Math.min(1, dt * 12); this.atkLean += (lean - this.atkLean) * Math.min(1, dt * 10); }
    toW(this.hR, C, r, tu, f, this.hRL); toW(this.hL, C, r, tu, f, this.hLL);
    this.bladeDir.set(0, 0, 0).addScaledVector(r, this.bladeL.x).addScaledVector(tu, this.bladeL.y).addScaledVector(f, this.bladeL.z).normalize();
    this.edgeOf('R', this.bladeDir, f, dt);
    this.aimDirW.subVectors(this.aim, C); this.aimDirW.y = clamp(this.aimDirW.y, -0.3, 0.3); if (this.aimDirW.lengthSq() < 1e-4) this.aimDirW.copy(f); this.aimDirW.normalize();
    if (this.launchDir) { this.aimDirW.copy(this.launchDir); if (wt === 'xbow' || wt === 'gun') this.bladeDir.copy(this.launchDir); }
    this.bowUp.copy(tu).multiplyScalar(0.95).addScaledVector(rT, -0.28).normalize();
  }
  /* ---------- combat ---------- */
  startAttack(dir) {
    const c = this.combat; if (this.state !== 'active' || this.frozen > 0) return false;
    if (!(c.st === 'idle' || c.st === 'block')) return false;
    const wt = this.wtype(); if (wt !== 'melee' && wt !== 'fists') return false;
    if (wt === 'fists' && !this.hasRightHand()) return false;
    const sp = wt === 'melee' ? this.mainDef.speed : 1.7;
    { const dual = this.dualOff(), now = G.time; this.atkLeft = !!(dual && this.lastLeft === false && now - (this.lastAtkAt || -9) < 2.5); this.lastLeft = this.atkLeft; this.lastAtkAt = now; }
    c.st = 'windup'; c.dir = dir; c.t = 0; c.dur = (this.isPlayer ? 0.3 : (this.ai && this.ai.windup ? this.ai.windup : 0.55)) / sp; c.hit.clear(); this.combatT = 4; return true;
  }
  setBlock(on, dir) {
    const c = this.combat; if (this.state !== 'active') return;
    const wt = this.wtype(); if (wt !== 'melee' && wt !== 'fists') { if (c.st === 'block') c.st = 'idle'; return; }
    if (on) { if (c.st === 'idle') { c.st = 'block'; c.blockT = 0; c.t = 0; } if (c.st === 'block') c.blockDir = dir; this.combatT = 3; }
    else if (c.st === 'block') { c.st = 'idle'; c.t = 0; }
  }
  updateCombat(dt) {
    const c = this.combat; c.t += dt; const wt = this.wtype(); const sp = wt === 'melee' ? this.mainDef.speed : 1.7;
    if (c.st === 'windup' && c.t >= c.dur) { c.st = 'strike'; c.t = 0; c.dur = (wt === 'fists' ? 0.12 : 0.17) / sp; c.hit.clear(); this.bladePrev.ok = false; SFX.swing(this.pos, sp < 0.9); if (!this.isPlayer && this.team !== 'civ') SFX.grunt(this.pos, this.voice, this.race); }
    else if (c.st === 'strike' && c.t >= c.dur) { c.st = 'recover'; c.t = 0; c.dur = 0.3 / sp; }
    else if (c.st === 'recover' && c.t >= c.dur) { c.st = 'idle'; c.t = 0; }
    else if (c.st === 'stagger' && c.t >= c.dur) { c.st = 'idle'; c.t = 0; }
    else if (c.st === 'block') c.blockT += dt;
    if (wt !== 'melee' && wt !== 'fists' && c.st !== 'idle') c.st = 'idle';
    if (this.drawing) { if (wt !== 'bow') this.drawing = false; else this.drawAmt = Math.min(1, this.drawAmt + dt / this.mainDef.draw); }
    if (!this.loaded) { this.reloadT -= dt; if (this.reloadT <= 0) { this.loaded = true; SFX.click(this.pos); } }
    this.cd -= dt; this.castT -= dt;
    if (this.kickT >= 0) { this.kickT += dt; if (this.kickT > 0.42) this.kickT = -1; }
  }
  blocksAgainst(att) {
    const c = this.combat; if (c.st !== 'block' || this.state !== 'active') return false;
    const dx = att.pos.x - this.pos.x, dz = att.pos.z - this.pos.z; const l = Math.hypot(dx, dz) || 1;
    const dot = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / l;
    if (this.hasShield()) return dot > -0.1;
    if (this.wtype() === 'fists' && att.wtype() !== 'fists') return false;
    return dot > 0.3 && c.blockDir === MIRROR[att.combat.dir];
  }
  testCapsule(a, b, rad) {
    let best = null, bd = 1e9;
    for (const s in this.segs) {
      const d = SEG_DEFS[s]; const p = this.joints[d[0]], q = this.joints[d[1]]; const R = SEG_RAD[segBase(s)] + rad;
      const d2 = segSeg(a, b, p, q); if (d2 < R * R && d2 < bd) { bd = d2; best = { seg: s, point: _c2.clone() }; }
    }
    return best;
  }
  bladeCheck() {
    const c = this.combat; if (c.st !== 'strike' || this.state !== 'active') { this.bladePrev.ok = false; return; }
    const wt = this.wtype(); const reach = wt === 'melee' ? this.mainDef.reach : 0.1;
    const base = _ta.copy(this.joints.haR); if (wt === 'fists') base.addScaledVector(this.bladeDir, -0.04);
    const tip = _tb.copy(base).addScaledVector(this.bladeDir, reach);
    const BP = this.bladePrev; if (!BP.ok) { BP.b.copy(base); BP.t.copy(tip); BP.ok = true; }
    const mv = _tc.subVectors(tip, BP.t); if (mv.lengthSq() < 1e-6) mv.copy(this._f); mv.normalize();
    const sb = new V3(), st = new V3();
    outer: for (let s = 1; s <= 3; s++) {
      sb.lerpVectors(BP.b, base, s / 3); st.lerpVectors(BP.t, tip, s / 3);
      for (const o of G.chars) {
        if (o === this || o.gone || c.hit.has(o)) continue;
        const pj = o.joints.pelvis; if (Math.hypot(pj.x - this.pos.x, pj.z - this.pos.z) > reach + 1.8) continue;
        const h = o.testCapsule(sb, st, 0.03);
        if (h) { c.hit.add(o); this.onBladeHit(o, h.seg, h.point, mv.clone()); if (c.st !== 'strike') break outer; }
      }
    }
    BP.b.copy(base); BP.t.copy(tip);
  }
  onBladeHit(o, seg, point, dir) {
    const c = this.combat; const def = this.wtype() === 'melee' ? this.mainDef : null;
    if (o.frozen > 0 && o.alive) { o.shatter(dir); return; }
    if (o.alive && o.blocksAgainst(this)) {
      SFX.clang(point); sparks(point, 16);
      const parry = o.combat.blockT < 0.22;
      c.st = 'stagger'; c.t = 0; c.dur = parry ? 0.85 : 0.45;
      _v9.subVectors(this.pos, o.pos).setY(0).normalize(); this.applyImpulse(_v9, parry ? 4 : 2);
      o.applyImpulse(_v9.negate(), (def ? def.knock : 1) * 0.4);
      if (parry && (o.isPlayer || this.isPlayer)) feed(o.isPlayer ? 'Parry!' : 'Parried!', o.isPlayer ? 'good' : 'info');
      return;
    }
    damageChar(o, { dmg: def ? def.dmg : 7, kind: def ? def.kind : 'blunt', seg, point, dir, knock: def ? def.knock : 3, dism: def ? def.dism : 0, attacker: this, headPop: def && def.headPop && c.dir === 'up', attackDir: c.dir });
    if (def && def.dmg > 35) shakeAt(this.pos, this.isPlayer ? 0.25 : 0.1);
  }
  startKick() { if (this.state !== 'active' || this.kickT >= 0 || this.missing.has('legR') || this.missing.has('shinR') || this.frozen > 0) return; this.kickT = 0; this.kickHit.clear(); SFX.swing(this.pos, false); this.combatT = 3; }
  kickCheck() {
    if (this.kickT < 0.12 || this.kickT > 0.32 || this.state !== 'active') return;
    const a = this.joints.knR, b = this.joints.toR; const f = this._f;
    for (const o of G.chars) {
      if (o === this || o.gone || this.kickHit.has(o)) continue;
      if (o.joints.pelvis.distanceTo(this.joints.pelvis) > 1.8) continue;
      const h = o.testCapsule(a, b, 0.07); if (!h) continue; this.kickHit.add(o);
      if (o.alive && o.hasShield() && o.combat.st === 'block' && o.blocksAgainst(this)) { SFX.thunk(h.point); o.applyImpulse(f, 5); o.combat.st = 'stagger'; o.combat.t = 0; o.combat.dur = 0.9; if (this.isPlayer) feed('Guard broken!', 'good'); continue; }
      SFX.hit(h.point, true); G.events.push({ pos: h.point.clone(), r: 10, t: G.time, type: 'violence' });
      const imp = f.clone().multiplyScalar(7).add(new V3(0, 2.5, 0));
      if (o.alive) { o.hp -= 6; o.lastHitBy = this; if (o.hp <= 0) o.die(this, imp, h.seg); else { o.knockdown(imp); o.pain(10); if (o.ai) o.ai.onHit(this, 6); } }
      else if (o.rag) o.rag.impulseAll(imp);
    }
  }
  startDraw() { if (this.state !== 'active' || this.wtype() !== 'bow' || this.frozen > 0) return; if (!this.drawing) { this.drawing = true; this.drawAmt = 0; this.combatT = 3; } }
  releaseDraw() {
    if (!this.drawing) return; this.drawing = false; const d = this.mainDef;
    if (this.drawAmt < 0.2 || this.state !== 'active') { this.drawAmt = 0; return; }
    const pw = 0.35 + 0.65 * this.drawAmt; const o = this.joints.haL.clone().addScaledVector(this.aimDirW, 0.15);
    fireProjectile('arrow', this, o, this.aim, d.vel * pw, d.dmg * pw); SFX.twang(o); this.drawAmt = 0;
  }
  fireXbow() {
    if (!this.loaded || this.state !== 'active' || this.wtype() !== 'xbow' || this.frozen > 0) return; const d = this.mainDef;
    const o = this.joints.haR.clone().addScaledVector(this.bladeDir, 0.5).addScaledVector(this._tu, 0.06);
    fireProjectile('bolt', this, o, this.aim, d.vel, d.dmg); SFX.twang(o); SFX.thunk(o); this.loaded = false; this.reloadT = d.reload; this.combatT = 3;
  }
  castWand() {
    if (this.cd > 0 || this.state !== 'active' || this.wtype() !== 'wand' || this.frozen > 0) return; const d = this.mainDef; this.cd = d.cd; this.castT = 0.25; this.combatT = 3;
    const o = this.joints.haR.clone().addScaledVector(this.bladeDir, 0.34);
    castSpell(d.spell, this, o, this.aim.clone());
  }
  /* ---------- damage states ---------- */
  pain(eff) {
    if (!this.alive) return;
    if (this.team === 'civ') { if (Math.random() < 0.8) SFX.scream(this.joints.neck, this.voice, this.race); }
    else SFX.grunt(this.joints.neck, this.voice, this.race);
    if (this.isPlayer) { painFlash(clamp(eff / 30, 0.25, 1)); shakeAt(this.pos, 0.15); }
  }
  makeRagdoll() {
    const R = new Ragdoll();
    for (const n of JOINTS) { if (this.missingJ.has(n)) continue; R.add(n, this.joints[n], this.jVel[n].clone().clampLength(0, 10), JR[n]); }
    for (const [a, b, k] of RAG_LINKS) R.link(a, b, k);
    this.rag = R; return R;
  }
  knockdown(imp) {
    if (!this.alive || this.state !== 'active') return;
    if (this.frozen > 0) this.unfreeze();
    if (this.horse) { this.state = 'kd'; this.kdT = rand(1.4, 2.4); this.combat.st = 'idle'; this.drawing = false; this.cower = false; this.kickT = -1; this.setCarry(null); this.vel.set(0, 0, 0); SFX.grunt(this.joints.neck, this.voice, this.race); return; }   // a centaur is one body: it buckles to the ground whole and does not come apart
    this.makeRagdoll(); if (imp) this.rag.impulseAll(imp, n => /^(kn|ft|to)/.test(n) ? 0.25 : 1);
    this.state = 'ragdoll'; this.ragT = rand(1.4, 2.4); this.combat.st = 'idle'; this.drawing = false; this.cower = false; this.kickT = -1; this.setCarry(null);
    SFX.grunt(this.joints.neck, this.voice, this.race);
  }
  getUp() {
    const R = this.rag; const pel = R.pts.pelvis.p, nk = R.pts.neck.p;
    this.pos.set(pel.x, 0, pel.z); circleObstacles(this.pos, 0.3);
    const dx = nk.x - pel.x, dz = nk.z - pel.z; if (Math.hypot(dx, dz) > 0.1) this.yaw = Math.atan2(dx, dz); this.faceYaw = this.yaw;
    this.gu = { t: 0, from: {} }; for (const n of JOINTS) if (R.pts[n]) this.gu.from[n] = R.pts[n].p.clone();
    this.rag = null; this.state = 'getup'; this.vel.set(0, 0, 0); this.crouch = 1; this.crouchT = 0;
    this.lean.set(0, 0, 0); this.leanV.set(0, 0, 0); this.pOff.set(0, 0, 0); this.pOffV.set(0, 0, 0);
    const f = _pf.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = _pr.set(-f.z, 0, f.x);
    for (const ft of this.feet) { ft.cur.set(this.pos.x + r.x * ft.side * 0.13, 0, this.pos.z + r.z * ft.side * 0.13); ft.t = 1; ft.lift = 0; }
  }
  die(killer, imp, seg) {
    if (!this.alive) return; this.alive = false; this.hp = 0; this.combat.st = 'idle'; this.cower = false; this.drawing = false; this.bleed = 0;
    if (this.frozen > 0) this.unfreeze();
    if (!this.rag) this.makeRagdoll();
    this.state = 'dead'; this.downed = false;
    if (imp) { if (seg) this.rag.impulse(SEG_DEFS[seg], imp.clone().multiplyScalar(1.3)); this.rag.impulseAll(imp, n => /^(kn|ft|to)/.test(n) ? 0.3 : 1); }
    if (this.net) { this.setCarry(null); if (this.weaponObj) { this.scene.remove(this.weaponObj); this.weaponObj = null; } if (this.offObj) { this.scene.remove(this.offObj); this.offObj = null; } }
    else this.dropMain(); if (!this.net) this.dropOff();
    if (killer && killer.isPlayer && !this.isPlayer) G.kills++;
    if (this.team === 'civ') SFX.scream(this.joints.neck, this.voice * 1.1, this.race); else SFX.grunt(this.joints.neck, this.voice * 0.8, this.race);
    if (this.ring) { this.scene.remove(this.ring); this.ring = null; } if (this.tele) this.tele.visible = false;
    G.events.push({ pos: this.joints.pelvis.clone(), r: 18, t: G.time, type: 'violence' });
    if (!this.net) { if (!this.isPlayer && (killer && killer.isPlayer)) feed(`${this.name} killed`); if (this.isPlayer) onPlayerDeath(); }
  }
  sever(piece, dir, attacker) {
    if (this.missing.has(piece) || !PIECES[piece]) return false;
    for (const pp in PIECES) if (PIECES[pp].sub.includes(piece) && this.missing.has(pp)) return false;
    const P = PIECES[piece]; const jn = [P.cut, ...P.j.filter(j => !this.missingJ.has(j))];
    const gib = new Gib(this.scene);
    for (const n of jn) {
      const rp = this.rag && this.rag.pts[n]; let p, v;
      if (rp) { p = rp.p; v = new V3().subVectors(rp.p, rp.o).multiplyScalar(1 / RAG_H); } else { p = this.joints[n]; v = this.jVel[n].clone(); }
      gib.rag.add(n, p, v.clampLength(0, 8), JR[n]);
    }
    for (const [a, b, k] of RAG_LINKS) if (jn.includes(a) && jn.includes(b)) gib.rag.link(a, b, k);
    const imp = new V3(); if (dir) imp.copy(dir).setY(0); if (imp.lengthSq() < 1e-4) imp.set(rand(-1, 1), 0, rand(-1, 1)); imp.normalize().multiplyScalar(rand(2.5, 5)); imp.y = rand(2, 4.5);
    gib.rag.impulseAll(imp);
    for (const s of P.s) if (this.segs[s]) { gib.segs[s] = this.segs[s]; delete this.segs[s]; }
    gib.cut = P.cut; gib.other = jn[1] || null; G.gibs.push(gib);
    this.missing.add(piece); for (const sp of P.sub) this.missing.add(sp); this.recalcMissing();
    if (this.rag) this.rag.remove(P.j);
    this.stumps.push({ j: P.cut, t: rand(4, 8), max: 6 });
    const cp = this.joints[P.cut]; Blood.burst(cp, imp.clone().normalize(), 45, 3); SFX.squish(cp); SFX.hit(cp, true);
    G.events.push({ pos: cp.clone(), r: 18, t: G.time, type: 'violence' });
    const who = this.isPlayer ? 'You' : this.name;
    if (!this.net || (G.player && this.pos.distanceTo(G.player.pos) < 25)) feed(piece === 'head' ? `${who} ${this.isPlayer ? 'were' : 'was'} decapitated!` : `${who} lost ${this.isPlayer ? 'your' : 'their'} ${PIECE_NAME[piece]}!`, this.isPlayer ? '' : (attacker && attacker.isPlayer ? 'good' : ''));
    if (this.net) {
      if ((piece === 'armR' || piece === 'foreR') && this.weaponObj) { this.scene.remove(this.weaponObj); this.weaponObj = null; }
      if ((piece === 'armL' || piece === 'foreL') && this.offObj) { this.scene.remove(this.offObj); this.offObj = null; }
      return true;
    }
    if (piece === 'armR' || piece === 'foreR') this.dropMain();
    if (piece === 'armL' || piece === 'foreL') { this.dropOff(); const d = this.mainDef; if (d && (d.wtype === 'bow' || d.wtype === 'xbow')) this.dropMain(); }
    if (this.alive) {
      if (piece === 'head') this.die(attacker, null, null);
      else if (piece.startsWith('leg') || piece.startsWith('shin')) {
        if (this.state === 'active') this.knockdown(imp.clone().multiplyScalar(0.4));
        this.downed = true; this.bleed = Math.max(this.bleed, this.hp / rand(3.5, 6)); SFX.scream(cp, this.voice, this.race);
      } else { this.bleed += 2.5; this.pain(40); if (this.ai && this.ai.onMaimed) this.ai.onMaimed(); }
    }
    if (this.isPlayer) UI.refresh();
    return true;
  }
  explodeHead(dir) {
    if (this.missing.has('head')) return;
    const hp = this.joints.headTop.clone().lerp(this.joints.neck, 0.4);
    if (this.equip.head) { const id = this.equip.head; this.equip.head = null; spawnPickup(id, hp, new V3(rand(-2, 2), rand(4, 6), rand(-2, 2))); }
    if (this.segs.head) { this.scene.remove(this.segs.head); delete this.segs.head; }
    this.missing.add('head'); this.recalcMissing(); if (this.rag) this.rag.remove(PIECES.head.j);
    for (let i = 0; i < 16; i++) Debris.add(hp, new V3(rand(-3, 3) + (dir ? dir.x * 3 : 0), rand(1, 5), rand(-3, 3) + (dir ? dir.z * 3 : 0)), pick([0x8a0f0f, 0x5a0505, this.app.skin, 0xd8c8b0, 0x9a2020]), rand(0.03, 0.07));
    Blood.burst(hp, UP, 120, 4); this.stumps.push({ j: 'neck', t: 7, max: 7 });
    SFX.squish(hp); SFX.hit(hp, true); shakeAt(this.pos, 0.3);
    feed(`${this.isPlayer ? 'Your' : this.name + "'s"} head burst!`, 'good');
    if (this.alive) this.die(this.lastHitBy, null, null);
  }
  dropMain() {
    if (!this.equip.main) return; const id = this.equip.main; this.equip.main = null; this.drawing = false;
    let p = this.joints.haR.clone(), q = null;
    if (this.weaponObj) { p = this.weaponObj.position.clone(); q = this.weaponObj.quaternion.clone(); this.scene.remove(this.weaponObj); this.weaponObj = null; }
    if (this.offDef && !this.offObj && this.hasLeftHand()) { this.offObj = buildItemModel(this.equip.off); this.scene.add(this.offObj); }
    if (!this.preview) spawnPickup(id, p, this.jVel.haR.clone().clampLength(0, 5).add(new V3(rand(-1, 1), 2, rand(-1, 1))), q);
    if (this.isPlayer) UI.refresh();
  }
  dropOff() {
    if (!this.equip.off) return; const id = this.equip.off; this.equip.off = null;
    let p = this.joints.haL.clone(), q = null;
    if (this.offObj) { p = this.offObj.position.clone(); q = this.offObj.quaternion.clone(); this.scene.remove(this.offObj); this.offObj = null; }
    if (!this.preview) spawnPickup(id, p, this.jVel.haL.clone().clampLength(0, 5).add(new V3(rand(-1, 1), 2, rand(-1, 1))), q);
    if (this.isPlayer) UI.refresh();
  }
  eachMesh(fn) { for (const s in this.segs) this.segs[s].traverse(o => { if (o.isMesh) fn(o); }); }
  freeze(t) {
    if (!this.alive) return; if (this.state !== 'active') { this.burning = 0; return; }
    if (this.frozen <= 0) this.eachMesh(m => { if (m.userData.om === undefined) { m.userData.om = m.material; m.material = MAT_ICE; } });
    this.frozen = Math.max(this.frozen, t); this.burning = 0; this.combat.st = 'idle'; this.drawing = false;
  }
  unfreeze() { this.frozen = 0; this.eachMesh(m => { if (m.userData.om !== undefined) { m.material = m.userData.om; delete m.userData.om; } }); }
  shatter(dir) {
    const killer = this.lastHitBy;
    for (const s in this.segs) {
      const g = this.segs[s]; const p = new V3().setFromMatrixPosition(g.matrixWorld);
      for (let i = 0; i < 4; i++) Debris.add(p, new V3(rand(-3, 3) + (dir ? dir.x * 2 : 0), rand(1, 5), rand(-3, 3) + (dir ? dir.z * 2 : 0)), 0, rand(0.04, 0.09), i < 3 ? MAT_ICE : mat(0x8a1010));
      this.scene.remove(g);
    }
    this.segs = {}; for (const p in PIECES) this.missing.add(p);
    SFX.shatter(this.joints.pelvis); shakeAt(this.pos, 0.2);
    feed(`${this.name} shattered!`, 'good');
    this.frozen = 0; this.die(killer, null, null);
    if (this.cape) { this.cape.dispose(); this.cape = null; }
    this.dispose(); this.gone = true;
  }
  applyCharred() { this.charred = true; this.eachMesh(m => { if (m.material !== MAT_ICE && !(m.material.metalness > 0.5)) m.material = MAT_CHAR; }); }
  /* ---------- render sync ---------- */
  syncJoints() { if (this.rag && (this.state === 'ragdoll' || this.state === 'dead')) for (const n in this.rag.pts) this.joints[n].copy(this.rag.pts[n].p); }
  /* bigger and smaller races: draw from joints scaled around the feet (or the pelvis when ragdolled) */
  scaledJoints() {
    const J = this.joints, S = this._js || (this._js = {}), B = this.body, k = this.sc, rag = !(this.state === 'active' || this.state === 'getup' || this.state === 'kd' || this.state === 'down');
    for (const n in J) (S[n] || (S[n] = new V3())).copy(J[n]);
    // each bone keeps its direction but takes its race's length, working out from the pelvis
    for (const [c, p, f] of BONE_PLAN) { const fk = B[f]; if (!J[c] || !J[p]) continue; S[c].copy(S[p]).addScaledVector(_bv.subVectors(J[c], J[p]), fk); }
    if (B.hunch && !rag) { const pv = S.pelvis, fw = this._f; for (const n of HUNCH_J) if (S[n]) { const up = S[n].y - pv.y; S[n].addScaledVector(fw, up * B.hunch * 0.35); S[n].y -= up * B.hunch * 0.12; } }
    const ride = !rag && !this.horse && !!this.mountC && this.state === 'active';
    if (!rag && !this.horse && !ride) { const lo = Math.min(S.ftL.y, S.ftR.y) - Math.min(J.ftL.y, J.ftR.y) - (B.float ? B.float + Math.sin(G.time * 2 + this.id) * 0.06 : 0); for (const n in S) S[n].y -= lo; }
    // riders scale around the seat so a small or large race still sits on the saddle
    const ox = rag || ride ? S.pelvis.x : this.pos.x, oz = rag || ride ? S.pelvis.z : this.pos.z, oy = rag || ride || this.horse ? S.pelvis.y : (this.gyS || 0);
    if (k !== 1) for (const n in S) S[n].set(ox + (S[n].x - ox) * k, oy + (S[n].y - oy) * k, oz + (S[n].z - oz) * k);
    return S;
  }
  setHidden(on) {
    if (this.hiddenFx === on) return; this.hiddenFx = on; const vis = !on || this.isPlayer;
    for (const k in this.segs) this.segs[k].visible = vis; if (this.weaponObj) this.weaponObj.visible = vis; if (this.offObj) this.offObj.visible = vis; if (this.tag) this.tag.visible = vis; if (this.ring) this.ring.visible = vis; if (this.carryObj) this.carryObj.visible = vis; if (this.cape && this.cape.mesh) this.cape.mesh.visible = vis;
    if (this.isPlayer) for (const k in this.segs) this.segs[k].traverse(o => { if (o.material && !o.material._hidClone) { o.material = o.material.clone(); o.material._hidClone = true; o.material.transparent = true; } if (o.material) o.material.opacity = on ? 0.3 : 1; });
  }
  orient() {
    if (this.gone) return; if (this.grab) this.holdCorpse(); const J = this.shaped ? this.scaledJoints() : this.joints; this.drawJ = J; torsoFwd(J, _tf);
    for (const s in this.segs) { const d = SEG_DEFS[s]; segRef(s, J, _tf, _sr); orientTo(this.segs[s], J[d[0]], J[d[1]], _sr); }
    const active = this.state === 'active' || this.state === 'getup';
    const sheath = active && (this.armed === false || this.banding || this.working) && !this.preview;
    if (sheath && (this.weaponObj || this.offObj)) {
      const rT = this._rT, tu = this._tu, fT = this._fT; const back = _ta.addVectors(J.shL, J.shR).multiplyScalar(0.5);
      const shieldBack = this.offObj && this.offDef && this.offDef.shield;
      if (this.weaponObj) {
        const id = this.equip.main, wt = this.mainDef.wtype;
        if (wt === 'wand' || SHARED.isKnife(id) || id === 'torch') { _tb.copy(J.hipR).addScaledVector(rT, 0.07).addScaledVector(tu, 0.06).addScaledVector(fT, -0.02); _tc.copy(tu).multiplyScalar(-0.95).addScaledVector(fT, 0.25); orientTo(this.weaponObj, _tb, _tc.add(_tb), rT); }
        else if (wt === 'bow') { _tb.copy(back).addScaledVector(fT, shieldBack ? -0.26 : -0.17).addScaledVector(tu, -0.16); _tc.copy(tu).multiplyScalar(0.75).addScaledVector(rT, 0.66); orientTo(this.weaponObj, _tb, _tc.add(_tb), _v9b.copy(fT).negate()); if (this.weaponObj.userData.setDraw) this.weaponObj.userData.setDraw(0); }
        else if (id === 'flintlock_pistol') { _tb.copy(J.hipR).addScaledVector(rT, 0.1).addScaledVector(fT, 0.02); _tc.copy(rT).add(_tb); orientTo(this.weaponObj, _tb, _tc, _v9b.copy(tu).negate()); }   // holstered at the right hip, muzzle down
        else if (wt === 'xbow' || wt === 'gun') {   // slung across the back: stock low on the right, muzzle up over the left shoulder, the bow lying flat against the back
          _v9b.copy(tu).multiplyScalar(0.8).addScaledVector(rT, -0.6).normalize(); _tb.copy(back).addScaledVector(fT, shieldBack ? -0.3 : -0.2).addScaledVector(tu, -0.12).addScaledVector(_v9b, -0.12);
          _tc.copy(fT).negate().add(_tb); orientTo(this.weaponObj, _tb, _tc, _v9b); if (this.weaponObj.userData.setLoaded) this.weaponObj.userData.setLoaded(false); }
        else { _tb.copy(back).addScaledVector(fT, shieldBack ? -0.27 : -0.17).addScaledVector(rT, 0.13).addScaledVector(tu, 0.06); _tc.copy(tu).multiplyScalar(-0.8).addScaledVector(rT, -0.6); orientTo(this.weaponObj, _tb, _tc.add(_tb), _v9b.copy(fT).negate()); }
        this.weaponObj.visible = true;
      }
      if (shieldBack) { _tb.copy(back).addScaledVector(fT, -0.2).addScaledVector(tu, -0.14); orientTo(this.offObj, _tb, _tc.copy(_tb).add(tu), _v9b.copy(fT).negate()); this.offObj.visible = true; }
      else if (this.offObj && SHARED.offhandable(this.equip.off)) { _tb.copy(J.hipL).addScaledVector(rT, -0.07).addScaledVector(tu, 0.06).addScaledVector(fT, -0.02); _tc.copy(tu).multiplyScalar(-0.95).addScaledVector(fT, 0.25); orientTo(this.offObj, _tb, _tc.add(_tb), rT); this.offObj.visible = true; }   // sheathed at the left hip
      else if (this.offObj) { if (J.haL && J.elL) orientTo(this.offObj, J.haL, _ta.copy(J.haL).add(this._tu), _tf); }
    }
    if (this.weaponObj && !sheath) {
      const w = this.weaponObj, wt = this.mainDef.wtype;
      if (active) {
        if (wt === 'bow') { orientTo(w, J.haL, _ta.copy(J.haL).add(this.bowUp), this.aimDirW); if (w.userData.setDraw) w.userData.setDraw(this.drawing ? this.drawAmt : 0); }
        else if (wt === 'xbow' || wt === 'gun') { orientTo(w, J.haR, _ta.copy(J.haR).add(this._tu), this.bladeDir); if (w.userData.setLoaded) w.userData.setLoaded(this.loaded); }
        else orientTo(w, J.haR, _ta.copy(J.haR).add(this.bladeDir), this.headed(this.equip.main) && this._edge && this._edge.R ? this._edge.R.ref : _tf);
      } else { const h = wt === 'bow' ? J.haL : J.haR, e = wt === 'bow' ? J.elL : J.elR; if (h && e) orientTo(w, h, _ta.copy(h).add(_tb.subVectors(h, e)), UP); }
    }
    if (this.offObj && !sheath) {
      if (active && this.bladeDirL && this.dualOff()) orientTo(this.offObj, J.haL, _ta.copy(J.haL).add(this.bladeDirL), this.headed(this.equip.off) && this._edge && this._edge.L ? this._edge.L.ref : _tf);
      else if (active) orientTo(this.offObj, J.haL, _ta.copy(J.haL).add(this._tu), _tf);
      else if (J.haL && J.elL) orientTo(this.offObj, J.haL, _ta.copy(J.haL).add(_tb.subVectors(J.haL, J.elL)), UP);
    }
    if (this.weaponObj) this.weaponObj.visible = (sheath || !this.carry) && !(this.hiddenFx && !this.isPlayer);
    if (this.offObj) this.offObj.visible = (sheath || !(this.carry && this.carry.type === 'log')) && !(this.hiddenFx && !this.isPlayer);
    if (this.carryObj) { _ta.addVectors(J.haL, J.haR).multiplyScalar(0.5).addScaledVector(this._f, 0.06).addScaledVector(this._tu, 0.03); orientTo(this.carryObj, _ta, _tb.copy(_ta).add(this._tu), this._f); }
    if (this.ring) { this.ring.position.set(this.pos.x, 0.02, this.pos.z); this.ring.visible = this.state !== 'ragdoll' && this.state !== 'dead' && !(this.hiddenFx && !this.isPlayer); }
    // a soft patch of shade under the feet, so nobody looks like they float
    if (!this.preview && this.scene === scene) { if (!this.blob) { this.blob = new THREE.Mesh(GEOS.blob || (GEOS.blob = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2)), MATS.blob || (MATS.blob = new THREE.MeshBasicMaterial({ map: GX.tex('blob'), transparent: true, depthWrite: false }))); this.blob.renderOrder = 1; scene.add(this.blob); }
      const k = this.sc * (this.horse ? 1.9 : 1) * (this.wide || 1); this.blob.scale.set(k, 1, k); this.blob.position.set((J.ftL.x + J.ftR.x) / 2, (this.groundY || 0) + (this.waveY || 0) + 0.035, (J.ftL.z + J.ftR.z) / 2); this.blob.visible = !this.swimming && !(this.hiddenFx && !this.isPlayer) && J.pelvis.y - this.blob.position.y < 3; }
    if (this.tag) { this.tag.position.set(J.headTop.x, J.headTop.y + 0.42, J.headTop.z); }
  }
}

/* ================= DAMAGE ================= */
function damageChar(t, o) {
  const base = segBase(o.seg); const region = SEG_REGION[base]; const armor = (t.armor && t.armor[region]) || 0;
  let kind = o.kind, dism = o.dism, dmg = o.dmg;
  if (o.attackDir === 'down' && kind === 'cut') { kind = 'pierce'; dism *= 0.15; }
  if (o.attackDir === 'up') dmg *= 1.2;
  const pen = kind === 'blunt' ? 0.45 : kind === 'pierce' ? 0.7 : 1;
  const partMul = { head: 1.8, torso: 1, uArm: 0.6, fArm: 0.55, thigh: 0.7, shin: 0.6, foot: 0.5 }[base];
  const eff = dmg * partMul * (1 - armor * pen) * rand(0.85, 1.15);
  const p = o.point; const metal = armor >= 0.35;
  if (metal && kind !== 'blunt') { sparks(p, 10); SFX.clang(p); } else SFX.hit(p, eff > 25);
  const dir = o.dir ? o.dir.clone() : new V3(0, 0, 1);
  if (eff > 2) { Blood.burst(p, dir, Math.min(70, eff * 1.6) * (metal ? 0.45 : 1), 2.5); if (eff > 18) SFX.squish(p); }
  G.events.push({ pos: p.clone(), r: 16, t: G.time, type: 'violence' });
  if (t.alive) { t.hp -= eff; t.combatT = 4; if (o.attacker) t.lastHitBy = o.attacker; }
  const piece = SEG_PIECE[o.seg];
  if (piece && !t.missing.has(piece)) {
    const minEff = base === 'head' ? 18 : 10;
    if (o.headPop && base === 'head' && eff > 30) t.explodeHead(dir);
    else if ((kind === 'cut' || (kind === 'blunt' && dism > 0.1) || kind === 'pierce') && eff > minEff) {
      let ch = dism * eff / 32 * (metal ? 0.45 : 1); if (t.alive && t.hp <= 0) ch *= 1.9; if (!t.alive) ch *= 1.6; if (base === 'head') ch *= 0.6;
      if (Math.random() < ch) t.sever(piece, dir, o.attacker);
    }
  }
  const kv = dir.clone().setY(0); if (kv.lengthSq() < 1e-6) kv.set(0, 0, 1); kv.normalize();
  if (t.alive) {
    if (t.hp <= 0) t.die(o.attacker, kv.clone().multiplyScalar(2 + o.knock * 0.5).add(new V3(0, 1.5, 0)), o.seg);
    else {
      t.applyImpulse(kv, o.knock * 0.35 + eff * 0.05);
      if (t.state === 'active') {
        if (t.combat.st === 'windup' || (t.combat.st === 'strike' && eff > 20)) { t.combat.st = 'stagger'; t.combat.t = 0; t.combat.dur = 0.35; }
        if (t.drawing && eff > 8) t.drawing = false;
        if (o.knock * eff > 230 || (kind === 'blunt' && eff > 28 && Math.random() < 0.5)) t.knockdown(kv.clone().multiplyScalar(o.knock * 0.6).add(new V3(0, 2, 0)));
      }
      if (t.ai) t.ai.onHit(o.attacker, eff);
      t.pain(eff);
    }
  } else if (t.rag) t.rag.impulse(SEG_DEFS[o.seg], kv.clone().multiplyScalar(o.knock * 0.8 + 2));
  return eff;
}
