#!/usr/bin/env node
/**
 * 앱 로고(웃는 두루마리)에서 아이콘 파일을 뽑는다 — rsvg-convert 필요(brew install librsvg)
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
<stop offset="0" stop-color="#3A3A3C"/><stop offset="1" stop-color="#1E1E20"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#sky)"/>`

/** 살짝 기울여 막 펼쳐 든 느낌을 준다 */
const tilt = (shape) => `<g transform="rotate(-8 512 512)">${shape}</g>`

/** 위는 오른쪽, 아래는 왼쪽 끝에 말린 단면이 보인다 */
const roll = (centerY, end, colors = { body: '#FFFFFF', end: '#E9D9B4', hole: '#2C2C2E' }) => {
  const isTop = end === 'right'
  const endX = isTop ? 702 : 322
  return `<rect x="${isTop ? 224 : 244}" y="${centerY - 78}" width="556" height="156" rx="78" fill="${colors.body}"/>
<circle cx="${endX}" cy="${centerY}" r="78" fill="${colors.end}"/><circle cx="${endX}" cy="${centerY}" r="31" fill="${colors.hole}"/>`
}

const SMILE = 'M471 545 A41 41 0 0 0 553 545'

const SCROLL = tilt(`<rect x="300" y="266" width="424" height="492" fill="#FFF6E0"/>
<rect x="300" y="266" width="424" height="104" fill="#E9D9B4"/>
${roll(266, 'right')}${roll(758, 'left')}
<ellipse cx="428" cy="490" rx="31" ry="37" fill="#2C2C2E"/><ellipse cx="596" cy="490" rx="31" ry="37" fill="#2C2C2E"/>
<path d="${SMILE}" fill="none" stroke="#2C2C2E" stroke-width="24" stroke-linecap="round"/>
<circle cx="362" cy="562" r="29" fill="#FFB4A2"/><circle cx="662" cy="562" r="29" fill="#FFB4A2"/>`)

/** 시작 화면의 첫 장면 — 아직 말려 있다 */
const ROLLED = tilt(`${roll(432, 'right')}${roll(592, 'left')}`)

/** 홈 화면 테마 색을 입히는 한 가지 색 로고 — 얼굴과 말린 구멍은 뚫어 둔다 */
const PLAIN = { body: '#fff', end: '#fff', hole: '#000' }
const SINGLE_COLOR = tilt(`<mask id="face"><rect width="1024" height="1024" fill="#fff"/>
<rect x="300" y="344" width="424" height="24" fill="#000"/><rect x="300" y="656" width="424" height="24" fill="#000"/>
<circle cx="702" cy="266" r="34" fill="#000"/><circle cx="322" cy="758" r="34" fill="#000"/>
<ellipse cx="428" cy="490" rx="34" ry="40" fill="#000"/><ellipse cx="596" cy="490" rx="34" ry="40" fill="#000"/>
<path d="${SMILE}" fill="none" stroke="#000" stroke-width="27" stroke-linecap="round"/></mask>
<g mask="url(#face)"><rect x="300" y="266" width="424" height="492" fill="#fff"/>${roll(266, 'right', PLAIN)}${roll(758, 'left', PLAIN)}</g>`)

/** 안드로이드는 가장자리를 잘라 쓰므로 가운데로 줄인다 */
const inset = (shape) =>
  `<g transform="translate(512 512) scale(0.76) translate(-512 -512)">${shape}</g>`

const FILES = {
  'icon.png': [1024, BACKGROUND + SCROLL],
  'favicon.png': [64, BACKGROUND + SCROLL],
  'android-icon-background.png': [1024, BACKGROUND],
  'android-icon-foreground.png': [1024, inset(SCROLL)],
  'android-icon-monochrome.png': [1024, inset(SINGLE_COLOR)],
  'splash-icon.png': [1024, ROLLED],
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
<g clip-path="url(#edge)">${BACKGROUND}${SCROLL}</g>`
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }

if (fs.existsSync(resDir)) {
  for (const [density, scale] of Object.entries(DENSITIES)) {
    const launcher = {
      ic_launcher: [48, clipped(180)],
      ic_launcher_round: [48, clipped(512)],
      ic_launcher_background: [108, BACKGROUND],
      ic_launcher_foreground: [108, inset(SCROLL)],
      ic_launcher_monochrome: [108, inset(SINGLE_COLOR)],
    }
    for (const [name, [size, shapes]] of Object.entries(launcher)) {
      const webp = path.join(resDir, `mipmap-${density}`, `${name}.webp`)
      draw(shapes, size * scale, `${webp}.png`)
      run('cwebp', ['-quiet', '-lossless', `${webp}.png`, '-o', webp])
      fs.rmSync(`${webp}.png`)
    }
    // 288칸 가운데에 app.json의 imageWidth(180)만큼 그린다
    const splash = `<g transform="translate(512 512) scale(${180 / 288}) translate(-512 -512)">${ROLLED}</g>`
    draw(splash, 288 * scale, path.join(resDir, `drawable-${density}`, 'splashscreen_logo.png'))
  }
}
