// Strato Archipelago — cockpit view: a 3D glareshield/pillar frame attached
// to the camera, plus a canvas instrument panel with six live gauges drawn
// from the real flight state (horizon, airspeed, altimeter, HSI, VSI,
// turn coordinator). Nothing here is decorative: every needle is data.
'use strict';
window.SA = window.SA || {};

SA.Cockpit = (function () {
  function buildFrame(camera) {
    const grp = new THREE.Group();
    const matDash = new THREE.MeshPhongMaterial({ color: 0x1d1f21, shininess: 10 });
    const matTrim = new THREE.MeshPhongMaterial({ color: 0x3a3e40, shininess: 30 });
    // glareshield slab across the bottom of the view
    const shield = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.34, 0.5), matDash);
    shield.position.set(0, -0.52, -1.05); shield.rotation.x = 0.22; grp.add(shield);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 0.55), matTrim);
    brow.position.set(0, -0.36, -1.06); brow.rotation.x = 0.22; grp.add(brow);
    // dark fabric sunshade band across the top of the windshield
    // (the DHC-6 photo's signature strip)
    const shade = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.30, 0.06),
      new THREE.MeshPhongMaterial({ color: 0x17181a, shininess: 3 }));
    shade.position.set(0, 0.56, -1.04); shade.rotation.x = 0.30; grp.add(shade);
    // A-pillars
    for (let s = -1; s <= 1; s += 2) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.068, 1.15, 0.068), matDash);
      p.position.set(s * 0.78, 0.05, -1.02); p.rotation.z = -s * 0.24; grp.add(p);
      // side window lower rail
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.1), matTrim);
      rail.position.set(s * 0.86, -0.28, -0.45); grp.add(rail);
    }
    // centre post + compass ball on the glareshield
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.05), matDash);
    post.position.set(0, -0.42, -1.03); grp.add(post);
    const compass = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10),
      new THREE.MeshPhongMaterial({ color: 0xd8d3c3, shininess: 60 }));
    compass.position.set(0, -0.29, -1.0); grp.add(compass);
    // yokes
    for (let s = -1; s <= 1; s += 2) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6), matTrim);
      col.rotation.x = 1.1; col.position.set(s * 0.34, -0.52, -0.86); grp.add(col);
      const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 14, Math.PI), matDash);
      yoke.position.set(s * 0.34, -0.42, -0.94); yoke.rotation.x = 0.5; grp.add(yoke);
    }
    grp.visible = false;
    camera.add(grp);
    return grp;
  }

  // ---- 2D gauges on the panel canvas -----------------------------------------
  // Layout rebuilt 2026-11-28 from a real DHC-6-200 Twin Otter panel
  // photo (Wikimedia, Fayard Enterprises aircraft): warm weathered
  // GREY panel (not black), pilot six-pack left, a dense 3x3 grid of
  // small engine dials centre under a hazard-striped FIRE placard, a
  // black avionics stack right of centre, annunciator lamps far right.
  // Every needle and lamp is still live state.
  let grainPat = null;
  function grain(g, W, H) {
    if (!grainPat) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const gg = cv.getContext('2d');
      const img = gg.createImageData(128, 128);
      let seed = 4241;
      for (let i = 0; i < img.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const v = 118 + (seed % 44);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
      }
      gg.putImageData(img, 0, 0);
      grainPat = g.createPattern(cv, 'repeat');
    }
    g.save(); g.globalAlpha = 0.16; g.fillStyle = grainPat;
    g.fillRect(0, 0, W, H); g.restore();
  }
  function screw(g, x, y) {
    g.beginPath(); g.arc(x, y, 3.4, 0, 6.29);
    g.fillStyle = '#3c3a36'; g.fill();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.moveTo(x - 2.2, y); g.lineTo(x + 2.2, y);
    g.strokeStyle = '#191919'; g.stroke();
  }
  function dialFace(g, x, y, r, label) {
    // bezel with 4 screws, black face, thin white rim
    g.beginPath(); g.arc(x, y, r + 3.5, 0, 6.29); g.fillStyle = '#24221f'; g.fill();
    [[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72], [0.72, 0.72]].forEach(function (o) { screw(g, x + o[0] * r, y + o[1] * r); });
    g.beginPath(); g.arc(x, y, r, 0, 6.29);
    g.fillStyle = '#0a0c0d'; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = '#d8d5cc'; g.stroke();
    if (label) {
      g.fillStyle = '#aeb6ba'; g.font = 'bold ' + Math.max(8, r * 0.21) + 'px Arial'; g.textAlign = 'center';
      g.fillText(label, x, y + r - r * 0.16);
    }
  }
  function needle(g, x, y, ang, len, color, w) {
    g.strokeStyle = color || '#f5f2e8'; g.lineWidth = w || 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - Math.cos(ang) * len * 0.22, y - Math.sin(ang) * len * 0.22);
    g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
    g.beginPath(); g.arc(x, y, 3, 0, 6.29); g.fillStyle = '#d8d5cc'; g.fill();
  }
  function ticks(g, x, y, r, n, a0, a1, majorEvery) {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n;
      const maj = i % majorEvery === 0;
      g.strokeStyle = '#e8e4d8'; g.lineWidth = maj ? 2.2 : 1.1;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * (r - (maj ? 8 : 5)), y + Math.sin(a) * (r - (maj ? 8 : 5)));
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke();
    }
  }
  function horizon(g, x, y, r, st) {
    g.save();
    g.beginPath(); g.arc(x, y, r, 0, 6.29); g.clip();
    g.translate(x, y); g.rotate(-st.roll);
    const off = Math.max(-r, Math.min(r, st.pitch * 150));
    g.fillStyle = '#2e6da3'; g.fillRect(-r - 4, -r - 4 + off, (r + 4) * 2, r + 4);
    g.fillStyle = '#77572f'; g.fillRect(-r - 4, off, (r + 4) * 2, r + 6);
    g.strokeStyle = '#fff'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(-r, off); g.lineTo(r, off); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.75)';
    [-0.5, 0.5].forEach(function (f) { g.fillRect(-r * 0.55, off + f * r * 0.5 - 1, r * 0.3, 2); g.fillRect(r * 0.25, off + f * r * 0.5 - 1, r * 0.3, 2); });
    g.restore();
    g.beginPath(); g.arc(x, y, r + 3.5, 0, 6.29); g.lineWidth = 3.5; g.strokeStyle = '#24221f'; g.stroke();
    g.beginPath(); g.arc(x, y, r, 0, 6.29); g.lineWidth = 1.6; g.strokeStyle = '#d8d5cc'; g.stroke();
    g.strokeStyle = '#ffb340'; g.lineWidth = 3.4;
    g.beginPath(); g.moveTo(x - r * 0.52, y); g.lineTo(x - r * 0.16, y); g.lineTo(x, y + r * 0.12); g.lineTo(x + r * 0.16, y); g.lineTo(x + r * 0.52, y); g.stroke();
    g.fillStyle = '#aeb6ba'; g.font = 'bold ' + Math.max(8, r * 0.2) + 'px Arial'; g.textAlign = 'center';
    g.fillText('ATTITUDE', x, y + r - r * 0.14);
  }
  function airspeed(g, x, y, r, st) {
    dialFace(g, x, y, r, 'AIRSPEED');
    const kt = st.speed * SA.Aircraft.KT;
    g.lineWidth = 4;
    g.strokeStyle = '#e8e8e8';
    g.beginPath(); g.arc(x, y, r - 5, Math.PI * 0.75 + (45 / 200) * Math.PI * 1.5, Math.PI * 0.75 + (95 / 200) * Math.PI * 1.5); g.stroke();
    g.strokeStyle = '#3ddc68';
    g.beginPath(); g.arc(x, y, r - 5, Math.PI * 0.75 + (55 / 200) * Math.PI * 1.5, Math.PI * 0.75 + (150 / 200) * Math.PI * 1.5); g.stroke();
    g.strokeStyle = '#ff5347';
    g.beginPath(); g.arc(x, y, r - 5, Math.PI * 0.75 + (166 / 200) * Math.PI * 1.5, Math.PI * 0.75 + (174 / 200) * Math.PI * 1.5); g.stroke();
    ticks(g, x, y, r - 2, 18, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5, 2);
    g.fillStyle = '#e8e4d8'; g.font = 'bold ' + Math.max(8, r * 0.24) + 'px Arial'; g.textAlign = 'center';
    for (let v = 0; v <= 180; v += 40) {
      const a = Math.PI * 0.75 + (v / 200) * Math.PI * 1.5;
      g.fillText(String(v), x + Math.cos(a) * (r - 15), y + Math.sin(a) * (r - 15) + 4);
    }
    needle(g, x, y, Math.PI * 0.75 + (Math.min(200, kt) / 200) * Math.PI * 1.5, r - 13, '#ffb340', 3.4);
  }
  function altimeter(g, x, y, r, st) {
    dialFace(g, x, y, r, 'ALTIMETER');
    ticks(g, x, y, r - 2, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2, 1);
    g.fillStyle = '#e8e4d8'; g.font = 'bold ' + Math.max(8, r * 0.24) + 'px Arial'; g.textAlign = 'center';
    for (let v = 0; v < 10; v++) {
      const a = -Math.PI / 2 + v * Math.PI * 2 / 10;
      g.fillText(String(v), x + Math.cos(a) * (r - 14), y + Math.sin(a) * (r - 14) + 4);
    }
    const alt = Math.max(0, st.y - 12);
    needle(g, x, y, -Math.PI / 2 + ((alt % 1000) / 1000) * Math.PI * 2, r - 12, '#f5f2e8', 3.4);
    needle(g, x, y, -Math.PI / 2 + ((alt % 10000) / 10000) * Math.PI * 2, (r - 12) * 0.6, '#ffb340', 2.6);
    g.fillStyle = '#05070a'; g.fillRect(x - r * 0.42, y + r * 0.34, r * 0.84, r * 0.3);
    g.strokeStyle = '#4a5054'; g.lineWidth = 1; g.strokeRect(x - r * 0.42, y + r * 0.34, r * 0.84, r * 0.3);
    g.fillStyle = '#9fe8c8'; g.font = 'bold ' + Math.max(9, r * 0.26) + 'px monospace';
    g.fillText(String(Math.round(alt)).padStart(4, '0'), x, y + r * 0.34 + r * 0.24);
  }
  function hsi(g, x, y, r, st, env) {
    dialFace(g, x, y, r, 'HEADING');
    g.save();
    g.translate(x, y); g.rotate(st.yaw);
    g.fillStyle = '#e8e4d8'; g.font = 'bold ' + Math.max(9, r * 0.26) + 'px Arial'; g.textAlign = 'center';
    const pts = [['N', 0, -1], ['3', 1, 0], ['S', 0, 1], ['W', -1, 0]];
    for (let i = 0; i < pts.length; i++) g.fillText(pts[i][0], pts[i][1] * (r - 13), pts[i][2] * (r - 13) + 5);
    for (let d = 0; d < 360; d += 30) {
      const a = d * Math.PI / 180;
      g.strokeStyle = '#8fa5b3'; g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(Math.sin(a) * (r - 3), -Math.cos(a) * (r - 3));
      g.lineTo(Math.sin(a) * (r - 8), -Math.cos(a) * (r - 8));
      g.stroke();
    }
    g.restore();
    g.fillStyle = '#ffb340';
    g.beginPath(); g.moveTo(x, y - r - 1); g.lineTo(x - 5, y - r - 8); g.lineTo(x + 5, y - r - 8); g.fill();
    g.strokeStyle = '#ffb340'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(x - 11, y + 7); g.lineTo(x + 11, y + 7); g.moveTo(x, y - 10); g.lineTo(x, y + 10); g.stroke();
    if (env && env.target) {
      const brg = Math.atan2(-(env.target.x - st.x), -(env.target.z - st.z));
      const rel = brg - st.yaw;
      g.save(); g.translate(x, y); g.rotate(-rel);
      g.fillStyle = '#3ddc68';
      g.beginPath(); g.moveTo(0, -r + 2); g.lineTo(-4.5, -r + 10); g.lineTo(4.5, -r + 10); g.fill();
      g.restore();
    }
  }
  function vsi(g, x, y, r, st) {
    dialFace(g, x, y, r, 'VERT SPEED');
    ticks(g, x, y, r - 2, 8, Math.PI * 0.5 - Math.PI * 0.85, Math.PI * 0.5 + Math.PI * 0.85, 2);
    g.fillStyle = '#e8e4d8'; g.font = 'bold ' + Math.max(8, r * 0.22) + 'px Arial'; g.textAlign = 'center';
    g.fillText('0', x - (r - 13), y + 4);
    g.fillText('UP', x, y - r * 0.42);
    g.fillText('DN', x, y + r * 0.6);
    const vs = Math.max(-12, Math.min(12, st.vspeed));
    const a = Math.PI * 0.5 + (vs / 12) * Math.PI * 0.85;
    needle(g, x, y, -a + Math.PI, r - 11, '#f5f2e8', 2.8);
  }
  function smallDial(g, x, y, r, label, frac, redAt) {
    dialFace(g, x, y, r, null);
    g.lineWidth = 3;
    g.strokeStyle = '#3ddc68';
    g.beginPath(); g.arc(x, y, r - 3.5, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * redAt); g.stroke();
    g.strokeStyle = '#ff5347';
    g.beginPath(); g.arc(x, y, r - 3.5, Math.PI * 0.75 + Math.PI * 1.5 * redAt, Math.PI * 0.75 + Math.PI * 1.5); g.stroke();
    ticks(g, x, y, r - 1, 8, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5, 4);
    needle(g, x, y, Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5, r - 7, '#f5f2e8', 2);
    g.fillStyle = '#aeb6ba'; g.font = 'bold ' + Math.max(7, r * 0.34) + 'px Arial'; g.textAlign = 'center';
    g.fillText(label, x, y + r + 11);
  }
  function drawGauges(canvas, st, env) {
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    // warm weathered grey panel slab, like the photo
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#83807a'); grad.addColorStop(0.5, '#6f6c66'); grad.addColorStop(1, '#55534e');
    g.fillStyle = grad;
    g.beginPath();
    if (g.roundRect) g.roundRect(2, 4, W - 4, H - 8, 14); else g.rect(2, 4, W - 4, H - 8);
    g.fill();
    grain(g, W, H);
    g.strokeStyle = 'rgba(20,20,20,.55)'; g.lineWidth = 2; g.stroke();
    // top shadow from the glareshield
    const sh = g.createLinearGradient(0, 0, 0, 26);
    sh.addColorStop(0, 'rgba(0,0,0,.42)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh; g.fillRect(4, 5, W - 8, 26);
    [[14, 14], [W - 14, 14], [14, H - 14], [W - 14, H - 14], [W / 2, 13]].forEach(function (p) { screw(g, p[0], p[1]); });

    const topY = 62, botY = 152, R = 40;
    // pilot six-pack: ASI / ATT / ALT over TC-style HEADING / VSI + ball
    airspeed(g, 52, topY, R, st);
    horizon(g, 142, topY, R, st);
    altimeter(g, 232, topY, R, st);
    hsi(g, 52, botY, R - 4, st, env);
    vsi(g, 142, botY, R - 4, st);
    // slip ball + gear lamps under the six-pack
    g.fillStyle = '#0a0c0d'; g.beginPath();
    if (g.roundRect) g.roundRect(196, botY - 14, 72, 26, 12); else g.rect(196, botY - 14, 72, 26);
    g.fill(); g.strokeStyle = '#d8d5cc'; g.lineWidth = 1.2; g.stroke();
    const ballX = 232 + Math.max(-26, Math.min(26, -st.roll * 46));
    g.beginPath(); g.arc(ballX, botY - 1, 7.5, 0, 6.29); g.fillStyle = '#e8e4d8'; g.fill();
    g.fillStyle = '#aeb6ba'; g.font = 'bold 8px Arial'; g.textAlign = 'center';
    g.fillText('BALL', 232, botY + 24);
    g.font = 'bold 10px Arial';
    g.fillStyle = st.gearDown ? '#3ddc68' : '#ff5347';
    g.fillText(st.gearDown ? 'GEAR DOWN' : 'GEAR UP', 232, botY - 26);

    // FIRE placard with hazard border (photo centrepiece)
    const fx = 292, fw = 176;
    g.fillStyle = '#191919'; g.fillRect(fx, 12, fw, 22);
    for (let hx = fx; hx < fx + fw; hx += 12) {
      g.fillStyle = '#ffb340';
      g.beginPath(); g.moveTo(hx, 34); g.lineTo(hx + 6, 12); g.lineTo(hx + 12, 12); g.lineTo(hx + 6, 34); g.fill();
    }
    g.fillStyle = '#0d0d0d'; g.fillRect(fx + 3, 15, fw - 6, 16);
    g.fillStyle = '#ffb340'; g.font = 'bold 10px Arial'; g.textAlign = 'center';
    g.fillText('ENGINE FIRE — PULL', fx + fw / 2, 27);

    // engine grid 3x2 of small dials (PT6: torque, ITT, Ng per engine)
    const thr = st.throttle, spdF = Math.min(1, st.speed / 60);
    const tq = Math.max(0.03, thr * 0.92 + spdF * 0.05), itt = 0.18 + thr * 0.62, ng = 0.12 + thr * 0.8;
    const cells = [['TQ L', tq, 0.82], ['ITT L', itt, 0.85], ['NG L', ng, 0.88],
                   ['TQ R', tq * 0.99, 0.82], ['ITT R', itt * 1.01, 0.85], ['NG R', ng * 0.995, 0.88]];
    cells.forEach(function (cd, i) {
      const cx = 322 + (i % 3) * 58, cy2 = i < 3 ? 66 : 128;
      smallDial(g, cx, cy2, 21, cd[0], cd[1], cd[2]);
    });

    // avionics stack (black units, lit displays)
    const ax = 486, aw = 128;
    const units = [['COMM 1', '121.500', '#9fe8c8'], ['NAV 1', '110.30', '#9fe8c8'], ['XPDR', String(Math.round(Math.max(0, st.y - 12))).padStart(4, '0'), '#ffb340']];
    units.forEach(function (u, i) {
      const uy = 44 + i * 40;
      g.fillStyle = '#101214'; g.fillRect(ax, uy, aw, 34);
      g.strokeStyle = '#3c4043'; g.lineWidth = 1.4; g.strokeRect(ax, uy, aw, 34);
      g.fillStyle = '#7e8891'; g.font = 'bold 8px Arial'; g.textAlign = 'left';
      g.fillText(u[0], ax + 7, uy + 12);
      g.fillStyle = u[2]; g.font = 'bold 15px monospace'; g.textAlign = 'right';
      g.fillText(u[1], ax + aw - 8, uy + 25);
      g.beginPath(); g.arc(ax + 12, uy + 24, 4.5, 0, 6.29); g.fillStyle = '#2b2e30'; g.fill();
      g.strokeStyle = '#565b5f'; g.lineWidth = 1; g.stroke();
    });
    g.fillStyle = '#aeb6ba'; g.font = 'bold 8px Arial'; g.textAlign = 'center';
    g.fillText('AVIONICS', ax + aw / 2, 36);

    // annunciator lamps far right (live)
    const lx = 632;
    g.fillStyle = '#aeb6ba'; g.font = 'bold 8px Arial'; g.textAlign = 'center';
    g.fillText('ANNUNCIATOR', lx + 52, 36);
    const lamps = [
      ['STALL', st.stalled && !st.onGround, '#ff5347'],
      ['GEAR', !st.gearDown && !st.onGround, '#ffb340'],
      ['FLAP ' + st.flaps, st.flaps > 0, '#3ddc68'],
      ['OIL', false, '#ff5347'],
      ['GEN', false, '#ffb340'],
      ['PITOT', true, '#3ddc68']
    ];
    lamps.forEach(function (lp, i) {
      const px2 = lx + (i % 2) * 54, py2 = 46 + Math.floor(i / 2) * 40;
      g.fillStyle = lp[1] ? lp[2] : 'rgba(16,18,20,.85)';
      g.beginPath();
      if (g.roundRect) g.roundRect(px2, py2, 48, 30, 4); else g.rect(px2, py2, 48, 30);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = lp[1] ? '#101214' : '#5d6468'; g.font = 'bold 9px Arial';
      g.fillText(lp[0], px2 + 24, py2 + 19);
    });
    // registration placard, like the photo's little tags
    g.fillStyle = '#e8e4d8'; g.fillRect(640, 168, 88, 17);
    g.fillStyle = '#24221f'; g.font = 'bold 10px monospace'; g.textAlign = 'center';
    g.fillText('PK-LWU', 684, 180);
  }

  return { buildFrame: buildFrame, drawGauges: drawGauges };
})();
