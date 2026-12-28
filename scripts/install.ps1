param(
  [string]$RepoUrl = "https://github.com/felipenugo/antigravity-pet.git",
  [string]$InstallDir = "$HOME\.antigravity-pet\app",
  [switch]$CreateShortcut,
  [switch]$NoStart
)

$ErrorActionPreference = "Stop"

Write-Host "==> Installing Antigravity Pet (€0, open-source)" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js 20+ is required. Install it from https://nodejs.org/"
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw "Git is required. Install it from https://git-scm.com/"
}

# Clone or update if invoked remotely
if (Test-Path "$PSScriptRoot\..\package.json") {
  $AppDir = (Resolve-Path "$PSScriptRoot\..").Path
  Write-Host "Using local repo: $AppDir"
} elseif (Test-Path "$InstallDir\.git") {
  $AppDir = $InstallDir
  Write-Host "Updating repo at $AppDir..."
  git -C $AppDir pull --ff-only
} else {
  New-Item -ItemType Directory -Force -Path (Split-Path $InstallDir) | Out-Null
  Write-Host "Cloning $RepoUrl -> $InstallDir..."
  git clone $RepoUrl $InstallDir
  $AppDir = $InstallDir
}

Push-Location $AppDir
try {
  Write-Host "==> Installing dependencies..."
  npm install

  # Ensure Electron prebuilt binary exists (handles npm allowScripts / Node 24+ extraction quirks)
  $ElectronExe = Join-Path $AppDir "node_modules\electron\dist\electron.exe"
  if (-not (Test-Path $ElectronExe)) {
    Write-Host "==> Ensuring Electron binary is downloaded..."
    node "node_modules\electron\install.js" | Out-Null
    if (-not (Test-Path $ElectronExe)) {
      $CacheZip = Get-ChildItem -Recurse -Path "$env:LOCALAPPDATA\electron\Cache" -Filter "electron-*-win32-*.zip" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if ($CacheZip) {
        Write-Host "==> Extracting cached Electron archive with PowerShell..."
        Remove-Item -Recurse -Force "node_modules\electron\dist" -ErrorAction SilentlyContinue
        Expand-Archive -Path $CacheZip.FullName -DestinationPath "node_modules\electron\dist" -Force
        Set-Content -Path "node_modules\electron\path.txt" -Value "electron.exe" -NoNewline
      } else {
        throw "Could not download Electron binary. Check your internet connection or proxy settings."
      }
    }
  }

  Write-Host "==> Generating tray icon..."
  node "scripts\gen-tray-icon.mjs" | Out-Null

  Write-Host "==> Installing native Antigravity plugin..."
  node "bin\cli.mjs" install

  if ($CreateShortcut) {
    $Desktop = [Environment]::GetFolderPath("Desktop")
    $ShortcutPath = Join-Path $Desktop "Antigravity Pet.lnk"
    $WshShell = New-Object -ComObject WScript.Shell
    $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
    $Shortcut.TargetPath = $ElectronExe
    $Shortcut.Arguments = "`"$AppDir`""
    $Shortcut.WorkingDirectory = $AppDir
    $Shortcut.Description = "Launch Antigravity Pet"
    $Shortcut.Save()
    Write-Host "==> Created desktop shortcut: $ShortcutPath"
  }

  if (-not $NoStart) {
    Write-Host "==> Launching Antigravity Pet..." -ForegroundColor Green
    node "bin\cli.mjs" start --detached
  }

  Write-Host "Done! Look for Astro-Neko in the bottom-right corner of your screen." -ForegroundColor Green
} finally {
  Pop-Location
}
