# Tarea programada de Windows que publica cada 10 minutos (el cron del servidor, en el PC).
#   pnpm tarea instalar [-Simular] | estado | quitar
# Sin acentos a proposito: Windows PowerShell 5 lee mal los .ps1 en UTF-8 sin BOM.
param(
  [Parameter(Position = 0)][ValidateSet('instalar', 'estado', 'quitar')][string]$Accion = 'estado',
  [switch]$Simular
)
$ErrorActionPreference = 'Stop'
$nombre = 'AjedrezCanal-Publicar'
$raiz = (Resolve-Path "$PSScriptRoot\..\..").Path
$registro = Join-Path $raiz 'data\publicar.log'
$tarea = Get-ScheduledTask -TaskName $nombre -ErrorAction SilentlyContinue

if ($Accion -eq 'instalar') {
  # conhost --headless evita que se abra una ventana negra cada 10 minutos
  $argumentos = "--headless cmd.exe /d /c scripts\windows\publicar.cmd"
  if ($Simular) { $argumentos += ' --simular' }
  $accionTarea = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" -Argument $argumentos -WorkingDirectory $raiz
  # Desde las 00:00 de hoy: se ejecuta a las :00, :10, :20...
  $cada10 = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 10)
  $ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
  Register-ScheduledTask -TaskName $nombre -Action $accionTarea -Trigger $cada10 -Settings $ajustes -Force `
    -Description 'Publica los videos aprobados del canal de ajedrez a su hora' | Out-Null
  if ($Simular) { Write-Host 'Instalada en SIMULACION: no publica nada.' } else { Write-Host 'Instalada: publica de verdad.' }
} elseif ($Accion -eq 'quitar') {
  if ($tarea) { Unregister-ScheduledTask -TaskName $nombre -Confirm:$false; Write-Host 'Tarea quitada.' } else { Write-Host 'No estaba instalada.' }
  return
}

$tarea = Get-ScheduledTask -TaskName $nombre -ErrorAction SilentlyContinue
if (-not $tarea) { Write-Host 'La tarea no esta instalada.'; return }
$info = $tarea | Get-ScheduledTaskInfo
$modo = if ($tarea.Actions[0].Arguments -like '*--simular*') { 'simulacion' } else { 'real' }
Write-Host "Modo: $modo | Estado: $($tarea.State) | Ultima: $($info.LastRunTime) (codigo $($info.LastTaskResult)) | Proxima: $($info.NextRunTime)"
if (Test-Path $registro) { Get-Content $registro -Encoding UTF8 -Tail 10 }
