/* Minecraft Studio — мастерская текстур и окна: скин, картина, диск, библиотека */
(function () {
  'use strict';
  const MC = window.MC, S = MC.S, A = MC.Assets, Img = A.Img, U = MC.ui, h = U.h, IO = MC.IO, E = MC.Edit;
  const $ = (s) => document.querySelector(s);

  /* ======================= мастерская (редактор пикселей) ======================= */
  const SKIN_GUIDE = [['Голова', 0, 0, 8, 8, 8], ['Шапка', 32, 0, 8, 8, 8], ['Тело', 16, 16, 8, 12, 4], ['Куртка', 16, 32, 8, 12, 4], ['Рука П', 40, 16, 4, 12, 4], ['Рукав П', 40, 32, 4, 12, 4], ['Рука Л', 32, 48, 4, 12, 4], ['Рукав Л', 48, 48, 4, 12, 4], ['Нога П', 0, 16, 4, 12, 4], ['Штаны П', 0, 32, 4, 12, 4], ['Нога Л', 16, 48, 4, 12, 4], ['Штаны Л', 0, 48, 4, 12, 4]];

  A.openWorkshop = (o) => {
    let img = Img.clone(o.img);
    const st = { tool: 'pencil', size: 1, color: S.paint.color, mirror: false, grid: true, fillShape: false, guide: !!o.guide, scale: 8, ox: 0, oy: 0 };
    let undo = [], redo = [], recent = [], dirty = true, base = null, start = null, last = null, stroke = false;
    const off = document.createElement('canvas');
    const cv = h('canvas', { style: { width: '100%', height: '100%', display: 'block', touchAction: 'none' } });
    const area = h('div', { class: 'wsarea' }, cv);
    const ctx = cv.getContext('2d');

    const snap = () => ({ w: img.w, h: img.h, d: new Uint8ClampedArray(img.data) });
    const pushUndo = () => { undo.push(snap()); if (undo.length > 40) undo.shift(); redo = []; };
    const restore = (s) => { img = { w: s.w, h: s.h, data: new Uint8ClampedArray(s.d) }; dirty = true; draw(); };
    const doUndo = () => { if (!undo.length) return; redo.push(snap()); restore(undo.pop()); };
    const doRedo = () => { if (!redo.length) return; undo.push(snap()); restore(redo.pop()); };

    const fit = () => {
      const W = area.clientWidth || 300, H = area.clientHeight || 300;
      let s = Math.min(W / img.w, H / img.h) * 0.96; if (s >= 1) s = Math.floor(s);
      st.scale = Math.max(0.25, s); st.ox = (W - img.w * st.scale) / 2; st.oy = (H - img.h * st.scale) / 2; draw();
    };
    function draw() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), W = area.clientWidth, H = area.clientHeight;
      if (!W || !H) return;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const { scale: s, ox, oy } = st, iw = img.w * s, ih = img.h * s;
      ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, iw, ih); ctx.clip();
      const cs = Math.max(8, s >= 8 ? s : 8);
      for (let y = 0; y < ih; y += cs) for (let x = 0; x < iw; x += cs) { ctx.fillStyle = ((x / cs + y / cs) | 0) % 2 ? '#8a8a8a' : '#a4a4a4'; ctx.fillRect(ox + x, oy + y, cs, cs); }
      if (dirty) { off.width = img.w; off.height = img.h; off.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0); dirty = false; }
      ctx.imageSmoothingEnabled = false; ctx.drawImage(off, ox, oy, iw, ih);
      if (st.grid && s >= 6) {
        ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = 1; ctx.beginPath();
        for (let x = 0; x <= img.w; x++) { ctx.moveTo(ox + x * s + 0.5, oy); ctx.lineTo(ox + x * s + 0.5, oy + ih); }
        for (let y = 0; y <= img.h; y++) { ctx.moveTo(ox, oy + y * s + 0.5); ctx.lineTo(ox + iw, oy + y * s + 0.5); }
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(ox - 1, oy - 1, iw + 2, ih + 2);
      if (o.guide === 'atlas') { // границы граней
        const r = img.h; ctx.strokeStyle = '#ffd75a'; ctx.fillStyle = '#ffd75a'; ctx.lineWidth = 2; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
        MC.FACES.forEach((f, i) => { ctx.strokeRect(ox + i * r * s, oy, r * s, ih); if (st.guide) { ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(ox + i * r * s + 2, oy + 2, r * s - 4 > 60 ? 60 : r * s - 4, 15); ctx.fillStyle = '#ffd75a'; ctx.fillText(f.name, ox + i * r * s + Math.min(30, (r * s - 4) / 2), oy + 14); } });
      }
      if (o.guide === 'skin' && st.guide) {
        ctx.lineWidth = 1; ctx.font = '11px monospace'; ctx.textAlign = 'left';
        SKIN_GUIDE.forEach(([n, u, v, w, hh, d], i) => {
          const x0 = ox + u * s, y0 = oy + v * s, ww = (2 * d + 2 * w) * s, hhh = (d + hh) * s;
          ctx.strokeStyle = `hsla(${i * 30},90%,60%,.95)`; ctx.fillStyle = ctx.strokeStyle;
          ctx.strokeRect(x0 + d * s, y0, w * s, d * s); ctx.strokeRect(x0, y0 + d * s, ww, hh * s); ctx.strokeRect(x0 + d * s, y0 + d * s, w * s, hh * s); ctx.strokeRect(x0 + (d + w) * s, y0 + d * s, d * s, hh * s);
          if (s >= 5) ctx.fillText(n, x0 + d * s + 2, y0 + d * s + 11);
        });
      }
    }

    /* --- рисование --- */
    const mx = (x) => (o.guide === 'atlas' ? Math.floor(x / img.h) * img.h + (img.h - 1 - (x - Math.floor(x / img.h) * img.h)) : img.w - 1 - x);
    const col = () => [...MC.hex2rgb(st.color), 255];
    const put = (x, y, c) => { Img.set(img, x, y, c); dirty = true; };
    const stamp = (x, y, c) => {
      const k = st.size, a = -Math.floor((k - 1) / 2);
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { put(x + a + i, y + a + j, c); if (st.mirror) put(mx(x + a + i), y + a + j, c); }
    };
    const line = (x0, y0, x1, y1, fn) => {
      let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy;
      for (let n = 0; n < 5000; n++) { fn(x0, y0); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
    };
    const flood = (x, y, c) => {
      if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
      const t = Img.get(img, x, y), eq = (p) => p[0] === t[0] && p[1] === t[1] && p[2] === t[2] && p[3] === t[3];
      if (eq(c)) return;
      const stack = [[x, y]];
      while (stack.length) { const [a, b] = stack.pop(); if (a < 0 || b < 0 || a >= img.w || b >= img.h || !eq(Img.get(img, a, b))) continue; put(a, b, c); stack.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]); }
    };
    const shape = (kind, a, b, c) => {
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      const pt = (x, y) => { stamp(x, y, c); };
      if (kind === 'line') line(a[0], a[1], b[0], b[1], pt);
      else if (kind === 'rect') { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (st.fillShape || x === x0 || x === x1 || y === y0 || y === y1) pt(x, y); }
      else { // эллипс: заливка или контур (контур = пиксели внутри, у которых есть сосед снаружи)
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
        const inside = (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x, y) && (st.fillShape || !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1))) pt(x, y);
      }
    };
    const useColor = (c) => { st.color = c; S.paint.color = c; recent = [c, ...recent.filter((q) => q !== c)].slice(0, 8); drawTools(); };

    const toPx = (e) => { const r = area.getBoundingClientRect(); return [Math.floor((e.clientX - r.left - st.ox) / st.scale), Math.floor((e.clientY - r.top - st.oy) / st.scale)]; };
    const ptrs = new Map(); let mode = null, pinch = null;
    area.addEventListener('pointerdown', (e) => {
      area.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) { if (stroke && base) { img.data.set(base.d); } stroke = false; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: st.scale, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; mode = 'pinch'; return; }
      if (ptrs.size > 1) return;
      const p = toPx(e);
      if (st.tool === 'pan') { mode = 'pan'; return; }
      const inside = p[0] >= 0 && p[1] >= 0 && p[0] < img.w && p[1] < img.h;
      if (st.tool === 'pick') { if (inside) { const c = Img.get(img, p[0], p[1]); if (c[3] > 0) useColor(MC.rgb2hex(c[0], c[1], c[2])); } mode = 'none'; return; }
      if (!inside && ['pencil', 'eraser', 'fill'].includes(st.tool)) { mode = 'none'; return; }
      pushUndo(); stroke = true; mode = 'draw'; start = p; last = p; base = snap();
      const c = st.tool === 'eraser' ? [0, 0, 0, 0] : col();
      if (st.tool === 'fill') { flood(p[0], p[1], c); if (st.mirror) flood(mx(p[0]), p[1], c); stroke = false; }
      else if (st.tool === 'pencil' || st.tool === 'eraser') stamp(p[0], p[1], c);
      else shape(st.tool, start, p, c);
      draw();
    });
    area.addEventListener('pointermove', (e) => {
      const q = ptrs.get(e.pointerId); if (!q) return;
      const dx = e.clientX - q.x, dy = e.clientY - q.y; q.x = e.clientX; q.y = e.clientY;
      if (mode === 'pan') { st.ox += dx; st.oy += dy; draw(); }
      else if (mode === 'pinch' && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mxp = (a.x + b.x) / 2, myp = (a.y + b.y) / 2, r = area.getBoundingClientRect();
        const ns = MC.clamp(pinch.s * (d / pinch.d), 0.25, 64), k = ns / st.scale;
        const cx = mxp - r.left, cy = myp - r.top; st.ox = cx - (cx - st.ox) * k + (mxp - pinch.mx); st.oy = cy - (cy - st.oy) * k + (myp - pinch.my); st.scale = ns; pinch.mx = mxp; pinch.my = myp; draw();
      } else if (mode === 'draw' && stroke) {
        const p = toPx(e);
        if (st.tool === 'pencil' || st.tool === 'eraser') { const c = st.tool === 'eraser' ? [0, 0, 0, 0] : col(); line(last[0], last[1], p[0], p[1], (x, y) => stamp(x, y, c)); last = p; }
        else { img.data.set(base.d); shape(st.tool, start, p, col()); }
        draw();
      }
    });
    const up = (e) => { ptrs.delete(e.pointerId); if (mode === 'draw' && stroke) { stroke = false; if (!['pencil', 'eraser'].includes(st.tool)) { /* форма уже нарисована */ } useColor(st.color); } if (ptrs.size === 0) mode = null; else if (ptrs.size === 1 && mode === 'pinch') mode = 'none'; };
    area.addEventListener('pointerup', up); area.addEventListener('pointercancel', up);
    area.addEventListener('wheel', (e) => { e.preventDefault(); const r = area.getBoundingClientRect(), k = e.deltaY < 0 ? 1.15 : 1 / 1.15, ns = MC.clamp(st.scale * k, 0.25, 64), cx = e.clientX - r.left, cy = e.clientY - r.top; st.ox = cx - (cx - st.ox) * (ns / st.scale); st.oy = cy - (cy - st.oy) * (ns / st.scale); st.scale = ns; draw(); }, { passive: false });

    /* --- кнопки --- */
    let m, top, tools;
    const B = (label, fn, cls, title) => h('button', { class: 'mc sm ' + (cls || ''), title, onclick: fn }, label);
    const resizeDlg = () => {
      const w = h('input', { type: 'number', class: 'mi', value: img.w, min: 1, max: 256 }), hh = h('input', { type: 'number', class: 'mi', value: img.h, min: 1, max: 256 });
      const go = (stretch) => { const nw = MC.clamp(parseInt(w.value) || img.w, 1, 256), nh = MC.clamp(parseInt(hh.value) || img.h, 1, 256); pushUndo(); if (stretch) img = Img.resize(img, nw, nh); else { const n = Img.make(nw, nh); for (let y = 0; y < Math.min(nh, img.h); y++) for (let x = 0; x < Math.min(nw, img.w); x++) Img.set(n, x, y, Img.get(img, x, y)); img = n; } dirty = true; d.close(); fit(); };
      const d = U.modal('Размер картинки', h('div', null, h('div', { class: 'row' }, h('label', null, 'Ширина'), w), h('div', { class: 'row' }, h('label', null, 'Высота'), hh),
        h('div', { class: 'row' }, B('Растянуть', () => go(true), 'grn'), B('Изменить холст', () => go(false))), h('p', { class: 'hint' }, '«Растянуть» масштабирует рисунок, «Изменить холст» обрезает или добавляет пустое место.')));
    };
    const importImg = () => IO.pickFile('image/*', async (f) => { try { const el = await A.Img.load(f); pushUndo(); img = Img.fromElement(el, img.w, img.h, 'contain', img.w < 48 ? false : true); dirty = true; draw(); } catch (e) { U.toast('Не удалось открыть картинку'); } });
    const exportPng = async () => IO.saveFile(IO.safe(o.name || 'texture') + '.png', await Img.toBlob(img));
    const toLib = async () => { const n = await U.prompt('Название текстуры', o.name || 'Моя текстура'); if (!n) return; o.libId = await A.TexLib.save(img, n, o.libId); o.name = n; U.toast('Сохранено в библиотеку'); MC.emit('texlib'); };
    const apply = async () => { await o.onApply(Img.clone(img)); m.close(); };

    const drawTools = () => {
      top.replaceChildren(B('↶', doUndo, '', 'Отменить'), B('↷', doRedo), B('↔', () => { pushUndo(); img = Img.flip(img, true); dirty = true; draw(); }, '', 'Зеркало по горизонтали'), B('↕', () => { pushUndo(); img = Img.flip(img, false); dirty = true; draw(); }, '', 'Зеркало по вертикали'),
        B('🧹', () => { pushUndo(); img.data.fill(0); dirty = true; draw(); }, '', 'Очистить'), o.lockSize ? null : B('⤡ Размер', resizeDlg), B('📥', importImg, '', 'Вставить картину из файла'), B('📤', exportPng, '', 'Сохранить PNG'), B('📚', toLib, '', 'В библиотеку'),
        B('✔ ' + (o.applyLabel || 'Применить'), apply, 'grn'));
      tools.replaceChildren(
        h('div', { class: 'row', style: { margin: 0 } }, [['pencil', '✏'], ['eraser', '🧽'], ['fill', '🪣'], ['pick', '💧'], ['line', '╱'], ['rect', '▭'], ['circle', '◯'], ['pan', '✋']].map(([id, ic]) => h('button', { class: 'mc pt' + (st.tool === id ? ' on' : ''), onclick: () => { st.tool = id; drawTools(); } }, ic)),
          h('select', { class: 'mi', style: { width: '66px' }, onchange: (e) => (st.size = +e.target.value) }, [1, 2, 3, 4, 6, 8, 12].map((n) => h('option', { value: n, selected: n === st.size }, n + 'px'))),
          h('input', { type: 'color', value: st.color, onchange: (e) => useColor(e.target.value) })),
        h('div', { class: 'row', style: { margin: '2px 0' } },
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.mirror, onchange: (e) => (st.mirror = e.target.checked) }), '⇋ симм.'),
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.grid, onchange: (e) => { st.grid = e.target.checked; draw(); } }), '▦ сетка'),
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.fillShape, onchange: (e) => (st.fillShape = e.target.checked) }), '■ заливка'),
          o.guide ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.guide, onchange: (e) => { st.guide = e.target.checked; draw(); } }), '⌗ разметка') : null,
          B('−', () => { zoom(1 / 1.3); }), B('+', () => zoom(1.3)), B('⤢', fit)),
        h('div', { class: 'pal' }, [...recent, ...U.PAL].slice(0, 32).map((c) => h('i', { class: c.toLowerCase() === st.color.toLowerCase() ? 'on' : '', style: { background: c }, onclick: () => useColor(c) }))));
    };
    const zoom = (k) => { const W = area.clientWidth / 2, H = area.clientHeight / 2, ns = MC.clamp(st.scale * k, 0.25, 64); st.ox = W - (W - st.ox) * (ns / st.scale); st.oy = H - (H - st.oy) * (ns / st.scale); st.scale = ns; draw(); };

    top = h('div', { class: 'wsrow' }); tools = h('div', { class: 'wstools' });
    m = U.modal(o.title || 'Мастерская', h('div', { class: 'wsbody' }, top, area, tools), { full: true });
    drawTools();
    const ro = new ResizeObserver(() => draw()); ro.observe(area);
    setTimeout(fit, 30); setTimeout(fit, 250);
  };

  /* ======================= вход из панелей ======================= */
  A.editAtlas = (p) => A.openWorkshop({ title: 'Развёртка — ' + p.name, img: MC.atlasImg(p.tex), guide: 'atlas', lockSize: true, name: p.name + '_tex', onApply: (im) => { if (!MC.M.part(p.id)) return; A.setAtlas(p, im); MC.commit(); } });
  A.editFace = (p, i) => A.openWorkshop({ title: p.name + ' — ' + MC.FACE_RU[MC.FACES[i].name], img: MC.faceImg(p.tex, i), lockSize: true, name: p.name + '_' + MC.FACES[i].name, onApply: (im) => { if (!MC.M.part(p.id)) return; MC.drawToFace(p.tex, i, im); MC.touchTex(p); MC.commit(); } });
  A.openForSelection = () => { const p = E.selPart(); if (p && !p.bone) A.editAtlas(p); else A.texLibrary(); };

  /* ======================= выбор картинки (файл / библиотека / мастерская) ======================= */
  const limit = (el) => {
    const w = el.naturalWidth || el.width, hh = el.naturalHeight || el.height, k = Math.min(1, 128 / Math.max(w, hh));
    return k >= 1 ? Img.fromElement(el, w, hh, 'stretch', false) : Img.fromElement(el, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(hh * k)), 'stretch', true);
  };
  A.loadFileImg = async (f) => limit(await Img.load(f));
  const pickFromLib = (cb) => {
    if (!A.TexLib.list.length) return U.toast('Библиотека пуста: нарисуйте текстуру или импортируйте картинку');
    let m; const grid = h('div', { class: 'tgrid' }, A.TexLib.list.map((t) => h('div', { class: 'tcell', onclick: async () => { const im = await A.TexLib.load(t.id); m.close(); cb(im); } }, h('img', { src: t.thumb }), h('small', null, t.name + ' ' + t.w + '×' + t.h))));
    m = U.modal('Из библиотеки', grid);
  };
  const newBlank = (w, hh, onApply, title) => A.openWorkshop({ title: title || 'Новая текстура', img: Img.make(w, hh), name: 'texture', onApply });
  const imgSources = (setImg, label) => h('div', { class: 'row' },
    h('button', { class: 'mc sm', onclick: () => IO.pickFile('image/*', async (f) => { try { setImg(await A.loadFileImg(f)); } catch (e) { U.toast('Не удалось открыть картинку'); } }) }, '📥 Файл'),
    h('button', { class: 'mc sm', onclick: () => pickFromLib(setImg) }, '📚 Библиотека'),
    h('button', { class: 'mc sm grn', onclick: () => newBlank(32, 32, (im) => setImg(im), label || 'Нарисовать') }, '🎨 Нарисовать'));
  const preview = (im, size) => { const c = h('canvas', { class: 'pv' }); if (im) { const t = Img.thumb(im, size || 96); const i = new Image(); i.onload = () => { c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); }; i.src = t; } return c; };

  /* ======================= диалог импорта картинки ======================= */
  A.imageDialog = async (file) => {
    const im = await A.loadFileImg(file), nm = file.name.replace(/\.[^.]+$/, '');
    let m; const sel = E.selPart();
    const go = (fn) => () => { m.close(); fn(); };
    m = U.modal('Что сделать с картинкой?', h('div', null, h('div', { class: 'row' }, preview(im), h('div', { class: 'hint' }, nm + '\n' + im.w + '×' + im.h + ' px')),
      h('div', { class: 'btns' },
        h('button', { class: 'mc', onclick: go(() => A.openWorkshop({ title: nm, img: im, name: nm, applyLabel: 'В библиотеку', onApply: async (r) => { await A.TexLib.save(r, nm); U.toast('Сохранено в библиотеку'); MC.emit('texlib'); } })) }, '🎨 Править в мастерской'),
        h('button', { class: 'mc', onclick: go(() => A.skinDialog(im)) }, '🧍 Это скин игрока'),
        h('button', { class: 'mc', disabled: !sel || sel.bone, onclick: go(() => { const n = A.applyAll(im, 'all'); MC.commit(); U.toast('Наложено: ' + n); }) }, '🧊 На ' + (E.sels().length > 1 ? 'все выбранные (' + E.sels().length + ')' : 'выбранный куб') + ' (все грани)'),
        h('button', { class: 'mc', onclick: go(() => A.paintingDialog(im)) }, '🖼 Сделать картину'),
        h('button', { class: 'mc', onclick: go(() => A.discDialog(im)) }, '💿 Этикетка диска'),
        h('button', { class: 'mc', onclick: go(async () => { await A.TexLib.save(im, nm); U.toast('Сохранено в библиотеку'); MC.emit('texlib'); }) }, '📚 В библиотеку'))));
  };

  /* ======================= скин ======================= */
  A.exportSkinPng = async () => {
    const r = A.skinImage(); if (!r.count) return U.toast('В модели нет частей скина (создайте игрока из скина или шаблона «Человек»)');
    await IO.saveFile(IO.safe(S.model.name) + '_skin.png', await Img.toBlob(r.img));
  };
  A.skinDialog = (img0) => {
    let img = img0 ? A.normSkin(img0) : null, slim = img ? A.detectSlim(img0) : false, m;
    const body = h('div', null);
    const draw = () => {
      body.replaceChildren(
        h('p', { class: 'hint' }, 'Скин игрока Minecraft — PNG 64×64 (или старый 64×32). Загрузите готовый, нарисуйте свой в мастерской или сохраните скин из модели.'),
        h('div', { class: 'row' }, img ? preview(img, 128) : null, h('div', null,
          h('button', { class: 'mc sm', onclick: () => IO.pickFile('image/png,image/*', async (f) => { try { const raw = await Img.load(f); const a = Img.fromElement(raw, raw.naturalWidth, raw.naturalHeight, 'stretch', false); img = A.normSkin(a); slim = A.detectSlim(a); draw(); } catch (e) { U.toast('Не удалось открыть'); } }) }, '📥 Загрузить PNG скина'),
          h('button', { class: 'mc sm', onclick: () => pickFromLib((im) => { img = A.normSkin(im); slim = A.detectSlim(im); draw(); }) }, '📚 Из библиотеки'))),
        h('div', { class: 'row' }, h('input', { type: 'checkbox', checked: slim, onchange: (e) => (slim = e.target.checked) }), h('label', { style: { flex: 1 } }, 'Тонкие руки (Alex, 3 px)')),
        h('div', { class: 'btns' },
          h('button', { class: 'mc grn', disabled: !img, onclick: () => { m.close(); const mdl = A.playerFromSkin(img, slim, 'Игрок'); IO.setModel(mdl); U.toast('Создан игрок со скином'); } }, '🧍 Создать модель'),
          h('button', { class: 'mc', disabled: !img || !A.hasSkinParts(), onclick: () => { const n = A.applySkin(img, slim); MC.commit(); m.close(); U.toast('Скин наложен на частей: ' + n); } }, '🎨 На текущую модель')),
        h('div', { class: 'btns' },
          h('button', { class: 'mc', onclick: () => { const has = A.hasSkinParts(), cur = has ? A.skinImage().img : (img || Img.make(64, 64)); m.close(); A.openWorkshop({ title: 'Скин 64×64', img: cur, guide: 'skin', lockSize: true, name: 'skin', applyLabel: 'Применить скин', onApply: (im) => { if (A.hasSkinParts()) { A.applySkin(im, slim); MC.commit(); } else { IO.setModel(A.playerFromSkin(im, slim, 'Игрок')); } } }); } }, '✎ Рисовать скин'),
          h('button', { class: 'mc', onclick: () => A.exportSkinPng() }, '⬇ Скин → PNG')));
    };
    draw(); m = U.modal('Скин игрока', body);
  };

  /* ======================= картина ======================= */
  A.paintingDialog = (img0) => {
    let img = img0 || null, wb = 1, hb = 1, frame = true, name = 'Картина', m;
    if (img) [wb, hb] = A.paintingSize(img);
    const body = h('div', null);
    const draw = () => {
      const selN = (v, on) => h('select', { class: 'mi', style: { width: '70px' }, onchange: (e) => on(+e.target.value) }, [1, 2, 3, 4, 5, 6, 8].map((n) => h('option', { value: n, selected: n === v }, n)));
      body.replaceChildren(
        h('p', { class: 'hint' }, 'Картина — плоская картинка в деревянной раме, как в Minecraft. Один блок = 16 px.'),
        h('div', { class: 'row' }, img ? preview(img, 160) : h('div', { class: 'hint' }, 'Выберите картинку:')),
        imgSources((im) => { img = im; [wb, hb] = A.paintingSize(im); draw(); }, 'Рисуем картину'),
        h('div', { class: 'row' }, h('label', null, 'Ширина'), selN(wb, (v) => (wb = v)), h('label', null, 'Высота'), selN(hb, (v) => (hb = v))),
        h('div', { class: 'row' }, h('input', { type: 'checkbox', checked: frame, onchange: (e) => (frame = e.target.checked) }), h('label', { style: { flex: 1 } }, 'Деревянная рама')),
        h('div', { class: 'row' }, h('label', null, 'Имя'), h('input', { class: 'mi', value: name, onchange: (e) => (name = e.target.value.trim() || 'Картина') })),
        h('button', { class: 'mc grn', disabled: !img, onclick: () => { const b = A.makePainting(img, wb, hb, { frame, name }); MC.select(b.id); MC.commit(); IO.frame(); m.close(); U.toast('Картина создана'); } }, '✔ Создать'));
    };
    draw(); m = U.modal('Картина', body);
  };

  /* ======================= музыкальный диск ======================= */
  A.discDialog = (img0) => {
    const o = { vinyl: '#16161c', label: '#d6403a', img: img0 || null, size: 16, res: 64, name: 'Диск' }; let m;
    const body = h('div', null);
    const draw = () => {
      const pv = h('canvas', { class: 'pv', width: 96, height: 96 });
      pv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(A.drawDiscFace(96, o).data), 96, 96), 0, 0);
      const sel = (vals, cur, on) => h('select', { class: 'mi', onchange: (e) => on(+e.target.value) }, vals.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
      body.replaceChildren(
        h('p', { class: 'hint' }, 'Диск — круглая пластинка с отверстием и этикеткой. Этикетку можно залить цветом или нарисовать/загрузить картинку (обложку).'),
        h('div', { class: 'row' }, pv, h('div', { style: { flex: 1 } },
          h('div', { class: 'row' }, h('label', null, 'Пластинка'), h('input', { type: 'color', value: o.vinyl, onchange: (e) => { o.vinyl = e.target.value; draw(); } })),
          h('div', { class: 'row' }, h('label', null, 'Этикетка'), h('input', { type: 'color', value: o.label, onchange: (e) => { o.label = e.target.value; draw(); } })))),
        imgSources((im) => { o.img = im; draw(); }, 'Этикетка диска'),
        o.img ? h('div', { class: 'row' }, h('button', { class: 'mc sm', onclick: () => { o.img = null; draw(); } }, '✕ Убрать картинку')) : null,
        h('div', { class: 'row' }, h('label', null, 'Размер'), sel([[12, '12 px'], [16, '16 px (как в игре)'], [24, '24 px'], [32, '2 блока']], o.size, (v) => (o.size = v))),
        h('div', { class: 'row' }, h('label', null, 'Детали'), sel([[32, '32'], [64, '64'], [128, '128'], [256, '256']], o.res, (v) => { o.res = v; draw(); })),
        h('div', { class: 'row' }, h('label', null, 'Имя'), h('input', { class: 'mi', value: o.name, onchange: (e) => (o.name = e.target.value.trim() || 'Диск') })),
        h('button', { class: 'mc grn', onclick: () => { const p = A.makeDisc(o); if (!S.model.scripts.some((s) => s.name === 'Крутить диск')) S.model.scripts.push({ id: MC.uid(), name: 'Крутить диск', code: "// Нажмите ▶ Игра — диск вращается, касание — звук\nconst d = part('" + p.name + "');\nonUpdate((dt) => { if (d) d.rot.z += 120 * dt; });\nonClick('" + p.name + "', () => beep(660, 0.2));\n" }); MC.select(p.id); MC.commit(); IO.frame(); m.close(); U.toast('Диск создан'); } }, '✔ Создать'));
    };
    draw(); m = U.modal('Музыкальный диск', body);
  };

  /* ======================= библиотека текстур ======================= */
  A.texLibrary = () => {
    let m; const body = h('div', null);
    const draw = () => {
      const lib = A.TexLib.list, sel = E.selPart();
      body.replaceChildren(
        h('div', { class: 'row' },
          [16, 32, 64, 128, 256].map((n) => h('button', { class: 'mc sm grn', onclick: () => { m.close(); newBlank(n, n, async (im) => { const nme = await U.prompt('Название текстуры', 'Текстура ' + n); if (nme) { await A.TexLib.save(im, nme); MC.emit('texlib'); } }); } }, '+ ' + n + '²')),
          h('button', { class: 'mc sm', onclick: () => IO.pickFile('image/*', async (f) => { const im = await A.loadFileImg(f); await A.TexLib.save(im, f.name.replace(/\.[^.]+$/, '')); draw(); }) }, '📥 PNG')),
        h('p', { class: 'hint' }, 'Свои текстуры хранятся в приложении. Нарисуйте — и накладывайте на кубики, картины, диски. ' + (sel && !sel.bone ? 'Выбрано: «' + sel.name + '».' : 'Чтобы наложить на куб, сначала выберите его.')),
        lib.length ? lib.map((t) => h('div', { class: 'mrow' }, h('img', { src: t.thumb }), h('div', { class: 't' }, t.name, h('small', null, t.w + '×' + t.h)),
          h('button', { class: 'mc sm', title: 'Править', onclick: async () => { const im = await A.TexLib.load(t.id); m.close(); A.openWorkshop({ title: t.name, img: im, name: t.name, libId: t.id, applyLabel: 'Сохранить', onApply: async (r) => { await A.TexLib.save(r, t.name, t.id); MC.emit('texlib'); } }); } }, '✎'),
          h('button', { class: 'mc sm', title: 'На выбранные', disabled: !sel || sel.bone, onclick: async () => { const im = await A.TexLib.load(t.id); const n = A.applyAll(im, 'all'); MC.commit(); U.toast('Наложено: ' + n); } }, '🧊'),
          h('button', { class: 'mc sm', title: 'Картина', onclick: async () => { const im = await A.TexLib.load(t.id); m.close(); A.paintingDialog(im); } }, '🖼'),
          h('button', { class: 'mc sm', title: 'Диск', onclick: async () => { const im = await A.TexLib.load(t.id); m.close(); A.discDialog(im); } }, '💿'),
          h('button', { class: 'mc sm red', onclick: async () => { if (await U.confirm('Удалить «' + t.name + '»?')) { await A.TexLib.remove(t.id); draw(); } } }, '🗑'))) : h('p', null, 'Пока пусто.'));
    };
    draw(); m = U.modal('Мастерская текстур', body);
    MC.on('texlib', () => { if (document.body.contains(body)) draw(); });
  };
})();
