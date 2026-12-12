/* Minecraft Studio — скрипты (JavaScript) и режим «Игра» */
(function () {
  'use strict';
  const MC = window.MC, S = MC.S;
  const Sc = (MC.Script = { rt: null, log: [] });

  const log = (kind, args) => {
    const text = args.map((a) => { try { return typeof a === 'object' ? JSON.stringify(a) : String(a); } catch (e) { return String(a); } }).join(' ');
    Sc.log.push({ kind, text }); if (Sc.log.length > 200) Sc.log.shift();
    MC.emit('console');
  };
  Sc.clear = () => { Sc.log = []; MC.emit('console'); };

  function vecView(arr) {
    const o = {};
    ['x', 'y', 'z'].forEach((k, i) => Object.defineProperty(o, k, { get: () => arr[i], set: (v) => { arr[i] = +v || 0; }, enumerable: true }));
    o.set = (x, y, z) => { arr[0] = x; arr[1] = y; arr[2] = z; return o; };
    return o;
  }

  Sc.start = () => {
    if (Sc.rt) Sc.stop();
    const poses = new Map();
    S.model.parts.forEach((p) => poses.set(p.id, { pos: p.pos.slice(), rot: p.rot.slice(), scl: p.scl.slice(), visible: p.visible }));
    const rt = (Sc.rt = { t: 0, poses, updaters: [], clickers: [], players: [], handles: new Map(), audio: null });
    S.playMode = true; S.animPlaying = false;

    const handle = (p) => {
      if (!p) return null;
      if (rt.handles.has(p.id)) return rt.handles.get(p.id);
      const po = poses.get(p.id);
      const h = { name: p.name, pos: vecView(po.pos), rot: vecView(po.rot), scl: vecView(po.scl), parent: () => handle(MC.M.part(p.parent)), children: () => MC.M.children(p.id).map(handle) };
      Object.defineProperty(h, 'visible', { get: () => po.visible, set: (v) => { po.visible = !!v; } });
      rt.handles.set(p.id, h);
      return h;
    };
    const api = {
      print: (...a) => log('log', a), log: (...a) => log('log', a),
      part: (name) => { const p = MC.M.byName(name); if (!p) { log('err', ['Нет части: ' + name]); return null; } return handle(p); },
      parts: () => S.model.parts.map(handle),
      onUpdate: (fn) => rt.updaters.push(fn),
      onClick: (name, fn) => rt.clickers.push({ name, fn }),
      play: (name, o = {}) => {
        const clip = S.model.anims.find((a) => a.name === name);
        if (!clip) { log('err', ['Нет анимации: ' + name]); return; }
        rt.players = rt.players.filter((q) => q.clip !== clip);
        rt.players.push({ clip, t: 0, speed: o.speed || 1, loop: o.loop != null ? o.loop : clip.loop, done: false });
      },
      stop: (name) => { rt.players = name ? rt.players.filter((q) => q.clip.name !== name) : []; },
      time: () => rt.t,
      beep: (f = 440, d = 0.12) => {
        try {
          rt.audio = rt.audio || new (window.AudioContext || window.webkitAudioContext)();
          const o = rt.audio.createOscillator(), g = rt.audio.createGain();
          o.type = 'square'; o.frequency.value = f; g.gain.value = 0.05; o.connect(g); g.connect(rt.audio.destination); o.start(); o.stop(rt.audio.currentTime + d);
        } catch (e) {}
      },
      Math,
    };
    for (const s of S.model.scripts) {
      try { new Function('api', 'with(api){' + s.code + '\n}')(api); }
      catch (e) { log('err', ['[' + s.name + '] ' + e.message]); }
    }
    log('log', ['▶ Игра запущена']);
    MC.emit('play');
  };
  Sc.stop = () => {
    if (!Sc.rt) return;
    Sc.rt = null; S.playMode = false;
    log('log', ['■ Остановлено']);
    MC.emit('play');
  };
  Sc.click = (id) => {
    if (!Sc.rt) return;
    const p = MC.M.part(id); if (!p) return;
    // клик по части или по её родителям
    let cur = p;
    while (cur) {
      Sc.rt.clickers.filter((c) => c.name === cur.name).forEach((c) => { try { c.fn(); } catch (e) { log('err', [e.message]); } });
      cur = MC.M.part(cur.parent);
    }
  };
  Sc.tick = (dt) => {
    const rt = Sc.rt; if (!rt) return null;
    rt.t += dt;
    for (const q of rt.players) {
      q.t += dt * q.speed;
      if (q.t > q.clip.length) { if (q.loop) q.t %= q.clip.length || 1; else { q.t = q.clip.length; q.done = true; } }
      MC.A.apply(rt.poses, q.clip, q.t, true);
    }
    rt.players = rt.players.filter((q) => !q.done);
    for (const fn of rt.updaters) { try { fn(dt, rt.t); } catch (e) { log('err', [e.message]); rt.updaters = rt.updaters.filter((f) => f !== fn); } }
    return rt.poses;
  };

  Sc.templates = {
    'Вращение': "// Крутит часть по кругу\nconst p = part('Куб');\nonUpdate((dt) => { if (p) p.rot.y += 90 * dt; });\n",
    'Анимация при старте': "// Запускает анимацию по имени\nplay('walk', { loop: true });\n",
    'Клик → подпрыгивание': "const p = part('Куб');\nlet t = 0;\nonClick('Куб', () => { t = 1; beep(660); });\nonUpdate((dt) => {\n  if (t > 0) { t -= dt * 2; if (p) p.pos.y = 4 + Math.sin((1 - Math.max(t, 0)) * Math.PI) * 8; }\n});\n",
    'Покачивание': "const p = part('Куб');\nonUpdate((dt, t) => { if (p) p.rot.z = Math.sin(t * 3) * 20; });\n",
  };
})();
