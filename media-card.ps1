$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force shots | Out-Null
Write-Host (Get-CimInstance Win32_OperatingSystem).Caption ([Environment]::OSVersion.Version)
gh run download $env:RUN -R mohanvd/terso -n terso-installer-unsigned -D new
$setup = Get-ChildItem new -Filter *setup.exe -Recurse | Select-Object -First 1
Write-Host "trying $($setup.Name)"
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$exe = Get-ChildItem "$env:LOCALAPPDATA", "$env:ProgramFiles" -Filter cadence.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
Write-Host "installed at $($exe.FullName)"
$ff = Get-ChildItem $exe.Directory -Filter ffmpeg.exe -Recurse | Select-Object -First 1
$song = "$env:USERPROFILE\Music\low-tide.flac"
& $ff.FullName -hide_banner -loglevel error -y -f lavfi -i "sine=frequency=330:duration=120" tone.flac
& $ff.FullName -hide_banner -loglevel error -y -f lavfi -i "gradients=s=1400x1400:c0=0x14104a:c1=0xb98ed4:n=2:duration=1,format=rgb24" -frames:v 1 sleeve.png
& $ff.FullName -hide_banner -loglevel error -y -i tone.flac -i sleeve.png -map 0:a -map 1:v -c copy -disposition:v attached_pic -metadata title="Low Tide" -metadata artist="Harbour Static" -metadata album="Slack Water" $song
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
      if ($i.Thumbnail) { $r = Await ($i.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]); Write-Host "  picture: $([Windows.Storage.Streams.IRandomAccessStream].GetProperty('Size').GetValue($r)) bytes, $($r.ContentType)" }
      Write-Host "  app=$($s.SourceAppUserModelId) status=$($p.PlaybackStatus) type=$($p.PlaybackType) title='$($i.Title)' artist='$($i.Artist)' album='$($i.AlbumTitle)' picture=$([bool]$i.Thumbnail) at=$($l.Position) of=$($l.EndTime)"
    }
  } catch { Write-Host "could not ask: $_" }
}
function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  try { [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$pwd\shots\$name.png") } catch { Write-Host "no picture: $_" }
}
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$shell = New-Object -ComObject WScript.Shell
function Press($keys, $name) { $null = $shell.AppActivate((Get-Process cadence).Id); Start-Sleep -Milliseconds 400; [System.Windows.Forms.SendKeys]::SendWait($keys); Start-Sleep 2; if ($name) { Shot $name } }
Look 'before Terso'
Start-Process $exe.FullName -ArgumentList "`"$env:USERPROFILE\Music\low-tide.flac`""
Start-Sleep 20
Look 'a song open'; Shot 'open'
Start-Sleep 5
Look 'five seconds on'
Press '^a' 'select-all'
Press '^f' 'find'
Press '^p' 'print'
[System.Windows.Forms.Clipboard]::SetText("low $([char]0x062A)$([char]0x0631)$([char]0x0633)$([char]0x0648)")
Press '^k'
Add-Type -Name M -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,int x,int y,uint d,int e);'
function Mouse($x, $y, $down, $name) { [W.M]::SetCursorPos($x, $y) | Out-Null; Start-Sleep -Milliseconds 300; [W.M]::mouse_event($down, 0, 0, 0, 0); Start-Sleep -Milliseconds 60; [W.M]::mouse_event($down * 2, 0, 0, 0, 0); Start-Sleep 1; Shot $name }
Mouse 400 102 8 'menu'
Mouse 440 185 2 'pasted'
Press '{ESC}'
Mouse 640 560 8 'right-press-on-the-page'
Get-Process cadence, msedgewebview2 -ErrorAction SilentlyContinue | Group-Object Name | Format-Table Name, Count
Get-Service | Where-Object { $_.Name -match 'Media|cbdhsvc|WpnUser|BcastDVR|NPSMSvc' } | Format-Table Name, Status
Stop-Process -Name cadence -Force -ErrorAction SilentlyContinue
Start-Sleep 3
Look 'closed'
