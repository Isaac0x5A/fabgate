$root = 'C:\Users\MR\fabgate'
$out = Join-Path $root 'demo\out\video7'
$slides = Get-Content -Raw (Join-Path $root 'demo\slides.json') -Encoding UTF8 | ConvertFrom-Json
$work = 'D:\WorkBuddy\temp\deveco'

$voice = 'zh-CN-XiaoxiaoNeural'
$i = 0
foreach ($s in $slides) {
  $i++
  $num = '{0:D2}' -f $i
  $txtFile = Join-Path $work "say-$num.txt"
  $mp3 = Join-Path $out "say-$num.mp3"
  [System.IO.File]::WriteAllText($txtFile, [string]$s.say, (New-Object System.Text.UTF8Encoding($false)))
  & python -m edge_tts --voice $voice --rate=-4% --file $txtFile --write-media $mp3 2>$null
  if (-not (Test-Path $mp3)) { Write-Host "FAIL $num" }
}
"tts done: $i"
