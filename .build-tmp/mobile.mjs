// Mobile / touch / responsive check for 方寸莲园
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const port = 9333, targetPath = process.argv[2], outDir = process.argv[3];
const url = pathToFileURL(targetPath).href + '?v=' + Date.now();
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const events = []; const requests = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else { events.push(m); if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url); } };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('Network.enable'); await send('Log.clear');
await send('Page.navigate', { url: 'about:blank' }); await sleep(300); await send('Log.clear'); events.length = 0; requests.length = 0;
const setMobile = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 3, mobile: true, screenWidth: w, screenHeight: h }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); };
await setMobile(390, 844);
await send('Page.navigate', { url });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error('EVAL: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 900)); return r.result?.result?.value; };
const shot = async (name) => { const s = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); fs.writeFileSync(outDir + '/' + name, Buffer.from(s.result.data, 'base64')); };
const results = []; let failed = 0;
function check(name, cond, detail = '') { results.push({ name, ok: !!cond, detail }); if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  :: ' + detail : '')); }
let ready = false;
for (let i = 0; i < 100; i++) { await sleep(200); const s = await ev('JSON.stringify({ready:!!window.__lianyuan?.ready,err:window.__lianyuan?.error||null})'); if (s) { const j = JSON.parse(s); if (j.ready || j.err) { ready = j.ready; if (j.err) console.log('BOOT ERROR', j.err); break; } } }
check('portrait 390×844 boots on WebGPU', ready);
if (!ready) { ws.close(); process.exit(1); }
await sleep(900);
const layoutP = await ev(`(()=>{const $=s=>document.querySelector(s), R=e=>{const r=e.getBoundingClientRect(); return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),b:Math.round(r.bottom),r:Math.round(r.right)}}; const g=$('#gpu'); return {iw:innerWidth,ih:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight,dpr:devicePixelRatio,canvas:[g.width,g.height],client:[g.clientWidth,g.clientHeight],brand:R($('.brand')),actions:R($('.top-actions')),actionBtns:[...document.querySelectorAll('.top-actions .pill-btn')].map(b=>({id:b.id,...R(b),label:b.getAttribute('aria-label')})),dock:R($('.view-dock')),schedule:R($('.schedule-card')),timeCard:{display:getComputedStyle($('.time-card')).display,...R($('.time-card'))},hint:{display:getComputedStyle($('#hint')).display},viewBtns:[...document.querySelectorAll('.view-btn')].map(b=>({t:b.textContent.trim(),...R(b)}))};})()`);
check('portrait: no horizontal overflow (scrollWidth==390)', layoutP.sw <= 390 && layoutP.iw === 390, JSON.stringify({sw:layoutP.sw,sh:layoutP.sh}));
check('portrait: canvas backing store at 2× DPR clamp (780×1688)', layoutP.canvas[0] === 780 && layoutP.canvas[1] === 1688 && layoutP.client[0] === 390 && layoutP.client[1] === 844, JSON.stringify({canvas:layoutP.canvas,client:layoutP.client,dpr:layoutP.dpr}));
check('portrait: top 4 action buttons (incl. 牧歌) are ≥36px and inside viewport', layoutP.actionBtns.length === 4 && layoutP.actionBtns.every(b => b.w >= 36 && b.h >= 36 && b.x >= 0 && b.r <= 390 && b.label), JSON.stringify(layoutP.actionBtns));
check('portrait: schedule card inside viewport & below view dock', layoutP.schedule.x >= 0 && layoutP.schedule.r <= 390 && layoutP.schedule.b <= 844 && layoutP.schedule.y >= layoutP.dock.b && layoutP.dock.x >= 0 && layoutP.dock.r <= 390, JSON.stringify({dock:layoutP.dock,schedule:layoutP.schedule}));
check('portrait: large time card hidden, brand compact, hint hidden', layoutP.timeCard.display === 'none' && layoutP.brand.r < 300 && layoutP.hint.display === 'none', JSON.stringify({brand:layoutP.brand, timeCard:layoutP.timeCard.display, hint:layoutP.hint.display}));
await shot('m2_portrait.png');

// ---------- touch interactions ----------
const wpt = await ev(`(()=>{const D=__lianyuan; const p=D.screenXY(-.8,1.3,.85); return {x:p[0],y:p[1],rip:D.ripples.list.length};})()`);
const topAt = await ev(`(()=>{const e=document.elementFromPoint(${wpt.x.toFixed(1)},${wpt.y.toFixed(1)}); return e?e.id||e.tagName:'none';})()`);
const touch = async (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
await touch('touchStart', wpt.x, wpt.y); await sleep(50); await touch('touchEnd', wpt.x, wpt.y); await sleep(220);
const tapRes = await ev(`(()=>{const D=__lianyuan; return {rip:D.ripples.list.length,yaw:D.state.goal.yaw};})()`);
check('touch tap on pond spawns ripple rings', topAt === 'gpu' && tapRes.rip >= wpt.rip + 3, `target=${topAt} @${wpt.x.toFixed(0)},${wpt.y.toFixed(0)} ripples ${wpt.rip}→${tapRes.rip}`);
const before = await ev(`(()=>{const s=__lianyuan.state; return {yaw:s.goal.yaw,pitch:s.goal.pitch};})()`);
await touch('touchStart', 195, 350);
for (let i = 1; i <= 6; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195 + i * 9, y: 350 + i * 4, id: 1, radiusX: 4, radiusY: 4, force: 1 }] }); await sleep(25); }
await touch('touchEnd', 0, 0); await sleep(260);
const after = await ev(`(()=>{const s=__lianyuan.state; return {yaw:s.goal.yaw,pitch:s.goal.pitch,view:s.view,active:document.querySelectorAll('.view-btn.active').length};})()`);
check('single-finger touch drag orbits camera', after.yaw < before.yaw - .15 && after.pitch > before.pitch + .06 && after.view === 'free', JSON.stringify({dyaw:+(after.yaw-before.yaw).toFixed(3),dpitch:+(after.pitch-before.pitch).toFixed(3),view:after.view,active:after.active}));

