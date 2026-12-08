import type { AuditLogItem } from '@/shared/api/ai-copilot'
import { SHARED_AI_MODEL_CATALOG } from '@/shared/ui/ai-form-assist-bar/ai-model-preference'

export type AiErrorKind =
  | 'PREPAYMENT_DEPLETED'
  | 'FREE_TIER_UNSUPPORTED'
  | 'QUOTA_EXCEEDED'
  | 'INVALID_API_KEY'
  | 'BILLING_ISSUE'
  | 'SERVER_OVERLOADED'
  | 'TIMEOUT'
  | 'OUTPUT_TRUNCATED'
  | 'MODEL_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'SECRET_BLOCKED'
  | 'NOT_CONFIGURED'
  | 'UNKNOWN_ERROR'

export interface AiErrorPresentation {
  kind: AiErrorKind
  badgeLabel: string
  severity: 'danger' | 'warn'
  headline: string
  actionGuide: string
  actionUrl?: {
    label: string
    href: string
  }
  rawDetail: string | null
}

const OP_LABEL_KO: Record<string, string> = {
  DOCUMENT_PARSE: '문서 구조 분석',
  DRAFT_EXTRACT: '초안 작성 · 추출',
  RAG_QUERY: '사료 질의',
  TIME_BRIEFING: '연도 기준 질의',
  AGENT_REVIEW: '기록 무결성 점검',
  COMMIT_DRAFT: '초안 일괄 등록',
  VECTOR_SYNC: '검색 색인 갱신',
  BENCHMARK_EVAL: '검색 품질 진단',
}

const INTERNAL_ENGINE_LABEL_KO: Record<string, { label: string; sub: string }> = {
  'papyrus-clause-ast-parser': {
    label: '내장 구문 분석기',
    sub: '규칙 엔진',
  },
  'papyrus-ast-deterministic-extractor': {
    label: '내장 조항 추출기',
    sub: '규칙 엔진',
  },
  'papyrus-ast-statute-parser': {
    label: '내장 법령 분석기',
    sub: '규칙 엔진',
  },
  'papyrus-ast-treaty-parser': {
    label: '내장 조약 분석기',
    sub: '규칙 엔진',
  },
  'papyrus-ablation-evaluator': {
    label: '내장 검색 평가기',
    sub: '벤치마크',
  },
  'papyrus-compliance-audit-agent': {
    label: '내장 기록 점검기',
    sub: '규칙 점검',
  },
  'papyrus-extractive-citation-guard': {
    label: '내장 사료 발췌기',
    sub: '직접 발췌',
  },
}

function stripKnownWrapperPrefix(raw: string): string {
  return raw
    .trim()
    .replace(/^AI\s*모델\s*호출\s*실패로\s*규칙\s*기반\s*폴백만\s*적용했습니다:\s*/i, '')
    .replace(/^AI\s*호출\s*실패:\s*/i, '')
    .replace(/^오류\s+/i, '')
    .trim()
}

function hasEnglishTechnicalDetail(text: string): boolean {
  return /[a-zA-Z]{4,}\s+[a-zA-Z]{3,}/.test(text)
}

/** 백엔드 안내문 `제목 — 본문`에서 본문만 꺼낸다(구분자가 없으면 null) */
function extractBackendGuideBody(text: string): string | null {
  const separatorIndex = text.indexOf(' — ')
  if (separatorIndex < 0) return null
  const body = text.slice(separatorIndex + 3).trim()
  return body || null
}

/**
 * 백엔드가 Google 할당량 상세(일일/분당/검색 한도, 한도 수, 재시도 대기)를 해석해 보낸 안내문이면
 * 일반 "1~2분 뒤 다시" 대신 실제 원인에 맞는 제목·조치를 돌려준다.
 */
