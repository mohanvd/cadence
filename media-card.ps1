$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force shots | Out-Null
Write-Host (Get-CimInstance Win32_OperatingSystem).Caption ([Environment]::OSVersion.Version)
gh release download v0.11.0 -R mohanvd/terso -p '*setup.exe' -O setup.exe
Start-Process .\setup.exe -ArgumentList '/S' -Wait
$exe = Get-ChildItem "$env:LOCALAPPDATA", "$env:ProgramFiles" -Filter cadence.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
Write-Host "installed at $($exe.FullName)"
$ff = Get-ChildItem $exe.Directory -Filter ffmpeg.exe -Recurse | Select-Object -First 1
& $ff.FullName -hide_banner -loglevel error -y -f lavfi -i "sine=frequency=330:duration=120" -metadata title="Low Tide" -metadata artist="Harbour Static" -metadata album="Slack Water" "$env:USERPROFILE\Music\low-tide.flac"
Get-Item "$env:USERPROFILE\Music\low-tide.flac" | Select-Object Name, Length | Format-Table

Add-Type -AssemblyName System.Runtime.WindowsRuntime, System.Windows.Forms, System.Drawing
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $null = $t.Wait(8000); $t.Result }
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
function Look($when) {
  Write-Host "--- $when"
  try {
    $m = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    $all = @($m.GetSessions())
    Write-Host "sessions: $($all.Count), current: $($m.GetCurrentSession().SourceAppUserModelId)"
    foreach ($s in $all) {
      $p = $s.GetPlaybackInfo(); $l = $s.GetTimelineProperties()
      $i = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      Write-Host "  app=$($s.SourceAppUserModelId) status=$($p.PlaybackStatus) type=$($p.PlaybackType) title='$($i.Title)' artist='$($i.Artist)' album='$($i.AlbumTitle)' picture=$([bool]$i.Thumbnail) at=$($l.Position) of=$($l.EndTime)"
    }
  } catch { Write-Host "could not ask: $_" }
}
function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  try { [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$pwd\shots\$name.png") } catch { Write-Host "no picture: $_" }
}
Look 'before Terso'
Start-Process $exe.FullName -ArgumentList "`"$env:USERPROFILE\Music\low-tide.flac`""
Start-Sleep 20
Look 'a song open'; Shot 'open'
Start-Sleep 5
Look 'five seconds on'
Get-Process cadence, msedgewebview2 -ErrorAction SilentlyContinue | Group-Object Name | Format-Table Name, Count
Get-Service | Where-Object { $_.Name -match 'Media|cbdhsvc|WpnUser|BcastDVR|NPSMSvc' } | Format-Table Name, Status
Stop-Process -Name cadence -Force -ErrorAction SilentlyContinue
Start-Sleep 3
Look 'closed'
