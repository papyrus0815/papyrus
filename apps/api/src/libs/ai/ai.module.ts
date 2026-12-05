import { Module } from '@nestjs/common'

import { EntityGraphModule } from '../entity-graph/entity-graph.module'
import { EvidenceModule } from '../evidence/evidence.module'
import { PrismaModule } from '../shared/database'
import { AiBenchmarkService } from './application/ai-benchmark.service'
import { AiFormAssistService } from './application/ai-form-assist.service'
import { AiResourceDepositAssistService } from './application/ai-resource-deposit-assist.service'
import { AiEventGapFillService } from './application/ai-event-gap-fill.service'
import { AiSecurityAuditService } from './application/ai-security-audit.service'
import { CitationRagService } from './application/citation-rag.service'
import { LegalHistoricalAgentService } from './application/legal-historical-agent.service'
import { GeminiClientService } from './infrastructure/gemini.service'
import { QdrantVectorService } from './infrastructure/qdrant-vector.service'
import { AiController } from './presentation/ai.controller'
import { AiResourceDepositController } from './presentation/ai-resource-deposit.controller'
import { AiEventGapFillController } from './presentation/ai-event-gap-fill.controller'

@Module({
  imports: [PrismaModule, EvidenceModule, EntityGraphModule],
  controllers: [AiController, AiResourceDepositController, AiEventGapFillController],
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
  ],
  exports: [
    CitationRagService,
    LegalHistoricalAgentService,
    AiBenchmarkService,
    QdrantVectorService,
  ],
})
export class AiModule {}
