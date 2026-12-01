@echo off
chcp 65001 >nul
title CODI VERMELL - servidor local
cd /d "%~dp0joc"

rem Mode sense xarxa: no es crida cap servei extern.
set CV_MODE=local
set CV_PORT=4310
set CV_HOST=0.0.0.0

set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=node"

"%NODE%" --version >nul 2>&1
if errorlevel 1 (
  echo No trobo Node.js. Aquest paquet ha de portar la carpeta node\node.exe.
  echo Alternativa: instal.la Node 18 o superior des de https://nodejs.org i torna a obrir aquest fitxer.
  pause
  exit /b 1
)

echo.
echo  CODI VERMELL
echo  Obro el joc a http://localhost:%CV_PORT%
echo  Per jugar amb altres persones de la mateixa xarxa: http://IP-D-AQUEST-PC:%CV_PORT%
echo  Tanca aquesta finestra per aturar el servidor.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:%CV_PORT%"
"%NODE%" server\index.js
pause