function describeQuotaDetail(
  cleaned: string,
): Pick<AiErrorPresentation, 'badgeLabel' | 'headline' | 'actionGuide'> | null {
  const body = extractBackendGuideBody(cleaned)
  if (cleaned.startsWith('일일 호출 한도')) {
    return {
      badgeLabel: '일일 한도 소진',
      headline: body ?? '오늘 쓸 수 있는 API 호출 한도를 모두 썼습니다.',
      actionGuide:
        '몇 분 기다려도 풀리지 않습니다. 다른 모델을 선택하거나, 한도 초기화(한국 시간 오후 4~5시) 뒤 다시 시도하거나, AI Studio 결제를 연동해 주세요.',
    }
  }
  if (/^분당 .*호출 한도/.test(cleaned)) {
    return {
      badgeLabel: '분당 한도 초과',
      headline: body ?? '분당 API 호출 한도에 도달했습니다.',
      actionGuide:
        '안내된 시간만큼 기다린 뒤 다시 실행하거나, 다른 모델을 선택해 시도해 보세요.',
    }
  }
  if (cleaned.startsWith('구글 검색 그라운딩 호출 한도')) {
    return {
      badgeLabel: '검색 한도 초과',
      headline: body ?? '구글 검색 그라운딩 도구의 호출 한도에 도달했습니다.',
      actionGuide:
        '잠시 후 다시 실행하면 검색 없이 일반 생성으로 진행됩니다. 검색 근거가 꼭 필요하면 한도가 풀린 뒤 다시 시도해 주세요.',
    }
  }
  return null
}

/**
 * 영문 Google API 오류 또는 백엔드 에러 문자열을 사용자가 바로 이해하고 조치할 수 있는 구조로 변환한다.
 */
