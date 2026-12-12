/* Minecraft Studio — хранилище, импорт/экспорт, шаблоны */
(function () {
  'use strict';
  const MC = window.MC, S = MC.S, Mo = MC.M, { mat: M } = MC;
  const IO = (MC.IO = {});

  /* ---------- хранилище (IndexedDB, запасной вариант — память) ---------- */
  const DB = (IO.DB = { db: null, mem: {} });
  DB.open = () => new Promise((res) => {
    try {
      const r = indexedDB.open('mcstudio', 1);
      r.onupgradeneeded = () => { ['models', 'tex', 'meta'].forEach((n) => { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }); };
      r.onsuccess = () => { DB.db = r.result; res(); };
      r.onerror = () => res(); r.onblocked = () => res();
    } catch (e) { res(); }
  });
  const req = (store, mode, fn) => new Promise((res) => {
    if (!DB.db) return res(fn(null, true));
    try { const tx = DB.db.transaction(store, mode), q = fn(tx.objectStore(store)); tx.oncomplete = () => res(q && 'result' in q ? q.result : undefined); tx.onerror = tx.onabort = () => res(undefined); }
    catch (e) { res(undefined); }
  });
  DB.get = (s, k) => req(s, 'readonly', (o, mem) => (mem ? DB.mem[s + '/' + k] : o.get(k)));
  DB.put = (s, k, v) => req(s, 'readwrite', (o, mem) => { if (mem) { DB.mem[s + '/' + k] = v; return null; } return o.put(v, k); });
  DB.del = (s, k) => req(s, 'readwrite', (o, mem) => { if (mem) { delete DB.mem[s + '/' + k]; return null; } return o.delete(k); });

  const Store = (IO.Store = { list: [] });
  Store.init = async () => { await DB.open(); Store.list = (await DB.get('meta', 'index')) || []; };
  Store.index = () => Store.list;
  Store.save = async (model, thumb) => {
    const old = Store.list.find((i) => i.id === model.id);
    const entry = { id: model.id, name: model.name, updated: Date.now(), parts: model.parts.length, thumb: thumb || (old && old.thumb) || '' };
    Store.list = [entry, ...Store.list.filter((i) => i.id !== model.id)];
    await DB.put('models', model.id, MC.serialize(model));
    await DB.put('meta', 'index', Store.list);
    await DB.put('meta', 'current', model.id);
    return true;
  };
  Store.load = async (id) => { const o = await DB.get('models', id); return o ? MC.deserialize(o) : null; };
  Store.remove = async (id) => { Store.list = Store.list.filter((i) => i.id !== id); await DB.del('models', id); await DB.put('meta', 'index', Store.list); };
  Store.current = () => DB.get('meta', 'current');
  let saveTimer = null;
  IO.saveNow = async () => {
    clearTimeout(saveTimer);
    let thumb = ''; try { thumb = MC.R.snapshot(96, 96).toDataURL('image/jpeg', 0.7); } catch (e) {}
    try { if (await Store.save(S.model, thumb)) S.dirty = false; } catch (e) { MC.ui && MC.ui.toast('Не удалось сохранить: ' + e.message); }
  };
  IO.autosave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(IO.saveNow, 900); };

  /* ---------- открыть / создать ---------- */
  IO.frame = () => {
    const w = MC.worlds(MC.A.base());
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], any = false;
    S.model.parts.forEach((p) => {
      if (p.bone) return; const b = w.get(p.id).box; any = true;
      for (let i = 0; i < 8; i++) { const c = M.pt(b, [(i & 1) - 0.5, ((i >> 1) & 1) - 0.5, ((i >> 2) & 1) - 0.5]); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], c[k]); mx[k] = Math.max(mx[k], c[k]); } }
    });
    if (!any) { MC.cam.target = [0, 8, 0]; MC.cam.dist = 70; return; }
    MC.cam.target = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
    MC.cam.dist = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) * 1.9 + 24;
  };
  IO.setModel = (m, opts = {}) => {
    if (MC.Script.rt) MC.Script.stop();
    S.model = m; S.sel = null; S.time = 0; S.animPlaying = false;
    S.animId = (m.anims[0] || {}).id || null;
    MC.H.reset(); IO.frame();
    MC.emit('structure'); MC.emit('select');
    if (!opts.noSave) IO.saveNow();
  };
  IO.newModel = (tpl) => {
    let m;
    if (tpl && IO.templates[tpl]) m = IO.templates[tpl]();
    else { m = Mo.newModel('Новая модель'); S.model = m; Mo.addPart({ name: 'Куб', pos: [0, 4, 0], color: '#8b8b8b' }); }
    IO.setModel(m);
    if (!tpl) { const p = m.parts[0]; MC.Edit.noise(p.id, 0.06); MC.select(p.id); MC.H.reset(); }
  };
  IO.open = async (id) => { const m = await Store.load(id); if (m) IO.setModel(m, { noSave: true }); else MC.ui.toast('Не удалось открыть модель'); };

  /* ---------- шаблоны ---------- */
  const T = (IO.templates = {});
  const px = (p, face, x, y, w, h, color) => { const c = [...MC.hex2rgb(color), 255]; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) MC.setPx(p.tex, face, x + i, y + j, c); MC.touchTex(p); };
  T['Человек'] = () => {
    const m = Mo.newModel('Человек'); S.model = m;
    const skin = '#c58c5f', shirt = '#2fa3b5', pants = '#3a3fa5', hair = '#4a2f1a';
    const add = (o) => { const p = Mo.addPart(o); MC.Edit.noise(p.id, 0.05); return p; };
    add({ name: 'Тело', pos: [0, 18, 0], size: [8, 12, 4], color: shirt });
    const head = add({ name: 'Голова', pos: [0, 24, 0], off: [0, 4, 0], size: [8, 8, 8], color: skin });
    add({ name: 'Рука Л', pos: [6, 22, 0], off: [0, -4, 0], size: [4, 12, 4], color: skin });
    add({ name: 'Рука П', pos: [-6, 22, 0], off: [0, -4, 0], size: [4, 12, 4], color: skin });
    add({ name: 'Нога Л', pos: [2, 12, 0], off: [0, -6, 0], size: [4, 12, 4], color: pants });
    add({ name: 'Нога П', pos: [-2, 12, 0], off: [0, -6, 0], size: [4, 12, 4], color: pants });
    px(head, 2, 0, 0, 16, 16, hair); px(head, 5, 0, 0, 16, 16, hair);
    [0, 1, 4].forEach((f) => px(head, f, 0, 0, 16, 5, hair));
    px(head, 4, 2, 6, 4, 2, '#ffffff'); px(head, 4, 10, 6, 4, 2, '#ffffff'); px(head, 4, 4, 6, 2, 2, '#3b4fd8'); px(head, 4, 10, 6, 2, 2, '#3b4fd8');
    px(head, 4, 6, 11, 4, 2, '#7b4a2a');
    const clip = (name, len, loop, keys) => {
      const c = MC.A.newClip(name); c.length = len; c.loop = loop;
      keys.forEach(([part, prop, t, v]) => MC.A.setKey(c, Mo.byName(part).id, prop, t, v, 'smooth'));
      m.anims.push(c);
    };
    const sw = (part, a) => { clip.__ = 0; return [[part, 'rot', 0, [a, 0, 0]], [part, 'rot', 0.5, [-a, 0, 0]], [part, 'rot', 1, [a, 0, 0]]]; };
    const walk = MC.A.newClip('walk'); walk.length = 1; walk.loop = true;
    [['Нога Л', 32], ['Нога П', -32], ['Рука Л', -32], ['Рука П', 32]].forEach(([n, a]) => {
      const id = Mo.byName(n).id;
      MC.A.setKey(walk, id, 'rot', 0, [a, 0, 0], 'smooth'); MC.A.setKey(walk, id, 'rot', 0.5, [-a, 0, 0], 'smooth'); MC.A.setKey(walk, id, 'rot', 1, [a, 0, 0], 'smooth');
    });
    m.anims.push(walk);
    const idle = MC.A.newClip('idle'); idle.length = 2; idle.loop = true;
    [['Рука Л', 4], ['Рука П', -4]].forEach(([n, a]) => {
      const id = Mo.byName(n).id;
      MC.A.setKey(idle, id, 'rot', 0, [0, 0, a], 'smooth'); MC.A.setKey(idle, id, 'rot', 1, [0, 0, -a], 'smooth'); MC.A.setKey(idle, id, 'rot', 2, [0, 0, a], 'smooth');
    });
    m.anims.push(idle);
    MC.Assets.tagPlayer(m);
    m.scripts.push({ id: MC.uid(), name: 'Демо', code: "// Нажмите ▶ Игра, затем коснитесь тела\nplay('idle');\nonClick('Тело', () => { play('walk', { loop: false }); beep(520); });\nonClick('Голова', () => { beep(880); });\n" });
    return m;
  };
  T['Крипер'] = () => {
    const m = Mo.newModel('Крипер'); S.model = m;
    const green = '#46a846';
    const add = (o) => { const p = Mo.addPart({ color: green, ...o }); MC.Edit.noise(p.id, 0.18); return p; };
    add({ name: 'Тело', pos: [0, 12, 0], size: [8, 12, 4] });
    const head = add({ name: 'Голова', pos: [0, 18, 0], off: [0, 4, 0], size: [8, 8, 8] });
    [[2, 4], [-2, 4]].forEach(([x, z], i) => add({ name: 'Нога ' + (i ? 'П' : 'Л') + ' пер', pos: [x, 6, 6 - 8 + 4 + 0], off: [0, -3, 0], size: [4, 6, 4] }));
    [[2, -4], [-2, -4]].forEach(([x, z], i) => add({ name: 'Нога ' + (i ? 'П' : 'Л') + ' зад', pos: [x, 6, -4], off: [0, -3, 0], size: [4, 6, 4] }));
    Mo.byName('Нога Л пер').pos = [2, 6, 4]; Mo.byName('Нога П пер').pos = [-2, 6, 4];
    px(head, 4, 2, 6, 4, 4, '#101010'); px(head, 4, 10, 6, 4, 4, '#101010'); px(head, 4, 6, 10, 4, 6, '#101010'); px(head, 4, 4, 12, 2, 4, '#101010'); px(head, 4, 10, 12, 2, 4, '#101010');
    const walk = MC.A.newClip('walk'); walk.length = 1;
    [['Нога Л пер', 30], ['Нога П зад', 30], ['Нога П пер', -30], ['Нога Л зад', -30]].forEach(([n, a]) => {
      const id = Mo.byName(n).id;
      MC.A.setKey(walk, id, 'rot', 0, [a, 0, 0], 'smooth'); MC.A.setKey(walk, id, 'rot', 0.5, [-a, 0, 0], 'smooth'); MC.A.setKey(walk, id, 'rot', 1, [a, 0, 0], 'smooth');
    });
    m.anims.push(walk);
    return m;
  };
  T['Блок 16×16×16'] = () => {
    const m = Mo.newModel('Блок'); S.model = m;
    const p = Mo.addPart({ name: 'Блок', pos: [0, 8, 0], size: [16, 16, 16], color: '#7a7a7a' }); MC.Edit.noise(p.id, 0.12);
    return m;
  };

  /* ---------- сохранение файлов (браузер и Android/Capacitor) ---------- */
  const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  IO.saveFile = async (name, blob) => {
    const cap = window.Capacitor, pl = cap && cap.Plugins;
    if (cap && cap.isNativePlatform && cap.isNativePlatform() && pl && pl.Filesystem && pl.Share) {
      try {
        const r = await pl.Filesystem.writeFile({ path: name, data: await b64(blob), directory: 'CACHE' });
        await pl.Share.share({ title: name, url: r.uri, dialogTitle: 'Сохранить / отправить файл' });
        return;
      } catch (e) { if (String(e).includes('cancel')) return; console.warn(e); }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    MC.ui && MC.ui.toast('Файл сохранён: ' + name);
  };
  const safe = (s) => (s || 'model').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '_') || 'model';
  const canvasBlob = (c) => new Promise((r) => c.toBlob(r, 'image/png'));

  IO.exportJSON = () => IO.saveFile(safe(S.model.name) + '.mcstudio.json', new Blob([JSON.stringify(MC.serialize(S.model))], { type: 'application/json' }));
  IO.exportPNG = async () => { MC.R.render({ poses: MC.Script.rt ? MC.Script.rt.poses : MC.A.base(), hideHelpers: true }); await IO.saveFile(safe(S.model.name) + '.png', await canvasBlob(MC.R.snapshot(MC.R.canvasW || 1024, 768, true))); };

  // общий атлас для экспорта: строка на каждую часть, все приведены к одному разрешению R
  function atlasOf(parts) {
    const R = Math.max(16, ...parts.map((p) => MC.resOf(p.tex)));
    const c = document.createElement('canvas'); c.width = 6 * R; c.height = R * Math.max(1, parts.length);
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    parts.forEach((p, i) => {
      const r = MC.resOf(p.tex), t = document.createElement('canvas'); t.width = 6 * r; t.height = r;
      t.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.tex), 6 * r, r), 0, 0);
      x.drawImage(t, 0, 0, 6 * r, r, 0, i * R, 6 * R, R);
    });
    return c;
  }
  const dataBytes = async (canvas) => new Uint8Array(await (await canvasBlob(canvas)).arrayBuffer());
  IO.atlasOf = atlasOf; IO.dataBytes = dataBytes; IO.safe = safe; IO.canvasBlob = canvasBlob;

  IO.exportOBJ = async () => {
    const parts = S.model.parts.filter((p) => !p.bone && p.visible);
    if (!parts.length) return MC.ui.toast('Нет кубиков для экспорта');
    const worlds = MC.worlds(MC.A.base()), name = safe(S.model.name), N = parts.length;
    const v = [], vt = [], vn = [], f = [], cyl = MC.cylMesh();
    let vi = 1, ni = 1;
    const vtLine = (u, t, r) => 'vt ' + u.toFixed(5) + ' ' + (1 - (r + t) / N).toFixed(5);
    parts.forEach((p, r) => {
      const b = worlds.get(p.id).box;
      f.push('o ' + p.name.replace(/\s+/g, '_'));
      if (p.shape === 'cyl') {
        for (let k = 0; k < cyl.length / 8; k += 3) {
          const idx = [];
          for (let q = 0; q < 3; q++) {
            const o = (k + q) * 8, w = M.pt(b, [cyl[o], cyl[o + 1], cyl[o + 2]]), nn = MC.vec.norm(M.dir(b, [cyl[o + 3], cyl[o + 4], cyl[o + 5]]));
            v.push('v ' + w.map((z) => (z / 16).toFixed(5)).join(' ')); vt.push(vtLine(cyl[o + 6], cyl[o + 7], r)); vn.push('vn ' + nn.map((z) => z.toFixed(4)).join(' '));
            idx.push(vi + '/' + vi + '/' + ni); vi++; ni++;
          }
          f.push('f ' + idx.join(' '));
        }
      } else MC.FACES.forEach((fc, fi) => {
        const nn = MC.vec.norm(M.dir(b, fc.n)); vn.push('vn ' + nn.map((z) => z.toFixed(4)).join(' '));
        const idx = [];
        [[0, 0], [0, 1], [1, 1], [1, 0]].forEach(([s2, t]) => {
          const lp = [0, 1, 2].map((k) => fc.n[k] * 0.5 + fc.u[k] * (s2 - 0.5) + fc.v[k] * (t - 0.5));
          const w = M.pt(b, lp); v.push('v ' + w.map((z) => (z / 16).toFixed(5)).join(' '));
          vt.push(vtLine((fi + s2) / 6, t, r)); idx.push(vi + '/' + vi + '/' + ni); vi++;
        });
        ni++;
        f.push('f ' + idx.join(' '));
      });
    });
    // vn выше добавлялись по граням, для цилиндра — по вершинам: индексы нормалей совпадают с ni
    const txt = ['# Minecraft Studio', 'mtllib ' + name + '.mtl', v.join('\n'), vt.join('\n'), vn.join('\n'), 'usemtl tex', 's off', f.join('\n')].join('\n');
    const mtl = 'newmtl tex\nKd 1 1 1\nmap_Kd ' + name + '.png\nmap_d ' + name + '.png\n';
    const enc = new TextEncoder();
    await IO.saveFile(name + '_obj.zip', MC.zip([
      { name: name + '.obj', data: enc.encode(txt) }, { name: name + '.mtl', data: enc.encode(mtl) }, { name: name + '.png', data: await dataBytes(atlasOf(parts)) },
    ]));
  };

  // JSON-модель Minecraft Java (формат Blockbench: elements + texture_size)
  IO.exportMC = async () => {
    const parts = S.model.parts.filter((p) => !p.bone && p.visible);
    if (!parts.length) return MC.ui.toast('Нет кубиков для экспорта');
    const worlds = MC.worlds(MC.A.base()); let warn = 0, warnCyl = 0;
    const N = parts.length, els = [];
    const near = (a, b) => Math.abs(a - b) < 1e-3;
    const rotMat = (axis, a) => { const rr = (a * Math.PI) / 180, c = Math.cos(rr), s = Math.sin(rr); return axis === 0 ? [[1, 0, 0], [0, c, s], [0, -s, c]] : axis === 1 ? [[c, 0, -s], [0, 1, 0], [s, 0, c]] : [[c, s, 0], [-s, c, 0], [0, 0, 1]]; };
    const eq = (A, B) => A.every((col, i) => col.every((q, k) => near(q, B[i][k])));
    const ID = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    parts.forEach((p, r) => {
      if (p.shape === 'cyl') warnCyl++;
      const j = worlds.get(p.id).joint;
      const sc = [0, 1, 2].map((c) => Math.hypot(j[c * 4], j[c * 4 + 1], j[c * 4 + 2]) || 1);
      const R3 = [0, 1, 2].map((c) => [j[c * 4] / sc[c], j[c * 4 + 1] / sc[c], j[c * 4 + 2] / sc[c]]);
      const O = M.pt(j, [0, 0, 0]);
      let rotation = null, center, half = p.size.map((s, i) => (s * sc[i]) / 2);
      const local = [0, 1, 2].map((i) => O[i] + p.off[i] * sc[i]);
      if (eq(R3, ID)) center = local;
      else {
        for (let ax = 0; ax < 3 && !rotation; ax++) {
          const i1 = (ax + 1) % 3, i2 = (ax + 2) % 3;
          const snapped = Math.round(((Math.atan2(R3[i1][i2], R3[i1][i1]) * 180) / Math.PI) / 22.5) * 22.5;
          if (Math.abs(snapped) <= 45 && eq(R3, rotMat(ax, snapped))) rotation = { origin: [O[0] + 8, O[1], O[2] + 8], axis: 'xyz'[ax], angle: snapped, rescale: false };
        }
        if (rotation) center = local;
        else {
          if (!R3.every((col) => col.filter((q) => Math.abs(Math.abs(q) - 1) < 1e-3).length === 1)) warn++;
          const b = worlds.get(p.id).box; center = M.pt(b, [0, 0, 0]); half = [0, 0, 0];
          for (let i = 0; i < 8; i++) { const c = M.pt(b, [(i & 1) - 0.5, ((i >> 1) & 1) - 0.5, ((i >> 2) & 1) - 0.5]); for (let k = 0; k < 3; k++) half[k] = Math.max(half[k], Math.abs(c[k] - center[k])); }
        }
      }
      const fix = (q) => +q.toFixed(4);
      const e = { name: p.name, from: [center[0] - half[0] + 8, center[1] - half[1], center[2] - half[2] + 8].map(fix), to: [center[0] + half[0] + 8, center[1] + half[1], center[2] + half[2] + 8].map(fix), faces: {} };
      if (rotation) e.rotation = rotation;
      MC.FACES.forEach((fc, fi) => { e.faces[fc.name] = { uv: [(fi * 16) / 6, (r * 16) / N, ((fi + 1) * 16) / 6, ((r + 1) * 16) / N].map(fix), texture: '#0' }; });
      els.push(e);
    });
    const name = safe(S.model.name), R = Math.max(16, ...parts.map((p) => MC.resOf(p.tex)));
    const json = { credit: 'Minecraft Studio', texture_size: [6 * R, R * N], textures: { '0': name, particle: name }, elements: els };
    const enc = new TextEncoder();
    await IO.saveFile(name + '_minecraft.zip', MC.zip([{ name: name + '.json', data: enc.encode(JSON.stringify(json, null, 2)) }, { name: name + '.png', data: await dataBytes(atlasOf(parts)) }]));
    const w = [];
    if (warn) w.push(warn + ' част. с произвольным поворотом заменены осевыми рамками (Minecraft умеет только ±45° по одной оси)');
    if (warnCyl) w.push('цилиндры/диски сохранены как кубики (для точной формы — OBJ)');
    if (w.length) MC.ui.toast('Внимание: ' + w.join('; '));
  };

  /* ---------- импорт ---------- */
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const imgData = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };

  IO.loadImg = loadImg; IO.imgData = imgData;

  async function importMC(obj, fallbackName) {
    const els = obj.elements || [], meta = obj.meta || {};
    const shift = !obj.meta || meta.model_format === 'java_block' ? 8 : 0;
    // текстуры
    const imgs = [];
    const texList = Array.isArray(obj.textures) ? obj.textures : [];
    for (const t of texList) { try { imgs.push(t.source ? imgData(await loadImg(t.source)) : null); } catch (e) { imgs.push(null); } }
    const res = obj.resolution ? [obj.resolution.width, obj.resolution.height] : obj.texture_size || [16, 16];
    const m = Mo.newModel(obj.name || fallbackName || 'Импорт'); S.model = m;
    const byId = {}; els.forEach((e) => { byId[e.uuid || e.name] = e; });
    const palette = ['#9a9a9a', '#c0ab7a', '#6b8e5a', '#7a8fb0'];
    const mkEl = (e, parentId, parentOrigin) => {
      const f = e.from, t = e.to; if (!f || !t) return;
      const c = [0, 1, 2].map((i) => (f[i] + t[i]) / 2);
      let origin = c, rot = [0, 0, 0];
      if (e.rotation) {
        if (Array.isArray(e.rotation)) { rot = e.rotation.slice(); origin = e.origin || c; }
        else { origin = e.rotation.origin || c; rot['xyz'.indexOf(e.rotation.axis)] = e.rotation.angle || 0; }
      } else if (e.origin) origin = e.origin;
      const sh = parentOrigin ? [0, 0, 0] : [shift, 0, shift];
      const base = parentOrigin || [0, 0, 0];
      const p = Mo.addPart({ name: e.name || 'Куб', parent: parentId, pos: origin.map((q, i) => q - base[i] - sh[i]), off: c.map((q, i) => q - origin[i]), size: [0, 1, 2].map((i) => Math.abs(t[i] - f[i])), rot, color: palette[0] });
      let any = false;
      MC.FACES.forEach((fc, fi) => {
        const face = (e.faces || {})[fc.name]; if (!face || !face.uv) return;
        const ti = typeof face.texture === 'string' ? parseInt(face.texture.replace('#', ''), 10) : face.texture == null ? 0 : face.texture;
        const im = imgs[ti || 0]; if (!im) return;
        const sx = im.width / res[0], sy = im.height / res[1], [x1, y1, x2, y2] = face.uv;
        for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) {
          const u = Math.floor((x1 + (x2 - x1) * (xx + 0.5) / 16) * sx), v = Math.floor((y1 + (y2 - y1) * (yy + 0.5) / 16) * sy);
          if (u < 0 || v < 0 || u >= im.width || v >= im.height) continue;
          const i = (v * im.width + u) * 4; MC.setPx(p.tex, fi, xx, yy, [im.data[i], im.data[i + 1], im.data[i + 2], im.data[i + 3]]); any = true;
        }
      });
      if (any) MC.touchTex(p);
    };
    const walk = (nodes, parentId, parentOrigin) => {
      (nodes || []).forEach((n) => {
        if (typeof n === 'string') { if (byId[n]) mkEl(byId[n], parentId, parentOrigin); return; }
        const o = n.origin || [0, 0, 0];
        const b = Mo.addPart({ name: n.name || 'Группа', bone: true, parent: parentId, pos: o.map((q, i) => q - (parentOrigin ? parentOrigin[i] : 0) - (parentOrigin ? 0 : (i === 1 ? 0 : shift))), rot: (n.rotation || [0, 0, 0]).slice() });
        walk(n.children, b.id, o);
      });
    };
    if (Array.isArray(obj.outliner) && obj.outliner.length) walk(obj.outliner, null, null);
    else els.forEach((e) => mkEl(e, null, null));
    return m;
  }

  IO.importFile = async (file) => {
    try {
      if (/^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name)) return await MC.Assets.imageDialog(file);
      const obj = JSON.parse(await file.text());
      const name = file.name.replace(/\.(mcstudio\.|mcanim\.|mcpose\.)?(json|bbmodel)$/i, '');
      if (obj.format === 'mcstudio') { const m = MC.deserialize(obj); m.id = MC.uid(); S.model = m; IO.setModel(m); }
      else if (obj.format === 'mcanim') return MC.Assets.importAnim(obj);
      else if (obj.format === 'mcpose') return MC.Assets.importPose(obj);
      else if (obj.format === 'mctex') return MC.Assets.importTex(obj);
      else if (obj.elements) { const m = await importMC(obj, name); IO.setModel(m); IO.frame(); }
      else throw new Error('неизвестный формат');
      MC.ui.toast('Импортировано: ' + S.model.name + ' (' + S.model.parts.length + ' частей)');
    } catch (e) { console.error(e); MC.ui.toast('Ошибка импорта: ' + e.message); }
  };
  IO.pickFile = (accept, cb) => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept || '*/*'; i.style.display = 'none';
    i.onchange = () => { if (i.files[0]) cb(i.files[0]); i.remove(); };
    document.body.appendChild(i); i.click();
  };
})();
