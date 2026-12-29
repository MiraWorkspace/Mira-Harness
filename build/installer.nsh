 # 升级时 electron-builder 会保留同名快捷方式而不重写其 AUMID，
 # 这里补一次写入，保证 Mira.lnk 始终携带当前 APP_ID，不与开发用的 Electron.lnk 冲突。
 !macro customInstall
   ${If} ${FileExists} "$newStartMenuLink"
     WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
   ${EndIf}
   ${If} ${FileExists} "$newDesktopLink"
     WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
   ${EndIf}
 !macroend
