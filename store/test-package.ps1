# Signs a copy of the Store package with a throwaway certificate, installs it, and runs
# store/check-installed.mjs against the installed app. For the build machine, not a personal
# computer: it trusts the throwaway certificate and installs / removes StageQ.
$ErrorActionPreference = 'Stop'
$out = Join-Path $PWD 'store-test'
New-Item -ItemType Directory -Force $out | Out-Null
$id = Get-Content store/identity.json | ConvertFrom-Json
$package = Get-ChildItem dist/*.appx | Select-Object -First 1
$copy = Join-Path $env:RUNNER_TEMP 'stageq-test.appx'
Copy-Item $package $copy

$cert = New-SelfSignedCertificate -Type Custom -Subject $id.publisher -KeyUsage DigitalSignature -NotAfter (Get-Date).AddDays(30) -CertStoreLocation Cert:\CurrentUser\My `
  -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}')
$cer = Join-Path $env:RUNNER_TEMP 'stageq-test.cer'
Export-Certificate -Cert $cert -FilePath $cer | Out-Null
Import-Certificate -FilePath $cer -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
$signtool = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64\signtool.exe' | Sort-Object FullName | Select-Object -Last 1
& $signtool.FullName sign /fd SHA256 /sha1 $cert.Thumbprint $copy
if ($LASTEXITCODE) { throw 'Signing the test copy failed' }

Add-AppxPackage $copy
$app = Get-AppxPackage $id.identityName
if (-not $app) { throw 'The package did not install' }
Write-Host "Installed $($app.PackageFullName)"

# Starts the installed app the way the Start menu does, with extra switches for the check.
Add-Type @'
using System; using System.Runtime.InteropServices;
[ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IApplicationActivationManager { int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id, [MarshalAs(UnmanagedType.LPWStr)] string args, int options, out uint pid); }
[ComImport, Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")] class ApplicationActivationManager { }
public static class Launcher { public static uint Start(string id, string args) { uint pid; Marshal.ThrowExceptionForHR(((IApplicationActivationManager)new ApplicationActivationManager()).ActivateApplication(id, args, 0, out pid)); return pid; } }
'@
$started = [Launcher]::Start("$($app.PackageFamilyName)!MSPStageQ", '--remote-debugging-port=9333')
Write-Host "Started, process $started"

$failed = $false
$env:STORE_TEST_OUT = $out
$env:STORE_FAMILY = $app.PackageFamilyName
node store/check-installed.mjs
if ($LASTEXITCODE) { $failed = $true }

function Check($name, $ok, $info = '') { Write-Host "$(if ($ok) { 'PASS' } else { 'FAIL' }) $name $info"; if (-not $ok) { $script:failed = $true } }
$rules = Get-NetFirewallApplicationFilter -PolicyStore ActiveStore | Where-Object { $_.Program -like '*MSP StageQ.exe' }
Check 'Windows firewall lets remote control in' ([bool]$rules) (($rules | ForEach-Object Program | Select-Object -Unique) -join ', ')

# Double-clicking a show file opens it in StageQ.
Get-Process 'MSP StageQ' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
$show = Join-Path $env:RUNNER_TEMP 'Double Click Test.stageq'
Copy-Item 'demo/Demo Show.stageq' $show
Start-Process $show
$recent = Join-Path $env:LOCALAPPDATA "Packages\$($app.PackageFamilyName)\LocalCache\Roaming\MSP StageQ\recent-shows.json"
$opened = $false
for ($i = 0; $i -lt 30 -and -not $opened; $i++) { Start-Sleep 1; $opened = (Test-Path $recent) -and ((Get-Content $recent -Raw) -match 'Double Click Test') }
Check 'double-clicking a .stageq file opens it' $opened

# Another one while StageQ is open goes to that same StageQ (its helper processes have --type=).
$show2 = Join-Path $env:RUNNER_TEMP 'Second Click Test.stageq'
Copy-Item 'demo/Demo Show.stageq' $show2
Start-Process $show2
$opened = $false
for ($i = 0; $i -lt 30 -and -not $opened; $i++) { Start-Sleep 1; $opened = (Get-Content $recent -Raw) -match 'Second Click Test' }
Start-Sleep 3
$copies = @(Get-CimInstance Win32_Process -Filter "Name = 'MSP StageQ.exe'" | Where-Object { $_.CommandLine -notmatch '--type=' }).Count
Check 'a second show opens in the StageQ already open' ($opened -and $copies -eq 1) "copies open: $copies"

Get-Process 'MSP StageQ' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2
Get-AppxPackage $id.identityName | Remove-AppxPackage
Check 'uninstalls cleanly' (-not (Get-AppxPackage $id.identityName))
if ($failed) { exit 1 }

# The checked copy and its certificate, to try on a real computer before the Store has it (see
# store/README.md). The certificate's private key stays on this machine and is gone with it.
$try = Join-Path $PWD 'store-try'
New-Item -ItemType Directory -Force $try | Out-Null
Copy-Item $copy (Join-Path $try '2 MSP StageQ Store test.appx')
Copy-Item $cer (Join-Path $try '1 StageQ test certificate.cer')
