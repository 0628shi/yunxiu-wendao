param(
    [switch]$Release
)

# 本机一键构建脚本。
# - 在开发机上自动使用仓库旁的 environment/.tools（JDK、Gradle、Android SDK）
# - 在普通开发机或 CI 上，沿用已配置的 JAVA_HOME / ANDROID_HOME，并调用 gradlew
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$version = "1.4.0"
$siblingEnv = Join-Path (Split-Path -Parent $root) "environment\.tools"

if (-not $env:JAVA_HOME -and (Test-Path (Join-Path $siblingEnv "jdk"))) {
    $jdk = Get-ChildItem (Join-Path $siblingEnv "jdk") -Directory | Select-Object -First 1
    if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
}
if (-not $env:ANDROID_HOME -and (Test-Path (Join-Path $siblingEnv "android-sdk"))) {
    $env:ANDROID_HOME = Join-Path $siblingEnv "android-sdk"
    $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
}
if ((Test-Path (Join-Path $root ".gradle-home")) -and -not $env:GRADLE_USER_HOME) {
    $env:GRADLE_USER_HOME = Join-Path $root ".gradle-home"
}
$tmp = Join-Path $root ".tmp"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
if (-not $env:TMP) {
    $env:TMP = $tmp
    $env:TEMP = $tmp
}

$localGradle = Join-Path $siblingEnv "gradle\gradle-8.7\bin\gradle.bat"
$useLocalGradle = (Test-Path $localGradle)
$gradle = if ($useLocalGradle) { $localGradle } else { Join-Path $root "gradlew.bat" }
if (-not (Test-Path $gradle)) { throw "找不到 Gradle：$gradle" }

$task = if ($Release) { "assembleRelease" } else { "assembleDebug" }
$gradleArgs = @($task, "--no-daemon", "--console=plain")
if ($useLocalGradle -and (Test-Path (Join-Path $root ".gradle-home"))) { $gradleArgs += "--offline" }

Write-Output "Building $task ..."
$oldPreference = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$log = Join-Path $tmp "build-apk.log"
& $gradle @gradleArgs *>&1 | ForEach-Object { [string]$_ } | Tee-Object -FilePath $log | Select-Object -Last 12
$code = $LASTEXITCODE
$ErrorActionPreference = $oldPreference
if ($code -ne 0) {
    Write-Error "Gradle 构建失败（exit $code），完整日志：$log"
    exit $code
}

$apk = if ($Release) {
    Join-Path $root "app\build\outputs\apk\release\app-release-unsigned.apk"
} else {
    Join-Path $root "app\build\outputs\apk\debug\app-debug.apk"
}
if (-not (Test-Path $apk)) { throw "构建结束但找不到 APK：$apk" }
$dist = Join-Path $root "dist"
New-Item -ItemType Directory -Force -Path $dist | Out-Null
if ($Release) {
    $target = Join-Path $dist "yunxiu-wendao-v$version-unsigned.apk"
} else {
    $target = Join-Path $dist "yunxiu-wendao-v$version.apk"
}
Copy-Item $apk $target -Force
$item = Get-Item $target
$sha = (Get-FileHash $target -Algorithm SHA256).Hash.ToLower()
Write-Output "APK: $($item.FullName)"
Write-Output "Size: $($item.Length) bytes"
Write-Output "SHA256: $sha"
