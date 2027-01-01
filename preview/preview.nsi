Unicode true
ManifestDPIAware true
ManifestDPIAwareness PerMonitorV2
SetCompressor /SOLID lzma
!include MUI2.nsh
!include x64.nsh
!define PRODUCTNAME "Terso"
!define VERSION "0.12.0"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TersoPreview"
Name "${PRODUCTNAME}"
BrandingText "Copyright"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$TEMP\terso-preview"
!define MUI_ICON "${ROOT}\src-tauri\icons\icon.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "${ROOT}\src-tauri\installer\header.bmp"
!define WINDOW_ART "${ROOT}\src-tauri\installer"
!include "${ROOT}\src-tauri\installer\window.nsh"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW WindowShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WindowLeave
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section
  SetOutPath $INSTDIR
  Sleep 6000
  !ifdef FAIL
    Abort "no"
  !endif
  SetAutoClose true
SectionEnd
