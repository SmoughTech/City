/* ================= ANIMALS ================= */
// Procedural low-poly wildlife. Each beast faces +z in its own space; legs are two-bone IK chains that step on the ground.
const BEAST_DEF = {
  horse: { len: 1.75, bw: 0.3, bh: 0.38, back: 1.3, hipH: 1.14, legT: 0.12, legB: 0.065, uLeg: 0.6, lLeg: 0.62, neckL: 0.78, neckA: 0.85, neckR: 0.15, headL: 0.56, headR: 0.11, ear: [0.035, 0.13], tail: 'hair', tailL: 0.75, cols: [0x6a4630, 0x4a2e1e, 0x8a5a36, 0x3a3330, 0xb8b0a4, 0x2a2420], mane: 0x24180f, hoof: 0x2a2420, stride: 2.0, lift: 0.14 },
  deer: { len: 1.05, bw: 0.18, bh: 0.23, back: 1.0, hipH: 0.88, legT: 0.055, legB: 0.03, uLeg: 0.47, lLeg: 0.5, neckL: 0.52, neckA: 1.0, neckR: 0.075, headL: 0.3, headR: 0.07, ear: [0.035, 0.12], tail: 'short', tailL: 0.12, cols: [0x9a6a3e, 0x8a5c34, 0xa87848], belly: 0xe8dcc4, hoof: 0x2a2420, antlers: true, stride: 1.5, lift: 0.12 },
  lion: { len: 1.2, bw: 0.2, bh: 0.22, back: 0.74, hipH: 0.64, legT: 0.08, legB: 0.055, uLeg: 0.36, lLeg: 0.37, neckL: 0.3, neckA: 0.35, neckR: 0.11, headL: 0.26, headR: 0.15, ear: [0.04, 0.05], tail: 'thin', tailL: 0.85, cols: [0xc8955a, 0xb88550, 0xd0a066], belly: 0xead8bc, hoof: 0x9a7a56, paw: true, stride: 1.3, lift: 0.1 },
  rabbit: { len: 0.3, bw: 0.095, bh: 0.1, back: 0.17, hipH: 0.12, legT: 0.028, legB: 0.02, uLeg: 0.08, lLeg: 0.09, neckL: 0.05, neckA: 0.9, neckR: 0.045, headL: 0.1, headR: 0.055, ear: [0.022, 0.13], tail: 'puff', tailL: 0.05, cols: [0x8a7a68, 0x6a5a4a, 0xa89880, 0xd8d0c4], belly: 0xd8ccb8, hoof: 0x6a5a4a, hop: true, stride: 0.55, lift: 0.05 },
  // the wilds of the big map
  wolf: { pred: 1, len: 1.0, bw: 0.15, bh: 0.19, back: 0.72, hipH: 0.64, legT: 0.06, legB: 0.04, uLeg: 0.34, lLeg: 0.36, neckL: 0.26, neckA: 0.55, neckR: 0.09, headL: 0.3, headR: 0.1, ear: [0.035, 0.09], tail: 'hair', tailL: 0.45, cols: [0x7a7670, 0x6a655e, 0x8a847a, 0x5a5650], belly: 0xc8c0b0, hoof: 0x3a3430, paw: true, stride: 1.4, lift: 0.1 },
  snow_wolf: { pred: 1, len: 1.12, bw: 0.17, bh: 0.21, back: 0.8, hipH: 0.72, legT: 0.065, legB: 0.045, uLeg: 0.38, lLeg: 0.4, neckL: 0.28, neckA: 0.55, neckR: 0.1, headL: 0.32, headR: 0.11, ear: [0.035, 0.09], tail: 'hair', tailL: 0.5, cols: [0xe8ecf0, 0xd8dce4, 0xf0f2f4], belly: 0xffffff, hoof: 0x6a6a70, paw: true, stride: 1.5, lift: 0.1 },
  ash_hound: { pred: 1, len: 1.08, bw: 0.16, bh: 0.2, back: 0.78, hipH: 0.7, legT: 0.06, legB: 0.04, uLeg: 0.37, lLeg: 0.39, neckL: 0.27, neckA: 0.5, neckR: 0.1, headL: 0.32, headR: 0.1, ear: [0.04, 0.11], tail: 'thin', tailL: 0.6, cols: [0x2a2224, 0x3a2422, 0x241c1c], belly: 0x8a2a10, hoof: 0xff5a10, paw: true, stride: 1.5, lift: 0.1 },
  fox: { pred: 0, len: 0.55, bw: 0.085, bh: 0.1, back: 0.4, hipH: 0.36, legT: 0.03, legB: 0.02, uLeg: 0.18, lLeg: 0.19, neckL: 0.14, neckA: 0.55, neckR: 0.05, headL: 0.17, headR: 0.06, ear: [0.03, 0.07], tail: 'hair', tailL: 0.42, cols: [0xc8602a, 0xb85a28, 0xd06a30], belly: 0xf0e8dc, hoof: 0x2a2020, paw: true, stride: 0.9, lift: 0.06 },
  bear: { pred: 1, len: 1.5, bw: 0.34, bh: 0.4, back: 1.06, hipH: 0.9, legT: 0.14, legB: 0.1, uLeg: 0.42, lLeg: 0.44, neckL: 0.3, neckA: 0.3, neckR: 0.18, headL: 0.36, headR: 0.17, ear: [0.05, 0.06], tail: 'short', tailL: 0.08, cols: [0x5a3a22, 0x4a2e1c, 0x6a4628, 0x3a2a20], belly: 0x5a4030, hoof: 0x2a2020, paw: true, stride: 1.4, lift: 0.08 },
  boar: { pred: 1, len: 1.08, bw: 0.26, bh: 0.31, back: 0.7, hipH: 0.56, legT: 0.085, legB: 0.05, uLeg: 0.26, lLeg: 0.27, neckL: 0.12, neckA: 0.12, neckR: 0.2, headA: 0.5, headL: 0.42, headR: 0.15, ear: [0.06, 0.12], tail: 'thin', tailL: 0.13, cols: [0x7a5a44, 0x6a4c3a, 0x86664e, 0x5c4636], belly: 0x9a7c66, legCol: 0x3a2c24, hoof: 0x14100e, stride: 1.0, lift: 0.07 },   // a heavy barrel on short dark legs, high in the shoulder, a long wedge of a head
  elk: { len: 1.55, bw: 0.26, bh: 0.33, back: 1.45, hipH: 1.28, legT: 0.08, legB: 0.045, uLeg: 0.66, lLeg: 0.7, neckL: 0.72, neckA: 1.0, neckR: 0.11, headL: 0.44, headR: 0.1, ear: [0.045, 0.15], tail: 'short', tailL: 0.12, cols: [0x6a4a30, 0x5a3e28, 0x7a5636], belly: 0xc8b090, hoof: 0x2a2420, antlers: true, stride: 1.9, lift: 0.14 },
  goat: { len: 0.72, bw: 0.14, bh: 0.18, back: 0.72, hipH: 0.64, legT: 0.045, legB: 0.026, uLeg: 0.32, lLeg: 0.34, neckL: 0.3, neckA: 1.0, neckR: 0.06, headL: 0.2, headR: 0.06, ear: [0.03, 0.07], tail: 'short', tailL: 0.08, cols: [0xe8e4dc, 0xc8c0b4, 0x9a8a78, 0x6a5a4a], belly: 0xf0ece4, hoof: 0x2a2420, stride: 1.1, lift: 0.1 },
  lurker: { pred: 1, len: 1.7, bw: 0.25, bh: 0.15, back: 0.42, hipH: 0.4, legT: 0.07, legB: 0.05, uLeg: 0.16, lLeg: 0.18, neckL: 0.15, neckA: 0.05, neckR: 0.13, headL: 0.6, headR: 0.14, ear: [0.001, 0.001], tail: 'thin', tailL: 1.3, cols: [0x4a5a32, 0x3a4a2a, 0x5a6a3a], belly: 0x8a8a5a, hoof: 0x2a3020, paw: true, stride: 0.9, lift: 0.05 },
  crab: { crab: true, cols: [0xc8502a, 0xb8401e, 0xd8683a], stride: 0.6, back: 0, bh: 0, bw: 0.5 },
  shellback: { crab: true, cols: [0x34506a, 0x3a4a5a], stride: 0.9, back: 0, bh: 0, bw: 0.9 },
  king_crab: { crab: true, cols: [0xa8281a], stride: 1.4, back: 0, bh: 0, bw: 1.8 },
  sporeling: { fae: true, cols: [0x8a5ab0, 0xb04a7a, 0x4a8aa0], stride: 0.5, back: 0, bh: 0, bw: 0.3 },
  giant_toad: { fae: true, cols: [0x5a7a3a, 0x6a6a2a, 0x4a6a5a], stride: 1.2, back: 0, bh: 0, bw: 0.9 },
  wisp: { fae: true, cols: [0x9ad8ff, 0xc8a0ff, 0x8affd0], stride: 1, back: 0, bh: 0, bw: 0.2 },
  shark: { sea: true, cols: [0x5a6670, 0x56626e, 0x606a72], stride: 1, back: 0, bh: 0, bw: 0.4 },
  whale: { sea: true, cols: [0x2e3a48, 0x343e4a], stride: 1, back: 0, bh: 0, bw: 1.5 },
  leviathan: { sea: true, cols: [0x1e4a4a], stride: 1, back: 0, bh: 0, bw: 1.2 },
  galleon: { boat: true, len: 24, beam: 7.2, cols: [0x5a3a22], stride: 1, back: 0, bh: 0, bw: 2 },
  rowboat: { boat: true, len: 3.2, beam: 1.2, cols: [0x7a5232, 0x6a4a2e, 0x8a5e38], stride: 1, back: 0, bh: 0, bw: 0.3 },
  sailboat: { boat: true, len: 13, beam: 4.4, cols: [0x7a5232, 0x5e4028, 0x8a6a48], stride: 1, back: 0, bh: 0, bw: 0.4 },
  chicken: { bird: true, cols: [0xf0ece4, 0x9a5a2a, 0x6a4a2a, 0xd8c8a8], comb: 0xd02a1a, leg: 0xd8a830, stride: 0.3 }
};
const UNIT_CYL = {}; function unitCyl(rt, rb, n = 6) { const k = rt + '|' + rb + '|' + n; return UNIT_CYL[k] || (UNIT_CYL[k] = new THREE.CylinderGeometry(rt, rb, 1, n).translate(0, 0.5, 0)); }
const _bA = new V3(), _bB = new V3(), _bM = new V3(), _bE = new V3(), _bP = new V3(), _bQ = new V3(), _hd = new V3(), _hu = new V3(), _hp2 = new V3();
const BEAST_SEX = { chicken: [1.15, 1], horse: [1.04, 0.97], deer: [1.06, 0.94], lion: [1.08, 0.9], wolf: [1.06, 0.95], rabbit: [1.04, 0.98] };   // male, female size
const BEAST_HEAD = { wolf: 'canine', snow_wolf: 'canine', ash_hound: 'canine', fox: 'canine', bear: 'bear', lion: 'lion', boar: 'boar', horse: 'horse', deer: 'deer', elk: 'deer', goat: 'goat', rabbit: 'rabbit', lurker: 'croc' };
function limb(mesh, a, b, ref) { orientTo(mesh, a, b, ref); mesh.scale.set(1, Math.max(0.001, a.distanceTo(b)), 1); }

