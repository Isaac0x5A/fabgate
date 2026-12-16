param(
  [Parameter(Mandatory = $true)][string]$SessionId
)

$host.UI.RawUI.WindowTitle = 'AI 操作终端 - lceda-pro CLI'

function Line([string]$text, [string]$color = 'Gray') {
  Write-Host $text -ForegroundColor $color
}

Clear-Host
Line '================================================' 'DarkCyan'
Line ' AI 正在通过嘉立创EDA 专业版 CLI 驱动编辑器' 'Cyan'
Line ' 以下每条命令都是真实执行，不是剪辑' 'Cyan'
Line '================================================' 'DarkCyan'
Line ''
Start-Sleep -Seconds 3

Line '> lceda-pro invoke --code-file demo/create-project.js' 'Yellow'
Line '  # 新建工程 + 创建原理图图页' 'DarkGray'
& lceda-pro invoke --session $SessionId --code-file 'C:\Users\MR\fabgate\demo\create-project.js' --timeout 120000
Line ''
Start-Sleep -Seconds 2

Line '> lceda-pro invoke --code-file demo/draw-demo.js' 'Yellow'
Line '  # 放置 8 个器件 -> 新建 PCB -> 放置 5 个器件 -> 打开 3D 预览' 'DarkGray'
& lceda-pro invoke --session $SessionId --code-file 'C:\Users\MR\fabgate\demo\draw-demo.js' --timeout 180000
Line ''
Start-Sleep -Seconds 3

Line '> 完成：工程、原理图、PCB 均由命令生成' 'Green'
Line '> 编辑器里没有任何一次鼠标绘制' 'Green'
Start-Sleep -Seconds 6
