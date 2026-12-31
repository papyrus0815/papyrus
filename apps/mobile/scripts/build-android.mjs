#!/usr/bin/env node
/**
 * Papyrus Mobile — 로컬 Android Standalone APK / Google Play AAB 빌드 & 기기 설치 도구
 *
 * 사용법:
 *   node ./scripts/build-android.mjs apk [--arm64] [--clean-prebuild]
 *   node ./scripts/build-android.mjs aab [--clean-prebuild]
 *   node ./scripts/build-android.mjs install
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const mobileRoot = path.resolve(__dirname, '..')
const androidDir = path.join(mobileRoot, 'android')
const artifactsDir = path.join(mobileRoot, 'build-artifacts')

function detectJavaHome() {
  const candidates = [
    process.env.JAVA_HOME,
    '/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home',
    '/opt/homebrew/opt/openjdk@21',
    '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home',
    '/opt/homebrew/opt/openjdk@17',
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'bin', 'java'))) {
      return candidate
    }
  }
  return null
}

function detectAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(os.homedir(), 'Library', 'Android', 'sdk'),
    path.join(os.homedir(), 'Android', 'Sdk'),
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  return null
}

function detectLanIpv4() {
  const interfaces = os.networkInterfaces()
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        return entry.address
      }
    }
  }
  return null
}

function readAppVersion() {
  const appJsonPath = path.join(mobileRoot, 'app.json')
  const parsed = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'))
  return parsed?.expo?.version || '2.0.0'
}

function runStep(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    stdio: 'inherit',
    ...options,
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function sha256OfFile(filePath) {
  const hash = crypto.createHash('sha256')
  hash.update(fs.readFileSync(filePath))
  return hash.digest('hex')
}

function formatBytes(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatBuildId(timestampMs) {
  const dateObj = new Date(timestampMs)
  const pad2 = (num) => String(num).padStart(2, '0')
  const yyyy = dateObj.getFullYear()
  const mm = pad2(dateObj.getMonth() + 1)
  const dd = pad2(dateObj.getDate())
  const hh = pad2(dateObj.getHours())
  const min = pad2(dateObj.getMinutes())
  const ss = pad2(dateObj.getSeconds())
  return `${yyyy}${mm}${dd}-${hh}${min}${ss}`
}

function main() {
  const args = process.argv.slice(2)
  const mode = args[0] || 'apk'
  const arm64Only = args.includes('--arm64')
  const forcePrebuild = args.includes('--clean-prebuild') || args.includes('--prebuild')

  const javaHome = detectJavaHome()
  const androidSdk = detectAndroidSdk()

  if (!androidSdk) {
    console.error('[Papyrus] Android SDK 경로(ANDROID_HOME)를 찾을 수 없습니다.')
    console.error('로컬 SDK 없이 클라우드에서 빌드하려면 `npm run eas:build:preview` 를 사용하세요.')
    process.exit(1)
  }

  const version = readAppVersion()
  const apkDest = path.join(artifactsDir, `papyrus-v${version}.apk`)
  const aabDest = path.join(artifactsDir, `papyrus-v${version}.aab`)
  const releaseManifestPath = path.join(artifactsDir, 'latest-release.json')

  const builtAtMs = Date.now()
  const buildId = formatBuildId(builtAtMs)
  const computedVersionCode = Math.max(
    20001,
    Math.floor(builtAtMs / 1000) - 1700000000,
  )

  const lanIp = detectLanIpv4()
  const defaultApiPort = process.env.EXPO_PUBLIC_API_PORT || '8000'
  const fallbackLanUrl =
    mode === 'apk' && !process.env.EXPO_PUBLIC_API_BASE_URL && lanIp
      ? `http://${lanIp}:${defaultApiPort}`
      : undefined

  const buildEnv = {
    ...process.env,
    ...(fallbackLanUrl ? { EXPO_PUBLIC_API_BASE_URL: fallbackLanUrl } : {}),
    EXPO_PUBLIC_MOBILE_BUILD_ID: buildId,
    EXPO_PUBLIC_MOBILE_BUILD_TS: String(builtAtMs),
    EXPO_PUBLIC_MOBILE_VERSION_CODE: String(computedVersionCode),
    ANDROID_HOME: androidSdk,
    ANDROID_SDK_ROOT: androidSdk,
    ...(javaHome ? { JAVA_HOME: javaHome } : {}),
    PATH: [
      javaHome ? path.join(javaHome, 'bin') : null,
      path.join(androidSdk, 'platform-tools'),
      process.env.PATH,
    ]
      .filter(Boolean)
      .join(path.delimiter),
  }

  if (mode === 'install') {
    if (!fs.existsSync(apkDest)) {
      console.error(`[Papyrus] 설치할 APK 파일이 없습니다: ${apkDest}`)
      console.error('먼저 `npm run mobile:apk` 명령으로 APK를 빌드해 주세요.')
      process.exit(1)
    }
    const adbBin = path.join(androidSdk, 'platform-tools', 'adb')
    console.log(`[Papyrus] 연결된 Android 기기에 설치 중: ${apkDest}`)
    runStep(adbBin, ['install', '-r', apkDest], { env: buildEnv })
    console.log('[Papyrus] 스마트폰 설치가 완료되었습니다!')
    return
  }

  if (mode !== 'apk' && mode !== 'aab') {
    console.error(`지원하지 않는 명령입니다: ${mode} (apk | aab | install 중 선택)`)
    process.exit(1)
  }

  console.log(`[Papyrus] Android 빌드 환경 확인`)
  console.log(`  - JAVA_HOME    : ${javaHome || '(system default)'}`)
  console.log(`  - ANDROID_HOME : ${androidSdk}`)

  const gradlewPath = path.join(androidDir, 'gradlew')
  const needsPrebuild =
    forcePrebuild ||
    !fs.existsSync(gradlewPath) ||
    !fs.readFileSync(path.join(androidDir, 'app', 'build.gradle'), 'utf8').includes(
      'PAPYRUS_UPLOAD_STORE_FILE',
    )

  if (needsPrebuild) {
    console.log('\n[Papyrus] Expo 네이티브 Android 프로젝트 동기화(expo prebuild) 실행 중...')
    const prebuildArgs = ['expo', 'prebuild', '--platform', 'android']
    if (args.includes('--clean-prebuild') || fs.existsSync(androidDir)) {
      prebuildArgs.push('--clean')
    }
    runStep('npx', prebuildArgs, {
      cwd: mobileRoot,
      env: {
        ...buildEnv,
        CI: '1',
      },
    })
  }

  // Ensure android/local.properties points to detected Android SDK
  const localPropsPath = path.join(androidDir, 'local.properties')
  const escapedSdk = androidSdk.replace(/\\/g, '\\\\').replace(/:/g, '\\:')
  fs.writeFileSync(localPropsPath, `sdk.dir=${escapedSdk}\n`)

  const hasUploadKeystore =
    fs.existsSync(path.join(mobileRoot, 'credentials', 'keystore.properties')) ||
    fs.existsSync(path.join(androidDir, 'keystore.properties')) ||
    Boolean(process.env.PAPYRUS_UPLOAD_STORE_FILE)

  if (mode === 'aab' && !hasUploadKeystore) {
    console.warn(
      '\n[주의] 프로덕션 업로드 키스토어(credentials/keystore.properties)가 아직 생성되지 않았습니다.',
    )
    console.warn(
      'Google Play Console 업로드용 AAB에는 정식 서명 키가 필수이므로 먼저 `npm run mobile:keystore` 실행을 권장합니다.\n',
    )
  }

  const gradleTask = mode === 'apk' ? 'assembleRelease' : 'bundleRelease'
  const gradleArgs = [
    // 빌드 번호는 화면 코드에 박힌다. 코드가 그대로면 Gradle이 이 단계를 건너뛰어
    // 옛 번호가 남고, 깔아도 계속 업데이트하라고 뜬다 — 늘 새로 만든다
    ':app:createBundleReleaseJsAndAssets',
    '--rerun',
    gradleTask,
    '--no-daemon',
    `-PpapyrusVersionCode=${computedVersionCode}`,
  ]
  if (arm64Only && mode === 'apk') {
    gradleArgs.push('-PreactNativeArchitectures=arm64-v8a')
  } else if (mode === 'apk') {
    // 실기기 스마트폰(64-bit/32-bit ARM) 전용으로 x86 에뮬레이터 아키텍처를 제외해 APK 용량 절감 및 빌드 속도 향상
    gradleArgs.push('-PreactNativeArchitectures=armeabi-v7a,arm64-v8a')
  }

  console.log(`\n[Papyrus] Gradle ${gradleTask} 시작...`)
  runStep('./gradlew', gradleArgs, {
    cwd: androidDir,
    env: buildEnv,
  })

  fs.mkdirSync(artifactsDir, { recursive: true })

  if (mode === 'apk') {
    const builtApk = path.join(
      androidDir,
      'app',
      'build',
      'outputs',
      'apk',
      'release',
      'app-release.apk',
    )
    fs.copyFileSync(builtApk, apkDest)
    const stat = fs.statSync(apkDest)
    const sha256 = sha256OfFile(apkDest)
    const releaseManifest = {
      version,
      versionCode: computedVersionCode,
      buildId,
      builtAtMs,
      builtAtIso: new Date(builtAtMs).toISOString(),
      fileName: `papyrus-v${version}.apk`,
      sizeBytes: stat.size,
      sha256,
      // 앱의 업데이트 창이 '달라진 점'으로 보여 준다
      notes: JSON.parse(
        fs.readFileSync(path.join(mobileRoot, 'release-notes.json'), 'utf8'),
      ).slice(0, 10),
    }
    fs.writeFileSync(
      releaseManifestPath,
      `${JSON.stringify(releaseManifest, null, 2)}\n`,
    )
    console.log('\n============================================================')
    console.log(' Papyrus Android 설치용 APK 빌드 완료!')
    console.log('============================================================')
    console.log(`  파일 경로 : ${apkDest}`)
    console.log(`  빌드 ID   : ${buildId} (versionCode ${computedVersionCode})`)
    console.log(`  파일 크기 : ${formatBytes(stat.size)}`)
    console.log(`  서명 방식 : ${hasUploadKeystore ? 'Production Upload Key' : 'Debug Fallback Key (스마트폰 직접 설치용)'}`)
    console.log(`  SHA-256   : ${sha256}`)
    console.log('\n[설치 방법]')
    console.log('  1) USB 디버깅 연결 기기 즉시 설치: npm run mobile:install')
    console.log('  2) 또는 위 .apk 파일을 스마트폰으로 전송(카카오톡/드라이브/AirDrop 등)하여 직접 설치')
  } else {
    const builtAab = path.join(
      androidDir,
      'app',
      'build',
      'outputs',
      'bundle',
      'release',
      'app-release.aab',
    )
    fs.copyFileSync(builtAab, aabDest)
    const stat = fs.statSync(aabDest)
    console.log('\n============================================================')
    console.log(' Papyrus Google Play 출시용 AAB 번들 빌드 완료!')
    console.log('============================================================')
    console.log(`  파일 경로 : ${aabDest}`)
    console.log(`  파일 크기 : ${formatBytes(stat.size)}`)
    console.log(`  서명 방식 : ${hasUploadKeystore ? 'Production Upload Key (스토어 제출 가능)' : 'Debug Key (스토어 제출 전 npm run mobile:keystore 실행 필요)'}`)
    console.log(`  SHA-256   : ${sha256OfFile(aabDest)}`)
  }
}

main()
