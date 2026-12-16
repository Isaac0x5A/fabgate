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

