'use strict';
/* ================= CORE: input =================
   Keys held, keys just pressed, mouse movement (pointer lock while playing), wheel. Typing in a text box is never game input. */
const Input = {
  down: new Set(), hit: new Set(), clicks: 0, dx: 0, dy: 0, wheel: 0, locked: false, drag: false, enabled: true, onKey: null,
  init(el) {
    const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
    addEventListener('keydown', e => {
      if (typing(e)) return;
      if (this.onKey && this.onKey(e) === true) { e.preventDefault(); return; }
      if (!this.enabled) return;
      if (!this.down.has(e.code)) this.hit.add(e.code);
      this.down.add(e.code);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => { this.down.delete(e.code); });
    addEventListener('blur', () => { this.down.clear(); this.drag = false; });
    el.addEventListener('mousedown', e => { if (e.button === 0 && this.locked) this.clicks++; if (e.button === 2 || !this.lockable) this.drag = true; });
    addEventListener('mouseup', () => { this.drag = false; });
    el.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (this.locked || this.drag) { this.dx += e.movementX || 0; this.dy += e.movementY || 0; } });
    el.addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; if (this.onLock) this.onLock(this.locked); });
    this.el = el;
  },
  lockable: true,
  lock() { if (this.lockable && this.el.requestPointerLock && !this.locked) try { const p = this.el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { } },
  unlock() { if (document.exitPointerLock && this.locked) document.exitPointerLock(); },
  held(...codes) { return codes.some(c => this.down.has(c)); },
  pressed(code) { return this.hit.has(code); },
  endFrame() { this.hit.clear(); this.dx = 0; this.dy = 0; this.wheel = 0; this.clicks = 0; }
};
