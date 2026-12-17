# FabGate —— 发板前闸门

**BOM · 贴片坐标 · 网表 三件套一致性核验器**

> 参赛项目：嘉立创EDA「AI驱动硬件开发工具生态热身赛」· 工具生态赛道
> 话题：#嘉立创EDA AI生态热身赛
> 仓库：https://github.com/Isaac0x5A/fabgate

---

## 它解决什么问题

ERC/DRC 检查的是**设计本身**是否正确。但在设计完成、即将把**BOM、贴片坐标、网表**发给板厂与贴片厂的那一刻，这三份文件彼此是否自洽，没有任何工具在检查。

一旦它们对不上，板子回来才发现，损失是整批物料加一轮工期：

- 漏件 / 多件（BOM 与坐标位号集合不一致）
- 同一颗料在三份文件里的封装名对不上
- 数量对不上（BOM 数量 ≠ 坐标实例数）
- 极性元件贴片角度翻转
- 元件坐标落在板框之外
- 有 BOM 却没有坐标，或有坐标却没进 BOM

FabGate 在下单前把这三份文件拉到一起逐项比对，输出**定位到位号 + 具体文件**的差异清单，并给出可用于 CI 的退出码。

**目标用户**：没有专职复核人员的中小团队、个人开发者、学生项目。

---

## 与内置功能的区别

编辑器自带的网表对比（`SYS_Tool.netlistComparison`）比较的是**原理图 ↔ PCB 两个工程之间是否同步**。

FabGate 比较的是**工程 ↔ 即将交付的生产包**是否自洽，并叠加封装、数量、角度、板外坐标等**制造侧语义检查**。检查对象与维度均不同。

---

## 目标验收表

| 编号 | 检查项 | 判定方法 | 预期结果 |
|---|---|---|---|
| V0 | 位号标注 | 三份文件里出现含 `?` 的位号 | 直接报错（未标注无法互相比对） |
| V1 | 位号集合 | BOM / 坐标 / 网表三方 refdes 求差；缺网表时只做 BOM↔坐标 双向差，网表相关检查记为 `SKIPPED` | 报出缺失、多余的位号 |
| V2 | 封装一致 | 同 refdes 跨文件比对封装名：BOM↔坐标按名称；网表侧用 `pcb_components.json` 做 UUID→名称解析后比对 | 指出不一致的文件对 |
| V3 | 数量一致 | BOM 料号位号数 vs 坐标实例数；且每行 BOM 的 `Quantity` 必须等于该行位号个数 | 数量不符即失败 |
| V4 | 角度可疑 | 极性元件角度超出规则表（`--rules` 可换表） | 报“疑似极性翻转” |
| V5 | 板外坐标 | PnP 的 `Mid X/Y`（mm）与板框外接矩形比对（支持 `--edge-margin`） | 报出落在板外的位号 |
| V6 | 工程意图 | 网表 `Add into BOM` / `Convert to PCB` 与生产包实际内容双向核对 | 有坐标无 BOM、有 BOM 无坐标都报出 |
| V7 | 案例可复现 | `npm test` 一条命令跑 12 个案例（精确断言错误/警告检查集合与 verdict） | 全部通过；缺输入时 verdict = `INCOMPLETE` 而非误报 |

---

## 环境与版本锁定

| 项 | 值 |
|---|---|
| 客户端 | 嘉立创EDA 专业版 `lceda-pro` 4.1.128（build `v41.2.1-jlc-sa-win-x64.6`） |
| 运行模式 | `HALF_OFFLINE`（半离线） |
| 接入方式 | `lceda-pro invoke`（编辑器命令空间）· 离线 `verify` · 自带 MCP stdio 服务器（`fabgate mcp`） |
| Node | v22（实测；`engines` 要求 ≥18） |
| 依赖 | 零第三方依赖（纯 Node ESM） |

> 所有导出接口在 4.1.128 上均标记为 **beta**。接口签名随版本变化，本项目以该版本实测行为为准。

---

## 实测确认的数据通路

