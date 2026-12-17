# 开发日志

## 2026-12-15

### 立项与可行性验证

- 确认赛道：工具生态赛道，选题「发板前闸门」——BOM / 贴片坐标 / 网表 三件套一致性核验。
- 环境探测：本机 `lceda-pro` 4.1.128（build `v41.2.1-jlc-sa-win-x64.6`），运行模式 `HALF_OFFLINE`，CLI 在 PATH 上可用。

### 链路打通（当天完成）

1. `invoke` 通道可用，`eda` 命名空间下 119 个类型可访问。
2. 新建工程不会初始化任何文档，必须显式 `createSchematic` / `createPcb`。
3. `openProject` 只打开工程不激活文档；画布类接口必须先 `openDocument` + `waitForDocumentReady`。
4. 用 API 放置器件后导出成功：
   - BOM：`getBomFile(name,'csv')` → 608 字节
   - 贴片坐标：`getPickAndPlaceFile(name,'csv','mm')` → 1148 字节
   - 网表：`getNetlistFile(name,'Protel2')` → 2098 字节
   - 结构化网表：`sch_Netlist.getNetlist()` → 7178 字符 JSON

### 踩到的坑（已记录在 docs/format-notes.md）

- `'csv'` 不是逗号分隔，是 **UTF-16LE + 制表符**，坐标文件字段还带引号和 `mm` 后缀。
- 网表类型里只有 `Protel2` 能导出；`JLCEDA_PRO` / `EASYEDA_PRO` 返回 `undefined` **且不抛错**。
- 未激活图页时 `sch_Netlist.getNetlist()` 返回空字符串，`JSON.parse` 才炸，容易误判成解析器问题。
- 同一封装：BOM / 坐标给**名称**，网表给 **UUID**。
- `open --path` 之后工程树要等约 4 秒才就绪，必须轮询 `getCurrentProjectInfo` + `waitForReady`。

### 核验引擎

- 首版按行累加数量，在真实工程「555呼吸灯板」上产生 17 条假错误（重复图页导致 BOM 恰好是坐标的 2 倍）。
- 改为**按位号去重**后恢复正常：该工程 28 个位号，0 错误、2 警告（空图页提示 + `D2` LED 处于 270° 需人工确认）。

### 案例

三个案例全部通过，断言的是「命中哪条检查」而非输出文案：

| 案例 | 构造 | 结果 |
|---|---|---|
| case-pass | 真实导出快照 | 0 错误 |
| case-bom-broken | 从 BOM 删除 U3 一行 | 命中 V6 |
| case-angle-flip | D2→90°、R1→45° | 命中 V4 错误 + V4 警告 |

### 仓库

- 建立公开仓库并推送首批提交。
- 本机网络受限：`api.github.com` 不可达，仓库推送需要 `http.sslBackend=schannel`。

### 网络环境排查（可复现记录）

现象：`gh` 无法登录，`git push` 报 TLS 证书链或超时。

排查结论：

1. 本机装有 Watt Toolkit，它把 `github.com` 等域名写进 hosts 指向 `127.0.0.1`，由本地加速器反向代理。加速器只覆盖部分域名，`api.github.com` 不在其中，因此 `gh` 直接不可用。
2. 该工具运行期间会**反复重写 hosts**，手动修改会被覆盖。
3. 直连真实 IP 可用：`github.com` → `140.82.113.4`、`api.github.com` → `140.82.113.5`。
4. Git 默认 OpenSSL 后端无法验证加速器的本地证书链，改用 `http.sslBackend=schannel`（走 Windows 证书存储）后可正常推送。

处理方式：退出该加速工具，将上述真实 IP 写入 hosts 首位，DNS 刷新后恢复。若该工具开机自启，每次启动后都会重新破坏 hosts，需要在工具内关闭 GitHub 加速项。


## 2026-12-17

### 演示视频（12-16 至 12-17 凌晨）

- 完成 20 页演示脚本与成片：`demo/compositions/s01..s20.html`、`demo/slides.json`、`demo/hf/assets/audio/say-01..05.srt`（带话题 `#嘉立创EDA AI生态热身赛`），实拍素材 `demo/hf/assets/video/live.mp4`。
- 渲染成片在 `demo/hf/renders/hf_*.mp4`（约 50MB/条，未入库）。

### 比赛评审视角的缺口盘点（对照 README 目标验收表）

- V5 板外坐标：只有 `INFO 未实现`，采集器也不抓板框 → 补。
- V2 网表侧封装：`checkFootprints` 只比 BOM↔坐标，`netlist.footprintUuid` 解析后从未使用 → 补。
- `verify` 不带 `--netlist` 实测误报 28 个 V1 错误（退出码 1）→ 补。
- BOM `Quantity` 列解析但从不校验 → 补。
- 案例断言过宽（`V6 || V3 || V1`）→ 收紧并扩案例。
- 无 CI、无 LICENSE、`package.json` 无 `test` script；工作树 234 项未提交。

### v0.2.0 落地（本轮）

- **采集器**（`src/collector.js`）：
  - 新增 `readBoardOutlineBounds()`（async）：读 layer 11 的 polyline/line/arc → 外接矩形（内部坐标 × 0.0254 = mm，与 PnP 同原点同向，已用 555 工程实测 28 个位号逐位吻合）。
  - 新增 `eda.pcb_PrimitiveComponent.getAll()` 采集：位号 / 封装名 / 封装 UUID / 层 / 坐标 mm / 角度 → `report.components`。
  - 实测（headless 存活会话）：4 BOM / 4 PnP / 4 网表 / 2 板框（PCB3 50×30、PCB3_1 60.96×40.64）/ 56 元件，0 错误。
