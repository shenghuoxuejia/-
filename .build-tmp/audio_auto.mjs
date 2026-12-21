const port = 9333;
const here = 'C:/Users/hanjingyao/Desktop/中式园林/.build-tmp';
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find(t => t.type === 'page' && t.url && t.url.startsWith('file:///'));
if (!target) { console.log('NO_PAGE'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const events = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else events.push(m); };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const evalv = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) return { __exc: r.result.exceptionDetails.text + ' ' + (r.result.exceptionDetails.exception?.description || '') }; return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Emulation.setTouchEmulationEnabled', { enabled: false });
let fails = 0;
const check = (name, cond, extra = '') => { console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + extra : '')); if (!cond) fails++; };
const fresh = async () => {
  events.length = 0;
  await send('Page.navigate', { url: encodeURI('file:///' + here + '/garden.html?v=' + Date.now()) });
  for (let i = 0; i < 120; i++) { await sleep(250); const s = await evalv('JSON.stringify({ready:!!window.__lianyuan?.ready,error:window.__lianyuan?.error})'); if (typeof s === 'string') { const o = JSON.parse(s); if (o.ready || o.error) break; } }
  await sleep(500);
};
const st = async () => { const s = await evalv('JSON.stringify(Object.assign({}, __lianyuan.getMusicState(), { ui: { pressed: document.getElementById("btnMusic").getAttribute("aria-pressed"), playing: document.getElementById("btnMusic").classList.contains("playing"), pending: document.getElementById("btnMusic").classList.contains("pending") }, toast: document.getElementById("toast").textContent }))'); return typeof s === 'string' ? JSON.parse(s) : s; };
const rect = async (sel) => await evalv(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};})()`);
const mouse = async (type, x, y, button = 'left') => await send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: type === 'mouseMoved' ? 0 : 1 });
const click = async (p, button = 'left') => { await mouse('mouseMoved', p.x, p.y, button); await mouse('mousePressed', p.x, p.y, button); await mouse('mouseReleased', p.x, p.y, button); };
const key = async (keyName, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: vk }); };

// ---- Scenario A: first gesture is a plain click on the garden -> auto-start exactly once
await fresh();
let a = await st(); check('A1 fresh page: music not started, no AudioContext', !a.playing && a.contextState === 'none' && a.ui.pressed === 'false', JSON.stringify({ playing: a.playing, ctx: a.contextState }));
await click({ x: 1240, y: 640 }); await sleep(1800);
a = await st(); check('A2 first scene click auto-starts music', a.playing && a.contextState === 'running' && a.ui.playing && a.ui.pressed === 'true', JSON.stringify({ playing: a.playing, ctx: a.contextState, live: a.runtime?.live, rms: +(a.level?.rms || 0).toFixed(4) }));
check('A3 auto-start toast explains the music', /莲园牧歌|牧歌/.test(a.toast), a.toast);
check('A4 clean synth voices are sounding (no wind/noise/KS, bounded live nodes)', a.runtime?.wind === false && a.runtime?.noiseFree === true && a.runtime?.ksCount === 0 && a.runtime?.live > 8 && a.runtime?.live < 400 && a.level?.rms > 0.005, JSON.stringify({ live: a.runtime?.live, wind: a.runtime?.wind, ks: a.runtime?.ksCount, noiseFree: a.runtime?.noiseFree, rms: +(a.level?.rms || 0).toFixed(4), scheduled: a.runtime?.scheduled, events: a.runtime?.events }));
check('A4b live look-ahead scheduler is using real-time synthesis only', a.runtime?.lookahead > 0 && a.runtime?.lookahead <= 8 && a.runtime?.renderMs === 0 && a.runtime?.bufferSeconds === 0 && a.runtime?.events > 500 && a.runtime?.scheduled > 0, JSON.stringify({ lookahead: a.runtime?.lookahead, tick: a.runtime?.tick, events: a.runtime?.events, scheduled: a.runtime?.scheduled, renderMs: a.runtime?.renderMs }));
// pause via top button; then click the scene again -> must stay paused (auto-start only once)
const mb = await rect('#btnMusic'); await click(mb); await sleep(1000);
a = await st(); check('A5 click top button pauses & cleans up voices', !a.playing && a.contextState === 'suspended' && a.runtime?.live === 0 && a.runtime?.wind === false && a.level?.rms === 0, JSON.stringify({ playing: a.playing, ctx: a.contextState, live: a.runtime?.live }));
await click({ x: 1240, y: 640 }); await sleep(1000);
a = await st(); check('A6 later scene click does not auto-restart music', !a.playing && a.contextState === 'suspended', JSON.stringify({ playing: a.playing, ctx: a.contextState }));
await click(mb); await sleep(1700);
a = await st(); check('A7 top button restarts paused music', a.playing && a.contextState === 'running' && a.level?.rms > 0.002, JSON.stringify({ playing: a.playing, ctx: a.contextState, rms: +(a.level?.rms || 0).toFixed(4) }));

// ---- Scenario B: first gesture is right-click -> ignored; then keyboard M starts
await fresh();
await click({ x: 1240, y: 640 }, 'right'); await sleep(600);
let b = await st(); check('B1 right-click does not start music', !b.playing && b.contextState === 'none', JSON.stringify({ playing: b.playing, ctx: b.contextState }));
await key('m', 'KeyM', 77); await sleep(1800);
b = await st(); check('B2 M key as first gesture starts music (not double-toggled)', b.playing && b.contextState === 'running', JSON.stringify({ playing: b.playing, ctx: b.contextState, live: b.runtime?.live, rms: +(b.level?.rms || 0).toFixed(4) }));
await key('m', 'KeyM', 77); await sleep(900);
b = await st(); check('B3 M key again pauses music', !b.playing && b.contextState === 'suspended', JSON.stringify({ playing: b.playing, ctx: b.contextState }));

// ---- Scenario C: first gesture is Space -> music starts AND day cycle toggles; drawer opens; mini button + volume work
await fresh();
await key(' ', 'Space', 32); await sleep(1500);
let c = await st();
let stateInfo = JSON.parse(await evalv('JSON.stringify({dayAuto:__lianyuan.state.dayAuto, drawer:__lianyuan.state.drawerOpen})'));
check('C1 Space first gesture starts music and toggles day cycle', c.playing && c.contextState === 'running' && stateInfo.dayAuto === true, JSON.stringify({ playing: c.playing, ctx: c.contextState, dayAuto: stateInfo.dayAuto }));
await click(await rect('#btnInfo')); await sleep(900);
c = await st();
let ui = JSON.parse(await evalv('JSON.stringify({open:__lianyuan.state.drawerOpen, miniPressed:document.getElementById("musicPlayMini").getAttribute("aria-pressed"), text:document.getElementById("musicStateText").textContent, panelTop:Math.round(document.querySelector(".music-panel").getBoundingClientRect().top), panelBottom:Math.round(document.querySelector(".music-panel").getBoundingClientRect().bottom), chips:Array.from(document.querySelectorAll(".music-phases span")).map(e=>e.textContent)})'));
check('C2 drawer opens with music panel visible in first screen', ui.open && ui.panelTop > 100 && ui.panelBottom < 1000 && ui.text.includes('正在奏响') && ui.miniPressed === 'true', JSON.stringify(ui));
await click(await rect('#musicPlayMini')); await sleep(900);
c = await st(); check('C3 drawer mini button pauses music', !c.playing && c.contextState === 'suspended', JSON.stringify({ playing: c.playing, miniIcon: await evalv('document.getElementById("musicPlayMiniIcon").innerHTML.slice(0,40)') }));
await click(await rect('#musicPlayMini')); await sleep(1200);
c = await st(); check('C4 drawer mini button resumes music', c.playing && c.contextState === 'running', JSON.stringify({ playing: c.playing, ctx: c.contextState }));
const vr = await rect('#musicVolume'); await click({ x: vr.x - vr.w / 2 + vr.w * 0.2, y: vr.y }); await sleep(700);
c = await st();
const vinfo = JSON.parse(await evalv('JSON.stringify({label:document.getElementById("musicVolumeLabel").textContent,value:+document.getElementById("musicVolume").value,vol:+__lianyuan.getMusicState().volume.toFixed(2)})'));
check('C5 volume slider changes label + engine gain', vinfo.label === String(vinfo.value) && Math.abs(vinfo.vol - vinfo.value / 100) < 0.015 && vinfo.value >= 15 && vinfo.value <= 26, JSON.stringify(vinfo));
const before = c.level?.rms || 0; await sleep(600); const c2 = await st();
check('C6 audio still running after volume change (non-silent at 20%)', c2.playing && c2.level?.rms > 0.002 && c2.runtime?.live > 0, JSON.stringify({ rms: +(c2.level?.rms || 0).toFixed(4), live: c2.runtime?.live }));
// test muted volume 0 then restore
await evalv('__lianyuan.setMusicVolume(0)'); await sleep(500); const c3 = await st();
check('C7 volume 0 silences output while still playing (-55 dBFS or lower)', c3.playing && c3.level?.rms < 0.0018 && c3.runtime?.live > 0, JSON.stringify({ rms: +(c3.level?.rms || 0).toFixed(5), live: c3.runtime?.live }));
await evalv('__lianyuan.setMusicVolume(78)'); await sleep(600); const c4 = await st();
check('C8 restoring volume 78 brings sound back', c4.playing && c4.level?.rms > 0.005, JSON.stringify({ rms: +(c4.level?.rms || 0).toFixed(4), peak: +(c4.level?.peak || 0).toFixed(4) }));
// check no network requests and gpu errors
const net = events.filter(e => e.method === 'Network.requestWillBeSent').length;
const errs = events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)) || (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level)));
check('C9 no console errors / warnings', errs.length === 0, errs.slice(0, 3).map(e => JSON.stringify(e.params).slice(0, 300)).join(' || '));
console.log('TOTAL_FAILS', fails);
ws.close(); process.exit(0);
