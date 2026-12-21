// Day / night sky behaviour check (sunrise→sunset arc, moon path, 白昼/月夜 buttons, auto flow)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const port = 9333, targetPath = process.argv[2];
const url = pathToFileURL(targetPath).href + '?v=' + Date.now();
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const events = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else events.push(m); };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
await send('Page.navigate', { url: 'about:blank' }); await sleep(250); events.length = 0;
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails).slice(0, 700)); return r.result?.result?.value; };
for (let i = 0; i < 120; i++) { await sleep(250); if (await ev('!!(window.__lianyuan && (__lianyuan.ready || __lianyuan.error))')) break; }
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  :: ' + detail : '')); ok ? pass++ : fail++; };
const out = await ev(`(async()=>{
  const D = __lianyuan, sleep = ms => new Promise(r => setTimeout(r, ms));
  const res = {};
  // camera used for projected sky coordinates
  const c = D.state.cam, eye = [c.target[0]+c.dist*Math.cos(c.pitch)*Math.sin(c.yaw), c.target[1]+c.dist*Math.sin(c.pitch), c.target[2]+c.dist*Math.cos(c.pitch)*Math.cos(c.yaw)];
  const scr = (dir) => D.screenXY(eye[0]+dir[0]*30, eye[1]+dir[1]*30, eye[2]+dir[2]*30);
  res.defaultHour = D.state.hour;
  res.sun = [];
  for (const h of [6.2, 7.4, 9, 10.5, 12, 13.5, 15.5, 17, 18.3]) { D.setHour(h); await sleep(70); const e = D.envAt(h); res.sun.push({h, vis:e.sunVis, x:Math.round(scr(e.sunSkyDir)[0]), y:Math.round(scr(e.sunSkyDir)[1]), light:+e.sunDir[0].toFixed(3)}); }
  res.moon = [];
  for (const h of [19.4, 21, 22, 23.5, 1, 2.5, 4, 5.4]) { D.setHour(h); await sleep(70); const e = D.envAt(h); res.moon.push({h, vis:e.moonVis, x:Math.round(scr(e.moonSkyDir)[0]), y:Math.round(scr(e.moonSkyDir)[1])}); }
  res.noonVis = D.envAt(12).sunVis; res.midnightSunVis = D.envAt(0).sunVis; res.midnightMoonVis = D.envAt(0).moonVis;
  // buttons
  D.setHour(12); await sleep(60);
  const qDay = document.querySelector('.time-card [data-sky="day"]'), qNight = document.querySelector('.time-card [data-sky="night"]');
  qNight.click(); await sleep(120);
  res.afterNight = {h:D.state.hour, cn:document.getElementById('timeCN').textContent, day:qDay.getAttribute('aria-pressed'), night:qNight.getAttribute('aria-pressed')};
  qDay.click(); await sleep(120);
  res.afterDay = {h:D.state.hour, cn:document.getElementById('timeCN').textContent, day:qDay.getAttribute('aria-pressed'), night:qNight.getAttribute('aria-pressed')};
  // auto flow
  const h0 = D.state.hour;
  document.getElementById('dayPlay').click(); await sleep(1600);
  res.auto = {h0, h1:D.state.hour, auto:D.state.dayAuto};
  document.getElementById('dayPlay').click(); await sleep(100);
  res.autoOff = {auto:D.state.dayAuto};
  // range slider still works after auto off
  const dr = document.getElementById('dayRange'); dr.value = '18.4'; dr.dispatchEvent(new Event('input', {bubbles:true})); await sleep(100);
  res.slider = {h:D.state.hour, cn:document.getElementById('timeCN').textContent, hm:document.getElementById('timeHHMM').textContent};
  res.err = D.error; res.gpuErrors = D.gpu.errors.slice();
  return JSON.stringify(res);
})()`);
const r = JSON.parse(out);
check('default hour is dawn 7.4', Math.abs(r.defaultHour - 7.4) < .05, String(r.defaultHour));
check('sun visible across daytime 6.2 → 18.3 (dawn fade-in included)', r.sun.every((p, i) => p.vis > (i === 0 ? .7 : .99)), r.sun.map(p => `${p.h}:${p.vis.toFixed(2)}`).join(' '));
const xs = r.sun.map(p => p.x);
check('sun arcs east → west (screen x decreases)', xs.every((x, i) => i === 0 || x < xs[i - 1]), xs.join(' → '));
const ys = r.sun.map(p => p.y);
check('sun rises, culminates, sets (screen y up then down)', ys[0] > ys[4] && ys[4] < ys[8] && ys[0] > ys[1] && ys[7] < ys[8], ys.join(','));
check('sun stays inside the visible sky band (45..365)', ys.every(y => y > 45 && y < 365), ys.join(','));
check('sun visible at noon (bug regression)', r.noonVis > .99 && r.sun[4].vis > .99, String(r.noonVis));
check('no sun at midnight; full moon at midnight', r.midnightSunVis === 0 && r.midnightMoonVis > .99, `sun=${r.midnightSunVis} moon=${r.midnightMoonVis}`);
check('moon visible across night', r.moon.every(p => p.vis > .3), r.moon.map(p => `${p.h}:${p.vis.toFixed(2)}`).join(' '));
const mx = r.moon.map(p => p.x);
check('moon arcs right → left through the night', mx.every((x, i) => i === 0 || x < mx[i - 1]), mx.join(' → '));
const my = r.moon.map(p => p.y);
check('moon climbs then descends', my[0] > my[2] && my[2] < my[7], my.join(','));
check('月夜 button jumps to 22:00 & marks pressed', Math.abs(r.afterNight.h - 22) < .01 && r.afterNight.cn.includes('月夜') && r.afterNight.night === 'true' && r.afterNight.day === 'false', JSON.stringify(r.afterNight));
check('白昼 button jumps to dawn & marks pressed', Math.abs(r.afterDay.h - 7.4) < .05 && r.afterDay.cn.includes('晨雾') && r.afterDay.day === 'true' && r.afterDay.night === 'false', JSON.stringify(r.afterDay));
check('day auto flow advances the hour', r.auto.h1 > r.auto.h0 + .05 && r.auto.auto === true, JSON.stringify(r.auto));
check('day auto flow can be paused', r.autoOff.auto === false, JSON.stringify(r.autoOff));
check('time slider sets dusk 18:24', Math.abs(r.slider.h - 18.4) < .02 && r.slider.hm === '18:24' && r.slider.cn.includes('暮色'), JSON.stringify(r.slider));
check('no runtime or GPU errors', !r.err && r.gpuErrors.length === 0, JSON.stringify(r.gpuErrors));
const errs = events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)));
check('no console errors/warnings', errs.length === 0, 'events=' + errs.length);
console.log(`SUMMARY pass=${pass} fail=${fail} total=${pass + fail}`);
ws.close(); process.exit(fail ? 1 : 0);
