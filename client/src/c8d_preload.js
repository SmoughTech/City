/* ================= THE LOADING SCREEN =================
   When you join, everything that would otherwise stall the game the first time it is needed is done up front behind a
   curtain: every building already standing in the world is drawn once (so its geometry is on the graphics card before you
   walk into somebody's base), one of every kind of building and item is drawn (so their shaders are compiled), every
   inventory icon is painted, the dungeon lights are added (adding a light later recompiles every shader), and the map and
   the inventory doll are drawn once. */
const Preload = {
  ran: false, busy: false, el: null, jobs: [], i: 0, t0: 0,
  ui() {
    if (this.el) return this.el; const d = this.el = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;align-items:center;justify-content:center;background:linear-gradient(170deg,#1d4f86 0%,#0d1a2e 75%);color:#eef2f8;font:14px/1.5 Segoe UI,system-ui,sans-serif;transition:opacity .45s';
    d.innerHTML = '<div style="font:700 54px/1 Segoe UI,system-ui,sans-serif;letter-spacing:.32em;color:#ffffff;text-shadow:0 2px 18px rgba(77,178,255,.45);margin-left:.32em">CITY</div><div id="plTxt" style="margin-top:26px;opacity:.85;height:22px"></div><div style="margin-top:10px;width:380px;height:8px;border:1px solid rgba(217,178,95,.45);border-radius:4px;overflow:hidden;background:rgba(0,0,0,.5)"><div id="plBar" style="height:100%;width:0;background:linear-gradient(90deg,#8a6a2a,#f3d998)"></div></div><div style="margin-top:14px;font-size:12px;opacity:.55">Getting the world ready so it does not stutter while you play</div>';
    document.body.appendChild(d); return d;
  },
  /* draw these objects once, wherever they are, so their buffers and shaders exist before they are first seen */
  warm(list) {
    const keep = []; for (const o of list) if (o) o.traverse(m => { keep.push(m, m.frustumCulled, m.visible); m.frustumCulled = false; m.visible = true; });
    try { renderWorld(); } catch (e) { }
    for (let k = 0; k < keep.length; k += 3) { keep[k].frustumCulled = keep[k + 1]; keep[k].visible = keep[k + 2]; }
  },
  /* build throwaway models, draw them once in front of the camera, and take them away again */
  once(make, ids) {
    const g = new THREE.Group(); const c = typeof me === 'function' && me(); if (c) g.position.copy(c.pos); else g.position.copy(camera.position);
    for (const id of ids) { try { const o = make(id); if (o && o.isObject3D) g.add(o); } catch (e) { } }
    scene.add(g); this.warm([g]); scene.remove(g);
  },
  start() {
    if (this.busy) return; const first = !this.ran; this.ran = true; this.busy = true; this.t0 = performance.now();
    const d = this.ui(); d.style.display = 'flex'; d.style.opacity = '1'; const J = this.jobs = [], add = (label, fn) => J.push([label, fn]), chunk = (L, n, label, fn) => { for (let k = 0; k < L.length; k += n) add(label, () => fn(L.slice(k, k + n))); };
    add('Switching on the street lights', () => { if (typeof Dungeons !== 'undefined' && !Dungeons.lights.length) for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa850, 0, 16, 1.6); scene.add(l); Dungeons.lights.push(l); } });
    add('Putting up the buildings', () => { const objs = [...Structs.map.values()].map(s => s.obj).filter(Boolean); for (let k = objs.length - 40; k > -40; k -= 40) J.splice(this.i + 1, 0, ['Putting up the buildings', () => this.warm(objs.slice(Math.max(0, k), k + 40))]); });
    if (first) {
      chunk(Object.keys(SH.BUILDS), 10, 'Building the city', L => { this.once(t => structModel(t), L); this.once(t => structModel(t, true, 0.5), L); });
      chunk(Object.keys(ITEMS), 40, 'Laying out the shops', L => this.once(id => buildItemModel(id), L));
      chunk(Object.keys(ITEMS), 6, 'Folding the clothes', L => { for (const id of L) { try { icon(id); } catch (e) { } } });
      add('Printing the map', () => { try { Social.drawMap(); } catch (e) { } try { if (UI.renderInv) UI.renderInv(); } catch (e) { } });
    }
    add('Stepping out onto the street', () => { try { renderWorld(); } catch (e) { } });
    this.i = 0; this.step();
  },
  step() {
    const J = this.jobs, t0 = performance.now();
    if (performance.now() - this.t0 > 25000 && this.i < J.length - 1) this.i = J.length - 1;   // never hold anyone at the curtain for long: on a slow machine the rest is simply done as it comes up, as before
    while (this.i < J.length && performance.now() - t0 < 30) { const [label, fn] = J[this.i]; try { fn(); } catch (e) { } this.i++; const tx = document.getElementById('plTxt'), bar = document.getElementById('plBar'); if (tx) tx.textContent = label + '…'; if (bar) bar.style.width = Math.round(this.i / J.length * 100) + '%'; }
    if (this.i < J.length) return void setTimeout(() => this.step(), 0);
    this.ms = Math.round(performance.now() - this.t0); const d = this.el; d.style.opacity = '0'; setTimeout(() => { d.style.display = 'none'; this.busy = false; }, 480);
  }
};
