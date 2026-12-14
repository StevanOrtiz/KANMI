; The app used to be called "Commission Suite". Remove that install so the user
; does not end up with two copies. The data folder is shared and is kept: a
; silent uninstall never deletes it.
Var OldUninstaller

!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $OldUninstaller HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Commission Suite" "UninstallString"
  StrCmp $OldUninstaller "" +2
  ExecWait '$OldUninstaller /S'
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Update mode skips new shortcuts, and the old ones were just removed.
  StrCmp $OldUninstaller "" +3
  CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
!macroend
