// ============================================================
//  02 · The garden itself — every rock, leaf and rail is authored here
// ============================================================
const PAL = {
  stone: hex('#7f928f'), stoneLight: hex('#a2b0a5'), stoneDark: hex('#5c6f6e'),
  plaster: hex('#efe9da'), wood: hex('#8f4b33'), woodDark: hex('#4a2c22'), woodLight: hex('#b07a50'),
  roof: hex('#505e64'), roofDark: hex('#37444c'), bark: hex('#675240'), dark: hex('#1a2324'),
  lanternWarm: linC(1.0, .52, .24), waterCutCol: linC(.5, .9, .8),
};
const ROUTE_CTRL = [
  [1.26, .57], [.92, .76], [.66, 1.06], [.38, 1.32], [-.085, .78], [-.40, .35], [-.85, .02],
  [-1.42, -.24], [-1.94, -.10], [-2.00, .52], [-1.86, 1.02], [-1.54, 1.20], [-1.198, .977],
  [-.902, 1.38], [-.606, 1.783], [-.25, 1.78], [.12, 1.66], [.55, 1.43], [.98, 1.10], [1.20, .83],
];
const ROUTE_LEN = 64;

function routeSample(route, u) {
  u = ((u % 1) + 1) % 1;
  const target = (u >= 1 ? 0 : u) * route.total;
  const cum = route.cum, N = route.N;
  let lo = 0, hi = N;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= target) lo = mid; else hi = mid; }
  const i = lo % N, j = (i + 1) % N;
  const seg = cum[lo + 1] - cum[lo];
  const f = seg > 1e-9 ? clamp((target - cum[lo]) / seg, 0, 1) : 0;
  const ax = route.samples[i * 2], az = route.samples[i * 2 + 1];
  const bx = route.samples[j * 2], bz = route.samples[j * 2 + 1];
  const ip = (i - 1 + N) % N, inx = (i + 1) % N;
  let tx = route.samples[inx * 2] - route.samples[ip * 2];
  let tz = route.samples[inx * 2 + 1] - route.samples[ip * 2 + 1];
  if (i === N - 1 && f > 0.5) {
    tx = route.samples[((i + 2) % N) * 2] - route.samples[i * 2];
    tz = route.samples[((i + 2) % N) * 2 + 1] - route.samples[i * 2 + 1];
  }
  let l = Math.hypot(tx, tz); if (l < 1e-9) { tx = 1; tz = 0; l = 1; }
  return { x: lerp(ax, bx, f), z: lerp(az, bz, f), tx: tx / l, tz: tz / l };
}
function buildRoute() {
  const N = 1400;
  const samples = new Float32Array(N * 2), cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const p = catmull(ROUTE_CTRL, i / N, true);
    samples[i * 2] = p[0]; samples[i * 2 + 1] = p[1];
  }
  let len = 0;
  for (let i = 1; i <= N; i++) {
    const a = (i - 1) % N, b = i % N;
    len += Math.hypot(samples[b * 2] - samples[a * 2], samples[b * 2 + 1] - samples[a * 2 + 1]);
    cum[i] = len;
  }
  const route = { samples, cum, total: len, N };
  const nearest = (px, pz) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < N; i++) {
      const d = (samples[i * 2] - px) ** 2 + (samples[i * 2 + 1] - pz) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return cum[best] / len;
  };
  route.uM = nearest(-.085, .78);
  route.uC1 = nearest(-.902, 1.38);
  route.distSq = (x, z) => {
    let best = Infinity;
    for (let i = 0; i < N; i += 6) {
      const d = (samples[i * 2] - x) ** 2 + (samples[i * 2 + 1] - z) ** 2;
      if (d < best) best = d;
    }
    return best;
  };
  return route;
}

function groundNormal(x, z) {
  const e = .025;
  const dx = (terrainH(x + e, z) - terrainH(x - e, z)) / (2 * e);
  const dz = (terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e);
  return V3.norm([-dx, 1, -dz]);
}

function hexPrism(g, cx, y0, y1, cz, R, yaw, sides, colSide, colTop, opt) {
  const ring = [];
  for (let k = 0; k < sides; k++) {
    const a = yaw + k / sides * TAU;
    ring.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
  }
  for (let k = 0; k < sides; k++) {
    const A = ring[k], B = ring[(k + 1) % sides];
    const nA = [A[2], .18, A[3]], nB = [B[2], .18, B[3]];
    const lA = V3.norm([A[2], 0, A[3]]), lB = V3.norm([B[2], 0, B[3]]);
    g.quad([A[0], y0, A[1]], [A[0], y1, A[1]], [B[0], y1, B[1]], [B[0], y0, B[1]], colSide,
      Object.assign({}, opt, { ns: [lA, V3.norm([nA[0], .25, nA[2]]), V3.norm([nB[0], .25, nB[2]]), lB] }));
  }
  const c = g.vert([cx, y1, cz], [0, 1, 0], colTop, opt);
  const ids = ring.map((A) => g.vert([A[0], y1, A[1]], [0, 1, 0], colTop, opt));
  for (let k = 0; k < sides; k++) g.tri(c, ids[k], ids[(k + 1) % sides]);
}

// ---------------- terrain, geological cut and water-cut faces ----------------
function buildTerrain(staticMesh, basinMesh) {
  const N = 128, step = BLOCK * 2 / N;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const x0 = -BLOCK + i * step, x1 = x0 + step;
      const z0 = -BLOCK + j * step, z1 = z0 + step;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const cd = pondD(cx, cz);
      const inBasin = cd > 0.035;
      const g = inBasin ? basinMesh : staticMesh;
      const rim = inBasin && cd < 0.155;
      const opt = inBasin ? (rim ? MO(ID.GROUND) : MO(ID.SAND)) : MO(ID.GROUND);
      const col = inBasin ? (rim ? linC(.62, .77, .64) : linC(.9, .9, .88)) : linC(.85, .88, .8);
      const P = (x, z) => [x, terrainH(x, z), z];
      const p00 = P(x0, z0), p10 = P(x1, z0), p11 = P(x1, z1), p01 = P(x0, z1);
      const n00 = groundNormal(x0, z0), n10 = groundNormal(x1, z0), n11 = groundNormal(x1, z1), n01 = groundNormal(x0, z1);
      const ia = [[p00, n00, x0, z0], [p10, n10, x1, z0], [p11, n11, x1, z1], [p01, n01, x0, z1]].map(([p, n, u, v]) => g.vert(p, n, col, opt, [u, v]));
      g.tri(ia[0], ia[1], ia[2]); g.tri(ia[0], ia[2], ia[3]);
    }
  }
  // four geological section walls
  const M = 208;
  const edges = [
    { ax: (t) => [t, BLOCK], n: [0, 0, 1] },
    { ax: (t) => [t, -BLOCK], n: [0, 0, -1] },
    { ax: (t) => [-BLOCK, t], n: [-1, 0, 0] },
    { ax: (t) => [BLOCK, t], n: [1, 0, 0] },
  ];
  for (const e of edges) {
    for (let i = 0; i < M; i++) {
      const t0 = -BLOCK + 2 * BLOCK * i / M, t1 = t0 + 2 * BLOCK / M;
      const a = e.ax(t0), b = e.ax(t1);
      const ha = terrainH(a[0], a[1]) + .003, hb = terrainH(b[0], b[1]) + .003;
      const nn = e.n, opt = MO(ID.STRATA), col = [1, 1, 1];
      const v0 = staticMesh.vert([a[0], 0, a[1]], nn, col, opt, [t0, 0]);
      const v1 = staticMesh.vert([b[0], 0, b[1]], nn, col, opt, [t1, 0]);
      const v2 = staticMesh.vert([b[0], hb, b[1]], nn, col, opt, [t1, hb]);
      const v3 = staticMesh.vert([a[0], ha, a[1]], nn, col, opt, [t0, ha]);
      staticMesh.tri(v0, v1, v2); staticMesh.tri(v0, v2, v3);
    }
  }
}

function buildWaterCut(route) {
  const verts = [], idx = [];
  const M = 220;
  const addFace = (axis, sign) => {
    // axis 'z' → front face z=+B, sampled along x; axis 'x' → left face x=-B, sampled along z
    const at = (t) => axis === 'z' ? [t, BLOCK + .004] : [-BLOCK - .004, t];
    let colStart = -1;
    for (let i = 0; i <= M; i++) {
      const t = -BLOCK + 2 * BLOCK * i / M;
      const [x, z] = at(t);
      const h = terrainH(x, axis === 'z' ? BLOCK : Math.max(-BLOCK, Math.min(BLOCK, z)));
      const top = WATER_Y, bot = Math.min(h, WATER_Y) - .006;
      const vis = h < WATER_Y - .002;
      const base = verts.length / 5;
      if (!vis) { colStart = -1; continue; }
      verts.push(x, top, z, t, 1); verts.push(x, bot, z, t, 0);
      if (colStart !== -1) {
        const a = base - 2, b = base;
        idx.push(a, b, b + 1, a, b + 1, a + 1);
      }
      colStart = base;
    }
  };
  addFace('z', 1); addFace('x', -1);
  return { verts: new Float32Array(verts), indices: new Uint32Array(idx) };
}

function buildWaterSurface() {
  const N = 72, B = BLOCK;
  const v = [], ind = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) v.push(-B + 2 * B * i / N, WATER_Y, -B + 2 * B * j / N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const a = i * (N + 1) + j, b = (i + 1) * (N + 1) + j, c = (i + 1) * (N + 1) + j + 1, d = i * (N + 1) + j + 1;
    ind.push(a, b, c, a, c, d);
  }
  return { verts: new Float32Array(v), indices: new Uint32Array(ind) };
}

// ---------------- the three-arched blue-stone bridge ----------------
const BRIDGE = (() => {
  const A = [-1.72, 1.98], B = [1.55, -.42];
  const dx = B[0] - A[0], dz = B[1] - A[1];
  const L = Math.hypot(dx, dz), D = [dx / L, dz / L], Nn = [-D[1], D[0]];
  const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
  const yaw = Math.atan2(-D[1], D[0]);
  return { L, D, N: Nn, mx, mz, yaw, hw: .27, halfL: L / 2, spring: WATER_Y, rises: [.46, .82, .46], centers: [-L / 4, 0, L / 4], halfOpen: .304 };
})();
function bridgeDeckY(s) { const c = Math.cos(clamp(s, -BRIDGE.halfL, BRIDGE.halfL) / BRIDGE.L * Math.PI); return 1.36 + 1.04 * c * c; }
function bridgeArchTop(k, s) {
  const sc = BRIDGE.centers[k], u = (s - sc) / BRIDGE.halfOpen;
  if (Math.abs(u) >= 1) return null;
  return BRIDGE.spring + BRIDGE.rises[k] * Math.sqrt(Math.max(0, 1 - u * u));
}

