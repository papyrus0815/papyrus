/**
 * RichTextEditor로 저장한 HTML을 읽기 전용으로 표시할 때 공통 스타일 조각.
 * 읽기 UI는 `@/shared/ui/rich-text-read-view`의 RichTextReadView에서 이 조각들을 조합합니다.
 */
import { css } from 'styled-components'

import { proseHrSmallStyles, proseHrStyles } from './prose-hr'

/** hr 및 에디터에서 삽입하는 .prose-hr 구분선 */
export const richTextReadonlyHorizontalRuleCss = css`
  hr,
  .prose-hr {
    ${proseHrStyles}
  }
  .prose-hr.prose-hr--small {
    ${proseHrSmallStyles}
  }
`

/**
 * 본문 지도 블록 — 구글 지도 퍼가기 iframe(`figure.map-embed`). 에디터와 읽기 뷰가 같은 조각을 쓴다.
 * 이미지 figure는 이미지 폭만큼(fit-content)이지만 지도는 폭 전체 · 16:10.
 */
export const mapEmbedFigureCss = css`
  figure.map-embed {
    display: block;
    width: 100%;
    max-width: 100%;
    margin: 16px 0;
    text-align: left;
  }
  figure.map-embed iframe {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 10;
    border: 0;
    border-radius: 8px;
    background: ${({ theme }) => (theme.mode === 'dark' ? '#202020' : '#efefef')};
  }
  /* 크기 — 작게(가운데 4:3) · 세로로 길게(남북으로 긴 지역, 화면 높이를 넘지 않게) */
  figure.map-embed[data-size='small'] {
    max-width: 520px;
    margin-left: auto;
    margin-right: auto;
  }
  figure.map-embed[data-size='small'] iframe {
    aspect-ratio: 4 / 3;
  }
  figure.map-embed[data-size='tall'] iframe {
    aspect-ratio: 4 / 5;
    max-height: 80vh;
  }
  figure.map-embed figcaption {
    margin-top: 8px;
    font-size: 13px;
    /* 편집 중엔 이미지 캡션(기울임) 규칙을 물려받아 읽기 뷰와 모양이 달랐다 */
    font-style: normal;
    line-height: 1.5;
    text-align: center;
    color: ${({ theme }) => theme.colors.text.tertiary};
  }
`

/** 이미지·캡션·표 (에디터 산출물과 동일한 뷰) */
export const richTextReadonlyMediaAndTablesCss = css`
  figure {
    margin: 12px 0;
    text-align: center;
    max-width: 100%;
  }

  /* 정렬: data-align="left|center|right" — 에디터에서 저장 */
  figure[data-align='left'] {
    display: block;
    margin-left: 0;
    margin-right: auto;
    text-align: left;
  }
  figure[data-align='left'] img {
    margin: 0;
  }
  figure[data-align='right'] {
    display: block;
    margin-left: auto;
    margin-right: 0;
    text-align: right;
  }
  figure[data-align='right'] img {
    margin: 0 0 0 auto;
  }
  figure[data-align='center'] {
    display: block;
    margin-left: auto;
    margin-right: auto;
    text-align: center;
  }

  /* 레거시 데이터 호환: 과거 figure에 aspect-ratio를 박았는데, 읽기 뷰의 figure는
     block(기본)이라 컨테이너 폭만큼 늘어나면서 비율로 강제된 height가 이미지보다
     커져 빈 공간이 생기는 버그가 있었음. figure의 aspect-ratio를 무력화하고
     img가 자체 인라인 width + height: auto + 자연 비율로 그려지도록 함. */
  figure[data-aspect-ratio] {
    aspect-ratio: auto !important;
  }
  figure[data-aspect-ratio] img,
  figure img[data-aspect-ratio],
  img[data-aspect-ratio] {
    height: auto !important;
  }

  figure img {
    max-width: 100%;
    height: auto;
    border-radius: 12px;
    display: block;
    margin: 0 auto;
    cursor: zoom-in;
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark'
        ? '0 4px 12px rgba(0,0,0,0.35)'
        : '0 4px 12px rgba(0, 0, 0, 0.07)'};
  }

  figcaption {
    margin-top: 8px;
    font-size: 13px;
    font-style: italic;
    text-align: center;
    color: ${({ theme }) => theme.colors.text.secondary};
  }

  img {
    max-width: 100%;
    height: auto;
    border-radius: 8px;
    margin: 10px 0;
    display: block;
    box-shadow: ${({ theme }) =>
      theme.mode === 'dark'
        ? '0 4px 12px rgba(0,0,0,0.25)'
        : '0 4px 12px rgba(0, 0, 0, 0.07)'};
  }

  table,
  table.rich-table {
    border-collapse: collapse;
    width: 100%;
    margin: 12px 0;
    font-size: 14px;
    line-height: 1.45;
    border-radius: 8px;
    overflow: hidden;
    border: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark' ? '#2e2e2e' : '#e5e5e5'};
    background: ${({ theme }) =>
      theme.mode === 'dark' ? '#1c1c1c' : '#ffffff'};
  }

  table td,
  table th {
    border: 1px solid
      ${({ theme }) =>
        theme.mode === 'dark' ? '#2a2a2a' : '#eaeaea'};
    padding: 8px 10px;
    min-width: 40px;
    vertical-align: top;
  }

  ${mapEmbedFigureCss}
`

