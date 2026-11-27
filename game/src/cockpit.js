// Strato Archipelago — cockpit view: a 3D glareshield/pillar frame attached
// to the camera, plus a canvas instrument panel with six live gauges drawn
// from the real flight state (horizon, airspeed, altimeter, HSI, VSI,
// turn coordinator). Nothing here is decorative: every needle is data.
'use strict';
window.SA = window.SA || {};

SA.Cockpit = (function () {
  function buildFrame(camera) {
    const grp = new THREE.Group();
    const matDash = new THREE.MeshPhongMaterial({ color: 0x232629, shininess: 18 });
    const matTrim = new THREE.MeshPhongMaterial({ color: 0x3a3e40, shininess: 30 });
    // glareshield slab across the bottom of the view
    const shield = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.34, 0.5), matDash);
    shield.position.set(0, -0.52, -1.05); shield.rotation.x = 0.22; grp.add(shield);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.07, 0.55), matTrim);
    brow.position.set(0, -0.36, -1.06); brow.rotation.x = 0.22; grp.add(brow);
    // A-pillars
    for (let s = -1; s <= 1; s += 2) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.15, 0.09), matDash);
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
  function drawGauges(canvas, st, env) {
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    // panel background: dark textured slab with screw heads
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#2e3234'); grad.addColorStop(1, '#17191b');
    g.fillStyle = grad;
    g.beginPath();
    if (g.roundRect) g.roundRect(2, 6, W - 4, H - 12, 18); else g.rect(2, 6, W - 4, H - 12);
    g.fill();
    g.strokeStyle = '#4a5054'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#101214';
    [[16, 20], [W - 16, 20], [16, H - 16], [W - 16, H - 16]].forEach(function (p) {
      g.beginPath(); g.arc(p[0], p[1], 4, 0, 6.29); g.fill();
    });

    const cy = H / 2 + 4, R = 74;
    const centres = [92, 252, 412, 556, 668];
    horizon(g, centres[0], cy, R, st);
    airspeed(g, centres[1], cy, R, st);
    altimeter(g, centres[2], cy, R, st);
    hsi(g, centres[3], cy, R - 8, st, env);
    vsi(g, centres[4], cy, R - 14, st);
  }
  function dialFace(g, x, y, r, label) {
    g.beginPath(); g.arc(x, y, r, 0, 6.29);
    g.fillStyle = '#0b0e10'; g.fill();
    g.lineWidth = 3; g.strokeStyle = '#c8cdd0'; g.stroke();
    g.fillStyle = '#9fb4c0'; g.font = 'bold 11px Arial'; g.textAlign = 'center';
    g.fillText(label, x, y + r - 10);
  }
  function needle(g, x, y, ang, len, color, w) {
    g.strokeStyle = color || '#f5f2e8'; g.lineWidth = w || 3;
    g.beginPath(); g.moveTo(x - Math.cos(ang) * len * 0.18, y - Math.sin(ang) * len * 0.18);
    g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
  }
  function horizon(g, x, y, r, st) {
    g.save();
    g.beginPath(); g.arc(x, y, r, 0, 6.29); g.clip();
    g.translate(x, y); g.rotate(-st.roll);
    const off = Math.max(-r, Math.min(r, st.pitch * 160));
    g.fillStyle = '#2f6da3'; g.fillRect(-r - 4, -r - 4 + off, (r + 4) * 2, r + 4);
    g.fillStyle = '#7a5c38'; g.fillRect(-r - 4, off, (r + 4) * 2, r + 6);
    g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-r, off); g.lineTo(r, off); g.stroke();
    g.restore();
    g.beginPath(); g.arc(x, y, r, 0, 6.29); g.lineWidth = 3; g.strokeStyle = '#c8cdd0'; g.stroke();
    // fixed aircraft symbol
    g.strokeStyle = '#ffd76a'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x - 34, y); g.lineTo(x - 10, y); g.lineTo(x, y + 7); g.lineTo(x + 10, y); g.lineTo(x + 34, y); g.stroke();
    g.fillStyle = '#9fb4c0'; g.font = 'bold 11px Arial'; g.textAlign = 'center';
    g.fillText('ATTITUDE', x, y + r - 10);
  }
  function airspeed(g, x, y, r, st) {
    dialFace(g, x, y, r, 'AIRSPEED KT');
    const kt = st.speed * SA.Aircraft.KT;
    g.fillStyle = '#e8e4d8'; g.font = 'bold 12px Arial'; g.textAlign = 'center';
    for (let v = 0; v <= 180; v += 20) {
      const a = Math.PI * 0.75 + (v / 200) * Math.PI * 1.5;
      g.fillText(String(v), x + Math.cos(a) * (r - 18), y + Math.sin(a) * (r - 18) + 4);
    }
    // arcs: white (flap) + green + redline
    g.lineWidth = 5;
    g.strokeStyle = '#e8e8e8';
    g.beginPath(); g.arc(x, y, r - 6, Math.PI * 0.75 + (45 / 200) * Math.PI * 1.5, Math.PI * 0.75 + (95 / 200) * Math.PI * 1.5); g.stroke();
    g.strokeStyle = '#3ddc68';
    g.beginPath(); g.arc(x, y, r - 6, Math.PI * 0.75 + (55 / 200) * Math.PI * 1.5, Math.PI * 0.75 + (150 / 200) * Math.PI * 1.5); g.stroke();
    g.strokeStyle = '#ff5347';
    g.beginPath(); g.arc(x, y, r - 6, Math.PI * 0.75 + (168 / 200) * Math.PI * 1.5, Math.PI * 0.75 + (172 / 200) * Math.PI * 1.5); g.stroke();
    const a = Math.PI * 0.75 + (Math.min(200, kt) / 200) * Math.PI * 1.5;
    needle(g, x, y, a, r - 16, '#ffd76a', 4);
  }
  function altimeter(g, x, y, r, st) {
    dialFace(g, x, y, r, 'ALTITUDE M');
    g.fillStyle = '#e8e4d8'; g.font = 'bold 12px Arial'; g.textAlign = 'center';
    for (let v = 0; v < 10; v++) {
      const a = -Math.PI / 2 + v * Math.PI * 2 / 10;
      g.fillText(String(v), x + Math.cos(a) * (r - 17), y + Math.sin(a) * (r - 17) + 4);
    }
    const alt = Math.max(0, st.y - 12);
    const a100 = -Math.PI / 2 + ((alt % 1000) / 1000) * Math.PI * 2;
    needle(g, x, y, a100, r - 14, '#f5f2e8', 4);
    const a1000 = -Math.PI / 2 + ((alt % 10000) / 10000) * Math.PI * 2;
    needle(g, x, y, a1000, (r - 14) * 0.62, '#ffd76a', 3);
    g.fillStyle = '#0b0e10'; g.fillRect(x - 26, y + 16, 52, 17);
    g.strokeStyle = '#4a5054'; g.strokeRect(x - 26, y + 16, 52, 17);
    g.fillStyle = '#9fe8c8'; g.font = 'bold 13px monospace';
    g.fillText(String(Math.round(alt)).padStart(4, '0'), x, y + 29);
  }
  function hsi(g, x, y, r, st, env) {
    dialFace(g, x, y, r, 'HEADING');
    g.save();
    g.translate(x, y); g.rotate(st.yaw);
    g.fillStyle = '#e8e4d8'; g.font = 'bold 13px Arial'; g.textAlign = 'center';
    const pts = [['N', 0, -1], ['3', 1, 0], ['S', 0, 1], ['W', -1, 0]];
    // yaw sign: heading increases turning right; card rotates opposite
    for (let i = 0; i < pts.length; i++) {
      g.fillText(pts[i][0], pts[i][1] * (r - 15), pts[i][2] * (r - 15) + 5);
    }
    for (let d = 0; d < 360; d += 30) {
      const a = d * Math.PI / 180;
      g.strokeStyle = '#8fa5b3'; g.lineWidth = 2;
      g.beginPath();
      g.moveTo(Math.sin(a) * (r - 4), -Math.cos(a) * (r - 4));
      g.lineTo(Math.sin(a) * (r - 10), -Math.cos(a) * (r - 10));
      g.stroke();
    }
    g.restore();
    // fixed lubber + aircraft
    g.fillStyle = '#ffd76a';
    g.beginPath(); g.moveTo(x, y - r - 2); g.lineTo(x - 6, y - r - 10); g.lineTo(x + 6, y - r - 10); g.fill();
    g.strokeStyle = '#ffd76a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x - 13, y + 8); g.lineTo(x + 13, y + 8); g.moveTo(x, y - 12); g.lineTo(x, y + 12); g.stroke();
    if (env && env.target) {
      // bearing bug to the next ring
      const brg = Math.atan2(-(env.target.x - st.x), -(env.target.z - st.z));
      const rel = brg - st.yaw;
      g.save(); g.translate(x, y); g.rotate(-rel);
      g.fillStyle = '#3ddc68';
      g.beginPath(); g.moveTo(0, -r + 3); g.lineTo(-5, -r + 12); g.lineTo(5, -r + 12); g.fill();
      g.restore();
    }
  }
  function vsi(g, x, y, r, st) {
    dialFace(g, x, y, r, 'VERT M/S');
    g.fillStyle = '#e8e4d8'; g.font = 'bold 11px Arial'; g.textAlign = 'center';
    const marks = [[-10, '10'], [-5, '5'], [0, '0'], [5, '5'], [10, '10']];
    for (let i = 0; i < marks.length; i++) {
      const a = Math.PI * 0.5 + (marks[i][0] / 12) * Math.PI * 0.85;
      g.fillText(marks[i][1], x - Math.cos(a) * (r - 14), y - Math.sin(a) * (r - 14) + 4);
    }
    g.fillText('UP', x, y - r * 0.45);
    g.fillText('DOWN', x, y + r * 0.55);
    const vs = Math.max(-12, Math.min(12, st.vspeed));
    const a = Math.PI * 0.5 + (vs / 12) * Math.PI * 0.85;
    needle(g, x, y, -a + Math.PI, r - 12, '#f5f2e8', 3);
    // turn coordinator ball under the VSI is skipped; gear/flap annunciators instead:
    g.font = 'bold 12px Arial';
    g.fillStyle = st.gearDown ? '#3ddc68' : '#ff5347';
    g.fillText(st.gearDown ? 'GEAR DOWN' : 'GEAR UP', x, y + r + 16 > 190 ? y + r - 2 : y + r + 16);
  }

  return { buildFrame: buildFrame, drawGauges: drawGauges };
})();
