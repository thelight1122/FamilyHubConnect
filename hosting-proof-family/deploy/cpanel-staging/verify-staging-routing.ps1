<#
.SYNOPSIS
  Read-only HTTPS & Apache routing verification harness for Namecheap cPanel staging.
  Does NOT mutate hosted data, require credentials, or bypass staging access controls.
  Redirects are rejected so probes never follow cross-host redirects or forward credentials.
.EXAMPLE
  .\verify-staging-routing.ps1 -BaseUrl "https://staging-sub.example.com"
#>
param(
    [string]$BaseUrl = '',
    [switch]$SkipRun
)

function Test-ValidHttpsBaseUrl([string]$Url) {
    if ([string]::IsNullOrWhiteSpace($Url)) { return $false }
    $uri = $null
    if (-not [System.Uri]::TryCreate($Url, [System.UriKind]::Absolute, [ref]$uri)) { return $false }
    if ($uri.Scheme -ne 'https') { return $false }
    if (-not [string]::IsNullOrEmpty($uri.UserInfo)) { return $false }
    if (-not [string]::IsNullOrEmpty($uri.Query)) { return $false }
    if (-not [string]::IsNullOrEmpty($uri.Fragment)) { return $false }
    return $true
}

function Test-ApiProbeContract([hashtable]$Probe, [int[]]$AllowedStatuses = @(404)) {
    if ($Probe.Status -lt 100 -or ($Probe.Status -ge 300 -and $Probe.Status -lt 400)) { return $false }
    if ($Probe.Status -notin $AllowedStatuses) { return $false }
    if ($Probe.ContentType -notmatch '(?i)^application/json(\s*;|$)') { return $false }
    return $true
}

function Test-StaticNotFoundContract([hashtable]$Probe) {
    return ($Probe.Status -eq 404)
}

function Get-ResponseContentType($Response) {
    if ($null -eq $Response) { return '' }
    # PowerShell 7+ (System.Net.Http.HttpResponseMessage)
    if ($null -ne $Response.Content -and $null -ne $Response.Content.Headers) {
        if ($null -ne $Response.Content.Headers.ContentType) {
            return [string]$Response.Content.Headers.ContentType.ToString()
        }
        $vals = $null
        if ($Response.Content.Headers.TryGetValues('Content-Type', [ref]$vals)) {
            return ($vals -join ',')
        }
    }
    # PowerShell 5.1 (System.Net.HttpWebResponse) or generic IDictionary headers
    if ($null -ne $Response.Headers) {
        $ct = $Response.Headers['Content-Type']
        if ($null -ne $ct) { return ($ct -join ',') }
    }
    return ''
}

function Invoke-Probe([string]$Url) {
    try {
        $r = Invoke-WebRequest -Uri $Url -Method Get -TimeoutSec 10 -UseBasicParsing -MaximumRedirection 0
        $ct = if ($r.Headers -and $r.Headers['Content-Type']) { ($r.Headers['Content-Type'] -join ',') } else { '' }
        return @{ Status = [int]$r.StatusCode; Headers = $r.Headers; Content = ''; ContentType = $ct }
    } catch {
        $resp = $_.Exception.Response
        if ($resp) {
            return @{ Status = [int]$resp.StatusCode; Headers = $resp.Headers; Content = ''; ContentType = (Get-ResponseContentType $resp) }
        }
        return @{ Status = -1; Headers = @{}; Content = $_.Exception.Message; ContentType = '' }
    }
}

if ($SkipRun) { return }

if (-not (Test-ValidHttpsBaseUrl $BaseUrl)) {
    Write-Error "Invalid BaseUrl: must be an absolute https:// URI without userinfo, query, or fragment."
    exit 2
}

$BaseUrl = $BaseUrl.TrimEnd('/')
$failures = 0

function Assert-Check([bool]$Pass, [string]$Label, [string]$Detail = '') {
    if ($Pass) {
        Write-Output "PASS: $Label $Detail"
    } else {
        $script:failures++
        Write-Output "FAIL: $Label $Detail"
    }
}

# 1. Root HTTPS 200 (no redirects allowed) + Security headers
$root = Invoke-Probe "$BaseUrl/"
Assert-Check ($root.Status -eq 200) "Root HTTPS 200 (no redirect)" "(status=$($root.Status))"
Assert-Check ($null -ne $root.Headers['Strict-Transport-Security']) "HSTS header present"
Assert-Check (($root.Headers['X-Content-Type-Options'] -join '') -match 'nosniff') "X-Content-Type-Options: nosniff"
Assert-Check (($root.Headers['X-Frame-Options'] -join '') -match 'DENY') "X-Frame-Options: DENY"

# 2. Sensitive dotfiles / extensions blocked (403 or 404, never 200 or redirect)
foreach ($p in @("/.env", "/.git/HEAD", "/package.json", "/schema.sql")) {
    $r = Invoke-Probe "$BaseUrl$p"
    Assert-Check ($r.Status -in @(403, 404)) "Sensitive path blocked: $p" "(status=$($r.Status))"
}

# 3. Missing reserved static paths must return explicit 404 (never 200 SPA HTML or redirect)
foreach ($p in @("/privacy/nonexistent-check", "/terms/nonexistent-check", "/icons/nonexistent-check.png", "/assets/nonexistent-check.js")) {
    $r = Invoke-Probe "$BaseUrl$p"
    Assert-Check (Test-StaticNotFoundContract $r) "Missing reserved static returns 404: $p" "(status=$($r.Status))"
}

# 4. API routing contract: JSON content-type + explicit contract status (no HTML 403/404/500, no redirects, no transport error)
$apiUnknown = Invoke-Probe "$BaseUrl/api/nonexistent-route-check"
Assert-Check (Test-ApiProbeContract $apiUnknown @(404)) "Unknown API route returns JSON 404" "(status=$($apiUnknown.Status), ct=$($apiUnknown.ContentType))"

$apiBare = Invoke-Probe "$BaseUrl/api"
Assert-Check (Test-ApiProbeContract $apiBare @(404, 405)) "Bare /api returns JSON 404/405" "(status=$($apiBare.Status), ct=$($apiBare.ContentType))"

if ($failures -gt 0) {
    Write-Output "ROUTING CHECK FAILED ($failures failures)."
    exit 1
}
Write-Output "ALL STAGING ROUTING CHECKS PASSED."
