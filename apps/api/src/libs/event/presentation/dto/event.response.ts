import { EVENT_DOMAIN_VALUES, type EventDomainValue } from '../../domain/event-domain'
import { EVENT_TYPE_VALUES, type EventTypeValue } from '../../domain/event-type'
import type { EventSideView } from '../../application/event-side.service'
import type { CalendarSystemValue } from '../../domain/event.entity'
import type { StructuredPoint as StructuredPointView } from '../../../shared/structured-point'
import { ApiProperty } from '@nestjs/swagger'
import { EventPhaseDto } from './event-phase.dto'
import type { EventSeriesContextDto } from './event-series.dto'

export class EventResponseDto {
  @ApiProperty({ description: '사건 ID' })
  id!: string

  @ApiProperty({ description: '사건명' })
  title!: string

  @ApiProperty({ description: '부제 · 이칭·작전명', required: false, nullable: true })
  subtitle?: string | null

  @ApiProperty({ description: '원어 사건명', required: false, nullable: true })
  originalTitle?: string | null

  @ApiProperty({ description: '시작일 원 역법', required: false, nullable: true })
  startCalendar?: CalendarSystemValue | null

  @ApiProperty({ description: "시작일 원문 표기 — '선조 25년 4월 13일'", required: false, nullable: true })
  startDateOriginal?: string | null

  @ApiProperty({ description: '종료일 원 역법', required: false, nullable: true })
  endCalendar?: CalendarSystemValue | null

  @ApiProperty({ description: '종료일 원문 표기', required: false, nullable: true })
  endDateOriginal?: string | null

  @ApiProperty({ description: '개요 설명', required: false })
  description?: string | null

  @ApiProperty({ description: '시작일', required: false })
  startDate?: string | null

  @ApiProperty({ description: '시작일 정밀도: year(년만), month(년·월), day(년·월·일)', required: false })
  startDatePrecision?: string | null

  @ApiProperty({
    description:
      '월·일까지 아는 사건인가. false면 연도만 아는 사건이라 startDate의 01-01은 ' +
      '서버가 채운 값이다 — 달력의 특정 날짜에 찍으면 거짓이 된다. ' +
      '판정은 서버에서만 가능하다(합성된 startDate와 실제 DATETIME을 클라이언트는 구분 못 한다).',
    required: false,
  })
  isDayKnown?: boolean

  @ApiProperty({ description: '종료일', required: false })
  endDate?: string | null

  @ApiProperty({ description: '종료일 정밀도: year(년만), month(년·월), day(년·월·일)', required: false })
  endDatePrecision?: string | null

  @ApiProperty({ description: '위치 (자유 텍스트)', required: false })
  location?: string | null

  @ApiProperty({ description: '위치 메모 — 장소 이름(location)과 따로 두는 설명', required: false, nullable: true })
  locationNote?: string | null

  @ApiProperty({ description: '손으로 넣은 상위 사건의 국면 id — 비면 날짜로 자동 배정', required: false, nullable: true })
  phaseId?: string | null

  @ApiProperty({ description: '소속 정기 사건·회의 시리즈 ID (선택)', required: false, nullable: true })
  seriesId?: string | null

  @ApiProperty({ description: '시리즈 회차 번호 (예: 43)', required: false, nullable: true })
  seriesEdition?: number | null

  @ApiProperty({ description: "특수·합동 회차 표기 (예: '제44·45차', '특별 정상회의')", required: false, nullable: true })
  seriesEditionLabel?: string | null

  @ApiProperty({ description: '목록·상세 표시용 소속 시리즈 명칭 요약', required: false, nullable: true })
  seriesTitle?: string | null

  @ApiProperty({ description: "목록·상세 표시용 회차 배지 ('제43차', '제44·45차', '특별 정상회의')", required: false, nullable: true })
  editionBadge?: string | null

  @ApiProperty({ description: '상세 조회 전용 — 소속 정기 시리즈 맥락(이전/다음 회차 + 차기 개최 안내)', required: false, nullable: true })
  seriesContext?: EventSeriesContextDto | null

