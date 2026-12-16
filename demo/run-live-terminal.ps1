param(
  [Parameter(Mandatory = $true)][string]$SessionId
)

$Host.UI.RawUI.WindowTitle = 'AI 操作终端'
$exe = 'D:\lceda-pro\lceda-pro.exe'

function Line([string]$text, [string]$color = 'Gray') { Write-Host $text -ForegroundColor $color }

Clear-Host
Line '================================================' 'DarkCyan'
Line '  AI 正在通过嘉立创EDA CLI 驱动编辑器' 'Cyan'
Line '  每一条命令都是真实执行，公开可复现' 'Cyan'
Line '================================================' 'DarkCyan'
Line ''
Start-Sleep -Seconds 2

Line '> lceda-pro invoke --code-file demo/draw-live2.js' 'Yellow'
Line '  # 建原理图 -> 放 6 个器件 -> 建 PCB -> 放 4 个器件' 'DarkGray'
Line ''

$out = & $exe invoke --session $SessionId --code-file 'C:\Users\MR\fabgate\demo\draw-live2.js' --timeout 200000 2>&1 | Out-String
Write-Host $out -ForegroundColor DarkGray
Line ''
Start-Sleep -Seconds 2

Line '> 画布上的每个器件，都由上面的命令放置' 'Green'
Line '> 全程没有一次鼠标绘制' 'Green'
Start-Sleep -Seconds 12
