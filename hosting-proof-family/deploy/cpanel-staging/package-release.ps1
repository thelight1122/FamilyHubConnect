<#
.SYNOPSIS
  Builds Family Hub Connect and packages an immutable Namecheap cPanel release bundle with SHA-256 checksum.
.EXAMPLE
  .\hosting-proof-family\deploy\cpanel-staging\package-release.ps1 -CanonicalHost "staging.familyhub-connect.online"
#>
param(
    [string]$CanonicalHost = 'staging.familyhub-connect.online',
    [ValidateSet('test', 'production')]
    [string]$BuildMode = 'test',
    [string]$OutputDir = ''
)

$ErrorActionPreference = 'Stop'

if ($CanonicalHost -notmatch '^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$') {
    throw "Invalid CanonicalHost '$CanonicalHost'. Provide a bare hostname such as staging.familyhub-connect.online."
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path (Join-Path $scriptDir '..\..\..')).Path
if ([string]::IsNullOrWhiteSpace($OutputDir)) {
    $OutputDir = Join-Path $scriptDir 'out'
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmm'
$releaseName = "fhc-staging-$timestamp"
$releaseDir = Join-Path $OutputDir $releaseName
$zipPath = Join-Path $OutputDir "$releaseName.zip"
$shaPath = "$zipPath.sha256"

Write-Host "==> Building Family Hub Connect (mode=$BuildMode, auth=api)..."
Push-Location $repoRoot
$prevAuthProvider = $env:VITE_AUTH_PROVIDER
$prevMockAuth = $env:VITE_ENABLE_MOCK_AUTH
$prevSupabaseUrl = $env:VITE_SUPABASE_URL
$prevSupabaseKey = $env:VITE_SUPABASE_ANON_KEY
try {
    $env:VITE_AUTH_PROVIDER = 'api'
    $env:VITE_ENABLE_MOCK_AUTH = 'false'
    # The cPanel release talks only to the PHP API. Override any Supabase test
    # settings from a local .env so they are never baked into the bundle.
    # ('none', not '': an empty value deletes the variable in PowerShell and
    # Vite would fall back to .env.) runtime.ts treats a non-http(s) URL as unset.
    $env:VITE_SUPABASE_URL = 'none'
    $env:VITE_SUPABASE_ANON_KEY = 'none'
    if ($BuildMode -eq 'production') {
        & npm run build
    } else {
        & npx vite build --mode $BuildMode
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Vite build failed with exit code $LASTEXITCODE."
    }
} finally {
    $env:VITE_AUTH_PROVIDER = $prevAuthProvider
    $env:VITE_ENABLE_MOCK_AUTH = $prevMockAuth
    $env:VITE_SUPABASE_URL = $prevSupabaseUrl
    $env:VITE_SUPABASE_ANON_KEY = $prevSupabaseKey
    Pop-Location
}

$distDir = Join-Path $repoRoot 'dist'
if (-not (Test-Path $distDir)) {
    throw "Expected build output directory not found: $distDir"
}

# Refuse to package a bundle that still carries a Supabase project address or
# key. (The supabase-js library itself contains a generic '*.supabase.co'
# pattern, so look for a real project host or a Supabase-issued JWT instead.)
$leaks = Get-ChildItem -Path $distDir -Recurse -File |
    Select-String -Pattern 'https://[a-z0-9]{20}\.supabase\.co', 'eyJpc3MiOiJzdXBhYmFzZSI' -List |
    ForEach-Object Path
if ($leaks) {
    throw "Build contains a Supabase project address or key in: $($leaks -join ', ')"
}

if (Test-Path $releaseDir) {
    Remove-Item -Path $releaseDir -Recurse -Force
}
New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null

Write-Host "==> Copying Vite dist/ into $releaseDir..."
Copy-Item -Path (Join-Path $distDir '*') -Destination $releaseDir -Recurse -Force

# Exclude draft legal pages from staging builds so they return explicit 404 via .htaccess
if ($BuildMode -eq 'test') {
    foreach ($draftDir in @('privacy', 'terms')) {
        $target = Join-Path $releaseDir $draftDir
        if (Test-Path $target) {
            Remove-Item -Path $target -Recurse -Force
            Write-Host "    Excluded draft legal directory: $draftDir/"
        }
    }
}

Write-Host "==> Configuring .htaccess for canonical host $CanonicalHost..."
$htaccessSrc = Join-Path $scriptDir '.htaccess'
$htaccessContent = Get-Content -Path $htaccessSrc -Raw
$htaccessContent = $htaccessContent.Replace('[STAGING-SUBDOMAIN-SELECTED-IN-CPANEL]', $CanonicalHost)
[System.IO.File]::WriteAllText((Join-Path $releaseDir '.htaccess'), $htaccessContent, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "==> Copying PHP /api front controller..."
$apiTargetDir = Join-Path $releaseDir 'api'
New-Item -ItemType Directory -Path $apiTargetDir -Force | Out-Null
Copy-Item -Path (Join-Path $scriptDir 'api\index.php') -Destination (Join-Path $apiTargetDir 'index.php') -Force

if (Test-Path $zipPath) {
    Remove-Item -Path $zipPath -Force
}
Write-Host "==> Creating release archive $zipPath..."
Compress-Archive -Path (Join-Path $releaseDir '*') -DestinationPath $zipPath -CompressionLevel Optimal

$hash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$shortHash = $hash.Substring(0, 12)
"$hash  $releaseName.zip" | Set-Content -Path $shaPath -Encoding Ascii

Write-Host ""
Write-Host "Release bundle ready:"
Write-Host "  Directory : $releaseDir"
Write-Host "  Archive   : $zipPath"
Write-Host "  SHA-256   : $hash (short: $shortHash)"
Write-Host "  Checksum  : $shaPath"
