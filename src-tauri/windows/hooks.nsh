; What the installer of Tauri does besides its own steps. See docs/systems/installer.md#the-old-name.

; The app was called Dinamic Island until 2026-12-29. For Windows that is another app, so it is removed here first: two
; islands would lie on top of each other. Its own uninstaller does it, silently: that closes the island and leaves the
; settings, the notes and the sign-ins, which the new app copies at its first start (src/old_name.rs).
!ifndef OLD_NAME
  !define OLD_NAME "Dinamic Island"
!endif
!define OLD_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLD_NAME}"

!macro NSIS_HOOK_PREINSTALL
  Push $R0
  Push $R1
  ReadRegStr $R0 HKCU "${OLD_KEY}" "InstallLocation"
  ; It is written in quotes.
  StrCpy $R1 $R0 1
  ${If} $R1 == '"'
    StrCpy $R0 $R0 -1 1
  ${EndIf}
  ${If} $R0 != ""
  ${AndIf} ${FileExists} "$R0\uninstall.exe"
    ; `_?=` has it run in its own folder instead of in a copy, so that it can be waited for. Then it cannot delete itself.
    ExecWait '"$R0\uninstall.exe" /S _?=$R0' $R1
    ; It gave up, perhaps as the old app could not be closed: what is left is still an app that can be removed.
    ${If} $R1 = 0
      Delete "$R0\uninstall.exe"
      RMDir "$R0"
    ${EndIf}
  ${EndIf}
  Pop $R1
  Pop $R0
!macroend
