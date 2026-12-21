// ============================================================
//  04 · Living simulation, camera, light schedule & interface
// ============================================================
const SHICHEN = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const BOAT_TOTAL = 64;
const BOAT_STAGES = [
  { id: 'dock', name: '靠岸', mood: '泊岸 · 柳影入舟', t0: 0, t1: 6 },
  { id: 'launch', name: '启航', mood: '启航 · 推开水色', t0: 6, t1: 13 },
  { id: 'bridge', name: '穿桥', mood: '穿桥 · 舟过三孔', t0: 13, t1: 23 },
  { id: 'tour', name: '绕池', mood: '绕池 · 锦鳞随行', t0: 23, t1: 42 },
  { id: 'return', name: '返岸', mood: '返岸 · 穿柳归来', t0: 42, t1: 58 },
  { id: 'moor', name: '靠岸', mood: '靠岸 · 系缆歇息', t0: 58, t1: 64 },
];
const STAGE_JUMPS = { dock: 0.25, launch: 6.1, bridge: 17.2, tour: 24.0, return: 42.4 };
const VIEW_ORDER = ['panorama', 'shore', 'gate', 'cut'];
const ICON_PAUSE = '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>';
const ICON_PLAY = '<path d="M8 5.2v13.6L19 12Z"/>';

