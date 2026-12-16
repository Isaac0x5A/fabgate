$ff = 'D:\deeptutor-tools\ffmpeg\ffmpeg.exe'
$probe = 'D:\deeptutor-tools\ffmpeg\ffprobe.exe'
$root = 'C:\Users\MR\fabgate'
$out = Join-Path $root 'demo\out\video6'
$liveSrc = Join-Path $root 'demo\out\live-final5.mp4'

$clips = @()
$idx = 0
Get-ChildItem $out -Filter 'slide-*.png' | Sort-Object Name | ForEach-Object {
  $idx++
  $num = $_.BaseName.Substring($_.BaseName.Length - 2)
  $img = $_.FullName
  $wav = Join-Path $out ("say-$num.wav")
  $clip = Join-Path $out ("clip-$num.mp4")

  if ($num -eq '12') {
    & $ff -y -ss 10 -t 28 -i $liveSrc -i $wav -filter_complex "[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x04060c,fade=t=in:st=0:d=0.35,format=yuv420p[v];[1:a]volume=1.9,apad=whole_dur=28[a]" -map "[v]" -map "[a]" -t 28 -c:v libx264 -preset veryfast -crf 21 -c:a aac -b:a 160k -ar 22050 $clip 2>$null
  } else {
    $dur = 4.5
    if (Test-Path $wav) {
      $d = [double](& $probe -v error -show_entries format=duration -of csv=p=0 $wav)
      $dur = [Math]::Round($d + 0.35, 2)
    }
    if (Test-Path $wav) {
      & $ff -y -loop 1 -framerate 15 -i $img -i $wav -t $dur -filter_complex "[0:v]scale=1600:-2,zoompan=z='min(zoom+0.00055,1.10)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=15,fade=t=in:st=0:d=0.35,format=yuv420p[v];[1:a]volume=1.9,apad=whole_dur=$dur[a]" -map "[v]" -map "[a]" -c:v libx264 -preset veryfast -crf 21 -c:a aac -b:a 160k -ar 22050 $clip 2>$null
    } else {
      & $ff -y -loop 1 -framerate 15 -i $img -t $dur -filter_complex "[0:v]scale=1600:-2,zoompan=z='min(zoom+0.00055,1.10)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=15,fade=t=in:st=0:d=0.35,format=yuv420p[v]" -map "[v]" -c:v libx264 -preset veryfast -crf 21 $clip 2>$null
    }
  }
  if (Test-Path $clip) { $clips += $clip }
}

$listFile = Join-Path $out 'clips.txt'
$lines = @()
foreach ($c in $clips) { $lines += "file '$($c.Replace('\','/'))'" }
[System.IO.File]::WriteAllLines($listFile, $lines, (New-Object System.Text.UTF8Encoding($false)))

$master = Join-Path $out 'master.mp4'
& $ff -y -f concat -safe 0 -i $listFile -c copy -movflags +faststart $master 2>$null

$total = [double](& $probe -v error -show_entries format=duration -of csv=p=0 $master)
$bed = Join-Path $out 'bed.wav'
& $ff -y -f lavfi -i "sine=frequency=55:sample_rate=22050:duration=$total" -f lavfi -i "sine=frequency=82.5:sample_rate=22050:duration=$total" -filter_complex "[0:a][1:a]amix=inputs=2,tremolo=f=0.12:d=0.35,volume=1.0[a]" -map "[a]" $bed 2>$null

$final = Join-Path $out 'fabgate-555-scifi.mp4'
& $ff -y -i $master -i $bed -filter_complex "[1:a]volume=0.05[b];[0:a][b]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[a]" -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 160k $final 2>$null

& $probe -v error -show_entries format=duration,size -of default=noprint_wrappers=1 $final | Out-String
