; Per-user Windows installer: no administrator rights needed.
#ifndef Version
  #define Version "1.0.0"
#endif

[Setup]
AppId={{6E0B7C52-4B8B-4B1C-9C2B-6B3D6E1F5A10}
AppName=MathTutor
AppVersion={#Version}
AppPublisher=csupu
AppPublisherURL=https://github.com/csupu/Local-AI-tutoring-math-whiteboard
DefaultDirName={localappdata}\Programs\MathTutor
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputBaseFilename=MathTutor-{#Version}-setup
SetupIconFile=MathTutor.ico
UninstallDisplayIcon={app}\MathTutor.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[Tasks]
Name: "desktop"; Description: "Add a desktop shortcut"; Flags: unchecked
Name: "startup"; Description: "Start MathTutor quietly when I sign in"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "..\release\MathTutor\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\MathTutor"; Filename: "{app}\MathTutor.exe"
Name: "{autodesktop}\MathTutor"; Filename: "{app}\MathTutor.exe"; Tasks: desktop
Name: "{userstartup}\MathTutor"; Filename: "{app}\MathTutor.exe"; Parameters: "--no-browser"; Tasks: startup

[Run]
Filename: "{app}\MathTutor.exe"; Description: "Open MathTutor"; Flags: nowait postinstall skipifsilent

[Code]
{ Whiteboards live in the browser and in %LOCALAPPDATA%\MathTutor. Neither installing nor uninstalling touches them. }
procedure StopRunningCopy;
var
  Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM MathTutor.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunningCopy;
  Sleep(500);
  Result := '';
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usUninstall then begin
    StopRunningCopy;
    Sleep(500);
  end;
  if (Step = usPostUninstall) and not UninstallSilent then
    MsgBox('MathTutor was removed. Your saved work was kept in ' + ExpandConstant('{localappdata}\MathTutor') + ' in case you reinstall. Delete that folder if you do not want it.', mbInformation, MB_OK);
end;