function buildBridge(g) {
  const L = BRIDGE.L, halfL = BRIDGE.halfL, hw = BRIDGE.hw;
  const C = PAL.stone, CL = PAL.stoneLight, CD = PAL.stoneDark;
  const xf = M4.mul(M4.translate(BRIDGE.mx, 0, BRIDGE.mz), M4.rotY(BRIDGE.yaw));
  g.xf = xf;
  const baseFascia = 1.03;
  // --- spandrel fascia segments (outside piers + arches)
  const pieces = [];
  let cursor = -halfL;
  for (let k = 0; k < 3; k++) {
    const a = BRIDGE.centers[k] - BRIDGE.halfOpen, b = BRIDGE.centers[k] + BRIDGE.halfOpen;
    pieces.push({ a: cursor, b: a, arch: -1, n: 12 });
    pieces.push({ a, b, arch: k, n: 12 });
    cursor = b;
  }
  pieces.push({ a: cursor, b: halfL, arch: -1, n: 12 });
  const botAt = (s, arch) => {
    if (arch < 0) return baseFascia;
    const u = (s - BRIDGE.centers[arch]) / BRIDGE.halfOpen;
    return BRIDGE.spring + BRIDGE.rises[arch] * Math.sqrt(Math.max(0, 1 - u * u)) + .042;
  };
  for (const side of [1, -1]) {
    const z = side * hw, nn = [0, 0, side];
    for (const pc of pieces) {
      for (let i = 0; i < pc.n; i++) {
        const sa = lerp(pc.a, pc.b, i / pc.n), sb = lerp(pc.a, pc.b, (i + 1) / pc.n);
        const ta = bridgeDeckY(sa) - .07, tb = bridgeDeckY(sb) - .07;
        const ba = botAt(sa, pc.arch), bb = botAt(sb, pc.arch);
        g.quad([sa, ba, z], [sa, ta, z], [sb, tb, z], [sb, bb, z], C, Object.assign(MO(ID.STONE), {
          ns: [nn, nn, nn, nn], uvs: [[sa / .62, 0], [sa / .62, (ta - ba) / .3], [sb / .62, (tb - bb) / .3], [sb / .62, 0]],
        }));
      }
    }
  }
  // --- deck slab
  const NS = 64;
  for (let i = 0; i < NS; i++) {
    const sa = lerp(-halfL, halfL, i / NS), sb = lerp(-halfL, halfL, (i + 1) / NS);
    const ya = bridgeDeckY(sa), yb = bridgeDeckY(sb);
    const na = groundNormal(0, 0); // placeholder (replaced below)
    const slope = -((bridgeDeckY(sa + .01) - bridgeDeckY(sa - .01)) / .02);
    const nTop = V3.norm([-slope, 1, 0]);
    g.quad([sa, ya, -hw], [sa, ya, hw], [sb, yb, hw], [sb, yb, -hw], CL, Object.assign(MO(ID.DECK), {
      ns: [nTop, nTop, nTop, nTop], uvs: [[sa / .33, 0], [sa / .33, 1], [sb / .33, 1], [sb / .33, 0]],
    }));
    for (const side of [1, -1]) {
      const z = side * hw, nn = [0, 0, side];
      g.quad([sa, ya - .07, z], [sa, ya, z], [sb, yb, z], [sb, yb - .07, z], CL, Object.assign(MO(ID.STONE), { ns: [nn, nn, nn, nn] }));
    }
    const nDown = V3.norm([slope, -1, 0]);
    g.quad([sa, ya - .085, -hw], [sa, ya - .085, hw], [sb, yb - .085, hw], [sb, yb - .085, -hw], CD, Object.assign(MO(ID.STONE), { ns: [nDown, nDown, nDown, nDown] }));
  }
  // --- barrel vaults + carved voussoir rings
  for (let k = 0; k < 3; k++) {
    const sc = BRIDGE.centers[k], hO = BRIDGE.halfOpen, rise = BRIDGE.rises[k];
    const NT = 16, NZ = 4, zSpan = hw;
    for (let i = 0; i < NT; i++) {
      const t0 = Math.PI * i / NT, t1 = Math.PI * (i + 1) / NT;
      const s0 = sc + hO * Math.cos(t0), s1 = sc + hO * Math.cos(t1);
      const y0 = BRIDGE.spring + rise * Math.sin(t0), y1 = BRIDGE.spring + rise * Math.sin(t1);
      const n0 = V3.norm([-Math.cos(t0) / hO, -Math.sin(t0) / rise, 0]);
      const n1 = V3.norm([-Math.cos(t1) / hO, -Math.sin(t1) / rise, 0]);
      for (let j = 0; j < NZ; j++) {
        const za = lerp(-zSpan, zSpan, j / NZ), zb = lerp(-zSpan, zSpan, (j + 1) / NZ);
        g.quad([s0, y0, za], [s0, y0, zb], [s1, y1, zb], [s1, y1, za], CD, Object.assign(MO(ID.STONE, { ao: .8 }), {
          ns: [n0, n0, n1, n1], uvs: [[i / NT * 4, j / NZ], [i / NT * 4, (j + 1) / NZ], [(i + 1) / NT * 4, (j + 1) / NZ], [(i + 1) / NT * 4, j / NZ]],
        }));
      }
    }
    // arch ring strips on both faces
    const outS = hO + .05, outR = rise + .05, NV = 26;
    for (const side of [1, -1]) {
      const z = side * (hw + .028), nn = [0, 0, side];
      for (let i = 0; i < NV; i++) {
        const t0 = Math.PI * i / NV, t1 = Math.PI * (i + 1) / NV;
        const inner0 = [sc + hO * Math.cos(t0), BRIDGE.spring + rise * Math.sin(t0) + .042, z];
        const inner1 = [sc + hO * Math.cos(t1), BRIDGE.spring + rise * Math.sin(t1) + .042, z];
        const outer0 = [sc + outS * Math.cos(t0), BRIDGE.spring + outR * Math.sin(t0), z];
        const outer1 = [sc + outS * Math.cos(t1), BRIDGE.spring + outR * Math.sin(t1), z];
        const isKey = i === Math.floor(NV / 2) || i === Math.floor(NV / 2) - 1 || i === Math.floor(NV / 2) + 1;
        const stoneCol = isKey ? mixC(CL, CD, .22) : (i % 2 ? CL : mixC(C, CL, .5));
        g.quad(outer0, outer1, inner1, inner0, stoneCol, Object.assign(MO(ID.STONE), {
          ns: [nn, nn, nn, nn], uvs: [[i / 13, 1], [(i + 1) / 13, 1], [(i + 1) / 13, 0], [i / 13, 0]],
        }));
      }
      // jamb quoins down into water
      for (const sdir of [-1, 1]) {
        const xin = sc + sdir * hO, xout = sc + sdir * outS;
        g.quad([Math.min(xin, xout), baseFascia, z], [Math.max(xin, xout), baseFascia, z], [Math.max(xin, xout), BRIDGE.spring + .002, z], [Math.min(xin, xout), BRIDGE.spring + .002, z], mixC(C, CL, .2), Object.assign(MO(ID.STONE), { ns: [nn, nn, nn, nn] }));
      }
    }
    // keystone
    const ky = BRIDGE.spring + rise + .025;
    g.box([sc, ky + .025, 0], [.085, .085, hw * 2 + .10], CL, MO(ID.STONE));
    g.box([sc, ky + .035, hw + .036], [.105, .06, .03], mixC(CL, CD, .25), MO(ID.STONE));
    g.box([sc, ky + .035, -hw - .036], [.105, .06, .03], mixC(CL, CD, .25), MO(ID.STONE));
  }
  // pier cutwaters / buttresses near waterline
  for (const s of [-BRIDGE.centers[2] - BRIDGE.halfOpen - .145, BRIDGE.centers[2] + BRIDGE.halfOpen + .145]) {
    for (const side of [1, -1]) g.box([s, 1.12, side * (hw + .055)], [.20, .36, .11], CD, MO(ID.STONE));
  }
  // --- balustrades
  const postS = [];
  for (let s = -halfL + .09; s <= halfL - .05; s += .305) postS.push(s);
  postS.push(halfL - .09);
  for (const side of [1, -1]) {
    const z = side * (hw - .035);
    for (const s of postS) {
      const y = bridgeDeckY(s), big = Math.abs(Math.abs(s) - halfL) < .2;
      const w = big ? .066 : .042, h = big ? .36 : .275;
      g.box([s, y + h / 2, z], [w, h, w], CL, MO(ID.STONE));
      g.cyl([s, y + h, z], [s, y + h + .035, z], w * .62, .008, 8, CL, MO(ID.STONE, { caps: true }));
      if (big) g.ellipsoid([s, y + h + .06, z], [.042, .046, .042], CL, MO(ID.STONE), 5, 8);
    }
    const addRail = (h, thick, col) => {
      const pts = [];
      for (let i = 0; i <= 28; i++) { const s = lerp(-halfL + .08, halfL - .08, i / 28); pts.push([s, bridgeDeckY(s) + h, z]); }
      g.beam(pts, .055, thick, col, MO(ID.STONE, { caps: true }));
    };
    addRail(.255, .048, CL);
    addRail(.12, .036, mixC(C, CL, .35));
  }
  // --- end landings
  for (const s of [-halfL - .11, halfL + .11]) g.box([s, 1.312, 0], [.28, .11, hw * 2 + .10], CL, MO(ID.STONE));
  g.xf = null;
}

