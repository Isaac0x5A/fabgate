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
| V1 | 位号集合 | BOM / 坐标 / 网表三方 refdes 求差 | 报出缺失、多余的位号 |
| V2 | 封装一致 | 同 refdes 跨文件比对封装名（网表侧需 UUID→名称解析） | 指出不一致的文件对 |
| V3 | 数量一致 | BOM 料号数量 vs 坐标实例数 | 数量不符即失败 |
| V4 | 角度可疑 | 极性元件角度超出规则表 | 报“疑似极性翻转” |
| V5 | 板外坐标 | (x, y) 与板框比对 | 报出落在板外的位号 |
| V6 | BOM/坐标互斥 | 有坐标无 BOM、有 BOM 无坐标 | 双向报出 |
| V7 | 案例可复现 | 三个案例一条命令跑完 | pass = 0 错；bom-broken / angle-flip 各报出预期差异 |

---

## 环境与版本锁定

| 项 | 值 |
|---|---|
| 客户端 | 嘉立创EDA 专业版 `lceda-pro` 4.1.128（build `v41.2.1-jlc-sa-win-x64.6`） |
| 运行模式 | `HALF_OFFLINE`（半离线） |
| 接入方式 | `lceda-pro invoke`（编辑器命令空间）或 `--mcp` |
| Node | v26.15.0 |

> 所有导出接口在 4.1.128 上均标记为 **beta**。接口签名随版本变化，本项目以该版本实测行为为准。

---

## 实测确认的数据通路

| 数据 | 接口 | 实测结果 |
|---|---|---|
| BOM | `eda.sch_ManufactureData.getBomFile(name, 'csv')` | ✅ 导出成功 |
| 贴片坐标 | `eda.pcb_ManufactureData.getPickAndPlaceFile(name, 'csv', 'mm')` | ✅ 导出成功 |
| 网表（结构化） | `eda.sch_Netlist.getNetlist()` | ✅ 返回 JSON 字符串 |
| 网表（文件） | `eda.sch_ManufactureData.getNetlistFile(name, 'Protel2')` | ✅ 仅 Protel2 成功 |
| 落盘 | `eda.sys_FileSystem.saveFileToFileSystem(path, file)` | ✅ 成功（不自动建目录） |

三个必须注意的前提：

1. **必须先激活对应文档**。`sch_Netlist.getNetlist` 在没有激活原理图图页时返回空字符串；贴片坐标同理需要 PCB 处于激活状态。
2. **网表导出依赖画布计算**。刚写完 Source API 时须先 `SCH_Document.waitForAllDocsConsistent`（或重开文档），否则可能拿到旧网表。
3. **位号未标注会导致三份文件无法互相比对**。实测：位号显示 `U?` / `CN?` 时 BOM 导出为 `U?`；执行转 PCB 后自动标注成 `U1`，重导 BOM 才变成 `U1`。FabGate 需要对 `?` 位号直接报错而不是静默比对。

---

## 已知格式陷阱（实测记录）

详见 [`docs/format-notes.md`](docs/format-notes.md)。三个会直接把解析写错的点：

1. `getPickAndPlaceFile(..., 'csv')` 的 `'csv'` **不是逗号分隔**——实际是带 `FF FE` BOM 的 **UTF-16LE 制表符分隔**文本，且字段带引号、数值带单位后缀（如 `"508mm"`）。`File.type` 会错误地报 `text/csv`。
2. `getBomFile(..., 'csv')` 同样是 **UTF-16LE + 制表符**。
3. **同一个封装，三份文件里写法不同**：BOM / 坐标给的是封装**名称**，`sch_Netlist.getNetlist()` 给的是封装 **UUID**。跨文件比对必须先解析 UUID→名称。

---

## 用法

```bash
# 在线核验：直接打开工程、真实导出三件套、比对并给结论
node src/cli.mjs check "C:\path\to\project" --out ./.fabgate-out

# 离线核验：手里已有导出的文件，不启动编辑器
node src/cli.mjs verify --bom bom.csv --pnp pnp.csv --netlist netlist.json

# 跑三个测试案例
node cases/run.mjs
```

退出码：`0` 自洽 / `1` 发现错误 / `2` 运行失败。

---

## 目录结构

```
fabgate/
├─ docs/                # 格式与接口的实测记录
├─ src/                 # 采集器 + 解析 + 核验引擎 + CLI
│  ├─ collector.js      # 在编辑器命令空间里执行的采集脚本
│  ├─ cli.mjs           # check / verify 两个入口
│  ├─ parse.mjs         # UTF-16LE / 制表符 / 单位 / 位号切分
│  ├─ checks.mjs        # V0–V6 核验规则
│  └─ report.mjs        # 文本与 JSON 报告
├─ cases/
│  ├─ fixtures/pass/    # 来自真实工程（555 呼吸灯）的导出快照
│  └─ run.mjs           # 三个可运行案例
├─ tools/probe/         # 早期可行性探针（保留真实开发过程）
└─ out/                 # 运行产物（不入库）
```

---

## 案例

`node cases/run.mjs` 一次跑三个案例：

| 案例 | 构造方式 | 预期 |
|---|---|---|
| case-pass | 直接使用真实导出快照 | 0 个错误 |
| case-bom-broken | 从 BOM 删除一行 | 命中 V6（工程意图要求进 BOM，但 BOM 里没有） |
| case-angle-flip | 把 D2 改成 90°、R1 改成 45° | 命中 V4 错误（脱离 90° 栅格）+ V4 警告（极性可疑） |

> 断言的是“命中哪条检查”，而不是“打印了什么”，所以案例不会因为报告措辞变化而失效。

---

## 开发状态

- [x] 打通 CLI → 编辑器 → 三件套导出 → 落盘 的完整链路（2026-12-15）
- [x] 摸清 BOM / 坐标 / 网表 的真实格式与解析陷阱
- [x] 核验引擎 V0–V4、V6（含位号冲突、意图违例）
- [x] 离线核验入口（`verify`），不启动编辑器也能跑
- [x] 三个可运行案例（基准 / BOM 缺件 / 角度异常）
- [ ] V5 板外坐标检查（需要板框几何）
- [ ] 多 Board 工程按板分组比对
- [ ] 演示视频与提交材料

---

## 免责与边界

- 本项目只做**文件间一致性**核对，不判断电路设计是否正确，不替代 ERC/DRC/DFM。
- 角度检查基于可配置规则表，是**可疑提示**而非确定结论。
- 所有数据均来自真实调用编辑器导出，不含任何预设或伪造结果。