class Beast {
  constructor(o) {
    this.sp = o.sp; this.D = BEAST_DEF[o.sp] || BEAST_DEF.deer; this.scene = o.scene === undefined ? scene : o.scene; this.beast = true; this.net = true;
    this.pos = (o.pos || new V3()).clone(); this.vel = new V3(); this.yaw = o.yaw || 0; this.faceYaw = this.yaw; this.rYaw = this.yaw;
    this.alive = true; this.state = 'active'; this.gone = false; this.deadT = 0; this.hp = 100; this.missing = new Set(); this.equip = {}; this.combat = { st: 'idle', dir: 'right' };
    this.joints = {}; this.prevJ = {}; for (const n of JOINTS) { this.joints[n] = new V3(); this.prevJ[n] = new V3(); }
    this.phase = Math.random() * 6; this.grazeT = rand(2, 6); this.graze = 0; this.bite = -1; this.fall = 0; this.flinch = new V3(); this.flinchV = new V3(); this.y = 0; this.ear = 0;
    this.rag = null; this.cape = null; this.weaponObj = null; this.offObj = null; this.ring = null; this.tag = null; this.charging = 0; this.sleeping = false; this.rider = 0;
    this.seed = o.seed || Math.floor(Math.random() * 1e6); this.sex = o.sex || null; this.ag = o.ag == null ? 1 : o.ag; this.sizeUp();
    this.stag = this.D.antlers && (this.sex ? this.sex === 'm' && this.ag >= 0.6 : this.seed % 2 === 0);
    this.build(); if (this.scene) this.scene.add(this.root); this.pose(0);
  }
  M(c) { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 }); m.userData.grain = this.D && this.D.boat ? 1.2 : 2.0; return m; }   // fur and hide take a stronger grain than paint
  /* males, females and young: young ones are smaller with long legs, big heads and short muzzles and tails; males are a little bigger */
  sizeUp() {
    const young = this.ag < 1, j = young ? 1 - this.ag : 0, SK = BEAST_SEX[this.sp];
    this.chick = this.D.bird && this.ag < 0.5; this.ks = SH.youngScale(this.ag) * (SK && this.sex && !young ? SK[this.sex === 'm' ? 0 : 1] : 1);
    if (this.D.bird || !(young || this.sex)) return; const D = this.D = Object.assign({}, this.D);
    if (young) { const lk = 1 + 0.22 * j, dl = (D.uLeg + D.lLeg) * (lk - 1); D.uLeg *= lk; D.lLeg *= lk; D.back += dl; D.hipH += dl; D.len *= 1 - 0.16 * j; D.bh *= 1 - 0.1 * j; D.bw *= 1 - 0.08 * j;
      D.headR *= 1 + 0.28 * j; D.headL *= 1 - 0.18 * j; D.neckL *= 1 - 0.2 * j; D.tailL *= 1 - 0.45 * j; D.ear = [D.ear[0] * (1 + 0.2 * j), D.ear[1] * (1 + 0.18 * j)]; D.stride *= 1 - 0.2 * j; }
    else if (this.sex === 'm') { D.neckR *= this.sp === 'horse' ? 1.22 : 1.08; D.bw *= 1.04; }
    else { D.neckR *= 0.95; }
  }
  build() {
    const D = this.D, g = this.root = new THREE.Group(); const col = D.cols[this.seed % D.cols.length]; const m = this.M(col); this.mat = m;
    const add = (geo, mt) => { const x = new THREE.Mesh(geo, mt); x.castShadow = true; g.add(x); return x; };
    if (D.boat) { this.boatParts = boatModel(g, this.sp, c => this.M(c), col); return; }
    if (D.sea) { this.seaParts = seaModel(g, this.sp, c => this.M(c), col); return; }
    if (D.fae) { this.faeParts = faeModel(g, this.sp, c => this.M(c), col); return; }
    if (D.crab) { this.crabParts = crabModel(g, this.sp, c => this.M(c), col); return; }
    if (D.bird) {
      this.body = add(new THREE.SphereGeometry(1, 10, 8), m); this.body.scale.set(0.12, 0.12, 0.16);
      this.headM = add(new THREE.SphereGeometry(0.058, 8, 6), m); this.beak = add(new THREE.ConeGeometry(0.018, 0.05, 5), this.M(0xe0a030)); this.comb = add(new THREE.BoxGeometry(0.012, 0.045, 0.06), this.M(D.comb));
      { const ey = this.M(0x101010), wt = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 5), this.M(D.comb)); wt.scale.set(0.012, 0.022, 0.012); wt.position.set(0, -0.045, 0.045); this.headM.add(wt); for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.009, 5, 4), ey); e.position.set(s * 0.045, 0.012, 0.028); this.headM.add(e); } }
      this.tailM = add(new THREE.ConeGeometry(0.07, 0.14, 5), m); this.wings = [-1, 1].map(() => { const w = add(new THREE.SphereGeometry(1, 6, 5), m); w.scale.set(0.025, 0.07, 0.11); return w; });
      this.legs = [-1, 1].map(side => ({ side, front: false, up: add(unitCyl(0.012, 0.012, 4), this.M(D.leg)), lo: add(unitCyl(0.009, 0.009, 4), this.M(D.leg)), off: side < 0 ? 0 : 0.5 }));
      const wat = this.headM.children[0];
      if (this.chick) {   // a round ball of yellow down with a big head, no comb, a stub of a tail
        const dn = this.M([0xf2d65a, 0xe8c860, 0x9a7a4a][this.seed % 3]); for (const x of [this.body, this.headM, this.tailM, ...this.wings]) x.material = dn; this.comb.visible = false; wat.visible = false;
        this.body.scale.set(0.12, 0.118, 0.125); this.headM.scale.setScalar(1.45); this.tailM.scale.setScalar(0.35); this.wings.forEach(w => w.scale.set(0.022, 0.05, 0.07));
      } else if (this.sex === 'm') {   // a rooster: tall comb and wattles, a golden hackle cape, long arching sickle feathers
        const C = [[0x8a3a1a, 0xd8842a, 0x1a2e26], [0xf0ece4, 0xf6efd8, 0xf0ece4], [0x2a2420, 0x3a4a3a, 0x10241c]][this.seed % 3], bm = this.M(C[0]), hk = this.M(C[1]), tl = this.M(C[2]);
        for (const x of [this.body, this.headM, ...this.wings]) x.material = bm; this.comb.scale.set(1.25, 1.9, 1.5); wat.scale.set(0.016, 0.036, 0.016); wat.position.y = -0.055;
        const hac = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), hk); hac.scale.set(0.075, 0.07, 0.065); hac.position.set(0, -0.05, -0.03); this.headM.add(hac);
        this.tailM.material = tl; this.tailM.scale.set(0.8, 1.2, 0.6); for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 5), tl); f.scale.set(0.012, 0.13 - i * 0.015, 0.035); f.position.set((i % 2 ? 1 : -1) * 0.012, 0.09 + i * 0.01, -0.02 - i * 0.022); f.rotation.x = -0.35 - i * 0.28; this.tailM.add(f); }
        this.rooster = true;
      }
      return;
    }
    { const bk = { canine: 'dog', lion: 'dog', bear: 'bear', boar: 'boar', horse: 'hoof', deer: 'hoof', goat: 'hoof' }[BEAST_HEAD[this.sp]]; this.body = add(bk ? GX.body(bk) : new THREE.SphereGeometry(1, 12, 9), m); }   // a shaped trunk: deep chest, tucked flank, rounded rump
    this.body.scale.set(D.bw, D.bh, D.len / 2);
    if (D.belly) { this.bellyM = add(new THREE.SphereGeometry(1, 10, 7), this.M(D.belly)); this.bellyM.scale.set(D.bw * 0.85, D.bh * 0.7, D.len * 0.4); }
    this.neckM = add(unitCyl(D.neckR * 0.8, D.neckR, 7), m);
    this.headM = add(D.sp === 'lion' || (D.paw && this.sp === 'lion') ? new THREE.SphereGeometry(1, 10, 8) : unitCyl(D.headR * 0.65, D.headR, 7), m);
    if (D.paw) { this.headM.scale.setScalar(D.headR); this.muzzle = add(new THREE.SphereGeometry(1, 8, 6), this.M(D.belly)); this.muzzle.scale.set(D.headR * 0.55, D.headR * 0.45, D.headR * 0.55); }
    this.ears = [-1, 1].map(() => add(new THREE.ConeGeometry(D.ear[0], D.ear[1], 5), m));
    if (D.mane) { this.maneM = add(new THREE.BoxGeometry(0.05, 1, 0.13).translate(0, 0.5, 0), this.M(D.mane)); }
    this.tailM = add(D.tail === 'puff' ? new THREE.SphereGeometry(D.tailL, 6, 5) : unitCyl(D.tail === 'hair' ? 0.07 : 0.025, D.tail === 'hair' ? 0.035 : 0.035, 5), D.tail === 'hair' ? this.M(D.mane) : D.tail === 'puff' ? this.M(0xf4f0e8) : m);
    if (D.tail === 'thin') { this.tuft = add(new THREE.SphereGeometry(0.045, 6, 5), this.M(0x4a3020)); }
    if (this.stag) { this.antl = []; for (let i = 0; i < 6; i++) this.antl.push(add(unitCyl(0.008, 0.014, 4), this.M(0xd8c8a0))); }
    const lm = this.M(D.legCol || col), hm = this.M(D.hoof);
    this.legs = [];
    for (const front of [true, false]) for (const side of [-1, 1]) {
      const L = { front, side, up: add(unitCyl(D.legT * 0.8, D.legT, 6), lm), lo: add(unitCyl(D.legB, D.legB * 1.15, 6), lm), hoof: add(D.paw ? new THREE.SphereGeometry(D.legB * 1.5, 6, 5) : unitCyl(D.legB * 1.15, D.legB * 1.3, 6), hm) };
      L.off = front ? (side < 0 ? 0 : 0.5) : (side < 0 ? 0.25 : 0.75); L.ham = add(new THREE.SphereGeometry(0.5, 8, 6).translate(0, 0.2, 0), m); this.legs.push(L);   // the muscled top of each leg
    }
    this.buildHead(col);
    if (this.ag < 0.75 && (this.sp === 'deer' || this.sp === 'elk' || this.sp === 'lion')) {   // fawns and cubs are dappled
      const sm = this.M(this.sp === 'lion' ? 0x8a6a46 : 0xf4ecdc); for (let i = 0; i < 14; i++) { const a = (i * 2.399) % 6.283, z = -0.75 + (i / 13) * 1.4, y = 0.35 + 0.45 * Math.abs(Math.sin(a)), x = Math.cos(a) * 0.9; const v = new V3(x, y, z).normalize(); const sp = new THREE.Mesh(new THREE.SphereGeometry(1, 5, 4), sm); sp.position.copy(v); sp.scale.set(0.09, 0.09, 0.07); this.body.add(sp); } }
    this.maneW = this.sp === 'horse' ? (this.ag < 1 ? 0.6 : this.sex === 'm' ? 1.5 : 1) : 1;
  }
  /* a proper head for each kind of animal, built in head space (origin where the neck meets the skull, +z along the head, +y up) and posed each frame */
  buildHead(col) {
    const D = this.D, sp = this.sp, kind = BEAST_HEAD[sp]; if (!kind) return; const R = D.headR, L = D.headL, h = this.headG = new THREE.Group(); this.root.add(h);
    const m = this.mat, dark = this.M(0x141010), bel = this.M(D.belly || col), horn = this.M(0xd8ccb0), pink = this.M(0xc88078);
    const S = (mt, x, y, z, sx, sy, sz, n) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, n || 9, n ? Math.max(5, n - 2) : 7), mt); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; h.add(o); return o; };
    const C = (mt, r, len, x, y, z, rx, ry, rz, n) => { const o = new THREE.Mesh(new THREE.ConeGeometry(r, len, n || 5), mt); o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = true; h.add(o); return o; };
    const eyes = (x, y, z, r, mt) => { for (const s of [-1, 1]) S(mt || dark, s * x, y, z, r, r, r * 0.8, 6); };
    this.headM.visible = false; if (this.muzzle) this.muzzle.visible = false; for (const e of this.ears) e.visible = false;
    if (kind === 'canine') {   // a wolf's or fox's long tapered muzzle, black nose, pointed ears, a ruff at the throat
      S(m, 0, 0.02, R * 0.55, R * 1.0, R * 0.92, R * 1.05); S(m, 0, -R * 0.18, R + L * 0.32, R * 0.48, R * 0.42, L * 0.42); S(bel, 0, -R * 0.42, R + L * 0.25, R * 0.42, R * 0.2, L * 0.36);
      S(dark, 0, -R * 0.08, R + L * 0.72, R * 0.17, R * 0.14, R * 0.14, 6); eyes(R * 0.48, R * 0.3, R * 1.08, R * 0.13, sp === 'ash_hound' ? new THREE.MeshBasicMaterial({ color: 0xff6a1a }) : dark);
      for (const s of [-1, 1]) C(m, D.ear[0] * 1.3, D.ear[1] * (sp === 'fox' ? 1.5 : 1.2), s * R * 0.55, R * 0.95, R * 0.25, -0.25, 0, -s * 0.3, 4);
      if (sp !== 'fox' && this.ag >= 0.5) S(m, 0, -R * 0.3, -R * 0.1, R * (this.sex === 'm' ? 1.45 : 1.3), R * (this.sex === 'm' ? 1.28 : 1.15), R * 0.9);   // ruff, fuller on males
    } else if (kind === 'bear') {   // a big round head, a short pale snout, round ears
      S(m, 0, 0.02, R * 0.6, R * 1.12, R * 1.0, R * 1.05); S(bel, 0, -R * 0.2, R * 1.45, R * 0.55, R * 0.45, R * 0.6); S(dark, 0, -R * 0.05, R * 2.0, R * 0.2, R * 0.15, R * 0.12, 6);
      eyes(R * 0.48, R * 0.28, R * 1.35, R * 0.1); for (const s of [-1, 1]) S(m, s * R * 0.72, R * 0.88, R * 0.3, R * 0.26, R * 0.26, R * 0.14, 7);
    } else if (kind === 'lion') {   // a cat's face; males wear a great mane
      S(m, 0, 0, R * 0.6, R * 1.2, R * 1.1, R * 1.1); S(bel, 0, -R * 0.3, R * 1.45, R * 0.62, R * 0.48, R * 0.52); S(this.M(0x6a3a2a), 0, -R * 0.05, R * 1.92, R * 0.2, R * 0.15, R * 0.12, 6);
      eyes(R * 0.5, R * 0.3, R * 1.5, R * 0.12, this.M(0xc8a030)); for (const s of [-1, 1]) S(m, s * R * 0.62, R * 0.82, R * 0.25, R * 0.22, R * 0.24, R * 0.1, 7);
      if (this.sex ? this.sex === 'm' && this.ag >= 0.6 : this.seed % 2 === 0) S(this.M(0x6a4020), 0, -R * 0.1, R * 0.05, R * 1.75 * (this.ag < 1 ? 0.75 : 1), R * 1.75 * (this.ag < 1 ? 0.75 : 1), R * 1.0, 10);
    } else if (kind === 'boar') {   // a long wedge head: heavy brow and jowls, a flat pink snout with nostrils, tusks curling up from the lower jaw, small eyes, big leaf ears, a bristle crest
      S(m, 0, R * 0.05, L * 0.3, R * 1.0, R * 1.08, L * 0.5); S(m, 0, -R * 0.12, L * 0.68, R * 0.62, R * 0.62, L * 0.36);
      for (const s of [-1, 1]) S(m, s * R * 0.5, -R * 0.35, L * 0.3, R * 0.42, R * 0.45, L * 0.3);   // jowls
      const sn = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.5, R * 0.56, R * 0.2, 12), pink); sn.rotation.x = Math.PI / 2; sn.position.set(0, -R * 0.14, L * 1.0); h.add(sn);
      for (const s of [-1, 1]) { S(dark, s * R * 0.19, -R * 0.12, L * 1.0 + R * 0.1, R * 0.09, R * 0.12, R * 0.03, 6); C(horn, R * 0.1, R * 0.62, s * R * 0.5, -R * 0.2, L * 0.76, -0.55, 0, s * 0.75, 6);
        const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), m); ear.scale.set(D.ear[0] * 1.3, D.ear[1] * 1.1, D.ear[0] * 0.45); ear.position.set(s * R * 0.7, R * 0.95, L * 0.04); ear.rotation.set(-0.5, 0, -s * 0.75); h.add(ear); }
      { const cr = this.M(D.legCol); for (let i = 0; i < 5; i++) C(cr, R * 0.09, R * 0.3, 0, R * 1.02 - i * R * 0.04, L * (0.4 - i * 0.12), -0.6, 0, 0, 4); }   // crest
      eyes(R * 0.66, R * 0.42, L * 0.5, R * 0.1);
    } else if (kind === 'horse' || kind === 'deer' || kind === 'goat') {   // a long grazer's head: broad brow, tapering muzzle, nostrils, eyes on the sides, tall ears
      const big = kind === 'horse'; S(m, 0, 0, L * 0.22, R * 1.0, R * 1.15, R * 1.25); S(m, 0, -R * 0.05, L * 0.62, R * 0.78, R * 0.85, L * 0.42); S(kind === 'horse' ? this.M(0x3a2e28) : dark, 0, -R * 0.15, L * 0.98, R * 0.62, R * 0.6, R * 0.4, 7);
      for (const s of [-1, 1]) S(dark, s * R * 0.32, -R * 0.12, L * 1.08, R * 0.12, R * 0.14, R * 0.06, 5);
      eyes(R * 0.85, R * 0.45, L * 0.25, R * 0.16); for (const s of [-1, 1]) C(m, D.ear[0] * 1.1, D.ear[1] * (kind === 'deer' ? 1.3 : 1.1), s * R * 0.5, R * 1.05, L * 0.02, -0.35, 0, -s * (kind === 'deer' ? 0.7 : 0.25), 4);
      if (big && D.mane) S(this.M(D.mane), 0, R * 0.95, L * 0.18, R * 0.35, R * 0.3, R * 0.6, 6);   // forelock
      if (kind === 'goat') { for (const s of [-1, 1]) { C(horn, R * 0.22, R * 1.4, s * R * 0.35, R * 1.25, -R * 0.15, -1.2, 0, -s * 0.2, 6); C(horn, R * 0.12, R * 1.0, s * R * 0.42, R * 1.45, -R * 1.0, -2.3, 0, -s * 0.25, 5); } C(this.M(0x8a7a6a), R * 0.2, R * 0.9, 0, -R * 0.95, L * 0.65, Math.PI + 0.3, 0, 0, 5); }
      if (sp === 'elk') S(this.M(0x3a2a1a), 0, -R * 0.9, L * 0.15, R * 0.5, R * 0.7, R * 0.6, 7);   // dewlap
    } else if (kind === 'rabbit') {   // a round head, long upright ears, big dark eyes, a pink nose; does carry a fold of fur under the chin
      if (this.sex === 'f' && this.ag >= 1) S(m, 0, -R * 0.78, R * 0.3, R * 0.6, R * 0.38, R * 0.55);
      S(m, 0, 0, R * 0.6, R * 1.0, R * 0.95, R * 1.1); S(bel, 0, -R * 0.3, R * 1.35, R * 0.45, R * 0.35, R * 0.4); S(pink, 0, -R * 0.1, R * 1.62, R * 0.14, R * 0.1, R * 0.08, 5);
      eyes(R * 0.62, R * 0.28, R * 1.05, R * 0.2); for (const s of [-1, 1]) { const e = S(m, s * R * 0.35, R * 0.8 + D.ear[1] * 0.45, R * 0.25, D.ear[0] * 1.1, D.ear[1] * 0.55, D.ear[0] * 0.5, 7); e.rotation.z = -s * 0.15; S(pink, s * R * 0.35, R * 0.8 + D.ear[1] * 0.45, R * 0.25 + D.ear[0] * 0.35, D.ear[0] * 0.6, D.ear[1] * 0.42, D.ear[0] * 0.2, 6).rotation.z = -s * 0.15; }
    } else if (kind === 'croc') {   // a long flat jaw lined with teeth, eyes and nostrils riding on top
      S(m, 0, 0, R * 0.6, R * 1.15, R * 0.8, R * 1.0); S(m, 0, -R * 0.1, R + L * 0.42, R * 0.75, R * 0.42, L * 0.55); S(bel, 0, -R * 0.42, R + L * 0.38, R * 0.68, R * 0.14, L * 0.5);
      for (const s of [-1, 1]) { S(m, s * R * 0.55, R * 0.55, R * 0.8, R * 0.3, R * 0.3, R * 0.3, 6); S(this.M(0xd8c030), s * R * 0.62, R * 0.62, R * 0.95, R * 0.14, R * 0.14, R * 0.1, 5); for (let i = 0; i < 6; i++) C(horn, R * 0.06, R * 0.22, s * R * 0.62, -R * 0.32, R + L * (0.05 + i * 0.15), Math.PI, 0, 0, 3); S(dark, s * R * 0.2, R * 0.12, R + L * 0.95, R * 0.08, R * 0.06, R * 0.06, 5); }
    }
    // body touches: a bear's shoulder hump, a boar's bristle ridge, scutes down a lurker's back, a fox's white tail tip and bushy brushes
    if (sp === 'bear') { this.hump = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 7), m); this.hump.scale.set(D.bw * 0.75, D.bh * 0.6, D.len * 0.22); this.root.add(this.hump); }
    if (sp === 'boar' || kind === 'croc') { this.ridge = []; for (let i = 0; i < (kind === 'croc' ? 9 : 7); i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(kind === 'croc' ? 0.035 : 0.03, kind === 'croc' ? 0.07 : 0.06, 4), kind === 'croc' ? this.M(0x2a3a1a) : this.M(D.legCol || 0x1a1412)); this.root.add(c); this.ridge.push(c); } }
    mergeGroup(h);   // the head's pieces become one mesh per colour
    if (D.tail === 'hair' && kind === 'canine') { this.brush = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6).translate(0, 0.5, 0), sp === 'ash_hound' ? m : this.M(D.mane || col)); this.root.add(this.brush); this.tailM.visible = false; if (sp === 'fox') { this.tip = new THREE.Mesh(new THREE.SphereGeometry(1, 7, 5), this.M(0xf4f0ea)); this.root.add(this.tip); } }
  }
  poseHead(B, E, cy, pitch) {
    const h = this.headG; if (h) { _hd.subVectors(E, B).normalize(); _hu.set(0, 1, 0).addScaledVector(_hd, -_hd.y).normalize(); orientTo(h, B, _hp2.copy(B).add(_hu), _hd); }
    const D = this.D; if (this.hump) { this.hump.position.set(0, cy + D.bh * 0.72, D.len * 0.22); this.hump.rotation.set(-pitch, 0, 0); }
    if (this.ridge) this.ridge.forEach((c, i) => { const t = i / (this.ridge.length - 1), z = D.len * (0.32 - t * 0.7); c.position.set(0, cy + D.bh * Math.sqrt(Math.max(0, 1 - Math.pow(z / (D.len / 2), 2))) * 0.98, z); c.rotation.set(-0.3 - pitch, 0, 0); });
  }
  /* world-space saddle point and forward for riders */
  /* barding and bags, worn over the trunk (four-legged animals) */
  setGear(pg) {
    const sig = pg ? pg.join(',') : ''; if (sig === (this.gearSig || '')) return; this.gearSig = sig; if (this.gearG) { this.root.remove(this.gearG); this.gearG = null; } const D = this.D; if (!pg || !D || !D.len || !D.bw || D.boat) return;
    const g = this.gearG = new THREE.Group(), L = D.len / 2, mm = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.9 }, o || {})), bx = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    if (pg[0]) { const iron = pg[0] === 'barding_iron', m = iron ? mm(0x9aa0a8, { roughness: 0.42, metalness: 0.75 }) : mm(0x8a5a32), tr = iron ? mm(0x596069, { roughness: 0.5, metalness: 0.7 }) : mm(0x55381f);
      const sh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), m); sh.scale.set(D.bw * 1.14, D.bh * 1.14, L * 0.86); sh.castShadow = true; g.add(sh);
      bx(D.bw * 2.34, D.bh * 0.16, L * 0.1, 0, -D.bh * 0.12, L * 0.66, tr); bx(D.bw * 2.34, D.bh * 0.16, L * 0.1, 0, -D.bh * 0.12, -L * 0.66, tr); bx(D.bw * 0.2, D.bh * 0.1, L * 1.5, 0, D.bh * 1.14, 0, tr);
      bx(D.bw * 1.5, D.bh * 1.1, L * 0.12, 0, -D.bh * 0.1, L * 0.93, m).rotation.x = -0.25; }
    if (pg[1]) { const lt = mm(0x8a5a32), dk = mm(0x55381f); for (const sx of [-1, 1]) { bx(D.bw * 0.55, D.bh * 1.0, L * 0.5, sx * D.bw * 1.22, -D.bh * 0.15, -L * 0.3, lt); bx(D.bw * 0.6, D.bh * 0.3, L * 0.54, sx * D.bw * 1.22, D.bh * 0.32, -L * 0.3, dk); } bx(D.bw * 2.5, D.bh * 0.1, L * 0.16, 0, D.bh * (pg[0] ? 1.2 : 1.02), -L * 0.3, dk); }
    this.root.add(g);
  }
  saddle(out, seat) { const D = this.D; this.root.updateMatrixWorld(); if (D.boat) { const st = (SH.BOATS[this.sp].seats[seat || 0]) || [0, 0]; return this.root.localToWorld(out.set(st[0], SH.BOATS[this.sp].deck ? SH.SHIPS[this.sp].deck[0] + 0.95 : this.sp === 'rowboat' ? 0.26 : 0.38, st[1])); } return this.root.localToWorld(out.set(0, D.back + D.bh + 0.13 + this.y, -0.06)); }
  /* sea creatures swim at the depth the server gives (gy); the body sways and the tail beats with speed; a bite opens the jaws.
     The Leviathan's body is a chain of segments laid along the path its head has swum, rising and falling in humps */
  poseSea(sp) {
    const SP = SH.SPECIES[this.sp], P = this.seaParts, t = G.time + (this.seed % 100), g = this.root, dead = this.state === 'dead', L = SP.len;
    const ph = (this.swPh = (this.swPh || 0) + (0.016) * (1.5 + sp * (this.sp === 'whale' ? 0.25 : 0.9)));
    const bite = this.bite >= 0 ? Math.sin(Math.min(1, this.bite / 0.45) * Math.PI) : 0;
    const pitch = this.sp === 'whale' ? Math.sin(t * 0.35) * 0.05 : 0;
    g.rotation.set(pitch - bite * (this.sp === 'leviathan' ? 0.5 : 0.15), this.rYaw + Math.sin(ph) * (this.sp === 'whale' ? 0.02 : 0.07), dead ? Math.min(Math.PI, (this.deadT || 0) * 1.2) : Math.sin(t * 0.8) * 0.04, 'YXZ');
    if (P.tail) P.tail.rotation.y = Math.sin(ph * 2.2) * (this.sp === 'whale' ? 0.05 : 0.35); if (P.fluke) P.fluke.rotation.x = Math.sin(ph * 1.2) * 0.35;
    if (P.jaw) P.jaw.rotation.x = 0.05 + bite * 0.7;
    if (P.segs) {   // the serpent's body follows the trail of its head
      const tr = this.trail || (this.trail = []), hx = this.pos.x, hz = this.pos.z, last = tr[0]; if (!last || Math.hypot(last.x - hx, last.z - hz) > 0.4) { tr.unshift({ x: hx, z: hz, y: g.position.y }); if (tr.length > 120) tr.pop(); }
      g.updateMatrixWorld(true); let k = 0, acc = 0; const sp0 = L / P.segs.length;
      for (let i = 0; i < P.segs.length; i++) { const want = (i + 1) * sp0; while (k < tr.length - 1 && acc + Math.hypot(tr[k + 1].x - tr[k].x, tr[k + 1].z - tr[k].z) < want) { acc += Math.hypot(tr[k + 1].x - tr[k].x, tr[k + 1].z - tr[k].z); k++; }
        const a = tr[Math.min(k, tr.length - 1)] || { x: hx, z: hz, y: g.position.y }, b = tr[Math.min(k + 1, tr.length - 1)] || a, seg = Math.hypot(b.x - a.x, b.z - a.z) || 1, u = clamp((want - acc) / seg, 0, 1);
        const wx = a.x + (b.x - a.x) * u || hx - Math.sin(this.rYaw) * want, wz = a.z + (b.z - a.z) * u || hz - Math.cos(this.rYaw) * want, wy = (a.y + (b.y - a.y) * u) + Math.sin(t * 1.4 - i * 0.9) * 0.9 * (dead ? 0 : 1) - (dead ? Math.min(6, (this.deadT || 0) * 0.5) : 0);
        const q = g.worldToLocal(_seaV.set(tr.length > 1 ? wx : hx - Math.sin(this.rYaw) * want, wy, tr.length > 1 ? wz : hz - Math.cos(this.rYaw) * want)); P.segs[i].position.copy(q); }
    }
    if (dead) g.position.y -= Math.min(3, (this.deadT || 0) * 0.25); else if (typeof Sea !== 'undefined' && Sea.on && g.position.y > SH.WL - 2) g.position.y += Sea.h(this.pos.x, this.pos.z) * clamp((g.position.y - (SH.WL - 2)) / 1.4, 0, 1);
    this.y = 0; const h = L / 2; this._head = (this._head || new V3()).set(0, 0.3, h * 0.85); this._neck = (this._neck || new V3()).set(0, 0.3, h * 0.5); this._sh = (this._sh || new V3()).set(0, 0.2, h * 0.3); this._hp = (this._hp || new V3()).set(0, 0.2, -h * 0.3); this._fl = (this._fl || new V3()).set(0, 0, h * 0.4); this._hl = (this._hl || new V3()).set(0, 0, -h * 0.4);
    if (!this.body) this.body = { position: new V3(0, 0.2, 0) }; this.syncJ();
  }
  /* the fae creatures: a waddling mushroom man, a squat toad that hops when it moves, a bobbing ball of light */
  poseFae(sp, dt) {
    const P = this.faeParts, g = this.root, t = G.time + (this.seed % 100), dead = this.state === 'dead', bite = this.bite >= 0 ? Math.sin(Math.min(1, this.bite / 0.45) * Math.PI) : 0; this.ph = (this.ph || 0) + (dt || 0.016) * (2 + sp * 3);
    if (this.sp === 'sporeling') { g.rotation.set(dead ? -Math.PI / 2 * Math.min(1, (this.deadT || 0) * 2) : Math.sin(this.ph * 2) * 0.05 * Math.min(1, sp) - bite * 0.3, this.rYaw, Math.sin(this.ph) * 0.12 * Math.min(1, sp), 'YXZ'); if (P.legs) P.legs.forEach((l, i) => l.rotation.x = Math.sin(this.ph * 2 + i * Math.PI) * 0.6 * Math.min(1, sp)); if (P.cap) P.cap.scale.setScalar(1 + bite * 0.25); }
    else if (this.sp === 'giant_toad') { const hop = sp > 0.5 ? Math.max(0, Math.sin(this.ph * 1.6)) : 0; g.position.y += hop * 0.6; g.rotation.set(-hop * 0.25 + (dead ? 0 : 0), this.rYaw, dead ? Math.min(Math.PI, (this.deadT || 0) * 3) : 0, 'YXZ'); if (P.jaw) P.jaw.rotation.x = bite * 0.6; if (P.tongue) { P.tongue.visible = bite > 0.2; P.tongue.scale.z = 0.4 + bite * 3; } if (P.throat) P.throat.scale.setScalar(1 + Math.max(0, Math.sin(t * 3)) * 0.15 + (this.full ? 0.4 : 0)); }
    else if (this.sp === 'wisp') { g.rotation.set(0, t * 1.5, 0); const s = dead ? Math.max(0.01, 1 - (this.deadT || 0) * 2) : 1 + Math.sin(t * 5) * 0.12; if (P.core) P.core.scale.setScalar(s); if (P.glow) P.glow.scale.setScalar(s * 1.6); if (P.motes) P.motes.forEach((m, i) => { const a = t * 2 + i * 2.1; m.position.set(Math.cos(a) * 0.4, Math.sin(t * 3 + i) * 0.2, Math.sin(a) * 0.4); }); }
    this.y = 0; const h = 0.5; this._head = (this._head || new V3()).set(0, 1, 0.2); this._neck = (this._neck || new V3()).set(0, 0.8, 0.1); this._sh = (this._sh || new V3()).set(0, 0.6, 0.1); this._hp = (this._hp || new V3()).set(0, 0.4, -0.1); this._fl = (this._fl || new V3()).set(0, 0, h * 0.4); this._hl = (this._hl || new V3()).set(0, 0, -h * 0.4);
    if (!this.body) this.body = { position: new V3(0, 0.4, 0) }; this.syncJ();
  }
  /* crabs scuttle: legs ripple in waves, the body sways side to side, claws snap open on a pinch */
  poseCrab(sp, dt) {
    const P = this.crabParts, g = this.root, dead = this.state === 'dead', bite = this.bite >= 0 ? Math.sin(Math.min(1, this.bite / 0.45) * Math.PI) : 0; this.ph = (this.ph || 0) + (dt || 0.016) * (3 + sp * 5);
    g.rotation.set(dead ? 0 : Math.sin(this.ph * 2) * 0.03 * Math.min(1, sp), this.rYaw, dead ? Math.min(Math.PI, (this.deadT || 0) * 3) : Math.sin(this.ph) * 0.06 * Math.min(1, sp), 'YXZ'); if (!dead) g.position.y += Math.abs(Math.sin(this.ph * 2)) * 0.03 * Math.min(1, sp);
    P.legs.forEach((l, i) => { const k = i % 4, sd = i < 4 ? 1 : -1; l.rotation.z = sd * (0.55 + Math.sin(this.ph * 2 + k * 0.8 + (sd > 0 ? 0 : Math.PI)) * 0.25 * Math.min(1, sp + 0.1)); l.rotation.y = Math.cos(this.ph * 2 + k * 0.8) * 0.2 * Math.min(1, sp); });
    P.claws.forEach((c, i) => { c.rotation.x = -0.3 - bite * 0.6; c.userData.pin.rotation.y = (i ? -1 : 1) * (0.15 + bite * 0.5 + Math.max(0, Math.sin(G.time * 2 + i)) * 0.1); });
    this.y = 0; const h = 0.5; this._head = (this._head || new V3()).set(0, 0.6, 0.6); this._neck = (this._neck || new V3()).set(0, 0.5, 0.3); this._sh = (this._sh || new V3()).set(0, 0.4, 0.2); this._hp = (this._hp || new V3()).set(0, 0.4, -0.2); this._fl = (this._fl || new V3()).set(0, 0, h * 0.4); this._hl = (this._hl || new V3()).set(0, 0, -h * 0.4);
    if (!this.body) this.body = { position: new V3(0, 0.4, 0) }; this.syncJ();
  }
  /* a boat rides the swell: a slow bob and roll, a lean into turns; the oars sweep while it moves */
  poseBoat(sp) {
    const B = SH.BOATS[this.sp], t = G.time + (this.seed % 100), g = this.root, turn = clamp(angWrap(this.yaw - (this._py ?? this.yaw)) * 8, -0.12, 0.12); this._py = this.yaw;
    const big = !!B.deck; if (big) { const below = Net.deck && Net.deck.lvl === 1 && (Net.chars.get(Net.deck.id) || {}).c === this; if (this.boatParts && this.boatParts.upper) this.boatParts.upper.visible = !below; if (this.boatParts && this.boatParts.wheel) this.boatParts.wheel.rotation.z = (this.wheelA = (this.wheelA || 0) * 0.9 + turn * 6); if (this.boatParts && this.boatParts.sailMat) { const me0 = Net.chars.get(Net.myId), on = (Net.deck && (Net.chars.get(Net.deck.id) || {}).c === this) || (me0 && Net.mountId && (Net.chars.get(Net.mountId) || {}).c === this); const sm = this.boatParts.sailMat; sm.opacity += ((on ? 0.25 : 1) - sm.opacity) * 0.1; sm.depthWrite = sm.opacity > 0.9; } }
    g.position.y += Math.sin(t * 1.3) * (big ? 0.012 : 0.035) - (this.state === 'dead' ? Math.min(6, Math.pow(this.deadT || 0, 1.6) * 0.8) : 0); g.rotation.set(Math.sin(t * 0.9) * (big ? 0.004 : 0.025) + (this.state === 'dead' ? Math.min(0.3, (this.deadT || 0) * 0.09) : 0), this.rYaw, (Math.sin(t * 1.1) * 0.03 - turn * (sp > 1 ? 1 : 0.3)) * (big ? 0.15 : 1) + (this.state === 'dead' ? Math.min(0.5, (this.deadT || 0) * 0.16) : 0), 'YXZ');   // going down: it heels over, the bow lifts and it slides under if (this.state === 'dead') g.rotation.z += Math.min(0.6, (this.deadT || 0) * 0.3);
    { const w = typeof Sea !== 'undefined' && Sea.boat(this); if (w && this.state !== 'dead') { g.position.y += w.y; g.rotation.x += w.pitch; g.rotation.z += w.roll; } }
    const P = this.boatParts; if (P && P.oars) { this.oarPh = (this.oarPh || 0) + Math.min(1, sp / 1.5) * 0.12 * 60 * (1 / 60); const a = Math.sin(this.oarPh * 3.2) * (sp > 0.15 ? 0.6 : 0.08); P.oars.forEach((o, i) => { o.rotation.y = (i ? -1 : 1) * a; o.rotation.z = (i ? 1 : -1) * (0.35 + (sp > 0.15 ? Math.cos(this.oarPh * 3.2) * 0.15 : 0)); }); }
    Structs.placeShip(this); if (P && P.cloth) this.poseSails(P, B);
    this.y = 0; const L = B.len / 2; this._head = (this._head || new V3()).set(0, 0.6, L * 0.8); this._neck = (this._neck || new V3()).set(0, 0.4, L * 0.4); this._sh = (this._sh || new V3()).set(0, 0.3, L * 0.3); this._hp = (this._hp || new V3()).set(0, 0.3, -L * 0.3); this._fl = (this._fl || new V3()).set(0, 0, L * 0.4); this._hl = (this._hl || new V3()).set(0, 0, -L * 0.4);
    if (!this.body) this.body = { position: new V3(0, 0.2, 0) }; this.syncJ();
  }
  /* sails: how far they are let down follows the helm (furled, half, full); the wind over the deck fills them, swings the boom to leeward
     and streams the pennant. Each sail's belly is a weight on a spring, so it fills with a lag, overshoots a little and shivers when the wind drops off it. */
  /* Sails as cloth with weight. The wind comes in gusts, so a sail fills, strains and eases; it overshoots and settles when it takes the wind, shivers along
     its edge when the wind is too fine, and flogs when it is let fly or the boat is head to wind. Ripples run across it faster the harder it blows. */
  poseSails(P, B) {
    const t = G.time, dt = clamp(t - (P.sailT === undefined ? t - 0.016 : P.sailT), 0.001, 0.05), _st = (P.sailT = t), W = Weather.wind, sn = Math.sin(this.rYaw), co = Math.cos(this.rYaw);
    const S = P.sailS || (P.sailS = { f: 0.1, p: 0, pv: 0, q: 0, qv: 0, side: 1, sw: 0, t: 0, g: 1, flog: 0 }), want = [0.1, 0.56, 1][this.sailLv || 0]; S.f += clamp(want - S.f, -dt * 0.9, dt * 0.9);
    const gust = 0.78 + 0.22 * Math.sin(t * 0.37 + this.seed) + 0.16 * Math.sin(t * 1.13 + this.seed * 2.1) + 0.08 * Math.sin(t * 2.9 + this.seed * 0.7); S.g += (gust - S.g) * Math.min(1, dt * 2.5);
    const wx = W.x * W.k * 7 * S.g - this.vel.x, wz = W.z * W.k * 7 * S.g - this.vel.z, ax = wx * co - wz * sn, az = wx * sn + wz * co, am = Math.hypot(ax, az);   // the wind as the boat feels it, in its own frame
    if (Math.abs(ax) > 0.8) { const sd = Math.sign(ax); if (sd !== S.side) { S.side = sd; S.flog = 1; } } const set = Math.max(0, (S.f - 0.1) / 0.9);   // going about: the sail flogs across
    const fine = clamp(1 - (Math.abs(ax) / (am + 0.01)) * 2.2 - Math.max(0, az) / (am + 0.01), 0, 1);   // head to wind: nothing to fill it
    const tp = S.side * Math.min(1.25, am / 6) * (0.35 + 0.65 * Math.min(1, Math.abs(ax) / (am + 0.01) + 0.25)) * set * (1 - fine * 0.8), tq = clamp(az / 5, -0.4, 1.25) * set;   // fore-and-aft sails fill sideways, square sails from astern
    S.pv += ((tp - S.p) * 26 - S.pv * 3.4) * dt; S.p += S.pv * dt; S.qv += ((tq - S.q) * 20 - S.qv * 3.0) * dt; S.q += S.qv * dt;   // lightly damped: it snaps full, bellies past and comes back
    S.flog = Math.max(0, S.flog - dt * 0.9); if (Math.abs(want - S.f) > 0.02) S.flog = Math.max(S.flog, 0.6);
    S.fl = set * clamp(Math.max(1.1 - Math.abs(S.p) * 1.4 - Math.max(0, S.q), fine * 1.6, S.flog * 2.2), 0.14, 2.4) * Math.min(1.3, am / 4);
    S.t += dt * (0.55 + Math.min(2.2, am / 4.5)); S.sw += (clamp(-S.p * 0.55, -0.5, 0.5) - S.sw) * Math.min(1, dt * 3);
    if (P.sail) P.sail.rotation.y = S.sw;
    for (const c of P.cloth) { const a = c.geo.attributes.position, n = c.n, o = [0, 0, 0]; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { c.fn(i / n, j / n, S, o); a.setXYZ(j * (n + 1) + i, o[0], o[1], o[2]); } a.needsUpdate = true; c.geo.computeVertexNormals(); }
  }
  get fwd() { return _bQ.set(Math.sin(this.rYaw), 0, Math.cos(this.rYaw)); }
  netUpdate(dt) {
    if (this.gone) return;
    // animate from how far the body actually moved, so a beast pushing into a tree doesn't run on the spot
    const lp = this._lp || (this._lp = this.pos.clone()); const mdx = this.pos.x - lp.x, mdz = this.pos.z - lp.z, md = Math.hypot(mdx, mdz); lp.copy(this.pos);
    const ms = dt > 0 && md < 3 ? md / dt : 0; this.mspd = this.mspd === undefined ? ms : this.mspd + (Math.min(ms, 12) - this.mspd) * Math.min(1, dt * 6);
    if (md > 1e-3 && md < 3) { const my = Math.atan2(mdx, mdz); this.myaw = this.myaw === undefined ? my : this.myaw + angWrap(my - this.myaw) * Math.min(1, dt * 6); }
    const sp = this.mspd; const runRef = this.sp === 'horse' ? 3.8 : this.sp === 'chicken' ? 1.8 : this.sp === 'rabbit' ? 2 : 3.2; this.gal = clamp((sp - runRef * 0.6) / (runRef * 0.6), 0, 1);
    if (this.state === 'dead') { this.deadT += dt; this.fall = Math.min(1, this.fall + dt * 2.6); }
    else {
      this.phase += dt * sp / (this.D.stride * (1 + this.gal * 1.3)) * Math.PI * 2 * (this.D.hop ? 0.8 : 1);
      if (sp < 0.15) { this.grazeT -= dt; if (this.grazeT < 0) { this.grazeT = this.graze > 0.5 ? rand(3, 8) : rand(2, 5); this.grazeTo = this.graze > 0.5 ? 0 : 1; } } else { this.grazeTo = 0; this.grazeT = rand(1, 4); }
      if (this.sp === 'lion' || this.D.pred) this.grazeTo = 0;
      this.graze += ((this.grazeTo || 0) - this.graze) * Math.min(1, dt * 2.5);
      if (this.bite >= 0) { this.bite += dt; if (this.bite > 0.45) this.bite = -1; }
      this.flinchV.addScaledVector(this.flinch, -120 * dt).multiplyScalar(Math.pow(0.002, dt)); this.flinch.addScaledVector(this.flinchV, dt);
    }
    let ty = this.yaw; if (!this.rider && sp > 0.8 && this.myaw !== undefined && Math.abs(angWrap(this.myaw - ty)) > 0.9) ty = this.myaw;
    const k = Math.min(1, dt * 8); this.rYaw += angWrap(ty - this.rYaw) * k; if (this.D.boat && SH.BOATS[this.sp].deck) this.rYaw = this.yaw;   // a ship's deck has to turn exactly as people on it are carried round
    this.speed = sp; this.pose(dt);
  }
  pose(dt) {
    const D = this.D, g = this.root; g.position.set(this.pos.x + this.flinch.x, (this.scene ? (this.gy ?? GH(this.pos.x, this.pos.z)) : 0) - (this.sink || 0), this.pos.z + this.flinch.z); g.rotation.set(0, this.rYaw, this.lean || 0); g.scale.setScalar(this.ks || 1);
    const sp = this.speed || 0, gal = this.gal || 0;
    const ph = this.phase, mv = clamp(sp / 1.2, 0, 1);
    if (D.boat) return this.poseBoat(sp);
    if (D.sea) return this.poseSea(sp);
    if (D.fae) return this.poseFae(sp, dt);
    if (D.crab) return this.poseCrab(sp, dt);
    if (this.fall > 0) {
      // topple away from the killing blow, skid a little, then settle with a small bounce
      const sgn = this.fallSign || (this.seed % 2 ? 1 : -1), k = ease(this.fall), dt0 = this.deadT || 0, bounce = this.fall >= 1 ? Math.sin(dt0 * 14) * Math.exp(-dt0 * 5) * 0.12 : 0;
      g.rotation.z = sgn * (k + bounce) * Math.PI / 2; g.position.y += (D.bird ? 0.12 : D.bw * 0.9) * k;
      if (this.slide) { const t = Math.min(dt0, 0.7), d = (1 - Math.pow(1 - t / 0.7, 2)) * 0.7; g.position.x += this.slide.x * d; g.position.z += this.slide.z * d; }
    }
    if (D.bird) return this.poseBird(sp, ph, mv);
    let bob = (D.hop ? Math.abs(Math.sin(ph)) * 0.09 * mv : Math.abs(Math.sin(ph * 2)) * 0.025 * mv * (1 + gal)) + (this.sleeping ? -D.hipH * 0.5 : 0);
    const pitch = gal * Math.sin(ph * 2 + 0.6) * 0.09 + (D.hop ? Math.sin(ph) * 0.2 * mv : 0);
    this.y = bob; const cy = D.back + bob;
    this.body.position.set(0, cy, 0); this.body.rotation.set(-pitch, 0, 0); if (this.gearG) { this.gearG.position.set(0, cy, 0); this.gearG.rotation.set(-pitch, 0, 0); }
    if (this.bellyM) { this.bellyM.position.set(0, cy - D.bh * 0.3, 0); this.bellyM.rotation.set(-pitch, 0, 0); }
    // legs
    const gaitOff = gal > 0.5 ? [0, 0.12, 0.55, 0.67] : D.hop ? [0, 0, 0.5, 0.5] : null;
    this.legs.forEach((L, i) => {
      const zf = (L.front ? 1 : -1) * D.len * 0.34, hy = D.hipH + bob + zf * Math.sin(pitch);
      _bA.set(L.side * D.bw * 0.62, hy, zf);
      const off = gaitOff ? gaitOff[i] : L.off; const a = (ph / (Math.PI * 2) + off) * Math.PI * 2;
      const sw = Math.sin(a) * Math.min(D.stride * 0.32 * (1 + gal * 0.5), (D.uLeg + D.lLeg) * 0.42) * mv, lift = Math.max(0, Math.cos(a)) * D.lift * mv * (1 + gal);
      _bE.set(L.side * D.bw * 0.55, Math.max(0, lift) + (D.legB * 1.2), zf + sw);
      if (this.fall > 0) { // limp legs: they flop over toward the ground and bend
        const sgn = this.fallSign || (this.seed % 2 ? 1 : -1), Lg = D.uLeg + D.lLeg, f = this.fall, low = L.side === -sgn ? 0.35 : 0.75, wob = ((this.seed * 7 + i * 13) % 10) / 10 - 0.5;
        _bE.set(L.side * D.bw * 0.55 - sgn * Lg * low * f, hy - Lg * (0.95 - 0.4 * f), zf + ((L.front ? 0.22 : -0.22) + wob * 0.2) * f * Lg); }
      if (this.sleeping) _bE.set(L.side * D.bw * 0.8, D.legB, zf + (L.front ? 0.25 : -0.1));
      _bP.set(0, 0.2, L.front ? 1 : -1);
      ik2(_bA, _bE, D.uLeg, D.lLeg, _bP, _bM, _bB);
      limb(L.up, _bA, _bM, _bP); limb(L.lo, _bM, _bB, _bP); if (L.ham) { limb(L.ham, _bA, _bM, _bP); L.ham.scale.x = D.legT * (L.front ? 2.6 : 3.2); L.ham.scale.z = D.legT * (L.front ? 3.0 : 3.8); L.ham.scale.y *= 0.72; }
      if (L.hoof) { if (D.paw) L.hoof.position.copy(_bB); else { _bE.copy(_bB); _bE.y -= D.legB * 1.2; limb(L.hoof, _bE, _bB, _bP); } }
      if (i === 0) { this._fl = (this._fl || new V3()).copy(_bB); this._sh = (this._sh || new V3()).copy(_bA); } if (i === 2) { this._hl = (this._hl || new V3()).copy(_bB); this._hp = (this._hp || new V3()).copy(_bA); }
    });
    // neck and head
    let na = D.neckA - this.graze * (D.neckA + 0.75) - (this.state === 'dead' ? 0.6 : 0); let reach = 0;
    if (this.bite >= 0) { const t = this.bite / 0.45; reach = Math.sin(Math.PI * t) * 0.22; na -= Math.sin(Math.PI * t) * 0.35; }
    if (this.sleeping) na = 0.05;
    _bA.set(0, cy + D.bh * 0.45, D.len * 0.4 + reach * 0.3); _bB.set(0, _bA.y + Math.sin(na) * D.neckL, _bA.z + Math.cos(na) * D.neckL + reach);
    limb(this.neckM, _bA, _bB, _bP.set(0, 0, 1)); this._neck = (this._neck || new V3()).copy(_bA);
    if (this.maneM) { limb(this.maneM, _bA, _bB, _bP.set(0, 1, 0)); this.maneM.scale.x = this.maneW || 1; this.maneM.position.y += D.neckR * 0.85; this.maneM.position.z -= D.neckR * 0.3; }
    const ha = na - (D.headA !== undefined ? D.headA : D.paw ? 0.25 : 1.75) + (this.sp === 'rabbit' ? 1.2 : 0);
    _bE.set(0, _bB.y + Math.sin(ha) * D.headL, _bB.z + Math.cos(ha) * D.headL);
    if (D.paw) { this.headM.position.lerpVectors(_bB, _bE, 0.4); this.muzzle.position.lerpVectors(_bB, _bE, 0.95); this.muzzle.position.y -= D.headR * 0.25; }
    else limb(this.headM, _bB, _bE, _bP.set(0, 1, 0));
    this._head = (this._head || new V3()).copy(_bE); this.poseHead(_bB, _bE, cy, pitch);
    const eb = D.paw ? this.headM.position : _bB;
    this.ears.forEach((e, i) => { const s = i ? 1 : -1; e.position.set(s * D.headR * 0.6, eb.y + D.headR * (D.paw ? 0.85 : 0.9) + D.ear[1] * 0.3, eb.z + (D.paw ? 0 : 0.02)); e.rotation.set(this.sp === 'rabbit' ? -0.25 - this.graze * 0.6 : -0.2, 0, s * (this.sp === 'rabbit' ? 0.12 : 0.35)); });
    if (this.antl) { const b = _bB, pts = [[0, 0, 0, 0.12, 0.2, -0.05], [0.12, 0.2, -0.05, 0.2, 0.36, -0.12], [0.12, 0.2, -0.05, 0.08, 0.32, 0.06]]; let i = 0; for (const s of [-1, 1]) for (const p of pts) { _bA.set(b.x + s * (0.04 + p[0]), b.y + 0.05 + p[1], b.z + p[2]); _bM.set(b.x + s * (0.04 + p[3]), b.y + 0.05 + p[4], b.z + p[5]); limb(this.antl[i++], _bA, _bM, _bP.set(0, 0, 1)); } }
    // tail
    const sway = Math.sin(G.time * (this.sp === 'lion' ? 1.6 : 2.4) + this.seed) * 0.25;
    _bA.set(0, cy + D.bh * 0.45, -D.len * 0.48);
    if (D.tail === 'puff') this.tailM.position.copy(_bA).add(_bB.set(0, 0, -0.01));
    else { const droop = D.tail === 'thin' ? 0.55 : D.tail === 'hair' ? 1.1 : 0.2; _bB.set(sway * D.tailL * 0.5, _bA.y - Math.sin(droop) * D.tailL + gal * 0.25, _bA.z - Math.cos(droop) * D.tailL * 0.9); limb(this.tailM, _bA, _bB, _bP.set(0, 0, 1)); if (this.tuft) this.tuft.position.copy(_bB);
      if (this.brush) { limb(this.brush, _bA, _bB, _bP.set(0, 0, 1)); const w = this.sp === 'fox' ? 0.13 : 0.11; this.brush.scale.x = this.brush.scale.z = w * (this.D.len / 1.0) * (this.sp === 'fox' ? 1.6 : 1); if (this.tip) { this.tip.position.copy(_bB); this.tip.scale.setScalar(0.05); } } }
    this.syncJ();
  }
  poseBird(sp, ph, mv) {
    const D = this.D; const bob = Math.abs(Math.sin(ph)) * 0.025 * mv; const cy = 0.3 + bob - (this.sleeping ? 0.12 : 0); this.y = bob;
    this.body.position.set(0, cy, 0); this.body.rotation.set((this.rooster ? -0.38 : -0.2) + mv * 0.15, 0, 0);
    const peck = this.graze > 0.3 ? Math.max(0, Math.sin(G.time * 9 + this.seed)) * 0.12 * this.graze : 0;
    const hx = 0, hy = cy + 0.15 - this.graze * 0.2 - peck, hz = 0.13 + this.graze * 0.06 + peck * 0.4;
    this.headM.position.set(hx, hy, hz); this.beak.position.set(hx, hy - 0.01, hz + 0.06); this.beak.rotation.set(Math.PI / 2 + 0.2, 0, 0); this.comb.position.set(hx, hy + 0.05, hz - 0.005);
    this.tailM.position.set(0, cy + 0.06, -0.16); this.tailM.rotation.set(-2.2, 0, 0);
    const flap = mv > 0.6 ? Math.sin(G.time * 30) * 0.6 : 0; this.wings.forEach((w, i) => { const s = i ? 1 : -1; w.position.set(s * 0.11, cy + 0.01, -0.01); w.rotation.set(0, 0, s * (0.15 + Math.max(0, flap))); });
    this.legs.forEach(L => { const a = ph + L.off * Math.PI * 2; _bA.set(L.side * 0.05, cy - 0.08, 0); _bE.set(L.side * 0.05, Math.max(0, Math.cos(a)) * 0.04 * mv, Math.sin(a) * 0.09 * mv); limb(L.up, _bA, _bE, _bP.set(0, 0, 1)); L.lo.visible = false; if (this.fall > 0 || this.sleeping) L.up.visible = !this.sleeping; });
    this._head = (this._head || new V3()).copy(this.headM.position); this._neck = (this._neck || new V3()).set(0, cy + 0.08, 0.08);
    this._fl = (this._fl || new V3()).set(0.05, 0, 0); this._hl = (this._hl || new V3()).set(-0.05, 0, 0); this._sh = (this._sh || new V3()).set(0, cy, 0.08); this._hp = (this._hp || new V3()).set(0, cy, -0.08);
    this.syncJ();
  }
  syncJ() {
    const g = this.root; g.updateMatrixWorld(true); const J = this.joints; const W = (v, o) => g.localToWorld(o.copy(v));
    W(this.body.position, J.pelvis); W(this._neck, J.neck); W(this._neck, J.sternum); W(this._head, J.headTop); J.face.copy(J.headTop);
    for (const n of ['shL', 'shR', 'elL', 'elR']) W(this._sh, J[n]); W(this._fl, J.haL); W(this._fl, J.haR);
    for (const n of ['hipL', 'hipR', 'knL', 'knR']) W(this._hp, J[n]); for (const n of ['ftL', 'ftR', 'toL', 'toR']) W(this._hl, J[n]);
  }
  applyImpulse(d, f) { this.flinchV.x += d.x * f * 0.15; this.flinchV.z += d.z * f * 0.15;
    // remember which side the blow came from, so a killing blow knocks it over away from you
    const cy = Math.cos(this.rYaw || 0), sy = Math.sin(this.rYaw || 0), lx = d.x * cy - d.z * sy; this.lastHit = { sgn: lx > 0 ? -1 : 1, x: d.x, z: d.z, f, t: performance.now() }; }
  pain() { if (Math.random() < 0.6) beastCry(this); }
  die() { if (!this.alive) return; this.alive = false; this.state = 'dead'; this.fall = 0.001; this.deadT = 0; this.bite = -1; if (this.ring) this.ring.visible = false;
    const h = this.lastHit; if (h && performance.now() - h.t < 900) { this.fallSign = h.sgn; const k = Math.min(1.2, 0.25 + (h.f || 5) * 0.06); this.slide = { x: h.x * k, z: h.z * k }; } }
  knockdown() { } getUp() { } freeze() { } unfreeze() { } setCarry() { } rebuild() { } syncJoints() { } orient() { const gy = this.gy ?? GH(this.pos.x, this.pos.z); if (this.tag) this.tag.position.set(this.pos.x, gy + (this.D.bird ? 0.95 : (this.D.back || 0.5) * (this.ks || 1) + 0.95), this.pos.z); if (this.ring) { this.ring.position.set(this.pos.x, gy + 0.02, this.pos.z); } }
  dispose() { this.gone = true; if (this.scene) this.scene.remove(this.root); if (this.tag) this.scene.remove(this.tag); if (this.ring) this.scene.remove(this.ring); }
}
const BEAST_VOICE = { wolf: ['beast', 1.35, 0.4], snow_wolf: ['beast', 1.2, 0.45], ash_hound: ['beast', 1.1, 0.5], lion: ['beast', 0.9, 0.5], bear: ['ogre', 0.8, 0.6], lurker: ['beast', 0.7, 0.55], boar: ['beast', 1.5, 0.35],
  giant: ['giant', 1, 0.8], minotaur: ['ogre', 0.75, 0.8], centaur: ['ogre', 1.1, 0.7], eye: ['shade', 0.6, 0.6] };
