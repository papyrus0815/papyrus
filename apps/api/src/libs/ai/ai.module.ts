import { Module } from '@nestjs/common'

import { EntityGraphModule } from '../entity-graph/entity-graph.module'
import { EvidenceModule } from '../evidence/evidence.module'
import { PrismaModule } from '../shared/database'
import { AiBenchmarkService } from './application/ai-benchmark.service'
import { AiEventFormAssistService } from './application/ai-event-form-assist.service'
import { AiFormAssistService } from './application/ai-form-assist.service'
import { AiPersonBiographyService } from './application/ai-person-biography.service'
import { AiResourceDepositAssistService } from './application/ai-resource-deposit-assist.service'
import { AiOrganizationAssistService } from './application/ai-organization-assist.service'
import { AiCompanyAssistService } from './application/ai-company-assist.service'
import { AiEventGapFillService } from './application/ai-event-gap-fill.service'
import { AiEventSidesAssistService } from './application/ai-event-sides-assist.service'
import { AiEventCausalLinksService } from './application/ai-event-causal-links.service'
import { RegisteredNameSpellingService } from './application/registered-name-spelling'
import { AiEventTerritoryAssistService } from './application/ai-event-territory-assist.service'
import { AiEventWeaponsAssistService } from './application/ai-event-weapons-assist.service'
import { AiEventFormGroundingService } from './application/ai-event-form-grounding.service'
import { AiParagraphReformatService } from './application/ai-paragraph-reformat.service'
import { AiPersonFamilyService } from './application/ai-person-family.service'
import { AiPersonTenuresAssistService } from './application/ai-person-tenures-assist.service'
import { AiHistoricalTransitionService } from './application/ai-historical-transition.service'
import { AiEthnicityAssistService } from './application/ai-ethnicity-assist.service'
import { AiEventNarrativeComposeService } from './application/ai-event-narrative-compose.service'
import { AiEventCollectionPlanService } from './application/ai-event-collection-plan.service'
import { AiSecurityAuditService } from './application/ai-security-audit.service'
import { CitationRagService } from './application/citation-rag.service'
import { LegalHistoricalAgentService } from './application/legal-historical-agent.service'
import { GeminiClientService } from './infrastructure/gemini.service'
import { QdrantVectorService } from './infrastructure/qdrant-vector.service'
import { AiController } from './presentation/ai.controller'
import { AiResourceDepositController } from './presentation/ai-resource-deposit.controller'
import { AiOrganizationAssistController } from './presentation/ai-organization-assist.controller'
import { AiCompanyAssistController } from './presentation/ai-company-assist.controller'
import { AiEventGapFillController } from './presentation/ai-event-gap-fill.controller'
import { AiEventSidesAssistController } from './presentation/ai-event-sides-assist.controller'
import { AiEventCausalLinksController } from './presentation/ai-event-causal-links.controller'
import { AiEventTerritoryAssistController } from './presentation/ai-event-territory-assist.controller'
import { AiEventWeaponsAssistController } from './presentation/ai-event-weapons-assist.controller'
import { AiEventFormGroundingController } from './presentation/ai-event-form-grounding.controller'
import { AiParagraphReformatController } from './presentation/ai-paragraph-reformat.controller'
import { AiPersonFamilyController } from './presentation/ai-person-family.controller'
import { AiPersonTenuresAssistController } from './presentation/ai-person-tenures-assist.controller'
import { AiHistoricalTransitionController } from './presentation/ai-historical-transition.controller'
import { AiEthnicityAssistController } from './presentation/ai-ethnicity-assist.controller'
import { AiEventNarrativeComposeController } from './presentation/ai-event-narrative-compose.controller'
import { AiEventCollectionPlanController } from './presentation/ai-event-collection-plan.controller'

@Module({
  imports: [PrismaModule, EvidenceModule, EntityGraphModule],
  controllers: [
    AiController,
    AiResourceDepositController,
    AiOrganizationAssistController,
    AiCompanyAssistController,
    AiEventGapFillController,
    AiEventSidesAssistController,
    AiEventCausalLinksController,
    AiEventTerritoryAssistController,
    AiEventWeaponsAssistController,
    AiEventFormGroundingController,
    AiParagraphReformatController,
    AiPersonFamilyController,
    AiPersonTenuresAssistController,
    AiHistoricalTransitionController,
    AiEthnicityAssistController,
    AiEventNarrativeComposeController,
    AiEventCollectionPlanController,
  ],
  providers: [
    GeminiClientService,
    QdrantVectorService,
    AiSecurityAuditService,
    CitationRagService,
    LegalHistoricalAgentService,
    AiBenchmarkService,
    AiFormAssistService,
    AiEventFormAssistService,
    AiPersonBiographyService,
    RegisteredNameSpellingService,
    AiResourceDepositAssistService,
    AiOrganizationAssistService,
    AiCompanyAssistService,
    AiEventGapFillService,
    AiEventSidesAssistService,
    AiEventCausalLinksService,
    AiEventTerritoryAssistService,
    AiEventWeaponsAssistService,
    AiEventFormGroundingService,
    AiParagraphReformatService,
    AiPersonFamilyService,
    AiPersonTenuresAssistService,
    AiHistoricalTransitionService,
    AiEthnicityAssistService,
    AiEventNarrativeComposeService,
    AiEventCollectionPlanService,
  ],
  exports: [
    CitationRagService,
    LegalHistoricalAgentService,
    AiBenchmarkService,
    QdrantVectorService,
  ],
})
export class AiModule {}