| 数据 | 接口 | 实测结果 |
|---|---|---|
| BOM | `eda.sch_ManufactureData.getBomFile(name, 'csv')` | ✅ 导出成功 |
| 贴片坐标 | `eda.pcb_ManufactureData.getPickAndPlaceFile(name, 'csv', 'mm')` | ✅ 导出成功 |
| 网表（结构化） | `eda.sch_Netlist.getNetlist()` | ✅ 返回 JSON 字符串 |
| 网表（文件） | `eda.sch_ManufactureData.getNetlistFile(name, 'Protel2')` | ✅ 仅 Protel2 成功 |
| 板框几何 | `eda.pcb_PrimitivePolyline/Line.getAll()` 取 layer 11 → 外接矩形 | ✅ 采集成功（`outline.json`） |
| PCB 元件清单 | `eda.pcb_PrimitiveComponent.getAll()` → 位号 / 封装名 / 封装 UUID | ✅ 采集成功（`pcb_components.json`，网表侧 V2 依赖） |
| 坐标换算 | 内部 PCB 坐标 1 mil = 0.0254 mm；`Mid X/Y` 与内部坐标同原点同向 | ✅ 与实测 PnP 导出逐位号吻合 |
| 落盘 | `eda.sys_FileSystem.saveFileToFileSystem(path, file)` | ✅ 成功（不自动建目录） |

三个必须注意的前提：

1. **必须先激活对应文档**。`sch_Netlist.getNetlist` 在没有激活原理图图页时返回空字符串；贴片坐标同理需要 PCB 处于激活状态。
2. **网表导出依赖画布计算**。刚写完 Source API 时须先 `SCH_Document.waitForAllDocsConsistent`（或重开文档），否则可能拿到旧网表。
3. **位号未标注会导致三份文件无法互相比对**。实测：位号显示 `U?` / `CN?` 时 BOM 导出为 `U?`；执行转 PCB 后自动标注成 `U1`，重导 BOM 才变成 `U1`。FabGate 需要对 `?` 位号直接报错而不是静默比对。
4. **同一工程已在 GUI 中打开时，CLI 新会话可能等不到文档就绪**（`waitForDocumentReady` 返回 false → 采集报「图页未就绪 / PCB 未就绪」）。关闭 GUI 中的该工程再跑 `check`，或把它复制一份对副本跑；`verify` 不受影响。

---

## 已知格式陷阱（实测记录）

详见 [`docs/format-notes.md`](docs/format-notes.md)。三个会直接把解析写错的点：

1. `getPickAndPlaceFile(..., 'csv')` 的 `'csv'` **不是逗号分隔**——实际是带 `FF FE` BOM 的 **UTF-16LE 制表符分隔**文本，且字段带引号、数值带单位后缀（如 `"508mm"`）。`File.type` 会错误地报 `text/csv`。
2. `getBomFile(..., 'csv')` 同样是 **UTF-16LE + 制表符**。
3. **同一个封装，三份文件里写法不同**：BOM / 坐标给的是封装**名称**，`sch_Netlist.getNetlist()` 给的是封装 **UUID**。跨文件比对必须先解析 UUID→名称。

---

## 用法

```bash
# 在线核验：直接打开工程、真实导出三件套 + 板框 + PCB 元件清单、比对并给结论
node src/cli.mjs check "C:\path\to\project" --out ./.fabgate-out

# 离线核验：手里已有导出的文件，不启动编辑器
node src/cli.mjs verify --bom bom.csv --pnp pnp.csv --netlist netlist.json \
  --outline outline.json --components pcb_components.json

# 只有 BOM + 坐标：不再误报，缺网表的 V1/V2/V6 记为跳过，结论 INCOMPLETE
node src/cli.mjs verify --bom bom.csv --pnp pnp.csv --outline outline.json

# CI 严格模式：有检查被跳过（INCOMPLETE）也以退出码 1 结束
node src/cli.mjs verify --bom bom.csv --pnp pnp.csv --strict

# 换角度规则表（极性元件 pattern / 允许角度）
node src/cli.mjs verify --bom bom.csv --pnp pnp.csv --netlist netlist.json --rules rules.json

# MCP 服务器（stdio）：让任意 AI Agent 调用 fabgate_verify
node src/cli.mjs mcp

# 跑 10 个案例回归（精确断言）
npm test
```

