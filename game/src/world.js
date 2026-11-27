// Strato Archipelago — world: analytic terrain, ocean, sky, runway, town,
// lighthouse, bridges, trees, boats. The same heightAt() that shapes the
// terrain mesh is what the flight model collides with, so what you see
// is exactly what you can hit.
'use strict';
window.SA = window.SA || {};

SA.World = (function () {
  const WORLD = 6400;                 // playable span in metres
  const RUNWAY = { id: 'A', x: 0, z: 1950, y: 12, len: 900, wid: 45, yaw: 0 }; // faces north (-Z); centre moved south 2026-11-27 so the threshold sits BACK from the valley-mouth lip, not on it (Fadil)
  // Mountain strip at the head of the valley (Fadil's point-to-point concept,
  // 2026-11-27): land here / take off from here, thread the winding pass
  // between the ridges, land at the other field.
  const RUNWAY_B = { id: 'B', x: -1920, z: -760, y: 152, len: 820, wid: 44, yaw: 2.15 };
  // Valley centreline: [x, z, floorY] — carved into the terrain, flanked by
  // ridge peaks in rawHeight, so the route is squeezed between mountains.
  const VALLEY = [
    [0, 1350, 14], [-260, 480, 30], [-140, -380, 58],
    [-680, -980, 88], [-1280, -1180, 122], [-1830, -820, 152]
  ];
  function fwdOf(rw) { return { x: -Math.sin(rw.yaw), z: -Math.cos(rw.yaw) }; }

  // --- deterministic value noise -------------------------------------------
  function hash2(x, z) {
    const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function vnoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash2(xi, zi), b = hash2(xi + 1, zi);
    const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; // 0..1
  }
  function fbm(x, z) {
    return vnoise(x, z) * 0.55 + vnoise(x * 2.13, z * 2.13) * 0.28 + vnoise(x * 4.7, z * 4.7) * 0.17;
  }
  function gauss(x, z, cx, cz, r) {
    const dx = x - cx, dz = z - cz;
    const q = (dx * dx + dz * dz) / (r * r);
    return q >= 9 ? 0 : Math.exp(-q * 1.6);
  }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function smoothstep(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  // --- terrain height -------------------------------------------------------
  // Islands: volcano (NW), main island (centre, runway plain S), port isle (SE
  // of centre), lighthouse rock (NE), terrace hills (SW), plus islets.
  function ridged(x, z) {
    const f = fbm(x, z);
    return 1 - Math.abs(2 * f - 1); // 0..1, sharp crests
  }
  function rawHeight(x, z) {
    // Relief pass 2026-11-27 (Fadil: "gunungnya bikin beneran, yang terlihat
    // gede"): volcano raised 420 -> ~690 m with a real crater, a northern
    // range added, terrace hills raised, and ridged crag noise on high
    // ground so slopes read as rock faces instead of smooth blobs.
    let h = -14; // ocean floor
    h += gauss(x, z, -1400, -1600, 1150) * 700;   // volcano island, peak ~690
    h += gauss(x, z, -350, -150, 1750) * 132;     // main island body
    h += gauss(x, z, 600, 900, 780) * 70;         // port town island
    h += gauss(x, z, 2100, -1900, 430) * 84;      // lighthouse rock
    h += gauss(x, z, -2200, 1400, 900) * 190;     // terrace hills
    h += gauss(x, z, 1500, 1700, 520) * 40;       // south islet
    h += gauss(x, z, -400, -2500, 620) * 150;     // north range, centre peak
    h += gauss(x, z, -1050, -2250, 700) * 175;    // north range, west peak
    h += gauss(x, z, 350, -2600, 650) * 150;      // north range, east peak
    // valley flanks: paired ridges squeezing the winding pass (VALLEY below).
    // East peaks sit tight to the centreline (the carve dominates within
    // ~150 m of it) so they wall the pass without burying the older courses.
    h += gauss(x, z, 330, 1180, 380) * 150;  h += gauss(x, z, -413, 1475, 500) * 170;
    h += gauss(x, z, 90, 600, 320) * 170;    h += gauss(x, z, -660, 325, 520) * 260;
    h += gauss(x, z, 120, -640, 480) * 260;  h += gauss(x, z, -560, -230, 540) * 300;
    h += gauss(x, z, -40, -1420, 520) * 320; h += gauss(x, z, -1090, -800, 540) * 300;
    h += gauss(x, z, -950, -1420, 560) * 340; h += gauss(x, z, -1620, -950, 520) * 260;
    // destination basin ring (Fadil 2026-11-27, his sketch + reference
    // image): the home field sits in an amphitheatre — hills ringing
    // it W/S/E/NE with the valley mouth (N/NW) and the sea lane (S
    // centre) left open. Tails at the southern-loop rings and the
    // town verified ≤ ~2 m, so no ring clearance changes.
    h += gauss(x, z, -1450, 1750, 450) * 300;  // W headland
    h += gauss(x, z, -1100, 2650, 480) * 230;  // SW island hill
    h += gauss(x, z, 150, 3350, 550) * 170;    // S backdrop island
    h += gauss(x, z, 1250, 2350, 470) * 260;   // SE headland
    h += gauss(x, z, 1350, 1450, 460) * 280;   // E headland
    h += gauss(x, z, 1350, 800, 430) * 300;    // NE hill
    // Destination plain (Fadil 2026-11-27, reference image): the sea
    // behind the home runway becomes FLAT LAND carrying the tower
    // city, and a southern hill range closes the basin ring behind
    // it — runway + city enclosed by hills. The plateau lift is
    // broad and gentle; the strip flattening still pins the field
    // to 12.0 and the lake carve (applied later) keeps the lake.
    h += gauss(x, z, 450, 2750, 950) * 26;     // the plain itself
    h += gauss(x, z, 500, 3450, 520) * 300;    // S range, behind the city
    h += gauss(x, z, -500, 3200, 500) * 260;   // SW range
    h += gauss(x, z, 1250, 3050, 480) * 280;   // SE range
    const land = smoothstep(0, 26, h);
    h += (fbm(x * 0.0016, z * 0.0016) - 0.5) * 46 * land;   // rolling detail
    h += (fbm(x * 0.012, z * 0.012) - 0.5) * 3.2 * land;     // fine detail
    // crag: ridged noise that only bites on high ground
    const crag = smoothstep(90, 320, h);
    h += (ridged(x * 0.004, z * 0.004) - 0.5) * 135 * crag;
    h += (ridged(x * 0.016, z * 0.016) - 0.5) * 38 * crag;
    h += (ridged(x * 0.045, z * 0.045) - 0.5) * 10 * crag;
    // volcano cone sharpening + crater (dip wider than the cone core)
    const vc = gauss(x, z, -1400, -1600, 340);
    h += vc * vc * 120;
    h -= gauss(x, z, -1400, -1600, 150) * 150;
    return h;
  }
  // distance to the valley centreline + interpolated floor height
  function valleyInfo(x, z) {
    let best = 1e12, floor = 0;
    for (let i = 0; i < VALLEY.length - 1; i++) {
      const ax = VALLEY[i][0], az = VALLEY[i][1], af = VALLEY[i][2];
      const bx = VALLEY[i + 1][0], bz = VALLEY[i + 1][1], bf = VALLEY[i + 1][2];
      const abx = bx - ax, abz = bz - az;
      const tt = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz)));
      const px = ax + abx * tt, pz = az + abz * tt;
      const d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) { best = d; floor = af + (bf - af) * tt; }
    }
    return { d: Math.sqrt(best), floor: floor };
  }
  // the lake at the valley mouth: the river ends here instead of
  // crossing the airfield (Fadil, 2026-11-27)
  const LAKE = { x: -30, z: 1235, rx: 175, rz: 105, y: 16.5 };
  function flattenTo(h, x, z, rw) {
    const f = fwdOf(rw);
    const dx = x - rw.x, dz = z - rw.z;
    const u = dx * f.x + dz * f.z;            // along strip, 0 at centre
    const v = dx * -f.z + dz * f.x;           // lateral
    // raised earthwork (Fadil: a real strip sits UP on lifted ground, not
    // pasted flush): build the surrounding apron up toward pad level
    // (capped, so a mountainside field does not grow a rampart), then a
    // comparatively tight shoulder bank down from the pad edge.
    const apron = (1 - smoothstep(rw.wid / 2 + 120, rw.wid / 2 + 300, Math.abs(v))) *
                  (1 - smoothstep(rw.len / 2 + 120, rw.len / 2 + 480, Math.abs(u)));
    if (apron > 0 && h < rw.y - 0.6) h += Math.min(rw.y - 0.6 - h, 7) * apron * 0.8;
    const flat = (1 - smoothstep(rw.wid / 2 + 28, rw.wid / 2 + 88, Math.abs(v))) *
                 (1 - smoothstep(rw.len / 2 + 55, rw.len / 2 + 260, Math.abs(u)));
    return flat > 0 ? h * (1 - flat) + rw.y * flat : h;
  }
  function heightAt(x, z) {
    let h = rawHeight(x, z);
    // carve the winding valley between the ridges
    const vi = valleyInfo(x, z);
    if (vi.d < 330) {
      const w = (1 - smoothstep(150, 330, vi.d)) * 0.94;
      const target = vi.floor + (fbm(x * 0.01, z * 0.01) - 0.5) * 3;
      h = h + (target - h) * w;
    }
    // flatten both runway strips and their shoulders
    h = flattenTo(h, x, z, RUNWAY);
    h = flattenTo(h, x, z, RUNWAY_B);
    // lake basin at the valley mouth: a gentle bowl so the shoreline
    // meets the water cleanly
    const ldx = (x - LAKE.x) / (LAKE.rx * 1.35), ldz = (z - LAKE.z) / (LAKE.rz * 1.35);
    const ld = ldx * ldx + ldz * ldz;
    if (ld < 1) {
      const w = (1 - smoothstep(0.45, 1.0, ld)) * 0.92;
      h = h + ((LAKE.y - 1.2) - h) * w;
    }
    return h;
  }
  function runwayLocal(rw, x, z) {
    const f = fwdOf(rw);
    const dx = x - rw.x, dz = z - rw.z;
    return { u: dx * f.x + dz * f.z, v: dx * -f.z + dz * f.x };
  }
  function runwayAt(x, z) {
    const list = [RUNWAY, RUNWAY_B];
    for (let i = 0; i < list.length; i++) {
      const lc = runwayLocal(list[i], x, z);
      if (Math.abs(lc.v) <= list[i].wid / 2 && Math.abs(lc.u) <= list[i].len / 2) return list[i];
    }
    return null;
  }
  function isRunway(x, z) { return runwayAt(x, z) !== null; }

  // --- build ----------------------------------------------------------------
  function build(scene) {
    const out = { boats: [], beacon: null, windsock: null, update: null };

    // Sky: big gradient dome via vertex colours + fog + golden-hour sun.
    // (Realism pass 2026-11-27: Fadil judged pass 1 "kartun banget / ngasal" —
    // the pale fog wash, pastel sky and flat saturated colours were the cause.
    // Fog pushed far out, palette desaturated, procedural detail textures
    // multiplied over the terrain and sea so no large surface reads flat.)
    scene.fog = new THREE.Fog(0x9fb9cc, 1700, 7800);
    out.fog = scene.fog;
    const skyGeo = new THREE.SphereGeometry(9000, 24, 12);
    // Sky repaint per atmosphere preset (variety pass 2026-11-27):
    // the gradient colours live in a vertex attribute we can rewrite.
    function paintSky(topHex, midHex, lowHex) {
      const top = new THREE.Color(topHex), mid = new THREE.Color(midHex), low = new THREE.Color(lowHex);
      const posA = skyGeo.attributes.position;
      const cols = [];
      for (let i = 0; i < posA.count; i++) {
        const y = posA.getY(i) / 9000;
        const c = y > 0.14 ? mid.clone().lerp(top, smoothstep(0.14, 1, y)) : low.clone().lerp(mid, smoothstep(-0.04, 0.14, y));
        cols.push(c.r, c.g, c.b);
      }
      skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    }
    paintSky(0x1d4e89, 0x6393c4, 0xe6b47e);
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    scene.add(sky);

    const sun = new THREE.DirectionalLight(0xffd9a8, 2.9);
    sun.position.set(-2600, 1500, -900);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -170; sun.shadow.camera.right = 170;
    sun.shadow.camera.top = 170; sun.shadow.camera.bottom = -170;
    sun.shadow.camera.near = 50; sun.shadow.camera.far = 2600;
    sun.shadow.bias = -0.0006;
    scene.add(sun); scene.add(sun.target);
    out.sun = sun;
    out.sunOffset = { x: -950, y: 780, z: -340 };
    out.hemi = new THREE.HemisphereLight(0xa9c4de, 0x3d5a43, 0.48); scene.add(out.hemi);
    const amb = new THREE.AmbientLight(0xfff2dd, 0.12); scene.add(amb);
    out.amb = amb;

    // Per-course atmosphere (variety stage 1, Fadil 2026-11-27: the
    // game felt monotonous flying the same light everywhere). Sun
    // offset length stays ~1270-1550 so the 2600 shadow camera holds.
    const ATMOS = {
      morning: { sky: [0x1d4e89, 0x6393c4, 0xe6b47e], fog: 0x9fb9cc, fogNear: 1700, fogFar: 7800, sun: 0xffd9a8, sunI: 2.9, off: [-950, 780, -340], hemiSky: 0xa9c4de, hemiGnd: 0x3d5a43, hemiI: 0.48, amb: 0xfff2dd, ambI: 0.12 },
      midday: { sky: [0x2a5ea8, 0x74a7d8, 0xdfe9ee], fog: 0xa8c4d8, fogNear: 2000, fogFar: 8800, sun: 0xfff3e0, sunI: 3.1, off: [-450, 1150, -300], hemiSky: 0xbdd5ea, hemiGnd: 0x47634d, hemiI: 0.52, amb: 0xffffff, ambI: 0.14 },
      golden: { sky: [0x2c4a7c, 0x7d94c0, 0xffb45e], fog: 0xcfa37e, fogNear: 1500, fogFar: 7200, sun: 0xff9a3c, sunI: 2.7, off: [-1500, 330, 180], hemiSky: 0xd9b48f, hemiGnd: 0x4a4238, hemiI: 0.42, amb: 0xffd9a8, ambI: 0.12 },
      storm: { sky: [0x3d4a56, 0x67737e, 0x9aa0a2], fog: 0x8b979e, fogNear: 750, fogFar: 4600, sun: 0xb8c4cc, sunI: 1.5, off: [-500, 950, -700], hemiSky: 0x9fb0ba, hemiGnd: 0x39423c, hemiI: 0.42, amb: 0xcfd8dc, ambI: 0.16 }
    };
    out.setAtmosphere = function (name) {
      const p = ATMOS[name] || ATMOS.morning;
      paintSky(p.sky[0], p.sky[1], p.sky[2]);
      out.fog.color.setHex(p.fog); out.fog.near = p.fogNear; out.fog.far = p.fogFar;
      out.sun.color.setHex(p.sun); out.sun.intensity = p.sunI;
      out.sunOffset = { x: p.off[0], y: p.off[1], z: p.off[2] };
      out.hemi.color.setHex(p.hemiSky); out.hemi.groundColor.setHex(p.hemiGnd); out.hemi.intensity = p.hemiI;
      out.amb.color.setHex(p.amb); out.amb.intensity = p.ambI;
      out.atmoName = name;
    };

    // Procedural detail textures (canvas): speckle/blotch ground + streaked sea.
    function groundTexture() {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d');
      g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, 256, 256);
      let seed = 7;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      for (let i = 0; i < 2600; i++) {
        const v = 150 + Math.floor(rnd() * 105);
        g.fillStyle = 'rgba(' + v + ',' + (v - 8) + ',' + (v - 26) + ',' + (0.25 + rnd() * 0.4) + ')';
        g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3);
      }
      for (let i = 0; i < 260; i++) {
        const v = 120 + Math.floor(rnd() * 90);
        g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v - 14) + ',' + (0.10 + rnd() * 0.16) + ')';
        g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 4 + rnd() * 15, 0, 6.29); g.fill();
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }
    function seaTexture() {
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const g = cv.getContext('2d');
      g.fillStyle = '#93a9b4'; g.fillRect(0, 0, 256, 256);
      let seed = 31;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      // broad soft swells first (large low-alpha blotches)
      for (let i = 0; i < 90; i++) {
        const v = 130 + Math.floor(rnd() * 80);
        g.fillStyle = 'rgba(' + v + ',' + (v + 6) + ',' + (v + 10) + ',' + (0.05 + rnd() * 0.07) + ')';
        g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 18 + rnd() * 46, 0, 6.29); g.fill();
      }
      // then faint short wave streaks — subtle, not speed lines
      for (let i = 0; i < 300; i++) {
        const v = 150 + Math.floor(rnd() * 90);
        g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (0.04 + rnd() * 0.08) + ')';
        g.fillRect(rnd() * 256, rnd() * 256, 6 + rnd() * 24, 1 + rnd() * 1.2);
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }
    const seaTex = seaTexture(); seaTex.repeat.set(110, 110);

    // Real photo textures (Poly Haven, CC0) — the realism pass Fadil asked
    // for: procedural canvas read as cartoon, photographs don't.
    const texLoader = new THREE.TextureLoader();
    function loadTex(file, rx, ry, srgb) {
      const t = texLoader.load('assets/tex/' + file);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      if (srgb !== false) t.encoding = THREE.sRGBEncoding;
      t.anisotropy = 4;
      return t;
    }
    const grassTex = loadTex('grass_diff.jpg', 250, 250);
    const grassNor = loadTex('grass_nor.jpg', 250, 250, false);
    // Tileable value-noise texture generated in code (no asset):
    // sampled in the terrain shader at world scales so the ground
    // gets organic earth mottling + grain that no tiling can grid.
    const noiseTex = (function () {
      const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
      const g = cv.getContext('2d'), img = g.createImageData(S, S);
      const grids = [];
      for (let oct = 0; oct < 4; oct++) {
        const n = 4 << oct, gr = new Float32Array(n * n);
        for (let i = 0; i < n * n; i++) gr[i] = hash2(i * 0.37, oct * 9.1);
        grids.push({ n: n, gr: gr, amp: 1 / (oct + 1) });
      }
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        let v = 0, tot = 0;
        for (const L of grids) {
          const fx = x / S * L.n, fy = y / S * L.n;
          const ix = Math.floor(fx) % L.n, iy = Math.floor(fy) % L.n;
          const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
          const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
          const g00 = L.gr[iy * L.n + ix], g10 = L.gr[iy * L.n + (ix + 1) % L.n];
          const g01 = L.gr[((iy + 1) % L.n) * L.n + ix], g11 = L.gr[((iy + 1) % L.n) * L.n + (ix + 1) % L.n];
          v += ((g00 + (g10 - g00) * sx) * (1 - sy) + (g01 + (g11 - g01) * sx) * sy) * L.amp;
          tot += L.amp;
        }
        const p = (y * S + x) * 4, b = Math.max(0, Math.min(255, (v / tot) * 255));
        img.data[p] = img.data[p + 1] = img.data[p + 2] = b; img.data[p + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    })();
    const rockTex = loadTex('rock_diff.jpg', 1, 1);
    const asphaltTex = loadTex('asphalt_diff.jpg', 1, 26);
    const asphaltNor = loadTex('asphalt_nor.jpg', 1, 26, false);
    const barkTex = loadTex('bark_diff.jpg', 1, 2);
    const leavesTex = loadTex('canopy_diff.jpg', 1, 1);
    const concreteTex = loadTex('concrete_diff.jpg', 2, 2);
    const waterNor = loadTex('water_nor.png', 150, 150, false);

    // Ocean
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(18000, 18000),
      new THREE.MeshPhongMaterial({ color: 0x07334a, map: seaTex, shininess: 240, specular: 0xcfe9f5, normalMap: waterNor, normalScale: new THREE.Vector2(0.65, 0.65) })
    );
    ocean.rotation.x = -Math.PI / 2; ocean.position.y = 0;
    scene.add(ocean);

    // Terrain mesh from heightAt, vertex-coloured by height/slope.
    // SEG 576 (was 256, then 448): finer cells so slopes shade
    // smoothly instead of showing the mesh grid (Fadil 2026-11-27:
    // "masih banyak kotak kotak nya keliatan, perhalus semua
    // permukaannya" — and then: apply it EVERYWHERE).
    const SEG = 576, SIZE = WORLD + 1600;
    const tGeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    tGeo.rotateX(-Math.PI / 2);
    const tp = tGeo.attributes.position;
    const tCols = [];
    const hGrid = new Float32Array(tp.count);
    // Palette reworked 2026-11-27 (Fadil: ground still "kartun",
    // runway asphalt praised as near-real): the asphalt works because
    // the PHOTO carries the colour with a near-neutral multiplier.
    // Terrain did the opposite — saturated green tints multiplied
    // over a green photo under a ~2.9 sun = neon cartoon. Vertex
    // colours are now pale, desaturated zone modulators ("ijo
    // gunung": muted deep mountain green) and the photo does the rest.
    const cSand = new THREE.Color(0xd8c9a3), cGrass = new THREE.Color(0x93a184),
      cForest = new THREE.Color(0x66785c), cRock = new THREE.Color(0xbdbab2),
      cDirt = new THREE.Color(0xa8906c),
      cSnow = new THREE.Color(0xe8ecec), cSea = new THREE.Color(0x155e75), tmp = new THREE.Color();
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), z = tp.getZ(i);
      const h = heightAt(x, z);
      hGrid[i] = h;
      const hs = heightAt(x + 14, z) - h;
      const slope = Math.abs(hs) / 14;
      // mesh-only crag: steep faces get high-frequency break-up and
      // moderate slopes a medium-frequency roll, so walls and distant
      // silhouettes shade like broken rock; collision keeps heightAt
      let yMesh = h;
      // amplitudes softened + frequency raised (2026-11-27): the old
      // ±3.5 m steps at ~22 m wavelength were the chunky "kotak"
      // facets still visible on steep faces after the SEG raise
      if (slope > 0.4) yMesh = h + (ridged(x * 0.07, z * 0.07) - 0.5) * 3.5 * Math.min(1, (slope - 0.4) * 2);
      else if (slope > 0.22) yMesh = h + (ridged(x * 0.02, z * 0.02) - 0.5) * 4.5 * Math.min(1, (slope - 0.22) * 3);
      tp.setY(i, yMesh);
      if (h < 1.5) tmp.copy(cSea).lerp(cSand, smoothstep(-6, 1.5, h));
      else if (h < 7) tmp.copy(cSand);
      else if (slope > 0.55) {
        // rock faces: mottled by ridged noise + faint strata banding, so
        // steep valley walls don't read as smooth stretched sheets
        tmp.copy(cRock);
        const mot = 0.78 + ridged(x * 0.02, z * 0.02) * 0.38;
        tmp.multiplyScalar(mot);
        const band = Math.sin(h * 0.055 + fbm(x * 0.003, z * 0.003) * 5.0);
        if (band > 0.55) tmp.multiplyScalar(0.88);
      }
      else if (h > 300) {
        // high ground turns rocky like a real mountain: forest thins
        // into grey-brown rock well below the snow line
        tmp.copy(cForest).lerp(cRock, smoothstep(300, 430, h));
        tmp.multiplyScalar(0.88 + ridged(x * 0.02, z * 0.02) * 0.24);
        if (h > 500) tmp.lerp(cSnow, smoothstep(500, 640, h));
      }
      else if (h > 60) tmp.copy(cGrass).lerp(cForest, smoothstep(60, 130, h));
      else tmp.copy(cGrass).lerp(cForest, fbm(x * 0.004, z * 0.004));
      // bare-earth patches on flattish ground (Fadil 2026-11-27:
      // colour AND texture like real soil, not a smooth green lawn):
      // patchy dirt showing through the grass, ~90 m organic blobs
      if (h >= 7 && slope <= 0.55) {
        const dp = fbm(x * 0.011 + 31, z * 0.011 + 7);
        if (dp > 0.56) tmp.lerp(cDirt, smoothstep(0.56, 0.74, dp) * 0.5);
      }
      tCols.push(tmp.r, tmp.g, tmp.b);
    }
    tGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCols, 3));
    tGeo.computeVertexNormals();
    // Micro-relief shading baked from the heightfield ITSELF
    // (Akmal's mountain brief §4, adapted): high-pass the terrain's
    // own heights in two bands, soft-compressed (tanh, ±6 m micro),
    // so gullies and ridges get their own light/shadow in the shader
    // — the detail that stops a mountain reading as smooth "lumpur".
    const reliefTex = (function () {
      const RS = 512, sum = new Float32Array(RS * RS), cnt = new Float32Array(RS * RS);
      const rowN = SEG + 1;
      for (let i = 0; i < tp.count; i++) {
        const col = i % rowN, row = Math.floor(i / rowN);
        const px = Math.min(RS - 1, Math.floor((col / SEG) * RS));
        const py = Math.min(RS - 1, Math.floor((row / SEG) * RS));
        sum[py * RS + px] += hGrid[i]; cnt[py * RS + px] += 1;
      }
      function blur(src, r) {
        const tmpA = new Float32Array(RS * RS), out = new Float32Array(RS * RS);
        for (let y = 0; y < RS; y++) for (let x = 0; x < RS; x++) {
          let s = 0, n = 0;
          for (let k = -r; k <= r; k++) { const xx = x + k; if (xx < 0 || xx >= RS) continue; s += src[y * RS + xx]; n++; }
          tmpA[y * RS + x] = s / n;
        }
        for (let y = 0; y < RS; y++) for (let x = 0; x < RS; x++) {
          let s = 0, n = 0;
          for (let k = -r; k <= r; k++) { const yy = y + k; if (yy < 0 || yy >= RS) continue; s += tmpA[yy * RS + x]; n++; }
          out[y * RS + x] = s / n;
        }
        return out;
      }
      const cntB = blur(cnt, 3);
      const hB3 = blur(sum, 3), hB12 = blur(sum, 12), cntB12 = blur(cnt, 12);
      const cv = document.createElement('canvas'); cv.width = cv.height = RS;
      const g2 = cv.getContext('2d'), img = g2.createImageData(RS, RS);
      for (let p = 0; p < RS * RS; p++) {
        const h0 = cnt[p] > 0 ? sum[p] / cnt[p] : 0;
        const b3 = cntB[p] > 0.01 ? hB3[p] / cntB[p] : h0;
        const b12 = cntB12[p] > 0.01 ? hB12[p] / cntB12[p] : h0;
        const micro = Math.tanh((h0 - b3) / 6) * 0.5 + 0.5;
        const mid = Math.tanh((b3 - b12) / 10) * 0.5 + 0.5;
        img.data[p * 4] = micro * 255; img.data[p * 4 + 1] = mid * 255; img.data[p * 4 + 3] = 255;
      }
      g2.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(cv);
      t.flipY = false;
      return t;
    })();
    // Photo terrain: grass photo as the base map (vertex colours stay as
    // the macro tint), and a slope splat in the shader swaps in the rock
    // photo on steep faces, projected sideways so cliffs don't stretch.
    // material colour 0x808080 compensates the strong sun so the
    // photo tones land near their real values instead of blowing out
    const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: grassTex, bumpMap: grassNor, bumpScale: 1.15, color: 0x808080 });
    terrainMat.onBeforeCompile = function (sh) {
      sh.uniforms.rockMap = { value: rockTex };
      sh.uniforms.noiseMap = { value: noiseTex };
      sh.uniforms.reliefMap = { value: reliefTex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNorm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = position; vWNorm = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNorm;\nuniform sampler2D rockMap;\nuniform sampler2D noiseMap;\nuniform sampler2D reliefMap;')
        .replace('#include <map_fragment>', [
          '#include <map_fragment>',
          // world-scale detail sample of the same grass photo breaks
          // the visible tiling grid (the "kotak-kotak" quilt)
          'vec3 gDet = texture2D(map, vWPos.xz * 0.013).rgb;',
          'diffuseColor.rgb *= 0.80 + 0.40 * gDet.g;',
          // real-earth mottling: organic noise at ~250 m and ~22 m
          // scales, independent of the texture tiles (Fadil: colour
          // and texture like real soil, not a smooth lawn)
          'float eMacro = texture2D(noiseMap, vWPos.xz * 0.004).r;',
          'float eGrain = texture2D(noiseMap, vWPos.xz * 0.045).r;',
          'diffuseColor.rgb *= 0.78 + 0.30 * eMacro + 0.14 * eGrain;',
          // micro-relief from the heightfield itself (brief §4):
          // gullies darken, ridges catch light, at world scale
          'vec2 relS = texture2D(reliefMap, vWPos.xz / 8000.0 + 0.5).rg;',
          'diffuseColor.rgb *= (0.84 + 0.32 * relS.r) * (0.90 + 0.20 * relS.g);',
          // rock gate per the brief §6.2: enters at world nz 0.80,
          // full at nz 0.48
          'float rockW = smoothstep(0.20, 0.52, 1.0 - normalize(vWNorm).y);',
          // high ground reads as rock even where it is not steep —
          // strengthened: real mountains (Fadil reference photo) are
          // mostly exposed rock/scree up top, forest only low down
          'rockW = max(rockW, smoothstep(170.0, 360.0, vWPos.y) * 0.8);',
          'vec3 anW = abs(normalize(vWNorm));',
          // triplanar octaves per the brief §6.2: 62 m + 17 m tiles
          'vec2 ruvD = anW.x > anW.z ? vWPos.zy * 0.016 : vWPos.xz * 0.016;',
          'vec2 ruvM = anW.x > anW.z ? vWPos.zy * 0.006 : vWPos.xz * 0.006;',
          'vec4 rockDet = texture2D(rockMap, ruvD);',
          'vec4 rockMac = texture2D(rockMap, ruvM);',
          'vec2 ruvF = anW.x > anW.z ? vWPos.zy * 0.059 : vWPos.xz * 0.059;',
          'vec4 rockFine = texture2D(rockMap, ruvF);',
          'vec3 rockCol = mix(rockMac.rgb, rockDet.rgb, 0.55) * (0.82 + 0.36 * rockMac.g) * vec3(0.93, 0.89, 0.83);',
          'rockCol *= 0.88 + 0.24 * rockFine.g;',
          // detail transfer (brief §6.3): the rock's crack detail
          // modulates the ground colour on faces, so cliffs keep
          // their colour but gain real rock texture — kills smear
          'diffuseColor.rgb *= mix(1.0, 0.45 + 0.85 * rockDet.g, rockW * 0.9);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, rockW);',
          // scree band: brown-grey broken ground on the mid slopes,
          // the transition real mountains show between forest and rock
          'float screeW = smoothstep(100.0, 210.0, vWPos.y) * (1.0 - rockW) * 0.38;',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.27, 0.205) * (0.75 + 0.5 * eGrain), screeW);',
          // worn bare-earth patches where the macro noise peaks and
          // the ground is not rock: brown soil showing through
          'float dirtW = smoothstep(0.60, 0.78, eMacro) * (1.0 - rockW) * 0.45;',
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.235, 0.155) * (0.8 + 0.4 * eGrain), dirtW);',
          // farmland patchwork on the destination plain (the valley
          // floor in Fadil reference photo): ~85 m fields in varied
          // greens/browns with darker borders, flat low ground only
          // grid rotated ~20 deg and borders kept soft: real fields
          // are irregular — a perfect axis grid reads as a board game
          'vec2 fuv0 = vWPos.xz / 85.0;',
          'vec2 fuv = vec2(fuv0.x * 0.94 - fuv0.y * 0.34, fuv0.x * 0.34 + fuv0.y * 0.94);',
          'vec2 fcell = floor(fuv);',
          'float fh = texture2D(noiseMap, (fcell + 0.5) * 0.0173).r;',
          'vec3 fieldCol = mix(vec3(0.135, 0.175, 0.07), vec3(0.21, 0.20, 0.095), smoothstep(0.3, 0.7, fh));',
          'fieldCol = mix(fieldCol, vec3(0.185, 0.145, 0.08), step(0.78, fh));',
          'vec2 fpos = fract(fuv);',
          'float fborder = min(min(fpos.x, 1.0 - fpos.x), min(fpos.y, 1.0 - fpos.y));',
          'fieldCol *= 0.88 + 0.12 * smoothstep(0.0, 0.16, fborder);',
          'float fMask = smoothstep(950.0, 550.0, distance(vWPos.xz, vec2(200.0, 2600.0))) * (1.0 - rockW) * smoothstep(60.0, 30.0, vWPos.y) * step(6.0, vWPos.y);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, fieldCol * (0.8 + 0.4 * eGrain), fMask * 0.48);'
        ].join('\n'));
    };
    const terrain = new THREE.Mesh(tGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);

    const M = {
      dark: new THREE.MeshLambertMaterial({ color: 0x2c2f33 }),
      white: new THREE.MeshLambertMaterial({ color: 0xf2f2ea }),
      lightAmber: new THREE.MeshBasicMaterial({ color: 0xffc46b }),
      lightWhite: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      building: [0x9a8a76, 0x8d979c, 0xa87a58, 0x7e8f80, 0xb0a894, 0x8a7f74].map(function (c) {
        return new THREE.MeshLambertMaterial({ color: c });
      }),
      roof: new THREE.MeshLambertMaterial({ color: 0x4a322c }),
      tower: new THREE.MeshLambertMaterial({ color: 0xc9ced4 }),
      red: new THREE.MeshLambertMaterial({ color: 0xa33327 }),
      foliage: new THREE.MeshLambertMaterial({ color: 0xf2f5e8, map: leavesTex }),
      trunk: new THREE.MeshLambertMaterial({ color: 0xffffff, map: barkTex })
    };

    // Runway strips, markings, threshold zone, edge lights, PAPI — built in
    // strip-local space (landing direction = local -Z) and rotated into
    // place, so the mountain strip B works exactly like home field A.
    function buildStrip(rwDef, withTower) {
      const rw = new THREE.Group();
      rw.position.set(rwDef.x, rwDef.y, rwDef.z);
      rw.rotation.y = rwDef.yaw;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(rwDef.wid, rwDef.len), new THREE.MeshLambertMaterial({ color: 0xd6d9dc, map: asphaltTex, bumpMap: asphaltNor, bumpScale: 0.4 }));
      strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.12, 0);
      strip.receiveShadow = true;
      rw.add(strip);
      // a proper field, not a bare strip (Fadil): concrete blast pads
      // beyond both thresholds, plus — at the home field — a taxiway to
      // a concrete apron in front of the hangar
      const padMat = new THREE.MeshLambertMaterial({ color: 0xc4c7ca, map: concreteTex });
      for (let e = -1; e <= 1; e += 2) {
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(rwDef.wid + 8, 55), padMat);
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(0, 0.1, e * (rwDef.len / 2 + 27));
        pad.receiveShadow = true;
        rw.add(pad);
      }
      if (withTower) {
        const apron = new THREE.Mesh(new THREE.PlaneGeometry(74, 52), padMat);
        apron.rotation.x = -Math.PI / 2;
        apron.position.set(-66, 0.1, 60);
        apron.receiveShadow = true;
        rw.add(apron);
        const taxi = new THREE.Mesh(new THREE.PlaneGeometry(46, 12), padMat);
        taxi.rotation.x = -Math.PI / 2;
        taxi.position.set(-42, 0.11, 60);
        rw.add(taxi);
      }
      const lineMat = M.white;
      for (let i = -8; i <= 8; i++) {
        if (i === 0) continue;
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 26), lineMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(0, 0.16, i * 52);
        rw.add(dash);
      }
      // touchdown zone bars (the scored target): 150..300 m from threshold
      for (let s = -1; s <= 1; s += 2) {
        for (let j = 0; j < 3; j++) {
          const bar = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 16), lineMat);
          bar.rotation.x = -Math.PI / 2;
          bar.position.set(s * 7, 0.16, rwDef.len / 2 - 170 - j * 34);
          rw.add(bar);
        }
      }
      // threshold piano keys at both ends
      for (let e = -1; e <= 1; e += 2) {
        for (let k = -3; k <= 3; k++) {
          const key = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 30), lineMat);
          key.rotation.x = -Math.PI / 2;
          key.position.set(k * 5.6, 0.16, e * (rwDef.len / 2 - 22));
          rw.add(key);
        }
      }
      const edgeGeo = new THREE.SphereGeometry(0.55, 6, 5);
      for (let z = -rwDef.len / 2; z <= rwDef.len / 2; z += 45) {
        for (let s = -1; s <= 1; s += 2) {
          const l = new THREE.Mesh(edgeGeo, M.lightAmber);
          l.position.set(s * (rwDef.wid / 2 + 2.5), 0.7, z);
          rw.add(l);
        }
      }
      // proper-strip details: continuous edge lines, gravel shoulders,
      // threshold numbers, approach light bars beyond both ends
      for (let s = -1; s <= 1; s += 2) {
        const el = new THREE.Mesh(new THREE.PlaneGeometry(0.6, rwDef.len), lineMat);
        el.rotation.x = -Math.PI / 2;
        el.position.set(s * (rwDef.wid / 2 - 1.4), 0.17, 0);
        rw.add(el);
        const sh = new THREE.Mesh(new THREE.PlaneGeometry(7, rwDef.len + 110), new THREE.MeshLambertMaterial({ color: 0x99948a, map: concreteTex }));
        sh.rotation.x = -Math.PI / 2;
        sh.position.set(s * (rwDef.wid / 2 + 3.5), 0.07, 0);
        sh.receiveShadow = true;
        rw.add(sh);
      }
      const fwd = fwdOf(rwDef);
      const hdg = (Math.atan2(fwd.x, -fwd.z) * 180 / Math.PI + 360) % 360;
      const numA = String(Math.max(1, Math.round(hdg / 10) || 36)).padStart(2, '0');
      const numB = String(Math.max(1, Math.round(((hdg + 180) % 360) / 10) || 36)).padStart(2, '0');
      function numberPlane(txt, flip) {
        const cv = document.createElement('canvas'); cv.width = 128; cv.height = 160;
        const cx2 = cv.getContext('2d');
        cx2.clearRect(0, 0, 128, 160);
        cx2.fillStyle = '#ffffff'; cx2.font = 'bold 104px Arial'; cx2.textAlign = 'center'; cx2.textBaseline = 'middle';
        cx2.fillText(txt, 64, 84);
        const tx = new THREE.CanvasTexture(cv);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 16.5), new THREE.MeshBasicMaterial({ map: tx, transparent: true }));
        m.rotation.set(-Math.PI / 2, 0, flip ? Math.PI : 0);
        return m;
      }
      const npA = numberPlane(numA, false); npA.position.set(0, 0.17, rwDef.len / 2 - 62); rw.add(npA);
      const npB = numberPlane(numB, true); npB.position.set(0, 0.17, -(rwDef.len / 2 - 62)); rw.add(npB);
      for (let e = -1; e <= 1; e += 2) {
        for (let i = 0; i < 4; i++) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.3), M.dark);
          pole.position.set(0, 0.65, e * (rwDef.len / 2 + 70 + i * 30));
          rw.add(pole);
          const bulb = new THREE.Mesh(edgeGeo, M.lightWhite);
          bulb.position.set(0, 1.35, e * (rwDef.len / 2 + 70 + i * 30));
          rw.add(bulb);
        }
      }
      // PAPI: 4 boxes left of the threshold
      for (let p = 0; p < 4; p++) {
        const papi = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.8), p < 2 ? M.lightWhite : new THREE.MeshBasicMaterial({ color: 0xff5a4d }));
        papi.position.set(-rwDef.wid / 2 - 7, 0.8, rwDef.len / 2 - 90 + p * 3);
        rw.add(papi);
      }
      if (withTower) {
        const concMat = new THREE.MeshLambertMaterial({ color: 0xb4b7ba, map: concreteTex });
        const tower = new THREE.Group();
        const tBase = new THREE.Mesh(new THREE.BoxGeometry(9, 26, 9), concMat); tBase.position.y = 13; tower.add(tBase);
        const tCab = new THREE.Mesh(new THREE.BoxGeometry(13, 5, 13), new THREE.MeshPhongMaterial({ color: 0x9fd4e8, shininess: 90 })); tCab.position.y = 28.5; tower.add(tCab);
        tower.position.set(58, 0, -120); rw.add(tower);
        // hangar: concrete walls + a gabled roof, not a bare white box
        const hangarG = new THREE.Group();
        const hWalls = new THREE.Mesh(new THREE.BoxGeometry(46, 13, 34), concMat); hWalls.position.y = 6.5; hangarG.add(hWalls);
        const triShape = new THREE.Shape();
        triShape.moveTo(-24, 0); triShape.lineTo(24, 0); triShape.lineTo(0, 6); triShape.lineTo(-24, 0);
        const roofGeo = new THREE.ExtrudeGeometry(triShape, { depth: 36, bevelEnabled: false });
        const hRoof = new THREE.Mesh(roofGeo, M.roof); hRoof.position.set(0, 13, -18); hangarG.add(hRoof);
        const hDoor = new THREE.Mesh(new THREE.PlaneGeometry(30, 10), new THREE.MeshLambertMaterial({ color: 0x596066 }));
        hDoor.rotation.y = Math.PI / 2;
        hDoor.position.set(23.1, 5, 0); hangarG.add(hDoor);
        hangarG.position.set(-64, 0, 60); rw.add(hangarG);
        // apron clutter + a small terminal hut by the tower: a field
        // people work at, not a diorama
        const crateMat = new THREE.MeshLambertMaterial({ color: 0x8a6f4d });
        [[-46, 80, 1.2], [-44.4, 80.2, 0.9], [-45.4, 81.8, 1.0]].forEach(function (c) {
          const crate = new THREE.Mesh(new THREE.BoxGeometry(c[2], c[2], c[2]), crateMat);
          crate.position.set(c[0], c[2] / 2, c[1]); rw.add(crate);
        });
        [[-38, 84, 0xa33327], [-36.8, 84.4, 0xd8d3c8]].forEach(function (b) {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.4, 10), new THREE.MeshLambertMaterial({ color: b[2] }));
          barrel.position.set(b[0], 0.7, b[1]); rw.add(barrel);
        });
        const hutG = new THREE.Group();
        const hutW = new THREE.Mesh(new THREE.BoxGeometry(11, 4.6, 7), concMat); hutW.position.y = 2.3; hutG.add(hutW);
        const hutRoof = new THREE.Mesh(new THREE.ExtrudeGeometry((function () { const s = new THREE.Shape(); s.moveTo(-6.2, 0); s.lineTo(6.2, 0); s.lineTo(0, 2.6); s.lineTo(-6.2, 0); return s; })(), { depth: 8, bevelEnabled: false }), M.roof);
        hutRoof.position.set(0, 4.6, -4); hutG.add(hutRoof);
        hutG.position.set(44, 0, -96); rw.add(hutG);
        const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 8), M.dark);
        sockPole.position.set(34, 4, rwDef.len / 2 - 40); rw.add(sockPole);
        const sock = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.6, 8), new THREE.MeshLambertMaterial({ color: 0xff7b2e }));
        sock.position.set(34, 7.6, rwDef.len / 2 - 40);
        rw.add(sock); out.windsock = sock;
      } else {
        // mountain strip: hut + windsock only
        const hut = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 8), new THREE.MeshLambertMaterial({ color: 0x8a7f74 }));
        hut.position.set(40, 2.5, -60); rw.add(hut);
        const sockPole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 8), M.dark);
        sockPole.position.set(30, 4, rwDef.len / 2 - 40); rw.add(sockPole);
        const sock2 = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.6, 8), new THREE.MeshLambertMaterial({ color: 0xff7b2e }));
        sock2.rotation.z = Math.PI / 2.2;
        sock2.position.set(30, 7.6, rwDef.len / 2 - 40); rw.add(sock2);
      }
      scene.add(rw);
      return rw;
    }
    buildStrip(RUNWAY, true);
    buildStrip(RUNWAY_B, false);

    // Dedicated river water: deep teal base, soft mottling, flow streaks
    // running along U (the ribbon's length axis) and foam flecks near the
    // V edges (the banks) — the shared sea canvas read as plastic.
    function riverTexture() {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      const g = cv.getContext('2d');
      g.fillStyle = '#1d4e5e'; g.fillRect(0, 0, 512, 128);
      let seed = 77;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      for (let i = 0; i < 130; i++) {
        const dark = rnd() > 0.5;
        g.fillStyle = dark ? 'rgba(12,38,46,' + (0.05 + rnd() * 0.09) + ')' : 'rgba(64,120,132,' + (0.05 + rnd() * 0.08) + ')';
        g.beginPath(); g.ellipse(rnd() * 512, rnd() * 128, 20 + rnd() * 60, 5 + rnd() * 12, 0, 0, 6.29); g.fill();
      }
      // flow streaks along the current
      for (let i = 0; i < 240; i++) {
        const v = 150 + Math.floor(rnd() * 90);
        g.fillStyle = 'rgba(' + v + ',' + (v + 14) + ',' + (v + 18) + ',' + (0.05 + rnd() * 0.09) + ')';
        g.fillRect(rnd() * 512, rnd() * 128, 26 + rnd() * 90, 1 + rnd() * 1.4);
      }
      // depth gradient across V: pale shallows at the banks, a dark
      // deep channel down the middle — flat colour read as a strip
      const grad = g.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.0, 'rgba(148,178,172,0.38)');
      grad.addColorStop(0.22, 'rgba(70,110,116,0.20)');
      grad.addColorStop(0.5, 'rgba(6,26,34,0.52)');
      grad.addColorStop(0.78, 'rgba(70,110,116,0.20)');
      grad.addColorStop(1.0, 'rgba(148,178,172,0.38)');
      g.fillStyle = grad; g.fillRect(0, 0, 512, 128);
      // foam flecks hugging both banks
      for (let i = 0; i < 420; i++) {
        const edge = rnd() > 0.5 ? rnd() * 9 : 119 + rnd() * 9;
        g.fillStyle = 'rgba(215,232,230,' + (0.10 + rnd() * 0.22) + ')';
        g.fillRect(rnd() * 512, edge, 2 + rnd() * 7, 1 + rnd() * 1.6);
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.encoding = THREE.sRGBEncoding;
      return tex;
    }
    // River: a ribbon following the valley centreline down to the sea —
    // valleys read instantly once water threads the floor, and the ribbon
    // doubles as a visual guide for the ring route.
    (function buildRiver() {
      const pts = [];
      for (let i = 0; i < VALLEY.length - 1; i++) {
        const a = VALLEY[i], b = VALLEY[i + 1];
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(2, Math.round(segLen / 40));
        for (let sIdx = 0; sIdx < steps; sIdx++) {
          const t = sIdx / steps;
          pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      pts.push([VALLEY[VALLEY.length - 1][0], VALLEY[VALLEY.length - 1][1]]);
      // the river ENDS at the lake at the valley mouth — it used to run
      // south past (and visually across) the airfield to the sea, which
      // Fadil called out; now it flows into the lake and stops there.
      while (pts.length > 2 && pts[0][1] > 1180) pts.shift();
      pts.unshift([0, 1180]);
      // two ribbons on the valley centreline: a wide dark wet-earth bed
      // under the water. Both are built from several cross-section points
      // that DRAPE over the terrain (a 2-point ribbon bridged dips and
      // left patchy, holey banks — Fadil), the width is uniform and the
      // line follows the valley's own curve: neat, no meander noise.
      // Water edges tuck UNDER the bed edges so the shoreline is clean.
      function ribbon(baseHalf, lifts, uvDiv) {
        const SEG = lifts.length - 1;
        const verts = [], uvs = [], idx = [];
        let distAcc = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const q = pts[Math.min(i + 1, pts.length - 1)], r = pts[Math.max(i - 1, 0)];
          let dx = q[0] - r[0], dz = q[1] - r[1];
          const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
          if (i > 0) distAcc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
          const px = -dz, pz = dx;
          for (let sIdx = 0; sIdx <= SEG; sIdx++) {
            const f = sIdx / SEG;               // 0..1 across
            const off = (f - 0.5) * 2 * baseHalf;
            const vx = p[0] + px * off, vz = p[1] + pz * off;
            const vy = Math.max(0.35, heightAt(vx, vz) + lifts[sIdx]);
            verts.push(vx, vy, vz);
            uvs.push(distAcc / uvDiv, f);
          }
          if (i > 0) {
            const b0 = (i - 1) * (SEG + 1);
            for (let sIdx = 0; sIdx < SEG; sIdx++) {
              // winding: across first, then along — faces UP (the first
              // cross-segment version wound them down and the river was
              // backface-culled invisible from the air)
              idx.push(b0 + sIdx, b0 + sIdx + 1, b0 + sIdx + SEG + 1, b0 + sIdx + 1, b0 + sIdx + SEG + 2, b0 + sIdx + SEG + 1);
            }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
      }
      // no bed ribbon: Fadil pointed at the r8 frame — "like this, just
      // widen the river". A single water ribbon, edges draped on the
      // terrain; the wide pale bank strips were what broke the look.
      const riverTex = riverTexture();
      // the river gets its OWN bump instance so its ripples can stream
      // at current speed, independent of the ocean's slow normal drift
      const riverBump = waterNor.clone();
      riverBump.repeat.set(1, 1);
      riverBump.needsUpdate = true;
      const river = new THREE.Mesh(ribbon(24, [0.35, 0.52, 0.78, 0.52, 0.35], 60), new THREE.MeshLambertMaterial({
        color: 0x9fc4cc, map: riverTex, bumpMap: riverBump, bumpScale: 0.6, transparent: true, opacity: 0.96
      }));
      out.riverTex = riverTex;
      out.riverBump = riverBump;
      scene.add(river);
      // the lake the river flows into at the valley mouth
      const lakeTex = riverTex.clone(); lakeTex.repeat.set(3, 2); lakeTex.needsUpdate = true;
      const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 44), new THREE.MeshLambertMaterial({
        color: 0x9fc4cc, map: lakeTex, transparent: true, opacity: 0.96
      }));
      lake.rotation.x = -Math.PI / 2;
      lake.scale.set(LAKE.rx, LAKE.rz, 1);
      lake.position.set(LAKE.x, LAKE.y, LAKE.z);
      scene.add(lake);
      out.lakeTex = lakeTex;
    })();

    // Scattered rocks on steep ground — instanced, cheap, breaks up slopes.
    (function buildRocks() {
      const geo = new THREE.DodecahedronGeometry(1, 0);
      const mat = new THREE.MeshLambertMaterial({ color: 0xd8d3c8, map: rockTex });
      const inst = new THREE.InstancedMesh(geo, mat, 420);
      const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(),
        pv = new THREE.Vector3(), sv = new THREE.Vector3();
      let placed = 0, seed = 777;
      function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
      for (let tries = 0; tries < 4000 && placed < 420; tries++) {
        const x = (rnd() * 2 - 1) * 2500, z = (rnd() * 2 - 1) * 2500;
        const h = heightAt(x, z);
        if (h < 9) continue;
        const sl = Math.abs(heightAt(x + 12, z) - h) / 12;
        if (sl < 0.45) continue;
        if (isRunway(x, z)) continue;
        const vi = valleyInfo(x, z);
        if (vi.d < 60) continue; // keep the flying corridor clean
        const sc = 0.9 + rnd() * 3.1;
        eu.set(rnd() * 3.1, rnd() * 3.1, rnd() * 3.1); qt.setFromEuler(eu);
        pv.set(x, h + sc * 0.15, z); sv.set(sc, sc * (0.7 + rnd() * 0.5), sc);
        m4.compose(pv, qt, sv);
        inst.setMatrixAt(placed, m4);
        placed++;
      }
      inst.count = placed;
      inst.castShadow = true;
      scene.add(inst);
    })();

    // Port town on its island: placement grid shared by the Blender
    // buildings (loaded async, swapped in below) and these fallback boxes.
    const town = new THREE.Group();
    const buildingSpots = [];
    let bi = 0;
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -3; gz <= 3; gz++) {
        if (hash2(gx * 7.3, gz * 3.1) < 0.12) continue;
        const bx = 600 + gx * 64 + (hash2(gx, gz) - 0.5) * 18;
        const bz = 900 + gz * 64 + (hash2(gz, gx) - 0.5) * 18;
        const bh = heightAt(bx, bz);
        if (bh < 5) continue;
        const hgt = 10 + hash2(bx, bz) * 26;
        buildingSpots.push({ x: bx, z: bz, y: bh, h: hgt, v: bi++ % 6, rot: (hash2(bz * 3, bx) - 0.5) * 0.35 });
        const b = new THREE.Mesh(new THREE.BoxGeometry(26, hgt, 26), M.building[bi % M.building.length]);
        b.position.set(bx, bh + hgt / 2 - 1, bz);
        town.add(b);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(28, 2, 28), M.roof);
        roof.position.set(bx, bh + hgt, bz); town.add(roof);
        const win = new THREE.Mesh(new THREE.PlaneGeometry(20, hgt * 0.7),
          new THREE.MeshBasicMaterial({ color: 0xffd98c, transparent: true, opacity: 0.28 + hash2(bz, bx) * 0.3 }));
        win.position.set(bx, bh + hgt / 2, bz - 13.2); win.rotation.y = Math.PI;
        town.add(win);
      }
    }
    // Tower city on the plain behind the home runway (Fadil
    // 2026-11-27, his reference image: a dense cluster of tall
    // towers on flat land behind the strip, hills ringing behind
    // them). The extended-centreline corridor (|x| < 95) stays
    // clear so the south approach/departure path is unobstructed.
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        if (hash2(gx * 4.3, gz * 8.1) < 0.18) continue;
        const bx = 150 + gx * 58 + (hash2(gx * 3, gz) - 0.5) * 14;
        if (Math.abs(bx) < 95) continue;
        const bz = 2740 + gz * 58 + (hash2(gz, gx * 3) - 0.5) * 14;
        const bh = heightAt(bx, bz);
        if (bh < 5) continue;
        const hgt = 26 + hash2(bx * 1.7, bz) * 44;
        buildingSpots.push({ x: bx, z: bz, y: bh, h: hgt, v: bi++ % 6, rot: (hash2(bz * 3, bx) - 0.5) * 0.35 });
        const b = new THREE.Mesh(new THREE.BoxGeometry(26, hgt, 26), M.building[bi % M.building.length]);
        b.position.set(bx, bh + hgt / 2 - 1, bz);
        town.add(b);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(28, 2, 28), M.roof);
        roof.position.set(bx, bh + hgt, bz); town.add(roof);
        const win = new THREE.Mesh(new THREE.PlaneGeometry(20, hgt * 0.7),
          new THREE.MeshBasicMaterial({ color: 0xffd98c, transparent: true, opacity: 0.28 + hash2(bz, bx) * 0.3 }));
        win.position.set(bx, bh + hgt / 2, bz - 13.2); win.rotation.y = Math.PI;
        town.add(win);
      }
    }
    scene.add(town);

    // Lighthouse on its rock + rotating beam.
    const lh = new THREE.Group();
    const lhBase = heightAt(2100, -1900);
    const lhTower = new THREE.Mesh(new THREE.CylinderGeometry(5, 7.5, 42, 10), M.white); lhTower.position.y = 21; lh.add(lhTower);
    const lhBand = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.4, 9, 10), M.red); lhBand.position.y = 26; lh.add(lhBand);
    const lhLamp = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 8), M.lightAmber); lhLamp.position.y = 44; lh.add(lhLamp);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 150, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    beam.rotation.z = Math.PI / 2; beam.position.set(75, 44, 0);
    const beamPivot = new THREE.Group(); beamPivot.add(beam); beamPivot.position.y = 0; lh.add(beamPivot);
    lh.position.set(2100, lhBase, -1900);
    scene.add(lh); out.beacon = beamPivot;

    // Two bridges: main island <-> port isle, main <-> lighthouse side islet.
    function bridge(x1, z1, x2, z2, deckY) {
      const g = new THREE.Group();
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.sqrt(dx * dx + dz * dz);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 2, len), new THREE.MeshLambertMaterial({ color: 0x8b9096 }));
      deck.position.set((x1 + x2) / 2, deckY, (z1 + z2) / 2);
      deck.rotation.y = Math.atan2(dx, dz);
      g.add(deck);
      const nP = Math.floor(len / 130);
      for (let i = 1; i <= nP; i++) {
        const t = i / (nP + 1);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(8, deckY, 8), M.dark);
        pier.position.set(x1 + dx * t, deckY / 2, z1 + dz * t);
        g.add(pier);
      }
      scene.add(g);
    }
    bridge(180, 500, 430, 780, 20);
    bridge(-200, -2300, 500, -2150, 18);

    // Trees: placement first (shared by the cone fallback and the Blender
    // tree instancing swapped in when worldassets.glb arrives).
    const treeSpots = [];
    {
      let guard = 0;
      while (treeSpots.length < 6000 && guard++ < 520000) {
        const x = (hash2(guard * 1.7, 3.3) - 0.5) * 5600;
        const z = (hash2(9.1, guard * 2.3) - 0.5) * 5600;
        const h = heightAt(x, z);
        if (h < 6 || h > 380) continue;
        if (Math.abs(x - RUNWAY.x) < 130 && Math.abs(z - RUNWAY.z) < 620) continue;
        if (Math.abs(x - 600) < 300 && Math.abs(z - 900) < 300) continue;
        // destination area stays open (Fadil 2026-11-27: "di area
        // akhir ini jangan terlalu banyak pepohonan"): no trees in
        // the city block, and only ~1 in 10 survives on the plain
        if (Math.abs(x - 150) < 460 && z > 2400 && z < 3050) continue;
        const ddx = (x - 200) / 1250, ddz = (z - 2600) / 1050;
        if (ddx * ddx + ddz * ddz < 1 && hash2(x * 7.1, z * 7.1) > 0.10) continue;
        const ldxS = (x - LAKE.x) / (LAKE.rx + 25), ldzS = (z - LAKE.z) / (LAKE.rz + 25);
        if (ldxS * ldxS + ldzS * ldzS < 1) continue; // no trees in the lake
        const vi = valleyInfo(x, z);
        const inGrove = fbm(x * 0.0008 + 9, z * 0.0008) >= 0.40;
        const rndG = hash2(guard * 0.37, 8.8);
        if (vi.d < 150) {
          // the valley Fadil asked to fill: forest presses right down to
          // the river banks and climbs the lower walls; only the river
          // itself and a narrow bank strip stay clear
          if (vi.d < 42) continue;
          if (!inGrove && rndG < 0.10) continue;
        } else if (!inGrove) {
          // outside groves: rejection, but the open plains still get
          // plenty of scattered singles so the meadows are never empty
          if (h < 90 && rndG < 0.45) continue;
          if (h >= 90 && rndG < 0.30) continue;
        }
        const lcB = runwayLocal(RUNWAY_B, x, z);
        if (Math.abs(lcB.v) < 100 && Math.abs(lcB.u) < 580) continue;
        treeSpots.push({ x: x, z: z, h: h, s: 1.8 + hash2(x, z) * 1.5, rot: hash2(z * 1.3, x) * 6.28, pine: hash2(x * 3.7, z * 2.9) > 0.62 });
      }
    }
    // Valley forest band: a jittered GRID of evenly-sized trees flanking
    // the river along the WHOLE flight route through the valley, no
    // grove-mask gaps — dense but tidy, like a real forest stand. The
    // random scatter alone read messy along the banks (Fadil, 2026-11-27).
    {
      let added = 0;
      for (let i = 0; i < VALLEY.length - 1 && added < 2800; i++) {
        const a = VALLEY[i], b = VALLEY[i + 1];
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.floor(segLen / 20);
        let dx = (b[0] - a[0]) / (segLen || 1), dz = (b[1] - a[1]) / (segLen || 1);
        const px = -dz, pz = dx;
        for (let sIdx = 0; sIdx < steps && added < 2800; sIdx++) {
          const cx = a[0] + dx * sIdx * 20, cz = a[1] + dz * sIdx * 20;
          for (let side = -1; side <= 1; side += 2) {
            for (let off = 52; off <= 190; off += 23) {
              const jx = (hash2(cx * 0.31 + off, cz * 0.17) - 0.5) * 9;
              const jz = (hash2(cz * 0.23, cx * 0.19 + off) - 0.5) * 9;
              const x = cx + px * side * off + jx, z = cz + pz * side * off + jz;
              const h = heightAt(x, z);
              if (h < 8 || h > 330) continue;
              const sl = Math.abs(heightAt(x + 6, z) - h) + Math.abs(heightAt(x, z + 6) - h);
              if (sl > 7) continue; // too steep: trees would float/tilt oddly
              const lcB = runwayLocal(RUNWAY_B, x, z);
              if (Math.abs(lcB.v) < 100 && Math.abs(lcB.u) < 580) continue;
              const ldxB = (x - LAKE.x) / (LAKE.rx + 25), ldzB = (z - LAKE.z) / (LAKE.rz + 25);
              if (ldxB * ldxB + ldzB * ldzB < 1) continue; // not in the lake
              treeSpots.push({ x: x, z: z, h: h, s: 1.9 + hash2(x * 1.9, z * 1.9) * 0.8, rot: hash2(z * 1.3, x) * 6.28, pine: hash2(x * 3.7, z * 2.9) > 0.55 });
              added++;
            }
          }
        }
      }
    }
    // Bushes: low shrubs scattered through the meadows and valley floor,
    // instanced from the broadleaf canopy geometry in the GLB swap below.
    const bushSpots = [];
    {
      let guard = 0;
      while (bushSpots.length < 1800 && guard++ < 90000) {
        const x = (hash2(guard * 2.9, 5.7) - 0.5) * 5200;
        const z = (hash2(4.3, guard * 1.9) - 0.5) * 5200;
        const h = heightAt(x, z);
        if (h < 6 || h > 170) continue;
        if (Math.abs(x - RUNWAY.x) < 120 && Math.abs(z - RUNWAY.z) < 600) continue;
        if (Math.abs(x - 600) < 280 && Math.abs(z - 900) < 280) continue;
        if (Math.abs(x - 150) < 460 && z > 2400 && z < 3050) continue;
        const bdx = (x - 200) / 1250, bdz = (z - 2600) / 1050;
        if (bdx * bdx + bdz * bdz < 1 && hash2(x * 5.3, z * 5.3) > 0.15) continue;
        if (valleyInfo(x, z).d < 40) continue;
        const lcB = runwayLocal(RUNWAY_B, x, z);
        if (Math.abs(lcB.v) < 90 && Math.abs(lcB.u) < 560) continue;
        bushSpots.push({ x: x, z: z, h: h - 1.4, s: 0.48 + hash2(x * 2.2, z) * 0.3, rot: hash2(z, x * 1.7) * 6.28, pine: false });
      }
    }
    // Trees OFF (Fadil 2026-11-27, reference photo): the modelled
    // trees read as toys against the terrain; in his reference the
    // forest IS the mountain surface — green texture with brown
    // earth patches. Flip to true to bring the instanced trees back.
    const SHOW_TREES = false;
    const treeFallback = new THREE.Group();
    {
      const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(4.6, 13, 6), M.foliage, treeSpots.length);
      const trunkM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 0.9, 4), M.trunk, treeSpots.length);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < treeSpots.length; i++) {
        const sp = treeSpots[i];
        m4.makeScale(sp.s, sp.s, sp.s); m4.setPosition(sp.x, sp.h + 8 * sp.s, sp.z);
        trees.setMatrixAt(i, m4);
        m4.makeScale(sp.s, sp.s, sp.s); m4.setPosition(sp.x, sp.h + 2 * sp.s, sp.z);
        trunkM.setMatrixAt(i, m4);
      }
      treeFallback.add(trees); treeFallback.add(trunkM);
    }
    if (SHOW_TREES) scene.add(treeFallback);

    // Clouds: soft billboard puffs.
    const cloudTex = makeCloudTexture();
    const cloudMat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.75, depthWrite: false });
    for (let i = 0; i < 70; i++) {
      const sp = new THREE.Sprite(cloudMat);
      const sc = 260 + hash2(i, 7) * 420;
      sp.scale.set(sc, sc * 0.36, 1);
      sp.position.set((hash2(i * 3.1, 1) - 0.5) * 7000, 430 + hash2(i, 2) * 260, (hash2(5, i * 2.7) - 0.5) * 7000);
      scene.add(sp);
    }

    // Boats: hull + cabin, they sail small circuits in update().
    function boat(x, z, color) {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(7, 3, 20), new THREE.MeshLambertMaterial({ color: color }));
      hull.position.y = 1; g.add(hull);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(5, 3.4, 6), M.white);
      cab.position.set(0, 4, -2); g.add(cab);
      g.position.set(x, 0.4, z);
      scene.add(g);
      out.boats.push({ g: g, cx: x, cz: z, r: 130 + hash2(x, z) * 160, ph: hash2(z, x) * 6.28, sp: 0.008 + hash2(x * 2, z) * 0.01 });
      return g;
    }
    boat(1050, 1250, 0xc23b2e); boat(300, 1450, 0x2e6bc2); boat(1500, -1400, 0xe8e4da);
    boat(-800, 2100, 0x3fae6a); boat(900, -400, 0xd98f2e);

    // Living world (variety stage 2, Fadil 2026-11-27): bird flocks
    // circling thermals + a smoke column over the volcano crater.
    // Birds: body + two wing planes on pivots, flap in update().
    out.flocks = [];
    (function buildBirds() {
      const birdMat = new THREE.MeshLambertMaterial({ color: 0x23282c });
      const centres = [
        { x: 150, y: 165, z: 900, r: 120 },   // valley mouth thermal
        { x: -30, y: 95, z: 1235, r: 85 },    // over the lake
        { x: 600, y: 205, z: 900, r: 140 }    // over the town shoulder
      ];
      centres.forEach(function (c, fi) {
        const flock = { c: c, birds: [] };
        for (let i = 0; i < 7; i++) {
          const g = new THREE.Group();
          const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 1.7), birdMat);
          g.add(body);
          const wl = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.55), birdMat);
          wl.geometry.translate(-0.95, 0, 0); wl.position.x = -0.15; g.add(wl);
          const wr = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.55), birdMat);
          wr.geometry.translate(0.95, 0, 0); wr.position.x = 0.15; g.add(wr);
          scene.add(g);
          flock.birds.push({ g: g, wl: wl, wr: wr, ph: i * 0.9 + fi * 2.1, rr: c.r * (0.75 + (i % 4) * 0.14), dy: (i % 3) * 7 - 7, sp: 0.05 + (i % 3) * 0.008 });
        }
        out.flocks.push(flock);
      });
    })();
    // Volcano smoke: recycled sprite pool rising from the crater,
    // growing and fading; drift +x on the prevailing wind.
    out.smoke = [];
    (function buildSmoke() {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g2 = cv.getContext('2d');
      const grad = g2.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, 'rgba(80,76,72,0.7)');
      grad.addColorStop(0.6, 'rgba(92,88,84,0.36)');
      grad.addColorStop(1, 'rgba(100,96,92,0)');
      g2.fillStyle = grad; g2.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(cv);
      for (let i = 0; i < 26; i++) {
        const m = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false });
        const sp = new THREE.Sprite(m);
        scene.add(sp);
        out.smoke.push({ sp: sp, age: i / 26 });
      }
    })();

    // Blender world assets: swap fallback town/trees for the modelled ones.
    if (THREE.GLTFLoader) {
      new THREE.GLTFLoader().load('assets/worldassets.glb', function (gltf) {
        const byName = {};
        gltf.scene.traverse(function (o) { if (o.name) byName[o.name] = o; });
        // buildings
        const variants = [];
        for (let i = 1; i <= 6; i++) if (byName['Building' + i]) variants.push(byName['Building' + i]);
        if (variants.length) {
          town.clear();
          const padMat = new THREE.MeshLambertMaterial({ color: 0xd0d3d6, map: concreteTex });
          buildingSpots.forEach(function (sp) {
            // asphalt pad under each block — streets the town sits on
            const pad = new THREE.Mesh(new THREE.PlaneGeometry(37, 37), padMat);
            pad.rotation.x = -Math.PI / 2; pad.rotation.z = sp.rot;
            pad.position.set(sp.x, sp.y + 0.07, sp.z);
            pad.receiveShadow = true;
            town.add(pad);
            const srcB = variants[sp.v % variants.length];
            const c = srcB.clone(true);
            c.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
            const baseH = srcB === variants[2] ? 39.7 : (srcB === variants[1] ? 36.1 : 32.3);
            c.scale.set(26 / 25, sp.h / 30, 26 / 25);
            c.position.set(sp.x, sp.y - 1, sp.z);
            c.rotation.y = sp.rot;
            town.add(c);
          });
        }
        // trees: two instanced meshes per variant part
        function instanced(geoName, spots) {
          const srcO = byName[geoName];
          if (!srcO || !spots.length) return null;
          // bake the node's world matrix (glTF Z-up->Y-up conversion lives
          // there, not in the geometry) or the trees lie flat on the ground
          srcO.updateWorldMatrix(true, false);
          const geo = srcO.geometry.clone();
          geo.applyMatrix4(srcO.matrixWorld);
          const photoMat = geoName.indexOf('trunk') >= 0
            ? new THREE.MeshLambertMaterial({ color: 0xffffff, map: barkTex })
            : new THREE.MeshLambertMaterial({ color: 0xf2f5e8, map: leavesTex });
          const im = new THREE.InstancedMesh(geo, photoMat, spots.length);
          const isCanopy = geoName.indexOf('trunk') < 0;
          const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sv = new THREE.Vector3();
          const tint = new THREE.Color();
          for (let i = 0; i < spots.length; i++) {
            const sp = spots[i];
            e.set(0, sp.rot, 0); q.setFromEuler(e);
            v.set(sp.x, sp.h - 0.2, sp.z);
            const sc = sp.s * 1.35; sv.set(sc, sc * (0.9 + (i % 5) * 0.06), sc);
            m4.compose(v, q, sv);
            im.setMatrixAt(i, m4);
            // per-tree tint variation: a forest of clones reads fake —
            // canopies swing green-yellow, trunks swing warm-grey
            if (isCanopy) {
              const h1 = hash2(sp.x * 0.77, sp.z * 1.13);
              tint.setRGB(0.82 + h1 * 0.3, 0.9 + hash2(sp.z * 0.91, sp.x * 0.53) * 0.22, 0.78 + h1 * 0.18);
            } else {
              const h2 = 0.85 + hash2(sp.x * 1.31, sp.z * 0.67) * 0.3;
              tint.setRGB(h2, h2 * 0.96, h2 * 0.92);
            }
            im.setColorAt(i, tint);
          }
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.castShadow = true;
          scene.add(im);
          return im;
        }
        const spotsA = treeSpots.filter(function (s) { return !s.pine; });
        const spotsB = treeSpots.filter(function (s) { return s.pine; });
        const made = SHOW_TREES ? [
          instanced('TreeA_trunk', spotsA), instanced('TreeA_canopy', spotsA),
          instanced('TreeB_trunk', spotsB), instanced('TreeB_canopy', spotsB),
          instanced('TreeA_canopy', bushSpots)
        ] : [];
        if (made[0] || made[2]) scene.remove(treeFallback);
      }, undefined, function (err) {
        if (window.console) console.error('worldassets.glb failed to load', err);
      });
    }

    let t = 0;
    out.update = function (dt, windDir) {
      t += dt;
      // sea drift: two texture layers sliding against each other reads as
      // moving water instead of a static sheet
      seaTex.offset.set(t * 0.0035, t * 0.0016);
      waterNor.offset.set(t * 0.006, t * 0.0025); // normal layer drifts at its own rate
      // river current: colour streaks and bump ripples stream together
      // along U (the length axis) at ~3 m/s — one 60 m tile per 20 s
      if (out.riverTex) out.riverTex.offset.set(-t * 0.05, 0);
      if (out.riverBump) out.riverBump.offset.set(-t * 0.05, 0);
      for (let i = 0; i < out.boats.length; i++) {
        const b = out.boats[i];
        const a = b.ph + t * b.sp * 10;
        b.g.position.x = b.cx + Math.cos(a) * b.r;
        b.g.position.z = b.cz + Math.sin(a) * b.r;
        b.g.rotation.y = -a;
        b.g.position.y = 0.4 + Math.sin(t * 0.9 + b.ph) * 0.25;
      }
      // birds: circle the thermal, flap, bob
      for (let f = 0; f < out.flocks.length; f++) {
        const fl = out.flocks[f];
        for (let i = 0; i < fl.birds.length; i++) {
          const bd = fl.birds[i];
          const a = bd.ph + t * bd.sp * 6;
          bd.g.position.set(fl.c.x + Math.cos(a) * bd.rr, fl.c.y + bd.dy + Math.sin(t * 0.8 + bd.ph) * 3, fl.c.z + Math.sin(a) * bd.rr);
          bd.g.rotation.y = -a - Math.PI / 2 + Math.PI;
          const flap = Math.sin(t * 9 + bd.ph * 3) * 0.55;
          bd.wl.rotation.z = flap; bd.wr.rotation.z = -flap;
        }
      }
      // volcano smoke: age-loop each puff up the column
      for (let i = 0; i < out.smoke.length; i++) {
        const p = out.smoke[i];
        p.age += dt / 16; if (p.age > 1) p.age -= 1;
        const a = p.age;
        p.sp.position.set(-1400 + a * 150 + Math.sin(a * 9 + i) * 8, 895 + a * 300, -1600 + a * 40);
        const sc = 46 + a * 175;
        p.sp.scale.set(sc, sc, 1);
        p.sp.material.opacity = 0.5 * Math.sin(Math.min(1, a) * Math.PI);
      }
      if (out.beacon) out.beacon.rotation.y = t * 0.5;
      if (out.windsock) {
        out.windsock.rotation.z = Math.PI / 2.2;
        out.windsock.rotation.y = windDir + Math.sin(t * 1.7) * 0.14;
      }
    };
    return out;
  }

  function makeCloudTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const x = 14 + Math.random() * 100, y = 22 + Math.random() * 22, r = 9 + Math.random() * 16;
      const grad = g.createRadialGradient(x, y, 1, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, 6.29); g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  return { build: build, heightAt: heightAt, isRunway: isRunway, runwayAt: runwayAt, runwayLocal: runwayLocal, RUNWAY: RUNWAY, RUNWAY_B: RUNWAY_B, WORLD: WORLD };
})();
