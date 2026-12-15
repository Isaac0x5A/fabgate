import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTsv, readTextFile, loadBom, loadPnp, loadNetlist } from '../src/parse.mjs';
import { runChecks } from '../src/checks.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(__dirname, 'fixtures', 'pass');
const GEN = path.join(__dirname, 'generated');

const results = [];

function writeTsv(file, header, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lines = [header.join('\t')];
  for (const row of rows) {
    lines.push(header.map((h) => (row[h] === undefined ? '' : row[h])).join('\t'));
  }
  fs.writeFileSync(file, lines.join('\n'), 'utf8');
}

function evaluate(bomFile, pnpFile, netFile) {
  const bom = loadBom([bomFile]);
  const pnp = loadPnp([pnpFile]);
  const netlist = loadNetlist([
    { page: path.basename(netFile), uuid: '', text: readTextFile(netFile) }
  ]);
  return runChecks({ bom, pnp, netlist });
}

function errorsOf(result) {
  return result.issues.filter((i) => i.severity === 'ERROR');
}

function checksOf(result, severity) {
  const set = new Set();
  for (const it of result.issues) {
    if (it.severity === severity) { set.add(it.check); }
  }
  return set;
}

function record(name, passed, detail) {
  results.push({ name, passed, detail });
  const mark = passed ? 'PASS' : 'FAIL';
  process.stdout.write(`[${mark}] ${name}\n`);
  if (detail) {
    for (const line of detail) {
      process.stdout.write(`       ${line}\n`);
    }
  }
}

const bomPath = path.join(FIX, 'bom.csv');
const pnpPath = path.join(FIX, 'pnp.csv');
const netPath = path.join(FIX, 'netlist.json');

const baseResult = evaluate(bomPath, pnpPath, netPath);
{
  const errs = errorsOf(baseResult);
  record('case-pass  基准工程', errs.length === 0,
    [`错误 ${errs.length} · 警告 ${baseResult.summary.WARN}`, ...errs.map((e) => `${e.check}: ${e.message}`)]);
}

{
  const bomText = readTextFile(bomPath);
  const parsed = parseTsv(bomText);
  const rows = parsed.rows.slice(0, -1);
  const dropped = parsed.rows[parsed.rows.length - 1];
  const outBom = path.join(GEN, 'bom-broken', 'bom.csv');
  writeTsv(outBom, parsed.header, rows);

  const result = evaluate(outBom, pnpPath, netPath);
  const errChecks = checksOf(result, 'ERROR');
  const passed = errChecks.has('V6') || errChecks.has('V3') || errChecks.has('V1');
  record('case-bom-broken  从 BOM 删掉一行', passed,
    [`被删行位号：${dropped['Designator']}`, `命中的错误检查：${[...errChecks].join(', ') || '(无)'}`]);
}

{
  const pnpText = readTextFile(pnpPath);
  const parsed = parseTsv(pnpText);
  const rows = parsed.rows.map((row) => Object.assign({}, row));
  const touched = [];

  for (const row of rows) {
    if (row['Designator'] === 'D2') {
      row['Rotation'] = '90';
      touched.push('D2 角度 270° → 90°');
    }
    if (row['Designator'] === 'R1') {
      row['Rotation'] = '45';
      touched.push('R1 角度 → 45°（脱离 90° 栅格）');
    }
  }

  const outPnp = path.join(GEN, 'angle-flip', 'pnp.csv');
  writeTsv(outPnp, parsed.header, rows);

  const result = evaluate(bomPath, outPnp, netPath);
  const errChecks = checksOf(result, 'ERROR');
  const warnChecks = checksOf(result, 'WARN');
  const passed = errChecks.has('V4') && warnChecks.has('V4');
  record('case-angle-flip  改动两个贴片角度', passed,
    [...touched, `错误检查：${[...errChecks].join(', ') || '(无)'}`, `警告检查：${[...warnChecks].join(', ') || '(无)'}`]);
}

const failed = results.filter((r) => !r.passed);
process.stdout.write(`\n${results.length - failed.length}/${results.length} 个案例通过\n`);
process.exit(failed.length === 0 ? 0 : 1);
