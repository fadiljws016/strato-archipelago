// Strato Archipelago — DOM HUD: flight data boxes, warnings, messages,
// next-ring arrow, and the 2D minimap (islands, runway, rings, aircraft).
'use strict';
window.SA = window.SA || {};

SA.Hud = (function () {
  function el(id) { return document.getElementById(id); }
  const refs = {};
  let msgTimer = 0;

  function init() {
    ['h-alt', 'h-spd', 'h-hdg', 'h-vsi', 'h-mission', 'h-timer', 'h-score', 'h-wind',
      'h-thr', 'thr-bar', 'h-gear', 'h-cam', 'warn', 'msg', 'ring-arrow', 'minimap', 'hud',
      'cockpit-gauges'].forEach(function (id) { refs[id] = el(id); });
  }
  function fmtTime(sec) {
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  function showMessage(html, secs) {
    refs['msg'].innerHTML = html;
    msgTimer = secs || 3;
  }
  function update(dt, st, game) {
    const KT = SA.Aircraft.KT;
    refs['h-alt'].textContent = String(Math.max(0, Math.round(st.y)));
    refs['h-spd'].textContent = String(Math.round(st.speed * KT));
    let hdg = Math.round((-st.yaw * 180 / Math.PI) % 360);
    if (hdg < 0) hdg += 360;
    refs['h-hdg'].textContent = String(hdg).padStart(3, '0') + '°';
    refs['h-vsi'].textContent = (st.vspeed > 0 ? '+' : '') + st.vspeed.toFixed(1);
    const nr = game.rings ? game.rings.nextRing() : null;
    if (game.mode === 'course' && game.rings) {
      refs['h-mission'].innerHTML = game.rings.done
        ? 'RINGS <b>COMPLETE</b> — LAND!'
        : 'RING <b>' + (game.rings.index + 1) + '/' + game.rings.course.rings.length + '</b>';
    } else refs['h-mission'].innerHTML = 'FREE FLIGHT';
    refs['h-timer'].innerHTML = 'TIME <b>' + fmtTime(game.time) + '</b>';
    refs['h-score'].innerHTML = 'SCORE <b>' + game.score + '</b>';
    const w = game.wind;
    refs['h-wind'].innerHTML = 'WIND <b>' + w.dirLabel + ' ' + Math.round(w.speed * KT) + 'kt</b>';
    refs['h-thr'].textContent = Math.round(st.throttle * 100) + '%';
    refs['thr-bar'].style.width = (st.throttle * 100) + '%';
    refs['h-gear'].innerHTML = 'GEAR <b>' + (st.gearDown ? 'DOWN' : 'UP') + '</b> &nbsp; FLAPS <b>' + st.flaps + '</b>';
    refs['h-cam'].innerHTML = 'CAMERA <b>' + (game.camera === 'cockpit' ? 'COCKPIT' : 'CHASE') + '</b> &nbsp;(C)';

    // warnings
    const warn = refs['warn'];
    if (st.stalled && !st.onGround) {
      warn.textContent = 'STALL';
      warn.className = '';
      warn.classList.remove('hidden');
    } else if (!st.gearDown && !st.onGround && st.y < 130 && st.vspeed < 1) {
      warn.textContent = 'GEAR NOT DOWN';
      warn.className = 'gearwarn';
      warn.classList.remove('hidden');
    } else warn.classList.add('hidden');

    // next-ring arrow: rotate toward ring relative to heading
    const arrow = refs['ring-arrow'];
    if (game.mode === 'course' && nr && !st.onGround) {
      const brg = Math.atan2(-(nr.x - st.x), -(nr.z - st.z));
      let rel = brg - st.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      arrow.style.transform = 'translate(-50%,-50%) rotate(' + (rel * 180 / Math.PI - 90) + 'deg)';
      arrow.classList.remove('hidden');
    } else arrow.classList.add('hidden');

    if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) refs['msg'].innerHTML = ''; }
    drawMinimap(st, game);
  }

  function drawMinimap(st, game) {
    const cv = refs['minimap'];
    if (!cv) return;
    const g = cv.getContext('2d');
    const S = cv.width, HALF = 2900;
    function px(x) { return (x + HALF) / (2 * HALF) * S; }
    function pz(z) { return (z + HALF) / (2 * HALF) * S; }
    g.fillStyle = '#0a1f2e'; g.fillRect(0, 0, S, S);
    // land blobs sampled from the real height function, coarse grid
    g.fillStyle = '#2e5d3a';
    for (let gx = 0; gx < 24; gx++) {
      for (let gz = 0; gz < 24; gz++) {
        const wx = -HALF + gx * (2 * HALF / 24) + 66;
        const wz = -HALF + gz * (2 * HALF / 24) + 66;
        if (SA.World.heightAt(wx, wz) > 2) g.fillRect(px(wx) - 3.5, pz(wz) - 3.5, 7.5, 7.5);
      }
    }
    // runway
    g.strokeStyle = '#e8e8e8'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(px(-240 - 329), pz(-1395 + 120)); g.lineTo(px(-240 + 329), pz(-1395 - 120)); g.stroke();
    // rings
    if (game.rings && game.rings.course) {
      const rings = game.rings.course.rings;
      for (let i = 0; i < rings.length; i++) {
        g.beginPath();
        g.arc(px(rings[i][0]), pz(rings[i][2]), 3.4, 0, 6.29);
        g.fillStyle = i < game.rings.index ? '#3ddc68' : (i === game.rings.index ? '#ffc93d' : '#2fb7c9');
        g.fill();
      }
    }
    // aircraft triangle, rotated to heading
    g.save();
    g.translate(px(st.x), pz(st.z));
    g.rotate(-st.yaw);
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(0, -7); g.lineTo(4.6, 5); g.lineTo(0, 2.6); g.lineTo(-4.6, 5); g.closePath(); g.fill();
    g.restore();
    g.fillStyle = '#8fd0ff'; g.font = 'bold 9px Arial'; g.textAlign = 'left';
    g.fillText('N', S / 2 - 3, 11);
  }

  return { init: init, update: update, showMessage: showMessage, fmtTime: fmtTime };
})();
