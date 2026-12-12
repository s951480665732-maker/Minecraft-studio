/* Minecraft Studio — ввод, выбор, гизмо, покраска */
(function () {
  'use strict';
  const MC = window.MC;
  const { mat: M, vec: V, R, S } = Object.assign({}, MC, { R: MC.R, S: MC.S });
  const E = (MC.Edit = { drag: null, stroke: null });
  const AX_COL = ['#ff5555', '#55dd55', '#5588ff'];

  /* ---------- вспомогательное ---------- */
  E.curPose = (p) => {
    const clip = S.animMode ? MC.A.clip() : null;
    if (clip) return MC.A.pose(S.model, clip, S.time).get(p.id);
    return { pos: p.pos, rot: p.rot, scl: p.scl };
  };
  E.setProp = (p, prop, v) => {
    const clip = S.animMode ? MC.A.clip() : null;
    if (clip && (prop === 'pos' || prop === 'rot' || prop === 'scl')) MC.A.setKey(clip, p.id, prop, S.time, v);
    else p[prop] = v.slice();
  };
  E.selPart = () => (S.sel ? MC.M.part(S.sel) : null);

  /* ---------- пересечение луча с кубиками ---------- */
  E.pick = (px, py, onlyId) => {
    const ray = R.ray(px, py); let best = null;
    for (const p of S.model.parts) {
      if (p.bone || !p.visible) continue;
      if (onlyId && p.id !== onlyId) continue;
      const w = R.worlds.get(p.id); if (!w) continue;
      const inv = M.inv(w.box);
      const o = M.pt(inv, ray.o), d = M.dir(inv, ray.d);
      let tmin = -Infinity, tmax = Infinity, ax = -1;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-9) { if (o[i] < -0.5 || o[i] > 0.5) { tmin = Infinity; break; } continue; }
        let t1 = (-0.5 - o[i]) / d[i], t2 = (0.5 - o[i]) / d[i];
        if (t1 > t2) { const x = t1; t1 = t2; t2 = x; }
        if (t1 > tmin) { tmin = t1; ax = i; }
        if (t2 < tmax) tmax = t2;
      }
      if (tmin > tmax || tmax < 0 || ax < 0 || tmin < 0) continue;
      if (!best || tmin < best.t) {
        const lp = [o[0] + d[0] * tmin, o[1] + d[1] * tmin, o[2] + d[2] * tmin];
        const sgn = lp[ax] > 0 ? 1 : -1;
        const face = ax === 0 ? (sgn > 0 ? 0 : 1) : ax === 1 ? (sgn > 0 ? 2 : 3) : sgn > 0 ? 4 : 5;
        best = { part: p, t: tmin, face, lp };
      }
    }
    return best;
  };
  E.pickBone = (px, py) => {
    let best = null;
    for (const p of S.model.parts) {
      const w = R.worlds.get(p.id); if (!w || (!p.bone)) continue;
      const s = R.project(M.pt(w.joint, [0, 0, 0]));
      const d = Math.hypot(s[0] - px, s[1] - py);
      if (d < 24 && (!best || d < best.d)) best = { p, d };
    }
    return best && best.p;
  };

  /* ---------- гизмо ---------- */
  function gizmo() {
    const p = E.selPart();
    if (!p || S.playMode || !['move', 'scale', 'rotate'].includes(S.tool)) return null;
    const w = R.worlds.get(p.id); if (!w) return null;
    const O = M.pt(w.joint, [0, 0, 0]);
    const so = R.project(O); if (so[2] <= 0) return null;
    const L = 80 * R.worldPerPx(O);
    const hs = [];
    for (let i = 0; i < 3; i++) {
      let a = [0, 0, 0]; a[i] = 1;
      if (S.tool !== 'move') a = V.norm(M.dir(w.joint, a));
      const s1 = R.project(V.add(O, V.mul(a, L)));
      let dx = s1[0] - so[0], dy = s1[1] - so[1]; const len = Math.hypot(dx, dy);
      hs.push({ i, a, L, tip: [s1[0], s1[1]], dir: len > 1 ? [dx / len, dy / len] : [0, -1], pxPerUnit: Math.max(len / L, 1e-4), len });
    }
    return { p, O: so, hs, w };
  }
  E.gizmo = gizmo;

  E.drawOverlay = (ctx) => {
    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    ctx.clearRect(0, 0, R.W, R.H);
    const g = gizmo(); if (!g) return;
    const act = E.drag && E.drag.type === 'gizmo' ? E.drag.h.i : -1;
    ctx.lineCap = 'round';
    g.hs.forEach((h) => {
      const col = AX_COL[h.i], on = act === h.i;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = on ? 5 : 3.5;
      ctx.globalAlpha = act >= 0 && !on ? 0.35 : 1;
      ctx.beginPath(); ctx.moveTo(g.O[0], g.O[1]); ctx.lineTo(h.tip[0], h.tip[1]); ctx.stroke();
      ctx.beginPath();
      const r = on ? 17 : 14;
      if (S.tool === 'scale') ctx.rect(h.tip[0] - r * 0.8, h.tip[1] - r * 0.8, r * 1.6, r * 1.6);
      else ctx.arc(h.tip[0], h.tip[1], r, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#000'; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(S.tool === 'rotate' ? '⟳' : 'XYZ'[h.i], h.tip[0], h.tip[1] + 1);
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(g.O[0], g.O[1], 5, 0, 7); ctx.fill(); ctx.stroke();
    // подпись значения во время перетаскивания
    if (E.drag && E.drag.type === 'gizmo' && E.drag.label) {
      ctx.font = 'bold 15px monospace'; const t = E.drag.label; const w = ctx.measureText(t).width + 16;
      ctx.fillStyle = 'rgba(0,0,0,.75)'; ctx.fillRect(g.O[0] - w / 2, g.O[1] + 22, w, 24);
      ctx.fillStyle = '#fff'; ctx.fillText(t, g.O[0], g.O[1] + 35);
    }
  };

  function startGizmoDrag(h, g, x, y) {
    const p = g.p, tool = S.tool;
    const prop = tool === 'move' ? 'pos' : tool === 'rotate' ? 'rot' : S.animMode && MC.A.clip() ? 'scl' : 'size';
    const base = prop === 'size' ? p.size : E.curPose(p)[prop];
    let parentInv = M.ident();
    if (p.parent) { const pw = R.worlds.get(p.parent); if (pw) parentInv = M.inv(pw.joint); }
    E.drag = { type: 'gizmo', h, p, prop, tool, start: base.slice(), sx: x, sy: y, parentInv, moved: false };
  }
  function updateGizmoDrag(x, y) {
    const d = E.drag, h = d.h, p = d.p;
    const dm = [x - d.sx, y - d.sy];
    const along = dm[0] * h.dir[0] + dm[1] * h.dir[1];
    let v = d.start.slice(), label = '';
    if (d.tool === 'move') {
      const amt = MC.round(along / h.pxPerUnit, S.snapPos);
      const ld = M.dir(d.parentInv, V.mul(h.a, amt));
      v = [d.start[0] + ld[0], d.start[1] + ld[1], d.start[2] + ld[2]];
      v = v.map((q) => Math.round(q * 1000) / 1000);
      label = 'XYZ'[h.i] + ' ' + (amt >= 0 ? '+' : '') + MC.fmt(amt);
    } else if (d.tool === 'rotate') {
      const ang = MC.round((-dm[0] * h.dir[1] + dm[1] * h.dir[0]) * 0.7, S.snapRot);
      v[h.i] = d.start[h.i] + ang;
      label = MC.fmt(v[h.i]) + '°';
    } else if (d.prop === 'size') {
      const step = S.snapPos > 0 ? S.snapPos : 0.1;
      v[h.i] = Math.max(step, MC.round(d.start[h.i] + along / h.pxPerUnit, S.snapPos));
      label = 'размер ' + MC.fmt(v[h.i]);
    } else {
      v[h.i] = Math.max(0.01, d.start[h.i] + along / h.pxPerUnit / Math.max(1, p.size[h.i]));
      label = '×' + MC.fmt(v[h.i]);
    }
    d.label = label;
    if (!d.moved && (Math.abs(dm[0]) > 2 || Math.abs(dm[1]) > 2)) d.moved = true;
    if (d.prop === 'size') p.size = v; else E.setProp(p, d.prop, v);
    MC.emit('live');
  }

  /* ---------- покраска ---------- */
  function paintHit(hit) {
    const P = S.paint, p = hit.part, f = MC.FACES[hit.face], res = MC.resOf(p.tex);
    const px = MC.clamp(Math.floor((V.dot(hit.lp, f.u) + 0.5) * res), 0, res - 1);
    const py = MC.clamp(Math.floor((V.dot(hit.lp, f.v) + 0.5) * res), 0, res - 1);
    let changed = false;
    if (P.tool === 'pick') {
      const c = MC.getPx(p.tex, hit.face, px, py);
      if (c[3] > 0) { P.color = MC.rgb2hex(c[0], c[1], c[2]); MC.emit('paintchange'); }
      return false;
    }
    const rgba = P.tool === 'eraser' ? [0, 0, 0, 0] : [...MC.hex2rgb(P.color), 255];
    if (P.tool === 'fill') {
      const tgt = MC.getPx(p.tex, hit.face, px, py), eq = (c) => c[0] === tgt[0] && c[1] === tgt[1] && c[2] === tgt[2] && c[3] === tgt[3];
      if (eq(rgba)) return false;
      const st = [[px, py]];
      while (st.length) {
        const [x, y] = st.pop(); if (x < 0 || y < 0 || x >= res || y >= res) continue;
        if (!eq(MC.getPx(p.tex, hit.face, x, y))) continue;
        MC.setPx(p.tex, hit.face, x, y, rgba); changed = true;
        st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
    } else {
      const k = P.size, a = -Math.floor((k - 1) / 2);
      for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) { MC.setPx(p.tex, hit.face, px + a + dx, py + a + dy, rgba); changed = true; }
    }
    if (changed) MC.touchTex(p);
    return changed;
  }
  E.paintHit = paintHit;
  // покраска пикселя прямо в 2D-редакторе грани (px,py = 0..15)
  E.paintPixel = (p, face, px, py) => {
    const f = MC.FACES[face];
    const res = MC.resOf(p.tex);
    const lp = [0, 1, 2].map((k) => f.n[k] * 0.5 + f.u[k] * ((px + 0.5) / res - 0.5) + f.v[k] * ((py + 0.5) / res - 0.5));
    return paintHit({ part: p, face, lp });
  };
  E.paintAt = (x, y) => {
    const hit = E.pick(x, y); if (!hit) return false;
    if (S.sel !== hit.part.id) MC.select(hit.part.id);
    return paintHit(hit);
  };
  E.fillPart = (id, color, faceIdx) => {
    const p = MC.M.part(id); if (!p || !p.tex) return;
    const rgba = [...MC.hex2rgb(color), 255];
    for (let f = 0; f < 6; f++) if (faceIdx == null || faceIdx === f) MC.fillFace(p.tex, f, rgba);
    if (faceIdx == null) p.color = color;
    MC.touchTex(p);
  };
  E.noise = (id, amount) => {
    const p = MC.M.part(id); if (!p || !p.tex) return;
    for (let i = 0; i < p.tex.length; i += 4) {
      const k = 1 + (Math.random() * 2 - 1) * amount;
      p.tex[i] = MC.clamp(p.tex[i] * k, 0, 255); p.tex[i + 1] = MC.clamp(p.tex[i + 1] * k, 0, 255); p.tex[i + 2] = MC.clamp(p.tex[i + 2] * k, 0, 255);
    }
    MC.touchTex(p);
  };

  /* ---------- действия редактора ---------- */
  E.add = (kind) => {
    const sel = E.selPart();
    const parent = sel && sel.bone ? sel.id : null;
    const T = MC.cam.target;
    let pos;
    if (parent) pos = [0, 0, 0];
    else {
      pos = [Math.round(T[0]), kind === 'bone' ? 0 : 4, Math.round(T[2])];
      let n = 0; while (n++ < 30 && S.model.parts.some((q) => !q.parent && Math.abs(q.pos[0] - pos[0]) < 1 && Math.abs(q.pos[2] - pos[2]) < 1 && Math.abs(q.pos[1] - pos[1]) < 1)) pos[0] += 8;
    }
    const cyl = kind === 'cyl';
    const p = MC.M.addPart({ bone: kind === 'bone', parent, pos, name: cyl ? 'Цилиндр' : undefined, shape: cyl ? 'cyl' : 'box', size: cyl ? [8, 8, 8] : undefined, res: cyl ? 32 : 16 });
    if (!p.bone) E.noise(p.id, 0.05);
    MC.select(p.id); MC.commit();
    return p;
  };
  E.del = () => { const p = E.selPart(); if (!p) return; MC.M.removePart(p.id); MC.select(null); MC.commit(); };
  E.dup = () => { const p = E.selPart(); if (!p) return; const c = MC.M.duplicate(p.id); if (c) { MC.select(c.id); MC.commit(); } };

  /* ---------- указатели ---------- */
  E.init = (el) => {
    const ptrs = new Map();
    let mode = null, pinch = null, tap = null;
    const rect = () => el.getBoundingClientRect();
    const pos = (e) => { const r = rect(); return [e.clientX - r.left, e.clientY - r.top]; };

    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      const [x, y] = pos(e);
      ptrs.set(e.pointerId, { x, y, btn: e.button });
      if (ptrs.size === 2) {
        if (mode === 'paint' && E.stroke) { endStroke(); }
        if (mode === 'gizmo') { E.drag = null; }
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist: MC.cam.dist };
        mode = 'pinch'; return;
      }
      if (ptrs.size > 2) return;
      tap = { x, y, t: performance.now(), moved: 0 };
      if (e.pointerType === 'mouse' && e.button === 2) { mode = 'pan'; return; }
      const g = gizmo();
      if (g) {
        let hit = null, bd = 30;
        g.hs.forEach((h) => { const d = Math.hypot(h.tip[0] - x, h.tip[1] - y); if (d < bd) { bd = d; hit = h; } });
        if (hit) { startGizmoDrag(hit, g, x, y); mode = 'gizmo'; return; }
      }
      if (S.tool === 'paint' && !S.playMode) {
        const hit = E.pick(x, y);
        if (hit) { mode = 'paint'; E.stroke = { changed: false }; if (S.sel !== hit.part.id) MC.select(hit.part.id); if (paintHit(hit)) E.stroke.changed = true; MC.emit('live'); return; }
      }
      mode = 'orbit';
    });
    el.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      const [x, y] = pos(e); const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
      if (tap) tap.moved += Math.abs(dx) + Math.abs(dy);
      if (mode === 'gizmo' && E.drag) updateGizmoDrag(x, y);
      else if (mode === 'paint') { if (E.paintAt(x, y)) E.stroke.changed = true; }
      else if (mode === 'orbit') { MC.cam.yaw -= dx * 0.008; MC.cam.pitch += dy * 0.008; }
      else if (mode === 'pan') panBy(dx, dy);
      else if (mode === 'pinch' && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        MC.cam.dist = pinch.dist * (pinch.d / Math.max(d, 10));
        panBy(mx - pinch.mx, my - pinch.my); pinch.mx = mx; pinch.my = my;
      }
    });
    const up = (e) => {
      const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
      if (!p) return;
      if (mode === 'gizmo' && E.drag) { const moved = E.drag.moved; E.drag = null; if (moved) MC.commit(); }
      else if (mode === 'paint') endStroke();
      else if (mode === 'orbit' && tap && tap.moved < 10 && performance.now() - tap.t < 450) onTap(tap.x, tap.y);
      if (ptrs.size === 0) { mode = null; tap = null; } else if (ptrs.size === 1 && mode === 'pinch') mode = 'wait';
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); MC.cam.dist *= e.deltaY > 0 ? 1.1 : 0.9; }, { passive: false });

    function endStroke() { const c = E.stroke && E.stroke.changed; E.stroke = null; if (c) MC.commit(); }
    function panBy(dx, dy) {
      const c = MC.cam, k = R.worldPerPx(c.target);
      const right = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
      const upv = [-Math.sin(c.pitch) * Math.sin(c.yaw), Math.cos(c.pitch), -Math.sin(c.pitch) * Math.cos(c.yaw)];
      for (let i = 0; i < 3; i++) c.target[i] += (-right[i] * dx + upv[i] * dy) * k;
    }
    function onTap(x, y) {
      const bone = E.pickBone(x, y);
      const hit = bone ? null : E.pick(x, y);
      const id = bone ? bone.id : hit ? hit.part.id : null;
      if (S.playMode) { if (id) MC.Script.click(id); return; }
      MC.select(id);
    }
  };

  /* ---------- клавиши (для ПК) ---------- */
  window.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? MC.H.redo() : MC.H.undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); MC.H.redo(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') E.del();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); E.dup(); }
    else if (e.key === 'q') MC.emit('tool', 'select'); else if (e.key === 'w') MC.emit('tool', 'move');
    else if (e.key === 'e') MC.emit('tool', 'rotate'); else if (e.key === 'r') MC.emit('tool', 'scale');
  });
})();
