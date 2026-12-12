/* Minecraft Studio — запуск и главный цикл */
(function () {
  'use strict';
  const MC = window.MC, S = MC.S, U = MC.ui, IO = MC.IO;

  function poses() {
    if (MC.Script.rt) return MC.Script.rt.poses;
    const clip = MC.A.clip();
    if (clip && (S.animMode || S.animPlaying)) return MC.A.pose(S.model, clip, S.time);
    return MC.A.base();
  }

  async function boot() {
    const gl = document.getElementById('gl'), ov = document.getElementById('ov');
    try { MC.R.init(gl); } catch (e) { document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#222;color:#fff;z-index:99">Не удалось запустить 3D (WebGL): ' + e.message + '</div>'); return; }
    try { S.flySpeed = parseFloat(localStorage.getItem('mcs.flySpeed')) || 1; S.invertLook = localStorage.getItem('mcs.invert') === '1'; S.noZoom = localStorage.getItem('mcs.nozoom') === '1'; S.space = localStorage.getItem('mcs.space') || 'local'; if (localStorage.getItem('mcs.fly') !== '0') MC.setFly(true); } catch (e) { MC.setFly(true); }
    await IO.Store.init(); await MC.Assets.TexLib.init();
    MC.Edit.init(ov); U.init();
    let m = null;
    try { const id = await IO.Store.current(); if (id) m = await IO.Store.load(id); } catch (e) {}
    if (m) IO.setModel(m, { noSave: true }); else { IO.newModel('Человек'); }
    U.syncHistory();

    const octx = ov.getContext('2d');
    let prev = performance.now();
    function frame(now) {
      const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
      // джойстик: двигает точку, вокруг которой вращается камера
      const c = MC.cam;
      if (S.camLock) { /* камера закреплена */ }
      else if (c.fly) {
        const sp = 70 * (S.flySpeed || 1) * dt;
        if (U.joy[0] || U.joy[1]) MC.camMove(U.joy[0] * sp, 0, -U.joy[1] * sp);
        if (U.vert) MC.camMove(0, U.vert * sp, 0);
      } else {
        const sp = c.dist * 0.9 * dt;
        if (U.joy[0] || U.joy[1]) {
          const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
          c.target[0] += (fx * -U.joy[1] + rx * U.joy[0]) * sp; c.target[2] += (fz * -U.joy[1] + rz * U.joy[0]) * sp;
        }
        if (U.vert) c.target[1] += U.vert * sp;
      }
      // время анимации
      const clip = MC.A.clip();
      if (S.animPlaying && clip && !MC.Script.rt) {
        S.time += dt;
        if (S.time >= clip.length) { if (clip.loop) S.time %= clip.length; else { S.time = clip.length; S.animPlaying = false; U.render(); } }
        U.syncAnim();
      }
      MC.R.shift += (MC.R.shiftTarget - MC.R.shift) * Math.min(1, dt * 10);
      let ps; if (MC.Script.rt) ps = MC.Script.tick(dt) || MC.Script.rt.poses; else ps = poses();
      MC.R.render({ poses: ps, hideHelpers: U.hideHelpers || !!MC.Script.rt });
      if (U.hideHelpers || MC.Script.rt) { octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, ov.width, ov.height); }
      else { if (ov.width !== gl.width || ov.height !== gl.height) { ov.width = gl.width; ov.height = gl.height; } MC.Edit.drawOverlay(octx); }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    window.addEventListener('beforeunload', () => { try { IO.saveNow(); } catch (e) {} });
    document.addEventListener('visibilitychange', () => { if (document.hidden) IO.saveNow(); });
    window.__ready = true;
  }
  boot().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;inset:0;z-index:99;background:#300;color:#fff;padding:16px;overflow:auto">' + (e.stack || e) + '</pre>'); });
})();
