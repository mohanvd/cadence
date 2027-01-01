<#
  Install, upgrade and uninstall Terso, and check what each step leaves in
  the registry.

      ./scripts/test-installer.ps1 -New <installer.exe> [-Old <installer.exe>]

  `-Old` is a released installer to upgrade from; without it the test starts
  from a clean machine. Run it somewhere disposable, as CI does: it installs
  for the current user and writes under HKCU\Software\Classes.

  What it proves is the part of the installer nothing else exercises: that
  Terso registers its own classes and an "Open with" entry, that it repairs
  the classes 0.8.3 left behind instead of deleting them, that it never takes
  a file type another program owns, and that uninstalling leaves nothing that
  points at a program which is no longer there.

  The player was called Cadence up to 0.10.2. The folder, the registry keys and
  the class names still are, and upgrading has to leave one program that calls
  itself Terso, not two.
#>
param(
  [Parameter(Mandatory)] [string] $New,
  [string] $Old
)

$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'Cadence'
$exe = Join-Path $dir 'cadence.exe'
$classes = 'HKCU:\Software\Classes'
$quoted = "`"$exe`" `"%1`""
$uninstall = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = [Environment]::GetFolderPath('Programs')
$failures = 0

# This removes whatever copy is installed for this account.
if ((Test-Path $dir) -and -not $env:CI) {
  throw "Cadence or Terso is installed in $dir, and this test would remove it. Run it on a machine without one."
}

function Value($path, $name = '(default)') {
  $item = Get-ItemProperty -LiteralPath $path -ErrorAction SilentlyContinue
  if ($null -eq $item) { return $null }
  return $item.$name
}

# Everything in Installed apps that belongs to the player, under any key.
function Entries {
  @(Get-ChildItem $uninstall -ErrorAction SilentlyContinue | Get-ItemProperty |
    Where-Object { $_.DisplayName -match '^(Terso|Cadence)' -or $_.InstallLocation -like "*$dir*" })
}

function Target($shortcut) {
  if (-not (Test-Path $shortcut)) { return $null }
  return (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath
}

<# What a double-click would run, asked of Windows rather than read from the
   registry: it is Windows that has to agree. #>
Add-Type -Namespace Win32 -Name Assoc -MemberDefinition @'
[DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
public static extern int AssocQueryString(int flags, int what, string assoc, string extra, System.Text.StringBuilder text, ref int length);
[DllImport("shell32.dll")]
public static extern void SHChangeNotify(int what, int flags, System.IntPtr a, System.IntPtr b);
'@
function Asks($what, $assoc) {
  # Windows remembers its answers until it is told that the associations changed.
  [Win32.Assoc]::SHChangeNotify(0x08000000, 0x1000, [IntPtr]::Zero, [IntPtr]::Zero)
  $length = 1024
  $text = New-Object System.Text.StringBuilder $length
  # PowerShell hands $null to a string as '', which asks about a verb called ''.
  if ([Win32.Assoc]::AssocQueryString(0, $what, $assoc, [NullString]::Value, $text, [ref] $length) -ne 0) { return $null }
  return $text.ToString()
}
$EXECUTABLE = 2
$FRIENDLYAPPNAME = 4

function Check($what, $ok) {
  if ($ok) { Write-Host "  ok    $what" }
  else { Write-Host "  FAIL  $what"; $script:failures++ }
}

function Same($what, $is, $wanted) {
  Check $(if ($is -eq $wanted) { $what } else { "$what (it is '$is')" }) ($is -eq $wanted)
}

function Run($file, [string[]] $arguments) {
  $process = Start-Process -FilePath $file -ArgumentList $arguments -Wait -PassThru
  if ($process.ExitCode -ne 0) { throw "$file $arguments exited with $($process.ExitCode)" }
}

<# Opens the library and starts a player in it, which asks Windows for everything it
   links to. In a process of its own: one that has a DLL open keeps the
   uninstaller from deleting it. #>
function Starts($library) {
  $source = @'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -Namespace Win32 -Name Library -MemberDefinition @"
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
public static extern System.IntPtr LoadLibrary(string path);
[DllImport("libmpv-2.dll")] public static extern System.IntPtr mpv_create();
[DllImport("libmpv-2.dll")] public static extern int mpv_initialize(System.IntPtr player);
[DllImport("libmpv-2.dll")] public static extern void mpv_terminate_destroy(System.IntPtr player);
"@
if ([Win32.Library]::LoadLibrary($env:LIBRARY) -eq [IntPtr]::Zero) { exit 2 }
$player = [Win32.Library]::mpv_create()
if ($player -eq [IntPtr]::Zero) { exit 3 }
if ([Win32.Library]::mpv_initialize($player) -ne 0) { exit 4 }
[Win32.Library]::mpv_terminate_destroy($player)
'@
  $env:LIBRARY = $library
  powershell -NoProfile -EncodedCommand ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($source))) | Out-Null
  if ($LASTEXITCODE -ne 0) { Write-Host "  ..    starting it ended with $LASTEXITCODE" }
  return $LASTEXITCODE -eq 0
}