export function describeAiErrorForUser(
  rawInput: string | null | undefined,
): AiErrorPresentation | null {
  const trimmed = (rawInput ?? '').trim()
  if (!trimmed) return null

  const cleaned = stripKnownWrapperPrefix(trimmed)
  const lower = cleaned.toLowerCase()
  const rawDetail = hasEnglishTechnicalDetail(cleaned) ? cleaned : null

  if (
    lower.includes('prepayment credits are depleted') ||
    (lower.includes('prepayment') && lower.includes('depleted')) ||
    cleaned.includes('선불 크레딧 소진')
  ) {
    return {
      kind: 'PREPAYMENT_DEPLETED',
      badgeLabel: '선불 크레딧 소진',
      severity: 'danger',
      headline:
        '연결된 Google AI Studio 프로젝트의 선불 크레딧 잔액이 모두 소진되었습니다.',
      actionGuide:
        'AI Studio에서 크레딧을 충전하거나, 결제가 연결되지 않은 무료(Free tier) 프로젝트에서 새 API 키를 발급받아 교체해 주세요.',
      actionUrl: {
        label: 'AI Studio 프로젝트 · 결제 관리',
        href: 'https://ai.studio/projects',
      },
      rawDetail,
    }
  }

  if (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    cleaned.includes('유효하지 않은 API 키')
  ) {
    return {
      kind: 'INVALID_API_KEY',
      badgeLabel: 'API 키 오류',
      severity: 'danger',
      headline: '서버에 설정된 GEMINI_API_KEY가 잘못되었거나 만료되었습니다.',
      actionGuide:
        'Google AI Studio에서 API 키 상태를 확인한 뒤 환경 설정(.env.development)의 GEMINI_API_KEY를 갱신해 주세요.',
      actionUrl: {
        label: 'AI Studio API 키 확인',
        href: 'https://aistudio.google.com/apikey',
      },
      rawDetail,
    }
  }

  if (
    cleaned.includes('GEMINI_API_KEY가 설정되지 않') ||
    cleaned.includes('AI 모델이 설정되지 않')
  ) {
    return {
      kind: 'NOT_CONFIGURED',
      badgeLabel: 'API 키 미설정',
      severity: 'danger',
      headline: '서버에 Gemini API 키가 아직 설정되지 않았습니다.',
      actionGuide:
        '환경 설정 파일(.env 또는 .env.development)에 GEMINI_API_KEY를 등록해 주세요.',
      actionUrl: {
        label: '무료 API 키 발급',
        href: 'https://aistudio.google.com/apikey',
      },
      rawDetail: null,
    }
  }

  if (
    cleaned.includes('비밀 조항') ||
    cleaned.includes('비밀조항') ||
    cleaned.includes('외부 AI로 보내지 않습니다')
  ) {
    return {
      kind: 'SECRET_BLOCKED',
      badgeLabel: '비밀조항 차단',
      severity: 'warn',
      headline: '비밀 조항이 포함된 문서는 보안 정책상 외부 클라우드 AI로 전송하지 않습니다.',
      actionGuide:
        '기밀 표기를 해제하거나 내부 규칙 기반 추출 결과를 그대로 검토해 주세요.',
      rawDetail: null,
    }
  }

  if (
    (lower.includes('limit: 0') &&
      (lower.includes('free_tier') || lower.includes('free tier'))) ||
    cleaned.includes('무료 등급 미지원') ||
    cleaned.includes('무료 등급) 할당량이 0')
  ) {
    return {
      kind: 'FREE_TIER_UNSUPPORTED',
      badgeLabel: '무료 등급 미지원',
      severity: 'warn',
      headline:
        '선택한 고성능 모델(또는 검색 기능)은 현재 무료 등급 API 키에서 할당량이 0입니다.',
      actionGuide:
        '무료 호출이 지원되는 Gemini 3.5 Flash / Gemini 3 Flash 모델로 변경하거나 AI Studio 결제를 연동해 주세요.',
      actionUrl: {
        label: 'AI Studio 할당량 확인',
        href: 'https://ai.dev/rate-limit',
      },
      rawDetail,
    }
  }

  if (
    lower.includes('billing account') ||
    lower.includes('billing must be enabled') ||
    cleaned.includes('결제 계정 확인 필요')
  ) {
    return {
      kind: 'BILLING_ISSUE',
      badgeLabel: '결제 설정 확인',
      severity: 'danger',
      headline: '연결된 Google Cloud / AI Studio 결제 계정 상태에 문제가 있습니다.',
      actionGuide:
        'AI Studio에서 결제 수단 상태를 확인하거나 무료(Free tier) 프로젝트의 API 키로 교체해 주세요.',
      actionUrl: {
        label: 'AI Studio 프로젝트 관리',
        href: 'https://ai.studio/projects',
      },
      rawDetail,
    }
  }

  if (
    lower.includes('exceeded your current quota') ||
    lower.includes('quota exceeded') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('http 429') ||
    cleaned.includes('호출 한도(할당량) 초과') ||
    cleaned.includes('호출 한도에 도달')
  ) {
    const quotaDetail = describeQuotaDetail(cleaned)
    if (quotaDetail) {
      return {
        kind: 'QUOTA_EXCEEDED',
        severity: 'warn',
        actionUrl: {
          label: '현재 사용량 · 한도 보기',
          href: 'https://ai.dev/rate-limit',
        },
        rawDetail,
        ...quotaDetail,
      }
    }
    return {
      kind: 'QUOTA_EXCEEDED',
      badgeLabel: '호출 한도 초과',
      severity: 'warn',
      headline: '분당 또는 일일 API 호출 할당량(Rate Limit)을 초과했습니다.',
      actionGuide:
        '1~2분 뒤 다시 실행하거나 다른 모델(Gemini 3.5 Flash / Flash Lite)을 선택해 보세요. 그래도 계속 막히면 일일 한도 소진이나 결제 문제일 수 있으니 아래 사용량 화면에서 확인해 주세요.',
      actionUrl: {
        label: '현재 사용량 · 한도 보기',
        href: 'https://ai.dev/rate-limit',
      },
      rawDetail,
    }
  }

  if (
    lower.includes('experiencing high demand') ||
    lower.includes('overloaded') ||
    lower.includes('service unavailable') ||
    lower.includes('http 503') ||
    cleaned.includes('서버 일시 혼잡')
  ) {
    return {
      kind: 'SERVER_OVERLOADED',
      badgeLabel: 'Google 서버 혼잡',
      severity: 'warn',
      headline:
        'Google Gemini 서버에 요청이 몰려 일시적으로 응답이 지연되었습니다 (503).',
      actionGuide:
        '파피루스나 API 키 오류는 아닙니다. 잠시 후 다시 실행하거나 Gemini 3.5 Flash 모델로 재시도해 주세요.',
      rawDetail,
    }
  }

  if (
    lower.includes('timeout:') ||
    lower.includes('aborted') ||
    lower.includes('http 504') ||
    cleaned.includes('응답 시간 초과') ||
    cleaned.includes('응답이 지연되어')
  ) {
    return {
      kind: 'TIMEOUT',
      badgeLabel: '응답 시간 초과',
      severity: 'warn',
      headline: 'AI 모델 응답이 제한 시간 안에 도착하지 않았습니다.',
      actionGuide:
        '입력 원문을 조금 줄이거나 응답이 빠른 모델(Gemini 3.5 Flash / Flash Lite)로 다시 시도해 주세요.',
      rawDetail,
    }
  }

  if (
    lower.includes('max_tokens') ||
    lower.includes('json_truncated') ||
    cleaned.includes('응답 길이 한도 초과') ||
    cleaned.includes('중간에 잘리거나') ||
    cleaned.includes('JSON 파싱 실패') ||
    cleaned.includes('응답을 읽지 못했습니다')
  ) {
    return {
      kind: 'OUTPUT_TRUNCATED',
      badgeLabel: '응답 절단 · 형식 오류',
      severity: 'warn',
      headline: '생성 분량이 길어 AI 응답이 중간에 잘렸거나 형식이 어긋났습니다.',
      actionGuide:
        '다시 한 번 실행하거나 출력 안정성이 높은 Gemini 3.5 Flash 모델로 재시도해 주세요.',
      rawDetail,
    }
  }

  if (
    lower.includes('no longer available') ||
    lower.includes('not found') ||
    lower.includes('http 404') ||
    cleaned.includes('없는 모델(404)')
  ) {
    return {
      kind: 'MODEL_UNAVAILABLE',
      badgeLabel: '모델 지원 종료',
      severity: 'warn',
      headline: '선택한 AI 모델을 찾을 수 없거나 지원이 종료되었습니다.',
      actionGuide:
        '모델 선택 메뉴에서 Gemini 3.5 Flash 등 기본 추천 모델로 변경해 주세요.',
      rawDetail,
    }
  }

  if (
    lower.includes('permission denied') ||
    lower.includes('caller does not have permission') ||
    lower.includes('http 403') ||
    cleaned.includes('접근 권한 거부')
  ) {
    return {
      kind: 'PERMISSION_DENIED',
      badgeLabel: '접근 권한 거부',
      severity: 'danger',
      headline: '현재 API 키에 해당 AI 모델 또는 기능 호출 권한이 없습니다.',
      actionGuide:
        'AI Studio 프로젝트 권한 설정을 확인하거나 새 프로젝트에서 발급한 API 키로 교체해 주세요.',
      actionUrl: {
        label: 'AI Studio 프로젝트 확인',
        href: 'https://ai.studio/projects',
      },
      rawDetail,
    }
  }

  return {
    kind: 'UNKNOWN_ERROR',
    badgeLabel: '호출 오류',
    severity: 'danger',
    headline: cleaned,
    actionGuide:
      '잠시 후 다시 시도해 보시고, 같은 문제가 반복되면 다른 모델을 선택하거나 API 키 상태를 확인해 주세요.',
    rawDetail: null,
  }
}

