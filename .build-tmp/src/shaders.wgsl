// ============================================================
//  方寸莲园 · WGSL
//  Native WebGPU scene: sky, shadowed PBR-ish opaque pass,
//  jade water, koi, boat, instanced willow leaves, petals,
//  ripples and morning mist.
// ============================================================

struct Globals {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  lightVP: mat4x4f,
  model: mat4x4f,
  camPos: vec4f,
  camDir: vec4f,
  camRight: vec4f,
  camUp: vec4f,
  sunDir: vec4f,
  sunColor: vec4f,
  skyColor: vec4f,
  groundColor: vec4f,
  fogColor: vec4f,
  mistColor: vec4f,
  skyZenith: vec4f,
  skyHorizon: vec4f,
  lanternPos: array<vec4f, 4>,
  lanternColor: vec4f,
  params: vec4f,
  viewport: vec4f,
  sunSky: vec4f,   // painted sun direction + visibility
  moonSky: vec4f,  // painted moon direction + visibility
}

@group(0) @binding(0) var<uniform> G: Globals;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSamp: sampler_comparison;

const PI: f32 = 3.14159265359;
const SHADOW_TEXEL: f32 = 1.0 / 2048.0;

// ------------------------------------------------------------
//  Utility noise
// ------------------------------------------------------------
fn hash21(p: vec2f) -> f32 {
  var q = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn hash22(p: vec2f) -> vec2f {
  var q = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

fn hash31(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}

fn noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm2(p0: vec2f) -> f32 {
  var p = p0;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < 4; i++) {
    s += a * noise2(p);
    p = p * 2.03 + vec2f(17.1, 9.2);
    a *= 0.5;
  }
  return s / 0.9375;
}

fn noise3(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash31(i + vec3f(0.0, 0.0, 0.0)), hash31(i + vec3f(1.0, 0.0, 0.0)), u.x);
  let b = mix(hash31(i + vec3f(0.0, 1.0, 0.0)), hash31(i + vec3f(1.0, 1.0, 0.0)), u.x);
  let c = mix(hash31(i + vec3f(0.0, 0.0, 1.0)), hash31(i + vec3f(1.0, 0.0, 1.0)), u.x);
  let d = mix(hash31(i + vec3f(0.0, 1.0, 1.0)), hash31(i + vec3f(1.0, 1.0, 1.0)), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}

fn fbm3(p0: vec3f) -> f32 {
  var p = p0;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0; i < 4; i++) {
    s += a * noise3(p);
    p = p * 2.03 + vec3f(17.1, 3.7, 9.2);
    a *= 0.5;
  }
  return s / 0.9375;
}

fn s2l(c: vec3f) -> vec3f {
  return pow(max(c, vec3f(0.0)), vec3f(2.2));
}

fn aces(x: vec3f) -> vec3f {
  let a = x * (2.51 * x + 0.03);
  let b = x * (2.43 * x + 0.59) + 0.14;
  return clamp(a / b, vec3f(0.0), vec3f(1.0));
}

fn finalize(col: vec3f) -> vec3f {
  let mapped = aces(max(col, vec3f(0.0)) * G.groundColor.w);
  let g = pow(mapped, vec3f(1.0 / 2.2));
  let l = dot(g, vec3f(0.2126, 0.7152, 0.0722));
  let s = clamp(mix(vec3f(l), g, 1.16), vec3f(0.0), vec3f(1.0));
  return clamp((s - vec3f(0.5)) * 1.08 + vec3f(0.5), vec3f(0.0), vec3f(1.0));
}

// Signed pond field, mirrored exactly in JavaScript.
// Returns > 0 inside the pond, 1 - raw ellipse field.
fn pondD(x: f32, z: f32) -> f32 {
  let e = vec2f((x + 0.55) / 2.3, (z - 0.55) / 2.35);
  let r = length(e);
  let ang = atan2(z - 0.55, x + 0.55);
  let wob = 0.028 * sin(5.0 * ang + 0.7) + 0.015 * sin(9.0 * ang + 1.2);
  let pen = length(vec2f((x + 2.15) / 0.72, (z - 2.42) / 0.72));
  let penTerm = max(0.0, 1.0 - pen) * 1.9;
  return 1.0 - (r + wob + penTerm);
}

fn applyFog(col0: vec3f, p: vec3f) -> vec3f {
  let dist = length(G.camPos.xyz - p);
  let heightF = exp(-max(p.y - 1.15, 0.0) * 1.2);
  let dens = G.fogColor.w * (0.5 + 0.85 * heightF);
  let fogAmt = clamp((1.0 - exp(-dist * dens)) * G.mistColor.w, 0.0, 0.92);
  let mistN = fbm3(vec3f(p.x * 1.6 + G.params.x * 0.035, p.y * 2.4, p.z * 1.6));
  let fc = G.fogColor.rgb * (0.86 + 0.22 * mistN);
  return mix(col0, fc, fogAmt * (0.52 + 0.28 * mistN));
}

// ------------------------------------------------------------
//  Shared vertex / fragment interface
// ------------------------------------------------------------
struct VIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) aux: f32,
  @location(4) mprops: vec4f,
  @location(5) uv: vec2f,
}

struct FsIn {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) aux: f32,
  @location(4) mprops: vec4f,
  @location(5) uv: vec2f,
}

fn makeIn(wp: vec3f, n: vec3f, col: vec3f, aux: f32, mprops: vec4f, uv: vec2f, clip: vec4f) -> FsIn {
  var o: FsIn;
  o.clip = clip;
  o.wpos = wp;
  o.normal = n;
  o.color = col;
  o.aux = aux;
  o.mprops = mprops;
  o.uv = uv;
  return o;
}

@vertex fn vsStatic(v: VIn) -> FsIn {
  let clip = G.viewProj * vec4f(v.pos, 1.0);
  return makeIn(v.pos, v.normal, v.color, v.aux, v.mprops, v.uv, clip);
}

@vertex fn vsBoat(v: VIn) -> FsIn {
  let wp = (G.model * vec4f(v.pos, 1.0)).xyz;
  let wn = normalize((G.model * vec4f(v.normal, 0.0)).xyz);
  let clip = G.viewProj * vec4f(wp, 1.0);
  return makeIn(wp, wn, v.color, v.aux, v.mprops, v.uv, clip);
}

@vertex fn vsShadow(v: VIn) -> @builtin(position) vec4f {
  return G.lightVP * vec4f(v.pos, 1.0);
}

@vertex fn vsShadowBoat(v: VIn) -> @builtin(position) vec4f {
  return G.lightVP * G.model * vec4f(v.pos, 1.0);
}

// ------------------------------------------------------------
//  Shadow lookup (3x3 PCF)
// ------------------------------------------------------------
fn shadowFactor(wp: vec3f, N: vec3f, L: vec3f) -> f32 {
  let sp = G.lightVP * vec4f(wp + N * 0.018, 1.0);
  let ndc = sp.xyz / sp.w;
  let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
  let bias = 0.0009 + 0.0010 * (1.0 - clamp(dot(N, L), 0.0, 1.0));
  let depth = ndc.z - bias;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || depth < 0.0 || depth > 1.0) {
    return 1.0;
  }
  var sum = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let off = vec2f(f32(i), f32(j)) * SHADOW_TEXEL * 1.35;
      sum += textureSampleCompareLevel(shadowTex, shadowSamp, uv + off, depth);
    }
  }
  return sum / 9.0;
}

