' Starts the Sortie server with no window. To run it at login, put a shortcut to this file in
' your Startup folder (Win+R, then shell:startup). Its output goes to
' %USERPROFILE%\.claude\agent-deck\server.log, so a failed start can still be read.
Option Explicit

Dim shell, files, home, logFile, folder, node, server, q, command
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")

home = shell.ExpandEnvironmentStrings("%USERPROFILE%")
logFile = home & "\.claude\agent-deck\server.log"
' The deck's own folder: wherever this file is.
folder = files.GetParentFolderName(WScript.ScriptFullName)
' Node from the PATH. If Node is not on the PATH, put the full path to node.exe here.
node = "node"
server = folder & "\server\server.js"
q = Chr(34)

' The log's folder must be there before the server starts.
If Not files.FolderExists(home & "\.claude") Then
  files.CreateFolder home & "\.claude"
End If

If Not files.FolderExists(home & "\.claude\agent-deck") Then
  files.CreateFolder home & "\.claude\agent-deck"
End If

shell.CurrentDirectory = folder
command = "cmd /c " & q & "echo ---- start %date% %time% >> " & q & logFile & q & " & " & _
  q & node & q & " " & q & server & q & " >> " & q & logFile & q & " 2>&1" & q

' 0 = no window, False = do not wait for it.
shell.Run command, 0, False