export type AuditRowStatusKind =
  | 'success'
  | 'error_fallback'
  | 'error_failed'
  | 'secret_blocked'

export interface PresentedAuditLogRow {
  id: string
  statusKind: AuditRowStatusKind
  statusLabel: string
  timeMain: string
  timeSub: string | null
  featureLabel: string
  targetTitle: string | null
  summaryText: string | null
  fallbackOutcomeNote: string | null
  modelPrimary: string
  modelSecondary: string | null
  durationLabel: string
  piiBadge: string | null
  error: AiErrorPresentation | null
}

export function formatAuditLatency(latencyMs: number): string {
  if (!Number.isFinite(latencyMs) || latencyMs < 0) return '-'
  if (latencyMs < 1000) return `${Math.round(latencyMs)}ms`
  return `${(latencyMs / 1000).toFixed(1)}초`
}

export function formatAuditTimestamp(
  isoString: string,
  nowDate: Date = new Date(),
): { main: string; sub: string | null } {
  const dt = new Date(isoString)
  if (Number.isNaN(dt.getTime())) {
    return { main: isoString, sub: null }
  }
  const sameDay =
    dt.getFullYear() === nowDate.getFullYear() &&
    dt.getMonth() === nowDate.getMonth() &&
    dt.getDate() === nowDate.getDate()

  const timeStr = dt.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  if (sameDay) {
    return { main: timeStr, sub: '오늘' }
  }
  const month = String(dt.getMonth() + 1).padStart(2, '0')
  const day = String(dt.getDate()).padStart(2, '0')
  return {
    main: timeStr,
    sub: `${month}.${day}`,
  }
}