  @ApiProperty({
    description: '이 사건(묶음)의 국면 목록 — 상세 조회에서만. 국면은 사건이 아니라 구획(목차)',
    required: false,
    type: [EventPhaseDto],
  })
  phases?: EventPhaseDto[]

  @ApiProperty({ description: '대표 위치 위도(WGS84) — 경도와 짝', required: false, nullable: true, type: Number })
  locationLatitude?: number | null

  @ApiProperty({ description: '대표 위치 경도(WGS84) — 위도와 짝', required: false, nullable: true, type: Number })
  locationLongitude?: number | null

  @ApiProperty({ description: '분야 — 무엇에 관한 일인가. 2단계는 type(세부 분야)', enum: EVENT_DOMAIN_VALUES })
  domain!: EventDomainValue

  @ApiProperty({ description: '배경', required: false })
  background?: string | null

  @ApiProperty({ description: '여파', required: false })
  aftermath?: string | null

  @ApiProperty({
    description: '키워드 (동일 사건 매핑용)',
    required: false,
    type: 'array',
    items: { type: 'string' },
  })
  keywords?: string[] | null

  @ApiProperty({ description: '상위 사건 ID (주 상위 — 루트판정·트리·breadcrumb 기준)', required: false })
  parentEventId?: string | null

  @ApiProperty({
    description:
      '사건 종류 — SINGLE(단일: 하위 없음, 본문에 전개까지) / COLLECTION(묶음: 전개=하위 사건, ' +
      '본문은 배경·여파만). 생략하면 SINGLE. 단일→묶음 전환은 POST /events/:id/split.',
    enum: ['SINGLE', 'COLLECTION'],
  })
  kind!: 'SINGLE' | 'COLLECTION'

  @ApiProperty({ description: '세부 분야 — 분야의 2단계, 붙는 기록을 정한다. 없으면 null', enum: EVENT_TYPE_VALUES, nullable: true })
  type!: EventTypeValue | null

  @ApiProperty({ description: '상위 사건 정보 (주 상위)', required: false })
  parentEvent?: EventResponseDto

  @ApiProperty({
    description:
      '주 상위와의 연결 사유(EventHierarchyReason — 쌍 this↔parentEventId). ' +
      '상세 응답에만 실림. 없으면 undefined.',
    required: false,
  })
  parentLinkReason?: string | null

  @ApiProperty({ description: '하위 사건 목록 (주 상위 기준)', required: false })
  childEvents?: EventResponseDto[]

  @ApiProperty({
    description:
      '사건 중 숨진 참여 인물(전사·처형·피살·자결 등, Person 사망 필드에서 파생) — 목록 응답에서만, 없으면 생략',
    required: false,
  })
  deathsAtEvent?: Array<{
    personId: string
    /** 표시명 */
    name: string
    /** '전사' · '처형' · '피살' · '자결' · '사망' */
    label: string
    /** '2025.6.13' */
    dateLabel: string | null
  }>

  @ApiProperty({
    description:
      '쌍 스코프 연결 사유 — childEvents/extraChildren 원소로 실릴 때 (그 자식↔이 사건) ' +
      '링크의 사유. 사건 자체의 속성이 아니라 부모-자식 쌍의 주석이라 목록 원소에서만 의미. ' +
      '상세 응답에만 실림, 없으면 undefined.',
    required: false,
  })
  reason?: string | null