if ($Old) {
  Write-Host "`nInstalling the old release"
  Run $Old @('/S')
  $before = (Value "$uninstall\Cadence" 'InstallLocation')
  Check 'the old release is installed' (Test-Path $exe)

  # Saved work, in the folder the identifier names. Nothing may touch it.
  $data = Join-Path $env:APPDATA 'dev.auva.cadence'
  New-Item $data -ItemType Directory -Force | Out-Null
  Set-Content (Join-Path $data 'kept.txt') 'kept'

  # One shortcut to rename, one that is not ours, and none on the Start menu.
  $shell = New-Object -ComObject WScript.Shell
  # Called what the old release is called, which is Terso from 0.11.0 on.
  $called = if (Test-Path "$startMenu\Cadence.lnk") { 'Cadence' } else { 'Terso' }
  if (-not (Test-Path "$desktop\$called.lnk")) {
    $made = $shell.CreateShortcut("$desktop\$called.lnk"); $made.TargetPath = $exe; $made.Save()
  }
  Check "the old release, $called, left a Start menu shortcut" (Test-Path "$startMenu\$called.lnk")

  <# The bare classes are what 0.8.3 and earlier left behind, and the latest
     release no longer registers them, so upgrading from it alone would skip
     the repair this test is for. Machines that went through 0.8.3 still have
     them, though, so they are planted as 0.8.3 left them: the path unquoted,
     and the extension pointing at the class. #>
  if ((Value "$classes\Video\shell\open\command") -like "*cadence.exe*") {
    Write-Host '  ..    the old release left the bare classes itself'
  } else {
    Write-Host '  ..    the old release has no bare classes; planting what 0.8.3 left'
    foreach ($pair in @(@('Video', '.mkv'), @('Audio', '.mp3'))) {
      $class, $ext = $pair
      New-Item "$classes\$class\shell\open\command" -Force | Out-Null
      Set-ItemProperty "$classes\$class\shell\open\command" '(default)' "$exe `"%1`""
      if (-not (Test-Path "$classes\$ext")) { New-Item "$classes\$ext" -Force | Out-Null }
      Set-ItemProperty "$classes\$ext" '(default)' $class
    }
  }
  Check 'the bare Video class is there to be upgraded' ((Value "$classes\Video\shell\open\command") -like "*cadence.exe*")

  <# What a double-click runs before the upgrade. It need not be the player:
     Windows has the last word on a default, and an upgrade must not move it. #>
  $opened = @{}
  foreach ($ext in '.mkv', '.mp3') {
    $opened[$ext] = Asks $EXECUTABLE $ext
    Write-Host "  ..    before the upgrade $ext opens '$($opened[$ext])'"
  }
}

# Two file types that belong to somebody else, claimed after the player was
# installed, the way Canva claimed .mp4 and .mkv on the machine that found
# this. Planted after the old release because that release took every type it
# registered, whoever had it. One class has a command under
# it; the other is a bare key with no subkeys at all, which is the case where
# "does this class exist" has to be answered without a subkey to find.
New-Item "$classes\Other.Webm\shell\open\command" -Force | Out-Null
if (-not (Test-Path "$classes\.webm")) { New-Item "$classes\.webm" -Force | Out-Null }
Set-ItemProperty "$classes\.webm" '(default)' 'Other.Webm'
New-Item "$classes\Bare.Ogv" -Force | Out-Null
Set-ItemProperty "$classes\Bare.Ogv" '(default)' 'A class with no subkeys'
if (-not (Test-Path "$classes\.ogv")) { New-Item "$classes\.ogv" -Force | Out-Null }
Set-ItemProperty "$classes\.ogv" '(default)' 'Bare.Ogv'

Write-Host "`nInstalling this build$(if ($Old) { ' over it, as the updater does' })"
# The updater passes /P /R /UPDATE; /R restarts the app afterwards, which a
# test has no use for.
Run $New @('/P', '/UPDATE')

Check 'there is one entry in Installed apps' ((Entries).Count -eq 1)
Check 'and it says Terso' ((Entries)[0].DisplayName -eq 'Terso')
Check 'by Mohanad Tarek' ((Entries)[0].Publisher -eq 'Mohanad Tarek')
Check 'nothing is installed in a folder called Terso' (-not (Test-Path (Join-Path $env:LOCALAPPDATA 'Terso')))
Check 'FFmpeg is where the program looks for it' ((Test-Path "$dir\ffmpeg\ffmpeg.exe") -and (Test-Path "$dir\ffmpeg\ffprobe.exe"))
Check 'libmpv is where the program looks for it' (Test-Path "$dir\libmpv\libmpv-2.dll")
foreach ($text in 'libmpv-NOTICE.txt', 'LGPL-3.0.txt', 'GPL-3.0.txt', 'LGPL-2.1.txt') {
  Check "libmpv's $text is beside it" (Test-Path "$dir\libmpv\$text")
}
$fetched = Join-Path $PSScriptRoot '..\src-tauri\libmpv\libmpv-2.dll'
Check 'and it is the one that was pinned, byte for byte' ((Get-FileHash "$dir\libmpv\libmpv-2.dll").Hash -eq (Get-FileHash $fetched).Hash)
Check 'libmpv loads and starts' (Starts "$dir\libmpv\libmpv-2.dll")
Check 'the program says it is Terso' ((Get-Item $exe).VersionInfo.FileDescription -eq 'Terso')
Same '"Open with" says Terso' (Asks $FRIENDLYAPPNAME 'Cadence.Video') 'Terso'
Check 'Default apps says Terso' ((Value 'HKCU:\Software\Auva\Cadence\Capabilities' 'ApplicationName') -eq 'Terso')
Check 'Cadence.Video opens Terso, with its path quoted' ((Value "$classes\Cadence.Video\shell\open\command") -eq $quoted)
Check 'Cadence.Audio opens Terso, with its path quoted' ((Value "$classes\Cadence.Audio\shell\open\command") -eq $quoted)
Check '.mkv lists Cadence.Video under Open with' ($null -ne (Value "$classes\.mkv\OpenWithProgids" 'Cadence.Video'))
Check '.mp3 lists Cadence.Audio under Open with' ($null -ne (Value "$classes\.mp3\OpenWithProgids" 'Cadence.Audio'))
Check '.webm lists Cadence.Video under Open with' ($null -ne (Value "$classes\.webm\OpenWithProgids" 'Cadence.Video'))
Check 'Applications\cadence.exe opens Terso' ((Value "$classes\Applications\cadence.exe\shell\open\command") -eq $quoted)
Check 'Applications\cadence.exe lists .mkv' ($null -ne (Value "$classes\Applications\cadence.exe\SupportedTypes" '.mkv'))
Check 'Terso is in RegisteredApplications' ((Value 'HKCU:\Software\RegisteredApplications' 'Cadence') -eq 'Software\Auva\Cadence\Capabilities')
Check 'Capabilities maps .mkv to Cadence.Video' ((Value 'HKCU:\Software\Auva\Cadence\Capabilities\FileAssociations' '.mkv') -eq 'Cadence.Video')
Check '.webm still belongs to the program that had it' ((Value "$classes\.webm") -eq 'Other.Webm')
Check '.ogv still belongs to the program that had it' ((Value "$classes\.ogv") -eq 'Bare.Ogv')
Check 'no Video_backup value left on .mkv' ($null -eq (Value "$classes\.mkv" 'Video_backup'))

if ($Old) {
  Check 'the old Video class is kept, so a default chosen against it survives' (Test-Path "$classes\Video")
  Check 'the old Video class now has its path quoted' ((Value "$classes\Video\shell\open\command") -eq $quoted)
  Check '.mkv still opens through a class that exists' (Test-Path ("$classes\" + (Value "$classes\.mkv")))
  Check 'it is in the folder it was in' ((Value "$uninstall\Cadence" 'InstallLocation') -eq $before)
  Check 'the desktop shortcut is called Terso, and opens it' ((Target "$desktop\Terso.lnk") -eq $exe)
  Check 'the Start menu shortcut is called Terso, and opens it' ((Target "$startMenu\Terso.lnk") -eq $exe)
  Check 'no Cadence shortcut is left' (-not (Test-Path "$desktop\Cadence.lnk") -and -not (Test-Path "$startMenu\Cadence.lnk"))
  foreach ($ext in '.mkv', '.mp3') {
    Check "something opens $ext" ([bool] $opened[$ext])
    Same "$ext still opens what it opened" (Asks $EXECUTABLE $ext) $opened[$ext]
  }
  # And somebody whose default is one of the player's classes gets the player.
  foreach ($class in 'Video', 'Audio', 'Cadence.Video', 'Cadence.Audio') {
    Same "a file of class $class opens in Terso" (Asks $EXECUTABLE $class) $exe
  }
  Check 'saved work is untouched' ((Get-Content (Join-Path $data 'kept.txt')) -eq 'kept')

  Write-Host "`nInstalling again where the shortcuts were deleted, and one is not ours"
  Remove-Item "$desktop\Terso.lnk", "$startMenu\Terso.lnk"
  $other = $shell.CreateShortcut("$desktop\Cadence.lnk"); $other.TargetPath = "$env:WINDIR\notepad.exe"; $other.Save()
  Run $New @('/P', '/UPDATE')
  Check 'an update makes no shortcut' (-not (Test-Path "$desktop\Terso.lnk") -and -not (Test-Path "$startMenu\Terso.lnk"))
  Run $New @('/S')
  Check 'nor does running the installer by hand' (-not (Test-Path "$desktop\Terso.lnk") -and -not (Test-Path "$startMenu\Terso.lnk"))

  # No flags at all, which is a double-click. A wizard would wait for an answer.
  $process = Start-Process -FilePath $New -PassThru
  # A picture of the window, kept with the installer for somebody to look at.
  Start-Sleep 2
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $picture = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
  [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen(0, 0, 0, 0, $picture.Size)
  $picture.Save((Join-Path $PWD 'installer-window.png'))
  $finished = $process.WaitForExit(180000)
  Check 'a double-click installs without asking anything' $finished
  if (-not $finished) { $process.Kill() }
  for ($waited = 0; $waited -lt 30 -and -not (Get-Process cadence -ErrorAction SilentlyContinue); $waited++) { Start-Sleep 1 }
  Check 'and opens the player' ($null -ne (Get-Process cadence -ErrorAction SilentlyContinue))
  Get-Process cadence -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Sleep 2
  Check 'and makes no shortcut either' (-not (Test-Path "$desktop\Terso.lnk") -and -not (Test-Path "$startMenu\Terso.lnk"))
  Check "somebody else's Cadence shortcut is left alone" ((Target "$desktop\Cadence.lnk") -like '*notepad.exe')
  Remove-Item "$desktop\Cadence.lnk"

  # Back, so that the uninstaller has some to remove.
  foreach ($folder in $desktop, $startMenu) {
    $made = $shell.CreateShortcut("$folder\Terso.lnk"); $made.TargetPath = $exe; $made.Save()
  }
} else {
  Check '.mkv defaults to Cadence.Video on a clean machine' ((Value "$classes\.mkv") -eq 'Cadence.Video')
}

Write-Host "`nUninstalling"
# It copies itself somewhere temporary, so that it can delete its own file, and
# returns before that copy has finished. The folder is the last thing to go.
Run (Join-Path $dir 'uninstall.exe') @('/S')
for ($waited = 0; $waited -lt 60 -and ((Test-Path $dir) -or (Entries).Count -gt 0); $waited++) { Start-Sleep 1 }
Start-Sleep 2

Check 'its folder is gone, libmpv with it' (-not (Test-Path $dir))
Check 'it is out of Installed apps' ((Entries).Count -eq 0)
Check 'its registry key is gone' (-not (Test-Path 'HKCU:\Software\Auva\Cadence'))
Check 'its shortcuts are gone' (-not (Test-Path "$desktop\Terso.lnk") -and -not (Test-Path "$startMenu\Terso.lnk"))
if ($Old) { Check 'saved work is kept, as the uninstaller says' (Test-Path (Join-Path $data 'kept.txt')) }
Check 'Cadence.Video is gone' (-not (Test-Path "$classes\Cadence.Video"))
Check 'Cadence.Audio is gone' (-not (Test-Path "$classes\Cadence.Audio"))
Check 'the old Video class is gone' (-not (Test-Path "$classes\Video"))
Check 'the old Audio class is gone' (-not (Test-Path "$classes\Audio"))
Check 'Applications\cadence.exe is gone' (-not (Test-Path "$classes\Applications\cadence.exe"))
Check 'Terso is out of RegisteredApplications' ($null -eq (Value 'HKCU:\Software\RegisteredApplications' 'Cadence'))
Check '.mkv no longer lists Cadence.Video' ($null -eq (Value "$classes\.mkv\OpenWithProgids" 'Cadence.Video'))
$mkv = Value "$classes\.mkv"
Check ".mkv does not point at a class that is gone (it is '$mkv')" ([string]::IsNullOrEmpty($mkv) -or (Test-Path "$classes\$mkv"))
$mp3 = Value "$classes\.mp3"
Check ".mp3 does not point at a class that is gone (it is '$mp3')" ([string]::IsNullOrEmpty($mp3) -or (Test-Path "$classes\$mp3"))
Check '.webm still belongs to the program that had it' ((Value "$classes\.webm") -eq 'Other.Webm')
Check '.ogv still belongs to the program that had it' ((Value "$classes\.ogv") -eq 'Bare.Ogv')

Write-Host ''
if ($failures -gt 0) { throw "$failures check(s) failed" }
Write-Host 'Every check passed.'