function presentModelLabel(
  modelName: string,
  statusKind: AuditRowStatusKind,
): { primary: string; secondary: string | null } {
  if (INTERNAL_ENGINE_LABEL_KO[modelName]) {
    const entry = INTERNAL_ENGINE_LABEL_KO[modelName]
    return { primary: entry.label, secondary: entry.sub }
  }
  if (modelName.startsWith('local:')) {
    return {
      primary: '내부 로컬 LLM',
      secondary: modelName.replace(/^local:/, ''),
    }
  }
  if (modelName.endsWith('-fallback')) {
    return {
      primary: '내장 규칙 폴백',
      secondary: 'AI 미응답 대체',
    }
  }
  if (modelName.endsWith('-guard')) {
    return {
      primary:
        statusKind === 'error_failed' || statusKind === 'error_fallback'
          ? '생성 중단 (가드)'
          : '내장 검증 가드',
      secondary:
        statusKind === 'error_failed' || statusKind === 'error_fallback'
          ? 'AI 응답 없음'
          : '규칙 처리',
    }
  }
  const matched = SHARED_AI_MODEL_CATALOG.find((item) => item.id === modelName)
  const friendly = matched ? matched.label : modelName
  return {
    primary: friendly,
    secondary: friendly !== modelName ? modelName : null,
  }
}

/**
 * 감사 로그의 note 문자열(`[기능명 · 오류 폴백] 대상명 · 상세...`)에서 기능, 대상, 결과, 오류 원문을 분리한다.
 */
function parseAuditNoteStructure(rawNote: string | null | undefined): {
  bracketFeature: string | null
  isBracketFallback: boolean
  targetTitle: string | null
  normalDetail: string | null
  rawErrorPart: string | null
} {
  const note = (rawNote ?? '').trim()
  if (!note) {
    return {
      bracketFeature: null,
      isBracketFallback: false,
      targetTitle: null,
      normalDetail: null,
      rawErrorPart: null,
    }
  }

  let rest = note
  let bracketFeature: string | null = null
  let isBracketFallback = false

  const bracketMatch = /^\[([^\]]+)\]\s*(.*)$/s.exec(rest)
  if (bracketMatch) {
    const rawInside = bracketMatch[1].trim()
    rest = bracketMatch[2].trim()
    if (/오류\s*폴백/.test(rawInside)) {
      isBracketFallback = true
      bracketFeature =
        rawInside.replace(/\s*·\s*오류\s*폴백\s*/g, '').trim() || rawInside
    } else {
      bracketFeature = rawInside
    }
  }

  // 패턴 A: `[사건 등록 도우미 · 오류 폴백] 사건 제목 · 에러 메시지...`
  if (isBracketFallback) {
    const sepIdx = rest.indexOf(' · ')
    if (sepIdx >= 0) {
      return {
        bracketFeature,
        isBracketFallback: true,
        targetTitle: rest.slice(0, sepIdx).trim() || null,
        normalDetail: null,
        rawErrorPart: rest.slice(sepIdx + 3).trim() || null,
      }
    }
    return {
      bracketFeature,
      isBracketFallback: true,
      targetTitle: null,
      normalDetail: null,
      rawErrorPart: rest || null,
    }
  }

  // 패턴 B: `[사건 서술 배경·전개·여파] 제목 · 단락 0 · 겹침 0 · 미래 0 · 오류 You exceeded...`
  const inlineErrMatch = /^(.*?)\s*·\s*오류[:\s]+(.+)$/s.exec(rest)
  if (inlineErrMatch) {
    const beforeError = inlineErrMatch[1].trim()
    const errorPart = inlineErrMatch[2].trim()
    const segments = beforeError
      .split(' · ')
      .map((seg) => seg.trim())
      .filter(Boolean)
    const targetTitle = bracketFeature && segments.length > 0 ? segments[0] : null
    const statsSegments = (targetTitle ? segments.slice(1) : segments).filter(
      // 모두 0인 빈 카운터(`단락 0 · 겹침 0 · 미래 0`)는 오류 시 불필요한 소음이므로 숨긴다
      (seg) => !/^(단락|겹침|미래|진영|배정)\s*0$/.test(seg),
    )
    return {
      bracketFeature,
      isBracketFallback: false,
      targetTitle,
      normalDetail: statsSegments.length > 0 ? statsSegments.join(' · ') : null,
      rawErrorPart: errorPart || null,
    }
  }

  // 패턴 C: 정상 완료 로그 (`[사건 등록 도우미] 제목 · 참여국 1건 · 인물 2명` 또는 `검색 근거 5건 · 그래프 2건`)
  if (bracketFeature) {
    const sepIdx = rest.indexOf(' · ')
    if (sepIdx >= 0) {
      return {
        bracketFeature,
        isBracketFallback: false,
        targetTitle: rest.slice(0, sepIdx).trim() || null,
        normalDetail: rest.slice(sepIdx + 3).trim() || null,
        rawErrorPart: null,
      }
    }
    return {
      bracketFeature,
      isBracketFallback: false,
      targetTitle: rest || null,
      normalDetail: null,
      rawErrorPart: null,
    }
  }

  return {
    bracketFeature: null,
    isBracketFallback: false,
    targetTitle: null,
    normalDetail: rest,
    rawErrorPart: null,
  }
}

