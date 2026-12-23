@echo off
rem Lo ejecuta la tarea programada (ver tarea.ps1). Equivale a la linea de cron de publicar.
cd /d "%~dp0..\.."
if not exist data mkdir data
node scripts\publicar.mjs %* >> data\publicar.log 2>&1
