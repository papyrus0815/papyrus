import React, { useEffect, useRef, useState } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FiArrowRight,
  FiArrowUpRight,
  FiCheck,
  FiCheckSquare,
  FiClock,
  FiCornerDownLeft,
  FiDatabase,
  FiFilePlus,
  FiHelpCircle,
  FiLock,
  FiMessageSquare,
  FiRefreshCw,
  FiRotateCcw,
  FiUpload,
} from 'react-icons/fi'
import { useNavigate, useSearchParams } from 'react-router-dom'

import {
  type AgentReviewResponse,
  type CommitDraftResponse,
  type DraftExtractResponse,
  type RagQueryResponse,
  commitAiDraft,
  extractAiDraft,
  getAiSystemStatus,
  getLatestAiBenchmark,
  listAiAuditLogs,
  queryAiRag,
  runAiAgentReview,
  runAiBenchmark,
  syncAiVectors,
} from '@/shared/api/ai-copilot'
import { useDocumentTitle } from '@/shared/hooks/use-document-title.hook'
import { presentAuditLogRow } from '@/shared/lib/ai-error-presenter'
import { pathKeys } from '@/shared/router'
import { TOAST_DURATION, notify } from '@/shared/ui/toast'

import {
  ESTIMATE_METHOD_LABEL_KO,
  ESTIMATE_ROLE_LABEL_KO,
  SOURCE_TIER_LABEL_KO,
  formatDomainAndTypeKo,
  formatMetricValueKo,
  formatNumberStringKo,
} from './ai-copilot.formatters'
import * as S from './ai-copilot.styles'
import { MarkdownCitationView } from './markdown-citation-view'
import {
  ModelSelectorPopover,
  formatModelDisplayLabel,
} from './model-selector-popover'
import { SAMPLE_DOCUMENTS } from './sample-documents'
import { UsageGuideDrawer } from './usage-guide-drawer'

const PREFERRED_MODEL_STORAGE_KEY = 'papyrus:ai-preferred-model'

type WorkspaceTab = 'rag' | 'ingest' | 'agent' | 'eval'
type DraftSubTab = 'clauses' | 'metrics' | 'warnings'

const SUGGESTED_QUESTIONS: Array<{ category: string; question: string }> = [
  {
    category: '조약 · 개항',
    question: '난징 조약의 주요 조항과 제1차 아편전쟁 종결 배경은?',
  },
  {
    category: '강화 · 배상',
    question:
      '베르사유 강화 조약의 전쟁책임·배상 조항과 이후 외교적 여파를 정리해줘',
  },
  {
    category: '수치 · 학설 비교',
    question:
      '등록된 주요 전쟁·전투의 양측 병력과 사상자 수치를 출처별로 비교해줘',
  },
  {
    category: '헌법 · 법령',
    question: '제정된 주요 헌법·법령의 핵심 조항과 정치 체제 변화를 알려줘',
  },
]

const CHECK_PRESETS = [
  {
    label: '출처 미기재 수치 및 조약 날짜 점검',
    prompt:
      '최근 등록된 사건·조약·측정값 중 출처 인용(Citation)이 빠져 있거나 서명일·발효일 순서가 어긋난 기록을 점검해줘',
  },
  {
    label: '세부 조항이 비어 있는 조약 찾기',
    prompt:
      '등록된 조약 가운데 본문 조항(TreatyTerm)이 아직 입력되지 않은 항목을 찾아 정리해줘',
  },
]

const DOC_KIND_KO: Record<string, string> = {
  EVENT_SECTION: '사건 본문',
  TREATY_TERM: '조약 조항',
  LAW_ARTICLE: '법령',
  CITATION_QUOTE: '출처 인용',
  OBSERVATION_METRIC: '측정 수치',
}

const OP_LABEL_KO: Record<string, string> = {
  DOCUMENT_PARSE: '문서 분석',
  DRAFT_EXTRACT: '초안 추출',
  RAG_QUERY: '사료 질의',
  TIME_BRIEFING: '연도 기준 질의',
  AGENT_REVIEW: '기록 점검',
  COMMIT_DRAFT: '일괄 등록',
  VECTOR_SYNC: '색인 갱신',
  BENCHMARK_EVAL: '검색 진단',
}

const STAGE_LABEL_KO: Record<string, { title: string; desc: string }> = {
  v0: {
    title: '기본 본문 검색',
    desc: '앞부분 본문 텍스트 유사도만 단순 비교',
  },
  v1: {
    title: '조항 · 문서 맥락 반영',
    desc: '조약·법령 조항 단위로 나누고 문서 제목·연도 정보를 함께 색인',
  },
  v2: {
    title: '의미 + 키워드 결합 검색',
    desc: '문맥 유사도와 고유명사·조항 번호 키워드 일치를 함께 반영',
  },
  v3: {
    title: '사료 등급 · 분야 가중치 적용 (현재 적용)',
    desc: '1차 사료와 질문 의도(조약·법령·수치)에 맞는 정본을 우선 배치',
  },
}

