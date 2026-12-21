import fs from 'node:fs';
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
const url = encodeURI('file:///' + here + '/garden.html?v=' + Date.now());
await send('Page.navigate', { url });
let status = null;
for (let i = 0; i < 120; i++) {
  await sleep(250);
  const s = await evalv('JSON.stringify({ready: window.__lianyuan?.ready, error: window.__lianyuan?.error})');
  if (typeof s === 'string') { status = JSON.parse(s); if (status.ready || status.error) break; }
}
console.log('STATUS', JSON.stringify(status));
await sleep(700);
const rect = async (sel) => await evalv(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};})()`);
const click = async (p) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
};
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); if (s.result?.data) fs.writeFileSync(`${here}/shots/${name}`, Buffer.from(s.result.data, 'base64')); };
const state = async () => { const s = await evalv('JSON.stringify(__lianyuan.getMusicState())'); return typeof s === 'string' ? JSON.parse(s) : s; };
const brief = (m) => m ? { playing: m.playing, contextState: m.contextState, time: m.time && +m.time.toFixed(2), level: m.level, live: m.runtime && m.runtime.live, wind: m.runtime && m.runtime.wind, vol: m.volume, pending: m.pending } : m;

console.log('INITIAL', JSON.stringify(brief(await state())));
const mb = await rect('#btnMusic'); console.log('BTN_RECT', JSON.stringify(mb));
await click(mb); await sleep(2600);
const s1 = await state(); console.log('AFTER_CLICK_PLAY', JSON.stringify(brief(s1)));
console.log('UI_ON', await evalv("JSON.stringify({pressed:document.getElementById('btnMusic').getAttribute('aria-pressed'),playing:document.getElementById('btnMusic').classList.contains('playing'),pending:document.getElementById('btnMusic').classList.contains('pending'),label:document.getElementById('btnMusic').getAttribute('aria-label'),state:document.getElementById('musicStateText').textContent,toast:document.getElementById('toast').textContent})"));
await shot('music_playing.png');
// pause via click
await click(mb); await sleep(1600);
console.log('AFTER_CLICK_PAUSE', JSON.stringify(brief(await state())));
await shot('music_paused.png');
// resume
await click(mb); await sleep(1800);
console.log('AFTER_CLICK_RESUME', JSON.stringify(brief(await state())));
// open drawer via real click
const ib = await rect('#btnInfo'); await click(ib); await sleep(900);
await shot('music_drawer.png');
const panel = await evalv("(()=>{const e=document.querySelector('.music-panel'); const r=e.getBoundingClientRect(); return JSON.stringify({x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),inDrawer:!!e.closest('#infoPanel'),stateText:document.getElementById('musicStateText').textContent});})()");
console.log('PANEL', panel);
// volume slider: real click at 30% of the range track
const vr = await rect('#musicVolume');
if (vr) {
  await click({ x: vr.x - vr.w / 2 + vr.w * 0.3, y: vr.y });
  await sleep(500);
  console.log('AFTER_VOLUME', await evalv("JSON.stringify({label:document.getElementById('musicVolumeLabel').textContent,value:document.getElementById('musicVolume').value,vol:__lianyuan.getMusicState().volume})"));
}
// keyboard M toggles
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77 });
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77 });
await sleep(1300);
console.log('AFTER_KEY_M', JSON.stringify(brief(await state())));
await shot('music_drawer_off.png');
// wait for level samples over time to confirm non-silent output
await click(await rect('#musicPlayMini')); await sleep(1200);
const samples = [];
for (let i = 0; i < 6; i++) { await sleep(500); const s = await state(); samples.push({ t: s.time && +s.time.toFixed(2), rms: s.level && +s.level.rms.toFixed(4), peak: s.level && +s.level.peak.toFixed(4), live: s.runtime.live, playing: s.playing }); }
console.log('LEVEL_SAMPLES', JSON.stringify(samples));
const errs = events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)) || (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level)));
console.log('EVENTS', errs.length);
for (const e of errs.slice(0, 10)) console.log(e.method, JSON.stringify(e.params).slice(0, 900));
ws.close(); process.exit(0);
