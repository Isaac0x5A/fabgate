// FabGate MCP Server（stdio，NDJSON JSON-RPC 2.0，零依赖）
// 启动：node src/cli.mjs mcp   或   node src/mcp.mjs
// 工具：fabgate_verify —— 对离线快照（BOM/坐标/网表/板框/元件清单）执行 V0–V6 核验，返回文字报告 + 结构化 JSON。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadBom, loadPnp, loadNetlist, loadOutlineFile, loadPcbComponentsFile, loadAngleRulesFile
} from './parse.mjs';
import { runChecks } from './checks.mjs';
import { formatReport, toJson, TOOL_VERSION } from './report.mjs';

const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOLS = [
  {
    name: 'fabgate_verify',
    description: '发板前闸门：核验 BOM / 贴片坐标 / 网表 / 板框 / PCB 元件清单的一致性（V0 未标注位号、V1 位号对齐、V2 封装一致、V3 数量、V4 极性角度、V5 板外坐标、V6 工程意图）。返回中文报告与结构化 JSON；verdict = PASS / FAIL / INCOMPLETE。',
    inputSchema: {
      type: 'object',
      properties: {
        bom: { type: 'array', items: { type: 'string' }, description: 'BOM 文件路径列表（lceda-pro 导出的 csv/tsv，UTF-16LE 或 UTF-8）' },
        pnp: { type: 'array', items: { type: 'string' }, description: '贴片坐标文件路径列表（Designator/Footprint/Mid X/Mid Y/Rotation 表头）' },
        netlist: { type: 'array', items: { type: 'string' }, description: '网表 JSON 文件路径列表（可选；缺省时 V1/V6 记为 SKIPPED）' },
        outline: { type: 'string', description: '板框几何 JSON 路径（可选；{minX,minY,maxX,maxY} 或 {x,y,width,height}，单位 mm 或 units:"mil"）' },
        components: { type: 'string', description: 'PCB 元件清单 JSON 路径（可选；{components:[{designator,footprint,footprintUuid}]}，用于 V2 网表侧 UUID→名称核对）' },
        rules: { type: 'string', description: '自定义角度规则 JSON 路径（可选；[{name,pattern,allowed}]）' },
        edge_margin_mm: { type: 'number', description: '板框外扩余量（mm），默认 0' },
        name: { type: 'string', description: '报告里显示的工程名' }
      },
      required: ['bom', 'pnp']
    }
  }
];

function toList(value) {
  if (value === undefined || value === null) { return []; }
  return (Array.isArray(value) ? value : [value]).map((s) => String(s)).filter((s) => s.length > 0);
}

export function verifyPaths(args = {}) {
  const bomPaths = toList(args.bom);
  const pnpPaths = toList(args.pnp);
  if (bomPaths.length === 0 && pnpPaths.length === 0) {
    throw new Error('至少需要 bom 或 pnp 文件路径');
  }
  for (const f of [...bomPaths, ...pnpPaths]) {
    if (!fs.existsSync(f)) { throw new Error(`文件不存在: ${f}`); }
  }
  const netlistPaths = toList(args.netlist);
  for (const f of [...netlistPaths, ...toList(args.outline), ...toList(args.components), ...toList(args.rules)]) {
    if (!fs.existsSync(f)) { throw new Error(`文件不存在: ${f}`); }
  }

  const bom = loadBom(bomPaths);
  const pnp = loadPnp(pnpPaths);
  const netlistTexts = netlistPaths.map((f) => ({
    page: path.basename(f),
    uuid: '',
    text: fs.readFileSync(f, 'utf8')
  }));
  const netlist = loadNetlist(netlistTexts);
  const outlines = args.outline ? loadOutlineFile(String(args.outline)) : [];
  const pcbComponents = args.components ? loadPcbComponentsFile(String(args.components)) : [];
  const rules = args.rules ? loadAngleRulesFile(String(args.rules)) : null;
  const edgeMarginMm = Number(args.edge_margin_mm !== undefined ? args.edge_margin_mm : (args.edgeMarginMm || 0)) || 0;

  const model = { bom, pnp, netlist, outlines, pcbComponents, rules: rules || undefined, edgeMarginMm };
  const result = runChecks(model, { edgeMarginMm });
  const meta = {
    projectName: args.name || 'MCP 调用',
    bomFiles: bomPaths,
    pnpFiles: pnpPaths,
    netPages: netlistTexts.map((n) => n.page),
    warnings: [...bom.warnings, ...pnp.warnings, ...netlist.warnings]
  };
  return {
    result,
    model,
    meta,
    report: formatReport(result, meta),
    json: JSON.parse(toJson(result, model, meta))
  };
}

export function startMcp({ input = process.stdin, output = process.stdout } = {}) {
  let buffer = '';

  function send(obj) {
    output.write(JSON.stringify(obj) + '\n');
  }

  function handle(msg) {
    if (!msg || typeof msg !== 'object') { return; }
    const { id, method, params } = msg;
    const isNotification = id === undefined || id === null;

    if (method === 'notifications/initialized' || method === 'notifications/cancelled') { return; }
    if (method === 'initialize') {
      const requested = params && params.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[SUPPORTED_PROTOCOLS.length - 1];
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'fabgate', version: TOOL_VERSION },
          instructions: '调用 fabgate_verify 核验发板前的 BOM / 贴片坐标 / 网表 / 板框 / 元件清单；verdict=FAIL 时按 issues 逐条整改后重跑。'
        }
      });
      return;
    }
    if (method === 'ping') { send({ jsonrpc: '2.0', id, result: {} }); return; }
    if (method === 'tools/list') { send({ jsonrpc: '2.0', id, result: { tools: TOOLS } }); return; }
    if (method === 'tools/call') {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      if (name !== 'fabgate_verify') {
        send({ jsonrpc: '2.0', id, error: { code: -32602, message: `未知工具: ${name}` } });
        return;
      }
      try {
        const r = verifyPaths(args);
        send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: r.report }],
            structuredContent: r.json,
            isError: false
          }
        });
      } catch (e) {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `FabGate 核验失败：${e && e.message ? e.message : String(e)}` }],
            isError: true
          }
        });
      }
      return;
    }
    if (!isNotification) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `未知方法: ${method}` } });
    }
  }

  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) { continue; }
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (e) {
        send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error：每行需为一个 JSON-RPC 消息' } });
        continue;
      }
      try {
        handle(msg);
      } catch (e2) {
        if (msg && msg.id !== undefined) {
          send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: String(e2 && e2.message ? e2.message : e2) } });
        }
      }
    }
  });
  return { close: () => { input.pause(); } };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startMcp();
}