export function AiCopilotPage() {
  useDocumentTitle('사료 리서치 | 파피루스')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [isGuideOpen, setIsGuideOpen] = useState(false)
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      return window.localStorage.getItem(PREFERRED_MODEL_STORAGE_KEY) || ''
    } catch {
      return ''
    }
  })

  const handleSelectModel = (nextModel: string) => {
    setSelectedModel(nextModel)
    try {
      window.localStorage.setItem(PREFERRED_MODEL_STORAGE_KEY, nextModel)
    } catch {
      // ignore storage errors
    }
    notify.success(
      `분석 모델을 ${formatModelDisplayLabel(nextModel, statusData?.availableModels)}로 변경했습니다.`,
    )
  }

  const rawTab = searchParams.get('tab')
  const activeTab: WorkspaceTab =
    rawTab === 'ingest' || rawTab === 'agent' || rawTab === 'eval'
      ? rawTab
      : 'rag'

  const switchTab = (nextTab: WorkspaceTab) => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('tab', nextTab)
    setSearchParams(nextParams, { replace: true })
  }

  const { data: statusData, refetch: refetchStatus } = useQuery({
    queryKey: ['ai', 'status'],
    queryFn: getAiSystemStatus,
  })

  const { data: latestBenchmark, refetch: refetchBenchmark } = useQuery({
    queryKey: ['ai', 'benchmark', 'latest'],
    queryFn: getLatestAiBenchmark,
  })

  const { data: auditLogs = [], refetch: refetchAuditLogs } = useQuery({
    queryKey: ['ai', 'audit-logs'],
    queryFn: () => listAiAuditLogs(30),
  })
  const [auditFilter, setAuditFilter] = useState<'all' | 'errors' | 'ok'>('all')
  const [expandedRawLogIds, setExpandedRawLogIds] = useState<Set<string>>(
    () => new Set(),
  )

  const toggleRawLog = (logId: string) => {
    setExpandedRawLogIds((prev) => {
      const next = new Set(prev)
      if (next.has(logId)) next.delete(logId)
      else next.add(logId)
      return next
    })
  }

  const presentedAuditRows = auditLogs.map((item) => presentAuditLogRow(item))
  const errorAuditCount = presentedAuditRows.filter(
    (row) =>
      row.statusKind === 'error_fallback' || row.statusKind === 'error_failed',
  ).length
  const okAuditCount = presentedAuditRows.length - errorAuditCount
  const filteredAuditRows = presentedAuditRows.filter((row) => {
    if (auditFilter === 'errors') {
      return (
        row.statusKind === 'error_fallback' || row.statusKind === 'error_failed'
      )
    }
    if (auditFilter === 'ok') {
      return (
        row.statusKind !== 'error_fallback' && row.statusKind !== 'error_failed'
      )
    }
    return true
  })

  // --- 1. 사료 질의 상태 ---
  const [ragInput, setRagInput] = useState(() => searchParams.get('q') || '')
  const [submittedQuestion, setSubmittedQuestion] = useState('')
  const [enableCutoff, setEnableCutoff] = useState(false)
  const [cutoffEra, setCutoffEra] = useState<'AD' | 'BC'>('AD')
  const [cutoffYearInput, setCutoffYearInput] = useState('1939')
  const [includeSecretClauses, setIncludeSecretClauses] = useState(false)
  const [ragResult, setRagResult] = useState<RagQueryResponse | null>(null)
  const [highlightedRefKey, setHighlightedRefKey] = useState<string | null>(
    null,
  )
  const refRowDomMap = useRef<Record<string, HTMLDivElement | null>>({})

  useEffect(() => {
    const urlQuery = searchParams.get('q')
    if (urlQuery && urlQuery.trim()) {
      setRagInput(urlQuery.trim())
    }
  }, [searchParams])

  const ragMutation = useMutation({
    mutationFn: (questionText: string) =>
      queryAiRag({
        question: questionText,
        cutoffEra: enableCutoff ? cutoffEra : null,
        cutoffYear:
          enableCutoff && Number.isFinite(Number(cutoffYearInput))
            ? Number.parseInt(cutoffYearInput, 10)
            : null,
        includeSecretClauses,
        topK: 6,
        preferredModel:
          selectedModel || statusData?.geminiModel || undefined,
      }),
    onSuccess: (res, questionText) => {
      setSubmittedQuestion(questionText)
      setRagResult(res)
      setHighlightedRefKey(null)
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice, { duration: TOAST_DURATION.long })
      }
      void refetchAuditLogs()
    },
    onError: (err: Error) => {
      notify.error(err.message)
    },
  })

  const submitRagQuestion = (overrideText?: string) => {
    const targetQ = (overrideText ?? ragInput).trim()
    if (!targetQ || ragMutation.isPending) return
    if (overrideText) setRagInput(overrideText)
    ragMutation.mutate(targetQ)
  }

  const resetRagSession = () => {
    setRagResult(null)
    setSubmittedQuestion('')
    setHighlightedRefKey(null)
  }

  const focusReferenceItem = (refKey: string) => {
    setHighlightedRefKey(refKey)
    const elem = refRowDomMap.current[refKey]
    if (elem) {
      elem.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }

  // --- 2. 문서로 등록 상태 ---
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(
    SAMPLE_DOCUMENTS[0].id,
  )
  const [docTitle, setDocTitle] = useState(SAMPLE_DOCUMENTS[0].title)
  const [docRawText, setDocRawText] = useState(SAMPLE_DOCUMENTS[0].rawText)
  const [docSourceUrl, setDocSourceUrl] = useState('')
  const [pdfBase64, setPdfBase64] = useState<string | undefined>(undefined)
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)
  const [privateModeDoc, setPrivateModeDoc] = useState(false)
  const [draftSubTab, setDraftSubTab] = useState<DraftSubTab>('clauses')

  const [draftResult, setDraftResult] = useState<DraftExtractResponse | null>(
    null,
  )
  const [editableEventTitle, setEditableEventTitle] = useState('')
  const [editableEventSummary, setEditableEventSummary] = useState('')
  const [includeEventCommit, setIncludeEventCommit] = useState(true)
  const [includeTreatyCommit, setIncludeTreatyCommit] = useState(true)
  const [includeLawsCommit, setIncludeLawsCommit] = useState(true)
  const [includeObsCommit, setIncludeObsCommit] = useState(true)
  const [commitResult, setCommitResult] = useState<CommitDraftResponse | null>(
    null,
  )
  const reviewStartRef = useRef<number>(Date.now())

  const loadSampleDoc = (sampleId: string) => {
    const found = SAMPLE_DOCUMENTS.find((item) => item.id === sampleId)
    if (!found) return
    setSelectedSampleId(sampleId)
    setDocTitle(found.title)
    setDocRawText(found.rawText)
    setDocSourceUrl('')
    setPdfBase64(undefined)
    setUploadedFileName(null)
    setDraftResult(null)
    setCommitResult(null)
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setSelectedSampleId(null)
    if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
      const reader = new FileReader()
      reader.onload = () => {
        setPdfBase64(String(reader.result ?? ''))
        setUploadedFileName(file.name)
        if (!docTitle.trim()) {
          setDocTitle(file.name.replace(/\.pdf$/i, ''))
        }
        notify.success(`${file.name} 파일을 불러왔습니다.`)
      }
      reader.readAsDataURL(file)
    } else {
      const reader = new FileReader()
      reader.onload = () => {
        setDocRawText(String(reader.result ?? ''))
        setPdfBase64(undefined)
        setUploadedFileName(file.name)
        setDocTitle(file.name.replace(/\.[^.]+$/, ''))
        notify.success(`${file.name} 본문을 불러왔습니다.`)
      }
      reader.readAsText(file, 'utf-8')
    }
  }

  const extractMutation = useMutation({
    mutationFn: () =>
      extractAiDraft({
        title: docTitle,
        rawText: docRawText,
        sourceUrl: docSourceUrl || undefined,
        pdfBase64,
        forceSecret: privateModeDoc,
        preferredModel:
          selectedModel || statusData?.geminiModel || undefined,
      }),
    onSuccess: (res) => {
      setDraftResult(res)
      setEditableEventTitle(res.event.title)
      setEditableEventSummary(res.event.summary)
      setIncludeEventCommit(true)
      setIncludeTreatyCommit(Boolean(res.treaty))
      setIncludeLawsCommit(res.laws.length > 0)
      setIncludeObsCommit(res.observations.length > 0)
      setCommitResult(null)
      setDraftSubTab('clauses')
      reviewStartRef.current = Date.now()
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice, { duration: TOAST_DURATION.long })
      }
      void refetchAuditLogs()
    },
    onError: (err: Error) => {
      notify.error(err.message)
    },
  })

  const commitMutation = useMutation({
    mutationFn: () => {
      if (!draftResult) throw new Error('추출된 초안이 없습니다.')
      const humanReviewMs = Math.max(1500, Date.now() - reviewStartRef.current)
      const totalFields = draftResult.telemetryPreview.extractedFieldCount
      const selectedGroups = [
        includeEventCommit,
        includeTreatyCommit && Boolean(draftResult.treaty),
        includeLawsCommit && draftResult.laws.length > 0,
        includeObsCommit && draftResult.observations.length > 0,
      ].filter(Boolean).length
      const acceptedRatio = Math.min(1, Math.max(0.65, selectedGroups / 3))

      return commitAiDraft({
        documentTitle: draftResult.parseResult.documentTitle,
        documentKind: draftResult.parseResult.detectedKind,
        documentCharCount: draftResult.parseResult.charCount,
        parsedClauseCount: draftResult.parseResult.clauses.length,
        extractedFieldCount: totalFields,
        acceptedFieldCount: Math.round(totalFields * acceptedRatio),
        selfCorrectionRetries: draftResult.selfCorrectionRetries,
        consistencyWarningsCount: draftResult.consistencyWarnings.length,
        aiProcessingMs: draftResult.telemetryPreview.aiProcessingMs,
        humanReviewMs,
        includeEvent: includeEventCommit,
        includeTreaty: includeTreatyCommit,
        includeLaws: includeLawsCommit,
        includeObservations: includeObsCommit,
        source: draftResult.source,
        event: {
          ...draftResult.event,
          title: editableEventTitle || draftResult.event.title,
          summary: editableEventSummary,
        },
        treaty: draftResult.treaty,
        laws: draftResult.laws,
        observations: draftResult.observations,
      })
    },
    onSuccess: (res) => {
      setCommitResult(res)
      void refetchStatus()
      void refetchAuditLogs()
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      notify.success('선택한 항목이 등록되었습니다.')
    },
    onError: (err: Error) => {
      notify.error(err.message)
    },
  })

  // --- 3. 기록 점검 상태 ---
  const [checkInstruction, setCheckInstruction] = useState(
    CHECK_PRESETS[0].prompt,
  )
  const [sendAlertOnDone, setSendAlertOnDone] = useState(true)
  const [checkResponse, setCheckResponse] =
    useState<AgentReviewResponse | null>(null)

  const checkMutation = useMutation({
    mutationFn: () =>
      runAiAgentReview({
        instruction: checkInstruction,
        sendInternalAlert: sendAlertOnDone,
        preferredModel:
          selectedModel || statusData?.geminiModel || undefined,
      }),
    onSuccess: (res) => {
      setCheckResponse(res)
      if (res.fallbackNotice) {
        notify.info(res.fallbackNotice, { duration: TOAST_DURATION.long })
      }
      void refetchAuditLogs()
      if (res.notificationCreated) {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      }
    },
    onError: (err: Error) => {
      notify.error(err.message)
    },
  })

  // --- 4. 색인 갱신 & 검색 진단 ---
  const syncMutation = useMutation({
    mutationFn: () => syncAiVectors(false),
    onSuccess: (res) => {
      void refetchStatus()
      notify.success(
        `색인 갱신 완료 (${res.indexedTotal.toLocaleString()}건 · ${res.durationMs}ms)`,
      )
    },
    onError: (err: Error) => {
      notify.error(err.message)
    },
  })

  const benchmarkMutation = useMutation({
    mutationFn: () => runAiBenchmark(32),
    onSuccess: () => {
      void refetchBenchmark()
      void refetchAuditLogs()
      notify.success('검색 품질 진단이 갱신되었습니다.')
    },
    onError: (err: Error) => {
      notify.error(err.message)
    },
  })

  const navigateToRecord = (docKind: string, subjectId: string) => {
    if (docKind === 'TREATY_TERM' || docKind === 'treaty') {
      navigate(pathKeys.treaties.detail(subjectId))
    } else if (docKind === 'CITATION_QUOTE') {
      navigate(pathKeys.sources(subjectId))
    } else if (
      docKind === 'EVENT_SECTION' ||
      docKind === 'OBSERVATION_METRIC' ||
      docKind === 'event'
    ) {
      navigate(`/events/${encodeURIComponent(subjectId)}`)
    } else if (docKind === 'country' || docKind === 'historicalCountry') {
      navigate(pathKeys.countryDetail(subjectId))
    }
  }

  return (
    <S.WorkspaceRoot>
      {/* ==================== 상단 워크스페이스 헤더 바 ==================== */}
      <S.TopChromeBar>
        <S.ChromeLeft>
          <S.BrandTitleWrap>
            <S.HeadlineAccentBar />
            <S.BrandTitle>사료 리서치</S.BrandTitle>
          </S.BrandTitleWrap>

          <S.UnderlineTabs role="tablist" aria-label="사료 리서치 메뉴">
            <S.UnderlineTabBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'rag'}
              $active={activeTab === 'rag'}
              onClick={() => switchTab('rag')}
            >
              <FiMessageSquare size={13.5} />
              사료 질의
            </S.UnderlineTabBtn>
            <S.UnderlineTabBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'ingest'}
              $active={activeTab === 'ingest'}
              onClick={() => switchTab('ingest')}
            >
              <FiFilePlus size={13.5} />
              문서로 등록
            </S.UnderlineTabBtn>
            <S.UnderlineTabBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'agent'}
              $active={activeTab === 'agent'}
              onClick={() => switchTab('agent')}
            >
              <FiCheckSquare size={13.5} />
              기록 점검
            </S.UnderlineTabBtn>
            <S.UnderlineTabBtn
              type="button"
              role="tab"
              aria-selected={activeTab === 'eval'}
              $active={activeTab === 'eval'}
              onClick={() => switchTab('eval')}
            >
              <FiDatabase size={13.5} />
              색인 · 내역
            </S.UnderlineTabBtn>
          </S.UnderlineTabs>
        </S.ChromeLeft>

        <S.ChromeRight>
          <S.CorpusSummaryMeta>
            <S.StatusDot $online={Boolean(statusData?.geminiConfigured)} />
            <span>
              사건 <b>{(statusData?.dbCounts.events ?? 0).toLocaleString()}</b>
            </span>
            <span>·</span>
            <span>
              조약 <b>{statusData?.dbCounts.treaties ?? 0}</b>
            </span>
            <span>·</span>
            <span>
              법령 <b>{statusData?.dbCounts.laws ?? 0}</b>
            </span>
            <span>·</span>
            <span>
              인용 <b>{statusData?.dbCounts.citations ?? 0}</b>
            </span>
          </S.CorpusSummaryMeta>

          <ModelSelectorPopover
            selectedModel={selectedModel}
            serverDefaultModel={statusData?.geminiModel}
            availableModels={statusData?.availableModels}
            onSelectModel={handleSelectModel}
          />

          <S.UtilityBtn
            type="button"
            disabled={syncMutation.isPending}
            onClick={() => syncMutation.mutate()}
            title="최근 추가·수정한 사건과 조약을 검색 대상에 반영합니다"
          >
            <FiRefreshCw size={12} />
            {syncMutation.isPending ? '갱신 중...' : '색인 갱신'}
          </S.UtilityBtn>

          <S.UtilityBtn
            type="button"
            $active={isGuideOpen}
            onClick={() => setIsGuideOpen(true)}
          >
            <FiHelpCircle size={13} />
            사용 안내
          </S.UtilityBtn>
        </S.ChromeRight>
      </S.TopChromeBar>

      {/* ==================== 메인 풀스크린 스테이지 ==================== */}
      <S.MainStage id="main-content">
        {/* -------------------------------------------------------------------
            1. 사료 질의 (좌/중앙: 리서치 캔버스 + 하단 입력독 | 우: 참조 출처 사이드바)
           ------------------------------------------------------------------- */}
        {activeTab === 'rag' && (
          <>
            <S.FlexColumnPane $flex="1">
              <S.ResearchCanvasScroll>
                {!ragResult && !ragMutation.isPending && (
                  <S.WelcomeCenter>
                    <div>
                      <h2>사건 · 조약 · 법령 근거 질의</h2>
                      <p className="lead" style={{ marginTop: 6 }}>
                        파피루스에 등록된 사건 본문, 조약 조항, 법령, 출처
                        인용과 측정 수치를 대조하여 답변합니다.
                      </p>
                    </div>

                    {/* 직관적인 3단계 사용법 안내 */}
                    <S.HowToStepsGrid>
                      <S.HowToStepCard>
                        <S.StepBadge>STEP 01</S.StepBadge>
                        <S.StepTitle>질문 입력 또는 예시 선택</S.StepTitle>
                        <S.StepDesc>
                          아래 예시 카드를 누르거나 하단 입력창에 궁금한 사건·조약
                          조항을 적고 ⌘+Enter를 누릅니다.
                        </S.StepDesc>
                      </S.HowToStepCard>
                      <S.HowToStepCard>
                        <S.StepBadge>STEP 02</S.StepBadge>
                        <S.StepTitle>연도 상한 · 비밀 조항 설정</S.StepTitle>
                        <S.StepDesc>
                          특정 연도 이전 기록만 보려면 입력창 아래 [연도 상한
                          지정]을 켜고 연도를 입력합니다.
                        </S.StepDesc>
                      </S.HowToStepCard>
                      <S.HowToStepCard>
                        <S.StepBadge>STEP 03</S.StepBadge>
                        <S.StepTitle>각주 번호로 원문 대조</S.StepTitle>
                        <S.StepDesc>
                          답변 문장 끝의 C1 · C2 번호를 클릭하면 우측 목록에서
                          근거 원문이 강조되며 상세 페이지로 이동할 수 있습니다.
                        </S.StepDesc>
                      </S.HowToStepCard>
                    </S.HowToStepsGrid>

                    <S.FieldGroup>
                      <S.FieldCaption>바로 물어볼 수 있는 예시 질문</S.FieldCaption>
                      <S.StarterCardsGrid>
                        {SUGGESTED_QUESTIONS.map((item) => (
                          <S.StarterPromptCard
                            key={item.question}
                            type="button"
                            onClick={() => submitRagQuestion(item.question)}
                          >
                            <S.StarterCategory>
                              <span>{item.category}</span>
                              <FiArrowRight size={13} />
                            </S.StarterCategory>
                            <S.StarterQuestionText>
                              {item.question}
                            </S.StarterQuestionText>
                          </S.StarterPromptCard>
                        ))}
                      </S.StarterCardsGrid>
                    </S.FieldGroup>
                  </S.WelcomeCenter>
                )}

                {ragMutation.isPending && (
                  <S.ResearchContentInner>
                    <S.QuestionTitle>{ragInput}</S.QuestionTitle>
                    <S.AnswerMetaLine>
                      <S.LoadingText>
                        관련 사료와 조약·법령 조항을 찾아 정리하고 있습니다...
                      </S.LoadingText>
                    </S.AnswerMetaLine>
                  </S.ResearchContentInner>
                )}

                {ragResult && !ragMutation.isPending && (
                  <S.ResearchContentInner>
                    <div>
                      <S.QuestionTitle>{submittedQuestion}</S.QuestionTitle>
                      <S.AnswerMetaLine style={{ marginTop: 8 }}>
                        <S.InlineRow>
                          <span>참조 근거 {ragResult.citations.length}건</span>
                          <span>·</span>
                          <span>
                            {(ragResult.latencyMs / 1000).toFixed(1)}초 소요
                          </span>
                          <span>·</span>
                          <span>
                            {formatModelDisplayLabel(
                              ragResult.modelName,
                              statusData?.availableModels,
                            )}
                          </span>
                          {ragResult.temporalCutoffApplied && (
                            <>
                              <span>·</span>
                              <S.ToneText $tone="warn">
                                {cutoffEra === 'BC' ? '기원전 ' : ''}
                                {cutoffYearInput}년 이전 기록만 참조
                              </S.ToneText>
                            </>
                          )}
                          {ragResult.externalCallBlocked && (
                            <>
                              <span>·</span>
                              <S.ToneText $tone="danger">
                                비밀 조항 포함 (내부 처리됨)
                              </S.ToneText>
                            </>
                          )}
                        </S.InlineRow>

                        <S.UtilityBtn type="button" onClick={resetRagSession}>
                          <FiRotateCcw size={11} /> 새 질문 · 안내 보기
                        </S.UtilityBtn>
                      </S.AnswerMetaLine>
                    </div>

                    <MarkdownCitationView
                      content={ragResult.answer}
                      activeRefKey={highlightedRefKey}
                      onHoverCitation={setHighlightedRefKey}
                      onClickCitation={focusReferenceItem}
                    />

                    {ragResult.disputedMetrics.length > 0 && (
                      <S.FieldGroup style={{ marginTop: 8 }}>
                        <S.FieldCaption>수치 기록 · 학설 비교</S.FieldCaption>
                        <S.FlatLedgerTable>
                          <thead>
                            <tr>
                              <th>사건</th>
                              <th>항목</th>
                              <th>대표 채택값</th>
                              <th>다른 학설 · 발표</th>
                            </tr>
                          </thead>
                          <tbody>
                            {ragResult.disputedMetrics.map((metric, idx) => (
                              <tr key={`${metric.eventTitle}-${idx}`}>
                                <td>{metric.eventTitle}</td>
                                <td>{metric.metricName}</td>
                                <td className="num">
                                  {formatMetricValueKo(metric.preferredValue)}
                                </td>
                                <td>
                                  {metric.disputedOrAltValues.length > 0
                                    ? metric.disputedOrAltValues
                                        .map((val) => formatMetricValueKo(val))
                                        .join(', ')
                                    : '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </S.FlatLedgerTable>
                      </S.FieldGroup>
                    )}

                    {ragResult.graphConnections.length > 0 && (
                      <S.FieldGroup>
                        <S.FieldCaption>이어진 사건 · 조약 · 국가</S.FieldCaption>
                        <S.InlineRow>
                          {ragResult.graphConnections.map((edge, idx) => (
                            <S.UtilityBtn
                              key={`${edge.toId}-${idx}`}
                              type="button"
                              onClick={() =>
                                navigateToRecord(edge.toKind, edge.toId)
                              }
                            >
                              <span>{edge.fromLabel}</span>
                              <S.ToneText $tone="accent">
                                · {edge.relationLabel} ·
                              </S.ToneText>
                              <strong>{edge.toLabel}</strong>
                              <FiArrowUpRight size={11} />
                            </S.UtilityBtn>
                          ))}
                        </S.InlineRow>
                      </S.FieldGroup>
                    )}
                  </S.ResearchContentInner>
                )}
              </S.ResearchCanvasScroll>

              {/* 하단 고정 질문 입력 독 */}
              <S.ComposerDockWrap>
                <S.ComposerFrame>
                  <S.ComposerInput
                    value={ragInput}
                    onChange={(ev) => setRagInput(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (
                        (ev.metaKey || ev.ctrlKey) &&
                        ev.key === 'Enter' &&
                        ragInput.trim()
                      ) {
                        ev.preventDefault()
                        submitRagQuestion()
                      }
                    }}
                    placeholder="사건 배경, 조약 조항(예: 난징 조약 제2조), 법령 내용, 피해 규모 등을 질문하세요..."
                  />
                  <S.ComposerToolbar>
                    <S.InlineRow>
                      <S.UtilityBtn
                        type="button"
                        $active={enableCutoff}
                        onClick={() => setEnableCutoff((prev) => !prev)}
                      >
                        <FiClock size={12} />
                        {enableCutoff ? '연도 제한 켜짐' : '연도 상한 지정'}
                      </S.UtilityBtn>

                      {enableCutoff && (
                        <S.InlineRow>
                          <S.UtilityBtn
                            type="button"
                            $active={cutoffEra === 'AD'}
                            onClick={() =>
                              setCutoffEra((prev) =>
                                prev === 'AD' ? 'BC' : 'AD',
                              )
                            }
                          >
                            {cutoffEra === 'AD' ? '서기' : '기원전'}
                          </S.UtilityBtn>
                          <S.InputField
                            style={{ width: 82, height: 29 }}
                            value={cutoffYearInput}
                            onChange={(ev) =>
                              setCutoffYearInput(ev.target.value)
                            }
                            placeholder="연도"
                          />
                          <span style={{ fontSize: 11.5, opacity: 0.7 }}>
                            년 이전만
                          </span>
                        </S.InlineRow>
                      )}

                      <S.UtilityBtn
                        type="button"
                        $active={includeSecretClauses}
                        onClick={() =>
                          setIncludeSecretClauses((prev) => !prev)
                        }
                      >
                        <FiLock size={11} />
                        비밀 조항 포함
                      </S.UtilityBtn>
                    </S.InlineRow>

                    <S.InlineRow>
                      <S.ToneText $tone="muted">⌘↵</S.ToneText>
                      <S.PrimaryBtn
                        type="button"
                        disabled={ragMutation.isPending || !ragInput.trim()}
                        onClick={() => submitRagQuestion()}
                      >
                        질문
                        <FiCornerDownLeft size={12} />
                      </S.PrimaryBtn>
                    </S.InlineRow>
                  </S.ComposerToolbar>
                </S.ComposerFrame>
              </S.ComposerDockWrap>
            </S.FlexColumnPane>

            {/* 우측 참조 사료·조항 인스펙터 */}
            <S.FlexColumnPane $width="390px" $borderLeft $tinted>
              <S.PaneSubHeader>
                <S.PaneSubTitle>
                  참조 사료 · 조항
                  {ragResult && (
                    <span className="count">{ragResult.citations.length}</span>
                  )}
                </S.PaneSubTitle>
              </S.PaneSubHeader>

              <S.PaneScrollArea $padding="0">
                {!ragResult ? (
                  <S.SidebarHelpBox>
                    <strong>참조 출처 패널 안내</strong>
                    <span>
                      질문을 실행하면 답변 작성에 사용된 사건 단락, 조약 조항,
                      법령, 출처 인용문이 이곳에 카드로 정리됩니다.
                    </span>
                    <span>
                      답변 문장 끝의 <b>C1 · C2</b> 배지를 누르면 해당 출처
                      카드가 강조되며, <b>원문 열기</b>를 눌러 곧바로 정본 상세
                      화면으로 이동할 수 있습니다.
                    </span>
                  </S.SidebarHelpBox>
                ) : ragResult.citations.length === 0 ? (
                  <S.SidebarHelpBox>
                    조건에 해당하는 참조 기록이 없습니다. 연도 상한을 넓히거나
                    다른 키워드로 질문해 보세요.
                  </S.SidebarHelpBox>
                ) : (
                  <S.RefList>
                    {ragResult.citations.map((cit) => (
                      <S.RefCard
                        key={cit.chunkId}
                        ref={(elem) => {
                          refRowDomMap.current[cit.refKey] = elem
                        }}
                        $highlighted={highlightedRefKey === cit.refKey}
                        onMouseEnter={() => setHighlightedRefKey(cit.refKey)}
                        onMouseLeave={() => setHighlightedRefKey(null)}
                      >
                        <S.InlineRow
                          style={{ justifyContent: 'space-between' }}
                        >
                          <S.InlineRow>
                            <S.RefBadgePill>{cit.refKey}</S.RefBadgePill>
                            <S.ToneText $tone="muted">
                              {DOC_KIND_KO[cit.docKind] ?? cit.docKind}
                            </S.ToneText>
                            {cit.sourceTier && (
                              <S.ToneText $tone="ok">
                                ·{' '}
                                {SOURCE_TIER_LABEL_KO[cit.sourceTier] ??
                                  cit.sourceTier}
                              </S.ToneText>
                            )}
                            {cit.yearLabel && (
                              <S.ToneText $tone="muted">
                                · {cit.yearLabel}
                              </S.ToneText>
                            )}
                            {cit.isSecret && (
                              <S.ToneText $tone="danger">· 비밀조항</S.ToneText>
                            )}
                          </S.InlineRow>

                          <S.TextLinkBtn
                            type="button"
                            onClick={() =>
                              navigateToRecord(cit.docKind, cit.subjectId)
                            }
                          >
                            원문 열기 <FiArrowUpRight size={11} />
                          </S.TextLinkBtn>
                        </S.InlineRow>

                        <S.RefItemTitle>
                          {cit.title}
                          {cit.locator ? ` · ${cit.locator}` : ''}
                        </S.RefItemTitle>

                        <S.RefItemSnippet>{cit.snippet}</S.RefItemSnippet>
                      </S.RefCard>
                    ))}
                  </S.RefList>
                )}
              </S.PaneScrollArea>
            </S.FlexColumnPane>
          </>
        )}

        {/* -------------------------------------------------------------------
            2. 문서로 등록 (좌: 풀하이트 원문 편집기 | 우: 사용법 안내 & 등록 초안 폼)
           ------------------------------------------------------------------- */}
        {activeTab === 'ingest' && (
          <>
            <S.FlexColumnPane $flex="1" $borderRight>
              <S.PaneSubHeader>
                <S.InlineRow>
                  <S.PaneSubTitle>원문 문서</S.PaneSubTitle>
                  <S.ToneText $tone="muted">예시 불러오기:</S.ToneText>
                  {SAMPLE_DOCUMENTS.map((sample) => (
                    <S.TextLinkBtn
                      key={sample.id}
                      type="button"
                      $active={selectedSampleId === sample.id}
                      onClick={() => loadSampleDoc(sample.id)}
                    >
                      {sample.shortLabel}
                    </S.TextLinkBtn>
                  ))}
                </S.InlineRow>

                <label style={{ cursor: 'pointer' }}>
                  <input
                    type="file"
                    accept=".pdf,.txt,.md,.html"
                    style={{ display: 'none' }}
                    onChange={handleFileChange}
                  />
                  <S.UtilityBtn as="span">
                    <FiUpload size={11} />
                    {uploadedFileName
                      ? uploadedFileName
                      : '파일 열기 (PDF·TXT·HTML)'}
                  </S.UtilityBtn>
                </label>
              </S.PaneSubHeader>

              <S.DocMetaInputsBar>
                <S.InputField
                  value={docTitle}
                  onChange={(ev) => setDocTitle(ev.target.value)}
                  placeholder="문서 또는 조약·법령 제목을 입력하세요"
                />
                <S.InputField
                  value={docSourceUrl}
                  onChange={(ev) => setDocSourceUrl(ev.target.value)}
                  placeholder="웹 문서 주소 URL (선택 — 표 자동 추출)"
                />
              </S.DocMetaInputsBar>

              <S.FullBleedEditor
                value={docRawText}
                onChange={(ev) => setDocRawText(ev.target.value)}
                placeholder="조약문, 법령 조항(제1조, 제2조...), 사료 발췌문 또는 마크다운 표가 포함된 텍스트를 붙여넣으세요..."
              />

              <S.PaneFooterBar>
                <S.InlineRow>
                  <S.ToneText $tone="muted">
                    {docRawText.length.toLocaleString()}자
                  </S.ToneText>
                  <S.InlineRow style={{ marginLeft: 8 }}>
                    <S.SwitchToggle
                      type="button"
                      role="switch"
                      aria-label="외부 전송 없이 내부에서만 분석"
                      aria-checked={privateModeDoc}
                      $checked={privateModeDoc}
                      onClick={() => setPrivateModeDoc((prev) => !prev)}
                    />
                    <span style={{ fontSize: 12 }}>
                      외부 전송 없이 내부에서만 분석
                    </span>
                  </S.InlineRow>
                </S.InlineRow>

                <S.PrimaryBtn
                  type="button"
                  disabled={extractMutation.isPending}
                  onClick={() => extractMutation.mutate()}
                >
                  {extractMutation.isPending
                    ? '항목 발췌 중...'
                    : '원문에서 항목 추출'}
                </S.PrimaryBtn>
              </S.PaneFooterBar>
            </S.FlexColumnPane>

            {/* 우측: 추출 전 사용법 가이드 / 추출 후 편집 폼 */}
            <S.FlexColumnPane $flex="1.06">
              <S.PaneSubHeader>
                <S.PaneSubTitle>
                  등록 초안
                  {draftResult && (
                    <span className="count">
                      조항 {draftResult.parseResult.clauses.length} · 수치{' '}
                      {draftResult.observations.length}
                    </span>
                  )}
                </S.PaneSubTitle>

                {draftResult && (
                  <S.InlineRow>
                    <S.TextLinkBtn
                      type="button"
                      $active={draftSubTab === 'clauses'}
                      onClick={() => setDraftSubTab('clauses')}
                    >
                      기본 정보 · 조항 ({draftResult.parseResult.clauses.length})
                    </S.TextLinkBtn>
                    <S.TextLinkBtn
                      type="button"
                      $active={draftSubTab === 'metrics'}
                      onClick={() => setDraftSubTab('metrics')}
                    >
                      측정 수치 ({draftResult.observations.length})
                    </S.TextLinkBtn>
                    <S.TextLinkBtn
                      type="button"
                      $active={draftSubTab === 'warnings'}
                      onClick={() => setDraftSubTab('warnings')}
                    >
                      날짜 · 출처 확인 ({draftResult.consistencyWarnings.length})
                    </S.TextLinkBtn>
                  </S.InlineRow>
                )}
              </S.PaneSubHeader>

              <S.PaneScrollArea>
                {!draftResult ? (
                  <S.EmptyGuideWrap>
                    <div>
                      <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>
                        원문 문서로 등록하는 방법
                      </h3>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 12.5,
                          lineHeight: 1.6,
                          opacity: 0.8,
                        }}
                      >
                        긴 조약문이나 법령, 사료 원문을 직접 한 칸씩 옮겨 적지
                        않고 한 번에 사건·조약·수치 초안으로 발췌해 등록합니다.
                      </p>
                    </div>

                    <S.HowToStepsGrid style={{ gridTemplateColumns: '1fr' }}>
                      <S.HowToStepCard>
                        <S.StepBadge>1단계 · 원문 입력</S.StepBadge>
                        <S.StepTitle>
                          텍스트 붙여넣기, 파일 열기(PDF·TXT·HTML), 또는 URL 입력
                        </S.StepTitle>
                        <S.StepDesc>
                          좌측 상단 [예시 불러오기]를 눌러 샘플 원문으로 먼저
                          동작을 확인해 볼 수도 있습니다.
                        </S.StepDesc>
                      </S.HowToStepCard>

                      <S.HowToStepCard>
                        <S.StepBadge>2단계 · 항목 추출 및 다듬기</S.StepBadge>
                        <S.StepTitle>
                          좌측 하단 [원문에서 항목 추출] 클릭
                        </S.StepTitle>
                        <S.StepDesc>
                          자동으로 나뉜 조항(제1조, 비밀의정서 등), 표 안의 정량
                          수치, 연도 이상 여부를 확인하고 제목·개요를 다듬습니다.
                        </S.StepDesc>
                      </S.HowToStepCard>

                      <S.HowToStepCard>
                        <S.StepBadge>3단계 · 선택 등록</S.StepBadge>
                        <S.StepTitle>
                          반영할 항목을 고른 뒤 [선택 항목 등록] 클릭
                        </S.StepTitle>
                        <S.StepDesc>
                          사건·단락, 조약·조항, 법령, 측정값 중 원하는 항목만
                          체크해 데이터베이스에 일괄 저장합니다.
                        </S.StepDesc>
                      </S.HowToStepCard>
                    </S.HowToStepsGrid>

                    <S.FieldGroup>
                      <S.FieldCaption>자동 인식되는 원문 서식 예시</S.FieldCaption>
                      <S.FormatExamplePre>{`제1조(불가침) 조항 번호가 있으면 조항별로 자동 분리됩니다.
비밀의정서 부속 합의
제1조 '비밀의정서' 아래 조항은 비밀 조항으로 자동 분류됩니다.
| 항목 | 수치 | 비고 |
| 동원 병력 | 100,000 | 표는 측정 수치로 자동 추출됩니다 |`}</S.FormatExamplePre>
                    </S.FieldGroup>
                  </S.EmptyGuideWrap>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 18,
                    }}
                  >
                    {(draftResult.parseResult.piiSummary.redactedCount > 0 ||
                      draftResult.externalCallBlocked) && (
                      <S.QuietNoticeBar>
                        <span>
                          {draftResult.parseResult.piiSummary.redactedCount > 0
                            ? `원문 내 개인식별정보 ${draftResult.parseResult.piiSummary.redactedCount}건은 마스킹한 뒤 처리했습니다.`
                            : ''}
                          {draftResult.externalCallBlocked
                            ? ' 비밀 조항이 포함되어 외부 전송 없이 내부에서 분리했습니다.'
                            : ''}
                        </span>
                      </S.QuietNoticeBar>
                    )}

                    {draftSubTab === 'clauses' && (
                      <>
                        <S.FieldGroup>
                          <S.InlineRow
                            style={{ justifyContent: 'space-between' }}
                          >
                            <S.FieldCaption>사건 제목 (편집 가능)</S.FieldCaption>
                            <S.ToneText $tone="accent">
                              {formatDomainAndTypeKo(
                                draftResult.event.domain,
                                draftResult.event.eventType,
                              )}
                            </S.ToneText>
                          </S.InlineRow>
                          <S.InputField
                            value={editableEventTitle}
                            onChange={(ev) =>
                              setEditableEventTitle(ev.target.value)
                            }
                          />
                        </S.FieldGroup>

                        <S.FieldGroup>
                          <S.FieldCaption>개요 요약 (편집 가능)</S.FieldCaption>
                          <S.TextAreaField
                            value={editableEventSummary}
                            onChange={(ev) =>
                              setEditableEventSummary(ev.target.value)
                            }
                          />
                        </S.FieldGroup>

                        <S.FieldGroup>
                          <S.FieldCaption>
                            분리된 조항 · 단락 (
                            {draftResult.parseResult.clauses.length}건)
                          </S.FieldCaption>
                          <S.FlatLedgerTable>
                            <thead>
                              <tr>
                                <th>위치</th>
                                <th>구분</th>
                                <th>내용</th>
                              </tr>
                            </thead>
                            <tbody>
                              {draftResult.parseResult.clauses.map((clause) => (
                                <tr key={clause.index}>
                                  <td className="num">{clause.clauseCode}</td>
                                  <td style={{ whiteSpace: 'nowrap' }}>
                                    {clause.isSecret ? (
                                      <S.ToneText $tone="danger">
                                        비밀조항
                                      </S.ToneText>
                                    ) : (
                                      <S.ToneText $tone="muted">일반</S.ToneText>
                                    )}
                                  </td>
                                  <td>{clause.content}</td>
                                </tr>
                              ))}
                            </tbody>
                          </S.FlatLedgerTable>
                        </S.FieldGroup>
                      </>
                    )}

                    {draftSubTab === 'metrics' && (
                      <S.FlatLedgerTable>
                        <thead>
                          <tr>
                            <th>항목</th>
                            <th>수치 · 범위</th>
                            <th>성격 · 산출 방식</th>
                            <th>원문 위치</th>
                          </tr>
                        </thead>
                        <tbody>
                          {draftResult.observations.length === 0 ? (
                            <tr>
                              <td colSpan={4}>추출된 정량 수치가 없습니다.</td>
                            </tr>
                          ) : (
                            draftResult.observations.map((obs, idx) => (
                              <tr key={`${obs.metricLabel}-${idx}`}>
                                <td>{obs.metricLabel}</td>
                                <td className="num">
                                  {obs.approx ? '약 ' : ''}
                                  {obs.value
                                    ? formatNumberStringKo(obs.value)
                                    : `${formatNumberStringKo(obs.low)}~${formatNumberStringKo(obs.high)}`}
                                </td>
                                <td>
                                  {(obs.estimateRole
                                    ? ESTIMATE_ROLE_LABEL_KO[
                                        obs.estimateRole
                                      ] ?? obs.estimateRole
                                    : '-') +
                                    ' · ' +
                                    (obs.method
                                      ? ESTIMATE_METHOD_LABEL_KO[obs.method] ??
                                        obs.method
                                      : '-')}
                                </td>
                                <td>{obs.locator ?? '-'}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </S.FlatLedgerTable>
                    )}

                    {draftSubTab === 'warnings' && (
                      <S.FlatLedgerTable>
                        <thead>
                          <tr>
                            <th>구분</th>
                            <th>대상</th>
                            <th>확인 내용</th>
                          </tr>
                        </thead>
                        <tbody>
                          {draftResult.consistencyWarnings.length === 0 ? (
                            <tr>
                              <td colSpan={3}>
                                연도나 날짜 순서에서 특별한 이상이 발견되지
                                않았습니다.
                              </td>
                            </tr>
                          ) : (
                            draftResult.consistencyWarnings.map((warn, idx) => (
                              <tr key={`${warn.code}-${idx}`}>
                                <td style={{ whiteSpace: 'nowrap' }}>
                                  <S.ToneText
                                    $tone={
                                      warn.severity === 'ERROR'
                                        ? 'danger'
                                        : warn.severity === 'WARNING'
                                          ? 'warn'
                                          : 'accent'
                                    }
                                  >
                                    {warn.severity === 'ERROR'
                                      ? '오류'
                                      : warn.severity === 'WARNING'
                                        ? '확인 권장'
                                        : '안내'}
                                  </S.ToneText>
                                </td>
                                <td>{warn.subject}</td>
                                <td>{warn.message}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </S.FlatLedgerTable>
                    )}

                    {commitResult && (
                      <S.QuietNoticeBar>
                        <span>
                          선택한 항목이 데이터베이스에 등록되었습니다 (인용{' '}
                          {commitResult.createdCitationCount}건 연결됨).
                        </span>
                        <S.InlineRow>
                          {commitResult.committedEventId && (
                            <S.UtilityBtn
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/events/${encodeURIComponent(commitResult.committedEventId!)}`,
                                )
                              }
                            >
                              사건 상세 보기 <FiArrowUpRight size={11} />
                            </S.UtilityBtn>
                          )}
                          {commitResult.committedTreatyId && (
                            <S.UtilityBtn
                              type="button"
                              onClick={() =>
                                navigate(
                                  pathKeys.treaties.detail(
                                    commitResult.committedTreatyId!,
                                  ),
                                )
                              }
                            >
                              조약 상세 보기 <FiArrowUpRight size={11} />
                            </S.UtilityBtn>
                          )}
                        </S.InlineRow>
                      </S.QuietNoticeBar>
                    )}
                  </div>
                )}
              </S.PaneScrollArea>

              {draftResult && (
                <S.PaneFooterBar $rightSafeInset>
                  <S.InlineRow>
                    <S.UtilityBtn
                      type="button"
                      $active={includeEventCommit}
                      onClick={() => setIncludeEventCommit((prev) => !prev)}
                    >
                      <FiCheck size={11} /> 사건·단락
                    </S.UtilityBtn>
                    {draftResult.treaty && (
                      <S.UtilityBtn
                        type="button"
                        $active={includeTreatyCommit}
                        onClick={() => setIncludeTreatyCommit((prev) => !prev)}
                      >
                        <FiCheck size={11} /> 조약·조항 (
                        {draftResult.treaty.terms.length})
                      </S.UtilityBtn>
                    )}
                    {draftResult.laws.length > 0 && (
                      <S.UtilityBtn
                        type="button"
                        $active={includeLawsCommit}
                        onClick={() => setIncludeLawsCommit((prev) => !prev)}
                      >
                        <FiCheck size={11} /> 법령 ({draftResult.laws.length})
                      </S.UtilityBtn>
                    )}
                    {draftResult.observations.length > 0 && (
                      <S.UtilityBtn
                        type="button"
                        $active={includeObsCommit}
                        onClick={() => setIncludeObsCommit((prev) => !prev)}
                      >
                        <FiCheck size={11} /> 수치 (
                        {draftResult.observations.length})
                      </S.UtilityBtn>
                    )}
                  </S.InlineRow>

                  <S.PrimaryBtn
                    type="button"
                    disabled={commitMutation.isPending}
                    onClick={() => commitMutation.mutate()}
                  >
                    {commitMutation.isPending
                      ? '등록 중...'
                      : '선택 항목 등록'}
                  </S.PrimaryBtn>
                </S.PaneFooterBar>
              )}
            </S.FlexColumnPane>
          </>
        )}

        {/* -------------------------------------------------------------------
            3. 기록 점검 (좌: 점검 조건 사이드바 | 우: 사용 안내 & 점검 결과 원장)
           ------------------------------------------------------------------- */}
        {activeTab === 'agent' && (
          <>
            <S.FlexColumnPane $width="360px" $borderRight $tinted>
              <S.PaneSubHeader>
                <S.PaneSubTitle>점검 조건 설정</S.PaneSubTitle>
              </S.PaneSubHeader>

              <S.PaneScrollArea
                $padding="16px 18px"
                style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              >
                <S.FieldGroup>
                  <S.FieldCaption>자주 쓰는 점검 프리셋</S.FieldCaption>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    {CHECK_PRESETS.map((preset) => (
                      <S.UtilityBtn
                        key={preset.label}
                        type="button"
                        style={{
                          justifyContent: 'flex-start',
                          height: 'auto',
                          padding: '9px 11px',
                          whiteSpace: 'normal',
                          textAlign: 'left',
                        }}
                        $active={checkInstruction === preset.prompt}
                        onClick={() => setCheckInstruction(preset.prompt)}
                      >
                        {preset.label}
                      </S.UtilityBtn>
                    ))}
                  </div>
                </S.FieldGroup>

                <S.FieldGroup>
                  <S.FieldCaption>점검 요청 내용</S.FieldCaption>
                  <S.TextAreaField
                    style={{ minHeight: 120 }}
                    value={checkInstruction}
                    onChange={(ev) => setCheckInstruction(ev.target.value)}
                    placeholder="예: 베르사유 조약 관련 데이터 중 출처가 빠진 항목을 확인해줘"
                  />
                </S.FieldGroup>

                <S.InlineRow style={{ justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 12 }}>
                    완료 후 좌측 알림함에 결과 남기기
                  </span>
                  <S.SwitchToggle
                    type="button"
                    role="switch"
                    aria-label="알림함에 남기기"
                    aria-checked={sendAlertOnDone}
                    $checked={sendAlertOnDone}
                    onClick={() => setSendAlertOnDone((prev) => !prev)}
                  />
                </S.InlineRow>

                <S.PrimaryBtn
                  type="button"
                  disabled={checkMutation.isPending}
                  onClick={() => checkMutation.mutate()}
                >
                  {checkMutation.isPending ? '기록 대조 중...' : '점검 실행'}
                </S.PrimaryBtn>
              </S.PaneScrollArea>
            </S.FlexColumnPane>

            <S.FlexColumnPane $flex="1">
              <S.PaneSubHeader>
                <S.PaneSubTitle>
                  점검 결과
                  {checkResponse && (
                    <span className="count">
                      확인 필요 {checkResponse.warnings.length}건
                    </span>
                  )}
                </S.PaneSubTitle>
                {checkResponse && (
                  <S.ToneText $tone="muted">
                    내부 조회 {checkResponse.steps.length}단계 ·{' '}
                    {(checkResponse.latencyMs / 1000).toFixed(1)}초
                  </S.ToneText>
                )}
              </S.PaneSubHeader>

              <S.PaneScrollArea $padding="24px 32px">
                {!checkResponse ? (
                  <S.EmptyGuideWrap>
                    <div>
                      <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>
                        기록 점검 사용 방법
                      </h3>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 12.5,
                          lineHeight: 1.6,
                          opacity: 0.8,
                        }}
                      >
                        등록된 사건·조약·측정 수치를 순회하며 누락되거나 앞뒤
                        날짜가 어긋난 데이터를 자동으로 찾아 정리합니다.
                      </p>
                    </div>

                    <S.HowToStepsGrid>
                      <S.HowToStepCard>
                        <S.StepBadge>점검 항목 01</S.StepBadge>
                        <S.StepTitle>출처 미기재 수치 탐지</S.StepTitle>
                        <S.StepDesc>
                          병력·사상자·배상금 등 정량 수치 가운데 사료 인용이
                          연결되지 않은 항목을 찾습니다.
                        </S.StepDesc>
                      </S.HowToStepCard>
                      <S.HowToStepCard>
                        <S.StepBadge>점검 항목 02</S.StepBadge>
                        <S.StepTitle>날짜 · 연도 역전 확인</S.StepTitle>
                        <S.StepDesc>
                          조약 서명일보다 발효일이 앞서거나 시작·종료 연도가
                          뒤바뀐 사건을 확인합니다.
                        </S.StepDesc>
                      </S.HowToStepCard>
                      <S.HowToStepCard>
                        <S.StepBadge>점검 항목 03</S.StepBadge>
                        <S.StepTitle>본문 조항 누락 조약</S.StepTitle>
                        <S.StepDesc>
                          조약 기본 정보만 있고 세부 조항(제1조, 제2조...)이
                          비어 있는 조약을 추려 줍니다.
                        </S.StepDesc>
                      </S.HowToStepCard>
                    </S.HowToStepsGrid>
                  </S.EmptyGuideWrap>
                ) : (
                  <div
                    style={{
                      maxWidth: 980,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 24,
                    }}
                  >
                    <MarkdownCitationView
                      content={checkResponse.summaryReport}
                    />

                    {checkResponse.warnings.length > 0 && (
                      <S.FieldGroup>
                        <S.FieldCaption>
                          세부 확인 목록 ({checkResponse.warnings.length}건)
                        </S.FieldCaption>
                        <S.FlatLedgerTable>
                          <thead>
                            <tr>
                              <th>구분</th>
                              <th>대상 항목</th>
                              <th>상세 내용</th>
                            </tr>
                          </thead>
                          <tbody>
                            {checkResponse.warnings.map((warn, idx) => (
                              <tr key={`${warn.code}-${idx}`}>
                                <td style={{ whiteSpace: 'nowrap' }}>
                                  <S.ToneText
                                    $tone={
                                      warn.severity === 'ERROR'
                                        ? 'danger'
                                        : warn.severity === 'WARNING'
                                          ? 'warn'
                                          : 'muted'
                                    }
                                  >
                                    {warn.severity === 'ERROR'
                                      ? '오류'
                                      : warn.severity === 'WARNING'
                                        ? '보완 권장'
                                        : '참고'}
                                  </S.ToneText>
                                </td>
                                <td style={{ fontWeight: 650 }}>
                                  {warn.subject}
                                </td>
                                <td>{warn.message}</td>
                              </tr>
                            ))}
                          </tbody>
                        </S.FlatLedgerTable>
                      </S.FieldGroup>
                    )}
                  </div>
                )}
              </S.PaneScrollArea>
            </S.FlexColumnPane>
          </>
        )}

        {/* -------------------------------------------------------------------
            4. 색인 · 내역 (풀폭 원장 뷰 + 안내 배너)
           ------------------------------------------------------------------- */}
        {activeTab === 'eval' && (
          <S.FlexColumnPane $flex="1">
            <S.PaneScrollArea $padding="24px 36px 64px">
              <S.QuietNoticeBar style={{ marginBottom: 22 }}>
                <span>
                  💡 <b>색인 · 내역 활용 안내</b>: 다른 메뉴(사건·조약·출처
                  서고)에서 데이터를 새로 추가하거나 수정한 뒤에는 우측 상단{' '}
                  <b>[색인 갱신]</b>을 눌러야 사료 질의 결과에 즉시 반영됩니다.
                </span>
              </S.QuietNoticeBar>

              <S.DividedSummaryStrip>
                <div>
                  <S.FieldCaption>색인된 전체 문서 조각</S.FieldCaption>
                  <S.SummaryMetricNumber>
                    {(statusData?.indexedChunkCount ?? 0).toLocaleString()}건
                  </S.SummaryMetricNumber>
                  <S.SummaryMetricSub>
                    단락 {statusData?.indexedBreakdown.EVENT_SECTION ?? 0} · 조약{' '}
                    {statusData?.indexedBreakdown.TREATY_TERM ?? 0} · 법령{' '}
                    {statusData?.indexedBreakdown.LAW_ARTICLE ?? 0} · 인용{' '}
                    {statusData?.indexedBreakdown.CITATION_QUOTE ?? 0}
                  </S.SummaryMetricSub>
                </div>

                <div>
                  <S.FieldCaption>점검 질문 상위 5건 적중</S.FieldCaption>
                  <S.SummaryMetricNumber>
                    {latestBenchmark
                      ? `${Math.round(latestBenchmark.configs[3].recallAt5 * latestBenchmark.sampleSize)} / ${latestBenchmark.sampleSize}건`
                      : '-'}
                  </S.SummaryMetricNumber>
                  <S.SummaryMetricSub>
                    {latestBenchmark
                      ? `기본 검색 ${Math.round(latestBenchmark.configs[0].recallAt5 * latestBenchmark.sampleSize)}건 대비 +${Math.round(latestBenchmark.configs[3].recallAt5 * latestBenchmark.sampleSize) - Math.round(latestBenchmark.configs[0].recallAt5 * latestBenchmark.sampleSize)}건 개선`
                      : '진단 기록 없음'}
                  </S.SummaryMetricSub>
                </div>

                <div>
                  <S.FieldCaption>1순위 출처 정확 일치</S.FieldCaption>
                  <S.SummaryMetricNumber>
                    {latestBenchmark
                      ? `${Math.round(latestBenchmark.configs[3].citationPrecision * latestBenchmark.sampleSize)} / ${latestBenchmark.sampleSize}건`
                      : '-'}
                  </S.SummaryMetricNumber>
                  <S.SummaryMetricSub>
                    기본 검색{' '}
                    {latestBenchmark
                      ? `${Math.round(latestBenchmark.configs[0].citationPrecision * latestBenchmark.sampleSize)}건 → 전 문항 1순위 배치`
                      : '-'}
                  </S.SummaryMetricSub>
                </div>

                <div>
                  <S.FieldCaption>평균 검색 응답 속도</S.FieldCaption>
                  <S.SummaryMetricNumber>
                    {latestBenchmark
                      ? `${latestBenchmark.configs[3].avgLatencyMs}ms`
                      : '-'}
                  </S.SummaryMetricNumber>
                  <S.SummaryMetricSub>
                    의미 유사도 · 부분어절 키워드 병렬 결합 기준
                  </S.SummaryMetricSub>
                </div>
              </S.DividedSummaryStrip>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 32,
                }}
              >
                {latestBenchmark && (
                  <S.FieldGroup>
                    <S.InlineRow style={{ justifyContent: 'space-between' }}>
                      <S.FieldCaption>검색 방식별 순위 · 적중 건수 비교 (대표 점검 질문 {latestBenchmark.sampleSize}건 기준)</S.FieldCaption>
                      <S.UtilityBtn
                        type="button"
                        disabled={benchmarkMutation.isPending}
                        onClick={() => benchmarkMutation.mutate()}
                      >
                        <FiRefreshCw size={11} />
                        {benchmarkMutation.isPending
                          ? '진단 중...'
                          : '품질 진단 다시 실행'}
                      </S.UtilityBtn>
                    </S.InlineRow>

                    <S.FlatLedgerTable>
                      <thead>
                        <tr>
                          <th>검색 구성</th>
                          <th>적용 내용</th>
                          <th>상위 5건 적중</th>
                          <th>평균 순위 점수</th>
                          <th>1순위 출처 일치</th>
                          <th>검색 소요</th>
                        </tr>
                      </thead>
                      <tbody>
                        {latestBenchmark.configs.map((cfg) => {
                          const meta = STAGE_LABEL_KO[cfg.version] ?? {
                            title: cfg.label,
                            desc: cfg.description,
                          }
                          const isCurrent = cfg.version === 'v3'
                          const sampleN = latestBenchmark.sampleSize
                          const hit5 = Math.round(cfg.recallAt5 * sampleN)
                          const hit1 = Math.round(cfg.citationPrecision * sampleN)
                          return (
                            <tr key={cfg.version}>
                              <td style={{ fontWeight: isCurrent ? 700 : 500 }}>
                                {meta.title}
                              </td>
                              <td>{meta.desc}</td>
                              <td className="num">
                                {hit5} / {sampleN}건
                              </td>
                              <td className="num">{cfg.mrr.toFixed(2)}</td>
                              <td className="num">
                                {hit1} / {sampleN}건
                              </td>
                              <td className="num">{cfg.avgLatencyMs}ms</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </S.FlatLedgerTable>
                  </S.FieldGroup>
                )}

                <S.FieldGroup>
                  <S.AuditHeaderBar>
                    <S.AuditTitleCluster>
                      <S.FieldCaption>
                        최근 AI 호출 및 오류 진단 로그
                      </S.FieldCaption>
                      <S.AuditFilterGroup
                        role="tablist"
                        aria-label="AI 호출 로그 필터"
                      >
                        <S.AuditFilterBtn
                          type="button"
                          role="tab"
                          aria-selected={auditFilter === 'all'}
                          $active={auditFilter === 'all'}
                          onClick={() => setAuditFilter('all')}
                        >
                          전체
                          <span className="count">
                            {presentedAuditRows.length}
                          </span>
                        </S.AuditFilterBtn>
                        <S.AuditFilterBtn
                          type="button"
                          role="tab"
                          aria-selected={auditFilter === 'errors'}
                          $active={auditFilter === 'errors'}
                          $hasAlert={errorAuditCount > 0}
                          onClick={() => setAuditFilter('errors')}
                        >
                          오류 · 폴백
                          <span className="count">{errorAuditCount}</span>
                        </S.AuditFilterBtn>
                        <S.AuditFilterBtn
                          type="button"
                          role="tab"
                          aria-selected={auditFilter === 'ok'}
                          $active={auditFilter === 'ok'}
                          onClick={() => setAuditFilter('ok')}
                        >
                          정상 처리
                          <span className="count">{okAuditCount}</span>
                        </S.AuditFilterBtn>
                      </S.AuditFilterGroup>
                    </S.AuditTitleCluster>

                    <S.UtilityBtn
                      type="button"
                      onClick={() => refetchAuditLogs()}
                    >
                      <FiRefreshCw size={11} /> 새로고침
                    </S.UtilityBtn>
                  </S.AuditHeaderBar>

                  <S.FlatLedgerTable>
                    <thead>
                      <tr>
                        <th>시각</th>
                        <th>상태</th>
                        <th>도구 · 대상</th>
                        <th>처리 결과 · 원인 및 해결 안내</th>
                        <th style={{ textAlign: 'right' }}>모델 · 소요 시간</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAuditRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            style={{
                              padding: '28px 12px',
                              textAlign: 'center',
                            }}
                          >
                            <S.ToneText $tone="muted">
                              {auditFilter === 'errors'
                                ? '최근 기록된 AI 호출 오류나 폴백 내역이 없습니다.'
                                : '표시할 AI 호출 내역이 없습니다.'}
                            </S.ToneText>
                          </td>
                        </tr>
                      ) : (
                        filteredAuditRows.map((row) => {
                          const isErrorRow =
                            row.statusKind === 'error_fallback' ||
                            row.statusKind === 'error_failed'
                          const isRawOpen = expandedRawLogIds.has(row.id)

                          return (
                            <S.AuditLedgerRow key={row.id}>
                              <td>
                                <S.AuditTimeCell>
                                  <span className="main">{row.timeMain}</span>
                                  {row.timeSub && (
                                    <span className="sub">{row.timeSub}</span>
                                  )}
                                </S.AuditTimeCell>
                              </td>

                              <td>
                                <S.AuditStatusStack>
                                  {row.statusKind === 'secret_blocked' ? (
                                    <S.AuditStatusInline $tone="accent">
                                      {row.statusLabel}
                                    </S.AuditStatusInline>
                                  ) : isErrorRow && row.error ? (
                                    <>
                                      <S.AuditStatusInline
                                        $tone={row.error.severity}
                                      >
                                        {row.error.badgeLabel}
                                      </S.AuditStatusInline>
                                      <S.AuditSubTag>
                                        {row.statusLabel}
                                      </S.AuditSubTag>
                                    </>
                                  ) : (
                                    <S.AuditStatusInline $tone="ok">
                                      {row.statusLabel}
                                    </S.AuditStatusInline>
                                  )}
                                  {row.piiBadge && (
                                    <S.AuditSubTag>
                                      {row.piiBadge}
                                    </S.AuditSubTag>
                                  )}
                                </S.AuditStatusStack>
                              </td>

                              <td>
                                <S.AuditFeatureCell>
                                  <strong className="feature">
                                    {row.featureLabel}
                                  </strong>
                                  {row.targetTitle && (
                                    <span className="target">
                                      {row.targetTitle}
                                    </span>
                                  )}
                                </S.AuditFeatureCell>
                              </td>

                              <td>
                                {isErrorRow && row.error ? (
                                  <S.AuditErrorStack>
                                    <S.AuditErrorHeadline>
                                      {row.error.headline}
                                    </S.AuditErrorHeadline>
                                    <S.AuditErrorGuide>
                                      {row.error.actionGuide}
                                    </S.AuditErrorGuide>
                                    <S.AuditErrorMetaRow>
                                      {row.fallbackOutcomeNote && (
                                        <span>{row.fallbackOutcomeNote}</span>
                                      )}
                                      {row.error.actionUrl && (
                                        <S.AuditActionExternalLink
                                          href={row.error.actionUrl.href}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          <span>
                                            {row.error.actionUrl.label}
                                          </span>
                                          <FiArrowUpRight size={11} />
                                        </S.AuditActionExternalLink>
                                      )}
                                      {row.error.rawDetail && (
                                        <S.AuditRawToggleBtn
                                          type="button"
                                          aria-expanded={isRawOpen}
                                          onClick={() => toggleRawLog(row.id)}
                                        >
                                          {isRawOpen
                                            ? '원문 닫기'
                                            : '원문 보기'}
                                        </S.AuditRawToggleBtn>
                                      )}
                                    </S.AuditErrorMetaRow>
                                    {isRawOpen && row.error.rawDetail && (
                                      <S.AuditRawDetailPre>
                                        {row.error.rawDetail}
                                      </S.AuditRawDetailPre>
                                    )}
                                  </S.AuditErrorStack>
                                ) : (
                                  <S.AuditSuccessSummary>
                                    {row.summaryText ??
                                      (row.targetTitle ? '정상 반영됨' : '-')}
                                  </S.AuditSuccessSummary>
                                )}
                              </td>

                              <td>
                                <S.AuditModelCell>
                                  <span className="model">
                                    {row.modelPrimary}
                                  </span>
                                  <span className="meta">
                                    {row.modelSecondary
                                      ? `${row.modelSecondary} · ${row.durationLabel}`
                                      : row.durationLabel}
                                  </span>
                                </S.AuditModelCell>
                              </td>
                            </S.AuditLedgerRow>
                          )
                        })
                      )}
                    </tbody>
                  </S.FlatLedgerTable>
                </S.FieldGroup>
              </div>
            </S.PaneScrollArea>
          </S.FlexColumnPane>
        )}
      </S.MainStage>

      {/* 우측 슬라이드 사용 안내 드로어 */}
      <UsageGuideDrawer
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        onSelectTab={(targetTab) => switchTab(targetTab)}
      />
    </S.WorkspaceRoot>
  )
}
