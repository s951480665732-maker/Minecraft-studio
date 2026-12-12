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

  /* ---------- гизмо: стрелки в обе стороны, кольца поворота, ручки размера с двух сторон ---------- */
  const COL = ['#ee4b3c', '#4cc84c', '#3b82f6'], COLH = ['#ff8a7a', '#8cf08c', '#8ab4ff'];
  const clean = (v) => Math.round(v * 10000) / 10000;
  const jcol = (j, i) => V.norm([j[i * 4], j[i * 4 + 1], j[i * 4 + 2]]);
  const jscale = (j, i) => Math.hypot(j[i * 4], j[i * 4 + 1], j[i * 4 + 2]) || 1;
  const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0; t = MC.clamp(t, 0, 1); return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)); };
  const proj = (P) => { const s = R.project(P); return s[2] > 0.01 ? s : null; };
  const RING_N = 120;

  // оси вращения Эйлера (R = Rz·Ry·Rx) в мировых координатах
  function eulerAxes(p, rot, w) {
    const pj = p.parent && R.worlds.get(p.parent) ? R.worlds.get(p.parent).joint : M.ident();
    const PD = (v) => V.norm(M.dir(pj, v));
    const rz = M.rot(0, 0, rot[2]), ryz = M.mul(rz, M.rot(0, rot[1], 0));
    return [PD(M.dir(ryz, [1, 0, 0])), PD(M.dir(rz, [0, 1, 0])), PD([0, 0, 1])];
  }
  function ringBasis(a) { // u ⟂ a, v = a × u  (u×v = a → рост угла = положительный поворот)
    const t = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = V.norm([a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]]);
    const v = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
    return [u, v];
  }

  function gizmo() {
    if (S.playMode || !['move', 'scale', 'rotate', 'box'].includes(S.tool)) return null;
    const tool = S.tool === 'box' ? 'move' : S.tool;
    const tops = E.selTop();
    if (tops.length > 1) return groupGizmo(tops, tool);
    const p = E.selPart();
    if (!p) return null;
    const w = R.worlds.get(p.id); if (!w) return null;
    const j = w.joint, O3 = M.pt(j, [0, 0, 0]), O = proj(O3); if (!O) return null;
    const wpp = R.worldPerPx(O3), items = [], pose = E.curPose(p) || p;
    if (tool === 'move') {
      const L = 90 * wpp;
      for (let i = 0; i < 3; i++) {
        const e = [0, 0, 0]; e[i] = 1;
        const a = S.space === 'local' ? jcol(j, i) : e;
        const a1 = proj(V.add(O3, V.mul(a, L))); if (!a1) continue;
        const len = Math.hypot(a1[0] - O[0], a1[1] - O[1]);
        const dir = len > 1 ? [(a1[0] - O[0]) / len, (a1[1] - O[1]) / len] : [0, -1];
        const info = { i, a, dir, ppu: Math.max(len / L, 0.3) };
        for (const s of [1, -1]) {
          const p0 = proj(V.add(O3, V.mul(a, s * L * 0.22))), p1 = proj(V.add(O3, V.mul(a, s * L)));
          if (p0 && p1) items.push({ kind: 'seg', s, p0, p1, ...info });
        }
      }
    } else if (tool === 'scale') {
      const sizeMode = !p.bone && !(S.animMode && MC.A.clip());
      const gap = 40 * wpp;
      for (let i = 0; i < 3; i++) {
        const a = jcol(j, i);
        for (const s of [1, -1]) {
          const eo = [0, 0, 0]; eo[i] = s;
          const baseL = sizeMode || !p.bone ? p.off.map((q, k) => q + (k === i ? (s * p.size[i]) / 2 : 0)) : [0, 0, 0];
          const b3 = M.pt(j, p.bone ? [0, 0, 0] : baseL), t3 = V.add(b3, V.mul(a, s * gap));
          const b = proj(b3), t = proj(t3); if (!b || !t) continue;
          const len = Math.hypot(t[0] - b[0], t[1] - b[1]) / gap;
          items.push({ kind: 'dot', i, s, a, p0: b, p1: t, dir: len > 1e-6 ? [s * (t[0] - b[0]) / (len * gap), s * (t[1] - b[1]) / (len * gap)] : [0, -1], ppu: Math.max(len, 0.3), sizeMode });
        }
      }
    } else if (tool === 'rotate') {
      const axes = eulerAxes(p, pose.rot, w), Lr = 95 * wpp;
      for (let i = 0; i < 3; i++) {
        const [u, v] = ringBasis(axes[i]), pts = [];
        for (let k = 0; k < RING_N; k++) { const th = (k / RING_N) * Math.PI * 2; pts.push(proj(V.add(O3, V.mul(V.add(V.mul(u, Math.cos(th)), V.mul(v, Math.sin(th))), Lr)))); }
        items.push({ kind: 'ring', i, axis: axes[i], u, v, pts, Lr });
      }
    }
    return { p, w, O, O3, items, tool };
  }
  E.gizmo = gizmo;

  function arrowHead(ctx, a, b, size) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    ctx.beginPath(); ctx.moveTo(b[0] + ux * size * 0.9, b[1] + uy * size * 0.9); ctx.lineTo(b[0] - ux * size * 0.5 - uy * size * 0.62, b[1] - uy * size * 0.5 + ux * size * 0.62); ctx.lineTo(b[0] - ux * size * 0.5 + uy * size * 0.62, b[1] - uy * size * 0.5 - ux * size * 0.62); ctx.closePath(); ctx.fill();
  }
  E.drawOverlay = (ctx) => {
    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    ctx.clearRect(0, 0, R.W, R.H);
    if (E.marquee) {
      const m = E.marquee, x = Math.min(m.x0, m.x1), y = Math.min(m.y0, m.y1), w = Math.abs(m.x1 - m.x0), hh = Math.abs(m.y1 - m.y0);
      ctx.fillStyle = 'rgba(70,140,255,.22)'; ctx.fillRect(x, y, w, hh);
      ctx.setLineDash([7, 5]); ctx.lineWidth = 2; ctx.strokeStyle = '#8ab4ff'; ctx.strokeRect(x, y, w, hh); ctx.setLineDash([]);
    }
    const g = gizmo(); if (!g) return;
    const act = E.drag && E.drag.type === 'gizmo' ? E.drag.h.i : -1;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    g.items.forEach((h) => {
      const on = act === h.i, col = on ? COLH[h.i] : COL[h.i];
      ctx.globalAlpha = act >= 0 && !on ? 0.3 : 1; ctx.strokeStyle = col; ctx.fillStyle = col;
      if (h.kind === 'seg') {
        ctx.lineWidth = on ? 6 : 4.5; ctx.beginPath(); ctx.moveTo(h.p0[0], h.p0[1]); ctx.lineTo(h.p1[0], h.p1[1]); ctx.stroke();
        arrowHead(ctx, h.p0, h.p1, on ? 24 : 20);
      } else if (h.kind === 'dot') {
        ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(h.p0[0], h.p0[1]); ctx.lineTo(h.p1[0], h.p1[1]); ctx.stroke();
        ctx.beginPath(); ctx.arc(h.p1[0], h.p1[1], on ? 17 : 14, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 2; ctx.stroke();
      } else if (h.kind === 'ring') {
        ctx.lineWidth = on ? 6 : 4; ctx.beginPath(); let first = true;
        for (let k = 0; k <= RING_N; k++) { const q = h.pts[k % RING_N]; if (!q) { first = true; continue; } if (first) { ctx.moveTo(q[0], q[1]); first = false; } else ctx.lineTo(q[0], q[1]); }
        ctx.stroke();
      }
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1e90ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(g.O[0], g.O[1], 6, 0, 7); ctx.fill(); ctx.stroke();
    if (E.drag && E.drag.type === 'gizmo' && E.drag.label) {
      ctx.font = 'bold 15px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const t = E.drag.label, tw = ctx.measureText(t).width + 16;
      ctx.fillStyle = 'rgba(0,0,0,.78)'; ctx.fillRect(g.O[0] - tw / 2, g.O[1] + 24, tw, 26);
      ctx.fillStyle = '#fff'; ctx.fillText(t, g.O[0], g.O[1] + 37);
    }
  };

  // ближайшая цель под пальцем
  function hitGizmo(g, x, y) {
    let best = null, bd = 1e9;
    g.items.forEach((h) => {
      let d, lim;
      if (h.kind === 'seg') { d = segDist([x, y], h.p0, h.p1); lim = 26; }
      else if (h.kind === 'dot') { d = Math.min(Math.hypot(h.p1[0] - x, h.p1[1] - y) - 6, segDist([x, y], h.p0, h.p1)); lim = 28; }
      else { d = 1e9; for (let k = 0; k < RING_N; k++) { const a = h.pts[k], b = h.pts[(k + 1) % RING_N]; if (a && b) d = Math.min(d, segDist([x, y], a, b)); } lim = 26; }
      if (d < lim && d < bd) { bd = d; best = h; }
    });
    return best;
  }
  // угол точки (x,y) на кольце: ближайшая точка + уточнение
  function ringAngle(h, O3, x, y, near) {
    const f = (th) => { const q = proj(V.add(O3, V.mul(V.add(V.mul(h.u, Math.cos(th)), V.mul(h.v, Math.sin(th))), h.Lr))); return q ? Math.hypot(q[0] - x, q[1] - y) : 1e9; };
    const step = (Math.PI * 2) / RING_N; let bi = 0, bd = 1e9;
    for (let k = 0; k < RING_N; k++) {
      const th = k * step;
      if (near != null) { let dd = th - near; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); if (Math.abs(dd) > 1.3) continue; }
      const d = f(th); if (d < bd) { bd = d; bi = k; }
    }
    let lo = (bi - 1) * step, hi = (bi + 1) * step;
    for (let n = 0; n < 12; n++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (f(m1) < f(m2)) hi = m2; else lo = m1; }
    return (lo + hi) / 2;
  }

  /* ---------- несколько частей: общий пивот, перенос / поворот / общий масштаб ---------- */
  E.sels = () => MC.sels().map((id) => MC.M.part(id)).filter(Boolean);
  // только «верхние» выбранные части (потомки выбранных едут вместе с ними)
  E.selTop = () => { const all = E.sels(), ids = new Set(all.map((p) => p.id)); return all.filter((p) => { let q = p.parent ? MC.M.part(p.parent) : null, n = 0; while (q && n++ < 64) { if (ids.has(q.id)) return false; q = q.parent ? MC.M.part(q.parent) : null; } return true; }); };
  const rotAxis = (a, th) => {
    const c = Math.cos(th), s = Math.sin(th), t = 1 - c, [x, y, z] = a, m = M.ident();
    m[0] = t * x * x + c; m[4] = t * x * y - s * z; m[8] = t * x * z + s * y;
    m[1] = t * x * y + s * z; m[5] = t * y * y + c; m[9] = t * y * z - s * x;
    m[2] = t * x * z - s * y; m[6] = t * y * z + s * x; m[10] = t * z * z + c;
    return m;
  };
  // матрица → pos / rot(°, R = Rz·Ry·Rx) / scl
  const decompose = (m) => {
    const sx = Math.hypot(m[0], m[1], m[2]) || 1, sy = Math.hypot(m[4], m[5], m[6]) || 1, sz = Math.hypot(m[8], m[9], m[10]) || 1;
    const r = [m[0] / sx, m[1] / sx, m[2] / sx, 0, m[4] / sy, m[5] / sy, m[6] / sy, 0, m[8] / sz, m[9] / sz, m[10] / sz];
    const ry = Math.asin(MC.clamp(-r[2], -1, 1)); let rx, rz;
    if (Math.abs(Math.cos(ry)) > 1e-6) { rx = Math.atan2(r[6], r[10]); rz = Math.atan2(r[1], r[0]); }
    else { rz = 0; rx = Math.atan2(r[4] * Math.sign(-r[2]), r[5]); }
    const D = 180 / Math.PI, cl = (v) => clean(v);
    return { pos: [cl(m[12]), cl(m[13]), cl(m[14])], rot: [cl(rx * D), cl(ry * D), cl(rz * D)], scl: [cl(sx), cl(sy), cl(sz)] };
  };
  E._decompose = decompose;
  function groupPivot(tops) {
    const c = [0, 0, 0];
    tops.forEach((p) => { const w = R.worlds.get(p.id), q = p.bone ? M.pt(w.joint, [0, 0, 0]) : M.pt(w.box, [0, 0, 0]); for (let k = 0; k < 3; k++) c[k] += q[k] / tops.length; });
    return c;
  }
  function groupGizmo(tops, tool) {
    const O3 = groupPivot(tops), O = proj(O3); if (!O) return null;
    const prim = tops.find((p) => p.id === S.sel) || tops[0], pw = R.worlds.get(prim.id);
    const fr = S.space === 'local' && pw ? [0, 1, 2].map((i) => jcol(pw.joint, i)) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const wpp = R.worldPerPx(O3), items = [];
    if (tool === 'move' || tool === 'scale') {
      const L = (tool === 'move' ? 90 : 70) * wpp;
      for (let i = 0; i < 3; i++) {
        const a = fr[i], a1 = proj(V.add(O3, V.mul(a, L))); if (!a1) continue;
        const len = Math.hypot(a1[0] - O[0], a1[1] - O[1]), dir = len > 1 ? [(a1[0] - O[0]) / len, (a1[1] - O[1]) / len] : [0, -1];
        for (const s of [1, -1]) {
          const q = proj(V.add(O3, V.mul(a, s * L))); if (!q) continue;
          if (tool === 'move') { const q0 = proj(V.add(O3, V.mul(a, s * L * 0.22))); if (q0) items.push({ kind: 'seg', i, s, a, p0: q0, p1: q, dir, ppu: Math.max(len / L, 0.3) }); }
          else items.push({ kind: 'dot', i, s, a, p0: O, p1: q, dir: [s * dir[0], s * dir[1]], ppu: Math.max(len / L, 0.3), ref: L });
        }
      }
    } else {
      const Lr = 95 * wpp;
      for (let i = 0; i < 3; i++) {
        const [u, v] = ringBasis(fr[i]), pts = [];
        for (let k = 0; k < RING_N; k++) { const th = (k / RING_N) * Math.PI * 2; pts.push(proj(V.add(O3, V.mul(V.add(V.mul(u, Math.cos(th)), V.mul(v, Math.sin(th))), Lr)))); }
        items.push({ kind: 'ring', i, axis: fr[i], u, v, pts, Lr });
      }
    }
    return { p: prim, group: tops, w: pw, O, O3, items, tool };
  }
  function startGroupDrag(h, g, x, y) {
    const tops = g.group, anim = !!(S.animMode && MC.A.clip());
    const list = tops.map((p) => {
      const pose = E.curPose(p) || p, pj = p.parent && R.worlds.get(p.parent) ? R.worlds.get(p.parent).joint : M.ident();
      return { p, P0: M.inv(pj), W0: new Float32Array(R.worlds.get(p.id).joint), pos: pose.pos.slice(), rot: pose.rot.slice(), scl: pose.scl.slice(), size: p.size.slice(), off: p.off.slice(), useScl: anim || p.bone || MC.M.children(p.id).length > 0 };
    });
    E.drag = { type: 'gizmo', group: true, h, tool: g.tool, sx: x, sy: y, O3: g.O3, list, moved: false, rotAcc: 0, label: '' };
    if (g.tool === 'rotate') { E.drag.thPrev = ringAngle(h, g.O3, x, y); }
  }
  function updateGroupDrag(x, y) {
    const d = E.drag, h = d.h, dm = [x - d.sx, y - d.sy];
    if (d.tool === 'rotate') {
      const th = ringAngle(h, d.O3, x, y, d.thPrev);
      let dd = th - d.thPrev; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); d.rotAcc += dd; d.thPrev = th;
      const deg = MC.round((d.rotAcc * 180) / Math.PI, S.snapRot), Rm = M.mul(M.translate(d.O3[0], d.O3[1], d.O3[2]), M.mul(rotAxis(h.axis, (deg * Math.PI) / 180), M.translate(-d.O3[0], -d.O3[1], -d.O3[2])));
      d.list.forEach((o) => { const L = decompose(M.mul(o.P0, M.mul(Rm, o.W0))); E.setProp(o.p, 'pos', L.pos); E.setProp(o.p, 'rot', L.rot); });
      d.label = MC.fmt(deg) + '°';
    } else {
      const along = dm[0] * h.dir[0] + dm[1] * h.dir[1];
      if (d.tool === 'move') {
        const amt = MC.round(along / h.ppu, S.snapPos), D = V.mul(h.a, amt);
        d.list.forEach((o) => { const ld = M.dir(o.P0, D); E.setProp(o.p, 'pos', [clean(o.pos[0] + ld[0]), clean(o.pos[1] + ld[1]), clean(o.pos[2] + ld[2])]); });
        d.label = 'XYZ'[h.i] + ' ' + (amt >= 0 ? '+' : '') + MC.fmt(amt);
      } else {
        let f = 1 + (h.s * along) / h.ppu / h.ref * 0.9; f = Math.max(0.05, S.snapPos > 0 ? MC.round(f, 0.05) : f);
        const O = d.O3;
        d.list.forEach((o) => {
          const wp = [o.W0[12], o.W0[13], o.W0[14]], np = [O[0] + (wp[0] - O[0]) * f, O[1] + (wp[1] - O[1]) * f, O[2] + (wp[2] - O[2]) * f];
          const lp = M.pt(o.P0, np);
          E.setProp(o.p, 'pos', [clean(lp[0]), clean(lp[1]), clean(lp[2])]);
          if (o.useScl) E.setProp(o.p, 'scl', o.scl.map((q) => clean(q * f)));
          else { o.p.size = o.size.map((q) => Math.max(0.01, clean(q * f))); o.p.off = o.off.map((q) => clean(q * f)); }
        });
        d.label = '×' + MC.fmt(f);
      }
    }
    if (!d.moved && (Math.abs(dm[0]) > 2 || Math.abs(dm[1]) > 2)) d.moved = true;
    MC.emit('live');
  }

  // выбор рамкой
  E.boxSelect = (r, additive) => {
    const [x0, x1] = [Math.min(r.x0, r.x1), Math.max(r.x0, r.x1)], [y0, y1] = [Math.min(r.y0, r.y1), Math.max(r.y0, r.y1)];
    const ids = [];
    S.model.parts.forEach((p) => {
      if (!p.visible && !p.bone) return;
      const w = R.worlds.get(p.id); if (!w) return;
      const s = R.project(p.bone ? M.pt(w.joint, [0, 0, 0]) : M.pt(w.box, [0, 0, 0]));
      if (s[2] > 0.01 && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1) ids.push(p.id);
    });
    const next = additive ? MC.sels().concat(ids.filter((id) => !MC.sels().includes(id))) : ids;
    MC.selectMany(next);
    return ids.length;
  };

  function startGizmoDrag(h, g, x, y) {
    if (g.group) return startGroupDrag(h, g, x, y);
    const p = g.p, tool = g.tool, pose = E.curPose(p) || p;
    const animScale = S.animMode && MC.A.clip();
    const prop = tool === 'move' ? 'pos' : tool === 'rotate' ? 'rot' : p.bone || animScale ? 'scl' : 'size';
    const base = prop === 'size' ? p.size : pose[prop];
    let parentInv = M.ident();
    if (p.parent) { const pw = R.worlds.get(p.parent); if (pw) parentInv = M.inv(pw.joint); }
    const d = { type: 'gizmo', h, p, prop, tool, start: base.slice(), startOff: p.off.slice(), startPos: pose.pos.slice(), sx: x, sy: y, parentInv, moved: false, O3: g.O3, jscale: jscale(g.w.joint, h.i), rotAcc: 0 };
    if (tool === 'rotate') { d.th0 = ringAngle(h, g.O3, x, y); d.thPrev = d.th0; }
    E.drag = d;
  }
  function updateGizmoDrag(x, y) {
    if (E.drag.group) return updateGroupDrag(x, y);
    const d = E.drag, h = d.h, p = d.p, dm = [x - d.sx, y - d.sy];
    let label = '';
    if (d.tool === 'rotate') {
      const th = ringAngle(h, d.O3, x, y, d.thPrev);
      let dd = th - d.thPrev; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); d.rotAcc += dd; d.thPrev = th;
      const v = d.start.slice(); v[h.i] = clean(d.start[h.i] + MC.round((d.rotAcc * 180) / Math.PI, S.snapRot));
      E.setProp(p, 'rot', v); label = MC.fmt(v[h.i]) + '°';
    } else {
      const along = dm[0] * h.dir[0] + dm[1] * h.dir[1];
      if (d.tool === 'move') {
        const amt = MC.round(along / h.ppu, S.snapPos);
        const ld = M.dir(d.parentInv, V.mul(h.a, amt));
        E.setProp(p, 'pos', [clean(d.start[0] + ld[0]), clean(d.start[1] + ld[1]), clean(d.start[2] + ld[2])]);
        label = 'XYZ'[h.i] + ' ' + (amt >= 0 ? '+' : '') + MC.fmt(amt);
      } else if (d.prop === 'size') {
        // тянем сторону: противоположная грань остаётся на месте
        const step = S.snapPos > 0 ? S.snapPos : 0.01;
        const grow = (h.s * along) / h.ppu / d.jscale;
        const ns = Math.max(Math.min(step, 0.1), MC.round(d.start[h.i] + grow, S.snapPos));
        const dl = ns - d.start[h.i], sz = d.start.slice(); sz[h.i] = clean(ns);
        p.size = sz;
        const hasOff = d.startOff.some((q) => Math.abs(q) > 1e-6);
        if (hasOff) { const o = d.startOff.slice(); o[h.i] = clean(o[h.i] + (h.s * dl) / 2); p.off = o; }
        else {
          const R3 = M.rot(p.rot[0], p.rot[1], p.rot[2]), ax = [R3[h.i * 4], R3[h.i * 4 + 1], R3[h.i * 4 + 2]], k = ((h.s * dl) / 2) * (pose0(p).scl[h.i] || 1);
          E.setProp(p, 'pos', [clean(d.startPos[0] + ax[0] * k), clean(d.startPos[1] + ax[1] * k), clean(d.startPos[2] + ax[2] * k)]);
        }
        label = 'размер ' + MC.fmt(ns);
      } else {
        const v = d.start.slice(); v[h.i] = Math.max(0.01, clean(d.start[h.i] * (1 + (h.s * along) / h.ppu / Math.max(1, p.size[h.i] || 8))));
        E.setProp(p, 'scl', v); label = '×' + MC.fmt(v[h.i]);
      }
    }
    d.label = label;
    if (!d.moved && (Math.abs(dm[0]) > 2 || Math.abs(dm[1]) > 2)) d.moved = true;
    MC.emit('live');
  }
  const pose0 = (p) => E.curPose(p) || p;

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
    let T = MC.cam.target;
    if (MC.cam.fly) { const e = R.cameraEye(), y = MC.cam.yaw; T = [e[0] - Math.sin(y) * 30, 0, e[2] - Math.cos(y) * 30]; }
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
  E.del = () => { const tops = E.selTop(); if (!tops.length) return; tops.forEach((p) => MC.M.removePart(p.id)); MC.select(null); MC.commit(); };
  // «Группа»: часть (или несколько частей) оборачивается в новую кость
  E.group = () => {
    const tops = E.selTop(); if (!tops.length) return;
    if (tops.length === 1) {
      const p = tops[0], b = MC.M.addPart({ bone: true, parent: p.parent, pos: p.pos, rot: p.rot, scl: p.scl, name: 'Группа' });
      p.pos = [0, 0, 0]; p.rot = [0, 0, 0]; p.scl = [1, 1, 1]; p.parent = b.id;
      S.model.anims.forEach((a) => { if (a.tracks[p.id]) { a.tracks[b.id] = a.tracks[p.id]; delete a.tracks[p.id]; } });
      MC.select(b.id); MC.commit(); return;
    }
    const base = MC.A.base(), W = MC.worlds(base), O = groupPivot(tops), par = tops.every((p) => p.parent === tops[0].parent) ? tops[0].parent : null;
    const pj = par && W.get(par) ? W.get(par).joint : M.ident(), lp = M.pt(M.inv(pj), O);
    const b = MC.M.addPart({ bone: true, parent: par, pos: lp.map(clean), name: 'Группа' });
    const Bw = par && W.get(par) ? M.mul(W.get(par).joint, M.translate(lp[0], lp[1], lp[2])) : M.translate(O[0], O[1], O[2]), Bi = M.inv(Bw);
    tops.forEach((p) => { const L = decompose(M.mul(Bi, W.get(p.id).joint)); p.pos = L.pos; p.rot = L.rot; p.scl = L.scl; p.parent = b.id; });
    MC.select(b.id); MC.commit();
  };
  E.dup = () => { const tops = E.selTop(); if (!tops.length) return; const cs = tops.map((p) => MC.M.duplicate(p.id)).filter(Boolean); if (cs.length) { MC.selectMany(cs.map((c) => c.id)); MC.commit(); } };

  /* ---------- камера: взгляд, полёт, переключение режима ---------- */
  MC.camDir = () => { const c = MC.cam; return [Math.cos(c.pitch) * Math.sin(c.yaw), Math.sin(c.pitch), Math.cos(c.pitch) * Math.cos(c.yaw)]; }; // от цели к глазу
  MC.camLook = (dyaw, dpitch) => {
    const c = MC.cam, eye = R.cameraEye();
    c.yaw += dyaw; c.pitch = MC.clamp(c.pitch + dpitch, -1.55, 1.55);
    if (c.fly) { const d = MC.camDir(); c.target = [eye[0] - c.dist * d[0], eye[1] - c.dist * d[1], eye[2] - c.dist * d[2]]; }
  };
  // сдвиг камеры: right, up (мир), forward (по взгляду)
  MC.camMove = (r, u, f) => {
    const c = MC.cam, d = MC.camDir(), right = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    for (let i = 0; i < 3; i++) c.target[i] += right[i] * r + -d[i] * f + (i === 1 ? u : 0);
  };
  MC.setFly = (on) => {
    const c = MC.cam; if (!!c.fly === !!on) return;
    const eye = R.cameraEye(), d = MC.camDir();
    c.fly = !!on; c.dist = on ? 1 : 70;
    c.target = [eye[0] - c.dist * d[0], eye[1] - c.dist * d[1], eye[2] - c.dist * d[2]];
    try { localStorage.setItem('mcs.fly', on ? '1' : '0'); } catch (e) {}
  };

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
        if (mode === 'marquee') E.marquee = null;
        const [a, b] = [...ptrs.values()];
        pinch = { last: Math.hypot(a.x - b.x, a.y - b.y), d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist: MC.cam.dist };
        mode = 'pinch'; return;
      }
      if (ptrs.size > 2) return;
      tap = { x, y, t: performance.now(), moved: 0 };
      if (e.pointerType === 'mouse' && e.button === 2) { mode = 'pan'; return; }
      const g = gizmo();
      if (g) { const hit = hitGizmo(g, x, y); if (hit) { startGizmoDrag(hit, g, x, y); mode = 'gizmo'; return; } }
      if (S.tool === 'box' && !S.playMode) { mode = 'marquee'; E.marquee = { x0: x, y0: y, x1: x, y1: y }; return; }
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
      else if (mode === 'orbit') { if (S.camLock) return; const k = MC.cam.fly ? 0.0055 : 0.008, inv = S.invertLook ? -1 : 1; MC.camLook(-dx * k * inv, dy * k * inv); }
      else if (mode === 'marquee' && E.marquee) { E.marquee.x1 = x; E.marquee.y1 = y; }
      else if (mode === 'pan') { if (!S.camLock) panBy(dx, dy); }
      else if (mode === 'pinch' && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (S.camLock) { pinch.mx = mx; pinch.my = my; pinch.last = d; return; }
        if (!S.noZoom) { if (MC.cam.fly) MC.camMove(0, 0, (d - pinch.last) * 0.45 * (S.flySpeed || 1)); else MC.cam.dist = pinch.dist * (pinch.d / Math.max(d, 10)); }
        pinch.last = d;
        panBy(mx - pinch.mx, my - pinch.my); pinch.mx = mx; pinch.my = my;
      }
    });
    const up = (e) => {
      const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
      if (!p) return;
      if (mode === 'gizmo' && E.drag) { const moved = E.drag.moved; E.drag = null; if (moved) MC.commit(); }
      else if (mode === 'paint') endStroke();
      else if (mode === 'marquee' && E.marquee) {
        const m = E.marquee; E.marquee = null;
        if (Math.abs(m.x1 - m.x0) + Math.abs(m.y1 - m.y0) < 12) onTap(m.x0, m.y0);
        else { const n = E.boxSelect(m, S.boxAdd); if (!n) MC.ui.toast('В рамке ничего нет'); }
      }
      else if (mode === 'orbit' && tap && tap.moved < 10 && performance.now() - tap.t < 450) onTap(tap.x, tap.y);
      if (ptrs.size === 0) { mode = null; tap = null; } else if (ptrs.size === 1 && mode === 'pinch') mode = 'wait';
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (S.camLock || S.noZoom) return; if (MC.cam.fly) MC.camMove(0, 0, -e.deltaY * 0.12 * (S.flySpeed || 1)); else MC.cam.dist *= e.deltaY > 0 ? 1.1 : 0.9; }, { passive: false });

    function endStroke() { const c = E.stroke && E.stroke.changed; E.stroke = null; if (c) MC.commit(); }
    function panBy(dx, dy) {
      const c = MC.cam, k = c.fly ? 0.12 * (S.flySpeed || 1) : R.worldPerPx(c.target);
      const right = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
      const upv = [-Math.sin(c.pitch) * Math.sin(c.yaw), Math.cos(c.pitch), -Math.sin(c.pitch) * Math.cos(c.yaw)];
      for (let i = 0; i < 3; i++) c.target[i] += (-right[i] * dx + upv[i] * dy) * k;
    }
    function onTap(x, y) {
      const bone = E.pickBone(x, y);
      const hit = bone ? null : E.pick(x, y);
      const id = bone ? bone.id : hit ? hit.part.id : null;
      if (S.playMode) { if (id) MC.Script.click(id); return; }
      if (S.tool === 'box') { if (!id) { if (!S.boxAdd) MC.select(null); } else if (S.boxAdd) MC.toggleSel(id); else MC.select(id); return; }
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
