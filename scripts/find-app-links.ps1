<#
  Lists the desktop app links ("URL protocols") your Windows PC knows about,
  so you can add them to the Scratchpad launcher (e.g. claude://, vscode://, notion://).

  Run it in PowerShell:   powershell -ExecutionPolicy Bypass -File scripts\find-app-links.ps1
  Or filter by name:      powershell -ExecutionPolicy Bypass -File scripts\find-app-links.ps1 -Filter claude
  It only reads the registry; it changes nothing.
#>
param([string]$Filter = '')

$root = [Microsoft.Win32.Registry]::ClassesRoot
$found = @{}

# Desktop apps: HKEY_CLASSES_ROOT\<scheme> with a "URL Protocol" value
foreach ($name in $root.GetSubKeyNames()) {
  if ($name -notmatch '^[a-z][a-z0-9+.-]*$') { continue }
  $key = $root.OpenSubKey($name)
  if (-not $key) { continue }
  if ($null -ne $key.GetValue('URL Protocol', $null)) {
    $cmdKey = $key.OpenSubKey('shell\open\command')
    $cmd = if ($cmdKey) { [string]$cmdKey.GetValue('') } else { '' }
    $found[$name] = if ($cmd -match '"?([^"]+?\.exe)') { Split-Path $Matches[1] -Leaf } else { '' }
  }
  $key.Close()
}

# Microsoft Store apps register their links separately
$store = $root.OpenSubKey('Extensions\ContractId\Windows.Protocol\PackageId')
if ($store) {
  foreach ($pkg in $store.GetSubKeyNames()) {
    $classes = $store.OpenSubKey("$pkg\ActivatableClassId")
    if (-not $classes) { continue }
    foreach ($cls in $classes.GetSubKeyNames()) {
      $props = $classes.OpenSubKey("$cls\CustomProperties")
      $n = if ($props) { [string]$props.GetValue('Name') } else { '' }
      if ($n -and -not $found.ContainsKey($n)) { $found[$n] = "$(($pkg -split '_')[0]) (Store app)" }
    }
  }
}

$skip = '^(ms-|microsoft|windows|search|res|file|http|https|ftp|ldap|javascript|vbscript|about|data|blob|explorer\.|wmp11\.|ie\.)'
$found.GetEnumerator() |
  Where-Object { $_.Key -notmatch $skip -and ($Filter -eq '' -or $_.Key -like "*$Filter*" -or $_.Value -like "*$Filter*") } |
  Sort-Object Key |
  ForEach-Object { [pscustomobject]@{ 'App link' = "$($_.Key)://"; 'Opens' = $_.Value } } |
  Format-Table -AutoSize
