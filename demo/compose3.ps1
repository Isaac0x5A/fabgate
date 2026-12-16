$ff = 'D:\deeptutor-tools\ffmpeg\ffmpeg.exe'
$probe = 'D:\deeptutor-tools\ffmpeg\ffprobe.exe'
$root = 'C:\Users\MR\fabgate'
$out = Join-Path $root 'demo\out\video7'
$liveSrc = Join-Path $root 'demo\out\live-final5.mp4'

$clips = @()
Get-ChildItem $out -Filter 'slide-*.png' | Sort-Object Name | ForEach-Object {
  $num = $_.BaseName.Substring($_.BaseName.Length - 2)
  $img = $_.FullName
  $mp3 = Join-Path $out ("say-$num.mp3")
  $clip = Join-Path $out ("clip-$num.mp4")

  if ($num -eq '12') {
    & $ff -y -ss 10 -t 26 -i $liveSrc -i $mp3 -filter_complex "[0:v]scale=1920:1080:flags=lanczos,unsharp=5:5:0.6:5:5:0.0,fade=t=in:st=0:d=0.4,format=yuv420p[v];[1:a]aresample=48000,apad=whole_dur=26[a]" -map "[v]" -map "[a]" -t 26 -c:v libx264 -preset fast -crf 17 -profile:v high -c:a aac -b:a 192k $clip 2>$null
  } else {
    $dur = 4.5
    if (Test-Path $mp3) {
      $d = [double](& $probe -v error -show_entries format=duration -of csv=p=0 $mp3)
      $dur = [Math]::Round($d + 0.4, 2)
    }
    if (Test-Path $mp3) {
      & $ff -y -loop 1 -framerate 30 -i $img -i $mp3 -t $dur -filter_complex "[0:v]scale=2560:1440:flags=lanczos,zoompan=z='min(zoom+0.00045,1.08)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=30,fade=t=in:st=0:d=0.4,format=yuv420p[v];[1:a]aresample=48000,apad=whole_dur=$dur[a]" -map "[v]" -map "[a]" -c:v libx264 -preset fast -crf 17 -profile:v high -c:a aac -b:a 192k $clip 2>$null
    } else {
      & $ff -y -loop 1 -framerate 30 -i $img -t $dur -filter_complex "[0:v]scale=2560:1440:flags=lanczos,zoompan=z='min(zoom+0.00045,1.08)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=30,fade=t=in:st=0:d=0.4,format=yuv420p[v]" -map "[v]" -c:v libx264 -preset fast -crf 17 -profile:v high $clip 2>$null
    }
  }
  if (Test-Path $clip) { $clips += $clip }
  Write-Host "clip $num done"
}

$listFile = Join-Path $out 'clips.txt'
$lines = @()
foreach ($c in $clips) { $lines += "file '$($c.Replace('\','/'))'" }
[System.IO.File]::WriteAllLines($listFile, $lines, (New-Object System.Text.UTF8Encoding($false)))

$master = Join-Path $out 'master.mp4'
& $ff -y -f concat -safe 0 -i $listFile -c copy -movflags +faststart $master 2>$null

$total = [double](& $probe -v error -show_entries format=duration -of csv=p=0 $master)
$bed = Join-Path $out 'bed.wav'
& $ff -y -f lavfi -i "sine=frequency=55:sample_rate=48000:duration=$total" -f lavfi -i "sine=frequency=82.5:sample_rate=48000:duration=$total" -filter_complex "[0:a][1:a]amix=inputs=2,tremolo=f=0.12:d=0.35[a]" -map "[a]" $bed 2>$null

$final = Join-Path $out 'fabgate-555-1080p.mp4'
& $ff -y -i $master -i $bed -filter_complex "[1:a]volume=0.035[b];[0:a][b]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[a]" -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k $final 2>$null

& $probe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 $final | Out-String
& $probe -v error -select_streams v:0 -show_entries stream=width,height,bit_rate -of default=noprint_wrappers=1 $final | Out-String