// ------------------------------------------------------------
//  Procedural materials
// ------------------------------------------------------------
struct Surf {
  albedo: vec3f,
  rough: f32,
  emis: f32,
  metal: f32,
}

fn evaluateMaterial(p: vec3f, col: vec3f, aux: f32, mprops: vec4f, uv: vec2f, N: vec3f) -> Surf {
  let id = i32(mprops.z + 0.5);
  var albedo = col;
  var rough = mprops.x;
  var emis = mprops.y;
  var metal = 0.0;

  if (id == 0) { // carved blue-grey stone
    let n = fbm3(p * 4.2);
    let g = noise3(p * 26.0);
    albedo *= 0.80 + 0.34 * n + 0.10 * g;
    let mossN = smoothstep(0.42, 0.68, fbm3(p * vec3f(5.0, 2.2, 5.0) + vec3f(1.7)));
    let damp = smoothstep(1.74, 1.28, p.y) * (0.45 + 0.55 * clamp(N.y, 0.0, 1.0));
    albedo = mix(albedo, s2l(vec3f(0.25, 0.33, 0.19)), mossN * damp * 0.55);
  } else if (id == 1) { // whitewashed plaster
    let n = fbm3(p * 2.8);
    let fine = noise3(p * 22.0);
    albedo *= 0.88 + 0.15 * n + 0.04 * fine;
    let streak = fbm3(vec3f(p.x * 8.5, p.y * 1.15, p.z * 8.5) + vec3f(4.0));
    let damp = smoothstep(1.88, 1.34, p.y) * smoothstep(0.42, 0.74, streak);
    albedo = mix(albedo, s2l(vec3f(0.46, 0.5, 0.42)), damp * 0.6);
    let stain = smoothstep(0.58, 0.82, fbm3(p * vec3f(1.8, 3.2, 1.8) + vec3f(9.0)));
    albedo *= 1.0 - 0.10 * stain;
  } else if (id == 2) { // lacquered timber
    let grain = fbm3(vec3f(p.x * 20.0, p.y * 3.2, p.z * 20.0));
    let line = 0.5 + 0.5 * sin(p.y * 168.0 + grain * 9.0);
    albedo *= 0.76 + 0.32 * grain + 0.10 * line;
  } else if (id == 3) { // grey tile roof
    let vv = abs(fract(uv.y + 0.5) - 0.5);
    let ridge = 1.0 - smoothstep(0.08, 0.36, vv);
    let rowF = fract(uv.x);
    let seam = smoothstep(0.0, 0.12, rowF) * smoothstep(1.0, 0.88, rowF);
    let n = fbm3(p * 7.0);
    albedo *= mix(0.62, 1.08, ridge) * mix(0.72, 1.0, seam);
    albedo *= 0.86 + 0.26 * n;
    let moss = smoothstep(0.48, 0.72, fbm3(p * 6.3 + vec3f(2.0))) * (1.0 - ridge) * smoothstep(0.25, 0.75, N.y + 0.25);
    albedo = mix(albedo, s2l(vec3f(0.33, 0.41, 0.24)), moss * 0.55);
    rough = 0.5;
  } else if (id == 4) { // Taihu limestone
    let big = fbm3(p * 2.6);
    let med = fbm3(p * 7.5 + vec3f(3.1));
    let vein = pow(max(0.0, 1.0 - abs(fbm3(p * 3.4 + vec3f(8.0)) * 2.0 - 1.0)), 7.0);
    let n = big * 0.55 + med * 0.45;
    let darkc = s2l(vec3f(0.30, 0.37, 0.40));
    let lightc = s2l(vec3f(0.64, 0.70, 0.69));
    albedo = mix(darkc, lightc, smoothstep(0.28, 0.76, n));
    albedo = mix(albedo, s2l(vec3f(0.78, 0.82, 0.78)), vein * 0.35);
    let moss = smoothstep(0.5, 0.8, med) * smoothstep(1.95, 1.4, p.y + (1.0 - N.y) * 0.3);
    albedo = mix(albedo, s2l(vec3f(0.26, 0.36, 0.19)), moss * 0.42);
    rough = 0.78;
  } else if (id == 5) { // geological cut faces
    let y = p.y;
    let u = uv.x;
    let n = fbm3(p * 5.5);
    if (y < 0.24) { // 0.00–0.24 deep grey rock
      let bands = 0.5 + 0.5 * sin(y * 92.0 + n * 8.0 + sin(u * 3.2) * 2.0);
      albedo = mix(s2l(vec3f(0.19, 0.24, 0.27)), s2l(vec3f(0.36, 0.43, 0.46)), bands * 0.55 + n * 0.35);
      albedo *= 0.86 + 0.28 * noise3(p * 34.0);
      let fleck = step(0.93, hash21(floor(vec2f(u * 120.0, y * 170.0)) + vec2f(7.0)));
      albedo = mix(albedo, s2l(vec3f(0.72, 0.8, 0.8)), fleck * 0.4);
      rough = 0.36;
    } else if (y < 0.38) { // 0.24–0.38 blue bricks
      let row = floor(y / 0.07);
      let rowF = fract(y / 0.07);
      let off = 0.5 * (row - 2.0 * floor(row * 0.5));
      let ux = u / 0.17 + off;
      let bx = floor(ux);
      let colF = fract(ux);
      let mortar = 1.0 - smoothstep(0.0, 0.055, colF) * smoothstep(1.0, 0.945, colF) * smoothstep(0.0, 0.11, rowF) * smoothstep(1.0, 0.89, rowF);
      let bh = hash21(vec2f(row, bx) + vec2f(2.7));
      var brick = mix(s2l(vec3f(0.30, 0.39, 0.42)), s2l(vec3f(0.48, 0.58, 0.60)), bh);
      brick *= 0.82 + 0.30 * n;
      albedo = mix(brick, s2l(vec3f(0.56, 0.58, 0.54)), mortar * 0.75);
      rough = 0.42;
    } else if (y < 0.62) { // 0.38–0.62 rammed earth
      let bands = 0.5 + 0.5 * sin(y * 115.0 + n * 12.0 + sin(u * 7.0) * 1.4);
      let bands2 = 0.5 + 0.5 * sin(y * 240.0 + n * 18.0 + 1.3);
      let a = s2l(vec3f(0.62, 0.46, 0.29));
      let b = s2l(vec3f(0.78, 0.63, 0.43));
      albedo = mix(a, b, bands * 0.7 + bands2 * 0.25 + n * 0.15);
      let gravel = step(0.955, hash21(floor(vec2f(u * 100.0, y * 100.0)) + vec2f(4.1)));
      albedo = mix(albedo, s2l(vec3f(0.82, 0.77, 0.64)), gravel * 0.45);
      albedo *= 0.88 + 0.2 * n;
      rough = 0.6;
    } else if (y < 0.75) { // 0.62–0.75 pebble bed
      let g = vec2f(u * 17.0, y * 29.0);
      let gi = floor(g);
      let gf = fract(g);
      let center = 0.25 + 0.5 * hash22(gi);
      let pv = abs(gf - center) / vec2f(0.43, 0.38);
      let pd = length(pv);
      let peb = 1.0 - smoothstep(0.72, 0.95, pd);
      let ph = hash21(gi + vec2f(19.0));
      let pm = hash21(gi + vec2f(43.0));
      var pc = mix(s2l(vec3f(0.64, 0.62, 0.55)), s2l(vec3f(0.84, 0.8, 0.7)), pm);
      if (ph > 0.72) { pc = s2l(vec3f(0.43, 0.48, 0.5)); }
      if (ph < 0.18) { pc = s2l(vec3f(0.57, 0.43, 0.31)); }
      pc *= 0.8 + 0.4 * (1.0 - clamp(pd, 0.0, 1.0));
      albedo = mix(s2l(vec3f(0.2, 0.17, 0.13)), pc, peb);
      albedo *= 0.9 + 0.18 * n;
      rough = 0.45;
    } else if (y < 0.90) { // 0.75–0.90 pond silt
      let swirl = fbm3(p * vec3f(9.0, 16.0, 9.0) + vec3f(0.0, sin(u * 5.0) * 0.7, 0.0));
      albedo = mix(s2l(vec3f(0.16, 0.14, 0.11)), s2l(vec3f(0.35, 0.29, 0.2)), swirl);
      albedo = mix(albedo, s2l(vec3f(0.22, 0.29, 0.17)), smoothstep(0.52, 0.8, n) * 0.42);
      let bits = step(0.945, hash21(floor(vec2f(u * 95.0, y * 130.0)) + vec2f(11.0)));
      albedo = mix(albedo, s2l(vec3f(0.56, 0.45, 0.28)), bits * 0.5);
      rough = 0.68;
    } else { // 0.90+ moss, humus & celadon rind
      let m1 = fbm3(p * vec3f(4.5, 9.0, 4.5));
      let m2 = fbm3(p * 14.0 + vec3f(4.0));
      let mossA = s2l(vec3f(0.26, 0.35, 0.2));
      let mossB = s2l(vec3f(0.48, 0.55, 0.31));
      albedo = mix(mossA, mossB, smoothstep(0.25, 0.78, m1));
      albedo *= 0.82 + 0.34 * m2;
      let rind = smoothstep(0.62, 0.82, fbm3(vec3f(p.x * 3.0, p.y * 15.0, p.z * 3.0) + vec3f(6.0)));
      albedo = mix(albedo, s2l(vec3f(0.63, 0.80, 0.70)), rind * 0.34);
      let speck = step(0.96, hash21(floor(vec2f(u * 150.0, y * 150.0)) + vec2f(2.0)));
      albedo = mix(albedo, s2l(vec3f(0.76, 0.86, 0.76)), speck * 0.5);
      rough = 0.36;
    }
    let vein = pow(max(0.0, 1.0 - abs(fbm3(p * 2.3 + vec3f(11.0, 0.0, 3.0)) * 2.0 - 1.0)), 9.0);
    albedo = mix(albedo, s2l(vec3f(0.70, 0.86, 0.79)), vein * 0.14);
  } else if (id == 6) { // polished celadon jade trim
    let cloud = fbm3(p * 4.2 + vec3f(2.0));
    let vein = pow(max(0.0, 1.0 - abs(fbm3(p * 3.1 + vec3f(8.0)) * 2.0 - 1.0)), 6.0);
    albedo = mix(s2l(vec3f(0.42, 0.64, 0.55)), s2l(vec3f(0.78, 0.9, 0.82)), cloud);
    albedo = mix(albedo, s2l(vec3f(0.9, 0.96, 0.9)), vein * 0.42);
    rough = 0.2;
  } else if (id == 7) { // gravel path
    let edge = smoothstep(0.0, 0.16, uv.x) * smoothstep(1.0, 0.84, uv.x);
    let cell = floor(vec2f(uv.x * 11.0 + p.x * 6.0, uv.y * 90.0));
    let h = hash21(cell);
    let grit = 0.52 + 0.45 * h;
    albedo *= 0.76 + 0.42 * grit;
    albedo = mix(s2l(vec3f(0.25, 0.27, 0.2)), albedo, 0.42 + 0.58 * edge);
    let fine = noise2(vec2f(p.x * 55.0, p.z * 55.0));
    albedo *= 0.86 + 0.26 * fine;
  } else if (id == 8) { // mossy land
    let n1 = fbm3(p * vec3f(2.6, 1.4, 2.6));
    let n2 = fbm3(p * 9.0 + vec3f(3.0));
    let grassA = s2l(vec3f(0.25, 0.36, 0.19));
    let grassB = s2l(vec3f(0.45, 0.52, 0.27));
    let earth = s2l(vec3f(0.36, 0.31, 0.22));
    albedo = mix(grassA, grassB, smoothstep(0.25, 0.78, n1));
    albedo = mix(albedo, earth, smoothstep(0.56, 0.78, n2) * 0.45);
    albedo *= 0.82 + 0.34 * n2;
    let speck = step(0.965, hash21(floor(p.xz * 85.0) + vec2f(5.0)));
    albedo = mix(albedo, s2l(vec3f(0.68, 0.7, 0.42)), speck * 0.5);
  } else if (id == 9) { // pale sand and pebbles on pond floor
    let rippleN = 0.5 + 0.5 * sin(p.x * 21.0 + sin(p.z * 13.0) * 1.4 + fbm2(p.xz * 3.2) * 8.0);
    albedo = mix(s2l(vec3f(0.80, 0.78, 0.67)), s2l(vec3f(0.93, 0.9, 0.81)), rippleN * 0.65 + 0.2);
    let g = p.xz * 22.0;
    let gi = floor(g);
    let gf = fract(g);
    let h = hash21(gi + vec2f(13.0));
    let peb = smoothstep(0.74, 0.58, h);
    let c = 0.2 + 0.6 * hash22(gi + vec2f(2.0));
    let pd = length((gf - c) / vec2f(0.36, 0.3));
    let pmask = (1.0 - smoothstep(0.65, 0.95, pd)) * peb;
    let pc = mix(s2l(vec3f(0.5, 0.52, 0.47)), s2l(vec3f(0.86, 0.82, 0.72)), hash21(gi + vec2f(29.0)));
    albedo = mix(albedo, pc, pmask * 0.9);
    albedo *= 0.94 + 0.10 * noise2(p.xz * 70.0);
  } else if (id == 10) { // lotus leaf
    let r = clamp(uv.x, 0.0, 1.0);
    let a = uv.y * 6.2831853;
    let rayLine = pow(clamp(1.0 - abs(fract(a / 6.2831853 * 7.0) - 0.5) * 2.0, 0.0, 1.0), 10.0);
    let rings = pow(clamp(1.0 - abs(fract(r * 7.5 + fbm2(uv * vec2f(4.0, 3.0)) * 0.4) - 0.5) * 2.0, 0.0, 1.0), 10.0);
    let center = s2l(vec3f(0.55, 0.68, 0.28));
    let rim = s2l(vec3f(0.15, 0.37, 0.21));
    albedo = mix(center, rim, smoothstep(0.0, 0.92, r));
    albedo = mix(albedo, col, 0.42);
    albedo *= 0.82 + 0.32 * fbm2(uv * vec2f(7.0, 9.0) + vec2f(3.0));
    albedo = mix(albedo, s2l(vec3f(0.68, 0.82, 0.44)), rayLine * (0.34 - 0.12 * r));
    albedo = mix(albedo, s2l(vec3f(0.5, 0.68, 0.36)), rings * 0.13);
    let dew = smoothstep(0.78, 0.9, noise2(uv * vec2f(44.0, 31.0) + vec2f(7.0))) * step(0.9, hash21(floor(uv * 30.0)));
    albedo = mix(albedo, vec3f(0.75, 0.88, 0.74), dew * 0.5);
    rough = 0.36;
  } else if (id == 11) { // lotus petals in static geometry
    let t = clamp(uv.y, 0.0, 1.0);
    let band = smoothstep(0.0, 0.16, uv.x) * smoothstep(1.0, 0.84, uv.x);
    let cream = s2l(vec3f(1.0, 0.91, 0.88));
    let pink = s2l(vec3f(0.98, 0.58, 0.7));
    let deep = s2l(vec3f(0.90, 0.38, 0.54));
    albedo = mix(cream, pink, smoothstep(0.08, 0.62, t));
    albedo = mix(albedo, deep, smoothstep(0.68, 1.0, t) * (1.0 - smoothstep(0.0, 0.3, abs(uv.x - 0.5))));
    let vein = pow(clamp(1.0 - abs(uv.x - 0.5) * 4.0, 0.0, 1.0), 16.0) * 0.25;
    albedo = mix(albedo, cream, vein);
    albedo *= mix(0.68, 1.04, band);
    albedo = mix(albedo, col, 0.28);
    rough = 0.48;
  } else if (id == 12) { // lantern paper
    albedo = col;
    emis = mprops.y;
  } else if (id == 13) { // dark lacquer plinth
    let n = fbm3(p * 13.0);
    albedo *= 0.78 + 0.36 * n;
    rough = 0.3;
    metal = 0.15;
    if (abs(p.y + 0.012) < 0.006) {
      albedo = mix(albedo, s2l(vec3f(0.74, 0.6, 0.36)), 0.85);
      metal = 0.7;
      rough = 0.26;
    }
  } else if (id == 14 || id == 15) { // willow leaf / falling petal
    let n = fbm2(p.xz * 19.0 + vec2f(aux * 7.0));
    albedo = col * (0.84 + 0.28 * n);
    if (id == 15) {
      let g = smoothstep(0.0, 0.9, uv.y);
      albedo = mix(albedo * vec3f(1.16, 1.08, 1.1), albedo * vec3f(1.03, 0.62, 0.74), g);
    }
    rough = 0.5;
  } else if (id == 16) { // koi body
    albedo = col;
    let scales = 0.5 + 0.5 * sin(p.x * 130.0 + sin(p.z * 95.0) * 1.5);
    albedo *= 0.86 + 0.16 * scales;
    rough = 0.28;
  } else if (id == 17) { // willow bark
    let streak = fbm3(vec3f(p.x * 17.0, p.y * 3.0, p.z * 17.0));
    let line = 0.5 + 0.5 * sin((p.x + p.z) * 95.0 + streak * 8.0);
    albedo *= 0.62 + 0.55 * streak + 0.18 * line;
    let moss = smoothstep(0.45, 0.7, fbm3(p * 6.0));
    albedo = mix(albedo, s2l(vec3f(0.25, 0.34, 0.19)), moss * smoothstep(1.9, 1.35, p.y) * 0.45);
  } else if (id == 18) { // lotus seed pod
    let dots = step(0.62, hash21(floor(uv * vec2f(9.0, 9.0))));
    albedo = mix(s2l(vec3f(0.55, 0.6, 0.25)), s2l(vec3f(0.2, 0.23, 0.1)), dots * 0.65);
  } else if (id == 19) { // bridge deck with slab joints
    let n = fbm3(p * 4.6);
    albedo *= 0.8 + 0.36 * n;
    let row = fract(uv.x);
    let seam = smoothstep(0.0, 0.065, row) * smoothstep(1.0, 0.935, row);
    albedo *= mix(0.64, 1.0, seam);
    let sidef = smoothstep(0.0, 0.12, uv.y) * smoothstep(1.0, 0.88, uv.y);
    albedo *= mix(0.84, 1.0, sidef);
    let worn = 1.0 - smoothstep(0.0, 0.32, abs(uv.y - 0.5));
    albedo = mix(albedo, albedo * 1.08 + vec3f(0.015), worn * 0.22);
  } else if (id == 20) { // woven black awning
    let warp = 0.5 + 0.5 * sin(uv.x * 75.0 + uv.y * 4.0);
    let weft = 0.5 + 0.5 * sin(uv.y * 150.0);
    let weave = warp * 0.55 + weft * 0.45;
    albedo *= 0.72 + 0.55 * weave;
    rough = 0.5;
  } else if (id == 21) { // plain dyed cloth & skin
    albedo = col * (0.9 + 0.16 * noise3(p * 32.0));
  } else if (id == 22) { // woven straw hat / rope
    let wv = 0.5 + 0.5 * sin(uv.x * 260.0 + sin(uv.y * 48.0) * 1.5);
    let wu = 0.5 + 0.5 * sin(uv.y * 205.0);
    albedo = col * (0.70 + 0.28 * wv + 0.20 * wu);
    rough = 0.8;
  }
  return Surf(albedo, clamp(rough, 0.06, 1.0), emis, metal);
}

