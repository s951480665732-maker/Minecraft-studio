/* Minecraft Studio — модель, анимация, история */
(function () {
  'use strict';
  const MC = window.MC;
  const { mat: M } = MC;

  /* грани: порядок в атласе текстуры (6 × 16px в ряд) */
  MC.FACES = [
    { name: 'east',  n: [1, 0, 0],  u: [0, 0, -1], v: [0, -1, 0] },
    { name: 'west',  n: [-1, 0, 0], u: [0, 0, 1],  v: [0, -1, 0] },
    { name: 'up',    n: [0, 1, 0],  u: [1, 0, 0],  v: [0, 0, 1] },
    { name: 'down',  n: [0, -1, 0], u: [1, 0, 0],  v: [0, 0, -1] },
    { name: 'south', n: [0, 0, 1],  u: [1, 0, 0],  v: [0, -1, 0] },
    { name: 'north', n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0] },
  ];
  MC.FACE_RU = { east: 'восток (+X)', west: 'запад (−X)', up: 'верх', down: 'низ', south: 'перед (+Z)', north: 'зад (−Z)' };

  MC.S = {
    model: null, sel: null, tool: 'select',
    animMode: false, animId: null, time: 0, animPlaying: false,
    playMode: false, space: 'local', multi: [], boxAdd: false, flySpeed: 1, invertLook: false, snapPos: 1, snapRot: 15, showGrid: true,
    paint: { color: '#d94a3a', tool: 'pencil', size: 1 },
    dirty: false,
  };
  const S = MC.S;
  MC.texVer = 1;
  MC.touchTex = (p) => { p.tv = ++MC.texVer; };

  /* ---------- текстуры (атлас: 6 граней в ряд, каждая res×res; res = 4..256) ---------- */
  MC.RES = [4, 8, 16, 32, 64, 128, 256];
  // повернуть каждую грань атласа на 90°·q по часовой (q=-1 — против)
  MC.rotateTex = (tex, q) => {
    const r = MC.resOf(tex), out = new Uint8ClampedArray(tex.length); q = ((q % 4) + 4) % 4;
    for (let f = 0; f < 6; f++) for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) {
      let sx = x, sy = y;
      for (let k = 0; k < q; k++) { const t = sx; sx = sy; sy = r - 1 - t; } // обратное отображение для поворота по часовой
      const si = (sy * 6 * r + f * r + sx) * 4, di = (y * 6 * r + f * r + x) * 4;
      out[di] = tex[si]; out[di + 1] = tex[si + 1]; out[di + 2] = tex[si + 2]; out[di + 3] = tex[si + 3];
    }
    return out;
  };
  MC.flipTex = (tex, horiz) => {
    const r = MC.resOf(tex), out = new Uint8ClampedArray(tex.length);
    for (let f = 0; f < 6; f++) for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) {
      const sx = horiz ? r - 1 - x : x, sy = horiz ? y : r - 1 - y, si = (sy * 6 * r + f * r + sx) * 4, di = (y * 6 * r + f * r + x) * 4;
      out[di] = tex[si]; out[di + 1] = tex[si + 1]; out[di + 2] = tex[si + 2]; out[di + 3] = tex[si + 3];
    }
    return out;
  };
  MC.makeTex = (color, res) => {
    res = res || 16;
    const t = new Uint8ClampedArray(6 * res * res * 4);
    const [r, g, b] = MC.hex2rgb(color);
    for (let i = 0; i < t.length; i += 4) { t[i] = r; t[i + 1] = g; t[i + 2] = b; t[i + 3] = 255; }
    return t;
  };
  MC.setPx = (tex, face, x, y, rgba) => {
    const r = MC.resOf(tex);
    if (x < 0 || y < 0 || x >= r || y >= r) return;
    const i = (y * 6 * r + face * r + x) * 4;
    tex[i] = rgba[0]; tex[i + 1] = rgba[1]; tex[i + 2] = rgba[2]; tex[i + 3] = rgba[3] == null ? 255 : rgba[3];
  };
  MC.getPx = (tex, face, x, y) => { const r = MC.resOf(tex); const i = (y * 6 * r + face * r + x) * 4; return [tex[i], tex[i + 1], tex[i + 2], tex[i + 3]]; };
  MC.fillFace = (tex, face, rgba) => { const r = MC.resOf(tex); for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) MC.setPx(tex, face, x, y, rgba); };
  // сетка 16×16 «логических» пикселей (для ИИ): блок из res/16 пикселей
  MC.setPx16 = (tex, face, x, y, rgba) => {
    const r = MC.resOf(tex);
    if (r === 16) return MC.setPx(tex, face, x, y, rgba);
    if (r < 16) return MC.setPx(tex, face, Math.floor((x * r) / 16), Math.floor((y * r) / 16), rgba);
    const k = r / 16;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) MC.setPx(tex, face, x * k + dx, y * k + dy, rgba);
  };
  // изменить разрешение (ближайший сосед)
  MC.resample = (tex, nr) => {
    const r = MC.resOf(tex); if (r === nr) return tex;
    const out = new Uint8ClampedArray(6 * nr * nr * 4);
    for (let f = 0; f < 6; f++) for (let y = 0; y < nr; y++) for (let x = 0; x < nr; x++) {
      const sx = Math.min(r - 1, Math.floor(((x + 0.5) * r) / nr)), sy = Math.min(r - 1, Math.floor(((y + 0.5) * r) / nr));
      const si = (sy * 6 * r + f * r + sx) * 4, di = (y * 6 * nr + f * nr + x) * 4;
      out[di] = tex[si]; out[di + 1] = tex[si + 1]; out[di + 2] = tex[si + 2]; out[di + 3] = tex[si + 3];
    }
    return out;
  };
  // нарисовать прямоугольник src{w,h,data} на грань (масштабирование ближайшим соседом)
  MC.drawToFace = (tex, face, src, sx, sy, sw, sh, flipX, flipY) => {
    const r = MC.resOf(tex);
    sx = sx || 0; sy = sy || 0; sw = sw || src.w; sh = sh || src.h;
    for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) {
      let u = Math.floor(((x + 0.5) * sw) / r), v = Math.floor(((y + 0.5) * sh) / r);
      if (flipX) u = sw - 1 - u; if (flipY) v = sh - 1 - v;
      const X = MC.clamp(sx + u, 0, src.w - 1), Y = MC.clamp(sy + v, 0, src.h - 1), i = (Y * src.w + X) * 4;
      MC.setPx(tex, face, x, y, [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]]);
    }
  };
  // грань → {w,h,data}
  MC.faceImg = (tex, face) => {
    const r = MC.resOf(tex), d = new Uint8ClampedArray(r * r * 4);
    for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) { const c = MC.getPx(tex, face, x, y); d.set(c, (y * r + x) * 4); }
    return { w: r, h: r, data: d };
  };
  // вся развёртка → {w,h,data}
  MC.atlasImg = (tex) => { const r = MC.resOf(tex); return { w: 6 * r, h: r, data: new Uint8ClampedArray(tex) }; };

  // сетка цилиндра (диска): единичный, диаметр 1, высота 1; вершины [x,y,z, nx,ny,nz, u,v], u,v в долях грани
  MC.CYL_SEG = 32;
  MC.cylMesh = () => {
    const N = MC.CYL_SEG, out = [], E = 0.002;
    const U = (fi, s) => (fi + E + s * (1 - 2 * E)) / 6, Vv = (t) => E + t * (1 - 2 * E);
    const v = (x, y, z, nx, ny, nz, u, t) => out.push(x, y, z, nx, ny, nz, u, t);
    for (let k = 0; k < N; k++) {
      const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2;
      const x0 = Math.cos(a0) * 0.5, z0 = Math.sin(a0) * 0.5, x1 = Math.cos(a1) * 0.5, z1 = Math.sin(a1) * 0.5;
      // верх (грань up: s = x+.5, t = z+.5)
      v(0, 0.5, 0, 0, 1, 0, U(2, 0.5), Vv(0.5)); v(x0, 0.5, z0, 0, 1, 0, U(2, x0 + 0.5), Vv(z0 + 0.5)); v(x1, 0.5, z1, 0, 1, 0, U(2, x1 + 0.5), Vv(z1 + 0.5));
      // низ (грань down: s = x+.5, t = -z+.5)
      v(0, -0.5, 0, 0, -1, 0, U(3, 0.5), Vv(0.5)); v(x0, -0.5, z0, 0, -1, 0, U(3, x0 + 0.5), Vv(0.5 - z0)); v(x1, -0.5, z1, 0, -1, 0, U(3, x1 + 0.5), Vv(0.5 - z1));
      // бок: полоса грани south
      const s0 = k / N, s1 = (k + 1) / N, n0 = [Math.cos(a0), 0, Math.sin(a0)], n1 = [Math.cos(a1), 0, Math.sin(a1)];
      v(x0, 0.5, z0, ...n0, U(4, s0), Vv(0)); v(x0, -0.5, z0, ...n0, U(4, s0), Vv(1)); v(x1, -0.5, z1, ...n1, U(4, s1), Vv(1));
      v(x0, 0.5, z0, ...n0, U(4, s0), Vv(0)); v(x1, -0.5, z1, ...n1, U(4, s1), Vv(1)); v(x1, 0.5, z1, ...n1, U(4, s1), Vv(0));
    }
    return new Float32Array(out);
  };

  /* ---------- модель ---------- */
  const Mo = (MC.M = {});
  Mo.newModel = (name) => ({ id: MC.uid(), name: name || 'Новая модель', parts: [], anims: [], scripts: [], poses: [] });
  Mo.part = (id) => S.model.parts.find((p) => p.id === id) || null;
  Mo.byName = (n) => S.model.parts.find((p) => p.name === n) || null;
  Mo.find = (k) => (k == null ? null : Mo.part(k) || Mo.byName(k));
  Mo.children = (id) => S.model.parts.filter((p) => p.parent === id);
  Mo.descendants = (id) => { const out = []; const rec = (i) => Mo.children(i).forEach((c) => { out.push(c); rec(c.id); }); rec(id); return out; };
  Mo.isDesc = (id, anc) => { let p = Mo.part(id); let n = 0; while (p && n++ < 999) { if (p.parent === anc) return true; p = Mo.part(p.parent); } return false; };
  Mo.uniqueName = (base, skipId) => {
    let n = base, i = 2;
    while (S.model.parts.some((p) => p.name === n && p.id !== skipId)) n = base + ' ' + i++;
    return n;
  };
  Mo.addPart = (o = {}) => {
    const bone = !!o.bone;
    const p = {
      id: o.id || MC.uid(), name: Mo.uniqueName(o.name || (bone ? 'Кость' : 'Куб')),
      parent: o.parent == null ? null : o.parent, bone,
      pos: (o.pos || [0, bone ? 0 : 4, 0]).slice(), rot: (o.rot || [0, 0, 0]).slice(),
      scl: (o.scl || [1, 1, 1]).slice(), size: (o.size || [8, 8, 8]).slice(), off: (o.off || [0, 0, 0]).slice(),
      color: o.color || '#8b8b8b', visible: o.visible !== false, tex: null, tv: 0,
      shape: o.shape === 'cyl' ? 'cyl' : 'box',
    };
    if (o.skin) p.skin = o.skin;
    if (!bone) p.tex = o.tex || MC.makeTex(p.color, o.res || 16);
    MC.touchTex(p);
    S.model.parts.push(p);
    return p;
  };
  Mo.removePart = (id) => {
    const ids = new Set([id, ...Mo.descendants(id).map((p) => p.id)]);
    S.model.parts = S.model.parts.filter((p) => !ids.has(p.id));
    S.model.anims.forEach((a) => ids.forEach((i) => delete a.tracks[i]));
    if (ids.has(S.sel)) S.sel = null;
  };
  Mo.duplicate = (id) => {
    const src = Mo.part(id); if (!src) return null;
    const map = {}; let root = null;
    const rec = (p, parent) => {
      const c = JSON.parse(JSON.stringify({ ...p, tex: null }));
      c.id = MC.uid(); c.parent = parent; c.name = Mo.uniqueName(p.name + ' копия');
      c.tex = p.tex ? new Uint8ClampedArray(p.tex) : null; MC.touchTex(c);
      S.model.parts.push(c); map[p.id] = c.id;
      Mo.children(p.id).filter((k) => !(k.id in map)).forEach((k) => rec(k, c.id));
      return c;
    };
    root = rec(src, src.parent);
    root.pos[0] += src.bone ? 4 : Math.max(2, src.size[0]);
    S.model.anims.forEach((a) => { for (const o in map) if (a.tracks[o]) a.tracks[map[o]] = JSON.parse(JSON.stringify(a.tracks[o])); });
    return root;
  };
  // порядок обхода дерева (родитель → дети)
  Mo.ordered = () => {
    const out = [], depth = {};
    const rec = (parent, d) => S.model.parts.filter((p) => p.parent === parent).forEach((p) => { depth[p.id] = d; out.push(p); rec(p.id, d + 1); });
    rec(null, 0);
    S.model.parts.forEach((p) => { if (!out.includes(p)) { depth[p.id] = 0; out.push(p); } });
    return { list: out, depth };
  };
  Mo.setParent = (id, parentId) => {
    const p = Mo.part(id); if (!p) return false;
    if (parentId === id || (parentId && Mo.isDesc(parentId, id))) return false;
    p.parent = parentId || null; return true;
  };

  /* ---------- позы и мировые матрицы ---------- */
  MC.A = {};
  MC.A.base = (model) => {
    const m = new Map();
    (model || S.model).parts.forEach((p) => m.set(p.id, { pos: p.pos, rot: p.rot, scl: p.scl, visible: p.visible }));
    return m;
  };
  MC.A.sample = (keys, t) => {
    if (!keys || !keys.length) return null;
    if (t <= keys[0].t) return keys[0].v;
    const last = keys[keys.length - 1];
    if (t >= last.t) return last.v;
    let i = 0; while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
    const a = keys[i], b = keys[i + 1];
    let f = (t - a.t) / (b.t - a.t);
    if (a.i === 'step') return a.v;
    if (a.i === 'smooth') f = f * f * (3 - 2 * f);
    return [a.v[0] + (b.v[0] - a.v[0]) * f, a.v[1] + (b.v[1] - a.v[1]) * f, a.v[2] + (b.v[2] - a.v[2]) * f];
  };
  // применить клип на карту поз (меняет только анимированные свойства)
  MC.A.apply = (poses, clip, t, writeable) => {
    if (!clip) return;
    for (const id in clip.tracks) {
      const po = poses.get(id); if (!po) continue;
      for (const prop of ['pos', 'rot', 'scl']) {
        const v = MC.A.sample(clip.tracks[id][prop], t);
        if (!v) continue;
        if (writeable) { po[prop][0] = v[0]; po[prop][1] = v[1]; po[prop][2] = v[2]; } else po[prop] = v.slice();
      }
    }
  };
  MC.A.pose = (model, clip, t) => { const p = MC.A.base(model); MC.A.apply(p, clip, t, false); return p; };
  MC.A.clip = (id) => S.model.anims.find((a) => a.id === (id || S.animId)) || null;
  MC.A.newClip = (name) => ({ id: MC.uid(), name: name || 'анимация', length: 1, loop: true, tracks: {} });
  MC.A.setKey = (clip, partId, prop, t, v, interp) => {
    t = Math.round(t * 100) / 100;
    const tr = (clip.tracks[partId] = clip.tracks[partId] || {});
    const keys = (tr[prop] = tr[prop] || []);
    const ex = keys.find((k) => Math.abs(k.t - t) < 0.005);
    if (ex) { ex.v = v.slice(); if (interp) ex.i = interp; }
    else { keys.push({ t, v: v.slice(), i: interp || 'linear' }); keys.sort((a, b) => a.t - b.t); }
  };
  MC.A.delKey = (clip, partId, prop, t) => {
    const tr = clip.tracks[partId]; if (!tr || !tr[prop]) return false;
    const n = tr[prop].length;
    tr[prop] = tr[prop].filter((k) => Math.abs(k.t - t) > 0.03);
    if (!tr[prop].length) delete tr[prop];
    if (!Object.keys(tr).length) delete clip.tracks[partId];
    return n !== (tr[prop] ? tr[prop].length : 0);
  };

  // joint = матрица узла, box = матрица кубика (единичный куб [-.5,.5])
  MC.worlds = (poses) => {
    const out = new Map();
    const get = (p, depth) => {
      if (out.has(p.id)) return out.get(p.id);
      let par = null;
      if (p.parent && depth < 64) { const pp = Mo.part(p.parent); if (pp) par = get(pp, depth + 1); }
      const po = poses.get(p.id) || { pos: p.pos, rot: p.rot, scl: p.scl };
      let local = M.mul(M.translate(po.pos[0], po.pos[1], po.pos[2]), M.mul(M.rot(po.rot[0], po.rot[1], po.rot[2]), M.scale(po.scl[0], po.scl[1], po.scl[2])));
      const joint = par ? M.mul(par.joint, local) : local;
      const box = M.mul(joint, M.mul(M.translate(p.off[0], p.off[1], p.off[2]), M.scale(p.size[0] || 0.001, p.size[1] || 0.001, p.size[2] || 0.001)));
      const r = { joint, box };
      out.set(p.id, r);
      return r;
    };
    S.model.parts.forEach((p) => get(p, 0));
    return out;
  };

  /* ---------- (де)сериализация ---------- */
  MC.serialize = (model) => ({
    format: 'mcstudio', version: 1, id: model.id, name: model.name,
    parts: model.parts.map((p) => ({
      id: p.id, name: p.name, parent: p.parent, bone: p.bone, pos: p.pos, rot: p.rot, scl: p.scl, size: p.size, off: p.off,
      color: p.color, visible: p.visible, shape: p.shape, skin: p.skin, tex: p.tex ? MC.encTex(p.tex) : null,
    })),
    anims: JSON.parse(JSON.stringify(model.anims)),
    scripts: JSON.parse(JSON.stringify(model.scripts)),
    poses: JSON.parse(JSON.stringify(model.poses || [])),
  });
  MC.deserialize = (o) => {
    const m = Mo.newModel(o.name);
    if (o.id) m.id = o.id;
    (o.parts || []).forEach((q) => {
      const p = {
        id: q.id || MC.uid(), name: q.name || 'Часть', parent: q.parent || null, bone: !!q.bone,
        pos: q.pos || [0, 0, 0], rot: q.rot || [0, 0, 0], scl: q.scl || [1, 1, 1], size: q.size || [8, 8, 8], off: q.off || [0, 0, 0],
        color: q.color || '#8b8b8b', visible: q.visible !== false, tex: null, tv: 0, shape: q.shape === 'cyl' ? 'cyl' : 'box',
      };
      if (q.skin) p.skin = q.skin;
      if (!p.bone) p.tex = q.tex ? MC.decTex(q.tex) : MC.makeTex(p.color);
      MC.touchTex(p);
      m.parts.push(p);
    });
    m.anims = (o.anims || []).map((a) => ({ id: a.id || MC.uid(), name: a.name, length: a.length || 1, loop: a.loop !== false, tracks: a.tracks || {} }));
    m.scripts = (o.scripts || []).map((s) => ({ id: s.id || MC.uid(), name: s.name, code: s.code || '' }));
    m.poses = (o.poses || []).map((q) => ({ id: q.id || MC.uid(), name: q.name, data: q.data || {} }));
    return m;
  };

  /* ---------- история (undo/redo) ---------- */
  const H = (MC.H = { stack: [], idx: -1 });
  const snap = () => structuredClone({ parts: S.model.parts, anims: S.model.anims, scripts: S.model.scripts, poses: S.model.poses, name: S.model.name, sel: S.sel, animId: S.animId });
  const restore = (s) => {
    const c = structuredClone(s);
    S.model.parts = c.parts; S.model.anims = c.anims; S.model.scripts = c.scripts; S.model.poses = c.poses || []; S.model.name = c.name;
    S.model.parts.forEach(MC.touchTex);
    S.sel = Mo.part(S.sel) ? S.sel : Mo.part(c.sel) ? c.sel : null;
    S.animId = MC.A.clip(c.animId) ? c.animId : (S.model.anims[0] || {}).id || null;
  };
  H.reset = () => { H.stack = [snap()]; H.idx = 0; };
  H.push = () => { H.stack.length = H.idx + 1; H.stack.push(snap()); if (H.stack.length > 60) H.stack.shift(); H.idx = H.stack.length - 1; };
  H.undo = () => { if (H.idx > 0) { H.idx--; restore(H.stack[H.idx]); MC.touch(); MC.emit('structure'); } };
  H.redo = () => { if (H.idx < H.stack.length - 1) { H.idx++; restore(H.stack[H.idx]); MC.touch(); MC.emit('structure'); } };

  // commit — зафиксировать изменение (история + автосохранение + перерисовка панелей)
  MC.commit = () => { H.push(); MC.touch(); MC.emit('structure'); };
  MC.touch = () => { S.dirty = true; MC.emit('change'); };
  // выбор: S.sel — главная часть, S.multi — весь список выбранных (рамка / несколько касаний)
  MC.sels = () => {
    if (!S.sel) return [];
    const ids = (S.multi || []).filter((id) => Mo.part(id));
    return ids.includes(S.sel) ? ids : [S.sel];
  };
  MC.select = (id) => { S.sel = id || null; S.multi = id ? [id] : []; MC.emit('select'); };
  MC.selectMany = (ids) => { ids = ids.filter((id) => Mo.part(id)); S.multi = ids; S.sel = ids.length ? ids[ids.length - 1] : null; MC.emit('select'); };
  MC.toggleSel = (id) => {
    const ids = MC.sels();
    if (ids.includes(id)) MC.selectMany(ids.filter((q) => q !== id)); else MC.selectMany(ids.concat(id));
  };
})();
