# Packages the coming-soon placeholder for familyhub-connect.online.
#   pwsh hosting-proof-family/deploy/coming-soon/package.ps1
# Output: out/fhc-coming-soon-<stamp>/ and .zip (+ .sha256), next to this script.
$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$repo = Resolve-Path (Join-Path $here '..\..\..')
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$outDir = Join-Path $here 'out'
$dest = Join-Path $outDir "fhc-coming-soon-$stamp"
$zip = "$dest.zip"

New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item (Join-Path $here 'index.html') $dest
Copy-Item (Join-Path $here '.htaccess') $dest
Copy-Item (Join-Path $repo 'public\icons\family-hub-logo.jpg') $dest
Copy-Item (Join-Path $repo 'public\icons\icon-192.png') $dest

if (Test-Path $zip) { Remove-Item $zip }
# Compress-Archive skips dot-files when given a wildcard, so list the files explicitly.
Compress-Archive -Path (Get-ChildItem -Force $dest | ForEach-Object FullName) -DestinationPath $zip

$hash = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
"$hash  $(Split-Path -Leaf $zip)" | Set-Content -NoNewline "$zip.sha256"

Write-Host "Coming-soon bundle ready:"
Write-Host "  Directory : $dest"
Write-Host "  Archive   : $zip"
Write-Host "  SHA-256   : $hash"
Write-Host "  Files     : $((Get-ChildItem -Force $dest | ForEach-Object Name) -join ', ')"
