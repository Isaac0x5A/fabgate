$ff = 'D:\deeptutor-tools\ffmpeg\ffmpeg.exe'
$dir = 'C:\Users\MR\fabgate\demo\out\video5\slides'
$out = 'C:\Users\MR\fabgate\demo\out\video5'

$silence = Join-Path $out 'silence.wav'
if (-not (Test-Path $silence)) {
  & $ff -y -f lavfi -i anullsrc=r=22050:cl=mono -t 4.5 $silence 2>$null
}

$list = @()
Get-ChildItem $dir -Filter 'slide-*.png' | Sort-Object Name | ForEach-Object {
  $png = $_.FullName
  $base = [System.IO.Path]::GetFileNameWithoutExtension($_.Name)
  $wav = Join-Path $dir ($base + '.wav')
  if (-not (Test-Path $wav)) { $wav = $silence }
  $clip = Join-Path $dir ('clip-' + $base + '.mp4')
  & $ff -y -loop 1 -framerate 15 -i $png -i $wav -c:v libx264 -tune stillimage -crf 22 -pix_fmt yuv420p -c:a aac -b:a 128k -shortest $clip 2>$null
  if (Test-Path $clip) { $list += $clip }
}

$listFile = Join-Path $out 'clips.txt'
$lines = @()
foreach ($c in $list) {
  $safe = $c.Replace('\', '/')
  $lines += "file '$safe'"
}
[System.IO.File]::WriteAllLines($listFile, $lines, (New-Object System.Text.UTF8Encoding($false)))

$final = Join-Path $out 'fabgate-555-full.mp4'
& $ff -y -f concat -safe 0 -i $listFile -c copy -movflags +faststart $final 2>$null

$probe = 'D:\deeptutor-tools\ffmpeg\ffprobe.exe'
& $probe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 $final | Out-String
