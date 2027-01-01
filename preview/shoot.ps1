Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public class W { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }
'@
[W]::SetProcessDPIAware() | Out-Null
New-Item shots -ItemType Directory -Force | Out-Null
function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0, 0, 0, 0, $i.Size); $g.Dispose()
  $i.Save("$PWD\shots\$name.png"); $i.Dispose()
}
(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 2
foreach ($v in $args) {
  $p = Start-Process "$PWD\$v.exe" -PassThru
  for ($n = 0; $n -lt 16; $n++) { Shot ("$v-{0:00}" -f $n); Start-Sleep -Milliseconds 90 }
  Start-Sleep 3; Shot "$v-run"; Start-Sleep 5; Shot "$v-end"
  if ($v -eq 'fail') {
    (New-Object -ComObject WScript.Shell).AppActivate($p.Id) | Out-Null; Start-Sleep 1
    [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 2
  }
  Write-Host $v exited $p.HasExited $p.ExitCode
  if (-not $p.HasExited) { $p.Kill() }
  Get-Process | Where-Object { $_.Path -like "*$v*" } | Stop-Process -Force -ErrorAction SilentlyContinue
}
