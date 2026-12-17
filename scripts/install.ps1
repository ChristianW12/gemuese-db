# Installs the newest Gemuese-DB release for the current Windows user.
#
# What it does:
#   1. Looks up the newest GitHub release.
#   2. Downloads the program and its checksum file and verifies the SHA-256 sum.
#   3. Copies the program to %LOCALAPPDATA%\Programs\Gemuese-DB. This folder is
#      writable without admin rights, so the built-in updater can replace the file.
#   4. Creates a Start menu shortcut (and optionally a desktop shortcut).
#
# Your data (database and images in %LOCALAPPDATA%\gemuese-db) is never touched.
#
# Usage:
#   irm https://raw.githubusercontent.com/ChristianW12/gemuese-db/main/scripts/install.ps1 | iex
# or, with the desktop shortcut:
#   & ([scriptblock]::Create((irm <url>))) -DesktopShortcut
#
# The text is kept ASCII-only on purpose: Windows PowerShell 5.1 would misread
# umlauts in a script without a byte order mark.

[CmdletBinding()]
param(
    # Also put a shortcut on the desktop.
    [switch]$DesktopShortcut
)

$ErrorActionPreference = 'Stop'
# The progress bar makes Invoke-WebRequest very slow in Windows PowerShell 5.1.
$ProgressPreference = 'SilentlyContinue'
# GitHub needs TLS 1.2, which older Windows PowerShell does not enable by default.
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Repo = 'ChristianW12/gemuese-db'
$AssetName = 'gemuese-db-windows-amd64.exe'
$ChecksumName = 'checksums.sha256'
$InstallDir = Join-Path $env:LOCALAPPDATA 'Programs\Gemuese-DB'
$ExePath = Join-Path $InstallDir 'gemuese-db.exe'
# The shortcut shows the real product name with an umlaut.
$ShortcutName = "Gem$([char]0xFC)se-DB.lnk"

function Write-Step([string]$Text) {
    Write-Host "==> $Text" -ForegroundColor Green
}

# Only 64-bit Windows is built.
if (-not [Environment]::Is64BitOperatingSystem) {
    throw 'Dieses Programm gibt es nur fuer 64-Bit-Windows.'
}

# A running program cannot be overwritten, so ask the user to close it first.
$running = Get-Process -Name 'gemuese-db' -ErrorAction SilentlyContinue
if ($running) {
    throw 'Gemuese-DB laeuft noch. Bitte das Programm schliessen und das Skript erneut starten.'
}

# 1. Find the newest release.
Write-Step 'Suche die neueste Version ...'
$headers = @{ 'User-Agent' = 'gemuese-db-installer'; 'Accept' = 'application/vnd.github+json' }
try {
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers $headers
} catch {
    throw "Keine Verbindung zu GitHub oder noch kein Release vorhanden: $($_.Exception.Message)"
}
$program = $release.assets | Where-Object { $_.name -eq $AssetName } | Select-Object -First 1
$sums = $release.assets | Where-Object { $_.name -eq $ChecksumName } | Select-Object -First 1
if (-not $program -or -not $sums) {
    throw "Im Release $($release.tag_name) fehlen die Programm- oder die Pruefsummen-Datei."
}
Write-Host "Version: $($release.tag_name)"

# Download into a fresh temp folder, so a failed install leaves nothing behind.
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("gemuese-db-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    # 2. Download and verify.
    Write-Step 'Lade herunter ...'
    $tmpExe = Join-Path $tmp $AssetName
    $tmpSums = Join-Path $tmp $ChecksumName
    Invoke-WebRequest -Uri $program.browser_download_url -OutFile $tmpExe -Headers @{ 'User-Agent' = 'gemuese-db-installer' } -UseBasicParsing
    Invoke-WebRequest -Uri $sums.browser_download_url -OutFile $tmpSums -Headers @{ 'User-Agent' = 'gemuese-db-installer' } -UseBasicParsing

    Write-Step 'Pruefe die Pruefsumme ...'
    # One line per file: "<hash>  <file name>".
    $line = Get-Content $tmpSums | Where-Object { $_ -match [regex]::Escape($AssetName) + '\s*$' } | Select-Object -First 1
    if (-not $line) {
        throw "In $ChecksumName steht kein Eintrag fuer $AssetName."
    }
    $expected = ($line -split '\s+')[0].ToLower()
    $actual = (Get-FileHash -Algorithm SHA256 -Path $tmpExe).Hash.ToLower()
    if ($expected -ne $actual) {
        throw 'Die Pruefsumme stimmt nicht. Die Datei wurde nicht installiert.'
    }

    # 3. Install.
    Write-Step "Installiere nach $InstallDir ..."
    New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
    Copy-Item -Path $tmpExe -Destination $ExePath -Force
}
finally {
    Remove-Item -Recurse -Force -Path $tmp -ErrorAction SilentlyContinue
}

# 4. Shortcuts.
Write-Step 'Lege Verknuepfungen an ...'
function New-Shortcut([string]$Path) {
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($Path)
    $link.TargetPath = $ExePath
    $link.WorkingDirectory = $InstallDir
    $link.IconLocation = "$ExePath,0"
    $link.Save()
}
$startMenu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'
New-Shortcut (Join-Path $startMenu $ShortcutName)
if ($DesktopShortcut) {
    New-Shortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) $ShortcutName)
}

Write-Host ''
Write-Host "Fertig. Gemuese-DB $($release.tag_name) ist installiert." -ForegroundColor Green
Write-Host "Starten ueber das Startmenue (Suche: Gem$([char]0xFC)se-DB) oder: $ExePath"
