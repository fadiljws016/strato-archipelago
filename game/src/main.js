// Strato Archipelago — main: renderer, game states, cameras, wind, traffic,
// autopilot (also the demo mode and the end-to-end completability proof),
// landing scoring, crash handling, results.
'use strict';
window.SA = window.SA || {};

(function () {
  const RW = SA.World.RUNWAY;
  const RW_B = SA.World.RUNWAY_B;
  function runwayById(id) { return id === 'B' ? RW_B : RW; }
  function startRunway() {
    if (game.mode === 'course' && rings.course) return runwayById(rings.course.from);
    return RW;
  }
  function targetRunway() {
    if (game.mode === 'course' && rings.course) return runwayById(rings.course.to);
    return RW;
  }
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 12000);
  scene.add(camera);
  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const world = SA.World.build(scene);

  const acModel = SA.Aircraft.buildModel();
  scene.add(acModel.root);
  acModel.root.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });

  const rings = SA.Rings.create(scene);
  const cockpitFrame = SA.Cockpit.buildFrame(camera);
  const gaugesCanvas = document.getElementById('cockpit-gauges');

  const st = SA.Aircraft.createState();
  const game = {
    state: 'title', mode: 'course', courseIdx: 0, camera: 'chase',
    time: 0, score: 0, rings: rings, wind: { dir: 0.6, speed: 4, dirLabel: 'NW' },
    started: false, tookOff: false, landed: false, results: null,
    auto: false, autoPhase: 'takeoff', msgCooldown: 0
  };
  SA.Game = game; SA.State = st;

  // --- wind ---------------------------------------------------------------------
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  function setWind(course) {
    game.wind.speed = course ? course.wind : 4;
    game.wind.dir = 0.6 + Math.random() * 0.5;
    const hdg = ((Math.round((-game.wind.dir * 180 / Math.PI) % 360) + 360) % 360);
    game.wind.dirLabel = COMPASS[Math.round(hdg / 45) % 8];
  }
  function windVector(t) {
    const gust = game.courseIdx === 3 ? Math.sin(t * 0.7) * 3.2 + Math.sin(t * 1.9) * 1.6 : Math.sin(t * 0.23) * 0.8;
    const sp = Math.max(0, game.wind.speed + gust);
    return { x: Math.sin(game.wind.dir) * sp, z: Math.cos(game.wind.dir) * sp };
  }

  // --- traffic: two AI aircraft on circuits --------------------------------------
  const traffic = [];
  function buildTrafficPlane(color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshPhongMaterial({ color: color, shininess: 40 });
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.45, 9, 10), mat);
    fus.rotation.x = Math.PI / 2; g.add(fus);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.18, 1.9), mat);
    wing.position.set(0, 0.5, -0.6); g.add(wing);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 1.1), mat);
    tail.position.set(0, 0.4, 4.3); g.add(tail);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 1.2), mat);
    fin.position.set(0, 1.1, 4.3); g.add(fin);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.4, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x222222 }));
    prop.position.set(0, 0, -4.7); g.add(prop);
    g.userData.prop = prop;
    scene.add(g);
    return g;
  }
  traffic.push({ g: buildTrafficPlane(0xd8d3c3), cx: 200, cz: -1200, r: 420, alt: 430, sp: 0.055, ph: 0 });
  traffic.push({ g: buildTrafficPlane(0xb8563e), cx: -1500, cz: -1250, r: 350, alt: 680, sp: -0.07, ph: 2.4 });
  function updateTraffic(t) {
    for (let i = 0; i < traffic.length; i++) {
      const tr = traffic[i];
      const a = tr.ph + t * tr.sp;
      const x = tr.cx + Math.cos(a) * tr.r, z = tr.cz + Math.sin(a) * tr.r;
      const a2 = a + 0.02 * Math.sign(tr.sp);
      const nx = tr.cx + Math.cos(a2) * tr.r, nz = tr.cz + Math.sin(a2) * tr.r;
      tr.g.position.set(x, tr.alt + Math.sin(t * 0.5 + tr.ph) * 6, z);
      tr.g.lookAt(nx, tr.g.position.y, nz);
      tr.g.rotation.z = tr.sp > 0 ? -0.38 : 0.38;
      tr.g.userData.prop.rotation.z = t * 40;
    }
  }

  // --- flow ----------------------------------------------------------------------
  function el(id) { return document.getElementById(id); }
  function show(id, on) { el(id).classList.toggle('hidden', !on); }
  function resetToRunway() {
    const sr = startRunway();
    const f = { x: -Math.sin(sr.yaw), z: -Math.cos(sr.yaw) };
    if (sr.id === 'B') {
      // spawn near the far end of the mountain strip, facing back down it
      // toward the valley (opposite the landing direction)
      st.x = sr.x + f.x * (sr.len / 2 - 130); st.z = sr.z + f.z * (sr.len / 2 - 130);
      st.yaw = sr.yaw + Math.PI;
    } else {
      // Liwu strip: spawn at the east end, facing along the strip
      // toward the gorge (the strip's own forward)
      st.x = sr.x - f.x * (sr.len / 2 - 130); st.z = sr.z - f.z * (sr.len / 2 - 130);
      st.yaw = sr.yaw;
    }
    st.y = SA.World.heightAt(st.x, st.z) + 2.12;
    st.pitch = 0; st.roll = 0; st.speed = 0; st.vspeed = 0;
    st.throttle = 0; st.gearDown = true; st.flaps = 1; st.onGround = true;
    st.crashed = false; st.gearTransit = 1;
    game.time = 0; game.score = 0; game.tookOff = false; game.landed = false;
    game.autoPhase = 'takeoff'; game.results = null;
  }
  function startGame(mode, auto) {
    game.mode = mode; game.auto = !!auto;
    game.state = 'playing';
    if (mode === 'course') { rings.load(game.courseIdx); setWind(rings.course); if (world.setAtmosphere) world.setAtmosphere(rings.course.atmo || 'morning'); }
    else { rings.load(0); setWind(null); if (world.setAtmosphere) world.setAtmosphere('morning'); scene.traverse(function () {}); }
    // hide rings in free flight by moving the group far below is not possible;
    // free flight simply does not score them and they stay as scenery gates.
    resetToRunway();
    show('title-screen', false); show('results-screen', false); show('how-screen', false);
    show('hud', true);
    SA.Input.setEnabled(true);
    SA.Audio.init();
    if (mode === 'course') SA.Hud.showMessage('Take off, then fly the gold ring<small>Course: ' + rings.course.name + ' — ' + rings.course.rings.length + ' rings, par ' + rings.course.par + 's. Land at ' + (rings.course.to === 'B' ? 'the mountain strip' : 'home field') + '.</small>', 5);
    else SA.Hud.showMessage('Free flight<small>The whole archipelago is yours. R returns to the runway.</small>', 4);
    if (auto) SA.Hud.showMessage('AUTOPILOT DEMO<small>The aircraft flies the full course by itself: takeoff, every ring, landing.</small>', 5);
  }
  function endToResults(title, rows, stars) {
    game.state = 'results';
    SA.Input.setEnabled(false);
    el('res-title').textContent = title;
    let html = '<div class="stars">' + stars + '</div><table style="width:100%">';
    for (let i = 0; i < rows.length; i++) html += '<tr><td>' + rows[i][0] + '</td><td>' + rows[i][1] + '</td></tr>';
    html += '</table>';
    const bestKey = 'strato_best_' + game.courseIdx;
    let bestNote = '';
    if (game.mode === 'course' && game.landed) {
      const prev = parseInt(localStorage.getItem(bestKey) || '0', 10);
      if (game.score > prev) { localStorage.setItem(bestKey, String(game.score)); bestNote = 'New personal best!'; }
      else bestNote = 'Personal best: ' + prev;
    }
    html += '<p style="text-align:center;color:#a9d6ff">' + bestNote + '</p>';
    el('results-panel').innerHTML = html;
    show('results-screen', true);
    SA.Audio.fanfare();
  }
  function crash(reason) {
    if (st.crashed) return;
    st.crashed = true;
    SA.Audio.thud(9);
    endToResults('AIRCRAFT DOWN', [
      ['Cause', reason],
      ['Rings completed', game.mode === 'course' ? (rings.index + ' / ' + rings.course.rings.length) : '—'],
      ['Flight time', SA.Hud.fmtTime(game.time)],
      ['Score so far', game.score]
    ], '✩✩✩');
  }

  // --- landing evaluation -----------------------------------------------------------
  let pendingTouchdown = null;
  function onTouchdown(vspeed, speed) {
    pendingTouchdown = { vspeed: vspeed, speed: speed };
  }
  function evaluateTouchdown(td) {
    const groundY = SA.World.heightAt(st.x, st.z);
    const rwT = SA.World.runwayAt(st.x, st.z);
    const onRw = !!rwT;
    if (groundY < 2.5 && !onRw) { crash('Ditched in the sea'); return; }
    if (td.vspeed < -9.5) { crash('Impact at ' + Math.abs(td.vspeed).toFixed(1) + ' m/s sink'); return; }
    if (!onRw) {
      // high ground = steep slope under the wheels (a mountainside), not
      // merely altitude: the mountain plateau beside strip B is flat
      const slope = (Math.abs(SA.World.heightAt(st.x + 22, st.z) - SA.World.heightAt(st.x - 22, st.z)) +
                     Math.abs(SA.World.heightAt(st.x, st.z + 22) - SA.World.heightAt(st.x, st.z - 22))) / 44;
      if (slope > 0.5) { crash('Struck high ground'); return; }
    }
    if (!onRw && td.vspeed < -5.5) { crash('Hard off-field impact'); return; }
    if (!game.tookOff) return; // initial spawn settling
    SA.Audio.thud(Math.abs(td.vspeed) * 2);
    const isTarget = game.mode === 'course' && rwT && rings.course && rwT.id === rings.course.to;
    if (game.mode === 'course' && rings.done && isTarget && !game.landed) {
      game.landed = true;
      const lc = SA.World.runwayLocal(rwT, st.x, st.z);
      const zone = (lc.u + rwT.len / 2) >= 60 && (lc.u + rwT.len / 2) <= 360;
      const smooth = td.vspeed > -3;
      const speedOK = td.speed >= 24 && td.speed <= 40;
      let pts = 120;
      if (zone) pts += 130;
      if (smooth) pts += 90;
      if (speedOK) pts += 60;
      game.score += pts;
      const timeBonus = Math.max(0, Math.round((rings.course.par - game.time) * 2));
      game.score += timeBonus;
      const stars = game.score >= 1250 ? '★★★' : (game.score >= 950 ? '★★✩' : '★✩✩');
      endToResults('COURSE COMPLETE — LANDED', [
        ['Course', rings.course.name],
        ['Rings', rings.course.rings.length + ' / ' + rings.course.rings.length],
        ['Flight time', SA.Hud.fmtTime(game.time) + ' (par ' + rings.course.par + 's)'],
        ['Time bonus', '+' + timeBonus],
        ['Touchdown zone', zone ? 'In the bars ✓' : 'Outside the zone'],
        ['Sink at touchdown', Math.abs(td.vspeed).toFixed(1) + ' m/s ' + (smooth ? '(smooth ✓)' : '(firm)')],
        ['Speed at touchdown', Math.round(td.speed * SA.Aircraft.KT) + ' kt ' + (speedOK ? '✓' : '(off band)')],
        ['Landing points', '+' + pts],
        ['TOTAL SCORE', '<b>' + game.score + '</b>']
      ], stars);
    } else if (onRw) {
      SA.Hud.showMessage('Touchdown<small>Sink ' + Math.abs(td.vspeed).toFixed(1) + ' m/s at ' + Math.round(td.speed * SA.Aircraft.KT) + ' kt</small>', 2.5);
    }
  }

  // --- autopilot -----------------------------------------------------------------------
  // Flies the same control channels a player uses. Phases: takeoff -> rings ->
  // approach -> final -> rollout. This is both the demo mode and the proof
  // that the course is completable end to end.
  const auto = { targetAlt: 0 };
  // valley centreline (mirrors world.js VALLEY): the autopilot follows
  // it between rings so it stays inside the carved corridor
  const VALLEY_LINE = [     [-2790, -950, 461],     [-2594, -1337, 368],     [-2272, -1201, 311],     [-1664, -1247, 268],     [-1348, -1303, 285],     [-1152, -1235, 224],     [-956, -1231, 213],     [-756, -1283, 218],     [-551, -1280, 180],     [-355, -1506, 238],     [-144, -1685, 317],     [87, -1627, 165],     [283, -1197, 263],     [479, -1248, 150],     [675, -917, 125],     [871, -1137, 106],     [1067, -1164, 96],     [1263, -1147, 89],     [1460, -1155, 136],     [1656, -1080, 149],     [1852, -905, 128],     [2048, 10, 88],     [2244, -162, 76],     [2440, 189, 160],     [2636, 56, 247]   ];
  function valleyAhead(x, z, ahead) {
    let bi = 0, bt = 0, bd = Infinity;
    for (let i = 0; i < VALLEY_LINE.length - 1; i++) {
      const a = VALLEY_LINE[i], b = VALLEY_LINE[i + 1];
      const abx = b[0] - a[0], abz = b[1] - a[1];
      let t = ((x - a[0]) * abx + (z - a[1]) * abz) / ((abx * abx + abz * abz) || 1);
      t = Math.max(0, Math.min(1, t));
      const px = a[0] + abx * t, pz = a[1] + abz * t;
      const d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < bd) { bd = d; bi = i; bt = t; }
    }
    // travel runs from the B end (high index) toward the mouth (index 0)
    let remain = ahead, i = bi, t = bt;
    while (remain > 0 && i >= 0) {
      const a = VALLEY_LINE[i], b = VALLEY_LINE[i + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const avail = t * segLen;
      if (remain <= avail) { t -= remain / segLen; remain = 0; }
      else { remain -= avail; i -= 1; t = 1; }
    }
    if (i < 0) { i = 0; t = 0; }
    const a = VALLEY_LINE[i], b = VALLEY_LINE[i + 1];
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, floor: a[2] + (b[2] - a[2]) * t };
  }

  function autopilot(dt) {
    const ctrl = { pitch: 0, roll: 0, rudder: 0, throttleDelta: 0, brake: false };
    const nr = rings.nextRing();
    let tx, ty, tz, wantSpeed;
    if (game.autoPhase === 'takeoff' || st.onGround && !game.tookOff) {
      ctrl.throttleDelta = 1;
      wantSpeed = 40;
      if (st.speed > 31) ctrl.pitch = 0.55;
      if (!st.onGround) game.autoPhase = 'rings';
      return finishAuto(ctrl, dt);
    }
    if (game.mode === 'course' && nr && !rings.done) game.autoPhase = 'rings';
    if (game.autoPhase === 'rings' && nr) {
      tx = nr.x; ty = nr.y; tz = nr.z; wantSpeed = 58;
      // the valley course is a winding corridor: fly it slower overall
      // (the 2026-11-27 proof run clipped a wall at 77 kt on the ring
      // 3->4 bend with the throttle wound down to idle)
      const inValley = game.courseIdx === 0;
      if (inValley) wantSpeed = 46;
      // tighten the turn near a ring, and if stuck on one ring, re-approach
      // it aligned from the previous ring's direction instead of orbiting
      const dRing = Math.hypot(nr.x - st.x, nr.z - st.z);
      if (auto.ringIdx !== nr.index) { auto.ringIdx = nr.index; auto.ringSince = game.time; }
      if (dRing < 420) wantSpeed = inValley ? 36 : 44;
      if (game.time - auto.ringSince > 30) {
        wantSpeed = 41;
        const arr = rings.course.rings;
        const pv = nr.index > 0 ? arr[nr.index - 1] : [startRunway().x, 260, startRunway().z];
        let ax = nr.x - pv[0], az = nr.z - pv[2];
        const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
        const apx = nr.x - ax * 190, apz = nr.z - az * 190;
        if (Math.hypot(apx - st.x, apz - st.z) > 70) { tx = apx; tz = apz; }
      }
      if (st.gearDown && !st.onGround) { st.gearDown = false; }
      st.flaps = 0;
      // valley course: between rings, follow the carved centreline
      // instead of beelining to the next ring — the beeline on the
      // ring 2->3 leg swung wide and clipped the southern flank
      // (proof run 2026-11-27 15:36: crash at (-772,182,-1199)).
      if (inValley && dRing > 420) {
        const va = valleyAhead(st.x, st.z, 280);
        tx = va.x; tz = va.z; ty = Math.max(nr.y, va.floor + 100);
      }
    } else {
      // approach the target runway: gate 1250 m out on the landing axis,
      // then final to the touchdown zone
      game.autoPhase = 'approach';
      const tr = targetRunway();
      const f = { x: -Math.sin(tr.yaw), z: -Math.cos(tr.yaw) };
      const gate = { x: tr.x - f.x * 900, y: tr.y + 76, z: tr.z - f.z * 900 };
      const distGate = Math.hypot(st.x - gate.x, st.z - gate.z);
      const aim = { x: tr.x - f.x * (tr.len / 2 - 190), y: tr.y + 3, z: tr.z - f.z * (tr.len / 2 - 190) };
      if (distGate > 260 && game.autoPhase !== 'final') { tx = gate.x; ty = gate.y; tz = gate.z; wantSpeed = 46; }
      else { tx = aim.x; ty = aim.y; tz = aim.z; wantSpeed = 31; game.autoPhase = 'final'; }
      if (game.autoPhase === 'final') { tx = aim.x; ty = aim.y; tz = aim.z; wantSpeed = 31; }
      st.gearDown = true; st.flaps = 2;
    }
    // steer: desired heading toward target, bank into it
    const wantYaw = Math.atan2(-(tx - st.x), -(tz - st.z));
    let dyaw = wantYaw - st.yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    ctrl.roll = Math.max(-0.85, Math.min(0.85, -dyaw * 1.15));
    // slow down for sharp heading changes instead of swinging wide
    if (game.autoPhase === 'rings' && Math.abs(dyaw) > 0.3) wantSpeed = Math.min(wantSpeed, 38);
    // pitch toward target altitude (lead by horizontal distance)
    const distH = Math.hypot(tx - st.x, tz - st.z);
    const wantPitch = Math.max(-0.22, Math.min(0.30, Math.atan2(ty - st.y, Math.max(60, distH)) * 1.15));
    ctrl.pitch = Math.max(-1, Math.min(1, (wantPitch - st.pitch) * 2.6 + (st.vspeed - Math.sin(wantPitch) * st.speed) * -0.02));
    // terrain guard: too low over rising ground -> climb with power,
    // whatever the ring geometry says; also look 3 s ahead along the
    // flight path, not just at the ground directly below
    const agl = st.y - SA.World.heightAt(st.x, st.z);
    const aheadH = SA.World.heightAt(st.x - Math.sin(st.yaw) * st.speed * 3, st.z - Math.cos(st.yaw) * st.speed * 3);
    const terrainThreat = agl < 55 || aheadH > st.y - 25;
    if (!st.onGround && game.autoPhase === 'rings' && terrainThreat) {
      ctrl.pitch = Math.max(ctrl.pitch, 0.55);
    }
    // throttle to hold wanted speed (slower on final)
    const spdErr = wantSpeed - st.speed;
    ctrl.throttleDelta = Math.max(-1, Math.min(1, spdErr * 0.2));
    // throttle floor in the rings phase — but LOW: this airframe's drag
    // model cruises at ~87 m/s on 30% throttle, so the old 0.30 floor
    // made the 46 m/s valley speed unreachable and the pilot overshot
    // rings at 160 kt. 0.10 keeps the engines alive without overriding
    // the speed loop (cruise at 46 m/s needs ~0.11).
    if (!st.onGround && game.autoPhase === 'rings' && st.throttle < 0.1) {
      ctrl.throttleDelta = Math.max(ctrl.throttleDelta, 0.3);
    }
    if (!st.onGround && game.autoPhase === 'rings' && terrainThreat) {
      ctrl.throttleDelta = Math.max(ctrl.throttleDelta, 0.7);
    }
    if (game.autoPhase === 'final' && st.onGround) { ctrl.throttleDelta = -1; ctrl.brake = true; }
    return finishAuto(ctrl, dt);
  }
  function finishAuto(ctrl, dt) {
    auto.ctrl = ctrl;
    return ctrl;
  }

  // --- player control ---------------------------------------------------------------------
  function playerControl(dt) {
    const I = SA.Input;
    if (I.wasPressed('KeyG')) {
      st.gearDown = !st.gearDown;
      SA.Hud.showMessage(st.gearDown ? 'Gear down' : 'Gear up', 1.2);
    }
    if (I.wasPressed('KeyF')) {
      st.flaps = (st.flaps + 1) % 3;
      SA.Hud.showMessage('Flaps ' + st.flaps, 1.2);
    }
    if (I.wasPressed('KeyC')) {
      game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
    }
    if (I.wasPressed('KeyR')) { resetToRunway(); SA.Hud.showMessage('Back on the runway', 2); }
    if (I.wasPressed('KeyP')) { pauseGame(true); }
    return {
      pitch: I.pitch(), roll: I.roll(), rudder: I.rudder(),
      throttleDelta: I.throttleHeld(), brake: I.brake()
    };
  }
  function pauseGame(on) {
    if (on) { game.state = 'paused'; show('pause-screen', true); }
    else { game.state = 'playing'; show('pause-screen', false); }
  }

  // --- camera --------------------------------------------------------------------------------
  const camPos = new THREE.Vector3(0, 30, 2300);
  const camTarget = new THREE.Vector3();
  function updateCamera(dt) {
    if (game.camera === 'cockpit' && game.state !== 'title') {
      cockpitFrame.visible = true;
      gaugesCanvas.classList.remove('hidden');
      const head = new THREE.Vector3(0, 1.30, -3.9);
      acModel.root.localToWorld(head);
      camera.position.copy(head);
      const fwd = new THREE.Vector3(0, 0.06, -30);
      acModel.root.localToWorld(fwd);
      camera.up.set(Math.sin(st.roll) * 0.9, Math.cos(st.roll), 0).normalize();
      // up vector should follow the aircraft's own up:
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(acModel.root.quaternion);
      camera.up.copy(up);
      camera.lookAt(fwd);
      SA.Cockpit.drawGauges(gaugesCanvas, st, { target: rings.nextRing() });
    } else {
      cockpitFrame.visible = false;
      gaugesCanvas.classList.add('hidden');
      camera.up.set(0, 1, 0);
      const back = new THREE.Vector3(0, 4.6, 15.5).applyQuaternion(acModel.root.quaternion);
      const want = new THREE.Vector3(st.x, st.y, st.z).add(back);
      const k = game.state === 'title' ? 0.6 : 1 - Math.pow(0.0001, dt);
      camPos.lerp(want, Math.min(1, k * (game.state === 'title' ? 1 : 2.2)));
      camera.position.copy(camPos);
      camTarget.set(st.x, st.y + 1, st.z);
      const ahead = new THREE.Vector3(0, 0, -26).applyQuaternion(acModel.root.quaternion);
      camTarget.add(ahead.multiplyScalar(0.4));
      camera.lookAt(camTarget);
    }
  }

  // --- title scene drift ------------------------------------------------------------------------
  function titlePose(t) {
    st.x = Math.sin(t * 0.05) * 1400; st.z = Math.cos(t * 0.037) * 1400 - 300;
    st.y = 300 + Math.sin(t * 0.11) * 30;
    st.yaw = t * 0.05 + Math.PI / 2; st.roll = -0.32; st.pitch = 0.02;
    st.speed = 55; st.throttle = 0.7; st.gearDown = false; st.gearTransit = 0;
    acModel.root.position.set(st.x, st.y, st.z);
    acModel.root.rotation.order = 'YXZ';
    acModel.root.rotation.set(st.pitch, st.yaw, -st.roll);
    st.propSpin += 3.4;
    for (let i = 0; i < acModel.movers.props.length; i++) acModel.movers.props[i].group.rotation.z = st.propSpin * (i ? -1 : 1);
  }

  // --- main loop -----------------------------------------------------------------------------------
  SA.Hud.init();
  resetToRunway();
  show('hud', false);
  let last = performance.now() / 1000;
  let elapsed = 0;
  function loop() {
    requestAnimationFrame(loop);
    const now = performance.now() / 1000;
    let dt = Math.min(0.05, now - last);
    last = now;
    elapsed += dt;
    const wv = windVector(elapsed);
    world.update(dt, game.wind.dir);
    // shadow frustum follows the aircraft so shadows stay crisp
    if (world.sun) {
      const so = world.sunOffset || { x: -950, y: 780, z: -340 };
      world.sun.position.set(st.x + so.x, st.y + so.y, st.z + so.z);
      world.sun.target.position.set(st.x, st.y, st.z);
      world.sun.target.updateMatrixWorld();
    }

    if (game.state === 'title') {
      titlePose(elapsed);
      updateTraffic(elapsed);
      updateCamera(dt);
    } else if (window.__SA_FROZEN) {
      // staged-frame freeze (screenshot tooling): write the model transform
      // from state and move only the camera, so a teleported pose holds
      // still during long headless captures
      acModel.root.position.set(st.x, st.y, st.z);
      acModel.root.rotation.order = 'YXZ';
      acModel.root.rotation.y = st.yaw;
      acModel.root.rotation.x = st.pitch;
      acModel.root.rotation.z = -st.roll;
      // props read as a spinning disc in staged frames, not frozen crosses
      if (acModel.movers && acModel.movers.props) {
        acModel.movers.props.forEach(function (pr, i) {
          pr.group.rotation.z += (i === 0 ? 1 : -1) * 0.9;
          if (pr.disc) pr.disc.material.opacity = 0.28;
          if (pr.blades) pr.blades.forEach(function (b) { b.visible = false; });
        });
      }
      updateCamera(0.05);
      SA.Hud.update(0.05, st, game);
    } else if (game.state === 'playing') {
      // physics substeps: at low frame rates a single 50 ms step made the
      // control loops oscillate (the headless proof runs hit 158 kt in a
      // 46 m/s valley). Split into <=20 ms steps; the autopilot re-plans
      // each step, the player's control is sampled once per frame.
      const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.02)));
      const sdt = dt / steps;
      for (let si = 0; si < steps && game.state === 'playing'; si++) {
        const ctrl = game.auto ? autopilot(sdt) : (si === 0 ? playerControl(dt) : loop.lastCtrl);
        loop.lastCtrl = ctrl;
        const groundY = SA.World.heightAt(st.x, st.z);
        SA.Aircraft.update(st, ctrl, {
          dt: sdt, groundY: groundY, windX: wv.x, windZ: wv.z,
          onRunway: SA.World.isRunway(st.x, st.z), onTouchdown: onTouchdown
        }, acModel);
        if (pendingTouchdown) { const td = pendingTouchdown; pendingTouchdown = null; evaluateTouchdown(td); }
        if (!game.tookOff && !st.onGround) {
          game.tookOff = true;
          if (game.mode === 'course') SA.Hud.showMessage('Airborne — chase the gold ring', 2.5);
        }
        if (game.tookOff && !game.landed && game.state === 'playing') game.time += sdt;
        // ring check
        if (game.mode === 'course' && !rings.done) {
          const ev = rings.check(st, elapsed);
          if (ev === 'pass') {
            const bonus = Math.round(Math.min(50, Math.max(0, (st.speed - 30))));
            game.score += 100 + bonus;
            SA.Audio.ringChime();
            if (rings.done) SA.Hud.showMessage('All rings! Turn back and land on the runway<small>Gear down (G), flaps 2 (F), aim for the white bars</small>', 5);
            else SA.Hud.showMessage('Ring ' + rings.index + '/' + rings.course.rings.length + ' — +' + (100 + bonus), 1.6);
          }
        }
      }
      // stall alarm beep cadence
      if (st.stalled && !st.onGround) { game.msgCooldown -= dt; if (game.msgCooldown <= 0) { SA.Audio.alarm(); game.msgCooldown = 0.5; } }
      // world bounds: gentle turn-back message + drag wall
      if (Math.abs(st.x) > 3300 || Math.abs(st.z) > 3300) SA.Hud.showMessage('Edge of the archipelago — turn back', 1.2);
      updateTraffic(elapsed);
      updateCamera(dt);
      SA.Hud.update(dt, st, game);
      SA.Audio.update(st.throttle, st.speed * SA.Aircraft.KT, st.onGround);
      SA.Input.endFrame();
    } else if (game.state === 'paused') {
      // frozen; render still happens below
    } else {
      updateTraffic(elapsed);
      updateCamera(dt);
    }
    renderer.render(scene, camera);
  }
  loop();

  // --- UI wiring -------------------------------------------------------------------------------------
  el('btn-course').addEventListener('click', function () { startGame('course', false); });
  el('btn-free').addEventListener('click', function () { startGame('free', false); });
  el('btn-auto').addEventListener('click', function () { startGame('course', true); });
  el('btn-how').addEventListener('click', function () { show('how-screen', true); show('title-screen', false); });
  el('btn-back').addEventListener('click', function () { show('how-screen', false); show('title-screen', true); });
  el('btn-again').addEventListener('click', function () { startGame(game.mode, game.auto); });
  el('btn-menu').addEventListener('click', function () { game.state = 'title'; show('results-screen', false); show('hud', false); show('title-screen', true); });
  el('btn-resume').addEventListener('click', function () { pauseGame(false); });
  el('btn-quit').addEventListener('click', function () { pauseGame(false); game.state = 'title'; show('hud', false); show('title-screen', true); });

  // course selector keys 1/2/3 on the title screen choose the course
  window.addEventListener('keydown', function (ev) {
    if (game.state !== 'title') return;
    if (ev.code === 'Digit1') game.courseIdx = 0;
    if (ev.code === 'Digit2') game.courseIdx = 1;
    if (ev.code === 'Digit3') game.courseIdx = 2;
    if (ev.code === 'Digit4') game.courseIdx = 3;
  });

  // test hooks (used by the automated completability check and shot staging)
  window.__SA = {
    game: game, state: st, rings: rings,
    start: startGame, reset: resetToRunway,
    setCourse: function (i) { game.courseIdx = i; },
    // test hooks: let headless proofs trade visuals for frame rate
    perf: function (low) {
      renderer.setPixelRatio(low ? 0.35 : 1);
      if (world.sun) world.sun.castShadow = !low;
      // instanced vegetation/buildings are visual only (no collision):
      // hiding them lets a headless physics proof run at usable speed
      scene.traverse(function (o) { if (o.isInstancedMesh) o.visible = !low; });
    }
  };
})();
