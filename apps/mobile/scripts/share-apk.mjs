#!/usr/bin/env node
/**
 * Papyrus Mobile — 동일 Wi-Fi 스마트폰 즉시 다운로드 서버 (QR 코드 + HTTP 스트리밍)
 * 실행: npm run mobile:share
 */

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const mobileRoot = path.resolve(__dirname, '..')
const requireFromMobile = createRequire(path.join(mobileRoot, 'package.json'))
const qrcode = requireFromMobile('qrcode-terminal')

const PORT = Number(process.env.APK_SHARE_PORT || 8989)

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
  return 'localhost'
}

function resolveApkFile() {
  const appJson = JSON.parse(
    fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'),
  )
  const version = appJson?.expo?.version || '2.0.0'
  const candidate = path.join(
    mobileRoot,
    'build-artifacts',
    `papyrus-v${version}.apk`,
  )
  if (fs.existsSync(candidate)) {
    return { filePath: candidate, fileName: `papyrus-v${version}.apk`, version }
  }

  const fallback = path.join(
    mobileRoot,
    'android',
    'app',
    'build',
    'outputs',
    'apk',
    'release',
    'app-release.apk',
  )
  if (fs.existsSync(fallback)) {
    return { filePath: fallback, fileName: `papyrus-v${version}.apk`, version }
  }
  return null
}

const resolved = resolveApkFile()
if (!resolved) {
  console.error('[Papyrus] 공유할 APK 파일이 없습니다. 먼저 `npm run mobile:apk` 를 실행해 주세요.')
  process.exit(1)
}

const lanIp = detectLanIpv4()
const pageUrl = `http://${lanIp}:${PORT}`
const directApkUrl = `http://${lanIp}:${PORT}/papyrus.apk`

function resolveReleaseManifest(latestApk, stat) {
  const manifestPath = path.join(
    mobileRoot,
    'build-artifacts',
    'latest-release.json',
  )
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      return {
        ...parsed,
        sizeBytes: stat.size,
        fileName: latestApk.fileName,
      }
    } catch {
      // fallback below
    }
  }
  const builtAtMs = Math.floor(stat.mtimeMs)
  return {
    version: latestApk.version,
    versionCode: Math.max(20000, Math.floor(builtAtMs / 1000) - 1700000000),
    buildId: `mtime-${builtAtMs}`,
    builtAtMs,
    builtAtIso: new Date(builtAtMs).toISOString(),
    fileName: latestApk.fileName,
    sizeBytes: stat.size,
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0]

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
    })
    res.end()
    return
  }

  // 매 요청마다 최신 빌드된 APK 크기/스트림 반영 (재빌드 시 서버 재시작 불필요)
  const latest = resolveApkFile()
  if (!latest) {
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    })
    res.end('APK 파일을 찾을 수 없습니다.')
    return
  }

  const stat = fs.statSync(latest.filePath)
  const manifest = resolveReleaseManifest(latest, stat)
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(1)
  const updatedTime = new Date(manifest.builtAtMs || stat.mtimeMs).toLocaleString('ko-KR')

  if (urlPath === '/latest-release.json' || urlPath === '/mobile-release/latest') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    })
    res.end(JSON.stringify(manifest))
    return
  }

  if (
    urlPath === '/papyrus.apk' ||
    urlPath === '/mobile-release/download' ||
    urlPath.endsWith('.apk')
  ) {
    console.log(`[Papyrus Share] 다운로드 시작 -> ${req.socket.remoteAddress} (${latest.fileName})`)
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': stat.size,
      'Content-Disposition': `attachment; filename="${latest.fileName}"`,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    })
    fs.createReadStream(latest.filePath).pipe(res)
    return
  }

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <title>Papyrus 모바일 설치</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", sans-serif;
      background: #F7F8FA;
      color: #191C24;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 380px;
      background: #FFFFFF;
      border: 1px solid #E5E8EF;
      border-radius: 20px;
      padding: 32px 24px;
      text-align: center;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
    }
    .badge {
      width: 56px;
      height: 56px;
      margin: 0 auto 16px;
      border-radius: 16px;
      background: #EEF0FF;
      border: 1px solid #D6DAFF;
      color: #5B5FE9;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 24px;
      font-weight: 800;
    }
    h1 { font-size: 22px; font-weight: 800; letter-spacing: -0.4px; margin-bottom: 6px; }
    .sub { font-size: 13.5px; color: #5E6478; margin-bottom: 22px; line-height: 1.5; }
    .meta {
      background: #F0F2F6;
      border: 1px solid #E5E8EF;
      border-radius: 12px;
      padding: 12px 14px;
      font-size: 12.5px;
      color: #5E6478;
      margin-bottom: 22px;
      line-height: 1.6;
    }
    .btn {
      display: block;
      width: 100%;
      padding: 15px 20px;
      border-radius: 12px;
      background: #5B5FE9;
      color: #FFFFFF;
      font-size: 15px;
      font-weight: 700;
      text-decoration: none;
    }
    .hint {
      margin-top: 16px;
      font-size: 12px;
      color: #8E95A9;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">P</div>
    <h1>Papyrus v${latest.version}</h1>
    <p class="sub">사건 · 인물 · 국가 역사 아카이브 모바일 앱</p>
    <div class="meta">
      파일명: <strong>${latest.fileName}</strong> (${sizeMb} MB)<br/>
      빌드 ID: <strong>${manifest.buildId}</strong><br/>
      빌드 시각: ${updatedTime}
    </div>
    <a class="btn" href="/papyrus.apk">APK 다운로드 및 설치</a>
    <p class="hint">다운로드 완료 후 상단 알림창 또는 [파일] 앱에서<br/>파일을 눌러 업데이트(덮어쓰기) 설치해 주세요.</p>
  </div>
</body>
</html>`

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(html)
})

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n============================================================')
  console.log(' 📱 스마트폰 Wi-Fi 즉시 다운로드 서버가 열렸습니다!')
  console.log('============================================================')
  console.log(`  설치 페이지 주소 : ${pageUrl}`)
  console.log(`  직접 다운로드    : ${directApkUrl}\n`)
  qrcode.generate(pageUrl, { small: true }, (qrText) => {
    console.log(qrText)
    console.log('  👉 스마트폰 기본 카메라로 위 QR 코드를 비추거나')
    console.log(`     폰 브라우저 주소창에 ${lanIp}:${PORT} 를 입력해 보세요!\n`)
  })
})