// ---------------- whitewashed wall, moon gate, tiled coping ----------------
function buildWall(g, len, opt) {
  // local X runs along wall, Z through its thickness, origin at wall start centre / ground
  const T = opt.thick ?? .15, yb = 1.31, yBase = 1.505, yTop = opt.topY ?? 2.42;
  const hole = opt.hole || null;
  const colP = PAL.plaster;
  // stone footing
  g.box([len / 2, (yb + yBase) / 2, 0], [len + .025, yBase - yb, T + .05], PAL.stoneDark, MO(ID.STONE));
  g.box([len / 2, yBase + .018, 0], [len + .045, .04, T + .085], PAL.stoneLight, MO(ID.STONE));
  // x samples for wall faces
  const xs = [];
  const addRange = (a, b, n, pushEnds = true) => { for (let i = pushEnds ? 0 : 1; i <= n; i++) xs.push(lerp(a, b, i / n)); };
  if (hole) {
    addRange(0, hole.x - hole.r, 10);
    addRange(hole.x - hole.r, hole.x + hole.r, 36, false);
    addRange(hole.x + hole.r, len, 10, false);
  } else addRange(0, len, 28);
  const unique = [];
  for (const x of xs.sort((a, b) => a - b)) { if (!unique.length || Math.abs(x - unique[unique.length - 1]) > 1e-4) unique.push(x); }
  const ybw = yBase + .038;
  const holeLow = (x) => hole ? hole.y - Math.sqrt(Math.max(0, hole.r * hole.r - (x - hole.x) ** 2)) : null;
  const holeHigh = (x) => hole ? hole.y + Math.sqrt(Math.max(0, hole.r * hole.r - (x - hole.x) ** 2)) : null;
  const wallFace = (side, x0, x1, low0, low1, high0, high1) => {
    // high0/high1 are bottom (lower edge), low are upper edge naming swapped intentionally avoided: use y0a (bottom) etc.
  };
  for (let i = 0; i < unique.length - 1; i++) {
    const x0 = unique[i], x1 = unique[i + 1];
    const inHole = hole && x1 > hole.x - hole.r + 1e-5 && x0 < hole.x + hole.r - 1e-5;
    for (const side of [1, -1]) {
      const z = side * T / 2, nn = [0, 0, side];
      if (!inHole) {
        g.quad([x0, ybw, z], [x1, ybw, z], [x1, yTop, z], [x0, yTop, z], colP, Object.assign(MO(ID.PLASTER), { ns: [nn, nn, nn, nn], uvs: [[x0, ybw], [x1, ybw], [x1, yTop], [x0, yTop]] }));
      } else {
        const l0 = Math.min(holeLow(x0), holeLow(x1) + .002), l1 = holeLow(x1);
        const h0 = holeHigh(x0), h1 = holeHigh(x1);
        const lo0 = Math.max(ybw, l0 - .0015), lo1 = Math.max(ybw, l1 - .0015);
        const hi0 = Math.min(yTop, h0 + .0015), hi1 = Math.min(yTop, h1 + .0015);
        if (lo0 > ybw + .004 || lo1 > ybw + .004) {
          g.quad([x0, ybw, z], [x1, ybw, z], [x1, lo1, z], [x0, lo0, z], colP, Object.assign(MO(ID.PLASTER), { ns: [nn, nn, nn, nn], uvs: [[x0, ybw], [x1, ybw], [x1, lo1], [x0, lo0]] }));
        }
        if (hi0 < yTop - .004 || hi1 < yTop - .004) {
          g.quad([x0, hi0, z], [x1, hi1, z], [x1, yTop, z], [x0, yTop, z], colP, Object.assign(MO(ID.PLASTER), { ns: [nn, nn, nn, nn], uvs: [[x0, hi0], [x1, hi1], [x1, yTop], [x0, yTop]] }));
        }
      }
    }
  }
  // end faces
  for (const x of [0, len]) {
    const s = x === 0 ? -1 : 1, nn = [s, 0, 0];
    g.quad([x, ybw, -T / 2], [x, ybw, T / 2], [x, yTop, T / 2], [x, yTop, -T / 2], colP, Object.assign(MO(ID.PLASTER), { ns: [nn, nn, nn, nn] }));
  }
  if (hole) {
    // circular reveal
    const NR = 56;
    for (let i = 0; i < NR; i++) {
      const a0 = TAU * i / NR, a1 = TAU * (i + 1) / NR;
      const p = (a, z) => [hole.x + (hole.r + .001) * Math.cos(a), hole.y + (hole.r + .001) * Math.sin(a), z];
      const n0 = [-Math.cos(a0), -Math.sin(a0), 0], n1 = [-Math.cos(a1), -Math.sin(a1), 0];
      g.quad(p(a0, -T / 2), p(a0, T / 2), p(a1, T / 2), p(a1, -T / 2), mixC(colP, PAL.stoneLight, .22), Object.assign(MO(ID.PLASTER), {
        ns: [n0, n0, n1, n1],
      }));
    }
    // carved stone surround on both faces
    for (const side of [1, -1]) {
      const z = side * (T / 2 + .014);
      const pts = [], R = hole.r + .03, NR = 64;
      for (let i = 0; i < NR; i++) { const a = TAU * i / NR; pts.push([hole.x + R * Math.cos(a), hole.y + R * Math.sin(a), z + .02 * Math.sin(a * 2)]); }
      g.tube(pts, .041, 8, PAL.stoneLight, Object.assign(MO(ID.STONE), { closed: true, caps: false }));
      g.tube(pts.map((p) => [p[0], p[1], side * (T / 2 + .006)]), .022, 6, PAL.stoneDark, Object.assign(MO(ID.STONE), { closed: true, caps: false }));
    }
  }
  // top cap beam
  g.box([len / 2, yTop + .008, 0], [len + .02, .045, T + .035], PAL.stoneDark, MO(ID.STONE));
  // tiled coping: two sloped strips, ridge tube, eave tips
  const over = .105, rise = .135, NX = 44;
  for (const side of [1, -1]) {
    const eZ = side * (T / 2 + over), rZ = 0;
    const slopeN = side > 0 ? V3.norm([0, over, rise]) : V3.norm([0, over, -rise]);
    for (let i = 0; i < NX; i++) {
      const xa = len * i / NX, xb = len * (i + 1) / NX;
      // three rows across the slope for a gentle concave curve
      const rows = [0, .45, 1];
      for (let r = 0; r < rows.length - 1; r++) {
        const fa = rows[r], fb = rows[r + 1];
        const pt = (x, f) => { const z = lerp(rZ, eZ, f); const y = yTop + .04 + rise * (1 - f) - .022 * Math.sin(f * Math.PI) * (side > 0 ? 1 : 1); return [x, y, z]; };
        const a = pt(xa, fa), b = pt(xb, fa), c = pt(xb, fb), d = pt(xa, fb);
        const va = fa * 2.6, vb = fb * 2.6;
        g.quad(a, b, c, d, PAL.roof, Object.assign(MO(ID.ROOF), {
          ns: [slopeN, slopeN, slopeN, slopeN], uvs: [[xa / .115, va], [xb / .115, va], [xb / .115, vb], [xa / .115, vb]],
        }));
      }
    }
    // eave edge board
    g.beam([[0, yTop + .028, eZ], [len, yTop + .028, eZ]], .028, .035, PAL.roofDark, MO(ID.ROOF, { caps: true }));
    // round end tiles
    for (let x = .04; x < len - .02; x += .115) {
      g.cyl([x, yTop + .022, eZ + side * .006], [x, yTop + .022, eZ + side * .028], .021, .021, 8, PAL.roofDark, MO(ID.ROOF));
    }
  }
  const ridgePts = [];
  for (let i = 0; i <= 16; i++) ridgePts.push([len * i / 16, yTop + .047 + .04, 0]);
  g.beam(ridgePts, .07, .065, PAL.roofDark, MO(ID.ROOF));
  g.tube(ridgePts.map((p) => [p[0], p[1] + .04, 0]), .038, 8, PAL.roofDark, MO(ID.ROOF, { caps: true }));
  // upturned ridge ends
  for (const s of [-1, 1]) {
    const x = s < 0 ? 0 : len;
    const pts = [[x, yTop + .07, 0], [x + s * .05, yTop + .12, 0], [x + s * .11, yTop + .165, 0], [x + s * .16, yTop + .175, 0]];
    g.tube(pts, (i) => [.04, .032, .022, .008][i], 8, PAL.roofDark, MO(ID.ROOF, { caps: true }));
  }
}

// ---------------- gravel paths and timber jetty ----------------
function buildRibbon(g, ctrl, width, opt) {
  const NS = 54;
  const centers = [];
  let cum = 0;
  for (let i = 0; i <= NS; i++) {
    const p = catmull(ctrl, i / NS, false);
    const x = clamp(p[0], -BLOCK + .06, BLOCK - .06), z = clamp(p[1], -BLOCK + .06, BLOCK - .06);
    if (i > 0) cum += Math.hypot(x - centers[i - 1].x, z - centers[i - 1].z);
    centers.push({ x, z, cum, t: i / NS });
  }
  const edge = centers.map((c, i) => {
    const p0 = centers[Math.max(0, i - 1)], p1 = centers[Math.min(NS, i + 1)];
    let tx = p1.x - p0.x, tz = p1.z - p0.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return { tx, tz, nx: -tz, nz: tx, w: width * .5 };
  });
  const col = opt.col, mat = opt.mat;
  for (let i = 0; i < NS; i++) {
    const a = centers[i], b = centers[i + 1], ea = edge[i], eb = edge[i + 1];
    const p = (c, e, side) => {
      const x = c.x + e.nx * e.w * side, z = c.z + e.nz * e.w * side;
      return { x, z, y: terrainH(x, z) + .024 };
    };
    const la = p(a, ea, -1), ra = p(a, ea, 1), lb = p(b, eb, -1), rb = p(b, eb, 1);
    const ny = opt.normalUp ? 1 : .95;
    g.quad([la.x, la.y, la.z], [ra.x, ra.y, ra.z], [rb.x, rb.y, rb.z], [lb.x, lb.y, lb.z], col,
      Object.assign({}, mat, { ns: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]], uvs: [[0, a.cum / .05], [1, a.cum / .05], [1, b.cum / .05], [0, b.cum / .05]] }));
  }
}

function buildJetty(g) {
  const A = [1.875, .86], B = [1.50, .905];
  const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const side = [-dz / len, dx / len];
  const N = 6;
  for (let i = 0; i < N; i++) {
    const t = (i + .5) / N;
    const x = lerp(A[0], B[0], t) + rnd(-.006, .006), z = lerp(A[1], B[1], t) + rnd(-.004, .004);
    const boardLen = len / N + rnd(-.01, .012), bw = .075;
    const xf = M4.mul(M4.translate(x, 1.345 + rnd(-.004, .004), z), M4.mul(M4.rotY(yaw + rnd(-.018, .018)), M4.mul(M4.rotZ(rnd(-.018, .018)), M4.rotX(rnd(-.02, .02)))));
    g.xf = xf;
    g.box([0, 0, (i % 2 ? .012 : -.012)], [len / N - .012, .028, .33 + rnd(-.015, .012)], i % 2 ? PAL.woodLight : mixC(PAL.woodLight, PAL.wood, .35), MO(ID.WOOD));
  }
  g.xf = null;
  for (const s of [-1, 1]) {
    const px = B[0] + s * side[0] * .145, pz = B[1] + s * side[1] * .145;
    g.cyl([px, .96, pz], [px + rnd(-.01, .01), 1.46, pz + rnd(-.01, .01)], .032, .03, 8, PAL.woodDark, MO(ID.WOOD));
    g.cyl([px, 1.455, pz], [px, 1.485, pz], .043, .038, 8, PAL.woodLight, MO(ID.WOOD));
    const sx = A[0] + s * side[0] * .12, sz = A[1] + s * side[1] * .12;
    g.cyl([sx, 1.18, sz], [sx, 1.37, sz], .03, .028, 8, PAL.woodDark, MO(ID.WOOD));
  }
}

// ---------------- six-sided thatched-roof pavilion (攒尖顶) ----------------
function addLight(list, pos, color, base, priority) { list.push({ pos, color, base, priority }); }

