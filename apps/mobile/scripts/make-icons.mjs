#!/usr/bin/env node
/**
 * 앱 로고(세 가닥 P)에서 아이콘 파일을 뽑는다 — rsvg-convert 필요(brew install librsvg)
 *   node ./scripts/make-icons.mjs
 * 도형을 바꾸면 화면에 그리는 src/shared/ui/papyrus-mark.tsx도 같이 바꾼다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const imagesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../assets/images',
)

const BACKGROUND = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#323234"/><stop offset="1" stop-color="#1A1A1C"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#sky)"/>`

const MARK = `<path d="M284 836V200H536A240 240 0 0 1 536 680H524V626H536A186 186 0 0 0 536 254H338V782ZM364 756V280H536A160 160 0 0 1 536 600H524V546H536A106 106 0 0 0 536 334H418V702ZM444 676V360H536A80 80 0 0 1 536 520H524V466H536A26 26 0 0 0 536 414H498V622Z" fill="#FFFFFF"/>`

/** 안드로이드는 가장자리를 잘라 쓰므로 가운데로 줄인다 */
const inset = (shape) =>
  `<g transform="translate(512 512) scale(0.76) translate(-512 -512)">${shape}</g>`

const FILES = {
  'icon.png': [1024, BACKGROUND + MARK],
  'favicon.png': [64, BACKGROUND + MARK],
  'android-icon-background.png': [1024, BACKGROUND],
  'android-icon-foreground.png': [1024, inset(MARK)],
  'android-icon-monochrome.png': [1024, inset(MARK)],
  'splash-icon.png': [1024, MARK],
}

const svgOf = (shapes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${shapes}</svg>`

function run(command, args, input) {
  const result = spawnSync(command, args, { input, stdio: ['pipe', 'inherit', 'inherit'] })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const draw = (shapes, size, outFile) =>
  run('rsvg-convert', ['-w', String(size), '-o', outFile], svgOf(shapes))

for (const [fileName, [size, shapes]] of Object.entries(FILES)) {
  draw(shapes, size, path.join(imagesDir, fileName))
}

// 이미 만들어 둔 android 폴더는 빌드할 때 그림을 다시 뽑지 않아 직접 갈아 끼운다 (cwebp 필요)
const resDir = path.resolve(imagesDir, '../../android/app/src/main/res')
const clipped = (radius) =>
  `<clipPath id="edge"><rect width="1024" height="1024" rx="${radius}"/></clipPath>
<g clip-path="url(#edge)">${BACKGROUND}${MARK}</g>`
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }

if (fs.existsSync(resDir)) {
  for (const [density, scale] of Object.entries(DENSITIES)) {
    const launcher = {
      ic_launcher: [48, clipped(180)],
      ic_launcher_round: [48, clipped(512)],
      ic_launcher_background: [108, BACKGROUND],
      ic_launcher_foreground: [108, inset(MARK)],
      ic_launcher_monochrome: [108, inset(MARK)],
    }
    for (const [name, [size, shapes]] of Object.entries(launcher)) {
      const webp = path.join(resDir, `mipmap-${density}`, `${name}.webp`)
      draw(shapes, size * scale, `${webp}.png`)
      run('cwebp', ['-quiet', '-lossless', `${webp}.png`, '-o', webp])
      fs.rmSync(`${webp}.png`)
    }
    // 288칸 가운데에 app.json의 imageWidth(180)만큼 그린다
    const splash = `<g transform="translate(512 512) scale(${180 / 288}) translate(-512 -512)">${MARK}</g>`
    draw(splash, 288 * scale, path.join(resDir, `drawable-${density}`, 'splashscreen_logo.png'))
  }
}