// ---------- morning-to-moonlight palettes (sRGB hex → linear) ----------
const ENV_RAW = [
  { h: 0.0, zen: '#08131f', hor: '#182b3a', sun: '#a7c1f0', sunI: .30, amb: '#708db8', ambI: .42, gnd: '#222b2d', fog: '#213744', fogD: .011, mist: '#91a9bc', mistS: .58, exp: 1.22, stars: .90, night: 1.0, lamp: 1.55, shadow: .62 },
  { h: 4.6, zen: '#243a55', hor: '#b78e8b', sun: '#ffb58c', sunI: .55, amb: '#99a8c0', ambI: .54, gnd: '#3a3b38', fog: '#b6a3a4', fogD: .018, mist: '#c5bcc2', mistS: .72, exp: 1.10, stars: .30, night: .72, lamp: 1.30, shadow: .60 },
  { h: 5.8, zen: '#5b86ae', hor: '#f2b998', sun: '#ffc294', sunI: 1.85, amb: '#b7c0cb', ambI: .74, gnd: '#5c5c54', fog: '#e7ccba', fogD: .021, mist: '#e6d4ca', mistS: .95, exp: 1.04, stars: 0, night: .24, lamp: .78, shadow: .80 },
  { h: 7.1, zen: '#568ab6', hor: '#f3cfb2', sun: '#ffd2a4', sunI: 2.62, amb: '#aac3d2', ambI: .94, gnd: '#62675b', fog: '#e5d8c7', fogD: .017, mist: '#e1e9e4', mistS: .90, exp: 1.01, stars: 0, night: .05, lamp: .45, shadow: .86 },
  { h: 12.0, zen: '#2d73b4', hor: '#a6d0ea', sun: '#fff0d6', sunI: 3.05, amb: '#a8c8e0', ambI: 1.02, gnd: '#66705e', fog: '#bdd8e8', fogD: .006, mist: '#e4ece9', mistS: .22, exp: .93, stars: 0, night: 0, lamp: 0, shadow: .95 },
  { h: 16.4, zen: '#4a86b6', hor: '#f1d6aa', sun: '#ffd39c', sunI: 2.82, amb: '#b8c7cc', ambI: .92, gnd: '#6b6654', fog: '#e6d7bd', fogD: .009, mist: '#e8e0d0', mistS: .34, exp: .97, stars: 0, night: 0, lamp: .05, shadow: .90 },
  { h: 18.2, zen: '#4a5d88', hor: '#f39a72', sun: '#ff9d6b', sunI: 1.92, amb: '#b29ca6', ambI: .68, gnd: '#524c48', fog: '#dda68f', fogD: .015, mist: '#e6b9a2', mistS: .56, exp: 1.03, stars: .05, night: .30, lamp: .85, shadow: .75 },
  { h: 19.5, zen: '#1d2d4d', hor: '#8e5f79', sun: '#ff9a75', sunI: .62, amb: '#7e86ab', ambI: .50, gnd: '#2e3139', fog: '#695d76', fogD: .014, mist: '#8d8ca8', mistS: .52, exp: 1.12, stars: .42, night: .76, lamp: 1.35, shadow: .55 },
  { h: 21.2, zen: '#081522', hor: '#17293b', sun: '#b1c5f0', sunI: .32, amb: '#7892bd', ambI: .42, gnd: '#232c2d', fog: '#1f3442', fogD: .011, mist: '#90a9bd', mistS: .58, exp: 1.21, stars: .92, night: 1.0, lamp: 1.55, shadow: .62 },
  { h: 24.0, zen: '#08131f', hor: '#182b3a', sun: '#a7c1f0', sunI: .30, amb: '#708db8', ambI: .42, gnd: '#222b2d', fog: '#213744', fogD: .011, mist: '#91a9bc', mistS: .58, exp: 1.22, stars: .90, night: 1.0, lamp: 1.55, shadow: .62 },
];
const ENV_KEYS = ENV_RAW.map((k) => ({
  h: k.h, zenith: hex(k.zen), horizon: hex(k.hor), sunColor: hex(k.sun), ambientSky: hex(k.amb),
  ambientGround: hex(k.gnd), fogColor: hex(k.fog), mistColor: hex(k.mist),
  sunI: k.sunI * .92, ambI: k.ambI * .92, fogD: k.fogD * .72, mistS: k.mistS * .82, exp: k.exp * .80, stars: k.stars, night: k.night, lamp: k.lamp, shadow: k.shadow,
}));
// ---- sun & moon journeys across the painted sky backdrop ----
const SKY_SHIFT = 0.30;          // must match `hy = y + 0.30` in fsSky
// Horizontal heading in our (cos h, ·, sin h) convention that the panorama camera faces.
// (The camera sits at target + dist·(sin yaw, ·, cos yaw), so heading = -yaw - π/2.)
const SKY_AZ = -CAM_PRESETS.panorama.yaw - Math.PI / 2;
const SUNRISE_HOUR = 5.7, SUNSET_HOUR = 19.0;
const MOONRISE_HOUR = 18.6, MOONSET_HOUR = 24 + 5.8;
const DAY_JUMP_HOUR = 7.4, NIGHT_JUMP_HOUR = 22.0;
const SUN_ARC = { az: SKY_AZ + .05, sweep: 1.04, base: .045, peak: .120 };
const MOON_ARC = { az: SKY_AZ + .04, sweep: 1.08, base: .055, peak: .115 };
function skyDirFromArc(azOff, hy) {
  // mirrored art-directed arc: painted elevation is compressed into the visible sky band
  const yr = hy - SKY_SHIFT, ce = Math.cos(yr);
  return V3.norm([ce * Math.cos(azOff), Math.sin(yr), ce * Math.sin(azOff)]);
}
function lightDirFromArc(azOff, elev) {
  return V3.norm([Math.cos(elev) * Math.cos(azOff), Math.sin(elev), Math.cos(elev) * Math.sin(azOff)]);
}
function celestialState(hour) {
  const h = ((hour % 24) + 24) % 24;
  // The sun rises in the east (right) at dawn, peaks beside the pavilion, and sets in the west (left).
  const uS = (h - SUNRISE_HOUR) / (SUNSET_HOUR - SUNRISE_HOUR);
  const sIn = clamp(uS, 0, 1);
  const sunVis = smoothstep(0, .055, uS) * (1 - smoothstep(.945, 1, uS));
  const sArc = Math.pow(Math.max(0, Math.sin(Math.PI * sIn)), .9);
  const sOff = SUN_ARC.az + (.5 - sIn) * SUN_ARC.sweep;
  const sunSky = skyDirFromArc(sOff, SUN_ARC.base + SUN_ARC.peak * sArc);
  const sElev = Math.max(.12, Math.pow(Math.sin(Math.PI * sIn), 1.25) * .92);
  // Keep the diorama's near side gently lit: the key light follows the same east→west
  // swing but comes from behind the viewer's shoulder rather than back-lighting every facade.
  const sunLight = lightDirFromArc(SUN_ARC.az + Math.PI + (.5 - sIn) * 1.24, sElev);
  // The moon keeps its own east-to-west watch through the night (18:36 → 05:48 next day).
  const hm = h < 12 ? h + 24 : h;
  const uM = (hm - MOONRISE_HOUR) / (MOONSET_HOUR - MOONRISE_HOUR);
  const mIn = clamp(uM, 0, 1);
  const moonVis = smoothstep(0, .06, uM) * (1 - smoothstep(.94, 1, uM));
  const mArc = Math.pow(Math.max(0, Math.sin(Math.PI * mIn)), .9);
  const mOff = MOON_ARC.az + (.5 - mIn) * MOON_ARC.sweep;
  const moonSky = skyDirFromArc(mOff, MOON_ARC.base + MOON_ARC.peak * mArc);
  const mElev = Math.max(.22, Math.sin(Math.PI * mIn) * .76 + .06);
  const moonLight = lightDirFromArc(MOON_ARC.az + Math.PI + (.5 - mIn) * 1.20, mElev);
  return { sunSky, sunVis, sunLight, moonSky, moonVis, moonLight, uS, uM, sIn, mIn };
}
function sampleEnv(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < ENV_KEYS.length - 2 && h >= ENV_KEYS[i + 1].h) i++;
  const a = ENV_KEYS[i], b = ENV_KEYS[i + 1];
  const t = easeInOut(clamp((h - a.h) / (b.h - a.h), 0, 1));
  const env = {
    hour: h, nightMix: lerp(a.night, b.night, t), lanternPower: lerp(a.lamp, b.lamp, t), stars: lerp(a.stars, b.stars, t),
    sunIntensity: lerp(a.sunI, b.sunI, t), ambientStrength: lerp(a.ambI, b.ambI, t), fogDensity: lerp(a.fogD, b.fogD, t),
    mistStrength: lerp(a.mistS, b.mistS, t), exposure: lerp(a.exp, b.exp, t), shadowStrength: lerp(a.shadow, b.shadow, t),
    zenith: V3.lerp(a.zenith, b.zenith, t), horizon: V3.lerp(a.horizon, b.horizon, t), sunColor: V3.lerp(a.sunColor, b.sunColor, t),
    ambientSky: V3.lerp(a.ambientSky, b.ambientSky, t), ambientGround: V3.lerp(a.ambientGround, b.ambientGround, t),
    fogColor: V3.lerp(a.fogColor, b.fogColor, t), mistColor: V3.lerp(a.mistColor, b.mistColor, t),
  };
  const cel = celestialState(h);
  const moonMix = smoothstep(.30, .78, env.nightMix);
  env.sunDir = V3.norm(V3.lerp(cel.sunLight, cel.moonLight, moonMix));
  env.sunSkyDir = cel.sunSky; env.sunVis = cel.sunVis;
  env.moonSkyDir = cel.moonSky; env.moonVis = cel.moonVis;
  env.sunPhase = cel.uS; env.moonPhase = cel.uM;
  env.dayFrac = h / 24;
  return env;
}
function timeInfo(hour) {
  const h = ((hour % 24) + 24) % 24;
  const idx = Math.floor(((h + 1) % 24) / 2) % 12;
  let phase, meta;
  if (h < 4.4) { phase = '月夜'; meta = '长夜静谧，月照池心'; }
  else if (h < 5.7) { phase = '破晓'; meta = '东方既白，灯影未歇'; }
  else if (h < 8.2) { phase = '晨雾'; meta = '晨雾初开'; }
  else if (h < 11.2) { phase = '晴光'; meta = '晴光入林'; }
  else if (h < 14.2) { phase = '午荫'; meta = '午荫正浓'; }
  else if (h < 17.2) { phase = '斜阳'; meta = '柳影西斜'; }
  else if (h < 18.7) { phase = '暮色'; meta = '暮色四合'; }
  else if (h < 20.6) { phase = '灯初上'; meta = '灯火初上'; }
  else { phase = '月夜'; meta = '月照方寸'; }
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60 + 1e-6);
  return { cn: `${SHICHEN[idx]}时 · ${phase}`, meta, hhmm: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` };
}
function stageFor(t) {
  t = ((t % BOAT_TOTAL) + BOAT_TOTAL) % BOAT_TOTAL;
  for (const s of BOAT_STAGES) if (t >= s.t0 && t < s.t1) return s;
  return BOAT_STAGES[0];
}

// ---------- boat route timing ----------
function boatUAt(t, route) {
  t = ((t % BOAT_TOTAL) + BOAT_TOTAL) % BOAT_TOTAL;
  const uM = route.uM, uC = route.uC1;
  if (t < 6) return 0;
  if (t < 13) return lerp(0, Math.max(.001, uM - .050), easeInOut((t - 6) / 7));
  if (t < 23) return lerp(uM - .050, uM + .055, easeInOut((t - 13) / 10));
  if (t < 42) return lerp(uM + .055, uC - .045, easeInOut((t - 23) / 19));
  if (t < 58) return lerp(uC - .045, 1, easeInOut((t - 42) / 16));
  return 0;
}

// ---------- koi schools ----------
const FISH_COUNT = 24;
const SCHOOL_SIZE = 8;
const SCHOOLS = [
  { cx: -.55, cz: 1.05, rx: .60, rz: .50, speed: .26, phase: .5, dir: 1, wob: .045 },
  { cx: -.30, cz: .35, rx: 1.25, rz: .70, speed: .18, phase: 2.2, dir: -1, wob: .09 },
  { cx: -.45, cz: 1.55, rx: .56, rz: .31, speed: .32, phase: 4.1, dir: 1, wob: .04 },
];
const FISH_PATTERNS = [
  { a: hex('#f7eedc'), b: hex('#e54b2a') }, // 丹顶朱砂
  { a: hex('#ffe6a6'), b: hex('#f18e25') }, // 黄金
  { a: hex('#eae3d4'), b: hex('#242a2c') }, // 墨龙
  { a: hex('#fff3df'), b: hex('#d95731') }, // 三色
  { a: hex('#ffe9c7'), b: hex('#ff8f38') }, // 橙白
  { a: hex('#f5f0e6'), b: hex('#cf9e52') }, // 白金
];
const PIER_OBSTACLES = [[-.494, 1.080], [.324, .480]];
function makeFish() {
  const rng = mulberry32(34811);
  const R = (a = 0, b = 1) => a + (b - a) * rng();
  const list = [];
  const mainSchemes = [0, 1, 4];
  for (let i = 0; i < FISH_COUNT; i++) {
    const school = Math.floor(i / SCHOOL_SIZE);
    const s = SCHOOLS[school];
    const seed = R();
    const size = R(.82, 1.20);
    let x = s.cx + R(-.32, .32), z = s.cz + R(-.26, .26);
    if (pondD(x, z) < .22) { x = -.45 + R(-.2, .2); z = .85 + R(-.2, .2); }
    const ang = R(0, TAU);
    const scheme = (i % SCHOOL_SIZE < 5) ? mainSchemes[school] : Math.floor(R(0, FISH_PATTERNS.length));
    list.push({
      school, seed, size, x, z, vx: Math.cos(ang) * .18, vz: Math.sin(ang) * .18, yaw: ang,
      scheme, patternSeed: R(0, 1), patternScale: R(3.5, 8.5), speedJit: R(.85, 1.15), phase: R(0, TAU),
      bend: R(.19, .30), rippleTimer: R(1.5, 5.5),
    });
  }
  return list;
}
function schoolAnchor(s, t, seed) {
  const a = s.phase + t * s.speed * s.dir;
  return [s.cx + Math.cos(a) * s.rx + Math.sin(a * 2.3 + seed) * s.wob, s.cz + Math.sin(a) * s.rz + Math.cos(a * 1.7 + seed) * s.wob];
}
function updateFish(fish, fishBuf, state, dt, t) {
  const feed = state.feedActive, fx = state.feedPos[0], fz = state.feedPos[1];
  for (let i = 0; i < fish.length; i++) {
    const f = fish[i];
    let tx, tz;
    if (feed) {
      const r = .055 + .24 * f.seed, ang = t * .85 * (i % 2 ? 1 : -1) + f.seed * TAU;
      tx = fx + Math.cos(ang) * r; tz = fz + Math.sin(ang) * r * .72;
    } else {
      const s = SCHOOLS[f.school];
      const anchor = schoolAnchor(s, t, f.school * 1.7 + .9);
      const spread = .24 + .13 * f.seed, ang = t * (.22 + f.seed * .32) * (f.school % 2 ? -1 : 1) + f.seed * TAU;
      tx = anchor[0] + Math.cos(ang) * spread; tz = anchor[1] + Math.sin(ang) * spread * .8;
    }
    let dx = tx - f.x, dz = tz - f.z;
    f.tx = tx; f.tz = tz;
    const dl = Math.hypot(dx, dz) || 1;
    const maxSpd = (feed ? .60 : .34 + .15 * f.seed) * f.speedJit;
    const steer = 1 - Math.exp(-dt * 2.15);
    f.vx += (dx / dl * maxSpd - f.vx) * steer;
    f.vz += (dz / dl * maxSpd - f.vz) * steer;
    // keep away from the banks (climb the analytic pond field)
    const d0 = pondD(f.x, f.z);
    if (d0 < .27) {
      const e = .07;
      const gx = pondD(f.x + e, f.z) - pondD(f.x - e, f.z), gz = pondD(f.x, f.z + e) - pondD(f.x, f.z - e);
      const gl = Math.hypot(gx, gz) || 1, push = (.27 - d0) * 9.5 * dt;
      f.vx += gx / gl * push; f.vz += gz / gl * push;
    }
    // avoid stone piers
    for (const [px, pz] of PIER_OBSTACLES) {
      const ox = f.x - px, oz = f.z - pz, od = Math.hypot(ox, oz);
      if (od < .40) { const pl = (.40 - od) * 8.5 * dt; f.vx += ox / (od || 1) * pl; f.vz += oz / (od || 1) * pl; }
    }
    // gentle separation between koi
    for (let j = i + 1; j < fish.length; j++) {
      const g2 = fish[j], sx = f.x - g2.x, sz = f.z - g2.z, sd = Math.hypot(sx, sz);
      if (sd > .001 && sd < .19) {
        const pl = (.19 - sd) * 2.4 * dt;
        f.vx += sx / sd * pl; f.vz += sz / sd * pl; g2.vx -= sx / sd * pl; g2.vz -= sz / sd * pl;
      }
    }
    const sp = Math.hypot(f.vx, f.vz), cap = feed ? .80 : .52;
    if (sp > cap) { f.vx *= cap / sp; f.vz *= cap / sp; }
    else if (sp < .055) { f.vx += Math.cos(f.seed * 31 + t) * .06; f.vz += Math.sin(f.seed * 31 + t) * .06; }
    // the water field continues past the cut faces — keep every koi inside the block
    const cutLimit = BLOCK - .25;
    if (f.x > cutLimit) f.vx -= (f.x - cutLimit) * 14 * dt;
    if (f.x < -cutLimit) f.vx += (-cutLimit - f.x) * 14 * dt;
    if (f.z > cutLimit) f.vz -= (f.z - cutLimit) * 14 * dt;
    if (f.z < -cutLimit) f.vz += (-cutLimit - f.z) * 14 * dt;
    const inWater = (x, z) => pondD(x, z) > .055 && Math.abs(x) < cutLimit && Math.abs(z) < cutLimit;
    const sp2 = Math.hypot(f.vx, f.vz) || 1, lim = Math.min(sp2, .55) * dt + .012;
    const nx = f.x + f.vx / sp2 * lim, nz = f.z + f.vz / sp2 * lim;
    if (inWater(nx, nz)) { f.x = nx; f.z = nz; }
    else {
      if (inWater(nx, f.z)) f.x = nx; else f.vx *= -.55;
      if (inWater(f.x, nz)) f.z = nz; else f.vz *= -.55;
    }
    const targetYaw = Math.atan2(-f.vz, f.vx);
    let dy = targetYaw - f.yaw;
    while (dy > Math.PI) dy -= TAU;
    while (dy < -Math.PI) dy += TAU;
    f.yaw += dy * (1 - Math.exp(-dt * 6.0));
    // occasional tiny rise / ripple at the surface
    f.rippleTimer -= dt;
    if (f.rippleTimer <= 0) {
      f.rippleTimer = 3.5 + RIPPLE_RNG() * 5.5;
      if (pondD(f.x, f.z) > .16) RIPPLE_FN(f.x + Math.cos(f.seed * 20) * .08, f.z + Math.sin(f.seed * 20) * .08, { maxR: .15 + RIPPLE_RNG() * .10, life: 2.3, strength: .20 + RIPPLE_RNG() * .12, thick: .13 });
    }
    // pack 16 floats
    const o = i * 16;
    const y = 1.040 + .032 * (1.08 - f.size) + .026 * Math.sin(t * .56 + f.seed * 19) + (feed ? .028 : 0);
    fishBuf[o] = f.x; fishBuf[o + 1] = y; fishBuf[o + 2] = f.z; fishBuf[o + 3] = f.size * .44;
    fishBuf[o + 4] = f.yaw; fishBuf[o + 5] = .045 * Math.sin(t * 1.3 + f.seed * 13); fishBuf[o + 6] = f.phase + t * .25; fishBuf[o + 7] = f.bend;
    const pat = FISH_PATTERNS[f.scheme];
    fishBuf[o + 8] = pat.a[0]; fishBuf[o + 9] = pat.a[1]; fishBuf[o + 10] = pat.a[2]; fishBuf[o + 11] = f.patternSeed * 6.283;
    fishBuf[o + 12] = pat.b[0]; fishBuf[o + 13] = pat.b[1]; fishBuf[o + 14] = pat.b[2]; fishBuf[o + 15] = f.patternScale;
  }
}
let RIPPLE_RNG = mulberry32(45201);
let RIPPLE_FN = () => {};

// ---------- ripples ----------
class RippleField {
  constructor() { this.list = []; this.buf = new Float32Array(MAX_RIPPLES * 8); this.count = 0; }
  spawn(x, z, opts = {}) {
    if (pondD(x, z) < .018) return false;
    if (this.list.length >= MAX_RIPPLES) {
      // retire the oldest active ripple
      let oldest = 0, best = -1;
      for (let i = 0; i < this.list.length; i++) { const r = this.list[i], k = (r.age - (r.delay || 0)) / r.life; if (k > best) { best = k; oldest = i; } }
      this.list.splice(oldest, 1);
    }
    this.list.push({
      x, z, age: 0, delay: opts.delay || 0, life: opts.life ?? 2.7, maxR: opts.maxR ?? .42,
      strength: opts.strength ?? .78, thick: opts.thick ?? .085, seed: opts.seed ?? RIPPLE_RNG(),
    });
    return true;
  }
  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const r = L[i];
      if (r.delay > 0) { r.delay -= dt; continue; }
      r.age += dt;
      if (r.age >= r.life) L.splice(i, 1);
    }
    L.sort((a, b) => (a.delay > 0) - (b.delay > 0));
    let n = 0;
    for (const r of L) {
      if (r.delay > 0) continue;
      if (n >= MAX_RIPPLES) break;
      const o = n * 8;
      this.buf[o] = r.x; this.buf[o + 1] = r.z;
      this.buf[o + 2] = clamp(r.age / r.life, 0, 1); this.buf[o + 3] = r.maxR; this.buf[o + 4] = r.strength; this.buf[o + 5] = r.seed;
      this.buf[o + 6] = r.thick; this.buf[o + 7] = 0;
      n++;
    }
    this.count = n;
    return n;
  }
}

// ============================================================
//  Application boot
// ============================================================
async function boot() {
  const $ = (id) => document.getElementById(id);
  const canvas = $('gpu');
  const loading = $('loading'), loadingText = $('loadingText'), fallback = $('fallback'), fallbackDetail = $('fallbackDetail');
  const dbg = { ready: false, error: null };
  window.__lianyuan = dbg;
  const setLoadingText = (txt) => { if (loadingText) loadingText.textContent = txt; };
  let gpu = null, running = false, firstFrameShown = false;
  const state = {
    hour: DAY_JUMP_HOUR, dayAuto: false, boatAuto: true, boatT: 1.0, tour: false, view: 'panorama',
    time: 0, w: window.innerWidth, h: window.innerHeight, aspect: 1, dpr: 1,
    cam: null, goal: null, invVP: null, vp: null,
    feedActive: false, feedTimer: 11, feedCooldown: 16, feedPos: [-.35, .95],
    wakeAcc: 0, ambientAcc: .4, hintTouched: false, drawerOpen: false,
    fps: 0, frameMs: 0, fishCount: FISH_COUNT,
    musicOn: false, musicVolume: .78,
  };
  const p0 = CAM_PRESETS.panorama;
  state.cam = { yaw: p0.yaw, pitch: p0.pitch, dist: p0.dist, target: p0.target.slice() };
  state.goal = { yaw: p0.yaw, pitch: p0.pitch, dist: p0.dist, target: p0.target.slice() };

  function showError(err) {
    dbg.error = String(err && err.message ? err.message : err);
    if (loading) loading.classList.add('hidden');
    if (fallback) fallback.classList.remove('hidden');
    if (fallbackDetail) fallbackDetail.textContent = dbg.error;
    console.error('[lianyuan]', err);
  }

  try {
    setLoadingText('研墨铺纸 · 引水成池');
    await new Promise((r) => setTimeout(r, 30));
    gpu = await initGPU(canvas, setLoadingText);
  } catch (err) { showError(err); return; }

  let scene, R, fish, fishBuf, ripples;
  try {
    setLoadingText('叠石理水 · 植柳栽荷');
    await new Promise((r) => setTimeout(r, 20));
    scene = buildGardenScene();
    R = createSceneResources(gpu, scene);
    fish = makeFish();
    fishBuf = new Float32Array(MAX_FISH * 16);
    ripples = new RippleField();
    RIPPLE_FN = (x, z, o) => ripples.spawn(x, z, o);
    resizeGPU(gpu, gpu.width || 2, gpu.height || 2);
  } catch (err) { showError(err); return; }

  // ---------- small DOM helpers ----------
  const setText = (el, txt) => { if (el && el.textContent !== txt) el.textContent = txt; };
  const toastEl = $('toast');
  let toastTimer = 0;
  function showToast(msg, ms = 2400) {
    if (!toastEl) return;
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
  }
  const hint = $('hint');
  function touchHint() { if (!state.hintTouched) { state.hintTouched = true; if (hint) hint.classList.add('dim'); } }
  setTimeout(() => { if (hint && !state.hintTouched) hint.classList.add('dim'); }, 11000);

  // ---------- camera ----------
  function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function setPreset(id) {
    const p = CAM_PRESETS[id]; if (!p) return;
    state.view = id; state.tour = false;
    state.goal.yaw = state.cam.yaw + wrapAngle(p.yaw - state.cam.yaw);
    state.goal.pitch = p.pitch; state.goal.dist = p.dist; state.goal.target = p.target.slice();
    document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === id));
    const bt = $('btnTour'); if (bt) bt.setAttribute('aria-pressed', 'false');
    touchHint();
  }
  function setTour(on) {
    state.tour = !!on;
    const bt = $('btnTour'); if (bt) bt.setAttribute('aria-pressed', state.tour ? 'true' : 'false');
    if (state.tour) { document.querySelectorAll('.view-btn').forEach((b) => b.classList.remove('active')); showToast('镜头随柳风缓缓巡游…', 2000); }
    touchHint();
  }
  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    state.w = w; state.h = h; state.aspect = w / h;
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    let pw = Math.floor(w * state.dpr), ph = Math.floor(h * state.dpr);
    const maxPx = 5.2e6;
    if (pw * ph > maxPx) { const s = Math.sqrt(maxPx / (pw * ph)); pw = Math.floor(pw * s); ph = Math.floor(ph * s); }
    resizeGPU(gpu, pw, ph);
  }
  resize();
  window.addEventListener('resize', resize);

  // ---------- ripples, feeding ----------
  function rippleTap(clientX, clientY) {
    const inv = state.invVP; if (!inv) return false;
    const rect = canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1, ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const un = (z) => {
      const p = M4.applyPoint(inv, [nx, ny, z]);
      const w = inv[3] * nx + inv[7] * ny + inv[11] * z + inv[15];
      return [p[0] / w, p[1] / w, p[2] / w];
    };
    const A = un(0), B = un(1), dir = V3.sub(B, A);
    if (Math.abs(dir[1]) < 1e-6) return false;
    const t = (WATER_Y - A[1]) / dir[1]; if (t <= 0) return false;
    const x = A[0] + dir[0] * t, z = A[2] + dir[2] * t;
    if (Math.abs(x) > 2.58 || Math.abs(z) > 2.58 || pondD(x, z) < .025) return false;
    ripples.spawn(x, z, { maxR: .46, life: 2.9, strength: .95, thick: .075 });
    ripples.spawn(x, z, { maxR: .29, life: 2.6, strength: .42, thick: .10, delay: .17, seed: RIPPLE_RNG() });
    ripples.spawn(x, z, { maxR: .19, life: 2.3, strength: .30, thick: .12, delay: .36, seed: RIPPLE_RNG() });
    touchHint();
    return true;
  }
  function randomPondPoint(minD = .16, tries = 26) {
    for (let k = 0; k < tries; k++) {
      const x = (RIPPLE_RNG() * 2 - 1) * 2.15, z = (RIPPLE_RNG() * 2 - 1) * 2.1;
      if (pondD(x, z) > minD) return [x, z];
    }
    return [-.35, 1.05];
  }
  const FEED_CANDIDATES = [[-.35, 1.08], [.18, 1.16], [-.62, .55], [.52, 1.02], [-.16, .80]];
  function triggerFeed(manual = true) {
    if (state.feedActive && manual) { showToast('鱼儿还在争食，稍等片刻再撒一把吧。', 1800); return; }
    let best = FEED_CANDIDATES[0], bestD = -1;
    for (const c of FEED_CANDIDATES) { const d = pondD(c[0], c[1]); if (d > bestD) { bestD = d; best = c; } }
    state.feedPos = [best[0] + (RIPPLE_RNG() - .5) * .12, best[1] + (RIPPLE_RNG() - .5) * .10];
    state.feedActive = true; state.feedTimer = 9.0; state.feedCooldown = 34 + RIPPLE_RNG() * 8;
    const [fx, fz] = state.feedPos;
    ripples.spawn(fx, fz, { maxR: .62, life: 3.3, strength: 1.0, thick: .075 });
    ripples.spawn(fx + .06, fz - .04, { maxR: .36, life: 2.7, strength: .55, thick: .11, delay: .22 });
    ripples.spawn(fx - .05, fz + .03, { maxR: .25, life: 2.3, strength: .4, thick: .12, delay: .48 });
    if (manual) showToast('一撮鱼食落水，锦鲤从四面游来。', 2400);
  }

  // ---------- day schedule ----------
  function setHour(h, fromUser = true) {
    state.hour = ((h % 24) + 24) % 24;
    if (fromUser) state.dayAuto = false;
    syncTimeUI(true);
    syncPlayIcons();
  }
  function syncTimeUI(force = false) {
    const info = timeInfo(state.hour);
    setText($('timeCN'), info.cn); setText($('lightMeta'), info.meta); setText($('timeHHMM'), info.hhmm);
    document.querySelectorAll('.timeHHMM').forEach((el) => setText(el, info.hhmm));
    document.querySelectorAll('.lightMeta').forEach((el) => setText(el, info.meta));
    const range = $('dayRange');
    if (range && (force || document.activeElement !== range)) range.value = String(state.hour);
    document.querySelectorAll('.time-range').forEach((el) => { if (force || document.activeElement !== el) el.value = String(state.hour); });
    syncSkyMode();
  }
  function syncSkyMode() {
    const isDay = state.hour >= SUNRISE_HOUR && state.hour < SUNSET_HOUR;
    document.querySelectorAll('.sky-btn').forEach((b) => {
      const on = (b.dataset.sky === 'day') === isDay;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setSkyMode(mode) {
    const night = mode === 'night';
    setHour(night ? NIGHT_JUMP_HOUR : DAY_JUMP_HOUR, true);
    showToast(night ? '月出东墙，灯火次第亮起。' : '日上柳梢，晴光洒满方寸。', 1900);
    touchHint();
  }

  // ---------- 《莲园牧歌》 · live-synthesised Web Audio score ----------
  let music = null, musicPending = false, musicArmed = true;
  const btnMusic = $('btnMusic'), musicStateText = $('musicStateText'), musicPlayMini = $('musicPlayMini');
  const musicPlayMiniIcon = $('musicPlayMiniIcon'), musicVolume = $('musicVolume'), musicVolumeLabel = $('musicVolumeLabel');
  function ensureMusic() {
    if (music) return music;
    try { music = PastoralMusic.create({ volume: state.musicVolume }); return music; }
    catch (err) { console.warn('[lianyuan] music unavailable', err); return null; }
  }
  function syncMusicUI(pending) {
    if (typeof pending === 'boolean') musicPending = pending;
    const on = !!(music && music.getState().playing);
    state.musicOn = on;
    if (btnMusic) {
      btnMusic.classList.toggle('playing', on);
      btnMusic.classList.toggle('pending', !on && musicPending);
      btnMusic.setAttribute('aria-pressed', on ? 'true' : 'false');
      btnMusic.setAttribute('aria-label', on ? '暂停配乐《莲园牧歌》' : musicPending ? '正在唤醒配乐《莲园牧歌》' : '播放配乐《莲园牧歌》');
      btnMusic.title = on ? '暂停配乐《莲园牧歌》（M）' : '播放配乐《莲园牧歌》（M）';
    }
    if (musicPlayMini) { musicPlayMini.setAttribute('aria-pressed', on ? 'true' : 'false'); musicPlayMini.setAttribute('aria-label', on ? '暂停配乐《莲园牧歌》' : '播放配乐《莲园牧歌》'); }
    if (musicPlayMiniIcon) musicPlayMiniIcon.innerHTML = (on || musicPending) ? ICON_PAUSE : ICON_PLAY;
    if (musicStateText) musicStateText.textContent = on ? '正在奏响 · 风过草低' : musicPending ? '循声而来…' : '未启 · 轻触即闻';
  }
  function detachMusicAuto() {
    if (!musicArmed) return;
    musicArmed = false;
    window.removeEventListener('click', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  }
  async function startMusic(announce = true) {
    detachMusicAuto();
    if (musicPending) return;
    const m = ensureMusic();
    if (!m) { showToast('这方天地暂未能响起配乐。', 2200); return; }
    musicPending = true; syncMusicUI(true);
    let ok = false;
    try { ok = await m.start(); } catch (err) { console.warn('[lianyuan] music', err); ok = false; }
    musicPending = false; syncMusicUI();
    if (ok) { touchHint(); if (announce) showToast('风过草低，《莲园牧歌》缓缓响起。', 2600); }
  }
  function stopMusic(announce = true) {
    detachMusicAuto();
    if (music) music.stop();
    musicPending = false; syncMusicUI();
    if (announce) showToast('牧歌暂歇，风仍在吹。', 1800);
  }
  function toggleMusic(announce = true) {
    if (musicPending) return;
    if (music && music.getState().playing) stopMusic(announce); else startMusic(announce);
  }
  function setMusicVolume(v) {
    const pct = Math.round(clamp(Number(v) || 0, 0, 100));
    state.musicVolume = pct / 100;
    if (musicVolume) { musicVolume.value = String(pct); musicVolume.style.setProperty('--p', pct + '%'); }
    setText(musicVolumeLabel, String(pct));
    if (music) music.setVolume(state.musicVolume);
  }
  function onFirstGesture(e) {
    if (!musicArmed) return;
    const t = e.target;
    if (t && t.closest && t.closest('#btnMusic,#musicPlayMini')) { detachMusicAuto(); return; }
    if (e.type === 'keydown') {
      // the music shortcut is handled by the bubble-phase key handler
      if (e.key === 'm' || e.key === 'M' || e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    }
    startMusic(true);
  }
  window.addEventListener('click', onFirstGesture, true);
  window.addEventListener('keydown', onFirstGesture, true);

  // ---------- button icons / icons state ----------
  function syncPlayIcons() {
    const b = $('boatPlayIcon'), d = $('dayPlayIcon');
    if (b) b.innerHTML = state.boatAuto ? ICON_PAUSE : ICON_PLAY;
    if (d) d.innerHTML = state.dayAuto ? ICON_PAUSE : ICON_PLAY;
    const bp = $('boatPlay'), dp = $('dayPlay');
    if (bp) { bp.setAttribute('aria-label', state.boatAuto ? '暂停舟行' : '继续舟行'); bp.setAttribute('aria-pressed', state.boatAuto ? 'true' : 'false'); }
    if (dp) { dp.setAttribute('aria-label', state.dayAuto ? '暂停昼夜流转' : '开启昼夜流转'); dp.setAttribute('aria-pressed', state.dayAuto ? 'true' : 'false'); }
    const dpMini = $('dayPlayMini'), dpMiniIcon = $('dayPlayMiniIcon');
    if (dpMini) { dpMini.setAttribute('aria-label', state.dayAuto ? '暂停昼夜流转' : '开启昼夜流转'); dpMini.setAttribute('aria-pressed', state.dayAuto ? 'true' : 'false'); }
    if (dpMiniIcon) dpMiniIcon.innerHTML = state.dayAuto ? ICON_PAUSE : ICON_PLAY;
  }
  function setDrawer(open) {
    state.drawerOpen = !!open;
    const panel = $('infoPanel'); if (!panel) return;
    panel.classList.toggle('open', state.drawerOpen); panel.setAttribute('aria-hidden', state.drawerOpen ? 'false' : 'true');
    const bi = $('btnInfo'); if (bi) bi.setAttribute('aria-expanded', state.drawerOpen ? 'true' : 'false');
    if (!state.drawerOpen) { const bi2 = $('btnInfo'); if (bi2 && bi2.focus) bi2.focus({ preventScroll: true }); }
  }

  // ---------- wiring ----------
  const btnTour = $('btnTour'); if (btnTour) btnTour.addEventListener('click', () => setTour(!state.tour));
  const btnFeed = $('btnFeed'); if (btnFeed) btnFeed.addEventListener('click', () => triggerFeed(true));
  const btnInfo = $('btnInfo'); if (btnInfo) btnInfo.addEventListener('click', () => setDrawer(!state.drawerOpen));
  const infoClose = $('infoClose'); if (infoClose) infoClose.addEventListener('click', () => setDrawer(false));
  document.querySelectorAll('.view-btn').forEach((b) => b.addEventListener('click', () => setPreset(b.dataset.view)));
  const boatPlay = $('boatPlay'); if (boatPlay) boatPlay.addEventListener('click', () => { state.boatAuto = !state.boatAuto; syncPlayIcons(); touchHint(); });
  const dayPlay = $('dayPlay'); if (dayPlay) dayPlay.addEventListener('click', () => { state.dayAuto = !state.dayAuto; syncPlayIcons(); touchHint(); });
  const dayPlayMini = $('dayPlayMini'); if (dayPlayMini) dayPlayMini.addEventListener('click', () => { state.dayAuto = !state.dayAuto; syncPlayIcons(); touchHint(); });
  document.querySelectorAll('.stage-chip').forEach((b) => b.addEventListener('click', () => {
    state.boatT = STAGE_JUMPS[b.dataset.stage] ?? 0; state.boatAuto = true; syncPlayIcons(); state.wakeAcc = 0;
    const st = stageFor(state.boatT); showToast(`舟行已至「${st.name}」`, 1600); touchHint();
  }));
  const boatRange = $('boatRange'); if (boatRange) boatRange.addEventListener('input', () => { state.boatT = clamp(parseFloat(boatRange.value) || 0, 0, BOAT_TOTAL - .001); state.boatAuto = false; syncPlayIcons(); touchHint(); });
  const dayRange = $('dayRange'); if (dayRange) dayRange.addEventListener('input', () => setHour(parseFloat(dayRange.value) || 0, true));
  document.querySelectorAll('.time-range').forEach((el) => el.addEventListener('input', () => setHour(parseFloat(el.value) || 0, true)));
  document.querySelectorAll('.sky-btn').forEach((b) => b.addEventListener('click', () => setSkyMode(b.dataset.sky)));
  if (btnMusic) btnMusic.addEventListener('click', (e) => { e.stopPropagation(); toggleMusic(true); });
  if (musicPlayMini) musicPlayMini.addEventListener('click', (e) => { e.stopPropagation(); toggleMusic(true); });
  if (musicVolume) musicVolume.addEventListener('input', () => setMusicVolume(parseFloat(musicVolume.value) || 0));

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (e.key === 'Escape') { if (state.drawerOpen) setDrawer(false); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'd' || e.key === 'D') { setSkyMode('day'); return; }
    if (e.key === 'n' || e.key === 'N') { setSkyMode('night'); return; }
    if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleMusic(true); return; }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
    if (e.key >= '1' && e.key <= '4') { setPreset(VIEW_ORDER[parseInt(e.key, 10) - 1]); return; }
    if (e.code === 'Space') { e.preventDefault(); state.dayAuto = !state.dayAuto; syncPlayIcons(); touchHint(); }
  });

  // ---------- pointer camera & tap ripples ----------
  const pointers = new Map();
  let drag = null, pinchD = 0, lastTapTime = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 1) e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false, mode: (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit' };
      canvas.classList.add('dragging');
    } else if (pointers.size === 2) {
      if (drag) drag.moved = true;
      const ps = [...pointers.values()];
      pinchD = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      drag = null;
    }
    touchHint();
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 2) {
      const ps = [...pointers.values()]; const nd = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      if (pinchD > 0 && nd > 0) state.goal.dist = clamp(state.goal.dist * (pinchD / nd), 4.5, 19);
      pinchD = nd; return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 5) {
      drag.moved = true;
      if (state.tour) setTour(false);
      // a free-hand orbit leaves the fixed viewpoint presets behind
      state.view = 'free';
      document.querySelectorAll('.view-btn').forEach((b) => b.classList.remove('active'));
    }
    if (!drag.moved) return;
    if (drag.mode === 'orbit') {
      state.goal.yaw -= dx * .0054;
      state.goal.pitch = clamp(state.goal.pitch + dy * .0042, .055, 1.18);
    } else {
      const g = state.goal, k = Math.min(g.dist, 22) * .00135;
      const cy = Math.cos(state.cam.yaw), sy = Math.sin(state.cam.yaw);
      g.target[0] += (-cy * dx + (-sy) * dy) * k;
      g.target[2] += (sy * dx + (-cy) * dy) * k;
      g.target[0] = clamp(g.target[0], -2.8, 2.8); g.target[2] = clamp(g.target[2], -2.8, 2.8);
      g.target[1] = clamp(g.target[1], .45, 2.8);
    }
  });
  function releasePointer(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (drag && drag.id === e.pointerId) {
      const wasMoved = drag.moved, mode = drag.mode;
      drag = null;
      if (!wasMoved && mode === 'orbit' && e.type === 'pointerup' && e.button === 0) {
        const ok = rippleTap(e.clientX, e.clientY);
        if (ok) { const now = performance.now(); if (now - lastTapTime < 350) state.feedCooldown = Math.min(state.feedCooldown, 2); lastTapTime = now; }
      }
    }
    if (pointers.size < 1) canvas.classList.remove('dragging');
    pinchD = 0;
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('lostpointercapture', (e) => { if (pointers.has(e.pointerId)) releasePointer(e); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const k = Math.exp(clamp(e.deltaY, -240, 240) * .00115);
    state.goal.dist = clamp(state.goal.dist * k, 4.5, 19);
    touchHint();
  }, { passive: false });

  // ---------- UI sync each frame ----------
  const elStageName = $('stageName'), elBoatMood = $('boatMood'), elBoatTime = $('boatTime'), elTech = $('techStats'), elBoatRange = $('boatRange');
  const chipEls = [...document.querySelectorAll('.stage-chip')];
  let lastChip = '', lastBoatLabel = '';
  function syncBoatUI(boat) {
    const st = boat.st, chip = st.id === 'moor' ? 'dock' : st.id;
    if (chip !== lastChip) {
      lastChip = chip;
      for (const b of chipEls) { const on = b.dataset.stage === chip; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
      setText(elStageName, st.name);
    }
    setText(elBoatMood, st.mood);
    const cur = Math.min(BOAT_TOTAL, Math.max(0, Math.round(state.boatT * 10) / 10));
    const min = Math.floor(cur / 60), sec = Math.floor(cur % 60);
    setText(elBoatTime, `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')} / 01:04`);
    if (elBoatRange && document.activeElement !== elBoatRange) elBoatRange.value = String(cur);
  }
  let fpsAccum = 0, fpsFrames = 0, uiAccum = 0;

  syncTimeUI(true); syncPlayIcons(); setMusicVolume(state.musicVolume * 100); syncMusicUI(false);

  // ---------- frame loop ----------
  let lastTs = 0;
  function frame(ts) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000; lastTs = ts;
    if (!(dt > 0) || dt > .25) dt = .016;
    dt = Math.min(dt, .05);
    state.time += dt;
    const t = state.time;

    // daytime flow and feeding timers
    if (state.dayAuto) {
      state.hour = (state.hour + dt * (24 / 150)) % 24;
      syncTimeUI(false);
    }
    state.feedCooldown -= dt;
    if (state.feedActive) { state.feedTimer -= dt; if (state.feedTimer <= 0) state.feedActive = false; }
    else if (state.feedCooldown <= 0) triggerFeed(false);

    // ambient wind ripples
    state.ambientAcc -= dt;
    if (state.ambientAcc <= 0) {
      state.ambientAcc = .42 + RIPPLE_RNG() * .85;
      const [ax, az] = randomPondPoint(.17);
      ripples.spawn(ax, az, { maxR: .11 + RIPPLE_RNG() * .16, life: 2.3 + RIPPLE_RNG() * 1.1, strength: .20 + RIPPLE_RNG() * .20, thick: .12 + RIPPLE_RNG() * .03 });
    }
    updateFish(fish, fishBuf, state, dt, t);
    if (dbg.testRow) {
      for (let i = 0; i < FISH_COUNT; i++) fishBuf.set(dbg.testRow, i * 16);
    } else if (typeof dbg.testFish === 'string') {
      const src = fishBuf.slice(Number(dbg.testFish.slice(4)) * 16, Number(dbg.testFish.slice(4)) * 16 + 16);
      for (let i = 0; i < FISH_COUNT; i++) fishBuf.set(src, i * 16);
    } else if (dbg.testFish) {
      const q = dbg.testFish;
      for (let i = 0; i < FISH_COUNT; i++) {
        const o = i * 16;
        fishBuf[o] = q.x; fishBuf[o + 1] = q.y; fishBuf[o + 2] = q.z; fishBuf[o + 3] = q.size;
        fishBuf[o + 4] = 0; fishBuf[o + 5] = 0; fishBuf[o + 6] = 0; fishBuf[o + 7] = .06;
        fishBuf[o + 8] = .93; fishBuf[o + 9] = .85; fishBuf[o + 10] = .72; fishBuf[o + 11] = 0;
        fishBuf[o + 12] = .78; fishBuf[o + 13] = .07; fishBuf[o + 14] = .02; fishBuf[o + 15] = 4;
      }
    }
    if (dbg.freezeFish) fishBuf.set(dbg.freezeFish);
    const rippleCount = ripples.update(dt);

    // camera goal
    const goal = state.goal, cam = state.cam;
    if (state.tour) { goal.yaw += dt * .085; goal.pitch += Math.sin(t * .11) * dt * .012; goal.pitch = clamp(goal.pitch, .20, .70); }
    const kCam = 1 - Math.exp(-dt * 6.2);
    cam.yaw += (goal.yaw - cam.yaw) * kCam;
    cam.pitch += (goal.pitch - cam.pitch) * kCam;
    cam.dist += (goal.dist - cam.dist) * kCam;
    for (let i = 0; i < 3; i++) cam.target[i] += (goal.target[i] - cam.target[i]) * kCam;
    const aspect = state.aspect;
    const dist = camFit(cam.dist, aspect);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const eye = [cam.target[0] + dist * cp * Math.sin(cam.yaw), cam.target[1] + dist * sp, cam.target[2] + dist * cp * Math.cos(cam.yaw)];
    const view = M4.lookAt(eye, cam.target, [0, 1, 0]);
    const proj = M4.perspective(camFov(aspect), aspect, .12, 46);
    const vp = M4.mul(proj, view), invVP = M4.invert(vp);
    state.vp = vp; state.invVP = invVP;

    // boat state
    if (state.boatAuto) { state.boatT += dt; if (state.boatT >= BOAT_TOTAL) state.boatT -= BOAT_TOTAL; }
    const route = scene.route;
    const u = boatUAt(state.boatT, route), ps = routeSample(route, u);
    const st = stageFor(state.boatT);
    const prevU = boatUAt(state.boatT - dt, route);
    let du = Math.abs(u - prevU); if (du > .5) du = 0;
    const moving = state.boatAuto && dt > 0 && du > 1e-6;
    const bs = stageFor(state.boatT);
    if (bs.id === 'dock' && bs.t0 === 0) state.wakeAcc = 0;
    if (moving) {
      state.wakeAcc += dt;
      const speedF = smoothstep(.0004, .0035, du / Math.max(dt, 1e-4));
      if (state.wakeAcc > .30 - .10 * speedF) {
        state.wakeAcc = 0;
        const sx = ps.x - ps.tx * .58 - ps.tz * (RIPPLE_RNG() - .5) * .12;
        const sz = ps.z - ps.tz * .58 + ps.tx * (RIPPLE_RNG() - .5) * .12;
        if (pondD(sx, sz) > .05) {
          ripples.spawn(sx, sz, { maxR: .26 + .22 * speedF, life: 2.3 + .5 * speedF, strength: .30 + .34 * speedF, thick: .10, seed: RIPPLE_RNG() });
          if (RIPPLE_RNG() < .55) ripples.spawn(ps.x - ps.tx * .72 + ps.tz * .10, ps.z - ps.tz * .72 - ps.tx * .10, { maxR: .16, life: 1.9, strength: .22, thick: .13, delay: .16 });
        }
      }
    }
    const bob = .011 * Math.sin(t * 1.9) + .0045 * Math.sin(t * 2.7 + .4);
    const roll = .026 * Math.sin(t * 1.45) + .013 * Math.sin(t * 2.2 + .6);
    const pitch = .013 * Math.sin(t * 1.2 + .4) + .006 * Math.sin(t * 2.05);
    const yaw = Math.atan2(-ps.tz, ps.tx);
    const model = M4.chain(M4.translate(ps.x, WATER_Y + bob, ps.z), M4.rotY(yaw), M4.rotZ(roll), M4.rotX(pitch));

    // sun, light, shadow volume
    const env = sampleEnv(state.hour);
    const lightTarget = [0, 1.2, 0];
    const lightView = M4.lookAt(V3.addScaled(lightTarget, env.sunDir, 12), lightTarget, [0, 1, 0]);
    const lightVP = M4.mul(M4.ortho(-4.35, 4.35, -4.35, 4.35, .5, 26), lightView);
    const camRight = [view[0], view[4], view[8]], camUp = [view[1], view[5], view[9]];
    const frameObj = {
      time: t, env, scene, viewProj: vp, invViewProj: invVP, lightVP, model,
      camPos: eye, camDir: V3.norm(V3.sub(cam.target, eye)), camRight, camUp, aspect,
      fishBuf, fishCount: Math.min(FISH_COUNT, dbg.fishDraw ?? FISH_COUNT), rippleBuf: ripples.buf, rippleCount,
    };
    renderFrame(gpu, frameObj);
    if (!firstFrameShown) {
      firstFrameShown = true; dbg.ready = true; dbg.error = null;
      if (loading) loading.classList.add('hidden');
    }
    syncBoatUI({ st });

    // stats
    fpsAccum += dt; fpsFrames++; uiAccum += dt;
    if (fpsAccum >= .5) {
      state.fps = Math.round(fpsFrames / fpsAccum); fpsAccum = 0; fpsFrames = 0;
      if (elTech) {
        const tris = Math.round((scene.counts.tris + scene.counts.boatTris + R.fishInfo.tris * FISH_COUNT) / 1000);
        setText(elTech, `原生 WebGPU · ${tris}k 面 · ${scene.counts.leafInstances} 柳叶 · ${state.fps} FPS`);
      }
    }
  }

  // public debug / automation hooks
  dbg.state = state; dbg.scene = scene;
  dbg.gpu = gpu; dbg.fish = fish;
  dbg.fishBuf = fishBuf; dbg.R = R; dbg.ripples = ripples;
  dbg.readFish = async () => {
    const dev = gpu.device, size = MAX_FISH * 64;
    const rb = dev.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = dev.createCommandEncoder(); e.copyBufferToBuffer(R.fishInstBuf, 0, rb, 0, size); dev.queue.submit([e.finish()]);
    await rb.mapAsync(GPUMapMode.READ); const a = new Float32Array(rb.getMappedRange().slice(0)); rb.unmap(); rb.destroy();
    return Array.from(a);
  };
  dbg.screenRow = (i) => { const b = fishBuf, o = i * 16; const p = dbg.screenXY(b[o], b[o + 1], b[o + 2]); return [p[0], p[1], b[o], b[o + 1], b[o + 2], b[o + 3]]; };
  dbg.pondAt = (x, z) => pondD(x, z);
  dbg.routeDist = (x, z) => Math.sqrt(scene.route.distSq(x, z));
  dbg.bridgeClear = (x, z) => bridgeClearance(x, z);
  dbg.setHour = (h) => setHour(h, true);
  dbg.setSky = (mode) => setSkyMode(mode);
  dbg.envAt = (h) => sampleEnv(h);
  dbg.celestialAt = (h) => celestialState(h);
  dbg.setView = (id) => setPreset(id);
  dbg.setTour = (on) => setTour(on);
  dbg.feed = () => triggerFeed(true);
  dbg.spawnRipple = (x, z, o) => ripples.spawn(x, z, o);
  dbg.jumpStage = (id) => { state.boatT = STAGE_JUMPS[id] ?? 0; state.boatAuto = true; syncPlayIcons(); };
  dbg.setBoatAuto = (on) => { state.boatAuto = !!on; syncPlayIcons(); };
  dbg.setDayAuto = (on) => { state.dayAuto = !!on; syncPlayIcons(); };
  dbg.openDrawer = (open) => setDrawer(!!open);
  dbg.rippleTest = () => rippleTap(state.w / 2, state.h / 2);
  dbg.startMusic = (announce = false) => startMusic(announce);
  dbg.stopMusic = (announce = false) => stopMusic(announce);
  dbg.toggleMusic = (announce = false) => toggleMusic(announce);
  dbg.getMusicState = () => music ? Object.assign({ pending: musicPending }, music.getState()) : { playing: false, pending: musicPending, contextState: 'none', loopDuration: PastoralMusic.DURATION };
  dbg.setMusicVolume = (v) => setMusicVolume(Number(v));
  dbg.renderMusic = (seconds, sampleRate = 44100, options = {}) => PastoralMusic.renderOffline(seconds, sampleRate, options);
  dbg.musicScore = PastoralMusic.SCORE;
  dbg.getCounts = () => Object.assign({}, scene.counts, { fish: FISH_COUNT, gpuErrors: gpu.errors.slice() });
  dbg.screenXY = (x, y, z) => {
    if (!state.vp) return null; const p = M4.applyPoint(state.vp, [x, y, z]); const w = state.vp[3] * x + state.vp[7] * y + state.vp[11] * z + state.vp[15];
    return [(p[0] / w * .5 + .5) * state.w, (1 - (p[1] / w * .5 + .5)) * state.h];
  };
  gpu.onLost = (info) => { if (dbg.error) return; running = false; showError(new Error('WebGPU 设备丢失：' + (info.message || info.reason || 'unknown'))); };
  running = true;
  requestAnimationFrame(frame);
}
boot().catch((err) => {
  console.error('[lianyuan] fatal', err);
  if (window.__lianyuan) window.__lianyuan.error = String(err && err.stack || err);
  const fb = document.getElementById('fallback'), fd = document.getElementById('fallbackDetail'), ld = document.getElementById('loading');
  if (ld) ld.classList.add('hidden'); if (fb) fb.classList.remove('hidden'); if (fd) fd.textContent = String(err && err.message || err);
});