  @ApiProperty({
    description:
      '추가 상위 사건 목록(EventParentLink — 주 상위 외 다중 상위). ' +
      '상세 응답에만 실림(include 경로 conditional), 소프트삭제 부모는 걸러짐. ' +
      '정렬: 연결 오래된 순(createdAt asc → id asc). reason=쌍 연결 사유(없으면 undefined).',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        reason: { type: 'string', nullable: true },
      },
    },
  })
  extraParents?: Array<{ id: string; title: string; reason?: string | null }>

  @ApiProperty({
    description:
      '추가 상위 *개수*(EventParentLink, 살아있는 부모만 — 소프트삭제 부모 제외 필터 카운트). ' +
      '목록 응답(getAllEvents 루트·자식)의 배지 근거 — 상세는 extraParents 배열이 정본. ' +
      '_count 미로드 경로에선 undefined(미로드 vs 0 구분 계약, extraParents와 동일).',
    required: false,
  })
  extraParentCount?: number

  @ApiProperty({
    description:
      '관련 사건(EventRelation) *개수* — 이 사건이 출발점·도착점인 관계의 합(소프트삭제 상대 제외). ' +
      '목록 응답의 행 표지 근거 — 상세는 GET /events/:id/relations가 정본. _count 미로드 경로에선 undefined.',
    required: false,
  })
  relatedCount?: number

  @ApiProperty({
    description:
      '추가 하위 사건 목록(EventParentLink 역방향 — 이 사건을 추가 상위로 갖는 사건들). ' +
      '읽기전용 표시용 — 편집은 자식 쪽에서. 소프트삭제 자식은 걸러짐. reason=쌍 연결 사유.',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        reason: { type: 'string', nullable: true },
      },
    },
  })
  extraChildren?: Array<{
    id: string
    title: string
    reason?: string | null
    /** 전개 타임라인(D2)용 — 상세 응답에서만 */
    startDate?: string | null
    startDatePrecision?: string | null
    endDate?: string | null
    endDatePrecision?: string | null
  }>

  @ApiProperty({ description: '도시 ID', required: false })
  cityId?: string | null

  @ApiProperty({ description: '도시 정보 (편집 폼 위치 복원용)', required: false })
  city?: {
    id: string
    name: string
  } | null

  @ApiProperty({ description: '행정구역 ID', required: false })
  administrativeDivisionId?: string | null

  @ApiProperty({ description: '행정구역 정보 (편집 폼 위치 복원용)', required: false })
  administrativeDivision?: {
    id: string
    name: string
  } | null

  @ApiProperty({ description: '역사적 국가 ID', required: false })
  historicalCountryId?: string | null

  @ApiProperty({
    description: '사건 섹션 목록',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        content: { type: 'string' },
        order: { type: 'number' },
        sectionType: { type: 'string' },
      },
    },
  })
  eventSections?: Array<{
    id: string
    title: string
    content: string
    order: number
    sectionType: string
    /** 이 단락이 서술하는 하위 사건(D2) */
    subjectEventId?: string | null
  }>

  @ApiProperty({
    description: '사건 이미지 목록',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        imageUrl: { type: 'string' },
        caption: { type: 'string' },
        source: { type: 'string' },
        order: { type: 'number' },
        isPrimary: { type: 'boolean' },
      },
    },
  })
  eventImages?: Array<{
    id: string
    imageUrl: string
    caption?: string
    source?: string
    order: number
    isPrimary: boolean
  }>

  @ApiProperty({ 
    description: '썸네일 URL (eventImages의 isPrimary=true인 이미지)', 
    required: false
  })
  thumbnail?: string | null

  @ApiProperty({
    description: '관련 현대 국가 ID 목록',
    required: false,
    type: [String]
  })
  relatedCountryIds?: string[]

  @ApiProperty({
    description: '관련 역사적 국가 ID 목록',
    required: false,
    type: [String]
  })
  relatedHistoricalCountryIds?: string[]

  @ApiProperty({
    description: '관련 현대 국가 정보 목록 (role: EventCountryRole — INITIATOR/TARGET/PARTICIPANT/...)',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        flagEmoji: { type: 'string' },
        role: { type: 'string', nullable: true },
        roleDescription: { type: 'string', nullable: true },
        note: { type: 'string', nullable: true },
        sortOrder: { type: 'number' },
      },
    },
  })
  relatedCountries?: Array<{
    id: string
    name: string
    flagEmoji?: string
    /** 사건 내 역할 — 주도국은 INITIATOR. Timeline 대표 국가 선정도 이 값을 본다 */
    role?: string | null
    /** 역할 상세 — "이 나라가 이 사건에서 무엇을 했나" */
    roleDescription?: string | null
    note?: string | null
    /** 표시 순서 */
    sortOrder?: number
    /** 참여국 줄 id — 측정값(EVENT_PARTICIPANT)·진영 소속 편집의 대상 */
    participantId?: string | null
    /** 진영(D1) */
    sideId?: string | null
    sideName?: string | null
    sideColor?: string | null
    sideOutcome?: string | null
    sideOutcomeNote?: string | null
    participation?: string | null
    join?: StructuredPointView | null
    joinReason?: string | null
    withdraw?: StructuredPointView | null
    withdrawReason?: string | null
  }>

  @ApiProperty({
    description: '관련 역사적 국가 정보 목록 (role: EventCountryRole)',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        role: { type: 'string', nullable: true },
        roleDescription: { type: 'string', nullable: true },
        note: { type: 'string', nullable: true },
        sortOrder: { type: 'number' },
      },
    },
  })
  relatedHistoricalCountries?: Array<{
    id: string
    name: string
    role?: string | null
    roleDescription?: string | null
    note?: string | null
    sortOrder?: number
    /** 존속 기간 밖 사건이면 안내 문구(표시만, 건국·멸망 역할 제외) — 상세 응답에서만 */
    existenceWarning?: string | null
    /** 참여국 줄 id — 측정값(EVENT_PARTICIPANT)·진영 소속 편집의 대상 */
    participantId?: string | null
    /** 진영(D1) */
    sideId?: string | null
    sideName?: string | null
    sideColor?: string | null
    sideOutcome?: string | null
    sideOutcomeNote?: string | null
    participation?: string | null
    join?: StructuredPointView | null
    joinReason?: string | null
    withdraw?: StructuredPointView | null
    withdrawReason?: string | null
  }>

  @ApiProperty({
    description:
      '편을 바꿔 생긴 같은 나라의 뒷줄 (상세 조회에서만). relatedCountries·relatedHistoricalCountries엔 나라당 첫 줄만 싣는다',
    required: false,
  })
  countrySwitches?: Array<{
    countryId: string | null
    historicalCountryId: string | null
    name: string
    flagEmoji?: string | null
    role?: string | null
    participantId: string | null
    sideId?: string | null
    sideName?: string | null
    sideColor?: string | null
    sideOutcome?: string | null
    sideOutcomeNote?: string | null
    participation?: string | null
    join?: StructuredPointView | null
    joinReason?: string | null
    withdraw?: StructuredPointView | null
    withdrawReason?: string | null
  }>

  @ApiProperty({
    description:
      '이 사건에 걸린 조약 요약 (상세 조회에서만). 서명국·조항 전문은 GET /treaties/:id가 정본',
    required: false,
  })
  treaties?: Array<{
    /** TreatyEventLink 행 id — 연결 해제에 쓴다 */
    linkId: string
    linkType: 'SIGNING' | 'RATIFICATION' | 'VIOLATION' | 'RELATED'
    linkNote?: string | null
    id: string
    name: string
    alias?: string | null
    type: string
    signDate?: string | null
    location?: string | null
    summary?: string | null
    signatoryCount: number
    termCount: number
    /** 수명 — 체결(signDate) → 발효 → 만료 / 파기 */
    effectiveDate?: string | null
    expiryDate?: string | null
    violationDate?: string | null
    violationReason?: string | null
    /** 서명국 미리보기(앞 12곳) — 전체 수는 signatoryCount */
    signatories?: Array<{
      participationType: 'SIGNATORY' | 'GUARANTOR' | 'MEDIATOR' | 'RATIFIER' | 'OBSERVER'
      countryId: string | null
      historicalCountryId: string | null
      countryName: string | null
      personId: string | null
      personName: string | null
      tenureId?: string | null
      roleLabel?: string | null
    }>
    /** 조항 미리보기(앞 3개, 본문 140자 발췌) — 전체 수는 termCount */
    termsPreview?: Array<{
      id: string
      order: number
      title: string | null
      excerpt: string
      isSecret: boolean
    }>
  }>

  @ApiProperty({
    description: '관련 조직·기업 (상세 조회에서만). 기업이면 기업 상세 id와 최신 주가 1점',
    required: false,
  })
  organizations?: Array<{
    relationId: string
    role: string
    roleDescription: string | null
    organizationId: string
    name: string
    shortName: string | null
    type: string
    logoUrl: string | null
    companyId: string | null
    latestStock: {
      date: string | null
      price: string | null
      marketCap: string | null
      currency: string | null
    } | null
  }>

  @ApiProperty({
    description: '관련 정당 목록 — EventPoliticalPartyRelation (상세 조회에서만)',
    required: false,
  })
  politicalParties?: Array<{
    relationId: string
    role: string
    roleDescription: string | null
    note: string | null
    sideId: string | null
    partyId: string
    name: string
    shortName: string | null
    localName: string | null
    ideology: string | null
    position: string | null
    brandColor: string | null
    logoUrl: string | null
    foundedDate: string | null
    dissolvedDate: string | null
    country: { id: string; name: string } | null
    historicalCountry: { id: string; name: string } | null
  }>

  @ApiProperty({
    description: '이 사건을 서사로 가진 선거 (상세 조회에서만). 결과는 GET /elections/:id가 정본',
    required: false,
  })
  elections?: Array<{
    id: string
    name: string
    pollDate: string | null
    electionType?: string | null
    totalSeats?: number | null
    voterTurnoutPercent?: number | null
    countryId?: string | null
    historicalCountryId?: string | null
  }>

  @ApiProperty({
    description: '이 사건으로 출범·전환된 헌정 체제 목록 (상세 조회에서만)',
    required: false,
  })
  politicalSystemsFounded?: Array<{
    id: string
    name: string | null
    governmentForm: string | null
    legislatureType: string | null
    startEra: string | null
    startYear: number | null
    endEra: string | null
    endYear: number | null
    isCurrent: boolean
    countryId: string | null
    historicalCountryId: string | null
    countryName: string | null
    constitutionLaw: { id: string; name: string } | null
  }>

  @ApiProperty({
    description: '이 사건으로 시작된 재임·재위(취임·즉위) (상세 조회에서만)',
    required: false,
  })
  accessions?: Array<{
    recordId: string
    /** 재위(군주직)인가 */
    isMonarchical: boolean
    personId: string
    personName: string
    title: string | null
    regnalName: string | null
    countryName: string | null
    startYear: number | null
    endYear: number | null
    accessionEventId: string | null
  }>

  @ApiProperty({
    description: '관련 인물 목록 — PersonEvent 행. 인물별 role(역할) + note(시점 서술, 장문)',
    required: false,
  })
  relatedPersons?: Array<{
    /** PersonEvent 행 PK */
    id: string
    personId: string
    /** 그 사건에서의 역할 (자유 텍스트) */
    role?: string | null
    /** 그 인물 시점의 사건 서술 (장문) — 인물 연보에도 그대로 표시됨 */
    note?: string | null
    /** 참여 자격 현대국 ID */
    countryId?: string | null
    /** 참여 자격 역사국 ID */
    historicalCountryId?: string | null
    /** 진영(D1) */
    sideId?: string | null
    /** 참여 자격 국가 표시명(역사국 우선) */
    participationCountryName?: string | null
    /** 사건 당시 직위(재임·재위에서 파생, 최대 2개) — 상세 응답에서만 */
    officesAtEvent?: string[]
    /** 생몰년 밖 사건이면 안내 문구(표시만) — 상세 응답에서만 */
    lifespanWarning?: string | null
    /** 이 사건 중(또는 직후) 사망·전사·처형·피살 정보(Person 사망 필드에서 파생) — 상세 응답에서만 */
    deathAtEvent?: {
      label: string
      dateLabel: string | null
      cause: string | null
      /** 사건 때문에 숨졌나(전사·처형·피살·자결) — false면 기간 중 별세(병사·자연사) */
      violent: boolean
    } | null
    person?: {
      id: string
      name?: string | null
      surname?: string | null
      middleName?: string | null
      profileImageUrl?: string | null
      /** 개인 이름 표시 순서 오버라이드 (korean=성→이름, western=이름→성) */
      nameDisplayOrder?: string | null
      /** 소속 국가 기본 이름 표시 순서 — 개인 오버라이드 없을 때 사용 */
      country?: { defaultNameDisplayOrder?: string | null } | null
    } | null
  }>

  @ApiProperty({ description: '교전 세력 정보 (통합 구조)', required: false })
  belligerents?:
    | {
        // 기본 진영 데이터 (필수)
        sides: Array<{
          name: string
          countries: any[]
          commander?: string
          commanderPersonId?: string
          forces?: string
          deployedUnits?: string[]
          weaponsUsed?: string[]
          description?: string
          parentSideId?: string
          level?: 'coalition' | 'country' | 'force'
        }>
        // 고급 관계 메타데이터 (선택 사항)
        metadata?: {
          countryRelations?: Array<{
            id: string
            fromCountry: string
            toCountry: string
            relationType:
              | 'allied'
              | 'cooperation'
              | 'non-aggression'
              | 'neutral'
              | 'enemy'
              | 'puppet'
              | 'occupied'
            startDate: string
            endDate?: string
            strength: number
            description?: string
            treatyIds?: string[]
          }>
          treaties?: Array<{
            id: string
            name: string
            signDate: string
            expiryDate?: string
            violationDate?: string
            signatories: string[]
            type: 'non-aggression' | 'alliance' | 'trade' | 'territorial' | 'other'
            terms: string[]
            description?: string
          }>
          alliances?: Array<{
            id: string
            name: string
            formationDate: string
            dissolutionDate?: string
            members: Array<{
              countryId: string
              joinDate: string
              leaveDate?: string
              status: 'founding' | 'joined' | 'left' | 'expelled'
            }>
            description?: string
          }>
        }
      }
    | null

  @ApiProperty({ description: '피해 규모 정보', required: false })
  casualties?: any | null

  @ApiProperty({ description: '군사적 상세 정보', required: false })
  militaryDetails?: any | null

  @ApiProperty({ description: '전쟁 비용', required: false })
  warCost?: string | null

  @ApiProperty({ description: '연결된 행정부 목록 (역할 포함)', required: false, type: 'array' })
  cabinetEvents?: Array<{
    id: string
    cabinetId: string
    role: 'ORIGIN' | 'PARTY' | 'MEDIATOR' | 'AFFECTED' | null
    note: string | null
    cabinet: any
  }>

  @ApiProperty({ description: '생성일시', required: false })
  createdAt?: string

  @ApiProperty({ description: '수정일시', required: false })
  updatedAt?: string

  @ApiProperty({
    description: '삭제(소프트삭제) 일시 — 휴지통 목록과 휴지통에 있는 사건의 상세에서 채워진다(상세는 이 값으로 휴지통 띠를 띄운다). 살아 있는 사건은 생략',
    required: false,
  })
  deletedAt?: string

  /** 복구 응답에만 — 이 사건과 같은 시각에 함께 지워져 함께 되살아난 하위 수 */
  restoredChildCount?: number

  @ApiProperty({ description: '진영(D1) — 소속 참여자 포함. 상세 응답에서만', required: false })
  sides?: EventSideView[]

  /** 이 사건을 보조 서술로 삼는 국가 선전포고·개전 정본 목록 (정본은 WarDeclaration) */
  warDeclarations?: Array<{
    id: string
    kind: string
    title: string | null
    displayTitle: string
    casusBelli: string | null
    summary: string | null
    declaredDate: string | null
    declaredEra: string | null
    declaredYear: number | null
    declaredMonth: number | null
    declaredDay: number | null
    declaredPrecision: string | null
    severanceEra?: string | null
    severanceYear?: number | null
    severanceMonth?: number | null
    severanceDay?: number | null
    declaringCountryId: string | null
    declaringHistoricalCountryId: string | null
    declaringCountryName: string
    declaringFlagEmoji: string | null
    targetCountryId: string | null
    targetHistoricalCountryId: string | null
    targetCountryName: string
    targetFlagEmoji: string | null
    cabinet: { id: string; name: string | null } | null
    decidedByPerson: { id: string; displayName: string } | null
    decidedByTenureTitle: string | null
    approvedChamber: { id: string; name: string } | null
    yeas: number | null
    nays: number | null
    abstentions: number | null
    warEvent: { id: string; title: string } | null
    ultimatumEvent?: { id: string; title: string } | null
    terminationKind: string | null
    endedEra: string | null
    endedYear: number | null
    endedMonth: number | null
    endedDay: number | null
    peaceTreaty: { id: string; name: string } | null
  }>

  /** 이 사건(최후통첩 등)을 선행 원인으로 삼은 국가 선전포고·개전 정본 목록 */
  warDeclarationsFromUltimatum?: Array<{
    id: string
    kind: string
    displayTitle: string
    casusBelli: string | null
    declaredEra: string | null
    declaredYear: number | null
    declaredMonth: number | null
    declaredDay: number | null
    declaringCountryId: string | null
    declaringHistoricalCountryId: string | null
    declaringCountryName: string
    declaringFlagEmoji: string | null
    targetCountryId: string | null
    targetHistoricalCountryId: string | null
    targetCountryName: string
    targetFlagEmoji: string | null
    warEvent: { id: string; title: string } | null
    narrativeEventId: string | null
    narrativeEventTitle: string | null
  }>

  /** 이 전쟁(Event: WAR)에 귀속된 국가 선전포고·개전 정본 목록 */
  warDeclarationsInWar?: Array<{
    id: string
    kind: string
    displayTitle: string
    casusBelli: string | null
    declaredDate: string | null
    declaredEra: string | null
    declaredYear: number | null
    declaredMonth: number | null
    declaredDay: number | null
    declaredPrecision: string | null
    declaringCountryId: string | null
    declaringHistoricalCountryId: string | null
    declaringCountryName: string
    declaringFlagEmoji: string | null
    targetCountryId: string | null
    targetHistoricalCountryId: string | null
    targetCountryName: string
    targetFlagEmoji: string | null
    decidedByPerson?: { id: string; displayName: string } | null
    decidedByTenureTitle?: string | null
    approvedChamber?: { id: string; name: string } | null
    yeas?: number | null
    nays?: number | null
    ultimatumEvent?: { id: string; title: string } | null
    narrativeEventId: string | null
    narrativeEventTitle: string | null
    terminationKind?: string | null
    endedEra?: string | null
    endedYear?: number | null
    endedMonth?: number | null
    endedDay?: number | null
    peaceTreaty?: { id: string; name: string } | null
  }>
}