function buildPavilion(g, lights) {
  const cx = 1.42, cz = -1.30;
  const floorY = 1.42, eaveY = 2.355, topY = 3.23, R = .84, yaw = Math.PI / 3;
  // platform: two stepped hexagonal prisms
  hexPrism(g, cx, 1.30, 1.365, cz, .735, yaw, 6, PAL.stoneDark, PAL.stone, MO(ID.STONE));
  hexPrism(g, cx, 1.365, floorY, cz, .67, yaw, 6, PAL.stone, PAL.stoneLight, MO(ID.STONE));
  // step in front (+z)
  g.box([cx, 1.398, cz + .69], [.34, .046, .16], PAL.stoneLight, MO(ID.STONE));
  g.box([cx, 1.378, cz + .835], [.42, .046, .15], mixC(PAL.stoneLight, PAL.stone, .4), MO(ID.STONE));
  // threshold stones between step and floor
  g.box([cx, 1.414, cz + .63], [.30, .02, .08], PAL.stoneLight, MO(ID.STONE));
  // stone table + two drums
  g.cyl([cx - .10, floorY, cz + .02], [cx - .10, floorY + .065, cz + .02], .055, .045, 10, PAL.stoneDark, MO(ID.STONE));
  g.cyl([cx - .10, floorY + .065, cz + .02], [cx - .10, floorY + .26, cz + .02], .18, .165, 16, PAL.stoneLight, MO(ID.STONE));
  g.cyl([cx - .10, floorY + .26, cz + .02], [cx - .10, floorY + .295, cz + .02], .165, .16, 16, PAL.stoneLight, MO(ID.STONE));
  for (const [dx, dz] of [[.18, .14], [-.16, .24]]) {
    g.cyl([cx + dx, floorY, cz + dz], [cx + dx, floorY + .12, cz + dz], .09, .075, 10, PAL.stone, MO(ID.STONE));
    g.cyl([cx + dx, floorY + .12, cz + dz], [cx + dx, floorY + .17, cz + dz], .075, .085, 10, PAL.stoneLight, MO(ID.STONE));
  }
  // columns
  const colR = .50;
  const colTop = floorY + .86;
  const cols = [];
  for (let k = 0; k < 6; k++) {
    const a = yaw + k * Math.PI / 3;
    const x = cx + Math.cos(a) * colR, z = cz + Math.sin(a) * colR;
    cols.push([x, z, a]);
    g.cyl([x, floorY, z], [x, floorY + .055, z], .070, .062, 12, PAL.stoneLight, MO(ID.STONE));
    g.cyl([x, floorY + .055, z], [x, floorY + .085, z], .050, .053, 12, PAL.stoneDark, MO(ID.STONE));
    const c = mixC(PAL.wood, PAL.woodDark, rnd(.05, .28));
    g.cyl([x, floorY + .085, z], [x, colTop, z], .043, .037, 12, c, MO(ID.WOOD, { caps: true }));
    // stone-green base collar & bracket
    g.cyl([x, colTop, z], [x, colTop + .035, z], .048, .07, 8, PAL.woodDark, MO(ID.WOOD));
    g.box([x, colTop - .035, z], [.09, .075, .09], mixC(PAL.woodDark, PAL.wood, .35), MO(ID.WOOD));
  }
  // ring tie beams, two tiers
  for (const tier of [0, 1]) {
    const yy = colTop - .035 - tier * .105;
    const rr = colR + (tier ? .025 : .0);
    for (let k = 0; k < 6; k++) {
      const a0 = yaw + k * Math.PI / 3, a1 = yaw + (k + 1) * Math.PI / 3;
      const p0 = [cx + Math.cos(a0) * rr, yy, cz + Math.sin(a0) * rr];
      const p1 = [cx + Math.cos(a1) * rr, yy, cz + Math.sin(a1) * rr];
      g.beam([p0, p1], tier ? .05 : .06, tier ? .045 : .065, tier ? PAL.wood : mixC(PAL.wood, PAL.woodDark, .3), MO(ID.WOOD));
    }
  }
  // small brackets radiating from columns to eave
  for (let k = 0; k < 6; k++) {
    const a = yaw + k * Math.PI / 3;
    const d = [Math.cos(a), 0, Math.sin(a)];
    const p0 = [cx + d[0] * colR, colTop + .01, cz + d[2] * colR];
    const p1 = [cx + d[0] * (colR + .12), colTop + .085, cz + d[2] * (colR + .12)];
    const p2 = [cx + d[0] * (colR + .24), colTop + .10, cz + d[2] * (colR + .24)];
    g.beam([p0, p1, p2], .045, .055, PAL.woodDark, MO(ID.WOOD));
  }
  // roof surface function
  const lift = .135;
  const roofPoint = (th, r, off = 0) => {
    const fr = r / R;
    const c = Math.pow(Math.abs(Math.cos(3 * th)), 6);
    const y = eaveY + (topY - eaveY) * (1 - Math.pow(fr, 1.38)) + lift * c * Math.pow(fr, 2.8) + off;
    const rr = r + off * .25;
    return [cx + Math.cos(th) * rr, y, cz + Math.sin(th) * rr];
  };
  const roofNormal = (th, r) => {
    const rr = clamp(r, .015, R);
    const eT = .02, eR = .012;
    const ptr = V3.sub(roofPoint(th + eT, rr), roofPoint(th - eT, rr));
    const prd = V3.sub(roofPoint(th, Math.min(R, rr + eR)), roofPoint(th, Math.max(.008, rr - eR)));
    const n = V3.norm(V3.cross(ptr, prd));
    return n[1] < 0 ? V3.scale(n, -1) : n;
  };
  const NA = 96, NRING = 18, Nribs = 48;
  const nrm = [];
  for (let j = 0; j <= NA; j++) { nrm.push([]); for (let i = 0; i <= NRING; i++) nrm[j].push(roofNormal(yaw + TAU * j / NA, R * i / NRING)); }
  for (let j = 0; j < NA; j++) {
    const th0 = yaw + TAU * j / NA, th1 = yaw + TAU * (j + 1) / NA;
    for (let i = 0; i < NRING; i++) {
      const r0 = R * i / NRING, r1 = R * (i + 1) / NRING;
      const p00 = roofPoint(th0, r0), p10 = roofPoint(th0, r1), p11 = roofPoint(th1, r1), p01 = roofPoint(th1, r0);
      const n00 = nrm[j][i], n10 = nrm[j][i + 1], n11 = nrm[j + 1][i + 1], n01 = nrm[j + 1][i];
      const uv00 = [r0 / R * 7, j / NA * Nribs], uv10 = [r1 / R * 7, j / NA * Nribs], uv11 = [r1 / R * 7, (j + 1) / NA * Nribs], uv01 = [r0 / R * 7, (j + 1) / NA * Nribs];
      g.quad(p00, p10, p11, p01, PAL.roof, MO(ID.ROOF, { uvs: [uv00, uv10, uv11, uv01], ns: [n00, n10, n11, n01] }));
      // underside timber boards
      const q00 = roofPoint(th0, r0, -.035), q10 = roofPoint(th0, r1, -.035), q11 = roofPoint(th1, r1, -.035), q01 = roofPoint(th1, r0, -.035);
      g.quad(q00, q01, q11, q10, mixC(PAL.woodDark, PAL.wood, .32), MO(ID.WOOD, { r: .6, ns: [V3.scale(n00, -1), V3.scale(n01, -1), V3.scale(n11, -1), V3.scale(n10, -1)] }));
    }
  }
  // roof ribs following the tile crests
  for (let j = 0; j < Nribs; j++) {
    const th = yaw + TAU * (j + .0) / Nribs;
    if (j % 2 === 0) {
      const pts = [];
      for (let i = 1; i <= 10; i++) {
        const r = R * i / 10;
        const p = roofPoint(th, r, 0); p[1] += .014; pts.push(p);
      }
      g.tube(pts, (i) => lerp(.011, .019, i / 10), 6, PAL.roofDark, MO(ID.ROOF, { caps: true }));
    }
  }
  // six hip ridges + upturned tips
  for (let k = 0; k < 6; k++) {
    const th = yaw + k * Math.PI / 3;
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const r = R * .04 + R * .96 * i / 14;
      const p = roofPoint(th, r, .012); p[1] += .018; pts.push(p);
    }
    g.tube(pts, (i) => lerp(.044, .028, i / 14), 8, PAL.roofDark, MO(ID.ROOF, { caps: true }));
    // upturned tip horn
    const c0 = roofPoint(th, R, .012); c0[1] += .025;
    const dx = Math.cos(th), dz = Math.sin(th);
    const horn = [c0, [c0[0] + dx * .055, c0[1] + .035, c0[2] + dz * .055], [c0[0] + dx * .115, c0[1] + .085, c0[2] + dz * .115], [c0[0] + dx * .15, c0[1] + .125, c0[2] + dz * .15]];
    g.tube(horn, (i) => [.033, .027, .017, .005][i], 8, PAL.roofDark, MO(ID.ROOF, { caps: true }));
    const drip = [c0[0] + dx * .012, c0[1] - .015, c0[2] + dz * .012];
    g.ellipsoid(drip, [.036, .052, .036], PAL.roofDark, MO(ID.ROOF), 5, 8);
  }
  // eave fascia ring
  const eavePts = [];
  for (let i = 0; i < 120; i++) { const th = yaw + TAU * i / 120; const p = roofPoint(th, R, -.012); p[1] -= .018; eavePts.push(p); }
  g.tube(eavePts, .024, 6, PAL.woodDark, Object.assign(MO(ID.WOOD), { closed: true, caps: false }));
  // finial: celadon gourd on a stone dish
  g.cyl([cx, topY - .03, cz], [cx, topY + .035, cz], .11, .075, 16, PAL.stoneDark, MO(ID.STONE));
  g.ellipsoid([cx, topY + .118, cz], [.088, .102, .088], linC(.5, .8, .7), MO(ID.JADE, { e: 0, r: .16 }), 9, 16);
  g.cyl([cx, topY + .20, cz], [cx, topY + .235, cz], .035, .045, 12, linC(.5, .8, .7), MO(ID.JADE, { r: .16 }));
  g.ellipsoid([cx, topY + .275, cz], [.047, .052, .047], linC(.5, .8, .7), MO(ID.JADE, { r: .16 }), 7, 12);
  g.cyl([cx, topY + .32, cz], [cx, topY + .42, cz], .022, .003, 8, PAL.woodDark, MO(ID.WOOD));
  // hanging lantern under the apex
  const ly = 2.54;
  g.cyl([cx, ly + .09, cz], [cx, 3.08, cz], .007, .007, 5, PAL.dark, MO(ID.DARK));
  g.cyl([cx, ly + .10, cz], [cx, ly + .155, cz], .042, .058, 10, PAL.woodDark, MO(ID.WOOD));
  g.cyl([cx, ly - .155, cz], [cx, ly - .10, cz], .058, .042, 10, PAL.woodDark, MO(ID.WOOD));
  g.ellipsoid([cx, ly, cz], [.088, .115, .088], PAL.lanternWarm, MO(ID.LANTERN, { e: 1.25 }), 10, 16);
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3;
    // dark ribs over the paper globe
    const pts = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([cx + Math.cos(a) * (.090 * Math.sin(t * Math.PI)), lerp(ly - .112, ly + .112, t), cz + Math.sin(a) * (.090 * Math.sin(t * Math.PI))]); }
    g.tube(pts, .0055, 5, PAL.woodDark, MO(ID.WOOD, { caps: false }));
  }
  g.tube([[cx, ly - .155, cz], [cx, ly - .20, cz], [cx + .012, ly - .27, cz + .008], [cx - .008, ly - .33, cz]], (i) => [.014, .018, .012, .004][i], 6, hex('#a9402c'), MO(ID.WOOD));
  addLight(lights, [cx, ly, cz], [1.0, .56, .26], 1.25, 100);
}

// ---------------- Taihu scholar rocks ----------------
function buildTaihuRock(g, cx, cz, height, seed) {
  const gy = terrainH(cx, cz) - .035;
  const saved = RNG; RNG = mulberry32(seed * 7919 + 13);
  const r = (a, b) => rnd(a, b);
  const s = height / .8;
  g.xf = M4.mul(M4.translate(cx, gy, cz), M4.mul(M4.rotY(r(0, TAU)), M4.scale(s, s, s)));
  const deform = (p, ux, uy, uz) => [
    p[0] + Math.sin(p[1] * 19 + seed) * .035 + Math.sin(p[2] * 27 + seed * 2) * .022,
    p[1] + Math.sin(p[0] * 21 + p[2] * 17 + seed) * .02,
    p[2] + Math.cos(p[1] * 23 + seed * 1.4) * .03 + Math.sin(p[0] * 31) * .018,
  ];
  const mat = MO(ID.ROCK, { r: .82 });
  const blobs = [
    [[-.04, .16, .02], [.27, .21, .23]],
    [[-.10, .36, -.02], [.21, .25, .19]],
    [[.07, .57, .02], [.165, .205, .15]],
    [[.11, .72, 0], [.105, .12, .10]],
    [[.19, .22, .10], [.13, .16, .14]],
    [[-.21, .21, -.06], [.12, .15, .13]],
    [[.03, .30, -.13], [.15, .20, .12]],
  ];
  for (const [c, rr] of blobs) g.ellipsoid(c, rr, [1, 1, 1], mat, 8, 12, deform);
  // pierced, interconnected loops give the water-worn "shou" silhouette
  for (let li = 0; li < 3; li++) {
    const Rl = r(.115, .175) * (1 - li * .12);
    const xo = r(-.10, .11), yo = r(.30, .52), zo = r(-.07, .06);
    const tilt = r(-.9, .9), roll = r(-.55, .55);
    const pts = [];
    const NL = 26;
    for (let i = 0; i < NL; i++) {
      const a = TAU * i / NL;
      let x = Math.cos(a) * Rl, y = Math.sin(a) * Rl * 1.22, z = .035 * Math.sin(a * 2 + li * 2.1 + seed);
      const y2 = y * Math.cos(tilt) - z * Math.sin(tilt), z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
      const x3 = x * Math.cos(roll) - y2 * Math.sin(roll), y3 = x * Math.sin(roll) + y2 * Math.cos(roll);
      pts.push([xo + x3, yo + y3, zo + z2]);
    }
    g.tube(pts, r(.052, .075), 8, [1, 1, 1], Object.assign({}, mat, { closed: true, caps: false }));
  }
  g.xf = null;
  RNG = saved;
}

