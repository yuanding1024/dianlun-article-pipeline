# 把仓库构建出的 lib/client.js 装进当前 DSH 配置（临时开发循环）
#
# 为什么需要它：正式做法是把 profile 的依赖改成 link: 指向本仓库；
# 在那之前，这个脚本让你用「构建产物」覆盖已安装包里的 client.js，
# 每次覆盖都会先把目标文件备份到 dev/backup/，可随时 -Restore 回滚。
#
# 用法：
#   powershell -File dev/install-client.ps1
#   powershell -File dev/install-client.ps1 -Restore
#
# 说明：脚本本身不改任何 DSH 配置，只做文件复制。

[CmdletBinding()]
param(
  [switch]$Restore,
  [string]$Target = (Join-Path $env:USERPROFILE '.dsh\profiles\desktop\node_modules\lunheng-article-pipeline\lib\client.js')
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$source = Join-Path $repo 'lib\client.js'
$backupDir = Join-Path $PSScriptRoot 'backup'
New-Item -ItemType Directory -Force $backupDir | Out-Null

if ($Restore) {
  $latest = Get-ChildItem $backupDir -Filter 'client-*.js' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $latest) { throw 'No backup found in dev/backup.' }
  Copy-Item $latest.FullName $Target -Force
  Write-Output "Restored: $($latest.Name) -> $Target"
  exit 0
}

if (-not (Test-Path $source)) { throw 'Build artifact missing. Run: node build/build-client.mjs' }
if (-not (Test-Path $Target)) { throw "Target not found: $Target" }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupDir "client-$stamp.js"
Copy-Item $Target $backup -Force
Copy-Item $source $Target -Force

$srcHash = (Get-FileHash $source -Algorithm SHA256).Hash
$dstHash = (Get-FileHash $Target -Algorithm SHA256).Hash
if ($srcHash -ne $dstHash) { throw 'Hash mismatch after copy.' }

Write-Output "Installed : $source"
Write-Output "Target    : $Target"
Write-Output "Backup    : $backup"
Write-Output "sha256    : $($srcHash.Substring(0, 12))"
Write-Output "Restart DSH (quit and reopen) for the change to take effect."
