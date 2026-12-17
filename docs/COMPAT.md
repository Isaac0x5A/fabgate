# 模型兼容性验证记录（比赛「兼容性加分」项）

> 作品版本：**fabgate 0.2.0**
> 验证日期：2026-12-17
> 能力：`fabgate explain` —— 在确定性核验（V0–V6 纯规则、零网络）之后，把压缩后的核验 JSON 交给大模型生成中文整改清单。**核验结论不受模型影响**，模型只负责把 issues 翻译成「改哪份文件、改成什么」。

## 统一测试样例

`cases/fixtures/broken/`（由真实 555 呼吸灯板快照故意制造三处故障）：

| 故障 | 位置 | 触发 |
|---|---|---|
| BOM 首行 `Quantity=3`，但该行位号只有 `C1,C5` 两个 | `bom.csv` | V3 ERROR |
| `R1` 旋转 45°，脱离 90° 栅格 | `pnp.csv` | V4 ERROR |
| `D2`（LED0805-RD）旋转 90°，超出 LED 允许 0°/180° | `pnp.csv` | V4 WARN |

确定性核验的预期与实测（所有厂商共用，不随模型变化）：

```
错误 2 · 警告 1 · 提示 4 · 跳过 0
结论：不可发板，请先处理上述错误
```

**模型侧预期**：整改清单应点名 C1/C5（Quantity 应为 2）、R1（改回 90° 栅格内角度）、D2（人工确认 LED 极性方向，0°/180°），给出「不能发板 / 修正后重跑」结论；不得编造 JSON 中不存在的位号。

**统一运行命令**（在仓库根目录执行；密钥只从环境变量读取）：

```bash
# DeepSeek 官方（默认预设 provider=deepseek，base-url=https://api.deepseek.com/v1）
DEEPSEEK_API_KEY=sk-... node src/cli.mjs explain \
  --bom cases/fixtures/broken/bom.csv --pnp cases/fixtures/broken/pnp.csv \
  --netlist cases/fixtures/broken/netlist.json --outline cases/fixtures/broken/outline.json \
  --components cases/fixtures/broken/pcb_components.json \
  --name "555呼吸灯板（故障样例）" --provider deepseek --model deepseek-flash
```

## 实测通过的厂商 / 端点

| # | 厂商 | 模型（请求名 → 响应名） | 接入方式 | 运行命令（在上方命令基础上追加/替换） | 预期 | 实测结果 |
|---|---|---|---|---|---|---|
| 1 | **DeepSeek**（官方开放平台） | `deepseek-flash` → `deepseek-flash` | OpenAI Chat Completions 兼容，`https://api.deepseek.com/v1` | `--provider deepseek --model deepseek-flash`（密钥 `DEEPSEEK_API_KEY`） | 覆盖 C1/C5、R1、D2 三条整改 + 不可发板结论 | ✅ 2026-12-17 通过。3 条整改逐项命中（Quantity 3→2、R1 回到 90° 栅格、D2 人工确认 0°/180°），结论「2 个 ERROR 未清零，不能发板」；tokens 810/363 |
| 2 | **DeepSeek**（半岛AI 企业渠道网关） | `deepseek-v4.1-flash-261017` → `deepseek-v4.1-flash-261017` | OpenAI Chat Completions 兼容，`https://sub.7740.cn/v1` | `--provider deepseek --base-url https://sub.7740.cn/v1 --model deepseek-v4.1-flash-261017 --api-key-env DEEPSEEK_GW_KEY` | 同上 | ✅ 2026-12-17 通过。3 条整改逐项命中，额外提醒「勿只改数量，若实际为 3 个需补齐位号」；结论「暂不能发板」；tokens 810/421 |

> 口径说明：按比赛规则「每家厂商只计一次」，上表两个端点同属 **DeepSeek** 厂商，计 **1 家**。官方端点的 `/models` 还列出 `deepseek-v4-pro`（本次未作为验证对象）。

## 已内置预设、但本机暂无 Key 未实测的厂商

`src/explain.mjs` 内置了以下 OpenAI 兼容预设，只要提供对应环境变量即可用同一命令复现（替换 `--provider` 即可，模型名可用 `--model` 覆盖）：

| provider | 默认地址 | 默认模型 | 密钥环境变量 | 状态 |
|---|---|---|---|---|
| `qwen`（通义千问 / 阿里云百炼） | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | `DASHSCOPE_API_KEY` | ⏳ 待 Key 实测 |
| `moonshot`（Kimi） | `https://api.moonshot.cn/v1` | `kimi-k2-0905-preview` | `MOONSHOT_API_KEY` | ⏳ 待 Key 实测 |
| `zhipu`（智谱 GLM） | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` | `ZHIPU_API_KEY` | ⏳ 待 Key 实测 |
| `minimax`（MiniMax） | `https://api.minimaxi.com/v1` | `MiniMax-Text-01` | `MINIMAX_API_KEY` | ⏳ 待 Key 实测 |

任意其它 OpenAI 兼容服务：`--base-url <url> --model <name> --api-key-env <ENV>`（或 `--api-key`）。

## 不依赖网络的自动化回归

`npm test` 中包含 `case-explain-mock`：本地起一个 mock OpenAI 兼容 HTTP 端点，校验 `explainWithModel` 发送的请求体（`model` + system/user 两条消息、含 V3/V4/R1 的压缩核验 JSON）与返回解析，保证 CI 无 Key 也能覆盖这条链路；`fabgate_verify` 的核心核验另有 11 个案例。

## 复现记录（原始输出摘录）

- 官方 `deepseek-flash`（`out/explain-deepseek-official.txt`）：
  - `- C1、C5（cases/fixtures/broken/bom.csv）：这行 BOM 中 Quantity 字段填的是 3，但位号只有 C1、C5 共 2 个。请修改这份 BOM：将这一行的 Quantity 改为 2…`
  - `- R1（贴片坐标 Pick&Place 文件）：旋转角度写的是 45°，不在 90° 栅格上…`
  - `- D2（LED0805-RD，贴片坐标角度 90°）：按 LED 极性规则，允许的角度是 0/180，当前 90° 属于可疑情况…`
  - `结论：当前有 2 个 ERROR 未清零，因此不能发板…`
- 网关 `deepseek-v4.1-flash-261017`（`out/explain-gateway.txt`）：
  - `- C1、C5（BOM …）：该行 Quantity=3 但位号只有 2 个，把 Quantity 改为 2（若实际应为 3 个元件，则人工确认漏掉的位号后补全位号，勿只改数量）。`
  - `- R1（贴片坐标 Pick&Place 文件）：角度 45° 不在 90° 栅格上，改为 0/90/180/270 中与实际贴装方向一致的值…`
  - `- D2（封装 LED0805-RD，坐标文件）：角度 90° 不在 LED 允许的 0°/180° 内，人工确认极性方向后改为 0° 或 180°…`
  - `结论：暂不能发板，需先修正 BOM 的 C1、C5 数量与 R1 角度，并由人工确认 D2 极性角度后重新跑闸门。`