function beastCry(b) {
  const p = b.joints.headTop;
  { const V = BEAST_VOICE[b.sp]; if (V && SFX.play(V[0], p, { v: V[2], rate: V[1], range: 45 })) return; }
  switch (b.sp) {
    case 'horse': SFX.tone({ f: 620, f2: 380, dur: 0.5, v: 0.12, type: 'sawtooth', pos: p }); SFX.tone({ f: 540, f2: 300, dur: 0.6, v: 0.08, type: 'square', pos: p }); break;
    case 'lion': SFX.noise({ dur: 0.7, f: 260, f2: 140, q: 2, v: 0.35, type: 'lowpass', pos: p, a: 0.06 }); SFX.tone({ f: 120, f2: 80, dur: 0.6, v: 0.16, type: 'sawtooth', pos: p }); break;
    case 'deer': SFX.tone({ f: 900, f2: 500, dur: 0.25, v: 0.08, type: 'triangle', pos: p }); break;
    case 'elk': SFX.tone({ f: 700, f2: 1300, dur: 0.6, v: 0.08, type: 'triangle', pos: p }); break;
    case 'goat': SFX.tone({ f: 700, f2: 620, dur: 0.4, v: 0.07, type: 'square', pos: p }); break;
    case 'fox': SFX.tone({ f: 1400, f2: 900, dur: 0.18, v: 0.06, type: 'sawtooth', pos: p }); break;
    case 'wolf': case 'snow_wolf': SFX.tone({ f: 420, f2: 680, dur: 0.9, v: 0.1, type: 'triangle', pos: p }); SFX.tone({ f: 680, f2: 380, dur: 0.6, v: 0.06, type: 'sine', pos: p }); break;
    case 'ash_hound': SFX.noise({ dur: 0.5, f: 400, f2: 160, q: 2, v: 0.3, type: 'lowpass', pos: p, a: 0.04 }); SFX.tone({ f: 160, f2: 90, dur: 0.5, v: 0.14, type: 'sawtooth', pos: p }); break;
    case 'bear': case 'lurker': SFX.noise({ dur: 0.9, f: 180, f2: 80, q: 2, v: 0.45, type: 'lowpass', pos: p, a: 0.08 }); SFX.tone({ f: 90, f2: 60, dur: 0.8, v: 0.2, type: 'sawtooth', pos: p }); break;
    case 'boar': SFX.noise({ dur: 0.35, f: 500, f2: 250, q: 3, v: 0.25, type: 'bandpass', pos: p, a: 0.02 }); break;
    case 'chicken': for (let i = 0; i < 3; i++) setTimeout(() => SFX.tone({ f: 1100 + Math.random() * 300, f2: 800, dur: 0.07, v: 0.07, type: 'square', pos: p }), i * 90); break;
    case 'rabbit': SFX.tone({ f: 1800, f2: 1400, dur: 0.08, v: 0.05, type: 'triangle', pos: p }); break;
    case 'minotaur': case 'centaur': SFX.noise({ dur: 1.0, f: 200, f2: 90, q: 2.2, v: 0.5, type: 'lowpass', pos: p, a: 0.08 }); SFX.tone({ f: 95, f2: 60, dur: 0.9, v: 0.22, type: 'sawtooth', pos: p }); break;
    case 'giant': SFX.tone({ f: 70, f2: 45, dur: 1.2, v: 0.3, type: 'sawtooth', pos: p }); SFX.noise({ dur: 1.0, f: 140, f2: 70, q: 1.5, v: 0.4, type: 'lowpass', pos: p, a: 0.1 }); break;
    case 'eye': SFX.tone({ f: 300, f2: 900, dur: 0.8, v: 0.12, type: 'sine', pos: p }); SFX.tone({ f: 310, f2: 940, dur: 0.8, v: 0.08, type: 'triangle', pos: p }); break;
  }
}
/* a dead animal lying on its side, for carcass items */
function carcassModel(sp) { const b = new Beast({ sp, scene: null, seed: 7 }); b.alive = false; b.state = 'dead'; b.fall = 1; b.pos.set(0, 0, 0); b.pose(0); const g = new THREE.Group(); g.add(b.root); return g; }

