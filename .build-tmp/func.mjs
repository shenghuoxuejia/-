// Functional end-to-end check for 方寸莲园 via Chrome DevTools Protocol
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const port = 9333;
const targetPath = process.argv[2];
const url = pathToFileURL(targetPath).href + '?v=' + Date.now();
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const events = []; const requests = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else { events.push(m); if (m.method === 'Network.requestWillBeSent') requests.push(m.params.request.url); } };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('Network.enable');
await send('Log.clear');
// neutralize whatever page the shared browser target was left on, so stale console entries can't leak into this run
await send('Page.navigate', { url: 'about:blank' }); await sleep(300); await send('Log.clear'); events.length = 0; requests.length = 0;
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Emulation.setTouchEmulationEnabled', { enabled: false });
await send('Page.navigate', { url });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error('EVAL: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 900)); return r.result?.result?.value; };
const results = [];
let failed = 0;
function check(name, cond, detail = '') { results.push({ name, ok: !!cond, detail }); if (!cond) failed++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  :: ' + detail : '')); }
let ready = false;
for (let i = 0; i < 100; i++) { await sleep(200); const s = await ev('JSON.stringify({ready:!!window.__lianyuan?.ready,err:window.__lianyuan?.error||null})'); if (s) { const j = JSON.parse(s); if (j.ready || j.err) { ready = j.ready; if (j.err) console.log('BOOT ERROR', j.err); break; } } }
check('page boots with WebGPU ready', ready);
if (!ready) { ws.close(); process.exit(1); }
await sleep(700);
const rectOf = async (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height,vis:cs.display!=='none'&&cs.visibility!=='hidden'&&r.width>0,pe:cs.pointerEvents};})()`);
const clickAt = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await sleep(40); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
const clickSel = async (sel) => { const r = await rectOf(sel); if (!r || !r.vis) throw new Error('not clickable ' + sel + ' ' + JSON.stringify(r)); const top = await ev(`(()=>{const e=document.elementFromPoint(${r.x},${r.y}); return e? (e.closest(${JSON.stringify(sel)})!==null):false;})()`); if (!top) { console.log('WARN overlay on ' + sel + ' at ' + r.x + ',' + r.y + ' -> ' + await ev(`(()=>{const e=document.elementFromPoint(${r.x},${r.y}); return e?e.tagName+'#'+e.id+'.'+e.className:'none';})()`)); } await clickAt(r.x, r.y); await sleep(120); };
const key = async (k, code, vk, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: text ?? '', unmodifiedText: text ?? '' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); await sleep(140); };

// ---------- 1. boot / structure / backend ----------
const boot = await ev(`(async()=>{
  const D=__lianyuan, a=navigator.gpu&&await navigator.gpu.requestAdapter(); const g=document.getElementById('gpu');
  return {lang:document.documentElement.lang, title:document.title, scripts:[...document.scripts].map(s=>s.src||'inline'), links:[...document.querySelectorAll('link[href]')].map(l=>l.href), imgs:[...document.images].map(i=>i.src), canvas:[g.width,g.height], client:[g.clientWidth,g.clientHeight], loading:document.getElementById('loading').className, fallbackHidden:document.getElementById('fallback').classList.contains('hidden'), webgpu:!!a, counts:D.getCounts(), stage:document.getElementById('stageName').textContent, time:document.getElementById('timeHHMM').textContent, cn:document.getElementById('timeCN').textContent, boatTime:document.getElementById('boatTime').textContent, hash:location.hash, resources:performance.getEntriesByType('resource').map(r=>r.name)};
})()`);
check('document is Chinese & titled 方寸莲园', boot.lang === 'zh-CN' && boot.title.includes('方寸莲园'), boot.title);
check('no external script/link/img tags', boot.scripts.every(s => s === 'inline') && boot.links.length === 0 && boot.imgs.length === 0, JSON.stringify({scripts:boot.scripts.length, links:boot.links, imgs:boot.imgs}));
check('adapter reports WebGPU', boot.webgpu);
check('canvas covers 1600×1000 viewport', boot.canvas[0] === 1600 && boot.canvas[1] === 1000 && boot.client[0] === 1600 && boot.client[1] === 1000, JSON.stringify({canvas:boot.canvas,client:boot.client}));
check('loading veil hidden, fallback hidden', boot.loading.includes('hidden') && boot.fallbackHidden, boot.loading);
check('no GPU errors at boot', boot.counts.gpuErrors.length === 0 && boot.counts.fish === 24 && boot.counts.lights >= 4 && boot.counts.verts > 100000, JSON.stringify(boot.counts));
check('initial stage UI 靠岸 / 07:24 / 辰时', boot.stage === '靠岸' && boot.time === '07:24' && boot.cn.includes('辰时'), [boot.stage, boot.time, boot.cn].join(' | '));
check('all resources inline (performance resource entries empty)', boot.resources.length === 0, JSON.stringify(boot.resources));

// ---------- 2. feed button ----------
const feedBefore = await ev(`(()=>{const D=__lianyuan; return {rip:D.ripples.list.length, active:D.state.feedActive};})()`);
await clickSel('#btnFeed');
await sleep(250);
const feedAfter = await ev(`(()=>{const D=__lianyuan; return {rip:D.ripples.list.length, active:D.state.feedActive, timer:D.state.feedTimer, toast:document.getElementById('toast').textContent, toastShow:document.getElementById('toast').classList.contains('show'), d:D.pondAt(D.state.feedPos[0],D.state.feedPos[1]), feedPos:D.state.feedPos};})()`);
check('投食 button starts feeding and shows toast', feedAfter.active === true && feedAfter.toast.includes('鱼食') && feedAfter.toastShow && feedAfter.d > .05, JSON.stringify({ripples:[feedBefore.rip, feedAfter.rip], toast:feedAfter.toast, d:feedAfter.d.toFixed(2), feedPos:feedAfter.feedPos}));
check('feeding spawns ripples at feed point', feedAfter.rip > feedBefore.rip);

// ---------- 3. canvas ripple click ----------
const wpt = await ev(`(()=>{const D=__lianyuan; const p=D.screenXY(-.95,1.3,.95); return {x:p[0],y:p[1],rip:D.ripples.list.length,yaw:D.state.goal.yaw};})()`);
const topAtWater = await ev(`(()=>{const e=document.elementFromPoint(${wpt.x.toFixed(1)},${wpt.y.toFixed(1)}); return e?e.id||e.tagName:'none';})()`);
await clickAt(wpt.x, wpt.y);
await sleep(200);
const ripAfter = await ev(`(()=>{const D=__lianyuan; return {rip:D.ripples.list.length,yaw:D.state.goal.yaw,pitch:D.state.goal.pitch};})()`);
check('clicking pond water spawns ripple rings (no camera move)', topAtWater === 'gpu' && ripAfter.rip >= wpt.rip + 3 && Math.abs(ripAfter.yaw - wpt.yaw) < 1e-6, `target=${topAtWater} pos=${wpt.x.toFixed(0)},${wpt.y.toFixed(0)} ripples ${wpt.rip}→${ripAfter.rip}`);

// ---------- 4. orbit drag / wheel ----------
const beforeDrag = await ev(`(()=>{const s=__lianyuan.state; return {yaw:s.goal.yaw,pitch:s.goal.pitch,dist:s.goal.dist};})()`);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800, y: 420, button: 'none' });
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 800, y: 420, button: 'left', buttons: 1, clickCount: 1 });
for (let i = 1; i <= 6; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 800 + i * 15, y: 420 + i * 5, button: 'left', buttons: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 890, y: 450, button: 'left', buttons: 0, clickCount: 1 });
await sleep(250);
const afterDrag = await ev(`(()=>{const s=__lianyuan.state; return {yaw:s.goal.yaw,pitch:s.goal.pitch,dist:s.goal.dist,view:s.view,activeBtns:document.querySelectorAll('.view-btn.active').length};})()`);
check('drag orbits camera (yaw & pitch respond)', Math.abs(afterDrag.yaw - beforeDrag.yaw) > .3 && afterDrag.pitch > beforeDrag.pitch + .06, JSON.stringify({dyaw:(afterDrag.yaw-beforeDrag.yaw).toFixed(3), pitch:afterDrag.pitch.toFixed(3)}));
check('manual orbit clears preset highlight (view=free)', afterDrag.view === 'free' && afterDrag.activeBtns === 0, JSON.stringify({view:afterDrag.view, active:afterDrag.activeBtns}));
await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 800, y: 450, deltaX: 0, deltaY: -180 });
await sleep(200);
const afterWheel = await ev(`__lianyuan.state.goal.dist`);
check('mouse wheel zooms in (distance shrinks)', afterWheel < afterDrag.dist - 1, `${afterDrag.dist.toFixed(2)} → ${afterWheel.toFixed(2)}`);

// ---------- 5. view presets via clicks + keys ----------
await clickSel('.view-btn[data-view="shore"]');
await sleep(1200);
const shore = await ev(`(()=>{const s=__lianyuan.state; const a=document.querySelector('.view-btn.active')?.dataset.view; return {view:s.view, active:a, yaw:s.cam.yaw,pitch:s.cam.pitch,dist:s.cam.dist,target:s.cam.target, gdist:s.goal.dist};})()`);
check('临水 button sets shore preset & active chip', shore.view === 'shore' && shore.active === 'shore' && Math.abs(shore.yaw + .52) < .03 && Math.abs(shore.pitch - .27) < .03, JSON.stringify({yaw:+shore.yaw.toFixed(3),pitch:+shore.pitch.toFixed(3),dist:+shore.dist.toFixed(2)}));
await ev(`document.activeElement && document.activeElement.blur()`);
await key('3', 'Digit3', 51, '3');
await sleep(1100);
const keyGate = await ev(`(()=>{const s=__lianyuan.state; return {view:s.view, active:document.querySelector('.view-btn.active')?.dataset.view, yaw:s.cam.yaw, tx:s.goal.target[0], tz:s.goal.target[2]};})()`);
check('key 3 switches to 月门 (gate) preset', keyGate.view === 'gate' && keyGate.active === 'gate' && Math.abs(keyGate.tx - .42) < .03 && Math.abs(keyGate.tz + 2.05) < .03, JSON.stringify(keyGate));

// ---------- 6. tour ----------
await clickSel('#btnTour');
await sleep(900);
const tour1 = await ev(`(()=>{const s=__lianyuan.state; const b=document.getElementById('btnTour'); return {tour:s.tour, pressed:b.getAttribute('aria-pressed'), active:document.querySelectorAll('.view-btn.active').length, yaw:s.goal.yaw};})()`);
check('自动巡游 starts tour (aria-pressed, no active preset)', tour1.tour === true && tour1.pressed === 'true' && tour1.active === 0, JSON.stringify(tour1));
await sleep(800);
const tour2 = await ev(`__lianyuan.state.goal.yaw`);
check('tour advances camera yaw over time', tour2 > tour1.yaw + .04, `${tour1.yaw.toFixed(3)} → ${tour2.toFixed(3)}`);
await clickSel('#btnTour');
await sleep(150);
check('自动巡游 toggles off', (await ev(`__lianyuan.state.tour`)) === false);
// pause tour state; return to panorama for later checks
await clickSel('.view-btn[data-view="panorama"]');
await sleep(1000);

// ---------- 7. boat schedule UI ----------
await clickSel('.stage-chip[data-stage="bridge"]');
await sleep(650);
const boatBridge = await ev(`(()=>{const s=__lianyuan.state; return {t:s.boatT, auto:s.boatAuto, stage:document.getElementById('stageName').textContent, chip:document.querySelector('.stage-chip.active')?.dataset.stage, mood:document.getElementById('boatMood').textContent, toast:document.getElementById('toast').textContent, played:document.getElementById('boatPlay').getAttribute('aria-pressed')};})()`);
check('stage chip 穿桥 jumps & runs boat (toast, UI)', boatBridge.auto === true && boatBridge.stage === '穿桥' && boatBridge.chip === 'bridge' && boatBridge.t > 17.3 && boatBridge.t < 19.0 && boatBridge.toast.includes('舟行已至') && boatBridge.played === 'true', JSON.stringify({t:+boatBridge.t.toFixed(2),stage:boatBridge.stage,toast:boatBridge.toast}));
await clickSel('#boatPlay');
const boatPausedA = await ev(`(()=>{const s=__lianyuan.state; return {t:s.boatT, auto:s.boatAuto, pressed:document.getElementById('boatPlay').getAttribute('aria-pressed')};})()`);
await sleep(450);
const boatPausedB = await ev(`__lianyuan.state.boatT`);
check('boat pause button halts schedule', boatPausedA.auto === false && boatPausedA.pressed === 'false' && Math.abs(boatPausedB - boatPausedA.t) < .003, `t ${boatPausedA.t.toFixed(3)} → ${boatPausedB.toFixed(3)}`);
await clickSel('#boatPlay');
await sleep(500);
const boatResumed = await ev(`(()=>{const s=__lianyuan.state; return {t:s.boatT, auto:s.boatAuto};})()`);
check('boat resume button continues schedule', boatResumed.auto === true && boatResumed.t > boatPausedB + .25, `t ${boatPausedB.toFixed(2)} → ${boatResumed.t.toFixed(2)}`);
const scrub = await ev(`(()=>{const el=document.getElementById('boatRange'); el.value='35.0'; el.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
await sleep(250);
const boatScrub = await ev(`(()=>{const s=__lianyuan.state; return {t:s.boatT, auto:s.boatAuto, stage:document.getElementById('stageName').textContent, chip:document.querySelector('.stage-chip.active')?.dataset.stage, mood:document.getElementById('boatMood').textContent, bt:document.getElementById('boatTime').textContent, pressed:document.getElementById('boatPlay').getAttribute('aria-pressed')};})()`);
check('boat slider scrubs to 绕池 and pauses', Math.abs(boatScrub.t - 35) < .02 && boatScrub.auto === false && boatScrub.stage === '绕池' && boatScrub.chip === 'tour' && boatScrub.bt.startsWith('00:35') && boatScrub.pressed === 'false', JSON.stringify(boatScrub));
// wrap-around: set near end & play > 0.6s should enter dock stage and keep auto
await ev(`(()=>{const el=document.getElementById('boatRange'); el.value='63.7'; el.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('boatPlay').click(); return true;})()`);
await sleep(900);
const boatWrap = await ev(`(()=>{const s=__lianyuan.state; return {t:s.boatT, auto:s.boatAuto, stage:document.getElementById('stageName').textContent, chip:document.querySelector('.stage-chip.active')?.dataset.stage};})()`);
check('boat cycle wraps 64s back to 靠岸', boatWrap.auto === true && boatWrap.t < 2 && boatWrap.stage === '靠岸' && boatWrap.chip === 'dock', JSON.stringify({t:+boatWrap.t.toFixed(2),stage:boatWrap.stage}));

// ---------- 8. time controls ----------
const h0 = await ev(`__lianyuan.state.hour`);
await clickSel('#dayPlay');
await sleep(1000);
const dayRun = await ev(`(()=>{const s=__lianyuan.state; return {h:s.hour, auto:s.dayAuto, pressed:document.getElementById('dayPlay').getAttribute('aria-pressed'), icon:document.getElementById('dayPlayIcon').innerHTML.length};})()`);
check('day play starts slow daylight flow', dayRun.auto === true && dayRun.pressed === 'true' && dayRun.h > h0 + .05 && dayRun.h < h0 + .5, `hour ${h0.toFixed(2)} → ${dayRun.h.toFixed(2)}`);
await clickSel('#dayPlay');
const hP = await ev(`__lianyuan.state.hour`);
await sleep(350);
const hP2 = await ev(`(()=>{const s=__lianyuan.state; return {h:s.hour, auto:s.dayAuto};})()`);
check('day pause stops time', hP2.auto === false && Math.abs(hP2.h - hP) < .001, `${hP.toFixed(3)} → ${hP2.h.toFixed(3)}`);
await ev(`(()=>{const el=document.getElementById('dayRange'); el.value='21.5'; el.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
await sleep(180);
const night = await ev(`(()=>{const s=__lianyuan.state; return {h:s.hour, auto:s.dayAuto, cn:document.getElementById('timeCN').textContent, hm:document.getElementById('timeHHMM').textContent, meta:document.getElementById('lightMeta').textContent, range:s.hour};})()`);
check('time slider 21.5 → 亥时·月夜 21:30', Math.abs(night.h - 21.5) < .01 && night.hm === '21:30' && night.cn.includes('亥时') && night.cn.includes('月夜') && night.auto === false, JSON.stringify({cn:night.cn,hm:night.hm,meta:night.meta}));
// space toggles day when focus not on a control
await ev(`document.activeElement && document.activeElement.blur()`);
await key(' ', 'Space', 32, ' ');
const spaceOn = await ev(`__lianyuan.state.dayAuto`);
await key(' ', 'Space', 32, ' ');
const spaceOff = await ev(`__lianyuan.state.dayAuto`);
check('Space key toggles day flow on/off', spaceOn === true && spaceOff === false, `on=${spaceOn} off=${spaceOff}`);
await ev(`(()=>{const el=document.getElementById('dayRange'); el.value='6.85'; el.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);

// ---------- 9. info drawer ----------
await clickSel('#btnInfo');
await sleep(400);
const drawer1 = await ev(`(()=>{const s=__lianyuan.state, p=document.getElementById('infoPanel'); return {open:s.drawerOpen, cls:p.classList.contains('open'), hidden:p.getAttribute('aria-hidden'), expanded:document.getElementById('btnInfo').getAttribute('aria-expanded'), rect:p.getBoundingClientRect().toJSON(), sw:document.documentElement.scrollWidth, iw:innerWidth, x:p.querySelector('#infoClose')?.getBoundingClientRect().toJSON(), layerCount:p.querySelectorAll('.layer-row').length, stats:document.getElementById('techStats').textContent};})()`);
check('info drawer opens with aria sync & content', drawer1.open === true && drawer1.cls && drawer1.hidden === 'false' && drawer1.expanded === 'true' && drawer1.rect.x >= 1000 && drawer1.rect.width > 300, JSON.stringify({x:Math.round(drawer1.rect.x), w:Math.round(drawer1.rect.width), rows:drawer1.layerCount, tech:drawer1.stats}));
await key('Escape', 'Escape', 27, '');
await sleep(300);
const drawer2 = await ev(`(()=>{const p=document.getElementById('infoPanel'); return {open:__lianyuan.state.drawerOpen, hidden:p.getAttribute('aria-hidden'), expanded:document.getElementById('btnInfo').getAttribute('aria-expanded')};})()`);
check('Escape closes drawer', drawer2.open === false && drawer2.hidden === 'true' && drawer2.expanded === 'false', JSON.stringify(drawer2));
await clickSel('#btnInfo'); await sleep(300); await clickSel('#infoClose'); await sleep(300);
check('info close button closes drawer', (await ev(`__lianyuan.state.drawerOpen`)) === false);

// ---------- 10. runtime stability ----------
await sleep(2600);
const steady = await ev(`(()=>{const D=__lianyuan, s=D.state, f=D.fish; const out=f.filter(k=>D.pondAt(k.x,k.z)<.055||Math.abs(k.x)>2.36||Math.abs(k.z)>2.36).map(k=>({x:+k.x.toFixed(2),z:+k.z.toFixed(2),d:+D.pondAt(k.x,k.z).toFixed(2)})); const rb=f.reduce((m,k)=>Math.max(m,Math.abs(k.x),Math.abs(k.z)),0); return {fish:f.length, out, rb:+rb.toFixed(3), gpuErrors:D.getCounts().gpuErrors, fps:s.fps, rip:D.ripples.list.length, ripCount:D.ripples.count, err:D.error, hour:s.hour, boatT:s.boatT, toast:document.getElementById('toast').textContent};})()`);
check('24 koi remain in pond & inside cut faces', steady.fish === 24 && steady.out.length === 0, 'maxAbsXZ=' + steady.rb + ' offenders=' + JSON.stringify(steady.out));
check('rendering steady: no errors, no GPU validation errors, healthy fps', steady.err === null && steady.gpuErrors.length === 0 && steady.fps >= 20, JSON.stringify({fps:steady.fps,ripples:steady.rip,activeRipples:steady.ripCount,err:steady.err,gpuErrors:steady.gpuErrors}));
// touch / responsive-specific checks executed in separate run

// ---------- 11. network audit & console ----------
const offenders = requests.filter(u => !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:'));
const consoleBad = events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)) || (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level)));
check('zero external network requests', offenders.length === 0, 'requests=' + requests.length + ' offenders=' + JSON.stringify(offenders));
check('zero console errors/warnings or exceptions', consoleBad.length === 0, consoleBad.slice(0, 3).map(e => JSON.stringify(e.params).slice(0, 300)).join(' | '));
console.log('REQUESTS', JSON.stringify(requests));
fs.writeFileSync(new URL('./func_results.json', import.meta.url), JSON.stringify({ results, requests, consoleBad, steady }, null, 2));
console.log(`SUMMARY pass=${results.length - failed} fail=${failed} total=${results.length}`);
ws.close(); process.exit(failed ? 1 : 0);