// ------------------------------------------------------------
//  Main fragment shading
// ------------------------------------------------------------
@fragment fn fsMain(inp: FsIn) -> @location(0) vec4f {
  let Nraw = normalize(inp.normal);
  let N = Nraw;
  let surf = evaluateMaterial(inp.wpos, inp.color, inp.aux, inp.mprops, inp.uv, N);
  let L = normalize(G.sunDir.xyz);
  let V = normalize(G.camPos.xyz - inp.wpos);
  let kind = i32(inp.mprops.z + 0.5);

  var wrap = 0.0;
  if (kind == 14 || kind == 15) {
    wrap = 0.26;
  } else if (kind == 16) {
    wrap = 0.10;
  }
  let ndl = clamp((dot(N, L) + wrap) / (1.0 + wrap), 0.0, 1.0);
  let sh = shadowFactor(inp.wpos, N, L);
  let vis = mix(1.0, sh, G.sunColor.w);
  let sunI = G.sunDir.w;
  let sun = G.sunColor.rgb * sunI;
  let ao = clamp(inp.mprops.w, 0.0, 1.0);
  let hemi = mix(G.groundColor.rgb, G.skyColor.rgb, N.y * 0.5 + 0.5) * G.skyColor.w;

  var lit = surf.albedo * (hemi * ao + sun * ndl * vis);

  let H = normalize(L + V);
  let gloss = mix(160.0, 8.0, surf.rough * surf.rough + 0.08);
  let specAmt = (0.04 + 0.26 * (1.0 - surf.rough) + 0.35 * surf.metal) * (1.0 - surf.rough * 0.7);
  let nv = max(dot(N, V), 0.0);
  let fres = pow(1.0 - nv, 5.0);
  var spec = pow(max(dot(N, H), 0.0), gloss) * specAmt;
  spec += fres * (1.0 - surf.rough) * 0.42;
  lit += spec * sun * (0.35 + 0.65 * vis) * step(0.0, dot(N, L));

  let R = reflect(-V, N);
  let env = mix(G.skyHorizon.rgb, G.skyZenith.rgb, clamp(R.y * 0.5 + 0.5, 0.0, 1.0));
  lit += env * fres * (1.0 - surf.rough) * (0.45 + 0.3 * surf.metal) * ao;

  if (kind == 14 || kind == 15) {
    let back = pow(clamp(dot(-N, L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    lit += surf.albedo * sun * (0.35 * vis * 0.6 + 0.10) * back;
  }

  let glowBoost = 0.42 + 1.55 * G.lanternColor.w;
  lit += surf.albedo * surf.emis * glowBoost * 2.1;

  for (var i = 0; i < 4; i++) {
    let lp = G.lanternPos[i];
    let toL = lp.xyz - inp.wpos;
    let d2 = dot(toL, toL);
    let d = sqrt(max(d2, 0.0001));
    let q = clamp(1.0 - d / 2.05, 0.0, 1.0);
    let att = q * q * lp.w / (0.35 + d2 * 1.6);
    let nl = clamp(dot(N, toL / d) * 0.75 + 0.25, 0.0, 1.0);
    lit += surf.albedo * G.lanternColor.rgb * att * nl * 1.6;
  }

  lit = applyFog(lit, inp.wpos);
  let outc = finalize(lit);
  let dither = (hash21(inp.clip.xy + fract(G.params.x) * 17.0) - 0.5) / 255.0;
  return vec4f(max(outc + dither, vec3f(0.0)), 1.0);
}

// ------------------------------------------------------------
//  Sky, ink-wash mountains, sun & moon, stars, clouds
// ------------------------------------------------------------
struct SkyOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
}

@vertex fn vsSky(@builtin(vertex_index) vi: u32) -> SkyOut {
  var pts = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  let xy = pts[vi];
  var o: SkyOut;
  o.clip = vec4f(xy, 0.99999, 1.0);
  o.ndc = xy;
  return o;
}

@fragment fn fsSky(skyIn: SkyOut) -> @location(0) vec4f {
  let farP = G.invViewProj * vec4f(skyIn.ndc, 1.0, 1.0);
  let ray = normalize(farP.xyz / farP.w - G.camPos.xyz);
  let y = ray.y;
  let hy = y + 0.30; // painted backdrop: horizon sits behind the garden so sun and moon arc across the sky
  let t = G.params.x;
  let L = normalize(G.sunDir.xyz);
  let sd = max(dot(ray, L), 0.0);
  let sunPower = clamp(G.sunDir.w * 0.55, 0.15, 1.4);
  let sunVis = G.sunSky.w;
  let moonVis = G.moonSky.w;
  let sunSky = normalize(G.sunSky.xyz);
  let moonSky = normalize(G.moonSky.xyz);
  let sds = max(dot(ray, sunSky), 0.0);
  let mds = max(dot(ray, moonSky), 0.0);
  let nightK = clamp(G.skyHorizon.w, 0.0, 1.0);

  let up = clamp(smoothstep(-0.02, 0.70, hy), 0.0, 1.0);
  var col = mix(G.skyHorizon.rgb, G.skyZenith.rgb, pow(up, 0.62));
  let below = smoothstep(-0.01, -0.42, hy);
  col = mix(col, G.fogColor.rgb * 0.62, below);
  let horizonBand = exp(-abs(hy) * 8.0);
  col += G.skyHorizon.rgb * horizonBand * 0.12;

  // ---- stars: a fine field plus a sparser bright layer, hidden by clouds and moon ----
  if (G.skyZenith.w > 0.01) {
    let sp = ray.xz / (abs(ray.y) + 0.30);
    let starFade = smoothstep(0.015, 0.15, hy) * G.skyZenith.w;
    let suv = sp * 46.0;
    let sg = floor(suv);
    let sf = fract(suv) - 0.5;
    let sh = hash21(sg + vec2f(3.7));
    let off = vec2f(hash21(sg + vec2f(1.3)), hash21(sg + vec2f(8.1))) - 0.5;
    let starA = smoothstep(0.085, 0.012, length(sf - off * 0.5)) * step(0.93, sh) * (0.66 + 0.34 * sin(t * 1.4 + sh * 60.0));
    let suv2 = sp * 92.0 + vec2f(11.3, 4.7);
    let sg2 = floor(suv2);
    let sf2 = fract(suv2) - 0.5;
    let sh2 = hash21(sg2 + vec2f(5.1, 2.3));
    let off2 = vec2f(hash21(sg2 + vec2f(6.4, 1.7)), hash21(sg2 + vec2f(2.2, 9.3))) - 0.5;
    let starB = smoothstep(0.07, 0.008, length(sf2 - off2 * 0.5)) * step(0.955, sh2) * (0.55 + 0.45 * sin(t * 1.9 + sh2 * 90.0));
    let starTint = mix(vec3f(0.74, 0.84, 1.0), vec3f(1.0, 0.9, 0.74), step(0.86, sh));
    col += starTint * (starA * 1.6 + starB * 0.9) * starFade;
    // faint river-of-stars haze
    let mw = fbm2(sp * vec2f(2.6, 5.2) + vec2f(1.7, 4.2)) * smoothstep(0.004, 0.028, abs(sp.x * 0.64 + sp.y * 0.77 - 0.16));
    col += vec3f(0.18, 0.25, 0.42) * mw * 0.10 * starFade;
  }

  // seam-free azimuth coordinates: travelling around the unit circle in (x,z)
  let hd = vec2f(ray.x, ray.z) / max(length(ray.xz), 0.0001);
  let cuv = vec2f(hd.x * 1.55 + t * 0.006 + hd.y * 0.42, hy * 4.2);
  let c1 = fbm2(cuv * 1.15 + vec2f(3.2, 0.7));
  let c2 = fbm2(cuv * 2.6 + vec2f(-t * 0.01, 1.5));
  let cloudMask = smoothstep(0.5, 0.78, c1 * 0.72 + c2 * 0.38) * smoothstep(0.02, 0.18, hy) * (1.0 - smoothstep(0.55, 0.9, hy));
  let cloudTint = mix(G.skyHorizon.rgb * 1.12 + vec3f(0.045, 0.032, 0.03), G.sunColor.rgb * 1.05, 0.25 + 0.5 * pow(sd, 2.0));
  let cloudLit = cloudTint * (0.92 + 0.55 * moonVis * pow(mds, 10.0) + 0.55 * sunVis * pow(sds, 6.0));
  col = mix(col, cloudLit, cloudMask * mix(0.36, 0.30, nightK));

  // ---- the sun: warm corona in the haze; its crisp disc is composited after the ridges/veil ----
  let sglow = pow(sds, 9.0) * 0.10 + pow(sds, 64.0) * 0.20;
  let sunHi = smoothstep(0.08, 0.55, G.sunSky.xyz.y + 0.30);
  let sunTone = mix(G.sunColor.rgb, vec3f(1.0, 0.86, 0.62), 0.15 + 0.42 * sunHi);
  col += sunTone * sglow * sunPower * sunVis;

  // ---- the moon: ivory disc with soft maria, limb darkening and a cool halo ----
  if (moonVis > 0.001) {
    let mu = normalize(cross(vec3f(0.0, 1.0, 0.0), moonSky));
    let mv = cross(moonSky, mu);
    let mxc = dot(ray, moonSky);
    let mx = dot(ray, mu);
    let my = dot(ray, mv);
    let MR = 0.027;
    let rc = length(vec2f(mx, my)) / MR;
    let inFront = smoothstep(0.0, 0.05, mxc);
    let disc = (1.0 - smoothstep(0.955, 1.0, rc)) * inFront;
    let mp = vec2f(mx, my) / MR;
    let mAr = fbm2(mp * 2.15 + vec2f(4.1, 1.7));
    let mAr2 = fbm2(mp * 4.8 + vec2f(-2.3, 5.1));
    let maria = clamp(smoothstep(0.46, 0.68, mAr) * 0.66 + smoothstep(0.52, 0.76, mAr2) * 0.30, 0.0, 1.0);
    let limb = 1.0 - 0.32 * smoothstep(0.5, 1.0, rc) * smoothstep(0.5, 1.0, rc);
    let mShade = (1.0 - 0.44 * maria) * limb;
    let mCol = vec3f(1.0, 0.955, 0.82) * 1.72 * mShade;
    let mHalo = pow(mds, 500.0) * 0.28 + pow(mds, 48.0) * 0.11 + pow(mds, 9.0) * 0.035;
    col += vec3f(0.56, 0.70, 1.0) * mHalo * moonVis;
    col = mix(col, mCol, disc * moonVis * 0.97);
  }

  // three layered ink-wash ridges
  let ink = mix(G.skyZenith.rgb, vec3f(0.035, 0.065, 0.07), 0.58);
  let above = smoothstep(-0.08, 0.0, hy);
  let h1 = 0.025 + 0.07 * fbm2(hd * 2.0 + vec2f(7.3, 2.7)) + 0.02 * fbm2(hd * 6.0 + vec2f(2.0, 4.0));
  let col1 = mix(G.skyHorizon.rgb * 0.82, ink, 0.34);
  col = mix(col, col1, (1.0 - smoothstep(h1 - 0.015, h1 + 0.012, hy)) * 0.70 * above);
  let h2 = 0.012 + 0.065 * fbm2(hd * 3.0 + vec2f(14.0, 8.0)) + 0.028 * fbm2(hd * 8.0 + vec2f(4.0, 11.0));
  let col2 = mix(G.skyHorizon.rgb * 0.62, ink, 0.56);
  col = mix(col, col2, (1.0 - smoothstep(h2 - 0.012, h2 + 0.008, hy)) * 0.80 * above);
  let h3 = 0.004 + 0.05 * fbm2(hd * 4.2 + vec2f(25.0, 12.0)) + 0.022 * fbm2(hd * 11.0 + vec2f(9.0, 17.0));
  let col3 = mix(G.skyHorizon.rgb * 0.42, ink, 0.75);
  col = mix(col, col3, (1.0 - smoothstep(h3 - 0.01, h3 + 0.007, hy)) * 0.86 * above);

  let veil = fbm2(vec2f(hd.x * 2.2 + hd.y * 1.3 + 3.0, hy * 18.0 - t * 0.03));
  let band = exp(-pow(max(hy - 0.025, 0.0) / 0.055, 2.0)) * smoothstep(0.32, 0.75, veil);
  col = mix(col, G.fogColor.rgb * 1.08, band * 0.55 * (0.45 + 0.55 * G.mistColor.w));

  // ---- the sun: crisp golden-cream disc & warm rim, drawn over the haze so noon never swallows it ----
  if (sunVis > 0.001) {
    let su = normalize(cross(vec3f(0.0, 1.0, 0.0), sunSky));
    let sv = cross(sunSky, su);
    let sx = dot(ray, su);
    let sy = dot(ray, sv);
    let SR = 0.0265;
    let src = length(vec2f(sx, sy)) / SR;
    let sFront = smoothstep(0.0, 0.05, dot(ray, sunSky));
    let sdisc = (1.0 - smoothstep(0.93, 1.0, src)) * sFront;
    let srim = (1.0 - smoothstep(0.86, 1.42, src)) * sFront * (1.0 - sdisc);
    let sWarm = mix(G.sunColor.rgb * vec3f(1.28, 0.92, 0.64), vec3f(2.35, 1.56, 0.62), 0.35 + 0.48 * sunHi);
    let sLimb = smoothstep(0.30, 1.0, src);
    let sDiscCol = sWarm * clamp(sunPower, 0.55, 1.12) * mix(vec3f(1.24, 1.16, 1.04), vec3f(0.92, 0.80, 0.66), sLimb);
    col = mix(col, sDiscCol, sdisc * smoothstep(0.0, 0.30, sunVis));
    col += sunTone * srim * (0.30 + 0.22 * sunHi) * sunPower * sunVis;
  }

  let outc = finalize(col);
  let dither = (hash21(skyIn.clip.xy + vec2f(t * 3.1, t * 1.7)) - 0.5) / 255.0;
  return vec4f(max(outc + dither, vec3f(0.0)), 1.0);
}

// ------------------------------------------------------------
//  Jade water surface
// ------------------------------------------------------------
struct WaterOut {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
}

@vertex fn vsWater(@location(0) pos: vec3f) -> WaterOut {
  let wp = vec3f(pos.x, 1.30, pos.z);
  var o: WaterOut;
  o.clip = G.viewProj * vec4f(wp, 1.0);
  o.wpos = wp;
  return o;
}

@fragment fn fsWater(inp: WaterOut) -> @location(0) vec4f {
  let p = inp.wpos;
  let d = pondD(p.x, p.z);
  if (d < 0.022) {
    discard;
  }
  let t = G.params.x;
  let ph1 = p.x * 6.3 + t * 1.15 + p.z * 1.9;
  let ph2 = p.z * 9.5 - t * 1.55 + p.x * 2.7;
  let ph3 = (p.x + p.z) * 18.0 + t * 2.3;
  let ph4 = p.x * 27.0 - p.z * 16.0 + t * 3.2;
  let wx = cos(ph1) * 3.15 + cos(ph2) * 0.81 + cos(ph3) * 2.16 + cos(ph4) * 1.11;
  let wz = cos(ph1) * 0.95 - cos(ph2) * 2.85 + cos(ph3) * 2.16 - cos(ph4) * 0.65;
  let n = normalize(vec3f(-wx * 0.025, 1.0, -wz * 0.025));
  let V = normalize(G.camPos.xyz - p);
  let L = normalize(G.sunDir.xyz);
  let nv = max(dot(n, V), 0.0);
  let fres = 0.03 + 0.97 * pow(1.0 - nv, 5.0);

  let bd = clamp(d, 0.0, 1.0);
  let bottom = 0.955 - 0.022 * smoothstep(0.0, 0.75, bd) - 0.006 * sin(p.x * 7.0 + 1.0) * cos(p.z * 6.2);
  let depth = clamp(1.30 - bottom, 0.0, 0.5);
  let shallow = vec3f(0.036, 0.31, 0.21);
  let deep = vec3f(0.008, 0.125, 0.088);
  var body = mix(shallow, deep, smoothstep(0.03, 0.40, depth));

  let caust = fbm2(vec2f(p.x * 5.2 + t * 0.08, p.z * 5.2 - t * 0.06) + n.xz * 2.5);
  let caust2 = fbm2(vec2f(p.x * 11.0 - t * 0.05, p.z * 11.0 + t * 0.04));
  body += vec3f(0.10, 0.24, 0.15) * smoothstep(0.48, 0.8, caust) * 0.42;
  body += vec3f(0.07, 0.16, 0.10) * pow(max(caust2 * 1.35 - 0.35, 0.0), 3.0) * 0.72;
  body *= 0.85 + 0.22 * max(dot(n, L), 0.0);

  let R = reflect(-V, n);
  let ry = clamp(R.y, 0.0, 1.0);
  var refl = mix(G.skyHorizon.rgb * 0.86, G.skyZenith.rgb * 0.92, pow(ry, 0.62));
  refl = mix(refl, vec3f(0.20, 0.46, 0.36) * (0.45 + 0.55 * G.sunDir.w), 0.38);
  refl += G.skyHorizon.rgb * 0.16 * exp(-ry * 8.0);
  let rl = max(dot(R, L), 0.0);
  let spec = pow(rl, 240.0) * 3.8 + pow(rl, 28.0) * 0.22;
  refl += G.sunColor.rgb * spec * (0.25 + 0.75 * G.sunDir.w) * 0.8;
  let H = normalize(L + V);
  let sparkle = pow(max(dot(n, H), 0.0), 420.0) * 1.6;

  var col = mix(body, refl, clamp(fres * 0.64 + 0.028, 0.0, 0.88));
  col += G.sunColor.rgb * sparkle * G.sunDir.w * 0.75;

  let edge = smoothstep(0.022, 0.13, d);
  let shore = 1.0 - smoothstep(0.022, 0.085, d);
  col = mix(col, shallow * 1.15, shore * 0.20);
  let glint = pow(max(noise3(vec3f(p.x * 30.0, t * 0.9, p.z * 30.0)) - 0.58, 0.0) * 2.4, 6.0);
  col += G.sunColor.rgb * glint * 0.10 * G.sunDir.w * fres * 2.0;

  col = applyFog(col, p);
  let alpha = mix(0.76, 0.90, fres) * edge;
  return vec4f(finalize(col), alpha);
}

// ------------------------------------------------------------
//  Water volume faces at the sliced edges
// ------------------------------------------------------------
struct CutOut {
  @builtin(position) clip: vec4f,
  @location(0) wpos: vec3f,
  @location(1) uv: vec2f,
}

@vertex fn vsWaterCut(@location(0) pos: vec3f, @location(1) uv: vec2f) -> CutOut {
  var o: CutOut;
  o.clip = G.viewProj * vec4f(pos, 1.0);
  o.wpos = pos;
  o.uv = uv;
  return o;
}

@fragment fn fsWaterCut(inp: CutOut) -> @location(0) vec4f {
  let t = G.params.x;
  let h = clamp(inp.uv.y, 0.0, 1.0);
  let s = inp.uv.x;
  let swirl = fbm2(vec2f(s * 4.2 + t * 0.018, h * 2.4 - t * 0.01));
  let swirl2 = fbm2(vec2f(s * 9.0 - t * 0.02, h * 5.0 + swirl * 1.6));
  var col = mix(vec3f(0.010, 0.10, 0.085), vec3f(0.075, 0.40, 0.285), smoothstep(0.0, 1.0, h));
  col = mix(col, vec3f(0.34, 0.72, 0.55), smoothstep(0.55, 0.86, swirl) * 0.34);
  col = mix(col, vec3f(0.035, 0.24, 0.20), smoothstep(0.5, 0.8, swirl2) * 0.38);
  let vein = pow(clamp(1.0 - abs(swirl * 2.0 - 1.0) * 2.6, 0.0, 1.0), 5.0);
  col = mix(col, vec3f(0.52, 0.82, 0.68), vein * 0.25);
  col += vec3f(0.15, 0.25, 0.2) * smoothstep(0.9, 1.0, h) * 0.6;
  col *= 0.78 + 0.3 * h;
  col = applyFog(col, inp.wpos);
  let alpha = mix(0.93, 0.84, smoothstep(0.0, 1.0, h));
  return vec4f(finalize(col), alpha);
}

// ------------------------------------------------------------
//  Instanced willow leaves
// ------------------------------------------------------------
@vertex fn vsLeaf(
  @location(0) base: vec2f,
  @location(1) instPos: vec3f,
  @location(2) instColor: vec3f,
  @location(3) instParams: vec4f,
  @location(4) instExtra: vec4f
) -> FsIn {
  let yaw = instParams.x;
  let len = instParams.y;
  let phase = instParams.z;
  let sway = instParams.w;
  let width = instExtra.x;
  let tilt = instExtra.y;
  let hang = clamp(instExtra.z, 0.0, 1.0);
  let variation = instExtra.w;

  var lp = vec3f(base.x * width, -base.y * len, (base.x * base.x) * width * 0.45);
  let ct = cos(tilt);
  let st = sin(tilt);
  let x1 = lp.x * ct - lp.y * st;
  let y1 = lp.x * st + lp.y * ct;
  let cy = cos(yaw);
  let sy = sin(yaw);
  let wx = x1 * cy + lp.z * sy;
  let wz = -x1 * sy + lp.z * cy;
  var wp = instPos + vec3f(wx, y1, wz);

  let T = G.params.x;
  let w1 = sin(T * 1.2 + phase) * 0.62 + sin(T * 2.15 + phase * 1.9 + instPos.x * 1.3) * 0.38;
  let w2 = sin(T * 1.05 + phase * 0.72 + 1.3) * 0.60 + sin(T * 1.95 + phase * 1.27 + instPos.z) * 0.40;
  let wf = pow(hang, 1.4);
  wp.x += (w1 * 0.08 + 0.035) * sway * wf;
  wp.z += w2 * 0.055 * sway * wf;
  wp.y += sin(T * 1.65 + phase * 1.1) * 0.018 * sway * wf;

  let nn = normalize(vec3f(sy, 0.12, cy));
  let clip = G.viewProj * vec4f(wp, 1.0);
  return makeIn(wp, nn, instColor, variation, vec4f(0.52, 0.0, 14.0, 1.0), vec2f(base.x * 0.5 + 0.5, base.y), clip);
}

// ------------------------------------------------------------
//  Instanced falling lotus petals
// ------------------------------------------------------------
@vertex fn vsPetal(
  @location(0) base: vec2f,
  @location(1) pPosPeriod: vec4f,
  @location(2) pColorSize: vec4f,
  @location(3) pMotion: vec4f
) -> FsIn {
  let T = G.params.x;
  let life = fract(T / max(pPosPeriod.w, 1.0) + pMotion.x);
  let y = mix(pPosPeriod.y, 1.318, pow(life, 1.15));
  let ox = sin(T * 0.55 + pMotion.x * 17.0) * 0.14 + (life - 0.5) * pMotion.y + sin(life * 7.0 + pMotion.x * 23.0) * 0.035;
  let oz = cos(T * 0.47 + pMotion.x * 13.0) * 0.10 + (life - 0.5) * pMotion.y * 0.55 + cos(life * 6.0 + pMotion.x * 19.0) * 0.035;
  let center = vec3f(pPosPeriod.x + ox, y, pPosPeriod.z + oz);
  let size = pColorSize.w;

  let lp = vec3f(base.x * size * 0.62, (base.x * base.x * 0.35 - 0.12) * size, (base.y - 0.5) * size * 1.4);
  let ax = T * 1.6 + pMotion.x * 31.0;
  let ay = T * 0.9 + pMotion.x * 17.0 + life * 4.0;
  let az = pMotion.z * T + pMotion.w * 6.28;
  let cx = cos(ax);
  let sx = sin(ax);
  let x1 = lp.x;
  let y1 = lp.y * cx - lp.z * sx;
  let z1 = lp.y * sx + lp.z * cx;
  let cz = cos(az);
  let sz = sin(az);
  let x2 = x1 * cz - y1 * sz;
  let y2 = x1 * sz + y1 * cz;
  let cy = cos(ay);
  let sy = sin(ay);
  let x3 = x2 * cy + z1 * sy;
  let z3 = -x2 * sy + z1 * cy;

  let fade = smoothstep(0.0, 0.035, life) * smoothstep(1.0, 0.94, life);
  let wp = center + vec3f(x3, y2, z3) * fade;
  let n = normalize(vec3f(sy * 0.6, 1.0, cy * 0.5));
  let col = pColorSize.rgb * (0.9 + 0.22 * pMotion.x);
  let clip = G.viewProj * vec4f(wp, 1.0);
  return makeIn(wp, n, col, pMotion.x, vec4f(0.5, 0.0, 15.0, 1.0), vec2f(base.x * 0.5 + 0.5, base.y), clip);
}

// ------------------------------------------------------------
//  Instanced koi
// ------------------------------------------------------------
struct FishIn {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) aux: f32,
  @location(4) mprops: vec4f,
  @location(5) uv: vec2f,
  @location(6) fPosSize: vec4f,
  @location(7) fOrient: vec4f,
  @location(8) fColA: vec4f,
  @location(9) fColB: vec4f,
}

@vertex fn vsFish(v: FishIn) -> FsIn {
  let p = v.pos;
  let T = G.params.x;
  let body = p.x;
  let tailW = clamp(0.5 - body, 0.0, 1.2);
  let wave = sin(v.fOrient.z + T * 5.6 - body * 3.4) * v.fOrient.w * (0.25 + tailW * 1.05);
  var lp = vec3f(p.x, p.y, p.z + wave);

  let pitch = v.fOrient.y;
  let cp = cos(pitch);
  let sp = sin(pitch);
  let x1 = lp.x * cp - lp.y * sp;
  let y1 = lp.x * sp + lp.y * cp;
  let yaw = v.fOrient.x;
  let cy = cos(yaw);
  let sy = sin(yaw);
  let wx = x1 * cy + lp.z * sy;
  let wz = -x1 * sy + lp.z * cy;
  let wp = v.fPosSize.xyz + vec3f(wx, y1, wz) * v.fPosSize.w;

  let topness = clamp(v.aux, 0.0, 1.0);
  let pat = 0.5 + 0.5 * sin(p.x * 12.0 + p.z * 7.0 + v.fColB.w) * sin(p.x * 5.0 - p.z * 4.0 + 1.2);
  let mask = clamp(topness * (0.35 + pat * 1.1) + (1.0 - topness) * (0.08 + 0.22 * pat), 0.0, 1.0);
  let col = mix(v.fColA.rgb, v.fColB.rgb, mask);

  let n0 = v.normal;
  let nx = n0.x * cp - n0.y * sp;
  let ny = n0.x * sp + n0.y * cp;
  let nn = normalize(vec3f(nx * cy + n0.z * sy, ny, -nx * sy + n0.z * cy));
  let clip = G.viewProj * vec4f(wp, 1.0);
  return makeIn(wp, nn, col, mask, vec4f(0.26, 0.0, 16.0, 1.0), v.uv, clip);
}

// ------------------------------------------------------------
//  Instanced ripples
// ------------------------------------------------------------
struct RippleOut {
  @builtin(position) clip: vec4f,
  @location(0) local: vec2f,
  @location(1) age: f32,
  @location(2) seed: f32,
  @location(3) strength: f32,
  @location(4) thick: f32,
}

@vertex fn vsRipple(
  @builtin(vertex_index) vi: u32,
  @location(0) center: vec2f,
  @location(1) rparams: vec4f,
  @location(2) rextra: vec2f
) -> RippleOut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let q = corners[vi];
  let age = rparams.x;
  let rad = rparams.y * (0.15 + 0.85 * age);
  let ang = atan2(q.y, q.x);
  let wob = 1.0 + 0.022 * sin(ang * 5.0 + rparams.w * 23.0);
  let wp = vec3f(center.x + q.x * rad * wob, 1.3065, center.y + q.y * rad * wob);
  var o: RippleOut;
  o.clip = G.viewProj * vec4f(wp, 1.0);
  o.local = q;
  o.age = age;
  o.seed = rparams.w;
  o.strength = rparams.z;
  o.thick = rextra.x;
  return o;
}

