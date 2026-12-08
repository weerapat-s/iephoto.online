/* MACBOT — 3D scene.
   Chassis, caster, ZX-03 plate and U-clip come from the project STL files (assets/models.js).
   Motors, wheels, board, sensors and wires are modelled here to match the kit photos.
   All robot geometry is in millimetres; the robot group is scaled 0.01 (1 unit = 100 mm). */
(() => {
  "use strict";
  const T = window.THREE;
  if (!T || !window.ROBOT_STL) return;

  const GROUND = -21;
  const clamp = T.MathUtils.clamp;
  const smooth = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- materials ---------- */
  const M = {
    alu:    new T.MeshPhysicalMaterial({ color: 0xc9ced5, metalness: 0.62, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.4 }),
    aluDark:new T.MeshPhysicalMaterial({ color: 0xb9bec5, metalness: 0.8, roughness: 0.34 }),
    yellow: new T.MeshPhysicalMaterial({ color: 0xffb300, roughness: 0.45, clearcoat: 0.25 }),
    white:  new T.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.38 }),
    can:    new T.MeshStandardMaterial({ color: 0xcfd4da, metalness: 0.9, roughness: 0.28 }),
    copper: new T.MeshStandardMaterial({ color: 0xc27a43, metalness: 0.8, roughness: 0.35 }),
    tire:   new T.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.88 }),
    black:  new T.MeshStandardMaterial({ color: 0x1f2124, roughness: 0.6 }),
    teal:   new T.MeshPhysicalMaterial({ color: 0x17708c, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
    pcb:    new T.MeshStandardMaterial({ color: 0x1d7a46, roughness: 0.45 }),
    blue:   new T.MeshStandardMaterial({ color: 0x2f74c8, roughness: 0.4 }),
    lime:   new T.MeshStandardMaterial({ color: 0x8fc95a, roughness: 0.4 }),
    red:    new T.MeshStandardMaterial({ color: 0xe0405a, roughness: 0.42 }),
    case:   new T.MeshPhysicalMaterial({ color: 0xf6efe9, roughness: 0.3, transparent: true, opacity: 0.55 }),
    metal:  new T.MeshStandardMaterial({ color: 0xd7dbe0, metalness: 0.9, roughness: 0.25 }),
    plate:  new T.MeshPhysicalMaterial({ color: 0xeef0f2, metalness: 0.55, roughness: 0.32 })
  };

  function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const box = (p, mat, w, h, d, x, y, z) => mesh(p, new T.BoxGeometry(w, h, d), mat, x, y, z);
  function cyl(p, mat, r, h, x, y, z, axis = "y", seg = 32) {
    const m = mesh(p, new T.CylinderGeometry(r, r, h, seg), mat, x, y, z);
    if (axis === "x") m.rotation.z = Math.PI / 2;
    if (axis === "z") m.rotation.x = Math.PI / 2;
    return m;
  }
  function label(p, text, w, x, y, z, color = "#f1f5f3", weight = 700) {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 128;
    const g = c.getContext("2d");
    g.font = `${weight} 78px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color;
    g.fillText(text, 256, 66, 496);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    const m = new T.Mesh(new T.PlaneGeometry(w, w / 4), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.position.set(x, y, z);
    m.rotation.x = -Math.PI / 2;
    p.add(m);
    return m;
  }

  /* ---------- STL geometry ---------- */
  function b64(s) {
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  function stl(name) {
    const d = window.ROBOT_STL.parts[name];
    const q = new Int16Array(b64(d.p));
    const pos = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) pos[i] = q[i] / window.ROBOT_STL.scale;
    let g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setIndex(new T.BufferAttribute(new Uint16Array(b64(d.i)), 1));
    g = g.toNonIndexed();
    g.computeVertexNormals();
    return g;
  }

  /* ---------- modelled parts (mm) ---------- */
  // TT gear motor lying along Z, shaft along X. side = +1 robot-left (+X), -1 robot-right.
  function buildMotor(g, side) {
    box(g, M.yellow, 22.5, 18.8, 37, 0, 0, 0);               // gearbox
    box(g, M.yellow, 22.5, 3, 30, 0, 9.4 + 1.5, 2);          // top rib
    box(g, M.yellow, 26, 4, 6, 0, -7.4, -5);                 // mounting tab
    const can = cyl(g, M.can, 10, 25, 0, 0, 18.5 + 12.5, "z", 40);
    can.scale.x = 0.82;
    cyl(g, M.white, 3.4, 4, 0, 0, 45.5, "z");                // end bushing
    box(g, M.copper, 2, 4, 2, 4, 5, 44); box(g, M.copper, 2, 4, 2, -4, 5, 44);
    cyl(g, M.white, 2.7, 46 + 18, side * 25, 0, -11, "x");   // long white shaft to the wheel
    cyl(g, M.white, 2.7, 9, -side * 15.5, 0, -11, "x");      // stub on the inner side
  }

  function buildWheel(g) {
    const R = 33.5, W = 26;
    const prof = [[27, -W / 2], [31, -W / 2], [33, -W / 2 + 2], [R, -W / 2 + 5], [R, W / 2 - 5], [33, W / 2 - 2], [31, W / 2], [27, W / 2], [27, -W / 2]];
    const tire = new T.LatheGeometry(prof.map(([r, y]) => new T.Vector2(r, y)), 72);
    tire.rotateZ(Math.PI / 2);
    mesh(g, tire, M.tire);
    // tread grooves
    const tg = new T.BoxGeometry(W - 8, 0.9, 2.2);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const m = mesh(g, tg, M.black, 0, Math.cos(a) * (R + 0.1), Math.sin(a) * (R + 0.1));
      m.rotation.x = a;
      m.castShadow = false;
    }
    // yellow rim with 8 oval windows
    const s = new T.Shape(); s.absarc(0, 0, 27.5, 0, Math.PI * 2);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, h = new T.Path();
      h.absellipse(Math.cos(a) * 17.5, Math.sin(a) * 17.5, 5.6, 3.6, 0, Math.PI * 2, true, a);
      s.holes.push(h);
    }
    const disc = new T.ExtrudeGeometry(s, { depth: 3.4, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.6, bevelSegments: 2, curveSegments: 24 });
    disc.translate(0, 0, -1.7); disc.rotateY(Math.PI / 2);
    mesh(g, disc, M.yellow);
    const ring = new T.CylinderGeometry(27.6, 27.6, 20, 64, 1, true);
    ring.rotateZ(Math.PI / 2);
    mesh(g, ring, M.yellow);
    cyl(g, M.yellow, 6.5, 14, 0, 0, 0, "x");                 // hub
    cyl(g, M.black, 2.4, 14.4, 0, 0, 0, "x", 12);
  }

  function buildBoard(g) {
    box(g, M.black, 66, 15, 64, 0, 7.5, 0);                  // AA battery box
    box(g, M.black, 70, 1.4, 70, 0, 15.6, 0).material = M.black;
    const pcb = box(g, M.pcb, 72, 1.6, 72, 0, 17, 0);
    // perforated mounting holes
    const hole = new T.CylinderGeometry(1.5, 1.5, 0.3, 14);
    for (const x of [-31.5, -26, 26, 31.5]) for (let i = 0; i < 11; i++) mesh(g, hole, M.black, x, 17.9, -31 + i * 6.2).castShadow = false;
    for (const z of [-31.5, 31.5]) for (let i = 0; i < 7; i++) mesh(g, hole, M.black, -18 + i * 6, 17.9, z).castShadow = false;
    // screw terminals (motor L, motor R, power)
    [[-18, M.blue], [-4, M.blue], [11, M.lime]].forEach(([x, mat]) => {
      box(g, mat, 11, 9, 10, x, 22.3, -24);
      for (const d of [-2.8, 2.8]) cyl(g, M.metal, 2, 0.6, x + d, 27.1, -24, "y", 16);
    });
    // sensor connectors + pin headers
    for (const x of [-17, 17]) {
      box(g, M.white, 9, 6, 7, x, 20.8, 26);
      box(g, M.black, 7, 7, 4, x, 21.3, 18);
      cyl(g, M.black, 5.5, 3.5, x, 19.6, 6);                 // trimmer pots
      cyl(g, M.white, 4.8, 3.2, x, 22.2, 6, "y", 20);
    }
    // IC, capacitor, switch, LEDs
    box(g, M.black, 7, 3.5, 9.5, -3, 19.6, -5);
    cyl(g, M.blue, 4, 11, 16, 23.3, -5);
    cyl(g, M.metal, 3.6, 0.5, 16, 29, -5);
    box(g, M.metal, 8, 4, 5.5, 19, 20, -16);
    box(g, M.black, 2.6, 4, 2.6, 19, 23.6, -16);
    const leds = [];
    [[-17, -13, 0xff3b30], [-5, -14, 0xff3b30], [9, -14, 0x34c759]].forEach(([x, z, c]) => {
      const mat = new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.4, roughness: 0.25 });
      cyl(g, mat, 1.8, 3, x, 19.3, z);
      mesh(g, new T.SphereGeometry(1.8, 16, 10), mat, x, 20.8, z);
      leds.push(mat);
    });
    label(g, "iBEAM", 22, 0, 17.85, 12);
    return leds;
  }

  function buildSensor(g) {
    box(g, M.case, 31, 3, 25, 0, 0, 0);                      // clear case lid (mounts to plate)
    box(g, M.red, 28, 1.6, 22, 0, -2.4, 0);
    box(g, M.black, 9, 7, 7.5, 0, -6.6, 5);                  // reflector (looks down)
    for (const x of [-2.2, 2.2]) mesh(g, new T.SphereGeometry(1.9, 14, 8), M.black, x, -10, 5);
    box(g, M.white, 10, 5, 6, 0, -5.4, -7.5);               // JST connector
    box(g, M.case, 31, 8, 25, 0, -5, 0).material = M.case;
  }

  function tube(parent, color, r, pts) {
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)));
    const m = mesh(parent, new T.TubeGeometry(curve, 64, r, 8, false), new T.MeshStandardMaterial({ color, roughness: 0.5 }));
    m.castShadow = false;
    return m;
  }

  /* ---------- studio environment ---------- */
  function studioEnv(renderer) {
    const env = new T.Scene();
    const room = new T.Mesh(new T.BoxGeometry(20, 12, 20), new T.MeshBasicMaterial({ color: 0xe9ebee, side: T.BackSide }));
    env.add(room);
    const panel = (w, h, x, y, z, k) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k, k), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    panel(10, 3, 0, 5.8, 0, 6);     // overhead softbox
    panel(4, 6, -9.5, 1, 2, 3.2);   // left strip
    panel(4, 6, 9.5, 1, -2, 2.4);   // right strip
    panel(8, 3, 0, 1, 9.5, 1.6);
    const floor = new T.Mesh(new T.PlaneGeometry(20, 20), new T.MeshBasicMaterial({ color: 0x8e9196 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -5.8; env.add(floor);
    const pm = new T.PMREMGenerator(renderer);
    const tex = pm.fromScene(env, 0.04).texture;
    pm.dispose();
    return tex;
  }

  /* ---------- scene ---------- */
  function create(canvas, opts = {}) {
    const steps = window.MACBOT_STEPS, heroCam = window.MACBOT_HERO_CAM;
    const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;

    const scene = new T.Scene();
    scene.environment = studioEnv(renderer);
    scene.environmentIntensity = 0.8;
    const camera = new T.PerspectiveCamera(30, 1, 0.05, 80);

    const key = new T.DirectionalLight(0xffffff, 1.6);
    key.position.set(2.5, 6, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 15 });
    key.shadow.radius = 6;
    key.shadow.bias = -0.0004;
    scene.add(key, new T.HemisphereLight(0xffffff, 0xd6d8dc, 0.55));

    const world = new T.Group();          // mm space
    world.scale.setScalar(0.01);
    scene.add(world);
    const robot = new T.Group();
    world.add(robot);

    const ground = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.ShadowMaterial({ opacity: 0.22 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = GROUND;
    ground.receiveShadow = true;
    world.add(ground);

    // track for the test run
    const track = new T.Group();
    world.add(track);
    const mat = mesh(track, new T.BoxGeometry(300, 1, 900), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), 0, GROUND - 0.5, 160);
    mat.castShadow = false;
    const line = mesh(track, new T.BoxGeometry(19, 0.4, 900), new T.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.8 }), 0, GROUND + 0.25, 160);
    line.castShadow = false;
    track.visible = false;

    /* parts: stage, home, explode (overview), enter (fly-in offset) */
    const parts = [];
    function add(name, stage, home, explode, build, extra = {}) {
      const g = new T.Group();
      g.name = name;
      const res = build(g);
      robot.add(g);
      const p = {
        name, g, stage, res,
        home: new T.Vector3(...home), explode: new T.Vector3(...explode),
        enter: new T.Vector3(...(extra.enter || explode)),
        spin: extra.spin || [0, 0, 0], order: extra.order || 0
      };
      parts.push(p);
      return p;
    }
    const stlPart = (name, material) => g => { mesh(g, stl(name), material); };

    add("chassis", 1, [0, 0, 0], [0, 45, 0], stlPart("chassis", M.alu), { spin: [0, 0.6, 0] });
    add("casterHousing", 2, [0, 0, 0], [0, -55, 0], stlPart("casterHousing", M.aluDark), { enter: [0, -70, 0] });
    add("casterBall", 2, [0, 0, 0], [0, -95, 0], stlPart("casterBall", M.teal), { enter: [0, -110, 0], order: 1, spin: [2, 0, 0] });
    for (const side of [1, -1]) {
      add("motor" + side, 3, [side * 15.5, 14.4, -73], [side * 95, 45, -40], g => buildMotor(g, side),
        { enter: [side * 95, 30, 0], order: side === 1 ? 0 : 1, spin: [0, side * 0.5, 0] });
    }
    add("clip", 3, [0, 0, 0], [0, 115, -80], g => { const m = mesh(g, stl("clip"), M.plate); m.position.set(0, 24.8, -82); },
      { enter: [0, 70, 0], order: 2 });
    const wheels = [];
    for (const side of [1, -1]) {
      const p = add("wheel" + side, 4, [side * 55, 14.4, -84], [side * 125, 25, -60], g => {
        const rotor = new T.Group(); g.add(rotor); buildWheel(rotor); return rotor;
      }, { enter: [side * 85, 0, 0], order: side === 1 ? 0 : 1 });
      wheels.push(p.res);
    }
    const board = add("board", 5, [0, 4.8, 6], [0, 125, 25], buildBoard, { enter: [0, 110, 0], spin: [0, -0.5, 0] });
    add("sensorPlate", 6, [0, 15, 72], [0, 70, 120], stlPart("sensorPlate", M.plate), { enter: [0, 70, 0] });
    for (const side of [1, -1]) {
      add("sensor" + side, 6, [side * 16, 11.2, 72], [side * 40, -45, 150], buildSensor,
        { enter: [side * 20, -50, 0], order: side === 1 ? 1 : 2 });
    }
    const wires = add("wires", 7, [0, 0, 0], [0, 0, 0], g => {
      for (const side of [1, -1]) {
        const mx = side * 15.5, tx = side === 1 ? -18 : -4;
        [[0xd70015, 1.3], [0x1d1d1f, -1.3]].forEach(([c, d]) => {
          tube(g, c, 0.9, [[mx + d, 14, -27], [mx * 0.7 + d, 30, -26], [tx + d * 0.6, 36, -27], [tx + d * 1.5, 29, -24]]);
        });
        const sx = side * 16, px = side * 17;
        [[0xf2f2f2, -1.6], [0xd70015, 0], [0x1d1d1f, 1.6]].forEach(([c, d]) => {
          tube(g, c, 0.75, [[sx + d, 8, 64.5], [sx * 1.1 + d, 20, 58], [px * 1.25 + d, 32, 46], [px + d, 27, 30]]);
        });
      }
      tube(g, 0xd70015, 1, [[12, 14, -41], [10, 32, -34], [9.2, 29, -24]]);
      tube(g, 0x1d1d1f, 1, [[16, 14, -41], [14, 32, -34], [12.8, 29, -24]]);
    }, {});
    const leds = board.res;

    /* ---------- state ---------- */
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let mode = "hero", target = 0, shown = 0, heroT = 0, heroShown = 0;
    let active = true, raf = 0, w = 1, h = 1;
    let orbitAz = 0, orbitEl = 0, orbitAzT = 0, orbitElT = 0, zoomK = 1, zoomKT = 1;
    let play = null;      // {stage, start}
    let shift = { x: 0, y: 0 };
    const tmpV = new T.Vector3(), camPos = new T.Vector3(), look = new T.Vector3();
    const callouts = [];

    function resize() {
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    function camAt(p) {
      if (mode === "hero") return heroCam;
      const i = clamp(Math.floor(p), 0, steps.length - 1);
      const n = Math.min(i + 1, steps.length - 1);
      const k = smooth((p - i - 0.62) / 0.38);
      const a = steps[i].cam, b = steps[n].cam;
      return {
        az: lerp(a.az, b.az, k), el: lerp(a.el, b.el, k), r: lerp(a.r, b.r, k),
        t: [lerp(a.t[0], b.t[0], k), lerp(a.t[1], b.t[1], k), lerp(a.t[2], b.t[2], k)]
      };
    }

    function pose(now) {
      const p = shown;
      const stageNow = Math.floor(p);
      let local = p - stageNow;
      if (play && play.stage === stageNow) {
        const e = (now - play.start) / 1600;
        if (e >= 1) play = null; else local = Math.min(local, e * 0.62);
      }
      const hero = mode === "hero";
      robot.position.set(0, 0, 0);
      robot.rotation.set(0, hero ? -0.35 + heroShown * 1.9 : 0, 0);

      for (const part of parts) {
        const { g, stage, home, explode, enter, spin, order } = part;
        g.position.copy(home);
        g.rotation.set(0, 0, 0);
        g.scale.setScalar(1);
        g.visible = true;
        if (hero) continue;
        if (stageNow === 0) {
          // overview: exploded layout, future parts fold away near the end of the chapter
          const fold = part.stage === 1 ? 0 : smooth((local - 0.6) / 0.32);
          g.position.addScaledVector(explode, 1);
          if (part.stage === 1) g.rotation.y = spin[1];
          if (part.stage === 1) g.position.y += 0;
          g.scale.setScalar(Math.max(0.0001, 1 - fold));
          g.visible = fold < 0.999;
          if (part === wires) g.visible = false;
          continue;
        }
        if (stage > stageNow) { g.visible = false; continue; }
        if (stage === stageNow) {
          const t = smooth((local - order * 0.1) / 0.5);
          const appear = stage === 1 ? 1 : smooth((local - order * 0.1) / 0.08);
          if (part === wires) continue;
          g.position.addScaledVector(enter, 1 - t);
          g.rotation.set(spin[0] * (1 - t), spin[1] * (1 - t), spin[2] * (1 - t));
          g.scale.setScalar(Math.max(0.0001, appear));
          g.visible = appear > 0.001;
        }
      }

      // wires draw on
      const wireAmt = hero ? 1 : stageNow > 7 ? 1 : stageNow === 7 ? smooth(local / 0.6) : 0;
      wires.g.visible = wireAmt > 0.001;
      for (const m of wires.g.children) {
        const c = m.geometry.index.count;
        m.geometry.setDrawRange(0, Math.floor((c * wireAmt) / 3) * 3);
      }

      // test run
      const run = !hero && stageNow >= 8;
      track.visible = run || (!hero && stageNow === 7 && local > 0.7);
      const drive = run ? smooth(local / 0.9) : 0;
      const dist = drive * 420 - (run ? 60 : 0) * (1 - drive);
      robot.position.z = run ? dist : 0;
      robot.position.x = run ? Math.sin(drive * Math.PI * 2) * 4 : 0;
      const roll = run ? dist / 33.5 : 0;
      wheels.forEach(r => { r.rotation.x = roll + (hero ? heroShown * 6 : 0); });
      const blink = run ? 0.5 + 0.5 * Math.sin(now / 160) : 0.3;
      leds.forEach((m, i) => { m.emissiveIntensity = run ? (i === 2 ? 1.6 : blink * 2) : 0.35; });
      return { run, dist };
    }

    function render(now) {
      raf = 0;
      if (!active) return;
      const ease = reduced.matches ? 1 : 0.085;
      shown += (target - shown) * ease;
      if (Math.abs(target - shown) < 0.0005) shown = target;
      heroShown += (heroT - heroShown) * ease;
      orbitAz += (orbitAzT - orbitAz) * 0.12;
      orbitEl += (orbitElT - orbitEl) * 0.12;
      zoomK += (zoomKT - zoomK) * 0.12;

      const state = pose(now);
      const c = camAt(shown);
      const az = c.az + orbitAz + (mode === "hero" ? 0 : Math.sin(now / 5200) * 0.025);
      const el = clamp(c.el + orbitEl, -0.6, 1.45);
      const narrow = camera.aspect < 0.85 ? Math.min(2.5, 0.85 / camera.aspect + 0.5) : 1;
      const r = c.r * zoomK * narrow * (mode === "hero" ? 1 - heroShown * 0.12 : 1);
      look.set(c.t[0] * 0.01, c.t[1] * 0.01, c.t[2] * 0.01 + (state.run ? state.dist * 0.01 : 0));
      camPos.set(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r).add(look);
      camera.position.copy(camPos);
      camera.lookAt(look);
      camera.setViewOffset(w, h, -shift.x * w, -shift.y * h, w, h);
      key.position.set(look.x + 2.5, 6, look.z + 3);
      key.target.position.copy(look);
      key.target.updateMatrixWorld();
      renderer.render(scene, camera);

      // project callouts
      callouts.length = 0;
      if (mode !== "hero") {
        const i = clamp(Math.floor(shown), 0, steps.length - 1);
        const f = shown - i;
        const vis = smooth((f - 0.42) / 0.12) * (1 - smooth((f - 0.82) / 0.1));
        for (const co of steps[i].callouts) {
          tmpV.set(...co.at);
          robot.localToWorld(tmpV);
          tmpV.project(camera);
          callouts.push({ text: co.text, x: (tmpV.x * 0.5 + 0.5) * w, y: (-tmpV.y * 0.5 + 0.5) * h, o: vis });
        }
      }
      opts.onFrame && opts.onFrame(callouts);
      raf = requestAnimationFrame(render);
    }

    /* ---------- input ---------- */
    let drag = null;
    canvas.addEventListener("pointerdown", e => {
      if (!e.isPrimary) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === "touch" };
      if (!drag.touch) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", e => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.touch && Math.abs(dy) > Math.abs(dx)) { drag.x = e.clientX; drag.y = e.clientY; return; }
      orbitAzT -= dx * 0.008;
      if (!drag.touch) orbitElT = clamp(orbitElT + dy * 0.006, -0.9, 0.9);
      drag.x = e.clientX; drag.y = e.clientY;
    });
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(t, () => { drag = null; });
    canvas.addEventListener("keydown", e => {
      const k = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
      if (k) { e.preventDefault(); orbitAzT += k[0]; orbitElT = clamp(orbitElT + k[1], -0.9, 0.9); }
    });
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); opts.onLost && opts.onLost(); });

    new ResizeObserver(resize).observe(canvas);
    resize();
    raf = requestAnimationFrame(render);

    return {
      setHero(t) { mode = "hero"; heroT = t; },
      setAssembly(p) {
        if (mode !== "assembly") { mode = "assembly"; shown = p; }
        target = clamp(p, 0, steps.length - 0.001);
      },
      setActive(v) {
        active = v;
        if (v && !raf) raf = requestAnimationFrame(render);
      },
      setShift(x, y) { shift = { x, y }; },
      play() {
        const s = Math.floor(target);
        play = { stage: s, start: performance.now() };
      },
      zoom(d) { zoomKT = clamp(zoomKT * d, 0.6, 1.6); },
      reset() { orbitAzT = 0; orbitElT = 0; zoomKT = 1; },
      // Renders one settled frame immediately (used for still captures and testing).
      renderNow() {
        shown = target; heroShown = heroT; orbitAz = orbitAzT; orbitEl = orbitElT; zoomK = zoomKT;
        if (raf) cancelAnimationFrame(raf);
        raf = 0; active = true; render(performance.now());
      }
    };
  }

  window.MacbotScene = { create };
})();
