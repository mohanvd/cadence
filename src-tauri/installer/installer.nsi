Target {{installer_target}}
Unicode {{unicode}}
ManifestDPIAware true
; Add in `dpiAwareness` `PerMonitorV2` to manifest for Windows 10 1607+ (note this should not affect lower versions since they should be able to ignore this and pick up `dpiAware` `true` set by `ManifestDPIAware true`)
; Currently undocumented on NSIS's website but is in the Docs folder of source tree, see
; https://github.com/kichik/nsis/blob/5fc0b87b819a9eec006df4967d08e522ddd651c9/Docs/src/attributes.but#L286-L300
; https://github.com/tauri-apps/tauri/pull/10106
ManifestDPIAwareness PerMonitorV2

!if "{{compression}}" == "none"
  SetCompress off
!else
  ; Set the compression algorithm. We default to LZMA.
  SetCompressor /SOLID "{{compression}}"
!endif

; Keep above !include to stay ahead of any plugin command
; see https://github.com/tauri-apps/tauri/pull/15422#discussion_r3289239624
{{#if signed_plugins_path}}
!addplugindir "{{signed_plugins_path}}"
{{else}}
{{#each additional_plugins_paths}}
!addplugindir "{{this}}"
{{/each}}
{{/if}}

!include MUI2.nsh
!include FileFunc.nsh
!include x64.nsh
!include WordFunc.nsh
!include "FileAssociation.nsh"
!include "Win\COM.nsh"
!include "Win\Propkey.nsh"
!include "Win\RestartManager.nsh"
!include "StrFunc.nsh"
${StrCase}
${StrLoc}

; The tauri directory, i.e. the one holding `tauri.conf.json`. Defined here
; rather than with the other defines below because the installer hooks are
; included on the next line and a hook can only use what is already defined,
; and pointing at a file kept next to the config is what a hook needs it for:
;   !define MUI_UNICON "${TAURIDIR}\nsis\uninstall.ico"
{{#if tauri_dir}}
!define TAURIDIR "{{tauri_dir}}"
{{/if}}

{{#if installer_hooks}}
!include "{{installer_hooks}}"
{{/if}}

; ---- Terso: file associations ----
;
; Replaces Tauri's APP_ASSOCIATE, which the Install section below used to call
; once per extension. That macro does two things that break "Open with":
;
; - It names the class after `fileAssociations[].name`, which this player set to
;   the bare words "Video" and "Audio". Any other program that uses the same
;   word overwrites the class, and every extension pointing at it then opens
;   in that program instead.
; - It overwrites the extension's default class every time it runs, including
;   on every update, and keeps one backup slot that the second run fills with
;   its own name.
;
; What is written instead is what Windows documents for a media player: a
; class of its own, listed under each extension's OpenWithProgids so it
; appears under "Open with" whatever the default is, an Applications entry,
; and Capabilities registered under RegisteredApplications so it appears in
; Settings > Default apps. The default class is only claimed when nothing
; else has it, or when what has it no longer exists. Since Windows 8 a program
; may not make itself the default anyway; the person does, from "Open with".
!macro CADENCE_ASSOCIATE EXT FILECLASS DESCRIPTION
  WriteRegStr SHCTX "Software\Classes\${FILECLASS}" "" `${DESCRIPTION}`
  WriteRegStr SHCTX "Software\Classes\${FILECLASS}" "FriendlyTypeName" `${DESCRIPTION}`
  WriteRegStr SHCTX "Software\Classes\${FILECLASS}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHCTX "Software\Classes\${FILECLASS}\shell" "" "open"
  WriteRegStr SHCTX "Software\Classes\${FILECLASS}\shell\open" "" "Open with ${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Classes\${FILECLASS}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""

  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${FILECLASS}" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities\FileAssociations" ".${EXT}" "${FILECLASS}"

  ReadRegStr $R0 SHCTX "Software\Classes\.${EXT}" ""
  ${If} $R0 == ""
    WriteRegStr SHCTX "Software\Classes\.${EXT}" "" "${FILECLASS}"
  ${ElseIf} $R0 != "${FILECLASS}"
    ; A default naming a class that is not there opens nothing at all.
    ClearErrors
    EnumRegKey $R1 SHCTX "Software\Classes\$R0" 0
    ${If} ${Errors}
      WriteRegStr SHCTX "Software\Classes\.${EXT}" "" "${FILECLASS}"
    ${EndIf}
  ${EndIf}

  ; Left by APP_ASSOCIATE in 0.8.3 and earlier.
  DeleteRegValue SHCTX "Software\Classes\.${EXT}" "Video_backup"
  DeleteRegValue SHCTX "Software\Classes\.${EXT}" "Audio_backup"
!macroend

!macro CADENCE_UNASSOCIATE EXT FILECLASS
  ; The default is cleared when it is this player's, and when it names a class that
  ; is not there any more, which after an upgrade from 0.8.3 is the old
  ; "Video" or "Audio" that CADENCE_REMOVE_OLD_CLASS has just taken away. A
  ; default naming nothing opens nothing; an empty one lets Windows ask.
  ReadRegStr $R0 SHCTX "Software\Classes\.${EXT}" ""
  ${If} $R0 == "${FILECLASS}"
    DeleteRegValue SHCTX "Software\Classes\.${EXT}" ""
  ${ElseIf} $R0 != ""
    ClearErrors
    EnumRegKey $R1 SHCTX "Software\Classes\$R0" 0
    ${If} ${Errors}
      DeleteRegValue SHCTX "Software\Classes\.${EXT}" ""
    ${EndIf}
  ${EndIf}
  DeleteRegValue SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${FILECLASS}"
  DeleteRegKey SHCTX "Software\Classes\${FILECLASS}"
!macroend

; A shortcut from when the player was Cadence, given the new name.
;
; Only one that opens this copy, so a shortcut somebody made to something else
; is left alone, and nothing is made where there was none. Renamed and not made
; again: it keeps its place on the desktop and any key assigned to it.
!macro RENAME_SHORTCUT FOLDER
  !insertmacro IsShortcutTarget "${FOLDER}\${KEPTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    ${If} ${FileExists} "${FOLDER}\${PRODUCTNAME}.lnk"
      Delete "${FOLDER}\${KEPTNAME}.lnk"
    ${Else}
      Rename "${FOLDER}\${KEPTNAME}.lnk" "${FOLDER}\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}
!macroend

; The class names 0.8.3 and earlier registered under, "Video" and "Audio".
;
; Kept rather than deleted when they are still this player's. Somebody who ticked
; "Always use this app" chose a class name, and Windows remembers the name: a
; class deleted from under that choice makes Windows forget it and ask again,
; which is the opposite of what this installer is for. So a class whose
; command is still this player's is repaired, with the path quoted, and one that
; another program has taken is left to that program, which is why the new
; classes have names of their own. The uninstaller removes them.
!macro CADENCE_REPAIR_OLD_CLASS FILECLASS
  ReadRegStr $R0 SHCTX "Software\Classes\${FILECLASS}\shell\open\command" ""
  ${If} $R0 == "$INSTDIR\${MAINBINARYNAME}.exe $\"%1$\""
  ${OrIf} $R0 == "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
    WriteRegStr SHCTX "Software\Classes\${FILECLASS}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
    WriteRegStr SHCTX "Software\Classes\${FILECLASS}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  ${EndIf}
!macroend

!macro CADENCE_REMOVE_OLD_CLASS FILECLASS
  ReadRegStr $R0 SHCTX "Software\Classes\${FILECLASS}\shell\open\command" ""
  ${If} $R0 == "$INSTDIR\${MAINBINARYNAME}.exe $\"%1$\""
  ${OrIf} $R0 == "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
    DeleteRegKey SHCTX "Software\Classes\${FILECLASS}"
  ${EndIf}
!macroend

!define MANUFACTURER "{{manufacturer}}"
!define PRODUCTNAME "{{product_name}}"
!define VERSION "{{version}}"
!define VERSIONWITHBUILD "{{version_with_build}}"
!define HOMEPAGE "{{homepage}}"
!define INSTALLMODE "{{install_mode}}"
!define LICENSE "{{license}}"
!define INSTALLERICON "{{installer_icon}}"
!define SIDEBARIMAGE "{{sidebar_image}}"
!define HEADERIMAGE "{{header_image}}"
!define UNINSTALLERICON "{{uninstaller_icon}}"
!define UNINSTALLERHEADERIMAGE "{{uninstaller_header_image}}"
!define MAINBINARYNAME "{{main_binary_name}}"
!define MAINBINARYSRCPATH "{{main_binary_path}}"
!define BUNDLEID "{{bundle_id}}"
!define COPYRIGHT "{{copyright}}"
!define OUTFILE "{{out_file}}"
!define ARCH "{{arch}}"
!define ALLOWDOWNGRADES "{{allow_downgrades}}"
!define DISPLAYLANGUAGESELECTOR "{{display_language_selector}}"
!define INSTALLWEBVIEW2MODE "{{install_webview2_mode}}"
!define WEBVIEW2INSTALLERARGS "{{webview2_installer_args}}"
!define WEBVIEW2BOOTSTRAPPERPATH "{{webview2_bootstrapper_path}}"
!define WEBVIEW2INSTALLERPATH "{{webview2_installer_path}}"
!define MINIMUMWEBVIEW2VERSION "{{minimum_webview2_version}}"
!define WINDOWSUNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall"

; ---- Terso: the name it is installed under ----
;
; The player was Cadence, by Auva, until 0.10.2, and is installed under those
; names on every machine that has it. The stock template builds the folder and
; the registry keys from the product's name and publisher, so a new name alone
; would put a second copy beside the first. These two never change. PRODUCTNAME
; and MANUFACTURER are what a person reads, and may.
!define KEPTNAME "Cadence"
!define KEPTPUBLISHER "Auva"
!define UNINSTKEY "${WINDOWSUNINSTKEY}\${KEPTNAME}"
!define MANUKEY "Software\${KEPTPUBLISHER}"
!define MANUPRODUCTKEY "${MANUKEY}\${KEPTNAME}"
!define UNINSTALLERSIGNCOMMAND "{{uninstaller_sign_cmd}}"
!define ESTIMATEDSIZE "{{estimated_size}}"
!define STARTMENUFOLDER "{{start_menu_folder}}"

# additional plugins
;
; Keep above the includes below, they use plugin commands
!addplugindir "${ADDITIONALPLUGINSPATH}"

; Command line arguments without the executable path
Var InstallerArgs

; Command line flags, set to 1 when the flag was passed to the installer
Var PassiveMode    ; /P
Var UpdateMode     ; /UPDATE
Var NoShortcutMode ; /NS

; Start menu folder picked in the start menu page,
; also used by the uninstaller to find the shortcut to delete
Var AppStartMenuFolder

; Uninstall registry key of a previous WiX installation,
; empty when we are not migrating away from WiX
Var WixUninstallKey

; Install directory of a previous installation, read from the registry
Var PreviousInstallDir

; Main binary name of a previous installation, read from the registry.
; We used to use the product name as main binary name,
; so this is not necessarily `${MAINBINARYNAME}.exe`
Var OldMainBinaryName

; Install directory passed with `/D=`, empty if there is none.
; Kept because `MULTIUSER_INIT` overwrites $INSTDIR when install mode is `both`
Var CmdLineInstallDir

; Version of a previous installation, empty if there is none
Var ExistingVersion

; How ${VERSION} compares to the version of a previous installation,
; 0 if equal, 1 if we are upgrading and -1 if we are downgrading
Var VersionCompareResult

; Macros and variables only, with no instructions and no dependency on installer
; state, so that they stay safe to include from anywhere in a template
!include "console.nsh"
!include "context.nsh"
!include "dpi.nsh"
!include "process.nsh"
!include "shell.nsh"

; Functions built on top of the macros above
!include "shortcuts.nsh"

Name "${PRODUCTNAME}"
BrandingText "${COPYRIGHT}"
OutFile "${OUTFILE}"

; We don't actually use this value as default install path,
; it's just for nsis to append the product name folder in the directory selector
; https://nsis.sourceforge.io/Reference/InstallDir
!define PLACEHOLDER_INSTALL_DIR "placeholder\${KEPTNAME}"
InstallDir "${PLACEHOLDER_INSTALL_DIR}"

VIProductVersion "${VERSIONWITHBUILD}"
VIAddVersionKey "ProductName" "${PRODUCTNAME}"
VIAddVersionKey "FileDescription" "${PRODUCTNAME}"
VIAddVersionKey "LegalCopyright" "${COPYRIGHT}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

; Uninstaller signing command
!if "${UNINSTALLERSIGNCOMMAND}" != ""
  !uninstfinalize '${UNINSTALLERSIGNCOMMAND}'
!endif

; Handle install mode, `perUser`, `perMachine` or `both`
!if "${INSTALLMODE}" == "perMachine"
  RequestExecutionLevel admin
!endif

!if "${INSTALLMODE}" == "currentUser"
  RequestExecutionLevel user
!endif

!if "${INSTALLMODE}" == "both"
  !define MULTIUSER_MUI
  !define MULTIUSER_INSTALLMODE_INSTDIR "${KEPTNAME}"
  !define MULTIUSER_INSTALLMODE_COMMANDLINE
  !if "${ARCH}" == "x64"
    !define MULTIUSER_USE_PROGRAMFILES64
  !else if "${ARCH}" == "arm64"
    !define MULTIUSER_USE_PROGRAMFILES64
  !endif
  !define MULTIUSER_INSTALLMODE_DEFAULT_REGISTRY_KEY "${UNINSTKEY}"
  !define MULTIUSER_INSTALLMODE_DEFAULT_REGISTRY_VALUENAME "CurrentUser"
  !define MULTIUSER_INSTALLMODEPAGE_SHOWUSERNAME
  !define MULTIUSER_INSTALLMODE_FUNCTION SetMultiUserInstallLocation
  !define MULTIUSER_EXECUTIONLEVEL Highest
  !include MultiUser.nsh
!endif

; Installer icon, unless an installer hook already defined one
!if "${INSTALLERICON}" != ""
  !ifndef MUI_ICON
    !define MUI_ICON "${INSTALLERICON}"
  !endif
!endif

; Installer sidebar image
!if "${SIDEBARIMAGE}" != ""
  !define MUI_WELCOMEFINISHPAGE_BITMAP "${SIDEBARIMAGE}"
!endif

; Enable header images for installer and uninstaller pages when either image is configured.
!if "${HEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE
!else if "${UNINSTALLERHEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE
!endif

; Installer header image
!if "${HEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE_BITMAP "${HEADERIMAGE}"
!endif

; Uninstaller header image
!if "${UNINSTALLERHEADERIMAGE}" != ""
  !define MUI_HEADERIMAGE_UNBITMAP "${UNINSTALLERHEADERIMAGE}"
!endif

; Uninstaller icon, unless an installer hook already defined one
!if "${UNINSTALLERICON}" != ""
  !ifndef MUI_UNICON
    !define MUI_UNICON "${UNINSTALLERICON}"
  !endif
!endif

; Define registry key to store installer language
!define MUI_LANGDLL_REGISTRY_ROOT "HKCU"
!define MUI_LANGDLL_REGISTRY_KEY "${MANUPRODUCTKEY}"
!define MUI_LANGDLL_REGISTRY_VALUENAME "Installer Language"

; Installer pages, must be ordered as they appear
; 1. Welcome Page
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_WELCOME

; 2. License Page (if defined)
!if "${LICENSE}" != ""
  !define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
  !insertmacro MUI_PAGE_LICENSE "${LICENSE}"
!endif

; 3. Install mode (if it is set to `both`)
!if "${INSTALLMODE}" == "both"
  !define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
  !insertmacro MULTIUSER_PAGE_INSTALLMODE
!endif

; 4. Custom page to ask user if he wants to reinstall/uninstall
;    only if a previous installation was detected
!include "pages\reinstall.nsh"
;
; ---- Terso ----
; With no page to choose on, the stock function takes the same version to mean
; "uninstall first". That would forget a default chosen under "Open with" and
; unpin the taskbar button, so the same version is installed over instead.
Function PageReinstallUnlessSame
  ReadRegStr $ExistingVersion SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${IfThen} $ExistingVersion == "${VERSION}" ${|} Abort ${|}
  Call PageReinstall
FunctionEnd
Page custom PageReinstallUnlessSame PageLeaveReinstall

; 5. Choose install directory page
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_DIRECTORY

; 6. Start menu shortcut page
!if "${STARTMENUFOLDER}" != ""
  !define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
  !define MUI_STARTMENUPAGE_DEFAULTFOLDER "${STARTMENUFOLDER}"
!else
  !define MUI_PAGE_CUSTOMFUNCTION_PRE Skip
!endif
!insertmacro MUI_PAGE_STARTMENU Application $AppStartMenuFolder

; 7. Installation page
;
; ---- Terso ----
; The only page anybody sees, so it is drawn as a window of its own and not as
; a page of a wizard.
!define WINDOW_ART "${TAURIDIR}\installer"
!include "${TAURIDIR}\installer\window.nsh"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW WindowShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE WindowLeave
!insertmacro MUI_PAGE_INSTFILES

; 8. Finish page
;
; Don't auto jump to finish page after installation page,
; because the installation page has useful info that can be used debug any issues with the installer.
!define MUI_FINISHPAGE_NOAUTOCLOSE
; Use show readme button in the finish page as a button create a desktop shortcut
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "$(createDesktop)"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION CreateOrUpdateDesktopShortcut
; Show run app after installation.
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION RunMainBinary
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
; Allow hooks to `!undef` or redefine the finish page defines above
!ifmacrodef NSIS_HOOK_PREFINISHPAGE
  !insertmacro NSIS_HOOK_PREFINISHPAGE
!endif
!insertmacro MUI_PAGE_FINISH

Function RunMainBinary
  nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
FunctionEnd

; Uninstaller Pages
; 1. Confirm uninstall page
!include "pages\uninstall-confirm.nsh"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW un.ConfirmShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE un.ConfirmLeave
!define MUI_PAGE_CUSTOMFUNCTION_PRE un.SkipIfPassive
!insertmacro MUI_UNPAGE_CONFIRM

; 2. Uninstalling Page
!insertmacro MUI_UNPAGE_INSTFILES

;Languages
; PageReinstall reads the misspelled `choowHowToInstall` as a fallback, and makensis warns
; about a language string that is read but never set, so default it to an empty string for
; every language. This runs before the language files are included, so a custom language
; file that only defines the old spelling overrides the default and the fallback shows its
; text. `0` as the language id means the language inserted right above.
; TODO: remove the `choowHowToInstall` fallback in a future major version
{{#each languages}}
!insertmacro MUI_LANGUAGE "{{this}}"
LangString choowHowToInstall 0 ""
{{/each}}
!insertmacro MUI_RESERVEFILE_LANGDLL
{{#each language_files}}
  !include "{{this}}"
{{/each}}

Function .onInit
  ${GetParameters} $InstallerArgs
  ${GetOptions} $InstallerArgs "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}

  ; ---- Terso: no wizard ----
  ;
  ; The stock template runs passive only when launched with /P, which is what
  ; the updater passes. Terso turns it on for every launch, so a double-click
  ; behaves the same way the update does: a progress window, and then the
  ; application. Nobody has ever made a better decision on the "choose install
  ; directory" page than the default it was offered.
  ;
  ; Every page in this template already guards itself with SkipIfPassive. It has
  ; to come after /P is read, because GetOptions empties the variable when the
  ; flag is missing. /P is still accepted and changes nothing.
  StrCpy $PassiveMode 1

  ${GetOptions} $InstallerArgs "/NS" $NoShortcutMode
  ${IfNot} ${Errors}
    StrCpy $NoShortcutMode 1
  ${EndIf}

  ${GetOptions} $InstallerArgs "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}

  !if "${DISPLAYLANGUAGESELECTOR}" == "true"
    !insertmacro MUI_LANGDLL_DISPLAY
  !endif

  !insertmacro SetContext

  ${If} $INSTDIR != "${PLACEHOLDER_INSTALL_DIR}"
    ; Remember the install dir passed with `/D=`,
    ; `MULTIUSER_INIT` overwrites $INSTDIR when install mode is `both`
    StrCpy $CmdLineInstallDir $INSTDIR
  ${Else}
    ; Set default install location
    !if "${INSTALLMODE}" == "perMachine"
      ${If} ${RunningX64}
        !if "${ARCH}" == "x64"
          StrCpy $INSTDIR "$PROGRAMFILES64\${KEPTNAME}"
        !else if "${ARCH}" == "arm64"
          StrCpy $INSTDIR "$PROGRAMFILES64\${KEPTNAME}"
        !else
          StrCpy $INSTDIR "$PROGRAMFILES32\${KEPTNAME}"
        !endif
      ${Else}
        StrCpy $INSTDIR "$PROGRAMFILES\${KEPTNAME}"
      ${EndIf}
    !else if "${INSTALLMODE}" == "currentUser"
      StrCpy $INSTDIR "$LOCALAPPDATA\${KEPTNAME}"
    !endif

    Call RestorePreviousInstallLocation
  ${EndIf}


  !if "${INSTALLMODE}" == "both"
    !insertmacro MULTIUSER_INIT
  !endif

  ; Abort downgrades if they are disabled, in the modes that skip the reinstall page choice:
  ; silent, passive and update
  !if "${ALLOWDOWNGRADES}" == "false"
  ${If} ${Silent}
  ${OrIf} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    ; Compare with the same installation the reinstall page would: a WiX one first
    Call FindWixInstall
    ${If} $WixSearchResult != ""
      ReadRegStr $ExistingVersion HKLM "$WixSearchResult" "DisplayVersion"
    ${Else}
      ReadRegStr $ExistingVersion SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${EndIf}
    nsis_tauri_utils::SemverCompare "${VERSION}" $ExistingVersion
    Pop $VersionCompareResult
    ; If downgrading
    ${If} $VersionCompareResult = -1
      ${If} ${Silent}
        !insertmacro WriteErrorToConsole "$(silentDowngrades)"
      ${Else}
        MessageBox MB_ICONSTOP "$(silentDowngrades)"
      ${EndIf}
      Abort
    ${EndIf}
  ${EndIf}
  !endif
FunctionEnd

; Sections run in the order they are declared,
; so this has to stay above `Section Install`
!include "webview2.nsh"

; Size of the installation in KB and the amount of files and directories
; it contains, only the size is used but `${GetSize}` needs all three
Var InstalledSize
Var InstalledFileCount
Var InstalledDirCount

Section Install
  SetOutPath $INSTDIR

  !ifmacrodef NSIS_HOOK_PREINSTALL
    !insertmacro NSIS_HOOK_PREINSTALL
  !endif

  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"

  ; Copy main executable
  File "${MAINBINARYSRCPATH}"

  ; Copy resources
  {{#each resources_dirs}}
    CreateDirectory "$INSTDIR\\{{this}}"
  {{/each}}
  {{#each resources}}
    File /a "/oname={{this.[1]}}" "{{no-escape @key}}"
  {{/each}}

  ; Copy external binaries
  {{#each binaries}}
    File /a "/oname={{this}}" "{{no-escape @key}}"
  {{/each}}

  ; Create file associations
  ;
  ; ---- Terso ----
  ; CADENCE_ASSOCIATE rather than APP_ASSOCIATE: see the macro for why. Runs on
  ; every update too, which is how a copy installed by 0.8.3 or earlier gains
  ; the new class names without being reinstalled.
  !insertmacro CADENCE_REPAIR_OLD_CLASS "Video"
  !insertmacro CADENCE_REPAIR_OLD_CLASS "Audio"
  {{#each file_associations as |association| ~}}
    {{#each association.ext as |ext| ~}}
       !insertmacro CADENCE_ASSOCIATE "{{ext}}" "{{or association.name ext}}" "{{association-description association.description ext}}"
    {{/each}}
  {{/each}}
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities" "ApplicationDescription" "A keyboard-first media player for Windows."
  WriteRegStr SHCTX "${MANUPRODUCTKEY}\Capabilities" "ApplicationIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHCTX "Software\RegisteredApplications" "${KEPTNAME}" "${MANUPRODUCTKEY}\Capabilities"
  ; Explorer keeps the name it last read from the executable, and would go on
  ; offering "Open with" Cadence.
  DeleteRegValue HKCU "Software\Classes\Local Settings\Software\Microsoft\Windows\Shell\MuiCache" "$INSTDIR\${MAINBINARYNAME}.exe.FriendlyAppName"
  ; SHCNE_ASSOCCHANGED, so Explorer reads the above now rather than at the next
  ; sign-in.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

  ; Register deep links
  {{#each deep_link_protocols as |protocol| ~}}
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}" "URL Protocol" ""
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}" "" "URL:${BUNDLEID} protocol"
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}\DefaultIcon" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
    WriteRegStr SHCTX "Software\Classes\\{{protocol}}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  {{/each}}

  ; Create uninstaller
  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; Save $INSTDIR in registry for future installations
  WriteRegStr SHCTX "${MANUPRODUCTKEY}" "" $INSTDIR

  !if "${INSTALLMODE}" == "both"
    ; Save install mode to be selected by default for the next installation such as updating
    ; or when uninstalling
    WriteRegStr SHCTX "${UNINSTKEY}" $MultiUser.InstallMode 1
  !endif

  ; ---- Terso ----
  ; Whoever deleted a shortcut does not want it back, so none is made when this
  ; replaces a copy already here. Asked before the entry below is written, which
  ; would make it true of every install.
  ReadRegStr $0 SHCTX "${UNINSTKEY}" "DisplayName"
  ${If} $0 != ""
    StrCpy $NoShortcutMode 1
  ${EndIf}

  ; Remove old main binary if it doesn't match new main binary name
  ReadRegStr $OldMainBinaryName SHCTX "${UNINSTKEY}" "MainBinaryName"
  ${If} $OldMainBinaryName != ""
  ${AndIf} $OldMainBinaryName != "${MAINBINARYNAME}.exe"
    Delete "$INSTDIR\$OldMainBinaryName"
  ${EndIf}

  ; Save current MAINBINARYNAME for future updates
  WriteRegStr SHCTX "${UNINSTKEY}" "MainBinaryName" "${MAINBINARYNAME}.exe"

  ; Registry information for add/remove programs
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${PRODUCTNAME}"
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr SHCTX "${UNINSTKEY}" "Publisher" "${MANUFACTURER}"
  WriteRegStr SHCTX "${UNINSTKEY}" "InstallLocation" "$\"$INSTDIR$\""
  WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\uninstall.exe$\""
  WriteRegDWORD SHCTX "${UNINSTKEY}" "NoModify" "1"
  WriteRegDWORD SHCTX "${UNINSTKEY}" "NoRepair" "1"

  ${GetSize} "$INSTDIR" "/M=uninstall.exe /S=0K /G=0" $InstalledSize $InstalledFileCount $InstalledDirCount
  IntOp $InstalledSize $InstalledSize + ${ESTIMATEDSIZE}
  IntFmt $InstalledSize "0x%08X" $InstalledSize
  WriteRegDWORD SHCTX "${UNINSTKEY}" "EstimatedSize" "$InstalledSize"

  !if "${HOMEPAGE}" != ""
    WriteRegStr SHCTX "${UNINSTKEY}" "URLInfoAbout" "${HOMEPAGE}"
    WriteRegStr SHCTX "${UNINSTKEY}" "URLUpdateInfo" "${HOMEPAGE}"
    WriteRegStr SHCTX "${UNINSTKEY}" "HelpLink" "${HOMEPAGE}"
  !endif

  !insertmacro RENAME_SHORTCUT "$SMPROGRAMS"
  !insertmacro RENAME_SHORTCUT "$DESKTOP"

  ; Create start menu shortcut
  !insertmacro MUI_STARTMENU_WRITE_BEGIN Application
    Call CreateOrUpdateStartMenuShortcut
  !insertmacro MUI_STARTMENU_WRITE_END

  ; Create desktop shortcut for silent and passive installers
  ; because finish page will be skipped
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    Call CreateOrUpdateDesktopShortcut
  ${EndIf}

  !ifmacrodef NSIS_HOOK_POSTINSTALL
    !insertmacro NSIS_HOOK_POSTINSTALL
  !endif

  ; Auto close this page for passive mode
  ${If} $PassiveMode = 1
    SetAutoClose true
  ${EndIf}
SectionEnd

; Arguments passed with the `/ARGS` flag,
; forwarded to the app when it is started by the installer
Var LaunchArgs

Function .onInstSuccess
  ; Check for `/R` flag only in silent and passive installers because
  ; GUI installer has a toggle for the user to (re)start the app
  ${If} $PassiveMode = 1
  ${OrIf} ${Silent}
    ${GetParameters} $InstallerArgs
    ${GetOptions} $InstallerArgs "/R" $LaunchArgs
    ${IfNot} ${Errors}
      ${GetOptions} $InstallerArgs "/ARGS" $LaunchArgs
      nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" "$LaunchArgs"
      Return
    ${EndIf}

    ; ---- Terso ----
    ;
    ; With the wizard gone there is no finish page left to offer a "run now"
    ; tick, so an install that ends in silence leaves the user looking at a
    ; closed window wondering whether anything happened. Start it.
    ;
    ; Not during an update: the updater decides for itself whether to relaunch,
    ; and says so with /R, which returned above. Starting a second copy here
    ; would race the one it is about to start.
    ${If} $UpdateMode <> 1
    ${AndIfNot} ${Silent}
      nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
    ${EndIf}
  ${EndIf}
FunctionEnd

Function un.onInit
  !insertmacro SetContext

  !if "${INSTALLMODE}" == "both"
    !insertmacro MULTIUSER_UNINIT
  !endif

  !insertmacro MUI_UNGETLANGUAGE

  ${un.GetParameters} $InstallerArgs
  ${GetOptions} $InstallerArgs "/P" $PassiveMode
  ${IfNot} ${Errors}
    StrCpy $PassiveMode 1
  ${EndIf}

  ${GetOptions} $InstallerArgs "/UPDATE" $UpdateMode
  ${IfNot} ${Errors}
    StrCpy $UpdateMode 1
  ${EndIf}

  ; Delete app data without user interaction (e.g. in silent or passive mode),
  ; also pre-checks the `Delete app data` check box in interactive mode
  ${GetOptions} $InstallerArgs "/DELETEAPPDATA" $DeleteAppDataCheckboxState
  ${IfNot} ${Errors}
    StrCpy $DeleteAppDataCheckboxState 1
  ${EndIf}
FunctionEnd

{{#if deep_link_protocols}}
; Command a deep link protocol is registered to open,
; used to check whether the protocol belongs to this app
Var DeepLinkCommand
{{/if}}

Section Uninstall

  !ifmacrodef NSIS_HOOK_PREUNINSTALL
    !insertmacro NSIS_HOOK_PREUNINSTALL
  !endif

  !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"

  ; Delete the app directory and its content from disk
  ; Copy main executable
  Delete "$INSTDIR\${MAINBINARYNAME}.exe"

  ; Delete resources
  {{#each resources}}
    Delete "$INSTDIR\\{{this.[1]}}"
  {{/each}}

  ; Delete external binaries
  {{#each binaries}}
    Delete "$INSTDIR\\{{this}}"
  {{/each}}

  ; Delete app associations
  ;
  ; ---- Terso ----
  ; The old classes first, so that CADENCE_UNASSOCIATE finds the extensions
  ; that pointed at them pointing at nothing, and clears them.
  !insertmacro CADENCE_REMOVE_OLD_CLASS "Video"
  !insertmacro CADENCE_REMOVE_OLD_CLASS "Audio"
  {{#each file_associations as |association| ~}}
    {{#each association.ext as |ext| ~}}
      !insertmacro CADENCE_UNASSOCIATE "{{ext}}" "{{or association.name ext}}"
    {{/each}}
  {{/each}}
  DeleteRegKey SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegKey SHCTX "${MANUPRODUCTKEY}\Capabilities"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "${KEPTNAME}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

  ; Delete deep links
  {{#each deep_link_protocols as |protocol| ~}}
    ReadRegStr $DeepLinkCommand SHCTX "Software\Classes\\{{protocol}}\shell\open\command" ""
    ${If} $DeepLinkCommand == "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
      DeleteRegKey SHCTX "Software\Classes\\{{protocol}}"
    ${EndIf}
  {{/each}}


  ; Delete uninstaller
  Delete "$INSTDIR\uninstall.exe"

  {{#each resources_ancestors}}
  RMDir /REBOOTOK "$INSTDIR\\{{this}}"
  {{/each}}
  RMDir "$INSTDIR"

  ; Remove shortcuts if not updating
  ${If} $UpdateMode <> 1
    !insertmacro DeleteAppUserModelId

    ; Remove start menu shortcut
    !insertmacro MUI_STARTMENU_GETFOLDER Application $AppStartMenuFolder
    !insertmacro IsShortcutTarget "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutTargetMatches
    ${If} $ShortcutTargetMatches = 1
      !insertmacro UnpinShortcut "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
      Delete "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
      RMDir "$SMPROGRAMS\$AppStartMenuFolder"
    ${EndIf}
    !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutTargetMatches
    ${If} $ShortcutTargetMatches = 1
      !insertmacro UnpinShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    ${EndIf}

    ; Remove desktop shortcuts
    !insertmacro IsShortcutTarget "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutTargetMatches
    ${If} $ShortcutTargetMatches = 1
      !insertmacro UnpinShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
      Delete "$DESKTOP\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}

  ; Remove registry information for add/remove programs
  !if "${INSTALLMODE}" == "both"
    DeleteRegKey SHCTX "${UNINSTKEY}"
  !else if "${INSTALLMODE}" == "perMachine"
    DeleteRegKey HKLM "${UNINSTKEY}"
  !else
    DeleteRegKey HKCU "${UNINSTKEY}"
  !endif

  ; Removes the Autostart entry for ${PRODUCTNAME} from the HKCU Run key if it exists.
  ; This ensures the program does not launch automatically after uninstallation if it exists.
  ; If it doesn't exist, it does nothing.
  ; We do this when not updating (to preserve the registry value on updates)
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${KEPTNAME}"
  ${EndIf}

  ; ---- Terso ----
  ; Where it was installed. There is one folder it is ever installed in, so
  ; there is nothing here worth keeping for the next time.
  ${If} $UpdateMode <> 1
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty SHCTX "${MANUKEY}"
  ${EndIf}

  ; Delete app data if the checkbox is selected
  ; and if not updating
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    ; Clear the install location $INSTDIR from registry
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty SHCTX "${MANUKEY}"

    ; Clear the install language from registry
    DeleteRegValue HKCU "${MANUPRODUCTKEY}" "Installer Language"
    DeleteRegKey /ifempty HKCU "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty HKCU "${MANUKEY}"

    SetShellVarContext current
    RmDir /r "$APPDATA\${BUNDLEID}"
    RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
  ${EndIf}

  !ifmacrodef NSIS_HOOK_POSTUNINSTALL
    !insertmacro NSIS_HOOK_POSTUNINSTALL
  !endif

  ; Auto close if passive mode or updating
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    SetAutoClose true
  ${EndIf}
SectionEnd

!if "${INSTALLMODE}" == "both"
Function SetMultiUserInstallLocation
  ; MultiUser defaults to the installer's Program Files folder. Use the app's
  ; architecture when a native x64 installer contains a 32-bit application.
  !if "${ARCH}" == "x86"
    ${If} $MultiUser.InstallMode == "AllUsers"
      StrCpy $INSTDIR "$PROGRAMFILES32\${KEPTNAME}"
    ${EndIf}
  !endif

  Call RestorePreviousInstallLocation
FunctionEnd
!endif

Function RestorePreviousInstallLocation
  ; Install dir passed with `/D=` takes precedence
  ${If} $CmdLineInstallDir != ""
    StrCpy $INSTDIR $CmdLineInstallDir
    Return
  ${EndIf}

  Call GetPreviousInstallLocation
  StrCmp $PreviousInstallDir "" +2 0
    StrCpy $INSTDIR $PreviousInstallDir
FunctionEnd

Function GetPreviousInstallLocation
  ; The registered uninstaller path does not depend on the publisher, which may
  ; have changed since the previous installation. Strip its surrounding quotes.
  ReadRegStr $PreviousInstallDir SHCTX "${UNINSTKEY}" "UninstallString"
  StrCpy $PreviousInstallDir $PreviousInstallDir -1 1
  ${GetParent} $PreviousInstallDir $PreviousInstallDir
FunctionEnd

Function Skip
  Abort
FunctionEnd

Function SkipIfPassive
  ${IfThen} $PassiveMode = 1  ${|} Abort ${|}
FunctionEnd
Function un.SkipIfPassive
  ${IfThen} $PassiveMode = 1  ${|} Abort ${|}
FunctionEnd