// ---------- drawer on mobile ----------
await ev(`document.getElementById('btnInfo').click()`); await sleep(450);
const drawer1 = await ev(`(()=>{const p=document.getElementById('infoPanel'), b=p.querySelector('.info-body'), r=p.getBoundingClientRect(); return {open:__lianyuan.state.drawerOpen,x:Math.round(r.x),w:Math.round(r.width),h:Math.round(r.height),sh:b.scrollHeight,ch:b.clientHeight,overflow:getComputedStyle(b).overflowY,layerRows:p.querySelectorAll('.layer').length, tech:document.getElementById('techStats').textContent};})()`);
check('mobile drawer opens full-width & scrollable', drawer1.open === true && drawer1.x >= 0 && drawer1.x <= 1 && drawer1.w === 390 && drawer1.h === 844 && drawer1.overflow === 'auto' && drawer1.sh > drawer1.ch && drawer1.layerRows === 7, JSON.stringify(drawer1));
await ev(`(()=>{const b=document.querySelector('#infoPanel .info-body'); b.scrollTop=b.scrollHeight; return b.scrollTop;})()`); await sleep(300);
await shot('m2_drawer.png');
const miniRect = await ev(`(()=>{const p=document.getElementById('infoPanel'), e=document.getElementById('dayPlayMini'); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth, topEl:(()=>{const t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return t?(t.closest('#dayPlayMini')?'dayPlayMini':(t.id||t.tagName)):'none';})()};})()`);
check('drawer 日晷 mini play button visible after scroll', miniRect.visible && miniRect.topEl === 'dayPlayMini' && miniRect.w >= 30, JSON.stringify(miniRect));
const h0 = await ev(`__lianyuan.state.hour`);
await touch('touchStart', miniRect.x, miniRect.y); await sleep(40); await touch('touchEnd', miniRect.x, miniRect.y); await sleep(950);
const day1 = await ev(`(()=>{const s=__lianyuan.state; const b=document.getElementById('dayPlayMini'); return {auto:s.dayAuto,h:s.hour,pressed:b.getAttribute('aria-pressed'),icon:b.innerHTML.length};})()`);
check('mobile drawer play toggles day flow & time advances', day1.auto === true && day1.pressed === 'true' && day1.h > h0 + .04, `hour ${h0.toFixed(2)} → ${day1.h.toFixed(2)}`);
await ev(`document.getElementById('dayPlayMini').click()`); await sleep(200);
check('mobile drawer play toggles off', (await ev(`__lianyuan.state.dayAuto`)) === false);
await ev(`(()=>{const el=document.querySelector('.time-range'); el.value='18.4'; el.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`); await sleep(600);
const dusk = await ev(`(()=>{const s=__lianyuan.state; return {h:s.hour, auto:s.dayAuto, cn:document.getElementById('timeCN').textContent, dst:document.querySelector('.timeHHMM').textContent, mini:document.getElementById('dayPlayMini').getAttribute('aria-pressed'), tech:document.getElementById('techStats').textContent};})()`);
check('mobile drawer time slider changes hour & UI to dusk', Math.abs(dusk.h - 18.4) < .02 && dusk.auto === false && dusk.dst === '18:24' && dusk.mini === 'false', JSON.stringify({h:+dusk.h.toFixed(2),dst:dusk.dst,cn:dusk.cn}));
await ev(`document.getElementById('infoClose').click()`); await sleep(450);
check('mobile close button closes drawer & canvas visible', (await ev(`__lianyuan.state.drawerOpen`)) === false && (await ev(`(()=>{const r=document.getElementById('gpu').getBoundingClientRect(); return r.width===390&&r.height===844;})()`)));
await shot('m2_dusk.png');

