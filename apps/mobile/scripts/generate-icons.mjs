#!/usr/bin/env node
/**
 * Papyrus Mobile — 스토어 규격 앱 아이콘 & 스플래시 생성기
 * - icon.png (1024x1024, 24-bit RGB, Alpha 없음 — Apple App Store ITMS-90717 규격 준수)
 * - android-icon-foreground.png (1024x1024, RGBA 투명 배경, 66% Adaptive Safe Zone 준수)
 * - android-icon-background.png (1024x1024, 24-bit RGB 다크 옵시디언 그라데이션)
 * - android-icon-monochrome.png (1024x1024, RGBA 단색 실루엣 — Android 13+ 테마 아이콘)
 * - splash-icon.png (1024x1024, RGBA 투명 배경 엠블럼)
 * - favicon.png (64x64, RGBA)
 */

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const mobileRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(mobileRoot, '..', '..')
const outDir = path.join(mobileRoot, 'assets', 'images')

const requireFromRoot = createRequire(path.join(repoRoot, 'package.json'))
const puppeteer = requireFromRoot('puppeteer')

// CRC32 table for lossless 24-bit RGB PNG encoding (Apple App Store requires colorType=2, no alpha)
const crcTable = new Uint32Array(256)
for (let idx = 0; idx < 256; idx++) {
  let crc = idx
  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  }
  crcTable[idx] = crc >>> 0
}

