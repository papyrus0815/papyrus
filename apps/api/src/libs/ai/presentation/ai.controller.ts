import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import { AuthGuard } from '@nestjs/passport'
import { ApiTags } from '@nestjs/swagger'

import { getActorAccountId } from '../../shared/actor-context'
import { AiBenchmarkService } from '../application/ai-benchmark.service'
import { AiEventFormAssistService } from '../application/ai-event-form-assist.service'
import { AiFormAssistService } from '../application/ai-form-assist.service'
import { AiPersonBiographyService } from '../application/ai-person-biography.service'
import { AiSecurityAuditService } from '../application/ai-security-audit.service'
import { CitationRagService } from '../application/citation-rag.service'
import { LegalHistoricalAgentService } from '../application/legal-historical-agent.service'
import type {
  AgentReviewRequestDto,
  AgentReviewResponseDto,
  AiSystemStatusResponseDto,
  AuditLogItemDto,
  BenchmarkRunResponseDto,
  CommitDraftRequestDto,
  CommitDraftResponseDto,
  CountryLawQaRequestDto,
  CountryLawQaResponseDto,
  DocumentParseRequestDto,
  DocumentParseResponseDto,
  DraftExtractRequestDto,
  DraftExtractResponseDto,
  DynastyFormAssistRequestDto,
  DynastyFormAssistResponseDto,
  EventFormAssistRequestDto,
  EventFormAssistResponseDto,
  EventNarrativeAssistRequestDto,
  EventNarrativeAssistResponseDto,
  EventNarrativeQaRequestDto,
  PersonBiographyAssistRequestDto,
  PersonBiographyAssistResponseDto,
  EventNarrativeQaResponseDto,
  HistoricalCountryFormAssistRequestDto,
  HistoricalCountryFormAssistResponseDto,
  LawBatchParseRequestDto,
  LawBatchParseResponseDto,
  LawFormAssistRequestDto,
  LawFormAssistResponseDto,
  PersonFormAssistRequestDto,
  PersonFormAssistResponseDto,
  RagQueryRequestDto,
  RagQueryResponseDto,
  TenureFormAssistRequestDto,
  TenureFormAssistResponseDto,
  TreatyBatchParseRequestDto,
  TreatyBatchParseResponseDto,
  TreatyFormAssistRequestDto,
  TreatyFormAssistResponseDto,
  VectorSyncResponseDto,
} from '../domain/ai.types'
import { QdrantVectorService } from '../infrastructure/qdrant-vector.service'

@ApiTags('ai')
@Controller('ai')
@UseGuards(AuthGuard('jwt'))
export class AiController {
  constructor(
    private readonly ragService: CitationRagService,
    private readonly agentService: LegalHistoricalAgentService,
    private readonly benchmarkService: AiBenchmarkService,
    private readonly formAssistService: AiFormAssistService,
    private readonly eventFormAssistService: AiEventFormAssistService,
    private readonly personBiographyService: AiPersonBiographyService,
    private readonly vectorService: QdrantVectorService,
    private readonly securityAudit: AiSecurityAuditService,
  ) {}

  @Get('status')
  async getStatus(): Promise<AiSystemStatusResponseDto> {
    return this.benchmarkService.getSystemStatus(getActorAccountId())
  }

  @Post('index/sync')
  async syncVectors(
    @Body() body?: { useCloudEmbedding?: boolean },
  ): Promise<VectorSyncResponseDto> {
    return this.vectorService.syncAllFromDatabase({
      useCloudEmbedding: Boolean(body?.useCloudEmbedding),
    })
  }

  @Post('index/sync-incremental')
  async syncVectorsIncremental(
    @Body()
    body?: {
      eventIds?: string[]
      treatyIds?: string[]
      lawIds?: string[]
      sourceIds?: string[]
    },
  ): Promise<VectorSyncResponseDto> {
    return this.vectorService.syncIncrementalEntities({
      eventIds: body?.eventIds,
      treatyIds: body?.treatyIds,
      lawIds: body?.lawIds,
      sourceIds: body?.sourceIds,
    })
  }

  @Post('parse-document')
  async parseDocument(
    @Body() body: DocumentParseRequestDto,
  ): Promise<DocumentParseResponseDto> {
    return this.agentService.parseDocumentOnly(body, getActorAccountId())
  }

  @Post('extract-draft')
  async extractDraft(
    @Body() body: DraftExtractRequestDto,
  ): Promise<DraftExtractResponseDto> {
    return this.agentService.extractAndValidateDraft(body, getActorAccountId())
  }

  @Post('commit-draft')
  async commitDraft(
    @Body() body: CommitDraftRequestDto,
  ): Promise<CommitDraftResponseDto> {
    return this.agentService.commitApprovedDraft(body, getActorAccountId())
  }

