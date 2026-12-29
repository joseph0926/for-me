; Register the app in Windows "Default apps" so all video types can be set at once.
; The ProgIDs (Video.mp4 and the rest) are created by the bundler from tauri.conf.json fileAssociations.
; Windows does not let installers change the default app; the user confirms it in Settings.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities" "ApplicationName" "${PRODUCTNAME}"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities" "ApplicationDescription" "Play the videos in your folders and resume where you left off"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".mp4" "Video.mp4"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".m4v" "Video.mp4"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".mkv" "Video.mkv"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".webm" "Video.webm"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".mov" "Video.mov"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".avi" "Video.avi"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".wmv" "Video.wmv"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".asf" "Video.wmv"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".flv" "Video.flv"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".mpg" "Video.mpeg"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".mpeg" "Video.mpeg"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".vob" "Video.mpeg"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".m2v" "Video.mpeg"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".ts" "Video.ts"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".mts" "Video.ts"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".m2ts" "Video.ts"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".3gp" "Video.mobile"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".3g2" "Video.mobile"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".ogv" "Video.ogv"
  WriteRegStr HKCU "Software\local.video.desktop\Capabilities\FileAssociations" ".mxf" "Video.mxf"
  WriteRegStr HKCU "Software\RegisteredApplications" "${PRODUCTNAME}" "Software\local.video.desktop\Capabilities"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\RegisteredApplications" "${PRODUCTNAME}"
  DeleteRegKey HKCU "Software\local.video.desktop\Capabilities"
  DeleteRegKey /ifempty HKCU "Software\local.video.desktop"
!macroend
