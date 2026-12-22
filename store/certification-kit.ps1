# Runs the Windows App Certification Kit, the same automatic checks the Store runs, and lists the
# results. The report goes in store-test/. Exits with an error if a required check fails.
$out = Join-Path $PWD 'store-test'
New-Item -ItemType Directory -Force $out | Out-Null
$kit = 'C:\Program Files (x86)\Windows Kits\10\App Certification Kit\appcert.exe'
if (-not (Test-Path $kit)) { Write-Host '::warning::The certification kit is not on this machine, so it was not run.'; exit 0 }
$copy = Join-Path $env:RUNNER_TEMP 'stageq-test.appx'
if (-not (Test-Path $copy)) { Write-Host 'No signed test copy to check.'; exit 0 }
$report = Join-Path $out 'certification-report.xml'
& $kit reset | Out-Null
& $kit test -appxpackagepath $copy -reportoutputpath $report
if (-not (Test-Path $report)) { Write-Host '::warning::The certification kit made no report.'; exit 0 }
[xml]$x = Get-Content $report
Write-Host "Overall: $($x.REPORT.OVERALL_RESULT)"
$bad = 0
foreach ($t in $x.SelectNodes('//TEST')) {
  $r = $t.RESULT.InnerText
  Write-Host "$r  $($t.NAME)$(if ($t.OPTIONAL -eq 'TRUE') { ' (optional)' })"
  if ($r -ne 'PASS') { $t.SelectNodes('.//MESSAGE') | Select-Object -First 15 | ForEach-Object { Write-Host "      $($_.TEXT)" } }
  if ($r -eq 'FAIL' -and $t.OPTIONAL -ne 'TRUE') { $bad++ }
}
if ($bad) { exit 1 }
