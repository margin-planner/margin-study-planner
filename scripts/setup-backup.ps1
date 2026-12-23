<#
  Sets up Margin's encrypted backup on this PC and makes the first one. Start it in PowerShell, in Margin's folder:

      powershell -ExecutionPolicy Bypass -File scripts\setup-backup.ps1

  It asks for the database address, password and a passphrase. What you type is not shown, is not sent to anyone but your
  database, and is kept in one file that only your Windows account can open. It only READS the database.
  Before: docs/BACKUP_AND_RECOVERY.md, "Set up once", steps 1 and 2.
#>
param([string]$Address, [string]$Certificate, [string]$Folder, [securestring]$Password, [securestring]$Passphrase, [string]$SettingsFile = (Join-Path $HOME 'margin-backup.env'), [switch]$NoSchedule)
$ErrorActionPreference = 'Stop'
$here = Split-Path $PSScriptRoot -Parent
function Get-Plain([securestring]$s) { $p = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) } }
function Stop-Setup([string]$why) { Write-Host "`nStopped: $why" -ForegroundColor Yellow; exit 1 }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-Setup 'Node.js is not installed.' }
if (Test-Path $SettingsFile) { Stop-Setup "$SettingsFile exists already. Rename or delete it first if you want to set up again. Never delete the old passphrase: old backups need it." }

if (-not $Address) { Write-Host 'Supabase > Connect > Session pooler: copy the address. Leave [YOUR-PASSWORD] in it as it is.'; $Address = Read-Host 'Address' }
$Address = $Address.Trim().Trim("'", '"')
if ($Address -notmatch '^postgres(ql)?://[^:@/\s]+(:[^@\s]*)?@[^@/\s:]+:\d+/\w+$') { Stop-Setup 'That is not a complete address. It starts with postgresql:// and ends with /postgres.' }
if ($Address -match ':6543/') { Stop-Setup 'This is the Transaction pooler (6543). Choose the Session pooler (5432).' }
$local = $Address -match '@(127\.0\.0\.1|localhost):'

if (-not $local) {
  if (-not $Certificate) { Write-Host "`nSupabase > Database > Settings > SSL Configuration > Download certificate."; $Certificate = Read-Host 'Path of the downloaded file' }
  $Certificate = $Certificate.Trim().Trim('"')
  if (-not (Test-Path $Certificate)) { Stop-Setup 'There is no such file.' }
  $Certificate = (Resolve-Path $Certificate).Path
}
if (-not $Folder) { Write-Host "`nWhere should the backups go? Best a folder that is copied off this PC, such as OneDrive. They are encrypted."; $Folder = Read-Host 'Folder' }
$Folder = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Folder.Trim().Trim('"'))
if ($Folder.StartsWith($here, [StringComparison]::OrdinalIgnoreCase)) { Stop-Setup 'Not inside the project: it is public on GitHub.' }

if (-not $Password) { $Password = Read-Host "`nDatabase password (not shown)" -AsSecureString }
if (-not $Passphrase) {
  Write-Host "`nA new passphrase of at least 16 characters. Save it in a password manager NOW: without it no backup can ever be opened."
  $Passphrase = Read-Host 'Passphrase (not shown)' -AsSecureString
  if ((Get-Plain $Passphrase) -cne (Get-Plain (Read-Host 'The same again' -AsSecureString))) { Stop-Setup 'The two are not the same.' }
}
$secret = Get-Plain $Passphrase
if ($secret.Length -lt 16) { Stop-Setup 'The passphrase needs at least 16 characters.' }
if ($secret -match "['\r\n]") { Stop-Setup "The passphrase must not contain '." }

$user = [regex]::Match($Address, '^(postgres(?:ql)?://[^:@/]+)').Groups[1].Value; $rest = $Address.Substring($Address.LastIndexOf('@'))
$pass = Get-Plain $Password
$url = if ($pass) { "${user}:$([uri]::EscapeDataString($pass))$rest" } else { "$user$rest" }
$url = $url.Replace("'", '%27')

# The file is empty and locked to this account before the secrets go in.
New-Item -ItemType File -Path $SettingsFile | Out-Null
& icacls $SettingsFile /inheritance:r /grant:r "$([Security.Principal.WindowsIdentity]::GetCurrent().Name):(F)" | Out-Null
if ($LASTEXITCODE) { Remove-Item $SettingsFile; Stop-Setup 'The settings file could not be protected.' }
$lines = @("BACKUP_DATABASE_URL='$url'", "BACKUP_PASSPHRASE='$secret'"); if (-not $local) { $lines += "BACKUP_CA_FILE='$Certificate'" }
[IO.File]::WriteAllLines($SettingsFile, $lines)
$url = $pass = $secret = $lines = $null

Push-Location $here
$ErrorActionPreference = 'Continue'   # (Windows PowerShell takes every message of a program for an error; the exit code decides here)
try {
  Write-Host "`nFirst backup ..."
  & node "--env-file=$SettingsFile" scripts/backup.mjs create $Folder --keep 30
  if ($LASTEXITCODE) { Remove-Item $SettingsFile; Stop-Setup 'No backup was made and nothing was kept. Correct what the message says and start again.' }
  $newest = Get-ChildItem $Folder -Filter 'margin-*.backup' | Sort-Object Name | Select-Object -Last 1
  Write-Host "`nPractice restore, in memory only ..."
  & node "--env-file=$SettingsFile" scripts/backup.mjs drill $newest.FullName
  if ($LASTEXITCODE) { Stop-Setup 'The backup exists, but the practice restore failed. Do not rely on it.' }
} finally { Pop-Location }

if (-not $NoSchedule -and (Read-Host "`nMake a backup every day at 20:00 while you are signed in? (y/n)") -eq 'y') {
  $do = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument "`"--env-file=$SettingsFile`" scripts/backup.mjs create `"$Folder`" --keep 30" -WorkingDirectory $here
  Register-ScheduledTask -TaskName 'Margin backup' -Action $do -Trigger (New-ScheduledTaskTrigger -Daily -At '20:00') -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)) -Force | Out-Null
  Write-Host 'Every day at 20:00, or as soon as the PC is on again.'
}
Write-Host "`nDone. The backups are in $Folder" -ForegroundColor Green
Write-Host "Look once a week:  node `"--env-file=$SettingsFile`" scripts/backup.mjs status `"$Folder`""
