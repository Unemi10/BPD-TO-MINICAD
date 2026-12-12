@echo off
rem Opent TO-MiniCAD als een eigen venster. Er hoeft niets geinstalleerd te worden.
setlocal enabledelayedexpansion
set "MAP=%~dp0"
set "MAP=!MAP:\=/!"
set "MAP=!MAP: =%%20!"
set "ADRES=file:///!MAP!web/index.html"
if "%~1"=="/toon" (echo !ADRES!& exit /b)
start "" msedge --app="!ADRES!" --window-size=1440,900