// ---------------- stone garden lanterns ----------------
function buildStoneLantern(g, x, z, scale, rot, lights, idx) {
  const gy = terrainH(x, z) - .012;
  const xf = M4.mul(M4.translate(x, gy, z), M4.mul(M4.rotY(rot), M4.scale(scale, scale, scale)));
  const prev = g.xf; g.xf = xf;
  const st = MO(ID.STONE, { r: .74 });
  hexPrism(g, 0, 0, .055, 0, .15, rot, 6, PAL.stoneDark, PAL.stone, st);
  hexPrism(g, 0, .055, .09, 0, .12, rot, 6, PAL.stone, PAL.stoneLight, st);
  // shaft with knots
  g.cyl([0, .09, 0], [0, .17, 0], .055, .04, 10, PAL.stoneLight, st);
  g.cyl([0, .17, 0], [0, .33, 0], .036, .033, 10, PAL.stone, st);
  g.ellipsoid([0, .25, 0], [.05, .025, .05], PAL.stoneLight, st, 5, 10);
  g.cyl([0, .33, 0], [0, .375, 0], .04, .075, 10, PAL.stoneLight, st);
  // platform
  hexPrism(g, 0, .375, .43, 0, .155, rot, 6, PAL.stone, PAL.stoneLight, st);
  // fire box core
  hexPrism(g, 0, .43, .60, 0, .098, rot, 6, PAL.stoneDark, PAL.stone, st);
  // glowing paper windows on each face
  for (let k = 0; k < 6; k++) {
    const phi = rot + (k + .5) * Math.PI / 3;
    const nx = Math.cos(phi), nz = Math.sin(phi);
    const right = [-Math.sin(phi), 0, Math.cos(phi)];
    const c = [nx * (.098 * .866 + .004), .515, nz * (.098 * .866 + .004)];
    const w = .072, h = .118;
    const p = (sx, sy) => [c[0] + right[0] * sx, c[1] + sy, c[2] + right[2] * sx];
    const n = [nx, 0, nz];
    g.quad(p(-w / 2, -h / 2), p(w / 2, -h / 2), p(w / 2, h / 2), p(-w / 2, h / 2), PAL.lanternWarm, MO(ID.LANTERN, { e: 1.0, ns: [n, n, n, n] }));
    // slim frame mullions
    for (const sx of [-w / 2, w / 2]) g.box([c[0] + right[0] * sx, .515, c[2] + right[2] * sx], [.012, .132, .012], PAL.stoneDark, st);
  }
  hexPrism(g, 0, .598, .625, 0, .155, rot, 6, PAL.stoneDark, PAL.stoneLight, st);
  // curved stone roof cap
  const NR = 5, y0 = .625, yTop = .735, RR = .215;
  for (let k = 0; k < 6; k++) {
    const a0 = rot + k * Math.PI / 3, a1 = rot + (k + 1) * Math.PI / 3, am = (a0 + a1) / 2;
    for (let i = 0; i < NR; i++) {
      const f0 = i / NR, f1 = (i + 1) / NR;
      const r0 = lerp(RR, .018, f0), r1 = lerp(RR, .018, f1);
      const yf = (f) => y0 + (yTop - y0) * Math.pow(f, .72) + .012 * (1 - f) * 0;
      const P = (a, rr, yy) => [Math.cos(a) * rr, yy, Math.sin(a) * rr];
      const nA = V3.norm([Math.cos(a0), .9, Math.sin(a0)]), nB = V3.norm([Math.cos(a1), .9, Math.sin(a1)]);
      g.quad(P(a0, r0, yf(f0)), P(a1, r0, yf(f0)), P(a1, r1, yf(f1)), P(a0, r1, yf(f1)), PAL.roofDark, Object.assign({}, st, { ns: [nA, nB, V3.norm([Math.cos(a0), .7, Math.sin(a0)]), V3.norm([Math.cos(a1), .7, Math.sin(a1)])] }));
    }
  }
  g.ellipsoid([0, yTop + .025, 0], [.045, .04, .045], PAL.stoneLight, st, 6, 10);
  g.cyl([0, yTop + .05, 0], [0, yTop + .12, 0], .022, .004, 8, PAL.stoneLight, st);
  // small mossy base stones
  for (let k = 0; k < 3; k++) {
    const a = rot + k * 2.1 + .4;
    g.ellipsoid([Math.cos(a) * .17, .015, Math.sin(a) * .17], [.05, .028, .042], PAL.stone, st, 4, 7);
  }
  g.xf = prev;
  const world = M4.applyPoint(xf, [0, .515, 0]);
  addLight(lights, world, [1.0, .60, .30], .72, idx === 0 ? 90 : 50 - idx * 5);
  return world;
}

// ---------------- weeping willows (the leaf curtain is instanced) ----------------
function addLeafInstance(arr, pos, col, yaw, len, phase, sway, width, tilt, hang, variation) {
  arr.push(pos[0], pos[1], pos[2], col[0], col[1], col[2], yaw, len, phase, sway, width, tilt, hang, variation);
}
function buildWillow(g, leafInst, opt) {
  const bx = opt.x, bz = opt.z, by = terrainH(bx, bz) - .04;
  const H = opt.h * 1.0, lx = opt.lean[0], lz = opt.lean[1];
  const seed = opt.seed;
  const rr = (a, b) => rnd(a, b);
  const barkCols = [hex('#5f4a3a'), hex('#6f5743'), hex('#534033')];
  const bark = mixC(barkCols[0], barkCols[1], rr(0, .55));
  const trunkAt = (t) => {
    const sway = Math.sin(t * 3.4 + seed) * .055 * t + Math.sin(t * 1.3 + seed * 2) * .03 * t;
    return [bx + lx * Math.pow(t, 1.25) + sway, by + H * t, bz + lz * Math.pow(t, 1.25) + Math.cos(t * 2.7 + seed) * .04 * t];
  };
  const trunkPts = [], trunkRad = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10; trunkPts.push(trunkAt(t));
    trunkRad.push(lerp(.092, .048, Math.pow(t, .8)) * (1 + .10 * Math.exp(-(((t - .05) / .05) ** 2))) * (H / 1.55));
  }
  g.tube(trunkPts, trunkRad, 10, bark, MO(ID.TRUNK, { r: .9, caps: true }));
  // root flares
  for (let k = 0; k < 4; k++) {
    const a = seed + k * 1.57 + rr(-.3, .3);
    const p0 = [bx + Math.cos(a) * .035, by + .10, bz + Math.sin(a) * .035];
    const p1 = [bx + Math.cos(a) * .13, by + .015, bz + Math.sin(a) * .13];
    g.tube([p0, V3.lerp(p0, p1, .55), p1], [.05, .036, .012], 7, mixC(bark, barkCols[2], .35), MO(ID.TRUNK, { caps: true }));
  }
  const leafCols = [linC(.135, .25, .075), linC(.185, .31, .095), linC(.245, .36, .12), linC(.11, .22, .07), linC(.29, .38, .14)];
  const anchors = [];
  const NB = 5;
  for (let b = 0; b < NB; b++) {
    const tA = [.42, .53, .64, .74, .82][b] + rr(-.025, .025);
    const az = seed * .9 + b * (TAU / NB) + rr(-.35, .35);
    const len = rr(.68, 1.02) * (1.12 - tA * .32) * (opt.spread ?? 1);
    const A0 = trunkAt(tA);
    const dx = Math.cos(az), dz = Math.sin(az);
    const C1 = [A0[0] + dx * len * .35, A0[1] + len * .34, A0[2] + dz * len * .35];
    const C2 = [A0[0] + dx * len * .82, A0[1] + len * .38, A0[2] + dz * len * .82];
    const P3 = [A0[0] + dx * len * 1.04, A0[1] + len * .18, A0[2] + dz * len * 1.04];
    const bpts = [], brad = [];
    const bez = (u) => {
      const v = 1 - u;
      return [0, 1, 2].map((k) => v * v * v * A0[k] + 3 * v * v * u * C1[k] + 3 * v * u * u * C2[k] + u * u * u * P3[k]);
    };
    for (let i = 0; i <= 10; i++) { const u = i / 10; bpts.push(bez(u)); brad.push(lerp(.052, .011, Math.pow(u, .75)) * (H / 1.55)); }
    g.tube(bpts, brad, 8, mixC(bark, barkCols[1], rr(0, .3)), MO(ID.TRUNK, { caps: true }));
    // secondary twig
    const twigAz = az + rr(-.9, .9), twigStart = 7, twigBase = bpts[twigStart];
    const tl = len * rr(.28, .42);
    const T1 = [twigBase[0] + Math.cos(twigAz) * tl * .55, twigBase[1] + tl * .28, twigBase[2] + Math.sin(twigAz) * tl * .55];
    const T2 = [twigBase[0] + Math.cos(twigAz) * tl * 1.1, twigBase[1] + tl * .10, twigBase[2] + Math.sin(twigAz) * tl * 1.1];
    const tpts = [];
    for (let i = 0; i <= 6; i++) { const u = i / 6, v = 1 - u; tpts.push([0, 1, 2].map((k) => v * v * twigBase[k] + 2 * v * u * T1[k] + u * u * T2[k])); }
    g.tube(tpts, (i) => lerp(.024, .007, i / 6), 6, bark, MO(ID.TRUNK, { caps: true }));
    for (let i = 2; i < 10; i++) if (i % 2 === 0 || i === 9) anchors.push({ p: bpts[i], dx, dz, branch: b });
    for (let i = 2; i <= 6; i++) if (i % 2 === 0) anchors.push({ p: tpts[i], dx: Math.cos(twigAz), dz: Math.sin(twigAz), branch: b });
  }
  // a strand also cascades from the crown itself
  for (let i = 0; i < 4; i++) {
    const a = rnd(0, TAU), p = trunkAt(1); anchors.push({ p: [p[0] + Math.cos(a) * .06, p[1] + .05, p[2] + Math.sin(a) * .06], dx: Math.cos(a), dz: Math.sin(a), branch: 0 });
  }
  const strandCount = opt.strands ?? anchors.length;
  for (let si = 0; si < anchors.length; si++) {
    const a = anchors[si];
    const p = a.p;
    // optional second strand hanging from long limbs
    const reps = (si % 3 === 0) ? 2 : 1;
    for (let rep = 0; rep < reps; rep++) {
      const ax = p[0] + rr(-.045, .045), az = p[2] + rr(-.045, .045), ay = p[1] - rr(0, .065);
      const targetY = rr(1.24, 1.62);
      let len = clamp(ay - targetY, .26, 1.42);
      const nNodes = Math.max(4, Math.round(len / .052));
      const ph = rnd(0, TAU), freq = rnd(1.5, 2.4) * TAU;
      const drift = rr(.07, .23), driftX = a.dx * drift + rr(-.09, .09), driftZ = a.dz * drift + rr(-.09, .09);
      const amp = rr(.035, .075), waveFreq = rr(1.0, 2.2) * TAU, wavePh = rnd(0, TAU);
      const sway = rr(.035, .085) * (H / 1.55);
      const baseLen = rr(.135, .205) * (opt.leafScale ?? 1), baseW = rr(.015, .022) * (opt.leafScale ?? 1);
      const ci = Math.floor(rr(0, leafCols.length));
      const cShift = rr(-.035, .035);
      for (let k = 0; k <= nNodes; k++) {
        const t = k / nNodes;
        const x = ax + driftX * t + amp * Math.sin(t * waveFreq + wavePh) * Math.pow(t, 1.2) + sway * .35 * Math.sin(t * 4.2 + ph) * t;
        const y = ay - len * t;
        const z = az + driftZ * t + amp * .7 * Math.cos(t * waveFreq * .8 + wavePh) * Math.pow(t, 1.2);
        const nodes = k === nNodes ? 1 : 2;
        for (let nn = 0; nn < nodes; nn++) {
          const sideSign = nn === 0 ? -1 : 1;
          const yaw = rr(0, TAU);
          // leaf sits slightly to the side of its twig, alternating left/right
          const off = baseW * rr(.4, 1.0);
          const lx = x + Math.cos(ph + k * 2.4) * off * sideSign * .45;
          const lz = z + Math.sin(ph + k * 2.4) * off * sideSign * .45;
          const ly = y + rr(-.014, .014);
          const col = scaleC(mixC(leafCols[ci], leafCols[(ci + 2) % leafCols.length], rr(0, .45)), 1 + cShift + rr(-.05, .05));
          const variation = (si * 17 + k * 7 + nn * 3 + seed * 31) % 100 / 100;
          addLeafInstance(leafInst, [lx, ly, lz], col, yaw, baseLen * rr(.8, 1.12), ph - k * .52 - rep * .8, sway, baseW * rr(.82, 1.14), rr(-.22, .22), .25 + .5 * t, variation);
        }
      }
      // twig line connecting the strand (thin enough not to distract)
      const twigPts = [];
      const NT = Math.max(4, Math.floor(nNodes / 2));
      for (let k = 0; k <= NT; k++) {
        const t = k / NT;
        twigPts.push([ax + driftX * t + amp * Math.sin(t * waveFreq + wavePh) * Math.pow(t, 1.2), ay - len * t, az + driftZ * t + amp * .7 * Math.cos(t * waveFreq * .8 + wavePh) * Math.pow(t, 1.2)]);
      }
      g.tube(twigPts, (i) => lerp(.0075, .0032, i / NT), 4, hex('#7b7045'), Object.assign(MO(ID.GROUND), { caps: false }));
    }
  }
}

