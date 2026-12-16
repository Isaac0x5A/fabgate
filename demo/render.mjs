import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = 'C:/Users/MR/fabgate';
const OUT = path.join(ROOT, 'demo/out/video7');
const FRAMES = path.join(ROOT, 'demo/out/frames');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

fs.mkdirSync(OUT, { recursive: true });

const slides = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo/slides.json'), 'utf8'));

const CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;width:1280px;height:720px;overflow:hidden;background:#04060c;
  font-family:"Microsoft YaHei","Segoe UI",sans-serif}
.layer{position:absolute;inset:0}
.grid{background-image:linear-gradient(rgba(64,158,255,.07) 1px,transparent 1px),
  linear-gradient(90deg,rgba(64,158,255,.07) 1px,transparent 1px);background-size:44px 44px;
  mask-image:radial-gradient(circle at 50% 45%,#000 55%,transparent 100%)}
.glowA{background:radial-gradient(circle at 12% 8%,rgba(34,120,255,.45),transparent 55%)}
.glowB{background:radial-gradient(circle at 88% 92%,rgba(34,211,238,.28),transparent 55%)}
.vig{background:radial-gradient(ellipse at 50% 50%,transparent 45%,rgba(0,0,0,.72) 100%)}
.scan{background:repeating-linear-gradient(0deg,rgba(255,255,255,.028) 0 1px,transparent 1px 3px)}
header{position:absolute;left:56px;top:40px;right:56px;display:flex;justify-content:space-between;
  align-items:center;font-family:Consolas,monospace;font-size:13px;letter-spacing:2px}
.tag{color:#5fb6ff}
.ch{color:#2b6ea8}
.ch::before{content:"";display:inline-block;width:6px;height:6px;background:#22d3ee;margin-right:8px;
  box-shadow:0 0 10px #22d3ee;vertical-align:1px}
main{position:absolute;left:56px;right:56px;top:104px;bottom:96px;display:flex;gap:34px;align-items:center}
.left{flex:1 1 46%;min-width:0}
h1{margin:0;font-size:42px;line-height:1.18;color:#eaf6ff;font-weight:700;letter-spacing:1px;
  text-shadow:0 0 26px rgba(64,160,255,.55)}
.rule{width:96px;height:3px;margin:18px 0 16px;
  background:linear-gradient(90deg,#22d3ee,#3b82f6);box-shadow:0 0 14px rgba(34,211,238,.8)}
.sub{margin:0;font-size:19px;line-height:1.65;color:#8fb4d6;letter-spacing:.5px}
.panel{flex:1 1 54%;height:100%;position:relative;border:1px solid rgba(64,158,255,.35);
  background:rgba(6,12,22,.72);box-shadow:0 0 40px rgba(28,100,200,.25) inset,0 0 24px rgba(28,100,200,.18);
  overflow:hidden;display:flex;align-items:center;justify-content:center}
.panel img{width:100%;height:100%;object-fit:contain;filter:saturate(1.05) contrast(1.05)}
.panel.crop img{object-fit:cover;object-position:center 22%}
.panel::before,.panel::after{content:"";position:absolute;width:22px;height:22px;border:2px solid #22d3ee}
.panel::before{left:-1px;top:-1px;border-right:0;border-bottom:0}
.panel::after{right:-1px;bottom:-1px;border-left:0;border-top:0}
.hint{position:absolute;right:10px;top:8px;font-family:Consolas,monospace;font-size:11px;color:#3d7fb8;
  letter-spacing:1px}
.code{flex:1 1 58%;height:100%;border:1px solid rgba(34,211,238,.28);background:rgba(3,8,16,.86);
  padding:18px 20px;overflow:hidden;box-shadow:0 0 30px rgba(20,80,160,.18) inset}
.code pre{margin:0;font-family:Consolas,"Courier New",monospace;font-size:13.6px;line-height:1.62;
  color:#9fd2f5;white-space:pre}
.code .k{color:#4ea6ff}
.code .s{color:#7ee0c0}
.code .c{color:#4a6b88}
.pill{display:inline-block;margin-top:14px;padding:6px 12px;border:1px solid rgba(34,211,238,.5);
  font-family:Consolas,monospace;font-size:12px;color:#7fd6ff;letter-spacing:1px}
footer{position:absolute;left:56px;right:56px;bottom:34px;display:flex;align-items:center;gap:16px;
  font-family:Consolas,monospace;font-size:12px;color:#3f6c96;letter-spacing:1px}
.bar{flex:1;height:3px;background:rgba(64,158,255,.16);position:relative;overflow:hidden}
.bar i{position:absolute;left:0;top:0;height:100%;
  background:linear-gradient(90deg,#22d3ee,#3b82f6);box-shadow:0 0 12px rgba(34,211,238,.9)}
.title-only h1{font-size:58px}
.title-only main{align-items:flex-start;padding-top:34px;display:block}
.title-only .sub{font-size:22px;margin-top:6px;color:#9dc2e0}
`;

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function codeBlock(lines) {
  const body = lines.map((l) => {
    let t = esc(l);
    if (/^\s*\/\//.test(l)) { return `<span class="c">${t}</span>`; }
    t = t.replace(/(&quot;.*?&quot;|"[^"]*")/g, '<span class="s">$1</span>');
    t = t.replace(/\b(var|await|const|return|async|function|new)\b/g, '<span class="k">$1</span>');
    return t;
  }).join('\n');
  return `<div class="code"><pre>${body}</pre></div>`;
}

let n = 0;
for (const s of slides) {
  n++;
  const idx = String(n).padStart(2, '0');
  const total = slides.length;
  const pct = Math.round((n / total) * 100);
  const cls = s.image || s.lines ? '' : 'title-only';
  const hasImg = !!s.image;
  const imgPath = hasImg ? path.join(FRAMES, s.image).replace(/\\/g, '/') : '';

  const left = `
    <section class="left">
      <h1>${esc(s.title)}</h1>
      <div class="rule"></div>
      <p class="sub">${esc(s.subtitle || '')}</p>
      ${s.pill ? `<div class="pill">${esc(s.pill)}</div>` : ''}
    </section>`;

  let right = '';
  if (hasImg) {
    const crop = s.image === 'board-06-crop.png' ? ' crop' : '';
    right = `<section class="panel${crop}"><span class="hint">CAPTURE ${idx}</span><img src="file:///${imgPath}"></section>`;
  } else if (s.lines) {
    right = codeBlock(s.lines);
  }

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
  <div class="layer grid"></div>
  <div class="layer glowA"></div>
  <div class="layer glowB"></div>
  <div class="layer vig"></div>
  <div class="layer scan"></div>
  <header><span class="tag">FABGATE // ${idx}</span><span class="ch">${esc(s.chapter || 'LOG')}</span></header>
  <main class="${cls}">${left}${right}</main>
  <footer><span>${idx}/${total}</span><div class="bar"><i style="width:${pct}%"></i></div><span>AI × JLCEDA</span></footer>
  </body></html>`;

  const htmlFile = path.join(OUT, `slide-${idx}.html`);
  const pngFile = path.join(OUT, `slide-${idx}.png`);
  fs.writeFileSync(htmlFile, html, 'utf8');

  const res = spawnSync(EDGE, [
    '--headless', '--disable-gpu', '--hide-scrollbars',
    '--window-size=1280,720', '--force-device-scale-factor=2',
    `--screenshot=${pngFile}`,
    `file:///${htmlFile.replace(/\\/g, '/')}`
  ], { encoding: 'utf8', windowsHide: true });

  if (!fs.existsSync(pngFile)) {
    console.error('FAILED', idx, res.stderr);
    process.exit(1);
  }
  process.stdout.write(`slide-${idx}.png\n`);
}
console.log('rendered', n);