/* boats: a plank hull (flat bottom, flared sides closing to a bow, a square stern), thwarts to sit on; a rowboat has oars, a sailboat a mast, boom and sail */
/* a small boat's hull: a smooth planked shell, round in section, wide in the middle, closing to a pointed bow and a narrow square stern.
   t runs 0 (stern) to 1 (bow); w = half-width at the gunwale, top = gunwale height, bot = keel depth (both from the waterline) */
function hullShape(L, B, top, draft) {
  const w = t => B / 2 * (1 - Math.pow(Math.max(0, t - 0.5) / 0.5, 1.7)) * (t < 0.1 ? 0.78 + t * 2.2 : 1), yt = t => top + 0.12 * t * t, yb = t => -draft * (1 - Math.pow(Math.max(0, t - 0.55) / 0.45, 1.4) * 0.75);
  return { w, yt, yb, z: t => (t - 0.5) * L };
}
function hullGeo(H, N, rings) {
  const P = [], pt = (t, k) => { const a = k / rings * Math.PI / 2, w = H.w(t), top = H.yt(t), bot = H.yb(t); return [w * Math.pow(Math.cos(a), 0.55), bot + (top - bot) * (1 - Math.sin(a)), H.z(t)]; };
  for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N; for (const sd of [-1, 1]) for (let k = 0; k < rings; k++) {
    const a = pt(t0, k), b = pt(t1, k), c = pt(t1, k + 1), d = pt(t0, k + 1); for (const q of [a, b, c, d]) q[0] *= sd;
    if (sd > 0) P.push(...a, ...b, ...c, ...a, ...c, ...d); else P.push(...a, ...c, ...b, ...a, ...d, ...c); } }
  // the transom across the stern
  for (let k = 0; k < rings; k++) { const a = pt(0, k), b = pt(0, k + 1); P.push(a[0], a[1], a[2], -a[0], a[1], a[2], b[0], b[1], b[2], -a[0], a[1], a[2], -b[0], b[1], b[2], b[0], b[1], b[2]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (geo.computeVertexNormals) geo.computeVertexNormals(); return geo;
}
/* an invisible lid at the waterline over the inside of a hull: drawn just before the sea, it keeps the water out of the boat */
function hullMask(wFn, zFn, N, y) {
  const P = []; for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, w0 = wFn(t0), w1 = wFn(t1), z0 = zFn(t0), z1 = zFn(t1); P.push(-w0, y, z0, w0, y, z0, w1, y, z1, -w0, y, z0, w1, y, z1, -w1, y, z1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, depthWrite: true, side: THREE.DoubleSide })); m.renderOrder = 1; m.castShadow = false; m.userData.mask = true; return m;
}
/* a sail as a small grid of cloth: fn(u, v, state, out) says where each point is this frame */
function sailCloth(par, mat, n, fn, list) {
  const geo = new THREE.BufferGeometry(), idx = []; geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (n + 1) * 3), 3));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); } geo.setIndex(idx);
  const o = [0, 0, 0], p = geo.attributes.position, S0 = { f: 0.1, p: 0, q: 0, fl: 0, t: 0 }; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { fn(i / n, j / n, S0, o); p.setXYZ(j * (n + 1) + i, o[0], o[1], o[2]); } geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.frustumCulled = false; par.add(m); list.push({ geo, n, fn }); return m;
}
function sailGeo(pts) { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); if (geo.computeVertexNormals) geo.computeVertexNormals(); return geo; }
/* a ship lying broken on the sea bed: its hull heeled over and half sunk in the silt, timbers darkened, the top hamper gone */
function wreckModel(sp, depth) {
  const root = new THREE.Group(), g = new THREE.Group(), dark = c => { const k = new THREE.Color(c); k.multiplyScalar(0.5); k.lerp(new THREE.Color(0x24403a), 0.35); return k; };
  const P = boatModel(g, sp, c => new THREE.MeshStandardMaterial({ color: dark(c === undefined ? 0x6a4a30 : c), roughness: 1 }), 0x6a4a30) || {};
  g.traverse(o => { if (o.userData && o.userData.mask) o.visible = false; if (o.isLine || o.isSprite) o.visible = false; if (o.isMesh && o.material && o.material.transparent && !o.userData.mask) o.visible = false; });   // sails, rigging and the water mask go
  if (P.upper && sp === 'galleon') { for (const ch of [...P.upper.children]) { const b = new THREE.Box3().setFromObject(ch), h = b.max.y - b.min.y; if (h > 3) ch.visible = false; } }   // the masts snapped off
  const big = sp === 'galleon', heel = big ? 0.3 : 0.55; g.rotation.set(0.06, 0, heel); g.position.y = big ? 1.25 : sp === 'sailboat' ? 0.7 : 0.12; root.add(g);
  const R = GX.rng(sp.length * 7 + 3), L = SH.BOATS[sp].len / 2, sm = new THREE.MeshStandardMaterial({ color: 0x3a342c, roughness: 1 }), geo = GX.boulder(41);
  for (let i = 0; i < (big ? 9 : 4); i++) { const m = new THREE.Mesh(i % 3 ? geo : new THREE.BoxGeometry(1.6, 0.08, 0.26), i % 3 ? sm : new THREE.MeshStandardMaterial({ color: dark(0x8a6a44), roughness: 1 })); const s2 = 0.25 + R() * 0.4; if (i % 3) m.scale.set(s2, s2 * 0.6, s2); m.position.set((R() - 0.5) * (big ? 9 : 3.4), 0.08, (R() - 0.5) * L * 2.2); m.rotation.set(R() * 0.3, R() * 6, R() * 0.3); root.add(m); }   // strewn planks and ballast stones
  if (depth > 0.8) { const fm = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1 }); for (let i = 0; i < (big ? 7 : 4); i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(i === 0 ? 2.6 : 0.9 + R() * 0.9, 0.07, i === 0 ? 0.16 : 0.2 + R() * 0.1), fm); m.position.set((R() - 0.5) * (big ? 7 : 3), depth - 0.03, (R() - 0.5) * L * 1.4); m.rotation.set((R() - 0.5) * 0.15, R() * 6, (R() - 0.5) * 0.15); root.add(m); }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 1 })); bar.position.set(0.8, depth - 0.12, -0.6); bar.rotation.z = 0.5; root.add(bar); }   // flotsam drifting above marks the spot
  return root;
}
function boatModel(g, type, M, col) {
  if (SH.SHIPS[type]) return galleonModel(g, M, type);
  const B = SH.BOATS[type], L = B.len, W = B.beam, row = type === 'rowboat', top = row ? 0.3 : 0.42, out = {};
  const wd = M(col); wd.side = THREE.DoubleSide; const dk = M(0x4e3420), inn = M(0x9a7048), trim = M(0x3a2414);
  const H = hullShape(L, W, top, B.draft + 0.06), add = (geo, mt, x, y, z) => { const o = mk(geo, mt, x, y, z); g.add(o); return o; };
  add(hullGeo(H, 16, 6), wd, 0, 0, 0);
  // gunwale rails and a dark stripe along each side, following the sheer
  for (let i = 0; i < 14; i++) { const t0 = Math.max(0.01, i / 14), t1 = Math.min(0.995, (i + 1) / 14); for (const sd of [-1, 1]) { const x0 = sd * H.w(t0), x1 = sd * H.w(t1), z0 = H.z(t0), z1 = H.z(t1), len = Math.hypot(x1 - x0, z1 - z0); const r = add(box(0.07, 0.06, len + 0.05), trim, (x0 + x1) / 2, (H.yt(t0) + H.yt(t1)) / 2 + 0.02, (z0 + z1) / 2); r.rotation.y = Math.atan2(x1 - x0, z1 - z0); } }
  add(box(0.08, top + B.draft + 0.25, 0.1), trim, 0, (top + 0.12 - B.draft) / 2 + 0.06, H.z(1) - 0.02).rotation.x = -0.25;   // stem post
  // inside: floorboards over the bilge, thwarts to sit on
  for (let k = -2; k <= 2; k++) add(box(0.12, 0.03, L * 0.62), inn, k * 0.15 * (W / 1.2), H.yb(0.4) + 0.12, -L * 0.04);
  for (const st of B.seats) { const t = st[1] / L + 0.5; add(box(H.w(t) * 2 - 0.08, 0.05, 0.24), dk, 0, top - 0.12, st[1]); }
  g.add(hullMask(t => Math.max(0, H.w(t) - 0.05), H.z, 16, top - 0.07));   // just under the gunwale, so no swell or roll lets the sea show inside
  if (row) { out.oars = [-1, 1].map(sd => { const o = new THREE.Group(); o.position.set(sd * W * 0.5, top + 0.04, B.seats[0][1] + 0.15); g.add(o); const sh = mk(cyl(0.025, 0.025, 2.1, 5), dk, 0, 0, 0); sh.rotation.z = Math.PI / 2; sh.position.x = sd * 0.65; o.add(sh); const bl = mk(box(0.4, 0.03, 0.15), wd, sd * 1.55, 0, 0); o.add(bl); return o; }); }
  else {
    const mz = L * 0.14, mh = 5.0, bl = 2.3, sm = M(0xe8dcc0); sm.side = THREE.DoubleSide;
    { const fd = H.z(0.72); for (let i = 0; i < 4; i++) { const t = 0.72 + i * 0.07; add(box(H.w(t) * 2 - 0.05, 0.04, L * 0.07 + 0.02), inn, 0, top - 0.02 + 0.12 * t * t, H.z(t) + L * 0.035); } }   // a short foredeck
    add(cyl(0.06, 0.08, mh, 7), dk, 0, mh / 2 - 0.2, mz);
    const boom = new THREE.Group(); boom.position.set(0, top + 0.55, mz); g.add(boom); out.sail = boom; const bm = mk(cyl(0.035, 0.035, bl, 6), dk, 0, 0, -bl / 2); bm.rotation.x = Math.PI / 2; boom.add(bm);
    out.cloth = []; const Hh = mh - 0.9 - top, sin = Math.sin, PI = Math.PI;
    // the mainsail: hoisted up the mast from the boom, its belly and the boom swinging to leeward
    sailCloth(boom, sm, 7, (u, v, S, o) => { const k = u * (1 - v * 0.985), w = sin(PI * u) * (1 - v) * (0.3 + 0.7 * Math.min(1, v * 3)), fl = S.fl * 0.07 * sin(S.t * 9 + u * 6 + v * 4) * u; o[0] = S.p * 0.42 * w * S.f + fl + (1 - S.f) * 0.05 * sin(u * 9 + v * 7); o[1] = 0.05 + v * S.f * (Hh - 0.05); o[2] = -0.05 - k * (bl - 0.1); }, out.cloth);
    // the jib, forward to the bow
    { const B0 = [0, top + 0.25, H.z(1) - 0.1], Hd = [0, mh - 1.2, mz + 0.12], C0 = [0, top + 0.3, mz + 0.12];
      sailCloth(g, sm, 6, (u, v, S, o) => { const bx = C0[2] + (B0[2] - C0[2]) * u, by = C0[1] + (B0[1] - C0[1]) * u, e = v * S.f, w = sin(PI * u) * sin(PI * Math.min(1, v * 0.9 + 0.08)); o[0] = S.p * 0.3 * w * S.f + S.fl * 0.05 * sin(S.t * 10 + u * 5 + v * 6) * (1 - u); o[1] = by + e * (Hd[1] - by); o[2] = bx + e * (Hd[2] - bx); }, out.cloth); }
    { const fl = GX.flag(0.55, 0.16, 0x8a1a1a, 5); fl.position.set(0, mh - 0.2, mz); g.add(fl); }   // a pennant at the masthead, streaming down the wind
    add(box(0.04, 0.45, 0.4), dk, 0, -0.15, H.z(0) - 0.18); const til = add(box(0.035, 0.035, 0.7), dk, 0, top + 0.08, H.z(0) + 0.3); til.rotation.x = -0.12;   // rudder and tiller
  }
  return out;
}

