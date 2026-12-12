/* Minecraft Studio — ресурсы: изображения, библиотека текстур, скины, картины, диски, позы, правка анимаций */
(function () {
  'use strict';
  const MC = window.MC, S = MC.S, Mo = MC.M, IO = MC.IO, { mat: M } = MC;
  const A = (MC.Assets = {});
  const FI = { east: 0, west: 1, up: 2, down: 3, south: 4, north: 5 };

  /* ================= изображения {w,h,data:Uint8ClampedArray RGBA} ================= */
  const Img = (A.Img = {});
  Img.make = (w, h, rgba) => {
    const d = new Uint8ClampedArray(w * h * 4);
    if (rgba) for (let i = 0; i < d.length; i += 4) { d[i] = rgba[0]; d[i + 1] = rgba[1]; d[i + 2] = rgba[2]; d[i + 3] = rgba[3] == null ? 255 : rgba[3]; }
    return { w, h, data: d };
  };
  Img.clone = (im) => ({ w: im.w, h: im.h, data: new Uint8ClampedArray(im.data) });
  Img.get = (im, x, y) => { const i = (y * im.w + x) * 4; return [im.data[i], im.data[i + 1], im.data[i + 2], im.data[i + 3]]; };
  Img.set = (im, x, y, c) => { if (x < 0 || y < 0 || x >= im.w || y >= im.h) return; const i = (y * im.w + x) * 4; im.data[i] = c[0]; im.data[i + 1] = c[1]; im.data[i + 2] = c[2]; im.data[i + 3] = c[3] == null ? 255 : c[3]; };
  Img.resize = (im, w, h) => {
    const o = Img.make(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) Img.set(o, x, y, Img.get(im, Math.min(im.w - 1, Math.floor(((x + 0.5) * im.w) / w)), Math.min(im.h - 1, Math.floor(((y + 0.5) * im.h) / h))));
    return o;
  };
  Img.flip = (im, horiz) => {
    const o = Img.make(im.w, im.h);
    for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) Img.set(o, horiz ? im.w - 1 - x : x, horiz ? y : im.h - 1 - y, Img.get(im, x, y));
    return o;
  };
  // из <img>/canvas с масштабированием (fit: 'stretch' | 'contain' | 'cover'; smooth — сглаживание)
  Img.fromElement = (el, w, h, fit, smooth) => {
    const sw = el.naturalWidth || el.width, sh = el.naturalHeight || el.height;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = !!smooth;
    let dx = 0, dy = 0, dw = w, dh = h;
    if (fit === 'contain' || fit === 'cover') {
      const k = fit === 'contain' ? Math.min(w / sw, h / sh) : Math.max(w / sw, h / sh);
      dw = sw * k; dh = sh * k; dx = (w - dw) / 2; dy = (h - dh) / 2;
    }
    x.drawImage(el, dx, dy, dw, dh);
    const d = x.getImageData(0, 0, w, h);
    return { w, h, data: new Uint8ClampedArray(d.data) };
  };
  Img.toCanvas = (im) => { const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.data), im.w, im.h), 0, 0); return c; };
  Img.thumb = (im, size) => {
    const src = Img.toCanvas(im), k = Math.min(size / im.w, size / im.h), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.w * k)); c.height = Math.max(1, Math.round(im.h * k));
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  };
  Img.toBlob = (im) => new Promise((r) => Img.toCanvas(im).toBlob(r, 'image/png'));
  Img.load = async (file) => {
    const url = URL.createObjectURL(file);
    try { return await IO.loadImg(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  };

  /* ================= библиотека текстур (IndexedDB) ================= */
  const TL = (A.TexLib = { list: [] });
  TL.init = async () => { TL.list = (await IO.DB.get('meta', 'texindex')) || []; };
  TL.save = async (img, name, id) => {
    id = id || MC.uid();
    const entry = { id, name: name || 'Текстура', w: img.w, h: img.h, thumb: Img.thumb(img, 64), updated: Date.now() };
    TL.list = [entry, ...TL.list.filter((t) => t.id !== id)];
    await IO.DB.put('tex', id, { format: 'mctex', name: entry.name, w: img.w, h: img.h, data: MC.encTex(img.data) });
    await IO.DB.put('meta', 'texindex', TL.list);
    return id;
  };
  TL.load = async (id) => {
    const o = await IO.DB.get('tex', id); if (!o) return null;
    return { w: o.w, h: o.h, data: MC.decTex(o.data), name: o.name, id };
  };
  TL.remove = async (id) => { TL.list = TL.list.filter((t) => t.id !== id); await IO.DB.del('tex', id); await IO.DB.put('meta', 'texindex', TL.list); };
  A.importTex = async (obj) => {
    const im = { w: obj.w, h: obj.h, data: MC.decTex(obj.data) };
    await TL.save(im, obj.name || 'Текстура'); MC.ui.toast('Текстура добавлена в библиотеку'); MC.emit('texlib');
  };

  /* ================= текстура ↔ часть ================= */
  // faceSel: 'all' | 0..5 | массив граней. fit: 'stretch' — растянуть на грань
  A.applyToPart = (p, img, faceSel) => {
    if (!p || p.bone) return;
    const faces = faceSel === 'all' || faceSel == null ? [0, 1, 2, 3, 4, 5] : Array.isArray(faceSel) ? faceSel : [faceSel];
    faces.forEach((f) => MC.drawToFace(p.tex, f, img));
    MC.touchTex(p);
  };
  A.setAtlas = (p, img) => {
    if (img.w === 6 * img.h && img.h >= 4 && img.h <= 256) p.tex = new Uint8ClampedArray(img.data);
    else { const r = MC.resOf(p.tex), im = Img.resize(img, 6 * r, r); p.tex = new Uint8ClampedArray(im.data); }
    MC.touchTex(p);
  };
  A.setRes = (p, res) => { if (!p || p.bone) return; p.tex = MC.resample(p.tex, res); MC.touchTex(p); };
  // ---- операции сразу над всеми выбранными частями ----
  A.selTex = () => MC.Edit.sels().filter((p) => !p.bone && p.tex);
  A.setResAll = (res) => { const l = A.selTex(); l.forEach((p) => A.setRes(p, res)); return l.length; };
  A.rotateAll = (q) => { const l = A.selTex(); l.forEach((p) => { p.tex = MC.rotateTex(p.tex, q); MC.touchTex(p); }); return l.length; };
  A.flipAll = (horiz) => { const l = A.selTex(); l.forEach((p) => { p.tex = MC.flipTex(p.tex, horiz); MC.touchTex(p); }); return l.length; };
  A.applyAll = (img, faces) => { const l = A.selTex(); l.forEach((p) => A.applyToPart(p, img, faces || 'all')); return l.length; };
  // скопировать текстуру главной части на остальные выбранные (с подгонкой плотности пикселей)
  A.copyTexToSel = () => {
    const src = MC.Edit.selPart(); if (!src || src.bone) return 0; let n = 0;
    A.selTex().forEach((p) => { if (p === src) return; p.tex = MC.resample(src.tex, MC.resOf(p.tex) > MC.resOf(src.tex) ? MC.resOf(p.tex) : MC.resOf(src.tex)); p.color = src.color; MC.touchTex(p); n++; });
    return n;
  };

  /* ================= скин игрока (64×64 / 64×32) ================= */
  const BOX = {
    head: [0, 0, 8, 8, 8], hat: [32, 0, 8, 8, 8], body: [16, 16, 8, 12, 4], jacket: [16, 32, 8, 12, 4],
    rarm: [40, 16, 4, 12, 4], rsleeve: [40, 32, 4, 12, 4], larm: [32, 48, 4, 12, 4], lsleeve: [48, 48, 4, 12, 4],
    rleg: [0, 16, 4, 12, 4], rpants: [0, 32, 4, 12, 4], lleg: [16, 48, 4, 12, 4], lpants: [0, 48, 4, 12, 4],
  };
  const boxOf = (key, slim) => {
    const b = BOX[key].slice();
    if (slim && /arm|sleeve/.test(key)) { b[2] = 3; if (key === 'larm' || key === 'lsleeve') {} }
    return b;
  };
  const rects = (u, v, w, h, d) => ({ up: [u + d, v, w, d], down: [u + d + w, v, w, d], west: [u, v + d, d, h], south: [u + d, v + d, w, h], east: [u + d + w, v + d, d, h], north: [u + 2 * d + w, v + d, w, h] });
  const copyRect = (im, s, d, flip) => { for (let y = 0; y < s[3]; y++) for (let x = 0; x < s[2]; x++) Img.set(im, d[0] + x, d[1] + y, Img.get(im, s[0] + (flip ? s[2] - 1 - x : x), s[1] + y)); };
  const mirrorBox = (im, src, dst) => {
    const rs = rects(...src), rd = rects(...dst), map = { up: 'up', down: 'down', south: 'south', north: 'north', west: 'east', east: 'west' };
    for (const f in rd) copyRect(im, rs[map[f]], rd[f], true);
  };
  // привести к 64×64
  A.normSkin = (img) => {
    if (img.w !== 64 || (img.h !== 64 && img.h !== 32)) img = Img.resize(img, 64, Math.round((img.h / img.w) * 64) <= 40 ? 32 : 64);
    if (img.h === 64) return Img.clone(img);
    const o = Img.make(64, 64); o.data.set(img.data);
    mirrorBox(o, BOX.rarm, BOX.larm); mirrorBox(o, BOX.rleg, BOX.lleg);
    return o;
  };
  const alphaAny = (im, box) => { const r = rects(...box); for (const f in r) { const [x, y, w, h] = r[f]; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (Img.get(im, x + i, y + j)[3] > 20) return true; } return false; };
  const paintBox = (p, im, box) => { const r = rects(...box); for (const f in r) MC.drawToFace(p.tex, FI[f], im, ...r[f]); MC.touchTex(p); };
  // автоопределение тонких рук (на классических скинах правые 4 px справа от руки пусты)
  A.detectSlim = (im) => {
    const n = A.normSkin(im); let cnt = 0, tot = 0;
    for (let y = 20; y < 32; y++) for (let x = 50; x < 52; x++) { tot++; if (Img.get(n, x, y)[3] < 20) cnt++; }
    return cnt > tot * 0.9;
  };
  A.hasSkinParts = () => S.model.parts.some((p) => p.skin);

  const PLAYER = (slim) => {
    const ax = slim ? 5.5 : 6;
    return [
      { key: 'body', name: 'Тело', pos: [0, 18, 0], off: [0, 0, 0], size: [8, 12, 4], over: ['jacket', 'Куртка', 0.5] },
      { key: 'head', name: 'Голова', pos: [0, 24, 0], off: [0, 4, 0], size: [8, 8, 8], over: ['hat', 'Шапка', 1] },
      { key: 'larm', name: 'Рука Л', pos: [ax, 22, 0], off: [0, -4, 0], size: [slim ? 3 : 4, 12, 4], over: ['lsleeve', 'Рукав Л', 0.5] },
      { key: 'rarm', name: 'Рука П', pos: [-ax, 22, 0], off: [0, -4, 0], size: [slim ? 3 : 4, 12, 4], over: ['rsleeve', 'Рукав П', 0.5] },
      { key: 'lleg', name: 'Нога Л', pos: [2, 12, 0], off: [0, -6, 0], size: [4, 12, 4], over: ['lpants', 'Штаны Л', 0.5] },
      { key: 'rleg', name: 'Нога П', pos: [-2, 12, 0], off: [0, -6, 0], size: [4, 12, 4], over: ['rpants', 'Штаны П', 0.5] },
    ];
  };
  A.PLAYER_NAMES = { 'Тело': 'body', 'Голова': 'head', 'Рука Л': 'larm', 'Рука П': 'rarm', 'Нога Л': 'lleg', 'Нога П': 'rleg' };
  A.tagPlayer = (m) => m.parts.forEach((p) => { if (A.PLAYER_NAMES[p.name] && !p.skin) p.skin = A.PLAYER_NAMES[p.name]; });

  // новая модель игрока со скином
  A.playerFromSkin = (img, slim, name) => {
    const im = A.normSkin(img);
    const m = Mo.newModel(name || 'Игрок'); S.model = m;
    PLAYER(slim).forEach((d) => {
      const p = Mo.addPart({ name: d.name, pos: d.pos, off: d.off, size: d.size, skin: d.key, color: '#c58c5f' });
      paintBox(p, im, boxOf(d.key, slim));
      const [ok, on, grow] = d.over;
      if (alphaAny(im, boxOf(ok, slim))) {
        const o = Mo.addPart({ name: on, parent: p.id, pos: [0, 0, 0], off: d.off, size: d.size.map((s) => s + grow), skin: ok });
        o.tex = MC.makeTex('#000000'); MC.fillFace(o.tex, 0, [0, 0, 0, 0]); for (let f = 0; f < 6; f++) MC.fillFace(o.tex, f, [0, 0, 0, 0]);
        paintBox(o, im, boxOf(ok, slim));
      }
    });
    A.addPlayerAnims(m);
    return m;
  };
  // применить скин к текущей модели (части с тегом skin)
  A.applySkin = (img, slim) => {
    const im = A.normSkin(img); let n = 0;
    S.model.parts.forEach((p) => {
      if (!p.skin || !BOX[p.skin] || !p.tex) return;
      const hasSlim = slim != null ? slim : p.size[0] === 3;
      paintBox(p, im, boxOf(p.skin, hasSlim)); n++;
    });
    return n;
  };
  // сохранить скин: 64×64 PNG
  A.skinImage = () => {
    const out = Img.make(64, 64), tagged = S.model.parts.filter((p) => p.skin && BOX[p.skin] && p.tex);
    tagged.forEach((p) => {
      const slim = /arm|sleeve/.test(p.skin) && p.size[0] <= 3.5, r = rects(...boxOf(p.skin, slim)), res = MC.resOf(p.tex);
      for (const f in r) {
        const [x0, y0, w, h] = r[f];
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const c = MC.getPx(p.tex, FI[f], Math.min(res - 1, Math.floor(((x + 0.5) * res) / w)), Math.min(res - 1, Math.floor(((y + 0.5) * res) / h)));
          Img.set(out, x0 + x, y0 + y, c);
        }
      }
    });
    return { img: out, count: tagged.length };
  };
  A.addPlayerAnims = (m) => {
    const find = (n) => m.parts.find((p) => p.name === n);
    const clip = (name, len, list) => {
      const c = MC.A.newClip(name); c.length = len;
      list.forEach(([n, prop, a, b]) => { const p = find(n); if (!p) return; MC.A.setKey(c, p.id, prop, 0, a, 'smooth'); MC.A.setKey(c, p.id, prop, len / 2, b, 'smooth'); MC.A.setKey(c, p.id, prop, len, a, 'smooth'); });
      m.anims.push(c);
    };
    clip('walk', 1, [['Нога Л', 'rot', [32, 0, 0], [-32, 0, 0]], ['Нога П', 'rot', [-32, 0, 0], [32, 0, 0]], ['Рука Л', 'rot', [-32, 0, 0], [32, 0, 0]], ['Рука П', 'rot', [32, 0, 0], [-32, 0, 0]]]);
    clip('idle', 2, [['Рука Л', 'rot', [0, 0, 4], [0, 0, -4]], ['Рука П', 'rot', [0, 0, -4], [0, 0, 4]]]);
  };

  /* ================= картина ================= */
  const nearestRes = (n) => MC.RES.find((r) => r >= n) || 128;
  A.paintingSize = (img) => { // подобрать размер в блоках по пропорциям (до 4×4)
    const k = img.w / img.h; let best = [1, 1], bd = 1e9;
    for (let w = 1; w <= 4; w++) for (let h = 1; h <= 4; h++) { const d = Math.abs(w / h - k) + (w + h) * 0.001; if (d < bd) { bd = d; best = [w, h]; } }
    return best;
  };
  A.makePainting = (img, wb, hb, opts = {}) => {
    const T = MC.cam.target, cw = 16 * wb, ch = 16 * hb, frame = opts.frame !== false;
    const wood = opts.frameColor || '#7a5230';
    const bone = Mo.addPart({ name: opts.name || 'Картина', bone: true, pos: [Math.round(T[0]), 0, Math.round(T[2])] });
    const res = nearestRes(Math.min(128, Math.max(16, Math.max(img.w, img.h))));
    const cv = Mo.addPart({ name: 'Холст', parent: bone.id, pos: [0, ch / 2 + (frame ? 2 : 0), 0], size: [cw, ch, 1], color: '#cdbb94', res });
    MC.Edit.noise(cv.id, 0.04);
    MC.drawToFace(cv.tex, FI.south, img); MC.touchTex(cv);
    if (frame) {
      const fy = ch / 2 + 2, mk = (name, pos, size) => { const f = Mo.addPart({ name, parent: bone.id, pos, size, color: wood, res: 16 }); MC.Edit.noise(f.id, 0.16); };
      mk('Рамка верх', [0, fy + ch / 2 + 1, 0.5], [cw + 4, 2, 2]);
      mk('Рамка низ', [0, fy - ch / 2 - 1, 0.5], [cw + 4, 2, 2]);
      mk('Рамка лево', [cw / 2 + 1, fy, 0.5], [2, ch, 2]);
      mk('Рамка право', [-cw / 2 - 1, fy, 0.5], [2, ch, 2]);
    }
    return bone;
  };

  /* ================= музыкальный диск ================= */
  A.drawDiscFace = (res, o) => {
    const im = Img.make(res, res), vin = MC.hex2rgb(o.vinyl || '#16161c'), lab = MC.hex2rgb(o.label || '#d6403a');
    const labR = o.labelR || 0.31, hole = 0.045;
    for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
      const fx = (x + 0.5) / res, fy = (y + 0.5) / res, d = Math.hypot(fx - 0.5, fy - 0.5);
      let c;
      if (d > 0.5 || d < hole) c = [0, 0, 0, 0];
      else if (d < labR) {
        if (o.img) { const s = Img.get(o.img, Math.min(o.img.w - 1, Math.floor(((fx - 0.5) / labR / 2 + 0.5) * o.img.w)), Math.min(o.img.h - 1, Math.floor(((fy - 0.5) / labR / 2 + 0.5) * o.img.h))); c = s[3] < 20 ? [...lab, 255] : s; }
        else c = [...lab, 255];
        if (d < hole + 0.03 || Math.abs(d - labR) < 0.012) c = [Math.round(c[0] * 0.7), Math.round(c[1] * 0.7), Math.round(c[2] * 0.7), c[3]];
      } else {
        let k = 1 + 0.10 * Math.sin(d * 150) + 0.05 * Math.sin(d * 410);
        if (d > 0.47) k *= 1.25;
        const a = Math.atan2(fy - 0.5, fx - 0.5); // блик
        k += Math.max(0, Math.cos(a * 2 - 0.9) - 0.7) * 0.9 * (d > labR + 0.02 ? 1 : 0);
        c = [MC.clamp(vin[0] * k + 8 * (k - 1), 0, 255), MC.clamp(vin[1] * k + 8 * (k - 1), 0, 255), MC.clamp(vin[2] * k + 8 * (k - 1), 0, 255), 255];
      }
      Img.set(im, x, y, c);
    }
    return im;
  };
  A.makeDisc = (o = {}) => {
    const T = MC.cam.target, size = o.size || 16, res = o.res || 64;
    const p = Mo.addPart({ name: o.name || 'Диск', shape: 'cyl', pos: [Math.round(T[0]), size / 2 + 1, Math.round(T[2])], rot: [90, 0, 0], size: [size, 1, size], color: o.vinyl || '#16161c', res });
    const face = A.drawDiscFace(res, o);
    [FI.up, FI.down].forEach((f) => MC.drawToFace(p.tex, f, face));
    MC.fillFace(p.tex, FI.south, [...MC.hex2rgb(o.vinyl || '#16161c').map((v) => Math.round(v * 0.7)), 255]);
    MC.touchTex(p);
    return p;
  };

  /* ================= позы ================= */
  const norm = (n) => n;
  A.curPoseData = () => {
    const data = {};
    S.model.parts.forEach((p) => { const c = MC.Edit.curPose(p) || p; data[p.name] = { pos: c.pos.slice(), rot: c.rot.slice(), scl: c.scl.slice() }; });
    return data;
  };
  A.savePose = (name) => {
    const pose = { id: MC.uid(), name: name || 'Поза ' + ((S.model.poses || []).length + 1), data: A.curPoseData() };
    (S.model.poses = S.model.poses || []).push(pose);
    return pose;
  };
  // применить позу: в обычном режиме — к модели, в режиме записи — ключи в текущее время
  A.applyPose = (pose, opts = {}) => {
    let hit = 0, miss = 0; const clip = MC.A.clip();
    const keyMode = opts.keys || (S.animMode && clip);
    if (opts.keys && !clip) { MC.ui.toast('Сначала создайте анимацию'); return { hit: 0, miss: 0 }; }
    for (const name in pose.data) {
      const p = Mo.byName(name); if (!p) { miss++; continue; }
      hit++;
      const d = pose.data[name];
      ['pos', 'rot', 'scl'].forEach((k) => {
        if (!d[k]) return;
        if (keyMode && clip) MC.A.setKey(clip, p.id, k, S.time, d[k]); else p[k] = d[k].slice();
      });
    }
    return { hit, miss };
  };
  const PAIRS = [['Л', 'П'], ['L', 'R'], ['Left', 'Right'], ['left', 'right'], ['Лев', 'Прав'], ['лев', 'прав']];
  const swapMap = {}; PAIRS.forEach(([a, b]) => { swapMap[a] = b; swapMap[b] = a; });
  const swapRe = new RegExp('(?<![\\p{L}\\p{N}])(' + Object.keys(swapMap).join('|') + ')(?![\\p{L}\\p{N}])', 'gu');
  A.swapLR = (n) => n.replace(swapRe, (m) => swapMap[m] || m);
  const mir = (k, v) => (k === 'pos' ? [-v[0], v[1], v[2]] : k === 'rot' ? [v[0], -v[1], -v[2]] : v.slice());
  A.mirrorPoseData = (data) => {
    const out = {};
    for (const name in data) {
      const to = A.swapLR(name), d = {};
      for (const k in data[name]) d[k] = mir(k, data[name][k]);
      out[Mo.byName(to) || to === name ? to : name] = d;
    }
    return out;
  };
  A.exportPose = (pose) => IO.saveFile(IO.safe(pose.name) + '.mcpose.json', new Blob([JSON.stringify({ format: 'mcpose', name: pose.name, parts: pose.data })], { type: 'application/json' }));
  A.exportAllPoses = () => IO.saveFile(IO.safe(S.model.name) + '_poses.mcpose.json', new Blob([JSON.stringify({ format: 'mcpose', poses: (S.model.poses || []).map((p) => ({ name: p.name, parts: p.data })) })], { type: 'application/json' }));
  A.importPose = (obj) => {
    const list = obj.poses || [obj];
    list.forEach((q) => (S.model.poses = S.model.poses || []).push({ id: MC.uid(), name: q.name || 'Поза', data: q.parts || q.data || {} }));
    MC.commit(); MC.ui.toast('Поз импортировано: ' + list.length);
  };

  /* ================= инструменты анимации ================= */
  const cloneTracks = (t) => JSON.parse(JSON.stringify(t));
  A.dupClip = (clip) => { const c = { id: MC.uid(), name: clip.name + ' копия', length: clip.length, loop: clip.loop, tracks: cloneTracks(clip.tracks) }; S.model.anims.push(c); return c; };
  A.reverseClip = (clip) => {
    for (const id in clip.tracks) for (const k in clip.tracks[id]) { clip.tracks[id][k].forEach((q) => (q.t = Math.round((clip.length - q.t) * 100) / 100)); clip.tracks[id][k].sort((a, b) => a.t - b.t); }
  };
  A.scaleClip = (clip, f) => {
    clip.length = Math.max(0.1, Math.round(clip.length * f * 100) / 100);
    for (const id in clip.tracks) for (const k in clip.tracks[id]) clip.tracks[id][k].forEach((q) => (q.t = Math.round(q.t * f * 100) / 100));
  };
  A.loopFix = (clip) => {
    for (const id in clip.tracks) for (const k in clip.tracks[id]) {
      const ks = clip.tracks[id][k]; if (!ks.length) continue;
      if (ks[ks.length - 1].t < clip.length - 0.005) MC.A.setKey(clip, id, k, clip.length, ks[0].v, ks[0].i);
      else ks[ks.length - 1].v = ks[0].v.slice();
    }
  };
  A.mirrorClip = (clip) => {
    const out = {};
    for (const id in clip.tracks) {
      const p = Mo.part(id); if (!p) continue;
      const q = Mo.byName(A.swapLR(p.name)) || p;
      const tr = {}; for (const k in clip.tracks[id]) tr[k] = clip.tracks[id][k].map((s) => ({ t: s.t, v: mir(k, s.v), i: s.i }));
      out[q.id] = tr;
    }
    clip.tracks = out;
  };
  A.sampleFrame = (clip, t) => {
    const fr = {};
    for (const id in clip.tracks) { fr[id] = {}; for (const k in clip.tracks[id]) { const v = MC.A.sample(clip.tracks[id][k], t); if (v) fr[id][k] = v.slice(); } }
    return fr;
  };
  A.pasteFrame = (clip, fr, t) => { let n = 0; for (const id in fr) if (Mo.part(id)) for (const k in fr[id]) { MC.A.setKey(clip, id, k, t, fr[id][k]); n++; } return n; };
  A.exportAnim = (clip) => {
    const tracks = {};
    for (const id in clip.tracks) { const p = Mo.part(id); if (p) tracks[p.name] = clip.tracks[id]; }
    return IO.saveFile(IO.safe(clip.name) + '.mcanim.json', new Blob([JSON.stringify({ format: 'mcanim', name: clip.name, length: clip.length, loop: clip.loop, tracks })], { type: 'application/json' }));
  };
  A.importAnim = (obj) => {
    const c = MC.A.newClip(obj.name || 'импорт'); c.length = obj.length || 1; c.loop = obj.loop !== false;
    let miss = 0, ok = 0;
    for (const name in obj.tracks || {}) {
      const p = Mo.byName(name); if (!p) { miss++; continue; } ok++;
      c.tracks[p.id] = JSON.parse(JSON.stringify(obj.tracks[name]));
    }
    c.name = Mo.uniqueName ? c.name : c.name;
    S.model.anims.push(c); S.animId = c.id; MC.commit();
    MC.ui.toast('Анимация «' + c.name + '»: частей ' + ok + (miss ? ', не найдено ' + miss : ''));
  };
})();
