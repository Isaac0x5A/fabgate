// FabGate 案例回归：node cases/run.mjs
// 每个案例都断言「错误检查集合 + 警告检查集合 + 结论」，避免 OR 式松散断言。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBom, loadPnp, loadNetlist, loadPcbComponentsFile } from '../src/parse.mjs';
import { runChecks } from '../src/checks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = path.join(root, 'cases', 'fixtures', 'pass');
const generated = path.join(root, 'cases', 'generated');
fs.mkdirSync(generated, { recursive: true });

function readTextAuto(file) {
  const b = fs.readFileSync(file);
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) { return b.slice(2).toString('utf16le'); }
  return b.toString('utf8');
}

const passBom = readTextAuto(path.join(fixtures, 'bom.csv'));
const passPnp = readTextAuto(path.join(fixtures, 'pnp.csv'));
const passNet = fs.readFileSync(path.join(fixtures, 'netlist.json'), 'utf8');
const passOutline = fs.readFileSync(path.join(fixtures, 'outline.json'), 'utf8');
const passComponents = loadPcbComponentsFile(path.join(fixtures, 'pcb_components.json'));

let failures = 0;
function ok(cond, message) {
  if (cond) {
    console.log(`  ok   ${message}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${message}`);
  }
}

function writeCase(name, files) {
  const dir = path.join(generated, name);
  fs.mkdirSync(dir, { recursive: true });
  const out = {};
  for (const [key, text] of Object.entries(files)) {
    const file = path.join(dir, key);
    fs.writeFileSync(file, text, 'utf8');
    out[key] = file;
  }
  return out;
}

function evalCase(name, { bom = passBom, pnp = passPnp, net = passNet, outline = passOutline, components = passComponents, withOutline = true, edgeMarginMm = 0 } = {}) {
  const files = writeCase(name, { 'bom.csv': bom, 'pnp.csv': pnp, 'netlist.json': net });
  let outlinePath = null;
  if (withOutline && outline) {
    outlinePath = path.join(generated, name, 'outline.json');
    fs.writeFileSync(outlinePath, outline, 'utf8');
  }
  const bomResult = loadBom([files['bom.csv']]);
  const pnpResult = loadPnp([files['pnp.csv']]);
  const netlist = loadNetlist([{ page: 'netlist.json', uuid: '', text: fs.readFileSync(files['netlist.json'], 'utf8') }]);
  const model = {
    bom: bomResult,
    pnp: pnpResult,
    netlist,
    outlines: outlinePath ? JSON.parse(fs.readFileSync(outlinePath, 'utf8')) : [],
    pcbComponents: components,
    edgeMarginMm
  };
  const result = runChecks(model, { edgeMarginMm });
  return { result, files, bomResult, pnpResult, netlist };
}

function errChecks(result) {
  return [...new Set(result.issues.filter((i) => i.severity === 'ERROR').map((i) => i.check))].sort();
}
function warnChecks(result) {
  return [...new Set(result.issues.filter((i) => i.severity === 'WARN').map((i) => i.check))].sort();
}
function infoChecks(result) {
  return [...new Set(result.issues.filter((i) => i.severity === 'INFO').map((i) => i.check))].sort();
}
function skippedChecks(result) {
  return [...new Set(result.issues.filter((i) => i.severity === 'SKIPPED').map((i) => i.check))].sort();
}
function eqSet(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected.slice().sort());
}

console.log('1) case-pass：三件套 + 板框 + PCB 元件清单 全量输入 → PASS');
{
  const { result } = evalCase('case-pass');
  ok(result.summary.ERROR === 0, `错误 0（实际 ${result.summary.ERROR}）`);
  ok(eqSet(errChecks(result), []), `错误检查项为空（实际 ${errChecks(result).join(',') || '无'}）`);
  ok(eqSet(warnChecks(result), []), `警告检查项为空（实际 ${warnChecks(result).join(',') || '无'}）`);
  ok(eqSet(skippedChecks(result), []), `无跳过项（实际 ${skippedChecks(result).join(',') || '无'}）`);
  ok(infoChecks(result).join(',') === 'V1,V2,V3,V4,V5', `V1–V5 全部给出通过提示（实际 ${infoChecks(result).join(',')}）`);
  ok(result.verdict === 'PASS', `结论 PASS（实际 ${result.verdict}）`);
  ok(result.summary.INFO === 6, `提示 6 条 = V1x2 + V2x2 + V3/V4/V5（实际 ${result.summary.INFO}）`);
}