退出码：`0` 自洽 / `1` 发现错误（`--strict` 时含跳过项也返回 1） / `2` 运行失败。`--json` 输出含 `schemaVersion / toolVersion / generatedAt / verdict / counts / issues`。

**MCP 工具**：`fabgate_verify`，参数 `bom[]`、`pnp[]`、`netlist[]`、`outline`、`components`、`rules`、`edge_margin_mm`、`name`；返回中文报告（`content[0].text`）+ 结构化结果（`structuredContent`，含 `verdict` 与 `issues`）。

```jsonc
// MCP 客户端配置示例（Claude Code / Codex / 任意支持 stdio 的 Agent）
{
  "mcpServers": {
    "fabgate": { "command": "node", "args": ["C:/path/to/fabgate/src/cli.mjs", "mcp"] }
  }
}
```

**模型整改建议（explain，可选层）**：核验结果交给大模型生成中文整改清单（核心核验仍为纯规则、零网络，结论不受模型影响）。

```bash
# DeepSeek（默认 provider）；其它厂商：qwen / moonshot / zhipu / minimax，或 --base-url 任意 OpenAI 兼容端点
DEEPSEEK_API_KEY=sk-... node src/cli.mjs explain \
  --bom cases/fixtures/broken/bom.csv --pnp cases/fixtures/broken/pnp.csv \
  --netlist cases/fixtures/broken/netlist.json --outline cases/fixtures/broken/outline.json \
  --components cases/fixtures/broken/pcb_components.json \
  --provider deepseek --model deepseek-flash
```

多厂商实测记录（模型名/版本/命令/样例/结果）见 [`docs/COMPAT.md`](docs/COMPAT.md)。

---

## 目录结构

```
fabgate/
├─ docs/                # 格式与接口的实测记录 + DEVLOG + COMPAT.md（多厂商模型验证）
├─ src/                 # 采集器 + 解析 + 核验引擎 + CLI + MCP + explain
│  ├─ collector.js      # 在编辑器命令空间里执行的采集脚本（BOM/PnP/网表/板框/元件清单）
│  ├─ cli.mjs           # check / verify / explain / mcp 四个入口
│  ├─ mcp.mjs           # MCP stdio 服务器（工具 fabgate_verify）
│  ├─ explain.mjs       # 可选 AI 层：核验结果 → 大模型中文整改清单（OpenAI 兼容）
│  ├─ parse.mjs         # UTF-16LE / 制表符 / 单位 / 位号切分 / 板框与元件清单解析
│  ├─ checks.mjs        # V0–V6 核验规则 + verdict + 多 Board 分组
│  └─ report.mjs        # 文本与 JSON 报告（schemaVersion 1.1）
├─ cases/
│  ├─ fixtures/pass/    # 来自真实工程（555 呼吸灯）的导出快照：bom/pnp/netlist/outline/pcb_components
│  ├─ fixtures/broken/  # 故障样例（V3 数量错 + V4 角度错 + V4 极性可疑），供 explain / 兼容性验证
│  └─ run.mjs           # 12 个案例（精确断言）
├─ .github/workflows/test.yml  # CI：npm test + verify 冒烟（含无网表 INCOMPLETE 用例）
├─ tools/probe/         # 早期可行性探针（保留真实开发过程）
├─ LICENSE              # MIT
└─ out/                 # 运行产物（不入库）
```

---

## 案例

`npm test`（即 `node cases/run.mjs`）一次跑 12 个场景，每个场景都**精确断言**错误检查集合、警告检查集合与 `verdict`：

