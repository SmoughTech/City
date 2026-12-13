// City — traffic (from City 0.7, on the Sunder base). Cars follow their lane, keep their distance from whatever is ahead (other cars, people, players' cars),
// stop for red lights, wait to turn left across oncoming traffic, and choose a way at each junction.
// Their speed follows the intelligent driver model: smooth on a free road, a firm but human stop behind a queue.
const CITY = require('../shared/city.js');

function Traffic(ctx) {
  const { rand } = ctx;
  const P = CITY.PITCH, R = CITY.ROAD, NB = CITY.NB;
  const IN = P - R / 2, OUT = R / 2;      // where a lane enters the next junction, and where it leaves one
  const IDM = { a: 2.2, b: 3.5, s0: 2.6, T: 1.1 };
  const cars = new Set();

  // a lane from junction (i, j) heading d; the river has no street along it, only bridges across
  const valid = (i, j, d) => { const [dx, dz] = CITY.DIRS[d]; return CITY.junctionOK(i + dx, j + dz) && !(dz === 0 && j === CITY.RIVER_J); };
  function pickNext(c) {
    const [dx, dz] = CITY.DIRS[c.d], i2 = c.i + dx, j2 = c.j + dz;
    const opts = [];
    for (const [d, w] of [[c.d, 0.55], [(c.d + 1) % 4, 0.25], [(c.d + 3) % 4, 0.2]]) if (valid(i2, j2, d)) opts.push([d, w]);
    if (!opts.length) opts.push([(c.d + 2) % 4, 1]);
    let r = rand() * opts.reduce((s, o) => s + o[1], 0);
    for (const [d, w] of opts) { if ((r -= w) <= 0) return d; }
    return opts[0][0];
  }
  // the curve through the junction from this lane into the next
  function turnPath(c) {
    const [dx, dz] = CITY.DIRS[c.d], i2 = c.i + dx, j2 = c.j + dz;
    const p0 = CITY.laneAt(c.i, c.j, c.d, IN), p2 = CITY.laneAt(i2, j2, c.next, OUT);
    let p1;
    if (c.next === c.d) p1 = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
    else if (c.next === (c.d + 2) % 4) { const [ex, ez] = CITY.DIRS[c.d]; p1 = [p0[0] + ex * 8, p0[1] + ez * 8]; } // U-turn at the edge of town
    else p1 = c.d % 2 === 0 ? [p2[0], p0[1]] : [p0[0], p2[1]];
    let len = 0, px = p0[0], pz = p0[1];
    for (let k = 1; k <= 12; k++) { const t = k / 12, q = bez(p0, p1, p2, t); len += Math.hypot(q[0] - px, q[1] - pz); px = q[0]; pz = q[1]; }
    return { p0, p1, p2, len };
  }
  const bez = (a, b, c, t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; };

  function place(c) {
    if (c.turn) {
      const tp = c.turn, t = Math.min(1, c.tt), q = bez(tp.p0, tp.p1, tp.p2, t), q2 = bez(tp.p0, tp.p1, tp.p2, Math.min(1, t + 0.02));
      c.s.x = q[0]; c.s.z = q[1];
      if (Math.hypot(q2[0] - q[0], q2[1] - q[1]) > 1e-4) c.s.yaw = Math.atan2(q2[0] - q[0], q2[1] - q[1]);
    } else {
      const p = CITY.laneAt(c.i, c.j, c.d, c.pos);
      c.s.x = p[0]; c.s.z = p[1]; c.s.yaw = Math.atan2(CITY.DIRS[c.d][0], CITY.DIRS[c.d][1]);
    }
    if (c.off) { c.s.x += -Math.cos(c.s.yaw) * c.off; c.s.z += Math.sin(c.s.yaw) * c.off; }
    c.s.vx = Math.sin(c.s.yaw) * c.v; c.s.vz = Math.cos(c.s.yaw) * c.v; c.s.w = 0;
  }

  // a new car on a random lane, clear of the others and (optionally) out of sight of players
  function spawn(veh, avoid) {
    for (let tries = 0; tries < 40; tries++) {
      const i = Math.floor(rand() * (NB + 1)), j = Math.floor(rand() * (NB + 1)), d = Math.floor(rand() * 4);
      if (!valid(i, j, d)) continue;
      const pos = OUT + 4 + rand() * (IN - OUT - 16);
      const p = CITY.laneAt(i, j, d, pos);
      let clash = false;
      for (const o of cars) if (Math.hypot(o.s.x - p[0], o.s.z - p[1]) < 12) { clash = true; break; }
      if (clash || (avoid && avoid(p[0], p[1]))) continue;
      const c = veh({ x: p[0], z: p[1], yaw: Math.atan2(CITY.DIRS[d][0], CITY.DIRS[d][1]) });
      Object.assign(c, { i, j, d, pos, v: 6 + rand() * 4, v0: 10 + rand() * 3.5, turn: null, tt: 0 });
      c.next = pickNext(c);
      cars.add(c); place(c);
      return c;
    }
    return null;
  }

  // how far ahead is the nearest thing in my way, and how fast is it going along my heading
  function ahead(c, others, people) {
    const sin = Math.sin(c.s.yaw), cos = Math.cos(c.s.yaw), half = c.T.l / 2;
    let gap = 60, lv = 0, what = null;
    const look = (x, z, vx, vz, len, width, kind) => {
      const dx = x - c.s.x, dz = z - c.s.z, f = dx * sin + dz * cos;
      if (f <= 0 || f > 60) return;
      const side = Math.abs(-dx * cos + dz * sin);
      if (side > c.T.w / 2 + width + 0.35) return;
      const g = f - half - len;
      if (g < gap) { gap = g; lv = Math.max(0, vx * sin + vz * cos); what = kind; }
    };
    for (const o of others) {
      if (o === c) continue;
      const tr = cars.has(o);
      if (tr) {
        const hd = Math.sin(o.s.yaw) * sin + Math.cos(o.s.yaw) * cos;
        if (hd < -0.5 && !(c.turn && o.turn)) continue;                       // oncoming, in its own lane
        if (c.turn && o.turn && hd < 0.3 && c.tt > o.tt) continue;           // both in the junction across each other: the one further through goes first
      }
      look(o.s.x, o.s.z, o.s.vx, o.s.vz, o.T.l / 2, o.T.w / 2, tr ? 'car' : 'thing');
    }
    for (const p of people(c.s.x + sin * 25, c.s.z + cos * 25, 34)) look(p.x, p.z, p.vx || 0, p.vz || 0, 0.4, 0.4, 'person');
    return [gap, lv, what];
  }

  const S = { cars, spawn, place };
  S.step = function (dt, t, others, people) {
    for (const c of cars) {
      if (c.stopped) { c.v = 0; place(c); continue; }
      let [gap, lv, what] = ahead(c, others, people);
      // stuck behind something that is not traffic (a parked-up player car, someone standing in the road): pull out and pass
      if (what && what !== 'car' && gap < 7 && lv < 0.3 && !c.turn) { c.blocked = (c.blocked || 0) + dt; if (c.blocked > 4 && !c.pass) c.pass = 5; }
      else c.blocked = 0;
      if (c.pass) { c.pass = Math.max(0, c.pass - dt); }
      const offT = c.pass ? -3.4 : 0; c.off = (c.off || 0) + Math.max(-dt * 1.6, Math.min(dt * 1.6, offT - (c.off || 0)));
      const toEntry = c.turn ? -1 : IN - c.pos;
      if (!c.turn) {
        // the light at the end of this block, and a left turn waiting for oncoming cars
        const axis = c.d % 2 === 0 ? 'x' : 'z', L = c.j + CITY.DIRS[c.d][1] === CITY.RIVER_J && c.d % 2 ? 'g' : CITY.light(t, axis);   // the junctions at the river's bridges have no lights
        const stopAt = toEntry - 4.7 - c.T.l / 2;
        if (L === 'r' || (L === 'y' && stopAt > c.v * c.v / (2 * IDM.b) - 1)) { if (stopAt > -1 && stopAt < gap) { gap = Math.max(0.01, stopAt); lv = 0; } }
        // do not block the junction: wait at the line if there is no room on the far side
        if (toEntry < 25) {
          const [dx, dz] = CITY.DIRS[c.d], i2 = c.i + dx, j2 = c.j + dz;
          for (const o of cars) if (o !== c && !o.turn && o.i === i2 && o.j === j2 && o.d === c.next && o.pos < OUT + 8 && o.v < 2.5) { if (stopAt > -1 && stopAt < gap) { gap = Math.max(0.01, stopAt); lv = 0; } break; }
        }
        if (c.next === (c.d + 3) % 4 && toEntry < 14) {
          const opp = (c.d + 2) % 4, [dx, dz] = CITY.DIRS[c.d], i2 = c.i + dx, j2 = c.j + dz;
          for (const o of cars) {
            if (o === c || o.turn || o.d !== opp) continue;
            const [ox, oz] = CITY.DIRS[o.d];
            if (o.i + ox !== i2 || o.j + oz !== j2) continue;
            const oe = IN - o.pos;
            if (oe < 32 && oe > -2 && o.v > 0.5 && o.next !== (o.d + 3) % 4) { if (toEntry - 0.5 < gap) { gap = Math.max(0.01, toEntry - 0.5); lv = 0; } break; }
          }
        }
        // slow for the corner
        c.vCap = c.next !== c.d ? Math.sqrt(36 + 2 * IDM.b * Math.max(0, toEntry)) : 99;
      } else c.vCap = c.next === c.d ? 99 : 6.5;
      const v0 = Math.min(c.v0, c.vCap);
      const ss = IDM.s0 + c.v * IDM.T + c.v * (c.v - lv) / (2 * Math.sqrt(IDM.a * IDM.b));
      let acc = IDM.a * (1 - Math.pow(c.v / v0, 4) - Math.pow(Math.max(0, ss) / Math.max(0.1, gap), 2));
      acc = Math.max(-9, acc);
      c.v = Math.max(0, c.v + acc * dt);
      const ds = c.v * dt;
      if (!c.turn) {
        c.pos += ds;
        if (c.pos >= IN) { c.turn = turnPath(c); c.tt = (c.pos - IN) / c.turn.len; }
      } else {
        c.tt += ds / c.turn.len;
        if (c.tt >= 1) {
          const over = (c.tt - 1) * c.turn.len, [dx, dz] = CITY.DIRS[c.d];
          c.i += dx; c.j += dz; c.d = c.next; c.pos = OUT + over; c.turn = null; c.tt = 0;
          c.next = pickNext(c);
        }
      }
      place(c);
    }
  };
  S.remove = c => cars.delete(c);
  return S;
}

module.exports = { Traffic };