// ---------- landscape ----------
await ev(`__lianyuan.setView('panorama'); __lianyuan.setHour(6.85)`);
await setMobile(844, 390); await sleep(1400);
const layoutL = await ev(`(()=>{const $=s=>document.querySelector(s), R=e=>{const r=e.getBoundingClientRect(); return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),b:Math.round(r.bottom),r:Math.round(r.right)}}; const g=$('#gpu'); return {iw:innerWidth,ih:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight,canvas:[g.width,g.height],client:[g.clientWidth,g.clientHeight],brand:R($('.brand')),actions:R($('.top-actions')),dock:R($('.view-dock')),schedule:R($('.schedule-card')),timeCard:{display:getComputedStyle($('.time-card')).display,...R($('.time-card'))},err:__lianyuan.error,gpuErrors:__lianyuan.getCounts().gpuErrors,fps:__lianyuan.state.fps};})()`);
check('landscape 844×390 fits without overflow', layoutL.sw <= 844 && layoutL.ih === 390 && layoutL.canvas[0] === 1688 && layoutL.canvas[1] === 780 && layoutL.client[0] === 844 && layoutL.client[1] === 390, JSON.stringify({canvas:layoutL.canvas,client:layoutL.client,sw:layoutL.sw,sh:layoutL.sh}));
check('landscape cards do not overlap dock & no errors', layoutL.schedule.y >= layoutL.dock.b && layoutL.actions.r <= 844 && layoutL.err === null && layoutL.gpuErrors.length === 0, JSON.stringify({brand:layoutL.brand,actions:layoutL.actions,dock:layoutL.dock,schedule:layoutL.schedule,time:layoutL.timeCard,fps:layoutL.fps}));
await sleep(500); await shot('m2_landscape.png');

// ---------- sanity/network/logs ----------
const bad = events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)) || (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level)));
const ext = requests.filter(u => !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:'));
check('mobile: no console errors/warnings', bad.length === 0, bad.slice(0, 2).map(e => JSON.stringify(e.params).slice(0, 280)).join(' | '));
check('mobile: zero external requests', ext.length === 0, JSON.stringify(ext));
fs.writeFileSync(new URL('./mobile_results.json', import.meta.url), JSON.stringify({ results, layoutP, layoutL, requests }, null, 2));
console.log(`SUMMARY pass=${results.length - failed} fail=${failed} total=${results.length}`);
ws.close(); process.exit(failed ? 1 : 0);
