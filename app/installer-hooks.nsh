; Cadence installer hooks (inserted into Tauri's NSIS installer).
;
; Cadence 1.x was an Electron app installed in %LOCALAPPDATA%\Programs\Cadence. This build installs to the
; same folder with the same Cadence.exe, so Start menu, desktop and pinned shortcuts keep working, and it
; clears the Electron files out of that folder. The data in %APPDATA%\Cadence is never touched.

!macro NSIS_HOOK_PREINSTALL
  ; Tauri's per-user default is %LOCALAPPDATA%\Cadence; use the folder Cadence has always lived in.
  ${If} $INSTDIR == "$LOCALAPPDATA\${PRODUCTNAME}"
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${PRODUCTNAME}"
    SetOutPath $INSTDIR
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; The Electron build: remove its runtime files (Cadence.exe was just replaced by this one).
  ${If} ${FileExists} "$INSTDIR\Uninstall Cadence.exe"
    Delete "$INSTDIR\Uninstall Cadence.exe"
    Delete "$INSTDIR\LICENSE.electron.txt"
    Delete "$INSTDIR\LICENSES.chromium.html"
    Delete "$INSTDIR\chrome_100_percent.pak"
    Delete "$INSTDIR\chrome_200_percent.pak"
    Delete "$INSTDIR\resources.pak"
    Delete "$INSTDIR\d3dcompiler_47.dll"
    Delete "$INSTDIR\dxcompiler.dll"
    Delete "$INSTDIR\dxil.dll"
    Delete "$INSTDIR\electron_wer.dll"
    Delete "$INSTDIR\ffmpeg.dll"
    Delete "$INSTDIR\libEGL.dll"
    Delete "$INSTDIR\libGLESv2.dll"
    Delete "$INSTDIR\vk_swiftshader.dll"
    Delete "$INSTDIR\vk_swiftshader_icd.json"
    Delete "$INSTDIR\vulkan-1.dll"
    Delete "$INSTDIR\icudtl.dat"
    Delete "$INSTDIR\snapshot_blob.bin"
    Delete "$INSTDIR\v8_context_snapshot.bin"
    RMDir /r "$INSTDIR\locales"
    RMDir /r "$INSTDIR\resources"
  ${EndIf}
  ; Its entry in Settings > Apps (electron-builder's per-user key for com.geovian.cadence).
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\0526aa67-21bb-57d3-9de2-1ad1047862f7"

  ; The in-app updater (this version's and the Electron one's) runs "/S --updated --force-run":
  ; open Cadence again once the update is in place.
  ${If} ${Silent}
    ${GetOptions} $CMDLINE "--force-run" $R9
    ${IfNot} ${Errors}
      nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
    ${EndIf}
  ${EndIf}
!macroend