function crc32(buf) {
  let crc = 0xffffffff
  for (let idx = 0; idx < buf.length; idx++) {
    crc = crcTable[(crc ^ buf[idx]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcInput = Buffer.concat([typeBuf, data])
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(crcInput), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function encodeRgb24Png(width, height, rgbaArray) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth 8
  ihdr[9] = 2 // colorType 2 = Truecolor RGB (NO alpha channel)
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const rowStride = width * 3 + 1
  const raw = Buffer.alloc(rowStride * height)

  for (let row = 0; row < height; row++) {
    const rowOffset = row * rowStride
    raw[rowOffset] = 0 // filter type None
    for (let col = 0; col < width; col++) {
      const srcIdx = (row * width + col) * 4
      const dstIdx = rowOffset + 1 + col * 3
      raw[dstIdx] = rgbaArray[srcIdx]
      raw[dstIdx + 1] = rgbaArray[srcIdx + 1]
      raw[dstIdx + 2] = rgbaArray[srcIdx + 2]
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ])
}

const BACKGROUND_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bgBase" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#141522"/>
      <stop offset="50%" stop-color="#0D0E17"/>
      <stop offset="100%" stop-color="#090A10"/>
    </linearGradient>
    <radialGradient id="indigoGlow" cx="28%" cy="22%" r="65%">
      <stop offset="0%" stop-color="#636AF2" stop-opacity="0.34"/>
      <stop offset="60%" stop-color="#636AF2" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#636AF2" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="goldGlow" cx="76%" cy="78%" r="58%">
      <stop offset="0%" stop-color="#F59E0B" stop-opacity="0.18"/>
      <stop offset="65%" stop-color="#8B5CF6" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#bgBase)"/>
  <rect width="1024" height="1024" fill="url(#indigoGlow)"/>
  <rect width="1024" height="1024" fill="url(#goldGlow)"/>
  <!-- 은은한 연대기 궤도 링 -->
  <circle cx="512" cy="512" r="396" fill="none" stroke="#FFFFFF" stroke-opacity="0.045" stroke-width="2"/>
  <circle cx="512" cy="512" r="332" fill="none" stroke="#818CF8" stroke-opacity="0.08" stroke-width="1.5" stroke-dasharray="8 14"/>
</svg>
`

function buildForegroundSvg({ scale = 1.0, monochrome = false } = {}) {
  if (monochrome) {
    return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <mask id="monoCutout">
      <rect width="1024" height="1024" fill="#FFFFFF"/>
      <circle cx="288" cy="275" r="14" fill="#000000"/>
      <circle cx="736" cy="275" r="14" fill="#000000"/>
      <path d="M512 378 L538 460 L620 486 L538 512 L512 594 L486 512 L404 486 L486 460 Z" fill="#000000"/>
      <rect x="386" y="622" width="252" height="22" rx="11" fill="#000000"/>
      <circle cx="288" cy="731" r="14" fill="#000000"/>
      <circle cx="736" cy="731" r="14" fill="#000000"/>
    </mask>
  </defs>
  <g transform="translate(512, 512) scale(${scale}) translate(-512, -512)" mask="url(#monoCutout)">
    <rect x="276" y="246" width="472" height="58" rx="29" fill="#FFFFFF"/>
    <path d="M316 316 H708 V690 H316 Z" fill="#FFFFFF"/>
    <rect x="276" y="702" width="472" height="58" rx="29" fill="#FFFFFF"/>
  </g>
</svg>`
  }

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="scrollSheet" x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stop-color="#FAF7F0"/>
      <stop offset="55%" stop-color="#EFE8D8"/>
      <stop offset="100%" stop-color="#DFD3BC"/>
    </linearGradient>
    <linearGradient id="rodGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#7C83FF"/>
      <stop offset="50%" stop-color="#636AF2"/>
      <stop offset="100%" stop-color="#8B5CF6"/>
    </linearGradient>
    <linearGradient id="goldCap" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FDE68A"/>
      <stop offset="50%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#D97706"/>
    </linearGradient>
    <linearGradient id="starGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="55%" stop-color="#636AF2"/>
      <stop offset="100%" stop-color="#00BEFF"/>
    </linearGradient>
    <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="18" stdDeviation="24" flood-color="#05050A" flood-opacity="0.52"/>
    </filter>
  </defs>

  <g transform="translate(512, 512) scale(${scale}) translate(-512, -512)" filter="url(#softShadow)">
    <!-- 파피루스 본문 시트 -->
    <rect x="310" y="286" width="404" height="444" rx="18" fill="url(#scrollSheet)"/>
    <!-- 좌우 은은한 음영 -->
    <rect x="310" y="286" width="26" height="444" fill="#C9B99B" fill-opacity="0.32"/>
    <rect x="688" y="286" width="26" height="444" fill="#C9B99B" fill-opacity="0.24"/>

    <!-- 상단 두루마리 축 & 골드 마감 캡 -->
    <rect x="262" y="242" width="500" height="62" rx="31" fill="url(#rodGrad)"/>
    <rect x="262" y="242" width="500" height="22" rx="11" fill="#FFFFFF" fill-opacity="0.16"/>
    <rect x="246" y="252" width="34" height="42" rx="14" fill="url(#goldCap)"/>
    <rect x="744" y="252" width="34" height="42" rx="14" fill="url(#goldCap)"/>

    <!-- 중앙 역사 나침반(Compass Star) 엠블럼 -->
    <circle cx="512" cy="482" r="102" fill="none" stroke="#636AF2" stroke-opacity="0.22" stroke-width="6"/>
    <circle cx="512" cy="482" r="74" fill="none" stroke="#D97706" stroke-opacity="0.35" stroke-width="3" stroke-dasharray="6 8"/>
    <path d="M512 366 L539 455 L628 482 L539 509 L512 598 L485 509 L396 482 L485 455 Z" fill="url(#starGrad)"/>
    <circle cx="512" cy="482" r="18" fill="url(#goldCap)"/>
    <circle cx="512" cy="482" r="7" fill="#FAF7F0"/>

    <!-- 연대기 기록 라인 -->
    <rect x="386" y="630" width="252" height="16" rx="8" fill="#636AF2" fill-opacity="0.28"/>
    <rect x="424" y="660" width="176" height="14" rx="7" fill="#636AF2" fill-opacity="0.18"/>

    <!-- 하단 두루마리 축 & 골드 마감 캡 -->
    <rect x="262" y="712" width="500" height="62" rx="31" fill="url(#rodGrad)"/>
    <rect x="262" y="712" width="500" height="22" rx="11" fill="#FFFFFF" fill-opacity="0.14"/>
    <rect x="246" y="722" width="34" height="42" rx="14" fill="url(#goldCap)"/>
    <rect x="744" y="722" width="34" height="42" rx="14" fill="url(#goldCap)"/>
  </g>
</svg>`
}

const FULL_ICON_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  ${BACKGROUND_SVG.replace(/<\/?svg[^>]*>/g, '')}
  ${buildForegroundSvg({ scale: 1.02 }).replace(/<\/?svg[^>]*>/g, '')}
</svg>
`

async function renderSvgToFile(browser, { svg, size, outPath, opaqueRgb = false }) {
  const page = await browser.newPage()
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 })

  const html = `<!DOCTYPE html>
<html>
<head>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: ${size}px;
    height: ${size}px;
    overflow: hidden;
    background: ${opaqueRgb ? '#0D0E17' : 'transparent'};
  }
  svg { width: ${size}px; height: ${size}px; display: block; }
</style>
</head>
<body>${svg}</body>
</html>`

  await page.setContent(html, { waitUntil: 'networkidle0' })

  if (opaqueRgb) {
    // Extract exact pixel RGBA from canvas and encode lossless 24-bit RGB PNG (hasAlpha: no)
    const pngBase64 = await page.screenshot({
      type: 'png',
      omitBackground: false,
      encoding: 'base64',
    })
    const rgbaPixels = await page.evaluate(async (b64, dim) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + b64
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
      })
      const canvas = document.createElement('canvas')
      canvas.width = dim
      canvas.height = dim
      const ctx = canvas.getContext('2d', { alpha: false })
      ctx.drawImage(img, 0, 0, dim, dim)
      return Array.from(ctx.getImageData(0, 0, dim, dim).data)
    }, pngBase64, size)

    const rgbPng = encodeRgb24Png(size, size, rgbaPixels)
    fs.writeFileSync(outPath, rgbPng)
  } else {
    await page.screenshot({
      path: outPath,
      type: 'png',
      omitBackground: true,
    })
  }

  await page.close()
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true })
  const browser = await puppeteer.launch({ headless: true })

  try {
    // 1. iOS / Universal App Icon (1024x1024, 24-bit RGB without alpha)
    await renderSvgToFile(browser, {
      svg: FULL_ICON_SVG,
      size: 1024,
      outPath: path.join(outDir, 'icon.png'),
      opaqueRgb: true,
    })

    // 2. Android Adaptive Icon Background (1024x1024, 24-bit RGB)
    await renderSvgToFile(browser, {
      svg: BACKGROUND_SVG,
      size: 1024,
      outPath: path.join(outDir, 'android-icon-background.png'),
      opaqueRgb: true,
    })

    // 3. Android Adaptive Icon Foreground (1024x1024, RGBA, scaled 0.80 inside 66% safe zone)
    await renderSvgToFile(browser, {
      svg: buildForegroundSvg({ scale: 0.80 }),
      size: 1024,
      outPath: path.join(outDir, 'android-icon-foreground.png'),
      opaqueRgb: false,
    })

    // 4. Android 13+ Monochrome Themed Icon (1024x1024, RGBA, scaled 0.78)
    await renderSvgToFile(browser, {
      svg: buildForegroundSvg({ scale: 0.78, monochrome: true }),
      size: 1024,
      outPath: path.join(outDir, 'android-icon-monochrome.png'),
      opaqueRgb: false,
    })

    // 5. Splash Screen Center Emblem (1024x1024, RGBA)
    await renderSvgToFile(browser, {
      svg: buildForegroundSvg({ scale: 0.96 }),
      size: 1024,
      outPath: path.join(outDir, 'splash-icon.png'),
      opaqueRgb: false,
    })

    // 6. Web Favicon (64x64, RGBA)
    await renderSvgToFile(browser, {
      svg: FULL_ICON_SVG,
      size: 64,
      outPath: path.join(outDir, 'favicon.png'),
      opaqueRgb: false,
    })

    console.log('Generated all Papyrus mobile icon & splash assets successfully.')
  } finally {
    await browser.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
