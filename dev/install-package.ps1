# Install the built v20 package files into the current DSH profile.
#
# Why: `dev/install-client.ps1` only replaces client.js. v20 also changes host files
# (index.js / panel.mjs / edit.mjs / storage.mjs), so the whole set must move together.
#
# Usage:
#   powershell -File dev/install-package.ps1
#   powershell -File dev/install-package.ps1 -Restore
#
# Safety: every target file is backed up to dev/backup/package-<timestamp>/ first.
# If any copy/hash check fails, the script restores the backup automatically.
# After success, quit DSH completely (including the tray) and reopen it.

[CmdletBinding()]
param(
  [switch]$Restore,
  [string]$Repo,
  [string]$TargetDir
)

$ErrorActionPreference = 'Stop'
# PowerShell 5.1 在参数默认值里取 $PSScriptRoot 可能为空（-File 调用实测），改到脚本体内算。
if (-not $Repo) { $Repo = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path) }
if (-not $TargetDir) { $TargetDir = Join-Path $env:USERPROFILE '.dsh\profiles\desktop\node_modules\lunheng-article-pipeline\lib' }
$files = @('client.js', 'index.js', 'panel.mjs', 'edit.mjs', 'storage.mjs')
$backupRoot = Join-Path $PSScriptRoot 'backup'

function Sha256([string]$path) {
  return (Get-FileHash $path -Algorithm SHA256).Hash
}

if ($Restore) {
  $latest = Get-ChildItem $backupRoot -Directory -Filter 'package-*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1
  if (-not $latest) { throw 'No package backup found under dev/backup/package-*.' }
  foreach ($f in $files) {
    $src = Join-Path $latest.FullName $f
    if (Test-Path $src) {
      Copy-Item $src (Join-Path $TargetDir $f) -Force
      Write-Output "restored $f"
    }
  }
  Write-Output "Restored from $($latest.FullName)"
  Write-Output 'Quit DSH completely and reopen it.'
  exit 0
}

if (-not (Test-Path $TargetDir)) { throw "Target lib directory not found: $TargetDir" }

$missing = @()
foreach ($f in $files) {
  $src = Join-Path (Join-Path $Repo 'lib') $f
  if (-not (Test-Path $src)) { $missing += $f }
}
if ($missing.Count -gt 0) { throw "Source files missing: $($missing -join ', ') (run node build/build-client.mjs first)" }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir = Join-Path $backupRoot "package-$stamp"
New-Item -ItemType Directory -Force $backupDir | Out-Null

# 1) backup every target that exists
foreach ($f in $files) {
  $dst = Join-Path $TargetDir $f
  if (Test-Path $dst) { Copy-Item $dst (Join-Path $backupDir $f) -Force }
}

# 2) copy + verify; on any failure restore what we have and abort
try {
  foreach ($f in $files) {
    $src = Join-Path (Join-Path $Repo 'lib') $f
    $dst = Join-Path $TargetDir $f
    Copy-Item $src $dst -Force
    if ((Sha256 $src) -ne (Sha256 $dst)) { throw "hash mismatch after copying $f" }
    Write-Output "installed $f"
  }
} catch {
  Write-Warning "install failed: $($_.Exception.Message)"
  foreach ($f in $files) {
    $bak = Join-Path $backupDir $f
    if (Test-Path $bak) { Copy-Item $bak (Join-Path $TargetDir $f) -Force }
  }
  throw
}

Write-Output "Backup: $backupDir"
Write-Output 'Quit DSH completely (including the tray icon) and reopen it.'
Write-Output 'Rollback: powershell -File dev/install-package.ps1 -Restore'
