' Avvia a.l. arcana lucis senza aprire la finestra nera di cmd.
' Il file va tenuto nella cartella al, quella che contiene package.json.
Option Explicit
Dim fso, sh, cartella, programma

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
cartella = fso.GetParentFolderName(WScript.ScriptFullName)
programma = cartella & "\node_modules\electron\dist\electron.exe"

If Not fso.FileExists(cartella & "\package.json") Then
  MsgBox "Questo file va tenuto nella cartella al, accanto a package.json." & vbCrLf & vbCrLf & "Adesso si trova in:" & vbCrLf & cartella, vbExclamation, "a.l. arcana lucis"
ElseIf Not fso.FileExists(programma) Then
  MsgBox "Manca un componente di a.l. arcana lucis (Electron):" & vbCrLf & programma & vbCrLf & vbCrLf & "Avvia una volta avvia-al.bat, poi riprova.", vbExclamation, "a.l. arcana lucis"
Else
  sh.CurrentDirectory = cartella
  ' Il catalogo ha cambiato nome: se c'e' ancora quello vecchio, lo rinomina.
  If fso.FileExists(cartella & "\data\catalogo-imagelab.json") And Not fso.FileExists(cartella & "\data\catalogo-al.json") Then
    fso.MoveFile cartella & "\data\catalogo-imagelab.json", cartella & "\data\catalogo-al.json"
  End If
  sh.Run """" & programma & """ """ & cartella & """", 1, False
End If
