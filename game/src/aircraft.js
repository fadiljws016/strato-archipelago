// Strato Archipelago — aircraft: a detailed twin-prop island hopper built
// from real proportions, plus the arcade flight model that flies it.
//
// Shape notes (anti-cartoon): long tapered fuselage with a rounded nose,
// glazed cockpit with visible seats and panel inside, straight tapered
// wings with separate ailerons/flaps that actually move, twin engines with
// 3-blade props and spinners, retractable tricycle gear with oleo struts,
// panel-line / rivet / livery textures drawn on canvas, exhaust stubs,
// antennas, pitot tube, formation and navigation lights.
'use strict';
window.SA = window.SA || {};

SA.Aircraft = (function () {
  const KT = 1.94384; // m/s -> knots

  // --- canvas textures -------------------------------------------------------
  function fuselageTexture() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#e8e6df'); grad.addColorStop(0.72, '#dcd9d0'); grad.addColorStop(1, '#b9b6ac');
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 256);
    // cheatline + livery stripe (deep teal / burnt orange, muted)
    g.fillStyle = '#274b5c'; g.fillRect(0, 148, 1024, 30);
    g.fillStyle = '#c46a35'; g.fillRect(0, 178, 1024, 7);
    // passenger windows
    g.fillStyle = '#1d2b33';
    for (let i = 0; i < 7; i++) {
      const x = 330 + i * 62;
      g.beginPath();
      if (g.roundRect) g.roundRect(x, 96, 34, 26, 9); else g.rect(x, 96, 34, 26);
      g.fill();
    }
    // door outlines + panel lines + rivet rows
    g.strokeStyle = 'rgba(70,72,68,0.5)'; g.lineWidth = 2;
    g.strokeRect(268, 62, 52, 130);
    g.strokeRect(806, 62, 46, 130);
    g.beginPath();
    for (let x = 90; x < 1024; x += 118) { g.moveTo(x, 8); g.lineTo(x, 248); }
    g.stroke();
    g.fillStyle = 'rgba(80,82,78,0.55)';
    for (let x = 16; x < 1024; x += 14) { g.fillRect(x, 30, 2, 2); g.fillRect(x, 222, 2, 2); }
    // registration + titles
    g.fillStyle = '#33505f'; g.font = 'bold 34px Arial';
    g.fillText('STRATO AIR', 96, 118);
    g.font = 'bold 26px Arial'; g.fillStyle = '#55534c';
    g.fillText('PK-SAR', 838, 118);
    // grime streaks low on the hull
    for (let i = 0; i < 40; i++) {
      g.fillStyle = 'rgba(90,84,70,' + (0.03 + Math.random() * 0.05) + ')';
      g.fillRect(Math.random() * 1024, 196 + Math.random() * 52, 20 + Math.random() * 60, 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }
  function wingTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#dedbd2'); grad.addColorStop(1, '#c7c4ba');
    g.fillStyle = grad; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = 'rgba(80,82,78,0.45)'; g.lineWidth = 2;
    for (let x = 32; x < 512; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); }
    g.beginPath(); g.moveTo(0, 96); g.lineTo(512, 96); g.stroke();
    g.fillStyle = '#c46a35'; g.fillRect(430, 0, 82, 128); // tip band
    g.fillStyle = 'rgba(70,72,68,0.5)';
    for (let x = 10; x < 512; x += 12) g.fillRect(x, 12, 2, 2);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }

  // --- model -------------------------------------------------------------------
  function buildModel() {
    // Hero model: modelled in Blender (tools/blender/model_aircraft.py) and
    // loaded from assets/aircraft.glb. Movers are wired by node name.
    const root = new THREE.Group();       // positioned/oriented by physics
    const movers = { flaps: [], ailerons: [], elevator: null, rudder: null, props: [], gears: [] };
    const model = { root: root, movers: movers, beacon: null, strobe: null, loaded: false };
    const loader = new THREE.GLTFLoader();
    loader.load('assets/aircraft.glb', function (gltf) {
      const inner = gltf.scene;
      inner.rotation.y = Math.PI; // Blender nose -Y exports as +Z; game forward is -Z
      inner.traverse(function (o) {
        if (o.isMesh) { o.castShadow = true; }
        const n = o.name || '';
        if (n === 'FlapL' || n === 'FlapR') movers.flaps.push(o);
        else if (n === 'AileronL') movers.ailerons.push({ mesh: o, side: -1 });
        else if (n === 'AileronR') movers.ailerons.push({ mesh: o, side: 1 });
        else if (n === 'Elevator') movers.elevator = o;
        else if (n === 'Rudder') movers.rudder = o;
        else if (n === 'PropL' || n === 'PropR') {
          const entry = { group: o, disc: null, blades: [] };
          o.children.forEach(function (ch) {
            if (ch.name.indexOf('Disc') === 0) entry.disc = ch;
            if (ch.name.indexOf('Blade') === 0) entry.blades.push(ch);
          });
          movers.props.push(entry);
        }
        else if (n === 'GearN' || n === 'GearL' || n === 'GearR') {
          o.children.forEach(function (ch) {
            if (ch.name.indexOf('Wheel') === 0) o.userData.wheel = ch;
            if (ch.name.indexOf('Hubcap') === 0) o.userData.hub = ch;
          });
          movers.gears.push(o);
        }
      });
      // disc must start invisible (spin logic fades it in)
      movers.props.forEach(function (pr) {
        if (pr.disc) { pr.disc.material = pr.disc.material.clone(); pr.disc.material.transparent = true; pr.disc.material.opacity = 0; }
      });
      root.add(inner);
      model.loaded = true;
    }, undefined, function (err) {
      if (window.console) console.error('aircraft.glb failed to load', err);
    });
    return model;
  }

  // --- flight model --------------------------------------------------------------
  // State in plain numbers; orientation as yaw/pitch/roll eulers (radians).
  // Forward is -Z when yaw=0 (north). Speed is a scalar along the nose with a
  // separate vertical speed from pitch & lift, which keeps the arcade model
  // stable and tunable while still stalling, sinking and ground-effecting.
  function createState() {
    return {
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0,
      speed: 0, vspeed: 0, throttle: 0,
      gearDown: true, flaps: 1, onGround: true, crashed: false,
      stalled: false, gearTransit: 0, propSpin: 0, wheelSpin: 0
    };
  }
  const P = {
    maxThrustSpeed: 96, idleDrag: 0.011, baseDrag: 0.035,
    flapDrag: [0, 0.004, 0.010], flapStall: [26, 22.5, 19],
    gearDrag: 0.006, rollRate: 1.55, pitchRate: 0.85,
    maxPitch: 0.42, minPitch: -0.5
  };

  // ctrl: {pitch:-1..1, roll:-1..1, rudder:-1..1, throttleDelta:-1..1, brake:bool}
  // env: {dt, groundY, onRunway, windX, windZ}
  function update(st, ctrl, env, model) {
    const dt = Math.min(env.dt, 0.05);
    if (st.crashed) return;
    st.throttle = Math.max(0, Math.min(1, st.throttle + ctrl.throttleDelta * dt * 0.55));

    // control surfaces follow the stick
    const ailTarget = -ctrl.roll * 0.5;
    for (let i = 0; i < model.movers.ailerons.length; i++) {
      const a = model.movers.ailerons[i];
      a.mesh.rotation.x = a.side > 0 ? ailTarget : -ailTarget;
    }
    for (let i = 0; i < model.movers.flaps.length; i++) model.movers.flaps[i].rotation.x = st.flaps * 0.28;
    if (model.movers.elevator) model.movers.elevator.rotation.x = -ctrl.pitch * 0.45;
    if (model.movers.rudder) model.movers.rudder.rotation.y = ctrl.rudder * 0.4;

    const stallSpeed = P.flapStall[st.flaps];
    const airborne = !st.onGround;

    // roll & pitch with stability
    const rollAuthority = 0.35 + 0.65 * Math.min(1, st.speed / 30);
    st.roll += (ctrl.roll * P.rollRate * rollAuthority - st.roll * (ctrl.roll === 0 ? 1.4 : 0.12)) * dt;
    st.roll = Math.max(-1.15, Math.min(1.15, st.roll));
    if (st.onGround && st.speed < stallSpeed) {
      st.pitch += (0 - st.pitch) * dt * 3;
    } else {
      st.pitch += (ctrl.pitch * P.pitchRate * rollAuthority - st.pitch * (ctrl.pitch === 0 ? 0.55 : 0.05)) * dt;
      st.pitch = Math.max(P.minPitch, Math.min(P.maxPitch, st.pitch));
    }
    // stalled: nose drops, roll wanders
    st.stalled = airborne && st.speed < stallSpeed;
    if (st.stalled) {
      st.pitch += (-0.34 - st.pitch) * dt * 1.6;
      st.roll += Math.sin(performance.now() * 0.011) * dt * 0.35;
    }
    // banked turn + rudder
    const turnFactor = Math.min(1.15, st.speed / 52);
    st.yaw += (-Math.sin(st.roll) * 0.62 * turnFactor + ctrl.rudder * 0.12 * rollAuthority) * dt * (st.onGround && st.speed < 12 ? st.speed / 12 : 1);
    if (st.onGround) st.yaw += ctrl.rudder * dt * 0.25 * Math.min(1, st.speed / 14);

    // speed: thrust vs drag vs gravity along the flight path
    const drag = P.baseDrag + P.idleDrag * (1 - st.throttle) + P.flapDrag[st.flaps] + (st.gearDown ? P.gearDrag : 0);
    // Thrust/drag rebalanced 2026-11-27 (Fadil playtest: "kekencengan,
    // terbangnya terlalu rendah"). Old pair (15.5 / baseDrag 0.0035)
    // gave a ~284 m/s full-throttle terminal — rocket, not a twin-prop.
    // Now: Vmax clean ≈ 72 m/s (140 kt), cruise ≈ 53 m/s at 60%
    // throttle, and enough excess thrust to hold a real climb at
    // 45 m/s / pitch 0.30 instead of skimming the terrain.
    let accel = st.throttle * 10 - drag * st.speed * st.speed * 0.055 - Math.sin(st.pitch) * 8.6;
    if (st.onGround) accel -= ctrl.brake ? 7.5 : 0.35; // rolling friction / brakes
    st.speed = Math.max(0, st.speed + accel * dt);
    if (st.onGround && st.throttle === 0 && st.speed < 0.4) st.speed = 0;

    // vertical: pitch drives climb when lift is available; stall = sink
    const liftFactor = Math.max(0, Math.min(1.25, (st.speed - stallSpeed * 0.55) / (stallSpeed * 0.75)));
    let targetVS = Math.sin(st.pitch) * st.speed * liftFactor;
    if (st.stalled) targetVS = -7.5 - (stallSpeed - st.speed) * 0.35;
    // ground effect: extra cushion within ~8 m of the surface
    const agl = st.y - env.groundY;
    if (airborne && agl < 8 && st.speed > stallSpeed * 0.8) targetVS += (8 - agl) * 0.16;
    st.vspeed += (targetVS - st.vspeed) * Math.min(1, dt * 2.6);

    // integrate position along heading. Wind moves the AIRFRAME only in
    // the air: on the ground, tyre friction holds the aircraft — adding
    // the wind unconditionally made a parked plane slide sideways at
    // full wind speed before the player touched anything (Fadil, live
    // playtest 2026-11-27).
    const fx = -Math.sin(st.yaw) * Math.cos(st.pitch);
    const fz = -Math.cos(st.yaw) * Math.cos(st.pitch);
    const windF = st.onGround ? 0 : 1;
    let vx = fx * st.speed + (env.windX || 0) * windF;
    let vz = fz * st.speed + (env.windZ || 0) * windF;
    st.x += vx * dt;
    st.z += vz * dt;
    st.y += st.vspeed * dt;

    // ground contact
    const gearH = st.gearDown ? 2.12 : 1.15;
    if (st.y <= env.groundY + gearH) {
      st.y = env.groundY + gearH;
      if (!st.onGround) {
        // touchdown event is reported by main via env.onTouchdown(vspeed, speed)
        if (env.onTouchdown) env.onTouchdown(st.vspeed, st.speed);
        st.onGround = true;
      }
      if (st.vspeed < 0) st.vspeed = 0;
      // cannot lift off below stall: pitch authority check happens next frames
      if (st.speed > stallSpeed * 1.02 && st.pitch > 0.06) st.onGround = false;
    } else if (st.y > env.groundY + gearH + 0.05) {
      st.onGround = false;
    }

    // gear transit animation (visual scale) + props + wheels
    const targetGear = st.gearDown ? 1 : 0;
    st.gearTransit += (targetGear - st.gearTransit) * Math.min(1, dt * 1.8);
    for (let i = 0; i < model.movers.gears.length; i++) {
      const gr = model.movers.gears[i];
      gr.scale.y = Math.max(0.06, st.gearTransit);
      gr.visible = st.gearTransit > 0.05;
      if (gr.userData.wheel) { gr.userData.wheel.rotation.x = st.wheelSpin; gr.userData.hub.rotation.x = st.wheelSpin; }
    }
    if (st.onGround) st.wheelSpin += st.speed * dt / 0.34;
    const spinRate = 2 + st.throttle * 95 + st.speed * 0.25;
    st.propSpin += spinRate * dt;
    for (let i = 0; i < model.movers.props.length; i++) {
      const pr = model.movers.props[i];
      pr.group.rotation.z = st.propSpin * (i === 0 ? 1 : -1);
      // fast props read as a translucent disc, not frozen sticks: fade the
      // blades out and the disc in as spin rate rises (pass-1 frames showed
      // bare blade crosses at cruise, a big part of the "toy" look)
      if (pr.disc) pr.disc.material.opacity = Math.max(0, Math.min(0.34, (spinRate - 7) / 55));
      if (pr.blades) pr.blades.forEach(function (b) { b.visible = spinRate < 30; });
    }

    // write transform
    model.root.position.set(st.x, st.y, st.z);
    model.root.rotation.order = 'YXZ';
    model.root.rotation.y = st.yaw;
    // +pitch must raise the nose: forward is -Z, and R_x(+θ) lifts a
    // -Z point upward. The old -st.pitch rendered the model nose-DOWN
    // while the physics climbed (Fadil playtest 2026-11-27).
    model.root.rotation.x = st.pitch;
    model.root.rotation.z = -st.roll;
    return st;
  }

  return { buildModel: buildModel, createState: createState, update: update, KT: KT, PARAMS: P };
})();