console.log('2) case-bom-broken：删掉 BOM 含 C1/C5 的行 → 只报 V6');
{
  const lines = passBom.split(/\r?\n/);
  const header = lines[0].split('\t').map((h) => h.replace(/^"|"$/g, ''));
  const di = header.indexOf('Designator');
  const kept = lines.filter((line) => {
    if (!line.trim() || line === lines[0]) { return true; }
    const cols = line.split('\t');
    return !String(cols[di] || '').replace(/"/g, '').split(',').includes('C1');
  });
  ok(di >= 0 && kept.length === lines.length - 1, '已构造：BOM 少 C1/C5 行（Quantity=2 那一行）');
  const { result } = evalCase('case-bom-broken', { bom: kept.join('\n') });
  ok(eqSet(errChecks(result), ['V6']), `错误检查项 = [V6]（实际 ${errChecks(result).join(',')}）`);
  ok(result.summary.ERROR === 1, `错误 1 条（实际 ${result.summary.ERROR}）`);
}

console.log('3) case-angle-flip：D2 转 90°、R1 转 45° → V4 错误 + V4 警告');
{
  const lines = passPnp.split(/\r?\n/);
  let hitD2 = false;
  let hitR1 = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^"D2"\t/.test(lines[i])) {
      lines[i] = lines[i].replace(/"\d+"\t"Yes"/, '"90"\t"Yes"');
      hitD2 = true;
    }
    if (/^"R1"\t/.test(lines[i])) {
      lines[i] = lines[i].replace(/"\d+"\t"Yes"/, '"45"\t"Yes"');
      hitR1 = true;
    }
  }
  ok(hitD2 && hitR1, '已构造：D2→90°，R1→45°');
  const { result } = evalCase('case-angle-flip', { pnp: lines.join('\n') });
  ok(eqSet(errChecks(result), ['V4']), `错误检查项 = [V4]（实际 ${errChecks(result).join(',')}）`);
  ok(eqSet(warnChecks(result), ['V4']), `警告检查项 = [V4]（实际 ${warnChecks(result).join(',')}）`);
  ok(result.summary.ERROR === 1 && result.summary.WARN === 1, `错误 1 / 警告 1（实际 ${result.summary.ERROR}/${result.summary.WARN}）`);
}

console.log('4) case-qty-mismatch：BOM 首行 Quantity +1 → 只报 V3');
{
  const lines = passBom.split(/\r?\n/);
  const header = lines[0].split('\t').map((h) => h.replace(/^"|"$/g, ''));
  const qi = header.indexOf('Quantity');
  ok(qi >= 0, `BOM 有 Quantity 列（第 ${qi} 列）`);
  let patched = false;
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) { continue; }
    const cols = lines[i].split('\t');
    const q = Number(String(cols[qi]).replace(/"/g, ''));
    if (Number.isFinite(q)) {
      cols[qi] = String(q + 1);
      lines[i] = cols.join('\t');
      patched = true;
      break;
    }
  }
  ok(patched, '已构造：首行 Quantity 改大 1');
  const { result } = evalCase('case-qty-mismatch', { bom: lines.join('\n') });
  ok(eqSet(errChecks(result), ['V3']), `错误检查项 = [V3]（实际 ${errChecks(result).join(',')}）`);
  ok(result.summary.ERROR === 1, `错误 1 条（实际 ${result.summary.ERROR}）`);
}