// ---------------- lotus beds: leaves, lifted umbrellas, flowers & buds ----------------
function bridgeClearance(x, z) {
  const rx = x - (BRIDGE.mx - BRIDGE.D[0] * BRIDGE.halfL), rz = z - (BRIDGE.mz - BRIDGE.D[1] * BRIDGE.halfL);
  const along = rx * BRIDGE.D[0] + rz * BRIDGE.D[1], perp = rx * BRIDGE.N[0] + rz * BRIDGE.N[1];
  if (Math.abs(along) > BRIDGE.halfL + .06) return 9;
  return Math.abs(perp);
}
function buildLotusLeaf(g, x, y, z, R, tiltX, tiltZ, colTint, rot, seed, rim) {
  const NA = 20, NR = 4;
  const rr = [0, .32, .62, .86, 1.0];
  const rows = [];
  for (let i = 0; i <= NR; i++) {
    const row = [];
    for (let j = 0; j <= NA; j++) {
      const a = TAU * (j % NA) / NA, rf = rr[i];
      let rad = R * rf;
      if (i === NR) rad *= 1 + .075 * Math.sin(6 * a + seed) + .04 * Math.sin(11 * a + seed * 2.1);
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad;
      let py = y + tiltX * Math.cos(a) * R * rf + tiltZ * Math.sin(a) * R * rf;
      py += rim * (.55 * Math.sin(5 * a + seed) + .35 * Math.cos(8 * a + seed * .7)) * Math.pow(rf, 1.7);
      py += .012 * Math.sin(rf * 9 + seed) * (1 - rf) * (rim > .025 ? 1.2 : .35);
      const n = V3.norm([-tiltX * 1.2 + .18 * Math.cos(a) * rf - (rim > .02 ? .22 * Math.cos(a) * rf : 0), 1, -tiltZ * 1.2 + .18 * Math.sin(a) * rf - (rim > .02 ? .22 * Math.sin(a) * rf : 0)]);
      row.push({ p: [px, py, pz], n, uv: [rf, (a + rot) / TAU] });
    }
    rows.push(row);
  }
  const opt = MO(ID.LOTUS_LEAF, { r: .36 });
  const center = g.vert([x, y, z], [0, 1, 0], colTint, opt, [0, rot / TAU]);
  const ring0 = rows[1].map((v) => g.vert(v.p, v.n, colTint, opt, v.uv));
  for (let j = 0; j < NA; j++) g.tri(center, ring0[j], ring0[(j + 1) % NA]);
  for (let i = 1; i < NR; i++) {
    for (let j = 0; j < NA; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j];
      g.quad(a.p, b.p, c.p, d.p, colTint, Object.assign({}, opt, { ns: [a.n, b.n, c.n, d.n], uvs: [a.uv, b.uv, c.uv, d.uv] }));
    }
  }
}
function addPetal(g, origin, angle, lean, L, W, cup, droop, tint, twist = 0) {
  const NT = 6, NU = 4;
  const dir = [Math.cos(angle), 0, Math.sin(angle)], tv = [-Math.sin(angle), 0, Math.cos(angle)], up = [0, 1, 0];
  const grid = [];
  for (let i = 0; i <= NT; i++) {
    const t = i / NT;
    const out = L * Math.sin(lean) * (t + .10 * Math.sin(t * Math.PI));
    const vert = L * (Math.cos(lean) * t - droop * t * t + .06 * Math.sin(t * Math.PI) * Math.sin(lean));
    const halfW = W * .5 * (.045 + .955 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, .92))), .62));
    const row = [];
    for (let j = 0; j <= NU; j++) {
      const u = j / NU, s = (u - .5) * 2;
      const tw = twist * t;
      const lat = s * halfW;
      const px = origin[0] + dir[0] * out + tv[0] * (Math.cos(tw) * lat) + up[0] * (vert + cup * halfW * s * s + Math.sin(tw) * lat);
      const py = origin[1] + dir[1] * out + tv[1] * (Math.cos(tw) * lat) + up[1] * (vert + cup * halfW * s * s + Math.sin(tw) * lat);
      const pz = origin[2] + dir[2] * out + tv[2] * (Math.cos(tw) * lat) + up[2] * (vert + cup * halfW * s * s + Math.sin(tw) * lat);
      row.push({ p: [px, py, pz], uv: [u, t] });
    }
    grid.push(row);
  }
  for (let i = 0; i <= NT; i++) for (let j = 0; j <= NU; j++) {
    const ip = Math.max(0, i - 1), inx = Math.min(NT, i + 1), jp = Math.max(0, j - 1), jn = Math.min(NU, j + 1);
    let du = V3.sub(grid[i][jn].p, grid[i][jp].p), dt = V3.sub(grid[inx][j].p, grid[ip][j].p);
    let n = V3.norm(V3.cross(du, dt));
    if (n[1] < -.15 && i > NT * .3) {
      // tip curls over: blend the normal toward outward
      n = V3.norm([n[0] + dir[0] * .55, n[1] + .25, n[2] + dir[2] * .55]);
    }
    grid[i][j].n = n;
  }
  const opt = MO(ID.LOTUS_PETAL, { r: .48 });
  for (let i = 0; i < NT; i++) for (let j = 0; j < NU; j++) {
    const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
    g.quad(a.p, b.p, c.p, d.p, tint, Object.assign({}, opt, { ns: [a.n, b.n, c.n, d.n], uvs: [a.uv, b.uv, c.uv, d.uv] }));
  }
}
function buildLotusFlower(g, x, baseY, z, topY, tint, seed, open = true) {
  const rr = (a, b) => rnd(a, b);
  const origin = [x, topY, z];
  const stemTop = [x, topY - .025, z];
  const stem = [[x + rr(-.055, .055), baseY, z + rr(-.04, .04)], [x + rr(-.03, .03), lerp(baseY, topY, .45), z + rr(-.025, .025)], stemTop];
  const pts = [];
  for (let i = 0; i <= 7; i++) pts.push(catmull(stem, i / 7, false));
  g.tube(pts, (i) => lerp(.0125, .0085, i / 7), 6, linC(.19, .32, .13), Object.assign(MO(ID.DARK, { r: .68 }), { caps: true }));
  if (!open) {
    const n = 5 + Math.floor(rr(0, 2));
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + seed;
      addPetal(g, [x + Math.cos(a) * .01, topY - .012, z + Math.sin(a) * .01], a, .20 + rr(-.03, .03), rr(.108, .13), rr(.062, .076), 1.0, .02, tint, rr(-.25, .25));
    }
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + seed + .5;
      addPetal(g, [x + Math.cos(a) * .008, topY - .02, z + Math.sin(a) * .008], a, .42, rr(.085, .10), .07, .7, .06, tint, 0);
    }
    return;
  }
  // seed pod and golden stamens
  g.ellipsoid([x, topY + .055, z], [.036, .029, .036], linC(.9, .82, .45), MO(ID.SEED, { r: .65 }), 6, 12);
  g.cyl([x, topY + .03, z], [x, topY + .07, z], .018, .02, 7, linC(.92, .84, .5), MO(ID.SEED, { r: .65 }));
  for (let k = 0; k < 14; k++) {
    const a = k / 14 * TAU + seed, r1 = .046;
    g.tube([[x + Math.cos(a) * .028, topY + .035, z + Math.sin(a) * .028], [x + Math.cos(a) * .062, topY + .088, z + Math.sin(a) * .062], [x + Math.cos(a) * .078, topY + .112, z + Math.sin(a) * .078]], [.005, .0035, .002], 5, linC(.98, .68, .18), Object.assign(MO(ID.LANTERN, { e: .22, r: .55 }), { caps: false }));
    g.ellipsoid([x + Math.cos(a) * .079, topY + .115, z + Math.sin(a) * .079], [.008, .008, .008], linC(.98, .68, .18), MO(ID.LANTERN, { e: .22 }), 4, 6);
  }
  const layers = [
    { n: 9, lean: rr(.96, 1.08), L: rr(.158, .185), W: rr(.085, .098), cup: .58, droop: .24, off: 0, y: .006, tw: .12 },
    { n: 8, lean: .66, L: 0, W: 0, cup: .72, droop: .12, off: .32, y: .012, tw: .10 },
    { n: 7, lean: .30, L: 0, W: 0, cup: .88, droop: .03, off: .08, y: .018, tw: .08 },
  ];
  const Lbase = layers[0].L, Wbase = layers[0].W;
  layers[1].L = Lbase * .80; layers[1].W = Wbase * .86;
  layers[2].L = Lbase * .55; layers[2].W = Wbase * .70;
  for (let li = 0; li < layers.length; li++) {
    const ly = layers[li];
    for (let k = 0; k < ly.n; k++) {
      const a = k / ly.n * TAU + ly.off + seed + rr(-.06, .06);
      const o = [x + Math.cos(a) * .012, topY + ly.y, z + Math.sin(a) * .012];
      addPetal(g, o, a, ly.lean + rr(-.06, .06), ly.L * rr(.9, 1.08), ly.W * rr(.9, 1.08), ly.cup, ly.droop, tint, rr(-1, 1) * ly.tw);
    }
  }
}

function buildLotusGarden(g, route) {
  const beds = [
    { x: -.88, z: 2.12, r: .54, float: 22, raised: 6, flowers: 5, buds: 2 },
    { x: .78, z: 1.94, r: .45, float: 17, raised: 5, flowers: 4, buds: 1 },
    { x: -.10, z: 1.46, r: .34, float: 9, raised: 3, flowers: 3, buds: 1 },
    { x: -1.28, z: .34, r: .40, float: 10, raised: 4, flowers: 3, buds: 1 },
  ];
  const tintCols = [linC(.23, .42, .16), linC(.29, .46, .18), linC(.20, .38, .17), linC(.36, .48, .20)];
  const placed = [];
  const flowerSpots = [];
  const fits = (x, z, R, extraMargin = 0) => {
    if (pondD(x, z) < (R + .045 + extraMargin) / 2.15) return false;
    if (route.distSq(x, z) < (R * .82 + .16) ** 2) return false;
    if (bridgeClearance(x, z) < BRIDGE.hw + R * .88 + .035) return false;
    return true;
  };
  const overlaps = (x, z, R, factor = .72) => {
    for (const p of placed) if (Math.hypot(p.x - x, p.z - z) < (R + p.r) * factor) return true;
    return false;
  };
  // floating pads
  let floatMade = 0;
  for (const bed of beds) {
    let made = 0, tries = 0;
    while (made < bed.float && tries < 480) {
      tries++;
      const a = rnd(0, TAU), d = bed.r * Math.sqrt(rnd(0, 1));
      const x = bed.x + Math.cos(a) * d, z = bed.z + Math.sin(a) * d;
      const R = rnd(.095, .170) * (bed.float > 15 ? 1 : .94);
      if (!fits(x, z, R) || overlaps(x, z, R, .64)) continue;
      const y = WATER_Y + rnd(.010, .017), tiltX = rnd(-.028, .028), tiltZ = rnd(-.028, .028);
      const tint = mixC(pick(tintCols), linC(.33, .5, .22), rnd(0, .35));
      // notch slit for a believable lotus pad: draw a small wedge-shaped opening by skipping rim segment occasionally
      buildLotusLeaf(g, x, y, z, R, tiltX, tiltZ, tint, rnd(0, TAU), rnd(0, TAU), rnd(.006, .020));
      placed.push({ x, z, r: R }); made++; floatMade++;
    }
  }
  // raised pads on stems
  for (const bed of beds) {
    let made = 0, tries = 0;
    while (made < bed.raised && tries < 260) {
      tries++;
      const a = rnd(0, TAU), d = bed.r * (.3 + .75 * rnd(0, 1));
      const x = bed.x + Math.cos(a) * d, z = bed.z + Math.sin(a) * d;
      const R = rnd(.105, .17);
      if (!fits(x, z, R, .05) || overlaps(x, z, R * .8, .5)) continue;
      if (flowerSpots.some(p => Math.hypot(p.x - x, p.z - z) < .12)) continue;
      const hgt = rnd(.035, .095);
      const y = WATER_Y + hgt;
      const tx = rnd(-.17, .17), tz = rnd(-.17, .17);
      // stem curves up from the silt to the leaf underside
      const base = [x + rnd(-.07, .07), pondBottom(x, z) + .01, z + rnd(-.06, .06)];
      const p1 = [x + rnd(-.04, .04) + .02, WATER_Y - .06, z + rnd(-.04, .04)];
      const pts = [];
      for (let i = 0; i <= 7; i++) pts.push(catmull([base, [lerp(base[0], p1[0], .55) + .035, lerp(base[1], p1[1], .55), lerp(base[2], p1[2], .55)], p1, [x, y - .012, z]], i / 7, false));
      g.tube(pts, (i) => lerp(.011, .0075, i / 7), 6, linC(.2, .34, .14), Object.assign(MO(ID.DARK, { r: .68 }), { caps: true }));
      const tint = mixC(pick(tintCols), linC(.38, .52, .24), rnd(.15, .5));
      buildLotusLeaf(g, x, y, z, R, tx, tz, tint, rnd(0, TAU), rnd(0, TAU), rnd(.045, .095));
      placed.push({ x, z, r: R * .8 }); made++;
    }
  }
  // blossoms & buds
  const pinks = [linC(.96, .48, .60), linC(.98, .60, .68), linC(.94, .42, .56), linC(1.0, .68, .74)];
  let flowerCount = 0, budCount = 0;
  for (const bed of beds) {
    for (let fi = 0; fi < bed.flowers; fi++) {
      let ok = false, x = 0, z = 0;
      for (let t = 0; t < 120 && !ok; t++) {
        const a = rnd(0, TAU), d = bed.r * (.18 + .8 * Math.sqrt(rnd(0, 1)));
        x = bed.x + Math.cos(a) * d; z = bed.z + Math.sin(a) * d;
        if (pondD(x, z) < .115) continue;
        if (route.distSq(x, z) < .285 * .285) continue;
        if (bridgeClearance(x, z) < BRIDGE.hw + .04) continue;
        if (flowerSpots.some(p => Math.hypot(p.x - x, p.z - z) < .095)) continue;
        ok = true;
      }
      if (!ok) continue;
      const top = WATER_Y + rnd(.13, .285);
      buildLotusFlower(g, x, pondBottom(x, z) + .006, z, top, pick(pinks), rnd(0, TAU), true);
      flowerSpots.push({ x, z, r: .05 }); flowerCount++;
    }
    for (let bi = 0; bi < bed.buds; bi++) {
      let ok = false, x = 0, z = 0;
      for (let t = 0; t < 120 && !ok; t++) {
        const a = rnd(0, TAU), d = bed.r * (.45 + .62 * Math.sqrt(rnd(0, 1)));
        x = bed.x + Math.cos(a) * d; z = bed.z + Math.sin(a) * d;
        if (pondD(x, z) < .105) continue;
        if (route.distSq(x, z) < .27 * .27) continue;
        if (bridgeClearance(x, z) < BRIDGE.hw + .04) continue;
        if (flowerSpots.some(p => Math.hypot(p.x - x, p.z - z) < .085)) continue;
        ok = true;
      }
      if (!ok) continue;
      const top = WATER_Y + rnd(.155, .255);
      buildLotusFlower(g, x, pondBottom(x, z) + .006, z, top, mixC(pick(pinks), hex('#d97c93'), .35), rnd(0, TAU), false);
      flowerSpots.push({ x, z, r: .045 }); budCount++;
    }
  }
  return { floatCount: floatMade, flowerCount, budCount };
}

