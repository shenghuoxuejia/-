import fs from 'node:fs';
const port = 9333;
const here = 'C:/Users/hanjingyao/Desktop/中式园林/.build-tmp';
const args = Object.fromEntries(process.argv.slice(2).map(a => { const i = a.indexOf('='); return i < 0 ? [a, true] : [a.slice(0, i), a.slice(i + 1)]; }));
if (args.evalfile) args.eval = fs.readFileSync(args.evalfile, 'utf8');
const width = +(args.w || 1600), height = +(args.h || 1000), mobile = !!args.mobile;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find(t => t.type === 'page');
if (!target) { console.log('NO_PAGE'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const events = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else events.push(m); };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
const url = encodeURI('file:///' + here + '/garden.html?v=' + Date.now());
await send('Page.navigate', { url });
const evalv = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) return { __exc: r.result.exceptionDetails.text + ' ' + (r.result.exceptionDetails.exception?.description || '') }; return r.result?.result?.value; };
let status = null;
for (let i = 0; i < 120; i++) {
  await new Promise(r => setTimeout(r, 250));
  status = await evalv('JSON.stringify({ready: window.__lianyuan?.ready, error: window.__lianyuan?.error, loading: document.getElementById("loading")?.className})');
  if (typeof status === 'string') { const s = JSON.parse(status); if (s.ready || s.error) { status = s; break; } }
}
let out = null;
events.length = 0;
if (status && status.ready && args.eval) {
  out = await evalv(args.eval);
  await new Promise(r => setTimeout(r, +(args.wait || 500)));
}
if (status && status.ready && !args.eval) await new Promise(r => setTimeout(r, +(args.wait || 500)));
if (args.eval2) { out = await evalv(args.eval2); await new Promise(r => setTimeout(r, +(args.wait2 || 500))); }
if (args.eval3) { out = await evalv(args.eval3); await new Promise(r => setTimeout(r, +(args.wait3 || 500))); }
if (out !== null) console.log('EVAL_OUT', typeof out === 'string' ? out.slice(0, 4000) : out);
const info = await evalv('JSON.stringify({ready: window.__lianyuan?.ready, error: window.__lianyuan?.error, counts: window.__lianyuan?.getCounts?.(), state: window.__lianyuan?.state ? {hour: __lianyuan.state.hour, boatT: __lianyuan.state.boatT, fps: __lianyuan.state.fps, fish: __lianyuan.state.fishCount, cam: __lianyuan.state.cam, goal: __lianyuan.state.goal, tour: __lianyuan.state.tour, view: __lianyuan.state.view} : null})');
console.log('STATUS', JSON.stringify(status)); console.log('INFO', info);
if (args.out) {
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  if (shot.result?.data) { fs.writeFileSync(args.out, Buffer.from(shot.result.data, 'base64')); console.log('SHOT', args.out); } else console.log('SHOT_FAIL', JSON.stringify(shot).slice(0, 300));
}
const errs = events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)) || (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level)));
if (errs.length) {
  console.log('EVENTS', errs.length);
  for (const e of errs.slice(0, 18)) {
    if (e.method === 'Runtime.exceptionThrown') console.log('EXC', JSON.stringify(e.params.exceptionDetails).slice(0, 1800));
    else if (e.method === 'Runtime.consoleAPICalled') console.log('CONSOLE', e.params.type, e.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 2200));
    else console.log('LOG', e.params.entry.level, e.params.entry.text.slice(0, 1200), e.params.entry.url || '');
  }
}
ws.close(); process.exit(0);
