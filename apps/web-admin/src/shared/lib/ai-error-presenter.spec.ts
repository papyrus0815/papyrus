import {
  describeAiErrorForUser,
  presentAuditLogRow,
} from './ai-error-presenter'

describe('ai-error-presenter', () => {
  it('선불 크레딧 소진 영문 감사 로그를 기능·대상·한국어 원인·조치 가이드로 분리한다', () => {
    const row = presentAuditLogRow(
      {
        id: 'log-1',
        operation: 'DRAFT_EXTRACT',
        routeKind: 'DETERMINISTIC_GUARD',
        modelName: 'papyrus-event-assist-fallback',
        containsSecretClause: false,
        externalCallBlocked: false,
        piiRedactedCount: 0,
        piiCategories: [],
        promptInjectionDetected: false,
        promptSha256: 'abc',
        latencyMs: 142,
        note: '[사건 등록 도우미 · 오류 폴백] 바이에른 총독 게톨트 죽음 및 아우둘프 취임 · Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing. Learn more at',
        createdAt: '2026-12-07T10:19:01.472Z',
      },
      new Date('2026-12-07T12:00:00.000Z'),
    )

    expect(row.statusKind).toBe('error_fallback')
    expect(row.featureLabel).toBe('사건 등록 도우미')
    expect(row.targetTitle).toBe('바이에른 총독 게톨트 죽음 및 아우둘프 취임')
    expect(row.modelPrimary).toBe('내장 규칙 폴백')
    expect(row.durationLabel).toBe('142ms')
    expect(row.error?.kind).toBe('PREPAYMENT_DEPLETED')
    expect(row.error?.badgeLabel).toBe('선불 크레딧 소진')
    expect(row.error?.headline).toContain('선불 크레딧 잔액이 모두 소진')
    expect(row.error?.actionUrl?.href).toBe('https://ai.studio/projects')
    expect(row.error?.rawDetail).toContain('Your prepayment credits are depleted')
  })

  it('사건 서술 작성 실패(단락 0 · 오류 You exceeded your current quota) 로그에서 빈 카운터를 숨기고 한도 초과 안내를 보여 준다', () => {
    const row = presentAuditLogRow({
      id: 'log-2',
      operation: 'DRAFT_EXTRACT',
      routeKind: 'DETERMINISTIC_GUARD',
      modelName: 'papyrus-narrative-compose-guard',
      containsSecretClause: false,
      externalCallBlocked: false,
      piiRedactedCount: 0,
      piiCategories: [],
      promptInjectionDetected: false,
      promptSha256: 'def',
      latencyMs: 715,
      note: '[사건 서술 배경·전개·여파] 바이에른 총독 게롤트 전사 및 아우둘프 취임 · 단락 0 · 겹침 0 · 미래 0 · 오류 You exceeded your current quota, please check your plan and billing details. For',
      createdAt: '2026-12-07T10:31:11.685Z',
    })

    expect(row.statusKind).toBe('error_failed')
    expect(row.statusLabel).toBe('호출 실패')
    expect(row.featureLabel).toBe('사건 서술 배경·전개·여파')
    expect(row.targetTitle).toBe('바이에른 총독 게롤트 전사 및 아우둘프 취임')
    expect(row.summaryText).toBeNull()
    expect(row.error?.kind).toBe('QUOTA_EXCEEDED')
    expect(row.error?.badgeLabel).toBe('호출 한도 초과')
    expect(row.modelPrimary).toBe('생성 중단 (가드)')
  })

  it('정상 처리된 Gemini 로그를 읽기 쉬운 모델명과 초 단위 시간으로 변환한다', () => {
    const row = presentAuditLogRow({
      id: 'log-3',
      operation: 'DRAFT_EXTRACT',
      routeKind: 'GEMINI_CLOUD',
      modelName: 'gemini-4-hydrogen',
      containsSecretClause: false,
      externalCallBlocked: false,
      piiRedactedCount: 2,
      piiCategories: ['EMAIL'],
      promptInjectionDetected: false,
      promptSha256: 'ghi',
      latencyMs: 10753,
      note: '[사건 등록 도우미] 바이에른 총독 게롤트 전사 및 아우둘프 취임 · 참여국 1건 · 인물 2명',
      createdAt: '2026-12-07T10:29:15.695Z',
    })

    expect(row.statusKind).toBe('success')
    expect(row.modelPrimary).toBe('Gemini 4 Hydrogen')
    expect(row.durationLabel).toBe('10.8초')
    expect(row.featureLabel).toBe('사건 등록 도우미')
    expect(row.targetTitle).toBe('바이에른 총독 게롤트 전사 및 아우둘프 취임')
    expect(row.summaryText).toBe('참여국 1건 · 인물 2명')
    expect(row.piiBadge).toBe('개인정보 2건 마스킹')
    expect(row.error).toBeNull()
  })

  it('describeAiErrorForUser가 래퍼 접두어가 붙은 폴백 메시지도 정확히 분류한다', () => {
    const info = describeAiErrorForUser(
      'AI 모델 호출 실패로 규칙 기반 폴백만 적용했습니다: AI Studio 선불 크레딧 소진 — 연결된 프로젝트의 크레딧 잔액이 0원입니다.',
    )
    expect(info?.kind).toBe('PREPAYMENT_DEPLETED')
    expect(info?.badgeLabel).toBe('선불 크레딧 소진')
  })
  it('백엔드가 해석한 일일·분당·검색 한도 안내를 구분해 "1~2분 뒤" 대신 실제 조치를 보여 준다', () => {
    const daily = describeAiErrorForUser(
      '일일 호출 한도(할당량) 초과 — gemini-4-hydrogen 모델의 무료 등급 하루 요청 한도(20회)를 모두 썼습니다. 몇 분 기다려도 풀리지 않으며, 태평양 시간 자정(한국 시간 오후 4~5시)에 초기화됩니다.',
    )
    expect(daily?.kind).toBe('QUOTA_EXCEEDED')
    expect(daily?.badgeLabel).toBe('일일 한도 소진')
    expect(daily?.headline).toContain('하루 요청 한도(20회)')
    expect(daily?.actionGuide).toContain('기다려도 풀리지 않습니다')

    const perMinute = describeAiErrorForUser(
      '분당 요청 호출 한도(할당량) 초과 — gemini-3.5-flash 모델의 분당 요청 한도(5회)에 도달했습니다. 30초 뒤 다시 시도하거나 다른 모델을 선택해 주세요.',
    )
    expect(perMinute?.badgeLabel).toBe('분당 한도 초과')
    expect(perMinute?.headline).toContain('30초 뒤')

    const search = describeAiErrorForUser(
      '구글 검색 그라운딩 호출 한도(할당량) 초과 — 검색 도구 한도에 도달했습니다.',
    )
    expect(search?.badgeLabel).toBe('검색 한도 초과')

    const freeTierZero = describeAiErrorForUser(
      '무료 등급 미지원 모델/기능 — gemini-4-hydrogen 모델의 무료 등급 할당량이 0입니다.',
    )
    expect(freeTierZero?.kind).toBe('FREE_TIER_UNSUPPORTED')
  })
})
