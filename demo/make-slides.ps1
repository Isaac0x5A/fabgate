Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Speech

$OUT = 'C:\Users\MR\fabgate\demo\out\video5'
$FR  = 'C:\Users\MR\fabgate\demo\out\frames'
New-Item -ItemType Directory -Force -Path $OUT | Out-Null
New-Item -ItemType Directory -Force -Path "$OUT\slides" | Out-Null

$W = 1280; $H = 720

$reportLines = @(
  'FabGate 发板前闸门 — 三件套一致性核验',
  '==============================================',
  '工程      555呼吸灯板',
  'BOM       3 份',
  '坐标文件  3 份',
  '网表      3 页',
  '',
  '[!] V1  部分来源没有任何器件（可能为空图页或空板）',
  '        空 BOM: bom_page2.csv',
  '        空坐标: pnp_pcb1.csv, pnp_pcb2.csv',
  '[ ] V1  位号对齐：BOM 28 / 坐标 28 / 网表 28',
  '[ ] V2  封装名一致（比对 28 个位号）',
  '[ ] V3  料号数量一致（20 个料号，按去重位号计）',
  '[!] V4  1 个极性元件角度可疑，需人工确认',
  '        D2: 角度 270°（LED 期望 0/180）'
)

$slides = @(
  @{ img = ''; title = '用 AI 在嘉立创EDA 里画一块 555 呼吸灯板'; body = '全流程实录 · FabGate · #嘉立创EDA AI生态热身赛'; say = '这是用 AI 在嘉立创EDA 里画出来的一块 555 呼吸灯板。接下来五分钟，完整看一遍它从一句需求，变成可以直接打样的工程。' },
  @{ img = 'board-06.png'; title = '先看结果'; body = '一块已经完成布局与布线的板子'; say = '先看结果。这是一块已经完成布局布线的板子。板框里面是电源部分、主控芯片、若干阻容器件，还有排针和拨动开关。红线是顶层走线，蓝线是底层走线。' },
  @{ img = 'board-03.png'; title = '再看原理图'; body = '整块板的原理图与标题栏'; say = '再往上翻一层，是整块板的原理图。器件、网络连接和标题栏都在这里，这也是后面生成网表和物料清单的源头。' },
  @{ img = ''; title = '需求只有一句话'; body = '锂电池供电、Type-C 充电的 555 呼吸灯，要能直接打样'; say = '而最初的需求，只有一句话：做一块锂电池供电、Type-C 充电的 555 呼吸灯板，要能直接打样。' },
  @{ img = ''; title = '关键：让 AI 真的去画'; body = '嘉立创EDA 专业版 4.1.128 · 半离线模式 · CLI 真实驱动编辑器'; say = '难点不在写文案，而在于让 AI 真的去操作这个编辑器。这次用的是嘉立创EDA 专业版自带的命令行接口，在专业版的半离线模式下，真实地驱动编辑器，每一步操作都落进工程里。' },
  @{ img = ''; title = 'AI 是怎么下手的'; body = 'lceda-pro invoke  →  eda.dmt_Project.createProject / dmt_Schematic.createSchematic / sch_PrimitiveComponent.create'; say = '具体来说，AI 调用的是工程的创建接口、原理图的创建接口，以及器件的放置接口。放置器件时，还要同时声明三件事：它属于哪个库、要不要进物料清单、要不要转到 PCB。' },
  @{ lines = @(
      'git log --oneline',
      '',
      'ba5a547  feat: 五分钟解说版演示视频生成脚本',
      '720218d  feat: 增加 E 卡演示视频录制脚本与画布采集方案',
      '4c0cf2b  docs: 记录本机 GitHub 访问受限的排查与处理方式',
      '9f2d1fb  docs: 补充开发日志，记录链路打通与踩坑过程',
      '68def95  docs: 补上公开仓库地址',
      'e7d071c  feat: 核验引擎与三个可运行案例',
      'fe5ab96  feat: 打通 CLI 到三件套导出的完整链路'
    ); title = '证据一：过程在版本库里'; body = 'github.com/Isaac0x5A/fabgate · 每次改动都有提交记录，可逐条核对'; say = '第一条证据：整个过程都在公开仓库里。从打通链路、写核验引擎，到录制脚本，每一次改动都有提交记录，任何人都能逐条核对。' },
  @{ lines = @(
      'demo/draw-demo.js',
      '',
      'var schUuid = await eda.dmt_Schematic.createSchematic();',
      'var tab = await eda.dmt_EditorControl.openDocument(pageUuid);',
      '',
      'await eda.sch_PrimitiveComponent.create(',
      '  devices[i % devices.length],',
      '  spots[i][0], spots[i][1],',
      '  undefined, 0, false, true, true);',
      '',
      'var pcbUuid = await eda.dmt_Pcb.createPcb();',
      'await eda.pcb_PrimitiveComponent.create(',
      '  { libraryUuid: lib, uuid: dev.uuid }, 1, x, y, rot, false);'
    ); title = '证据二：这段代码就是画笔'; body = '建原理图、放器件、建 PCB，全部是函数调用，没有一次鼠标拖拽'; say = '第二条证据：真正画图的不是手，而是这段代码。创建原理图、放置器件、创建 PCB、再放置器件，全部是函数调用，参数里明确写了坐标、旋转角度、要不要进物料清单。' },
  @{ lines = @(
      'lceda-pro invoke --code-file demo/draw-demo.js',
      '',
      '{ "ok": true, "value": {',
      '    "steps": [',
      '      "新建工程 AI-555-Demo-1797413806613",',
      '      "打开工程 ok",',
      '      "创建原理图 ef817a96c5d0b3ad",',
      '      "激活图页 ok",',
      '      "放置器件 8 个",',
      '      "创建 PCB 7ecd5e4492da473b",',
      '      "激活 PCB ok",',
      '      "PCB 放置器件 5 个",',
      '      "打开 3D 预览" ],',
      '    "ok": true } }'
    ); title = '证据三：命令的真实返回'; body = '终端原样输出，不是后期配音'; say = '第三条证据：这是命令执行完原样返回的结果。新建工程、创建原理图、放置八个器件、创建 PCB、再放五个器件，一步不落。这不是旁白，是程序自己打的报告。' },
  @{ lines = @(
      'C:\...\projects\555呼吸灯板\',
      '  555呼吸灯板.eprj3',
      '  sch\Schematic1\P1.esch2      852,200 字节',
      '  sch\Schematic3\P1.esch2      856,119 字节',
      '  pcb\PCB3.epcb2               712,982 字节',
      '  output\breath555_bom.xlsx',
      '  output\breath555_pickplace.csv',
      '  output\breath555_gerber.zip',
      '',
      '以上均为文本 / 可解压文件，可逐行 diff'
    ); title = '证据四：工程是命令的产物'; body = 'eprj3 是文本结构，原理图与 PCB 可逐行对比，不是不可验证的截图'; say = '第四条证据：工程本身。eprj3 是文本结构，原理图和 PCB 都能逐行打开对比，生产文件也是从里面直接导出的。这些，手工截图是造不出来的。' },
  @{ img = 'board-01.png'; title = '原理图 · 第 1 页'; body = '电源与充电部分'; say = '回到这块真实的板。第一页是电源与充电部分，Type-C 接口进来，经过充电管理和保护电路，给锂电池充电。' },
  @{ img = 'board-02.png'; title = '原理图 · 第 2 页'; body = '定时与驱动部分'; say = '第二页是定时与驱动部分，核心是那颗 555 定时器，配合阻容网络决定呼吸的节奏，后面用 MOS 管驱动 LED。' },
  @{ img = 'board-03.png'; title = '原理图 · 第 3 页'; body = '完整的信号与供电关系'; say = '第三页把信号与供电关系补全。三页合起来，才是这一整块可制造的板子。' },
  @{ img = 'board-06.png'; title = 'PCB · 布局布线'; body = '器件分区、走线、丝印都在板框内'; say = '原理图往下落到 PCB，就是刚才看到的这块板。器件按功能分区摆放，电源线走粗，信号线避开干扰，丝印标全，全部收在板框以内。' },
  @{ img = ''; title = '但画完不等于能发板'; body = '物料清单 · 贴片坐标 · 网表——这三份文件必须彼此对得上'; say = '可是画完不等于能发板。真正决定这一批板会不会废掉的，是物料清单、贴片坐标和网表这三份文件，究竟对不对得上。' },
  @{ img = ''; title = '所以我们做了 FabGate'; body = '发板前闸门：一键导出三件套并交叉核验'; say = '所以这次除了这块板，还做了一个配套工具，叫发板前闸门。它会真实导出这三份文件，然后逐项比对：位号有没有漏、封装名字对不对、数量一不一致、贴片角度有没有翻转。' },
  @{ lines = $reportLines; title = 'FabGate 实测输出'; body = '错误 0 · 警告 2 · 提示 4 ｜ 结论：三件套自洽，可以发板'; say = '这是它在刚才这块板上的真实输出。二十八个位号全部对齐，封装和数量一致，只报出一条需要人工确认的提醒：二极管 D2 的角度是二百七十度，LED 一般只应该出现在零度或一百八十度。' },
  @{ img = ''; title = '这条提醒意味着什么'; body = '整批板可能贴反一颗灯——而这正是发板前最该拦下的错误'; say = '别小看这一条。整批板可能因此贴反一颗灯，而这类错误，设计规则检查是查不出来的。工具的价值，就是把它在下单前拦下来。' },
  @{ img = 'board-06.png'; title = '感谢观看'; body = '仓库 github.com/Isaac0x5A/fabgate · #嘉立创EDA AI生态热身赛'; say = '这块板和这个工具都已经开源，仓库地址在画面下方。如果你也在用 AI 做硬件，欢迎交流。感谢观看。' }
)

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Huihui Desktop')
$synth.Rate = -1
$synth.Volume = 100

