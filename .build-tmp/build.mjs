import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, 'src');
const read = (name) => fs.readFileSync(path.join(src, name), 'utf8');
let html = read('shell.html');
const css = read('style.css');
const wgsl = read('shaders.wgsl');
const js = ['app_01_core.js', 'app_02_scene.js', 'app_03_gpu.js', 'app_05_music.js', 'app_04_ui.js'].map(read).join('\n');
html = html.replace('/*__CSS__*/', () => css).replace('/*__WGSL__*/', () => wgsl).replace('//__JS__', () => js);
const out = process.argv[2] || 'C:\\Users\\hanjingyao\\Desktop\\中式园林\\方寸莲园.html';
fs.writeFileSync(out, html, 'utf8');
fs.writeFileSync(path.join(here, 'garden.html'), html, 'utf8');
console.log(`Built ${out} (${Buffer.byteLength(html, 'utf8')} bytes, ${html.split('\n').length} lines)`);