- **解析**（`src/parse.mjs`）：`normalizeOutline(s)`、`loadOutlineFile`、`normalizePcbComponents`、`loadPcbComponentsFile`、`loadAngleRulesFile`、`MIL_TO_MM`。
- **核验**（`src/checks.mjs`）：新增 `SKIPPED` 严重级与 `verdictOf()`；V1 无网表时做 BOM↔坐标双向差 + V1/V6 跳过；V2 网表侧 UUID→名称比对（`pcb_components.json`）；V3 增加 BOM 行内 Quantity 自洽；V5 板外坐标（多板框并集 + `edgeMarginMm`）；V4 规则可外部传入。
- **报告**（`src/report.mjs`）：`schemaVersion 1.1`、`toolVersion 0.2.0`、`generatedAt`、`verdict`（PASS/FAIL/INCOMPLETE）、`counts`、`SKIPPED` 图标与结论文案。退出码：错误→1；`--strict` 且有跳过→1。
- **CLI**（`src/cli.mjs`）：`--outline/--components/--rules/--edge-margin/--strict`；`fabgate mcp` 子命令。
- **MCP**（`src/mcp.mjs`）：stdio NDJSON JSON-RPC，`initialize`（协议 2025-06-18/2025-03-26/2024-11-05）、`tools/list`、`tools/call` → `fabgate_verify`（返回中文报告 + structuredContent）。已用管道实测 initialize / tools/list / tools/call。
- **测试**（`cases/run.mjs`）：重写为 10 个场景、精确断言错误/警告/跳过检查集合与 verdict；夹具更新为当前真实导出（`pnp.csv` 28 行、`outline.json`、`pcb_components.json`）。
- **工程化**：`.github/workflows/test.yml`（npm test + verify 冒烟 + 无网表 INCOMPLETE 用例）、`LICENSE`（MIT）、`package.json` version 0.2.0 + `test` script。
- **实测记录**：
  - `verify` 全量快照：0 错 0 警，V1–V5 全部通过，`verdict=PASS`。
  - `verify` 不给网表：0 错误，跳过 V1/V2/V6，`verdict=INCOMPLETE`（不再误报 28 个错误）。
  - `check` 对 555 工程副本：0 错 2 警（空图页/空板提示 + D2 角度 270° LED 可疑），V2 网表侧比对 28 个位号。
  - 发现：GUI 已打开同一工程时，CLI 新 headless 会话 `waitForDocumentReady` 返回 false（图页/PCB 未就绪）；关闭 GUI 占用或对工程副本跑即可，已写入 README 前提 4。
- **未做**：多 Board 工程按板分组（当前多板合并、板框按并集）；多厂商模型兼容性验证表；README 演示视频链接待发布后补。

### 同日晚些时候：多 Board 分组 + `explain` + 兼容性验证表

- **多 Board 按板分组**（`src/cli.mjs`、`src/checks.mjs`）：`check` 对每块有器件的 PCB 组装 `{name, pnp, outline, components}`，超过 1 块板时走 `runMultiBoard`，逐板重跑 V0–V6 并给每条 issue 打 `[板名]` 标签；JSON 增加 `boards: [{name, verdict, summary}]`。555 工程实测：`[PCB3]` 与 `[PCB3_1]` 分组输出（PCB3 的 D2 270° 告警只在 PCB3 报；PCB3_1 全过）。
- **`fabgate explain`**（`src/explain.mjs` + `src/cli.mjs`）：核验结果压缩 JSON → OpenAI Chat Completions 兼容端点 → 中文整改清单；预设 deepseek/qwen/moonshot/zhipu/minimax，支持 `--model/--base-url/--api-key-env/--api-key`；核心核验保持纯规则零网络。
  - 故障样例 `cases/fixtures/broken/`（V3 Quantity C1/C5=3≠2、V4 R1=45°、V4 D2=90° 可疑）。
  - 实测通过：DeepSeek 官方 `deepseek-flash`（tokens 810/363）、渠道网关 `deepseek-v4.1-flash-261017`（tokens 810/421），均准确点名 C1/C5、R1、D2 并给出不可发板结论；记录见 `docs/COMPAT.md`。
  - 本机没有其他厂商 Key，qwen/moonshot/zhipu/minimax 仅内置预设、标注「待 Key 实测」。
- **测试**：`cases/run.mjs` 增至 12 个场景（新增 case-multiboard、case-explain-mock 本地 mock HTTP 端点，CI 无 Key 可跑）；`npm test` 全绿。

### 推送说明

- `.github/workflows/test.yml`（CI）已在本地写好（12 案例 + 两份离线 verify），但当前 HTTPS 凭据的 Personal Access Token 没有 `workflow` 权限，GitHub 拒绝推送 workflow 文件；文件保留在工作区未入库，待网页端手动添加或换带 `workflow` 权限的 PAT 后补交。
- 网络：本机 DNS 把 `github.com` 解析到不可达的 `20.247.166.64`，实测 `140.82.113.4:443` 可达；本次用本地临时 CONNECT 隧道（`out/_tmp_connect_proxy.mjs`，仅转发到该 IP）配合 `http.sslBackend=schannel` 完成推送。
