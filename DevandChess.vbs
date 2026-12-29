' DevandChess - Zero-Console Silent Windows Launcher
' Double-click this file (or DevandChess.lnk) to open DevandChess with zero CMD/PowerShell flash.

Option Explicit

Dim shell, fso, rootDir, envProc
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

rootDir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = rootDir

Set envProc = shell.Environment("Process")
envProc("DEVANDCHESS_ROOT") = rootDir
envProc("ESCAQUE_ROOT_DIR") = rootDir
envProc("ESCAQUE_ROOT") = rootDir
envProc("ESCAQUE_HOST") = "127.0.0.1"
envProc("ESCAQUE_PORT") = "3141"

' Prefer an expanded Electrobun GUI build (contains bun.exe alongside launcher.exe so it runs
' immediately from the workspace without an extraction dialog or console window).
Dim candidates(2), i, candidate, binDir
candidates(0) = fso.BuildPath(rootDir, "apps\desktop\build\dev-win-x64\DevandChess-dev\bin\launcher.exe")
candidates(1) = fso.BuildPath(rootDir, "apps\desktop\build\stable-win-x64\DevandChess\bin\launcher.exe")
candidates(2) = fso.BuildPath(rootDir, "apps\desktop\build\canary-win-x64\DevandChess-canary\bin\launcher.exe")

For i = 0 To UBound(candidates)
  candidate = candidates(i)
  If fso.FileExists(candidate) Then
    binDir = fso.GetParentFolderName(candidate)
    If fso.FileExists(fso.BuildPath(binDir, "bun.exe")) Then
      shell.Run """" & candidate & """", 1, False
      WScript.Quit 0
    End If
  End If
Next

' Fallback: launch DevandChess.ps1 completely hidden (window style 0)
Dim psScript, cmd
psScript = fso.BuildPath(rootDir, "DevandChess.ps1")
If fso.FileExists(psScript) Then
  cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """ -Silent"
  shell.Run cmd, 0, False
  WScript.Quit 0
End If

MsgBox "No se encontro el ejecutable nativo de DevandChess ni DevandChess.ps1 en:" & vbCrLf & rootDir, vbCritical, "DevandChess"
WScript.Quit 1
