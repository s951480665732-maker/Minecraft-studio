/* Minecraft Studio — ИИ: чтение сцены и применение команд */
(function () {
  'use strict';
  const MC = window.MC, S = MC.S, Mo = MC.M;
  const AI = (MC.AI = { chat: [], busy: false });

  AI.defaults = { provider: 'anthropic', key: '', model: 'claude-sonnet-5-5', base: 'https://api.anthropic.com', shot: true, textures: false, auto: true, prompt: '' };
  AI.settings = () => { try { return Object.assign({}, AI.defaults, JSON.parse(localStorage.getItem('mcs.ai') || '{}')); } catch (e) { return Object.assign({}, AI.defaults); } };
  AI.saveSettings = (s) => localStorage.setItem('mcs.ai', JSON.stringify(s));
  AI.systemPrompt = () => AI.settings().prompt || MC.PROMPT;

  /* ---------- сцена → текст ---------- */
  const r3 = (a) => a.map((v) => Math.round(v * 100) / 100);
  function quant(colors) {
    // уменьшаем палитру до 26 цветов (a..z)
    const map = new Map(); colors.forEach((c) => map.set(c, (map.get(c) || 0) + 1));
    let keys = [...map.keys()];
    if (keys.length > 26) {
      const q = (h) => { const [r, g, b] = MC.hex2rgb(h); return MC.rgb2hex(Math.round(r / 17) * 17, Math.round(g / 17) * 17, Math.round(b / 17) * 17); };
      const m2 = new Map(); colors.forEach((c) => { const k = q(c); m2.set(k, (m2.get(k) || 0) + 1); });
      keys = [...m2.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 26);
      return { keys, nearest: (c) => { const [r, g, b] = MC.hex2rgb(c); let best = keys[0], bd = 1e9; keys.forEach((k) => { const [x, y, z] = MC.hex2rgb(k); const d = (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2; if (d < bd) { bd = d; best = k; } }); return best; } };
    }
    return { keys, nearest: (c) => c };
  }
  AI.faceArt = (p, fi) => {
    const r = MC.resOf(p.tex), px = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const c = MC.getPx(p.tex, fi, Math.min(r - 1, Math.floor(((x + 0.5) * r) / 16)), Math.min(r - 1, Math.floor(((y + 0.5) * r) / 16)));
      px.push(c[3] < 128 ? null : MC.rgb2hex(c[0], c[1], c[2]));
    }
    const q = quant(px.filter(Boolean)); const pal = {}, letter = new Map();
    q.keys.forEach((k, i) => { pal[String.fromCharCode(97 + i)] = k; letter.set(k, String.fromCharCode(97 + i)); });
    const rows = []; for (let y = 0; y < 16; y++) { let s = ''; for (let x = 0; x < 16; x++) { const c = px[y * 16 + x]; s += c ? letter.get(q.nearest(c)) || '?' : '.'; } rows.push(s); }
    return { palette: pal, rows };
  };
  const isFlat = (p, fi) => { const r = MC.resOf(p.tex), c0 = MC.getPx(p.tex, fi, 0, 0); for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) { const c = MC.getPx(p.tex, fi, x, y); if (c[0] !== c0[0] || c[1] !== c0[1] || c[2] !== c0[2] || c[3] !== c0[3]) return false; } return true; };

  AI.scene = (opts = {}) => {
    const sel = Mo.part(S.sel);
    const parts = S.model.parts.map((p) => {
      const o = { name: p.name, parent: (Mo.part(p.parent) || {}).name || null };
      if (p.bone) o.bone = true;
      o.pos = r3(p.pos); o.rot = r3(p.rot);
      if (!p.bone) { o.size = r3(p.size); if (p.off.some((v) => v)) o.off = r3(p.off); if (p.shape === 'cyl') o.shape = 'cyl'; const rs = MC.resOf(p.tex); if (rs !== 16) o.texRes = rs; }
      if (p.scl.some((v) => v !== 1)) o.scl = r3(p.scl);
      if (!p.bone) {
        o.color = p.color;
        const painted = MC.FACES.map((f, i) => (isFlat(p, i) ? null : f.name)).filter(Boolean);
        if (painted.length) {
          o.paintedFaces = painted;
          if (opts.textures || (sel && sel.id === p.id)) o.textures = Object.fromEntries(painted.map((n) => [n, AI.faceArt(p, MC.FACES.findIndex((f) => f.name === n))]));
        }
      }
      if (!p.visible) o.visible = false;
      return o;
    });
    const anims = S.model.anims.map((a) => ({
      name: a.name, length: a.length, loop: a.loop,
      keys: Object.entries(a.tracks).flatMap(([id, tr]) => Object.entries(tr).flatMap(([prop, ks]) => ks.map((k) => ({ part: (Mo.part(id) || {}).name, prop, t: k.t, v: r3(k.v), i: k.i })))),
    }));
    return { model: S.model.name, selected: sel ? sel.name : null, selectedAll: MC.sels().length > 1 ? MC.sels().map((id) => (Mo.part(id) || {}).name) : undefined, units: '1 block = 16 units, Y up, front = +Z', parts, animations: anims, scripts: S.model.scripts.map((s) => ({ name: s.name, code: s.code })) };
  };
  AI.sceneText = (opts) => JSON.stringify(AI.scene(opts), null, 1);

  /* ---------- применение команд ---------- */
  const hexOK = (c) => typeof c === 'string' && /^#?[0-9a-f]{3,6}$/i.test(c);
  const hex = (c) => (c[0] === '#' ? c : '#' + c);
  const faceIdx = (n) => MC.FACES.findIndex((f) => f.name === n);
  const vec3 = (v, d) => (Array.isArray(v) && v.length >= 3 && v.every((x) => isFinite(+x)) ? [+v[0], +v[1], +v[2]] : d);

  AI.apply = (cmds) => {
    const log = [], errs = [];
    const need = (name) => { const p = Mo.find(name); if (!p) errs.push('нет части «' + name + '»'); return p; };
    for (const c of cmds) {
      try {
        switch (c.op) {
          case 'clearAll': S.model.parts = []; S.sel = null; S.model.anims.forEach((a) => (a.tracks = {})); log.push('очищено'); break;
          case 'add': {
            const par = c.parent ? Mo.find(c.parent) : null; if (c.parent && !par) errs.push('родитель «' + c.parent + '» не найден');
            const p = Mo.addPart({ name: c.name, parent: par ? par.id : null, bone: !!c.bone, pos: vec3(c.pos), rot: vec3(c.rot), size: vec3(c.size), off: vec3(c.off), scl: vec3(c.scl), color: hexOK(c.color) ? hex(c.color) : undefined, shape: c.shape === 'cyl' ? 'cyl' : 'box', res: MC.RES.includes(+c.res) ? +c.res : 16 });
            log.push('+ ' + p.name); break;
          }
          case 'set': {
            const p = need(c.target); if (!p) break;
            if (c.name) p.name = Mo.uniqueName(c.name, p.id);
            ['pos', 'rot', 'size', 'off', 'scl'].forEach((k) => { const v = vec3(c[k]); if (v) p[k] = v; });
            if (typeof c.visible === 'boolean') p.visible = c.visible;
            if ('parent' in c) { const par = c.parent ? Mo.find(c.parent) : null; if (!c.parent || par) Mo.setParent(p.id, par ? par.id : null); else errs.push('родитель «' + c.parent + '» не найден'); }
            if (MC.RES.includes(+c.res) && !p.bone) { p.tex = MC.resample(p.tex, +c.res); MC.touchTex(p); }
            if (hexOK(c.color) && !p.bone) MC.Edit.fillPart(p.id, hex(c.color));
            log.push('~ ' + p.name); break;
          }
          case 'delete': { const p = need(c.target); if (p) { Mo.removePart(p.id); log.push('− ' + c.target); } break; }
          case 'paint': {
            const p = need(c.target); if (!p || p.bone) { if (p) errs.push('«' + p.name + '» — кость'); break; }
            const fs = !c.face || c.face === 'all' ? [0, 1, 2, 3, 4, 5] : [faceIdx(c.face)];
            if (fs.some((f) => f < 0)) { errs.push('неизвестная грань ' + c.face); break; }
            if (c.rows) {
              const pal = c.palette || {};
              fs.forEach((f) => c.rows.slice(0, 16).forEach((row, y) => { for (let x = 0; x < 16; x++) { const ch = row[x]; if (ch == null) continue; if (ch === '.' || ch === ' ') MC.setPx16(p.tex, f, x, y, [0, 0, 0, 0]); else if (hexOK(pal[ch])) MC.setPx16(p.tex, f, x, y, [...MC.hex2rgb(pal[ch]), 255]); } }));
            } else if (c.pixels) {
              fs.forEach((f) => c.pixels.forEach(([x, y, col]) => { if (col === null || col === 'clear') MC.setPx16(p.tex, f, x | 0, y | 0, [0, 0, 0, 0]); else if (hexOK(col)) MC.setPx16(p.tex, f, x | 0, y | 0, [...MC.hex2rgb(col), 255]); }));
            } else if (hexOK(c.color)) fs.forEach((f) => MC.fillFace(p.tex, f, [...MC.hex2rgb(c.color), 255]));
            MC.touchTex(p); log.push('🖌 ' + p.name); break;
          }
          case 'noise': { const p = need(c.target); if (p && !p.bone) MC.Edit.noise(p.id, MC.clamp(+c.amount || 0.08, 0, 0.4)); break; }
          case 'anim': {
            let clip = S.model.anims.find((a) => a.name === c.name);
            if (!clip) { clip = MC.A.newClip(c.name || 'anim'); S.model.anims.push(clip); }
            if (c.replace) clip.tracks = {};
            if (c.length > 0) clip.length = +c.length; if (typeof c.loop === 'boolean') clip.loop = c.loop;
            (c.keys || []).forEach((k) => { const p = Mo.find(k.part); const v = vec3(k.v); if (!p) errs.push('анимация: нет части «' + k.part + '»'); else if (!['pos', 'rot', 'scl'].includes(k.prop) || !v) errs.push('анимация: плохой ключ у «' + k.part + '»'); else MC.A.setKey(clip, p.id, k.prop, +k.t || 0, v, k.i); });
            if (!S.animId) S.animId = clip.id;
            log.push('🎞 ' + clip.name); break;
          }
          case 'deleteAnim': { const n = S.model.anims.length; S.model.anims = S.model.anims.filter((a) => a.name !== c.name); if (n !== S.model.anims.length) log.push('− анимация ' + c.name); if (!MC.A.clip()) S.animId = (S.model.anims[0] || {}).id || null; break; }
          case 'script': {
            let s = S.model.scripts.find((x) => x.name === c.name);
            if (!s) { s = { id: MC.uid(), name: c.name || 'script', code: '' }; S.model.scripts.push(s); }
            s.code = String(c.code || ''); log.push('📜 ' + s.name); break;
          }
          case 'deleteScript': S.model.scripts = S.model.scripts.filter((s) => s.name !== c.name); break;
          case 'select': { const p = need(c.target); if (p) S.sel = p.id; break; }
          default: errs.push('неизвестная команда ' + c.op);
        }
      } catch (e) { errs.push((c && c.op) + ': ' + e.message); }
    }
    if (S.sel && !Mo.part(S.sel)) S.sel = null;
    MC.commit(); MC.emit('select');
    return { log, errs };
  };

  // извлечь команды из ответа ИИ (блок ```json или чистый JSON)
  AI.parse = (text) => {
    const cands = [];
    const re = /```(?:json)?\s*([\s\S]*?)```/gi; let m;
    while ((m = re.exec(text))) cands.push(m[1]);
    cands.push(text);
    const i = text.indexOf('{"commands"'); if (i >= 0) cands.push(text.slice(i));
    for (const s of cands) {
      try { const o = JSON.parse(s.trim()); const arr = Array.isArray(o) ? o : o.commands; if (Array.isArray(arr)) return arr; } catch (e) {}
    }
    return null;
  };

  /* ---------- запрос к модели ---------- */
  AI.send = async (userText) => {
    const st = AI.settings();
    if (!st.key && st.provider === 'anthropic') throw new Error('Введите API-ключ в настройках ИИ (⚙)');
    const sceneTxt = AI.sceneText({ textures: st.textures });
    let shot = null;
    if (st.shot) { try { MC.R.render({ poses: MC.Script.rt ? MC.Script.rt.poses : MC.A.base(), hideHelpers: true }); shot = MC.R.snapshot(640, 400, true).toDataURL('image/png').split(',')[1]; } catch (e) {} }
    const content = 'Сцена (JSON):\n' + sceneTxt + '\n\nЗапрос: ' + userText;
    const hist = AI.chat.filter((m) => m.role !== 'sys').slice(-8).map((m) => ({ role: m.role, content: m.raw || m.text }));
    let reply;
    if (st.provider === 'anthropic') {
      const userContent = shot ? [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: shot } }, { type: 'text', text: content }] : content;
      const r = await fetch((st.base || 'https://api.anthropic.com').replace(/\/$/, '') + '/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': st.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: st.model, max_tokens: 8000, system: AI.systemPrompt(), messages: [...hist, { role: 'user', content: userContent }] }),
      });
      const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'HTTP ' + r.status);
      reply = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    } else {
      const userContent = shot ? [{ type: 'text', text: content }, { type: 'image_url', image_url: { url: 'data:image/png;base64,' + shot } }] : content;
      const headers = { 'content-type': 'application/json' }; if (st.key) headers.authorization = 'Bearer ' + st.key;
      const r = await fetch(st.base.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers, body: JSON.stringify({ model: st.model, messages: [{ role: 'system', content: AI.systemPrompt() }, ...hist, { role: 'user', content: userContent }] }) });
      const j = await r.json(); if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || 'HTTP ' + r.status);
      reply = j.choices[0].message.content;
    }
    return { reply, userContent: userText };
  };
})();
