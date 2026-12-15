# 实测记录：嘉立创EDA 4.1.128 三件套导出格式

所有结论均来自本机真实调用，不是文档抄写。

## 1. 贴片坐标文件 `getPickAndPlaceFile(name, 'csv', 'mm')`

- 编码：**UTF-16LE + BOM（`FF FE`）**
- 分隔符：**制表符 `\t`**（不是逗号）
- 字段：全部用双引号包裹
- 数值：带单位后缀，如 `"508mm"`；解析时须剥离
- `File.type` 报 `text/csv`，**与实际格式不符，不可信**
- 返回的名称不自带后缀，需要后缀时自行拼

表头（实测 18 列）：

```
Designator  Device  Footprint  Mid X  Mid Y  Ref X  Ref Y  Pad X  Pad Y
Pins  Layer  Rotation  SMD  Comment  Value  Type  Supplier  Datasheet
```

实测样例行：

```
"U1"  "TPTLV75733PDRVR"  "UDFN-6_L2.0-W2.0-P0.65-BL-EP_MICROCHIP_MT"
"508mm"  "508mm"  "508mm"  "508mm"  "507.35mm"  "507.083mm"  "7"  "T"  "0"  "Yes" ...
```

要点：

- `Layer` 为 `T` / `B`
- `Rotation` 为数字字符串
- `SMD` 为 `Yes` / `No`
- `Pins` 是引脚数

## 2. BOM 文件 `getBomFile(name, 'csv')`

- 编码：**UTF-16LE + BOM（`FF FE`）**
- 分隔符：**制表符**
- 字段：**不加引号**
- 返回名称自带 `.csv` 后缀

表头（实测 10 列）：

```
No.	Quantity	Comment	Designator	Footprint	Value
Manufacturer Part	Manufacturer	Supplier Part	Supplier
```

注意：

- `Footprint` 这里是封装**名称**
- 位号未标注时导出为 `U?` 这类带问号的值
- 可选参数可传过滤规则（如只包含 `Add into BOM = yes` 的元件）

## 3. 网表

### 3a. 结构化：`eda.sch_Netlist.getNetlist()`

- 返回 **JSON 字符串**（`typeof === 'string'`），需要自行 `JSON.parse`
- **必须先激活原理图图页**，否则返回空字符串（`JSON.parse('')` 会抛 `Unexpected end of JSON input`）
- 顶层字段：`version`(`"2.0.0"`)、`projectId`、`components`、`designRule`、`differentialPair`、`netClass`、`equalLengthNetGroup`、`differentialPairGroups`

`components` 每项形如：

```json
{
  "props": {
    "Unique ID": "gge1",
    "Designator": "U1",
    "Add into BOM": "yes",
    "Convert to PCB": "yes",
    "Device": "dd74cc6fd298317c",
    "Footprint": "5f84c27beb4d6a1d",
    "Supplier Footprint": "SOT-23-5",
    "Supplier Part": "C55114419",
    "Manufacturer": "TECH PUBLIC(台舟)",
    "JLCPCB Part Class": "Extended Part",
    "Supplier": "LCSC"
  }
}
```

要点：

- `Footprint` 是封装 **UUID**，与 BOM/坐标里的封装**名称**不是同一个东西
- 无连线时 `components` 里没有网络信息，顶层也没有 `net` 数组
- 适合用来取 `Add into BOM` / `Convert to PCB` 这类**工程侧意图**，这是 BOM 和坐标文件都不含的信息

### 3b. 文件：`getNetlistFile(name, type)`

实测结果（同一份工程）：

| type | 结果 |
|---|---|
| `JLCEDA_PRO` | 返回 `undefined`（不抛错） |
| `EASYEDA_PRO` | 返回 `undefined`（不抛错） |
| `Protel2` | ✅ 成功，自动补 `.net` 后缀 |
| `PADS` / `ALLEGRO` / `DISA` | 未测到成功路径 |

Protel2 内容是纯文本 `PROTEL NETLIST 2.0` 格式，`DESIGNATOR` / `FOOTPRINT` / `PARTTYPE` 分段，后面跟一堆属性行。

> 注意：返回 `undefined` 与抛错是两种不同的失败语义，调用方必须两种都处理。

## 4. 落盘

`sys_FileSystem.saveFileToFileSystem(uri, fileData, fileName?)`

- 末尾带 `/` 视为目录形式，此时必须传 `fileName`
- **不创建目录**，父目录不存在会返回 `false`
- 通过 CLI `open` 启动的会话不受路径白名单限制
- 浏览器环境不可用

## 5. 其它踩坑

- `lceda-pro --help` 在 PowerShell 里直接赋值会拿到空字符串，必须管道或 `Out-String`
- `--args` 传 JSON 在 PowerShell 5.1 下容易被吞引号导致 `INVALID_ARGS`，探针脚本改用代码文件内硬编码/默认值更稳
- `invoke` 的 `--code` 受 Windows 命令行长度限制（约 32 KB），长脚本用 `--code-file`
- 新建工程**不初始化任何文档**，必须显式 `createSchematic` / `createPcb`
- 只 `openProject` 不激活文档时，所有画布类 API 都拿不到数据
- 新建的原理图默认是**游离原理图**（`parentBoardName === undefined`）