/**
 * 상위·하위 사건 연결 피커용 경량 후보.
 *
 * 전체 응답(EventResponseDto)은 섹션·이미지·군사정보까지 실어 검색 피커에 과중하므로
 * 식별·표시에 필요한 최소 필드만 노출한다. parentEventId·parentEventTitle은
 * "이미 다른 사건의 하위" 표시와 재부모화 확인 UI의 근거.
 */
export class EventLinkCandidateDto {
  @ApiProperty({ description: '사건 ID' })
  id!: string

  @ApiProperty({ description: '사건명' })
  title!: string

  @ApiProperty({ description: '부제 · 이칭·작전명', required: false, nullable: true })
  subtitle?: string | null

  @ApiProperty({ description: '시작일', required: false })
  startDate?: string | null

  @ApiProperty({ description: '시작일 정밀도', required: false })
  startDatePrecision?: string | null

  @ApiProperty({ description: '종료일', required: false })
  endDate?: string | null

  @ApiProperty({ description: '종료일 정밀도', required: false })
  endDatePrecision?: string | null

  @ApiProperty({ description: '시작 연대 (BC/AD) — BC·고대는 startDate가 null이라 이 필드로 표시', required: false })
  startEra?: string | null

  @ApiProperty({ description: '시작 연도 (구조화)', required: false })
  startYear?: number | null

