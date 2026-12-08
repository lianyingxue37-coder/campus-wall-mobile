<#
.SYNOPSIS
  在本地生成一套固定 Android Release Keystore，并导出用于 GitHub Actions Secrets 的 Base64 字符串。
  严禁将生成的 .keystore 文件提交到任何公开仓库！
#>
param(
  [string]$OutDir = "$env:USERPROFILE\.campus-wall-signing",
  [string]$Alias = "campuswall",
  [string]$StorePass = "",
  [string]$KeyPass = ""
)

$ErrorActionPreference = "Stop"
if (-not (Get-Command keytool -ErrorAction SilentlyContinue)) {
  Write-Error "未找到 keytool（需要安装 JDK 17+ / 21 并加入 PATH）。"
}

if (-not $StorePass) {
  $StorePass = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ })
}
if (-not $KeyPass) { $KeyPass = $StorePass }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$ksPath = Join-Path $OutDir "campuswall-release.keystore"
if (Test-Path $ksPath) {
  Write-Warning "Keystore 已存在：$ksPath（为防止覆盖已有签名密钥，脚本已中止）"
  exit 1
}

keytool -genkeypair -v `
  -keystore $ksPath `
  -alias $Alias `
  -keyalg RSA `
  -keysize 2048 `
  -validity 10000 `
  -storepass $StorePass `
  -keypass $KeyPass `
  -dname "CN=CampusWall, OU=Mobile, O=QingYou, L=Shanghai, S=Shanghai, C=CN"

$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($ksPath))
$b64Path = Join-Path $OutDir "ANDROID_KEYSTORE_BASE64.txt"
Set-Content -Path $b64Path -Value $b64 -NoNewline

Write-Host ""
Write-Host "=== 固定 Android 签名密钥生成完成 ===" -ForegroundColor Green
Write-Host "Keystore 文件: $ksPath"
Write-Host "Base64 已保存: $b64Path"
Write-Host ""
Write-Host "请前往 GitHub 仓库 Settings -> Secrets and variables -> Actions 添加以下 4 个 Secrets：" -ForegroundColor Cyan
Write-Host "  1. ANDROID_KEYSTORE_BASE64  = ($b64Path 文件完整内容)"
Write-Host "  2. ANDROID_KEYSTORE_PASS    = $StorePass"
Write-Host "  3. ANDROID_KEY_ALIAS        = $Alias"
Write-Host "  4. ANDROID_KEY_PASS         = $KeyPass"
