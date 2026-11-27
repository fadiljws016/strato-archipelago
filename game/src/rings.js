// Strato Archipelago — ring courses: three scored courses over the islands.
// A ring is passed by crossing its plane within its radius while flying
// roughly through it; the active ring glows gold and pulses, passed rings
// turn green, upcoming rings stay teal.
'use strict';
window.SA = window.SA || {};

SA.Rings = (function () {
  const COURSES = [
    {
      // The Liwu course (2026-11-28): real Taroko-Liwu terrain (DEM +
      // satellite drape). Take off from the valley strip, thread the
      // river centreline west into the gorge, round the hairpin at the
      // head, land back on the same strip. Ring heights DEM-measured:
      // centre clearances 68/86/89/82/85/92/87/127 m.
      name: 'LIWU RUN', sub: 'Valley strip up the gorge to the hairpin and back',
      par: 230, wind: 6, from: 'A', to: 'A', atmo: 'morning',
      rings: [
        [-638, 255, -1267],
        [-1025, 292, -1255],
        [-1401, 382, -1289],
        [-1795, 430, -1241],
        [-2194, 406, -1214],
        [-2334, 700, -1520],
        [-2425, 790, -1768],
        [-2570, 580, -1395]
      ]
    },
    {
      name: 'LIWU EAST', sub: 'Down the lower valley and back',
      par: 170, wind: 4, from: 'A', to: 'A', atmo: 'midday',
      rings: [
        [89, 245, -1629],
        [677, 205, -919],
        [1265, 169, -1149],
        [1854, 208, -907],
        [2442, 240, 187]
      ]
    },
    {
      name: 'GORGE DASH', sub: 'The tight upper half, low and fast',
      par: 180, wind: 8, from: 'A', to: 'A', atmo: 'golden',
      rings: [
        [-1401, 382, -1289],
        [-1795, 430, -1241],
        [-2194, 406, -1214],
        [-2334, 700, -1520],
        [-2425, 790, -1768],
        [-2570, 580, -1395]
      ]
    },
    {
      name: 'LIWU STORM', sub: 'The full gorge run in gusty storm wind',
      par: 230, wind: 13, from: 'A', to: 'A', atmo: 'storm',
      rings: [
        [-638, 255, -1267],
        [-1025, 292, -1255],
        [-1401, 382, -1289],
        [-1795, 430, -1241],
        [-2194, 406, -1214],
        [-2334, 700, -1520],
        [-2425, 790, -1768],
        [-2570, 580, -1395]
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
        const from = i === 0 ? (course.from === 'B' ? [-240, 200, -1395] : [-240, 200, -1395]) : course.rings[i - 1];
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