// ---------------- the black-awning boat (乌篷船) with boatman & sculling oar ----------------
function buildBoat() {
  const g = new Mesh();
  const NX = 23, NY = 11;
  const X0 = -.50, X1 = .54;
  const halfBeam = (x) => .006 + .124 * Math.pow(Math.max(0, Math.sin(Math.PI * clamp((x - X0) / (X1 - X0), 0, 1))), .62);
  const keel = (x) => -.052 + .030 * Math.pow(Math.abs(x) / .54, 2.4);
  const gun = (x) => .046 + .072 * Math.pow(Math.abs(x) / .535, 2.2);
  const hullCol = hex('#5c3a29'), hullDark = hex('#4a2c20'), hullLight = hex('#a7724c');
  const rings = [], inner = [];
  for (let i = 0; i < NX; i++) {
    const x = lerp(X0, X1, i / (NX - 1)), b = halfBeam(x), k = keel(x), gw = gun(x), d = gw - k;
    const ro = [], ri = [];
    for (let j = 0; j < NY; j++) {
      const phi = -HALF_PI + Math.PI * j / (NY - 1);
      const cp = Math.max(0, Math.cos(phi)), sp = Math.sin(phi);
      const y = gw - d * Math.pow(cp, .58), z = b * sp;
      const dy = d * .58 * Math.pow(Math.max(cp, 1e-4), -.42) * sp, dz = b * cp;
      const n = V3.norm([0, -dz, dy]);
      ro.push({ p: [x, y, z], n, j });
      const yi = k + .022 + (y - k) * .88, zi = z * .87;
      ri.push({ p: [x, yi, zi], n: V3.scale(n, -1), j });
    }
    rings.push(ro); inner.push(ri);
  }
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NY - 1; j++) {
    const A = rings[i][j], B = rings[i][j + 1], C = rings[i + 1][j + 1], D = rings[i + 1][j];
    const u = j / (NY - 1);
    const col = mixC(hullDark, hullCol, smoothstep(.1, .48, u) * .75 + .15) ;
    g.quad(A.p, B.p, C.p, D.p, col, Object.assign(MO(ID.WOOD, { r: .46 }), {
      ns: [A.n, B.n, C.n, D.n],
      uvs: [[i / 20 * 3, u], [i / 20 * 3, u + .09], [(i + 1) / 20 * 3, u + .09], [(i + 1) / 20 * 3, u]],
    }));
    const A2 = inner[i][j], B2 = inner[i][j + 1], C2 = inner[i + 1][j + 1], D2 = inner[i + 1][j];
    g.quad(A2.p, B2.p, C2.p, D2.p, mixC(hullCol, hullLight, .22), Object.assign(MO(ID.WOOD, { r: .55 }), { ns: [A2.n, B2.n, C2.n, D2.n], uvs: [[i / 20 * 3, u], [i / 20 * 3, u + .09], [(i + 1) / 20 * 3, u + .09], [(i + 1) / 20 * 3, u]] }));
  }
  // gunwale rims & rails
  for (const side of [0, NY - 1]) {
    for (let i = 0; i < NX - 1; i++) {
      const A = rings[i][side], B = rings[i + 1][side], A2 = inner[i][side], B2 = inner[i + 1][side];
      g.quad(A.p, B.p, B2.p, A2.p, hullLight, Object.assign(MO(ID.WOOD, { r: .5 }), { ns: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]] }));
    }
    const pts = [];
    for (let i = 0; i < NX; i++) { const x = lerp(X0, X1, i / (NX - 1)), p = rings[i][side].p; pts.push([p[0], p[1] + .009, p[2] * 1.015]); }
    g.tube(pts, (i) => lerp(.014, .018, Math.sin(Math.PI * i / (NX - 1))), 7, hullLight, MO(ID.WOOD, { r: .5, caps: true }));
    // narrow rubbing strakes
    for (const phiF of [.52, .80]) {
      const sp = [];
      for (let i = 0; i < NX; i++) {
        const x = lerp(X0, X1, i / (NX - 1)), b = halfBeam(x), k = keel(x), gw = gun(x);
        const phi = side === NY - 1 ? phiF : -phiF;
        const cp = Math.cos(phi), y = gw - (gw - k) * Math.pow(cp, .58);
        sp.push([x, y, b * Math.sin(phi) * 1.012]);
      }
      g.tube(sp, (i) => .0095 * Math.sin(Math.PI * clamp(i / (NX - 1) * 1.05, .02, .98)) + .003, 5, hullDark, MO(ID.WOOD, { r: .55, caps: true }));
    }
  }
  // transom & stem posts
  g.box([X0 - .012, .004, 0], [.032, .105, .078], hullDark, MO(ID.WOOD));
  g.cyl([.50, .06, 0], [.572, .105, 0], .028, .012, 8, hullLight, MO(ID.WOOD, { caps: true }));
  // inner floor / deck
  for (let i = 0; i < NX - 1; i++) {
    const xa = lerp(X0, X1, i / (NX - 1)), xb = lerp(X0, X1, (i + 1) / (NX - 1));
    const ya = keel(xa) + (gun(xa) - keel(xa)) * .68, yb = keel(xb) + (gun(xb) - keel(xb)) * .68;
    const za = halfBeam(xa) * .82, zb = halfBeam(xb) * .82;
    g.quad([xa, ya, -za], [xa, ya, za], [xb, yb, zb], [xb, yb, -zb], mixC(hullCol, hullLight, .30), Object.assign(MO(ID.WOOD, { r: .55 }), { ns: [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]], uvs: [[0, xa * 5], [1, xa * 5], [1, xb * 5], [0, xb * 5]] }));
  }
  // three woven awning sections
  const secs = [[-.325, -.115], [-.088, .112], [.142, .322]];
  const baseY = .066, AW = .116, AR = .295;
  const outer = [], innerA = [];
  const NAw = 22;
  for (const [xa, xb] of secs) {
    const Rows = 6;
    const po = [], pi = [];
    for (let i = 0; i < Rows; i++) {
      const u = i / (Rows - 1), x = lerp(xa, xb, u), bulge = 1 + .055 * Math.sin(Math.PI * u), ro = [], ri = [];
      for (let j = 0; j <= NAw; j++) {
        const th = Math.PI * j / NAw, s = Math.sin(th), c = Math.cos(th);
        const y = baseY + AR * Math.pow(Math.max(s, 0), .82) * (1 + .025 * Math.sin(Math.PI * u));
        const z = AW * c * bulge;
        const n = V3.norm([0, Math.pow(Math.max(s, 0), .7), c * 1.22]);
        ro.push({ p: [x, y, z], n, uv: [th / Math.PI * 2.2, (x + .6) * 8.4] });
        ri.push({ p: [x, baseY + (y - baseY) * .925 - .003, z * .92], n: V3.scale(n, -1), uv: [th / Math.PI * 2.2, (x + .6) * 8.4] });
      }
      po.push(ro); pi.push(ri);
    }
    for (let i = 0; i < Rows - 1; i++) for (let j = 0; j < NAw; j++) {
      const a = po[i][j], b = po[i][j + 1], c = po[i + 1][j + 1], d = po[i + 1][j];
      g.quad(a.p, b.p, c.p, d.p, hex('#313634'), Object.assign(MO(ID.AWNING, { r: .56 }), { ns: [a.n, b.n, c.n, d.n], uvs: [a.uv, b.uv, c.uv, d.uv] }));
      const a2 = pi[i][j], b2 = pi[i][j + 1], c2 = pi[i + 1][j + 1], d2 = pi[i + 1][j];
      g.quad(a2.p, b2.p, c2.p, d2.p, hex('#3b3832'), Object.assign(MO(ID.AWNING, { r: .7, ao: .7 }), { ns: [a2.n, b2.n, c2.n, d2.n], uvs: [a2.uv, b2.uv, c2.uv, d2.uv] }));
    }
    // bamboo hoops & ridge
    for (const hx of [xa, (xa + xb) / 2, xb]) {
      const pts = [];
      for (let j = 0; j <= 14; j++) {
        const th = Math.PI * j / 14, u = (hx - xa) / (xb - xa), bulge = 1 + .055 * Math.sin(Math.PI * u);
        pts.push([hx, baseY + AR * Math.pow(Math.max(Math.sin(th), 0), .82) * (1 + .025 * Math.sin(Math.PI * u)) + .006, AW * Math.cos(th) * bulge * 1.015]);
      }
      g.tube(pts, .011, 6, hullDark, MO(ID.WOOD, { r: .5, caps: true }));
    }
    const ridge = [[xa - .008, baseY + AR + .012, 0], [(xa + xb) / 2, baseY + AR * 1.025 + .012, 0], [xb + .008, baseY + AR + .012, 0]];
    g.tube(ridge, .012, 6, hullDark, MO(ID.WOOD, { r: .5, caps: true }));
  }
  // woven side mats on the middle section (lower half)
  for (const side of [1, -1]) {
    const pts = [];
    for (let j = 0; j <= 10; j++) {
      const x = lerp(-.30, .30, j / 10), h = .058 + .014 * Math.sin(j * 1.7 + side);
      pts.push([x, .082, side * (halfBeam(x) * .87 + .004)]);
    }
    g.beam(pts, .012, .032, hex('#343532'), MO(ID.AWNING, { r: .6 }));
  }
  // stern sculling oar, boatman in indigo robe, bamboo hat
  const robe = hex('#38505f'), skin = hex('#d6a585'), straw = hex('#b99a5a');
  g.tube([[-.385, .055, .0], [-.388, .115, .0], [-.382, .19, 0], [-.37, .265, 0], [-.362, .311, 0]], (i) => [.079, .068, .055, .044, .034][i], 11, robe, Object.assign(MO(ID.CLOTH, { r: .8 }), { caps: true }));
  // sash
  g.tube([[-.385, .16, 0], [-.384, .178, 0]], [.061, .059], 12, hex('#9a7a4e'), Object.assign(MO(ID.CLOTH, { r: .65 }), { caps: false }));
  g.ellipsoid([-.365, .342, 0], [.043, .048, .043], skin, MO(ID.CLOTH, { r: .72 }), 8, 12);
  g.ellipsoid([-.372, .372, -.016], [.042, .031, .037], hex('#1b1d1e'), MO(ID.CLOTH, { r: .5 }), 6, 10);
  g.ellipsoid([-.385, .391, -.018], [.019, .017, .019], hex('#1b1d1e'), MO(ID.CLOTH, { r: .5 }), 5, 8);
  // conical bamboo hat
  g.cyl([-.362, .384, 0], [-.358, .485, 0], .142, .005, 20, straw, MO(ID.STRAW, { r: .78, caps: true }));
  const hatPts = [];
  for (let i = 0; i < 28; i++) { const a = TAU * i / 28; hatPts.push([-.362 + Math.cos(a) * .141, .386, Math.sin(a) * .141]); }
  g.tube(hatPts, .009, 6, mixC(straw, hex('#6e5a33'), .45), Object.assign(MO(ID.STRAW, { r: .78 }), { closed: true, caps: false }));
  // arm & hand
  g.tube([[-.345, .285, .032], [-.295, .255, .068], [-.245, .228, .088], [-.205, .218, .098]], (i) => [.028, .025, .021, .017][i], 7, robe, Object.assign(MO(ID.CLOTH, { r: .8 }), { caps: true }));
  g.ellipsoid([-.197, .216, .10], [.024, .023, .025], skin, MO(ID.CLOTH, { r: .72 }), 6, 8);
  // oar
  g.tube([[-.185, .223, .10], [-.39, .165, .116], [-.60, .097, .137], [-.78, .025, .154], [-.865, -.040, .162]], (i) => [.011, .012, .0135, .0145, .016][i], 7, hex('#c0a67d'), Object.assign(MO(ID.WOOD, { r: .52 }), { caps: true }));
  withXf(g, M4.mul(M4.translate(-.878, -.046, .163), M4.mul(M4.rotZ(.37), M4.rotY(-.15))), () => {
    g.ellipsoid([0, 0, 0], [.088, .013, .031], hex('#b8976e'), MO(ID.WOOD, { r: .52 }), 5, 10);
  });
  // a tiny coiled mooring rope at the bow
  for (let k = 0; k < 3; k++) {
    const cp = [];
    for (let i = 0; i < 18; i++) { const a = TAU * i / 18; cp.push([.425 + Math.cos(a) * (.040 - k * .009), .105 + k * .011, .008 + Math.sin(a) * (.040 - k * .009)]); }
    g.tube(cp, .009, 5, hex('#9c845c'), Object.assign(MO(ID.STRAW, { r: .78 }), { closed: true, caps: false }));
  }
  return g;
}

