import fs from 'node:fs';
const port = 9333;
const here = 'C:/Users/hanjingyao/Desktop/中式园林/.build-tmp';
const sr = +(process.argv[2] || 32000);
const seconds = +(process.argv[3] || 127.5);
const out = process.argv[4] || `${here}/music_full.wav`;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = targets.find(t => t.type === 'page');
if (!target) { console.log('NO_PAGE'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
let id = 0; const pending = new Map(); const events = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else events.push(m); };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const evalv = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) { console.log('EXC', JSON.stringify(r.result.exceptionDetails).slice(0, 1200)); return null; } return r.result?.result?.value; };
await send('Runtime.enable');
const url = encodeURI('file:///' + here + '/garden.html?v=' + Date.now());
await send('Page.navigate', { url });
for (let i = 0; i < 120; i++) { await sleep(250); const s = await evalv('window.__lianyuan?.ready ? "1" : ""'); if (s === '1') break; }
console.log('READY', sr, seconds, out);
const expr = `(async () => {
  const t0 = performance.now();
  const b = await __lianyuan.renderMusic(${seconds}, ${sr});
  const L = b.getChannelData(0), R = b.getChannelData(1), n = L.length;
  const buf = new ArrayBuffer(n * 4); const view = new DataView(buf);
  let peak = 0, sum = 0, diff = 0, nan = 0, clipped = 0;
  for (let i = 0; i < n; i++) {
    const a = L[i], c = R[i];
    if (!Number.isFinite(a) || !Number.isFinite(c)) { nan++; continue; }
    const p = Math.max(Math.abs(a), Math.abs(c)); if (p > peak) peak = p;
    if (p > 0.999) clipped++;
    sum += a * a + c * c; diff += (a - c) * (a - c);
    view.setInt16(i * 4, Math.max(-32767, Math.min(32767, Math.round(a * 32767))), true);
    view.setInt16(i * 4 + 2, Math.max(-32767, Math.min(32767, Math.round(c * 32767))), true);
  }
  const bytes = new Uint8Array(buf); let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  const stats = { ms: Math.round(performance.now() - t0), n, sr: b.sampleRate, dur: b.duration, peak: +peak.toFixed(4), rms: +Math.sqrt(sum / (n * 2)).toFixed(4), sideRms: +Math.sqrt(diff / n).toFixed(4), nan, clipped };
  return JSON.stringify({ stats, pcm: btoa(bin) });
})()`;
const res = await evalv(expr);
if (!res) { console.log('RENDER_FAILED'); process.exit(1); }
const parsed = JSON.parse(res);
console.log('STATS', JSON.stringify(parsed.stats));
const pcm = Buffer.from(parsed.pcm, 'base64');
const hdr = Buffer.alloc(44);
hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + pcm.length, 4); hdr.write('WAVE', 8); hdr.write('fmt ', 12);
hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22); hdr.writeUInt32LE(sr, 24);
hdr.writeUInt32LE(sr * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write('data', 36); hdr.writeUInt32LE(pcm.length, 40);
fs.writeFileSync(out, Buffer.concat([hdr, pcm]));
console.log('WAV', out, (pcm.length + 44), 'bytes');
ws.close(); process.exit(0);
