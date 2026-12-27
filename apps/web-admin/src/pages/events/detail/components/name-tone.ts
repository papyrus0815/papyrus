/**
 * 사진 없는 인물의 글자 동그라미 색 — 이름에서 색상(hue)을 하나 뽑아, 회색 동그라미만 늘어서던 자리를
 * 사람마다 다른 옅은 색으로 가른다. 같은 이름은 어디서나 같은 색이다.
 */
export function nameHue(name: string): number {
  let hash = 0
  for (const character of name) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 3600
  }
  return Math.round(hash / 10) % 360
}

/** styled 안에서 쓰는 글자 동그라미 면·글자색 — 요소에 `--name-hue`를 걸어 둔다 */
export function nameToneCss(mode: 'light' | 'dark'): string {
  return mode === 'dark'
    ? 'background: hsl(var(--name-hue, 220) 45% 55% / 0.22); color: hsl(var(--name-hue, 220) 60% 78%);'
    : 'background: hsl(var(--name-hue, 220) 60% 55% / 0.16); color: hsl(var(--name-hue, 220) 45% 34%);'
}

/** 글자 동그라미에 거는 인라인 스타일 */
export function nameHueStyle(name: string): Record<string, string> {
  return { '--name-hue': String(nameHue(name)) }
}
