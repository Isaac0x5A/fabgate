Add-Type -AssemblyName System.Speech

$root = 'C:\Users\MR\fabgate'
$out = Join-Path $root 'demo\out\video6'
$slides = Get-Content -Raw (Join-Path $root 'demo\slides.json') -Encoding UTF8 | ConvertFrom-Json

$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice('Microsoft Huihui Desktop')
$synth.Rate = -1
$synth.Volume = 100

$i = 0
foreach ($s in $slides) {
  $i++
  $name = 'say-{0:D2}.wav' -f $i
  $wav = Join-Path $out $name
  if ($s.say -and $s.say.Trim().Length -gt 0) {
    $synth.SetOutputToWaveFile($wav)
    $synth.Speak([string]$s.say)
    $synth.SetOutputToNull()
  }
}
$synth.Dispose()
"tts done: $i"
