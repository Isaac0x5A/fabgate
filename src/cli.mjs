#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadBom, loadPnp, loadNetlist } from './parse.mjs';
import { runChecks } from './checks.mjs';
import { formatReport, toJson } from './report.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const HELP = `
FabGate 发板前闸门

用法:
  fabgate check <工程路径> [选项]
  fabgate verify --bom <文件> --pnp <文件> [--netlist <文件>] [选项]

选项:
  --out <目录>      导出与报告目录，默认 ./.fabgate-out
  --json            以 JSON 输出完整结果
  --keep-open       核验结束后不关闭编辑器会话
  --no-headless     打开可见窗口（默认隐藏渲染）
  --bom <文件列表>  verify 用，逗号分隔的 BOM 文件
  --pnp <文件列表>  verify 用，逗号分隔的坐标文件
  --netlist <文件>  verify 用，逗号分隔的网表 JSON 文件
  --name <名称>     verify 用，报告里显示的工程名
  --help            显示本帮助

退出码:
  0  三件套自洽
  1  发现错误
  2  运行失败
`;

function parseArgs(argv) {
  const opts = {
    command: null,
    project: null,
    out: null,
    json: false,
    keepOpen: false,
    headless: true,
    bom: [],
    pnp: [],
    netlist: [],
    name: null
  };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--help' || a === '-h') { opts.command = 'help'; continue; }
    if (a === '--json') { opts.json = true; continue; }
    if (a === '--keep-open') { opts.keepOpen = true; continue; }
    if (a === '--no-headless') { opts.headless = false; continue; }
    if (a === '--out') { opts.out = rest[++i]; continue; }
    if (a === '--bom') { opts.bom = splitList(rest[++i]); continue; }
    if (a === '--pnp') { opts.pnp = splitList(rest[++i]); continue; }
    if (a === '--netlist') { opts.netlist = splitList(rest[++i]); continue; }
    if (a === '--name') { opts.name = rest[++i]; continue; }
    if (!opts.command) { opts.command = a; continue; }
    if (!opts.project) { opts.project = a; continue; }
  }
  return opts;
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function quoteIfNeeded(value) {
  return /\s/.test(value) ? `"${value}"` : value;
}

function runLceda(args) {
  const res = spawnSync('lceda-pro', args, {
    encoding: 'utf8',
    shell: true,
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024
  });
  return {
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    json: extractJson(res.stdout || '')
  };
}

function extractJson(text) {
  const start = text.indexOf('{');
  if (start < 0) { return null; }
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') { inString = false; }
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') { depth += 1; continue; }
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch (e) {
          return null;
        }
      }
    }
  }
  return null;
}

function fail(message) {
  process.stderr.write(`失败：${message}\n`);
  process.exit(2);
}

function emit(result, model, meta, opts) {
  if (opts.json) {
    process.stdout.write(toJson(result, model, meta) + '\n');
  } else {
    process.stdout.write(formatReport(result, meta));
  }
  process.exit(result.summary.ERROR > 0 ? 1 : 0);
}

function runVerify(opts) {
  if (opts.bom.length === 0 && opts.pnp.length === 0) {
    fail('verify 需要至少一份 --bom 或 --pnp');
  }
  const netlistTexts = opts.netlist.map((file) => ({
    page: path.basename(file),
    uuid: '',
    text: fs.readFileSync(file, 'utf8')
  }));

  const bom = loadBom(opts.bom);
  const pnp = loadPnp(opts.pnp);
  const netlist = loadNetlist(netlistTexts);
  const model = { bom, pnp, netlist };
  const result = runChecks(model);

  emit(result, model, {
    projectName: opts.name || '离线校验',
    bomFiles: opts.bom,
    pnpFiles: opts.pnp,
    netPages: netlistTexts.map((n) => n.page),
    warnings: [...bom.warnings, ...pnp.warnings, ...netlist.warnings]
  }, opts);
}

function runCheck(opts) {
  if (!opts.project) {
    fail('缺少工程路径');
  }

  let projectPath = path.resolve(opts.project);
  if (!fs.existsSync(projectPath)) {
    fail(`工程路径不存在：${projectPath}`);
  }
  if (fs.statSync(projectPath).isDirectory()) {
    const candidates = fs.readdirSync(projectPath).filter((f) => /\.(eprj3|eprj2|eprj|elib)$/i.test(f));
    if (candidates.length !== 1) {
      fail(`目录中存在 ${candidates.length} 个工程文件，请直接指定 .eprj3 路径`);
    }
    projectPath = path.join(projectPath, candidates[0]);
  }

  const outDir = path.resolve(opts.out || path.join(process.cwd(), '.fabgate-out'));
  fs.mkdirSync(outDir, { recursive: true });

  const template = fs.readFileSync(path.join(__dirname, 'collector.js'), 'utf8');
  const outForEditor = outDir.replace(/\\/g, '/') + '/';
  const collectorPath = path.join(outDir, '.collector.js');
  fs.writeFileSync(collectorPath, template.replace('__FABGATE_OUT__', outForEditor), 'utf8');

  const openArgs = ['open', '--path', quoteIfNeeded(projectPath)];
  if (opts.headless) { openArgs.push('--headless', 'true'); }
  const opened = runLceda(openArgs);
  const sessionId = opened.json && opened.json.ok && opened.json.value ? opened.json.value.sessionId : null;
  if (!sessionId) {
    fail(`无法打开工程：${opened.stderr || opened.stdout}`);
  }

  let collectResult = null;
  try {
    const invoked = runLceda([
      'invoke',
      '--session', sessionId,
      '--code-file', quoteIfNeeded(collectorPath),
      '--timeout', '300000'
    ]);
    collectResult = invoked.json;
    if (!collectResult || !collectResult.ok || !collectResult.value) {
      fail(`采集失败：${invoked.stderr || invoked.stdout}`);
    }
  } finally {
    if (!opts.keepOpen) {
      runLceda(['session', 'close', '--session', sessionId]);
    }
  }

  const collected = collectResult.value;
  const bomFiles = collected.boms.filter((b) => b.saved).map((b) => b.path);
  const pnpFiles = collected.pnps.filter((p) => p.saved).map((p) => p.path);
  if (bomFiles.length === 0 || pnpFiles.length === 0) {
    fail(`导出不完整（BOM ${bomFiles.length} 份 / 坐标 ${pnpFiles.length} 份）：${(collected.errors || []).join('; ')}`);
  }

  const netlistTexts = [];
  (collected.netlists || []).forEach((n, i) => {
    const file = path.join(outDir, `netlist_page${i + 1}.json`);
    fs.writeFileSync(file, n.text, 'utf8');
    netlistTexts.push({ page: n.page, uuid: n.uuid, text: n.text });
  });

  const bom = loadBom(bomFiles);
  const pnp = loadPnp(pnpFiles);
  const netlist = loadNetlist(netlistTexts);
  const model = { bom, pnp, netlist };
  const result = runChecks(model);

  emit(result, model, {
    projectName: collected.projectName,
    bomFiles,
    pnpFiles,
    netPages: netlistTexts.map((n) => n.page),
    warnings: [...bom.warnings, ...pnp.warnings, ...netlist.warnings, ...(collected.errors || [])]
  }, opts);
}

function main() {
  const opts = parseArgs(process.argv);
  if (opts.command === 'help') {
    process.stdout.write(HELP);
    process.exit(0);
  }
  if (!opts.command) {
    process.stdout.write(HELP);
    process.exit(2);
  }
  if (opts.command === 'check') { runCheck(opts); return; }
  if (opts.command === 'verify') { runVerify(opts); return; }
  fail(`未知命令 ${opts.command}`);
}

main();
