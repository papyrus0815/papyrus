import { Module } from '@nestjs/common'

import { EntityGraphModule } from '../entity-graph/entity-graph.module'
import { EvidenceModule } from '../evidence/evidence.module'
import { PrismaModule } from '../shared/database'
import { AiBenchmarkService } from './application/ai-benchmark.service'
import { AiFormAssistService } from './application/ai-form-assist.service'
import { AiResourceDepositAssistService } from './application/ai-resource-deposit-assist.service'
import { AiEventGapFillService } from './application/ai-event-gap-fill.service'
import { AiEventFormGroundingService } from './application/ai-event-form-grounding.service'
import { AiSecurityAuditService } from './application/ai-security-audit.service'
import { CitationRagService } from './application/citation-rag.service'
import { LegalHistoricalAgentService } from './application/legal-historical-agent.service'
import { GeminiClientService } from './infrastructure/gemini.service'
import { QdrantVectorService } from './infrastructure/qdrant-vector.service'
import { AiController } from './presentation/ai.controller'
import { AiResourceDepositController } from './presentation/ai-resource-deposit.controller'
import { AiEventGapFillController } from './presentation/ai-event-gap-fill.controller'
import { AiEventFormGroundingController } from './presentation/ai-event-form-grounding.controller'

@Module({
  imports: [PrismaModule, EvidenceModule, EntityGraphModule],
  controllers: [
    AiController,
    AiResourceDepositController,
    AiEventGapFillController,
    AiEventFormGroundingController,
  ],
  providers: [
    GeminiClientService,
    QdrantVectorService,
    AiSecurityAuditService,
    CitationRagService,
    LegalHistoricalAgentService,
    AiBenchmarkService,
    AiFormAssistService,
    AiResourceDepositAssistService,
    AiEventGapFillService,
    AiEventFormGroundingService,
  ],
  exports: [
    CitationRagService,
    LegalHistoricalAgentService,
    AiBenchmarkService,
    QdrantVectorService,
  ],
})
export class AiModule {}