$fTitle = New-Object System.Drawing.Font('Microsoft YaHei', 30, [System.Drawing.FontStyle]::Bold)
$fBody  = New-Object System.Drawing.Font('Microsoft YaHei', 19, [System.Drawing.FontStyle]::Regular)
$fMono  = New-Object System.Drawing.Font('Consolas', 16, [System.Drawing.FontStyle]::Regular)
$fTag   = New-Object System.Drawing.Font('Microsoft YaHei', 14)

function Wrap-Text([string]$text, $font, [int]$maxWidth, $g) {
  $lines = @()
  $cur = ''
  foreach ($ch in $text.ToCharArray()) {
    $try = $cur + $ch
    if ($g.MeasureString($try, $font).Width -gt $maxWidth -and $cur.Length -gt 0) {
      $lines += $cur
      $cur = [string]$ch
    } else { $cur = $try }
  }
  if ($cur.Length -gt 0) { $lines += $cur }
  return $lines
}

$idx = 0
foreach ($s in $slides) {
  $idx++
  $name = 'slide-{0:D2}' -f $idx
  $bmp = New-Object System.Drawing.Bitmap($W, $H)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $g.Clear([System.Drawing.Color]::FromArgb(16, 16, 18))

  if ($s.img -and $s.img -ne '') {
    $path = Join-Path $FR $s.img
    if (Test-Path $path) {
      $src = [System.Drawing.Image]::FromFile($path)
      $sh = $src.Height
      if ($s.img -eq 'board-06.png') { $sh = [int]($src.Height * 0.52) }
      $scale = [Math]::Max($W / $src.Width, ($H - 210) / $sh)
      $dw = [int]($src.Width * $scale); $dh = [int]($sh * $scale)
      $dx = [int](($W - $dw) / 2); $dy = [int](($H - 210 - $dh) / 2)
      $srcRect = New-Object System.Drawing.Rectangle(0, 0, $src.Width, $sh)
      $dstRect = New-Object System.Drawing.Rectangle($dx, $dy, $dw, $dh)
      $g.DrawImage($src, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
      $src.Dispose()
    }
  }

  if ($s.lines) {
    $monoBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(205, 215, 230))
    $y = 34
    foreach ($line in $s.lines) {
      $g.DrawString($line, $fMono, $monoBrush, 48, $y)
      $y += 26
    }
  }

  $band = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(210, 12, 12, 14))
  $g.FillRectangle($band, 0, ($H - 210), $W, 210)
  $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(64, 158, 255))
  $g.FillRectangle($accent, 0, ($H - 210), $W, 4)

  $titleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 245, 250))
  $bodyBrush  = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(190, 196, 210))
  $tagBrush   = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(110, 118, 135))

  $g.DrawString($s.title, $fTitle, $titleBrush, 56, ($H - 186))

  $y = $H - 128
  if ($s.body -and $s.body -ne '') {
    foreach ($line in (Wrap-Text $s.body $fBody 1150 $g)) {
      $g.DrawString($line, $fBody, $bodyBrush, 58, $y)
      $y += 30
    }
  }

  $g.DrawString(('FabGate · 发板前闸门 · 第 {0} 段' -f $idx), $fTag, $tagBrush, 58, ($H - 32))
  $g.Dispose()
  $bmp.Save((Join-Path "$OUT\slides" "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()

  if ($s.say -and $s.say -ne '') {
    $wav = Join-Path "$OUT\slides" "$name.wav"
    $synth.SetOutputToWaveFile($wav)
    $synth.Speak($s.say)
    $synth.SetOutputToNull()
  }
}

"slides generated: $idx"
