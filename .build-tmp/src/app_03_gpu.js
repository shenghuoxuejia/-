// ============================================================
//  03 · Native WebGPU renderer (no libraries, no network)
// ============================================================
const GLOBALS_FLOATS = 148;
const MAX_RIPPLES = 48;
const MAX_FISH = 32;

// ---------- procedural koi base mesh (unit body, +X = nose) ----------
function buildFishBase() {
  const g = new Mesh();
  const white = [1, 1, 1];
  const cy = -.004;
  const fishOpt = (aux) => ({ id: ID.FISH, r: .27, e: .012, aux, ao: 1 });
  const bodyOpt = (aux) => fishOpt(aux);
  const NX = 17, NPH = 14;
  const ids = [];
  for (let i = 0; i < NX; i++) {
    const s = .04 + .92 * i / (NX - 1);
    const x = lerp(-.43, .46, s);
    const sn = Math.pow(Math.max(Math.sin(s * Math.PI), 0), .62);
    const h = .112 * sn * (1 - .20 * smoothstep(.55, 1, s));
    const w = .062 * sn * (1 - .30 * smoothstep(.5, 1, s));
    const row = [];
    for (let j = 0; j < NPH; j++) {
      const phi = -HALF_PI + TAU * j / NPH;
      const sy = Math.sin(phi), cz = Math.cos(phi);
      const p = [x, cy + h * sy, w * cz];
      const n = V3.norm([(x > .32 ? .18 : 0), sy / Math.max(h, .01), cz / Math.max(w, .01)]);
      const topness = clamp(sy, 0, 1);
      const aux = .10 + .9 * Math.pow(topness, .8);
      row.push(g.vert(p, n, white, bodyOpt(aux), [s, j / NPH]));
    }
    ids.push(row);
  }
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NPH; j++) {
    const j2 = (j + 1) % NPH;
    const a = ids[i][j], b = ids[i][j2], c = ids[i + 1][j2], d = ids[i + 1][j];
    g.tri(a, b, c); g.tri(a, c, d);
  }
  const nose = g.vert([.512, cy - .002, 0], [1, 0, 0], white, bodyOpt(.55), [1, .5]);
  for (let j = 0; j < NPH; j++) g.tri(nose, ids[NX - 1][j], ids[NX - 1][(j + 1) % NPH]);
  const tailCap = g.vert([-.448, cy, 0], [-1, 0, 0], white, bodyOpt(.3), [0, .5]);
  for (let j = 0; j < NPH; j++) g.tri(tailCap, ids[0][(j + 1) % NPH], ids[0][j]);

  function fin(nu, nv, fn, nfn, opt, uvScale) {
    const grid = [];
    for (let i = 0; i <= nu; i++) {
      const row = [];
      for (let j = 0; j <= nv; j++) {
        const u = i / nu, v = j / nv;
        const f = fn(u, v);
        row.push(g.vert(f, V3.norm(nfn(u, v)), white, opt, [u * uvScale[0], v * uvScale[1]]));
      }
      grid.push(row);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
      g.tri(a, b, c); g.tri(a, c, d);
    }
  }
  // forked caudal fin (trailing, double-lobed)
  fin(8, 10, (u, v) => {
    const vv = v * 2 - 1, ab = Math.abs(vv);
    return [-.438 - .26 * u - .115 * u * Math.pow(ab, 1.45), cy + vv * u * .158 * (.84 + .16 * (1 - u)), .018 * Math.sin(vv * 2.9) * u + .010 * Math.sin(u * 6.0) * vv];
  }, (u, v) => [0.15, 0, 1], fishOpt(.16), [1.4, 2.2]);
  // flowing dorsal fin
  fin(7, 3, (u, v) => {
    const x = lerp(-.215, .145, u);
    const s = (x + .43) / .92;
    const sn = Math.pow(Math.max(Math.sin(s * Math.PI), 0), .62);
    const htop = cy + .112 * sn * (1 - .20 * smoothstep(.55, 1, s)) - .003;
    const H = .082 * Math.pow(Math.sin(Math.PI * u), .72) * (.55 + .45 * u);
    return [x - .018 * v * (1 - u), htop + H * v, .016 * Math.sin(u * 3.1 + .4) * v];
  }, (u, v) => [-.25, .4, 1], fishOpt(.18), [1.6, 1]);
  // anal fin
  fin(4, 2, (u, v) => {
    const x = lerp(-.31, -.15, u);
    const s = (x + .43) / .92;
    const sn = Math.pow(Math.max(Math.sin(s * Math.PI), 0), .62);
    const hbot = cy - .112 * sn * (1 - .20 * smoothstep(.55, 1, s)) + .003;
    const H = .048 * Math.pow(Math.sin(Math.PI * u), .72);
    return [x, hbot - H * v, .012 * Math.sin(u * 4.0) * v];
  }, (u, v) => [0, -.4, 1], fishOpt(.15), [.8, 1]);
  // paired pectoral fins
  for (const sgn of [-1, 1]) {
    const w0 = .062 * .985;
    fin(4, 4, (u, v) => {
      const a = v * 2 - 1;
      return [.232 - .135 * u - .030 * a * u, -.050 - .048 * u + .022 * a * u + .012 * Math.sin(Math.PI * u), sgn * (w0 * .93 + .095 * u + .030 * Math.sin(Math.PI * u) * (1 - Math.abs(a) * .5))];
    }, (u, v) => [0, sgn * .85, sgn * .55], fishOpt(.24), [1, 1]);
  }
  // a few tactile barbels at the mouth (fine forward wisps)
  for (const sgn of [-1, 1]) {
    g.tube([[.465, -.026, sgn * .016], [.505, -.044, sgn * .032], [.532, -.070, sgn * .046]], (i) => [.005, .0035, .0012][i], 4, white, Object.assign(fishOpt(.3), { caps: true }));
  }
  return { verts: new Float32Array(g.v), indices: new Uint32Array(g.i), vertCount: g.n, indexCount: g.i.length };
}