// ---------------- river pebbles under the water ----------------
function buildPebbles(g) {
  const colsP = [PAL.stoneLight, PAL.stoneDark, mixC(PAL.stone, PAL.stoneLight, .4), hex('#a89b82'), hex('#7a8584'), hex('#c1b69f')];
  let made = 0, tries = 0;
  while (made < 150 && tries < 1600) {
    tries++;
    const x = rnd(-2.45, 2.45), z = rnd(-2.45, 2.45);
    const d = pondD(x, z);
    if (d < .025 || d > .78) continue;
    const shallow = rnd(0, 1) < .55;
    const R = (shallow ? rnd(.020, .052) : rnd(.035, .078));
    const y = pondBottom(x, z) + R * .22;
    const col = colsP[Math.floor(rnd(0, colsP.length)) % colsP.length];
    g.ellipsoid([x, y, z], [R * rnd(.9, 1.4), R * rnd(.35, .58), R * rnd(.75, 1.15)], col, MO(rnd(0, 1) < .5 ? ID.STONE : ID.ROCK, { r: .58 }), 4, 8,
      (p, ux, uy, uz) => [p[0] + Math.sin(p[1] * 33 + ux * 5) * R * .09, p[1], p[2] + Math.cos(p[0] * 29 + uz * 4) * R * .08]);
    made++;
  }
  return made;
}

function buildPetalInstances() {
  RNG = mulberry32(77123);
  const out = [];
  const cols = [linC(.98, .52, .64), linC(1.0, .72, .78), linC(.94, .44, .57), linC(.97, .62, .69)];
  for (let i = 0; i < 68; i++) {
    const pickBed = i % 3;
    let x, z;
    if (pickBed === 0) { const a = rnd(0, TAU), d = Math.sqrt(rnd(0, 1)) * .9; x = -.85 + Math.cos(a) * d; z = 2.02 + Math.sin(a) * d * .55; }
    else if (pickBed === 1) { const a = rnd(0, TAU), d = Math.sqrt(rnd(0, 1)) * .8; x = .82 + Math.cos(a) * d; z = 1.82 + Math.sin(a) * d * .6; }
    else { x = rnd(-1.35, 1.6); z = rnd(-1.0, 1.9); }
    x = clamp(x, -2.25, 2.15); z = clamp(z, -2.1, 2.28);
    const topY = rnd(2.38, 3.12), period = rnd(7.5, 12.5);
    const c = mixC(cols[Math.floor(rnd(0, cols.length)) % cols.length], linC(1, .85, .88), rnd(0, .3));
    out.push(x, topY, z, period, c[0], c[1], c[2], rnd(.034, .058), rnd(0, 1), rnd(.05, .21), rnd(.7, 2.6) * (rnd(0, 1) < .5 ? -1 : 1), rnd(0, TAU));
  }
  return new Float32Array(out);
}
function buildMistInstances() {
  RNG = mulberry32(90517);
  const out = [];
  const add = (x, y, z, phase, width, height, alpha, speed, seed) => out.push(x, y, z, phase, width, height, speed, alpha, seed, 0, 0, 0);
  let made = 0, tries = 0;
  while (made < 21 && tries < 500) {
    tries++;
    const x = rnd(-2.2, 2.15), z = rnd(-2.1, 2.3);
    if (pondD(x, z) < .10) continue;
    add(x, WATER_Y + rnd(.12, .30), z, rnd(0, TAU), rnd(.95, 1.75), rnd(.22, .44), rnd(.07, .16), rnd(.03, .07), rnd(0, 1));
    made++;
  }
  const bases = [[-2.35, 1.52, 2.42, 2.0, .34, .105], [1.98, 1.48, 2.44, 1.8, .30, .085], [-2.42, 1.56, -.30, 1.9, .36, .085], [2.0, 1.63, -2.0, 1.6, .30, .07], [0.1, 1.46, 2.5, 1.6, .22, .06]];
  for (let i = 0; i < bases.length; i++) { const [x, y, z, w, h, a] = bases[i]; add(x, y, z, rnd(0, TAU), w, h, a, rnd(.018, .038), rnd(0, 1)); }
  return new Float32Array(out);
}

function mergeMesh(dst, src) {
  const base = dst.n, off = dst.v.length / 16;
  for (let i = 0; i < src.v.length; i++) dst.v.push(src.v[i]);
  for (let i = 0; i < src.i.length; i++) dst.i.push(src.i[i] + off);
  dst.n += src.n;
}

function buildGardenScene() {
  RNG = mulberry32(20261221);
  const route = buildRoute();
  const g = new Mesh(), basin = new Mesh();
  const lights = [];
  const leafInst = [];
  buildTerrain(g, basin);
  mergeMesh(g, basin);
  buildBridge(g);
  // back wall with moon gate
  withXf(g, M4.translate(-.04, 0, -2.25), () => buildWall(g, 2.46, { thick: .15, hole: { x: .48, y: 1.94, r: .425 }, topY: 2.42 }));
  // right wall
  withXf(g, M4.mul(M4.translate(2.34, 0, .22), M4.rotY(HALF_PI)), () => buildWall(g, 2.45, { thick: .14, hole: null, topY: 2.40 }));
  // gravel paths (adjusted around pavilion steps)
  const pathCol = hex('#b9a98a');
  buildRibbon(g, [[1.55, -.42], [1.77, -.54], [1.50, -.56], [1.24, -.47], [1.42, -.37], [1.16, -.58], [.98, -.72], [.78, -.88], [.60, -1.08], [.46, -1.34], [.34, -1.56], [.27, -1.78], [.36, -1.98], [.44, -2.10]], .195, { col: pathCol, mat: MO(ID.GRAVEL, { r: .88 }) });
  buildRibbon(g, [[1.55, -.42], [1.68, -.28], [1.74, -.08], [1.80, .20], [1.82, .50], [1.80, .86], [1.80, 1.16], [1.74, 1.44], [1.60, 1.72], [1.46, 1.98], [1.33, 2.24], [1.24, 2.42]], .185, { col: pathCol, mat: MO(ID.GRAVEL, { r: .88 }) });
  buildJetty(g);
  buildPavilion(g, lights);
  // scholar rocks
  buildTaihuRock(g, -.10, -1.80, .84, 3);
  buildTaihuRock(g, .92, -1.96, .56, 11);
  buildTaihuRock(g, 1.60, 2.25, .47, 23);
  buildTaihuRock(g, -.44, -1.88, .32, 37);
  buildTaihuRock(g, 2.075, .67, .30, 41);
  // stone lanterns
  buildStoneLantern(g, 1.97, -.40, .96, -.2, lights, 0);
  buildStoneLantern(g, -.06, -1.96, 1.0, .15, lights, 1);
  buildStoneLantern(g, 1.98, 1.62, 1.02, .6, lights, 2);
  // willows
  const willows = [
    { x: -.98, z: -2.0, h: 1.56, lean: [.16, .18], seed: 1.3, spread: .78, leafScale: .9 },
    { x: 2.02, z: -2.07, h: 1.66, lean: [-.08, .22], seed: 2.9, spread: .82, leafScale: .9 },
    { x: 2.15, z: -.66, h: 1.50, lean: [-.16, .05], seed: 4.2, spread: .82, leafScale: .9 },
    { x: 2.18, z: .20, h: 1.50, lean: [-.30, .02], seed: 5.1, spread: .88, leafScale: .92 },
    { x: 2.13, z: 1.02, h: 1.58, lean: [-.38, -.14], seed: 6.4, spread: .95, leafScale: .95 },
    { x: 1.66, z: 1.88, h: 1.50, lean: [-.26, -.20], seed: 7.8, spread: .92, leafScale: .94 },
  ];
  for (const w of willows) buildWillow(g, leafInst, w);
  const lotusStats = buildLotusGarden(g, route);
  const pebbleCount = buildPebbles(g);
  const boat = buildBoat();
  const petalInst = buildPetalInstances();
  const mistInst = buildMistInstances();
  // fire lights: pavilion lantern first, then three closest stone lanterns (max 4 point lights)
  lights.sort((a, b) => b.priority - a.priority);
  const fireLights = lights.slice(0, 4);
  const counts = { verts: g.n, tris: g.i.length / 3, boatVerts: boat.n, boatTris: boat.i.length / 3, leafInstances: leafInst.length / 14, lotus: lotusStats, pebbles: pebbleCount, lights: lights.length, routeLen: route.total };
  return {
    staticMesh: g, boatMesh: boat, route, leafInstances: leafInst, leafBuffer: new Float32Array(leafInst),
    petalInstances: petalInst, mistInstances: mistInst, fireLights, counts,
    waterSurface: buildWaterSurface(), waterCut: buildWaterCut(route),
  };
}
