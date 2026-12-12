/* Minecraft Studio — WebGL рендер (текстурированные кубики, сетка, рамки) */
(function () {
  'use strict';
  const MC = window.MC;
  const { mat: M } = MC;
  const R = (MC.R = { worlds: new Map(), W: 1, H: 1, dpr: 1, shift: 0, shiftTarget: 0 });
  let gl, canvas, pc, pl, cubeVB, cubeIB, cylVB, cylN, gridVB, gridN, wireVB, axisVB;
  const texCache = new Map();

  MC.cam = { yaw: 0.7, pitch: 0.38, dist: 80, target: [0, 12, 0], fov: (50 * Math.PI) / 180 };

  const VS_C = 'attribute vec3 aPos;attribute vec3 aNrm;attribute vec2 aUv;uniform mat4 uVP,uM;uniform mat3 uN;varying vec2 vUv;varying vec3 vN;void main(){vUv=aUv;vN=uN*aNrm;gl_Position=uVP*uM*vec4(aPos,1.0);}';
  const FS_C = 'precision mediump float;uniform sampler2D uTex;uniform vec3 uTint;uniform float uAlpha;varying vec2 vUv;varying vec3 vN;void main(){vec4 c=texture2D(uTex,vUv);if(c.a<0.5)discard;float l=dot(normalize(vN),normalize(vec3(0.35,0.85,0.45)));float s=0.6+0.4*max(l,0.0);gl_FragColor=vec4(c.rgb*s+uTint,uAlpha);}';
  const VS_L = 'attribute vec3 aPos;attribute vec4 aCol;uniform mat4 uVP,uM;varying vec4 vC;void main(){vC=aCol;gl_Position=uVP*uM*vec4(aPos,1.0);}';
  const FS_L = 'precision mediump float;varying vec4 vC;void main(){gl_FragColor=vC;}';

  function prog(vs, fs) {
    const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u, a: (nm) => gl.getAttribLocation(p, nm) };
  }

  R.init = (cv) => {
    canvas = cv;
    gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true }) ||
         cv.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL недоступен');
    pc = prog(VS_C, FS_C); pl = prog(VS_L, FS_L);

    // единичный куб: 24 вершины
    const v = [], idx = [];
    MC.FACES.forEach((f, fi) => {
      [[0, 0], [0, 1], [1, 1], [1, 0]].forEach(([s, t]) => {
        for (let k = 0; k < 3; k++) v.push(f.n[k] * 0.5 + f.u[k] * (s - 0.5) + f.v[k] * (t - 0.5));
        v.push(f.n[0], f.n[1], f.n[2]);
        v.push((fi + 0.002 + s * 0.996) / 6, 0.002 + t * 0.996);
      });
      const b = fi * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    cubeVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cubeVB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    cubeIB = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cubeIB); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

    const cm = MC.cylMesh(); cylN = cm.length / 8;
    cylVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cylVB); gl.bufferData(gl.ARRAY_BUFFER, cm, gl.STATIC_DRAW);

    // рамка
    const c = [-0.5, 0.5], w = [];
    for (const x of c) for (const y of c) { w.push(x, y, -0.5, x, y, 0.5); w.push(x, -0.5, y, x, 0.5, y); w.push(-0.5, x, y, 0.5, x, y); }
    wireVB = lineBuf(w.length / 3, w, [1, 1, 1, 1]);

    // сетка: 1px тонкая, 16px (блок) ярче
    const g = []; const N = 64;
    const line = (a, b, c2, d, col) => g.push(a, 0, b, ...col, c2, 0, d, ...col);
    for (let i = -N; i <= N; i++) {
      const major = i % 16 === 0;
      const col = i === 0 ? [0.4, 0.4, 0.4, 0.9] : major ? [0.62, 0.62, 0.62, 0.55] : [0.7, 0.7, 0.7, 0.13];
      line(i, -N, i, N, col); line(-N, i, N, i, col);
    }
    gridN = g.length / 7;
    gridVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gridVB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g), gl.STATIC_DRAW);

    const L = 16;
    axisVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, axisVB);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0.02, 0, 0.9, 0.2, 0.2, 1, L, 0.02, 0, 0.9, 0.2, 0.2, 1, 0, 0, 0, 0.3, 0.8, 0.3, 1, 0, L, 0, 0.3, 0.8, 0.3, 1, 0, 0.02, 0, 0.3, 0.4, 1, 1, 0, 0.02, L, 0.3, 0.4, 1, 1]), gl.STATIC_DRAW);
  };
  function lineBuf(n, pos, col) {
    const d = []; for (let i = 0; i < n; i++) d.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], ...col);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); b.n = n; return b;
  }

  function uploadTex(p) {
    let e = texCache.get(p.id);
    if (!e) { e = { t: gl.createTexture(), v: -1 }; texCache.set(p.id, e); }
    if (e.v !== p.tv) {
      gl.bindTexture(gl.TEXTURE_2D, e.t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      const rs = MC.resOf(p.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 6 * rs, rs, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(p.tex.buffer, p.tex.byteOffset, p.tex.length));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      e.v = p.tv;
    }
    return e.t;
  }

  R.resize = () => {
    const cv = canvas.parentElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, cv.clientWidth), h = Math.max(1, cv.clientHeight);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    R.W = w; R.H = h; R.dpr = dpr;
  };

  R.cameraEye = () => {
    const c = MC.cam;
    return [c.target[0] + c.dist * Math.cos(c.pitch) * Math.sin(c.yaw), c.target[1] + c.dist * Math.sin(c.pitch), c.target[2] + c.dist * Math.cos(c.pitch) * Math.cos(c.yaw)];
  };
  R.updateCamera = () => {
    const c = MC.cam;
    c.pitch = MC.clamp(c.pitch, -1.55, 1.55); c.dist = c.fly ? 1 : MC.clamp(c.dist, 6, 900);
    const eye = R.cameraEye();
    R.eye = eye;
    R.view = M.lookAt(eye, c.target, [0, 1, 0]);
    R.proj = M.persp(c.fov, R.W / R.H, 0.5, 4000);
    R.proj[8] = (R.shift || 0) / R.W; // сдвиг сцены влево, чтобы модель не пряталась под панелью
    R.vp = M.mul(R.proj, R.view);
    R.ivp = M.inv(R.vp);
  };
  R.project = (p) => M.proj(R.vp, p, R.W, R.H);
  R.ray = (px, py) => {
    const x = (px / R.W) * 2 - 1, y = 1 - (py / R.H) * 2;
    const un = (z) => { const a = M.inv(R.vp); const v = [x, y, z, 1]; const o = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) o[r] = a[r] * v[0] + a[4 + r] * v[1] + a[8 + r] * v[2] + a[12 + r] * v[3]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
    const n = un(-1), f = un(1);
    return { o: n, d: MC.vec.norm(MC.vec.sub(f, n)) };
  };
  R.worldPerPx = (p) => { const w = M.proj(R.vp, p, R.W, R.H)[2]; return (2 * w * Math.tan(MC.cam.fov / 2)) / R.H; };

  function attrib(loc, size, stride, off) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); }

  function drawLines(buf, mode, model, color, n) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    attrib(pl.a('aPos'), 3, 28, 0);
    attrib(pl.a('aCol'), 4, 28, 12);
    gl.uniformMatrix4fv(pl.u.uM, false, model);
    gl.drawArrays(mode, 0, n);
  }
  function drawWire(model, col) {
    gl.bindBuffer(gl.ARRAY_BUFFER, wireVB);
    attrib(pl.a('aPos'), 3, 28, 0);
    const loc = pl.a('aCol'); gl.disableVertexAttribArray(loc); gl.vertexAttrib4f(loc, col[0], col[1], col[2], col[3]);
    gl.uniformMatrix4fv(pl.u.uM, false, model);
    gl.drawArrays(gl.LINES, 0, wireVB.n);
  }

  // opts: poses(Map), sel, hover
  R.render = (opts) => {
    R.resize();
    R.updateCamera();
    const S = MC.S;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const worlds = MC.worlds(opts.poses);
    R.worlds = worlds;

    // сетка
    gl.useProgram(pl.p);
    gl.uniformMatrix4fv(pl.u.uVP, false, R.vp);
    if (S.showGrid) { drawLines(gridVB, gl.LINES, M.ident(), null, gridN); drawLines(axisVB, gl.LINES, M.ident(), null, 6); }

    // кубики
    gl.useProgram(pc.p);
    gl.uniformMatrix4fv(pc.u.uVP, false, R.vp);
    gl.uniform1i(pc.u.uTex, 0); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1f(pc.u.uAlpha, 1);
    let curShape = '';
    const bindShape = (sh) => {
      if (curShape === sh) return; curShape = sh;
      if (sh === 'cyl') gl.bindBuffer(gl.ARRAY_BUFFER, cylVB); else { gl.bindBuffer(gl.ARRAY_BUFFER, cubeVB); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cubeIB); }
      attrib(pc.a('aPos'), 3, 32, 0); attrib(pc.a('aNrm'), 3, 32, 12); attrib(pc.a('aUv'), 2, 32, 24);
    };
    for (const p of S.model.parts) {
      if (p.bone || !p.tex) continue;
      const po = opts.poses.get(p.id);
      if (po && po.visible === false) continue;
      if (!po && !p.visible) continue;
      if (po && po.visible == null && !p.visible) continue;
      const w = worlds.get(p.id); if (!w) continue;
      gl.bindTexture(gl.TEXTURE_2D, uploadTex(p));
      gl.uniformMatrix4fv(pc.u.uM, false, w.box);
      const b = w.box, n = new Float32Array(9);
      for (let c = 0; c < 3; c++) { const l = Math.hypot(b[c * 4], b[c * 4 + 1], b[c * 4 + 2]) || 1; n[c * 3] = b[c * 4] / l; n[c * 3 + 1] = b[c * 4 + 1] / l; n[c * 3 + 2] = b[c * 4 + 2] / l; }
      gl.uniformMatrix3fv(pc.u.uN, false, n);
      gl.uniform3f(pc.u.uTint, p.id === opts.hover ? 0.12 : 0, p.id === opts.hover ? 0.12 : 0, p.id === opts.hover ? 0.12 : 0);
      bindShape(p.shape === 'cyl' ? 'cyl' : 'box');
      if (p.shape === 'cyl') gl.drawArrays(gl.TRIANGLES, 0, cylN); else gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
    }
    if (texCache.size > S.model.parts.length + 80) for (const [id, e] of texCache) if (!S.model.parts.some((p) => p.id === id)) { gl.deleteTexture(e.t); texCache.delete(id); }

    // рамки выделения и кости
    gl.useProgram(pl.p);
    gl.uniformMatrix4fv(pl.u.uVP, false, R.vp);
    gl.disable(gl.DEPTH_TEST);
    if (!opts.hideHelpers) {
      const selSet = new Set(MC.sels());
      for (const p of S.model.parts) {
        const w = worlds.get(p.id); if (!w) continue;
        if (p.bone) {
          const L = 2.5, j = w.joint;
          const col = selSet.has(p.id) ? [1, 0.9, 0.2, 1] : [0.9, 0.9, 0.9, 0.85];
          const X = M.pt(j, [L, 0, 0]), Y = M.pt(j, [0, L, 0]), Z = M.pt(j, [0, 0, L]), O = M.pt(j, [0, 0, 0]);
          const d = [...O, ...col, ...X, ...col, ...O, ...col, ...Y, ...col, ...O, ...col, ...Z, ...col];
          const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.DYNAMIC_DRAW);
          drawLines(b, gl.LINES, M.ident(), null, 6); gl.deleteBuffer(b);
        } else if (selSet.has(p.id)) drawWire(w.box, p.id === S.sel ? [1, 0.88, 0.25, 1] : [1, 0.62, 0.15, 1]);
      }
    }
    gl.enable(gl.DEPTH_TEST);
  };

  // скриншот/миниатюра (фон как в редакторе)
  R.snapshot = (w, h, withBg) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    if (withBg !== false) { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7); g.addColorStop(0, '#454545'); g.addColorStop(1, '#5a5b5c'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    const s = Math.min(w / canvas.width, h / canvas.height);
    const dw = canvas.width * s, dh = canvas.height * s;
    x.imageSmoothingEnabled = true;
    x.drawImage(canvas, (w - dw) / 2, (h - dh) / 2, dw, dh);
    return c;
  };
})();
