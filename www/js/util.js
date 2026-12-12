/* Minecraft Studio — утилиты: матрицы, события, сжатие текстур, zip */
(function () {
  'use strict';
  const MC = (window.MC = window.MC || {});

  /* ---------- события ---------- */
  const handlers = {};
  MC.on = (e, f) => (handlers[e] = handlers[e] || []).push(f);
  MC.emit = (e, ...a) => (handlers[e] || []).forEach((f) => { try { f(...a); } catch (err) { console.error(err); } });

  MC.uid = () => Math.random().toString(36).slice(2, 10);
  MC.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  MC.round = (v, s) => (s > 0 ? Math.round(v / s) * s : v);
  MC.fmt = (v) => String(Math.round(v * 1000) / 1000);

  /* ---------- матрицы 4x4 (column-major) ---------- */
  const M = (MC.mat = {});
  M.ident = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  M.mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  M.translate = (x, y, z) => { const m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; };
  M.scale = (x, y, z) => { const m = M.ident(); m[0] = x; m[5] = y; m[10] = z; return m; };
  // углы в градусах, R = Rz * Ry * Rx (как в Minecraft-моделях)
  M.rot = (rx, ry, rz) => {
    const d = Math.PI / 180;
    const cx = Math.cos(rx * d), sx = Math.sin(rx * d);
    const cy = Math.cos(ry * d), sy = Math.sin(ry * d);
    const cz = Math.cos(rz * d), sz = Math.sin(rz * d);
    const m = M.ident();
    m[0] = cz * cy; m[4] = cz * sy * sx - sz * cx; m[8] = cz * sy * cx + sz * sx;
    m[1] = sz * cy; m[5] = sz * sy * sx + cz * cx; m[9] = sz * sy * cx - cz * sx;
    m[2] = -sy;     m[6] = cy * sx;                m[10] = cy * cx;
    return m;
  };
  M.persp = (fovy, asp, n, f) => {
    const t = 1 / Math.tan(fovy / 2);
    const m = new Float32Array(16);
    m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = (2 * f * n) / (n - f);
    return m;
  };
  M.lookAt = (e, t, u) => {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const m = M.ident();
    m[0] = xx; m[4] = xy; m[8] = xz; m[1] = yx; m[5] = yy; m[9] = yz; m[2] = zx; m[6] = zy; m[10] = zz;
    m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    return m;
  };
  M.inv = (a) => {
    const o = new Float32Array(16);
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return M.ident();
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  };
  M.pt = (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
  M.dir = (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
  ];
  // полная проекция (с делением на w) -> [x,y,w] в пикселях
  M.proj = (vp, p, W, H) => {
    const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
    const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
    const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
    return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H, w];
  };
  const V = (MC.vec = {});
  V.dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  V.len = (a) => Math.hypot(a[0], a[1], a[2]);
  V.norm = (a) => { const l = V.len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  V.add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  V.sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  V.mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

  /* ---------- цвета ---------- */
  MC.hex2rgb = (h) => {
    h = String(h || '#000').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  MC.rgb2hex = (r, g, b) => '#' + [r, g, b].map((v) => MC.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

  /* ---------- сжатие текстур (RLE по пикселям) ---------- */
  MC.resOf = (tex) => Math.max(1, Math.round(Math.sqrt(tex.length / 24)));  // атлас: 6 граней × res, высота res
  MC.encTex = (tex) => {
    const u = new Uint32Array(tex.buffer, tex.byteOffset, tex.length / 4);
    const out = [];
    let i = 0;
    while (i < u.length) {
      const v = u[i]; let j = i + 1;
      while (j < u.length && u[j] === v) j++;
      out.push(j - i, v); i = j;
    }
    const bytes = new Uint8Array(new Uint32Array(out).buffer);
    let s = '';
    for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
    return btoa(s);
  };
  MC.decTex = (str) => {
    const bin = atob(str);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const p = new Uint32Array(bytes.buffer);
    let total = 0;
    for (let i = 0; i + 1 < p.length; i += 2) total += p[i];
    const tex = new Uint8ClampedArray(total * 4);
    const u = new Uint32Array(tex.buffer);
    let o = 0;
    for (let i = 0; i + 1 < p.length; i += 2) { u.fill(p[i + 1], o, o + p[i]); o += p[i]; }
    return tex;
  };

  /* ---------- zip (без сжатия) ---------- */
  const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  const crc32 = (d) => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = crcTable[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  MC.zip = (files) => {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let off = 0;
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), name);
      off += 30 + name.length + size;
    }
    let cdSize = 0; central.forEach((c) => (cdSize += c.length));
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  };
})();