function makeStripBase(rows) {
  const arr = [];
  for (const [w, t] of rows) { arr.push(-w, t); arr.push(w, t); }
  return new Float32Array(arr);
}
function makeStripIndices(nrows) {
  const idx = [];
  for (let r = 0; r < nrows - 1; r++) {
    const a = r * 2, b = r * 2 + 1, c = (r + 1) * 2, d = (r + 1) * 2 + 1;
    idx.push(a, b, c, b, d, c);
  }
  return new Uint32Array(idx);
}

async function initGPU(canvas, onProgress = () => {}) {
  if (!navigator.gpu || typeof navigator.gpu.requestAdapter !== 'function') throw new Error('当前浏览器未提供 WebGPU（navigator.gpu 不可用）。请使用最新版 Chrome / Edge，并在硬件加速开启的情况下重试。');
  onProgress('正在唤醒显卡…');
  // Windows ignores powerPreference (and Chrome logs a warning if it is passed)
  const adapter = await (/Windows/i.test(navigator.userAgent || '')
    ? navigator.gpu.requestAdapter()
    : navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }));
  if (!adapter) throw new Error('未找到可用的 WebGPU 图形适配器（可能被浏览器或驱动禁用）。');
  onProgress('正在编译 WGSL 着色器…');
  const device = await adapter.requestDevice();
  const gpu = {
    adapter, device, canvas, format: null, context: null, width: 0, height: 0, dpr: 1,
    msaaView: null, depthView: null, lost: false, errors: [],
  };
  device.lost.then((info) => {
    gpu.lost = true;
    gpu.errors.push(String(info.message || info.reason || 'device lost'));
    console.error('[lianyuan] WebGPU device lost:', info);
    if (typeof gpu.onLost === 'function') gpu.onLost(info);
  });
  device.addEventListener('uncapturederror', (ev) => {
    const msg = ev.error && ev.error.message ? ev.error.message : String(ev.error);
    if (gpu.errors.length < 12) gpu.errors.push(msg);
    console.error('[lianyuan] WebGPU uncaptured:', msg);
  });
  gpu.context = canvas.getContext('webgpu');
  if (!gpu.context) throw new Error('无法创建 WebGPU 画布上下文（getContext("webgpu") 返回空值）。');
  gpu.format = navigator.gpu.getPreferredCanvasFormat();
  gpu.context.configure({ device, format: gpu.format, alphaMode: 'opaque' });

  device.pushErrorScope('validation');
  const code = document.getElementById('wgsl').textContent;
  const module = device.createShaderModule({ label: 'lianyuan-wgsl', code });
  if (module.getCompilationInfo) {
    const info = await module.getCompilationInfo();
    const issues = [];
    for (const m of info.messages) {
      const line = `${m.lineNum}:${m.linePos} ${m.message}`;
      issues.push(line);
      if (m.type === 'warning') console.warn('[lianyuan] WGSL warning ' + line);
    }
    if (issues.some((s) => s.includes('error'))) {
      throw new Error('WGSL 编译错误:\n' + issues.join('\n'));
    }
  }
  gpu.module = module;
  gpu.pipes = createPipelines(gpu);

  // shared bind group
  gpu.uniformBuf = device.createBuffer({ label: 'globals', size: GLOBALS_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  gpu.uniformData = new Float32Array(GLOBALS_FLOATS);
  const shadowTex = device.createTexture({ label: 'shadow-2048', size: [2048, 2048], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  gpu.shadowTex = shadowTex;
  gpu.shadowView = shadowTex.createView({ aspect: 'depth-only' });
  gpu.sampler = device.createSampler({ label: 'shadow-pcf', compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
  gpu.bindGroup = device.createBindGroup({
    label: 'globals-bind',
    layout: gpu.bgl,
    entries: [
      { binding: 0, resource: { buffer: gpu.uniformBuf } },
      { binding: 1, resource: gpu.shadowView },
      { binding: 2, resource: gpu.sampler },
    ],
  });
  gpu.shadowBindGroup = device.createBindGroup({
    label: 'shadow-globals-bind',
    layout: gpu.shadowBgl,
    entries: [{ binding: 0, resource: { buffer: gpu.uniformBuf } }],
  });
  const pe = await device.popErrorScope();
  if (pe) throw new Error('WebGPU 管线校验失败：\n' + pe.message);
  onProgress('正在布置方寸山水…');
  return gpu;
}

function createPipelines(gpu) {
  const { device, format, module } = gpu;
  const VS = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  gpu.bgl = device.createBindGroupLayout({
    label: 'globals-layout',
    entries: [
      { binding: 0, visibility: VS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
    ],
  });
  gpu.layout = device.createPipelineLayout({ label: 'garden-layout', bindGroupLayouts: [gpu.bgl] });
  gpu.shadowBgl = device.createBindGroupLayout({
    label: 'shadow-globals-layout',
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
  });
  gpu.shadowLayout = device.createPipelineLayout({ label: 'shadow-layout', bindGroupLayouts: [gpu.shadowBgl] });

  const A = (shaderLocation, offset, fmt) => ({ shaderLocation, offset, format: fmt });
  const vinAttrs = [A(0, 0, 'float32x3'), A(1, 12, 'float32x3'), A(2, 24, 'float32x3'), A(3, 36, 'float32'), A(4, 40, 'float32x4'), A(5, 56, 'float32x2')];
  const VB_MAIN = { arrayStride: 64, stepMode: 'vertex', attributes: vinAttrs };
  const VB_BASE = { arrayStride: 8, stepMode: 'vertex', attributes: [A(0, 0, 'float32x2')] };
  const VB_LEAF = { arrayStride: 56, stepMode: 'instance', attributes: [A(1, 0, 'float32x3'), A(2, 12, 'float32x3'), A(3, 24, 'float32x4'), A(4, 40, 'float32x4')] };
  const VB_PETAL = { arrayStride: 48, stepMode: 'instance', attributes: [A(1, 0, 'float32x4'), A(2, 16, 'float32x4'), A(3, 32, 'float32x4')] };
  const VB_FISH = { arrayStride: 64, stepMode: 'instance', attributes: [A(6, 0, 'float32x4'), A(7, 16, 'float32x4'), A(8, 32, 'float32x4'), A(9, 48, 'float32x4')] };
  const VB_RIPPLE = { arrayStride: 32, stepMode: 'instance', attributes: [A(0, 0, 'float32x2'), A(1, 8, 'float32x4'), A(2, 24, 'float32x2')] };
  const VB_MIST = { arrayStride: 48, stepMode: 'instance', attributes: [A(0, 0, 'float32x3'), A(1, 12, 'float32x4'), A(2, 28, 'float32x4')] };
  const VB_WATER = { arrayStride: 12, stepMode: 'vertex', attributes: [A(0, 0, 'float32x3')] };
  const VB_CUT = { arrayStride: 20, stepMode: 'vertex', attributes: [A(0, 0, 'float32x3'), A(1, 12, 'float32x2')] };

  const alphaBlend = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  };
  function pipe(o) {
    const desc = {
      label: o.label || o.vertex,
      layout: o.shadowLayout ? gpu.shadowLayout : gpu.layout,
      vertex: { module, entryPoint: o.vertex, buffers: o.buffers || [] },
      primitive: { topology: o.topology || 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      multisample: { count: o.msaa ?? 4 },
    };
    if (o.fragment) {
      desc.fragment = { module, entryPoint: o.fragment, targets: [{ format, blend: o.blend ? alphaBlend : undefined }] };
    }
    desc.depthStencil = { format: o.depthFormat || 'depth24plus', depthWriteEnabled: o.depthWrite ?? true, depthCompare: o.depthCompare || 'less' };
    if (o.bias) { desc.depthStencil.depthBias = o.bias; desc.depthStencil.depthBiasSlopeScale = o.biasSlope ?? 1.5; desc.depthStencil.depthBiasClamp = 0; }
    return device.createRenderPipeline(desc);
  }
  const P = {};
  P.shadowStatic = pipe({ label: 'shadow-static', vertex: 'vsShadow', buffers: [VB_MAIN], msaa: 1, depthFormat: 'depth32float', bias: 2, biasSlope: 2.0, shadowLayout: true });
  P.shadowBoat = pipe({ label: 'shadow-boat', vertex: 'vsShadowBoat', buffers: [VB_MAIN], msaa: 1, depthFormat: 'depth32float', bias: 2, biasSlope: 2.0, shadowLayout: true });
  P.static = pipe({ label: 'main-static', vertex: 'vsStatic', fragment: 'fsMain', buffers: [VB_MAIN] });
  P.boat = pipe({ label: 'main-boat', vertex: 'vsBoat', fragment: 'fsMain', buffers: [VB_MAIN] });
  P.sky = pipe({ label: 'sky', vertex: 'vsSky', fragment: 'fsSky', buffers: [], depthWrite: false, depthCompare: 'always' });
  P.fish = pipe({ label: 'koi', vertex: 'vsFish', fragment: 'fsMain', buffers: [VB_MAIN, VB_FISH] });
  P.leaf = pipe({ label: 'willow-leaves', vertex: 'vsLeaf', fragment: 'fsMain', buffers: [VB_BASE, VB_LEAF] });
  P.petal = pipe({ label: 'falling-petals', vertex: 'vsPetal', fragment: 'fsMain', buffers: [VB_BASE, VB_PETAL] });
  P.waterCut = pipe({ label: 'water-cut', vertex: 'vsWaterCut', fragment: 'fsWaterCut', buffers: [VB_CUT], blend: true, depthWrite: false });
  P.water = pipe({ label: 'water-surface', vertex: 'vsWater', fragment: 'fsWater', buffers: [VB_WATER], blend: true, depthWrite: false });
  P.ripple = pipe({ label: 'ripples', vertex: 'vsRipple', fragment: 'fsRipple', buffers: [VB_RIPPLE], blend: true, depthWrite: false });
  P.mist = pipe({ label: 'mist', vertex: 'vsMist', fragment: 'fsMist', buffers: [VB_MIST], blend: true, depthWrite: false });
  return P;
}

function gpuUpload(gpu, label, data, usage) {
  const size = Math.max(4, (data.byteLength + 3) & ~3);
  const buffer = gpu.device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
  gpu.device.queue.writeBuffer(buffer, 0, data.buffer, data.byteOffset, data.byteLength);
  return buffer;
}
function gpuStorage(gpu, label, typed, usage) { return gpuUpload(gpu, label, typed, usage); }

function createSceneResources(gpu, scene) {
  const device = gpu.device;
  const VB = GPUBufferUsage.VERTEX, IB = GPUBufferUsage.INDEX;
  const R = { scene };
  // static world
  const sm = scene.staticMesh, bm = scene.boatMesh;
  R.staticVB = gpuStorage(gpu, 'static-verts', new Float32Array(sm.v), VB);
  R.staticIB = gpuStorage(gpu, 'static-indices', new Uint32Array(sm.i), IB);
  R.staticIndexCount = sm.i.length;
  R.boatVB = gpuStorage(gpu, 'boat-verts', new Float32Array(bm.v), VB);
  R.boatIB = gpuStorage(gpu, 'boat-indices', new Uint32Array(bm.i), IB);
  R.boatIndexCount = bm.i.length;
  // water
  R.waterVB = gpuStorage(gpu, 'water-verts', scene.waterSurface.verts, VB);
  R.waterIB = gpuStorage(gpu, 'water-indices', scene.waterSurface.indices, IB);
  R.waterIndexCount = scene.waterSurface.indices.length;
  R.cutVB = gpuStorage(gpu, 'water-cut-verts', scene.waterCut.verts, VB);
  R.cutIB = gpuStorage(gpu, 'water-cut-indices', scene.waterCut.indices, IB);
  R.cutIndexCount = scene.waterCut.indices.length;
  // instanced
  R.leafInstBuf = gpuStorage(gpu, 'leaf-instances', scene.leafBuffer, VB);
  R.leafInstCount = scene.leafBuffer.length / 14;
  R.leafBaseBuf = gpuUpload(gpu, 'leaf-base', makeStripBase([[0, 0], [.55, .18], [.95, .42], [.82, .68], [.42, .88], [0, 1]]), VB);
  R.stripIB = gpuUpload(gpu, 'strip-indices', makeStripIndices(6), IB);
  R.petalBaseBuf = gpuUpload(gpu, 'petal-base', makeStripBase([[0, 0], [.52, .16], [.86, .42], [.76, .68], [.42, .88], [0, 1]]), VB);
  R.petalInstBuf = gpuStorage(gpu, 'petal-instances', scene.petalInstances, VB);
  R.petalInstCount = scene.petalInstances.length / 12;
  R.mistInstBuf = gpuStorage(gpu, 'mist-instances', scene.mistInstances, VB);
  R.mistInstCount = scene.mistInstances.length / 12;
  // fish
  const fish = buildFishBase();
  R.fishBaseBuf = gpuStorage(gpu, 'fish-base', fish.verts, VB);
  R.fishIB = gpuStorage(gpu, 'fish-indices', fish.indices, IB);
  R.fishIndexCount = fish.indices.length;
  R.fishInstBuf = device.createBuffer({ label: 'fish-instances', size: MAX_FISH * 64, usage: VB | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  // ripples
  R.rippleInstBuf = device.createBuffer({ label: 'ripple-instances', size: MAX_RIPPLES * 32, usage: VB | GPUBufferUsage.COPY_DST });
  R.fishInfo = { verts: fish.vertCount / 1, tris: fish.indexCount / 3, raw: fish.verts, idx: fish.indices };
  gpu.res = R;
  return R;
}

function resizeGPU(gpu, width, height) {
  width = Math.max(2, Math.floor(width)); height = Math.max(2, Math.floor(height));
  if (gpu.width === width && gpu.height === height && gpu.msaaView) return;
  gpu.width = width; gpu.height = height;
  gpu.canvas.width = width; gpu.canvas.height = height;
  const device = gpu.device;
  if (gpu.msaaTex) gpu.msaaTex.destroy();
  if (gpu.depthTex) gpu.depthTex.destroy();
  gpu.msaaTex = device.createTexture({ label: 'msaa-4x', size: [width, height], sampleCount: 4, format: gpu.format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
  gpu.msaaView = gpu.msaaTex.createView();
  gpu.depthTex = device.createTexture({ label: 'depth-4x', size: [width, height], sampleCount: 4, format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  gpu.depthView = gpu.depthTex.createView();
}

function writeGlobals(gpu, frame) {
  const U = gpu.uniformData, env = frame.env, t = frame.time;
  U.fill(0);
  U.set(frame.viewProj, 0);
  U.set(frame.invViewProj, 16);
  U.set(frame.lightVP, 32);
  U.set(frame.model, 48);
  U[64] = frame.camPos[0]; U[65] = frame.camPos[1]; U[66] = frame.camPos[2]; U[67] = t;
  U[68] = frame.camDir[0]; U[69] = frame.camDir[1]; U[70] = frame.camDir[2]; U[71] = 0;
  U.set(frame.camRight, 72); U[75] = 0;
  U.set(frame.camUp, 76); U[79] = 0;
  U[80] = env.sunDir[0]; U[81] = env.sunDir[1]; U[82] = env.sunDir[2]; U[83] = env.sunIntensity;
  U[84] = env.sunColor[0]; U[85] = env.sunColor[1]; U[86] = env.sunColor[2]; U[87] = env.shadowStrength;
  U[88] = env.ambientSky[0]; U[89] = env.ambientSky[1]; U[90] = env.ambientSky[2]; U[91] = env.ambientStrength;
  U[92] = env.ambientGround[0]; U[93] = env.ambientGround[1]; U[94] = env.ambientGround[2]; U[95] = env.exposure;
  U[96] = env.fogColor[0]; U[97] = env.fogColor[1]; U[98] = env.fogColor[2]; U[99] = env.fogDensity;
  U[100] = env.mistColor[0]; U[101] = env.mistColor[1]; U[102] = env.mistColor[2]; U[103] = env.mistStrength;
  U[104] = env.zenith[0]; U[105] = env.zenith[1]; U[106] = env.zenith[2]; U[107] = env.stars;
  U[108] = env.horizon[0]; U[109] = env.horizon[1]; U[110] = env.horizon[2]; U[111] = env.nightMix;
  const lights = frame.scene.fireLights;
  const lampGain = .35 + 1.55 * env.lanternPower;
  for (let i = 0; i < 4; i++) {
    const l = lights[i];
    const base = 112 + i * 4;
    if (l) { U[base] = l.pos[0]; U[base + 1] = l.pos[1]; U[base + 2] = l.pos[2]; U[base + 3] = l.base * lampGain; }
  }
  U[128] = 1.0; U[129] = .62; U[130] = .30; U[131] = env.lanternPower;
  U[132] = t; U[133] = env.dayFrac || 0; U[134] = frame.aspect || 1; U[135] = env.nightMix || 0;
  U[136] = gpu.width; U[137] = gpu.height; U[138] = 1 / gpu.width; U[139] = 1 / gpu.height;
  const skyS = env.sunSkyDir || [0, -1, 0], skyM = env.moonSkyDir || [0, -1, 0];
  U[140] = skyS[0]; U[141] = skyS[1]; U[142] = skyS[2]; U[143] = env.sunVis || 0;
  U[144] = skyM[0]; U[145] = skyM[1]; U[146] = skyM[2]; U[147] = env.moonVis || 0;
  gpu.device.queue.writeBuffer(gpu.uniformBuf, 0, U.buffer, 0, GLOBALS_FLOATS * 4);
}

function renderFrame(gpu, frame) {
  if (!gpu || gpu.lost || !gpu.res) return;
  const { device, res, pipes } = gpu;
  writeGlobals(gpu, frame);
  if (!gpu.dbgSkipFishUpload) device.queue.writeBuffer(res.fishInstBuf, 0, frame.fishBuf);
  device.queue.writeBuffer(res.rippleInstBuf, 0, frame.rippleBuf);

  // ----- shadow pass (own submission so the main pass may sample the shadow map) -----
  const shadowEnc = device.createCommandEncoder({ label: 'shadow-frame' });
  const sp = shadowEnc.beginRenderPass({
    label: 'shadow-pass',
    colorAttachments: [],
    depthStencilAttachment: { view: gpu.shadowView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
  });
  sp.setBindGroup(0, gpu.shadowBindGroup);
  sp.setPipeline(pipes.shadowStatic);
  sp.setVertexBuffer(0, res.staticVB);
  sp.setIndexBuffer(res.staticIB, 'uint32');
  sp.drawIndexed(res.staticIndexCount);
  sp.setPipeline(pipes.shadowBoat);
  sp.setVertexBuffer(0, res.boatVB);
  sp.setIndexBuffer(res.boatIB, 'uint32');
  sp.drawIndexed(res.boatIndexCount);
  sp.end();
  device.queue.submit([shadowEnc.finish()]);

  // ----- main pass -----
  const enc = device.createCommandEncoder({ label: 'frame' });
  const swapView = gpu.context.getCurrentTexture().createView();
  const env = frame.env;
  const cp = enc.beginRenderPass({
    label: 'main-pass',
    colorAttachments: [{
      view: gpu.msaaView, resolveTarget: swapView, clearValue: { r: env.horizon[0] * .5, g: env.horizon[1] * .5, b: env.horizon[2] * .5, a: 1 }, loadOp: 'clear', storeOp: 'discard',
    }],
    depthStencilAttachment: { view: gpu.depthView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
  });
  cp.setBindGroup(0, gpu.bindGroup);
  // sky (fullscreen triangle)
  cp.setPipeline(pipes.sky);
  cp.draw(3);
  // opaque static world
  if (!gpu.dbgNoStatic) {
    cp.setPipeline(pipes.static);
    cp.setVertexBuffer(0, res.staticVB);
    cp.setIndexBuffer(res.staticIB, 'uint32');
    cp.drawIndexed(res.staticIndexCount);
  }
  // koi
  if (frame.fishCount > 0) {
    cp.setPipeline(pipes.fish);
    cp.setVertexBuffer(0, res.fishBaseBuf);
    cp.setVertexBuffer(1, res.fishInstBuf);
    cp.setIndexBuffer(res.fishIB, 'uint32');
    cp.drawIndexed(res.fishIndexCount, frame.fishCount);
  }
  // boat
  if (!gpu.dbgNoBoat) {
    cp.setPipeline(pipes.boat);
    cp.setVertexBuffer(0, res.boatVB);
    cp.setIndexBuffer(res.boatIB, 'uint32');
    cp.drawIndexed(res.boatIndexCount);
  }
  // willow leaves
  if (!gpu.dbgNoLeaves) {
    cp.setPipeline(pipes.leaf);
    cp.setVertexBuffer(0, res.leafBaseBuf);
    cp.setVertexBuffer(1, res.leafInstBuf);
    cp.setIndexBuffer(res.stripIB, 'uint32');
    cp.drawIndexed(30, res.leafInstCount);
  }
  if (!gpu.dbgNoWater) {
    // sliced water faces
    cp.setPipeline(pipes.waterCut);
    cp.setVertexBuffer(0, res.cutVB);
    cp.setIndexBuffer(res.cutIB, 'uint32');
    cp.drawIndexed(res.cutIndexCount);
    // jade surface
    cp.setPipeline(pipes.water);
    cp.setVertexBuffer(0, res.waterVB);
    cp.setIndexBuffer(res.waterIB, 'uint32');
    cp.drawIndexed(res.waterIndexCount);
  }
  // drifting petals
  if (!gpu.dbgNoPetals) {
    cp.setPipeline(pipes.petal);
    cp.setVertexBuffer(0, res.petalBaseBuf);
    cp.setVertexBuffer(1, res.petalInstBuf);
    cp.setIndexBuffer(res.stripIB, 'uint32');
    cp.drawIndexed(30, res.petalInstCount);
  }
  // ripples
  if (frame.rippleCount > 0 && !gpu.dbgNoRipples) {
    cp.setPipeline(pipes.ripple);
    cp.setVertexBuffer(0, res.rippleInstBuf);
    cp.draw(6, frame.rippleCount);
  }
  // low morning mist
  if (!gpu.dbgNoMist) {
    cp.setPipeline(pipes.mist);
    cp.setVertexBuffer(0, res.mistInstBuf);
    cp.draw(6, res.mistInstCount);
  }
  cp.end();

  device.queue.submit([enc.finish()]);
}
