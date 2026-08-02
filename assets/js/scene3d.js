/* ===========================================================================
   scene3d.js — a small flat-shaded 3D renderer on canvas 2D.
   No WebGL, no libraries, no network: every scene below is generated
   procedurally so the page stays fully self-contained and works from file://.
   Painter's-algorithm depth sort + Lambert shading is plenty for these
   poly counts (~1-3k tris) and degrades gracefully on any device.
   =========================================================================== */
(() => {
  'use strict';

  /* ----------------------------- math ----------------------------------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const norm = v => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  /* --------------------------- primitives -------------------------------- */
  // Each primitive pushes {v:[p0,p1,p2,(p3)], c:[r,g,b], k:kind} onto faces.
  function box(F, cx, cy, cz, w, h, d, c, opts = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const y0 = cy - h / 2, y1 = cy + h / 2;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    const p = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]
    ];
    const q = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]];
    q.forEach(f => F.push({ v: f.map(i => p[i]), c, ...opts }));
  }

  // Cylinder along the X axis (the shaft axis for the rotor scene).
  function cylX(F, x0, x1, r0, r1, c, seg = 20, opts = {}) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      const A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)];
      F.push({
        v: [
          [x0, A[0] * r0, A[1] * r0], [x1, A[0] * r1, A[1] * r1],
          [x1, B[0] * r1, B[1] * r1], [x0, B[0] * r0, B[1] * r0]
        ], c, ...opts
      });
    }
  }

  // Disc perpendicular to X (compressor / turbine wheels, bearing races).
  function discX(F, x, rIn, rOut, c, seg = 24, opts = {}) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      F.push({
        v: [
          [x, Math.cos(a) * rIn, Math.sin(a) * rIn],
          [x, Math.cos(a) * rOut, Math.sin(a) * rOut],
          [x, Math.cos(b) * rOut, Math.sin(b) * rOut],
          [x, Math.cos(b) * rIn, Math.sin(b) * rIn]
        ], c, ...opts
      });
    }
  }

  // Cylinder along Y (rotor hubs, ASRS columns).
  function cylY(F, cx, y0, y1, cz, r, c, seg = 14, opts = {}) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      F.push({
        v: [
          [cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r],
          [cx + Math.cos(a) * r, y1, cz + Math.sin(a) * r],
          [cx + Math.cos(b) * r, y1, cz + Math.sin(b) * r],
          [cx + Math.cos(b) * r, y0, cz + Math.sin(b) * r]
        ], c, ...opts
      });
    }
    F.push({ v: [0, 1, 2, 3].map(i => [cx + Math.cos(i / 4 * 6.283) * r, y1, cz + Math.sin(i / 4 * 6.283) * r]), c, ...opts });
  }

  /* ============================== SCENES ================================= */
  const SCENES = {};

  /* --- 1. Twin-spool rotor: shaft, bearings, wheels, live mode shape ----- */
  SCENES.rotor = {
    label: 'Shaft · bearing · mode shape',
    modes: ['Undeflected', '1st bending mode', '2nd bending mode'],
    scale: 34,
    build(t, st) {
      const F = [];
      const STEEL = [150, 158, 172], WHEEL = [196, 160, 72];
      const BEAR = [214, 96, 60], HUB = [110, 118, 132];
      const L = 5.4, x0 = -L / 2;
      const mode = st.mode | 0;
      // Bearing stations sit at the nodal supports of the FEA model.
      const bearings = [-1.5, 1.35];
      const amp = mode === 0 ? 0 : 0.42 * Math.sin(t * 2.4);
      // Mode shape: pinned-pinned sine between the bearing supports.
      const defl = x => {
        if (!mode) return 0;
        const s = (x - bearings[0]) / (bearings[1] - bearings[0]);
        return amp * Math.sin(Math.PI * mode * s);
      };
      const bend = f => f.v.forEach(p => { p[1] += defl(p[0]); });

      // stepped shaft — 5 journal diameters, as in the NX geometry
      const steps = [
        [x0, -1.9, 0.14], [-1.9, -1.55, 0.2], [-1.55, -0.2, 0.17],
        [-0.2, 0.9, 0.22], [0.9, 1.3, 0.17], [1.3, 1.62, 0.2], [1.62, L / 2, 0.13]
      ];
      steps.forEach(([a, b, r]) => {
        const s = [];
        cylX(s, a, b, r, r, STEEL, 22);
        s.forEach(bend); F.push(...s);
      });

      // compressor wheel (fwd) and turbine wheel (aft)
      [[-1.05, 0.78, WHEEL], [1.0, 0.72, [190, 120, 70]]].forEach(([x, r, col]) => {
        const s = [];
        discX(s, x, 0.2, r, col, 26);
        discX(s, x + 0.16, 0.2, r * 0.82, col, 26);
        cylX(s, x, x + 0.16, r, r * 0.82, col, 26);
        // blades
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2 + t * (st.spin ? 2.0 : 0);
          const ca = Math.cos(a), sa = Math.sin(a);
          s.push({
            v: [
              [x, ca * r * 0.98, sa * r * 0.98],
              [x + 0.3, ca * r * 1.16, sa * r * 1.16],
              [x + 0.3, ca * r * 1.16 - sa * 0.1, sa * r * 1.16 + ca * 0.1],
              [x, ca * r * 0.98 - sa * 0.1, sa * r * 0.98 + ca * 0.1]
            ], c: col
          });
        }
        s.forEach(bend); F.push(...s);
      });

      // bearing housings — these do NOT deflect (ground reference)
      bearings.forEach(bx => {
        discX(F, bx, 0.24, 0.46, BEAR, 20);
        discX(F, bx + 0.22, 0.24, 0.46, BEAR, 20);
        cylX(F, bx, bx + 0.22, 0.46, 0.46, BEAR, 20);
        box(F, bx + 0.11, -0.72, 0, 0.5, 0.55, 0.5, HUB);
      });
      // rigid base rail
      box(F, 0, -1.02, 0, L + 0.6, 0.12, 1.0, [58, 62, 72]);
      return F;
    },
    readout(t, st) {
      const m = st.mode | 0;
      return m === 0
        ? 'Static shaft · 2 bearing stations'
        : `Mode ${m} · nodal points at bearing supports`;
    }
  };

  /* --- 2. Discrete-event machining cell (original, non-proprietary) ------ */
  SCENES.cell = {
    label: 'Discrete-event cell · live flow',
    modes: ['Run', 'Pause'],
    scale: 26,
    build(t, st) {
      const F = [];
      const FLOOR = [38, 42, 50], MACH = [70, 120, 180], MACH2 = [64, 92, 140];
      const CONV = [92, 98, 110], PART = [222, 176, 74], ROBOT = [206, 92, 62];
      // floor grid
      for (let i = -4; i < 4; i++) {
        for (let j = -3; j < 3; j++) {
          F.push({
            v: [[i, -0.5, j], [i + 1, -0.5, j], [i + 1, -0.5, j + 1], [i, -0.5, j + 1]],
            c: (i + j) % 2 ? FLOOR : [44, 49, 58]
          });
        }
      }
      // stations around a central transfer loop
      const stations = [
        [-3.0, -2.0, 'LOAD'], [-1.2, -2.0, 'CNC'], [0.6, -2.0, 'CNC'],
        [2.4, -2.0, 'WASH'], [2.4, 1.0, 'INSP'], [0.6, 1.0, 'GRIND'], [-1.2, 1.0, 'OUT']
      ];
      stations.forEach(([sx, sz], i) => {
        const busy = st.run !== false && (Math.sin(t * 1.3 + i * 1.7) > 0.1);
        box(F, sx + 0.5, -0.05, sz + 0.5, 1.05, 0.9, 1.05, busy ? MACH : MACH2);
        box(F, sx + 0.5, 0.45, sz + 0.5, 0.7, 0.12, 0.7, busy ? [120, 200, 160] : [70, 78, 92]);
      });
      // conveyor loop
      box(F, -0.3, -0.42, -0.6, 6.4, 0.1, 0.34, CONV);
      box(F, -0.3, -0.42, 0.4, 6.4, 0.1, 0.34, CONV);
      box(F, 2.9, -0.42, -0.1, 0.34, 0.1, 1.3, CONV);
      box(F, -3.5, -0.42, -0.1, 0.34, 0.1, 1.3, CONV);
      // parts circulating on the loop (the "discrete events")
      const N = 9;
      for (let i = 0; i < N; i++) {
        const u = ((t * 0.12 * (st.run === false ? 0 : 1)) + i / N) % 1;
        let px, pz;
        if (u < 0.42) { px = -3.5 + (u / 0.42) * 6.4; pz = -0.6; }
        else if (u < 0.5) { px = 2.9; pz = -0.6 + ((u - 0.42) / 0.08) * 1.0; }
        else if (u < 0.92) { px = 2.9 - ((u - 0.5) / 0.42) * 6.4; pz = 0.4; }
        else { px = -3.5; pz = 0.4 - ((u - 0.92) / 0.08) * 1.0; }
        box(F, px, -0.28, pz, 0.24, 0.18, 0.24, PART);
      }
      // transfer robot at cell centre
      const a = t * (st.run === false ? 0 : 0.9);
      cylY(F, -0.3, -0.5, 0.1, -0.1, 0.34, [58, 64, 76], 12);
      const rx = -0.3 + Math.cos(a) * 0.95, rz = -0.1 + Math.sin(a) * 0.95;
      box(F, (-0.3 + rx) / 2, 0.16, (-0.1 + rz) / 2, Math.abs(Math.cos(a)) * 1.9 + 0.12, 0.12, Math.abs(Math.sin(a)) * 1.9 + 0.12, ROBOT);
      box(F, rx, 0.02, rz, 0.3, 0.36, 0.3, ROBOT);
      return F;
    },
    readout(t, st) {
      return st.run === false ? 'Simulation paused' : '7 stations · 9 parts in flight';
    }
  };

  /* --- 3. Automated storage & retrieval system -------------------------- */
  SCENES.asrs = {
    label: 'ASRS · shuttle storage & retrieval',
    modes: ['Cycle', 'Hold'],
    scale: 24,
    build(t, st) {
      const F = [];
      const FRAME = [78, 84, 96], TOTE = [206, 168, 76], TOTE2 = [96, 140, 190];
      const COLS = 7, ROWS = 5;
      // rack uprights
      for (let c = 0; c <= COLS; c++) {
        box(F, -3.5 + c, 0.7, -1.2, 0.09, 3.2, 0.09, FRAME);
        box(F, -3.5 + c, 0.7, 1.2, 0.09, 3.2, 0.09, FRAME);
      }
      // shelves + stored totes (deterministic occupancy pattern)
      for (let r = 0; r < ROWS; r++) {
        const y = -0.7 + r * 0.72;
        box(F, 0, y, -1.2, COLS + 0.2, 0.06, 0.62, FRAME);
        box(F, 0, y, 1.2, COLS + 0.2, 0.06, 0.62, FRAME);
        for (let c = 0; c < COLS; c++) {
          const filled = ((c * 3 + r * 5) % 7) > 1;
          if (!filled) continue;
          [-1.2, 1.2].forEach((z, s) => {
            if (((c + r + s) % 5) === 0) return;
            box(F, -3.0 + c, y + 0.26, z, 0.72, 0.42, 0.5, s ? TOTE2 : TOTE);
          });
        }
      }
      // aisle shuttle: travels in X, lifts in Y, extends a fork in Z
      const cyc = st.run === false ? 0.25 : (t * 0.16) % 1;
      const tx = -3.0 + (COLS - 1) * (0.5 + 0.5 * Math.sin(cyc * Math.PI * 2));
      const ty = -0.7 + (ROWS - 1) * 0.72 * (0.5 + 0.5 * Math.sin(cyc * Math.PI * 4 + 1));
      const ext = Math.max(0, Math.sin(cyc * Math.PI * 8)) * 0.55;
      box(F, tx, -0.95, 0, 1.0, 0.2, 1.5, [54, 60, 70]);      // base
      box(F, tx, ty + 0.2, 0, 0.16, 3.0, 0.16, [64, 70, 82]); // mast
      box(F, tx, ty, 0, 0.9, 0.34, 1.2, [214, 96, 60]);        // carriage
      box(F, tx, ty + 0.24, ext * 1.6, 0.62, 0.14, 0.9, [230, 140, 90]); // fork
      if (ext > 0.35) box(F, tx, ty + 0.5, ext * 1.6, 0.7, 0.4, 0.48, TOTE);
      // floor
      for (let i = -4; i < 4; i++) {
        for (let j = -2; j < 2; j++) {
          F.push({ v: [[i, -1.08, j], [i + 1, -1.08, j], [i + 1, -1.08, j + 1], [i, -1.08, j + 1]], c: (i + j) % 2 ? [36, 40, 48] : [42, 46, 55] });
        }
      }
      return F;
    },
    readout(t, st) {
      return st.run === false ? 'Shuttle held' : `${5 * 7 * 2} slots · dual-deep rack`;
    }
  };

  /* --- 4. Fixed-wing VTOL --------------------------------------------- */
  SCENES.vtol = {
    label: 'VTOL UAS · quad + cruise',
    modes: ['Hover', 'Cruise'],
    scale: 40,
    build(t, st) {
      const F = [];
      const BODY = [214, 216, 222], WING = [176, 182, 196];
      const BOOM = [70, 76, 88], PROP = [206, 92, 62], ACC = [196, 160, 72];
      const cruise = st.mode === 1;
      const bank = cruise ? Math.sin(t * 0.7) * 0.16 : 0;
      const bob = cruise ? 0 : Math.sin(t * 1.6) * 0.06;
      const Y = y => y + bob;
      // fuselage
      cylX(F, -1.25, 0.75, 0.1, 0.2, BODY, 16);
      cylX(F, 0.75, 1.35, 0.2, 0.06, BODY, 16);
      box(F, 0.2, Y(0.16), 0, 0.55, 0.16, 0.3, ACC); // sensor pod
      // wing (swept, with dihedral via bank)
      [-1, 1].forEach(s => {
        F.push({
          v: [[0.1, Y(0.06), 0.16 * s], [0.34, Y(0.06), 0.16 * s],
          [0.1, Y(0.06) + bank * s, 1.85 * s], [-0.1, Y(0.06) + bank * s, 1.85 * s]],
          c: WING
        });
        // vertical stabiliser
        F.push({ v: [[1.0, Y(0.1), 0.1 * s], [1.34, Y(0.1), 0.06 * s], [1.3, Y(0.55), 0.06 * s], [1.02, Y(0.5), 0.1 * s]], c: WING });
      });
      // tail plane
      F.push({ v: [[1.02, Y(0.08), -0.5], [1.3, Y(0.08), -0.42], [1.3, Y(0.08), 0.42], [1.02, Y(0.08), 0.5]], c: WING });
      // lift booms + 4 rotors
      [[-0.75, -1], [-0.75, 1], [0.55, -1], [0.55, 1]].forEach(([bx, s], i) => {
        box(F, bx, Y(0.0), 0.95 * s, 0.13, 0.1, 1.5, BOOM);
        const rr = st.mode === 1 ? 0.34 : 0.55;
        const spin = t * (cruise ? 3 : 22) + i * 1.1;
        cylY(F, bx, Y(0.02), Y(0.14), 1.55 * s, 0.09, BOOM, 10);
        for (let b = 0; b < 3; b++) {
          const a = spin + (b / 3) * Math.PI * 2;
          F.push({
            v: [
              [bx + Math.cos(a) * 0.05, Y(0.16), 1.55 * s + Math.sin(a) * 0.05],
              [bx + Math.cos(a) * rr, Y(0.16), 1.55 * s + Math.sin(a) * rr],
              [bx + Math.cos(a + 0.5) * rr, Y(0.16), 1.55 * s + Math.sin(a + 0.5) * rr],
              [bx + Math.cos(a + 0.5) * 0.05, Y(0.16), 1.55 * s + Math.sin(a + 0.5) * 0.05]
            ],
            c: PROP, alpha: cruise ? 0.55 : 0.3
          });
        }
      });
      // pusher prop
      for (let b = 0; b < 3; b++) {
        const a = t * (cruise ? 26 : 4) + (b / 3) * Math.PI * 2;
        F.push({
          v: [[1.36, Y(0), 0], [1.4, Y(Math.cos(a) * 0.42), Math.sin(a) * 0.42],
          [1.4, Y(Math.cos(a + 0.4) * 0.42), Math.sin(a + 0.4) * 0.42]],
          c: PROP, alpha: 0.5
        });
      }
      return F;
    },
    readout(t, st) {
      return st.mode === 1 ? 'Cruise · pusher prop, lift rotors idle' : 'Hover · 4 lift rotors';
    }
  };

  /* ============================ RENDERER ================================= */
  function mount(canvas, name) {
    const scene = SCENES[name];
    if (!scene) return;
    const ctx = canvas.getContext('2d');
    // Default framing: three-quarter turn, looking DOWN at 45 degrees.
    // Pitch sign matters — the transform sends a vertex at +y to z2 = y*sin(pitch),
    // so a NEGATIVE pitch pulls the top of the model toward the camera (bird's eye)
    // while a positive one pushes it away (worm's eye). Scenes may override via
    // `view`, e.g. a long horizontal rotor reads better from a shallower angle.
    const V0 = Object.assign({ yaw: -0.62, pitch: -Math.PI / 4 }, scene.view || {});
    const st = { yaw: V0.yaw, pitch: V0.pitch, run: true, mode: 0, spin: true, drag: null, auto: true };
    let W = 0, H = 0, dpr = 1, t0 = performance.now();

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const LIGHT = norm([-0.45, 0.8, 0.55]);

    function frame(now) {
      const t = (now - t0) / 1000;
      if (!W || canvas.clientWidth !== W) resize();
      if (st.auto && !st.drag) st.yaw += 0.0032;

      ctx.clearRect(0, 0, W, H);
      const faces = scene.build(t, st);

      const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
      const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
      const S = scene.scale * Math.min(W / 420, H / 300) * 1.35;
      const CAM = 12;

      const proj = [];
      for (const f of faces) {
        const pts = [], zs = [];
        for (const p of f.v) {
          // yaw about Y, then pitch about X
          const x1 = p[0] * cy + p[2] * sy;
          const z1 = -p[0] * sy + p[2] * cy;
          const y2 = p[1] * cp - z1 * sp;
          const z2 = p[1] * sp + z1 * cp;
          const d = CAM + z2;
          const k = (CAM * S) / (d < 1.2 ? 1.2 : d);
          pts.push([W / 2 + x1 * k, H / 2 - y2 * k]);
          zs.push(z2);
        }
        const n = norm(cross(sub(f.v[1], f.v[0]), sub(f.v[2], f.v[0])));
        // rotate the normal the same way to light in view space
        const nx = n[0] * cy + n[2] * sy, nz1 = -n[0] * sy + n[2] * cy;
        const ny = n[1] * cp - nz1 * sp, nz = n[1] * sp + nz1 * cp;
        let lam = dot([nx, ny, nz], LIGHT);
        lam = 0.34 + 0.66 * Math.abs(lam);          // two-sided shading
        proj.push({ pts, z: zs.reduce((a, b) => a + b, 0) / zs.length, c: f.c, lam, alpha: f.alpha });
      }

      // Larger z == farther from the camera (depth = CAM + z), so draw
      // descending: far faces first, near faces painted over them.
      proj.sort((a, b) => b.z - a.z);
      for (const f of proj) {
        const [r, g, b] = f.c;
        ctx.beginPath();
        ctx.moveTo(f.pts[0][0], f.pts[0][1]);
        for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
        ctx.closePath();
        ctx.globalAlpha = f.alpha == null ? 1 : f.alpha;
        ctx.fillStyle = `rgb(${(r * f.lam) | 0},${(g * f.lam) | 0},${(b * f.lam) | 0})`;
        ctx.fill();
        ctx.globalAlpha = (f.alpha == null ? 1 : f.alpha) * 0.5;
        ctx.strokeStyle = `rgba(0,0,0,0.22)`;
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const out = canvas.parentElement.querySelector('.v3d-readout');
      if (out && scene.readout) out.textContent = scene.readout(t, st);
      requestAnimationFrame(frame);
    }

    /* orbit controls */
    const pos = e => e.touches ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
      : { x: e.clientX, y: e.clientY };
    const down = e => { st.drag = pos(e); st.auto = false; canvas.style.cursor = 'grabbing'; };
    const move = e => {
      if (!st.drag) return;
      const p = pos(e);
      st.yaw += (p.x - st.drag.x) * 0.008;
      st.pitch = Math.max(-1.15, Math.min(1.15, st.pitch + (p.y - st.drag.y) * 0.006));
      st.drag = p;
      if (e.cancelable) e.preventDefault();
    };
    const up = () => { st.drag = null; canvas.style.cursor = 'grab'; };
    canvas.addEventListener('mousedown', down);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    canvas.addEventListener('touchstart', down, { passive: true });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', up);
    canvas.style.cursor = 'grab';

    // mode buttons rendered next to the canvas
    const bar = canvas.parentElement.querySelector('.v3d-modes');
    if (bar && scene.modes) {
      scene.modes.forEach((m, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = m;
        b.className = 'v3d-btn' + (i === 0 ? ' on' : '');
        b.addEventListener('click', () => {
          bar.querySelectorAll('.v3d-btn').forEach(x => x.classList.remove('on'));
          b.classList.add('on');
          st.mode = i;
          if (name === 'cell' || name === 'asrs') st.run = i === 0;
        });
        bar.appendChild(b);
      });
      const r = document.createElement('button');
      r.type = 'button'; r.textContent = '⟳'; r.title = 'Reset view';
      r.className = 'v3d-btn v3d-reset';
      r.addEventListener('click', () => {
        st.yaw = V0.yaw; st.pitch = V0.pitch; st.auto = true;
      });
      bar.appendChild(r);
    }

    resize();
    requestAnimationFrame(frame);
  }

  function boot() {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelectorAll('canvas[data-scene]').forEach(c => {
      // only start when scrolled near — keeps idle CPU at zero
      const io = new IntersectionObserver((en) => {
        en.forEach(e => {
          if (e.isIntersecting && !c.dataset.live) {
            c.dataset.live = 1;
            mount(c, c.dataset.scene);
            io.disconnect();
          }
        });
      }, { rootMargin: '200px' });
      io.observe(c);
    });
    if (reduce) document.body.classList.add('reduce-motion');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