/**
 * 멘션·용어·엔티티 링크 — 에디터(EditorContent)와 읽기 전용 뷰가 *공유*하는 단일 스타일.
 * 편집 화면에서 연결한 모양과 결과물(뷰)이 동일하게 보이도록 한곳에서 정의한다.
 * (과거엔 에디터/뷰가 따로 정의해 인물 멘션·엔티티 링크 모양이 어긋났음 — 드리프트 방지.)
 */
export const richTextEntityLinkStyles = css`
  /* 멘션 스타일 — AI Studio 플랫 뉴트럴 칩 */
  .mention {
    padding: 1px 8px;
    border-radius: 5px;
    font-weight: 500;
    font-size: 13px;
    text-decoration: none;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.045)'};
    border: 1px solid
      ${({ theme }) => (theme.mode === 'dark' ? '#333333' : '#e2e2e2')};
    color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : '#1f1f1f'} !important;

    &:hover {
      background: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)'};
      border-color: ${({ theme }) =>
        theme.mode === 'dark' ? '#484848' : '#cccccc'};
    }
  }

  .term {
    color: ${({ theme }) => theme.colors.text.primary};
    font-weight: 600;
    text-decoration: underline dotted;
    text-underline-offset: 3px;
    cursor: help;
    padding: 0 2px;
    border-radius: 4px;
    &:hover {
      background: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.045)'};
    }
  }

  .entity-link {
    background: ${({ theme }) =>
      theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)'};
    color: ${({ theme }) =>
      theme.mode === 'dark' ? '#f0f0f0' : '#1f1f1f'} !important;
    padding: 1px 7px;
    border-radius: 5px;
    border: 1px solid
      ${({ theme }) => (theme.mode === 'dark' ? '#333333' : '#e0e0e0')};
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease;
    position: relative;
    display: inline-block;
    user-select: none;
    -webkit-user-select: none;
    white-space: nowrap;

    &:hover {
      background: ${({ theme }) =>
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.11)' : 'rgba(0, 0, 0, 0.08)'};
      border-color: ${({ theme }) =>
        theme.mode === 'dark' ? '#4a4a4a' : '#c8c8c8'};
    }
  }
`

/** 읽기 전용 별칭 — 기존 import 호환. 에디터와 동일 스타일을 가리킨다.
 *  단, 🔗 표식은 *편집 어포던스*라 에디터(EditorContent)에서만 추가하고 읽기 뷰엔 미표시. */
export const richTextReadonlyEntityLinksCss = richTextEntityLinkStyles

/**
 * 순서·비순서 목록 — RichTextEditor 본문(`EditorContent`)과 읽기 전용 뷰 동일.
 * 중첩 `ul` 마커(disc → circle → square)까지 맞춤.
 */
export const richTextProseListCss = css`
  ul,
  ol {
    margin: 8px 0;
    padding-left: 28px;
    list-style-position: outside;
  }

  ul {
    list-style-type: disc;
  }

  ol {
    list-style-type: decimal;
  }

  ul ul {
    list-style-type: circle;
    margin-top: 4px;
    margin-bottom: 4px;
  }

  ul ul ul {
    list-style-type: square;
  }

  ol ol {
    list-style-type: lower-alpha;
    margin-top: 4px;
    margin-bottom: 4px;
  }

  ol ol ol {
    list-style-type: lower-roman;
  }

  li {
    margin: 4px 0;
    line-height: 1.55;
  }

  li > ul,
  li > ol {
    margin-top: 4px;
    margin-bottom: 4px;
  }
`

/** 블록 가운데 정렬 — execCommand `justifyCenter`·레거시 align 속성 */
export const richTextBlockAlignCss = css`
  [align='center'] {
    text-align: center;
  }
`
