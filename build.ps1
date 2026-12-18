# 刷题库 一键打包：构建、归档旧版本、输出新版本
$ErrorActionPreference = "Stop"

$AppName = "刷题库"
$Workspace = $PSScriptRoot
$OutputRoot = "D:\_自制软件\输出区"
$CurrentDir = Join-Path $OutputRoot $AppName
$OldDir = Join-Path "D:\_自制软件\完成区\旧版本" $AppName
$ExeName = "$AppName.exe"

# 打包前确认程序没有正在运行，避免 exe 被占用
$running = Get-Process -Name $AppName -ErrorAction SilentlyContinue
if ($running) {
    throw "检测到 $AppName 正在运行，请先关闭后再打包"
}

New-Item -ItemType Directory -Force -Path $CurrentDir, $OldDir | Out-Null
Set-Location $Workspace

# 旧产物先清掉，避免 electron-builder 解包/占位失败
Remove-Item -Recurse -Force (Join-Path $Workspace "dist") -ErrorAction SilentlyContinue
Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

Write-Host "正在打包 $AppName ..."
& npm.cmd run dist
if ($LASTEXITCODE -ne 0) { throw "electron-builder 打包失败" }

$BuiltExe = Join-Path $Workspace "dist\$ExeName"
if (-not (Test-Path $BuiltExe)) { throw "未找到打包结果: $BuiltExe" }

$CurrentExe = Join-Path $CurrentDir $ExeName
if (Test-Path $CurrentExe) {
    $Stamp = (Get-Item $CurrentExe).LastWriteTime.ToString("yyyyMMdd_HHmmss")
    $Archive = Join-Path $OldDir ("{0}_{1}.exe" -f $AppName, $Stamp)
    $Index = 1
    while (Test-Path $Archive) {
        $Archive = Join-Path $OldDir ("{0}_{1}_{2}.exe" -f $AppName, $Stamp, $Index)
        $Index++
    }
    Move-Item -Force $CurrentExe $Archive
    Write-Host "旧版本已归档: $Archive"
}

Copy-Item -Force $BuiltExe $CurrentExe
Remove-Item -Recurse -Force (Join-Path $Workspace "dist") -ErrorAction SilentlyContinue
Write-Host "新版本已输出: $CurrentExe"
