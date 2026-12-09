# Hyper UI installer for Windows.
#   irm https://raw.githubusercontent.com/vjk7989/hyper-ui/main/install.ps1 | iex
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$repo = 'vjk7989/hyper-ui'
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\Hyper UI'
$tmp = $null

try {
    $osArch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    if ($osArch -eq 'ARM64') { $arch = 'arm64' }
    elseif ($osArch -eq 'AMD64') { $arch = 'x64' }
    else { throw "Unsupported processor architecture '$osArch'. Hyper UI needs 64-bit Windows." }

    Write-Host "Looking up the latest Hyper UI release..."
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'hyper-ui-installer' }
    $asset = $release.assets | Where-Object { $_.name -like "*-$arch.exe" } | Select-Object -First 1
    if (-not $asset) {
        throw "No Windows $arch installer found in release $($release.tag_name). See https://github.com/$repo/releases/latest"
    }

    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("hyper-ui-" + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tmp | Out-Null
    $exe = Join-Path $tmp $asset.name

    Write-Host "Downloading $($asset.name)..."
    $oldProgress = $ProgressPreference
    $ProgressPreference = 'SilentlyContinue'
    try { Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $exe -UseBasicParsing }
    finally { $ProgressPreference = $oldProgress }

    Get-Process -Name 'Hyper UI' -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Seconds 1

    Write-Host "Installing..."
    $p = Start-Process -FilePath $exe -ArgumentList "/S /D=$installDir" -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw "The installer failed with exit code $($p.ExitCode)." }

    $app = Join-Path $installDir 'Hyper UI.exe'
    if (-not (Test-Path $app)) { throw "Install finished but '$app' was not found." }

    Write-Host "Installed Hyper UI $($release.tag_name.TrimStart('v')) to $installDir"
    Start-Process -FilePath $app
}
catch {
    Write-Host "Hyper UI install failed: $($_.Exception.Message)" -ForegroundColor Red
}
finally {
    if ($tmp -and (Test-Path $tmp)) { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
}