const _seaV = new V3();
/* sea creature models, nose toward +z with the body centre at the origin */
function seaModel(g, sp, M, col) {
  const SP = SH.SPECIES[sp], L = SP.len, out = {}, add = (geo, m, x, y, z, sx, sy, sz) => { const o = mk(geo, m, x, y, z); if (sx) o.scale.set(sx, sy, sz); g.add(o); return o; }, S1 = GEOS.seaS || (GEOS.seaS = new THREE.SphereGeometry(1, 14, 10)), C3 = GEOS.seaC || (GEOS.seaC = new THREE.ConeGeometry(1, 1, 4));
  if (sp === 'shark') {
    const back = M(col), belly = M(0xe4e4e0), dk = M(0x10141a);
    add(S1, back, 0, 0, 0, 0.36, 0.34, L * 0.48); add(S1, belly, 0, -0.08, 0.1, 0.33, 0.27, L * 0.44);
    const snout = add(S1, back, 0, 0.02, L * 0.38, 0.24, 0.2, 0.5); snout.rotation.x = 0.1;
    const jaw = new THREE.Group(); jaw.position.set(0, -0.12, L * 0.3); g.add(jaw); const lj = mk(S1, belly, 0, -0.02, 0.22); lj.scale.set(0.22, 0.09, 0.32); jaw.add(lj); for (let i = 0; i < 7; i++) { const tt = mk(C3, M(0xf8f8f0), (i - 3) * 0.05, 0.06, 0.32 + Math.abs(i - 3) * -0.03); tt.scale.set(0.02, 0.06, 0.02); jaw.add(tt); } out.jaw = jaw;
    for (const sd of [-1, 1]) add(S1, dk, sd * 0.2, 0.08, L * 0.38, 0.035, 0.035, 0.035);
    const dor = add(C3, back, 0, 0.55, 0.05, 0.42, 0.75, 0.06); dor.rotation.set(-0.45, Math.PI / 4, 0, 'YXZ');
    for (const sd of [-1, 1]) { const p = add(C3, back, sd * 0.45, -0.15, L * 0.12, 0.3, 0.6, 0.05); p.rotation.set(0.3, 0, sd * 1.9); }
    const tail = new THREE.Group(); tail.position.z = -L * 0.42; g.add(tail); out.tail = tail; const tb = mk(S1, back, 0, 0.02, -0.25); tb.scale.set(0.14, 0.16, 0.55); tail.add(tb);
    const up = mk(C3, back, 0, 0.42, -0.65); up.scale.set(0.3, 0.8, 0.05); up.rotation.set(-0.9, Math.PI / 4, 0, 'YXZ'); tail.add(up); const lo = mk(C3, back, 0, -0.3, -0.62); lo.scale.set(0.22, 0.5, 0.05); lo.rotation.set(-2.3, Math.PI / 4, 0, 'YXZ'); tail.add(lo);
    for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) add(GEOS.box1 || (GEOS.box1 = new THREE.BoxGeometry(1, 1, 1)), dk, sd * 0.3, 0.02, L * 0.24 - i * 0.09, 0.02, 0.16, 0.012);
  } else if (sp === 'whale') {
    const back = M(col), belly = M(0xb8bcc0), dk = M(0x0a0c10);
    add(S1, back, 0, 0, 0, 1.5, 1.35, L * 0.42); add(S1, belly, 0, -0.35, 0.6, 1.42, 1.12, L * 0.38);
    for (let i = 0; i < 9; i++) add(GEOS.box1 || (GEOS.box1 = new THREE.BoxGeometry(1, 1, 1)), M(0x8a9096), (i - 4) * 0.22, -1.38, L * 0.12, 0.06, 0.04, L * 0.3);   // throat grooves
    add(S1, back, 0, 0.1, L * 0.34, 1.2, 1.0, 2.2);
    for (const sd of [-1, 1]) add(S1, dk, sd * 1.12, -0.2, L * 0.3, 0.1, 0.1, 0.1);
    for (const sd of [-1, 1]) { const f = add(S1, M(0xc8ccd0), sd * 1.9, -0.6, L * 0.18, 2.2, 0.12, 0.55); f.rotation.set(0, sd * -0.6, sd * -0.35, 'YXZ'); }   // long pale flippers
    add(C3, back, 0, 1.3, -L * 0.18, 0.35, 0.5, 0.3);   // small dorsal hump
    const tail = new THREE.Group(); tail.position.z = -L * 0.38; g.add(tail); out.tail = tail; const tb = mk(S1, back, 0, 0.1, -1.6); tb.scale.set(0.55, 0.6, 2.4); tail.add(tb);
    const fluke = new THREE.Group(); fluke.position.z = -3.6; tail.add(fluke); out.fluke = fluke; for (const sd of [-1, 1]) { const f = mk(S1, back, sd * 1.4, 0, -0.4); f.scale.set(1.7, 0.1, 0.7); f.rotation.y = sd * 0.45; fluke.add(f); }
  } else {   // the Leviathan: a horned, armoured head with a row of fins, and a long serpent body that follows behind
    const sk = M(col), pale = M(0x9ab8a0), horn = M(0xd8d0b8), eye = M(0xffd040, { emissive: 0xffa020 }), fin = M(0x2a6a5a);
    add(S1, sk, 0, 0, 0, 1.4, 1.2, 2.6); add(S1, pale, 0, -0.4, 0.4, 1.2, 0.8, 2.3);
    const jaw = new THREE.Group(); jaw.position.set(0, -0.5, 1.4); g.add(jaw); out.jaw = jaw; const lj = mk(S1, pale, 0, -0.15, 1.1); lj.scale.set(1.0, 0.35, 1.6); jaw.add(lj);
    for (let i = 0; i < 9; i++) for (const up of [0, 1]) { const tt = mk(C3, horn, (i - 4) * 0.2, up ? 0.35 : 0.12, 2.1 - Math.abs(i - 4) * 0.12); tt.scale.set(0.07, 0.3, 0.07); if (up) { tt.rotation.x = Math.PI; jaw.parent === g && g.add(tt); tt.position.y -= 0.1; } else jaw.add(tt); }
    add(S1, sk, 0, 0.2, 2.2, 1.0, 0.7, 1.4);
    for (const sd of [-1, 1]) { add(S1, eye, sd * 0.85, 0.45, 1.9, 0.16, 0.12, 0.16); const h = add(C3, horn, sd * 0.7, 1.1, -0.6, 0.18, 1.6, 0.18); h.rotation.set(-1.0, 0, sd * -0.4); const fr = add(C3, fin, sd * 1.35, 0.3, -0.4, 0.7, 1.2, 0.06); fr.rotation.set(-0.6, sd * 0.5, sd * 1.2, 'YXZ'); }
    for (let i = 0; i < 4; i++) { const sp2 = add(C3, fin, 0, 1.15 - i * 0.05, 0.6 - i * 0.6, 0.35, 0.8 - i * 0.1, 0.05); sp2.rotation.x = -0.5; }
    out.segs = []; const n = 14; for (let i = 0; i < n; i++) { const r = 1.25 * (1 - i / n * 0.75), sg = new THREE.Group(); g.add(sg); const b = mk(S1, sk); b.scale.set(r, r * 0.9, L / n * 0.85); sg.add(b); const bl = mk(S1, pale, 0, -r * 0.3, 0); bl.scale.set(r * 0.85, r * 0.6, L / n * 0.8); sg.add(bl); if (i % 1 === 0) { const f = mk(C3, fin, 0, r * 0.95, 0); f.scale.set(0.3 * r, 0.9 * r, 0.05); f.rotation.x = -0.5; sg.add(f); } out.segs.push(sg); }
    const tf = mk(C3, fin, 0, 0, -0.8); tf.scale.set(1.2, 1.6, 0.08); tf.rotation.x = -Math.PI / 2; out.segs[n - 1].add(tf);
  }
  return out;
}
/* the galleon, built in its own frame (y = 0 at the waterline). Everything above the main deck goes in out.upper, hidden while you are below deck */
/* a decked ship: the galleon, or (slim) the single-masted sailboat, which is laid out the same way at half the size */
function galleonModel(g, M, sp) {
  const slim = sp === 'sailboat', G = SH.SHIPS[sp] || SH.GALLEON, D0 = G.deck[0], D1 = G.deck[1], HH = z => SH.hullHalfOf(sp, z), L = G.L, K = L / 8, ST = G.stair, U1 = GEOS.box1 || (GEOS.box1 = new THREE.BoxGeometry(1, 1, 1)), out = {};
  const upper = new THREE.Group(); g.add(upper); out.upper = upper;
  const B = (par, m, x, y, z, sx, sy, sz, ry, rx, rz) => { const o = mk(U1, m, x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx || 0, ry || 0, rz || 0, 'YXZ'); par.add(o); return o; };
  const sail = M(0xe8dcc0); sail.transparent = true; sail.side = THREE.DoubleSide; out.sailMat = sail; out.cloth = [];
  const hull = M(0x5a3a22), hullD = M(0x3a2414), wale = M(0x1e1410), deckM = M(0x9a7a52), deckM2 = M(0x8a6c48), inner = M(0x6e4c30), trim = M(0xb08a3a), rope = M(0x3a2e22), port = M(0x140e0a);
  // the hull: side planking from the keel up to a bulwark above the deck, following the hull's outline, with dark wales and gun ports
  const top = D0 + (slim ? 0.42 : 0.55), bot = slim ? -1.0 : -1.7, Z = []; for (let i = 0; i <= 24; i++) Z.push(-L + i * L / 12);
  for (let i = 0; i < Z.length - 1; i++) { const z0 = Z[i], z1 = Z[i + 1], h0 = HH(z0), h1 = HH(z1 - 1e-3), zm = (z0 + z1) / 2, hm = (h0 + h1) / 2, len = Math.hypot(z1 - z0, h1 - h0), ang = Math.atan2(h1 - h0, z1 - z0);
    for (const sd of [-1, 1]) {
      const low = B(g, hull, sd * (hm - 0.12), (bot + D0) / 2 - 0.2, zm, 0.14, D0 - bot - 0.4, len + 0.05, sd * ang, 0, -sd * 0.12);   // leaning in toward the keel
      const rise = slim ? 0 : zm < -4.6 * K ? 1.0 * Math.min(1, (-4.6 * K - zm) / 1.6) : zm > 5.2 * K ? 0.6 * Math.min(1, (zm - 5.2 * K) / 2) : 0;   // a raised sterncastle and forecastle line
      if (rise > 0.05) { B(upper, hull, sd * (hm + 0.05), top + rise / 2, zm, 0.14, rise, len + 0.05, sd * ang); B(upper, trim, sd * (hm + 0.02), top + rise + 0.04, zm, 0.22, 0.08, len + 0.06, sd * ang); }
      B(upper, hull, sd * (hm + 0.05), (D0 - 0.4 + top) / 2, zm, 0.14, top - D0 + 0.4, len + 0.05, sd * ang);
      B(g, wale, sd * (hm + 0.13), slim ? 0.3 : 0.55, zm, 0.06, 0.16, len + 0.06, sd * ang); B(upper, wale, sd * (hm + 0.13), D0 - 0.15, zm, 0.06, 0.12, len + 0.06, sd * ang);
      B(upper, trim, sd * (hm + 0.02), top + 0.04, zm, 0.22, 0.08, len + 0.06, sd * ang);   // rail cap
      if (!slim && i % 2 === 1 && zm > -6.5 * K && zm < 5.5 * K) B(g, port, sd * (hm + 0.12), 1.15, zm, 0.04, 0.34, 0.4, sd * ang);
    }
    B(g, hullD, 0, bot, zm, Math.max(0.3, hm * 1.4), 0.25, len + 0.05);   // the bottom
  }
  if (slim) { B(g, hull, 0, (bot + top) / 2, -L - 0.02, HH(-L) * 2 + 0.3, top - bot, 0.16); B(upper, trim, 0, top + 0.04, -L - 0.03, HH(-L) * 2 + 0.3, 0.08, 0.2); }
  else { B(g, hull, 0, (bot + D0 + 1.6) / 2, -L - 0.02, HH(-L) * 2 + 0.3, D0 + 1.6 - bot, 0.16); B(g, trim, 0, D0 + 1.65, -L - 0.05, HH(-L) * 2 + 0.3, 0.1, 0.2); B(g, trim, 0, D0 + 1.05, -L - 0.1, HH(-L) * 2, 0.08, 0.05); }   // the transom, with a gilded rail
  if (!slim) for (const sd of [-1, 1]) { const ln = mk(sph(0.14, 8), M(0xffd890, { emissive: 0xffb040 }), sd * 2.0, D0 + 2.05, -L - 0.15); upper.add(ln); B(upper, rope, sd * 2.0, D0 + 1.8, -L - 0.12, 0.04, 0.4, 0.04); }
  if (!slim) for (let k = 0; k < 6; k++) B(g, port, (k - 2.5) * 0.8, D0 + 0.3, -L - 0.12, 0.45, 0.34, 0.03);   // stern windows
  // the decks: planks across the ship, with the hatch left open
  const hz0 = ST.z0 - 0.05, hz1 = ST.z1, hw = ST.w + 0.12;
  for (let z = -L + 0.05; z < L - 0.6; z += 0.5) { const zm = z + 0.25, w = HH(zm) - 0.04; if (w <= 0.1) continue; const m = Math.round(z * 2) % 2 ? deckM : deckM2;
    if (zm > hz0 && zm < hz1) { for (const sd of [-1, 1]) B(upper, m, sd * (w + hw) / 2, D0 - 0.05, zm, w - hw, 0.1, 0.49); } else B(upper, m, 0, D0 - 0.05, zm, w * 2, 0.1, 0.49);
    if (zm > G.zl[0] - 0.4 && zm < G.zl[1] + 0.4) B(g, inner, 0, D1 - 0.05, zm, (HH(zm) - 0.5) * 2 + (slim ? -0.1 : 0.3), 0.1, 0.49);   // the lower deck floor
    if (zm > G.zl[0] - 0.4 && zm < G.zl[1] + 0.4 && !(zm > hz0 && zm < hz1)) B(upper, inner, 0, D0 - 0.16, zm, (HH(zm) - 0.1) * 2, 0.08, 0.49);     // the underside of the main deck, seen from below
  }
  { const zl = hz1 - hz0, zc = (hz0 + hz1) / 2, n = 11, rise = D0 - D1, run = ST.z1 - ST.z0, ang = Math.atan2(rise, run);
    for (const sd of [-1, 1]) { B(upper, trim, sd * (hw + 0.07), D0 + 0.06, zc, 0.12, 0.14, zl + 0.1); B(upper, trim, sd * (hw + 0.07), D0 + 0.85, zc - 0.3, 0.07, 0.07, zl - 0.5); for (const q of [0.04, 0.36, 0.68]) B(upper, hullD, sd * (hw + 0.07), D0 + 0.45, hz0 + zl * q, 0.07, 0.8, 0.07);
      B(g, hullD, sd * (ST.w + 0.06), (D0 + D1) / 2 - 0.12, (ST.z0 + ST.z1) / 2, 0.07, 0.26, Math.hypot(rise, run) + 0.1, 0, -ang); }   // stringers
    B(upper, trim, 0, D0 + 0.06, hz0 - 0.05, hw * 2 + 0.26, 0.14, 0.12); B(upper, trim, 0, D0 + 0.85, hz0 - 0.05, hw * 2 + 0.2, 0.07, 0.07);
    for (let k = 0; k < n; k++) { const u = (k + 0.5) / n; B(g, k % 2 ? deckM : deckM2, ST.x, D0 - u * rise - 0.06, ST.z1 - u * run, ST.w * 2, 0.07, run / n + 0.04); } }   // a flight of stairs from the main deck down to the lower deck
  // masts through both decks, yards and square sails, a bowsprit with a jib
  const H = slim ? [13.5] : [18, 20.5, 15.5];
  if (slim) {   // one mast: a mainsail on a boom that swings to leeward, and a jib to the bow
    const [mx, mz, mr] = G.masts[0], Hm = H[0], boomY = D0 + 2.35, bl = 5.0, sin = Math.sin, PI = Math.PI;
    upper.add(mk(cyl(mr * 0.6, mr, Hm - D0, 10), hullD, mx, (Hm + D0) / 2, mz)); upper.add(mk(cyl(mr + 0.1, mr + 0.14, 0.2, 10), wale, mx, D0 + 0.1, mz));
    const boom = new THREE.Group(); boom.position.set(mx, boomY, mz); upper.add(boom); out.sail = boom; const bm = mk(cyl(0.06, 0.06, bl, 6), hullD, 0, 0, -bl / 2); bm.rotation.x = Math.PI / 2; boom.add(bm);
    const Hh = Hm - 0.8 - boomY;
    sailCloth(boom, sail, 8, (u, v, S, o) => { const k = u * (1 - v * 0.985), w = sin(PI * u) * (1 - v) * (0.3 + 0.7 * Math.min(1, v * 3)), fl = S.fl * 0.1 * sin(S.t * 9 + u * 6 + v * 4) * u; o[0] = S.p * 0.8 * w * S.f + fl + (1 - S.f) * 0.07 * sin(u * 9 + v * 7); o[1] = 0.08 + v * S.f * (Hh - 0.08); o[2] = -0.08 - k * (bl - 0.15); }, out.cloth);
    { const B0 = [0, D0 + 0.9, L - 0.4], Hd = [mx, Hm - 2.0, mz + 0.2], C0 = [0, D0 + 1.0, mz + 0.6];
      sailCloth(upper, sail, 7, (u, v, S, o) => { const bx = C0[2] + (B0[2] - C0[2]) * u, by = C0[1] + (B0[1] - C0[1]) * u, e = v * S.f, w = sin(PI * u) * sin(PI * Math.min(1, v * 0.9 + 0.08)); o[0] = S.p * 0.55 * w * S.f + S.fl * 0.08 * sin(S.t * 10 + u * 5 + v * 6) * (1 - u); o[1] = by + e * (Hd[1] - by); o[2] = bx + e * (Hd[2] - bx); }, out.cloth); }
    for (const sd of [-1, 1]) { const st = B(upper, rope, sd * HH(mz) * 0.85, (D0 + Hm * 0.75) / 2, mz - 0.3, 0.03, Hm * 0.75 - D0, 0.03); st.rotation.z = sd * Math.atan2(HH(mz) * 0.85, Hm * 0.75 - D0); }
    { const bs = mk(cyl(0.08, 0.12, 3.2, 7), hullD, 0, D0 + 0.75, L + 0.7); bs.rotation.x = Math.PI / 2 - 0.2; upper.add(bs); }
  } else G.masts.forEach(([mx, mz, mr], i) => {
    upper.add(mk(cyl(mr * 0.7, mr, H[i] - D0, 10), hullD, mx, (H[i] + D0) / 2, mz)); upper.add(mk(cyl(mr + 0.12, mr + 0.16, 0.22, 10), wale, mx, D0 + 0.11, mz));   // stepped on the main deck: nothing stands in the way below
    for (const [yy, w, hgt] of [[H[i] * 0.45 + 1.5, 9.4 - i * 0.9, 4.8], [H[i] * 0.78 + 1, 7 - i * 0.7, 3.6]]) { const yd = mk(cyl(0.1, 0.1, w + 0.6, 6), hullD, mx, yy, mz + 0.25); yd.rotation.z = Math.PI / 2; upper.add(yd); const ph = i * 1.7 + yy; sailCloth(upper, sail, 6, (u, v, S, o) => { const e = v * S.f, bl = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, e + 0.02)) * (0.4 + 0.6 * S.f); o[0] = mx + (u - 0.5) * w * (1 - 0.05 * e); o[1] = yy - 0.1 - e * hgt; o[2] = mz + 0.32 + S.q * 0.85 * bl + S.fl * 0.07 * Math.sin(S.t * 8 + ph + u * 8 + v * 5) * v + (1 - S.f) * 0.06 * Math.sin(u * 14 + ph); }, out.cloth); }
    if (i === 1) { upper.add(mk(cyl(0.9, 0.7, 0.5, 10), hullD, mx, H[i] * 0.78 + 1.7, mz)); }   // crow's nest
    for (const sd of [-1, 1]) { const st = B(upper, rope, sd * HH(mz) * 0.85, (D0 + H[i] * 0.75) / 2, mz - 0.4, 0.03, H[i] * 0.75 - D0, 0.03); st.rotation.z = sd * Math.atan2(HH(mz) * 0.85, H[i] * 0.75 - D0); }   // shrouds
  });
  if (!slim) { const bs = mk(cyl(0.14, 0.2, 8, 7), hullD, 0, D0 + 1.6, L + 2.2); bs.rotation.x = Math.PI / 2 - 0.35; upper.add(bs); const fs = mk(cyl(0.02, 0.02, 1, 4), rope, 0, 0, 0), a0 = new V3(0, D0 + 2.95, L + 5.9), a1 = new V3(G.masts[0][0], H[0] * 0.8, G.masts[0][1]); fs.position.copy(a0).add(a1).multiplyScalar(0.5); fs.scale.y = a0.distanceTo(a1); fs.quaternion.setFromUnitVectors(new V3(0, 1, 0), a1.clone().sub(a0).normalize()); upper.add(fs); }   // a forestay from the bowsprit to the foremast (the loose sail that hung here is gone)
  if (!slim) { const fig = mk(sph(0.45, 8), trim, 0, D0 + 0.4, L - 0.15); fig.scale.set(0.6, 1, 1.3); upper.add(fig); }   // figurehead
  // the wheel on its post, the captain's flag
  { const wg = new THREE.Group(); wg.position.set(G.wheel[0], D0 + 1.05, G.wheel[1]); upper.add(wg); const ring = mk(torus(0.48, 0.04), deckM, 0, 0, 0); wg.add(ring); for (let k = 0; k < 8; k++) { const sp = B(wg, deckM, 0, 0, 0, 0.05, 1.2, 0.05); sp.rotation.set(0, 0, k * Math.PI / 4); } B(upper, hullD, G.wheel[0], D0 + 0.5, G.wheel[1] + 0.12, 0.2, 1.0, 0.2); out.wheel = wg; }
  { const mi = slim ? 0 : 1, fl = slim ? GX.flag(1.1, 0.5, 0x8a1a1a, 6) : GX.flag(1.8, 1.0, 0x8a1a1a, 7); fl.position.set(0, H[mi] + (slim ? 0.2 : 0.95), G.masts[mi][1]); upper.add(fl); }
  // the boarding ladders: rope and rungs down each side amidships, from the rail to the water
  for (const sd of [-1, 1]) { const lad = new THREE.Group(); lad.position.set(sd * (HH(G.sideZ) + 0.06), 0, G.sideZ); g.add(lad); for (const dz of [-0.26, 0.26]) B(lad, rope, 0, D0 / 2 + 0.1, dz, 0.05, D0 + 1.0, 0.05); for (let k = 0; k < 8; k++) B(lad, deckM, 0, -0.25 + k * 0.32, 0, 0.08, 0.05, 0.56); }
  g.add(hullMask(t => Math.max(0, HH(-L + 2 * L * t) - 0.2), t => -L + 2 * L * t, 32, D0 - 0.3));   // high enough that no swell shows through the lower deck   // keep the sea out of the hull
  // below deck: four bunks along the hull, three chests, lanterns
  if (!G.real) for (const [bx, bz, br] of G.beds) { const b = structModel('bed', false, 1, { built: true }); b.position.set(bx, D1, bz); b.rotation.y = br; g.add(b); }
  if (!G.real) for (const [cx, cz, cr] of G.chests) { const ch = structModel('chest', false, 1, { built: true }); ch.position.set(cx, D1, cz); ch.rotation.y = cr; g.add(ch); }
  for (const [x, z] of slim ? [[0, -3.9], [0, 1.2]] : [[0, -7], [0, -1.5], [-1.9, 6], [1.9, 6]]) g.add(mk(sph(0.12, 8), M(0xffd890, { emissive: 0xffb040 }), x, D0 - 0.45, z));
  return out;
}
function faeModel(g, sp, M, col) {
  const out = {}, S1 = GEOS.seaS || (GEOS.seaS = new THREE.SphereGeometry(1, 14, 10)), add = (geo, m, x, y, z, sx, sy, sz) => { const o = mk(geo, m, x, y, z); if (sx) o.scale.set(sx, sy, sz); g.add(o); return o; };
  if (sp === 'sporeling') {   // a stubby mushroom man: pale stem body, a big spotted cap, little arms and legs, glowing eyes
    const st = M(0xe0dcc8), capM = new THREE.MeshStandardMaterial({ color: col, roughness: 0.7, emissive: (((col >> 16 & 255) * 0.25) << 16) | (((col >> 8 & 255) * 0.25) << 8) | ((col & 255) * 0.25) }), eye = new THREE.MeshStandardMaterial({ color: 0xfff0a0, emissive: 0xffd040 });
    add(cyl(0.2, 0.26, 0.6, 8), st, 0, 0.55, 0); out.legs = [-1, 1].map(sd => { const l = new THREE.Group(); l.position.set(sd * 0.12, 0.28, 0); g.add(l); const m = mk(cyl(0.07, 0.06, 0.28, 6), st, 0, -0.14, 0); l.add(m); return l; });
    for (const sd of [-1, 1]) { const a = add(cyl(0.04, 0.035, 0.36, 5), st, sd * 0.26, 0.6, 0.02); a.rotation.z = sd * 0.6; }
    const cap = new THREE.Group(); cap.position.y = 0.92; g.add(cap); out.cap = cap; const cm = mk(S1, capM, 0, 0, 0); cm.scale.set(0.48, 0.28, 0.48); cap.add(cm); for (let k = 0; k < 6; k++) { const d = mk(S1, M(0xf8f4e8), Math.cos(k * 1.05) * 0.3, 0.16, Math.sin(k * 1.05) * 0.3); d.scale.setScalar(0.05); cap.add(d); }
    for (const sd of [-1, 1]) add(S1, eye, sd * 0.08, 0.72, 0.21, 0.03, 0.04, 0.02);
  } else if (sp === 'giant_toad') {   // squat and warty, a pale throat that swells, a wide mouth with a sticky tongue
    const skin = M(col), belly = M(0xc8c890), dk = M(0x1a1a10), eyeM = new THREE.MeshStandardMaterial({ color: 0xe8c020, emissive: 0x6a5010 });
    add(S1, skin, 0, 0.75, 0, 0.95, 0.65, 1.05); add(S1, belly, 0, 0.55, 0.25, 0.8, 0.45, 0.85); out.throat = add(S1, belly, 0, 0.45, 0.7, 0.45, 0.3, 0.3);
    for (let k = 0; k < 14; k++) add(S1, M(0x4a5a2a), Math.cos(k * 2.3) * 0.7, 1.0 + Math.sin(k) * 0.15, Math.sin(k * 2.3) * 0.75 - 0.1, 0.08, 0.06, 0.08);
    for (const sd of [-1, 1]) { add(S1, skin, sd * 0.45, 1.28, 0.55, 0.2, 0.2, 0.2); add(S1, eyeM, sd * 0.5, 1.34, 0.66, 0.1, 0.1, 0.1); add(S1, dk, sd * 0.52, 1.35, 0.74, 0.04, 0.07, 0.03);
      const fl = add(S1, skin, sd * 0.7, 0.3, 0.6, 0.18, 0.3, 0.18); fl.rotation.z = sd * 0.4; const hl = add(S1, skin, sd * 0.85, 0.35, -0.45, 0.35, 0.3, 0.55); hl.rotation.y = sd * 0.4; }
    const jaw = new THREE.Group(); jaw.position.set(0, 0.62, 0.6); g.add(jaw); out.jaw = jaw; const j = mk(S1, belly, 0, -0.05, 0.25); j.scale.set(0.75, 0.15, 0.4); jaw.add(j);
    const tg = mk(cyl(0.08, 0.1, 1, 6), M(0xd85a6a), 0, 0.02, 0.5); tg.rotation.x = Math.PI / 2; const tgg = new THREE.Group(); tgg.position.set(0, 0.62, 0.8); tgg.add(tg); g.add(tgg); out.tongue = tgg; tgg.visible = false;
  } else {   // a wisp: a bright core in a soft glow, with motes circling it
    const core = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.5 }); out.core = add(sph(0.16, 10), core, 0, 0, 0);
    const gm = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, depthWrite: false }); out.glow = add(sph(0.3, 10), gm, 0, 0, 0);
    out.motes = []; for (let i = 0; i < 3; i++) { const m = add(sph(0.04, 6), core, 0, 0, 0); out.motes.push(m); }
    if (typeof glowSprite === 'function') { const gs = glowSprite(col, 1.4); g.add(gs); }
  }
  return out;
}
/* crabs: a wide flat shell, eight jointed legs, two big claws on arms, eyes on stalks. The shellback wears a spiked, barnacled shell; the King is enormous */
function crabModel(g, sp, M, col) {
  const sc = sp === 'king_crab' ? 3.6 : sp === 'shellback' ? 1.7 : 1, out = { legs: [], claws: [] }, S1 = GEOS.seaS || (GEOS.seaS = new THREE.SphereGeometry(1, 14, 10)), C5 = GEOS.crabC || (GEOS.crabC = new THREE.ConeGeometry(1, 1, 5));
  const shell = M(col), under = M(0xe8c8a0), dk = M(0x1a1410), body = new THREE.Group(); body.scale.setScalar(sc); g.add(body);
  const add = (par, geo, m, x, y, z, sx, sy, sz) => { const o = mk(geo, m, x, y, z); o.scale.set(sx, sy, sz); par.add(o); return o; };
  add(body, S1, shell, 0, 0.42, 0, 0.5, 0.2, 0.4); add(body, S1, under, 0, 0.34, 0, 0.46, 0.13, 0.37);
  if (sp !== 'crab') { const sm = M(sp === 'king_crab' ? 0x6a1a10 : 0x22303e); for (let k = 0; k < (sp === 'king_crab' ? 14 : 9); k++) { const a = k * 2.4, r = 0.12 + (k % 3) * 0.1; const sp2 = add(body, C5, sm, Math.cos(a) * r, 0.56 + (0.3 - r) * 0.2, Math.sin(a) * r * 0.8, 0.05, 0.16, 0.05); } for (let k = 0; k < 6; k++) add(body, S1, M(0xb8b0a0), Math.cos(k * 1.7) * 0.32, 0.5, Math.sin(k * 1.7) * 0.25, 0.04, 0.03, 0.04); }
  for (const sd of [-1, 1]) { const st = add(body, GEOS.box1 || (GEOS.box1 = new THREE.BoxGeometry(1, 1, 1)), dk, sd * 0.1, 0.6, 0.3, 0.025, 0.16, 0.025); add(body, S1, M(0x101010), sd * 0.1, 0.69, 0.3, 0.035, 0.035, 0.035); }
  for (const sd of [1, -1]) for (let k = 0; k < 4; k++) { const leg = new THREE.Group(); leg.position.set(sd * 0.4, 0.38, 0.18 - k * 0.14); leg.rotation.y = sd * (0.25 - k * 0.18); body.add(leg);
    const up = add(leg, GEOS.box1, shell, sd * 0.18, 0.06, 0, 0.36, 0.06, 0.06); up.rotation.z = sd * 0.35; const lo = add(leg, GEOS.box1, shell, sd * 0.4, -0.14, 0, 0.06, 0.38, 0.05); lo.rotation.z = -sd * 0.3; out.legs.push(leg); }
  for (const sd of [-1, 1]) { const arm = new THREE.Group(); arm.position.set(sd * 0.28, 0.42, 0.32); body.add(arm); add(arm, GEOS.box1, shell, 0, 0, 0.14, 0.08, 0.08, 0.3);
    const claw = add(arm, S1, shell, 0, 0.02, 0.38, 0.14, 0.11, 0.18); const pin = new THREE.Group(); pin.position.set(0, 0, 0.44); arm.add(pin); add(pin, C5, M(0x2a1a10), sd * 0.04, 0.03, 0.1, 0.05, 0.22, 0.05).rotation.x = Math.PI / 2; claw.userData.pin = pin; arm.userData.pin = pin; out.claws.push(arm); }
  return out;
}
