// Clean-engine audio check: per-instrument stems & balance (no loop prerender any more)
import { pathToFileURL } from 'node:url';
const port = 9333;
const html = process.argv[2] || 'C:/Users/hanjingyao/Desktop/中式园林/方寸莲园.html';
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const events = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else events.push(m); };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const evalv = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) { console.log('EXC', JSON.stringify(r.result.exceptionDetails).slice(0, 1500)); return null; } return r.result?.result?.value; };
await send('Runtime.enable'); await send('Log.enable');
await send('Page.navigate', { url: pathToFileURL(html).href + '?v=' + Date.now() });
for (let i = 0; i < 160; i++) { await sleep(250); const s = await evalv('window.__lianyuan?.ready ? "1" : ""'); if (s === '1') break; }
console.log('READY');
const stems = [
  ['full', { pad: 1, harp: 1, bass: 1, bow: 1, flute: 1, wet: 1 }],
  ['dry', { pad: 1, harp: 1, bass: 1, bow: 1, flute: 1, wet: 0 }],
  ['pad', { pad: 1, harp: 0, bass: 0, bow: 0, flute: 0, wet: 0 }],
  ['harp', { pad: 0, harp: 1, bass: 0, bow: 0, flute: 0, wet: 0 }],
  ['bass', { pad: 0, harp: 0, bass: 1, bow: 0, flute: 0, wet: 0 }],
  ['bow', { pad: 0, harp: 0, bass: 0, bow: 1, flute: 0, wet: 0 }],
  ['flute', { pad: 0, harp: 0, bass: 0, bow: 0, flute: 1, wet: 0 }],
];
for (const [name, g] of stems) {
  const expr = `(async()=>{const b=await __lianyuan.renderMusic(32,22050,{gains:${JSON.stringify(g)}}); const L=b.getChannelData(0),R=b.getChannelData(1),sr=b.sampleRate; const out={}; for(const [tag,a,z] of [['intro',0.6,7.5],['A',11,32]]){let s=0,p=0,n=0; for(let i=Math.floor(a*sr);i<Math.floor(z*sr);i++){const x=(L[i]+R[i])*.5; s+=x*x; n++; const q=Math.max(Math.abs(L[i]),Math.abs(R[i])); if(q>p)p=q;} out[tag]={rms:+(10*Math.log10(Math.max(s/n,1e-12))).toFixed(1),peak:+p.toFixed(3)};} return JSON.stringify(out);})()`;
  const r = await evalv(expr); console.log(name.padEnd(8), r);
}
const errs = events.filter(e => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error','warning'].includes(e.params.type)) || (e.method === 'Log.entryAdded' && ['error','warning'].includes(e.params.entry.level))).map(e => e.params?.entry?.text || e.params?.args?.map(a=>a.value).join(' ') || e.method);
console.log('EVENTS', JSON.stringify(errs));
ws.close(); process.exit(0);
