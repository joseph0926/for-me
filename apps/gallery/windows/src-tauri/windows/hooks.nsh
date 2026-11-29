; Register Gallery as a named app in Windows "Default apps" so all image types can be set at once.
; The ProgIDs (Gallery.png and the rest) are created by the bundler from tauri.conf.json fileAssociations.
; Windows does not let installers change the user's default app; the user confirms it in Settings.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities" "ApplicationName" "Gallery"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities" "ApplicationDescription" "Browse and view photos, videos and GIFs in your folders"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities\FileAssociations" ".png" "Gallery.png"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities\FileAssociations" ".jpg" "Gallery.jpeg"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities\FileAssociations" ".jpeg" "Gallery.jpeg"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities\FileAssociations" ".webp" "Gallery.webp"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities\FileAssociations" ".gif" "Gallery.gif"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities\FileAssociations" ".bmp" "Gallery.bmp"
  WriteRegStr HKCU "Software\local.gallery.desktop\Capabilities\FileAssociations" ".avif" "Gallery.avif"
  WriteRegStr HKCU "Software\RegisteredApplications" "Gallery" "Software\local.gallery.desktop\Capabilities"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\RegisteredApplications" "Gallery"
  DeleteRegKey HKCU "Software\local.gallery.desktop\Capabilities"
  DeleteRegKey /ifempty HKCU "Software\local.gallery.desktop"
!macroend