@fragment fn fsRipple(inp: RippleOut) -> @location(0) vec4f {
  let r = length(inp.local);
  let ang = atan2(inp.local.y, inp.local.x);
  let wob = 0.024 * sin(ang * 6.0 + inp.seed * 17.0 + inp.age * 7.0) + 0.012 * sin(ang * 11.0 - inp.seed * 9.0);
  let r0 = 0.82 + wob;
  let ring1 = smoothstep(inp.thick, 0.0, abs(r - r0));
  let ring2 = smoothstep(inp.thick * 0.72, 0.0, abs(r - (r0 - 0.19))) * 0.42;
  let ring3 = smoothstep(inp.thick * 0.55, 0.0, abs(r - (r0 - 0.34))) * 0.20;
  let fade = pow(1.0 - inp.age, 1.35) * smoothstep(0.0, 0.07, inp.age) * smoothstep(1.0, 0.92, r);
  let a = clamp((ring1 + ring2 + ring3) * fade * inp.strength * 0.62, 0.0, 0.8);
  let lit = 0.35 + 0.65 * max(dot(normalize(G.sunDir.xyz), vec3f(0.0, 1.0, 0.0)), 0.0);
  var col = vec3f(0.80, 0.93, 0.86) * (0.72 + 0.28 * lit);
  col += G.skyHorizon.rgb * 0.35;
  return vec4f(finalize(col * 1.2), a);
}

