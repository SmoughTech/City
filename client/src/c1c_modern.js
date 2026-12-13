'use strict';
/* ================= MODERN CLOTHES (City) =================
   How each everyday style looks on Sunder's body: which parts of the body take the cloth's colour (paint), and what is
   added on top (collars, hoods, pockets, soles, a cap's brim). The styles and colours themselves are in the shared rules. */
(() => {
  const dk = (c, k) => { const r = Math.min(255, ((c >> 16) & 255) * k) | 0, g = Math.min(255, ((c >> 8) & 255) * k) | 0, b = Math.min(255, (c & 255) * k) | 0; return (r << 16) | (g << 8) | b; };
  const look = (k, c) => {
    const d = dk(c, 0.82);
    switch (k) {
      case 'tee': return { paint: { waist: c, chest: c, uArm: c }, adds: [{ seg: 'torso', s: 'box', d: [0.15, 0.02, 0.1], p: [0, 0.55, 0.02], c: d }] };
      case 'tank': return { paint: { waist: c, chest: c } };
      case 'longsleeve': return { paint: { waist: c, chest: c, uArm: c, fArm: c } };
      case 'shirt': return { paint: { waist: c, chest: c, uArm: c, fArm: c }, adds: [{ seg: 'torso', s: 'box', d: [0.07, 0.05, 0.03], p: [0.045, 0.55, 0.075], c: dk(c, 0.92), r: [0.3, 0, 0.5] }, { seg: 'torso', s: 'box', d: [0.07, 0.05, 0.03], p: [-0.045, 0.55, 0.075], c: dk(c, 0.92), r: [0.3, 0, -0.5] }, { seg: 'torso', s: 'box', d: [0.012, 0.34, 0.012], p: [0, 0.34, 0.1], c: d }] };
      case 'hoodie': return { paint: { waist: c, chest: c, uArm: c, fArm: c }, adds: [{ seg: 'torso', s: 'box', d: [0.22, 0.13, 0.09], p: [0, 0.55, -0.1], c: d }, { seg: 'torso', s: 'box', d: [0.19, 0.08, 0.025], p: [0, 0.2, 0.095], c: d }, { seg: 'fArm', s: 'box', d: [0.088, 0.035, 0.088], p: [0, 0.2, 0], c: d }] };
      case 'jacket': return { paint: { waist: c, chest: c, uArm: c, fArm: c }, adds: [{ seg: 'torso', s: 'box', d: [0.09, 0.3, 0.02], p: [0, 0.36, 0.105], c: 0xe8e8e4 }, { seg: 'torso', s: 'box', d: [0.28, 0.045, 0.2], p: [0, 0.54, 0], c: d }, { seg: 'torso', s: 'box', d: [0.3, 0.03, 0.2], p: [0, 0.1, 0], c: d }] };
      case 'jeans': return { paint: { hips: c, thigh: c, shin: c }, adds: [{ seg: 'torso', s: 'box', d: [0.31, 0.03, 0.2], p: [0, 0.13, 0], c: 0x2a1e16 }] };
      case 'chinos': return { paint: { hips: c, thigh: c, shin: c } };
      case 'joggers': return { paint: { hips: c, thigh: c, shin: c }, adds: [{ seg: 'shin', s: 'box', d: [0.1, 0.04, 0.1], p: [0, 0.39, 0], c: d }] };
      case 'shorts': return { paint: { hips: c, thigh: c } };
      case 'skirt': return { paint: { hips: c }, adds: [{ seg: 'torso', s: 'cyl', d: [0.17, 0.23, 0.3, 12], p: [0, -0.08, 0], c }] };
      case 'sneakers': return { paint: { foot: c }, adds: [{ seg: 'foot', s: 'box', d: [0.094, 0.23, 0.03], p: [0, 0.055, -0.07], c: c === 0xf2f2f2 ? 0xd0d0d0 : 0xf2f2f2 }] };
      case 'shoes': return { paint: { foot: c } };
      case 'workboots': return { paint: { foot: c }, adds: [{ seg: 'shin', s: 'box', d: [0.112, 0.11, 0.112], p: [0, 0.36, 0], c }] };
      case 'cap': return { adds: [{ seg: 'head', s: 'cyl', d: [0.112, 0.116, 0.07, 14], p: [0, 0.26, -0.004], c }, { seg: 'head', s: 'box', d: [0.17, 0.012, 0.1], p: [0, 0.236, 0.11], c: d }] };
      case 'beanie': return { hideHair: true, adds: [{ seg: 'head', s: 'cyl', d: [0.105, 0.118, 0.1, 14], p: [0, 0.255, -0.006], c }, { seg: 'head', s: 'cyl', d: [0.12, 0.12, 0.035, 14], p: [0, 0.215, -0.006], c: d }] };
    }
    return {};
  };
  for (const id in SHARED.ITEMS) { const S = SHARED.ITEMS[id]; if (!S || !S.modern) continue; defItem(id, { name: S.name, slot: S.slot, cat: 'Clothing', armor: {}, vis: look(S.modern, S.color) }); }
})();