| 案例 | 构造方式 | 预期 |
|---|---|---|
| case-pass | 真实快照全集（BOM/PnP/网表/板框/元件清单） | 0 错 0 警，V1–V5 全给通过提示，`verdict=PASS` |
| case-bom-broken | 删掉 BOM 中 C1/C5 行 | 仅 `V6` |
| case-angle-flip | D2→90°、R1→45° | 错误 `V4` + 警告 `V4` |
| case-qty-mismatch | BOM 首行 Quantity +1 | 仅 `V3` |
| case-footprint-mismatch | PnP 的 C2 封装改 C0603 | 仅 `V2` |
| case-unnumbered | PnP 的 C1 改成 `C?` | `V0` + `V1` + `V6` |
| case-no-netlist | 不提供网表（含空网表文件） | 0 错，跳过 `V1/V2/V6`，`verdict=INCOMPLETE` |
| case-board-outside | 板框缩到 20×20mm | 仅 `V5` |
| case-no-outline | 不提供板框 | 0 错，跳过 `V5`，`verdict=INCOMPLETE` |
| case-margin | 板框左边界切掉最左位号 0.3mm | margin=0 报 `V5`；`edgeMargin=1` 放行 |
| case-multiboard | 两块板（B1 正常 / B2 板框缩小） | 只报 `[B2]` 的 `V5`，分板结论 B1 PASS / B2 FAIL |
| case-explain-mock | 本地 mock OpenAI 兼容端点 | `explain` 请求体与返回解析正确（CI 无 Key 也能跑） |

> 断言的是“命中哪条检查 + 结论”，而不是“打印了什么”，所以案例不会因为报告措辞变化而失效。

---

## 开发状态

- [x] 打通 CLI → 编辑器 → 三件套导出 → 落盘 的完整链路（2026-12-15）
- [x] 摸清 BOM / 坐标 / 网表 的真实格式与解析陷阱
- [x] 核验引擎 V0–V4、V6（含位号冲突、意图违例）
- [x] 离线核验入口（`verify`），不启动编辑器也能跑
- [x] **V5 板外坐标检查**——采集 layer 11 板框外接矩形，与 PnP 毫米坐标比对（2026-12-17）
- [x] **V2 网表侧封装核对**——采集 PCB 元件清单，网表 Footprint UUID → 封装名（实测 28/28 匹配）（2026-12-17）
- [x] **BOM 行内 Quantity 自洽**（V3）+ 可配置角度规则（`--rules`）（2026-12-17）
- [x] **无网表不再误报**：缺输入记为 `SKIPPED`，`verdict=INCOMPLETE`；`--strict` 严格退出码（2026-12-17）
- [x] **10 个可运行案例 + 精确断言 + GitHub Actions CI**（2026-12-17）
- [x] **MCP stdio 服务器**（`fabgate mcp` / 工具 `fabgate_verify`）（2026-12-17）
- [x] MIT LICENSE、JSON 输出 `verdict/schemaVersion/toolVersion`（2026-12-17）
- [x] **多 Board 工程按板分组比对**：各自 PnP + 各自板框 + 各自元件清单，逐板核验并打 `[板名]` 标签（2026-12-17）
- [x] **`fabgate explain`**：OpenAI 兼容大模型生成中文整改清单；DeepSeek 官方 `deepseek-flash` 与渠道 `deepseek-v4.1-flash-261017` 实测通过（2026-12-17），记录见 [`docs/COMPAT.md`](docs/COMPAT.md)
- [x] 12 个案例（含多板分组与 mock explain）
- [x] 演示视频成片（20 页脚本 + 实拍；发布后补链接）
- [ ] 更多模型厂商实测（预设已内置 qwen / moonshot / zhipu / minimax，待对应 API Key）

---

## 免责与边界

- 本项目只做**文件间一致性**核对，不判断电路设计是否正确，不替代 ERC/DRC/DFM。
- 角度检查基于可配置规则表（`src/checks.mjs` 的 `DEFAULT_ANGLE_RULES` 或 `--rules`），是**可疑提示**而非确定结论。
- V5 只检查器件原点是否落在板框外接矩形内，不判断器件本体是否越边（连接器悬边属正常）；单板模式下多块 PCB 板框按并集判断，多板模式按板分组各自判断。
- `explain` 的整改建议由大模型生成，仅供参考，不改变确定性核验结论（`verdict` 只由规则引擎给出）。
- 所有数据均来自真实调用编辑器导出，不含任何预设或伪造结果。