// ------------------------------------------------------------
//  Camera-facing morning mist puffs
// ------------------------------------------------------------
struct MistOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) mistData: vec4f,
}

@vertex fn vsMist(
  @builtin(vertex_index) vi: u32,
  @location(0) mpos: vec3f,
  @location(1) mparams: vec4f,
  @location(2) mextra: vec4f
) -> MistOut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0)
  );
  let q = corners[vi];
  let t = G.params.x;
  let drift = vec2f(sin(t * 0.07 * mparams.w + mparams.x) * 0.26, cos(t * 0.055 * mparams.w + mparams.x * 1.3) * 0.18);
  let c = mpos + vec3f(drift.x, mparams.z * 0.04 * sin(t * 0.11 + mparams.x), drift.y);
  let wp = c + G.camRight.xyz * (q.x * mparams.y) + G.camUp.xyz * (q.y * mparams.z);
  var o: MistOut;
  o.clip = G.viewProj * vec4f(wp, 1.0);
  o.uv = q;
  o.mistData = vec4f(mparams.x, mextra.x, mparams.w, mextra.y);
  return o;
}

@fragment fn fsMist(inp: MistOut) -> @location(0) vec4f {
  let t = G.params.x;
  let q = inp.uv;
  let rr = length(q * vec2f(1.0, 0.92));
  let base = smoothstep(1.0, 0.18, rr);
  let n1 = fbm2(vec2f(q.x * 1.5 + inp.mistData.x * 3.0 + t * 0.035 * inp.mistData.z, q.y * 1.18 + inp.mistData.w * 5.0));
  let n2 = fbm2(vec2f(q.x * 3.1 - t * 0.025 + inp.mistData.w, q.y * 2.4 + 4.0));
  let mask = smoothstep(0.35, 0.78, n1 * 0.65 + n2 * 0.45);
  let a = base * mask * inp.mistData.y * (0.35 + 0.65 * G.mistColor.w);
  let sunL = pow(max(dot(normalize(G.sunDir.xyz), vec3f(0.0, 1.0, 0.0)), 0.0), 2.0);
  let col = G.mistColor.rgb + G.sunColor.rgb * sunL * G.sunDir.w * 0.08 + vec3f(0.03, 0.025, 0.02) * inp.mistData.w;
  return vec4f(finalize(col), clamp(a * 0.68, 0.0, 0.38));
}