  @Post('rag/query')
  async queryRag(
    @Body() body: RagQueryRequestDto,
  ): Promise<RagQueryResponseDto> {
    return this.ragService.queryGroundedRag(body, getActorAccountId())
  }

  @Post('agent/review')
  async runAgentReview(
    @Body() body: AgentReviewRequestDto,
  ): Promise<AgentReviewResponseDto> {
    return this.agentService.runAutonomousReviewAgent(body, getActorAccountId())
  }

  @Post('benchmark/run')
  async runBenchmark(
    @Body() body?: { sampleLimit?: number },
  ): Promise<BenchmarkRunResponseDto> {
    return this.benchmarkService.runAblationBenchmark(
      getActorAccountId(),
      body?.sampleLimit ?? 28,
    )
  }

  @Get('benchmark/latest')
  async getLatestBenchmark(): Promise<BenchmarkRunResponseDto | null> {
    return this.benchmarkService.getLatestBenchmarkRun()
  }

  @Post('assist/event-form')
  async assistEventForm(
    @Body() body: EventFormAssistRequestDto,
  ): Promise<EventFormAssistResponseDto> {
    return this.eventFormAssistService.assistEventForm(body, getActorAccountId())
  }

  @Post('assist/event-narrative')
  async assistEventNarrative(
    @Body() body: EventNarrativeAssistRequestDto,
  ): Promise<EventNarrativeAssistResponseDto> {
    return this.eventFormAssistService.assistEventNarrative(
      body,
      getActorAccountId(),
    )
  }

  @Post('assist/person-biography')
  async assistPersonBiography(
    @Body() body: PersonBiographyAssistRequestDto,
  ): Promise<PersonBiographyAssistResponseDto> {
    return this.personBiographyService.assistPersonBiography(
      body,
      getActorAccountId(),
    )
  }

  @Post('assist/event-narrative-qa')
  async assistEventNarrativeQa(
    @Body() body: EventNarrativeQaRequestDto,
  ): Promise<EventNarrativeQaResponseDto> {
    return this.eventFormAssistService.assistEventNarrativeQa(
      body,
      getActorAccountId(),
    )
  }

  @Post('assist/law-form')
  async assistLawForm(
    @Body() body: LawFormAssistRequestDto,
  ): Promise<LawFormAssistResponseDto> {
    return this.formAssistService.assistLawForm(body, getActorAccountId())
  }

  @Post('assist/person-form')
  async assistPersonForm(
    @Body() body: PersonFormAssistRequestDto,
  ): Promise<PersonFormAssistResponseDto> {
    return this.formAssistService.assistPersonForm(body, getActorAccountId())
  }

  @Post('assist/tenure-form')
  async assistTenureForm(
    @Body() body: TenureFormAssistRequestDto,
  ): Promise<TenureFormAssistResponseDto> {
    return this.formAssistService.assistTenureForm(body, getActorAccountId())
  }

  @Post('assist/treaty-form')
  async assistTreatyForm(
    @Body() body: TreatyFormAssistRequestDto,
  ): Promise<TreatyFormAssistResponseDto> {
    return this.formAssistService.assistTreatyForm(body, getActorAccountId())
  }

  @Post('assist/historical-country-form')
  async assistHistoricalCountryForm(
    @Body() body: HistoricalCountryFormAssistRequestDto,
  ): Promise<HistoricalCountryFormAssistResponseDto> {
    return this.formAssistService.assistHistoricalCountryForm(
      body,
      getActorAccountId(),
    )
  }

  @Post('assist/dynasty-form')
  async assistDynastyForm(
    @Body() body: DynastyFormAssistRequestDto,
  ): Promise<DynastyFormAssistResponseDto> {
    return this.formAssistService.assistDynastyForm(body, getActorAccountId())
  }

  @Post('laws/country-qa')
  async queryCountryLaws(
    @Body() body: CountryLawQaRequestDto,
  ): Promise<CountryLawQaResponseDto> {
    return this.formAssistService.assistCountryLawQa(body, getActorAccountId())
  }

  @Post('laws/parse-batch')
  async parseStatuteBatch(
    @Body() body: LawBatchParseRequestDto,
  ): Promise<LawBatchParseResponseDto> {
    return this.formAssistService.parseStatuteBatchDraft(
      body,
      getActorAccountId(),
    )
  }

  @Post('treaties/parse-terms')
  async parseTreatyTerms(
    @Body() body: TreatyBatchParseRequestDto,
  ): Promise<TreatyBatchParseResponseDto> {
    return this.formAssistService.parseTreatyTermsBatch(
      body,
      getActorAccountId(),
    )
  }

  @Get('audit-logs')
  async getAuditLogs(
    @Query('limit') limit?: string,
  ): Promise<AuditLogItemDto[]> {
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 30
    return this.securityAudit.listRecentAuditLogs(
      getActorAccountId(),
      Number.isFinite(parsedLimit) ? parsedLimit : 30,
    )
  }
}
