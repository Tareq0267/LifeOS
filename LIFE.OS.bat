@echo off
title LIFE.OS
cd /d "%~dp0"

rem ── is the server already listening? (real socket test, not text matching)
powershell -NoProfile -Command "try{(New-Object Net.Sockets.TcpClient('127.0.0.1',7777)).Close();exit 0}catch{exit 1}"
if errorlevel 1 (
  echo starting LIFE.OS server...
  start "LIFE.OS server" /min cmd /c "node dash.js"

  rem wait for it to bind, up to ~10s
  for /l %%i in (1,1,20) do (
    powershell -NoProfile -Command "try{(New-Object Net.Sockets.TcpClient('127.0.0.1',7777)).Close();exit 0}catch{exit 1}"
    if not errorlevel 1 goto ready
    powershell -NoProfile -Command "Start-Sleep -Milliseconds 500"
  )
  echo server did not start - check data\server.log
  pause
  exit /b 1
)
:ready

set "BROWSER=C:\Program Files\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" (
  echo no chrome or edge found - open http://127.0.0.1:7777 manually
  pause
  exit /b 1
)

rem chrome remembers the app window's last size/position per profile and silently
rem ignores --window-size/--window-position after the first run, so close any
rem lingering LIFE.OS window and wipe its saved bounds before every launch
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*lifeos-shell*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
node -e "const fs=require('fs');const p=process.env.LOCALAPPDATA+'\lifeos-shell\Default\Preferences';try{const j=JSON.parse(fs.readFileSync(p,'utf8'));if(j.browser){delete j.browser.app_window_placement;delete j.browser.window_placement;fs.writeFileSync(p,JSON.stringify(j));}}catch(e){}"

set "WINW=1024"
set "WINH=583"
for /f "tokens=1,2" %%a in ('powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; $wa=[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; $x=[int](($wa.Width-%WINW%)/2)+$wa.X; $y=[int](($wa.Height-%WINH%)/2)+$wa.Y; Write-Output \"$x $y\""') do (
  set "WINX=%%a"
  set "WINY=%%b"
)

start "" "%BROWSER%" --app=http://127.0.0.1:7777 --window-size=%WINW%,%WINH% --window-position=%WINX%,%WINY% --user-data-dir="%LOCALAPPDATA%\lifeos-shell"
exit
