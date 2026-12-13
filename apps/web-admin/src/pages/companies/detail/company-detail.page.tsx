import {
  type KeyboardEvent,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import {
  FiArrowLeft,
  FiBriefcase,
  FiCamera,
  FiExternalLink,
  FiSliders,
  FiTrash2,
} from 'react-icons/fi'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'

import type { UpdateCompanyInput } from '@/shared/api/company'
import { useDocumentTitle } from '@/shared/hooks/use-document-title.hook'
import { CommentSection } from '@/entities/comment'
import { EventInlineModal } from '@/widgets/event/event-inline-modal/event-inline-modal'
import { getUploadImageUrl, uploadImage } from '@/shared/api/upload'
import { companyLifespanLabel } from '@/shared/lib/company-lifespan'
import { toPartialDateString } from '@/shared/lib/iso-date'
import { companyApi } from '@/shared/api/company'
import { pathKeys } from '@/shared/router'
import { confirm } from '@/shared/ui/confirm-dialog'
import { notify } from '@/shared/ui/toast'
import {
  COMPANY_STATUS_META,
  COMPANY_STATUS_ORDER,
  CompanyRegisterModal,
} from '@/widgets/company-form'
import { SmartErrorBoundary } from '@/shared/ui/error-handler/smart-error-boundary'
import { WeaponOriginList } from '@/widgets/weapon/weapon-origin-list'
import {
  InlineDateRange,
  InlineEditProvider,
  InlineRichText,
  InlineSelect,
  type InlineSelectOption,
  InlineText,
} from '@/shared/ui/inline-edit'

import { CompanyCategoriesModule } from './company-categories-module'
import * as S from './company-detail.styles'
import { CompanyAnalystModule } from './company-analyst-module'
import { CompanyFacilitiesModule } from './company-facilities-module'
import { CompanyHistorySection } from './company-history-section'
import { CompanyOutlookModule } from './company-outlook-module'
import { CompanyProductsModule } from './company-products-module'
import { CompanyStockModule } from './company-stock-module'
import { CompanySaveStatus } from './company-save-status'
import { CompanySummaryCard } from './company-summary-card'
import {
  CompanyFoundingSection,
  CompanyRecentHistory,
  CompanyRelatedEventsSection,
} from './company-overview-extras'
import type { EventPreviewRequest } from './company-related-events.lib'
import {
  useCompanyDetail,
  useCompanyMutation,
  useCompanyRelatedEvents,
} from './use-company-detail'

/** 상태 선택지 — 목록·모달·사이드바와 같은 출처에서 파생(라벨 사본이 두 벌이던 것, 검토 F10) */
const STATUS_OPTIONS: InlineSelectOption[] = COMPANY_STATUS_ORDER.map((status) => ({
  value: status,
  label: COMPANY_STATUS_META[status].label,
}))

/** 8개 섹션을 주제 그룹(탭)으로 묶어 한 번에 한 그룹만 — 세로 스크롤 절감 + 전체폭 활용. */
const GROUPS = [
  { id: 'overview', label: '개요', hint: '회사 소개' },
  /* 연혁은 기업 문서의 등뼈라 제품과 한 탭에 섞지 않는다 — 긴 타임라인 뒤에 제품이 묻혔다 */
  { id: 'history', label: '연혁', hint: '시간순 기록' },
  { id: 'business', label: '사업', hint: '제품 · 기술' },
  { id: 'finance', label: '재무', hint: '주가 · 목표주가 · 전망' },
  { id: 'ops', label: '운영', hint: '시설 · 업종' },
] as const

type GroupId = (typeof GROUPS)[number]['id']

const CompanyDetailPage = () => {
  const { id } = useParams<{ id: string }>()

  if (!id) {
    return (
      <S.Page>
        <S.PageInner>
          <S.StateBox>
            <S.ErrorText>잘못된 접근입니다.</S.ErrorText>
            <S.BackLink to={pathKeys.companies.root()}>
              <FiArrowLeft /> 목록으로
            </S.BackLink>
          </S.StateBox>
        </S.PageInner>
      </S.Page>
    )
  }

  return (
    <SmartErrorBoundary key={id} FallbackComponent={CompanyDetailError}>
      <Suspense fallback={<CompanyDetailLoading />}>
        <CompanyDetailContent companyId={id} />
      </Suspense>
    </SmartErrorBoundary>
  )
}

function CompanyDetailContent({ companyId }: { companyId: string }) {
  const company = useCompanyDetail(companyId)
  useDocumentTitle(company.name)

  const navigate = useNavigate()
  const mutation = useCompanyMutation(companyId)
  /* 기본 정보 수정 — 옛 /companies/:id/edit 페이지 대신 모달 */
  const [editOpen, setEditOpen] = useState(false)

  const logoInputRef = useRef<HTMLInputElement>(null)
  const [logoUploading, setLogoUploading] = useState(false)
  const handleLogoFile = async (file: File) => {
    setLogoUploading(true)
    try {
      const uploaded = await uploadImage(file, 'companies')
      onPatch({ logoUrl: uploaded.url })
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '로고를 올리지 못했습니다.')
    } finally {
      setLogoUploading(false)
    }
  }
  const relatedEvents = useCompanyRelatedEvents(companyId)
  /**
   * 사건 미리보기 — 사건을 누르면 페이지로 바로 가지 않고 모달부터(설립 사건·관련 사건·연혁 노드·'사건 ↗').
   * 기업 문서를 읽다가 사건을 확인하고 돌아오는 흐름이 대부분이라, 이동은 모달의 '상세로 이동'에서만.
   */
  const [eventPreview, setEventPreview] = useState<EventPreviewRequest | null>(null)
  const foundingEvents = useMemo(
    () => (relatedEvents.data ?? []).filter((event) => event.role === 'FOUNDED'),
    [relatedEvents.data],
  )

  /* 삭제 — 목록에만 있던 동작을 상세에도. 인물 경력이 걸려 있으면 서버가 409로 막는다. */
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState(false)
  const handleDelete = async () => {
    if (deleting) return
    const ok = await confirm({
      title: '기업 삭제',
      message: `'${company.name}'을(를) 삭제합니다. 연혁·제품·주가·시설 기록도 함께 지워지며 되돌릴 수 없습니다.`,
      confirmLabel: '삭제',
      danger: true,
    })
    if (!ok) return
    setDeleting(true)
    try {
      await companyApi.delete(companyId)
      queryClient.removeQueries({ queryKey: ['companies', 'detail', companyId] })
      void queryClient.invalidateQueries({ queryKey: ['companies'] })
      notify.success(`'${company.name}'을(를) 삭제했습니다.`)
      navigate(pathKeys.companies.root())
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '삭제에 실패했습니다.')
      setDeleting(false)
    }
  }
  const onPatch = useCallback(
    (patch: UpdateCompanyInput) => mutation.mutate(patch),
    [mutation],
  )

  /* 마지막 저장 성공 시각 — SaveStatus "방금 저장됨" 플래시 트리거. */
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const lastHandledRef = useRef(0)
  useEffect(() => {
    if (mutation.isSuccess && mutation.submittedAt !== lastHandledRef.current) {
      lastHandledRef.current = mutation.submittedAt
      setLastSavedAt(Date.now())
    }
  }, [mutation.isSuccess, mutation.submittedAt])

  const onPersonClick = useCallback(
    (personId: string) => navigate(pathKeys.personsTimelineDetail(personId)),
    [navigate],
  )

  /*
   * 탭은 URL(?tab=)이 정본 — 새로고침·뒤로가기·링크 공유 때 보던 탭이 유지된다(검토 F7).
   * replace라 탭을 오갈 때마다 기록이 쌓여 '뒤로'가 탭을 하나씩 되감는 일은 없다. 개요는 파라미터 없음.
   */
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const activeGroup: GroupId = GROUPS.some((group) => group.id === tabParam)
    ? (tabParam as GroupId)
    : 'overview'
  const setActiveGroup = useCallback(
    (next: GroupId) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          if (next === 'overview') params.delete('tab')
          else params.set('tab', next)
          return params
        },
        { replace: true },
      ),
    [setSearchParams],
  )

  /** ←/→/Home/End로 탭 이동(ARIA 탭 패턴, 검토 F8) — 포커스와 선택이 함께 옮겨 간다 */
  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    event.preventDefault()
    const current = GROUPS.findIndex((group) => group.id === activeGroup)
    const last = GROUPS.length - 1
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowLeft'
            ? current === 0
              ? last
              : current - 1
            : current === last
              ? 0
              : current + 1
    const next = GROUPS[nextIndex].id
    setActiveGroup(next)
    tabsRef.current
      ?.querySelector<HTMLButtonElement>(`#company-tab-${next}`)
      ?.focus()
  }
  /*
   * 탭 바는 sticky라 길게 내려 읽다가 탭을 바꾸면 새 패널의 *중간*이 보인다.
   * 탭이 붙어 있는 상태(앵커가 탭 위로 지나감)일 때만 앵커로 되감아 패널을 처음부터 보여 준다 —
   * 붙지 않았으면 히어로가 보이는 자리 그대로 둔다.
   */
  const tabsAnchorRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<HTMLDivElement>(null)
  const isFirstGroupRef = useRef(true)
  useEffect(() => {
    if (isFirstGroupRef.current) {
      isFirstGroupRef.current = false
      return
    }
    const anchor = tabsAnchorRef.current
    const tabs = tabsRef.current
    if (!anchor || !tabs) return
    if (anchor.getBoundingClientRect().top < tabs.getBoundingClientRect().top - 1) {
      anchor.scrollIntoView({ block: 'start' })
    }
  }, [activeGroup])

  const country = company.country ?? company.historicalCountry ?? null
  const websiteUrl = company.websiteUrl ?? ''
  const logoSrc = getUploadImageUrl(company.logoUrl)
  const lifespan = companyLifespanLabel(company)
  const statusTone = company.status
    ? COMPANY_STATUS_META[company.status].tone
    : null
  /* 탭 옆 건수 — 어느 탭에 기록이 있는지 열어 보기 전에 알 수 있게 */
  const groupCounts: Record<GroupId, number> = {
    overview: 0,
    history: company.histories?.length ?? 0,
    business: company.products?.length ?? 0,
    finance:
      (company.stockPoints?.length ?? 0) +
      (company.analystRatings?.length ?? 0) +
      (company.outlooks?.length ?? 0),
    ops: (company.facilities?.length ?? 0) + (company.categories?.length ?? 0),
  }

  const overviewSection = useMemo(
    () => (
      <S.Section id="company-overview">
        <S.SectionHeader>
          <S.SectionTitle>개요</S.SectionTitle>
        </S.SectionHeader>
        <S.SectionBody>
          <InlineRichText
            value={company.description ?? ''}
            onSave={(next) => onPatch({ description: next })}
            placeholder="회사의 성격·사업·역사적 의의를 자유롭게 적어보세요. 인물·사건을 인라인으로 링크할 수 있습니다."
            onPersonClick={onPersonClick}
            label="개요"
          />
        </S.SectionBody>
      </S.Section>
    ),
    [company.description, onPatch, onPersonClick],
  )

  return (
    <InlineEditProvider imageCategory="attachments">
      <S.Page>
        <S.WorkspaceTopBar aria-label="기업 워크스페이스 상단 바">
          <S.TopBarLeft>
            <S.BackLink to={pathKeys.companies.root()}>
              <FiArrowLeft /> 기업 목록
            </S.BackLink>
            {country && (
              <>
                <S.TopBarSep aria-hidden>·</S.TopBarSep>
                <S.TopBarCrumb to={pathKeys.countryDetail(country.id)}>
                  {country.name}
                </S.TopBarCrumb>
              </>
            )}
          </S.TopBarLeft>
          <S.TopBarRight>
            <CompanySaveStatus
              inline
              isPending={mutation.isPending}
              lastSavedAt={lastSavedAt}
              isError={mutation.isError}
              errorMessage={
                mutation.error instanceof Error ? mutation.error.message : null
              }
            />
            <S.EditBasicsBtn type="button" onClick={() => setEditOpen(true)}>
              <FiSliders aria-hidden /> 기본 정보 수정
            </S.EditBasicsBtn>
            <S.DeleteBtn
              type="button"
              onClick={() => void handleDelete()}
              disabled={deleting}
              aria-label={`${company.name} 삭제`}
              title="기업 삭제"
            >
              <FiTrash2 aria-hidden />
            </S.DeleteBtn>
          </S.TopBarRight>
        </S.WorkspaceTopBar>
        <S.PageInner>
          <S.Hero>
            <S.HeroIdentity>
              {/* 로고 — 눌러서 이미지 파일을 올린다(검토 F12). 예전엔 등록 모달에 URL을 붙여넣는 길뿐이었다 */}
              <S.LogoUpload
                type="button"
                onClick={() => logoInputRef.current?.click()}
                disabled={logoUploading}
                aria-label={logoSrc ? '로고 이미지 바꾸기' : '로고 이미지 올리기'}
                title={logoSrc ? '로고 바꾸기' : '로고 올리기'}
              >
                <S.Logo $hasLogo={!!logoSrc}>
                  {logoSrc ? (
                    <img src={logoSrc} alt="" />
                  ) : (
                    company.name.trim().charAt(0).toUpperCase() || (
                      <FiBriefcase aria-hidden />
                    )
                  )}
                </S.Logo>
                <S.LogoOverlay $busy={logoUploading} aria-hidden>
                  {logoUploading ? <S.Spinner /> : <FiCamera />}
                </S.LogoOverlay>
              </S.LogoUpload>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void handleLogoFile(file)
                }}
              />
              <S.HeroNameRow>
                <S.HeroTitleLine>
                  <S.HeroName>
                    <InlineText
                      value={company.name}
                      onSave={(next) => onPatch({ name: next })}
                      placeholder="회사명"
                      label="회사명"
                      validate={(val) => (val.trim() ? null : '회사명은 필수입니다')}
                    />
                  </S.HeroName>
                  <S.StatusPill $tone={statusTone}>
                    <InlineSelect
                      value={company.status ?? ''}
                      options={STATUS_OPTIONS}
                      onSave={(next) =>
                        onPatch({
                          status: (next || null) as UpdateCompanyInput['status'],
                        })
                      }
                      placeholder="상태"
                      label="상태"
                    />
                  </S.StatusPill>
                </S.HeroTitleLine>
                <S.HeroSubName>
                  <InlineText
                    value={company.shortName ?? ''}
                    onSave={(next) => onPatch({ shortName: next })}
                    placeholder="약칭·티커"
                    label="약칭"
                  />
                  <InlineText
                    value={company.localName ?? ''}
                    onSave={(next) => onPatch({ localName: next })}
                    placeholder="원어명"
                    label="원어명"
                  />
                </S.HeroSubName>
              </S.HeroNameRow>
            </S.HeroIdentity>

            {/* 사실 띠 — 흩어져 있던 메타 3줄을 라벨·값 칸으로 한 줄에.
                관계 FK(국가·본사·창립자)는 인라인 편집이 없어 '기본 정보 수정' 모달에서 고친다. */}
            <S.FactStripFrame>
            <S.FactStrip>
              <S.Fact>
                <dt>설립 · 해산</dt>
                <dd>
                  <InlineDateRange
                    startDate={company.foundedAt}
                    startDatePrecision={company.foundedAtPrecision}
                    endDate={company.dissolvedAt}
                    endDatePrecision={company.dissolvedAtPrecision}
                    allowPartial
                    withTime={false}
                    onSave={(patch) => {
                      // 고른 정밀도대로 잘라 보낸다('1851'·'1851-03'·'1851-03-09') — 서버가 모양에서 정밀도를 파생
                      const next: UpdateCompanyInput = {}
                      if ('startDate' in patch)
                        next.foundedAt = toPartialDateString(patch.startDate, patch.startDatePrecision)
                      if ('endDate' in patch)
                        next.dissolvedAt = toPartialDateString(patch.endDate, patch.endDatePrecision)
                      onPatch(next)
                    }}
                    emptyLabel="설립일 미입력"
                    startPlaceholder="설립일"
                    endPlaceholder="해산일 (선택)"
                    label="설립·해산일"
                    blockBc
                  />
                </dd>
              </S.Fact>
              <S.Fact>
                <dt>존속</dt>
                <dd>{lifespan ?? <S.FactEmpty>—</S.FactEmpty>}</dd>
              </S.Fact>
              <S.Fact>
                <dt>국가</dt>
                <dd>
                  {country ? (
                    <>
                      {/* 현대·역사 국가 모두 같은 국가 상세 경로로 열린다(검토 F9) */}
                      <S.FactAnchor to={pathKeys.countryDetail(country.id)}>
                        {country.name}
                      </S.FactAnchor>
                      {!company.country && <S.FactNote>역사 국가</S.FactNote>}
                    </>
                  ) : (
                    <S.FactEmpty>—</S.FactEmpty>
                  )}
                </dd>
              </S.Fact>
              <S.Fact>
                <dt>본사</dt>
                <dd>
                  {company.headquartersCity?.name ?? <S.FactEmpty>—</S.FactEmpty>}
                </dd>
              </S.Fact>
              <S.Fact>
                <dt>창립자</dt>
                <dd>
                  {company.founder ? (
                    <S.FactLink
                      type="button"
                      onClick={() => onPersonClick(company.founder!.id)}
                    >
                      {company.founder.name}
                    </S.FactLink>
                  ) : (
                    <S.FactEmpty>—</S.FactEmpty>
                  )}
                </dd>
              </S.Fact>
              <S.Fact>
                <dt>웹사이트</dt>
                <dd>
                  <InlineText
                    value={websiteUrl}
                    onSave={(next) => onPatch({ websiteUrl: next })}
                    placeholder="미입력"
                    label="웹사이트"
                    validate={(value) =>
                      !value.trim() || /^https?:\/\//i.test(value.trim())
                        ? null
                        : 'http:// 또는 https:// 로 시작하는 주소만 가능합니다'
                    }
                  />
                  {websiteUrl && (
                    <S.ExternalLink
                      href={websiteUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label="웹사이트 새 창으로 열기"
                      title="새 창으로 열기"
                    >
                      <FiExternalLink />
                    </S.ExternalLink>
                  )}
                </dd>
              </S.Fact>
            </S.FactStrip>
            </S.FactStripFrame>
          </S.Hero>

          <div ref={tabsAnchorRef} />
          <S.TabBar
            ref={tabsRef}
            role="tablist"
            aria-label="기업 정보 보기"
            onKeyDown={handleTabKeyDown}
          >
            {GROUPS.map((group) => {
              const count = groupCounts[group.id]
              return (
                <S.Tab
                  key={group.id}
                  type="button"
                  role="tab"
                  id={`company-tab-${group.id}`}
                  aria-controls={`company-panel-${group.id}`}
                  $active={activeGroup === group.id}
                  aria-selected={activeGroup === group.id}
                  // 탭 목록 전체가 Tab 정지점 하나 — 나머지는 방향키로
                  tabIndex={activeGroup === group.id ? 0 : -1}
                  title={group.hint}
                  onClick={() => setActiveGroup(group.id)}
                >
                  {group.label}
                  {count > 0 && <S.TabCount>{count}</S.TabCount>}
                </S.Tab>
              )
            })}
          </S.TabBar>

          <S.Body>
            <S.Main>
              <S.GroupPanel
                $active={activeGroup === 'overview'}
                role="tabpanel"
                id="company-panel-overview"
                aria-labelledby="company-tab-overview"
              >
                <S.GroupGrid $aside>
                  <S.GridCell>
                    <S.OverviewStack>
                      {overviewSection}
                      <CompanyFoundingSection
                        value={company.foundingBackground ?? null}
                        onSave={(next) => onPatch({ foundingBackground: next })}
                        onPersonClick={onPersonClick}
                        foundingEvents={foundingEvents}
                        onEventClick={setEventPreview}
                      />
                      <CompanyRelatedEventsSection
                        companyId={companyId}
                        events={relatedEvents.data}
                        isLoading={relatedEvents.isLoading}
                        isError={relatedEvents.isError}
                        onRetry={() => void relatedEvents.refetch()}
                        onEventClick={setEventPreview}
                      />
                      <CompanyRecentHistory
                        histories={company.histories ?? []}
                        onShowAll={() => setActiveGroup('history')}
                      />
                      {/* 기업 댓글 — 사건 상세와 같은 공용 스레드(ownerType=COMPANY, 검토 F13) */}
                      <S.Section id="comments">
                        <S.SectionHeader>
                          <S.SectionTitle>댓글</S.SectionTitle>
                        </S.SectionHeader>
                        <CommentSection ownerType="COMPANY" recordId={companyId} />
                      </S.Section>
                    </S.OverviewStack>
                  </S.GridCell>
                  <S.GridCell $sticky>
                    <CompanySummaryCard company={company} />
                  </S.GridCell>
                </S.GroupGrid>
              </S.GroupPanel>

              <S.GroupPanel
                $active={activeGroup === 'history'}
                role="tabpanel"
                id="company-panel-history"
                aria-labelledby="company-tab-history"
              >
                <S.GroupGrid $reading>
                  <S.GridCell>
                    <CompanyHistorySection
                      histories={company.histories ?? []}
                      relatedEvents={relatedEvents.data}
                      onEventClick={setEventPreview}
                      onPatch={onPatch}
                      onPersonClick={onPersonClick}
                    />
                  </S.GridCell>
                </S.GroupGrid>
              </S.GroupPanel>

              <S.GroupPanel
                $active={activeGroup === 'business'}
                role="tabpanel"
                id="company-panel-business"
                aria-labelledby="company-tab-business"
              >
                <S.GroupGrid $reading>
                  <S.GridCell $card>
                    <CompanyProductsModule
                      products={company.products ?? []}
                      onPatch={onPatch}
                      onPersonClick={onPersonClick}
                    />
                    {/* 병기 카탈로그에서 이 기업을 제조사로 둔 것 — 없으면 그리지 않는다 */}
                    <WeaponOriginList
                      title="생산 병기·장비"
                      filter={{ manufacturerCompanyId: companyId }}
                      showCountry
                    />
                  </S.GridCell>
                </S.GroupGrid>
              </S.GroupPanel>

              <S.GroupPanel
                $active={activeGroup === 'finance'}
                role="tabpanel"
                id="company-panel-finance"
                aria-labelledby="company-tab-finance"
              >
                <S.GroupGrid>
                  <S.GridCell $wide $card>
                    <CompanyStockModule
                      stockPoints={company.stockPoints ?? []}
                      financialCommentary={company.financialCommentary ?? null}
                      forecastBand={(() => {
                        const bandOf = (entry: (typeof company.outlooks)[number]) => {
                          // 범위는 시나리오(비관/낙관) 우선, 없으면 예상 하단/상단.
                          const bear = entry.scenarios?.find(
                            (scn) => scn.kind === 'BEAR',
                          )?.targetPrice
                          const bull = entry.scenarios?.find(
                            (scn) => scn.kind === 'BULL',
                          )?.targetPrice
                          const low = bear ?? entry.expectedLow
                          const high = bull ?? entry.expectedHigh
                          return low != null && high != null
                            ? {
                                low,
                                high,
                                target: entry.targetPrice,
                                stance: entry.stance,
                              }
                            : null
                        }
                        for (const entry of company.outlooks ?? []) {
                          const band = bandOf(entry)
                          if (band) return band
                        }
                        return null
                      })()}
                      onPatch={onPatch}
                      onPersonClick={onPersonClick}
                    />
                  </S.GridCell>
                  <S.GridCell $card>
                    <CompanyAnalystModule
                      analystRatings={company.analystRatings ?? []}
                      currentPrice={
                        [...(company.stockPoints ?? [])]
                          .reverse()
                          .find((point) => point.price != null)?.price ?? null
                      }
                      onPatch={onPatch}
                      onPersonClick={onPersonClick}
                    />
                  </S.GridCell>
                  <S.GridCell $card>
                    <CompanyOutlookModule
                      outlooks={company.outlooks ?? []}
                      currentPrice={
                        [...(company.stockPoints ?? [])]
                          .reverse()
                          .find((point) => point.price != null)?.price ?? null
                      }
                      onPatch={onPatch}
                      onPersonClick={onPersonClick}
                    />
                  </S.GridCell>
                </S.GroupGrid>
              </S.GroupPanel>

              <S.GroupPanel
                $active={activeGroup === 'ops'}
                role="tabpanel"
                id="company-panel-ops"
                aria-labelledby="company-tab-ops"
              >
                <S.GroupGrid>
                  <S.GridCell $wide $card>
                    <CompanyCategoriesModule
                      categories={company.categories ?? []}
                      onPatch={onPatch}
                    />
                  </S.GridCell>
                  <S.GridCell $wide $card>
                    <CompanyFacilitiesModule
                      facilities={company.facilities ?? []}
                      onPatch={onPatch}
                      onPersonClick={onPersonClick}
                    />
                  </S.GridCell>
                </S.GroupGrid>
              </S.GroupPanel>
            </S.Main>
          </S.Body>
        </S.PageInner>
      </S.Page>
      <EventInlineModal
        eventId={eventPreview?.eventId ?? null}
        onClose={() => setEventPreview(null)}
        onNavigate={(eventId) => {
          setEventPreview(null)
          navigate(pathKeys.events.detail(eventId))
        }}
        personContext={
          eventPreview?.role || eventPreview?.note
            ? { label: '이 기업의 역할', role: eventPreview.role, note: eventPreview.note }
            : null
        }
      />
      <CompanyRegisterModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        companyId={companyId}
      />
    </InlineEditProvider>
  )
}

function CompanyDetailLoading() {
  return (
    <S.Page>
      <S.PageInner>
        <S.StateBox>
          <S.Spinner />
          <S.HelperText>기업 정보를 불러오는 중…</S.HelperText>
        </S.StateBox>
      </S.PageInner>
    </S.Page>
  )
}

function CompanyDetailError({ error }: { error: Error }) {
  const notFound = (error as { status?: number }).status === 404
  return (
    <S.Page>
      <S.PageInner>
        <S.StateBox>
          <S.ErrorText>
            {notFound ? '기업을 찾을 수 없습니다' : '기업을 불러오지 못했습니다.'}
          </S.ErrorText>
          {error.message && <S.HelperText>{error.message}</S.HelperText>}
          <S.BackLink to={pathKeys.companies.root()}>
            <FiArrowLeft /> 목록으로
          </S.BackLink>
        </S.StateBox>
      </S.PageInner>
    </S.Page>
  )
}

export { CompanyDetailPage }
export default CompanyDetailPage