console.log('5) case-footprint-mismatch：PnP 的 C2 封装改 C0603 → 只报 V2');
{
  const patched = passPnp.replace(/^("C2"\t[^\t]*\t)"C0805"/m, '$1"C0603"');
  ok(patched !== passPnp, '已构造：PnP C2 封装 C0805→C0603');
  const { result } = evalCase('case-footprint-mismatch', { pnp: patched });
  ok(eqSet(errChecks(result), ['V2']), `错误检查项 = [V2]（实际 ${errChecks(result).join(',')}）`);
  ok(result.summary.ERROR === 1, `错误 1 条（实际 ${result.summary.ERROR}）`);
}

console.log('6) case-unnumbered：PnP 的 C1 改成 C? → V0 + V1 + V6');
{
  const patched = passPnp.replace('"C1"\t', '"C?"\t');
  ok(patched !== passPnp, '已构造：PnP C1→C?');
  const { result } = evalCase('case-unnumbered', { pnp: patched });
  ok(eqSet(errChecks(result), ['V0', 'V1', 'V6']), `错误检查项 = [V0,V1,V6]（实际 ${errChecks(result).join(',')}）`);
}

console.log('7) case-no-netlist：不给网表 → 不误报，V1/V2/V6 记为跳过，结论 INCOMPLETE');
{
  const files = writeCase('case-no-netlist', { 'bom.csv': passBom, 'pnp.csv': passPnp });
  const bomResult = loadBom([files['bom.csv']]);
  const pnpResult = loadPnp([files['pnp.csv']]);
  const netlist = loadNetlist([]);
  const model = { bom: bomResult, pnp: pnpResult, netlist, outlines: [JSON.parse(passOutline)], pcbComponents: passComponents };
  const r2 = runChecks(model);
  ok(r2.summary.ERROR === 0, `错误 0（实际 ${r2.summary.ERROR}）`);
  ok(eqSet(skippedChecks(r2), ['V1', 'V2', 'V6']), `跳过项 = [V1,V2,V6]（实际 ${skippedChecks(r2).join(',')}）`);
  ok(r2.verdict === 'INCOMPLETE', `结论 INCOMPLETE（实际 ${r2.verdict}）`);
  const r3 = evalCase('case-empty-netfile', { net: '{}' }).result;
  ok(r3.summary.ERROR === 0 && r3.verdict === 'INCOMPLETE', '空网表文件等同未提供，不误报');
}

console.log('8) case-board-outside：板框缩到 20×20mm → 只报 V5');
{
  const small = JSON.stringify({ pcb: 'PCB3_1', units: 'mm', minX: 1.524, minY: 5.08, maxX: 20, maxY: 20 });
  const { result } = evalCase('case-board-outside', { outline: small });
  ok(eqSet(errChecks(result), ['V5']), `错误检查项 = [V5]（实际 ${errChecks(result).join(',')}）`);
  ok(result.summary.ERROR === 1, `错误 1 条（实际 ${result.summary.ERROR}）`);
}

console.log('9) case-no-outline：不给板框 → 不误报，V5 跳过，结论 INCOMPLETE');
{
  const { result } = evalCase('case-no-outline', { withOutline: false });
  ok(result.summary.ERROR === 0, `错误 0（实际 ${result.summary.ERROR}）`);
  ok(eqSet(skippedChecks(result), ['V5']), `跳过项 = [V5]（实际 ${skippedChecks(result).join(',')}）`);
  ok(result.verdict === 'INCOMPLETE', `结论 INCOMPLETE（实际 ${result.verdict}）`);
}

console.log('10) case-margin：板框左边界刚好切掉最左位号 0.3mm，edgeMargin=1 才放行');
{
  // 当前 PnP 最左位号 X=6.198mm；板框左边界设 6.5mm
  const tight = JSON.stringify({ pcb: 'PCB3_1', units: 'mm', minX: 6.5, minY: 5.08, maxX: 62.484, maxY: 45.72 });
  const { result: r0 } = evalCase('case-margin-off', { outline: tight, edgeMarginMm: 0 });
  const { result: r1 } = evalCase('case-margin-on', { outline: tight, edgeMarginMm: 1 });
  ok(eqSet(errChecks(r0), ['V5']), `margin=0 时只报 V5（实际 ${errChecks(r0).join(',')}）`);
  ok(r1.summary.ERROR === 0, `margin=1 时无错误（实际 ${r1.summary.ERROR}）`);
}

