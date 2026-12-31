#!/usr/bin/env node
/**
 * 앱 로고(웃는 두루마리)에서 아이콘 파일을 뽑는다 — rsvg-convert 필요(brew install librsvg)
 *   node ./scripts/make-icons.mjs
 * 도형을 바꾸면 화면에 그리는 src/shared/ui/papyrus-mark.tsx도 같이 바꾼다.
 */
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const imagesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../assets/images',
)

const BACKGROUND = `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#7578FF"/><stop offset="1" stop-color="#5659E8"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#sky)"/>`

const roll = (centerY, fill = '#FFFFFF') =>
  `<rect x="202" y="${centerY - 62}" width="620" height="124" rx="62" fill="${fill}"/>`

const SCROLL = `<rect x="292" y="258" width="440" height="508" fill="#FFF6E0"/>
${roll(258)}${roll(766)}
<circle cx="426" cy="488" r="31" fill="#34378F"/><circle cx="598" cy="488" r="31" fill="#34378F"/>
<path d="M462 552 A50 50 0 0 0 562 552" fill="none" stroke="#34378F" stroke-width="24" stroke-linecap="round"/>
<circle cx="362" cy="562" r="30" fill="#FFB4A2"/><circle cx="662" cy="562" r="30" fill="#FFB4A2"/>`

/** 시작 화면의 첫 장면 — 아직 말려 있다 */
const ROLLED = `<rect x="292" y="442" width="440" height="140" fill="#FFF6E0"/>${roll(442)}${roll(582)}`

/** 홈 화면 테마 색을 입히는 한 가지 색 로고 — 얼굴은 뚫어 둔다 */
const SINGLE_COLOR = `<mask id="face"><rect width="1024" height="1024" fill="#fff"/>
<rect x="292" y="320" width="440" height="22" fill="#000"/><rect x="292" y="682" width="440" height="22" fill="#000"/>
<circle cx="426" cy="488" r="34" fill="#000"/><circle cx="598" cy="488" r="34" fill="#000"/>
<path d="M462 552 A50 50 0 0 0 562 552" fill="none" stroke="#000" stroke-width="26" stroke-linecap="round"/></mask>
<g mask="url(#face)"><rect x="292" y="258" width="440" height="508" fill="#fff"/>${roll(258)}${roll(766)}</g>`

/** 안드로이드는 가장자리를 잘라 쓰므로 가운데로 줄인다 */
const inset = (shape) =>
  `<g transform="translate(512 512) scale(0.67) translate(-512 -512)">${shape}</g>`

const FILES = {
  'icon.png': [1024, BACKGROUND + SCROLL],
  'favicon.png': [64, BACKGROUND + SCROLL],
  'android-icon-background.png': [1024, BACKGROUND],
  'android-icon-foreground.png': [1024, inset(SCROLL)],
  'android-icon-monochrome.png': [1024, inset(SINGLE_COLOR)],
  'splash-icon.png': [1024, ROLLED],
}

for (const [fileName, [size, shapes]] of Object.entries(FILES)) {
  const result = spawnSync(
    'rsvg-convert',
    ['-w', String(size), '-o', path.join(imagesDir, fileName)],
    {
      input: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${shapes}</svg>`,
      stdio: ['pipe', 'inherit', 'inherit'],
    },
  )
  if (result.status !== 0) process.exit(result.status ?? 1)
}
