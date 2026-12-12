' Assimilis 3 — Silent Native Desktop App Launcher (zero terminal popup, zero browser tabs)
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")
repoDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = repoDir & "\scripts\launch_desktop_app.ps1"
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """", 0, False