  @ApiProperty({ description: '종료 연대 (BC/AD)', required: false })
  endEra?: string | null

  @ApiProperty({ description: '종료 연도 (구조화)', required: false })
  endYear?: number | null

  @ApiProperty({ description: '사건 종류 — 상위로 걸 수 있는 건 COLLECTION뿐', enum: ['SINGLE', 'COLLECTION'] })
  kind!: 'SINGLE' | 'COLLECTION'

  @ApiProperty({ description: '현재 상위 사건 ID (주 상위 — 없으면 null)', required: false })
  parentEventId?: string | null

  @ApiProperty({ description: '현재 상위 사건명 (주 상위 — 없으면 null)', required: false })
  parentEventTitle?: string | null

  @ApiProperty({
    description:
      "추가 상위 사건 목록 — 후보 배지 \"현재 'X'의 하위 (+N)\"의 근거. " +
      'liveParent와 동일한 소프트삭제 게이트(칩·카운트 불일치 방지). 비면 미포함.',
    required: false,
    type: 'array',
    items: {
      type: 'object',
      properties: { id: { type: 'string' }, title: { type: 'string' } },
    },
  })
  extraParents?: Array<{ id: string; title: string }>
}


/**
 * 국가의 건국·멸망 사건 한 줄 — 참여국 역할 FOUNDED/DISSOLVED로 걸린 사건.
 * 역사국가 개요의 '존속 기간' 옆에 "무엇으로 시작해 무엇으로 끝났나"를 싣는다.
 */