console.log('11) case-multiboard：两块板按板分组，B2 板框缩小 → 只报 [B2] 的 V5');
{
  const bomResult = loadBom([path.join(fixtures, 'bom.csv')]);
  const netlist = loadNetlist([{ page: 'netlist.json', uuid: '', text: passNet }]);
  const pnpA = loadPnp([path.join(fixtures, 'pnp.csv')]);
  const pnpB = loadPnp([path.join(fixtures, 'pnp.csv')]);
  const outlineOk = JSON.parse(passOutline);
  const outlineSmall = { pcb: 'B2', units: 'mm', minX: 1.524, minY: 5.08, maxX: 20, maxY: 20 };
  const model = {
    bom: bomResult,
    pnp: pnpA,
    netlist,
    outlines: [outlineOk],
    pcbComponents: passComponents,
    boards: [
      { name: 'B1', pnp: pnpA, outline: outlineOk, components: passComponents },
      { name: 'B2', pnp: pnpB, outline: outlineSmall, components: passComponents }
    ]
  };
  const r = runChecks(model);
  ok(eqSet(errChecks(r), ['V5']), `错误检查项 = [V5]（实际 ${errChecks(r).join(',')}）`);
  ok(r.summary.ERROR === 1, `错误 1 条（实际 ${r.summary.ERROR}）`);
  ok(r.issues.some((i) => i.severity === 'ERROR' && i.board === 'B2' && i.message.startsWith('[B2]')), '错误带 [B2] 板名标签');
  ok(Array.isArray(r.boards) && r.boards.length === 2 && r.boards[0].verdict === 'PASS' && r.boards[1].verdict === 'FAIL', '分板结论：B1 PASS / B2 FAIL');
}

console.log('12) case-explain-mock：本地 mock OpenAI 兼容端点 → explain 管道可用（不依赖真实 Key）');
{
  const http = await import('node:http');
  const { explainWithModel } = await import('../src/explain.mjs');
  let seen = null;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try { seen = JSON.parse(body); } catch (e) { seen = null; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        model: 'mock-model',
        choices: [{ message: { content: '- C1、C5：把 Quantity 改为 2\n- R1：角度改回 90° 栅格\n结论：修正后再跑闸门' } }],
        usage: { prompt_tokens: 10, completion_tokens: 20 }
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const brokenDir = path.join(root, 'cases', 'fixtures', 'broken');
  const out = await explainWithModel({
    bom: [path.join(brokenDir, 'bom.csv')],
    pnp: [path.join(brokenDir, 'pnp.csv')],
    netlist: [path.join(brokenDir, 'netlist.json')],
    outline: path.join(brokenDir, 'outline.json'),
    components: path.join(brokenDir, 'pcb_components.json'),
    name: 'mock'
  }, { provider: 'deepseek', model: 'deepseek-flash', baseUrl: `http://127.0.0.1:${port}/v1`, apiKey: 'test-key' });
  server.close();
  ok(out.verdict === 'FAIL' && out.suggestion.includes('Quantity'), 'explain 返回整改建议且包含关键位号修正');
  ok(Boolean(seen && seen.model === 'deepseek-flash' && Array.isArray(seen.messages) && seen.messages.length === 2), '请求体为 OpenAI Chat Completions 格式（model + system/user 两条消息）');
  const userMsg = seen && seen.messages && seen.messages[1] ? seen.messages[1].content : '';
  ok(userMsg.includes('V3') && userMsg.includes('V4') && userMsg.includes('R1'), '送给模型的是压缩后的核验 JSON（含 V3/V4 与位号）');
}

if (failures > 0) {
  console.error(`\n共 ${failures} 条断言失败`);
  process.exit(1);
}
console.log('\n全部案例通过（12 个场景）');