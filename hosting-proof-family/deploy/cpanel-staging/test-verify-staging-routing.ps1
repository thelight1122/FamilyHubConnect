<#
.SYNOPSIS
  Synthetic unit tests for verify-staging-routing.ps1 contract validators.
  NOTE: Tests PowerShell harness logic only; does NOT execute Apache or claim hosted routing PASS.
#>
. "$PSScriptRoot\verify-staging-routing.ps1" -SkipRun

$passed = 0
function Assert-True([bool]$Cond, [string]$Name) {
    if (-not $Cond) { Write-Error "FAIL: $Name"; exit 1 }
    $script:passed++
    Write-Output "PASS: $Name"
}

# 1. BaseUrl validation
Assert-True (Test-ValidHttpsBaseUrl "https://staging.example.test") "Accepts clean absolute HTTPS URL"
Assert-True (-not (Test-ValidHttpsBaseUrl "http://staging.example.test")) "Rejects HTTP target"
Assert-True (-not (Test-ValidHttpsBaseUrl "https://user:pass@staging.example.test")) "Rejects URL with userinfo"
Assert-True (-not (Test-ValidHttpsBaseUrl "https://staging.example.test/?q=1")) "Rejects URL with query"
Assert-True (-not (Test-ValidHttpsBaseUrl "https://staging.example.test/#frag")) "Rejects URL with fragment"
Assert-True (-not (Test-ValidHttpsBaseUrl "/relative/path")) "Rejects relative path"

# 2. API probe contract
Assert-True (Test-ApiProbeContract @{ Status = 404; ContentType = 'application/json; charset=utf-8' } @(404)) "Accepts JSON 404"
Assert-True (-not (Test-ApiProbeContract @{ Status = 404; ContentType = 'text/html; charset=utf-8' } @(404))) "Rejects HTML 404"
Assert-True (-not (Test-ApiProbeContract @{ Status = 403; ContentType = 'text/html' } @(404))) "Rejects HTML 403 staging gate"
Assert-True (-not (Test-ApiProbeContract @{ Status = 500; ContentType = 'text/html' } @(404))) "Rejects HTML 500"
Assert-True (-not (Test-ApiProbeContract @{ Status = 302; ContentType = 'application/json' } @(404))) "Rejects 302 redirect"
Assert-True (-not (Test-ApiProbeContract @{ Status = -1; ContentType = '' } @(404))) "Rejects transport error"

# 3. PowerShell 7 HttpResponseMessage.Content.Headers Content-Type extraction
$mockPs7Resp = [PSCustomObject]@{
    Content = [PSCustomObject]@{
        Headers = [PSCustomObject]@{
            ContentType = 'application/json; charset=utf-8'
        }
    }
    Headers = @{}
}
Assert-True ((Get-ResponseContentType $mockPs7Resp) -eq 'application/json; charset=utf-8') "Extracts Content-Type from PS7 HttpResponseMessage.Content.Headers"
$mockPs5Resp = [PSCustomObject]@{
    Content = $null
    Headers = @{ 'Content-Type' = 'application/json' }
}
Assert-True ((Get-ResponseContentType $mockPs5Resp) -eq 'application/json') "Extracts Content-Type from PS5.1 HttpWebResponse.Headers"

Write-Output "ALL $passed SYNTHETIC HARNESS TESTS PASSED (Apache execution NOT RUN)."
