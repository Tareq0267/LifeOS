# LIFE.OS installer for Windows (PowerShell 5.1 or newer).
#
#   irm https://raw.githubusercontent.com/Tareq0267/LifeOS/main/install.ps1 | iex
#
# Installs into %USERPROFILE%\LIFE.OS (set $env:LIFEOS_DIR to change it), then runs the setup.
# Run it again to update: your .env, config.json and data\ are never touched.
$ErrorActionPreference = 'Stop'

$Repo   = if ($env:LIFEOS_REPO)   { $env:LIFEOS_REPO }   else { 'Tareq0267/LifeOS' }
$Branch = if ($env:LIFEOS_BRANCH) { $env:LIFEOS_BRANCH } else { 'main' }
$Dir    = if ($env:LIFEOS_DIR)    { $env:LIFEOS_DIR }    else { Join-Path $HOME 'LIFE.OS' }

function Fail($msg) { Write-Host "error: $msg" -ForegroundColor Red; exit 1 }

# ── Node 18.17+ ──
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Fail "LIFE.OS needs Node.js 18.17 or newer. Install it with:  winget install OpenJS.NodeJS.LTS  (or from https://nodejs.org), open a new terminal, and run this again."
}
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>18||(a===18&&b>=17)?0:1)'
if ($LASTEXITCODE -ne 0) { Fail "Node $(node -v) is too old - LIFE.OS needs 18.17 or newer (winget upgrade OpenJS.NodeJS.LTS)" }

# ── get or update the code ──
$git = Get-Command git -ErrorAction SilentlyContinue
if (Test-Path (Join-Path $Dir '.git')) {
  Write-Host "updating $Dir"
  git -C $Dir pull --ff-only
  if ($LASTEXITCODE -ne 0) { Fail 'git pull failed' }
} elseif ($git -and -not (Test-Path $Dir)) {
  Write-Host "downloading LIFE.OS into $Dir"
  git clone --depth 1 --branch $Branch "https://github.com/$Repo.git" $Dir
  if ($LASTEXITCODE -ne 0) { Fail 'git clone failed' }
} else {
  # no git (or an existing download without it): fetch the zip and copy it over, keeping your own files
  Write-Host "downloading LIFE.OS into $Dir"
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ("lifeos-" + [guid]::NewGuid())
  New-Item -ItemType Directory -Path $tmp | Out-Null
  try {
    $zip = Join-Path $tmp 'lifeos.zip'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -UseBasicParsing "https://github.com/$Repo/archive/refs/heads/$Branch.zip" -OutFile $zip
    Expand-Archive $zip -DestinationPath $tmp
    $src = Get-ChildItem $tmp -Directory | Select-Object -First 1
    foreach ($keep in 'data', '.env', 'config.json') { Remove-Item (Join-Path $src.FullName $keep) -Recurse -Force -ErrorAction SilentlyContinue }
    New-Item -ItemType Directory -Path $Dir -Force | Out-Null
    Copy-Item (Join-Path $src.FullName '*') $Dir -Recurse -Force
  } finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# ── setup ──
Push-Location $Dir
try { node scripts\setup.js } finally { Pop-Location }