export function presentAuditLogRow(
  logItem: AuditLogItem,
  nowDate: Date = new Date(),
): PresentedAuditLogRow {
  const parsed = parseAuditNoteStructure(logItem.note)
  const isDeterministicError =
    logItem.routeKind === 'DETERMINISTIC_GUARD' &&
    (parsed.isBracketFallback ||
      Boolean(parsed.rawErrorPart) ||
      logItem.modelName.endsWith('-fallback'))

  const hasError =
    !logItem.externalCallBlocked &&
    (isDeterministicError ||
      parsed.isBracketFallback ||
      Boolean(parsed.rawErrorPart))

  const isFallbackApplied =
    hasError &&
    (parsed.isBracketFallback || logItem.modelName.endsWith('-fallback'))

  const statusKind: AuditRowStatusKind = logItem.externalCallBlocked
    ? 'secret_blocked'
    : hasError
      ? isFallbackApplied
        ? 'error_fallback'
        : 'error_failed'
      : 'success'

  const errorPresentation = hasError
    ? describeAiErrorForUser(
        parsed.rawErrorPart ?? logItem.note ?? 'AI 모델 호출에 실패했습니다.',
      )
    : null

  const statusLabel =
    statusKind === 'secret_blocked'
      ? '비밀조항 보호'
      : statusKind === 'error_fallback'
        ? '오류 · 기본값 폴백'
        : statusKind === 'error_failed'
          ? '호출 실패'
          : '정상 완료'

  const time = formatAuditTimestamp(logItem.createdAt, nowDate)
  const modelInfo = presentModelLabel(logItem.modelName, statusKind)

  const featureLabel =
    parsed.bracketFeature ??
    OP_LABEL_KO[logItem.operation] ??
    logItem.operation

  const fallbackOutcomeNote =
    statusKind === 'error_fallback'
      ? 'AI 응답 대신 입력한 제목·연도 기준 기본값만 임시로 채웠습니다.'
      : statusKind === 'error_failed'
        ? '초안이 생성되지 않아 기존 입력값은 변경되지 않았습니다.'
        : null

  const piiBadge =
    logItem.piiRedactedCount > 0
      ? `개인정보 ${logItem.piiRedactedCount}건 마스킹`
      : null

  return {
    id: logItem.id,
    statusKind,
    statusLabel,
    timeMain: time.main,
    timeSub: time.sub,
    featureLabel,
    targetTitle: parsed.targetTitle,
    summaryText: parsed.normalDetail,
    fallbackOutcomeNote,
    modelPrimary: modelInfo.primary,
    modelSecondary: modelInfo.secondary,
    durationLabel: formatAuditLatency(logItem.latencyMs),
    piiBadge,
    error: errorPresentation,
  }
}