export class StatehoodEventDto {
  @ApiProperty({ description: '사건 ID' })
  id!: string

  @ApiProperty({ description: '사건명' })
  title!: string

  @ApiProperty({ description: '시작일 (AD 1000+만 — 그 밖은 구조화 필드)', required: false })
  startDate?: string | null

  @ApiProperty({ description: '시작일 정밀도', required: false })
  startDatePrecision?: string | null

  @ApiProperty({ description: '시작 연대 (BC/AD)', required: false })
  startEra?: string | null

  @ApiProperty({ description: '시작 연도 (구조화)', required: false })
  startYear?: number | null

  @ApiProperty({ description: '시작 월 (구조화)', required: false })
  startMonth?: number | null

  @ApiProperty({ description: '시작 일 (구조화)', required: false })
  startDay?: number | null

  @ApiProperty({ description: '사건 분야', required: false, enum: EVENT_DOMAIN_VALUES })
  domain?: EventDomainValue

  @ApiProperty({ description: '이 나라가 이 사건에서 무엇을 했나 (참여국 역할 설명)', required: false })
  roleDescription?: string | null

  @ApiProperty({ description: '대표 이미지 URL (대표 지정 > 첫 순서)', required: false })
  imageUrl?: string | null
}

export class CountryStatehoodEventsDto {
  @ApiProperty({ description: '이 사건으로 건국(성립·독립)', type: [StatehoodEventDto] })
  founded!: StatehoodEventDto[]

  @ApiProperty({ description: '이 사건으로 멸망(병합·해체)', type: [StatehoodEventDto] })
  dissolved!: StatehoodEventDto[]
}

export interface ContemporaryLeaderCandidateDto {
  personId: string
  personName: string
  surname: string | null
  givenName: string | null
  profileImageUrl: string | null
  positionType: string
  isMonarchical: boolean
  ordinal: number | null
  title: string
  suggestedRole: string
  countryId: string | null
  historicalCountryId: string | null
  countryName: string
  flagEmoji: string | null
  tenureStartYear: number | null
  tenureEndYear: number | null
}
