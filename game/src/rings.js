// Strato Archipelago — ring courses: three scored courses over the islands.
// A ring is passed by crossing its plane within its radius while flying
// roughly through it; the active ring glows gold and pulses, passed rings
// turn green, upcoming rings stay teal.
'use strict';
window.SA = window.SA || {};

SA.Rings = (function () {
  const COURSES = [
    {
      // Fadil's concept (2026-11-27): start at the mountain strip, thread
      // the winding valley squeezed between the ridges, land at home field.
      name: 'VALLEY RUN', sub: 'Mountain strip to home field through the winding pass',
      par: 260, wind: 7, from: 'B', to: 'A', atmo: 'morning',
      rings: [
        [-1620, 215, -950], [-1280, 240, -1180], [-680, 180, -980], [-350, 150, -650],
        // Rings 6-8 = low slalom (variety stage 3, 2026-11-27): weave
        // east-west hugging the valley floor, then climb the loop.
        // Clearances vs heightAt: 47 / 48 / 52 m.
        [-140, 140, -380], [-90, 102, 50], [-320, 92, 480], [-120, 78, 950], [0, 75, 1250],
        // Southern loop (added 2026-11-27, Fadil playtest: course felt
        // too short/monotonous): climb the east shoulder over the town,
        // long west traverse across the lake mouth, then descend home.
        // Ring heights node-measured vs heightAt: clearances 63/63/63 m.
        [420, 165, 1450], [620, 205, 1080], [-700, 200, 1350]
      ]
    },
    {
      name: 'RING RUN', sub: 'Daylight circuit of the whole archipelago',
      par: 210, wind: 4, from: 'A', to: 'A', atmo: 'midday',
      rings: [
        [0, 185, 600], [350, 260, -300], [900, 200, -1100], [1500, 260, -1750],
        [2050, 220, -1900], [1600, 180, -800], [900, 305, 100], [-450, 168, 800],
        [-600, 260, 1500], [-1400, 320, 600], [-450, 330, -700], [-200, 140, 900]
      ]
    },
    {
      name: 'LIGHTHOUSE RUN', sub: 'Low and fast around the north rocks',
      par: 160, wind: 8, from: 'A', to: 'A', atmo: 'golden',
      rings: [
        [-80, 130, 420], [700, 230, -600], [1300, 95, -1400], [2050, 200, -1900],
        [1500, 150, -2300], [500, 210, -2350], [-400, 430, -2400], [150, 260, -2150],
        [-60, 130, -60]
      ]
    },
    {
      name: 'VOLCANO STORM', sub: 'High circuit in gusty wind over the crater',
      par: 190, wind: 13, from: 'A', to: 'A', atmo: 'storm',
      rings: [
        [-100, 180, 300], [-700, 540, -500], [-1350, 930, -1450], [-1750, 560, -2100],
        [-800, 755, -1900], [-200, 430, -900], [-700, 600, 100], [-1500, 140, 800],
        [-2100, 265, 1350], [-1100, 180, 1100], [-300, 130, 800]
      ]
    }
  ];

  function create(scene) {
    const group = new THREE.Group();
    scene.add(group);
    const geo = new THREE.TorusGeometry(26, 1.7, 10, 40);
    const mats = {
      next: new THREE.MeshBasicMaterial({ color: 0xffc93d }),
      todo: new THREE.MeshBasicMaterial({ color: 0x2fb7c9, transparent: true, opacity: 0.75 }),
      done: new THREE.MeshBasicMaterial({ color: 0x3ddc68, transparent: true, opacity: 0.9 })
    };
    let meshes = [];
    let course = null;
    let idx = 0;
    let prevDist = null;
    let prevSide = 0;

    function load(ci) {
      while (group.children.length) group.remove(group.children[0]);
      meshes = [];
      course = COURSES[ci];
      idx = 0; prevDist = null; prevSide = 0;
      for (let i = 0; i < course.rings.length; i++) {
        const r = course.rings[i];
        const m = new THREE.Mesh(geo, mats.todo);
        m.position.set(r[0], r[1], r[2]);
        // face the ring toward the previous point (or the start runway)
        const from = i === 0 ? (course.from === 'B' ? [-1920, 215, -760] : [0, 40, 1950]) : course.rings[i - 1];
        m.lookAt(from[0], from[1], from[2]);
        group.add(m);
        meshes.push(m);
      }
      refresh(0);
    }
    function refresh(t) {
      for (let i = 0; i < meshes.length; i++) {
        meshes[i].material = i < idx ? mats.done : (i === idx ? mats.next : mats.todo);
        if (i === idx) {
          const s = 1 + Math.sin(t * 4.2) * 0.045;
          meshes[i].scale.set(s, s, s);
        } else meshes[i].scale.set(1, 1, 1);
      }
    }
    // Returns 'pass' once when the aircraft crosses the active ring.
    function check(st, t) {
      if (!course || idx >= course.rings.length) return null;
      refresh(t);
      const r = course.rings[idx];
      const dx = st.x - r[0], dy = st.y - r[1], dz = st.z - r[2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // ring normal from its orientation
      const m = meshes[idx];
      const n = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion);
      const side = dx * n.x + dy * n.y + dz * n.z;
      let ev = null;
      if (prevSide !== 0 && ((side > 0 && prevSide < 0) || (side < 0 && prevSide > 0))) {
        if (dist < 34) { idx++; ev = 'pass'; }
      }
      // proximity capture: threading the torus itself counts even if the
      // plane-crossing sample missed the window (autopilot orbits at a
      // ~110 m turn radius and could circle a ring forever otherwise)
      if (!ev && dist < 25) { idx++; ev = 'pass'; }
      if (side !== 0) prevSide = side;
      prevDist = dist;
      return ev;
    }
    function nextRing() {
      if (!course || idx >= course.rings.length) return null;
      const r = course.rings[idx];
      return { x: r[0], y: r[1], z: r[2], index: idx, total: course.rings.length };
    }
    return {
      load: load, check: check, nextRing: nextRing, COURSES: COURSES,
      get index() { return idx; },
      get done() { return !!course && idx >= course.rings.length; },
      get course() { return course; }
    };
  }
  return { create: create, COURSES: COURSES };
})();
