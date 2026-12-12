/* Minecraft Studio — интерфейс: тулбар, док, панели, меню */
(function () {
  'use strict';
  const MC = window.MC, S = MC.S, Mo = MC.M, E = MC.Edit, IO = MC.IO, A = MC.Assets, AI = MC.AI;
  // replaceChildren не должен печатать "null" для пустых элементов
  const _rc = Element.prototype.replaceChildren;
  Element.prototype.replaceChildren = function (...k) { return _rc.apply(this, k.flat(9).filter((c) => c != null && c !== false)); };
  const U = (MC.ui = { panel: null, joy: [0, 0], vert: 0, hideHelpers: false, fields: [] });
  const $ = (s) => document.querySelector(s);

  /* ---------- мелкие помощники ---------- */
  function h(tag, a, ...kids) {
    const e = document.createElement(tag);
    for (const k in a || {}) {
      const v = a[k]; if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k === 'dataset') Object.assign(e.dataset, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') e.innerHTML = v;
      else if (k in e && k !== 'list') { try { e[k] = v; } catch (_) { e.setAttribute(k, v); } }
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(9).forEach((c) => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); });
    return e;
  }
  U.h = h;
  U.toast = (msg) => { const d = h('div', null, msg); $('#toast').append(d); setTimeout(() => d.remove(), 3700); };
  U.hint = (msg) => { const e = $('#hint'); e.textContent = msg; e.classList.add('show'); clearTimeout(U._ht); U._ht = setTimeout(() => e.classList.remove('show'), 2400); };
  const fmt = MC.fmt;
  U.copy = async (text) => {
    try { await navigator.clipboard.writeText(text); U.toast('Скопировано'); return true; } catch (e) {}
    try { const t = h('textarea', { value: text, style: { position: 'fixed', opacity: 0 } }); document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); if (ok) { U.toast('Скопировано'); return true; } } catch (e) {}
    U.modal('Скопируйте вручную', h('div', null, h('textarea', { class: 'mi code', rows: 14, value: text, onfocus: (ev) => ev.target.select() })));
    return false;
  };

  /* ---------- модальные окна (стек) ---------- */
  let zTop = 20;
  U.modal = (title, body, opts = {}) => {
    const ovl = h('div', { class: 'ovl', style: { zIndex: ++zTop } });
    const close = () => { ovl.remove(); if (opts.onClose) opts.onClose(); };
    const dlg = h('div', { class: 'dlg' + (opts.full ? ' full' : '') }, h('h2', null, h('span', null, title), h('button', { class: 'x', onclick: close }, '✖')), h('div', { class: 'body' }, body));
    ovl.append(dlg);
    ovl.addEventListener('pointerdown', (e) => { if (e.target === ovl && !opts.full) close(); });
    $('#app').append(ovl);
    return { close, dlg, ovl, body: dlg.querySelector('.body') };
  };
  U.prompt = (title, def, okText) => new Promise((res) => {
    let m, done = false;
    const fin = (v) => { if (done) return; done = true; res(v); m.close(); };
    const inp = h('input', { class: 'mi', value: def || '', onkeydown: (e) => { if (e.key === 'Enter') fin(inp.value.trim() || null); } });
    m = U.modal(title, h('div', null, inp, h('div', { class: 'row' }, h('button', { class: 'mc grn', onclick: () => fin(inp.value.trim() || null) }, okText || 'ОК'), h('button', { class: 'mc', onclick: () => fin(null) }, 'Отмена'))), { onClose: () => { if (!done) { done = true; res(null); } } });
    setTimeout(() => { inp.focus(); inp.select(); }, 60);
  });
  U.confirm = (text, okText) => new Promise((res) => {
    let m, done = false; const fin = (v) => { if (done) return; done = true; res(v); m.close(); };
    m = U.modal('Подтвердите', h('div', null, h('p', null, text), h('div', { class: 'row' }, h('button', { class: 'mc red', onclick: () => fin(true) }, okText || 'Да'), h('button', { class: 'mc', onclick: () => fin(false) }, 'Отмена'))), { onClose: () => { if (!done) { done = true; res(false); } } });
  });
  U.popup = (anchor, items) => {
    const r = anchor.getBoundingClientRect(), app = $('#app').getBoundingClientRect();
    const veil = h('div', { style: { position: 'absolute', inset: 0, zIndex: 14 }, onpointerdown: () => { veil.remove(); pop.remove(); } });
    const pop = h('div', { class: 'popup', style: { zIndex: 15, top: Math.min(r.bottom - app.top + 6, app.height - 60) + 'px', left: Math.max(6, Math.min(r.left - app.left, app.width - 220)) + 'px' } },
      items.map(([label, fn]) => h('button', { class: 'mc sm', onclick: () => { veil.remove(); pop.remove(); fn(); } }, label)));
    $('#app').append(veil, pop);
  };

  /* ---------- верхняя панель ---------- */
  const tb = (icon, label, onclick, cls) => h('button', { class: 'tb ' + (cls || ''), onclick }, h('span', { class: 'i' }, icon), label ? h('span', { class: 'l' }, label) : null);
  const toolBtns = {};
  U.setTool = (t) => {
    S.tool = t; if (t === 'paint' && S.playMode) MC.Script.stop();
    for (const k in toolBtns) toolBtns[k].classList.toggle('on', k === t);
    $('#paintbar').hidden = t !== 'paint'; if (t === 'paint' && U.drawPaintbar) U.drawPaintbar();
    if (U.updatePartbar) U.updatePartbar();
    if (U.updateBoxbar) U.updateBoxbar();
    U.hint({ select: 'Коснитесь части, чтобы выбрать', move: 'Тяните стрелки в любую сторону — перемещение', rotate: 'Тяните цветные кольца — поворот', scale: 'Тяните кружки на концах — размер с одной стороны', paint: 'Рисуйте пальцем прямо по модели', box: '' }[t] || '');
  };

  /* ---------- шаги привязки (с выбором своего значения) ---------- */
  const fmtN = (v) => (v > 0 ? String(Math.round(v * 1000) / 1000) : 'своб');
  U.syncSnap = () => {
    if (!U.snapBtn) return;
    U.snapBtn.querySelector('.l').innerHTML = 'Шаг <small>' + fmtN(S.snapPos) + '</small>';
    U.rotBtn.querySelector('.l').innerHTML = 'Угол <small>' + (S.snapRot > 0 ? fmtN(S.snapRot) + '°' : 'своб') + '</small>';
  };
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  U.syncCam = () => {
    if (!U.flyBtn) return;
        U.flyBtn.querySelector('.l').textContent = (S.camLock ? '🔒 ' : '') + (MC.cam.fly ? 'Полёт' : 'Орбита');
    U.flyBtn.classList.toggle('on', !!MC.cam.fly || !!S.camLock);
  };
  // меню камеры: режим, закрепить, зум, скорость
  U.camPopup = () => {
    const fs = S.flySpeed || 1, presets = [0.25, 0.5, 1, 2, 4];
    const upd = () => { U.syncCam(); };
    U.popup(U.flyBtn, [
      [(MC.cam.fly ? '● ' : '○ ') + 'Полёт (взгляд на месте)', () => { MC.setFly(true); upd(); }],
      [(!MC.cam.fly ? '● ' : '○ ') + 'Орбита (вокруг точки)', () => { MC.setFly(false); upd(); }],
      [(S.camLock ? '🔒 Камера закреплена — открепить' : '🔓 Закрепить камеру'), () => { S.camLock = !S.camLock; upd(); U.toast(S.camLock ? 'Камера закреплена: пальцы, джойстик и ▲▼ её не двигают' : 'Камера свободна'); }],
      [(S.noZoom ? '☐' : '☑') + ' Зум пальцами и колесом', () => { S.noZoom = !S.noZoom; save('mcs.nozoom', S.noZoom ? '1' : '0'); U.toast(S.noZoom ? 'Приближение камеры выключено' : 'Приближение камеры включено'); }],
      ['⚡ Скорость полёта: ×' + fs + ' — изменить…', async () => {
        const t = await U.prompt('Скорость полёта (число, например 0.3 или 3; 1 — обычная)', String(fs));
        const n = parseFloat(String(t == null ? '' : t).replace(',', '.'));
        if (isFinite(n) && n > 0 && n <= 50) { S.flySpeed = n; save('mcs.flySpeed', n); U.toast('Скорость полёта ×' + n); } else if (t != null) U.toast('Нужно число от 0.01 до 50');
      }],
      ...presets.map((v) => [(fs === v ? '● ' : '   ') + '×' + v, () => { S.flySpeed = v; save('mcs.flySpeed', v); }])
    ]);
  };
  U.snapPopup = (kind, anchor) => {
    const pos = kind === 'pos', vals = pos ? [0.1, 0.25, 0.5, 1, 2, 4, 8, 16] : [1, 5, 15, 22.5, 45, 90];
    const set = (v) => { if (pos) S.snapPos = v; else S.snapRot = v; U.syncSnap(); if (U.panel === 'props') renderPanel(); };
    const cur = pos ? S.snapPos : S.snapRot;
    const items = vals.map((v) => [(v === cur ? '● ' : '') + v + (pos ? '' : '°'), () => set(v)]);
    items.push([(cur === 0 ? '● ' : '') + 'Свободно', () => set(0)]);
    items.push([(cur > 0 && !vals.includes(cur) ? '● ' : '') + 'Свой…' + (cur > 0 && !vals.includes(cur) ? ' (' + fmtN(cur) + ')' : ''), async () => {
      const v = await U.prompt(pos ? 'Свой шаг перемещения/размера (например 0.05 или 0.3)' : 'Свой шаг угла в градусах (например 10)', String(cur || (pos ? 0.2 : 10)));
      const n = parseFloat(String(v == null ? '' : v).replace(',', '.'));
      if (isFinite(n) && n > 0) set(n); else if (v != null) U.toast('Нужно число больше нуля');
    }]);
    U.popup(anchor, items);
  };

  /* ---------- нижняя панель выбранной части ---------- */
  // выбор плотности пикселей (меньше пиксель = больше разрешение); меняет все выбранные части
  U.resSelect = (cur, onDone, style) => {
    const opts = MC.RES.concat(MC.RES.includes(cur) ? [] : [cur]).sort((a, b) => a - b);
    const s = h('select', { class: 'mi', style: style || {}, onchange: async (e) => {
      let v = e.target.value;
      if (v === 'own') { const t = await U.prompt('Свой размер: пикселей на грань (2…256). Меньше число — крупнее пиксель, больше — мельче.', String(cur)); const n = Math.round(parseFloat(String(t == null ? '' : t).replace(',', '.'))); if (!(n >= 2 && n <= 256)) { e.target.value = cur; if (t != null) U.toast('Нужно число от 2 до 256'); return; } v = n; }
      const n = A.setResAll(+v); MC.commit(); U.toast('Пикселей на грань: ' + v + (n > 1 ? ' · частей: ' + n : '')); if (onDone) onDone();
    } }, opts.map((r) => h('option', { value: r, selected: r === cur }, r + '×' + r)), h('option', { value: 'own' }, 'Свой…'));
    return s;
  };
  U.updateBoxbar = () => {
    const el = $('#boxbar'); if (!el) return;
    el.hidden = S.tool !== 'box' || S.playMode;
    if (el.hidden) return;
    const n = MC.sels().length;
    el.replaceChildren(h('span', { class: 'bt' }, 'Рамка: тяните, чтобы выбрать' + (n ? ' · выбрано ' + n : '')),
      h('button', { class: 'mc sm' + (S.boxAdd ? ' blue' : ''), onclick: () => { S.boxAdd = !S.boxAdd; U.updateBoxbar(); } }, S.boxAdd ? '+ Добавлять: ВКЛ' : '+ Добавлять'),
      h('button', { class: 'mc sm', onclick: () => { MC.selectMany(S.model.parts.map((q) => q.id)); } }, 'Все'),
      h('button', { class: 'mc sm', onclick: () => MC.select(null) }, 'Снять'),
      h('button', { class: 'mc sm grn', onclick: () => U.setTool(MC.sels().length ? 'move' : 'select') }, 'Готово'));
  };
  U.updatePartbar = () => {
    const el = $('#partbar'); if (!el) return;
    const p = E.selPart(), n = MC.sels().length;
    el.hidden = !(p && S.tool !== 'paint' && !S.playMode && !MC.Script.rt);
    if (el.hidden) return;
    const sp = S.space === 'local', kids = [];
    if (p) kids.push(h('span', { class: 'pn' }, n > 1 ? 'Выбрано: ' + n : p.name),
      tb('⧉', 'Копия', () => E.dup()), tb('📦', 'Группа', () => E.group()),
      tb(sp ? '🧭' : '🌍', sp ? 'Локально' : 'Мир', () => { S.space = sp ? 'world' : 'local'; try { localStorage.setItem('mcs.space', S.space); } catch (e) {} U.updatePartbar(); U.toast(S.space === 'local' ? 'Стрелки идут по осям части (как она повёрнута)' : 'Стрелки идут по осям мира'); }),
      tb('🎯', 'Фокус', () => IO.focusSel()), tb('🗑', 'Удалить', () => E.del(), ''));
    el.replaceChildren(...kids);
  };
  function buildTop() {
    const gm = $('#g-main'), gt = $('#g-tools');
    gm.replaceChildren(tb('☰', '', () => U.menu(), 'sq'), U.undoBtn = tb('↶', '', () => MC.H.undo(), 'sq'), U.redoBtn = tb('↷', '', () => MC.H.redo(), 'sq'));
    const mk = (id, icon, label) => (toolBtns[id] = tb(icon, label, () => U.setTool(id)));
    U.playBtn = tb('▶', 'Игра', () => (MC.Script.rt ? MC.Script.stop() : MC.Script.start()), '');
    U.partBtn = tb('🧊', 'Часть', () => U.popup(U.partBtn, [
      ['▪ Куб', () => E.add('cube')], ['⬤ Цилиндр / диск', () => E.add('cyl')], ['🦴 Кость (группа)', () => E.add('bone')],
      ['🖼 Картина…', () => A.paintingDialog()], ['💿 Музыкальный диск…', () => A.discDialog()], ['🧍 Игрок со скином…', () => A.skinDialog()],
    ]));
    gt.replaceChildren(mk('select', '⌖', 'Выбор'), mk('box', '⬚', 'Рамка'), mk('move', '✥', 'Двигать'), mk('scale', '⤢', 'Размер'), mk('rotate', '⟳', 'Поворот'), mk('paint', '🖌', 'Краска'),
      h('div', { class: 'sep' }),
      U.snapBtn = tb('📏', 'Шаг', () => U.snapPopup('pos', U.snapBtn)), U.rotBtn = tb('⟲', 'Угол', () => U.snapPopup('rot', U.rotBtn)),
      U.flyBtn = tb('🕊', 'Камера', () => U.camPopup()),
      tb('🎯', 'Фокус', () => IO.focusSel()),
      h('div', { class: 'sep' }), U.partBtn, tb('🎨', 'Текстура', () => A.openForSelection()), U.playBtn);
    U.syncSnap(); U.syncCam();
    U.setTool(S.tool);
  }

  /* ---------- док ---------- */
  const DOCK = [['tree', '🌲', 'Дерево'], ['props', '⚙', 'Свойства'], ['scripts', '📜', 'Scripts'], ['anim', '🎞', 'Anim'], ['ai', '✨', 'ИИ']];
  function buildDock() {
    $('#dock').replaceChildren(...DOCK.map(([id, i, l]) => h('button', { class: 'dk', dataset: { id }, onclick: () => U.openPanel(id) }, h('span', { class: 'i' }, i), h('span', { class: 'l' }, l))));
  }
  U.openPanel = (id) => {
    if (U.panel === id) id = null;
    U.panel = id; S.animMode = id === 'anim'; if (id !== 'anim') S.animPlaying = false;
    document.body.classList.toggle('panel-open', !!id);
    document.querySelectorAll('.dk').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    renderPanel(); U.updateShift();
  };
  U.updateShift = () => {
    const W = $('#stage').clientWidth, el = U.panel ? $('#panel') : $('#dock');
    MC.R.shiftTarget = Math.max(0, W - el.getBoundingClientRect().left);
  };
  const closePanel = () => U.openPanel(U.panel);
  const sheet = (title, ...body) => [h('h3', null, h('span', null, title), h('button', { class: 'x', onclick: closePanel }, '✖')), h('div', { class: 'body' }, ...body)];

  function renderPanel() {
    const el = $('#panel');
    if (!U.panel) { el.hidden = true; el.replaceChildren(); return; }
    const old = el.querySelector('.body'), keep = old ? old.scrollTop : 0;
    U.fields = [];
    const fn = { tree: Tree, props: Props, scripts: Scripts, anim: Anim, ai: AIp }[U.panel];
    el.replaceChildren(...fn());
    el.hidden = false;
    const nb = el.querySelector('.body'); if (nb) nb.scrollTop = keep;
  }
  U.render = renderPanel;
  const soft = () => { MC.H.push(); MC.touch(); MC.emit('live'); };
  const numField = (get, set, step) => {
    const inp = h('input', { type: 'number', class: 'mi', step: 'any', inputMode: 'decimal', value: fmt(get()), onchange: () => { const v = parseFloat(inp.value); if (isFinite(v)) { set(v); soft(); } inp.value = fmt(get()); } });
    U.fields.push({ inp, get }); return inp;
  };
  const vec3 = (label, get, set, step) => h('div', { class: 'row v3' }, h('label', null, label), [0, 1, 2].map((i) => numField(() => get()[i], (v) => { const a = get().slice(); a[i] = v; set(a); }, step)));

  /* ---------- дерево ---------- */
  function Tree() {
    const { list, depth } = Mo.ordered();
    const rows = list.map((p) => h('div', { class: 'node' + (MC.sels().includes(p.id) ? ' sel' : ''), style: { marginLeft: depth[p.id] * 14 + 'px' }, onclick: () => MC.select(p.id) },
      h('span', { class: 'chk', onclick: (e) => { e.stopPropagation(); MC.toggleSel(p.id); } }, MC.sels().includes(p.id) ? '☑' : '☐'),
      p.bone ? h('span', null, '🦴') : p.shape === 'cyl' ? h('span', null, '⬤') : h('span', { class: 'swatch', style: { background: p.color } }),
      h('span', { class: 'nm' }, p.name),
      h('span', { class: 'eye', onclick: (e) => { e.stopPropagation(); p.visible = !p.visible; MC.commit(); } }, p.visible ? '👁' : '✕')));
    return sheet('Дерево — ' + S.model.name,
      h('div', { class: 'row' }, h('button', { class: 'mc sm', onclick: () => E.add('cube') }, '+ Куб'), h('button', { class: 'mc sm', onclick: () => E.add('cyl') }, '+ Цилиндр'), h('button', { class: 'mc sm', onclick: () => E.add('bone') }, '+ Кость')),
      rows.length ? rows : h('p', { class: 'hint' }, 'Пусто. Добавьте часть кнопкой выше.'),
      h('p', { class: 'hint' }, '☐ слева — отметить несколько частей. Или инструмент «Рамка» в верхней панели.'), h('p', { class: 'hint' }, 'Кость — невидимая группа: всё, что внутри неё, двигается и поворачивается вместе. Чтобы вложить часть, откройте «Свойства» → «Родитель».'));
  }

  /* ---------- свойства ---------- */
  function Props() {
    const p = E.selPart();
    if (!p) return sheet('Свойства', h('p', { class: 'hint' }, 'Ничего не выбрано. Коснитесь части на экране или в «Дереве».'),
      h('div', { class: 'sect' }, 'Привязка'), snapRows());
    const clip = S.animMode ? MC.A.clip() : null;
    const pose = () => E.curPose(p) || p;
    const kids = [];
    if (MC.sels().length > 1) kids.push(h('p', { class: 'hint', style: { color: '#ffd37a' } }, 'Выбрано частей: ' + MC.sels().length + '. Эти поля меняют только «' + p.name + '». Двигать, вращать и менять размер всех сразу — стрелками, кольцами и кружками на экране.'));
    kids.push(h('div', { class: 'row' }, h('label', null, 'Имя'), h('input', { class: 'mi', value: p.name, onchange: (e) => { p.name = Mo.uniqueName(e.target.value.trim() || 'Часть', p.id); MC.commit(); } })));
    const opts = [h('option', { value: '' }, '— нет —')];
    Mo.ordered().list.forEach((q) => { if (q.id !== p.id && !Mo.isDesc(q.id, p.id)) opts.push(h('option', { value: q.id, selected: q.id === p.parent }, q.name)); });
    kids.push(h('div', { class: 'row' }, h('label', null, 'Родитель'), h('select', { class: 'mi', onchange: (e) => { Mo.setParent(p.id, e.target.value || null); MC.commit(); } }, opts)));
    kids.push(h('div', { class: 'row' }, h('label', null, 'Видимость'), h('input', { type: 'checkbox', checked: p.visible, onchange: (e) => { p.visible = e.target.checked; MC.commit(); } })));
    if (clip) kids.push(h('p', { class: 'hint', style: { color: '#ff9d9d' } }, '● Запись: правки позиции/поворота/масштаба станут ключами анимации «' + clip.name + '» (t=' + fmt(S.time) + ').'));
    kids.push(h('div', { class: 'sect' }, 'Положение'));
    kids.push(vec3('Позиция', () => pose().pos, (v) => E.setProp(p, 'pos', v)));
    kids.push(vec3('Поворот°', () => pose().rot, (v) => E.setProp(p, 'rot', v), 5));
    if (clip || p.scl.some((v) => v !== 1)) kids.push(vec3('Масштаб', () => pose().scl, (v) => E.setProp(p, 'scl', v), 0.1));
    if (!p.bone) {
      kids.push(h('div', { class: 'sect' }, 'Форма'));
      kids.push(h('div', { class: 'row' }, h('label', null, 'Тип'), h('select', { class: 'mi', onchange: (e) => { p.shape = e.target.value; MC.commit(); } }, h('option', { value: 'box', selected: p.shape !== 'cyl' }, 'Куб'), h('option', { value: 'cyl', selected: p.shape === 'cyl' }, 'Цилиндр / диск'))));
      kids.push(vec3('Размер', () => p.size, (v) => (p.size = v.map((q) => Math.max(0.01, q)))));
      kids.push(vec3('Центр ±', () => p.off, (v) => (p.off = v)));
      kids.push(h('p', { class: 'hint' }, '«Центр» — смещение кубика от шарнира (точки вращения). Рука: размер 4×12×4, центр 0, −4, 0 — тогда она качается от плеча.'));
      kids.push(h('div', { class: 'sect' }, 'Текстура и цвет'));
      const res = MC.resOf(p.tex), nSel = A.selTex().length;
      kids.push(h('div', { class: 'row' }, h('label', null, 'Цвет'), h('input', { type: 'color', value: p.color, onchange: (e) => { A.selTex().forEach((q) => E.fillPart(q.id, e.target.value)); MC.commit(); } }), h('button', { class: 'mc sm', onclick: () => { A.selTex().forEach((q) => E.noise(q.id, 0.07)); MC.commit(); } }, 'Шум')));
      kids.push(h('div', { class: 'row' }, h('label', null, 'Пикселей'), U.resSelect(res, () => renderPanel())));
      kids.push(h('p', { class: 'hint' }, 'Размер пикселя в текстуре: чем число больше, тем мельче пиксели и тоньше рисунок (рисунок при смене сохраняется). ' + (nSel > 1 ? 'Цвет, шум, пиксели, поворот — для всех ' + nSel + ' выбранных частей.' : '')));
      kids.push(h('div', { class: 'row' }, h('label', null, 'Текстура'),
        h('button', { class: 'mc sm', title: 'Повернуть на 90° по часовой', onclick: () => { A.rotateAll(1); MC.commit(); } }, '⟳ 90°'),
        h('button', { class: 'mc sm', title: 'Повернуть на 90° против часовой', onclick: () => { A.rotateAll(-1); MC.commit(); } }, '⟲ 90°'),
        h('button', { class: 'mc sm', title: 'Зеркало', onclick: () => { A.flipAll(true); MC.commit(); } }, '↔'),
        h('button', { class: 'mc sm', title: 'Зеркало', onclick: () => { A.flipAll(false); MC.commit(); } }, '↕')));
      if (nSel > 1) kids.push(h('div', { class: 'row' }, h('button', { class: 'mc sm grn', onclick: () => { const n = A.copyTexToSel(); MC.commit(); U.toast('Текстура «' + p.name + '» скопирована на ' + n + ' ч.'); } }, '📋 Эту текстуру — на все выбранные')));
      kids.push(texPreview(p));
      kids.push(h('div', { class: 'row' }, h('button', { class: 'mc sm grn', onclick: () => A.editAtlas(p) }, '🎨 Мастерская (все грани)'), h('button', { class: 'mc sm', onclick: () => IO.pickFile('image/*', (f) => A.imageDialog(f)) }, '📥 Из файла')));
    }
    kids.push(h('div', { class: 'sect' }, 'Привязка'), snapRows());
    kids.push(h('div', { class: 'row' }, h('button', { class: 'mc sm', onclick: () => E.dup() }, '⧉ Копия'), h('button', { class: 'mc sm red', onclick: () => E.del() }, '🗑 Удалить')));
    return sheet('Свойства — ' + p.name, ...kids);
  }
  function snapRows() {
    const sel = (cur, vals, on) => h('select', { class: 'mi', onchange: (e) => on(+e.target.value) }, vals.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
    return h('div', null,
      h('div', { class: 'row' }, h('label', null, 'Шаг'), sel(S.snapPos, [[0, 'свободно'], [0.1, '0.1'], [0.25, '0.25'], [0.5, '0.5'], [1, '1 px'], [2, '2 px'], [4, '4 px'], [8, '8 px'], [16, '1 блок']].concat([[0, 0], [0.1, 0], [0.25, 0], [0.5, 0], [1, 0], [2, 0], [4, 0], [8, 0], [16, 0]].some(([v]) => v === S.snapPos) || S.snapPos === 0 ? [] : [[S.snapPos, String(S.snapPos) + ' (свой)']]), (v) => { S.snapPos = v; U.syncSnap(); })),
      h('div', { class: 'row' }, h('label', null, 'Угол'), sel(S.snapRot, [[0, 'свободно'], [1, '1°'], [5, '5°'], [15, '15°'], [22.5, '22.5°'], [45, '45°'], [90, '90°']].concat([1, 5, 15, 22.5, 45, 90].includes(S.snapRot) || S.snapRot === 0 ? [] : [[S.snapRot, S.snapRot + '° (свой)']]), (v) => { S.snapRot = v; U.syncSnap(); })));
  }
  // мини-развёртка: нажмите на грань, чтобы править её в мастерской
  function texPreview(p) {
    const res = MC.resOf(p.tex), wrap = h('div', { class: 'faces' });
    MC.FACES.forEach((f, i) => {
      const c = document.createElement('canvas'); c.width = c.height = res;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(MC.faceImg(p.tex, i).data), res, res), 0, 0);
      wrap.append(h('div', { class: 'face', onclick: () => A.editFace(p, i) }, c, h('small', null, MC.FACE_RU[f.name])));
    });
    return wrap;
  }

  /* ---------- скрипты ---------- */
  U.curScript = null;
  function Scripts() {
    const list = S.model.scripts;
    let cur = list.find((s) => s.id === U.curScript) || list[0] || null; U.curScript = cur ? cur.id : null;
    const kids = [];
    kids.push(h('div', { class: 'row' },
      h('button', { class: 'mc sm ' + (MC.Script.rt ? 'red' : 'grn'), onclick: () => (MC.Script.rt ? MC.Script.stop() : MC.Script.start()) }, MC.Script.rt ? '■ Стоп' : '▶ Игра'),
      h('button', { class: 'mc sm', onclick: async () => { const n = await U.prompt('Название скрипта', 'script ' + (list.length + 1)); if (n) { const s = { id: MC.uid(), name: n, code: '// ' + n + '\n' }; list.push(s); U.curScript = s.id; MC.commit(); } } }, '+ Новый'),
      cur ? h('button', { class: 'mc sm red', onclick: async () => { if (await U.confirm('Удалить скрипт «' + cur.name + '»?')) { S.model.scripts = list.filter((s) => s !== cur); MC.commit(); } } }, '🗑') : null));
    if (list.length) kids.push(h('div', { class: 'row' }, h('select', { class: 'mi', onchange: (e) => { U.curScript = e.target.value; renderPanel(); } }, list.map((s) => h('option', { value: s.id, selected: s === cur }, s.name)))));
    if (cur) {
      kids.push(h('textarea', { class: 'mi code', rows: 14, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', value: cur.code, oninput: (e) => { cur.code = e.target.value; }, onblur: () => { MC.H.push(); MC.touch(); },
        onkeydown: (e) => { if (e.key === 'Tab') { e.preventDefault(); const t = e.target, s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); cur.code = t.value; } } }));
      kids.push(h('div', { class: 'row' }, h('label', null, 'Шаблон'), h('select', { class: 'mi', onchange: (e) => { if (e.target.value && MC.Script.templates[e.target.value]) { cur.code = MC.Script.templates[e.target.value]; MC.commit(); } } }, h('option', { value: '' }, '— вставить —'), Object.keys(MC.Script.templates).map((k) => h('option', { value: k }, k)))));
    } else kids.push(h('p', { class: 'hint' }, 'Скриптов нет. Нажмите «+ Новый».'));
    const con = h('div', { class: 'console', id: 'con' });
    kids.push(h('div', { class: 'sect' }, 'Консоль'), con, h('div', { class: 'row' }, h('button', { class: 'mc sm', onclick: () => MC.Script.clear() }, 'Очистить')));
    kids.push(h('p', { class: 'hint' }, 'JavaScript. Доступно: part("Имя") с pos / rot / scl / visible, onUpdate((dt,t)=>…), onClick("Имя", fn), play("анимация", {loop, speed}), stop(), beep(герц, сек), print(…). Скрипты работают в режиме «▶ Игра».'));
    setTimeout(drawConsole, 0);
    return sheet('Скрипты', ...kids);
  }
  function drawConsole() { const c = $('#con'); if (!c) return; c.replaceChildren(...MC.Script.log.map((l) => h('div', { class: l.kind }, l.text))); c.scrollTop = c.scrollHeight; }

  /* ---------- анимация и позы ---------- */
  U.timeLabel = null; U.frameClip = null;
  const IT = [['linear', 'линейно'], ['smooth', 'плавно'], ['step', 'ступенью']];
  function Anim() {
    const m = S.model, clip = MC.A.clip(), kids = [];
    kids.push(h('p', { class: 'hint', style: { color: '#ff9d9d', margin: '0 0 4px' } }, '● Запись включена, пока открыта эта панель: двигайте/вращайте части — ключи создаются сами.'));
    kids.push(h('div', { class: 'row' },
      h('select', { class: 'mi', style: { flex: 1 }, onchange: (e) => { S.animId = e.target.value; S.time = 0; renderPanel(); } }, m.anims.length ? m.anims.map((a) => h('option', { value: a.id, selected: clip && a.id === clip.id }, a.name)) : h('option', null, '— нет анимаций —')),
      h('button', { class: 'mc sm grn', onclick: async () => { const n = await U.prompt('Название анимации', 'anim ' + (m.anims.length + 1)); if (n) { const c = MC.A.newClip(n); m.anims.push(c); S.animId = c.id; S.time = 0; MC.commit(); } } }, '+')));
    if (!clip) { kids.push(h('p', { class: 'hint' }, 'Создайте анимацию кнопкой «+», затем двигайте части — движение запишется. Можно сразу взять шаблон ходьбы из «Человек»/«Крипер».')); }
    else {
      kids.push(h('div', { class: 'row' }, h('label', null, 'Имя'), h('input', { class: 'mi', value: clip.name, onchange: (e) => { clip.name = e.target.value.trim() || clip.name; MC.commit(); } })));
      kids.push(h('div', { class: 'row' }, h('label', null, 'Длина, с'), h('input', { type: 'number', class: 'mi', step: 0.1, min: 0.1, value: clip.length, onchange: (e) => { clip.length = Math.max(0.1, parseFloat(e.target.value) || 1); S.time = Math.min(S.time, clip.length); soft(); renderPanel(); } }),
        h('label', { style: { flex: '0 0 auto' } }, 'цикл'), h('input', { type: 'checkbox', checked: clip.loop, onchange: (e) => { clip.loop = e.target.checked; soft(); } })));
      U.timeLabel = h('span', null, fmt(S.time) + ' / ' + fmt(clip.length) + ' c');
      const slider = h('input', { type: 'range', min: 0, max: clip.length, step: 0.01, value: S.time, oninput: (e) => { S.time = parseFloat(e.target.value); S.animPlaying = false; U.syncAnim(); } });
      U.slider = slider;
      U.playA = h('button', { class: 'mc sm ' + (S.animPlaying ? 'red' : 'grn'), onclick: () => { S.animPlaying = !S.animPlaying; if (S.animPlaying && S.time >= clip.length) S.time = 0; renderPanel(); } }, S.animPlaying ? '⏸' : '▶');
      kids.push(h('div', { class: 'row' }, U.playA, h('button', { class: 'mc sm', onclick: () => { S.time = 0; S.animPlaying = false; renderPanel(); } }, '⏮'), U.timeLabel));
      kids.push(slider);
      // ключи
      const sel = E.selPart();
      kids.push(h('div', { class: 'sect' }, 'Ключи' + (sel ? ' — ' + sel.name : '')));
      if (sel) {
        const lens = clip.length;
        ['pos', 'rot', 'scl'].forEach((prop) => {
          const keys = ((clip.tracks[sel.id] || {})[prop]) || [];
          const strip = h('div', { class: 'strip', onpointerdown: (e) => scrub(e, strip, clip, keys), onpointermove: (e) => { if (e.buttons || e.pressure) scrub(e, strip, clip, null); } },
            h('span', { class: 'nm' }, { pos: 'поз', rot: 'пов', scl: 'мас' }[prop]),
            keys.map((k) => h('div', { class: 'kf' + (Math.abs(k.t - S.time) < 0.02 ? ' cur' : ''), style: { left: (k.t / lens) * 100 + '%' } })),
            h('div', { class: 'playhead', style: { left: (S.time / lens) * 100 + '%' } }));
          kids.push(strip);
        });
        kids.push(h('div', { class: 'row' },
          h('button', { class: 'mc sm grn', onclick: () => { const c = E.curPose(sel); ['pos', 'rot', 'scl'].forEach((k) => MC.A.setKey(clip, sel.id, k, S.time, c[k])); MC.commit(); } }, '◆ Ключ здесь'),
          h('button', { class: 'mc sm red', onclick: () => { let n = 0; ['pos', 'rot', 'scl'].forEach((k) => { if (MC.A.delKey(clip, sel.id, k, S.time)) n++; }); if (!n) U.toast('Здесь нет ключа'); MC.commit(); } }, '✕ Убрать')));
        kids.push(h('div', { class: 'row' }, h('label', null, 'Переход'), h('select', { class: 'mi', onchange: (e) => { const tr = clip.tracks[sel.id] || {}; let n = 0; for (const k in tr) tr[k].forEach((q) => { if (Math.abs(q.t - S.time) < 0.03) { q.i = e.target.value; n++; } }); if (!n) U.toast('Поставьте время на ключ'); soft(); } }, IT.map(([v, l]) => h('option', { value: v }, l)))));
      } else kids.push(h('p', { class: 'hint' }, 'Выберите часть, чтобы видеть её ключи.'));
      // сводка по всем частям
      const sum = h('div', { class: 'strip', onpointerdown: (e) => scrub(e, sum, clip, null), onpointermove: (e) => { if (e.buttons || e.pressure) scrub(e, sum, clip, null); } }, h('span', { class: 'nm' }, 'все'));
      const times = new Set(); for (const id in clip.tracks) for (const k in clip.tracks[id]) clip.tracks[id][k].forEach((q) => times.add(q.t));
      [...times].forEach((t) => sum.append(h('div', { class: 'kf', style: { left: (t / clip.length) * 100 + '%' } })));
      sum.append(h('div', { class: 'playhead', style: { left: (S.time / clip.length) * 100 + '%' } }));
      kids.push(sum);
      // инструменты
      kids.push(h('div', { class: 'sect' }, 'Правка анимации'));
      const T = (label, fn, cls) => h('button', { class: 'mc sm ' + (cls || ''), onclick: () => { fn(); MC.commit(); } }, label);
      kids.push(h('div', { class: 'row' },
        T('⧉ Дубль', () => { const c = A.dupClip(clip); S.animId = c.id; }), T('⇄ Реверс', () => A.reverseClip(clip)), T('⇋ Зеркало Л/П', () => A.mirrorClip(clip)),
        T('⟲ Замкнуть цикл', () => A.loopFix(clip)), T('×2 быстрее', () => A.scaleClip(clip, 0.5)), T('×0.5 медленнее', () => A.scaleClip(clip, 2))));
      kids.push(h('div', { class: 'row' },
        h('button', { class: 'mc sm', onclick: () => { U.frameClip = A.sampleFrame(clip, S.time); U.toast('Кадр скопирован (t=' + fmt(S.time) + ')'); } }, '📋 Копировать кадр'),
        h('button', { class: 'mc sm', onclick: () => { if (!U.frameClip) return U.toast('Сначала скопируйте кадр'); const n = A.pasteFrame(clip, U.frameClip, S.time); U.toast('Вставлено ключей: ' + n); MC.commit(); } }, '📌 Вставить кадр')));
      kids.push(h('div', { class: 'row' },
        h('button', { class: 'mc sm', onclick: () => A.exportAnim(clip) }, '⬇ Экспорт'),
        h('button', { class: 'mc sm', onclick: () => IO.pickFile('*/*', (f) => IO.importFile(f)) }, '⬆ Импорт'),
        h('button', { class: 'mc sm red', onclick: async () => { if (await U.confirm('Удалить анимацию «' + clip.name + '»?')) { m.anims = m.anims.filter((a) => a !== clip); S.animId = (m.anims[0] || {}).id || null; S.time = 0; MC.commit(); } } }, '🗑')));
    }
    // позы
    kids.push(h('div', { class: 'sect' }, 'Позы'));
    kids.push(h('div', { class: 'row' },
      h('button', { class: 'mc sm grn', onclick: async () => { const n = await U.prompt('Название позы', 'Поза ' + ((m.poses || []).length + 1)); if (n) { A.savePose(n); MC.commit(); } } }, '＋ Сохранить позу'),
      h('button', { class: 'mc sm', onclick: () => A.exportAllPoses() }, '⬇ Все'),
      h('button', { class: 'mc sm', onclick: () => IO.pickFile('*/*', (f) => IO.importFile(f)) }, '⬆ Импорт')));
    (m.poses || []).forEach((po) => kids.push(h('div', { class: 'node', style: { flexWrap: 'wrap' } },
      h('span', { class: 'nm' }, po.name),
      h('button', { class: 'mc sm', title: 'Применить', onclick: () => { const r = A.applyPose(po); if (r.miss) U.toast('Не найдено частей: ' + r.miss); MC.commit(); } }, '▶'),
      h('button', { class: 'mc sm', title: 'Зеркально', onclick: () => { A.applyPose({ data: A.mirrorPoseData(po.data) }); MC.commit(); } }, '⇋'),
      h('button', { class: 'mc sm', title: 'В ключ на текущем времени', onclick: () => { const r = A.applyPose(po, { keys: true }); if (r.hit) U.toast('Ключи на t=' + fmt(S.time)); MC.commit(); } }, '◆'),
      h('button', { class: 'mc sm', title: 'Экспорт', onclick: () => A.exportPose(po) }, '⬇'),
      h('button', { class: 'mc sm red', onclick: () => { m.poses = m.poses.filter((q) => q !== po); MC.commit(); } }, '🗑'))));
    if (!(m.poses || []).length) kids.push(h('p', { class: 'hint' }, 'Поза — снимок положения и поворота всех частей. Сохраните позу, потом применяйте её к модели или превращайте в ключ анимации (◆). Позы подходят и другим моделям с теми же именами частей.'));
    return sheet('Анимация и позы', ...kids);
  }
  function scrub(e, strip, clip, keys) {
    e.preventDefault(); try { strip.setPointerCapture(e.pointerId); } catch (_) {}
    const r = strip.getBoundingClientRect(); let t = MC.clamp((e.clientX - r.left) / r.width, 0, 1) * clip.length;
    const all = []; if (keys) keys.forEach((k) => all.push(k.t));
    for (const id in clip.tracks) for (const k in clip.tracks[id]) clip.tracks[id][k].forEach((q) => all.push(q.t));
    const px = (r.width / clip.length);
    const near = all.find((q) => Math.abs(q - t) * px < 10); if (near != null) t = near;
    S.time = Math.round(t * 100) / 100; S.animPlaying = false; U.syncAnim();
  }
  // быстрое обновление времени без пересборки панели
  U.syncAnim = () => {
    const clip = MC.A.clip(); if (!clip || U.panel !== 'anim') return;
    if (U.timeLabel) U.timeLabel.textContent = fmt(S.time) + ' / ' + fmt(clip.length) + ' c';
    if (U.slider && document.activeElement !== U.slider) U.slider.value = S.time;
    document.querySelectorAll('#panel .playhead').forEach((ph) => (ph.style.left = (S.time / clip.length) * 100 + '%'));
    document.querySelectorAll('#panel .strip .kf').forEach((k) => { const t = (parseFloat(k.style.left) / 100) * clip.length; k.classList.toggle('cur', Math.abs(t - S.time) < 0.02); });
    refreshFields();
  };

  /* ---------- ИИ ---------- */
  function AIp() {
    const st = AI.settings(), kids = [];
    const msgs = h('div', { class: 'chat', id: 'chat' });
    AI.chat.forEach((m) => msgs.append(h('div', { class: 'msg ' + (m.role === 'user' ? 'user' : m.role === 'sys' ? 'sys' + (m.err ? ' err' : '') : '') }, m.text, m.cmds && !m.applied ? h('div', { class: 'row' }, h('button', { class: 'mc sm grn', onclick: () => runCmds(m) }, '✔ Применить (' + m.cmds.length + ')')) : null)));
    kids.push(h('p', { class: 'hint' }, 'ИИ видит вашу модель (части, цвета, текстуры, анимации, скрипты) и снимок экрана, и отвечает командами, которые сами применяются. Ключ вводится в ⚙. Без ключа: «Скопировать запрос» → вставьте в любой чат с ИИ → «Вставить ответ».'));
    kids.push(msgs);
    const inp = h('textarea', { class: 'mi', rows: 3, id: 'aiin', placeholder: 'Что сделать? Например: «сделай ему зелёную шапку и анимацию прыжка»' });
    kids.push(inp);
    kids.push(h('div', { class: 'row' },
      h('button', { class: 'mc sm grn', disabled: AI.busy, onclick: () => submitAI(inp) }, AI.busy ? '… думаю' : '➤ Отправить'),
      h('button', { class: 'mc sm', onclick: () => MC.H.undo() }, '↶ Отменить'),
      h('button', { class: 'mc sm', onclick: () => { AI.chat = []; renderPanel(); } }, 'Очистить чат')));
    kids.push(h('div', { class: 'row' },
      h('button', { class: 'mc sm', onclick: () => U.copy(AI.systemPrompt() + '\n\n---\nСцена (JSON):\n' + AI.sceneText({ textures: st.textures }) + '\n\nЗапрос: ' + (inp.value.trim() || '…')) }, '📋 Скопировать запрос'),
      h('button', { class: 'mc sm', onclick: pasteReply }, '📥 Вставить ответ')));
    kids.push(h('div', { class: 'row' }, h('button', { class: 'mc sm', onclick: () => U.copy(AI.sceneText({ textures: true })) }, 'Копировать сцену'), h('button', { class: 'mc sm', onclick: () => U.copy(AI.systemPrompt()) }, 'Копировать промпт')));
    // настройки
    const set = (k, v) => { const s = AI.settings(); s[k] = v; AI.saveSettings(s); };
    kids.push(h('div', { class: 'sect' }, 'Настройки ИИ'));
    kids.push(h('div', { class: 'row' }, h('label', null, 'Сервис'), h('select', { class: 'mi', onchange: (e) => { const s = AI.settings(); s.provider = e.target.value; if (s.provider === 'anthropic') { s.base = 'https://api.anthropic.com'; s.model = 'claude-sonnet-5-5'; } else if (s.base.includes('anthropic')) { s.base = 'https://api.openai.com/v1'; s.model = 'gpt-4o'; } AI.saveSettings(s); renderPanel(); } },
      h('option', { value: 'anthropic', selected: st.provider === 'anthropic' }, 'Anthropic (Claude)'), h('option', { value: 'openai', selected: st.provider !== 'anthropic' }, 'OpenAI-совместимый'))));
    kids.push(h('div', { class: 'row' }, h('label', null, 'API-ключ'), h('input', { class: 'mi', type: 'password', value: st.key, placeholder: 'sk-…', onchange: (e) => set('key', e.target.value.trim()) })));
    kids.push(h('div', { class: 'row' }, h('label', null, 'Модель'), h('input', { class: 'mi', value: st.model, onchange: (e) => set('model', e.target.value.trim()) })));
    kids.push(h('div', { class: 'row' }, h('label', null, 'Адрес'), h('input', { class: 'mi', value: st.base, onchange: (e) => set('base', e.target.value.trim()) })));
    const cb = (k, label) => h('div', { class: 'row' }, h('input', { type: 'checkbox', checked: st[k], onchange: (e) => set(k, e.target.checked) }), h('label', { style: { flex: 1 } }, label));
    kids.push(cb('shot', 'Отправлять снимок экрана'), cb('textures', 'Отправлять пиксели всех текстур (дорого)'), cb('auto', 'Применять команды автоматически'));
    kids.push(h('div', { class: 'row' }, h('button', { class: 'mc sm', onclick: () => { const s = AI.settings(); const m = U.modal('Системный промпт', h('div', null, h('textarea', { class: 'mi code', id: 'spr', rows: 16, value: AI.systemPrompt() }), h('div', { class: 'row' }, h('button', { class: 'mc sm grn', onclick: () => { s.prompt = $('#spr').value; AI.saveSettings(s); m.close(); } }, 'Сохранить'), h('button', { class: 'mc sm', onclick: () => { s.prompt = ''; AI.saveSettings(s); m.close(); U.toast('Сброшено на стандартный'); } }, 'Сбросить')))); } }, '✎ Править промпт')));
    setTimeout(() => { const c = $('#chat'); if (c) c.scrollIntoView({ block: 'end' }); }, 0);
    return sheet('ИИ-помощник', ...kids);
  }
  function runCmds(m) {
    const r = AI.apply(m.cmds); m.applied = true;
    AI.chat.push({ role: 'sys', text: '✔ Применено: ' + (r.log.slice(0, 12).join(', ') || 'ничего') + (r.log.length > 12 ? ' …' : '') + (r.errs.length ? '\n⚠ ' + r.errs.join('; ') : ''), err: !!r.errs.length });
    renderPanel();
  }
  async function submitAI(inp) {
    const text = inp.value.trim(); if (!text || AI.busy) return;
    AI.chat.push({ role: 'user', text }); AI.busy = true; renderPanel();
    try {
      const { reply } = await AI.send(text);
      const cmds = AI.parse(reply);
      const prose = reply.replace(/```[\s\S]*?```/g, '').trim() || (cmds ? 'Готово.' : reply);
      const msg = { role: 'assistant', text: prose, raw: reply, cmds };
      AI.chat.push(msg);
      if (cmds && AI.settings().auto) { AI.busy = false; runCmds(msg); return; }
    } catch (e) { AI.chat.push({ role: 'sys', text: '⚠ ' + e.message, err: true }); }
    AI.busy = false; renderPanel();
  }
  function pasteReply() {
    const ta = h('textarea', { class: 'mi code', rows: 12, placeholder: 'Вставьте сюда ответ ИИ (с блоком ```json {"commands":[…]}```)' });
    const m = U.modal('Ответ ИИ', h('div', null, ta, h('div', { class: 'row' }, h('button', { class: 'mc grn', onclick: () => {
      const cmds = AI.parse(ta.value); if (!cmds) return U.toast('Не нашёл команды в тексте');
      const r = AI.apply(cmds); m.close(); U.toast('Применено команд: ' + cmds.length + (r.errs.length ? ' (ошибок: ' + r.errs.length + ')' : ''));
      AI.chat.push({ role: 'sys', text: '✔ Из буфера: ' + r.log.join(', ') + (r.errs.length ? '\n⚠ ' + r.errs.join('; ') : ''), err: !!r.errs.length }); renderPanel();
    } }, 'Применить'))));
  }

  /* ---------- меню ---------- */
  U.menu = () => {
    const nm = h('input', { class: 'mi', value: S.model.name, onchange: (e) => { S.model.name = e.target.value.trim() || 'Модель'; MC.commit(); } });
    let m;
    const B = (label, fn, cls) => h('button', { class: 'mc ' + (cls || ''), onclick: () => { fn(m); } }, label);
    m = U.modal('Minecraft Studio', h('div', null,
      h('div', { class: 'row' }, h('label', { style: { flex: '0 0 auto' } }, 'Модель'), nm),
      h('div', { class: 'btns' },
        B('📄 Новая…', () => { m.close(); U.newDialog(); }), B('📂 Мои модели', () => { m.close(); U.library(); }),
        B('💾 Сохранить', async () => { await IO.saveNow(); U.toast('Сохранено в приложении'); }, 'grn'), B('⬆ Импорт файла…', () => { m.close(); IO.pickFile('*/*', (f) => IO.importFile(f)); }),
        B('⬇ Экспорт…', () => { m.close(); U.exportDialog(); }), B('🎨 Мастерская текстур', () => { m.close(); A.texLibrary(); }),
        B('🧍 Скин игрока…', () => { m.close(); A.skinDialog(); }), B('🖼 Картина…', () => { m.close(); A.paintingDialog(); }),
        B('💿 Диск…', () => { m.close(); A.discDialog(); }), B('⚙ Вид и привязка', () => { m.close(); U.settings(); }),
        B('❓ Помощь', () => { m.close(); U.help(); }), B('🗑 Очистить сцену', async () => { if (await U.confirm('Удалить все части модели?')) { S.model.parts = []; S.model.anims.forEach((a) => (a.tracks = {})); S.sel = null; m.close(); MC.commit(); } }, 'red'))));
  };
  U.newDialog = () => {
    let m; const go = (t) => { m.close(); IO.newModel(t); };
    m = U.modal('Новая модель', h('div', { class: 'btns' },
      h('button', { class: 'mc', onclick: () => go(null) }, '▪ Пустая (1 куб)'), h('button', { class: 'mc', onclick: () => go('Человек') }, '🧍 Человек + ходьба'),
      h('button', { class: 'mc', onclick: () => go('Крипер') }, '🟩 Крипер + ходьба'), h('button', { class: 'mc', onclick: () => go('Блок 16×16×16') }, '🧱 Блок'),
      h('button', { class: 'mc', onclick: () => { m.close(); A.skinDialog(); } }, '👕 Игрок из скина…'), h('button', { class: 'mc', onclick: () => { m.close(); IO.newModel('Блок 16×16×16'); S.model.parts = []; S.model.name = 'Пустая'; MC.commit(); } }, '⬜ Совсем пустая')));
  };
  U.library = async () => {
    const list = IO.Store.index(), body = h('div', null);
    let m;
    const draw = () => {
      body.replaceChildren(...(IO.Store.index().length ? IO.Store.index().map((it) => h('div', { class: 'mrow' + (it.id === S.model.id ? ' cur' : '') },
        h('img', { src: it.thumb || '' }), h('div', { class: 't' }, it.name, h('small', null, it.parts + ' ч. · ' + new Date(it.updated).toLocaleString())),
        h('button', { class: 'mc sm grn', onclick: () => { m.close(); IO.open(it.id); } }, 'Открыть'),
        h('button', { class: 'mc sm red', onclick: async () => { if (await U.confirm('Удалить «' + it.name + '» из приложения?')) { await IO.Store.remove(it.id); draw(); } } }, '🗑'))) : [h('p', null, 'Пока пусто. Модель сохраняется автоматически.')]));
    };
    draw(); m = U.modal('Мои модели (' + list.length + ')', body);
  };
  U.exportDialog = () => {
    let m; const B = (l, fn) => h('button', { class: 'mc', onclick: async () => { m.close(); await fn(); } }, l);
    m = U.modal('Экспорт', h('div', null,
      h('div', { class: 'btns' }, B('📦 Файл модели (.json)', () => IO.exportJSON()), B('🖼 Картинка PNG', () => IO.exportPNG()), B('🧊 OBJ + текстура', () => IO.exportOBJ()), B('⛏ Minecraft JSON', () => IO.exportMC()),
        B('🧍 Скин PNG (64×64)', () => A.exportSkinPng()), B('🎞 Текущая анимация', async () => { const c = MC.A.clip(); if (c) await A.exportAnim(c); else U.toast('Нет анимации'); })),
      h('p', { class: 'hint' }, '«Файл модели» хранит всё: части, текстуры, анимации, позы, скрипты — его можно снова импортировать. OBJ открывается в Blender и других 3D-программах. «Minecraft JSON» — модель блока/предмета для ресурспаков (в ZIP с текстурой).')));
  };
  U.settings = () => {
    const sel = (cur, vals, on) => h('select', { class: 'mi', onchange: (e) => on(+e.target.value) }, vals.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
    U.modal('Вид и привязка', h('div', null, snapRows(), h('div', { class: 'row' }, h('label', null, 'Сетка'), h('input', { type: 'checkbox', checked: S.showGrid, onchange: (e) => (S.showGrid = e.target.checked) })),
      h('div', { class: 'row' }, h('label', null, 'Поле зрения'), sel(Math.round((MC.cam.fov * 180) / Math.PI), [[30, '30°'], [50, '50°'], [70, '70°'], [90, '90°']], (v) => (MC.cam.fov = (v * Math.PI) / 180))),
      h('div', { class: 'row' }, h('label', null, 'Скорость полёта'), h('input', { class: 'mi', type: 'number', step: 'any', min: 0.01, max: 50, value: S.flySpeed, style: { width: '90px' }, onchange: (e) => { const n = parseFloat(e.target.value); if (n > 0) { S.flySpeed = Math.min(50, n); save('mcs.flySpeed', S.flySpeed); } } })),
      h('div', { class: 'row' }, h('label', null, 'Зум пальцами / колесом'), h('input', { type: 'checkbox', checked: !S.noZoom, onchange: (e) => { S.noZoom = !e.target.checked; save('mcs.nozoom', S.noZoom ? '1' : '0'); } })),
      h('div', { class: 'row' }, h('label', null, 'Закрепить камеру'), h('input', { type: 'checkbox', checked: !!S.camLock, onchange: (e) => { S.camLock = e.target.checked; U.syncCam(); } })),
      h('div', { class: 'row' }, h('label', null, 'Инверсия взгляда'), h('input', { type: 'checkbox', checked: S.invertLook, onchange: (e) => { S.invertLook = e.target.checked; try { localStorage.setItem('mcs.invert', e.target.checked ? '1' : '0'); } catch (er) {} } }))));
  };
  U.help = () => U.modal('Как пользоваться', h('div', { html: HELP }));
  const HELP = `<p><b>Камера:</b> кнопка 🕊 открывает меню: «Полёт»/«Орбита», 🔒 «Закрепить камеру» (ничего её не двигает), выключатель зума пальцами, своя скорость полёта. Полёт: один палец — осматриваться на месте, джойстик — лететь, ▲▼ — вверх/вниз, два пальца — вперёд-назад/сдвиг. «Фокус» — показать выбранную часть.</p>
<p><b>Несколько частей:</b> инструмент ⬚ «Рамка» — тяните рамку, внутри выберутся все части; касание добавляет/убирает. Дальше двигайте, вращайте и масштабируйте их вместе. Стрелки идут по осям повёрнутой части (кнопка «Мир/Локально»).</p>
<p><b>Шаг:</b> 📏 и ⟲ — шаг перемещения/размера (0.1, 0.5 … или «Свой…») и шаг угла.</p>
<p><b>Части:</b> «Часть» → куб, цилиндр, кость. Выберите часть и тяните стрелки (Двигать — в обе стороны), кольца (Поворот), кружки на концах осей (Размер с одной стороны).</p>
<p><b>Краска:</b> инструмент «Краска» — рисуйте прямо по модели. «🎨 Текстура» — мастерская: рисуйте на развёртке, свои текстуры любого размера, библиотека.</p>
<p><b>Скин:</b> «Скин игрока» — загрузите PNG 64×64, получите модель или перекрасьте текущую. Скин можно сохранить обратно в PNG.</p>
<p><b>Картина / Диск:</b> меню «Часть» → картина из любой картинки в раме, музыкальный диск со своей этикеткой.</p>
<p><b>Анимация:</b> панель Anim → «+», двигайте части на нужном времени — ключи ставятся сами. Позы сохраняются и применяются кнопкой.</p>
<p><b>Скрипты:</b> панель Scripts, кнопка ▶ Игра.</p>
<p><b>ИИ:</b> панель ✨ — опишите, что сделать. Всё сохраняется автоматически; «Экспорт» — файлы наружу.</p>`;

  /* ---------- нижняя панель краски ---------- */
  const PAL = ['#1d1d21', '#474f52', '#9d9d97', '#f9fffe', '#b02e26', '#f9801d', '#fed83d', '#80c71f', '#5e7c16', '#169c9c', '#3ab3da', '#3c44aa', '#8932b8', '#c74ebd', '#f38baa', '#835432', '#6b4a2b', '#c58c5f', '#e8c49a', '#7a7a7a', '#5a5a5a', '#2fa3b5', '#46a846', '#d94a3a'];
  U.PAL = PAL;
  function buildPaintbar() {
    const bar = $('#paintbar'), P = S.paint;
    const draw = () => {
      bar.replaceChildren(
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('div', { style: { display: 'flex' } }, [['pencil', '✏'], ['eraser', '🧽'], ['fill', '🪣'], ['pick', '💧']].map(([id, i]) => h('button', { class: 'mc pt' + (P.tool === id ? ' on' : ''), onclick: () => { P.tool = id; draw(); } }, i))),
          h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } },
            h('select', { class: 'mi', style: { width: '100px' }, onchange: (e) => (P.size = +e.target.value) }, [1, 2, 3, 4, 6, 8, 12, 16].map((n) => h('option', { value: n, selected: n === P.size }, 'Кисть ' + n))),
            h('input', { type: 'color', value: P.color, onchange: (e) => { P.color = e.target.value; draw(); } }), h('button', { class: 'mc sm', onclick: () => A.openForSelection() }, '🎨')),
          (() => { const q = E.selPart(); return q && !q.bone && q.tex ? h('div', { style: { display: 'flex', gap: '4px', alignItems: 'center', fontSize: '11px' } }, 'Пиксель', U.resSelect(MC.resOf(q.tex), draw, { width: '82px' })) : null; })()),
        h('div', { class: 'pal' }, PAL.map((c) => h('i', { class: c.toLowerCase() === P.color.toLowerCase() ? 'on' : '', style: { background: c }, onclick: () => { P.color = c; draw(); } }))));
    };
    draw(); MC.on('paintchange', draw); MC.on('select', () => { if (S.tool === 'paint') draw(); }); U.drawPaintbar = draw;
  }

  /* ---------- джойстик и кнопки ---------- */
  function buildControls() {
    const joy = $('#joy'), knob = $('#knob'); let id = null;
    const mv = (e) => { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } U.joy = [dx, dy]; knob.style.transform = `translate(${dx * 28}px,${dy * 28}px)`; };
    joy.addEventListener('pointerdown', (e) => { id = e.pointerId; joy.setPointerCapture(id); mv(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); });
    const end = (e) => { if (e.pointerId === id) { id = null; U.joy = [0, 0]; knob.style.transform = ''; } };
    joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
    [['#b-up', 1], ['#b-down', -1]].forEach(([s, v]) => { const b = $(s); b.addEventListener('pointerdown', () => (U.vert = v)); ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, () => (U.vert = 0))); });
    $('#eye').addEventListener('click', () => { U.hideHelpers = !U.hideHelpers; S.showGrid = !U.hideHelpers; document.body.classList.toggle('hide-help', U.hideHelpers); });
  }

  /* ---------- обновление значений полей ---------- */
  function refreshFields() { U.fields.forEach((f) => { if (document.activeElement !== f.inp) { try { f.inp.value = fmt(f.get()); } catch (e) {} } }); }
  U.syncHistory = () => { U.undoBtn.disabled = MC.H.idx <= 0; U.redoBtn.disabled = MC.H.idx >= MC.H.stack.length - 1; };

  U.init = () => {
    // земляной фон окон (пиксельный)
    const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d');
    for (let i = 0; i < 256; i++) { const k = 90 + ((i * 7919) % 41); x.fillStyle = `rgb(${k + 35},${k - 5},${k - 45})`; x.fillRect(i % 16, (i / 16) | 0, 1, 1); }
    document.documentElement.style.setProperty('--dirt', 'url(' + c.toDataURL() + ')');
    buildTop(); buildDock(); buildPaintbar(); buildControls();
    MC.on('structure', () => { U.updatePartbar(); renderPanel(); U.syncHistory(); });
    MC.on('select', () => { U.updatePartbar(); U.updateBoxbar(); if (['tree', 'props', 'anim'].includes(U.panel)) renderPanel(); });
    MC.on('live', refreshFields);
    MC.on('change', () => { IO.autosave(); U.syncHistory(); });
    MC.on('tool', (t) => U.setTool(t));
    MC.on('console', drawConsole);
    MC.on('play', () => { U.updatePartbar(); U.playBtn.classList.toggle('on', !!MC.Script.rt); U.playBtn.querySelector('.i').textContent = MC.Script.rt ? '■' : '▶'; U.playBtn.querySelector('.l').textContent = MC.Script.rt ? 'Стоп' : 'Игра'; if (U.panel === 'scripts') renderPanel(); });
    window.addEventListener('resize', () => U.updateShift()); U.updateShift();
    U.syncHistory();
  };
})();
